# RUN65 — Binary-First 3D Engine Foundation Roadmap

**Date:** 4 December 2026  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Base:** `main` at `85877a6f31ace858759b7abcbe352866f915fcc4`  
**Branch:** `research/run65-binary-first-3d-foundation`  
**Status:** Architecture proposal; no runtime 3D feature is claimed as implemented by this document.

## 1. Executive decision

Evolve the existing portable C99 core into a measured, low-level 3D runtime without creating a second engine or replacing the current Android application.

The current portable core is a bounded deterministic 2D foundation: fixed-capacity entity slots, fixed-point X/Y motion, AABB2D helpers, fixed-step scheduling, CRC-protected save/load, and a narrow WebAssembly bridge. It is not yet a 3D renderer, general-purpose ECS, full physics engine, asset runtime, or game bytecode VM.

The next work must preserve this verified boundary and add 3D capabilities in independently testable increments.

### Non-negotiable principles

1. One authoritative simulation core; platform/UI layers are adapters.
2. Binary-first means explicit, versioned, validated data contracts—not hand-writing the entire engine in assembly.
3. Portable C99 remains the small baseline. Optional C++/Rust tools or libraries must sit behind stable interfaces and must not become mandatory for Tier 1.
4. WebAssembly is the portable sandboxed bytecode target. Native builds use the platform compiler and ABI. A custom VM is justified only for untrusted gameplay scripts or deterministic instruction budgeting.
5. Keep WebGL2 as the baseline browser renderer; WebGPU and native Vulkan are capability-gated backends, not minimum requirements.
6. Every optimization requires correctness tests and reproducible measurements.
7. No heap allocation in fixed-step simulation or hot render submission paths.
8. Unsupported GPU formats and features must have explicit fallback paths.

## 2. Verified repository baseline and gaps

Verified on `main` at the base commit:

- `portable-core/include/mungil/mungil.h` exposes a fixed-capacity 128-entity world with X/Y position and velocity, 2D AABB helpers, fixed-step loop and save format v2.
- `portable-core/src/mungil.c` implements the C99 simulation, saturating integer addition, generation-checked handles, fixed-step scheduling, CRC32, bounded RLE decoding and transactional save/load validation.
- `portable-core/src/wasm_bridge.c` and `portable-core/web/mungil-runtime.mjs` provide a narrow WebAssembly facade.
- `portable-core/CMakeLists.txt` provides native tests, sanitizer options, a broad-phase benchmark target and an Emscripten target.
- Native GCC/Clang sanitizer CI and a separate Emscripten build/smoke workflow exist.
- `README.md` explicitly says the portable core is not yet integrated into the Android runtime and a complete browser game export is not yet verified.

Gaps to close before claiming a 3D engine:

- No canonical 3D vector/quaternion/matrix/transform contract in the portable public API.
- No 3D bounds, ray queries, spatial index, camera, scene graph or mesh runtime in the portable core.
- No canonical render snapshot/command ABI or actual renderer backend in the portable core.
- No MUNGIL bytecode instruction format, verifier, interpreter, compiler IR or native code-generation pipeline.
- No general binary asset container with chunk directory, compression metadata, dependency graph and streaming contract.
- No integrated 3D physics, animation, material/shader or media runtime.
- Existing Android and portable C99 runtime ownership must remain separate until an explicit integration plan and tests prove otherwise.

## 3. Target architecture

