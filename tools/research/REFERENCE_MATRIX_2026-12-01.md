# MUNGIL Engine — Reference Matrix (reviewed 2026-12-01)

This matrix records primary technical references and the MUNGIL subsystem they inform. References are not blanket endorsements to vendor a dependency. Before any source adoption, pin the exact upstream commit, inspect its license and notices, audit transitive dependencies, and measure target-size/runtime cost.

| Area | Primary reference | MUNGIL application | Adoption rule |
|---|---|---|---|
| Collision geometry and broad phase | https://box2d.org/documentation/md_collision.html | AABB semantics, shape casts, contact concepts, dynamic-tree alternatives | Reimplement only minimal required algorithms; benchmark fixed-capacity alternatives first |
| Fixed-step simulation | https://box2d.org/documentation/md_simulation.html | Fixed time step, bounded substeps, broad/narrow-phase sequencing | Keep host clock outside portable core; deterministic tick input |
| Determinism | https://box2d.org/documentation/md_faq.html | Reproducible simulation, stable ordering and tests | Same inputs and same binary is a minimum; cross-platform determinism must be tested separately |
| WebAssembly safety model | https://www.w3.org/TR/wasm-core/ | Sandboxed browser/runtime execution boundary | Imports are capabilities; expose only explicit bounded host functions |
| WASM and one-file packaging | https://emscripten.org/docs/tools_reference/settings_reference.html | Emscripten memory limits and SINGLE_FILE packaging | Pin toolchain; cap memory; verify CSP implications and test actual browsers |
| 3D runtime asset format | https://registry.khronos.org/glTF/ | glTF 2.0/GLB interchange and asset import | Validate version, lengths, offsets, MIME/type and resource limits; keep importer optional |
| Structured project validation | https://json-schema.org/specification | GameSpec/project document validation | Pin JSON Schema 2020-12 dialect and bound nesting, strings, arrays and validation work |
| Browser lifecycle | https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API | Pause or throttle hidden-tab loops/audio and resume safely | Centralize visibility transitions; prevent duplicate RAF loops and stale callbacks |
| File and archive security | https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html | Project import, archive extraction, asset intake | Defense in depth: canonical paths, size/ratio limits, duplicate checks, content validation and quarantine |

## MUNGIL integration principles

1. **Small core, optional modules:** the portable core must remain independent from graphics, audio, filesystem, networking, scripting runtimes and OS APIs.
2. **No unbounded work:** cap entities, commands, bytecode instructions, stack depth, archive entries, expanded bytes, image dimensions, decode time and per-tick collision candidates.
3. **No hidden allocation:** runtime APIs should prefer caller-owned buffers or compile-time capacity; document every allocator boundary.
4. **Deterministic ordering:** stable entity/command/contact ordering; no dependence on pointer addresses, hash iteration order, wall-clock time or platform floating-point behavior.
5. **Validate before mutate:** parse and validate the complete input before committing state; malformed imports must be atomic.
6. **Lifecycle ownership:** every loop, audio stream, renderer resource, worker and callback has one owner and a deterministic teardown path.
7. **Fallbacks are real:** software/Canvas2D paths must be tested, not merely declared; optional GPU/WASM features require runtime capability checks.
8. **Measure before adopting:** compare binary size, cold start, frame-time p50/p95/p99, allocation rate, retained heap, peak memory, GC pauses, CPU time and energy.
9. **Preserve source provenance:** keep research checkouts outside production source; record canonical origin, immutable commit, license, notices, modifications and SHA-256 for copied artifacts.
10. **No unsupported platform claims:** C99/WASM portability does not prove compatibility with a specific browser, phone, console or retro CPU.

## Explicitly unverified

This matrix does not mean that all linked projects have been cloned, audited or approved. It is a source-of-truth list for further technical investigation. No third-party code or asset is added by this document.
