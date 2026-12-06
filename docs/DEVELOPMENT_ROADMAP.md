# MUNGIL Engine — Unified Development Roadmap

**Status:** Active plan; implementation must be evidence-driven  
**Plan date:** 1 December 2026 (Asia/Jakarta)  
**Repository:** https://github.com/bowoheru37-crypto/MungilEngine

## 1. Purpose and non-negotiable constraints

This document is the single planning entry point for the next development cycle. It consolidates the foundation-first roadmap with the RUN51 native-core baseline, merged RUN52 AABB geometry, and merged Android hardening PR #31. It does not replace historical RUN documents or claim that proposed work is already implemented.

Primary goals: correctness, stability, low memory/CPU/GPU use, fast startup and interaction, predictable behavior, accessible/minimal UI, offline capability, and maintainability.

Constraints:
- Preserve existing user-facing behavior and save compatibility unless a versioned migration is tested.
- Keep `main` untouched during audit and hardening; work on a dedicated branch and integrate through reviewed PRs.
- Do not merge branches based on RUN numbers or names alone. Compare commits, inspect patches, tests, and source provenance.
- Do not delete ZIP/RAR archives, extracted files, assets, documentation, or branches until hashes, references, uniqueness, licensing, and provenance are checked.
- Do not add dependencies, Gradle modules, services, abstractions, or generated artifacts without a measured reason.
- Treat Android/native, portable C99, and the historical Web/Studio workspace as distinct source streams until an explicit integration contract proves otherwise.
- A single-file HTML runtime is a release artifact, not the canonical source format. Build it from maintained source and verify it in browsers.

## 2. Verified repository baseline

Historical audit snapshot: `852f214e6cecd4b42945cb66de9bfcf05d13ca70`. Current baseline is `main` after PR #37 (RUN52 serializer/AABB tests) and PR #39 (RUN54 research benchmark); re-check live `main` before acting on this roadmap.

Verified from repository tree and current files:
- Android app: Kotlin, Jetpack Compose, one Gradle application module, compile/target SDK 36, min SDK 24, Java 17.
- Main Android source currently places engine implementation under `app/src/main/java/com/example/engine` and UI under `com/example/ui`; unit tests exist under `app/src/test`.
- RUN52 AABB geometry was merged via PR #32 after seven commits of review; GCC/Clang portable-core CI and Android CI passed.
- Portable C99 core exists under `portable-core/` with public header, implementation, CMake build, regression tests, and GCC/Clang CI with sanitizers.
- The portable C99 core is not yet wired into the Android Gradle build or app runtime; treat it as an independently tested library until integration is designed and verified.
- `settings.gradle.kts` currently includes only `:app`; avoid introducing a separate Gradle module unless integration requires it.
- Existing CI runs Android JVM unit tests and debug/release APK assembly; portable-core CI separately builds and tests GCC/Clang.
- Existing docs include RUN31–RUN51 work. README's RUN29/RUN30 integration section is stale relative to the RUN51 mainline and must be reconciled.
- Repository tree contains a large `archive-import/` snapshot and several large binary assets. Repository metadata reports approximately 155,559 KB. Do not remove these by assumption.
- The Android hardening candidate `fix/bytecode-compiler-hardening` was subsequently merged by PR #31 into main at `b3987e6482d9336e7a4b7305165dd043699f532f`. The historical Web/Studio workspace remains a separate source stream.

Known release blockers from the RUN51 audit:
- Three Vercel status contexts were blocked by external build-rate-limit/quota errors.
- Android hardening PR #31 and RUN52 geometry PR #32 are merged; verify follow-up regressions on the current mainline.
- No verified standalone HTML/WASM build or physical-device performance evidence is recorded in the baseline audit.

## 3. Architecture principles

1. One source of truth per maintained subsystem.
2. Modular source organization, but avoid unnecessary Gradle/module fragmentation.
3. UI -> application workflow -> domain contracts -> engine runtime -> platform adapters.
4. Deterministic simulation/rendering must not wait for network or model inference.
5. Offline deterministic AI remains functional without model weights or network access.
6. Every expensive operation has bounded time, memory, bytes, concurrency, queue depth, and cancellation.
7. Every acquired resource has an owner and deterministic cleanup path.
8. All imported files, saves, bytecode, model output, and network responses are untrusted.
9. Version file formats and test migration/backward compatibility.
10. Measure before optimizing; retain changes only when correctness and performance improve.
11. Optional backends are capability-probed and never falsely reported as READY.
12. Record license and provenance for third-party code, models, datasets, fonts, sounds, and 2D/3D assets.

## 4. Ordered work packages

### P0 — Repository reconciliation and baseline
- Refresh repository metadata, main HEAD, open PRs, branch list, CI runs, and deployment statuses.
- Compare all candidate branches against main; classify merged, unmerged, stale, duplicate, and unique work.
- Review RUN51 audit and addendum against current GitHub state.
- Inventory tracked paths by extension, size, hash, ownership, source stream, and references.
- Identify build inputs vs historical archives, generated outputs, binary assets, and documentation.
- Record reproducible baseline: build/test status, APK sizes, source tree size, startup, memory, frame pacing, and device matrix.
- Do not perform destructive cleanup during inventory.

**Gate:** a verified source-of-truth map, branch reconciliation table, dependency/asset inventory, and baseline evidence.

