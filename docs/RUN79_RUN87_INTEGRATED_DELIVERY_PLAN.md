# RUN79–RUN87 Integrated Delivery Plan

**Current baseline:** `main` before this delivery slice: `4f3253044c42027df6804d785e6b94b145acf1fd`  
**Status:** RUN79 contracts are implemented; RUN80 is an integrated but still partial GLES3 vertical slice; RUN81–RUN87 remain staged work.  
**Delivery policy:** land each verified stage in a focused PR from current `main`; do not mark a stage complete from documentation or a build-only result.

## Delivery rule

Continue the dependency-linked implementation across RUN79–RUN87 from the latest `main`. Reuse existing modules and adapters wherever possible. Add a framework or dependency only when the current code demonstrably cannot meet an acceptance requirement. Keep each stage small, cohesive and reviewable. No release claim or merge based on documentation alone.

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

Added `Gles3RenderBackend.kt` as an Android GLES 3.0 `RenderBackend3D` adapter. It probes active-context limits, compiles/links a minimal unlit shader, uploads bounded position-only Float32 indexed meshes to VBO/IBO storage, creates bounded flat-color material handles, draws using the camera view-projection and copied model matrices, enforces owning-thread access, and releases context-owned buffers/programs. Unsupported mesh layouts are rejected rather than silently interpreted. This first executable slice was subsequently extended with EGL/context lifecycle handling and Compose gameplay integration; see the 2026-12-06 update below. It remains a limited renderer, not full production visual parity.


## Implementation evidence update — RUN80 / RUN81 (2026-12-05)

- Added `Gles3RuntimeDriver` to connect `Gles3SurfaceView` callbacks with concrete `Gles3RenderBackend` and `Gles3TextureStore` instances. It recreates context-owned services after EGL recreation, drops stale GL names without deleting them in a replacement context, and performs deterministic teardown when the GL thread is still current.
- Added a bounded GLES3 RGBA8 texture/sampler store with direct-buffer upload, probed hardware texture-size and texture-unit limits, mip-chain byte budgeting, generation-checked handles, sampler deduplication, stale-handle rejection and explicit release.
- Added JVM contract tests for texture byte budgets, dimensions, SHA-256 identity syntax and mipmap sampler compatibility.
- These changes are an incremental implementation slice, not completion of RUN80 or RUN81. Subsequent work has mounted the runtime driver into the Compose gameplay screen and added an EGL smoke test; emulator-driven lifecycle coverage is being added in the current delivery. The texture store is still not bound into the draw material/shader path, MSH1 interleaved vertex/index layouts are not uploaded by the GLES backend, and retained CPU asset re-upload remains the scene adapter's responsibility.
- Latest verified baseline before these additions: Android CI run #855 passed JVM tests, Debug APK and optimized Release APK builds on commit `7c5c3e52dc20bbd8d75a86153514578634e0fdd7`. New commits require their own green workflow evidence; this prior result does not validate the new code.
- Vercel deployment checks on the earlier PR head failed due to the account's daily deployment quota. Treat this as deployment unavailable/rate-limited, not as a successful deployment and not as an Android build failure.

### Reference constraints applied
- Android's `GLSurfaceView` lifecycle requires forwarding Activity pause/resume and treating `onSurfaceCreated` as the authoritative context creation/recreation callback. Context-owned GPU objects must be recreated after context loss.
- glTF 2.0 metallic-roughness material semantics are the compatibility target for future PBR work: base-color texture RGB uses sRGB transfer while metallic/roughness data uses linear transfer; texture priority must degrade predictably on resource-limited devices.


## RUN86 implementation update — bounded snapshot interpolation contract (2026-12-05)

