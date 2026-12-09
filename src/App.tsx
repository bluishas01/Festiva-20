import { useEffect, useMemo, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import {
  Briefcase,
  CalendarDays,
  FileCheck2,
  FileText,
  Home,
  MapPin,
  ShieldCheck,
  Sparkles,
  Store,
  User,
} from 'lucide-react';
import { db } from './lib/firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useFestivaListeners } from './hooks/useFestivaListeners';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { OfflineIndicator } from './components/ui/PWAControls';
import { ErrorBanner, LoadingSkeleton } from './components/ui/UIStates';
import { AppSidebar } from './components/layout/AppSidebar';
import { MobileBottomNav, MobileHeader, MobileToolsSheet } from './components/layout/MobileNavChrome';
import { EmailVerificationGate, GuestMarketplaceLayout } from './components/layout/GuestShell';
import {
  parseTabFromHash,
  TAB_HASH_MAP,
  type AppTab,
  type PrimaryNavItem,
  type ProviderSection,
  type SecondaryNavItem,
} from './components/layout/navigation';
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
import type {
  AccountType,
  AppNotification,
  ContractRecord,
  ContractVersion,
} from './types/festiva';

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

  const [publicInviteId, setPublicInviteId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('invitacion');
  });

  const [deepLinkContractId, setDeepLinkContractId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('contrato');
  });

  const [activeTab, setActiveTabState] = useState<AppTab>(() => {
    const path = window.location.pathname.toLowerCase();
    if (path === '/admin') return 'admin';
    const params = new URLSearchParams(window.location.search);
    if (params.get('contrato')) return 'contracts';
    if (params.get('mp_return') || params.get('paymentId') || path.startsWith('/organizador')) {
      return 'budget';
    }
    return parseTabFromHash(window.location.hash) || 'dashboard';
  });

  const [providerSection, setProviderSection] = useState<ProviderSection>('business');
  const [guestBrowseMarketplace, setGuestBrowseMarketplace] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileNotifOpen, setMobileNotifOpen] = useState(false);
  const [desktopNotifOpen, setDesktopNotifOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [authModalAccountType, setAuthModalAccountType] = useState<AccountType>('client');

  const [marketplaceInitialSearch, setMarketplaceInitialSearch] = useState('');
  const [marketplaceInitialCategory, setMarketplaceInitialCategory] = useState('all');

  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [createEventSignal, setCreateEventSignal] = useState(0);
  const [requestedCategory, setRequestedCategory] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const [optimisticContracts, setOptimisticContracts] = useState<ContractRecord[]>([]);
  const [optimisticVersions, setOptimisticVersions] = useState<ContractVersion[]>([]);
  const [contractsBannerNotice, setContractsBannerNotice] = useState<string | null>(null);
  const [activeRoleView, setActiveRoleView] = useState<'organizer' | 'provider'>(() =>
    profile?.accountType === 'provider' ? 'provider' : 'organizer'
  );

  useEffect(() => {
    if (profile?.accountType === 'provider') {
      setActiveRoleView('provider');
    } else if (profile?.accountType === 'client') {
      setActiveRoleView('organizer');
    }
  }, [profile?.accountType]);

  const {
    events,
    eventsLoading,
    listenerError,
    setListenerError,
    approvedProviders,
    myProvider,
    adminAllProviders,
    categories,
    clientQuotes,
    providerQuotes,
    clientContracts,
    providerContracts,
    notifications,
    totalSpentAllEvents,
  } = useFestivaListeners({
    user,
    isAdminServerVerified,
    selectedEventId,
    onSelectEventId: setSelectedEventId,
    retryNonce,
  });

  const allContracts = useMemo(() => {
    const map = new Map<string, ContractRecord>();
    for (const c of optimisticContracts) map.set(c.id, c);
    for (const c of clientContracts) map.set(c.id, c);
    for (const c of providerContracts) map.set(c.id, c);
    return Array.from(map.values()).sort((a, b) =>
      (b.generatedAtIso || '').localeCompare(a.generatedAtIso || '')
    );
  }, [optimisticContracts, clientContracts, providerContracts]);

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
      if (window.location.pathname.toLowerCase() !== '/admin' || window.location.search || window.location.hash) {
        window.history.replaceState(null, '', '/admin');
      }
    } else {
      const targetHash = TAB_HASH_MAP[tab] || '#inicio';
      const targetUrl = `/${targetHash}`;
      if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== targetUrl) {
        window.history.replaceState(null, '', targetUrl);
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

  const openAuthModal = (mode: 'login' | 'register', accountType: AccountType = 'client') => {
    setAuthModalMode(mode);
    setAuthModalAccountType(accountType);
    setAuthModalOpen(true);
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

  if (user && !user.emailVerified) {
    return (
      <EmailVerificationGate
        email={user.email}
        onRefreshVerification={refreshVerificationStatus}
        onResendVerification={resendVerificationEmail}
        onLogout={logout}
      />
    );
  }

  if (!user) {
    if (guestBrowseMarketplace) {
      return (
        <GuestMarketplaceLayout
          providers={approvedProviders}
          categories={categories}
          initialSearchTerm={marketplaceInitialSearch}
          initialCategorySlug={marketplaceInitialCategory}
          authModalOpen={authModalOpen}
          authModalMode={authModalMode}
          authModalAccountType={authModalAccountType}
          onExitBrowse={() => setGuestBrowseMarketplace(false)}
          onOpenAuth={(mode, accountType) => openAuthModal(mode, accountType || 'client')}
          onCloseAuth={() => setAuthModalOpen(false)}
        />
      );
    }

    return (
      <>
        <LandingView
          approvedProviders={approvedProviders}
          onOpenAuth={(mode, accountType) => openAuthModal(mode, accountType || 'client')}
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

  const unreadNotifsCount = notifications.filter((n) => !n.read).length;

  const isProviderMode =
    profile?.accountType === 'provider' ||
    (profile?.accountType === 'both' && activeRoleView === 'provider');

  const primaryNavItems: PrimaryNavItem[] = isProviderMode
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

  const secondaryNavItems: SecondaryNavItem[] = isProviderMode
    ? [
        { key: 'prov-listings', id: 'provider', label: 'Mis publicaciones', icon: Store, providerSection: 'listings' },
        { key: 'prov-quotes', id: 'provider', label: 'Responder precios', icon: CalendarDays, providerSection: 'quotes' },
        { key: 'prov-ai', id: 'ai', label: 'Asistente FESTIVA', icon: Sparkles },
      ]
    : [
        { key: 'org-categories', id: 'marketplace', label: 'Categorías', icon: Store },
        { key: 'org-contracts', id: 'contracts', label: 'Mis contrataciones', icon: FileCheck2 },
        { key: 'org-ai', id: 'ai', label: 'Asistente FESTIVA', icon: Sparkles },
      ];

  const handleMarkNotifRead = async (notifId: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'notifications', notifId), { read: true });
    } catch (err) {
      console.warn('Could not mark notification as read:', err);
    }
  };

  const openContractsTab = (
    contractId?: string,
    initialContract?: ContractRecord | null,
    initialVersion?: ContractVersion | null,
    noticeMessage?: string | null
  ) => {
    if (initialContract) {
      setOptimisticContracts((prev) => [initialContract, ...prev.filter((c) => c.id !== initialContract.id)]);
    }
    if (initialVersion) {
      setOptimisticVersions((prev) => [initialVersion, ...prev.filter((v) => v.id !== initialVersion.id)]);
    }
    setContractsBannerNotice(noticeMessage || null);
    if (contractId) setDeepLinkContractId(contractId);
    setActiveTab('contracts');
  };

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
      setProviderSection('quotes');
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

  const handleSelectNavItem = (tab: AppTab, nextSection?: ProviderSection) => {
    if (tab === 'marketplace') {
      openMarketplace('', 'all');
      return;
    }
    if (tab === 'provider') {
      setProviderSection(nextSection || 'business');
    }
    setActiveTab(tab);
  };

  const handleSwitchRoleView = (role: 'organizer' | 'provider') => {
    setActiveRoleView(role);
    if (role === 'provider' && (activeTab === 'events' || activeTab === 'invitations' || activeTab === 'budget')) {
      setActiveTab('provider');
    } else if (role === 'organizer' && activeTab === 'provider') {
      setActiveTab('dashboard');
    }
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
      <AppSidebar
        user={user}
        profile={profile}
        activeTab={activeTab}
        providerSection={providerSection}
        activeRoleView={activeRoleView}
        isProviderMode={isProviderMode}
        primaryNavItems={primaryNavItems}
        secondaryNavItems={secondaryNavItems}
        notifications={sortedNotifications}
        unreadNotifsCount={unreadNotifsCount}
        desktopNotifOpen={desktopNotifOpen}
        onToggleNotif={() => setDesktopNotifOpen((v) => !v)}
        onCloseNotif={() => setDesktopNotifOpen(false)}
        onOpenNotification={handleOpenNotification}
        onMarkNotifRead={handleMarkNotifRead}
        onSwitchRoleView={handleSwitchRoleView}
        onSelectNavItem={handleSelectNavItem}
        onLogout={logout}
      />

      <MobileHeader
        user={user}
        isProviderMode={isProviderMode}
        notifications={sortedNotifications}
        unreadNotifsCount={unreadNotifsCount}
        mobileNotifOpen={mobileNotifOpen}
        onToggleNotif={() => setMobileNotifOpen((v) => !v)}
        onCloseNotif={() => setMobileNotifOpen(false)}
        onOpenMenu={() => setMobileMenuOpen(true)}
        onGoHome={() => setActiveTab('dashboard')}
        onOpenNotification={handleOpenNotification}
        onMarkNotifRead={handleMarkNotifRead}
        onViewAllNotifs={() => {
          setMobileNotifOpen(false);
          setActiveTab(isProviderMode ? 'provider' : 'quotes');
        }}
      />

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
              activeRoleView={activeRoleView}
              onChangeRoleView={handleSwitchRoleView}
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
              onRequireAuth={() => openAuthModal('login', 'client')}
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
              onOpenAuth={() => openAuthModal('register', 'client')}
              onQuoteCreated={() => setActiveTab('quotes')}
              onOpenContracts={openContractsTab}
              onEventCreated={(newEventId) => setSelectedEventId(newEventId)}
            />
          )}

          {activeTab === 'quotes' && (
            <QuotesHub
              quotes={isProviderMode ? providerQuotes : clientQuotes}
              contracts={allContracts}
              events={events}
              providers={approvedProviders}
              viewerRole={isProviderMode ? 'provider' : 'client'}
              onNavigateMarketplace={() => openMarketplace('', 'all')}
              onOpenContracts={openContractsTab}
              onOpenProviderPortal={() => handleSelectNavItem('provider', 'quotes')}
            />
          )}

          {activeTab === 'contracts' && (
            <ContractsHub
              contracts={allContracts}
              quotes={[...clientQuotes, ...providerQuotes]}
              events={events}
              providers={approvedProviders}
              initialContractId={deepLinkContractId}
              seededVersions={optimisticVersions}
              initialNotice={contractsBannerNotice}
              onDismissInitialNotice={() => setContractsBannerNotice(null)}
              onNavigateQuotes={() => setActiveTab('quotes')}
            />
          )}

          {activeTab === 'ai' && (
            <FestivaIA
              events={events}
              providers={approvedProviders}
              selectedEventId={selectedEventId}
            />
          )}

          {activeTab === 'provider' && (
            <ProviderPortal
              myProvider={myProvider}
              categories={categories}
              incomingQuotes={providerQuotes}
              contracts={allContracts}
              requestedSection={providerSection}
              onOpenContracts={openContractsTab}
              onViewInMarketplace={(categorySlug) => openMarketplace('', categorySlug)}
            />
          )}

          {activeTab === 'admin' && (
            isAdminServerVerified ? (
              <AdminPanel providers={adminAllProviders} categories={categories} />
            ) : (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center space-y-3">
                <ShieldCheck className="mx-auto h-10 w-10 text-red-700" />
                <h2 className="font-display text-xl font-bold text-red-900">
                  Acceso restringido al Administrador General
                </h2>
                <p className="text-sm text-red-800">
                  Esta ruta está protegida y requiere credenciales administrativas verificadas en el servidor.
                </p>
              </div>
            )
          )}

          {activeTab === 'profile' && (
            <ProfileView
              onNavigateTab={(t) => setActiveTab(t as AppTab)}
              notifications={notifications}
            />
          )}
        </div>
      </main>

      <MobileToolsSheet
        isOpen={mobileMenuOpen}
        user={user}
        profile={profile}
        activeTab={activeTab}
        providerSection={providerSection}
        activeRoleView={activeRoleView}
        primaryNavItems={primaryNavItems}
        secondaryNavItems={secondaryNavItems}
        onClose={() => setMobileMenuOpen(false)}
        onSwitchRoleView={handleSwitchRoleView}
        onSelectNavItem={handleSelectNavItem}
        onOpenAuth={() => openAuthModal('login', 'client')}
        onLogout={logout}
      />

      <MobileBottomNav
        tabs={mobileBottomTabs}
        onSelectTab={(tab) => handleSelectNavItem(tab)}
      />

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