### P1 — Binary/data/save foundation
- Harden C99 serialization, bounds, malformed input handling, integer conversions, checksums, and atomic deserialization.
- Specify binary format version, byte order, field widths, limits, and compatibility rules.
- Review Kotlin save/import guards, editor buffers, bytecode operands, RLE/MPAK decompression, and file import.
- Add malformed-input, boundary, property, fuzz, and golden-fixture tests.
- Ensure failures leave previously valid state unchanged.

**Gate:** all unit tests pass; malformed data rejected; no partial state mutation; bounded memory/time.

### P2 — Core lifecycle and task/resource ownership
- Establish explicit lifecycle owners for scene, renderer, audio, ViewModel, background work, and provider sessions.
- Centralize cancellation and cleanup; avoid duplicate timers, frame loops, listeners, workers, and callbacks.
- Bound queues and concurrency; define timeout, retry, backoff, and terminal states.
- Add idempotent start/stop/close behavior and lifecycle stress tests.

**Gate:** no orphan tasks/resources in tested lifecycle transitions; bounded queues; cancellation and restart tests pass.

### P3 — Runtime, simulation, and rendering
- Keep fixed-step simulation deterministic and bounded; render interpolation must not mutate simulation state.
- Validate transform spaces, collision ordering, overflow behavior, deterministic seeds, and replay fixtures.
- Preserve Canvas/software path as low-capability fallback; optional GPU paths require capability detection and graceful recovery.
- Handle WebGL context loss and Android background/foreground transitions.
- Bound catch-up work and avoid allocation-heavy hot loops.
- Profile before pooling or adding complex schedulers.

**Gate:** deterministic replay, lifecycle stress, frame pacing, context-loss recovery, and low-end-device tests.

### P4 — Unified AI and game-generation pipeline
- Reconcile Tier 0 prompt parser, RUN32 prompt intelligence, planner, generator, validators, local LLM adapter, and MCP.
- Define stable request/result/error contracts and capability discovery.
- Keep local deterministic flow available offline; external inference is optional and explicit.
- Add confidence/ambiguity handling, cancellation, timeout, bounded queue, safe output validation, and recovery.
- Ensure generated output is runnable and passes project/runtime validation.

**Gate:** end-to-end prompt-to-playable acceptance scenarios pass offline; unavailable providers do not break core.

### P5 — Subsystem integration
- Align scene/entity, physics, input, scripting/VM, asset, audio, animation, serialization, and export contracts.
- Integrate portable C99 core only behind a deliberate adapter and ABI/ownership plan; do not duplicate existing Kotlin behavior without benchmark evidence.
- Reuse assets and project metadata; avoid multiple competing caches and serializers.
- Keep existing public constructors, project files, and save formats compatible where practical.

**Gate:** integration tests and migration fixtures pass; no duplicated source of truth.

### P6 — Security, compatibility, and supply chain
- Validate HTML/DOM sinks, imported paths, archive traversal, compression ratios, file sizes, bytecode, and untrusted provider outputs.
- Review permissions, secrets, network cleartext, redirects, and local-loopback access.
- Add license/provenance inventory and dependency verification only after inspecting actual dependency graph.
- Test Android API 24 minimum, target SDK 36 behavior, supported browsers, WebGL/software fallback, and offline operation.

**Gate:** no unresolved critical/high severity findings; compatibility matrix documented.

### P7 — UX and accessibility
- Preserve established visual identity and navigation.
- Fix state inconsistencies, duplicate actions, stale status, touch target sizing, focus, contrast, localization, and error feedback.
- Reduce unnecessary recomposition and retained UI state.
- Ensure status labels represent actual capability/availability.

**Gate:** core workflows pass UI tests and manual touch/accessibility review.

### P8 — Performance and footprint
- Benchmark startup, interaction latency, frame-time percentiles, memory peak/steady state, CPU, GPU, battery/thermal, APK size, and repository/artifact size.
- Use device-tier budgets and adaptive quality; do not promise a universal FPS.
- Optimize assets by reference/reuse and measured compression; remove only proven redundant artifacts.
- Keep build caches, temporary output, and generated artifacts out of canonical source.
- Track before/after metrics for every optimization.

**Gate:** no regression in correctness; measured improvement in target metrics; footprint increase justified or reduced.

### P9 — Release and packaging
- Reconcile Android and Web/Studio provenance.
- Verify signing configuration, reproducible build, CI artifacts, checksums, and release notes.
- For genuine standalone HTML: pin Emscripten/toolchain, define browser host, bounded WASM memory, no-network behavior, and browser smoke tests. Do not label source preview as executable runtime.
- Produce deterministic packages with manifest and SHA-256 only after source selection is explicit.

**Gate:** CI pass, regression pass, device/browser smoke tests, artifact hashes, release provenance, and known limitations published.

## 5. RUN workflow and merge policy

Every RUN must follow:
1. Pre-run status and baseline check.
2. Research and smallest viable design.
3. One cohesive implementation slice.
4. Unit/static/integration tests.
5. Performance and footprint comparison where relevant.
6. Regression and compatibility checks.
7. Source integration and safe cleanup.
8. Commit with evidence, status, and remaining risks.

Status:
- **PASS:** required checks pass and no critical regression.
- **CONDITIONAL:** only documented noncritical gaps remain; no foundation/data-integrity failure.
- **FAIL:** build/test failure, data loss/corruption, critical regression, or unbounded resource issue.

