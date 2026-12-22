import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Link2,
  RefreshCw,
  AlertTriangle,
  Archive,
  History,
  Plus,
  Folder,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type {
  DocumentRecord,
  DocumentReview,
  ExtractedField,
  FolderRecord,
  MatchSuggestion,
  SessionInfo,
  TransactionDocumentLink,
  TransactionRecord,
} from '../shared/types.ts';
import {
  DOCUMENT_CATEGORY_LABELS,
  formatBytes,
  formatCurrency,
  formatUtcTimestamp,
  suggestDocumentMatches,
} from '../shared/domain.ts';
import {
  createTransaction,
  getDocumentDetail,
  linkDocumentToTransaction,
  listFolders,
  listTransactions,
  markDocumentFailed,
  moveDocumentToFolder,
  reviewExtractedField,
  saveExtractionResults,
  updateDocumentStatus,
} from '../lib/firestoreRepo.ts';
import { runServerExtraction } from '../lib/api.ts';
import { ConfidenceText, DocumentStatusLabel, FieldStatusLabel } from './StatusLabel.tsx';
import { DocumentPreview } from './DocumentPreview.tsx';

interface DocumentReviewViewProps {
  documentId: string;
  session: SessionInfo;
  user: FirebaseUser;
  onBack: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onChanged: () => void;
}

