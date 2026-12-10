# MungilEngine — Roadmap, Live Status and Acceptance

**Canonical repository:** `bowoheru37-crypto/MungilEngine`  
**Canonical branch:** `main`  
**Verified main at audit:** `2eea949b55f16b85df0638d71267792f0ba7941c`  
**Audit date:** 10 December 2026 (Asia/Jakarta)  
**Release disposition:** **HOLD** — source CI success does not prove production identity, live shared quotas, API 21 compatibility, provider credentials or low-end physical-device acceptance.

This is the single canonical product roadmap and operational status document. Code, tests, exact-head CI, deployment evidence and GitHub issue/PR state outrank this document. Update this file after each verified merge or material blocker change. Do not create dated status snapshots.

## 1. Product and platform direction

MungilEngine is a compact, deterministic, mobile-first 2D/2.5D/3D game creation and runtime platform. The engineering objective is to deliver useful authoring, simulation and runtime capabilities on Android 5.0/API 21-class devices without forcing high-end rendering, memory, network or compute requirements.

The same domain contracts should serve browser/PWA, Android, portable C99/WASM and future desktop targets through narrow platform adapters. Prefer bounded memory, deterministic behavior, small binary formats, lazy loading, explicit ownership, graceful capability fallback and measurable performance over feature-count claims.

### Non-negotiable compatibility rules

- Keep existing legacy 16-bit bytecode, MBIN2 v2, MGC1, MPAK7, MNG1 and WASM formats distinct and versioned. Never silently reinterpret one format as another.
- Preserve current canonical subsystem owners and public contracts. Add migrations and compatibility tests before removing a legacy implementation.
- Android API 21 is the product target; main now declares `minSdk 21`. Exact API 21 emulator smoke passed for debug and minified release APKs; physical low-end device profiling remains a separate acceptance gate.
- Use GLES3/WebGL2 and feature-tiered fallbacks. Hardware ray tracing, mesh shaders, virtual texturing, high-density hair, volumetric effects and console-grade workloads are optional high-tier capabilities, never baseline requirements.
- Do not add large dependencies or duplicate runtime systems without a measured benefit and a documented owner.

## 2. Execution order and dependency graph

| Priority | Workstream | Depends on | Exit evidence |
|---|---|---|---|
| P0 | Backend security and production readiness | Auth contract, trusted proxy boundary, shared quota store, secret configuration | Anonymous/authenticated, CSRF, cross-tenant, abuse, outage and live multi-instance tests |
| P0 | Dependency and supply-chain remediation | Exact lockfile, vendor-compatible SDK or tested adapter replacement | Clean resolved dependency tree, integration matrix, Node/Android CI |
| P1 | Canonical subsystem contracts | Stable schema/version owners and executable fixtures | Cross-target golden/property tests and migration compatibility |
| P1 | Compiler and language | Lexer/parser, typed AST/IR, semantic verifier, lowering contracts | Differential evaluator/VM/C99/WASM fixtures and bounded malformed-input tests |
| P1 | Runtime and mobile performance | Lifecycle/resource ownership, scheduler, memory budgets, profiling | Android API matrix, browser smoke, soak, memory/thermal/frame evidence |
| P1 | Rendering, physics and world simulation | Transform/time-step contracts, capability model, asset pipeline | Deterministic replay, bounded scene/physics tests, renderer parity |
| P2 | AI, audio and authoring workflows | Secure provider adapters, resource ownership, canonical events | Cancellation, quota, lifecycle, audio continuity and UX regression tests |
| P2 | High-fidelity world and cinematic features | All lower-layer budgets and target capability gates | Scalable quality tiers and measured target-device acceptance |

Never parallelize dependent changes that edit the same canonical contract, manifest, environment template or lockfile. Reconcile the superset branch once, then run exact-head CI.

## 3. Game-engine target architecture

The submitted specification numbers layers 0–10, which is **11 numbered layers**, and enumerates **51 named system entries**, not 12 layers/54 systems. The stated 300+ modules are a future decomposition target, not an audited implementation count. The list below preserves the requested scope while making capability and device constraints explicit.

### Layer 0 — Foundation and world scale

