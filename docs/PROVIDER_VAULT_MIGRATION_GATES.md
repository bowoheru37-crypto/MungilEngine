# Provider Vault production migration gates

Status: implementation integrated; production acceptance remains OPEN / HOLD  
Date: 18 December 2026 (Asia/Jakarta)  
Canonical repository: `bowoheru37-crypto/MungilEngine`  
Main checkpoint: `f7593fa3b0d773a4a29fbe9411b8b51de698e2b1`


## Live server deployment audit — 19 December 2026

Canonical Vercel project: `mungil-engine` (`prj_PEcAIJYV9Mc8jWNVZY68CPyxgHy6`), production branch `main`.

- The latest observed production deployment is **READY** for commit `509d1621ec9317c9e2d3fb3325f5a3b2c685c71f`. This proves Vercel deployment completion, not application readiness or security acceptance.
- The active Vercel Firewall is enabled. The current API edge burst guard applies a fixed-window limit of 300 requests per client IP per 60 seconds to `/api` and `/v1`. The authenticated MCP bypass rule still leaves application bearer authentication in force.
- A 50-minute production runtime-log query returned no error, fatal or warning records. Absence of retained logs is not a substitute for authenticated endpoint smoke tests.
- The canonical Vercel environment inventory contains `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN`, but both currently have empty values. The server source requires a reachable shared Redis store for production readiness; the process-local quota fallback is explicitly not production-ready. Consequently, do not report the production readiness endpoint as passing until Redis is provisioned and tested.
- The OAuth durable-store contract additionally requires `MUNGIL_OAUTH_ENCRYPTION_KEY`; the Provider Vault requires a valid `MUNGIL_PROVIDER_VAULT_KEYRING`. Neither key should be fabricated, committed, exposed to browser variables, or enabled independently of the Redis configuration. Confirm their presence and format after provisioning through a secret-safe deployment check.
- GitHub Web/TypeScript and Android workflow runs for the observed main deployment commit were still pending at the time of this audit. The deployment being READY does not convert those CI runs into passes.

### Immediate server activation sequence

1. Provision one dedicated Upstash Redis REST database for the canonical environment and add its HTTPS URL and token as server-only Vercel secrets.
2. Generate and store a distinct 32-byte OAuth encryption key and a versioned Provider Vault keyring using the documented formats; retain key material in a secure password manager/secret manager, not source control.
3. Redeploy only after the complete, internally consistent configuration is present; verify `/api/health/ready`, Redis ping, OAuth store mode, Provider Vault CRUD and cross-instance persistence without exposing secret values.
4. Run the documented migration/read-back/rollback and cross-user isolation tests in a non-production Firebase project before changing legacy Firestore access or enabling user-key routing.
5. Recheck exact-head GitHub CI and attach sanitized test/deployment evidence to Issue #110.

**Disposition:** deployment READY; application production readiness and Provider Vault acceptance remain **UNVERIFIED / HOLD**. No Redis credentials, encryption keys, keyring values or user secrets were created or changed during this audit.

## Implemented on main

PR #484 and PR #487 are merged. The current implementation now includes:

- Firebase-only Provider Vault authentication through the canonical `FirebaseIdTokenVerifier` owner.
- Firebase Identity Toolkit account-status lookup after ID-token verification. UID mismatch, disabled accounts, unverified accounts and sessions older than `validSince` are rejected; account-status service/configuration failures fail closed.
- Existing encrypted Provider Vault storage and owner-bound envelope behavior, with server-side CRUD/migration routes documented in `docs/PROVIDER_VAULT_FIREBASE_AUTH.md`.
- Legacy Firestore migration that preserves the source record on migration/read-back/verification failure and only permits plaintext legacy deletion after encrypted server-side read-back verification succeeds.
- Google Sign-In redirect fallback only for blocked/unsupported popup environments.
- One canonical Firebase token verifier; the duplicate Provider Vault auth middleware was removed.

## Exact-head validation recorded for PR #487

Head: `9a99c5a5fc49e53443357f62b0015107488acd10`.

- Web/TypeScript Node 22, 24 and 26: passed.
- CodeQL JavaScript/TypeScript, GitHub Actions, C/C++ and Python: passed.
- Dependency Review: passed.
- Android CI workflow: passed. This does not by itself prove API 21 compatibility or physical Itel A70 performance; Android build/instrumentation jobs may be scope-skipped.
- Cloud Run image build/smoke: passed. This is not a production deployment confirmation.

## Production activation gates — still required

