# Continuation audit — 9 December 2026 (refreshed after PR #272)

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Main:** `e476f810086ef91551ccf942a493d49786bd15bf`  
**Canonical Vercel project:** `mungil-engine` / `prj_PEcAIJYV9Mc8jWNVZY68CPyxgHy6`  
**Release disposition:** **HOLD**

This is the current evidence-based checkpoint after PR #272. It supersedes older SHA/PR snapshots below. It distinguishes merged code, exact-head test evidence, post-merge verification, unverified platform targets and external deployment blockers.

## Current checkpoint — after PR #272

**Current main:** `e476f810086ef91551ccf942a493d49786bd15bf`.

### Latest merged work
- **PR #268 — math reference:** merged as `203b47dc738fe5a3b7a33e680bd0d5cd6301158c`. Adds finite-safe trigonometric/inverse-trigonometric and hyperbolic functions plus bounded adaptive Simpson 1/3 integration to the host-side TypeScript reference module. The integrator uses an explicit stack, sample reuse, compensated summation, a 16,384-evaluation hard ceiling and depth 20, returning evaluation counts and estimated local error.
- **PR #269 — Android target contract:** merged as `4f08f39e815df726982b9a78cf6ae4688a150c58`. Aligns the docs to Android 5.0/API 21+ as product target and specifies dependency, runtime, emulator, ARM and physical-device acceptance gates. Current `minSdk = 24` remains unchanged.
- **PR #270 — compact size/portability:** merged as `00baed35210f28844d21491fe3bc307a0041b0d2`. Adds `measureMgc1Size()` to compare exact MGC1 and MBIN2 v2 container bytes, bytes saved and percentage; it requires successful existing register-bytecode verification before MGC1 encoding. No existing binary format was changed.
- **PR #272 — identifier policy:** merged as `e476f810086ef91551ccf942a493d49786bd15bf`. Defines the ASCII identifier grammar, stable `MGL007` diagnostics for non-ASCII code tokens, safe code-point notation, UTF-16 source positions and Unicode comment support.

### Support boundaries
- PR #268 math APIs are host-side TypeScript only. They are not callable from `.mg`; no matching Typed IR operation, MBIN2 opcode, WASM Host ABI call, C99 routine or Kotlin parity is claimed.
- Mungil source identifiers remain ASCII-only. Unicode identifiers are not enabled.
- Compact MGC1 is an optional encoding for the existing register ISA; MBIN2 v2 and legacy 16-bit formats remain authoritative and unchanged.
- MungilLang currently has the tested scalar Typed IR subset (`i32`, `q8`, `bool`, `void`), enum/range features, bounded modules, verifier/evaluator and selected MBIN2/WASM/C99 backends. First-class aggregate/vector/matrix language types, full domain library and complete cross-target parity remain unfinished.

### Exact-head and post-merge verification
- **PR #270 exact head:** Web/TypeScript Node 22/24/26, Android JVM/debug/release/R8/GLES3 instrumentation API 36, Dependency Review, all four CodeQL analyzers and Cloud Run container/HTTP smoke passed. Its post-merge main checks also passed.
- **PR #272 exact head:** Web/TypeScript Node 22/24/26, Android JVM/debug/release/R8/GLES3 instrumentation API 36, Dependency Review, all four CodeQL analyzers and Cloud Run container/HTTP smoke passed.
- **Post-merge main SHA `e476f81`:** all GitHub CI completed successfully — Web Node 22/24/26, Android JVM/debug/release/R8/GLES3 instrumentation API 36, Dependency Review and all four CodeQL analyzers. Cloud Run container build and HTTP health/frontend smoke passed; actual Cloud Run deploy was skipped because deployment configuration is absent.
- **Cloud Run:** container image build and HTTP health/frontend smoke pass; actual deploy is skipped because deployment configuration is absent.
- **Canonical Vercel:** main SHA `e476f810086ef91551ccf942a493d49786bd15bf` has `build-rate-limit` / `api-deployments-free-per-day` failure for `mungil-engine`. No canonical deployment exists. A mirror-project success is not accepted as evidence for the canonical project.

### Android API 21 status
The requested product target is API 21+, but the app still declares `minSdk = 24`. API 21 dependency manifests, runtime/API calls, install/launch/instrumentation, graphics/audio/network fallbacks, ARMv7 and physical low-end-device behavior remain unverified. Do not lower `minSdk` before all gates in [Mungil domain standard library](MUNGILLANG_DOMAIN_STANDARD_LIBRARY.md) pass.

