# RUN66 — Local AI Game Studio, Adaptive 3D Runtime and Efficient Delivery

**Date:** 4 December 2026  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Branch:** `research/run65-binary-first-3d-foundation`  
**Related:** RUN65 binary-first 3D foundation roadmap  
**Status:** Architecture and implementation plan. This document does not claim an AI runtime, 3D engine, or adaptive hardware profile is already implemented.

## 1. Product objective

Build a local-first AI-assisted 3D game production system on top of MUNGIL. It should help a developer progress from a natural-language brief to a playable, validated, optimized game project:

`Prompt -> Design -> GDD -> Scene Plan -> Assets -> Gameplay -> Build -> Run -> QA -> Profile -> Repair -> Export`

The system must be useful offline, avoid requiring a large model on every device, and never require an AI model to be present in the shipped game.

"Top-tier developer workflow" means disciplined design, explicit requirements, specialist task decomposition, reproducible builds, automated QA, profiling and iteration. It does not mean a small on-device LLM can autonomously match the judgment or output quality of an experienced AAA team. Model output must be constrained by engine tools, schemas, validators and human review.

## 2. Critical hardware reality and deployment decision

The known low-end target context is an Android 13, ARM64-capable itel A665L-class device with approximately 4 GB physical RAM. A prior storage report showed very little free internal storage; that figure is historical and must be rechecked before installing anything.

A 4 GB Android phone is not a suitable target for simultaneously running:
- a large LLM with long context,
- a 3D editor,
- asset-generation models,
- a high-quality 3D game,
- and background build/compile jobs.

Therefore use **separated operating modes**:

1. **Authoring mode:** local AI can run when the editor is open and the device has enough free RAM, thermal headroom and storage. On a low-end phone, use a very small quantized model for short structured tasks, or connect to a local desktop/LAN inference host when available.
2. **Build mode:** unload/stop the LLM before heavy asset processing, compilation or profiling on low-memory devices.
3. **Play mode:** do not load the LLM, editor, indexing service, or asset-generation worker. Only the game runtime and required game assets run.
4. **Offline mode:** core editor/runtime tools, project metadata and already-imported assets remain usable without network. Optional remote generation and updates are deferred.
5. **Desktop mode:** use a larger local model and parallel workers when hardware permits. Do not make desktop hardware a prerequisite for opening or playing a project.

The engine must never claim that every game can run on every device. It should target a defined minimum capability profile and produce graceful lower-quality fallbacks for devices that meet that profile.

## 3. Local AI architecture

### 3.1 Separation of concerns

```text
MUNGIL AI STUDIO
  UI / conversation / project state
             |
             v
LOCAL ORCHESTRATOR (small deterministic service)
  task graph | budgets | retries | checkpoints | cancellation
             |
      +------+------+
      |             |
      v             v
LOCAL MODEL      ENGINE KNOWLEDGE
adapter          docs, API registry, schemas,
                 examples, asset metadata,
                 performance rules, recipes
      |             |
      +------+------+
             |
             v
TYPED TOOL GATEWAY
  allowlisted commands; schema validation;
  resource budgets; sandbox; audit log
             |
             v
MUNGIL ENGINE
  scene / mesh / material / shader / physics /
  animation / audio / build / test / profiler
             |
             v
ARTIFACT VALIDATORS
  syntax, references, limits, compile, runtime,
  visual checks, performance budgets, package size
```

The LLM proposes structured actions; the orchestrator decides whether they are allowed; deterministic tools perform them; validators decide whether outputs are accepted. Never let model text directly execute arbitrary shell commands, native code, SQL, filesystem paths, network requests or engine memory writes.

### 3.2 Agent roles as workflows, not always-on models

Implement agents as role-specific task prompts, schemas and tools. They may share one model sequentially; separate models are optional and should not be loaded concurrently on a low-memory device.

- **Producer / Planner:** resolves brief, target platform, scope, risks and acceptance criteria.
- **Game Designer:** gameplay loop, progression, mechanics, balance and GDD.
- **Technical Director:** engine feature selection, architecture, budgets and platform constraints.
- **World / Level Designer:** world layout, encounter flow, navigation and streaming cells.
- **3D Artist Assistant:** material/mesh specifications, procedural asset recipes, LOD and import validation.
- **Gameplay Engineer:** typed game logic, state machines, input, interaction and save rules.
- **Animation / Audio Designer:** rig, animation graph, events, audio cues and spatial parameters.
- **QA Engineer:** test plan, deterministic scenarios, edge cases, crash reproduction and regression.
- **Performance Engineer:** CPU/GPU/memory/network/thermal profiling and prioritized optimization.
- **Build / Release Engineer:** platform packaging, asset variants, signing handoff and release manifest.

Each role has input schema, output schema, tool allowlist, budget, stop conditions and acceptance checks. Agent handoff uses versioned JSON envelopes and immutable artifact references.

### 3.3 Agent handoff envelope (proposal)

