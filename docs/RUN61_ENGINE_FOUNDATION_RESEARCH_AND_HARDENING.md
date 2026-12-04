# RUN61 — Engine Foundation Research and Hardening

**Date:** 4 December 2026  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Working branch:** `audit/godot-4.8-rc-source-adaptation`  
**Scope:** architecture decisions, portability, memory, security, persistence, rendering and validation.

## 1. Verified CI baseline

The Portable Core GCC and Clang jobs and the Portable Core WebAssembly build/smoke job passed for commit `ec2558620c060c28e8480169372a1da0619898a9`.

The Android job failed during Kotlin compilation. The same base commit `087a37981f6b5acc4a9aee5939205d6d953ff157` on `main` already failed with the same compiler diagnostics. The files named by those diagnostics have identical Git blob SHAs on `main` and the WASM branch. The current WASM PR did not modify those Kotlin files; treat the Android issue as a pre-existing mainline regression, not a regression introduced by the WASM adapter.

Confirmed Kotlin failure groups include:
- Missing symbols in `MainViewModel.kt` (`MAX_SCENE_ENTITIES`, `createUniqueId`, `appendEntity`) and conflicting overloads.
- Renderer model mismatches and missing fields in `GameCanvasRenderers.kt`.
- Duplicate model types under `ai.mungil.engine` and `com.example.engine`, causing argument type mismatches across renderer and screen code.
- Missing `stepGameWorldInto`, MCP tool registry symbols, and `ProjectDataBounds`.
- A `buildWizardGameSpec` call with more arguments than its declaration.

Do not mask this failure by skipping Android compilation or weakening the CI gate. Repair the model ownership/import graph in a separate, focused Android remediation branch.

## 2. Newly discovered portable-core persistence defect

The previous sparse save format stored only active entities. Deserialization called `mungil_world_init`, which reset every inactive entity's generation to 1. A stale handle from a destroyed generation-1 entity could therefore become valid again if the same slot was reused after loading a save. This is an ABA/stale-handle aliasing defect.

### Remediation implemented on this branch

- Bump world save format from version 1 to version 2.
- Store a fixed record for every entity slot, not just active entities.
- Persist each slot's generation, including inactive slots.
- Encode active/inactive state explicitly; inactive records must contain canonical zero transform/velocity values.
- Require a complete slot table with unique, in-range indices and nonzero generations.
- Validate the full input and CRC before mutating the destination world.
- Reject version-1 sparse saves rather than silently loading them with weakened handle guarantees.
- Keep save buffer size bounded and capacity-specific to `MUNGIL_MAX_ENTITIES`.

A regression test now destroys an entity, saves and reloads the world, respawns into the same slot, and verifies the old handle remains invalid. Additional malformed-table tests cover duplicate/out-of-range indices, zero generations, invalid flags, noncanonical inactive records, truncated/extra data and payload/count mismatch.

The binary save format is intentionally not considered a released stable format until versioning/migration policy is reviewed. If older save compatibility becomes a requirement, implement an explicit migration path with a handle invalidation/epoch policy; do not silently reinterpret v1.

## 3. Architecture principles

### 3.1 One canonical owner per capability

Keep one logical contract and platform adapters. Avoid duplicated scene, physics, renderer, audio, resource, input and project-state models.

| Layer | Responsibility | Must not own |
|---|---|---|
| Portable C99 core | Deterministic fixed-step simulation, compact world state, bounded collision primitives | DOM, Android lifecycle, browser storage, UI |
| WASM bridge | Narrow fixed-width ABI, explicit ownership, bounded copies and status mapping | Scene/editor policy, direct DOM access |
| TypeScript PWA/Studio | Editor state, project orchestration, browser adapters, accessible UI | Second authoritative simulation implementation |
| Android/Kotlin adapter | Android lifecycle, platform I/O, UI, device APIs and native integration | Duplicate engine rules and duplicate serialized model definitions |
| Renderer backend | Convert canonical scene snapshots into GPU commands | Mutating authoritative gameplay state |
| Asset pipeline | Import, validate, hash, cache and resolve immutable resource IDs | Unbounded in-memory asset duplication |

### 3.2 Fixed-step and deterministic simulation

- Keep simulation tick fixed and independent of render frame rate.
- Use a bounded accumulator and bounded catch-up steps; explicitly count dropped backlog.
- Keep render interpolation read-only and outside authoritative simulation state.
- Map input events to tick-stamped commands so replay and deterministic tests can reproduce input.
- Avoid floating-point state in the deterministic core where fixed-point arithmetic is sufficient.
- Specify integer overflow, saturation, division, rounding, RNG algorithm and seed behavior.
- Separate wall-clock, monotonic clock and simulation tick APIs.