### Remaining release blockers
- Backend identity, tenant/project authorization, CSRF and distributed quota/spend protection under #110.
- LM Studio SDK/Zod advisory and compatible upstream remediation under #183.
- Complete compiler/type-system and cross-backend parity under #114/#265.
- Reproducible end-to-end binary size/performance benchmarks and physical ARM low-end-device/soak evidence.
- Canonical Vercel deployment/build-log verification and authenticated production smoke evidence.

## 1. Verified merge and tests

Historical PR #259 (`fix(mcp): counter-offer legacy version for modern initialize`) merged as `04c959e30667e39d68211d3feee2ca08216c32dd`; its original Vercel deployment reached READY. It remains historical evidence, not evidence for the current main deployment.

### Latest Mungil merges
- **PR #268:** `203b47dc738fe5a3b7a33e680bd0d5cd6301158c` — TypeScript math reference expansion.
- **PR #269:** `4f08f39e815df726982b9a78cf6ae4688a150c58` — Android API 21+ product target contract; minSdk remains 24.
- **PR #270:** `00baed35210f28844d21491fe3bc307a0041b0d2` — MGC1 vs MBIN2 v2 size measurement and compactness/portability contract.
- **PR #272:** `e476f810086ef91551ccf942a493d49786bd15bf` — deterministic ASCII identifier policy and Unicode diagnostics.

PR #270 post-merge CI on main completed successfully: Node 22/24/26 Web tests/type/build/smoke/static analysis, Android JVM/APK/R8/GLES3 API 36, Dependency Review, all four CodeQL analyzers and Cloud Run image/HTTP smoke. PR #272 exact-head CI passed those same GitHub source gates. Post-merge CI on the newest main SHA is tracked in the current checkpoint above.

Actual Cloud Run deployment was skipped because deployment configuration is absent. Canonical Vercel deployment is separately blocked by the daily account quota.

## 2. Canonical Vercel and build findings

The only supported Vercel project for this repository is `mungil-engine`. The similarly named `mungil-engine-nf8k` is not an execution or test target. A residual GitHub status context from it is historical integration noise; do not use it.

The project setting is Node 24.x, but the production build for commit #259 selected Node 26.x because `package.json` used `engines.node: ">=22 <27"`. PR #260 is merged at `4c088df067d8c04825c91ef9bfc340861f1dfe29`, pinning `engines.node` to `24.x`. Exact-head Web Node 22/24/26, Android JVM/build, GLES3 instrumentation API 36, all CodeQL analyzers, Dependency Review and Cloud Run build/smoke passed before merge. No canonical Vercel deployment record exists yet for the merge SHA because the daily deployment quota is exhausted; live Node 24 selection therefore remains NEEDS VERIFICATION. Do not bypass that limit through another project or billing change. The newer main merge SHA `203b47dc738fe5a3b7a33e680bd0d5cd6301158c` and current main SHA `e476f810086ef91551ccf942a493d49786bd15bf` also have no canonical Vercel deployment record because the same daily quota is exhausted. The current `mungil-engine` status remains `build-rate-limit`; a mirror-project success must not be used as a substitute. Do not claim these SHAs are READY.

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

### Latest Mungil Language changes

