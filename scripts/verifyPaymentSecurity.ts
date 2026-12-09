/**
 * FESTIVA — Suite de Pruebas de Seguridad y Conciliación de Pagos (PRUEBA 1..17)
 * Ejecuta pruebas reales HTTP contra Express (`mountPaymentRoutes`) + repositorio transaccional
 * serializable + pasarela Mercado Pago programable (incluyendo concurrencia `Promise.all`).
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { mountPaymentRoutes } from '../server.ts';
import {
  signMercadoPagoWebhookTest,
  type MercadoPagoGateway,
  type MercadoPagoPaymentLookupResult,
  type MercadoPagoPreferenceCreateResult,
  type MercadoPagoRefundResult,
  type PaymentRepository,
  type PaymentTxContext,
  type WebhookEventRecord,
} from '../server/paymentEngine.ts';
import { FESTIVA_COMMISSION_RATE, round2 } from '../src/lib/contractEngine.ts';
import type { ContractRecord, PaymentRecord, PaymentType, RefundIntentRecord } from '../src/types/festiva.ts';

interface MutableState {
  contracts: Map<string, ContractRecord & { authorizedPartialAmount?: number }>;
  payments: Map<string, PaymentRecord>;
  webhookEvents: Map<string, WebhookEventRecord>;
  transactions: Map<string, Record<string, unknown>>;
  refundIntents: Map<string, RefundIntentRecord>;
  notifications: Array<Record<string, unknown>>;
  contractEvents: Array<Record<string, unknown>>;
  auditLogs: Array<Record<string, unknown>>;
  expenses: Map<string, { paidAmount: number; totalAmount: number; status: string }>;
}

class MemoryPaymentRepository implements PaymentRepository {
  state: MutableState;
  private lockQueue: Promise<void> = Promise.resolve();

  constructor(initial?: Partial<MutableState>) {
    this.state = {
      contracts: initial?.contracts || new Map(),
      payments: initial?.payments || new Map(),
      webhookEvents: initial?.webhookEvents || new Map(),
      transactions: initial?.transactions || new Map(),
      refundIntents: initial?.refundIntents || new Map(),
      notifications: initial?.notifications || [],
      contractEvents: initial?.contractEvents || [],
      auditLogs: initial?.auditLogs || [],
      expenses: initial?.expenses || new Map(),
    };
  }

  private clone<T>(val: T): T {
    return JSON.parse(JSON.stringify(val)) as T;
  }

  async runTransaction<T>(fn: (tx: PaymentTxContext) => Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = this.lockQueue;
    this.lockQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;

    // Staged snapshot rollback on error (mirrors Firestore ACID transaction semantics)
    const stagedContracts = new Map(this.clone(Array.from(this.state.contracts.entries())));
    const stagedPayments = new Map(this.clone(Array.from(this.state.payments.entries())));
    const stagedWebhooks = new Map(this.clone(Array.from(this.state.webhookEvents.entries())));
    const stagedTransactions = new Map(this.clone(Array.from(this.state.transactions.entries())));
    const stagedRefundIntents = new Map(this.clone(Array.from(this.state.refundIntents.entries())));
    const stagedExpenses = new Map(this.clone(Array.from(this.state.expenses.entries())));
    const stagedNotifs: Array<Record<string, unknown>> = [];
    const stagedEvents: Array<Record<string, unknown>> = [];
    const stagedAudits: Array<Record<string, unknown>> = [];

    const ctx: PaymentTxContext = {
      getContract: async (contractId: string) => {
        const c = stagedContracts.get(contractId);
        return c ? this.clone(c) : null;
      },
      updateContract: async (contractId: string, patch: Record<string, unknown>) => {
        const cur = stagedContracts.get(contractId);
        if (!cur) throw new Error(`Contract ${contractId} missing`);
        stagedContracts.set(contractId, { ...cur, ...patch });
      },
      getPayment: async (paymentId: string) => {
        const p = stagedPayments.get(paymentId);
        return p ? this.clone(p) : null;
      },
      getPaymentByExternalRef: async (externalRef: string) => {
        for (const p of stagedPayments.values()) {
          if (p.externalReference === externalRef) return this.clone(p);
        }
        return null;
      },
      listPaymentsForContract: async (contractId: string) => {
        return Array.from(stagedPayments.values())
          .filter((p) => p.contractId === contractId)
          .map((p) => this.clone(p));
      },
      findActivePendingPayment: async (contractId: string, paymentType: PaymentType) => {
        for (const p of stagedPayments.values()) {
          if (p.contractId === contractId && p.paymentType === paymentType && p.paymentStatus === 'pending') {
            return this.clone(p);
          }
        }
        return null;
      },
      setPayment: async (paymentId: string, data: PaymentRecord) => {
        stagedPayments.set(paymentId, this.clone(data));
      },
      updatePayment: async (paymentId: string, patch: Record<string, unknown>) => {
        const cur = stagedPayments.get(paymentId);
        if (cur) {
          stagedPayments.set(paymentId, { ...cur, ...patch });
        }
      },
      getWebhookEvent: async (eventDocId: string) => {
        const w = stagedWebhooks.get(eventDocId);
        return w ? this.clone(w) : null;
      },
      setWebhookEvent: async (eventDocId: string, data: Record<string, unknown>) => {
        const cur = stagedWebhooks.get(eventDocId) || { paymentId: String(data.paymentId || '') };
        stagedWebhooks.set(eventDocId, { ...cur, ...this.clone(data) } as WebhookEventRecord);
      },
      getRefundIntent: async (refundIntentId: string) => {
        const ri = stagedRefundIntents.get(refundIntentId);
        return ri ? this.clone(ri) : null;
      },
      setRefundIntent: async (refundIntentId: string, data: RefundIntentRecord) => {
        stagedRefundIntents.set(refundIntentId, this.clone(data));
      },
      updateRefundIntent: async (refundIntentId: string, patch: Record<string, unknown>) => {
        const cur = stagedRefundIntents.get(refundIntentId);
        if (cur) {
          stagedRefundIntents.set(refundIntentId, { ...cur, ...patch });
        }
      },
      listRefundIntentsForContract: async (contractId: string) => {
        return Array.from(stagedRefundIntents.values())
          .filter((ri) => ri.contractId === contractId)
          .map((ri) => this.clone(ri));
      },
      listAdminUids: async () => ['super_admin_1'],
      addNotification: async (data: Record<string, unknown>) => {
        stagedNotifs.push(this.clone(data));
      },
      addContractEvent: async (data: Record<string, unknown>) => {
        stagedEvents.push(this.clone(data));
      },
      addAuditLog: async (data: Record<string, unknown>) => {
        stagedAudits.push(this.clone(data));
      },
      upsertVerifiedTransaction: async (txId: string, data: Record<string, unknown>) => {
        stagedTransactions.set(txId, { id: txId, ...this.clone(data) });
      },
      syncContractExpensePaid: async (eventId: string, quoteId: string, paidAmount: number, totalAmount: number) => {
        const key = `${eventId}/exp_qt_${quoteId}`;
        const cur = stagedExpenses.get(key);
        if (cur) {
          const safePaid = round2(Math.min(totalAmount, paidAmount));
          stagedExpenses.set(key, {
            paidAmount: safePaid,
            totalAmount,
            status: safePaid >= totalAmount && totalAmount > 0 ? 'paid' : safePaid > 0 ? 'deposit_paid' : 'pending',
          });
        }
      },
    };

    try {
      const result = await fn(ctx);
      this.state.contracts = stagedContracts;
      this.state.payments = stagedPayments;
      this.state.webhookEvents = stagedWebhooks;
      this.state.transactions = stagedTransactions;
      this.state.expenses = stagedExpenses;
      this.state.notifications.push(...stagedNotifs);
      this.state.contractEvents.push(...stagedEvents);
      this.state.auditLogs.push(...stagedAudits);
      return result;
    } finally {
      release();
    }
  }

  async getContractByFolioOrId(ref: string): Promise<ContractRecord | null> {
    const direct = this.state.contracts.get(ref);
    if (direct) return this.clone(direct);
    for (const c of this.state.contracts.values()) {
      if (c.folio === ref) return this.clone(c);
    }
    return null;
  }

  async getPayment(paymentId: string): Promise<PaymentRecord | null> {
    const p = this.state.payments.get(paymentId);
    return p ? this.clone(p) : null;
  }

  async getPaymentByExternalRef(externalRef: string): Promise<PaymentRecord | null> {
    for (const p of this.state.payments.values()) {
      if (p.externalReference === externalRef) return this.clone(p);
    }
    return null;
  }

  async listPaymentsForContract(contractId: string): Promise<PaymentRecord[]> {
    return Array.from(this.state.payments.values())
      .filter((p) => p.contractId === contractId)
      .map((p) => this.clone(p));
  }

  async updatePayment(paymentId: string, patch: Record<string, unknown>): Promise<void> {
    const cur = this.state.payments.get(paymentId);
    if (cur) {
      this.state.payments.set(paymentId, { ...cur, ...patch });
    }
  }

  async setWebhookEvent(eventDocId: string, data: Record<string, unknown>): Promise<void> {
    const cur = this.state.webhookEvents.get(eventDocId) || { paymentId: String(data.paymentId || '') };
    this.state.webhookEvents.set(eventDocId, { ...cur, ...data } as WebhookEventRecord);
  }
}

class MockMercadoPagoGateway implements MercadoPagoGateway {
  preferenceCalls: Array<{ idempotencyKey: string; payload: Record<string, unknown> }> = [];
  paymentLookupCalls: string[] = [];
  refundCalls: Array<{ paymentId: string; amount: number; idempotencyKey: string }> = [];
  private paymentsById = new Map<string, MercadoPagoPaymentLookupResult>();
  failNextGetPaymentError: Error | null = null;
  private prefSeq = 0;
  private refundSeq = 0;

  seedPayment(mpPayment: MercadoPagoPaymentLookupResult) {
    this.paymentsById.set(String(mpPayment.id), mpPayment);
  }

  async createPreference(params: {
    idempotencyKey: string;
    payload: Record<string, unknown>;
  }): Promise<MercadoPagoPreferenceCreateResult> {
    this.preferenceCalls.push(params);
    this.prefSeq += 1;
    return {
      id: `pref_test_${this.prefSeq}`,
      init_point: `https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=pref_test_${this.prefSeq}`,
      sandbox_init_point: `https://sandbox.mercadopago.com.mx/checkout/v1/redirect?pref_id=pref_test_${this.prefSeq}`,
    };
  }

  async getPayment(paymentId: string): Promise<MercadoPagoPaymentLookupResult> {
    this.paymentLookupCalls.push(paymentId);
    if (this.failNextGetPaymentError) {
      const err = this.failNextGetPaymentError;
      this.failNextGetPaymentError = null;
      throw err;
    }
    const found = this.paymentsById.get(paymentId);
    if (!found) {
      throw new Error(`Pago ${paymentId} no encontrado en Mercado Pago`);
    }
    return found;
  }

  async createRefund(params: {
    paymentId: string;
    amount: number;
    idempotencyKey: string;
  }): Promise<MercadoPagoRefundResult> {
    this.refundCalls.push(params);
    this.refundSeq += 1;
    return {
      id: `refund_test_${this.refundSeq}`,
      status: 'approved',
      amount: params.amount,
    };
  }
}

function makeContract(overrides: Partial<ContractRecord & { authorizedPartialAmount?: number }> = {}): ContractRecord & {
  authorizedPartialAmount?: number;
} {
  return {
    id: 'ct_boda_1',
    folio: 'FST-2026-ABC123',
    quoteId: 'quote_1',
    eventId: 'ev_1',
    clientId: 'client_1',
    clientName: 'Sofía Martínez',
    clientEmail: 'sofia@festiva.mx',
    providerId: 'prov_1',
    providerOwnerId: 'prov_owner_1',
    providerBusinessName: 'Hacienda Los Nogales',
    serviceCategory: 'salones-jardines',
    serviceDescription: 'Renta de jardín y banquete 120 personas',
    eventName: 'Boda Sofía y Diego',
    eventDate: '2027-09-18',
    eventLocation: 'Acámbaro, Guanajuato',
    totalAmount: 10000,
    depositAmount: 3000,
    balanceAmount: 7000,
    currency: 'MXN',
    commissionRate: FESTIVA_COMMISSION_RATE,
    commissionAmount: 1000,
    cancellationPolicySummary: 'Política oficial FESTIVA del 10%',
    termsAndObligations: 'Obligaciones generales',
    legalNotice: 'Aviso legal México',
    currentVersion: 1,
    currentVersionId: 'ver_1',
    currentSha256: 'a'.repeat(64),
    integritySeal: 'b'.repeat(64),
    status: 'formalized',
    clientAcceptedVersion: 1,
    providerAcceptedVersion: 1,
    paidAmount: 0,
    pendingBalance: 10000,
    generatedAtIso: '2026-12-06T10:00:00.000Z',
    ...overrides,
  };
}

function makeHarness() {
  const repo = new MemoryPaymentRepository();
  const gateway = new MockMercadoPagoGateway();
  let webhookSecret: string | undefined = 'whsec_test_super_secret_key_001';
  let collectorId: string | undefined = '99887766';
  let prodFlag = false;
  let gatewayConfigured = true;

  const users: Record<string, DecodedIdToken> = {
    client_1: {
      uid: 'client_1',
      email: 'sofia@festiva.mx',
      email_verified: true,
    } as unknown as DecodedIdToken,
    client_unverified: {
      uid: 'client_unverified',
      email: 'unverified@festiva.mx',
      email_verified: false,
    } as unknown as DecodedIdToken,
    other_user: {
      uid: 'other_user',
      email: 'atacante@festiva.mx',
      email_verified: true,
    } as unknown as DecodedIdToken,
    prov_owner_1: {
      uid: 'prov_owner_1',
      email: 'proveedor@festiva.mx',
      email_verified: true,
    } as unknown as DecodedIdToken,
    super_admin_1: {
      uid: 'super_admin_1',
      email: 'admin@festiva.mx',
      email_verified: true,
      super_admin: true,
    } as unknown as DecodedIdToken,
  };

  const app = express();
  app.use(express.json());

  const requireAuthMw = (req: Request & { user?: DecodedIdToken }, res: Response, next: NextFunction) => {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token requerido.' });
      return;
    }
    const token = auth.slice('Bearer '.length).trim();
    const user = users[token];
    if (!user) {
      res.status(401).json({ error: 'Token inválido.' });
      return;
    }
    req.user = user;
    next();
  };

  const requireAdminMw = (req: Request & { user?: DecodedIdToken }, res: Response, next: NextFunction) => {
    if (!req.user || req.user.email_verified !== true || req.user.super_admin !== true) {
      res.status(403).json({ error: 'Acceso denegado. Privilegios de super_admin requeridos.' });
      return;
    }
    next();
  };

  mountPaymentRoutes(app, {
    getRepo: () => repo,
    getGateway: () => gateway,
    getWebhookSecret: () => webhookSecret,
    getCollectorId: () => collectorId,
    getAppBaseUrl: () => 'https://festiva.app',
    isProduction: () => prodFlag,
    isGatewayConfigured: () => gatewayConfigured,
    isStripeConfigured: () => false,
    requireAuthMiddleware: requireAuthMw,
    requireAdminMiddleware: requireAdminMw,
  });

  async function withServer<T>(fn: (baseUrl: string) => Promise<T>): Promise<T> {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    try {
      return await fn(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  function signWebhook(mpPaymentId: string, requestId = 'req-test-1', ts = String(Math.floor(Date.now() / 1000))) {
    const sig = signMercadoPagoWebhookTest({
      paymentId: mpPaymentId,
      requestId,
      ts,
      webhookSecret: webhookSecret || '',
    });
    return { 'x-signature': sig, 'x-request-id': requestId };
  }

  return {
    repo,
    gateway,
    withServer,
    signWebhook,
    setWebhookSecret: (s: string | undefined) => {
      webhookSecret = s;
    },
    setCollectorId: (id: string | undefined) => {
      collectorId = id;
    },
    setProd: (v: boolean) => {
      prodFlag = v;
    },
    setGatewayConfigured: (v: boolean) => {
      gatewayConfigured = v;
    },
  };
}

describe('FESTIVA Auditoría y Seguridad de Pagos (PRUEBA 1..17)', () => {
  let h: ReturnType<typeof makeHarness>;

  beforeEach(() => {
    h = makeHarness();
    h.repo.state.contracts.set('ct_boda_1', makeContract());
    h.repo.state.expenses.set('ev_1/exp_qt_quote_1', {
      paidAmount: 0,
      totalAmount: 10000,
      status: 'pending',
    });
  });

  it('PRUEBA 1: Ignora monto, título y referencias manipuladas desde el frontend y usa cálculo autoritativo del contrato', async () => {
    await h.withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer client_1',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contractId: 'ct_boda_1',
          paymentType: 'deposit',
          // Campos maliciosos ignorados:
          amount: 1,
          title: 'Cobro manipulado $1 MXN',
          clientId: 'other_user',
          external_reference: 'fake_ref',
          commissionRate: 0,
        }),
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as Record<string, unknown>;
      assert.equal(body.expectedAmount, 3000);
      assert.equal(body.currency, 'MXN');
      assert.equal(h.gateway.preferenceCalls.length, 1);
      const sentPayload = h.gateway.preferenceCalls[0].payload;
      const items = sentPayload.items as Array<Record<string, unknown>>;
      assert.equal(items[0].unit_price, 3000);
      assert.match(String(items[0].title), /FST-2026-ABC123/);
      assert.doesNotMatch(String(items[0].title), /manipulado/i);
      assert.equal(sentPayload.external_reference, body.paymentId);
    });
  });

  it('PRUEBA 2: Rechaza eventId o quoteId enviados como contractId y valida identificadores seguros', async () => {
    await h.withServer(async (baseUrl) => {
      const eventIdAttempt = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ev_1', paymentType: 'deposit' }),
      });
      assert.equal(eventIdAttempt.status, 404);

      const quoteIdAttempt = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'quote_1', paymentType: 'deposit' }),
      });
      assert.equal(quoteIdAttempt.status, 404);

      const badCharsAttempt = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: '../contracts/evil', paymentType: 'deposit' }),
      });
      assert.equal(badCharsAttempt.status, 400);
    });
  });

  it('PRUEBA 3: Bloquea pago de contratos de terceros y correos no verificados (403)', async () => {
    await h.withServer(async (baseUrl) => {
      const thirdPartyPref = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer other_user', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'deposit' }),
      });
      assert.equal(thirdPartyPref.status, 403);

      const thirdPartyPrep = await fetch(`${baseUrl}/api/payments/prepare-intent`, {
        method: 'POST',
        headers: { Authorization: 'Bearer other_user', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'deposit' }),
      });
      assert.equal(thirdPartyPrep.status, 403);

      h.repo.state.contracts.set('ct_unver', makeContract({ id: 'ct_unver', clientId: 'client_unverified' }));
      const unverifiedRes = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_unverified', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_unver', paymentType: 'deposit' }),
      });
      assert.equal(unverifiedRes.status, 403);
      assert.equal(h.gateway.preferenceCalls.length, 0);
    });
  });

  it('PRUEBA 4: Rechaza pagos sobre contratos inexistentes, cancelados, en disputa, completados o no formalizados', async () => {
    h.repo.state.contracts.set('ct_cancelled', makeContract({ id: 'ct_cancelled', status: 'cancelled' }));
    h.repo.state.contracts.set('ct_disputed', makeContract({ id: 'ct_disputed', status: 'disputed' }));
    h.repo.state.contracts.set('ct_completed', makeContract({ id: 'ct_completed', status: 'completed' }));
    h.repo.state.contracts.set('ct_pending', makeContract({ id: 'ct_pending', status: 'pending_provider' }));

    await h.withServer(async (baseUrl) => {
      const checks: Array<[string, number]> = [
        ['ct_missing', 404],
        ['ct_cancelled', 409],
        ['ct_disputed', 409],
        ['ct_completed', 409],
        ['ct_pending', 409],
      ];
      for (const [contractId, expectedStatus] of checks) {
        const res = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
          method: 'POST',
          headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ contractId, paymentType: 'deposit' }),
        });
        assert.equal(res.status, expectedStatus, `Contract ${contractId} expected HTTP ${expectedStatus}`);
      }
      assert.equal(h.gateway.preferenceCalls.length, 0);
    });
  });

  it('PRUEBA 5: Rechaza anticipo ya cubierto o contrato totalmente pagado (y bloquea partial sin importe servidor)', async () => {
    h.repo.state.contracts.set(
      'ct_dep_paid',
      makeContract({ id: 'ct_dep_paid', paidAmount: 3000, pendingBalance: 7000, paymentStatus: 'partial' })
    );
    h.repo.state.contracts.set(
      'ct_full_paid',
      makeContract({ id: 'ct_full_paid', paidAmount: 10000, pendingBalance: 0, paymentStatus: 'paid' })
    );

    await h.withServer(async (baseUrl) => {
      const depAgain = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_dep_paid', paymentType: 'deposit' }),
      });
      assert.equal(depAgain.status, 409);

      const partialWithoutServerDef = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_dep_paid', paymentType: 'partial' }),
      });
      assert.equal(partialWithoutServerDef.status, 400);

      const fullAgain = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_full_paid', paymentType: 'final' }),
      });
      assert.equal(fullAgain.status, 409);
    });
  });

  it('PRUEBA 6: Conciliación completa de anticipo (deposit) y liquidación final (final) actualizando saldo, gasto y notificaciones', async () => {
    await h.withServer(async (baseUrl) => {
      // 1) Anticipo 3,000 MXN
      const prefDep = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'deposit' }),
      });
      const depBody = (await prefDep.json()) as { paymentId: string; preferenceId: string; expectedAmount: number };
      assert.equal(depBody.expectedAmount, 3000);

      h.gateway.seedPayment({
        id: '90001',
        status: 'approved',
        transaction_amount: 3000,
        currency_id: 'MXN',
        external_reference: depBody.paymentId,
        collector_id: '99887766',
        metadata: { payment_id: depBody.paymentId, contract_id: 'ct_boda_1', preference_id: depBody.preferenceId },
      });

      const wh1 = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook?data.id=90001`, {
        method: 'POST',
        headers: { ...h.signWebhook('90001', 'req-1'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90001' } }),
      });
      assert.equal(wh1.status, 200);
      const afterDep = h.repo.state.contracts.get('ct_boda_1')!;
      assert.equal(afterDep.paidAmount, 3000);
      assert.equal(afterDep.pendingBalance, 7000);
      assert.equal(afterDep.paymentStatus, 'partial');
      assert.equal(afterDep.status, 'formalized'); // estado comercial intacto

      // 2) Liquidación final 7,000 MXN
      const prefFinal = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'final' }),
      });
      const finalBody = (await prefFinal.json()) as { paymentId: string; preferenceId: string; expectedAmount: number };
      assert.equal(finalBody.expectedAmount, 7000);

      h.gateway.seedPayment({
        id: '90002',
        status: 'approved',
        transaction_amount: 7000,
        currency_id: 'MXN',
        external_reference: finalBody.paymentId,
        collector_id: '99887766',
        metadata: { payment_id: finalBody.paymentId, contract_id: 'ct_boda_1', preference_id: finalBody.preferenceId },
      });

      const wh2 = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook?data.id=90002`, {
        method: 'POST',
        headers: { ...h.signWebhook('90002', 'req-2'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90002' } }),
      });
      assert.equal(wh2.status, 200);

      const afterFinal = h.repo.state.contracts.get('ct_boda_1')!;
      assert.equal(afterFinal.paidAmount, 10000);
      assert.equal(afterFinal.pendingBalance, 0);
      assert.equal(afterFinal.paymentStatus, 'paid');
      assert.equal(h.repo.state.expenses.get('ev_1/exp_qt_quote_1')?.status, 'paid');
      assert.equal(h.repo.state.transactions.size, 2);
      assert.equal(h.repo.state.notifications.length, 4); // cliente + proveedor x2 pagos
    });
  });

  it('PRUEBA 7: Una redirección exitosa (?mp_return=success) sin webhook NO aprueba ni acredita el pago (consulta real /status)', async () => {
    await h.withServer(async (baseUrl) => {
      const prefRes = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'deposit' }),
      });
      const { paymentId } = (await prefRes.json()) as { paymentId: string };

      const statusClient = await fetch(`${baseUrl}/api/payments/mercado-pago/status/${paymentId}`, {
        headers: { Authorization: 'Bearer client_1' },
      });
      assert.equal(statusClient.status, 200);
      const st = (await statusClient.json()) as Record<string, unknown>;
      assert.equal(st.paymentStatus, 'pending');
      assert.equal(st.appliedToContract, false);
      assert.equal(st.contractPaidAmount, 0);

      const statusOutsider = await fetch(`${baseUrl}/api/payments/mercado-pago/status/${paymentId}`, {
        headers: { Authorization: 'Bearer other_user' },
      });
      assert.equal(statusOutsider.status, 403);
    });
  });

  it('PRUEBA 8: Webhook aprobado con monto o moneda adulterados (o collector ajeno) se marca under_review sin acreditar saldo', async () => {
    await h.withServer(async (baseUrl) => {
      const prefRes = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'deposit' }),
      });
      const { paymentId, preferenceId } = (await prefRes.json()) as { paymentId: string; preferenceId: string };

      // Atacante pagó 10 USD en vez de 3,000 MXN
      h.gateway.seedPayment({
        id: '90008',
        status: 'approved',
        transaction_amount: 10,
        currency_id: 'USD',
        external_reference: paymentId,
        collector_id: '11111111', // distinto al esperado
        metadata: { payment_id: paymentId, contract_id: 'ct_boda_1', preference_id: preferenceId },
      });

      const wh = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook?data.id=90008`, {
        method: 'POST',
        headers: { ...h.signWebhook('90008', 'req-tamper'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90008' } }),
      });
      assert.equal(wh.status, 200);
      const body = (await wh.json()) as Record<string, unknown>;
      assert.equal(body.reconciled, false);
      assert.equal(body.status, 'under_review');

      const paymentRecord = h.repo.state.payments.get(paymentId)!;
      assert.equal(paymentRecord.paymentStatus, 'under_review');
      assert.equal(paymentRecord.appliedToContract, false);
      assert.equal(h.repo.state.contracts.get('ct_boda_1')!.paidAmount, 0);
      assert.equal(h.repo.state.webhookEvents.get('mp_90008')?.discrepancy, true);
    });
  });

  it('PRUEBA 9: Webhook sin firma válida o sin MERCADOPAGO_WEBHOOK_SECRET falla cerrado (401 / 500)', async () => {
    await h.withServer(async (baseUrl) => {
      // Sin encabezados
      const noSig = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90009' } }),
      });
      assert.equal(noSig.status, 401);

      // Firma HMAC alterada
      const badSig = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook`, {
        method: 'POST',
        headers: {
          'x-signature': `ts=1733500000,v1=${'0'.repeat(64)}`,
          'x-request-id': 'req-bad',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ type: 'payment', data: { id: '90009' } }),
      });
      assert.equal(badSig.status, 401);

      // Sin secreto configurado en desarrollo (401) y producción (500)
      h.setWebhookSecret(undefined);
      const missingSecretDev = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90009' } }),
      });
      assert.equal(missingSecretDev.status, 401);

      h.setProd(true);
      const missingSecretProd = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(missingSecretProd.status, 500);
      assert.equal(h.gateway.paymentLookupCalls.length, 0);
    });
  });

  it('PRUEBA 10: Webhook duplicado secuencial es idempotente y nunca acredita dos veces el pago', async () => {
    await h.withServer(async (baseUrl) => {
      const prefRes = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'deposit' }),
      });
      const prefJson = await prefRes.json();
      console.log('PREF STATUS:', prefRes.status, prefJson);
      const { paymentId } = prefJson as { paymentId: string };

      h.gateway.seedPayment({
        id: '90010',
        status: 'approved',
        transaction_amount: 3000,
        currency_id: 'MXN',
        external_reference: paymentId,
        collector_id: '99887766',
        metadata: { payment_id: paymentId, contract_id: 'ct_boda_1' },
      });

      const first = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook?data.id=90010`, {
        method: 'POST',
        headers: { ...h.signWebhook('90010', 'req-10a'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90010' } }),
      });
      const second = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook?data.id=90010`, {
        method: 'POST',
        headers: { ...h.signWebhook('90010', 'req-10b'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90010' } }),
      });

      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      const firstBody = (await first.json()) as Record<string, unknown>;
      const secondBody = (await second.json()) as Record<string, unknown>;
      assert.equal(firstBody.reconciled, true);
      assert.equal(secondBody.idempotent, true);
      assert.equal(h.repo.state.contracts.get('ct_boda_1')!.paidAmount, 3000);
      assert.equal(h.repo.state.transactions.size, 1);
    });
  });

  it('PRUEBA 11: 5 webhooks concurrentes (Promise.all) acreditan el importe exactamente UNA vez', async () => {
    await h.withServer(async (baseUrl) => {
      const prefRes = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'deposit' }),
      });
      const { paymentId } = (await prefRes.json()) as { paymentId: string };

      h.gateway.seedPayment({
        id: '90011',
        status: 'approved',
        transaction_amount: 3000,
        currency_id: 'MXN',
        external_reference: paymentId,
        collector_id: '99887766',
        metadata: { payment_id: paymentId, contract_id: 'ct_boda_1' },
      });

      const responses = await Promise.all(
        [1, 2, 3, 4, 5].map((i) =>
          fetch(`${baseUrl}/api/payments/mercado-pago/webhook?data.id=90011`, {
            method: 'POST',
            headers: { ...h.signWebhook('90011', `req-race-${i}`), 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'payment', data: { id: '90011' } }),
          }).then((r) => r.json() as Promise<Record<string, unknown>>)
        )
      );

      const reconciledCount = responses.filter((r) => r.reconciled === true).length;
      const idempotentCount = responses.filter((r) => r.idempotent === true).length;
      assert.equal(reconciledCount, 1);
      assert.equal(idempotentCount, 4);
      assert.equal(h.repo.state.contracts.get('ct_boda_1')!.paidAmount, 3000);
      assert.equal(h.repo.state.contracts.get('ct_boda_1')!.pendingBalance, 7000);
    });
  });

  it('PRUEBA 12: Error transitorio 502 de Mercado Pago deja processed=false y permite reintento exitoso', async () => {
    await h.withServer(async (baseUrl) => {
      const prefRes = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'deposit' }),
      });
      const { paymentId } = (await prefRes.json()) as { paymentId: string };

      h.gateway.seedPayment({
        id: '90012',
        status: 'approved',
        transaction_amount: 3000,
        currency_id: 'MXN',
        external_reference: paymentId,
        collector_id: '99887766',
        metadata: { payment_id: paymentId, contract_id: 'ct_boda_1' },
      });
      h.gateway.failNextGetPaymentError = new Error('Timeout temporal MP');

      const failedAttempt = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook?data.id=90012`, {
        method: 'POST',
        headers: { ...h.signWebhook('90012', 'req-12a'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90012' } }),
      });
      assert.equal(failedAttempt.status, 502);
      assert.equal(h.repo.state.webhookEvents.get('mp_90012')?.processed, false);
      assert.match(String(h.repo.state.webhookEvents.get('mp_90012')?.lastError), /Timeout temporal MP/);

      const retryAttempt = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook?data.id=90012`, {
        method: 'POST',
        headers: { ...h.signWebhook('90012', 'req-12b'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90012' } }),
      });
      assert.equal(retryAttempt.status, 200);
      assert.equal(h.repo.state.contracts.get('ct_boda_1')!.paidAmount, 3000);
      assert.equal(h.repo.state.webhookEvents.get('mp_90012')?.processed, true);
    });
  });

  it('PRUEBA 13: Reembolso autorizado por super_admin registra auditoría y bloquea ejecución duplicada', async () => {
    h.repo.state.contracts.set(
      'ct_cancel_refund',
      makeContract({
        id: 'ct_cancel_refund',
        status: 'cancelled',
        paidAmount: 3000,
        pendingBalance: 7000,
        splitClientRefund: 2400,
        splitProviderPayout: 540,
        splitPlatformFee: 60,
      })
    );
    h.gateway.seedPayment({
      id: '90013',
      status: 'approved',
      transaction_amount: 3000,
      currency_id: 'MXN',
      external_reference: 'pay_ref_13',
    });
    h.repo.state.payments.set('pay_ref_13', {
      id: 'pay_ref_13',
      paymentId: 'pay_ref_13',
      contractId: 'ct_cancel_refund',
      contractFolio: 'FST-2026-ABC123',
      quoteId: 'quote_1',
      eventId: 'ev_1',
      clientId: 'client_1',
      providerId: 'prov_1',
      providerOwnerId: 'prov_owner_1',
      paymentType: 'deposit',
      expectedAmount: 3000,
      commissionRate: 0.1,
      commissionAmount: 300,
      providerNetAmount: 2700,
      currency: 'MXN',
      paymentStatus: 'approved',
      appliedToContract: true,
      externalReference: 'pay_ref_13',
      idempotencyKey: 'idem_13',
    });

    await h.withServer(async (baseUrl) => {
      const refund1 = await fetch(`${baseUrl}/api/admin/payments/refund`, {
        method: 'POST',
        headers: { Authorization: 'Bearer super_admin_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contractId: 'ct_cancel_refund',
          paymentId: '90013',
          amount: 2400,
          reason: 'Reembolso autorizado conforme a política 80%',
        }),
      });
      assert.equal(refund1.status, 200);
      const rBody = (await refund1.json()) as Record<string, unknown>;
      assert.equal(rBody.success, true);
      assert.equal(h.repo.state.contracts.get('ct_cancel_refund')?.refundExecuted, true);
      assert.equal(h.repo.state.auditLogs.length, 1);

      const refund2 = await fetch(`${baseUrl}/api/admin/payments/refund`, {
        method: 'POST',
        headers: { Authorization: 'Bearer super_admin_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contractId: 'ct_cancel_refund',
          paymentId: '90013',
          amount: 2400,
        }),
      });
      assert.equal(refund2.status, 400);
      assert.equal(h.gateway.refundCalls.length, 1);
    });
  });

  it('PRUEBA 14: Rechaza reembolso de otro contrato o monto superior al splitClientRefund y libera bloqueo', async () => {
    h.repo.state.contracts.set(
      'ct_cancel_14',
      makeContract({
        id: 'ct_cancel_14',
        status: 'cancelled',
        paidAmount: 3000,
        splitClientRefund: 1500,
      })
    );
    h.gateway.seedPayment({
      id: '90014',
      status: 'approved',
      transaction_amount: 3000,
      currency_id: 'MXN',
      external_reference: 'pay_correct_14',
    });
    h.repo.state.payments.set('pay_correct_14', {
      id: 'pay_correct_14',
      paymentId: 'pay_correct_14',
      contractId: 'ct_cancel_14',
      contractFolio: 'FST-2026-ABC123',
      quoteId: 'quote_1',
      eventId: 'ev_1',
      clientId: 'client_1',
      providerId: 'prov_1',
      providerOwnerId: 'prov_owner_1',
      paymentType: 'deposit',
      expectedAmount: 3000,
      commissionRate: 0.1,
      commissionAmount: 300,
      providerNetAmount: 2700,
      currency: 'MXN',
      paymentStatus: 'approved',
      appliedToContract: true,
      externalReference: 'pay_correct_14',
      idempotencyKey: 'idem_14a',
    });

    h.gateway.seedPayment({
      id: '90014b',
      status: 'approved',
      transaction_amount: 3000,
      currency_id: 'MXN',
      external_reference: 'pay_other_contract',
    });
    h.repo.state.payments.set('pay_other_contract', {
      id: 'pay_other_contract',
      paymentId: 'pay_other_contract',
      contractId: 'ct_boda_1', // contrato distinto!
      contractFolio: 'FST-2026-OTRO',
      quoteId: 'q_other',
      eventId: 'ev_1',
      clientId: 'client_1',
      providerId: 'prov_1',
      providerOwnerId: 'prov_owner_1',
      paymentType: 'deposit',
      expectedAmount: 3000,
      commissionRate: 0.1,
      commissionAmount: 300,
      providerNetAmount: 2700,
      currency: 'MXN',
      paymentStatus: 'approved',
      appliedToContract: true,
      externalReference: 'pay_other_contract',
      idempotencyKey: 'idem_14b',
    });

    await h.withServer(async (baseUrl) => {
      const overLimit = await fetch(`${baseUrl}/api/admin/payments/refund`, {
        method: 'POST',
        headers: { Authorization: 'Bearer super_admin_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_cancel_14', paymentId: '90014', amount: 2500 }),
      });
      assert.equal(overLimit.status, 400);

      const mismatch = await fetch(`${baseUrl}/api/admin/payments/refund`, {
        method: 'POST',
        headers: { Authorization: 'Bearer super_admin_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_cancel_14', paymentId: '90014b', amount: 1000 }),
      });
      assert.equal(mismatch.status, 403);
      assert.ok(!h.repo.state.contracts.get('ct_cancel_14')?.refundExecutionPending);
      assert.equal(h.gateway.refundCalls.length, 0);
    });
  });

  it('PRUEBA 15: Cliente o proveedor sin privilegios super_admin no puede ejecutar reembolsos (403)', async () => {
    await h.withServer(async (baseUrl) => {
      for (const token of ['client_1', 'prov_owner_1']) {
        const res = await fetch(`${baseUrl}/api/admin/payments/refund`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ contractId: 'ct_boda_1', paymentId: '90015', amount: 500 }),
        });
        assert.equal(res.status, 403);
      }
    });
  });

  it('PRUEBA 16: Preserva exactamente el 10% de comisión FESTIVA sin duplicar comisiones entre anticipo, liquidación y reembolso', async () => {
    await h.withServer(async (baseUrl) => {
      const p1 = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'deposit' }),
      });
      const b1 = (await p1.json()) as { paymentId: string };
      h.gateway.seedPayment({
        id: '90016',
        status: 'approved',
        transaction_amount: 3000,
        currency_id: 'MXN',
        external_reference: b1.paymentId,
        collector_id: '99887766',
        metadata: { payment_id: b1.paymentId, contract_id: 'ct_boda_1' },
      });
      await fetch(`${baseUrl}/api/payments/mercado-pago/webhook`, {
        method: 'POST',
        headers: { ...h.signWebhook('90016', 'req-16a'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90016' } }),
      });

      const p2 = await fetch(`${baseUrl}/api/payments/mercado-pago/preference`, {
        method: 'POST',
        headers: { Authorization: 'Bearer client_1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: 'ct_boda_1', paymentType: 'final' }),
      });
      const b2 = (await p2.json()) as { paymentId: string };
      h.gateway.seedPayment({
        id: '90017',
        status: 'approved',
        transaction_amount: 7000,
        currency_id: 'MXN',
        external_reference: b2.paymentId,
        collector_id: '99887766',
        metadata: { payment_id: b2.paymentId, contract_id: 'ct_boda_1' },
      });
      await fetch(`${baseUrl}/api/payments/mercado-pago/webhook`, {
        method: 'POST',
        headers: { ...h.signWebhook('90017', 'req-16b'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '90017' } }),
      });

      const payDep = h.repo.state.payments.get(b1.paymentId)!;
      const payFin = h.repo.state.payments.get(b2.paymentId)!;
      assert.equal(payDep.commissionRate, 0.1);
      assert.equal(payDep.commissionAmount, 300);
      assert.equal(payFin.commissionAmount, 700);
      assert.equal(round2(payDep.commissionAmount + payFin.commissionAmount), 1000);
      assert.equal(h.repo.state.contracts.get('ct_boda_1')!.commissionAmount, 1000);
      assert.equal(h.repo.state.contracts.get('ct_boda_1')!.balanceAmount, 7000); // Contractual balance intacto
    });
  });

  it('PRUEBA 17: Regresión SPEI / efectivo manual y separación estricta en EventOrganizer.tsx y firestore.rules', async () => {
    const organizerSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/EventOrganizer.tsx'), 'utf8');
    const rulesSource = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

    // EventOrganizer ya no envía quoteId: selectedEvent.id ni amount ni title manipulable
    assert.doesNotMatch(organizerSource, /quoteId:\s*selectedEvent\.id/);
    assert.match(organizerSource, /contractId:\s*selectedPayableContract\.id/);
    assert.match(organizerSource, /paymentType:\s*effectiveGatewayType/);
    assert.match(organizerSource, /\/api\/payments\/mercado-pago\/status\//);

    // Registro manual SPEI y efectivo sigue presente sin estado 'verified'
    assert.match(organizerSource, /status:\s*txType === 'refund_request' \? 'pending' : 'recorded'/);
    assert.match(rulesSource, /incoming\(\)\.method != 'card_gateway_pending'/);
    assert.match(rulesSource, /allow create, update, delete: if false;/);

    // Config endpoint expone los 3 métodos esperados
    await h.withServer(async (baseUrl) => {
      const cfgRes = await fetch(`${baseUrl}/api/payments/config`, {
        headers: { Authorization: 'Bearer client_1' },
      });
      assert.equal(cfgRes.status, 200);
      const cfg = (await cfgRes.json()) as { availableMethods: Array<{ id: string }> };
      assert.deepEqual(
        cfg.availableMethods.map((m) => m.id),
        ['bank_transfer', 'cash', 'card_gateway_pending']
      );
    });
  });

  it('PRUEBA 18: Webhook /api/payments/mercado-pago/webhook rechaza payloads vacíos sin firma (401), filtra topics no payment y rechaza IDs contradictorios (400)', async () => {
    await h.withServer(async (baseUrl) => {
      // 1) Payload vacío sin firma debe fallar cerrado 401 (no devolver 200)
      const emptyUnsigned = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(emptyUnsigned.status, 401);

      // 2) Topic no 'payment' (ej. merchant_order) con firma HMAC válida se ignora sin consultar getPayment
      const nonPaymentRes = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook?data.id=mo_555`, {
        method: 'POST',
        headers: { ...h.signWebhook('mo_555', 'req-18-mo'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'merchant_order', data: { id: 'mo_555' } }),
      });
      assert.equal(nonPaymentRes.status, 200);
      const nonPaymentBody = (await nonPaymentRes.json()) as Record<string, unknown>;
      assert.equal(nonPaymentBody.ignored, true);
      assert.equal(nonPaymentBody.reason, 'unsupported_topic');
      assert.equal(h.gateway.paymentLookupCalls.length, 0);

      // 3) query data.id != body.data.id con firma válida debe rechazarse como contradictorio (400)
      const contradictionRes = await fetch(`${baseUrl}/api/payments/mercado-pago/webhook?data.id=90018`, {
        method: 'POST',
        headers: { ...h.signWebhook('90018', 'req-18-diff'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '99999' } }),
      });
      assert.equal(contradictionRes.status, 400);
      const contradictionBody = (await contradictionRes.json()) as Record<string, unknown>;
      assert.equal(contradictionBody.code, 'CONTRADICTORY_WEBHOOK_PAYLOAD');
      assert.equal(h.gateway.paymentLookupCalls.length, 0);
    });
  });
});
