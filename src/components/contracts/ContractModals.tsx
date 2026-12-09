import React from 'react';
import { RefreshCw } from 'lucide-react';
import {
  FESTIVA_COMMISSION_RATE,
  formatMoneyMXN,
} from '../../lib/contractEngine';
import type {
  CancellationSplitResult,
  ContractPartyRole,
  ContractRecord,
} from '../../types/festiva';
import {
  FestivaButton,
  festivaInputClass,
  festivaTextareaClass,
} from '../ui/FestivaUI';

interface AmendContractModalProps {
  isOpen: boolean;
  contract: ContractRecord | null;
  amendSummary: string;
  amendDate: string;
  amendTime: string;
  amendLocation: string;
  amendTotal: number;
  amendDeposit: number;
  amendDesc: string;
  amendTerms: string;
  amendPolicy: string;
  amendAdvSig: string;
  submittingAmend: boolean;
  onChangeSummary: (v: string) => void;
  onChangeDate: (v: string) => void;
  onChangeTime: (v: string) => void;
  onChangeLocation: (v: string) => void;
  onChangeTotal: (v: number) => void;
  onChangeDeposit: (v: number) => void;
  onChangeDesc: (v: string) => void;
  onChangeTerms: (v: string) => void;
  onChangePolicy: (v: string) => void;
  onChangeAdvSig: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const AmendContractModal: React.FC<AmendContractModalProps> = ({
  isOpen,
  contract,
  amendSummary,
  amendDate,
  amendTime,
  amendLocation,
  amendTotal,
  amendDeposit,
  amendDesc,
  amendTerms,
  amendPolicy,
  amendAdvSig,
  submittingAmend,
  onChangeSummary,
  onChangeDate,
  onChangeTime,
  onChangeLocation,
  onChangeTotal,
  onChangeDeposit,
  onChangeDesc,
  onChangeTerms,
  onChangePolicy,
  onChangeAdvSig,
  onSubmit,
  onClose,
}) => {
  if (!isOpen || !contract) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-3xl border border-[#E5D7D3] bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[#E5D7D3] pb-3">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#1F1112]">
              Emitir nueva versión (v{contract.currentVersion + 1})
            </h2>
            <p className="mt-1 text-xs text-[#6E5A58]">
              La versión anterior queda guardada sin cambios. Al publicar v{contract.currentVersion + 1}, ambas partes deberán aceptar nuevamente.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-bold text-[#6E5A58] hover:text-[#1F1112]"
          >
            Cerrar
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-bold text-[#1F1112] mb-1">Motivo de la modificación *</label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={400}
              value={amendSummary}
              onChange={(e) => onChangeSummary(e.target.value)}
              placeholder="Ej. Ajuste de horario y ampliación de 2 horas de servicio"
              className={`${festivaInputClass} text-xs`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-[#1F1112] mb-1">Fecha del evento</label>
              <input
                type="date"
                required
                value={amendDate}
                onChange={(e) => onChangeDate(e.target.value)}
                className={`${festivaInputClass} text-xs`}
              />
            </div>
            <div>
              <label className="block font-bold text-[#1F1112] mb-1">Horario</label>
              <input
                type="time"
                value={amendTime}
                onChange={(e) => onChangeTime(e.target.value)}
                className={`${festivaInputClass} text-xs`}
              />
            </div>
            <div>
              <label className="block font-bold text-[#1F1112] mb-1">Ubicación</label>
              <input
                type="text"
                required
                maxLength={200}
                value={amendLocation}
                onChange={(e) => onChangeLocation(e.target.value)}
                className={`${festivaInputClass} text-xs`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#1F1112] mb-1">Precio total (MXN)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={amendTotal}
                onChange={(e) => onChangeTotal(Number(e.target.value))}
                className={`${festivaInputClass} font-mono text-xs tabular-nums`}
              />
            </div>
            <div>
              <label className="block font-bold text-[#1F1112] mb-1">Anticipo (MXN)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={amendDeposit}
                onChange={(e) => onChangeDeposit(Number(e.target.value))}
                className={`${festivaInputClass} font-mono text-xs tabular-nums`}
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-[#1F1112] mb-1">Descripción del servicio</label>
            <textarea
              rows={3}
              required
              maxLength={2500}
              value={amendDesc}
              onChange={(e) => onChangeDesc(e.target.value)}
              className={`${festivaTextareaClass} text-xs`}
            />
          </div>

          <div>
            <label className="block font-bold text-[#1F1112] mb-1">Obligaciones y condiciones</label>
            <textarea
              rows={3}
              required
              maxLength={4000}
              value={amendTerms}
              onChange={(e) => onChangeTerms(e.target.value)}
              className={`${festivaTextareaClass} text-xs`}
            />
          </div>

          <div>
            <label className="block font-bold text-[#1F1112] mb-1">Política de cancelación aplicable</label>
            <textarea
              rows={3}
              required
              maxLength={2500}
              value={amendPolicy}
              onChange={(e) => onChangePolicy(e.target.value)}
              className={`${festivaTextareaClass} text-xs`}
            />
          </div>

          <div>
            <label className="block font-bold text-[#1F1112] mb-1">Referencia firma avanzada / e.firma (opcional)</label>
            <input
              type="text"
              maxLength={200}
              value={amendAdvSig}
              onChange={(e) => onChangeAdvSig(e.target.value)}
              className={`${festivaInputClass} text-xs`}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <FestivaButton type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </FestivaButton>
            <FestivaButton type="submit" variant="primary" disabled={submittingAmend}>
              {submittingAmend ? 'Emitiendo versión...' : `Emitir versión v${contract.currentVersion + 1}`}
            </FestivaButton>
          </div>
        </form>
      </div>
    </div>
  );
};

interface CancelContractModalProps {
  isOpen: boolean;
  contract: ContractRecord | null;
  cancelCoveredAmount: number;
  cancelForceMajeure: boolean;
  cancelReason: string;
  cancelPreview: CancellationSplitResult | null;
  calculatingSplit: boolean;
  submittingCancel: boolean;
  onChangeForceMajeure: (v: boolean) => void;
  onChangeReason: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const CancelContractModal: React.FC<CancelContractModalProps> = ({
  isOpen,
  contract,
  cancelCoveredAmount,
  cancelForceMajeure,
  cancelReason,
  cancelPreview,
  calculatingSplit,
  submittingCancel,
  onChangeForceMajeure,
  onChangeReason,
  onSubmit,
  onClose,
}) => {
  if (!isOpen || !contract) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-3xl border border-[#E5D7D3] bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[#E5D7D3] pb-3">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#1F1112]">
              Cancelar contrato {contract.folio}
            </h2>
            <p className="mt-1 text-xs text-[#6E5A58]">
              Se aplicará la política activa aceptada con comisión FESTIVA del {(FESTIVA_COMMISSION_RATE * 100).toFixed(0)}% y registro dividido.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-bold text-[#6E5A58] hover:text-[#1F1112]"
          >
            Cerrar
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-3.5 text-xs">
          <div className="rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-[#1F1112]">Monto pagado verificado (base de cálculo)</p>
              <p className="text-[11px] text-[#6E5A58]">
                Calculado automáticamente por el servidor según los pagos acreditados.
              </p>
            </div>
            <span className="font-mono text-sm font-extrabold text-[#1F1112] tabular-nums">
              {formatMoneyMXN(cancelCoveredAmount)}
            </span>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] p-3 cursor-pointer text-[#1F1112]">
            <input
              type="checkbox"
              checked={cancelForceMajeure}
              onChange={(e) => onChangeForceMajeure(e.target.checked)}
              className="h-4 w-4 accent-[#C81E2B]"
            />
            <span>Cancelación por mutuo acuerdo o fuerza mayor acreditada</span>
          </label>

          <div>
            <label className="block font-bold text-[#1F1112] mb-1">Motivo de cancelación *</label>
            <textarea
              rows={2}
              required
              minLength={4}
              maxLength={500}
              value={cancelReason}
              onChange={(e) => onChangeReason(e.target.value)}
              placeholder="Describe el motivo de la cancelación..."
              className={`${festivaTextareaClass} text-xs`}
            />
          </div>

          <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#1F1112]">Cálculo dividido en tiempo real</span>
              {calculatingSplit && <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#C81E2B]" />}
            </div>
            {cancelPreview && (
              <>
                <p className="text-[11px] text-[#6E5A58]">{cancelPreview.splitPolicyTier}</p>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="rounded-xl bg-white p-2 border border-[#E5D7D3]">
                    <p className="text-[10px] text-[#6E5A58]">Cliente</p>
                    <p className="font-mono font-bold text-[#1F1112]">
                      {formatMoneyMXN(cancelPreview.splitClientRefund)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-2 border border-[#E5D7D3]">
                    <p className="text-[10px] text-[#6E5A58]">Proveedor</p>
                    <p className="font-mono font-bold text-[#1F1112]">
                      {formatMoneyMXN(cancelPreview.splitProviderPayout)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-2 border border-[#E5D7D3]">
                    <p className="text-[10px] text-[#6E5A58]">
                      FESTIVA ({(FESTIVA_COMMISSION_RATE * 100).toFixed(0)}%)
                    </p>
                    <p className="font-mono font-bold text-[#C81E2B]">
                      {formatMoneyMXN(cancelPreview.splitPlatformFee)}
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <FestivaButton type="button" variant="ghost" onClick={onClose}>
              Volver
            </FestivaButton>
            <button
              type="submit"
              disabled={submittingCancel}
              className="min-h-[42px] rounded-2xl bg-red-700 px-5 font-bold text-white hover:bg-red-800 disabled:opacity-60 transition-colors"
            >
              {submittingCancel ? 'Cancelando...' : 'Confirmar cancelación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DisputeContractModalProps {
  isOpen: boolean;
  contract: ContractRecord | null;
  userPartyRole: ContractPartyRole | null;
  disputeReason: string;
  lifecycleBusy: boolean;
  onChangeReason: (v: string) => void;
  onConfirmDispute: () => Promise<void>;
  onClose: () => void;
}

export const DisputeContractModal: React.FC<DisputeContractModalProps> = ({
  isOpen,
  contract,
  userPartyRole,
  disputeReason,
  lifecycleBusy,
  onChangeReason,
  onConfirmDispute,
  onClose,
}) => {
  if (!isOpen || !contract || !userPartyRole) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl border border-[#E5D7D3] bg-white p-6 shadow-2xl space-y-4">
        <h2 className="font-display text-lg font-extrabold text-[#1F1112]">Reportar disputa en contrato</h2>
        <p className="text-xs text-[#6E5A58]">
          El contrato {contract.folio} pasará a estado <strong>En disputa</strong> para su revisión y constancia en auditoría.
        </p>
        <textarea
          rows={3}
          required
          minLength={4}
          maxLength={500}
          value={disputeReason}
          onChange={(e) => onChangeReason(e.target.value)}
          placeholder="Describe el desacuerdo o incumplimiento..."
          className={`${festivaTextareaClass} text-xs`}
        />
        <div className="flex justify-end gap-2">
          <FestivaButton type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancelar
          </FestivaButton>
          <button
            type="button"
            disabled={disputeReason.trim().length < 4 || lifecycleBusy}
            onClick={onConfirmDispute}
            className="min-h-[38px] rounded-xl bg-orange-700 px-4 text-xs font-bold text-white hover:bg-orange-800 disabled:opacity-50 transition-colors"
          >
            {lifecycleBusy ? 'Registrando...' : 'Registrar disputa'}
          </button>
        </div>
      </div>
    </div>
  );
};
