# Provider Vault server migration gates

Status: implementation contract / not production acceptance  
Date: 18 December 2026 (Asia/Jakarta)  
Canonical repository: `bowoheru37-crypto/MungilEngine`

## Current source findings

The current `main` implementation is not yet a server-owned Provider Vault:

- `src/engine/firebaseClient.ts` implements `createFirestoreUserProviderVaultTransport()` with browser Firebase SDK `getDoc`, `setDoc`, and `deleteDoc` against `userProviderKeys/{uid}`.
- `firestore.rules` still grants owner-scoped direct access to `userProviderKeys/{userId}`. This is a legacy compatibility path and must not be removed before migration/read-back acceptance.
- `server.ts` accepts raw provider-key JSON through `x-mungil-provider-keys` in `getRequestProviderEnv()`. This is an existing credential transport, not the encrypted Provider Vault.
- `requireBrowserOrApiToken` authenticates browser requests through the MCP OAuth session cookie, or falls back to the privileged server API bearer. It does not currently verify Firebase ID tokens.
- PR #463 contains the Firebase RS256/JWKS verifier and AES-GCM envelope foundation, but neither is wired into the server request path or a Firestore data plane.
- The legacy `lmStudioApiToken` field must remain in the encrypted compatibility allowlist during migration. This does not restore the retired LM Studio SDK or provider adapter.

## Required architecture before route integration

1. **Identity boundary**
   - Add a dedicated Firebase identity middleware for Provider Vault routes; do not silently broaden every existing API route.
   - Accept only a bounded Bearer Firebase ID token, verify RS256 signature against Google's Secure Token JWKS, and bind issuer/audience to the configured Firebase project.
   - Add an explicit revocation/disabled-account check. A valid JWT signature and unexpired `exp` do not prove that the account/session has not been revoked.
   - Fail closed if JWKS, revocation lookup, or identity configuration is unavailable.
   - Store only the verified UID in request-local principal state. Never accept an owner UID from request body, query, or arbitrary header.
   - Keep the privileged `MUNGIL_API_TOKEN` service principal separate; it must not become a browser-user identity shortcut.

2. **Server-owned Firestore data plane**
   - Use a server credential with least-privilege access to the configured Firebase project/database (Cloud Run workload identity/ADC; a separately managed server credential for Vercel).
   - Do not forward the browser Firebase ID token as the server's Firestore credential: that would continue to enforce user-level rules and would not create a server-owned data plane.
   - Do not expose service credentials, keyring material, ciphertext internals, or provider plaintext to browser responses.
   - Confirm project ID, database ID, service-account identity, IAM scope, and deployment secret provisioning before enabling writes.

3. **Encrypted document contract**
   - Bind AES-256-GCM AAD to the verified UID, fixed document identity, envelope version, and key ID.
   - Store only the encrypted envelope plus non-secret schema/version/timestamp metadata.
   - Keep key material server-only; support key rotation and explicit active-key selection.
   - Reject unknown envelope versions, unknown key IDs, malformed base64, oversized documents, and authentication-tag failures.
   - Do not log tokens, provider keys, plaintext vault values, ciphertext payloads, or authorization headers.

4. **API behavior**
   - Provide owner-scoped GET/PUT/DELETE routes with no-store responses, bounded JSON bodies, per-user/IP rate limits, and generic error messages.
   - Derive document UID exclusively from verified middleware state.
   - Validate and normalize the complete provider-key schema before encryption. Preserve `lmStudioApiToken` for legacy encrypted read-back.
   - Do not allow an API-token service principal to impersonate an arbitrary user unless a separately authorized administrative workflow is explicitly designed and audited.

## Migration protocol — no destructive cutover

1. Read the legacy owner document using a server-controlled migration path.
2. Validate and normalize every supported field without silently dropping legacy values.
3. Encrypt the normalized record and write a versioned envelope to the new server-owned vault document.
4. Read the new envelope back from Firestore and decrypt it using the active keyring.
5. Compare normalized values field-by-field, including `lmStudioApiToken`; compare only in memory and never log plaintext.
6. Record migration state, source version, target version, timestamp, and a non-secret integrity marker. Make retries idempotent.
7. Keep the old document and old browser transport available during a bounded rollback window.
8. Test restore/rollback and concurrent updates before switching the client transport.
9. Only after measured migration coverage and successful read-back should the client use the new API by default.
10. Remove direct browser Firestore access and tighten `firestore.rules` in a separate, reviewed rollout after rollback acceptance.

## Required tests and acceptance evidence

- Valid Firebase identity; invalid signature; wrong issuer/audience; expired/future token; malformed claims; unknown signing key.
- Revoked token, disabled user, stale authentication, revocation-service outage, JWKS outage, and malformed JWKS all fail closed.
- Missing/invalid server credential fails closed; no fallback to browser Firestore writes.
- User A cannot read, update, delete, migrate, or infer User B's vault, even by changing UID path/body/header.
- AES-GCM tampering, wrong UID AAD, wrong document AAD, unknown key ID, rotation, and round-trip tests.
- Migration idempotency, interrupted writes, duplicate requests, concurrent updates, legacy field preservation, read-back equality, and rollback.
- Verify responses, logs, diagnostics, and errors contain no provider secrets or key material.
- Validate both canonical Vercel and Cloud Run deployment credential paths independently.
- Run focused unit/integration tests and exact-head CI; production deployment and live multi-instance evidence are separate release gates.

## Explicitly prohibited before acceptance

- Do not delete `userProviderKeys/{uid}` legacy documents.
- Do not remove the `lmStudioApiToken` encrypted compatibility field.
- Do not disable the old browser transport or tighten its Firestore rule before migration/read-back and rollback pass.
- Do not claim Firebase revocation protection from JWT signature/expiry validation alone.
- Do not mark Provider Vault, issue #110, or production release complete based on crypto unit tests or container smoke tests alone.

## Current disposition

PR #463 (latest-mainline replacement for superseded PRs #458 and #462) remains Draft. Its crypto and Firebase token verifier are foundations only. Server middleware, revocation lookup, server-owned Firestore transport, key provisioning, migration/read-back, browser transport removal, and staged Firestore rules rollout remain unimplemented. Issue #110 remains a production blocker; release remains HOLD.
