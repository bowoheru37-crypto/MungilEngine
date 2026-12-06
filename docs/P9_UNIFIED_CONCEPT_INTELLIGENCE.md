# P9 — Unified Game & Character Concept Intelligence

**Status:** P9.1 deterministic analysis and P9.2 explicit generation adapters are implemented; semantic enrichment, character rig contracts and backend request integration remain staged.
**Source of truth:** `src/engine/conceptIntelligence.ts`

## Goals

Turn the Game / Character Concept Prompt from a free-text field into a versioned, inspectable, deterministic concept-analysis contract. Preserve the bounded raw prompt verbatim and mark truncation, normalize a separate working copy, classify intent, extract only explicit signals, record constraints, and report ambiguity/conflicts/missing information rather than silently guessing.

## Implemented in this slice

- Versioned `ConceptAnalysis` output with stable checksum.
- Indonesian/English heuristic classification for game, character and hybrid intent.
- Signal extraction for game systems, character types, genres, visual styles and mechanics.
- Explicit platform, dimension, offline/online and FPS constraint extraction.
- Prompt length bound (4,000 characters), Unicode NFKC normalization and whitespace normalization.
- Completeness/quality indicators and explicit ambiguity/conflict/missing-information lists.
- Unit tests for positive, negative, conflicting, empty and boundary inputs.

This is a deterministic offline heuristic, **not** an LLM and not a claim of semantic understanding beyond its tested lexicon. The versioned adapter can attach a concept draft to `GameSpecV2.customDimensions` without rewriting canonical fields; the existing GameSpecV2 generation path remains authoritative until compatibility tests are completed.

## P9.2 — Versioned generation adapters (2026-12-06)

- Added `ConceptGenerationDraft` as a versioned adapter output containing the bounded source prompt, source checksum, intent, game-spec hints, explicit `GenerationContext` hints, humanoid options, conflicts, ambiguities, missing information and warnings.
- `applyConceptDraftToGenerationContext` merges only explicitly supported values. Conflicting dimensions, multiple movement skills, multiple behaviors or ambiguous body/style/quality hints do not overwrite existing settings.
- `toHumanoidGenerationOptions` preserves the prompt and seed while applying only explicit art-style, body-type and quality-tier hints. `HumanoidGeneratorPanel` now offers an explicit **Apply Studio concept** action; it never changes the generator silently.
- `GeneratorStudioPanel` offers an explicit action to apply compatible context hints. `attachConceptDraftToGameSpec` stores provenance under `customDimensions.mungilConceptDraft` while preserving the original prompt and existing custom dimensions.
- `toConceptAssetRequestHints` prepares a provenance-preserving asset-request projection. It is not yet sent to the server; the backend request schema is unchanged until compatibility tests are added.
- Adapter tests cover positive mapping, no-inference behavior, conflict preservation, GameSpec metadata preservation, humanoid request mapping and asset-request hints. The concept analyzer also avoids treating `60 fps` frame-rate notation as a shooter genre.

## P9.3 — Canonical generation boundary foundation (6 December 2026)

A provider-neutral generation boundary now exists in `src/engine/generationContracts.ts` and is connected to the existing P9 draft through `toEngineGenerationRequest` in `conceptAdapters.ts`.

- Carries the bounded source prompt, source checksum, truncation state, deterministic seed, intent, explicit output targets, explicit execution modules, and platform/dimension/offline/FPS constraints.
- Enumerates game blueprint, character, sprite, image, GLB, humanoid model, HUD layout and audiovisual as request targets. Listing a target does not claim its backend is implemented or available.
- Separates requested outputs from execution modules (AI, mechanics, logic, process and algorithms). Prompt text cannot silently enable a module or target.
- Rejects unknown fields, invalid schema versions, duplicate/unknown targets, unsupported modules, invalid seeds, excessive Unicode prompt length, malformed constraints and oversized serialized requests.
- Produces a static system policy separately from a JSON user payload. User prompt text is not interpolated into the system policy and is explicitly treated as untrusted data.
- Defines bounded output/entity/bone/animation/texture/audio budgets and validates response provenance, artifact IDs, target/format compatibility, SHA-256 shape, aggregate output size, and completed-vs-missing target consistency.

