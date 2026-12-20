# Mungil LuaJIT SDK (Native C ABI v1)

This is a thin LuaJIT FFI adapter over the existing Mungil Portable Core Native C ABI v1. It does not add a Lua runtime, compiler, parser, VM, or bytecode format. The same ABI v1 world/entity and bounded serialization contract is shared with the Python SDK.

## Build

```sh
cmake -S portable-core -B build/portable-core -DMUNGIL_BUILD_SHARED_ABI=ON -DMUNGIL_BUILD_TESTS=ON
cmake --build build/portable-core --config Release
ctest --test-dir build/portable-core --output-on-failure
```

## Run

Install LuaJIT 2.1, then run:

```sh
MUNGIL_CORE_LIBRARY=/absolute/path/to/libmungil_abi.so LUA_PATH='bindings/lua/?.lua;;' luajit bindings/lua/test.lua
```

The library name varies by platform: `libmungil_abi.so`, `libmungil_abi.dylib`, or `mungil_abi.dll`. The explicit environment variable is recommended.

## Safety and scope

- ABI v1 is checked at module load; unsupported versions fail closed.
- Integer arguments are range-checked before crossing FFI.
- Serialized input is a Lua byte string and is bounded to 64 KiB before native calls.
- Call `world:close()` explicitly; operations after close are rejected.
- Native libraries execute in-process and are not a sandbox. Load only trusted local binaries. Use the existing WASM path for untrusted modules.
- This adapter exposes only functions in `portable-core/include/mungil/abi.h`; it does not expose the Mungil Language compiler or MBIN2 VM.
