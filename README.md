# MungilEngine — Lightweight AI-Assisted 2D / 2.5D / 3D Game Studio

MungilEngine combines a Web/PWA Studio, Android host, TypeScript game systems, a portable C99 core and an evolving WebAssembly path. Priorities are bounded resource use, deterministic behavior, offline-capable workflows, compatibility and verifiable quality.

> A platform is supported only when its adapter, build, automated tests and target-device/browser smoke checks are documented. Shared source does not imply one binary or identical hardware/SDK support.

## Architecture

| Layer | Current implementation | Scope |
|---|---|---|
| Web & Studio | React 19, TypeScript, Vite, Three.js | Authoring UI, generator workflows, Web runtime and PWA |
| Game systems | src/game/, src/engine/ | Gameplay, movement, AI, importers, humanoid and concept tooling |
| Portable core | portable-core/ (C99) | Independently tested native core; WASM adapter is a target, not proof of full runtime parity |
| Android host | Kotlin, Jetpack Compose, Gradle | Native lifecycle, input/audio/render integration; minSdk 24 |
| 3D rendering | Backend-neutral contracts and bounded Android GLES3 slice | Partial primitive renderer; full material/asset parity and physical-device profiling remain open |
| Assets | public/assets/ and scripts/ | Asset validation, optimization and runtime decoding |

## Implemented capability areas

- **Binary/assembly & typed `.mg` language foundation:** legacy 16-bit bytecode VM, 32-bit register assembly compiler/VM (`MBIN2` v2), bounded sandbox memory, gas-limited execution, plus the typed `.mg` source frontend (`src/engine/mungilLang.ts`) with bounded lexer/parser, type checking (`i32`, `q8`, `bool`, `void`), capability gating, deterministic Typed IR optimization (constant folding + DCE), reference IR oracle, and native MBIN2 lowering. WASM and native LLVM/machine-code backends remain planned.

- **Game Studio and generation:** multi-agent game blueprint workflow, project/spec types, generator panels and asset-routing foundations.
- **Prompt intelligence:** deterministic Indonesian/English intent classification, signal/constraint extraction, ambiguity/conflict reporting, bounded input and checksum provenance; versioned opt-in adapters to Generator Studio and humanoid options.
- **Humanoid generation:** procedural skinned humanoid generation, rig/clip foundations, GLB import/export/validation and LOD tooling. See docs/PROFESSIONAL_HUMANOID_GENERATOR.md.
- **Gameplay and AI:** universal movement/combat state model, enemy/NPC AI foundations, gameplay bridge, navigation and crowd-avoidance components.
- **Math and collision:** portable 3D math, AABB/capsule/swept collision primitives, scene hierarchy and geometry query work, broadphase structures.
- **Rendering:** backend-neutral render/resource contracts, CPU culling and Android GLES3 indexed primitive slice with EGL/lifecycle instrumentation. Not full renderer parity.
- **Audio and audiovisual assets:** AudioTrack PCM integration, audio asset decoding and mixer foundations; advanced mixer/spatial audio remains staged.
- **Storage and import security:** versioned MNG1 save format, checksum validation, bounded archive handling, importer validation and HTML sanitization foundations.
- **Asset pipeline:** optimized mesh/audio packages, GLB validation and import/export utilities; the Asset Workshop adds local ZIP intake, model/media preview and selected-file ZIP export.
- **Cross-platform foundations:** TypeScript/React Web Studio, Kotlin Android host, C99 portable core and WASM-facing adapter contracts.

See docs/QUALITY_GOVERNANCE_AND_FEATURE_MATRIX.md, docs/DEVELOPMENT_ROADMAP.md and docs/ENGINE_BENCHMARK_COMPARISON_TOP10.md for maturity and remaining acceptance gaps.

## Asset Workshop: ZIP import, preview and export

The Studio exposes an **Asset Workshop** tab for local game-asset packs. It accepts standard single-disk ZIP archives using STORE or DEFLATE compression, validates every central/local entry pair, checks CRC-32, and rejects traversal, duplicate case-folded paths, symlinks/special files, encrypted entries, ZIP64, unsupported methods, malformed descriptors and excessive expansion.

Default intake budgets: 48 MiB compressed archive, 256 entries, 24 MiB per entry, 64 MiB total expanded data and a 120:1 maximum compression ratio. Devices reporting 2 GiB or less memory use tighter limits (24 MiB archive, 128 entries, 16 MiB per entry, 32 MiB expanded). These are browser-side budgets, not server upload quotas.

