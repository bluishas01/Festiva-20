import React from 'react';
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  Briefcase,
  Sparkles,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { formatMXN, type ContractRecord, type Quote } from '../types/festiva';

interface HiringTimelineProps {
  quote: Quote;
  contract?: ContractRecord | null;
  viewerRole: 'client' | 'provider';
}

interface TimelineStep {
  key: string;
  label: string;
  sublabel: string;
  state: 'done' | 'active' | 'pending' | 'cancelled';
  icon: React.ComponentType<{ className?: string }>;
}

export const HiringTimeline: React.FC<HiringTimelineProps> = ({
  quote,
  contract,
  viewerRole,
}) => {
  const isClosedNegative = quote.status === 'rejected' || quote.status === 'cancelled';
  const isContractCancelled = contract?.status === 'cancelled';
  const isDisputed = contract?.status === 'disputed';

  const hasPrice =
    typeof quote.proposedAmount === 'number' && quote.proposedAmount > 0;
  const isHired = quote.status === 'hired';
  const clientAccepted =
    Boolean(contract && contract.clientAcceptedVersion >= contract.currentVersion);
  const providerAccepted =
    Boolean(contract && contract.providerAcceptedVersion >= contract.currentVersion);
  const isFormalized =
    contract?.status === 'formalized' || contract?.status === 'completed';
  const isCompleted = contract?.status === 'completed';

  const steps: TimelineStep[] = [
    {
      key: 'request',
      label: 'Solicitud',
      sublabel: isHired && !quote.proposalDetails ? 'Directa' : 'Enviada',
      state: 'done',
      icon: FileText,
    },
    {
      key: 'quote',
      label: 'Precio',
      sublabel: hasPrice ? formatMXN(quote.proposedAmount || 0) : 'Pendiente',
      state: isClosedNegative && !hasPrice
        ? 'cancelled'
        : hasPrice || isHired
          ? 'done'
          : 'active',
      icon: Sparkles,
    },
    {
      key: 'hired',
      label: 'Contratación',
      sublabel: isClosedNegative
        ? quote.status === 'rejected'
          ? 'Descartada'
          : 'Cancelada'
        : isHired
          ? 'Confirmada'
          : quote.status === 'accepted'
            ? 'Pre-aceptada'
            : 'Por confirmar',
      state: isClosedNegative
        ? 'cancelled'
        : isHired
          ? 'done'
          : quote.status === 'quoted' || quote.status === 'accepted'
            ? 'active'
            : 'pending',
      icon: Briefcase,
    },
    {
      key: 'contract',
      label: 'Contrato y términos',
      sublabel: isContractCancelled
        ? 'Cancelado'
        : isDisputed
          ? 'En revisión'
          : isFormalized
            ? 'Aceptado (2/2)'
            : contract
              ? `Aceptado (${(clientAccepted ? 1 : 0) + (providerAccepted ? 1 : 0)}/2)`
              : isHired
                ? 'Listo para generar'
                : 'Al contratar',
      state: isClosedNegative || isContractCancelled
        ? 'cancelled'
        : isFormalized
          ? 'done'
          : isHired || Boolean(contract)
            ? 'active'
            : 'pending',
      icon: FileCheck2,
    },
    {
      key: 'ready',
      label: isCompleted ? 'Completado' : 'Servicio listo',
      sublabel: isCompleted
        ? 'Finalizado'
        : isFormalized
          ? 'Folio activo'
          : 'Pendiente',
      state: isClosedNegative || isContractCancelled
        ? 'cancelled'
        : isFormalized
          ? 'done'
          : 'pending',
      icon: CheckCircle2,
    },
  ];

  let nextStepText = '';
  let tone: 'info' | 'success' | 'warning' | 'danger' = 'info';

  if (isClosedNegative) {
    tone = 'danger';
    nextStepText =
      quote.status === 'rejected'
        ? 'Esta propuesta fue descartada y el proceso quedó cerrado.'
        : 'Esta solicitud fue cancelada y ya no requiere acciones.';
  } else if (isContractCancelled) {
    tone = 'danger';
    nextStepText = `El contrato ${contract?.folio || ''} fue cancelado.`;
  } else if (isDisputed) {
    tone = 'warning';
    nextStepText = 'El contrato está en revisión por aclaración. Consulta el detalle en Contratos.';
  } else if (isCompleted) {
    tone = 'success';
    nextStepText = 'Servicio finalizado y contrato cerrado correctamente.';
  } else if (isFormalized) {
    tone = 'success';
    nextStepText =
      viewerRole === 'client'
        ? `¡Todo listo! Tú y ${quote.providerName} aceptaron los términos del contrato ${contract?.folio}. Tu fecha está asegurada.`
        : `¡Todo listo! Tú y ${quote.clientName} aceptaron los términos del contrato ${contract?.folio}. Prepara la prestación del servicio.`;
  } else if (isHired) {
    tone = 'warning';
    if (!contract) {
      nextStepText =
        'Contratación confirmada. Genera el contrato con términos y condiciones para que ambas partes lo acepten.';
    } else if (!clientAccepted && !providerAccepted) {
      nextStepText =
        viewerRole === 'client'
          ? `Contrato ${contract.folio} generado. Falta que tú y ${quote.providerName} acepten los términos.`
          : `Contrato ${contract.folio} generado. Falta tu aceptación y la de ${quote.clientName} para formalizarlo.`;
    } else if (!clientAccepted) {
      nextStepText =
        viewerRole === 'client'
          ? `${quote.providerName} ya aceptó el contrato ${contract.folio}. Solo falta tu aceptación.`
          : `Ya aceptaste el contrato ${contract.folio}. Esperando aceptación de ${quote.clientName}.`;
    } else if (!providerAccepted) {
      nextStepText =
        viewerRole === 'client'
          ? `Ya aceptaste el contrato ${contract.folio}. Esperando aceptación de ${quote.providerName}.`
          : `${quote.clientName} ya aceptó el contrato ${contract.folio}. Solo falta tu aceptación para formalizarlo.`;
    }
  } else if (quote.status === 'accepted') {
    tone = 'info';
    nextStepText =
      viewerRole === 'client'
        ? 'Marcaste esta opción como favorita. Confirma la contratación para generar tu contrato automático.'
        : `${quote.clientName} pre-aceptó tu propuesta. En espera de su confirmación final.`;
  } else if (quote.status === 'quoted') {
    tone = 'info';
    nextStepText =
      viewerRole === 'client'
        ? `${quote.providerName} ya respondió con precio (${formatMXN(quote.proposedAmount || 0)}). Revísalo y contrata en un clic.`
        : `Ya enviaste tu precio a ${quote.clientName}. En espera de su confirmación o contratación.`;
  } else {
    tone = 'warning';
    nextStepText =
      viewerRole === 'client'
        ? `Tu solicitud está con ${quote.providerName}. Te notificaremos en cuanto responda con su precio.`
        : `${quote.clientName} espera tu respuesta con el monto total y condiciones para su evento.`;
  }

  const bannerStyles: Record<typeof tone, string> = {
    info: 'border-[#E5D7D3] bg-[#FAF7F5] text-[#4A3537]',
    success: 'border-emerald-200 bg-emerald-50/80 text-emerald-900',
    warning: 'border-amber-200 bg-amber-50/80 text-amber-950',
    danger: 'border-red-200 bg-red-50/80 text-red-900',
  };

  return (
    <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5]/70 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#6E5A58]">
          Seguimiento continuo
        </p>
        {contract && (
          <span className="font-mono text-[11px] font-bold text-[#1F1112]">
            {contract.folio}
          </span>
        )}
      </div>

      {/* Horizontal / Wrap Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {steps.map((step, idx) => {
          const Icon =
            step.state === 'cancelled'
              ? XCircle
              : step.state === 'active'
                ? Clock
                : step.icon;

          const cardClass =
            step.state === 'done'
              ? 'border-[#B9DFBC] bg-[#EDF7EE] text-[#1B5E20]'
              : step.state === 'active'
                ? 'border-[#C81E2B]/40 bg-[#FDF1F2] text-[#9E1420]'
                : step.state === 'cancelled'
                  ? 'border-red-200 bg-red-50/70 text-red-800'
                  : 'border-[#E5D7D3] bg-white text-[#6E5A58]';

          return (
            <div
              key={step.key}
              className={`rounded-xl border px-2.5 py-2 flex items-start gap-2 ${cardClass}`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold leading-tight truncate">
                  {idx + 1}. {step.label}
                </p>
                <p className="text-[10px] opacity-85 leading-tight truncate mt-0.5">
                  {step.sublabel}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Status summary banner */}
      <div className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${bannerStyles[tone]}`}>
        {tone === 'success' ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0 mt-0.5" />
        ) : tone === 'warning' ? (
          <Clock className="h-3.5 w-3.5 text-amber-700 shrink-0 mt-0.5" />
        ) : tone === 'danger' ? (
          <AlertTriangle className="h-3.5 w-3.5 text-red-700 shrink-0 mt-0.5" />
        ) : (
          <FileText className="h-3.5 w-3.5 text-[#C81E2B] shrink-0 mt-0.5" />
        )}
        <span className="leading-snug">{nextStepText}</span>
      </div>
    </div>
  );
};
