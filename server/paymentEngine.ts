import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import {
  calculateCancellationSplit,
  FESTIVA_COMMISSION_RATE,
  round2,
} from '../src/lib/contractEngine.ts';
import type {
  CancellationSplitResult,
  ContractRecord,
  PaymentRecord,
  PaymentStatus,
  PaymentType,
  RefundIntentRecord,
} from '../src/types/festiva.ts';

export const DEFAULT_WEBHOOK_TOLERANCE_MS = 30 * 60 * 1000; // 30 minutes for legitimate Mercado Pago retries
export const DEFAULT_PREFERENCE_CREATION_LOCK_MS = 30 * 1000; // 30 seconds in-flight lock
export const ACTIVE_CANCELLATION_POLICY_VERSION = '2026-v1';

export function resolveWebhookToleranceMs(envValue = process.env.MERCADOPAGO_WEBHOOK_TOLERANCE_MS): number {
  const parsed = Number(envValue);
  if (Number.isFinite(parsed) && parsed >= 1000 && parsed <= 7 * 24 * 60 * 60 * 1000) {
    return Math.floor(parsed);
  }
  return DEFAULT_WEBHOOK_TOLERANCE_MS;
}

export class PaymentError extends Error {
  statusCode: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(statusCode: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface MercadoPagoPreferenceCreateResult {
  id: string;
  init_point?: string;
  sandbox_init_point?: string;
}

export interface MercadoPagoRefundResult {
  id: string | number;
  status: string;
  amount: number;
}

export interface MercadoPagoPaymentLookupResult {
  id: string | number;
  status: string;
  transaction_amount: number;
  transaction_amount_refunded?: number;
  currency_id: string;
  external_reference?: string | null;
  collector_id?: string | number | null;
  metadata?: Record<string, unknown> | null;
  order?: { id?: string | number } | null;
  refunds?: MercadoPagoRefundResult[];
}

export interface MercadoPagoGateway {
  createPreference(params: {
    idempotencyKey: string;
    payload: Record<string, unknown>;
  }): Promise<MercadoPagoPreferenceCreateResult>;
  getPayment(paymentId: string): Promise<MercadoPagoPaymentLookupResult>;
  createRefund(params: {
    paymentId: string;
    amount: number;
    idempotencyKey: string;
  }): Promise<MercadoPagoRefundResult>;
  listRefunds?(paymentId: string): Promise<MercadoPagoRefundResult[]>;
}

export interface WebhookEventRecord {
  paymentId: string;
  receivedAt?: string;
  processed?: boolean;
  status?: string;
  topic?: string;
  internalPaymentId?: string;
  contractId?: string;
  externalReference?: string;
  verifiedAmount?: number;
  processedAt?: string;
  retryCount?: number;
  discrepancy?: boolean;
  anomalyReason?: string;
  lastError?: string;
  lastErrorAt?: string;
}

export interface PaymentTxContext {
  getContract(contractId: string): Promise<ContractRecord | null>;
  updateContract(contractId: string, patch: Record<string, unknown>): Promise<void>;
  getPayment(paymentId: string): Promise<PaymentRecord | null>;
  getPaymentByExternalRef(externalRef: string): Promise<PaymentRecord | null>;
  listPaymentsForContract(contractId: string): Promise<PaymentRecord[]>;
  findActivePendingPayment(contractId: string, paymentType: PaymentType): Promise<PaymentRecord | null>;
  setPayment(paymentId: string, data: PaymentRecord): Promise<void>;
  updatePayment(paymentId: string, patch: Record<string, unknown>): Promise<void>;
  getWebhookEvent(eventDocId: string): Promise<WebhookEventRecord | null>;
  setWebhookEvent(eventDocId: string, data: Record<string, unknown>): Promise<void>;
  getRefundIntent(refundIntentId: string): Promise<RefundIntentRecord | null>;
  setRefundIntent(refundIntentId: string, data: RefundIntentRecord): Promise<void>;
  updateRefundIntent(refundIntentId: string, patch: Record<string, unknown>): Promise<void>;
  listRefundIntentsForContract(contractId: string): Promise<RefundIntentRecord[]>;
  listAdminUids?(): Promise<string[]>;
  addNotification(data: Record<string, unknown>): Promise<void>;
  addContractEvent(data: Record<string, unknown>): Promise<void>;
  addAuditLog(data: Record<string, unknown>): Promise<void>;
  upsertVerifiedTransaction(txId: string, data: Record<string, unknown>): Promise<void>;
  syncContractExpensePaid(eventId: string, quoteId: string, paidAmount: number, totalAmount: number): Promise<void>;
}

export interface PaymentRepository {
  runTransaction<T>(fn: (tx: PaymentTxContext) => Promise<T>): Promise<T>;
  getContractByFolioOrId(ref: string): Promise<ContractRecord | null>;
  getPayment(paymentId: string): Promise<PaymentRecord | null>;
  getPaymentByExternalRef(externalRef: string): Promise<PaymentRecord | null>;
  listPaymentsForContract(contractId: string): Promise<PaymentRecord[]>;
  updatePayment(paymentId: string, patch: Record<string, unknown>): Promise<void>;
  setWebhookEvent(eventDocId: string, data: Record<string, unknown>): Promise<void>;
  getRefundIntent?(refundIntentId: string): Promise<RefundIntentRecord | null>;
  listRefundIntentsForContract?(contractId: string): Promise<RefundIntentRecord[]>;
  updateRefundIntent?(refundIntentId: string, patch: Record<string, unknown>): Promise<void>;
}

export function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

export function isValidSafeId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

/**
 * Official Mercado Pago webhook manifest format:
 * id:[data.id_url];request-id:[x-request-id_header];ts:[ts_header];
 * Missing segments are omitted cleanly. Alphanumeric data.id is lowercased.
 */
export function buildMercadoPagoManifest(params: {
  paymentId?: string;
  requestId?: string;
  ts?: string;
}): string {
  const parts: string[] = [];
  const rawId = String(params.paymentId || '').trim();
  const normalizedId = rawId ? rawId.toLowerCase() : '';
  const normalizedReqId = String(params.requestId || '').trim();
  const normalizedTs = String(params.ts || '').trim();

  if (normalizedId) {
    parts.push(`id:${normalizedId}`);
  }
  if (normalizedReqId) {
    parts.push(`request-id:${normalizedReqId}`);
  }
  if (normalizedTs) {
    parts.push(`ts:${normalizedTs}`);
  }

  return parts.length > 0 ? `${parts.join(';')};` : '';
}

export function signMercadoPagoWebhookTest(params: {
  paymentId?: string;
  requestId: string;
  ts: string;
  webhookSecret: string;
}): string {
  const manifest = buildMercadoPagoManifest(params);
  const hmac = crypto.createHmac('sha256', params.webhookSecret).update(manifest, 'utf8').digest('hex');
  return `ts=${params.ts},v1=${hmac}`;
}

/**
 * Converts Mercado Pago webhook `ts` header (10-digit seconds or 13-digit milliseconds) to milliseconds.
 */
export function parseMercadoPagoTimestampMs(tsRaw: string): number | null {
  const trimmed = String(tsRaw || '').trim();
  if (!/^\d{1,20}$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (trimmed.length <= 10 || num < 1_000_000_000_000) {
    return num * 1000;
  }
  return num;
}

export function verifyMercadoPagoWebhookSignature(params: {
  signatureHeader: string;
  requestId: string;
  paymentId: string;
  webhookSecret: string | undefined;
  isProduction?: boolean;
  nowMs?: number;
  toleranceMs?: number;
}): { valid: true; tsMs: number } | { valid: false; statusCode: number; error: string } {
  const secret = (params.webhookSecret || '').trim();
  if (!secret) {
    if (params.isProduction) {
      return {
        valid: false,
        statusCode: 500,
        error: 'MERCADOPAGO_WEBHOOK_SECRET es obligatorio en producción.',
      };
    }
    return {
      valid: false,
      statusCode: 401,
      error: 'MERCADOPAGO_WEBHOOK_SECRET no está configurado; webhook rechazado por seguridad.',
    };
  }

  const signatureHeader = (params.signatureHeader || '').trim();
  const requestId = (params.requestId || '').trim();
  if (!signatureHeader || !requestId) {
    return {
      valid: false,
      statusCode: 401,
      error: 'Faltan encabezados obligatorios x-signature o x-request-id.',
    };
  }

  let ts = '';
  let v1 = '';
  for (const part of signatureHeader.split(',')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === 'ts') ts = val;
    if (key === 'v1') v1 = val.toLowerCase();
  }

  if (!ts || !/^\d{1,20}$/.test(ts) || !v1 || !/^[0-9a-f]{64}$/.test(v1)) {
    return {
      valid: false,
      statusCode: 401,
      error: 'Formato de firma criptográfica x-signature inválido.',
    };
  }

  const tsMs = parseMercadoPagoTimestampMs(ts);
  if (!tsMs) {
    return {
      valid: false,
      statusCode: 401,
      error: 'Timestamp de firma x-signature inválido.',
    };
  }

  const nowMs = typeof params.nowMs === 'number' && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  const toleranceMs =
    typeof params.toleranceMs === 'number' && Number.isFinite(params.toleranceMs) && params.toleranceMs > 0
      ? params.toleranceMs
      : resolveWebhookToleranceMs();
  const maxFutureSkewMs = Math.min(toleranceMs, 5 * 60 * 1000);

  if (tsMs - nowMs > maxFutureSkewMs) {
    return {
      valid: false,
      statusCode: 401,
      error: 'Timestamp de webhook en el futuro fuera de la tolerancia permitida.',
    };
  }
  if (nowMs - tsMs > toleranceMs) {
    return {
      valid: false,
      statusCode: 401,
      error: 'Webhook expirado: timestamp fuera de la ventana de tolerancia configurada.',
    };
  }

  const manifest = buildMercadoPagoManifest({
    paymentId: params.paymentId,
    requestId,
    ts,
  });
  const computedHex = crypto.createHmac('sha256', secret).update(manifest, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(computedHex, 'hex');
  const receivedBuf = Buffer.from(v1, 'hex');

  if (expectedBuf.length !== receivedBuf.length || !crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
    return {
      valid: false,
      statusCode: 401,
      error: 'Firma criptográfica de webhook inválida.',
    };
  }

  return { valid: true, tsMs };
}

/**
 * Strict mapping from Mercado Pago payment status + amounts:
 * - Full refund verified -> 'refunded'
 * - Partial refund verified -> 'partially_refunded'
 * - No refund -> preserve underlying status ('approved', 'rejected', etc.)
 * - Contradictory / unverifiable amounts -> 'under_review'
 */
export function mapMercadoPagoStatus(
  rawStatus: string,
  transactionAmount = 0,
  refundedAmount = 0
): PaymentStatus {
  const status = String(rawStatus || '').trim().toLowerCase();
  const txAmt = round2(Number(transactionAmount));
  const refAmt = round2(Number(refundedAmount));

  if (!Number.isFinite(txAmt) || !Number.isFinite(refAmt) || refAmt < 0) {
    return 'under_review';
  }
  if (txAmt > 0 && refAmt > txAmt + 0.01) {
    return 'under_review';
  }

  if (status === 'refunded') {
    if (refAmt <= 0 || txAmt <= 0) {
      return 'under_review';
    }
    if (refAmt + 0.01 < txAmt) {
      return 'under_review';
    }
    return 'refunded';
  }

  if (status === 'partially_refunded') {
    if (refAmt <= 0 || txAmt <= 0 || refAmt + 0.01 >= txAmt) {
      return 'under_review';
    }
    return 'partially_refunded';
  }

  if (status === 'approved') {
    if (txAmt <= 0) return 'under_review';
    if (refAmt <= 0) return 'approved';
    if (refAmt + 0.01 >= txAmt) return 'refunded';
    return 'partially_refunded';
  }

  if (status === 'rejected') {
    return refAmt > 0 ? 'under_review' : 'rejected';
  }
  if (status === 'cancelled') {
    return refAmt > 0 ? 'under_review' : 'cancelled';
  }
  if (status === 'in_process' || status === 'in_mediation' || status === 'charged_back') {
    return 'under_review';
  }

  if (refAmt > 0) {
    return 'under_review';
  }
  return 'pending';
}

export function calculateAuthorizedPaymentAmount(params: {
  contract: ContractRecord;
  paymentType: PaymentType;
}): {
  expectedAmount: number;
  paidAmount: number;
  pendingBalance: number;
  commissionAmount: number;
  providerNetAmount: number;
} {
  const { contract, paymentType } = params;
  if (contract.currency !== 'MXN') {
    throw new PaymentError(400, 'INVALID_CURRENCY', 'Solo se admiten contratos en MXN.');
  }
  if (Number(contract.commissionRate) !== FESTIVA_COMMISSION_RATE) {
    throw new PaymentError(
      409,
      'INVALID_COMMISSION_POLICY',
      'La tasa de comisión del contrato no coincide con la política oficial del 10%.'
    );
  }

  const totalAmount = round2(Number(contract.totalAmount) || 0);
  const depositAmount = round2(Number(contract.depositAmount) || 0);
  const paidAmount = round2(Math.max(0, Number(contract.paidAmount) || 0));
  const pendingBalance = round2(Math.max(0, totalAmount - paidAmount));

  if (totalAmount <= 0) {
    throw new PaymentError(400, 'INVALID_CONTRACT_TOTAL', 'El contrato no tiene un importe total exigible válido.');
  }
  if (pendingBalance <= 0) {
    throw new PaymentError(409, 'CONTRACT_ALREADY_PAID', 'El contrato ya está cubierto en su totalidad.');
  }

  let expectedAmount = 0;
  if (paymentType === 'deposit') {
    if (depositAmount <= 0) {
      throw new PaymentError(
        400,
        'NO_DEPOSIT_REQUIRED',
        'Este contrato no define anticipo separado; selecciona liquidación final.'
      );
    }
    const remainingDeposit = round2(depositAmount - paidAmount);
    if (remainingDeposit <= 0) {
      throw new PaymentError(
        409,
        'DEPOSIT_ALREADY_COVERED',
        'El anticipo de este contrato ya fue cubierto. Selecciona liquidación final para cubrir el saldo.'
      );
    }
    expectedAmount = round2(Math.min(pendingBalance, remainingDeposit));
  } else if (paymentType === 'final') {
    expectedAmount = pendingBalance;
  } else if (paymentType === 'partial') {
    const serverInstallment = Number(
      (contract as ContractRecord & { authorizedPartialAmount?: number }).authorizedPartialAmount || 0
    );
    if (!Number.isFinite(serverInstallment) || serverInstallment <= 0) {
      throw new PaymentError(
        400,
        'PARTIAL_NOT_DEFINED',
        'Este contrato no define un importe parcial autorizado en el servidor. Utiliza Anticipo o Liquidación final.'
      );
    }
    expectedAmount = round2(Math.min(pendingBalance, serverInstallment));
  } else {
    throw new PaymentError(400, 'INVALID_PAYMENT_TYPE', 'Tipo de pago inválido. Usa deposit, partial o final.');
  }

  if (expectedAmount <= 0 || expectedAmount > pendingBalance + 0.01) {
    throw new PaymentError(400, 'AMOUNT_OUT_OF_RANGE', 'El importe calculado excede el saldo pendiente.');
  }

  const commissionAmount = round2(expectedAmount * FESTIVA_COMMISSION_RATE);
  const providerNetAmount = round2(Math.max(0, expectedAmount - commissionAmount));

  return {
    expectedAmount,
    paidAmount,
    pendingBalance,
    commissionAmount,
    providerNetAmount,
  };
}

function summarizeAppliedContractPayments(payments: PaymentRecord[]) {
  let verifiedPaidTotal = 0;
  let refundedTotal = 0;
  for (const p of payments) {
    if (p.appliedToContract) {
      verifiedPaidTotal = round2(verifiedPaidTotal + round2(Number(p.verifiedAmount ?? p.expectedAmount) || 0));
      refundedTotal = round2(refundedTotal + round2(Number(p.refundAppliedAmount ?? p.refundedAmount ?? 0) || 0));
    }
  }
  const netPaid = round2(Math.max(0, verifiedPaidTotal - refundedTotal));
  return { verifiedPaidTotal, refundedTotal, netPaid };
}

function deriveContractPaymentStatusFromTotals(params: {
  totalAmount: number;
  netPaid: number;
  refundedTotal: number;
  hasIncident?: boolean;
}): string {
  if (params.hasIncident) return 'under_review';
  if (params.refundedTotal > 0) {
    return params.netPaid <= 0.005 ? 'refunded' : 'partially_refunded';
  }
  if (params.netPaid <= 0.005) return 'pending';
  if (params.netPaid + 0.01 >= params.totalAmount) return 'paid';
  return 'partial';
}

export async function createCheckoutPreferenceForContract(params: {
  repo: PaymentRepository;
  gateway: MercadoPagoGateway;
  contractId: string;
  paymentType: PaymentType;
  userUid: string;
  userEmail: string;
  userEmailVerified: boolean;
  appBaseUrl: string;
  clientIdempotencyHint?: string;
  nowMs?: number;
  creationLockMs?: number;
}): Promise<{
  paymentId: string;
  contractId: string;
  contractFolio: string;
  paymentType: PaymentType;
  expectedAmount: number;
  currency: 'MXN';
  externalReference: string;
  idempotencyKey: string;
  attemptNumber: number;
  attemptNonce: string;
  preferenceId: string;
  initPoint: string;
  sandboxInitPoint?: string;
  reusedIntent?: boolean;
}> {
  if (!params.userEmailVerified) {
    throw new PaymentError(403, 'EMAIL_NOT_VERIFIED', 'Verifica tu correo electrónico antes de realizar pagos en línea.');
  }
  if (!isValidSafeId(params.contractId)) {
    throw new PaymentError(400, 'INVALID_CONTRACT_ID', 'Identificador de contratación inválido.');
  }
  if (params.paymentType !== 'deposit' && params.paymentType !== 'partial' && params.paymentType !== 'final') {
    throw new PaymentError(400, 'INVALID_PAYMENT_TYPE', 'Tipo de pago inválido (deposit, partial o final).');
  }

  const nowMs = typeof params.nowMs === 'number' && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  const creationLockMs =
    typeof params.creationLockMs === 'number' && Number.isFinite(params.creationLockMs) && params.creationLockMs > 0
      ? params.creationLockMs
      : DEFAULT_PREFERENCE_CREATION_LOCK_MS;

  const prepared = await params.repo.runTransaction(async (tx) => {
    const contract = await tx.getContract(params.contractId);
    if (!contract) {
      throw new PaymentError(404, 'CONTRACT_NOT_FOUND', 'La contratación o contrato indicado no existe.');
    }
    if (contract.clientId !== params.userUid) {
      throw new PaymentError(
        403,
        'UNAUTHORIZED_CONTRACT_CLIENT',
        'No tienes autorización para pagar una contratación que pertenece a otro usuario.'
      );
    }
    if (contract.status === 'cancelled') {
      throw new PaymentError(409, 'CONTRACT_CANCELLED', 'No es posible pagar un contrato cancelado.');
    }
    if (contract.status === 'completed') {
      throw new PaymentError(409, 'CONTRACT_COMPLETED', 'Este contrato ya fue marcado como finalizado.');
    }
    if (contract.status === 'disputed') {
      throw new PaymentError(409, 'CONTRACT_DISPUTED', 'El contrato se encuentra en disputa; pagos suspendidos.');
    }
    if (contract.financialIncident === true) {
      throw new PaymentError(
        409,
        'FINANCIAL_INCIDENT_ACTIVE',
        'Existe una incidencia financiera en revisión (contracargo/mediación); pagos bloqueados hasta resolución.'
      );
    }
    if (contract.status !== 'formalized') {
      throw new PaymentError(
        409,
        'CONTRACT_NOT_FORMALIZED',
        'El contrato debe estar formalizado por cliente y proveedor antes de procesar un pago en línea.'
      );
    }

    const contractPayments = await tx.listPaymentsForContract(contract.id);
    if (contractPayments.some((p) => p.paymentStatus === 'under_review')) {
      throw new PaymentError(
        409,
        'PAYMENT_UNDER_REVIEW',
        'Existe un pago bajo revisión de conciliación para este contrato. Espera resolución antes de generar otro cobro.'
      );
    }

    const calc = calculateAuthorizedPaymentAmount({
      contract,
      paymentType: params.paymentType,
    });

    // Check active transactional reservation on contract + any legacy pending payment
    const candidateActiveIds = new Set<string>();
    if (contract.activePaymentId) candidateActiveIds.add(contract.activePaymentId);
    for (const p of contractPayments) {
      if (p.paymentStatus === 'pending') candidateActiveIds.add(p.paymentId);
    }

    const lockIso = contract.activePaymentLockUntil || '';
    const contractLockActive = Boolean(lockIso && Date.parse(lockIso) > nowMs);

    for (const activeId of candidateActiveIds) {
      const existing = (await tx.getPayment(activeId)) || contractPayments.find((p) => p.paymentId === activeId) || null;
      if (!existing || existing.paymentStatus !== 'pending') continue;

      const sameConceptAndAmount =
        existing.paymentType === params.paymentType &&
        Math.abs(existing.expectedAmount - calc.expectedAmount) <= 0.01;

      // Reject any incompatible pending payment on the same contract/balance
      if (!sameConceptAndAmount) {
        // Check if existing pending attempt was only an expired unfinished creation
        const existingLockExp = existing.creationLockUntil ? Date.parse(existing.creationLockUntil) : 0;
        if (existing.preferenceState === 'creating' && !existing.initPoint && existingLockExp > 0 && existingLockExp <= nowMs) {
          await tx.updatePayment(existing.paymentId, {
            paymentStatus: 'cancelled',
            preferenceState: 'failed',
            anomalyReason: 'Reserva temporal de creación expirada sin respuesta de pasarela.',
            updatedAt: new Date(nowMs).toISOString(),
          });
          continue;
        }
        throw new PaymentError(
          409,
          'INCOMPATIBLE_PAYMENT_ACTIVE',
          `Ya existe una intención de pago activa (${existing.paymentType} por ${existing.expectedAmount.toFixed(2)} MXN) para este contrato.`
        );
      }

      // Same paymentType & expectedAmount: check if preference already exists (safe idempotent reuse)
      if (existing.mercadoPagoPreferenceId && existing.initPoint) {
        if (existing.contractId !== contract.id || existing.clientId !== params.userUid) {
          throw new PaymentError(409, 'INTENT_CONTRACT_MISMATCH', 'Intención de pago incompatible con la contratación.');
        }
        return {
          reuse: true as const,
          contract,
          payment: existing,
        };
      }

      // Same paymentType currently in-flight creating a preference
      const existingCreationLockMs = existing.creationLockUntil ? Date.parse(existing.creationLockUntil) : 0;
      const stillCreating =
        (existing.preferenceState === 'creating' || !existing.initPoint) &&
        ((existingCreationLockMs > nowMs) || contractLockActive);

      if (stillCreating) {
        throw new PaymentError(
          409,
          'PREFERENCE_CREATION_IN_PROGRESS',
          'Ya se está generando una sesión de pago para este concepto. Espera unos segundos e intenta de nuevo.'
        );
      }

      // Expired unfinished creation attempt -> preserve as cancelled historical record and allocate new attempt
      await tx.updatePayment(existing.paymentId, {
        paymentStatus: 'cancelled',
        preferenceState: 'failed',
        anomalyReason: 'Bloqueo temporal expirado antes de completar la preferencia; reemplazado por nuevo intento.',
        updatedAt: new Date(nowMs).toISOString(),
      });
    }

    const maxExistingAttempt = contractPayments.reduce(
      (max, p) => Math.max(max, Number(p.attemptNumber || 0)),
      0
    );
    const attemptNumber = Math.max(Number(contract.nextPaymentAttemptSeq || 0), maxExistingAttempt) + 1;
    const attemptNonce = crypto.randomBytes(12).toString('hex');
    const lockUntilIso = new Date(nowMs + creationLockMs).toISOString();
    const nowIso = new Date(nowMs).toISOString();

    const deterministicHash = sha256Hex(
      `festiva_pay|${contract.id}|v${contract.currentVersion}|${params.paymentType}|paid:${calc.paidAmount.toFixed(2)}|amt:${calc.expectedAmount.toFixed(2)}|att:${attemptNumber}`
    );
    const paymentId = `pay_${deterministicHash.slice(0, 28)}`;
    const idempotencyKey = sha256Hex(
      `festiva_pay_idem|${contract.id}|v${contract.currentVersion}|${params.paymentType}|paid:${calc.paidAmount.toFixed(2)}|amt:${calc.expectedAmount.toFixed(2)}|att:${attemptNumber}`
    );

    const newPayment: PaymentRecord = {
      id: paymentId,
      paymentId,
      contractId: contract.id,
      contractFolio: contract.folio,
      quoteId: contract.quoteId,
      eventId: contract.eventId,
      clientId: contract.clientId,
      providerId: contract.providerId,
      providerOwnerId: contract.providerOwnerId,
      paymentType: params.paymentType,
      attemptNumber,
      attemptNonce,
      preferenceState: 'creating',
      creationLockUntil: lockUntilIso,
      expectedAmount: calc.expectedAmount,
      commissionRate: FESTIVA_COMMISSION_RATE,
      commissionAmount: calc.commissionAmount,
      refundedCommissionAmount: 0,
      netCommissionEarned: 0,
      providerNetAmount: calc.providerNetAmount,
      currency: 'MXN',
      paymentStatus: 'pending',
      appliedToContract: false,
      mercadoPagoPreferenceId: '',
      mercadoPagoPaymentId: '',
      externalReference: paymentId,
      idempotencyKey,
      createdAt: nowIso,
      updatedAt: nowIso,
      verifiedAt: '',
    };

    await tx.setPayment(paymentId, newPayment);
    await tx.updateContract(contract.id, {
      activePaymentId: paymentId,
      activePaymentType: params.paymentType,
      activePaymentAmount: calc.expectedAmount,
      activePaymentAttempt: attemptNumber,
      activePaymentNonce: attemptNonce,
      activePaymentLockUntil: lockUntilIso,
      nextPaymentAttemptSeq: attemptNumber,
      commissionInformativeAmount: round2(Number(contract.totalAmount) * FESTIVA_COMMISSION_RATE),
      updatedAt: new Date(nowMs),
    });

    return {
      reuse: false as const,
      contract,
      payment: newPayment,
      attemptNumber,
      attemptNonce,
    };
  });

  if (prepared.reuse) {
    return {
      paymentId: prepared.payment.paymentId,
      contractId: prepared.payment.contractId,
      contractFolio: prepared.payment.contractFolio,
      paymentType: prepared.payment.paymentType,
      expectedAmount: prepared.payment.expectedAmount,
      currency: 'MXN',
      externalReference: prepared.payment.externalReference,
      idempotencyKey: prepared.payment.idempotencyKey,
      attemptNumber: prepared.payment.attemptNumber || 1,
      attemptNonce: prepared.payment.attemptNonce || '',
      preferenceId: prepared.payment.mercadoPagoPreferenceId || '',
      initPoint: prepared.payment.initPoint || '',
      sandboxInitPoint: prepared.payment.sandboxInitPoint,
      reusedIntent: true,
    };
  }

  const { contract, payment, attemptNumber, attemptNonce } = prepared;
  const baseUrl = params.appBaseUrl.replace(/\/+$/, '');
  const typeLabel =
    params.paymentType === 'deposit'
      ? 'Anticipo'
      : params.paymentType === 'final'
        ? 'Liquidación final'
        : 'Abono parcial';
  const serverTitle = `FESTIVA · ${typeLabel} · ${contract.folio} · ${contract.providerBusinessName}`.slice(0, 250);

  let mpPref: MercadoPagoPreferenceCreateResult;
  try {
    mpPref = await params.gateway.createPreference({
      idempotencyKey: payment.idempotencyKey,
      payload: {
        items: [
          {
            id: payment.paymentId,
            title: serverTitle,
            quantity: 1,
            currency_id: 'MXN',
            unit_price: payment.expectedAmount,
          },
        ],
        payer: {
          email: params.userEmail || contract.clientEmail || 'cliente@festiva.mx',
        },
        external_reference: payment.externalReference,
        metadata: {
          payment_id: payment.paymentId,
          contract_id: contract.id,
          contract_folio: contract.folio,
          client_id: contract.clientId,
          payment_type: payment.paymentType,
          attempt_number: attemptNumber,
        },
        back_urls: {
          success: `${baseUrl}/organizador?mp_return=success&paymentId=${encodeURIComponent(payment.paymentId)}`,
          pending: `${baseUrl}/organizador?mp_return=pending&paymentId=${encodeURIComponent(payment.paymentId)}`,
          failure: `${baseUrl}/organizador?mp_return=failure&paymentId=${encodeURIComponent(payment.paymentId)}`,
        },
        auto_return: 'approved',
      },
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message.slice(0, 240) : 'Error al crear preferencia en Mercado Pago';
    // Fenced cancellation: only mark cancelled & release lock if this process's attemptNonce is still current
    await params.repo.runTransaction(async (tx) => {
      const curPay = await tx.getPayment(payment.paymentId);
      const curCt = await tx.getContract(contract.id);
      if (curPay && curPay.attemptNonce === attemptNonce && curPay.paymentStatus === 'pending') {
        await tx.updatePayment(payment.paymentId, {
          paymentStatus: 'cancelled',
          preferenceState: 'failed',
          creationLockUntil: '',
          anomalyReason: errMsg,
          updatedAt: new Date().toISOString(),
        });
      }
      if (curCt && curCt.activePaymentNonce === attemptNonce && curCt.activePaymentId === payment.paymentId) {
        await tx.updateContract(contract.id, {
          activePaymentId: '',
          activePaymentType: '',
          activePaymentAmount: 0,
          activePaymentAttempt: 0,
          activePaymentNonce: '',
          activePaymentLockUntil: '',
          updatedAt: new Date(),
        });
      }
    });
    throw err;
  }

  const initPoint = mpPref.init_point || mpPref.sandbox_init_point || '';

  // Fenced persistence of preference URL: an older stale process never overrides a newer attempt
  const fencedSaved = await params.repo.runTransaction(async (tx) => {
    const curPay = await tx.getPayment(payment.paymentId);
    const curCt = await tx.getContract(contract.id);
    if (!curPay || curPay.attemptNonce !== attemptNonce || curPay.paymentStatus !== 'pending') {
      return false;
    }
    await tx.updatePayment(payment.paymentId, {
      mercadoPagoPreferenceId: mpPref.id,
      initPoint,
      sandboxInitPoint: mpPref.sandbox_init_point || '',
      preferenceState: 'ready',
      creationLockUntil: '',
      updatedAt: new Date().toISOString(),
    });
    if (curCt && curCt.activePaymentNonce === attemptNonce) {
      await tx.updateContract(contract.id, {
        activePaymentLockUntil: '',
        updatedAt: new Date(),
      });
    }
    return true;
  });

  if (!fencedSaved) {
    throw new PaymentError(
      409,
      'STALE_PREFERENCE_FENCED',
      'El intento de creación de preferencia quedó obsoleto frente a una operación posterior.'
    );
  }

  return {
    paymentId: payment.paymentId,
    contractId: contract.id,
    contractFolio: contract.folio,
    paymentType: payment.paymentType,
    expectedAmount: payment.expectedAmount,
    currency: 'MXN',
    externalReference: payment.externalReference,
    idempotencyKey: payment.idempotencyKey,
    attemptNumber,
    attemptNonce,
    preferenceId: mpPref.id,
    initPoint,
    sandboxInitPoint: mpPref.sandbox_init_point,
    reusedIntent: false,
  };
}

export async function processMercadoPagoWebhook(params: {
  repo: PaymentRepository;
  gateway: MercadoPagoGateway;
  paymentId: string;
  bodyPaymentId?: string;
  eventTopic?: string;
  signatureHeader: string;
  requestId: string;
  webhookSecret: string | undefined;
  expectedCollectorId?: string;
  isProduction?: boolean;
  nowMs?: number;
  toleranceMs?: number;
}): Promise<{
  statusCode: number;
  body: Record<string, unknown>;
}> {
  const secret = (params.webhookSecret || '').trim();
  if (!secret) {
    return {
      statusCode: params.isProduction ? 500 : 401,
      body: {
        error: params.isProduction
          ? 'MERCADOPAGO_WEBHOOK_SECRET es obligatorio en producción.'
          : 'MERCADOPAGO_WEBHOOK_SECRET no está configurado; webhook rechazado por seguridad.',
      },
    };
  }

  const rawPaymentId = String(params.paymentId || '').trim();

  // 1. MANDATORY cryptographic signature + timestamp tolerance verification FIRST (even before ignoring events)
  const sigCheck = verifyMercadoPagoWebhookSignature({
    signatureHeader: params.signatureHeader,
    requestId: params.requestId,
    paymentId: rawPaymentId,
    webhookSecret: params.webhookSecret,
    isProduction: params.isProduction,
    nowMs: params.nowMs,
    toleranceMs: params.toleranceMs,
  });
  if (!sigCheck.valid) {
    return {
      statusCode: sigCheck.statusCode,
      body: { error: sigCheck.error },
    };
  }

  // 2. Filter non-payment topics (e.g. merchant_order) BEFORE querying GET /v1/payments/{id}
  const normalizedTopic =
    params.eventTopic !== undefined ? String(params.eventTopic).trim().toLowerCase() : 'payment';
  if (normalizedTopic !== 'payment') {
    if (rawPaymentId && isValidSafeId(rawPaymentId)) {
      await params.repo.setWebhookEvent(`ignored_${normalizedTopic || 'unknown'}_${rawPaymentId}`, {
        paymentId: rawPaymentId,
        topic: normalizedTopic || 'missing',
        processed: true,
        status: 'ignored_non_payment_topic',
        processedAt: new Date().toISOString(),
      });
    }
    return {
      statusCode: 200,
      body: {
        received: true,
        ignored: true,
        reason: 'unsupported_topic',
        topic: normalizedTopic || 'missing',
      },
    };
  }

  // 3. After signature passed, check for missing paymentId
  if (!rawPaymentId) {
    return {
      statusCode: 200,
      body: { received: true, ignored: true, reason: 'Missing payment ID' },
    };
  }

  // 4. Reject contradictory URL query data.id vs JSON body data.id
  const bodyIdTrimmed = String(params.bodyPaymentId || '').trim();
  if (bodyIdTrimmed && bodyIdTrimmed.toLowerCase() !== rawPaymentId.toLowerCase()) {
    await params.repo.setWebhookEvent(`mp_contradiction_${rawPaymentId}`, {
      paymentId: rawPaymentId,
      processed: true,
      status: 'contradictory_payload',
      discrepancy: true,
      anomalyReason: `URL data.id (${rawPaymentId}) contradice body.data.id (${bodyIdTrimmed}).`,
      processedAt: new Date().toISOString(),
    });
    return {
      statusCode: 400,
      body: {
        error: 'Notificación contradictoria: el identificador de URL no coincide con el cuerpo de la notificación.',
        code: 'CONTRADICTORY_WEBHOOK_PAYLOAD',
      },
    };
  }

  if (!isValidSafeId(rawPaymentId)) {
    return {
      statusCode: 400,
      body: { error: 'Identificador de pago inválido.' },
    };
  }

  const eventDocId = `mp_${rawPaymentId}`;

  // 5. Query Mercado Pago API OUTSIDE Firestore transaction
  let mpPay: MercadoPagoPaymentLookupResult;
  try {
    mpPay = await params.gateway.getPayment(rawPaymentId);
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Error consultando Mercado Pago API';
    await params.repo.setWebhookEvent(eventDocId, {
      paymentId: rawPaymentId,
      processed: false,
      lastError: errorMsg,
      lastErrorAt: new Date().toISOString(),
    });
    return {
      statusCode: 502,
      body: { error: `Error al verificar pago con Mercado Pago: ${errorMsg}` },
    };
  }

  const mpIdStr = String(mpPay.id || '').trim();
  if (!mpIdStr || mpIdStr !== rawPaymentId) {
    await params.repo.setWebhookEvent(eventDocId, {
      paymentId: rawPaymentId,
      processed: false,
      discrepancy: true,
      anomalyReason: `ID devuelto (${mpIdStr}) no coincide con notificación (${rawPaymentId}).`,
      lastErrorAt: new Date().toISOString(),
    });
    return {
      statusCode: 400,
      body: { error: 'Identificador real de pago en Mercado Pago no coincide.' },
    };
  }

  const rawStatus = String(mpPay.status || '').trim().toLowerCase();
  const currencyId = String(mpPay.currency_id || '').trim().toUpperCase();
  const mpAmount = round2(Number(mpPay.transaction_amount));
  const mpRefunded = round2(Number(mpPay.transaction_amount_refunded) || 0);
  const externalRef = String(mpPay.external_reference || '').trim();
  const mappedStatus = mapMercadoPagoStatus(mpPay.status, mpAmount, mpRefunded);
  const metadataPaymentId = String(mpPay.metadata?.payment_id || '').trim();
  const metadataContractId = String(mpPay.metadata?.contract_id || '').trim();
  const metadataPreferenceId = String(mpPay.metadata?.preference_id || '').trim();
  const expectedCollectorId = (params.expectedCollectorId || '').trim();
  const actualCollectorId = mpPay.collector_id != null ? String(mpPay.collector_id).trim() : '';

  // 6. Atomic Firestore transaction for reconciliation & concurrency protection
  const outcome = await params.repo.runTransaction(async (tx) => {
    const nowIso = new Date().toISOString();
    const webhookStatusDocId = `mp_${rawPaymentId}_${mappedStatus}`;
    const existingWebhookStatus = await tx.getWebhookEvent(webhookStatusDocId);
    const existingWebhookBase = await tx.getWebhookEvent(eventDocId);

    // Find original payment intent by external_reference or metadata.payment_id
    let intent: PaymentRecord | null = null;
    if (externalRef) {
      intent = await tx.getPayment(externalRef);
      if (!intent) {
        intent = await tx.getPaymentByExternalRef(externalRef);
      }
    }
    if (!intent && metadataPaymentId) {
      intent = await tx.getPayment(metadataPaymentId);
    }

    if (!intent) {
      await tx.setWebhookEvent(eventDocId, {
        paymentId: rawPaymentId,
        processed: true,
        status: 'unmatched_intent',
        externalReference: externalRef,
        verifiedAmount: mpAmount,
        discrepancy: true,
        anomalyReason: 'Pago de Mercado Pago sin intención de pago registrada en FESTIVA.',
        processedAt: nowIso,
      });
      return {
        received: true,
        reconciled: false,
        reason: 'unmatched_payment_intent',
      };
    }

    // Re-check idempotency inside transaction
    if (
      existingWebhookStatus?.processed === true &&
      (mappedStatus !== 'approved' || intent.appliedToContract === true) &&
      mappedStatus !== 'partially_refunded'
    ) {
      return {
        received: true,
        reconciled: false,
        idempotent: true,
        reason: 'already_processed',
      };
    }

    if (
      existingWebhookBase?.processed === true &&
      existingWebhookBase?.status === mappedStatus &&
      (mappedStatus !== 'approved' || intent.appliedToContract === true) &&
      mappedStatus !== 'partially_refunded'
    ) {
      return {
        received: true,
        reconciled: false,
        idempotent: true,
        reason: 'already_processed',
      };
    }

    const contract = await tx.getContract(intent.contractId);
    if (!contract) {
      await tx.updatePayment(intent.paymentId, {
        paymentStatus: 'under_review',
        mercadoPagoPaymentId: rawPaymentId,
        verifiedAmount: mpAmount,
        anomalyReason: 'El contrato asociado a la intención de pago no existe.',
        updatedAt: nowIso,
      });
      await tx.setWebhookEvent(eventDocId, {
        paymentId: rawPaymentId,
        internalPaymentId: intent.paymentId,
        contractId: intent.contractId,
        processed: true,
        status: 'under_review',
        discrepancy: true,
        anomalyReason: 'Contrato no encontrado durante conciliación.',
        processedAt: nowIso,
      });
      return { received: true, reconciled: false, status: 'under_review', reason: 'contract_not_found' };
    }

    // Economic & commercial cross-validation checks
    const anomalies: string[] = [];
    if (currencyId !== 'MXN') {
      anomalies.push(`Moneda inválida (${currencyId || 'desconocida'}), se esperaba MXN.`);
    }
    if (!Number.isFinite(mpAmount) || mpAmount <= 0) {
      anomalies.push('Importe recibido de Mercado Pago inválido.');
    } else if (Math.abs(mpAmount - intent.expectedAmount) > 0.01) {
      anomalies.push(
        `Discrepancia de importe: esperado ${intent.expectedAmount.toFixed(2)} MXN, recibido ${mpAmount.toFixed(2)} MXN.`
      );
    }
    if (externalRef && externalRef !== intent.externalReference && externalRef !== intent.paymentId) {
      anomalies.push(`Referencia externa (${externalRef}) no coincide con intención (${intent.externalReference}).`);
    }
    if (metadataContractId && metadataContractId !== contract.id) {
      anomalies.push(`Metadata contract_id (${metadataContractId}) no coincide con ${contract.id}.`);
    }
    if (
      metadataPreferenceId &&
      intent.mercadoPagoPreferenceId &&
      metadataPreferenceId !== intent.mercadoPagoPreferenceId
    ) {
      anomalies.push('Preferencia asociada de Mercado Pago no coincide.');
    }
    if (expectedCollectorId && (!actualCollectorId || expectedCollectorId !== actualCollectorId)) {
      anomalies.push(
        actualCollectorId
          ? `Cuenta receptora (${actualCollectorId}) distinta a la configurada.`
          : 'Falta collector_id obligatorio en respuesta de Mercado Pago.'
      );
    }
    if (intent.clientId !== contract.clientId) {
      anomalies.push('Cliente de la intención no coincide con el titular del contrato.');
    }
    // Contradictory refund/status payload detected by mapMercadoPagoStatus
    if ((rawStatus === 'refunded' || rawStatus === 'partially_refunded') && mappedStatus === 'under_review') {
      anomalies.push(
        `Información contradictoria en reembolso Mercado Pago (status='${rawStatus}', transaction_amount=${mpAmount}, transaction_amount_refunded=${mpRefunded}).`
      );
    }

    if (anomalies.length > 0) {
      const anomalyReason = anomalies.join(' ');
      await tx.updatePayment(intent.paymentId, {
        paymentStatus: 'under_review',
        mercadoPagoPaymentId: rawPaymentId,
        verifiedAmount: Number.isFinite(mpAmount) ? mpAmount : 0,
        anomalyReason,
        updatedAt: nowIso,
      });
      if (contract.activePaymentId === intent.paymentId) {
        await tx.updateContract(contract.id, {
          activePaymentId: '',
          activePaymentType: '',
          activePaymentAmount: 0,
          activePaymentAttempt: 0,
          activePaymentNonce: '',
          activePaymentLockUntil: '',
          updatedAt: new Date(),
        });
      }
      await tx.setWebhookEvent(eventDocId, {
        paymentId: rawPaymentId,
        internalPaymentId: intent.paymentId,
        contractId: contract.id,
        externalReference: externalRef,
        verifiedAmount: Number.isFinite(mpAmount) ? mpAmount : 0,
        processed: true,
        status: 'under_review',
        discrepancy: true,
        anomalyReason,
        processedAt: nowIso,
      });
      await tx.setWebhookEvent(webhookStatusDocId, {
        paymentId: rawPaymentId,
        processed: true,
        status: 'under_review',
        processedAt: nowIso,
      });
      return {
        received: true,
        reconciled: false,
        status: 'under_review',
        anomalyReason,
      };
    }

    // Handle Chargeback / Mediation incidents (Bloque 4) without deleting prior history
    if (rawStatus === 'charged_back' || rawStatus === 'in_mediation' || rawStatus === 'in_process') {
      const isChargebackOrMediation = rawStatus === 'charged_back' || rawStatus === 'in_mediation';
      const incidentMsg =
        rawStatus === 'charged_back'
          ? `Contracargo (charged_back) reportado en Mercado Pago #${rawPaymentId}. Pago bajo revisión y nuevos cobros suspendidos.`
          : rawStatus === 'in_mediation'
            ? `Mediación / reclamo abierto en Mercado Pago #${rawPaymentId}. Pago bajo revisión y nuevos cobros suspendidos.`
            : `Pago en revisión por Mercado Pago (in_process) #${rawPaymentId}.`;

      await tx.updatePayment(intent.paymentId, {
        paymentStatus: 'under_review',
        mercadoPagoPaymentId: rawPaymentId,
        anomalyReason: incidentMsg,
        updatedAt: nowIso,
      });

      if (isChargebackOrMediation) {
        const contractPatch: Record<string, unknown> = {
          financialIncident: true,
          financialIncidentStatus: rawStatus,
          financialIncidentReason: incidentMsg.slice(0, 400),
          financialIncidentPaymentId: rawPaymentId,
          financialIncidentUpdatedAt: nowIso,
          paymentStatus: 'under_review',
          updatedAt: new Date(),
        };
        if (contract.activePaymentId === intent.paymentId) {
          contractPatch.activePaymentId = '';
          contractPatch.activePaymentType = '';
          contractPatch.activePaymentAmount = 0;
          contractPatch.activePaymentAttempt = 0;
          contractPatch.activePaymentNonce = '';
          contractPatch.activePaymentLockUntil = '';
        }
        await tx.updateContract(contract.id, contractPatch);

        await tx.addContractEvent({
          contractId: contract.id,
          folio: contract.folio,
          clientId: contract.clientId,
          providerOwnerId: contract.providerOwnerId,
          versionNumber: contract.currentVersion,
          eventType: 'disputed',
          actorUid: 'system',
          actorRole: 'system',
          actorName: 'Conciliación FESTIVA',
          summary: incidentMsg.slice(0, 390),
          documentSha256: contract.currentSha256,
        });

        await tx.addAuditLog({
          adminUid: 'system',
          adminEmail: 'system@festiva.mx',
          action: rawStatus === 'charged_back' ? 'MERCADOPAGO_CHARGEBACK_ALERT' : 'MERCADOPAGO_MEDIATION_ALERT',
          contractId: contract.id,
          paymentId: rawPaymentId,
          internalPaymentId: intent.paymentId,
          amount: mpAmount,
          reason: incidentMsg.slice(0, 300),
          timestamp: nowIso,
          result: 'under_review',
        });

        await tx.addNotification({
          userId: contract.clientId,
          title: `Incidencia de pago (${contract.folio})`.slice(0, 120),
          body: `Tu pago #${rawPaymentId} quedó en revisión por ${rawStatus === 'charged_back' ? 'contracargo' : 'mediación'}. Los pagos adicionales permanecen bloqueados.`.slice(0, 300),
          type: 'payment',
          linkTab: 'contracts',
          contractId: contract.id,
          read: false,
        });

        if (contract.providerOwnerId && contract.providerOwnerId !== 'demo') {
          await tx.addNotification({
            userId: contract.providerOwnerId,
            title: `Alerta de pago en revisión (${contract.folio})`.slice(0, 120),
            body: `Se reportó una incidencia (${rawStatus}) sobre el pago #${rawPaymentId}. El historial queda preservado mientras se resuelve.`.slice(0, 300),
            type: 'payment',
            linkTab: 'contracts',
            contractId: contract.id,
            read: false,
          });
        }

        const adminUids = (await tx.listAdminUids?.()) || [];
        for (const adminUid of adminUids) {
          if (adminUid && adminUid !== contract.clientId && adminUid !== contract.providerOwnerId) {
            await tx.addNotification({
              userId: adminUid,
              title: `ALERTA CONTRACARGO · ${contract.folio}`.slice(0, 120),
              body: `Incidencia ${rawStatus} en pago #${rawPaymentId} por ${mpAmount.toFixed(2)} MXN (contrato ${contract.id}).`.slice(0, 300),
              type: 'admin',
              linkTab: 'contracts',
              contractId: contract.id,
              read: false,
            });
          }
        }
      }

      await tx.setWebhookEvent(eventDocId, {
        paymentId: rawPaymentId,
        internalPaymentId: intent.paymentId,
        contractId: contract.id,
        externalReference: externalRef,
        processed: true,
        status: 'under_review',
        discrepancy: isChargebackOrMediation,
        anomalyReason: incidentMsg,
        processedAt: nowIso,
      });
      await tx.setWebhookEvent(webhookStatusDocId, {
        paymentId: rawPaymentId,
        processed: true,
        status: 'under_review',
        processedAt: nowIso,
      });

      return {
        received: true,
        reconciled: true,
        status: 'under_review',
        financialIncident: isChargebackOrMediation,
        paymentId: intent.paymentId,
      };
    }

    // Handle approved payment
    if (mappedStatus === 'approved') {
      if (intent.appliedToContract === true || intent.paymentStatus === 'approved') {
        await tx.setWebhookEvent(webhookStatusDocId, {
          paymentId: rawPaymentId,
          processed: true,
          status: 'approved',
          processedAt: nowIso,
        });
        return { received: true, reconciled: false, idempotent: true, reason: 'already_applied' };
      }

      if (contract.financialIncident === true) {
        const incMsg = `Pago aprobado recibido mientras existe una incidencia financiera abierta (${contract.financialIncidentStatus || 'under_review'}).`;
        await tx.updatePayment(intent.paymentId, {
          paymentStatus: 'under_review',
          mercadoPagoPaymentId: rawPaymentId,
          verifiedAmount: mpAmount,
          anomalyReason: incMsg,
          updatedAt: nowIso,
        });
        await tx.setWebhookEvent(eventDocId, {
          paymentId: rawPaymentId,
          internalPaymentId: intent.paymentId,
          contractId: contract.id,
          processed: true,
          status: 'under_review',
          discrepancy: true,
          anomalyReason: incMsg,
          processedAt: nowIso,
        });
        return { received: true, reconciled: false, status: 'under_review', anomalyReason: incMsg };
      }

      if (contract.status !== 'formalized') {
        const stateMsg = `Contrato en estado comercial '${contract.status}' no elegible para aplicar pago automático.`;
        await tx.updatePayment(intent.paymentId, {
          paymentStatus: 'under_review',
          mercadoPagoPaymentId: rawPaymentId,
          verifiedAmount: mpAmount,
          anomalyReason: stateMsg,
          updatedAt: nowIso,
        });
        await tx.setWebhookEvent(eventDocId, {
          paymentId: rawPaymentId,
          internalPaymentId: intent.paymentId,
          contractId: contract.id,
          processed: true,
          status: 'under_review',
          discrepancy: true,
          anomalyReason: stateMsg,
          processedAt: nowIso,
        });
        return { received: true, reconciled: false, status: 'under_review', anomalyReason: stateMsg };
      }

      const currentPaid = round2(Math.max(0, Number(contract.paidAmount) || 0));
      const remainingBefore = round2(Math.max(0, Number(contract.totalAmount) - currentPaid));
      if (intent.expectedAmount > remainingBefore + 0.01) {
        const overpayMsg = `Pago (${intent.expectedAmount.toFixed(2)}) excede el saldo pendiente (${remainingBefore.toFixed(2)}).`;
        await tx.updatePayment(intent.paymentId, {
          paymentStatus: 'under_review',
          mercadoPagoPaymentId: rawPaymentId,
          verifiedAmount: mpAmount,
          anomalyReason: overpayMsg,
          updatedAt: nowIso,
        });
        await tx.setWebhookEvent(eventDocId, {
          paymentId: rawPaymentId,
          internalPaymentId: intent.paymentId,
          contractId: contract.id,
          processed: true,
          status: 'under_review',
          discrepancy: true,
          anomalyReason: overpayMsg,
          processedAt: nowIso,
        });
        return { received: true, reconciled: false, status: 'under_review', anomalyReason: overpayMsg };
      }

      const newPaidAmount = round2(currentPaid + intent.expectedAmount);
      const newPendingBalance = round2(Math.max(0, Number(contract.totalAmount) - newPaidAmount));
      const newPaymentStatus = deriveContractPaymentStatusFromTotals({
        totalAmount: Number(contract.totalAmount),
        netPaid: newPaidAmount,
        refundedTotal: Number(contract.refundedAmountTotal || 0),
      });
      const contractCommissionTotal = round2(Number(contract.totalAmount) * FESTIVA_COMMISSION_RATE);
      const earnedCommission = round2(newPaidAmount * FESTIVA_COMMISSION_RATE);

      await tx.updatePayment(intent.paymentId, {
        paymentStatus: 'approved',
        appliedToContract: true,
        mercadoPagoPaymentId: rawPaymentId,
        verifiedAmount: mpAmount,
        refundedCommissionAmount: 0,
        netCommissionEarned: intent.commissionAmount,
        verifiedAt: nowIso,
        updatedAt: nowIso,
      });

      const contractPatch: Record<string, unknown> = {
        paidAmount: newPaidAmount,
        pendingBalance: newPendingBalance,
        paymentStatus: newPaymentStatus,
        lastPaymentUpdate: nowIso,
        mercadoPagoPaymentId: rawPaymentId,
        lastVerifiedAmount: mpAmount,
        commissionAmount: contractCommissionTotal,
        commissionInformativeAmount: contractCommissionTotal,
        commissionEarnedAmount: earnedCommission,
        updatedAt: new Date(),
      };
      if (contract.activePaymentId === intent.paymentId) {
        contractPatch.activePaymentId = '';
        contractPatch.activePaymentType = '';
        contractPatch.activePaymentAmount = 0;
        contractPatch.activePaymentAttempt = 0;
        contractPatch.activePaymentNonce = '';
        contractPatch.activePaymentLockUntil = '';
      }
      await tx.updateContract(contract.id, contractPatch);

      await tx.upsertVerifiedTransaction(`tx_${intent.paymentId}`, {
        ownerId: contract.clientId,
        eventId: contract.eventId,
        quoteId: contract.quoteId,
        contractId: contract.id,
        providerName: contract.providerBusinessName,
        amount: intent.expectedAmount,
        currency: 'MXN',
        type: intent.paymentType,
        method: 'card_gateway_pending',
        reference: `MP-${rawPaymentId}`,
        status: 'verified',
        notes: `Pago verificado vía webhook Mercado Pago (${intent.paymentType}) · Folio ${contract.folio}`.slice(0, 300),
      });

      await tx.syncContractExpensePaid(
        contract.eventId,
        contract.quoteId,
        newPaidAmount,
        Number(contract.totalAmount)
      );

      await tx.addContractEvent({
        contractId: contract.id,
        folio: contract.folio,
        clientId: contract.clientId,
        providerOwnerId: contract.providerOwnerId,
        versionNumber: contract.currentVersion,
        eventType: 'integrity_verified',
        actorUid: 'system',
        actorRole: 'system',
        actorName: 'Conciliación FESTIVA',
        summary: `Pago verificado ${intent.paymentType} por ${mpAmount.toFixed(2)} MXN (MP #${rawPaymentId}). Pagado acumulado: ${newPaidAmount.toFixed(2)} MXN · Saldo pendiente: ${newPendingBalance.toFixed(2)} MXN.`,
        documentSha256: contract.currentSha256,
      });

      await tx.addNotification({
        userId: contract.clientId,
        title: `Pago confirmado (${contract.folio})`.slice(0, 120),
        body: `Tu ${intent.paymentType === 'deposit' ? 'anticipo' : intent.paymentType === 'final' ? 'liquidación final' : 'abono'} por $${mpAmount.toFixed(2)} MXN fue verificado. Saldo pendiente: $${newPendingBalance.toFixed(2)} MXN.`.slice(0, 300),
        type: 'payment',
        linkTab: 'contracts',
        contractId: contract.id,
        read: false,
      });

      if (contract.providerOwnerId && contract.providerOwnerId !== 'demo') {
        await tx.addNotification({
          userId: contract.providerOwnerId,
          title: `Pago recibido (${contract.folio})`.slice(0, 120),
          body: `${contract.clientName} cubrió $${mpAmount.toFixed(2)} MXN vía Mercado Pago (Neto proveedor: $${intent.providerNetAmount.toFixed(2)} MXN, comisión FESTIVA 10%: $${intent.commissionAmount.toFixed(2)} MXN).`.slice(0, 300),
          type: 'payment',
          linkTab: 'contracts',
          contractId: contract.id,
          read: false,
        });
      }

      await tx.setWebhookEvent(eventDocId, {
        paymentId: rawPaymentId,
        internalPaymentId: intent.paymentId,
        contractId: contract.id,
        externalReference: externalRef,
        verifiedAmount: mpAmount,
        processed: true,
        status: 'approved',
        discrepancy: false,
        processedAt: nowIso,
      });
      await tx.setWebhookEvent(webhookStatusDocId, {
        paymentId: rawPaymentId,
        internalPaymentId: intent.paymentId,
        contractId: contract.id,
        processed: true,
        status: 'approved',
        processedAt: nowIso,
      });

      return {
        received: true,
        reconciled: true,
        status: 'approved',
        paymentId: intent.paymentId,
        contractId: contract.id,
        paidAmount: newPaidAmount,
        pendingBalance: newPendingBalance,
      };
    }

    // Handle verified refunded / partially_refunded webhooks without erasing contract or multi-payment balance
    if (mappedStatus === 'refunded' || mappedStatus === 'partially_refunded') {
      const prevRefundApplied = round2(Number(intent.refundAppliedAmount ?? intent.refundedAmount ?? 0) || 0);
      const targetRefund = round2(Math.min(intent.expectedAmount, mpRefunded));
      const deltaRefund = round2(Math.max(0, targetRefund - prevRefundApplied));
      const refundedComm = round2(targetRefund * FESTIVA_COMMISSION_RATE);
      const netComm = round2(Math.max(0, intent.commissionAmount - refundedComm));

      const allPayments = await tx.listPaymentsForContract(contract.id);
      const updatedPayments = allPayments.map((p) =>
        p.paymentId === intent.paymentId
          ? { ...p, refundAppliedAmount: targetRefund, refundedAmount: targetRefund }
          : p
      );
      const { netPaid, refundedTotal } = summarizeAppliedContractPayments(updatedPayments);
      const newPending = round2(Math.max(0, Number(contract.totalAmount) - netPaid));
      const nextContractPaymentStatus = deriveContractPaymentStatusFromTotals({
        totalAmount: Number(contract.totalAmount),
        netPaid,
        refundedTotal,
        hasIncident: contract.financialIncident === true,
      });
      const commissionEarned = round2(netPaid * FESTIVA_COMMISSION_RATE);

      await tx.updatePayment(intent.paymentId, {
        paymentStatus: mappedStatus,
        mercadoPagoPaymentId: rawPaymentId,
        refundedAmount: targetRefund,
        refundAppliedAmount: targetRefund,
        refundedCommissionAmount: refundedComm,
        netCommissionEarned: netComm,
        updatedAt: nowIso,
      });

      if (intent.appliedToContract && deltaRefund > 0) {
        await tx.updateContract(contract.id, {
          paidAmount: netPaid,
          pendingBalance: newPending,
          paymentStatus: nextContractPaymentStatus,
          refundedAmountTotal: refundedTotal,
          commissionInformativeAmount: round2(Number(contract.totalAmount) * FESTIVA_COMMISSION_RATE),
          commissionEarnedAmount: commissionEarned,
          lastPaymentUpdate: nowIso,
          updatedAt: new Date(),
        });

        await tx.upsertVerifiedTransaction(`tx_wh_ref_${rawPaymentId}_${targetRefund.toFixed(2)}`, {
          ownerId: contract.clientId,
          eventId: contract.eventId,
          quoteId: contract.quoteId,
          contractId: contract.id,
          providerName: contract.providerBusinessName,
          amount: deltaRefund,
          currency: 'MXN',
          type: 'refund_request',
          method: 'card_gateway_pending',
          reference: `MP-REFWH-${rawPaymentId}`,
          status: 'verified',
          notes: `Reembolso conciliado vía webhook Mercado Pago (${mappedStatus}) · Folio ${contract.folio}`.slice(0, 300),
        });

        await tx.syncContractExpensePaid(
          contract.eventId,
          contract.quoteId,
          netPaid,
          Number(contract.totalAmount)
        );
      }

      await tx.setWebhookEvent(eventDocId, {
        paymentId: rawPaymentId,
        internalPaymentId: intent.paymentId,
        contractId: contract.id,
        externalReference: externalRef,
        processed: true,
        status: mappedStatus,
        processedAt: nowIso,
      });
      await tx.setWebhookEvent(webhookStatusDocId, {
        paymentId: rawPaymentId,
        processed: true,
        status: mappedStatus,
        processedAt: nowIso,
      });

      return {
        received: true,
        reconciled: true,
        status: mappedStatus,
        contractPaymentStatus: nextContractPaymentStatus,
        paidAmount: netPaid,
        pendingBalance: newPending,
      };
    }

    // Handle pending / rejected / cancelled non-approved states
    await tx.updatePayment(intent.paymentId, {
      paymentStatus: mappedStatus,
      mercadoPagoPaymentId: rawPaymentId,
      updatedAt: nowIso,
    });
    if ((mappedStatus === 'rejected' || mappedStatus === 'cancelled') && contract.activePaymentId === intent.paymentId) {
      await tx.updateContract(contract.id, {
        activePaymentId: '',
        activePaymentType: '',
        activePaymentAmount: 0,
        activePaymentAttempt: 0,
        activePaymentNonce: '',
        activePaymentLockUntil: '',
        updatedAt: new Date(),
      });
    }
    await tx.setWebhookEvent(eventDocId, {
      paymentId: rawPaymentId,
      internalPaymentId: intent.paymentId,
      contractId: contract.id,
      externalReference: externalRef,
      processed: true,
      status: mappedStatus,
      processedAt: nowIso,
    });
    await tx.setWebhookEvent(webhookStatusDocId, {
      paymentId: rawPaymentId,
      processed: true,
      status: mappedStatus,
      processedAt: nowIso,
    });

    return {
      received: true,
      reconciled: true,
      status: mappedStatus,
      paymentId: intent.paymentId,
    };
  });

  return {
    statusCode: 200,
    body: outcome,
  };
}

/**
 * Authoritative server-side contract cancellation + 10% split calculation using Firestore state directly.
 */
export async function executeAuthoritativeContractCancellation(params: {
  repo: PaymentRepository;
  contractId: string;
  actorUid: string;
  actorName: string;
  actorEmailVerified: boolean;
  isAdmin?: boolean;
  cancellationReason: string;
  mutualForceMajeure?: boolean;
  cancelledByRoleOverride?: 'admin';
  nowIso?: string;
}): Promise<{
  contractId: string;
  folio: string;
  split: CancellationSplitResult;
  authoritativePaidAmount: number;
  policyVersion: string;
}> {
  if (!params.actorEmailVerified) {
    throw new PaymentError(403, 'EMAIL_NOT_VERIFIED', 'Debes verificar tu correo electrónico para cancelar contratos.');
  }
  if (!isValidSafeId(params.contractId)) {
    throw new PaymentError(400, 'INVALID_CONTRACT_ID', 'Identificador de contrato inválido.');
  }
  const cleanReason = String(params.cancellationReason || '').trim().slice(0, 500);
  if (cleanReason.length < 4) {
    throw new PaymentError(400, 'INVALID_CANCELLATION_REASON', 'Indica un motivo de cancelación (mínimo 4 caracteres).');
  }

  const nowIso = params.nowIso || new Date().toISOString();

  return params.repo.runTransaction(async (tx) => {
    const contract = await tx.getContract(params.contractId);
    if (!contract) {
      throw new PaymentError(404, 'CONTRACT_NOT_FOUND', 'El contrato especificado no existe.');
    }

    const isClient = contract.clientId === params.actorUid;
    const isProvider = contract.providerOwnerId === params.actorUid;
    const isAdmin = Boolean(params.isAdmin);
    if (!isClient && !isProvider && !isAdmin) {
      throw new PaymentError(403, 'UNAUTHORIZED_CANCELLATION', 'No estás autorizado para cancelar este contrato.');
    }

    if (contract.status === 'cancelled') {
      throw new PaymentError(409, 'ALREADY_CANCELLED', 'Este contrato ya fue cancelado anteriormente.');
    }
    if (contract.status === 'completed') {
      throw new PaymentError(409, 'CONTRACT_COMPLETED', 'No se puede cancelar un contrato finalizado.');
    }

    const cancelledByRole: 'client' | 'provider' | 'admin' =
      isAdmin && params.cancelledByRoleOverride === 'admin'
        ? 'admin'
        : isClient
          ? 'client'
          : isProvider
            ? 'provider'
            : 'admin';

    const payments = await tx.listPaymentsForContract(contract.id);
    const { netPaid } = summarizeAppliedContractPayments(payments);
    const storedPaid = round2(Math.max(0, Number(contract.paidAmount) || 0));
    const authoritativePaid = round2(
      Math.min(
        Number(contract.totalAmount) || 0,
        payments.some((p) => p.appliedToContract) ? netPaid : storedPaid
      )
    );

    const mutualForceMajeure = Boolean(params.mutualForceMajeure);
    const split = calculateCancellationSplit({
      totalAmount: Number(contract.totalAmount) || 0,
      amountCovered: authoritativePaid,
      eventDate: contract.eventDate,
      cancelledByRole,
      mutualForceMajeure,
      referenceDateIso: nowIso,
    });

    // Sanity bounds: split components must never exceed really available covered amount
    const totalDistributed = round2(split.splitClientRefund + split.splitProviderPayout + split.splitPlatformFee);
    if (
      split.splitClientRefund < 0 ||
      split.splitProviderPayout < 0 ||
      split.splitPlatformFee < 0 ||
      totalDistributed > authoritativePaid + 0.02 ||
      split.splitClientRefund > authoritativePaid + 0.01
    ) {
      throw new PaymentError(500, 'INVALID_SPLIT_BOUNDS', 'Distribución de cancelación excede el importe cubierto real.');
    }

    const informativeComm = round2(Number(contract.totalAmount) * FESTIVA_COMMISSION_RATE);

    await tx.updateContract(contract.id, {
      status: 'cancelled',
      cancellationReason: cleanReason,
      cancelledByRole,
      cancelledByUid: params.actorUid,
      splitClientRefund: split.splitClientRefund,
      splitProviderPayout: split.splitProviderPayout,
      splitPlatformFee: split.splitPlatformFee,
      splitPolicyTier: split.splitPolicyTier.slice(0, 160),
      cancellationAuthority: 'server',
      cancellationPolicyVersion: ACTIVE_CANCELLATION_POLICY_VERSION,
      cancellationCalculatedAtIso: nowIso,
      cancellationBasePaidAmount: authoritativePaid,
      cancellationMutualForceMajeure: mutualForceMajeure,
      commissionInformativeAmount: informativeComm,
      commissionEarnedAmount: split.splitPlatformFee,
      activePaymentId: '',
      activePaymentType: '',
      activePaymentAmount: 0,
      activePaymentAttempt: 0,
      activePaymentNonce: '',
      activePaymentLockUntil: '',
      updatedAt: new Date(nowIso),
    });

    await tx.addContractEvent({
      contractId: contract.id,
      folio: contract.folio,
      clientId: contract.clientId,
      providerOwnerId: contract.providerOwnerId,
      versionNumber: contract.currentVersion,
      eventType: 'cancelled',
      actorUid: params.actorUid,
      actorRole: cancelledByRole,
      actorName: (params.actorName || 'Usuario FESTIVA').slice(0, 120),
      summary: `Contrato cancelado en servidor (${split.splitPolicyTier}). Base pagada: $${authoritativePaid.toFixed(2)} | Cliente: $${split.splitClientRefund.toFixed(2)} | Proveedor: $${split.splitProviderPayout.toFixed(2)} | FESTIVA: $${split.splitPlatformFee.toFixed(2)} MXN.`,
      documentSha256: contract.currentSha256,
    });

    const counterpartyUid = cancelledByRole === 'client' ? contract.providerOwnerId : contract.clientId;
    if (counterpartyUid && counterpartyUid !== 'demo') {
      await tx.addNotification({
        userId: counterpartyUid,
        title: `Contrato cancelado (${contract.folio})`.slice(0, 120),
        body: `Se registró la cancelación verificada en servidor. Reembolso autorizado cliente: $${split.splitClientRefund.toFixed(2)} MXN.`,
        type: 'contract',
        read: false,
        linkTab: 'contracts',
        contractId: contract.id,
      });
    }

    return {
      contractId: contract.id,
      folio: contract.folio,
      split,
      authoritativePaidAmount: authoritativePaid,
      policyVersion: ACTIVE_CANCELLATION_POLICY_VERSION,
    };
  });
}

function computeServerRefundPolicyCeiling(params: {
  contract: ContractRecord;
  verifiedPaidTotal: number;
  remainingCapturedFunds: number;
}): number {
  const { contract, verifiedPaidTotal, remainingCapturedFunds } = params;

  const capByRole = contract.cancelledByRole === 'provider' ? 'provider' : contract.cancelledByRole === 'admin' ? 'admin' : 'client';
  const refIso = contract.cancellationCalculatedAtIso || contract.lastPaymentUpdate || new Date().toISOString();

  // If server-calculated cancellation was recorded, recalculate directly from true verified paid base and confirm
  if (contract.cancellationAuthority === 'server') {
    const serverRecomputed = calculateCancellationSplit({
      totalAmount: Number(contract.totalAmount) || 0,
      amountCovered: Math.min(Number(contract.totalAmount) || 0, verifiedPaidTotal),
      eventDate: contract.eventDate,
      cancelledByRole: capByRole,
      mutualForceMajeure: Boolean(contract.cancellationMutualForceMajeure),
      referenceDateIso: refIso,
    });
    return round2(Math.min(remainingCapturedFunds, serverRecomputed.splitClientRefund));
  }

  // Legacy cancelled contract without server authority marker: NEVER blindly trust client-writable splitClientRefund alone
  const legacyByPolicy = calculateCancellationSplit({
    totalAmount: Number(contract.totalAmount) || 0,
    amountCovered: Math.min(Number(contract.totalAmount) || 0, verifiedPaidTotal),
    eventDate: contract.eventDate,
    cancelledByRole: capByRole,
    mutualForceMajeure: Boolean(contract.cancellationMutualForceMajeure),
    referenceDateIso: refIso,
  });

  const maxAcrossServerAndStored =
    typeof contract.splitClientRefund === 'number'
      ? Math.min(legacyByPolicy.splitClientRefund, Math.max(0, round2(contract.splitClientRefund)))
      : legacyByPolicy.splitClientRefund;

  return round2(Math.min(remainingCapturedFunds, maxAcrossServerAndStored));
}

/**
 * Recoverable, idempotent, multi-partial refund execution pipeline.
 */
export async function executeAuthorizedRefund(params: {
  repo: PaymentRepository;
  gateway: MercadoPagoGateway;
  contractId: string;
  mercadoPagoPaymentId: string;
  amount: number;
  reason?: string;
  adminUid: string;
  adminEmail: string;
}): Promise<{
  success: true;
  refundId: string;
  status: string;
  amount: number;
  recoveredFromPending?: boolean;
  contractPaymentStatus: string;
}> {
  const { contractId, mercadoPagoPaymentId, amount } = params;
  if (!isValidSafeId(contractId) || !isValidSafeId(mercadoPagoPaymentId)) {
    throw new PaymentError(400, 'INVALID_IDS', 'ID de contrato o pago inválido.');
  }
  const safeAmount = round2(Number(amount));
  if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
    throw new PaymentError(400, 'INVALID_REFUND_AMOUNT', 'Monto de reembolso inválido.');
  }

  // 1. Inspect Mercado Pago real payment + refunds FIRST (read-only lookup outside lock)
  const mpPay = await params.gateway.getPayment(mercadoPagoPaymentId);
  const mpRefunds =
    (typeof params.gateway.listRefunds === 'function'
      ? await params.gateway.listRefunds(mercadoPagoPaymentId).catch(() => mpPay.refunds || [])
      : mpPay.refunds) || [];

  const mpCurrency = String(mpPay.currency_id || '').trim().toUpperCase();
  const mpRawStatus = String(mpPay.status || '').trim().toLowerCase();
  const mpPaid = round2(Number(mpPay.transaction_amount));
  const mpAlreadyRefunded = round2(
    Math.max(
      Number(mpPay.transaction_amount_refunded) || 0,
      mpRefunds.reduce((s, r) => s + (String(r.status || '').toLowerCase() !== 'rejected' ? round2(Number(r.amount) || 0) : 0), 0)
    )
  );

  // 2. Transactional reservation & recovery lookup
  const step2 = await params.repo.runTransaction(async (tx) => {
    const cData = await tx.getContract(contractId);
    if (!cData) {
      throw new PaymentError(404, 'CONTRACT_NOT_FOUND', 'El contrato especificado no existe.');
    }
    if (cData.status !== 'cancelled') {
      throw new PaymentError(
        409,
        'CONTRACT_NOT_CANCELLED',
        'El contrato debe estar cancelado antes de ejecutar un reembolso.'
      );
    }

    const contractPayments = await tx.listPaymentsForContract(contractId);
    const externalRef = String(mpPay.external_reference || '').trim();
    const metaPaymentId = String(mpPay.metadata?.payment_id || '').trim();

    let linkedPayment =
      contractPayments.find((p) => p.mercadoPagoPaymentId === mercadoPagoPaymentId) ||
      (externalRef ? contractPayments.find((p) => p.paymentId === externalRef || p.externalReference === externalRef) : undefined) ||
      (metaPaymentId ? contractPayments.find((p) => p.paymentId === metaPaymentId) : undefined) ||
      null;

    if (!linkedPayment && externalRef) {
      linkedPayment = (await tx.getPayment(externalRef)) || (await tx.getPaymentByExternalRef(externalRef));
    }

    const matchesContract =
      (linkedPayment && linkedPayment.contractId === contractId) ||
      externalRef === cData.folio ||
      externalRef === contractId;

    if (!matchesContract) {
      throw new PaymentError(
        403,
        'PAYMENT_CONTRACT_MISMATCH',
        'El pago especificado no pertenece a este contrato.'
      );
    }

    if (mpCurrency !== 'MXN') {
      throw new PaymentError(400, 'INVALID_PAYMENT_CURRENCY', `Moneda incompatible (${mpCurrency || 'desconocida'}); solo MXN.`);
    }

    if (mpRawStatus !== 'approved' && mpRawStatus !== 'partially_refunded') {
      throw new PaymentError(
        409,
        'PAYMENT_NOT_REFUNDABLE_STATUS',
        `El pago en Mercado Pago tiene estado '${mpPay.status}', no elegible para reembolso.`
      );
    }

    const existingIntents = await tx.listRefundIntentsForContract(contractId);
    const pendingSameOp = existingIntents.find(
      (ri) =>
        ri.mercadoPagoPaymentId === mercadoPagoPaymentId &&
        Math.abs(ri.amount - safeAmount) <= 0.01 &&
        ri.status === 'pending_gateway'
    );

    if (pendingSameOp) {
      // Recover unfinished refund after prior server crash without throwing 409 or duplicating refund!
      await tx.updateContract(contractId, {
        refundExecutionPending: true,
        updatedAt: new Date(),
      });
      return {
        recovering: true as const,
        contract: cData,
        linkedPayment,
        refundIntent: pendingSameOp,
      };
    }

    // Check local & MP already-refunded amounts cleanly before approving new partial/total refund
    const reconciledOnThisPaymentCount = existingIntents.filter(
      (ri) => ri.mercadoPagoPaymentId === mercadoPagoPaymentId && ri.status === 'reconciled'
    ).length;

    const paymentAlreadyRefundedLocal = linkedPayment
      ? round2(Number(linkedPayment.refundAppliedAmount ?? linkedPayment.refundedAmount ?? 0) || 0)
      : 0;
    const effectivePaymentRefunded = round2(Math.max(mpAlreadyRefunded, paymentAlreadyRefundedLocal));
    const remainingOnPayment = round2(Math.max(0, mpPaid - effectivePaymentRefunded));

    if (remainingOnPayment <= 0.005) {
      throw new PaymentError(
        409,
        'REFUND_ALREADY_EXECUTED',
        'El pago seleccionado ya fue reembolsado en su totalidad.'
      );
    }
    if (safeAmount > remainingOnPayment + 0.01) {
      throw new PaymentError(
        400,
        'REFUND_EXCEEDS_AVAILABLE',
        `El monto solicitado (${safeAmount.toFixed(2)}) excede el saldo reembolsable disponible del pago (${remainingOnPayment.toFixed(2)} MXN).`
      );
    }

    const { verifiedPaidTotal, refundedTotal } = summarizeAppliedContractPayments(contractPayments);
    const effectiveVerifiedPaid = verifiedPaidTotal > 0 ? verifiedPaidTotal : round2(Math.max(0, Number(cData.paidAmount) || 0));
    const effectiveRefundedTotal = Math.max(refundedTotal, round2(Number(cData.refundedAmountTotal || 0)));
    const remainingCapturedFunds = round2(Math.max(0, effectiveVerifiedPaid - effectiveRefundedTotal));

    const maxAdditionalPolicyRefund = computeServerRefundPolicyCeiling({
      contract: cData,
      verifiedPaidTotal: effectiveVerifiedPaid,
      remainingCapturedFunds,
    });

    if (safeAmount > maxAdditionalPolicyRefund + 0.01) {
      throw new PaymentError(
        400,
        'REFUND_EXCEEDS_POLICY',
        `El monto solicitado (${safeAmount.toFixed(2)}) excede el saldo reembolsable autorizado por política y fondos capturados (${maxAdditionalPolicyRefund.toFixed(2)} MXN).`
      );
    }

    const seq = reconciledOnThisPaymentCount + 1;
    const idempotencyKey = sha256Hex(
      `refund:${contractId}:${mercadoPagoPaymentId}:seq${seq}:${safeAmount.toFixed(2)}`
    );
    const refundIntentId = `ref_${idempotencyKey.slice(0, 28)}`;
    const nowIso = new Date().toISOString();

    const newIntent: RefundIntentRecord = {
      id: refundIntentId,
      refundIntentId,
      contractId,
      internalPaymentId: linkedPayment?.paymentId || externalRef || '',
      mercadoPagoPaymentId,
      amount: safeAmount,
      currency: 'MXN',
      idempotencyKey,
      status: 'pending_gateway',
      baselineRefundedAmountOnMp: mpAlreadyRefunded,
      baselineRefundIds: mpRefunds.map((r) => String(r.id)),
      reason: (params.reason || 'Reembolso autorizado por administración general').slice(0, 300),
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    await tx.setRefundIntent(refundIntentId, newIntent);
    await tx.updateContract(contractId, {
      refundExecutionPending: true,
      updatedAt: new Date(),
    });

    return {
      recovering: false as const,
      contract: cData,
      linkedPayment,
      refundIntent: newIntent,
    };
  });

  const { refundIntent, recovering } = step2;

  // 3. Determine whether MP already executed the refund (during recovery) or call MP API
  let refundData: MercadoPagoRefundResult | null = null;
  let recoveredFromPending = false;

  if (recovering) {
    const newMpRefund = mpRefunds.find(
      (r) =>
        !refundIntent.baselineRefundIds.includes(String(r.id)) &&
        Math.abs(round2(Number(r.amount) || 0) - refundIntent.amount) <= 0.01 &&
        String(r.status || '').toLowerCase() !== 'rejected'
    );
    const refundedDeltaObserved = round2(mpAlreadyRefunded - refundIntent.baselineRefundedAmountOnMp);
    if (newMpRefund) {
      refundData = newMpRefund;
      recoveredFromPending = true;
    } else if (refundedDeltaObserved + 0.01 >= refundIntent.amount) {
      refundData = {
        id: `mp_recovered_${refundIntent.refundIntentId.slice(4, 16)}`,
        status: 'approved',
        amount: refundIntent.amount,
      };
      recoveredFromPending = true;
    }
  }

  if (!refundData) {
    try {
      refundData = await params.gateway.createRefund({
        paymentId: mercadoPagoPaymentId,
        amount: refundIntent.amount,
        idempotencyKey: refundIntent.idempotencyKey,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message.slice(0, 240) : 'Error ejecutando reembolso';
      await params.repo.runTransaction(async (tx) => {
        await tx.updateRefundIntent(refundIntent.refundIntentId, {
          status: 'failed',
          lastError: errMsg,
          updatedAtIso: new Date().toISOString(),
        });
        await tx.updateContract(contractId, {
          refundExecutionPending: false,
          updatedAt: new Date(),
        });
      });
      throw err;
    }
  }

  // 4. Atomic Reconciliation Transaction (updates paidAmount, pendingBalance, paymentStatus, commission, ledger, expense, audit)
  const finalResult = await params.repo.runTransaction(async (tx) => {
    const nowIso = new Date().toISOString();
    const freshContract = await tx.getContract(contractId);
    if (!freshContract) {
      throw new PaymentError(404, 'CONTRACT_NOT_FOUND', 'Contrato no encontrado tras ejecutar reembolso.');
    }

    const contractPayments = await tx.listPaymentsForContract(contractId);
    const linked =
      (step2.linkedPayment ? await tx.getPayment(step2.linkedPayment.paymentId) : null) ||
      contractPayments.find((p) => p.mercadoPagoPaymentId === mercadoPagoPaymentId) ||
      null;

    const prevPaymentRefunded = linked ? round2(Number(linked.refundAppliedAmount ?? linked.refundedAmount ?? 0) || 0) : 0;
    const newPaymentRefunded = round2(prevPaymentRefunded + refundIntent.amount);
    const paymentFullyRefunded = newPaymentRefunded + 0.01 >= mpPaid;
    const nextSinglePaymentStatus: PaymentStatus = paymentFullyRefunded ? 'refunded' : 'partially_refunded';

    const effectiveAppliedPayments = contractPayments.map((p) =>
      linked && p.paymentId === linked.paymentId
        ? { ...p, refundAppliedAmount: newPaymentRefunded, refundedAmount: newPaymentRefunded }
        : p
    );

    const { verifiedPaidTotal, refundedTotal } = summarizeAppliedContractPayments(effectiveAppliedPayments);
    const finalVerifiedPaid = verifiedPaidTotal > 0 ? verifiedPaidTotal : round2(Number(freshContract.paidAmount || 0) + refundIntent.amount);
    const finalRefundedTotal = linked
      ? refundedTotal
      : round2(Number(freshContract.refundedAmountTotal || 0) + refundIntent.amount);

    const newPaidAmount = round2(Math.max(0, finalVerifiedPaid - finalRefundedTotal));
    const newPendingBalance = round2(Math.max(0, Number(freshContract.totalAmount) - newPaidAmount));
    const nextContractPaymentStatus = deriveContractPaymentStatusFromTotals({
      totalAmount: Number(freshContract.totalAmount),
      netPaid: newPaidAmount,
      refundedTotal: finalRefundedTotal,
      hasIncident: freshContract.financialIncident === true,
    });

    const informativeComm = round2(Number(freshContract.totalAmount) * FESTIVA_COMMISSION_RATE);
    const earnedComm = round2(newPaidAmount * FESTIVA_COMMISSION_RATE);

    await tx.updateRefundIntent(refundIntent.refundIntentId, {
      status: 'reconciled',
      mercadoPagoRefundId: String(refundData!.id),
      mercadoPagoRefundStatus: String(refundData!.status || 'approved'),
      reconciledAtIso: nowIso,
      updatedAtIso: nowIso,
    });

    await tx.updateContract(contractId, {
      refundExecutionPending: false,
      refundExecuted: true,
      refundExecutedAt: nowIso,
      mercadoPagoRefundId: String(refundData!.id),
      refundedAmountTotal: finalRefundedTotal,
      paidAmount: newPaidAmount,
      pendingBalance: newPendingBalance,
      refundAuthorizedByEmail: params.adminEmail,
      refundAuthorizedByUid: params.adminUid,
      paymentStatus: nextContractPaymentStatus,
      commissionInformativeAmount: informativeComm,
      commissionEarnedAmount: earnedComm,
      lastPaymentUpdate: nowIso,
      updatedAt: new Date(),
    });

    if (linked) {
      const refundedPaymentComm = round2(newPaymentRefunded * FESTIVA_COMMISSION_RATE);
      const netPaymentComm = round2(Math.max(0, linked.commissionAmount - refundedPaymentComm));
      await tx.updatePayment(linked.paymentId, {
        paymentStatus: nextSinglePaymentStatus,
        refundedAmount: newPaymentRefunded,
        refundAppliedAmount: newPaymentRefunded,
        refundedCommissionAmount: refundedPaymentComm,
        netCommissionEarned: netPaymentComm,
        mercadoPagoPaymentId,
        updatedAt: nowIso,
      });
    }

    await tx.upsertVerifiedTransaction(`tx_ref_${refundIntent.refundIntentId}`, {
      ownerId: freshContract.clientId,
      eventId: freshContract.eventId,
      quoteId: freshContract.quoteId,
      contractId: freshContract.id,
      providerName: freshContract.providerBusinessName,
      amount: refundIntent.amount,
      currency: 'MXN',
      type: 'refund_request',
      method: 'card_gateway_pending',
      reference: `MP-REF-${refundData!.id}`,
      status: 'verified',
      notes: `Reembolso ${paymentFullyRefunded ? 'total pago' : 'parcial'} Mercado Pago #${refundData!.id} · Folio ${freshContract.folio}`.slice(0, 300),
    });

    await tx.syncContractExpensePaid(
      freshContract.eventId,
      freshContract.quoteId,
      newPaidAmount,
      Number(freshContract.totalAmount)
    );

    await tx.addContractEvent({
      contractId: freshContract.id,
      folio: freshContract.folio,
      clientId: freshContract.clientId,
      providerOwnerId: freshContract.providerOwnerId,
      versionNumber: freshContract.currentVersion,
      eventType: 'integrity_verified',
      actorUid: params.adminUid,
      actorRole: 'admin',
      actorName: params.adminEmail,
      summary: `Reembolso ${recoveredFromPending ? '(recuperado) ' : ''}MP #${refundData!.id} por $${refundIntent.amount.toFixed(2)} MXN sobre pago #${mercadoPagoPaymentId}. Neto pagado: $${newPaidAmount.toFixed(2)} MXN · Estado: ${nextContractPaymentStatus}.`.slice(0, 390),
      documentSha256: freshContract.currentSha256,
    });

    await tx.addNotification({
      userId: freshContract.clientId,
      title: `Reembolso procesado (${freshContract.folio})`.slice(0, 120),
      body: `Se acreditó un reembolso por $${refundIntent.amount.toFixed(2)} MXN vía Mercado Pago (#${refundData!.id}).`.slice(0, 300),
      type: 'payment',
      linkTab: 'contracts',
      contractId: freshContract.id,
      read: false,
    });

    if (freshContract.providerOwnerId && freshContract.providerOwnerId !== 'demo') {
      await tx.addNotification({
        userId: freshContract.providerOwnerId,
        title: `Reembolso registrado (${freshContract.folio})`.slice(0, 120),
        body: `Se procesó reembolso por $${refundIntent.amount.toFixed(2)} MXN (#${refundData!.id}). Estado financiero: ${nextContractPaymentStatus}.`.slice(0, 300),
        type: 'payment',
        linkTab: 'contracts',
        contractId: freshContract.id,
        read: false,
      });
    }

    await tx.addAuditLog({
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: 'EXECUTE_MERCADOPAGO_REFUND',
      contractId,
      paymentId: String(mercadoPagoPaymentId),
      refundIntentId: refundIntent.refundIntentId,
      refundId: String(refundData!.id),
      amount: refundIntent.amount,
      recoveredFromPending,
      contractPaymentStatus: nextContractPaymentStatus,
      reason: (params.reason || 'Reembolso autorizado por administración general').slice(0, 300),
      timestamp: nowIso,
      result: 'success',
    });

    return {
      contractPaymentStatus: nextContractPaymentStatus,
    };
  });

  return {
    success: true,
    refundId: String(refundData.id),
    status: String(refundData.status || 'approved'),
    amount: Number(refundData.amount || refundIntent.amount),
    recoveredFromPending,
    contractPaymentStatus: finalResult.contractPaymentStatus,
  };
}

export class HttpMercadoPagoGateway implements MercadoPagoGateway {
  private accessToken: string;

  constructor(accessToken: string) {
    this.accessToken = accessToken.trim();
  }

  async createPreference(params: {
    idempotencyKey: string;
    payload: Record<string, unknown>;
  }): Promise<MercadoPagoPreferenceCreateResult> {
    const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': params.idempotencyKey,
      },
      body: JSON.stringify(params.payload),
    });
    const data = (await res.json().catch(() => ({}))) as MercadoPagoPreferenceCreateResult & {
      message?: string;
    };
    if (!res.ok) {
      throw new PaymentError(
        res.status,
        'MERCADOPAGO_PREFERENCE_ERROR',
        data.message || 'Error al crear preferencia en Mercado Pago',
        data as unknown as Record<string, unknown>
      );
    }
    return data;
  }

  async getPayment(paymentId: string): Promise<MercadoPagoPaymentLookupResult> {
    if (!isValidSafeId(paymentId)) {
      throw new PaymentError(400, 'INVALID_PAYMENT_ID', 'ID de pago inválido.');
    }
    const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
      },
    });
    if (!res.ok) {
      throw new PaymentError(
        502,
        'MERCADOPAGO_LOOKUP_ERROR',
        `Error al consultar pago ${paymentId} en Mercado Pago API (status ${res.status})`
      );
    }
    return (await res.json()) as MercadoPagoPaymentLookupResult;
  }

  async listRefunds(paymentId: string): Promise<MercadoPagoRefundResult[]> {
    if (!isValidSafeId(paymentId)) {
      return [];
    }
    const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}/refunds`, {
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
      },
    });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => [])) as unknown;
    return Array.isArray(data) ? (data as MercadoPagoRefundResult[]) : [];
  }

  async createRefund(params: {
    paymentId: string;
    amount: number;
    idempotencyKey: string;
  }): Promise<MercadoPagoRefundResult> {
    if (!isValidSafeId(params.paymentId)) {
      throw new PaymentError(400, 'INVALID_PAYMENT_ID', 'ID de pago inválido.');
    }
    const res = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(params.paymentId)}/refunds`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': params.idempotencyKey,
        },
        body: JSON.stringify({ amount: params.amount }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as MercadoPagoRefundResult & {
      message?: string;
    };
    if (!res.ok) {
      throw new PaymentError(
        res.status,
        'MERCADOPAGO_REFUND_ERROR',
        data.message || 'Error al ejecutar reembolso en Mercado Pago',
        data as unknown as Record<string, unknown>
      );
    }
    return data;
  }
}