Do not merge a FAIL result. Keep feature branches until PR merge and mainline CI pass. Use Git history/tags for provenance rather than copying full snapshots into the active workspace.

## 6. Initial acceptance metrics

Targets are engineering goals, not claims about current measured performance:
- Required unit/integration test suites: 100% pass.
- No known critical crash, data-loss, or security regression in tested scenarios.
- No unbounded queue or unowned long-lived resource.
- 30–60 FPS only where supported by device capability; report frame-time percentiles and device class.
- No unexplained growth in steady-state memory during soak tests.
- No increase in dependencies or workspace footprint without a recorded justification.
- Offline core workflows remain functional.
- Export formats pass round-trip and browser/device smoke tests.

## 7. Reference standards

- Android architecture: https://developer.android.com/topic/architecture
- Android modularization: https://developer.android.com/topic/modularization
- Android performance: https://developer.android.com/topic/performance
- Android testing: https://developer.android.com/training/testing
- Android Baseline Profiles: https://developer.android.com/topic/performance/baselineprofiles/overview
- MDN WebGL best practices: https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices
- WebGL context loss: https://wikis.khronos.org/webgl/HandlingContextLost
- Page Visibility API: https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API
- OWASP DOM XSS prevention: https://cheatsheetseries.owasp.org/cheatsheets/DOM_based_XSS_Prevention_Cheat_Sheet.html
- CMake testing: https://cmake.org/cmake/help/latest/manual/ctest.1.html

Re-check vendor documentation when implementation begins; pin toolchain versions and record the date/version used.

## 8. Current execution status

This plan is saved as the active roadmap. The first implementation slice is RUN53 foundation hardening on branch `codex/run53-foundation-hardening-v2`, based on the merged RUN52 mainline: improve portable-core malformed-save regression coverage, correct MCP capability status, and bound MCP scene-entity insertion with unique IDs, and cap active simulation projectiles, bound persisted project metadata, and move settings side effects after successful state commits. No new dependencies or public save-format changes are introduced. The source audit and branch reconciliation continue before broader refactors or destructive cleanup.

See `docs/FOUNDATION_AUDIT_RUN53.md` for findings and the exact scope of the first patch.


## 9. RUN78 — Graphics, audiovisual and cross-platform quality program

The detailed, versioned plan is maintained in [RUN78_GRAPHICS_AUDIOVISUAL_ARCHITECTURE_AND_EXECUTION_PLAN.md](RUN78_GRAPHICS_AUDIOVISUAL_ARCHITECTURE_AND_EXECUTION_PLAN.md). It extends (and does not supersede) the existing RUN65, RUN73, RUN74, RUN59 and unified-engine contracts.

Execution order is dependency-driven:
1. Consolidate ownership, package/API boundaries, feature capability reporting and resource lifecycle contracts.
2. Complete reusable 3D math, frustum/bounds visibility, render snapshots and deterministic render-list tests.
3. Implement a real GLES3/WebGL2 compatibility backend first, then Vulkan/WebGPU only behind tested capability gates; do not claim a backend until it draws the shared conformance scene on hardware/browser.
4. Add versioned material/PBR/shader and GPU resource contracts, then GLB/glTF and KTX2/PNG/WebP/SVG asset import, streaming, mipmaps and memory budgets.
5. Add animation, physics, camera, particles and persistent audio mixer in bounded, independently tested slices.
6. Add network replication and optional AI authoring/NPC adapters without putting inference or network I/O on simulation/render/audio critical paths.
7. Validate Android, desktop and PWA/WASM builds with visual regression, GPU/CPU profiling, thermal soak, memory, audio and network fault tests.

Every stage must record actual implementation paths, tests, benchmark environment, before/after measurements, compatibility impact and remaining limitations. Architecture proposals are not implementation evidence. The first RUN78 implementation slice is deliberately limited to a versioned plan plus CPU-side frustum culling; it does not claim a GPU backend or PBR pipeline.


## 10. RUN79 — Renderer resource contracts and render-pass foundation

RUN79 resource contracts are implemented and merged; the current state and acceptance gaps are recorded in [RUN79_RENDERER_RESOURCE_CONTRACTS.md](RUN79_RENDERER_RESOURCE_CONTRACTS.md). RUN80 is an integrated but partial GLES3 vertical slice: Compose gameplay snapshot publishing, EGL lifecycle recovery, indexed primitive draws and emulator instrumentation are connected. It must not be called production-complete until supported asset layouts, texture-backed materials, physical-device visual/performance evidence and fallback parity are verified.

## 11. P9 — Unified Game / Character Concept Intelligence

The staged implementation and acceptance criteria are maintained in [P9_UNIFIED_CONCEPT_INTELLIGENCE.md](P9_UNIFIED_CONCEPT_INTELLIGENCE.md). P9 is part of the official roadmap and must integrate with existing GameSpecV2, GenerationContext, humanoid generation and asset routing rather than duplicate them.

P9.1 deterministic prompt analysis and P9.2 versioned generation adapters are merged. The Studio can explicitly apply compatible hints to GenerationContext and the Humanoid Generator; a draft can be attached to GameSpecV2 customDimensions and projected into asset-request hints without changing the backend API. Only explicit evidence is applied, conflicts preserve existing settings, and the original bounded prompt/checksum remain traceable. This is not a complete semantic/LLM compiler. P9.3 character identity/anatomy/rig/animation contracts, game-design contracts, conflict repair and optional provider-neutral enrichment remain staged.

