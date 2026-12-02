import React, { useState } from 'react';
import {
  Bell,
  Search,
  Home,
  Music,
  Utensils,
  MapPin,
  CakeSlice,
  Camera,
  CalendarDays,
  User,
  QrCode,
  Sparkles,
  Store,
  Wallet,
  ArrowRight,
  X,
} from 'lucide-react';
import { PWAInstallButton } from './PWAControls';
import { FestivaLogo, FestivaMonogram } from './FestivaLogo';
import {
  DEMO_PROVIDERS,
  formatMXN,
  getCategoryName,
  type AccountType,
  type ProviderProfile,
} from '../types/festiva';

interface LandingViewProps {
  onOpenAuth: (mode: 'login' | 'register', accountType?: AccountType) => void;
  onExploreMarketplace: (initialQuery?: string, initialCategory?: string) => void;
  onExploreDemoWorkspace?: () => void;
  approvedProviders: ProviderProfile[];
}

const FEATURED_CATEGORIES: Array<{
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

export const LandingView: React.FC<LandingViewProps> = ({
  onOpenAuth,
  onExploreMarketplace,
  onExploreDemoWorkspace,
  approvedProviders,
}) => {
  const [roleIntent, setRoleIntent] = useState<'client' | 'provider'>('client');
  const [searchQuery, setSearchQuery] = useState('');
  const [showBellInfo, setShowBellInfo] = useState(false);

  const realApproved = approvedProviders.filter((p) => !p.isDemo);
  const showcaseList = realApproved.length > 0 ? realApproved.slice(0, 4) : DEMO_PROVIDERS;
  const showingDemo = realApproved.length === 0;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onExploreMarketplace(searchQuery.trim(), 'all');
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#0F0F12] pb-24 lg:pb-0">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-[#F5F5F7]/95 backdrop-blur-md pt-safe">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 h-14 sm:h-16">
          <a href="#inicio" className="shrink-0">
            <FestivaLogo size="md" />
          </a>

          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#6B7280]">
            <button
              type="button"
              onClick={() => onExploreMarketplace()}
              className="hover:text-[#0F0F12] transition-colors whitespace-nowrap shrink-0"
            >
              Explorar
            </button>
            {onExploreDemoWorkspace && (
              <button
                type="button"
                onClick={onExploreDemoWorkspace}
                className="hover:text-[#0F0F12] transition-colors whitespace-nowrap shrink-0"
              >
                Mis fiestas
              </button>
            )}
            <a href="#herramientas" className="hover:text-[#0F0F12] transition-colors whitespace-nowrap shrink-0">
              Qué incluye
            </a>
          </nav>

          <div className="relative flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton variant="compact" />
            </div>
            <button
              type="button"
              onClick={() => setShowBellInfo((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#0F0F12] shadow-xs hover:bg-[#EAECEF] transition-colors"
              aria-label="Notificaciones"
            >
              <Bell className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hidden sm:inline-flex min-h-[40px] items-center justify-center rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-4 py-1.5 text-xs font-semibold text-[#0F0F12] hover:bg-[#0F0F12] hover:text-white transition-colors whitespace-nowrap"
            >
              Inicia sesión
            </button>

            {showBellInfo && (
              <div className="absolute right-0 top-12 z-40 w-72 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-xl">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#0F0F12]">Notificaciones</p>
                  <button
                    type="button"
                    onClick={() => setShowBellInfo(false)}
                    className="rounded-lg p-1 text-[#6B7280] hover:text-[#0F0F12]"
                    aria-label="Cerrar"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2 text-xs text-[#6B7280] leading-relaxed">
                  Entra a tu cuenta para recibir avisos en vivo cuando los proveedores te manden precios o tus invitados confirmen asistencia.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowBellInfo(false);
                    onOpenAuth('login');
                  }}
                  className="mt-3 w-full min-h-[38px] rounded-xl bg-[#D90479] text-xs font-semibold text-white hover:bg-[#B80366]"
                >
                  Iniciar sesión
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main id="inicio" className="mx-auto max-w-6xl px-4 sm:px-6 pt-4 pb-12 space-y-8">
        {/* Page 1 Mobile-First Core Stack + Desktop Responsive Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            {/* Search input */}
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9CA3AF]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Busca salón, DJ, banquete..."
                className="w-full min-h-[50px] rounded-2xl border border-[#E5E7EB] bg-white pl-11 pr-24 text-sm text-[#0F0F12] placeholder:text-[#9CA3AF] shadow-xs focus:border-[#D90479] focus:outline-none"
              />
              <button
                type="submit"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] rounded-xl bg-[#0F0F12] px-3.5 text-xs font-semibold text-white hover:bg-[#27272F] transition-colors"
              >
                Buscar
              </button>
            </form>

            {/* Role Switcher */}
            <div className="grid grid-cols-2 rounded-2xl bg-[#EAECEF] p-1">
              <button
                type="button"
                onClick={() => setRoleIntent('client')}
                className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  roleIntent === 'client'
                    ? 'bg-[#0F0F12] text-white shadow-xs'
                    : 'text-[#0F0F12]/75 hover:text-[#0F0F12]'
                }`}
              >
                Quiero organizar
              </button>
              <button
                type="button"
                onClick={() => setRoleIntent('provider')}
                className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  roleIntent === 'provider'
                    ? 'bg-[#0F0F12] text-white shadow-xs'
                    : 'text-[#0F0F12]/75 hover:text-[#0F0F12]'
                }`}
              >
                Soy proveedor
              </button>
            </div>

            {/* Obsidian Hero Card */}
            <div className="rounded-3xl bg-[#0F0F12] p-6 sm:p-8 text-white shadow-lg">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                {roleIntent === 'client' ? 'TODO PARA TU FIESTA' : 'OFRECE TUS SERVICIOS'}
              </p>
              <h1 className="mt-2 font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-[1.12]">
                {roleIntent === 'client'
                  ? 'Planea tu fiesta en un solo lugar'
                  : 'Recibe clientes que ya están planeando'}
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-[#A1A1AA] max-w-lg">
                {roleIntent === 'client'
                  ? 'Tú imagina. Nosotros te ayudamos a organizarlo. Presupuesto en MXN, invitados, QR y proveedores en Guanajuato y México.'
                  : 'Muestra tus paquetes en MXN, bloquea fechas ocupadas y responde solicitudes reales sin costo inicial.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    onOpenAuth('register', roleIntent === 'provider' ? 'provider' : 'client')
                  }
                  className="inline-flex min-h-[48px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-2xl bg-[#D90479] px-7 py-3 text-sm font-bold text-white hover:bg-[#B80366] transition-colors whitespace-nowrap"
                >
                  {roleIntent === 'client' ? 'Crear mi fiesta' : 'Registrar mi negocio'}
                </button>
                {onExploreDemoWorkspace && roleIntent === 'client' && (
                  <button
                    type="button"
                    onClick={onExploreDemoWorkspace}
                    className="inline-flex min-h-[48px] items-center justify-center rounded-2xl border border-white/20 bg-white/10 px-5 py-3 text-xs sm:text-sm font-semibold text-white hover:bg-white/15 transition-colors whitespace-nowrap"
                  >
                    Ver ejemplo
                  </button>
                )}
              </div>
            </div>

            {/* ¿Qué necesitas? 6 Category Tiles */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#0F0F12]">¿Qué necesitas?</h2>
                <button
                  type="button"
                  onClick={() => onExploreMarketplace()}
                  className="text-xs font-semibold text-[#D90479] hover:underline"
                >
                  Ver las 17 categorías →
                </button>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 xl:grid-cols-6 gap-3">
                {FEATURED_CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  return (
                    <button
                      key={cat.slug}
                      type="button"
                      onClick={() => onExploreMarketplace('', cat.slug)}
                      className="festiva-card-hover flex min-h-[96px] flex-col items-center justify-center gap-2.5 rounded-2xl p-3 text-center"
                    >
                      <Icon className="h-6 w-6 text-[#D90479]" />
                      <span className="text-xs font-bold text-[#0F0F12]">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Provider White Card */}
            <div className="festiva-card flex items-center justify-between gap-4 rounded-2xl p-4 sm:p-5">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#0F0F12]">¿Ofreces servicios?</h3>
                <p className="mt-0.5 text-xs text-[#6B7280]">Regístrate como proveedor</p>
              </div>
              <button
                type="button"
                onClick={() => onOpenAuth('register', 'provider')}
                className="min-h-[42px] rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-5 py-2 text-xs sm:text-sm font-bold text-[#0F0F12] hover:bg-[#0F0F12] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Registrarme
              </button>
            </div>
          </div>

          {/* Desktop Right Showcase Column */}
          <aside id="herramientas" className="lg:col-span-5 space-y-5">
            <div className="festiva-card overflow-hidden rounded-3xl">
              <div className="relative h-56 sm:h-64 bg-[#0F0F12]">
                <img
                  src="/src/assets/images/festiva_hero_garden_1795774237814.jpg"
                  alt="Celebración organizada con FESTIVA"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover opacity-90"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0F0F12]/90 via-[#0F0F12]/25 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 text-white">
                  <p className="text-xs font-medium text-white/80">Acámbaro, Guanajuato y todo México</p>
                  <p className="mt-1 font-display text-lg font-bold leading-snug">
                    Todo para tu evento, sin complicarte.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 p-4">
                {[
                  { icon: CalendarDays, title: 'Planes y tareas', sub: 'Fechas y horarios' },
                  { icon: Wallet, title: 'Cuentas en MXN', sub: 'Anticipos y saldos' },
                  { icon: QrCode, title: 'Invitaciones QR', sub: 'WhatsApp y RSVP' },
                  { icon: Sparkles, title: 'Asistente FESTIVA', sub: 'Calcula comida y gastos' },
                ].map((f) => {
                  const Icon = f.icon;
                  return (
                    <div key={f.title} className="rounded-2xl bg-[#F5F5F7] p-3">
                      <Icon className="h-4 w-4 text-[#D90479]" />
                      <p className="mt-2 text-xs font-bold text-[#0F0F12]">{f.title}</p>
                      <p className="text-[11px] text-[#6B7280]">{f.sub}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Compact Provider List Preview matching Page 3 cards */}
            <div className="festiva-card rounded-3xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0F0F12]">
                    {showingDemo ? 'Ideas de muestra' : 'Proveedores verificados'}
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    {showingDemo
                      ? 'Ejemplos ilustrativos mientras se suman más negocios locales.'
                      : 'Listos para mandarte cotización en MXN.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onExploreMarketplace()}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#D90479] hover:underline whitespace-nowrap"
                >
                  Explorar
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-2.5">
                {showcaseList.slice(0, 3).map((prov) => (
                  <div
                    key={prov.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7]/60 p-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FestivaMonogram size="sm" shape="square" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0F0F12] truncate">{prov.businessName}</p>
                        <p className="text-[11px] text-[#6B7280] truncate">
                          {getCategoryName(prov.categoryId)} · {prov.city}
                        </p>
                        <p className="text-xs font-bold text-[#0F0F12] tabular-nums">
                          Desde {formatMXN(prov.priceFrom)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onExploreMarketplace(prov.businessName)}
                      className="min-h-[36px] rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-3.5 text-xs font-bold text-[#0F0F12] hover:bg-[#0F0F12] hover:text-white transition-colors shrink-0"
                    >
                      Ver
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </section>
      </main>

      <footer className="hidden lg:block border-t border-[#E5E7EB] bg-white py-6">
        <div className="mx-auto max-w-6xl px-6 flex items-center justify-between gap-4 text-xs text-[#6B7280]">
          <div className="flex items-center gap-2.5">
            <FestivaLogo size="sm" />
            <span>·</span>
            <span>Tú imagina. Nosotros te ayudamos a organizarlo. · Acámbaro, Guanajuato</span>
          </div>
          <div className="flex items-center gap-5 font-semibold text-[#0F0F12]">
            <button type="button" onClick={() => onExploreMarketplace()} className="hover:text-[#D90479]">
              Explorar
            </button>
            <button type="button" onClick={() => onOpenAuth('login')} className="hover:text-[#D90479]">
              Iniciar sesión
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile 4-tab Bottom Bar matching Page 1 */}
      <nav
        aria-label="Navegación móvil"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex min-h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#D90479]"
        >
          <Home className="h-5 w-5" />
          <span>Inicio</span>
        </button>
        <button
          type="button"
          onClick={() => onExploreMarketplace()}
          className="flex min-h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#6B7280] hover:text-[#0F0F12]"
        >
          <Store className="h-5 w-5" />
          <span>Explorar</span>
        </button>
        <button
          type="button"
          onClick={() => (onExploreDemoWorkspace ? onExploreDemoWorkspace() : onOpenAuth('register'))}
          className="flex min-h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#6B7280] hover:text-[#0F0F12]"
        >
          <CalendarDays className="h-5 w-5" />
          <span>Mis fiestas</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenAuth('login')}
          className="flex min-h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#6B7280] hover:text-[#0F0F12]"
        >
          <User className="h-5 w-5" />
          <span>Perfil</span>
        </button>
      </nav>
    </div>
  );
};
