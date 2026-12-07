# Qolbu AI Academy — Evidence-Based Engine Mentor

**Status:** implementation and teaching baseline; not a claim of production certification.  
**Owner:** Qolbu AI Guide within MungilEngine.  
**Primary code:** `src/engine/knowledgeBase.ts`, `src/engine/qolbuCore.ts`, `src/engine/engineFusion.ts`, `src/engine/storage.ts`, `src/engine/mcpRouter.ts`, `server.ts`, and `src/components/GuideMcpPanel.tsx`.

## 1. Mission

Qolbu teaches MungilEngine and adjacent engineering concepts using repository-backed evidence. It must explain, compare, and identify limitations without presenting design targets as measured outcomes. It is an educational layer over the existing knowledge base and MCP router, not a second runtime, provider registry, asset catalog, or MCP implementation.

## 2. Evidence labels

Every technical statement in lessons and generated answers must be classified mentally or explicitly as:

- **Implemented:** code exists in the inspected revision.
- **Tested:** an automated or manual test demonstrates the stated behavior; cite the exact test or run.
- **Target:** a design budget or intended outcome, not a measurement.
- **Not implemented / unverified:** absent or not yet supported by evidence.

Confidence values in the knowledge corpus are editorial ranking hints. They are not statistical probabilities, test coverage, or proof of correctness.

## 3. Twelve-layer curriculum

| Layer | Topic | Teaching focus | Verification boundary |
|---|---|---|---|
| L0 | Foundation and fixed-step core | Simulation clock, SoA, pools, bounded work | Profile hot-path allocations and replay determinism |
| L1 | MPAK7 asset pipeline | Header, payload, cache, LRU, pre-pooling | Verify payload hash, parser bounds, eviction and memory |
| L2 | World simulation and quests | World state, chunks, spatial indexing, quest transitions | Deterministic state transitions and entity limits |
| L3 | Forward mobile rendering | Batching, culling, material and quality budgets | Measure draw calls and frame time on named devices |
| L4 | Character and Loomis sprite | Gesture, volume, silhouette, face, detail, atlas | Visual regression, atlas bounds and provenance |
| L5 | Adaptive AI | Decision cadence, NPC planning and bounded work | Measure latency, behavior quality and queue pressure |
| L6 | Procedural audio | Voice pools, synthesis, codecs and lifecycle | Bound voices, bytes, decode work and release behavior |
| L7 | Gameplay and no-code rules | Physics presets, triggers, event/state rules | Validate commands, numeric bounds and replay |
| L8 | Network and persistence | Save/load, schema evolution, checksums | Verify content integrity; FNV-1a is not cryptographic |
| L9 | Scene and physics inspector | Authoring, diagnostics and canonical scene state | Inspector must not bypass domain contracts |
| L10 | Accessibility and eco scaling | Touch, readable UI, adaptive resolution and power | Accessibility checks and device-specific profiling |
| L11 | Ecosystem fusion and MCP | Adapter patterns, capability boundaries, tool discovery | Protocol conformance and server-side tool validation |

The layer list is currently declared in `src/engine/qolbuCore.ts`. The curriculum table is explanatory material; it does not claim that every subsystem is complete.

## 4. Three deep-dive modules

### Zero-GC runtime

Teach allocation reduction as a measurable property of selected hot paths. Typed arrays, SoA layouts, preallocated buffers and object pools are useful techniques. They do not prove an entire JavaScript application is garbage-collection-free. Wrapper objects, closures, iterators, array copies and strings can still allocate. Required evidence includes allocation profiles, GC pause measurements, pool exhaustion behavior, fixed-step replay and representative device workloads.

### MPAK7 binary pipeline

