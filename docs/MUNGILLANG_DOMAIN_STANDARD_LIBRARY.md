# MungilLang Domain Standard Library and Platform Contract

**Status:** architecture contract and staged implementation plan. This document does not claim that planned modules are implemented.
**Compatibility baseline:** preserve legacy 16-bit bytecode, MBIN2 v2, Typed IR v1 semantics, and existing project import policy. Android minimum supported version remains the repository's current `minSdk 24` (Android 7.0). API 21 and API 23 are out of scope; do not lower `minSdk` as part of this roadmap. Validate Android API 24 and newer, including guarded use of APIs introduced after 24.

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

## 7. Android low-entry profile

Supported baseline is Android 7.0/API 24+, ARMv7 where available and ARM64, with graceful capability detection. `minSdk 24` is a fixed product constraint for this roadmap; Android 5/API 21 and API 23 are not target platforms.

Required work while preserving `minSdk 24`:

1. Inventory every direct/transitive AndroidX, Compose, Kotlin, AGP, NDK and native dependency against API 24.
2. Identify API 24+ calls and isolate newer APIs behind SDK guards and tested fallbacks.
3. Confirm TLS/provider, WebView, GLES2/GLES3, audio, storage and background execution behavior on API 24.
4. Keep GLES3 optional; provide a tested GLES2/Canvas fallback where the device lacks GLES3.
5. Test ARMv7 and ARM64 packaging, ABI splits, 32-bit integer/pointer assumptions and native alignment.
6. Run API 24, 26, 29, 33 and current API emulator/device coverage.
7. Measure cold start, APK/AAB size, peak PSS, allocations/frame, frame pacing, thermal behavior, audio underruns and long-session stability on physical low-end hardware.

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

Release gates: exact-head CI, Android API 21+ compatibility evidence, Web Node 22/24/26 matrix, portable C99 ASan/UBSan, CodeQL, dependency review, reproducible package verification, physical-device profiling and production security review.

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
10. Complete Android API 21 compatibility and physical low-end device acceptance.

No stage is complete solely because an API or document exists. Completion requires implementation, tests, backend conformance, resource measurements and reviewed security boundaries.
