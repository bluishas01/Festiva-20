import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import dotenv from 'dotenv';
import PDFDocument from 'pdfkit';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { GoogleGenAI, Type } from '@google/genai';
import {
  ACTIVE_CANCELLATION_POLICY_SUMMARY,
  CONTRACT_STATUS_LABELS,
  DEFAULT_TERMS_AND_OBLIGATIONS,
  FESTIVA_COMMISSION_RATE,
  MEXICAN_LEGAL_COMPLIANCE_NOTICE,
  buildCanonicalContractText,
  calculateCancellationSplit,
  computeContractFinancials,
  formatMoneyMXN,
  type CanonicalContractInput,
} from './src/lib/contractEngine.ts';
import type { ContractAcceptance, ContractRecord, ContractVersion, PaymentType } from './src/types/festiva.ts';
import {
  resolveContractSealConfig,
  signContractHmacWithConfig,
  verifyContractHmacWithConfig,
  type ContractHmacVerificationResult,
} from './server/contractSeal.ts';
import {
  calculateAuthorizedPaymentAmount,
  createCheckoutPreferenceForContract,
  executeAuthorizedRefund,
  executeAuthoritativeContractCancellation,
  FirestorePaymentRepository,
  HttpMercadoPagoGateway,
  isValidSafeId,
  PaymentError,
  processMercadoPagoWebhook,
  verifyMercadoPagoWebhookSignature,
  type MercadoPagoGateway,
  type PaymentRepository,
} from './server/paymentEngine.ts';

dotenv.config();

function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function signContractHmac(scope: string, payload: string): string {
  const config = resolveContractSealConfig();
  return signContractHmacWithConfig(config, scope, payload);
}

function verifyContractHmac(
  scope: string,
  payload: string,
  storedSeal: string
): ContractHmacVerificationResult {
  const config = resolveContractSealConfig();
  return verifyContractHmacWithConfig(config, scope, payload, storedSeal);
}

function generateUniqueFolio(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `FST-${year}-${suffix}`;
}

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
let firestoreDatabaseId = '';
if (fs.existsSync(configPath)) {
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
  if (raw.projectId && raw.projectId !== 'remixed-project-id') {
    firebaseProjectId = raw.projectId;
  }
  if (raw.firestoreDatabaseId) {
    firestoreDatabaseId = raw.firestoreDatabaseId;
  }
}

const adminApp = firebaseProjectId
  ? (getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId }))
  : null;
const adminAuth = adminApp ? getAuth(adminApp) : null;

function getAdminDb() {
  if (!adminApp) return null;
  return firestoreDatabaseId ? getFirestore(adminApp, firestoreDatabaseId) : getFirestore(adminApp);
}

interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  if (!adminAuth) {
    res.status(503).json({ error: 'Firebase Auth no está configurado en el servidor.' });
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Se requiere sesión iniciada para acceder a este recurso.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token de autenticación vacío.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Sesión inválida o expirada. Vuelve a iniciar sesión.' });
  }
}

async function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const user = req.user;
  const db = getAdminDb();

  if (!user || user.email_verified !== true) {
    if (db && user) {
      try {
        await db.collection('adminLogs').add({
          adminUid: user.uid,
          adminEmail: user.email || 'unknown',
          action: 'ADMIN_ACCESS_REJECTED_UNVERIFIED',
          details: 'Correo no verificado o sin sesión',
          createdAt: new Date(),
        });
      } catch {}
    }
    res.status(403).json({ error: 'Acceso denegado. Se requiere autenticación verificada.' });
    return;
  }

  const isClaimAdmin = user.super_admin === true;
  
  let isFirestoreAdmin = false;
  if (db) {
    try {
      const adminDoc = await db.collection('admins').doc(user.uid).get();
      if (adminDoc.exists) {
        isFirestoreAdmin = true;
      }
    } catch {
      // ignore
    }
  }

  if (!isClaimAdmin && !isFirestoreAdmin) {
    if (db) {
      try {
        await db.collection('adminLogs').add({
          adminUid: user.uid,
          adminEmail: user.email || '',
          action: 'ADMIN_ACCESS_REJECTED_UNAUTHORIZED_ROLE',
          details: 'Intento de acceso denegado a /admin por usuario sin privilegios administrativos',
          createdAt: new Date(),
        });
      } catch {}
    }
    res.status(403).json({ error: 'Acceso denegado. Privilegios de super_admin requeridos.' });
    return;
  }

  next();
}

function requireVerifiedEmail(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.email_verified !== true) {
    res.status(403).json({ error: 'Verifica tu correo electrónico antes de usar esta función.' });
    return;
  }
  next();
}

