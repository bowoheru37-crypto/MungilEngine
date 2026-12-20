# MungilEngine

MungilEngine is a multi-platform 2D, 2.5D and 3D game engine and creation studio. The repository contains a Kotlin/Jetpack Compose Android host, a React/TypeScript Web Studio and browser runtime, an Express-based API, and portable C99/WebAssembly components. Platform hosts remain separate; shared behavior is introduced through versioned contracts and conformance tests.

> **Repository status — 20 December 2026; verified main checkpoint `2fb8c2155ad8da7a55a54dd3eaf9ff3cc3f2930c` (PR #559).** Mainline includes bounded animated GIF decoding/compositing and Asset Workshop timeline controls (#543–#548), selective offline queue reconciliation with same-session local retry (#550), exact-byte ZIP asset import coordinated with project-document commit/rollback (#551), and deterministic project archive defaults (#552). Issue #328 remains OPEN / PARTIAL: secure remote transfer is blocked pending an approved Firebase Storage/bucket/rules/emulator contract; durable cross-session offline bytes, complete scene/dependency round trips, format fidelity, native Android API 21/desktop adapters and physical-device acceptance remain open. PR #330 remains closed without merge. Source CI is not production deployment or device certification.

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
- GIF intake enforces 4096 per-axis dimensions, 4,194,304 canvas/cumulative frame pixels and 120 frames. The existing decoder now offers lazy multi-frame RGBA compositing with disposal 2/3, frame delay/loop metadata, a reused canvas, bounded compressed/sub-block/snapshot memory and reset/dispose lifecycle. Asset Workshop provides Play/Pause, Step, Restart and reduced-motion controls. Android API 21/native-host parity, physical low-memory/thermal acceptance and full audiovisual editing remain unverified/outstanding.
- Offline queue behavior is now safer: successful imports acknowledge only reconciled IDs, and in-memory bytes can be retried into the IndexedDB AssetRegistry without overwriting conflicts. The localStorage fallback remains metadata-only; it is not durable cross-session asset-byte storage or remote resumable transfer.

### Language and portable execution
- Mungil Language typed/compiler pipeline and MBIN2 v2 execution foundations.
- C99 portable core and WebAssembly backend/adapter with WASM Host ABI v1. The existing C99 backend now has reproducible host-native executable-size measurement through a minimal runner; the Linux x64 CI corpus measured 14,464 bytes per sample with `cc` 15.2.0 and `-Os` (not an Android/ARM size claim). The SVG sanitizer now repeats dangerous-tag and event-handler removal until stable, fails closed on non-convergence, and has a nested-tag regression test.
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
| PR #538 | Merged | Bounded BMP structural/pixel-array validation in the existing intake owner, with malformed/truncated regression coverage. |
| PR #540 | Merged | GIF extension-structure validation and malformed/truncated extension rejection in the existing intake owner. |
| PR #541 | Merged, 648be448abc3ea0e5f05143fa78706dc7cf5e3e8 | Base GIF trailer/sub-block/LZW EOI/pixel-count/frame-cap hardening; incremental compositing and timeline support were added in #543–#548. |
| PR #543 | Merged, 1de96946dc39b5a4a71a8df907cd54fab999b219 | GIF image-descriptor dimensions and per-frame pixel count are bounded before LZW allocation. |
| PR #544 | Merged, a5835390ec9916108048a61ff3bd3a6f0308b0a8 | Strict GIF Graphic Control Extension block size and terminator validation with malformed fixtures. |
| PR #545 | Merged, 32e3f5546d74352b93991d12fb9e0c4779a1ec27 | Align intake/decoder limits, cumulative frame pixels and logical-screen rectangle bounds. |
| PR #546 | Merged, efed4f28e009360700382a0c3cfad2c22ce50cb5 | Expose per-frame delay/disposal metadata; reject reserved GCE/descriptor flags and invalid LZW minimum size. |
| PR #547 | Merged, eefc12d8c3a3707133ed84da2bcbbaa6e5a82d38 | Add bounded lazy frame decode/compositing with disposal 2/3, canvas reuse, reset/dispose and regression fixtures. |
| PR #548 | Merged, b743683a3423a9e82634c9d340f6c4aacd9a9a5a | Asset Workshop GIF canvas timeline: Play/Pause, Step, Restart, loop/delay metadata, reduced-motion and cleanup. |
| PR #550 | Merged, b22b9ef1bac71eeaf88de57b6f1b6643178e63f6 | Reconcile only offline queue entries whose bytes were saved; same-session retry preserves unresolved bytes and rejects conflicting overwrites. |
| PR #551 | Merged, d0b4caac9c527095e42dd4250b89900592c03f0b | Project ZIP import commits exact archive asset bytes before document apply, verifies read-back and rolls back on failed document persistence. |
| PR #552 | Merged, 2021b5becd6d063112c625173840aebf1c906b69 | Deterministic project ZIP defaults, stable validation timestamps and sorted skipped-asset manifest entries; byte-for-byte regression test. |
| PR #553 | Merged, 75810e35ccf1a78add3bf43caf2d6abad784a46c | Reconciles README and asset roadmap after PRs #550–#552, documenting the current import transaction and deterministic archive guarantees. |
| PR #554 | Merged, 70960069061252d82c74452ea774ba637ac3d5ec | Adds verified binary WASM sizes to the Mungil Language benchmark and reconciles the live checkpoint. |
| PR #555 | Merged, 163a60817c97090854bcbb3c0e59902ba57c2d40 | Measures and executes linked host-native C99 corpus binaries; records compiler, flags and artifact bytes; updates CI schema validation. |
| PR #556 | Merged, 9e74c7b9515256d98b74bf0d43a2612b837d716b | Reconciles README, roadmap and benchmark documentation with merged WASM/native C99 evidence and the Vercel security-checkpoint limitation. |
| PR #557 | Merged, 7d93e9b93d4317516c36c0580545b3d05f34504e | Hardens SVG sanitization against nested multi-character reconstruction; adds regression coverage; CodeQL JavaScript/TypeScript scan reports zero findings on the exact PR head. |
| PR #558 | Merged, 5351187385f469e35809bf9f0237da0f57fedf1e | Reconciles mainline documentation after SVG security hardening and records Vercel deployment/HTTP challenge evidence. |
| PR #559 | Merged, 2fb8c2155ad8da7a55a54dd3eaf9ff3cc3f2930c | Tightens credentialed CORS to emit only matched trusted configuration origins; MCP stays non-credentialed; dev origins require explicit configuration. |

Older milestones and detailed evidence are retained in [Roadmap and Live Repository Status](docs/ROADMAP_AND_STATUS.md) and [Continuation Audit](docs/CONTINUATION_AUDIT_2026-12-16.md).

## Active work and remaining roadmap

1. **Asset I/O — issue #328:** secure resumable upload/download is blocked pending approved Storage bucket/rules/emulator tests and a reviewed server adapter. Deterministic ZIP export and exact-byte project-archive asset commit/rollback are merged (#551/#552), but scene dependency closure, stable-ID/fidelity reports and full project/scene round trips remain open. Offline queue reconciliation and same-session retry are merged (#550); cross-session bytes when IndexedDB is unavailable are not durable. Native Android API 21/desktop adapters, FBX strategy and low-memory/device acceptance remain open.
2. **Android toolchain — issue #353:** select and validate a compatible AGP/Gradle/Kotlin/compileSdk/CodeQL combination; do not bypass AAR metadata or weaken CodeQL.
3. **Android API 21 — issue #265:** retain API 21 as the product minimum. CI skips and dependency-resolution failures are not device certification; test on API 21 and target low-end hardware before making performance claims.
4. **Canonical contracts and typed language — issues #113/#114:** finish shared TypeScript/Kotlin/C99/WASM golden fixtures, deterministic error semantics, serialization and replay parity while preserving MBIN2 v2 and Host ABI v1.
5. **MCP — issue #121:** complete transport-level conformance, streaming/resumption/cancellation, durable legacy session behavior, security review and independent interoperability tests.
6. **AI providers — issue #183:** decide and implement a dependency-free LM Studio REST/SSE capability subset with truthful capability flags and versioned integration tests; do not restore the retired SDK/Zod path.
7. **Quality and release governance — #106 and #110:** reconcile migration/security acceptance, live shared Redis/OAuth/Provider Vault durability, tenant/project authorization, CSRF/edge protections, provider billing limits and authenticated production smoke. GitHub issue #110 remains open and partially implemented; release readiness is blocked pending runtime evidence.

### PR disposition at this checkpoint — 20 December 2026

PR #330 is closed without merge because its branch diverged from canonical `main`; useful deltas were extracted into focused changes or superseded by newer mainline owners. PRs #538, #540, #541 and #543–#559 are merged as listed above. PR #554/#555 exact-head CI passed Web Node 22/24/26 and CodeQL/Dependency Review; PR #555 measured and executed host-native C99 corpus binaries. PR #557 resolved the three SVG incomplete-multi-character sanitization findings; exact-head JavaScript/TypeScript SARIF reported zero. PR #559 tightened credentialed CORS to matched trusted configuration origins, with exact-head Web Node 22/24/26 and CodeQL checks passing and zero JS/TS SARIF findings. Post-merge main push run `50663432191` passed; JavaScript/TypeScript SARIF reported 0 results (0 critical/high/medium/low/unknown). Canonical Vercel production deployment for main `2fb8c21` is READY, but root and health smoke requests received HTTP 429 from the Vercel Security Checkpoint before application handlers; production application readiness remains INCONCLUSIVE. Android scope passed; Android build/API21/instrumentation were skipped for the non-Android change. Issue #328 remains OPEN / PARTIAL and #110 remains a release blocker pending live runtime evidence.

### Open issue priorities

- **#110 — Security/release blocker:** complete durable OAuth/session storage, user/tenant/project authorization, CSRF and edge protection, real multi-instance Redis behavior, provider billing controls and authenticated production smoke.
- **#114 / #113 — Language and canonical contracts:** complete the remaining type-system, deterministic semantics, cross-target conformance and subsystem contract work without replacing the existing frontend, Typed IR, verifier, assembler or VM.
- **#328 — Asset I/O:** secure remote transfer blocked on Storage infrastructure/rules/emulator tests; complete scene/dependency round trips and fidelity reports; cross-session offline bytes; GLB/glTF/OBJ/MTL/FBX fidelity; native Android API 21/desktop adapters and real device acceptance.
- **#353 / #265 — Android toolchain and API 21:** resolve the compatible toolchain and provide actual API 21/device evidence; skipped CI jobs are not passes.
- **#445 / #106 — Governance and quality:** audit external workspace pushes and maintain evidence-backed security, reliability and performance gates.
- **#134 — Import adapters; #121 — MCP conformance; #183 — dependency-free LM Studio REST/SSE capability parity; #382/#386 — prompt and multi-agent generation acceptance.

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
