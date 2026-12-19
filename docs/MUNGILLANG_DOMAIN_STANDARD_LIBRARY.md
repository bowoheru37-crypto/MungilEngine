# MungilLang Domain Standard Library and Platform Contract

**Status:** architecture contract and staged implementation plan. This document does not claim that planned modules are implemented.
**Document boundary:** This is the language/domain-library and platform architecture contract. It owns type-system evolution, optional module policy, capability boundaries and delivery sequencing. It does not own the detailed mathematical discipline catalogue, per-operation implementation status or numeric ABI proposal; those are maintained in [Math ABI v2 Plan](MUNGILLANG_MATH_ABI_V2_PLAN.md) and [Math M0 API Inventory](MUNGILLANG_MATH_M0_API_INVENTORY.md). Detailed implementation semantics remain in the focused v1 module specifications indexed by [the documentation map](README.md).

**Compatibility baseline:** preserve legacy 16-bit bytecode, MBIN2 v2, Typed IR v1 semantics, and existing project import policy. The requested product target remains Android 5.0/API 21+ for low-entry devices. **Current source configuration (main `ee91792304d617fbb9e362dee24aa8e087230aa2`, 19 December 2026):** `app/build.gradle.kts` declares `minSdk = 21`; `gradle/libs.versions.toml` pins Firebase App Check core/reCAPTCHA/debug to 18.0.0 while Firebase AI Logic remains BoM-managed under Firebase BoM 35.3.0. This is a manifest/dependency declaration, not proof that the resolved application dependency graph or every runtime feature is API-21 compatible. Keep API 21 acceptance OPEN until the exact resolved runtime and test AAR/JAR graph, manifest merger, native ABIs and runtime paths are audited, and API 21 build, install, launch and instrumentation checks pass. In particular, verify the Firebase AI Logic artifact's actual minimum SDK before treating that Android SDK as available on API 21; if it is incompatible, keep AI generation behind the authenticated server/provider route for the API-21 profile rather than raising the app minimum or silently disabling unrelated functionality.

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
**Current source configuration (main, 19 December 2026):** `app/build.gradle.kts` declares `minSdk = 21`, `compileSdk = 36` and `targetSdk = 36`. The app includes Firebase AI Logic and Firebase App Check. The version catalog pins Firebase App Check core/reCAPTCHA/debug to 18.0.0 (the Gradle comment states App Check 19+ raises minSdk above API 21) and uses Firebase BoM 35.3.0 for Firebase AI Logic. **This confirms the configured manifest floor only; it does not establish that the resolved dependency graph or every feature is API-21 compatible.**

The Android workflow for the documentation-only API-21 correction PR completed its path-classification job successfully, but both `android-instrumentation` and `android-api21-compatibility` jobs were skipped by path-scope classification. This is not API-21 build, install, launch or instrumentation evidence. A separate local dependency-resolution attempt was unavailable because the verification environment had no Java runtime. Keep API-21 acceptance **OPEN / NOT YET VERIFIED** until the checks below are completed.

### Current Gradle baseline to audit

| Component | Current checked-in version | API 21 status |
|---|---:|---|
| Android Gradle Plugin | 9.1.1 | Build-time only; no runtime compatibility guarantee |
| Kotlin | 2.2.21 | Build-time only; no runtime compatibility guarantee |
| AndroidX Core KTX | 1.16.0 | Exact resolved AAR/transitive manifests still need inspection |
| Lifecycle | 2.9.0 | Exact resolved AAR/transitive manifests still need inspection |
| Activity Compose | 1.10.1 | Exact resolved AAR/transitive manifests still need inspection |
| Compose BOM | 2025.05.00 | Inspect every resolved Compose artifact and its minimum SDK |
| Navigation Compose | 2.9.0 | Exact resolved AAR/transitive manifests still need inspection |
| Firebase Android BoM | 35.3.0 | BoM does not establish one minimum SDK for every product |
| Firebase AI Logic | BoM-managed | Exact resolved artifact version and AAR minimum SDK must be verified |
| Firebase App Check core / reCAPTCHA / debug | Strictly pinned 18.0.0 | Selected to retain the API-21-compatible App Check line; verify all resolved transitive artifacts |
| AndroidX Test Core / Runner / JUnit | 1.7.0 / 1.7.0 / 1.3.0 | Test dependency graph must be checked independently |

### Required compatibility gates

1. Produce reproducible Gradle dependency reports for every runtime and test configuration. Inspect every direct and transitive AAR/JAR manifest, `minCompileSdk`, bytecode level, native ABI, resource qualifier and manifest-merger result. Record the exact component that raises the minimum, if any.
2. Resolve the exact Firebase AI Logic artifact selected by BoM 35.3.0 and inspect its published AAR manifest and runtime requirements. Do not infer its minimum SDK from the BoM version or from a different Firebase product.
3. Audit all AndroidX/Compose and test dependencies in the same way. A configured `minSdk = 21` is not sufficient if any mandatory AAR requires a higher API.
4. If an API-24-only AI client is present, keep AI generation behind the authenticated Mungil backend/provider router for the API-21 profile, or isolate the optional client so it is absent from the API-21-installable artifact and cannot be class-loaded there. The server route must enforce user identity, project authorization, rate/quota limits, cancellation and secret isolation; never replace a client SDK with an unauthenticated public proxy.
5. Run API-level lint and source audits for framework APIs introduced after 21. Guard newer calls with `SDK_INT` checks and real fallbacks; confirm verifier-safe class loading.
6. Make API-21 install/launch smoke tests for both debug and minified-release APKs required gates. Add feature tests for lifecycle, input, permissions, storage, serialization, cancellation, networking and rendering only after the test dependency graph itself supports API 21.
7. Verify a graphics fallback that does not require GLES3. Exercise Canvas/GLES2, context loss, texture/buffer limits, audio, TTS, haptics and background/foreground transitions.
8. Verify ARMv7 and ARM64 packaging, ABI splits, JNI loading and 32-bit assumptions. Emulator success alone is not physical-device acceptance.
9. Measure cold start, APK/AAB size, peak PSS, allocations/frame, frame pacing, CPU, thermal behavior, audio underruns and long-session stability on representative low-end hardware, including the intended Itel A70 device where available.
10. Until these gates pass, report the build setting accurately as `minSdk = 21` but label API-21 product compatibility **NOT YET VERIFIED**. Keep issue #265 open; do not claim compatibility from a manifest value, a skipped workflow job or documentation alone. If a mandatory dependency cannot support API 21, record the exact blocker and implement a compatible isolation/migration rather than silently raising the minimum or disabling unrelated features.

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
