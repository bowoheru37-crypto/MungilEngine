# Mungil Language — Comparative Design Review and Architecture Decisions

**Status:** design review / implementation guidance; not a claim of completed features.  
**Date:** 17 December 2026  
**Canonical owners:** `src/engine/mungilLang.ts`, canonical Typed IR, `src/engine/bytecode.ts` (MBIN2 v2), existing WAT/WASM backend and versioned Host ABI, and scalar C99 backend.

## 1. Purpose and non-claim

Mungil should combine a deliberately small semantic core with optional high-level capabilities. It must not claim to be objectively superior to every programming language. "Better" is workload-, target-, safety- and ecosystem-dependent. Every performance, size, safety and compatibility claim requires reproducible measurements and a declared feature-equivalent comparison.

This review uses established language families as design evidence. It is not a complete historical catalogue or a benchmark ranking.

## 2. Comparative lessons

| Language / family | Strengths worth learning from | Costs / risks to avoid | Mungil decision |
|---|---|---|---|
| C | Small runtime, predictable layout, broad hardware/OS reach, mature toolchains | Undefined behavior, manual lifetime errors, weak abstraction safety | Keep C99 as a portable backend and FFI boundary; do not expose unchecked C semantics as the default language |
| C++ | Zero-cost abstractions, generic programming, broad native ecosystem | Complex rules, ABI/toolchain fragmentation, template/code-size growth | Prefer a smaller explicit type system; measure monomorphization and specialization costs before adding generics |
| Rust | Ownership, borrowing, strong static safety, explicit concurrency discipline | Steep learning curve, compile-time cost, monomorphization and binary-size pressure | Adopt explicit ownership/lifetime concepts where needed; use simpler defaults and avoid mandatory runtime machinery |
| Zig | Explicit allocation, cross-compilation, compile-time facilities, C interoperability | Ecosystem/toolchain maturity and manual memory discipline remain considerations | Adopt explicit allocators, reproducible cross-target builds and compile-time evaluation with strict budgets |
| Go | Simple tooling, concurrency ergonomics, strong standard tooling | GC/runtime footprint and larger minimal artifacts for tiny/embedded targets | Keep concurrency optional; do not require GC or scheduler in the minimal profile |
| Java / Kotlin | Mature type systems, portability through managed runtimes, rich tooling | VM/runtime footprint, startup/memory overhead, platform-specific API floors | Use Kotlin/Android as an adapter host, not as the mandatory portable execution format |
| Swift | Strong type system, modern ergonomics, optimization | Runtime/ABI and platform ecosystem coupling outside its primary targets | Keep language ABI and host runtime independent of a single vendor ecosystem |
| JavaScript / TypeScript | Accessible syntax, flexible tooling, ubiquitous web deployment | Dynamic runtime costs, host-dependent semantics and type erasure | Retain TypeScript as compiler/tooling implementation; define Mungil semantics independently |
| Python | Expressive, productive, broad scientific ecosystem | Interpreter and package footprint, dynamic dispatch/runtime costs | Provide host tooling/adapters; do not make Python runtime a deployment dependency |
| Forth | Tiny interpreters, simple execution model, interactive low-level control | Stack-oriented code can be difficult to maintain and reason about at scale | Learn from compact VM design; keep typed source and diagnostics as the normal authoring experience |
| Oberon / Modula family | Small language design, modules, coherent compiler/runtime | Smaller mainstream ecosystem and fewer off-the-shelf libraries | Keep grammar and module model intentionally small and coherent |
| Lisp / Scheme | Macros, symbolic computation, expressive metaprogramming | Dynamic runtime and macro complexity can expand implementation surface | Consider bounded compile-time transforms, not unrestricted runtime reflection or arbitrary macro execution |
| Smalltalk | Uniform object model, live tooling, reflection and rapid feedback | Image/runtime model and dynamic dispatch can be costly for minimal deployment | Offer optional tooling/debug metadata; keep release execution static and trim |
| Ada | Contracts, strong typing, safety-critical engineering discipline | Language/toolchain complexity and adoption cost | Adopt explicit contracts, range checks and traceable conformance requirements |

## 3. Product definition

Mungil is a statically typed, deterministic, capability-oriented language for embedded, systems, application and creative-engine workloads. The default experience should be concise and learnable; advanced facilities are explicit and modular.

The differentiator is the combination of:
- one semantic authority and one verifier;
- compact executable formats and optional runtimes;
- bounded resource use and explicit host capabilities;
- portable targets with independently tested feature subsets;
- low-friction tooling and readable diagnostics;
- reproducible builds and long-term format compatibility.

## 4. Architecture decisions

### ADR-001 — One frontend and one semantic authority

Retain the current `.mg` lexer/parser, immutable AST, semantic checker, canonical Typed IR, verifier and reference evaluator. No parallel parser, IR, assembler, VM or standard-library owner is permitted. New features extend the existing owners and require versioned semantics where behavior changes.