1. Verify the canonical deployment's server-only `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, Provider Vault keyring, Redis URL/token and any required persistent-store configuration. Do not expose secrets in browser/VITE variables or source control.
2. Verify the Firebase project/database, workload identity or service credential, IAM scope and persistent storage configuration independently for each production target (canonical Vercel and/or Cloud Run).
3. In a non-production Firebase project, test valid/invalid identity, disabled account, unverified account, stale/revoked session, account-lookup outage and fail-closed behavior.
4. Run a non-production legacy migration and prove encrypted server-side read-back equality before verifying source deletion. Test interruption, retry, duplicate requests, concurrent writes and rollback. Keep source data when any step is uncertain.
5. Verify multi-user isolation and ensure responses, logs and diagnostics never expose provider plaintext, tokens, keyring material or authorization headers.
6. Verify the actual deployed revision and health behavior. A CI image build/smoke result is not deployment evidence.
7. Only after migration coverage and rollback acceptance, plan a separate reviewed Firestore rules cutover and retirement of legacy browser Firestore access.

## Explicit boundaries

- Do not claim Provider Vault production-ready solely from unit tests, CI, or container smoke.
- Do not delete legacy Firestore records without successful encrypted read-back verification.
- Do not remove legacy compatibility fields or tighten Firestore rules before migration and rollback acceptance.
- Do not place Firebase service-account credentials, Redis tokens or keyring material in browser bundles, logs or committed files.
- Provider Vault credentials are separate from private game/project collection storage and player-progress cloud saves; this document does not certify those workstreams.
- Android workflow success is not physical API 21 / Itel A70 acceptance.

## Release disposition

**OPEN / HOLD.** Implementation is integrated on main, but production environment verification, non-production migration/read-back/rollback evidence, actual deployment confirmation, and end-to-end operational acceptance remain outstanding. Issue #110 remains open until those gates are evidenced.

## Follow-up live deployment and secret inventory — 19 December 2026

- Canonical Vercel production deployment `dpl_EpZn9gK2hLfv712EuEm5gV3b4CEE` is **READY** on `main`, commit `71457db7af30599ba371f1d2a8db68ec8d6fd412`; Vercel commit status is success. This confirms deployment completion only.
- A fresh 30-minute production runtime-log query returned no warning, error or fatal records. The available external verifier could not fetch `/api/health/ready`; readiness is therefore **not verified**.
- Secret-safe Vercel metadata confirms `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN` are present as environment slots for Production/Preview/Development but have no values. Shared Redis remains the first required owner input.
- `MUNGIL_OAUTH_ENCRYPTION_KEY` and `MUNGIL_PROVIDER_VAULT_KEYRING` are absent from the current environment inventory. Do not enable server-side Google OIDC or Provider Vault key operations until their documented key material and durable storage are configured together.
- The optional server-side `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` remain blank together. This does not disable Firebase browser Google Sign-In.
- `FIREBASE_WEB_API_KEY` is an empty server-side slot across all targets. It is used by the backend Identity Toolkit account-status lookup (`lookupFirebaseAccountStatus`) — browser Firebase initialization reads `firebase-applet-config.json`. Never confuse `FIREBASE_WEB_API_KEY` with `GEMINI_API_KEY` or legacy `FIREBASE_API_KEY`, and do not paste key literals into source control.
- The push workflow for this deployment commit reported Android CI queued; its Android-scope job was in progress at the latest check. No complete exact-head CI pass is claimed.

**Updated disposition:** Vercel deployment **READY**; server readiness, distributed quota protection and Provider Vault/OAuth production acceptance remain **UNVERIFIED / HOLD**. Required owner-provisioned values are listed above. Never send secret values in chat; enter them directly into the canonical Vercel environment settings (and the appropriate secret manager for any Cloud Run target).


## Live environment security recheck — 19 December 2026 (latest deployment)

Checkpoint: canonical `main` at `6f9c5edc04a677012110b92e7f74b8ef43c75be8`; production deployment `dpl_GVhSAb17KnZuFeQMk51RENUZRMiv` is READY. This deployment result does not certify application readiness.

### Redis service verification

