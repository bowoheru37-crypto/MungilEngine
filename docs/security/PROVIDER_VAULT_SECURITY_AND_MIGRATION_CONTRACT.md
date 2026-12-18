# Provider Vault Security and Migration Contract

Status: proposed implementation contract for issue #106
Baseline: `main` at `ce8ed8ac9d1f50d5a345ed7b5443289596dc2be0` (18 December 2026)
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

The encrypted plaintext is a strict, versioned allowlisted provider-key map. It must be bounded before encryption and after decryption. Unknown fields, oversized values, malformed encodings, and unsupported schema versions are rejected. The Cloudflare account ID and non-secret routing preferences should be handled as metadata only if required; secret-like fields stay inside the authenticated ciphertext. Preserve the legacy `lmStudioApiToken` value during encrypted migration/read-back as compatibility data so existing user data is not silently discarded. This does not restore the retired LM Studio SDK, adapter, provider route, or active provider selection; the field must remain inert and must not be exposed to the browser or sent to an LM Studio endpoint. Remove the compatibility field only through a separately versioned, user-safe data-retention migration after explicit deprecation evidence.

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


## 11. Browser generation credential-resolution transition

A second source audit confirmed that credential migration crosses the existing request pipeline, not only the account-card transport.

Verified current behavior:
- `src/engine/backendConfig.ts` invokes `userProviderKeyVault.buildHeadersForRoute()` and merges its output into browser requests.
- `src/engine/userProviderKeys.ts` emits `X-Mungil-Provider-Keys`, `X-Mungil-Gemini-Key`, `X-Mungil-Search-Key`, and prompt-director override headers.
- `server.ts` `getRequestProviderEnv()` reads the provider JSON and direct credential headers and overlays them on a copy of `process.env`.
- The following route groups currently use `requireBrowserOrApiToken` and may invoke this provider environment: `/v1/generations`, `/api/ai/guide`, `/api/ai/prompt-director`, `/api/ai/web/search`, `/api/ai/providers`, `/api/images/gemini`, and the broader image/media endpoints.
- `requireBrowserOrApiToken` resolves an OAuth session cookie to an OAuth subject or falls back to the privileged service token. Neither proves ownership of a Firebase UID.
- `src/engine/firebaseClient.ts` signs in with Firebase Auth independently and installs a direct Firestore vault transport. It does not establish the MCP OAuth session cookie.
- `bun.lock` is the repository lockfile; `package-lock.json`, `pnpm-lock.yaml`, and `yarn.lock` are absent. `package.json` pins Node 24.x.

Required transition (must be implemented atomically by route family, not by deleting client headers first):

1. Extend the existing authenticated principal model with explicit identity namespaces (for example, `firebase-user`, `mcp-oauth-user`, and `service`). A Firebase UID and an OAuth `sub` must never share an untagged subject namespace or be treated as equal.
2. For browser application requests that need personal Provider Vault credentials, send a Firebase ID token in the standard `Authorization: Bearer` header. Verify it server-side against the configured Firebase project and revocation policy. If the Firebase token is absent, the request may continue under the existing OAuth/service policy for compatibility, but it must receive server-managed credentials only and must not access any Firebase user's vault.
3. If both Firebase token and OAuth cookie are present, define and test explicit precedence: validate the Firebase token and use its Firebase principal for vault ownership; do not merge identity claims. An invalid supplied Firebase token must fail closed rather than silently falling back to a different identity.
4. Change provider environment resolution to accept a verified principal/context, not the raw request as a source of secrets. For a Firebase principal, load only that UID's encrypted vault envelope, decrypt only the allowlisted credentials required for that route/task, and preserve the current provider registry, preferred-provider policy, and route-level allowlist. For OAuth-only or service principals, use server-managed environment credentials only.
5. Keep the existing user-key route scoping semantics during the migration. For example, Gemini image routes should receive only the Gemini key, web search only the Brave key, and prompt director only the selected provider credentials. Do not decrypt every provider key for every route.
6. Add an explicit server-side preference metadata contract for `preferUserKeys`, `preferredTextProvider`, and `preferredImageProvider`; do not accept those values as authority to choose credentials outside the existing task/route allowlist.
7. Deploy and test the server-side credential resolver before changing `src/engine/backendConfig.ts` or removing `buildHeadersForRoute()`. Then migrate each browser route family and its tests. Finally reject all legacy provider-secret headers and remove their names from CORS allow-headers.
8. Update the integration test harness: its current global fetch shim adds the privileged `MUNGIL_API_TOKEN` to selected browser requests. That shim must not be used as evidence of Firebase user authentication or vault ownership. Add separate Firebase-token test fixtures and retain service-token tests as service-only cases.
9. Keep MCP protocol authentication (`requireMcpAuth`) and MCP OAuth resource identity unchanged. Do not use Firebase tokens as MCP bearer tokens.