- World scale: double-precision world coordinates, origin rebasing and 1 km logical cells; use local float coordinates for rendering/physics where precision permits.
- Job system: dependency task graph, bounded worker pool, fibers only where justified; worker count follows available cores and device policy, not a fixed 128-thread pool.
- Memory budgeting: per-subsystem allocators/budgets, streaming and eviction. Budgets derive from Android memory class and runtime headroom; a fixed 16 GB budget is not a mobile baseline.
- Deterministic simulation: fixed timestep, explicit seeded random streams, stable iteration order, replay snapshots and cross-target conformance. Fixed-point is used where required by the deterministic contract, not imposed on every rendering calculation.
- Crash and telemetry: bounded local diagnostics, crash context and performance captures with privacy-preserving opt-in export; no silent collection or upload.

### Layer 1 — Asset ingestion and content pipeline

- Scan/import pipeline for photogrammetry, LiDAR and licensed external asset sources; validate provenance and license metadata.
- PBR material channels: base color, normal, roughness, metallic, AO, height, SSS and optional clearcoat/detail layers.
- Virtual-texture/large-world streaming with bounded tiles, mip residency and fallback textures; 256K/50 GB source content is streamed, not resident in mobile memory.
- Geometry LOD, mesh clustering and micro-detail are capability-tiered. Nanite/Lumen are reference capability targets, not dependencies or claims of equivalent implementation.
- Asset validation: texture/texel budgets, UV checks, polygon/triangle budgets, format validation, decompression bounds and deterministic import reports.

### Layer 2 — World simulation

- Predictive chunk streaming, asynchronous IO, bounded prefetch and cancellation; the proposed 500 m chunk is a tunable default, not a universal unit.
- Time, sun/moon/sky, weather, cloud, wind and temperature systems with deterministic time sources and reduced-cost mobile presets.
- Ecosystem simulation: bounded food-chain, breeding, migration and lifecycle updates using distance/importance tiers rather than simulating every entity at full frequency.
- Physics: rigid bodies, cloth, fluids, destruction and erosion as separately budgeted modules with deterministic fixed-step contracts where required.
- Traffic/crowds: hierarchical simulation, relevance culling and aggregate off-screen updates; 10,000 NPCs is a scale target requiring benchmark evidence.
- Procedural detail: deterministic decals, vegetation, rocks, debris, puddles and damage instances with density and draw-call budgets.

### Layer 3 — Rendering

- Global illumination: probe volumes, baked/ambient lighting and optional screen-space or ray-traced paths according to device capabilities.
- Shadows: cascaded/dynamic/contact/area-light paths with resolution and update budgets.
- Reflections: probes, planar and screen-space methods; ray tracing is optional.
- Atmosphere: sky, fog, volumetric fog and god rays with low-cost analytic fallbacks.
- Water: spectrum/FFT ocean, waves, foam, caustics and underwater effects behind quality tiers.
- Hair/fur: cards or instanced strands as baseline options; dense groom simulation is high-tier.
- Skin/eye: SSS, micro-normal, eye wetness and physically based shading with simpler fallback materials.
- Post-processing: DOF, motion blur, grain and lens flare are optional, individually switchable and accessibility-aware.

### Layer 4 — Character and animation

- Facial animation: FACS-compatible blendshape channels, eye tracking and lip sync with bounded animation data.
- Motion matching: searchable animation database with runtime budgets; 50,000 clips is a content target, not a required in-memory index.
- IK: foot/hand/look-at/aim solvers with iteration and joint limits.
- Deformation: skinning, muscle/fat secondary motion and cloth/jiggle with quality scaling.
- Damage presentation: material/decal/rig response; gore and skeletal damage are optional content systems, not core physics requirements.

### Layer 5 — AI and gameplay

- Perception: bounded sight/hearing/smell queries, decaying memory and deterministic event ordering.
- Tactical behavior: cover, flank, squad coordination and throwable-object decisions using bounded planners and explicit action budgets.
- NPC schedules: work, rest, food and social routines with off-screen coarse simulation.
- Dialogue: branching, tone, interruption, context and explicit save-compatible memory records.
- Combat simulation: projectile, penetration and ragdoll systems with deterministic authority boundaries and safe content settings.

### Layer 6 — Audio

