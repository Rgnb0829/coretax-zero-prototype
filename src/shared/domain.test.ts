import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDashboardMetrics,
  classifyConfidence,
  detectDuplicateCandidates,
  escapeCsvCell,
  formatBytes,
  hasPermission,
  parseFolderRelativePath,
  sanitizeFolderSegment,
  suggestDocumentMatches,
  validateUploadMeta,
} from './domain.ts';
import type { DocumentRecord, ExtractedField, TransactionRecord } from './types.ts';

test('RBAC matrix enforces least privilege across roles', () => {
  assert.equal(hasPermission('admin', 'settings:manage'), true);
  assert.equal(hasPermission('admin', 'data:export'), true);
  assert.equal(hasPermission('accountant', 'extractions:review'), true);
  assert.equal(hasPermission('accountant', 'settings:manage'), false);
  assert.equal(hasPermission('viewer', 'documents:read'), true);
  assert.equal(hasPermission('viewer', 'documents:write'), false);
  assert.equal(hasPermission('viewer', 'extractions:review'), false);
  assert.equal(hasPermission('viewer', 'data:export'), false);
});

test('Upload validation rejects unsupported types, empty files, and oversize files', () => {
  const valid = validateUploadMeta({
    fileName: 'invoices/INV-2026-01.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 256000,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.sanitizedName, 'INV-2026-01.pdf');

  const badExt = validateUploadMeta({
    fileName: 'malware.exe',
    mimeType: 'application/octet-stream',
    sizeBytes: 1024,
  });
  assert.equal(badExt.ok, false);

  const tooBig = validateUploadMeta({
    fileName: 'huge.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 12 * 1024 * 1024,
  });
  assert.equal(tooBig.ok, false);

  const empty = validateUploadMeta({
    fileName: 'blank.png',
    mimeType: 'image/png',
    sizeBytes: 0,
  });
  assert.equal(empty.ok, false);
});

test('Confidence bands separate high, medium, and low review requirements', () => {
  assert.equal(classifyConfidence(0.94).level, 'high');
  assert.equal(classifyConfidence(0.94).requiresReview, false);
  assert.equal(classifyConfidence(0.76).level, 'medium');
  assert.equal(classifyConfidence(0.76).requiresReview, true);
  assert.equal(classifyConfidence(0.58).level, 'low');
  assert.equal(classifyConfidence(0.58).requiresReview, true);
});

test('Duplicate detector flags matching vendor, amount, and date within same tenant only', () => {
  const txs: TransactionRecord[] = [
    {
      id: 't1',
      tenantId: 'ten-a',
      companyId: 'c1',
      referenceCode: 'TX-001',
      counterpartyId: 'cp1',
      counterpartyName: 'PT Sinar Jaya Mandiri',
      direction: 'payable',
      category: 'Operasional',
      description: 'Pengiriman armada Desember',
      transactionDate: '2026-12-10',
      currency: 'IDR',
      amount: 18500000,
      status: 'in_review',
      createdBy: 'u1',
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    },
    {
      id: 't2',
      tenantId: 'ten-a',
      companyId: 'c1',
      referenceCode: 'TX-002',
      counterpartyId: 'cp1',
      counterpartyName: 'PT Sinar Jaya Mandiri',
      direction: 'payable',
      category: 'Operasional',
      description: 'Salinan tagihan armada Desember',
      transactionDate: '2026-12-11',
      currency: 'IDR',
      amount: 18500000,
      status: 'draft',
      createdBy: 'u1',
      createdAt: '2026-12-11T00:00:00Z',
      updatedAt: '2026-12-11T00:00:00Z',
    },
    {
      id: 't3',
      tenantId: 'ten-b',
      companyId: 'c2',
      referenceCode: 'TX-003',
      counterpartyId: 'cp2',
      counterpartyName: 'PT Sinar Jaya Mandiri',
      direction: 'payable',
      category: 'Operasional',
      description: 'Transaksi tenant berbeda',
      transactionDate: '2026-12-10',
      currency: 'IDR',
      amount: 18500000,
      status: 'draft',
      createdBy: 'u2',
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    },
  ];

  const dupes = detectDuplicateCandidates(txs);
  assert.equal(dupes.length, 1);
  assert.equal(dupes[0].transactionId, 't2');
  assert.equal(dupes[0].duplicateOfId, 't1');
});

test('Document match suggestions handle Indonesian numeric formatting and tenant isolation', () => {
  const doc: DocumentRecord = {
    id: 'd1',
    tenantId: 'ten-a',
    companyId: 'c1',
    title: 'Invoice Sinar Jaya',
    documentNumber: 'INV-900',
    category: 'invoice',
    categoryConfidence: 0.92,
    status: 'needs_review',
    sourceLabel: 'Upload',
    mimeType: 'application/pdf',
    originalFileName: 'inv-900.pdf',
    storageKey: null,
    sizeBytes: 1000,
    pageCount: 1,
    uploadedBy: 'u1',
    uploadedAt: '2026-12-12T00:00:00Z',
    processedAt: '2026-12-12T00:01:00Z',
    ocrText: null,
    lastError: null,
    isSyntheticSeed: true,
  };

  const fields: ExtractedField[] = [
    {
      id: 'f1',
      tenantId: 'ten-a',
      documentId: 'd1',
      fieldName: 'total_amount',
      label: 'Total',
      rawValue: 'Rp 18.500.000',
      normalizedValue: '18.500.000',
      dataType: 'currency',
      confidence: 0.95,
      sourceDocumentId: 'd1',
      pageNumber: 1,
      boundingBox: null,
      modelName: 'gemini-helium',
      modelVersion: 'v1',
      extractionTimestamp: '2026-12-12T00:01:00Z',
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
    },
    {
      id: 'f2',
      tenantId: 'ten-a',
      documentId: 'd1',
      fieldName: 'counterparty_name',
      label: 'Vendor',
      rawValue: 'PT Sinar Jaya Mandiri',
      normalizedValue: 'PT Sinar Jaya Mandiri',
      dataType: 'string',
      confidence: 0.91,
      sourceDocumentId: 'd1',
      pageNumber: 1,
      boundingBox: null,
      modelName: 'gemini-helium',
      modelVersion: 'v1',
      extractionTimestamp: '2026-12-12T00:01:00Z',
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
    },
  ];

  const txs: TransactionRecord[] = [
    {
      id: 'tx-match',
      tenantId: 'ten-a',
      companyId: 'c1',
      referenceCode: 'TX-900',
      counterpartyId: 'cp1',
      counterpartyName: 'PT Sinar Jaya Mandiri',
      direction: 'payable',
      category: 'Jasa',
      description: 'Tagihan INV-900',
      transactionDate: '2026-12-12',
      currency: 'IDR',
      amount: 18500000,
      status: 'draft',
      createdBy: 'u1',
      createdAt: '2026-12-12T00:00:00Z',
      updatedAt: '2026-12-12T00:00:00Z',
    },
    {
      id: 'tx-other-tenant',
      tenantId: 'ten-b',
      companyId: 'c2',
      referenceCode: 'TX-900',
      counterpartyId: 'cp9',
      counterpartyName: 'PT Sinar Jaya Mandiri',
      direction: 'payable',
      category: 'Jasa',
      description: 'Tagihan INV-900',
      transactionDate: '2026-12-12',
      currency: 'IDR',
      amount: 18500000,
      status: 'draft',
      createdBy: 'u2',
      createdAt: '2026-12-12T00:00:00Z',
      updatedAt: '2026-12-12T00:00:00Z',
    },
  ];

  const suggestions = suggestDocumentMatches(doc, fields, txs, []);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].transactionId, 'tx-match');
  assert.ok(suggestions[0].score >= 0.8);
});

