import React from 'react';
import { CalendarDays, Camera, Edit3, MapPin, Trash2, Users, Wallet } from 'lucide-react';
import {
  formatDateEs,
  formatMXN,
  type EventExpense,
  type EventStatus,
  type EventTask,
  type FestivaEvent,
} from '../../types/festiva';
import { FestivaButton, FestivaCard } from '../ui/FestivaUI';

interface EventOverviewPanelProps {
  selectedEvent: FestivaEvent;
  statusLabels: Record<EventStatus, string>;
  confirmedSeats: number;
  uploadingCover: boolean;
  deletingEvent?: boolean;
  onTriggerCoverUpload: () => void;
  onEditEvent: (ev: FestivaEvent) => void;
  onDeleteEvent: (evId: string) => void;
  calYearMonth: string;
  onChangeCalYearMonth: (ym: string) => void;
  calendarDays: Array<{ day: number | null; iso: string }>;
  tasks: EventTask[];
  expenses: EventExpense[];
}

export const EventOverviewPanel: React.FC<EventOverviewPanelProps> = ({
  selectedEvent,
  statusLabels,
  confirmedSeats,
  uploadingCover,
  deletingEvent = false,
  onTriggerCoverUpload,
  onEditEvent,
  onDeleteEvent,
  calYearMonth,
  onChangeCalYearMonth,
  calendarDays,
  tasks,
  expenses,
}) => {
  const [confirmingDelete, setConfirmingDelete] = React.useState(false);

  React.useEffect(() => {
    setConfirmingDelete(false);
  }, [selectedEvent.id]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 space-y-4">
        <FestivaCard padding="none" className="overflow-hidden">
          <div className="relative h-44 bg-[#FDF1F2] group overflow-hidden flex items-center justify-center">
            {selectedEvent.coverImage ? (
              <img
                src={selectedEvent.coverImage}
                alt={selectedEvent.name}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="text-center p-4 space-y-1">
                <Camera className="mx-auto h-8 w-8 text-[#C81E2B]/60" />
                <p className="text-xs font-bold text-[#1F1112]">Sin fotografía de portada</p>
                <p className="text-[11px] text-[#6E5A58]">Sube tu propia foto del evento</p>
              </div>
            )}
            <button
              type="button"
              onClick={onTriggerCoverUpload}
              disabled={uploadingCover}
              className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-xl border border-white/40 bg-black/65 px-3 py-1.5 text-xs font-semibold text-white shadow-md backdrop-blur-xs hover:bg-black/80 transition-colors"
            >
              <Camera className="h-3.5 w-3.5" />
              {uploadingCover ? 'Subiendo...' : selectedEvent.coverImage ? 'Cambiar foto' : 'Subir foto'}
            </button>
          </div>

          <div className="p-5 space-y-3">
            <p className="text-xs text-[#6E5A58]">
              {selectedEvent.category} · {statusLabels[selectedEvent.status]}
            </p>
            <h2 className="font-display text-xl font-extrabold text-[#1F1112]">{selectedEvent.name}</h2>
            {selectedEvent.description && (
              <p className="text-xs leading-relaxed text-[#6E5A58]">{selectedEvent.description}</p>
            )}
            <div className="space-y-1.5 pt-2 border-t border-[#E5D7D3] text-xs text-[#6E5A58]">
              <p className="flex items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5 text-[#C81E2B]" />
                <span>{formatDateEs(selectedEvent.date)} {selectedEvent.time ? `· ${selectedEvent.time} hrs` : ''}</span>
              </p>
              <p className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-[#C81E2B]" />
                <span>{selectedEvent.location}{selectedEvent.city ? `, ${selectedEvent.city}` : ''}</span>
              </p>
              <p className="flex items-center gap-2 tabular-nums">
                <Users className="h-3.5 w-3.5 text-[#C81E2B]" />
                <span>{selectedEvent.estimatedGuests} estimados · {confirmedSeats} lugares confirmados</span>
              </p>
              <p className="flex items-center gap-2 font-mono tabular-nums text-[#1F1112]">
                <Wallet className="h-3.5 w-3.5 text-[#C81E2B]" />
                <span>Presupuesto: {formatMXN(selectedEvent.budget)}</span>
              </p>
            </div>

            {!confirmingDelete ? (
              <div className="pt-3 flex items-center gap-2">
                <FestivaButton
                  variant="secondary"
                  size="sm"
                  onClick={() => onEditEvent(selectedEvent)}
                  className="flex-1"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Editar evento
                </FestivaButton>
                <FestivaButton
                  variant="danger"
                  size="sm"
                  disabled={deletingEvent}
                  onClick={() => setConfirmingDelete(true)}
                  aria-label="Eliminar evento"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </FestivaButton>
              </div>
            ) : (
              <div className="pt-3 rounded-2xl border border-red-200 bg-red-50 p-3 space-y-2">
                <p className="text-xs font-semibold text-red-900">
                  ¿Eliminar "{selectedEvent.name}" junto con sus tareas, gastos, invitados e invitación?
                </p>
                <div className="flex items-center gap-2">
                  <FestivaButton
                    variant="ghost"
                    size="sm"
                    disabled={deletingEvent}
                    onClick={() => setConfirmingDelete(false)}
                    className="flex-1"
                  >
                    Cancelar
                  </FestivaButton>
                  <FestivaButton
                    variant="danger"
                    size="sm"
                    disabled={deletingEvent}
                    onClick={() => {
                      setConfirmingDelete(false);
                      onDeleteEvent(selectedEvent.id);
                    }}
                    className="flex-1"
                  >
                    {deletingEvent ? 'Eliminando...' : 'Confirmar'}
                  </FestivaButton>
                </div>
              </div>
            )}
          </div>
        </FestivaCard>
      </div>

      <div className="lg:col-span-7 space-y-4">
        <FestivaCard>
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E5D7D3]">
            <div>
              <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Calendario del evento</h3>
              <p className="text-xs text-[#6E5A58]">Fecha principal, tareas programadas y vencimientos de pagos</p>
            </div>
            <input
              type="month"
              value={calYearMonth}
              onChange={(e) => onChangeCalYearMonth(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#E5D7D3] px-2.5 text-xs font-mono text-[#1F1112] focus:border-[#C81E2B] focus:outline-none"
            />
          </div>

          <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#6E5A58]">
            {['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {calendarDays.map((cell, idx) => {
              if (!cell.day) return <div key={`empty-${idx}`} className="h-12" />;
              const isEventDay = cell.iso === selectedEvent.date;
              const dayTasks = tasks.filter((t) => t.dueDate === cell.iso && !t.completed);
              const dayPayments = expenses.filter((ex) => ex.dueDate === cell.iso && ex.status !== 'paid');
              return (
                <div
                  key={cell.iso}
                  className={`h-14 rounded-lg border p-1.5 text-left transition-colors ${
                    isEventDay
                      ? 'border-[#C81E2B] bg-[#FDF1F2] text-[#C81E2B]'
                      : 'border-[#E5D7D3]/80 bg-[#FAF7F5]'
                  }`}
                >
                  <span className="font-mono text-xs font-semibold tabular-nums">{cell.day}</span>
                  {isEventDay && <p className="text-[10px] font-semibold truncate">Día evento</p>}
                  {!isEventDay && dayTasks.length > 0 && (
                    <p className="text-[10px] text-[#1F1112] truncate">{dayTasks.length} tarea</p>
                  )}
                  {!isEventDay && dayPayments.length > 0 && (
                    <p className="text-[10px] text-amber-800 truncate">Pago</p>
                  )}
                </div>
              );
            })}
          </div>
        </FestivaCard>

        <FestivaCard>
          <h3 className="text-sm font-bold text-[#1F1112]">Recordatorios próximos</h3>
          <div className="mt-3 space-y-2 text-xs">
            {tasks.filter((t) => !t.completed).slice(0, 4).map((t) => (
              <div key={t.id} className="flex items-center justify-between border-b border-[#E5D7D3] pb-2">
                <span className="text-[#1F1112]">{t.title}</span>
                <span className="font-mono text-[#6E5A58]">{t.dueDate ? formatDateEs(t.dueDate) : 'Sin fecha'}</span>
              </div>
            ))}
            {tasks.filter((t) => !t.completed).length === 0 && (
              <p className="text-[#6E5A58]">No hay tareas pendientes registradas para este evento.</p>
            )}
          </div>
        </FestivaCard>
      </div>
    </div>
  );
};