- GLB 2.0 models reuse the existing `preflightGltf` and `loadStandardizedGlbFromBytes` path. The byte-loading path now rejects non-embedded buffer/image URIs so an imported model cannot cause unexpected external network fetches.
- PNG/JPEG/WebP/AVIF images and WAV/OGG/MP3/M4A audio receive signature checks before browser preview. Other asset files remain downloadable as bytes; script/executable-like extensions are excluded.
- The viewport renders on demand (selection, orbit/pan/zoom input and resize), caps pixel ratio, disables antialiasing/shadows and disposes model/GPU resources when the view is released. It reports mesh/vertex/triangle/material/animation counts and bounding dimensions.
- Humanoid auto-rig and retarget GLB inputs now use strict embedded-resource preflight before parsing, and their imported scene cleanup uses the shared texture/ImageBitmap-aware disposal path.
- Exported ZIPs are deterministic STORE archives containing only selected assets. Import/export is local in the browser; the ZIP is not uploaded to the backend.

The current scope intentionally does not execute scripts or load external `.gltf` sidecar files, ZIP64/multi-disk archives, encrypted ZIPs, or uncommon compression methods. Full animation playback, mesh conversion, shader/VFX editing and Android-native asset-pack parity remain separate roadmap work.

## One source of truth

- Keep canonical domain schemas and shared conformance fixtures for project, scene, input, simulation, assets and saves.
- Reuse portable subsystem implementations; do not duplicate gameplay rules across Web/Android/native hosts.
- Isolate lifecycle, rendering, audio, input, storage, networking, permissions and packaging behind platform adapters.
- Keep deterministic simulation and local fallback independent of network/model inference.
- Treat console targets as vendor-SDK-specific work; generic platform lists do not prove console support.
- Require compatibility tests before schema, save-format or public API migrations.

## MCP and backend network configuration

- Set `MCP_ALLOWED_ORIGINS` to a comma-separated allow-list of exact browser origins permitted to call `/api/mcp`; include scheme and non-default port where applicable, with no path or trailing slash.
- Browser requests carrying an `Origin` header are denied when no exact origin is configured. Do not use wildcard origins or derive trust from `Host`/`X-Forwarded-Host`.
- Set `MUNGIL_API_TOKEN` in `.env` / environment for deployments exposed beyond localhost to enforce constant-time Bearer token authentication (`SHA-256` + `timingSafeEqual`) across `/v1/*`, `/api/ai/*`, `/api/images/*`, and `/api/mcp`.
- `HOST` overrides the bind address. The development default is `127.0.0.1`; production defaults to `0.0.0.0` for container hosting. Set the production host deliberately for the target platform.
- `/api/mcp` implements Streamable HTTP MCP lifecycle (`POST /api/mcp`, `DELETE /api/mcp`, `GET /api/mcp` -> `405`), protocol-version negotiation (`2024-11-05` through `2026-07-28`), `Accept` negotiation, and bounded LRU+TTL session management (`Mcp-Session-Id`). The stdio entrypoint (`tools/mcp-server.mjs`) shares the exact `src/engine/mcpRouter.ts` validation and dispatch pipeline.

## Development and verification

    npm ci
    npm test
    npm run lint
    npm run build
    npm run assets:optimize
    bash scripts/run-security-scan.sh
    bash scripts/run-static-analysis.sh

Android and portable-core commands/toolchains are defined by the Gradle project, portable-core/CMakeLists.txt and CI workflows. Android CI and Kotlin CodeQL analysis currently use Gradle 9.9.3 with JDK 17; the Android Gradle Plugin remains pinned at 9.1.1. Use the exact pinned CI versions when reproducing release builds. See [Gradle toolchain policy](docs/GRADLE_TOOLCHAIN.md).

## Quality policy

The project does not promise literal zero bugs, zero crashes or zero vulnerabilities. Release gates require green relevant CI, no known unresolved critical/high security findings, regression and malformed-input tests, bounded memory/queues/concurrency, lifecycle cleanup tests, target-device/browser smoke tests and published limitations. See the quality governance document.

## Recent verified integration