The inspected packet encoder uses a 16-byte header: six magic bytes, asset kind, format version, 16-bit width, 16-bit height and a 32-bit payload length. It is a framing/container layer, not a compressor: it copies the opaque payload unchanged. The default cache threshold is 280 MiB with a 300 MiB hard cap; cache insertion rejects payloads and accounted entries that exceed the configured hard budget, and the decoder rejects unsupported kind/version fields and trailing bytes. The current entry checksum is derived from key, declared size and kind metadata; it is not a payload checksum. The parser checks the declared payload length against packet length, but future format hardening should define exact version handling, allowed kinds, trailing-byte policy, dimension/length limits and cryptographic or non-cryptographic payload integrity requirements. Never describe FNV-1a as authentication.

### Engine fusion

The current matrix lists eight source engines: RPG Maker, M.U.G.E.N, Ren'Py, LÖVE2D, Cocos, Godot, Unity and Unreal. It records selected patterns and MungilEngine module mappings. It does not mean their runtimes, licenses, binaries or source trees have been merged. Teach adapter contracts, provenance, compatibility boundaries and benchmarked behavior.

## 5. Comparative engine research

The fusion matrix is a pattern-selection map, not a benchmark ranking or a claim of runtime compatibility. The comparison below records where each source engine is useful, the pattern MungilEngine borrows, and the trade-off to preserve during implementation.

| Source | Strongest use-case pattern | Adopted pattern in MungilEngine | Trade-off / limitation when borrowing |
|---|---|---|---|
| RPG Maker | Fast event-driven 2D RPG authoring | Tile/chunk organization, event/switch/variable and quest state | Event databases are useful for authoring, but should not become a second authoritative state store |
| M.U.G.E.N | Frame-oriented 2D fighting-game state and hitbox logic | CLSN-style hitboxes, hitstop, table-driven combat transitions | Highly specialized fighting-game assumptions do not generalize to every genre |
| Ren'Py | Branching narrative, dialogue and rollback | Choice graph and compact narrative snapshots | Narrative rollback is not a substitute for full-world simulation snapshots |
| LÖVE2D | Small explicit load/update/draw loop | Fixed-step loop and batched sprite rendering | A lightweight loop still needs separate editor, import, packaging and platform services |
| Cocos | 2D node actions, UI and atlas workflows | Numeric easing, bitmap-font and atlas patterns | Keep engine-specific scene/action abstractions out of canonical runtime contracts |
| Godot | Scene hierarchy and typed signal communication | SceneTree-like hierarchy and typed event-bus patterns | Borrowing concepts does not require embedding Godot's runtime or editor |
| Unity | Component/prefab workflows and object lifecycle patterns | Transform/physics components and preallocated pools | Do not copy broad managed object graphs or assume pooling removes all allocations |
| Unreal Engine | Actor/controller separation, LOD and forward mobile rendering | Actor/Pawn/Controller boundaries, mesh budgets and mobile-forward patterns | High-end rendering/editor assumptions can exceed low-end mobile memory, CPU and build budgets |

### Performance and quality comparison protocol

No source-engine FPS, memory, draw-call or power figures are inferred from this table. To compare implementations fairly, run equivalent scenes and workloads on the same devices and record:

- CPU frame time and p50/p95/p99 simulation/update latency.
- GPU frame time, draw submissions, material/texture switches and overdraw.
- Allocation bytes per frame, GC frequency and pause duration for JavaScript paths.
- Peak resident memory, cache occupancy, pool high-water marks and eviction counts.
- Asset transfer, parse, decode and first-visible-frame time.
- Battery drain and thermal throttling over a repeatable soak period.
- Functional parity, deterministic replay, error recovery and accessibility checks.

Record device model, OS/runtime version, commit SHA, build mode, scene/asset fixture hashes, warm-up period, sample count and test procedure. Do not compare results from different hardware or different quality settings as if they were equivalent.

### Zero-GC versus managed and manual memory models

