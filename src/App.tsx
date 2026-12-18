import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  CloudCheck,
  CloudOff,
  FileText,
  LogOut,
  MailCheck,
  Plus,
  RefreshCw,
  Shield,
  Sprout,
  User as UserIcon,
} from 'lucide-react';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePushNotifications } from './hooks/usePushNotifications';
import {
  db,
  emailSignIn,
  emailSignUp,
  handleFirestoreError,
  initAuth,
  logout,
  mapAuthError,
  OperationType,
  reloadCurrentUser,
  resendVerificationEmail,
  sendPasswordReset,
} from './lib/firebase';
import { clearWorkspaceDatabase, ensureUserAccount } from './lib/firestoreService';
import {
  FarmOperation,
  FieldEntry,
  FieldReminder,
  FieldSector,
  InventoryItem,
  UserAccount,
} from './types/caderno';
import { AccountModal } from './components/AccountModal';
import { AdminPanelView } from './components/AdminPanelView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DashboardView } from './components/DashboardView';
import { EntryDetailModal } from './components/EntryDetailModal';
import { InventoryView } from './components/InventoryView';
import { NotebookView } from './components/NotebookView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuickEntrySheet, RegistryKind } from './components/QuickEntrySheet';
import { RemindersView } from './components/RemindersView';
import { ReportsView } from './components/ReportsView';
import { SectorModal } from './components/SectorModal';
import { SignedOutLanding } from './components/SignedOutLanding';
import { SpreadsheetImportModal } from './components/SpreadsheetImportModal';

type NavTab = 'caderno' | 'estoque' | 'dashboard' | 'relatorios' | 'lembretes' | 'admin';

