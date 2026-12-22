import { useEffect, useState } from 'react';
import { Lock, Check, Minus } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { fetchBaselineSpec } from '../lib/api.ts';
import { listTenantModules, toggleTenantModule } from '../lib/firestoreRepo.ts';
import type {
  ADRRecord,
  ModuleCode,
  ModuleDefinition,
  OpenDecision,
  Permission,
  SessionInfo,
  UserRole,
} from '../shared/types.ts';
import { MODULE_CATALOG, ROLE_LABELS, ROLE_PERMISSIONS } from '../shared/domain.ts';

interface SettingsViewProps {
  session: SessionInfo;
  user: FirebaseUser;
  onModulesUpdated: (enabled: ModuleCode[]) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

const ALL_PERMS: Array<{ key: Permission; label: string }> = [
  { key: 'documents:read', label: 'Baca dokumen' },
  { key: 'documents:write', label: 'Unggah dokumen & folder' },
  { key: 'documents:process', label: 'Jalankan / retry job AI' },
  { key: 'extractions:review', label: 'Koreksi & setujui ekstraksi' },
  { key: 'transactions:read', label: 'Baca transaksi' },
  { key: 'transactions:write', label: 'Buat & tautkan transaksi' },
  { key: 'graph:read', label: 'Lihat knowledge graph' },
  { key: 'graph:review', label: 'Konfirmasi relasi graph' },
  { key: 'assistant:query', label: 'Kueri AI Assistant' },
  { key: 'audit:read', label: 'Baca audit log' },
  { key: 'data:export', label: 'Ekspor CSV / JSON' },
  { key: 'settings:manage', label: 'Kelola entitlement modul' },
];

export function SettingsView({
  session,
  user,
  onModulesUpdated,
  onNotify,
}: SettingsViewProps) {
  const [enabledMap, setEnabledMap] = useState<Map<ModuleCode, boolean>>(new Map());
  const [modulesCatalog, setModulesCatalog] = useState<ModuleDefinition[]>(MODULE_CATALOG);
  const [rbac, setRbac] = useState<Record<UserRole, Permission[]>>(ROLE_PERMISSIONS);
  const [adrs, setAdrs] = useState<ADRRecord[]>([]);
  const [openDecisions, setOpenDecisions] = useState<OpenDecision[]>([]);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      listTenantModules(session.tenant.id),
      fetchBaselineSpec().catch(() => null),
    ])
      .then(([mods, spec]) => {
        const nextMap = new Map<ModuleCode, boolean>();
        for (const m of mods) {
          nextMap.set(m.moduleCode, m.enabled);
        }
        setEnabledMap(nextMap);
        if (spec) {
          setModulesCatalog(spec.modules);
          setRbac(spec.rbac);
          setAdrs(spec.adrs);
          setOpenDecisions(spec.openDecisions);
        }
      })
      .catch((err) => {
        onNotify(err instanceof Error ? err.message : 'Gagal memuat pengaturan.', 'err');
      });
  }, [session.tenant.id, onNotify]);

  const canManage = session.permissions.includes('settings:manage');

  const handleToggle = async (code: ModuleCode, enabled: boolean) => {
    setBusyCode(code);
    try {
      await toggleTenantModule(session.tenant.id, user, session.role, code, enabled);
      const nextMap = new Map(enabledMap);
      nextMap.set(code, enabled);
      setEnabledMap(nextMap);
      const nextList: ModuleCode[] = [];
      for (const [k, v] of nextMap.entries()) {
        if (v) nextList.push(k);
      }
      onModulesUpdated(nextList);
      onNotify(`Entitlement modul ${code} berhasil ${enabled ? 'diaktifkan' : 'dinonaktifkan'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui modul.', 'err');
    } finally {
      setBusyCode(null);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <p className="text-xs text-[#6b7280]">Platform Core · Baseline Spesifikasi v0.1</p>
        <h1 className="text-2xl font-semibold tracking-tight text-[#111827] mt-0.5 font-[Plus_Jakarta_Sans]">
          Pengaturan, Hak Akses &amp; Keputusan Arsitektur
        </h1>
      </div>

      {/* Module Entitlements */}
      <section className="rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e2e6ec]">
          <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
            Entitlement Modul — {session.tenant.name}
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            Hanya modul MVP 1.0 yang dapat diaktifkan. Modul roadmap tetap terkunci sebagai referensi tahapan.
          </p>
        </div>
        <div className="divide-y divide-[#e2e6ec]">
          {modulesCatalog.map((m) => {
            const isEnabled = m.inMvp && (enabledMap.get(m.code) ?? m.defaultEnabled);
            return (
              <div key={m.code} className="px-5 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="font-mono text-xs font-semibold text-[#1d3557]">{m.code}</span>
                    <span className="text-sm font-medium text-[#111827]">{m.name}</span>
                    <span className="text-xs text-[#6b7280]">· {m.roadmapPhase}</span>
                  </div>
                  <p className="text-xs text-[#4b5563] mt-0.5">{m.description}</p>
                </div>
                <div className="shrink-0">
                  {!m.inMvp ? (
                    <span className="inline-flex items-center gap-1 text-xs text-[#6b7280] whitespace-nowrap">
                      <Lock className="h-3.5 w-3.5" />
                      Di luar MVP
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!canManage || busyCode === m.code}
                      onClick={() => void handleToggle(m.code, !isEnabled)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer ${
                        isEnabled
                          ? 'border-[#1d3557] bg-[#eff6ff] text-[#1d3557]'
                          : 'border-[#d1d5db] bg-white text-[#4b5563]'
                      }`}
                    >
                      {isEnabled ? 'Aktif' : 'Nonaktif'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* RBAC Matrix */}
      <section className="rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e2e6ec]">
          <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
            Matriks Role &amp; Permission (RBAC)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#e2e6ec] bg-[#f9fafb] text-[#6b7280]">
                <th className="px-5 py-2.5 font-medium">Izin Operasi</th>
                {(['admin', 'accountant', 'viewer'] as UserRole[]).map((role) => (
                  <th key={role} className="px-4 py-2.5 font-medium text-center">
                    {ROLE_LABELS[role]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2e6ec]">
              {ALL_PERMS.map((p) => (
                <tr key={p.key}>
                  <td className="px-5 py-2.5">
                    <span className="text-[#111827]">{p.label}</span>
                    <span className="ml-2 font-mono text-[11px] text-[#6b7280]">{p.key}</span>
                  </td>
                  {(['admin', 'accountant', 'viewer'] as UserRole[]).map((role) => {
                    const ok = rbac[role].includes(p.key);
                    return (
                      <td key={role} className="px-4 py-2.5 text-center">
                        {ok ? (
                          <Check className="h-4 w-4 text-[#0f766e] mx-auto" aria-label="Diizinkan" />
                        ) : (
                          <Minus className="h-4 w-4 text-slate-300 mx-auto" aria-label="Ditolak" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ADRs & Open Decisions */}
      {(adrs.length > 0 || openDecisions.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#e2e6ec]">
              <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
                Status ADR Baseline v0.1
              </h2>
            </div>
            <div className="divide-y divide-[#e2e6ec]">
              {adrs.map((a) => (
                <div key={a.id} className="px-5 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#111827]">
                      {a.id} · {a.title}
                    </span>
                    <span className={`font-medium shrink-0 ${a.status === 'TBD' ? 'text-[#b45309]' : 'text-[#6b7280]'}`}>
                      {a.status}
                    </span>
                  </div>
                  <p className="text-[#4b5563] mt-0.5">{a.summary}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-[#e2e6ec]">
              <h2 className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
                Keputusan Terbuka (TBD)
              </h2>
            </div>
            <div className="divide-y divide-[#e2e6ec]">
              {openDecisions.map((od) => (
                <div key={od.id} className="px-5 py-3 text-xs flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-[#111827]">{od.topic}</p>
                    <p className="text-[#6b7280] mt-0.5">Owner: {od.owner}</p>
                  </div>
                  <span className="font-mono text-[#b45309] shrink-0">{od.status}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
