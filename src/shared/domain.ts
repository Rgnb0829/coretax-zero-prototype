import type {
  DashboardMetrics,
  DocumentCategory,
  DocumentRecord,
  DocumentStatus,
  DuplicateCandidate,
  ExtractedField,
  GraphEdgeType,
  GraphNodeType,
  GraphRelationship,
  MatchSuggestion,
  ModuleCode,
  ModuleDefinition,
  Permission,
  ProcessingJob,
  TransactionDocumentLink,
  TransactionRecord,
  UserRole,
} from './types.ts';

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
] as const;

export const ALLOWED_UPLOAD_EXTENSIONS = [
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.txt',
] as const;

export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_NODE_TYPES: GraphNodeType[] = [
  'Tenant',
  'Company',
  'Counterparty',
  'Document',
  'Transaction',
];

export const ALLOWED_EDGE_TYPES: GraphEdgeType[] = [
  'OWNS',
  'ISSUED_BY',
  'ISSUED_TO',
  'SUPPORTS',
  'MATCHED_TO',
  'INVOLVES',
  'RECORDED_AS',
  'RELATED_TO',
];

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  admin: [
    'documents:read',
    'documents:write',
    'documents:process',
    'extractions:review',
    'transactions:read',
    'transactions:write',
    'graph:read',
    'graph:review',
    'assistant:query',
    'audit:read',
    'data:export',
    'settings:manage',
  ],
  accountant: [
    'documents:read',
    'documents:write',
    'documents:process',
    'extractions:review',
    'transactions:read',
    'transactions:write',
    'graph:read',
    'graph:review',
    'assistant:query',
    'audit:read',
    'data:export',
  ],
  viewer: [
    'documents:read',
    'transactions:read',
    'graph:read',
    'assistant:query',
    'audit:read',
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin Organisasi',
  accountant: 'Akuntan / Reviewer',
  viewer: 'Auditor / Viewer',
};

export const DOCUMENT_STATUS_META: Record<
  DocumentStatus,
  { label: string; description: string; tone: 'neutral' | 'info' | 'warn' | 'ok' | 'err' }
> = {
  uploaded: {
    label: 'Diunggah',
    description: 'File tervalidasi dan menunggu antrean pemrosesan.',
    tone: 'neutral',
  },
  queued: {
    label: 'Dalam Antrean',
    description: 'Job OCR dan ekstraksi sedang menunggu worker.',
    tone: 'info',
  },
  processing: {
    label: 'Diproses',
    description: 'OCR, klasifikasi, dan ekstraksi field sedang berjalan.',
    tone: 'info',
  },
  extracted: {
    label: 'Terekstrak (Draft)',
    description: 'Data AI tersedia dan belum diverifikasi manusia.',
    tone: 'warn',
  },
  needs_review: {
    label: 'Perlu Tinjau',
    description: 'Terdapat field confidence rendah atau menunggu verifikasi.',
    tone: 'warn',
  },
  verified: {
    label: 'Terverifikasi',
    description: 'Telah diperiksa dan disetujui oleh reviewer berwenang.',
    tone: 'ok',
  },
  failed: {
    label: 'Gagal',
    description: 'Pemrosesan gagal. Periksa error dan lakukan retry.',
    tone: 'err',
  },
  archived: {
    label: 'Diarsipkan',
    description: 'Dokumen disimpan sebagai arsip historis.',
    tone: 'neutral',
  },
};

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  invoice: 'Invoice',
  receipt: 'Receipt / Kwitansi',
  purchase_order: 'Purchase Order',
  payment_proof: 'Bukti Pembayaran',
  supporting_doc: 'Dokumen Pendukung',
};

export const EDGE_TYPE_LABELS: Record<GraphEdgeType, string> = {
  OWNS: 'OWNS',
  ISSUED_BY: 'ISSUED_BY',
  ISSUED_TO: 'ISSUED_TO',
  SUPPORTS: 'SUPPORTS',
  MATCHED_TO: 'MATCHED_TO',
  INVOLVES: 'INVOLVES',
  RECORDED_AS: 'RECORDED_AS',
  RELATED_TO: 'RELATED_TO',
};

