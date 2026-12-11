# MungilLang Domain Standard Library and Platform Contract

**Status:** architecture contract and staged implementation plan. This document does not claim that planned modules are implemented.
**Document boundary:** This is the language/domain-library and platform architecture contract. It owns type-system evolution, optional module policy, capability boundaries and delivery sequencing. It does not own the detailed mathematical discipline catalogue, per-operation implementation status or numeric ABI proposal; those are maintained in [Math ABI v2 Plan](MUNGILLANG_MATH_ABI_V2_PLAN.md) and [Math M0 API Inventory](MUNGILLANG_MATH_M0_API_INVENTORY.md). Detailed implementation semantics remain in the focused v1 module specifications indexed by [the documentation map](README.md).

**Compatibility baseline:** preserve legacy 16-bit bytecode, MBIN2 v2, Typed IR v1 semantics, and existing project import policy. The requested product target is Android 5.0/API 21 and newer, including low-end ARM devices. The application now declares `minSdk 21` in `app/build.gradle.kts`, and the Android CI includes an API 21 emulator install/launch gate for debug and minified-release APKs. This configuration and emulator smoke are necessary but do not by themselves prove full API 21 support on physical ARMv7/ARM64 devices or every optional subsystem.

## 1. Design goals

MungilLang is one typed language with a small deterministic core and capability-gated domain libraries. Domain libraries must not fork the lexer, parser, type checker, IR, verifier, optimizer, evaluator, bytecode VM, or WASM backend.

Required properties:

- Small default runtime; optional domain modules are linked only when imported and referenced.
- Deterministic compilation and execution for a pinned language/stdlib version.
- Explicit numeric width, signedness, units, overflow, rounding, coordinate frame, matrix layout, sample rate, and time-step semantics.
- Bounded source, tokens, AST, modules, imports, symbols, IR, stack/call depth, memory, gas, command batches, IO, decompression, and diagnostics.
- No ambient filesystem, process, pointer, reflection, network, GPU, audio-device, or OS access.
- Capability adapters accept validated data and handles, never raw engine objects.
- Every backend either implements a feature with matching conformance evidence or rejects it with a stable diagnostic. No silent semantic fallback.
- Existing binary formats are immutable compatibility contracts. New formats require independent magic/version, exact lengths, checksums, limits, golden fixtures, and migration policy.

## 2. Layered architecture

1. **Language core:** bounded lexer/parser, immutable AST, module resolver, symbol tables, diagnostics, type checker.
2. **Type and effect system:** scalar, aggregate, vector/matrix, tensor/view, unit/dimension, ownership/lifetime and capability/effect metadata. Additions are versioned; do not reinterpret existing `i32`, `q8`, `bool`, or `void`.
3. **Canonical Typed IR:** typed values, explicit casts, checked arithmetic, control-flow, calls, memory regions, deterministic effects and source provenance.
4. **Verifier:** validate structure, types, control-flow, call graph, bounds, capability use, memory regions, ABI signatures and backend feature support.
5. **Optimizer:** constant folding, common-subexpression elimination, dead-code elimination, strength reduction, loop-invariant motion and register allocation only when semantics-preserving and bounded.
6. **Backends:** MBIN2 v2 compatibility backend; opt-in MGC1; WASM sandbox; portable C99. Native AOT is a separately reviewed future target, not permission for JIT or arbitrary executable memory.
7. **Runtime:** bounded register VM, deterministic scheduler, capability host bridge, portable core and platform adapters.
8. **Domain libraries:** pure algorithms first; hardware/OS integration only through narrow capability interfaces.

## 3. Type-system roadmap

### Scalar and numeric
- `i8/u8/i16/u16/i32/u32/i64/u64`, `f32/f64`, `bool`, `qN.M`, explicit byte/string encodings.
- Checked, wrapping and saturating arithmetic are distinct operations.
- Explicit conversion rules; no implicit lossy float/integer or signed/unsigned conversions.
- Fixed-point profiles for small devices and deterministic simulation.
- Decimal/large-integer support is optional and must not inflate the minimal runtime.

