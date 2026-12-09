import React from 'react';
import { X } from 'lucide-react';
import type { AppNotification } from '../../types/festiva';

interface NotificationPopoverProps {
  notifications: AppNotification[];
  variant: 'desktop' | 'mobile';
  isProviderMode: boolean;
  onClose: () => void;
  onOpenNotification: (n: AppNotification) => void;
  onMarkRead: (notifId: string) => void;
  onViewAll: () => void;
}

export const NotificationPopover: React.FC<NotificationPopoverProps> = ({
  notifications,
  variant,
  isProviderMode,
  onClose,
  onOpenNotification,
  onMarkRead,
  onViewAll,
}) => {
  if (variant === 'desktop') {
    return (
      <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3 space-y-2 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#E5D7D3] pb-1.5">
          <p className="text-xs font-bold text-[#1F1112]">
            Notificaciones ({notifications.length})
          </p>
          <button
            type="button"
            onClick={onClose}
            className="text-[#6E5A58] hover:text-[#1F1112]"
            aria-label="Cerrar notificaciones"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {notifications.length === 0 ? (
          <p className="text-[11px] text-[#6E5A58] py-1">
            Sin notificaciones por ahora. Aquí verás cotizaciones, contrataciones y contratos.
          </p>
        ) : (
          <ul className="max-h-64 overflow-y-auto divide-y divide-[#E5D7D3] text-[11px]">
            {notifications.slice(0, 12).map((n) => (
              <li
                key={n.id}
                className={`py-2 flex items-start justify-between gap-2 ${
                  n.read ? 'opacity-70' : 'bg-white/80 rounded-lg px-1.5'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpenNotification(n)}
                  className="text-left flex-1 min-w-0"
                >
                  <p className="font-bold text-[#1F1112] leading-snug">{n.title}</p>
                  <p className="text-[#6E5A58] leading-snug line-clamp-2">{n.body}</p>
                </button>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(n.id)}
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
    );
  }

  return (
    <div className="absolute right-0 top-12 z-40 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#E5D7D3] bg-white shadow-xl">
      <div className="h-1.5 w-full festiva-leaf-ribbon" aria-hidden="true" />
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between border-b border-[#E5D7D3] pb-2">
          <p className="text-xs font-bold text-[#1F1112]">Notificaciones ({notifications.length})</p>
          <button
            type="button"
            onClick={onClose}
            className="text-[#6E5A58] hover:text-[#1F1112]"
            aria-label="Cerrar notificaciones"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {notifications.length === 0 ? (
          <p className="text-xs text-[#6E5A58] py-2">
            No tienes notificaciones nuevas. Aquí verás cotizaciones, contrataciones y contratos.
          </p>
        ) : (
          <ul className="max-h-64 overflow-y-auto divide-y divide-[#E5D7D3] text-xs">
            {notifications.slice(0, 12).map((n) => (
              <li key={n.id} className={`py-2 flex items-start justify-between gap-2 ${n.read ? 'opacity-70' : ''}`}>
                <button
                  type="button"
                  onClick={() => onOpenNotification(n)}
                  className="text-left flex-1 min-w-0"
                >
                  <p className="font-semibold text-[#1F1112]">{n.title}</p>
                  <p className="text-[#6E5A58] line-clamp-2">{n.body}</p>
                </button>
                {!n.read ? (
                  <button
                    type="button"
                    onClick={() => onMarkRead(n.id)}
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
          onClick={onViewAll}
          className="w-full rounded-xl bg-[#C81E2B] py-2 text-xs font-bold text-white hover:bg-[#A11520]"
        >
          {isProviderMode ? 'Ir a Mi portal' : 'Ver mis cotizaciones'}
        </button>
      </div>
    </div>
  );
};
