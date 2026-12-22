import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, X, GitFork, AlertTriangle } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type {
  GraphEntity,
  GraphNodeType,
  GraphRelationship,
  SessionInfo,
} from '../shared/types.ts';
import { formatUtcTimestamp } from '../shared/domain.ts';
import { listGraph, reviewGraphRelationship } from '../lib/firestoreRepo.ts';

interface GraphViewProps {
  session: SessionInfo;
  user: FirebaseUser;
  refreshKey: number;
  onOpenDocument: (id: string) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onChanged: () => void;
}

const COLUMN_X: Record<GraphNodeType, number> = {
  Tenant: 90,
  Company: 295,
  Counterparty: 525,
  Document: 775,
  Transaction: 1020,
};

const NODE_COLORS: Record<GraphNodeType, { stroke: string; fill: string; label: string }> = {
  Tenant: { stroke: '#1d3557', fill: '#eef2f7', label: 'Tenant' },
  Company: { stroke: '#334155', fill: '#f8fafc', label: 'Perusahaan' },
  Counterparty: { stroke: '#0f766e', fill: '#f0fdfa', label: 'Pihak Lawan' },
  Document: { stroke: '#b45309', fill: '#fffbeb', label: 'Dokumen' },
  Transaction: { stroke: '#15803d', fill: '#f0fdf4', label: 'Transaksi' },
};

