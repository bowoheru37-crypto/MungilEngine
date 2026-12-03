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

The archive audit and initial Android audio lifecycle hardening from PR #46 have been merged into `main` (merge commit `1f144403dc8fd40600eb0afe3d7357e0332bbfb8`). Android CI and Portable Core CI both passed on the PR head. The merge covers only the audited contracts, manifest diagnostics, bounded fixed-step/RLE adaptations and interim audio lifecycle safeguards; it does not mean all archive content is ported. Physical-device audio, thermal, memory, and frame-time validation remain outstanding. `archive-import/` remains preserved because manifest gaps and per-path dispositions are still unresolved.


## Additional platform and asset references (3 December 2026)

- Android Developers, [Optimize games](https://developer.android.com/games/optimize): use system tracing, frame pacing and memory diagnostics; treat long-session thermal throttling and memory pressure as first-class acceptance tests, not just startup FPS.
- Android Developers, [Slow sessions for games](https://developer.android.com/topic/performance/issues/slow-session): evaluate frame-time stability, display refresh alignment, Android Frame Pacing (Swappy), Vulkan and Android Dynamic Performance Framework (ADPF).
- Android Developers, [Optimize power efficiency](https://developer.android.com/games/optimize/power): observe thermal status and reduce workload quality or frame rate under thermal stress; support Game Mode policy where applicable.
- Khronos, [glTF 2.0 specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html): use glTF/GLB as an interchange boundary for nodes, scenes, transforms, meshes, materials, textures, cameras, skins and animation data. Runtime playback semantics, streaming policy, compression support and memory budgets remain engine responsibilities.
- MDN, [AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet) and [AudioWorkletProcessor](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor): browser-side custom audio processing belongs on the Web Audio rendering thread, not the UI main thread; keep the WebAudio adapter separate from Android AudioTrack ownership.
- Godot, [Architecture overview](https://docs.godotengine.org/en/latest/engine_details/architecture/godot_architecture_diagram.html): reference the separation between scene layer, subsystem servers, platform drivers, core and lifecycle/main loop. Reuse the layering principle only; do not copy Godot implementation or create duplicate MUNGIL subsystem singletons.

### Concrete implications for MUNGIL

1. Add long-session profiling (at least 45–60 minutes on target hardware) alongside cold-start benchmarks; record frame-time percentiles, thermal status, CPU/GPU load, memory, battery and quality-tier transitions.
2. Keep the fixed simulation clock independent of display pacing. Android's render adapter should evaluate Swappy/AGDK frame pacing where compatible; the 30 Hz simulation target must not be implemented by sleeping in a UI/frame callback.
3. Define one canonical glTF import pipeline: bounded container/JSON parsing, extension allowlist, external-resource path policy, buffer/accessor bounds, image dimension limits, skin/joint caps, animation channel validation, then atomic Asset Vault registration. Unsupported extensions must fail or degrade explicitly.
4. For Web/Studio, route generated audio through a bounded AudioWorklet mixer with fixed voice and buffer caps; for Android, keep a separate bounded native audio backend. Share audio event/mix intent, not platform track objects.
5. Add graceful thermal and memory degradation tiers (resolution, particles, shadows, animation update rate, audio voice count, background AI frequency) with deterministic thresholds and telemetry. Never hide a quality downgrade or silently exceed the memory budget.
