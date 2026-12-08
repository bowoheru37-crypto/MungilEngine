# MungilEngine Generator and Contract Inventory

Audit baseline: `main` at `5ab312f0fd8ab937490ea023ab28a08f0a7fda04` (8 Dec 2026 UTC). This inventory distinguishes code present on main from open pull-request work. File presence is not proof that a provider is configured or that a production capability has passed end-to-end validation.

## Canonical ownership map

| Domain | Existing canonical owner(s) | Responsibility | Integration rule |
|---|---|---|---|
| Prompt understanding | `conceptIntelligence.ts` | Deterministic prompt signals, ambiguity, conflicts, constraints | Reuse; do not add a second intent classifier |
| Creative intent | `gameSpecV2.ts` | Verbatim prompt preservation, creative soul, rules and constraints | Keep GameSpecV2 as creative source of truth |
| Specialized design prompts | `promptDirector.ts` | Prompt Director system/schema, package validation and production brief | Reuse validated PromptDirectorPackage; never trust raw model JSON |
| Generation transport | `generationContracts.ts` | Provider-neutral request/response schema, limits and policy prompt | Keep as generation transport boundary, not asset registry |
| Prompt/model routing | `aiPromptRouter.ts`, `aiProviderRegistry.ts`, `metaProvider.ts`, `metaMcp.ts`, `mcpRouter.ts`, `lmStudioAdapter.ts`, `lmStudioSdk.ts` | Provider discovery, routing and local/cloud model adapters | Keep network/provider calls outside runtime loops; respect backend auth and quota |
| Game blueprint | `generators.ts`, `multiAgentStudio.ts`, `types.ts` | Existing procedural blueprint, prefab, rule and agent pipeline | Extend through adapters; do not create another blueprint model |
| Adaptive production plan | PR #205: `adaptiveGamePipeline.ts` | Platform/dimension/mode inference, typed asset requests, built-in search and safe external acquisition port | Open draft at audit time; reconcile and merge before depending on it |
| Image generation | `imageForge.ts`, `imageGenerationProviders.ts` | Image prompt/render/provider integration | Reuse existing image providers; validate returned bytes before registration |
| Procedural 2D drawing | `pixelSpriteEngine.ts`, `constructiveDrawing.ts` | Local deterministic 2D drawing and sprite synthesis | Distinguish procedural synthesis from external AI generation |
| Sprite/atlas | `spriteAtlas.ts`, `assetReferences.ts`, `storage.ts` | Sprite atlas metadata, built-in references and inspected asset bytes | Do not assume generated contact sheets have valid frame geometry |
| Asset metadata/bytes | `canonicalContracts.ts`, `storage.ts`, `assetManager.ts` | UnifiedAssetContract, byte inspection, vault, MPAK7 cache and budgets | Single owner for canonical asset metadata and bytes |
| Runtime slot binding | `liveAssetBridge.ts` | LiveGameplaySlotId, slot compatibility, bounded caches and binding persistence | Do not create another slot registry or runtime binding store |
| 2D rendering | Existing rendering modules; PR #206 adds Canvas2D camera/sprite/tilemap capabilities | Render commands, camera, tilemaps and animation playback | PR #206 extends existing adapter; do not introduce a second renderer |
| Animation/movement | `proceduralAnimationLibrary.ts`, `universalMovementSystem.ts`, `gameplayMovementBridge.ts` | Procedural animation and movement state integration | Keep authoritative simulation state separate from visual animation |
| Audio | `audio.ts`, `liveAssetBridge.ts`, `storage.ts` | Audio bus, playback and live BGM/SFX slots | No separate audio mixer; no claim of generated audio until bytes are inspected |
| VFX | `vfxParticles.ts`, `liveAssetBridge.ts` | Particle effects and bounded VFX slot configuration | Reuse existing particle/event path and enforce particle caps |
| Scene/simulation | `engineCore.ts`, `bowoSim.ts`, `types.ts`, `canonicalContracts.ts` | Entity/physics/simulation contracts and runtime state | Planning graph must not become a second authoritative scene graph |
| Typed language/compiler | `mungilLang.ts`, `bytecode.ts`, `mungilWatBackend.ts` | Typed Mungil frontend, Typed IR, MBIN2 Register VM and WAT backend | Keep existing MBIN2 v2 and verifier pipeline |
| Portable low-level core | `portable-core/`, Android VM implementations | C99 bounded core, Android host/runtime adapters | Platform adapters must conform to shared deterministic contracts |
| Asset import/export | `projectImporters.ts`, `zipArchive.ts`, `storage.ts`, `objToGlb.ts`, `gltfPreflight.ts` | Safe project/archive/model import and export | Reuse bounded parsers and path validation; no second extraction pipeline |

