# Production-Grade Prompt Generator Standard

**Status:** normative engineering target; implementation maturity remains evidence-based.  
**Tracking:** [Issue #382](https://github.com/bowoheru37-crypto/MungilEngine/issues/382).  
**Canonical prompt profile implementation:** `src/engine/promptTemplates.ts`.  
**Canonical generation boundary:** `src/engine/generationContracts.ts`.

## 1. Purpose and non-goals

Every prompt generator must behave as a reliable production workflow, not as a string template that merely asks a model for content. The system must preserve user intent, plan work, select a real capability-compatible provider, execute within budgets, validate actual outputs, repair bounded failures and report honest completion.

This standard extends existing owners. It does not authorize a parallel prompt registry, GameSpec, Prompt Director, provider router, adaptive planner, production compiler, asset registry, scene graph, simulation clock or runtime. Existing deterministic offline generation remains available and authoritative for supported local behavior.

A prompt profile, provider catalog entry, target enum, workflow diagram or provider response is not proof that the corresponding end-to-end generator exists.

### Implementation update — 25 December 2026

The following targeted fixes are merged:
- PR #753 passes the canonical creative variation brief into the actual procedural sprite renderer and verifies that different run salts and distinct subject prompts change the renderer input and artifact.
- PR #754 passes the same canonical variation plan, seed, salt and signature into Gemini create-mode requests; edit/remove-background behavior remains outside create-only variation.
- PR #755 extends Indonesian style and camera interpretation, including photorealism, watercolor, pixel art, isometric, orthographic, full-body, and explicit viewpoint/elevation vocabulary, with regression tests.

The PR heads passed Web 22/24/26, CodeQL language analyzers, Dependency Review and Cloud Run smoke checks. These changes close prompt-conditioning gaps but do not prove perceptual diversity, provider quality parity or photorealistic synthesis. The local-fast-raster renderer remains a bounded procedural rasterizer, not a neural diffusion model. A fresh interactive run must receive a new run ID; exact replay of the same logical run remains deterministic by design.

### Deterministic run identity and image-forge regression — 25 December 2026

PR #762 closes a concrete hand-off gap in the existing local Image Forge. The Forge already derived a run salt and used it for concept diversification, but it did not pass that same salt into `ProceduralSpriteDrawingEngine.generate`. The latter therefore allocated another salt when constructing the multi-pass prompt, so repeating an explicit logical run could produce different pixels. The fix passes the original base seed and exact uint32 variation salt through the canonical generator; it disables history-dependent recent-repeat mutation for explicitly identified runs. A new interactive run still receives a fresh non-repeating salt from the existing entropy owner.

Regression coverage verifies:
- Same prompt + seed + salt produces bit-exact RGBA replay, including a non-zero salt.
- Different semantic prompts with pinned seed/salt change actual RGBA output.
- Same prompt and seed with different run salts change actual RGBA output and variation signatures.
- Seed/salt mixing uses explicit uint32 arithmetic for stable cross-runtime behavior.

Exact-head Web/TypeScript CI on commit `94054b03af5621b4103fe52cfabc9082a720dba8` passed Node 22/24/26, configured CodeQL analyzers, and Dependency Review; the Cloud Run image build/smoke passed. A follow-up commit adds direct uint32-mixing assertions and is separately revalidated. Android CI is scope-skipped/cancelled for this web-only change and is not counted as an Android pass.

**Evidence boundary:** pixel inequality proves that two deterministic raster outputs differ; it does not prove meaningful perceptual diversity, realistic anatomy, neural diffusion, premium-provider quality parity, or a playable asset. The local renderer remains a procedural raster fallback. Add image similarity / human-review gates and provider-backed byte-level benchmarks before making any stronger visual-quality claim.

The same run-identity rule also applies to `createForgedSpriteSheetFromPrompt`. If `variationSalt` is omitted, a fresh salt is allocated by the existing `nextForgeSalt()` owner so a new same-prompt request is not pinned to the same baseline; callers can pass `variationSalt: 0` explicitly for reproducible baseline output. Process-history-based `avoidRecentRepeat` is disabled for explicit run identities so a replay cannot change art direction based on previous tasks. The regression test inspects actual RGBA bytes of four-pose sheets, requiring bit-exact replay for the same prompt/seed/salt, unique non-zero default salts for new requests, and deterministic salt-zero replay. It does not yet measure temporal animation smoothness or multi-view character identity.

### Asset identity and cache-key integrity — 25 December 2026

A follow-up in PR #762 makes the Image Forge public asset ID and MPAK7 cache key derive from one shared content identity containing the original semantic prompt, effective run seed, variation signature, art style, output dimensions, transparency mode, render mode and output-affecting camera/style context. The identifier combines two domain-separated 32-bit non-cryptographic checksums (64 bits total); it is not an integrity or security digest. This prevents the known same-seed/salt cross-prompt ID collision without adding a second registry. Regression assertions cover stable IDs for exact replay and distinct IDs across semantic prompts and creative variations.

The change improves identity/provenance integrity; it does not change the renderer's visual capability or establish perceptual quality. Exact-head CI for the follow-up commits is pending and must be reported separately from the earlier passing head.

The sprite-sheet path now uses the same domain-separated identity helper and includes the complete sheet dimensions, frame dimensions/count, pose list, render mode, effective run identity, requested sheet options and a bounded byte-level RGBA checksum. This closes cache-key collisions between otherwise identical sheet prompts rendered at different sizes or output configurations. The byte checksum is a fast non-cryptographic identity input; verified artifact integrity continues to require the SHA-256 byte-verification path in the generation contract.

## 2. Current implementation baseline

The canonical template source currently exposes profiles for:

- Game design and game summary.
- Narrative.
- Image, image edit and background removal.
- Sprite and texture.
- 3D model and animation.
- VFX, music, ambience, voice and SFX.
- Video and repair.

The provider-neutral generation contract currently records source prompt/provenance, seed, intent, explicit targets/modules, hints and platform constraints. It validates request/response descriptors and bounded declared artifact sizes. It does **not** itself execute provider calls, retrieve artifacts, recompute hashes from bytes, parse every media format, cancel provider work or prove a playable build.

The wider workflow already has canonical owners for concept analysis/adapters, GameSpec v2, Prompt Director, adaptive game planning, production compilation, provider registry/router, image/video/music adapters, generator QA and deterministic local fallback. The [operating model](GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md) is the stage map; source and tests determine which edges are actually wired.

## 3. Required production lifecycle

```text
User brief + explicit settings + references
  -> immutable prompt provenance / locale / exclusions
  -> concept analysis, ambiguity and conflict detection
  -> canonical GameSpec / Prompt Director / asset dependency plan
  -> versioned modality prompt compilation
  -> capability- and policy-aware provider/model routing
  -> bounded execution, progress, cancellation and retries
  -> artifact retrieval and byte-level integrity checks
  -> schema + semantic + modality + engine validation
  -> evidence-based targeted repair (bounded)
  -> compile / import / launch / gameplay smoke where applicable
  -> preview, explicit approval, apply and reproducibility report
  -> consented, privacy-safe evaluation feedback
```

Each transition must have an explicit input/output contract, owner, failure result, resource budget, cancellation behavior, tests and observability. The pipeline must preserve successful partial outputs instead of discarding the entire run after one modality fails.

### 3.1 Intake and intent preservation

- Preserve the original prompt verbatim as provenance; keep normalized analysis separate.
- Record locale, user-selected settings, explicit exclusions, reference identifiers and prompt/schema version.
- Distinguish explicit facts, inferred hints, assumptions, ambiguity and contradictions.
- Never let prompt wording grant a tool, provider, network, filesystem, shell, project-write or privileged engine capability.
- Preserve unusual concepts and identity anchors; do not replace them with genre clichés.
- Ask only for a genuinely blocking choice. Otherwise record a minimal reversible assumption.

### 3.2 Planning and task graph

- Reuse GameSpec v2, Prompt Director and the existing production compiler.
- Create dependency-aware tasks with target, modality, expected format, required/optional status, platform, quality tier, budget and acceptance predicate.
- Resolve dependencies before scheduling (e.g. character identity before model/rig/animation; scene layout before environment art; gameplay event before VFX/SFX).
- Negotiate platform/device capabilities and explicitly mark unsupported or unavailable targets.
- Do not schedule every modality for every prompt.

### 3.3 Prompt compilation

Each profile must be versioned and declare modality, task purpose, required/optional inputs, output contract, safety constraints, continuity anchors, negative constraints, provider capability requirements and prompt/token budget.

Compose stable policy instructions separately from untrusted user data. Keep structured request fields separate from free text; never interpolate raw user prompt into privileged system policy. Use one canonical profile per task, with shared reusable fragments only where their ownership is explicit.

Locale-aware processing must not damage names, code, quoted material, user-provided schema keys or exact text intended for generation. Negative prompts and edit-preservation instructions must not contradict positive requirements.

### 3.4 Capability-based provider routing

The routing decision must use tested adapter capabilities, not marketing labels or catalog metadata alone. Consider:

- Modality and exact output format.
- Structured-output/schema support and context/output limits.
- Quality tier and reference-image/audio/video support.
- Offline/privacy constraints and user consent.
- Free-only policy, actual account entitlement, quota and provider-side billing controls.
- Latency, availability, concurrency and regional/network constraints.
- Seed/reproducibility and streaming/cancellation support.
- Safe fallback compatibility.

Never silently route a user to a paid provider when free-only mode is active. Never substitute text for an image, a still image for video, or a descriptor for a real artifact. Show the actual selected provider/model and any fallback to the user.

### 3.5 Execution resilience

- Bound request bytes, response bytes, artifact bytes, aggregate bytes, queue depth, concurrency, wall-clock time, retries and spend.
- Use request IDs and idempotency where supported; record provider operation IDs.
- Propagate cancellation to provider requests and downstream tasks where supported; otherwise stop local work and mark remote cancellation as unconfirmed.
- Retry only transient errors (timeouts, selected 429/5xx/network failures), respect Retry-After and use capped exponential backoff with jitter.
- Do not retry invalid prompts, schema errors, unsupported formats, authorization failures or policy rejection without a corrected request.
- Normalize provider errors without leaking credentials, headers, internal URLs or sensitive payloads.
- Support partial completion and resume only when the provider and artifact lifecycle make it safe.

### 3.5.1 Run-scoped creative variation and reproducibility

A new interactive production request must receive a fresh cryptographically random run ID unless the caller explicitly supplies one. Derive each task's creative seed from that logical run ID plus the stable task identity, target and prompt fingerprint. This makes two fresh runs of the same prompt eligible to explore different valid creative outputs while preserving exact replay when the same explicit run ID is reused. A resumed run must retain the original logical run ID for seed derivation even when its journal/run ID receives a resume suffix. Retries within one task/run must not silently change the seed; retry-specific sampler variation must be an explicit, bounded policy rather than accidental nondeterminism.

Explicit user seeds and locked prompt constraints remain authoritative. Random variation may alter only unlocked design dimensions; it must never mutate character identity anchors, requested camera/projection, style, palette, required asset format, gameplay semantics or explicit exclusions. A different seed is not proof of a different or better image: compare decoded artifact hashes and perceptual/semantic QA, and retain the provider/model, effective seed, prompt/profile version and provenance with each artifact.

### 3.6 Artifact verification

A provider-supplied URL, MIME label, byte count, checksum or `status: validated` is untrusted metadata until verified locally.

For each artifact:
1. Retrieve through a bounded, allow-listed adapter; enforce redirect, timeout, size and content-type policy.
2. Recompute SHA-256 over actual bytes and compare against the declared digest where available.
3. Verify file signature/MIME and decode/parse with the target format parser.
4. Validate dimensions, duration, sample rate, channels, frame count, mesh/rig/material/animation counts or schema limits as applicable.
5. Check provenance/license metadata and malware/unsafe-content policy.
6. Import or compile in an isolated, resource-bounded environment.
7. Store immutable artifact metadata and provenance; never overwrite an approved asset without explicit confirmation.

### 3.7 Target-specific acceptance

| Target | Minimum acceptance beyond transport/schema |
|---|---|
| Game blueprint / GameSpec | Strict schema, semantic consistency, dependency resolution, deterministic local compile and playable runtime checks |
| Character specification | Identity anchors, anatomy/rig constraints, required metadata and consistency with project bible; optional consented facial-landmark reference fitting must be validated as geometry and must not become identity recognition |
| Image | Actual decode, dimensions, color mode/alpha and requested composition/reference checks |
| Sprite | Decode, alpha, frame grid/count, pivot/facing/scale and per-frame bounds |
| Texture | Decode, dimensions, color space, channel semantics, tile seam checks when seamless requested |
| GLB / humanoid | GLB parse, mesh/material/UV, skeleton, skin weights, animation, bounds and engine import checks |
| HUD layout | Strict layout schema, safe bounds, responsive scaling and overlap/accessibility checks |
| Audio / voice / SFX | Decode, codec, duration, sample rate, channel count, clipping/loudness and loop seam where requested |
| Video | Container/decode, duration, dimensions/FPS, frame continuity and subject/scene consistency |
| Mungil source / code artifact | Compiler/verifier acceptance, sandbox execution, capability policy and regression tests |

A modality is only "completed" when its required artifact passes the applicable acceptance predicates. "Generated", "downloaded", "descriptor-valid", "importable" and "playable" are separate statuses.

### 3.8 Bounded repair loop

Repair must be evidence-driven: attach the exact validator/compiler/runtime diagnostic and ask for the smallest change that addresses it. Preserve accepted assets and identity anchors. Cap attempts, tokens, elapsed time and spend. Do not repeatedly regenerate the whole project for a single broken file. On exhaustion, return a partial result with a concise root-cause report and next action.

### 3.9 Playability and human approval

For game output, static code generation is insufficient. Compile, launch in an isolated target-capable runtime, capture build/runtime/console errors, exercise required controls and verify observable goals, win/loss/failure and restart behavior. Visual-quality scores are not equivalent to gameplay correctness; human review remains appropriate for subjective art direction and destructive changes.

Stage changes in the canonical project/asset owners. Preview diffs and require explicit approval before replacing user files or changing project settings. Preserve rollback and reproducibility metadata.

## 4. Evaluation and release gates

Maintain a versioned, leakage-controlled golden corpus covering Indonesian and English; every modality; short/long and ambiguous briefs; unusual creative constraints; conflicting requirements; references; injection attempts; unsupported targets; provider outage/429/timeouts; cancellation; partial artifacts; malformed/truncated files; and low-end device constraints.

Score dimensions separately:

- Intent and constraint fidelity.
- Prompt/schema validity.
- Artifact byte integrity and format validity.
- Cross-asset identity/continuity.
- Build health and runtime stability.
- Gameplay completeness and control correctness.
- Visual/audio quality (human or calibrated evaluator; never presented as objective truth without validation).
- Safety, privacy, licensing and provenance.
- Latency, token/cost, retry rate and reproducibility.

CI must run deterministic offline and mocked-provider tests without secrets. Live provider evaluations are opt-in, quota-aware and clearly separated from CI. Prompt/profile changes require before/after regression reports; optimization must improve a defined metric without violating hard constraints.

## 5. Maturity vocabulary

| Status | Meaning |
|---|---|
| Planned | Contract or design only; no working implementation claimed |
| Template-only | Prompt profile exists; provider execution is not proven |
| Adapter-integrated | Real provider adapter is connected and mocked integration tests pass |
| Artifact-validated | Retrieved bytes are hashed, parsed and pass modality checks |
| Engine-integrated | Artifact imports/compiles through canonical engine owner |
| Runtime-verified | Generated result launches and required interaction smoke passes |
| Production-accepted | Security, quality, resource, platform and deployment evidence all pass |

Never promote a target by inference from another target or from a shared contract.

## 6. Open-source reference assessment

These projects are references for specific engineering properties, not wholesale dependencies. Pin the reviewed commit and license before copying code.

| Project | License / strengths | Adoptable lesson | Boundary |
|---|---|---|---|
| [OpenGame](https://github.com/silentlamp/opengame) | Verify exact repository license before code reuse. Game-specific prompt-to-playable agent, reusable template/debug skills, headless execution and build-health/visual-usability/intent-alignment evaluation. | Most relevant reference for template selection, cross-file repair and gameplay-grounded evaluation. | Treat as research/architecture reference until license, model weights, agent runtime and provider dependencies are audited. |
| [DSPy](https://github.com/stanfordnlp/dspy) | MIT. Typed composable LM programs and metric-driven prompt optimization, including GEPA. | Define metrics and optimize multi-stage prompt programs against held-out examples. | Python research/optimization harness only; do not add its runtime to TypeScript/Android core. |
| [Promptfoo](https://github.com/promptfoo/promptfoo) | MIT. Provider/model comparisons, automated evals, red teaming and CI. | Strong candidate for optional developer/CI evaluation harness and adversarial prompt testing. | Audit dependency size, local data handling and provider requirements; no runtime dependency. |
| [Langfuse](https://github.com/langfuse/langfuse) | Core MIT; `ee/` folders have separate terms. Prompt versioning, tracing and evaluation. | Prompt version metadata and trace/evaluation model. | Start with bounded privacy-safe internal telemetry; optional self-host integration only after privacy/security review. |
| [ComfyUI](https://github.com/Comfy-Org/ComfyUI) | GPL-3.0. Mature graph-based multimodal execution, reusable workflows and reproducible workflow JSON. | Optional external/local image/video/audio/3D workflow adapter and persisted workflow provenance. | GPL copyleft requires explicit legal review before code incorporation; model weights have separate terms. |
| [Guidance](https://github.com/guidance-ai/guidance) | MIT. Constrained structured generation and controlled flow. | Constrained-output and grammar-guided generation patterns. | Design reference; avoid a Python runtime dependency in engine core. |

OpenGame's published benchmark emphasizes build health, visual usability and intent alignment, directly addressing the gap between plausible generated code and a playable game. Its model/weights and exact code license must be checked independently. DSPy and Promptfoo supply complementary optimization and regression-testing ideas; neither replaces Mungil's canonical contracts or runtime.

"Free/open source" describes code access and license, not free hosted inference. Model weights, datasets, custom nodes, generated media, API use and provider account terms require separate review. Do not vendor code or weights merely because the repository is public.

## 7. MungilEngine adoption sequence

1. **Inventory first:** map every UI generator entry point -> API route -> prompt builder -> provider adapter -> artifact validator -> engine owner -> tests/docs. Record duplicates, dead paths and unsupported claims.
2. **Close contract gaps:** add profile metadata/versioning, artifact-byte verification, normalized provider errors, cancellation/idempotency and target-specific validators using existing contracts.
3. **Instrument and evaluate:** establish the golden corpus and baseline metrics; run Promptfoo/DSPy as optional developer tools only after a reproducible comparison justifies them.
4. **Harden game workflow:** add bounded repair and isolated compile/launch/interaction smoke to the existing game production pipeline.
5. **Expand modality by modality:** image/sprite/texture, GLB/character/animation, audio/voice/SFX, video and HUD each need their own real artifact acceptance.
6. **Cross-platform conformance:** prove Web, Android and portable runtime behavior independently; no unsupported parity claims.
7. **Promote maturity only with evidence:** update the live roadmap and issue checklists from exact-head test and acceptance results.

## 8. Related canonical documents

- [Prompt Template System](PROMPT_TEMPLATE_SYSTEM.md) — profile catalogue and integration map.
- [Game Prompt Workflow Operating Model](GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md) — stage ownership and prompt-to-playable flow.
- [Game Prompt Generation Playbook](GAME_PROMPT_GENERATION_PLAYBOOK.md) — advisory creative-design principles; this standard remains the sole normative lifecycle and acceptance owner.
- [Mungil AI Development Center](MUNGIL_AI_DEVELOPMENT_CENTER.md) — provider capabilities, free-only policy and credential boundaries.
- [AI evaluation corpus](eval/README.md) — versioned local fixtures.
- [Issue #382](https://github.com/bowoheru37-crypto/MungilEngine/issues/382) — implementation workstream and acceptance checklist.

## 7. Procedural workflow maturity

Prompt quality depends on the procedure that turns user intent into accepted output. Follow [Procedural Workflow Reference and Adoption Standard](PROCEDURAL_WORKFLOW_REFERENCE_ADOPTION.md) for the source audit, open-source reference decisions, DAG contract, retries, idempotency, checkpoint/resume, human approval, telemetry and staged adoption plan.

Do not describe the current in-memory Multi-Agent Studio event bus as durable orchestration. Durable replay, safe resume, task cancellation, retry guarantees and exactly-once external effects require explicit persistence/adapter semantics and fault-injection evidence. The Temporal, LangGraph.js, Lightflow and OpenWOP references are design inputs with runtime/license boundaries, not dependencies already integrated into MungilEngine.

A QA gate must consume the actual post-repair scene/build/runtime measurement. Mutating an estimate or pass flag is not optimization and must never count as successful repair. Procedural maturity is tracked separately from modality maturity in [Issue #386](https://github.com/bowoheru37-crypto/MungilEngine/issues/386).



## 10. Verified-format wording correction — 22 December 2026

Prompt profile output contracts distinguish the generic `EngineGenerationArtifact` byte contract from dedicated modality routes. The generic enum declares PNG, WebP, SVG, GLB, WAV, OGG, MPAK7, JSON and Mungil source; MPAK7 remains rejected until a verified package signature exists. It does not accept JPEG, MP3, MP4 or WebM descriptors.

Dedicated routes have narrower checks:
- `imageGenerationProviders.ts` accepts PNG/JPEG/WebP and checks MIME/signature, byte length, SHA-256 and bounded dimensions. JPEG uses marker-based dimension inspection; this is not full pixel decoding or visual QA.
- `inspectAudioContainerBytes` accepts WAV/OGG with structural checks and MP3/audio-MP4/AAC with MIME/signature/size checks. MP3/AAC are not fully decoded by that gate.
- `inspectVideoContainerBytes` accepts MP4/WebM with MIME/signature/size checks only. It does not demux/decode frames, prove duration/continuity or validate playback.
- PNG/WebP/WAV/OGG generic inspection is bounded structural validation, not full pixel/codec decode or perceptual acceptance. GLB preflight is not complete topology, UV, skinning, animation, material or runtime-import review.

The canonical profile version is `2026.12.2`. Offline regression tests assert that profile prompts describe the correct route-specific boundary and do not overstate what the validators prove.
