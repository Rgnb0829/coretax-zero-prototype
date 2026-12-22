export type UserRole = 'admin' | 'accountant' | 'viewer';

export type Permission =
  | 'documents:read'
  | 'documents:write'
  | 'documents:process'
  | 'extractions:review'
  | 'transactions:read'
  | 'transactions:write'
  | 'graph:read'
  | 'graph:review'
  | 'assistant:query'
  | 'audit:read'
  | 'data:export'
  | 'settings:manage';

export type ModuleCode =
  | 'M01'
  | 'M02'
  | 'M03'
  | 'M04'
  | 'M05'
  | 'M06'
  | 'M07'
  | 'M08'
  | 'M09'
  | 'M10';

export type DocumentStatus =
  | 'uploaded'
  | 'queued'
  | 'processing'
  | 'extracted'
  | 'needs_review'
  | 'verified'
  | 'failed'
  | 'archived';

export type DocumentCategory =
  | 'invoice'
  | 'receipt'
  | 'purchase_order'
  | 'payment_proof'
  | 'supporting_doc';

export type FieldVerificationStatus =
  | 'unverified'
  | 'needs_review'
  | 'corrected'
  | 'verified';

export type TransactionStatus =
  | 'draft'
  | 'in_review'
  | 'matched'
  | 'verified';

export type TransactionDirection = 'payable' | 'receivable';

export type GraphNodeType =
  | 'Tenant'
  | 'Company'
  | 'Counterparty'
  | 'Document'
  | 'Transaction';

export type GraphEdgeType =
  | 'OWNS'
  | 'ISSUED_BY'
  | 'ISSUED_TO'
  | 'SUPPORTS'
  | 'MATCHED_TO'
  | 'INVOLVES'
  | 'RECORDED_AS'
  | 'RELATED_TO';

export type EdgeVerificationStatus = 'proposed' | 'confirmed' | 'rejected';

