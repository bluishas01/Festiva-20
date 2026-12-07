import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Home,
  CalendarDays,
  MapPin,
  QrCode,
  Wallet,
  FileText,
  FileCheck2,
  Sparkles,
  Briefcase,
  ShieldCheck,
  User,
  Bell,
  MailCheck,
  LogOut,
  LogIn,
  Menu,
  X,
  Store,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { FestivaLogo } from './components/FestivaLogo';
import { AuthModal } from './components/AuthModal';
import { LandingView } from './components/LandingView';
import { DashboardHome } from './components/DashboardHome';
import { EventOrganizer } from './components/EventOrganizer';
import { MarketplaceView } from './components/MarketplaceView';
import { QuotesHub } from './components/QuotesHub';
import { ContractsHub } from './components/ContractsHub';
import { ProviderPortal } from './components/ProviderPortal';
import { FestivaIA } from './components/FestivaIA';
import { AdminPanel } from './components/AdminPanel';
import { ProfileView } from './components/ProfileView';
import { PublicInvitationPage } from './components/PublicInvitationPage';
import { EmptyState, ErrorBanner, LoadingSkeleton } from './components/UIStates';
import { FestivaButton } from './components/FestivaUI';
import { AppleMiniPair, AppleSilhouettesBackground } from './components/AppleIllustrations';
import type {
  AccountType,
  AppNotification,
  ContractRecord,
  FestivaEvent,
  MarketplaceCategory,
  ProviderProfile,
  Quote,
} from './types/festiva';

export type AppTab =
  | 'dashboard'
  | 'events'
  | 'marketplace'
  | 'invitations'
  | 'budget'
  | 'profile'
  | 'quotes'
  | 'contracts'
  | 'ai'
  | 'provider'
  | 'admin';

const TAB_HASH_MAP: Record<AppTab, string> = {
  dashboard: '#inicio',
  events: '#mis-eventos',
  marketplace: '#proveedores',
  invitations: '#invitaciones',
  budget: '#presupuesto',
  profile: '#mi-perfil',
  quotes: '#cotizaciones',
  contracts: '#contratos',
  ai: '#festiva-ia',
  provider: '#soy-proveedor',
  admin: '#admin',
};

function parseTabFromHash(hash: string): AppTab | null {
  const clean = hash.toLowerCase();
  const entry = (Object.entries(TAB_HASH_MAP) as Array<[AppTab, string]>).find(([, h]) => h === clean);
  return entry ? entry[0] : null;
}

