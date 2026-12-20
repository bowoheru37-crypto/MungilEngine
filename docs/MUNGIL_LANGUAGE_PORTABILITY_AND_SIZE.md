# Mungil Language: Compactness, Portability and Runtime Architecture

**Status:** design contract / implementation roadmap (2026-12-09)  
**Scope:** extend the existing Mungil compiler and execution targets. This document does not claim that proposed features are implemented.

## 1. Product definition

Mungil is a small, statically typed, deterministic systems-and-application language with an engine-oriented standard library. Its differentiator is not a claim that it is universally faster or better than every language. It is a measurable combination of:

- a concise, readable source language;
- predictable semantics and bounded resource use;
- tiny programs when unused capabilities are removed;
- a single semantic core with multiple portable output targets;
- explicit access to host hardware and operating-system services;
- incremental adoption, stable compatibility and reproducible builds.

The compiler must optimize for the smallest correct artifact, not the smallest artifact at any cost. Safety checks, diagnostics and determinism must not be silently removed to win a size benchmark.

## 2. Non-negotiable compatibility boundaries

Keep these existing components authoritative:

1. `.mg` lexer, parser, semantic checker and immutable AST in `src/engine/mungilLang.ts`.
2. Canonical Typed IR, verifier, optimizer and reference evaluator.
3. MBIN2 v2 assembler, verifier and bounded register VM in `src/engine/bytecode.ts`.
4. Existing legacy 16-bit bytecode as a separate compatibility format.
5. Existing WAT/WASM backend and versioned Mungil Host ABI.
6. Portable C99 backend for its currently verified scalar subset.

Never reinterpret one format as another. Do not add a second parser, IR, assembler, VM or competing standard library. A new binary/package version requires explicit version negotiation, golden fixtures, migration rules and readers on every claimed target.

## 3. Architecture: one language, many targets

```text
.mg source + bounded caller-supplied modules
                 |
        lexer / parser / AST
                 |
     name + type + capability checks
                 |
          canonical Typed IR
                 |
      verify -> optimize -> verify
                 |
      target-neutral program contract
          /          |          \
       MBIN2       WASM        C99
      bounded     sandboxed   portable source
        VM       host ABI     caller-owned ctx
          \          |          /
        platform-specific host adapters
                 |
      OS / kernel / hardware capabilities
```

The Typed IR is the semantic authority. Each backend must either implement a declared IR subset exactly or reject it with a stable diagnostic. No backend may silently approximate arithmetic, evaluation order, traps, memory behavior or capability semantics.

### Portability layers

- **Language layer:** target-independent syntax, types, integer/fixed-point semantics, deterministic evaluation and module identity.
- **Execution layer:** MBIN2 for the existing bounded VM; WASM for sandboxed runtimes; C99 source for portable native toolchains. These are distinct targets with explicit supported subsets.
- **Host ABI layer:** versioned capability calls for clock, entropy, filesystem, networking, threads, graphics, audio, input, storage and device services. Capabilities are optional and denied unless granted.
- **Platform adapter layer:** browser/WebAssembly, Android/JVM/NDK, Linux, Windows, macOS, embedded and future OS/kernel adapters. Hardware-specific acceleration is optional and must have a scalar reference implementation.

“Cross-platform” means a tested adapter and conformance evidence exist for that target. It does not mean every target has identical hardware features or that one binary runs natively on every CPU.

## 4. Compactness contract

### 4.1 Source size

Provide readable syntax as the default. Compact aliases or punctuation-heavy syntax must never be required for small binaries. Source formatting, comments and whitespace must not affect generated executable bytes when compiler version, options and source semantics are identical.

### 4.2 Executable size

Use a layered size model:

- **Code:** remove unreachable functions, dead blocks, unused constants and unused intrinsic implementations after whole-program reachability is known.
- **Data:** deduplicate immutable constants and strings; use explicit alignment and narrow encodings only where decoding cost and semantics are acceptable.
- **Runtime:** link only capabilities and runtime helpers actually referenced by the program. A program that does not use IO, graphics, audio or allocation must not pay for those subsystems.
- **Metadata:** keep debug symbols, source maps, names and rich diagnostics in optional sidecar artifacts. Preserve a minimal build identifier and format/version safety metadata in release artifacts.
- **Compression:** offer deterministic package compression as an optional distribution layer. Do not require decompression at runtime for directly executable code unless the target explicitly supports it.
- **Memory:** allow caller-owned fixed-capacity contexts and static allocation for embedded/low-memory profiles; make heap allocation opt-in and bounded.

