# Archive Import Integration Audit

**Audit date:** 3 December 2026  
**Source:** `archive-import/` on `main`  
**Target branch:** `integration/archive-import-unification-audit`  
**Decision:** preserve all imported source snapshots; integrate only through reviewed adapters and contracts. PR #46 was merged into `main` as `1f144403dc8fd40600eb0afe3d7357e0332bbfb8`; Android and Portable Core CI both passed on the PR head. This merge adds audit/contracts, manifest diagnostics, bounded fixed-step/RLE primitives and interim Android audio voice-lifecycle hardening. It does not mean all archive packages have been ported.

## Executive result

The archive import is already committed to the repository. This pass does not duplicate the imported directories or remove historical snapshots. The checked `archive-import/MANIFEST.json` declares 25 archive records, `total_files: 2,523`, `total_uncompressed_bytes: 184,147,443`, a 2 GiB total limit, a 90 MiB per-file limit and a 100,000-file limit. A fresh recursive Git tree inspection of `main` reports 2,750 paths under `archive-import/`: 2,125 blob files and 625 directories, totaling 184,471,822 bytes by Git tree blob sizes. The manifest's per-archive `files` values sum to 2,151, not 2,523, and the Git tree byte total differs from the manifest total by 324,379 bytes. These count/size discrepancies are an unresolved integrity issue: do not regenerate or delete the manifest/archive based on either number until nested ZIP handling, duplicate paths, and tree-vs-manifest coverage are reconciled.

A SHA-256 comparison of manifest entries finds 325 groups with repeated content and 1,171 additional duplicate paths. This is evidence for a deduplication review, not permission to delete files. Several duplicates represent different package roles or historical snapshots. Git already stores identical blob objects efficiently; removing paths may break packaging, provenance or external references without reducing Git object storage proportionally.

## Inventory

Top-level archive projects and their roles:

| Archive folder | Primary role | Integration disposition |
|---|---|---|
| `3sisters` | Binary image/game asset | Asset Vault candidate; inspect format, dimensions, license and provenance before runtime use |
| `50-haunted-sundanese-traditional-house` | FBX/OBJ/MTL, textures, Blender source | Asset import pipeline candidate; normalize material paths and validate mesh/texture budgets |
| `LowApp-AIDE-Template` | Lightweight Android Java scaffold | Reference only; do not add a second app lifecycle or network/storage singleton |
| `OmniDevStudio` | Legacy Android editor UI | UX reference only; preserve existing Studio UI as source of truth |
| `SketchwarePro_Engine_v1.0.0` | Java scene/entity/component engine | Reference only; overlap with current simulation, scene hierarchy and resource services |
| `T3D-Engine-itelA70-LowRAM-Release-APK` | APK and Sketchware source package | Quarantine as release evidence; verify signature, checksum, dependency and physical-device behavior before distribution |
| `WASM_Engine_v8_Ultimate` | Java/WASM-oriented editor/runtime snapshot | Research reference; WASM build and browser compatibility not established by folder presence |
| `aetherfall-itel-a70-optimized` | Game/web workspace and agent references | Selective gameplay, low-resource and QA reference; audit auth, generated code and external service assumptions |
| `engine_core_stage1` | Java/GLES2 fixed loop, sprite batch, RLE/PAK, world | Strong technical reference; individual implementation defects must be fixed and tested before reuse |
| `grok-workspace-1`, `grok-workspace-2`, `workspace` | Web Studio/workspace snapshots | Compare by content and provenance; no blind overlay or canonical-path assumption |
| `mungil-ai-game-platform-prototype` | Prompt-to-game prototype and agent kit baseline | Prompt/planner reference; compare contracts with current generator before porting |
| `mungil-android-run14-scaffold` | Android WebView/PWA wrapper and Studio assets | Cross-platform adapter reference; do not replace current native app or canonical web workspace |
| `mungil-engine-run14-final` | RUN14 source, runtime, Studio and research | High-value reference for atlas, animation, particles, audio, glTF preflight, export and task scheduling; validate each feature against its stated limits |
| `mungil-studio-run14-pwa` | PWA/runtime duplicate | Reuse shared source only after canonical ownership is established; do not ship duplicate runtime bundles |
| `mungil-ultimate-agent-kit` | Agent roles, audit/repair skills and prompts | Candidate development tooling; review shell installers and instruction trust boundaries |
| `untitled (1)` | Large Android/native project snapshot | Historical source; identify overlap and ownership before extracting modules |

The manifest also contains nested packages and attachments. The table is a project-level map, not a claim that every file has been individually reviewed or licensed.

## Concrete source findings

