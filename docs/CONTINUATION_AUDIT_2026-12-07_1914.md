# Continuation Audit — 7 December 2026, 19:14 WIB

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Branch:** `audit/continuation-security-compiler-2026-12-07`  
**Base:** current remote `main`  
**Disposition:** release HOLD; this checkpoint records a scoped backend source fix, current CI evidence, and remaining blockers. It does not claim complete security remediation.

## Evidence inspected

- `README.md`, `package.json`, `bun.lock`
- `server.ts`, `src/engine/serverHttp.integration.test.ts`
- `src/engine/mungilLang.ts`
- `docs/CONTINUATION_AUDIT_2026-12-07.md`, `docs/ROADMAP_AND_STATUS.md`
- Open PR and issue inventory from GitHub repository search

## Current repository work inventory

- Open draft PR: **#164** Base44 gateway (diverged from current main; synchronize and revalidate before review). PR **#171** proxy-rate-limit hardening was merged into `main` at `7517892c8d4e6d471925da848b70e34923ed0dfc`.
- Open issues: **#106, #110, #113, #114, #121, #123, #134**.
- Existing mainline foundations to preserve: typed `.mg` frontend, Typed IR/reference evaluator, MBIN2 v2 lowering, bounded VM, metadata-first AssetRegistry, MCP schema validation, Android Runtime Diagnostics.
- Android diagnostics exact-head evidence previously recorded for `bba855da1fe17562f6ef80ebdb62828e63a9abc0`; emulator/API 36 CI is not physical-device profiling.

## Checklist

### DONE — inspection and scoped implementation


- [x] Rechecked the open PR and issue inventory.
- [x] Read the live package manifest and lockfile.
- [x] Inspected the backend HTTP integration tests and route security setup.
- [x] Inspected the existing compiler frontend/type/IR interfaces to avoid duplicating the implementation.
- [x] Confirmed the tested browser-origin route behavior is explicitly encoded in `serverHttp.integration.test.ts`.
- [x] Confirmed `bun.lock` root identity/dependency versions do not match `package.json`.
- [x] Preserved `main` branch protection; no branch protection mutation was made.
- [x] Configured Express `trust proxy` to one verified Vercel edge hop; other deployments default to zero trusted hops.
- [x] Added bounded `MUNGIL_TRUST_PROXY_HOPS` parsing (0–8) with invalid values rejected at startup.
- [x] Added unit coverage for proxy-hop resolution and HTTP integration coverage showing per-client IP rate-limit bucket isolation.
- [x] Documented the setting and proxy trust boundary in `.env.example`, Development & Quality and Engine Technical Contracts.

- [x] Inspected all three connected Vercel project firewall snapshots: no custom firewall configuration and no active attack anomalies were reported; project metadata showed `live=false`. No production WAF rule was changed because the active production deployment/project could not be established.

### PARTIAL

- [ ] Backend hardening: exact-origin CORS, API-token middleware, bounded request handling, process-local rate/concurrency guards and upstream AI budget primitives exist. Browser-facing public routes still accept allow-listed Origin as a trust path; that is not user authentication.
- [ ] Canonical contracts: shared foundations exist, but cross-domain ownership and TS/Kotlin/C99 golden conformance are incomplete.
- [ ] Compiler/runtime: bounded lexer/parser, typed subset, Typed IR, evaluator and MBIN2 lowering exist. Module/import semantics, richer types, explicit overflow/rounding rules, CFG/fuel proof and broad fuzz/property coverage remain incomplete.
- [ ] Android/browser/rendering/audio/physics/memory: diagnostics foundations and emulator CI exist; physical low-end profiling, renderer parity, telemetry overhead and broad subsystem instrumentation remain unverified.
- [ ] MCP: legacy transport and bounded schemas exist; modern stateless/Streamable HTTP conformance and expanded adversarial schema/property tests remain incomplete.
- [ ] Asset/import: ZIP/GLB foundations exist; cross-engine and ISO analyzers in #134 are not implemented by the evidence inspected.

### IN PROGRESS — ordered next slices

