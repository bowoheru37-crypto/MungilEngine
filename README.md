# MungilEngine

MungilEngine is a multi-platform 2D, 2.5D and 3D game engine and creation studio. The repository contains a Kotlin/Jetpack Compose Android host, a React/TypeScript Web Studio and browser runtime, an Express-based API, and portable C99/WebAssembly components. Platform hosts remain separate; shared behavior is introduced through versioned contracts and conformance tests.

> **Repository status — 20 December 2026.** Latest verified work is recorded in [Roadmap and Live Repository Status](docs/ROADMAP_AND_STATUS.md). Open PRs #533–#536 remain Draft; #511 is open and ready for review; #330 remains a divergent Draft integration workspace. PR #536 adds an experimental Python `ctypes` adapter over the existing Portable Core C ABI (World/Entity and bounded serialization only; it does not execute Mungil source or MBIN2). Its first Release CI exposed a World Scale normalization boundary bug. The regression was traced to a test assumption beyond `double` precision (ULP larger than one world cell), then replaced with exactly representable large-shift inputs in commit `9c5ca27`. GCC, Clang, WASM, JSON fixtures and Python SDK passed; fuzz was still running at the last check. No PR #536 merge, complete SDK parity, zero-vulnerability, or production-readiness claim is made.

## Current feature overview

### Engine and gameplay
- Android game host with deterministic fixed-step gameplay systems, action-RPG chapters and an island-survival sandbox.
- Scene/editor and runtime foundations for 2D, 2.5D and 3D workflows, input, transforms, colliders, rendering and procedural content.
- Existing genre templates and art-style presets; feature presence does not imply every template or platform has identical behavior.
- Procedural audio, local save/resume, project library and runtime diagnostics.

### Studio and generation
- React/TypeScript Web Studio, browser gameplay runtime and Three.js-based 3D preview.
- Prompt planning and provider-neutral AI request routing with deterministic local fallback and artifact validation foundations.
- Scene authoring, pixel-sprite and tilemap editing, procedural character/mesh/terrain/music generation foundations.
- Optional provider integrations are capability-bounded; no provider feature parity is implied without integration tests.

### Asset and project workflows
- Existing Asset Registry and Asset Workshop staging/import/export owners.
- ZIP intake with path/collision checks, bounded file and aggregate import budgets, and atomic staging behavior.
- Browser-side GLB/glTF and OBJ/MTL preview paths, project-local persistence and download/export foundations.
- PNG intake now validates the complete chunk stream, CRCs, ordering, palette constraints, IDAT and IEND rather than trusting a signature/header prefix.
- Offline queue behavior is explicitly limited: queued metadata is not durable asset-byte storage or a resumable transfer system.

### Language and portable execution
- Mungil Language typed/compiler pipeline and MBIN2 v2 execution foundations.
- C99 portable core and WebAssembly backend/adapter with WASM Host ABI v1.
- Deterministic Q8.8 3D geometry intrinsics (dot3q, dist3sq_q) integrated through the existing compiler/evaluator/backends.
- Preserve existing bytecode and host ABI versions unless a separately reviewed migration is approved.

### Backend and operations
- Express API, Vercel adapter and Cloud Run container entrypoint.
- Shared Upstash-backed quota and server-side provider/identity storage foundations; source implementation is not equivalent to live multi-instance production acceptance.
- GitHub Actions coverage for Web/TypeScript, Android scope/build/instrumentation, CodeQL, Dependency Review and container smoke tests, with path-based skips clearly distinguished from passes.

## Latest merged development history

| Change | Mainline result | Verified scope |
|---|---|---|
| PR #520 | Merged, b8f775a5e27ddbff11d79b83873a05678b3e3136 | Q8.8 3D geometry intrinsics through existing Mungil Language and C99/WASM paths. |
| PR #521 | Merged | Live roadmap/status documentation refresh after #520. |
| PR #523 | Merged, 561dd545741a42d47ac9f0ee5e3f4f2d74ef9c79 | Aggregate browser/ZIP intake budgets and conservative Android WebView limits; atomic staging retained. |
| PR #524 | Merged 20 Dec 2026 | Complete bounded PNG chunk-stream validation, CRC/order/palette/IDAT/IEND checks and regression tests. |
| PR #525 | Merged, aa1d0b2fd3aa1c08a3fd0f436c9368ee7f53b3c2 | Main-only Gradle dependency graph submission workflow and corrected wrapper/toolchain documentation. First post-merge dependency graph submission succeeded (run 50579334400). |

Older milestones and detailed evidence are retained in [Roadmap and Live Repository Status](docs/ROADMAP_AND_STATUS.md) and [Continuation Audit](docs/CONTINUATION_AUDIT_2026-12-16.md).

## Active work and remaining roadmap

