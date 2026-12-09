import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Webhook,
} from 'lucide-react';

import { getAuthHeaders } from '../../lib/firebase';
import {
  formatMXN,
  type ContractRecord,
  type PaymentRecord,
  type PaymentStatus,
  type RefundIntentRecord,
} from '../../types/festiva';
import {
  FestivaButton,
  FestivaCard,
  FestivaStatCard,
  FestivaStatusBadge,
  festivaInputClass,
} from '../ui/FestivaUI';

export interface WebhookEventRecord {
  id: string;
  paymentId: string;
  internalPaymentId?: string;
  contractId?: string;
  externalReference?: string;
  topic?: string;
  verifiedAmount?: number;
  processed?: boolean;
  status?: string;
  discrepancy?: boolean;
  anomalyReason?: string;
  lastError?: string;
  lastErrorAt?: string;
  processedAt?: string;
  receivedAt?: string;
}

export interface PaymentAuditLogRecord {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  contractId?: string;
  paymentId?: string;
  refundIntentId?: string;
  refundId?: string;
  amount?: number;
  recoveredFromPending?: boolean;
  contractPaymentStatus?: string;
  reason?: string;
  timestamp: string;
  result: string;
}

interface AdminPaymentsPanelProps {
  contracts: ContractRecord[];
  payments: PaymentRecord[];
  refundIntents: RefundIntentRecord[];
  webhookEvents: WebhookEventRecord[];
  auditLogs: PaymentAuditLogRecord[];
  onSuccessMessage: (message: string) => void;
  onErrorMessage: (message: string) => void;
  onAfterRefund?: (contractId: string, refundId: string, amount: number, reason: string) => Promise<void>;
}

const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: 'Pendiente',
  approved: 'Aprobado',
  rejected: 'Rechazado',
  cancelled: 'Cancelado',
  refunded: 'Reembolsado',
  partially_refunded: 'Reembolso parcial',
  under_review: 'En revisión',
};

const PAYMENT_TYPE_LABEL: Record<PaymentRecord['paymentType'], string> = {
  deposit: 'Anticipo',
  partial: 'Abono',
  final: 'Liquidación',
};

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function getPaymentBadgeTone(status: PaymentStatus): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'approved') return 'success';
  if (status === 'partially_refunded' || status === 'pending') return 'warning';
  if (status === 'under_review' || status === 'rejected') return 'danger';
  return 'neutral';
}

function getPaymentRemainingOnGateway(p: PaymentRecord): number {
  const captured = round2(Number(p.verifiedAmount ?? p.expectedAmount) || 0);
  const refunded = round2(Number(p.refundAppliedAmount ?? p.refundedAmount ?? 0) || 0);
  return round2(Math.max(0, captured - refunded));
}

function getContractRemainingPolicyRefund(c: ContractRecord): number {
  const authorized = round2(Math.max(0, Number(c.splitClientRefund ?? 0)));
  const alreadyRefunded = round2(Math.max(0, Number(c.refundedAmountTotal ?? 0)));
  const remaining = round2(Math.max(0, authorized - alreadyRefunded));
  const netPaid = round2(Math.max(0, Number(c.paidAmount ?? 0)));
  return round2(Math.min(remaining, netPaid));
}

