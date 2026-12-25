# Game Prompt-to-Playable Workflow — Operating Model

**Scope:** MungilEngine prompt generation, ChatGPT-assisted game design, Prompt Director, adaptive planning, production blueprint, asset generation and local QA.  
**Canonical skill:** [MungilEngine Game Prompt Workflow Skill](../../.agents/skills/mungilengine-game-prompts/SKILL.md)  
**Creative-design guidance:** [Game Prompt Generation Playbook](GAME_PROMPT_GENERATION_PLAYBOOK.md)  
**Normative quality and release contract:** [Production-Grade Prompt Generator Standard](PROMPT_GENERATOR_MATURITY_STANDARD.md)

## Production acceptance standard

The full mandatory lifecycle, artifact verification rules, provider routing requirements, bounded repair loop and maturity vocabulary are defined in the [Production-Grade Prompt Generator Standard](PROMPT_GENERATOR_MATURITY_STANDARD.md). This operating model remains the canonical stage-ownership map; do not duplicate the detailed acceptance specification here.

## 1. Objective

Convert a user's creative brief into a small, playable, testable game slice with minimal rework. The system should be fast and practical by using the existing MungilEngine pipeline, not by introducing another AI orchestrator or parallel schema.

The quality order is:
1. Creative fidelity and explicit user constraints.
2. Playable mechanics and deterministic acceptance checks.
3. Engine/schema/platform compatibility.
4. Asset consistency and provenance.
5. Performance, latency, provider cost and iteration speed.

A longer prompt, larger model, more agents or more assets is not automatically better.

## 2. Current canonical pipeline

```text
User brief
  -> preserve original prompt + explicit settings
  -> local concept analysis / ambiguity detection
  -> GameSpec v2 (creative intent + technical reality)
  -> Prompt Director (validated production package)
  -> adaptive game plan (platform / dimension / camera / gameplay / assets)
  -> deterministic Forge / multi-agent production
  -> executable asset graph + production compiler
  -> asset generation or safe import
  -> local generator QA + gameplay acceptance checks
  -> user review / apply / save approved learning
```

This diagram describes the intended composition of existing owners. Verify each integration edge in current code before claiming it is fully wired. A document or provider package alone does not prove a compiled, playable build.

## 3. Single-owner map

| Contract / stage | Canonical owner |
|---|---|
| Creative intent and GameSpec v2 | `src/engine/gameSpecV2.ts` |
| Prompt Director system prompt and JSON schema | `src/engine/promptDirector.ts` |
| Adaptive genre/platform/camera/assets plan | `src/engine/adaptiveGamePipeline.ts` |
| Seeded blueprint generation | `src/engine/generators.ts` |
| Multi-agent production stages | `src/engine/multiAgentStudio.ts` |
| Asset graph and production compiler | `src/engine/gameProductionCompiler.ts` |
| Golden prompts and local generator QA | `src/engine/generatorQa.ts` |
| Provider registry/routing | Existing `aiProviderRegistry` / `aiPromptRouter` and server Prompt Director route |
| User-facing process and limits | `docs/ai/META_PROMPT_DIRECTOR.md` and Generator Studio |
| Creative game-design principles | `docs/ai/GAME_PROMPT_GENERATION_PLAYBOOK.md` |

Never introduce a second GameSpec, Prompt Director, provider router, adaptive planner, compiler or asset registry to solve a prompt workflow issue.

## Shared modality prompt contracts

`src/engine/promptTemplates.ts` is the single owner for modality-specific prompt profiles. The detailed profiles and integration boundaries are in [PROMPT_TEMPLATE_SYSTEM.md](./PROMPT_TEMPLATE_SYSTEM.md). The production compiler should create distinct image/sprite/texture/model, animation, VFX, audio/voice/SFX and optional video tasks; this is planning metadata until the matching provider/runtime is confirmed. The image and video adapters apply their own bounded prompt wrappers, preserving the full source brief when a wrapper would exceed provider limits.

## 4. ChatGPT prompt contract

ChatGPT should function as a creative director and production planner, not as an imaginary engine runtime.

- Preserve the user's original prompt exactly as provenance.
- Extract sacred/unusual elements before normalizing genre or scope.
- Clearly distinguish hard requirements, recommendations and assumptions.
- Ask only one blocking clarification; otherwise make the smallest reversible assumption.
- Define mechanics as input → state transition → feedback → consequence.
- Specify goals, win/loss/failure states, controls, costs, cooldowns, ranges, edge cases and measurable acceptance criteria.
- Produce a small first playable slice before optional expansion.
- Generate asset prompts tied to gameplay purpose, visual identity and export format.
- Do not reveal hidden chain-of-thought; provide concise decisions, evidence and rationale summaries.
- Do not claim unsupported engine capabilities, downloaded assets, generated media, successful compilation or playability.