- The canonical Upstash database `Mungil` is active on the Free plan, global endpoint, primary region `asia-northeast1`, with eviction enabled.
- A direct service-side `PING` returned `PONG`; `DBSIZE` returned `0` at the time of this check. This proves the Upstash service endpoint is reachable from the connected service integration, not that the deployed application consumes its credentials or that persistence works across Vercel instances.
- Vercel metadata shows `MUNGIL_REDIS_REST_URL` has a Production/Preview value, while `MUNGIL_REDIS_REST_TOKEN` is an empty sensitive slot. The Development slots for both canonical variables are empty.
- Legacy aliases `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and `REDIS_URL` also exist. The legacy token/connection-string entries are marked `readable-secret` in Vercel metadata. The current and next QStash signing keys and QStash token are likewise stored as readable/plain integration variables.
- Vercel rejected changing the type of those integration-managed variables to Sensitive through the project environment API. Do not assume changing the canonical Redis token slot fixed the legacy entries.

### Required containment and recovery

1. Treat the readable legacy Redis and QStash credentials as exposed. Rotate the Upstash Redis credentials and QStash token/signing keys using their respective provider workflows. Coordinate the rollout so all consumers are updated before old credentials are revoked; avoid a blind Redis reset that would interrupt live consumers.
2. Recreate or replace the Vercel integration-managed legacy entries as Sensitive variables where the provider supports it. Remove obsolete aliases only after source search proves no production consumer reads them and the new canonical variables have passed smoke tests.
3. Populate the canonical `MUNGIL_REDIS_REST_TOKEN` in Production and Preview, and Development only if local hosted previews need it. Keep the URL non-secret and all tokens server-only.
4. Provision the distinct `MUNGIL_OAUTH_ENCRYPTION_KEY` and versioned `MUNGIL_PROVIDER_VAULT_KEYRING` only after checking for existing encrypted data and documenting key IDs/rotation/rollback.
5. Verify the deployed readiness endpoint, Redis-backed quota behavior across at least two independent instances, restart/revocation behavior, Provider Vault CRUD/read-back, OAuth durable storage and tenant isolation. Record exact deployment IDs and sanitized results.
6. Evaluate the Free-plan Redis durability/availability and eviction characteristics against production session/quota requirements before relying on it as the sole durable backing store. Do not enable a paid plan or add-ons without owner approval.

**Disposition:** Upstash `PING` is verified; application-level Redis configuration and multi-instance behavior are not. Production remains **HOLD**. No credentials were rotated or exposed in this documentation update. Owner approval is required before disruptive token/key rotation.



### Readiness endpoint probe — 19 December 2026

A direct external request to `https://mungil-engine.vercel.app/api/health/ready` returned HTTP `429` with Vercel's Security Checkpoint challenge (`x-vercel-mitigated: challenge`). The endpoint's application response was not reached, so readiness is **inconclusive**, not a healthy or unhealthy application result. Use an authenticated/allowlisted owner-side smoke test or a deployment-native test path that exercises the application handler without bypassing production security controls. Do not disable the firewall merely to make this probe pass.



## Environment and eviction reconciliation — 21 December 2026

This dated addendum supersedes earlier point-in-time statements above where they conflict with the current Vercel/Upstash metadata audit. Historical observations remain for audit traceability.

- Upstash database `Mungil` is ACTIVE in `asia-northeast1`; its current `eviction` setting is **disabled**. The prior statement that eviction was enabled is superseded. No eviction change was required; a repeat disable request was rejected because eviction was already disabled. Keep durable OAuth records protected from eviction. Do not enable global eviction merely to manage quota-key growth; establish explicit TTL and bounded-key policies for quota records separately.
- Vercel project `mungil-engine` has a non-empty `MUNGIL_REDIS_REST_URL` value for Production and Preview; its Development entry is empty. The secret-safe environment API did not return the value of `MUNGIL_REDIS_REST_TOKEN` or `MUNGIL_OAUTH_ENCRYPTION_KEY`, so their populated state and successful runtime injection remain unverified. Environment slots existing is not evidence of non-empty secrets.
- The `MUNGIL_REDIS_REST_TOKEN` entry exists in metadata for Production/Preview and Development. The `MUNGIL_OAUTH_ENCRYPTION_KEY` entry exists for Production/Preview. Do not describe either as absent solely because the secret value is withheld by the provider API; verify through a secret-safe runtime readiness result instead.
- `GOOGLE_CLIENT_ID` is present as a plain Vercel entry but the retrieved value is empty. `GOOGLE_CLIENT_SECRET` has a Sensitive entry whose value is not readable through the connected interface; its populated state cannot be asserted. Configure/confirm both directly in Vercel settings and verify the exact redirect URI without pasting secret material into chat.
- A separate free staging Redis database could not be created because the account is limited to one free database. No paid database or branch was created. A branch is not available from this free-tier source. Dedicated two-instance staging remains pending explicit approval of pay-as-you-go billing or an eligible plan.

**Production acceptance remains HOLD under issue #110.** A READY Vercel deployment, configured environment entries, or Upstash service-level reachability do not prove application-level Redis/OAuth operation. Preserve Vercel Security Checkpoint; do not use a protection bypass to obtain health responses.
