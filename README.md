# MUNGIL Engine — Architecture and Development Status

> **Current development boundary (1 December 2026):** the editable RUN32 web/Studio workspace is maintained separately in the canonical ChatGPT Library workspace. This GitHub repository is a separate Android/native source stream. Do not treat either as a mirror of the other.
>
> - **Mainline:** RUN51 portable C99 core is merged; bytecode/editor-storage/audio/save-import hardening from PR #31 is also merged.
> - **In review:** RUN52 AABB geometry primitives are isolated on [PR #32](https://github.com/bowoheru37-crypto/MungilEngine/pull/32). They are not part of `main` until reviewed, CI-verified and merged.
> - **Scope:** RUN52 does not change Android/Gradle/Compose/APK code, RUN32 workspace files, UI, or platform-owned runtime scripts.
> - **Not yet verified:** standalone HTML/WASM export, physical-device performance, retro-console/ROM compatibility, and full external-repository acquisition.
> - **Research policy:** RUN48/RUN49 inventories are discovery shortlists, not proof that all candidate repositories were cloned, licensed, audited, benchmarked or integrated.
>
> The Android application described below is the existing repository product baseline; it is not evidence that Android release/device validation has been completed for the portable runtime.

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