Required additional files in this phase:
- `src/engine/backendConfig.ts`: stop injecting secret headers only after the corresponding server route family supports verified Firebase principal + encrypted vault resolution; continue to send Firebase ID token for those browser app requests.
- `src/engine/userProviderKeys.ts`: separate non-secret preference/metadata state from secret values; eliminate `buildHeadersForRoute()` only after every dependent route has moved.
- `src/engine/serverHttp.integration.test.ts`: prove OAuth-only and service-only calls cannot access a personal Firebase vault; prove Firebase-token calls are owner-scoped; prove invalid Firebase token never falls back to another identity.
- `server.ts`: use a principal-aware provider resolver and preserve route/task allowlists and server-managed budget accounting.

This section does not authorize changing all routes in one broad refactor. Migrate the smallest route family first, prove tests, then repeat. Do not close issue #106 until all route families that previously consumed personal-key headers have migrated and legacy headers are rejected.


## 12. Deployment and Firebase project configuration gate

Additional configuration audit of current `main`:
- `firebase-applet-config.json` defines the Firebase project and a non-default Firestore database ID. The browser SDK initializes Firestore with that explicit database ID; a server adapter must not silently target the default database.
- `src/engine/firebaseClient.ts` imports this applet config at build time. The server must derive/validate the same project ID and database ID from an explicit server-side configuration contract; do not import the browser config module into server code or assume a default database.
- `.env.example` currently documents neither a Firebase server project/database selector nor Provider Vault keyring configuration.
- `package.json` and `bun.lock` do not declare `firebase-admin` or `@google-cloud/firestore`. `google-auth-library` appears transitively through `@google/genai`, which does not authorize relying on it as a direct dependency.
- The current deployment validation script covers generic API auth, secret-leak checks and Cloud Run smoke behavior, but does not prove server-side Firebase ID-token verification, Firestore Admin/REST access, Provider Vault keyring availability, or vault read/write round trips.
- The repository contains Cloud Run and Vercel deployment surfaces, but the source audit does not establish that both have a least-privilege server identity with access to the selected Firestore database and a secure keyring source.

Before implementing or enabling the production adapter:
1. Confirm the canonical Firebase project ID and the exact Firestore database ID against the intended Google AI Studio/Firebase workspace and current deployed rules. The config values in the repository are configuration evidence, not proof that the deployed service account can access that database.
2. Select and pin a supported server adapter deliberately: Firebase Admin SDK (preferred where supported) or a narrowly scoped Firestore REST adapter using Application Default Credentials. Declare direct dependencies and update `bun.lock` using Bun; never hand-edit lockfile resolution records.
3. Define explicit server-only configuration, at minimum project ID, database ID, and a versioned Provider Vault keyring. Validate key IDs, 32-byte key material, active key selection, and rotation overlap at startup. No private key or encryption key may enter Vite/browser environment variables or committed config.
4. Establish least-privilege service identity for each target deployment. Verify Cloud Run runtime service account access and separately determine the Vercel credential mechanism; do not assume Cloud Run ADC exists in Vercel. No long-lived service-account JSON should be committed or embedded in client bundles.
5. Add a readiness check that reports only configuration presence/validity and adapter connectivity; never return key IDs that reveal sensitive deployment internals or any secret material.
6. Extend `scripts/validate-cloud-run-deployment.mjs` and integration tests to verify Firebase token issuer/audience/expiry/UID, Firestore database selection, encrypted write/read round trip, wrong-project rejection, storage outage fail-closed behavior, and absence of secret values in logs and frontend assets.
7. Do not switch the account UI off direct Firestore or start migration until the server adapter is live-tested against the exact database and a rollback copy/restore procedure is proven.