export const MODULE_CATALOG: ModuleDefinition[] = [
  {
    code: 'M01',
    name: 'CORTEX Docs',
    description: 'Manajemen dokumen, validasi unggah, OCR, klasifikasi, dan ekstraksi terstruktur.',
    inMvp: true,
    roadmapPhase: 'MVP 1.0',
    defaultEnabled: true,
  },
  {
    code: 'M02',
    name: 'CORTEX Flow',
    description: 'Pengelolaan transaksi dasar, pihak terkait, pencocokan dokumen, dan deteksi duplikat.',
    inMvp: true,
    roadmapPhase: 'MVP 1.0',
    defaultEnabled: true,
  },
  {
    code: 'M05',
    name: 'CORTEX Graph',
    description: 'Relasi entitas bisnis, dokumen, dan transaksi dengan provenance teraudit.',
    inMvp: true,
    roadmapPhase: 'MVP 1.0',
    defaultEnabled: true,
  },
  {
    code: 'M10',
    name: 'AI Assistant',
    description: 'Asisten tanya-jawab berbasis data tenant terotorisasi dengan referensi sumber.',
    inMvp: true,
    roadmapPhase: 'MVP 1.0',
    defaultEnabled: true,
  },
  {
    code: 'M03',
    name: 'CORTEX Books',
    description: 'Pembukuan double-entry penuh, general ledger, dan rekonsiliasi bank.',
    inMvp: false,
    roadmapPhase: 'v1.5 (Roadmap)',
    defaultEnabled: false,
  },
  {
    code: 'M04',
    name: 'CORTEX Tax',
    description: 'Data perpajakan, rule engine terversi, dan simulasi/analisis pajak.',
    inMvp: false,
    roadmapPhase: 'v2.0 (Roadmap)',
    defaultEnabled: false,
  },
  {
    code: 'M06',
    name: 'CORTEX Sentinel',
    description: 'Pemantauan kepatuhan dan deteksi anomali/risiko lanjutan.',
    inMvp: false,
    roadmapPhase: 'v2.5 (Roadmap)',
    defaultEnabled: false,
  },
  {
    code: 'M07',
    name: 'CORTEX Oracle',
    description: 'Forecasting keuangan dan predictive business intelligence.',
    inMvp: false,
    roadmapPhase: 'v3.0 (Roadmap)',
    defaultEnabled: false,
  },
  {
    code: 'M08',
    name: 'CORTEX Simul8',
    description: 'Simulasi skenario bisnis dan analisis sensitivitas.',
    inMvp: false,
    roadmapPhase: 'v3.5 (Roadmap)',
    defaultEnabled: false,
  },
  {
    code: 'M09',
    name: 'CORTEX Interco',
    description: 'Konsolidasi holding, multi-entitas, dan manajemen intercompany.',
    inMvp: false,
    roadmapPhase: 'v4.0 (Roadmap)',
    defaultEnabled: false,
  },
];

export interface UploadValidationInput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface UploadValidationResult {
  ok: boolean;
  error?: string;
  sanitizedName?: string;
  extension?: string;
}

export function sanitizeFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? 'document';
  const cleaned = base.replace(/[^a-zA-Z0-9._\-\s]/g, '_').trim();
  return cleaned.slice(0, 120) || 'document';
}

export function validateUploadMeta(input: UploadValidationInput): UploadValidationResult {
  if (!input.fileName || !input.fileName.trim()) {
    return { ok: false, error: 'Nama file tidak boleh kosong.' };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, error: 'File kosong atau ukuran file tidak valid.' };
  }
  if (input.sizeBytes > MAX_UPLOAD_SIZE_BYTES) {
    return { ok: false, error: 'Ukuran file melebihi batas MVP (maksimal 10 MB).' };
  }

  const sanitizedName = sanitizeFileName(input.fileName);
  const dotIdx = sanitizedName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? sanitizedName.slice(dotIdx).toLowerCase() : '';

  if (!(ALLOWED_UPLOAD_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      ok: false,
      error: `Ekstensi file "${ext || '(tanpa ekstensi)'}" tidak didukung. Gunakan PDF, PNG, JPG, WEBP, atau TXT.`,
    };
  }

  const mime = (input.mimeType || '').toLowerCase().trim();
  if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(mime)) {
    return {
      ok: false,
      error: `MIME type "${mime || 'tidak dikenal'}" tidak diizinkan oleh kebijakan validasi upload.`,
    };
  }

  return { ok: true, sanitizedName, extension: ext };
}

export interface ConfidenceBand {
  level: 'high' | 'medium' | 'low';
  label: string;
  requiresReview: boolean;
  percentText: string;
}

export function classifyConfidence(score: number): ConfidenceBand {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(score) ? score : 0));
  const percentText = `${Math.round(clamped * 100)}%`;
  if (clamped >= 0.85) {
    return { level: 'high', label: 'Tinggi', requiresReview: false, percentText };
  }
  if (clamped >= 0.7) {
    return { level: 'medium', label: 'Sedang', requiresReview: true, percentText };
  }
  return { level: 'low', label: 'Rendah · Wajib Tinjau', requiresReview: true, percentText };
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function dayDiff(dateA: string, dateB: string): number {
  const a = Date.parse(dateA);
  const b = Date.parse(dateB);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.POSITIVE_INFINITY;
  return Math.abs(a - b) / (1000 * 60 * 60 * 24);
}