```text
AUTHORING / EDITOR / GAME GENERATOR
  project model, scene tools, visual scripting, asset import
                    |
                    v
SOURCE + SCHEMA LAYER
  typed gameplay graph, scene schema, asset metadata
                    |
                    v
MUNGIL IR (future, versioned)
  typed operations, resource IDs, deterministic semantics
                    |
           +--------+--------+
           |                 |
           v                 v
MUNGIL BYTECODE         NATIVE BUILD
  verified Wasm module    C99/C++/Rust toolchain
           |                 |
           +--------+--------+
                    |
                    v
PORTABLE RUNTIME CONTRACT
  fixed-step simulation | 3D math | scene snapshot
  resource handles      | bounded memory | input commands
                    |
          +---------+---------+
          |                   |
          v                   v
WEB RENDER BACKEND      NATIVE RENDER BACKEND
  WebGL2 baseline        GLES/Vulkan capability tiers
  WebGPU optional        device capability detection
          |                   |
          +---------+---------+
                    |
                    v
PLATFORM ADAPTERS
  browser/PWA | Android | desktop
```

The renderer consumes immutable or read-only scene snapshots. It must not mutate authoritative gameplay state. Render interpolation is presentation-only and must not feed back into simulation.

## 4. Binary data contract

### 4.1 General encoding rules

- Use fixed-width integer fields; never serialize compiler-dependent C struct layouts directly.
- Canonical byte order: little-endian.
- Explicit format version, header size, total byte length and feature flags.
- Validate all offsets, lengths, alignment, counts and references before allocation or mutation.
- Use checked arithmetic for `offset + length`, `count * stride`, and decompressed-size calculations.
- Unknown mandatory feature flags fail closed; unknown optional chunks may be skipped only when the format explicitly permits it.
- CRC32 is suitable for accidental corruption detection, not authenticity. Use a cryptographic hash for content identity and authenticated signatures/MACs when authenticity is required.
- No raw pointers, vtables, native handles or platform object representations in serialized files.
- Compression metadata must declare codec, compressed length, decoded length and bounded decode requirements.
- Asset IDs should be stable content identifiers, not array positions or filenames.

### 4.2 Proposed MGB container (design only)

```text
MGB HEADER
  magic[4]          = "MGB\0"
  format_version    u16
  header_size       u16
  flags             u32
  directory_offset  u64
  directory_count   u32
  total_size        u64
  header_crc32      u32

CHUNK DIRECTORY (fixed-width records)
  chunk_type        u32
  chunk_version     u16
  codec             u16
  flags             u32
  alignment         u32
  offset            u64
  stored_size       u64
  decoded_size      u64
  content_hash      32 bytes

CHUNKS
  SCENE | ENTITY | TRANSFORM | MESH | MATERIAL | TEXTURE
  SKELETON | ANIMATION | PHYSICS | SHADER | AUDIO | VIDEO
  DEPENDENCY | METADATA
```

This is a proposal, not a finalized wire format. Before implementation, publish a byte-by-byte schema, maximum chunk count, maximum decoded size, alignment rules, duplicate-chunk policy, overlap policy, hash algorithm, compression allowlist and version migration rules.

Do not use native struct packing as the file specification. Add golden byte fixtures and cross-compiler round-trip tests.

### 4.3 Compression policy

- Geometry: first optimize index/vertex order and quantize attributes; evaluate meshoptimizer compression. Use Draco only where its compression benefit justifies decode cost and dependency size.
- Texture: KTX2/Basis Universal as transport; transcode at import/runtime to a GPU-supported format. Capability-detect ETC2/ASTC rather than assuming support.
- Animation: quantized translation/scale, normalized quaternion encoding, keyframe reduction and optional delta coding.
- Audio: Opus for streamed compressed audio where supported; keep short effects in small decoded pools.
- Video: use platform hardware decoders where possible; do not bundle a software codec into the Tier 1 baseline without measured need.
- Never decompress a full world/asset archive synchronously on the render thread.

## 5. 3D math and scene foundation

Add 3D math as a separate, testable module before renderer integration.

### 5.1 Canonical types

- `MungilVec3`: three explicitly defined scalar components.
- `MungilQuat`: normalized quaternion contract and documented multiplication order.
- `MungilMat4`: documented column/row convention, memory order and multiplication convention.
- `MungilTransform3D`: translation, rotation, scale with explicit local/world semantics.
- `MungilAabb3`: min/max bounds with documented touching/overlap semantics.
- `MungilRay3`: origin and normalized direction contract.
- `MungilPlane3` and `MungilFrustum`: extraction convention tied to projection matrix/API depth range.