- Spatial audio: stereo/HRTF and platform spatial backends; Wwise/Dolby integrations are optional licensed adapters, not required runtime dependencies.
- Occlusion/reverb: material-aware sends and bounded ray/query counts; approximate reverbs for constrained devices.
- Dynamic music: stem/layer transitions with deterministic cue events and crossfade budgets.
- Foley: material-aware footstep/cloth/environment cues with pooled voices, voice limits and graceful priority stealing.

### Layer 7 — Interaction and gameplay depth

- Interaction: grab, push, climb and contextual actions through one versioned interaction contract.
- Survival: hunger, thirst, sleep, temperature and stamina as modular simulation components.
- Vehicles: tire/suspension/damage/fuel models with simplified tiers.
- Crime/law: witness, evidence, wanted state and legal progression as game-domain modules with save/replay support.

### Layer 8 — Network and persistence

- Server-authoritative simulation, snapshots, interpolation and bounded rewind; 120 Hz is a server/network target to validate, not a universal client tick rate.
- World persistence for damage, dropped items and state changes with versioned, bounded save data.
- Anti-cheat: server-side validation, integrity signals and platform-supported attestation. Do not add kernel drivers or hardware bans as an Android baseline; neither is an acceptable substitute for authoritative validation and appealable enforcement.

### Layer 9 — Editor and developer tools

- World editor: terrain painting, scatter and spline workflows with undo/redo, streaming and deterministic serialization.
- Cinematic tools: sequencer, camera rails, focus and timeline events with preview quality tiers.
- Profiler: CPU/GPU/frame graph, draw calls, memory, asset residency, physics/AI/audio timings and exportable bounded captures. Report only measured counters.

### Layer 10 — Accessibility and polish

- Photo mode: camera/FOV/filter/pose controls and export constrained by device memory and resolution.
- Accessibility: color-vision options, subtitles, remapping, scalable UI, reduced motion and audio alternatives.
- Quality presets: Low/Balanced/High/Ultra profiles derived from capabilities and thermal state. A 30 FPS low preset or 4K/60/RT ultra preset is a target, not a guarantee.

## 3.1 Existing implementation inventory — source inspection

This inventory prevents the target architecture above from being mistaken for a blank-slate rewrite or a completed AAA feature set.

| Area | Canonical implementation found | Verified boundary |
|---|---|---|
| World scale | `src/engine/worldScale.ts` | 1,000 m cells, normalized cell/offset coordinates, origin rebasing and finite/range validation. It is not a complete world streamer. |
| Runtime scheduling | `src/engine/kernel.ts` | Deterministic fixed-step lifecycle scheduler with a maximum of 64 registered systems, pause/resume and fault cleanup. It is not a 128-worker parallel job/fiber system. |
| Mobile runtime budget | `app/src/main/java/ai/mungil/engine/PortableRuntime.kt` | Device-tier negotiation, GLES/software backend selection, bounded entities/particles and device-derived memory budgets capped at 256 MiB. This is materially smaller and safer than a fixed 16 GB mobile budget. |
| Physics/collision | `src/engine/modules/physics.ts`, `src/engine/runtime/collision.ts` | Fixed-step clock, uniform grid, sweep-and-prune, 2D AABB/capsule/TOI primitives and transform helpers. Do not claim full rigid-body 3D, fluid, cloth or destruction parity. |
| Rendering | `app/src/main/java/ai/mungil/engine/Gles3RenderBackend.kt`, `PbrLightingReference.kt` | GLES 3 flat and direct/hemisphere PBR lighting paths, bounded mesh/material pools and fog. This is not Lumen, Nanite or hardware ray tracing. |
| Audio | `app/src/main/java/ai/mungil/engine/SpatialAudioMixer.kt`, `SoundEngine.kt` | Allocation-light spatial gain/pan/Doppler calculations and caller-buffer PCM mixing. HRTF, Atmos and full material ray-traced reverb are not established by this code. |
| Game planning | `app/src/main/java/ai/mungil/engine/Local3DGamePlanner.kt` | Validates typed 3D briefs, platform/profile, FPS, memory, entity, draw-call, triangle and asset-pack limits. It is a planner/validator, not a complete world editor or autonomous game runtime. |

