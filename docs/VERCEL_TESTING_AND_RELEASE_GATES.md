# MungilEngine Vercel Testing and Release Gates

**Audit date:** 10 December 2026  
**Canonical repository:** `bowoheru37-crypto/MungilEngine`  
**Canonical branch:** `main`  
**Vercel project:** `mungil-engine`  
**Vercel team:** `Saung` (Hobby)  
**Vercel project ID:** `prj_PEcAIJYV9Mc8jWNVZY68CPyxgHy6`  
**Current audited main SHA:** `2eea949b55f16b85df0638d71267792f0ba7941c`  
**Runtime configured in Vercel:** Node.js 24.x

This document is the operational companion to [Roadmap and Status](ROADMAP_AND_STATUS.md) and [Backend and Vercel Operations](BACKEND_AND_VERCEL.md). It records test boundaries and release gates; it does not override source code, CI results, or live Vercel configuration.

## 1. Canonical ownership and anti-duplication rules

| Capability | Canonical owner | Integration rule |
|---|---|---|
| HTTP lifecycle, middleware, route composition | `server.ts` | Do not create a second Express app or parallel route registry. |
| Bearer parsing, constant-time token verification, bounded concurrency | `src/engine/serverSafety.ts` | Reuse existing helpers; do not duplicate auth primitives. |
| Deployment origin policy | `src/engine/deploymentOrigins.ts` | Exact normalized origin allowlists only; Origin/CORS is not user identity. |
| Distributed quotas | `src/engine/upstashQuotaStore.ts` | One shared atomic store; no silent production fallback to per-process counters. |
| Runtime readiness and health schema | `src/engine/canonicalContracts.ts` | Keep response shape versioned and validated. |
| MCP transport and protocol policy | `src/engine/mcpHttpSecurity.ts`, `src/engine/mcpRouter.ts` | Keep legacy and modern protocol paths explicit; do not infer transport conformance from version constants. |
| Mungil source frontend and typed IR | Existing compiler modules under `src/game` | One lexer/parser/AST/semantic checker/Typed IR/verifier. |
| MBIN2 and VM | Existing bytecode/VM modules | Preserve MBIN2 v2 and legacy wire compatibility. |
| AI provider registry | `src/engine/aiProviderRegistry.ts` and existing task adapters | Registry metadata is not a credential, adapter, or proof of provider availability. |
| Android platform | Existing Gradle application and runtime adapters | Android `minSdk 21` is merged; API 21 debug/minified-release emulator smoke passes, while physical low-end device profiling remains outstanding. |

Before adding a subsystem, search its existing owner, tests, ABI, and open PRs. Extend the canonical owner or add a narrow adapter; do not add another parser, VM, scheduler, provider registry, renderer, or asset-state owner.

## 2. Vercel environment snapshot

The Vercel project was inspected without decrypting secrets. There were **97 environment-variable entries** across Production, Preview, and Development.

Critical values observed empty at audit time:

