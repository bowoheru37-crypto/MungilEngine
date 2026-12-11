# MungilEngine

MungilEngine is a lightweight, mobile-first 2D / 2.5D / 3D game creation and runtime project. Its priorities are bounded resource use, deterministic gameplay, offline-capable authoring, validated asset pipelines and explicit platform boundaries.

**World-engine implementation roadmap:** [11-layer canonical roadmap, current evidence, mobile capability tiers and integration backlog](docs/MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md).

## Current engineering status — 12 December 2026

**Current main baseline before this documentation refresh:** `f653335d88fddbd785bc55f134309bc2e002aa3f` (includes the 12 December continuation audit). The single live repository status, active issues, merge evidence and ordered integration backlog are maintained in [Roadmap and Live Repository Status](docs/ROADMAP_AND_STATUS.md) and the [World Engine implementation roadmap](docs/MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md).

- **Repository:** `bowoheru37-crypto/MungilEngine`, canonical branch `main`.
- **Merged deliveries:** #357 (Google AI Studio workflow guidance), #358 (fixed-capacity SoA ECS), #360 (unified standard gamepad map) and #361 (2D/2.5D prompt-to-playable factory).
- **Build & Play:** the 2D/2.5D prompt flow now validates the Adaptive Game Plan, GameSpec and production asset graph, builds the canonical fixed-step playable world and starts that same world in the Play viewport. It works with deterministic/offline generation when optional AI services are unavailable.
- **Input:** the browser runtime auto-detects touch, keyboard and standard Gamepad API input; no per-device button remapping is required for those supported browser inputs. This is not native console SDK/devkit certification.
- **Asset boundary:** built-in/procedural assets support the immediate playable vertical slice. External art/audio/model asset nodes still remain planned/pending until generated, imported and registered as real asset files. Arbitrary 3D blueprint gameplay rules are not yet connected to the separate procedural 3D sandbox.
- **Web/Android/quality CI:** exact-head PR CI for #360 and #361 passed Node 22/24/26 tests, type-check/build, CodeQL, Dependency Review, Android build/instrumentation and API 21 compatibility. Cloud Run container image smoke tests passed.
- **Deployment:** Cloud Run actual deployment was skipped because deployment configuration/secrets were unavailable. Vercel production health for the current main SHA has not been independently verified; green source CI does not imply a live production deployment.
- **Platform/release:** Android `minSdk 21` remains the declared floor; emulator compatibility does not replace physical low-memory ARMv7/ARM64, thermal, battery and long-session validation. Native desktop/console packaging and console certification remain unverified.
- **Security/release:** production identity/CSRF, tenant authorization, shared distributed quotas, provider credential validation, live abuse controls, production smoke tests and real device certification remain release gates. PR #330 remains Draft and is not mergeable.

**Release disposition: HOLD.** Do not report unverified features as complete.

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

- **Game creation:** structured GameSpec and scene planning plus a validated 2D/2.5D prompt-to-playable factory that sends the generated blueprint into the canonical fixed-step runtime; external asset graph tasks remain pending.
- **Gameplay:** fixed-step systems, movement/combat states, enemy AI foundations, deterministic navigation and 2D/3D game views.
- **3D assets:** canonical 29-bone humanoid rig, GLB validation, LOD foundations, bounded mesh import and 43 procedural animation profiles with retargeting/playback and GLB export.
- **Asset Workshop:** multi-file & bounded ZIP import, metadata-only IndexedDB inventory, on-demand selected-asset loading, static GLB/OBJ/media preview, one-tap live gameplay slot binding (`Apply` / `Apply & Play`), individual downloads and size-capped selected-asset ZIP export.
- **Unified Media Studio & Playable Worlds:** includes the Build & Play prompt-to-playable 2D/2.5D path, real-time 12-style procedural art filter thumbnails (`Scene` & `Sprite` preview sources), offline-first image/music/video authoring, and interactive **Worlds** (`src/engine/playableWorld.ts`) supporting an instant offline 2.5D perspective simulator with synchronized Web Audio wind/footsteps plus optional online Genie 4 (`models/genie-4`) WebRTC streaming via server-minted ephemeral tokens (`POST /api/ai/playable-world/session`). The prompt vertical slice uses built-in/procedural runtime assets; external production assets remain pending.
- **Cloud Save & Offline Sync:** Firebase Authentication + Firestore cloud backup (`users/{uid}/saves/{slotId}`) paired with local checksummed persistence, monotonic progress merge, and automatic offline queue flush on reconnect.
- **Game/Assets Library:** project and asset management with local deletion and transactional selected-asset deletion.
- **Web Binary/WASM:** bounded binary inspection/search and WebAssembly validation-only inspection; not a general-purpose native-code execution environment.
- **Portable core:** C99 3D math, bounded scene hierarchy and geometry-query foundations, save and compression primitives.
- **Image generation:** local Stable Diffusion/Forge and ComfyUI, hosted Cloudflare FLUX.2 and Stability AI, plus an explicitly procedural local-fast-raster fallback. Provider credentials stay server-side; the fallback is not diffusion.
- **Local & Hybrid AI (LM Studio):** Web backend and Studio UI integrate `@lmstudio/sdk` (`v2.1.0`) with OpenAI-compatible HTTP fallback, model probe/load/unload, SSE streaming, tokenization, embeddings, and strict endpoint validation; Android wires `LmStudioProvider` + `HybridGamePlanner` into `MainViewModel` and `StudioAgentTab` on `Dispatchers.IO` while keeping offline `LocalAiCore` Tier 0 authoritative. Live desktop LM Studio daemon RPC and Android Gradle JVM compilation remain `NEEDS VERIFICATION` outside this Node container.
- **Rendering/audio & responsive UI:** Android GLES3 primitive slice, Canvas fallback, bounded 16-voice Web Audio BGM/SFX synthesis (`playTelegraph`, style chiptune sequencer, voice-drop diagnostics), zero-GC 2D/3D particle bursts (`vfxParticles.ts`) on enemy defeats and Light Shard pickups, adaptive Auto/Portrait/Landscape mobile-first layout (`44px` touch targets, compact landscape chrome), and Vite vendor chunk splitting (`three-vendor`, `genai-vendor`, `wasm-tools`, `firebase-vendor`, `ui-vendor`, `react-vendor`).
- **Persistent Log & Debug System:** `MungilDiagnostics` connects to browser IndexedDB/`localStorage` persistence and authenticated, secret-redacted server rotating NDJSON files (`/api/diagnostics/logs`) with automated conflict/performance triage in `Vault -> Tools -> Logs & Debug`.
- **Kinetics, Physics & Procedural Ecosystem:** `src/engine/mungilStdMath.ts` provides analytical damped spring-damper kinetics, continuous swept-circle TOI, and elastic collision impulse resolution; `src/engine/proceduralEcosystem.ts` generates deterministic seeded biomes and Tier-0 `CanonicalSceneGraphContract` scenes; `mungilLang.ts` includes straight-line physical-register peephole compaction alongside IR reachability pruning and `MGC1` compact encoding.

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

- Android minimum SDK is API 21; the portable C99 core remains independently built and is not wired into the Android app runtime.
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
