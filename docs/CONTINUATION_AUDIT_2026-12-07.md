# MungilEngine Continuation Audit — 7 December 2026

**Audit time:** 17:05 WIB (Asia/Jakarta)  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Base:** `main` (branch created from the current remote ref)  
**Scope:** repository metadata, open PR/issues, README, package manifest/lock, backend middleware, HTTP integration tests, architecture/technical contracts and live roadmap.

This is an evidence-based continuation checkpoint. Its baseline findings were taken from `main`; PR #170 subsequently adds the Android Runtime Diagnostics implementation and its exact-head CI evidence. CI ran in GitHub Actions; no local Gradle run, production deployment, provider credential, physical-device profile or distributed-edge test was available to this audit.

## Executive disposition

- **Release:** HOLD. Do not mark 7.1.0 production-ready.
- **Open implementation PR:** #164 only; draft Base44 gateway. Preserve it; do not merge until rebased and its authentication/authorization contract and exact-head CI are verified.
- **Open issues:** #106, #110, #113, #114, #121, #123, #134 (7 total).
- **Main protection:** reported `protected=false`; intentionally unchanged.
- **Source edits:** PR #170 adds the bounded Android Runtime Diagnostics core/adapter, Activity lifecycle integration, gameplay/update timing and Services export UI. It does not change compiler/VM formats or canonical ownership.

## Checklist

### DONE — verified from current main source/docs

- [x] Inspected the current README, package.json, bun.lock, architecture, technical contracts, roadmap, maintenance record, backend server and HTTP/security tests.
- [x] Confirmed the typed `.mg` frontend, Typed IR/reference evaluator, MBIN2 v2 lowering and bounded VM are already present; do not duplicate them.
- [x] Confirmed AssetRegistry metadata cursor/on-demand blob behavior and deprecated all-blob listing are already documented as merged.
- [x] Confirmed the browser route middleware intentionally accepts an allow-listed Origin/Referer without an API bearer token; the HTTP integration test explicitly asserts this behavior. This is a real trust-boundary decision, not a proven authenticated-user session.
- [x] Confirmed MCP routes require the server bearer token even from an allow-listed browser Origin.
- [x] Confirmed server request body limits, per-process rate limits, concurrency gates, no-store headers and server-side provider secret handling exist in the inspected implementation.
- [x] Confirmed package.json has no package-lock.json, while bun.lock's root package identity/dependency declarations are stale (e.g. lock root says `react-example`, `@google/genai ^2.4.0`, `esbuild ^0.25.0`; manifest says `mungil-engine`, `@google/genai ^3.7.0`, `esbuild ^0.28.0`). Do not use this lock as reproducible evidence.
- [x] Enumerated all seven open issues and the sole open PR #164.
- [x] Preserved branch-protection settings and did not delete or rewrite any existing branch.
- [x] Added Android Runtime Diagnostics with fixed-size frame histograms, sparse lifecycle/pressure events, a bounded 128-event ring, operation metrics, JSON export and app-private atomic persistence.
- [x] Connected Activity resume/pause/memory-trim lifecycle, frame metrics on API 24+, low-frequency Android device sampling, Studio Services display/export and level/blueprint/save/load/import operation timing.
- [x] Added JVM tests for 100k frame aggregation, slow-work counts, report-drop accounting, invalid durations, operation failure tracking, bounded events, device-label bounds, JSON parsing and concurrent frame callbacks.
- [x] Exact-head CI passed on `bba855da1fe17562f6ef80ebdb62828e63a9abc0`: Android JVM unit tests, debug APK, optimized release APK/R8, GLES3 API 36 instrumentation, Web Node 22/24, CodeQL C++/Actions/Java-Kotlin/JavaScript-TypeScript and Dependency Review.

### PARTIAL — implementation foundations exist; acceptance incomplete

- [ ] Backend abuse controls: per-process rate/concurrency limits exist, but no verified distributed quota, authenticated tenant identity, provider spend cap, WAF/DDoS policy or production smoke evidence.
- [ ] Canonical contracts: TypeScript, C99 and Kotlin contracts exist, but cross-domain schema ownership and cross-target golden conformance remain incomplete.
- [ ] Compiler/runtime: lexer/parser, typed subset, deterministic IR, MBIN2 and bounded execution exist; full module/import semantics, richer types, CFG/fuel proof, fuzz/property coverage and portable target parity remain incomplete.
- [ ] Android/browser/rendering/audio/physics/memory: Android diagnostics foundation and emulator GLES3 CI are verified; renderer parity, full AI/audio/physics/compiler instrumentation, telemetry-overhead measurement and physical low-end device performance evidence remain incomplete.
- [ ] MCP: legacy initialize/session protocol and schema validation exist; modern stateless/Streamable HTTP conformance and expanded nested-schema fuzzing remain incomplete.
- [ ] Asset/import: ZIP/GLB paths and metadata-first registry exist; cross-engine project and ISO analyzers in issue #134 are planning scope, not implemented.

### IN PROGRESS — next safe engineering slices

