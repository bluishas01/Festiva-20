import React, { useMemo, useState } from 'react';
import { doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, XCircle, Briefcase, FileText, ArrowRightLeft, FileCheck2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { CONTRACT_STATUS_LABELS } from '../lib/contractEngine';
import { generateContractFromQuote } from '../lib/contractService';
import {
  formatDateEs,
  formatMXN,
  type ContractRecord,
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
  onNavigateMarketplace: () => void;
  onOpenContracts?: (contractId?: string) => void;
}

const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  requested: 'Solicitud enviada',
  quoted: 'Propuesta recibida',
  accepted: 'Aceptada',
  hired: 'Contratada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
};

export const QuotesHub: React.FC<QuotesHubProps> = ({
  quotes,
  contracts = [],
  events = [],
  providers = [],
  onNavigateMarketplace,
  onOpenContracts,
}) => {
  const { user, profile } = useAuth();
  const [filter, setFilter] = useState<'all' | 'active' | 'hired' | 'history'>('all');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [generatingContractForId, setGeneratingContractForId] = useState<string | null>(null);

  const clientQuotes = useMemo(
    () => quotes.filter((q) => user && q.clientId === user.uid),
    [quotes, user]
  );

  const filteredQuotes = useMemo(() => {
    return clientQuotes.filter((q) => {
      if (filter === 'active') return q.status === 'requested' || q.status === 'quoted' || q.status === 'accepted';
      if (filter === 'hired') return q.status === 'hired';
      if (filter === 'history') return q.status === 'rejected' || q.status === 'cancelled';
      return true;
    });
  }, [clientQuotes, filter]);

  const comparedQuotes = clientQuotes.filter((q) => compareIds.includes(q.id));

  function toggleCompare(id: string) {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  }

  async function handleUpdateQuoteStatus(q: Quote, nextStatus: QuoteStatus) {
    if (!user) return;
    setActionNotice(null);
    try {
      await updateDoc(doc(db, 'quotes', q.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      if (nextStatus === 'hired' && typeof q.proposedAmount === 'number') {
        const expId = `exp_qt_${q.id}`;
        await setDoc(doc(db, 'events', q.eventId, 'expenses', expId), {
          ownerId: user.uid,
          eventId: q.eventId,
          concept: `${q.serviceCategory || 'Servicio'} — ${q.providerName}`.slice(0, 140),
          category: (q.serviceCategory || 'Proveedor').slice(0, 80),
          providerName: q.providerName.slice(0, 120),
          totalAmount: q.proposedAmount,
          paidAmount: 0,
          status: 'pending',
          dueDate: q.eventDate || '',
          paymentMethod: 'bank_transfer',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        try {
          const matchedEvent = events.find((ev) => ev.id === q.eventId) || null;
          const matchedProvider = providers.find((p) => p.id === q.providerId) || null;
          const contractRes = await generateContractFromQuote({
            quote: { ...q, status: 'hired' },
            actorUid: user.uid,
            actorName: profile?.displayName || user.displayName || q.clientName,
            actorRole: 'client',
            clientProfile: profile,
            clientEmailFallback: user.email || '',
            eventRecord: matchedEvent,
            providerRecord: matchedProvider,
            initialStatus: 'pending_provider',
          });
          setActionNotice(
            `¡Listo! Contrataste a ${q.providerName}, sumamos el gasto a ${q.eventName} y se generó el contrato ${contractRes.folio} (pendiente de aceptación electrónica).`
          );
        } catch {
          setActionNotice(
            `Contrataste a ${q.providerName} y sumamos el gasto a ${q.eventName}. Puedes generar o revisar el contrato digital desde la pestaña Contratos.`
          );
        }
      } else {
        setActionNotice(`Estado actualizado: ${QUOTE_STATUS_LABEL[nextStatus]}.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `quotes/${q.id}`);
    }
  }

  async function handleGenerateMissingContract(q: Quote) {
    if (!user) return;
    setGeneratingContractForId(q.id);
    setActionNotice(null);
    try {
      const matchedEvent = events.find((ev) => ev.id === q.eventId) || null;
      const matchedProvider = providers.find((p) => p.id === q.providerId) || null;
      const res = await generateContractFromQuote({
        quote: q,
        actorUid: user.uid,
        actorName: profile?.displayName || user.displayName || q.clientName,
        actorRole: 'client',
        clientProfile: profile,
        clientEmailFallback: user.email || '',
        eventRecord: matchedEvent,
        providerRecord: matchedProvider,
        initialStatus: 'pending_provider',
      });
      setActionNotice(`Contrato digital ${res.folio} generado correctamente.`);
      onOpenContracts?.(res.contractId);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'No pudimos generar el contrato en este momento.');
    } finally {
      setGeneratingContractForId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#D90479]">
            Precios y contrataciones
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#0F0F12]">
            Compara tus opciones
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Revisa los precios que te enviaron, compáralos en MXN y elige el mejor para tu fiesta.
          </p>
        </div>

        <button
          type="button"
          onClick={onNavigateMarketplace}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#D90479] px-5 py-2 text-xs font-semibold text-white hover:bg-[#B80366] transition-colors whitespace-nowrap shrink-0"
        >
          Pedir otro precio
        </button>
      </div>

      {actionNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>{actionNotice}</span>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 rounded-2xl bg-[#EAECEF] p-1 w-fit overflow-x-auto max-w-full">
        {[
          { id: 'all', label: `Todas (${clientQuotes.length})` },
          { id: 'active', label: 'En proceso' },
          { id: 'hired', label: 'Contratadas' },
          { id: 'history', label: 'Historial cerrado' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id as typeof filter)}
            className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              filter === t.id ? 'bg-[#0F0F12] text-white' : 'text-[#6B7280] hover:text-[#0F0F12]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Side-by-side Comparison Matrix */}
      {comparedQuotes.length >= 2 && (
        <div className="festiva-card rounded-2xl border-[#D90479]/30 p-5 overflow-x-auto">
          <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB]">
            <h2 className="font-display text-lg font-bold text-[#0F0F12] flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-[#D90479]" />
              Comparando opciones ({comparedQuotes.length})
            </h2>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-xs font-semibold text-[#6B7280] hover:text-[#0F0F12]"
            >
              Dejar de comparar
            </button>
          </div>
          <table className="mt-3 w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                <th className="py-2 pr-4 font-semibold">Concepto</th>
                {comparedQuotes.map((cq) => (
                  <th key={cq.id} className="py-2 px-3 font-bold text-[#0F0F12]">{cq.providerName}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              <tr>
                <td className="py-2.5 pr-4 text-[#6B7280]">Categoría</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 text-[#0F0F12]">{cq.serviceCategory || 'Servicio'}</td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#6B7280]">Monto cotizado</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 font-mono font-bold text-[#D90479] tabular-nums">
                    {typeof cq.proposedAmount === 'number' ? formatMXN(cq.proposedAmount) : 'Pendiente'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#6B7280]">Anticipo solicitado</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 font-mono tabular-nums text-[#0F0F12]">
                    {typeof cq.depositRequired === 'number' ? formatMXN(cq.depositRequired) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#6B7280]">Vigencia</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 text-[#0F0F12]">{cq.validUntil ? formatDateEs(cq.validUntil) : '—'}</td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#6B7280]">Detalle</td>
                {comparedQuotes.map((cq) => (
                  <td key={cq.id} className="py-2.5 px-3 max-w-xs text-[#6B7280]">{cq.proposalDetails || cq.requestNotes}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Quotes List */}
      {filteredQuotes.length === 0 ? (
        <div className="festiva-card rounded-2xl p-10 text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDF2F8] text-[#D90479]">
            <FileText className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-bold text-[#0F0F12]">Todavía no hay solicitudes aquí</h3>
          <p className="mt-1 text-xs text-[#6B7280]">
            Entra a Explorar para pedir precios reales a proveedores.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredQuotes.map((q) => (
            <article key={q.id} className="festiva-card rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[#6B7280]">
                    {q.eventName} · {q.serviceCategory || 'Servicio'} · {QUOTE_STATUS_LABEL[q.status]}
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-[#0F0F12]">{q.providerName}</h3>
                </div>
                <div className="text-right">
                  {typeof q.proposedAmount === 'number' ? (
                    <>
                      <p className="font-mono text-xl font-bold text-[#D90479] tabular-nums">
                        {formatMXN(q.proposedAmount)}
                      </p>
                      {typeof q.depositRequired === 'number' && (
                        <p className="text-xs text-[#6B7280] font-mono tabular-nums">
                          Anticipo: {formatMXN(q.depositRequired)}
                        </p>
                      )}
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-amber-700">Esperando respuesta</span>
                  )}
                </div>
              </div>

              <p className="text-xs text-[#6B7280]">
                <strong className="text-[#0F0F12]">Lo que pediste:</strong> {q.requestNotes}
              </p>

              {q.proposalDetails && (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F5F5F7] p-3.5 text-xs">
                  <p className="font-bold text-[#0F0F12]">Lo que te ofrece:</p>
                  <p className="mt-1 text-[#6B7280]">{q.proposalDetails}</p>
                  {q.validUntil && (
                    <p className="mt-1 text-[11px] text-[#6B7280]">Válido hasta: {formatDateEs(q.validUntil)}</p>
                  )}
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center gap-2.5">
                {typeof q.proposedAmount === 'number' && (
                  <button
                    type="button"
                    onClick={() => toggleCompare(q.id)}
                    className={`min-h-[40px] rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      compareIds.includes(q.id)
                        ? 'border-[#D90479] bg-[#FDF2F8] text-[#0F0F12]'
                        : 'border-[#E5E7EB] bg-white text-[#0F0F12] hover:bg-[#F5F5F7]'
                    }`}
                  >
                    {compareIds.includes(q.id) ? 'En comparador' : 'Comparar'}
                  </button>
                )}

                {q.status === 'requested' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateQuoteStatus(q, 'cancelled')}
                    className="min-h-[40px] rounded-xl border border-red-200 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    Cancelar
                  </button>
                )}

                {q.status === 'quoted' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleUpdateQuoteStatus(q, 'hired')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#D90479] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#B80366]"
                    >
                      <Briefcase className="h-3.5 w-3.5" />
                      Elegir y contratar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateQuoteStatus(q, 'accepted')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F0F12] hover:bg-[#F5F5F7]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#D90479]" />
                      Me gusta esta opción
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateQuoteStatus(q, 'rejected')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Descartar
                    </button>
                  </>
                )}

                {q.status === 'accepted' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateQuoteStatus(q, 'hired')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#D90479] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#B80366]"
                  >
                    <Briefcase className="h-3.5 w-3.5" />
                    Confirmar contratación
                  </button>
                )}

                {q.status === 'hired' && (() => {
                  const linkedContract = contracts.find((c) => c.quoteId === q.id);
                  if (linkedContract) {
                    return (
                      <button
                        type="button"
                        onClick={() => onOpenContracts?.(linkedContract.id)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F0F12] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#27272F]"
                      >
                        <FileCheck2 className="h-3.5 w-3.5 text-[#D90479]" />
                        Ver contrato · {linkedContract.folio} ({CONTRACT_STATUS_LABELS[linkedContract.status]})
                      </button>
                    );
                  }
                  return (
                    <button
                      type="button"
                      disabled={generatingContractForId === q.id}
                      onClick={() => handleGenerateMissingContract(q)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-4 py-1.5 text-xs font-semibold text-[#0F0F12] hover:bg-[#F5F5F7] disabled:opacity-60"
                    >
                      <FileCheck2 className="h-3.5 w-3.5 text-[#D90479]" />
                      {generatingContractForId === q.id ? 'Generando contrato...' : 'Generar contrato PDF'}
                    </button>
                  );
                })()}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
