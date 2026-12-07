# Core Workflow Roadmap and Live Status

**Verified:** 7 December 2026, 11:32 Asia/Jakarta  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Default branch:** `main`  
**Verified main HEAD:** `d5b6c7a5bae63a7d6bd5ac2f94c3d5334c8a86bd`

This document is a live audit snapshot, not a declaration that every feature is production-ready. Source code, exact-commit CI, deployment evidence and platform smoke tests are authoritative. Recheck GitHub before each merge or release decision.

## 1. Current repository state

- One open pull request: **#154**, a draft procedural humanoid animation catalogue.
- Seven open issues: **#106, #110, #113, #114, #121, #123, #134**.
- Mainline Web/TypeScript CI: success on the verified HEAD.
- Mainline Android CI: success on the verified HEAD, including JVM tests, Debug APK, optimized Release APK and API 36 GLES3 instrumentation.
- Mainline CodeQL Java/Kotlin, JavaScript/TypeScript and C++ analyses, Actions analysis, and Dependency Review: success in the Web CI run on the verified HEAD.
- Vercel commit statuses: two deployment contexts failed due to the provider build-rate limit; one deployment context succeeded. This does not establish a fully verified production deployment.
- The repository defines separate Web, Android and Portable C99 Core workflows. No Portable Core run tied to the verified HEAD was found in the latest push-run lookup; do not infer its status from Web or Android CI.
- Main branch protection is intentionally unchanged. Do not modify its rules as part of this work.

## 2. Open pull request

| PR | Scope | Disposition |
|---:|---|---|
| #154 | Procedural universal humanoid animation catalogue, retarget aliases, Studio playback and root-motion selection | Draft. Latest Web and Android CI runs on head `34eea4d2cacb6eedffdab653c86ea3b4769f0df6` succeeded, including Android instrumentation and CodeQL Java/Kotlin. Preview deployment is not verified. Keep unmerged until the author marks it ready and the full acceptance/review requirements are satisfied. |

PR #154 is not a substitute for the higher-priority security, MCP, compiler or canonical-contract work below.

## 3. Core workflow audit and remaining work

### P0 — Backend security and production boundary (#110, #106)

**Verified on main:** server-side API-token enforcement primitives, fail-closed production token configuration, security headers, bounded request bodies, process-local rate/concurrency controls, bounded stores and MCP origin/header/session controls exist.

**Not yet proven / still required:**
- Verify the actual production gateway, TLS termination, trusted proxy configuration and route exposure.
- Verify authenticated identity and authorization for generation and MCP clients.
- Add or verify distributed per-user/IP quotas, concurrency controls and provider spend limits; process-local stores do not protect across replicas.
- Verify WAF/DDoS mitigation, CORS/CSRF/CSP, SSRF and outbound URL restrictions at the deployed boundary.
- Verify timeouts, body/response limits, observability, abuse response and production smoke tests.
- Preserve private-LAN development compatibility while narrowing cleartext policy safely.
- Recheck current CodeQL alerts against the exact main SHA; historical PR alerts are not evidence of current alert state.

**Release gate:** no public production-readiness claim until deployment-side controls and smoke tests are evidenced.

### P1 — MCP server and AI tool workflows (#121, #123)

**Verified on main:** bounded JSON-RPC envelopes, server-side tool-schema validation, finite/range checks, input/output caps, deterministic grouping behavior, protocol-version constants, legacy initialize negotiation, bounded session storage and origin/Accept validation.

**Remaining:**
- Pin official MCP 2026-07-28 schemas and conformance fixtures.
- Implement and test the modern stateless `server/discover` lifecycle and per-request `_meta` semantics as a separate path.
- Preserve supported legacy handshake behavior; reject unsupported versions according to the pinned specification rather than silently claiming compatibility.
- Verify complete Streamable HTTP semantics, including GET/SSE where required, session lifecycle, cancellation and transport error mapping.
- Add catalog/schema parity tests, property/fuzz tests for every tool, output-size boundary tests and no-partial-mutation tests.
- Test provider routing, Prompt Director, Meta Muse and Qolbu through end-to-end flows with real server-side credentials where available. Unit tests do not prove live provider availability.

### P1 — Typed language, compiler and VM (#114)

**Verified foundations:** bounded lexer/parser, AST and structured diagnostics, typed `.mg` subset, capability checks, deterministic Typed IR, constant folding, dead-code elimination, reference evaluation and MBIN2 lowering exist. Legacy 16-bit bytecode and MBIN2 v2 remain separate compatibility formats.