- [ ] Obtain an explicit deployment identity model for browser-facing provider routes (session/JWT plus CSRF, or an intentionally public API design with edge-enforced abuse controls and spend ceilings). Do not treat CORS/Origin/Referer as identity.
- [ ] Reconcile the dependency graph with a supported upstream fix for the Workbox/glob/minimatch path; regenerate one authoritative lockfile and enable reproducible CI installation plus dependency audit.
- [ ] Rebase PR #164 on current main; independently validate the official Base44 external-client authentication contract, per-user/project authorization and HTTP-level route behavior before any merge decision.
- [ ] Implement cross-platform canonical schema fixtures incrementally, starting with project/scene/entity/transform/simulation/asset/save boundaries and explicit version migration.
- [ ] Extend existing compiler/VM with test-backed language slices; preserve legacy 16-bit and MBIN2 v2 golden compatibility.
- [ ] Add platform-specific lifecycle, physics, audio, renderer and memory regression tests before claiming parity or optimization.

### BLOCKED — requires external decision, access or infrastructure

- [ ] Browser-facing authenticated identity cannot be implemented safely without the chosen identity/session provider, issuer/audience contract, cookie/token delivery and CSRF policy.
- [ ] Distributed quotas, provider spend caps, WAF/DDoS and trusted-proxy guarantees require deployment/edge configuration and operational access.
- [ ] Base44 live end-to-end verification requires a credential supplied through a secure server-side secret channel and a confirmed supported authentication method. Do not put credentials in browser code, repository files or chat.
- [ ] Production deployment smoke tests remain dependent on deployment availability/quota and production environment access.
- [ ] Low-end Android thermal/memory/FPS soak requires physical target hardware and a reproducible profiling run.

### NEEDS VERIFICATION — do not infer success

- [x] Exact-head Web Node 22/24, TypeScript/production build/static checks, CodeQL C++/Actions/Java-Kotlin/JavaScript-TypeScript and Dependency Review passed on PR #170 head `bba855da1fe17562f6ef80ebdb62828e63a9abc0` (run `47799675367`).
- [x] Exact-head Android JVM/unit tests, debug/release APK, R8 and GLES3 instrumentation API 36 passed on PR #170 head `bba855da1fe17562f6ef80ebdb62828e63a9abc0` (run `47799675344`).
- [ ] Physical low-end device benchmark and telemetry-overhead comparison; emulator CI cannot replace this evidence.
- [ ] Physical Android low-end device validation and telemetry-overhead comparison; emulator/API 36 CI is not a replacement for physical hardware.
- [ ] Portable C99 GCC/Clang ASan/UBSan/fuzz suites and Emscripten build.
- [ ] Exact-head PR #164 Web/Android/CodeQL/Dependency Review checks after rebase.
- [ ] Base44 live authentication, authorization, CRUD, score submission and restore/conflict behavior.
- [ ] Production origin/auth/CSRF, rate-limit distribution, upstream timeout/response bounds, CORS and SSRF smoke tests.
- [ ] Performance p50/p95/p99, allocation/heap, GPU/audio timing, thermal and soak measurements.

## Confirmed issue/PR ordering

1. **P0/P1 security and release supply chain:** #110, dependency/lockfile repair, then PR #164 review.
2. **Canonical data ownership and runtime conformance:** #113 and quality issue #106.
3. **Compiler/VM safety and language growth:** #114, preserving existing formats.
4. **MCP correctness:** #121 and #123.
5. **Asset/import expansion:** #134 only after the security and registry foundations are accepted.

## Technical evidence and references

- Backend trust boundary: `server.ts` (`requireBrowserOrApiToken`, CORS middleware and route mount order).
- Regression evidence: `src/engine/serverHttp.integration.test.ts` test named `trusted browser origin can use public app routes without exposing the server gateway token`.
- Canonical ownership: `docs/ARCHITECTURE.md`, `docs/ENGINE_TECHNICAL_CONTRACTS.md`.
- Dependency evidence: `package.json` and `bun.lock`; no `package-lock.json` exists on inspected main.
- Workbox upstream dependency incompatibility: https://github.com/GoogleChrome/workbox/issues/3599
- npm reproducible installation: https://docs.npmjs.com/cli/commands/npm-ci/
- npm dependency audit: https://docs.npmjs.com/auditing-package-dependencies-for-security-vulnerabilities/
- OWASP CSRF origin verification: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- OWASP authentication guidance: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html

## Acceptance gate

PR #170 now contains a real Android diagnostics implementation plus an audit/documentation refresh. Its exact-head source CI and emulator/API 36 GLES3 instrumentation passed. This makes the scoped diagnostics change test-green; it does **not** complete the broader MungilEngine release program. Merge of this scoped PR is separate from production release acceptance. Overall release remains blocked by backend identity/CSRF and distributed-abuse controls, dependency/lockfile remediation, Base44 authentication/authorization evidence, Vercel quota-limited production verification and physical low-end device profiling.


## Runtime diagnostics checkpoint — PR #170

The branch now contains the Android Runtime Diagnostics implementation and the specific contract in `docs/ANDROID_RUNTIME_DIAGNOSTICS.md`. The metrics are local-only and bounded. FrameMetrics callback report loss is kept separate from true dropped display frames; p50/p95 are histogram bucket upper bounds; 33.3 ms is a render-work threshold, not a frame-presentation guarantee. Android APIs not available at the minimum level are explicitly reported unavailable. The new tests are part of the Android Gradle test source set and must pass on the final branch head. No physical device results are asserted.
