# Procedural Generator × Mungil Toolchain Integration Contract

**Status:** normative implementation contract for PR #324. The code currently provides a bounded 3D control-ring vertical slice; this document separates proven behavior from planned expansion.

## Single source of semantics

Every portable procedural rule is authored as Mungil source (.mg) and passes the canonical frontend, type/capability checks, Typed IR v1 verifier and optimizer. The generator must not introduce a second procedural DSL, AST, bytecode ISA, VM, optimizer or host ABI.

The execution and compilation flow is:

    Mungil .mg source
      -> canonical AST / Typed IR v1
      -> verifier + deterministic optimizer
      -> MBIN2 v2 assembly/register VM
      -> canonical assembly disassembly + reassembly check
      -> WASM WAT / Host ABI v1 -> WASM validation and execution
      -> C99 lowering is generated from the same verified Typed IR. The current C99 backend enforces a maximum 128-slot i32 register frame per function; the procedural kernel therefore defaults to a 3-point control ring, which is covered by the native parity fixture. Larger 4–16 point kernels remain accepted by the high-level input contract but may be rejected by C99 lowering when their optimized IR exceeds that frame. This is an explicit target limitation, not a reason to weaken the frame bound; expanding it requires bounded stack/memory analysis and cross-target conformance evidence.

C99 portable lowering
      -> bounded host adapter -> geometry/material/scene renderer

MBIN2 v2, WASM Host ABI v1, Mungil semantics v1 and legacy 16-bit bytecode are compatibility contracts. No opcode or ABI changes are permitted as an incidental generator feature. Any required ISA/ABI evolution needs a separate versioned proposal, verifier/runtime/backend updates, compatibility fixtures and migration policy.

## Required ownership

| Layer | Canonical owner | Responsibility |
|---|---|---|
| Language | src/engine/mungilLang.ts | Lexer, parser, types, capabilities, diagnostics, Typed IR |
| Assembly and binary | src/engine/bytecode.ts | Register ISA, assembler/disassembler, verifier, MBIN2 encode/decode |
| Portable targets | mungilWatBackend.ts, mungilC99Backend.ts | WAT/WASM ABI v1 and C99 lowering from verified IR |
| Procedural bridge | src/engine/proceduralKernel.ts | Bounded Mungil source generation, IR/VM oracle parity, target artifacts |
| Visual construction | constructiveDrawing.ts, humanoidGenerator.ts, proceduralSurfaceMaterials.ts | Geometry, rigging, materials and asset construction |
| Platform | Kotlin/C99/TypeScript adapters | Device, filesystem, GPU, rendering, UI and lifecycle only |

TypeScript generator code remains orchestration and rendering integration. Portable construction rules must progressively move into versioned Mungil modules; host adapters must not become competing semantic owners.

## Lockstep delivery gates

A procedural feature is not complete until all applicable gates pass:

1. Source: deterministic .mg module, pinned language/stdlib/semantic versions, seed and capability manifest.
2. IR: canonical Typed IR v1 verifies; resource and capability limits are enforced before allocation.
3. Assembly: compiler-produced register assembly disassembles and reassembles to identical instruction words.
4. MBIN2: encoded binary decodes, checksum and verifier pass, and MBIN2 VM output matches the Typed IR reference evaluator.
5. WASM: same verified IR lowers to WAT, validates to WASM, executes under Host ABI v1 and matches the reference output.
6. C99: same verified IR lowers to bounded C99. Native execution parity is required before C99 is advertised as an executable backend for that operation.
7. Visual integration: validated kernel outputs are converted through existing geometry/material owners; no parallel geometry, rig or renderer.
8. Platform: API 21-compatible fallback and low-end quality budget remain valid; optional high-quality tiers cannot raise baseline memory or startup cost.
9. Reproducibility/security: fixed source, version, seed, inputs and capabilities produce stable outputs; malformed input, denied capabilities, gas exhaustion and output overflow fail closed.

## Current verified scope and explicit gaps

The current vertical slice generates bounded 3D control-ring points using spawn3d and emit. It compiles through Mungil, checks Typed IR oracle against the MBIN2 register VM, encodes MBIN2 v2, lowers the same IR to WAT, and its integration test assembles/validates/executes WASM and compares points. The kernel also now exports canonical assembly text with a reassembly equality check and C99 source lowered from the same verified IR.

This does not mean that the humanoid generator, face/hair/garment construction, full mesh topology, semantic PBR, sculpting or all geometry operations are already Mungil-native. A dedicated integration test now compiles the kernel's generated C99 source with strict warnings, executes it and compares all emitted control points with the MBIN2 artifact; this new exact-head test still requires CI execution before parity can be claimed as passed. Kotlin/Android execution of this specific procedural kernel remains a separate gate.

## Coordinated milestone sequence

| Milestone | Mungil language / compiler | Assembly / MBIN2 | WASM / C99 / runtime | Procedural generator |
|---|---|---|---|---|
| P0 Control primitives | Existing scalar, q8, capability and IR contracts | Existing register ISA, verifier, MBIN2 v2 | WAT ABI v1; C99 lowering | Control-ring kernel |
| P1 Geometry core | Versioned vector, transform, curve and unit modules | Add no opcode unless proven necessary | Per-operation backend parity | Curves, primitives, transforms |
| P2 Mesh/topology | Bounded mesh handles, indices, normals, UV and topology validation | Stable bounded mesh command encoding; version only if required | WASM/C99/Android parity | Mesh construction and validation |
| P3 Character construction | Landmark, proportion, rig and pose modules | Bounded arrays/records only after type/IR design | Capability-limited asset handles | Face, anatomy, hands, hair, clothing |
| P4 Materials/render inputs | Color spaces, PBR parameters, procedural texture rules | Compact deterministic material descriptors | GPU work stays behind host adapters | Semantic masks, PBR and lighting |
| P5 Production hardening | Diagnostics, modules, package and SDK integration | Fuzz, malformed binary and compatibility tests | ARMv7/API 21, WASM and native conformance | Golden renders, LOD, profiling |

Each milestone advances compiler/IR, assembly/binary, portable runtime and generator together. A downstream milestone cannot claim completion while its matching upstream backend or conformance gate is missing.

## Required CI evidence

- Mungil frontend, verifier, optimizer and source fuzz tests.
- Assembly compile/disassemble/recompile identity and MBIN2 corruption tests.
- Typed IR ↔ MBIN2 VM differential fixtures.
- Typed IR ↔ WASM execution fixtures using Host ABI v1.
- C99 generated-source compile and native parity fixtures where supported.
- Kotlin MBIN2 conformance fixtures and Android API 21 install/launch checks.
- Deterministic procedural geometry, golden image/render, resource budget and asset lifecycle tests.
- ARMv7/ARM64 profiling for code size, allocations, peak memory, startup, throughput and energy.

Unsupported target operations must fail with stable diagnostics. Code generation alone is not runtime support.
