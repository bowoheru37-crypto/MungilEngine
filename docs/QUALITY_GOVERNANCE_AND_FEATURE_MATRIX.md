# MungilEngine — Quality Governance, Feature Matrix & Defect Tracker

Audit date: 6 December 2026 (Asia/Jakarta)  
Repository: https://github.com/bowoheru37-crypto/MungilEngine  
Verified main baseline after PR #109: 29bbce7b004c024a8c3011e94943a27a79563522

This is the operational quality register. It distinguishes implementation evidence from plans. A green build is not proof of zero defects, zero leaks, physical-device stability or production security.

## 1. Quality objectives

| Objective | Required controls | Evidence |
|---|---|---|
| No NPE/null dereference | Validate nullable inputs at boundaries; explicit result types; Kotlin null safety; TS runtime validation; C pointer/length contracts | Static analysis and boundary/malformed-input tests |
| No crash/force close | Lifecycle-safe ownership, deterministic cleanup, exception boundaries and recovery | JVM/unit, Android instrumentation, browser smoke and soak tests |
| No OOM | Hard byte/count/depth limits, streaming, bounded caches/queues | Adversarial size tests and peak/steady memory profiles |
| No leaks | Single resource owner, idempotent close, cancellation and context-loss cleanup | Repeated lifecycle tests and heap/native/GPU/audio soak |
| No lag/stutter | Fixed-step simulation, bounded catch-up, no blocking I/O/inference on hot paths | Frame-time p50/p95/p99, input latency, CPU/GPU and thermal traces |
| No redundancy | Single source of truth, duplicate API/file/asset checks, dependency inventory | Static inventory, hashes and architecture review |
| No conflicts | Versioned contracts, adapters and migration fixtures | Cross-target conformance and compatibility tests |
| No exploit/vulnerability | Threat modelling, least privilege, untrusted-input validation, supply-chain scanning | CodeQL, dependency review, secret scan, fuzz and manual review |
| No errors/warnings | Treat compiler/linter/test warnings as actionable; justified waivers have expiry | CI logs and tracked waiver register |
| No typo/docs drift | Spell/style/link checks and code-to-doc traceability | Documentation CI and reviewed feature matrix |

Acceptance wording is “no known unresolved issue in the tested scope” when supported by evidence. Absolute zero-defect claims are not allowed.

## 2. Verified baseline

- PR #103 merged: API 36 emulator instrumentation for GLES3 EGL/indexed-draw smoke and GLSurfaceView lifecycle/context recreation.
- PR #104 merged: P9.1 deterministic prompt analysis and provenance.
- PR #105 merged: P9.2 versioned adapters to GenerationContext, Humanoid Generator, GameSpec custom dimensions and asset-request hints.
- PR #105 head 002de84463b08a13a3123859d5af62a9a8b1811d had 11/11 GitHub Actions checks green: Web Node 22/24, Android, API 36 instrumentation, CodeQL for Actions/JS-TS/Java-Kotlin/C++, Dependency Review and Gradle dependency submission.
- Three Vercel statuses failed only because the account exceeded its daily deployment quota. They are not successful deployments and not source/test failures.
- Main HEAD after PR #109 squash merge: 29bbce7b004c024a8c3011e94943a27a79563522.
- PR #109 merged: 4,000-code-point prompt boundary, bounded generation context, capped generation/session maps and regression tests.
- PR #107 documentation PR was still open during this follow-up and its content is being carried into this consolidated documentation branch.
- GitHub API reported main.protected=false. Required status checks and reviews were not enforced: P0 governance gap.
- Open tracking issues at the follow-up audit: #106 quality governance and #110 backend exposure/abuse controls. Issue #108 was closed after its fixes merged in PR #109. PR #107 documentation consolidation is superseded by PR #111 and should be closed after the consolidated documentation is merged.
- Android GLES3 is a partial primitive renderer. Texture-backed materials, supported interleaved mesh layouts, WebGL2 parity, full scene parity and physical-device performance/thermal evidence remain open.
- P9 is deterministic heuristic analysis plus explicit adapters, not a complete semantic/LLM compiler. Confidence-calibrated multilingual extraction, character/game design contracts, explainable repair, optional provider enrichment and backend request integration remain staged.

## 3. Master release checklist

### P0 — Repository integrity and governance
- [ ] Enable branch protection/ruleset for main.
- [ ] Require pull requests; block direct pushes and force pushes.
- [ ] Require Web, Android JVM/build, Android instrumentation, C99 GCC/Clang sanitizer tests, CodeQL, Dependency Review, secret scanning and docs checks.
- [ ] Require independent review where ownership permits.
- [ ] Reconcile branches/PRs as merged, stale, duplicate or unique.
- [ ] Inventory source, generated files, archives, assets, licenses and provenance.
- [ ] Verify no credentials, tokens, signing keys or private data are committed.
- [ ] Establish reproducible test, APK/bundle, memory, startup and frame-pacing baselines.

