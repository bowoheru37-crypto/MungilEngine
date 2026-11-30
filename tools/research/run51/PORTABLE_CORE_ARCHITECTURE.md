# RUN51 — Portable C99 Core

## Scope
This phase deliberately does not modify Android source, Gradle, Compose, APK packaging or Android CI. It introduces an independent C99 core with no OS, graphics, audio, network, dynamic loading or heap dependency in the library.

## Architecture
- include/mungil/mungil.h: stable C ABI and fixed-capacity world model.
- src/mungil.c: deterministic integer simulation, generational handles, saturating arithmetic and bounded serialization.
- tests/test_mungil.c: host regression tests.
- RUN52 AABB helpers: validated overlap, point containment and saturating translation; allocation-free and independent of world storage.
- CMakeLists.txt: optional host build with no third-party libraries.
- .github/workflows/portable-core-ci.yml: GCC and Clang CI with ASan/UBSan.

The host test executable allocates test buffers; the core library itself does not call malloc/free or perform I/O.

## Runtime invariants
1. Entity storage is compile-time bounded by MUNGIL_MAX_ENTITIES (default 128).
2. Handles encode slot and generation to reject stale handles after slot reuse.
3. Position and velocity use signed 16.16 fixed-point integers; updates saturate instead of overflowing.
4. Simulation advances only through explicit mungil_world_step calls; the host owns clock pacing and input sampling.
5. Save data is little-endian, versioned, length-checked and CRC32-checked; the simulation tick is persisted.
6. Deserialization validates the complete input before mutating the destination world.
7. Serialization order is slot order, so identical world states produce identical byte streams.
8. The library performs no I/O and does not execute imported data.

## Portability boundary
C99 is a practical shared source baseline for desktop, embedded and some retro toolchains, but it does not guarantee every compiler has the same headers or that the world structure fits every console RAM budget. Target profiles must lower MUNGIL_MAX_ENTITIES, select an actual compiler and provide input/video/audio/timing adapters. An SNES-class port needs a separate 65816 toolchain and strict WRAM/VRAM/ROM/per-frame cycle budgets. This code is a portable gameplay/data core, not a SNES emulator or ready-made ROM.

## Host verification
cmake -S portable-core -B build -DMUNGIL_ENABLE_SANITIZERS=ON
cmake --build build --parallel
ctest --test-dir build --output-on-failure

## Remaining gates
- This is a minimal deterministic entity/data core, not a complete engine.
- Input constants define a stable snapshot vocabulary; input sampling and command mapping belong to host adapters and are not coupled to the core tick.
- RUN52 adds standalone AABB geometry helpers only; collision broad-phase/contact generation, rendering, audio, asset decoding, scripting and networking remain separate modules.
- CRC detects accidental corruption, not malicious tampering; hostile remote saves require a keyed MAC provided by a host.
- Generational handles are 16-bit and eventually wrap; do not retain handles across 65,535 slot destructions.
- No hardware compatibility or performance claim is valid until CI, real cross-compilers and target-device measurements pass.