No canonical worker-thread/fiber job graph, predictive 500 m world-streaming pipeline, full ecosystem/traffic simulation, complete 3D rigid-body/cloth/fluid stack, or server-authoritative 120 Hz netcode was verified in this source inspection. These remain planned work until a concrete owner, implementation and tests are identified. Search absence is not proof that no partial helper exists; do not add a duplicate subsystem without a full call-site and symbol audit.

## 4. Current GitHub inventory and verified status

### Mainline baseline

- Main SHA: `2eea949b55f16b85df0638d71267792f0ba7941c`.
- Main `d7c7e45` after PR #307 had successful API 21 compatibility, Android, instrumentation, Web Node 22/24/26, CodeQL and Dependency Review checks. PR #314 exact head `0c2e474` passed all 18 GitHub checks before squash merge. All post-merge main checks for `53337b5` completed successfully: Web Node 22/24/26, Android API 21, Android instrumentation, CodeQL Java/Kotlin, JavaScript/TypeScript, C++ and Actions, Dependency Review. Cloud Run image build/smoke passed; actual backup deployment was skipped because deployment configuration is absent.
- Vercel canonical project is `mungil-engine`. The previous production deployment for `d7c7e45` and exact PR #314 preview commit `0c2e474` reached READY; the new production deployment for `53337b5` reached READY. Direct health endpoints still returned the Vercel Security Checkpoint 429 page. Project env keys `MUNGIL_API_TOKEN`, `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN` exist but all three values are empty in the inspected project scope; values were checked for presence only and never emitted.
- Direct production and preview requests to `/api/health` and `/api/health/ready` returned the Vercel Security Checkpoint 429 page, not an application response. Runtime error aggregation showed no errors in the last 24h and no error/fatal logs in the last 30m. These results do not prove app-level health.
- The exact PR #314 Vercel build completed: Bun 1.4.4 installed 658 packages; Vite transformed 1,869 modules. An isolated Vercel Sandbox on the same head (Node 24.23.0/Bun 1.4.5, no project secrets) passed the full test suite 584/588 (0 failures, 4 skips), lint, build and Cloud Run validator; focused server HTTP integration passed 28/28 including the hosted `NODE_ENV`-unset regression. Initial `index` was 1,151.79 kB (343.79 kB gzip), WAT compiler worker 808.50 kB, GLB runtime 406.53 kB, and another chunk 418.02 kB (104.52 kB gzip). Vite warned about chunks over 500 kB and externalized `process` (`@lmstudio/sdk`) / `fs` (`wabt`); optimize only after import-graph and device profiling.
- Cloud Run image build/smoke passes in CI; actual Cloud Run deployment remains unconfigured.
- Main now declares Android `minSdk 21`; exact PR #307 API 21 debug/minified-release emulator smoke and full PR checks passed. Physical low-end device acceptance remains.

### Open pull requests

| PR | Scope | Current disposition |
|---|---|---|
| #314 | Production readiness requires strong server token and shared Upstash quota store | Merged to main as `53337b5`. Exact head `0c2e474` passed all 18 GitHub checks; Vercel preview READY; isolated sandbox passed 584/588 tests (0 fail, 4 skip), lint/build/Cloud Run validator and focused HTTP 28/28. Live Vercel/Redis readiness remains BLOCKED by empty credentials and Security Checkpoint 429. |
| #315 | Bounded overflow-safe i32 modular arithmetic in the Mungil number-theory module | Merged to main as `dfc5ca8`. Exact head passed all 18 GitHub checks; Vercel preview READY; sandbox full suite 583/587 (0 fail, 4 skip), lint/build pass. C99/WAT code generation is covered; native C99 execution and property/fuzz coverage remain. |
| #319 | Cloud Run runtime parity with the declared Node 24 engine | Merged to main as `2eea949`. Exact-head GitHub CI passed all 18 checks, including Cloud Run image build/smoke; isolated Node 24.23.0 production-dependency validation passed with `tsx` removed and the Cloud Run validator passed 45/45 requests. Actual backup deployment remains unconfigured. |
| #317 | Repository and documentation consolidation | Open; branch is based on current main `2eea949` and preserves the latest security/runtime commits. Exact-head sandbox: 584/588 tests passed, 4 skipped, 0 failed; lint/build/Cloud Run validator passed; 48 Markdown links checked, 0 broken. GitHub Android matrix still running. |
| #307 | Android API 21 emulator smoke and R8 compatibility | Merged to main as `d7c7e45`; API 21 debug/minified-release emulator job and PR checks passed. Physical low-end device profiling remains. |
| #287 | Brave Search and Pollinations adapters | Superset candidate for #285. Reconcile latest main and re-run exact-head CI before merge. |
| #285 | Brave Search adapter | Do not merge separately while #287 retains its complete implementation. Close as superseded only after #287 is accepted or its work is otherwise preserved. |
| #284 | Task-specific provider pool catalog | Reconcile `.env.example` once; reserved blank keys do not mean providers are implemented or active. |
| #283 | Provider setup and Vercel documentation | Merge useful documentation into the canonical provider guide; avoid duplicate environment entries and setup docs. |

