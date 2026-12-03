# MUNGIL Unified Engine Integration Contract

**Status:** design contract for staged integration; not a claim that every runtime has already been unified.

## 1. Target shape

MUNGIL uses one logical engine architecture with platform-specific runtime adapters. It does not force Android/Kotlin, portable C99 and browser/WebAssembly into one binary or one frame loop.

```text
Prompt / Editor / Import / External Tools
                 |
        Typed Project Contract
                 |
   Validation + Capability Registry
                 |
      Project / Asset / Scene Graph
                 |
  Game State + Deterministic Simulation
                 |
   Physics / Animation / AI Scheduling
                 |
     Render Graph + Audio Graph
                 |
       Platform Runtime Adapters
     /             |              \
 Android/Kotlin  Portable C99   Web/Studio
     \             |              /
       Storage / Import / Export
                 |
       Telemetry + QA + CI Gates
```

## 2. Canonical ownership

| Capability | Canonical owner | Must not be duplicated by |
|---|---|---|
| Project identity and metadata | Project repository/model contract | UI-local copies or generator-specific stores |
| Entity identity and scene graph | Scene hierarchy service | Renderer, physics or AI inventing independent IDs |
| Simulation clock and game state | Runtime scheduler/state machine | Renderer callbacks or UI recomposition |
| Physics world and collision state | Physics service | Scene editor preview and gameplay each running separate authoritative worlds |
| Asset identity and metadata | Asset Vault/resource registry | Per-generator untracked asset lists |
| Decoded resource lifetime | Resource cache/lease manager | Independent caches with overlapping ownership |
| Rendering submission | Platform render adapter | Game logic issuing platform GL calls |
| Audio voices/mix | Audio service | One AudioTrack per event or unbounded voice creation |
| Input normalization | Input router | Gameplay modules reading platform touch/key APIs directly |
| AI/tool permissions | Capability registry | Prompt text or agent output granting its own permissions |
| Import/export validation | Shared format validators | Individual screens bypassing validation |
| Persistence/migrations | Versioned storage repository | Direct writes from UI and generators |

## 3. Protocol contracts

All cross-module operations use versioned typed envelopes:

- `protocolVersion`, `requestId`, `projectId`, `operation`, `payload`, `limits`, `deadline`, `traceId`.
- Reject unknown mandatory fields, malformed IDs, unsupported protocol versions and payloads over configured byte limits.
- Validate operation-specific schemas before side effects.
- Treat imported files, prompts, generated code, metadata and remote responses as untrusted data.
- Require explicit capability grants for file access, network, process execution, external tools and asset writes.
- Propagate cancellation and deadlines; never leave orphaned jobs after scene/project teardown.

## 4. Runtime scheduling

- One authoritative fixed-step simulation clock per active game world.
- Render cadence is independent and may interpolate read-only simulation snapshots.
- AI/behavior planning is decimated by policy (for example 15 Hz on Eco tier), not by blocking the render loop.
- Work queues are bounded by count, bytes and age; overload behavior is explicit (drop, coalesce, defer or fail).
- Pause/resume resets wall-clock deltas and does not simulate background time unless the game explicitly opts in.
- Catch-up steps are capped to avoid a spiral of death; dropped time is observable.

## 5. Resource and memory policy

- Every asset has source hash, format, dimensions/duration, byte size, license/provenance and validation state.
- Decoding is asynchronous and size-bounded; decoded resources use explicit leases/refcounts or deterministic ownership.
- Eviction is based on budget and pinning, never by deleting a resource still in use.
- Pools have fixed capacities and defined exhaustion behavior; no silent growth.
- Large archive imports are streamed where possible. Validate compressed and decompressed size, entry count, path, nesting, MIME/signature and checksum before commit.
- No untrusted archive extraction to arbitrary filesystem paths.
- Avoid `largeHeap` as a substitute for bounded resource usage.

## 6. Rendering and audiovisual policy

- Scene/game logic emits render data; platform adapters own GPU APIs and context lifecycle.
- Sprite/mesh batching groups compatible material/texture/state and exposes draw-call/vertex/texture budgets.
- Atlas packing is deterministic and records padding, filtering, mipmap and UV metadata.
- Animation clips define loop/once/ping-pong semantics and fixed ownership of animation state.
- Particle systems use bounded capacity, deterministic seeds and tiered update/render quality.
- Shader compilation/link failures are surfaced as validation errors with safe fallback materials.
- Camera transforms and viewport scaling are owned by the render adapter; input coordinates are normalized through the same camera/viewport contract.
- Audio uses a bounded mixer/voice pool, one lifecycle owner, preallocated buffers and explicit focus/pause/stop handling.

