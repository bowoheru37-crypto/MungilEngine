# Provider Vault Firebase authentication and migration contract

Status: Firebase-only Provider Vault CRUD, account-status verification, encrypted server storage and verified legacy migration are implemented. Production activation remains gated by deployment configuration, migration evidence and exact-head CI.

## Canonical endpoints

All personal Provider Vault endpoints require a Firebase ID token in the `Authorization: Bearer` header:

- `GET /api/user/provider-vault` — metadata only; never returns secret values.
- `PUT /api/user/provider-vault` — create or update encrypted credentials and provider preferences.
- `DELETE /api/user/provider-vault` — clear the authenticated user's vault.
- `DELETE /api/user/provider-vault/:providerId` — remove one provider's credentials.
- `POST /api/user/provider-vault/migrate` — migrate a legacy record and verify encrypted read-back.
- `POST /api/user/provider-vault/revoke-sessions` — write the user's Firebase session-revocation watermark.

The server derives the owner UID exclusively from the verified Firebase token. Caller-supplied UIDs, `MUNGIL_API_TOKEN`, MCP OAuth cookies and bearer tokens are not accepted as substitutes for a Firebase user token. Responses are no-store and endpoints are rate-limited.

## Firebase identity and account status

The server uses the canonical `FirebaseIdTokenVerifier` in `src/engine/firebaseIdToken.ts` to verify the RS256 signature, issuer, audience, expiry, authentication time and email-verification claim against bounded Secure Token JWKS data.

For Provider Vault operations it additionally calls Identity Toolkit `accounts:lookup` without caching account status and requires:

- Exactly one account record.
- Account UID equals the verified token UID.
- `disabled === false`.
- `emailVerified === true`.
- `auth_time >= validSince`.

Invalid, expired, disabled, unverified or revoked sessions return 401. Missing configuration, malformed account responses, JWKS failures and upstream account-status outages fail closed with 503. The server does not fall back to OAuth cookies or service tokens.

## Encryption and persistence

Provider secrets are encrypted server-side using AES-256-GCM and the configured Provider Vault keyring. The owner UID is bound to the encrypted envelope and checked during decryption. Server GET responses expose provider metadata and configured-field indicators, not secret values. Production must use a persistent server store; in-memory stores are development/test-only.

Required server environment configuration:

- `FIREBASE_PROJECT_ID`
- `FIREBASE_WEB_API_KEY` (public Firebase client identifier; restrict it to the required Firebase Auth API where supported)
- `MUNGIL_PROVIDER_VAULT_KEYRING`
- `MUNGIL_REDIS_REST_URL`
- `MUNGIL_REDIS_REST_TOKEN`

Do not put service-account private keys, Redis tokens or Provider Vault keyring material in browser/VITE variables or committed files. Production values must be entered in the deployment provider's secret environment settings.

## Legacy Firestore migration and deletion boundary

Legacy `userProviderKeys/{uid}` records may contain plaintext provider credentials. They must not be deleted merely because a migration request was sent.

The authenticated client migration flow is:

1. Read the current user's legacy Firestore record.
2. Send the record to `POST /api/user/provider-vault/migrate` using the Firebase ID token.
3. The server validates ownership, merges with an existing server envelope without replacing populated server secrets, encrypts and persists the envelope.
4. The server reads the envelope back, decrypts it under the expected UID, and compares the migrated secret set.
5. Only a response with `ok: true`, `readBackVerified: true`, and a recognized terminal migration status permits the client to delete the legacy Firestore document.
6. If migration, read-back or deletion fails, retain the source record and retry on a later authenticated bootstrap. Never silently discard the only remaining copy.

Firestore rules for legacy `userProviderKeys` are intentionally not tightened in this change. A separate rules cutover requires evidence that legacy records have been migrated, older clients can no longer write plaintext credentials, rollback has been tested, and the remaining document count is zero or explicitly reconciled.

## Mobile Google authentication

Google Sign-In first attempts the popup flow. It uses Firebase redirect sign-in only when the browser reports a blocked or unsupported popup environment. A user closing a popup does not trigger an unexpected redirect. Auth state is restored through the existing Firebase auth-state listener.

## Explicit scope boundary

Provider Vault credentials and player-progress cloud saves are separate from a private game/project collection. This contract does not claim Firebase Storage uploads, private game archive sync, or Storage authorization rules are implemented. Those remain part of the unified asset I/O and private collection workstream.

## Production release gates

- Configure the required Firebase, Redis and encryption-keyring values in the canonical deployment environments.
- Verify account lookup, disabled-account rejection, revocation and fail-closed outage behavior.
- Verify encrypted migration read-back and legacy-document deletion against a non-production Firebase project.
- Confirm retry behavior when Firestore or the Provider Vault store is unavailable.
- Complete Web/TypeScript, CodeQL, Dependency Review and applicable deployment checks on the exact release commit.
- Only then plan the separate Firestore legacy-rules cutover.
