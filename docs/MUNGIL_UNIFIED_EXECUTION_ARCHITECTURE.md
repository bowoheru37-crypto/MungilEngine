# Unified Mungil Execution Architecture

Status: normative architecture contract introduced on the procedural-art integration branch. This document defines the target architecture and migration rules; it does not claim that every subsystem has already been migrated or that every Mungil backend feature is complete.

## 1. Decision

Mungil Language (`.mg`) is the single official language for describing executable engine behavior and procedural construction. All new procedural algorithms, construction grammars, scene-generation rules, geometry operations, material rules, animation procedures and other portable domain logic MUST be authored as Mungil programs or versioned Mungil standard-library modules.

All Mungil programs share one compiler frontend, one semantic version, one canonical Typed IR, one verifier and one optimization pipeline. The canonical Typed IR is lowered to:

- **MBIN2 v2** for compact, deterministic, bounded, low-memory execution.
- **WASM** through the existing WAT backend and versioned Mungil Host ABI for portable sandboxed execution.
- **C99** only as a native/embedded portability backend where needed; it must preserve the same supported Typed IR semantics.
- **TypeScript and Kotlin** are host adapters, tooling, orchestration and platform integration—not competing language implementations or independent semantic authorities.

MBIN2 and WASM are execution targets, not source languages and not separate owners of procedural semantics.

## 2. Canonical pipeline

```text
.mg source + versioned stdlib modules
              |
              v
 Lexer -> Parser -> immutable AST
              |
              v
 Type checking + capability checking
              |
              v
 Canonical Typed IR (versioned semantic contract)
              |
       verify + optimize
              |
       +------+------+
       |      |      |
       v      v      v
     MBIN2   WASM    C99
       |      |      |
       +------+------+
              |
     shared versioned Host ABI
              |
       engine host adapters
              |
  procedural construction / runtime systems
```

No subsystem may introduce a parallel parser, AST, IR, bytecode instruction set, VM, optimizer, host ABI or unversioned standard library to implement Mungil functionality.

## 3. System-wide authoring and execution policy

| System/domain | Canonical Mungil responsibility | Host/platform responsibility |
|---|---|---|
| Procedural visual generator | Construction grammar, seeded variation, shape/pose/material parameters, bounded generation procedures | Three.js/WebGL rendering, GPU resource lifecycle, UI |
| Geometry and CAD | Units, vector/curve/surface/mesh operations, constraints, topology validation | Native/GPU acceleration adapters and file dialogs |
| Physics and simulation | Deterministic simulation rules, constraints, collision policy, fixed-step logic | Clock, thread scheduling and hardware integration |
| Scene graph and world | Transform rules, hierarchy operations, spatial queries and world-scale logic | Renderer scene objects and platform lifecycle |
| Animation and rigging | Pose evaluation, joint constraints, interpolation and procedural motion | GPU skinning and animation device integration |
| Materials and rendering logic | Material parameter models, procedural textures and deterministic shading inputs | Shader compilation, GPU APIs, render passes and display output |
| Audio and DSP | DSP graphs, envelopes, oscillators, filters and deterministic procedural sound logic | Audio device I/O, codecs and OS audio callbacks |
| AI/gameplay logic | Bounded behavior trees, state machines, rules and decision procedures | Model/provider network calls and accelerator integration |
| Assets and import/export | Asset manifests, validation rules, transformations and deterministic metadata | Filesystem, compression codecs and platform storage |
| Networking and protocols | Portable message schemas, validation and deterministic protocol logic | Sockets, TLS, HTTP and OS networking |
| IDE, SDK and developer tools | Language grammar, compiler diagnostics, project manifests and executable examples | Editor UI, language services, build orchestration |
| Android / desktop / web | Shared source modules and capability declarations | Thin Kotlin, C99, TypeScript and browser/native host adapters |

The table is a migration target, not evidence that every row currently executes as Mungil. Existing mature systems remain in place while their portable domain logic is moved behind explicit Mungil contracts. Do not rewrite a platform API or renderer merely to force it into the language.

## 4. Required module boundaries