Never strip verifier-required metadata, bounds checks or capability checks from untrusted bytecode.

### 4.3 Build profiles

- `tiny`: smallest safe supported subset; no implicit heap, threads, reflection, dynamic loading or ambient OS access.
- `portable`: portable scalar implementation and stable host ABI.
- `balanced`: default optimization level with normal diagnostics and deterministic output.
- `debug`: source maps, symbols, diagnostic metadata and runtime assertions.

Profile names are proposed. Add them only after each has documented semantics and reproducible measurements.

### 4.4 Required size reports

Every release benchmark must report, separately:

1. source bytes and module count;
2. compiler/toolchain version and target;
3. raw executable bytes;
4. compressed distribution bytes (algorithm and settings);
5. linked runtime/helper bytes;
6. read-only data and mutable memory requirements;
7. peak compile memory and compile time;
8. cold-start and steady-state execution cost.

Compare identical workloads and equivalent safety guarantees against C, C++, Rust, Zig, Go, Swift, Kotlin, Java, JavaScript/WASM and Python where relevant. Publish raw measurements, target hardware, flags and reproducible commands. Do not publish a universal “smaller/faster” claim from a single sample.

## 5. Language evolution

### Types

Keep the existing `i32`, `q8`, `bool`, `void` subset stable. Expand in dependency order:

1. explicit unsigned integers and fixed-width integer types;
2. fixed-size arrays and packed records with declared layout;
3. enums with stable discriminants;
4. vectors/matrices with defined scalar and SIMD-independent semantics;
5. option/result types and explicit error propagation;
6. generic abstractions only when compile-time and code-size costs are measured.

No implicit narrowing, lossy conversion, host-layout serialization or undefined overflow. Every conversion states its range, rounding and trap/wrap behavior. Any semantic change requires a new semantics version and cross-backend golden tests.

### Modules and packages

Keep deterministic, bounded, caller-supplied module resolution. A future package manifest must pin exact content hashes, declared capabilities, compiler/ABI requirements and licenses. No implicit network fetch, post-install script or arbitrary build execution. Dependency graph limits and reproducible lockfiles are mandatory.

### Concurrency and async

Do not add concurrency syntax until cancellation, ownership, memory visibility, scheduling, deterministic replay and resource budgets are specified. Provide a single-threaded minimal target with no threading runtime overhead. Optional concurrency must be capability-gated.

### Standard library

Prefer a small layered standard library:

- core: numeric operations, slices/spans, option/result, bounded formatting;
- collections: opt-in fixed-capacity and allocator-backed containers;
- platform: opt-in capability adapters;
- engine: ECS, math, physics, rendering, audio, input and asset APIs through canonical engine contracts.

Avoid ambient global services and duplicated platform-specific domain logic.

## 6. Determinism and safety

- Preserve the current `mungil-semantics-v1` behavior exactly.
- Keep seeded randomness explicit; no ambient entropy in deterministic code.
- Specify evaluation order, integer overflow, fixed-point rounding, division traps and floating-point policy.
- Verify Typed IR before and after optimization and before backend lowering.
- Bound source, tokens, AST, modules, symbols, diagnostics, compile fuel, stack, VM fuel, memory, imports and host calls.
- Fail closed: no executable artifact after parse, type, verification or lowering errors.
- Use generation-safe handles and explicit ownership at host boundaries.
- Imported files and modules are data, never executable build instructions.

## 7. Backend conformance matrix

A target is supported only for the exact feature subset listed in its conformance report.

| Target | Intended role | Required evidence |
|---|---|---|
| MBIN2 v2 | Existing compact bounded VM | golden bytes, verifier negatives, replay and resource limits |
| WASM / Host ABI | Browser and portable sandbox | ABI/version fixtures, import allowlist, fuel, memory and differential tests |
| C99 | Portable native toolchains and embedded integration | compiler matrix, strict warnings, sanitizers, differential tests |
| Android host | Android runtime and device integration | JVM/device tests, API-level matrix and lifecycle/resource tests |
| Future native backend | Optional AOT for specific CPU/OS | independent verifier, ABI proof, reproducible builds and per-architecture tests |

No native LLVM, ARM64/x86 machine-code or JIT support is implied by the current C99 or WASM work.

## 8. Acceptance gates before calling Mungil compact or universal

