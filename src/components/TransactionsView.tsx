import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Download, Link2, Plus, Search, X } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type {
  Counterparty,
  DocumentRecord,
  SessionInfo,
  TransactionRecord,
} from '../shared/types.ts';
import {
  detectDuplicateCandidates,
  escapeCsvCell,
  formatCurrency,
} from '../shared/domain.ts';
import {
  createCounterparty,
  createTransaction,
  linkDocumentToTransaction,
  listCounterparties,
  listDocuments,
  listTransactions,
} from '../lib/firestoreRepo.ts';
import { TransactionStatusLabel } from './StatusLabel.tsx';

interface TransactionsViewProps {
  session: SessionInfo;
  user: FirebaseUser;
  refreshKey: number;
  onOpenDocument: (id: string) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onChanged: () => void;
}

export function TransactionsView({
  session,
  user,
  refreshKey,
  onOpenDocument,
  onNotify,
  onChanged,
}: TransactionsViewProps) {
  const [tab, setTab] = useState<'transactions' | 'counterparties'>('transactions');
  const [txs, setTxs] = useState<TransactionRecord[]>([]);
  const [cps, setCps] = useState<Counterparty[]>([]);
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [linkTx, setLinkTx] = useState<TransactionRecord | null>(null);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [matchReason, setMatchReason] = useState('');

  const [refCode, setRefCode] = useState('');
  const [cpName, setCpName] = useState('');
  const [direction, setDirection] = useState<'payable' | 'receivable'>('payable');
  const [category, setCategory] = useState('Operasional');
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');

  const [cpOpen, setCpOpen] = useState(false);
  const [newCpName, setNewCpName] = useState('');
  const [newCpKind, setNewCpKind] = useState<'vendor' | 'customer' | 'related_party'>('vendor');
  const [newCpCity, setNewCpCity] = useState('');
  const [newCpNotes, setNewCpNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [txRows, cpRows, docRows] = await Promise.all([
        listTransactions(session.tenant.id),
        listCounterparties(session.tenant.id),
        listDocuments(session.tenant.id).catch(() => [] as DocumentRecord[]),
      ]);
      setTxs(txRows);
      setCps(cpRows);
      setDocs(docRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data transaksi.');
    } finally {
      setLoading(false);
    }
  }, [session.tenant.id]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const docMap = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  const dupMap = useMemo(() => {
    const dups = detectDuplicateCandidates(txs);
    return new Map(dups.map((d) => [d.transactionId, d]));
  }, [txs]);

  const filteredTxs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return txs;
    return txs.filter(
      (t) =>
        t.referenceCode.toLowerCase().includes(q) ||
        t.counterpartyName.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  }, [txs, query]);

  const canWrite = session.permissions.includes('transactions:write');
  const canExport = session.permissions.includes('data:export');

  const handleExportCsv = () => {
    const header = ['id', 'referenceCode', 'counterpartyName', 'direction', 'category', 'transactionDate', 'currency', 'amount', 'status']
      .map(escapeCsvCell)
      .join(',');
    const lines = filteredTxs.map((t) =>
      [t.id, t.referenceCode, t.counterpartyName, t.direction, t.category, t.transactionDate, t.currency, t.amount, t.status]
        .map(escapeCsvCell)
        .join(','),
    );
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cortex-transactions-${session.tenant.code}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Ekspor transaksi CSV selesai.');
  };

  const handleCreateTx = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await createTransaction(session.tenant.id, user, session.role, {
        referenceCode: refCode,
        counterpartyName: cpName,
        direction,
        category,
        transactionDate: txDate,
        currency: 'IDR',
        amount: Number(amount),
        description,
      });
      setCreateOpen(false);
      setRefCode('');
      setCpName('');
      setAmount('');
      setDescription('');
      onNotify('Transaksi baru berhasil disimpan.');
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat transaksi.', 'err');
    }
  };

  const handleLinkDoc = async (e: FormEvent) => {
    e.preventDefault();
    if (!linkTx || !selectedDocId) return;
    const docRecord = docMap.get(selectedDocId);
    if (!docRecord) return;
    try {
      await linkDocumentToTransaction(
        session.tenant.id,
        user,
        session.role,
        linkTx,
        docRecord,
        matchReason || 'Ditautkan manual melalui CORTEX Flow.',
      );
      setLinkTx(null);
      setSelectedDocId('');
      setMatchReason('');
      onNotify('Dokumen berhasil ditautkan ke transaksi.');
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menautkan dokumen.', 'err');
    }
  };

  const handleCreateCp = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await createCounterparty(session.tenant.id, user, session.role, {
        name: newCpName,
        kind: newCpKind,
        npwpMasked: 'Belum diverifikasi',
        city: newCpCity,
        notes: newCpNotes,
      });
      setCpOpen(false);
      setNewCpName('');
      setNewCpCity('');
      setNewCpNotes('');
      onNotify('Pihak terkait berhasil ditambahkan.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah pihak terkait.', 'err');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-[#6b7280]">M02 · CORTEX Flow</p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111827] mt-0.5 font-[Plus_Jakarta_Sans]">
            Transaksi &amp; Pihak Terkait
          </h1>
        </div>
        <div className="flex items-center gap-2">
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
            <button
              type="button"
              onClick={() => (tab === 'transactions' ? setCreateOpen(true) : setCpOpen(true))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1d3557] hover:bg-[#162842] rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {tab === 'transactions' ? 'Transaksi Baru' : 'Tambah Counterparty'}
            </button>
          )}
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#e8ecf1]">
          <button
            type="button"
            onClick={() => setTab('transactions')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'transactions' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4b5563]'
            }`}
          >
            Daftar Transaksi ({txs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('counterparties')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'counterparties' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4b5563]'
            }`}
          >
            Pihak Terkait ({cps.length})
          </button>
        </div>

        {tab === 'transactions' && (
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-[#6b7280] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari referensi, vendor, deskripsi..."
              aria-label="Cari transaksi"
              className="w-full rounded-lg border border-[#e2e6ec] bg-white pl-9 pr-3 py-2 text-xs focus:border-[#1d3557] focus:outline-none"
            />
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-[#fef2f2] p-4 text-xs text-[#b91c1c]">
          {error}
        </div>
      )}

      {tab === 'transactions' ? (
        <div className="rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2e6ec] bg-[#f9fafb] text-[#6b7280]">
                  <th className="px-4 py-3 font-medium">Referensi &amp; Deskripsi</th>
                  <th className="px-4 py-3 font-medium">Pihak Lawan</th>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium text-right">Nominal</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Dokumen Pendukung</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e6ec]">
                {loading && txs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#6b7280]">Memuat transaksi...</td>
                  </tr>
                ) : filteredTxs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#6b7280]">
                      Belum ada transaksi tercatat pada tenant ini.
                    </td>
                  </tr>
                ) : (
                  filteredTxs.map((tx) => {
                    const dup = dupMap.get(tx.id);
                    const linkedIds = tx.linkedDocIds || [];
                    return (
                      <tr key={tx.id} className="hover:bg-[#f9fafb] align-top">
                        <td className="px-4 py-3">
                          <p className="font-mono font-medium text-[#111827]">{tx.referenceCode}</p>
                          <p className="text-[#4b5563] mt-0.5 max-w-xs">{tx.description}</p>
                          {dup && (
                            <p className="mt-1 inline-flex items-start gap-1 text-[11px] font-medium text-[#b45309]">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                              <span>
                                Kandidat duplikat {dup.duplicateOfRef} ({Math.round(dup.score * 100)}%)
                              </span>
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-medium text-[#111827]">{tx.counterpartyName}</p>
                          <p className="text-[11px] text-[#6b7280]">
                            {tx.direction === 'receivable' ? 'Piutang / Masuk' : 'Hutang / Keluar'} · {tx.category}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap text-[#4b5563]">
                          {tx.transactionDate}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-right font-medium whitespace-nowrap text-[#111827]">
                          {formatCurrency(tx.amount, tx.currency)}
                        </td>
                        <td className="px-4 py-3">
                          <TransactionStatusLabel status={tx.status} />
                        </td>
                        <td className="px-4 py-3">
                          {linkedIds.length === 0 ? (
                            <span className="text-[#9ca3af]">Belum tertaut</span>
                          ) : (
                            <div className="space-y-1">
                              {linkedIds.map((docId) => {
                                const doc = docMap.get(docId);
                                return (
                                  <button
                                    key={docId}
                                    type="button"
                                    onClick={() => onOpenDocument(docId)}
                                    className="block text-left font-mono text-[11px] text-[#1d3557] hover:underline cursor-pointer"
                                  >
                                    {doc?.documentNumber || doc?.title || docId}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => {
                                setLinkTx(tx);
                                setSelectedDocId('');
                                setMatchReason('');
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#1d3557] hover:underline cursor-pointer"
                            >
                              <Link2 className="h-3.5 w-3.5" />
                              Tautkan
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#e2e6ec] bg-[#f9fafb] text-[#6b7280]">
                <th className="px-4 py-3 font-medium">Nama Entitas</th>
                <th className="px-4 py-3 font-medium">Jenis</th>
                <th className="px-4 py-3 font-medium">NPWP (Masked)</th>
                <th className="px-4 py-3 font-medium">Kota</th>
                <th className="px-4 py-3 font-medium">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2e6ec]">
              {cps.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#6b7280]">
                    Belum ada pihak terkait.
                  </td>
                </tr>
              ) : (
                cps.map((cp) => (
                  <tr key={cp.id} className="hover:bg-[#f9fafb]">
                    <td className="px-4 py-3 font-medium text-[#111827]">{cp.name}</td>
                    <td className="px-4 py-3 text-[#4b5563]">
                      {cp.kind === 'customer' ? 'Pelanggan' : cp.kind === 'related_party' ? 'Pihak Berelasi' : 'Vendor'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#4b5563]">{cp.npwpMasked}</td>
                    <td className="px-4 py-3 text-[#4b5563]">{cp.city}</td>
                    <td className="px-4 py-3 text-[#6b7280]">{cp.notes || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Transaction Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-[#e2e6ec] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e2e6ec] px-6 py-4">
              <h2 className="text-base font-semibold text-[#111827]">Catat Transaksi Dasar</h2>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Tutup" className="p-1 text-[#6b7280] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateTx} className="p-6 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#374151] mb-1">Kode Referensi</label>
                  <input required value={refCode} onChange={(e) => setRefCode(e.target.value)} placeholder="TX-2026-305" className="w-full rounded-lg border border-[#d1d5db] px-3 py-2 font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-[#374151] mb-1">Tanggal</label>
                  <input type="date" required value={txDate} onChange={(e) => setTxDate(e.target.value)} className="w-full rounded-lg border border-[#d1d5db] px-3 py-2 font-mono" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#374151] mb-1">Pihak Lawan (Vendor / Customer)</label>
                <input required value={cpName} onChange={(e) => setCpName(e.target.value)} placeholder="PT Contoh Mitra Nusantara" className="w-full rounded-lg border border-[#d1d5db] px-3 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#374151] mb-1">Arah Transaksi</label>
                  <select value={direction} onChange={(e) => setDirection(e.target.value as 'payable' | 'receivable')} className="w-full rounded-lg border border-[#d1d5db] px-3 py-2 bg-white">
                    <option value="payable">Hutang / Pengeluaran</option>
                    <option value="receivable">Piutang / Pemasukan</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#374151] mb-1">Nominal (IDR)</label>
                  <input type="number" min="1" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="15000000" className="w-full rounded-lg border border-[#d1d5db] px-3 py-2 font-mono" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#374151] mb-1">Kategori</label>
                <input value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-lg border border-[#d1d5db] px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium text-[#374151] mb-1">Deskripsi</label>
                <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ringkasan transaksi bisnis" className="w-full rounded-lg border border-[#d1d5db] px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#e2e6ec]">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-3.5 py-2 border border-[#d1d5db] rounded-lg cursor-pointer">Batal</button>
                <button type="submit" className="px-4 py-2 text-white bg-[#1d3557] rounded-lg hover:bg-[#162842] cursor-pointer">Simpan Transaksi</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Link Document Modal */}
      {linkTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-[#e2e6ec] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e2e6ec] px-6 py-4">
              <h2 className="text-base font-semibold text-[#111827]">Tautkan Dokumen</h2>
              <button type="button" onClick={() => setLinkTx(null)} aria-label="Tutup" className="p-1 text-[#6b7280] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleLinkDoc} className="p-6 space-y-4 text-xs">
              <p className="text-[#4b5563]">
                Menautkan dokumen sumber ke <strong className="font-mono text-[#111827]">{linkTx.referenceCode}</strong> ({formatCurrency(linkTx.amount)}).
              </p>
              <div>
                <label className="block font-medium text-[#374151] mb-1">Pilih Dokumen</label>
                <select required value={selectedDocId} onChange={(e) => setSelectedDocId(e.target.value)} className="w-full rounded-lg border border-[#d1d5db] px-3 py-2 bg-white">
                  <option value="">-- Pilih dokumen tenant --</option>
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.documentNumber || d.title} — {d.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#374151] mb-1">Alasan / Bukti Kecocokan</label>
                <input value={matchReason} onChange={(e) => setMatchReason(e.target.value)} placeholder="Contoh: Nominal dan nomor faktur sesuai" className="w-full rounded-lg border border-[#d1d5db] px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#e2e6ec]">
                <button type="button" onClick={() => setLinkTx(null)} className="px-3.5 py-2 border border-[#d1d5db] rounded-lg cursor-pointer">Batal</button>
                <button type="submit" className="px-4 py-2 text-white bg-[#1d3557] rounded-lg cursor-pointer">Simpan Tautan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Counterparty Modal */}
      {cpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-[#e2e6ec] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e2e6ec] px-6 py-4">
              <h2 className="text-base font-semibold text-[#111827]">Tambah Pihak Terkait</h2>
              <button type="button" onClick={() => setCpOpen(false)} aria-label="Tutup" className="p-1 text-[#6b7280] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCp} className="p-6 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-[#374151] mb-1">Nama Entitas</label>
                <input required value={newCpName} onChange={(e) => setNewCpName(e.target.value)} className="w-full rounded-lg border border-[#d1d5db] px-3 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#374151] mb-1">Jenis</label>
                  <select value={newCpKind} onChange={(e) => setNewCpKind(e.target.value as 'vendor' | 'customer' | 'related_party')} className="w-full rounded-lg border border-[#d1d5db] px-3 py-2 bg-white">
                    <option value="vendor">Vendor</option>
                    <option value="customer">Pelanggan</option>
                    <option value="related_party">Pihak Berelasi</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#374151] mb-1">Kota</label>
                  <input value={newCpCity} onChange={(e) => setNewCpCity(e.target.value)} className="w-full rounded-lg border border-[#d1d5db] px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#374151] mb-1">Catatan</label>
                <input value={newCpNotes} onChange={(e) => setNewCpNotes(e.target.value)} className="w-full rounded-lg border border-[#d1d5db] px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#e2e6ec]">
                <button type="button" onClick={() => setCpOpen(false)} className="px-3.5 py-2 border border-[#d1d5db] rounded-lg cursor-pointer">Batal</button>
                <button type="submit" className="px-4 py-2 text-white bg-[#1d3557] rounded-lg cursor-pointer">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