## 12. Cross-platform single-source policy

- One canonical domain model, versioned contracts, deterministic simulation rules and shared conformance fixtures.
- One maintained implementation per shared subsystem; avoid parallel Android/Web gameplay logic where a portable implementation is viable.
- Platform-specific adapters are allowed and required for OS lifecycle, input, graphics/audio contexts, storage, networking, permissions and console SDKs.
- TypeScript/React remains the current Web/Studio UI; Kotlin remains the Android host until a staged migration has proven compatibility; portable C99 is the compact runtime candidate and WASM compilation target.
- Evaluate Kotlin Multiplatform/Compose for incremental shared application logic/UI only after Web stability, bundle size, startup and Android integration are measured. Do not replace the current stack by assumption.
- SDL3 may be evaluated as a native platform adapter; console support requires vendor SDK/devkit access and cannot be inferred from generic SDL platform listings.
- Every shared contract must have TypeScript/Kotlin/C99/WASM conformance tests where that target is implemented. A target is not marked supported until build, automated tests and hardware/browser smoke tests pass.


---

## 13. Live repository baseline — 6 December 2026

The earlier sections are historical planning snapshots. Use this dated baseline for current status:

- Main HEAD after PR #109: 29bbce7b004c024a8c3011e94943a27a79563522.
- PR #103 merged: Android API 36 GLES3 emulator instrumentation and GLSurfaceView lifecycle/context recreation coverage.
- PR #104 merged: P9.1 deterministic Game/Character Concept Intelligence.
- PR #105 merged: P9.2 explicit versioned adapters to GenerationContext, Humanoid Generator, GameSpec custom dimensions and asset-request hints.
- PR #109 merged: bounded `/v1/generations` prompt validation (4,000 Unicode code points, HTTP 413 over limit), bounded GenerationContext strings and strict pre-insert eviction for generation/image-session stores.
- PR #105 had 11/11 GitHub Actions checks green, including Web Node 22/24, Android build/tests, API 36 instrumentation, CodeQL (Actions/JS-TS/Java-Kotlin/C++) and Dependency Review.
- Vercel deployment contexts were rate-limited by the connected account's daily quota. This is an external deployment blocker, not a successful deployment and not a source CI failure.
- GitHub API reported main was not protected. Enabling required PR reviews and required status checks is a P0 governance task.
- The P9 compiler remains deterministic and heuristic; it is not an LLM and does not claim unrestricted semantic understanding.
- Android GLES3 is a partial primitive renderer. Texture-backed materials, supported interleaved mesh formats, WebGL2 parity, full scene parity and physical-device performance/thermal evidence remain open.

Current feature maturity, quality gates, security checklist and defect-tracker protocol are in QUALITY_GOVERNANCE_AND_FEATURE_MATRIX.md. The ten-project reference comparison is in ENGINE_BENCHMARK_COMPARISON_TOP10.md.

## 14. Extended domain workstream

These are roadmap areas, not assertions that each subsystem is complete. Split work into testable vertical slices and reuse existing contracts rather than creating parallel systems.

- **Authoring and prompt:** intent, semantic entities, constraints, schema compiler, prompt repair, game/character specification, provenance and deterministic replay.
- **Engine foundation:** API contracts, entity lifecycle, scene graph, project graph, resource registry, plugin/capability model and deterministic scheduler.
- **Simulation:** math, transforms, physics, collision, navigation, crowd, AI perception, behavior trees/FSM, combat, interaction and world simulation.
- **Visual runtime:** 2D sprites/atlases, parallax, isometric projection, camera, 3D mesh/material/shader, animation/rig/skin, particles, VFX and render backends.
- **Audiovisual:** BGM/SFX mixer, voice lifecycle, spatial audio, timeline/cinematics, subtitles and asset transcoding.
- **Data and I/O:** project schema, save/load, compression, streaming, importer/exporter, cache, atomic writes, checksums and migration.
- **Gameplay/content:** game screen, HUD, menus, quest, inventory, dialogue, story, progression, economy, multiplayer/session and accessibility.
- **Delivery/operations:** packaging, signing, distribution, update/rollback, telemetry/privacy, admin/roles, editorial/content workflows, CI/CD and release governance.

Every workstream needs an owner, source-of-truth path, public contract, bounded resource policy, tests, benchmark, compatibility notes and documented unsupported cases.

## 15. Definition of done

A task is complete only when:
1. Scope and acceptance criteria are explicit.
2. Existing implementation/dependencies are audited before adding a subsystem.
3. Code, tests and documentation are updated together.
4. Relevant unit, integration, fuzz/static/security and platform tests pass.
5. Memory, CPU/GPU, queue, input and asset bounds are tested where relevant.
6. No known critical/high security issue or data-integrity regression remains.
7. CI evidence is linked to the exact commit.
8. Remaining limitations and follow-up issues are recorded.
9. PR review and required checks pass before merge.
10. Mainline CI is rechecked after merge.


## 16. Mungil language, bytecode and assembly workstream

The detailed implementation contract is in [MUNGIL_LANGUAGE_BYTECODE_SPEC.md](MUNGIL_LANGUAGE_BYTECODE_SPEC.md). This workstream extends the existing VM and assembler; it must not create a second competing instruction engine.