export const AdminPaymentsPanel: React.FC<AdminPaymentsPanelProps> = ({
  contracts,
  payments,
  refundIntents,
  webhookEvents,
  auditLogs,
  onSuccessMessage,
  onErrorMessage,
  onAfterRefund,
}) => {
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'approved' | 'review' | 'pending'>('all');
  const [refundModalContract, setRefundModalContract] = useState<ContractRecord | null>(null);
  const [selectedMpPaymentId, setSelectedMpPaymentId] = useState('');
  const [refundAmountInput, setRefundAmountInput] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [submittingRefund, setSubmittingRefund] = useState(false);

  const paymentsByContract = useMemo(() => {
    const map = new Map<string, PaymentRecord[]>();
    for (const p of payments) {
      const list = map.get(p.contractId) || [];
      list.push(p);
      map.set(p.contractId, list);
    }
    return map;
  }, [payments]);

  const approvedPayments = useMemo(
    () => payments.filter((p) => p.paymentStatus === 'approved' || p.paymentStatus === 'partially_refunded' || p.paymentStatus === 'refunded'),
    [payments]
  );

  const reviewOrAnomalyPayments = useMemo(
    () => payments.filter((p) => p.paymentStatus === 'under_review' || Boolean(p.anomalyReason)),
    [payments]
  );

  const incidentContracts = useMemo(
    () => contracts.filter((c) => c.financialIncident === true || c.status === 'disputed'),
    [contracts]
  );

  const cancelledContractsWithFunds = useMemo(() => {
    return contracts.filter((c) => {
      if (c.status !== 'cancelled') return false;
      const contractPayments = paymentsByContract.get(c.id) || [];
      return (
        (Number(c.paidAmount) || 0) > 0 ||
        (Number(c.splitClientRefund) || 0) > 0 ||
        (Number(c.refundedAmountTotal) || 0) > 0 ||
        contractPayments.some((p) => p.appliedToContract)
      );
    });
  }, [contracts, paymentsByContract]);

  const contractsPendingRefundCount = useMemo(() => {
    return cancelledContractsWithFunds.filter((c) => {
      const policyRemaining = getContractRemainingPolicyRefund(c);
      if (policyRemaining <= 0.01) return false;
      const eligiblePays = (paymentsByContract.get(c.id) || []).filter(
        (p) =>
          p.appliedToContract &&
          Boolean(p.mercadoPagoPaymentId) &&
          (p.paymentStatus === 'approved' || p.paymentStatus === 'partially_refunded') &&
          getPaymentRemainingOnGateway(p) > 0.01
      );
      return eligiblePays.length > 0;
    }).length;
  }, [cancelledContractsWithFunds, paymentsByContract]);

  const totalVerifiedCollected = useMemo(
    () =>
      round2(
        approvedPayments
          .filter((p) => p.appliedToContract)
          .reduce((acc, p) => acc + (Number(p.verifiedAmount ?? p.expectedAmount) || 0), 0)
      ),
    [approvedPayments]
  );

  const reconciledRefunds = useMemo(
    () => refundIntents.filter((ri) => ri.status === 'reconciled'),
    [refundIntents]
  );

  const filteredPayments = useMemo(() => {
    if (paymentFilter === 'approved') {
      return payments.filter((p) => p.paymentStatus === 'approved' || p.paymentStatus === 'partially_refunded' || p.paymentStatus === 'refunded');
    }
    if (paymentFilter === 'review') {
      return payments.filter((p) => p.paymentStatus === 'under_review' || Boolean(p.anomalyReason));
    }
    if (paymentFilter === 'pending') {
      return payments.filter((p) => p.paymentStatus === 'pending' || p.paymentStatus === 'rejected' || p.paymentStatus === 'cancelled');
    }
    return payments;
  }, [payments, paymentFilter]);

  const modalEligiblePayments = useMemo(() => {
    if (!refundModalContract) return [];
    return (paymentsByContract.get(refundModalContract.id) || []).filter(
      (p) =>
        p.appliedToContract &&
        Boolean(p.mercadoPagoPaymentId) &&
        (p.paymentStatus === 'approved' || p.paymentStatus === 'partially_refunded') &&
        getPaymentRemainingOnGateway(p) > 0.01
    );
  }, [refundModalContract, paymentsByContract]);

  const selectedPaymentRecord = useMemo(
    () => modalEligiblePayments.find((p) => p.mercadoPagoPaymentId === selectedMpPaymentId) || null,
    [modalEligiblePayments, selectedMpPaymentId]
  );

  const modalMaxAmount = useMemo(() => {
    if (!refundModalContract || !selectedPaymentRecord) return 0;
    const onGateway = getPaymentRemainingOnGateway(selectedPaymentRecord);
    const byPolicy = getContractRemainingPolicyRefund(refundModalContract);
    return round2(Math.max(0, Math.min(onGateway, byPolicy)));
  }, [refundModalContract, selectedPaymentRecord]);

  function openRefundModal(contract: ContractRecord) {
    const eligible = (paymentsByContract.get(contract.id) || []).filter(
      (p) =>
        p.appliedToContract &&
        Boolean(p.mercadoPagoPaymentId) &&
        (p.paymentStatus === 'approved' || p.paymentStatus === 'partially_refunded') &&
        getPaymentRemainingOnGateway(p) > 0.01
    );
    const firstPay = eligible[0];
    const defaultMpId = firstPay?.mercadoPagoPaymentId || '';
    const policyCap = getContractRemainingPolicyRefund(contract);
    const gatewayCap = firstPay ? getPaymentRemainingOnGateway(firstPay) : 0;
    const suggested = round2(Math.min(policyCap, gatewayCap));

    setRefundModalContract(contract);
    setSelectedMpPaymentId(defaultMpId);
    setRefundAmountInput(suggested > 0 ? suggested.toFixed(2) : '');
    setRefundReason('Reembolso autorizado conforme a política de cancelación FESTIVA');
    setModalError(null);
  }

  function handleSelectModalPayment(mpPaymentId: string) {
    setSelectedMpPaymentId(mpPaymentId);
    if (!refundModalContract) return;
    const pay = modalEligiblePayments.find((p) => p.mercadoPagoPaymentId === mpPaymentId);
    if (!pay) return;
    const suggested = round2(
      Math.min(getPaymentRemainingOnGateway(pay), getContractRemainingPolicyRefund(refundModalContract))
    );
    setRefundAmountInput(suggested > 0 ? suggested.toFixed(2) : '');
    setModalError(null);
  }

  async function handleSubmitRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!refundModalContract || submittingRefund) return;
    setModalError(null);

    const mpId = selectedMpPaymentId.trim();
    const parsedAmount = round2(Number(refundAmountInput));
    const cleanReason = refundReason.trim();

    if (!mpId) {
      setModalError('Selecciona un pago de Mercado Pago elegible para reembolso.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setModalError('Ingresa un monto de reembolso mayor a $0.00 MXN.');
      return;
    }
    if (parsedAmount > modalMaxAmount + 0.01) {
      setModalError(`El monto no puede exceder el saldo reembolsable autorizado (${formatMXN(modalMaxAmount)}).`);
      return;
    }
    if (cleanReason.length < 4) {
      setModalError('Indica un motivo claro para la bitácora de auditoría (mínimo 4 caracteres).');
      return;
    }

    setSubmittingRefund(true);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/admin/payments/refund', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          paymentId: mpId,
          contractId: refundModalContract.id,
          amount: parsedAmount,
          reason: cleanReason,
        }),
      });
      const payload = (await resp.json().catch(() => ({}))) as {
        success?: boolean;
        refundId?: string;
        amount?: number;
        message?: string;
        error?: string;
      };

      if (!resp.ok || !payload.success) {
        const errMsg = payload.error || 'No se pudo ejecutar el reembolso en Mercado Pago.';
        setModalError(errMsg);
        onErrorMessage(errMsg);
        return;
      }

      const confirmedRefundId = payload.refundId || 'verificado';
      const confirmedAmount = Number(payload.amount ?? parsedAmount);
      if (onAfterRefund) {
        await onAfterRefund(refundModalContract.id, confirmedRefundId, confirmedAmount, cleanReason);
      }
      onSuccessMessage(
        payload.message ||
          `Reembolso por $${confirmedAmount.toFixed(2)} MXN ejecutado en Mercado Pago (ID ${confirmedRefundId}).`
      );
      setRefundModalContract(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error de red al procesar el reembolso.';
      setModalError(msg);
      onErrorMessage(msg);
    } finally {
      setSubmittingRefund(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <FestivaStatCard label="Cobros verificados" value={formatMXN(totalVerifiedCollected)} valueTone="success" />
        <FestivaStatCard label="Por reembolsar" value={contractsPendingRefundCount} valueTone="warning" />
        <FestivaStatCard label="Reembolsos conciliados" value={reconciledRefunds.length} />
        <FestivaStatCard
          label="Incidencias / Revisión"
          value={reviewOrAnomalyPayments.length + incidentContracts.length}
          valueTone={reviewOrAnomalyPayments.length + incidentContracts.length > 0 ? 'magenta' : 'default'}
        />
      </div>

      {/* Incidentes / Disputas */}
      {incidentContracts.length > 0 && (
        <FestivaCard className="space-y-3 border-t-4 border-t-[#C81E2B]">
          <div className="flex items-center gap-2 text-[#9F1420]">
            <ShieldAlert className="h-5 w-5" />
            <h2 className="font-display text-lg font-extrabold">Contratos con incidencia financiera o disputa ({incidentContracts.length})</h2>
          </div>
          <div className="divide-y divide-[#E5D7D3] text-xs">
            {incidentContracts.map((c) => (
              <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-bold text-[#1F1112]">
                    {c.folio} · {c.eventName} ({c.status})
                  </p>
                  <p className="text-[#6E5A58]">
                    {c.clientName} y {c.providerBusinessName} · Pagado: {formatMXN(c.paidAmount || 0)} / Total: {formatMXN(c.totalAmount)}
                  </p>
                  {(c.financialIncidentReason || c.disputeReason) && (
                    <p className="text-[#9F1420] font-medium">
                      Detalle: {c.financialIncidentReason || c.disputeReason}
                    </p>
                  )}
                </div>
                <FestivaStatusBadge tone="danger">
                  {c.financialIncident ? 'Incidencia abierta' : 'En disputa'}
                </FestivaStatusBadge>
              </div>
            ))}
          </div>
        </FestivaCard>
      )}

      {/* Contratos cancelados elegibles para reembolso */}
      <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#1F1112]">
              Contratos cancelados y ejecución de reembolsos ({cancelledContractsWithFunds.length})
            </h2>
            <p className="text-xs text-[#6E5A58]">
              Reembolsos autorizados por política del servidor y ejecutados directamente vía Mercado Pago con idempotencia atómica.
            </p>
          </div>
        </div>

        {cancelledContractsWithFunds.length === 0 ? (
          <p className="text-xs text-[#6E5A58]">No hay contratos cancelados con pagos registrados.</p>
        ) : (
          <div className="divide-y divide-[#E5D7D3] text-xs">
            {cancelledContractsWithFunds.map((c) => {
              const policyAuthorized = round2(Number(c.splitClientRefund ?? 0));
              const alreadyRefunded = round2(Number(c.refundedAmountTotal ?? 0));
              const remainingPolicy = getContractRemainingPolicyRefund(c);
              const eligiblePays = (paymentsByContract.get(c.id) || []).filter(
                (p) =>
                  p.appliedToContract &&
                  Boolean(p.mercadoPagoPaymentId) &&
                  (p.paymentStatus === 'approved' || p.paymentStatus === 'partially_refunded') &&
                  getPaymentRemainingOnGateway(p) > 0.01
              );
              const canRefundNow = remainingPolicy > 0.01 && eligiblePays.length > 0;

              return (
                <div key={c.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[#1F1112]">
                        {c.folio} · {c.eventName}
                      </p>
                      <FestivaStatusBadge
                        tone={
                          c.refundExecuted
                            ? 'success'
                            : c.refundExecutionPending
                              ? 'warning'
                              : canRefundNow
                                ? 'warning'
                                : 'neutral'
                        }
                      >
                        {c.refundExecuted
                          ? 'Reembolso liquidado'
                          : c.refundExecutionPending
                            ? 'Reembolso en proceso'
                            : canRefundNow
                              ? 'Pendiente de reembolso'
                              : 'Sin saldo a reembolsar'}
                      </FestivaStatusBadge>
                    </div>
                    <p className="text-[#6E5A58]">
                      Cliente: <strong className="text-[#1F1112]">{c.clientName}</strong> · Proveedor: {c.providerBusinessName}
                    </p>
                    <p className="text-[#6E5A58]">
                      Regla: <span className="font-semibold text-[#1F1112]">{c.splitPolicyTier || 'Política estándar'}</span> ·
                      Autorizado cliente: <strong className="text-[#1F1112]">{formatMXN(policyAuthorized)}</strong> ·
                      Reembolsado: <strong className="text-[#2E7D32]">{formatMXN(alreadyRefunded)}</strong> ·
                      Por reembolsar: <strong className="text-[#C81E2B]">{formatMXN(remainingPolicy)}</strong>
                    </p>
                    {c.cancellationReason && (
                      <p className="text-[11px] text-[#6E5A58] italic">Motivo: {c.cancellationReason}</p>
                    )}
                    {c.mercadoPagoRefundId && (
                      <p className="text-[11px] font-mono text-[#1B5E20]">
                        Último Refund ID MP: {c.mercadoPagoRefundId}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {canRefundNow ? (
                      <FestivaButton
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => openRefundModal(c)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Ejecutar reembolso</span>
                      </FestivaButton>
                    ) : remainingPolicy > 0.01 ? (
                      <span className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800">
                        Sin ID de pago Mercado Pago reembolsable
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </FestivaCard>

      {/* Registro de pagos */}
      <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-[#2E7D32]" />
            <h2 className="font-display text-lg font-extrabold text-[#1F1112]">
              Transacciones Mercado Pago ({filteredPayments.length})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: `Todos (${payments.length})` },
              { id: 'approved', label: `Aprobados (${approvedPayments.length})` },
              { id: 'review', label: `Anomalías (${reviewOrAnomalyPayments.length})` },
              {
                id: 'pending',
                label: `Otros (${payments.filter((p) => ['pending', 'rejected', 'cancelled'].includes(p.paymentStatus)).length})`,
              },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPaymentFilter(f.id as typeof paymentFilter)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                  paymentFilter === f.id
                    ? 'bg-[#2E7D32] text-white'
                    : 'bg-[#F2EAE7] text-[#6E5A58] hover:text-[#1F1112]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredPayments.length === 0 ? (
          <p className="text-xs text-[#6E5A58]">No hay pagos registrados en este filtro.</p>
        ) : (
          <div className="divide-y divide-[#E5D7D3] text-xs max-h-[26rem] overflow-y-auto">
            {filteredPayments.map((p) => (
              <div key={p.paymentId || p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-[#1F1112]">
                      {p.contractFolio || p.contractId} · {PAYMENT_TYPE_LABEL[p.paymentType]}
                    </p>
                    <FestivaStatusBadge tone={getPaymentBadgeTone(p.paymentStatus)}>
                      {PAYMENT_STATUS_LABEL[p.paymentStatus]}
                    </FestivaStatusBadge>
                    {p.appliedToContract && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2E7D32]">
                        <CheckCircle2 className="h-3 w-3" />
                        Aplicado
                      </span>
                    )}
                  </div>
                  <p className="text-[#6E5A58]">
                    Esperado: {formatMXN(p.expectedAmount)}
                    {typeof p.verifiedAmount === 'number' ? ` · Verificado: ${formatMXN(p.verifiedAmount)}` : ''}
                    {(p.refundAppliedAmount ?? p.refundedAmount ?? 0) > 0
                      ? ` · Reembolsado: ${formatMXN(p.refundAppliedAmount ?? p.refundedAmount ?? 0)}`
                      : ''}
                    {` · Comisión neta: ${formatMXN(p.netCommissionEarned ?? p.commissionAmount ?? 0)}`}
                  </p>
                  <p className="font-mono text-[11px] text-[#6E5A58] truncate">
                    Interno: {p.paymentId}
                    {p.mercadoPagoPaymentId ? ` · MP ID: ${p.mercadoPagoPaymentId}` : ''}
                  </p>
                  {p.anomalyReason && (
                    <p className="text-[11px] font-semibold text-red-700 flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{p.anomalyReason}</span>
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </FestivaCard>

      {/* RefundIntents & Auditoría / Webhooks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <FestivaCard className="space-y-3 border-t-4 border-t-[#2E7D32]">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-[#2E7D32]" />
            <h3 className="font-display text-base font-extrabold text-[#1F1112]">
              Intenciones de reembolso ({refundIntents.length})
            </h3>
          </div>
          {refundIntents.length === 0 ? (
            <p className="text-xs text-[#6E5A58]">Aún no se han ejecutado reembolsos desde el servidor.</p>
          ) : (
            <div className="divide-y divide-[#E5D7D3] text-xs max-h-72 overflow-y-auto">
              {refundIntents.map((ri) => (
                <div key={ri.id} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#1F1112]">
                      {formatMXN(ri.amount)} · MP #{ri.mercadoPagoPaymentId}
                    </span>
                    <FestivaStatusBadge
                      tone={
                        ri.status === 'reconciled'
                          ? 'success'
                          : ri.status === 'pending_gateway'
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      {ri.status}
                    </FestivaStatusBadge>
                  </div>
                  <p className="text-[#6E5A58]">
                    Contrato: {ri.contractId} · Admin: {ri.adminEmail}
                  </p>
                  {ri.mercadoPagoRefundId && (
                    <p className="font-mono text-[11px] text-[#1B5E20]">Refund MP: {ri.mercadoPagoRefundId}</p>
                  )}
                  {ri.lastError && <p className="text-[11px] text-red-700">Error: {ri.lastError}</p>}
                </div>
              ))}
            </div>
          )}
        </FestivaCard>

        <FestivaCard className="space-y-3 border-t-4 border-t-[#2E7D32]">
          <div className="flex items-center gap-2">
            <Webhook className="h-4 w-4 text-[#2E7D32]" />
            <h3 className="font-display text-base font-extrabold text-[#1F1112]">
              Auditoría financiera y webhooks ({auditLogs.length} / {webhookEvents.length})
            </h3>
          </div>
          {auditLogs.length === 0 && webhookEvents.length === 0 ? (
            <p className="text-xs text-[#6E5A58]">Sin eventos de webhook o auditoría financiera registrados.</p>
          ) : (
            <div className="divide-y divide-[#E5D7D3] text-xs max-h-72 overflow-y-auto">
              {auditLogs.map((al) => (
                <div key={al.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#1F1112]">{al.action}</span>
                    <FestivaStatusBadge tone={al.result === 'success' ? 'success' : 'warning'}>
                      {al.result}
                    </FestivaStatusBadge>
                  </div>
                  <p className="text-[#6E5A58]">
                    {al.adminEmail} · Contrato {al.contractId || '—'}
                    {typeof al.amount === 'number' ? ` · ${formatMXN(al.amount)}` : ''}
                  </p>
                  {al.reason && <p className="text-[11px] text-[#6E5A58]">{al.reason}</p>}
                </div>
              ))}
              {webhookEvents.slice(0, 25).map((wh) => (
                <div key={wh.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#1F1112] font-mono text-[11px]">
                      Webhook MP #{wh.paymentId}
                    </span>
                    <FestivaStatusBadge tone={wh.discrepancy || wh.lastError ? 'danger' : wh.processed ? 'success' : 'neutral'}>
                      {wh.status || (wh.processed ? 'procesado' : 'pendiente')}
                    </FestivaStatusBadge>
                  </div>
                  {(wh.anomalyReason || wh.lastError) && (
                    <p className="text-[11px] text-red-700">{wh.anomalyReason || wh.lastError}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </FestivaCard>
      </div>

      {/* Modal de confirmación de reembolso en Mercado Pago */}
      {refundModalContract && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSubmitRefund}
            className="w-full max-w-lg rounded-3xl border border-[#E5D7D3] bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FDF1F2] text-[#C81E2B] shrink-0">
                <RotateCcw className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#1F1112]">
                  Ejecutar reembolso en Mercado Pago
                </h3>
                <p className="text-xs text-[#6E5A58]">
                  Contrato {refundModalContract.folio} · {refundModalContract.eventName}
                </p>
              </div>
            </div>

            {modalError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {modalError}
              </div>
            )}

            <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5 text-xs space-y-1 text-[#6E5A58]">
              <p>
                Reembolso autorizado al cliente:{' '}
                <strong className="text-[#1F1112]">{formatMXN(refundModalContract.splitClientRefund || 0)}</strong>
              </p>
              <p>
                Ya reembolsado:{' '}
                <strong className="text-[#2E7D32]">{formatMXN(refundModalContract.refundedAmountTotal || 0)}</strong> ·
                Máximo disponible en esta operación:{' '}
                <strong className="text-[#C81E2B]">{formatMXN(modalMaxAmount)}</strong>
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1F1112] mb-1">
                Pago de Mercado Pago a reembolsar
              </label>
              <select
                value={selectedMpPaymentId}
                onChange={(e) => handleSelectModalPayment(e.target.value)}
                className={festivaInputClass}
                required
              >
                {modalEligiblePayments.map((p) => (
                  <option key={p.paymentId} value={p.mercadoPagoPaymentId}>
                    MP #{p.mercadoPagoPaymentId} · {PAYMENT_TYPE_LABEL[p.paymentType]} · Disponible:{' '}
                    {formatMXN(getPaymentRemainingOnGateway(p))}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1F1112] mb-1">
                Monto a reembolsar (MXN)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={modalMaxAmount > 0 ? modalMaxAmount : undefined}
                value={refundAmountInput}
                onChange={(e) => setRefundAmountInput(e.target.value)}
                className={festivaInputClass}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1F1112] mb-1">
                Motivo y justificación (auditoría)
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                className={`${festivaInputClass} py-2.5`}
                placeholder="Motivo del reembolso autorizado..."
                required
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <FestivaButton
                type="button"
                variant="ghost"
                disabled={submittingRefund}
                onClick={() => setRefundModalContract(null)}
              >
                Cancelar
              </FestivaButton>
              <FestivaButton type="submit" variant="primary" disabled={submittingRefund || modalMaxAmount <= 0}>
                <RotateCcw className="h-4 w-4" />
                <span>{submittingRefund ? 'Ejecutando reembolso...' : 'Confirmar y reembolsar'}</span>
              </FestivaButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
