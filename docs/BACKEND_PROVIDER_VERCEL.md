# Backend provider and Vercel deployment

## Default deployment

Vercel is the default hosted backend. The existing Express routes are exported through
`api/[...path].ts`; local development continues to use `server.ts` and the same
`createApp()` route implementation.

- `/api/*` is served by the Vercel Node.js Function.
- `/v1/*` is rewritten to the same Function and normalized back to the existing Express route.
- Vercel Functions are pinned to Singapore (`sin1`) to reduce round-trip latency for Indonesia.
- The Function max duration is capped at 30 seconds. Gemini SDK calls use a 20-second request timeout, one attempt (no automatic retries), a 256-token output ceiling, and a per-instance client. Long-running generation should move to a queue/job architecture rather than holding an HTTP invocation open.
- API responses are marked `no-store`; static frontend assets remain CDN-managed.

Leave `VITE_BACKEND_URL` empty for same-origin Vercel hosting. No client-side secret is required.

## Vercel project setup

1. Import `bowoheru37-crypto/MungilEngine` into Vercel and select the `main` production branch.
2. Keep the Vite build command as `npm run build` (or the package manager's equivalent) and output directory as `dist`.
3. Set the project root to the repository root.
4. Configure these Environment Variables for Production and Preview as needed:
   - `GEMINI_API_KEY`: server-only provider key. Never prefix it with `VITE_`.
   - `PUBLIC_APP_ORIGIN`: canonical frontend origin for a custom domain or local deployment (scheme + host, no path). Vercel deployment and production origins are also read from trusted Vercel system environment variables; enable automatic exposure of System Environment Variables in Project Settings.
   - `MCP_ALLOWED_ORIGINS`: optional comma-separated exact additional UI origins allowed to call MCP.
   - `BACKEND_ALLOWED_ORIGINS`: optional comma-separated exact UI origins for a separately hosted backend.
   - `VITE_BACKEND_URL`: leave blank for Vercel same-origin mode; otherwise set an absolute HTTPS backend base URL, for example `https://api.example.com/mungil`.
5. Redeploy after changing environment variables. Vite's `VITE_*` values are compiled into the public browser bundle and are not secrets.
6. Verify `/api/health`, `/api/ai/guide`, `/api/images/generate`, `/v1/generations`, and `/api/mcp` with valid and invalid requests.

## Switching backend provider

The browser uses one adapter: `src/engine/backendConfig.ts`.

| Mode | Configuration | Behavior |
| --- | --- | --- |
| Vercel (default) | `VITE_BACKEND_URL=` | Same-origin relative API paths |
| External backend | `VITE_BACKEND_URL=https://api.example.com/base` | All adapter-managed API calls use that backend |
| Return to Vercel | Clear `VITE_BACKEND_URL` and redeploy | Same-origin routing restored |

An external backend must implement the same HTTP contracts and routes. Configure its CORS allow-list with the exact frontend origins in `BACKEND_ALLOWED_ORIGINS`. If browser clients call MCP, also configure `MCP_ALLOWED_ORIGINS`. The server never trusts the incoming `Host` or forwarded-host headers to infer a same-origin allow-list; it uses `PUBLIC_APP_ORIGIN` and Vercel's deployment/production URL environment variables. Do not use wildcard origins with credentials. Use HTTPS only in production.

Only public API base URLs belong in `VITE_*`. Keep API keys, database credentials, signing secrets, and provider tokens in server-side environment variables.

## Vercel security and reliability controls

The repository config adds baseline response headers, disables API caching, and sets a nearby Function region. Complete these platform controls in the Vercel Dashboard:

- Enable Vercel Firewall managed rules and rate limiting for `/api/*` and `/v1/*`; start with conservative per-IP thresholds and tune from observed traffic.
- Add bot and abuse rules; block known abusive sources and challenge suspicious traffic where available.
- Enable Deployment Protection for Preview deployments.
- Enable spend alerts / usage notifications and set project budgets where available.
- Review Function logs, error rates, 429/503/504 responses, duration, and memory after every release.
- Keep production secrets scoped to Production; use separate credentials for Preview.
- Use Vercel's built-in TLS and custom-domain certificate management. Do not forward client-supplied proxy headers as trusted identity.

Important: the in-process concurrency gate is only a per-instance safety limit. It is not distributed rate limiting and does not stop volumetric DDoS traffic. Vercel Firewall/edge controls are required for that. Multi-region Function failover and some advanced firewall/observability features depend on the Vercel plan.

## Known constraints / next P0 work

- Generation records and image sessions are currently held in process memory. Serverless instances are ephemeral and not shared; GET-after-POST may land on another instance. Move job/session state to a durable shared store before relying on cross-instance persistence.
- Add authentication and per-user quotas before exposing expensive provider operations publicly.
- Add a shared rate limiter (for example Redis-backed) after selecting and provisioning the store.
- Add upstream request timeouts/cancellation and provider spend limits.
- Test Vercel deployment with real credentials and the target plan; repository CI cannot prove Dashboard Firewall, environment, domain, or spend settings.
- Do not claim DDoS protection or production readiness from repository configuration alone.

## References

- [Vercel Functions limits](https://vercel.com/docs/functions/limitations)
- [Vercel production checklist](https://vercel.com/docs/production-checklist)
- [Vercel function regions](https://vercel.com/docs/functions/configuring-functions/region)
- [Vercel project configuration](https://vercel.com/docs/project-configuration)
- [Vercel environment variables](https://vercel.com/docs/environment-variables)
- [Vercel function duration](https://vercel.com/docs/functions/configuring-functions/duration)