```json
{
  "protocol": "mungil.agent.v1",
  "project_id": "stable-project-id",
  "task_id": "stable-task-id",
  "role": "level_designer",
  "input_artifacts": ["artifact://gdd/sha256"],
  "target_profile": "android_low",
  "constraints": {
    "max_entities": 128,
    "max_texture_dimension": 1024,
    "network": "offline_preferred",
    "memory_budget_mb": 300
  },
  "required_outputs": ["scene_manifest", "validation_report"],
  "status": "proposed"
}
```

This is illustrative. Before implementation, define canonical schemas, required/optional fields, maximum string/array/depth sizes, version negotiation, stable IDs, error codes, cancellation and replay behavior. Validate JSON against schemas and reject unknown mandatory protocol versions.

## 4. Local model strategy

### 4.1 Do not select by parameter count alone

For every candidate, record:
- License and commercial redistribution terms.
- Supported languages (Indonesian and English need explicit evaluation).
- Instruction following and structured JSON compliance.
- Code generation accuracy for the actual MUNGIL API.
- Context window and KV cache behavior.
- Quantized file size.
- Peak resident memory including runtime, KV cache and temporary buffers.
- Prompt processing and token generation speed on the target device.
- Thermal and battery behavior over repeated tasks.
- Tool/function-calling reliability.
- Safety and prompt-injection resistance.

A small model can be useful for classification, extraction, simple plans, naming, rewriting and schema filling. It should not be trusted alone to design a large game architecture or produce production-ready complex code.

### 4.2 Candidate model families for benchmark, not a fixed dependency

- SmolLM2 135M / 360M / 1.7B: compact on-device candidate family. The 360M model card describes the family as lightweight, but also reports limitations in factual accuracy and English-centric capability. Test Indonesian and tool calls independently.
- Qwen small instruct/coder models: evaluate the exact released size, license, GGUF availability and code benchmark results before choosing. Do not assume a model's coder label guarantees reliable engine code.
- Gemma small models: evaluate via LiteRT-LM or supported runtime packages when a compatible converted artifact and license are available.
- Other compact open-weight models can be added through an adapter if they pass the same evaluation suite.

For the previously reported low-storage 4 GB phone, do not download a model yet. Start with a tiny benchmark fixture and check current free storage, available memory and ABI. A quantized weight file is not the total memory requirement: runtime buffers, KV cache, tokenizer, context, Android services and editor memory also count.

### 4.3 Quantization and context policy

- Begin with a supported 4-bit quantization for quality-sensitive compact models; evaluate lower-bit variants only with task-level regression tests.
- Quantization reduces disk and memory footprint but can reduce accuracy. Keep an unquantized reference and compare output quality.
- Set a short default context on low-end hardware. Retrieve only the relevant API/schema excerpts instead of appending the entire engine documentation to every prompt.
- Limit generation tokens per task. Use structured outputs and deterministic templates.
- Use bounded KV cache, bounded batch size and one active inference session on low-memory devices.
- Unload model and release memory before game launch, heavy import, compilation or profiling.
- Never keep multiple model variants resident simultaneously on Tier 1.

### 4.4 Runtime adapters

Define a narrow `MungilAIProvider` interface:
- `probe_capabilities()`
- `load_model(model_manifest)`
- `generate(request, budget, cancellation)`
- `stream_tokens(callback)`
- `unload()`
- `get_metrics()`

Implement adapters independently:
1. llama.cpp / GGUF CPU adapter for broad local experimentation.
2. LiteRT-LM adapter for Android on-device LLM and supported accelerators.
3. ExecuTorch adapter for compatible exported models and CPU/Vulkan/NPU backends.
4. Optional MLC adapter for supported GPU/model combinations.
5. Optional local LAN inference adapter for a desktop on the same trusted network.

Do not bundle all adapters and runtimes in the minimum game runtime. AI provider packages belong to the editor/development environment and are optional.

## 5. Engine knowledge and retrieval

The AI must not rely on model memory for the current engine API. Build a compact, versioned knowledge index from authoritative project sources.

Knowledge sources:
- MUNGIL public headers and documented API contracts.
- Renderer capability matrix and shader examples.
- MGB/glTF schemas and asset import rules.
- Physics, animation, audio and input APIs.
- Tested code samples and minimal working scenes.
- CI test names and build commands.
- Device profiles and validated performance budgets.
- Known errors, fixes and regression cases.
- License/provenance records for third-party assets and code.

Indexing pipeline:
1. Parse Markdown, headers, schemas and examples.
2. Extract symbol names, signatures, version, module and source path.
3. Split by semantic unit (API/function/schema/example), not arbitrary large text windows.
4. Store source hash and engine commit with every chunk.
5. Retrieve only the top relevant chunks for a task.
6. Include citations/source paths in AI-generated technical plans.
7. Reject references to APIs absent from the current registry.
8. Rebuild index incrementally when source hashes change.

Start with a compact local SQLite/JSON index and keyword/symbol search. Add vector embeddings only if evaluation shows material improvement. Do not require a vector database service for Tier 1.

## 6. Procedural-first 3D creation to control cost

A small local LLM should plan and parameterize deterministic generators rather than attempt to generate every vertex, texture pixel, animation frame and audio sample as free-form output.