- **Math reference (PR #268):** bounded adaptive Simpson 1/3 integration, trigonometric/inverse-trigonometric and hyperbolic functions in `src/engine/mungilStdMath.ts`. TypeScript reference only; not callable from `.mg` and not parity-verified on MBIN2/WASM/C99/Kotlin.
- **Compactness (PR #270):** `measureMgc1Size()` reports exact MGC1 and MBIN2 v2 container byte sizes, savings and percentage after existing bytecode verification. MGC1 is opt-in and does not replace legacy/MBIN2 formats.
- **Identifier policy (PR #272):** ASCII-only identifier grammar, `MGL007` non-ASCII code-point diagnostics, uppercase U+ notation and correct UTF-16 offsets/columns; Unicode comments remain valid.
- **API 21 target (PR #269):** documentation target aligned to API 21+, while app `minSdk` remains 24 pending the full compatibility gate.

## 6. Other platform/system issues

- Current Android minimum SDK remains API 24. API 21+ is the requested product target under #265, but exact dependency/runtime and API 21 emulator/physical-device acceptance have not passed. Keep minSdk 24 until the separate API 21 compatibility implementation is fully verified; PR #269 documents the gate.
- Android GLES3 renderer is a bounded slice; full browser/WebGL2 parity, full GLB materials/shader parity and physical device profiling remain incomplete.
- Runtime diagnostics exist, but long-session memory, audio underrun, ANR/thermal, p50/p95/p99 frame time and low-entry device evidence remain NEEDS VERIFICATION.
- Physics/lifecycle/audio test coverage and cross-target deterministic simulation require additional acceptance work.
- Asset importers and ISO-9660 metadata inspection exist; full cross-engine conversion, loss reports, deterministic reversible import/export and arbitrary proprietary formats are not supported.

## 7. Active GitHub inventory — after PR #272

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
- #164 — draft Base44 gateway; authentication contract, per-user/project authorization and live CRUD remain unverified.
- No open PR remains for #268, #269, #270 or #272; all are merged.
- #263, #264 and #271 were closed as superseded by the rebased/merged replacements.

A passing old branch, an issue description or a roadmap does not establish production support. Current main and exact post-merge evidence remain authoritative.
## 8. DONE / PARTIAL / IN PROGRESS / BLOCKED / NEEDS VERIFICATION

### DONE
- [x] PR #268 merged; bounded adaptive numerical integration and finite-safe trig/hyperbolic TS reference tests pass.
- [x] PR #269 merged; Android API 21+ product target and staged acceptance contract documented; minSdk unchanged.
- [x] PR #270 merged; exact MGC1/MBIN2 v2 size-report API and invalid-stream tests added; existing bytecode formats unchanged.
- [x] PR #272 merged; deterministic ASCII identifier policy, MGL007 diagnostics, UTF-16 coordinate handling and Unicode-comment tests.
- [x] Exact-head Web/TypeScript Node 22/24/26, Android JVM/APK/R8/GLES3 API 36, Dependency Review, CodeQL and Cloud Run smoke all passed for PR #270 and PR #272.
- [x] Post-merge main CI for PR #270 completed successfully.

### PARTIAL
- [ ] Integrate the math/domain standard library into `.mg` syntax, Typed IR, verifier, MBIN2, WASM, C99 and Kotlin.
- [ ] Add first-class struct/vector/matrix types with defined layout, semantics, ownership and verifier rules.
- [ ] Complete canonical contract projections, shared golden fixtures and deterministic replay across targets.
- [ ] Extend compact MGC1 adoption only after cross-target decoder parity and representative benchmark evidence.
- [ ] Build the full geometry/physics/audio/graphics/CAD/EDA/IDE/SDK modules; distinguish existing foundations from unimplemented parity.
- [ ] Security hardening and backend identity/tenant authorization.
- [ ] Physical low-end Android profiling, long-session soak, audio/thermal/ANR measurements and native C99 sanitizers.

### IN PROGRESS
- [ ] Post-merge CI for latest main SHA `e476f810086ef91551ccf942a493d49786bd15bf`: Android plus CodeQL C++/JavaScript-TypeScript/Java-Kotlin were still running at the latest inspection. Refresh before release acceptance.

### BLOCKED
- [ ] Canonical Vercel deployment for main SHA `e476f810086ef91551ccf942a493d49786bd15bf`: account daily deployment quota (`build-rate-limit` / `api-deployments-free-per-day`). Do not use mirror project status as substitute.
- [ ] Actual Cloud Run deployment: configuration is absent; only container build and HTTP smoke are validated.
- [ ] Production identity, tenant/project ACL, CSRF and distributed quota/spend acceptance under #110.
- [ ] Compatible LM Studio SDK/Zod remediation under #183.
- [ ] Live external provider integration where owner credentials and production configuration are unavailable.

### NEEDS VERIFICATION
- [ ] API 21 dependency manifest audit, install/launch/instrumentation, lifecycle/network/TLS, graphics/audio fallback and physical ARM device acceptance.
- [ ] Full Typed IR/MBIN2/WASM/C99/Kotlin parity for expanded standard-library features.
- [ ] Reproducible binary-size budgets and low-end performance comparisons for Hello World, math, 2D, 3D, audio and AI packages.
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

Main branch protection and Android `minSdk 24` are intentionally unchanged. API 21+ remains a product target, not verified runtime support. Vercel remains a deployment blocker until the canonical project produces a successful build.
