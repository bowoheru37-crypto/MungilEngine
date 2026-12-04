# Godot 4.8.0 RC Source Archive — MUNGIL Adaptation Audit

**Date:** 4 December 2026  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Base:** current `main` at audit start  
**Branch:** `audit/godot-4.8-rc-source-adaptation`  
**Disposition:** audit and staged-adaptation plan only. No Godot source was copied into runtime, no existing implementation was replaced, and no archive was deleted.

## 1. Input archive verification

Two user-supplied ZIP files were opened and inventoried directly.

| Input | ZIP entries | Uncompressed bytes | SHA-256 |
|---|---:|---:|---|
| `Compressedfile(1).zip` | 7,036 | 83,958,140 | `842a8f4cd789df1d35aad801c0285d5619d9a34687c7ee1ff7baf90d74fc9373` |
| `Compressedfile.zip` | 1,868 | 28,502,493 | `575c14bd2e684150769523d71845df1789e7e126aa67417625d272599077938d` |

Both identify themselves as Godot Engine source. The first archive contains `version.py` with Godot 4.8.0, status `rc`. They are partial source-tree exports, not a self-contained complete build checkout.

The first archive contains 19 `.c` files, 1,115 `.cpp` files and 1,377 `.h` files. The second contains no `.c` files, 692 `.cpp` files and 810 `.h` files. Therefore, the supplied source is predominantly C++, not C. A blanket C-to-JavaScript rewrite would not accurately describe or safely transform this codebase.

There are 472 paths present in both archives. Every one of the 472 same-path pairs was byte-identical. Their combined duplicate payload is 7,090,562 bytes. Merge these archives by path and content hash; never overlay them without collision checks.

The first archive contains `platform/web/` source, including the Web platform export and audio/display integration. The second contributes `scene/`, `servers/` and an identical `core/` subset. Neither archive contains the upstream repository root license file. The upstream README identifies Godot as MIT-licensed, but all third-party notices and per-component licenses still need to be preserved and audited before redistribution.

## 2. Source classification

- **Engine implementation:** C++ source and headers. Do not translate mechanically.
- **C source:** only 19 files in archive 1; inspect call sites and build ownership before any port.
- **Web platform:** useful as a reference for Emscripten/WebAssembly integration and browser platform adapters.
- **Scene and server subsystems:** useful architectural references for scene ownership, rendering/audio servers and platform boundaries.
- **Editor, modules, drivers and platform code:** reference only until dependencies, build flags, licensing, platform assumptions and required upstream files are mapped.
- **Assets, generated files and third-party code:** separate provenance, format, license and security review required.

## 3. Recommended MUNGIL target architecture

Keep one logical engine contract with platform-specific adapters. Do not force Android, portable C99 and browser code into one binary or one frame loop.

| Concern | Canonical target |
|---|---|
| PWA shell, Studio and editor UI | HTML5, CSS, TypeScript/JavaScript modules |
| Offline shell and static assets | Service Worker + Cache API |
| Project metadata and local assets | IndexedDB with bounded transactional storage |
| Portable deterministic simulation | Existing portable C99 core, compiled natively and to WASM |
| Browser compute ABI | Small versioned C ABI + Emscripten-generated WASM module |
| Browser rendering | WebGL2 baseline; WebGPU only as a separately detected optional backend |
| Browser audio | Web Audio API / AudioWorklet adapter |
| Android hardware and audio | Existing Kotlin/native adapter |
| Cross-platform interchange | Versioned project, scene, asset and event schemas |

WASM is a compilation target, not a human-authored replacement language. Keep the C99 core where measured performance, fixed memory and deterministic behavior justify it; use TypeScript for browser UI, orchestration, editor state and platform integration. Do not compile the entire Godot editor or engine into the PWA merely because source files are available.

## 4. Staged adaptation gates

1. **Provenance:** retain the two original ZIPs and SHA-256 values; recover upstream license and third-party notices; map every archive path to its upstream subsystem.
2. **Buildability:** reconstruct a complete, pinned upstream source checkout before attempting to build Godot. These partial archives alone are not a reproducible source checkout.
3. **Architecture mapping:** map only required concepts to MUNGIL's existing scene graph, fixed-step scheduler, physics, render, audio, asset and import/export contracts.
4. **Selective port:** implement one small adapter or algorithm at a time; avoid wholesale copying of Godot classes or introducing a second owner for an existing capability.
5. **WASM bridge:** define fixed-width types, explicit memory ownership, bounded input/output buffers, versioned ABI, error codes and cancellation. Avoid exposing arbitrary pointers or unbounded allocations to JavaScript.
6. **PWA delivery:** test offline install/update, cache versioning, storage quota failures, MIME types, compression, reload recovery and mobile browser lifecycle.
7. **Validation:** run C unit/property/fuzz tests, GCC/Clang ASan+UBSan, Emscripten compile/link, browser E2E, WebGL2 capability fallback, import/export fixtures and Android regression suites.
8. **Performance:** benchmark native C99 against WASM and TypeScript alternatives on representative low-end Android and desktop devices. Record frame-time percentiles, memory, startup, CPU/GPU, battery and thermal behavior.
9. **Retirement:** remove any old implementation or archive path only after reference scans, parity tests, license/provenance preservation and rollback verification.

