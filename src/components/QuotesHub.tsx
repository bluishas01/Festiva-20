import React, { useEffect, useMemo, useRef, useState } from 'react';
import { deleteDoc, doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, XCircle, Briefcase, ArrowRightLeft, FileCheck2 } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { CONTRACT_STATUS_LABELS } from '../lib/contractEngine';
import { generateContractFromQuote } from '../lib/contractService';
import { FestivaMarkSVG } from './ui/FestivaLogo';
import { HiringTimeline } from './HiringTimeline';
import {
  FestivaButton,
  FestivaCard,
  FestivaSectionHeader,
  FestivaStatusBadge,
  type StatusTone,
} from './ui/FestivaUI';
import {
  formatDateEs,
  formatMXN,
  type ContractRecord,
  type ContractVersion,
  type FestivaEvent,
  type ProviderProfile,
  type Quote,
  type QuoteStatus,
} from '../types/festiva';

interface QuotesHubProps {
  quotes: Quote[];
  contracts?: ContractRecord[];
  events?: FestivaEvent[];
  providers?: ProviderProfile[];
  viewerRole?: 'client' | 'provider';
  onNavigateMarketplace: () => void;
  onOpenContracts?: (
    contractId?: string,
    initialContract?: ContractRecord | null,
    initialVersion?: ContractVersion | null,
    noticeMessage?: string | null
  ) => void;
  onOpenProviderPortal?: () => void;
}

const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  requested: 'Solicitud enviada',
  quoted: 'Propuesta recibida',
  accepted: 'Aceptada',
  hired: 'Contratada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
};

const QUOTE_STATUS_TONE: Record<QuoteStatus, StatusTone> = {
  requested: 'warning',
  quoted: 'magenta',
  accepted: 'magenta',
  hired: 'success',
  rejected: 'neutral',
  cancelled: 'danger',
};

