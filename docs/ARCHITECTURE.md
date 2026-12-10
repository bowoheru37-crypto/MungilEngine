# MungilEngine Architecture

**Platform floor:** Android 5.0 / API 21 (capability-gated; GLES3 is not guaranteed by API level).\n\n**Current evidence and dependency order:** [Mungil World Engine implementation roadmap](MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md).

## 1. Architecture intent

MungilEngine uses one logical project and gameplay architecture with platform-specific hosts and adapters. The design is not a forced monolithic binary: Android/Kotlin, browser/TypeScript, portable C99 and WebAssembly have different lifecycle, graphics, audio and storage APIs.

The authoritative flow is:

    Prompt / Editor / Import / External Tools
                    |
           Project and Asset Contracts
                    |
       Validation + Capability Registry
                    |
          Project / Scene / Asset Graph
                    |
       Deterministic Game State and Simulation
                    |
         Physics / Movement / Animation / AI
                    |
             Render and Audio Services
                    |
             Platform Runtime Adapters
         Android / Web / Portable C99 / WASM
                    |
            Storage / Import / Export / QA

The Studio is an authoring client over domain contracts. It must not become a second owner of game-world state or asset identity.

## 2. Platform and source boundaries

| Platform/layer | Canonical responsibility | Important limitation |
|---|---|---|
| Web Studio and browser gameplay | React/TypeScript screens, generation workflows, browser runtime, Three.js preview and PWA | Browser APIs and GPU resources stay inside browser adapters |
| Android application | Kotlin/Compose UI, Android lifecycle, input, AudioTrack/TTS and bounded GLES3 integration | API 21 minimum; GLES2/Canvas fallback and runtime GPU capability detection required; platform service ownership remains explicit |
| Portable C99 | Low-footprint deterministic math, world/save primitives and bounded geometry/scene APIs | Independently built and tested; not yet the Android app runtime |
| WebAssembly | Browser compilation target for selected portable C99 APIs | Narrow ABI, not a second gameplay implementation |
| Local/remote AI providers | Optional adapters and backend gateway | Never required for Tier-0 offline operation; secrets stay server-side |

Shared source does not prove platform parity. A platform is supported only for the specific adapter, build, test and smoke-test scope demonstrated.

## 3. Canonical subsystem ownership

| Domain | Canonical owner | Must not be duplicated by |
|---|---|---|
| Project identity, settings and build profile | Versioned project manifest and project repository | Screen-local or provider-local metadata |
| Scene identity and hierarchy | Scene graph / hierarchy service | Renderer, physics and AI inventing separate entity IDs |
| Simulation tick and game state | Fixed-step scheduler and authoritative state machine | Render callbacks, animation frames or UI recomposition |
| Collision and physics authority | Owning gameplay/physics service | Scene preview or AI making final damage decisions |
| Asset identity and metadata | Asset manifest / asset registry | Per-generator private asset lists |
| Decoded resource lifetime | Shared resource cache/lease owner | Independent caches with overlapping ownership |
| Rendering submission | Backend-neutral renderer contract plus platform adapter | Gameplay logic issuing platform graphics calls |
| Audio playback and voices | Audio service and platform output adapter | One unbounded platform audio object per event |
| Input normalization | Input router and camera/viewport contract | Gameplay modules reading raw platform input APIs |
| AI/tool permissions | Capability registry and request validator | Prompt text or model output granting itself authority |
| Import/export | Shared validators and staged transaction | Individual screens bypassing archive/schema validation |
| Persistence and migration | Versioned storage repository | Direct UI/generator writes to authoritative saves |

Every domain has one writer/owner for mutable state. Other modules consume validated commands or immutable snapshots.

## 4. Runtime timing and execution model

- The simulation advances on one authoritative fixed timestep per active world.
- Rendering is independent and consumes read-only snapshots; it may interpolate but must not advance gameplay.
- AI decisions and NPC planning run at a bounded cadence outside the render callback.
- Asset decoding, project import, prompt analysis, inference, network requests, shader preparation and file I/O run on workers, not the frame loop.
- Catch-up steps, AI decisions, event lists, commands, asset tasks and provider requests have explicit count/time/byte limits.
- Overload behavior is deterministic and observable: reject, drop, coalesce or defer according to operation policy.
- Pause/resume resets wall-clock deltas. Background time is simulated only where a game explicitly defines that behavior.

## 5. Typed service boundaries

Cross-module requests should use a versioned envelope containing:

- protocol version, request ID, project ID and operation;
- typed payload and operation-specific limits;
- deadline, cancellation and trace ID;
- caller capability / authorization context where required.

Validate request shape and capability before side effects. Unknown mandatory fields, unsupported versions, malformed IDs, oversized payloads and non-finite numeric values fail closed. Cancellation and deadlines propagate through nested work. An agent may propose a world command; only the authoritative world system can apply it.

## 6. Resource and memory ownership

- Asset metadata records content hash, format, dimensions/duration, byte length, license/provenance and validation state.
- Parse and decode asynchronously with byte, count, dimension, depth and time ceilings.
- Use leases/refcounts or deterministic owner-release semantics for decoded GPU/audio/model resources.
- Release textures, ImageBitmap objects, geometry, controls and renderers when previews close or models are replaced.
- Cache eviction respects active leases and pinning; it cannot invalidate a live resource.
- Pools and queues have fixed limits and explicit exhaustion behavior.
- Archive import is staged; a failed archive leaves the existing project/asset selection unchanged.
- Browser/Android memory profiles are separate; browser-reported device memory is not an Android process-memory measurement.

## 7. Rendering and audiovisual boundaries

Gameplay produces render data and platform-neutral transforms. The renderer owns graphics context, GPU resources, command ordering and context restoration. The Android GLES3 slice supports a bounded primitive path; Canvas remains the fallback. Full material/PBR/shader pipeline, WebGL2 adapter parity, broad GLB runtime support, GPU skinning, shadows and post-processing remain separate work.

Audio uses explicit output ownership, bounded voice and PCM resources, monotonic timing and cancellation-safe release. The Android path has bounded voice/scratch-buffer foundations and PCM ring-buffer work; do not describe it as a final sample-accurate spatial mixer. TTS remains separate from any real-time audio mixer.

## 8. AI and security boundaries

- Deterministic local prompt rules and retrieval remain Tier 0.
- Local model servers and cloud providers are optional, capability-probed adapters.
- Model output is untrusted proposal data. Validate it against project schemas and budgets before presenting changes.
- No provider call, model inference, shell action or MCP tool may execute directly from prompt text without explicit permission and validation.
- API authentication is a deployment requirement. A configured application token is not equivalent to distributed rate limiting, WAF or DDoS protection.
- Archive files, imported projects, model responses, bytecode, SVG, media and remote URLs are untrusted input.

## 9. Integration and migration rules

1. Find the current canonical owner and all call sites before adding a new subsystem.
2. Define a versioned contract and document compatibility before implementation.
3. Keep platform APIs in adapters; do not introduce new state owners.
4. Add valid, malformed, boundary, cancellation, lifecycle and migration tests.
5. Verify exact PR-head CI, merge, and post-merge mainline CI separately.
6. Preserve rollback and source provenance until parity is demonstrated.
7. Do not delete historical source packages or assets merely because a newer feature has a similar name.