1. **Asset I/O — issue #328:** resumable authenticated remote upload/download, checksums/idempotency/quota/cancellation/progress, atomic project/scene round trips, explicit fidelity/loss reports, offline conflict resolution, native desktop adapters, FBX parser/preview decision, and low-memory/device acceptance. Recognition is not format support.
2. **Android toolchain — issue #353:** select and validate a compatible AGP/Gradle/Kotlin/compileSdk/CodeQL combination; do not bypass AAR metadata or weaken CodeQL. PR #522 is still Draft and needs fresh exact-head acceptance.
3. **Android API 21 — issue #265:** retain API 21 as the product minimum. CI skips and dependency-resolution failures are not device certification; test on API 21 and target low-end hardware before making performance claims.
4. **Canonical contracts and typed language — issues #113/#114:** finish shared TypeScript/Kotlin/C99/WASM golden fixtures, deterministic error semantics, serialization and replay parity while preserving MBIN2 v2 and Host ABI v1.
5. **MCP — issue #121:** complete transport-level conformance, streaming/resumption/cancellation, durable legacy session behavior, security review and independent interoperability tests.
6. **AI providers — issue #183:** decide and implement a dependency-free LM Studio REST/SSE capability subset with truthful capability flags and versioned integration tests; do not restore the retired SDK/Zod path.
7. **Quality and release governance — #106 and #110:** reconcile migration/security acceptance, live shared Redis/OAuth/Provider Vault durability, tenant/project authorization, CSRF/edge protections, provider billing limits and authenticated production smoke. GitHub issue #110 is currently closed, but its latest recorded execution notes still list runtime gates; release readiness must be re-audited rather than inferred from the closed state.

### Open Draft pull requests at this checkpoint
- **#509** — Android MIME-aware document export and buffer lifecycle; blocked on integrating the Firebase dependency correction and rerunning Android instrumentation/API 21.
- **#510** — earlier Firebase/App Check dependency correction; superseded in intent by the current-main extraction #522, but keep open until #522 is accepted.
- **#511** — Ollama SSRF/redirect hardening; source CI passes, but deployment DNS/egress controls must be verified before merge.
- **#512** — MBIN2 terminal-HALT and bounded verifier hardening; Android tests must rerun after the Firebase dependency baseline is integrated.
- **#522** — current-main Firebase App Check/API 21 correction; exact-head Android instrumentation and live provider configuration remain acceptance gates.
- **#526** — offline queue persistence failure reporting; exact-head Web/Cloud Run checks are rerunning after main advanced; Android source jobs are path-skipped.
- **#330** — divergent ecosystem/zero-GC integration workspace; treat as a reference/extraction workspace, not a bulk-merge candidate. Reconcile only issue-backed deltas with canonical owners.

## Build and test

Android:
```sh
./gradlew :app:assembleDebug
./gradlew :app:testDebugUnitTest
```

Web:
```sh
bun ci
npm test
npm run lint
npm run build
```

Portable-core and language checks should follow the repository CI workflows and the relevant contract fixtures. A skipped job is not a pass; container image smoke is not a production deployment; CI is not physical-device certification.

## Project structure

- app/src/main/java/ai/mungil/engine/ — Android engine/domain implementation.
- app/src/main/java/com/example/ — Android application, Compose screens and host integration.
- app/src/test/java/ — JVM and contract tests.
- src/, index.html, vite.config.ts — Web Studio, browser runtime and TypeScript engine adapters.
- server.ts, api/, Dockerfile, vercel.json — API and deployment entrypoints.
- public/, scripts/, stdlib/ — static assets, build/import tooling and language modules.
- contracts/, portable-core/ — shared contracts, portable implementation and tests.
- docs/ — architecture, production contracts, roadmap, quality policy and development history.

## Compatibility and scope policy

- Android product minimum: **API 21**.
- Mungil bytecode: **MBIN2 v2**.
- WebAssembly Host ABI: **v1**.
- Extend existing owners; do not introduce parallel parsers, VMs, registries, runtimes, asset resolvers or orchestrators.
- Do not claim full FBX support, universal asset interchange, complete cross-target parity, zero-GC, sustained 60 FPS or production readiness without the matching implementation, tests and measured evidence.
- No production secret values belong in the repository or documentation.

## Project status references

- [Live Roadmap and Repository Status](docs/ROADMAP_AND_STATUS.md)
- [Master Product Roadmap](docs/MASTER_PRODUCT_ROADMAP.md)
- [Asset I/O Production Contract](docs/ASSET_IO_PRODUCTION_CONTRACT.md)
- [Development and Quality Policy](docs/DEVELOPMENT_AND_QUALITY.md)
- [Continuation Audit](docs/CONTINUATION_AUDIT_2026-12-16.md)
