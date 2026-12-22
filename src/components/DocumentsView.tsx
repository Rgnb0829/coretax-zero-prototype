import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Download,
  FileText,
  Folder,
  FolderPlus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type { DocumentRecord, FolderRecord, SessionInfo } from '../shared/types.ts';
import {
  DOCUMENT_CATEGORY_LABELS,
  escapeCsvCell,
  formatBytes,
  formatUtcTimestamp,
} from '../shared/domain.ts';
import {
  createFolder,
  deleteDocumentRecord,
  deleteFolder,
  listDocuments,
  listFolders,
} from '../lib/firestoreRepo.ts';
import { deleteVaultFileByKey } from '../lib/api.ts';
import { DocumentStatusLabel } from './StatusLabel.tsx';

interface DocumentsViewProps {
  session: SessionInfo;
  user: FirebaseUser;
  refreshKey: number;
  onOpenDocument: (id: string) => void;
  onOpenUpload: (folderId: string) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onChanged: () => void;
}

const STATUS_TABS = [
  { key: 'all', label: 'Semua' },
  { key: 'needs_review', label: 'Perlu Tinjau' },
  { key: 'extracted', label: 'Draft AI' },
  { key: 'verified', label: 'Terverifikasi' },
  { key: 'failed', label: 'Gagal' },
  { key: 'archived', label: 'Arsip' },
];

