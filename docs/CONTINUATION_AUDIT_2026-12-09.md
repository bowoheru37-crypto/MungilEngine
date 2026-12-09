# Continuation audit — 9 December 2026 (refreshed after PR #268)

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Main:** `203b47dc738fe5a3b7a33e680bd0d5cd6301158c`  
**Canonical Vercel project:** `mungil-engine` / `prj_PEcAIJYV9Mc8jWNVZY68CPyxgHy6`  
**Release disposition:** **HOLD**

This document is the current evidence-based checkpoint, refreshed after PR #268. Current SHA, merge/test evidence, Vercel state, API 21 status and GitHub inventory below supersede older snapshots in the historical sections. It records what is verified, what remains incomplete and what is externally blocked. It does not claim production acceptance from source CI alone.

## Current checkpoint — 9 December 2026, after PR #268

**Current main:** `203b47dc738fe5a3b7a33e680bd0d5cd6301158c` (PR #268 squash merge).

### Latest merged work
PR #268 (`feat(mungil): expand bounded trigonometry and calculus core`) added finite-safe trigonometric, inverse-trigonometric, hyperbolic and inverse-hyperbolic helpers plus bounded adaptive Simpson 1/3 integration to the existing host-side TypeScript math reference library. The integrator uses an explicit stack, sample reuse, compensated summation, a 16,384-evaluation hard ceiling and depth 20, and reports the callback count and estimated local error. Regression tests cover smooth/reversed integration, budgets, callback failures, trigonometric domains, tangent poles and non-finite results.

**Support boundary:** these are TypeScript reference functions only. They are not yet callable from `.mg`; no corresponding Typed IR operation, MBIN2 opcode, WASM Host ABI call, C99 routine or Kotlin parity is claimed. Existing `sinq`/`cosq` Q8.8 intrinsics remain separate and unchanged.

### Exact post-merge verification for `203b47d`
- Web/TypeScript Node 22, 24 and 26: success (unit tests, type-check, production build, failover smoke, security policy scan and cross-platform static analysis).
- Android JVM tests, debug APK, optimized Release APK/R8 and GLES3 instrumentation API 36: success.
- Dependency Review: success.
- CodeQL Java/Kotlin, C++, JavaScript/TypeScript and Actions: all success.
- Cloud Run Backup Deployment workflow: container build and HTTP health/frontend smoke succeeded; actual Cloud Run deployment was skipped because deployment configuration is absent.
- Canonical Vercel project `mungil-engine`: no deployment exists for this SHA. GitHub reports `build-rate-limit` / `api-deployments-free-per-day`; the deployment quota failure is external to source CI and is not a successful deployment.

### Android API 21 target
Issue #265 defines Android 5.0/API 21+ as the product target. The current application still declares `minSdk = 24`. PR #269 reconciles the domain-library contract and defines exact dependency-manifest, API-level source audit, emulator install/runtime/instrumentation, graphics/audio/network fallback and ARM/physical-device gates. API 21 compatibility is **not verified** and `minSdk` must remain 24 until a separate implementation change passes those gates.

### Remaining release blockers
- Backend identity, tenant/project authorization, CSRF and distributed quota/spend protection under #110.
- LM Studio SDK/Zod advisory and compatible upstream remediation under #183.
- Complete Mungil typed-language and backend parity under #114/#265; current TS reference math is not a cross-backend standard library.
- C99 sanitizer and ARM benchmarking, low-end physical-device soak, and canonical Vercel deployment/production smoke evidence.


## 1. Verified merge and tests

PR #259 (`fix(mcp): counter-offer legacy version for modern initialize`) merged as `04c959e30667e39d68211d3feee2ca08216c32dd`.

Exact merge-commit GitHub Actions:
- Mungil Web & TypeScript CI — success.
- MUNGIL Android CI — success.
- Cloud Run Backup Deployment / container build and smoke — success.

The canonical Vercel production deployment for the same commit reached READY:
- Deployment: `dpl_3WMjf2FUpg56BpcVwrLNurLTFdWu`
- URL: `https://mungil-engine-5lmaxrzzk-saung4.vercel.app`
- Production aliases include `mungil-engine.vercel.app`.
- Branch `main`, region `sin1`.

PR #259 changed:
- `src/engine/mcpHttpSecurity.ts`
- `src/game/contractsAndMcpStdio.test.ts`
- `src/game/mcpHttpSecurity.test.ts`

The change corrects legacy `initialize` negotiation: supported handshake-era versions echo unchanged; modern/unknown versions receive the latest supported handshake-era counter-offer `2025-11-25`. The modern stateless `2026-07-28` lifecycle remains separately selected through `server/discover` plus per-request metadata. This does not complete full MCP Streamable HTTP transport support.

### Latest merge: PR #268

PR #268 merged at `203b47dc738fe5a3b7a33e680bd0d5cd6301158c`. Its exact-head source workflows passed before merge and all three post-merge GitHub workflows completed successfully on `main`: Web/TypeScript Node 22/24/26, Android JVM/APK/R8/GLES3 API 36, Cloud Run image build/HTTP smoke, Dependency Review and all four CodeQL analyzers. The new functions remain TypeScript reference-library code only; compiler/backend integration is explicitly pending.

## 2. Canonical Vercel and build findings

The only supported Vercel project for this repository is `mungil-engine`. The similarly named `mungil-engine-nf8k` is not an execution or test target. A residual GitHub status context from it is historical integration noise; do not use it.

The project setting is Node 24.x, but the production build for commit #259 selected Node 26.x because `package.json` used `engines.node: ">=22 <27"`. PR #260 is merged at `4c088df067d8c04825c91ef9bfc340861f1dfe29`, pinning `engines.node` to `24.x`. Exact-head Web Node 22/24/26, Android JVM/build, GLES3 instrumentation API 36, all CodeQL analyzers, Dependency Review and Cloud Run build/smoke passed before merge. No canonical Vercel deployment record exists yet for the merge SHA because the daily deployment quota is exhausted; live Node 24 selection therefore remains NEEDS VERIFICATION. Do not bypass that limit through another project or billing change. The newer main merge SHA `203b47dc738fe5a3b7a33e680bd0d5cd6301158c` also has no canonical Vercel deployment record because the same daily quota is exhausted. Do not claim it is READY.

The #259 READY build also logged:
- `TS2688: Cannot find type definition file for 'node'`.
- Browser `fs` externalization from the `wabt` dependency.
- Chunk warnings: main entry 566.56 kB; WAT compiler worker 808.51 kB.

The deployment reached READY, but these diagnostics are not resolved by that state. Investigate type dependency installation/resolution, isolate Node-only dependencies from browser chunks, and code-split/lazy-load the WAT compiler and large rendering/runtime modules. Do not suppress TS errors or raise chunk warning thresholds without a measured reason.

## 3. Security and backend protection

Verified active edge posture:
- Vercel Firewall enabled.
- Bot Protection active in challenge mode.
- Valid fixed-window edge rule: 300 requests / 60 seconds / client IP for `/api` and `/v1`.
- Authenticated MCP bypass requires an Authorization header at the edge; application Bearer validation still applies.
- Generic/RCE/SQLi/XSS managed rules inspected in `log` mode, not `deny`.
- Project-scoped Vercel environment listing returned no variables (`envs: []`, `hiddenProductionEnvCount: 0`); the required Upstash Redis variables are not present in the inspected project scope. Shared/team-level variables were not independently audited. No secret values were requested or decrypted.
- PR #262's updated exact head `4e2323940849a00f430e00930c985c40092021b8` reached READY as a preview on the canonical project. Its build still emitted TS2688 for the Node type library, the `wabt` browser `fs` externalization warning and the existing 566.56 kB main / 808.51 kB WAT worker chunk warnings. This preview is not a production deployment; current `main` remains ahead of production.

Still production blockers under #110:
- No verified browser user/session identity issuer, audience validation, token rotation/revocation or CSRF contract.
- No demonstrated per-user, per-tenant or per-project authorization for private resources, generations, scores or jobs.
- Production Redis configuration and cross-instance atomic quota/spend behavior are not evidenced. Secret values have not been read or decrypted.
- Provider billing ceilings and authenticated/anonymous abuse tests are not verified.
- WAF/IP limits are not application identity and are not complete DDoS protection.

Do not mark security hardening complete because the edge firewall is active or source CI is green.

## 4. Canonical contracts (#113)

Already implemented:
- `contracts/canonical/v1/engine-contracts.schema.json` (JSON Schema 2020-12, schema version 1.0.0, engine contract version 7.1.0).
- Valid/invalid canonical v1 fixtures and ownership/adapter documentation.
- `src/engine/canonicalContractV1.ts` bounded relational/reference/graph validation.
- `src/engine/canonicalContracts.ts` existing fixed-step and mobile/resource budget contracts.
- Kotlin contract, scene, renderer and resource tests under `app/src/test/java/ai/mungil/engine/`.

Still partial:
- Execute the normative schema in production validation paths.
- Full typed projections in Kotlin, fixed-capacity C99 and WASM.
- Shared positive/negative fixtures and deterministic replay across targets.
- Migration, round-trip and atomic save/load conformance.
- Resource/performance/soak evidence on physical devices.

Do not create a second schema, asset registry, scene graph, simulation clock, physics world or audio mixer. Extend current authoritative owners. The broader ownership comparison and sibling-repository migration policy are documented in [Engine Consolidation Audit](ENGINE_CONSOLIDATION_AUDIT_2026-12-09.md).

## 5. Compiler, bytecode, VM and runtime (#114)

Already implemented and covered by source tests:
- Bounded `.mg` lexer/parser, deeply immutable AST snapshots and structured diagnostics; scalar types `i32`, `q8`, `bool`, `void`.
- Enum declarations/access, counted `for ..` / `..=` ranges, `break`/`continue`, `sign()` and unused-local warnings.
- Deterministic Typed IR, verifier/optimizer and reference evaluator.
- Bounded multi-module project compiler with deterministic dependency-first resolution, exact import allowlist, transitive import handling, missing-module/cycle/open-import collision checks, module-local capability policy, 64-module ceiling, 1 MiB aggregate source ceiling and 32 imports/module ceiling.
- Legacy 16-bit compatibility plus MBIN2 v2 32-bit register assembler, verifier and bounded VM.
- Scalar Typed IR v1 to portable C99 source backend in `src/engine/mungilC99Backend.ts`.
- Separate WAT/WASM backend and versioned host ABI. Tests verify differential behavior for the supported enum/count-loop subset across Typed IR, MBIN2 and WAT/WASM.

Not complete:
- Structs, vector/matrix first-class language types and broader general-purpose type system.
- External package/dependency resolution beyond caller-supplied bounded module sources and explicit allowlist.
- MBIN2 assembly output for user-function call programs; the project compiler explicitly gates this and reports unsupported lowering.
- Full C99/Kotlin/WASM feature parity for the entire language; the C99 backend is only the scalar Typed IR v1 subset.
- Differential replay across every target, property/fuzz campaigns for all compiler stages, C99 sanitizers, compile/allocation benchmarks and physical ARM profiling.

C99 output is portable C source, not native ARM/x86 machine code. The `.mgasm` DSL is the Mungil register-ISA assembly, not CPU assembly. No JIT or arbitrary native execution is claimed.

### Latest Mungil math reference update

PR #268 expanded `src/engine/mungilStdMath.ts` with bounded adaptive Simpson integration and finite-safe trig/hyperbolic functions. `docs/MUNGILLANG_MATH_V1.md` records domains, units, limits and failure behavior. This is still host-side TypeScript, not a language-level standard library; .mg syntax, Typed IR/verifier changes, MBIN2/WASM/C99/Kotlin lowering and shared golden fixtures remain open work. Do not conflate it with the existing Q8.8 `sinq`/`cosq` intrinsics.

## 6. Other platform/system issues

- Current Android minimum SDK remains API 24. API 21+ is the requested product target under #265, but exact dependency/runtime and API 21 emulator/physical-device acceptance have not passed. Keep minSdk 24 until the separate API 21 compatibility implementation is fully verified; PR #269 documents the gate.
- Android GLES3 renderer is a bounded slice; full browser/WebGL2 parity, full GLB materials/shader parity and physical device profiling remain incomplete.
- Runtime diagnostics exist, but long-session memory, audio underrun, ANR/thermal, p50/p95/p99 frame time and low-entry device evidence remain NEEDS VERIFICATION.
- Physics/lifecycle/audio test coverage and cross-target deterministic simulation require additional acceptance work.
- Asset importers and ISO-9660 metadata inspection exist; full cross-engine conversion, loss reports, deterministic reversible import/export and arbitrary proprietary formats are not supported.

## 7. Active GitHub inventory — refreshed 9 December 2026

Open issues:
- #106 — quality governance and feature maturity.
- #110 — public backend security, identity, tenant ownership and abuse controls.
- #113 — canonical contracts and deterministic subsystem integration.
- #114 — typed Mungil language, AST, semantics and deterministic IR.
- #121 — MCP protocol and transport compatibility.
- #134 — safe project and optical-media import adapters.
- #183 — LM Studio SDK/Zod dependency advisory and compatible remediation.
- #265 — versioned domain standard library and Android API 21+ product target.

Open pull requests:
- #269 — API 21 target and compatibility-gate documentation; implementation and API 21 runtime evidence remain pending.
- #264 — deterministic ASCII identifier policy; draft, exact-head CI previously passed but it has not been reconciled/merged after subsequent mainline changes.
- #263 — compact portability and size contract; draft, exact-head CI previously passed but it has not been reconciled/merged after subsequent mainline changes.
- #164 — draft Base44 gateway; authentication contract, per-user/project authorization and live CRUD remain unverified.

PR #268 is merged. An open PR, issue, passing old-head CI, or design document is not evidence that its feature is production-complete. Refresh exact-head checks and the merge base before considering older PRs for merge.

## 8. DONE / PARTIAL / IN PROGRESS / BLOCKED / NEEDS VERIFICATION

### DONE
- [x] PR #268 merged to main at `203b47dc738fe5a3b7a33e680bd0d5cd6301158c`.
- [x] Exact-head and post-merge Web/TypeScript Node 22/24/26 source checks passed.
- [x] Exact-head and post-merge Android JVM, debug/release APK, R8 and GLES3 API 36 instrumentation passed.
- [x] Dependency Review and all four CodeQL analyzers passed for PR #268 and post-merge main.
- [x] Cloud Run container build and HTTP/frontend smoke passed; actual deployment correctly remained skipped due missing deployment configuration.
- [x] API 21 product target and staged compatibility gates documented in PR #269; current minSdk was not lowered.

### PARTIAL
- [ ] Mungil standard-library integration into .mg syntax, Typed IR, verifier, MBIN2, WASM, C99 and Kotlin.
- [ ] Canonical cross-target contract projections, shared golden fixtures and deterministic replay.
- [ ] Compact binary adoption, whole-program linking and reproducible size/performance benchmarks across representative workloads.
- [ ] Full math/geometry/physics/audio/graphics/CAD/EDA/IDE/SDK modules; current APIs vary by implementation stage and backend.
- [ ] Security hardening and backend identity/tenant authorization.
- [ ] Physical low-end Android profiling, long-session soak, audio/thermal/ANR measurements and native C99 sanitizers.

### BLOCKED
- [ ] Canonical Vercel deployment for main SHA `203b47dc738fe5a3b7a33e680bd0d5cd6301158c`: no deployment record due account daily deployment quota (`build-rate-limit` / `api-deployments-free-per-day`). Do not substitute a mirror project.
- [ ] Production identity, tenant/project ACL, CSRF and distributed quota/spend acceptance under #110.
- [ ] Compatible LM Studio SDK/Zod remediation under #183.
- [ ] Live external provider integration where owner credentials and production configuration are not available.

### NEEDS VERIFICATION
- [ ] API 21 dependency manifest audit, install/launch/instrumentation, lifecycle/network/TLS, graphics/audio fallback and physical ARM device acceptance.
- [ ] Full Typed IR/MBIN2/WASM/C99/Kotlin parity for expanded standard-library features.
- [ ] Reproducible binary-size budgets and low-end performance comparisons.
- [ ] Authenticated production smoke tests, canonical Vercel deployment logs and runtime selection.
- [ ] Browser/WebGL2/GLES3 parity, context loss, audio underrun, memory leak and soak tests.
## 9. Release acceptance

Keep release on HOLD until:
1. Backend trust/identity and tenant ownership are implemented and tested.
2. Distributed quotas/spend fail closed across instances.
3. Dependency advisories are remediated or genuinely isolated with verified risk boundaries.
4. Canonical contracts and compiler/runtime conformance pass on supported targets.
5. Android/browser regression, security, performance and soak acceptance is evidenced.
6. Canonical Vercel deployment is READY and authenticated production smoke tests pass.
7. Documentation, PRs and issue acceptance criteria reflect the same verified main SHA.

Main branch protection and Android `minSdk 24` are intentionally unchanged.