export interface Tenant {
  id: string;
  name: string;
  code: string;
  segment: string;
  city: string;
  npwpMasked: string;
  planName: string;
  ownerId?: string;
  seeded?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  defaultTenantId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FolderRecord {
  id: string;
  tenantId: string;
  name: string;
  parentId: string;
  path: string;
  description?: string;
  ownerId: string;
  storagePrefix: string;
  createdAt: string;
  updatedAt: string;
}

export interface CloudVaultStats {
  tenantId: string;
  fileCount: number;
  totalBytes: number;
  foldersOnDisk: number;
  storageProvider: 'server_cloud';
}

export interface DatabaseCollectionStat {
  key: string;
  label: string;
  path: string;
  count: number | null;
  error?: string;
  description: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  title: string;
  photoURL?: string;
}

export interface Membership {
  id: string;
  userId: string;
  tenantId: string;
  role: UserRole;
  createdAt: string;
}

export interface ModuleDefinition {
  code: ModuleCode;
  name: string;
  description: string;
  inMvp: boolean;
  roadmapPhase: string;
  defaultEnabled: boolean;
}

export interface TenantModule {
  tenantId: string;
  moduleCode: ModuleCode;
  enabled: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface Company {
  id: string;
  tenantId: string;
  name: string;
  entityCode: string;
  npwpMasked: string;
  createdAt: string;
}

export interface DocumentVersion {
  id: string;
  tenantId: string;
  documentId: string;
  versionNumber: number;
  originalFileName: string;
  storageKey: string | null;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
}

export interface ProcessingJob {
  id: string;
  tenantId: string;
  documentId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  pipelineVersion: string;
  modelName: string;
  attempt: number;
  idempotencyKey: string;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface SyntheticLineItem {
  description: string;
  qty: number;
  unitPrice: number;
  amount: number;
}

export interface SyntheticPreviewContent {
  issuerName: string;
  issuerAddress: string;
  issuerNpwp: string;
  recipientName: string;
  docNumber: string;
  issueDate: string;
  dueDate?: string;
  currency: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  notes?: string;
  items: SyntheticLineItem[];
  rawOcrText: string;
}

export interface DocumentRecord {
  id: string;
  tenantId: string;
  companyId: string;
  folderId?: string;
  relativePath?: string;
  title: string;
  documentNumber: string | null;
  category: DocumentCategory;
  categoryConfidence: number;
  status: DocumentStatus;
  sourceLabel: string;
  mimeType: string;
  originalFileName: string;
  storageKey: string | null;
  sizeBytes: number;
  pageCount: number;
  uploadedBy: string;
  uploadedByName?: string;
  uploadedAt: string;
  processedAt: string | null;
  ocrText: string | null;
  lastError: string | null;
  syntheticPreview?: SyntheticPreviewContent | null;
  isSyntheticSeed: boolean;
}

export interface BoundingBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ExtractedField {
  id: string;
  tenantId: string;
  documentId: string;
  fieldName: string;
  label: string;
  rawValue: string;
  normalizedValue: string;
  dataType: 'string' | 'number' | 'date' | 'currency';
  confidence: number;
  sourceDocumentId: string;
  pageNumber: number;
  boundingBox: BoundingBox | null;
  modelName: string;
  modelVersion: string;
  extractionTimestamp: string;
  verificationStatus: FieldVerificationStatus;
  verifiedBy: string | null;
  verifiedAt: string | null;
}

export interface DocumentReview {
  id: string;
  tenantId: string;
  documentId: string;
  fieldId: string;
  fieldLabel: string;
  previousValue: string;
  newValue: string;
  action: 'corrected' | 'verified' | 'flagged';
  reason: string;
  reviewerId: string;
  reviewerName: string;
  reviewerRole: UserRole;
  createdAt: string;
}

export interface Counterparty {
  id: string;
  tenantId: string;
  name: string;
  kind: 'vendor' | 'customer' | 'related_party';
  npwpMasked: string;
  city: string;
  notes: string;
  createdAt: string;
}

export interface TransactionRecord {
  id: string;
  tenantId: string;
  companyId: string;
  referenceCode: string;
  counterpartyId: string | null;
  counterpartyName: string;
  direction: TransactionDirection;
  category: string;
  description: string;
  transactionDate: string;
  currency: string;
  amount: number;
  status: TransactionStatus;
  linkedDocIds?: string[];
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionDocumentLink {
  id: string;
  tenantId: string;
  transactionId: string;
  documentId: string;
  linkedBy: string;
  linkedAt: string;
  matchReason: string;
}

export interface DuplicateCandidate {
  transactionId: string;
  duplicateOfId: string;
  duplicateOfRef: string;
  score: number;
  reasons: string[];
}

export interface MatchSuggestion {
  transactionId: string;
  referenceCode: string;
  counterpartyName: string;
  amount: number;
  transactionDate: string;
  score: number;
  reasons: string[];
}

export interface GraphEntity {
  id: string;
  tenantId: string;
  entityType: GraphNodeType;
  refId: string;
  label: string;
  subtitle: string;
}

export interface GraphRelationship {
  id: string;
  tenantId: string;
  sourceEntityId: string;
  targetEntityId: string;
  relationType: GraphEdgeType;
  provenanceSource: string;
  provenanceRecordId: string;
  confidence: number;
  status: EdgeVerificationStatus;
  reviewerName: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface InsightCitation {
  type: 'document' | 'transaction' | 'counterparty' | 'relationship';
  id: string;
  label: string;
  detail: string;
}

export interface AIInsight {
  id: string;
  tenantId: string;
  userId: string;
  userName: string;
  question: string;
  summary: string;
  recordsUsed: string[];
  citations: InsightCitation[];
  retrievedAt: string;
  methodNote: string;
  limitations: string;
  status: 'informational' | 'needs_review' | 'verified';
  modelName: string;
}

export interface AuditLog {
  id: string;
  tenantId: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface ADRRecord {
  id: string;
  title: string;
  status: 'Proposed' | 'TBD' | 'Must design' | 'Must research';
  summary: string;
}

export interface OpenDecision {
  id: string;
  topic: string;
  owner: string;
  status: 'TBD';
}

export interface SessionInfo {
  token: string;
  user: User;
  tenant: Tenant;
  role: UserRole;
  permissions: Permission[];
  enabledModules: ModuleCode[];
}

export interface AuthOption {
  membershipId: string;
  user: User;
  tenant: Tenant;
  role: UserRole;
}

export interface DashboardMetrics {
  totalDocuments: number;
  uploadedOrQueued: number;
  processing: number;
  needsReview: number;
  verified: number;
  failed: number;
  archived: number;
  totalTransactions: number;
  matchedTransactions: number;
  unmatchedTransactions: number;
  totalAmountIdr: number;
  duplicateCount: number;
  proposedRelationsCount: number;
  confirmedRelationsCount: number;
  lowConfidenceFieldsCount: number;
}