- PR #103 — Android GLES3 emulator lifecycle instrumentation — merged.
- PR #104 — deterministic Game/Character Concept Intelligence P9.1 — merged.
- PR #105 — explicit concept-to-generation adapters P9.2 — merged after all 11 GitHub Actions checks passed.
- PR #109 — bounded generation prompt validation and in-memory store eviction — merged after Web, Android, CodeQL and Dependency Review checks passed.
- PR #111 — MBIN2/assembler bounds and fail-closed compilation hardening — merged.
- PR #112 — register VM reserved-bit verification, runtime input validation, finite gas budgets and atomic legacy bytecode compilation — merged as `8155f18334bfbc58ca2c59c9f7d7e4c59d75aa9f` after Web Node 22/24, Android JVM/APK/API 36 instrumentation, CodeQL (JS/TS, Java/Kotlin, C++, Actions) and Dependency Review passed.
- PR #120 — MCP JSON-RPC envelope, identifier and tool-argument validation — merged as `24373d339b68ba9bb86b685f9a4004b5195083a8`; exact-head GitHub Actions checks passed. The MCP modern transport migration remains tracked separately in issue #121.
- PR #116 — MPAK7 UTF-8 pre-allocation bound and regression tests — merged; Vercel deployment was separately rate-limited by the external account quota and is not evidence of a successful deployment.
- PR #122 — exact browser-Origin allow-listing for MCP and configurable bind host — merged as `9c0d575043049a1c98d17326ece0887d7b4cc72b`; its Web and Android PR-head CI checks passed.
- PR #132 — Android legacy import fixes and bounded KayKit CC0 GLB importer — merged as `790362916304f409c8f5805d8c4cd4e29b73fcfc` after all 13 available PR-head checks passed.
- Issue #121 & #123 (MCP Streamable HTTP & CLI parity) — `/api/mcp` updated with `2024-11-05..2026-07-28` negotiation, bounded `McpSessionStore`, `DELETE /api/mcp`, and shared `mcpRouter.ts` parity in `tools/mcp-server.mjs`.
- Issue #110 & PR #125 (security & backend hardening) — endpoint-specific JSON body budgets, bounded LRU rate limiters, optional `MUNGIL_API_TOKEN` bearer auth, bounded AI concurrency & timeouts, Android `allowBackup="false"` and HTTPS-first `network_security_config.xml`, plus `portable-core/include/mungil/mungil.h` restoration.
- Issue #113 (canonical contracts & cross-platform conformance) — `src/engine/canonicalContracts.ts`, `portable-core/tests/conformance_v1.json`, `portable-core/tests/test_mungil.c`, and `app/src/test/java/ai/mungil/engine/CrossPlatformConformanceTest.kt` align fixed-step 30 Hz constants, 128-node scene bounds, `math3d`, RLE, and byte-exact 6,164-byte `MNG1` v2 save interop (CRC32 `0xd69fbb2e`) across TS, C99 ASan/UBSan, WASM ABI bridge, and Kotlin sources.
- Issue #114 (typed `.mg` language & IR) — `src/engine/mungilLang.ts` implements bounded `.mg` lexer/parser, type checker, capability gating, Typed IR optimization, reference evaluator, and MBIN2 lowering verified by differential tests.
- Style-adaptive procedural Web Audio + P9.7/P9.8 (`src/engine/audio.ts`, `src/engine/liveAssetBridge.ts`, `src/engine/generatorQa.ts`) — 12 art-style procedural BGM themes wired into 2D/3D/Sandbox viewports, unified 7-class `UnifiedAssetContract` integration (`image`, `sprite`, `glb`, `humanoid`, `hud`, `audio`, `vfx`), 10-case multilingual P9.8 Generator QA suite, and plain-object JSON root guards (`isPlainJsonObject`).
- Adaptive hardware scaling & creative concept diversification (`src/components/ResolutionScaler.tsx`, `src/engine/powerScaler.ts`, `src/engine/conceptDiversifier.ts`, `src/engine/pixelSpriteEngine.ts`, `src/engine/gameSpecV2.ts`) — live `devicePixelRatio`/`ResizeObserver` `ResolutionScaler` enforcing low-end mobile budgets (Itel A70 class DPR/backing caps) inside `GameViewport.tsx`, plus combinatorial creative diversification from the same prompt while enforcing prompt boundary locks and pinned `variationSalt = 0` deterministic replay (`npm test`: `175/175` passing, `npm run lint`, `npm run build`, C99 `-fsanitize=address,undefined`, security/static scans, and headless Chromium desktop `1440x900` & mobile `390x844` checks with `0` console errors).

Needs verification outside this workspace: Kotlin `CrossPlatformConformanceTest` / Android Gradle APK / instrumentation and Emscripten WASM binary compilation (`gradle`, `java`, `cmake`, `emcc` are not installed in this container).
Intentionally unchanged by user instruction: GitHub `main` branch protection. Still needs external verification: physical Itel A70 thermal/FPS soak profiling.

## Latest repository audit — 6 December 2026

Current `main` HEAD is `790362916304f409c8f5805d8c4cd4e29b73fcfc`. The Android Kotlin import regression was corrected by PR #132 and merged. Its exact PR-head checks (13 check runs) completed successfully, including Android JVM/build/instrumentation, Web Node 22/24, CodeQL language scans and Dependency Review. Post-merge `main` Web/Android workflows, CodeQL and Dependency Review were also verified successful.

Open integration work: PR #130 production fail-closed API authentication (currently blocked by five new high-severity CodeQL alerts); PR #126 process-local pre-parse concurrency gates; PR #127 Vercel adapter; PR #128 bytecode parser bounds; PR #129 Unicode prompt bounds; PR #131 partial provider-neutral generation contracts. Rebase/synchronize and verify each exact head before considering merge. Vercel deployment checks are also subject to an external daily deployment quota; source CI and deployment verification are tracked separately.

