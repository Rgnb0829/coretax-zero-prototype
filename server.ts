import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  MODULE_CATALOG,
  ROLE_PERMISSIONS,
  validateUploadMeta,
} from './src/shared/domain.ts';
import type {
  Counterparty,
  DocumentRecord,
  ExtractedField,
  GraphEntity,
  GraphRelationship,
  TransactionRecord,
} from './src/shared/types.ts';
import { ADR_BASELINE, OPEN_DECISIONS } from './src/server/seed.ts';
import { extractDocumentWithGemini, queryAssistantWithGemini } from './src/server/gemini.ts';
import { isValidSegment, verifyFirebaseBearer } from './src/server/firebaseAuth.ts';
import {
  deleteVaultFile,
  ensureVaultRoot,
  getTenantVaultUsage,
  readVaultFileByKey,
  resolveVaultFile,
  writeVaultFile,
} from './src/server/vault.ts';

function mimeFromExtension(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.txt') return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
}

async function startServer(): Promise<void> {
  ensureVaultRoot();

  const app = express();
  app.use(express.json({ limit: '16mb' }));

  // Public health & static spec reference metadata (no tenant data or secrets)
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'CORTEX Intelligence Core',
      storageProvider: 'server_cloud',
      authMode: 'firebase_google',
    });
  });

  app.get('/api/v1/spec/baseline', (_req, res) => {
    res.json({
      modules: MODULE_CATALOG,
      rbac: ROLE_PERMISSIONS,
      adrs: ADR_BASELINE,
      openDecisions: OPEN_DECISIONS,
    });
  });

  // --- Cloud Server File Vault (protected by Firebase ID Token) ---
  app.post('/api/v1/storage/upload', verifyFirebaseBearer, (req, res) => {
    const tenantId = String(req.body?.tenantId || '').trim();
    const folderId = String(req.body?.folderId || 'root').trim();
    const fileName = String(req.body?.fileName || '').trim();
    const mimeType = String(req.body?.mimeType || '').trim();
    const base64Data = String(req.body?.base64Data || '');

    if (!isValidSegment(tenantId) || !isValidSegment(folderId)) {
      res.status(400).json({ error: 'ID tenant atau folder tidak valid.' });
      return;
    }
    if (!base64Data) {
      res.status(400).json({ error: 'Konten file tidak ditemukan.' });
      return;
    }

    let buffer: Buffer;
    try {
      buffer = Buffer.from(base64Data, 'base64');
    } catch {
      res.status(400).json({ error: 'Encoding base64 file tidak valid.' });
      return;
    }

    const validation = validateUploadMeta({
      fileName,
      mimeType,
      sizeBytes: buffer.length,
    });
    if (!validation.ok || !validation.sanitizedName || !validation.extension) {
      res.status(400).json({ error: validation.error || 'File ditolak oleh kebijakan validasi.' });
      return;
    }

    try {
      const saved = writeVaultFile({
        tenantId,
        folderId,
        extension: validation.extension,
        data: buffer,
      });

      res.status(201).json({
        storageKey: saved.storageKey,
        storedFileName: saved.fileName,
        sanitizedName: validation.sanitizedName,
        sizeBytes: saved.sizeBytes,
        storageProvider: 'server_cloud',
        ocrTextPreview: mimeType === 'text/plain' ? buffer.toString('utf8').slice(0, 14000) : null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan file ke Cloud Server Vault.';
      res.status(500).json({ error: msg });
    }
  });

  app.get(
    '/api/v1/storage/files/:tenantId/:folderId/:fileName',
    verifyFirebaseBearer,
    (req, res) => {
      const { tenantId, folderId, fileName } = req.params;
      if (!isValidSegment(tenantId) || !isValidSegment(folderId)) {
        res.status(400).json({ error: 'Identifier tidak valid.' });
        return;
      }
      const filePath = resolveVaultFile(tenantId, folderId, fileName);
      if (!filePath) {
        res.status(404).json({ error: 'File tidak ditemukan di Cloud Server Vault.' });
        return;
      }
      res.setHeader('Content-Type', mimeFromExtension(fileName));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(filePath);
    },
  );

  app.delete(
    '/api/v1/storage/files/:tenantId/:folderId/:fileName',
    verifyFirebaseBearer,
    (req, res) => {
      const { tenantId, folderId, fileName } = req.params;
      if (!isValidSegment(tenantId) || !isValidSegment(folderId)) {
        res.status(400).json({ error: 'Identifier tidak valid.' });
        return;
      }
      const removed = deleteVaultFile(tenantId, folderId, fileName);
      res.json({ deleted: removed });
    },
  );

  app.get('/api/v1/storage/stats/:tenantId', verifyFirebaseBearer, (req, res) => {
    const { tenantId } = req.params;
    if (!isValidSegment(tenantId)) {
      res.status(400).json({ error: 'ID tenant tidak valid.' });
      return;
    }
    res.json(getTenantVaultUsage(tenantId));
  });

  // --- Server-Side Gemini AI Proxy Routes (never exposes GEMINI_API_KEY) ---
  app.post('/api/v1/ai/extract', verifyFirebaseBearer, async (req, res) => {
    const tenantId = String(req.body?.tenantId || '').trim();
    const storageKey = typeof req.body?.storageKey === 'string' ? req.body.storageKey.trim() : '';
    const mimeType = String(req.body?.mimeType || 'text/plain').trim();
    const fileName = String(req.body?.fileName || 'document').trim();
    const ocrTextFallback = typeof req.body?.ocrText === 'string' ? req.body.ocrText : '';

    if (!isValidSegment(tenantId)) {
      res.status(400).json({ error: 'ID tenant tidak valid.' });
      return;
    }

    let effectiveMime = mimeType;
    let base64Data = '';

    if (storageKey) {
      const buf = readVaultFileByKey(tenantId, storageKey);
      if (buf) {
        base64Data = buf.toString('base64');
      }
    }
    if (!base64Data && ocrTextFallback.trim().length > 0) {
      effectiveMime = 'text/plain';
      base64Data = Buffer.from(ocrTextFallback, 'utf8').toString('base64');
    }
    if (!base64Data) {
      res.status(404).json({ error: 'Konten file sumber tidak ditemukan pada Cloud Server Vault.' });
      return;
    }

    try {
      const result = await extractDocumentWithGemini({
        mimeType: effectiveMime,
        base64Data,
        fileName,
      });
      res.json({ result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan ekstraksi AI.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/v1/ai/assistant', verifyFirebaseBearer, async (req, res) => {
    const tenantName = String(req.body?.tenantName || 'Workspace').trim();
    const question = String(req.body?.question || '').trim();
    if (!question) {
      res.status(400).json({ error: 'Pertanyaan tidak boleh kosong.' });
      return;
    }

    const documents = (Array.isArray(req.body?.documents) ? req.body.documents : []) as DocumentRecord[];
    const fields = (Array.isArray(req.body?.fields) ? req.body.fields : []) as ExtractedField[];
    const transactions = (Array.isArray(req.body?.transactions) ? req.body.transactions : []) as TransactionRecord[];
    const counterparties = (Array.isArray(req.body?.counterparties) ? req.body.counterparties : []) as Counterparty[];
    const entities = (Array.isArray(req.body?.entities) ? req.body.entities : []) as GraphEntity[];
    const relationships = (Array.isArray(req.body?.relationships) ? req.body.relationships : []) as GraphRelationship[];

    try {
      const answer = await queryAssistantWithGemini({
        tenantName,
        question,
        documents,
        fields,
        transactions,
        counterparties,
        entities,
        relationships,
      });
      res.json({ answer });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI Assistant.';
      res.status(502).json({ error: msg });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`CORTEX Intelligence Core berjalan di http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
