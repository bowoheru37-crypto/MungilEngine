# MungilEngine Vercel Testing and Release Gates

**Audit date:** 10 December 2026  
**Canonical repository:** `bowoheru37-crypto/MungilEngine`  
**Canonical branch:** `main`  
**Vercel project:** `mungil-engine`  
**Vercel team:** `Saung` (Hobby)  
**Vercel project ID:** `prj_PEcAIJYV9Mc8jWNVZY68CPyxgHy6`  
**Current audited main SHA:** `d7c7e452fad5588531ff975c8ca0c04409eac91e`  
**Runtime configured in Vercel:** Node.js 24.x

This document is the operational companion to [Master Product Roadmap](MASTER_PRODUCT_ROADMAP.md) and [Roadmap and Status](ROADMAP_AND_STATUS.md). It records test boundaries and release gates; it does not override source code, CI results, or live Vercel configuration.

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
| Android platform | Existing Gradle application and runtime adapters | API 21 is a target only after dependency audit and emulator/device evidence. |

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

## 5. Current implementation result — 10 December 2026

### DONE

- Canonical repository and main SHA rechecked.
- Vercel project `mungil-engine`, team, Node.js runtime, deployment state, SSO protection, and environment-variable names/targets inspected.
- Isolated Vercel Sandbox opened; repository cloned at exact main SHA with a clean initial worktree.
- Main baseline: `npm test` reported 586 passed, 0 failed, 1 skipped; `npm run lint` passed; `npm run build` passed.
- Production readiness bug corrected locally: missing production bearer token and missing shared Redis no longer report a healthy readiness state.
- Regression assertions added for missing production auth/quota and readiness while draining.
- Updated source test run: 586 passed, 0 failed, 1 skipped; TypeScript check passed; production build passed.
- Build still reports the existing >500 kB chunk warning; main entry is approximately 1,159.39 kB raw / 345.89 kB gzip. This patch adds server/test tooling only and does not add browser bundle code.
- `scripts/verify-failover-smoke.mjs` passes with a local HTTPS Upstash fixture. `scripts/validate-cloud-run-deployment.mjs` passes its local production emulation: readiness/security/load/image/config gates passed; 45/45 requests succeeded at 15 concurrency, 127.3 req/s, p95 244.9 ms, RSS delta 32.3 MB. The local fixture validates HTTPS and API wiring only; it does not prove real Redis atomicity or multi-instance quotas.
- Main branch protection was not changed.

### PARTIAL

- Route-level bearer auth, exact-origin CORS, request-size bounds, concurrency guards, process-local rate limits, and an atomic Upstash quota adapter already exist.
- Modern MCP stateless JSON request handling exists alongside legacy handling; full 2026-07-28 transport conformance is not established.
- Provider adapters and registry exist in parts; credentials and production task-specific rotation are not established.
- Canonical contract and compiler/VM conformance are substantial but not complete across all targets.

### IN PROGRESS

- Production readiness gate patch is being prepared for review on `hardening/production-readiness-gates-20261210`.
- Roadmap, issue/PR disposition, and Vercel test runbook are being synchronized to this audit.

### BLOCKED

- Production machine-to-machine auth cannot be validated until a real `MUNGIL_API_TOKEN` is configured.
- Distributed production quota cannot be validated until Upstash URL/token are configured and reachable.
- End-user identity and per-user/project tenant authorization remain unproven; allowed Origin is not identity.
- Live provider integrations cannot be accepted without real credentials and account/region availability.
- Authenticated preview runtime smoke remains dependent on valid Vercel access for protected deployment URLs.
- Vercel's function build/type-check log still emits TS2688 (`Cannot find type definition file for 'node'`) even though the Vercel Sandbox `bun install --frozen-lockfile` and `bun run lint` pass. `@types/node` was moved to production dependencies without changing the lockfile; recheck Vercel function packaging and resolve the diagnostic before claiming a clean Vercel build.

### NEEDS VERIFICATION

- Exact PR-head GitHub Actions checks after the latest smoke-fixture/package changes are published.
- Resolve the Vercel function TypeScript TS2688 diagnostic; deployment currently reaches READY, but this diagnostic remains visible in build events.
- Preview deployment from the patch branch and application smoke with authorized Vercel access.
- Readiness transition to 200 after real auth and Upstash secrets are configured.
- Multi-instance quota, tenant isolation, provider spend ceilings, and live provider integration.
- Android API 21 emulator install/launch smoke for debug and minified release APKs now passes on main after PR #307; API 36 GLES3 instrumentation also passes. Physical low-end device, ARMv7/ARM64, long-run, thermal and battery profiling remain.
- Physical low-end Android profiling, browser bundle split, 3D/GLES fallbacks, audio/physics soak, and memory pressure.

