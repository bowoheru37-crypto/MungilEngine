# MUNGIL Engine V7.1 — Master Engineering & Development Documentation

**Mungil Engine** is a unified, mobile-first 2D / 2.5D / 3D game engine and AI-assisted interactive Game Forge designed to run smoothly from entry-level Android smartphones (such as **Itel A70 / Android 5+ / 3–4 GB RAM**) up to desktop browsers and native Jetpack Compose Android apps (`:app`).

---

## 1. Riwayat Pengembangan Lengkap (Development History)

| Era / Milestone | Ringkasan Evolusi Arsitektur & Fitur | Artefak Kunci |
| :--- | :--- | :--- |
| **Phase 0 — Prototipe Awal & V6** | Single-file canvas prototype & early save format (`MNG1` v1 16-byte header, FNV-1a JSON slots) dengan 3-chapter Action RPG *Bowo: Penjaga Cahaya*. | `src/game/bowoSim.ts`, `src/engine/storage.ts` |
| **RUN31–RUN39 — Lightweight & AI Studio Foundations** | Pemisahan modular Rendering / Input / Physics / State (`src/engine/modules/*`), Prompt Intelligence Core, Canvas Culling, Zero-Allocation Audio & Simulation passes, serta dukungan Multi-LLM / Local MCP Hub. | `src/engine/runtime/core.ts`, `src/engine/engineCore.ts`, `docs/RUN35..39*.md` |
| **RUN40–RUN51 — Archive Intake & C99 Portable Core** | Audit dan ekstraksi arsip aset mentah (`archive-import/consolidated`), pembangunan `portable-core/` dalam C99 murni (`mungil_world`, fixed-point `Q16.16`, `MPAK7`, RLE, 4-bit IMA-ADPCM), dan matriks referensi arsitektur engine open-source (`tools/research/`). | `portable-core/include/mungil/mungil.h`, `portable-core/src/mungil.c`, `tools/research/REFERENCE_MATRIX_2026-12-01.md` |
| **RUN52–RUN54 — Math, Save Hardening & Broadphase Benchmarks** | Spesifikasi **RUN52** (strict-area AABB geometry, inclusive bounds, INT32 saturation, capsule/TOI), **RUN53** (`MNG1` Binary Save Format v2 dengan dual IEEE CRC32 + v1 migration compatibility), dan **RUN54** (Zero-GC Sweep-and-Prune broadphase vs UniformSpatialGrid oracle benchmark & OWASP ASVS security gates). | `src/engine/runtime/collision.ts`, `src/engine/storage.ts`, `tools/research/run52..54/` |
| **RUN55–RUN66 — Android & Fuzz Stabilization** | Remediations CI, Kotlin canonical package cleanup (`app/src/main/java/ai/mungil/engine` + `com/example/engine`), Android AudioTrack cadence fix, LibFuzzer CI, & Emscripten WASM CI smoke tests. | `.github/workflows/*.yml`, `app/`, `scripts/run-security-scan.sh` |
| **RUN73–RUN76 — 3D Foundation, Knowledge & Mungil Sandbox** | Renderer3D (`Three.js`), `gltfPreflight` + OBJ vertex-clustering decimator (`<=1,800` hero / `<=600` prop tris), **Mungil Sandbox** (3 playable island biomes, resource harvesting, crafting, building, offline deterministic NPC AI, respawn), dan **11-Engine Universal Project Importer**. | `src/components/SandboxCanvas3D.tsx`, `src/game/sandboxSim.ts`, `src/engine/gltfPreflight.ts`, `src/engine/projectImporters.ts` |
| **V7.1 — Streamline Unified Engine & `-88.6%` Asset Pipeline** | Peleburan seluruh pipeline `archive-import/consolidated` ke paket biner `public/assets/optimized/` (`-88.6%` ukuran), decoder runtime `.mpak7` → GLB 2.0 / WAV langsung di UI, penerapan langsung **RUN47/52/53/54**, optimasi zero-GC hot loop, serta pembersihan `~58 MB` file/folder redundan. | `scripts/asset-pipeline.mjs`, `src/engine/optimizedAssetRuntime.ts`, `src/components/InspectorSavePanel.tsx` |

---

## 2. Implementasi Konsep `tools/research`, `archive-import/consolidated`, & `public/assets`

### A. Penerapan Riset `tools/research`
1. **RUN52 — Portable Collision Primitives (`src/engine/runtime/collision.ts`)**:
   - `aabbOverlapsStrict`: Mengimplementasikan kontrak *strict interior overlap* (sentuhan tepi/sudut tidak dianggap tabrakan).
   - `aabbContainsPoint`: Pengujian batas inklusif titik-dalam-kotak.
   - `aabbTranslateClamped`: Translasi koordinat tersaturasi `INT32` tanpa mutasi output jika input tidak valid (*atomic error behavior*).
   - `capsuleVsAabb` & `sweptAabbToi`: Deteksi narrow-phase kapsul tanpa alokasi dan *Time-of-Impact* (TOI `[0..1]`) untuk mencegah *tunneling*.
