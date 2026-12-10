# MungilEngine

MungilEngine is a lightweight, mobile-first 2D / 2.5D / 3D game creation and runtime project. Its priorities are bounded resource use, deterministic gameplay, offline-capable authoring, validated asset pipelines and explicit platform boundaries.\n\n**World-engine implementation roadmap:** [11-layer canonical roadmap, current evidence, mobile capability tiers and integration backlog](docs/MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md).

## Current engineering status — 10 December 2026

**Verified main:** `d7c7e452fad5588531ff975c8ca0c04409eac91e`.

- **Canonical source and hosting:** `bowoheru37-crypto/MungilEngine`, branch `main`; canonical Vercel project `mungil-engine` (`prj_PEcAIJYV9Mc8jWNVZY68CPyxgHy6`). No mirror is accepted as a substitute.
- **Main CI baseline:** 586 tests passed, 0 failed, 1 skipped; TypeScript check and production build passed. Android JVM/debug/release/R8, GLES3 instrumentation API 36 and API 21 emulator install/launch smoke for debug and minified release APKs passed. Cloud Run container build/smoke passed; actual Cloud Run deployment remains unconfigured.
- **Android API 21:** PR #307 merged to main as `d7c7e45`. Main now declares `minSdk 21`. The API 21 R8 crash was fixed by isolating the API 24 frame-metrics listener in a kept/non-inlined adapter; the API 21–22 connectivity fallback is retained. Physical low-end device profiling, ARMv7/ARM64 coverage and thermal/battery/soak testing remain.
- **Vercel:** Production deployment `dpl_B74rhEi5NQi3weZyTcfyzSLxGKa4` for `d7c7e45` is `READY`. The security-readiness preview `dpl_F3Hod7vpGdxfitbvPT6SJZQEe6Ha` also reached `READY`; TypeScript 7 TS2688 was fixed using explicit `typeRoots`. Production and preview HTTP smoke requests still return Vercel Security Checkpoint 429, so application runtime health was not observed. 97 environment-variable entries were inspected without decrypting values; `MUNGIL_API_TOKEN`, Upstash Redis URL/token, OAuth/Base44 and provider API credentials are empty. See [Vercel testing and release gates](docs/VERCEL_TESTING_AND_RELEASE_GATES.md).
- **PR #314 — production readiness hardening:** open; one commit behind main and mergeable at last comparison. Production readiness now requires a valid server Bearer token and reachable shared Upstash quota store; process-local fallback is development/test-only. Regression tests cover missing/weak token, missing shared quota and draining. Bun 1.4.4 frozen install, 586-test suite, lint, build, failover smoke and Cloud Run local production emulation passed. Live Vercel runtime smoke and real Redis multi-instance validation remain blocked by access/credentials.
- **Provider PRs:** #287 includes the full changed-file set of #285 and is 17 commits ahead of it; #287 is the superset. Do not merge both independently. PRs #283 and #284 also edit `.env.example`; reconcile those entries once. Against main `d7c7e45`, #287 is 31 ahead / 23 behind, #285 is 14 ahead / 23 behind, and #283/#284 are each 2 ahead / 23 behind. All require revalidation against current main.
- **Open PRs:** #314, #287, #285, #284 and #283. PR #307 is merged; PR #277 was merged on 9 December; PR #164 was closed without merge. Re-query exact head SHA, branch drift, review threads and CI before merge.
- **Open issues:** #106, #110, #113, #114, #121, #134, #183 and #265. Backend identity/tenant authorization (#110), LM Studio SDK/Zod advisory remediation (#183), compiler/backend parity (#114/#265), physical low-end Android validation and complete MCP Streamable HTTP conformance (#121) remain open.
- **MungilLang support boundary:** bounded lexer/parser, immutable AST, scalar Typed IR, verifier, optimizer, evaluator, MBIN2 v2 VM and WAT/WASM backend are implemented for tested subsets. The TypeScript math reference library is not yet a fully callable cross-target standard library. Aggregate/vector/matrix language types and complete C99/WASM/Kotlin parity remain incomplete.
- **Branch protection:** no branch protection setting was changed during this continuation.

**Release disposition: HOLD.** Main's Android API 21 emulator acceptance now passes, and production deployment is READY, but neither proves real production backend readiness. Missing API/Redis/provider credentials, tenant authorization, Vercel runtime checkpoint, LM Studio/Zod security remediation, physical-device profiling and provider multi-instance validation remain release gates.

