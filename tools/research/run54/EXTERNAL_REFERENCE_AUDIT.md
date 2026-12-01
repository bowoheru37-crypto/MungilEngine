# RUN54 — External Reference Audit and Adoption Plan

**Date:** 2026-12-01 (Asia/Jakarta)  
**Branch:** `research/run54-external-reference-audit-mainline`  
**Base:** current `main` at `8b54ee6058908e3e1c495105c474ce1d5294325c`  
**Purpose:** verify a high-value subset of external projects, map them to MUNGIL boundaries, and establish evidence-based adoption gates.

## 1. Scope and evidence boundary

This is a source-level repository and license-file audit of a selected shortlist, not a claim that all listed projects were cloned, built, benchmarked, security-audited, or integrated. GitHub repository metadata and license files were inspected for the entries marked **verified** in `REFERENCE_CATALOG.tsv`. Entries marked **pending** need another inspection pass; connector lookup failures are not evidence that a repository does not exist.

No third-party source code, binary, model, asset, or dependency is copied into MUNGIL by this research branch.

## 2. Correct source-stream boundaries

- **RUN32 web/Studio workspace:** remains a separately maintained canonical Library workspace. This Android/native GitHub repository is not its mirror.
- **Android/native source:** Kotlin + Jetpack Compose in `:app`; keep platform lifecycle, UI, SAF, permissions and Android-specific adapters here.
- **Portable core:** C99 under `portable-core/`; keep it independent of Android, browser APIs, renderer, audio, filesystem and networking.
- **WebAssembly/HTML export:** remains unverified. A portable C99 library is not by itself a working browser runtime or single-file HTML export.
- **External research:** keep upstream checkouts, experiments and benchmarks outside production source. Integrate only small, justified adapters or algorithms after review.

## 3. Verified reference shortlist

### Game runtime and rendering

| Reference | Verified license evidence | MUNGIL use | Decision |
|---|---|---|---|
| PlayCanvas Engine — https://github.com/playcanvas/engine | LICENSE file present; permission-style license text inspected. Treat as custom/MIT-style until full notice and all bundled assets are reviewed. | Runtime lifecycle, asset pipeline, renderer/resource ownership patterns. | **Study/adapt concepts.** Repository is very large; do not vendor engine. |
| Three.js — https://github.com/mrdoob/three.js | MIT LICENSE inspected. | Web 3D rendering adapter, glTF workflow, GPU resource lifecycle. | **Optional web sidecar only.** Do not add to C99 core or Android native baseline. |
| PixiJS — https://github.com/pixijs/pixijs | MIT LICENSE inspected. | 2D renderer, batching, texture/scene patterns for RUN32. | **Optional web renderer.** Benchmark low-end Android browser before defaulting to it. |
| GDevelop — https://github.com/4ian/GDevelop | Not verified in this pass. | Event-sheet authoring and no-code workflow concepts. | **Pending identity/license/source audit.** |
| Phaser — https://github.com/phaserjs/phaser | Not verified in this pass. | 2D scene, input, animation and asset-loading patterns. | **Pending identity/license/source audit.** |
| Babylon.js — https://github.com/BabylonJS/Babylon.js | Not verified in this pass. | WebGPU/WebGL scene, inspector and 3D asset concepts. | **Pending identity/license/source audit.** |
| melonJS — https://github.com/melonjs/melonJS | Not verified in this pass. | Lightweight 2D runtime patterns. | **Pending identity/license/source audit.** |

### Visual editor and workflow

| Reference | Verified license evidence | MUNGIL use | Decision |
|---|---|---|---|
| GrapesJS — https://github.com/GrapesJS/grapesjs | BSD-3-Clause style LICENSE inspected. | HTML/CSS block editor, style manager, component serialization. | **Study/adapt for web editor sidecar.** Check plugin and template licenses separately. |
| Puck — https://github.com/puckeditor/puck | MIT LICENSE inspected. | Typed component registry, JSON-backed visual editing and preview. | **High-fit candidate for RUN32.** Keep it optional; do not force React into native/portable core. |
| Rete.js — https://github.com/retejs/rete | MIT LICENSE inspected. | Node graph, visual scripting, typed connections. | **High-fit editor-side candidate.** Evaluate graph serialization and execution separately. |
| Blockly — https://github.com/google/blockly | Repository license file was not readable through this pass. | Beginner-friendly visual blocks and code generation. | **Pending license and integration audit.** |

