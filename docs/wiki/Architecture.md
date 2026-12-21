# Architecture

## Design principle

MungilEngine uses one logical project/game architecture with platform-specific hosts and adapters. It does not force Android, browser, C99 and WASM into one monolithic runtime.

## Conceptual data flow

```text
Prompt / Editor / Import / External Tools
                |
       Project and Asset Contracts
                |
     Validation + Capability Registry
                |
        Project / Scene / Asset Graph
                |
    Deterministic Game State / Simulation
                |
      Physics / Movement / Animation / AI
                |
          Render and Audio Services
                |
       Platform Runtime Adapters
     Android / Web / C99 / WebAssembly
                |
        Storage / Import / Export / QA
```

This is an architectural map, not a claim that every edge is fully implemented.

## Platform responsibilities

- **Web:** React/TypeScript Studio, browser gameplay runtime, Three.js preview and PWA.
- **Android:** Kotlin/Compose application, lifecycle, touch/input, audio and capability-gated rendering.
- **C99:** portable bounded primitives and native integration APIs; it is not automatically the Android application runtime.
- **WASM:** narrow sandboxed target for selected portable APIs; it is not a second gameplay engine.
- **Backend:** authentication/authorization boundaries, provider gateway, quotas, persistence and deployment adapters.

## Single-owner rule

| Domain | Canonical owner |
|---|---|
| Project identity/settings | Versioned project manifest and project repository |
| Scene/entity identity | Scene graph / hierarchy service |
| Simulation state | Fixed-step scheduler and authoritative state machine |
| Collision and damage | Owning physics/gameplay service |
| Asset identity | Asset manifest and Asset Registry |
| Resource lifetime | Shared resource cache/lease owner |
| Rendering | Backend-neutral renderer contract and platform adapter |
| Audio | Audio service and platform output adapter |
| AI permissions | Capability registry and request validator |
| Import/export | Shared validators and staged transaction |
| Persistence | Versioned storage repository |

Other modules submit validated commands or consume snapshots; they must not create competing owners for mutable state.

## Timing and resource rules

- Fixed-timestep simulation; rendering consumes snapshots and does not advance gameplay.
- Heavy work—decoding, import, inference, network and file I/O—runs outside the frame loop.
- Queues, allocations, parser depth, byte counts and execution budgets are bounded.
- Preview resources must be released on close, replacement, cancellation and failure.
- Imports stage and validate before committing; failed imports must not corrupt the active project.

Read the normative [Architecture document](../ARCHITECTURE.md) and [Engine Technical Contracts](../ENGINE_TECHNICAL_CONTRACTS.md) before changing subsystem boundaries.
