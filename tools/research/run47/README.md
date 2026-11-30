# RUN47 — Visual Engine Research & Integration

**Target:** `bowoheru37-crypto/MungilEngine`  
**Branch:** `feature/run47-visual-engine-research-integration`  
**Baseline:** `main` at branch creation  
**Status:** research scaffolding and integration plan; external cloning, ZIP extraction, source fixes, builds, and benchmarks remain pending.

## 1. Verified MUNGIL baseline

The current README identifies MUNGIL Engine V7 as a native Kotlin + Jetpack Compose Android application. The app module uses Kotlin/JVM 17, Compose, Kotlin serialization, and coroutines. The checked-in `app/build.gradle.kts` specifies `minSdk = 24`, `targetSdk = 36`, release minification and resource shrinking, and no dedicated external game-engine dependency in the module dependency list. Do not describe this baseline as Android 5 support: API 24 is Android 7.0.

Existing feature claims in the README include a 2 MB LRU asset manager, 16×16 pixel and 12×8 tilemap editors, scene/physics inspector, procedural generators, cutscene/terrain tools, shader editor, bytecode VM, no-code event sheet, validators, offline saves, and SAF export. These are feature claims to validate against source and tests, not proof that every path is complete or performant.

## 2. Scope and target

21 categories × (10 strong primary references + 5 distinct/experimental references) = **315 candidate repositories**.

Categories:
1. Sprite rendering and animation
2. Tilemaps, tilesets and TMX/JSON map import
3. Texture atlases and packing
4. 2D/3D rigging and skeletal deformation
5. Spine-compatible runtimes and alternative skeletal formats
6. Animation timelines, curves and state machines
7. Movie/video generation and editing pipelines
8. Film compositing and post-production
9. CGI, mesh and 3D rendering
10. Cutscene and cinematic sequencing
11. VFX and compositing graphs
12. Shader languages, shader graphs and materials
13. Camera controllers and camera math
14. Motion capture and retargeting
15. CPU/GPU particle systems
16. Procedural nature, vegetation and terrain
17. Physics, collision and constraints
18. Gameplay mechanics, ability systems and event models
19. Lightweight game engines and runtimes
20. Game design, level design and editor tooling
21. Visual constructors and no-code builders

**Important:** GitHub search ranking is discovery, not a quality ranking. Each category needs 10 primary picks and 5 genuinely unusual picks. Do not pad categories with low-quality search noise or duplicate forks merely to reach 315. If fewer than 15 credible candidates survive screening, record the shortfall and continue discovery.

## 3. Search query recommendations

Use these as query seeds; add language/platform filters and exclude copied forks where useful.

| Category | Search phrase |
|---|---|
| Sprite | `sprite renderer animation batching atlas runtime 2D` |
| Tile | `tilemap tileset editor TMX parser chunk streaming` |
| Atlas | `texture atlas packer MaxRects skyline rotation trim` |
| Rig | `2D skeletal rig bone mesh skinning inverse kinematics` |
| Spine | `Spine runtime skeletal animation parser alternative format` |
| Animation | `animation timeline keyframe curve interpolation state machine` |
| Movie | `open source video editor timeline rendering FFmpeg pipeline` |
| Film | `open source compositing node graph color grading VFX` |
| CGI | `real time renderer rasterization path tracing mesh pipeline` |
| Cutscene | `game cinematic sequencer timeline dialogue camera tracks` |
| VFX | `realtime VFX graph particles trails decals compositing` |
| Shader | `shader graph GLSL WGSL node editor material compiler` |
| Camera | `2D 3D camera controller follow deadzone shake smoothing` |
| Mocap | `motion capture retargeting BVH FBX pose estimation` |
| Particle | `CPU GPU particle system fixed timestep pooling compute shader` |
| Nature | `procedural vegetation terrain biome L-system erosion` |
| Physics | `2D physics engine broadphase SAT GJK impulse solver` |
| Mechanics | `gameplay ability system event bus deterministic state machine` |
| Engine | `lightweight game engine Android Kotlin low memory runtime` |
| Design | `game level editor scene graph visual scripting tool` |
| Constructor | `open source no-code game creator visual event sheet export` |

## 4. Initial discovery seeds

These are candidates from the first two discovery passes and earlier RUN46 notes. They are **not** yet approved for cloning or integration. Forks, archives, size, license, maintenance, language and buildability still need verification.

