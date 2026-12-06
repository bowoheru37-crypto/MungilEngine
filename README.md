# MungilEngine

MungilEngine is a lightweight, mobile-first 2D / 2.5D / 3D game creation and runtime project. Its priorities are bounded resource use, deterministic gameplay, offline-capable authoring, validated asset pipelines and explicit platform boundaries.

**Current mainline hardening baseline:** `3581f5dd6c8bbd7e5bf1aa6c8d4e452cd3c2386b` (PR #141, 7 December 2026, Asia/Jakarta). PR #139 adds the Game/Assets Library and Web Binary/WASM inspection UI, PR #140 hardens bounded binary search, PR #141 hardens backend request boundaries and validation-only WASM inspection, and PR #142 adds local project/asset deletion. See [live repository status](docs/ROADMAP_AND_STATUS.md) for active PRs, blockers and verification state.

## Platform architecture

| Layer | Current implementation | Boundary |
|---|---|---|
| Web Studio and game runtime | React, TypeScript, Vite, Three.js | Authoring, browser gameplay, local asset tools and PWA |
| Android host | Kotlin, Jetpack Compose, Gradle | Native UI, lifecycle, input, audio and GLES integration |
| Portable core | C99 under portable-core/ | Independently tested deterministic core; not yet the Android app runtime |
| Browser portable target | Emscripten / WebAssembly adapter | Narrow versioned C ABI; not a second hand-maintained engine |
| Assets | public/assets/, asset tooling and import pipeline | Validated source assets and derived runtime packages |

A shared product architecture does not imply one binary or identical platform capability. See [Architecture](docs/ARCHITECTURE.md).

## Current capability snapshot

- **Game creation:** structured game-spec and scene-planning foundations, deterministic prompt analysis, generation panels and explicit adapters.
- **Gameplay:** fixed-step systems, movement/combat states, enemy AI foundations, deterministic navigation and 2D/3D game views.
- **3D assets:** procedural humanoid generation, GLB validation, LOD foundations and bounded mesh import.
- **Asset Workshop:** local ZIP import, safe asset inventory, GLB preview, media preview, individual downloads and deterministic selected-asset ZIP export.
- **Portable core:** C99 3D math, bounded scene hierarchy and geometry-query foundations, save and compression primitives.
- **Rendering/audio:** Android GLES3 primitive slice, Canvas fallback, bounded audio resources and procedural audio foundations.

A feature marked partial or planned must not be described as production-complete. Details and limitations are in [Features and assets](docs/FEATURES_AND_ASSETS.md).

## Development quick start

    npm ci
    npm test
    npm run lint
    npm run build
    npm run assets:optimize
    bash scripts/run-security-scan.sh
    bash scripts/run-static-analysis.sh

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
- The Asset Workshop is local browser-side processing. It does not provide backend storage, malware scanning, Android-native ZIP intake or full support for every archive codec.
- Main branch protection is currently reported as disabled. Active PRs and merge prerequisites are listed in the live status document.
- Absolute zero-crash, zero-OOM or zero-vulnerability claims are not made.