Until these prerequisites are satisfied, a production vault endpoint must return a generic unavailable response (503) and must never fall back to plaintext Firestore or browser-supplied provider-secret headers.



## 13. Mainline source checkpoint — 18 December 2026

This contract is still a proposed migration plan, not an implemented Provider Vault. The following source-level state was rechecked on canonical `main` at `ebb3c348c9c31bdeceea09a5d7f509932b6518d6`:

- `src/engine/firebaseClient.ts` still contains the direct browser Firestore vault transport for `userProviderKeys/{uid}`.
- `firestore.rules` still grants the signed-in owner direct access to that legacy document. Do not revoke this access until the server migration, read-back verification, rollback procedure, and staged rollout are proven.
- `src/engine/userProviderKeys.ts` and `src/engine/userProviderKeys.test.ts` still represent the legacy client-side key state/header contract. Migrate callers and tests together; do not remove the header path while any active route still depends on it.
- `server.ts` still contains legacy provider-key request-header resolution. The route migration must be incremental and route-scoped, preserving the existing provider registry and task allowlists.
- The repository's current mainline OAuth/Provider request integration commit does not by itself implement this Firebase-owned encrypted vault. OAuth session durability and Firebase Provider Vault ownership remain separate security domains.

### Smallest safe implementation slice

Start with a single read-only server capability before changing browser writes:

1. Implement and unit-test the dedicated Firebase ID-token verifier and principal type in the existing server authentication owner. It must validate project/audience, issuer, expiry and revocation; never accept caller-supplied UID.
2. Add a vault metadata GET route that returns only configured-provider presence and non-secret preferences, with `Cache-Control: no-store`, bounded parsing, independent rate limiting and Firebase-only identity.
3. Keep the route unavailable (503) until its server-only Firestore adapter and keyring are configured and validated. Do not expose a partial route that silently falls back to browser Firestore, OAuth cookies, machine tokens, or client-supplied keys.
4. Add cross-user, wrong-project, expired/revoked-token, service-token rejection, no-secret-response and storage-outage tests before proceeding to encrypted writes.

The read-only slice is not complete until its tests run against the actual route and a Firestore emulator or isolated non-production project. No production deployment, legacy-data migration, or Firestore-rules tightening is implied by this documentation update.


## 14. Revalidated mainline source checkpoint — 18 December 2026

The following source files were re-inspected on canonical `main` at `ce8ed8ac9d1f50d5a345ed7b5443289596dc2be0` while preparing this contract for mainline review:

- `server.ts` still reads caller-supplied `x-mungil-provider-keys`, `x-mungil-gemini-key`, and `x-mungil-search-key` headers in `getRequestProviderEnv()`. CORS still permits these headers. No Firebase ID-token verifier or server-owned Provider Vault route is present.
- `server.ts` still uses `requireBrowserOrApiToken` for application routes, resolving the existing MCP OAuth session cookie or the server API token. Do not broaden this shared middleware to accept Firebase ID tokens without explicit route-family identity semantics.
- `src/engine/firebaseClient.ts` still initializes Firestore using the configured non-default `firestoreDatabaseId` and imports the existing user Provider Vault transport. The browser-side vault transport remains active.
- `src/engine/userProviderKeys.ts` still defines the `userProviderKeys/{uid}` client-side vault contract, route-scoped secret header generation, and the legacy `lmStudioApiToken` field.
- `src/components/AccountAiKeysCard.tsx` still edits provider key values in component draft state and uses the existing client-side vault controller. The migrated server API must not return persisted secret values.
- `firestore.rules` still permits the signed-in owner to get/create/update/delete their own `userProviderKeys/{uid}` document. Do not tighten this rule until migration and rollback evidence is accepted.
- `firebase-applet-config.json` identifies project `ace-catcher-n9brs` and a non-default Firestore database ID. A server adapter must explicitly target the same database; never assume the default database.
- `package.json` currently declares Node `24.x` and does not declare `firebase-admin`. The repository lockfile workflow is Bun (`bun.lock`); any future direct server dependency must be added using the pinned Bun workflow, not by hand-editing lock data.

