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

## Local-AI integration boundary (planned; not implemented by ABI v1)

The existing world ABI must not be overloaded with inference functions. Local AI needs a separate, versioned host-call contract owned by Mungil Language and the existing `LocalLlmBackend` / `LocalLlmCoordinator` path.

- Mungil Language supplies deterministic task policy, bounded generation budgets, and capability decisions. The current Typed IR v1/C99 backend cannot yet express external host imports, strings, byte arrays, or opaque handles; this is a real prerequisite, not an implementation detail to bypass.
- The existing `mungil.v1` WASM host ABI is already a versioned, capability-scoped import boundary for the synchronous `emit`, `spawn3d`, and `roty` simulation commands. Its verifier/linker rejects unknown imports, mixed ABI namespaces, non-function imports, and denied capabilities. It is **not** a general-purpose FFI and must not be expanded with a blocking model-generation call: local inference is asynchronous, potentially long-running, cancellable, and resource-bound. Reuse its fail-closed import/linking pattern, not its command ABI or simulation queue, for any future typed host-call design.
- Keep local-AI orchestration outside the deterministic simulation VM: the application task layer validates a bounded prompt/request, invokes the existing `LocalLlmCoordinator` asynchronously, validates the returned canonical `GameSpec`, and only then submits approved engine work. MungilLang may define/validate the deterministic task policy and budget, but it must not block a simulation tick waiting for inference.
- The future host ABI must use fixed-width scalar values, opaque integer handles, caller-owned bounded byte buffers, explicit buffer lengths, stable status codes, cancellation tokens, and versioned request/result records. It must never expose raw C/C++ pointers or arbitrary symbol lookup to `.mg` programs.
- The Android adapter remains a thin JNI shim implementing the existing Kotlin `LocalLlmBackend`. It validates model identity and request bounds, marshals owned buffers/handles, and calls the pinned llama.cpp C API. It does not contain planner/policy logic or duplicate the model coordinator.
- The native inference owner is llama.cpp. Mungil-generated C99 is compiled into the trusted app library and calls only explicitly linked host ABI functions after verifier and capability checks. Untrusted `.mg` code must continue to run through the bounded MBIN2/WASM sandbox, not as native machine code.
- API 21 CPU-only NDK compatibility, native resource lifetime, cancellation, and OOM behavior must be proven before enabling this adapter.

## Explicit next step

This ABI exposes portable world operations, not Mungil program invocation. A future compiler-runtime ABI must add verified module representation and bounded typed calls only after existing Typed IR/WASM/MBIN2 semantics and ownership rules are specified. The local-AI host ABI is a separate contract and must not change ABI v1 world signatures or serialization formats.

