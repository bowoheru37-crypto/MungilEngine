# Mungil Engine (Android)

Mungil Engine is a lightweight, offline-first 2D, 2.5D, and pseudo-3D game engine and mobile creation studio built with **Kotlin** and **Jetpack Compose** for Android (API 21+), with an optional **GLES3** hardware rendering slice and bounded memory/CPU profiling for entry-level devices.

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

## Project Structure

- `app/src/main/java/ai/mungil/engine/` — Core deterministic simulation, Island Sandbox (`SandboxEngine.kt`), 3D math, GLES3 renderer contracts, Bytecode VM, procedural audio, Qolbu AI, LM Studio client, and local persistence (`StorageRepository.kt`).
- `app/src/main/java/com/example/` — Android `MainActivity`, `MainViewModel`, Jetpack Compose screens (`LandingScreen`, `GameShellScreen`, `SandboxScreen`, `StudioWorkspaceScreen`), Canvas renderers, and Material 3 theme.
- `app/src/test/java/` — JVM unit tests covering simulation, sandbox quests, VM/MPAK7, security guards, and canonical engine contracts.
- `contracts/`, `portable-core/tests/` — Canonical contract fixtures verified by Android unit tests.

## Building and Testing

```sh
./gradlew :app:assembleDebug
./gradlew :app:testDebugUnitTest
```
