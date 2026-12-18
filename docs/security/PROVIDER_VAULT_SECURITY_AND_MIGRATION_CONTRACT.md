# Provider Vault Security and Migration Contract

Status: proposed implementation contract for issue #106
Baseline: `main` at `ebb3c348c9c31bdeceea09a5d7f509932b6518d6`
Scope: existing personal AI provider credentials and routing preferences only. This document does not authorize a second provider registry, identity system, or AI pipeline.

## 1. Decision summary

### 1.1 Browser identity

Use the existing Firebase Authentication identity as the canonical owner for the app's personal Provider Vault.

- The browser obtains a short-lived Firebase ID token from the already signed-in Firebase Auth user.
- A server-only Firebase Admin verifier validates signature, issuer, audience/project, expiry, and revocation policy. The server derives the owner exclusively from the verified token's `uid`.
- Never accept `uid`, `ownerId`, email, display name, or account ID from request JSON, query parameters, or unverified headers as authorization input.
- Do not equate Firebase UID with Google OIDC `sub` or MCP OAuth `session.user.sub`.
- Existing MCP OAuth remains the identity boundary for MCP protocol clients. Browser app API calls that need a user vault must carry a Firebase ID token and use a principal derived from that token. Service-to-service calls continue to use the existing server API token and must not read or mutate a personal vault unless a separate explicit service authorization contract is added.

This preserves the identity that already owns `/userProviderKeys/{uid}` and avoids a speculative account-link migration. It also means the browser API authentication middleware needs a carefully scoped Firebase-token path; do not silently convert MCP OAuth sessions into Firebase users.

### 1.2 Server-side vault storage

Keep Firestore as the durable record store for the first migration, but move all provider-vault reads and writes behind the server.

- Server uses Firebase Admin SDK with Application Default Credentials where available (Cloud Run service identity); other deployments must provide a server-only service-account credential through the hosting platform's secret facility.
- Store only an authenticated-encryption envelope for provider secrets. Use AES-256-GCM with a random 96-bit IV for each encryption operation.
- Encryption key is a dedicated server-only secret, separate from `MUNGIL_OAUTH_ENCRYPTION_KEY`. Contract name: `MUNGIL_PROVIDER_VAULT_KEYRING`, a versioned keyring containing one active key ID and 32-byte base64 keys. Never expose it as a Vite/browser `VITE_*` variable.
- Authenticated additional data (AAD) must bind at minimum: schema version, Firebase UID, document identity, and key ID. Reject ciphertext with a mismatched owner, schema, key ID, IV, tag, or authentication tag.
- Firestore document may contain non-secret routing preferences and envelope metadata, but never plaintext credentials. Never return ciphertext, key IDs, or decrypted credentials in ordinary GET responses.
- GET returns only presence metadata (configured provider identifiers, booleans, and timestamps), not secret values. Secret replacement is explicit; blank fields mean “leave unchanged” only if the API contract explicitly states so. Deletion is an explicit operation.
- Decrypted secrets exist only in server memory for the duration of a provider operation. Redact them from logs, traces, errors, analytics, and diagnostics.

### 1.3 Existing AI request path

Remove browser serialization of secrets into `X-Mungil-Provider-Keys`, `X-Mungil-Gemini-Key`, and related headers after the server vault lookup is deployed.

- Browser sends the Firebase ID token and ordinary generation/task input only.
- Server authenticates the Firebase principal, loads that UID's vault record, decrypts only credentials needed by the selected provider route, and passes them through the existing request-scoped provider environment.
- Preserve the existing provider registry, routing allowlists, per-provider budgets, and task-specific provider selection. Do not create another provider registry.
- Reject legacy caller-supplied provider-secret headers after the compatibility window. Never merge caller-supplied secrets with stored secrets.
- MCP OAuth and machine API-token flows remain separate. They do not gain access to a Firebase user's personal vault by guessing or supplying a UID.

## 2. Target document contract

Collection: `userProviderKeys` (existing collection retained during migration).

Target document shape (illustrative; exact TypeScript type must be added with implementation):

```ts
type ProviderVaultEnvelopeV1 = {
  schemaVersion: 1;
  ownerId: string;                 // verified Firebase UID
  preferences: {
    preferUserKeys: boolean;
    preferredTextProvider: string;
    preferredImageProvider: string;
  };
  secrets: {
    keyId: string;                 // active keyring ID
    algorithm: 'A256GCM';
    iv: string;                    // base64, 12 bytes
    ciphertext: string;            // base64, bounded
    tag: string;                   // base64, 16 bytes
  };
  createdAt: FirebaseFirestore.Timestamp;
  updatedAt: FirebaseFirestore.Timestamp;
};
```