### 3.3 Data layout and ECS

Start with the current fixed-capacity entity table. Do not introduce a general-purpose archetype ECS dependency until benchmarks show the current structure is the bottleneck.

Next measured increment:
1. Define stable component IDs and schema versions.
2. Add a sparse component pool or compact SoA arrays only for components with measured iteration cost.
3. Add cached query membership only when structural changes are rare enough to amortize maintenance.
4. Preserve stable entity handles with generation checks.
5. Keep iteration order deterministic where gameplay results depend on order.
6. Benchmark sparse-set versus archetype storage at 32, 128, 512 and 2,048 entities on both desktop and low-end Android.

### 3.4 Rendering strategy

- WebGL2 is the browser baseline; capability-detect extensions and limits.
- WebGPU is an optional backend, never a required path for the low-end browser target.
- Keep renderer backends behind a small command/snapshot interface.
- Batch by texture/material and preserve a strict draw-call budget; avoid per-entity GPU state changes.
- Use atlases and texture compression where supported; provide ETC2-compatible fallback for Android devices that lack ASTC.
- Add resolution scaling and effect-quality tiers based on measured frame time and thermal state.
- Never assume a compressed texture format is supported merely because the browser API exists; query actual GPU capabilities.

### 3.5 PWA and project storage

- Service Worker/Cache Storage is for application shell and immutable, versioned static assets; it is not the authoritative project database.
- IndexedDB is for project metadata, scene documents, manifests and transactional asset records.
- Use content hashes for immutable assets and deduplicate by hash.
- Maintain explicit schema migrations, journal/commit records and recovery from interrupted writes.
- Query storage estimates and handle quota errors; best-effort browser data can be evicted.
- Request persistent storage only when justified and only after explaining the user-visible consequence.
- Provide explicit export/backup and restore flows; do not claim offline data is permanent.
- Apply file extension allowlists, MIME checks, magic-byte/signature checks, size limits, generated storage names and path normalization. Never trust user-supplied Content-Type or filenames.

### 3.6 WASM memory and ABI

- Keep wasm32 ABI fixed-width and versioned.
- Keep world pointers opaque; no arbitrary pointer arithmetic in JS.
- Define ownership and disposal for every allocation.
- Prefer caller-owned bounded buffers for hot-path reads/writes.
- Keep allocation out of per-frame APIs.
- Keep memory growth disabled only while the complete workload is proven to fit the fixed budget; surface allocation failure as a normal error, not an abort.
- Test memory ceiling, stack use, module startup, repeated create/dispose, malformed buffers and worker termination.
- Treat Emscripten settings as versioned build inputs; pin the SDK and inspect generated artifacts.

## 4. Performance and quality budgets

These are project targets to measure, not claims that all are currently achieved.

| Metric | Initial target / gate |
|---|---|
| Simulation | 30 Hz fixed step on low-end baseline |
| Catch-up | Explicit bounded max steps per frame |
| Core allocation | No heap allocation in simulation tick |
| Entity count | Existing default 128; capacity configurable and tested |
| Rendering | Budgeted draw calls; batch before increasing count |
| Frame time | Record p50/p95/p99 CPU and GPU; do not use average FPS alone |
| Memory | Track native heap, WASM linear memory, JS heap and decoded textures separately |
| Startup | Cold/warm startup and first interactive frame |
| Battery/thermal | Long-session profiling, thermal-state response and adaptive quality |
| Storage | Quota failure, interrupted write, migration and restore tests |
| Stability | ASan/UBSan native tests, malformed-input tests, browser E2E and Android regression |

## 5. Security and robustness gates

- Treat all project files, archives, image/audio/video imports, generated prompts and network payloads as untrusted.
- Enforce archive entry count, nesting depth, compressed/uncompressed byte limits, path traversal prevention and decompression-ratio limits.
- Validate MIME and file signatures; do not trust extensions alone.
- Bound JSON depth, string lengths, array lengths, entity/component counts and network message sizes.
- Use explicit allowlists for supported resource formats and script capabilities.
- Never execute imported scripts by default; use a restricted VM or capability-limited runtime if scripting is introduced.
- Make deserialization transactional: validate all fields, indices, counts, references and checksums before changing live state.
- Fuzz parsers and serializers; preserve every discovered crashing input as a regression fixture.
- Keep dependency versions pinned and run license, vulnerability and reproducibility checks before release.

## 6. Research references

