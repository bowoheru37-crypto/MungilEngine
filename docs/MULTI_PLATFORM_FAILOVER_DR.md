# Multi-Platform Deployment & Disaster Recovery (Vercel Primary + Google Cloud Run Backup)

Updated: 8 December 2026

## 1. Architecture Summary

MungilEngine runs one shared Express + Vite application across both primary and failover hosts so routes, validation, security limits, and client contracts stay identical:

| Role | Platform | Entrypoint | Platform Detection |
| --- | --- | --- | --- |
| Primary Hosting | Vercel (Edge + Serverless Node) | `api/[...path].ts` -> `createApp({ serveFrontend: false })` | `VERCEL=1` (`platform: 'vercel'`) |
| Warm Backup / Recovery | Google Cloud Run / Google AI Studio | `npm start` (`NODE_ENV=production node server.ts`) | `K_SERVICE=<service-name>` (`platform: 'cloud-run'`) |
| Local Authoring | Local Node / Vite dev | `npm run dev` (`tsx server.ts`) | `platform: 'node'` |

- **Edge Proxy IP Resolution (`src/engine/serverSafety.ts`)**: `resolveTrustedProxyHops()` automatically sets Express `trust proxy` to `1` behind both Vercel (`VERCEL=1`) and Google Cloud Run (`K_SERVICE`), while defaulting to `0` on unproxied Node hosts and honoring bounded explicit overrides (`MUNGIL_TRUST_PROXY_HOPS=0..8`).
- **Health & Readiness Endpoints (`server.ts`, `src/engine/canonicalContracts.ts`)**:
  - `GET /api/health` and `GET /api/health/ready` return `Cache-Control: no-store` and a validated `RuntimeHealthContract` payload (`ok`, `ready`, `engine`, `contractVersion`, `platform`, `storageMode`, `uptimeSec`, `timestamp`).
  - During `SIGTERM` / `SIGINT` container drain on Cloud Run, `/api/health/ready` flips to `503` (`ready: false`) while in-flight requests finish cleanly within the 5-second drain window.
- **Browser Failover Client (`src/engine/backendConfig.ts`)**:
  - `VITE_BACKEND_URL` points to the primary backend (empty for same-origin Vercel deployment).
  - `VITE_FAILOVER_BACKEND_URL` points to the warm HTTPS Cloud Run backup origin (for example `https://<cloud-run-service>.run.app`).
  - `fetchWithBackendFailover()` fails over automatically from primary to backup only on network errors, timeouts, or `502`/`503`/`504`/`520..529` gateway outages. Client/auth/validation rejections (`4xx`) never trigger failover.
  - Warm backup routing stays sticky during `DEFAULT_FAILOVER_COOLDOWN_MS` (`30_000` ms) to avoid repeated timeout delays, and `probeBackendFailoverHealth()` restores primary routing once `/api/health` recovers.

## 2. Environment Parity Matrix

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

## 3. Cloud Run Build & Runtime Requirements

- Use build command `npm run build` and start command `npm start` (`node server.ts`).
- `server.ts` and all transitive `src/engine/*` runtime modules use native `.ts` specifiers compatible with Node 22+ ESM type-stripping (`node server.ts`).
- Configure Cloud Run startup/liveness probes against `/api/health/ready` (HTTP GET, non-cached).
- Keep `BACKEND_ALLOWED_ORIGINS` updated on Cloud Run whenever a new custom domain or Vercel production origin is added so failover CORS preflights succeed.

## 4. Known Limitations & Non-Claims

- **Process-Local State**: Rate-limit counters, MCP session stores, generation job history, and forged image caches are process-local in both Vercel functions and Cloud Run instances (`storageMode: 'process-local'`). Failover keeps API capabilities online, not in-flight session memory across platforms. Persistent cross-platform shared state requires external storage (database/object store).
- **Cloudflare / DNS Failover**: Client-side `fetchWithBackendFailover()` recovers `/api/*` and `/v1/*` requests when the browser still loads the static shell or cached PWA assets. If the primary origin HTML itself is unreachable, front both origins with DNS health checks or Cloudflare Load Balancing pointing to the Cloud Run service URL.
- **No Unverified External Smoke Claim**: Automated repository verification tests failover locally against a simulated `503` primary and a live `NODE_ENV=production K_SERVICE=... node server.ts` process (`npm run build && node scripts/verify-failover-smoke.mjs`). External Vercel/Cloud Run project deploys must be smoke-tested against their live URLs after secret provisioning.

## 5. Outage & Recovery Playbook

1. **Automated Pre-Deploy Check (Local & CI)**:
   - Run `npm test && npm run lint && npm run build && node scripts/verify-failover-smoke.mjs`.
2. **Primary (Vercel) Outage Response**:
   - Confirm Cloud Run service health via `GET https://<cloud-run-url>/api/health/ready` (`ok: true, ready: true, platform: "cloud-run"`).
   - For browser users already loaded or cached via PWA, `backendFetch()` fails over automatically to `VITE_FAILOVER_BACKEND_URL`.
   - For full-site ingress outage, point DNS / CDN active origin to the Cloud Run custom domain mapping (which also serves `dist/index.html` directly).
3. **Failback Verification**:
   - Confirm Vercel `/api/health/ready` returns HTTP `200` (`platform: "vercel"`).
   - Verify `probeBackendFailoverHealth()` or reload traffic routes back to `primary`, restore DNS if switched, and audit error/rate-limit metrics on both hosts.