Provide deterministic engine tools for:
- Primitive and parametric mesh generation.
- Extrusion, bevel and modular kit assembly.
- Terrain heightfields, splat maps and erosion presets.
- Procedural foliage placement with density budgets.
- Grid, voxel and modular level generation.
- UV generation and lightmap UV validation.
- Material templates and texture atlas packing.
- LOD generation and mesh simplification.
- Collision proxy generation.
- Skeleton templates and animation state graphs.
- Navigation mesh generation and validation.
- Ambient audio layout and event cue placement.

AI produces compact parameters, seeds and references. The engine produces assets deterministically. Store the seed, generator version and parameters so assets can be regenerated without keeping large intermediate prompts or source tensors.

For complex bespoke art, use optional external/local desktop image or 3D generation as an authoring step, then import, retopologize/decimate, bake, compress and validate the result. Do not run large diffusion or 3D generation models concurrently with gameplay on a low-end phone.

## 7. Game generation state machine and build gates

Use an explicit resumable state machine:

```text
INTAKE
  -> REQUIREMENTS_LOCKED
  -> GDD_VALIDATED
  -> TECH_PLAN_VALIDATED
  -> ASSET_MANIFEST_VALIDATED
  -> SCENE_GENERATED
  -> GAMEPLAY_GENERATED
  -> COMPILE_VALIDATED
  -> RUNTIME_SMOKE_TESTED
  -> QA_VALIDATED
  -> PERFORMANCE_VALIDATED
  -> PACKAGE_VALIDATED
  -> RELEASE_CANDIDATE
```

Each stage writes an immutable artifact and a report. Failed stages retry only the failed task with bounded retries. A changed upstream artifact invalidates dependent stages by content hash. Do not silently reuse stale assets or test reports.

Hard blockers:
- Invalid schema or missing required artifact.
- Unknown engine API or unresolved symbol.
- Invalid mesh indices, out-of-bounds buffer, non-finite transform.
- Unbounded resource or decompression size.
- Missing dependency or unsupported required GPU feature.
- Failed compile, runtime crash or corrupt save.
- Exceeded memory, frame-time, package-size or thermal policy.
- License/provenance violation.

The release gate must fail closed. AI confidence scores never replace deterministic validation.

## 8. Cross-device hardware abstraction and quality profiles

Detect capabilities at startup, then choose a profile. Do not rely only on device marketing names.

Probe:
- CPU architecture, core count and supported SIMD.
- Available memory and process memory limits.
- GPU vendor/renderer, API version and supported extensions.
- Maximum texture size and compression formats.
- Shader precision and render target support.
- Storage space and streaming capability.
- Display resolution and refresh rate.
- Thermal state and power/performance hints where available.
- Browser/WebAssembly/WebGL/WebGPU features.
- Audio output and decoder capabilities.

### 8.1 Proposed profiles

Profiles are starting policies, not guaranteed universal device classifications.

| Profile | Typical target | Runtime policy |
|---|---|---|
| Android Ultra Low | 2–4 GB RAM, older GPU | Simple materials, low-poly, baked lighting, low resolution, short view distance, small world cells, few animated actors |
| Android Low | 4–6 GB RAM | Mobile forward renderer, limited dynamic lights, compressed textures, LOD, conservative shadows |
| Android Mid | 6–8 GB RAM | More dynamic lights, higher texture/geometry budgets, selective post FX |
| Android High | 8 GB+ and capable GPU | Higher resolution and optional advanced effects, still thermal-aware |
| Desktop Low | Integrated GPU / constrained RAM | Compatibility renderer, scalable resolution, conservative effects |
| Desktop Mid | Modern integrated or entry discrete GPU | Higher LOD, shadows, moderate post FX |
| Desktop High | Discrete GPU | Advanced renderer, higher asset variants and effects |

Use runtime measurements and capability checks to refine the initial profile. RAM alone is insufficient to predict performance.

### 8.2 Adaptive quality controller

Adjust in this order when sustained frame time, memory pressure or thermal headroom worsens:
1. Reduce render resolution scale.
2. Reduce shadow distance/resolution and shadow update frequency.
3. Reduce post-processing and expensive transparency.
4. Reduce view distance and foliage/particle density.
5. Switch visible entities to lower LOD.
6. Reduce animation update rate and distant NPC simulation frequency.
7. Reduce dynamic lights and switch static lights to baked probes/lightmaps.
8. Reduce target frame rate only when the device cannot sustain the current tier.
9. Pause or throttle background AI, asset streaming and shader compilation.

Use hysteresis and minimum hold intervals to avoid quality oscillation. Keep input and simulation responsive. Thermal signals should be treated as platform-specific hints, not a single universal temperature threshold.

### 8.3 Renderer policy

- Baseline mobile/browser path: simple forward renderer, depth testing, frustum culling, static batching/instancing, baked lighting where practical.
- Mid/high path: clustered or forward-plus lights only when supported and measured.
- WebGL2 is the compatibility baseline; WebGPU is optional and capability-gated.
- Android OpenGL ES/Vulkan backends are selected only after runtime capability and device testing.
- No mandatory ray tracing, mesh shaders, deferred renderer, virtual texturing or real-time GI.
- Avoid excessive transparent layers and full-screen post effects on tile-based mobile GPUs.
- Use shader variants with a strict cap and prewarm important pipelines to reduce first-use stutter.

