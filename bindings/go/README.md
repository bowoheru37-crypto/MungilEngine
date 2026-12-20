# Mungil Go SDK (Native C ABI v1)

This package is a thin cgo adapter over the existing Mungil Portable Core Native C ABI v1. It does not implement a second parser, compiler, VM, or bytecode format.

## Build the native library

```sh
cmake -S portable-core -B build/portable-core -DMUNGIL_BUILD_SHARED_ABI=ON -DMUNGIL_BUILD_TESTS=ON -DCMAKE_BUILD_TYPE=Release
cmake --build build/portable-core --parallel 2
ctest --test-dir build/portable-core --output-on-failure
```

The shared library is normally `libmungil_abi.so`, `libmungil_abi.dylib`, or `mungil_abi.dll`. The Go toolchain requires cgo and a C compiler.

## Test and use

From the repository root:

```sh
cd bindings/go
CGO_LDFLAGS="-L$PWD/../../build/portable-core -Wl,-rpath,$PWD/../../build/portable-core" go test -race ./...
```

```go
package main

import (
    "fmt"
    "log"

    "github.com/bowoheru37-crypto/MungilEngine/bindings/go/mungil"
)

func main() {
    world, err := mungil.NewWorld()
    if err != nil { log.Fatal(err) }
    defer world.Close()

    entity, err := world.Spawn(10, -4)
    if err != nil { log.Fatal(err) }
    if err := world.SetVelocity(entity, 3, 2); err != nil { log.Fatal(err) }
    if err := world.Step(); err != nil { log.Fatal(err) }
    state, err := world.Read(entity)
    if err != nil { log.Fatal(err) }
    fmt.Printf("%+v\n", state)
}
```

## Contract and safety

- ABI v1 is checked at load time; unsupported versions fail closed.
- World methods serialize access per handle and `Close` is idempotent.
- Entity handles are unsigned 32-bit values; zero is rejected by the wrapper.
- Serialized input is bounded to 64 KiB and passed only for the duration of the native call.
- Native libraries execute in-process and are not a sandbox. Load only trusted local libraries.
- This SDK exposes only the existing ABI v1 World/Entity operations. It does not embed the `.mg` compiler or MBIN2 VM.
- Use the existing WASM path for untrusted modules.
