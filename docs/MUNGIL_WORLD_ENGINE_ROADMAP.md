# Mungil World Engine — Canonical Roadmap

**Status:** Planned and dependency-ordered; implementation status is tracked by code, tests and exact-head CI, never by this document alone.  
**Canonical repository:** `bowoheru37-crypto/MungilEngine` / `main`  
**Mobile baseline:** Android 5.0 / API 21+, low-memory ARM devices.  
**Architecture rule:** one authoritative owner per logical domain and mutable state; platform-specific implementations remain thin adapters over versioned canonical contracts.

## Product direction

Build a mobile-first, deterministic, resource-bounded world/game engine integrated with Mungil Language, Canonical Contracts, MCP and AI. The 11 layers below are a capability map, not a promise that every AAA/high-end capability can run on entry-level phones. High-end systems must degrade gracefully to cheaper mobile paths.

## Corrected inventory

The supplied layer numbering is **Layer 0 through Layer 10 = 11 layers**, not 12. The enumerated list contains **51 named systems** (5 + 5 + 6 + 8 + 5 + 5 + 4 + 4 + 3 + 3 + 3), not 54. The 300+ modules figure is an aspirational decomposition target, not an implementation count. Keep this arithmetic explicit in future status reports.

## Layer map and acceptance direction

| Layer | Systems | Canonical implementation direction |
|---|---|---|
| 0. Foundation / world physics | World scale, jobs, memory budgets, deterministic simulation, crash/telemetry | Double-precision global coordinates with 1 km cells and origin rebasing; bounded worker pools sized to device cores (never assume 128 OS threads); per-subsystem byte budgets and eviction; fixed-step deterministic core with explicit seeds; privacy-safe opt-in crash reports. |
| 1. Asset pipeline | Scan/import, PBR+, virtual texturing, geometry/lighting scalability, validation | Import photogrammetry/LiDAR formats through validated offline tools; compact material feature tiers; virtual texture tiles and streaming under device budgets; mesh LOD/cluster culling and probe/baked GI fallbacks; reject malformed/oversized assets before allocation. |
| 2. World simulation | Streaming, time/climate, ecosystem, physics, traffic/crowds, procedural detail | Predictive bounded chunk streaming; deterministic time/weather state; budgeted ecology/NPC simulation with distance-based fidelity; stable fixed-step physics; crowd LOD and procedural decoration with deterministic seeds. |
| 3. Rendering | GI, shadows, reflections, atmosphere, water, hair/fur, skin/eyes, post-process | Capability-tiered renderer: GLES3/API21 baseline, optional newer GPU paths; baked/probe/SSR alternatives to RTGI; cascaded/shadow maps; planar/probe reflections; analytic sky/fog; FFT water only on capable tiers; impostors/cards for hair; mobile shader variants. |
| 4. Character/animation | Facial, motion matching, IK, muscle/deform, damage | Skeleton/animation compression; small searchable motion database; bounded IK; GPU/CPU skinning tier; morph target budgets; cosmetic damage decals and optional deform simulation. |
| 5. AI/gameplay | Perception, tactics, scheduler, dialogue, combat | Deterministic utility/BT/GOAP-style state machines; perception query budgets; NPC schedule simulation at reduced tick rates; dialogue state stored as versioned data; gameplay authority remains in simulation, not LLM output. |
| 6. Audio | 3D/HRTF, reverb/material, adaptive music, foley | OpenAL/AudioTrack-compatible abstraction; optional HRTF and convolution; low-cost sends/material presets; stem transitions; pooled voices and bounded PCM buffers. |
| 7. Deep interaction | Interaction, survival, vehicles, crime/law | Data-driven interaction affordances; fixed-step status systems; tire/suspension models scaled by quality; event/evidence ledger with deterministic persistence and explicit gameplay rules. |
| 8. Network/persistence | Server authority, persistence, anti-cheat | Server-authoritative simulation with tick-rate negotiation, snapshots and bounded rewind; versioned save journal/delta persistence; anti-cheat based on server validation and integrity telemetry. No kernel driver or hardware ban as a mobile baseline. |
| 9. Editor/dev tools | World editor, cinematic tools, profiler | Touch-first authoring, undo/redo transactions, streaming terrain tools; timeline/camera tracks; CPU/GPU/frame graph instrumentation with low-overhead capture. |
| 10. Accessibility/polish | Photo mode, accessibility, quality presets | Color-vision filters, captions, remapping and scalable UI; photo capture respects thermal/memory budgets; device-aware presets and dynamic resolution. |