## 6. Dependency-ordered active work

| Order | Work | Current tracking |
|---:|---|---|
| 1 | API 21 smoke and compatibility | PR #307 merged as `d7c7e45`; issue #265 now tracks physical-device follow-up |
| 2 | Brave Search canonical adapter | PR #285 |
| 3 | Pollinations image adapter; reconcile overlapping Brave work | PR #287 depends on #285 |
| 4 | Task-specific provider pools and rotation gates | PR #284; depends on canonical adapters, secrets and shared quotas |
| 5 | Provider setup documentation | PR #283; must reflect merged, tested implementation |
| 6 | Backend identity, tenant ownership, distributed quotas and spend caps | Issue #110 |
| 7 | LM Studio/Zod security remediation | Issue #183 |
| 8 | Canonical engine contracts and deterministic subsystems | Issue #113 |
| 9 | Typed source language, AST, semantic checker, Typed IR, verifier and backends | Issue #114 |
| 10 | MCP modern/legacy protocol and transport conformance | Issue #121 |
| 11 | Import/interchange safety | Issue #134 |
| 12 | Domain standard library, math/geometry/physics/media/engineering modules and API 21 | Issue #265 |
| 13 | Quality governance and release maturity | Issue #106 |

Current open PR inventory after PR #307 merge: #314, #287, #285, #284, #283. Branch comparison against main SHA `d7c7e45`: #314 is mergeable and one commit behind current main; #287 is 31 ahead / 23 behind; #285 is 14 ahead / 23 behind; #283 and #284 are each 2 ahead / 23 behind. PR #287's head contains #285's head as an ancestor and changes all nine files touched by #285 plus Pollinations-related files; #285 is a subset, not separate work. PR #283 and #284 both edit `.env.example`, so their environment changes must be reconciled into one canonical file. Re-query GitHub before each execution batch; this table is a dated snapshot.

## 7. Release decision

**Release status: HOLD for production backend readiness.** The source test suite and build pass, but missing production auth and shared quota credentials are genuine blockers. Do not merge or deploy a change solely because the Vercel project says READY. Keep branch protection unchanged and merge only through the repository's existing review and required-check policy.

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


## Production deployment verification — 19 December 2026 (PR #504)

- Canonical project: `mungil-engine`; production deployment for main SHA `069d7399c053ac89d451e5d014c819b67166a864`: `dpl_EsMbfEAHSqF4hexiriFzgFGCizoQ`, state READY.
- Vercel build log: Bun 1.4.4 recognized the Bun 1.4.x lockfile; frozen install checked 659 installs across 759 packages with no changes; `bun run build` completed and Vite reported success.
- Production domain `mungil-engine.vercel.app` is attached and verified.
- Environment settings provisioned/updated in Vercel: `MUNGIL_API_TOKEN`, `MUNGIL_OAUTH_ENCRYPTION_KEY`, `MUNGIL_PROVIDER_VAULT_KEYRING`, `MUNGIL_REDIS_REST_TOKEN`, `FIREBASE_WEB_API_KEY`, and bounded `MUNGIL_UPSTREAM_AI_HOURLY_CAP=120`. Existing `MUNGIL_REDIS_REST_URL` points to the active Upstash Mungil database. Values remain server-side and are intentionally not copied into docs.
- External probes to `/api/health` and `/api/health/ready` returned HTTP 429 with `x-vercel-mitigated: challenge`; the application handler was not reached. Mark live readiness INCONCLUSIVE, not pass/fail. No firewall bypass or protection weakening was performed.
- No Vercel runtime errors were returned in the inspected window; this is not a substitute for a successful readiness request because the edge challenge prevented the probe.
- Cloud Run image build/smoke passed in GitHub Actions, but the actual Cloud Run deploy step was skipped because required deployment configuration is unavailable.

**Acceptance remains blocked** until an authenticated/owner-side smoke path reaches the application handler and confirms readiness, shared Redis behavior, API authentication, identity/tenant authorization, and provider limits. Do not turn off Vercel Security Checkpoint as a workaround. `GEMINI_API_KEY` and Google OAuth client secret still require real provider-issued credentials.