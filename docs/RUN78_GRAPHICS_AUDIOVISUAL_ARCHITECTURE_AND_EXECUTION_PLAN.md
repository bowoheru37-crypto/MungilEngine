# RUN78 — Graphics, Audiovisual and Cross-Platform Quality Architecture & Execution Plan

**Date:** 5 December 2026 (Asia/Jakarta)  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Base:** `main` at `ea64528473da8fdf9cd812c858dc9ff2573e8d1f`  
**Branch:** `feature/graphics-audiovisual-roadmap-run78`  
**Status:** Active staged program. This document is a plan; each implementation claim must be backed by code, tests and measurements.

## 1. Product objective

Improve perceived and measured graphics/audio quality toward professional game-engine standards while preserving MUNGIL's defining constraints: low memory, bounded CPU/GPU work, small packages, responsive authoring, offline-first operation, predictable behavior, and broad Android/browser/desktop compatibility.

Do not attempt to clone the feature count or footprint of a monolithic engine. Optimize quality per byte, quality per millisecond, quality per watt, and maintainability. One logical project/content model and portable simulation contract should feed platform-specific render/audio adapters. Native, WebAssembly and browser presentation are related targets, not assumed to be one binary or one identical API implementation.

## 2. Verified baseline and truthful gaps

Repository evidence at the base commit:

- Android has a Kotlin/Compose application and existing 3D math, camera, scene graph, renderer submission contract, adaptive quality controller, CPU mesh import gate and JVM tests.
- RUN73 explicitly provides a backend-neutral submission foundation only. It does **not** provide a concrete GLES3, WebGL2, Vulkan or WebGPU renderer, GPU resource lifecycle, render graph, shader/material system, instancing, culling, or GPU timing.
- RUN74 provides bounded CPU-side MGB3/MSH1 mesh validation and staging only. It does **not** provide GPU upload, streaming, quantized semantic decoding or a full glTF/GLB pipeline.
- The portable C99 core is a fixed-capacity deterministic 2D foundation with a narrow WASM bridge. It is not a complete 3D runtime, renderer, general physics engine, asset runtime or general gameplay VM.
- Android's canonical domain package is documented as `ai.mungil.engine`; `com.example.engine` remains a temporary legacy/platform implementation area. The two trees must be inventoried and migrated by contract, not mass-deleted or duplicated.
- A bounded PCM SPSC ring exists, but RUN59 still describes the persistent streaming mixer as a plan; do not claim a complete mixer or spatial audio runtime.
- Android CI and portable-core/WASM CI exist separately. CI success is not proof of device GPU performance, browser visual parity, thermal stability or production readiness.

## 3. Architecture decision

### 3.1 Layered logical architecture

1. **Authoring/Studio:** project model, scene editor, visual scripting, profiler, asset vault, AI-assisted tools.
2. **Project/content contracts:** versioned project schema, scene schema, asset IDs, import manifests, capability registry and build graph.
3. **Portable simulation:** deterministic fixed-step state, entity handles, input commands, physics contracts, serialization and bounded scripting.
4. **Presentation:** render snapshots, render graph, camera, materials, animation presentation, particles and audio graph.
5. **Platform adapters:** Android/native, browser/PWA and desktop; each owns its GPU/audio context and lifecycle.
6. **Infrastructure:** build workers, content-addressed artifacts, manifests, checksums, CDN/cache, telemetry and QA.

The simulation must not block on renderer, file/network I/O, AI inference or audio. Render consumes immutable/read-only snapshots. Platform APIs are accessed only through adapters. Every resource has a clear owner, bounded capacity, cancellation path and deterministic release.

### 3.2 Rendering backends

- **Compatibility-first:** GLES 3.0 for Android and WebGL2 for browsers. These establish the first real GPU vertical slice and a broad fallback baseline.
- **Advanced optional:** Vulkan on native platforms and WebGPU in browsers where capability probes and conformance tests pass.
- **Emergency:** 2D/Canvas or software preview for limited authoring/compatibility scenarios, not a substitute for the 3D production backend.

