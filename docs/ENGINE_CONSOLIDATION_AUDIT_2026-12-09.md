# Engine Consolidation Audit and Integration Plan

**Audit date:** 9 December 2026 (Asia/Jakarta)  
**Baseline:** `main` at `4c088df067d8c04825c91ef9bfc340861f1dfe29`  
**Scope:** `MungilEngine`, `Mungil-Engine-v`, and `Mungil-engine-prompt-`  
**Status:** source inventory and architecture decision, refreshed against main after PR #259; no runtime implementation is changed by this document.

**Recent mainline checkpoints:** PR #259 merged at `04c959e30667e39d68211d3feee2ca08216c32dd`, correcting legacy MCP `initialize` version counter-offers while keeping stateless `2026-07-28` separate. PR #260 merged at `4c088df067d8c04825c91ef9bfc340861f1dfe29`, pinning Vercel runtime compatibility to Node 24.x; deployment of that exact SHA remains pending the canonical project's daily quota. This does not complete full Streamable HTTP transport conformance.

## 1. Executive decision

Use `MungilEngine` as the canonical repository. Treat the two sibling repositories as read-only donor/reference sources until each candidate change passes API, data-model, license/provenance, resource-bound, and behavioral-conformance review.

Consolidate **domain ownership, contracts, shared algorithms, and adapter boundaries**. Do not force TypeScript, Kotlin, C99, and WebAssembly into one binary or copy one platform implementation into another. Platform lifecycle, rendering, audio, storage, and hardware capabilities remain behind adapters.

The governing rule is: **one authoritative owner for each logical domain and mutable state; multiple thin, explicitly bounded platform adapters are allowed.**

No existing runtime module should be deleted or rewritten solely because another repository contains a file with the same name.

## 2. Repository comparison

| Repository | Snapshot inventory | Observed role | Consolidation decision |
|---|---:|---|---|
| `bowoheru37-crypto/MungilEngine` | canonical current repository | Main product: TypeScript Studio/runtime, Kotlin Android host, C99 portable core, WASM bridge, canonical contracts and CI | Canonical source |
| `bowoheru37-crypto/Mungil-Engine-v` | sibling reference repository | Earlier game/runtime variant with racing, simulation, scene, audio, generator and device-profile modules | Donor/reference only |
| `bowoheru37-crypto/Mungil-engine-prompt-` | sibling reference repository | Earlier prompt/generator-oriented variant with asset, audio, physics, compiler and project-format modules | Donor/reference only |

The sibling repositories contain similarly named modules, but their imports, state models, binary formats and feature scopes are not proven equivalent. For example, the older simulation implementations depend on different genre/template/racing types. They are not drop-in replacements for the current mainline runtime.

## 3. Current canonical boundaries observed

