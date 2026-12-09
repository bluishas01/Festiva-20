import React from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { Bell, LogOut } from 'lucide-react';
import { FestivaLogo, FestivaMarkSVG } from '../ui/FestivaLogo';
import { PWAInstallButton } from '../ui/PWAControls';
import { NotificationPopover } from './NotificationPopover';
import type { AccountType, AppNotification, UserProfile } from '../../types/festiva';
import type { AppTab, PrimaryNavItem, ProviderSection, SecondaryNavItem } from './navigation';

interface AppSidebarProps {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  activeTab: AppTab;
  providerSection: ProviderSection;
  accountType?: AccountType;
  activeRoleView: 'organizer' | 'provider';
  isProviderMode: boolean;
  primaryNavItems: PrimaryNavItem[];
  secondaryNavItems: SecondaryNavItem[];
  notifications: AppNotification[];
  unreadNotifsCount: number;
  desktopNotifOpen: boolean;
  onToggleNotif: () => void;
  onCloseNotif: () => void;
  onOpenNotification: (n: AppNotification) => void;
  onMarkNotifRead: (notifId: string) => void;
  onSwitchRoleView: (role: 'organizer' | 'provider') => void;
  onSelectNavItem: (tab: AppTab, providerSection?: ProviderSection) => void;
  onLogout: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  user,
  profile,
  activeTab,
  providerSection,
  activeRoleView,
  isProviderMode,
  primaryNavItems,
  secondaryNavItems,
  notifications,
  unreadNotifsCount,
  desktopNotifOpen,
  onToggleNotif,
  onCloseNotif,
  onOpenNotification,
  onMarkNotifRead,
  onSwitchRoleView,
  onSelectNavItem,
  onLogout,
}) => {
  const isDualRole = profile?.accountType === 'both';

  return (
    <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-t-4 border-[#2E7D32] border-r border-[#E5D7D3] bg-white/95 backdrop-blur-md px-4 py-5 justify-between overflow-y-auto z-20">
      <div className="space-y-5">
        <div className="px-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectNavItem('dashboard')}
            className="text-left"
          >
            <FestivaLogo size="md" showTagline />
          </button>
          {user && (
            <button
              type="button"
              onClick={onToggleNotif}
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
          <NotificationPopover
            variant="desktop"
            notifications={notifications}
            isProviderMode={isProviderMode}
            onClose={onCloseNotif}
            onOpenNotification={onOpenNotification}
            onMarkRead={onMarkNotifRead}
            onViewAll={() => onSelectNavItem(isProviderMode ? 'provider' : 'quotes')}
          />
        )}

        {isDualRole && (
          <div className="grid grid-cols-2 rounded-xl bg-[#F2EAE7] p-1 text-xs">
            <button
              type="button"
              onClick={() => onSwitchRoleView('organizer')}
              className={`min-h-[34px] rounded-lg font-bold transition-colors ${
                activeRoleView === 'organizer'
                  ? 'bg-[#2E7D32] text-white shadow-xs'
                  : 'text-[#6E5A58] hover:text-[#1F1112]'
              }`}
            >
              Organizador
            </button>
            <button
              type="button"
              onClick={() => onSwitchRoleView('provider')}
              className={`min-h-[34px] rounded-lg font-bold transition-colors ${
                activeRoleView === 'provider'
                  ? 'bg-[#2E7D32] text-white shadow-xs'
                  : 'text-[#6E5A58] hover:text-[#1F1112]'
              }`}
            >
              Proveedor
            </button>
          </div>
        )}

        <nav className="space-y-1" aria-label="Navegación principal">
          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.id === 'provider'
                ? activeTab === 'provider' && providerSection === 'business'
                : activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  onSelectNavItem(item.id, item.id === 'provider' ? 'business' : undefined)
                }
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
            {isProviderMode ? 'Gestión comercial' : 'Herramientas'}
          </p>
          <nav className="space-y-1" aria-label="Herramientas secundarias">
            {secondaryNavItems.map((item) => {
              const Icon = item.icon;
              const active = item.providerSection
                ? activeTab === 'provider' && providerSection === item.providerSection
                : activeTab === item.id;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectNavItem(item.id, item.providerSection)}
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
        <div className="flex items-center justify-center py-0.5 opacity-80">
          <FestivaMarkSVG className="h-7 w-7" />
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
              onClick={onLogout}
              className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-[#C81E2B] hover:bg-[#FDF1F2] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </button>
          </>
        )}
      </div>
    </aside>
  );
};