- Establish a checked-in benchmark corpus with tiny, typical and engine-realistic programs.
- Capture a baseline for current MBIN2, WASM and C99 outputs before changing encodings.
- Add deterministic size-regression tests and explain every intentional size increase.
- Prove dead-code elimination does not remove observable behavior or required checks.
- Differentially execute supported programs against the Typed IR reference evaluator.
- Run fuzz/property tests for parser, type checker, IR verifier, decoders and host ABI.
- Run native ASan/UBSan where supported and device tests on actual ARM hardware.
- Publish a target support matrix with tested OS, architecture, kernel/runtime and toolchain versions.
- Keep legacy 16-bit and MBIN2 v2 golden fixtures unchanged.
- Treat unsupported targets/features as explicit errors, not silent fallbacks.

## 9. Immediate implementation sequence

1. Inventory and baseline current output sizes for the same canonical program corpus across MBIN2, WASM and C99.
2. Add a deterministic compiler build manifest containing compiler version, semantics version, target, feature set and source/module hashes.
3. Add whole-program reachability and size accounting only where the current IR/module graph can prove safe elimination.
4. Add target capability manifests and conformance tests; keep adapters outside the language core.
5. Expand aggregate types only after layout, alignment, ownership, serialization and cross-target semantics are frozen.
6. Evaluate new compact binary encodings only against measured workloads and with a versioned format; retain existing readers.

**Current disposition:** this document is a design and acceptance contract. Existing scalar compiler, MBIN2, WASM and C99 capabilities remain limited to their verified subsets. No size target, universal compatibility claim or benchmark result is asserted until measurements are committed.

**Lexical compatibility contract:** the current .mg lexer accepts ASCII-only identifiers, rejects non-ASCII code points in code tokens with MGL007, and permits Unicode in comments. The exact identifier and source-span rules are documented in docs/MUNGILLANG_LANGUAGE_DESIGN_REVIEW_2026.md section 10 and covered by src/game/mungilLang.test.ts.

## 10. Repository reconstruction and ownership map

This section maps the existing main tree to the one-language migration goal. It is an inventory and sequencing contract, not a claim that every file has already been converted.

| Existing path / owner | Current responsibility | Required disposition |
|---|---|---|
| src/engine/mungilLang.ts | .mg frontend, semantic checks, Typed IR and MBIN2 lowering | Keep as the only language frontend and semantic authority; extend in place. |
| src/engine/bytecode.ts | MBIN2 assembler, verifier and register VM | Keep the existing ISA/format owner; no parallel VM or speculative opcode set. |
| src/engine/mungilC99Backend.ts | Typed IR v1 scalar C99 source generation | Extend only after IR semantics and differential fixtures are defined. Generated C is not proof of a native build. |
| src/engine/wasm/ and existing WAT/WASM compiler modules | WASM validation, inspection and compilation support | Keep the existing WASM path and versioned Host ABI; add target conformance rather than another compiler pipeline. |
| portable-core/include/mungil/ and portable-core/src/ | Portable C99 math, geometry, world and scene primitives plus WASM bridge | Retain as the bounded native/wasm host core; progressively expose stable Mungil contracts without duplicating domain owners. |
| app/src/main/java/ai/mungil/engine/BytecodeVm.kt and Android runtime adapters | Android host integration and VM execution | Treat Kotlin as a platform bootstrap/adapter boundary; verify MBIN2 compatibility against shared golden fixtures before changing implementation ownership. |
| src/engine/runtime/ | Existing browser/runtime systems and engine contracts | Preserve canonical owners; migrate programmable behavior to .mg only where a real, tested language boundary exists. |
| src/game/ | Game-facing contracts, adapters and tests | Keep UI/workflow integration as host code; do not mechanically translate presentation, network or browser APIs into kernel code. |
| docs/, .github/workflows/ and test trees | Contracts, acceptance gates and CI | Maintain one target-support matrix, shared fixtures, and exact-head evidence. |

### Migration phases