Do not expose compiler-specific SIMD vector types in the public ABI. Add optional internal SIMD implementations behind scalar-equivalent APIs and test both paths against the same fixtures.

### 5.2 Numeric policy

The current 2D core uses signed fixed-point integers. Do not silently reinterpret that state as 3D floating-point.

Use a deliberate split:
- Deterministic gameplay state: fixed-point or explicitly specified integer/floating semantics.
- Rendering transforms and camera math: IEEE-754 float32 with finite-value checks.
- Conversion boundaries: explicit scale, range, rounding and saturation rules.

Document world units, handedness, up axis, quaternion order, matrix convention, near/far clip mapping and depth range. Reject NaN/Infinity at serialization and public API boundaries.

### 5.3 First 3D operations

Implement and test in this order:

1. Vec3 add/subtract/scale/dot/cross/length/normalize.
2. Quaternion normalize/multiply/rotate-vector/slerp.
3. Mat4 identity/multiply/translation/rotation/scale/perspective/orthographic.
4. Transform local-to-world and parent-child composition.
5. AABB3 validate/union/overlap/contains/transform.
6. Ray-AABB and ray-triangle queries.
7. Plane/frustum extraction and AABB-frustum test.

All functions must define null argument behavior, output-on-error behavior, overflow/degenerate handling and tolerance policy. Degenerate normalization must return a status and deterministic output.

## 6. Scene, spatial and simulation systems

Start with a compact fixed-capacity scene table and generation-checked handles. Do not add a general archetype ECS dependency until measured workloads justify it.

Recommended first spatial structure: a bounded dynamic AABB tree or uniform spatial hash selected by benchmark. Keep a brute-force reference implementation for correctness comparison.

Required systems:
- Local/world transform propagation with dirty flags.
- Parent-cycle detection and bounded hierarchy depth.
- Frustum culling.
- Distance-based LOD selection.
- Raycast queries.
- Broad-phase candidate generation.
- Fixed-step physics interface with bounded catch-up.
- Stable iteration order for deterministic gameplay.
- Explicit capacity and overflow status for every pool.

Do not implement full rigid-body physics in the portable core until 3D math, AABB3 and ray-query tests are stable. Evaluate Jolt/Rapier behind an adapter for advanced physics rather than reimplementing a mature solver prematurely.

## 7. Rendering contract and backend sequence

### 7.1 Backend policy

- WebGL2: required browser baseline.
- WebGPU: optional backend after capability detection and browser/device testing.
- Android OpenGL ES 3.x: compatibility path when device support and app lifecycle permit.
- Vulkan: optional native backend, not a Tier 1 requirement.

Use one renderer-facing scene snapshot and resource-ID contract. Do not leak WebGL, Vulkan or Android handles into gameplay data.

### 7.2 First renderer milestone

1. Platform surface lifecycle and context-loss handling.
2. Clear pass and swap/present.
3. Camera and projection.
4. Vertex/index buffer upload.
5. One indexed lit mesh.
6. Depth test and back-face culling.
7. Texture sampling and basic material.
8. Frustum culling.
9. Static batching/instancing.
10. CPU/GPU timing and resolution scaling.

Defer deferred rendering, ray tracing, virtual texturing, mesh shaders, GPU-driven indirect pipelines and advanced global illumination until the baseline renderer is correct and profiling shows a need.

### 7.3 Render budgets

Treat 30 FPS as a target, not a guarantee. The frame budget is 33.33 ms. Track CPU and GPU separately, including p50/p95/p99, upload stalls, shader compilation, texture decode, memory and thermal behavior.

The previous project targets (such as <=35 draw calls, <=300 MB process budget and <=20 ms CPU / <=14 ms GPU) are provisional budgets to validate against real scenes and physical devices. They are not verified performance claims.