/**
 * Deterministic duplicate transaction detector (FR-014).
 * Returns duplicate candidates with transparent rationale — never auto-deletes.
 */
export function detectDuplicateCandidates(
  transactions: TransactionRecord[],
): DuplicateCandidate[] {
  const candidates: DuplicateCandidate[] = [];

  for (let i = 0; i < transactions.length; i += 1) {
    for (let j = i + 1; j < transactions.length; j += 1) {
      const a = transactions[i];
      const b = transactions[j];
      if (a.tenantId !== b.tenantId) continue;

      const reasons: string[] = [];
      let score = 0;

      const sameCounterparty =
        normalizeText(a.counterpartyName) !== '' &&
        normalizeText(a.counterpartyName) === normalizeText(b.counterpartyName);
      if (sameCounterparty) {
        score += 0.35;
        reasons.push('Pihak lawan transaksi sama');
      }

      const amountDelta = Math.abs(a.amount - b.amount);
      const maxAmount = Math.max(Math.abs(a.amount), Math.abs(b.amount), 1);
      if (a.currency === b.currency && amountDelta / maxAmount <= 0.005) {
        score += 0.4;
        reasons.push(`Nominal identik/mendekati (${a.currency} ${a.amount.toLocaleString('id-ID')})`);
      }

      const daysApart = dayDiff(a.transactionDate, b.transactionDate);
      if (daysApart <= 3) {
        score += 0.2;
        reasons.push(`Tanggal berdekatan (${Math.round(daysApart)} hari)`);
      }

      const refA = normalizeText(a.referenceCode);
      const refB = normalizeText(b.referenceCode);
      if (refA && refB && (refA === refB || refA.includes(refB) || refB.includes(refA))) {
        score += 0.3;
        reasons.push('Kode referensi serupa');
      }

      if (score >= 0.75) {
        candidates.push({
          transactionId: b.id,
          duplicateOfId: a.id,
          duplicateOfRef: a.referenceCode,
          score: Math.min(1, Number(score.toFixed(2))),
          reasons,
        });
      }
    }
  }

  return candidates;
}