### Aggregates and memory
- Fixed arrays, bounded slices, tuples, records/structs, enums, tagged unions, option/result, bounded strings and byte buffers.
- Explicit ownership/borrowing or equivalent lifetime checking before introducing shared mutable views.
- No unbounded allocation in the real-time profile; caller-owned arenas and fixed-capacity containers are preferred.
- ABI layout is explicit and versioned; never serialize compiler-native object layout directly.

### Engineering types
- Dimensioned quantities (length, mass, time, current, temperature, angle, charge, voltage, resistance, energy, pressure, frequency).
- Coordinate frames and handedness; points, directions, normals, rays, planes, transforms.
- Complex numbers, quaternions, matrices, tensors and bounded sparse structures.
- Signal sample formats, sample rates, channel layouts, timestamps and frame units.
- CAD entities, mesh/topology handles, EDA nets/pins/footprints and simulation result views are opaque validated handles, not direct pointers.

## 4. Domain library map

All modules below are targets; implementation status must be tracked per API and backend.

| Module family | Scope |
|---|---|
| `std.core` | primitives, option/result, bounded containers, strings/bytes, iteration, formatting |
| `std.math` | constants, checked arithmetic, integer/float/fixed math, rounding, interpolation, statistics |
| `std.geometry` | 2D/3D points, vectors, lines, segments, planes, polygons, circles, curves, intersections, spatial queries |
| `std.trig` | radians/degrees, unit circle, sin/cos/tan and inverse functions, stable identities, angle wrapping |
| `std.linalg` | matrices, determinants, inverse/solve, decompositions, quaternions, transforms, numerical conditioning |
| `std.calculus` | bounded numerical differentiation/integration, finite differences, quadrature, root finding, ODE solvers |
| `std.signal` | sampling, windows, FFT, convolution, filters, resampling, spectrum and spectral analysis |
| `std.audio` | PCM, mixing, envelopes, oscillators, synthesis, spatial audio, codec adapters and bounded streaming |
| `std.graphics` | color spaces, raster/vector primitives, compositing, texture/mesh data, shader interfaces |
| `std.physics` | units, kinematics, dynamics, forces, rigid bodies, collision, constraints, fluids and deterministic stepping |
| `std.mechanics` | linkages, gears, joints, motors, torque, stress/strain and kinematic chains |
| `std.cad` | parametric sketches, constraints, B-rep/mesh exchange, transforms, tessellation, STEP/IGES adapters |
| `std.eda` | schematic graph, nets, components, footprints, PCB geometry, design rules and SPICE/netlist adapters |
| `std.ai` | tensor views, quantization, bounded inference interfaces, model metadata, deterministic preprocessing |
| `std.io` | capability-mediated files, streams, serialization, storage transactions and device resources |
| `std.net` | capability-mediated HTTP/socket transports, bounded parsing, timeout and quota policies |
| `std.web` | DOM/browser host adapter, fetch policy, web component bindings and WASM deployment |
| `std.app` | lifecycle, UI state, navigation, accessibility and platform-neutral application services |
| `std.game` | fixed-step simulation, input, ECS handles, animation, scene and asset APIs |
| `std.device` | sensors, camera, location, haptics and hardware capability discovery behind user permission |

## 5. Mathematical and physical semantics

- Angles are radians internally; degree conversion is explicit.
- Coordinate conventions are declared per module. The existing portable 3D core uses right-handed coordinates, +Y up, column-major matrices and column vectors; adapters must convert explicitly.
- Time-dependent simulation uses a caller-supplied fixed timestep. Rendering cadence never changes simulation results.
- Numerical APIs define domain errors, singularity handling, finite-value policy, overflow behavior and tolerances.
- Calculus routines have explicit iteration/evaluation budgets and report convergence status; they do not claim symbolic algebra unless a symbolic engine is separately implemented.
- Physics and mechanics use dimensioned quantities and deterministic solver ordering. Floating-point nondeterminism across devices must be documented; fixed-point or quantized deterministic profiles are required where replay equality is promised.
- FFT and DSP define sample rate, normalization, window, channel order, latency, clipping and precision.