## 8. Bytecode, assembly and compilation strategy

### 8.1 Do not conflate formats

- MGB is a data/asset container.
- MUNGIL bytecode is a possible instruction format for game logic.
- WebAssembly is a standardized portable virtual instruction format.
- ARM64/AArch32 assembly is native machine instruction code.
- SPIR-V is a shader intermediate representation, not general gameplay bytecode.

Keep these formats separate with explicit conversion tools and version policies.

### 8.2 Recommended first implementation

Use WebAssembly as the first portable sandboxed execution target and the existing C99 API as the initial host ABI. Do not create a custom bytecode VM in the first 3D milestone.

If a custom gameplay VM becomes necessary, specify:
- Typed register/stack model and operand widths.
- Opcode/version table.
- Function and control-flow boundaries.
- Static verifier and stack/register bounds.
- Fuel/instruction budget per tick.
- Memory/table bounds and capability allowlist.
- No arbitrary host pointer access.
- Deterministic numeric and RNG semantics.
- Debug source maps and structured trap codes.
- Fuzzing of verifier, decoder and interpreter.

### 8.3 Compiler roadmap

1. Define a typed source schema and canonical IR.
2. Validate types, references and control flow.
3. Add constant folding and dead-code elimination.
4. Lower to WebAssembly using a supported compiler toolchain.
5. Keep native builds on Clang/GCC with LTO and PGO only when benchmark data supports them.
6. Add SIMD only for measured hotspots and preserve scalar fallback.
7. Compare cold start, code size, runtime, memory and energy—not just microbenchmark throughput.

Assembly intrinsics should be isolated, feature-detected and covered by scalar-equivalence tests. Avoid hand-written assembly in general engine logic until profiling demonstrates a meaningful gain.

## 9. Performance, safety and validation gates

### 9.1 Mandatory correctness gates

- Unit tests for scalar 3D math and boundary values.
- Property tests for quaternion normalization, transform inverse/composition and AABB invariants.
- Differential tests: optimized SIMD result versus scalar reference.
- Fuzz tests for MGB, bytecode verifier and all binary parsers.
- Cross-compiler byte-for-byte golden serialization tests.
- ASan/UBSan native test jobs.
- WebAssembly build and runtime smoke tests.
- Browser renderer E2E tests before claiming browser 3D support.
- Android lifecycle/context-loss tests before claiming Android renderer support.
- Long-session physical-device thermal and memory tests before release claims.

### 9.2 Performance gates

Benchmark at 32, 128, 512 and 2,048 entities; multiple mesh counts and triangle counts; varying visible/culled ratios; and compressed/uncompressed assets.

Record:
- CPU simulation and transform propagation.
- Culling and render submission.
- GPU frame and pass timings.
- Memory by native heap/WASM heap/JS heap/decoded GPU resources.
- Startup and first-frame latency.
- Asset decode and upload stalls.
- p50/p95/p99 frame times.
- Battery/thermal behavior on physical Android hardware.

No optimization is accepted solely on theoretical complexity or desktop-only results.

## 10. Phased delivery and acceptance criteria

### Phase A — 3D math contracts
- Add a standalone `portable-core/src/math3d.c` and public header.
- Scalar reference implementation only.
- Unit/property tests for Vec3, Quat, Mat4, Transform3D and AABB3.
- No change to existing 2D behavior or save format.
- GCC, Clang, ASan and UBSan pass.

### Phase B — 3D scene snapshot
- Add bounded 3D transform/entity records behind new APIs.
- Preserve current 2D public API and ABI.
- Validate parent references and reject cycles.
- No allocations in transform update.
- Deterministic test fixtures.

### Phase C — spatial queries
- AABB3, ray-AABB, ray-triangle and frustum culling.
- Brute-force reference path plus one measured broad-phase structure.
- Differential correctness tests and benchmark report.

