import React from 'react';
import { Briefcase, CheckCircle2, FileCheck2, FileText, Mail, Phone, Plus } from 'lucide-react';
import { FestivaButton, festivaInputClass, festivaSelectClass, festivaTextareaClass } from '../ui/FestivaUI';
import { EVENT_CATEGORIES, formatDateEs, formatMXN, type FestivaEvent } from '../../types/festiva';

interface MarketplaceQuoteBoxProps {
  formRef?: React.RefObject<HTMLFormElement | null>;
  isAuthenticated: boolean;
  isDemoProvider?: boolean;
  businessName: string;
  contactPhone?: string;
  contactEmail?: string;
  events: FestivaEvent[];
  quoteEventId: string;
  onChangeQuoteEventId: (eventId: string, eventDate?: string) => void;
  preferredDate: string;
  onChangePreferredDate: (date: string) => void;
  quotePackage: string;
  onChangeQuotePackage: (pkg: string) => void;
  quoteNotes: string;
  onChangeQuoteNotes: (notes: string) => void;
  directHirePrice: number;
  directHireLabel?: string;
  sendingQuote: boolean;
  quoteFeedback: string | null;
  hiredContractInfo: { contractId?: string; folio?: string } | null;
  // Quick event inline state
  quickEvName: string;
  onChangeQuickEvName: (v: string) => void;
  quickEvCategory: string;
  onChangeQuickEvCategory: (v: string) => void;
  quickEvDate: string;
  onChangeQuickEvDate: (v: string) => void;
  quickEvLocation: string;
  onChangeQuickEvLocation: (v: string) => void;
  quickEvGuests: number;
  onChangeQuickEvGuests: (v: number) => void;
  creatingQuickEv: boolean;
  onQuickCreateEvent: () => void;
  // Actions
  onOpenAuth: () => void;
  onRequestQuote: () => void;
  onDirectHire: () => void;
  onOpenContracts?: (contractId?: string) => void;
  onQuoteCreated: () => void;
  showContactHeader?: boolean;
}