The references below are primary specifications or official project documentation where possible. They are architectural inputs, not proof that a particular implementation has been benchmarked on MUNGIL hardware.

### WebAssembly and compilation
- W3C WebAssembly Core Specification: https://www.w3.org/TR/wasm-core/
- WebAssembly specification index and embedding APIs: https://webassembly.org/specs/
- Emscripten compiler settings, memory and export controls: https://emscripten.org/docs/tools_reference/settings_reference.html

### Browser graphics
- MDN WebGL API and WebGL 2.0 compatibility notes: https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API
- MDN WebGPU API and availability notes: https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API
- W3C WebGPU Candidate Recommendation Draft: https://www.w3.org/TR/webgpu/

### Browser storage and PWA
- MDN IndexedDB API: https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API
- MDN storage quotas and eviction: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- MDN Service Worker API: https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
- MDN Cache API: https://developer.mozilla.org/en-US/docs/Web/API/Cache

### Engine architecture and ECS
- Robert Nystrom, Game Programming Patterns: https://gameprogrammingpatterns.com/
- Bevy ECS concepts: https://bevy.org/learn/quick-start/getting-started/ecs/
- Flecs entity/component model: https://www.flecs.dev/flecs/md_docs_2EntitiesComponents.html
- Flecs query caching and archetype tradeoffs: https://www.flecs.dev/flecs/Queries.html

### Android performance and assets
- Android game texture compression (ETC1/ETC2/ASTC): https://developer.android.com/games/optimize/textures
- Android game optimization and thermal guidance: https://developer.android.com/games/optimize
- Android performance issue diagnosis: https://developer.android.com/topic/performance/issues
- Android Studio profiling: https://developer.android.com/studio/profile

### Security
- OWASP File Upload Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html

## 7. Implementation order

1. Land and validate the save-v2 generation fix on this branch.
2. Keep the Android compile regression separately tracked and repair its canonical model/type ownership.
3. Add deterministic command queue and fixed-step replay tests.
4. Add a stable component registry and serialization schema before building a larger ECS.
5. Add scene snapshot contract between core and renderer.
6. Add WebGL2 renderer capability tests and a WebGPU experimental adapter only behind capability detection.
7. Add IndexedDB project store, content-hash asset manifest and recoverable transactions.
8. Add archive/import security limits and fuzz fixtures.
9. Add browser E2E and low-end Android profiling before enabling Studio integration by default.
10. Retire duplicate systems only after parity tests and provenance checks pass.

## 8. Non-claims

- No claim that the entire game engine or PWA Studio is complete.
- No claim that WebGPU works on every target browser or device.
- No claim that fixed memory is optimal until peak workload is measured.
- No claim that save-v2 is backwards compatible with version-1 saves.
- No claim that Android CI is green; the current failure is already present on the PR base commit.
- No archive deletion or bulk Godot source import is authorized by this research.

### Additional production-engine references
- Godot CPU optimization: https://docs.godotengine.org/en/latest/tutorials/performance/cpu_optimization.html
- Godot performance overview and tradeoffs: https://docs.godotengine.org/en/latest/tutorials/performance/
- Defold render pipeline and draw-call batching: https://defold.com/manuals/render/
- Defold runtime performance and scene graph optimization: https://defold.com/manuals/optimization-speed/
- PixiJS v8 performance tips: https://pixijs.com/8.x/guides/concepts/performance-tips
- PixiJS production performance guide: https://pixijs.com/8.x/guides/production/performance-tips/
- Three.js resource disposal and GPU lifetime: https://threejs.org/manual/pages/how-to-dispose-of-objects.html
- Three.js InstancedMesh API: https://threejs.org/docs/pages/InstancedMesh.html
- Flecs query caching and archetype tradeoffs: https://www.flecs.dev/flecs/Queries.html

### Practical lessons adopted for MUNGIL
- Profile before optimizing; culling can hurt CPU-bound workloads even while reducing GPU work. Use measured CPU/GPU frame time to choose.
- Batch compatible sprites/materials and avoid alternating render classes that break batches; preserve visual ordering where transparency requires it.
- Treat GPU resources as explicitly owned objects. Dispose geometry, material and texture lifetimes separately; reference-count shared textures and delay bulk eviction to avoid frame spikes.
- Keep collision geometry simpler than visual geometry and reuse pooled actors when active counts are bounded.
- ECS query caching/archetype layouts are not automatically faster for every workload; benchmark structural-change frequency and iteration speed before adopting them.
- Keep WebGL2 as a verified fallback even if a WebGPU renderer is available, and avoid per-frame object creation in custom render loops.
