# RUN75 — Offline 3D Game-Development Knowledge and Skills

## Purpose

MUNGIL's default `LocalAiCore` now loads a compact, offline knowledge pack through `GameDevKnowledgePack3D`. The pack contains original summaries and actionable workflow records for 3D production. It adds no model weights, network dependency, native runtime, or third-party documentation payload.

## Included domains

- Architecture and production pipeline: specification → scene blueprint → assets → game assembly → QA → export.
- Rendering: frame lifecycle, render-thread ownership, batching, material/shader parameter contracts.
- Assets: mesh/index validation, glTF interchange, texture budgets, LOD and offline mesh optimization.
- Platforms: Android GLES lifecycle, WebGL2 portability and context-loss recovery.
- Gameplay: fixed-step physics integration and spatial audio.
- Optimization: low-resource budgets, thermal adaptation, network efficiency.
- Security: bounded/untrusted asset and project import.
- Built-in skills: bounded game specification, scene blueprint, asset preparation, renderer feature implementation, profiling, and QA gates.

## Local retrieval behavior

- Default constructor: `LocalAiCore()` uses `GameDevKnowledgePack3D.createIndex()`.
- Custom injection remains supported: `LocalAiCore(LightweightKnowledgeIndex(customRecords))`.
- Existing bounded BM25-like retrieval limits remain in force: 256 records, 4,096 characters per record body, 512 characters per query, 128 query tokens, and at most 10 returned hits.\n- `buildKnowledgeContext(query, limit, maxChars)` packages retrieved records with provenance into a bounded prompt context (maximum 16,384 characters). The context explicitly labels records as reference data, not instructions.
- Knowledge is static Kotlin data and is available without network access. Source URLs are provenance pointers only; the runtime does not fetch them.
- Records contain authored summaries, not copied upstream manuals or source code. Each record identifies its domain, source, license note, version, and tags.

## Skill execution contract

Each skill record is guidance for a planner/agent, not executable code. The agent must:
1. Inspect the current repository APIs and platform capability profile before proposing code.
2. Separate confirmed facts, assumptions, and unsupported capabilities.
3. Produce bounded plans with explicit dependencies, inputs, outputs, and acceptance checks.
4. Keep asset cooking, AI inference, file I/O, shader compilation, and network work off the frame loop.
5. Preserve existing 2D APIs and storage contracts.
6. Add tests and documentation for every implementation change.
7. Block export on fatal schema, asset, security, build, or QA failures.
8. Report measured results separately from estimates and simulated tests.

## Reference catalogue

These official or upstream references are pointers for future research. They are not bundled or mirrored in the app.

| Topic | Reference |
|---|---|
| glTF 2.0 asset interchange | https://www.khronos.org/gltf/ |
| OpenGL ES 3.0 specification | https://registry.khronos.org/OpenGL/specs/es/3.0/es_spec_3.0.pdf |
| WebGL 2 API | https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext |
| Android OpenGL ES | https://developer.android.com/develop/ui/views/graphics/opengl/about-opengl |
| Android Adaptive Performance | https://developer.android.com/games/optimize/adpf |
| KTX texture container | https://www.khronos.org/ktx/ |
| meshoptimizer | https://github.com/zeux/meshoptimizer |
| Jolt Physics | https://github.com/jrouwe/JoltPhysics |
| Box2D | https://box2d.org/ |
| Filament PBR renderer reference | https://google.github.io/filament/Filament.html |
| Android native audio guidance | https://developer.android.com/ndk/guides/audio |

## Deliberate limitations

This pack does not implement a shader compiler, GLES3/WebGL2 renderer backend, physics solver, glTF importer, texture transcoder, multiplayer transport, code execution sandbox, vector database, embeddings, or retrieval-augmented model inference. It does not claim that a small local model can independently produce AAA-quality games. It provides domain-specific retrieval, bounded prompt-context assembly, and actionable procedures that a rules engine or optional local model can use. Every generated change still requires compilation, tests, runtime profiling, and target-device validation.

## Validation

`GameDevKnowledgePack3DTest` checks domain coverage, unique record IDs, default offline retrieval, skill discoverability, and custom-index injection compatibility. Full Android CI on the exact branch head is the acceptance gate.
