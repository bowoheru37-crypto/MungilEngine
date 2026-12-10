# Backend architecture, Vercel operations and failover

## Architecture

The Express application is the single route implementation for local and hosted modes.

**Canonical repository and deployment target:** GitHub `bowoheru37-crypto/MungilEngine`, production branch `main`; canonical Vercel project `mungil-engine` (`prj_PEcAIJYV9Mc8jWNVZY68CPyxgHy6`), Node.js `24.x`, Singapore region `sin1`. Current commit, deployment state, credentials and smoke-test evidence are maintained only in [Roadmap and Status](ROADMAP_AND_STATUS.md). Do not copy dated deployment snapshots into this operational reference.

The 9 December audit observed Vercel Bot Protection challenge and a 300 requests / 60 seconds / IP guard on `/api` and `/v1`; selected managed rules were in log mode at that time. Revalidate current edge settings before relying on them. Edge controls do not provide application identity or per-user/project authorization. See issue #110 for production acceptance gates.

- Local development starts the Express/Vite server through `server.ts`.
- Vercel imports the exported `createApp({ serveFrontend: false })` factory through `api/[...path].ts`; importing the module does not start a second listener.
- `/api/*` is handled by the Vercel catch-all function.
- `/v1/*` is rewritten to `/api/v1/*` and normalized back to the existing Express `/v1/*` route.
- Vercel Functions are pinned to Singapore (`sin1`) and capped at 30 seconds in `vercel.json`.
- The API keeps bounded body parsing, shared Redis-backed rate limits when configured (with bounded per-instance fallback otherwise; production still requires edge/WAF distributed protection), concurrency gates and MCP request validation. Browser-facing app routes accept requests only from exact configured origins and remain rate-limited; MCP and non-browser machine clients require the server-only Bearer token.

## Environment configuration

| Variable | Scope | Purpose |
| --- | --- | --- |
| `MUNGIL_API_TOKEN` | Server only | Required for non-browser machine clients and MCP in production; use a random 32–512-byte token. Never expose it to browser code. |
| `MUNGIL_REDIS_REST_URL` | Server only | HTTPS Upstash Redis REST endpoint for atomic shared rate-limit and provider-budget counters. |
| `MUNGIL_REDIS_REST_TOKEN` | Server only | Upstash Redis REST bearer token. Store as a hosting secret; never expose it to browser code. |
| `MUNGIL_UPSTREAM_AI_HOURLY_CAP` | Server only | Global server-managed upstream AI/image budget, default 120 and maximum 10,000 requests/hour. |
| `PUBLIC_APP_ORIGIN` | Server only | Canonical frontend origin, scheme + host only. |
| `MCP_ALLOWED_ORIGINS` | Server only | Optional comma-separated exact additional browser origins allowed to call MCP. |
| `BACKEND_ALLOWED_ORIGINS` | Server only | Optional comma-separated exact browser origins allowed to call `/api/*` and `/v1/*` from a separately hosted frontend. |
| `MODEL_API_KEY`, `GEMINI_API_KEY`, etc. | Server only | Provider credentials. Keep all provider keys out of `VITE_*`. |
| `VITE_BACKEND_URL` | Public build-time config | Optional primary backend base URL. Empty means same-origin API paths. |
| `VITE_FAILOVER_BACKEND_URL` | Public build-time config | Optional warm backup HTTPS backend base URL (e.g., Google Cloud Run service URL) used automatically on network/timeout or `502`/`503`/`504`/`52x` outages. |

Vercel's trusted deployment URL variables are added to the MCP origin allow-list. Express trusts `1` edge proxy hop automatically when `VERCEL=1` or Google Cloud Run `K_SERVICE` is set (overridable via `MUNGIL_TRUST_PROXY_HOPS=0..8`). The server does not infer trust from incoming `Host` or forwarded-host headers. Use exact origins, not wildcard origins.

## Backend switching and multi-platform failover

The shared URL resolver and failover coordinator is `src/engine/backendConfig.ts`.

- **Default Vercel mode:** leave `VITE_BACKEND_URL` empty; calls use same-origin relative paths.
- **External backend:** set `VITE_BACKEND_URL` to an absolute HTTPS base URL, for example `https://api.example.com/mungil`.
- **Warm backup failover (Cloud Run / AI Studio):** set `VITE_FAILOVER_BACKEND_URL` to the warm backup HTTPS service URL. `fetchWithBackendFailover()` automatically retries on network errors, request timeouts, or `502`/`503`/`504`/`52x` gateway failures, caches warm backup routing during cooldown (`30_000` ms), and recovers to primary via `probeBackendFailoverHealth()`. Client/auth/origin `4xx` rejections never trigger failover.
- **Readiness & graceful shutdown:** `GET /api/health` and `GET /api/health/ready` (`Cache-Control: no-store`) expose `RuntimeHealthContract` (`platform: 'vercel' | 'cloud-run' | 'node'`, `contractVersion`, `ready`), and `server.ts` drains active HTTP connections cleanly on `SIGTERM`/`SIGINT`.
- **Local development:** HTTP is accepted only for loopback/private-network hosts.
- **Return to same-origin:** clear `VITE_BACKEND_URL` / `VITE_FAILOVER_BACKEND_URL` and rebuild/redeploy.