### P1 — API, schema and null safety
- [ ] Audit public APIs for nullability, defaults, numeric overflow, invalid enum values and untrusted object shapes.
- [ ] Validate TypeScript runtime boundaries; types alone do not validate external data.
- [ ] Validate Kotlin platform/service results and lifecycle state.
- [ ] Validate C pointer, length, alignment, integer conversion and ownership contracts.
- [ ] Version GameSpec, scene/project and save schemas with migration fixtures.
- [ ] Ensure parse/import failures do not partially mutate live state.

### P2 — Memory, lifecycle and concurrency
- [ ] Map owners for renderer/GPU handles, textures, buffers, audio tracks, listeners, coroutines, workers, timers and caches.
- [ ] Make start/stop/close idempotent; test repeated transitions.
- [ ] Bound queues, pools, caches, entity counts, asset dimensions, archive expansion and concurrent jobs.
- [ ] Propagate cancellation and timeouts through generator/provider workflows.
- [ ] Test background/foreground, activity recreation, EGL/WebGL context loss and route changes.
- [ ] Run soak tests and compare retained heap/native/GPU/audio resources.

### P3 — Runtime, logic, math, physics and gameplay
- [ ] Deterministic fixed-step simulation and bounded catch-up.
- [ ] Stable coordinate spaces, transforms, precision and overflow handling.
- [ ] Collision boundary/property tests and broadphase/reference parity.
- [ ] Deterministic seeded replay and save/load continuation.
- [ ] AI state transitions, bounded perception, pathfinding, obstacle/crowd avoidance and NPC lifecycle.
- [ ] Combat hitboxes, invulnerability frames, cooldowns, resource costs and animation synchronization.
- [ ] Scene hierarchy, camera transforms, culling and visibility tests.

### P4 — Rendering, 2D/3D and animation
- [ ] Backend-neutral render contract and capability probing.
- [ ] GLES3/WebGL2 conformance scene, context recovery and software fallback.
- [ ] Texture-backed materials, supported mesh formats, shader validation and GPU budgets.
- [ ] Sprite batching, atlas limits, alpha/blend correctness and pixel-art scaling.
- [ ] Parallax/isometric coordinate and depth-order tests.
- [ ] 3D camera, frustum, LOD, skinning, retargeting, animation blending and asset restoration.
- [ ] Visual regression captures on browsers and physical Android devices.
- [ ] No Vulkan/WebGPU/console claims without executable adapter and conformance evidence.

### P5 — Audiovisual, assets and compression
- [ ] Audio ownership, sample format, channels, sample-rate conversion and underrun handling.
- [ ] BGM/SFX/VFX/particle scheduling and voice budgets.
- [ ] Compression format, decompressed-size ceilings, checksum and corruption handling.
- [ ] Streaming/incremental decode for large assets; avoid unbounded copies.
- [ ] GLB/glTF, image, sprite, mesh, audio and archive import/export validation.
- [ ] Verify asset licensing, attribution, provenance and deterministic manifests.