- Added `SnapshotInterpolationBuffer.kt`: fixed-capacity per-entity history (2–32 snapshots), bounded out-of-order insertion, duplicate/cross-entity rejection, oldest-sample eviction, finite-value/quaternion validation, interpolation, normalized quaternion interpolation, and capped velocity extrapolation.
- Added `SnapshotPacketGuard` to reject unsupported protocol versions, oversized encoded packets (64 KiB), excessive snapshot counts (128), and invalid sequence numbers before decoded snapshots are admitted.
- Added JVM tests for ordering, interpolation, eviction, duplicate/malformed input, cross-entity isolation, bounded extrapolation, quaternion normalization, reset, envelope limits and extreme finite values that would overflow during interpolation.
- Added `SnapshotPacketCodec`: versioned little-endian packet header, fixed-width entity records, caller-owned encode/decode buffers, strict size/count/sequence/version checks, duplicate entity-tick rejection, and all-record validation before destination mutation.
- Scope remains **RUN86 partial**: this is a bounded wire codec and presentation contract, not a completed transport, authoritative replication loop, delta compression, reliability/acknowledgement protocol, interest management, or end-to-end network integration. Those remain required before RUN86 can be marked complete.
- New head after this slice: `7c817bfb71ae50fb09cead1f21147596c7996a5e`. CI must validate this exact head; no test result from an earlier commit is transferable.


## RUN85 implementation update — bounded streaming scheduler (2026-12-05)

- Added `BoundedAssetStreamingQueue.kt` with fixed pending/in-flight capacities, shared byte reservations, deterministic priority/FIFO scheduling, duplicate-key rejection, cancellation for queued and active work, scene-epoch invalidation, and exact-once reservation release.
- Completion rejects actual byte counts above the request reservation; this prevents silently exceeding the scheduler's declared memory budget.
- Added JVM tests for queue saturation, byte budgets, priority order, concurrency limits, completion/cancellation, epoch invalidation and reuse after clear.
- Scope remains **RUN85 partial**: this schedules work but does not yet own worker threads, file/network decoding, cache eviction/content hashes, LOD selection, or incremental GL upload. Those operations must be integrated through existing storage/import/runtime boundaries and must never run on render/audio callbacks.
- New implementation commits: `fe8d87c0`, `4869314b`, `52400742`, `f2d51a7b`. CI must validate the latest branch head.


## RUN85 worker integration update — bounded asynchronous asset reads (2026-12-05)

- Added `BoundedAssetStreamingWorkerPool` over the existing byte-budgeted scheduler. It submits only admitted requests to a 1–4 worker executor, passes the request reservation as the reader's maximum byte contract, and returns payload ownership to a worker-thread listener.
- Successful, failed, oversized and cancelled reads release reservations; token identity prevents a cancelled worker from publishing stale data if a key is later reused. Scene-epoch cancellation invalidates both queued and active work.
- Added JVM tests for worker execution, reservation release on success and oversize rejection, and stale-result suppression after cancellation.
- RUN85 remains partial: the reader/listener are integration seams, not yet connected to StorageRepository/content-addressed cache, MGB3/MSH1 decode pipelines, LOD policy, cancellation-aware decompression or render-thread incremental GPU upload. Listener code must hand off GPU work to the GL thread and must not upload directly from the worker callback.

## RUN83 implementation update — bounded CPU skinning reference (2026-12-05)

- Added `BoundedSkinning.kt`: deterministic four-influence linear blend skinning with caller-owned output buffers, column-major bone matrices, finite-value validation, index bounds, bounded skeleton size (42 bones), and explicit vertex/influence caps.
- Added JVM tests for identity, translation, weighted blending, invalid indices/weights, malformed buffers, non-finite inputs and skeleton limits.
- This is a CPU reference/contract only. It is not yet connected to animation clips, skeleton hierarchy evaluation, pose interpolation, GPU vertex skinning, normal inverse-transpose handling, or the gameplay draw submission path. RUN83 remains partial until those pieces and device tests are complete.
- Implementation commits: `f3d4efdd`, `c65f00b5`. CI must validate the latest PR head.


## RUN84 implementation update — spatial audio math and PCM panning (2026-12-05)

