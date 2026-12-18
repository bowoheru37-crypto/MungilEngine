# Durable MCP OAuth Storage Contract

**Status:** adapter and application integration implemented on `main`; real Upstash/two-process production acceptance remains pending. Do not treat this document or simulated adapter tests as production certification.  
**Parent issue:** [#110 — Security review](https://github.com/bowoheru37-crypto/MungilEngine/issues/110)  
**Scope:** replace the process-local backing store in `src/engine/mcpOAuthServer.ts` without changing the public OAuth protocol or token claims.

## Why this is required

This contract was created to replace process-local OAuth state. The current `main` source now contains the asynchronous `McpOAuthStore` port, `UpstashMcpOAuthStore`, `FailClosedMcpOAuthStore`, and production configuration selection through `createProductionMcpOAuthStore()`. `server.ts` constructs the production store, and `src/game/mcpOAuthDurableStore.test.ts` exercises the adapter using a simulated Upstash-compatible Redis implementation.

The original failure mode remains the reason for this contract: OAuth state must be shared across replicas and survive process restarts. The existing Upstash quota store and production-run journal are different data domains. Neither may be reused as an OAuth store.

## Current implementation checkpoint

Verified in the current `main` source:

- `src/engine/mcpOAuthServer.ts` implements the dedicated `mungil:oauth:v1:` Redis namespace, bounded HTTPS Redis REST requests, timeout handling, AES-256-GCM authenticated envelopes for signing-key material, and strict production configuration checks.
- Production OAuth storage requires `MUNGIL_REDIS_REST_URL`, `MUNGIL_REDIS_REST_TOKEN`, and `MUNGIL_OAUTH_ENCRYPTION_KEY`; the encryption key is validated as exactly 32 bytes. Production does not silently fall back to process memory.
- `server.ts` uses `createProductionMcpOAuthStore()`; storage-dependent operations are asynchronous.
- `src/game/mcpOAuthDurableStore.test.ts` covers adapter scripts and simulated storage fault modes.

Not yet established by the source inspection:

- A run against a real non-production Upstash database.
- Two independently running application processes sharing the same store.
- Restart/reconstruction, cross-replica revocation and concurrency/replay acceptance against that real service.
- Canonical deployment environment verification and sanitized live evidence.

Therefore this is an implemented adapter with source-level/simulated test coverage, **not yet a production-accepted durable OAuth deployment**.

## Implementation boundary — implemented on main

The asynchronous `McpOAuthStore` port and dedicated Upstash Redis REST adapter are implemented and injected into `McpOAuthAuthorizationServer`. The process-local implementation remains available for unit tests and explicitly local development only.

Production mode fails closed when the durable adapter or required encryption configuration is absent, malformed, or unreachable. It does not silently fall back to process memory.

### Persisted records

Use a dedicated namespace, separate from rate limits and run-journal streams:

| Record | Key (illustrative) | Expiry |
|---|---|---|
| Dynamic OAuth client | `mungil:oauth:v1:client:<clientId>` | No TTL unless explicitly retired |
| Pending Google state | `mungil:oauth:v1:google-state:<state>` | 10 minutes |
| Authorization code (SHA-256 only) | `mungil:oauth:v1:code:<codeHash>` | 2 minutes |
| Refresh token (SHA-256 only) | `mungil:oauth:v1:refresh:<tokenHash>` | 7 days |
| Browser session (opaque session ID) | `mungil:oauth:v1:session:<sessionId>` | 7 days |
| Revoked JWT ID | `mungil:oauth:v1:revoked-jti:<jti>` | Until access-token expiry |
| Revoked token family | `mungil:oauth:v1:revoked-family:<familyId>` | At least refresh-token lifetime |
| Signing key ring | `mungil:oauth:v1:signing-keys` | Durable; retain retired keys through token expiry |
| Google JWKS cache | `mungil:oauth:v1:google-jwks` | Bounded cache TTL |

Never persist raw authorization codes, refresh tokens, session cookies, client secrets or bearer tokens. Store only cryptographic digests for opaque credentials. Hash client secrets with the existing salted password KDF. Do not log credential material.

Signing private keys require envelope encryption using a dedicated 256-bit server-only key (for example `MUNGIL_OAUTH_ENCRYPTION_KEY`) with authenticated encryption and versioned key identifiers. Redis TLS and provider-side at-rest encryption remain required; they do not replace application-level key protection. Never place encryption keys in browser/VITE variables.

## Atomicity requirements

All security-sensitive state transitions must be single Redis-side atomic operations (Lua or an equivalently strong transaction):

1. **Authorization-code exchange:** validate existence, expiry, client, redirect URI and PKCE-bound record; consume exactly once; create refresh-token record in the same transaction. Concurrent exchanges must have exactly one winner.
2. **Refresh rotation:** consume old token and create the replacement in one transaction. A replay must revoke the entire token family atomically, including tokens issued by a competing request.
3. **Session deletion:** revoke linked token families and delete the session atomically, or use a durable revocation marker that makes the entire operation fail closed.
4. **Google state consumption:** verify state existence/expiry and cookie nonce digest, then delete state atomically. A state can be consumed once only.
5. **JWT revocation:** persist JTI/family revocation with bounded TTL; access-token verification must consult shared revocation state.
6. **Signing-key rotation:** atomically publish the new active key and retain old public keys until every token signed by them has expired.
7. **Client registration/rotation:** enforce bounded counts and credential rotation without losing the previous-secret grace-window semantics.

Use Redis server time for expiry decisions inside scripts. Bound key sizes, payload sizes, script arguments, response bytes, timeouts and retry attempts. Use namespaced keys and validate all identifiers before constructing keys.

## Application/API migration — implemented on main

The OAuth storage-dependent methods have been migrated to explicit asynchronous `Promise` results. `server.ts` awaits storage operations and maps store outages to generic 503 responses without exposing Redis implementation details.

The remaining work is deployment-level integration and acceptance, not the initial async API migration.
- Preserve protocol response shapes, OAuth 2.1 PKCE S256, cookie flags, CSRF Origin checks, token claims, client authentication, replay detection and scope checks.
- Keep JWT signature/claim validation local where possible, but fetch the persisted key ring and shared revocation state through the store.
- Cache only immutable public key material with a bounded lifetime; cache must never bypass revocation or one-time-use checks.
- Do not use `globalThis` as a production fallback. Explicit test fixtures may use in-memory storage.

## Required tests and acceptance status

### Adapter contract tests — simulated coverage exists; live-service coverage remains pending

- Two independent adapter instances share state.
- Restart/reconstruction preserves sessions, clients, signing keys and revocation.
- TTL expiry uses Redis server time.
- Redis timeout, malformed response, partial credentials and unavailable service fail closed.
- Oversized/corrupt records and invalid identifiers are rejected.
- Key encryption authentication failure is rejected; plaintext private-key persistence is prohibited.

### Concurrency and fault injection — simulator coverage is not a substitute for independent real Redis processes

- Run at least 20 concurrent exchanges of one authorization code: exactly one succeeds.
- Run concurrent refreshes of one refresh token: exactly one rotation succeeds; replay revokes the family.
- Interrupt requests around transaction boundaries and verify no partial token/session state.
- Revoke on replica A and verify rejection on replica B.
- Rotate signing keys on replica A and verify both new-token signing and old-token verification on replica B during the grace window.
- Consume one Google state from two replicas: exactly one succeeds.
- Delete a session while refreshing a linked family; no token may survive the completed revocation transaction.

### End-to-end acceptance — production gate remains open

- Run OAuth registration, Google OIDC callback, authorization-code exchange, refresh rotation, introspection, revocation, logout and JWKS tests against an ephemeral Redis instance.
- Run the same contract against a real non-production Upstash database with two independent application processes.
- Verify production configuration is server-only and never appears in client bundles or logs.
- Verify tenant/project ownership separately for every private resource route; OAuth persistence does not itself prove authorization.
- Attach exact commit SHA, workflow URLs, test results and sanitized deployment evidence to issue #110.

## Release gate

Issue #110 stays open and production release stays **HOLD** until real non-production Upstash and two independent application processes demonstrate restart continuity, atomic concurrency/replay behavior, cross-replica revocation and fail-closed outage handling, followed by canonical deployment verification. A passing source CI, simulator tests or a configured Redis URL alone is insufficient.

## Explicit non-goals

- Do not change OAuth issuer, scopes, redirect URI policy, token claims or public protocol without a separate compatibility review.
- Do not reuse the production-run journal as a transactional OAuth database.
- Do not introduce a second identity provider or a parallel session manager.
- Do not weaken PKCE, CSRF, replay protection or revocation to make the migration easier.
- Do not claim production readiness from this contract document.
