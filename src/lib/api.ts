import { getIdToken } from './firebase.ts';
import type {
  ADRRecord,
  CloudVaultStats,
  Counterparty,
  DocumentCategory,
  DocumentRecord,
  ExtractedField,
  GraphEntity,
  GraphRelationship,
  InsightCitation,
  ModuleDefinition,
  OpenDecision,
  Permission,
  TransactionRecord,
  UserRole,
} from '../shared/types.ts';

async function authHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const token = await getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    ...(extra || {}),
  };
}

export async function fetchBaselineSpec(): Promise<{
  modules: ModuleDefinition[];
  rbac: Record<UserRole, Permission[]>;
  adrs: ADRRecord[];
  openDecisions: OpenDecision[];
}> {
  const res = await fetch('/api/v1/spec/baseline');
  if (!res.ok) {
    throw new Error('Gagal memuat baseline spesifikasi.');
  }
  return res.json();
}

export interface VaultUploadResponse {
  storageKey: string;
  storedFileName: string;
  sanitizedName: string;
  sizeBytes: number;
  storageProvider: 'server_cloud';
  ocrTextPreview: string | null;
}

export async function uploadFileToCloudVault(params: {
  tenantId: string;
  folderId: string;
  fileName: string;
  mimeType: string;
  base64Data: string;
}): Promise<VaultUploadResponse> {
  const res = await fetch('/api/v1/storage/upload', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const body = (await res.json()) as VaultUploadResponse & { error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Gagal mengunggah file ke cloud server.');
  }
  return body;
}

export async function fetchVaultFileBlob(storageKey: string): Promise<Blob> {
  const parts = storageKey.split('/');
  if (parts.length !== 3) {
    throw new Error('storageKey tidak valid.');
  }
  const url = `/api/v1/storage/files/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}/${encodeURIComponent(parts[2])}`;
  const res = await fetch(url, {
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error('File tidak tersedia pada Cloud Server Vault.');
  }
  return res.blob();
}

export async function deleteVaultFileByKey(storageKey: string): Promise<void> {
  const parts = storageKey.split('/');
  if (parts.length !== 3) return;
  const url = `/api/v1/storage/files/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}/${encodeURIComponent(parts[2])}`;
  await fetch(url, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
}

export async function fetchCloudVaultStats(tenantId: string): Promise<CloudVaultStats> {
  const res = await fetch(`/api/v1/storage/stats/${encodeURIComponent(tenantId)}`, {
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error('Gagal membaca statistik Cloud Server Vault.');
  }
  return res.json();
}

export async function runServerExtraction(params: {
  tenantId: string;
  storageKey?: string | null;
  mimeType: string;
  fileName: string;
  ocrText?: string | null;
}): Promise<{
  category: DocumentCategory;
  categoryConfidence: number;
  ocrText: string;
  documentNumber: string | null;
  fields: Array<{
    fieldName: string;
    label: string;
    rawValue: string;
    normalizedValue: string;
    dataType: 'string' | 'number' | 'date' | 'currency';
    confidence: number;
    pageNumber: number;
  }>;
}> {
  const res = await fetch('/api/v1/ai/extract', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const body = (await res.json()) as {
    result?: {
      category: DocumentCategory;
      categoryConfidence: number;
      ocrText: string;
      documentNumber: string | null;
      fields: Array<{
        fieldName: string;
        label: string;
        rawValue: string;
        normalizedValue: string;
        dataType: 'string' | 'number' | 'date' | 'currency';
        confidence: number;
        pageNumber: number;
      }>;
    };
    error?: string;
  };
  if (!res.ok || !body.result) {
    throw new Error(body.error || 'Ekstraksi dokumen AI gagal.');
  }
  return body.result;
}

export async function runServerAssistantQuery(params: {
  tenantName: string;
  question: string;
  documents: DocumentRecord[];
  fields: ExtractedField[];
  transactions: TransactionRecord[];
  counterparties: Counterparty[];
  entities: GraphEntity[];
  relationships: GraphRelationship[];
}): Promise<{
  summary: string;
  recordsUsed: string[];
  citations: InsightCitation[];
  methodNote: string;
  limitations: string;
  status: 'informational' | 'needs_review' | 'verified';
}> {
  const res = await fetch('/api/v1/ai/assistant', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const body = (await res.json()) as {
    answer?: {
      summary: string;
      recordsUsed: string[];
      citations: InsightCitation[];
      methodNote: string;
      limitations: string;
      status: 'informational' | 'needs_review' | 'verified';
    };
    error?: string;
  };
  if (!res.ok || !body.answer) {
    throw new Error(body.error || 'AI Assistant gagal memproses pertanyaan.');
  }
  return body.answer;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat.'));
    reader.readAsDataURL(file);
  });
}