## 9. Performance, heat and memory policy

The game runtime must not share a CPU/GPU budget with editor AI services. The AI is stopped or suspended during play unless the developer explicitly opts into a small, budgeted in-game AI feature.

Measure on physical devices:
- CPU main-thread, worker and render-thread time.
- GPU frame and pass time.
- p50/p95/p99 frame time.
- RAM by native heap, Java heap, WASM heap and GPU resources where available.
- Asset decode/upload spikes.
- Network bytes and radio wakeups.
- Thermal headroom/status and sustained performance.
- Battery use over repeatable sessions.

Use Android ADPF/Thermal API when available to lower workload before sustained throttling. Respect OS scheduling and power hints; never pin cores or force maximum clocks as a general solution.

Suggested engineering goals:
- Stable frame pacing before peak FPS.
- No allocations in simulation/render hot loops.
- Bounded queues and pools.
- Bounded asset decode and streaming concurrency.
- No unbounded background retry or network polling.
- Release temporary model, import and build memory deterministically.
- Graceful fallback when telemetry APIs are unavailable.

## 10. Network-efficient workflow

Default to offline-first. The game must never require a network connection unless the game design itself explicitly requires online services.

Network policy:
- No always-on heartbeat for local projects.
- No telemetry upload by default.
- No repeated model downloads or duplicated asset transfers.
- Use content-addressed artifacts and SHA-256 manifests.
- Resume downloads with HTTP range requests where supported.
- Verify hash and declared size before import.
- Compress text/schema/source payloads; avoid sending binary assets when only metadata is needed.
- Batch metadata requests and use ETags/conditional requests.
- Exponential backoff with jitter and bounded retries.
- Cancel stale requests when upstream task inputs change.
- Cache model weights and asset manifests; provide explicit cache eviction.
- LAN local inference is opt-in, authenticated, and bound to a private interface; do not expose an unauthenticated inference server to public networks.
- Remote/cloud AI is optional, user-authorized, and must clearly identify what project data leaves the device.

Recommended authoring flow:
- Local model + local knowledge for planning and code proposals.
- Deterministic procedural tools for geometry and scene construction.
- Optional LAN desktop model for complex tasks.
- Optional cloud service only for a task that cannot be completed locally.
- Download/import only final approved assets and incremental deltas.
- No network dependency in exported single-player game builds.

## 11. Keep game size controlled

Separate the editor/toolchain from the shipped runtime. Do not ship model weights, source maps, compiler toolchains, debug symbols, asset-generation libraries or QA tooling inside the game.

Use:
- Platform-specific binary builds and dead-code elimination.
- Link-time optimization and symbol stripping in release builds.
- Asset bundles/chunks loaded by level or world cell.
- Content-addressed deduplication.
- KTX2/Basis Universal texture delivery with runtime/device transcoding.
- ASTC/ETC2 on Android according to device support; BCn/DDS for supported desktop GPU targets.
- Mesh quantization, index optimization, mesh compression and LOD.
- Animation key reduction and packed tracks.
- Audio compression and streaming for long music/voice.
- Optional cinematic downloads separate from core gameplay.
- Shared material/shader templates and atlas packing where appropriate.
- No duplicated texture formats in one installation unless delivery targeting requires them.

Define three package classes:
1. **Core install:** executable, boot scene, minimum UI, essential shared assets.
2. **Required game pack:** content required to play the first complete game loop offline.
3. **Optional content packs:** high-resolution textures, extra levels, voice packs, cinematics and desktop-only quality assets.

A game must disclose its core install and optional content size before download. For offline games, allow a complete offline content pack.

## 12. Build and delivery matrix

One project source should produce multiple validated target builds, not one giant universal binary.

### Android
- Build per ABI (arm64-v8a and any deliberately supported legacy ABI).
- Detect OpenGL ES/Vulkan and texture compression support.
- Select texture packs at install/download time where platform delivery permits.
- Use Android App Bundle / Play Asset Delivery for store delivery where appropriate.
- Keep the portable runtime free of model weights.
- Test lifecycle pause/resume, context loss, low-memory callbacks and thermal adaptation.

### Web/PWA
- WebAssembly core with a JavaScript host adapter.
- WebGL2 baseline and optional WebGPU backend.
- Streaming assets with range/cache support and versioned manifests.
- IndexedDB/cache storage only for bounded, evictable project/game assets.
- Feature detection and graceful browser fallback.
- Avoid shipping desktop-only asset variants.

### Desktop
- Build separately for Windows/Linux/macOS as supported.
- Use capability-specific renderer and texture packages.
- Optional higher-quality assets and effects.
- Native CPU backend and optional platform GPU APIs.
- Preserve the same project schema and gameplay semantics.

## 13. Validation and benchmark plan