function boundJsonForPrompt(value: unknown, maxChars: number): string {
  try {
    const serialized = JSON.stringify(value);
    if (!serialized) return '';
    return serialized.length > maxChars ? `${serialized.slice(0, maxChars)}...(truncado)` : serialized;
  } catch {
    return '';
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface PaymentRouteDeps {
  getRepo: () => PaymentRepository | null;
  getGateway: () => MercadoPagoGateway | null;
  getWebhookSecret: () => string | undefined;
  getCollectorId: () => string | undefined;
  getAppBaseUrl: (req: Request) => string;
  isProduction: () => boolean;
  isGatewayConfigured: () => boolean;
  isStripeConfigured: () => boolean;
  isParticipantOrAdmin?: (user: DecodedIdToken | undefined, clientId: string, providerOwnerId: string) => Promise<boolean>;
  requireAuthMiddleware: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void | Promise<void>;
  requireAdminMiddleware: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void | Promise<void>;
}

export function mountPaymentRoutes(app: express.Express, deps: PaymentRouteDeps): void {
  // Payments architecture status endpoint (never simulates fake card charges)
  app.get('/api/payments/config', deps.requireAuthMiddleware, (_req: Request, res: Response) => {
    const stripeConfigured = deps.isStripeConfigured();
    const mercadoPagoConfigured = deps.isGatewayConfigured();
    const cardGatewayReady = stripeConfigured || mercadoPagoConfigured;

    res.json({
      currency: 'MXN',
      cardGatewayReady,
      providers: {
        stripe: stripeConfigured,
        mercadoPago: mercadoPagoConfigured,
      },
      availableMethods: [
        { id: 'bank_transfer', label: 'Transferencia bancaria (SPEI)', enabled: true },
        { id: 'cash', label: 'Pago directo / efectivo con comprobante', enabled: true },
        {
          id: 'card_gateway_pending',
          label: 'Pago con tarjeta en línea',
          enabled: cardGatewayReady,
          notice: cardGatewayReady
            ? 'Pasarela autorizada activa (conciliación verificada en servidor)'
            : 'Requiere activar llaves de Stripe o Mercado Pago para cobros reales.',
        },
      ],
    });
  });

  // Server-authoritative payment intent preflight (validates contract & ownership on server)
  app.post('/api/payments/prepare-intent', deps.requireAuthMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    const { contractId, paymentType } = (req.body || {}) as {
      contractId?: unknown;
      paymentType?: unknown;
    };

    if (!req.user || req.user.email_verified !== true) {
      res.status(403).json({ error: 'Verifica tu correo electrónico antes de preparar pagos en línea.' });
      return;
    }

    if (typeof contractId !== 'string' || !isValidSafeId(contractId)) {
      res.status(400).json({ error: 'Se requiere un contractId válido para preparar un pago en línea.' });
      return;
    }

    if (paymentType !== 'deposit' && paymentType !== 'partial' && paymentType !== 'final') {
      res.status(400).json({ error: 'Tipo de pago inválido. Indica deposit, partial o final.' });
      return;
    }

    const repo = deps.getRepo();
    if (!repo) {
      res.status(503).json({ error: 'Servicio de base de datos no disponible para verificar el contrato.' });
      return;
    }

    try {
      const contract = await repo.getContractByFolioOrId(contractId);
      if (!contract) {
        res.status(404).json({ error: 'Contrato no encontrado.' });
        return;
      }
      if (contract.clientId !== req.user.uid) {
        res.status(403).json({ error: 'No tienes autorización para pagar este contrato.' });
        return;
      }
      if (contract.status !== 'formalized') {
        res.status(409).json({ error: 'El contrato debe estar formalizado por ambas partes antes de realizar pagos.' });
        return;
      }

      const calc = calculateAuthorizedPaymentAmount({
        contract,
        paymentType: paymentType as PaymentType,
      });

      const cardGatewayReady = deps.isStripeConfigured() || deps.isGatewayConfigured();
      if (!cardGatewayReady) {
        res.status(501).json({
          gatewayConfigured: false,
          contractId: contract.id,
          expectedAmount: calc.expectedAmount,
          currency: 'MXN',
          error:
            'Los cobros con tarjeta no están habilitados aún para evitar transacciones simuladas. Configura un proveedor autorizado o registra el anticipo por transferencia bancaria.',
        });
        return;
      }

      res.json({
        gatewayConfigured: true,
        contractId: contract.id,
        contractFolio: contract.folio,
        paymentType,
        expectedAmount: calc.expectedAmount,
        pendingBalance: calc.pendingBalance,
        currency: 'MXN',
        message: 'Contrato verificado en servidor. Listo para generar sesión de cobro.',
      });
    } catch (err) {
      if (err instanceof PaymentError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Error verificando contrato';
      res.status(500).json({ error: msg });
    }
  });

  // Mercado Pago: Create Server-Authoritative Checkout Preference
  app.post('/api/payments/mercado-pago/preference', deps.requireAuthMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    if (!deps.isGatewayConfigured()) {
      res.status(501).json({
        error: 'Mercado Pago no está habilitado por seguridad (faltan MERCADOPAGO_ACCESS_TOKEN y MERCADOPAGO_WEBHOOK_SECRET).',
      });
      return;
    }

    const repo = deps.getRepo();
    const gateway = deps.getGateway();
    if (!repo || !gateway) {
      res.status(503).json({ error: 'Servicio de base de datos o pasarela no disponible en el servidor.' });
      return;
    }

    const { contractId, paymentType } = (req.body || {}) as {
      contractId?: unknown;
      paymentType?: unknown;
    };

    if (typeof contractId !== 'string' || !isValidSafeId(contractId)) {
      res.status(400).json({ error: 'Se requiere un identificador de contrato válido (contractId).' });
      return;
    }
    if (paymentType !== 'deposit' && paymentType !== 'partial' && paymentType !== 'final') {
      res.status(400).json({ error: 'Tipo de pago inválido. Selecciona deposit, partial o final.' });
      return;
    }

    try {
      const result = await createCheckoutPreferenceForContract({
        repo,
        gateway,
        contractId: contractId.trim(),
        paymentType,
        userUid: req.user?.uid || '',
        userEmail: req.user?.email || '',
        userEmailVerified: req.user?.email_verified === true,
        appBaseUrl: deps.getAppBaseUrl(req),
      });

      res.json({
        paymentId: result.paymentId,
        contractId: result.contractId,
        contractFolio: result.contractFolio,
        paymentType: result.paymentType,
        expectedAmount: result.expectedAmount,
        currency: result.currency,
        externalReference: result.externalReference,
        preferenceId: result.preferenceId,
        initPoint: result.initPoint,
        sandboxInitPoint: result.sandboxInitPoint,
        reusedIntent: Boolean(result.reusedIntent),
      });
    } catch (err) {
      if (err instanceof PaymentError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      res.status(500).json({ error: `Error de conexión con Mercado Pago: ${msg}` });
    }
  });

  // Mercado Pago: Authenticated Payment Reconciliation Status (redirect URLs never confirm payments)
  app.get('/api/payments/mercado-pago/status/:paymentId', deps.requireAuthMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    const paymentId = String(req.params.paymentId || '').trim();
    if (!isValidSafeId(paymentId)) {
      res.status(400).json({ error: 'Identificador de pago inválido.' });
      return;
    }
    const repo = deps.getRepo();
    if (!repo) {
      res.status(503).json({ error: 'Base de datos no disponible en el servidor.' });
      return;
    }

    try {
      const payment = await repo.getPayment(paymentId);
      if (!payment) {
        res.status(404).json({ error: 'Registro de pago no encontrado.' });
        return;
      }

      const authorized = deps.isParticipantOrAdmin
        ? await deps.isParticipantOrAdmin(req.user, payment.clientId, payment.providerOwnerId)
        : req.user?.uid === payment.clientId || req.user?.uid === payment.providerOwnerId;

      if (!authorized) {
        res.status(403).json({ error: 'No tienes permiso para consultar este registro de pago.' });
        return;
      }

      const contract = await repo.getContractByFolioOrId(payment.contractId);
      res.json({
        paymentId: payment.paymentId,
        contractId: payment.contractId,
        contractFolio: payment.contractFolio,
        paymentType: payment.paymentType,
        expectedAmount: payment.expectedAmount,
        verifiedAmount: payment.verifiedAmount ?? null,
        paymentStatus: payment.paymentStatus,
        appliedToContract: payment.appliedToContract,
        anomalyReason: payment.anomalyReason || null,
        contractPaymentStatus: contract?.paymentStatus || null,
        contractPaidAmount: contract?.paidAmount ?? 0,
        contractPendingBalance: contract?.pendingBalance ?? contract?.totalAmount ?? 0,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error consultando estado del pago';
      res.status(500).json({ error: msg });
    }
  });

  // Mercado Pago: Verified Webhook with Mandatory Fail-Closed Signature, Topic Filter, Contradiction Guard & Atomic Reconciliation
  app.post('/api/payments/mercado-pago/webhook', async (req: Request, res: Response) => {
    const signatureHeader = String(req.headers['x-signature'] || '');
    const requestId = String(req.headers['x-request-id'] || '');
    const queryData = req.query as Record<string, unknown>;
    const bodyObj = (req.body || {}) as Record<string, unknown>;
    const rawQueryId =
      queryData['data.id'] ??
      (typeof queryData.data === 'object' && queryData.data !== null ? (queryData.data as Record<string, unknown>).id : undefined) ??
      queryData.id ??
      queryData['data_id'];
    const rawBodyId = (bodyObj as { data?: { id?: unknown } }).data?.id;
    const queryPaymentId = rawQueryId != null ? String(rawQueryId).trim() : '';
    const bodyPaymentId = rawBodyId != null ? String(rawBodyId).trim() : '';
    const paymentId = queryPaymentId || bodyPaymentId;
    const rawTopic = bodyObj.type ?? queryData.topic ?? queryData.type;
    const eventTopic = rawTopic != null && String(rawTopic).trim() !== '' ? String(rawTopic).trim() : undefined;

    const webhookSecret = deps.getWebhookSecret();
    const isProd = deps.isProduction();

    // Fail closed immediately if webhook secret is missing
    if (!webhookSecret || !webhookSecret.trim()) {
      res.status(isProd ? 500 : 401).json({
        error: isProd
          ? 'MERCADOPAGO_WEBHOOK_SECRET es obligatorio en producción.'
          : 'MERCADOPAGO_WEBHOOK_SECRET no está configurado; webhook rechazado por seguridad.',
      });
      return;
    }

    const repo = deps.getRepo();
    const gateway = deps.getGateway();
    if (!repo || !gateway) {
      const sigCheck = verifyMercadoPagoWebhookSignature({
        signatureHeader,
        requestId,
        paymentId,
        webhookSecret,
        isProduction: isProd,
      });
      if (!sigCheck.valid) {
        res.status(sigCheck.statusCode).json({ error: sigCheck.error });
        return;
      }
      res.status(503).json({ error: 'Servidor de conciliación o credenciales de Mercado Pago no configurados.' });
      return;
    }

    try {
      const result = await processMercadoPagoWebhook({
        repo,
        gateway,
        paymentId,
        bodyPaymentId: bodyPaymentId || undefined,
        eventTopic,
        signatureHeader,
        requestId,
        webhookSecret,
        expectedCollectorId: deps.getCollectorId(),
        isProduction: isProd,
      });
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      res.status(500).json({ error: `Error procesando webhook: ${msg}` });
    }
  });

  // Admin: Review, Authorize and Execute Refund via Mercado Pago with Atomic Concurrency & Persistent Idempotency
  app.post('/api/admin/payments/refund', deps.requireAuthMiddleware, deps.requireAdminMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    const { paymentId, amount, contractId, reason } = (req.body || {}) as {
      paymentId?: unknown;
      amount?: unknown;
      contractId?: unknown;
      reason?: unknown;
    };

    const gateway = deps.getGateway();
    const repo = deps.getRepo();
    if (!gateway) {
      res.status(501).json({ error: 'Mercado Pago no configurado en el servidor.' });
      return;
    }
    if (!repo) {
      res.status(503).json({ error: 'Base de datos no disponible.' });
      return;
    }

    if (typeof paymentId !== 'string' || typeof contractId !== 'string' || typeof amount !== 'number') {
      res.status(400).json({ error: 'ID de pago de Mercado Pago, contrato y monto de reembolso válidos requeridos.' });
      return;
    }

    try {
      const refundRes = await executeAuthorizedRefund({
        repo,
        gateway,
        contractId: contractId.trim(),
        mercadoPagoPaymentId: paymentId.trim(),
        amount,
        reason: typeof reason === 'string' ? reason : undefined,
        adminUid: req.user?.uid || '',
        adminEmail: req.user?.email || '',
      });

      res.json({
        success: true,
        refundId: refundRes.refundId,
        status: refundRes.status,
        amount: refundRes.amount,
        message: 'Reembolso ejecutado correctamente en Mercado Pago, verificado y registrado en auditoría.',
      });
    } catch (err) {
      if (err instanceof PaymentError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      res.status(400).json({ error: `Error al procesar reembolso: ${msg}` });
    }
  });
}

async function startServer() {
  // Fail fast in production if CONTRACT_SEAL_SECRET (from Secret Manager) is missing or weak
  resolveContractSealConfig();

  const app = express();
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  const httpServer = http.createServer(app);
  const parsedEnvPort = Number(process.env.PORT);
  const PORT = Number.isInteger(parsedEnvPort) && parsedEnvPort > 0 && parsedEnvPort <= 65535 ? parsedEnvPort : 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'FESTIVA', region: 'Guanajuato, MX' });
  });

  // Server-side admin role verification (never trust UI-only checks)
  app.get('/api/admin/verify', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const db = adminApp ? getAdminDb() : null;
    if (db && req.user) {
      try {
        await db.collection('adminLogs').add({
          adminUid: req.user.uid,
          adminEmail: req.user.email || '',
          action: 'ADMIN_ACCESS_GRANTED',
          details: 'Verificación exitosa de super_admin en servidor',
          createdAt: new Date(),
        });
      } catch {}
    }
    res.json({
      authorized: true,
      uid: req.user?.uid,
      email: req.user?.email,
      verifiedAt: new Date().toISOString(),
    });
  });

  // Server-side automatic bootstrap check on startup if BOOTSTRAP_ADMIN_EMAIL is configured and no admin exists
  if (adminAuth) {
    const db = adminApp ? getAdminDb() : null;
    const bootstrapEmail = (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
    if (db && bootstrapEmail) {
      try {
        const configDoc = await db.collection('systemConfig').doc('bootstrap').get();
        const existingAdmins = await db.collection('admins').limit(1).get();
        if ((!configDoc.exists || configDoc.data()?.locked !== true) && existingAdmins.empty) {
          const userRecord = await adminAuth.getUserByEmail(bootstrapEmail);
          if (userRecord && userRecord.emailVerified) {
            await adminAuth.setCustomUserClaims(userRecord.uid, { super_admin: true });
            await db.collection('admins').doc(userRecord.uid).set({
              uid: userRecord.uid,
              email: bootstrapEmail,
              grantedBy: 'server_startup_bootstrap',
              createdAt: new Date(),
            }, { merge: true });
            await db.collection('systemConfig').doc('bootstrap').set({
              locked: true,
              initializedByEmail: bootstrapEmail,
              initializedAt: new Date(),
            }, { merge: true });
            await db.collection('adminLogs').add({
              adminUid: userRecord.uid,
              adminEmail: bootstrapEmail,
              action: 'BOOTSTRAP_SUPER_ADMIN_SUCCESS',
              details: 'Primer super_admin inicializado automáticamente en arranque seguro del servidor',
              createdAt: new Date(),
            });
            console.log(`[FESTIVA SECURITY] Super Admin bootstrap completed successfully for ${bootstrapEmail}`);
          }
        }
      } catch (err) {
        console.log('[FESTIVA SECURITY] Bootstrap startup check pending or user not yet registered:', err instanceof Error ? err.message : err);
      }
    }
  }

  async function isParticipantOrAdminHelper(user: DecodedIdToken | undefined, clientId: string, providerOwnerId: string): Promise<boolean> {
    if (!user || user.email_verified !== true) return false;
    if (user.super_admin === true) return true;
    const db = getAdminDb();
    if (db) {
      try {
        const adminDoc = await db.collection('admins').doc(user.uid).get();
        if (adminDoc.exists) return true;
      } catch {}
    }
    return user.uid === clientId || user.uid === providerOwnerId;
  }

  mountPaymentRoutes(app, {
    getRepo: () => {
      const db = getAdminDb();
      return db ? new FirestorePaymentRepository(db) : null;
    },
    getGateway: () => {
      const token = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
      return token ? new HttpMercadoPagoGateway(token) : null;
    },
    getWebhookSecret: () => process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim(),
    getCollectorId: () => process.env.MERCADOPAGO_COLLECTOR_ID?.trim(),
    getAppBaseUrl: (req: Request) => {
      const configured = process.env.APP_URL?.trim();
      if (configured && configured !== 'MY_APP_URL') {
        return configured.replace(/\/+$/, '');
      }
      const rawHost = String(req.get('host') || '').trim();
      const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : `127.0.0.1:${PORT}`;
      const proto = req.protocol === 'https' ? 'https' : 'http';
      return `${proto}://${safeHost}`.replace(/\/+$/, '');
    },
    isProduction: () => process.env.NODE_ENV === 'production',
    isGatewayConfigured: () =>
      Boolean(
        process.env.MERCADOPAGO_ACCESS_TOKEN?.trim() &&
        process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim()
      ),
    isStripeConfigured: () => Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    isParticipantOrAdmin: isParticipantOrAdminHelper,
    requireAuthMiddleware: requireAuth,
    requireAdminMiddleware: requireAdmin,
  });

  // FESTIVA IA: Conversational assistant grounded in user's real event & marketplace context
  app.post('/api/ai/chat', requireAuth, requireVerifiedEmail, async (req: AuthenticatedRequest, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'FESTIVA IA requiere configurar la clave GEMINI_API_KEY en el entorno del servidor.',
      });
      return;
    }

    const { message, history, eventContext, providersContext } = req.body as {
      message?: unknown;
      history?: Array<{ role?: string; text?: string }>;
      eventContext?: Record<string, unknown> | null;
      providersContext?: Array<Record<string, unknown>>;
    };

    if (typeof message !== 'string' || message.trim().length === 0 || message.length > 2000) {
      res.status(400).json({ error: 'Escribe una consulta válida de hasta 2,000 caracteres.' });
      return;
    }

    const boundedEventJson = eventContext ? boundJsonForPrompt(eventContext, 4000) : '';
    const boundedProvidersJson =
      Array.isArray(providersContext) && providersContext.length > 0
        ? boundJsonForPrompt(providersContext.slice(0, 15), 6000)
        : '';

    const systemInstruction = `Eres FESTIVA IA, el asistente experto en organización de eventos de la plataforma FESTIVA en Acámbaro, Guanajuato y todo México.
Tu misión es ayudar al usuario con respuestas prácticas, elegantes, realistas y en español de México, usando pesos mexicanos (MXN).
Reglas estrictas:
1. Utiliza únicamente los datos reales del evento y proveedores proporcionados en el contexto. Si no hay proveedores reales aprobados en la categoría solicitada, dilo con honestidad y sugiere criterios para elegir uno o registrarlo, nunca inventes nombres comerciales falsos como si fueran negocios reales verificados.
2. Cuando calcules comida y bebida, da cantidades concretas según el número de invitados.
3. Cuando distribuyas presupuestos o des alternativas económicas, usa cifras claras en MXN.
4. Responde de forma estructurada, breve y accionable (viñetas claras, sin rodeos técnicos).

CONTEXTO DEL EVENTO ACTUAL DEL USUARIO:
${boundedEventJson || 'El usuario aún no ha seleccionado un evento específico.'}

PROVEEDORES DISPONIBLES EN LA PLATAFORMA:
${boundedProvidersJson || 'Actualmente no hay proveedores reales aprobados en esta consulta.'}`;

    const sanitizedHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .filter((h) => (h.role === 'user' || h.role === 'model') && typeof h.text === 'string' && h.text.trim().length > 0)
          .map((h) => ({
            role: h.role === 'user' ? 'user' : 'model',
            parts: [{ text: String(h.text).slice(0, 1500) }],
          }))
      : [];

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          ...sanitizedHistory,
          { role: 'user', parts: [{ text: message.trim() }] },
        ],
        config: {
          systemInstruction,
        },
      });

      res.json({ reply: response.text || 'No se recibió respuesta del asistente.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al consultar FESTIVA IA';
      res.status(502).json({ error: `Error de FESTIVA IA: ${msg}` });
    }
  });

  // FESTIVA IA: Generate actionable structured plan (tasks, timeline, budget breakdown, catering portions)
  app.post('/api/ai/plan', requireAuth, requireVerifiedEmail, async (req: AuthenticatedRequest, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'FESTIVA IA requiere configurar GEMINI_API_KEY en el servidor.',
      });
      return;
    }

    const { eventContext, providersContext } = req.body as {
      eventContext?: Record<string, unknown>;
      providersContext?: Array<Record<string, unknown>>;
    };

    if (!eventContext || typeof eventContext !== 'object') {
      res.status(400).json({ error: 'Selecciona un evento válido para generar su plan inteligente.' });
      return;
    }

    const boundedEventJson = boundJsonForPrompt(eventContext, 4000);
    const boundedProvidersJson = boundJsonForPrompt(
      Array.isArray(providersContext) ? providersContext.slice(0, 15) : [],
      6000
    );

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Genera un plan integral de organización en español (México, MXN) para este evento real:
${boundedEventJson}
Proveedores reales disponibles: ${boundedProvidersJson}`,
        config: {
          systemInstruction:
            'Eres FESTIVA IA. Devuelve un plan JSON accionable adaptado a Acámbaro/Guanajuato y México, en MXN, con tareas concretas, cronograma del día, distribución realista del presupuesto, cálculo de alimentos/bebidas, concepto decorativo y texto sugerido para invitación.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              decorConcept: { type: Type.STRING },
              invitationCopy: { type: Type.STRING },
              cateringEstimate: {
                type: Type.OBJECT,
                properties: {
                  mainCoursePortions: { type: Type.INTEGER },
                  drinksLiters: { type: Type.INTEGER },
                  iceKg: { type: Type.INTEGER },
                  cakeServings: { type: Type.INTEGER },
                  notes: { type: Type.STRING },
                },
                required: ['mainCoursePortions', 'drinksLiters', 'iceKg', 'cakeServings', 'notes'],
              },
              budgetBreakdown: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    suggestedAmount: { type: Type.NUMBER },
                    economyTip: { type: Type.STRING },
                  },
                  required: ['category', 'suggestedAmount', 'economyTip'],
                },
              },
              tasks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    phase: { type: Type.STRING },
                    timeSlot: { type: Type.STRING },
                    priority: { type: Type.STRING },
                  },
                  required: ['title', 'phase', 'priority'],
                },
              },
            },
            required: ['summary', 'decorConcept', 'invitationCopy', 'cateringEstimate', 'budgetBreakdown', 'tasks'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ plan: parsed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo generar el plan';
      res.status(502).json({ error: `Error al generar plan inteligente: ${msg}` });
    }
  });

  // --- FESTIVA DIGITAL CONTRACTS MODULE (Cryptographic Seal, SHA-256, Split Rules & PDF) ---

  async function isParticipantOrAdmin(user: DecodedIdToken | undefined, clientId: string, providerOwnerId: string): Promise<boolean> {
    if (!user || user.email_verified !== true) return false;
    if (user.super_admin === true) return true;
    const db = getAdminDb();
    if (db) {
      try {
        const adminDoc = await db.collection('admins').doc(user.uid).get();
        if (adminDoc.exists) return true;
      } catch {}
    }
    return user.uid === clientId || user.uid === providerOwnerId;
  }

  // 1. Prepare canonical contract / new version with unique folio, 10% commission, server timestamp, SHA-256 & HMAC seal
  app.post('/api/contracts/prepare', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Partial<CanonicalContractInput> & { folio?: string; versionNumber?: number };
    const clientId = String(body.clientId || '').trim();
    const providerOwnerId = String(body.providerOwnerId || '').trim();

    if (!(await isParticipantOrAdmin(req.user, clientId, providerOwnerId))) {
      res.status(403).json({ error: 'Solo las partes participantes con correo verificado pueden generar o modificar este contrato.' });
      return;
    }

    if (
      !String(body.quoteId || '').trim() ||
      !String(body.eventId || '').trim() ||
      !String(body.providerId || '').trim() ||
      !String(body.clientName || '').trim() ||
      !String(body.providerBusinessName || '').trim() ||
      !String(body.eventName || '').trim() ||
      !String(body.eventDate || '').trim() ||
      !String(body.eventLocation || '').trim()
    ) {
      res.status(400).json({ error: 'Faltan datos obligatorios para generar el contrato digital.' });
      return;
    }

    const versionNumber = Math.max(1, Math.min(100, Math.round(Number(body.versionNumber) || 1)));
    const folio = body.folio && body.folio.trim().length >= 8 ? body.folio.trim().slice(0, 40) : generateUniqueFolio();
    const generatedAtIso = new Date().toISOString();
    const financials = computeContractFinancials(Number(body.totalAmount) || 0, Number(body.depositAmount) || 0);

    const cancellationPolicySummary =
      typeof body.cancellationPolicySummary === 'string' && body.cancellationPolicySummary.trim().length >= 10
        ? body.cancellationPolicySummary.trim().slice(0, 2500)
        : ACTIVE_CANCELLATION_POLICY_SUMMARY;

    const termsAndObligations =
      typeof body.termsAndObligations === 'string' && body.termsAndObligations.trim().length >= 10
        ? body.termsAndObligations.trim().slice(0, 4000)
        : DEFAULT_TERMS_AND_OBLIGATIONS;

    const legalNotice = MEXICAN_LEGAL_COMPLIANCE_NOTICE;

    const canonicalInput: CanonicalContractInput = {
      folio,
      quoteId: String(body.quoteId).trim().slice(0, 128),
      eventId: String(body.eventId).trim().slice(0, 128),
      versionNumber,
      generatedAtIso,
      clientId,
      clientName: String(body.clientName).trim().slice(0, 120),
      clientEmail: String(body.clientEmail || '').trim().slice(0, 160),
      clientPhone: String(body.clientPhone || '').trim().slice(0, 30),
      providerId: String(body.providerId).trim().slice(0, 128),
      providerOwnerId,
      providerBusinessName: String(body.providerBusinessName).trim().slice(0, 140),
      providerEmail: String(body.providerEmail || '').trim().slice(0, 160),
      providerPhone: String(body.providerPhone || '').trim().slice(0, 30),
      providerCity: String(body.providerCity || 'Acámbaro, Guanajuato').trim().slice(0, 100),
      serviceCategory: String(body.serviceCategory || 'Servicio para eventos').trim().slice(0, 80),
      serviceDescription: String(body.serviceDescription || 'Prestación de servicios conforme a cotización confirmada.').trim().slice(0, 2500),
      eventName: String(body.eventName).trim().slice(0, 160),
      eventDate: String(body.eventDate).trim().slice(0, 30),
      eventTime: String(body.eventTime || '').trim().slice(0, 20),
      eventLocation: String(body.eventLocation).trim().slice(0, 200),
      totalAmount: financials.totalAmount,
      depositAmount: financials.depositAmount,
      balanceAmount: financials.balanceAmount,
      commissionRate: FESTIVA_COMMISSION_RATE,
      commissionAmount: financials.commissionAmount,
      cancellationPolicySummary,
      termsAndObligations,
      legalNotice,
      advancedSignatureOption: String(body.advancedSignatureOption || '').trim().slice(0, 200),
    };

    const canonicalText = buildCanonicalContractText(canonicalInput);
    const documentSha256 = sha256Hex(canonicalText);
    const integritySeal = signContractHmac('CONTRACT_DOC', `${folio}|v${versionNumber}|${documentSha256}|${generatedAtIso}`);

    res.json({
      folio,
      versionNumber,
      generatedAtIso,
      ...financials,
      cancellationPolicySummary,
      termsAndObligations,
      legalNotice,
      canonicalText,
      documentSha256,
      integritySeal,
    });
  });

  // 2. Verify electronic acceptance (identity, unchecked-by-default ack, SHA-256 match, server UTC time & evidence seal)
  app.post('/api/contracts/verify-acceptance', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      contractId?: string;
      versionNumber?: number;
      clientId?: string;
      providerOwnerId?: string;
      partyRole?: 'client' | 'provider';
      checkboxConfirmed?: boolean;
      expressConsentConfirmed?: boolean;
      canonicalText?: string;
      expectedSha256?: string;
    };

    const user = req.user;
    if (!user || user.email_verified !== true) {
      res.status(403).json({ error: 'Debes confirmar tu correo electrónico antes de firmar un contrato.' });
      return;
    }

    if (body.partyRole !== 'client' && body.partyRole !== 'provider') {
      res.status(400).json({ error: 'Rol de parte firmante inválido.' });
      return;
    }

    const expectedUid = body.partyRole === 'client' ? body.clientId : body.providerOwnerId;
    if (!expectedUid || user.uid !== expectedUid) {
      res.status(403).json({ error: 'Tu usuario autenticado no corresponde a la parte autorizada para esta aceptación.' });
      return;
    }

    if (body.checkboxConfirmed !== true || body.expressConsentConfirmed !== true) {
      res.status(400).json({ error: 'Debes marcar la casilla de aceptación y confirmar expresamente tu consentimiento.' });
      return;
    }

    if (typeof body.canonicalText !== 'string' || typeof body.expectedSha256 !== 'string' || body.expectedSha256.length !== 64) {
      res.status(400).json({ error: 'Documento o huella SHA-256 inválida.' });
      return;
    }

    const computedSha256 = sha256Hex(body.canonicalText);
    if (computedSha256 !== body.expectedSha256) {
      res.status(409).json({
        error: 'El documento ha cambiado o su huella SHA-256 no coincide con la versión vigente. Recarga el contrato antes de aceptar.',
        computedSha256,
        expectedSha256: body.expectedSha256,
      });
      return;
    }

    const acceptedAtIso = new Date().toISOString();
    const versionNumber = Number(body.versionNumber) || 1;
    const contractId = String(body.contractId || '');
    const evidenceSeal = signContractHmac(
      'ACCEPTANCE',
      `${contractId}|v${versionNumber}|${body.partyRole}|${user.uid}|${computedSha256}|${acceptedAtIso}`
    );

    const safeEmail = (user.email || '').trim().length >= 3 ? (user.email || '').trim() : 'usuario@festiva.mx';
    res.json({
      verified: true,
      acceptedByUid: user.uid,
      acceptedByEmail: safeEmail,
      documentSha256: computedSha256,
      acceptedAtIso,
      evidenceSeal,
    });
  });

  // 3. Server-side deterministic 10% split cancellation calculation
  app.post('/api/contracts/calculate-cancellation', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      clientId?: string;
      providerOwnerId?: string;
      totalAmount?: number;
      amountCovered?: number;
      eventDate?: string;
      cancelledByRole?: 'client' | 'provider' | 'admin';
      mutualForceMajeure?: boolean;
    };

    if (!(await isParticipantOrAdmin(req.user, String(body.clientId || ''), String(body.providerOwnerId || '')))) {
      res.status(403).json({ error: 'No autorizado para calcular la cancelación de este contrato.' });
      return;
    }

    const role = body.cancelledByRole === 'provider' ? 'provider' : body.cancelledByRole === 'admin' ? 'admin' : 'client';
    const split = calculateCancellationSplit({
      totalAmount: Number(body.totalAmount) || 0,
      amountCovered: Number(body.amountCovered) || 0,
      eventDate: String(body.eventDate || ''),
      cancelledByRole: role,
      mutualForceMajeure: Boolean(body.mutualForceMajeure),
    });

    res.json({ split });
  });

  // Server-authoritative contract cancellation + server split calculation via Admin SDK
  app.post('/api/contracts/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { contractId, cancellationReason, mutualForceMajeure } = (req.body || {}) as {
      contractId?: unknown;
      cancellationReason?: unknown;
      mutualForceMajeure?: unknown;
    };

    if (typeof contractId !== 'string' || !isValidSafeId(contractId)) {
      res.status(400).json({ error: 'Identificador de contrato inválido.' });
      return;
    }
    if (typeof cancellationReason !== 'string' || cancellationReason.trim().length < 4) {
      res.status(400).json({ error: 'Indica un motivo de cancelación (mínimo 4 caracteres).' });
      return;
    }

    const db = getAdminDb();
    const repo = db ? new FirestorePaymentRepository(db) : null;
    if (!repo) {
      res.status(503).json({ error: 'Base de datos no disponible en el servidor.' });
      return;
    }

    let isFirestoreAdmin = false;
    if (db && req.user?.uid) {
      try {
        const adminDoc = await db.collection('admins').doc(req.user.uid).get();
        isFirestoreAdmin = adminDoc.exists;
      } catch {
        // ignore
      }
    }

    try {
      const result = await executeAuthoritativeContractCancellation({
        repo,
        contractId: contractId.trim(),
        actorUid: req.user?.uid || '',
        actorName: req.user?.name || req.user?.email || 'Usuario FESTIVA',
        actorEmailVerified: req.user?.email_verified === true,
        isAdmin: req.user?.super_admin === true || isFirestoreAdmin,
        cancellationReason: cancellationReason.trim(),
        mutualForceMajeure: Boolean(mutualForceMajeure),
      });

      res.json({
        success: true,
        contractId: result.contractId,
        folio: result.folio,
        split: result.split,
        authoritativePaidAmount: result.authoritativePaidAmount,
        policyVersion: result.policyVersion,
        message: 'Contrato cancelado y liquidación calculada de forma autoritativa en servidor.',
      });
    } catch (err) {
      if (err instanceof PaymentError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      res.status(500).json({ error: `Error al cancelar contrato: ${msg}` });
    }
  });

  // 4. Verify SHA-256 integrity of a stored contract version
  app.post('/api/contracts/verify-integrity', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      contract?: Partial<ContractRecord>;
      version?: Partial<ContractVersion>;
    };
    const c = body.contract;
    const v = body.version;

    if (!c || !v || !c.clientId || !c.providerOwnerId) {
      res.status(400).json({ error: 'Datos incompletos para verificar integridad.' });
      return;
    }

    if (!(await isParticipantOrAdmin(req.user, c.clientId, c.providerOwnerId))) {
      res.status(403).json({ error: 'No tienes permiso para verificar este contrato.' });
      return;
    }

    const reconstructed = buildCanonicalContractText({
      folio: String(v.folio || c.folio || ''),
      quoteId: String(c.quoteId || ''),
      eventId: String(c.eventId || ''),
      versionNumber: Number(v.versionNumber || c.currentVersion || 1),
      generatedAtIso: String(v.generatedAtIso || c.generatedAtIso || ''),
      clientId: String(c.clientId),
      clientName: String(c.clientName || ''),
      clientEmail: c.clientEmail,
      clientPhone: c.clientPhone,
      providerId: String(c.providerId || ''),
      providerOwnerId: String(c.providerOwnerId),
      providerBusinessName: String(c.providerBusinessName || ''),
      providerEmail: c.providerEmail,
      providerPhone: c.providerPhone,
      providerCity: c.providerCity,
      serviceCategory: String(c.serviceCategory || ''),
      serviceDescription: String(v.serviceDescription ?? c.serviceDescription ?? ''),
      eventName: String(c.eventName || ''),
      eventDate: String(v.eventDate ?? c.eventDate ?? ''),
      eventTime: v.eventTime ?? c.eventTime,
      eventLocation: String(v.eventLocation ?? c.eventLocation ?? ''),
      totalAmount: Number(v.totalAmount ?? c.totalAmount ?? 0),
      depositAmount: Number(v.depositAmount ?? c.depositAmount ?? 0),
      balanceAmount: Number(v.balanceAmount ?? c.balanceAmount ?? 0),
      commissionRate: Number(v.commissionRate ?? c.commissionRate ?? FESTIVA_COMMISSION_RATE),
      commissionAmount: Number(v.commissionAmount ?? c.commissionAmount ?? 0),
      cancellationPolicySummary: String(v.cancellationPolicySummary ?? c.cancellationPolicySummary ?? ''),
      termsAndObligations: String(v.termsAndObligations ?? c.termsAndObligations ?? ''),
      legalNotice: String(c.legalNotice || MEXICAN_LEGAL_COMPLIANCE_NOTICE),
      advancedSignatureOption: v.advancedSignatureOption ?? c.advancedSignatureOption,
    });

    const computedFromFieldsSha256 = sha256Hex(reconstructed);
    const computedFromStoredTextSha256 = typeof v.canonicalText === 'string' ? sha256Hex(v.canonicalText) : computedFromFieldsSha256;
    const storedSha256 = String(v.documentSha256 || c.currentSha256 || '');
    const valid =
      storedSha256.length === 64 &&
      computedFromFieldsSha256 === storedSha256 &&
      computedFromStoredTextSha256 === storedSha256;

    const storedSeal = String(v.integritySeal || c.integritySeal || '');
    const sealVerification = verifyContractHmac(
      'CONTRACT_DOC',
      `${v.folio || c.folio}|v${v.versionNumber || c.currentVersion}|${storedSha256}|${v.generatedAtIso || c.generatedAtIso}`,
      storedSeal
    );

    res.json({
      valid,
      storedSha256,
      computedFromFieldsSha256,
      computedFromStoredTextSha256,
      sealMatchesCurrentKey: sealVerification.matchedCurrentKey,
      sealMatchesAnyValidKey: sealVerification.valid,
      sealValidatedByRotatedKey: sealVerification.matchedPreviousKey,
      verifiedAtIso: new Date().toISOString(),
    });
  });

  // 5. Generate & stream genuine legal PDF for authorized participants
  app.post('/api/contracts/pdf', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      contract?: ContractRecord;
      version?: ContractVersion | null;
      acceptances?: ContractAcceptance[];
    };

    const contract = body.contract;
    const version = body.version || null;
    const acceptances = Array.isArray(body.acceptances) ? body.acceptances : [];

    if (!contract || !contract.folio || !contract.clientId || !contract.providerOwnerId) {
      res.status(400).json({ error: 'Contrato inválido para generar PDF.' });
      return;
    }

    if (!(await isParticipantOrAdmin(req.user, contract.clientId, contract.providerOwnerId))) {
      res.status(403).json({ error: 'Acceso denegado: este contrato es privado para sus partes participantes.' });
      return;
    }

    const versionNumber = version?.versionNumber ?? contract.currentVersion ?? 1;
    const sha256 = version?.documentSha256 ?? contract.currentSha256 ?? 'Sin huella SHA-256';
    const generatedIso = version?.generatedAtIso ?? contract.generatedAtIso ?? new Date().toISOString();
    const totalAmount = Number(version?.totalAmount ?? contract.totalAmount ?? 0) || 0;
    const depositAmount = Number(version?.depositAmount ?? contract.depositAmount ?? 0) || 0;
    const balanceAmount = Number(version?.balanceAmount ?? contract.balanceAmount ?? 0) || 0;
    const commissionAmount = Number(version?.commissionAmount ?? contract.commissionAmount ?? 0) || 0;
    const serviceDescription = (version?.serviceDescription ?? contract.serviceDescription) || 'Prestación de servicios conforme a cotización confirmada en FESTIVA.';
    const eventDate = (version?.eventDate ?? contract.eventDate) || 'Por confirmar';
    const eventTime = version?.eventTime ?? contract.eventTime ?? '';
    const eventLocation = (version?.eventLocation ?? contract.eventLocation) || 'Por confirmar';
    const cancellationPolicySummary = (version?.cancellationPolicySummary ?? contract.cancellationPolicySummary) || ACTIVE_CANCELLATION_POLICY_SUMMARY;
    const termsAndObligations = (version?.termsAndObligations ?? contract.termsAndObligations) || DEFAULT_TERMS_AND_OBLIGATIONS;

    const safeFilename = `FESTIVA-Contrato-${contract.folio.replace(/[^a-zA-Z0-9_-]/g, '')}-v${versionNumber}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'no-store');

    const doc = new PDFDocument({ size: 'LETTER', margin: 50, info: {
      Title: `Contrato Digital FESTIVA ${contract.folio} v${versionNumber}`,
      Author: 'FESTIVA México',
      Subject: `Contratación ${contract.serviceCategory || 'Servicios'} - ${contract.eventName || 'Evento'}`,
    } });

    doc.pipe(res);

    // Header band
    doc.rect(0, 0, doc.page.width, 76).fill('#1F1112');
    doc.rect(0, 76, doc.page.width, 4).fill('#2E7D32');
    doc.fillColor('#F3B3B8').fontSize(10).font('Helvetica-Bold').text('FESTIVA · CONTRATO DIGITAL INDIVIDUAL', 50, 20);
    doc.fillColor('#FFFFFF').fontSize(16).font('Helvetica-Bold').text(`Folio: ${contract.folio}   |   Versión v${versionNumber}`, 50, 36);
    doc.fillColor('#E5D7D3').fontSize(8.5).font('Helvetica').text(
      `Estado: ${CONTRACT_STATUS_LABELS[contract.status] || contract.status}   ·   ID Contratación: ${contract.quoteId || 'N/A'}   ·   Generado (UTC): ${generatedIso}`,
      50,
      58
    );

    doc.moveDown(3);
    doc.y = 96;

    const sectionTitle = (title: string) => {
      if (doc.y > 680) doc.addPage();
      doc.moveDown(0.5);
      doc.fillColor('#C81E2B').fontSize(9.5).font('Helvetica-Bold').text(title.toUpperCase());
      doc.moveTo(50, doc.y + 2).lineTo(562, doc.y + 2).strokeColor('#E5D7D3').lineWidth(0.75).stroke();
      doc.moveDown(0.45);
      doc.fillColor('#1F1112').font('Helvetica').fontSize(9.5);
    };

    const row = (label: string, value: string) => {
      doc.font('Helvetica-Bold').fillColor('#4A3537').text(`${label}: `, { continued: true });
      doc.font('Helvetica').fillColor('#1F1112').text(value);
    };

    // 1. Parties
    sectionTitle('1. Identificación de las Partes');
    row('Cliente', `${contract.clientName || 'Cliente FESTIVA'} (UID: ${contract.clientId})`);
    row('Contacto Cliente', `${contract.clientEmail || 'No especificado'} · Tel: ${contract.clientPhone || 'No registrado'}`);
    doc.moveDown(0.25);
    row('Proveedor', `${contract.providerBusinessName || 'Proveedor FESTIVA'} (Propietario UID: ${contract.providerOwnerId})`);
    row('Contacto Proveedor', `${contract.providerEmail || 'No especificado'} · Tel: ${contract.providerPhone || 'No registrado'} · ${contract.providerCity || 'Guanajuato, MX'}`);

    // 2. Service & Event
    sectionTitle('2. Evento y Servicio Contratado');
    row('Evento', `${contract.eventName || 'Evento FESTIVA'} (ID: ${contract.eventId || 'N/A'})`);
    row('Fecha y Horario', `${eventDate}${eventTime ? ` · ${eventTime} hrs` : ''}`);
    row('Ubicación', eventLocation);
    row('Categoría', contract.serviceCategory || 'Servicios para eventos');
    doc.moveDown(0.2);
    doc.font('Helvetica-Bold').fillColor('#4A3537').text('Descripción del servicio:');
    doc.font('Helvetica').fillColor('#1F1112').text(serviceDescription, { align: 'left' });

    // 3. Financials
    sectionTitle('3. Condiciones Económicas (MXN)');
    row('Precio total pactado', formatMoneyMXN(totalAmount));
    row('Anticipo requerido', formatMoneyMXN(depositAmount));
    row('Saldo restante', formatMoneyMXN(balanceAmount));
    row('Comisión comercial FESTIVA (10%)', `${formatMoneyMXN(commissionAmount)} (tasa fija 0.10)`);

    // 4. Obligations
    sectionTitle('4. Condiciones de Contratación, Obligaciones y Responsabilidades');
    doc.font('Helvetica').fontSize(9).fillColor('#1F1112').text(termsAndObligations, { lineGap: 2 });

    // 5. Cancellation Policy + Split Result if cancelled
    sectionTitle('5. Política de Cancelación Vigente y Modelo Dividido');
    doc.font('Helvetica').fontSize(9).fillColor('#1F1112').text(cancellationPolicySummary, { lineGap: 2 });

    if (contract.status === 'cancelled' && typeof contract.splitClientRefund === 'number') {
      doc.moveDown(0.4);
      doc.font('Helvetica-Bold').fillColor('#B91C1C').text('Liquidación Registrada por Cancelación:');
      doc.font('Helvetica').fillColor('#0B0B0D');
      row('Tramo aplicado', contract.splitPolicyTier || 'Política activa FESTIVA');
      row('Cancelado por', contract.cancelledByRole === 'provider' ? 'Proveedor' : contract.cancelledByRole === 'admin' ? 'Administración' : 'Cliente');
      row('Motivo', contract.cancellationReason || 'No especificado');
      row('Monto para Cliente (Reembolso)', formatMoneyMXN(contract.splitClientRefund || 0));
      row('Monto para Proveedor', formatMoneyMXN(contract.splitProviderPayout || 0));
      row('Monto para Plataforma FESTIVA (10% sobre cargo retenido)', formatMoneyMXN(contract.splitPlatformFee || 0));
    }

    // 6. Legal Notice
    sectionTitle('6. Marco Legal Aplicable en México y Formalidad');
    doc.font('Helvetica').fontSize(8.8).fillColor('#0B0B0D').text(contract.legalNotice || MEXICAN_LEGAL_COMPLIANCE_NOTICE, { lineGap: 2 });
    if (contract.advancedSignatureOption) {
      doc.moveDown(0.2);
      row('Referencia adicional (e.firma / FIEL / certificado)', contract.advancedSignatureOption);
    }

    // 7. Integrity & Electronic Acceptances
    sectionTitle('7. Integridad SHA-256 y Constancias de Aceptación Electrónica');
    doc.font('Courier').fontSize(8).fillColor('#0B0B0D').text(`SHA-256 del documento (v${versionNumber}): ${sha256}`);
    doc.font('Helvetica').fontSize(9).moveDown(0.35);

    const versionAcceptances = acceptances.filter((a) => a.versionNumber === versionNumber);
    if (versionAcceptances.length === 0) {
      doc.fillColor('#777982').text('Aún no se registran aceptaciones electrónicas para esta versión.');
    } else {
      for (const acc of versionAcceptances) {
        if (doc.y > 690) doc.addPage();
        doc.font('Helvetica-Bold').fillColor('#0B0B0D').text(
          `Aceptación ${acc.partyRole === 'client' ? 'del Cliente' : 'del Proveedor'} — ${acc.acceptedByName}`
        );
        doc.font('Helvetica').fontSize(8.5).fillColor('#374151').text(
          `UID: ${acc.acceptedByUid} · Correo: ${acc.acceptedByEmail} · Fecha/Hora UTC: ${acc.acceptedAtIso}`
        );
        doc.font('Courier').fontSize(7.5).fillColor('#374151').text(
          `Versión: v${acc.versionNumber} · SHA-256 aceptado: ${acc.documentSha256}`
        );
        if (acc.advancedSignatureRef) {
          doc.font('Helvetica').fontSize(8).text(`Referencia firma avanzada: ${acc.advancedSignatureRef}`);
        }
        doc.moveDown(0.35);
      }
    }

    doc.end();
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Ruta API no encontrada' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`FESTIVA server listening on http://0.0.0.0:${PORT}`);
  });
}

const isDirectServerRun =
  typeof process.argv[1] === 'string' && /server\.(ts|js|mjs|cjs)$/.test(process.argv[1]);

if (isDirectServerRun) {
  startServer().catch((err) => {
    console.error('Failed to start FESTIVA server:', err);
    process.exit(1);
  });
}
