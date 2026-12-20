# Mungil World Engine — Canonical Implementation Roadmap

**Audit date:** 20 December 2026 (Asia/Jakarta)  
**Canonical repository:** `bowoheru37-crypto/MungilEngine`  
**Canonical production branch:** `main`  
**Mobile floor:** Android 5.0 / API 21  
**Release disposition:** HOLD

This document converts the requested world-engine specification into an implementation and acceptance contract. It distinguishes source presence, integration, test evidence and production deployment. A named class, UI control, roadmap entry or successful compile is not proof that a feature is complete.

## 1. Verified repository baseline

At this refresh, canonical `main` is `65cc214d03b8960c688debf9fdd0da14c26a1e0e` (PRs #515–#517 merged). Exact PR-head Web, Android and Cloud Run workflows passed for #515 and #516; PR #517 passed Web Node 22/24/26, CodeQL, Dependency Review, Android CI and Cloud Run image/smoke workflows. This is source/CI evidence only; no current Vercel production health, Cloud Run production deployment or physical-device certification is inferred from the merge.

The production domain is `https://mungil-engine.vercel.app`. The Vercel project is `mungil-engine`. Deployment READY is not equivalent to application health: production runtime access has previously been blocked by the Vercel Security Checkpoint, and the live request-log query in this audit returned no records. No claim of complete backend health is made.

PR #320 (`feat/mobile-world-foundation-2026-12-10`) contains a substantial candidate implementation: Kotlin/JVM and C99 world coordinates, origin rebasing, deterministic RNG snapshot/restore, memory reservation ledger, optional WASM ABI/facade and cross-target tests. At audit time it remained a draft, 76 commits ahead and one commit behind main. Its exact-head workflow evidence was green, but it was not part of main or the production deployment. Its memory ledger is a reservation mechanism, not an OS/GPU allocator. Review and synchronization are mandatory before integration.

PR #317 is an older documentation consolidation candidate. Its baseline predates the audited mainline and its status inventory is stale. Do not merge it unchanged or treat its status table as current. Reconcile useful documentation changes against this document and current main before closing or superseding it.

## 2. Status vocabulary

| Status | Meaning |
|---|---|
| Implemented | Source implementation exists and is identifiable. |
| Integrated | The canonical runtime calls it through an owned contract; no parallel shadow implementation. |
| Tested | Focused automated tests cover behavior and negative/boundary cases. |
| Platform-verified | Exact platform/API/device build and runtime evidence exists. |
| Production-verified | Deployed runtime behavior and operational controls were observed. |
| Partial | A subset or foundation exists; the full specification is not satisfied. |
| Planned | No sufficient implementation evidence yet. |

A feature is complete only when its required status gates are met. CI success is scoped to the workflow's actual commands and matrix.

## 3. Scope correction and system inventory

The supplied numbering contains Layer 0 through Layer 10: **11 layers**, not 12. Counting the named systems yields **51 systems**, not 54. The 300+ modules figure is a future decomposition target, not an existing inventory. Keep this canonical count until a reviewed system registry changes it.

## 3A. Mainline refresh — 20 December 2026

**Audited main:** `65cc214d03b8960c688debf9fdd0da14c26a1e0e`. PRs #515–#517 are merged. PR #516 passed exact-head Web, Android and Cloud Run workflows and a Chromium WAT-worker smoke test. PR #517 cleared four moderate build-tooling advisories via a scoped glob upgrade and introduced a Bun audit CI gate. Local Bun full/production audits are empty; main post-merge CI for #517 is queued/in progress. Current implementation and candidate changes must be distinguished:

- PR #512 is a Draft candidate for stricter MBIN2 v2 terminal-HALT validation, bounded verifier work, atomic assembler output and TypeScript/Kotlin parity. Its Web Node 22/24/26, CodeQL sub-scans, Dependency Review and Cloud Run image smoke pass. Both Android JVM and instrumentation jobs failed before Kotlin/app assertions because Gradle could not resolve the baseline `firebase-appcheck-recaptcha:18.0.0` artifact; API 21 compatibility was skipped. This is not yet cross-platform acceptance.
- PR #513 is a Draft candidate for Android WebView pre-allocation intake checks and aggregate multi-ZIP expanded-byte budgets. Exact head `02504e7c927a51ce5df86459de6ab81109ce7ccf` passes Web Node 22/24/26, CodeQL language sub-scans, Dependency Review and Cloud Run image smoke; Android jobs are skipped by path scope.
- PR #510 has a green Android/API 21/instrumentation matrix on its recorded head, but its Play Integrity provider requires Google Play services and its Firebase AI ThinkingLevel changes still need compatibility review. It is not yet an accepted GMS-less/low-end policy.
- PR #511 provides partial Ollama SSRF and redirect hardening. DNS resolution/private-address rebinding still requires deployment egress enforcement; it does not close P0 issue #110.
- PR #509 remains blocked by Android dependency/emulator workflow failures. PR #330 remains a large divergent Draft extraction workspace; do not merge it wholesale.

The tracked issues #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386 and #445 remain open at this checkpoint. The release remains **HOLD** under #110. Dependabot, Code Scanning and Secret Scanning alert dashboards were not readable through the available connector, so no “zero vulnerabilities” claim is made.

Implementation status remains capability-tiered. The correct requested system inventory is **11 layers (0–10) and 51 named systems**; “300+ modules” remains a future decomposition target. Do not promote high-end targets such as 128 permanent threads, 16 GB mobile memory, 256K virtual textures, fully simulated crowds, ray tracing or 120 Hz authoritative netcode to API 21 requirements.

## 4. Mobile capability and resource policy

Do not impose desktop requirements on the API 21 baseline. Capability is detected at runtime, not inferred from Android version alone. GLES3 is optional; GLES2/Canvas/2D fallback must remain available where supported by the app's actual renderer path.

| Tier | Intended profile | Required behavior |
|---|---|---|
| Tier 0 — Legacy / low entry | Android API 21+, limited RAM, older GPU | 2D/Canvas or GLES2 fallback where supported; compact assets; baked/simple lighting; bounded workers; low-frequency distant simulation; graceful feature degradation; 30 FPS target only where measured feasible. |
| Tier 1 — Standard mobile | GLES3-capable mainstream devices | Mobile PBR subset, bounded dynamic shadows, asset streaming, adaptive resolution, skinning and simulation LOD; measured 30–60 FPS profiles. |
| Tier 2 — High-end / desktop | Strong GPU and memory budget | Optional advanced GI, high-detail assets, complex water/hair, larger crowds and cinematic features; capability-gated and never required by Tier 0. |

Resource budgets are runtime profiles, not universal constants. Compute budgets from Android memory class, heap limits, GPU capabilities, thermal state, available storage and concurrent system demand. A 16 GB world budget, 8 GB texture allocation or 128 permanent threads is not an Android low-entry requirement.

Every subsystem must declare: minimum capability, preferred capability, CPU/GPU/memory budgets, worker cadence, streaming priority, degradation mode, cancellation behavior and telemetry counters. Exhaustion must be bounded and observable.

## 5. Layer-by-layer implementation matrix

The following is the current engineering assessment. “Partial” is deliberately not a percentage and must not be promoted to “complete” without evidence.

### Layer 0 — Foundation / world physics

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 0.1 World Scale Engine | TypeScript world-scale foundation exists on main; PR #320 adds Kotlin/C99/WASM parity candidate | Review PR #320; one canonical cell/offset contract; parity fixtures; safe-range proofs; large-world precision and rebasing integration with renderer, physics, AI and networking |
| 0.2 Job System | Bounded worker-pool/task foundations exist | Dependency-aware task graph, bounded worker count, cancellation, priorities, deadlines, work stealing where useful; no fixed 128-thread assumption |
| 0.3 Memory Budgeting | Resource limits, bounded caches and contracts exist; PR #320 adds a reservation ledger | Per-system accounting and leases; GPU/native/audio accounting; active-resource-safe eviction; device-derived budgets; pressure tests |
| 0.4 Deterministic Simulation | Fixed-step and seeded RNG foundations exist | Stable iteration/event order, fixed-point where required, serialized RNG/state, cross-platform replay and differential physics tests |
| 0.5 Crash & Telemetry | Android runtime diagnostics foundations exist | Native/GPU crash capture capability checks, privacy controls, consent, upload queue, redaction, sampling and production observability |

### Layer 1 — Asset pipeline

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 1.1 Scan Pipeline | GLB/glTF and media import foundations | Photogrammetry/LiDAR ingestion, coordinate/material normalization, provenance/licensing and mobile decimation |
| 1.2 Material System | PBR/material foundations | Versioned material graph and validated BaseColor/Normal/Roughness/Metal/AO/Height/SSS/Clearcoat subsets per tier |
| 1.3 Virtual Texturing | Asset registry and bounded streaming foundations | Tile format, page table, feedback, cache residency and mobile fallback; 256K MegaTexture is high-end optional |
| 1.4 Nanite/Lumen-style detail | LOD/mesh foundations | Meshlet/cluster LOD research, occlusion, impostors and mobile budgets; do not claim Nanite/Lumen parity |
| 1.5 Asset Validation | Import/archive/GLB validation foundations | Texel density, UV, topology, material, texture and poly-budget rules with actionable diagnostics |

### Layer 2 — World simulation

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 2.1 World Streaming | Bounded asset streaming foundations | Chunk lifecycle, predictive prefetch, prioritization, cancellation, storage IO and teleport/fast-vehicle stress tests |
| 2.2 Time & Climate | Not verified as an integrated full system | Deterministic calendar, sun/moon, weather, wind, temperature, seasonal state and snow/ice accumulation |
| 2.3 Ecosystem | Not verified as a complete system | Food-web rules, population caps, breeding, migration, death and simulation LOD |
| 2.4 Physics | 2D collision/movement and physics foundations | 3D rigid bodies, cloth/fluid/destruction/erosion as tiered modules; deterministic and bounded simulation |
| 2.5 Traffic & Crowd | Navigation/NPC/crowd foundations | Schedule and traffic systems, population LOD, 10,000-agent aggregate simulation benchmark (not 10,000 fully simulated agents on low-end mobile) |
| 2.6 Procedural Detail | Procedural content foundations | Deterministic scatter, decals, grass, rocks, trash, density culling and streaming budgets |

### Layer 3 — Rendering

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 3.1 Global Illumination | Web Three.js and bounded Android GLES3 rendering foundations | Mobile probe/baked GI, lightmaps, SSR only where viable; RTGI/Lumen-like techniques optional high-end |
| 3.2 Ray-traced shadows | Not verified | Capability-gated RT; mobile shadow-map/CSM/contact-shadow alternatives |
| 3.3 Ray-traced reflections | Reflection/material foundations only | Probe/cubemap/planar hierarchy; RT optional |
| 3.4 Atmosphere & Sky | Basic renderer/scene foundations | Sky model, fog, volumetrics and godrays with quality tiers |
| 3.5 Water | Not verified as a complete system | Gerstner/FFT tiering, foam, shoreline, underwater and mobile simplified path |
| 3.6 Hair & Fur | Not verified | Cards/strips for mobile; strand rendering and collision only on capable devices |
| 3.7 Skin & Eye Shader | PBR foundation | SSS approximation, micro-normal, eye material and wetness with fallback |
| 3.8 Post Process | Existing renderer effects are partial | Explicit effect graph, exposure, tone mapping, DOF/motion blur/film grain and thermal-aware disabling |

### Layer 4 — Character & animation

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 4.1 Facial Animation | Humanoid rig/animation foundations | FACS 52 blendshape contract, eye tracking, phoneme/lip-sync and retarget tests |
| 4.2 Motion Matching | Procedural animation clips and retargeting foundations | Motion database, feature extraction, search/index, runtime budget and terrain-aware selection |
| 4.3 Full-body IK | Rig/skin foundations | Foot/hand/look-at/aim solvers, singularity handling and stable contact tests |
| 4.4 Muscle & Deform | Skinning foundations | Tiered secondary motion, muscle/fat/cloth simulation and bounded solver |
| 4.5 Damage & Wound | Not verified as integrated feature | Non-graphic damage state, decals, fracture/rig response and persistence; content safety and age-rating policy |

### Layer 5 — AI & gameplay

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 5.1 AI Perception | Enemy AI/NPC planning foundations | Unified sight/hearing/smell/trace perception, occlusion, memory decay and deterministic tests |
| 5.2 Tactical AI | Enemy AI foundation | Behavior/utility planning, cover/flank/squad orders, bounded search and authority validation |
| 5.3 NPC Scheduler | NPC planning foundations | Schedule/calendar, jobs, needs, simulation LOD and persistent state |
| 5.4 Dialogue | AI/provider and prompt workflow foundations | Branch graph, typed conditions, localization, interruption, consent and persistent relationship state |
| 5.5 Physics Combat | Combat/gameplay foundations | Ballistics, penetration material model, hit authority, ragdoll and replay verification |

### Layer 6 — Audio

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 6.1 3D Audio | PCM/spatial mixer foundations | HRTF capability path, occlusion, voice limits and Android output latency |
| 6.2 Reverb & Material | Audio primitives | Acoustic zones, material absorption, convolution/algorithmic reverb and CPU caps |
| 6.3 Dynamic Music | Music/audio foundations | Stem graph, transitions, state-driven mixing and interruption-safe playback |
| 6.4 Foley | Not verified as full system | Surface/material classification, footstep variants, cloth/impact and deterministic voice allocation |

### Layer 7 — Deep interaction

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 7.1 Interaction | Gameplay/input foundations | Affordance/action schema, grab/push/climb, inventory slot identity and transactional object state |
| 7.2 Survival | Not verified as complete | Hunger/thirst/sleep/temperature state, tunable rates, save migration and accessibility |
| 7.3 Vehicle | Not verified as complete | Tire/suspension/traction/damage/fuel model, stable solver and mobile LOD |
| 7.4 Crime & Law | Not verified as complete | Witness/evidence/incident/legal state machine, privacy-safe NPC memory and simulation limits |

### Layer 8 — Network & persistence

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 8.1 Server-authoritative networking | Snapshot codec/interpolation foundations | Server authority, prediction/reconciliation, rollback, interest management, 120 Hz only when measured viable |
| 8.2 World Persistence | Save codecs/cloud sync foundations | Versioned event journal, chunk persistence, conflict resolution, compaction and long-duration restore tests |
| 8.3 Anti-cheat | Security and validation foundations | Server-side validation, attestation where supported, anomaly signals and appeal/audit process; never kernel driver or hardware ban on Android |

### Layer 9 — Editor & developer tools

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 9.1 World Editor | Studio/scene/asset editor foundations | Terrain paint, scatter, spline, undo/redo, transactions and large-world streaming |
| 9.2 Cinematic Tools | Editor/animation foundations | Sequencer, camera rail, keyframes, timeline, render queue and deterministic capture |
| 9.3 Profiler | Android diagnostics/device profiler foundations | Per-system CPU/GPU/frame graph, counters, traces, capture export and overhead measurement |

### Layer 10 — Accessibility & polish

| System | Current evidence | Remaining acceptance work |
|---|---|---|
| 10.1 Photo Mode | Not verified | Camera isolation, filters, pose, safe export limits; 8K only where memory/storage supports |
| 10.2 Accessibility | UI/localization foundations | Color vision presets, captions, scalable text, remapping, contrast, reduced motion and input alternatives |
| 10.3 Quality Presets | Adaptive quality foundations | Measured profiles, automatic capability detection, thermal adaptation and per-device defaults |

## 6. Canonical integration architecture

Use a single logical domain model with platform adapters. Do not create duplicate owners in Studio, Android, browser, C99 and WASM.

```
Project / Editor / Import / AI proposals
                 |
       Versioned Project + Asset Contracts
                 |
       Validation + Capability Registry
                 |
     Scene Graph + Entity/Component State
                 |
    Fixed-Step Scheduler + Deterministic RNG
                 |
       Physics / AI / Animation / Audio
                 |
         Immutable Render Snapshot
                 |
      Backend-neutral Render Graph
                 |
 Android GLES/Canvas | WebGL2 | C99/WASM
                 |
      Storage / Network / Diagnostics
```

Ownership rules:

- **World coordinates:** one canonical cell/offset representation; renderer converts to camera-relative floats only at the GPU boundary.
- **Simulation:** one fixed-step owner; render callbacks and UI recomposition never advance world state.
- **Entities:** stable IDs and canonical component schema; renderer, AI, physics and network do not invent parallel entity identities.
- **Resources:** lease/refcount or explicit owner-release; eviction cannot invalidate active GPU/audio resources.
- **Commands:** AI and scripts submit validated commands; only authoritative simulation applies state changes.
- **Assets:** one registry and content identity; import stages and validates before atomic commit.
- **Networking:** server owns authoritative multiplayer state; clients send bounded intent, not trusted world mutations.
- **Platform:** API-specific code remains in adapters; feature support is negotiated from runtime capability.

## 7. Numeric, binary and algorithm rules

- World cell size is 1,000 metres. Keep canonical cell coordinates in safe integer range for JS interop; use double precision for local offsets and camera-relative transforms.
- Normalize offsets into `[0, 1000)` with explicit boundary and negative-coordinate tests. Do not encode enormous absolute meter positions in a single `double`: beyond the local precision envelope, its ULP can exceed one cell and erase sub-cell information before normalization. Producers must preserve the canonical integer cell plus bounded local offset representation, and convert to camera-relative values only near the render/simulation consumer.
- Large-shift cancellation tests must use representable inputs and assert the documented input precision, rather than assuming a mathematically exact remainder from a huge rounded floating-point product.
- Do not cast world-space doubles to float until camera-relative GPU submission.
- Fixed-point is appropriate for deterministic domains with defined scale/range; do not replace all world coordinates with fixed-point.
- Every parser and binary format has magic, version, length, bounds, checksum where applicable, strict unknown-field policy and atomic failure.
- Every loop, queue, recursion, allocation, decompression, search and network payload has a hard bound.
- Avoid NaN/Infinity at public contracts; validate finite values, overflow and divide-by-zero.
- Serialization uses explicit endianness and stable field ordering; no raw struct memory dumps as a portable ABI.
- WASM ABI remains versioned and additive; old modules must continue to initialize when optional exports are absent.
- Native/C99, Kotlin/JVM, TypeScript and WASM parity must share golden fixtures and differential tests.

## 8. Security and privacy requirements

- Treat imported archives, GLB/mesh/media, project files, scripts, shader text, network packets and model output as hostile.
- Validate size, dimensions, nesting, path traversal, compression ratio, parser time and memory before allocation.
- No imported script or generated code executes without explicit user action, sandboxing and capability validation.
- No AI output can grant itself permissions or mutate authoritative state directly.
- Keep provider/API credentials server-side; never embed secrets in APK, browser bundle, source map or logs.
- Origin/Referer allowlists are not authentication. Require verified identity for user/tenant ownership and shared distributed quotas for public expensive routes.
- Crash/telemetry upload requires documented consent, redaction, retention and opt-out. Do not upload user content or credentials.
- Anti-cheat must be proportionate and privacy-preserving; no kernel driver for Android and no unsupported hardware-ban claim.

## 9. Validation and release gates

Every subsystem PR must include:

1. Contract/API change and ownership explanation.
2. Happy path, boundary, malformed-input, cancellation, lifecycle and migration tests.
3. Determinism/golden fixture or differential tests where applicable.
4. Memory/CPU/GPU budget and overload behavior.
5. Android API 21 compatibility review plus emulator test; physical-device claims require physical-device evidence.
6. Web and C99/WASM parity tests where the subsystem is shared.
7. Security/static analysis and dependency/license review.
8. Exact-head CI before merge and post-merge main CI.
9. Rollback path and updated documentation.

Performance reports must include device/model, OS/API, build type, scene/workload, warm/cold state, sample count, frame-time p50/p95/p99, memory peak/steady, CPU/GPU, thermal state, battery and duration. Never report targets as measured results or claim zero crashes/OOM/ANR/leaks/vulnerabilities.

Production release remains HOLD until authentication/tenant authorization, shared quota/spend limits, provider credentials, application-level health checks, dependency/security findings, release artifacts/provenance and physical low-memory Android soak are all verified.

## 10. Dependency-ordered execution backlog

| Priority | Work package | Depends on | Exit criteria |
|---:|---|---|---|
| P0 | Review/synchronize PR #320 | Current main, exact source review | No drift/conflict; parity tests pass; merged and post-merge CI green |
| P0 | Canonical contracts and ownership | World/entity/asset/runtime contracts | TS/Kotlin/C99/WASM fixtures and no duplicate state owners |
| P0 | Job scheduler + deterministic tick | Runtime kernel | Bounded tasks, cancellation, deterministic replay |
| P0 | Memory budgets + resource leases | Asset/resource registry | Pressure, eviction, leak and lifecycle tests |
| P1 | Mobile renderer capability tiers | Runtime capability registry | API 21 fallback and physical-device profiles |
| P1 | Asset pipeline/streaming | Resource leases, asset contracts | Safe staged import, LOD, streaming and memory peaks |
| P1 | Physics + world chunks | World scale, scheduler | Large-world stress, collision and deterministic tests |
| P1 | Animation/AI/audio integration | Entity and simulation contracts | End-to-end scene with profiling and save/restore |
| P2 | Climate/ecosystem/traffic/interactions | Chunk persistence and simulation LOD | Bounded population and deterministic world tests |
| P2 | Multiplayer/persistence | Contracts and server identity | Authoritative multi-client test and recovery |
| P2 | Editor/profiler/accessibility | All canonical service APIs | End-to-end authoring, capture and accessibility tests |
| P3 | High-end rendering features | Capability tiers and renderer graph | Separate high-end conformance; no Tier-0 regressions |

## 11. Change control

- Update this roadmap when evidence changes; include commit SHA, PR, workflow run and device/build details.
- Keep one canonical live status document. Dated audit snapshots are historical and must be labelled as such.
- Do not merge an old-head PR solely because earlier CI passed.
- Do not delete branches, source or assets until merged ancestry, unique changes, open PR references and recovery points are checked.
- Do not claim feature parity from documentation, a mock UI, a compile or a single emulator smoke test.
