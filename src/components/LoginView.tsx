import { useState } from 'react';
import {
  AlertCircle,
  Database,
  FolderUp,
  Layers,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';

interface LoginViewProps {
  onError?: (msg: string) => void;
}

export function LoginView({ onError }: LoginViewProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      let msg = 'Gagal masuk dengan akun Google. Silakan coba kembali.';
      if (code === 'auth/popup-blocked') {
        msg = 'Jendela login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba kembali.';
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        msg = 'Proses login dibatalkan sebelum selesai.';
      } else if (code === 'auth/unauthorized-domain') {
        msg = 'Domain ini belum diotorisasi pada Firebase Authentication.';
      } else if (err instanceof Error && err.message) {
        msg = err.message;
      }
      setError(msg);
      onError?.(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f5f6f8] flex flex-col lg:flex-row">
      {/* Left column: Architectural overview */}
      <div className="hidden lg:flex lg:w-[54%] bg-[#1d3557] text-white p-12 flex-col justify-between relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.07] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center">
            <Layers className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-base font-semibold tracking-tight font-[Plus_Jakarta_Sans]">
              CORTEX
            </div>
            <div className="text-[11px] text-white/70 tracking-wide">
              Intelligence Core · MVP 1.0
            </div>
          </div>
        </div>

        <div className="relative z-10 max-w-lg">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight font-[Plus_Jakarta_Sans]">
            Workspace cerdas untuk dokumen, transaksi, dan relasi bisnis terisolasi.
          </h1>
          <p className="mt-4 text-sm text-white/80 leading-relaxed">
            Seluruh metadata organisasi dipisahkan per tenant di Firestore Enterprise dengan aturan akses RBAC terverifikasi, sementara folder dan file dokumen disimpan aman pada Cloud Server File Vault.
          </p>

          <div className="mt-10 grid grid-cols-1 gap-4 border-t border-white/15 pt-8">
            <div className="flex items-start gap-3">
              <Database className="w-4 h-4 text-[#93c5fd] mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium text-white">Arsitektur Database Multi-Tenant</div>
                <div className="text-xs text-white/70 mt-0.5">
                  Hirarki terisolasi /tenants/&#123;tenantId&#125; dengan audit log append-only &amp; nilai ekstraksi asli immutable.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FolderUp className="w-4 h-4 text-[#93c5fd] mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium text-white">Unggah Folder ke Cloud Server</div>
                <div className="text-xs text-white/70 mt-0.5">
                  Pertahankan struktur subfolder secara otomatis. File biner dipisahkan dari dokumen database.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#93c5fd] mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium text-white">Autentikasi Google Terverifikasi</div>
                <div className="text-xs text-white/70 mt-0.5">
                  Akses API server dan Cloud Server Vault diverifikasi menggunakan Firebase ID Token (email_verified).
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-white/60 flex items-center justify-between border-t border-white/15 pt-5">
          <span>Baseline Spesifikasi v0.1</span>
          <span>M01 Docs · M02 Flow · M05 Graph · M10 AI</span>
        </div>
      </div>

      {/* Right column: Google Sign-In card */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-[#e2e6ec] rounded-xl p-8">
          <div className="lg:hidden flex items-center gap-2.5 mb-6">
            <div className="w-8 h-8 rounded-lg bg-[#1d3557] flex items-center justify-center text-white">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
                CORTEX Intelligence Core
              </div>
              <div className="text-[11px] text-[#6b7280]">MVP 1.0 · Cloud Vault</div>
            </div>
          </div>

          <h2 className="text-xl font-semibold text-[#111827] tracking-tight font-[Plus_Jakarta_Sans]">
            Masuk ke Workspace
          </h2>
          <p className="mt-1.5 text-sm text-[#4b5563]">
            Gunakan akun Google Anda untuk mengakses atau membuat workspace organisasi baru.
          </p>

          {error && (
            <div className="mt-5 p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] flex items-start gap-2.5 text-xs text-[#b91c1c]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="mt-6 w-full inline-flex items-center justify-center gap-3 px-4 py-3 rounded-lg border border-[#d1d5db] bg-white hover:bg-[#f9fafb] text-sm font-medium text-[#111827] transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span className="whitespace-nowrap">
              {loading ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}
            </span>
          </button>

          <div className="mt-6 pt-5 border-t border-[#e2e6ec] flex items-start gap-2.5 text-xs text-[#6b7280]">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#1d3557]" />
            <span>
              Sesi dikelola langsung oleh Firebase Authentication. Kata sandi akun Google Anda tidak pernah disimpan atau diteruskan ke server aplikasi.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
