import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  ClipboardList,
  Database,
  FileText,
  GitFork,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, signOutUser, testConnection } from './lib/firebase.ts';
import {
  createTenantWorkspace,
  ensureDefaultTenantForUser,
  listFolders,
  listUserTenants,
  loadWorkspaceContext,
  setDefaultTenantForUser,
  syncUserProfile,
} from './lib/firestoreRepo.ts';
import type { FolderRecord, ModuleCode, SessionInfo, Tenant } from './shared/types.ts';
import { ROLE_LABELS, ROLE_PERMISSIONS } from './shared/domain.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LoginView } from './components/LoginView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { DocumentsView } from './components/DocumentsView.tsx';
import { DocumentReviewView } from './components/DocumentReviewView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { GraphView } from './components/GraphView.tsx';
import { AssistantView } from './components/AssistantView.tsx';
import { AuditView } from './components/AuditView.tsx';
import { DatabaseArchView } from './components/DatabaseArchView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { UploadModal } from './components/UploadModal.tsx';
import { WorkspaceModal } from './components/WorkspaceModal.tsx';

type ViewKey =
  | 'dashboard'
  | 'documents'
  | 'document_detail'
  | 'transactions'
  | 'graph'
  | 'assistant'
  | 'database'
  | 'audit'
  | 'settings';

interface NavItem {
  key: ViewKey;
  label: string;
  icon: typeof LayoutDashboard;
  moduleCode?: ModuleCode;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Ringkasan', icon: LayoutDashboard },
  { key: 'documents', label: 'Dokumen & Folder', icon: FileText, moduleCode: 'M01' },
  { key: 'transactions', label: 'Transaksi', icon: ArrowLeftRight, moduleCode: 'M02' },
  { key: 'graph', label: 'Graph Relasi', icon: GitFork, moduleCode: 'M05' },
  { key: 'assistant', label: 'AI Assistant', icon: MessageSquareText, moduleCode: 'M10' },
  { key: 'database', label: 'Arsitektur DB', icon: Database },
  { key: 'audit', label: 'Audit Log', icon: ClipboardList },
  { key: 'settings', label: 'Pengaturan', icon: Settings },
];

const VIEW_TITLES: Record<ViewKey, string> = {
  dashboard: 'Ringkasan',
  documents: 'Dokumen & Folder',
  document_detail: 'Verifikasi Dokumen',
  transactions: 'Transaksi',
  graph: 'Graph Relasi',
  assistant: 'AI Assistant',
  database: 'Arsitektur Database & Cloud',
  audit: 'Audit Log',
  settings: 'Pengaturan',
};

