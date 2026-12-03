# Unified Engine Migration and Archive Retirement Plan

Status: active migration plan; not a claim that all archive packages are integrated.

## Objective

Keep one logical engine contract with platform-specific adapters. Reuse proven behavior from `archive-import/` only after its source, ownership, license, dependencies, runtime assumptions, and tests are understood. Do not copy legacy implementations wholesale or create parallel constructors for existing capabilities.

## Canonical subsystem ownership

| Domain | Canonical owner / contract | Required invariants |
|---|---|---|
| Project, settings, build profile | Project manifest + versioned settings schema | Stable IDs, defaults, migrations, validation |
| Scene, hierarchy, gameplay state | Scene graph + deterministic game-state/FSM layer | One owner per entity; bounded hierarchy; explicit lifecycle |
| Simulation, mechanics, physics | Fixed-step simulation adapter | Fixed timestep; bounded catch-up; deterministic update order |
| Rendering, camera, shaders, graphics | Renderer interface + backend adapters | Explicit GPU resource ownership; context-loss recovery; bounded draw/texture budgets |
| Animation, sprites, atlas | Asset metadata + animation runtime | Valid frame bounds; atlas packing limits; no per-frame allocation |
| Audio, BGM, SFX | Audio service + platform output adapter | Bounded voices/queues; explicit focus/pause/route lifecycle; no detached cleanup |
| VFX, particles, effects | Effect scheduler + renderer-owned pools | Hard caps; deterministic degradation; no unbounded spawn |
| Assets, compression, resources | Asset Vault metadata + bounded decode/resource manager | MIME/signature checks; size/dimension limits; hash; ref-counted lifetime |
| Import/export, upload/download | Staged pipeline with validation gates | Path traversal rejection; archive expansion limits; atomic commit/rollback |
| UI, dialogs, panels, scene editor | Editor/UI adapter over canonical project/scene APIs | No duplicate domain state; input routing and lifecycle ownership |
| AI, prompt, agents, network | Versioned capability protocol and bounded job scheduler | Schema validation; timeouts; payload caps; cancellation; retry budget |
| Persistence/cloud save | Versioned serialization and storage adapter | JSON/object validation; integrity hash; safe migrations |

## Archive disposition

Every archive path must be assigned one of these statuses before retirement:

1. **Integrated** — implementation moved behind the canonical interface, with tests and attribution.
2. **Superseded** — equivalent canonical implementation exists; replacement and parity evidence recorded.
3. **Reference-only** — useful algorithm, sample, documentation, or design retained as a documented reference, not linked into runtime.
4. **Rejected** — unsafe, incompatible, unlicensed, incomplete, or redundant; reason and evidence recorded.
5. **Unreviewed** — not eligible for deletion.

Repeated hashes are evidence of identical content, not proof that all paths have identical ownership or provenance. Keep original archive snapshots until every path is classified and the deletion gate passes.

## Mandatory import and deletion gates

- Inventory all paths, file types, sizes, hashes, licenses, build systems, and dependency manifests.
- Detect archive bombs, path traversal, symlinks, nested archives, oversized files, malformed metadata, and decompression overflow.
- Review source and binary provenance; do not ship APKs or opaque binaries without signature, license, and reproducibility checks.
- Assign one canonical owner for each capability; reject duplicate constructors and parallel state owners.
- Port behavior in small commits with API contracts and regression tests.
- Run static checks, unit tests, integration tests, format/import fuzz tests, and release builds.
- Verify runtime lifecycle: pause/resume, context loss, cancellation, process death, storage pressure, audio route changes, and network failures.
- Verify target low-end device budgets with measurements; do not infer ANR/OOM/thermal safety from compilation alone.
- Delete `archive-import/` only when no active build, test, tool, or documentation dependency points to it; all paths are classified; parity tests pass; provenance is preserved elsewhere; and a rollback tag/backup exists.

## Recommended migration order

1. **Safety and ownership:** archive inventory, dependency graph, duplicate constructor map, import/export security, lifecycle ownership.
2. **Core runtime:** fixed-step clock, scene graph/entity identity, game state, input, resource manager.
3. **Assets and rendering:** sprite/atlas pipeline, image/audio decode queues, renderer interfaces, camera and shader lifecycle.
4. **Gameplay systems:** physics, collision, animation, mechanics, scene transitions, loading and save state.
5. **Audio and effects:** bounded audio mixer, BGM/SFX routing, particle/VFX pools, deterministic quality fallback.
6. **Editor and interchange:** scene editor, panels/dialogs/settings, project import/export, upload/download, compression.
7. **AI and workflow:** prompt-to-GDD/assets/code/QA handoff, protocol validation, bounded agent/network jobs, reproducible build.
8. **Retirement:** remove superseded paths only after all deletion gates pass.

## Low-resource runtime guardrails

Treat these as project targets to measure, not guarantees: 30 Hz simulation; no allocation in hot loops; bounded entities, jobs, voices, particles, and decode queues; no blocking I/O on render/UI threads; explicit cancellation and release; graceful quality scaling; bounded memory and texture dimensions. Device-specific profiling is required before declaring compliance.

## External engineering references

- Godot architecture separates Scene, Server, and Drivers/platform interfaces; use this as a layering reference, not a mandate to copy Godot internals: https://docs.godotengine.org/en/latest/engine_details/architecture/godot_architecture_diagram.html
- Android AudioTrack distinguishes static short-sound playback from streaming generated/long-form audio and documents low-latency buffer tuning and underrun monitoring: https://developer.android.com/reference/android/media/AudioTrack
- Khronos glTF 2.0 is an API-neutral runtime delivery format for scene nodes, meshes, materials, textures, cameras, and animation: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Web Audio AudioWorklet moves custom audio processing to a separate audio rendering thread: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet

## Current branch status

The archive audit and initial Android audio lifecycle hardening are on `integration/archive-import-unification-audit` in PR #46. This plan does not imply that all archive content is already ported. The PR must pass CI and review before merge. Physical-device audio, thermal, memory, and frame-time validation remain outstanding.
