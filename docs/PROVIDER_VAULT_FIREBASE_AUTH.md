# Provider Vault Firebase identity boundary

Status: server authentication and session-validation implementation; vault storage and credential migration remain separate gates.

## Endpoint

`GET /api/provider-vault/identity` is a narrow server-side identity check for the Provider Vault client. It accepts only a Firebase ID token in the Authorization Bearer header. It does not accept the MCP OAuth cookie or the privileged `MUNGIL_API_TOKEN`.

On success it returns only the authenticated Firebase UID and the token authentication time. Responses are no-store and rate-limited. Provider secrets, tokens, key material and account lookup payloads are never returned.

## Required server configuration

- `FIREBASE_PROJECT_ID`: exact Firebase project ID used by the ID-token issuer and audience checks.
- `FIREBASE_WEB_API_KEY`: Firebase Web API key used only to call the Identity Toolkit `accounts:lookup` endpoint for live account status. This key is not a service credential; restrict it using Firebase API key restrictions where supported.

The server requires explicit `FIREBASE_PROJECT_ID` and `FIREBASE_WEB_API_KEY` server environment configuration. It deliberately does not import the browser `firebase-applet-config.json` into the Node server module graph: server startup must not depend on a client build artifact or Node JSON import attributes. If either value is absent or invalid, authentication fails closed with HTTP 503. The Web API key is a public Firebase client identifier, not a service credential; restrict it to the required Firebase Auth API where supported. Do not place private service-account keys or Provider Vault keyring material in browser/VITE variables.

## Session and revocation policy

The server first verifies the Firebase ID-token RS256 signature and project issuer/audience using the bounded Google Secure Token JWKS verifier. It then calls Identity Toolkit `accounts:lookup` without caching the account response and requires:

- Exactly one returned account.
- Returned `localId` equals the verified token UID.
- `disabled` is exactly false.
- `emailVerified` is exactly true.
- `validSince` is a valid integer timestamp in seconds and token `auth_time` is not earlier than it.

A missing/invalid token returns 401. Missing configuration, JWKS failure, malformed/incomplete account data, rate limiting or upstream outage fails closed; transient validation failures return 503. No fallback to OAuth cookies or service tokens exists.

The account lookup contract is documented by Firebase at https://firebase.google.com/docs/reference/rest/auth (Get user data / accounts:lookup). The `validSince` field is the revocation boundary in seconds; `disabled` reports disabled accounts.

## Scope and remaining work

This change wires Firebase-only authentication for the identity endpoint. It does not yet provide encrypted Firestore storage, Provider Vault CRUD, keyring provisioning, provider request resolution, legacy credential migration/read-back/rollback, browser plaintext-header retirement, or Firestore Rules cutover. Do not delete legacy `userProviderKeys/{uid}` data or remove its compatibility fields until those stages pass their migration and rollback gates.