## Capability gaps and verification boundaries

1. `PromptDirectorPackage` produces structured prompts and design plans; it does not itself generate every media artifact.
2. Image generation adapters exist. A configured provider and actual returned bytes are required before an image can be marked generated.
3. Procedural sprite/drawing paths exist. A general-purpose sprite-sheet AI generator with authoritative frame extraction is not established by file presence alone.
4. Animation and movement foundations exist. Full cross-modal character identity preservation and automatic retargeting are not established.
5. Audio runtime and BGM/SFX slots exist. This inventory does not establish a complete cloud audio/voice generation provider pipeline.
6. No dedicated first-class video generation provider/asset registration pipeline was identified in the audited `src/engine` inventory. Video must remain an explicit optional capability until one is implemented and verified.
7. External asset acquisition in PR #205 is a bounded provider-neutral port, not proof that trusted network search/download is enabled. The PR explicitly requires backend host allowlists, DNS/IP checks, redirect revalidation, timeouts, archive safety and malware scanning before activation.
8. Existing live slots are limited to the enumerated `LiveGameplaySlotId` values. Voice, animation clips, tilesets, scene maps and marketing art must not be falsely mapped to a slot that does not exist.

## Related open work at audit time

- PR #205 — adaptive game production and asset acquisition planning (draft). This is the closest existing work to prompt-to-production planning and must be reconciled with the new orchestration layer.
- PR #206 — Canvas2D sprite/camera/tilemap rendering extension (open).
- PR #207 — compiler/MBIN2 conformance tests (draft).
- PR #210 — Typed IR verifier hardening (open).
- Issue #113 — canonical engine contracts and deterministic subsystem integration (open).
- Issue #134 — safe cross-engine import and optical-media analysis adapters (open).
- Issue #110 — backend security and production exposure review (open blocker).
- Issue #183 — LM Studio SDK/Zod dependency advisory remediation (open security blocker).

## New orchestration boundary

`gameProductionCompiler.ts` is an orchestration/compilation layer, not a replacement subsystem. It composes:
- ConceptAnalysis + GameSpecV2;
- provider-neutral EngineGenerationRequest;
- validated PromptDirectorPackage;
- typed prompt tasks;
- a bounded planning-only ExecutableAssetGraph;
- canonical UnifiedAssetContract validation before runtime binding.

The graph is not the asset byte store, runtime registry, scene graph, or provider router. Actual acquisition/generation, decoding, hashing, licensing review, storage, runtime binding, compilation, execution and gameplay QA remain owned by existing subsystems.

## Required next integration sequence

1. Complete exact-head validation for PR #205 and PR #211; resolve overlap before merge.
2. Merge the adaptive plan and orchestration only after a single owner is agreed for prompt inference and typed asset requests.
3. Connect graph nodes to actual provider result IDs and inspected asset metadata; never mark planned nodes validated from a prompt response alone.
4. Add graph-to-existing scene/prefab/slot binding adapters only where canonical runtime APIs support them.
5. Add audio event/voice/video contracts only after the corresponding runtime/provider capability is verified.
6. Prove one end-to-end vertical slice with real asset bytes, successful compilation, runtime execution and gameplay acceptance tests.
7. Record exact CI/device evidence; do not make zero-bug or patentability claims.

## Patent/R&D note

Executable Asset Graph, identity consistency and proof-carrying artifacts are engineering hypotheses and possible research directions, not established patentable inventions. Prior-art searches, claim drafting, inventorship review and legal assessment are separate required work.
