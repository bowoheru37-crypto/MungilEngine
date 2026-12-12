# Research, External References and Provenance

This document consolidates reusable findings from the engine comparison matrix, Godot source review, archive-import audits, old AIDE/AiStudio design notes and RUN-specific research folders. These materials are references, not proof that external engine code or assets were incorporated.

## 1. Architectural comparison set

| Project | Practices relevant to MungilEngine | Do not infer |
|---|---|---|
| Godot | Scene/server/driver boundaries, resource lifecycle, editor/runtime pipeline | Godot source is not merged into MungilEngine |
| Bevy | Explicit schedules, resources, system ordering and change detection | No wholesale ECS rewrite without benchmarks |
| Phaser | Browser scenes, Canvas/WebGL fallback and input | Phaser is not the 3D/native backend |
| raylib | Compact C interfaces and platform boundaries | A compact API still needs explicit ownership |
| libGDX | Shared domain logic and backend adapters | Not a drop-in for existing TS/Kotlin/C99 code |
| MonoGame | Content pipeline, graphics abstractions and packaging | Introduces a different .NET runtime |
| Cocos | TypeScript/JavaScript editor and asset workflow | Avoid a second editor/domain model |
| LÖVE | Small runtime and clear callbacks | Lua/2D scope does not replace the 3D stack |
| Stride | Entity/component, content compiler and animation | Full managed editor stack adds significant maintenance |
| Defold | Small production runtime, resource pipeline and packaging | Platform modules do not automatically transfer |

Adopt only ideas that reduce maintenance or improve measured correctness/performance: unique ownership, deterministic schedules, capability probing, bounded resources, reproducible content builds, generation-safe handles and context-loss recovery.

## 2. Godot 4.8 source archive pair review — 12 December 2026

The two uploaded ZIP files are complementary partial source exports, not two complete Godot checkouts and not interchangeable snapshots. Their filenames, byte sizes, SHA-256 digests and contents were independently verified.

| Uploaded archive | ZIP bytes / SHA-256 | Entries / uncompressed bytes | Top-level source coverage | Verified identity |
|---|---:|---:|---|---|
| `Compressedfile(1).zip` | 6,676,531 / `575c14bd2e684150769523d71845df1789e7e126aa67417625d272599077938d` | 1,868 / 28,502,493 | `core/`, `scene/`, `servers/` | Partial source slice; no root README, version marker, SCons build entry or license inventory |
| `Compressedfile.zip` | 23,118,204 / `842a8f4cd789df1d35aad801c0285d5619d9a34687c7ee1ff7baf90d74fc9373` | 7,036 / 83,958,140 | `core/`, `drivers/`, `editor/`, `main/`, `misc/`, `modules/`, `platform/`, plus root build files | `README.md`, `SConstruct`, `version.py`; `version.py` identifies Godot 4.8.0 release candidate |

Both ZIPs pass CRC verification and contain no duplicate archive paths, encrypted entries, symbolic links or unsafe traversal paths. The two archives share 472 paths and every shared path is byte-identical by SHA-256. The smaller archive contributes 1,396 paths not present in the larger one; the larger contributes 6,564 paths not present in the smaller one. The union is 8,432 unique paths.

The exports complement one another: the smaller archive supplies `scene/` and `servers/`, while the larger one supplies the editor, platform, driver, module, main-loop and build-system areas. They still do not reconstruct a verifiably complete upstream checkout. In particular, the pair has no Git metadata or exact source commit; it does not include the complete root-level `thirdparty/` tree, the full upstream documentation tree, a root test suite, or the full upstream license/copyright inventory. Some module-local tests and a small `modules/mono/thirdparty/` subset are present; that is not equivalent to the omitted complete upstream trees. A successful ZIP integrity check is not a source-build or dependency-completeness check.

The archive whose `version.py` is present is marked `4.8.0-rc`. Godot 4.8 stable was subsequently published on 10 December 2026. Therefore the supplied source is a release-candidate reference, not the current stable baseline. The archive does not contain enough provenance to establish its exact Git commit or map it to a particular RC tag. Any future upstream build or source-level port must use a fresh, complete, commit-pinned upstream checkout, preferably the 4.8-stable tag, rather than treating these two ZIPs as a buildable checkout.

### 2.1 Architecture comparison: Godot reference versus current MungilEngine