2. **RUN54 — Zero-GC Sweep-and-Prune Broadphase & Parity Oracle (`src/engine/runtime/collision.ts`)**:
   - `SweepAndPruneBroadphase` menyimpan batas pada `Float64Array` dan urutan indeks pada `Int32Array` dengan *insertion sort* (optimal untuk koherensi antar-frame) serta menulis kandidat pasangan ke pre-allocated `pairA`/`pairB`.
   - `runBroadphaseParityBenchmark` memverifikasi 100% paritas kandidat (`sapMissedTruePairs === 0` dan `gridMissedTruePairs === 0`) melawan kebenaran eksak $O(N^2)$ di seluruh 4 distribusi beban: `sparse`, `clustered`, `dense`, dan `large_spanning`.
3. **RUN53 — Hardened Binary Save Format v2 (`src/engine/storage.ts`)**:
   - `encodeSaveFormatV2` & `decodeSaveFormatV2`: Header `MNG1` v2 24-byte (Magic `'MNG1'`, versi, jumlah record, `payloadLen`, `tick`, `payloadCRC32`, `headerCRC32` atas byte `0..19`).
   - Mendukung migrasi mundur *golden fixture* `MNG1` v1 16-byte (`encodeSaveFormatV1Fixture`), menolak *trailing bytes*, slot duplikat, `generation == 0`, dan field `reserved != 0`, dengan jaminan target output tidak termutasi saat gagal.
4. **RUN47 & OWASP ASVS — Security Hardening (`src/engine/storage.ts`)**:
   - `validateSafeArchiveEntries`: Mencegah *path traversal* (`..`, absolute/drive letters), *zip bombs* (`>120x` compression ratio atau melebihi batas total/per-entri), symlink, arsip terenkripsi, dan tabrakan nama *case-insensitive*.
   - `sanitizeUntrustedHtml`: Pembersihan defense-in-depth terhadap `<script>`, `<iframe>`/`<object>`/`<embed>`, event handler `on*=`, dan URI `javascript:` / `vbscript:` / `data:text/html`.

### B. Integrasi Penuh `archive-import/consolidated` → `public/assets/optimized`
Seluruh 57 berkas mentah di `archive-import/consolidated` (**24,169,664 byte / ~24.2 MB**) dikompilasi melalui `scripts/asset-pipeline.mjs` menjadi paket biner siap-mobile di `public/assets/optimized/` (**2,761,214 byte / ~2.76 MB** — **penghematan memori 88.6%**):
- **25 gambar → 23 halaman Texture Atlas (`<=1024px`)**.
- **2 model 3D**:
  - `Haunted_Sundanese_Traditional_House.mesh.mpak7`: didesimasi dari **37,939 → 561 segitiga (-98.5%, ~9.6 KB)**.
  - `herald.glb.mpak7`: dikemas dalam kontainer `MPAK7`.
- **28 trek audio**:
  - Efek suara & BGM WAV dikompresi menjadi **4-bit IMA-ADPCM + opsional RLE** (`.adpcm.mpak7`, rasio ~4:1+ pada 22 kHz).
  - Trek MIDI dikompilasi menjadi bytecode **4-byte Note-IR** (`.midi.mpak7`).
- **Live Runtime Bridge (`src/engine/optimizedAssetRuntime.ts`)**:
  - `convertMeshMpak7ToGlb`: Merekonstruksi `.mesh.mpak7` + menghitung *smooth vertex normals* menjadi `.glb` glTF 2.0 valid yang lulus `preflightGltf` dan dirender langsung oleh Three.js.
  - `decodeAdpcmMpak7ToWav` & `decodeMidiMpak7ToWav`: Membuka kompresi RLE + ADPCM atau mensintesis Note-IR menjadi RIFF `.wav` siap putar di Web Audio / HTML5.
  - Terekspos langsung di UI **Inspector → Compiled Archive Packs (`public/assets/optimized`)** dengan tombol 1-klik terapkan ke gameplay.

---

## 3. Ringkasan Optimasi Maksimal Kode & Algoritma

