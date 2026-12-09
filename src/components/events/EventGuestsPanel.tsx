import React from 'react';
import { Download, Trash2 } from 'lucide-react';
import type { EventGuest, EventTable } from '../../types/festiva';
import {
  FestivaButton,
  FestivaCard,
  FestivaStatCard,
  festivaInputClass,
} from '../ui/FestivaUI';

interface EventGuestsPanelProps {
  guests: EventGuest[];
  tables: EventTable[];
  confirmedSeats: number;
  pendingGuestsCount: number;
  guestName: string;
  guestPhone: string;
  guestGroup: string;
  guestCompanions: number;
  tableName: string;
  tableCapacity: number;
  tableZone: string;
  savingGuest?: boolean;
  busyGuestId?: string | null;
  savingTable?: boolean;
  busyTableId?: string | null;
  onChangeGuestName: (v: string) => void;
  onChangeGuestPhone: (v: string) => void;
  onChangeGuestGroup: (v: string) => void;
  onChangeGuestCompanions: (v: number) => void;
  onChangeTableName: (v: string) => void;
  onChangeTableCapacity: (v: number) => void;
  onChangeTableZone: (v: string) => void;
  onAddGuest: (e: React.FormEvent) => void;
  onAddTable: (e: React.FormEvent) => void;
  onUpdateGuest: (guestId: string, patch: Partial<EventGuest>) => void;
  onDeleteGuest: (guestId: string) => void;
  onDeleteTable: (tableId: string) => void;
  onExportGuestsCSV: () => void;
}

