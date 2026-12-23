# Native Portable-Core C ABI v1

**Status:** implemented native interoperability boundary for the existing portable ECS/world core. This is not a Mungil source/Typed IR module loader and does not execute .mg programs.

## Scope

portable-core/include/mungil/abi.h exposes a versioned C ABI around the existing MungilWorld implementation. It reuses portable-core/src/mungil.c and does not duplicate world simulation, entity storage, serialization, or handle generation.

Supported operations: ABI version and limits; opaque world create/destroy; entity spawn/destroy/velocity/read; fixed-step advancement and tick/count queries; existing canonical world serialization/deserialization through caller-owned bounded buffers.

## Ownership and safety

- A world is allocated and freed by the same native library instance.
- Callers must pass only live handles returned by mungil_abi_world_create; stale or foreign pointers are invalid.
- mungil_abi_world_destroy accepts a pointer-to-handle, is null-safe, and clears the caller handle after release.
- Entity handles retain the existing generation-tagged portable-core semantics.
- Serialized bytes are capped by MUNGIL_ABI_MAX_SERIALIZED_BYTES; the world format is unchanged.
- Serialization requires a caller-owned output buffer and checks capacity before writing.
- No callbacks, ambient OS access, global singleton, cross-allocator free, or implicit string conversion is exposed.
- Native ABI calls are not a sandbox. Load only trusted native libraries; use constrained WASM for untrusted code.

## ABI evolution

MUNGIL_ABI_VERSION is the major ABI version. Existing enum values, signatures, ownership rules and byte formats must not change incompatibly within version 1. Breaking changes require a new major ABI.

## Build and test

The portable CMake project builds mungil_abi as a shared library and runs mungil_abi_tests alongside existing portable-core tests. The header uses C99-compatible fixed-width types and opaque handles.

## Explicit next step

This ABI exposes portable world operations, not Mungil program invocation. A future compiler-runtime ABI must add verified module representation and bounded typed calls only after existing Typed IR/WASM/MBIN2 semantics and ownership rules are specified.

## Local-AI integration boundary (planned; not implemented by ABI v1)

The existing world ABI must not be overloaded with inference functions. Local AI needs a separate, versioned host-call contract owned by Mungil Language and the existing `LocalLlmBackend` / `LocalLlmCoordinator` path.

- Mungil Language supplies deterministic task policy, bounded generation budgets, and capability decisions. Current Typed IR v1/C99 cannot express external host imports, strings, byte arrays, or opaque handles; this is a real prerequisite.
- Existing `mungil.v1` WASM imports are capability-scoped synchronous simulation commands (`emit`, `spawn3d`, `roty`). Reuse the fail-closed verification pattern, not that command ABI or simulation queue, for inference.
- Keep orchestration outside the deterministic simulation VM: validate a bounded request, invoke the existing coordinator asynchronously, validate canonical `GameSpec`, then submit approved engine work. Never block a simulation tick on inference.
- Future host calls require fixed-width values, opaque integer handles, caller-owned bounded byte buffers, explicit lengths, stable status codes, cancellation tokens, and versioned request/result records. Never expose raw pointers or arbitrary symbol lookup to `.mg` programs.
- JNI remains a thin adapter implementing the existing Kotlin backend; llama.cpp owns inference. No planner, policy logic, second coordinator, or provider registry belongs in JNI.
- Untrusted `.mg` continues through bounded MBIN2/WASM, never native machine code. API 21 CPU-only NDK compatibility and resource/cancellation/OOM behavior are hard gates.

## Android JNI backend contract gap (required before native implementation)

The current Kotlin `LocalLlmBackend` contract exposes only `probe()` and `generate(request)`; it has no explicit model load/unload or cancellation operation. Coroutine timeout bounds caller wait but does not prove native generation stopped. Do not implement blocking JNI and treat coroutine cancellation as native cancellation.

Before JNI, evolve the existing backend contract (without a second coordinator) to define:

- Explicit load/ready/unload lifecycle; one model handle per backend instance.
- Request-scoped cancellation reaching native decode; coroutine cancellation signals native and awaits worker termination before resource release.
- One active generation per context initially; serialize load, generate, cancel, and unload.
- Bounded IO/native worker; never run on Compose main, game tick, or render thread.
- Validate canonical private model path, model size/hash, context/output limits, prompt/system byte lengths, and response capacity on both sides. Prefer length-delimited UTF-8; reject embedded NUL where C strings are used.
- Stable status codes for invalid state/input, unsupported model, OOM, native failure, timeout, and cancellation.
- Opaque monotonic handles, not raw pointers; stale handles fail closed; release JNI references/arrays on every path.
- After OOM/native fault, stop active work, safely release context, mark backend degraded, and require explicit reload/benchmark.

Keep the first release CPU-only. The existing `LocalModelStore` owns verified model metadata and private files. Acceptance requires invalid/load-failure handling, tiny-model generation, truncation, cancellation during decode, repeated load/unload, concurrency, stale handles, OOM cleanup, airplane mode, API-21 instrumentation, and CI NDK cross-build evidence.