| Domain | Mainline owner / implementation observed | Adapter or supporting layer | Audit decision |
|---|---|---|---|
| Contracts | `contracts/canonical/v1/engine-contracts.schema.json`, `src/engine/canonicalContractV1.ts` (relational validator merged in PR #254 at `a070fb14996bf529201a426ab8cbb646345a2121`) | TypeScript, Kotlin, C99 and WASM conformance tests | Keep schema as normative envelope; make relational semantics portable and fixture-tested |
| Scheduling / lifecycle | `src/engine/runtime/core.ts` (`FixedStepClock`, `ResourceScope`, pools); `src/engine/kernel.ts` (`RuntimeKernel`) | Kotlin fixed-step runtime; C99 `MungilFixedLoop`; WASM façade | One normative timing/lifecycle contract; platform implementations remain separate |
| Scene / transform / math | `src/engine/runtime/math3d.ts`, `runtime/scene2d.ts`, `engineCore.ts` | Android `SceneHierarchy` / `Math3D`; C99 math/scene primitives; WASM handles | Preserve platform owners; converge units, coordinate conventions, error codes and fixtures |
| Physics / collision | `runtime/collision.ts`, `runtime/spatial.ts`, `engineCore.ts`, `modules/physics.ts` façade | Android physics and portable C99 geometry queries | Audit API overlap before moving code; keep broadphase, shape tests and presets distinct where responsibilities differ |
| Rendering | `runtime/canvas2dAdapter.ts`, `webgl2Backend.ts`, render modules | Android GLES3 / Canvas host | Share render commands/capability contracts, not graphics API implementations |
| Audio | `src/engine/audio.ts` (bounded WebAudio bus and voices) | Android `SoundEngine.kt`, `SpatialAudioMixer.kt` | Share audio event semantics, limits and lifecycle expectations; preserve native output adapters |
| Asset identity and persistence | `runtime/assetRegistry.ts` | IndexedDB and platform storage adapters | Single logical asset identity/metadata owner |
| Asset residency / GPU resources | `assetManager.ts` (tier policy, texture/buffer pools) | Runtime resource lifecycle and renderer | Keep separate from identity registry; this is cache/residency, not a second asset identity system |
| Asset compilation / binding | `unifiedAssetPipeline.ts` | Image compiler, atlas, production graph, asset manager, resource registry | Keep as orchestration/transaction boundary; no duplicate cache or registry |
| AI / generation | `aiProviderRegistry.ts`, `imageGenerationProviders.ts`, `generators.ts`, adaptive/game production pipelines | Server-side provider adapters | Provider-neutral request/response contract; credentials and quotas remain server-side |
| Mungil language / execution | `mungilLang.ts` (immutable AST, scalar Typed IR, enums/count-ranges, bounded project imports), `bytecode.ts`, `mungilEngineHost.ts`, `mungilWatBackend.ts` | Android VM and scalar C99/WASM target | Keep one language/IR/verifier/bytecode specification; preserve MBIN2 v2 and legacy compatibility; expand types only through versioned parity fixtures |
| Cross-engine import | Existing bounded importer foundations and issue #134 | Explicit source-format adapters | Import/analysis, not embedded third-party runtime execution |

### Important distinction: Asset Registry versus Asset Manager

These are complementary responsibilities, not duplicates:

- `runtime/assetRegistry.ts` owns durable asset identity/metadata and bounded stored bytes.
- `assetManager.ts` owns runtime residency, tier limits, pooled GPU/data textures and resource reuse.
- `unifiedAssetPipeline.ts` connects compilation, contracts, executable graphs, manager handles and persistence.

Consolidate their interfaces and lifecycle rules, but do not merge them into one class or let multiple components generate independent asset IDs.

### Important distinction: engine fusion matrix

`src/engine/engineFusion.ts` currently contains a pattern matrix for RPG Maker, M.U.G.E.N, Ren'Py, LÖVE2D, Cocos, Godot, Unity and Unreal, plus a heuristic stack selector and a mobile asset optimization-plan calculator. This is useful as a pattern catalog/planning layer. It is **not evidence that those third-party engines have been ported, embedded, or made runtime-compatible**. The Unity matrix entry also names `ecs.ts`, which was not found in the audited mainline path inventory. Before any capability is described as integrated, it must point to an existing implementation and an executable acceptance test.

## 4. Canonical contracts and parity gaps

The current v1 envelope covers Project, GameSpec, Scene, Simulation, Physics, Gameplay, Animation, Audio, AssetRegistry, SaveGame, Runtime, AI Task and BuildManifest. The open scope in issue #113 additionally calls for explicit contracts covering input, simulation snapshots/events, VFX events, quest, inventory, story/dialogue, and package manifests. These need an inventory and a deliberate additive or major-version decision; do not silently extend v1 with incompatible semantics.

Observed evidence:

- TypeScript tests read the canonical v1 schema and golden fixtures and exercise relational reference/graph validation.
- Android `CrossPlatformConformanceTest.kt` reads `valid-v1.json` and checks representative fields, but does not yet demonstrate the complete schema and negative semantic corpus.
- The portable C99 `conformance_v1.json` tests MNG1 v2 save/math/budget primitives. It is not the same as the canonical v1 domain-envelope fixture.
- The WASM facade exposes a narrow ABI v1 over the portable C99 core. It is not a full mirror of the Studio's project, AI or authoring model.
- Therefore, a shared fixture being present in a platform test is not, by itself, proof of full cross-platform contract parity.

### PR #254 merged checkpoint

PR #254 is merged to main at `a070fb14996bf529201a426ab8cbb646345a2121`. It adds TypeScript relational/semantic checks for project and asset references, graph cycles, platform targets, fixed-step cadence, physics/entity capacity, finite transforms/quaternion normalization, audio budgets, dense data arrays and accessor-safe input handling. The canonical v1 schema and validator are now present on main.

This remains a validator slice, not completion of issue #113 or proof that Kotlin/C99/WASM reject the same invalid corpus. The open work is executable structural schema validation on runtime paths, matching cross-target positive/negative fixtures, portable semantic error identifiers, deterministic replay and atomic persistence.

## 5. Binary and language compatibility rules

Do not collapse binary formats based on similar purpose:

- MNG1 v2: portable world-save layout; preserve the 20-byte header and 24-byte record contract.
- MBIN2 v2: current Mungil register-bytecode contract; preserve verifier and runtime behavior.
- Legacy 16-bit bytecode: isolate behind compatibility readers/tests until a documented retirement policy exists.
- Older sibling-repository MGB3, MSH1 and S3D1 formats: treat as external/legacy formats. Any import requires a versioned parser and explicit loss/migration report into canonical contracts.

All changes to units, coordinate handedness, integer width, enum meaning, fixed-point scaling, checksum/authenticity semantics or required fields must have a versioned migration and golden fixtures. CRC is corruption detection, not authenticity.

## 6. Recommended staged implementation

### Stage A — Freeze the inventory and owners

1. Maintain this ownership matrix as code moves.
2. For every overlapping function, record call sites, state ownership, public API, bounds, tests and compatibility obligations.
3. Classify each overlap as true duplicate, platform port, façade/re-export, cache versus registry, or orchestration versus implementation.
4. Do not remove legacy code until usage search and compatibility tests prove it is unused or safely replaceable.

### Stage B — Finish canonical contracts first

1. Complete structural schema and version policy.
2. Define stable error identifiers and relational invariants independently of platform code.
3. Add golden valid/invalid fixtures for unknown fields, malformed IDs, duplicate/dangling references, cycles, non-finite values, numeric overflow, capacity and atomic failure.
4. Add missing issue #113 domains through a reviewed schema evolution plan.
5. Keep MNG1 v2 and MBIN2 v2 fixtures unchanged.

### Stage C — Achieve target conformance

1. TypeScript must run structural schema validation followed by relational semantic validation.
2. Kotlin must consume the same valid/invalid fixtures and produce matching acceptance/error identifiers.
3. C99/WASM should validate their supported projection and explicitly reject or report unsupported authoring-only domains; they must not pretend to own project/provider state.
4. Compare deterministic fixed-step, transform, collision-query, serialization and command-boundary behavior with seeded differential tests.
5. Test atomic failure and idempotent cleanup, not only successful parsing.

### Stage D — Consolidate adapters and public façades

1. Route consumers through the canonical domain façade; avoid direct imports from old duplicate implementations.
2. Keep domain state mutation in one owner. Use commands/events or immutable snapshots across boundaries.
3. Keep host-specific I/O, graphics, audio, networking and storage inside platform adapters.
4. Enforce capability negotiation and typed “unsupported” results; never silently emulate missing platform features.
5. Bound bytes, entity counts, queue depth, concurrency, execution time, memory and cancellation at every untrusted boundary.

### Stage E — Migrate proven donors

For each candidate file from either sibling repository:

1. Compare behavior and data model, not filename.
2. Check provenance/license and dependency compatibility.
3. Adapt to canonical input/output types.
4. Add golden, negative, property/differential and fuzz tests.
5. Run exact-head CI and platform smoke tests.
6. Merge only after the candidate demonstrates a measurable capability improvement or reduces duplicated ownership.

### Stage F — Measure before/after and retire duplicates

Benchmark identical scenes and assets across low, mid and high tiers. Capture cold/warm startup, frame-time p50/p95/p99, dropped frames, input latency, CPU/GPU/memory/texture/audio budgets, import/decode time, audio underruns, resource leaks, build size and thermal behavior. Do not convert estimated numbers into measured claims.

Only after measured equivalence and complete caller migration should duplicate modules be deprecated and removed.

## 7. Acceptance gates

A consolidation slice is accepted only when all applicable conditions hold:

- One documented owner per domain and mutable state.
- No circular imports or duplicate registries, clocks, mixers, VM authorities or save stores.
- Contract versions, units, bounds, errors and migration policy are explicit.
- Same valid/invalid fixture outcomes on every target that claims support.
- Deterministic replay and binary compatibility tests pass.
- Untrusted imports are bounded, validated before mutation and atomic on failure.
- Lifecycle, cancellation, cleanup, malformed-input, fuzz and negative tests pass.
- CI is green on the exact PR head and again after merge.
- Physical low-end device/browser evidence is attached before performance or production-readiness claims.
- Unsupported capabilities and residual security risks are published accurately.

The general release/security gates in issues #106, #110 and #183 remain separate from this engine-consolidation workstream. Consolidation must not be presented as resolving authentication, distributed quota, provider-budget or dependency-advisory blockers.

## 8. External technical references

1. **JSON Schema 2020-12** — normative structural validation and schema dialect: https://json-schema.org/draft/2020-12 and https://json-schema.org/specification
2. **OWASP Secure by Design** — explicit boundaries, service/data ownership, least privilege, defense in depth, secure defaults, fail-secure behavior, simplicity and observability: https://owasp.github.io/www-project-secure-by-design-framework/
3. **WebAssembly Component Model / WIT** — single-focus composable interfaces and explicit imported/exported capabilities: https://component-model.bytecodealliance.org/design/interfaces.html, https://component-model.bytecodealliance.org/design/worlds.html, https://github.com/WebAssembly/component-model/blob/main/design/mvp/WIT.md
4. **Semantic Versioning 2.0.0** — communicate compatible versus breaking contract changes: https://semver.org/spec/v2.0.0.html
5. **OWASP Input Validation Cheat Sheet** — allowlist validation, syntax and semantic checks, input size bounds and validation at trust boundaries: https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html

These references inform design decisions; they do not replace tests against this repository's actual contracts and implementation.

## 9. Immediate priority

The next engineering unit should complete canonical contract ownership and cross-target fixture conformance on top of the merged PR #254 validator and current schema. PR #259's MCP negotiation correction is complete, but full Streamable HTTP transport conformance remains a separate issue #121 workstream. After cross-target contract fixtures are executable, use the same evidence to reconcile fixed-step/runtime, physics/transform, audio-event and asset-reference boundaries. Avoid broad code moves, new dependencies or sibling-repository merges until those contracts are executable and stable.

## 10. Consolidation and Low-Entry Mobile Optimization Checkpoint (15 December 2026, Asia/Jakarta)

Workspace inspection and consolidation performed directly on the current `/app/applet` snapshot (note: `.git` history is absent in this workspace container):

- **Shared isomorphic runtime primitives (`src/engine/runtime/core.ts`)**: Consolidated `clamp`, `clampByte`, `clampFinite`, `clampInt`, `isPlainRecord`, `isValidBase64`, `uint8ToBase64`, `truncateCodePoints` (with UTF-16 fast path), `fnv1a32Text`, `fnv1a32BytesHex`, `readBoundedResponseBytes`, and `readBoundedResponseText` with zero `node:*` imports so browser modules never pull server Node dependencies.
- **Shared server / protocol / DOM / Three.js owners**:
  - `src/engine/serverSafety.ts` aliases `isPlainJsonObject` and `clampFiniteNumber` to `runtime/core.ts` while retaining its Node crypto/SSRF boundary.
  - `src/engine/mcpRouter.ts` owns canonical `jsonRpcError` and re-exports `isPlainRecord` for `src/engine/mcpModernProtocol.ts`.
  - `src/engine/runtime/domUtils.ts` owns `triggerBlobDownload` and `formatBytes` for browser studio panels (`AssetWorkshopPanel.tsx`, `DeveloperToolsPanel.tsx`).
  - `src/engine/glbRuntime.ts` owns `createContactShadowTexture(opacity)` for `Bowo3DViewport.tsx` and `SandboxViewport.tsx`.
- **Register VM & dead-code cleanup**:
  - `src/engine/runtime/preparedRegisterVm.ts` consolidates `executePreparedRegisterProgram` and zero-GC `RegisterVmBufferPool.executeSlot` onto a single shared `runInstructionSlice` loop without allocating on hot calls.
  - Removed unreachable helper functions in `src/engine/humanoidGenerator.ts`.
- **Low-entry mobile hot-path optimizations (targeting constrained 2–3 GB RAM / 4-core Android devices such as Itel A70)**:
  - `src/engine/vfxParticles.ts`: `ConfigurableParticleEmitter.emitOne` caches parsed `Float32Array` primary/secondary RGB vectors across frames via `writeHexRgbNorm` instead of per-particle regex matching.
  - `src/components/SandboxViewport.tsx` & `src/components/GameViewport.tsx`: pre-allocated scratch particle origin and `BowoInputState` objects remove per-frame object allocations during `tick()`.
  - `src/components/Bowo3DViewport.tsx`: clamps `DynamicResolutionScaler` DPR (`initialScale: 0.82`, `maxDpr: 1.25` when `detectLowEndHardwareHeuristic()` triggers) to reduce fill-rate and thermal pressure while preserving identical desktop/mobile UI layout and existing file structure.
- **Verified workspace checks**:
  - `npm test`: 791 tests run (`786` pass, `0` fail, `5` skipped), including `src/game/coreHardening.test.ts` coverage for consolidated utilities, bounded response stream readers, and `ConfigurableParticleEmitter` dynamic color updates.
  - `scripts/run-static-analysis.sh`: passed (`0` errors, `1` pre-existing `window.open` warning in `GuideMcpPanel.tsx`).
  - `scripts/run-security-scan.sh`: passed (`0` security errors, `0` security warnings).
  - Note: physical Android device telemetry (e.g., on physical Itel A70 hardware) and GitHub PR CI status remain outside this workspace container and unverified on physical device hardware.

