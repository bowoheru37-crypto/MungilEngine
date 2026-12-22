# MungilEngine Prompt Template System

## Production workflow standard

All profiles and their downstream generator routes must comply with the [Production-Grade Prompt Generator Standard](PROMPT_GENERATOR_MATURITY_STANDARD.md). A profile being present in this file does not mean its provider adapter or end-to-end output path is complete.

## Purpose

MungilEngine uses a shared, provider-neutral prompt contract so game briefs, production assets and media tasks are specific, consistent and testable. The canonical implementation is `src/engine/promptTemplates.ts`; do not create another prompt framework or provider-specific prompt registry.

The template system is an instruction scaffold, not a model, renderer, asset generator or quality guarantee. It does not replace GameSpec v2, the Prompt Director schema, provider adapters, the adaptive planner, the production compiler or local QA.

## Design rules

1. Preserve the user's original brief and distinctive creative constraints.
2. Explicit user decisions outrank approved project decisions, target contracts and reversible assumptions.
3. Generate only what the selected task needs; do not append every modality's instructions to every prompt.
4. Keep task prompts copy-ready and bounded. Prefer one complete generation and targeted repair over repeated full regeneration.
5. Separate required output from optional ideas. Never invent provider parameters, engine features, formats or completed work.
6. Keep continuity anchors consistent across image, model, animation, VFX, audio and video tasks.
7. Treat model output and imported media as untrusted until local schema, semantic, format, license and runtime checks pass.

## Continuous artwork default

Procedural image and sprite prompts default to continuous geometry/vector or high-resolution antialiased raster output. Coarse pixel-cell quantization, nearest-neighbour enlargement and low-resolution pixel-grid rendering are excluded from the default output contract. A sprite-sheet frame grid describes frame layout only; it does not authorize a pixel grid inside each frame. Renderer-level output validation remains necessary: prompt wording is not proof that the returned bytes meet this contract. The existing sprite owner records `renderingMode` (`continuous` or `pixel-grid`) on rendered and forged assets. Continuous defaults use bounded 256px output, coverage-aware raster primitives and premultiplied-alpha resampling; pixel-grid rendering is retained only for explicit pixel/retro/raycast selection or an explicit mode override. This improves the local procedural raster path but does not certify photorealistic 3D anatomy or provider-returned media.

## Supported prompt profiles

| Profile | Required prompt dimensions |
|---|---|
| `game-design` | Player promise, goal, verbs, core loop, rules, controls, fail/win states, slice and acceptance checks |
| `game-summary` | Three concise bullets covering hook, loop/objective and visual/audio identity |
| `narrative` | Canon-consistent dialogue, lore, haiku and flavor text |
| `image` | Subject/action, silhouette, composition, camera, materials, lighting, palette, background and use |
| `image-edit` | Reference-preserving edits that change only requested details |
| `image-background-removal` | Subject-faithful cutout, clean alpha edges and background-only removal |
| `sprite` | Gameplay view, facing, pivot, frame bounds/grid, scale and identity consistency |
| `texture` | Material, surface scale, UV/tiling intent, texel density and map/export expectations |
| `model3d` | Form, scale/origin, topology/LOD, UV/material zones, rig needs, collision and export |
| `animation` | Subject/action, loop/one-shot, duration/FPS, key poses, anticipation, impact, recovery and root motion |
| `vfx` | Trigger, purpose, origin, trajectory, timing, particle lifetime/count, screen coverage and overdraw |
| `music` / `ambience` | Gameplay role, mood, instrumentation or environment layers, loop/transition and mix |
| `voice` / `sfx` | Character/event intent, language or sonic envelope, duration, priority and mix placement |
| `video` | Shot sequence, subject action, camera, pacing, continuity, aspect ratio, duration and final hold |
| `repair` | Evidence-backed failure, root cause, minimal patch, validation and residual risk |

## Integration points

- `src/engine/promptDirector.ts` uses the shared game-design system contract while retaining its strict JSON schema and local validator.
- `src/engine/gameSpecV2.ts` builds its Creative Guardian policy from the same game-design profile while preserving unusual concepts and respecting safety/platform truth.
- `src/engine/generationContracts.ts` uses the same system policy for provider-neutral artifact generation.
- `server.ts` applies narrative/game-summary profiles to the legacy flavor-text and compact game-summary route, and image/image-edit/background-removal profiles to Gemini image creation and editing.
- `src/engine/mungilMusic.ts` applies music/ambience profiles to Lyria text-to-music and image-to-music requests.
- Android `HybridGamePlanner` uses a bounded, opt-in reviewer prompt; offline Tier-0 GameSpec remains authoritative.
- `src/engine/gameProductionCompiler.ts` compiles Prompt Director assets into image/sprite/texture/3D-model prompts and creates dedicated animation, VFX, audio, voice and optional game-trailer tasks.
- `src/engine/imageGenerationProviders.ts` supports an opt-in `promptProfile` for image, sprite and texture requests. Omitting the profile preserves the original prompt behavior.
- `server.ts` forwards only the supported optional image prompt profiles.
- `src/engine/mungilVideo.ts` builds video prompts with shot progression, temporal continuity and selected duration/resolution/aspect constraints.
- Android `GamePromptAnalyzer` remains a deterministic offline analyzer, not a remote prompt generator; it should not be replaced by an AI dependency.

## Workflow

1. Preserve original prompt, explicit settings and known exclusions.
2. Analyze the brief locally and build GameSpec v2.
3. Generate a strict Prompt Director package; validate it locally.
4. Compile only relevant production tasks with the matching modality profile.
5. Generate/import assets through the configured provider or deterministic offline path.
6. Validate signatures, MIME, dimensions, size, licensing/provenance and engine compatibility.
7. Review and stage changes; require explicit approval before applying or replacing project assets.
8. Run golden prompt, schema, semantic, compiler, gameplay and target-device checks.

## Evaluation

Use a versioned golden corpus with Indonesian and English briefs, supported genres/dimensions, unusual concepts, ambiguity, conflicting constraints, long prompts, prompt-injection strings, low-end Android constraints and provider failures.

Track schema-valid rate, semantic-valid rate, compile rate, playable-slice pass rate, creative-fidelity review, repair count, p50/p95 latency, provider tokens/cost and measured target-device budgets. Compare the same corpus, engine SHA, provider/model, settings and device. Do not claim the template is faster or more accurate until those measurements exist.

## Non-goals and limitations

- A prompt profile does not add an image-to-image, 3D model, voice, animation or video provider that is not implemented.
- A production task is a plan, not proof that media has been generated or imported.
- Provider capability claims must match the live adapter contract and actual response metadata.
- Design budgets are constraints, not measurements.
- Do not store mutable provider model availability or quota as permanent knowledge.

## Verification and limits

The prompt-template contract is covered by `src/engine/promptTemplates.test.ts`, including source-brief preservation, modality-specific output constraints, exact-length fallback behavior and rejection of unsupported task profiles. The connected build workflow also runs the full test suite, TypeScript check, production bundle, failover smoke test, security scan and static analysis.

A valid prompt package or production graph is not itself proof that every external media provider generated an asset. Each provider request, returned media payload, inspection result and runtime binding must be verified independently. The local deterministic game runtime remains the executable fallback when a requested media provider is unavailable.

