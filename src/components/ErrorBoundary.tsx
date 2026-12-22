import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  isQuota: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
    isQuota: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'Terjadi kesalahan aplikasi yang tidak terduga.';
    let isQuota = false;

    try {
      const parsed = JSON.parse(message) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        message = `Operasi database "${parsed.operationType || 'akses'}" pada "${parsed.path || '-'}" gagal: ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }

    if (/quota|resource-exhausted|exceeded/i.test(message)) {
      isQuota = true;
    }

    return { hasError: true, message, isQuota };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Uncaught app error:', error, errorInfo);
  }

  private handleReload = (): void => {
    this.setState({ hasError: false, message: '', isQuota: false });
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f5f6f8] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-[#e2e6ec] rounded-xl p-6">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#fef2f2] border border-[#fecaca] flex items-center justify-center text-[#b91c1c] shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
                  Terjadi Kendala Sistem
                </h1>
                <p className="mt-1 text-sm text-[#4b5563] break-words">
                  {this.state.isQuota
                    ? 'Kuota harian layanan database telah tercapai. Silakan coba kembali nanti atau periksa batas kuota proyek Firebase Anda.'
                    : this.state.message}
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#1d3557] text-white rounded-lg hover:bg-[#162842] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Muat Ulang Aplikasi
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