test('CSV export escapes quotes and neutralizes spreadsheet formulas', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  assert.equal(escapeCsvCell('Vendor "A"'), '"Vendor ""A"""');
  assert.equal(escapeCsvCell(null), '""');
});

test('Dashboard metrics accurately aggregate statuses excluding archived documents', () => {
  const docs: DocumentRecord[] = [
    {
      id: 'd1',
      tenantId: 't1',
      companyId: 'c1',
      title: 'A',
      documentNumber: '1',
      category: 'invoice',
      categoryConfidence: 0.9,
      status: 'verified',
      sourceLabel: 's',
      mimeType: 'application/pdf',
      originalFileName: 'a.pdf',
      storageKey: null,
      sizeBytes: 10,
      pageCount: 1,
      uploadedBy: 'u1',
      uploadedAt: '2026-12-01T00:00:00Z',
      processedAt: null,
      ocrText: null,
      lastError: null,
      isSyntheticSeed: true,
    },
    {
      id: 'd2',
      tenantId: 't1',
      companyId: 'c1',
      title: 'B',
      documentNumber: '2',
      category: 'receipt',
      categoryConfidence: 0.8,
      status: 'needs_review',
      sourceLabel: 's',
      mimeType: 'image/png',
      originalFileName: 'b.png',
      storageKey: null,
      sizeBytes: 10,
      pageCount: 1,
      uploadedBy: 'u1',
      uploadedAt: '2026-12-01T00:00:00Z',
      processedAt: null,
      ocrText: null,
      lastError: null,
      isSyntheticSeed: true,
    },
    {
      id: 'd3',
      tenantId: 't1',
      companyId: 'c1',
      title: 'C',
      documentNumber: '3',
      category: 'receipt',
      categoryConfidence: 0.8,
      status: 'archived',
      sourceLabel: 's',
      mimeType: 'image/png',
      originalFileName: 'c.png',
      storageKey: null,
      sizeBytes: 10,
      pageCount: 1,
      uploadedBy: 'u1',
      uploadedAt: '2026-12-01T00:00:00Z',
      processedAt: null,
      ocrText: null,
      lastError: null,
      isSyntheticSeed: true,
    },
  ];
  const m = buildDashboardMetrics(docs, [], [], [], [], []);
  assert.equal(m.totalDocuments, 2);
  assert.equal(m.verified, 1);
  assert.equal(m.needsReview, 1);
  assert.equal(m.archived, 1);
});

test('Folder path parsing strips traversal segments and formats byte sizes safely', () => {
  const parsed = parseFolderRelativePath('../Q4 2026/./Invoices/inv-01.pdf');
  assert.deepEqual(parsed.folderSegments, ['Q4 2026', 'Invoices']);
  assert.equal(parsed.fileName, 'inv-01.pdf');
  assert.equal(parsed.normalizedRelativePath, 'Q4 2026/Invoices/inv-01.pdf');

  assert.equal(sanitizeFolderSegment('..'), 'Folder');
  assert.equal(sanitizeFolderSegment(' Pajak/2026 '), 'Pajak2026');
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(2 * 1024 * 1024), '2.00 MB');
});