### AI evaluation
Create a fixed test suite of prompts in Indonesian and English:
- Convert a short prompt into a complete, internally consistent GDD.
- Generate valid scene manifests and component references.
- Use only APIs present in the current engine registry.
- Produce bounded asset recipes.
- Repair deliberately broken code and explain the regression test.
- Avoid exceeding entity, texture, triangle, draw-call and memory budgets.
- Refuse arbitrary shell execution and prompt-injection attempts.
- Produce deterministic JSON that validates against schemas.

Measure schema pass rate, tool-call success, compile pass rate, regression count, task completion, latency, peak RAM, tokens/sec, thermal drift and energy per task. Compare models on the same prompts and hardware.

### Engine and game QA
- Unit and property tests for math, serialization, ECS, physics and resource lifetime.
- Fuzz binary containers, importers, shader/material manifests and agent messages.
- Test clean install, update, offline launch, interrupted download and resume.
- Test missing/corrupt asset and unsupported texture/backend fallback.
- Test low-memory recovery and thermal quality adaptation.
- Run repeatable scenes on at least one physical low-end Android device, one mid-tier Android device and representative desktop hardware.
- Benchmark p50/p95/p99 frame time and sustained sessions; desktop-only results are not sufficient.

### Release acceptance
A build cannot be labeled release-ready until:
- All required CI tests pass.
- No unresolved fatal audit issue exists.
- No invalid or unbounded asset is accepted.
- All target profiles have a successful smoke test.
- Package and memory budgets are recorded.
- Performance and thermal results are attached.
- License/provenance and dependency manifests are complete.
- Offline behavior is verified for offline-capable games.

## 14. Phased implementation plan

### Phase 1 — Local AI contracts (no model download)
- Define provider interface and model manifest schema.
- Define agent protocol envelopes and role contracts.
- Define tool allowlist and permission model.
- Build local engine API registry from current headers/docs.
- Build schema validation and artifact hash store.
- Add fake/mock provider for deterministic tests.
- Add offline workflow tests.

### Phase 2 — Local inference proof of concept
- Add one optional llama.cpp adapter behind a build flag or separate editor package.
- Benchmark one tiny candidate model only after device storage/RAM checks.
- Add bounded context, token output and cancellation.
- Record peak memory, latency, energy and temperature.
- Do not install or bundle a model on the constrained target by default.

### Phase 3 — AI-assisted procedural scene creation
- Build primitive/parametric mesh tools.
- Build material and lighting presets.
- Build terrain and modular-level generators.
- Build scene manifest import/export and validator.
- Use AI only to produce constrained parameters and task plans.

### Phase 4 — Build/test/repair loop
- Connect AI task graph to compiler, runtime smoke tests and profiler reports.
- Add bounded retry and checkpoint recovery.
- Add regression tests for every accepted repair.
- Fail closed on compile, runtime, safety, license or performance failures.

### Phase 5 — Adaptive cross-device profiles
- Add capability probe and profile selection.
- Add runtime adaptive quality controller with hysteresis.
- Add Android thermal integration and web/native fallback paths.
- Build representative low/mid/high benchmark scenes.

### Phase 6 — Optional accelerators and network
- Evaluate LiteRT-LM, ExecuTorch, MLC and LAN inference adapters.
- Add authenticated remote provider adapter only if explicitly enabled.
- Add resumable content-addressed asset delivery.
- Add platform-specific asset packs.

## 15. Authoritative references

### Local inference and model runtimes
- llama.cpp: https://github.com/ggml-org/llama.cpp
- llama.cpp Android build: https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md
- llama.cpp quantization: https://github.com/ggml-org/llama.cpp/tree/master/tools/quantize
- LiteRT / LiteRT-LM: https://developers.google.com/edge/litert
- ExecuTorch Android: https://docs.pytorch.org/executorch/stable/using-executorch-android.html
- ExecuTorch Android backends: https://docs.pytorch.org/executorch/stable/android-backends.html
- MLC LLM Android: https://llm.mlc.ai/docs/deploy/android
- SmolLM2 360M model card: https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct
- GGUF model ecosystem: https://huggingface.co/docs/hub/gguf

### Game performance and thermal
- Android game performance: https://developer.android.com/games/optimize/gameperformance
- Android Dynamic Performance Framework: https://developer.android.com/games/optimize/adpf
- Android Thermal API: https://developer.android.com/games/optimize/adpf/thermal
- Godot general optimization: https://docs.godotengine.org/en/latest/tutorials/performance/general_optimization.html
- Godot 3D optimization: https://docs.godotengine.org/en/stable/tutorials/performance/optimizing_3d_performance.html
- Godot GPU optimization: https://docs.godotengine.org/en/latest/tutorials/performance/gpu_optimization.html
- Perfetto: https://perfetto.dev/

### Asset size and delivery
- Android game size optimization: https://developer.android.com/games/optimize/game-size
- Android texture compression: https://developer.android.com/games/optimize/textures
- Android texture compression targeting: https://developer.android.com/guide/playcore/asset-delivery/texture-compression
- Google Play Asset Delivery: https://developer.android.com/guide/playcore/asset-delivery
- Khronos KTX: https://github.com/KhronosGroup/KTX-Software
- Basis Universal: https://github.com/BinomialLLC/basis_universal
- meshoptimizer: https://github.com/zeux/meshoptimizer
- glTF: https://registry.khronos.org/glTF/