### P10 — Existing VM/assembler correctness
- Preserve the legacy 16-bit bytecode VM for compatibility.
- Preserve the 32-bit register assembly VM and MBIN2 v2 reader/writer as the current implemented format.
- Enforce exact operand arity, register and memory bounds, label safety, instruction-count caps and no partial executable output after compiler errors.
- Reject oversized MBIN2 programs rather than silently truncating.
- Require static verification before execution and retain gas/fuel limits.
- Add golden binary fixtures, malformed container tests, property tests and fuzz targets.

### P11 — Language specification and typed IR
- Define source grammar, lexical rules, comments, literals, identifiers, modules, functions, types, control flow, error semantics and versioning.
- Define typed, platform-neutral Mungil IR with explicit numeric semantics and deterministic ordering.
- Specify source maps, diagnostics, debug symbols and stable symbol IDs.
- Keep project/game schemas as data contracts; do not conflate JSON/project schemas with executable bytecode.

### P12 — Compiler pipeline and optimization
- Implement lexer/parser/AST and semantic/type validation in staged, independently testable components.
- Lower AST to typed IR; validate control-flow graphs and resource/capability use.
- Add deterministic optimization passes only after reference semantics and golden tests are stable.
- Require optimization equivalence tests and reproducible compilation outputs.

### P13 — Portable execution backends
- Use WebAssembly as the first standardized portable sandbox backend where the existing Emscripten path is appropriate.
- Keep the custom register VM for small deterministic scripts requiring strict fuel and narrow host capabilities.
- Evaluate native code generation through maintained compiler toolchains (e.g. LLVM/Clang) before writing architecture-specific assembly.
- Treat ARM64, x86-64 and other native assembly as target-specific output, never as the canonical source language.
- No JIT in untrusted contexts without a dedicated security and memory-execution review.

### P14 — Runtime ABI and engine integration
- Define versioned host-call ABI for scene, entity, math, physics, animation, audio and project services.
- Use capability IDs and explicit permissions; no raw pointer exposure, arbitrary filesystem/network access or direct OS syscalls from scripts.
- Keep resource handles generation-checked and memory/stack/table/host-call budgets bounded.
- Add conformance tests for TypeScript, C99, WASM and Android adapters only where implemented.

### P15 — Tooling, packaging and production readiness
- Provide assembler/disassembler CLI, formatter, diagnostics, debugger hooks, source maps and reproducible build manifests.
- Define signed/hashed program packages and backward-compatible version migration.
- Add fuzzing for lexer/parser/verifier/decoder/interpreter and differential tests across backends.
- Benchmark compile time, code size, execution throughput, startup and memory against the current VM and direct C99 baseline.
- Publish compatibility guarantees and supported/unsupported language features.

Do not claim P11–P15 complete until code, tests, CI and documented compatibility evidence exist.


## 17. Live repository baseline — 6 December 2026, follow-up

This section supersedes earlier dated snapshots where they conflict.

- Main includes PR #112 at `8155f18334bfbc58ca2c59c9f7d7e4c59d75aa9f`.
- PR #112 passed Web Node 22/24 tests, type-check, production build, repository security scan, cross-platform static analysis, Android JVM tests, debug/release APK assembly, API 36 GLES3 instrumentation, CodeQL JS/TS, Java/Kotlin, C++ and Actions, and Dependency Review before merge.
- PR #115 was closed as superseded after its base moved; the same MPAK7 encoder-bound fix and tests were reapplied on current main in PR #116.
- PR #116 is open on branch `fix/compression-input-bound-after-vm-hardening`; Web and Android CI were queued at the time of this update. Do not merge until exact-head CI and review gates pass.
- Vercel checks may fail due to external daily deployment quota. Track that separately; do not classify it as source CI success or failure.
- Issues #106, #110, #113 and #114 remain active work items. GitHub Issues and PRs remain the authoritative defect and delivery tracker.

### Immediate next execution order

1. Complete PR #116 validation and merge only after exact-head source/security checks pass.
2. Refresh main protection/ruleset and require reviews plus named CI/security checks; verify enforcement rather than assuming it.
3. Continue issue #114 in small stages: frozen legacy/MBIN2 golden fixtures, lexer/parser limits, AST/diagnostics, symbol resolution, type checking, deterministic typed IR, then backend.
4. Continue issue #113 with canonical schemas, deterministic fixed-step schedule, lifecycle/ownership contracts and cross-language conformance fixtures.
5. Address issue #110 deployment threat model and issue #106 reliability governance.
6. Keep all rendering, audio, AI, compression, I/O, gameplay and authoring work behind existing canonical contracts; add no parallel subsystem until inventory proves a gap.


## 18. Gradle toolchain refresh — 6 December 2026

- Current stable Gradle release verified from the official Gradle release page: **9.9.3** (27 November 2026). Do not use nightly/snapshot builds for production CI.
- Android Gradle Plugin remains **9.1.1** and Kotlin Gradle Plugin remains **2.2.21** in this change. AGP 9.1.1 declares Gradle 9.3.1 as its minimum; Gradle 9.9.3 is selected as the latest stable release, subject to exact-head Android CI verification.
- Android CI and Kotlin CodeQL build now install the same pinned Gradle version and print `gradle --version` before building.
- The repository does not currently track `gradlew`, `gradlew.bat`, or `gradle/wrapper/gradle-wrapper.jar`; CI therefore uses `gradle/actions/setup-gradle@v6` with an explicit version. Do not claim the Gradle Wrapper is installed until its scripts and verified wrapper JAR are committed.
- Gradle configuration cache is not enabled in this slice: first validate AGP/Kotlin plugin compatibility and configuration-cache diagnostics, then enable only with repeatable CI evidence.
- Preserve JDK 17, SDK 36, minSdk 24, and the existing single Android module until compatibility and performance measurements justify changes.
- Acceptance: Android JVM tests, debug/release APK builds, API 36 instrumentation, Kotlin CodeQL tracing, Web CI, security scans and Dependency Review pass on the exact PR head. Compare build duration and cache behavior against the prior baseline; do not claim faster builds without measurements.