function CortexShell() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [bootError, setBootError] = useState<string | null>(null);
  const [view, setView] = useState<ViewKey>('dashboard');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [uploadFolderId, setUploadFolderId] = useState<string>('root');
  const [refreshKey, setRefreshKey] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);

  const notify = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4000);
  }, []);

  const hydrateTenant = useCallback(
    async (user: FirebaseUser, tenantId: string, tenantList?: Tenant[]) => {
      const ctx = await loadWorkspaceContext(tenantId, user.uid);
      const nextSession: SessionInfo = {
        token: '',
        user: {
          id: user.uid,
          name: user.displayName || user.email?.split('@')[0] || 'Pengguna CORTEX',
          email: user.email || '',
          title: ROLE_LABELS[ctx.role],
          photoURL: user.photoURL || undefined,
        },
        tenant: ctx.tenant,
        role: ctx.role,
        permissions: ROLE_PERMISSIONS[ctx.role],
        enabledModules: ctx.enabledModules,
      };
      setSession(nextSession);
      if (tenantList) setTenants(tenantList);
      const fRows = await listFolders(tenantId).catch(() => [] as FolderRecord[]);
      setFolders(fRows);
    },
    [],
  );

  useEffect(() => {
    void testConnection().then((status) => {
      if (status.offline) {
        setBootError('Koneksi ke database Firestore sedang offline. Periksa jaringan Anda.');
      }
    });

    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setBootError(null);
      if (!user) {
        setSession(null);
        setTenants([]);
        setFolders([]);
        setAuthReady(true);
        return;
      }

      setAuthReady(false);
      syncUserProfile(user)
        .then(async (profile) => {
          const { tenants: userTenants, activeTenant } = await ensureDefaultTenantForUser(
            user,
            profile,
          );
          await hydrateTenant(user, activeTenant.id, userTenants);
        })
        .catch((err: unknown) => {
          setBootError(
            err instanceof Error ? err.message : 'Gagal menyiapkan workspace Firestore Anda.',
          );
        })
        .finally(() => {
          setAuthReady(true);
        });
    });

    return () => unsub();
  }, [hydrateTenant]);

  const reloadCurrentTenant = useCallback(async () => {
    if (!firebaseUser || !session) return;
    const list = await listUserTenants(firebaseUser.uid).catch(() => tenants);
    await hydrateTenant(firebaseUser, session.tenant.id, list);
    setRefreshKey((k) => k + 1);
  }, [firebaseUser, session, tenants, hydrateTenant]);

  const handleSwitchWorkspace = async (tenantId: string) => {
    if (!firebaseUser) return;
    setSwitching(true);
    try {
      await setDefaultTenantForUser(firebaseUser.uid, tenantId);
      await hydrateTenant(firebaseUser, tenantId);
      setSelectedDocId(null);
      setView('dashboard');
      setWorkspaceOpen(false);
      setRefreshKey((k) => k + 1);
      notify('Workspace organisasi berhasil diganti.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal beralih workspace.', 'err');
    } finally {
      setSwitching(false);
    }
  };

  const handleCreateTenant = async (input: {
    name: string;
    code: string;
    segment: string;
    city: string;
  }) => {
    if (!firebaseUser) return;
    setSwitching(true);
    try {
      const created = await createTenantWorkspace(firebaseUser, input);
      const list = await listUserTenants(firebaseUser.uid);
      await hydrateTenant(firebaseUser, created.id, list);
      setSelectedDocId(null);
      setView('dashboard');
      setWorkspaceOpen(false);
      setRefreshKey((k) => k + 1);
      notify(`Workspace "${created.name}" berhasil dibuat.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat workspace.', 'err');
    } finally {
      setSwitching(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      setView('dashboard');
      setSelectedDocId(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal keluar akun.', 'err');
    }
  };

  const handleOpenDocument = (id: string) => {
    setSelectedDocId(id);
    setView('document_detail');
    setMobileMenuOpen(false);
  };

  const handleNavigate = (next: string) => {
    setView(next as ViewKey);
    if (next !== 'document_detail') setSelectedDocId(null);
    setMobileMenuOpen(false);
  };

  const handleOpenUpload = (folderId = 'root') => {
    setUploadFolderId(folderId);
    if (session) {
      listFolders(session.tenant.id)
        .then((rows) => setFolders(rows))
        .catch(() => {});
    }
    setUploadOpen(true);
  };

  const handleModulesUpdated = (enabled: ModuleCode[]) => {
    setSession((prev) => (prev ? { ...prev, enabledModules: enabled } : prev));
    const activeItem = NAV_ITEMS.find((item) => item.key === view);
    if (activeItem?.moduleCode && !enabled.includes(activeItem.moduleCode)) {
      setView('settings');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f6f8]">
        <p className="text-sm text-[#4b5563]">Menghubungkan sesi &amp; database CORTEX...</p>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginView />;
  }

  if (bootError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f6f8] p-6">
        <div className="max-w-md w-full rounded-xl border border-red-200 bg-white p-6 text-center space-y-3">
          <h1 className="text-lg font-semibold text-[#111827]">Gagal Menyiapkan Workspace</h1>
          <p className="text-xs text-[#b91c1c] break-words">{bootError}</p>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="px-4 py-2 text-xs font-medium bg-[#1d3557] text-white rounded-lg cursor-pointer"
          >
            Keluar &amp; Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f6f8]">
        <p className="text-sm text-[#4b5563]">Memuat data workspace...</p>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.moduleCode || session.enabledModules.includes(item.moduleCode),
  );
  const canWriteDocs =
    session.permissions.includes('documents:write') &&
    session.enabledModules.includes('M01');

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center border-b border-[#e2e6ec] shrink-0">
        <span className="font-[Plus_Jakarta_Sans] text-lg font-bold tracking-tight text-[#111827]">
          CORTEX
        </span>
      </div>

      <div className="px-3 py-3 border-b border-[#e2e6ec]">
        <button
          type="button"
          onClick={() => setWorkspaceOpen(true)}
          className="w-full flex items-center justify-between gap-2 rounded-lg border border-[#e2e6ec] bg-[#f8fafc] px-3 py-2 text-left hover:border-[#cbd5e1] transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#111827] truncate">{session.tenant.name}</p>
            <p className="text-[11px] text-[#6b7280] truncate">{ROLE_LABELS[session.role]}</p>
          </div>
          <Building2 className="h-4 w-4 text-[#6b7280] shrink-0" />
        </button>
      </div>

      <nav aria-label="Navigasi utama" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {visibleNav.map((item) => {
          const isActive =
            view === item.key || (view === 'document_detail' && item.key === 'documents');
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleNavigate(item.key)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#eff6ff] text-[#1d3557]'
                  : 'text-[#4b5563] hover:bg-[#f5f6f8] hover:text-[#111827]'
              }`}
            >
              <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-3.5 border-t border-[#e2e6ec] text-xs shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {session.user.photoURL ? (
            <img
              src={session.user.photoURL}
              alt={session.user.name}
              className="w-7 h-7 rounded-full border border-[#e2e6ec] shrink-0 object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-7 h-7 rounded-full bg-[#1d3557] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
              {session.user.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-medium text-[#111827] truncate">{session.user.name}</p>
            <p className="text-[11px] text-[#6b7280] truncate">{session.user.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          title="Keluar akun Google"
          aria-label="Keluar akun Google"
          className="p-1.5 rounded-lg text-[#6b7280] hover:bg-[#f3f4f6] hover:text-[#b91c1c] shrink-0 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f5f6f8] text-[#111827]">
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-white border-r border-[#e2e6ec] z-30">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-[85vw] bg-white border-r border-[#e2e6ec] flex flex-col z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup navigasi"
              className="absolute right-3 top-4 p-1.5 rounded text-[#6b7280]"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-[#e2e6ec] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-1.5 rounded-lg border border-[#e2e6ec] text-[#374151]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#6b7280] truncate">
              <span className="hidden sm:inline truncate">{session.tenant.name}</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-medium text-[#111827] truncate">{VIEW_TITLES[view]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canWriteDocs && (
              <button
                type="button"
                onClick={() => handleOpenUpload('root')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1d3557] hover:bg-[#162842] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Unggah File / Folder</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {view === 'dashboard' && (
            <DashboardView
              session={session}
              refreshKey={refreshKey}
              onOpenDocument={handleOpenDocument}
              onNavigate={handleNavigate}
              onOpenUpload={() => handleOpenUpload('root')}
            />
          )}
          {view === 'documents' && (
            <DocumentsView
              session={session}
              user={firebaseUser}
              refreshKey={refreshKey}
              onOpenDocument={handleOpenDocument}
              onOpenUpload={(fid) => handleOpenUpload(fid)}
              onNotify={notify}
              onChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {view === 'document_detail' && selectedDocId && (
            <DocumentReviewView
              documentId={selectedDocId}
              session={session}
              user={firebaseUser}
              onBack={() => handleNavigate('documents')}
              onNotify={notify}
              onChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {view === 'transactions' && (
            <TransactionsView
              session={session}
              user={firebaseUser}
              refreshKey={refreshKey}
              onOpenDocument={handleOpenDocument}
              onNotify={notify}
              onChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {view === 'graph' && (
            <GraphView
              session={session}
              user={firebaseUser}
              refreshKey={refreshKey}
              onOpenDocument={handleOpenDocument}
              onNotify={notify}
              onChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {view === 'assistant' && (
            <AssistantView
              session={session}
              user={firebaseUser}
              onOpenDocument={handleOpenDocument}
              onNavigate={handleNavigate}
            />
          )}
          {view === 'database' && (
            <DatabaseArchView
              tenant={session.tenant}
              user={firebaseUser}
              role={session.role}
              onDataSeeded={() => void reloadCurrentTenant()}
              onToast={notify}
            />
          )}
          {view === 'audit' && <AuditView session={session} refreshKey={refreshKey} />}
          {view === 'settings' && (
            <SettingsView
              session={session}
              user={firebaseUser}
              onModulesUpdated={handleModulesUpdated}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-md max-w-sm flex items-center gap-3 ${
            toast.tone === 'err'
              ? 'bg-[#fef2f2] border-red-200 text-[#b91c1c]'
              : 'bg-white border-[#cbd5e1] text-[#111827]'
          }`}
        >
          <span>{toast.msg}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="text-[#6b7280] hover:text-[#111827] shrink-0 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <UploadModal
        open={uploadOpen}
        tenantId={session.tenant.id}
        user={firebaseUser}
        role={session.role}
        folders={folders}
        activeFolderId={uploadFolderId}
        onClose={() => setUploadOpen(false)}
        onUploaded={(lastDocId, summary) => {
          setUploadOpen(false);
          setRefreshKey((k) => k + 1);
          notify(summary);
          if (lastDocId) {
            handleOpenDocument(lastDocId);
          } else {
            handleNavigate('documents');
          }
        }}
      />

      <WorkspaceModal
        open={workspaceOpen}
        tenants={tenants}
        activeTenantId={session.tenant.id}
        activeRole={session.role}
        onSelect={(id) => void handleSwitchWorkspace(id)}
        onCreateTenant={handleCreateTenant}
        onClose={() => setWorkspaceOpen(false)}
        busy={switching}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CortexShell />
    </ErrorBoundary>
  );
}