**Remaining:**
- Complete immutable AST guarantees, module/import resolution, symbol tables and duplicate declaration diagnostics.
- Expand and freeze type, overflow, rounding and evaluation-order semantics.
- Add CFG validation, call-depth/stack/fuel accounting and host capability conformance.
- Add property/fuzz testing and differential golden fixtures across supported targets.
- Evaluate a versioned .mg-to-WASM backend separately; no JIT or arbitrary native execution is authorized.

Do not recreate existing lexer, Typed IR, reference evaluator or MBIN2 lowering.

### P1 — Canonical engine contracts (#113)

- Establish one authoritative versioned contract for project, GameSpec, scene/entity, asset, simulation snapshot, audio/VFX events, persistence and build/package manifests.
- Reconcile existing GameSpecV2, GenerationContext, asset registry and generation contracts before adding abstractions.
- Verify deterministic fixed-step event ordering and prevent presentation/UI systems from mutating authoritative simulation state.
- Add golden serialization, migration, replay and atomic save/load/import/export tests.
- Add shared conformance fixtures for TypeScript, Kotlin, Portable C99 and the supported WASM ABI.
- Keep ownership, disposal, cancellation, queues and memory/CPU/GPU/audio budgets explicit and bounded.

### P2 — Project, asset and authoring workflows (#134)

- Treat #134 as planning until implementation evidence exists.
- Reuse the existing archive parser, path validation, asset contracts and transactional import/export; do not create duplicate registries or extraction pipelines.
- Add read-only Godot/Unity/Unreal descriptor inspection with provenance, dependency and missing-reference reports.
- Add bounded ISO-9660 metadata inspection only for documented, unencrypted/open or user-owned content.
- Require preview, explicit mapping/confirmation, deterministic export and atomic import; never execute imported scripts or binaries.
- Keep unsupported proprietary formats opaque and do not bypass DRM or copy protection.

### P2 — Animation and asset runtime (#154)

- Verify deterministic clip catalogue, rig compatibility, retargeting, playback lifecycle, pause/resume, looping and export round trips.
- Keep in-place motion the default; root-motion export must not imply runtime root-delta application until a runtime consumer exists.
- Add physical-device performance and memory evidence after CI; procedural starter curves are not motion-capture-quality animation.

### P3 — Platform and release quality (#106)

- Web: browser/WebView import/export, GPU context loss, resource disposal and offline behavior.
- Android: physical low-memory device, lifecycle, thermal, ANR, sustained frame pacing and storage tests.
- Portable C99/WASM: exact-HEAD native GCC/Clang, sanitizers, CTest and WASM ABI/conformance evidence.
- Rendering/audio: bounded resource streaming, renderer parity only where tested, audio focus/route changes, underrun and cancellation tests.
- Maintain feature maturity and supported-platform matrix based on reproducible evidence, not feature presence alone.

## 4. Required execution order

1. Verify current main SHA, open PRs/issues, branch references, exact-head CI and current security alerts.
2. Close production-boundary security gaps without duplicating mainline controls.
3. Complete MCP runtime/schema and protocol conformance.
4. Complete canonical domain contracts and cross-platform conformance.
5. Advance typed language/compiler/VM in small compatibility-preserving stages.
6. Complete project/asset/animation workflows with transactional and resource-bound tests.
7. Run exact-head Web, Android and Portable Core CI; separately perform browser/WebView and physical-device acceptance.
8. Merge only reviewed PRs whose exact head has all required checks green; then verify the post-merge main SHA.
9. Delete only branches proven merged and unreferenced by open PR heads/bases, workflows, releases or recovery processes.

## 5. Acceptance and non-claims

- A successful Web/Android CI run proves only the tasks executed by those workflows.
- No Portable Core pass is claimed without a run tied to the relevant commit.
- A successful deployment context does not prove every production endpoint, identity boundary or abuse control.
- Process-local rate limits are not distributed abuse prevention.
- Emulator instrumentation is not physical low-end device acceptance.
- Portable C99/WASM is not the Android app runtime.
- Typed .mg/MBIN2 foundations do not imply native machine code, JIT or full language completion.
- Animation catalogue/export does not imply contact-aware IK or runtime root-motion consumption.
- No zero-defect, zero-crash, zero-OOM or zero-vulnerability guarantee is made.