The encrypted plaintext is a strict, versioned allowlisted provider-key map. It must be bounded before encryption and after decryption. Unknown fields, oversized values, malformed encodings, and unsupported schema versions are rejected. The Cloudflare account ID and non-secret routing preferences should be handled as metadata only if required; secret-like fields stay inside the authenticated ciphertext. Do not retain obsolete LM Studio fields as active provider credentials in the new allowlist; preserve only a separately reviewed compatibility reader for existing legacy documents if needed.

## 3. API contract

Proposed endpoints, mounted behind a Firebase-ID-token verifier and no-store response policy:

- `GET /api/user/provider-vault`: return metadata only; never return secret values or ciphertext.
- `PUT /api/user/provider-vault`: validate and encrypt a bounded allowlisted secret map; derive owner from verified Firebase UID.
- `DELETE /api/user/provider-vault/:provider`: remove one provider secret, or use a separately defined whole-vault delete operation. The implementation must make the semantics explicit and idempotent.

Security requirements:

- Rate-limit reads and writes independently.
- Enforce request size limits before parsing and strict schema validation after parsing.
- Use constant-time comparison for any application-managed static token; never compare secrets with ordinary string equality.
- Responses include `Cache-Control: no-store`; CORS allows only required headers.
- Do not log request bodies, Authorization headers, secret field names with values, ciphertext, or decrypted objects.
- Return generic authentication/authorization errors; do not disclose whether another UID's document exists.
- Do not allow list/query access to vault records from the browser.

## 4. Legacy migration

The existing browser Firestore document is plaintext and remains in place until each user's migration is verified.

1. Deploy server-side Firebase Admin access and encryption keyring to every active deployment before enabling migration.
2. Add a server-only, authenticated, idempotent migration path. It reads only the document for the UID derived from the verified Firebase token; request-supplied UID is ignored.
3. Validate the complete legacy document against the existing allowlist and size bounds. Reject malformed or unknown values; do not silently coerce.
4. Encrypt the secret map and write the target envelope with optimistic concurrency / transaction semantics.
5. Read the new envelope back, decrypt it, and compare the normalized map in memory. Do not return values or hashes of secrets to the browser.
6. Record only non-secret migration status and timestamps. Make retries safe and protect against concurrent updates.
7. Switch the browser client to metadata-only GET and explicit secret PUT/DELETE API calls.
8. Observe successful migrations, rollback behavior, and production error rates before tightening Firestore rules.
9. Only after all supported users have migrated and rollback has been verified: deny browser direct reads/writes to `/userProviderKeys/{uid}`; keep server Admin access as the sole path.
10. Remove plaintext compatibility code only after the retention/rollback window and data verification are complete.

Never delete the legacy plaintext record before successful encrypted read-back verification. Do not bulk-export secrets into logs, local files, CI artifacts, issue comments, or chat.

## 5. Key rotation and failure behavior

- Keyring has one active key ID and zero or more decrypt-only previous keys.
- New writes always use the active key. Reads select the key by the envelope key ID.
- Rotation is a controlled background migration with bounded batches, retry checkpoints, and audit metadata only. Never rotate keys by editing a single environment variable while old documents still depend on the previous key.
- Unknown key ID, missing key, invalid AES-GCM tag, malformed envelope, or unavailable Firestore must fail closed. Do not fall back to plaintext, client-supplied keys, or process-local storage.
- Keep previous keys available until all records are re-encrypted and read-back verified, then revoke according to a documented retention procedure.

## 6. Required files and implementation ownership

Modify existing owners; do not create parallel auth or provider subsystems.

| File | Required implementation |
|---|---|
| `server.ts` | Firebase ID-token middleware for app API/vault routes; derive principal from verified UID; vault routes; server-side vault lookup for provider requests; reject legacy credential headers after migration. Keep MCP OAuth and service-token boundaries distinct. |
| `src/engine/firebaseClient.ts` | Expose current Firebase user's ID token to the existing API client; remove direct Firestore provider-vault transport only after server API is ready. Preserve unrelated cloud-save Firestore behavior. |
| `src/engine/userProviderKeys.ts` | Replace secret-header serialization with API transport and metadata state; retain a strict allowlist and route preference contract. |
| `src/components/AccountAiKeysCard.tsx` | Save/delete through server vault API; show only configured/not-configured metadata; never rehydrate secrets into UI state. |
| `src/engine/userProviderKeys.test.ts` | Test no secret header serialization, metadata-only response, bounded validation, and client transport behavior. |
| `src/engine/serverHttp.integration.test.ts` | Test valid/expired/revoked Firebase tokens, UID spoof rejection, cross-user isolation, API-token/MCP separation, and legacy header rejection. |
| `firestore.rules` | After migration evidence only, deny browser access to provider vault docs while preserving unrelated cloud-save rules. |
| `firebase-blueprint.json` | Replace plaintext key-map schema with versioned encrypted-envelope schema after server implementation is ready. |
| `package.json` and lockfile | Add Firebase Admin dependency only in the implementation commit, with lockfile generated by the repository's pinned package manager and CI. |
| `docs/security/OAUTH_DURABLE_STORE_CONTRACT.md` | Keep OAuth persistence contract separate; link to this vault contract without sharing key material or ownership semantics. |