function parseNumericField(raw: string): number | null {
  const cleaned = raw.replace(/[^\d.,-]/g, '');
  if (!cleaned) return null;
  // Handle Indonesian formatting like 18.500.000 or 18.500.000,00
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  let normalized = cleaned;
  if (hasComma && hasDot) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (hasDot && cleaned.split('.').length > 2) {
    normalized = cleaned.replace(/\./g, '');
  } else if (hasDot && /\.\d{3}$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '');
  } else if (hasComma && !hasDot) {
    normalized = cleaned.replace(',', '.');
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function suggestDocumentMatches(
  doc: DocumentRecord,
  fields: ExtractedField[],
  transactions: TransactionRecord[],
  existingLinks: TransactionDocumentLink[],
): MatchSuggestion[] {
  const linkedTxIds = new Set(
    existingLinks.filter((l) => l.documentId === doc.id).map((l) => l.transactionId),
  );

  const totalField = fields.find((f) => f.fieldName === 'total_amount' || f.fieldName === 'total');
  const vendorField = fields.find(
    (f) => f.fieldName === 'counterparty_name' || f.fieldName === 'vendor_atau_pihak',
  );
  const dateField = fields.find((f) => f.fieldName === 'document_date' || f.fieldName === 'tanggal');
  const numberField = fields.find(
    (f) => f.fieldName === 'document_number' || f.fieldName === 'nomor_dokumen',
  );

  const docAmount = totalField ? parseNumericField(totalField.normalizedValue || totalField.rawValue) : null;
  const docVendor = normalizeText(vendorField?.normalizedValue || vendorField?.rawValue || '');
  const docDate = dateField?.normalizedValue || dateField?.rawValue || '';
  const docNum = normalizeText(numberField?.normalizedValue || numberField?.rawValue || doc.documentNumber || '');

  const suggestions: MatchSuggestion[] = [];

  for (const tx of transactions) {
    if (tx.tenantId !== doc.tenantId || linkedTxIds.has(tx.id)) continue;

    let score = 0;
    const reasons: string[] = [];

    if (docAmount !== null && tx.amount > 0) {
      const diffRatio = Math.abs(docAmount - tx.amount) / Math.max(docAmount, tx.amount, 1);
      if (diffRatio <= 0.01) {
        score += 0.45;
        reasons.push('Nominal cocok tepat');
      } else if (diffRatio <= 0.05) {
        score += 0.25;
        reasons.push('Nominal dalam toleransi 5%');
      }
    }

    const txVendor = normalizeText(tx.counterpartyName);
    if (docVendor && txVendor && (txVendor.includes(docVendor) || docVendor.includes(txVendor))) {
      score += 0.35;
      reasons.push(`Counterparty cocok (${tx.counterpartyName})`);
    }

    if (docDate) {
      const diff = dayDiff(docDate, tx.transactionDate);
      if (diff <= 5) {
        score += 0.15;
        reasons.push(`Tanggal berdekatan (${Math.round(diff)} hari)`);
      }
    }

    const txRef = normalizeText(tx.referenceCode);
    const txDesc = normalizeText(tx.description);
    if (docNum && (txRef.includes(docNum) || txDesc.includes(docNum))) {
      score += 0.25;
      reasons.push('Nomor dokumen tercantum di transaksi');
    }

    if (score >= 0.3) {
      suggestions.push({
        transactionId: tx.id,
        referenceCode: tx.referenceCode,
        counterpartyName: tx.counterpartyName,
        amount: tx.amount,
        transactionDate: tx.transactionDate,
        score: Math.min(1, Number(score.toFixed(2))),
        reasons,
      });
    }
  }

  return suggestions.sort((a, b) => b.score - a.score).slice(0, 5);
}

export function buildDashboardMetrics(
  docs: DocumentRecord[],
  txs: TransactionRecord[],
  links: TransactionDocumentLink[],
  fields: ExtractedField[],
  rels: GraphRelationship[],
  _jobs: ProcessingJob[],
): DashboardMetrics {
  const linkedTxIds = new Set(links.map((l) => l.transactionId));
  const duplicates = detectDuplicateCandidates(txs);

  return {
    totalDocuments: docs.filter((d) => d.status !== 'archived').length,
    uploadedOrQueued: docs.filter((d) => d.status === 'uploaded' || d.status === 'queued').length,
    processing: docs.filter((d) => d.status === 'processing').length,
    needsReview: docs.filter((d) => d.status === 'needs_review' || d.status === 'extracted').length,
    verified: docs.filter((d) => d.status === 'verified').length,
    failed: docs.filter((d) => d.status === 'failed').length,
    archived: docs.filter((d) => d.status === 'archived').length,
    totalTransactions: txs.length,
    matchedTransactions: txs.filter((t) => linkedTxIds.has(t.id) || t.status === 'matched' || t.status === 'verified').length,
    unmatchedTransactions: txs.filter((t) => !linkedTxIds.has(t.id) && t.status !== 'matched' && t.status !== 'verified').length,
    totalAmountIdr: txs.filter((t) => t.currency === 'IDR').reduce((acc, t) => acc + t.amount, 0),
    duplicateCount: duplicates.length,
    proposedRelationsCount: rels.filter((r) => r.status === 'proposed').length,
    confirmedRelationsCount: rels.filter((r) => r.status === 'confirmed').length,
    lowConfidenceFieldsCount: fields.filter(
      (f) => f.verificationStatus !== 'verified' && f.confidence < 0.75,
    ).length,
  };
}

/**
 * Neutralizes spreadsheet formula injection before exporting CSV values.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function formatCurrency(amount: number, currency = 'IDR'): string {
  if (currency === 'IDR') {
    return `Rp ${amount.toLocaleString('id-ID')}`;
  }
  return `${currency} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatUtcTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export function sanitizeFolderSegment(raw: string): string {
  const cleaned = raw
    .replace(/[\\/\0]/g, '')
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9._\-\s]/g, '_')
    .trim()
    .slice(0, 80);
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'Folder';
  }
  return cleaned;
}

export interface ParsedFolderPath {
  folderSegments: string[];
  fileName: string;
  normalizedRelativePath: string;
}

/**
 * Parses a browser webkitRelativePath (e.g. "Q4-2026/Invoices/inv01.pdf")
 * safely into normalized folder segments without path traversal.
 */
export function parseFolderRelativePath(rawRelativePath: string): ParsedFolderPath {
  const rawParts = rawRelativePath
    .replace(/\\/g, '/')
    .split('/')
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p !== '.' && p !== '..');

  if (rawParts.length === 0) {
    return {
      folderSegments: [],
      fileName: 'document',
      normalizedRelativePath: 'document',
    };
  }

  const fileName = sanitizeFileName(rawParts[rawParts.length - 1]);
  const folderSegments = rawParts.slice(0, -1).map(sanitizeFolderSegment).slice(0, 5);
  const normalizedRelativePath =
    folderSegments.length > 0 ? `${folderSegments.join('/')}/${fileName}` : fileName;

  return { folderSegments, fileName, normalizedRelativePath };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

