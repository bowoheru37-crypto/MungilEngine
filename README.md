# MUNGIL Engine — Architecture and Development Status

> **Current development boundary (4 December 2026):** the editable RUN32 web/Studio workspace is maintained separately in the canonical ChatGPT Library workspace. This GitHub repository is a separate Android/native source stream. Do not treat either as a mirror of the other.
>
> - **Mainline:** RUN51 portable C99 core, RUN52 AABB geometry, and RUN54 broad-phase benchmark/reference audit are merged; Android bytecode, storage, audio and save-import hardening from PR #31 is also merged. PR #50 was merged on 4 December 2026: it adds an isolated Emscripten/WASM adapter, versioned bounded save/load and CI smoke tests.
> - **Current hardening status:** RUN56 foundation hardening, RUN58 audio cadence, RUN51/52 portable-core work, the RUN65 binary-first 3D foundation, and RUN64 archive-manifest integrity are integrated into `main`. RUN77-derived NPC-to-world intent validation has been selectively ported to `main` through PR #66; the full research branch `research/run77-npc-world-integration` was not merged wholesale. Android CI runs strict archive-manifest and duplicate-ledger validation, archive regression tests, JVM unit tests, Debug/Release APK assembly, and publishes both APK artifacts plus the R8 mapping. Physical-device audio, thermal, memory, network-security, GPU-backed 3D rendering, and cross-device performance remain release gates.
> - **Scope boundary:** Android/native and portable C99 remain separate from the historical Web/Studio workspace. RUN64 retired nine byte-identical duplicate paths (80,998 bytes); one binary APK candidate remains retained pending direct byte-level verification. No unique source package or asset was removed.
> - **Not yet verified:** standalone HTML/PWA export, browser E2E and low-end Android browser profiling, physical-device performance, retro-console/ROM compatibility, and full external-repository acquisition. The WASM CI artifact is not a complete browser game export. Optional Clang libFuzzer coverage for save deserialization and RLE is proposed in PR #53; it is not merged yet.
> - **Research policy:** RUN48/RUN49 inventories are discovery shortlists, not proof that all candidate repositories were cloned, licensed, audited, benchmarked or integrated.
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
- Android bytecode, editor storage, audio-buffer and save-import hardening from PR #31 is merged. RUN53 resource-bound/save hardening is present in the mainline source and tests; PR #68 adds the reconciled audit and roadmap documentation. PR #66 adds bounded NPC intent validation.
- Android: Kotlin + Jetpack Compose app in the `:app` Gradle module. CI runs JVM unit tests and assembles debug and optimized release APKs. Assembly success alone is not proof of a signed production release or physical-device compatibility.
- Portable core: C99 library under `portable-core/`, built and tested independently with GCC and Clang, including AddressSanitizer and UndefinedBehaviorSanitizer. It is not yet integrated into the Android app runtime.
- Browser export: a verified standalone HTML/WASM runtime is not yet part of the release artifacts. The portable C source must be compiled for WebAssembly and tested in a browser before such an artifact can be claimed.
- Web/Studio workspace: maintained as a separate source stream; do not treat this Android/native repository as a replacement for that workspace.
- Deployment checks: the three Vercel contexts on the 4 December merge commit reported external build-rate-limit/quota failures; these are provider-side deployment failures, not Android test/build failures. Re-run deployment after the Vercel quota/rate limit is resolved.

## Development documentation

- [RUN56 foundation stabilization audit](docs/STABILIZATION_RUN56_AUDIT.md)
- [RUN53 foundation audit](docs/FOUNDATION_AUDIT_RUN53.md)
- [Unified development roadmap](docs/DEVELOPMENT_ROADMAP.md)
- [Archive import integration audit](docs/ARCHIVE_IMPORT_INTEGRATION_AUDIT.md)
- [Unified engine integration contract](docs/UNIFIED_ENGINE_INTEGRATION_CONTRACT.md)
- [Unified engine migration and archive retirement gates](docs/UNIFIED_ENGINE_MIGRATION_AND_ARCHIVE_RETIREMENT.md)
- [RUN57 audio runtime remediation](docs/RUN57_AUDIO_RUNTIME_REMEDIATION.md)
- [RUN58 audio tracker cadence correction](docs/RUN58_AUDIO_TRACKER_CADENCE.md)
- [RUN59 persistent audio mixer plan](docs/RUN59_AUDIO_MIXER_PLAN.md)
- [RUN61 engine foundation research and hardening](docs/RUN61_ENGINE_FOUNDATION_RESEARCH_AND_HARDENING.md)
- [RUN62 Android canonical engine package remediation](docs/RUN62_ANDROID_CANONICAL_ENGINE_PACKAGE_REMEDIATION.md)
- [RUN63 portable core parser fuzz hardening](docs/RUN63_PORTABLE_CORE_FUZZ_HARDENING.md)
- [PR #52 Android test follow-up](https://github.com/bowoheru37-crypto/MungilEngine/pull/52)
- [PR #53 parser fuzzing](https://github.com/bowoheru37-crypto/MungilEngine/pull/53)
- [RUN51 project status audit](docs/PROJECT_STATUS_AUDIT_RUN51_2026-12-01.md)
- [Architecture audit RUN34](docs/ARCHITECTURE_AUDIT_RUN34.md)

Historical RUN documents remain available for provenance. New implementation work should follow the acceptance gates in the unified roadmap.