export const MarketplaceQuoteBox: React.FC<MarketplaceQuoteBoxProps> = ({
  formRef,
  isAuthenticated,
  isDemoProvider = false,
  businessName,
  contactPhone,
  contactEmail,
  events,
  quoteEventId,
  onChangeQuoteEventId,
  preferredDate,
  onChangePreferredDate,
  quotePackage,
  onChangeQuotePackage,
  quoteNotes,
  onChangeQuoteNotes,
  directHirePrice,
  directHireLabel,
  sendingQuote,
  quoteFeedback,
  hiredContractInfo,
  quickEvName,
  onChangeQuickEvName,
  quickEvCategory,
  onChangeQuickEvCategory,
  quickEvDate,
  onChangeQuickEvDate,
  quickEvLocation,
  onChangeQuickEvLocation,
  quickEvGuests,
  onChangeQuickEvGuests,
  creatingQuickEv,
  onQuickCreateEvent,
  onOpenAuth,
  onRequestQuote,
  onDirectHire,
  onOpenContracts,
  onQuoteCreated,
  showContactHeader = false,
}) => {
  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        onRequestQuote();
      }}
      className="festiva-card rounded-3xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-[#1F1112]">
            Contratación rápida o cotización
          </h2>
          {!showContactHeader && (
            <p className="mt-0.5 text-xs text-[#6E5A58]">
              Contrata directo en 1 clic con contrato automático o pide precio personalizado.
            </p>
          )}
        </div>
        {showContactHeader && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E5A58]">
            {contactPhone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5" />
                <span>{contactPhone}</span>
              </span>
            )}
            {contactEmail && (
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5" />
                <span>{contactEmail}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {isDemoProvider ? (
        <p className="text-xs text-[#6E5A58] leading-relaxed">
          Este perfil es un <strong className="text-[#1F1112]">ejemplo ilustrativo</strong>. Elige una publicación real en Explorar para solicitar tu cotización.
        </p>
      ) : !isAuthenticated ? (
        <div className="space-y-3">
          <p className="text-xs text-[#6E5A58]">
            Inicia sesión o crea tu cuenta gratis para contratar o pedir precio a {businessName}.
          </p>
          <FestivaButton variant="primary" size="md" className="w-full" onClick={onOpenAuth}>
            <span>Entrar para contratar</span>
          </FestivaButton>
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5 space-y-2.5">
          <p className="text-xs font-bold text-[#1F1112]">
            Paso 1 rápido: indica los datos de tu evento para contratar
          </p>
          <input
            type="text"
            value={quickEvName}
            onChange={(e) => onChangeQuickEvName(e.target.value)}
            placeholder="Ej. Boda de Ana y Luis / XV de Sofía"
            maxLength={140}
            className={festivaInputClass}
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={quickEvCategory}
              onChange={(e) => onChangeQuickEvCategory(e.target.value)}
              className={festivaSelectClass}
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              type="date"
              value={quickEvDate}
              onChange={(e) => onChangeQuickEvDate(e.target.value)}
              className={festivaInputClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={quickEvLocation}
              onChange={(e) => onChangeQuickEvLocation(e.target.value)}
              placeholder="Lugar en Acámbaro"
              maxLength={180}
              className={festivaInputClass}
            />
            <input
              type="number"
              min={1}
              max={50000}
              value={quickEvGuests}
              onChange={(e) => onChangeQuickEvGuests(Number(e.target.value))}
              placeholder="Invitados"
              className={festivaInputClass}
            />
          </div>
          <FestivaButton
            type="button"
            variant="leaf"
            size="md"
            className="w-full"
            disabled={creatingQuickEv || !quickEvName.trim() || !quickEvDate}
            onClick={onQuickCreateEvent}
          >
            <Plus className="h-4 w-4" />
            <span>{creatingQuickEv ? 'Guardando evento...' : 'Crear evento y continuar'}</span>
          </FestivaButton>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-[#1F1112] mb-1">Tu fiesta</label>
            <select
              value={quoteEventId}
              onChange={(e) => {
                const ev = events.find((item) => item.id === e.target.value);
                onChangeQuoteEventId(e.target.value, ev?.date);
              }}
              className={festivaSelectClass}
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} ({formatDateEs(ev.date)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#1F1112] mb-1">Fecha preferida</label>
              <input
                type="date"
                value={preferredDate}
                onChange={(e) => onChangePreferredDate(e.target.value)}
                className={festivaInputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1F1112] mb-1">Paquete o servicio</label>
              <input
                type="text"
                maxLength={120}
                value={quotePackage}
                onChange={(e) => onChangeQuotePackage(e.target.value)}
                placeholder="Opcional o personalizado"
                className={festivaInputClass}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#1F1112] mb-1">
              Detalles adicionales (invitados, horarios, requerimientos)
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={quoteNotes}
              onChange={(e) => onChangeQuoteNotes(e.target.value)}
              placeholder="Ej. Montaje a las 15:00 hrs para 160 personas..."
              className={festivaTextareaClass}
            />
          </div>

          {directHirePrice > 0 && (
            <div className="rounded-2xl border border-[#B9DFBC] bg-[#EDF7EE]/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#1B5E20]">Contratación inmediata</span>
                <span className="font-mono text-sm font-extrabold text-[#1F1112]">
                  {formatMXN(directHirePrice)}
                </span>
              </div>
              <p className="text-[11px] text-[#4A3537] leading-snug">
                Reserva tu fecha de inmediato, registra el gasto en tu evento y genera automáticamente el contrato con términos y condiciones.
              </p>
              <FestivaButton
                type="button"
                variant="primary"
                size="lg"
                className="w-full"
                disabled={sendingQuote}
                onClick={onDirectHire}
              >
                <Briefcase className="h-4 w-4" />
                <span>
                  {sendingQuote
                    ? 'Procesando contratación...'
                    : `${directHireLabel || 'Contratar ahora'} · ${formatMXN(directHirePrice)}`}
                </span>
              </FestivaButton>
            </div>
          )}

          <FestivaButton
            type="submit"
            variant={directHirePrice > 0 ? 'secondary' : 'primary'}
            size="md"
            className="w-full"
            disabled={sendingQuote}
          >
            <FileText className="h-4 w-4" />
            <span>{sendingQuote ? 'Enviando...' : 'Solicitar cotización personalizada'}</span>
          </FestivaButton>
        </div>
      )}

      {quoteFeedback && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 space-y-2.5">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>{quoteFeedback}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {hiredContractInfo?.contractId && onOpenContracts && (
              <FestivaButton
                type="button"
                variant="dark"
                size="sm"
                onClick={() => onOpenContracts(hiredContractInfo.contractId)}
              >
                <FileCheck2 className="h-3.5 w-3.5 text-[#B9DFBC]" />
                <span>Abrir contrato ({hiredContractInfo.folio})</span>
              </FestivaButton>
            )}
            <FestivaButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={onQuoteCreated}
            >
              <span>Ver seguimiento continuo</span>
            </FestivaButton>
          </div>
        </div>
      )}
    </form>
  );
};
