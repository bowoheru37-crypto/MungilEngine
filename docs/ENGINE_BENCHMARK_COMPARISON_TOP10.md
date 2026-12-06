# MungilEngine — Top-10 Open-Source Engine / Framework Comparison

Review date: 6 December 2026. This is an architectural learning exercise, not a recommendation to rewrite MungilEngine or copy another engine. Popularity is context, not a quality, security or performance score.

## Method

Ten established, relevant open-source engines/frameworks were selected for 2D, 3D, Web, native, mobile and portable-runtime coverage. Public ranking snapshots differ by topic and date. The November/December 2026 ecosystem snapshots include Godot, Bevy, Phaser, raylib, libGDX, MonoGame, Cocos, LÖVE and Stride among prominent projects; Defold is included as a production-oriented cross-platform comparator.

## Comparative matrix

| Project | Focus | Practices to study | Relevance to MungilEngine | Avoid copying blindly |
|---|---|---|---|---|
| [Godot](https://github.com/godotengine/godot) | Full 2D/3D engine, C++ core | Scene/server/driver layers, resource IDs, editor/runtime pipeline | Renderer/audio/physics separation, lifecycle and platform drivers | Full editor/runtime scale exceeds current scope |
| [Bevy](https://github.com/bevyengine/bevy) | Data-driven Rust ECS | Explicit schedules, plugins, resources, change detection | Deterministic update phases, AI/gameplay ordering | ECS rewrite without profiling evidence |
| [Phaser](https://github.com/phaserjs/phaser) | TypeScript HTML5 2D framework | Canvas/WebGL fallback, scenes, input, cameras, loaders | Web/PWA screens, input and asset loading | 2D renderer is not 3D/native backend |
| [raylib](https://github.com/raysan5/raylib) | Small C graphics/audio/input library | Compact APIs, platform layers, low overhead | C99 portable-core boundaries | Caller-side complexity still needs ownership contracts |
| [libGDX](https://github.com/libgdx/libgdx) | Java cross-platform framework | Shared gameplay code, platform backends, asset/audio/input abstractions | Shared domain logic and adapters | JVM framework is not a drop-in for TS/C99 |
| [MonoGame](https://github.com/MonoGame/MonoGame) | C# XNA-style framework | Content pipeline, graphics device abstraction, game loop | Content build pipeline and backend boundaries | Requires .NET/runtime model |
| [Cocos Engine](https://github.com/cocos/cocos-engine) | TypeScript/JavaScript 2D/3D engine | Component model, editor workflow, asset build, animation | TS Studio, scene authoring and mobile packaging | Avoid duplicating editor/scene systems |
| [LÖVE](https://github.com/love2d/love) | Lightweight Lua 2D framework | Small runtime, clear callbacks, graphics/audio/input modules | Minimal runtime contracts | 2D/Lua scope does not cover humanoid/3D |
| [Stride](https://github.com/stride3d/stride) | C# 2D/3D engine/editor | Entity/component model, asset compiler, renderer, animation | Asset compilation and editor integration | Managed editor architecture adds significant scope |
| [Defold](https://github.com/defold/defold) | Production-focused cross-platform engine | Small runtime, resource pipeline, build targets, packaging | Constrained-device runtime and release workflow | Platform integrations may not be reusable |

## Practices to adopt

1. Layer scene/application, subsystem services and platform drivers, following the clarity of Godot's architecture.
2. Define deterministic update phases for input, AI, physics, gameplay, animation, audio and rendering, inspired by Bevy scheduling.
3. Capability-probe renderer/audio/platform backends and expose unsupported paths explicitly.
4. Keep the C99 core narrow, allocation-aware and independent from platform UI, following raylib's small-runtime discipline.
5. Keep one domain model and use native adapters for lifecycle, input, audio, storage and rendering.
6. Make asset import/build deterministic with hashes, limits, provenance, cache keys and reproducible outputs.
7. Use generation-safe resource handles, explicit release, context-loss recovery and bounded caches.
8. Combine deterministic fixtures, golden outputs, malformed-input fuzzing, headless tests and platform smoke tests.
9. Treat Studio project data as a versioned authoring/runtime contract; keep editor-only state out of simulation.
10. Document supported subsets, limitations, migration paths and reproducible builds.

## Prioritized actions

| Priority | Action | Success evidence |
|---|---|---|
| P0 | Enable main branch protection and required CI | Ruleset active and checks enforced |
| P1 | Publish canonical project/scene/input/save schemas | Versioned schema and cross-language conformance tests |
| P1 | Standardize lifecycle/resource ownership | Repeated create/destroy/context-loss tests; bounded resources |
| P1 | Separate portable domain from Studio UI | No platform/UI imports in portable modules |
| P2 | Add deterministic schedule and replay contract | Golden replays match across supported targets |
| P2 | Complete asset build/validation manifest | Reproducible outputs, hashes, limits and license metadata |
| P2 | Finish GLES3/WebGL2 shared-scene parity | Same supported conformance scene on emulator, device and browser |
| P3 | Add quest/inventory/story/project schemas | Versioned contracts and playable acceptance scenario |
| P3 | Add desktop host after shared contracts stabilize | Native build, input/audio/render smoke and package verification |
| P4 | Evaluate KMP/SDL3 with benchmarks | Comparative startup, size, memory and feature evidence |

## Sources

- GitHub game-engine topic snapshot: https://osscharts.com/topic/game-engine/
- GitHub game-development topic snapshot: https://osscharts.com/topic/game-development/
- Open-source engine comparison (November 2026 snapshot): https://futigo.io/insights/open-source-game-engines-compared-2026
- Godot architecture overview: https://docs.godotengine.org/en/stable/engine_details/architecture/godot_architecture_diagram.html
- Godot: https://github.com/godotengine/godot
- Bevy: https://github.com/bevyengine/bevy
- Phaser: https://github.com/phaserjs/phaser
- raylib: https://github.com/raysan5/raylib
- libGDX: https://github.com/libgdx/libgdx
- MonoGame: https://github.com/MonoGame/MonoGame
- Cocos: https://github.com/cocos/cocos-engine
- LÖVE: https://github.com/love2d/love
- Stride: https://github.com/stride3d/stride
- Defold: https://github.com/defold/defold

Limitations: this is a qualitative repository-level comparison, not a line-by-line security audit or benchmark of each engine. Verify current docs, releases, license and platform support before adopting an implementation.
