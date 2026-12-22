import { useState, type FormEvent } from 'react';
import { X, Check, Shield, Plus } from 'lucide-react';
import type { Tenant, UserRole } from '../shared/types.ts';
import { ROLE_LABELS } from '../shared/domain.ts';

interface WorkspaceModalProps {
  open: boolean;
  tenants: Tenant[];
  activeTenantId: string;
  activeRole: UserRole;
  onSelect: (tenantId: string) => void;
  onCreateTenant: (input: { name: string; code: string; segment: string; city: string }) => Promise<void>;
  onClose: () => void;
  busy: boolean;
}

export function WorkspaceModal({
  open,
  tenants,
  activeTenantId,
  activeRole,
  onSelect,
  onCreateTenant,
  onClose,
  busy,
}: WorkspaceModalProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [segment, setSegment] = useState('');
  const [city, setCity] = useState('Jakarta');

  if (!open) return null;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateTenant({
      name: name.trim(),
      code: code.trim() || name.trim().slice(0, 6).toUpperCase(),
      segment: segment.trim() || 'Enterprise & Akuntansi',
      city: city.trim() || 'Jakarta',
    });
    setName('');
    setCode('');
    setSegment('');
    setCreating(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-dialog-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-[#e2e6ec] bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#e2e6ec] px-6 py-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#1d3557]" />
            <h2 id="workspace-dialog-title" className="text-base font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
              Workspace Organisasi (Tenant)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog workspace"
            className="rounded p-1 text-[#6b7280] hover:bg-[#f3f4f6] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs text-[#4b5563]">
            Setiap workspace merupakan batas isolasi database Firestore tersendiri (<span className="font-mono">/tenants/&#123;tenantId&#125;</span>) dan direktori Cloud Server Vault yang terpisah.
          </p>

          <div className="divide-y divide-[#e2e6ec] rounded-lg border border-[#e2e6ec]">
            {tenants.map((t) => {
              const isCurrent = t.id === activeTenantId;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={busy}
                  onClick={() => onSelect(t.id)}
                  className={`w-full flex items-center justify-between gap-4 px-4 py-3 text-left transition-colors cursor-pointer ${
                    isCurrent ? 'bg-[#eef2f7]' : 'hover:bg-[#f9fafb]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#111827] truncate">{t.name}</span>
                      <span className="font-mono text-xs text-[#6b7280]">{t.code}</span>
                    </div>
                    <p className="text-xs text-[#6b7280] mt-0.5 truncate">
                      {t.segment} · {t.city} · {isCurrent ? ROLE_LABELS[activeRole] : 'Admin'}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {isCurrent ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1d3557]">
                        <Check className="h-3.5 w-3.5" />
                        Aktif
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-[#6b7280]">Pilih</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {!creating ? (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1d3557] hover:underline cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Buat Workspace Organisasi Baru
            </button>
          ) : (
            <form onSubmit={handleCreate} className="rounded-lg border border-[#e2e6ec] bg-[#f8fafc] p-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium text-[#374151] mb-1">Nama Organisasi</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="PT Cahaya Mandiri"
                    className="w-full rounded-lg border border-[#d1d5db] bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#374151] mb-1">Kode</label>
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="CMN-01"
                    className="w-full rounded-lg border border-[#d1d5db] bg-white px-3 py-2 font-mono uppercase"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#374151] mb-1">Segmen Industri</label>
                  <input
                    value={segment}
                    onChange={(e) => setSegment(e.target.value)}
                    placeholder="Distribusi & Logistik"
                    className="w-full rounded-lg border border-[#d1d5db] bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#374151] mb-1">Kota</label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Jakarta"
                    className="w-full rounded-lg border border-[#d1d5db] bg-white px-3 py-2"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="px-3 py-1.5 border border-[#d1d5db] rounded-lg bg-white cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3.5 py-1.5 bg-[#1d3557] text-white rounded-lg hover:bg-[#162842] disabled:opacity-50 cursor-pointer"
                >
                  Simpan Workspace
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