### Local AI and inference

| Reference | Verified license evidence | MUNGIL use | Decision |
|---|---|---|---|
| WebLLM — https://github.com/mlc-ai/web-llm | Apache-2.0 LICENSE inspected. | Browser WebGPU LLM inference and streaming. | **Optional Tier 1 web adapter.** Feature-detect WebGPU; model download/RAM cost excludes it from default low-memory path. |
| Transformers.js — https://github.com/huggingface/transformers.js | Apache-2.0 LICENSE inspected. | Browser-side embedding, classification and selected vision/audio tasks. | **Optional Tier 0 adapter.** Select small quantized models; keep deterministic rules fallback. |
| ONNX Runtime — https://github.com/microsoft/onnxruntime | Lookup not verified in this pass. | Cross-platform inference backend. | **Pending source/license/build audit.** |
| wllama — https://github.com/ngxson/wllama | Lookup not verified in this pass. | Local GGUF/llama.cpp WASM route. | **Pending source/license/device audit.** |

### Physics, storage, security and media

| Reference | Verified license evidence | MUNGIL use | Decision |
|---|---|---|---|
| Rapier — https://github.com/dimforge/rapier | Apache-2.0 LICENSE inspected. | Physics behavior oracle and optional WASM/native comparison. | **Study/adapt first.** Do not introduce Rust/WASM dependency into the C99 core without a measured case. |
| Dexie.js — https://github.com/dexie/Dexie.js | Apache-2.0 LICENSE inspected. | IndexedDB persistence for browser projects and assets. | **Optional RUN32 storage adapter.** |
| DOMPurify — https://github.com/cure53/DOMPurify | Apache-2.0 LICENSE inspected. | Sanitize untrusted HTML before preview/import. | **High-priority web security dependency candidate.** Still require sandboxed iframe and restrictive CSP. |
| FFmpeg — https://github.com/FFmpeg/FFmpeg | Project states most files are LGPL-2.1-or-later; other files have differing licenses and build configurations may be GPL. | Offline media processing and format reference. | **Do not bundle by default.** Codec, patent, build-configuration and per-file license review required. |
| ffmpeg.wasm — https://github.com/ffmpegwasm/ffmpeg.wasm | MIT LICENSE inspected. | Browser media conversion and optional offline tools. | **Optional heavy sidecar.** Measure memory, CPU, worker/CSP requirements and mobile browser support. |
| Workbox — https://github.com/GoogleChrome/workbox | Not audited in this pass. | PWA precache/runtime cache patterns. | **Pending license, bundle and cache-invalidation review.** |

## 4. Adoption ranking

**P0 — security and integrity**
1. DOMPurify for HTML sanitization in the web preview/import path, paired with iframe sandboxing and CSP.
2. Exact-size save serialization and AABB property regressions are implemented and merged via PR #37; preserve caller-owned buffers and continue boundary/property testing.
3. Maintain atomic validation for imported projects, save data and archive entries.

**P1 — editor productivity**
1. Puck or GrapesJS: choose one primary component/page authoring model after a prototype comparison; avoid two overlapping page builders in the default bundle.
2. Rete.js: use for optional visual workflow/blueprint authoring; keep execution runtime schema-based and bounded.
3. Dexie.js: only for browser-side persistence where IndexedDB is the correct storage backend.

**P2 — optional graphics and AI**
1. PixiJS for a 2D web renderer prototype; compare with the existing RUN32 renderer before adoption.
2. Three.js for optional 3D web tooling, not the portable core.
3. Transformers.js as a small-model inference adapter; WebLLM only on capable WebGPU devices.
4. Rapier as a comparison/reference before implementing a bounded broad phase.

**P3 — expensive optional media**
- ffmpeg.wasm should be lazy-loaded, isolated from the editor's critical path and disabled on low-memory devices unless a measured use case justifies it.

