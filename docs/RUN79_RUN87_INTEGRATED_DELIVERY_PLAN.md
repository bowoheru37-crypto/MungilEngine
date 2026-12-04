# RUN79–RUN87 Integrated Delivery Plan

**Target branch:** `feature/run79-renderer-resource-contracts`  
**Base:** RUN78 merge `c950135135521aacbf1398aa400ab0258e8a9b3d`  
**Merge policy:** one integrated PR; no intermediate merges to `main`.

## Delivery rule

Complete the dependency-linked implementation across RUN79–RUN87 on this branch. Use existing modules and adapters wherever possible. Do not introduce a new framework or dependency unless the current code demonstrably cannot meet a requirement. Keep changes small, cohesive and reviewable within the one integration branch. No release claim or merge based on documentation alone.

Run only quick source/contract checks needed to avoid compounding a known defect during implementation. The full acceptance matrix is run after RUN87 is implemented, then all required workflows are rerun against the merge commit. GitHub CI may run automatically on pushes; those results are recorded, not bypassed.

## RUN79 — Renderer resource foundation
- Typed generation-safe resource handles and bounded registry.
- Explicit resource lifecycle, context generation and bounded restoration budget.
- Validated render-pass descriptors.
- Preserve legacy renderer submission APIs.

## RUN80 — GLES3 rendering vertical slice
- Implement a real Android GLES 3.0 adapter on the owning GL thread.
- Buffer/texture/program allocation, upload, binding and deterministic deletion.
- Indexed mesh draw path and explicit pass-state application.
- Context-loss recovery using RUN79 descriptors.
- No Vulkan/WebGPU claims; WebGL2 is a separate browser adapter.

## RUN81 — Mesh, material and texture pipeline
- Reuse existing mesh import/validation and binary schema.
- Add GPU upload staging, vertex/index layout validation, material binding and texture/sampler cache.
- Add bounded mip/texture memory policy and content identity.
- PBR only as a capability/quality-tiered material path; retain low-cost unlit fallback.

## RUN82 — Lighting and post-processing
- Forward renderer baseline, bounded light count and deterministic light selection.
- Shadow and post-process features behind capability and quality gates.
- Correct linear/sRGB handling, tone mapping and explicit render-target budgets.
- Disable expensive effects on low-entry devices by measured policy.

## RUN83 — Animation and deformation
- Connect existing scene/animation representations to render snapshots.
- CPU skinning fallback; GPU skinning only when capability and benchmarks justify it.
- Bound bones, clips, blend work and animation memory; avoid per-frame allocations.

## RUN84 — Audio and audiovisual synchronization
- Extend existing PCM/audio safety foundation instead of creating a competing mixer.
- Keep audio callback allocation-free and non-blocking.
- Add spatial attenuation/panning behind a backend adapter and bounded voice budget.
- Synchronize animation/audio events through simulation timestamps.

## RUN85 — World and asset streaming
- Reuse existing asset container, import guards and scene serialization.
- Add bounded asynchronous staging, cancellation, cache eviction and incremental GPU upload.
- Add LOD/scene chunk budgets, content hashes and dependency validation.
- Never perform file/network/decode work on the render or audio callback.

## RUN86 — Network synchronization
- Reuse existing networking/AI contracts and portable simulation boundaries.
- Add versioned snapshot/delta contracts, interpolation buffers and bounded queues.
- Separate authoritative simulation from presentation; reject malformed/oversized payloads.
- Network loss must degrade gracefully and never block render/audio.

## RUN87 — Device adaptation and production readiness
- Integrate measured CPU/GPU/frame-time/memory/thermal signals into quality policy.
- Define device tiers from probed capabilities, not device-name assumptions.
- Add benchmark scenes, deterministic visual fixtures and telemetry hooks without mandatory network access.
- Record APK/AAB and asset/package budgets, memory peaks, thermal soak and performance on representative hardware.

## Full acceptance after RUN87

1. Android JVM unit tests, including all new lifecycle, rendering, import, audio, streaming and network boundary tests.
2. Debug and optimized release APK builds; R8 mapping and artifact upload.
3. Portable C core, fuzz and WASM workflows.
4. Browser/WebGL2 build and smoke/visual checks where the browser project is in scope.
5. Static analysis, dependency/security review and API compatibility checks.
6. Context-loss, malformed-input, queue saturation, cancellation, resource leak and shutdown tests.
7. Performance benchmarks with hardware, OS, driver, resolution, quality settings and repeated-run methodology recorded.
8. Confirm no regression to existing 2D/portable runtime or saved project formats.

A test that cannot run in hosted CI (physical GPU, thermal soak, audio device, browser GPU conformance) is explicitly marked **hardware/manual pending**, never silently marked passed.

## Merge and post-merge gates

- Resolve all review findings and ensure the branch is not behind `main`.
- Require all relevant GitHub checks on the exact PR head.
- Vercel quota/rate-limit failures are reported separately; they are not Android failures and are not green deployment evidence.
- Merge the single integration PR only after the full acceptance report is green, except explicitly documented hardware/manual checks.
- Verify `main` points to the merge commit and rerun Android, portable-core/WASM and applicable browser checks against that exact commit.
- Publish a final evidence report with commit SHAs, workflow URLs, artifacts, benchmark data and remaining limitations.

## Scope guard

A backend interface, architecture document, mock renderer or fake benchmark is not a production implementation. A stage is complete only when its code is connected to the runtime and the relevant automated or hardware evidence exists. If a stage reveals a foundational defect, fix it at its source rather than adding a parallel subsystem.

## RUN80 implementation update — GLES3 first vertical slice

Added `Gles3RenderBackend.kt` as an actual Android GLES 3.0 `RenderBackend3D` adapter. It probes active-context limits, compiles/links a minimal unlit shader, uploads bounded position-only Float32 indexed meshes to VBO/IBO storage, creates bounded flat-color material handles, draws using the camera view-projection and copied model matrices, enforces owning-thread access, and releases context-owned buffers/programs. Unsupported mesh layouts are deliberately rejected rather than silently interpreted. This is a first executable GLES slice, not a complete production renderer: it is not yet wired into the Compose application lifecycle, has no EGL/context-loss restoration adapter, no textures/PBR/lighting/shadows/post-processing, and currently issues one indexed draw per instance rather than GPU instancing. Those are explicit RUN80–RUN82 follow-up gates.