### Sprite / animation
- https://github.com/batiste/sprite.js
- https://github.com/PhaestusFox/bevy_sprite_animation
- https://github.com/Shadoworker/LaliaSprite
- https://github.com/asankaSovis/Pixel_Graphics_Engine

### Tilemap / atlas
- https://github.com/mi-sts/godot_tiled_importer
- https://github.com/eilara/Games-TMX-Parser
- https://github.com/98teg/TeggysMapMaker
- https://github.com/7ururu/AtlasCreator
- https://github.com/corundumengine/spritepacker
- https://github.com/connorbyard/atlas_packer
- https://github.com/labelle-toolkit/labelle-texpack
- https://github.com/dssutg/tpack

### Rigging / skeletal animation
- https://github.com/jaisurya-dev-art/rigby2d
- https://github.com/zrurf/RigAxis
- https://github.com/CReNET-Games/OrthoRig
- https://github.com/EsotericSoftware/spine-runtimes
- https://github.com/jtakakura/spine_core
- https://github.com/kestrelm/Creature_Godot
- https://github.com/cyrildiagne/ofxSpine

### Shader / camera
- https://github.com/z3y/Graphlit
- https://github.com/GooTechnologies/shader-graph
- https://github.com/bandinopla/three.js-visual-node-editor
- https://github.com/bruce12-glitch/shaderflow
- https://github.com/kikito/gamera
- https://github.com/sempitern0/Easy-Cam-Switch
- https://github.com/ludovicchabant/ue-gameplay-cameras

### Motion capture / particles / procedural worlds
- https://github.com/hmi-utwente/MocapRetargetingTools
- https://github.com/RumblingTurtle/recap
- https://github.com/Larenju-Rai/open-mocap-blender
- https://github.com/neilmendoza/ofxGpuParticles
- https://github.com/diharaw/gpu-particle-system
- https://github.com/djeedai/bevy_hanabi
- https://github.com/Guy-Shalev/terrain-generator
- https://github.com/Canepaper/MinecraftWorldGenerator
- https://github.com/Shubhayu15/PYVOXEL-Procedural-World

### Physics / mechanics / engine / editor
- https://github.com/avianphysics/avian
- https://github.com/DanielChappuis/reactphysics3d
- https://github.com/dyn4j/dyn4j
- https://github.com/insideout-andrew/deckbuilder-framework
- https://github.com/m-abdullahabid/Gameplay-Ability-System
- https://github.com/miron/NeonCore
- https://github.com/feather-game-engine/feather
- https://github.com/alex-oren/tiny-engine
- https://github.com/runvyengine/runvy
- https://github.com/Sparkah/Level-Builder
- https://github.com/ShivamKR12/Level_Editor
- https://github.com/TomaszHalajko/THDEV_LevelDesignEditor
- https://github.com/Sal93Git/Unity-Game-Physics-Engine-with-Pathfinding-and-Map-Generator

### CGI / compositing
- https://github.com/PedroPLopes1/SSRT

The initial search engine returned weak/noisy results for film, movie, cutscene, VFX and no-code constructor. Do not select cracked-software repositories, SEO spam, binary dumps or unclear-provenance mirrors. Continue discovery with exact tool names and known canonical projects before selecting those categories.

## 5. MUNGIL integration strategy

MUNGIL is currently a Kotlin/Compose Android application, not a generic desktop engine. Portability and low-end device behavior outrank feature breadth.

### Adopt as algorithms or small modules
- **Atlas:** metadata parser + deterministic rectangle packing; cap atlas dimensions and page count; preserve padding/extrusion rules.
- **Tilemap:** chunked sparse storage, compact integer tile IDs, layer visibility, bounded undo history, deterministic import validation.
- **Sprite/animation:** immutable frame metadata, fixed-timestep animation clock, interpolation only when required, avoid per-frame object creation.
- **Rigging:** 2D bone hierarchy with cached world transforms; evaluate dirty subtrees only; bounded influence counts; optional IK.
- **Shader:** preset/material graph compiled to a small supported subset; validate graph cycles/types; cache compiled programs; fallback path when GPU feature unsupported.
- **Camera:** pure math controller with dead-zone, damping, bounds, shake envelope and deterministic update; no allocations in render loop.
- **Particles:** pooled fixed-capacity arrays, deterministic seeds, spawn budgets, quality tiers, CPU fallback; GPU path only after device capability and profiling.
- **Physics:** fixed timestep, broadphase before narrowphase, stable iteration caps, sleeping bodies, collision masks; avoid pulling in a large native solver without evidence.
- **Cutscene:** data-driven timeline tracks (camera, sprite, audio cue, dialogue), deterministic playback and skip/restore.
- **Procedural nature:** seeded noise/L-system/grammar generation with chunk budgets and cached outputs; generation must be cancellable.
- **Gameplay mechanics:** data-driven events/actions, bounded queues, explicit lifecycle and deterministic state transitions.
- **Movie/film/CGI/VFX:** keep heavyweight desktop rendering/editing outside the mobile runtime. Import lightweight pre-rendered assets/video only through bounded, validated pipelines.