- Added `SpatialAudioMixer.kt`: validated listener basis, inverse-distance attenuation, max-distance cutoff, equal-power stereo pan, bounded Doppler ratio, and caller-buffer mono-to-interleaved-stereo PCM conversion.
- Added JVM tests for center/left/right panning, attenuation, cutoff, approaching/receding Doppler direction, invalid listener data and output-buffer bounds.
- Connected `SoundEngine.playSpatialPcm` to the mixer and existing `AudioPool16`: validated world-space inputs are converted to bounded stereo PCM and played through a stereo `AudioTrack`; Doppler adjusts playback rate within a safe range. The input is copied before asynchronous processing and the track/voice slot are released on completion or failure.
- Hardened `AudioPool16` with synchronized slot accounting and a true 16-voice hard cap. The prior slot-steal behavior could not stop the displaced `AudioTrack`, so it could exceed the intended voice cap; saturated pools now reject new voices instead of pretending to steal. Added regression coverage. Suspend/shutdown no longer clears live reservations while their AudioTrack release jobs are still pending, preventing a released slot from being reused prematurely.
- Added integration-guard tests for empty/oversized PCM and invalid listener/source data. Existing DSP tests continue to cover panning, attenuation, Doppler direction and caller-buffer bounds.
- Scope remains **RUN84 partial**: simulation-owned emitter components, timestamped event scheduling, audio focus/device-route recovery, safe voice-steal semantics and physical-device latency/spatial validation are still outstanding.
- Implementation commits include `7f845a27`, `23ae51e9`, `f4c3aca4`, `32e0d894`, `45e02152`, and `bf5db8cc`. CI must validate the latest PR head.


## RUN87 thermal adapter update — platform sampling (2026-12-05)

- Added `DeviceProfiler.detectThermalPressure` to sample Android's PowerManager thermal status on API 29+, with a safe `NONE` fallback on older versions or unavailable services.
- Added a pure mapping for NONE/LIGHT/MODERATE/SEVERE/CRITICAL/EMERGENCY/SHUTDOWN and JVM regression coverage. The adapter is deliberately not called from the render hot path; a low-frequency platform monitor must feed the result into `Adaptive3DQualityController.sample`.
- RUN87 remains partial: this is platform thermal input only. No periodic monitor is wired into the Activity/runtime, GPU timer queries, benchmark fixture suite, sustained thermal soak, device-tier calibration or physical-device evidence has been delivered.


## RUN80 implementation update — Compose gameplay and emulator lifecycle validation (2026-12-06)

- Mounted Gles3SurfaceView into GameShellScreen through AndroidView; the fixed-step simulation publishes bounded GameWorld snapshots to the GL thread without allowing the GL thread to read mutable simulation state.
- Forwarded lifecycle pause/resume to the GLSurfaceView. EGL/driver failure switches the world layer to the complete Compose Canvas renderer while preserving the HUD and controls.
- Gles3SnapshotSceneRenderer consumes bounded snapshots and draws the supported primitive subset through indexed GLES3 meshes and flat-color materials. Gles3EglSmokeTest exercises an ES3 EGL context, actual backend mesh upload/indexed draw, GL error check and resource cleanup.
- Added Gles3SurfaceViewLifecycleTest to exercise real GLSurfaceView context creation, frame callbacks, pause cleanup and context recreation. Android CI now runs connectedDebugAndroidTest on an API 36 Google APIs x86_64 emulator using SwiftShader, and uploads instrumentation reports.
- Emulator evidence validates the GLES3 path and lifecycle under a software renderer; it does not substitute for physical-device GPU/driver compatibility, visual parity, performance, thermal soak or sustained memory testing.
- RUN80 remains partial: only the bounded position-only mesh/ellipse and flat-color material subset is rendered. MSH1 interleaved layouts, texture/material binding, PBR/lighting/shadows/post-processing, instancing, GPU timers, full Canvas visual parity and physical-device evidence remain open.
