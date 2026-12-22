import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import type { AuditLog, SessionInfo } from '../shared/types.ts';
import { ROLE_LABELS, formatUtcTimestamp } from '../shared/domain.ts';
import { listAuditLogs } from '../lib/firestoreRepo.ts';

interface AuditViewProps {
  session: SessionInfo;
  refreshKey: number;
}

export function AuditView({ session, refreshKey }: AuditViewProps) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listAuditLogs(session.tenant.id);
      setLogs(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat audit log.');
    } finally {
      setLoading(false);
    }
  }, [session.tenant.id]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (a) =>
        a.action.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.actorName.toLowerCase().includes(q) ||
        a.resourceId.toLowerCase().includes(q),
    );
  }, [logs, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-[#6b7280]">Platform Core · Append-Only Firestore Log</p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111827] mt-0.5 font-[Plus_Jakarta_Sans]">
            Audit Log Aktivitas
          </h1>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="h-4 w-4 text-[#6b7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari aksi, pelaku, atau ID resource..."
            aria-label="Cari audit log"
            className="w-full rounded-lg border border-[#e2e6ec] bg-white pl-9 pr-3 py-2 text-xs focus:border-[#1d3557] focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-[#fef2f2] p-4 text-xs text-[#b91c1c]">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#e2e6ec] bg-[#f9fafb] text-[#6b7280]">
                <th className="px-4 py-3 font-medium">Waktu (UTC)</th>
                <th className="px-4 py-3 font-medium">Pelaku</th>
                <th className="px-4 py-3 font-medium">Aksi</th>
                <th className="px-4 py-3 font-medium">Ringkasan Aktivitas</th>
                <th className="px-4 py-3 font-medium">Resource</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2e6ec]">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#6b7280]">Memuat catatan audit...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#6b7280]">
                    <ShieldCheck className="h-6 w-6 mx-auto mb-2 opacity-60" />
                    Belum ada catatan audit yang cocok.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-[#f9fafb] align-top">
                    <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap text-[#4b5563]">
                      {formatUtcTimestamp(log.createdAt)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-medium text-[#111827]">{log.actorName}</p>
                      <p className="text-[11px] text-[#6b7280]">{ROLE_LABELS[log.actorRole]}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap text-[#1d3557]">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 text-[#111827]">{log.summary}</td>
                    <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap text-[#6b7280]">
                      {log.resourceType}:{log.resourceId}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
