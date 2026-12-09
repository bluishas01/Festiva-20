import React from 'react';
import { Copy, Share2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  formatDateEs,
  type FestivaEvent,
  type InvitationRsvp,
  type InviteTheme,
} from '../../types/festiva';
import {
  FestivaButton,
  FestivaCard,
  festivaSelectClass,
  festivaTextareaClass,
} from '../ui/FestivaUI';

interface EventInvitationPanelProps {
  selectedEvent: FestivaEvent;
  inviteTheme: InviteTheme;
  inviteMessage: string;
  rsvpEnabled: boolean;
  inviteSavedMsg: string | null;
  inviteCopied: boolean;
  inviteUrl: string;
  rsvps: InvitationRsvp[];
  publishingInvite?: boolean;
  busyRsvpId?: string | null;
  onChangeTheme: (v: InviteTheme) => void;
  onChangeMessage: (v: string) => void;
  onChangeRsvpEnabled: (v: boolean) => void;
  onCopyUrl: () => void;
  onPublishInvitation: (e: React.FormEvent) => void;
  onImportRsvpAsGuest: (rsvp: InvitationRsvp) => void;
}

export const EventInvitationPanel: React.FC<EventInvitationPanelProps> = ({
  selectedEvent,
  inviteTheme,
  inviteMessage,
  rsvpEnabled,
  inviteSavedMsg,
  inviteCopied,
  inviteUrl,
  rsvps,
  publishingInvite = false,
  busyRsvpId = null,
  onChangeTheme,
  onChangeMessage,
  onChangeRsvpEnabled,
  onCopyUrl,
  onPublishInvitation,
  onImportRsvpAsGuest,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form onSubmit={onPublishInvitation} className="lg:col-span-5 festiva-card rounded-3xl p-5 space-y-4">
        <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Arma tu invitación</h3>
        <div>
          <label className="block text-xs font-semibold text-[#1F1112] mb-1">Estilo visual</label>
          <select
            value={inviteTheme}
            onChange={(e) => onChangeTheme(e.target.value as InviteTheme)}
            className={festivaSelectClass}
          >
            <option value="editorial">Editorial Crema &amp; Carmín</option>
            <option value="jardin">Jardín Botánico</option>
            <option value="nocturno">Carmín &amp; Esmeralda</option>
            <option value="clasico">Clásico Hacienda</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#1F1112] mb-1">Mensaje para tus invitados</label>
          <textarea
            rows={4}
            maxLength={600}
            value={inviteMessage}
            onChange={(e) => onChangeMessage(e.target.value)}
            className={festivaTextareaClass}
          />
        </div>

        <label className="flex items-center gap-2.5 text-sm text-[#1F1112]">
          <input
            type="checkbox"
            checked={rsvpEnabled}
            onChange={(e) => onChangeRsvpEnabled(e.target.checked)}
            className="h-4 w-4 accent-[#C81E2B]"
          />
          <span>Dejar que confirmen asistencia en línea</span>
        </label>

        {inviteSavedMsg && (
          <p className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">
            {inviteSavedMsg}
          </p>
        )}

        <FestivaButton type="submit" variant="primary" disabled={publishingInvite} className="w-full">
          {publishingInvite ? 'Guardando invitación...' : 'Guardar y publicar invitación'}
        </FestivaButton>

        <div className="pt-3 border-t border-[#E5D7D3] flex flex-wrap gap-2">
          <FestivaButton
            type="button"
            variant="secondary"
            size="sm"
            className="flex-1"
            onClick={onCopyUrl}
          >
            <Copy className="h-3.5 w-3.5" />
            {inviteCopied ? 'Enlace copiado' : 'Copiar enlace'}
          </FestivaButton>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(
              `¡Hola! Te invito a ${selectedEvent.name} el ${formatDateEs(selectedEvent.date)} en ${selectedEvent.location}. Confirma tu asistencia aquí: ${inviteUrl}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 transition-colors"
          >
            <Share2 className="h-3.5 w-3.5" />
            Mandar por WhatsApp
          </a>
        </div>
      </form>

      <div className="lg:col-span-7 space-y-5">
        <FestivaCard padding="lg" className="flex flex-col sm:flex-row items-center gap-6">
          <div className="rounded-2xl border border-[#E5D7D3] bg-white p-3 shrink-0">
            <QRCodeSVG value={inviteUrl} size={148} bgColor="#FFFFFF" fgColor="#1F1112" />
          </div>
          <div className="space-y-2 text-center sm:text-left">
            <p className="text-xs font-bold text-[#C81E2B]">Así se ve tu invitación</p>
            <h3 className="font-display text-2xl font-extrabold text-[#1F1112]">{selectedEvent.name}</h3>
            <p className="text-xs text-[#6E5A58]">
              {formatDateEs(selectedEvent.date)} {selectedEvent.time ? `· ${selectedEvent.time} hrs` : ''} · {selectedEvent.location}
            </p>
            <p className="text-xs text-[#6E5A58] italic">"{inviteMessage}"</p>
            <a
              href={inviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block pt-1 text-xs font-bold text-[#C81E2B] hover:underline"
            >
              Ver como invitado →
            </a>
          </div>
        </FestivaCard>

        <FestivaCard>
          <h3 className="font-display text-lg font-extrabold text-[#1F1112]">
            Quienes ya respondieron ({rsvps.length})
          </h3>
          {rsvps.length === 0 ? (
            <p className="mt-2 text-xs text-[#6E5A58]">
              Cuando compartas tu enlace por WhatsApp o QR, aquí irás viendo quién confirma.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E5D7D3]">
              {rsvps.map((r) => (
                <li key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-[#1F1112]">{r.guestName}</p>
                    <p className="text-[#6E5A58]">
                      {r.attending ? `Asiste (+${r.companions} acompañantes)` : 'No asiste'}
                      {r.message ? ` · "${r.message}"` : ''}
                    </p>
                  </div>
                  <FestivaButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={busyRsvpId === r.id}
                    onClick={() => onImportRsvpAsGuest(r)}
                  >
                    {busyRsvpId === r.id ? 'Importando...' : 'Pasar a lista de invitados'}
                  </FestivaButton>
                </li>
              ))}
            </ul>
          )}
        </FestivaCard>
      </div>
    </div>
  );
};