- `MUNGIL_API_TOKEN`
- `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN`
- `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `META_MODEL_API_KEY`
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
- Base44 URL, app ID, and PAT entries
- Provider-specific API-key slots for T2I, I2V, T2V, web search, and APK generation

Some non-secret model identifiers and provider catalog metadata were populated. Empty secret slots are intentionally not treated as usable providers. Never commit credentials, copy them into client bundles, or fabricate values to make a health check green.

**Required operator configuration (not performed by this audit):**

1. Set a cryptographically random server-only `MUNGIL_API_TOKEN` (at least 32 bytes) for the environments that use machine-to-machine routes.
2. Set both Upstash REST URL and token in each environment that needs distributed rate/quota enforcement.
3. Confirm the intended Firebase/OAuth identity project and tenant model before implementing end-user authorization; do not assume an app ID is an authorization policy.
4. Add only real provider credentials that are approved for the account and region. Keep unused slots empty and provider rotation disabled until the adapters and shared quota checks are verified.
5. Read back variable names and targets after configuration without printing secret values.

## 3. Health and readiness contract

- `GET /api/health` is a liveness endpoint. It must remain available to indicate that the process can answer.
- `GET /api/health/ready` is a deployment-readiness endpoint. In production it must fail closed when the required machine API bearer token is absent/weak or the shared Upstash quota store is absent/unreachable.
- A process-local limiter may be used in local development/test only. It is not deployment-wide protection across Vercel serverless instances.
- A healthy compiler/frontend alone is not enough to declare the production backend ready.
- Do not use CORS success, an allowed Origin, Referer, or Fetch Metadata as proof of user identity or tenant authorization.

The 10 December hardening update changes the readiness predicate to include production API authentication and shared quota availability. It does not introduce end-user login or tenant ownership; those remain explicit security work.

## 4. Vercel test strategy

Use the canonical `mungil-engine` project and separate source tests from live deployment tests.

### A. Isolated Vercel Sandbox

1. Clone the exact Git commit under test, not a moving branch name after the clone.
2. Record `git rev-parse HEAD`, branch, and `git status --short`.
3. Install dependencies without modifying the repository lockfile.
4. Run the repository test script, TypeScript check, production build, and targeted integration tests.
5. Record exact command, exit status, test counts, skipped tests, and build warnings.
6. Run server integration tests with explicit production-mode environment fixtures and no production secrets; readiness must be false when required dependencies are absent.
7. Remove generated `dist/` and `node_modules/` artifacts before creating a patch or commit.

**Lockfile/toolchain result:** Vercel build logs identify the lockfile as generated by Bun 1.4.x and use Bun 1.4.4. The sandbox initially tried Bun 1.3.5, which could not parse this lockfile; switching to Bun 1.4.4 resolved the mismatch. `bun install --frozen-lockfile` passed with no lockfile changes. Use Bun 1.4.4 (or the exact version pinned by the Vercel build) for reproducible installs; do not regenerate the lockfile with an older Bun version.

### B. GitHub exact-head CI

For every implementation PR, require applicable checks on the exact current PR head:

- Web tests and TypeScript on supported Node versions (currently Node 22/24/26 where configured).
- Production Vite build.
- Android JVM, debug/release APK, R8, and GLES3 instrumentation.
- CodeQL and Dependency Review.
- Contract fixtures and cross-target tests for any compiler/ABI change.
- Security and malformed-input tests for any route, parser, importer, or verifier change.

Historical green checks do not validate a newer commit. A skipped optional live integration is not a passed live integration.

### C. Vercel Preview and production runtime

1. Deploy only from the review branch after exact-head CI is green.
2. Use Vercel's configured access controls. Preview/deployment URLs may require Vercel authentication; do not disable SSO or weaken deployment protection to make automation easier.
3. If automation needs access, use an explicitly configured Vercel Protection Bypass mechanism with a secret kept outside source control and rotate it according to the team's policy. Never print it in logs.
4. Test `/api/health` and `/api/health/ready` separately.
5. Verify expected 503 readiness while required secrets are missing; verify readiness can become 200 only after valid credentials and a successful shared-store ping.
6. Test authorized and unauthorized MCP/Base44 machine calls, exact-origin browser requests, invalid Origin, malformed/oversized JSON, rate limits, timeouts, and Redis failure.
7. Test multi-instance quota behavior against the real shared Redis service; a single sandbox process cannot prove distributed quota correctness.
8. Record deployment ID, source SHA, runtime logs, HTTP status, and sanitized response body. Never expose bearer tokens or provider keys.

Vercel project production state `READY` means the deployment build completed; it does not by itself prove application readiness, configured credentials, tenant security, provider availability, or production smoke success.

## 5. Current release status

This document owns the Vercel test method and release gates, not a second status ledger. The current commit, deployment state, environment blockers, open PRs and acceptance results are maintained in [Roadmap and Status](ROADMAP_AND_STATUS.md). The backend configuration and failover contract is maintained in [Backend and Vercel Operations](BACKEND_AND_VERCEL.md).

For the 10 December 2026 baseline: PR #314, PR #315 and PR #319 are merged; production deployment for the current mainline has reached READY, but the three server-token/Upstash environment values are empty and direct health requests are blocked by the Vercel Security Checkpoint 429. Do not infer application readiness from a READY deployment.

## 8. Official references

- [Vercel Sandbox](https://vercel.com/docs/sandbox) — isolated execution and test environments.
- [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection) — protected preview/deployment access.
- [Vercel Protection Bypass](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection) — controlled automation access without weakening general protection.
- [Express behind proxies](https://expressjs.com/guide/behind-proxies/) — configure `trust proxy` only to match the actual proxy topology.
- [Upstash Rate Limit TypeScript overview](https://upstash.com/docs/redis/sdks/ratelimit-ts/overview) and [algorithms](https://upstash.com/docs/redis/sdks/ratelimit-ts/algorithms) — serverless-friendly shared rate-limiting considerations.
- [Android platform compatibility](https://developer.android.com/guide/practices/compatibility) — `minSdkVersion` and API-level compatibility.
- [Android 5.0 / API 21 platform release](https://developer.android.com/tools/releases/platforms) — API 21 platform baseline.
- [MCP 2026-07-28 Streamable HTTP](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/basic/transports/streamable-http.mdx) — request framing, headers, Origin validation and cancellation.
- [MCP 2026-07-28 changelog](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/changelog.mdx) — stateless core and transport changes.


## Official technical references

- TypeScript 5.1 release notes — type-definition lookup and `typeRoots` guidance for TS2688: https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-1.html
- Bun install configuration and public hoisting/linker behavior: https://bun.sh/docs/runtime/bunfig and https://bun.sh/docs/pm/isolated-installs
- Android `Window.OnFrameMetricsAvailableListener` (API 24): https://developer.android.com/reference/android/view/Window.OnFrameMetricsAvailableListener
- Android `NetworkCapabilities` (API 23): https://developer.android.com/reference/android/net/NetworkCapabilities
- Android legacy `ConnectivityManager.getActiveNetworkInfo()` compatibility reference: https://developer.android.com/reference/android/net/ConnectivityManager#getActiveNetworkInfo()
- Upstash Redis REST API: https://upstash.com/docs/redis/features/restapi
- Brave Search API authentication: https://api.search.brave.com/app/documentation
- MCP protocol changelog and versioned specification: https://modelcontextprotocol.io/specification/draft/changelog
