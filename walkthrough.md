# Security Summary

**Reviewed Files**: 48
**Issues Resolved**: 0

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & AI Calls | `server.ts` | Gemini API requests and Mercado Pago credentials stay on the server reading `process.env`; browser clients never receive private tokens or secrets. |
| Server-Authoritative Payments | `server/paymentEngine.ts` | Checkout amounts, currency (`MXN`), contract state eligibility, webhook HMAC signatures, idempotent payment application, and 10% platform commission splits are computed and enforced server-side. |
| Refunds & Admin Privileges | `server/paymentEngine.ts` | Refund execution verifies Firebase ID tokens, requires `email_verified`, checks `super_admin` privileges against server claims and `/admins/{uid}`, and enforces per-contract refund locks. |
| Digital Contract Integrity | `server/contractSeal.ts` | Canonical contract text and acceptance events are sealed with server-side HMAC-SHA256 signatures and strict timing-safe verification. |
| Firestore Access Control | `firestore.rules` | Enforces verified-user checks, strict field allowlists (`hasOnly`), server-timestamp matching, owner isolation on `/users` and `/notifications`, contract party isolation, and append-only immutability for `contractVersions`, `contractAcceptances`, and `contractEvents`. |
| File Upload Validation | `storage.rules` | Restricts uploads to authenticated verified users on the target bucket, validates path segment IDs and filenames, enforces `image/jpeg`, `image/png`, and `image/webp` up to 5 MB, and binds deletion/updates to `ownerUid`. |
| Duplicate Action & Race Guards | `src/components/QuotesHub.tsx`, `src/components/ContractsHub.tsx`, `src/components/EventOrganizer.tsx`, `src/components/ProviderPortal.tsx`, `src/components/AdminPanel.tsx` | In-flight state locks and disabled action controls prevent double submissions, duplicate orders/payments, repeated expired-quote deletions, and orphaned child subcollections on admin deletes. |
| Safe Rendering | `src/components/` | React JSX bindings are used across UI views without raw HTML injection sinks (`dangerouslySetInnerHTML`) or client `eval`. |