Keep a backend-neutral render API and shared scene/material semantics. Do not create separate gameplay engines. Do not advertise Vulkan/WebGPU as implemented merely because a capability enum or interface exists. Device/context loss, resource recreation, shader failure and unsupported formats require tested fallback behavior.

### 3.3 Runtime and language policy

- C99/C11: compact portable runtime, deterministic math/simulation, binary parsers and bounded data structures.
- Kotlin: Android lifecycle, platform services, current app UI and integration adapters.
- TypeScript: Studio/PWA orchestration and browser interfaces.
- WebAssembly: sandboxed portable execution target; current adapter remains narrow until expanded with versioned ABI and tests.
- WGSL, GLSL and SPIR-V: shader sources/targets for respective backends.
- C++ only where platform GPU SDK integration materially requires it and behind a stable ABI.
- ARM64/NEON assembly only for measured hot spots after algorithm, data layout and compiler optimization; never hand-write the whole engine in assembly.
- A custom typed gameplay bytecode VM is optional and justified only for sandboxed user scripts, deterministic instruction budgets or portable visual scripting. Verify bytecode, bound call depth/instruction count/memory, and expose capability-based APIs; do not expose raw native pointers.

## 4. Graphics and math design

### 4.1 Frame pipeline

Input snapshot → fixed-step simulation → immutable render snapshot → visibility/culling → render-list construction → material/state grouping → opaque/depth passes → transparent passes → post-processing → UI/composite → present.

Render submission must be bounded and allocation-free after initialization. Resource creation, shader compilation, asset decoding, sorting, AI and network I/O occur outside the critical frame path. Transparency ordering is explicit; opaque reordering is allowed only when state/depth semantics remain correct.

### 4.2 Rendering features in staged order

1. Camera validation, frustum planes, sphere/AABB culling, deterministic draw-list generation.
2. Concrete GLES3/WebGL2 backend, GPU buffers, texture/sampler lifecycle, context-loss recovery and debug labels.
3. Explicit render passes/state: depth, cull, blend, opaque, transparent, render targets and presentation.
4. Material model and PBR: metallic/roughness, tangent basis, normal maps, IBL/environment probes, tone mapping and color-space correctness.
5. Shadows, baked lighting, selective dynamic lights, fog, bloom and quality-tiered post effects.
6. Instancing, mesh batching, LOD, occlusion, dynamic resolution and GPU timing.
7. Vulkan/WebGPU advanced backends, compute and advanced effects only after conformance/performance evidence.

Forward rendering is the default for low-entry devices; deferred rendering is optional and profile-gated. Prefer baked lighting and carefully budgeted dynamic lights on Tier 1. Ray tracing and virtualized geometry are explicitly out of the first production milestones.

### 4.3 Math and geometry

Maintain one canonical math contract for vector, quaternion, matrix, transform, plane, ray, sphere, AABB/OBB, frustum, projection, interpolation, spline, deterministic RNG and fixed-point operations. Float32 is appropriate for presentation transforms; fixed-point is used only where deterministic simulation semantics require it. Validate NaN, infinity, overflow, degenerate geometry, near-zero denominators and singular transforms. Use numerical integration (for example semi-implicit Euler) and bounded approximations; symbolic calculus is not a runtime dependency.

Mesh paths: static, skinned and procedural. Vertex layouts are versioned and use packed/quantized formats only when decode semantics, precision and GPU support are explicit. Keep CPU import separate from GPU upload; upload occurs on the graphics-context thread through resource handles.

## 5. Assets and art pipeline

Use an Asset Intermediate Representation (AIR) and content-addressed identity. Record source hash, schema/version, source/target format, dimensions, color space, alpha mode, units, coordinate system, mesh layout, materials, animation, dependencies, license/provenance, validation status and target tier.

Recommended formats by role:

- PNG: lossless sprite/UI and alpha-critical source art.
- WebP: compact raster delivery where supported and appropriate; decode/transcode before GPU upload.
- SVG: icons/vector UI after sanitization and bounded rasterization where needed.
- GLB/glTF: interoperable 3D scene, mesh, material, skin and animation exchange.
- KTX2/Basis Universal: GPU texture delivery/transcoding and mipmapped texture packages.
- WAV: source/master audio; OGG/Opus or platform-appropriate codecs for distribution.
- Versioned MUNGIL binary package: validated runtime chunks, dependency table, checksums and streaming metadata.