JavaScript automatically allocates values and uses garbage collection; developers cannot portably trigger a collection at a chosen frame. Pools and typed arrays can reduce transient allocation in selected hot paths, but do not disable the runtime collector. C99 gives more explicit allocation and release control, but transfers lifetime correctness, bounds safety and leak prevention to the implementation. MungilEngine should use typed-array/pool techniques for bounded TypeScript hot paths and explicit ownership in the portable C99 core, then benchmark both independently. See [MDN JavaScript memory management](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Memory_management) and the [WebAssembly 3.0 core specification](https://webassembly.github.io/spec/core/).

### MPAK7 versus asset codecs

MPAK7 currently provides packet framing and cache accounting; it does not replace PNG, WebP, ASTC or audio codecs and does not compress payloads by itself. Codec choice, quality, decode time, GPU upload cost and resident-memory size must be measured separately from MPAK7 header and LRU overhead. A smaller file on disk is not automatically a smaller decoded texture in memory.

## 6. Qolbu API behavior

The existing `POST /api/ai/guide` route remains bounded by the server's request validation, rate limiter, concurrency guard and timeout. The guide retrieves up to six matching entries from the existing seeded knowledge base. If Gemini is configured, the retrieved entries are supplied as grounding context; otherwise, a deterministic local answer and the same evidence records are returned. Responses expose evidence metadata (`id`, `kind`, `title`, `content`, `sourceUrl`, `confidence`) for the UI.

The local fallback must not fabricate an answer when no curated evidence matches. A no-match response explicitly states that repository knowledge is insufficient.

## 7. MCP boundary

Qolbu reuses the existing MCP tool dispatcher and knowledge corpus for local in-process retrieval. The authenticated `/api/mcp` JSON-RPC endpoint remains a separate transport boundary; the guide endpoint does not create an MCP session or expose a browser-held gateway secret. Qolbu does not create a parallel MCP server. The current router supports its implemented JSON-RPC methods and tool catalog; this documentation does not claim full Streamable HTTP/SSE conformance or the modern stateless MCP lifecycle. Track protocol compatibility separately in issue #121 and tool-schema hardening in issue #123.

MCP tools are capabilities, not unrestricted shell access. All arguments must be validated server-side, outputs bounded, and any state-changing action explicit and auditable.

## 8. Teaching format

Each lesson should include:

1. Learning objectives and prerequisite concepts.
2. Definitions and architecture diagram.
3. Source files and exact implementation boundaries.
4. Step-by-step execution flow.
5. Trade-offs, failure modes and security implications.
6. Comparison with relevant alternatives.
7. A small reproducible exercise.
8. Automated checks or profiling steps.
9. Knowledge-check questions and expected answers.
10. References to primary documentation.

Recommended learning sequence: fundamentals → runtime → assets → rendering/audio → gameplay → compiler/VM → AI/MCP → platform integration → security and benchmarking.

## 9. Research and benchmarking rules

- Compare equivalent workloads, scenes, asset sets, devices and build modes.
- Record device model, OS, browser/runtime, commit SHA, test command, warm-up, sample count and measurement method.
- Report median and tail latency, not only averages.
- Separate CPU, GPU, memory, allocation, network and cold-start costs.
- Preserve raw measurements and test fixtures.
- Never invent FPS, memory savings, latency, power savings or provider availability.
- A passing unit test is not a substitute for a production deployment smoke test.

## 10. Primary references

- [MCP specification](https://modelcontextprotocol.io/specification)
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)
- [MDN JavaScript memory management](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Memory_Management)
- [MDN WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)
- [WebAssembly Core Specification](https://webassembly.github.io/spec/core/)
- [glTF 2.0 specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)
- [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/)

## 11. Completion criteria

The Qolbu learning slice is accepted when the guide returns source-backed evidence, local fallback remains deterministic and bounded, all twelve layer topics are represented in the seeded corpus, UI renders source links, tests cover corpus integrity and claims are qualified. Broader MCP protocol conformance, external provider availability, device benchmarks and production deployment remain separately gated.