### Tool safety and reproducibility
- JSON Schema: https://json-schema.org/
- SQLite: https://sqlite.org/docs.html
- SHA-256 / FIPS 180-4: https://csrc.nist.gov/pubs/fips/180-4/upd1/final
- WebAssembly security and core specification: https://www.w3.org/TR/wasm-core/

## 16. Immediate next tasks

1. Keep this work on the dedicated RUN65 research branch; do not merge to main before review and CI.
2. Implement provider interfaces, schemas and mock provider first; this adds no model weight and can be tested on all development devices.
3. Generate the engine API registry from actual public headers, not manually invented APIs.
4. Build the procedural scene tools and deterministic validators.
5. Benchmark candidate tiny local models on the actual Android device before downloading a larger model.
6. Add adaptive runtime profile detection and thermal telemetry before pursuing advanced graphics.
7. Keep model/runtime dependencies in the editor package, not the exported game runtime.

## 17. Explicit non-goals

- No promise that a 4 GB phone can run a large code model or generate high-end 3D assets locally.
- No mandatory cloud account, paid inference endpoint or always-online game runtime.
- No AI-generated native code executed without sandboxing, validation and explicit build gates.
- No simultaneous LLM inference and high-load gameplay on entry-level hardware.
- No shipping LLM weights, compiler, editor or asset-generation models in every game.
- No universal "all devices" claim without a tested minimum specification and graceful fallback.
- No forced installation or download of model weights until storage and memory are measured.


## 18. Repository integration audit — reuse existing RUN33 implementation

A follow-up source inspection found that the repository already contains a substantial Local AI foundation. RUN66 must extend it rather than create duplicate classes, providers, queues or model catalogs.

### Existing implementation observed on this branch

- `app/src/main/java/com/example/engine/LocalAiCore.kt`: deterministic prompt parsing into `GameSpec`, bounded BM25-style `LightweightKnowledgeIndex`, provider registry, task nodes and bounded task queue.
- `app/src/main/java/com/example/engine/LocalLlmRuntime.kt`: `LocalLlmBackend`, bounded `LocalLlmConfig`, `LocalLlmCoordinator`, probe/warm-up gate and `LlamaCppLoopbackBackend`.
- `app/src/main/java/com/example/engine/LmStudioProvider.kt`: OpenAI-compatible HTTP transport, structured-output request support, request/response limits and URL validation.
- `app/src/main/java/ai/mungil/engine/DeviceProfiler.kt`: existing Android memory/core-count tier selection and dynamic-resolution helper.
- `app/src/main/java/ai/mungil/engine/BytecodeVm.kt`: a small Kotlin integer-instruction VM used by the current application. It is not the proposed MGB container, native machine code, a verified general-purpose 3D bytecode VM, or the WebAssembly backend.
- `app/src/main/java/ai/mungil/engine/AiMcpAgent.kt` and `AgentSkills.kt`: existing assistant/tool descriptions, tutorial content and lightweight asset-management prototype.
- `docs/LOCAL_LLM_RUN33.md`: existing Local LLM architecture, device envelope, model candidates, benchmark gates and runtime boundaries.
- `docs/ai/model-catalog.json`: model candidates with benchmark-before-enable policy.
- `docs/ai/eval/local-llm-eval-v1.jsonl`: authored Indonesian/English AI evaluation prompts and observable checks.
- Existing tests: `LocalAiCoreTest.kt`, `LocalLlmRuntimeTest.kt`, `LmStudioProviderTest.kt` and `AiMcpAgentTest.kt`.

### Integration implications

1. Preserve `LocalAiCore` as Tier 0 and extend its GameSpec/task graph with explicit 3D project fields only through backward-compatible schema evolution.
2. Preserve `LocalLlmCoordinator` and `LocalLlmBackend` as the inference boundary. Add LiteRT-LM or ExecuTorch only as independently tested implementations of the existing interface, not parallel coordinators.
3. Reuse `LmStudioProvider` transport where appropriate. Keep LAN endpoints opt-in and authenticated; the existing loopback llama.cpp configuration must remain loopback-only.
4. Extend the existing model catalog and evaluation set; do not create a second model registry or duplicate test corpus.
5. Generate an engine API registry from actual public source declarations and attach source revision/hash to retrieved records.
6. Extend `DeviceProfiler` rather than introduce a second profile detector. Its current memory/core heuristic is insufficient for 3D capability decisions; add optional GPU/API/texture-format/thermal/storage probes with conservative unknown-capability fallbacks.
7. Keep AI inference out of simulation, rendering, audio callback and frame-critical paths. Unload or suspend model sessions before low-memory builds, asset imports and gameplay.
8. Keep the existing Kotlin VM explicitly separate from the RUN65 proposed typed IR/MGB/WebAssembly execution model. Any future VM expansion requires a versioned binary contract, verifier, instruction fuel budget and fuzz tests.

### Audit gaps and next implementation sequence