1. **Language core:** lexer, parser, immutable AST, type checker, semantic version and diagnostics.
2. **Typed IR:** canonical typed operations, control flow, memory model, capability model and deterministic evaluation rules.
3. **Verifier and optimizer:** fail-closed validation, resource bounds, deterministic optimization and stable diagnostics.
4. **Execution backends:** MBIN2, WASM/WAT and C99 lowerings. Each backend consumes the same verified IR; no backend reparses source or changes semantics.
5. **Standard library:** versioned modules grouped into core, math, geometry, procedural, physics, graphics, audio, animation, CAD/EDA, AI and platform adapters. Core modules must have no platform dependency.
6. **Host ABI:** versioned imports/exports, explicit capabilities, ownership/lifetime, error/trap mapping, memory and fuel budgets.
7. **Host adapters:** TypeScript, Kotlin, C99 and browser/native bindings. Adapters marshal values and call the canonical runtime; they do not reimplement domain algorithms.
8. **Authoring integration:** generators and tools emit or select Mungil source/modules and retain source, module version, seed, capability manifest and compiled artifact metadata for reproducibility.

## 5. Backend and compatibility invariants

- Preserve MBIN2 v2 wire layout, opcode meanings, checksum, verifier rules and legacy 16-bit compatibility behavior. Any incompatible change requires a new explicitly versioned format.
- Preserve Mungil semantics v1 and Mungil Host ABI v1. Semantic changes require a new semantics version and matching compiler, Typed IR, MBIN2, WASM and reference-evaluator fixtures.
- Do not add an MBIN2 opcode when an existing verified lowering or a bounded standard-library routine is sufficient. Any necessary opcode requires an ISA proposal, decoder/verifier/runtime changes, compatibility analysis and cross-backend tests.
- WASM modules must retain import allow-lists, memory limits, start-section rejection, fuel/step accounting and ABI preflight.
- Capability access is explicit and least-privilege. No ambient filesystem, network, process, GPU or native pointer access is granted to ordinary Mungil programs.
- Deterministic randomness is explicit and seed-locked. Identical source, semantic version, inputs, seed and capability set must produce reproducible results within the declared numeric contract.
- Resource limits are checked before allocation and execution: source/tokens/AST, stack, heap, recursion, loops/fuel, memory, output geometry, texture sizes and host calls.
- Android 5.0 / API 21 remains the minimum supported Android baseline. Platform adapters and backend runtime selection must preserve API 21 compatibility and low-end device budgets.
- MPAK7, MNG1, GLB/glTF and other asset/save/interchange formats remain data formats, not programming languages or substitutes for Typed IR.

## 6. Cross-backend conformance requirements

Every shared operation must be tested against the Typed IR reference evaluator and every backend that claims support.

- Maintain shared golden fixtures for valid inputs, boundary values, invalid inputs, traps, overflow, rounding and deterministic replay.
- Compare MBIN2 and WASM results to the reference evaluator; include C99 and Kotlin where the operation is implemented there.
- Compare serialized output and checksums where byte stability is promised; otherwise define numeric tolerances explicitly.
- Test capability denial, malformed binaries, resource exhaustion, invalid memory access and cancellation/failure behavior.
- Fuzz lexer/parser, AST and Typed IR verification, MBIN2 decoding, WASM preflight, importers and host-boundary marshalling.
- Benchmark code size, startup, throughput, allocations, peak memory, stack, energy and thermal behavior on ARMv7/ARM64 and API 21-class devices.
- A feature is not marked cross-backend supported until its implementation and conformance job exist for that target. Unsupported operations fail with stable diagnostics; they must not silently fall back to a different algorithm.

## 7. Migration plan

### M0 — Freeze and inventory
- Inventory all engine subsystems, executable DSLs, duplicated algorithms, host-side math/geometry functions, runtime owners, ABIs and tests.
- Tag each operation as `MUNGIL_NATIVE`, `HOST_ADAPTER`, `LEGACY_COMPAT`, `PARTIAL`, `MISSING` or `BLOCKED`.
- Record source/ABI compatibility and low-end Android size/performance baselines.
- Do not delete mature host implementations until a Mungil implementation has parity evidence and all call sites have migrated.

### M1 — Procedural construction as the reference vertical slice
- Extend the existing `proceduralKernel.ts` bridge; keep the current Mungil frontend, Typed IR, verifier/optimizer, MBIN2 VM and WAT backend as the only execution path.
- Evolve the current control-point kernel toward versioned geometry, transform, topology and material primitives in the Mungil standard library.
- Keep generation deterministic and bounded. Retain TypeScript only for host integration, rendering orchestration and UI.
- Add fixtures proving IR/MBIN2/WASM parity before expanding operation coverage.