See the environment-parity matrix and outage playbook below. See [Cloud Run disaster recovery](CLOUD_RUN_DISASTER_RECOVERY.md) for the backup deployment workflow and Workload Identity Federation setup.

The resolver rejects URL credentials, query/fragment in the base URL, unsafe schemes, path traversal, encoded separators and remote HTTP. New browser backend calls should use `backendFetch` rather than hard-coded `fetch('/api/...')`.

An external backend or warm backup must implement the same route contracts, set `BACKEND_ALLOWED_ORIGINS` to exact frontend origins, and configure production machine-client authentication. CORS preflights are handled without cookies/credentials; unknown browser origins are rejected. Origin checks are not user authentication: non-browser clients can forge Origin headers, so keep per-IP limits, edge/WAF controls and provider quotas enabled. Public frontend configuration is not a place for secrets.

## Production controls and limitations

Repository configuration is not proof that a deployment is production-ready. Configure and verify the following in the hosting project:

- Enable edge/WAF rules and distributed rate limiting for `/api/*` and `/v1/*`.
- Keep Preview credentials separate from Production credentials and enable Preview Deployment Protection.
- Set provider quotas/spend alerts and monitor 429/503/504, latency, memory and function duration.
- Run authenticated smoke tests against the deployed preview and production origins after environment changes.
- Verify custom-domain TLS and exact allowed origins.

The in-process rate-limit stores and concurrency guards are per serverless instance. They do not provide distributed quotas or volumetric DDoS protection. Some generation/image/session state is process-local and may not survive a cold start or be shared across instances; durable shared storage is required before relying on cross-instance read-after-write behavior.

Do not claim deployment success from source CI alone. A real deployment smoke test requires available Vercel build quota, correct server-side environment variables and verified project settings.

## Shared quota backend and provider budget

Production deployments that use server-managed AI or image credentials must configure
both `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN`. The backend uses Redis
atomic sorted-set scripts for shared sliding-window limits across serverless replicas.
The global server-managed upstream budget is controlled by
`MUNGIL_UPSTREAM_AI_HOURLY_CAP` (default 120, maximum 10,000 requests/hour).

If the shared Redis backend is absent in production, requests that would spend a
server-managed upstream credential fail closed rather than falling back to a
per-instance spend counter. A configured Redis outage also fails closed. Local
deterministic generation and requests using caller-supplied provider credentials are
not charged to the server-managed provider budget.

These controls are application-level quotas, not a substitute for provider-side
billing alerts/spend caps, a WAF, DDoS mitigation, or identity/tenant authorization.
Origin/CORS remains a browser-origin and CSRF signal, not user authentication.

## Quota-aware deployment policy

## Canonical target

- Repository: `bowoheru37-crypto/MungilEngine`
- Vercel project: `mungil-engine` (team `saung4`)
- Do not deploy this repository through duplicate projects such as `mungil-engine-nf8k`.

## Quota-aware release flow

1. Develop each change on a feature branch and open a pull request.
2. Run source validation in GitHub Actions: Web/TypeScript tests, type-check/build, Android CI, security/dependency checks, and any focused regression workflow required by the change.
3. Avoid automatic Preview Deployments on every PR update; create a preview manually only when a release candidate requires live validation.
4. Group independent, review-ready changes into one release PR targeting `main`. Reconcile the release branch with the current `main` first.
5. Merge the release PR once, after exact-head source checks pass. This should cause one production deployment from `main`.
6. Verify that deployment reaches `READY`, then run production smoke checks for health/readiness, key API routes, static assets, and the changed feature paths.
7. Record the deployed commit SHA and deployment URL. Do not retry a failed quota-limited deployment repeatedly; wait for the rolling quota window or use an approved plan change.

## Safety rules

- A Vercel quota failure is a deployment blocker, not a source-test failure.
- A green GitHub Actions run does not prove production deployment or live integration acceptance.
- Never merge an untested combined head merely because the component PR heads passed independently.
- Keep secrets in Vercel Sensitive environment variables. Never commit token values or print them in CI logs.
- Do not use another Vercel project to bypass the canonical project's quota.

## Server API token generation and provisioning

Generate a server-only gateway token locally in either of these ways. For a browser-based copy interface, open `/mungil-api-token.html` on the deployed MungilEngine HTTPS site. The page uses Web Crypto in the current browser tab and provides separate **Copy Key**, **Copy Value**, and **Copy Key + Value** actions. It does not send or persist the generated secret.\n\nFor a terminal workflow, use Node.js 24 or newer:

```bash
node scripts/mungil-api-token.mjs
```

The command prints only the token value, ready to copy into the Vercel environment-variable **Value** field.

For a labeled Vercel form:

```bash
node scripts/mungil-api-token.mjs --vercel
```

Set **Key** to `MUNGIL_API_TOKEN` and paste the generated value into **Value**. The generator uses Node's cryptographic random source to create 48 bytes (384 bits) and encodes them as 64 URL-safe characters. It does not write the secret to a file, commit it, transmit it, or configure Vercel.

In Vercel, open the canonical `mungil-engine` project → Settings → Environment Variables. Add the variable to Production, Preview and Development as required, using the **Sensitive** type when available. Save, then redeploy the relevant environment. Do not add a `VITE_` prefix or expose the value to browser code.

Verify the integration with an authorized server-to-server request using `Authorization: Bearer <token>`. A missing/invalid production token should be rejected. Never paste the token into GitHub, source files, logs, issues, or chat. If lost, generate a replacement and update Vercel; rotating the token invalidates callers still using the old value.

Run the generator tests with:

```bash
node --test scripts/mungil-api-token.test.mjs
```

## Vercel and Cloud Run environment parity

| Variable | Vercel Primary | Cloud Run Backup | Visibility | Notes |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | `production` | `production` | Server | Required for static `dist/` serving in `server.ts` |
| `PORT` | Managed | `3000` or Cloud Run `PORT` | Server | `server.ts` binds `0.0.0.0:${PORT}` when `serveFrontend: true` |
| `MUNGIL_API_TOKEN` | Required (32–512 B) | Required (32–512 B) | Secret Manager / Env | Generate independently per platform; never expose in `VITE_*` |
| `PUBLIC_APP_ORIGIN` | Primary HTTPS origin | Backup HTTPS origin | Server | Exact scheme + host, no wildcard |
| `BACKEND_ALLOWED_ORIGINS` | Primary + backup origins | Primary + backup origins | Server | Needed so Vercel browser builds can call Cloud Run backup via CORS |
| `MCP_ALLOWED_ORIGINS` | Primary + backup origins | Primary + backup origins | Server | Exact browser origins for MCP HTTP routes |
| `MUNGIL_TRUST_PROXY_HOPS` | Optional (`0..8`, default `1`) | Optional (`0..8`, default `1`) | Server | Automatic `1` when `VERCEL=1` or `K_SERVICE` is set |
| `GEMINI_API_KEY` / provider keys | Configured | Mirrored | Secret Manager / Env | Keep server-side only |
| `VITE_BACKEND_URL` | Empty (same-origin) | Empty or primary URL | Public build-time | Remote origins must use HTTPS |
| `VITE_FAILOVER_BACKEND_URL` | Cloud Run HTTPS URL | Empty | Public build-time | Enables automatic failover in browser `backendFetch()` |

## Multi-platform outage and recovery playbook

1. **Automated Pre-Deploy Check (Local & CI)**:
   - Run `npm test && npm run lint && npm run build && node scripts/verify-failover-smoke.mjs`.
2. **Primary (Vercel) Outage Response**:
   - Confirm Cloud Run service health via `GET https://<cloud-run-url>/api/health/ready` (`ok: true, ready: true, platform: "cloud-run"`).
   - For browser users already loaded or cached via PWA, `backendFetch()` fails over automatically to `VITE_FAILOVER_BACKEND_URL`.
   - For full-site ingress outage, point DNS / CDN active origin to the Cloud Run custom domain mapping (which also serves `dist/index.html` directly).
3. **Failback Verification**:
   - Confirm Vercel `/api/health/ready` returns HTTP `200` (`platform: "vercel"`).
   - Verify `probeBackendFailoverHealth()` or reload traffic routes back to `primary`, restore DNS if switched, and audit error/rate-limit metrics on both hosts.

## Current configuration warning

At the 10 December 2026 audit, the canonical Vercel project contained the keys `MUNGIL_API_TOKEN`, `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN`, but their values were empty. The project also contains 50 empty provider-slot secrets across T2I/I2V/T2V/WEB/APK plus `MUNGIL_AI_ROTATION_ENABLED=false` and a `MUNGIL_AI_ROTATION_CATALOG` metadata value. Current main-branch source does not read the rotation flag/catalog or most numbered slot keys; they are placeholders, not live adapters. The 50 slots were not copied into `.env.example`. See [AI Provider Setup and Rotation](AI_PROVIDER_SETUP_AND_ROTATION.md) for the adapter inventory and cost policy. Live readiness and authenticated-smoke blockers are maintained in [Roadmap and Status](ROADMAP_AND_STATUS.md). Never paste production secret values into documentation, issues or chat.