### KayKit Character Animations 1.1

The supplied archive was verified as CC0-1.0 and contains 14 animation-set GLBs plus two skinned mannequin GLBs (12,532,244 bytes total). The importer is merged in `main`. Materialize the assets in a repository checkout with:

```bash
npm run assets:import-kaykit -- /path/to/KayKit_Character_Animations_1.1.zip
```

The command validates archive paths/size bounds, GLB 2.0 structure, embedded resources, skins and animation inventories, then writes a SHA-256 manifest and preserves the license. Imported clips still require target-rig retargeting and runtime validation before gameplay binding; the binary asset set is not embedded in PR #132.

## Documentation

- MCP runtime validation and resource budgets: docs/MCP_RUNTIME_VALIDATION.md
- Master documentation: docs/MUNGIL_ENGINE_MASTER_DOCUMENTATION.md
- Development roadmap: docs/DEVELOPMENT_ROADMAP.md
- Quality governance, feature matrix and bug tracker: docs/QUALITY_GOVERNANCE_AND_FEATURE_MATRIX.md
- Asset Workshop ZIP import and 3D preview: docs/ASSET_WORKSHOP_ZIP_IMPORT_AND_3D_PREVIEW.md
- Top-10 engine comparison: docs/ENGINE_BENCHMARK_COMPARISON_TOP10.md
- Mungil language, bytecode and assembly specification: docs/MUNGIL_LANGUAGE_BYTECODE_SPEC.md
- P9 concept intelligence: docs/P9_UNIFIED_CONCEPT_INTELLIGENCE.md
- Renderer GLES acceptance: docs/RENDERER_GLES_ACCEPTANCE_AND_ENGINE_BENCHMARKS.md
- Unified engine integration: docs/UNIFIED_ENGINE_INTEGRATION_CONTRACT.md
- Android validation: docs/android-validation.md


### Cross-engine project and ISO Workshop (in progress)

The Asset Workshop extension on feat/cross-engine-project-iso-analyzer builds on PR #133 and reuses its ZIP parser and selected-asset ZIP export. It adds bounded, read-only descriptors and dependency analysis for Godot, Unity and Unreal projects; suggested MungilEngine asset targets; ISO-9660 volume/directory inspection; and consent-gated export of selected ordinary ISO files into a bounded ZIP. It does not execute imported content, overwrite source projects, bypass copy protection, or reconstruct protected commercial ROMs.

See [Cross-engine project and ISO analysis](docs/CROSS_ENGINE_PROJECT_AND_ISO_ANALYSIS.md). Exact-head source CI is now green: Node 22/24 each passed 197/197 unit tests, type-check, production build, repository security/static analysis, Dependency Review, all four CodeQL jobs, Android JVM/build/release APK and GLES3 API 36 instrumentation. The dependent PR is #137, stacked on Asset Workshop PR #133. Manual browser/WebView and physical-device acceptance remain required before release.


## Repository audit correction — 6 December 2026

Current GitHub `main` HEAD: `790362916304f409c8f5805d8c4cd4e29b73fcfc`. PR #132's Android Kotlin import correction and bounded KayKit GLB importer are already merged in this baseline.

Current open PR set: #126, #127, #128, #129, #130, #131, #133, #135 and #137. PR #136 was closed as the older duplicate of #137. PR #137 is stacked on #133 and must not be merged before its dependency.

Open tracked issues: #106 quality/release governance, #110 backend exposure and abuse controls, #113 canonical engine contracts, #114 typed language/IR, #121 MCP transport compatibility, #123 MCP tool-schema enforcement, and #134 cross-engine project/optical-media analysis.

Security and integration cautions:
- #130's source CI is green, but its PR body reports five high-severity CodeQL alerts not yet triaged. Do not treat a successful CodeQL workflow as proof that those alerts are resolved.
- #126's process-local concurrency guard is not distributed quotas, WAF or DDoS protection. #127 still requires deployment/state-persistence smoke tests. #126, #127, #128, #129, #130 and #131 were opened against older main baselines and need current-main integration review.
- #133's source CI is green; manual browser/WebView and physical low-memory acceptance remain required.
- #137 source CI for implementation head `87cf6527c0de498d3be2fc22d6532069f66acf7d` passed Node 22/24 (197/197 tests each), TypeScript, production build, repository security/static analysis, Dependency Review, CodeQL Actions/C++/JavaScript-TypeScript/Java-Kotlin, Android JVM/debug/release APK and GLES3 API 36 instrumentation. Later commits on the branch update documentation only.
- Vercel preview deployments reported the free daily deployment quota (>100 deployments/day). This blocks preview deployment evidence, not GitHub source CI.

The main branch protection setting remains unchanged by explicit instruction. No deployment, physical-device soak, browser/WebView manual test, or production threat-model closure is implied by these source checks.
