# RUN46 — Low-level, Language, VM and Graphics Repository Research

Branch: `feature/run46-low-level-language-graphics-research`
Base: RUN45 research branch.

Scope: 50 primary category entries (10 per category) plus 5 deliberately unusual projects. The 55 manifest rows resolve to 53 distinct repositories because a few tools legitimately span categories. This is a curated engineering shortlist, not a verified global top-10-by-live-stars ranking. Recheck metadata, activity, release health and licenses before adoption.

## Categories

### Binary formats and tooling (10)
1. [lief-project/LIEF](https://github.com/lief-project/LIEF) — ELF, PE and Mach-O parsing, modification and abstract binary model
2. [radareorg/radare2](https://github.com/radareorg/radare2) — Binary analysis framework with broad format and architecture support
3. [NationalSecurityAgency/ghidra](https://github.com/NationalSecurityAgency/ghidra) — Extensible program analysis framework and loader architecture
4. [capstone-engine/capstone](https://github.com/capstone-engine/capstone) — Multi-architecture disassembly engine with compact C API
5. [eliben/pyelftools](https://github.com/eliben/pyelftools) — ELF utilities, DWARF handling and low-level executable metadata
6. [bminor/binutils-gdb](https://github.com/bminor/binutils-gdb) — Assembler, linker, object utilities and binary format support
7. [trailofbits/pe-parse](https://github.com/trailofbits/pe-parse) — Focused PE parsing library
8. [gimli-rs/object](https://github.com/gimli-rs/object) — Rust object-file reading and writing across formats
9. [gimli-rs/gimli](https://github.com/gimli-rs/gimli) — DWARF debugging information parsing and writing
10. [m4b/goblin](https://github.com/m4b/goblin) — Binary format parsing library and declarative format descriptions

### Assembly and machine-code tooling (10)
1. [llvm/llvm-project](https://github.com/llvm/llvm-project) — LLVM compiler infrastructure, assemblers and code-generation backends
2. [bminor/binutils-gdb](https://github.com/bminor/binutils-gdb) — GNU assembler, linker and binary utilities
3. [netwide-assembler/nasm](https://github.com/netwide-assembler/nasm) — Portable x86/x86-64 assembler
4. [yasm/yasm](https://github.com/yasm/yasm) — Modular assembler supporting multiple object formats
5. [flatassembler/fasm](https://github.com/flatassembler/fasm) — Flat assembler with compact self-hosted design
6. [keystone-engine/keystone](https://github.com/keystone-engine/keystone) — Multi-architecture assembler framework
7. [asmjit/asmjit](https://github.com/asmjit/asmjit) — Lightweight machine-code generation and JIT assembly library
8. [herumi/xbyak](https://github.com/herumi/xbyak) — Header-only x86/x64 JIT assembler for C++
9. [icedland/iced](https://github.com/icedland/iced) — High-performance x86/x64 decoder, encoder and assembler
10. [CensoredUsername/dynasm-rs](https://github.com/CensoredUsername/dynasm-rs) — Rust macro system for embedding dynamic assembly

### Bytecode and virtual machines (10)
1. [bytecodealliance/wasmtime](https://github.com/bytecodealliance/wasmtime) — Standards-oriented WebAssembly runtime with configurable execution and resource limits
2. [wasmerio/wasmer](https://github.com/wasmerio/wasmer) — WebAssembly runtime and compiler ecosystem
3. [wasm3/wasm3](https://github.com/wasm3/wasm3) — Small interpreter-oriented WebAssembly runtime
4. [bytecodealliance/wasm-micro-runtime](https://github.com/bytecodealliance/wasm-micro-runtime) — Compact WebAssembly runtime targeting constrained devices
5. [WasmEdge/WasmEdge](https://github.com/WasmEdge/WasmEdge) — Cloud-native WebAssembly runtime with pluggable execution
6. [lua/lua](https://github.com/lua/lua) — Small embeddable language VM with register-based bytecode
7. [mruby/mruby](https://github.com/mruby/mruby) — Lightweight embeddable Ruby implementation
8. [bellard/quickjs](https://github.com/bellard/quickjs) — Compact JavaScript engine with bytecode and interpreter
9. [jart/cosmopolitan](https://github.com/jart/cosmopolitan) — Portable binary/runtime techniques across operating systems
10. [munificent/craftinginterpreters](https://github.com/munificent/craftinginterpreters) — Two interpreters: tree-walk and bytecode VM, excellent VM implementation reference

### Programming languages and compilers (10)
1. [rust-lang/rust](https://github.com/rust-lang/rust) — Systems language with ownership, borrowing and compile-time safety
2. [ziglang/zig](https://github.com/ziglang/zig) — Systems language with explicit allocation and compile-time execution
3. [golang/go](https://github.com/golang/go) — Compiled language and runtime with integrated toolchain
4. [swiftlang/swift](https://github.com/swiftlang/swift) — Modern compiler and language with optimization infrastructure
5. [nim-lang/Nim](https://github.com/nim-lang/Nim) — Metaprogramming, compile-time execution and C/C++/JS backends
6. [vlang/v](https://github.com/vlang/v) — Fast compilation, C interoperability and self-hosting ambitions
7. [odin-lang/Odin](https://github.com/odin-lang/Odin) — Data-oriented systems language with explicit control
8. [lua/lua](https://github.com/lua/lua) — Minimal embeddable language implementation
9. [janet-lang/janet](https://github.com/janet-lang/janet) — Small embeddable language with bytecode VM and native C integration
10. [ponylang/ponyc](https://github.com/ponylang/ponyc) — Actor-oriented language with capability-based reference safety

### GL and graphics API ecosystem (10)
1. [bkaradzic/bgfx](https://github.com/bkaradzic/bgfx) — Cross-platform graphics abstraction over OpenGL, Vulkan, Metal and Direct3D
2. [KhronosGroup/OpenGL-Registry](https://github.com/KhronosGroup/OpenGL-Registry) — Open-source OpenGL/Vulkan implementation and driver architecture
3. [google/angle](https://github.com/google/angle) — OpenGL ES translation layer across platform graphics APIs
4. [KhronosGroup/glslang](https://github.com/KhronosGroup/glslang) — GLSL/HLSL front end and SPIR-V generation
5. [KhronosGroup/SPIRV-Cross](https://github.com/KhronosGroup/SPIRV-Cross) — SPIR-V reflection and cross-compilation to GLSL, HLSL, MSL and more
6. [google/shaderc](https://github.com/google/shaderc) — Shader compilation library and command-line tools
7. [floooh/sokol](https://github.com/floooh/sokol) — Small portable graphics, app, audio and input headers
8. [magnum-engine/magnum](https://github.com/magnum-engine/magnum) — Modular graphics middleware and OpenGL abstraction
9. [Dav1dde/glad](https://github.com/Dav1dde/glad) — Generated OpenGL/Vulkan loader generation
10. [KhronosGroup/VK-GL-CTS](https://github.com/KhronosGroup/VK-GL-CTS) — Mesa 3D graphics driver and OpenGL stack

## Five unusual repositories
1. [kivutar/uxn](https://github.com/kivutar/uxn) — ANSI C implementation of a tiny stack-machine assembler and emulator; useful for studying a deliberately minimal virtual computer.
2. [shinh/bflisp](https://github.com/shinh/bflisp) — a C compiler and Lisp interpreter implemented through Brainfuck, demonstrating extreme lowering and instruction encoding.
3. [n9v9/brainfuck](https://github.com/n9v9/brainfuck) — interpreter, compiler, virtual machine and x64 JIT for a tiny esoteric language.
4. [hundredrabbits/Orca](https://github.com/hundredrabbits/Orca) — grid-based live-coding environment using cellular-automata-like operators for sequencing.
5. [redox-os/redox](https://github.com/redox-os/redox) — Rust microkernel OS exploring capability-oriented components and message-passing architecture.

## Integration principles
- Binary parsers and loaders: fuzz malformed inputs, bound allocation and recursion, validate offsets/lengths before slicing, reject integer overflow, and never execute untrusted binaries.
- Assemblers/JIT: gate architecture-specific code, validate emitted instruction sizes, enforce executable-memory policy, and retain interpreter fallback where feasible.
- Bytecode/VM: bound stack, call depth, heap, fuel/instruction budget, module size and host imports; use deterministic cancellation and teardown.
- Language/compiler: treat compilers as optional build-time tooling; do not ship toolchains or standard libraries in the Android runtime unless a product feature requires them.
- GL: prefer a thin backend abstraction and runtime capability detection; avoid bundling multiple competing renderers, loaders or shader compilers.
- Keep upstream sources in a separate shallow research cache. Import minimal code or interfaces only after license and benchmark review.
- Audit source, assets, generated code, binary blobs and dependencies independently; license compatibility is not inferred from repository popularity.
- ZIP safety: inspect central directory, reject path traversal, absolute paths, symlinks and encrypted entries, cap entries/expanded size/ratio, verify CRC and hash, extract in quarantine.
- Required measurements: APK/AAB delta, native heap, Java heap, allocation rate, GC pauses, frame-time p50/p95/p99, cold-start, CPU/GPU time and crash/ANR rate.

## Execution status
- RUN46 branch created.
- Repository catalog is a research manifest only. No external repository source tree has been cloned into this branch, and no external ZIP has been extracted in this run. The available GitHub connector has no general-purpose remote git clone/push-tree operation; the active execution environment cannot perform remote git network clones.
- No Mungil runtime code has been changed or claimed fixed. Static source review and device profiling require actual upstream checkout and reproducible test environment.
- The safe clone/extract script is supplied separately and targets an external cache, not the application source tree. It must be run in a network-enabled Git environment.

## References
- [Executable loaders and binary format libraries](https://goodgithub.com/reports/executable-loaders-and-binary-format-libraries.html)
- [Binary and format analysis project ranking](https://awesome.alexgaoth.com/c/re-tooling/binary-format-analysis/)
- [Compiler project ranking](https://bestofgithub.dev/topic/compiler)
- [Programming language and runtime repository ranking](https://sealbook.bobwork.ai/oss/languages/)
- [Bytecode VM GitHub topic](https://github.com/topics/bytecode-vm)
- [Bytecode Alliance projects](https://github.com/bytecodealliance)
- [bgfx graphics abstraction](https://github.com/bkaradzic/bgfx)
- [Esoteric language catalog](https://open-awesome.com/awesome/esolangs)