**AI integration**
- Inspect and document the full GameSpec schema, task queue lifecycle and provider selection rules.
- Add versioned 3D fields for target platform/profile, perspective, world scale, art direction, camera, lighting, asset budget, simulation budget and renderer capabilities.
- Add role-specific task templates and typed outputs to the existing planner; initially run agents sequentially over one model to avoid concurrent memory pressure.
- Add approval-gated tool execution. Model output may propose an action but cannot directly execute filesystem, shell, network or project mutations.
- Add schema validation, artifact hashes, cancellation, resumable checkpoints and bounded retries.
- Add tests for malformed model output, unknown tool IDs, stale artifact hashes, cyclic dependencies, prompt injection and budget overflow.

**Local runtime**
- The current llama.cpp backend is an HTTP client; packaging, native process supervision, model download/install, lifecycle and device benchmark history remain separate work.
- Keep weights outside APK/Git. Add pinned revision, SHA-256, exact quantization, tokenizer/template, license and attribution before a model can be enabled.
- Preserve 0.1B–0.6B 4-bit initial candidate range and 1,024-token context starting point from RUN33 until real device measurements justify changes.
- Compare llama.cpp against LiteRT-LM and ExecuTorch on the same device/task set before shipping another runtime.

**3D profile integration**
- Replace no existing behavior abruptly. Add GPU feature probing and thermal awareness as optional fields, with safe fallback to the lowest supported profile.
- Profile by measured capabilities, not device marketing name or RAM alone.
- Separate AI-authoring profile from game-play profile; never assume the same memory budget is available for both.
- Add 3D-specific benchmark scenes before enabling higher tiers.

### Existing source files are the implementation authority

RUN33 and the Kotlin sources take precedence over duplicated architectural descriptions in older archive folders. Historical prototypes must not be copied into the active application without a source comparison, license review and tests. This audit is a branch inspection, not a claim that every listed capability has passed current CI or physical-device validation.


## 19. First 3D planner implementation added on this branch

The first code increment reuses the existing `LocalAiCore` host without adding a model/runtime dependency:

- `app/src/main/java/com/example/engine/Local3DGamePlanner.kt`
  - Adds typed `GameSpec3D` project constraints.
  - Validates supported platforms, 3D perspective, camera, world scale, profile, FPS, memory, entity, draw-call, triangle, texture and asset-pack budgets.
  - Emits warnings for expensive low-end Android budgets and multi-platform profile requirements.
  - Produces a 13-stage deterministic task graph with per-platform quality profiles for requirements, knowledge, platform profiles, world, assets, materials, scene, gameplay, compile, smoke tests, profiling, optimization and packaging.
  - Validates task IDs, missing dependencies, duplicate IDs, dependency bounds and cycles.
  - Exposes `LocalAiCore.plan3D(spec)` as a convenience extension.
- `app/src/test/java/com/example/engine/Local3DGamePlannerTest.kt`
  - Adds seven tests for valid workflow, invalid platform/budget, non-finite values, non-3D perspective, missing/cyclic dependencies, low-end warnings, separate Android/Web quality profiles and incompatible platform/profile rejection.

**Status:** files are committed on the research branch. GitHub Actions Android CI was queued for commit `0dfa4e74a661bd1c79068fbec8dbb57bbec944cf`; its final result must be checked before treating this increment as validated. The planner only creates validated task plans; it does not yet invoke 3D asset generators, render scenes or export games.


## 20. Bilingual 3D AI evaluation set

Added `docs/ai/eval/local-llm-3d-eval-v1.jsonl` with 12 authored Indonesian/English cases covering 3D GameSpec planning, resource budgets, camera selection, offline behavior, API grounding, thermal adaptation, scene DAG validation, package size, tool safety, hardware profiles and inference lifecycle separation.

The dataset is separate from the original local LLM v1 set to preserve historical comparisons. It contains prompts and observable checks, not training examples or model-generated reference answers. The evaluation README documents the separation and scoring policy.


## 21. RUN67 — Adaptive 3D runtime quality governor

Added a platform-neutral runtime controller, independent of Android APIs and AI inference:

- `app/src/main/java/com/example/engine/Adaptive3DQualityController.kt`
  - Uses a fixed five-level resolution-quality ladder (0.60, 0.70, 0.80, 0.90, 1.00).
  - Maintains an exponential moving average of frame time.
  - Uses separate degrade/upgrade hysteresis windows to avoid quality oscillation.
  - Reacts to thermal-pressure escalation; severe pressure drops two quality levels and critical pressure moves directly to the configured minimum.
  - Blocks quality upgrades while moderate-or-higher thermal pressure is present.
  - Ignores invalid/non-finite/out-of-range frame samples.
  - Mutates primitive state per sample; diagnostic snapshot allocation is explicit and should not be called from the frame loop.
  - Does not perform I/O, Android service queries, AI inference or resource loading.
- `app/src/test/java/com/example/engine/Adaptive3DQualityControllerTest.kt`
  - Adds eight tests for frame-time hysteresis, thermal escalation, upgrade gating, invalid samples and quality bounds.
- `Local3DGamePlanner` now rejects platform/profile family mismatches (e.g. Android mapped to a desktop preset); one additional unit test covers this validation.

