# Mungil Python SDK (ABI v1)

This package is a thin ctypes adapter over the existing Mungil Portable Core Native C ABI. It does not implement a parser, compiler, VM, or MBIN2 runtime. ABI v1 currently exposes World/Entity operations and bounded world serialization only.

## Build the native library

~~~sh
cmake -S portable-core -B build/portable-core -DMUNGIL_BUILD_SHARED_ABI=ON -DMUNGIL_BUILD_TESTS=ON
cmake --build build/portable-core --config Release
ctest --test-dir build/portable-core --output-on-failure
~~~

The library is normally named libmungil_abi.so (Linux), libmungil_abi.dylib (macOS), or mungil_abi.dll (Windows). Set MUNGIL_CORE_LIBRARY to its absolute path when it is not in a standard loader path.

## Install and use

~~~sh
python -m pip install ./bindings/python
MUNGIL_CORE_LIBRARY=/absolute/path/to/libmungil_abi.so python -m unittest discover -s bindings/python/tests
~~~

~~~python
from mungil import World

with World() as world:
    entity = world.spawn(10, -4)
    world.set_velocity(entity, 3, 2)
    world.step()
    print(world.read(entity))
    snapshot = world.serialize()
~~~

## Contract and safety

- ABI version is checked at load time; only version 1 is accepted.
- The native world is owned by the World object. Prefer a context manager or call close().
- Serialized input is copied into a bounded native buffer and limited to 64 KiB.
- Native libraries execute in-process. Load only trusted, locally controlled library binaries.
- A native ABI call is not a sandbox. Use the existing WASM path for untrusted modules.
- This initial SDK intentionally exposes only functions present in portable-core/include/mungil/abi.h.