### Active issues

- **#110 — backend identity, tenant authorization, shared quotas and production abuse controls:** PARTIAL/BLOCKED. PR #314 fail-closed readiness hardening is merged; identity, per-user/tenant/project authorization, real multi-instance Redis tests, edge controls and production smoke remain open.
- **#183 — LM Studio SDK/Zod advisory:** BLOCKED. The dependency path resolves Zod 3.25.76; a forced Zod 4 override broke SDK runtime compatibility. Do not suppress the advisory or force an incompatible override. Adopt a vendor-compatible patched SDK or replace the SDK only after preserving and testing its full capability matrix.
- **#113 — canonical subsystem contracts:** PARTIAL. Continue executable schemas, event ownership and cross-target fixtures.
- **#114 — typed language/compiler/IR:** PARTIAL. Preserve legacy formats; expand types and backends only with differential tests.
- **#121 — MCP protocol compatibility:** PARTIAL. Full Streamable HTTP GET/SSE, resumability, task cancellation and related protocol behavior remain separate acceptance work.
- **#134 — safe project/asset import:** OPEN. Preserve read-only analysis, bounded archive parsing and explicit import mapping.
- **#265 — MungilLang domain standard library and API 21 target:** OPEN. Expand math/geometry/domain APIs through versioned ABI and target conformance, not duplicate host-only APIs.

## 5. DONE / PARTIAL / IN PROGRESS / BLOCKED / NEEDS VERIFICATION

### DONE — verified at the recorded baseline

- PR #314 security readiness hardening merged to main as `53337b5`; exact-head GitHub CI passed all 18 checks, sandbox full suite/lint/build/Cloud Run validation passed, and hosted-runtime `NODE_ENV`-unset regression passed.
- PR #315 bounded overflow-safe i32 modular arithmetic merged to main as `dfc5ca8`; exact-head GitHub CI passed all 18 checks, sandbox full suite/lint/build passed, and Vercel preview reached READY.

- Canonical GitHub source and main branch identified.
- Mainline Web/TypeScript, Android and Cloud Run container CI observed successful on the recorded SHA.
- Existing bounded lexer/parser, scalar Typed IR, verifier/optimizer/evaluator, MBIN2 v2 VM and WAT/WASM foundations are documented in the technical contracts.
- Existing safe archive, asset registry/workshop, bounded runtime and AI provider foundations remain the implementation baseline.
- Branch-pruning workflow and dry-run helper exist; no branch was deleted during this audit.

### PARTIAL

- Backend request bounds, trusted-proxy handling, rate limits and fail-closed hosted readiness are on main; real production identity, tenant authorization, non-empty shared quota credentials and multi-instance verification do not.
- Canonical contracts and compiler/runtime support exist for tested subsets; complete cross-target semantic parity and vector/matrix/domain coverage remain incomplete.
- Renderer, physics, audio, asset streaming and gameplay systems exist in bounded slices; full quality tiers and device evidence are incomplete.
- Android API 21 emulator acceptance is complete; physical low-end device profiling, ARMv7/ARM64 coverage and thermal/battery/soak acceptance remain incomplete.

### IN PROGRESS


- Provider adapter reconciliation in PR #287 and documentation/configuration overlap in #283/#284.
- Compiler, math ABI, geometry and canonical-contract fixture expansion.
- PR #319 Cloud Run Node 24 runtime parity merged; exact-head container build/smoke passed and the production runtime entrypoint was validated without `tsx`.