## 6. Binary, assembly and distribution

Keep these concepts separate:

- Legacy 16-bit bytecode: frozen compatibility ISA.
- MBIN2 v2: existing 32-bit register VM container; its assembly syntax is a Mungil VM assembly DSL, not ARM/x86 machine assembly.
- MGC1: compact opt-in encoding of the existing register ISA; require decoder parity on each claimed target before broad distribution.
- WASM: sandboxed portable target with versioned imports and fuel/memory limits.
- C99: portable scalar core and narrow ABI.
- ARMv7/ARM64/x86 native AOT: future optional distribution targets only after reproducible toolchain, signing, verifier, ABI, sanitizer, device matrix and rollback evidence. No JIT or W+X executable memory.

A package manifest should carry language version, stdlib ABI, target features, required capabilities, memory/gas ceilings, entry point, module hashes and optional publisher signature. A checksum detects corruption; it is not authentication. Install/update must validate the complete package before atomically replacing the active version.

## 7. Android API 21+ low-entry compatibility profile

**Product target:** Android 5.0/API 21+, ARMv7 where supported and ARM64.  
**Current implementation status:** `app/build.gradle.kts` declares `minSdk = 21`. `.github/workflows/android-ci.yml` builds debug and minified-release APKs, then the `android-api21-compatibility` job installs and launches both on an API 21 emulator and checks for process/activity survival and fatal/class-linkage errors. The API 36 GLES3 instrumentation job is a separate check; it is not evidence of API 21 GLES3 support. Physical ARMv7/ARM64 profiling and full feature-level acceptance remain outstanding.

### Dependency baseline to audit

The checked-in version catalog currently pins Android build/runtime dependencies including:

| Component | Pinned version | API 21 evidence |
|---|---:|---|
| Android Gradle Plugin | 9.5.3 | Build-tool compatibility; not a runtime guarantee |
| Kotlin | 2.2.21 | Build-tool compatibility; not a runtime guarantee |
| AndroidX Core KTX | 1.16.0 | Exact resolved AAR manifest and transitive graph required |
| Lifecycle | 2.9.0 | Exact resolved AAR manifest and transitive graph required |
| Activity Compose | 1.10.1 | Exact resolved AAR manifest and transitive graph required |
| Compose BOM | 2025.05.00 | Resolve every Compose artifact and inspect each AAR manifest |
| Navigation Compose | 2.9.0 | Exact resolved AAR manifest and transitive graph required |
| AndroidX Test Core / Runner / JUnit | 1.7.0 / 1.7.0 / 1.3.0 | Test-only graph must also run on API 21 instrumentation |