## 19. Post-audit verification baseline — 6 December 2026

Supersedes earlier pending lists for locally verifiable Web, backend, C99 header/interop, and compiler milestones:

- **Security & API boundaries (`Issue #110`, `PR #125` scope):** verified endpoint-specific body budgets (`server.ts`), LRU rate limiting, optional Bearer token auth (`MUNGIL_API_TOKEN`), bounded AI concurrency & timeouts (`src/engine/serverSafety.ts`), Android `allowBackup="false"`, and HTTPS-first `network_security_config.xml`.
- **MCP Streamable HTTP & CLI parity (`Issue #121`, `Issue #123`):** `/api/mcp` supports `POST`/`DELETE`/`GET` lifecycle, `2024-11-05..2026-07-28` negotiation, `Mcp-Session-Id` LRU+TTL store, and shared `src/engine/mcpRouter.ts` execution in `tools/mcp-server.mjs`.
- **Canonical contracts & C99 interop (`Issue #113`):** restored `portable-core/include/mungil/mungil.h` and verified byte-exact 6,164-byte `MNG1` v2 save round-trip parity (`src/engine/canonicalContracts.ts`) using GCC C99 `-fsanitize=address,undefined` + TypeScript tests.
- **Typed `.mg` compiler & IR (`Issue #114`):** `src/engine/mungilLang.ts` delivers bounded `.mg` lexing/parsing, strict type/capability checking, CFG return validation, constant-folding/DCE Typed IR optimization, reference IR evaluation, and MBIN2 register lowering.
- **Procedural audio, P9.7 Unified Asset Contracts, P9.8 Generator QA & Conformance:** `src/engine/audio.ts` maps all 12 `ArtStyleId` themes to procedural BGM profiles across 2D/3D/Sandbox viewports; `src/engine/canonicalContracts.ts` + `src/engine/liveAssetBridge.ts` govern `image`, `sprite`, `glb`, `humanoid`, `hud`, `audio`, and `vfx`; `src/engine/generatorQa.ts` validates 10 multilingual golden prompts end-to-end.
- **Dynamic `ResolutionScaler` & Creative Concept Diversification:** `src/components/ResolutionScaler.tsx` + `src/engine/powerScaler.ts` enforce live `devicePixelRatio`/`ResizeObserver`/battery scaling inside `GameViewport.tsx` for low-end mobile devices (Itel A70 tier); `src/engine/conceptDiversifier.ts` + `src/engine/pixelSpriteEngine.ts` + `src/engine/gameSpecV2.ts` + `GeneratorStudioPanel.tsx` generate unique remixes from identical prompts while preserving locked prompt constraints and `variationSalt=0` bit-exact determinism (`npm test`: `175/175`, GCC C99 ASan/UBSan passing, `tsc --noEmit` & Vite build clean, Playwright Chromium desktop `1440x900` & mobile `390x844` verified with `0` console errors).

**Needs verification outside container:**
- Running Android Gradle JVM (`CrossPlatformConformanceTest.kt`), debug/release APK builds, emulator instrumentation, and CMake/Emscripten `.wasm` compilation (`gradle`, `java`, `cmake`, `emcc` not installed here).

**Blocked / requires external environment:**
- Enabling GitHub `main` branch protection rulesets (requires repository admin credentials/API).
- Physical low-end Android (Itel A70) thermal/FPS soak benchmarking.



## Latest audit addendum — 6 December 2026

Current GitHub baseline: `main` HEAD `95a44251b8776a93cd785d41fcedaf2a798b90a9`.

### Immediate execution order

1. **P0 Android CI regression:** fix unresolved `BytecodeVm` and `ArtStyles` imports from `ai.mungil.engine.legacy`. PR #132 contains the focused correction; require exact-head Android JVM, APK, API 36 instrumentation and CodeQL Java/Kotlin checks before merge.
2. **P0 backend security:** PR #130 contains production fail-closed `MUNGIL_API_TOKEN` configuration. Keep the backend non-production-ready until a trusted gateway identity model, distributed abuse controls, provider quotas and deployed smoke tests are evidenced. PR #126 process-local concurrency limits are defense-in-depth only.
3. **P0 deployment:** PR #127 Vercel adapter remains open. Distinguish source CI from deployment checks; Vercel reported the account daily deployment quota, so deployment verification is externally blocked until quota availability.
4. **P1 canonical generation:** PR #131 establishes only a bounded request/response boundary and static system-policy compiler foundation. Continue with per-target adapters, cancellation, byte/hash verification and platform conformance without duplicating domain owners.
5. **P1 humanoid asset integration:** PR #132 adds a bounded importer for 14 KayKit animation GLBs and two mannequin GLBs, license preservation, clip/hash manifest and tests. Import binary assets from the original CC0 archive in the repository checkout; then add retarget fixtures and Android/Web playback tests before enabling them as defaults.