1. **Freeze shared semantics.** Version and publish the Typed IR, MBIN2 v2, WASM Host ABI v1, C99 scalar subset, numeric behavior, traps, memory model, capability rules and canonical serialization fixtures. Do not change existing golden bytes as part of a folder move.
2. **Extend existing conformance coverage.** The current `src/game/mungilLang.test.ts`, `src/engine/mungilC99Backend.test.ts`, `src/game/mungilCompact.test.ts` and related property tests already compare selected Typed IR, MBIN2, WAT/WASM and C99 subsets. Preserve and extend these canonical suites; do not create a competing harness. Expand the shared corpus to cover every accepted IR instruction, boundary values, malformed inputs, capability denial, resource ceilings, traps and deterministic rebuilds. Report unsupported feature subsets explicitly.
3. **Consolidate host interfaces.** Define versioned, least-privilege host capabilities for clocks, files, networking, threads, input, graphics, audio, storage and device services. Keep browser, Android, desktop, server and embedded API calls in thin adapters. A missing capability must return a stable error, never silently emulate privileged behavior.
4. **Migrate engine logic by owner.** Move deterministic, platform-neutral rules into .mg modules only when the module can compile and run through the declared common subset. Keep existing scene, simulation, physics, asset and resource owners authoritative during each migration. Replace an old implementation only after differential, replay, serialization and lifecycle tests pass.
5. **Establish native and WASM profiles.** Define freestanding C99 constraints, allocator policy, startup/runtime contracts, WASI or custom Host ABI selection, target triple, endianness, pointer width, alignment and atomic/thread support. Cross-compile and test each claimed CPU/OS combination; do not infer ARM, x86, RISC-V or embedded support from one host build.
6. **Introduce kernel/OS work as a separate target family.** First deliver a documented boot/loader boundary, freestanding runtime subset, memory map, interrupt/exception ABI, scheduler boundary, synchronization model, driver interface and hardware capability table. Hardware initialization, boot code and device drivers may require architecture-specific assembly or native shims. These are minimal target adapters, not a second application language.
7. **Self-host only after bootstrap parity.** A Mungil-written compiler is a later milestone. It requires a reproducible bootstrap compiler, compiler-on-compiler tests, semantic parity, signed/versioned toolchain artifacts and a documented recovery path. Until those gates pass, the existing TypeScript compiler and platform hosts remain bootstrap infrastructure.

### Target-support claims

| Target family | Current evidence in this repository | What is not established by that evidence |
|---|---|---|
| Browser | TypeScript engine and browser/WASM tooling exist | Full engine logic compiled from .mg, complete browser ABI parity, or all browser APIs represented in Mungil. |
| MBIN2 VM | Existing bounded register VM and tests | Complete parity for every engine subsystem or all platform services. |
| C99 native | Scalar Typed IR backend and portable-core C99 sources exist | Full language coverage, native machine-code backend, kernel, driver or complete OS support. |
| WebAssembly | Portable-core WASM bridge, build instructions and smoke-test source exist | All compiler IR features, all host imports, WASI profiles or every browser/runtime combination. |
| Android | Kotlin host, MBIN2 VM and API 21 integration exist | Entire Android application compiled from Mungil or identical behavior for every device/GPU. |
| Desktop / embedded | Portable C99 source can be built by a suitable toolchain | Validated Windows/macOS/Linux/RTOS releases, all CPU ABIs, drivers or device certification. |
| Kernel / operating system | No complete Mungil kernel or OS implementation is established by the current paths listed above | Bootable kernel, scheduler, memory manager, interrupt handling, drivers, filesystem, process model or hardware support. |

### Reconstruction safety rules

- Do not rename, delete or bulk-convert source files based on extension alone. A .ts, .kt or .c file may be a required host adapter, build tool, generated backend or compatibility implementation.
- Do not make C99 a second developer-facing application language. Keep C99 as a generated/native interoperability target and portable bootstrap substrate.
- Do not claim that WASM replaces the OS, kernel or device drivers. WASM is a sandboxed execution format with a host-provided capability boundary.
- Do not claim that one binary can execute directly on every CPU, firmware, OS or kernel. Publish a build artifact and conformance result per target ABI.
- Preserve Android API 21 and low-memory ARM constraints; make optional hardware services capability-detected and degrade without changing deterministic simulation semantics.
- Every migration is a small, reversible change with an identified canonical owner, shared fixture coverage, performance/resource budget and exact-head CI evidence. Keep the source implementation until the replacement passes the same contract.

**Reconstruction status:** the repository already contains the bounded language frontend, Typed IR evaluator, MBIN2 v2 lowering/VM, WAT/WASM backend and runtime, scalar C99 backend, portable C99 core, Android host, and selected four-way differential tests. The immediate implementation gap is to complete feature-by-feature parity for the declared common subset, then consolidate and test host ABI adapters. Preserve existing test owners and fixtures; do not create a second conformance harness or wholesale-replace source folders. Kernel/OS and self-hosting remain future milestones and must not be represented as current capabilities.
