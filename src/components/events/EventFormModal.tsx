import React from 'react';
import { Upload } from 'lucide-react';
import {
  EVENT_CATEGORIES,
  type EventStatus,
  type FestivaEvent,
} from '../../types/festiva';
import {
  FestivaButton,
  festivaInputClass,
  festivaSelectClass,
  festivaTextareaClass,
} from '../ui/FestivaUI';
import { ErrorBanner } from '../ui/UIStates';

interface EventFormModalProps {
  isOpen: boolean;
  editingEvent: FestivaEvent | null;
  isAuthenticated: boolean;
  formError: string | null;
  evName: string;
  evCategory: string;
  evStatus: EventStatus;
  evDate: string;
  evTime: string;
  evLocation: string;
  evCity: string;
  evGuests: number;
  evBudget: number;
  evCover: string;
  evDesc: string;
  uploadingCover: boolean;
  savingEvent: boolean;
  onChangeName: (v: string) => void;
  onChangeCategory: (v: string) => void;
  onChangeStatus: (v: EventStatus) => void;
  onChangeDate: (v: string) => void;
  onChangeTime: (v: string) => void;
  onChangeLocation: (v: string) => void;
  onChangeCity: (v: string) => void;
  onChangeGuests: (v: number) => void;
  onChangeBudget: (v: number) => void;
  onChangeCover: (v: string) => void;
  onChangeDesc: (v: string) => void;
  onDismissError: () => void;
  onRequireAuth?: () => void;
  onUploadCoverFile: (file: File, targetEventId?: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const EventFormModal: React.FC<EventFormModalProps> = ({
  isOpen,
  editingEvent,
  isAuthenticated,
  formError,
  evName,
  evCategory,
  evStatus,
  evDate,
  evTime,
  evLocation,
  evCity,
  evGuests,
  evBudget,
  evCover,
  evDesc,
  uploadingCover,
  savingEvent,
  onChangeName,
  onChangeCategory,
  onChangeStatus,
  onChangeDate,
  onChangeTime,
  onChangeLocation,
  onChangeCity,
  onChangeGuests,
  onChangeBudget,
  onChangeCover,
  onChangeDesc,
  onDismissError,
  onRequireAuth,
  onUploadCoverFile,
  onSubmit,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-3xl border border-[#E5D7D3] bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <h2 className="font-display text-2xl font-extrabold text-[#1F1112]">
          {editingEvent ? 'Editar mi plan' : '¿Qué vamos a celebrar?'}
        </h2>
        <p className="mt-1 text-xs text-[#6E5A58]">
          Cuéntanos lo básico de tu evento y lo que quieres gastar en MXN.
        </p>

        {formError && (
          <div className="mt-4">
            <ErrorBanner
              title="Atención"
              message={formError}
              onDismiss={onDismissError}
            />
            {!isAuthenticated && onRequireAuth && (
              <FestivaButton
                type="button"
                variant="dark"
                size="sm"
                className="mt-2 w-full"
                onClick={() => {
                  onClose();
                  onRequireAuth();
                }}
              >
                Iniciar sesión o crear cuenta para guardar
              </FestivaButton>
            )}
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#1F1112] mb-1">Nombre del evento</label>
            <input
              type="text"
              required
              maxLength={140}
              value={evName}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="Ej. Boda de Sofía y Diego / XV Años de Valeria"
              className={festivaInputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1F1112] mb-1">Categoría</label>
              <select
                value={evCategory}
                onChange={(e) => onChangeCategory(e.target.value)}
                className={festivaSelectClass}
              >
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1112] mb-1">Estado</label>
              <select
                value={evStatus}
                onChange={(e) => onChangeStatus(e.target.value as EventStatus)}
                className={festivaSelectClass}
              >
                <option value="planning">En planeación</option>
                <option value="confirmed">Confirmado</option>
                <option value="in_progress">En curso</option>
                <option value="completed">Finalizado</option>
                <option value="cancelled">Cancelado</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1F1112] mb-1">Fecha</label>
              <input
                type="date"
                required
                value={evDate}
                onChange={(e) => onChangeDate(e.target.value)}
                className={festivaInputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1112] mb-1">Hora</label>
              <input
                type="time"
                value={evTime}
                onChange={(e) => onChangeTime(e.target.value)}
                className={festivaInputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1F1112] mb-1">Ubicación / Salón</label>
              <input
                type="text"
                required
                maxLength={180}
                value={evLocation}
                onChange={(e) => onChangeLocation(e.target.value)}
                placeholder="Ej. Jardín Las Fuentes, Centro"
                className={festivaInputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1112] mb-1">Ciudad / Municipio</label>
              <input
                type="text"
                maxLength={80}
                value={evCity}
                onChange={(e) => onChangeCity(e.target.value)}
                placeholder="Ej. Acámbaro, Guanajuato"
                className={festivaInputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1F1112] mb-1">Invitados estimados</label>
              <input
                type="number"
                min={1}
                max={50000}
                required
                value={evGuests}
                onChange={(e) => onChangeGuests(Number(e.target.value))}
                className={`${festivaInputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1112] mb-1">Presupuesto (MXN)</label>
              <input
                type="number"
                min={0}
                required
                value={evBudget}
                onChange={(e) => onChangeBudget(Number(e.target.value))}
                className={`${festivaInputClass} tabular-nums`}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-[#1F1112]">Imagen de portada</label>
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C81E2B] cursor-pointer hover:underline">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploadingCover ? 'Subiendo imagen...' : 'Subir mi propia foto'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadCoverFile(file, editingEvent?.id);
                  }}
                />
              </label>
            </div>
            {evCover ? (
              <div className="relative mb-2 h-28 overflow-hidden rounded-2xl border border-[#E5D7D3]">
                <img
                  src={evCover}
                  alt="Vista previa de portada"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => onChangeCover('')}
                  className="absolute bottom-2 right-2 rounded-lg bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs hover:bg-black/80"
                >
                  Quitar foto
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-[#6E5A58]">No has asignado una foto aún (opcional).</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1F1112] mb-1">Descripción o notas</label>
            <textarea
              rows={2}
              maxLength={1500}
              value={evDesc}
              onChange={(e) => onChangeDesc(e.target.value)}
              className={festivaTextareaClass}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <FestivaButton type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </FestivaButton>
            <FestivaButton type="submit" variant="primary" disabled={savingEvent}>
              {savingEvent ? 'Guardando...' : editingEvent ? 'Guardar cambios' : 'Organizar mi evento'}
            </FestivaButton>
          </div>
        </form>
      </div>
    </div>
  );
};
