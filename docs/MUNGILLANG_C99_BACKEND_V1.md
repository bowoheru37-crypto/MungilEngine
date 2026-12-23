# MungilLang C99 Backend v1

**Status:** merged into `main` by PR #246 at commit `69a4ff56a1924e1a84beb57fc777e17347bb2a92`. Exact-head Node 22/24/26 tests, including generated-C differential and compile checks, passed before merge. This establishes the scalar Typed IR v1 backend only; broader types, domain libraries, native ARM/x86 machine-code generation and JIT remain incomplete.

## Pipeline

`.mg source -> bounded lexer/parser -> symbol/type/capability checking -> Typed IR v1 -> verifyTypedIr -> deterministic C99 source`

Use `compileMungilToC99(source, options)` from `src/engine/mungilC99Backend.ts` to compile source directly. This path deliberately bypasses MBIN2 lowering, so IR operations such as runtime `*` can be compiled even where the legacy MBIN2 target currently rejects them.

## Supported semantics

- Types: `i32`, `q8`, `bool`, `void`, represented as 32-bit values in the current register model.
- Arithmetic: wrapping 32-bit add/subtract/multiply, signed truncating division and remainder, checked division-by-zero trap, two's-complement arithmetic right shift, masked shift counts, bitwise operations and comparisons.
- Q8.8: `*q`, `mulq`, `lerpq`, `to_q8`, `from_q8`, `sinq`, `cosq`; sine lookup data is emitted only when used.
- Control flow: verified labels, conditional/unconditional branches, bounded function calls and returns.
- Effects: `emit`, `spawn3d`, `roty`, `mem_load`, `mem_store`, each capability-gated.
- Runtime budget: caller supplies fuel; effective maximum is 4096 IR instructions.
- Stack budget: maximum 128 i32 registers per generated function frame; oversized frames fail closed before code generation.
- Memory: fixed 64-word sandbox, reset for each run.
- Events: up to 4096 emitted integer values and 32 captured spawn3d records; no dynamic allocation in generated runtime context.

## C API

Generated source defines `MungilC99Context` and `mungil_c99_run(ctx, allowed_capabilities, max_steps)`. The caller owns the context and output buffers. The runtime resets the context on entry and returns a stable trap code:

| Code | Meaning |
|---:|---|
| 0 | OK |
| 1 | GAS_LIMIT |
| 2 | MEM_OOB |
| 3 | DIV_ZERO |
| 4 | CAPABILITY_DENIED |
| 5 | RUNTIME_ERROR |

Capability bits: emit=1, spawn3d=2, roty=4, mem=8. The required mask is returned by the TypeScript lowering result. Unknown bits fail closed.

## Portability and safety

- Generated source targets ISO C99 and uses only standard headers.
- Signed wrapping arithmetic is implemented through unsigned operations and bit-preserving copies; signed division handles `INT32_MIN / -1` explicitly to avoid undefined behavior.
- No generated JIT, executable memory, OS calls, filesystem access, ambient network access or hidden host imports.
- The verifier runs before code generation. Invalid IR produces no partial C source.
- Function count and generated source size are bounded.

## Host-call / native AI boundary

Typed IR v1 and the C99 backend currently have no external host-import mechanism, string/byte-array types, or opaque-handle types. Therefore `.mg` source cannot directly invoke llama.cpp, transport arbitrary prompts, or replace Android JNI today. Do not simulate this with integer-to-pointer casts, generated raw symbol names, or unrestricted C `extern` declarations.

A future versioned extension must define typed host imports in the module manifest/IR, verifier rules, capability allowlists, fixed-width status codes, caller-owned bounded buffers, opaque integer handles, cancellation semantics, and deterministic test fixtures. The Android app will still need a minimal JNI ABI shim for Kotlin/native interop; Mungil Language should own deterministic task policy and call only the explicitly permitted host ABI. Native model inference remains in llama.cpp. The host-call extension must be implemented consistently across C99, MBIN2, and WASM or explicitly declare a backend capability gap; it must not silently change semantics between targets.

## Known exclusions

This is not yet a complete language backend. Typed IR v1 currently has only scalar types. Vector/matrix values, aggregates, arrays, strings, floating-point types, units/dimensions, general IO, audio, graphics, CAD, EDA, AI, OS/mobile APIs and native assembly are not compiled by this backend. Those require versioned IR/type/ABI additions and cross-backend conformance, not ad-hoc C casts or host pointers.

The backend emits C99 source; it does not include or invoke a native C compiler. A build pipeline must compile the generated source with a pinned, reproducible toolchain and apply platform-specific linking/signing separately.

## Required conformance gates

1. Compile generated C with GCC and Clang under strict warnings.
2. Differentially compare return values, memory, emitted values, spawned entities, yaw, traps and gas accounting with `evaluateTypedIr`.
3. Cover boundary arithmetic, negative shifts, division overflow, divide-by-zero, capability denial, malformed IR, maximum fuel and call-depth limits.
4. Run ASan/UBSan and deterministic fuzzing on generated and externally supplied IR.
5. Verify byte-for-byte reproducibility for a pinned compiler/backend version.
6. Benchmark code size, stack use, runtime and memory on Android ARMv7/ARM64 devices at the configured `minSdk 21` baseline, including physical ARMv7/ARM64 profiling.