## 7. Import/export contract

- Parse into a temporary staging model; never mutate the live project while parsing.
- Validate schema/version, IDs, references, numeric ranges, graph cycles, asset paths and resource budgets.
- Verify checksums and optional signatures; checksum is integrity evidence, not authenticity.
- Commit atomically only after all gates pass; preserve the previous project/save on failure.
- Keep backward-compatible readers and explicit migrations; do not silently rewrite unknown formats.
- Export only reachable/approved assets and produce a manifest with hashes and format versions.

## 8. Platform boundaries

### Android/Kotlin
Owns Compose UI, Android lifecycle, SAF, platform input/audio/graphics integration and app packaging. Frame callbacks must not block on network, storage or AI work.

### Portable C99
Owns platform-neutral data structures, deterministic algorithms and bounded core primitives. Public ABI is versioned; no Android/Compose or browser DOM dependency.

### Web/Studio
Owns browser editor, WebGL/WebAudio adapters, web storage/export and browser-specific security policies. It remains a separate source stream until a tested shared protocol and build pipeline are established.

### WASM
WASM is a compilation target/adapter, not proof of browser compatibility. Validate memory limits, imports/exports, threading availability, browser support and deterministic behavior.

## 9. Quality gates

| Layer | Required checks |
|---|---|
| Source/build | Formatting, compiler warnings, type checks, dependency/license audit, reproducible build |
| Logic | Unit, property, fuzz, boundary, deterministic replay and migration tests |
| Security | Path traversal, decompression bomb, MIME spoofing, URL/redirect, schema and capability tests |
| Runtime | Lifecycle, concurrency, cancellation, resource release, crash and recovery tests |
| Performance | Frame-time percentiles, allocations, heap, draw calls, audio underruns, queue depth and thermal behavior |
| Platform | Android emulator plus physical itel A70; supported browser matrix; C99 GCC/Clang sanitizers |
| Release | Signed artifact provenance, SBOM/dependency report, checksums, rollback and release notes |

## 10. Integration rule

A candidate module may replace an existing implementation only when:
1. Its behavior and data contract are documented.
2. Its owner is unique and all call sites are mapped.
3. Its tests cover valid, invalid, boundary, cancellation and lifecycle cases.
4. It passes relevant CI and target-platform checks.
5. A rollback path and migration strategy exist.

Until then it remains an isolated reference or adapter candidate. This avoids double constructors, parallel state owners, duplicate caches, split scene graphs and regressions hidden by wholesale file copying.


## First archive-derived runtime port: fixed-step scheduler

The archived `engine_core_stage1` fixed-loop concept has now been adapted into `portable-core` as `MungilFixedLoop`; the archived Java class itself is not linked into the Android runtime. The C API validates non-zero frequency and catch-up capacity, clamps wall-clock delta to 250 ms, bounds updates per call, drops excess backlog with a saturating overload counter, handles backward clock samples as zero elapsed time, exposes interpolation alpha, and performs no allocation, sleeping or platform calls. Tests cover invalid configuration, first-frame initialization, exact step timing, backward timestamps, bounded catch-up, overload accounting, reset and invalid arguments. GCC/Clang sanitizer CI is the required validation gate; Android/Web adapters must consume the shared timing contract rather than create competing authoritative simulation clocks.


## First archive-derived compression port: bounded RLE decode

The unsafe archived Java RLE decoder is not copied. A portable C99 `mungil_rle_decode` implementation now uses a two-pass algorithm: first validate even input length, non-zero run lengths, destination offset/capacity and the entire expanded size; only then write output. It avoids `offset + length` overflow, performs no allocation, and leaves the destination unchanged for malformed or undersized input. The API explicitly requires non-overlapping source and destination buffers. Regression tests cover valid runs, odd streams, zero runs, insufficient capacity, extreme offsets, null arguments, empty input and failure atomicity. This is a raw RLE primitive only; it does not replace MPAK7 or define a new package/container format.
