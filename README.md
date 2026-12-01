# MUNGIL Engine — Architecture and Development Status

> **Current development boundary (1 December 2026):** this repository is the Android/native source stream (Kotlin + Jetpack Compose) and the portable C99 core. The editable TypeScript web/Studio workspace is maintained separately in the canonical ChatGPT Library workspace. These are distinct source trees; do not treat this repository as a mirror of the web workspace.
>
> - **Mainline:** RUN54 is on `main`. It includes the RUN51 portable C99 foundation, the merged RUN52 collision/save hardening, and the RUN54 broad-phase benchmark plus refreshed external-reference audit.
> - **Merged hardening:** PR [#32](https://github.com/bowoheru37-crypto/MungilEngine/pull/32) (AABB primitives) and follow-up PR [#37](https://github.com/bowoheru37-crypto/MungilEngine/pull/37) (exact-size save serialization and deterministic AABB property regressions) are merged. The benchmark validates candidate-pair coverage, not merely pair counts.
> - **In review:** RUN55 is a draft on [PR #43](https://github.com/bowoheru37-crypto/MungilEngine/pull/43), covering Android network policy and CI artifact hygiene. It is not part of `main` until review and required checks are complete.
> - **Scope:** portable-core changes do not automatically update the Android UI, the separately maintained web/Studio workspace, or any generated runtime mirror.
> - **Not yet verified:** standalone HTML/WASM export, physical-device performance, retro-console/ROM compatibility, and full external-repository acquisition.
> - **Research policy:** RUN48/RUN49 inventories and the RUN54 reference catalog are discovery/audit artifacts, not proof that every candidate was cloned, benchmarked, integrated, or approved for redistribution.
>
> The Android application described below is the existing repository product baseline; it is not evidence that a production Android release or physical-device validation has been completed for every subsystem.

# Mungil Engine V7 — Bowo: Guardian of Light (Android)

Native Kotlin + Jetpack Compose + Material 3 rewrite of **Mungil Engine V7**, optimized for low-entry Android devices (target 30–60 FPS, minimal allocations).

## Features
- **3-Chapter Action RPG (`Bowo: Penjaga Cahaya`)**: Play Desa Fajar, Jembatan Badai, and Menara Kala (3-phase Boss Kala) with customizable Virtual Joystick, Dash Parry, Burst, coyote time, and 16 playable genre templates.
- **12 Studio Tabs**: Play, Scene & Physics Inspector (6 presets, drag-and-drop Box/Circle/Polygon collision editor, Keep-World grouping), AI & Local 16-Tool MCP Hub, Qolbu Arena AI (Solo Coach, Co-Play Companion, VS Boss Kala), Asset Manager (2 MB LRU + 16x16 Pixel & 12x8 Tilemap editors), Procedural Generators (Character 3D-Stack, Low-Poly 3D Mesh `.obj`/`.gltf`, Music Tracker, SFX/TTS+SRT/VTT, Cutscene, Terrain, Complete Game Forge), Touch Controls & Accessibility (Dark/Light/High Contrast, 5 languages), 12 Art Styles + Palette/Shader editor, Bytecode VM + No-Code Event Sheet + 25 Validators + 8-Stage Security Audit, AI Skills (`CLAUDE.md`, `GEMINI.md`, etc.), Offline 3-Slot+Auto Saves (`SharedPreferences` with FNV-1a checksum & v6.1->v7.0 migration), and SAF File Export (`JSON`, `MPAK7` RLE `.pak`, `HTML`, Android SDK target config).
- **Zero-KB Procedural Audio**: Native Android `AudioTrack` PCM synthesizer with 3-channel chiptune tracker, spatial attenuation, and `TextToSpeech` dubbing.

## Build
Open in Android Studio or build with Gradle (`compileSdk = 36`, `minSdk = 24`, Kotlin + Jetpack Compose):
```bash
gradle assembleDebug
gradle :app:testDebugUnitTest
```

## Run29 / Run30 integration status

- Run29: local AI input/index/queue bounds, save-import validation, standard debug signing, and Android CI artifact publication.
- Run30: the offline Tier 0 prompt parser and seven-stage task planner are connected to the Qolbu game-prompt flow.
- MCP registry: 7 of 16 listed actions currently have concrete local handlers. The UI labels implemented actions as READY and planned actions as PLANNED; planned actions are disabled rather than falsely reporting success.
- CI produces a debug APK artifact for verification. This is not a signed production release.

## Current source boundaries and validation

- Portable C99 core is under `portable-core/`; it remains independent from Android UI, browser APIs, graphics, audio, filesystem and networking.
- Android app source is under `app/`; use the Android CI workflow and JVM tests for repository-level checks.
- Web/Studio prompt-to-game generation is maintained in a separate TypeScript workspace. Changes here must not be described as fixes to that website unless a corresponding web-source change is made and verified.
- Review `tools/research/REFERENCE_MATRIX_2026-12-01.md` and `tools/research/run54/EXTERNAL_REFERENCE_AUDIT.md` before adopting external code or assets. Verify the exact upstream revision, license, notices, dependency tree and device cost first.
- A passing portable-core test or benchmark does not prove browser export, WebGL/WebGPU, full 3D, or low-end Android WebView performance.
