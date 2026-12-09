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
