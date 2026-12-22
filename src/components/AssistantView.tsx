import { useEffect, useState, type FormEvent } from 'react';
import { Send, FileText, ArrowRight, AlertCircle, Info, Loader2 } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type { AIInsight, InsightCitation, SessionInfo } from '../shared/types.ts';
import { formatUtcTimestamp } from '../shared/domain.ts';
import {
  listCounterparties,
  listDocuments,
  listGraph,
  listInsights,
  listTransactions,
  saveAIInsight,
} from '../lib/firestoreRepo.ts';
import { runServerAssistantQuery } from '../lib/api.ts';

interface AssistantViewProps {
  session: SessionInfo;
  user: FirebaseUser;
  onOpenDocument: (id: string) => void;
  onNavigate: (view: string) => void;
}

const SUGGESTED_QUESTIONS = [
  'Dokumen mana saja yang saat ini masih berstatus perlu tinjau atau gagal diproses?',
  'Transaksi apa saja yang berpotensi duplikat dan bagaimana buktinya?',
  'Ringkas hubungan antara dokumen, pihak lawan, dan transaksi pada tenant ini.',
];

export function AssistantView({ session, user, onOpenDocument, onNavigate }: AssistantViewProps) {
  const [question, setQuestion] = useState('');
  const [insights, setInsights] = useState<AIInsight[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    listInsights(session.tenant.id)
      .then((rows) => setInsights(rows))
      .catch(() => {});
  }, [session.tenant.id]);

  const handleSubmit = async (e?: FormEvent, preset?: string) => {
    if (e) e.preventDefault();
    const q = (preset ?? question).trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    try {
      const [documents, transactions, counterparties, graph] = await Promise.all([
        listDocuments(session.tenant.id),
        listTransactions(session.tenant.id),
        listCounterparties(session.tenant.id),
        listGraph(session.tenant.id),
      ]);

      const answer = await runServerAssistantQuery({
        tenantName: session.tenant.name,
        question: q,
        documents,
        fields: [],
        transactions,
        counterparties,
        entities: graph.entities,
        relationships: graph.relationships,
      });

      const saved = await saveAIInsight(session.tenant.id, user, session.role, {
        question: q,
        summary: answer.summary,
        methodNote: answer.methodNote,
        limitations: answer.limitations,
        status: answer.status,
        citations: answer.citations,
      });
      setInsights((prev) => [saved, ...prev]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses pertanyaan AI Assistant.');
    } finally {
      setLoading(false);
    }
  };

  const handleCitationClick = (c: InsightCitation) => {
    if (c.type === 'document') {
      onOpenDocument(c.id);
    } else if (c.type === 'transaction' || c.type === 'counterparty') {
      onNavigate('transactions');
    } else if (c.type === 'relationship') {
      onNavigate('graph');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <p className="text-xs text-[#6b7280]">
          M10 · AI Assistant Berbasis Data Tenant ({session.tenant.name})
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-[#111827] mt-0.5 font-[Plus_Jakarta_Sans]">
          Tanya Data dengan Referensi Sumber
        </h1>
        <p className="text-xs text-[#4b5563] mt-1 max-w-2xl">
          Setiap jawaban hanya merujuk record yang tersimpan pada tenant aktif, menyertakan metode dan batasan data.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-[#e2e6ec] bg-white p-4 space-y-3">
        <label htmlFor="assistant-query" className="sr-only">
          Pertanyaan untuk AI Assistant
        </label>
        <textarea
          id="assistant-query"
          rows={3}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Tanyakan ringkasan dokumen, kandidat duplikat, atau hubungan transaksi pada tenant ini..."
          className="w-full resize-none border-0 bg-transparent text-sm text-[#111827] placeholder:text-[#9ca3af] focus:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#e2e6ec]">
          <div className="flex flex-wrap items-center gap-3">
            {SUGGESTED_QUESTIONS.map((sq, idx) => (
              <button
                key={idx}
                type="button"
                disabled={loading}
                onClick={() => void handleSubmit(undefined, sq)}
                className="text-[11px] text-[#4b5563] hover:text-[#1d3557] hover:underline text-left cursor-pointer"
              >
                &ldquo;{sq.slice(0, 40)}…&rdquo;
              </button>
            ))}
          </div>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1d3557] hover:bg-[#162842] rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {loading ? 'Menganalisis...' : 'Kirim Kueri'}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-red-200 bg-[#fef2f2] px-4 py-3 text-xs text-[#b91c1c] flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Kueri tidak dapat diselesaikan</p>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      <div className="space-y-4">
        {insights.length === 0 && !loading ? (
          <div className="rounded-xl border border-[#e2e6ec] bg-white p-8 text-center">
            <Info className="h-6 w-6 text-[#9ca3af] mx-auto mb-2" />
            <p className="text-sm font-medium text-[#111827]">Belum ada riwayat kueri</p>
            <p className="text-xs text-[#6b7280] mt-1">
              Ajukan pertanyaan di atas untuk menghasilkan ringkasan terstruktur lengkap dengan sitasi sumber.
            </p>
          </div>
        ) : (
          insights.map((ins) => (
            <article key={ins.id} className="rounded-xl border border-[#e2e6ec] bg-white p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-[#e2e6ec] pb-3">
                <h2 className="text-sm font-semibold text-[#111827]">{ins.question}</h2>
                <span
                  className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                    ins.status === 'needs_review'
                      ? 'text-[#b45309]'
                      : ins.status === 'verified'
                        ? 'text-[#0f766e]'
                        : 'text-[#1d3557]'
                  }`}
                >
                  {ins.status === 'needs_review'
                    ? 'Status: Perlu Tinjau'
                    : ins.status === 'verified'
                      ? 'Status: Terverifikasi'
                      : 'Status: Informasional'}
                </span>
              </div>

              <p className="text-sm leading-relaxed text-[#111827] whitespace-pre-line">{ins.summary}</p>

              {ins.citations.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-[#6b7280]">
                    Referensi Sumber Terverifikasi ({ins.citations.length})
                  </p>
                  <div className="divide-y divide-[#e2e6ec] rounded-lg border border-[#e2e6ec]">
                    {ins.citations.map((c, idx) => (
                      <button
                        key={`${c.type}-${c.id}-${idx}`}
                        type="button"
                        onClick={() => handleCitationClick(c)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#f9fafb] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex items-start gap-2 text-xs">
                          <FileText className="h-3.5 w-3.5 text-[#1d3557] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="font-medium text-[#111827] truncate">
                              {c.label}
                              <span className="ml-1.5 font-mono text-[11px] text-[#6b7280]">({c.type})</span>
                            </p>
                            <p className="text-[#4b5563] truncate">{c.detail}</p>
                          </div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-[#9ca3af] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#e2e6ec] text-[11px] text-[#6b7280]">
                <div>
                  <span className="font-medium text-[#374151]">Metode:</span>{' '}
                  {ins.methodNote} · <span className="font-mono">{formatUtcTimestamp(ins.retrievedAt)}</span>
                </div>
                <div>
                  <span className="font-medium text-[#374151]">Batasan:</span> {ins.limitations}
                </div>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