| Modul | Bottleneck Sebelumnya | Optimasi yang Diterapkan | Dampak |
| :--- | :--- | :--- | :--- |
| `src/game/bowoSim.ts` | Loop `for (const enemy of world.enemies)` dengan `!sharedNearbyIds.includes(enemy.id)` (`O(N * K)`) | Penyimpanan indeks array langsung ke `sharedSpatialGrid` + iterasi `O(K)` pada hasil query | Menghapus scan penuh & `.includes()` per-frame |
| `src/engine/engineCore.ts` | `checkEntityOverlap` mengalokasikan `Map`, tuple arrays `[number, number]`, dan `WorldTransformResult` setiap cek tabrakan | Fast-path non-parented + helper skalar unrolled `satAxisSeparated` tanpa alokasi | **0 alokasi heap** pada deteksi SAT OBB |
| `src/engine/gltfPreflight.ts` & `scripts/asset-pipeline.mjs` | Template string `${gx}_${gy}_${gz}` dan `${tri[0]}_${tri[1]}_${tri[2]}` + `.sort()` array per-vertex/triangle saat decimasi mesh | 10-bit packed 3D integer cell key (`(gx<<20)|(gy<<10)|gz`) + 3-element scalar sorting network + numeric packed triangle signature | Pengurangan drastis churn GC pada decimation mesh besar |
| `src/engine/runtime/core.ts` | `FramePacingProbe.snapshot()` membuat `Array.from(...).sort(...)` tiap pembacaan telemetri p95 | Buffer pre-alokasi `sortScratch: Float64Array` | 0 alokasi GC pada pemantauan FPS & p95 Itel A70 |
| `src/engine/runtime/dynamicResolution.ts` & `batterySaver.ts` | Beban GPU konstan saat perangkat idle/panas | `DynamicResolutionScaler` (`0.55x–1.0x`) + `BatterySaverUtility` (throttle FPS idle/baterai rendah/tab tersembunyi) | Menjaga 30–60 FPS stabil dan menghemat baterai Android Go |

---

## 4. Pembersihan File & Folder Redundan (~58 MB Dirampingkan)

Setelah seluruh konsep, aset terkompresi, dan kontrak keamanan dilebur ke source utama dan `public/assets/optimized/`, berkas/folder redundan berikut telah dihapus:
- `archive-import/` (~24 MB arsip mentah yang telah dikompilasi ke `public/assets/optimized/`).
- `public/assets/aistudio/` (~21 MB snapshot dump HTML/MD/PNG lama).
- `studio-pwa/` (27 KB shell PWA lama yang digantikan oleh konfigurasi PWA root `public/manifest.webmanifest` & `public/sw.js`).
- Sisa file mentah & dokumen draf root (~13 MB): `18-basemodel.rar`, `atelier-character.glb`, `atelier.glb`, `atelier-warm-earth.glb`, `qipao.glb`, `atelier-joint-motion-audit.json`, `atelier-rig-audit.json`, `atelier-setup.json`, `bun.lock`, serta 5 draf desain lama root.
- Skrip & workflow ekstraksi arsip mentah yang tidak lagi digunakan (`run41-extract-archives.yml`, `extract_archives.py`, `validate_archive_manifest.py`, `test_archive_manifest_validator.py`).

---

## 5. Saran Rekomendasi Tahapan Pengembangan Selanjutnya

1. **Tahap 1 — Physical-Device Telemetry & Benchmarking (Itel A70 / Android Go Target)**
   - Jalankan build Android release (`:app:assembleRelease`) dan versi PWA WebGL pada perangkat fisik Unisoc T603 / PowerVR / Mali kelas bawah selama 15 menit bermain kontinu.
   - Catat kurva `FramePacingProbe.p95FrameMs`, suhu baterai, puncak PSS/VRAM (<280 MB), serta pastikan tidak ada *AudioTrack underrun*.
2. **Tahap 2 — Unifikasi JNI Native C99 & Signed Production Release**
   - Hubungkan modul `portable-core/` (`mungil.c`) langsung ke Android Kotlin `:app` melalui JNI agar simulasi fixed-point `Q16.16`, `MNG1` v2 CRC32, dan *broadphase* berjalan dengan paritas bit-eksak antar Android Native dan Web.
   - Konfigurasikan *Play App Signing* keystore terenkripsi pada secrets CI serta verifikasi deobfuscation mapping R8.
3. **Tahap 3 — Verified Emscripten WASM Bundle & Authenticated Cloud Save**
   - Kompilasi `portable-core/` ke `.wasm` di jalur build web untuk menggantikan fallback JS saat WASM didukung browser, dan uji penuh lewat Playwright headless Chromium.
   - Tambahkan endpoint `/api/saves` ber-HMAC / autentikasi token untuk sinkronisasi payload biner `MNG1` v2 lintas perangkat.
4. **Tahap 4 — Deterministic Rollback Netcode & LAN Co-op Multiplayer**
   - Manfaatkan sifat deterministik `Q16.16` + *Fixed Timestep* + serialisasi cepat `MNG1` v2 untuk menambahkan sinkronisasi input *rollback netcode* 2–4 pemain melalui WebRTC DataChannel (Web/PWA) dan UDP Discovery lokal (Android LAN).