### P6 — AI and prompt/generator intelligence
- [x] P9.1 deterministic prompt analysis merged (#104).
- [x] P9.2 versioned explicit generation adapters merged (#105).
- [ ] P9.3 character identity, anatomy, rig, skinning and animation specification.
- [ ] P9.4 game design/worldbuilding contracts: core loop, genre, progression, levels, quests, economy and narrative.
- [ ] P9.5 dependency graph, ambiguity resolution and explainable prompt repair.
- [ ] P9.6 provider-neutral optional LLM enrichment with offline fallback, timeout, cancellation and schema validation.
- [ ] P9.7 backend asset-request integration after API compatibility tests.
- [ ] P9.8 golden prompt corpus, regression benchmark, quality calibration and provenance.
- [ ] Guard prompt injection, unsafe generated code, untrusted URLs, path traversal and provider output abuse.

### P7 — I/O, persistence, packaging and distribution
- [ ] Validate paths, MIME/magic bytes, size, archive depth, compression ratio and decompressed-byte limits.
- [ ] Atomic save writes, checksums, corruption recovery and backward-compatible migrations.
- [ ] Bounded async I/O, cancellation, retry/backoff and clear error states.
- [ ] Deterministic package manifests and SHA-256 checksums.
- [ ] Android signing and release artifact provenance.
- [ ] Web/PWA offline cache update/rollback and storage quota handling.
- [ ] Desktop packaging only after an actual desktop host exists.
- [ ] Console packaging only with authorized vendor SDK/devkit and certification path.

### P8 — Performance and UX
- [ ] Benchmark cold/warm start, input latency and frame-time p50/p95/p99.
- [ ] Profile heap/native/GPU/audio memory, CPU/GPU, battery and thermal behavior on device tiers.
- [ ] Measure compression ratio and decode time together.
- [ ] Reduce hot-loop allocations only after profiling and preserve parity tests.
- [ ] Verify HUD readability, responsive screens, touch accessibility, focus, contrast and localization.
- [ ] Run low-end Android and browser throttling/offline scenarios.

### P9 — Documentation and production readiness
- [ ] Feature matrix matches code and test evidence.
- [ ] README setup commands reproduce current CI.
- [ ] Architecture diagrams and API/schema versions are current.
- [ ] Known limitations and unsupported targets are explicit.
- [ ] Release notes, changelog, license notices and provenance are complete.
- [ ] Critical/high security findings are closed or release-blocking.
- [ ] Final mainline CI and target-device/browser smoke tests pass.

## 4. Feature inventory and maturity

Legend: Implemented = code and test/CI evidence for stated scope; Partial = bounded slice with important acceptance gaps; Foundation = contracts/primitives; Planned = no evidence of complete implementation.

| Domain | Repository evidence | Maturity | Next acceptance gap |
|---|---|---|---|
| Bytecode/assembly & `.mg` compiler | `src/engine/bytecode.ts`, `src/engine/mungilLang.ts` | Implemented v1 scope: legacy 16-bit VM, 32-bit register VM (`MBIN2` v2), bounded `.mg` parser/type-checker/capability gate, deterministic Typed IR optimizer, reference evaluator, and MBIN2 differential lowering | `.mg` -> WASM backend (L5), native codegen/LLVM (L6), and libFuzzer corpus remain planned |
| Prompt intelligence | src/engine/conceptIntelligence.ts, conceptAdapters.ts | Implemented, deterministic scope | Confidence calibration, multilingual corpus, repair, backend integration |
| Game/character generator | Studio panels, multi-agent pipeline, GameSpec | Partial | End-to-end generated-project acceptance |
| Humanoid 3D | humanoidGenerator.ts, GLB tooling | Partial | Anatomy, production rig/skin, retarget corpus, physical render QA |
| Enemy/NPC AI | enemy AI/gameplay and unified AI docs | Partial | Unified perception/behavior/combat/navigation lifecycle tests |
| Movement/gameplay | universalMovementSystem.ts, gameplay bridge | Implemented for covered states | Cross-target conformance, replay and soak |
| Navigation/crowd | navigation3d, crowdAvoidance3d | Partial | Large-world benchmarks and dynamic obstacle stress |
| Math/physics/collision | runtime math, AABB/capsule/swept tests | Foundation/partial | Cross-language parity, numeric fuzz and physics integration |
| Scene/world state | bounded scene hierarchy and contracts | Partial | Persistence, streaming, large-scene stress and replay |
| 2D/sprite/parallax/isometric | Web/Three.js and game modules | Partial | Dedicated conformance and low-end profiling |
| 3D renderer/camera | Android GLES3 primitive backend, render contracts | Partial | Materials, mesh layouts, WebGL2 parity, device visuals/perf |
| Animation/movies | humanoid clips and retargeting foundations | Partial | Blend graph, facial/IK coverage, cinematic timeline |
| Audio/BGM/SFX | AudioTrack PCM and asset decoder foundations | Partial | Unified mixer, spatial audio, voice budgets and device matrix |
| VFX/particles | effect/game systems and renderer foundations | Partial | GPU/CPU budgets, replay and lifecycle tests |
| Compression/assets | MPAK7 optimized asset runtime | Implemented for supported formats | Fuzzed limits, streaming and format parity |
| Storage/save | MNG1 v2, CRC32, v1 compatibility | Implemented for documented format | Atomic-write, migration corpus and fuzzing |
| Import/I/O | Universal importer and archive guards | Partial | Format-specific fuzzing, streaming and rollback |
| Web/PWA | React/Vite/PWA configuration | Implemented Web target | Browser matrix, offline update/rollback and performance |
| Android | Kotlin/Compose, API 36 CI, minSdk 24 | Implemented Android app | Physical low-end device, API 24+ matrix and soak |
| Desktop | Portable core and shared contract direction | Planned/partial | Concrete host, packaging and input/audio/render smoke |
| Console | Architecture/adapters policy | Planned | Licensed SDK/devkit, vendor adapter and certification |
| Quest/inventory/story/HUD/menus | Some game-specific UI/state concepts may exist | Unverified as complete systems | Inventory code paths and playable acceptance scenarios |
| Project/editor/workflow/admin/distribution | Studio and project workflow foundations | Partial | Versioned project lifecycle, roles, audit and release management |

A filename or class name alone does not prove a complete feature.

## 5. Bug and vulnerability tracker protocol

GitHub Issues is the source of truth; do not maintain a stale parallel list. At the 6 December follow-up, issue #106 tracks quality governance and issue #110 tracks backend exposure, abuse controls and Android cleartext policy. PR #111 has merged; PR #112 carries the next VM/compiler hardening slice. Keep GitHub Issues as the live source of truth and create one issue per independently actionable defect.

Required issue fields: ID and affected commit/version; severity S0 Critical/S1 High/S2 Medium/S3 Low/S4 Informational; category; affected platform/device/browser; reproducibility; minimal reproduction; expected/actual behavior; sanitized logs; root cause; impact/exploitability; fix PR; regression test; verification evidence; backport requirement.

Triage:
1. S0/S1 blocks release and merge to protected release branches.
2. S2 needs an owner and milestone.
3. S3/S4 are scheduled by impact and maintenance cost.
4. Do not publicly disclose exploit details before remediation; use private vulnerability reporting where available.
5. Close only with a regression test or repeatable verification.
6. Link duplicates and preserve provenance.

## 6. Security checklist

- [ ] Threat-model prompts, generated code, imports, archives, saves, network, local server, MCP and provider output.
- [ ] Path traversal, symlink escape, archive/decompression bombs, parser depth and oversized input.
- [ ] XSS/HTML injection, unsafe URL schemes, DOM sinks and CSP.
- [ ] SSRF, localhost access, redirect validation, DNS rebinding and egress controls.
- [ ] Auth/session, authorization, CSRF, CORS, rate limits and secret handling.
- [ ] Bytecode/VM validation, bounds checks, integer overflow and untrusted scripts.
- [ ] Dependency provenance, lockfile integrity, license compliance and vulnerable transitive packages.
- [ ] Android exported components, permissions, cleartext, WebView, storage and backup rules.
- [ ] C/C++ undefined behavior, use-after-free, out-of-bounds, integer overflow, races and fuzz coverage.
- [ ] GPU/audio handles, stale generations, context loss, double free and resource exhaustion.
- [ ] CI token permissions, pinned third-party Actions, artifact integrity and release signing.

## 7. Performance/reliability scorecard

Record actual before/after values per commit, device and scenario; never insert guessed numbers.

| Metric | Required reporting |
|---|---|
| Startup | Cold/warm ms, device class, p50/p95 |
| Frame pacing | p50/p95/p99 frame ms, dropped frames, refresh rate |
| Input latency | p50/p95 ms, device and route |
| Memory | Managed heap, native, GPU, audio; peak and steady |
| CPU/GPU | Average and p95 utilization, thermal state |
| Asset pipeline | Source/compressed bytes, peak decode bytes, decode ms |
| Reliability | Crash/ANR count, test duration, lifecycle cycles |
| Network/provider | Timeout, cancellation, retry and offline behavior |
| Package | APK/AAB/Web bundle sizes and checksums |

## 8. Merge and release gates

- Never merge with a failing required source, test or security check.
- External deployment quota failures are separate, but never call them successful deployments.
- Require review and branch protection; record exceptions if unavailable.
- Run targeted tests for changed subsystems plus full relevant suites.
- Verify mainline after merge, not only PR head.
- Publish accepted limitations and residual risks.
- Do not claim zero warnings unless CI logs were inspected and warnings are zero or tracked with waivers.


## 9. Binary language and VM quality gates

- [ ] Keep legacy 16-bit bytecode and 32-bit register assembly explicitly versioned.
- [ ] Reject malformed assembler arity, out-of-range registers/RAM, duplicate labels and invalid jump targets.
- [ ] Reject oversized MBIN2 input; never silently truncate executable code.
- [ ] Do not emit executable bytes after a compile error.
- [ ] Verify instruction stream before every untrusted execution.
- [ ] Bound gas, memory, call depth, log entries, spawn outputs and host calls.
- [ ] Fuzz lexer/parser/assembler/MBIN2 decoder/verifier/interpreter.
- [ ] Add golden binary fixtures and cross-backend deterministic trace tests.
- [ ] Keep shader IR, asset containers, save formats, WASM modules and gameplay bytecode distinct.
- [ ] No native code/JIT execution without a dedicated threat model and W^X/code-signing review.

The current bytecode and assembly implementation inventory, reserved-bit validation rules, legacy compiler hardening and proposed source-language design are documented in `MUNGIL_LANGUAGE_BYTECODE_SPEC.md`.


## 10. Live tracker update — 6 December 2026

- PR #112 is merged at `8155f18334bfbc58ca2c59c9f7d7e4c59d75aa9f`. Its exact-head Web Node 22/24, Android JVM/APK/API 36 instrumentation, CodeQL (Java/Kotlin, JavaScript/TypeScript, C++, Actions) and Dependency Review jobs passed.
- PR #115 was closed as superseded after PR #112 advanced main. The same MPAK7 encoder input-bound implementation and tests are carried by PR #116 on current main; its Web and Android workflows are running. Do not count it complete until those exact-head workflows pass.
- PR #117 refreshes README and the development roadmap; this section keeps the quality register aligned with the live repository state.
- Active GitHub issues: #106 quality governance; #110 backend exposure, abuse controls and cleartext policy; #113 canonical engine contracts and deterministic subsystem integration; #114 typed Mungil language, AST, semantic checker and deterministic IR.
- External Vercel daily-quota failures are tracked separately from source CI and do not prove deployment success.
- Main branch protection/ruleset remains a P0 verification item until required reviews and named status checks are demonstrably enforced.


## 11. Build-toolchain reliability — 6 December 2026

- [x] Pin Android CI and Kotlin CodeQL analysis to the same stable Gradle release (9.9.3).
- [x] Print the selected Gradle runtime version before Android build and CodeQL compilation.
- [ ] Verify exact-head Android JVM tests, debug/release APK builds and API 36 instrumentation on Gradle 9.9.3.
- [ ] Verify Kotlin CodeQL manual compilation with the same Gradle distribution.
- [ ] Compare cold/warm build duration, cache hit behavior, peak memory and warning output against the previous 9.3.1 baseline.
- [ ] Evaluate configuration cache only after plugin compatibility reports are clean.
- [ ] Add the official Gradle Wrapper scripts and JAR in a dedicated verified change; current repository uses setup-gradle because no wrapper files are tracked.
- [ ] Keep Gradle, AGP, Kotlin Gradle Plugin and JDK versions explicit and mutually compatible; avoid dynamic version selectors.



## 12. Live security and integration baseline — 6 December 2026

This section is the latest verified status snapshot and supersedes earlier tracker snapshots where they conflict.

### Merged and verified

- PR #124 merged to `main` as `b44f81d91b73d342a146c1b19c1f72822421f7c0`.
- PR #124 exact-head CI: 20/20 GitHub Actions checks passed across Web Node 22/24, Android, API 36 instrumentation, CodeQL (JS/TS, Java/Kotlin, C++, Actions) and Dependency Review.
- PR #124 implements MCP server-side tool schema validation, bounded arguments/outputs, strict nested input checks and deterministic group identifiers.
- PR #116 MPAK7 encoder pre-allocation bound and PR #118 Gradle 9.9.3 CI toolchain are merged.
- Vercel deployment statuses on PR #124 failed due to the external daily build quota. They are not source CI failures and do not establish deployment success.

### In progress

- PR #125, branch `fix/backend-api-body-budgets`: endpoint-specific JSON body limits before the global Express parser. Proposed caps: MCP 96 KiB, generation 16 KiB, guide 8 KiB, image generate/edit 8 KiB. The PR is open; exact-head Web, Android and security checks must pass before merge.
- Issue #110 remains a production security blocker pending deployment-boundary verification, authentication/authorization, rate limiting, concurrency/timeouts, provider spend limits and Android cleartext policy.
- Issue #121 remains open for modern MCP protocol and Streamable HTTP compatibility. PR #124 does not claim modern transport conformance.
- Issue #113 remains open for canonical contracts and deterministic cross-subsystem integration.
- Issue #114 remains open for typed Mungil source, AST, semantic checking and deterministic IR.

### Verified security findings and limitations

- `server.ts` exposes generation, guide, image and MCP handlers without visible application-level authentication or shared rate limiting. The actual hosting gateway/reverse-proxy controls are not established by source review; production exposure must not be inferred until deployment configuration is inspected.
- MCP Origin allow-listing is a browser-origin/CSRF-related boundary, not authentication. Requests without an Origin header are permitted and must be protected by server-to-server authentication and network policy.
- The Android network security configuration currently uses `base-config cleartextTrafficPermitted="true"`. This is app-wide platform permission, not a host allow-list. Provider-level URL checks do not narrow the platform manifest policy.
- Request-size limits reduce parsing/allocation exposure but do not prevent network floods, high request rates, expensive concurrent provider calls, slow clients or infrastructure exhaustion.
- Main branch metadata reports `protected=false`; required status-check enforcement is off. Repository administration access is required to enable and verify protection. This remains P0.
- No absolute zero-crash, zero-OOM, zero-leak, zero-lag or zero-vulnerability claim is made. Release confidence must be based on tested scope, measured device/browser evidence and recorded residual risk.

### Local verified baseline update — 6 December 2026 (post-audit pass)

The following items from the execution order above are now implemented and verified in this workspace (`npm run lint`, `npm test` 167/167 passing, `npm run build`, `npm run assets:optimize`, `scripts/run-security-scan.sh`, `scripts/run-static-analysis.sh`, C99 `-fsanitize=address,undefined`, and live HTTP probes on port `3000`):

1. **Backend security & API protection (`Issue #110`, `PR #125` scope)**: endpoint-specific JSON body limits (`server.ts`), bounded LRU `SlidingWindowRateLimiter`, optional constant-time Bearer token auth (`MUNGIL_API_TOKEN` via `SHA-256` + `timingSafeEqual`), bounded AI concurrency & timeouts (`BoundedConcurrencyGuard`, `withTimeout`), Android `android:allowBackup="false"`, and HTTPS-first `app/src/main/res/xml/network_security_config.xml` (`cleartextTrafficPermitted="false"` with loopback/emulator dev exception).
2. **MCP Streamable HTTP & CLI parity (`Issue #121`, `Issue #123`)**: `POST/DELETE/GET` `/api/mcp` with `2024-11-05..2026-07-28` negotiation, `Accept` & `MCP-Protocol-Version` checks, bounded LRU+TTL `McpSessionStore` (`Mcp-Session-Id`), and `tools/mcp-server.mjs` sharing `src/engine/mcpRouter.ts`.
3. **Canonical contracts & C99 interop (`Issue #113`)**: restored `portable-core/include/mungil/mungil.h` (verified cleanly with GCC C99 ASan/UBSan) and implemented `src/engine/canonicalContracts.ts` providing byte-exact 6,164-byte `MNG1` v2 save round-trip parity between C99 and TypeScript.
4. **Typed `.mg` compiler & IR (`Issue #114`)**: `src/engine/mungilLang.ts` implements bounded parsing, strict type/capability checking, CFG return validation, constant-folding + DCE Typed IR optimization, reference IR oracle, and native MBIN2 lowering verified via differential tests in `src/game/mungilLang.test.ts`.
5. **Runtime safety & optimization**: bounded ADPCM/MIDI sample caps (`src/engine/audio.ts`, `src/engine/optimizedAssetRuntime.ts`), phase-rotation oscillator recurrence in MIDI synthesis, 3-stride endian-checked GLB bulk copy, 1-byte/pixel `Uint8Array` sprite outline mask (`src/engine/pixelSpriteEngine.ts`), and strict `<= 128` entity bounds (`src/engine/projectImporters.ts`).

**Remaining external blockers / unverified outside container:**
- **BLOCKED:** GitHub `main` branch protection ruleset (requires repository admin UI/API access; no `.git` remote here) and physical Itel A70 / low-end device thermal and frame-pacing soak benchmarks.
- **NEEDS VERIFICATION:** Android Gradle JVM/APK/emulator instrumentation (`CrossPlatformConformanceTest.kt`) and Emscripten WASM binary build (`gradle`, `java`, `cmake`, `emcc` not installed here).

### Living implementation checklist — latest verification pass

| Workstream | Status | Verified evidence / scope |
|---|---|---|
| Style-adaptive Web Audio procedural music (`src/engine/audio.ts`) | **DONE** | All 12 `ArtStyleId` themes tested (`STYLE_MUSIC_THEMES`) and wired into `GameViewport`, `Bowo3DViewport`, and `SandboxViewport`. |
| P9.7 unified asset contract & live bridge (`canonicalContracts.ts`, `liveAssetBridge.ts`) | **DONE** | Covers all 7 classes (`image`, `sprite`, `glb`, `humanoid`, `hud`, `audio`, `vfx`) across 13 slots with byte/triangle/particle budgets + unit tests. |
| P9.8 Generator QA harness (`src/engine/generatorQa.ts`) | **DONE** | 10-case multilingual golden prompt corpus, `variationSalt=0` deterministic replay, 30 Hz sim, `.mg`/MBIN2 differential check passing (`10/10`). |
| Cross-platform conformance (TS <-> C99 <-> WASM ABI) | **DONE** | `conformance_v1.json` verified in TS (`npm test`: `175/175`) and GCC C99 `-fsanitize=address,undefined`; `MungilWasmRuntime` ABI mock verified. |
| `ResolutionScaler` & low-end hardware DPR budgets (`ResolutionScaler.tsx`, `powerScaler.ts`) | **DONE** | Live `devicePixelRatio`/`ResizeObserver` `ResolutionScaler` mounted in `GameViewport.tsx` with Itel A70 DPR/backing caps, unit tests, and Chromium desktop/mobile visual verification. |
| Creative Concept Diversification (`conceptDiversifier.ts`, `GeneratorStudioPanel.tsx`, `server.ts`) | **DONE** | Same-prompt unique silhouette/biome/mechanic remixing with prompt boundary locks, isolated subject classification in `pixelSpriteEngine.ts`, and `variationSalt=0` pinned replay (`175/175` passing). |
| Web Studio & Browser Runtime (`mcpHttpSecurity.ts`, viewports) | **DONE** | Replaced `node:crypto` browser leak with Web Crypto CSPRNG; `npm run lint`, `npm run build`, and Playwright Chromium checks (`1440x900` & `390x844`, `0` console errors, `0px` horizontal overflow) pass. |
| Backend JSON root & security boundary (`serverSafety.ts`, `server.ts`) | **DONE** | `isPlainJsonObject` enforced on AI/image/MCP POST routes; `scripts/run-security-scan.sh` & `scripts/run-static-analysis.sh` report `0` errors / `0` warnings. |
| Kotlin Android conformance & Emscripten WASM binary | **NEEDS VERIFICATION** | `CrossPlatformConformanceTest.kt` authored and aligned to `conformance_v1.json`; `gradle`, `java`, `emcc` missing in sandbox. |
| GitHub `main` branch protection & physical Itel A70 soak test | **BLOCKED** | No `.git`/GitHub admin API or physical Android device attached in container. |

### Reference baseline

- OWASP ASVS 5.0.0: https://asvs.owasp.org/
- NIST SSDF SP 800-218: https://csrc.nist.gov/pubs/sp/800/218/final
- OWASP API4:2023 — Unrestricted Resource Consumption: https://owasp.org/API-Security/editions/2023/en/0xa4-unrestricted-resource-consumption/
- Express JSON body parser limits: https://expressjs.com/en/resources/middleware/body-parser/
- Android Network Security Configuration: https://developer.android.com/privacy-and-security/security-config
- GitHub Actions secure use: https://docs.github.com/en/actions/reference/security/secure-use
- SLSA v1.2: https://slsa.dev/spec/v1.2/


## 13. Current mainline audit — 6 December 2026

- Main HEAD: `95a44251b8776a93cd785d41fcedaf2a798b90a9`.
- **IN PROGRESS / P0:** Android compile regression due to unresolved `BytecodeVm` and `ArtStyles` in `GenerationContextResolver.kt` and `Generators.kt`. PR #132 restores explicit imports from `ai.mungil.engine.legacy`; exact-head CI is required.
- **PARTIAL / P0:** PR #130 production API authentication fails closed if a strong server-only `MUNGIL_API_TOKEN` is absent. Gateway identity, distributed limits, WAF/DDoS, spend quotas and production verification remain open.
- **PARTIAL / P0:** PR #126 bounds concurrent work per process before parsing; it is not distributed rate limiting or volumetric DDoS mitigation. PR #127 adds a Vercel adapter but does not prove deployment configuration.
- **PARTIAL / P1:** PR #131 introduces canonical generation request/response descriptors and a static system-policy compiler foundation; provider execution, actual artifact hash verification, cancellation and cross-platform conformance are not complete.
- **PARTIAL / P1:** KayKit 1.1 importer handles 14 animation-set GLBs and two skinned mannequin GLBs, validates CC0/ZIP/GLB metadata, and emits SHA-256/clip inventory. Runtime retargeting, playback, binary materialization in the repo and device/browser performance checks remain open.
- **NEEDS VERIFICATION:** latest main Android JVM, APK, GLES3 instrumentation and Java/Kotlin CodeQL jobs failed; PR #132 exact-head reruns are the gate.
- **BLOCKED:** Vercel preview deployment is subject to the external daily deployment quota. This is not a source-CI failure.
- **UNCHANGED BY USER INSTRUCTION:** main branch protection remains disabled; no repository protection setting was modified.

The live issue tracker remains authoritative: #106 quality governance, #110 backend exposure/security, #113 canonical contracts, #114 typed language/IR, #121 MCP transport compatibility and #123 MCP tool schema enforcement.


### PR #132 Android test evidence update

- The first completed JVM test run reached 281 tests and found three behavioral failures in `GenerationContextTest`.
- Root causes: broad Indonesian `kuncir` matching shadowed the specific `kuncir dua` twin-tail phrase; two prompt assertions compared display strings instead of the actual canonical prompt fragments.
- The app-package resolver now checks specific twin-tail phrases before the broad ponytail cue, matching the canonical engine resolver. Prompt tests now assert the style/camera prompt fragments directly.
- The palette adapter preserves the app-package return type and converts to the canonical palette enum only at the palette-provider boundary.
- Latest PR #132 head rerun is pending; the fixes are not marked verified until the complete JVM suite, API 36 GLES3 instrumentation and CodeQL checks pass.


## Current repository audit addendum — 6 December 2026

Verified main HEAD: 790362916304f409c8f5805d8c4cd4e29b73fcfc. The earlier 95a4425... mainline audit and pending Android import regression below are historical; PR #132 has since merged the Kotlin import correction and KayKit GLB importer.

### Live pull requests and exact-head CI

Open PRs at this audit: #126, #127, #128, #129, #130, #131 and #133. GitHub reports completed successful Web and Android workflow runs for each exact PR head queried. PR #130's workflow additionally includes successful Dependency Review and CodeQL jobs for JavaScript/TypeScript, Actions, C++, and Java/Kotlin. These results establish CI completion only; they do not prove runtime behavior, deployment controls, absence of security alerts, or physical-device performance.

| PR | Current scope | Integration status |
|---|---|---|
| #126 | Process-local request concurrency gates and parser ordering | PARTIAL — stale base; distributed protection absent |
| #127 | Vercel adapter and configurable backend | PARTIAL — stale base; deployment smoke and state persistence unverified |
| #128 | Audio bytecode parser bounds | PARTIAL — hardware audio behavior unverified |
| #129 | Unicode prompt boundary fix | NEEDS VERIFICATION against current main |
| #130 | Production fail-closed API token | PARTIAL — verify reported high-severity CodeQL findings and trusted gateway setup |
| #131 | Canonical generation request/response descriptors | PARTIAL — stale base; no claim of provider execution or byte/hash verification |
| #133 | Asset Workshop ZIP import/export and media/GLB preview | CI PASS — manual browser/WebView and physical low-memory acceptance outstanding |

### Open issues

- #106 quality governance and feature maturity.
- #110 backend exposure, authentication, abuse controls and cleartext policy.
- #113 canonical engine contracts and deterministic integration.
- #114 typed Mungil source, AST, semantic checking and deterministic IR.
- #121 MCP modern protocol compatibility.
- #123 MCP schema, numeric bounds and deterministic dispatch.
- #134 read-only cross-engine project and ISO/optical-media analysis adapters.

### Living checklist

| Workstream | Status | Evidence / remaining gate |
|---|---|---|
| Mainline Android import regression | DONE | PR #132 merged in current main HEAD |
| Asset Workshop implementation | DONE (source) | PR #133 code and tests exist; manual browser/WebView acceptance remains |
| Asset Workshop manual lifecycle and low-memory testing | NEEDS VERIFICATION | ZIP round-trip, GLB context loss, GPU disposal, repeated preview and physical Android profiling |
| Production token fail-closed source change | PARTIAL | PR #130 CI green; gateway injection and production smoke remain |
| Distributed backend abuse protection | PARTIAL | Process-local limits are not edge/global quotas; issue #110 remains open |
| Vercel production deployment | NEEDS VERIFICATION | Source CI does not prove deployed endpoints or durable shared state |
| Canonical generation boundary | PARTIAL | PR #131 descriptor/compiler foundation only |
| Typed language, IR, MBIN2 and VM foundations | DONE (existing scope) | Already documented in mainline; continue by extending existing owners, not duplicating |
| Cross-engine project/ISO analyzer | IN PROGRESS (tracked) | Issue #134 created; implementation not yet present |
| Branch protection | UNCHANGED BY INSTRUCTION | Do not modify main protection settings |

### Dependency-safe next actions

1. Reconcile stale PRs #126, #127 and #131 against current main; resolve conflicts and rerun exact-head CI.
2. Verify CodeQL alert details for #130 and deployment token injection before production readiness claims.
3. Complete PR #133 manual acceptance and merge only after all release gates are satisfied.
4. Integrate independent #128/#129 changes after current-main compatibility checks.
5. Continue issue #113/#114 using existing canonical contracts, .mg compiler, Typed IR, MBIN2 assembler and VM; add differential and cross-platform tests.
6. Implement issue #134 as read-only bounded adapters on top of Asset Workshop; preserve provenance and user-authored scene/gameplay intent.

No source-code changes or test execution are claimed by this documentation addendum. The main branch protection setting is intentionally untouched.