### Phase D — first 3D renderer
- Implement one WebGL2 backend consuming immutable scene snapshots.
- Render a textured, depth-tested indexed mesh with camera controls.
- Handle context loss and resize.
- Add browser E2E and physical low-end Android browser profiling.

### Phase E — asset pipeline
- Finalize MGB schema only after threat-model and golden-fixture review.
- GLB import/export boundary.
- Mesh/texture compression adapters with bounded decoding.
- Content-addressed asset cache and dependency validation.

### Phase F — scripting and bytecode
- Prefer Wasm module execution with a restricted host ABI.
- Add custom VM only after a concrete need is documented.
- Verifier, fuel limits, fuzzing and source maps required before enabling untrusted scripts.

### Phase G — physics, animation and media
- Adapter-based physics.
- Skeleton/animation compression and LOD.
- Audio/video streaming with bounded queues and platform decoders.
- Each subsystem has isolated tests, resource budgets and graceful fallback.

## 11. Research references

Primary specifications and project documentation to use as implementation sources:

### Graphics and rendering
- Khronos Vulkan: https://www.vulkan.org/
- Vulkan specification: https://registry.khronos.org/vulkan/
- WebGPU specification: https://www.w3.org/TR/webgpu/
- WebGL 2 specification: https://registry.khronos.org/webgl/specs/latest/2.0/
- OpenGL ES: https://registry.khronos.org/OpenGL/
- Arm Graphics and Mali tools: https://developer.arm.com/Graphics
- AMD GPUOpen: https://gpuopen.com/

### Binary formats and assets
- Khronos glTF: https://registry.khronos.org/glTF/
- KTX / KTX2: https://www.khronos.org/ktx/
- Basis Universal: https://github.com/BinomialLLC/basis_universal
- meshoptimizer: https://github.com/zeux/meshoptimizer
- Draco: https://google.github.io/draco/

### Compiler and bytecode
- WebAssembly core specification: https://www.w3.org/TR/wasm-core/
- WebAssembly specifications: https://webassembly.org/specs/
- LLVM documentation: https://llvm.org/docs/
- Emscripten settings: https://emscripten.org/docs/tools_reference/settings_reference.html
- Cranelift: https://cranelift.dev/
- Wasmtime: https://docs.wasmtime.dev/

### Physics, animation and media
- Jolt Physics: https://github.com/jrouwe/JoltPhysics
- Rapier: https://rapier.rs/
- Ozz Animation: https://github.com/guillaumeblanc/ozz-animation
- miniaudio: https://miniaud.io/
- Opus: https://opus-codec.org/
- FFmpeg: https://ffmpeg.org/documentation.html

### Profiling and correctness
- Perfetto: https://perfetto.dev/
- Arm Performance Studio: https://developer.arm.com/Tools%20and%20Software/Arm%20Performance%20Studio
- Google Benchmark: https://github.com/google/benchmark
- LLVM sanitizers: https://clang.llvm.org/docs/AddressSanitizer.html

## 12. Explicit non-goals for this phase

- Replacing the Android application or the separate RUN32 Studio/PWA workspace.
- Importing all of Godot, Unreal, O3DE or another engine wholesale.
- Rewriting all runtime code in assembly.
- Shipping a custom shader compiler, GPU driver, video codec or physics solver.
- Enabling WebGPU/Vulkan/ray tracing as mandatory hardware features.
- Claiming 3D engine completion from a design document or successful WASM compilation alone.
- Deleting historical/archive content without provenance, license and dependency review.

## 13. Immediate next engineering task

Implement Phase A only on a dedicated branch:
1. Add scalar C99 3D math types and functions without changing existing APIs.
2. Add tests for normal, degenerate, boundary, NaN/Infinity and overflow cases.
3. Add the new source file to CMake and existing native CI.
4. Run GCC, Clang, ASan and UBSan.
5. Review API naming, coordinate conventions and binary ABI before Phase B.

Do not merge to `main` until CI and review gates pass.