### M2 — Shared math and geometry
- Promote reusable scalar, vector, matrix, quaternion, curve and geometry operations into versioned Mungil modules and Typed IR intrinsics where justified.
- Keep one canonical implementation and use generated bindings/adapters rather than copying formulas into each platform.
- Preserve the TypeScript reference evaluator during migration as an oracle, not a second production semantic owner.

### M3 — Runtime domains
- Migrate deterministic physics, animation, scene/world, audio DSP and gameplay procedures incrementally.
- Keep device I/O, GPU command submission, network transport and OS lifecycle in capability-limited host adapters.
- Require per-domain golden fixtures, resource budgets and rollback-safe compatibility wrappers.

### M4 — Toolchain and platform convergence
- Make the IDE, SDK, project templates, build system and diagnostics understand the same Mungil module graph and semantic version.
- Compile once to verified Typed IR, then select MBIN2 or WASM according to platform capability and performance policy.
- Verify Kotlin/Android API 21, browser WASM and native C99 using the same fixtures and ABI contracts.

### M5 — Retire duplication safely
- Remove legacy or duplicate executable paths only after repository-wide usage search, compatibility coverage, migration notes and release gates pass.
- Keep explicit legacy decoders/adapters where stored projects or assets require them; never reinterpret old binary data.
- Track remaining host-only algorithms as documented exceptions with an owner and migration criterion.

## 8. Definition of done

The architecture is considered adopted only when:
- All new portable procedural logic is authored in Mungil and passes the canonical compiler/verifier.
- The procedural generator consumes verified Mungil artifacts rather than maintaining a parallel algorithm language/runtime.
- MBIN2 and WASM execute the same supported Typed IR semantics under equivalent capability and resource budgets.
- Shared standard-library modules and ABI contracts are used by all migrated subsystems.
- A repository-wide inventory distinguishes migrated code from host adapters, legacy compatibility and remaining gaps.
- CI runs cross-backend golden fixtures, verifier/fuzz/security checks and target-specific API 21 / browser / native tests.
- Documentation and feature claims state exact support per backend; no unverified parity or photorealism claims are made.

## 9. Current known baseline and limitations

The repository already contains a bounded Mungil frontend, scalar Typed IR, verifier/optimizer, MBIN2 v2 register VM, WAT/WASM backend, C99 scalar backend and Kotlin MBIN2 runtime. The procedural-art branch adds a kernel that compiles generated `.mg` source, checks IR/MBIN2 parity for emitted 3D control points, encodes MBIN2 v2 and lowers the verified IR to WAT.

This is a vertical-slice integration, not full project-wide migration. Current Mungil types and intrinsics are limited; the procedural kernel emits control points rather than complete meshes. Aggregate/vector/matrix language support, broad standard-library coverage, complete WASM/C99/Kotlin parity, Android device execution and production WASM deployment remain separate acceptance gates. Existing TypeScript geometry, physics, rendering and other systems must not be described as Mungil-native until each is migrated and tested.

## 10. Non-goals

- Replacing TypeScript, Kotlin or C99 for their platform-specific integration responsibilities.
- Rewriting the renderer, OS interfaces, network stack or device drivers as Mungil code.
- Creating separate MBIN2 and WASM source languages or maintaining parallel semantic implementations.
- Breaking existing bytecode, asset, save or Host ABI contracts without explicit versioning.
- Claiming that a target is supported merely because code generation produces an artifact; runtime execution and parity evidence are required.


## 11. Related canonical plans

- [MungilLang Domain Standard Library and Platform Contract](MUNGILLANG_DOMAIN_STANDARD_LIBRARY.md) defines the staged type-system, domain-module, resource-budget, Android API 21 and cross-backend verification roadmap. Its module families are optional and must not inflate the minimal runtime.
- [Historical Technology Lessons & Adoption Roadmap](HISTORICAL_TECHNOLOGY_ADOPTION_ROADMAP.md) records the bounded architectural lessons from Oberon, Forth, Smalltalk, Plan 9, BeOS, AmigaOS and Lisp Machines. Adopt concepts through existing Mungil contracts; do not import competing runtimes or unreviewed source code.
- [Mungil World Engine Implementation Roadmap](MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md) defines the broader subsystem dependency order and mobile resource tiers. The world-coordinate foundation has been integrated through PR #323; other layers retain their own acceptance gates.

These plans are subordinate to actual source, versioned contracts, exact-head CI, security review and measured target evidence. Where historical roadmap wording conflicts with the current configured Android API 21 baseline or current code, current source and verified tests take precedence.