**Security hardening merged — 7 Desember 2026.** PR #171 telah di-squash merge ke `main` pada commit `7517892c8d4e6d471925da848b70e34923ed0dfc`. Express mempercayai tepat satu hop reverse proxy Vercel untuk resolusi IP klien, dengan default nol hop pada hosting lain dan override tervalidasi `MUNGIL_TRUST_PROXY_HOPS=0..8`. Regression tests membuktikan konfigurasi hop dan bucket rate-limit terpisah per IP. Source candidate `f5761de72c3a609ba0fcaa9981bb93c8cc99c4b4` lulus Web Node 22/24 (329 tes masing-masing), type-check, production build, importer tests, security/static scan, Android JVM/debug/release/R8/GLES3 API 36, empat CodeQL analyzer (0 SARIF result tiap analyzer) dan Dependency Review. Pada run pasca-merge untuk `main`, Node 22/24, Android JVM/build, Dependency Review dan CodeQL C++/Actions/JavaScript-TypeScript telah lulus; GLES3 instrumentation dan CodeQL Java/Kotlin masih berjalan pada waktu catatan ini. Preview branch PR pada project `mungil-engine` sempat READY, tetapi itu bukan deployment produksi; dua project mirror tidak membangun commit tersebut. **Perubahan ini memperbaiki IP-based throttling, bukan autentikasi atau kuota terdistribusi. Release tetap HOLD.**

