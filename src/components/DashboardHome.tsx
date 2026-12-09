import React, { useEffect, useState } from 'react';
import {
  Search,
  Home,
  Music,
  Utensils,
  MapPin,
  CakeSlice,
  Camera,
  CalendarDays,
  Wallet,
  FileText,
  Briefcase,
  Bell,
  ArrowRight,
  Users,
  Check,
  QrCode,
  Store,
  Heart,
  Crown,
  Cake,
  GraduationCap,
  Sparkles,
  Baby,
  PartyPopper,
  Building2,
  Mic2,
  FileCheck2,
} from 'lucide-react';
import {
  EVENT_CATEGORIES,
  formatDateEs,
  formatMXN,
  type AccountType,
  type AppNotification,
  type FestivaEvent,
  type MarketplaceCategory,
  type ProviderProfile,
  type Quote,
} from '../types/festiva';
import { FestivaMarkSVG } from './ui/FestivaLogo';
import {
  FestivaButton,
  FestivaCard,
  FestivaHighlightSection,
  FestivaStatCard,
} from './ui/FestivaUI';
import { EmptyState, ErrorBanner, LoadingSkeleton } from './ui/UIStates';

interface DashboardHomeProps {
  userName?: string;
  accountType?: AccountType;
  activeRoleView?: 'organizer' | 'provider';
  onChangeRoleView?: (role: 'organizer' | 'provider') => void;
  events: FestivaEvent[];
  quotes: Quote[];
  providerQuotesCount?: number;
  contractsCount?: number;
  providers?: ProviderProfile[];
  categories?: MarketplaceCategory[];
  totalSpentAllEvents: number;
  notifications: AppNotification[];
  isLoading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  onDismissError?: () => void;
  onCreateEvent: (defaultCategory?: string) => void;
  onSelectEvent: (eventId: string) => void;
  onNavigateTab: (tab: string) => void;
  onOpenContracts?: (contractId?: string) => void;
  onSearchMarketplace: (query?: string, categorySlug?: string) => void;
  onMarkNotificationRead: (notifId: string) => void;
}

const STATUS_LABELS: Record<FestivaEvent['status'], string> = {
  planning: 'En planeación',
  confirmed: 'Confirmado',
  in_progress: 'En curso',
  completed: 'Finalizado',
  cancelled: 'Cancelado',
};

const FEATURED_TILES: Array<{
  slug: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { slug: 'salones-jardines', label: 'Salones', icon: Home },
  { slug: 'djs-musica', label: 'Música', icon: Music },
  { slug: 'banquetes-catering', label: 'Banquetes', icon: Utensils },
  { slug: 'decoracion', label: 'Decoración', icon: MapPin },
  { slug: 'pasteles-reposteria', label: 'Pasteles', icon: CakeSlice },
  { slug: 'fotografia-video', label: 'Fotografía', icon: Camera },
];