The exact machine contract remains the current `PROMPT_DIRECTOR_JSON_SCHEMA` plus local `validatePromptDirectorPackage`; this document does not redefine it.

## 5. Creative fidelity and technical truth

GameSpec v2 protects the user's creative identity, including unusual mechanics and custom dimensions. The Prompt Director converts the idea into a structured production package. These are complementary roles, not competing formats.

The creative process must not silently reduce ambition. Technical compromises must be explicit and reversible. Conversely, the engine must not pretend every ambitious feature already exists: mark unsupported requirements as blocked, proposed or requiring a new implementation and acceptance test.

A heuristic checksum or fidelity score is not proof that semantic intent survived. Use human review and gameplay acceptance checks.

## 6. Validation and safety boundaries

- Provider output is untrusted and must pass JSON parsing, strict schema validation and local semantic checks.
- Schema validity proves structure, not fun, balance, correctness or playability.
- Prompt text and model output cannot grant tool permissions or bypass server-side authorization.
- Never send provider secrets to browser storage, project files, prompts, logs or committed artifacts.
- Assets must be bounded, format/signature checked, license/provenance checked and staged before import.
- Applying settings, replacing project content and saving learned patterns require explicit user approval.
- AI is an authoring-time capability; gameplay, compilation and deterministic simulation must work without a live provider.

## 7. Efficient context and memory

Each task refreshes:
1. This operating model and the Game Prompt Generation Playbook.
2. The current Prompt Director contract and provider route.
3. Current GameSpec/adaptive/production compiler owners and relevant tests.
4. Live provider/model catalogue only when provider choice or availability is part of the task.
5. Exact-head CI and runtime evidence only when a test/readiness claim is made.

Do not load the entire repository into the model context. Retrieve only the relevant contracts, source, tests and examples. Do not store mutable model availability, provider quotas, PR counts or current branch SHAs as permanent knowledge.

Persist only stable, useful knowledge with provenance: approved design patterns, schema versions, benchmark corpus definitions, test outcomes and architecture decisions. Local learning is bounded retrieval memory, not automatic model training. Raw model output must not be silently promoted into trusted knowledge.

The Studio's local generator memory follows this rule: only a successful production report can be offered for saving, and the user must explicitly choose **Save learning locally**. The snapshot stores bounded task/style/format/verification summaries and an artifact SHA-256 evidence reference, not raw prompts, image/audio/video bytes, credentials or unreviewed model output. The next matching compile retrieves at most three user-approved pattern entries as supporting context; explicit prompt, identity, camera, style, format and gameplay constraints always take precedence. Storage is browser-local and bounded; invalid/unavailable snapshots fail closed to curated knowledge.

## 8. Evaluation and continuous improvement

Evaluate prompt workflow changes on a representative, versioned golden corpus. Include:
- Indonesian and English briefs;
- 2D, 2.5D and 3D supported modes;
- genres covered by the adaptive planner;
- underspecified and contradictory requests;
- explicit platform/camera/input constraints;
- unusual or radical creative concepts;
- long prompts and adversarial prompt-injection text;
- offline/low-end Android constraints;
- unsupported feature requests and asset-provider failures.

Track at minimum:

| Metric | Meaning |
|---|---|
| Schema-valid rate | Packages accepted by the local strict validator |
| Semantic-valid rate | Packages whose mechanics/settings/scenes pass local semantic checks |
| Blueprint compile rate | Production compiler succeeds |
| Playable-slice pass rate | Acceptance scenarios pass in the runtime |
| Repair rate | Number of repair iterations per successful slice |
| Prompt latency | p50/p95 end-to-end generation time |
| Cost / tokens | Measured provider usage where available |
| Creative-fidelity review | Human assessment against original intent |
| Device budget pass rate | Measured frame, memory, draw-call and asset budgets on named targets |

Compare changes using the same corpus, engine SHA, provider/model, settings, device and measurement method. A provider/model change must be re-evaluated; do not assume prompt quality transfers unchanged.

## 9. Release gate

A prompt package may be described as **validated** only when strict schema and local semantic validation pass. A blueprint may be described as **compiled** only when the production compiler result confirms it. A game may be described as **playable** only when a built artifact runs and the named acceptance scenarios pass. Performance may be described as **within budget** only with measured target-device evidence.