export function DocumentsView({
  session,
  user,
  refreshKey,
  onOpenDocument,
  onOpenUpload,
  onNotify,
  onChanged,
}: DocumentsViewProps) {
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [docRows, folderRows] = await Promise.all([
        listDocuments(session.tenant.id),
        listFolders(session.tenant.id),
      ]);
      setDocs(docRows);
      setFolders(folderRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar dokumen.');
    } finally {
      setLoading(false);
    }
  }, [session.tenant.id]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.filter((d) => {
      if (activeFolderId !== 'all' && (d.folderId || 'root') !== activeFolderId) return false;
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        (d.documentNumber || '').toLowerCase().includes(q) ||
        d.originalFileName.toLowerCase().includes(q) ||
        (d.relativePath || '').toLowerCase().includes(q)
      );
    });
  }, [docs, activeFolderId, statusFilter, query]);

  const handleCreateFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setCreatingFolder(true);
    try {
      const parent = activeFolderId !== 'all' && activeFolderId !== 'root' ? folderMap.get(activeFolderId) : undefined;
      await createFolder(session.tenant.id, user, session.role, {
        name: newFolderName.trim(),
        parentId: parent?.id || 'root',
        parentPath: parent?.path || '',
      });
      setNewFolderName('');
      setNewFolderOpen(false);
      onNotify('Folder cloud berhasil dibuat.');
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat folder.', 'err');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleDeleteFolder = async (folder: FolderRecord) => {
    const hasDocs = docs.some((d) => d.folderId === folder.id);
    const hasChildren = folders.some((f) => f.parentId === folder.id);
    if (hasDocs || hasChildren) {
      onNotify('Folder tidak dapat dihapus karena masih berisi dokumen atau subfolder.', 'err');
      return;
    }
    try {
      await deleteFolder(session.tenant.id, user, session.role, folder);
      if (activeFolderId === folder.id) setActiveFolderId('all');
      onNotify(`Folder "${folder.path}" dihapus.`);
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus folder.', 'err');
    }
  };

  const handleDeleteDoc = async (doc: DocumentRecord) => {
    try {
      if (doc.storageKey) {
        await deleteVaultFileByKey(doc.storageKey).catch(() => {});
      }
      await deleteDocumentRecord(session.tenant.id, user, session.role, doc);
      onNotify(`Dokumen "${doc.title}" dihapus dari cloud vault.`);
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus dokumen.', 'err');
    }
  };

  const handleExportCsv = () => {
    const header = ['id', 'folder', 'documentNumber', 'title', 'category', 'status', 'sizeBytes', 'uploadedBy', 'uploadedAt']
      .map(escapeCsvCell)
      .join(',');
    const lines = filteredDocs.map((d) =>
      [
        d.id,
        d.folderId ? folderMap.get(d.folderId)?.path || '/' : '/',
        d.documentNumber,
        d.title,
        d.category,
        d.status,
        d.sizeBytes,
        d.uploadedBy,
        d.uploadedAt,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cortex-documents-${session.tenant.code}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Ekspor CSV dokumen berhasil diunduh.');
  };

  const canWrite = session.permissions.includes('documents:write');
  const canExport = session.permissions.includes('data:export');
  const isAdmin = session.role === 'admin';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-[#6b7280]">M01 · CORTEX Docs · Cloud Server Vault</p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111827] mt-0.5 font-[Plus_Jakarta_Sans]">
            Dokumen &amp; Folder Cloud
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] bg-white border border-[#e2e6ec] rounded-lg hover:bg-[#f9fafb] whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor CSV
            </button>
          )}
          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => setNewFolderOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1d3557] bg-white border border-[#cbd5e1] rounded-lg hover:bg-[#f8fafc] whitespace-nowrap cursor-pointer"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Folder Baru
              </button>
              <button
                type="button"
                onClick={() => onOpenUpload(activeFolderId === 'all' ? 'root' : activeFolderId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1d3557] hover:bg-[#162842] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                Unggah File / Folder
              </button>
            </>
          )}
        </div>
      </div>

      {/* Cloud Folders Browser */}
      <div className="bg-white border border-[#e2e6ec] rounded-xl p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-xs font-semibold text-[#374151] uppercase tracking-wider">
            Direktori Folder Cloud ({folders.length})
          </h2>
          <span className="text-[11px] text-[#6b7280] font-[IBM_Plex_Mono]">
            cloud-vault/{session.tenant.id.slice(0, 12)}…/
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveFolderId('all')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              activeFolderId === 'all'
                ? 'bg-[#1d3557] text-white border-[#1d3557]'
                : 'bg-white text-[#374151] border-[#e2e6ec] hover:bg-[#f9fafb]'
            }`}
          >
            <Folder className="h-3.5 w-3.5" />
            Semua Dokumen ({docs.length})
          </button>

          {folders.map((folder) => {
            const count = docs.filter((d) => d.folderId === folder.id).length;
            const active = activeFolderId === folder.id;
            return (
              <div key={folder.id} className="inline-flex items-center rounded-lg border overflow-hidden border-[#e2e6ec]">
                <button
                  type="button"
                  onClick={() => setActiveFolderId(folder.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active ? 'bg-[#1d3557] text-white' : 'bg-[#f8fafc] text-[#111827] hover:bg-[#eef2f7]'
                  }`}
                >
                  <Folder className="h-3.5 w-3.5" />
                  <span>{folder.path}</span>
                  <span className={`font-mono text-[10.5px] ${active ? 'text-white/80' : 'text-[#6b7280]'}`}>
                    ({count})
                  </span>
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteFolder(folder)}
                    title={`Hapus folder ${folder.path}`}
                    className={`px-2 py-1.5 border-l border-[#e2e6ec] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1d3557] text-white/80 hover:text-white'
                        : 'bg-[#f8fafc] text-[#6b7280] hover:text-[#b91c1c]'
                    }`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#e8ecf1] overflow-x-auto">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.key
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4b5563] hover:text-[#111827]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="h-4 w-4 text-[#6b7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari judul, folder, nama file..."
            aria-label="Cari dokumen"
            className="w-full rounded-lg border border-[#e2e6ec] bg-white pl-9 pr-3 py-2 text-xs text-[#111827] focus:border-[#1d3557] focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-[#fef2f2] p-4 text-xs text-[#b91c1c]">
          {error}
        </div>
      )}

      {/* High-density table */}
      <div className="rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#e2e6ec] bg-[#f9fafb] text-[#6b7280]">
                <th className="px-4 py-3 font-medium">Dokumen &amp; Lokasi Folder</th>
                <th className="px-4 py-3 font-medium">Kategori</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Ukuran</th>
                <th className="px-4 py-3 font-medium">Diunggah</th>
                <th className="px-4 py-3 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2e6ec]">
              {loading && docs.length === 0 ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="px-4 py-3.5">
                      <div className="h-5 rounded bg-[#f3f4f6] animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredDocs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <FileText className="h-7 w-7 text-[#9ca3af] mx-auto mb-2" />
                    <p className="text-sm font-medium text-[#111827]">
                      Belum ada dokumen pada folder / filter ini
                    </p>
                    <p className="text-xs text-[#6b7280] mt-1">
                      Klik &ldquo;Unggah File / Folder&rdquo; untuk menyimpan dokumen ke Cloud Server Vault.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredDocs.map((doc) => {
                  const folderPath = doc.folderId && doc.folderId !== 'root' ? folderMap.get(doc.folderId)?.path || '/' : '/';
                  return (
                    <tr key={doc.id} className="hover:bg-[#f9fafb] transition-colors">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => onOpenDocument(doc.id)}
                          className="text-left group cursor-pointer"
                        >
                          <p className="text-sm font-medium text-[#111827] group-hover:text-[#1d3557] group-hover:underline">
                            {doc.title}
                          </p>
                          <p className="font-mono text-[11px] text-[#6b7280] mt-0.5">
                            {folderPath} · {doc.documentNumber || doc.originalFileName}
                          </p>
                        </button>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[#374151]">
                        <span>{DOCUMENT_CATEGORY_LABELS[doc.category]}</span>
                        {doc.categoryConfidence > 0 && (
                          <span className="ml-1.5 font-mono text-[11px] text-[#6b7280] tabular-nums">
                            {Math.round(doc.categoryConfidence * 100)}%
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <DocumentStatusLabel status={doc.status} />
                        {doc.lastError && (
                          <p className="text-[11px] text-[#b91c1c] mt-0.5 max-w-xs truncate" title={doc.lastError}>
                            {doc.lastError}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#374151] whitespace-nowrap">
                        {formatBytes(doc.sizeBytes)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[#6b7280]">
                        <p>{formatUtcTimestamp(doc.uploadedAt)}</p>
                        <p className="text-[11px]">{doc.uploadedBy}</p>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenDocument(doc.id)}
                            className="px-2.5 py-1 text-xs font-medium text-[#1d3557] hover:underline cursor-pointer"
                          >
                            Periksa
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteDoc(doc)}
                              title="Hapus dokumen"
                              className="p-1 text-[#9ca3af] hover:text-[#b91c1c] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Folder Modal */}
      {newFolderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-[#e2e6ec] bg-white p-6 shadow-xl">
            <h2 className="text-base font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
              Buat Folder Cloud Baru
            </h2>
            <p className="mt-1 text-xs text-[#6b7280]">
              Lokasi induk: {activeFolderId !== 'all' && activeFolderId !== 'root' ? folderMap.get(activeFolderId)?.path || '/' : '/'}
            </p>
            <form onSubmit={handleCreateFolder} className="mt-4 space-y-4">
              <input
                type="text"
                required
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Contoh: Faktur-Q4-2026"
                className="w-full rounded-lg border border-[#d1d5db] px-3 py-2 text-sm focus:border-[#1d3557] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewFolderOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium border border-[#d1d5db] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creatingFolder}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1d3557] rounded-lg hover:bg-[#162842] disabled:opacity-50 cursor-pointer"
                >
                  {creatingFolder ? 'Menyimpan...' : 'Buat Folder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