Godot documents a layered architecture: a high-level Scene layer, low-level Servers for rendering/physics/audio, platform Drivers, and shared Core/Main lifecycle. Its scene layer is built on the servers and can be bypassed for specialised high-volume workloads; the RenderingServer uses opaque resource identifiers and owns the rendering-facing API. This is an architectural pattern to learn from, not a requirement to clone Godot's C++ APIs.

| Capability | Godot reference represented by the archives | MungilEngine evidence on current main | Assessment |
|---|---|---|---|
| General-purpose editor and project workflow | Large editor source tree, scene/resource tooling, import/export and platform export integration | React/TypeScript Studio, Compose Android Studio surfaces, asset workshop and prompt workflows | Godot is materially more mature as a general-purpose native editor; Mungil has differentiated prompt-led and mobile authoring workflows |
| Scene graph and lifecycle | Dedicated `scene/` layer with broad node/resource ecosystem | Kotlin `SceneGraph3D`, S3D1 codec, editor `SceneHierarchy`, TypeScript `CanonicalSceneGraphContract` | Mungil has useful primitives, but the editor model, Kotlin graph and cross-target contract are not yet demonstrated as one integrated runtime lifecycle |
| Renderer and graphics services | Dedicated RenderingServer and driver separation, many rendering and platform paths | TypeScript/WebGL2/Three.js plus Android GLES3 primitive/PBR slice, Canvas fallback, render resource contracts | Godot is substantially ahead in renderer breadth and production maturity; Mungil's bounded mobile path is a deliberate scope choice, not equivalent parity |
| Physics and navigation | Dedicated 2D/3D physics servers and mature scene-facing APIs | Deterministic gameplay/collision foundations and 3D navigation/NPC foundations | Mungil remains partial relative to a general-purpose 3D physics/navigation engine |
| Animation | Engine-integrated animation, skeleton, import and scene systems | 43 procedural humanoid profiles, retargeting/playback and GLB export foundations | Meaningful Mungil subsystem, but not full animation-tree, IK, facial and import/runtime parity |
| Audio | Dedicated AudioServer and platform drivers | Bounded WebAudio and Android PCM/spatial mix primitives | Mungil has bounded foundations; full bus/effects/streaming/spatial platform parity is not established |
| Asset/import pipeline | Broad native resource and scene import ecosystem | AssetRegistry, runtime residency manager, validated ZIP/glTF/GLB/OBJ paths and read-only cross-engine importers | Godot is broader; Mungil already has strong bounded intake/security and a useful conversion-report foundation |
| Prompt-to-playable / AI workflow | Not the defining engine workflow represented by these source directories | Game prompt analysis, Multi-Agent production graph, Mungil language/Typed IR/MBIN2 VM, local/offline Tier 0 and AI provider adapters | Mungil's product differentiation; retain and strengthen rather than replacing it with a generic editor |
| Deterministic portable/mobile-first execution | Mature platform engine, but not the same product constraint | Fixed-step and bounded systems, Kotlin/TypeScript/C99/WASM lanes, MBIN2 and explicit API 21 capability constraints | Mungil has a more explicit low-resource/portable product target; cross-target integration and device evidence remain necessary |

**Overall finding:** MungilEngine is behind Godot in conventional general-purpose engine completeness, editor maturity, renderer breadth, native resource/scene lifecycle coverage, physics, audio and platform tooling. It is not simply behind in every product capability: prompt-to-playable generation, the Mungil language/runtime direction, constrained offline authoring and low-entry mobile budgets are distinct strengths. A feature-count comparison would therefore be misleading. The goal is to adopt proven architecture and fill Mungil's integration gaps while retaining its differentiators.

### 2.2 Specific adoption gaps and implementation order

The current repository already contains several pieces that resemble the Godot layering model. The important gaps are integration and ownership, not a lack of more class names.