export class FirestorePaymentRepository implements PaymentRepository {
  private db: Firestore;

  constructor(db: Firestore) {
    this.db = db;
  }

  async runTransaction<T>(fn: (tx: PaymentTxContext) => Promise<T>): Promise<T> {
    return this.db.runTransaction(async (fsTx) => {
      const ctx: PaymentTxContext = {
        getContract: async (contractId: string) => {
          const snap = await fsTx.get(this.db.collection('contracts').doc(contractId));
          return snap.exists ? ({ id: snap.id, ...(snap.data() as Omit<ContractRecord, 'id'>) }) : null;
        },
        updateContract: async (contractId: string, patch: Record<string, unknown>) => {
          fsTx.update(this.db.collection('contracts').doc(contractId), patch);
        },
        getPayment: async (paymentId: string) => {
          const snap = await fsTx.get(this.db.collection('payments').doc(paymentId));
          return snap.exists ? ({ id: snap.id, ...(snap.data() as Omit<PaymentRecord, 'id'>) }) : null;
        },
        getPaymentByExternalRef: async (externalRef: string) => {
          const qSnap = await fsTx.get(
            this.db.collection('payments').where('externalReference', '==', externalRef).limit(1)
          );
          if (qSnap.empty) return null;
          const d = qSnap.docs[0];
          return { id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) };
        },
        listPaymentsForContract: async (contractId: string) => {
          const qSnap = await fsTx.get(
            this.db.collection('payments').where('contractId', '==', contractId)
          );
          return qSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }));
        },
        findActivePendingPayment: async (contractId: string, paymentType: PaymentType) => {
          const qSnap = await fsTx.get(
            this.db
              .collection('payments')
              .where('contractId', '==', contractId)
              .where('paymentType', '==', paymentType)
              .where('paymentStatus', '==', 'pending')
              .limit(1)
          );
          if (qSnap.empty) return null;
          const d = qSnap.docs[0];
          return { id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) };
        },
        setPayment: async (paymentId: string, data: PaymentRecord) => {
          const { id: _id, ...rest } = data;
          fsTx.set(this.db.collection('payments').doc(paymentId), {
            ...rest,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        },
        updatePayment: async (paymentId: string, patch: Record<string, unknown>) => {
          fsTx.set(
            this.db.collection('payments').doc(paymentId),
            { ...patch, updatedAt: new Date() },
            { merge: true }
          );
        },
        getWebhookEvent: async (eventDocId: string) => {
          const snap = await fsTx.get(this.db.collection('webhookEvents').doc(eventDocId));
          return snap.exists ? (snap.data() as WebhookEventRecord) : null;
        },
        setWebhookEvent: async (eventDocId: string, data: Record<string, unknown>) => {
          fsTx.set(this.db.collection('webhookEvents').doc(eventDocId), data, { merge: true });
        },
        getRefundIntent: async (refundIntentId: string) => {
          const snap = await fsTx.get(this.db.collection('refundIntents').doc(refundIntentId));
          return snap.exists ? ({ id: snap.id, ...(snap.data() as Omit<RefundIntentRecord, 'id'>) }) : null;
        },
        setRefundIntent: async (refundIntentId: string, data: RefundIntentRecord) => {
          const { id: _id, ...rest } = data;
          fsTx.set(this.db.collection('refundIntents').doc(refundIntentId), rest);
        },
        updateRefundIntent: async (refundIntentId: string, patch: Record<string, unknown>) => {
          fsTx.set(this.db.collection('refundIntents').doc(refundIntentId), patch, { merge: true });
        },
        listRefundIntentsForContract: async (contractId: string) => {
          const qSnap = await fsTx.get(
            this.db.collection('refundIntents').where('contractId', '==', contractId)
          );
          return qSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RefundIntentRecord, 'id'>) }));
        },
        listAdminUids: async () => {
          const qSnap = await fsTx.get(this.db.collection('admins').limit(10));
          return qSnap.docs.map((d) => d.id);
        },
        addNotification: async (data: Record<string, unknown>) => {
          fsTx.set(this.db.collection('notifications').doc(), {
            ...data,
            createdAt: new Date(),
          });
        },
        addContractEvent: async (data: Record<string, unknown>) => {
          fsTx.set(this.db.collection('contractEvents').doc(), {
            ...data,
            createdAt: new Date(),
          });
        },
        addAuditLog: async (data: Record<string, unknown>) => {
          fsTx.set(this.db.collection('auditLogs').doc(), data);
        },
        upsertVerifiedTransaction: async (txId: string, data: Record<string, unknown>) => {
          fsTx.set(
            this.db.collection('transactions').doc(txId),
            {
              ...data,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            { merge: true }
          );
        },
        syncContractExpensePaid: async (eventId: string, quoteId: string, paidAmount: number, totalAmount: number) => {
          if (!eventId || !quoteId) return;
          const expRef = this.db.collection('events').doc(eventId).collection('expenses').doc(`exp_qt_${quoteId}`);
          const expSnap = await fsTx.get(expRef);
          if (expSnap.exists) {
            const safePaid = round2(Math.min(totalAmount, paidAmount));
            const nextStatus = safePaid >= totalAmount && totalAmount > 0 ? 'paid' : safePaid > 0 ? 'deposit_paid' : 'pending';
            fsTx.update(expRef, {
              paidAmount: safePaid,
              status: nextStatus,
              paymentMethod: 'card_gateway_pending',
              updatedAt: new Date(),
            });
          }
        },
      };
      return fn(ctx);
    });
  }

  async getContractByFolioOrId(ref: string): Promise<ContractRecord | null> {
    const byId = await this.db.collection('contracts').doc(ref).get();
    if (byId.exists) {
      return { id: byId.id, ...(byId.data() as Omit<ContractRecord, 'id'>) };
    }
    const qSnap = await this.db.collection('contracts').where('folio', '==', ref).limit(1).get();
    if (qSnap.empty) return null;
    const d = qSnap.docs[0];
    return { id: d.id, ...(d.data() as Omit<ContractRecord, 'id'>) };
  }

  async getPayment(paymentId: string): Promise<PaymentRecord | null> {
    const snap = await this.db.collection('payments').doc(paymentId).get();
    return snap.exists ? ({ id: snap.id, ...(snap.data() as Omit<PaymentRecord, 'id'>) }) : null;
  }

  async getPaymentByExternalRef(externalRef: string): Promise<PaymentRecord | null> {
    const snap = await this.db.collection('payments').where('externalReference', '==', externalRef).limit(1).get();
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) };
  }

  async listPaymentsForContract(contractId: string): Promise<PaymentRecord[]> {
    const snap = await this.db.collection('payments').where('contractId', '==', contractId).get();
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }));
  }

  async updatePayment(paymentId: string, patch: Record<string, unknown>): Promise<void> {
    await this.db
      .collection('payments')
      .doc(paymentId)
      .set({ ...patch, updatedAt: new Date() }, { merge: true });
  }

  async setWebhookEvent(eventDocId: string, data: Record<string, unknown>): Promise<void> {
    await this.db.collection('webhookEvents').doc(eventDocId).set(data, { merge: true });
  }

  async getRefundIntent(refundIntentId: string): Promise<RefundIntentRecord | null> {
    const snap = await this.db.collection('refundIntents').doc(refundIntentId).get();
    return snap.exists ? ({ id: snap.id, ...(snap.data() as Omit<RefundIntentRecord, 'id'>) }) : null;
  }

  async listRefundIntentsForContract(contractId: string): Promise<RefundIntentRecord[]> {
    const snap = await this.db.collection('refundIntents').where('contractId', '==', contractId).get();
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RefundIntentRecord, 'id'>) }));
  }

  async updateRefundIntent(refundIntentId: string, patch: Record<string, unknown>): Promise<void> {
    await this.db.collection('refundIntents').doc(refundIntentId).set(patch, { merge: true });
  }
}