### BLOCKED

- Production readiness until valid `MUNGIL_API_TOKEN` and shared Upstash credentials are configured on the canonical deployment and verified across instances.
- Complete user identity, tenant/project authorization and CSRF/session contract; fail-closed readiness is not a substitute for request authorization.
- User identity and tenant/project ownership until an issuer/audience/session/CSRF contract and cross-tenant tests exist.
- Zod advisory #183 until the actual affected runtime dependency is removed with compatibility evidence.
- Physical low-end Android device acceptance, thermal/battery soak and representative ARMv7/ARM64 runtime profiling.
- Cloud Run production failover until project, secrets, IAM/WIF and deployment configuration are supplied and tested.

### NEEDS VERIFICATION

- Post-merge main checks for `2eea949` and its production deployment were still running at the last poll.
- Production deployment is READY for `53337b5`; the `dfc5ca8` deployment had not yet been rechecked, and the latest `2eea949` production deployment and main checks were still running at the last poll. `/api/health` and `/api/health/ready` requests on the previous deployment are blocked by the Vercel Security Checkpoint 429. Re-run application-level smoke after credentials are populated and the WAF path is accessible.

- Authenticated production smoke through the canonical Vercel project; production and preview health fetches return Security Checkpoint 429 before reaching the app. Vercel token/Redis values are empty. Sandbox/local tests do not replace live production verification.
- Real Upstash atomicity, expiry, outage behavior and multi-instance limits.
- Provider calls using owner-supplied credentials; blank environment slots are not integrations.
- Physical low-end Android performance: cold/warm start, frame pacing, PSS/heap, CPU, thermal, battery, storage, audio and long-session soak; emulator acceptance does not replace this evidence.
- Renderer parity and performance on representative GLES3/WebGL2 hardware.
- Complete compiler/evaluator/MBIN2/WASM/C99/Kotlin differential fixtures.

## 6. Repository and branch hygiene

The observed branch inventory contains **307 refs** across four pages. The repository already has `.github/workflows/prune-merged-branches.yml` and `scripts/prune-merged-branches.sh`. The workflow is dry-run by default and can delete only branches proven merged by ancestry or exact merged-PR head, while protecting open PR head/base refs. Backup refs are excluded unless explicitly selected.

Do not delete branches based on age, naming, similarity or a stale inventory. Re-fetch main, all branch heads and open PR references immediately before deletion. The connected GitHub actions available during this audit expose no remote ref-delete or workflow-dispatch operation; therefore branch deletion was not executed here. Run the existing workflow manually after reviewing its dry-run candidate list. Do not change main branch protection.

Documentation is consolidated by category:
- This file: product direction, dependency order, live status and acceptance.
- `ARCHITECTURE.md`: subsystem ownership and platform boundaries.
- `ENGINE_TECHNICAL_CONTRACTS.md`: language, binary formats, VM, math, renderer and runtime contracts.
- `FEATURES_AND_ASSETS.md`: game creation, AI, gameplay, animation and asset pipeline.
- `DEVELOPMENT_AND_QUALITY.md`: build, CI, security, tests and performance methodology.
- `RESEARCH_AND_PROVENANCE.md`: external references and engineering decisions.
- `REPOSITORY_MAINTENANCE.md`: safe cleanup policy and branch retirement procedure.

## 7. Acceptance and reporting rules

A work item is DONE only when the implementation exists on the relevant canonical branch, tests cover valid/boundary/malformed/cancellation/lifecycle cases, exact-head CI passes, and any deployment/device claim has direct evidence. A merged PR is not proof of production activation. A deployment marked READY is not proof of authenticated runtime health. A roadmap target is not an implemented feature.

For every continuation, report:
1. Exact main SHA and changed files.
2. PR/issue state and dependency disposition.
3. DONE, PARTIAL, IN PROGRESS, BLOCKED and NEEDS VERIFICATION.
4. Exact test commands/results and workflow URLs.
5. Deployment/device evidence separately from source CI.
6. Residual risks and next dependency-ordered tasks.

No absolute zero-defect, zero-crash, zero-OOM, zero-desync or universal 60 FPS claim is permitted without bounded, reproducible evidence.
