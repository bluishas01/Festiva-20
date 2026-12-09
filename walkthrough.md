# Security Summary

**Reviewed Files**: 26  
**Issues Resolved**: 14

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Client-Supplied Payment Amount & Title | `server.ts` / `server/paymentEngine.ts` | 339 / 378 | The checkout preference route accepted `amount`, `title`, and a caller-supplied `quoteId` directly from the browser. | High | Fixed | Removed client price/title trust; the server reads the formalized contract in Firestore, verifies `clientId === req.user.uid`, and computes `expectedAmount` and `commissionRate` (`0.10`). |
| Wrong Identifier Binding in Organizer Checkout | `src/components/EventOrganizer.tsx` | 797 | Online card checkout previously sent `selectedEvent.id` as `quoteId` without linking to a formalized contract. | High | Fixed | Bound online checkout strictly to formalized contracts with remaining balance (`contractId`, `paymentType`) and verified server reconciliation status on return URL load. |
| Webhook Signature Verification & Fail-Open Risk | `server/paymentEngine.ts` | 135 / 556 | Webhook processing lacked fail-closed enforcement across all paths when the signing secret or HMAC signature headers were absent or malformed. | High | Fixed | Added mandatory `x-signature` + `x-request-id` HMAC-SHA256 verification using `crypto.timingSafeEqual`, rejecting missing secrets with HTTP 401/500 before calling external APIs. |
| Missing Cross-Check Before Crediting Contract | `server/paymentEngine.ts` | 727 | An approved gateway status alone could have credited a contract without confirming currency, amount, external reference, metadata, or collector identity. | High | Fixed | Cross-checks `currency_id === 'MXN'`, `transaction_amount`, `external_reference`, metadata, optional `MERCADOPAGO_COLLECTOR_ID`, and contract eligibility; mismatches flag `under_review` without crediting balances. |
| Duplicate Webhooks & Concurrent Race Conditions | `server/paymentEngine.ts` | 642 | Simultaneous or replayed webhook deliveries could apply a payment twice to `paidAmount` and `transactions`. | High | Fixed | External gateway lookup runs outside the Firestore transaction, while reconciliation, `webhookEvents` idempotency markers, and `appliedToContract` checks run atomically inside `runTransaction`. |
| Unbounded Refund Replay & Missing Ownership Validation | `server/paymentEngine.ts` | 1047 | Refund execution lacked atomic concurrency reservation and cross-checking that the Mercado Pago payment actually belonged to the target cancelled contract. | High | Fixed | Added atomic `refundExecutionPending` reservation, `splitClientRefund` upper-bound check, Mercado Pago payment-to-contract verification, deterministic idempotency keys, and admin audit logging. |
| Client-Side Ledger & Payment Field Forgery | `firestore.rules` | 964 / 1299 | Security rules allowed clients to update or create `transactions` with gateway/verified states and omitted schema locks on `/payments`, `/webhookEvents`, and `/auditLogs`. | High | Fixed | Locked `/payments`, `/webhookEvents`, and `/auditLogs` against client writes, blocked client creation of `verified` or gateway transactions, and blocked non-admin edits to server-managed contract payment/refund fields. |
| Unverified Email & Unbounded AI Prompt Payloads | `server.ts` | 181, 694, 765 | AI chat and planning routes did not check `email_verified` and interpolated unbounded serialized `eventContext` / `providersContext` payloads directly into system prompts. | Medium | Fixed | Added `requireVerifiedEmail` middleware (`403` unless verified) and `boundJsonForPrompt` truncation/capping (4,000 chars for event context; max 15 providers / 6,000 chars). |
| Unvalidated `Host` Header Fallback & Admin Role Drift | `server.ts` | 676, 1087 | When `APP_URL` was unset, `getAppBaseUrl` trusted raw `Host` headers, and `/api/contracts/cancel` only checked custom claim `super_admin` instead of also checking `/admins/{uid}`. | Medium | Fixed | Validated `req.get('host')` against `/^[a-zA-Z0-9.-]+(:\d{1,5})?$/` with localhost fallback, enabled `X-Content-Type-Options`/`Referrer-Policy` headers (without blocking iframe embeds), and aligned `/api/contracts/cancel` admin resolution with `/admins/{uid}`. |
| Cross-User Storage Overwrite & Delete Exposure | `storage.rules` / `src/lib/marketplaceService.ts` | 41 / 224 | Uploaded listing and profile assets lacked an `ownerUid` ownership check across `update` and `delete` operations in Storage rules. | Medium | Fixed | Stamped `ownerUid` into `customMetadata` in `uploadListingImage` and split Storage `create`, `update`, and `delete` rules to enforce `matchesUploaderOwnerOnWrite()` and `matchesExistingOwner()` when `ownerUid` is present. |
| CSV Formula Injection on Public RSVP Exports | `src/components/EventOrganizer.tsx` | 629 | Public guest RSVP names, notes, and table fields exported straight into CSV could trigger spreadsheet formula execution (`=`, `+`, `-`, `@`). | Medium | Fixed | Added `csvCell` neutralization prefixing leading `=`, `+`, `-`, `@`, `\t`, and `\r` characters with a leading apostrophe inside quoted cells. |
| Unchecked Checkout Redirect Protocol | `src/components/EventOrganizer.tsx` | 812 | Payment redirect assigned `window.location.href` directly from `initPoint || sandboxInitPoint` without verifying the URL scheme. | Low | Fixed | Parsed the returned checkout URL via `new URL(...)` and verified `protocol === 'https:'` before navigating. |
| Unsanitized Phone URI Scheme & Stored Account Type Drift | `src/components/MarketplaceView.tsx` / `src/context/AuthContext.tsx` | 989 / 69 | `tel:` links passed raw provider phone strings, and `AuthContext` accepted arbitrary stored `festiva_pending_accountType` values or threw raw internal errors during profile sync. | Low | Fixed | Sanitized `tel:` phone characters (`[^0-9+\-\s()]`), validated `accountType` against `'client' | 'provider' | 'both'`, and replaced raw JSON throws with clean logs and user-facing errors. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Credentials & Secrets | `server.ts`, `.env.example` | Mercado Pago tokens, webhook secrets, collector IDs, contract HMAC secrets, and `GEMINI_API_KEY` load strictly from server `process.env` and are never shipped to browser bundles. |
| Official 10% Commission Policy | `src/lib/contractEngine.ts`, `server/paymentEngine.ts`, `firestore.rules` | `FESTIVA_COMMISSION_RATE = 0.10` is validated consistently across calculations, contracts, security rules, and payment records without double-charging across deposit, settlement, and refund events. |
| Redirect Non-Confirmation | `server.ts`, `src/components/EventOrganizer.tsx` | Return query parameters (`?mp_return=success`) never confirm payment; the UI queries `GET /api/payments/mercado-pago/status/:paymentId` requiring caller authorization. |
| Access Control & Auth | `server.ts`, `firestore.rules`, `storage.rules` | Protected API routes, Firestore documents, and Storage assets verify Firebase ID tokens, require `email_verified === true`, enforce participant/owner checks, and restrict refunds and moderation to verified `super_admin` accounts. |
| Dependency Audit | `bun.lock` | Read-only `bun audit` checked existing dependencies (`0` direct application code vulnerabilities; `13` upstream transitive advisories remain in `firebase`/`firebase-admin` (`@grpc/grpc-js`, `websocket-driver`), `eslint`, `vite-plugin-pwa`, and `@firebase/eslint-plugin-security-rules` (`cross-spawn`, `glob`, `minimatch`)). |

