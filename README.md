# MungilEngine

MungilEngine is a lightweight, mobile-first 2D / 2.5D / 3D game creation and runtime project. Its priorities are bounded resource use, deterministic gameplay, offline-capable authoring, validated asset pipelines and explicit platform boundaries.

**Repository stabilization and optimization record — 7 December 2026, 16:40 WIB (Asia/Jakarta).** A focused stabilization pass has been performed and recorded. PR #168 was merged after exact-head Web/TypeScript (Node 22 and 24), Android, instrumentation, Dependency Review and CodeQL checks passed; the four CodeQL SARIF summaries reported zero results. The release-stabilization candidate also retires six unreferenced duplicate Android source/test files from the obsolete `com.example.engine` package and preserves its unique palette-mapping regression coverage under canonical `ai.mungil.engine`. Those cleanup changes remain on branch `chore/release-stabilization-2026-12-07` until its own CI and merge are complete.

**Release readiness: HOLD — version 7.1.0 is not yet approved for production release.** Open security issue #110 still records the browser Origin/Referer authentication bypass and missing distributed abuse/spend controls. Draft PR #164 still needs an accepted Base44 authentication/authorization contract and live integration evidence. Real provider credentials, production smoke tests, and low-end physical-device soak/performance evidence were not supplied by CI. This record describes verified stabilization work; it is not a zero-vulnerability or production-readiness guarantee.

**Verified mainline snapshot:** `92124521d9e2aaca399c07344c685fe706119747` (7 December 2026, after PR #168). This snapshot includes unified image-generation providers, the bounded Studio Lab VM path, the procedural humanoid animation library, AssetRegistry memory-boundary work and the text/image AI provider workflow. Current PRs, issues, blockers and acceptance status are maintained in [Roadmap and live status](docs/ROADMAP_AND_STATUS.md).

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
- **Asset Workshop:** bounded ZIP import, metadata-only IndexedDB inventory, on-demand selected-asset loading, static GLB/media preview, individual downloads and size-capped selected-asset ZIP export.
- **Game/Assets Library:** project and asset management with local deletion and transactional selected-asset deletion.
- **Web Binary/WASM:** bounded binary inspection/search and WebAssembly validation-only inspection; not a general-purpose native-code execution environment.
- **Portable core:** C99 3D math, bounded scene hierarchy and geometry-query foundations, save and compression primitives.
- **Image generation:** local Stable Diffusion/Forge and ComfyUI, hosted Cloudflare FLUX.2 and Stability AI, plus an explicitly procedural local-fast-raster fallback. Provider credentials stay server-side; the fallback is not diffusion.
- **Rendering/audio:** Android GLES3 primitive slice, Canvas fallback, bounded audio resources and procedural audio foundations.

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
- [Architecture and subsystem ownership](docs/ARCHITECTURE.md)
- [Features, AI, gameplay and assets](docs/FEATURES_AND_ASSETS.md)
- [Technical formats and runtime contracts](docs/ENGINE_TECHNICAL_CONTRACTS.md)
- [Development, verification and quality gates](docs/DEVELOPMENT_AND_QUALITY.md)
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
- Draft PR #164 adds a separate MUNGIL_API_TOKEN-gated Base44 server-to-server gateway; it does not fix the existing browser Origin/Referer bypass and is not production-ready until Base44 authentication is verified. It has no live credential/connectivity proof.
- Process-local rate/concurrency limits are not distributed quotas or provider spend ceilings.
- PR #168 Vercel preview status contexts passed on its exact head; preview status is not a production smoke test. Production deployment and post-deploy API/provider smoke tests remain unverified.
- The Asset Workshop UI now lists metadata through an IndexedDB cursor and loads only the selected/downloaded blob. The legacy `listRegisteredAssets()` API remains available but is deprecated because it still materializes all blobs; new UI code must use metadata-only listing.
- MCP 2026-07-28 stateless discovery is not implemented; only the legacy initialize/session route is supported.
- GitHub currently reports `main.protected=false`. Branch protection was intentionally not changed.
- Main branch protection has not been modified. Current merge prerequisites are tracked in the live status document.
- Absolute zero-crash, zero-OOM or zero-vulnerability claims are not made.
