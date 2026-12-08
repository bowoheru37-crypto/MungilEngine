# Unified Game Production Pipeline

## Contract ownership

The pipeline deliberately reuses the existing owners rather than introducing parallel registries or project formats:

- `ConceptIntelligence` owns deterministic prompt interpretation and provenance.
- `AdaptiveGamePlan` owns reversible gameplay, dimension, camera, platform, performance and asset-request proposals.
- `GameSpecV2` remains the creative intent and technical profile contract. Platform options are passed through its existing parser.
- `PromptDirectorPackage` is an optional richer generation proposal. It is validated before use.
- `EngineGenerationRequest` is the normalized provider-neutral generation request.
- `GameProductionCompiler` converts the selected plan into bounded prompt tasks and an `ExecutableAssetGraph`.
- `UnifiedAssetContract` and `LiveAssetBridge` remain the only canonical runtime asset and live-slot binding contracts.
- `GameBlueprint` and `MultiAgentRunResult` retain the selected adaptive plan and compiler result for downstream studio/runtime consumers.

## Data flow

`Prompt -> ConceptIntelligence -> AdaptiveGamePlan -> GameSpecV2 + EngineGenerationRequest -> PromptDirector (optional) / deterministic asset requests -> GameProductionCompiler -> ExecutableAssetGraph -> UnifiedAssetContract validation -> LiveAssetBridge`

The graph is planning metadata, not an independent asset store or runtime scene graph. Only an asset with a real canonical asset contract and a supported live slot can pass `validateProductionAssetBinding`.

## Determinism and validation

- The local concept analyzer and adaptive plan are deterministic and carry a prompt checksum.
- Explicit platform, dimension and camera settings take precedence over inferred defaults.
- Unsupported or contradictory options remain visible diagnostics; they are not silently normalized into a different game.
- Plans are treated as untrusted runtime input. Nested sections, ranges, identifiers, asset formats, slot requests and license requirements are checked before compilation.
- Graph node/edge/task counts and identifiers are bounded; duplicate IDs, invalid node types, invalid slots, invalid asset classes and dangling/cyclic dependencies are rejected.
- Asset search is not download. Download is not inspection. Inspection is not runtime binding.
- Search/download providers are ports only. They remain disabled until a trusted backend implements host allowlists, DNS/IP and redirect revalidation, timeouts, content-signature validation, archive protections, malware scanning and authorization.
- Unknown licenses are never treated as acceptable for commercial use. Imported scripts and shaders are never executed.

## Fidelity and limitations

The compiler produces a design-ready or asset-pending plan. It does not claim that requested image, model, audio, voice or video outputs have been generated or downloaded. Existing live gameplay slots remain the supported runtime binding surface; plan requests without a matching slot remain unbound and must not be represented as active in-game assets.

## Validation

The test suites cover adaptive decisions, platform overrides, prompt provenance, malformed plan rejection, asset-license/signature policy, GameSpec/request parity, graph validation, canonical asset binding and propagation through the multi-agent studio and blueprint.
