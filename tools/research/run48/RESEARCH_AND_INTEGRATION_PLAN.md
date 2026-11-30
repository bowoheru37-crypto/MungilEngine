# RUN48 — Research, Repository Curation & Integration Plan

Date: 2026-11-30  
Repository: `bowoheru37-crypto/MungilEngine`  
Branch: `feature/run48-research-curation-integration`  
Parent: `feature/run47-visual-engine-research-integration`

## Status and evidence boundary

This document records a research and engineering plan, not a claim that 315 repositories have been cloned, built, audited, or integrated. The target matrix is 21 domains × (10 broadly recommended candidates + 5 unusual/specialist candidates) = 315 candidate slots. A slot is not accepted until repository identity, maintenance activity, license, security posture, buildability, dependency footprint, and Android integration cost have been checked.

The connected GitHub interface can inspect and edit files and search repository metadata, but this execution environment does not expose a general-purpose local `git clone`, ZIP download/extraction, Gradle build, emulator, Android Studio profiler, or device test runner. Therefore external clones, archive extraction, build/test results, and runtime profiling remain **not executed**. The RUN47 acquisition scripts are committed as reproducible local tooling, not as proof of completed acquisition.

## Curation rules

Score each candidate from 0–5 in each dimension; retain the score and evidence URL in the inventory:
- Functional fit: directly solves a Mungil feature rather than being a broad framework.
- Maintenance: recent meaningful commits/releases, responsive issue handling, non-archived state.
- License: explicit SPDX license compatible with the intended use; review asset/data licenses separately.
- Footprint: source size, binary size, transitive dependencies, native toolchain, runtime allocations.
- Portability: Kotlin/JVM/Android compatibility or a small algorithm that can be reimplemented.
- Security: release provenance, dependency hygiene, no unsafe build scripts or opaque binaries.
- Test quality: unit/property/fuzz/golden tests and reproducible benchmarks.
- Integration cost: adapters and data conversion rather than a second competing engine/runtime.

Reject or quarantine: no license, unclear ownership, abandoned or archived source, unbounded resource use, binary-only distribution, GPL/AGPL code without an explicit licensing decision, and code that requires importing an entire heavyweight engine for one feature. A permissive code license does not automatically license sample art, fonts, audio, motion-capture data, or demo assets.

## 21-domain search matrix

For every domain, collect at least 10 high-fit candidates and 5 genuinely unusual candidates. Use GitHub repository search with language/topic filters, then verify each candidate from its canonical repository, license file, release/commit history, and build instructions. Search terms below are query seeds, not a ranking.

| Domain | Core search terms | Specialist / unusual search terms | Preferred Mungil extraction |
|---|---|---|---|
| Sprite | sprite renderer, 2D sprite animation, sprite batching | pixel-art matrix, palette cycling, signed-distance sprite | data model, batch ordering, UV math |
| Tile | tilemap editor, TMX/TSX importer, chunked tilemap | autotile bitmask, infinite map, sparse tile storage | chunk format, import validation |
| Atlas | texture atlas packer, rectangle bin packing | rotation-aware packing, skyline/guillotine, deterministic atlas | packing algorithm, metadata format |
| Rig | 2D skeletal animation, bone rig editor | mesh deformation, IK solver, constraint graph | transforms, hierarchy validation |\n| Animation | sprite animation, animation state machine, keyframe interpolation | curve compression, animation blending, deterministic fixed-step playback | immutable frame/curve metadata and cached pose evaluation |
| Spine | Spine runtime, skeletal animation runtime | animation mixing, curve compression, attachment resolver | format adapter only after license review |
| Movie | video timeline editor, media timeline | proxy editing, frame-accurate timeline, waveform cache | offline authoring/export concepts; not runtime |
| Film | color management, OpenTimelineIO, media interchange | OCIO transforms, timecode rational arithmetic | metadata/timebase only |
| CGI | procedural rendering, offline renderer, 3D scene graph | path tracing, differentiable rendering, USD scene composition | authoring/import concepts, avoid renderer dependency |
| Cutscene | cutscene sequencer, dialogue timeline, game cinematic | branching timeline, deterministic event tracks | data-driven track model |
| VFX | compositor, visual effects graph, node compositor | sparse volume, signed distance fields, vector fields | compact graph schema / math |
| Shader | shader graph, material graph, GLSL editor | node compiler, shader reflection, SPIR-V validation | constrained graph compiler, no runtime compiler on UI thread |
| Camera | 2D camera controller, camera smoothing | dead-zone camera, rail camera, split-screen framing | pure math and deterministic tests |
| Mocap | motion capture retargeting, BVH parser | pose estimation, markerless tracking, retarget constraints | import/retarget offline; do not ship ML models by default |
| Particle | particle system, GPU particles | fixed-capacity pools, deterministic particles, flow fields | bounded CPU pool first |
| Nature | procedural terrain, biome generator | erosion, cellular automata, L-systems, cave generation | seeded procedural algorithms |
| Physics | 2D physics engine, collision detection | broadphase grids, continuous collision, fixed-point physics | small tested algorithms; avoid duplicate engine |
| Mechanics | gameplay ability system, event system | rule engines, behavior trees, deterministic simulation | data-driven mechanics and event contracts |
| Engine | lightweight 2D engine, Kotlin game engine | minimal ECS, tiny runtime, headless simulation | patterns and benchmarks, not full engine import |
| Design | level editor, scene editor, visual design tool | constraint-based layout, graph editor, parametric design | editor UX/data interchange |
| Constructor | no-code game creator, visual programming | block language, node graph, rule composer | schema/UX ideas; keep generated output compact |
| Compiler / VM | bytecode VM, interpreter, scripting language | register VM, verified bytecode, compact AST interpreter | bounded instruction set, verifier, execution budget |

