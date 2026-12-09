export type AccountType = 'client' | 'provider' | 'both';
export type EventStatus = 'planning' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled';
export type InviteTheme = 'editorial' | 'jardin' | 'nocturno' | 'clasico';
export type TaskPhase = 'checklist' | 'timeline';
export type TaskPriority = 'alta' | 'media' | 'baja';
export type ExpenseStatus = 'pending' | 'deposit_paid' | 'paid' | 'cancelled';
export type GuestRsvpStatus = 'pending' | 'confirmed' | 'declined';
export type ProviderApprovalStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type QuoteStatus = 'requested' | 'quoted' | 'accepted' | 'rejected' | 'hired' | 'cancelled';
export type TransactionType = 'deposit' | 'partial' | 'final' | 'refund_request';
export type TransactionMethod = 'bank_transfer' | 'card_gateway_pending' | 'cash';
export type TransactionStatus = 'pending' | 'recorded' | 'verified' | 'cancelled';

export const VALIDATION_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  NAME_MAX: 140,
  CITY_MAX: 80,
  LOCATION_MAX: 180,
  DESCRIPTION_MAX: 1500,
  NOTES_MAX: 1000,
  GUEST_NAME_MAX: 120,
  PHONE_MAX: 30,
  EMAIL_MAX: 160,
} as const;

export const EVENT_CATEGORIES = [
  'Bodas',
  'XV años',
  'Cumpleaños',
  'Graduaciones',
  'Bautizos',
  'Baby showers',
  'Despedidas',
  'Eventos empresariales',
  'Fiestas privadas',
  'Conciertos',
  'Eventos sociales',
  'Otro tipo de celebración',
] as const;

export interface MarketplaceCategory {
  id: string;
  slug: string;
  name: string;
  active: boolean;
  order: number;
}

export const DEFAULT_MARKETPLACE_CATEGORIES: MarketplaceCategory[] = [
  { id: 'salones-jardines', slug: 'salones-jardines', name: 'Salones y jardines', active: true, order: 1 },
  { id: 'banquetes-catering', slug: 'banquetes-catering', name: 'Banquetes y catering', active: true, order: 2 },
  { id: 'barras-bartenders', slug: 'barras-bartenders', name: 'Barras móviles y bartenders', active: true, order: 3 },
  { id: 'decoracion', slug: 'decoracion', name: 'Decoración', active: true, order: 4 },
  { id: 'fotografia-video', slug: 'fotografia-video', name: 'Fotografía y video', active: true, order: 5 },
  { id: 'djs-musica', slug: 'djs-musica', name: 'DJs y música', active: true, order: 6 },
  { id: 'grupos-musicales', slug: 'grupos-musicales', name: 'Grupos musicales', active: true, order: 7 },
  { id: 'mesas-mobiliario', slug: 'mesas-mobiliario', name: 'Mesas y mobiliario', active: true, order: 8 },
  { id: 'inflables-entretenimiento', slug: 'inflables-entretenimiento', name: 'Inflables y entretenimiento', active: true, order: 9 },
  { id: 'pasteles-reposteria', slug: 'pasteles-reposteria', name: 'Pasteles y repostería', active: true, order: 10 },
  { id: 'floristas', slug: 'floristas', name: 'Floristas', active: true, order: 11 },
  { id: 'invitaciones', slug: 'invitaciones', name: 'Invitaciones', active: true, order: 12 },
  { id: 'iluminacion-sonido', slug: 'iluminacion-sonido', name: 'Iluminación y sonido', active: true, order: 13 },
  { id: 'meseros', slug: 'meseros', name: 'Meseros', active: true, order: 14 },
  { id: 'transporte', slug: 'transporte', name: 'Transporte', active: true, order: 15 },
  { id: 'seguridad', slug: 'seguridad', name: 'Seguridad', active: true, order: 16 },
  { id: 'servicios-adicionales', slug: 'servicios-adicionales', name: 'Servicios adicionales', active: true, order: 17 },
];