function FestivaShell() {
  const {
    user,
    profile,
    loading,
    isAdminServerVerified,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
  } = useAuth();

  // Check if URL has ?invitacion=<id> or ?contrato=<id>
  const [publicInviteId, setPublicInviteId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('invitacion');
  });

  const [deepLinkContractId, setDeepLinkContractId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('contrato');
  });

  const [activeTab, setActiveTabState] = useState<AppTab>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('contrato')) return 'contracts';
    return parseTabFromHash(window.location.hash) || 'dashboard';
  });
  const [guestBrowseMarketplace, setGuestBrowseMarketplace] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileNotifOpen, setMobileNotifOpen] = useState(false);
  const [desktopNotifOpen, setDesktopNotifOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [authModalAccountType, setAuthModalAccountType] = useState<AccountType>('client');

  const [marketplaceInitialSearch, setMarketplaceInitialSearch] = useState('');
  const [marketplaceInitialCategory, setMarketplaceInitialCategory] = useState('all');

  const [events, setEvents] = useState<FestivaEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [listenerError, setListenerError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [createEventSignal, setCreateEventSignal] = useState(0);
  const [requestedCategory, setRequestedCategory] = useState<string | null>(null);

  const [approvedProviders, setApprovedProviders] = useState<ProviderProfile[]>([]);
  const [myProvider, setMyProvider] = useState<ProviderProfile | null>(null);
  const [adminAllProviders, setAdminAllProviders] = useState<ProviderProfile[]>([]);
  const [categories, setCategories] = useState<MarketplaceCategory[]>([]);

  const [clientQuotes, setClientQuotes] = useState<Quote[]>([]);
  const [providerQuotes, setProviderQuotes] = useState<Quote[]>([]);
  const [clientContracts, setClientContracts] = useState<ContractRecord[]>([]);
  const [providerContracts, setProviderContracts] = useState<ContractRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [totalSpentAllEvents, setTotalSpentAllEvents] = useState(0);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [activeRoleView, setActiveRoleView] = useState<'organizer' | 'provider'>(() => {
    return profile?.accountType === 'provider' ? 'provider' : 'organizer';
  });

  const allContracts = useMemo(() => {
    const map = new Map<string, ContractRecord>();
    for (const c of clientContracts) map.set(c.id, c);
    for (const c of providerContracts) map.set(c.id, c);
    return Array.from(map.values()).sort((a, b) => {
      const aTime = a.generatedAtIso || '';
      const bTime = b.generatedAtIso || '';
      return bTime.localeCompare(aTime);
    });
  }, [clientContracts, providerContracts]);

  const sortedNotifications = useMemo(() => {
    const getSec = (ts: unknown): number => {
      if (ts && typeof ts === 'object' && 'seconds' in ts && typeof (ts as { seconds: unknown }).seconds === 'number') {
        return (ts as { seconds: number }).seconds;
      }
      return 0;
    };
    return [...notifications].sort((a, b) => {
      if (a.read !== b.read) return a.read ? 1 : -1;
      return getSec(b.createdAt) - getSec(a.createdAt);
    });
  }, [notifications]);

  const setActiveTab = (tab: AppTab) => {
    setActiveTabState(tab);
    setMobileMenuOpen(false);
    setMobileNotifOpen(false);
    setDesktopNotifOpen(false);
    if (tab === 'admin') {
      window.history.replaceState(null, '', '/admin');
    } else {
      const targetHash = TAB_HASH_MAP[tab];
      if (targetHash && window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
    }
  };

  useEffect(() => {
    const onPopState = () => {
      const path = window.location.pathname.toLowerCase();
      if (path === '/admin') {
        setActiveTabState('admin');
        return;
      }
      const parsed = parseTabFromHash(window.location.hash);
      if (parsed) {
        setActiveTabState(parsed);
      }
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  // Public Marketplace & Categories listeners
  useEffect(() => {
    const unsubProv = onSnapshot(
      query(collection(db, 'providers'), where('approvalStatus', '==', 'approved')),
      (snap) => {
        setApprovedProviders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProviderProfile, 'id'>) })));
      },
      () => {
        setApprovedProviders([]);
      }
    );

    const unsubCat = onSnapshot(
      query(collection(db, 'categories'), where('active', '==', true)),
      (snap) => {
        setCategories(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MarketplaceCategory, 'id'>) })));
      },
      () => {
        setCategories([]);
      }
    );

    return () => {
      unsubProv();
      unsubCat();
    };
  }, [retryNonce]);

  // Authenticated user real-time Firestore listeners
  useEffect(() => {
    if (!user || !user.emailVerified) {
      setEvents([]);
      setEventsLoading(false);
      setClientQuotes([]);
      setProviderQuotes([]);
      setClientContracts([]);
      setProviderContracts([]);
      setMyProvider(null);
      setNotifications([]);
      setTotalSpentAllEvents(0);
      return;
    }

    setEventsLoading(true);
    setListenerError(null);

    const unsubEvents = onSnapshot(
      query(collection(db, 'events'), where('ownerId', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FestivaEvent, 'id'>) }));
        setEvents(list);
        setEventsLoading(false);
        if (list.length > 0 && !selectedEventId) {
          setSelectedEventId(list[0].id);
        }
      },
      (err) => {
        setEventsLoading(false);
        setListenerError('No pudimos cargar tus planes. Revisa tu conexión e intenta de nuevo.');
        handleFirestoreError(err, OperationType.LIST, 'events');
      }
    );

    const unsubClientQuotes = onSnapshot(
      query(collection(db, 'quotes'), where('clientId', '==', user.uid)),
      (snap) => {
        setClientQuotes(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Quote, 'id'>) })));
      },
      (err) => {
        setListenerError('No pudimos cargar tus precios y solicitudes.');
        handleFirestoreError(err, OperationType.LIST, 'quotes');
      }
    );

    const unsubProvQuotes = onSnapshot(
      query(collection(db, 'quotes'), where('providerOwnerId', '==', user.uid)),
      (snap) => {
        setProviderQuotes(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Quote, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'quotes')
    );

    const unsubMyProv = onSnapshot(
      query(collection(db, 'providers'), where('ownerId', '==', user.uid)),
      (snap) => {
        if (!snap.empty) {
          const d = snap.docs[0];
          setMyProvider({ id: d.id, ...(d.data() as Omit<ProviderProfile, 'id'>) });
        } else {
          setMyProvider(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'providers')
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', user.uid)),
      (snap) => {
        setNotifications(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), where('ownerId', '==', user.uid)),
      (snap) => {
        const total = snap.docs.reduce((sum, d) => {
          const data = d.data() as { amount?: number; status?: string };
          return data.status !== 'cancelled' ? sum + (Number(data.amount) || 0) : sum;
        }, 0);
        setTotalSpentAllEvents(total);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );

    const unsubClientContracts = onSnapshot(
      query(collection(db, 'contracts'), where('clientId', '==', user.uid)),
      (snap) => {
        setClientContracts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContractRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'contracts')
    );

    const unsubProvContracts = onSnapshot(
      query(collection(db, 'contracts'), where('providerOwnerId', '==', user.uid)),
      (snap) => {
        setProviderContracts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContractRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'contracts')
    );

    return () => {
      unsubEvents();
      unsubClientQuotes();
      unsubProvQuotes();
      unsubMyProv();
      unsubNotifs();
      unsubTx();
      unsubClientContracts();
      unsubProvContracts();
    };
  }, [user, retryNonce]);

  // Admin all providers listener
  useEffect(() => {
    if (!isAdminServerVerified) {
      setAdminAllProviders([]);
      return;
    }
    const unsubAllProv = onSnapshot(
      collection(db, 'providers'),
      (snap) => {
        setAdminAllProviders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProviderProfile, 'id'>) })));
      },
      () => setAdminAllProviders([])
    );
    return () => unsubAllProv();
  }, [isAdminServerVerified, retryNonce]);

  // Standalone public invitation route
  if (publicInviteId) {
    return (
      <>
        <PublicInvitationPage
          inviteId={publicInviteId}
          onExitPublicView={() => {
            window.history.replaceState({}, '', '/');
            setPublicInviteId(null);
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const openMarketplace = (searchQuery = '', categorySlug = 'all') => {
    setMarketplaceInitialSearch(searchQuery);
    setMarketplaceInitialCategory(categorySlug || 'all');
    if (!user) {
      setGuestBrowseMarketplace(true);
    } else {
      setActiveTab('marketplace');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF7F5] px-4 sm:px-6 py-8">
        <div className="mx-auto max-w-6xl">
          <LoadingSkeleton variant="dashboard" label="Preparando FESTIVA..." />
        </div>
      </div>
    );
  }

  // Unverified email gate for email/password signups
  if (user && !user.emailVerified) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF7F5] p-6">
        <div className="festiva-card w-full max-w-md overflow-hidden rounded-3xl">
          <div className="h-2 w-full festiva-leaf-ribbon" aria-hidden="true" />
          <div className="p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between border-b border-[#E5D7D3] pb-4">
              <FestivaLogo size="md" />
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF1F2] text-[#C81E2B]">
                <MailCheck className="h-5 w-5" />
              </span>
            </div>
            <div>
              <h1 className="font-display text-2xl font-extrabold text-[#1F1112]">Confirma tu correo</h1>
              <p className="mt-2 text-sm text-[#6E5A58] leading-relaxed">
                Te mandamos un enlace a <strong className="text-[#1F1112]">{user.email}</strong>. Confírmalo para cuidar tu cuenta y tus planes privados.
              </p>
            </div>
            {verifyMsg && (
              <p className="rounded-xl border border-[#C81E2B]/25 bg-[#FDF1F2] p-3 text-xs font-medium text-[#1F1112]">
                {verifyMsg}
              </p>
            )}
            <div className="space-y-2.5">
              <FestivaButton
                variant="primary"
                size="lg"
                onClick={async () => {
                  const ok = await refreshVerificationStatus();
                  if (!ok) setVerifyMsg('Todavía no vemos la confirmación. Checa tu bandeja o correo no deseado.');
                }}
                className="w-full"
              >
                Ya lo confirmé
              </FestivaButton>
              <FestivaButton
                variant="secondary"
                onClick={async () => {
                  await resendVerificationEmail();
                  setVerifyMsg('Te lo volvimos a enviar.');
                }}
                className="w-full"
              >
                Enviar de nuevo
              </FestivaButton>
              <button
                type="button"
                onClick={logout}
                className="w-full min-h-[40px] text-xs font-semibold text-[#6E5A58] hover:text-[#C81E2B] transition-colors"
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated Landing or Public Marketplace Browse
  if (!user) {
    if (guestBrowseMarketplace) {
      return (
        <div className="relative min-h-screen bg-[#FAF7F5] text-[#1F1112] overflow-x-hidden pb-24 lg:pb-12">
          <AppleSilhouettesBackground />
          <header className="sticky top-0 z-30 border-t-4 border-[#2E7D32] border-b border-[#E5D7D3] bg-white/95 backdrop-blur-md pt-safe">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 py-3.5">
              <button
                type="button"
                onClick={() => setGuestBrowseMarketplace(false)}
                className="text-left shrink-0"
              >
                <FestivaLogo size="md" />
              </button>
              <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6E5A58]">
                <button
                  type="button"
                  onClick={() => setGuestBrowseMarketplace(false)}
                  className="hover:text-[#1F1112] transition-colors whitespace-nowrap shrink-0"
                >
                  Inicio
                </button>
                <span className="text-[#C81E2B] font-bold whitespace-nowrap shrink-0">Explorar</span>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('login');
                    setAuthModalAccountType('client');
                    setAuthModalOpen(true);
                  }}
                  className="hover:text-[#1F1112] transition-colors whitespace-nowrap shrink-0"
                >
                  Mis fiestas
                </button>
              </nav>
              <div className="flex items-center gap-2.5 shrink-0">
                <PWAInstallButton variant="compact" />
                <FestivaButton
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setAuthModalMode('login');
                    setAuthModalAccountType('client');
                    setAuthModalOpen(true);
                  }}
                >
                  Entrar
                </FestivaButton>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8">
            <MarketplaceView
              providers={approvedProviders}
              categories={categories}
              events={[]}
              initialSearchTerm={marketplaceInitialSearch}
              initialCategorySlug={marketplaceInitialCategory}
              onOpenAuth={() => {
                setAuthModalMode('register');
                setAuthModalAccountType('client');
                setAuthModalOpen(true);
              }}
              onQuoteCreated={() => {}}
            />
          </main>

          {/* 4-tab mobile bottom bar for guest marketplace */}
          <nav
            aria-label="Navegación móvil"
            className="no-print fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-[#E5D7D3] bg-white/95 backdrop-blur-md pb-safe lg:hidden"
          >
            <button
              type="button"
              onClick={() => setGuestBrowseMarketplace(false)}
              className="flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-[#6E5A58] hover:text-[#1F1112]"
            >
              <Home className="h-5 w-5" />
              <span>Inicio</span>
            </button>
            <button
              type="button"
              onClick={() => {}}
              className="flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-bold text-[#C81E2B]"
            >
              <MapPin className="h-5 w-5" />
              <span>Explorar</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthModalMode('login');
                setAuthModalAccountType('client');
                setAuthModalOpen(true);
              }}
              className="flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-[#6E5A58] hover:text-[#1F1112]"
            >
              <CalendarDays className="h-5 w-5" />
              <span>Mis fiestas</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthModalMode('login');
                setAuthModalAccountType('client');
                setAuthModalOpen(true);
              }}
              className="flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-[#6E5A58] hover:text-[#1F1112]"
            >
              <User className="h-5 w-5" />
              <span>Perfil</span>
            </button>
          </nav>

          <AuthModal
            isOpen={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            initialMode={authModalMode}
            initialAccountType={authModalAccountType}
          />
          <OfflineIndicator />
        </div>
      );
    }

    return (
      <>
        <LandingView
          approvedProviders={approvedProviders}
          onOpenAuth={(mode, accountType) => {
            setAuthModalMode(mode);
            setAuthModalAccountType(accountType || 'client');
            setAuthModalOpen(true);
          }}
          onExploreMarketplace={(q, cat) => openMarketplace(q || '', cat || 'all')}
        />
        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          initialMode={authModalMode}
          initialAccountType={authModalAccountType}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isDemoSession = false;
  const unreadNotifsCount = notifications.filter((n) => !n.read).length;

  const isProviderMode =
    profile?.accountType === 'provider' ||
    (profile?.accountType === 'both' && activeRoleView === 'provider');

  // Core Navigation + Role-aware Workspace modules (Strict Environments Separation)
  const primaryNavItems: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = isProviderMode
    ? [
        { id: 'dashboard', label: 'Panel principal', icon: Home },
        { id: 'provider', label: 'Mi negocio', icon: Briefcase },
        { id: 'quotes', label: 'Cotizaciones recibidas', icon: FileText },
        { id: 'contracts', label: 'Contrataciones', icon: FileCheck2 },
        { id: 'profile', label: 'Configuración', icon: User },
      ]
    : [
        { id: 'dashboard', label: 'Inicio', icon: Home },
        { id: 'marketplace', label: 'Explorar', icon: MapPin },
        { id: 'events', label: 'Mis eventos', icon: CalendarDays },
        { id: 'quotes', label: 'Mis cotizaciones', icon: FileText },
        { id: 'profile', label: 'Mi perfil', icon: User },
      ];

  const secondaryNavItems: Array<{ key: string; id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = isProviderMode
    ? [
        { key: 'prov-listings', id: 'provider', label: 'Mis publicaciones', icon: Store },
        { key: 'prov-availability', id: 'provider', label: 'Disponibilidad', icon: CalendarDays },
        { key: 'prov-stats', id: 'ai', label: 'Estadísticas', icon: Sparkles },
      ]
    : [
        { key: 'org-categories', id: 'marketplace', label: 'Categorías', icon: Store },
        { key: 'org-contracts', id: 'contracts', label: 'Mis contrataciones', icon: FileCheck2 },
        { key: 'org-favorites', id: 'ai', label: 'Favoritos', icon: Sparkles },
      ];

  async function handleMarkNotifRead(notifId: string) {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'notifications', notifId), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
    }
  }

  const handleOpenNotification = (n: AppNotification) => {
    if (!n.read) {
      handleMarkNotifRead(n.id);
    }
    setMobileNotifOpen(false);
    setDesktopNotifOpen(false);
    if (n.contractId || n.linkTab === 'contracts') {
      openContractsTab(n.contractId);
      return;
    }
    if (n.linkTab === 'provider') {
      setActiveTab('provider');
      return;
    }
    if (n.linkTab === 'quotes' || n.linkTab === 'cotizaciones') {
      setActiveTab(isProviderMode ? 'provider' : 'quotes');
      return;
    }
    if (n.linkTab && n.linkTab in TAB_HASH_MAP) {
      setActiveTab(n.linkTab as AppTab);
      return;
    }
    setActiveTab(isProviderMode ? 'provider' : 'quotes');
  };

  const triggerCreateEvent = (defaultCategory?: string) => {
    setRequestedCategory(defaultCategory || null);
    setActiveTab('events');
    setCreateEventSignal((s) => s + 1);
  };

  const openContractsTab = (contractId?: string) => {
    if (contractId) setDeepLinkContractId(contractId);
    setActiveTab('contracts');
  };

  const mobileBottomTabs = isProviderMode
    ? [
        { id: 'dashboard' as AppTab, label: 'Inicio', icon: Home, isActive: activeTab === 'dashboard' },
        { id: 'marketplace' as AppTab, label: 'Explorar', icon: MapPin, isActive: activeTab === 'marketplace' },
        {
          id: 'provider' as AppTab,
          label: 'Mi portal',
          icon: Briefcase,
          isActive: activeTab === 'provider' || activeTab === 'contracts',
        },
        {
          id: 'profile' as AppTab,
          label: 'Perfil',
          icon: User,
          isActive:
            activeTab === 'profile' ||
            activeTab === 'events' ||
            activeTab === 'invitations' ||
            activeTab === 'budget' ||
            activeTab === 'quotes' ||
            activeTab === 'ai' ||
            activeTab === 'admin',
        },
      ]
    : [
        { id: 'dashboard' as AppTab, label: 'Inicio', icon: Home, isActive: activeTab === 'dashboard' },
        { id: 'marketplace' as AppTab, label: 'Explorar', icon: MapPin, isActive: activeTab === 'marketplace' },
        {
          id: 'events' as AppTab,
          label: 'Mis fiestas',
          icon: CalendarDays,
          isActive: activeTab === 'events' || activeTab === 'invitations' || activeTab === 'budget',
        },
        {
          id: 'profile' as AppTab,
          label: 'Perfil',
          icon: User,
          isActive:
            activeTab === 'profile' ||
            activeTab === 'quotes' ||
            activeTab === 'contracts' ||
            activeTab === 'ai' ||
            activeTab === 'provider' ||
            activeTab === 'admin',
        },
      ];

  return (
    <div className="relative min-h-screen bg-[#FAF7F5] text-[#1F1112] flex flex-col lg:flex-row overflow-x-hidden">
      <AppleSilhouettesBackground />
      {/* Desktop Sidebar with Green Leaf crown at the very top */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-t-4 border-[#2E7D32] border-r border-[#E5D7D3] bg-white/90 backdrop-blur-md px-4 py-5 justify-between overflow-y-auto z-20">
        <div className="space-y-6">
          <div className="px-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="text-left"
            >
              <FestivaLogo size="md" showTagline />
            </button>
            {user && (
              <button
                type="button"
                onClick={() => setDesktopNotifOpen((v) => !v)}
                className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E5D7D3] bg-white text-[#1F1112] hover:bg-[#FDF1F2] transition-colors"
                aria-label="Notificaciones"
                title="Notificaciones"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifsCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C81E2B] px-1 text-[10px] font-bold text-white">
                    {unreadNotifsCount > 9 ? '9+' : unreadNotifsCount}
                  </span>
                )}
              </button>
            )}
          </div>

          {user && desktopNotifOpen && (
            <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3 space-y-2 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#E5D7D3] pb-1.5">
                <p className="text-xs font-bold text-[#1F1112]">
                  Notificaciones ({sortedNotifications.length})
                </p>
                <button
                  type="button"
                  onClick={() => setDesktopNotifOpen(false)}
                  className="text-[#6E5A58] hover:text-[#1F1112]"
                  aria-label="Cerrar notificaciones"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {sortedNotifications.length === 0 ? (
                <p className="text-[11px] text-[#6E5A58] py-1">
                  Sin notificaciones por ahora. Aquí verás cotizaciones, contrataciones y contratos.
                </p>
              ) : (
                <ul className="max-h-64 overflow-y-auto divide-y divide-[#E5D7D3] text-[11px]">
                  {sortedNotifications.slice(0, 12).map((n) => (
                    <li
                      key={n.id}
                      className={`py-2 flex items-start justify-between gap-2 ${
                        n.read ? 'opacity-70' : 'bg-white/80 rounded-lg px-1.5'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenNotification(n)}
                        className="text-left flex-1 min-w-0"
                      >
                        <p className="font-bold text-[#1F1112] leading-snug">{n.title}</p>
                        <p className="text-[#6E5A58] leading-snug line-clamp-2">{n.body}</p>
                      </button>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => handleMarkNotifRead(n.id)}
                          className="shrink-0 text-[10px] font-bold text-[#C81E2B] hover:underline"
                        >
                          Leída
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <nav className="space-y-1" aria-label="Navegación principal">
            {primaryNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'marketplace') {
                      openMarketplace('', 'all');
                    } else {
                      setActiveTab(item.id);
                    }
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#FDF1F2] text-[#9E1420] font-bold'
                      : 'text-[#6E5A58] hover:bg-[#FAF7F5] hover:text-[#1F1112]'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#C81E2B]' : 'text-[#6E5A58]'}`} />
                  <span className="flex-1 text-left">{item.label}</span>
                  {active && <span className="h-2 w-2 rounded-full bg-[#2E7D32]" aria-hidden="true" />}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-[#E5D7D3] pt-4">
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-[#2E7D32]">
              {isProviderMode ? 'Organizar evento' : 'Herramientas'}
            </p>
            <nav className="space-y-1" aria-label="Herramientas secundarias">
              {secondaryNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#FDF1F2] text-[#9E1420] font-bold'
                        : 'text-[#6E5A58] hover:bg-[#FAF7F5] hover:text-[#1F1112]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#C81E2B]' : 'text-[#6E5A58]'}`} />
                    <span className="flex-1 text-left">{item.label}</span>
                    {active && <span className="h-2 w-2 rounded-full bg-[#2E7D32]" aria-hidden="true" />}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        <div className="space-y-3 border-t border-[#E5D7D3] pt-4 mt-4">
          <div className="flex items-center justify-center py-1">
            <AppleMiniPair className="h-10 w-14" />
          </div>
          <PWAInstallButton variant="full" />
          {user && (
            <>
              <div className="px-2 flex items-center gap-2.5">
                {(profile?.photoURL || user.photoURL) && (
                  <img
                    src={profile?.photoURL || user.photoURL || ''}
                    alt={profile?.displayName || user.displayName || 'Usuario'}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full object-cover border border-[#E5D7D3] shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#1F1112] truncate">
                    {profile?.displayName || user.displayName || 'Usuario'}
                  </p>
                  <p className="text-[11px] text-[#6E5A58] truncate">{user.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={logout}
                className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-[#C81E2B] hover:bg-[#FDF1F2] transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                Cerrar sesión
              </button>
            </>
          )}
        </div>
      </aside>

      {/* Mobile Compact Header with Green Leaf Top */}
      <header className="no-print sticky top-0 z-30 flex lg:hidden min-h-[56px] items-center justify-between border-t-4 border-[#2E7D32] border-b border-[#E5D7D3] bg-white/95 px-4 pt-safe backdrop-blur-md">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="text-left whitespace-nowrap shrink-0"
        >
          <FestivaLogo size="sm" />
        </button>
        <div className="relative flex items-center gap-2">
          <PWAInstallButton variant="compact" />
          {user && (
            <button
              type="button"
              onClick={() => setMobileNotifOpen((v) => !v)}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E5D7D3] bg-white text-[#1F1112] shadow-[0_1px_2px_rgba(110,18,25,0.04)] hover:bg-[#FDF1F2] transition-colors"
              aria-label="Notificaciones"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifsCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C81E2B] px-1 text-[10px] font-bold text-white">
                  {unreadNotifsCount > 9 ? '9+' : unreadNotifsCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E5D7D3] bg-white text-[#1F1112] shadow-[0_1px_2px_rgba(110,18,25,0.04)] hover:bg-[#FDF1F2] transition-colors"
            aria-label="Abrir herramientas"
          >
            <Menu className="h-4 w-4" />
          </button>

          {user && mobileNotifOpen && (
            <div className="absolute right-0 top-12 z-40 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#E5D7D3] bg-white shadow-xl">
              <div className="h-1.5 w-full festiva-leaf-ribbon" aria-hidden="true" />
              <div className="p-3.5 space-y-2.5">
                <div className="flex items-center justify-between border-b border-[#E5D7D3] pb-2">
                  <p className="text-xs font-bold text-[#1F1112]">Notificaciones ({sortedNotifications.length})</p>
                  <button
                    type="button"
                    onClick={() => setMobileNotifOpen(false)}
                    className="text-[#6E5A58] hover:text-[#1F1112]"
                    aria-label="Cerrar notificaciones"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {sortedNotifications.length === 0 ? (
                  <p className="text-xs text-[#6E5A58] py-2">
                    No tienes notificaciones nuevas. Aquí verás cotizaciones, contrataciones y contratos.
                  </p>
                ) : (
                  <ul className="max-h-64 overflow-y-auto divide-y divide-[#E5D7D3] text-xs">
                    {sortedNotifications.slice(0, 12).map((n) => (
                      <li key={n.id} className={`py-2 flex items-start justify-between gap-2 ${n.read ? 'opacity-70' : ''}`}>
                        <button
                          type="button"
                          onClick={() => handleOpenNotification(n)}
                          className="text-left flex-1 min-w-0"
                        >
                          <p className="font-semibold text-[#1F1112]">{n.title}</p>
                          <p className="text-[#6E5A58] line-clamp-2">{n.body}</p>
                        </button>
                        {!n.read ? (
                          <button
                            type="button"
                            onClick={() => handleMarkNotifRead(n.id)}
                            className="shrink-0 text-[11px] font-bold text-[#C81E2B]"
                          >
                            Leída
                          </button>
                        ) : (
                          <span className="shrink-0 text-[10px] text-[#6E5A58]">Vista</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab(isProviderMode ? 'provider' : 'quotes')}
                  className="w-full rounded-xl bg-[#C81E2B] py-2 text-xs font-bold text-white hover:bg-[#A11520]"
                >
                  {isProviderMode ? 'Ir a Mi portal' : 'Ver mis cotizaciones'}
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Viewport */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {listenerError && (
            <div className="mb-6">
              <ErrorBanner
                title="No pudimos cargar tus datos"
                message={listenerError}
                onRetry={() => setRetryNonce((n) => n + 1)}
                onDismiss={() => setListenerError(null)}
              />
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardHome
              userName={profile?.displayName || user?.displayName || 'Visitante'}
              accountType={profile?.accountType || 'client'}
              events={events}
              quotes={clientQuotes}
              providerQuotesCount={providerQuotes.length}
              contractsCount={allContracts.length}
              providers={approvedProviders}
              categories={categories}
              totalSpentAllEvents={totalSpentAllEvents}
              notifications={notifications}
              isLoading={eventsLoading}
              errorMessage={listenerError}
              isDemoSession={isDemoSession}
              onRetry={() => setRetryNonce((n) => n + 1)}
              onDismissError={() => setListenerError(null)}
              onCreateEvent={triggerCreateEvent}
              onSelectEvent={(id) => {
                setSelectedEventId(id);
                setActiveTab('events');
              }}
              onNavigateTab={(t) => setActiveTab(t as AppTab)}
              onOpenContracts={openContractsTab}
              onSearchMarketplace={(q, cat) => openMarketplace(q || '', cat || 'all')}
              onMarkNotificationRead={handleMarkNotifRead}
            />
          )}

          {(activeTab === 'events' || activeTab === 'invitations' || activeTab === 'budget') && (
            <EventOrganizer
              events={events}
              selectedEventId={selectedEventId}
              onSelectEventId={setSelectedEventId}
              quotes={clientQuotes}
              contracts={allContracts}
              openCreateModalSignal={createEventSignal}
              requestedCategory={requestedCategory}
              requestedSubTab={
                activeTab === 'invitations'
                  ? 'invitation'
                  : activeTab === 'budget'
                    ? 'finances'
                    : 'overview'
              }
              sectionMode={
                activeTab === 'invitations'
                  ? 'invitations'
                  : activeTab === 'budget'
                    ? 'budget'
                    : 'events'
              }
              isLoading={eventsLoading}
              errorMessage={listenerError}
              isDemoSession={isDemoSession}
              onRequireAuth={() => {
                setAuthModalMode('login');
                setAuthModalAccountType('client');
                setAuthModalOpen(true);
              }}
              onRetry={() => setRetryNonce((n) => n + 1)}
              onNavigateMarketplace={(cat) => openMarketplace('', cat || 'all')}
              onOpenContracts={openContractsTab}
            />
          )}

          {activeTab === 'marketplace' && (
            <MarketplaceView
              providers={approvedProviders}
              categories={categories}
              events={events}
              initialSearchTerm={marketplaceInitialSearch}
              initialCategorySlug={marketplaceInitialCategory}
              onOpenAuth={() => {
                setAuthModalMode('register');
                setAuthModalAccountType('client');
                setAuthModalOpen(true);
              }}
              onQuoteCreated={() => setActiveTab('quotes')}
              onOpenContracts={openContractsTab}
              onEventCreated={(newEventId) => setSelectedEventId(newEventId)}
            />
          )}

          {activeTab === 'quotes' &&
            (user ? (
              <QuotesHub
                quotes={isProviderMode ? providerQuotes : clientQuotes}
                contracts={allContracts}
                events={events}
                providers={approvedProviders}
                viewerRole={isProviderMode ? 'provider' : 'client'}
                onNavigateMarketplace={() => openMarketplace('', 'all')}
                onOpenContracts={openContractsTab}
                onOpenProviderPortal={() => setActiveTab('provider')}
              />
            ) : (
              <EmptyState
                icon={FileText}
                title="Entra a tu cuenta para ver tus precios"
                description="Cuando pidas precios a proveedores desde tu cuenta, aquí los comparas, eliges el mejor y confirmas tu contratación."
                actionLabel="Iniciar sesión"
                onAction={() => {
                  setAuthModalMode('login');
                  setAuthModalAccountType('client');
                  setAuthModalOpen(true);
                }}
                secondaryLabel="Explorar proveedores"
                onSecondaryAction={() => openMarketplace('', 'all')}
              />
            ))}

          {activeTab === 'contracts' &&
            (user ? (
              <ContractsHub
                contracts={allContracts}
                quotes={[...clientQuotes, ...providerQuotes]}
                events={events}
                providers={approvedProviders}
                initialContractId={deepLinkContractId}
                onNavigateQuotes={() => setActiveTab('quotes')}
              />
            ) : (
              <EmptyState
                icon={FileCheck2}
                title="Inicia sesión para ver tus contratos digitales"
                description="Por privacidad y resguardo probatorio, cada contrato individual con su PDF y firma electrónica solo puede ser consultado por las partes autenticadas."
                actionLabel="Iniciar sesión"
                onAction={() => {
                  setAuthModalMode('login');
                  setAuthModalAccountType('client');
                  setAuthModalOpen(true);
                }}
                secondaryLabel="Explorar proveedores"
                onSecondaryAction={() => openMarketplace('', 'all')}
              />
            ))}

          {activeTab === 'ai' && (
            <FestivaIA
              events={events}
              providers={approvedProviders}
              selectedEventId={selectedEventId}
            />
          )}

          {activeTab === 'provider' &&
            (user ? (
              <ProviderPortal
                myProvider={myProvider}
                categories={categories}
                incomingQuotes={providerQuotes}
                contracts={allContracts}
                onOpenContracts={openContractsTab}
                onViewInMarketplace={(categorySlug) => openMarketplace('', categorySlug)}
              />
            ) : (
              <EmptyState
                icon={Briefcase}
                title="¿Ofreces servicios para eventos?"
                description="Suma tu salón, banquete, música o servicio en Guanajuato, muestra tus precios en MXN y recibe clientes reales."
                actionLabel="Registrar mi negocio"
                onAction={() => {
                  setAuthModalMode('register');
                  setAuthModalAccountType('provider');
                  setAuthModalOpen(true);
                }}
              />
            ))}

          {activeTab === 'admin' && (
            isAdminServerVerified ? (
              <AdminPanel providers={adminAllProviders} categories={categories} />
            ) : (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center space-y-3">
                <ShieldCheck className="mx-auto h-10 w-10 text-red-700" />
                <h2 className="font-display text-xl font-bold text-red-900">Acceso restringido al Administrador General</h2>
                <p className="text-sm text-red-800">
                  Esta ruta está protegida y requiere credenciales administrativas verificadas en el servidor.
                </p>
              </div>
            )
          )}

          {activeTab === 'profile' &&
            (user ? (
              <ProfileView
                onNavigateTab={(t) => setActiveTab(t as AppTab)}
                notifications={notifications}
              />
            ) : (
              <EmptyState
                icon={User}
                title="Tu perfil"
                description="Entra o crea tu cuenta gratis para guardar tus datos, tu ciudad y cómo usas FESTIVA."
                actionLabel="Iniciar sesión"
                onAction={() => {
                  setAuthModalMode('login');
                  setAuthModalAccountType('client');
                  setAuthModalOpen(true);
                }}
                secondaryLabel="Crear cuenta"
                onSecondaryAction={() => {
                  setAuthModalMode('register');
                  setAuthModalAccountType('client');
                  setAuthModalOpen(true);
                }}
              />
            ))}
        </div>
      </main>

      {/* Mobile Tools Bottom Sheet Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-[#1F1112]/45 backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="overflow-hidden rounded-t-3xl border-t-4 border-[#2E7D32] bg-white px-5 pt-3 pb-8 pb-safe max-h-[84vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#E5D7D3]" />
            <div className="flex items-center justify-between pb-3 border-b border-[#E5D7D3]">
              <div>
                <FestivaLogo size="sm" />
                <p className="mt-1 text-xs text-[#6E5A58]">
                  {user?.email || ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#6E5A58] hover:bg-[#FAF7F5] hover:text-[#1F1112]"
                aria-label="Cerrar menú"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {[...primaryNavItems, ...secondaryNavItems].map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const uniqueKey = 'key' in item && typeof item.key === 'string' ? item.key : `primary-${item.id}`;
                return (
                  <button
                    key={uniqueKey}
                    type="button"
                    onClick={() => {
                      if (item.id === 'marketplace') {
                        openMarketplace('', 'all');
                      } else {
                        setActiveTab(item.id);
                      }
                    }}
                    className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#C81E2B] bg-[#FDF1F2] text-[#1F1112]'
                        : 'border-[#E5D7D3] bg-[#FAF7F5] text-[#1F1112]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#C81E2B]' : 'text-[#6E5A58]'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 pt-4 border-t border-[#E5D7D3]">
              {user ? (
                <button
                  type="button"
                  onClick={logout}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#C81E2B]/30 bg-[#FDF1F2] px-4 py-2 text-xs font-bold text-[#C81E2B]"
                >
                  <LogOut className="h-4 w-4" />
                  Cerrar sesión
                </button>
              ) : (
                <FestivaButton
                  variant="primary"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalMode('login');
                    setAuthModalAccountType('client');
                    setAuthModalOpen(true);
                  }}
                  className="w-full"
                >
                  <LogIn className="h-4 w-4" />
                  Entrar / Crear cuenta
                </FestivaButton>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Exact 4-Tab Mobile Bottom Thumb-Zone Bar */}
      <nav
        aria-label="Navegación móvil"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-[#E5D7D3] bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        {mobileBottomTabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'marketplace') {
                  openMarketplace('', 'all');
                } else {
                  setActiveTab(item.id);
                }
              }}
              className={`flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold transition-colors ${
                item.isActive ? 'text-[#C81E2B]' : 'text-[#6E5A58] hover:text-[#1F1112]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authModalMode}
        initialAccountType={authModalAccountType}
      />
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <FestivaShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