export default function App() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [accountLoadError, setAccountLoadError] = useState<string | null>(null);
  const [retryingAccount, setRetryingAccount] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const pendingFarmNameRef = useRef<string | undefined>(undefined);

  const [activeTab, setActiveTab] = useState<NavTab>('caderno');
  const [entries, setEntries] = useState<FieldEntry[]>([]);
  const [operations, setOperations] = useState<FarmOperation[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [sectors, setSectors] = useState<FieldSector[]>([]);
  const [reminders, setReminders] = useState<FieldReminder[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [hasPendingSync, setHasPendingSync] = useState(false);

  const [quickEntryOpen, setQuickEntryOpen] = useState(false);
  const [registryInitialKind, setRegistryInitialKind] = useState<RegistryKind>('plantio');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [sectorModalOpen, setSectorModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FieldEntry | null>(null);
  const [editingOperation, setEditingOperation] = useState<FarmOperation | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<FieldEntry | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearingDb, setClearingDb] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('agrocaderno_theme') === 'dark';
  });

  const isOnline = useOnlineStatus();
  const { permission, requestPermission, showPushNotification } = usePushNotifications(reminders);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('agrocaderno_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('agrocaderno_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    const unsubscribe = initAuth(
      async (signedInUser) => {
        setUser(signedInUser);
        setAccountLoadError(null);
        if (!signedInUser.emailVerified) {
          setAccount(null);
          setIsCheckingAuth(false);
          return;
        }
        try {
          const acc = await ensureUserAccount(signedInUser, pendingFarmNameRef.current);
          pendingFarmNameRef.current = undefined;
          setAccount(acc);
        } catch (err) {
          console.error('Failed to load user account:', err);
          setAccountLoadError('Sem permissão ou falha ao carregar sua conta no Firestore. Tente novamente.');
        } finally {
          setIsCheckingAuth(false);
        }
      },
      () => {
        setUser(null);
        setAccount(null);
        setEntries([]);
        setOperations([]);
        setInventory([]);
        setSectors([]);
        setReminders([]);
        setVerifyNotice(null);
        setAccountLoadError(null);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const verifiedUid = user && user.emailVerified && account ? account.uid : null;

  useEffect(() => {
    if (!verifiedUid) return;
    const userDocRef = doc(db, 'users', verifiedUid);
    const unsub = onSnapshot(
      userDocRef,
      (snap) => {
        if (snap.exists()) {
          setAccount(snap.data() as UserAccount);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${verifiedUid}`);
      }
    );
    return unsub;
  }, [verifiedUid]);

  useEffect(() => {
    if (!verifiedUid) return;
    setLoadingData(true);

    const entriesPath = `workspaces/${verifiedUid}/entries`;
    const entriesQuery = query(
      collection(db, 'workspaces', verifiedUid, 'entries'),
      where('userId', '==', verifiedUid),
      limit(2000)
    );

    const unsubEntries = onSnapshot(
      entriesQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        const list: FieldEntry[] = snapshot.docs.map((d) => {
          const data = d.data() as FieldEntry;
          return {
            ...data,
            id: d.id,
            hasPendingWrites: d.metadata.hasPendingWrites,
          };
        });
        list.sort((a, b) => (b.dataPlantio || '').localeCompare(a.dataPlantio || ''));
        setEntries(list);
        setHasPendingSync(snapshot.metadata.hasPendingWrites);
        setLoadingData(false);
      },
      (err) => {
        setLoadingData(false);
        handleFirestoreError(err, OperationType.LIST, entriesPath);
      }
    );

    const remindersPath = `workspaces/${verifiedUid}/reminders`;
    const remindersQuery = query(
      collection(db, 'workspaces', verifiedUid, 'reminders'),
      where('userId', '==', verifiedUid),
      limit(200)
    );

    const unsubReminders = onSnapshot(
      remindersQuery,
      (snapshot) => {
        const list: FieldReminder[] = snapshot.docs.map((d) => ({
          ...(d.data() as FieldReminder),
          id: d.id,
        }));
        list.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
        setReminders(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, remindersPath);
      }
    );

    const sectorsPath = `workspaces/${verifiedUid}/sectors`;
    const sectorsQuery = query(
      collection(db, 'workspaces', verifiedUid, 'sectors'),
      where('userId', '==', verifiedUid),
      limit(100)
    );
    const unsubSectors = onSnapshot(
      sectorsQuery,
      (snapshot) => {
        const list: FieldSector[] = snapshot.docs.map((d) => ({
          ...(d.data() as FieldSector),
          id: d.id,
        }));
        list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        setSectors(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, sectorsPath);
      }
    );

    const inventoryPath = `workspaces/${verifiedUid}/inventory`;
    const inventoryQuery = query(
      collection(db, 'workspaces', verifiedUid, 'inventory'),
      where('userId', '==', verifiedUid),
      limit(300)
    );
    const unsubInventory = onSnapshot(
      inventoryQuery,
      (snapshot) => {
        const list: InventoryItem[] = snapshot.docs.map((d) => ({
          ...(d.data() as InventoryItem),
          id: d.id,
        }));
        list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        setInventory(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, inventoryPath);
      }
    );

    const operationsPath = `workspaces/${verifiedUid}/operations`;
    const operationsQuery = query(
      collection(db, 'workspaces', verifiedUid, 'operations'),
      where('userId', '==', verifiedUid),
      limit(3000)
    );
    const unsubOperations = onSnapshot(
      operationsQuery,
      (snapshot) => {
        const list: FarmOperation[] = snapshot.docs.map((d) => ({
          ...(d.data() as FarmOperation),
          id: d.id,
          hasPendingWrites: d.metadata.hasPendingWrites,
        }));
        list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setOperations(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, operationsPath);
      }
    );

    return () => {
      unsubEntries();
      unsubReminders();
      unsubSectors();
      unsubInventory();
      unsubOperations();
    };
  }, [verifiedUid]);

  const handleEmailSignIn = async (email: string, password: string) => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      await emailSignIn(email, password);
    } catch (err) {
      setAuthNotice(mapAuthError(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleEmailSignUp = async (payload: {
    displayName: string;
    farmName: string;
    email: string;
    password: string;
  }) => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    pendingFarmNameRef.current = payload.farmName || undefined;
    try {
      await emailSignUp(payload.email, payload.password, payload.displayName);
      setVerifyNotice('Enviamos um e-mail de confirmação. Clique no link recebido para ativar sua conta.');
    } catch (err) {
      pendingFarmNameRef.current = undefined;
      setAuthNotice(mapAuthError(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handlePasswordReset = async (email: string): Promise<boolean> => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      await sendPasswordReset(email);
      return true;
    } catch (err) {
      setAuthNotice(mapAuthError(err));
      return false;
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleCheckVerification = async () => {
    setCheckingVerify(true);
    setVerifyNotice(null);
    try {
      const refreshed = await reloadCurrentUser();
      if (refreshed && refreshed.emailVerified) {
        setUser({ ...refreshed } as User);
        const acc = await ensureUserAccount(refreshed, pendingFarmNameRef.current);
        pendingFarmNameRef.current = undefined;
        setAccount(acc);
      } else {
        setVerifyNotice('E-mail ainda não confirmado. Verifique sua caixa de entrada ou pasta de spam e clique no link enviado.');
      }
    } catch {
      setVerifyNotice('Não foi possível verificar agora. Tente novamente em alguns segundos.');
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleResendVerification = async () => {
    setResendingVerify(true);
    setVerifyNotice(null);
    try {
      await resendVerificationEmail();
      setVerifyNotice('Novo link de confirmação enviado para o seu e-mail.');
    } catch (err) {
      setVerifyNotice(mapAuthError(err));
    } finally {
      setResendingVerify(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f7f8f6] dark:bg-[#0c110e] gap-3">
        <div className="h-10 w-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center animate-pulse">
          <Sprout className="h-5 w-5" />
        </div>
        <p className="text-sm font-medium text-stone-600 dark:text-stone-400">
          Carregando AgroCaderno...
        </p>
      </div>
    );
  }

  if (user && !user.emailVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f8f6] dark:bg-[#0c110e] p-4 sm:p-6">
        <div className="max-w-md w-full rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-6 sm:p-8 text-center space-y-5 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400">
            <MailCheck className="h-6 w-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
              Confirme seu e-mail
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              Para proteger seus dados no Firebase, enviamos um link de verificação para{' '}
              <strong className="break-all">{user.email}</strong>. Clique no link recebido e toque
              no botão abaixo para entrar.
            </p>
          </div>

          {verifyNotice && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-300 text-left leading-relaxed">
              {verifyNotice}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleCheckVerification}
              disabled={checkingVerify}
              className="w-full min-h-[46px] rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${checkingVerify ? 'animate-spin' : ''}`} />
              {checkingVerify ? 'Verificando...' : 'Já confirmei — Entrar agora'}
            </button>
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={resendingVerify}
              className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-60"
            >
              {resendingVerify ? 'Reenviando...' : 'Reenviar e-mail de confirmação'}
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="w-full min-h-[42px] rounded-xl text-xs font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 inline-flex items-center justify-center gap-1.5"
            >
              <LogOut className="h-3.5 w-3.5" />
              Entrar com outro e-mail
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignedOutLanding
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onPasswordReset={handlePasswordReset}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        onClearNotice={() => setAuthNotice(null)}
      />
    );
  }

  if (!account) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f8f6] dark:bg-[#0c110e] p-4 sm:p-6">
        <div className="max-w-md w-full rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-6 sm:p-8 text-center space-y-4 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
            <Shield className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
            Erro ao acessar o banco de dados
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
            {accountLoadError ||
              'Não foi possível conectar ao seu perfil no Firestore. Verifique as regras de segurança e sua conexão.'}
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400 break-all">
            Conta: {user.email}
          </p>
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={retryingAccount}
              onClick={async () => {
                setRetryingAccount(true);
                setAccountLoadError(null);
                try {
                  const acc = await ensureUserAccount(user, pendingFarmNameRef.current);
                  pendingFarmNameRef.current = undefined;
                  setAccount(acc);
                } catch {
                  setAccountLoadError('Ainda sem permissão no Firestore. Confira se as regras foram publicadas e tente novamente.');
                } finally {
                  setRetryingAccount(false);
                }
              }}
              className="w-full min-h-[44px] rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${retryingAccount ? 'animate-spin' : ''}`} />
              {retryingAccount ? 'Reconectando...' : 'Tentar Novamente'}
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-semibold text-stone-700 dark:text-stone-200"
            >
              Sair da Conta
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isAdmin =
    account.role === 'admin' ||
    (Boolean(user.emailVerified) && user.email?.toLowerCase() === 'ronecesar91@gmail.com');

  if (account.subscriptionStatus === 'suspended' && !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f8f6] dark:bg-[#0c110e] p-6">
        <div className="max-w-md w-full rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400">
            <Shield className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold">Assinatura Suspensa</h2>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            O acesso da conta <strong>{user.email}</strong> está temporariamente suspenso.
            Entre em contato com o administrador para reativar seu plano.
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-semibold"
          >
            Sair da Conta
          </button>
        </div>
      </div>
    );
  }

  const pendingRemindersCount = reminders.filter((r) => r.status === 'pendente').length;
  const lowStockCount = inventory.filter((i) => i.minQuantity && i.quantity <= i.minQuantity).length;

  const openNewRecord = (kind: RegistryKind = 'plantio') => {
    setEditingEntry(null);
    setEditingOperation(null);
    setRegistryInitialKind(kind);
    setQuickEntryOpen(true);
  };

  const navItems: {
    id: NavTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'caderno', label: 'Caderno', shortLabel: 'Caderno', icon: BookOpen },
    {
      id: 'estoque',
      label: 'Estoque',
      shortLabel: 'Estoque',
      icon: Boxes,
      badge: lowStockCount || undefined,
    },
    { id: 'dashboard', label: 'Painel', shortLabel: 'Painel', icon: BarChart3 },
    { id: 'relatorios', label: 'Relatórios', shortLabel: 'Relatórios', icon: FileText },
    {
      id: 'lembretes',
      label: 'Lembretes',
      shortLabel: 'Alertas',
      icon: Bell,
      badge: pendingRemindersCount || undefined,
    },
  ];
  if (isAdmin) {
    navItems.push({ id: 'admin', label: 'Admin', shortLabel: 'Admin', icon: Shield });
  }

  const pageTitleMap: Record<NavTab, string> = {
    caderno: account.farmName || 'Caderno de Campo',
    estoque: 'Estoque de Insumos',
    dashboard: 'Painel da Propriedade',
    relatorios: 'Relatórios e Gestão',
    lembretes: 'Lembretes e Push',
    admin: 'Administração SaaS',
  };

  return (
    <div className="min-h-screen bg-[#f7f8f6] dark:bg-[#0c110e] text-stone-900 dark:text-stone-100 flex">
      {/* Desktop Sidebar (lg+) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] no-print">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-stone-200 dark:border-stone-800">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white shrink-0">
            <Sprout className="h-5 w-5" />
          </span>
          <span className="text-lg font-bold tracking-tight whitespace-nowrap">AgroCaderno</span>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Menu lateral">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/70'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.badge ? (
                  <span
                    className={`text-xs font-mono-num ${
                      active ? 'text-emerald-100' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-stone-200 dark:border-stone-800 space-y-3">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setAccountModalOpen(true)}
            className="w-full p-2.5 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-900 flex items-center gap-3 text-left"
          >
            <div className="h-9 w-9 rounded-lg bg-stone-100 dark:bg-stone-800 flex items-center justify-center shrink-0">
              <UserIcon className="h-4 w-4 text-stone-600 dark:text-stone-300" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold truncate">{account.displayName}</p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate uppercase">
                {account.subscriptionPlan}
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#141b17]/95 backdrop-blur-md no-print">
          <div className="h-14 lg:h-16 px-3.5 sm:px-6 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="lg:hidden flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
                <Sprout className="h-4 w-4" />
              </span>
              <h1 className="text-sm sm:text-base lg:text-lg font-bold tracking-tight truncate">
                {pageTitleMap[activeTab]}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div
                className={`flex items-center gap-1.5 text-xs font-medium px-2 py-1.5 rounded-lg ${
                  !isOnline
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                    : hasPendingSync
                    ? 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
                title={!isOnline ? 'Modo Offline ativo' : 'Sincronizado em tempo real no Firebase'}
              >
                {!isOnline ? (
                  <>
                    <CloudOff className="h-3.5 w-3.5 shrink-0" />
                    <span>Offline</span>
                  </>
                ) : (
                  <>
                    <CloudCheck className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden md:inline">
                      {hasPendingSync ? 'Sincronizando...' : 'Firebase Online'}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => openNewRecord('plantio')}
                className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-3 sm:px-4 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 active:scale-95 transition-all whitespace-nowrap"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">Registro</span>
                <span className="hidden sm:inline">Novo Registro</span>
              </button>

              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                className="lg:hidden min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200"
                aria-label="Abrir perfil e configurações"
              >
                <UserIcon className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Tablet Responsive Horizontal Tab Bar (sm to lg) */}
          <nav
            className="hidden sm:flex lg:hidden border-t border-stone-200/80 dark:border-stone-800/80 px-4 sm:px-6 overflow-x-auto no-scrollbar gap-1"
            role="tablist"
            aria-label="Navegação por abas"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative min-h-[46px] px-4 flex items-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'border-emerald-700 dark:border-emerald-400 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20'
                      : 'border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-[10px] font-mono-num font-bold text-amber-700 dark:text-amber-300">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-5 pb-24 sm:pb-8 lg:pb-10">
          {activeTab === 'caderno' && (
            <NotebookView
              userId={account.uid}
              entries={entries}
              operations={operations}
              sectors={sectors}
              hasWorkspaceData={
                entries.length > 0 ||
                operations.length > 0 ||
                inventory.length > 0 ||
                sectors.length > 0 ||
                reminders.length > 0
              }
              loading={loadingData}
              onNewRecord={openNewRecord}
              onImportSpreadsheet={() => setImportModalOpen(true)}
              onManageSectors={() => setSectorModalOpen(true)}
              onClearDatabase={() => setClearModalOpen(true)}
              onSelectEntry={(entry) => setSelectedEntry(entry)}
              onEditOperation={(op) => {
                setEditingEntry(null);
                setEditingOperation(op);
                setQuickEntryOpen(true);
              }}
              onNotify={(msg) => setToastMessage(msg)}
            />
          )}

          {activeTab === 'estoque' && (
            <InventoryView
              userId={account.uid}
              inventory={inventory}
              operations={operations}
              onNewRecord={openNewRecord}
              onNotify={(msg) => setToastMessage(msg)}
            />
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              entries={entries}
              operations={operations}
              inventory={inventory}
              sectors={sectors}
              reminders={reminders}
              onNewRecord={openNewRecord}
              onSelectEntry={(entry) => setSelectedEntry(entry)}
              onOpenReminders={() => setActiveTab('lembretes')}
              onOpenInventory={() => setActiveTab('estoque')}
              onManageSectors={() => setSectorModalOpen(true)}
            />
          )}

          {activeTab === 'relatorios' && (
            <ReportsView
              entries={entries}
              operations={operations}
              inventory={inventory}
              sectors={sectors}
              onNotify={(msg) => setToastMessage(msg)}
            />
          )}

          {activeTab === 'lembretes' && (
            <RemindersView
              userId={account.uid}
              reminders={reminders}
              permission={permission}
              onRequestPermission={requestPermission}
              onTestPush={showPushNotification}
              onNotify={(msg) => setToastMessage(msg)}
            />
          )}

          {activeTab === 'admin' && isAdmin && (
            <AdminPanelView onNotify={(msg) => setToastMessage(msg)} />
          )}
        </main>
      </div>

      {/* Mobile Responsive Bottom Tab Bar (< sm) */}
      <nav
        className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#141b17]/95 backdrop-blur-md border-t border-stone-200 dark:border-stone-800 pb-safe no-print"
        aria-label="Navegação principal"
      >
        <div
          className="flex items-stretch overflow-x-auto no-scrollbar"
          role="tablist"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(item.id)}
                className={`relative flex-1 min-w-[68px] min-h-[60px] py-2 px-1 flex flex-col items-center justify-center gap-1 transition-colors shrink-0 ${
                  active
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                {active && (
                  <span
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-b-full bg-emerald-700 dark:bg-emerald-400"
                    aria-hidden="true"
                  />
                )}
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {item.badge ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[10px] font-mono-num font-bold flex items-center justify-center">
                      {item.badge}
                    </span>
                  ) : null}
                </span>
                <span className="text-[11px] leading-none whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 right-4 z-50 max-w-sm rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 px-4 py-3 text-xs font-semibold shadow-lg">
          {toastMessage}
        </div>
      )}

      {/* Modals & Sheets */}
      <QuickEntrySheet
        open={quickEntryOpen}
        userId={account.uid}
        defaultResponsavel={account.displayName.split(' ')[0] || 'Produtor'}
        sectors={sectors}
        inventory={inventory}
        entries={entries}
        operations={operations}
        initialKind={registryInitialKind}
        editingEntry={editingEntry}
        editingOperation={editingOperation}
        onClose={() => {
          setQuickEntryOpen(false);
          setEditingEntry(null);
          setEditingOperation(null);
        }}
        onSaved={(msg) => setToastMessage(msg)}
      />

      <EntryDetailModal
        entry={selectedEntry}
        userId={account.uid}
        onClose={() => setSelectedEntry(null)}
        onEdit={(entry) => {
          setEditingOperation(null);
          setEditingEntry(entry);
          setQuickEntryOpen(true);
        }}
        onNotify={(msg) => setToastMessage(msg)}
      />

      <SectorModal
        open={sectorModalOpen}
        userId={account.uid}
        sectors={sectors}
        onClose={() => setSectorModalOpen(false)}
        onNotify={(msg) => setToastMessage(msg)}
      />

      <AccountModal
        open={accountModalOpen}
        account={account}
        email={user.email}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((prev) => !prev)}
        onClose={() => setAccountModalOpen(false)}
        onAccountUpdated={(patch) =>
          setAccount((prev) => (prev ? { ...prev, ...patch } : prev))
        }
        onClearDatabase={() => setClearModalOpen(true)}
        onSignOut={() => {
          setAccountModalOpen(false);
          void logout();
        }}
      />

      <SpreadsheetImportModal
        open={importModalOpen}
        userId={account.uid}
        existingEntries={entries}
        existingOperations={operations}
        existingSectors={sectors}
        onClose={() => setImportModalOpen(false)}
        onImported={(msg) => setToastMessage(msg)}
      />

      <ConfirmDialog
        open={clearModalOpen}
        title="Limpar toda a base de dados?"
        description="Esta ação apaga permanentemente todos os plantios, compras, tratos, aplicações, colheitas, estoque, setores e lembretes desta conta no Firebase para você começar do zero."
        confirmLabel="Sim, limpar tudo"
        destructive
        busy={clearingDb}
        onConfirm={async () => {
          setClearingDb(true);
          try {
            const removed = await clearWorkspaceDatabase(account.uid);
            setClearModalOpen(false);
            setToastMessage(
              removed > 0
                ? `Base limpa! ${removed} registro(s) removidos.`
                : 'A base de dados já está vazia.'
            );
          } catch {
            setToastMessage('Erro ao limpar a base de dados. Tente novamente.');
          } finally {
            setClearingDb(false);
          }
        }}
        onCancel={() => setClearModalOpen(false)}
      />
    </div>
  );
}
