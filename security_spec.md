# CORTEX Security Specification (Firestore Rules — Phase 0)

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every business record (`folders`, `documents`, `extractedFields`, `reviews`, `counterparties`, `transactions`, `graphEntities`, `graphRelationships`, `aiInsights`, `auditLogs`, `modules`) resides strictly under `/tenants/{tenantId}/...` and verifies caller membership via `/tenants/{tenantId}/members/{request.auth.uid}` (or tenant `ownerId`).
2. **Verified Email Requirement**: All authenticated reads and writes require `request.auth.token.email_verified == true`.
3. **Owner-Only PII**: `/users/{userId}` stores `email` and is readable/writable solely by `userId == request.auth.uid`. Member docs never store email addresses.
4. **Immutable Provenance & Audit**: `auditLogs` and `reviews` are append-only (`allow update, delete: if false`). `extractedFields.rawValue`, `createdAt`, `ownerId`, and `tenantId` are immutable on update.
5. **Least-Privilege RBAC**:
   - `admin`: manage members, module entitlements, and all tenant records.
   - `accountant`: create/update folders, documents, extracted field reviews, transactions, counterparties, graph reviews.
   - `viewer`: read-only access and creating personal AI insights / audit entries.
6. **No Binary Blobs in Firestore**: Only `storageKey` metadata pointers are stored; uploaded folder/file binaries live in the authenticated Cloud Server Vault verified by Firebase ID Token (`verifyIdToken`).

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read** of `/tenants/t1/documents/d1`.
2. **Unverified email spoof** matching `beresjempol.7@gmail.com` with `email_verified: false`.
3. **Cross-tenant read** of `/tenants/tenant-b/documents/d1` by member of `tenant-a`.
4. **Cross-tenant PII read** of `/users/other-uid` by non-owner.
5. **Self-assigned admin** creating `/tenants/t-existing/members/{uid}` with `role: "admin"` when not owner/admin.
6. **Shadow field injection** adding `isSuperAdmin: true` to `/tenants/t1/documents/d1`.
7. **Overwrite immutable `rawValue`** on `/tenants/t1/documents/d1/extractedFields/f1`.
8. **Modify/Delete audit log** entry `/tenants/t1/auditLogs/a1`.
9. **Viewer role mutation** updating `/tenants/t1/documents/d1` status to `verified`.
10. **Client-forged `createdAt`** timestamp not equal to `request.time`.
11. **Oversized document ID poisoning** (e.g. 200-char ID or invalid characters `../etc`).
12. **Unbounded `linkedDocIds` array** (`> 20` items) or invalid non-string item on transaction create.
