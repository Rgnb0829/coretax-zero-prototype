import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { CloudVaultStats } from '../shared/types.ts';

const VAULT_ROOT = path.resolve(process.cwd(), 'cloud-vault');

const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const FILE_RE = /^[a-zA-Z0-9._-]{1,128}$/;

function assertSafePath(target: string): string {
  const resolved = path.resolve(target);
  const rootWithSep = VAULT_ROOT.endsWith(path.sep) ? VAULT_ROOT : `${VAULT_ROOT}${path.sep}`;
  if (resolved !== VAULT_ROOT && !resolved.startsWith(rootWithSep)) {
    throw new Error('Akses path di luar Cloud Server Vault ditolak.');
  }
  return resolved;
}

export function ensureVaultRoot(): void {
  fs.mkdirSync(VAULT_ROOT, { recursive: true });
}

export function writeVaultFile(params: {
  tenantId: string;
  folderId: string;
  extension: string;
  data: Buffer;
}): { storageKey: string; fileName: string; sizeBytes: number } {
  if (!ID_RE.test(params.tenantId) || !ID_RE.test(params.folderId)) {
    throw new Error('Identifier tenant atau folder tidak valid.');
  }
  const safeExt = params.extension.startsWith('.')
    ? params.extension.toLowerCase().replace(/[^a-z0-9.]/g, '')
    : `.${params.extension.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

  const fileName = `${crypto.randomUUID()}${safeExt}`;
  const dir = assertSafePath(path.join(VAULT_ROOT, params.tenantId, params.folderId));
  fs.mkdirSync(dir, { recursive: true });

  const fullPath = assertSafePath(path.join(dir, fileName));
  fs.writeFileSync(fullPath, params.data);

  return {
    storageKey: `${params.tenantId}/${params.folderId}/${fileName}`,
    fileName,
    sizeBytes: params.data.length,
  };
}

export function resolveVaultFile(
  tenantId: string,
  folderId: string,
  fileName: string,
): string | null {
  if (!ID_RE.test(tenantId) || !ID_RE.test(folderId) || !FILE_RE.test(fileName)) {
    return null;
  }
  const fullPath = assertSafePath(path.join(VAULT_ROOT, tenantId, folderId, fileName));
  if (!fs.existsSync(fullPath)) return null;
  return fullPath;
}

export function readVaultFileByKey(tenantId: string, storageKey: string): Buffer | null {
  const parts = storageKey.split('/');
  if (parts.length !== 3 || parts[0] !== tenantId) {
    return null;
  }
  const resolved = resolveVaultFile(parts[0], parts[1], parts[2]);
  if (!resolved) return null;
  return fs.readFileSync(resolved);
}

export function deleteVaultFile(tenantId: string, folderId: string, fileName: string): boolean {
  const resolved = resolveVaultFile(tenantId, folderId, fileName);
  if (!resolved) return false;
  fs.unlinkSync(resolved);
  return true;
}

export function getTenantVaultUsage(tenantId: string): CloudVaultStats {
  if (!ID_RE.test(tenantId)) {
    return {
      tenantId,
      fileCount: 0,
      totalBytes: 0,
      foldersOnDisk: 0,
      storageProvider: 'server_cloud',
    };
  }
  const tenantDir = assertSafePath(path.join(VAULT_ROOT, tenantId));
  if (!fs.existsSync(tenantDir)) {
    return {
      tenantId,
      fileCount: 0,
      totalBytes: 0,
      foldersOnDisk: 0,
      storageProvider: 'server_cloud',
    };
  }

  let fileCount = 0;
  let totalBytes = 0;
  let foldersOnDisk = 0;

  const entries = fs.readdirSync(tenantDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      foldersOnDisk += 1;
      const subDir = assertSafePath(path.join(tenantDir, entry.name));
      const files = fs.readdirSync(subDir, { withFileTypes: true });
      for (const file of files) {
        if (file.isFile()) {
          const stat = fs.statSync(assertSafePath(path.join(subDir, file.name)));
          fileCount += 1;
          totalBytes += stat.size;
        }
      }
    }
  }

  return {
    tenantId,
    fileCount,
    totalBytes,
    foldersOnDisk,
    storageProvider: 'server_cloud',
  };
}