export const QuotesHub: React.FC<QuotesHubProps> = ({
  quotes,
  contracts = [],
  events = [],
  providers = [],
  viewerRole = 'client',
  onNavigateMarketplace,
  onOpenContracts,
  onOpenProviderPortal,
}) => {
  const { user, profile } = useAuth();
  const [filter, setFilter] = useState<'all' | 'active' | 'hired' | 'history'>('all');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastContractId, setLastContractId] = useState<string | null>(null);
  const [hiringQuoteId, setHiringQuoteId] = useState<string | null>(null);
  const [busyQuoteId, setBusyQuoteId] = useState<string | null>(null);
  const [generatingContractForId, setGeneratingContractForId] = useState<string | null>(null);
  const cleanedExpiredIdsRef = useRef<Set<string>>(new Set());

  // Auto-delete expired quote requests automatically (client only)
  useEffect(() => {
    if (!user || viewerRole !== 'client') return;
    const todayIso = new Date().toLocaleDateString('en-CA');
    const expiredList = quotes.filter((q) => {
      if (q.status === 'hired' || q.clientId !== user.uid) return false;
      return Boolean(q.validUntil && q.validUntil < todayIso);
    });
    for (const exp of expiredList) {
      if (cleanedExpiredIdsRef.current.has(exp.id)) continue;
      cleanedExpiredIdsRef.current.add(exp.id);
      deleteDoc(doc(db, 'quotes', exp.id)).catch(() => {
        cleanedExpiredIdsRef.current.delete(exp.id);
      });
    }
  }, [quotes, user, viewerRole]);

  const roleQuotes = useMemo(() => {
    const todayIso = new Date().toLocaleDateString('en-CA');
    return quotes.filter((q) => {
      if (!user) return false;
      if (viewerRole === 'provider') {
        if (q.providerOwnerId !== user.uid) return false;
      } else {
        if (q.clientId !== user.uid) return false;
      }
      // Do not display expired quotes that are pending cleanup
      if (q.status !== 'hired' && q.validUntil && q.validUntil < todayIso) return false;
      return true;
    });
  }, [quotes, user, viewerRole]);

  const filteredQuotes = useMemo(() => {
    return roleQuotes.filter((q) => {
      if (filter === 'active') return q.status === 'requested' || q.status === 'quoted' || q.status === 'accepted';
      if (filter === 'hired') return q.status === 'hired';
      if (filter === 'history') return q.status === 'rejected' || q.status === 'cancelled';
      return true;
    });
  }, [roleQuotes, filter]);

  const comparedQuotes = roleQuotes.filter((q) => compareIds.includes(q.id));

  function toggleCompare(id: string) {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  }

  async function handleUpdateQuoteStatus(q: Quote, nextStatus: QuoteStatus) {
    if (!user || busyQuoteId === q.id || hiringQuoteId === q.id) return;
    setActionNotice(null);
    setActionError(null);
    setLastContractId(null);
    setBusyQuoteId(q.id);
    if (nextStatus === 'hired') {
      setHiringQuoteId(q.id);
    }
    try {
      await updateDoc(doc(db, 'quotes', q.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      // Notify provider about client's status decision
      const notifTitleMap: Partial<Record<QuoteStatus, string>> = {
        hired: `¡Contratación confirmada!: ${q.eventName}`,
        accepted: `Propuesta pre-aceptada: ${q.eventName}`,
        rejected: `Propuesta descartada: ${q.eventName}`,
        cancelled: `Solicitud cancelada: ${q.eventName}`,
      };
      const notifBodyMap: Partial<Record<QuoteStatus, string>> = {
        hired: `${q.clientName} contrató tu servicio por ${formatMXN(q.proposedAmount || 0)}. Revisa el seguimiento y contrato.`,
        accepted: `${q.clientName} eligió tu opción como favorita para "${q.eventName}".`,
        rejected: `${q.clientName} decidió descartar la cotización para "${q.eventName}".`,
        cancelled: `${q.clientName} canceló la solicitud de cotización para "${q.eventName}".`,
      };
      if (notifTitleMap[nextStatus] && q.providerOwnerId) {
        const notifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await setDoc(doc(db, 'notifications', notifId), {
          userId: q.providerOwnerId,
          title: (notifTitleMap[nextStatus] || '').slice(0, 120),
          body: (notifBodyMap[nextStatus] || '').slice(0, 300),
          type: 'quote',
          quoteId: q.id,
          read: false,
          linkTab: 'provider',
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      if (nextStatus === 'hired') {
        const amount = Math.max(0, Number(q.proposedAmount) || 0);
        const expId = `exp_qt_${q.id}`;
        const expRef = doc(db, 'events', q.eventId, 'expenses', expId);
        const existingExp = await getDoc(expRef);
        if (!existingExp.exists()) {
          await setDoc(expRef, {
            ownerId: user.uid,
            eventId: q.eventId,
            concept: `${q.serviceCategory || 'Servicio'} — ${q.providerName}`.slice(0, 140),
            category: (q.serviceCategory || 'Proveedor').slice(0, 80),
            providerName: (q.providerName || 'Proveedor').slice(0, 120),
            totalAmount: amount,
            paidAmount: 0,
            status: 'pending',
            dueDate: (q.eventDate || '').slice(0, 30),
            paymentMethod: 'bank_transfer',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        try {
          const matchedEvent = events.find((ev) => ev.id === q.eventId) || null;
          const matchedProvider = providers.find((p) => p.id === q.providerId) || null;
          const contractRes = await generateContractFromQuote({
            quote: { ...q, status: 'hired', proposedAmount: amount },
            actorUid: user.uid,
            actorName: profile?.displayName || user.displayName || q.clientName || 'Cliente FESTIVA',
            actorRole: 'client',
            clientProfile: profile,
            clientEmailFallback: user.email || '',
            eventRecord: matchedEvent,
            providerRecord: matchedProvider,
            initialStatus: 'pending_provider',
          });
          const hireNotice = `¡Listo! Contrataste a ${q.providerName}, sumamos el gasto a ${q.eventName} y se generó el contrato ${contractRes.folio} con términos y condiciones.`;
          setLastContractId(contractRes.contractId);
          setActionNotice(hireNotice);
          onOpenContracts?.(
            contractRes.contractId,
            contractRes.contract,
            contractRes.version || null,
            hireNotice
          );
        } catch (contractErr) {
          const errDetail =
            contractErr instanceof Error
              ? contractErr.message
              : 'Error inesperado al generar el contrato digital.';
          setActionError(
            `Contrataste a ${q.providerName} y registramos el gasto, pero no pudimos generar el contrato en este intento (${errDetail}). Usa "Formalizar contrato" para reintentar.`
          );
        }
      } else {
        setActionNotice(`Estado actualizado: ${QUOTE_STATUS_LABEL[nextStatus]}.`);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No pudimos actualizar esta cotización.');
    } finally {
      setBusyQuoteId(null);
      setHiringQuoteId(null);
    }
  }

  async function handleGenerateMissingContract(q: Quote) {
    if (!user || generatingContractForId === q.id) return;
    setGeneratingContractForId(q.id);
    setActionNotice(null);
    setActionError(null);
    try {
      const matchedEvent = events.find((ev) => ev.id === q.eventId) || null;
      const matchedProvider = providers.find((p) => p.id === q.providerId) || null;
      const res = await generateContractFromQuote({
        quote: q,
        actorUid: user.uid,
        actorName:
          viewerRole === 'provider'
            ? q.providerName
            : profile?.displayName || user.displayName || q.clientName,
        actorRole: viewerRole === 'provider' ? 'provider' : 'client',
        clientProfile: viewerRole === 'client' ? profile : undefined,
        clientEmailFallback: viewerRole === 'client' ? user.email || '' : '',
        eventRecord: matchedEvent,
        providerRecord: matchedProvider,
        initialStatus: 'pending_provider',
      });
      const readyNotice = `Contrato digital ${res.folio} generado correctamente con términos y condiciones.`;
      setLastContractId(res.contractId);
      setActionNotice(readyNotice);
      onOpenContracts?.(res.contractId, res.contract, res.version || null, readyNotice);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No pudimos generar el contrato en este momento.');
    } finally {
      setGeneratingContractForId(null);
    }
  }

  return (
    <div className="space-y-6">
      <FestivaSectionHeader
        kicker={viewerRole === 'provider' ? 'Solicitudes y seguimiento' : 'Precios y contrataciones'}
        title={viewerRole === 'provider' ? 'Cotizaciones recibidas' : 'Compara y sigue tus contrataciones'}
        subtitle={
          viewerRole === 'provider'
            ? 'Consulta cada solicitud de clientes, el estado en tiempo real y su contrato.'
            : 'Revisa precios en MXN, contrata en un clic y da seguimiento continuo hasta tu evento.'
        }
        action={
          viewerRole === 'provider' ? (
            <FestivaButton variant="primary" size="md" onClick={() => onOpenProviderPortal?.()}>
              Gestionar en Mi negocio
            </FestivaButton>
          ) : (
            <FestivaButton variant="primary" size="md" onClick={onNavigateMarketplace}>
              Pedir otro precio
            </FestivaButton>
          )
        }
      />

      {actionError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          <div className="flex items-center gap-2">
            <XCircle className="h-4 w-4 text-red-700 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="font-bold text-red-800 hover:underline shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {actionNotice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#B9DFBC] bg-[#EDF7EE] px-4 py-3 text-xs text-[#1B5E20]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#2E7D32] shrink-0" />
            <span>{actionNotice}</span>
          </div>
          {lastContractId && onOpenContracts && (
            <FestivaButton variant="dark" size="sm" onClick={() => onOpenContracts(lastContractId)}>
              <FileCheck2 className="h-3.5 w-3.5 text-[#B9DFBC]" />
              <span>Abrir contrato</span>
            </FestivaButton>
          )}
        </div>
      )}

      {/* Floating Filter Tabs */}
      <div className="sticky top-2 z-20 flex items-center gap-1 rounded-2xl border border-[#E5D7D3] bg-white/95 backdrop-blur-md p-1.5 shadow-md w-fit overflow-x-auto max-w-full">
        {[
          { id: 'all', label: `Todas (${roleQuotes.length})` },
          { id: 'active', label: 'En proceso' },
          { id: 'hired', label: 'Contratadas' },
          { id: 'history', label: 'Historial cerrado' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id as typeof filter)}
            className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              filter === t.id ? 'bg-[#2E7D32] text-white shadow-xs' : 'text-[#6E5A58] hover:text-[#1F1112]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Side-by-side Comparison Matrix */}
      {comparedQuotes.length >= 2 && (
        <FestivaCard padding="md" className="rounded-2xl border-[#C81E2B]/35 border-t-4 border-t-[#2E7D32] overflow-x-auto">
          <div className="flex items-center justify-between pb-3 border-b border-[#E5D7D3]">
            <h2 className="font-display text-lg font-bold text-[#1F1112] flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-[#C81E2B]" />
              Comparando opciones ({comparedQuotes.length})
              <FestivaMarkSVG className="h-7 w-7 hidden sm:inline-block" />
            </h2>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-xs font-semibold text-[#6E5A58] hover:text-[#1F1112]"
            >
              Dejar de comparar
            </button>
          </div>
          <table className="mt-3 w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5D7D3] text-[#6E5A58]">
                <th className="py-2 pr-4 font-semibold">Concepto</th>
                {comparedQuotes.map((cq) => (
                  <th key={cq.id} className="py-2 px-3 font-bold text-[#1F1112]">{cq.providerName}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5D7D3]">
              <tr>
                <td className="py-2.5 pr-4 text-[#6E5A58]">Categoría</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 text-[#1F1112]">{cq.serviceCategory || 'Servicio'}</td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#6E5A58]">Monto cotizado</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 font-mono font-bold text-[#C81E2B] tabular-nums">
                    {typeof cq.proposedAmount === 'number' ? formatMXN(cq.proposedAmount) : 'Pendiente'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#6E5A58]">Anticipo solicitado</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 font-mono tabular-nums text-[#1F1112]">
                    {typeof cq.depositRequired === 'number' ? formatMXN(cq.depositRequired) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#6E5A58]">Vigencia</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 text-[#1F1112]">{cq.validUntil ? formatDateEs(cq.validUntil) : '—'}</td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#6E5A58]">Detalle</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 max-w-xs text-[#6E5A58]">{cq.proposalDetails || cq.requestNotes}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </FestivaCard>
      )}

      {/* Quotes List */}
      {filteredQuotes.length === 0 ? (
        <FestivaCard padding="none" className="rounded-2xl overflow-hidden text-center">
          <div className="h-2 w-full festiva-leaf-ribbon" aria-hidden="true" />
          <div className="p-8">
            <FestivaMarkSVG className="mx-auto h-16 w-16" />
            <h3 className="mt-2 text-base font-bold text-[#1F1112]">Todavía no hay solicitudes aquí</h3>
            <p className="mt-1 text-xs text-[#6E5A58]">
              Entra a Explorar para pedir precios reales a proveedores.
            </p>
          </div>
        </FestivaCard>
      ) : (
        <div className="space-y-4">
          {filteredQuotes.map((q) => {
            const linkedContract = contracts.find((c) => c.quoteId === q.id) || null;
            return (
              <article key={q.id} className="festiva-card rounded-2xl border-t-4 border-t-[#2E7D32] p-5 space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-medium text-[#6E5A58]">
                        {q.eventName} · {q.serviceCategory || 'Servicio'}
                      </p>
                      <FestivaStatusBadge tone={QUOTE_STATUS_TONE[q.status]}>
                        {QUOTE_STATUS_LABEL[q.status]}
                      </FestivaStatusBadge>
                    </div>
                    <h3 className="mt-1 text-lg font-bold text-[#1F1112]">
                      {viewerRole === 'provider' ? `${q.clientName} (${q.requestedPackage || 'Servicio'})` : q.providerName}
                    </h3>
                    {q.eventDate && (
                      <p className="text-xs text-[#6E5A58]">
                        Fecha del evento: {formatDateEs(q.eventDate)}
                        {q.eventLocation ? ` · ${q.eventLocation}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    {typeof q.proposedAmount === 'number' ? (
                      <>
                        <p className="font-mono text-xl font-bold text-[#C81E2B] tabular-nums">
                          {formatMXN(q.proposedAmount)}
                        </p>
                        {typeof q.depositRequired === 'number' && q.depositRequired > 0 && (
                          <p className="text-xs text-[#6E5A58] font-mono tabular-nums">
                            Anticipo: {formatMXN(q.depositRequired)}
                          </p>
                        )}
                      </>
                    ) : (
                      <FestivaStatusBadge tone="warning">Esperando respuesta</FestivaStatusBadge>
                    )}
                  </div>
                </div>

                <p className="text-xs text-[#6E5A58]">
                  <strong className="text-[#1F1112]">
                    {viewerRole === 'provider' ? 'Lo que solicitó:' : 'Lo que pediste:'}
                  </strong>{' '}
                  {q.requestNotes}
                </p>

                {q.proposalDetails && (
                  <div className="rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5 text-xs">
                    <p className="font-bold text-[#1F1112]">
                      {viewerRole === 'provider' ? 'Tu propuesta:' : 'Lo que te ofrece:'}
                    </p>
                    <p className="mt-1 text-[#6E5A58] whitespace-pre-line">{q.proposalDetails}</p>
                    {q.validUntil && (
                      <p className="mt-1 text-[11px] text-[#6E5A58]">Válido hasta: {formatDateEs(q.validUntil)}</p>
                    )}
                  </div>
                )}

                <HiringTimeline
                  quote={q}
                  contract={linkedContract}
                  viewerRole={viewerRole}
                />

                <div className="pt-1 flex flex-wrap items-center gap-2.5">
                  {viewerRole === 'client' && typeof q.proposedAmount === 'number' && (
                    <button
                      type="button"
                      onClick={() => toggleCompare(q.id)}
                      className={`min-h-[40px] rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        compareIds.includes(q.id)
                          ? 'border-[#C81E2B] bg-[#FDF1F2] text-[#9E1420]'
                          : 'border-[#E5D7D3] bg-white text-[#1F1112] hover:bg-[#FAF7F5]'
                      }`}
                    >
                      {compareIds.includes(q.id) ? 'En comparador' : 'Comparar'}
                    </button>
                  )}

                  {viewerRole === 'provider' && q.status === 'requested' && onOpenProviderPortal && (
                    <FestivaButton variant="leaf" size="sm" onClick={onOpenProviderPortal}>
                      Responder con precio en Mi negocio
                    </FestivaButton>
                  )}

                  {viewerRole === 'client' && q.status === 'requested' && (
                    <FestivaButton
                      variant="danger"
                      size="sm"
                      disabled={busyQuoteId === q.id || hiringQuoteId === q.id}
                      onClick={() => handleUpdateQuoteStatus(q, 'cancelled')}
                    >
                      {busyQuoteId === q.id ? 'Cancelando...' : 'Cancelar'}
                    </FestivaButton>
                  )}

                  {viewerRole === 'client' && q.status === 'quoted' && (
                    <>
                      <FestivaButton
                        variant="primary"
                        size="sm"
                        disabled={busyQuoteId === q.id || hiringQuoteId === q.id}
                        onClick={() => handleUpdateQuoteStatus(q, 'hired')}
                      >
                        <Briefcase className="h-3.5 w-3.5" />
                        {hiringQuoteId === q.id ? 'Generando contrato...' : 'Elegir y contratar'}
                      </FestivaButton>
                      <FestivaButton
                        variant="secondary"
                        size="sm"
                        disabled={busyQuoteId === q.id || hiringQuoteId === q.id}
                        onClick={() => handleUpdateQuoteStatus(q, 'accepted')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#2E7D32]" />
                        Me gusta esta opción
                      </FestivaButton>
                      <FestivaButton
                        variant="danger"
                        size="sm"
                        disabled={busyQuoteId === q.id || hiringQuoteId === q.id}
                        onClick={() => handleUpdateQuoteStatus(q, 'rejected')}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Descartar
                      </FestivaButton>
                    </>
                  )}

                  {viewerRole === 'client' && q.status === 'accepted' && (
                    <FestivaButton
                      variant="primary"
                      size="sm"
                      disabled={busyQuoteId === q.id || hiringQuoteId === q.id}
                      onClick={() => handleUpdateQuoteStatus(q, 'hired')}
                    >
                      <Briefcase className="h-3.5 w-3.5" />
                      {hiringQuoteId === q.id ? 'Generando contrato...' : 'Confirmar contratación'}
                    </FestivaButton>
                  )}

                  {q.status === 'hired' && (
                    linkedContract ? (
                      <FestivaButton variant="dark" size="sm" onClick={() => onOpenContracts?.(linkedContract.id)}>
                        <FileCheck2 className="h-3.5 w-3.5 text-[#B9DFBC]" />
                        Ver contrato · {linkedContract.folio} ({CONTRACT_STATUS_LABELS[linkedContract.status]})
                      </FestivaButton>
                    ) : (
                      <FestivaButton
                        variant="secondary"
                        size="sm"
                        disabled={generatingContractForId === q.id}
                        onClick={() => handleGenerateMissingContract(q)}
                      >
                        <FileCheck2 className="h-3.5 w-3.5 text-[#C81E2B]" />
                        {generatingContractForId === q.id ? 'Generando contrato...' : 'Formalizar contrato'}
                      </FestivaButton>
                    )
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
