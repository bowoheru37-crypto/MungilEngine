# Portable Core WebAssembly Adapter

This is the first isolated browser target for MUNGIL. It compiles the existing portable C99 core and a narrow wasm32 adapter; it does not port Godot source or replace the Android runtime.

## Build

Install CMake and the Emscripten SDK, activate the SDK environment, then run:

```sh
emcmake cmake -S portable-core -B portable-core/build-wasm \
  -DMUNGIL_BUILD_TESTS=OFF \
  -DMUNGIL_BUILD_WASM=ON \
  -DCMAKE_BUILD_TYPE=Release
cmake --build portable-core/build-wasm --parallel
```

Outputs:

- `portable-core/build-wasm/wasm/mungil-core.mjs`
- `portable-core/build-wasm/wasm/mungil-core.wasm`

The module is an ES module factory and is intended to be loaded asynchronously:

```js
import createMungilModule from "./mungil-core.mjs";
import { MungilWasmRuntime } from "./mungil-runtime.mjs";

const module = await createMungilModule();
const runtime = new MungilWasmRuntime(module);
```

## Adapter contract

- ABI version: `1` (bridge contract); world save format version: `2`.
- The C world pointer is opaque and remains inside the WASM module.
- JavaScript sees entity handles and signed 32-bit coordinates/velocities only.
- One reusable 16-byte scratch buffer and one bounded save buffer are allocated per facade instance; reads and spawns do not allocate per call. Save output returns a copied Uint8Array only when explicitly requested.
- `dispose()` releases the save buffer, scratch buffer and world. It is idempotent.
- The initial WASM memory is fixed at 16 MiB; memory growth is disabled for predictable bounds. Emscripten malloc aborts are disabled so allocation exhaustion returns a null pointer and can be handled as a normal construction error.
- Filesystem support, pthreads and a DOM dependency are not enabled.
- Status values preserve the portable C99 `MungilStatus` enum.

The adapter exposes world creation/destruction, spawn, entity destruction, velocity, one simulation step, entity read, and bounded serialize/deserialize for save/load. Save format v2 stores every entity slot, including inactive-slot generation counters, so a stale handle cannot become valid again merely because a save was loaded. The format is capacity-specific (`MUNGIL_MAX_ENTITIES` must match); version-1 sparse saves are rejected rather than silently weakening handle safety. Deserialization validates the complete slot table, inactive-slot canonical zeros, format and CRC before mutating the world. It is not yet the complete scene, render, physics, audio or asset API.

## Validation

The GitHub Actions workflow builds with the pinned Emscripten SDK container and runs a Node smoke test against the generated module, including repeated create/dispose cycles and fixed-memory verification. Native GCC/Clang sanitizer CI remains a separate required gate. Browser integration, low-end Android browser profiling, PWA offline behavior and device thermal testing are still pending; a successful WASM link alone is not a release sign-off.