### ADR-002 — Small core, layered standard library

- **core:** scalar types, control flow, functions, bounded slices/spans, option/result, basic numeric operations and stable diagnostics.
- **alloc:** opt-in allocator interfaces and collections.
- **math / geometry:** opt-in numeric and spatial domains.
- **engine:** ECS, physics, rendering, audio, input and assets through canonical engine contracts.
- **platform:** opt-in capability adapters for OS, filesystem, network, threads, GPU and device services.
- **tooling:** formatter, language server, debugger, profiler and rich diagnostics outside release runtime.

A hello-world program must not link engine, AI, media, networking or editor code unless referenced.

### ADR-003 — Explicit memory profiles, no mandatory garbage collector

The minimal execution profile uses caller-owned contexts, fixed-capacity storage, explicit lifetime/ownership rules and bounded stack/fuel. Heap allocation is opt-in. A tracing GC may be explored only as an optional host/runtime facility, never as a mandatory core dependency. "Zero-GC" is a profile guarantee only where allocation paths and tests prove it; do not generalize it to the entire engine.

### ADR-004 — Portable execution, not a universal binary promise

Keep MBIN2 v2, MGC1 (experimental), WASM/Host ABI and C99 as distinct targets. CPU architecture, kernel and OS support is delivered through explicit host adapters and conformance suites. A target is supported only for the exact feature subset, toolchain and runtime versions tested. Native ARM64/x86 code generation and JIT are not implied and remain separately gated.

### ADR-005 — Safety and capabilities by default

No ambient filesystem, process, network, clock, entropy, GPU, device or kernel access. Host calls require declared capabilities, host-side authorization and quotas. Keep bounds checks, verifier metadata, trap semantics and deterministic evaluation in optimized builds. Unsafe interop must be isolated behind explicit interfaces.

### ADR-006 — Determinism is part of the language contract

Specify integer overflow, fixed-point rounding, division traps, evaluation order, float/NaN policy, serialization byte order and seeded randomness. The reference evaluator is the semantic oracle. Every backend must match shared golden fixtures or reject unsupported IR explicitly.

### ADR-007 — Optimize measured artifacts, not source aesthetics

Source minification is not an executable-size strategy. Measure separately:
1. compiler/toolchain distribution;
2. raw executable / bytecode;
3. linked runtime and helper code;
4. read-only and mutable data;
5. compressed distribution;
6. peak memory, cold start and steady-state cost.

Establish baseline corpus first; then set per-target regression budgets from measured values. Never set arbitrary universal byte targets or remove safety checks to pass a size gate.

## 5. Compactness and size acceptance

Maintain at least these profiles as design targets; expose them as user-facing build options only after implementation and tests exist.

| Profile | Intended behavior | Must not be linked by default |
|---|---|---|
| `tiny` | Scalar core, static/fixed memory, no implicit heap, no threads, minimal metadata | reflection, dynamic loading, network, graphics, audio, AI |
| `portable` | Stable host ABI, scalar fallbacks, deterministic behavior | target-specific acceleration unless selected |
| `balanced` | Normal optimization, useful diagnostics, measured performance | unused domain modules |
| `debug` | Symbols, source maps, tracing and runtime assertions | stripped diagnostics |

Required optimizations, in order:
1. whole-program reachability and dead-code elimination proven against observable behavior;
2. constant folding, immutable constant/string pooling and duplicate helper elimination;
3. feature-aware runtime linking;
4. compact encodings only with version negotiation and golden vectors;
5. optional deterministic package compression;
6. optional debug/source-map sidecars.

Do not change MBIN2 v2 or legacy 16-bit bytes. MGC1 remains opt-in until independent decoders and cross-target conformance exist.

## 6. Portability contract

Portability is a layered adapter matrix, not a single compiler flag:
- CPU: x86-64, ARMv7/ARM64 and additional architectures only after build and runtime tests;
- OS/kernel: Linux, Windows, macOS, Android, browser/WASM and embedded RTOS targets only through explicit adapters;
- host ABI: versioned, capability-based and independent of host pointer width/layout;
- data formats: explicit endian, widths, alignment and stable serialization;
- hardware acceleration: optional; scalar reference path always retained.

Do not claim support for every kernel or device without a tested adapter. Unsupported features must fail with stable diagnostics rather than silently degrade.

## 7. Implementation sequence and gates

1. Inventory current compiler/VM/backend behavior and preserve all existing golden fixtures.
2. Add a canonical tiny/typical/engine workload corpus and record MBIN2, WASM and C99 size/runtime baselines.
3. Add a deterministic build manifest: compiler version, semantics/IR/ABI versions, target, capabilities, optimization profile and source/module hashes.
4. Add size reports and regression tests before changing encodings or linker behavior.
5. Implement safe reachability-based dead-code elimination and constant pooling in the existing IR pipeline.
6. Add shared differential fixtures for every supported scalar operation across reference evaluator, MBIN2, WASM and C99.
7. Add aggregate types in dependency order (struct/layout, fixed arrays/slices, vectors/matrices, option/result, then carefully measured generics).
8. Add ownership/allocator contracts and capability host adapters.
9. Expand target support only with CI, sanitizer/fuzz evidence and representative physical-device measurements.
10. Publish a public maturity matrix: DONE, PARTIAL, PLANNED, UNSUPPORTED.