## Canonical integration contracts

Every subsystem must declare: owner, schema/version, inputs/outputs, units and coordinate space, lifecycle, thread/dispatch model, memory/CPU/GPU budget, capability requirements, failure behavior, serialization/migration, security boundary, telemetry, tests and platform adapters.

Mungil Language is the portable gameplay/logic layer: source -> bounded lexer/parser -> semantic/type checker -> Typed IR -> verifier -> deterministic lowering/MBIN2 or supported backend -> bounded VM/host calls. Do not create a second compiler, bytecode format, scheduler or state owner for a layer. Engine APIs exposed to `.mg` must be declared capabilities with typed, versioned host ABI calls and cross-target fixtures.

MCP exposes discovery, diagnostics, build/test and approved project operations. AI can propose transactional edits and plans; it cannot directly mutate authoritative runtime state, execute arbitrary host commands, access secrets, or bypass the compiler/verifier, capability checks, quotas or human approval gates.

## Mobile resource policy

- Never assume a 16 GB application budget, 128 runnable threads, 8 GB texture residency or 4K/60/RT capability on phones.
- Derive budgets from Android memory class, available heap, GPU limits, thermal state and user quality setting; reserve headroom for OS and foreground UI.
- Use bounded pools/queues, back-pressure, cancellation, streaming, compression, cache eviction and lifecycle-aware disposal.
- Keep API 21 compatibility; isolate optional APIs behind capability checks and non-inlined adapters.
- Baseline must remain playable with low-resolution textures, compact meshes, baked lighting, reduced NPC simulation, 2D/2.5D paths and audio voice limits.
- Do not claim a target performance number without repeatable measurements on named physical devices.

## Execution order

1. **Audit & ownership:** map existing modules, duplicate/legacy implementations, contracts, PRs, dependencies and tests; select one owner per domain. Preserve legacy formats until migration fixtures pass.
2. **Foundation:** world coordinates/origin rebasing, deterministic fixed-step and seeded RNG, memory budget leases, bounded job scheduler, diagnostics.
3. **Canonical ABI:** world/transform/time/physics/asset/render/audio/AI/network schemas; units, versioning, capability and resource contracts.
4. **Mungil Language:** expose safe typed engine host calls; extend language types/modules only when canonical schemas and verifier support are ready.
5. **Runtime/mobile:** Android API21/GLES3 and portable C99/WASM adapters; prove byte-level and behavioral parity where contracts require it.
6. **Assets/rendering:** validated import, compressed formats, LOD/streaming, mobile material tiers and renderer fallbacks.
7. **Simulation/gameplay:** physics, world streaming, NPC/ecosystem, animation, interaction and persistence with deterministic tests.
8. **MCP + AI:** secure tools, scoped authorization, transaction previews, audit provenance, quotas, cancellation and sandboxed verification.
9. **Editor/audio/polish:** authoring, profiler, accessibility, sound and quality scaling.
10. **Release:** exact-head CI, fuzz/property/differential tests, API21 install/launch, physical low-end soak, thermal/memory/performance evidence, signed reproducible artifacts.

## Definition of done

A feature is DONE only when implementation is merged, canonical ownership is unambiguous, schema/ABI compatibility is tested, negative and malformed-input tests pass, resource limits are measured, security boundaries are validated, Android API21 compatibility is demonstrated, and exact-head CI is green. Emulator success does not replace physical low-end device profiling. Planned, partial, mocked, host-only and unverified features must be labeled accurately.

## Initial implementation slice

Start with a small pure-Kotlin world foundation that has no Android API dependency: 1 km double-precision cell coordinates, stable origin-relative conversion, deterministic seeded PRNG and explicit memory reservations. This gives measurable primitives without introducing a heavyweight physics/rendering dependency.