### Legacy CoreEngine

The archived Sketchware `CoreEngine.java` has several defects that make direct integration unsafe:

- `doFrame()` computes elapsed time after assigning `lastFrameTime = now`, then reconstructs elapsed time from the already-computed delta; this makes frame pacing logic ineffective.
- It sleeps inside the Choreographer callback, which can block the UI/frame callback thread.
- `update()` advances the fixed accumulator and then calls `currentScene.update(dt)` again, so simulation can be advanced twice in one rendered frame.
- `renderFPS()` constructs a new `Paint` on every render when the FPS overlay is enabled.
- The singleton retains a `SurfaceView` reference and prevents clean multi-instance initialization; surface/context recreation and lifecycle ownership need a dedicated contract.

Disposition: do not copy this class into the active runtime. Keep only reviewed concepts and regression tests.

### engine_core_stage1

The archived `FixedLoop` has a useful accumulator design, a delta clamp, a maximum update count and an overload counter. Before adoption it needs constructor validation for `hz > 0` and `maxSteps > 0`, explicit overflow-safe accumulation, defined pause/resume reset behavior, and deterministic tests for negative/large time deltas and overload recovery.

The archived `SpriteBatch` preallocates vertex/index buffers and batches up to 512 sprites. It is a useful GLES2 reference, not proof of compatibility with the current Compose renderer or portable C99 core. GL resource recreation, shader failure, texture ownership, batch-state changes, clipping, and context loss require tests on target GPUs.

The archived `Rle.decode()` indexes arrays using caller-supplied offsets and lengths and computes end/limit with integer addition. It needs null/range checks and overflow-safe subtraction-based validation before array access. Do not substitute it for the hardened MPAK7 import path.

### RUN14 Web/Studio snapshot

The archived RUN14 notes report a 2D/2.5D preview renderer, bounded sprite batching, atlas/animation support, bounded particles, WebAudio limits, glTF structural preflight and a playable HTML5 vertical slice. The notes explicitly state that this is not a full perspective 3D/PBR engine and that physical-device verification remains outstanding.

Disposition: use its interfaces and test cases as candidates for the separate Web/Studio source stream. Do not silently claim those features exist in the Android/native runtime.

### APK and device claims

The archived compatibility note describes an APK for the itel A70 and claims broad Android/ABI compatibility. It also mentions `largeHeap="true"`. These statements are not independently verified by source inventory. `largeHeap` is not a substitute for bounded allocations or resource lifecycle control. Two APK paths in the manifest have identical content hashes; retain both until package references and release provenance are resolved.

## Integration map

| Domain | Existing owner / boundary | Candidate archive contribution | Gate before integration |
|---|---|---|---|
| Architecture/runtime | Kotlin Android app; independent C99 portable core; separate Web/Studio workspace | RUN14 and stage1 designs | No cross-runtime ownership without ABI, lifecycle, threading and serialization contract |
| Game loop/state | Existing Kotlin simulation; portable runtime separate | FixedLoop accumulator | Deterministic clock, single update owner, bounded catch-up, pause/resume tests |
| Scene/entity/hierarchy | Existing SceneHierarchy and simulation models | World/Scene/Entity/Component concepts | One canonical entity ID, parent graph, transform and lifecycle owner |
| Physics/collision | Existing Kotlin physics and C99 AABB core | Vector/shape and collision references | Finite values, broad-phase bounds, deterministic collision tests |
| Rendering/graphics | Existing Android renderer and independent web renderer | GLES2 SpriteBatch, atlas and WebGL2 patterns | GL context ownership, shader validation, batch caps, GPU tests |
| Assets/resources | Existing Asset Manager and bounded cache | PAK, atlas, glTF and model assets | Hash/provenance, license, MIME/type, size, decode and eviction budget |
| Audio/BGM/SFX | Existing SoundEngine | Tracker, mixer/bus and WebAudio patterns | One bounded mixer/track lifecycle; no per-effect unbounded AudioTrack creation |
| AI/generation | Existing local AI/MCP and prompt pipeline | Agent kit, task scheduler and workspace planning | Typed protocol envelope, capability allowlist, timeouts, cancellation, output bounds |
| VFX/particles/shaders/camera | Existing art/generator/editor surfaces | RUN14 particle, shader, camera and animation references | Fixed capacity, deterministic seed, quality tiers and GPU/thermal budgets |
| Import/export/compression | Existing SaveImportGuard, MPAK7 and SAF export | PAK/RLE and glTF preflight | Path traversal, decompression bomb, CRC/hash, schema version, atomic writes |
| Network/I/O | Existing provider URL and request validation | LowApp HTTP/network references | HTTPS by default, redirect policy, host validation, timeouts and byte caps |
| UI/editor | Existing Compose Studio and separate Web Studio | OmniDevStudio, WASM and PWA snapshots | Do not duplicate navigation, project state or editor ownership |