### Compatibility correction

The legacy `lmStudioApiToken` value must be preserved during encrypted migration/read-back as inert compatibility data. This does not restore the retired LM Studio SDK, adapter, endpoint, or provider selection. The field must not be reactivated or sent to an LM Studio endpoint. A future deletion requires an explicit, versioned retention migration.

### Implementation gate

This contract remains a proposed target, not evidence of a deployed vault. Before switching any client transport or Firestore rule:

1. Implement and test a Firebase ID-token verifier with issuer, audience/project, expiry, and revocation checks.
2. Add a dedicated Firebase-only principal path; reject OAuth-only and machine-token identities for personal-vault access.
3. Implement a server-only Firestore adapter configured for the exact non-default database and a versioned server-only keyring.
4. Implement encrypted writes, metadata-only reads, scoped provider resolution, and route-family integration.
5. Verify legacy migration by decrypting and comparing read-back in memory before changing client behavior.
6. Keep rollback available until migration success is proven; only then tighten browser Firestore rules and remove legacy secret headers.
7. Validate each production deployment's credentials independently. A Cloud Run build/smoke test does not prove live Firestore access or Vercel secret provisioning.

Release remains **HOLD** until these gates and the acceptance tests in §7 pass.

## 15. Starter Tier non-IAM implementation & staged client rollout — 18 December 2026

Implemented within the Google-hosted Firebase Starter Tier (`ace-catcher-n9brs`, no billing or IAM upgrade required):

- **Server-only verification & storage (`server.ts`, `src/engine/firebaseIdToken.ts`, `src/engine/providerVaultCrypto.ts`, `src/engine/providerVaultStore.ts`)**:
  - JWKS RS256 signature verification, strict `iss`/`aud`/`exp`/`sub`/`email_verified` checks, and Redis/in-memory `auth_time` session revocation (`POST /api/user/provider-vault/revoke-sessions`) without `firebase-admin` or GCP IAM service accounts.
  - Encrypted AES-256-GCM envelopes stored in `UpstashProviderVaultServerStore` using SHA-256 hashed UID storage keys, optimistic-concurrency Lua CAS (`409` on race), structure checks on tamper, and `503` fail-closed behavior on Redis/keyring outage.
  - Explicit namespace isolation (`firebase-user` vs `mcp-oauth-user` vs `service`) enforced across vault endpoints and all 14 AI/media routes, decrypting only route-allowlisted keys per request, rejecting combined legacy secret headers, and supporting owner-uploaded `legacyVault` migration (`POST /api/user/provider-vault/migrate`) with `lmStudioApiToken` preserved as inert compatibility data and zero automatic deletion of legacy Firestore records.
- **Browser staged rollout (`src/engine/userProviderKeys.ts`, `src/engine/backendConfig.ts`, `src/engine/firebaseClient.ts`, `src/components/AccountAiKeysCard.tsx`)**:
  - On Firebase login, the client probes `GET /api/user/provider-vault` with an explicit Firebase ID token. When active (`200`), it switches to server metadata-only mode (secrets cleared from browser JS state, `buildHeadersForRoute()` returns `{}`, blank edit inputs preserve existing server credentials, explicit per-provider removal and automatic non-destructive `legacyVault` migration).
  - When unprovisioned (`503`/`401` on dev/unconfigured deployments), it stays cleanly on the existing `firestore.rules` compatibility path until server environment variables are configured.
- **Server activation prerequisites**:
  - `FIREBASE_PROJECT_ID=ace-catcher-n9brs`
  - `MUNGIL_PROVIDER_VAULT_KEYRING` (versioned JSON keyring with 32-byte base64 AES-256 keys)
  - `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN` (HTTPS REST Redis/Upstash endpoint)
  - Set `MUNGIL_REJECT_LEGACY_PROVIDER_HEADERS=1` and lock down `firestore.rules` only after live deployment acceptance verifies end-to-end encrypted migration and rollback readiness.
