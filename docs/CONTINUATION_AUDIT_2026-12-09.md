# Continuation audit — 9 December 2026 (post-PR #260)

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Main:** `4c088df067d8c04825c91ef9bfc340861f1dfe29`  
**Canonical Vercel project:** `mungil-engine` / `prj_PEcAIJYV9Mc8jWNVZY68CPyxgHy6`  
**Release disposition:** **HOLD**

This document is the current evidence-based checkpoint. It supersedes dated repository/PR/deployment snapshots in README and roadmap documents. It records what is verified, what remains incomplete and what is externally blocked. It does not claim production acceptance from source CI alone.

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

## 2. Canonical Vercel and build findings

The only supported Vercel project for this repository is `mungil-engine`. The similarly named `mungil-engine-nf8k` is not an execution or test target. A residual GitHub status context from it is historical integration noise; do not use it.

The project setting is Node 24.x, but the production build for commit #259 selected Node 26.x because `package.json` used `engines.node: ">=22 <27"`. PR #260 is merged at `4c088df067d8c04825c91ef9bfc340861f1dfe29`, pinning `engines.node` to `24.x`. Exact-head Web Node 22/24/26, Android JVM/build, GLES3 instrumentation API 36, all CodeQL analyzers, Dependency Review and Cloud Run build/smoke passed before merge. No canonical Vercel deployment record exists yet for the merge SHA because the daily deployment quota is exhausted; live Node 24 selection therefore remains NEEDS VERIFICATION. Do not bypass that limit through another project or billing change.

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

## 6. Other platform/system issues

- Android minimum SDK is API 24. Keep it unchanged.
- Android GLES3 renderer is a bounded slice; full browser/WebGL2 parity, full GLB materials/shader parity and physical device profiling remain incomplete.
- Runtime diagnostics exist, but long-session memory, audio underrun, ANR/thermal, p50/p95/p99 frame time and low-entry device evidence remain NEEDS VERIFICATION.
- Physics/lifecycle/audio test coverage and cross-target deterministic simulation require additional acceptance work.
- Asset importers and ISO-9660 metadata inspection exist; full cross-engine conversion, loss reports, deterministic reversible import/export and arbitrary proprietary formats are not supported.

## 7. Active GitHub inventory

Open issues at this audit:
- #106 — quality governance and feature maturity.
- #110 — public backend security/identity/abuse protection.
- #113 — canonical contracts/deterministic subsystem integration.
- #114 — typed Mungil language and compiler completeness.
- #121 — MCP protocol/transport compatibility.
- #134 — project and optical-media import adapters.
- #183 — Zod dependency advisory through LM Studio SDK.

Open PRs:
- #262 — current seven-file documentation and engine-consolidation audit, based on main after #260; exact-head source checks pending.
- #164 — draft Base44 gateway; official authentication contract, per-user/project ACL and live CRUD acceptance are not proven.

PR #260 is merged. PR #261 was closed as superseded after #260 advanced main; its refreshed seven-file content is preserved in #262. Older documentation PRs #252, #255 and #257 are also superseded by the single consolidated audit and should be closed after #262 passes. PR #164 remains non-production until its trust model and authorization tests are accepted.

## 8. DONE / PARTIAL / IN PROGRESS / BLOCKED / NEEDS VERIFICATION

### DONE
- [x] Confirmed canonical GitHub repository and Vercel project.
- [x] Audited current main PR/issue inventory, source files, deployment and active Firewall.
- [x] Merged PR #259.
- [x] Verified exact-merge Web/TypeScript, Android and Cloud Run workflows.
- [x] Verified canonical production deployment READY for exact merge commit.
- [x] Recorded source-backed status comments on #106, #110, #113, #114, #121, #134 and #183.
- [x] Confirmed main branch protection was not changed.

### PARTIAL
- [ ] Security hardening and backend identity/tenant protection.
- [ ] Canonical v1 cross-target conformance.
- [ ] Typed language, module semantics and complete backend parity.
- [ ] MCP protocol compatibility beyond the implemented JSON core.
- [ ] Android/browser rendering, physics, audio, AI and memory optimization.
- [ ] Documentation/roadmap consolidation across stale PR branches.

### IN PROGRESS
- [x] PR #260 exact-head Web/Android/CodeQL/Dependency Review/Cloud Run checks passed and the runtime pin merged.
- [ ] Verify the production build's TypeScript diagnostic and bundle warnings.
- [ ] Merge PR #262 after exact-head Web/Android/security checks pass; close its superseded documentation PRs #252/#255/#257.

### BLOCKED
- [ ] Canonical Vercel deployment for merge commit `4c088df067d8c04825c91ef9bfc340861f1dfe29`: pending daily deployment quota; Node 24 runtime must be confirmed from build logs.
- [ ] Live Redis multi-instance/identity acceptance: production credentials and controlled test setup are not evidenced.
- [ ] LM Studio Zod remediation: current SDK dependency requires Zod 3; forced Zod 4 broke runtime compatibility; upstream compatible release not found.
- [ ] Live external provider integration requiring owner credentials.

### NEEDS VERIFICATION
- [ ] Production identity/tenant/CSRF smoke tests.
- [ ] Low-entry physical Android device benchmark and soak.
- [ ] Browser/WebGL2/GLES3 parity and context-loss testing.
- [ ] Physics/audio lifecycle and memory leak/soak.
- [ ] Complete MCP official conformance and external client interoperability.
- [ ] C99 sanitizer and ARM performance tests.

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