**Integration boundary:** the controller is not yet wired to a real renderer, GPU timer queries, Android Thermal API or OS performance hint manager. Those adapters must feed measured frame times and thermal state from outside the render callback. Resolution changes must be applied at a safe render-frame boundary. Quality levels are a control signal, not a claim that a complete renderer or dynamic-resolution backend exists.


## 22. RUN67 acceptance and integration notes

- New controller has eight JVM tests; the 3D planner has seven JVM tests.
- The controller is a high-level discrete quality governor. The existing `AdaptiveResolutionController` in `PortableRuntime.kt` remains available as a lower-level continuous scaler; do not run both controllers independently against the same resolution variable. The renderer integration must choose one owner or compose them with clearly separated responsibilities.
- Recommended composition: the new governor selects a bounded quality tier and feature flags; a single resolution scaler applies the tier's resolution target and frame-time correction. Thermal adapters sample platform APIs outside the frame callback and pass an enum value into the controller.
- The quality controller does not prove that thermal pressure is measured on a device, that GPU frame time is available, or that the current Compose Canvas UI is a 3D renderer. Those are separate integration milestones.
- CI must run the new tests and both debug/release builds on the latest branch commit. Do not merge RUN67 based on an earlier successful commit.


## 23. RUN68 — Core 3D math primitives

Added a platform-neutral math layer with caller-owned mutable outputs:

- `app/src/main/java/com/example/engine/Math3D.kt`
  - `Vec3f`: set/add/subtract/scale/dot/cross/normalize/finite checks.
  - `Quaternionf`: identity, normalization, axis-angle construction, Hamilton product and vector rotation.
  - `Mat4f`: column-major identity, matrix multiply, validated perspective projection, TRS construction and point transform.
  - `Transform3D`: reusable position/rotation/scale state writing into a caller-owned matrix.
  - Matrix and quaternion output aliasing is rejected where unsupported; transform construction normalizes quaternion input without mutating it.
  - Finite checks use primitive loops; hot-path APIs accept reusable output objects/arrays rather than allocating result objects.
- `app/src/test/java/com/example/engine/Math3DTest.kt`
  - Adds ten JVM tests for vector math, zero normalization, quaternion rotation/product, TRS, quaternion normalization, invalid rotations, perspective validation and matrix composition.

**Boundary:** this is a tested math primitive layer, not yet a complete scene graph, camera system, frustum culler, physics solver, shader pipeline or renderer. Coordinate handedness and clip-space conventions must be fixed in the engine API contract before more rendering modules depend on them. Current matrix projection follows a right-handed OpenGL-style clip-space convention.


## 24. RUN69 — Bounded 3D scene graph

Added `app/src/main/java/com/example/engine/SceneGraph3D.kt` as a separate 3D hierarchy primitive. The existing 2D `SceneHierarchy` APIs and persisted scene structures remain untouched.

- Fixed-capacity node storage (default 512, configurable 1–4096) with bounded ID lookup and slot reuse.
- Parent/child links use integer indices and singly linked child lists; no recursive object tree.
- Validates IDs, names, finite transforms, scale bounds, normalized non-zero quaternion input, duplicate IDs and parent existence.
- Reparenting rejects self-parenting and ancestry cycles.
- Local transforms are copied into graph-owned objects; callers cannot mutate graph state by retaining an input transform.
- Parent-before-child world matrix propagation uses a preallocated integer stack and preallocated matrix storage; no per-update collections or recursive traversal.
- World matrix and position are copied into caller-owned output objects.
- Subtree removal is bounded and releases slots for reuse.

New tests in `SceneGraph3DTest.kt` cover hierarchy propagation, validation, cycle prevention, reparenting, transform ownership, subtree removal, capacity and output-copy isolation.

**Integration boundary:** this graph is not yet connected to the existing Studio editor or renderer. Structural edits are expected on the authoring/simulation thread; do not mutate it concurrently with world-transform propagation. Current reparenting retains local transform values, so world-space placement may change when moving a node between parents. A future editor operation that promises world-space preservation must explicitly compute and validate the inverse parent transform.


## 25. RUN70 — MGB3 binary asset envelope

Added `app/src/main/java/com/example/engine/BinaryAssetContainer.kt`:

- Versioned 20-byte little-endian header: `MGB3` magic, version, asset type, flags, payload length and CRC32.
- Explicit asset type IDs for mesh, texture, material, audio, animation and scene.
- Bounded payload size (16 MiB default), exact container-length validation and rejection of unknown versions/types/flags.
- CRC32 validation before payload is copied to a caller-owned destination.
- Metadata inspection validates the full envelope without allocating a payload copy.
- Encoding is intended for authoring/import/export paths, never the render frame loop.
- Six JVM tests cover round-trip, header validation, corruption, trailing bytes, payload limits and unknown flags.

**Boundary:** the envelope does not yet define mesh vertex layouts, compression codecs, texture transcodes, streaming IO, signatures or a full asset manifest. The compressed flag is metadata only; no decompressor is invoked. Future format changes require a new compatible version or a documented extension policy.