## Required integration sequence

1. Preserve the archive and verify manifest integrity.
2. Generate an automated inventory with paths, file types, byte sizes, SHA-256, duplicate groups and provenance.
3. Assign each candidate a disposition: `adopt`, `adapt`, `reference`, `quarantine` or `reject`.
4. Define one owner per capability and explicit interfaces between Android, C99 and Web/Studio.
5. Port only one vertical slice at a time behind adapters and feature flags.
6. Add regression/property/fuzz tests before replacing existing implementations.
7. Run Android JVM tests, debug/release assembly, GCC/Clang sanitizers, browser tests and import/export fixtures as applicable.
8. Run physical-device profiling for FPS, frame time, CPU/GPU, heap, allocations, battery and thermal throttling.
9. Remove legacy paths only after call-site, serialization, asset, build, migration and rollback checks pass.

## Hard acceptance gates

- No unbounded archive entry count, decompressed byte count, nesting depth, image dimensions, audio duration, particle count, entity count or task queue.
- No unsafe extraction paths, symlink escapes, duplicate-ID ambiguity, non-finite physics values or untrusted executable asset scripts.
- No render-thread sleeps, blocking network/filesystem calls in frame callbacks, or simulation updates owned by multiple loops.
- No allocation-heavy hot loops where preallocation or bounded pools are appropriate; measure before making zero-GC claims.
- Every resource has one owner and explicit acquire/release behavior across pause, stop, scene switch and context loss.
- Save formats and public C ABI changes require versioned fixtures and migration tests.
- CI must fail closed for malformed contracts, security failures and exceeded resource budgets.

## Explicit non-claims

This audit does not claim all 2,150 manifest entries were individually code-reviewed, all licenses are cleared, the archived APK is safe to distribute, the Web/Studio workspace is mirrored in this repository, the browser export is production-ready, or itel A70 performance has been physically verified. No source snapshot or unique asset package has been deleted or moved. Nine exact duplicate paths were retired in RUN64; their canonical copies and SHA-256 provenance remain.


## Follow-up manifest reconciliation and cleanup (RUN64)

The original manifest count of 2,523 was inflated because the RUN41 extractor incremented its file counter before filtering ZIP directory entries. The extractor now excludes directory records from file and byte accounting, with a dedicated regression test. The corrected materialized manifest contains 2,150 entries totaling 184,147,441 bytes across 25 archive records.

The Git tree contains 2,124 materialized files under `archive-import/`. The difference is fully explained in the manifest:
- 7 nested ZIP members are marked `kind: nested_archive`; each is accepted as absent only when a child archive record exists at the exact source path and its `archive_sha256` matches the parent member's SHA-256.
- 19 `.log` members are marked `kind: ignored_artifact` with the exact `repository .gitignore (*.log)` omission reason.
- One 2-byte nested `.gitignore` had no corresponding Git blob, path history, or duplicate content in inspected branches. Its path, source archive, size and SHA-256 are preserved in `docs/ARCHIVE_IMPORT_OMISSIONS_RUN64.json`; its content was not reconstructed. It is excluded from the materialized manifest and remains an explicit unrecovered provenance gap.

The read-only validator at `scripts/validate_archive_manifest.py` reports verified intentional omissions, symlinks, per-archive count drift, missing/extra paths, invalid paths, size mismatches and SHA-256 mismatches. Android CI now runs the Python unit tests and `python3 scripts/validate_archive_manifest.py --strict` before Gradle tests and APK builds. Strict validation covers the committed archive snapshot; it does not establish that every archive package has been integrated into the runtime.

**Retirement decision:** archive packages and source snapshots remain preserved. Do not delete an archive project merely because it is old or has duplicate hashes. Remove a path only after its exact implementation/asset replacement, license, dependency references, packaging role, and regression evidence are recorded. The 2-byte omission remains recoverable only from the original source archive outside this repository; it is not treated as integrated.


### Verified duplicate retirement (RUN64)

Nine exact duplicate paths were removed after confirming matching SHA-256 and size, a retained canonical path, and no remaining text references to the removed path. The detailed deletion ledger is `docs/REPOSITORY_DEDUPLICATION_RUN64.json`. Model textures duplicated across FBX/OBJ/Texturizer material folders, Android launcher aliases, identical audio tracks referenced by code, and other path-sensitive resources were deliberately retained.