export function GraphView({
  session,
  user,
  refreshKey,
  onOpenDocument,
  onNotify,
  onChanged,
}: GraphViewProps) {
  const [entities, setEntities] = useState<GraphEntity[]>([]);
  const [relationships, setRelationships] = useState<GraphRelationship[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'proposed' | 'confirmed'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listGraph(session.tenant.id);
      setEntities(res.entities);
      setRelationships(res.relationships);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat knowledge graph.');
    } finally {
      setLoading(false);
    }
  }, [session.tenant.id]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const canReview = session.permissions.includes('graph:review');

  const visibleRels = useMemo(
    () =>
      relationships.filter((r) =>
        statusFilter === 'all' ? r.status !== 'rejected' : r.status === statusFilter,
      ),
    [relationships, statusFilter],
  );

  const layout = useMemo(() => {
    const groups: Record<GraphNodeType, GraphEntity[]> = {
      Tenant: [],
      Company: [],
      Counterparty: [],
      Document: [],
      Transaction: [],
    };
    for (const e of entities) {
      groups[e.entityType]?.push(e);
    }
    const coords = new Map<string, { x: number; y: number }>();
    let maxRows = 1;
    (Object.keys(groups) as GraphNodeType[]).forEach((type) => {
      maxRows = Math.max(maxRows, groups[type].length);
    });
    const height = Math.max(460, maxRows * 108 + 110);

    (Object.keys(groups) as GraphNodeType[]).forEach((type) => {
      const list = groups[type];
      const spacing = (height - 40) / (list.length + 1);
      list.forEach((item, idx) => {
        coords.set(item.id, {
          x: COLUMN_X[type],
          y: 28 + spacing * (idx + 1),
        });
      });
    });

    return { coords, height };
  }, [entities]);

  const handleReviewEdge = async (rel: GraphRelationship, status: 'confirmed' | 'rejected') => {
    setBusy(true);
    try {
      await reviewGraphRelationship(session.tenant.id, user, session.role, rel, status);
      onNotify(
        status === 'confirmed'
          ? 'Relasi dikonfirmasi dan dicatat dengan reviewer & timestamp.'
          : 'Relasi usulan ditolak.',
      );
      await load();
      onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui relasi.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const selectedEdge = relationships.find((r) => r.id === selectedEdgeId) || null;
  const selectedNode = entities.find((e) => e.id === selectedNodeId) || null;
  const proposedList = relationships.filter((r) => r.status === 'proposed');

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-[#6b7280]">M05 · CORTEX Graph</p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111827] mt-0.5 font-[Plus_Jakarta_Sans]">
            Knowledge Graph Relasi Bisnis
          </h1>
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#e8ecf1]">
          {(
            [
              ['all', 'Semua Aktif'],
              ['proposed', `Usulan AI (${proposedList.length})`],
              ['confirmed', 'Terkonfirmasi'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === key ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4b5563]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-[#fef2f2] p-4 text-xs text-[#b91c1c]">
          {error}
        </div>
      )}

      {proposedList.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-[#fffbeb] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 text-xs text-[#b45309] font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Terdapat {proposedList.length} relasi berstatus <strong>proposed / unverified</strong> yang membutuhkan konfirmasi manusia.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('proposed');
              setSelectedEdgeId(proposedList[0].id);
            }}
            className="text-xs font-medium text-[#111827] underline whitespace-nowrap cursor-pointer"
          >
            Tinjau sekarang
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#e2e6ec] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6b7280]">
            <div className="flex flex-wrap items-center gap-4">
              {(['Tenant', 'Company', 'Counterparty', 'Document', 'Transaction'] as GraphNodeType[]).map((t) => (
                <span key={t} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-xs border"
                    style={{ borderColor: NODE_COLORS[t].stroke, backgroundColor: NODE_COLORS[t].fill }}
                  />
                  {NODE_COLORS[t].label}
                </span>
              ))}
            </div>
            <span className="font-mono">{entities.length} node · {visibleRels.length} relasi</span>
          </div>

          {loading && entities.length === 0 ? (
            <div className="h-96 animate-pulse bg-[#f3f4f6]" />
          ) : (
            <div className="overflow-x-auto bg-[#fafbfc]">
              <svg
                viewBox={`0 0 1120 ${layout.height}`}
                className="w-full min-w-[640px] lg:min-w-0 h-auto block"
                role="img"
                aria-label="Diagram relasi entitas bisnis CORTEX Graph"
              >
                <defs>
                  <marker id="arrow-confirmed" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0,1 L7,4 L0,7" fill="#64748b" />
                  </marker>
                  <marker id="arrow-proposed" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0,1 L7,4 L0,7" fill="#b45309" />
                  </marker>
                </defs>

                {(Object.keys(COLUMN_X) as GraphNodeType[]).map((type) => (
                  <text key={type} x={COLUMN_X[type]} y={22} textAnchor="middle" className="fill-slate-400 text-[10.5px] font-medium">
                    {NODE_COLORS[type].label}
                  </text>
                ))}

                {visibleRels.map((rel, relIdx) => {
                  const s = layout.coords.get(rel.sourceEntityId);
                  const t = layout.coords.get(rel.targetEntityId);
                  if (!s || !t) return null;
                  const isSelected = selectedEdgeId === rel.id;
                  const isProposed = rel.status === 'proposed';
                  const dx = t.x - s.x;
                  const isLongSkip = Math.abs(dx) > 320;
                  const startX = dx >= 0 ? s.x + 68 : s.x - 68;
                  const endX = dx >= 0 ? t.x - 68 : t.x + 68;
                  const curveDir = relIdx % 2 === 0 ? -1 : 1;
                  const ctrlX = (startX + endX) / 2;
                  const ctrlY = isLongSkip ? (s.y + t.y) / 2 + curveDir * 110 : (s.y + t.y) / 2;
                  const pathD = isLongSkip
                    ? `M ${startX} ${s.y} Q ${ctrlX} ${ctrlY} ${endX} ${t.y}`
                    : `M ${startX} ${s.y} L ${endX} ${t.y}`;
                  const labelX = isLongSkip ? ctrlX : (startX + endX) / 2;
                  const labelY = isLongSkip ? 0.25 * s.y + 0.5 * ctrlY + 0.25 * t.y : (s.y + t.y) / 2 - 1;
                  const stroke = isSelected ? '#1d3557' : isProposed ? '#b45309' : '#94a3b8';

                  return (
                    <g
                      key={rel.id}
                      onClick={() => {
                        setSelectedEdgeId(rel.id);
                        setSelectedNodeId(null);
                      }}
                      className="cursor-pointer"
                    >
                      <path d={pathD} fill="none" stroke="transparent" strokeWidth={14} />
                      <path
                        d={pathD}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={isSelected ? 2.4 : isLongSkip ? 1.2 : 1.5}
                        strokeOpacity={isLongSkip && !isSelected ? 0.65 : 1}
                        strokeDasharray={isProposed ? '5 4' : isLongSkip ? '3 3' : undefined}
                        markerEnd={`url(#${isProposed ? 'arrow-proposed' : 'arrow-confirmed'})`}
                      />
                      <rect x={labelX - 38} y={labelY - 8} width={76} height={15} rx={3} fill="#ffffff" stroke={isSelected ? '#1d3557' : '#e2e6ec'} strokeWidth={1} />
                      <text x={labelX} y={labelY + 2.5} textAnchor="middle" className="font-mono text-[8.5px]" fill={isProposed ? '#b45309' : '#334155'}>
                        {rel.relationType}
                      </text>
                    </g>
                  );
                })}

                {entities.map((ent) => {
                  const pos = layout.coords.get(ent.id);
                  if (!pos) return null;
                  const theme = NODE_COLORS[ent.entityType];
                  const isSelected = selectedNodeId === ent.id;
                  const truncated = ent.label.length > 18 ? `${ent.label.slice(0, 17)}…` : ent.label;
                  return (
                    <g
                      key={ent.id}
                      transform={`translate(${pos.x - 66}, ${pos.y - 24})`}
                      onClick={() => {
                        setSelectedNodeId(ent.id);
                        setSelectedEdgeId(null);
                      }}
                      className="cursor-pointer"
                    >
                      <rect width={132} height={48} rx={5} fill={theme.fill} stroke={isSelected ? '#1d3557' : theme.stroke} strokeWidth={isSelected ? 2.2 : 1.2} />
                      <text x={66} y={21} textAnchor="middle" className="text-[10.5px] font-semibold fill-slate-900">
                        {truncated}
                      </text>
                      <text x={66} y={36} textAnchor="middle" className="text-[9px] fill-slate-500 font-mono">
                        {ent.subtitle.length > 20 ? `${ent.subtitle.slice(0, 19)}…` : ent.subtitle}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        <aside className="xl:col-span-4 rounded-xl border border-[#e2e6ec] bg-white p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#e2e6ec] pb-3">
            <GitFork className="h-4 w-4 text-[#1d3557]" />
            <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">Inspektor Provenance</h2>
          </div>

          {selectedEdge ? (
            <div className="space-y-3 text-xs">
              <div>
                <p className="text-[#6b7280]">Jenis Relasi Standar</p>
                <p className="font-mono text-sm font-semibold text-[#111827] mt-0.5">{selectedEdge.relationType}</p>
              </div>
              <div>
                <p className="text-[#6b7280]">Sumber → Target</p>
                <p className="text-[#111827] font-medium mt-0.5">
                  {entities.find((e) => e.id === selectedEdge.sourceEntityId)?.label} →{' '}
                  {entities.find((e) => e.id === selectedEdge.targetEntityId)?.label}
                </p>
              </div>
              <div>
                <p className="text-[#6b7280]">Status Verifikasi</p>
                <p className={`font-medium mt-0.5 ${selectedEdge.status === 'confirmed' ? 'text-[#0f766e]' : selectedEdge.status === 'proposed' ? 'text-[#b45309]' : 'text-[#b91c1c]'}`}>
                  {selectedEdge.status === 'confirmed'
                    ? 'Terkonfirmasi Manusia'
                    : selectedEdge.status === 'proposed'
                      ? 'Proposed / Belum Terverifikasi'
                      : 'Ditolak'}
                </p>
              </div>
              <div>
                <p className="text-[#6b7280]">Asal / Provenance</p>
                <p className="text-[#111827] mt-0.5">{selectedEdge.provenanceSource}</p>
                <p className="font-mono text-[11px] text-[#6b7280] mt-0.5">
                  Ref: {selectedEdge.provenanceRecordId} · Confidence: {Math.round(selectedEdge.confidence * 100)}%
                </p>
              </div>
              {selectedEdge.reviewerName && (
                <div>
                  <p className="text-[#6b7280]">Diverifikasi oleh</p>
                  <p className="text-[#111827] mt-0.5">
                    {selectedEdge.reviewerName} · {formatUtcTimestamp(selectedEdge.reviewedAt)}
                  </p>
                </div>
              )}

              {canReview && selectedEdge.status === 'proposed' && (
                <div className="pt-3 border-t border-[#e2e6ec] flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReviewEdge(selectedEdge, 'confirmed')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#1d3557] rounded-lg hover:bg-[#162842] disabled:opacity-50 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Konfirmasi
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReviewEdge(selectedEdge, 'rejected')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#b91c1c] border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    Tolak
                  </button>
                </div>
              )}
            </div>
          ) : selectedNode ? (
            <div className="space-y-3 text-xs">
              <div>
                <p className="text-[#6b7280]">Tipe Node</p>
                <p className="font-mono font-semibold text-[#111827] mt-0.5">{selectedNode.entityType}</p>
              </div>
              <div>
                <p className="text-[#6b7280]">Nama / Label</p>
                <p className="text-sm font-medium text-[#111827] mt-0.5">{selectedNode.label}</p>
                <p className="text-[#4b5563] mt-0.5">{selectedNode.subtitle}</p>
              </div>
              {selectedNode.entityType === 'Document' && (
                <button
                  type="button"
                  onClick={() => onOpenDocument(selectedNode.refId)}
                  className="text-xs font-medium text-[#1d3557] hover:underline cursor-pointer"
                >
                  Buka dokumen sumber →
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3 text-xs text-[#4b5563]">
              <p>Pilih node atau garis relasi pada diagram untuk memeriksa provenance dan status verifikasi.</p>
              <div className="pt-2 border-t border-[#e2e6ec] space-y-2">
                <p className="font-medium text-[#111827]">Daftar Relasi ({visibleRels.length})</p>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#e2e6ec]">
                  {visibleRels.map((r) => {
                    const srcLabel = entities.find((e) => e.id === r.sourceEntityId)?.label ?? r.sourceEntityId;
                    const tgtLabel = entities.find((e) => e.id === r.targetEntityId)?.label ?? r.targetEntityId;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedEdgeId(r.id)}
                        className="w-full py-2 text-left hover:bg-[#f9fafb] flex items-start justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <span className="block font-mono text-[11px] font-medium text-[#111827]">{r.relationType}</span>
                          <span className="block text-[10.5px] text-[#6b7280] truncate">{srcLabel} → {tgtLabel}</span>
                        </div>
                        <span className={`text-[11px] shrink-0 ${r.status === 'proposed' ? 'text-[#b45309] font-medium' : 'text-[#6b7280]'}`}>
                          {r.status}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