| Priority | Finding grounded in current source | Required MungilEngine action | Existing canonical workstream |
|---|---|---|---|
| P0 | `SceneHierarchy` is used by Android Studio/editor state; `SceneGraph3D` and S3D1 serialization exist with tests, but current code search did not identify the Kotlin graph as the active GameShell/GLES world-state path | Define an adapter/conformance path from the existing project/scene contracts to the Kotlin runtime graph. Make node create/reparent/transform/delete, enter/exit and save/load transactional and deterministic. Add golden scene fixtures across TypeScript, Kotlin and C99 where supported. Do not add a second scene schema. | Issue #113; existing `CanonicalSceneGraphContract`, `SceneGraph3D`, `SceneSerializationCodec` |
| P0 | Kotlin `RenderResourceRegistry` has generation-safe state transitions and context-loss tests, while `Gles3RenderBackend` also owns private mesh/material arrays and generations; code search surfaced definition/tests but no production consumer of the registry | Either connect the registry as the renderer control-plane authority (backend continues to own real GL objects), or explicitly retire it in favour of one equivalent lifecycle owner. Do not keep two independent GPU handle/state authorities. Prove create → ready → context lost → budgeted restore → release-confirmed transitions on EGL. | Existing `RenderResourceContracts.kt`, `Gles3RenderBackend.kt`, `Gles3RuntimeDriver.kt` and Android GLES tests |
| P1 | Rendering has backend contracts, but scene-facing physics, navigation, animation and audio do not yet form a uniformly integrated server boundary across targets | Introduce narrow typed service interfaces over existing subsystem owners and fixed-step phases. Each service must declare capability, deterministic command/event boundary, budget, cancellation, lifecycle and fallback behavior. Avoid a second physics engine, mixer, scheduler or renderer. | Issue #113; `canonicalContracts.ts`; existing runtime, audio and navigation owners |
| P1 | `projectImporters.ts` already parses a bounded subset of Godot descriptors/scenes, but its conversion report labels `project.godot` as descriptor scaffolding and explicitly omits parent paths, inherited scenes, subresources, external resource resolution, signals, groups, animation tracks and script behavior | Use the supplied source to create small, clearly licensed golden fixtures. Extend read-only metadata/dependency inspection and explicit loss reports first; map only supported scene/resource semantics into current contracts. Never run imported scripts, shaders or plugins or resolve remote dependencies automatically. | Issue #134; Asset Workshop and importers |
| P1 | Current AssetRegistry identity, asset residency and GPU resource lifecycles are different concerns | Keep one durable asset identity owner, one runtime residency owner and one graphics-backend resource owner per target; define typed references between them and atomic staging/rollback. Do not create another global asset registry. | Issue #328; `runtime/assetRegistry.ts`, `assetManager.ts`, `runtime/lifecycle.ts` |
| P2 | Godot's import/editor breadth exceeds current Mungil asset/material workflow, while Mungil's API 21 and low-memory requirements constrain the scope | Prioritise robust glTF dependencies, KTX2 only after a conformant adapter, OBJ/MTL fidelity reports, safe animated-image import and tiered material presets. Add advanced renderer features only behind capability negotiation and target-device benchmarks. | Issue #328; Asset I/O production contract |
| P2 | Editor/plugins and packaging ecosystems are broader in Godot | Stabilise project/scene/resource contracts, migration and undo/redo first; only then expose a versioned Mungil extension/plugin API with explicit permissions and sandboxing. | Master product roadmap and canonical contracts |

### 2.3 Acceptance gates and measurable comparison

Do not judge progress by the number of ported files. A Godot-inspired change is accepted only when it demonstrates all applicable gates:

1. **Ownership:** one canonical owner for scene identity, asset identity, simulation state, audio state and GPU resources; adapters hold platform handles privately.
2. **Correctness:** valid, malformed, boundary, stale-handle, cancellation, context-loss, rollback and migration tests; scene/save round-trip fixtures and deterministic replay.
3. **Integration:** the active editor/gameplay/runtime path consumes the new contract. Definition plus unit tests alone is only “implemented/tested”, not “integrated”.
4. **Portability:** the relevant TypeScript, Kotlin and C99/WASM implementations pass the same supported golden semantics. Unsupported capabilities are explicit.
5. **Performance:** measure the same workload and quality target, recording CPU frame-time p50/p95/p99, GPU frame time where measurable, memory peak/steady state, GC/allocation, asset import time, queue saturation, audio underruns, thermal state and binary/package size.
6. **Hardware:** run the API 21 compatibility path and physical low-entry Android devices (including the project's target device profile); emulator/CI success is not physical-device certification.
7. **Security/provenance:** archive and project import remain read-only by default, bounded, script-free and provenance-preserving; copied upstream code has source commit, SPDX/license, copyright and third-party notices reviewed before use.

Suggested benchmark slices are scene transform propagation at fixed node counts, resource create/release/context-loss recovery, deterministic physics/replay, GLB/glTF import and a representative prompt-to-playable generation. Compare only matching workload, feature set, device, toolchain and visual quality. Do not claim global performance superiority from a single microbenchmark.

### 2.4 Mungil-native innovation agenda

The target is not a smaller Godot clone. Use the reference architecture to strengthen the capabilities that are distinctive to MungilEngine:

1. **Prompt-to-world build graph:** treat prompts, imported scenes and asset metadata as inputs to the existing deterministic production graph. Each proposed edit becomes a typed, reviewable patch with source provenance, dependency impact, resource budget and rollback. AI proposes; schema validation and the authoritative runtime decide what can be applied.
2. **Cross-target determinism lab:** replay the same versioned scene, input, seed and simulation fixtures through TypeScript, Kotlin, C99 and the supported WASM surface. Compare state hashes and explicit numeric tolerances; report unsupported target semantics rather than silently accepting divergence.
3. **Adaptive mobile world scheduler:** derive CPU, memory, GPU, storage, worker and audio budgets from the actual device capability profile and runtime pressure. Schedule asset decoding, AI/NPC planning, navigation and streaming with priority, cancellation and back-pressure. Degrade optional visuals and distant simulation before compromising authoritative gameplay.
4. **Provenance-aware asset intelligence:** reuse the existing AssetRegistry and asset manager to build a dependency graph from hashes, source identifiers, licenses, formats, dimensions and validation reports. Add safe deduplication, lazy byte loading, atomic staged import and explicit conversion-loss reports; do not create another registry.
5. **Reversible creator sessions:** make prompt edits, scene changes, asset replacement, generated code and material changes previewable as transactions with diff, undo/redo, hot reload where supported and deterministic rollback. Keep live simulation state separate from editor draft state.
6. **Evidence-led runtime optimization:** use existing diagnostics to produce per-device scorecards for frame-time percentiles, allocations/GC, memory residency, resource leaks, import latency, queue saturation, audio underruns and thermal degradation. Optimize measured bottlenecks, not source-file count or generic “zero-GC/60-FPS” claims.

These are proposed innovation targets, not claims that the complete systems are already integrated. Each initiative must extend a canonical owner and pass the acceptance gates in section 2.3 before it is marked implemented, integrated, platform-verified or production-verified.

### 2.5 Source adoption and licensing decision

The supplied exports are reference material, not a safe base for a wholesale source merge. The Godot project is MIT-licensed, but MIT attribution must be retained for copied engine code and third-party files retain their own license/copyright obligations. The uploaded pair does not contain the complete upstream copyright inventory needed to clear every potential dependency. Before any source-level port, recover the exact source file from a complete, pinned upstream checkout, inspect its dependency chain and SPDX/copyright coverage, record provenance, and add the required notices. A conceptual reimplementation against Mungil's own contract is preferred when it captures the benefit without importing a large C++ subsystem or changing Mungil's language/runtime boundary.

A full embedded Godot runtime is a separate product decision, not a shortcut for selectively improving MungilEngine. It would add another native runtime, package size, lifecycle and security surface and must be evaluated as an isolated, optional adapter against the existing Android/Web/C99 product goals.

## 3. Archive and source migration findings

Historical archive audits identified duplicated snapshots, unsafe legacy resource managers, old render-loop blocking/simulation-delta defects, duplicate model packages and TTS/audio lifecycle risks. The resulting policy is:

1. Inventory every archive/file with path, type, size, hash, license and provenance.
2. Classify candidates as integrated, superseded, reference-only, rejected or unreviewed.
3. Treat matching hashes as duplicate-content evidence, not proof that provenance and ownership are identical.
4. Port one tested vertical slice at a time through canonical interfaces.
5. Preserve original snapshots until reference, license and regression gates pass.
6. Retire old implementations only after references, builds, tests, migrations and rollback paths are clear.

The two uploaded Godot archives share 472 paths byte-for-byte. The smaller archive is the `core/`, `scene/`, and `servers/` slice; the larger archive is the 4.8.0 release-candidate slice containing `drivers/`, `editor/`, `main/`, `misc/`, `modules/`, and `platform/` (plus the same `core/`). The pair has 8,432 unique paths in total but is not a complete, commit-pinned upstream checkout. It is a source reference, not a production asset library. No wholesale Godot source has been merged into MungilEngine.

Earlier RUN40/RUN41 audits recorded 25 extracted ZIP archives, 2,151 regular files, 980 unique content hashes and 325 duplicate-content groups (1,171 repeated path copies). Those are historical inventory numbers, not a claim about current main tree contents.

## 4. Historical design material consolidated

- The old AIDE mobile project text is treated as legacy architecture reference. Android lifecycle, render thread, storage, network and script execution ideas have been superseded by current Kotlin/Compose and platform-adapter contracts; its old package/file layout is not current implementation.
- The AiStudio RUN5/RUN7 files and long-form T3D architecture/WASM prompt guides were consolidated into the current architecture, technical-contract, product and development documents. Static demo HTML, images and JSON assets remain separate from documentation.
- RUN47–RUN54 research logs contained repository acquisition scripts, safe ZIP extraction utilities, TSV repository manifests, comparison notes, portable-core designs, collision/save specs and broadphase references. Tooling and machine-readable manifests remain in tools/research; overlapping Markdown histories are consolidated here.
- The docs/ai evaluation JSONL files and model catalog are retained as machine-readable test/catalog data; they are not duplicate narrative documents.

## 5. Technical reference catalogue

### Security and uploads
- OWASP CORS Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/CORS_Security_Cheat_Sheet.html
- OWASP CSRF Prevention Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- OWASP File Upload Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
- OWASP Path Traversal Prevention: https://cheatsheetseries.owasp.org/cheatsheets/Path_Traversal_Prevention_Cheat_Sheet.html
- OWASP Web Security Testing Guide: https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/10-Business_Logic/09-Upload_of_Malicious_Files
- OWASP ASVS: https://asvs.owasp.org/
- NIST SSDF SP 800-218: https://csrc.nist.gov/pubs/sp/800/218/final

### Godot architecture and licensing
- Godot architecture overview (Scene, Server, Drivers/Platform, Core and Main): https://docs.godotengine.org/en/stable/engine_details/architecture/godot_architecture_diagram.html
- Godot optimization using Servers (low-level RenderingServer, PhysicsServer and AudioServer APIs): https://docs.godotengine.org/en/stable/tutorials/performance/using_servers.html
- Godot RenderingServer and opaque resource identifiers (RIDs): https://docs.godotengine.org/en/stable/classes/class_renderingserver.html
- Godot 4.8 stable release archive (10 December 2026): https://godotengine.org/download/archive/4.8-stable/
- Godot MIT license: https://godotengine.org/license/
- Godot license compliance and third-party notices: https://docs.godotengine.org/en/stable/about/complying_with_licenses.html
- Upstream per-file copyright/license inventory: https://github.com/godotengine/godot/blob/master/COPYRIGHT.txt

### Graphics and assets
- Godot 4.8 importing 3D scenes: https://docs.godotengine.org/en/4.8/tutorials/assets_pipeline/importing_3d_scenes/index.html
- Khronos glTF 2.0: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Khronos KTX: https://www.khronos.org/ktx/
- OpenGL ES 3.0 specification: https://registry.khronos.org/OpenGL/specs/es/3.0/es_spec_3.0.pdf
- WebGL 2: https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext
- Three.js resource disposal: https://threejs.org/manual/pages/how-to-dispose-of-objects.html
- meshoptimizer: https://github.com/zeux/meshoptimizer

### Android performance and audio
- Android game optimization: https://developer.android.com/games/optimize
- Android slow sessions: https://developer.android.com/topic/performance/issues/slow-session
- Android Adaptive Performance: https://developer.android.com/games/optimize/adpf
- AudioTrack: https://developer.android.com/reference/android/media/AudioTrack
- Android native audio: https://developer.android.com/ndk/guides/audio

### Protocol and interoperability
- Model Context Protocol 2026-07-28 overview: https://blog.modelcontextprotocol.io/posts/2026-07-28/
- MCP TypeScript SDK protocol versions: https://ts.sdk.modelcontextprotocol.io/v2/protocol-versions
- MCP 2026 migration guide: https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28

### Timing and runtime architecture
- Fix Your Timestep: https://gafferongames.com/post/fix_your_timestep/
- Game Programming Patterns: https://gameprogrammingpatterns.com/state.html
- WebAssembly: https://developer.mozilla.org/en-US/docs/WebAssembly
- Web Audio AudioWorklet: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet
- LLVM LibFuzzer: https://llvm.org/docs/LibFuzzer.html
- SLSA: https://slsa.dev/spec/v1.2/

This catalogue is a set of source pointers. It does not imply a dependency, license grant or implementation adoption.
