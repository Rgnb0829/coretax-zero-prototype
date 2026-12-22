import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  HardDrive,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { FIREBASE_PROJECT_META } from '../lib/firebase.ts';
import { getDatabaseStats, seedSyntheticTenantData } from '../lib/firestoreRepo.ts';
import { fetchCloudVaultStats } from '../lib/api.ts';
import { formatBytes } from '../shared/domain.ts';
import type {
  CloudVaultStats,
  DatabaseCollectionStat,
  Tenant,
  UserRole,
} from '../shared/types.ts';

interface DatabaseArchViewProps {
  tenant: Tenant;
  user: FirebaseUser;
  role: UserRole;
  onDataSeeded: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

const SCHEMA_INVARIANT_NOTES = [
  {
    title: 'Master Gate Isolasi Tenant',
    detail: 'Seluruh subkoleksi di bawah /tenants/{tenantId} memvalidasi isTenantMember(tenantId) dan email_verified == true.',
  },
  {
    title: 'Pemisahan File Biner (Tanpa Base64)',
    detail: 'Dokumen biner disimpan pada Cloud Server File Vault (/cloud-vault/{tenantId}/{folderId}/{uuid}.ext). Firestore hanya menyimpan metadata & storageKey.',
  },
  {
    title: 'Immutabilitas Audit & Raw Extraction',
    detail: 'Field rawValue tidak dapat ditimpa. Koleksi reviews dan auditLogs bersifat append-only (update & delete ditolak aturan keamanan).',
  },
  {
    title: 'Isolasi PII Pengguna',
    detail: 'Email & profil Google berada pada /users/{userId} dan hanya dapat dibaca/diubah oleh pemilik akun terkait.',
  },
];

const SCHEMA_FIELDS: Array<{
  entity: string;
  path: string;
  keys: string;
  access: string;
}> = [
  {
    entity: 'UserProfile',
    path: '/users/{userId}',
    keys: 'uid, email, displayName, photoURL?, defaultTenantId?, createdAt, updatedAt',
    access: 'Owner-only (read/write)',
  },
  {
    entity: 'Tenant',
    path: '/tenants/{tenantId}',
    keys: 'name, code, segment, city, ownerId, planName, seeded, createdAt, updatedAt',
    access: 'Member read · Admin update',
  },
  {
    entity: 'TenantMember',
    path: '/tenants/{tenantId}/members/{uid}',
    keys: 'uid, tenantId, role (admin|accountant|viewer), displayName',
    access: 'Member read · Admin write',
  },
  {
    entity: 'Folder',
    path: '/tenants/{tenantId}/folders/{folderId}',
    keys: 'tenantId, name, parentId, path, description?, ownerId, storagePrefix',
    access: 'Member read · Writer create/edit · Admin delete',
  },
  {
    entity: 'DocumentRecord',
    path: '/tenants/{tenantId}/documents/{docId}',
    keys: 'folderId, relativePath?, title, category, status, storageKey?, mimeType, sizeBytes, ocrText?',
    access: 'Member read · Writer create/edit · Admin delete',
  },
  {
    entity: 'ExtractedField',
    path: '.../documents/{docId}/extractedFields/{id}',
    keys: 'fieldName, label, rawValue (immutable), normalizedValue, confidence, verificationStatus',
    access: 'Member read · Writer update (normalized only)',
  },
  {
    entity: 'DocumentReview',
    path: '.../documents/{docId}/reviews/{id}',
    keys: 'fieldId, previousValue, newValue, action, reason, reviewerId, reviewerRole',
    access: 'Append-only (update/delete denied)',
  },
  {
    entity: 'Counterparty',
    path: '/tenants/{tenantId}/counterparties/{id}',
    keys: 'tenantId, name, kind (vendor|customer|related_party), npwpMasked, city',
    access: 'Member read · Writer write · Admin delete',
  },
  {
    entity: 'TransactionRecord',
    path: '/tenants/{tenantId}/transactions/{id}',
    keys: 'referenceCode, counterpartyName, direction, amount, currency, status, linkedDocIds[]',
    access: 'Member read · Writer write · Admin delete',
  },
  {
    entity: 'GraphEntity / Rel',
    path: '/tenants/{tenantId}/graphEntities & graphRelationships',
    keys: 'entityType, refId, label | sourceEntityId, targetEntityId, relationType, confidence, status',
    access: 'Member read · Writer review',
  },
  {
    entity: 'AIInsight',
    path: '/tenants/{tenantId}/aiInsights/{id}',
    keys: 'userId, question, summary, citations[], methodNote, limitations, modelName',
    access: 'Member read/create · Immutable',
  },
  {
    entity: 'AuditLog',
    path: '/tenants/{tenantId}/auditLogs/{id}',
    keys: 'actorId, actorName, actorRole, action, resourceType, resourceId, summary',
    access: 'Append-only (update/delete denied)',
  },
];

export function DatabaseArchView({
  tenant,
  user,
  role,
  onDataSeeded,
  onToast,
}: DatabaseArchViewProps) {
  const [stats, setStats] = useState<DatabaseCollectionStat[]>([]);
  const [vault, setVault] = useState<CloudVaultStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const [dbStats, vaultStats] = await Promise.all([
        getDatabaseStats(tenant.id),
        fetchCloudVaultStats(tenant.id).catch(() => null),
      ]);
      setStats(dbStats);
      setVault(vaultStats);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memuat statistik database.', 'err');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, onToast]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  async function handleSeed() {
    if (tenant.seeded || seeding) return;
    setSeeding(true);
    try {
      await seedSyntheticTenantData(tenant, user, role);
      onToast('Data sintetis v0.1 berhasil dimuat ke Firestore.', 'ok');
      onDataSeeded();
      await loadStats();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memuat data sintetis.', 'err');
    } finally {
      setSeeding(false);
    }
  }

