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

