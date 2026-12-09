# Continuation audit — 9 December 2026

**Repository:** [bowoheru37-crypto/MungilEngine](https://github.com/bowoheru37-crypto/MungilEngine)  
**Latest main:** `0e8c765e9d1714b2e526811937aebb05b02d3f66`  
**Release disposition:** **HOLD**. Exact-head CI, merged work, unresolved risks and deployment blockers are reported separately. A green source CI is not a production-readiness certificate.
> **Documentation reconciliation:** PR #252's latest branch head is `19d0b6ae91edc7e8ccfeeeda8283596aa4488e5c`. A duplicate README title/introduction was removed, and the two roadmap files now explicitly distinguish current status from historical snapshots. These are documentation-only changes. The latest head has no evidenced GitHub Actions run in the inspected workflow/status APIs; the available combined status contains only a successful Vercel preview. Keep PR #252 draft until exact-head Web, Android, CodeQL and Dependency Review checks are available and pass.


## 1. Verified merged work

| PR | Merge commit | Verified change |
|---:|---|---|
| #246 | `69a4ff56a1924e1a84beb57fc777e17347bb2a92` | Typed IR v1 scalar-to-C99 source backend and differential/generated-C tests |
| #238 | `8ec819680a5c797c1f3cb312d612d8a234e50cdc` | GitHub Actions checkout/setup-python updates |
| #248 | `90f7561d6cc5b2250c80573ced94f0828661ec84` | Modern MCP Accept quality/wildcard/specificity parsing |
| #247 | `3629fd06266160f6f8a29497421320e6c121f98f` | Transactional WASM host command queue and atomic dispatch |
| #251 | `ca99faa5939623aa3dd3047c937bd25e153a42a1` | Graceful HTTP shutdown and bounded RGBA sprite slicing |
| #250 | `f384229036f1f024a2ee5647dcd23fa9439fae7f` | Gemini Omni video generation, bounded job runtime, HMAC job/file references and media streaming |
| #249 | `0e8c765e9d1714b2e526811937aebb05b02d3f66` | Canonical v1 schema/fixtures, Android fixture projection and TypeScript relational validator |

Latest main check status must be read against `0e8c765e9d1714b2e526811937aebb05b02d3f66`; the prior video merge commit passed Node 22/24/26, Android build, C++/Actions/TypeScript CodeQL, Dependency Review and Cloud Run image build/smoke. Android instrumentation and Java/Kotlin analysis had been running at the time of the earlier snapshot. Two Cloud Run deployment jobs were skipped because the deployment environment is not configured. Do not claim production deployment from a build/smoke result.

Vercel preview rate-limit statuses are separate from source CI and do not constitute deployment success.

## 2. MungilLang/runtime capability boundary

Keep one compiler/runtime direction: bounded lexer/parser → AST and semantic checks → Typed IR → verifier/optimizer → VM/WASM/C99 lowerings. Do not create parallel compiler or VM implementations.

**Implemented:**
- Existing frontend/evaluator supports bounded scalar types `i32`, `q8`, `bool`, `void`, control flow, capability checks and bounded memory/fuel.
- MBIN2 v2 remains the compatibility container. MGC1 is experimental/opt-in for the current register ISA.
- PR #246 provides deterministic C99 source generation for the verified scalar Typed IR subset, with verifier, fuel, stack/register, memory, output and capability bounds.
- Portable C99 core has geometry/math primitives including 2D geometry. WASM/WAT and its host ABI remain separate sandboxed targets.
- TypeScript `mungilStdMath` has Vec2/Vec3/Mat4 helpers and bounded numerical derivative/Simpson integration. It is a reference module, not a stable .mg stdlib ABI.
- PR #247 stages host commands in a bounded fixed-capacity queue, committing only after successful bounded WASM execution. Trap/fuel/overflow/sink rejection does not partially commit.
- PR #251 adds bounded graceful shutdown and memory/output-capped RGBA sprite-sheet slicing.
- PR #250 adds Gemini Omni jobs, cancellation, HMAC-protected references and bounded media streaming.
- PR #249 adds canonical domain schemas/fixtures and relational checks for project ownership, scene/default-scene membership, target platforms, dimensions, duplicate IDs, parent references/cycles, animation-to-asset links, MNG1 v2 payload size and build artifact IDs.

**Not yet complete:**
- Vector/matrix and general floating-point types are not part of the scalar Typed IR contract.
- No symbolic calculus, adaptive integration, root finding or ODE solver suite is claimed.
- Complete `std.geometry`, `std.trig`, `std.linalg`, `std.calculus`, DSP/audio, graphics, physics/mechanics, CAD, EDA, AI, filesystem/network/device APIs remain staged opt-in modules.
- C99 output is source code, not ARM/x86 machine code. `.mgasm` is the Mungil register-ISA assembly DSL, not native CPU assembly.
- Physical ARMv7/ARM64 benchmarks, extended-type parity and MGC1 decoding across Kotlin/C99/WASM remain unverified.

Keep the default mobile core small. Domain libraries should be separately linkable/opt-in, capability-gated and dead-code-eliminable.

## 3. Open PRs

| PR | Scope | Current disposition |
|---:|---|---|
| #252 | README, roadmap and audit refresh | Draft; README duplicate heading/intro corrected at head `19d0b6ae91edc7e8ccfeeeda8283596aa4488e5c`; the prior head had Android JVM/debug/release success but GLES3 API 36 instrumentation was unresolved. Latest head reports only a Vercel preview status; GitHub Actions exact-head CI is not evidenced. Do not mark ready or merge until the full current-head matrix completes. |
| #164 | Base44 gateway | Stale draft; live authentication, tenant authorization and CRUD acceptance remain unverified |

PRs #246, #238, #248, #247, #251, #250 and #249 are merged. Superseded drafts #225, #229, #230, #231 and #241 were closed after reviewed work was replayed; original source branches remain retained.

## 4. Canonical contract status (#113)

PR #249 defines a JSON Schema 2020-12 v1 envelope for Project, GameSpec, Scene, Simulation, Physics, Gameplay, Animation, Audio, AssetRegistry, SaveGame, Runtime, AI Task and Build Manifest. It adds valid/invalid fixtures, Android resource wiring and TypeScript tests. `src/engine/canonicalContractV1.ts` provides pure relational validation for project ownership, scene declarations, target-platform and dimension consistency, duplicate entity/asset/clip IDs, parent references/cycles, animation asset links, MNG1 v2 size and artifact IDs. It rejects accessor-bearing/exotic envelope objects without invoking getters.

Still missing: production/runtime execution of the normative JSON Schema, complete typed Kotlin projection, fixed-capacity C99 projection, WASM ABI projection, shared cross-target negative fixtures, full round-trip/migration and atomic save/load. Issue #113 remains **PARTIAL**, not complete.

## 5. Security/backend protection

**Source controls present:** bounded request/body sizes and concurrency, timing-safe API bearer comparison, trusted proxy hop limits, per-process rate limits, Upstash atomic quota implementation, bounded upstream responses and fail-closed server-managed provider spend checks when shared quota is absent.

**Production blockers evidenced by hosting inspection:**
- Inspected primary Vercel project `mungil-engine` had no listed environment variables. The backup project listed four variable names only; no Redis REST URL/token or identity issuer was evidenced. Secret values were not decrypted/read.
- Edge WAF had Bot Protection challenge mode and an IP rate rule for API routes. Managed generic/RCE/SQLi/XSS rules inspected were in log mode, not deny mode.
- Origin/Referer allowlists are CORS/browser-origin policy, not identity. Non-browser clients can forge those headers. No verified user/session issuer, audience validation or project/object ownership contract exists.
- Production shared Redis and two-instance quota/spend coordination are not proven. Do not invent secrets or claim live quota tests without supplied credentials.

Merged #250 video generation, job polling/cancellation and media download still use `requireBrowserOrApiToken`, which accepts an allowlisted Origin as sufficient to skip Bearer-token authentication. A non-browser caller can forge Origin. Global budget checks, request/rate/concurrency caps and HMAC job/file references bound abuse but do not establish caller identity, tenant ownership or job-to-user binding.

Required remediation: signed session/JWT issuer + audience validation, job/file ownership bound to authenticated subject/project, per-user/project quotas, CSRF controls for cookie sessions and negative tests proving forged Origin without valid identity is rejected. Issue #110 remains **OPEN / PARTIAL / SECURITY BLOCKER / RELEASE HOLD**.

## 6. Dependency security (#183)

The lock resolves `@lmstudio/sdk@2.1.0` and Zod 3.25.76. GHSA-mrhx-c7xc-m3w5 marks Zod versions below 4.6.6 affected by memory exhaustion during oversized-array validation. A forced Zod 4 override previously broke SDK runtime (`llmLoadModelConfigSchema.innerType is not a function`). Do not suppress the advisory or force an incompatible major. A compatible vendor release or tested REST/WebSocket adapter migration is required.

## 7. Android baseline

Android Gradle configuration remains **`minSdk 24`** (Android 7.0). API 21/23 are out of scope. Guard newer APIs by SDK level. CI instrumentation success is not a substitute for physical low-entry ARMv7/ARM64 memory, thermal, battery, audio, GPU and long-soak profiling.

## 8. Execution checklist

### DONE
- [x] Inspect current source, latest main, open PRs/issues, dependencies, subsystem ownership and exact-head checks.
- [x] Merge #246 scalar Typed IR v1 → C99 backend.
- [x] Merge #238 GitHub Actions updates.
- [x] Merge #248 MCP Accept negotiation.
- [x] Merge #247 transactional WASM host bridge.
- [x] Merge #251 graceful shutdown and RGBA sprite slicer.
- [x] Merge #250 Gemini Omni video feature (owner-merged); additive type-check fixes retained.
- [x] Merge #249 canonical v1 schema, fixtures, Android fixture projection and TS relational validator.
- [x] Inspect hosting environment variable names/WAF without reading secrets.
- [x] Preserve Android `minSdk 24`; make no main branch-protection change.

### PARTIAL
- [ ] #113: schema/fixtures and TS relations; runtime schema execution and full Kotlin/C99/WASM parity remain.
- [ ] #114: scalar C99 backend; aggregates/strings/arrays/floats/vectors/matrices, module imports, full stdlib and native AOT remain.
- [ ] #121: Accept negotiation slice; Streamable HTTP/SSE, resumability, task/cancellation and external interoperability remain.
- [ ] #250: feature is merged; production caller identity, job/project ownership and per-user quotas are not implemented.

### IN PROGRESS
- [ ] #252 exact-head documentation checks and merge review.
- [ ] Latest main post-#249 Gradle/Android instrumentation and CodeQL checks.

### BLOCKED
- [ ] #110 production session/JWT identity, tenant/object ACL, production Redis secrets and distributed quota/spend verification.
- [ ] #183 safe LM Studio SDK/Zod advisory remediation.
- [ ] #164 live Base44 authentication, per-user/project authorization and CRUD evidence.
- [ ] Vercel preview builds while provider 24-hour build limit is active.

### NEEDS VERIFICATION
- [ ] Complete latest-main and documentation exact-head CI.
- [ ] GCC/Clang strict-warning, ASan/UBSan and deterministic fuzzing for expanded IR.
- [ ] WASM/C99/VM golden parity for host commands and math semantics.
- [ ] Physical Android API 24 device, ARMv7/ARM64 profiling, memory/thermal/battery/audio soak and GLES fallback.
- [ ] Real identity, forged-Origin rejection, job ownership, Redis two-instance quota/outage, provider billing-ceiling and abuse tests.
- [ ] Full MCP transport conformance and cross-client interoperability.
- [ ] Native AOT/assembly remains future work, not a current acceptance claim.

**No production-ready or full-language-complete claim is made.**
