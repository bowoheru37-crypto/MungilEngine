# MUNGIL Engine — Architecture and Development Status

> **Repository status (4 December 2026):** this repository contains the native Android application, portable C99 core, isolated WebAssembly adapter, and the newly merged `studio-pwa/` starter. The editable RUN32 web/Studio workspace remains a separate source stream; this repository is not a byte-for-byte mirror of that workspace.
>
> - **Merged mainline:** RUN51 portable C99 core, RUN52 AABB geometry, RUN54 broad-phase benchmark/reference audit, RUN56 foundation hardening, archive-derived contracts/audio lifecycle safeguards, RUN58 tracker cadence, Android canonical package remediation (PRs #51–#52), bounded PCM transport (PR #49), isolated Emscripten/WASM adapter and save/load (PR #50), and the PWA starter (PR #54).
> - **Current verification:** PR #54's Android CI and Gradle dependency submission passed. A new Android CI run for the resulting `main` commit is in progress; do not treat it as complete until the run concludes successfully. Portable Core, WASM, and bounded fuzz CI passed on the latest PR #53 head, but PR #53 remains draft and is not merged.
> - **Open work:** PR #48 is documentation-only and retains outstanding physical-device audio validation. PR #53 awaits final release-build confirmation and review. Device-level audio, thermal, memory, browser E2E, low-end Android browser profiling, PWA offline behavior, and end-to-end source-engine integration are not claimed as verified.
> - **Archive policy:** `archive-import/` remains provenance/reference material, not proof that all imported code is integrated. Its corrected manifest records 2,141 source entries totaling 173,692,925 bytes; seven nested ZIPs and 19 ignored logs are explicitly accounted for, while one unrecovered 2-byte `.gitignore` is documented in `docs/ARCHIVE_IMPORT_OMISSIONS_RUN64.json`. Strict manifest validation is enforced in Android CI. Archive-package retirement still requires per-path integration, license, dependency and regression evidence.
> - **Scope boundary:** native Android, portable C99, WASM, and Web/Studio have explicit adapter boundaries. Do not infer cross-runtime feature parity from source presence or CI compilation alone.
> - **Research policy:** reference inventories are discovery records, not proof that every upstream repository was cloned, licensed, audited, benchmarked, or integrated.
>
> The Android application described below is the existing repository product baseline; it is not evidence that Android release/device validation has been completed for the portable runtime.

# Mungil Engine V7 — Bowo: Guardian of Light (Android)

Native Kotlin + Jetpack Compose + Material 3 rewrite of **Mungil Engine V7**, optimized for low-entry Android devices (target 30–60 FPS, minimal allocations).

## Features
- **3-Chapter Action RPG (`Bowo: Penjaga Cahaya`)**: Play Desa Fajar, Jembatan Badai, and Menara Kala (3-phase Boss Kala) with customizable Virtual Joystick, Dash Parry, Burst, coyote time, and 16 playable genre templates.
- **12 Studio Tabs**: Play, Scene & Physics Inspector (6 presets, drag-and-drop Box/Circle/Polygon collision editor, Keep-World grouping), AI & Local MCP Hub (7 implemented handlers, 9 planned/disabled), Qolbu Arena AI (Solo Coach, Co-Play Companion, VS Boss Kala), Asset Manager (2 MB LRU + 16x16 Pixel & 12x8 Tilemap editors), Procedural Generators (Character 3D-Stack, Low-Poly 3D Mesh `.obj`/`.gltf`, Music Tracker, SFX/TTS+SRT/VTT, Cutscene, Terrain, Complete Game Forge), Touch Controls & Accessibility (Dark/Light/High Contrast, 5 languages), 12 Art Styles + Palette/Shader editor, Bytecode VM + No-Code Event Sheet + 25 Validators + 8-Stage Security Audit, AI Skills (`CLAUDE.md`, `GEMINI.md`, etc.), Offline 3-Slot+Auto Saves (`SharedPreferences` with FNV-1a checksum & v6.1->v7.0 migration), and SAF File Export (`JSON`, `MPAK7` RLE `.pak`, `HTML`, Android SDK target config).
- **Zero-KB Procedural Audio**: Native Android `AudioTrack` PCM synthesizer with 3-channel chiptune tracker, spatial attenuation, and `TextToSpeech` dubbing.

## Build
Open in Android Studio or build with Gradle (`compileSdk = 36`, `minSdk = 24`, Kotlin + Jetpack Compose):
```bash
gradle assembleDebug
gradle :app:testDebugUnitTest
```


## Current project status

- Mainline baseline: RUN51 portable C99 core, RUN52 AABB collision geometry and RUN54 broad-phase benchmark/reference audit are merged into `main`.
- Android bytecode, editor storage, audio-buffer and save-import hardening from PR #31 is merged. RUN53 resource-bound/save hardening is being revalidated on the RUN56 candidate branch.
- Android: Kotlin + Jetpack Compose app in the `:app` Gradle module. CI runs JVM unit tests and assembles debug and optimized release APKs. Assembly success alone is not proof of a signed production release or physical-device compatibility.
- Portable core: C99 library under `portable-core/`, built and tested independently with GCC and Clang, including AddressSanitizer and UndefinedBehaviorSanitizer. It is not yet integrated into the Android app runtime.
- Browser export: a verified standalone HTML/WASM runtime is not yet part of the release artifacts. The portable C source must be compiled for WebAssembly and tested in a browser before such an artifact can be claimed.
- Web/Studio workspace: maintained as a separate source stream; do not treat this Android/native repository as a replacement for that workspace.

## Development documentation

- [RUN56 foundation stabilization audit](docs/STABILIZATION_RUN56_AUDIT.md)
- [Archive import integration audit](docs/ARCHIVE_IMPORT_INTEGRATION_AUDIT.md)
- [Unified engine integration contract](docs/UNIFIED_ENGINE_INTEGRATION_CONTRACT.md)
- [Unified engine migration and archive retirement gates](docs/UNIFIED_ENGINE_MIGRATION_AND_ARCHIVE_RETIREMENT.md)
- [RUN57 audio runtime remediation](docs/RUN57_AUDIO_RUNTIME_REMEDIATION.md)
- [RUN58 audio tracker cadence correction](docs/RUN58_AUDIO_TRACKER_CADENCE.md)
- [RUN61 engine foundation research and hardening](docs/RUN61_ENGINE_FOUNDATION_RESEARCH_AND_HARDENING.md)
- [RUN62 Android canonical engine package remediation PR #51](https://github.com/bowoheru37-crypto/MungilEngine/pull/51)
- [RUN51 project status audit](docs/PROJECT_STATUS_AUDIT_RUN51_2026-12-01.md)
- [Architecture audit RUN34](docs/ARCHITECTURE_AUDIT_RUN34.md)

Historical RUN documents remain available for provenance. New implementation work should follow the acceptance gates in the unified roadmap.
