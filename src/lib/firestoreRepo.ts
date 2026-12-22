import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  MODULE_CATALOG,
  parseFolderRelativePath,
  sanitizeFolderSegment,
} from '../shared/domain.ts';
import type {
  AIInsight,
  AuditLog,
  Counterparty,
  DatabaseCollectionStat,
  DocumentCategory,
  DocumentRecord,
  DocumentReview,
  DocumentStatus,
  ExtractedField,
  FolderRecord,
  GraphEdgeType,
  GraphEntity,
  GraphNodeType,
  GraphRelationship,
  InsightCitation,
  ModuleCode,
  Tenant,
  TenantModule,
  TransactionDirection,
  TransactionRecord,
  TransactionStatus,
  UserProfile,
  UserRole,
} from '../shared/types.ts';

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

function safeDisplayName(user: FirebaseUser): string {
  const raw = (user.displayName || user.email?.split('@')[0] || 'Pengguna CORTEX').trim();
  return raw.slice(0, 120) || 'Pengguna CORTEX';
}

function normalizeTenantCode(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
  return cleaned.length >= 2 ? cleaned : 'ORG-01';
}

export interface WorkspaceContext {
  tenant: Tenant;
  role: UserRole;
  enabledModules: ModuleCode[];
}

export async function syncUserProfile(user: FirebaseUser): Promise<UserProfile> {
  const ref = doc(db, 'users', user.uid);
  const path = `users/${user.uid}`;
  try {
    const snap = await getDoc(ref);
    const displayName = safeDisplayName(user);
    const photoURL = user.photoURL && user.photoURL.length <= 500 ? user.photoURL : undefined;

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        email: (user.email || '').slice(0, 200),
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(ref, payload);
      return {
        uid: user.uid,
        email: user.email || '',
        displayName,
        photoURL,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    const existing = snap.data();
    const updatePayload: Record<string, unknown> = {
      displayName,
      updatedAt: serverTimestamp(),
    };
    if (photoURL) updatePayload.photoURL = photoURL;
    await updateDoc(ref, updatePayload);

    return {
      uid: user.uid,
      email: String(existing.email || user.email || ''),
      displayName,
      photoURL: photoURL || (typeof existing.photoURL === 'string' ? existing.photoURL : undefined),
      defaultTenantId:
        typeof existing.defaultTenantId === 'string' ? existing.defaultTenantId : undefined,
      createdAt: tsToIso(existing.createdAt),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function setDefaultTenantForUser(uid: string, tenantId: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      defaultTenantId: tenantId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createTenantWorkspace(
  user: FirebaseUser,
  input: { name: string; code: string; segment?: string; city?: string },
): Promise<Tenant> {
  const tenantId = makeId('ten');
  const displayName = safeDisplayName(user);
  const name = input.name.trim().slice(0, 120);
  const code = normalizeTenantCode(input.code || name.slice(0, 6));
  const segment = (input.segment?.trim() || 'Enterprise & Akuntansi').slice(0, 120);
  const city = (input.city?.trim() || 'Jakarta').slice(0, 80);

  const batch = writeBatch(db);
  batch.set(doc(db, 'tenants', tenantId), {
    name,
    code,
    segment,
    city,
    ownerId: user.uid,
    planName: 'MVP 1.0 · Cloud Vault',
    seeded: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tenants', tenantId, 'members', user.uid), {
    uid: user.uid,
    tenantId,
    role: 'admin',
    displayName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const mod of MODULE_CATALOG.filter((m) => m.inMvp)) {
    batch.set(doc(db, 'tenants', tenantId, 'modules', mod.code), {
      moduleCode: mod.code,
      enabled: mod.defaultEnabled,
      updatedBy: displayName,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'tenants', tenantId, 'graphEntities', `ent_ten_${tenantId}`), {
    tenantId,
    entityType: 'Tenant',
    refId: tenantId,
    label: name,
    subtitle: `${segment} · ${city}`.slice(0, 140),
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tenants', tenantId, 'auditLogs', makeId('aud')), {
    tenantId,
    actorId: user.uid,
    actorName: displayName,
    actorRole: 'admin',
    action: 'tenant.created',
    resourceType: 'tenant',
    resourceId: tenantId,
    summary: `Membuat workspace organisasi "${name}" (${code}).`.slice(0, 400),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await setDefaultTenantForUser(user.uid, tenantId);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tenants/${tenantId}`);
  }

  return {
    id: tenantId,
    name,
    code,
    segment,
    city,
    npwpMasked: '—',
    planName: 'MVP 1.0 · Cloud Vault',
    ownerId: user.uid,
    seeded: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function listUserTenants(uid: string): Promise<Tenant[]> {
  const path = 'tenants';
  try {
    const q = query(collection(db, 'tenants'), where('ownerId', '==', uid), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapTenant(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

function mapTenant(id: string, data: Record<string, unknown>): Tenant {
  return {
    id,
    name: String(data.name || ''),
    code: String(data.code || ''),
    segment: String(data.segment || ''),
    city: String(data.city || ''),
    npwpMasked: '—',
    planName: String(data.planName || 'MVP 1.0'),
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    seeded: Boolean(data.seeded),
    createdAt: tsToIso(data.createdAt),
    updatedAt: data.updatedAt ? tsToIso(data.updatedAt) : undefined,
  };
}

export async function ensureDefaultTenantForUser(
  user: FirebaseUser,
  profile: UserProfile,
): Promise<{ tenants: Tenant[]; activeTenant: Tenant }> {
  const tenants = await listUserTenants(user.uid);
  if (tenants.length > 0) {
    const matched = profile.defaultTenantId
      ? tenants.find((t) => t.id === profile.defaultTenantId)
      : undefined;
    return { tenants, activeTenant: matched || tenants[0] };
  }

  const label = safeDisplayName(user);
  const created = await createTenantWorkspace(user, {
    name: `PT ${label.split(' ')[0]} Mandiri`.slice(0, 120),
    code: 'COR-01',
    segment: 'Organisasi Utama',
    city: 'Jakarta',
  });
  return { tenants: [created], activeTenant: created };
}

export async function loadWorkspaceContext(
  tenantId: string,
  uid: string,
): Promise<WorkspaceContext> {
  try {
    const [tenantSnap, memberSnap, modulesSnap] = await Promise.all([
      getDoc(doc(db, 'tenants', tenantId)),
      getDoc(doc(db, 'tenants', tenantId, 'members', uid)),
      getDocs(query(collection(db, 'tenants', tenantId, 'modules'), limit(10))),
    ]);

    if (!tenantSnap.exists()) {
      throw new Error('Workspace organisasi tidak ditemukan.');
    }

    const tenant = mapTenant(tenantSnap.id, tenantSnap.data());
    const role: UserRole = memberSnap.exists()
      ? ((memberSnap.data().role as UserRole) || 'viewer')
      : tenant.ownerId === uid
        ? 'admin'
        : 'viewer';

    const enabledModules: ModuleCode[] = [];
    for (const m of modulesSnap.docs) {
      const data = m.data();
      if (data.enabled) {
        enabledModules.push(m.id as ModuleCode);
      }
    }

    return { tenant, role, enabledModules };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `tenants/${tenantId}`);
  }
}

export async function writeAuditLog(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  input: { action: string; resourceType: string; resourceId: string; summary: string },
): Promise<void> {
  const path = `tenants/${tenantId}/auditLogs`;
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'auditLogs', makeId('aud')), {
      tenantId,
      actorId: user.uid,
      actorName: safeDisplayName(user),
      actorRole: role,
      action: input.action.slice(0, 80),
      resourceType: input.resourceType.slice(0, 60),
      resourceId: input.resourceId.slice(0, 128),
      summary: input.summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Folders ---
export async function listFolders(tenantId: string): Promise<FolderRecord[]> {
  const path = `tenants/${tenantId}/folders`;
  try {
    const q = query(
      collection(db, 'tenants', tenantId, 'folders'),
      orderBy('path', 'asc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        tenantId: String(data.tenantId),
        name: String(data.name),
        parentId: String(data.parentId || 'root'),
        path: String(data.path),
        description: typeof data.description === 'string' ? data.description : undefined,
        ownerId: String(data.ownerId),
        storagePrefix: String(data.storagePrefix || `${tenantId}/${d.id}`),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createFolder(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  input: { name: string; parentId?: string; parentPath?: string; description?: string },
): Promise<FolderRecord> {
  const cleanName = sanitizeFolderSegment(input.name);
  const parentId = input.parentId && input.parentId.trim() ? input.parentId.trim() : 'root';
  const parentPath = input.parentPath && input.parentPath !== '/' ? input.parentPath.replace(/\/$/, '') : '';
  const folderPath = `${parentPath}/${cleanName}`.slice(0, 500);
  const folderId = makeId('fld');
  const storagePrefix = `${tenantId}/${folderId}`;

  const payload: Record<string, unknown> = {
    tenantId,
    name: cleanName.slice(0, 120),
    parentId: parentId.slice(0, 128),
    path: folderPath,
    ownerId: user.uid,
    storagePrefix,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.description?.trim()) {
    payload.description = input.description.trim().slice(0, 300);
  }

  try {
    await setDoc(doc(db, 'tenants', tenantId, 'folders', folderId), payload);
    await writeAuditLog(tenantId, user, role, {
      action: 'folder.created',
      resourceType: 'folder',
      resourceId: folderId,
      summary: `Membuat folder cloud "${folderPath}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${tenantId}/folders/${folderId}`);
  }

  return {
    id: folderId,
    tenantId,
    name: cleanName,
    parentId,
    path: folderPath,
    description: input.description?.trim() || undefined,
    ownerId: user.uid,
    storagePrefix,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function ensureFolderPath(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  rawRelativePath: string,
  existingFolders: FolderRecord[],
  baseFolder?: FolderRecord | null,
): Promise<{ folderId: string; folderPath: string; normalizedRelativePath: string; createdFolders: FolderRecord[] }> {
  const parsed = parseFolderRelativePath(rawRelativePath);
  const createdFolders: FolderRecord[] = [];
  let currentParentId = baseFolder?.id || 'root';
  let currentParentPath = baseFolder?.path || '';
  const all = [...existingFolders];

  for (const segment of parsed.folderSegments) {
    const candidatePath = `${currentParentPath === '/' ? '' : currentParentPath}/${segment}`;
    let found = all.find((f) => f.path.toLowerCase() === candidatePath.toLowerCase());
    if (!found) {
      found = await createFolder(tenantId, user, role, {
        name: segment,
        parentId: currentParentId,
        parentPath: currentParentPath,
        description: 'Dibuat otomatis dari unggahan folder.',
      });
      all.push(found);
      createdFolders.push(found);
    }
    currentParentId = found.id;
    currentParentPath = found.path;
  }

  return {
    folderId: currentParentId,
    folderPath: currentParentPath || '/',
    normalizedRelativePath: parsed.normalizedRelativePath,
    createdFolders,
  };
}

export async function deleteFolder(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  folder: FolderRecord,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'folders', folder.id));
    await writeAuditLog(tenantId, user, role, {
      action: 'folder.deleted',
      resourceType: 'folder',
      resourceId: folder.id,
      summary: `Menghapus folder cloud "${folder.path}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}/folders/${folder.id}`);
  }
}

// --- Documents ---
function mapDocument(id: string, data: Record<string, unknown>): DocumentRecord {
  const uploadedAt = tsToIso(data.createdAt);
  return {
    id,
    tenantId: String(data.tenantId || ''),
    companyId: String(data.tenantId || ''),
    folderId: typeof data.folderId === 'string' ? data.folderId : 'root',
    relativePath: typeof data.relativePath === 'string' ? data.relativePath : undefined,
    title: String(data.title || 'Dokumen'),
    documentNumber: typeof data.documentNumber === 'string' ? data.documentNumber : null,
    category: (data.category as DocumentCategory) || 'supporting_doc',
    categoryConfidence: Number(data.categoryConfidence || 0),
    status: (data.status as DocumentStatus) || 'uploaded',
    sourceLabel: String(data.sourceLabel || 'Cloud Server Vault'),
    mimeType: String(data.mimeType || 'application/octet-stream'),
    originalFileName: String(data.originalFileName || 'document'),
    storageKey: typeof data.storageKey === 'string' ? data.storageKey : null,
    sizeBytes: Number(data.sizeBytes || 0),
    pageCount: Number(data.pageCount || 1),
    uploadedBy: String(data.uploadedByName || data.uploadedBy || '—'),
    uploadedByName: String(data.uploadedByName || '—'),
    uploadedAt,
    processedAt: data.updatedAt ? tsToIso(data.updatedAt) : null,
    ocrText: typeof data.ocrText === 'string' ? data.ocrText : null,
    lastError: typeof data.lastError === 'string' ? data.lastError : null,
    syntheticPreview: null,
    isSyntheticSeed: Boolean(data.isSyntheticSeed),
  };
}

export async function listDocuments(tenantId: string): Promise<DocumentRecord[]> {
  const path = `tenants/${tenantId}/documents`;
  try {
    const q = query(
      collection(db, 'tenants', tenantId, 'documents'),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocument(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createDocumentRecord(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  input: {
    folderId: string;
    relativePath?: string;
    title: string;
    originalFileName: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
    sourceLabel?: string;
    ocrText?: string;
    category?: DocumentCategory;
    status?: DocumentStatus;
  },
): Promise<DocumentRecord> {
  const docId = makeId('doc');
  const displayName = safeDisplayName(user);
  const payload: Record<string, unknown> = {
    tenantId,
    folderId: (input.folderId || 'root').slice(0, 128),
    title: input.title.trim().slice(0, 200) || input.originalFileName.slice(0, 200),
    category: input.category || 'supporting_doc',
    categoryConfidence: 0,
    status: input.status || 'uploaded',
    sourceLabel: (input.sourceLabel || 'Cloud Server Vault').slice(0, 100),
    mimeType: input.mimeType.slice(0, 100),
    originalFileName: input.originalFileName.slice(0, 180),
    storageKey: input.storageKey.slice(0, 300),
    sizeBytes: Math.min(10485760, Math.max(0, input.sizeBytes)),
    pageCount: 1,
    uploadedBy: user.uid,
    uploadedByName: displayName,
    isSyntheticSeed: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.relativePath) {
    payload.relativePath = input.relativePath.slice(0, 500);
  }
  if (input.ocrText) {
    payload.ocrText = input.ocrText.slice(0, 15000);
  }

  try {
    await setDoc(doc(db, 'tenants', tenantId, 'documents', docId), payload);
    await writeAuditLog(tenantId, user, role, {
      action: 'document.uploaded',
      resourceType: 'document',
      resourceId: docId,
      summary: `Mengunggah "${payload.title}" ke Cloud Server Vault (${Math.max(1, Math.round(input.sizeBytes / 1024))} KB).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${tenantId}/documents/${docId}`);
  }

  return mapDocument(docId, {
    ...payload,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

export async function moveDocumentToFolder(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  documentId: string,
  targetFolderId: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'documents', documentId), {
      folderId: targetFolderId,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(tenantId, user, role, {
      action: 'document.moved',
      resourceType: 'document',
      resourceId: documentId,
      summary: `Memindahkan dokumen ke folder "${targetFolderId}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}/documents/${documentId}`);
  }
}

export async function deleteDocumentRecord(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  docRecord: DocumentRecord,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'documents', docRecord.id));
    await writeAuditLog(tenantId, user, role, {
      action: 'document.deleted',
      resourceType: 'document',
      resourceId: docRecord.id,
      summary: `Menghapus metadata dokumen "${docRecord.title}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}/documents/${docRecord.id}`);
  }
}

function mapExtractedField(id: string, data: Record<string, unknown>): ExtractedField {
  return {
    id,
    tenantId: String(data.tenantId || ''),
    documentId: String(data.documentId || ''),
    fieldName: String(data.fieldName || ''),
    label: String(data.label || ''),
    rawValue: String(data.rawValue || ''),
    normalizedValue: String(data.normalizedValue || ''),
    dataType: (data.dataType as ExtractedField['dataType']) || 'string',
    confidence: Number(data.confidence || 0),
    sourceDocumentId: String(data.documentId || ''),
    pageNumber: Number(data.pageNumber || 1),
    boundingBox: null,
    modelName: String(data.modelName || 'gemini-helium'),
    modelVersion: String(data.modelVersion || 'interactions-v1'),
    extractionTimestamp: tsToIso(data.createdAt),
    verificationStatus: (data.verificationStatus as ExtractedField['verificationStatus']) || 'unverified',
    verifiedBy: typeof data.verifiedBy === 'string' ? data.verifiedBy : null,
    verifiedAt: data.updatedAt ? tsToIso(data.updatedAt) : null,
  };
}

function mapReview(id: string, data: Record<string, unknown>): DocumentReview {
  return {
    id,
    tenantId: String(data.tenantId || ''),
    documentId: String(data.documentId || ''),
    fieldId: String(data.fieldId || ''),
    fieldLabel: String(data.fieldLabel || ''),
    previousValue: String(data.previousValue || ''),
    newValue: String(data.newValue || ''),
    action: (data.action as DocumentReview['action']) || 'verified',
    reason: String(data.reason || ''),
    reviewerId: String(data.reviewerId || ''),
    reviewerName: String(data.reviewerName || ''),
    reviewerRole: (data.reviewerRole as UserRole) || 'accountant',
    createdAt: tsToIso(data.createdAt),
  };
}

export async function getDocumentDetail(
  tenantId: string,
  documentId: string,
): Promise<{
  document: DocumentRecord;
  fields: ExtractedField[];
  reviews: DocumentReview[];
}> {
  try {
    const [docSnap, fieldsSnap, reviewsSnap] = await Promise.all([
      getDoc(doc(db, 'tenants', tenantId, 'documents', documentId)),
      getDocs(query(collection(db, 'tenants', tenantId, 'documents', documentId, 'extractedFields'), limit(50))),
      getDocs(
        query(
          collection(db, 'tenants', tenantId, 'documents', documentId, 'reviews'),
          orderBy('createdAt', 'desc'),
          limit(50),
        ),
      ),
    ]);
    if (!docSnap.exists()) {
      throw new Error('Dokumen tidak ditemukan pada tenant aktif.');
    }
    return {
      document: mapDocument(docSnap.id, docSnap.data()),
      fields: fieldsSnap.docs.map((f) => mapExtractedField(f.id, f.data())),
      reviews: reviewsSnap.docs.map((r) => mapReview(r.id, r.data())),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `tenants/${tenantId}/documents/${documentId}`);
  }
}

export async function saveExtractionResults(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  documentId: string,
  result: {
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
  },
): Promise<{ status: DocumentStatus; fieldCount: number }> {
  const hasLow = result.fields.some((f) => f.confidence < 0.85);
  const nextStatus: DocumentStatus = hasLow ? 'needs_review' : 'extracted';

  try {
    const docUpdate: Record<string, unknown> = {
      category: result.category,
      categoryConfidence: Math.max(0, Math.min(1, result.categoryConfidence || 0.5)),
      ocrText: (result.ocrText || '').slice(0, 15000),
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (result.documentNumber) {
      docUpdate.documentNumber = result.documentNumber.slice(0, 100);
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'tenants', tenantId, 'documents', documentId), docUpdate);

    for (const f of result.fields.slice(0, 30)) {
      const conf = Math.max(0, Math.min(1, Number(f.confidence) || 0.5));
      batch.set(doc(db, 'tenants', tenantId, 'documents', documentId, 'extractedFields', makeId('ef')), {
        tenantId,
        documentId,
        fieldName: f.fieldName.slice(0, 80),
        label: f.label.slice(0, 120),
        rawValue: String(f.rawValue || '').slice(0, 500),
        normalizedValue: String(f.normalizedValue || '').slice(0, 500),
        dataType: f.dataType || 'string',
        confidence: conf,
        pageNumber: Math.max(1, Math.min(500, Number(f.pageNumber) || 1)),
        modelName: 'gemini-helium',
        modelVersion: 'interactions-v1',
        verificationStatus: conf < 0.75 ? 'needs_review' : 'unverified',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'tenants', tenantId, 'graphEntities', `ent_doc_${documentId}`), {
      tenantId,
      entityType: 'Document',
      refId: documentId,
      label: (result.documentNumber || documentId).slice(0, 140),
      subtitle: `${result.category} · ${nextStatus}`.slice(0, 140),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    await writeAuditLog(tenantId, user, role, {
      action: 'document.extraction_completed',
      resourceType: 'document',
      resourceId: documentId,
      summary: `Ekstraksi AI selesai (${result.fields.length} field, status: ${nextStatus}).`,
    });
    return { status: nextStatus, fieldCount: result.fields.length };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tenants/${tenantId}/documents/${documentId}`);
  }
}

export async function markDocumentFailed(
  tenantId: string,
  documentId: string,
  errorMessage: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'documents', documentId), {
      status: 'failed',
      lastError: errorMessage.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}/documents/${documentId}`);
  }
}

export async function updateDocumentStatus(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  docRecord: DocumentRecord,
  nextStatus: DocumentStatus,
): Promise<void> {
  const displayName = safeDisplayName(user);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tenants', tenantId, 'documents', docRecord.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    if (nextStatus === 'verified') {
      const fieldsSnap = await getDocs(
        query(collection(db, 'tenants', tenantId, 'documents', docRecord.id, 'extractedFields'), limit(50)),
      );
      for (const f of fieldsSnap.docs) {
        if (f.data().verificationStatus !== 'verified') {
          batch.update(f.ref, {
            verificationStatus: 'verified',
            verifiedBy: displayName,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    await batch.commit();
    await writeAuditLog(tenantId, user, role, {
      action: `document.${nextStatus}`,
      resourceType: 'document',
      resourceId: docRecord.id,
      summary: `Mengubah status dokumen "${docRecord.title}" menjadi ${nextStatus}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}/documents/${docRecord.id}`);
  }
}

export async function reviewExtractedField(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  field: ExtractedField,
  input: { action: 'corrected' | 'verified' | 'flagged'; normalizedValue: string; reason: string },
): Promise<void> {
  const displayName = safeDisplayName(user);
  const nextStatus =
    input.action === 'verified' ? 'verified' : input.action === 'corrected' ? 'corrected' : 'needs_review';
  const batch = writeBatch(db);
  batch.update(doc(db, 'tenants', tenantId, 'documents', field.documentId, 'extractedFields', field.id), {
    normalizedValue: input.normalizedValue.trim().slice(0, 500),
    verificationStatus: nextStatus,
    verifiedBy: displayName,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'documents', field.documentId, 'reviews', makeId('rev')), {
    tenantId,
    documentId: field.documentId,
    fieldId: field.id,
    fieldLabel: field.label.slice(0, 120),
    previousValue: field.normalizedValue.slice(0, 500),
    newValue: input.normalizedValue.trim().slice(0, 500),
    action: input.action,
    reason: (input.reason.trim() || `Review oleh ${displayName}`).slice(0, 400),
    reviewerId: user.uid,
    reviewerName: displayName,
    reviewerRole: role,
    createdAt: serverTimestamp(),
  });
  if (input.action === 'flagged') {
    batch.update(doc(db, 'tenants', tenantId, 'documents', field.documentId), {
      status: 'needs_review',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    await writeAuditLog(tenantId, user, role, {
      action: `extraction.${input.action}`,
      resourceType: 'extracted_field',
      resourceId: field.id,
      summary: `${input.action === 'corrected' ? 'Mengoreksi' : input.action === 'verified' ? 'Menyetujui' : 'Menandai'} field "${field.label}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tenants/${tenantId}/documents/${field.documentId}`);
  }
}

// --- Counterparties & Transactions ---
export async function listCounterparties(tenantId: string): Promise<Counterparty[]> {
  const path = `tenants/${tenantId}/counterparties`;
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'counterparties'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        tenantId: String(data.tenantId),
        name: String(data.name),
        kind: (data.kind as Counterparty['kind']) || 'vendor',
        npwpMasked: String(data.npwpMasked || '—'),
        city: String(data.city || '—'),
        notes: String(data.notes || ''),
        createdAt: tsToIso(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCounterparty(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  input: { name: string; kind: Counterparty['kind']; npwpMasked?: string; city?: string; notes?: string },
): Promise<Counterparty> {
  const id = makeId('cp');
  const payload: Record<string, unknown> = {
    tenantId,
    name: input.name.trim().slice(0, 150),
    kind: input.kind,
    npwpMasked: (input.npwpMasked?.trim() || 'Belum diisi').slice(0, 40),
    city: (input.city?.trim() || '—').slice(0, 80),
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.notes?.trim()) payload.notes = input.notes.trim().slice(0, 300);

  const batch = writeBatch(db);
  batch.set(doc(db, 'tenants', tenantId, 'counterparties', id), payload);
  batch.set(doc(db, 'tenants', tenantId, 'graphEntities', `ent_cp_${id}`), {
    tenantId,
    entityType: 'Counterparty',
    refId: id,
    label: String(payload.name).slice(0, 140),
    subtitle: input.kind === 'customer' ? 'Customer' : input.kind === 'related_party' ? 'Pihak Terkait' : 'Vendor',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await writeAuditLog(tenantId, user, role, {
      action: 'counterparty.created',
      resourceType: 'counterparty',
      resourceId: id,
      summary: `Menambahkan pihak terkait "${payload.name}" (${input.kind}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${tenantId}/counterparties/${id}`);
  }

  return {
    id,
    tenantId,
    name: String(payload.name),
    kind: input.kind,
    npwpMasked: String(payload.npwpMasked),
    city: String(payload.city),
    notes: input.notes?.trim() || '',
    createdAt: new Date().toISOString(),
  };
}

function mapTransaction(id: string, data: Record<string, unknown>): TransactionRecord {
  const linkedDocIds = Array.isArray(data.linkedDocIds)
    ? data.linkedDocIds.filter((x): x is string => typeof x === 'string')
    : [];
  return {
    id,
    tenantId: String(data.tenantId || ''),
    companyId: String(data.tenantId || ''),
    referenceCode: String(data.referenceCode || ''),
    counterpartyId: null,
    counterpartyName: String(data.counterpartyName || ''),
    direction: (data.direction as TransactionDirection) || 'payable',
    category: String(data.category || 'Operasional'),
    description: String(data.description || ''),
    transactionDate: String(data.transactionDate || ''),
    currency: String(data.currency || 'IDR'),
    amount: Number(data.amount || 0),
    status: (data.status as TransactionStatus) || 'draft',
    linkedDocIds,
    createdBy: String(data.createdByName || data.createdBy || '—'),
    createdByName: String(data.createdByName || '—'),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function listTransactions(tenantId: string): Promise<TransactionRecord[]> {
  const path = `tenants/${tenantId}/transactions`;
  try {
    const q = query(
      collection(db, 'tenants', tenantId, 'transactions'),
      orderBy('transactionDate', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapTransaction(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createTransaction(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  input: {
    referenceCode: string;
    counterpartyName: string;
    direction: TransactionDirection;
    category: string;
    description: string;
    transactionDate: string;
    currency?: string;
    amount: number;
    linkedDocIds?: string[];
  },
): Promise<TransactionRecord> {
  const id = makeId('tx');
  const displayName = safeDisplayName(user);
  const linkedDocIds = (input.linkedDocIds || []).slice(0, 20);
  const currency = (input.currency || 'IDR').toUpperCase().slice(0, 6);
  const payload: Record<string, unknown> = {
    tenantId,
    referenceCode: input.referenceCode.trim().slice(0, 60),
    counterpartyName: input.counterpartyName.trim().slice(0, 150),
    direction: input.direction,
    category: (input.category.trim() || 'Operasional').slice(0, 80),
    description: input.description.trim().slice(0, 400),
    transactionDate: input.transactionDate.slice(0, 20),
    currency,
    amount: input.amount,
    status: linkedDocIds.length > 0 ? 'matched' : 'draft',
    linkedDocIds,
    createdBy: user.uid,
    createdByName: displayName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'tenants', tenantId, 'transactions', id), payload);
  batch.set(doc(db, 'tenants', tenantId, 'graphEntities', `ent_tx_${id}`), {
    tenantId,
    entityType: 'Transaction',
    refId: id,
    label: String(payload.referenceCode).slice(0, 140),
    subtitle: `${currency} ${input.amount.toLocaleString('id-ID')}`.slice(0, 140),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await writeAuditLog(tenantId, user, role, {
      action: 'transaction.created',
      resourceType: 'transaction',
      resourceId: id,
      summary: `Membuat transaksi ${payload.referenceCode} (${currency} ${input.amount.toLocaleString('id-ID')}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${tenantId}/transactions/${id}`);
  }

  return mapTransaction(id, {
    ...payload,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

export async function linkDocumentToTransaction(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  tx: TransactionRecord,
  docRecord: DocumentRecord,
  matchReason = 'Ditautkan manual oleh reviewer.',
): Promise<void> {
  const nextIds = Array.from(new Set([...(tx.linkedDocIds || []), docRecord.id])).slice(0, 20);
  const displayName = safeDisplayName(user);
  const relId = `rel_${docRecord.id}_${tx.id}`.slice(0, 128);

  const batch = writeBatch(db);
  batch.update(doc(db, 'tenants', tenantId, 'transactions', tx.id), {
    linkedDocIds: nextIds,
    status: tx.status === 'verified' ? 'verified' : 'matched',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'graphEntities', `ent_doc_${docRecord.id}`), {
    tenantId,
    entityType: 'Document',
    refId: docRecord.id,
    label: (docRecord.documentNumber || docRecord.title).slice(0, 140),
    subtitle: `${docRecord.category} · ${docRecord.status}`.slice(0, 140),
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'graphEntities', `ent_tx_${tx.id}`), {
    tenantId,
    entityType: 'Transaction',
    refId: tx.id,
    label: tx.referenceCode.slice(0, 140),
    subtitle: `${tx.currency} ${tx.amount.toLocaleString('id-ID')}`.slice(0, 140),
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'graphRelationships', relId), {
    tenantId,
    sourceEntityId: `ent_doc_${docRecord.id}`,
    targetEntityId: `ent_tx_${tx.id}`,
    relationType: docRecord.category === 'payment_proof' ? 'MATCHED_TO' : 'SUPPORTS',
    provenanceSource: matchReason.slice(0, 240),
    provenanceRecordId: docRecord.id,
    confidence: 1,
    status: 'confirmed',
    reviewerName: displayName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await writeAuditLog(tenantId, user, role, {
      action: 'transaction.document_linked',
      resourceType: 'transaction',
      resourceId: tx.id,
      summary: `Menautkan dokumen "${docRecord.title}" ke transaksi ${tx.referenceCode}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tenants/${tenantId}/transactions/${tx.id}`);
  }
}

// --- Knowledge Graph ---
export async function listGraph(tenantId: string): Promise<{
  entities: GraphEntity[];
  relationships: GraphRelationship[];
}> {
  try {
    const [entSnap, relSnap] = await Promise.all([
      getDocs(query(collection(db, 'tenants', tenantId, 'graphEntities'), limit(120))),
      getDocs(query(collection(db, 'tenants', tenantId, 'graphRelationships'), limit(150))),
    ]);

    const entities: GraphEntity[] = entSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        tenantId: String(data.tenantId),
        entityType: (data.entityType as GraphNodeType) || 'Document',
        refId: String(data.refId || d.id),
        label: String(data.label || ''),
        subtitle: String(data.subtitle || ''),
      };
    });

    const relationships: GraphRelationship[] = relSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        tenantId: String(data.tenantId),
        sourceEntityId: String(data.sourceEntityId || ''),
        targetEntityId: String(data.targetEntityId || ''),
        relationType: (data.relationType as GraphEdgeType) || 'RELATED_TO',
        provenanceSource: String(data.provenanceSource || ''),
        provenanceRecordId: String(data.provenanceRecordId || ''),
        confidence: Number(data.confidence || 0),
        status: (data.status as GraphRelationship['status']) || 'proposed',
        reviewerName: typeof data.reviewerName === 'string' ? data.reviewerName : null,
        reviewedAt: data.updatedAt ? tsToIso(data.updatedAt) : null,
        createdAt: tsToIso(data.createdAt),
      };
    });

    return { entities, relationships };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/graphRelationships`);
  }
}

export async function reviewGraphRelationship(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  rel: GraphRelationship,
  status: 'confirmed' | 'rejected',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'graphRelationships', rel.id), {
      status,
      reviewerName: safeDisplayName(user),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(tenantId, user, role, {
      action: `graph.relationship_${status}`,
      resourceType: 'graph_relationship',
      resourceId: rel.id,
      summary: `Relasi ${rel.relationType} diubah menjadi ${status}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}/graphRelationships/${rel.id}`);
  }
}

// --- AI Insights ---
export async function listInsights(tenantId: string): Promise<AIInsight[]> {
  try {
    const q = query(
      collection(db, 'tenants', tenantId, 'aiInsights'),
      orderBy('createdAt', 'desc'),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const citations = Array.isArray(data.citations)
        ? (data.citations as InsightCitation[])
        : [];
      return {
        id: d.id,
        tenantId: String(data.tenantId),
        userId: String(data.userId),
        userName: String(data.userName),
        question: String(data.question),
        summary: String(data.summary),
        recordsUsed: citations.map((c) => c.label),
        citations,
        retrievedAt: tsToIso(data.createdAt),
        methodNote: String(data.methodNote || ''),
        limitations: String(data.limitations || ''),
        status: (data.status as AIInsight['status']) || 'informational',
        modelName: String(data.modelName || 'gemini-helium'),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/aiInsights`);
  }
}

export async function saveAIInsight(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  input: {
    question: string;
    summary: string;
    methodNote: string;
    limitations: string;
    status: 'informational' | 'needs_review' | 'verified';
    citations: InsightCitation[];
  },
): Promise<AIInsight> {
  const id = makeId('ins');
  const displayName = safeDisplayName(user);
  const safeCitations = input.citations.slice(0, 20);
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'aiInsights', id), {
      tenantId,
      userId: user.uid,
      userName: displayName,
      question: input.question.slice(0, 1000),
      summary: input.summary.slice(0, 6000),
      methodNote: input.methodNote.slice(0, 500),
      limitations: input.limitations.slice(0, 500),
      status: input.status,
      modelName: 'gemini-helium',
      citations: safeCitations,
      createdAt: serverTimestamp(),
    });
    await writeAuditLog(tenantId, user, role, {
      action: 'assistant.queried',
      resourceType: 'ai_insight',
      resourceId: id,
      summary: `Menjalankan kueri AI Assistant dengan ${safeCitations.length} sitasi terverifikasi.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${tenantId}/aiInsights/${id}`);
  }

  return {
    id,
    tenantId,
    userId: user.uid,
    userName: displayName,
    question: input.question,
    summary: input.summary,
    recordsUsed: safeCitations.map((c) => c.label),
    citations: safeCitations,
    retrievedAt: new Date().toISOString(),
    methodNote: input.methodNote,
    limitations: input.limitations,
    status: input.status,
    modelName: 'gemini-helium',
  };
}

// --- Audit Logs ---
export async function listAuditLogs(tenantId: string): Promise<AuditLog[]> {
  try {
    const q = query(
      collection(db, 'tenants', tenantId, 'auditLogs'),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        tenantId: String(data.tenantId),
        actorId: String(data.actorId),
        actorName: String(data.actorName),
        actorRole: (data.actorRole as UserRole) || 'viewer',
        action: String(data.action),
        resourceType: String(data.resourceType),
        resourceId: String(data.resourceId),
        summary: String(data.summary),
        metadata: {},
        createdAt: tsToIso(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/auditLogs`);
  }
}

// --- Modules ---
export async function listTenantModules(tenantId: string): Promise<TenantModule[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'modules'), limit(10)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        tenantId,
        moduleCode: d.id as ModuleCode,
        enabled: Boolean(data.enabled),
        updatedBy: String(data.updatedBy || 'System'),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/modules`);
  }
}

export async function toggleTenantModule(
  tenantId: string,
  user: FirebaseUser,
  role: UserRole,
  code: ModuleCode,
  enabled: boolean,
): Promise<void> {
  const displayName = safeDisplayName(user);
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, 'modules', code),
      {
        moduleCode: code,
        enabled,
        updatedBy: displayName,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    await writeAuditLog(tenantId, user, role, {
      action: 'settings.module_toggled',
      resourceType: 'module',
      resourceId: code,
      summary: `Modul ${code} ${enabled ? 'diaktifkan' : 'dinonaktifkan'}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}/modules/${code}`);
  }
}

// --- Database Architecture Live Stats ---
export async function getDatabaseStats(tenantId: string): Promise<DatabaseCollectionStat[]> {
  const targets: Array<{ key: string; label: string; path: string; description: string }> = [
    {
      key: 'folders',
      label: 'Folders (Cloud Tree)',
      path: `tenants/${tenantId}/folders`,
      description: 'Hirarki folder unggahan yang dipetakan ke direktori cloud server.',
    },
    {
      key: 'documents',
      label: 'Documents (Metadata)',
      path: `tenants/${tenantId}/documents`,
      description: 'Metadata dokumen & pointer storageKey (biner disimpan di Cloud Server Vault).',
    },
    {
      key: 'counterparties',
      label: 'Counterparties',
      path: `tenants/${tenantId}/counterparties`,
      description: 'Direktori vendor, pelanggan, dan pihak terkait dalam tenant.',
    },
    {
      key: 'transactions',
      label: 'Transactions',
      path: `tenants/${tenantId}/transactions`,
      description: 'Record transaksi bisnis & tautan dokumen pendukung (linkedDocIds).',
    },
    {
      key: 'graphEntities',
      label: 'Graph Entities',
      path: `tenants/${tenantId}/graphEntities`,
      description: 'Node entitas bisnis untuk CORTEX Knowledge Graph.',
    },
    {
      key: 'graphRelationships',
      label: 'Graph Relationships',
      path: `tenants/${tenantId}/graphRelationships`,
      description: 'Relasi terstandar antar entitas dengan provenance dan status review.',
    },
    {
      key: 'aiInsights',
      label: 'AI Insights',
      path: `tenants/${tenantId}/aiInsights`,
      description: 'Riwayat jawaban AI Assistant sesuai AI Response Contract.',
    },
    {
      key: 'auditLogs',
      label: 'Audit Logs',
      path: `tenants/${tenantId}/auditLogs`,
      description: 'Jejak aktivitas append-only yang tidak dapat diubah atau dihapus.',
    },
    {
      key: 'members',
      label: 'Members & RBAC',
      path: `tenants/${tenantId}/members`,
      description: 'Keanggotaan dan hak akses role (admin, accountant, viewer).',
    },
    {
      key: 'modules',
      label: 'Module Entitlements',
      path: `tenants/${tenantId}/modules`,
      description: 'Status aktivasi modul MVP (M01, M02, M05, M10).',
    },
  ];

  const results = await Promise.all(
    targets.map(async (t) => {
      try {
        const snap = await getCountFromServer(collection(db, t.path));
        return { ...t, count: snap.data().count };
      } catch (err) {
        return {
          ...t,
          count: null,
          error: err instanceof Error ? err.message : 'Gagal membaca jumlah dokumen',
        };
      }
    }),
  );
  return results;
}

// --- Explicit One-Time Synthetic Seed (triggered ONLY by user button) ---
export async function seedSyntheticTenantData(
  tenant: Tenant,
  user: FirebaseUser,
  role: UserRole,
): Promise<void> {
  if (tenant.seeded) return;
  const tenantId = tenant.id;
  const displayName = safeDisplayName(user);
  const batch = writeBatch(db);

  // Sample folder structure
  const fldInv = `fld_inv_${tenantId.slice(-6)}`;
  const fldPay = `fld_pay_${tenantId.slice(-6)}`;
  batch.set(doc(db, 'tenants', tenantId, 'folders', fldInv), {
    tenantId,
    name: 'Invoice-2026',
    parentId: 'root',
    path: '/Invoice-2026',
    description: 'Folder contoh untuk invoice vendor sintetis v0.1.',
    ownerId: user.uid,
    storagePrefix: `${tenantId}/${fldInv}`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'folders', fldPay), {
    tenantId,
    name: 'Bukti-Pembayaran',
    parentId: 'root',
    path: '/Bukti-Pembayaran',
    description: 'Folder contoh untuk bukti transfer bank.',
    ownerId: user.uid,
    storagePrefix: `${tenantId}/${fldPay}`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Sample counterparties
  const cp1 = `cp_sinar_${tenantId.slice(-6)}`;
  const cp2 = `cp_bintang_${tenantId.slice(-6)}`;
  batch.set(doc(db, 'tenants', tenantId, 'counterparties', cp1), {
    tenantId,
    name: 'PT Sinar Jaya Mandiri',
    kind: 'vendor',
    npwpMasked: '01.234.xxx.x-012.000',
    city: 'Surabaya',
    notes: 'Vendor armada & logistik (data sintetis).',
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'counterparties', cp2), {
    tenantId,
    name: 'CV Bintang Nusantara',
    kind: 'customer',
    npwpMasked: '02.876.xxx.x-045.000',
    city: 'Jakarta',
    notes: 'Pelanggan distribusi reguler (data sintetis).',
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Sample documents
  const doc1 = `doc_inv1_${tenantId.slice(-6)}`;
  const doc2 = `doc_pay1_${tenantId.slice(-6)}`;
  batch.set(doc(db, 'tenants', tenantId, 'documents', doc1), {
    tenantId,
    folderId: fldInv,
    relativePath: 'Invoice-2026/INV-SJ-2026-104.pdf',
    title: 'Invoice Pengiriman Armada Desember',
    documentNumber: 'INV-SJ-2026-104',
    category: 'invoice',
    categoryConfidence: 0.94,
    status: 'needs_review',
    sourceLabel: 'Seed Sintetis v0.1',
    mimeType: 'application/pdf',
    originalFileName: 'INV-SJ-2026-104.pdf',
    sizeBytes: 184320,
    pageCount: 1,
    uploadedBy: user.uid,
    uploadedByName: displayName,
    ocrText:
      'INVOICE INV-SJ-2026-104\nVendor: PT Sinar Jaya Mandiri\nTanggal: 2026-12-10\nTotal: Rp 18.500.000\nJasa pengiriman kargo antarpulau.',
    isSyntheticSeed: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tenants', tenantId, 'documents', doc1, 'extractedFields', `ef_tot_${doc1}`), {
    tenantId,
    documentId: doc1,
    fieldName: 'total_amount',
    label: 'Total Tagihan',
    rawValue: 'Rp 18.500.000',
    normalizedValue: '18500000',
    dataType: 'currency',
    confidence: 0.96,
    pageNumber: 1,
    modelName: 'gemini-helium',
    modelVersion: 'seed-v0.1',
    verificationStatus: 'unverified',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'documents', doc1, 'extractedFields', `ef_tax_${doc1}`), {
    tenantId,
    documentId: doc1,
    fieldName: 'tax_amount',
    label: 'PPN (Estimasi Teks)',
    rawValue: 'Rp 1.85x.000',
    normalizedValue: '1850000',
    dataType: 'currency',
    confidence: 0.62,
    pageNumber: 1,
    modelName: 'gemini-helium',
    modelVersion: 'seed-v0.1',
    verificationStatus: 'needs_review',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tenants', tenantId, 'documents', doc2), {
    tenantId,
    folderId: fldPay,
    relativePath: 'Bukti-Pembayaran/TRF-BCA-2026-88.png',
    title: 'Bukti Transfer Pelunasan Inv 104',
    documentNumber: 'TRF-BCA-2026-88',
    category: 'payment_proof',
    categoryConfidence: 0.91,
    status: 'verified',
    sourceLabel: 'Seed Sintetis v0.1',
    mimeType: 'image/png',
    originalFileName: 'TRF-BCA-2026-88.png',
    sizeBytes: 94210,
    pageCount: 1,
    uploadedBy: user.uid,
    uploadedByName: displayName,
    ocrText:
      'BUKTI TRANSFER TRF-BCA-2026-88\nPenerima: PT Sinar Jaya Mandiri\nNominal: Rp 18.500.000\nBerita: INV-SJ-2026-104',
    isSyntheticSeed: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Sample transactions (includes 1 intentional duplicate candidate)
  const tx1 = `tx_01_${tenantId.slice(-6)}`;
  const tx2 = `tx_02_${tenantId.slice(-6)}`;
  batch.set(doc(db, 'tenants', tenantId, 'transactions', tx1), {
    tenantId,
    referenceCode: 'TX-2026-104',
    counterpartyName: 'PT Sinar Jaya Mandiri',
    direction: 'payable',
    category: 'Logistik & Armada',
    description: 'Tagihan pengiriman armada INV-SJ-2026-104',
    transactionDate: '2026-12-10',
    currency: 'IDR',
    amount: 18500000,
    status: 'matched',
    linkedDocIds: [doc1, doc2],
    createdBy: user.uid,
    createdByName: displayName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'transactions', tx2), {
    tenantId,
    referenceCode: 'TX-2026-104B',
    counterpartyName: 'PT Sinar Jaya Mandiri',
    direction: 'payable',
    category: 'Logistik & Armada',
    description: 'Indikasi duplikat tagihan armada Desember',
    transactionDate: '2026-12-11',
    currency: 'IDR',
    amount: 18500000,
    status: 'draft',
    linkedDocIds: [],
    createdBy: user.uid,
    createdByName: displayName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Graph projection
  const entTen = `ent_ten_${tenantId}`;
  const entCp1 = `ent_cp_${cp1}`;
  const entDoc1 = `ent_doc_${doc1}`;
  const entTx1 = `ent_tx_${tx1}`;
  batch.set(doc(db, 'tenants', tenantId, 'graphEntities', entCp1), {
    tenantId,
    entityType: 'Counterparty',
    refId: cp1,
    label: 'PT Sinar Jaya Mandiri',
    subtitle: 'Vendor · Surabaya',
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'graphEntities', entDoc1), {
    tenantId,
    entityType: 'Document',
    refId: doc1,
    label: 'INV-SJ-2026-104',
    subtitle: 'invoice · needs_review',
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'graphEntities', entTx1), {
    tenantId,
    entityType: 'Transaction',
    refId: tx1,
    label: 'TX-2026-104',
    subtitle: 'IDR 18.500.000',
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'graphRelationships', `rel_seed_1_${tenantId.slice(-6)}`), {
    tenantId,
    sourceEntityId: entDoc1,
    targetEntityId: entTx1,
    relationType: 'SUPPORTS',
    provenanceSource: 'Seed sintetis · INV-SJ-2026-104',
    provenanceRecordId: doc1,
    confidence: 0.96,
    status: 'proposed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'graphRelationships', `rel_seed_2_${tenantId.slice(-6)}`), {
    tenantId,
    sourceEntityId: entDoc1,
    targetEntityId: entCp1,
    relationType: 'ISSUED_BY',
    provenanceSource: 'Seed sintetis · header invoice',
    provenanceRecordId: doc1,
    confidence: 0.94,
    status: 'confirmed',
    reviewerName: displayName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'graphRelationships', `rel_seed_3_${tenantId.slice(-6)}`), {
    tenantId,
    sourceEntityId: entTen,
    targetEntityId: entTx1,
    relationType: 'RECORDED_AS',
    provenanceSource: 'Seed sintetis · transaksi aktif',
    provenanceRecordId: tx1,
    confidence: 1,
    status: 'confirmed',
    reviewerName: displayName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Mark tenant seeded
  batch.update(doc(db, 'tenants', tenantId), {
    seeded: true,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tenants', tenantId, 'auditLogs', makeId('aud')), {
    tenantId,
    actorId: user.uid,
    actorName: displayName,
    actorRole: role,
    action: 'tenant.synthetic_seed',
    resourceType: 'tenant',
    resourceId: tenantId,
    summary: 'Memuat data contoh sintetis v0.1 atas permintaan pengguna.',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tenants/${tenantId}`);
  }
}