export const EventGuestsPanel: React.FC<EventGuestsPanelProps> = ({
  guests,
  tables,
  confirmedSeats,
  pendingGuestsCount,
  guestName,
  guestPhone,
  guestGroup,
  guestCompanions,
  tableName,
  tableCapacity,
  tableZone,
  savingGuest = false,
  busyGuestId = null,
  savingTable = false,
  busyTableId = null,
  onChangeGuestName,
  onChangeGuestPhone,
  onChangeGuestGroup,
  onChangeGuestCompanions,
  onChangeTableName,
  onChangeTableCapacity,
  onChangeTableZone,
  onAddGuest,
  onAddTable,
  onUpdateGuest,
  onDeleteGuest,
  onDeleteTable,
  onExportGuestsCSV,
}) => {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <FestivaStatCard label="Invitados registrados" value={guests.length} />
        <FestivaStatCard label="Lugares confirmados" value={confirmedSeats} valueTone="success" />
        <FestivaStatCard label="Por confirmar" value={pendingGuestsCount} valueTone="warning" />
        <FestivaStatCard label="Mesas creadas" value={tables.length} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-5">
          <form onSubmit={onAddGuest} className="festiva-card rounded-3xl p-5 space-y-3">
            <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Registrar invitado</h3>
            <input
              type="text"
              required
              maxLength={120}
              value={guestName}
              onChange={(e) => onChangeGuestName(e.target.value)}
              placeholder="Nombre completo"
              className={festivaInputClass}
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="tel"
                maxLength={30}
                value={guestPhone}
                onChange={(e) => onChangeGuestPhone(e.target.value)}
                placeholder="WhatsApp"
                className={festivaInputClass}
              />
              <input
                type="text"
                maxLength={60}
                value={guestGroup}
                onChange={(e) => onChangeGuestGroup(e.target.value)}
                placeholder="Grupo (ej. Familia)"
                className={festivaInputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1112] mb-1">Acompañantes adicionales</label>
              <input
                type="number"
                min={0}
                max={20}
                value={guestCompanions}
                onChange={(e) => onChangeGuestCompanions(Number(e.target.value))}
                className={`${festivaInputClass} tabular-nums`}
              />
            </div>
            <FestivaButton type="submit" variant="primary" disabled={savingGuest} className="w-full">
              {savingGuest ? 'Agregando...' : 'Agregar invitado'}
            </FestivaButton>
          </form>

          <form onSubmit={onAddTable} className="festiva-card rounded-3xl p-5 space-y-3">
            <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Distribución de mesas</h3>
            <input
              type="text"
              required
              maxLength={60}
              value={tableName}
              onChange={(e) => onChangeTableName(e.target.value)}
              placeholder="Ej. Mesa 1 - Novios"
              className={festivaInputClass}
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                min={1}
                max={50}
                value={tableCapacity}
                onChange={(e) => onChangeTableCapacity(Number(e.target.value))}
                placeholder="Lugares"
                className={`${festivaInputClass} tabular-nums`}
              />
              <input
                type="text"
                maxLength={60}
                value={tableZone}
                onChange={(e) => onChangeTableZone(e.target.value)}
                placeholder="Zona"
                className={festivaInputClass}
              />
            </div>
            <FestivaButton type="submit" variant="secondary" disabled={savingTable} className="w-full">
              {savingTable ? 'Creando mesa...' : 'Crear mesa'}
            </FestivaButton>

            {tables.length > 0 && (
              <div className="pt-2 space-y-2">
                {tables.map((tbl) => {
                  const assignedSeats = guests
                    .filter((g) => g.tableId === tbl.id)
                    .reduce((s, g) => s + 1 + g.companions, 0);
                  return (
                    <div key={tbl.id} className="rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2 font-semibold text-[#1F1112]">
                        <span className="truncate">{tbl.name}{tbl.zone ? ` · ${tbl.zone}` : ''}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums">{assignedSeats}/{tbl.capacity}</span>
                          <button
                            type="button"
                            disabled={busyTableId === tbl.id}
                            onClick={() => onDeleteTable(tbl.id)}
                            className="p-1 text-[#6E5A58] hover:text-red-700 disabled:opacity-50"
                            aria-label={`Eliminar mesa ${tbl.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </form>
        </div>

        <FestivaCard className="lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5D7D3]">
            <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Invitados</h3>
            <FestivaButton type="button" variant="secondary" size="sm" onClick={onExportGuestsCSV}>
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </FestivaButton>
          </div>

          {guests.length === 0 ? (
            <p className="mt-4 text-xs text-[#6E5A58]">Todavía no tienes invitados en la lista.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5D7D3] text-[#6E5A58]">
                    <th className="py-2.5 pr-3 font-semibold">Invitado</th>
                    <th className="py-2.5 pr-3 font-semibold">Lugares</th>
                    <th className="py-2.5 pr-3 font-semibold">RSVP</th>
                    <th className="py-2.5 pr-3 font-semibold">Mesa</th>
                    <th className="py-2.5 pr-3 font-semibold">Asistencia</th>
                    <th className="py-2.5 text-right font-semibold">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5D7D3]">
                  {guests.map((g) => (
                    <tr key={g.id} className="hover:bg-[#FAF7F5]">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-[#1F1112]">{g.fullName}</p>
                        <p className="text-[11px] text-[#6E5A58]">{g.groupName} {g.phone ? `· ${g.phone}` : ''}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-[#1F1112]">1 + {g.companions}</td>
                      <td className="py-2.5 pr-3">
                        <select
                          value={g.rsvpStatus}
                          disabled={busyGuestId === g.id}
                          onChange={(e) => onUpdateGuest(g.id, { rsvpStatus: e.target.value as EventGuest['rsvpStatus'] })}
                          className="rounded-lg border border-[#E5D7D3] bg-white px-2 py-1 text-xs text-[#1F1112] disabled:opacity-50"
                        >
                          <option value="pending">Pendiente</option>
                          <option value="confirmed">Confirmado</option>
                          <option value="declined">No asiste</option>
                        </select>
                      </td>
                      <td className="py-2.5 pr-3">
                        <select
                          value={g.tableId || ''}
                          disabled={busyGuestId === g.id}
                          onChange={(e) => {
                            const tbl = tables.find((t) => t.id === e.target.value);
                            onUpdateGuest(g.id, {
                              tableId: tbl?.id || '',
                              tableName: tbl?.name || '',
                            });
                          }}
                          className="rounded-lg border border-[#E5D7D3] bg-white px-2 py-1 text-xs text-[#1F1112] disabled:opacity-50"
                        >
                          <option value="">Sin asignar</option>
                          {tables.map((t) => (
                            <option key={t.id} value={t.id}>{t.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          disabled={busyGuestId === g.id}
                          onClick={() => onUpdateGuest(g.id, { checkedIn: !g.checkedIn })}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                            g.checkedIn ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-[#F2EAE7] text-[#6E5A58]'
                          }`}
                        >
                          {g.checkedIn ? 'Presente' : 'Marcar entrada'}
                        </button>
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={busyGuestId === g.id}
                          onClick={() => onDeleteGuest(g.id)}
                          className="p-1.5 text-[#6E5A58] hover:text-red-700 disabled:opacity-50"
                          aria-label="Eliminar invitado"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </FestivaCard>
      </div>
    </div>
  );
};