Pipeline: source creation (drawing/painting/sculpting/CAD/EDA/generator) → signature/MIME and metadata inspection → validation → optimization (atlas, mipmaps, quantization, compression, dedupe) → platform conversion → visual/structural QA → signed/hash-addressed manifest → chunked package/cache. CAD/EDA are source domains for technical/mechanical assets, not a mandatory runtime dependency. Preserve original editable source and license/provenance; never infer ownership or license from file extension.

## 6. Physics, animation, camera and audiovisual

### Physics

Fixed timestep; broad phase chosen by scene scale (spatial hash, sweep-and-prune or dynamic AABB tree); narrow phase (SAT/GJK/EPA as appropriate); bounded sequential-impulse solver; semi-implicit integration; 2D/3D primitive colliders; character capsule sweep; heightfield/chunk terrain. Use simplified static/kinematic bodies and event-driven updates whenever full rigid-body simulation is unnecessary. Test determinism, tunneling, collision edge cases and overload.

### Animation and camera

Animation state machine, blend trees, skeletal clips, root motion, bounded IK, retargeting, animation compression, facial/viseme events and LOD skeletons. Camera modes include perspective/orthographic/isometric, first/third-person, top-down and cinematic, with follow/orbit/look-at, collision handling, transitions and adaptive FOV. Camera participates in culling, streaming and LOD policy.

### Audio

Evolve PCM primitives into one persistent streaming mixer with bounded voice/command pools, a single playback owner, sample clock, panning, bus gain, music streaming, spatial attenuation and optional DSP (EQ/compressor/reverb/delay). Real-time audio work must not allocate, block, lock unpredictably, log, or perform file/network/AI calls. TTS stays outside the mixer and feeds bounded decoded audio. Add route/focus/lifecycle recovery and measure underruns, onset jitter, latency, CPU, memory, battery and thermals on devices.

### NPC audiovisual behavior

Personality/utility/behavior state drives action, movement, gaze, animation, expression and sound events through validated deterministic commands. Local LLM is optional and event-driven; behavior trees/state machines/utility AI provide offline fallback. Never run model inference per frame or let raw model output invoke platform capabilities.

## 7. Network and build infrastructure

Separate transport from authoritative simulation. Support HTTPS for APIs/content, WebSocket for web realtime and suitable UDP/QUIC/native transport for latency-sensitive multiplayer. Use server-authoritative validation where cheating matters, client prediction for local responsiveness, snapshots/delta compression, interest management, interpolation, reconnection and explicit reliability channels. Validate auth/session, sequence, payload size, rate, version and replay. No client-supplied state is trusted.

Build/content pipeline: source control → reproducible build workers → import/compile/optimize → static and format validation → automated tests → artifact hash/signature/manifest → versioned object storage/CDN → client cache and incremental updates. PWA offline boot and cache versioning must be tested; never download the full project for a small asset change. Keep credentials out of the client and do not make a remote AI service mandatory for playing a built game.

## 8. Adaptive quality and budgets

Maintain Lite/Standard/High profiles, selected by measured capabilities, frame-time percentiles, memory pressure, thermal state, screen size and backend features. Profiles control render scale, shadows, lighting, LOD, particles, animation update cadence, texture resolution, audio voices and optional AI tick. Quality changes use hysteresis to avoid oscillation. Never promise universal FPS; publish device-class test results.

Initial design targets (not measured guarantees): Tier 1 30 FPS; bounded draw/entity/voice/texture/queue budgets; no unbounded growth; audio worker independent; 30 FPS frame budget is 33.3 ms with explicit OS/compositor margin. Record CPU and GPU time separately, p50/p95/p99 frame times, memory peak/steady state, thermal and battery behavior, package sizes and visual quality. Establish budgets from actual device tests before hard-coding thresholds.

## 9. Verification and quality gates

Each slice must include unit/integration tests, malformed-input/fuzz coverage where relevant, performance/footprint measurements, regression fixtures, lifecycle/error-path tests, compatibility notes and documentation. Required cross-target conformance scene should exercise camera, mesh, texture, material, light, shadow, animation, particle and audio event semantics.