For all other cases use precise labels such as proposed, generated, schema-valid, partially integrated, untested or unverified.

## 10. Procedural execution contract

The canonical procedural reference and adoption decisions are in [Procedural Workflow Reference and Adoption Standard](PROCEDURAL_WORKFLOW_REFERENCE_ADOPTION.md), tracked by [Issue #386](https://github.com/bowoheru37-crypto/MungilEngine/issues/386). Extend the existing production compiler/task graph and Multi-Agent Studio; do not add another orchestrator.

Every execution should preflight a typed dependency DAG, reject cycles/missing references/unsupported capabilities before side effects, dispatch only dependency-ready tasks under bounded concurrency and budgets, and preserve stable logical task identity across retries. Classify failures; retry only transient errors with capped backoff/jitter and provider idempotency where supported. Cancellation must stop downstream work, while remote cancellation is reported only when acknowledged.

Persist run/task checkpoints only through existing canonical storage/diagnostics owners. Resume only when task input, dependency fingerprints, schema and engine versions still match. Preserve accepted partial artifacts. Pause for explicit approval before destructive writes, approved-asset replacement or paid actions when required. Repairs must be minimal, evidence-based and bounded.

**QA integrity rule:** never change a reported estimate or pass flag to manufacture a gate pass. Repair the underlying scene/build input and recompute or measure the post-repair result. A generation run is complete only when every required task's acceptance predicate passes; otherwise report partial/blocked/failed accurately.

## Execution evidence update — 22 December 2026

The existing productionPipelineExecutor now has a focused offline DAG regression test for real raster and WAV byte payloads produced by its deterministic local fallback. The test compiles an Android/2D prompt, runs the canonical DAG, independently recomputes each raw artifact SHA-256, re-inspects the PNG/SVG and WAV structure, checks media metadata and verifies that task records only succeed with verified artifacts. It uses an in-memory test persistence callback; it does not claim a cloud/IndexedDB durable write or a live provider response.

Keep this evidence separate from generatorQa's golden corpus: that suite intentionally reports synthetic-contract-descriptors-only and mediaArtifactBytesVerified: false. Neither offline fallback test nor descriptor QA proves external provider byte retrieval, provider selection/failover, commercial asset licensing, full semantic decoding, browser rendering, or playable scene binding. Those gates require adapter-specific tests and real imported output.

The canonical production DAG currently has verified end-to-end GLB output for the humanoid path, plus raw offline raster and WAV fallback paths. Animation/video and generic model tasks remain descriptor-only in the offline executor unless a concrete canonical adapter supplies actual bytes; they must not be described as completed media outputs.


## GenQ internal-source assimilation — 25 December 2026

The owner-provided `GenQ-main.zip` source archive (70 entries; archive comment/revision `67ce51abe7958827ab47ca881dece2febefe2be1`) was reviewed as an internal companion project. The integration policy is to transfer useful behavior into the canonical Mungil owners, not to transplant GenQ's parallel engines or retain duplicate implementations.

| GenQ source | Mungil canonical destination | Decision |
|---|---|---|
| `engines/semanticSearch.ts` and `localAiBrain.retrieveKnowledge` | `engine/knowledgeBase.ts` | Assimilate bounded Unicode token, phrase-bigram, prefix and cosine ranking inside the existing knowledge store; do not add a second search service. |
| `engines/localAiMemory.ts` prompt semantics and human hints | `conceptIntelligence.ts`, `creativeVariation.ts`, existing character/constructive drawing owners | Reuse as test/reference coverage only where behavior is missing; avoid another prompt parser or character configuration contract. |
| `engines/localAiMemory.ts` preference/feedback weights | Existing creative variation, approved local knowledge and generator QA owners | Transfer only evidence-backed, bounded preference signals; never silently override explicit prompt constraints. |
| `engines/localAiRuntime.ts` device tiers and model registry | Existing runtime capability, worker, model/provider and mobile-budget owners | Do not import model IDs or claim inference availability without real weight manifests, backend probes, memory measurements and tested adapters. |
| `engines/localGenerators.ts`, `loomisDrawingEngine.ts`, `scene3DEngine.ts`, `gameRules.ts`, `wavEncoder.ts` | Existing web/SVG/character/scene/game/audio generation owners | Feature-level gap review only; no duplicate modality generator, scene runtime, rules engine or audio engine. |
| `utils/localInferenceClient.ts` and `workers/localInferenceWorker.ts` | Existing worker orchestration and cancellation contracts | Do not copy the timeout-to-main-thread fallback as-is; it can duplicate expensive generation after a slow worker response. Preserve one request owner and explicit cancellation/timeout state. |

Implemented in this continuation:
- The canonical knowledge store now ranks retrieval using Unicode-aware tokens, phrase bigrams, bounded prefix features and cosine similarity, combined with tag and exact-term relevance. The algorithm is embedded in `knowledgeBase.ts`; no second semantic-search module was added.
- Approved local generator memory is converted to an allowlisted metadata summary before it is included in a generation brief. Free-form stored titles/content are not passed through as prompt instructions. Browser storage remains user-editable and is not a security boundary.
- Regression tests cover approved-memory prompt-injection filtering and multilingual/prefix-aware retrieval; the test file is included in the repository's test command.

Still not claimed complete: local LLM inference on every device tier, model download/quantization manifests, image diffusion, artist-grade image generation, 3D semantic import, audio/video decode, self-modifying code, autonomous source repair, or provider-equivalent quality. These require real model/runtime assets, adapter execution, device measurements, and exact-head acceptance evidence. GenQ dependencies and any bundled model/data assets retain their own license and provenance review.


## GenQ implementation provenance map — 25 December 2026

The following current-main commits were inspected directly, including their changed-path metadata. This supplements the archive-to-owner design map above with source-level commit traceability:

| Commit | Assimilated behavior | Canonical implementation and regression paths |
|---|---|---|
| [94ec87e](https://github.com/bowoheru37-crypto/MungilEngine/commit/94ec87e3f6c6b7ae8524846867238ce763edc634) | GenQ BM25 knowledge ranking blended with existing cosine/tag/exact-term relevance | `src/engine/knowledgeBase.ts`; `src/game/knowledgeBase.test.ts` |
| [65886f2](https://github.com/bowoheru37-crypto/MungilEngine/commit/65886f2e92ea499800802ab358a85a38733e7b65) | Loomis construction math, face inverse-kinematics and procedural material math | `src/engine/constructiveDrawing.ts`; `src/engine/constructiveDrawing.test.ts` |
| [8124c8d](https://github.com/bowoheru37-crypto/MungilEngine/commit/8124c8d8ab8652bdc0d1662183be826f89387947) | Creative variation salt tied to logical production run; PixiJS atlas export adapter | `src/engine/productionPipelineExecutor.ts`; `src/engine/spriteAtlas.ts`; corresponding production-pipeline and constructive-drawing tests |
| [426eb21](https://github.com/bowoheru37-crypto/MungilEngine/commit/426eb213de6f20b71a777761f4159b414db09c4a) | Spatial stereo/5.1 PCM WAV export and deterministic arcade SFX presets | `src/engine/offlineMusicSynth.ts`; `src/engine/offlineMusicSynth.test.ts` |
| [ad0c003](https://github.com/bowoheru37-crypto/MungilEngine/commit/ad0c0030ac25eebf9662b0b25ff2ee3f2a3cd04d) | Approved local generator memory, prompt-safe memory formatting and bounded retrieval | `src/engine/knowledgeBase.ts`; `src/components/UnifiedMediaStudio.tsx`; `src/game/knowledgeBase.test.ts`; operating-model documentation |

### Current-source checks

- `AgentKnowledgeBase` remains the canonical bounded knowledge owner. Current search combines cosine similarity, exact-term and tag hits with BM25; the implementation builds a bounded per-search index from the existing entries and does not add a second semantic database, worker or persistent cache.
- Loomis construction behavior is integrated into the existing constructive-drawing owner, not a parallel character renderer.
- PixiJS export is an adapter over the canonical sprite atlas, not a second atlas registry.
- Spatial WAV and arcade SFX behavior extend the existing offline synthesizer, not a second audio engine.
- Local generator memory is converted to allowlisted metadata before prompt use. This is bounded retrieval/context, not automatic model training or proof of neural inference.

### Acceptance limits

Changed-file metadata and source inspection establish that these implementation slices are present on main. They do not alone establish artist-grade anatomy/identity consistency, real provider-generated visual diversity, Pixi runtime consumption in every target, audio playback parity across hosts, complete Google AI Studio push-history coverage, or production acceptance. Keep those gates separately measured with focused tests and runtime/device evidence. The later `GenQ-main-next.zip` remains design-review-only; do not conflate it with the owner-authorized 70-entry archive and the commits above.