## PoC Verification

### Forged Amount & Unverified Redirect Spoofing
#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Side Amount Tampering & Spoofed Return Redirect |
| Impact | High |
| Affected File | `server.ts:339`, `server/paymentEngine.ts:349`, `src/components/EventOrganizer.tsx:797` |
| Test Scenario | Authenticated caller sends `{ contractId: 'ct_boda_1', paymentType: 'deposit', amount: 1, title: 'Cobro manipulado $1 MXN' }` to `POST /api/payments/mercado-pago/preference` and navigates to `?mp_return=success&paymentId=...` without a webhook. |

#### How It Was Fixed
The backend preference endpoint ignores all browser-supplied financial fields (`amount`, `title`, `commissionRate`, `external_reference`), reads the authoritative formalized contract inside a transaction, enforces `contract.clientId === userUid`, and generates an authoritative `$3,000.00 MXN` preference. On return, the organizer dashboard queries `/api/payments/mercado-pago/status/:paymentId`, which reflects `pending` and `appliedToContract: false` until a signed webhook reconciles, and `handleRegisterPayment` verifies `https:` protocol before redirecting to checkout URLs.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/payments/mercado-pago/preference` enters handler at `server.ts:339` | Extracts only `contractId` and `paymentType`; ignores `amount` and `title` |
| 2 | `createCheckoutPreferenceForContract` validates `email_verified`, `contract.clientId === userUid`, and `status === 'formalized'` at `server/paymentEngine.ts:339-376` | Rejects mismatched callers (`403`) or invalid contract states (`409`) |
| 3 | `calculateAuthorizedPaymentAmount` derives `expectedAmount = 3000` MXN and `commissionAmount = 300` MXN at `server/paymentEngine.ts:229-313` | Server persists `/payments/{paymentId}` and sends `unit_price: 3000` to Mercado Pago |
| 4 | Return URL calls `GET /api/payments/mercado-pago/status/:paymentId` at `server.ts:404`, and `EventOrganizer.tsx:812-821` checks `https:` before checkout navigation | Returns `paymentStatus: 'pending'`, `contractPaidAmount: 0`, and blocks non-HTTPS redirect URLs |

#### Conclusion
**Fix Verified** - Verified by automated scenarios `PRUEBA 1`, `PRUEBA 2`, `PRUEBA 3`, and `PRUEBA 7` in `scripts/verifyPaymentSecurity.ts`.

### Forged Webhook, Mismatched Amount & Concurrent Replay
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthenticated Webhook Injection & Race-Condition Double Credit |
| Impact | High |
| Affected File | `server/paymentEngine.ts:135`, `server/paymentEngine.ts:543`, `server/paymentEngine.ts:642` |
| Test Scenario | Attacker sends an unsigned webhook, a mismatched-currency (`10 USD`) approved notification, and 5 simultaneous `Promise.all` webhooks for payment `90011`. |

#### How It Was Fixed
The webhook handler fails closed unless `MERCADOPAGO_WEBHOOK_SECRET` and valid `x-signature`/`x-request-id` HMAC headers verify with `crypto.timingSafeEqual`, queries Mercado Pago outside the transaction, flags economic discrepancies as `under_review` without crediting balances, and reconciles approved payments inside a single atomic Firestore transaction guarded by `webhookEvents` and `appliedToContract`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unsigned or bad-HMAC request arrives at `server.ts:454` | `verifyMercadoPagoWebhookSignature` (`server/paymentEngine.ts:135-205`) rejects with HTTP `401` |
| 2 | Tampered `10 USD` payload reaches `processMercadoPagoWebhook` anomaly checks at `server/paymentEngine.ts:727-791` | Sets `paymentStatus: 'under_review'` and leaves `paidAmount` at `0` |
| 3 | 5 concurrent valid requests invoke `repo.runTransaction` at `server/paymentEngine.ts:642` | Transaction 1 credits `3000` MXN and sets `appliedToContract: true`; transactions 2–5 return `idempotent: true` |

#### Conclusion
**Fix Verified** - Verified by automated scenarios `PRUEBA 8`, `PRUEBA 9`, `PRUEBA 10`, `PRUEBA 11`, and `PRUEBA 12` in `scripts/verifyPaymentSecurity.ts`.

### Unverified AI Requests, CSV Formula Injection & Cross-User Storage Overwrites
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Email Verification Gate, Spreadsheet Formula Injection & Storage Ownership Bypass |
| Impact | Medium |
| Affected File | `server.ts:181, 694, 765`, `src/components/EventOrganizer.tsx:629`, `storage.rules:41, 70`, `src/lib/marketplaceService.ts:224` |
| Test Scenario | (1) Unverified account sends a 50 KB context payload to `POST /api/ai/chat`; (2) Public RSVP guest submits `=CMD\|'/C calc'!A0` as `fullName` and organizer exports guests CSV; (3) User B attempts to `update` or `delete` a Storage image originally uploaded by User A (`ownerUid = uid_A`). |

#### How It Was Fixed
AI endpoints enforce verified email addresses (`requireVerifiedEmail`) and bound context serialization (`boundJsonForPrompt`), guest CSV export neutralizes dangerous formula prefixes with a leading apostrophe, and Storage uploads tag `ownerUid` so `update` and `delete` rules deny non-owners.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/ai/chat` runs `requireAuth`, `requireVerifiedEmail` (`server.ts:181-187`), and `boundJsonForPrompt` (`server.ts:189-197`, `715-719`) | Unverified users receive HTTP `403`; oversized event/provider payloads truncate cleanly |
| 2 | Organizer triggers `handleExportGuestsCSV` at `src/components/EventOrganizer.tsx:627-644` | `csvCell` matches `/^[=+\-@\t\r]/` and outputs `"'=CMD|'/C calc'!A0"` |
| 3 | User B sends `update` or `delete` against `providerListings/{providerId}/{listingId}/{fileName}` where `resource.metadata.ownerUid == uid_A` | `matchesExistingOwner()` at `storage.rules:46-51` evaluates `false` and denies the write/delete |

#### Conclusion
**Fix Verified** - Verified across `server.ts`, `storage.rules`, `src/lib/marketplaceService.ts`, and `src/components/EventOrganizer.tsx`, with `tsc --noEmit --noUnusedLocals --noUnusedParameters`, `eslint firestore.rules`, `test:policy`, and `test:payments` passing with zero errors.