1. Select and implement a real browser identity/session contract with authorization and CSRF protection, or explicitly define a public API model with edge-enforced abuse/spend controls. Do not use Origin/Referer or CORS as identity.
2. Reconcile dependency versions and regenerate one authoritative lockfile from the actual manifest; then move CI to frozen installation and enabled dependency auditing.
3. Rebase PR #164 onto current main and validate the official Base44 external-client auth model, per-user/project authorization, HTTP route tests and live credential-backed behavior.
4. Add canonical cross-platform schema fixtures incrementally, starting with Project/Scene/Entity/Transform/Simulation/Asset/Save.
5. Extend the existing compiler and VM only through small golden-tested stages; preserve legacy 16-bit and MBIN2 v2 wire compatibility.
6. Expand fuzz/property and resource-boundary tests for MCP, compiler, archive, renderer and lifecycle paths.

### BLOCKED

- [ ] Browser authentication cannot be completed safely without an explicit identity issuer/session model, token or cookie delivery, audience/issuer rules, authorization mapping and CSRF policy.
- [ ] Distributed rate limits, provider spend caps, WAF/DDoS and trusted-proxy guarantees require deployment/edge configuration and operational access.
- [ ] Base44 live end-to-end validation requires a supported credential supplied through a secure server-side secret channel; do not put credentials in chat, Git or browser code.
- [ ] Production deployment smoke tests require deployment access and available deployment quota.
- [ ] Physical low-end Android thermal/memory/FPS soak requires target hardware.

### NEEDS VERIFICATION

- [ ] No local source test suite was run in this audit session; GitHub Actions is the execution evidence for this remote branch.
- [x] Exact-head Web Node 22 and Node 24: 329/329 tests pass on each runtime; type-check, production build, asset-importer tests, repository security scan and static analysis passed on candidate code SHA `f5761de72c3a609ba0fcaa9981bb93c8cc99c4b4`.
- [x] Exact-head Android JVM tests, debug APK, optimized release APK, R8 mapping and GLES3 instrumentation API 36 passed (workflow run `47820719940`).
- [x] Exact-head CodeQL C++, Java/Kotlin, JavaScript/TypeScript and Actions passed; no analyzer job reported a failed result (workflow run `47820719611`).
- [x] Exact-head Dependency Review passed (workflow run `47820719611`).
- [ ] Physical low-end Android metrics and telemetry-overhead comparison remain unverified.
- [ ] Verify clean frozen dependency installation and full audit after lockfile repair; the current Bun lockfile remains inconsistent with `package.json`.
- [ ] Verify physical low-end Android metrics and diagnostics overhead.
- [ ] Verify portable C99 GCC/Clang, ASan/UBSan, fuzz and Emscripten builds.
- [ ] Verify Base44 authentication/authorization and production API smoke tests.
- [ ] Verify MCP modern transport and nested-schema fuzz/property coverage.

## Technical decisions and safety notes

- Do not merge PR #164 as production-ready while its PAT contract and per-user/project authorization remain unverified.
- Do not remove browser access or change the route trust model without an authenticated replacement and end-to-end frontend regression tests; doing so blindly would break existing browser workflows.
- Do not merge or rewrite the stale Bun lockfile as if it were authoritative.
- Do not close issues merely because foundations exist; close only after their acceptance criteria have evidence.
- Do not modify `main` branch protection or delete existing branches in this workstream.

## Official references checked

- OWASP Authentication: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- OWASP CSRF Prevention: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- OWASP Session Management: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- npm clean install: https://docs.npmjs.com/cli/commands/npm-ci/
- npm dependency audit: https://docs.npmjs.com/cli/audit.html
- Base44 SDK: https://www.npmjs.com/package/@base44/sdk
- Base44 Backend Functions: https://doc-sdk.base44.app/FunctionsDocs

## Exit criteria

The scoped Vercel proxy-IP fix, unit/HTTP regressions and documentation were merged at `7517892c8d4e6d471925da848b70e34923ed0dfc`. The full source-candidate CI on `f5761de72c3a609ba0fcaa9981bb93c8cc99c4b4` passed Web Node 22/24, Android JVM/debug/release/R8/GLES3 API 36, all four CodeQL analyzers (0 SARIF results each) and Dependency Review. The post-merge `main` CI has passed Node 22/24, Android JVM/build, Dependency Review and CodeQL C++/Actions/JavaScript-TypeScript; API 36 GLES3 instrumentation and CodeQL Java/Kotlin were still running at the time of this update. A branch preview deployment on `mungil-engine` reached READY, but it is not production; the connected mirror projects had no deployment for that branch commit. No live/production WAF configuration was verified. Browser user authentication, shared distributed quota/spend caps, Base44 live authorization, reproducible dependency lockfile, production smoke test and physical-device performance remain open. Release remains **HOLD**.