## 5. Integration architecture

Use explicit interfaces rather than cross-importing upstream internals:

- `RendererAdapter`: capabilities, create/destroy resource, draw/submit, context-loss and fallback state.
- `ProjectDocument`: versioned JSON schema with bounded size/depth and stable IDs.
- `EditorAdapter`: map editor-specific JSON to/from the canonical project schema; never make editor serialization the engine's source of truth.
- `InferenceProvider`: capability probe, model metadata, load budget, cancellation, structured output validation and deterministic fallback.
- `StorageAdapter`: transactional read/write, quota handling, migration and export/import.
- `MediaWorker`: explicit input/output caps, cancellation, progress and worker teardown.

No adapter may bypass the canonical project/save validators or directly mutate portable-core memory.

## 6. Findings from the MUNGIL source audit

1. Mainline is RUN51 portable C99 plus merged Android hardening PR #31 and AABB primitives PR #32. RUN30 is not the current portable-core baseline.
2. The mainline serializer now computes the exact required output size from active entities, and rejects undersized buffers with `out_n` reset to zero. PR #37 merged this fix together with 3,000 deterministic AABB symmetry/translation-invariance property cases; GCC, Clang and Android CI passed.
3. PR #34 (RUN53 foundation hardening) is open. Its Android and GCC/Clang portable-core checks were observed successful. It changes Android state bounds, MCP reporting, projectile caps and portable-core regression tests; review its source diff before merge. Compared with current main at this audit update, its branch has 17 commits ahead and 3 behind; fresh synchronization and complete source review are required before considering merge.
4. RUN53 save-format v2 is a plan, not an implemented format. Keep v1 compatibility until a separate versioned migration is tested with golden fixtures and malformed-input fuzzing.
5. RUN52 documentation already identifies RUN54 broad-phase candidate generation as a follow-up. Do not start a full physics solver before comparing fixed-capacity uniform grid and sweep-and-prune under representative entity distributions.
6. Repository tree contains 2,284 tracked blobs and substantial historical `archive-import/` content. No deletion or archive compaction is justified by this audit alone.

## 7. Next implementation sequence

1. PR #37 is merged; retain the exact-size serializer and AABB property coverage as mainline regression gates.
2. Review PR #34 as a separate Android/native hardening change; synchronize its 17-commit branch to latest main, inspect all changed code and rerun Android plus portable-core CI before merge.
3. Keep RUN53 save-format v2 separate; require v1 golden fixtures, header/payload corruption tests, atomicity tests and GCC/Clang sanitizers before implementation.
4. PR #39 contains the opt-in RUN54 broad-phase benchmark and explicit GCC/Clang CI build-and-run coverage; merge only after all fresh checks, including Android, pass.
5. Build one small RUN32 editor prototype comparing Puck and GrapesJS against the canonical project schema; do not add both to the production bundle.
6. Create browser/HTML/WASM export verification separately: browser smoke test, CSP test, offline reload, memory limits, download/export and mobile Chrome checks.
7. Only integrate an upstream package after pinned commit, license/notices, dependency audit, reproducible build and device/browser benchmark are recorded.

## 8. Acceptance gates

- Every accepted reference has canonical URL, immutable commit/tag, license identifier and notices, maintenance snapshot, dependency/build footprint and reason for adoption.
- No unlicensed assets, sample media, fonts or models are copied with source code.
- No external library is added to the portable C99 core unless it is platform-neutral, bounded, independently tested and demonstrably necessary.
- No feature is called offline-capable until tested with network disabled after initial setup.
- No performance improvement is claimed without measured p50/p95/p99 frame time, peak memory, startup time and device/browser details.
- Existing RUN32, Android and portable-core tests remain independent regression gates.

## 9. Explicitly not done

No external repository was cloned or built in this pass. No Android APK was built here. No physical device, browser, emulator, WASM or HTML export was tested. No external code was copied. PR #37 was merged after fresh GCC, Clang and Android checks passed. No third-party source was copied, and no historical files or archives were deleted.
