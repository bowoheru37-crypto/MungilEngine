# MungilEngine — Android and Web

MungilEngine is a multi-platform 2D, 2.5D and 3D game engine and creation studio. The Android host uses Kotlin and Jetpack Compose (the current Gradle configuration declares minSdk 21; resolved dependency, install/launch and runtime compatibility remain under verification); the Web Studio uses React, TypeScript, Vite, Three.js and an Express API, with browser gameplay, PWA/offline support and optional AI provider adapters. Platform-specific hosts remain separate and share only versioned contracts where conformance is tested.

**Web status:** the Web Studio, runtime, API and assets are present on canonical `main`. PR #426 was closed as superseded (not merged) after tree comparison; its branch is retained. PR #432 merged scope-aware Android required-check reporting as `0b8dcd7370b5d7055fdbfb2eff5a78b3dd542588`. PR #431 merged Asset Registry portability and import-conflict hardening as `9f59650f006ba788931b19183e1e3430a1483e52`. Exact PR-head Web/TypeScript, CodeQL and Dependency Review checks passed on [#432 run 50006732278](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50006732278) and [#431 run 50007225515](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50007225515). Main post-merge source CI passed on code checkpoint `9f59650f006ba788931b19183e1e3430a1483e52`: Web/TypeScript, Node 22/24/26, CodeQL, Dependency Review, Gradle submission, Cloud Run image smoke and Pages deployment. The Android scope check passed with Android build/instrumentation/API21 jobs explicitly skipped for this Web/asset-only commit. Actual Cloud Run backup deployment remains skipped because production configuration is unavailable; production security and API 21 remain separate release gates. See [Roadmap and Live Repository Status](docs/ROADMAP_AND_STATUS.md) and the [continuation audit](docs/CONTINUATION_AUDIT_2026-12-16.md).

## Core Features

- **Three-Chapter Action RPG (`Desa Fajar`, `Jembatan Badai`, `Menara Kala`)**: Fixed-timestep simulation (`GameSimulation`), coyote-time platforming, dash parry, enemy telegraphing, multi-phase Boss Kala combat, and procedural `AudioTrack` BGM/SFX synthesis (`SoundEngine`).
- **3D Island Survival Sandbox (`SandboxEngine`, `SandboxScreen`)**: Seeded procedural island world (`Village`, `Forest`, `Rocky Highlands`) with day/night cycle, virtual joystick + touch controls, 6-slot hotbar, resource harvesting, grid block building & dismantling, 7 crafting recipes, 4-stage Homestead quest with NPC Kael (trust, schedule, & memory), and checksummed local save/resume.
- **16 Playable Genre Templates & 12 Art Styles**: One-tap switching across platformer, RPG, bullet-hell shooter, tower defense, puzzle, and pseudo-3D modes with customizable color palettes and post-FX overrides.
- **Studio Workspace**:
  - **Scene Editor**: Visual hierarchy, grouping, overlap detection, transforms, and colliders.
  - **Generators & Multimedia AI**: Procedural character/3D mesh/blueprint/terrain/music generators plus optional HTTPS Multimedia AI Gateway integration.
  - **Qolbu AI & Arena**: Offline Tier-0 deterministic planner (`LocalAiCore`), 8-stage security/performance audit (`QolbuCore`), playable AI modes (Solo, Co-Play, VS Boss), and optional LM Studio enhancement (`LmStudioProvider`).
  - **16x16 Pixel Sprite & 12x8 Tilemap Editors** with local LRU Asset Manager (2 MB budget).
  - **Bytecode VM, MPAK7 & Project Library**: 16-bit register VM, lossless MPAK7 RLE packing, 3-slot + auto save with checksum migration, multi-project library dashboard, and on-device runtime diagnostics.

## Web Studio and Browser Runtime

- **Studio and gameplay:** React/TypeScript authoring interface, Three.js previews, browser 2D/2.5D/3D runtime and automatic touch/keyboard/mouse/Gamepad input.
- **Generation:** provider-neutral AI routing, prompt director, deterministic local fallback, production planning graph, artifact validation and prompt-to-playable vertical slice.
- **Backend:** Express API, bounded provider adapters, Vercel route adapter and Cloud Run container entrypoint; hosted secrets remain server-side.
- **Assets and offline:** staged asset validation/import/export, local project persistence, PWA manifest and service-worker shell.
- **Portable targets:** C99 core and narrow WebAssembly adapter; parity is limited to tested shared contracts and fixtures.

## Project Structure

- `app/src/main/java/ai/mungil/engine/` — Core deterministic simulation, Island Sandbox (`SandboxEngine.kt`), 3D math, GLES3 renderer contracts, Bytecode VM, procedural audio, Qolbu AI, LM Studio client, and local persistence (`StorageRepository.kt`).
- `app/src/main/java/com/example/` — Android `MainActivity`, `MainViewModel`, Jetpack Compose screens (`LandingScreen`, `GameShellScreen`, `SandboxScreen`, `StudioWorkspaceScreen`), Canvas renderers, and Material 3 theme.
- `app/src/test/java/` — JVM unit tests covering simulation, sandbox quests, VM/MPAK7, security guards, and canonical engine contracts.
- `src/`, `index.html`, `vite.config.ts` — React/TypeScript Web Studio, browser runtime, Three.js adapters and PWA client.
- `server.ts`, `api/`, `Dockerfile`, `vercel.json` — Express API, Vercel adapter and Cloud Run container deployment entrypoints.
- `public/`, `scripts/`, `stdlib/` — Web assets, service worker, build/import tooling and language modules.
- `contracts/`, `portable-core/tests/` — Canonical contract fixtures verified by Android unit tests.

## Building and Testing

```sh
./gradlew :app:assembleDebug
./gradlew :app:testDebugUnitTest
```

## Web Building and Testing

```sh
bun ci
npm test
npm run lint
npm run build
```

The Web matrix is validated separately from Android. See [Roadmap and Live Repository Status](docs/ROADMAP_AND_STATUS.md), [Master Product Roadmap](docs/MASTER_PRODUCT_ROADMAP.md), and the [17 December continuation audit](docs/CONTINUATION_AUDIT_2026-12-16.md) for current gates and unresolved blockers.