## Public repository seed set (not yet fully vetted)

These are discovery seeds surfaced during the initial pass. They are not a “top 10” ranking and are not permission to copy code. Verify each exact repository and its license before use.

| Repository | Why inspect | Caution |
|---|---|---|
| [4ian/GDevelop](https://github.com/4ian/GDevelop) | event-sheet/no-code authoring concepts | large project; extract ideas and schemas only |
| [google/blockly](https://github.com/google/blockly) | visual block editor and generator architecture | editor-focused; not a runtime dependency |
| [blender/blender](https://github.com/blender/blender) | procedural authoring, animation, node graphs | large GPL project; do not import code without legal review |
| [FFmpeg/FFmpeg](https://github.com/FFmpeg/FFmpeg) | media format knowledge and robust codec architecture | LGPL/GPL configuration and codec patents require review; keep out of core runtime |
| [AcademySoftwareFoundation/OpenColorIO](https://github.com/AcademySoftwareFoundation/OpenColorIO) | color pipeline concepts | native dependency too large for default mobile runtime |
| [AcademySoftwareFoundation/OpenImageIO](https://github.com/AcademySoftwareFoundation/OpenImageIO) | image IO and metadata practices | heavyweight native toolchain |
| [AcademySoftwareFoundation/OpenTimelineIO](https://github.com/AcademySoftwareFoundation/OpenTimelineIO) | timeline interchange model | Python-centric; adapt data concepts |
| [AcademySoftwareFoundation/OpenVDB](https://github.com/AcademySoftwareFoundation/openvdb) | sparse volumetric data structures | heavyweight native dependency |
| [EsotericSoftware/spine-runtimes](https://github.com/EsotericSoftware/spine-runtimes) | skeletal animation runtime patterns | license/terms require explicit review |
| [kestrelm/Creature_Godot](https://github.com/kestrelm/Creature_Godot) | deformation/skeletal animation concepts | verify maintenance and license |
| [avianphysics/avian](https://github.com/avianphysics/avian) | modern physics architecture | Rust ecosystem; adapt concepts only |
| [DanielChappuis/reactphysics3d](https://github.com/DanielChappuis/reactphysics3d) | collision and physics algorithms | C++; do not add as a mobile dependency without benchmarks |
| [dyn4j/dyn4j](https://github.com/dyn4j/dyn4j) | JVM physics reference | compare footprint and API complexity |
| [neilmendoza/ofxGpuParticles](https://github.com/neilmendoza/ofxGpuParticles) | GPU particle techniques | OpenFrameworks/native dependency |
| [djeedai/bevy_hanabi](https://github.com/djeedai/bevy_hanabi) | data-driven particle effect design | Rust/Bevy; schema and algorithm reference |
| [kikito/gamera](https://github.com/kikito/gamera) | camera abstraction and bounds | Lua; small conceptual reference |
| [minigdx/tiny](https://github.com/minigdx/tiny) | lightweight Kotlin game engine patterns | inspect maturity and API compatibility |
| [4ian/GDevelop](https://github.com/4ian/GDevelop) | game constructor and event sheet | duplicate seed for one repo only; count once |
| [PhaestusFox/bevy_sprite_animation](https://github.com/PhaestusFox/bevy_sprite_animation) | sprite animation data flow | Bevy/Rust-specific |
| [batiste/sprite.js](https://github.com/batiste/sprite.js) | sprite animation abstraction | verify maintenance |
| [mi-sts/godot_tiled_importer](https://github.com/mi-sts/godot_tiled_importer) | Tiled map import reference | Godot-specific |
| [eilara/Games-TMX-Parser](https://github.com/eilara/Games-TMX-Parser) | TMX parsing | verify parser safety and license |
| [7ururu/AtlasCreator](https://github.com/7ururu/AtlasCreator) | atlas authoring | verify maintenance |
| [corundumengine/spritepacker](https://github.com/corundumengine/spritepacker) | sprite packing | verify maintenance |
| [Guy-Shalev/terrain-generator](https://github.com/Guy-Shalev/terrain-generator) | procedural terrain ideas | inspect output determinism |
| [google/blockly](https://github.com/google/blockly) | visual programming | duplicate seed for one repo only; count once |

## Reference-backed engineering constraints

### Memory, GC, and bitmap ownership
- Treat compressed file size and decoded pixel memory as different quantities. Estimate raster memory as width × height × bytes-per-pixel; bound decode dimensions before allocation.
- Reuse immutable image buffers and bounded pools where appropriate; avoid duplicate loaders/caches and unbounded parallel decode jobs.
- Track native/GPU bitmap memory, not just JVM heap. Java GC alone is not a sufficient release strategy for graphics resources.
- Release resources on lifecycle exit and memory pressure. Profile native heap, graphics buffers, allocation churn, and retained objects.
- Use a single image-loading/decode policy. Do not add Coil/Glide solely to mask an unbounded asset manager; compare existing dependencies first.

References: Android Developers — [Optimize bitmap memory](https://developer.android.com/topic/performance/memory/bitmaps), [Bitmaps and memory](https://developer.android.com/topic/performance/memory/guide/bitmaps), [Bitmap memory usage](https://developer.android.com/topic/performance/issues/bitmap-memory-usage), [Manage app memory](https://developer.android.com/topic/performance/memory/manage-app-memory).

### Supply chain and license governance
- Keep an inventory of direct and transitive dependencies, version, license, source URL, and reason for inclusion.
- Generate and review an SPDX SBOM for releases; pin versions and verify source provenance.
- Keep imported source snapshots isolated, with license notices and attribution preserved. Never flatten or delete upstream history.
- Treat repository license, bundled assets, fonts, sample data, and generated output as separate review items.

Reference: GitHub Docs — [Exporting a repository SBOM](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/establish-provenance-and-integrity/export-dependencies-as-sbom).

## Mungil integration decisions (provisional)

1. Keep the default runtime Kotlin/JVM + Android framework, minSdk 24, and current Compose UI. Avoid a second engine framework.
2. Add capabilities behind small interfaces and data formats; import tools remain optional and editor-only.
3. Prefer algorithm extraction or clean-room reimplementation over copying entire repositories.
4. Do not bundle video codecs, offline renderers, mocap models, OpenVDB, Blender, FFmpeg, or large editor stacks into the default APK.
5. Keep shader compilation, archive scanning, image decoding, file IO, and import validation off the main/UI thread; use bounded workers and cancellation.
6. Use fixed timestep simulation with a capped catch-up budget; avoid per-frame allocations and unbounded event queues.
7. Make caches byte-budgeted and observable; include explicit release paths for Bitmap, Canvas-backed resources, codecs, streams, and GPU handles.
8. Keep imports deterministic: canonical paths, size/count/depth limits, duplicate detection, decompression-ratio limits, cancellation, and rollback on failure.

## Current source review notes

- RUN47's `AssetManager` is metadata-only. Its byte counts model logical asset sizes; it does not own Bitmap, file descriptor, decoder, or GPU resources. Do not report it as a complete native-memory leak fix.
- `unloadUnused()` currently unloads every loaded non-pinned non-shared level asset with refCount ≤ 1. This behavior needs a clearer ownership contract before connecting it to real asset handles.
- `registerGeneratedAsset()` is idempotent by ID but currently preserves the first asset metadata on duplicate ID. Define whether duplicate ID means update, no-op, or error; tests should assert the selected contract.
- The RUN47 ZIP extractor has safety limits and traversal checks. Its failure path can leave a partially extracted destination directory; add rollback/cleanup and test with malformed archives before using it at scale.
- The RUN47 acquisition script is a local runner, not executed in this environment. Verify its output layout, duplicate ZIP basenames, disk budget, cancellation, and repository ref pinning before batch acquisition.

## Required gates before merging

- [ ] Complete 315-slot repository matrix with canonical URLs, default branch/commit SHA, stars/forks, last update, license, languages, size, release state, and fit score.
- [ ] Review all licenses and bundled media/data separately.
- [ ] Acquire only accepted repositories; pin commit SHA; record origin and provenance.
- [ ] Safely extract every ZIP into a namespaced destination; validate rollback, duplicate paths, symlinks, zip bombs, and nested archives.
- [ ] Run Gradle unit tests, lint, static analysis, dependency checks, release build, and APK/AAB size comparison.
- [ ] Run deterministic/fuzz tests for importers, parsers, bytecode verifier, atlas packer, and tilemap loader.
- [ ] Profile representative low-RAM Android devices: startup, p50/p95/p99 frame time, allocations/frame, GC pauses, native heap, graphics memory, OOM/ANR, battery and thermal behavior.
- [ ] Compare baseline and candidate results; reject changes that improve features but regress startup, APK size, memory ceiling, or frame-time tails.
- [ ] Record every action, commit, test command, result, and known limitation in `HISTORY.md`.

## Next execution sequence

1. Finish the candidate inventory with reproducible GitHub searches and repository metadata.
2. Add license/provenance/SBOM checks and pin all accepted commit SHAs.
3. Fix ZIP extraction rollback and add adversarial tests.
4. Clarify asset ownership/ref-count semantics; replace metadata-only claims with real resource-handle tests before integrating actual bitmaps.
5. Build/run tests and profile on-device in a network-enabled Android workspace.
6. Integrate only small, measured algorithms; keep heavyweight tools outside the shipped runtime.