const EVENT_CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Bodas: Heart,
  'XV años': Crown,
  Cumpleaños: Cake,
  Graduaciones: GraduationCap,
  Bautizos: Sparkles,
  'Baby showers': Baby,
  Despedidas: PartyPopper,
  'Eventos empresariales': Building2,
  'Fiestas privadas': Music,
  Conciertos: Mic2,
  'Eventos sociales': Users,
  'Otro tipo de celebración': CalendarDays,
};

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  accountType = 'client',
  activeRoleView,
  onChangeRoleView,
  events,
  quotes,
  providerQuotesCount = 0,
  contractsCount = 0,
  totalSpentAllEvents,
  notifications,
  isLoading = false,
  errorMessage = null,
  onRetry,
  onDismissError,
  onCreateEvent,
  onSelectEvent,
  onNavigateTab,
  onOpenContracts,
  onSearchMarketplace,
  onMarkNotificationRead,
}) => {
  const [roleIntent, setRoleIntent] = useState<'client' | 'provider'>(
    activeRoleView === 'provider' || accountType === 'provider' ? 'provider' : 'client'
  );
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (accountType === 'provider') {
      setRoleIntent('provider');
    } else if (accountType === 'client') {
      setRoleIntent('client');
    } else if (activeRoleView) {
      setRoleIntent(activeRoleView === 'provider' ? 'provider' : 'client');
    }
  }, [accountType, activeRoleView]);

  if (isLoading) {
    return <LoadingSkeleton variant="dashboard" label="Preparando el resumen de tus planes..." />;
  }

  const isHostOnly = accountType === 'client';
  const isPureProvider = accountType === 'provider';
  const isDualRole = accountType === 'both';
  const showProviderView = isPureProvider || (isDualRole && roleIntent === 'provider');
  const hasRealEvents = events.length > 0;

  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingEvents = events
    .filter((e) => e.date >= todayIso && e.status !== 'cancelled' && e.status !== 'completed')
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalBudget = events
    .filter((e) => e.status !== 'cancelled')
    .reduce((acc, ev) => acc + (Number(ev.budget) || 0), 0);

  const pendingQuotes = quotes.filter((q) => q.status === 'requested' || q.status === 'quoted');
  const hiredQuotes = quotes.filter((q) => q.status === 'hired');

  const sortedNotifications = [...notifications].sort((a, b) => {
    if (a.read !== b.read) return a.read ? 1 : -1;
    const aSec =
      a.createdAt && typeof a.createdAt === 'object' && 'seconds' in a.createdAt
        ? Number((a.createdAt as { seconds: number }).seconds)
        : 0;
    const bSec =
      b.createdAt && typeof b.createdAt === 'object' && 'seconds' in b.createdAt
        ? Number((b.createdAt as { seconds: number }).seconds)
        : 0;
    return bSec - aSec;
  });

  const derivedAlerts: Array<{
    id: string;
    title: string;
    body: string;
    tab: string;
    contractId?: string;
    isPersisted?: boolean;
    isRead?: boolean;
  }> = [
    ...sortedNotifications.slice(0, 6).map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      tab:
        n.linkTab === 'cotizaciones'
          ? 'quotes'
          : n.linkTab || (n.type === 'contract' ? 'contracts' : 'quotes'),
      contractId: n.contractId,
      isPersisted: true,
      isRead: n.read,
    })),
    ...quotes
      .filter(
        (q) =>
          q.status === 'quoted' &&
          !notifications.some((n) => n.quoteId === q.id)
      )
      .slice(0, 3)
      .map((q) => ({
        id: `q-${q.id}`,
        title: `Nuevo precio de ${q.providerName}`,
        body: `${q.eventName} · ${formatMXN(q.proposedAmount || 0)}`,
        tab: 'quotes',
      })),
  ];

  const kpis = {
    myEventsCount: events.length,
    upcomingCount: upcomingEvents.length,
    budgetTotal: totalBudget,
    expensesTotal: totalSpentAllEvents,
    pendingQuotesCount: pendingQuotes.length,
    hiredCount: hiredQuotes.length,
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchMarketplace(searchQuery.trim(), 'all');
  };

  return (
    <div className="space-y-7">
      {errorMessage && (
        <ErrorBanner
          title="No pudimos actualizar todos tus datos"
          message={errorMessage}
          onRetry={onRetry}
          onDismiss={onDismissError}
        />
      )}

      {/* Top Section: Search + Hero Card + 6 Category Tiles */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          {!isPureProvider && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onNavigateTab('ai')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C81E2B] hover:underline whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Asistente FESTIVA
              </button>
            </div>
          )}

          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6E5A58]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Busca salón, DJ, banquete..."
              className="w-full min-h-[50px] rounded-2xl border border-[#E5D7D3] bg-white pl-11 pr-24 text-sm text-[#1F1112] placeholder:text-[#6E5A58] shadow-xs focus:border-[#C81E2B] focus:outline-none"
            />
            <button
              type="submit"
              className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] rounded-xl bg-[#C81E2B] px-3.5 text-xs font-semibold text-white hover:bg-[#A11520] transition-colors"
            >
              Buscar
            </button>
          </form>

          {/* Dual-role Segmented Toggle (Hidden for host-only users) */}
          {isDualRole && (
            <div className="grid grid-cols-2 rounded-2xl bg-[#F2EAE7] p-1">
              <button
                type="button"
                onClick={() => {
                  setRoleIntent('client');
                  onChangeRoleView?.('organizer');
                }}
                className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  roleIntent === 'client'
                    ? 'bg-[#2E7D32] text-white shadow-xs'
                    : 'text-[#1F1112]/75 hover:text-[#1F1112]'
                }`}
              >
                Quiero organizar
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleIntent('provider');
                  onChangeRoleView?.('provider');
                }}
                className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  roleIntent === 'provider'
                    ? 'bg-[#2E7D32] text-white shadow-xs'
                    : 'text-[#1F1112]/75 hover:text-[#1F1112]'
                }`}
              >
                Soy proveedor
              </button>
            </div>
          )}

          {/* Highlight Hero Card */}
          <FestivaHighlightSection
            kicker={!showProviderView ? 'TODO PARA TU FIESTA' : 'MODO PROVEEDOR'}
            title={
              !showProviderView
                ? 'Planea tu fiesta en un solo lugar'
                : 'Recibe solicitudes y clientes reales'
            }
          >
            <FestivaButton
              variant="leaf"
              size="lg"
              onClick={() => (!showProviderView ? onCreateEvent() : onNavigateTab('provider'))}
              className="w-full sm:w-auto border border-white/25"
            >
              {!showProviderView ? 'Crear mi fiesta' : 'Ir a mi portal de proveedor'}
            </FestivaButton>
          </FestivaHighlightSection>

          {/* ¿Qué necesitas? 6 Category Tiles */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#1F1112]">¿Qué necesitas?</h2>
              <button
                type="button"
                onClick={() => onSearchMarketplace('', 'all')}
                className="text-xs font-bold text-[#C81E2B] hover:underline"
              >
                Ver las 17 categorías →
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              {FEATURED_TILES.map((cat) => {
                const Icon = cat.icon;
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => onSearchMarketplace('', cat.slug)}
                    className="festiva-card-hover flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl p-3 text-center hover:bg-[#FDF1F2]"
                  >
                    <Icon className="h-6 w-6 text-[#C81E2B]" />
                    <span className="text-xs font-bold text-[#1F1112]">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Provider portal shortcut (only visible for provider accounts, hidden for hosts) */}
          {!isHostOnly && (
            <FestivaCard padding="sm" className="rounded-2xl flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#1F1112]">
                  Administra tu negocio
                </h3>
                <p className="mt-0.5 text-xs text-[#6E5A58]">
                  Edita paquetes, precios y responde solicitudes
                </p>
              </div>
              <FestivaButton
                variant="secondary"
                size="md"
                onClick={() => onNavigateTab('provider')}
                className="shrink-0"
              >
                Mi portal
              </FestivaButton>
            </FestivaCard>
          )}
        </div>

        {/* Right Column on Desktop: KPIs + Quick Accesses (+ Notifications only for provider mode) */}
        <aside className="lg:col-span-5 space-y-5">
          {showProviderView ? (
            <div className="grid grid-cols-2 gap-3">
              <FestivaStatCard
                label="Solicitudes recibidas"
                value={providerQuotesCount}
                icon={<FileText className="h-4 w-4 text-[#C81E2B]" />}
              />
              <FestivaStatCard
                label="Contratos digitales"
                value={contractsCount}
                valueTone="magenta"
                icon={<FileCheck2 className="h-4 w-4 text-[#2E7D32]" />}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-3">
              <FestivaStatCard
                label="Mis fiestas"
                value={kpis.myEventsCount}
                icon={<CalendarDays className="h-4 w-4 text-[#C81E2B]" />}
              />
              <FestivaStatCard
                label="Próximas"
                value={kpis.upcomingCount}
                icon={<Sparkles className="h-4 w-4 text-[#C81E2B]" />}
              />
              <FestivaStatCard
                label="Presupuesto"
                value={formatMXN(kpis.budgetTotal)}
                icon={<Wallet className="h-4 w-4 text-[#C81E2B]" />}
              />
              <FestivaStatCard
                label="Gastos"
                value={formatMXN(kpis.expensesTotal)}
                valueTone="magenta"
                icon={<Wallet className="h-4 w-4 text-[#1F1112]" />}
              />
              <FestivaStatCard
                label="Cotizaciones"
                value={kpis.pendingQuotesCount}
                icon={<FileText className="h-4 w-4 text-[#C81E2B]" />}
              />
              <FestivaStatCard
                label="Contratados"
                value={kpis.hiredCount}
                valueTone="success"
                icon={<Briefcase className="h-4 w-4 text-[#2E7D32]" />}
              />
            </div>
          )}

          {/* Notifications Panel (Visible for both organizers and providers; keeps saved history) */}
          <FestivaCard className="rounded-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5D7D3]">
              <h2 className="font-display text-base font-bold text-[#1F1112] flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#C81E2B]" />
                Notificaciones
              </h2>
              <span className="font-mono text-xs font-bold text-[#6E5A58] tabular-nums">
                {notifications.filter((n) => !n.read).length > 0
                  ? `${notifications.filter((n) => !n.read).length} nuevas`
                  : derivedAlerts.length}
              </span>
            </div>

            {derivedAlerts.length === 0 ? (
              <p className="mt-3.5 text-xs leading-relaxed text-[#6E5A58]">
                Todo al día. Aquí verás cotizaciones, contrataciones, aceptaciones y avisos de contrato.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[#E5D7D3]">
                {derivedAlerts.slice(0, 6).map((alert) => (
                  <li
                    key={alert.id}
                    className={`py-3 flex items-start justify-between gap-2 ${
                      alert.isRead ? 'opacity-70' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (alert.isPersisted && !alert.isRead) {
                          onMarkNotificationRead(alert.id);
                        }
                        if (alert.tab === 'contracts' && onOpenContracts) {
                          onOpenContracts(alert.contractId);
                        } else {
                          onNavigateTab(alert.tab);
                        }
                      }}
                      className="text-left flex-1 min-w-0"
                    >
                      <p className="text-xs font-bold text-[#1F1112] truncate flex items-center gap-1.5">
                        {!alert.isRead && (
                          <span className="inline-block h-2 w-2 rounded-full bg-[#C81E2B] shrink-0" />
                        )}
                        <span className="truncate">{alert.title}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-[#6E5A58] line-clamp-2">{alert.body}</p>
                    </button>
                    {alert.isPersisted && !alert.isRead && (
                      <button
                        type="button"
                        onClick={() => onMarkNotificationRead(alert.id)}
                        className="rounded-lg p-1.5 text-[#6E5A58] hover:bg-[#FDF1F2] hover:text-[#C81E2B] transition-colors shrink-0"
                        title="Marcar como leída"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </FestivaCard>

          {/* Quick Tools adapted to role */}
          <FestivaCard className="rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#1F1112]">
                {showProviderView ? 'Accesos de proveedor' : 'Herramientas de tu evento'}
              </h3>
              <FestivaMarkSVG className="h-8 w-8 shrink-0" />
            </div>
            {(showProviderView
              ? [
                  { tab: 'provider', icon: Briefcase, label: 'Solicitudes y mi negocio' },
                  { tab: 'marketplace', icon: Store, label: 'Ver directorio público' },
                  { tab: 'profile', icon: Users, label: 'Mi perfil comercial' },
                ]
              : [
                  { tab: 'invitations', icon: QrCode, label: 'Invitaciones y QR' },
                  { tab: 'budget', icon: Wallet, label: 'Dinero y pagos en MXN' },
                  { tab: 'quotes', icon: FileText, label: 'Comparar cotizaciones' },
                  { tab: 'ai', icon: Sparkles, label: 'Tu asistente FESTIVA' },
                ]
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() =>
                    item.tab === 'marketplace' ? onSearchMarketplace('', 'all') : onNavigateTab(item.tab)
                  }
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] px-3.5 py-2 text-xs font-bold text-[#1F1112] hover:border-[#C81E2B]/50 hover:bg-[#FDF1F2] transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#C81E2B] border border-[#E5D7D3] shrink-0">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#2E7D32] shrink-0" />
                </button>
              );
            })}
          </FestivaCard>
        </aside>
      </section>

      {/* Tus fiestas / Planes */}
      {(!isPureProvider || !showProviderView) && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-[#1F1112]">Tus próximas fiestas</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('events')}
              className="inline-flex min-h-[40px] items-center gap-1 text-xs font-bold text-[#C81E2B] hover:underline whitespace-nowrap shrink-0"
            >
              Ver Mis fiestas
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {!hasRealEvents ? (
            <EmptyState
              icon={CalendarDays}
              title="Todavía no tienes fiestas"
              description="¿Qué vamos a celebrar? Empieza un plan para organizar fechas, gastos, invitados e invitaciones con QR."
              actionLabel="Crear mi fiesta"
              onAction={() => onCreateEvent()}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {events.map((ev) => (
                <article
                  key={ev.id}
                  onClick={() => onSelectEvent(ev.id)}
                  className="festiva-card-hover group cursor-pointer overflow-hidden rounded-3xl"
                >
                  <div className="h-1.5 w-full bg-[#2E7D32]" aria-hidden="true" />
                  <div className="h-40 overflow-hidden bg-[#FAF7F5] flex items-center justify-center">
                    {ev.coverImage ? (
                      <img
                        src={ev.coverImage}
                        alt={ev.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FDF1F2] text-[#C81E2B] font-display font-bold text-xl border border-[#C81E2B]/20">
                        {ev.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <div className="p-5">
                    <p className="text-xs font-medium text-[#6E5A58] truncate">
                      {ev.category} · {STATUS_LABELS[ev.status]}
                    </p>
                    <h3 className="mt-1 text-base font-bold text-[#1F1112] truncate">{ev.name}</h3>
                    <div className="mt-3 space-y-1.5 text-xs text-[#6E5A58]">
                      <p className="flex items-center gap-1.5">
                        <CalendarDays className="h-3.5 w-3.5 text-[#C81E2B] shrink-0" />
                        <span>{formatDateEs(ev.date)}</span>
                        {ev.time && <span>· {ev.time} hrs</span>}
                      </p>
                      <p className="flex items-center gap-1.5 truncate">
                        <MapPin className="h-3.5 w-3.5 text-[#2E7D32] shrink-0" />
                        <span className="truncate">
                          {ev.location}
                          {ev.city ? `, ${ev.city}` : ''}
                        </span>
                      </p>
                      <div className="pt-3 flex items-center justify-between border-t border-[#E5D7D3] mt-3">
                        <span className="inline-flex items-center gap-1.5 tabular-nums text-[#6E5A58]">
                          <Users className="h-3.5 w-3.5" />
                          {ev.estimatedGuests} invitados
                        </span>
                        <span className="font-mono font-bold text-[#C81E2B] tabular-nums">
                          {formatMXN(ev.budget)}
                        </span>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Event Types Quick Start */}
      {!isPureProvider && (
        <FestivaCard padding="md" className="sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#1F1112]">¿Qué vamos a celebrar?</h2>
              <p className="text-xs text-[#6E5A58]">Elige un tipo de fiesta para empezar en segundos</p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <FestivaMarkSVG className="h-8 w-8 hidden sm:block" />
              <span className="font-mono text-xs font-semibold text-[#6E5A58] tabular-nums">{EVENT_CATEGORIES.length} tipos</span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {EVENT_CATEGORIES.map((category) => {
              const Icon = EVENT_CATEGORY_ICONS[category] || CalendarDays;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => onCreateEvent(category)}
                  className="group flex min-h-[46px] items-center gap-2.5 rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] px-3 py-2 text-left text-xs font-bold text-[#1F1112] hover:border-[#C81E2B]/50 hover:bg-[#FDF1F2] transition-colors"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#C81E2B] border border-[#E5D7D3] shrink-0">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate flex-1">{category}</span>
                </button>
              );
            })}
          </div>
        </FestivaCard>
      )}
    </div>
  );
};
