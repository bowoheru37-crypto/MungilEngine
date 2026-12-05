# Mungil Engine V7.1 — Unified Web, PWA & Android Mobile Game Engine

**Mungil Engine** adalah mesin gim 2D / 2.5D / 3D ringan dan **AI-Powered Game Generator & Sandbox** yang dirancang khusus agar berjalan stabil pada perangkat Android kelas pemula (*entry-level*, seperti **Itel A70 / Android 5+ / ≤280 MB RAM / ≤35 Draw Calls**) sekaligus mendukung pengembangan lengkap di browser modern dan Android Studio (`:app`).

> 📖 **Dokumentasi Lengkap:** Lihat [`docs/MUNGIL_ENGINE_MASTER_DOCUMENTATION.md`](docs/MUNGIL_ENGINE_MASTER_DOCUMENTATION.md) untuk riwayat pengembangan lengkap (RUN1–V7.1), pemetaan riset RUN47–RUN54, rincian optimasi algoritma, dan rekomendasi tahapan pengembangan berikutnya.

## Arsitektur Utama

- **Web & 3D Studio (`src/`)**: React 19 + TypeScript + Vite + Three.js WebGL2, dilengkapi:
  - **Game Generator Studio & Fast Image Forge** (multi-agent blueprint & sintesis aset SVG/GLB/WAV).
  - **Professional Humanoid Generator** (`src/engine/humanoidGenerator.ts`): continuous skinned humanoid isosurface, 29-joint rig, 19 gameplay clips, static-GLB auto-rig, Mixamo-style animation retargeting, three LOD exports and Khronos GLB validation; see [`docs/PROFESSIONAL_HUMANOID_GENERATOR.md`](docs/PROFESSIONAL_HUMANOID_GENERATOR.md).
  - **Mungil Sandbox & Bowo Action RPG** dengan `DynamicResolutionScaler` (`0.55x–1.0x`), `BatterySaverUtility`, dan *Idle Power Governor*.
  - **Portable Runtime Core (`src/engine/runtime/`)**:
    - **RUN52 Collision Primitives**: `validateAabb`, `aabbOverlapsStrict`, `aabbContainsPoint`, `aabbTranslateClamped`, `capsuleVsAabb`, `sweptAabbToi`.
    - **RUN54 Broadphase**: `SweepAndPruneBroadphase` (Zero-GC `Float64Array`/`Int32Array`) + `UniformSpatialGrid` parity oracle.
  - **Universal Movement Runtime** (`src/engine/universalMovementSystem.ts`): 37 typed movement/combat/AI/vehicle states, bounded fixed-step kinematics, combo/hitbox/i-frame timing, resource costs, and GLB clip crossfades via `MovementModule`.
    - **RUN53 & RUN47 Storage Security (`src/engine/storage.ts`)**: Format biner `MNG1` v2 dengan IEEE CRC32 + kompatibilitas v1, guard *archive/zip-bomb*, magic-byte inspector, dan OWASP HTML sanitizer.
  - **Compiled Asset Runtime (`public/assets/optimized/` & `src/engine/optimizedAssetRuntime.ts`)**: 57 aset mentah terkompilasi menjadi **2.76 MB (`-88.6%` memori)** dengan decoder runtime `.mesh.mpak7 → GLB 2.0` dan `.adpcm.mpak7` / `.midi.mpak7 → RIFF WAV` langsung ke gameplay.
  - **Universal Engine Importer (`src/engine/projectImporters.ts`)**: Impor proyek/scene dari 11 engine populer (Godot, Unity, Unreal, RPG Maker, GDevelop, Construct 3, Tiled, Ren'Py, LÖVE2D, Phaser, Mungil).
- **Portable C99 Core (`portable-core/`)**: Implementasi C99 independen dengan CI GCC/Clang ASan/UBSan, LibFuzzer, dan adaptor WASM.
- **Android Native App (`app/`)**: Kotlin + Jetpack Compose (`compileSdk = 36`, `minSdk = 24`) dengan `AudioTrack` PCM zero-KB, controller adaptif, dan R8 optimization.

## Perintah Pengembangan & Verifikasi

```bash
# Jalankan unit test mesin, collision, broadphase, save v2 & decoder aset terkompresi
npm test

# Verifikasi bundel aset mobile di public/assets/optimized/
npm run assets:optimize

# Type-check & build produksi Web/PWA
npm run lint
npm run build

# Jalankan audit keamanan & analisis statis lintas Web/Android/C99
bash scripts/run-security-scan.sh
bash scripts/run-static-analysis.sh
```