## 8. Required non-regression checks

- Existing `mungil-semantics-v1`, MBIN2 v2 and legacy 16-bit golden fixtures remain unchanged.
- Malformed source, IR, bytecode, package and host imports fail closed.
- Optimization parity is checked against the unoptimized reference evaluator.
- Resource ceilings cover source, tokens, AST, modules, compile fuel, VM fuel, stack, memory and host calls.
- Fuzz/property tests cover parser, semantic checker, verifier, compact decoders and ABI boundaries.
- C99 uses strict compiler warnings and ASan/UBSan where available.
- WASM import allowlists, memory limits and fuel are enforced by the host.
- Size reports are reproducible and compare equivalent feature sets and safety guarantees.

## 9. Current maturity and limitations

The repository currently has a bounded typed source subset, deterministic Typed IR, MBIN2 v2 execution, an experimental MGC1 compact container, a versioned WAT/WASM backend and a scalar C99 backend. This is a substantial foundation, not a finished universal language.

Not yet established by current evidence: full aggregate/generic type system, complete cross-backend semantic parity, universal OS/kernel/hardware support, native ARM/x86 machine-code backend, JIT, process-wide zero-GC, universal superiority, or published executable-size wins. Issue #114 owns the language frontend/IR; Issue #265 owns domain standard-library/platform expansion; the existing portability/size contract remains authoritative for benchmark acceptance.


## Measurement checkpoint — 17 December 2026

The documentation/reporting PR [#434](https://github.com/bowoheru37-crypto/MungilEngine/pull/434) was validated at head `1e21b22c139feee014190280e1000c47184a407b`:

- Web CI passed on Node.js 22, 24 and 26; Dependency Review and CodeQL passed.
- The tiny, typical and engine-realistic corpus reports were byte-identical across Node.js 22.23.5, 24.22.3 and 26.13.1; all corpus pipelines succeeded with no diagnostics.
- MBIN2 v2 / MGC1 serialized container sizes were 23/15 bytes (tiny), 147/97 (typical), and 131/88 (engine-realistic). The measured MGC1 reductions are limited to this corpus and do not establish runtime or universal format superiority.
- WAT text and generated C99 source sizes are not compiled WASM or linked native executable sizes.
- Android build, instrumentation and API 21 jobs were skipped by path-scope classification; no platform compatibility evidence is added.

### Evidence-based next sequence

1. Compile the existing WAT backend output with the already-used WABT dependency and measure validated binary WASM bytes.
2. Compile/link the existing C99 backend output with a declared native toolchain and measure executable/section sizes.
3. Compare execution only for shared supported features, using the existing reference evaluator and golden fixtures.
4. Measure runtime, memory, ARMv7/ARM64 and Android API 21 separately.
5. Preserve MBIN2 v2 and legacy fixtures. MGC1 remains experimental until independent decoder and cross-target conformance evidence exists.

These are follow-up engineering gates, not completed capabilities. Keep #434 scoped to reproducible reporting and documentation; implementation benchmarks should be separately scoped and tested.

## 10. Lexical identifier and Unicode policy

The current .mg lexer implements an intentionally ASCII-only identifier grammar. This is a compatibility and security rule, not an implicit Unicode normalization policy.

- Identifier start: ASCII A-Z, a-z, or underscore.
- Identifier continuation: ASCII letters, ASCII digits 0-9, or underscore.
- Non-ASCII code points in code tokens are rejected with diagnostic MGL007. The diagnostic reports the code point as U+XXXX and does not echo the raw character, preventing bidi/control characters from being copied into diagnostic output.
- The lexer does not normalize identifiers to NFC/NFKC, fold confusables, or treat visually similar Unicode characters as equivalent. Accented letters, combining marks and supplementary-plane letters are rejected in code tokens.
- Unicode text is permitted inside # and // line comments and /* ... */ block comments. Comments are not identifiers or executable tokens.
- The existing lexer regression suite covers accented characters, combining marks, supplementary-plane code points, bidi controls, adjacent Unicode code points, and Unicode comments.
- The TypeScript lexer currently measures source offsets and columns in UTF-16 code units, matching JavaScript string indexing. Any future frontend or editor adapter must preserve that source-map contract or provide an explicit, tested conversion; it must not silently reinterpret offsets as UTF-8 bytes or Unicode scalar counts.

Changing this policy requires an explicit language-version proposal, lexer/parser/diagnostic updates, collision and confusable analysis, cross-platform source-span fixtures, and a migration plan. Do not broaden identifiers to arbitrary Unicode by simply replacing the ASCII predicates with Unicode character classes.
