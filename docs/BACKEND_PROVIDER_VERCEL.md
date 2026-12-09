# Vercel backend deployment and provider switching

## Architecture

The Express application is the single route implementation for local and hosted modes.

**Canonical repository and deployment target — verified 9 December 2026:** GitHub `bowoheru37-crypto/MungilEngine`, production branch `main`; Vercel project `mungil-engine` (`prj_PEcAIJYV9Mc8jWNVZY68CPyxgHy6`), Vite, region `sin1`, project Node setting `24.x`. Do not use `mungil-engine-nf8k` for development, preview or production. Local `.vercel/` project linkage must remain ignored and uncommitted.

The production deployment for main commit `04c959e30667e39d68211d3feee2ca08216c32dd` reached READY. Its build log selected Node 26.x because the package's previous `engines.node` range `>=22 <27` overrode the project setting. PR #260 is now merged at `4c088df067d8c04825c91ef9bfc340861f1dfe29`, pinning `engines.node` to `24.x`; exact-head Web Node 22/24/26, Android, GLES3 instrumentation, CodeQL, Dependency Review and Cloud Run checks passed. The merge commit has not yet been deployed to canonical Vercel because the daily deployment quota is exhausted, so the live build's Node 24 selection remains NEEDS VERIFICATION. The #259 build also logged TS2688 (missing `node` type definitions), browser `fs` externalization from `wabt`, and large JS chunks. These are separate outstanding findings and deployment READY alone is not acceptance.

The active edge configuration is enabled with Bot Protection challenge and a valid 300 requests / 60 seconds / IP guard on `/api` and `/v1`. Selected managed rules remain in log mode. This edge configuration does not provide application identity or per-user/project authorization. Secret values were not accessed. See issue #110 for production acceptance gates.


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

See [Multi-Platform Deployment & Disaster Recovery](MULTI_PLATFORM_FAILOVER_DR.md) for the full env parity matrix and outage playbook.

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
