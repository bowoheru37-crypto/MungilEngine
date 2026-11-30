# RUN46 — Visual / Cinematic / Simulation Repository Research

Status: branch bootstrap and discovery started; acquisition and code audit are NOT complete.

Target repository: https://github.com/bowoheru37-crypto/MungilEngine
Base: main
Branch: feature/run46-visual-content-repository-research

## Scope

The request covers 21 categories, with a target of 10 high-value repositories plus 5 unusually distinctive repositories per category (315 targets total):

1. Sprite
2. Tile / tilemap / tileset
3. Texture atlas / packing
4. Rigging
5. Spine-compatible skeletal animation
6. Animation systems
7. Movie / video pipeline
8. Film / editing / compositing
9. CGI / 3D rendering
10. Cutscene / cinematic sequencing
11. VFX
12. Shader / shader graph
13. Camera systems
14. Motion capture / retargeting
15. Particle systems
16. Procedural nature
17. Physics
18. Gameplay mechanics
19. Game engines
20. Game design tools
21. Visual constructors / no-code builders

The 5 unusual picks are to be selected per category based on a genuinely distinct algorithm, architecture, interaction model, compact implementation, procedural technique, or useful cross-domain capability—not merely low popularity.

## Initial discovery seeds (not a final top-10 ranking)

| Area | Candidate repositories | Initial assessment |
|---|---|---|
| Sprite / animation | https://github.com/batiste/sprite.js ; https://github.com/PhaestusFox/bevy_sprite_animation ; https://github.com/Shadoworker/LaliaSprite | Inspect small runtimes, sprite timing, state handling |
| Tilemap | https://github.com/mi-sts/godot_tiled_importer ; https://github.com/eilara/Games-TMX-Parser ; https://github.com/98teg/TeggysMapMaker | TMX import/parsing and map authoring |
| Atlas | https://github.com/7ururu/AtlasCreator ; https://github.com/corundumengine/spritepacker ; https://github.com/connorbyard/atlas_packer | Packing heuristics and metadata formats |
| Rigging | https://github.com/jaisurya-dev-art/rigby2d ; https://github.com/zrurf/RigAxis ; https://github.com/CReNET-Games/OrthoRig | 2D rig topology and transform evaluation |
| Spine ecosystem | https://github.com/cyrildiagne/ofxSpine ; https://github.com/DakeWa792/Futile-SpineSprite | Compatibility references only; verify runtime/license/version |
| Shader graph | https://github.com/z3y/Graphlit ; https://github.com/GooTechnologies/shader-graph ; https://github.com/bandinopla/three.js-visual-node-editor | Node graph UX and shader compilation concepts |
| Camera | https://github.com/kikito/gamera ; https://github.com/sempitern0/Easy-Cam-Switch ; https://github.com/ludovicchabant/ue-gameplay-cameras | Small camera math, switching, gameplay camera patterns |
| Motion capture | https://github.com/hmi-utwente/MocapRetargetingTools ; https://github.com/RumblingTurtle/recap ; https://github.com/THU-MAHUA/human-motion-capture | Retargeting and capture workflow; likely desktop-heavy |
| Particles | https://github.com/neilmendoza/ofxGpuParticles ; https://github.com/diharaw/gpu-particle-system ; https://github.com/djeedai/bevy_hanabi | GPU/CPU tradeoffs and bounded particle simulation |
| Nature / procedural worlds | https://github.com/Guy-Shalev/terrain-generator ; https://github.com/Canepaper/MinecraftWorldGenerator ; https://github.com/Shubhayu15/PYVOXEL-Procedural-World | Procedural terrain/world generation; verify candidates individually |
| Physics | https://github.com/avianphysics/avian ; https://github.com/DanielChappuis/reactphysics3d ; https://github.com/dyn4j/dyn4j | Collision/solver architecture; evaluate size and language fit |
| Gameplay mechanics | https://github.com/insideout-andrew/deckbuilder-framework ; https://github.com/m-abdullahabid/Gameplay-Ability-System ; https://github.com/miron/NeonCore | Ability systems and composable game rules |
| Game engines | https://github.com/feather-game-engine/feather ; https://github.com/alex-oren/tiny-engine ; https://github.com/runvyengine/runvy | Small engine architecture candidates |
| CGI / rendering | https://github.com/PedroPLopes1/SSRT ; https://github.com/peepestete-tez/Mental-Ray-Blender | Rendering experiments; inspect maintenance and provenance |
| VFX | https://github.com/Foundry-Nuke-Compositing/.github | Organization metadata only; do not treat as a usable VFX runtime |

Some search categories returned sparse or noisy results. Movie/film, cutscene, and visual constructor require a second targeted discovery pass. Do not promote spam, cracked software, mirrors, forks with no meaningful delta, or repositories with unclear provenance.

## Mandatory screening for every candidate

Record: canonical URL, repository owner/name, default branch, last activity, license/SPDX identifier, archived status, primary language, repository size, dependency count, build/test status, platform support, and whether assets/binaries are checked in.

Reject or quarantine:
- no license / incompatible license until reviewed;
- malware, cracked software, credential harvesting, or suspicious install scripts;
- huge binary/assets payloads when source-only study suffices;
- archived/unmaintained projects unless uniquely valuable as historical reference;
- duplicated forks and copied repositories;
- frameworks requiring paid services, proprietary SDKs, or cloud access for core functionality.

## MUNGIL integration constraints

- Keep MUNGIL lightweight, offline-first, free, and compatible with low-memory Android devices (including Android 5+ target constraints).
- No wholesale upstream repository merges and no automatic dependency adoption.
- Research material belongs outside the production runtime/source path.
- Prefer algorithms and small self-contained implementations over full frameworks.
- Benchmark before/after on representative low-end hardware; measure startup, frame time, allocations, peak memory, APK size, GC pressure, and battery/thermal behavior.
- Require tests and reproducible evidence before claiming a bug fixed or a feature integrated.
- Preserve existing source and ZIP backups unless verified redundant and explicitly approved for deletion.

## Audit checklist

For each imported or adapted component:
- redundant/duplicate files and dependencies;
- bugs, race conditions, invalid states, null-pointer exceptions;
- lag, frame pacing, allocation churn, GC pauses;
- out-of-memory paths, unbounded queues/caches, oversized textures;
- force-close/crash paths, lifecycle leaks, retained references;
- dead/orphaned code and unreachable branches;
- resource ownership, deterministic disposal, context-loss recovery;
- input validation, malformed assets, corrupt ZIP/JSON/XML handling;
- build reproducibility, tests, static analysis, and license notices.

## Current execution boundary

This branch was created through the connected GitHub integration. That integration can search repositories and write text files, but it does not expose a general-purpose `git clone`, bulk ZIP download/extraction, local build/test runner, or binary directory upload operation. Therefore no external repository has yet been cloned, no ZIP has yet been extracted, and no source-code fixes or runtime benchmarks have been performed. Do not represent this research index as completed acquisition or validation.

Next execution environment must have Git + GitHub CLI (or equivalent), network access, disk quota, ZIP tooling, and Android/build toolchains. Acquire repositories into an isolated research cache first; do not commit hundreds of upstream source trees into MUNGIL's production tree. If source snapshots must be versioned, use a separate research artifact repository or reviewed submodules/pinned commits, subject to each license.
