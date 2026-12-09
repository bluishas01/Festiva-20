import React from 'react';
import { Download, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'full' }> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  if (isInstalled || !isInstallable) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={install}
      className={
        variant === 'full'
          ? 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-[#C81E2B] bg-white px-4 py-2 text-xs font-bold text-[#9E1420] hover:bg-[#C81E2B] hover:text-white transition-colors whitespace-nowrap shrink-0'
          : 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#E5D7D3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1F1112] hover:bg-[#FDF1F2] transition-colors whitespace-nowrap shrink-0'
      }
    >
      <Download className="h-3.5 w-3.5 text-[#C81E2B]" />
      Instalar app
    </button>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-sm lg:bottom-4">
      <WifiOff className="h-3.5 w-3.5 text-amber-700 shrink-0" />
      <span>Sin internet — Viendo lo guardado en tu teléfono</span>
    </div>
  );
};