### Performance and reliability gates
- No unbounded collection, queue, cache, recursion, or decompression.
- Pool only where profiling proves allocation pressure; pools must have hard caps and release semantics.
- Use fixed-step simulation with a maximum catch-up step count to prevent a spiral of death.
- Avoid blocking I/O, parsing, decompression or shader compilation on the UI/render thread.
- Validate dimensions, counts, offsets, indices, path traversal and declared compressed/uncompressed sizes before loading assets.
- Close streams and dispose bitmaps, codecs, GPU resources and lifecycle observers deterministically.
- Handle Android lifecycle pause/resume and graphics-context loss.
- Keep imports cancellable and memory-budgeted; avoid decoding all assets eagerly.
- Add golden tests for parsers, deterministic tests for simulation and property/fuzz tests for malformed files.
- Benchmark cold start, frame-time p50/p95/p99, allocations/frame, GC pauses, peak heap, cache hit rate, battery/thermal and APK/AAB size.

## 6. Acquisition and audit policy

1. Resolve the canonical upstream repository and default branch.
2. Record immutable commit SHA before acquisition.
3. Record SPDX license and preserve LICENSE/NOTICE/COPYING.
4. Reject no-license repositories for code copying; reference-only study requires separate review.
5. Check archive status, activity, release cadence, issue/PR health, language and build/test instructions.
6. Inspect dependency manifests and transitive dependency count.
7. Scan source and install scripts before running them; never execute unknown build scripts with secrets present.
8. Clone source shallowly and without tags first; use sparse checkout when only a module is needed.
9. Do not commit vendored repositories into MUNGIL production source. Keep research cache external or in a separate artifact repository.
10. Extract each ZIP to an isolated per-archive directory with path traversal, symlink, encrypted entry and decompression-bomb protections.
11. Record SHA-256, archive size, expanded size, file count and extraction outcome.
12. Review changes manually, adapt minimal code, add attribution and tests, then benchmark.
13. Keep all source archives and unique artifacts until an explicit retention decision; do not delete user material automatically.

## 7. Current execution status

| Work item | Status |
|---|---|
| RUN47 branch from main | Complete |
| Main README and app Gradle baseline inspected | Complete |
| 21 categories and query seeds documented | Complete |
| Initial discovery candidates recorded | Partial |
| 10 primary + 5 unusual per category (315 vetted) | Pending |
| License, commit SHA, dependency and security screening | Pending |
| External clone / ZIP download / extraction | Blocked by current GitHub connector capabilities |
| Source-level bug fixes | Not started |
| Gradle build, unit tests, Android instrumentation | Not run |
| Device profiling / APK size comparison | Not run |
| Production feature integration | Not started |

The available GitHub integration exposes repository search and text-file writes, but not a general-purpose git clone, arbitrary repository ZIP download, local ZIP extraction, Gradle execution, or binary directory upload. This branch therefore records a reproducible plan and acquisition tooling, not a claim that 315 repositories have already been cloned or repaired.

## 8. External reference guidance
- GitHub REST Contents API: https://docs.github.com/en/rest/repos/contents
- Git Trees API: https://docs.github.com/en/rest/git/trees
- Repository best practices: https://docs.github.com/en/repositories/creating-and-managing-repositories/best-practices-for-repositories
- Repository licensing: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository
- Supply-chain security: https://docs.github.com/en/code-security/concepts/supply-chain-security
- Provenance and SBOM: https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/establish-provenance-and-integrity
- CISA OSS/SBOM practices: https://www.cisa.gov/resources-tools/resources/secure-software-supply-chain
