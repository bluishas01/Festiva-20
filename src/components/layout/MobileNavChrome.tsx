import React from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { Bell, LogIn, LogOut, Menu, X } from 'lucide-react';
import { FestivaLogo } from '../ui/FestivaLogo';
import { FestivaButton } from '../ui/FestivaUI';
import { PWAInstallButton } from '../ui/PWAControls';
import { NotificationPopover } from './NotificationPopover';
import type { AppNotification, UserProfile } from '../../types/festiva';
import type { AppTab, PrimaryNavItem, ProviderSection, SecondaryNavItem } from './navigation';

interface MobileHeaderProps {
  user: FirebaseUser | null;
  isProviderMode: boolean;
  notifications: AppNotification[];
  unreadNotifsCount: number;
  mobileNotifOpen: boolean;
  onToggleNotif: () => void;
  onCloseNotif: () => void;
  onOpenMenu: () => void;
  onGoHome: () => void;
  onOpenNotification: (n: AppNotification) => void;
  onMarkNotifRead: (notifId: string) => void;
  onViewAllNotifs: () => void;
}

export const MobileHeader: React.FC<MobileHeaderProps> = ({
  user,
  isProviderMode,
  notifications,
  unreadNotifsCount,
  mobileNotifOpen,
  onToggleNotif,
  onCloseNotif,
  onOpenMenu,
  onGoHome,
  onOpenNotification,
  onMarkNotifRead,
  onViewAllNotifs,
}) => {
  return (
    <header className="no-print sticky top-0 z-30 flex lg:hidden min-h-[56px] items-center justify-between border-t-4 border-[#2E7D32] border-b border-[#E5D7D3] bg-white/95 px-4 pt-safe backdrop-blur-md">
      <button
        type="button"
        onClick={onGoHome}
        className="text-left whitespace-nowrap shrink-0"
      >
        <FestivaLogo size="sm" />
      </button>
      <div className="relative flex items-center gap-2">
        <PWAInstallButton variant="compact" />
        {user && (
          <button
            type="button"
            onClick={onToggleNotif}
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
          onClick={onOpenMenu}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E5D7D3] bg-white text-[#1F1112] shadow-[0_1px_2px_rgba(110,18,25,0.04)] hover:bg-[#FDF1F2] transition-colors"
          aria-label="Abrir herramientas"
        >
          <Menu className="h-4 w-4" />
        </button>

        {user && mobileNotifOpen && (
          <NotificationPopover
            variant="mobile"
            notifications={notifications}
            isProviderMode={isProviderMode}
            onClose={onCloseNotif}
            onOpenNotification={onOpenNotification}
            onMarkRead={onMarkNotifRead}
            onViewAll={onViewAllNotifs}
          />
        )}
      </div>
    </header>
  );
};

interface MobileToolsSheetProps {
  isOpen: boolean;
  user: FirebaseUser | null;
  profile: UserProfile | null;
  activeTab: AppTab;
  providerSection: ProviderSection;
  activeRoleView: 'organizer' | 'provider';
  primaryNavItems: PrimaryNavItem[];
  secondaryNavItems: SecondaryNavItem[];
  onClose: () => void;
  onSwitchRoleView: (role: 'organizer' | 'provider') => void;
  onSelectNavItem: (tab: AppTab, providerSection?: ProviderSection) => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export const MobileToolsSheet: React.FC<MobileToolsSheetProps> = ({
  isOpen,
  user,
  profile,
  activeTab,
  providerSection,
  activeRoleView,
  primaryNavItems,
  secondaryNavItems,
  onClose,
  onSwitchRoleView,
  onSelectNavItem,
  onOpenAuth,
  onLogout,
}) => {
  if (!isOpen) return null;
  const isDualRole = profile?.accountType === 'both';

  const combinedItems: Array<{
    uniqueKey: string;
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    providerSection?: ProviderSection;
    active: boolean;
  }> = [
    ...primaryNavItems.map((item) => ({
      uniqueKey: `primary-${item.id}`,
      id: item.id,
      label: item.label,
      icon: item.icon,
      providerSection: item.id === 'provider' ? ('business' as ProviderSection) : undefined,
      active:
        item.id === 'provider'
          ? activeTab === 'provider' && providerSection === 'business'
          : activeTab === item.id,
    })),
    ...secondaryNavItems.map((item) => ({
      uniqueKey: item.key,
      id: item.id,
      label: item.label,
      icon: item.icon,
      providerSection: item.providerSection,
      active: item.providerSection
        ? activeTab === 'provider' && providerSection === item.providerSection
        : activeTab === item.id,
    })),
  ];

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-[#1F1112]/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="overflow-hidden rounded-t-3xl border-t-4 border-[#2E7D32] bg-white px-5 pt-3 pb-8 pb-safe max-h-[84vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#E5D7D3]" />
        <div className="flex items-center justify-between pb-3 border-b border-[#E5D7D3]">
          <div>
            <FestivaLogo size="sm" />
            <p className="mt-1 text-xs text-[#6E5A58]">{user?.email || ''}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#6E5A58] hover:bg-[#FAF7F5] hover:text-[#1F1112]"
            aria-label="Cerrar menú"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {isDualRole && (
          <div className="mt-3 grid grid-cols-2 rounded-xl bg-[#F2EAE7] p-1 text-xs">
            <button
              type="button"
              onClick={() => onSwitchRoleView('organizer')}
              className={`min-h-[36px] rounded-lg font-bold transition-colors ${
                activeRoleView === 'organizer' ? 'bg-[#2E7D32] text-white shadow-xs' : 'text-[#6E5A58]'
              }`}
            >
              Modo Organizador
            </button>
            <button
              type="button"
              onClick={() => onSwitchRoleView('provider')}
              className={`min-h-[36px] rounded-lg font-bold transition-colors ${
                activeRoleView === 'provider' ? 'bg-[#2E7D32] text-white shadow-xs' : 'text-[#6E5A58]'
              }`}
            >
              Modo Proveedor
            </button>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {combinedItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.uniqueKey}
                type="button"
                onClick={() => onSelectNavItem(item.id, item.providerSection)}
                className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                  item.active
                    ? 'border-[#C81E2B] bg-[#FDF1F2] text-[#1F1112]'
                    : 'border-[#E5D7D3] bg-[#FAF7F5] text-[#1F1112]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${item.active ? 'text-[#C81E2B]' : 'text-[#6E5A58]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 pt-4 border-t border-[#E5D7D3]">
          {user ? (
            <button
              type="button"
              onClick={onLogout}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#C81E2B]/30 bg-[#FDF1F2] px-4 py-2 text-xs font-bold text-[#C81E2B]"
            >
              <LogOut className="h-4 w-4" />
              Cerrar sesión
            </button>
          ) : (
            <FestivaButton
              variant="primary"
              onClick={() => {
                onClose();
                onOpenAuth();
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
  );
};

interface MobileBottomNavProps {
  tabs: Array<{
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    isActive: boolean;
  }>;
  onSelectTab: (tab: AppTab) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ tabs, onSelectTab }) => {
  return (
    <nav
      aria-label="Navegación móvil"
      className="no-print fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-[#E5D7D3] bg-white/95 backdrop-blur-md pb-safe lg:hidden"
    >
      {tabs.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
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
  );
};
