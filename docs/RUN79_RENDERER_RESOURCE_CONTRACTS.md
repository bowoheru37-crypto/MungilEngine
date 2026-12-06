# RUN79 — Renderer Resource Contracts and Render-Pass Foundation

**Date:** 5 December 2026 (Asia/Jakarta)  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Base:** `main` at `c950135135521aacbf1398aa400ab0258e8a9b3d`  
**Branch:** `feature/run79-renderer-resource-contracts`  
**Status:** RUN79 contracts and JVM tests are implemented in `main`; RUN80 GLES3 is a connected but partial runtime vertical slice. Emulator instrumentation is now part of Android CI; physical-device profiling and full renderer parity remain open.

## 1. Objective

Turn the RUN73 backend-neutral submission interface plus RUN78 CPU frustum/AABB culling into a lifecycle-safe renderer foundation. RUN79 deliberately does not claim a production GPU backend. It establishes the contracts needed to add GLES 3.0 first and WebGL2 as a separate adapter without leaking platform APIs into scene, simulation, or authoring code.

## 2. Verified starting point

- `Renderer3D` has a bounded command queue, copied model matrices, adjacent compatible batching and CPU frustum culling for submissions carrying world-space AABBs.
- Unbounded legacy submissions remain visible for compatibility.
- `RenderBackend3D` is a narrow interface and backend implementations are expected to execute on their owning graphics-context thread.
- The repository now has a concrete Android GLES3 backend, context-owned buffer/program/texture stores, a runtime lifecycle driver and a Compose gameplay adapter. WebGL2, render graph, shader cache, texture-backed/PBR materials, GPU timer queries and device benchmarks remain incomplete.
- Android JVM, Debug and optimized Release CI pass on the current mainline. GLES3 EGL/indexed-draw and GLSurfaceView lifecycle instrumentation now run on an API 36 emulator in CI. The three Vercel status contexts may remain blocked by account build-rate limits; they are not Android failures or deployment evidence.

## 3. Scope and deliverables

### 3.1 Resource identity and lifecycle

Define backend-neutral typed handles for mesh, material, texture, sampler, shader/program and render target. A handle must include a generation/version component so a stale handle cannot alias a newly allocated resource after slot reuse.

Define explicit states: `UNINITIALIZED`, `QUEUED`, `READY`, `LOST`, `RELEASE_QUEUED`, `RELEASED`, `FAILED`. State transitions must be validated; repeated release is idempotent; failed creation never publishes a READY handle.

Resource descriptors carry bounded dimensions/byte counts, format, usage, mip policy and ownership metadata. Reject invalid, overflowed, unsupported or over-budget descriptors before backend allocation. The registry owns metadata and references, not raw platform pointers.

### 3.2 Context-thread command boundary

GPU create/update/destroy calls must be marshalled to the owning graphics thread. Producers submit bounded commands; no blocking wait, disk/network I/O, decoding, shader compilation, or unbounded allocation is permitted on the frame thread.

Specify queue capacity, overflow behavior, cancellation, shutdown drain policy and context-generation checks. Context loss invalidates backend objects while preserving only reconstructible descriptors/source references. Restoration recreates resources incrementally under a per-frame byte/time budget.

### 3.3 Render-pass contract

Introduce immutable pass descriptors for clear/depth/cull/blend state, target, viewport and pass kind (opaque, transparent, overlay). Validate incompatible combinations. Preserve submission order unless a later, separately tested opaque sorting policy explicitly proves depth/state correctness. Transparent ordering must remain deterministic.

RUN79 may define and test backend-neutral pass data; concrete GL state application belongs to RUN80/GLES3 adapter work.

### 3.4 Frame and capability contract

Document the frame lifecycle: begin → acquire immutable render snapshot → cull/build bounded draw list → execute declared passes → present → retire deferred resources. A failed pass must still close the frame and release temporary ownership deterministically.

Capabilities must be probed from the active backend/context, validated and exposed as immutable snapshots. An interface declaration or enum is not evidence that a GPU feature is supported.

### 3.5 Compatibility and migration

Keep existing `Renderer3D` constructors and submit overloads compatible. Do not mass-migrate or delete the legacy `com.example.engine` implementation while canonical `ai.mungil.engine` ownership is still being reconciled. Any migration must be adapter-based and covered by parity tests.

## 4. Non-goals

- GLES3 is implemented for a bounded Android primitive subset; this is not full visual parity or a claim of WebGL2, Vulkan or WebGPU support.
- No PBR, shader language/compiler, texture compression/transcoding, GLB runtime, GPU skinning, shadows, post-processing or spatial audio in this stage.
- No change to save formats or project schema.
- No new third-party dependency without a measured requirement.
- No performance/FPS claim without repeatable device measurements.

## 5. Required tests

1. Handle allocation, generation increment, stale-handle rejection and deterministic slot reuse.
2. Invalid descriptor, integer overflow, dimension/byte budget and unsupported-format rejection.
3. Legal/illegal lifecycle transitions, idempotent release and failed-create rollback.
4. Bounded command queue full behavior, cancellation and shutdown drain.
5. Context loss/restoration, stale context-generation rejection and partial restore budget.
6. Render-pass validation, deterministic pass ordering and frame cleanup after backend exceptions.
7. Regression tests proving existing submit/batching/frustum behavior remains intact.
8. No per-frame/per-submit allocation in the contract hot path where measurable by existing test instrumentation.

## 6. Quality gates

- Android JVM unit tests pass.
- Debug APK and optimized release APK assemble.
- Static/type checks and repository-specific validation pass.
- New tests cover malformed, boundary, lifecycle and failure paths.
- No new warnings or dependency drift left unexplained.
- CI is green on the exact PR head and again on the merge commit.
- Vercel quota failures are reported separately; they must not be relabelled as successful deployment.
- No release readiness claim until GLES3 rendering, context-loss tests, physical-device profiling and browser parity are separately evidenced.

## 7. Exit criteria

RUN79 contracts and tests are implemented and merged. RUN80 now includes context ownership, buffer/program/texture resources, explicit GL-thread lifecycle, Compose gameplay snapshot integration, a minimal indexed-mesh draw path, EGL smoke coverage and emulator lifecycle instrumentation. RUN80 remains partial until supported mesh layouts, texture-backed materials, visual parity, physical-device testing and measured performance are complete. WebGL2 remains an independent browser adapter after the native contract stabilizes.

## 3.5 Implemented bounded graphics-thread command delivery (branch update)

`RenderCommandQueue` now provides a fixed-capacity, non-blocking producer queue for CREATE/UPDATE/RELEASE/RESTORE control-plane commands. It binds a single consumer thread, enforces per-drain command budgets, preserves FIFO order, rejects malformed/stale-generation metadata, and supports deterministic close-and-clear shutdown. Queue saturation is explicit (`offer` returns false); producers must retain/retry or degrade work outside the frame loop rather than block the graphics thread. JVM tests cover capacity, FIFO, drain budgets, invalid commands and shutdown. This queue is a transport contract only: concrete GLES3 resource creation remains RUN80 work.