export function DocumentReviewView({
  documentId,
  session,
  user,
  onBack,
  onNotify,
  onChanged,
}: DocumentReviewViewProps) {
  const [doc, setDoc] = useState<DocumentRecord | null>(null);
  const [fields, setFields] = useState<ExtractedField[]>([]);
  const [reviews, setReviews] = useState<DocumentReview[]>([]);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [allTxs, setAllTxs] = useState<TransactionRecord[]>([]);
  const [linkedTxs, setLinkedTxs] = useState<TransactionRecord[]>([]);
  const [suggestions, setSuggestions] = useState<MatchSuggestion[]>([]);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editReason, setEditReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, txRows, folderRows] = await Promise.all([
        getDocumentDetail(session.tenant.id, documentId),
        listTransactions(session.tenant.id).catch(() => [] as TransactionRecord[]),
        listFolders(session.tenant.id).catch(() => [] as FolderRecord[]),
      ]);
      setDoc(detail.document);
      setFields(detail.fields);
      setReviews(detail.reviews);
      setAllTxs(txRows);
      setFolders(folderRows);

      const linked = txRows.filter((t) => (t.linkedDocIds || []).includes(detail.document.id));
      setLinkedTxs(linked);

      const links: TransactionDocumentLink[] = linked.map((t) => ({
        id: `${t.id}-${detail.document.id}`,
        tenantId: session.tenant.id,
        transactionId: t.id,
        documentId: detail.document.id,
        linkedBy: '',
        linkedAt: '',
        matchReason: '',
      }));
      setSuggestions(suggestDocumentMatches(detail.document, detail.fields, txRows, links));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat detail dokumen.');
    } finally {
      setLoading(false);
    }
  }, [documentId, session.tenant.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const canReview = session.permissions.includes('extractions:review');
  const canProcess = session.permissions.includes('documents:process');
  const canWriteTx = session.permissions.includes('transactions:write');
  const isAdmin = session.role === 'admin';

  const handleStartEdit = (f: ExtractedField) => {
    setSelectedFieldId(f.id);
    setEditingFieldId(f.id);
    setEditValue(f.normalizedValue);
    setEditReason('');
  };

  const handleSubmitField = async (
    field: ExtractedField,
    action: 'corrected' | 'verified' | 'flagged',
  ) => {
    setBusy(true);
    try {
      await reviewExtractedField(session.tenant.id, user, session.role, field, {
        action,
        normalizedValue: action === 'corrected' ? editValue : field.normalizedValue,
        reason: editReason,
      });
      setEditingFieldId(null);
      setEditReason('');
      onNotify(
        action === 'verified'
          ? 'Field disetujui dan tercatat pada histori review.'
          : action === 'corrected'
            ? 'Koreksi tersimpan; nilai asli AI tetap dipertahankan.'
            : 'Field ditandai untuk tinjauan lanjutan.',
      );
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan review.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleDocStatus = async (status: 'verified' | 'needs_review' | 'archived') => {
    if (!doc) return;
    setBusy(true);
    try {
      await updateDocumentStatus(session.tenant.id, user, session.role, doc, status);
      onNotify(
        status === 'verified'
          ? 'Dokumen disetujui sebagai Terverifikasi.'
          : status === 'archived'
            ? 'Dokumen diarsipkan.'
            : 'Dokumen dikembalikan ke status Perlu Tinjau.',
      );
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleRetryProcess = async () => {
    if (!doc) return;
    setBusy(true);
    try {
      const extraction = await runServerExtraction({
        tenantId: session.tenant.id,
        storageKey: doc.storageKey,
        mimeType: doc.mimeType,
        fileName: doc.originalFileName,
        ocrText: doc.ocrText,
      });
      await saveExtractionResults(session.tenant.id, user, session.role, doc.id, extraction);
      onNotify(`Ekstraksi AI selesai (${extraction.fields.length} field).`);
      await load();
      onChanged();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan ekstraksi AI.';
      await markDocumentFailed(session.tenant.id, doc.id, msg).catch(() => {});
      onNotify(msg, 'err');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleMoveFolder = async (folderId: string) => {
    if (!doc || !isAdmin) return;
    setBusy(true);
    try {
      await moveDocumentToFolder(session.tenant.id, user, session.role, doc.id, folderId);
      onNotify('Dokumen dipindahkan ke folder cloud baru.');
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memindahkan dokumen.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkSuggested = async (s: MatchSuggestion) => {
    if (!doc) return;
    const tx = allTxs.find((t) => t.id === s.transactionId);
    if (!tx) return;
    setBusy(true);
    try {
      await linkDocumentToTransaction(
        session.tenant.id,
        user,
        session.role,
        tx,
        doc,
        s.reasons.join('; '),
      );
      onNotify(`Dokumen ditautkan ke transaksi ${s.referenceCode}.`);
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menautkan transaksi.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTxFromDoc = async () => {
    if (!doc) return;
    const totalField = fields.find((f) => f.fieldName === 'total_amount');
    const cpField = fields.find((f) => f.fieldName === 'counterparty_name');
    const dateField = fields.find((f) => f.fieldName === 'document_date');
    const amountRaw = (totalField?.normalizedValue || '0').replace(/[^\d.]/g, '');
    const amount = Number(amountRaw) || 0;
    if (amount <= 0) {
      onNotify('Nominal total belum tersedia/valid. Koreksi field total terlebih dahulu.', 'err');
      return;
    }
    setBusy(true);
    try {
      const refCode = `TX-${(doc.documentNumber || doc.id).replace(/[^a-zA-Z0-9-]/g, '').slice(0, 18)}`;
      await createTransaction(session.tenant.id, user, session.role, {
        referenceCode: refCode,
        counterpartyName: cpField?.normalizedValue || 'Vendor Belum Teridentifikasi',
        direction: doc.category === 'purchase_order' ? 'receivable' : 'payable',
        category: DOCUMENT_CATEGORY_LABELS[doc.category],
        description: `Dibuat dari dokumen ${doc.title}`,
        transactionDate: dateField?.normalizedValue?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        currency: 'IDR',
        amount,
        linkedDocIds: [doc.id],
      });
      onNotify(`Transaksi ${refCode} berhasil dibuat dan ditautkan.`);
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat transaksi.', 'err');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !doc) {
    return (
      <div className="space-y-4">
        <div className="h-12 rounded-xl bg-white border border-[#e2e6ec] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-[480px] rounded-xl bg-white border border-[#e2e6ec] animate-pulse" />
          <div className="h-[480px] rounded-xl bg-white border border-[#e2e6ec] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4b5563] hover:text-[#111827] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Dokumen
        </button>
        <div className="rounded-xl border border-red-200 bg-[#fef2f2] p-5 text-sm text-[#b91c1c]">
          {error || 'Dokumen tidak ditemukan.'}
        </div>
      </div>
    );
  }

  const currentFolder = folders.find((f) => f.id === doc.folderId);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#e2e6ec] pb-4">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6b7280] hover:text-[#111827] mb-2 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke daftar dokumen
          </button>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-xl font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">{doc.title}</h1>
            <DocumentStatusLabel status={doc.status} />
          </div>
          <div className="text-xs text-[#6b7280] mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{DOCUMENT_CATEGORY_LABELS[doc.category]}</span>
            <span>·</span>
            <span className="font-mono">{doc.originalFileName}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 font-mono text-[#1d3557]">
              <Folder className="h-3 w-3" />
              {currentFolder?.path || '/'}
            </span>
            {isAdmin && (
              <select
                value={doc.folderId || 'root'}
                disabled={busy}
                onChange={(e) => void handleMoveFolder(e.target.value)}
                aria-label="Pindahkan folder"
                className="ml-1 rounded border border-[#d1d5db] bg-white px-2 py-0.5 text-[11px] text-[#374151]"
              >
                <option value="root">Pindah ke /</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.path}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canProcess && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRetryProcess()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] bg-white border border-[#d1d5db] rounded-lg hover:bg-[#f9fafb] whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              Ekstrak AI
            </button>
          )}
          {canReview && doc.status !== 'archived' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDocStatus('archived')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] bg-white border border-[#d1d5db] rounded-lg hover:bg-[#f9fafb] whitespace-nowrap cursor-pointer"
            >
              <Archive className="h-3.5 w-3.5" />
              Arsipkan
            </button>
          )}
          {canReview && doc.status !== 'verified' && doc.status !== 'archived' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDocStatus('verified')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1d3557] hover:bg-[#162842] rounded-lg whitespace-nowrap cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Setujui Dokumen
            </button>
          )}
        </div>
      </div>

      {doc.lastError && (
        <div className="rounded-xl border border-red-200 bg-[#fef2f2] px-4 py-3 text-xs text-[#b91c1c] flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Pemrosesan AI Gagal</p>
            <p className="mt-0.5">{doc.lastError}</p>
          </div>
        </div>
      )}

      {/* Side-by-side Human-in-the-loop Review */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
              Pratinjau Cloud Server Vault
            </h2>
            <span className="font-mono text-xs text-[#6b7280]">{formatBytes(doc.sizeBytes)}</span>
          </div>
          <DocumentPreview document={doc} fields={fields} selectedFieldId={selectedFieldId} />
        </div>

        <div className="xl:col-span-6 space-y-5">
          {/* Extracted Fields */}
          <section className="rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#e2e6ec] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
                Field Hasil Ekstraksi ({fields.length})
              </h2>
              <span className="text-[11px] text-[#6b7280]">
                {canReview ? 'Nilai asli AI immutable' : 'Mode baca'}
              </span>
            </div>

            {fields.length === 0 ? (
              <div className="p-6 text-xs text-[#6b7280] text-center">
                Belum ada field terstruktur yang diekstrak dari dokumen ini. Klik &ldquo;Ekstrak AI&rdquo; untuk memulai.
              </div>
            ) : (
              <div className="divide-y divide-[#e2e6ec]">
                {fields.map((f) => {
                  const isEditing = editingFieldId === f.id;
                  const isSelected = selectedFieldId === f.id;
                  return (
                    <div
                      key={f.id}
                      onClick={() => setSelectedFieldId(f.id)}
                      className={`px-5 py-3.5 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#eff6ff]/60' : 'hover:bg-[#f9fafb]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-xs font-semibold text-[#111827]">{f.label}</span>
                            <FieldStatusLabel status={f.verificationStatus} />
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[#6b7280]">
                            <ConfidenceText score={f.confidence} />
                            <span>·</span>
                            <span className="font-mono">{f.modelName}</span>
                            <span>·</span>
                            <span>Hal. {f.pageNumber}</span>
                          </div>
                        </div>

                        {canReview && !isEditing && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStartEdit(f);
                              }}
                              className="text-xs font-medium text-[#1d3557] hover:underline cursor-pointer"
                            >
                              Koreksi
                            </button>
                            {f.verificationStatus !== 'verified' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleSubmitField(f, 'verified');
                                }}
                                className="text-xs font-medium text-[#0f766e] hover:underline cursor-pointer"
                              >
                                Setujui
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {!isEditing ? (
                        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="block text-[11px] text-[#6b7280]">Nilai Terpakai (Normalized)</span>
                            <span className="font-mono font-medium text-[#111827]">{f.normalizedValue}</span>
                          </div>
                          <div>
                            <span className="block text-[11px] text-[#6b7280]">Nilai Asli AI (Raw)</span>
                            <span className="font-mono text-[#4b5563]">{f.rawValue}</span>
                          </div>
                        </div>
                      ) : (
                        <div
                          className="mt-3 space-y-2.5 pt-2.5 border-t border-[#e2e6ec]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div>
                            <label className="block text-[11px] font-medium text-[#374151] mb-1">
                              Nilai Koreksi (nilai asli &ldquo;{f.rawValue}&rdquo; tetap disimpan)
                            </label>
                            <input
                              type="text"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-1.5 font-mono text-xs text-[#111827]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-[#374151] mb-1">
                              Alasan Koreksi (append-only review trail)
                            </label>
                            <input
                              type="text"
                              value={editReason}
                              onChange={(e) => setEditReason(e.target.value)}
                              placeholder="Contoh: Nominal PPN disesuaikan dengan dokumen asli."
                              className="w-full rounded-lg border border-[#e2e6ec] bg-white px-3 py-1.5 text-xs text-[#111827]"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSubmitField(f, 'corrected')}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-[#1d3557] rounded-lg hover:bg-[#162842] disabled:opacity-50 cursor-pointer"
                            >
                              Simpan Koreksi
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSubmitField(f, 'flagged')}
                              className="px-3 py-1.5 text-xs font-medium text-[#b45309] border border-amber-300 bg-white rounded-lg hover:bg-amber-50 cursor-pointer"
                            >
                              Tandai Perlu Tinjau
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingFieldId(null)}
                              className="px-2.5 py-1.5 text-xs text-[#6b7280] hover:text-[#111827] cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Linked & Suggested Transactions */}
          <section className="rounded-xl border border-[#e2e6ec] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
                Pemetaan Transaksi
              </h2>
              {canWriteTx && linkedTxs.length === 0 && fields.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreateTxFromDoc()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1d3557] hover:underline whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Buat transaksi dari dokumen
                </button>
              )}
            </div>

            {linkedTxs.length > 0 ? (
              <div className="divide-y divide-[#e2e6ec] border border-[#e2e6ec] rounded-lg">
                {linkedTxs.map((tx) => (
                  <div key={tx.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-mono font-medium text-[#111827]">{tx.referenceCode}</p>
                      <p className="text-[#6b7280]">{tx.counterpartyName}</p>
                    </div>
                    <span className="font-mono tabular-nums font-medium text-[#111827]">
                      {formatCurrency(tx.amount, tx.currency)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#6b7280]">Dokumen ini belum ditautkan ke transaksi manapun.</p>
            )}

            {suggestions.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[#e2e6ec]">
                <p className="text-[11px] font-medium text-[#374151]">Kandidat Kecocokan Transaksi</p>
                {suggestions.map((s) => (
                  <div
                    key={s.transactionId}
                    className="rounded-lg border border-[#e2e6ec] bg-[#f8fafc] px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 text-xs">
                      <p className="font-mono font-medium text-[#111827]">
                        {s.referenceCode} · {formatCurrency(s.amount)}
                      </p>
                      <p className="text-[#6b7280] truncate">
                        {s.counterpartyName} · {s.reasons.join(', ')}
                      </p>
                    </div>
                    {canWriteTx && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleLinkSuggested(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#1d3557] rounded-lg hover:bg-[#162842] shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        <Link2 className="h-3 w-3" />
                        Tautkan
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Correction History */}
          <section className="rounded-xl border border-[#e2e6ec] bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111827] inline-flex items-center gap-1.5 font-[Plus_Jakarta_Sans]">
              <History className="h-4 w-4 text-[#6b7280]" />
              Histori Koreksi &amp; Provenance
            </h2>
            {reviews.length === 0 ? (
              <p className="text-xs text-[#6b7280]">
                Belum ada koreksi manusia yang dicatat pada dokumen ini.
              </p>
            ) : (
              <div className="divide-y divide-[#e2e6ec]">
                {reviews.map((r) => (
                  <div key={r.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#111827]">
                        {r.fieldLabel} ({r.action})
                      </span>
                      <span className="font-mono text-[11px] text-[#6b7280]">
                        {formatUtcTimestamp(r.createdAt)}
                      </span>
                    </div>
                    <p className="text-[#4b5563] mt-0.5">{r.reason}</p>
                    <p className="text-[11px] text-[#6b7280] mt-0.5 font-mono">
                      {r.previousValue} → {r.newValue} · oleh {r.reviewerName}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
