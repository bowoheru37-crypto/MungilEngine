# Autonomous Game Production Compiler

## Scope
This additive module compiles a single prompt into existing Mungil contracts and a production dependency graph. It deliberately does not create a second GameSpec, asset byte store, live asset registry, scene runtime, provider router, simulation owner, renderer, audio mixer, or compiler.

## Canonical owners reused
- Creative intent: `GameSpecV2` in `src/engine/gameSpecV2.ts`.
- Deterministic prompt analysis: `analyzeConceptPrompt` in `src/engine/conceptIntelligence.ts`.
- Provider-neutral request/response boundary: `generationContracts.ts`.
- Specialized multimodal design package: `PromptDirectorPackage` in `promptDirector.ts`.
- Runtime asset metadata and mobile budget: `UnifiedAssetContract` in `canonicalContracts.ts`.
- Existing runtime slots and asset bindings: `liveAssetBridge.ts`.
- Actual asset bytes, inspection and cache: `storage.ts`, `assetManager.ts`, and the existing vault/cache.
- Existing sprite, image, audio, model and procedural systems remain authoritative.

## Compiler output
`compileGameProductionRequest` returns:
1. A validated-shape provider-neutral generation request.
2. Existing GameSpecV2 and ConceptAnalysis.
3. Specialized prompt tasks derived from a validated Prompt Director package.
4. An Executable Asset Graph containing planning metadata only.
5. Assumptions, diagnostics and a conservative production status.

Without a Prompt Director package, the compiler emits only a bounded gameplay implementation task. It does not fabricate image/audio/video outputs.

## Executable Asset Graph invariants
- Stable deterministic IDs.
- Bounded node and edge counts.
- No duplicate node IDs or dangling edges.
- Dependency edges are acyclic.
- Promotional artwork has no runtime gameplay slot.
- Planned assets are not considered generated or validated.
- Binding requires a real canonical UnifiedAssetContract and matching class/slot.
- The graph is an index of production relationships, not a replacement for the asset registry or scene graph.

## Execution boundary
This module only compiles and validates structured plans. Provider calls, downloads, decoding, asset registration, scene assembly and code execution remain in their existing capability-mediated subsystems and must be invoked explicitly by their owning orchestrator.

## Status semantics
- `design_ready`: valid planning envelope with no pending generation tasks.
- `assets_pending`: production tasks exist but no evidence says their outputs are registered.
- `blocked`: unsupported target platform or explicit prompt conflict prevents safe compilation.

This status never means playable or complete. Playability requires the existing runtime build and gameplay QA evidence.