export const CURATED_COVERS = [
  {
    id: 'garden',
    label: 'Jardín al atardecer',
    url: '/src/assets/images/festiva_hero_garden_1795774237814.jpg',
  },
  {
    id: 'hacienda',
    label: 'Hacienda colonial',
    url: '/src/assets/images/festiva_salon_hacienda_1795774237978.jpg',
  },
  {
    id: 'banquet',
    label: 'Mesa y banquete',
    url: '/src/assets/images/festiva_banquet_table_1795774238632.jpg',
  },
  {
    id: 'music',
    label: 'Música e iluminación',
    url: '/src/assets/images/festiva_music_lights_1795774239407.jpg',
  },
  {
    id: 'cake',
    label: 'Repostería y flores',
    url: '/src/assets/images/festiva_cake_floral_1795774239135.jpg',
  },
] as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  city?: string;
  state?: string;
  accountType: AccountType;
  photoURL?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FestivaEvent {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  date: string;
  time?: string;
  location: string;
  city?: string;
  estimatedGuests: number;
  budget: number;
  description?: string;
  coverImage?: string;
  status: EventStatus;
  inviteTheme?: InviteTheme;
  inviteMessage?: string;
  rsvpEnabled?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EventTask {
  id: string;
  ownerId: string;
  eventId: string;
  title: string;
  dueDate?: string;
  timeSlot?: string;
  phase: TaskPhase;
  priority: TaskPriority;
  completed: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EventExpense {
  id: string;
  ownerId: string;
  eventId: string;
  concept: string;
  category: string;
  providerName?: string;
  totalAmount: number;
  paidAmount: number;
  status: ExpenseStatus;
  dueDate?: string;
  paymentMethod?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EventGuest {
  id: string;
  ownerId: string;
  eventId: string;
  fullName: string;
  phone?: string;
  groupName?: string;
  rsvpStatus: GuestRsvpStatus;
  companions: number;
  tableId?: string;
  tableName?: string;
  checkedIn: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EventTable {
  id: string;
  ownerId: string;
  eventId: string;
  name: string;
  capacity: number;
  zone?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ListingPricingType = 'fixed' | 'from' | 'custom_quote';
export type ListingBillingUnit = 'evento' | 'persona' | 'hora' | 'pieza' | 'paquete' | 'dia';
export type ListingAvailability = 'available' | 'limited' | 'by_appointment' | 'unavailable';
export type ListingStatus = 'draft' | 'pending' | 'published' | 'paused' | 'rejected';

export interface ProviderPackage {
  name: string;
  price: number;
  description: string;
  includes: string;
}

export interface ProviderProfile {
  id: string;
  ownerId: string;
  businessName: string;
  categoryId: string;
  description: string;
  city: string;
  state: string;
  addressArea?: string;
  priceFrom: number;
  currency: 'MXN';
  coverImage?: string;
  services?: string[];
  packages?: ProviderPackage[];
  blockedDates?: string[];
  availabilityNotes?: string;
  contactPhone?: string;
  contactEmail?: string;
  whatsapp?: string;
  approvalStatus: ProviderApprovalStatus;
  isFeatured: boolean;
  isDemo: boolean;
  ratingAvg: number;
  reviewCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProviderReview {
  id: string;
  providerId: string;
  authorId: string;
  authorName: string;
  rating: number;
  comment: string;
  moderationStatus: 'visible' | 'hidden';
  createdAt?: unknown;
}

export interface ProviderPhoto {
  id: string;
  providerId: string;
  ownerId: string;
  categoryId?: string;
  title: string;
  description?: string;
  price?: number;
  imageUrl: string;
  moderationStatus: 'visible' | 'hidden';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProviderListing {
  id: string;
  listingId: string;
  providerId: string;
  ownerId: string;
  providerName: string;
  providerApproved: boolean;
  providerVerified: boolean;
  title: string;
  description: string;
  category: string;
  subcategory: string;
  keywords?: string[];
  images: string[];
  storagePaths?: string[];
  pricingType: ListingPricingType;
  price: number;
  billingUnit: ListingBillingUnit;
  currency: 'MXN';
  location: string;
  state: string;
  serviceAreas: string[];
  eventTypes: string[];
  availability: ListingAvailability;
  availabilityNotes?: string;
  contractConditions?: string;
  status: ListingStatus;
  rejectionReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Quote {
  id: string;
  eventId: string;
  eventName: string;
  eventDate?: string;
  eventLocation?: string;
  estimatedGuests?: number;
  clientId: string;
  clientName: string;
  providerId: string;
  providerOwnerId: string;
  providerName: string;
  serviceCategory?: string;
  requestedPackage?: string;
  requestNotes: string;
  proposedAmount?: number;
  depositRequired?: number;
  proposalDetails?: string;
  validUntil?: string;
  status: QuoteStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DigitalInvitation {
  id: string;
  eventId: string;
  ownerId: string;
  eventName: string;
  category?: string;
  date: string;
  time?: string;
  location: string;
  hostName?: string;
  inviteTheme: InviteTheme;
  inviteMessage?: string;
  rsvpEnabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InvitationRsvp {
  id: string;
  invitationId: string;
  ownerId: string;
  guestName: string;
  phone?: string;
  attending: boolean;
  companions: number;
  message?: string;
  createdAt?: unknown;
}

export interface FestivaTransaction {
  id: string;
  ownerId: string;
  eventId: string;
  quoteId?: string;
  contractId?: string;
  providerName?: string;
  amount: number;
  currency: 'MXN';
  type: TransactionType;
  method: TransactionMethod;
  reference?: string;
  status: TransactionStatus;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: 'quote' | 'contract' | 'rsvp' | 'payment' | 'system' | 'admin';
  read: boolean;
  linkTab?: string;
  contractId?: string;
  quoteId?: string;
  createdAt?: unknown;
}

export type ContractStatus =
  | 'draft'
  | 'pending_provider'
  | 'pending_client'
  | 'formalized'
  | 'modified'
  | 'cancelled'
  | 'completed'
  | 'disputed';

export type ContractPartyRole = 'client' | 'provider';

export type ContractEventType =
  | 'generated'
  | 'sent'
  | 'client_accepted'
  | 'provider_accepted'
  | 'formalized'
  | 'amended'
  | 'cancelled'
  | 'completed'
  | 'disputed'
  | 'pdf_downloaded'
  | 'integrity_verified';

export interface ContractRecord {
  id: string;
  folio: string;
  quoteId: string;
  eventId: string;
  clientId: string;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  providerId: string;
  providerOwnerId: string;
  providerBusinessName: string;
  providerEmail?: string;
  providerPhone?: string;
  providerCity?: string;
  serviceCategory: string;
  serviceDescription: string;
  eventName: string;
  eventDate: string;
  eventTime?: string;
  eventLocation: string;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  currency: 'MXN';
  commissionRate: number;
  commissionAmount: number;
  cancellationPolicySummary: string;
  termsAndObligations: string;
  legalNotice: string;
  currentVersion: number;
  currentVersionId: string;
  currentSha256: string;
  integritySeal: string;
  status: ContractStatus;
  clientAcceptedVersion: number;
  providerAcceptedVersion: number;
  clientAcceptedAtIso?: string;
  providerAcceptedAtIso?: string;
  formalizedAtIso?: string;
  cancellationReason?: string;
  cancelledByRole?: '' | 'client' | 'provider' | 'admin';
  splitClientRefund?: number;
  splitProviderPayout?: number;
  splitPlatformFee?: number;
  splitPolicyTier?: string;
  cancellationAuthority?: 'server';
  cancellationPolicyVersion?: string;
  cancellationCalculatedAtIso?: string;
  cancellationBasePaidAmount?: number;
  cancellationMutualForceMajeure?: boolean;
  cancelledByUid?: string;
  refundExecuted?: boolean;
  refundExecutionPending?: boolean;
  refundExecutedAt?: string;
  mercadoPagoRefundId?: string;
  refundedAmountTotal?: number;
  refundAuthorizedByEmail?: string;
  refundAuthorizedByUid?: string;
  paidAmount?: number;
  pendingBalance?: number;
  paymentStatus?: string;
  lastPaymentUpdate?: string;
  mercadoPagoPaymentId?: string;
  lastVerifiedAmount?: number;
  commissionInformativeAmount?: number;
  commissionEarnedAmount?: number;
  activePaymentId?: string;
  activePaymentType?: PaymentType | '';
  activePaymentAmount?: number;
  activePaymentAttempt?: number;
  activePaymentNonce?: string;
  activePaymentLockUntil?: string;
  nextPaymentAttemptSeq?: number;
  financialIncident?: boolean;
  financialIncidentStatus?: string;
  financialIncidentReason?: string;
  financialIncidentPaymentId?: string;
  financialIncidentUpdatedAt?: string;
  disputeReason?: string;
  advancedSignatureOption?: string;
  generatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PaymentType = 'deposit' | 'partial' | 'final';

export type PaymentStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded'
  | 'under_review';

export interface PaymentRecord {
  id: string;
  paymentId: string;
  contractId: string;
  contractFolio: string;
  quoteId: string;
  eventId: string;
  clientId: string;
  providerId: string;
  providerOwnerId: string;
  paymentType: PaymentType;
  attemptNumber?: number;
  attemptNonce?: string;
  preferenceState?: 'creating' | 'ready' | 'failed';
  creationLockUntil?: string;
  expectedAmount: number;
  verifiedAmount?: number;
  refundedAmount?: number;
  commissionRate: number;
  commissionAmount: number;
  refundedCommissionAmount?: number;
  netCommissionEarned?: number;
  providerNetAmount: number;
  currency: 'MXN';
  paymentStatus: PaymentStatus;
  appliedToContract: boolean;
  refundAppliedAmount?: number;
  mercadoPagoPreferenceId?: string;
  mercadoPagoPaymentId?: string;
  initPoint?: string;
  sandboxInitPoint?: string;
  externalReference: string;
  idempotencyKey: string;
  anomalyReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  verifiedAt?: string;
}

export type RefundIntentStatus =
  | 'pending_gateway'
  | 'reconciled'
  | 'failed';

export interface RefundIntentRecord {
  id: string;
  refundIntentId: string;
  contractId: string;
  internalPaymentId: string;
  mercadoPagoPaymentId: string;
  amount: number;
  currency: 'MXN';
  idempotencyKey: string;
  status: RefundIntentStatus;
  baselineRefundedAmountOnMp: number;
  baselineRefundIds: string[];
  mercadoPagoRefundId?: string;
  mercadoPagoRefundStatus?: string;
  reason?: string;
  adminUid: string;
  adminEmail: string;
  lastError?: string;
  createdAtIso: string;
  updatedAtIso: string;
  reconciledAtIso?: string;
}

export interface ContractVersion {
  id: string;
  contractId: string;
  folio: string;
  versionNumber: number;
  clientId: string;
  providerOwnerId: string;
  createdByUid: string;
  createdByRole: 'client' | 'provider' | 'admin';
  changeSummary: string;
  canonicalText: string;
  documentSha256: string;
  integritySeal: string;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  commissionRate: number;
  commissionAmount: number;
  serviceDescription: string;
  eventDate: string;
  eventTime?: string;
  eventLocation: string;
  cancellationPolicySummary: string;
  termsAndObligations: string;
  advancedSignatureOption?: string;
  generatedAtIso: string;
  createdAt?: unknown;
}

export interface ContractAcceptance {
  id: string;
  contractId: string;
  versionId: string;
  versionNumber: number;
  clientId: string;
  providerOwnerId: string;
  partyRole: ContractPartyRole;
  acceptedByUid: string;
  acceptedByName: string;
  acceptedByEmail: string;
  checkboxConfirmed: boolean;
  expressConsentConfirmed: boolean;
  documentSha256: string;
  evidenceSeal: string;
  advancedSignatureRef?: string;
  legalDisclaimerAck?: boolean;
  acceptedAtIso: string;
  acceptedAt?: unknown;
}

export interface ContractEvent {
  id: string;
  contractId: string;
  folio: string;
  clientId: string;
  providerOwnerId: string;
  versionNumber: number;
  eventType: ContractEventType;
  actorUid: string;
  actorRole: 'client' | 'provider' | 'admin' | 'system';
  actorName: string;
  summary: string;
  documentSha256: string;
  createdAt?: unknown;
}

export interface CancellationSplitResult {
  amountCovered: number;
  daysBeforeEvent: number;
  cancelledByRole: 'client' | 'provider' | 'admin';
  mutualForceMajeure: boolean;
  commissionRate: number;
  splitClientRefund: number;
  splitProviderPayout: number;
  splitPlatformFee: number;
  splitPolicyTier: string;
}

export interface ModerationReport {
  id: string;
  reporterId: string;
  targetType: 'provider' | 'review' | 'other';
  targetId: string;
  reason: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminLogEntry {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetPath?: string;
  details?: string;
  createdAt?: unknown;
}

export const OPERATING_ZONE = {
  city: 'Acámbaro',
  state: 'Guanajuato',
  label: 'Acámbaro, Guanajuato',
} as const;

export function formatMXN(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatDateEs(dateStr?: string): string {
  if (!dateStr) return 'Por definir';
  const parsed = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export function getCategoryName(categoryId: string, categories: MarketplaceCategory[] = DEFAULT_MARKETPLACE_CATEGORIES): string {
  return categories.find((c) => c.slug === categoryId || c.id === categoryId)?.name || categoryId;
}

export function mergeMarketplaceCategories(remoteCategories: MarketplaceCategory[] = []): MarketplaceCategory[] {
  const bySlug = new Map<string, MarketplaceCategory>();
  for (const def of DEFAULT_MARKETPLACE_CATEGORIES) {
    bySlug.set(def.slug, def);
  }
  for (const remote of remoteCategories) {
    const key = remote.slug || remote.id;
    if (key) {
      bySlug.set(key, { ...remote, slug: key, id: remote.id || key });
    }
  }
  return Array.from(bySlug.values()).sort((a, b) => a.order - b.order);
}