  const totalDocs = stats.reduce((acc, s) => acc + (s.count ?? 0), 0);

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] tracking-tight font-[Plus_Jakarta_Sans]">
            Arsitektur Database &amp; Cloud Vault
          </h1>
          <p className="mt-1 text-sm text-[#4b5563]">
            Skema multi-tenant Firestore Enterprise untuk <span className="font-medium text-[#111827]">{tenant.name}</span> dan status penyimpanan file pada cloud server.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {role === 'admin' && !tenant.seeded && (
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1d3557] text-white text-sm font-medium hover:bg-[#162842] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {seeding ? 'Memuat...' : 'Muat Data Sintetis v0.1'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadStats()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#d1d5db] bg-white hover:bg-[#f9fafb] text-sm font-medium text-[#374151] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        </div>
      </div>

      {/* Top metric strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#e2e6ec] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6b7280]">
            <span>Proyek &amp; Database</span>
            <Database className="w-4 h-4 text-[#1d3557]" />
          </div>
          <div className="mt-2 text-sm font-semibold text-[#111827] font-[IBM_Plex_Mono] truncate">
            {FIREBASE_PROJECT_META.projectId}
          </div>
          <div className="mt-1 text-[11px] text-[#6b7280] font-[IBM_Plex_Mono] truncate">
            DB: {FIREBASE_PROJECT_META.databaseId.slice(0, 26)}…
          </div>
        </div>

        <div className="bg-white border border-[#e2e6ec] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6b7280]">
            <span>Total Record Firestore</span>
            <ShieldCheck className="w-4 h-4 text-[#0f766e]" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#111827] tabular-nums">
            {loading ? '—' : totalDocs.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-[11px] text-[#6b7280]">
            Tersebar di {stats.length} subkoleksi tenant
          </div>
        </div>

        <div className="bg-white border border-[#e2e6ec] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6b7280]">
            <span>File di Cloud Server Vault</span>
            <HardDrive className="w-4 h-4 text-[#1d3557]" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#111827] tabular-nums">
            {vault ? vault.fileCount.toLocaleString('id-ID') : '—'}
          </div>
          <div className="mt-1 text-[11px] text-[#6b7280]">
            {vault ? `${vault.foldersOnDisk} direktori aktif di server` : 'Memuat statistik vault…'}
          </div>
        </div>

        <div className="bg-white border border-[#e2e6ec] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6b7280]">
            <span>Kapasitas Terpakai</span>
            <Server className="w-4 h-4 text-[#1d3557]" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#111827] tabular-nums">
            {vault ? formatBytes(vault.totalBytes) : '—'}
          </div>
          <div className="mt-1 text-[11px] text-[#6b7280]">
            Storage biner terenkapsulasi di disk cloud
          </div>
        </div>
      </div>

      {/* ER Diagram */}
      <div className="bg-white border border-[#e2e6ec] rounded-xl p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
              Diagram Relasi &amp; Alur Penyimpanan
            </h2>
            <p className="text-xs text-[#6b7280] mt-0.5">
              Hirarki dokumen Firestore Enterprise terhubung ke direktori Cloud Server File Vault melalui storageKey.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f766e]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Security Rules Deployed
          </span>
        </div>

        <div className="overflow-x-auto">
          <svg viewBox="0 0 980 340" className="w-full min-w-[680px] lg:min-w-0 h-auto block" role="img" aria-label="Diagram Arsitektur Database CORTEX">
            <defs>
              <marker id="db-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
              </marker>
              <marker id="vault-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d3557" />
              </marker>
            </defs>

            {/* Zone backdrop: Firestore */}
            <rect x="12" y="12" width="690" height="316" rx="10" fill="#f8fafc" stroke="#e2e6ec" />
            <text x="28" y="34" fontSize="11" fontWeight="600" fill="#475569" fontFamily="Plus Jakarta Sans, sans-serif">
              CLOUD FIRESTORE (Enterprise Named DB · Metadata &amp; RBAC)
            </text>

            {/* Zone backdrop: Cloud Server Vault */}
            <rect x="728" y="12" width="240" height="316" rx="10" fill="#eff6ff" stroke="#bfdbfe" strokeDasharray="5 4" />
            <text x="744" y="34" fontSize="11" fontWeight="600" fill="#1d3557" fontFamily="Plus Jakarta Sans, sans-serif">
              CLOUD SERVER FILE VAULT
            </text>

            {/* Nodes */}
            {/* Users */}
            <rect x="30" y="64" width="160" height="58" rx="8" fill="#ffffff" stroke="#cbd5e1" />
            <text x="44" y="86" fontSize="12" fontWeight="600" fill="#111827" fontFamily="Plus Jakarta Sans, sans-serif">/users/&#123;uid&#125;</text>
            <text x="44" y="106" fontSize="10" fill="#64748b" fontFamily="IBM Plex Mono, monospace">Google Auth PII (private)</text>

            {/* Tenant Root */}
            <rect x="30" y="156" width="160" height="72" rx="8" fill="#1d3557" stroke="#1d3557" />
            <text x="44" y="182" fontSize="12" fontWeight="600" fill="#ffffff" fontFamily="Plus Jakarta Sans, sans-serif">/tenants/&#123;tenantId&#125;</text>
            <text x="44" y="201" fontSize="10" fill="#cbd5e1" fontFamily="IBM Plex Mono, monospace">Master Gate · ownerId</text>
            <text x="44" y="216" fontSize="10" fill="#93c5fd" fontFamily="IBM Plex Mono, monospace">members · modules</text>

            {/* Folders */}
            <rect x="248" y="58" width="190" height="54" rx="8" fill="#ffffff" stroke="#cbd5e1" />
            <text x="262" y="80" fontSize="12" fontWeight="600" fill="#111827" fontFamily="Plus Jakarta Sans, sans-serif">/folders/&#123;folderId&#125;</text>
            <text x="262" y="98" fontSize="10" fill="#64748b" fontFamily="IBM Plex Mono, monospace">parentId · path · storagePrefix</text>

            {/* Documents */}
            <rect x="248" y="130" width="190" height="62" rx="8" fill="#ffffff" stroke="#1d3557" strokeWidth="1.5" />
            <text x="262" y="152" fontSize="12" fontWeight="600" fill="#111827" fontFamily="Plus Jakarta Sans, sans-serif">/documents/&#123;docId&#125;</text>
            <text x="262" y="170" fontSize="10" fill="#64748b" fontFamily="IBM Plex Mono, monospace">folderId · storageKey</text>
            <text x="262" y="183" fontSize="10" fill="#0f766e" fontFamily="IBM Plex Mono, monospace">status · ocrText</text>

            {/* Transactions */}
            <rect x="248" y="210" width="190" height="52" rx="8" fill="#ffffff" stroke="#cbd5e1" />
            <text x="262" y="232" fontSize="12" fontWeight="600" fill="#111827" fontFamily="Plus Jakarta Sans, sans-serif">/transactions &amp; counterparties</text>
            <text x="262" y="249" fontSize="10" fill="#64748b" fontFamily="IBM Plex Mono, monospace">linkedDocIds[] · amount</text>

            {/* Audit & AI */}
            <rect x="248" y="276" width="190" height="38" rx="8" fill="#ffffff" stroke="#cbd5e1" />
            <text x="262" y="299" fontSize="11" fontWeight="600" fill="#111827" fontFamily="Plus Jakarta Sans, sans-serif">/auditLogs &amp; /aiInsights</text>

            {/* Extracted Fields & Reviews */}
            <rect x="492" y="114" width="190" height="54" rx="8" fill="#ffffff" stroke="#cbd5e1" />
            <text x="506" y="136" fontSize="11" fontWeight="600" fill="#111827" fontFamily="Plus Jakarta Sans, sans-serif">/extractedFields</text>
            <text x="506" y="153" fontSize="10" fill="#64748b" fontFamily="IBM Plex Mono, monospace">rawValue (immutable)</text>

            <rect x="492" y="180" width="190" height="48" rx="8" fill="#ffffff" stroke="#cbd5e1" />
            <text x="506" y="202" fontSize="11" fontWeight="600" fill="#111827" fontFamily="Plus Jakarta Sans, sans-serif">/reviews (append-only)</text>
            <text x="506" y="218" fontSize="10" fill="#64748b" fontFamily="IBM Plex Mono, monospace">reviewerId · reason</text>

            <rect x="492" y="242" width="190" height="54" rx="8" fill="#ffffff" stroke="#cbd5e1" />
            <text x="506" y="264" fontSize="11" fontWeight="600" fill="#111827" fontFamily="Plus Jakarta Sans, sans-serif">/graphEntities &amp; Rels</text>
            <text x="506" y="281" fontSize="10" fill="#64748b" fontFamily="IBM Plex Mono, monospace">provenance · status</text>

            {/* Cloud Server Vault Nodes */}
            <rect x="748" y="64" width="200" height="72" rx="8" fill="#ffffff" stroke="#93c5fd" />
            <text x="762" y="88" fontSize="11" fontWeight="600" fill="#1d3557" fontFamily="Plus Jakarta Sans, sans-serif">Express Bearer Gate</text>
            <text x="762" y="106" fontSize="10" fill="#475569" fontFamily="IBM Plex Mono, monospace">verifyIdToken()</text>
            <text x="762" y="122" fontSize="10" fill="#64748b" fontFamily="IBM Plex Mono, monospace">/api/v1/storage/*</text>

            <rect x="748" y="160" width="200" height="92" rx="8" fill="#ffffff" stroke="#1d3557" />
            <text x="762" y="184" fontSize="11" fontWeight="600" fill="#111827" fontFamily="Plus Jakarta Sans, sans-serif">Struktur Direktori Disk</text>
            <text x="762" y="203" fontSize="10" fill="#1d3557" fontFamily="IBM Plex Mono, monospace">cloud-vault/</text>
            <text x="770" y="218" fontSize="10" fill="#475569" fontFamily="IBM Plex Mono, monospace">└ &#123;tenantId&#125;/</text>
            <text x="780" y="233" fontSize="10" fill="#475569" fontFamily="IBM Plex Mono, monospace">└ &#123;folderId&#125;/&#123;uuid&#125;.ext</text>

            <rect x="748" y="268" width="200" height="44" rx="8" fill="#ffffff" stroke="#93c5fd" />
            <text x="762" y="288" fontSize="11" fontWeight="600" fill="#1d3557" fontFamily="Plus Jakarta Sans, sans-serif">Gemini Server Proxy</text>
            <text x="762" y="303" fontSize="10" fill="#64748b" fontFamily="IBM Plex Mono, monospace">/api/v1/ai/extract</text>

            {/* Connectors */}
            <line x1="110" y1="122" x2="110" y2="152" stroke="#64748b" strokeWidth="1.2" markerEnd="url(#db-arrow)" />
            <path d="M 190 192 C 218 192, 218 85, 244 85" fill="none" stroke="#64748b" strokeWidth="1.2" markerEnd="url(#db-arrow)" />
            <path d="M 190 192 C 218 192, 218 161, 244 161" fill="none" stroke="#64748b" strokeWidth="1.2" markerEnd="url(#db-arrow)" />
            <path d="M 190 192 C 218 192, 218 236, 244 236" fill="none" stroke="#64748b" strokeWidth="1.2" markerEnd="url(#db-arrow)" />
            <path d="M 190 192 C 218 192, 218 295, 244 295" fill="none" stroke="#64748b" strokeWidth="1.2" markerEnd="url(#db-arrow)" />

            <path d="M 438 152 L 488 140" fill="none" stroke="#64748b" strokeWidth="1.2" markerEnd="url(#db-arrow)" />
            <path d="M 438 172 L 488 202" fill="none" stroke="#64748b" strokeWidth="1.2" markerEnd="url(#db-arrow)" />
            <path d="M 438 236 L 488 268" fill="none" stroke="#64748b" strokeWidth="1.2" markerEnd="url(#db-arrow)" />

            {/* Cross-boundary pointer: documents -> Cloud Vault */}
            <path d="M 438 161 C 610 161, 610 100, 744 100" fill="none" stroke="#1d3557" strokeWidth="1.5" strokeDasharray="5 3" markerEnd="url(#vault-arrow)" />
            <line x1="848" y1="136" x2="848" y2="156" stroke="#1d3557" strokeWidth="1.2" markerEnd="url(#vault-arrow)" />
            <line x1="848" y1="252" x2="848" y2="264" stroke="#1d3557" strokeWidth="1.2" markerEnd="url(#vault-arrow)" />
          </svg>
        </div>
      </div>

      {/* Live Collection Counts + Invariants */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className="xl:col-span-2 bg-white border border-[#e2e6ec] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#e2e6ec]">
            <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
              Statistik Koleksi Langsung (getCountFromServer)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f9fafb] text-xs text-[#6b7280] uppercase tracking-wider">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Koleksi</th>
                  <th className="text-left px-5 py-3 font-medium">Keterangan</th>
                  <th className="text-right px-5 py-3 font-medium">Dokumen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e6ec]">
                {stats.map((row) => (
                  <tr key={row.key} className="hover:bg-[#f9fafb]/60">
                    <td className="px-5 py-3">
                      <div className="font-medium text-[#111827]">{row.label}</div>
                      <div className="text-[11px] font-[IBM_Plex_Mono] text-[#6b7280] truncate max-w-[260px]">
                        /{row.key}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-[#4b5563]">{row.description}</td>
                    <td className="px-5 py-3 text-right font-[IBM_Plex_Mono] font-medium text-[#111827] tabular-nums">
                      {row.count === null ? (row.error ? 'Err' : '—') : row.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-[#e2e6ec] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#1d3557]" />
            <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
              Prinsip Keamanan Skema
            </h2>
          </div>
          <div className="space-y-3">
            {SCHEMA_INVARIANT_NOTES.map((note) => (
              <div key={note.title} className="border-t border-[#e2e6ec] pt-3 first:border-t-0 first:pt-0">
                <div className="text-xs font-semibold text-[#111827]">{note.title}</div>
                <p className="mt-1 text-xs text-[#4b5563] leading-relaxed">{note.detail}</p>
              </div>
            ))}
          </div>
          {tenant.seeded && (
            <div className="pt-3 border-t border-[#e2e6ec] flex items-center gap-2 text-xs text-[#0f766e]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Data contoh sintetis v0.1 sudah dimuat untuk tenant ini.</span>
            </div>
          )}
        </div>
      </div>

      {/* Schema Blueprint Reference */}
      <div className="bg-white border border-[#e2e6ec] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e2e6ec]">
          <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
            Referensi Skema Entitas (firebase-blueprint.json)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#f9fafb] text-xs text-[#6b7280] uppercase tracking-wider">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Entitas</th>
                <th className="text-left px-5 py-3 font-medium">Path Firestore</th>
                <th className="text-left px-5 py-3 font-medium">Field Kunci</th>
                <th className="text-left px-5 py-3 font-medium">Kontrol Akses</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2e6ec]">
              {SCHEMA_FIELDS.map((item) => (
                <tr key={item.entity} className="hover:bg-[#f9fafb]/60">
                  <td className="px-5 py-2.5 font-medium text-[#111827] whitespace-nowrap">{item.entity}</td>
                  <td className="px-5 py-2.5 font-[IBM_Plex_Mono] text-[11px] text-[#1d3557] whitespace-nowrap">{item.path}</td>
                  <td className="px-5 py-2.5 text-xs text-[#4b5563]">{item.keys}</td>
                  <td className="px-5 py-2.5 text-xs text-[#374151] whitespace-nowrap">{item.access}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