This is a tested contract/compiler foundation, not an end-to-end generator, model inference service, GLB/image/audio renderer, HUD builder or runtime orchestration implementation. Backend-specific adapters, cancellation, integration and cross-platform conformance remain required. Response validation checks descriptors and declared sizes; it does not fetch files, verify that hashes match bytes, or establish artifact authenticity.

## Next P9 slices

1. Expand multilingual lexicons and add confidence-calibrated entity extraction.
2. Add explicit character identity/anatomy/rig/animation contracts.
3. Add game design contracts for core loop, progression, world, encounter and platform budgets.
4. Add a constraint dependency graph, conflict resolution policies and explainable repair suggestions.
5. Add provider-neutral optional LLM enrichment with offline deterministic fallback, timeouts, cancellation and output validation.
6. Integrate concept provenance into backend asset requests only after request-schema compatibility tests.
7. Add a golden prompt corpus, regression benchmark, provenance and documentation.

## Cross-platform architecture decision record

**Decision:** one canonical domain contract and portable simulation source where feasible; native adapters remain platform-specific. Do not equate "one source code" with one binary, one renderer or identical SDK access.

- TypeScript remains the current Web/Studio implementation.
- Kotlin remains the Android host/runtime integration until a measured migration proves safe.
- Portable C99 remains the low-footprint deterministic core candidate; WASM is a compilation target for the browser, not a second hand-maintained engine.
- Native platform adapters own windowing, input, lifecycle, audio and graphics context.
- Renderer backends implement one backend-neutral scene/material/render contract. WebGL2/GLES3 are compatibility targets; WebGPU/Vulkan remain capability-gated.
- Desktop can reuse the portable core and shared contracts, with a native host adapter.
- Console support requires licensed SDKs, platform-specific toolchains, certification and vendor-approved integration; public SDL platform lists or a shared source tree do not prove console shipping support.

### Framework evaluation

| Option | Strength | Limitation for this repository | Decision |
|---|---|---|---|
| Kotlin Multiplatform + Compose Multiplatform | Shared Kotlin domain/UI across Android, iOS and desktop; Web target available | Compose Web/Wasm is Beta; current Studio is TypeScript/React and current engine has C99 core | Evaluate for gradual app-layer reuse; no wholesale rewrite |
| SDL3 | Native window/input/audio portability and broad platform ports | Console ports may require NDA forks/SDK access; does not unify app UI or game domain by itself | Candidate native platform adapter, not engine rewrite |
| Flutter | Broad mobile/desktop/web application deployment | Adds a parallel UI/application stack; weak reason to replace current React Studio and engine runtime | Do not adopt absent product-specific need |
| Tauri | Lightweight desktop shell around web UI | Does not solve console or engine runtime portability; mobile support and plugin maturity require separate validation | Optional desktop packaging candidate |
| TypeScript + WASM + C99 | Reuses current Web Studio and compact portable core | Current WASM ABI/runtime scope is limited; Android/desktop integration still requires adapters | Preferred incremental unification path |

### Required proof before any migration

- One canonical versioned schema for project, scene, input commands, simulation snapshots, assets and saves.
- Conformance tests shared across TypeScript, Kotlin, C99 and WASM adapters.
- Golden deterministic replay fixtures and serialization round-trips.
- Capability probes and explicit unsupported-feature behavior.
- Benchmarks on low-end Android, desktop and browsers before selecting implementation.
- Console-specific adapter only after access to vendor SDK, hardware/devkit and licensing.

## Official references

- Kotlin Multiplatform: https://kotlinlang.org/multiplatform/
- Kotlin platform stability: https://kotlinlang.org/docs/multiplatform/supported-platforms.html
- Compose Multiplatform: https://www.jetbrains.com/compose-multiplatform/
- SDL3 platform matrix: https://github.com/libsdl-org/SDL/blob/main/docs/README-platforms.md
- Flutter supported platforms: https://docs.flutter.dev/reference/supported-platforms
- Tauri v2 platform support: https://v2.tauri.app/start/
- MDN WebAssembly: https://developer.mozilla.org/en-US/docs/WebAssembly
- MDN WebGL best practices: https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices

Review date: 6 December 2026. Re-check platform stability and vendor SDK conditions before implementation.