### Latest CI evidence

- Main Web Node 22/24 and JavaScript/TypeScript, C++ and Actions CodeQL checks passed on the latest main push.
- PR #132 corrected the Kotlin imports. Its exact-head Android JVM/build/instrumentation and Java/Kotlin CodeQL checks passed before merge; the post-merge main workflow also completed successfully for Android, Web Node 22/24, CodeQL and Dependency Review.
- Do not attribute pre-merge failures to the current main HEAD.
- Main branch protection remains unchanged by instruction and is still disabled; do not mark the release-governance gate complete.

Do not mark any of these workstreams complete from PR creation or local importer tests alone. Require exact-head CI, integration evidence and platform-specific validation.


## 20. Asset Workshop and current integration status — 6 December 2026

### Baseline and completed integration

- Current main baseline after Android/KayKit integration: 790362916304f409c8f5805d8c4cd4e29b73fcfc.
- PR #132 is merged. Its 13 exact-head checks completed successfully, covering Web Node 22/24, Android JVM/build/instrumentation, CodeQL language scans, Actions analysis and Dependency Review.
- No branch protection setting on main was modified.

### Asset Workshop delivery slice

Implemented on isolated branch feat/asset-workshop-zip-3d-preview; PR #133 is open and mergeable. Exact-head CI on 5f6bc110ea1f0fb2a4c337554b524c2e02ed8ba2 completed successfully:

- Bounded ZIP parser for single-disk ZIP STORE/DEFLATE, central/local header consistency, optional data descriptors, CRC-32, UTF-8 names, path/collision/symlink/encryption/special-file checks and streamed bounded raw-DEFLATE expansion.
- Device-aware archive budgets, no new ZIP runtime dependency, no filesystem extraction and no backend upload.
- Studio tab for asset inventory, selection, GLB preview, raster image/audio preview, individual downloads and deterministic selected-asset ZIP export.
- Existing GLB preflight/loader reused. Byte-based glTF loading now has strict embedded-resource policy so imported models cannot request arbitrary external buffer/image URIs.
- ImageBitmap-aware texture disposal added to reduce GPU/image memory retention.
- Asset Workshop exposes mesh, vertex, triangle, material, animation and bounding-box dimension metadata for each inspected GLB.
- Humanoid auto-rig and retarget imports now run the same strict embedded-resource preflight before GLTFLoader parsing and use shared `disposeThreeTree` cleanup for geometry, materials, textures and ImageBitmap objects.

### Asset Workshop acceptance checklist

- [x] Reuse existing storage path guard and GLTFLoader/runtime rather than add parallel asset systems.
- [x] Bound archive bytes, member count, individual and aggregate expanded sizes, and compression ratio.
- [x] Reject traversal, duplicate case-folded paths, symlinks/special files, encrypted/unsupported features and ZIP64.
- [x] Check central/local metadata and CRC-32 before accepting extracted bytes.
- [x] Keep import atomic in the UI; export only explicitly selected asset bytes.
- [x] Exact-head Web Node 22 and Node 24: each ran 186/186 unit tests, TypeScript type-check, Vite production build, repository security policy scan and cross-platform static analysis (0 errors, 0 warnings).
- [x] Exact-head GitHub CodeQL: JavaScript/TypeScript, C++, Java/Kotlin and Actions all successful; aggregate CodeQL successful with zero annotations.
- [x] Exact-head Android optimized APK build and GLES3 API 36 instrumentation successful.
- [x] Exact-head Dependency Review successful.
- [ ] Browser/WebView smoke test for GLB, image/audio preview, context loss and archive round-trip.
- [ ] Physical low-memory Android thermal/FPS and allocation profiling.
- [ ] Native Android asset-pack intake and runtime parity.

### Open pull requests and active issues

- PR #130: production fail-closed API auth is BLOCKED pending triage of five high-severity CodeQL alerts; do not merge until the security findings are resolved and exact-head checks pass.
- PR #126: per-process pre-parse concurrency gate is PARTIAL defense-in-depth; it does not provide distributed rate limiting or volumetric DDoS mitigation.
- PR #127: Vercel adapter source is PARTIAL; deployed verification remains constrained by external daily deployment quota.
- PR #128: bytecode parser input bounds; tests passed on the inspected PR head, but branch synchronization and exact-head regression validation remain.
- PR #129: Unicode prompt boundary fix; tests passed on inspected PR head, but branch synchronization and exact-head validation remain.
- PR #131: provider-neutral generation contract is PARTIAL and draft; it is not a completed cross-platform generator/runtime integration.
- Issue #106: quality governance and measured reliability/performance remain active.
- Issue #110: backend security requires gateway identity, distributed abuse control, provider/spend quotas and deployment smoke evidence in addition to application token checks.
- Issue #113: canonical contracts need further lifecycle/ownership and cross-language conformance work.
- Issue #114: typed language/IR/MBIN2 foundation exists; symbol/import resolution, stronger semantics, fuzz/property coverage and runtime verification remain.
- Issue #121: MCP transport compatibility and protocol conformance remain active.
- Issue #123: bounded schema enforcement exists; exhaustive schema/catalog parity, fuzz/property tests and negative side-effect tests remain.

Branch synchronization is required for the open PRs based on earlier main commits. Resolve changes in dependency order and avoid merging CI evidence from stale heads. Vercel quota and physical-device testing are external blockers, not source-code test passes.