## 5. Compatibility facts and constraints

Godot's official Web export documentation states that Godot 4 web exports require WebAssembly and WebGL 2.0. Its web export uses the Compatibility renderer; Forward+/Mobile renderers are not supported on web, and the documentation states that Godot does not currently support WebGPU in this path. Web threading depends on SharedArrayBuffer/cross-origin isolation requirements. Native Android/iOS exports can perform significantly better than web exports on mobile.

Godot's PWA export option adds a service worker offline fallback after the first successful load, but browsers may evict cached data under storage pressure. PWA is therefore a delivery/offline layer, not a guarantee that all project data remains permanently cached.

References:
- https://docs.godotengine.org/en/latest/tutorials/export/exporting_for_web.html
- https://docs.godotengine.org/en/latest/tutorials/editor/using_the_web_editor.html
- https://godotengine.org/license/

## 6. Existing MUNGIL repository constraints

The repository's current `main` README and integration documents identify separate Android/Kotlin, portable C99 and Web/Studio source streams. They explicitly state that a production standalone HTML/WASM runtime has not yet been verified. The portable C99 library is a small fixed-capacity runtime with 128 entities, fixed-step scheduling, AABB helpers, serialization, CRC32 and RLE; it is a better initial WASM candidate than importing a full general-purpose engine.

The archive integration audit also records unresolved manifest integrity gaps: 27 manifest paths are absent from the tracked archive tree (19 logs, 7 nested ZIP entries and one nested `.gitignore`). Strict manifest validation and archive retirement remain blocked. No imported archive should be deleted on this audit.

At audit time, mainline already includes the archive audit/contract work and RUN58 audio cadence correction. Open PR #49 adds a bounded SPSC PCM ring-buffer primitive but explicitly does not yet connect it to AudioTrack or establish physical-device streaming playback. Do not duplicate or bypass these ongoing changes.

## 7. Explicit non-claims

- No claim that all uploaded Godot source has been ported, compiled, tested or merged into MUNGIL.
- No claim that the uploaded ZIPs form a complete Godot source checkout.
- No claim that all third-party licenses have been cleared.
- No claim of production-ready PWA/WASM export or WebGPU support.
- No claim of zero bugs, zero GC, zero leaks, zero heat or universal performance across devices.
- No archive deletion or runtime replacement was performed.

**Next safe implementation slice:** build and benchmark the existing portable C99 core as an isolated WASM module behind a versioned JS ABI, then integrate it into the separate PWA shell only after browser and low-end-device regression gates pass.


## 8. Implementation update — isolated WASM adapter

The first isolated WASM adapter is now implemented on this branch. It compiles only the existing portable C99 core and `wasm_bridge.c`; it does not compile or copy the Godot engine.

- Emscripten target is opt-in via `MUNGIL_BUILD_WASM`.
- Versioned C ABI keeps the world pointer opaque and exposes bounded world/entity operations.
- JavaScript facade owns allocations and has idempotent disposal.
- World save/load is exposed through bounded buffers.
- CI built the module and passed the Node smoke test on commit `ec2558620c060c28e8480169372a1da0619898a9`.
- GCC and Clang Portable Core CI passed on that commit.
- Android CI failed on that commit with Kotlin compile errors that are also present on its base commit `087a37981f6b5acc4a9aee5939205d6d953ff157`; the failing Kotlin files have identical blob hashes on main and the WASM branch. The failure is a pre-existing mainline regression and must be repaired separately.

## 9. Save format hardening

A review of the sparse v1 save format found an entity-handle ABA defect: inactive entity generation counters were not serialized. Deserialization reset inactive slots to generation 1, allowing a stale handle to become valid after slot reuse.

The branch now changes the world save format to v2:
- Full fixed slot table is serialized, including inactive generations.
- Slot indices must be unique and in range; generations must be nonzero.
- Active flags are validated; inactive records must contain zero position and velocity.
- Full payload and CRC are checked before world mutation.
- Version-1 sparse saves are rejected, not silently migrated.
- A regression test verifies stale handles remain invalid after save/load and slot reuse.

See `docs/RUN61_ENGINE_FOUNDATION_RESEARCH_AND_HARDENING.md` for the architecture decisions, reference research, performance budgets and next implementation gates.

**Current branch state:** save-v2 changes and the RUN61 research document have been committed after the last successful CI result. New CI runs are required for the latest branch head. PR #50 remains draft and must not be merged until the new GCC, Clang and WASM checks pass and the Android baseline regression is explicitly dispositioned.
