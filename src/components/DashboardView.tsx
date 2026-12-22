import { useEffect, useState } from 'react';
import {
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Database,
  FileText,
  GitFork,
  HardDrive,
} from 'lucide-react';
import type {
  AuditLog,
  CloudVaultStats,
  DashboardMetrics,
  DocumentRecord,
  DuplicateCandidate,
  SessionInfo,
  TransactionDocumentLink,
} from '../shared/types.ts';
import {
  buildDashboardMetrics,
  detectDuplicateCandidates,
  DOCUMENT_CATEGORY_LABELS,
  formatBytes,
  formatCurrency,
  formatUtcTimestamp,
} from '../shared/domain.ts';
import {
  listAuditLogs,
  listDocuments,
  listFolders,
  listGraph,
  listTransactions,
} from '../lib/firestoreRepo.ts';
import { fetchCloudVaultStats } from '../lib/api.ts';
import { DocumentStatusLabel } from './StatusLabel.tsx';

interface DashboardViewProps {
  session: SessionInfo;
  refreshKey: number;
  onOpenDocument: (id: string) => void;
  onNavigate: (view: string) => void;
  onOpenUpload: () => void;
}

export function DashboardView({
  session,
  refreshKey,
  onOpenDocument,
  onNavigate,
  onOpenUpload,
}: DashboardViewProps) {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [attentionDocs, setAttentionDocs] = useState<DocumentRecord[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [recentAudit, setRecentAudit] = useState<AuditLog[]>([]);
  const [folderCount, setFolderCount] = useState(0);
  const [vaultStats, setVaultStats] = useState<CloudVaultStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      listDocuments(session.tenant.id),
      listTransactions(session.tenant.id),
      listGraph(session.tenant.id),
      listAuditLogs(session.tenant.id),
      listFolders(session.tenant.id),
      fetchCloudVaultStats(session.tenant.id).catch(() => null),
    ])
      .then(([docs, txs, graph, audits, folders, vault]) => {
        if (!active) return;
        const links: TransactionDocumentLink[] = [];
        for (const tx of txs) {
          for (const docId of tx.linkedDocIds || []) {
            links.push({
              id: `${tx.id}-${docId}`,
              tenantId: session.tenant.id,
              transactionId: tx.id,
              documentId: docId,
              linkedBy: '',
              linkedAt: '',
              matchReason: '',
            });
          }
        }
        setMetrics(buildDashboardMetrics(docs, txs, links, [], graph.relationships, []));
        setAttentionDocs(
          docs
            .filter((d) => d.status === 'needs_review' || d.status === 'extracted' || d.status === 'failed')
            .slice(0, 5),
        );
        setDuplicates(detectDuplicateCandidates(txs));
        setRecentAudit(audits.slice(0, 6));
        setFolderCount(folders.length);
        setVaultStats(vault);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [session.tenant.id, refreshKey]);

  if (loading && !metrics) {
    return (
      <div className="space-y-6">
        <div className="h-28 rounded-xl border border-[#e2e6ec] bg-white animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-72 rounded-xl border border-[#e2e6ec] bg-white animate-pulse" />
          <div className="h-72 rounded-xl border border-[#e2e6ec] bg-white animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !metrics) {
    return (
      <div className="rounded-xl border border-red-200 bg-[#fef2f2] p-5 text-sm text-[#b91c1c]">
        {error || 'Ringkasan tidak dapat dimuat.'}
      </div>
    );
  }

  const totalPipeline = Math.max(metrics.totalDocuments, 1);
  const segments = [
    { label: 'Terverifikasi', count: metrics.verified, color: 'bg-[#0f766e]' },
    { label: 'Perlu Tinjau', count: metrics.needsReview, color: 'bg-[#b45309]' },
    { label: 'Antrean / Proses', count: metrics.uploadedOrQueued + metrics.processing, color: 'bg-[#2563eb]' },
    { label: 'Gagal', count: metrics.failed, color: 'bg-[#b91c1c]' },
  ];

  const canWrite = session.permissions.includes('documents:write');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-[#6b7280]">
            {session.tenant.segment} · {session.tenant.city}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111827] mt-0.5 font-[Plus_Jakarta_Sans]">
            Ringkasan Workspace
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {metrics.totalDocuments === 0 && !session.tenant.seeded && (
            <button
              type="button"
              onClick={() => onNavigate('database')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1d3557] hover:underline whitespace-nowrap cursor-pointer"
            >
              <Database className="h-3.5 w-3.5" />
              Muat data sintetis / lihat arsitektur DB
            </button>
          )}
          {metrics.duplicateCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#b45309] hover:underline whitespace-nowrap cursor-pointer"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{metrics.duplicateCount} kandidat duplikat</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-[#e2e6ec] bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#e2e6ec]">
        <div className="p-5">
          <p className="text-xs text-[#6b7280]">Dokumen Aktif</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#111827] mt-1.5">
            {metrics.totalDocuments}
          </p>
          <p className="text-xs text-[#4b5563] mt-1 tabular-nums">
            {metrics.verified} terverifikasi · {folderCount} folder
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6b7280]">Perlu Tinjau Manusia</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#b45309] mt-1.5">
            {metrics.needsReview}
          </p>
          <p className="text-xs text-[#4b5563] mt-1 tabular-nums">
            {metrics.failed} gagal diproses
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6b7280]">Transaksi Terhubung</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#111827] mt-1.5">
            {metrics.matchedTransactions}
            <span className="text-sm font-normal text-[#6b7280]"> / {metrics.totalTransactions}</span>
          </p>
          <p className="font-mono text-xs text-[#4b5563] mt-1 tabular-nums">
            {formatCurrency(metrics.totalAmountIdr)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6b7280] flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5 text-[#1d3557]" />
            Cloud Server Vault
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#111827] mt-1.5">
            {vaultStats ? formatBytes(vaultStats.totalBytes) : '0 B'}
          </p>
          <p className="text-xs text-[#4b5563] mt-1 tabular-nums">
            {vaultStats ? `${vaultStats.fileCount} file biner` : '0 file biner'}
          </p>
        </div>
      </div>

      {/* Document Pipeline Distribution */}
      <section className="rounded-xl border border-[#e2e6ec] bg-white p-5">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
            Distribusi Pipeline Dokumen
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1d3557] hover:underline whitespace-nowrap cursor-pointer"
          >
            <span>Lihat semua dokumen</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="h-2.5 w-full rounded-sm bg-[#eef2f7] overflow-hidden flex">
          {segments.map((seg) =>
            seg.count > 0 ? (
              <div
                key={seg.label}
                className={`${seg.color} transition-all`}
                style={{ width: `${(seg.count / totalPipeline) * 100}%` }}
                title={`${seg.label}: ${seg.count}`}
              />
            ) : null,
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs">
          {segments.map((seg) => (
            <div key={seg.label} className="flex items-center justify-between border-t border-[#e2e6ec] pt-2">
              <span className="inline-flex items-center gap-2 text-[#4b5563]">
                <span className={`h-2 w-2 rounded-xs ${seg.color}`} aria-hidden="true" />
                {seg.label}
              </span>
              <span className="font-mono tabular-nums font-medium text-[#111827]">{seg.count}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Attention Queue */}
        <section className="lg:col-span-2 rounded-xl border border-[#e2e6ec] bg-white">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#e2e6ec]">
            <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
              Antrean Verifikasi &amp; Perlu Tindak Lanjut
            </h2>
            {canWrite && (
              <button
                type="button"
                onClick={onOpenUpload}
                className="text-xs font-medium text-[#1d3557] hover:underline whitespace-nowrap cursor-pointer"
              >
                + Unggah file / folder
              </button>
            )}
          </div>
          {attentionDocs.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <CheckCircle2 className="h-6 w-6 text-[#0f766e] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#111827]">
                {metrics.totalDocuments === 0 ? 'Workspace masih kosong' : 'Seluruh dokumen telah ditinjau'}
              </p>
              <p className="text-xs text-[#6b7280] mt-1">
                {metrics.totalDocuments === 0
                  ? 'Unggah dokumen/folder Anda atau buka Arsitektur DB untuk memuat data sintetis v0.1.'
                  : 'Tidak ada item draft, confidence rendah, atau gagal pada tenant ini.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#e2e6ec]">
              {attentionDocs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onOpenDocument(doc.id)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#f9fafb] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#6b7280] shrink-0" />
                      <span className="text-sm font-medium text-[#111827] truncate">{doc.title}</span>
                    </div>
                    <p className="text-xs text-[#6b7280] mt-1 truncate">
                      {DOCUMENT_CATEGORY_LABELS[doc.category]}
                      <span className="mx-1.5">·</span>
                      <span className="font-mono">{doc.documentNumber || doc.originalFileName}</span>
                      <span className="mx-1.5">·</span>
                      {formatUtcTimestamp(doc.uploadedAt)}
                    </p>
                  </div>
                  <div className="shrink-0">
                    <DocumentStatusLabel status={doc.status} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recent Audit Trail */}
        <section className="rounded-xl border border-[#e2e6ec] bg-white flex flex-col">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#e2e6ec]">
            <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
              Aktivitas Audit Terbaru
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-[#1d3557] hover:underline whitespace-nowrap cursor-pointer"
            >
              Semua log
            </button>
          </div>
          {recentAudit.length === 0 ? (
            <p className="p-5 text-xs text-[#6b7280]">Belum ada catatan aktivitas.</p>
          ) : (
            <div className="divide-y divide-[#e2e6ec] flex-1">
              {recentAudit.map((item) => (
                <div key={item.id} className="px-5 py-3">
                  <p className="text-xs text-[#111827] leading-snug">{item.summary}</p>
                  <p className="text-[11px] text-[#6b7280] mt-1">
                    {item.actorName} · {formatUtcTimestamp(item.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
          {session.enabledModules.includes('M05') && metrics.proposedRelationsCount > 0 && (
            <div className="px-5 py-3 border-t border-[#e2e6ec] bg-[#f8fafc] rounded-b-xl">
              <button
                type="button"
                onClick={() => onNavigate('graph')}
                className="w-full inline-flex items-center justify-between text-xs font-medium text-[#1d3557] hover:underline cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <GitFork className="h-3.5 w-3.5" />
                  Tinjau {metrics.proposedRelationsCount} relasi graph usulan AI
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </section>
      </div>

      {duplicates.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-[#fffbeb] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#b45309]">Pemeriksaan Duplikasi Transaksi</p>
            <p className="text-xs text-[#4b5563] mt-0.5">
              Ditemukan {duplicates.length} pasang transaksi dengan kesamaan pihak lawan, nominal, dan tanggal. Tinjau secara manual di CORTEX Flow.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="px-3 py-1.5 text-xs font-medium text-[#111827] bg-white border border-amber-300 rounded-lg hover:bg-amber-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Buka Transaksi
          </button>
        </section>
      )}
    </div>
  );
}