Release gates:
- Android JVM tests and debug/release assembly pass.
- Portable C99 GCC/Clang sanitizer tests pass; WASM build/smoke passes when touched.
- Browser smoke and WebGL2/WebGPU feature fallback tests pass when touched.
- No resource leaks, unbounded queue, audio underruns beyond agreed threshold, or context-loss crash.
- Visual regression tolerances are defined per backend and color space.
- Physical low-end Android and at least one modern Android/browser/desktop profile are measured before making performance claims.
- No critical/high security or data-integrity issue remains.

## 10. Staged execution and merge policy

| Stage | Scope | Required evidence | Merge condition |
|---|---|---|---|
| S0 | Plan, source-of-truth audit, canonical ownership and capability inventory | File/owner matrix, duplicate contract report | Docs review + existing CI |
| S1 | 3D math/visibility and render snapshot | Culling unit tests, deterministic fixtures, no render-path allocation | Android CI + relevant tests |
| S2 | GLES3/WebGL2 real GPU vertical slice | Same conformance scene on Android/browser, context-loss recovery | Device/browser evidence + CI |
| S3 | GPU resource/material/PBR/shader system | Shader compile/fallback tests, visual regression, GPU profile | Cross-backend conformance |
| S4 | GLB/KTX2 and image/sprite asset pipeline | Malformed-file fuzz, memory/size/visual comparison | Import/export round trip + CI |
| S5 | Physics/animation/particles | Determinism, collision/animation regression, frame profile | Runtime and device tests |
| S6 | Persistent mixer/spatial audio | Lifecycle, underrun, latency, soak tests | Android device audio evidence |
| S7 | Network + NPC audiovisual integration | Fault simulation, server validation, offline fallback | Security and multiplayer tests |
| S8 | PWA/WASM/native release matrix | Offline, artifact reproducibility, device/browser matrix | All required release gates |

A RUN is one cohesive vertical slice, not the entire roadmap. Work on a feature branch; never force-push or rewrite main. Open a PR, inspect its diff and CI, merge only if all required checks pass, then verify the merge SHA and mainline CI. If external Vercel quotas fail, distinguish deployment infrastructure from source-code CI and do not weaken required source checks to hide it.

## 11. Current RUN78 slice

This first branch adds this plan to the active roadmap and implements only CPU-side frustum/AABB visibility for the existing backend-neutral renderer. It does not implement a concrete GPU backend, PBR, GLB/KTX2 decoding, spatial audio or network multiplayer. Those remain subsequent stages with the gates above.

## 12. Reference standards

- WebGPU: https://www.w3.org/TR/webgpu/
- WebGL2: https://www.khronos.org/registry/webgl/specs/latest/2.0/
- Vulkan: https://www.khronos.org/vulkan/
- Android Vulkan: https://developer.android.com/games/develop/vulkan/overview
- glTF: https://registry.khronos.org/glTF/
- KTX: https://registry.khronos.org/KTX/
- WebAssembly: https://webassembly.org/
- Emscripten: https://github.com/emscripten-core/emscripten
- SPIR-V: https://registry.khronos.org/SPIR-V/
- OpenAL Soft (reference only, not a dependency decision): https://github.com/kcat/openal-soft
- Android performance: https://developer.android.com/topic/performance
- MDN WebGL best practices: https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices

Check current vendor specifications when implementing each backend; pin toolchain/API versions and record verification dates. Do not introduce a dependency merely because it appears in this reference list.


## 13. Audio bytecode input bounds — 6 December 2026

- [x] Bound MIDI parser input to 1 MiB and decoded note events to 4,096.
- [x] Normalize audio sample rates to 8–96 kHz, with a deterministic 22.05 kHz fallback for invalid values.
- [x] Make ADPCM decoding fail closed when the packet container is malformed.
- [x] Add focused regression tests for hostile sizes, invalid sample rates, malformed packets and MIDI note limits.
- [ ] Validate the changes on the exact branch head with Node 22/24 CI and the complete project test suite.
- [ ] Measure audio latency, memory and playback behavior on representative Android hardware; parser unit tests are not device-audio evidence.