**Audit lanjutan repository — 7 Desember 2026, 17:05 WIB (Asia/Jakarta).** Audit kondisi main mencatat tujuh issue terbuka (#106, #110, #113, #114, #121, #123, #134), PR Base44 draft #164, bypass autentikasi berbasis Origin/Referer, dan lockfile Bun yang tidak sinkron. PR #170 kini juga mengimplementasikan Android Runtime Diagnostics lokal: agregasi frame, memori, CPU, thermal, baterai, konektivitas, operasi penting, ring event, persistensi dan ekspor JSON. Exact-head CI PR #170 pada commit `bba855da1fe17562f6ef80ebdb62828e63a9abc0` telah lulus: Android JVM tests, debug/release APK, R8, GLES3 instrumentation API 36, Node 22/24, CodeQL (C++/Actions/Java-Kotlin/JavaScript-TypeScript) dan Dependency Review. Pengujian low-end perangkat fisik dan overhead telemetri tetap belum diverifikasi. Rincian ada di [Continuation Audit](docs/CONTINUATION_AUDIT_2026-12-07.md) dan [Android Runtime Diagnostics](docs/ANDROID_RUNTIME_DIAGNOSTICS.md). Preview Vercel masih gagal karena batas kuota deployment (`build-rate-limit`), bukan kegagalan source CI. Release tetap HOLD karena blocker keamanan, dependency dan bukti perangkat fisik masih terbuka.

**Stabilisasi dan optimasi repository — 7 Desember 2026, 16:56 WIB (Asia/Jakarta).** Pada pass ini PR #168 dan PR #169 telah berhasil digabung ke `main`. PR #169 memensiunkan enam file sumber/test Android yang terbukti tidak dipakai dari package duplikat `com.example.engine`, memindahkan satu cakupan tes unik ke canonical `ai.mungil.engine`, memperbaiki pengaman pemangkasan branch, dan memperbarui catatan tata kelola. Verifikasi exact-head PR #169 (`73a6df962a347db9bb602ae3390bf8b1a78927cd`) lulus: 315/315 tes pada Node 22 dan 315/315 pada Node 24, type-check, production web build, static analysis, Android JVM tests, debug/release APK assembly, R8 mapping, GLES3 instrumentation API 36, Dependency Review, dan empat CodeQL analyzer dengan 0 hasil SARIF. Custom repository security scan melaporkan 0 error dan 0 warning. Merge PR #169: `784ea5842a57e72cf7c67da99113b501a88d8004`.

**Status release: HOLD — versi 7.1.0 belum disetujui untuk produksi.** Audit dependency menemukan `vite-plugin-pwa@2.0.0` → `workbox-build@7.4.1` dengan `glob@11.1.0` dan rentang `minimatch` terdampak advisory; `bun.lock` juga tidak sinkron dengan `package.json`, sementara CI saat ini melakukan instalasi npm tanpa lockfile dan menonaktifkan npm audit. Perbaikan kompatibel upstream dan lockfile reproducible masih diperlukan. Issue #110 juga masih mencatat bypass autentikasi browser melalui Origin/Referer serta belum adanya distributed quota/spend control. PR #164 masih menunggu validasi kontrak autentikasi Base44 dan otorisasi per-user/per-project. Pengujian kredensial provider nyata, production smoke test, dan soak/performance pada perangkat fisik kelas rendah belum tersedia. Hasil CodeQL nol dan custom scan bersih tidak berarti semua risiko dependency atau deployment telah dihilangkan.

**Snapshot historis main (audit sebelumnya):** `78797f49432d6961406d1f8c4141fcd6bf3905b9`; snapshot tersebut telah digantikan oleh audit 8 Desember 2026 di bawah. Status PR/issue dan bukti CI terbaru dicatat di [Master product and engineering roadmap](docs/MASTER_PRODUCT_ROADMAP.md). Daftar branch yang aman dipangkas dan branch yang harus dipertahankan dicatat di [Repository maintenance](docs/REPOSITORY_MAINTENANCE.md).

## Qolbu AI Academy

The in-app Qolbu AI Guide uses the existing bounded knowledge base and MCP router. Its evidence policy, 12-layer curriculum, Zero-GC and MPAK7 teaching notes, and research standards are documented in [Qolbu AI Academy](docs/QOLBU_AI_ACADEMY.md). Answers distinguish implemented behavior, tested behavior, design targets and unverified work. Guide retrieval reuses the existing in-process MCP `mungil.explain_engine` dispatcher and exposes repository source links; it does not open a separate MCP session.

## Platform architecture

| Layer | Current implementation | Boundary |
|---|---|---|
| Web Studio and game runtime | React, TypeScript, Vite, Three.js | Authoring, browser gameplay, local asset tools and PWA |
| Android host | Kotlin, Jetpack Compose, Gradle | Native UI, lifecycle, input, audio and GLES integration |
| Portable core | C99 under `portable-core/` | Independently tested deterministic core; not yet the Android app runtime |
| Browser portable target | Emscripten / WebAssembly adapter | Narrow versioned C ABI; not a second hand-maintained engine |
| Assets | `public/assets/`, asset tooling and import pipeline | Validated source assets and derived runtime packages |

A shared product architecture does not imply one binary or identical platform capability. See [Architecture](docs/ARCHITECTURE.md).

## Current capability snapshot

- **Game creation:** structured game-spec and scene-planning foundations, deterministic prompt analysis, generation panels and explicit adapters.
- **Gameplay:** fixed-step systems, movement/combat states, enemy AI foundations, deterministic navigation and 2D/3D game views.
- **3D assets:** canonical 29-bone humanoid rig, GLB validation, LOD foundations, bounded mesh import and 43 procedural animation profiles with retargeting/playback and GLB export.
- **Asset Workshop:** multi-file & bounded ZIP import, metadata-only IndexedDB inventory, on-demand selected-asset loading, static GLB/OBJ/media preview, one-tap live gameplay slot binding (`Apply` / `Apply & Play`), individual downloads and size-capped selected-asset ZIP export.
- **Unified Media Studio:** includes real-time 12-style procedural art filter thumbnail carousel (`Scene` & `Sprite` preview sources) synced to the live game engine, alongside offline-first image, music, video, and concept authoring.
- **Cloud Save & Offline Sync:** Firebase Authentication + Firestore cloud backup (`users/{uid}/saves/{slotId}`) paired with local checksummed persistence, monotonic progress merge, and automatic offline queue flush on reconnect.
- **Game/Assets Library:** project and asset management with local deletion and transactional selected-asset deletion.
- **Web Binary/WASM:** bounded binary inspection/search and WebAssembly validation-only inspection; not a general-purpose native-code execution environment.
- **Portable core:** C99 3D math, bounded scene hierarchy and geometry-query foundations, save and compression primitives.
- **Image generation:** local Stable Diffusion/Forge and ComfyUI, hosted Cloudflare FLUX.2 and Stability AI, plus an explicitly procedural local-fast-raster fallback. Provider credentials stay server-side; the fallback is not diffusion.
- **Local & Hybrid AI (LM Studio):** Web backend and Studio UI integrate `@lmstudio/sdk` (`v2.1.0`) with OpenAI-compatible HTTP fallback, model probe/load/unload, SSE streaming, tokenization, embeddings, and strict endpoint validation; Android wires `LmStudioProvider` + `HybridGamePlanner` into `MainViewModel` and `StudioAgentTab` on `Dispatchers.IO` while keeping offline `LocalAiCore` Tier 0 authoritative. Live desktop LM Studio daemon RPC and Android Gradle JVM compilation remain `NEEDS VERIFICATION` outside this Node container.
- **Rendering/audio & responsive UI:** Android GLES3 primitive slice, Canvas fallback, bounded audio resources, procedural audio foundations, and adaptive Auto/Portrait/Landscape mobile-first layout (`44px` touch targets, compact landscape chrome).

A feature marked partial or planned must not be described as production-complete. See [Features and assets](docs/FEATURES_AND_ASSETS.md).

## Development quick start

```sh
npm install --prefer-offline --no-package-lock --no-audit --no-fund
npm test
npm run lint
npm run build
npm run assets:optimize
bash scripts/run-security-scan.sh
bash scripts/run-static-analysis.sh
```

Android and portable-core build instructions are in [Development and quality](docs/DEVELOPMENT_AND_QUALITY.md).

## Documentation

- [Documentation index](docs/README.md)
- [Mungil AI Development Center](docs/ai/MUNGIL_AI_DEVELOPMENT_CENTER.md)
- [Architecture and subsystem ownership](docs/ARCHITECTURE.md)
- [Features, AI, gameplay and assets](docs/FEATURES_AND_ASSETS.md)
- [Technical formats and runtime contracts](docs/ENGINE_TECHNICAL_CONTRACTS.md)
- [Master product and engineering roadmap](docs/MASTER_PRODUCT_ROADMAP.md)
- [Development, verification and quality gates](docs/DEVELOPMENT_AND_QUALITY.md)
- [Vercel backend deployment](docs/BACKEND_PROVIDER_VERCEL.md)
- [Vercel testing and release gates](docs/VERCEL_TESTING_AND_RELEASE_GATES.md)
- [Multi-platform failover and disaster recovery](docs/MULTI_PLATFORM_FAILOVER_DR.md)
- [Android runtime diagnostics and low-end device profiling](docs/ANDROID_RUNTIME_DIAGNOSTICS.md)
- [Roadmap and live repository status](docs/ROADMAP_AND_STATUS.md)
- [Research and provenance](docs/RESEARCH_AND_PROVENANCE.md)
- [Repository maintenance and branch cleanup](docs/REPOSITORY_MAINTENANCE.md)

## Operating principles

1. Maintain one canonical owner for every domain contract and mutable state.
2. Keep deterministic simulation independent of rendering cadence, network access and model inference.
3. Bound untrusted input, memory, decompression, work queues, concurrency and execution time.
4. Validate before committing imported or generated data; failed operations must not partially mutate the live project.
5. Keep provider credentials and model weights out of the client bundle and Git.
6. Measure performance on target hardware; CI correctness is not a physical-device benchmark.
7. Preserve compatibility with versioned contracts and migration fixtures.
8. Report implemented, partial, planned and unverified capabilities separately.

## Operational caveats

- Android minimum SDK is API 24; the portable C99 core remains independently built and is not wired into the Android app runtime.
- Android GLES3 is a bounded primitive-renderer slice, not full renderer parity. WebGL2 parity, material/shader depth, full GLB runtime integration and physical-device performance evidence remain separate gates.
- Asset Workshop processing is local browser-side. It does not provide backend storage, malware scanning, Android-native ZIP intake or support for every archive codec.
- The current browser Origin/Referer allow-list is not authentication: direct clients can forge these headers and bypass the API-token path. Expensive public provider routes remain a P1 security blocker until real identity/session authentication or a deliberate public-abuse-control design is implemented.
- **PR #277 (merged 9 December 2026)** added the local 384-bit MUNGIL_API_TOKEN generator, a server-only GameProject gateway to Qolbu Core, bounded JSON parsing after gateway authentication, POST/PUT integration coverage and the ZIP descriptor regression fix. This separate Bearer-token gateway does not establish end-user identity or tenant ownership and does not eliminate the browser Origin/Referer bypass on other routes. PR #164 (Base44 gateway) was closed without merge; Base44 credentials, upstream endpoint, per-user/project authorization and production connectivity remain unverified.
- Process-local rate/concurrency limits are not distributed quotas or provider spend ceilings.
- PR #168 Vercel preview status contexts passed on its exact head; preview status is not a production smoke test. Production deployment and post-deploy API/provider smoke tests remain unverified.
- The Asset Workshop UI now lists metadata through an IndexedDB cursor and loads only the selected/downloaded blob. The legacy `listRegisteredAssets()` API remains available but is deprecated because it still materializes all blobs; new UI code must use metadata-only listing.
- MCP supports both the stateless `2026-07-28` JSON POST endpoints (`server/discover`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `prompts/list`, `prompts/get`, `MCP-Protocol-Version` response header, 10 bounded tools, 3 read-only resources, 2 prompt workflows) and the legacy initialize/session route (`2024-11-05` / `2025-03-26` / `2025-11-25`). Full Streamable HTTP GET/SSE framing, `Last-Event-ID` resumability, MRTR/`input_required`, and task cancellation remain unimplemented (#121).
- Main branch protection was not modified during this continuation. Current merge prerequisites are tracked in the live status document.
- Absolute zero-crash, zero-OOM or zero-vulnerability claims are not made.


**Execution update (superseded):** The earlier PR #201/#202 inventory below records a prior checkpoint and is not the current PR disposition. See the live audit block at the end of this README.


**Vercel security update — 8 December 2026:** Both linked projects now have Firewall enabled, Bot Protection challenge, and an aggregate 300 requests/minute/IP edge guard for `/api` and `/v1`. Both production deployments target the same `main` commit; environment secrets remain unverified and were not decrypted. See [Master Product Roadmap](docs/MASTER_PRODUCT_ROADMAP.md). Release remains on hold pending production identity, Redis and live API acceptance.


**Latest merge — 8 December 2026:** PR #202 (bounded read-only ISO-9660 inspector) merged as `17accfb534084e4babc9d89b274514caeecb43e1` after Web Node 22/24, Android JVM/GLES3, CodeQL, Dependency Review and Cloud Run checks passed. Current main's Vercel production deployment is blocked by both linked projects' daily deployment quota; production still points to `d2889d25f0bd9cf96e12c082ac74abd0890866db`. Release remains on hold. See [Master Product Roadmap](docs/MASTER_PRODUCT_ROADMAP.md).


## Live repository status — 8 December 2026 (Asia/Jakarta)

**Verified main baseline:** `e7eb9caca390daf73edcc071f414da3e2227f3f2` (after PR #204 and #206; PR #201 and #202 are also merged).

**Merged in the current continuation:** PR #201 (shared cross-platform conformance fixture), #202 (bounded read-only ISO-9660 inspector), #204 (Node.js 26 CI/runtime compatibility), and #206 (Canvas2D sprite, camera, animation and tilemap path). PR #203 remains the documentation reconciliation under review; it is not yet merged.

**Open pull requests at this audit:** #164 (draft Base44 gateway), #203 (README/master roadmap refresh), #205 (adaptive game production and asset acquisition planning), #207 (compiler/MBIN2 conformance), #210 (Typed IR verifier hardening), #211 (autonomous game production compiler and asset graph), and #213 (live repository status documentation). These branches have separate scopes and must be reviewed against current main and exact-head CI before merge.

**Active engineering issues:** #106, #110, #113, #114, #121, #134 and #183. Security identity/tenant authorization, distributed quota and provider spend controls, reproducible dependency installation/advisory remediation, full canonical-contract parity, and compiler/VM differential acceptance remain release gates.

**Workspace continuation pass (verified locally in Web Node container):**
- **Canonical Contracts (#113):** `src/engine/canonicalContracts.ts` unifies versioned simulation phases, audio bus caps, scene graph bounds, and Mungil VM budgets via `verifyCrossSubsystemConformance` without top-level circular initialization (`mcpToolCount = 10` enforced at runtime).
- **Mungil Language & WAT/WASM (#114):** `src/engine/mungilLang.ts` and `src/engine/mungilWatBackend.ts` add `enum` declarations + `Enum.Member` resolution, counted `for ..` / `..=` loops (with constant-bound countdown MBIN2 parity + dynamic loop Typed IR/WAT execution), `sign()` across Typed IR, WAT, and 32-bit MBIN2 lowering, `MGLW002` unused local variable warnings, the `enum_for_patrol` preset, and 64-sample seeded IR/MBIN2/WASM differential tests. Module imports, structs, vector types, native LLVM codegen, and JIT remain open.
- **MCP Protocol & Router (#121 / #123):** `src/engine/mcpRouter.ts`, `src/engine/mcpModernProtocol.ts`, and `server.ts` expand the bounded catalog to 10 tools (`mungil.verify_canonical_contract`, `mungil.compile_and_run_mungil`), 3 read-only JSON resources, and 2 prompts with shared plain-record/bounded-JSON checks and `MCP-Protocol-Version: 2026-07-28` HTTP response headers, covered by fail-closed `/api/mcp` integration tests.
- **Unverified outside this Node container:** Android Gradle/GLES3 JVM & APK suites, native C99 sanitizers, live Upstash Redis atomic quota coordination, live paid Gemini/LM Studio endpoints, and physical Itel A70 profiling.

**Release disposition: HOLD.** Green source CI or a ready preview does not establish production readiness. Production identity, live API/provider smoke tests, distributed controls, dependency remediation and physical low-end device profiling remain unverified or incomplete. Main branch protection was not changed.