## 7. Acceptance tests / release gates

Must pass before rollout:

- Firebase ID token signature, issuer, audience/project, expiry, and revocation checks.
- Missing, malformed, expired, revoked, wrong-project tokens rejected.
- Request body `uid` / `ownerId` spoofing cannot change the derived owner.
- User A cannot read, write, delete, migrate, or infer User B's vault.
- No plaintext secret in GET response, browser bundle, headers, logs, errors, telemetry, or test snapshots.
- AES-GCM round-trip, wrong AAD, tamper, malformed IV/tag/ciphertext, unknown key ID, and key rotation tests.
- Legacy migration is idempotent, concurrency-safe, and verifies read-back before changing client behavior.
- Firestore outage, missing keyring, or Admin credential failure fails closed without plaintext fallback.
- Existing provider routing, rate limits, budgets, and MCP OAuth tests remain green.
- Firestore emulator rules prove browser direct vault access is denied only after rollout stage 9.
- Cloud Run and canonical Vercel deployment both have server-only Admin credentials and keyring configured; no production readiness claim until both are verified.

## 8. Rollout phases

1. Contract + threat model review (this document).
2. Server identity verifier and encrypted vault adapter with unit tests.
3. Authenticated API endpoints and server-side provider request integration.
4. Browser client/UI migration and integration tests.
5. Shadow/read-back migration and controlled user rollout.
6. Firestore rules lock-down after migration evidence.
7. Remove legacy plaintext transport and close issue #106 only after live deployment acceptance.

## 9. Explicit non-goals

- No second provider registry, provider router, credential manager, or AI pipeline.
- No migration of cloud saves or unrelated Firestore collections.
- No change to MCP OAuth identity semantics.
- No automatic account linking based on matching email or Google provider name.
- No destructive deletion of legacy data during the first deployment.
- No claim of production readiness from unit tests alone.


## 10. Verified integration constraints from current main

The following constraints were confirmed by inspecting `server.ts`, `src/engine/firebaseClient.ts`, `src/engine/userProviderKeys.ts`, and `src/components/AccountAiKeysCard.tsx` at the baseline commit.

- `requireBrowserOrApiToken` currently authenticates protected application APIs using the MCP OAuth session cookie, or falls back to the privileged `MUNGIL_API_TOKEN` service principal. Do not add Firebase-token handling to this shared middleware globally: that would change the authentication semantics of many unrelated routes.
- The Provider Vault must have a dedicated route middleware that accepts only a verified Firebase ID token and sets a distinct `res.locals.authPrincipal` user principal. It must reject the machine API token, MCP bearer token, OAuth cookie alone, and request-supplied owner IDs. This prevents a privileged service principal from being mistaken for a personal account.
- Keep the vault endpoints under a dedicated path (for example `/api/user/provider-vault`) with explicit rate limits, no-store headers, bounded JSON parsing, and the Firebase-only middleware. Do not mount them behind `requireBrowserOrApiToken`.
- The current app signs users in through Firebase Auth in `firebaseClient.ts`; that login does not create the MCP OAuth session cookie. The current Provider Vault transport directly reads/writes/deletes `userProviderKeys/{uid}` from the browser.
- Existing generation and provider endpoints use the OAuth-cookie/service-token middleware. A future change that lets generation requests load Firebase-owned credentials must be designed separately: either migrate app browser API authentication to a verified Firebase principal with a carefully staged compatibility plan, or provide a separately reviewed short-lived server-side credential-resolution mechanism. Do not silently treat Firebase UID as OAuth `session.user.sub`.
- Current provider-key tests explicitly expect `X-Mungil-Provider-Keys`, `X-Mungil-Gemini-Key`, and `X-Mungil-Search-Key` headers. Update those tests only in the same change that replaces the transport and proves equivalent route scoping; do not simply delete assertions while the server still depends on those headers.
- `package.json` currently has Firebase client SDK but no `firebase-admin` dependency. Before adding Admin SDK, confirm the repository's supported Node runtime and lockfile/package-manager workflow, then add the dependency and tests in a focused implementation commit. Do not commit service-account JSON or keyring values.
- The current account card keeps draft secret values in React component state for editing. The migrated API must not return stored secret values; UI should show configured metadata and use explicit replacement/clear actions. An empty input must not accidentally erase a previously stored key unless the user explicitly confirms deletion.

These constraints refine the implementation plan and are mandatory review points for PRs touching the listed files. In particular, do not broaden Firebase authentication to all `/api` routes as a shortcut.
