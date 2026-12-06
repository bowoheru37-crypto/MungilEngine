# Portable Core WebAssembly Adapter

The WASM target compiles the existing portable C99 core and a narrow wasm32 adapter. It does not replace the Android runtime, compile the whole TypeScript/Android application or expose arbitrary C pointers.

## Build

Install and activate an Emscripten SDK, then run:

    emcmake cmake -S portable-core -B portable-core/build-wasm -DMUNGIL_BUILD_TESTS=OFF -DMUNGIL_BUILD_WASM=ON -DCMAKE_BUILD_TYPE=Release
    cmake --build portable-core/build-wasm --parallel

Outputs:

- portable-core/build-wasm/wasm/mungil-core.mjs
- portable-core/build-wasm/wasm/mungil-core.wasm

## ABI and lifecycle

- ABI version: 1; save format: MNG1 v2.
- The C world pointer is opaque and stays inside WASM.
- JavaScript sees entity handles and signed 32-bit coordinates/velocities.
- The facade reuses bounded scratch/save buffers; save output is copied only when explicitly requested.
- dispose() is idempotent and releases buffers and world state.
- Documented initial memory is fixed at 16 MiB; memory growth is disabled.
- Filesystem, pthreads and DOM support are not enabled.
- Status values retain the portable C99 MungilStatus meanings.

## Validation

Run Portable Core native tests and the dedicated Emscripten build/smoke workflow. A successful C99 native build does not prove the WASM output or browser loader works; validate both on the exact source revision.
