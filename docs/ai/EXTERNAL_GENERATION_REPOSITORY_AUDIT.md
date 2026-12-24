# External Procedural, Media and Generator Repository Audit

**Audit date:** 22 December 2026  
**Scope:** public GitHub repositories relevant to MungilEngine prompt compilation, procedural construction, image/video/audio generation, geometry, game-runtime interoperability and artifact validation.

This is a **curated engineering shortlist**, not an objective ranking or an assertion that every repository is production-ready for MungilEngine. Stars and recent commit dates are discovery signals only. A repository's source-code license does not automatically cover its model weights, training data, reference assets, hosted API, or generated outputs.

## Ten primary references

| Repository | Observed stars | GitHub source license | Relevant capability | MungilEngine adoption decision |
|---|---:|---|---|---|
| [Godot Engine](https://github.com/godotengine/godot) | 122,659 | MIT | 2D/3D game runtime, scene graph, import and gameplay integration patterns | Use as an interoperability and conformance reference. Do not create a second runtime or duplicate scene system. Build adapters only where the existing GameSpec/Scene/Runtime contracts need a tested bridge. |
| [Blender](https://github.com/blender/blender) | 24,116 | GNU GPL (see upstream `COPYING`) | Professional modeling, sculpting, rigging, UVs, animation, rendering and artist review | Use as an external DCC pipeline/artist-validation target. Keep GPL code isolated; do not copy or link GPL implementation into the MungilEngine core without an explicit licensing decision. |
| [MediaPipe](https://github.com/google-ai-edge/mediapipe) | 38,276 | Apache-2.0 | Face/pose landmarks and cross-platform perception pipelines | Use as an optional caller-side landmark provider. The existing adapter consumes geometric landmarks only; it must not become face identification, identity matching, authentication or biometric-template storage. |
| [Segment Anything 2](https://github.com/facebookresearch/sam2) | 20,406 | Apache-2.0 | Image/video segmentation and object masks | Consider an optional reference-image segmentation adapter for approved asset extraction and foreground/background separation. Validate masks and image provenance; model checkpoints and input data still require their own handling. |
| [Open3D](https://github.com/isl-org/Open3D) | 14,371 | MIT | Point clouds, registration, surface reconstruction and 3D geometry processing | Strong candidate for an optional offline/server-side geometry QA or reconstruction worker. Do not move its C++/Python stack into the Android/Web runtime. Define a small, versioned interchange format and resource caps first. |
| [ComfyUI](https://github.com/Comfy-Org/ComfyUI) | 152,437 | GPL-3.0 | Node-graph workflows for diffusion image and video pipelines | Integrate only as an external/local provider through a versioned workflow/API adapter. Do not embed or copy GPL code into the MungilEngine core. Workflow JSON is provider-specific and is not a replacement for the canonical production DAG. |
| [Wan2.1](https://github.com/Wan-Video/Wan2.1) | 17,777 | Apache-2.0 (repository/model statement) | Text/image-to-video, editing and video-conditioned generation | Evaluate as an optional video provider/worker. Keep model execution off low-memory Android devices; verify each model variant's memory, license, source-image rights, output codec and frame continuity before exposing a capability. |
| [AudioCraft](https://github.com/facebookresearch/audiocraft) | 24,078 | MIT (source code) | MusicGen, AudioGen, EnCodec and audio generation research | Use as an audio-provider architecture reference, not as an automatic commercial model dependency. The MusicGen model card explicitly licenses its weights under CC-BY-NC 4.0, distinct from the MIT code license; do not ship/use those weights for commercial MungilEngine output without separate rights. |
| [Promptfoo](https://github.com/promptfoo/promptfoo) | 28,717 | MIT | Prompt regression, provider comparisons, red-team and CI evaluation | Strong candidate for optional developer/CI tooling after dependency and fixture review. Keep golden prompts and test artifacts anonymized/consented; do not add it to the engine runtime or let evaluator scores substitute for visual/gameplay acceptance. |
| [Khronos glTF Validator](https://github.com/KhronosGroup/glTF-Validator) | 506 | Apache-2.0 | Structural validation of glTF/GLB artifacts | Use as an artifact-validation reference/tool. MungilEngine already has glTF validation coverage; do not add a duplicate validator. Verify actual GLB bytes, parse results, meshes, materials, skins, animations and bounds rather than trusting provider descriptors. |

*Star counts are a snapshot observed from GitHub repository metadata on 22 December 2026; they are not a quality ranking. License labels were checked against GitHub metadata and, where noted, repository license files/readmes.*

## Supplemental prompt and procedural references

- [DSPy](https://github.com/stanfordnlp/dspy) — MIT, observed 39,613 stars, updated 21 December 2026. Useful for metric-driven prompt/program optimization and structured LM evaluation. Adopt the evaluation methodology conceptually or through an optional CI harness; do not embed its Python runtime into the TypeScript, WASM or Android core.
- [OpenAI Procgen Benchmark](https://github.com/openai/procgen) — MIT. Useful as a reference for diverse seeded procedural environments and measuring generalization across generated levels. Adapt the benchmarking concept, not a separate game/runtime stack.
- [Hunyuan3D-2](https://github.com/Tencent-Hunyuan/Hunyuan3D-2) — 16,020 stars; the repository's license file is a Tencent Hunyuan 3D 2.0 Community License, **not a standard permissive MIT/Apache grant**. It contains territory-specific restrictions and additional commercial terms. Keep it as a research/hosted-provider candidate only after legal and model-use review; do not copy its implementation or assume its weights are freely usable in every territory.
- [MPFB2](https://github.com/makehumancommunity/mpfb2) — a Blender humanoid-generation add-on worth inspecting for feature concepts. The audit did not locate a root `LICENSE` or `COPYING` file through the repository contents endpoint; no code reuse is approved until the applicable license and third-party asset terms are independently established.

## Adoption rules for MungilEngine

1. **Preserve canonical owners.** Extend the existing Prompt Director, prompt profile contracts, GameSpec, production DAG/asset graph, provider router, humanoid mesh/rig, camera exporter, asset intake and QA validators. Do not add a second parser, registry, runtime, orchestrator or asset library.
2. **Prefer adapters over code transplantation.** Providers and DCC tools should sit behind existing typed provider/asset boundaries. External workflow JSON, model APIs and file formats must be versioned and validated at ingress.
3. **License source, weights and data separately.** Record the exact repository revision, source license, model-weight license, dataset/source-image conditions, provider terms and output rights for each capability. GPL and special community-license projects remain external until reviewed.
4. **Capability claims follow evidence.** A repository's existence, marketing claims, prompt text or a successful API response does not establish a working generator. Require downloaded bytes, SHA-256, MIME/signature, parser/decoder validation, resource budgets and target-engine import/preview tests.
5. **Keep heavy inference off the mobile core.** Blender, Open3D, ComfyUI, Wan2.1, AudioCraft and large neural models are external/server/desktop candidates. Low-end Android receives compact verified assets and bounded runtime data; it does not inherit Python/PyTorch/CUDA dependencies.
6. **Use privacy-preserving facial geometry.** MediaPipe/SAM2 references must only process user-approved inputs for the stated purpose. Facial landmarks are geometry input, never identity matching or a persistent biometric template. Source images and raw landmarks should be transient unless the user explicitly authorizes retention under a documented policy.
7. **Do not duplicate validation.** Keep the existing GLB/image/audio/video and prompt QA owners. Adopt external validators only as a source of conformance fixtures or optional CI tooling when the current validator demonstrably lacks a required check.

## Explicit non-adoption decisions

- No code from ComfyUI or Blender is copied into the core; use an external process/API boundary because of GPL obligations.
- No AudioCraft/MusicGen weights are bundled for commercial generation under the CC-BY-NC 4.0 model-weight license.
- No Hunyuan3D-2 model or derivative is used in production until territory and commercial terms are reviewed for the deployment jurisdiction and intended use.
- No MPFB2 implementation is reused until its license is located and its third-party assets are audited.
- No SAM2, MediaPipe, Open3D, Wan2.1 or other large model/runtime is added to the Android API 21 application package as a default dependency.
- No provider-specific graph is allowed to replace the canonical MungilEngine production DAG or claim end-to-end generation without artifact-backed tests.

## Verification checklist for any later adoption

- [ ] Record repository URL, exact commit/tag, license file URL and source checksum.
- [ ] Record separate model-weight, dataset, reference-asset and output terms.
- [ ] Confirm current maintenance state, security advisories, dependency footprint and platform compatibility.
- [ ] Document the exact capability gap in the existing MungilEngine owner before adding an adapter.
- [ ] Add bounded request/response schemas, timeouts, retries, cancellation and cost/quota limits.
- [ ] Add golden inputs and real artifact outputs with SHA-256 and structural checks.
- [ ] Test import/round-trip, camera/pose continuity, resource disposal and mobile budgets.
- [ ] Keep unsupported or unverified outputs explicitly marked partial/unsupported; do not silently claim production readiness.

## GenQ selective audit — 24 December 2026

**Reference:** https://github.com/nakutaradanang-hash/GenQ  
**Inspected ref:** `main`, tree `573b9361a3102909ca788c5ad855ec6ba31c3b56`  
**Disposition:** architecture/feature reference only; no source-code transplantation approved.

The inspected root tree contains no `LICENSE` or `COPYING` file. Public availability is not a reuse license. Therefore no GenQ source file is copied or adapted into MungilEngine unless the upstream owner later supplies a license that explicitly permits the intended reuse. This restriction is independent of whether a capability appears useful.

| GenQ source area | Observed responsibility | Existing MungilEngine owner / decision |
|---|---|---|
| `src/engines/localAiBrain.ts`, `localAiRuntime.ts` | Keyword/knowledge-base local assistant and worker runtime | `promptDirector.ts`, `aiPromptRouter.ts`, `aiProviderRegistry.ts`, `qolbuCore.ts`, `offlineGenreGameGenerator.ts`. Do not add a parallel local brain or provider router; compare intent/evaluation fixtures only. |
| `src/engines/localGenerators.ts`, `gameRules.ts` | Local project/game scaffolding and rules | Existing `generators.ts`, `offlineGenreGameGenerator.ts`, `aiGameGenerator.ts`, `gameProductionCompiler.ts` and GameSpec contracts already own this domain. No duplicate generator. |
| `src/engines/scene3DEngine.ts` | Three.js scene construction and rendering | Existing `sceneCompositor.ts`, `glbRuntime.ts`, `runtime/math3d.ts`, `humanoidGenerator.ts` and canonical Scene/Entity contracts. No second scene engine. |
| `src/engines/videoEngine.ts` | Timeline/storyboard-oriented video planning and export helpers | Existing `mungilVideo.ts`, `offlineVideoAnimator.ts`, `sceneCompositor.ts` and media decoders. Compare subtitle/EDL edge-case fixtures only; do not add another timeline runtime. |
| `src/engines/wavEncoder.ts` | Mono/stereo/5.1 PCM WAV writing and spatial mixing | Existing `audio.ts`, `offlineMusicSynth.ts`, `mungilMusic.ts` and Android audio adapters. The reference's WAV header writer overlaps the canonical mono PCM encoder; any future channel-layout extension must be implemented under the existing audio owner with validated RIFF/WAVE extensible fixtures, not copied wholesale. |
| `src/utils/offlineDb.ts`, `modelPackStore.ts` | IndexedDB project/model persistence | Existing `storage.ts`, `runtime/assetRegistry.ts`, project archive and offline queue contracts. Do not create a second database/store. |
| `src/utils/webZip.ts`, `download.ts` | Web-project ZIP import/export | Existing `zipArchive.ts`, `projectImporters.ts`, `projectArchiveExport.ts` and asset staging. No parallel ZIP pipeline. |
| `src/utils/fbxExporter.ts` | Basic ASCII FBX mesh export | No full-fidelity FBX export is currently accepted by the canonical asset contract. The reference exporter is a narrow mesh-only implementation, not evidence of complete FBX material/rig/animation support; no adoption without a license, format conformance tests and explicit fidelity reporting. |
| `src/components/*Studio.tsx`, `src/App.tsx` | Standalone multi-studio application UI | Existing Mungil Workbench and unified Studio panels. Do not transplant the separate app shell, routes, component tree or dependency manifest. |

### Findings and follow-up gates

- The reference's `package.json` identifies a separate React/Vite/Express/Firebase application with its own dependency versions and Bun lockfile. Do not merge its dependency tree or lockfile into MungilEngine.
- Several concepts overlap existing MungilEngine owners. In particular, local project persistence, scene construction, offline generation, media encoding and ZIP handling are not missing modules merely because GenQ has separate files for them.
- No GenQ dependency was installed and no GenQ code was copied. The absence of an upstream license blocks code reuse; feature concepts may still inform independently designed, original implementations under MungilEngine's existing contracts.
- The mesh-only FBX exporter and 5.1 WAV writer are possible future gap candidates, not adopted features. Before implementation, verify the actual canonical format contract, performance budget, API 21 behavior and regression fixtures.
- GenQ's own application build, runtime behavior, security posture, provider access, model rights and output quality were not independently validated by this source-tree inspection. Do not infer production readiness from source presence.

 
## Uploaded GenQ archive review — 25 December 2026

**Artifact:** user-provided `GenQ-main-next.zip`  
**SHA-256:** `10f6e63afa84e8235a31fd5543b8be0e9a31302ce242bcde1cbb93f929acef84`  
**Inspected contents:** 61 files (43 source files); no `LICENSE` or `COPYING` file is present anywhere in the archive.  
**Disposition:** selective design review only. Do not transplant source, package manifests, lockfiles, model metadata or assets without an explicit compatible license and separate model/asset rights review.

The uploaded archive is a follow-up revision of the GenQ/Karsa Studio source described above. Its own implementation report states that full type-check, automated tests and production build were not completed because dependencies were unavailable. Its local inference client sends work to a Web Worker, but that worker calls `createLocalProject()` from `localGenerators.ts`; the inspected path is procedural/spec generation, not neural model inference. `localAiRuntime.ts` contains device tiers, model metadata and resource-governor logic, but the archive does not contain model weights or a verified model inference backend. Treat model names, backend labels and RAM figures as configuration claims until real artifacts and device runs prove them.

| Uploaded GenQ area / finding | Canonical MungilEngine owner | Integration decision |
|---|---|---|
| `localAiMemory.ts`: localStorage generation counters, prompt variants, style weights, user-taught notes, feedback and payload repair | `knowledgeBase.ts`, `creativeVariation.ts`, `entropy.ts`, `projectAnalyzer.ts`, existing schema/asset validators | Do not add a second memory store or repair pipeline. Reuse bounded, provenance-aware knowledge and explicit user-approved learning; generated output must not teach itself without validated evidence or user approval. |
| `localAiBrain.ts` and `semanticSearch.ts`: keyword intent routing and sparse/dense cosine ranking | `promptDirector.ts`, `aiPromptRouter.ts`, `aiProviderRegistry.ts`, `knowledgeBase.ts`, existing task-specific prompt contracts | Treat as prompt/evaluation fixtures only. Do not add another assistant, router, tokenizer or knowledge registry. |
| `localAiRuntime.ts`, `localInferenceClient.ts`, `localInferenceWorker.ts`: device classification, descriptive model catalog and worker dispatch | Existing local generation owners and Android `LocalLlmBackend` / `LocalLlmCoordinator` contract | The worker is an off-main-thread procedural generator, not an LLM runtime. Do not copy the model catalog as evidence of installed models. Continue the actual native inference work through the existing local-model contracts and PR/issue acceptance gates. |
| `gameRules.ts`: namespaced modality seed streams and valid zero seed | `entropy.ts`, `runtime/core.ts`, `generators.ts`, `creativeVariation.ts`, `productionPipelineExecutor.ts` | Preserve the single entropy/variation owners. The review found that `resolveCreativeSeed(0)` was converted to seed `1`; this branch fixes the zero-seed contract and adds regression coverage for zero, uint32 boundaries and invalid locks. |
| `localGenerators.ts`: web/SVG/3D/audio/game procedural specs | Existing `generators.ts`, `offlineGenreGameGenerator.ts`, `studioImagePipeline.ts`, `offlineMusicSynth.ts`, `gameProductionCompiler.ts` | No second multimodal generator. Port only independently designed domain fixtures where an existing acceptance gap is demonstrated. |
| `wavEncoder.ts`: WAV writing and multichannel mixing | Existing `audio.ts`, `offlineMusicSynth.ts`, `mungilMusic.ts` and platform audio adapters | Potential channel-layout gap only. Do not copy; first define supported PCM/channel-mask contract and add RIFF/WAVE extensible fixtures under the existing audio owner. |
| `fbxExporter.ts`: basic ASCII mesh export | Existing asset export/import contracts and GLB pipeline | Not full FBX fidelity. No adoption without format-specific conformance, material/rig/animation scope and license approval. |
| `offlineDb.ts`, `modelPackStore.ts`, `webZip.ts`, studio components and app shell | Existing storage, asset registry, project archive, unified Studio and Workbench | Do not import another persistence layer, archive pipeline, route shell, Firebase setup or dependency tree. |

### Verified follow-up change

- `src/engine/entropy.ts` now preserves every explicit uint32 seed exactly, including zero. Invalid, fractional, negative, non-finite and out-of-range locked seeds use the existing bounded non-repeating entropy allocator.
- `src/game/genreAndLocalAi.test.ts` now covers zero, the uint32 upper boundary, invalid seed fallback and distinct fallback values.
- Existing MungilEngine coverage already tests 20 consecutive same-prompt creative variations, deterministic replay, explicit constraints, and bounded non-repeating entropy. This archive therefore strengthens a targeted seed edge case; it does not justify a second memory or generation engine.

### Remaining evidence gates

- The new regression test must pass in exact-head Web/TypeScript CI; it has not been executed locally in this connector session.
- The GenQ archive's own test/type-check/build claims remain incomplete as stated in its reports.
- Real neural image/audio/video/3D inference, model licensing, artifact provenance, multi-instance persistence, physical low-memory Android profiling and production deployment remain separate gates. No neural inference or production readiness is claimed from this archive.

## Owner authorization and direct GenQ source integration — 25 December 2026

The project owner explicitly confirmed that GenQ is their own Google AI Studio project, developed from MungilEngine, and authorized direct copying and integration of its source code into this canonical repository. This owner authorization supersedes the earlier conservative "no license file / no transplant" disposition for the user-owned GenQ source supplied in the archive. It does not grant rights to third-party dependencies, model weights, external assets or code embedded from other projects; those remain subject to their respective licenses and provenance.

The integration policy is therefore **copy, adapt and merge GenQ-owned implementation where it adds a verified capability; consolidate overlaps into the existing Mungil owner; do not retain parallel GenQ app shells, stores, routers, renderers or generator registries**.

### Directly integrated from GenQ

- The spatial PCM capability from src/engines/wavEncoder.ts is adapted into the canonical src/engine/offlineMusicSynth.ts:
  - interleaved stereo PCM16 WAV output;
  - WAVE_FORMAT_EXTENSIBLE 5.1 PCM with speaker mask 0x3F and channel order FL/FR/FC/LFE/BL/BR;
  - deterministic stereo, binaural-delay and 5.1 upmixing with bounded output size;
  - GenQ's eight deterministic arcade SFX presets (coin, laser, jump, explosion, powerup, hit, select, fanfare) using Mungil's existing mulberry32 and mono WAV encoder rather than introducing another PRNG or WAV pipeline.
- Focused tests are added to src/engine/offlineMusicSynth.test.ts for PCM headers, 5.1 channel mask, bounded output, deterministic replay, seed-sensitive SFX, and malformed channel input.

### GenQ modules retained as source references, not parallel runtime modules

- localAiMemory.ts / localAiBrain.ts / semanticSearch.ts map into the stronger bounded, provenance-aware knowledgeBase.ts, prompt director and router. Their localStorage-only state, keyword brain and cosine helper are not copied as duplicate stores or retrievers.
- localAiRuntime.ts / localInferenceClient.ts / localInferenceWorker.ts map into the existing resource governor and LocalLlmBackend / LocalLlmCoordinator; the GenQ worker path is procedural generation, not verified neural inference.
- gameRules.ts functions overlap existing deterministic entropy, fixed-step simulation, SoA ECS, input buffering, collision and pooled VFX owners; retain only domain test cases or algorithms that prove a gap.
- scene3DEngine.ts and loomisDrawingEngine.ts overlap Mungil's procedural surface, scene compositor, humanoid generator, constructive drawing and eight-direction camera systems. Port only discrete exporter/geometry behavior after exact format and output conformance tests.
- fbxExporter.ts remains a limited ASCII mesh exporter and is not treated as a complete FBX pipeline.
- GenQ's application shell, Firebase setup, Drizzle/IndexedDB stores, archive utilities, dependencies and lockfile are not imported as second copies.

### Validation boundary

The new audio code must pass exact-head Web/TypeScript CI and targeted WAV fixtures before merge. Header tests establish container structure, not perceptual spatial fidelity or playback support on every device. 5.1 playback depends on the target output route; binaural mixing is a lightweight ITD/room-tap approximation, not an HRTF renderer. Real mobile memory/CPU profiling and device playback tests remain required.



## GenQ owner authorization and selective source integration — 25 December 2026

The user explicitly confirmed that GenQ is their own project and authorized direct copying, adaptation, consolidation and merging of its source code into the canonical MungilEngine repository. This authorization supersedes the earlier no-transplant restriction **for source the user owns**. The absence of a GenQ root `LICENSE` is therefore not treated as a prohibition on the owner's own source. It does not grant rights to third-party dependencies, copied snippets, model weights, training data, reference images, fonts, audio or other bundled assets; those remain separately subject to provenance and license checks.

**Current inspected GenQ source:** `nakutaradanang-hash/GenQ`, `main` at `67ce51abe7958827ab47ca881dece2febefe2be1` (25 December 2026).  
**Canonical MungilEngine integration base:** `main` at `426eb213de6f20b71a777761f4159b414db09c4a` (25 December 2026; includes the immediately preceding GenQ audio integration).  
**Integration policy:** merge unique behavior into existing owners; do not transplant GenQ's standalone app shell, package manifest, Bun lockfile, Firebase setup, persistence layer or duplicate engine modules. In particular, do not introduce a second local AI brain, semantic index, prompt router, memory database, generator pipeline, renderer, ZIP layer, WAV writer or FBX implementation.

| GenQ capability | Canonical MungilEngine owner | Integration rule |
|---|---|---|
| `localAiMemory.ts` prompt counters, feedback and output fingerprints | `knowledgeBase.ts`, `creativeVariation.ts`, `entropy.ts`, generation/run journals | Reuse the canonical memory and entropy owners. Learn only from explicit feedback or validated outcomes; never self-train on unverified provider output. |
| `localAiBrain.ts` and `semanticSearch.ts` | `promptDirector.ts`, `aiPromptRouter.ts`, `aiProviderRegistry.ts`, `knowledgeBase.ts` | Transfer task/evaluation fixtures and any missing ranking behavior only after proving a gap; no parallel router or vector store. |
| `localGenerators.ts` | `generators.ts`, `imageForge.ts`, `sceneCompositor.ts`, `offlineMusicSynth.ts`, `gameProductionCompiler.ts` | Keep the existing multimodal task graph and modality-specific generators. Adapt only distinct, tested construction algorithms. |
| `loomisDrawingEngine.ts` PixiJS metadata export | `spriteAtlas.ts` | Adapted `buildPixiSpritesheetManifest` to consume the canonical packed `SpriteAtlas`; frame coordinates are not recalculated and no second atlas packer is introduced. |
| GenQ repeated-prompt variation controls | `creativeVariation.ts`, `entropy.ts`, `productionPipelineExecutor.ts` | The production image task now derives its variation index/salt from the deterministic run-and-task seed for both online provider prompts and offline image forge. Same logical run/resume remains reproducible; fresh run IDs receive new creative seeds. |
| `scene3DEngine.ts`, `videoEngine.ts`, `wavEncoder.ts`, `offlineDb.ts`, `webZip.ts`, `fbxExporter.ts` | Existing scene, media, audio, storage, archive and asset I/O owners | Port only an independently verified missing behavior. Existing canonical owners remain authoritative. |

GenQ's `package.json` and lockfile are not merged. Its dependency tree includes libraries and framework versions that are not automatically compatible with MungilEngine; no Zod or LM Studio SDK dependency is added by this integration. Model metadata and declared RAM figures are not treated as proof of a downloaded model or actual neural inference. The GenQ local worker path that calls procedural `createLocalProject()` remains distinct from the native `LocalLlmBackend` inference path.

The source-level changes are staged on `feat/genq-creative-integration-2026-12-25`. They require exact-head TypeScript tests, production build, and CI before merge. This section records an integration in progress, not a claim that all GenQ source has been merged or that the overall product is production-ready.
