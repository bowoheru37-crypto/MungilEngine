# Procedural Workflow Reference and Adoption Standard

**Status:** procedural target and research assessment; not a claim of durable execution or production acceptance.  
**Tracking:** [Issue #386](https://github.com/bowoheru37-crypto/MungilEngine/issues/386), related [Issue #382](https://github.com/bowoheru37-crypto/MungilEngine/issues/382).

## 1. Decision

MungilEngine should adopt proven procedural controls, not install a competing agent framework. The canonical pipeline remains GameSpec v2 → Prompt Director → adaptive planner → production compiler/asset graph → provider adapters → Generator QA → runtime acceptance.

The existing `src/engine/multiAgentStudio.ts` coordinates Creative Director, Art Lead, Lead Engineer and QA roles sequentially over an in-memory event bus. This is useful deterministic local orchestration, but it does not establish durable execution, persisted checkpoints, replay, task cancellation, provider idempotency, classified retries, partial-result resume or human approval checkpoints.

Recommended direction: incrementally extend existing owners with a validated DAG, bounded scheduler, task identity/idempotency, append-only run journal, safe checkpoints, retry taxonomy, explicit approval and evidence-based acceptance. No new workflow engine dependency is approved by this document.

## 2. Existing owners and source-audit findings

| Concern | Canonical owner | Verified boundary |
|---|---|---|
| Creative intent / GameSpec v2 | `src/engine/gameSpecV2.ts` | Preserve verbatim source prompt and explicit choices. |
| Prompt instructions / schema | `src/engine/promptDirector.ts` | Provider output remains untrusted. |
| Adaptive platform/genre/camera plan | `src/engine/adaptiveGamePipeline.ts` | Suggestions cannot override user-pinned settings. |
| Production task/asset dependencies | `src/engine/gameProductionCompiler.ts` | Extend this graph; do not create a second graph owner. |
| Multi-role local procedure | `src/engine/multiAgentStudio.ts` | Sequential in-process coordinator, not durable workflow runtime. |
| Provider routing | Existing `aiProviderRegistry`, `aiPromptRouter`, server adapters | Registry metadata does not prove live capability or availability. |
| Golden prompt QA | `src/engine/generatorQa.ts` and `src/game/generatorQaAndConformance.test.ts` | Expand existing QA owner. |
| Artifact contract | `src/engine/generationContracts.ts` | Descriptor checks and byte-verification work are separate from modality parsing and engine import. |
| Compile/playable acceptance | Existing production compiler and canonical runtime | Must provide actual build/launch/gameplay evidence. |

### High-priority QA integrity concern

Historical source finding before PR #388: in `runMultiAgentGamePipeline`, the Lead Engineer feedback branch rewrote `blueprint.budgetReport.drawCallsEst` to `MAX_DRAW_CALLS_ECO - 4` and set `passesA70: true` when the estimate was over budget. This changed the reported estimate; it did not prove the scene, asset graph or runtime draw calls were reduced. The subsequent QA gate consumed the modified estimate. This path has since been corrected by PR #388.

**Correction merged:** PR #388 merged to `main` as `bab9cf2dac3055efde87e422bca8ffb2592524e5`. Draw-call estimates are no longer clamped and the pass flag is recomputed from the unchanged estimate plus the existing budget status; touch targets are checked at their supplied size. Regression tests cover invalid, over-budget and within-budget inputs. This prevents the known false-pass path; it does not optimize a scene or claim a measured runtime draw-call reduction. Any future repair must modify the actual scene/build inputs, then recompute or measure and preserve before/after evidence.

The same source returns in-memory feedback records and event traces; these do not imply durable replay, cancellation, idempotency, retry or human approval.

## 3. Open-source reference assessment

License statements refer to repository metadata/license files reviewed at the time of this audit. Re-check the exact commit, transitive dependencies and notices before copying or shipping code.

| Reference | License | Mature mechanism | Adoption decision |
|---|---|---|---|
| [Temporal TypeScript SDK](https://github.com/temporalio/sdk-typescript) | MIT | Durable workflow/activity separation, deterministic replay constraints, task identity, idempotency, retries, recovery and testing. | High-value architecture reference. Extract semantics. Do not embed worker runtime in browser/Android: worker features depend on Node APIs and Temporal service. Consider optional backend only if long-running distributed execution is a proven requirement. |
| [LangGraph.js](https://github.com/langchain-ai/langgraphjs) | MIT | Typed graph state, conditional edges, checkpointing and interrupt/resume for human review. | Adapt graph validation and approval checkpoints to existing compiler graph. Do not add a second StateGraph orchestrator. |
| [Google Lightflow](https://github.com/google/lightflow) | Apache-2.0 | Declarative DAG, dependency-reference validation, dry-run, typed action/checkpoint split and lifecycle/retry/rollback semantics. | Useful study, not a production dependency decision. It is relatively new; independently verify maintenance, security, compatibility and test maturity before copying implementation. |
| [Promptfoo](https://github.com/promptfoo/promptfoo) | MIT | Prompt/provider evaluation, assertions, regression reports, red-team and CI quality gates. | Best optional developer/CI evaluation candidate; keep out of shipped runtime. Mandatory CI should use deterministic offline fixtures; live provider runs stay opt-in and quota-aware. |
| [Ajv](https://github.com/ajv-validator/ajv) | MIT | JSON Schema draft and JTD validation. | Conditional only. Do not add it to duplicate current canonical validators; evaluate only for a demonstrated standards-compatibility gap. |
| [OpenTelemetry semantic conventions](https://github.com/open-telemetry/semantic-conventions) | Specification repository; check SDK/package license separately | Shared trace/span/event/metric naming and correlation. | Adopt naming and privacy principles first; use existing diagnostics before adding an SDK. Avoid raw prompt bodies and high-cardinality sensitive attributes. |
| [OpenWOP](https://github.com/openwop/openwop) | Spec CC BY 4.0; code Apache-2.0 per repository | Suspend/resume, replay/fork, version negotiation, event envelope, idempotency and HITL. | Protocol comparison only. New protocol ecosystem with evolving spec; no independent interoperability is claimed. Do not copy protocol text/code without scoped need and attribution review. |
| [OpenGame](https://github.com/silentlamp/opengame) | Verify exact source/license before reuse | Game-specific prompt-to-playable skills, template/debug procedures and headless evaluation. | Domain reference only until code, dependencies, model/provider terms and license are verified. Mungil compiler/runtime remain authoritative. |
| [DSPy](https://github.com/stanfordnlp/dspy) | MIT | Typed composable LM programs and metric-driven prompt optimization. | Offline research harness reference; no Python runtime in TypeScript/Android product. Use held-out evaluation to prevent benchmark leakage. |

### Source reuse policy

- Copy code only after pinning exact commit and reviewing license, copyright notices, transitive dependencies, security posture and target runtime.
- Prefer small isolated algorithms with tests over whole frameworks.
- Keep provider SDKs and evaluation tools out of mobile/browser runtime unless required by a user-facing feature.
- Record whether a reference was studied, adapted or copied. Never claim integration when only its design was reviewed.
- Stars, README claims, benchmark badges and demos are not proof of production suitability.

## 4. Canonical procedural contract

### Intake and provenance
Preserve the original user prompt verbatim, locale, explicit settings, exclusions, references, target platform, approvals and schema/template versions. Keep normalized analysis separate. Record assumptions and ambiguity. Never log credentials, authorization headers or private prompt bodies by default.

### DAG planning and preflight
Each task needs a stable task ID, task type, required/optional flag, target modality, dependencies, typed input/output schema, provider capability requirements, acceptable formats, resource budgets, idempotency key, input fingerprint and acceptance predicate.

Before side effects: reject duplicate IDs, missing dependencies, cycles, unsupported capabilities, impossible format transitions, graph depth/fan-out overflow and aggregate budget overflow. Respect user-pinned settings. Reuse the production compiler graph if it already expresses the needed dependency; add only missing contract fields.

### Scheduling and execution
Dispatch only dependency-ready nodes. Bound queue depth, global/provider concurrency, request/response/artifact bytes, wall-clock time, attempts and spend. Logical task identity stays stable across retries; each attempt has a distinct attempt ID. Use provider idempotency keys where supported. If a provider lacks idempotency, record uncertainty; do not claim exactly-once external effects.

### Failure taxonomy
- Invalid input/schema/semantic contradiction: terminal until corrected; no blind retry.
- Unsupported capability/format: blocked/unsupported; no silent modality substitution.
- Authentication/authorization/policy rejection: terminal or approval/configuration required.
- Rate limit/quota: respect Retry-After, cap attempts and wait; report quota only when provider confirms.
- Transient network/selected 5xx: capped exponential backoff with jitter and stable idempotency key.
- Timeout/cancellation: stop downstream scheduling; remote cancellation remains unconfirmed until acknowledged.
- Integrity/parse failure: reject bytes; targeted regeneration only when safe.
- Semantic/engine acceptance failure: repair smallest failing node using exact diagnostics and capped budget.
- Deterministic internal defect: stop and surface diagnostics; retry only after code/config change.

Do not retry all errors uniformly. Backoff cannot fix invalid inputs, unsupported output, permission failures or deterministic defects.

### Checkpoint, resume and partial success
A checkpoint must bind task input fingerprint, dependency fingerprints, schema/engine version, provider operation identity and accepted artifact hashes. On resume, invalidate downstream tasks whose inputs/dependencies changed. Preserve accepted artifacts; do not repeat paid generation for unrelated failures.

Proposed run states: queued, planning, running, waiting_approval, partially_completed, completed, failed, cancelled. Proposed task states: blocked, ready, running, waiting_approval, retry_wait, succeeded, failed, skipped, cancelled. Proposed artifact states: descriptor_received, downloaded, integrity_verified, parsed, engine_imported, runtime_verified, approved. These are design states, not claims of current implementation. Define transition rules and terminal invariants before coding.

### Human approval and reversible effects
Pause before destructive project writes, overwriting approved assets, changing global settings, sharing private data or paid-provider spend when policy/user settings require approval. Show proposed diff, target, provider/cost estimate and rollback path. Bind approval to run/task/input fingerprint. Prompt text cannot grant permissions or approval.

### Evidence and report
Report run ID, engine SHA, prompt/schema/template versions, task dependencies, actual provider/model/adapter, attempts, durations, confirmed usage/cost, state transitions, artifact hashes, validator versions/results, approvals and residual risks. Redact credentials, tokens, private URLs and sensitive data. Prefer correlated structured events with bounded, low-cardinality attributes.

### Repair and completion
Repair only failed nodes and affected downstream dependants. Attach exact validator/compiler/runtime diagnostics, expected predicate and approved identity anchors. Cap attempts, time and spend. If exhausted, return partial completion with root cause.

"Completed" requires every required task and acceptance predicate to pass. Optional unsupported work may produce a clearly labelled partial result. Provider HTTP success, descriptor validation, downloaded bytes, engine import, build success and playable runtime are separate evidence levels.

## 5. Required offline tests and evaluation

Mandatory CI should test valid/invalid DAG topology, deterministic dependency ordering, stable IDs/idempotency under duplicate delivery, retry classification and bounds, Retry-After, cancellation and downstream suppression, partial failure/resume, invalidated checkpoints, approval/rejection/expiry, artifact corruption/over-budget, QA metric integrity, Indonesian/English golden prompts, contradictions and injection attempts.

Live provider evaluations remain opt-in and explicitly budgeted. Tag them with exact engine SHA/provider/model/settings and separate them from deterministic mandatory CI. Use held-out cases to prevent prompt benchmark leakage.

## 6. Incremental adoption plan

| Phase | Deliverable | Exit evidence |
|---|---|---|
| P0 | Remove metric-mutation QA pass path. | Regression proves over-budget input cannot pass without actual repair/re-measurement. |
| P1 | Extend canonical production graph with typed dependencies, capabilities, budgets and acceptance predicates. | Schema + DAG property tests; no parallel graph owner. |
| P2 | Bounded scheduler, stable task/attempt IDs, typed errors, timeout/cancel and idempotent adapter boundary. | Fault-injection tests for duplicate delivery, provider failures and cancellation. |
| P3 | Append-only run/task events and safe checkpoints using existing persistence/diagnostics owners. | Restart/replay, invalidation, preservation and privacy tests. |
| P4 | Approval checkpoints and evidence-based bounded repair. | Approval denial/expiry/change and repair-budget tests. |
| P5 | Golden corpus, optional Promptfoo evaluation, correlated events and quality gates. | Before/after report, CI threshold and privacy review. |
| P6 | Compile/import/launch/gameplay checks per supported target. | Exact artifact hashes, test evidence and target/device metadata. |

Documentation alone does not complete a phase.

## 7. Source of truth and operational records

- This document defines procedural design and reference adoption.
- `GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md` remains the concise stage/owner map.
- `PROMPT_GENERATOR_MATURITY_STANDARD.md` remains the modality maturity/acceptance standard.
- `.agents/skills/mungilengine-game-prompts/SKILL.md` remains the agent operating checklist.
- `ROADMAP_AND_STATUS.md` remains the single live status record.
- Issue #386 tracks procedural orchestration; #382 tracks prompt-generator quality and artifact acceptance.
- Each implementation PR records branch/head SHA, changed paths, tests/logs, exact-head CI run IDs/conclusions, risks, issue links and next step.
- Revalidate stacked PR base/head relationships and exact-head checks before merge.

## 8. Source repositories

- Temporal TypeScript SDK: https://github.com/temporalio/sdk-typescript
- Temporal failure handling: https://github.com/temporalio/documentation/blob/main/docs/develop/python/best-practices/error-handling.mdx
- LangGraph.js: https://github.com/langchain-ai/langgraphjs
- LangGraph HITL: https://github.com/langchain-ai/langgraphjs/blob/main/docs/docs/agents/human-in-the-loop.md
- Google Lightflow: https://github.com/google/lightflow
- Promptfoo CI: https://github.com/promptfoo/promptfoo/blob/main/site/docs/integrations/ci-cd.md
- Ajv: https://github.com/ajv-validator/ajv
- OpenTelemetry conventions: https://github.com/open-telemetry/semantic-conventions
- OpenWOP: https://github.com/openwop/openwop
- OpenGame: https://github.com/silentlamp/opengame
- DSPy: https://github.com/stanfordnlp/dspy


## Durable storage adapter slice — 17 December 2026

The Upstash Redis Streams append/replay adapter has been ported from PR #421 into Web recovery PR #426 because the canonical journal reducer and its tests are byte-identical on both branches. It uses atomic sequence compare-and-append, exact-event retry verification, bounded paginated reads and HTTPS-only server-side credentials. It is a storage primitive only: no worker leases/fencing, scheduler, provider dispatch, safe external-side-effect retries, approval gates or full crash recovery are implemented. See [Production Run Journal Storage](PRODUCTION_RUN_JOURNAL_STORAGE.md). Do not claim the workflow is production-resumable until the remaining acceptance gates and real multi-worker Redis fault tests pass.