Do not infer the minimum SDK of an old pinned artifact from the AndroidX group-wide default. AndroidX documents a default minimum that can change over time and states that individual libraries may require more; previously released artifacts can retain a lower minimum. Some newer test-library releases have already raised their minimum to API 24. Inspect the exact resolved versions and packaged manifests rather than assuming API compatibility from version numbers alone:
- [AndroidX minimum SDK policy](https://developer.android.com/jetpack/androidx/versions)
- [AndroidX Test release notes](https://developer.android.com/jetpack/androidx/releases/test)

### Required compatibility gates

1. Produce a reproducible Gradle dependency report for every runtime and test configuration. Inspect every direct and transitive AAR/JAR manifest, `minCompileSdk`, Java/Kotlin bytecode level, native ABI, resource qualifier and manifest-merger result. Any dependency requiring API 22+ must be replaced, downgraded to a supported stable release, or isolated behind an optional adapter that is not loaded on API 21.
2. Run Android API-level lint and source audit for every platform API introduced after 21. Guard newer calls with `SDK_INT` checks and a real API 21 fallback; confirm verifier-safe class loading and avoid initializing classes that reference unavailable platform symbols on API 21.
3. Evaluate core-library desugaring only for APIs and plugin versions it explicitly supports. Desugaring does not lower an AAR's declared `minSdk` and does not make unavailable Android framework APIs exist.
4. Keep the API 21 emulator install/launch smoke as a required CI gate for both debug and minified-release APKs. Add API 21 instrumentation for lifecycle, input, permissions, storage, serialization, cancellation and networking when the test dependency graph supports it; retain JVM and GLES3 instrumentation on their declared API levels. The current emulator smoke checks startup/process/activity survival, not every feature path.
5. Verify an API 21 graphics fallback that does not require GLES3. Exercise Canvas/GLES2 rendering, context loss, texture/buffer limits, audio output, TTS, haptics and background/foreground transitions. GLES3 remains an optional capability on newer devices.
6. Verify ARMv7 and ARM64 packaging, ABI splits, 32-bit integer/pointer assumptions, alignment, JNI loading and native library availability. Test API 21 on physical ARMv7 hardware where available; emulator success alone is not device acceptance.
7. Run an API matrix covering 21, 23, 24, 26, 29, 33, 36 and the current supported API. Measure cold start, APK/AAB size, peak PSS, allocations/frame, frame pacing, CPU, thermal behavior, audio underruns and long-session stability on low-end hardware.
8. Keep `minSdk 21` as the configured product floor. Do not claim complete API 21 support until the exact-head emulator gate, dependency/runtime audit, guarded API fallbacks, physical low-entry device checks and rollback-ready release artifacts have been reviewed.

Low-memory profile requirements:

- no mandatory AI model download or GPU compute;
- lazy module loading and tree-shaken standard library;
- fixed-capacity queues and scratch buffers;
- bounded worker count and asset streaming;
- quantized/low-resolution rendering tiers;
- graceful disablement of optional CAD/EDA/AI/advanced DSP features when resource budgets are insufficient;
- no silent fallback that changes correctness.

## 8. Verification matrix

Each module must have:

- unit tests for normal, boundary, degenerate, overflow, NaN/infinity and invalid-input cases;
- property tests and deterministic seeded fuzzing;
- golden vectors shared by TypeScript, Kotlin, C99 and WASM where supported;
- differential tests against a trusted reference implementation for numeric algorithms;
- verifier-negative tests for forged IR, capability escalation and malformed binary;
- gas, memory, stack, queue, output and time-budget tests;
- ABI and serialization compatibility tests;
- benchmark baselines on desktop and low-entry Android;
- documented unsupported targets and explicit diagnostic codes.

Release gates: exact-head CI, Android API 21 debug/release install-and-launch smoke, dependency/runtime audit, guarded optional-API fallbacks, physical-device profiling, Web Node 22/24/26 matrix, portable C99 ASan/UBSan, CodeQL, dependency review, reproducible package verification and production security review.

## 9. Delivery sequence

1. Freeze language and binary contracts; reconcile issue #114 and existing compiler implementation.
2. Complete compiler safety: types, CFG, call/stack budgets, deterministic numeric semantics, fuzzing and differential tests.
3. Add scalar math, geometry, trigonometry and linear algebra as pure, allocation-bounded modules.
4. Add calculus, signal processing, audio and graphics primitives with numerical reference vectors.
5. Add physics, mechanics and simulation interfaces on fixed-step deterministic contracts.
6. Add CAD and EDA data models and import/export adapters; keep geometry kernel and file parsers separately bounded.
7. Add tensor/AI interfaces and offline inference adapters without making model weights part of the minimal runtime.
8. Add IO, web, app, game and device capability adapters.
9. Complete MBIN2/MGC1/WASM/C99 conformance, then separately evaluate native AOT.
10. Complete the Android API 21 dependency/runtime audit, implement and test API 21 fallbacks, and prove physical low-end device acceptance while retaining the configured `minSdk 21` floor.

No stage is complete solely because an API or document exists. Completion requires implementation, tests, backend conformance, resource measurements and reviewed security boundaries.