## Cross-engine project and optical media analysis — partial implementation

Dependent branch: feat/cross-engine-project-iso-analyzer, based on Asset Workshop PR #133 (not based directly on main).

- [x] Reuse existing parseZipArchive, createZipArchive, ZIP path canonicalization and asset bytes; no duplicate archive parser or asset registry.
- [x] Add bounded project descriptor analysis for Godot, Unity and Unreal; enumerate scenes/assets and report available dependency/missing-reference edges.
- [x] Preserve original source paths/bytes; suggested canonical target mapping is metadata only and explicitly requires user confirmation.
- [x] Add ISO-9660/ECMA-119 primary-volume and bounded directory metadata analysis using Blob.slice, validated endian pairs, directory record lengths and extent bounds.
- [x] Add user-confirmed selected-file export from ordinary ISO extents to the existing deterministic ZIP writer with file-count, per-file and total-size caps.
- [x] Add unit fixtures for three engine descriptors, missing/available references, ISO directory listing, malformed descriptor/endian/range data and bounded selected extraction.
- [x] Exact-head Node 22 and Node 24: each passed 197/197 unit tests, TypeScript type-check, Vite production build, repository security policy scan and cross-platform static analysis.
- [x] Exact-head Dependency Review and CodeQL Actions, C++, JavaScript/TypeScript and Java/Kotlin completed successfully.
- [x] Exact-head Android JVM tests, debug APK, optimized release APK and GLES3 API 36 instrumentation completed successfully.
- [ ] Manual browser/WebView, real project fixtures and physical low-memory Android acceptance remain open.
- [ ] Manual browser/WebView smoke for project upload, report navigation, ISO scan, selected export and cancellation/large-file behavior.
- [ ] Golden project fixtures from real supported versions with redistribution licenses and expected dependency maps.
- [ ] Extend project-specific scene extraction/mapping only after scene contract compatibility is established; keep scene hierarchy, transforms, material and texture links, animation identifiers, gameplay parameters and prompt provenance intact.
- [ ] Add a verified round-trip ISO writer only for user-owned/open, non-protected data formats; no DRM bypass, decryption-key workflows, signature bypass or proprietary protected-ROM reconstruction.

Current implementation does not parse Unity serialized binary assets, Unreal package binaries/Blueprints, Godot arbitrary resource serialization, Joliet/Rock Ridge/UDF, ISO multi-extent file reconstruction, console-specific protected formats or proprietary ROM internals. These remain opaque/manual-review items.


## Current repository dependency audit — 6 December 2026

Current `main` baseline: `790362916304f409c8f5805d8c4cd4e29b73fcfc`. PR #132 is merged; its Android import regression is no longer an open mainline defect.

### Open PRs and integration state

- #126 — process-local pre-parse concurrency gates. PARTIAL: defense-in-depth only; not distributed quotas/WAF/DDoS controls. Stale base.
- #127 — Vercel adapter/provider switching. PARTIAL: source CI green; deployment smoke, durable state behavior and edge rate limits remain unverified. Stale base.
- #128 — bounded audio bytecode parser. PARTIAL: old base; hardware audio behavior still needs testing.
- #129 — Unicode prompt boundary fix. NEEDS VERIFICATION against current main.
- #130 — production fail-closed API token. BLOCKED: five high-severity CodeQL alerts reported in the PR remain untriaged; verify trusted gateway injection and deployment smoke before merge.
- #131 — provider-neutral generation contract. PARTIAL: descriptor boundary, not completed provider execution. Stale base.
- #133 — Asset Workshop ZIP import/export and GLB/image/audio preview. SOURCE CI PASS; manual browser/WebView and physical low-memory device acceptance remain.
- #135 — documentation-only audit update. Superseded by this consolidated audit; close after integration.
- #137 — cross-engine project and ISO analyzer. SOURCE CI PASS on implementation commit `87cf6527c0de498d3be2fc22d6532069f66acf7d`; stacked on #133. Manual browser/WebView and physical-device acceptance remain.

PR #136 was closed as an older duplicate of #137.

### Open issues

#106 quality governance; #110 backend exposure, auth and abuse controls; #113 canonical engine contracts; #114 typed Mungil language/AST/IR; #121 MCP transport compatibility; #123 MCP schema and deterministic dispatch; #134 cross-engine project/ISO adapters.

### Priority order

1. Triage/fix the #130 CodeQL alerts and complete backend threat controls in #110; validate production token injection without exposing secrets to browser bundles.
2. Merge #133 only after browser/WebView/physical low-memory acceptance; then integrate dependent #137.
3. Synchronize stale PRs #126/#127/#128/#129/#131 to current main and rerun exact-head checks. Do not treat old-base green CI as current-base verification.
4. Continue #121/#123 MCP protocol/schema enforcement.
5. Continue #113/#114 by extending existing canonical contracts, .mg compiler, Typed IR, MBIN2 assembler, verifier and VM; do not duplicate them.
6. Continue Android/browser/rendering/physics/AI/audio/memory work with reproducible profiling and regression suites.

The current #137 exact-head source validation passed: Node 22/24 each 197/197 tests, type-check, production build, security policy scan and cross-platform static analysis; Dependency Review; four CodeQL jobs; Android JVM/debug/release APK; and GLES3 API 36 instrumentation. Manual acceptance and deployment are separate gates. Main branch protection remains untouched by explicit instruction.
