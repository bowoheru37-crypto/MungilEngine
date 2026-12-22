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


## 9. Visual construction, photorealism and reference-repository assessment

This section extends the existing procedural workflow contract. It does not create another prompt pipeline, renderer, mesh owner or provider registry. The canonical drawing planner remains `src/engine/constructiveDrawing.ts`; its reference library remains `docs/ai/CONSTRUCTIVE_DRAWING_REFERENCE.md`; actual raster, mesh, rig, material and rendering owners must prove their own output quality.

### 9.1 Ten mature reference repositories — selective study, not mass import

Selection is by relevance, ecosystem maturity, documented workflows and reusable engineering concepts; it is not a universal quality ranking. Repository stars are not a quality or production-readiness metric. Verify the exact commit, current license, model/weight terms, asset provenance, transitive dependencies and target-platform compatibility before any code or data reuse.

| Repository | Domain and mechanisms worth studying | License / adoption boundary |
|---|---|---|
| [Blender](https://github.com/blender/blender) | End-to-end DCC reference: mesh topology, modifiers, Geometry Nodes, rigging, animation, material graphs, rendering, compositing and asset interchange. | GPL-3.0 for Blender as a whole; study architecture and workflows first. Do not transplant GPL code into a differently licensed distribution without an explicit compatibility decision. |
| [ComfyUI](https://github.com/Comfy-Org/ComfyUI) | Typed node-graph execution, explicit workflow graphs, model loading, async execution and API-oriented image/video/audio/3D generation pipelines. | GPL-3.0. Treat as an optional external adapter/workflow target, not code to embed into the Mungil runtime. |
| [ControlNet](https://github.com/lllyasviel/ControlNet) | Spatial conditioning from pose, edges, depth and segmentation; preserve composition and structural intent during diffusion generation. | Apache-2.0 repository implementation; independently verify each model/checkpoint and annotator asset license. |
| [InvokeAI](https://github.com/invoke-ai/InvokeAI) | Professional image workflow, canvas, model management, node packs, low-VRAM configuration and multi-user deployment concepts. | Apache-2.0 source; model and extension terms remain separate. Candidate external adapter only. |
| [MakeHuman](https://github.com/makehumancommunity/makehuman) | Parametric human base mesh, morph targets, anatomical proportions, clothing proxies, skin assets and reproducible character configuration. | Split licensing: AGPL source code; bundled graphical assets are CC0 per its license documentation. Preserve this distinction and asset provenance. |
| [Sverchok](https://github.com/nortikin/sverchok) | Parametric node-based geometry, vector/edge/polygon data, curves, surfaces, fields, transformations and procedural modeling patterns. | GPL-3.0 Blender add-on; study node/data semantics, do not copy implementation into a differently licensed core without review. |
| [trimesh](https://github.com/mikedh/trimesh) | Mesh import/export, adjacency, winding and normal repair, watertightness checks, bounds, mass properties, slicing and GLB/GLTF interchange. | MIT; a strong candidate for isolated algorithm comparisons or optional offline validation tooling after dependency and runtime review. |
| [three.js](https://github.com/mrdoob/three.js) | Browser renderer, scene graph, camera/material abstractions, glTF loading, animation and WebGL/WebGPU portability patterns. | MIT; retain the existing Three.js integration and adapt only missing capabilities. |
| [MuJoCo](https://github.com/google-deepmind/mujoco) | Articulated-body simulation, contact dynamics, preallocated data, deterministic numerical workflows and WebAssembly demonstration patterns. | Apache-2.0; use as a physics/rig validation reference, not a second game runtime. |
| [Remotion](https://github.com/remotion-dev/remotion) | Declarative timeline, frame-accurate composition, repeatable video rendering, asset orchestration and render-farm concepts. | Special free/company license; check current eligibility and commercial terms before use. Keep any integration behind a video adapter. |

Supplemental geometry references already identified in this document (Temporal, LangGraph, Promptfoo, Ajv, OpenTelemetry and DSPy) remain scoped to orchestration, validation and evaluation; they are not procedural graphics dependencies.

### 9.2 Classical drawing and construction methods: executable coverage map

The planner should select and combine methods by subject, view, pose and intended rendering style. Methods are constraints and measuring tools, not fixed body templates and not a request to imitate a named living artist.

| Method family | Required reusable principles | Observable validation |
|---|---|---|
| Andrew Loomis | Cranium sphere + jaw mass, center/brow cross, head-unit proportions, independent skull/ribcage/pelvis orientation. | Landmark ratios, view-dependent axes, facial plane alignment and perspective consistency. |
| Glenn Vilppu | Gesture-first line of action, C/S/I rhythms, compression/extension and mass flow. | Pose reads in a silhouette/gesture-only pass; balance and force direction are coherent. |
| George Bridgman | Interlocking blocks/wedges, joint construction, hands/feet, foreshortened volumes and force transfer. | Major volumes overlap in 3D; joints connect and limb axes do not break under foreshortening. |
| Burne Hogarth | Dynamic muscle groups wrapping around the skeleton, directional anatomy and controlled exaggeration. | Muscle forms follow attachment and movement logic rather than surface decoration. |
| Reilly rhythms | Facial landmark rhythm, contour flow and proportional relationships. | Facial feature placement remains coherent across yaw, pitch and expression changes. |
| Asaro planes | Simplified head planes and plane-dependent light transitions. | Plane normals and value groups respond consistently to the light direction. |
| Notan / chiaroscuro | Two-value silhouette test, grouped light/shadow masses and focal value hierarchy. | Thumbnail readability and stable separation of cast/form shadows. |
| Gurney / color scripting | Limited gamut, warm/cool temperature relationships, atmospheric perspective and controlled saturation. | Palette remains coherent under lighting and depth changes. |
| Perspective / descriptive geometry | Horizon, vanishing points, orthographic views, cross-contours, camera projection and measured scale. | Multi-view landmarks and projected geometry agree within declared tolerances. |
| Material / optics studies | BRDF/PBR response, roughness, metalness, Fresnel, transmission, subsurface scattering and texture scale. | Material response changes plausibly under multiple lighting probes; no baked-lighting substitution for material maps. |

Current code already exposes classical method names, Loomis metrics, subject-specific construction guides, Notan/value, optics/material and specialist prompt passes. This is evidence of planner coverage only. It does not prove that a rasterizer, mesh generator, rig, shader or image provider executes those principles correctly. Do not mark a method fully implemented merely because its name appears in `masterMethods` or `promptGuidance`.

### 9.3 Photorealistic human/creature generation pipeline

A high-fidelity result must pass staged construction and evaluation. The canonical graph should express these as task dependencies and evidence, not as one enormous prompt.

1. **Reference and identity intake:** preserve approved reference images, subject identity anchors, age range when explicitly supplied, body proportions, distinctive features, expression, pose, wardrobe, cultural context and exclusions. Record provenance and usage rights. Never infer sensitive identity attributes from an image.
2. **Gesture and pose:** create line of action, support polygon, center of mass, joint landmarks, near/far limb ordering and camera-relative foreshortening. Reject impossible or self-intersecting joint chains.
3. **Anatomical blockout:** build cranium/jaw, ribcage, pelvis, spine, shoulder girdle, limb segments, hands and feet as separate articulated masses. Use subject-specific anatomy and proportion ranges; do not force a single idealized body.
4. **Landmark and surface fitting:** fit facial landmarks, eye sockets, nose/mouth planes, ears, hands, feet and muscle groups. Keep geometry, texture and identity constraints separate so one stage cannot silently overwrite another.
5. **Topology and deformation:** require manifold/winding/degenerate-face checks where applicable, stable edge flow around joints and facial deformation zones, UV coverage, skinning weights and bind-pose validation. State clearly when a generated mesh is only a static sculpt or blockout.
6. **Clothing, hair and accessories:** use body-aware garment proxies, collision/penetration checks, thickness, seams, folds, fabric tension and hair growth direction. Avoid relying on texture painting to conceal broken geometry.
7. **Materials and texture:** distinguish base color, roughness, metalness, normal, displacement/height, opacity and subsurface data. Track color space, resolution, channel packing, texture dimensions and actual byte hashes.
8. **Lighting and camera:** validate focal length, sensor/camera model, exposure, white balance, key/fill/rim ratios, environment lighting, shadow softness, depth of field and scale. Keep lighting metadata distinct from baked pixels.
9. **Render and review:** compare front/side/three-quarter views, neutral lighting, silhouette, grayscale/Notan, material balls and target-scene lighting. Evaluate anatomy, identity consistency, perspective, material plausibility, artifacts and temporal stability.
10. **Export and engine acceptance:** validate GLB/glTF structure, buffers, accessors, indices, materials, textures, skeleton, inverse bind matrices, animation channels, bounds and target runtime import. Reopen the exported bytes in the canonical importer and render a preview from the imported artifact, not the pre-export scene.

### 9.4 Procedural geometry maturity gates

The triangle-fan surface in PR #581 is a narrow planar convex-ring primitive. It must not be promoted as general mesh generation. Subsequent increments should be separate, testable stages:

- **G1 topology primitives:** indexed vertices/edges/faces, explicit winding, stable IDs, bounds and typed attributes.
- **G2 polygon triangulation:** validated simple polygons, concave input, holes where supported, robust predicates, degeneracy detection and deterministic output. Use ear clipping or another documented algorithm only with fixtures and complexity bounds.
- **G3 surface construction:** grid/loft/extrusion/revolution/sweep/lathe and subdivision primitives, with watertightness and manifold checks where required.
- **G4 attribute generation:** normals, tangents, UVs, vertex colors, material regions, smoothing groups and seam policy.
- **G5 optimization:** vertex deduplication, cache/fetch locality, index width selection, quantization, mesh simplification and LOD with measured quality error.
- **G6 procedural subjects:** humanoid/creature blockout, skeletal hierarchy, skinning weights, clothing proxies, terrain, vegetation and architecture as separate subject generators over shared geometry contracts.
- **G7 interchange/runtime:** GLB/glTF validation, import/export round trips, renderer preview, collider extraction and target runtime acceptance.
- **G8 portability/performance:** deterministic seed replay, integer/fixed-point Mungil source where feasible, MBIN2 bounds, WASM/C99 parity, bounded allocation and low-end Android budgets.

Each gate requires golden fixtures, invalid-input/property tests, deterministic replay, memory/time budgets and artifact-level evidence. A gate remains pending until its implementation and tests exist.

### 9.5 Prompt and evaluation contract for realism

Prompt compilation should emit structured, independently inspectable constraints: subject identity, anatomy landmarks, gesture, pose, camera, perspective, lighting, material, environment, style, output modality, target format, quality budget and negative constraints. Keep the original brief verbatim and preserve explicit user priorities. Resolve contradictions explicitly; do not silently discard an explicit instruction.

Evaluation must use a held-out corpus across varied body types, ages where explicitly specified, poses, camera angles, lighting, clothing, skin/material types, animals and stylized/photoreal targets. Do not train prompt optimization against the same fixtures used for release acceptance. Separate:
- planner correctness (did the plan encode intent?);
- generator correctness (did the adapter produce the requested modality?);
- artifact integrity (were actual bytes retrieved, hashed and decoded?);
- visual quality (landmarks, anatomy, silhouette, materials, lighting and artifacts);
- temporal quality (identity, geometry and motion continuity across frames);
- engine acceptance (did the canonical importer/runtime load and render it?).

Use human art review for subjective realism; automated scores are triage signals, not proof of photorealism. Record evaluator version, reference-set provenance, model/provider, settings, seed, artifact hashes and confidence. Never claim an objective “photorealistic” pass from prompt text or metadata alone.

### 9.6 Mobile-first execution boundaries

Keep expensive diffusion, high-resolution texture synthesis, retopology, rig fitting and offline video rendering on a capable server/GPU or an explicitly connected provider. The mobile app should submit bounded jobs, display progress, cancel safely, cache compact previews and download validated outputs on demand. Local deterministic Mungil generation should remain useful offline for lightweight geometry, blockouts, sprites and small procedural assets.

For low-end Android targets, measure peak memory, allocation count, generation latency, preview frame time, thermal behavior, texture residency and download size. Use progressive LOD and preview resolution. Do not load full-resolution source textures or high-poly meshes merely to show a thumbnail.

### 9.7 Adoption decision

- Adopt principles and interface patterns from the repositories above; do not merge repositories wholesale or create duplicate runtimes.
- Prefer MIT/Apache/BSD-compatible isolated algorithms for direct reuse, subject to exact-file notices and dependency review.
- GPL/AGPL repositories are valuable architecture and workflow references but require a deliberate distribution/licensing review before code reuse.
- Model weights, datasets, sample assets, plugins and generated outputs can have licenses different from the repository source.
- Record every adopted algorithm with source URL, exact commit, file path, license, modifications, tests, owner and removal/upgrade strategy.
- Preserve Mungil Language → Typed IR → MBIN2/WASM/C99 and existing canonical asset/provider/runtime owners as the implementation backbone.


### 9.8 Structured photorealism planner contract

The canonical `buildConstructiveDrawingPlan` now emits an additive `photorealismProfile` for explicit photoreal/realism/hyperreal/PBR requests. The profile is typed and deterministic and includes:
- an ordered ten-stage construction pass contract from gesture/balance through artifact validation;
- required front, side and three-quarter review views;
- category-specific human or animal/creature anatomical landmarks;
- explicit material channels (base color, roughness, normal, displacement, opacity and subsurface);
- optical checks for color space, Fresnel/energy conservation, roughness scale, plausible subsurface, shadow separation and key/fill/rim balance;
- acceptance checks for landmarks, silhouette, deformation, map metadata, lighting probes and canonical importer round-trip.

The profile reports `evidenceBoundary: 'planner-constraints-only'`. It is a structured instruction/evaluation contract, not a claim that the current rasterizer or 3D generator implements every stage. Non-photoreal requests remain `target: 'stylized'`; photoreal profile activation is limited to humanoid, animal and creature categories. Tests cover activation, category landmarks, views, optics, artifact round-trip gate and the evidence boundary.

Next implementation work must consume this contract in the existing generator orchestration and attach stage evidence to actual artifacts. Do not create a parallel planner or imply that planner tests prove rendered photorealism.


### 9.9 Eight-direction pose and camera contract

The photorealism planner profile now defines eight canonical subject-facing directions at 45-degree increments: front (0°), front-right (45°), right (90°), back-right (135°), back (180°), back-left (225°), left (270°) and front-left (315°). It also defines three camera orbit elevation presets (10°, 25°, 45°), a 50 mm perspective focal-length default, perspective and orthographic projection modes, shared subject bounds/ground contact, and locked subject scale across directional views.

The contract deliberately separates subject-facing yaw from camera orbit. This is required to avoid confusing a rotating character with a rotating camera and to preserve the same rig, identity, bind pose and world scale across the eight output views. Pose consistency gates include near/far limb overlap, left/right landmark identity, rear-view texture handedness, ground contact and fixed orthographic sprite framing.

For game-asset production, the eight directions are a directional coverage contract, not a claim that eight images or animations have already been generated. Downstream generators must attach actual view artifacts and verify them. Perspective output must record focal length, sensor fit and clipping planes; orthographic sprite sheets must preserve scale and framing. Gameplay-specific animation clips, such as idle, walk, run, attack, hit, jump and death, remain separate from the eight facing directions and must be sampled at matching frame/timing conventions.


The humanoid generator exposes `buildHumanoidDirectionalCameraSet` with independent subject-facing yaw and camera orbit. `cameraOrbitMode: 'fixed'` keeps one camera position for eight gameplay-facing poses; `cameraOrbitMode: 'per-direction'` moves the camera through eight distinct azimuths for a true turntable/review rig. Both modes retain eight deterministic subject quaternions and real Three.js perspective/orthographic cameras with explicit view/projection matrices. Perspective mode derives vertical FOV from a 50 mm focal length and 24 mm sensor-height default (or accepts an explicit FOV override); orthographic mode derives stable scale from measured subject bounds. The descriptors record actual per-view azimuth, orbit mode, direction, yaw, projection, target, bounds and framing. Tests verify fixed and per-direction transforms, eight distinct camera positions in orbit mode, both camera classes, finite matrices and invalid-option rejection.

The existing `exportHumanoidGlb` exporter now accepts `includeDirectionalCameras: true` and an optional `cameraOptions` object. In fixed-orbit mode the eight camera nodes share the same camera pose, suitable for eight different subject-facing poses; per-direction mode emits eight genuinely different camera azimuths for a turntable. It temporarily attaches all eight named Three.js cameras to the humanoid export root, exports real glTF camera nodes with direction, subject yaw, actual camera orbit, orbit mode, elevation, projection and framing metadata in node extras, then detaches the temporary camera objects in a `finally` path. Export validation rejects a GLB that does not contain all eight expected directional camera nodes. The option is off by default so existing compact GLB exports remain unchanged.

This camera-bearing GLB is a portable model-plus-view rig, not eight raster images, a sprite atlas, or eight independently skinned character meshes. The renderer adapter must still apply each subjectFacingYawDeg to the character for rendering, render only the selected views, preserve provenance, hash the resulting bytes, decode them, import the output and test target-scene framing. The camera-node export is covered by the official glTF validator and a GLTFLoader round-trip test. Do not multiply every preset into an unbounded render job: the canonical task graph must select the minimum coverage required by the target gameplay mode and enforce a bounded render budget.


## 9.10 Prompt-to-humanoid production executor integration — 22 December 2026

The canonical compiler and executor now share one playable-human contract for the supported humanoid slice:

- Prompt Director player-character/model requests in 3D map to assetClass humanoid, targetSlot 3d_humanoid, taskKind model.
- Adaptive planner requests previously using the legacy 3d_hero player slot are normalized to 3d_humanoid at graph compilation. The original planner request data remains unchanged; only the executable graph resolves the alias.
- The canonical offline executeProductionPipeline now handles exactly kind model + target 3d_humanoid by calling the existing generateHumanoidAsset and exportHumanoidGlb. This emits a real GLB 2.0 with the canonical skin, animation clips, and eight named glTF directional camera nodes. Other model targets (NPC, arbitrary prop, terrain/environment) are not falsely treated as supported humanoid output; their independent geometry generators remain open.
- The generator prompt is extracted from the prompt template's ORIGINAL USER BRIEF section, and the art-style adapter maps the existing prompt styles to the supported humanoid material profiles. Generation uses a stable seed derived from task ID, target and prompt hash, not the retry attempt.
- Output bytes pass the canonical artifact verification (format/container inspection, byte length and SHA-256) before persistence. The executor can persist to the existing IndexedDB AssetRegistry, uses an idempotency key derived from run/task/content hash, and reads the bytes back to recheck their length and SHA-256 before the task is marked succeeded. When IndexedDB is unavailable, the report explicitly says bytes were verified in memory only; it does not claim durable storage.
- Transient persistence failures retry the deterministic task with the same artifact hash and stable persistence idempotency key.
- Unified Media Studio now feeds its selected 2D/2.5D/3D dimension and art style into the actual DAG preview, and displays verified humanoid GLB reference, byte size, truncated hash and generation notes after a run.

### Headless and visual-quality boundary

The Three.js GLTFExporter uses DOM Canvas APIs to encode DataTexture maps. In a runtime without document (for example the current Node executor), the exporter temporarily detaches raster base-color/normal/roughness/metalness texture maps, emits scalar PBR material factors and writes headlessTextureMapsOmitted: true on the exported mesh node. The source humanoid material maps are restored in a finally path. A Blob-backed FileReader compatibility shim permits GLB binary export in this headless runtime.

This means the headless executor produces a structurally validated, skinned GLB with real geometry/camera nodes and scalar PBR materials; it does not include the generated raster material maps or prove artist-grade photorealism. A browser runtime with a working Canvas encoder can include the generated maps. The GLB remains a model/view rig, not eight raster PNG/WebP renders or a sprite atlas. Rendering, perceptual review, skin/face/hand/foot topology, retopology, UV quality, texture bake, deformation, animation coverage, gameplay scene binding and Android API 21 device profiling are still separate acceptance gates.

End-to-end tests exercise both compiler entry paths (Prompt Director and adaptive planner), generate a real GLB, inspect the GLB 2.0 header and all eight direction camera nodes, validate the byte artifact, force one transient persistence error, and assert the same SHA-256/idempotency key is reused on retry. These tests prove this specific humanoid task path only; they do not imply every 3D asset category or complete generated game is production-ready.

### 9.11 Materialized eight-direction image artifacts

The existing humanoid generator now exposes `renderHumanoidDirectionalViews(asset, renderer, scene, options)`. It consumes the canonical eight subject-facing yaw transforms and a caller-owned Three.js scene/renderer, renders each direction sequentially, captures actual PNG/WebP canvas bytes, enforces dimension/pixel/per-view/aggregate byte budgets, recomputes SHA-256, runs the existing generation-artifact verifier, and compares decoded PNG/WebP dimensions to the requested canvas dimensions before returning an artifact. Temporary cameras are removed and subject orientation plus renderer dimensions/pixel ratio are restored in a `finally` path.

`HumanoidGeneratorPanel` exposes an `8-direction PNGs` export. It reuses the active preview WebGL renderer/context, avoiding a second GPU context during export. It renders a transparent-background orthographic 512×512 set at a fixed camera orbit and 10° elevation, then packages the eight directional images, a manifest with per-view yaw/format/dimensions/byte length/SHA-256, and a perspective camera-bearing GLB (50 mm / 24 mm sensor model, per-direction orbit, 25° elevation) into one ZIP archive. The existing GLB camera exporter remains the canonical model/view-rig owner. This is a real raster artifact path, not merely a planner descriptor or camera-node declaration.

The current export is a baseline directional sprite set, not a complete photoreal production pipeline. Its generated source geometry remains the existing smooth-metaball humanoid with a 29-bone rig and bounded semantic PBR regions. Eight-view pixel consistency, facial/hands/feet anatomy fidelity, hair/cloth simulation, advanced retopology, animation-state sprite sheets, target-scene lighting and physical low-end Android profiling still require separate evidence. The renderer accepts perspective or orthographic projection and fixed or per-direction camera orbit; the UI's default sprite export intentionally selects orthographic/fixed for consistent gameplay scale. Do not label the current output artist-grade photorealism without independent visual review.

### 9.12 Humanoid prompt contract refinement — 22 December 2026

The existing `buildConstructiveAtelierText` path now adds a bounded humanoid-specific production contract to the existing `model3d`, `sprite`, and `animation` profiles only when the constructive planner classifies the brief as humanoid. The contract makes the previously implicit atelier requirements explicit in the prompt: Loomis cranial sphere/cross-contours and jaw wedge, Bridgman interlocking masses, Vilppu gesture, Hogarth joint-to-mass anatomy, Reilly facial rhythm, Asaro planar transitions, Bargue comparative measurement, and Gurney value/gamut/light separation. It names measurable facial and body landmarks, eight subject-facing azimuths, three review elevations, orthographic gameplay scale locking, perspective camera metadata, and view-consistency failure conditions.

When the user supplies approved reference imagery, the prompt requests local facial-landmark geometry for proportion/expression fitting only; it explicitly prohibits person identification or identity inference. The contract is a prompt-level specification, not a MediaPipe integration, facial-recognition implementation, generated anatomical mesh, or proof of visual quality. Existing prop/vehicle/creature model prompts are not given humanoid-only constraints. Regression tests cover all three humanoid profiles and verify the contract is absent for a non-humanoid model prompt.


## Directional render-state isolation — 22 December 2026

The existing `renderHumanoidDirectionalViews` owner now snapshots and restores the caller-owned Three.js renderer's active render target, viewport, scissor rectangle, scissor-test flag, drawing-buffer size, and pixel ratio. During capture it explicitly renders to the canvas/default framebuffer with a full-output viewport and disabled inherited scissor clipping. Cleanup runs from the existing `finally` path, including artifact verification failures.

Regression coverage exercises both successful capture and a rejected artifact while asserting that the editor's non-default render target and clipping state are restored. This is renderer integration hardening only: it does not improve the source humanoid geometry, prove visual photorealism, or close the outstanding atlas/gameplay/device acceptance work.


## Humanoid camera coverage matrix — 22 December 2026

The canonical humanoid camera builder now has an opt-in `buildHumanoidCameraCoverageSet` API. Its bounded default matrix contains 96 real Three.js camera descriptors: eight subject-facing directions (0–315° in 45° steps) × three supported camera elevations (10°, 25°, 45°) × two projections (orthographic and perspective) × two independent camera-orbit modes (fixed and per-direction). Each descriptor has a stable coverage ID keyed by direction, elevation, projection, orbit mode and actual camera-orbit azimuth; camera `userData` also records facing yaw, FOV/sensor model or orthographic framing, target and measured bounds.

The existing `buildHumanoidDirectionalCameraSet` and default eight-camera GLB export remain unchanged. The Humanoid Generator ZIP export opts into the 96-camera coverage GLB and records the matrix in its manifest; the eight 512×512 orthographic PNGs remain the actual raster sprite artifacts. The perspective 50 mm / 24 mm sensor camera configuration remains explicitly represented in the matrix.

Regression coverage checks all 96 unique descriptors, finite camera/projection matrices, metadata alignment, invalid matrix rejection and GLB camera-node/coverage-ID round-trip with glTF validation.

**Evidence boundary:** the 96 entries are camera nodes/descriptors, not 96 rendered images. They do not prove anatomical fidelity, camera-specific pixel quality, playable sprite atlas/animation-state coverage, automatic production-DAG raster binding or Android device performance. Those acceptance items remain open.


## Humanoid animation × eight-direction raster export — 22 December 2026

The canonical humanoid renderer now exposes `renderHumanoidAnimationDirectionalViews`. It samples one to four explicitly selected existing animation clips at two to eight bounded timestamps and renders all eight subject-facing directions for every frame, using the same caller-owned WebGL renderer, camera builder and actual-byte image verifier as the neutral-pose exporter. Looping clips sample `[0,duration)` to avoid a duplicate seam frame; one-shot clips include both endpoints. Before rendering, it performs a bounded pose prepass across all selected clip/time samples and all eight facing yaws. `SkinnedMesh.computeBoundingBox()` captures the currently deformed vertices, and their transformed world-space bounds are unioned into one fixed camera framing box; every frame/direction therefore uses the same subject target and scale instead of following per-pose bounding-box jitter. The helper returns independent PNG/WebP frame artifacts with clip name, frame index/count, sample time, direction, dimensions and recomputed SHA-256. It snapshots and restores the rig's bone transforms, root rotation, and pre-existing skinned-mesh bounding box/sphere caches; renderer state restoration remains owned by the existing eight-direction renderer.

The Humanoid Generator panel adds an export action for the currently selected clip: 8 directions × 8 frames (64 separately stored 256×256 images), one clip per archive, a 32 MiB aggregate artifact budget and a manifest that preserves timing/loop/direction metadata. This is a frame sequence package, not yet a packed sprite atlas, a multi-clip action bundle, or an automatically bound production-DAG/gameplay artifact. No claim is made that the procedural source animation is anatomically polished; animation visual review and low-end device profiling remain separate acceptance gates.


## Curated external repository review — 22 December 2026

The following ten repositories were reviewed as implementation and architecture references for prompt evaluation, 3D/humanoid production, real-time rendering, procedural materials, and multimodal workflow orchestration. This is a curated cross-category set, not a star-count ranking. Repository source license does not automatically cover bundled assets, models, weights, datasets, generated outputs or dependencies.

| Repository | Relevant mature capability | Source license observed | MungilEngine adoption decision |
|---|---|---|---|
| [Three.js](https://github.com/mrdoob/three.js) | WebGL/WebGPU scene graph, cameras, materials, animation, loaders/exporters | MIT | Continue using the existing Three.js owner; adopt relevant camera, renderer-state, animation and GLB conformance patterns. Do not create another render abstraction. |
| [Godot Engine](https://github.com/godotengine/godot) | Integrated 2D/3D scene authoring, animation, runtime and multi-platform export | MIT | Use scene/import/runtime acceptance patterns and interchange tests; do not embed a second game runtime. |
| [Bevy](https://github.com/bevyengine/bevy) | Data-oriented ECS, modular systems, scheduling and resource ownership | MIT OR Apache-2.0, with per-file/asset notices | Use ECS scheduling and ownership principles where they fit the existing Mungil architecture; do not import a competing Rust runtime. |
| [Blender](https://github.com/blender/blender) | Full 3D modeling, rigging, animation, simulation, rendering, compositing and video pipeline | GPL-3.0 overall; individual files may differ | Consider a separately installed/headless interchange adapter (GLB/USD/FBX) for artist-grade authoring and QA. Do not copy Blender code into the TypeScript engine core without a license decision. |
| [ComfyUI](https://github.com/Comfy-Org/ComfyUI) | Node-graph image, video, audio, 3D and vision workflows; reproducible JSON workflows and API | GPL-3.0 | Use workflow JSON/API through an optional provider adapter; do not embed GPL source into core or make it a required mobile dependency. |
| [MPFB2](https://github.com/makehumancommunity/mpfb2) | Parametric human modeling, rig selection, IK/FK, procedural skin/eyes and asset library | GPL-3.0 for source; bundled assets have separate terms | Use as an external human-reference/export and visual-benchmark tool. No source or bundled assets are copied into MungilEngine; inspect each asset license and generated-content terms independently. |
| [Promptfoo](https://github.com/promptfoo/promptfoo) | Prompt/agent/RAG evaluation, provider comparison, red-team checks and CI | MIT | Candidate optional development/CI harness after dependency and offline-policy review; keep the runtime independent. |
| [DSPy](https://github.com/stanfordnlp/dspy) | Typed/composable LM programs and metric-driven prompt/weight optimization | MIT | Adopt evaluation and optimization methodology conceptually. Do not import the Python execution runtime into the TypeScript/mobile core. |
| [Langfuse](https://github.com/langfuse/langfuse) | Prompt versions, trace/evaluation observability and OpenTelemetry-based integration | MIT outside `ee/`; Enterprise License applies to designated `ee/` portions | Prefer the existing bounded privacy-safe trace contract first. Any optional external exporter must redact prompts/secrets by default and require explicit telemetry policy/consent. |
| [Material Maker](https://github.com/RodZill4/material-maker) | Procedural texture graphs, node-based materials and 3D model painting | MIT unless a file specifies otherwise | Use procedural material graph patterns and texture-validation fixtures. Integrate interchange only where it adds a tested gap; do not add a parallel material registry. |

### Integration and compliance guardrails

- No third-party source code, model weights, datasets, textures, rigs or example assets were copied by this review. It is a reference audit and adoption decision, not a mass merge.
- Prefer stable interchange contracts (GLB/glTF, image/audio/video formats, versioned workflow JSON, explicit manifests and SHA-256 provenance) over code-level coupling.
- GPL tools (Blender, ComfyUI, MPFB2) must remain separately installed/served processes or user-selected external tools unless a future legal review approves another distribution model. Network/process separation is not a substitute for checking actual license obligations and deployment details.
- Audit each model/weight/dataset and bundled asset separately; an MIT/GPL repository license does not relicense third-party content.
- New dependencies require a demonstrated gap, maintenance review, supply-chain review, license approval, Android/Web bundle impact and exact-head tests. Do not bring Python/PyTorch/Blender/ComfyUI server dependencies into the low-memory Android runtime.
- Existing Mungil owners remain canonical: Three.js renderer/humanoid generator, prompt compiler/Prompt Director, provider registry/router, production compiler, asset registry and deterministic offline QA.



## Directional animation atlas and 2D gameplay binding — 22 December 2026

The existing animation frame export now also composes a single 8×8 directional sprite atlas: eight animation frame columns by eight facing-direction rows, each cell 128×128. `composeDirectionalAnimationAtlasRgba` validates the complete 64-frame matrix, exact direction order, input PNG bytes/dimensions and memory budgets; it decodes one frame at a time and downsamples with alpha-premultiplied box filtering to avoid transparent-edge halos. The panel tries browser WebP encoding at decreasing quality, then decodes the final encoded file again and verifies actual MIME, 1024×1024 dimensions and RGBA byte length before computing SHA-256 and enabling binding; the ZIP manifest records exact MIME/quality/bytes/hash. The PNG encoder is the compatibility fallback; it remains exportable but is not marked as mobile-bindable when it exceeds the canonical 512 KiB sprite ceiling.

An explicit `Bind atlas to 2D Hero` action uses the existing `BoundedLiveAssetBridge.importBytesAndBind` and canonical `2d_hero` slot. The bridge accepts only PNG/WebP with 1024×1024 dimensions, exact 8×8/128px layout and 16–1000ms frame duration, and enforces the canonical sprite byte ceiling before writing cache/vault/registry state. Atlas binding also requires a successful IndexedDB vault write; it is not reported as bound when persistence fails. Same-ID image replacement invalidates cached image objects and uses per-asset read/decode epochs so an older pending IndexedDB read or image decode cannot overwrite newly imported bytes. It persists the direction/frame contract with the slot binding; hydration revalidates metadata and permits it only for 2D hero/enemy/companion image slots. Replacing an existing hero binding requires explicit confirmation.

The canonical 2D `GameViewport` reads the existing `2d_hero` binding and resolves an 8-way source rectangle from player velocity/facing and elapsed time. Directional art is not horizontally mirrored (unlike legacy single-image sprites); animation frames advance by the manifest duration and loop/clamp according to the declared one-shot/loop mode. No extra runtime, asset registry or renderer is introduced.

**Evidence boundary:** current UI flow exports and can bind one selected humanoid clip (8 directions × 8 frames) to the 2D Hero slot. It is not yet a multi-action idle/walk/run/jump/attack state atlas with action selection, nor does this 2D slot bridge every generated GameSpec/scene or 3D gameplay system. Visual pixel review, production DAG raster artifact nodes, other gameplay slots, physical Android API 21/low-memory measurements and photoreal anatomy approval remain separate acceptance gates.


## Four-state humanoid directional gameplay atlas — 22 December 2026

The existing directional atlas compositor now supports a bounded multi-action layout while preserving the schema-v1 single-clip atlas. Schema v2 packs four canonical action states—`idle`, `walk`, `jump`, and `attack`—into one 512×2048 atlas: eight frame columns × 32 direction/state rows, with 64×64 cells. Each action owns eight consecutive directional rows and has its own clip name, row offset, frame duration and loop policy. Frame capture reuses the canonical humanoid animation exporter, with per-clip sampling so Idle/Walk loop while Jump/Attack are one-shot. One shared deformation-aware camera bounds box is used across all 256 frames.

The existing 2D `GameViewport` maps its current gameplay state to an action key (attack timer, jump phase, movement, idle), and the existing sprite resolver selects the row/frame from state, velocity/facing and elapsed time. The v1 single-animation slot contract remains accepted; v2 metadata is validated against exact 512×2048 dimensions, 64px cells, 32 rows, four unique ordered actions, row offsets, durations and loop flags. The canonical sprite byte ceiling still gates binding; atlas export remains available when the compressed result exceeds it, but gameplay binding is refused.

This covers the current 2D Hero simulation's idle/walk/jump/attack states. It does not imply all GameSpec genres, enemies/companions, other scene runtimes, production DAG outputs or 3D animation state machines use this atlas. Visual pixel review and physical low-end Android acceptance remain separate requirements.


## Four-state atlas action-clock correction — 22 December 2026

The four-state 2D Hero atlas uses action-local clocks for one-shot clips. Jump elapsed time is derived from the existing fixed-step player's vertical velocity and the same canonical gravity/launch constants used by stepBowoWorld; Attack elapsed time is derived from the existing slash countdown. The shared constants also determine each one-shot state's eight-frame playback interval. The live viewport therefore restarts Jump/Attack at frame zero when the simulation action begins, even if the atlas was bound long before. Idle/Walk remain loops using the established binding-relative clock.

This is deliberately scoped to the current Bowo 2D gameplay simulation; other scenes or game genres must supply their own authoritative action-progress signal rather than inheriting Bowo timings. Tests exercise start, midpoint, terminal progress, clamping and restart. This correction does not establish general 3D state-machine integration or complete prompt-to-playable delivery.


## Execution update — 22 December 2026

**Focused implementation under review:** [PR #594](https://github.com/bowoheru37-crypto/MungilEngine/pull/594) adds a deterministic craniofacial construction scaffold to the existing humanoid generator. It derives bounded jaw-width and facial mass placement from the existing Loomis head-unit, jaw-wedge, cranial-yaw and cranial-pitch metrics, then feeds the masses into the existing MarchingCubes mesh owner. The existing single-mesh, 29-bone rig, animation and GLB export contracts are preserved.

The scaffold currently provides twelve geometric guide landmarks (cranium, brow, eye centers, nose, mouth, chin, jaw angles and ear attachments). These are procedural guides, not landmarks detected from a user reference image. This work does **not** implement facial identity recognition, reference-image landmark fitting, artist-grade retopology, facial expression rigging or photorealistic reconstruction. Do not mark those capabilities complete.

**Acceptance required for this increment:** exact-head Web/TypeScript CI including the humanoid generator test, CodeQL and Dependency Review must pass. Android/API 21 checks must be explicitly executed when CI scope filtering skips them. Visual review must compare all eight directions and representative camera elevations; no automated geometry assertion is a substitute for perceptual approval.

**Next procedural gates:** reference-image landmark fitting must be opt-in, consent-gated and local; use geometry-only landmarks and do not identify people or retain biometric identity templates. Then validate facial topology, manifoldness, UV coverage, skinning/deformation, material response, directional silhouette consistency, GLB readback, artifact hashes, memory and frame-time on target mobile hardware. The broad Prompt Studio / AI pipeline / Workbench / Firebase / cloud-save / asset migration / media decoder / scene editor workstreams remain governed by their existing owners and acceptance criteria; this focused PR does not close them.


## Craniofacial landmark refinement — 22 December 2026

PR `work/craniofacial-landmark-refinement` expands the existing procedural head scaffold from 12 to 34 named geometry landmarks and 25 bounded isosurface masses. The additions cover glabella/nasion, inner and outer canthi, zygion, alare, subnasale, philtrum, vermilion-center guides, stomion, mouth corners, menton, gonion and tragion. Front-facing bilateral pairs are tested for symmetry; yaw/pitch continue to transform the points through the same canonical Loomis head frame used by the existing mesh masses.

This is a geometry-guide schema increment (`schemaVersion: 2`), not a facial-recognition or face-identification implementation. It does not detect landmarks from images, infer identity, store biometric templates, provide facial expressions, create anatomically complete eyes/ears/teeth, or establish photorealistic topology. The smooth-metaball generator remains the rendering owner. The additional masses are deliberately low-strength and bounded; their perceptual effect must be reviewed at mobile/hero/cinematic quality tiers before any visual-quality claim.

Acceptance for this increment requires the exact-head humanoid generator tests, Web Node 22/24/26 type-check/build, security/CodeQL and artifact smoke checks to pass. Visual review must still inspect the exported GLB from all eight facing directions and relevant elevations. Android/API 21 device performance is a separate gate when path filtering skips mobile tests.

## Gesture/contrapposto centerline execution — 22 December 2026

The existing humanoid generator now applies a deliberately bounded horizontal centerline offset derived from the existing Loomis/Vilppu metrics. The same deterministic sampler is used when placing the existing MarchingCubes masses and when adjusting local X translations on the existing 29-bone rig's rest pose. It consumes the planner's ribcage tilt, opposing pelvis counter-tilt and C/S/I line-of-action family. Only rest-pose translations are changed; the animation quaternion tracks, bone count, single mesh owner and GLB contract are retained.

The helper is bounded to 0.06 canonical input units, finite-checks its metrics and seed, and records an auditable `proceduralConstructionPose` summary on the generated root. Tests check repeatability, output bounds, invalid inputs, and a generated mobile-tier asset's rig validity. This is a first executable gesture/centerline pass—not full Vilppu anatomical deformation, physically solved contrapposto, a pose-aware skinning solver, or a replacement for a hand-authored animation. Rotation of the ribcage/pelvis bones and nonlinear volumetric deformation remain unimplemented because they require rest-pose-aware animation retargeting and additional deformation QA.

The 8-direction facing/camera system remains a separate camera/turnaround contract: camera azimuth is not a guarantee that a single generated pose has been rendered and perceptually approved in all 8 subject-facing directions. Visual acceptance, mesh topology/UV review, facial expression rigging, retopology, and low-end Android device profiling remain independent gates.

## Consolidated merged status — 22 December 2026

The focused increments are now on canonical `main`: PR #594 (`7acb013c`) added the first bounded craniofacial guide; PR #595 (`96bf23fd`) expanded its metadata to 34 landmarks/25 masses and aligned the atelier prompt contract; PR #596 (`4115aade`) applied a shared bounded Loomis/Vilppu centerline sampler to existing MarchingCubes masses and 29-bone rest-pose translations; PR #597 (`b411fbc7`) verified actual offline raster and WAV byte payloads inside the canonical production DAG.

Do not overstate the result. The humanoid mesh remains smooth-metaball/MarchingCubes; facial landmarks are geometry guides, not pixel-detected measurements; no facial identity-recognition feature or MediaPipe model adapter is present. The current gesture execution changes bounded centerline X positions, not a complete ribcage/pelvis rotation or muscle/deformation solver. The four-action eight-direction atlas and 2D Hero gameplay resolver already exist, but that path does not automatically cover every genre, enemy/companion slot, scene runtime or provider-generated DAG artifact.

PR #597's offline fallback test proves raw local PNG/SVG/WAV bytes are re-hashed and structurally inspected before the test persistence callback. It is deliberately distinct from live provider retrieval and from the synthetic descriptor-only golden-prompt QA corpus. Provider byte retrieval, durable distributed execution/resume, visual human acceptance, facial reference fitting, anatomical topology/UV/deformation and physical Android API 21 device profiling remain separate gates.


## 9.11 Optional MediaPipe facial-landmark fitting

The canonical src/engine/humanoidAnatomy.ts adapter now accepts a dependency-free MediaPipeFaceReferenceInput at the existing buildCraniofacialConstruction owner. generateHumanoidAsset exposes the same opt-in input as faceLandmarkReference; no parallel face generator, mesh owner, identity service or persistent biometric store is introduced.

The adapter follows the [MediaPipe Face Landmarker result contract](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker): normalized x/y coordinates with z depth scaled relative to x. It accepts both 468- and 478-point meshes for compatible Face Mesh sources. The caller supplies detected landmarks and original frame dimensions. Provider/model loading, image capture, consent and lifecycle stay outside the low-memory engine core; no @mediapipe/tasks-vision runtime or face model is downloaded/bundled.

The adapter validates every supplied coordinate, frame dimensions, required landmark presence, 3D face width and 3D eye span. It normalizes the reference face to a bounded 0.29-unit canonical width, accounts for an explicitly declared mirrored input, and builds an orthonormal face basis: bilateral eye centers define right, the eye-to-chin vector defines vertical after projection, and the cross-product face normal is oriented using the nose. It projects all points into this face-local basis, canonicalizing sparse reference yaw, pitch and roll, and records pose estimates plus minimal source-count/mirror provenance. It fits 15 semantic anchors (eye centers, brow, nose bridge/tip, mouth/lips, chin, jaw and cheek anchors) into the existing Loomis/Asaro/Reilly guide and bounded subsets of the existing 25 MarchingCubes facial masses. It does not create a second mesh or alter the canonical 29-bone rig. A deterministic limit of ±0.12 local units per mass displacement prevents malformed or oblique captures from exploding the isosurface.

This is facial landmark detection/geometry fitting, **not facial identity recognition, identity matching, authentication or demographic inference**. The raw input landmark array and source image are not copied into generated metadata; only the resulting character geometry and minimal adapter provenance (provider, source landmark count, fitted-anchor count, mirror flag) are returned. Callers must obtain informed permission before analyzing a person's face, keep source-image lifecycle local and transient, and avoid retaining biometric templates. The adapter does not independently infer consent.

The current fit is a sparse proportional scaffold with landmark-derived yaw/pitch/roll canonicalization. It is not a dense 3D morphable-model reconstruction, expression rig, neural texture reconstruction, artist-grade retopology, or proof of photorealism. It can fail under occlusion, extreme profile views, large expressions or poor relative-depth estimates. It does not consume MediaPipe's optional facial transformation matrix or blendshape output. Further work requires calibrated expression controls and dense surface correspondence only after dedicated golden fixtures, reference licensing/privacy review and visual acceptance.

Regression tests cover 468/478 input, reference-to-mass propagation, mirrored metadata, malformed counts, dimensions, NaN coordinates, bounded output and generator integration. Prompt profiles for humanoid model/sprite/animation tasks now mention the optional MediaPipe geometry boundary only when an approved local result is supplied. No external face-recognition model, model weights or repository code was imported.

## Procedural PBR eye-detail assemblies — PR #603

Merged PR #603 adds a small eye-detail layer to the existing humanoid owner. For the realistic and semi_realistic styles only, two eye groups are parented to the existing Head bone and reuse shared geometry for sclera, iris rim, iris, pupil, corneal highlight and static upper/lower eyelid contour curves. Eye centers come from the canonical craniofacial landmarks; placement is bounded and uses the same head-unit scale and yaw/pitch convention. The existing MarchingCubes body mesh, 29-bone rig, animation library, PBR surface-map pipeline, camera coverage builder and GLB exporter remain the owners. No additional bones, renderer, asset registry, runtime or package are introduced.

The renderer selects a restrained brown iris by default and honors explicit eye-color words in English and Indonesian. Mesh detail resolution is tier-bounded (12/18/24 radial segments for mobile/hero/cinematic). Geometry and materials are disposed together with the generated humanoid asset. Tests cover both sides, eyelid contours, requested iris color, GLB readback/validation, resource disposal, and that non-realistic styles allocate no eye-detail geometry.

**Capability boundary:** this is a procedural eye-detail assembly, not full eyelid surface topology or dynamic lid deformation, tear ducts, lacrimal structures, gaze tracking, blink/expression rigging, pupil response, dense facial retopology, neural reconstruction, or artist-grade photorealism. Facial landmarks remain geometry fitting only; they are not used for identity recognition or matching. A complete photoreal face still requires anatomically coherent eyelids/orbits, surface topology and UVs, expression deformation, skin/eyelash/eyebrow/hair assets, calibrated material response and human visual review across all eight directions and camera elevations. The change must not be described as photorealism acceptance.

## Bounded procedural hand and foot detail geometry — PR #604

The existing `src/engine/humanoidGenerator.ts` owner now adds a five-digit detail layer for each hand and a five-toe detail layer for each foot when the selected art style is `realistic` or `semi_realistic`. The generator creates two merged surfaces per hand (digit volume and nail plates) and two per foot; total metadata is two hands, ten fingers, two feet and ten toes. Detail meshes are attached to the existing `Hand` and `Toes` bones and use tier-bounded low-poly ellipsoid construction. The core MarchingCubes body mesh, 29-bone skeleton, animation library, PBR surface pipeline, direction/camera coverage and GLB exporter remain unchanged. No extra bones, runtime or asset owner is introduced.

The existing humanoid prompt contract now requests five distinct digits, readable phalanx taper/knuckle rhythm, natural webbing/negative spaces, dorsal nail placement, thumb opposition and plausible toe-length progression. Tests validate realistic-style creation, all four appendage meshes on both sides, attachment to canonical bones, GLB structural validation, disposal, unchanged bone count, zero appendage allocations for non-realistic styles and inclusion of bone-parented fingers/toes in the shared animation camera bounds. The animation exporter now unions local bounds from attached detail meshes at every sampled pose and all eight facings, preventing accessories from being cropped by a body-only SkinnedMesh bound.

**Capability boundary:** the merged appendage surfaces follow the wrist/hand and toes/foot bones as rigid details; they are not independently articulated phalanges, finger IK, grip poses, tendon/muscle deformation, detailed nail beds or a complete hand/foot retopology. This increment improves readable five-digit silhouettes and exportable geometry but does not prove anatomically exact photoreal hands/feet or visual consistency under every animation and camera view. Full finger articulation must be a separate rig-contract change with retargeting and animation acceptance; do not silently increase the canonical 29-bone rig here.

## Rendered 96-view humanoid camera coverage — PR #606

The existing `buildHumanoidCameraCoverageSet` produced 96 real camera descriptors/matrices, but those descriptors alone were not 96 rendered image artifacts. PR #606 adds `renderHumanoidCameraCoverageViews`, which reuses the canonical eight-direction WebGL renderer sequentially for the full matrix: eight subject facings × elevations 10/25/45 degrees × orthographic/perspective × fixed/per-direction camera orbit. Each image is encoded to PNG/WebP, re-hashed with SHA-256, and checked for actual MIME, bytes and dimensions. The renderer, viewport, scissor, render target and character pose are restored for every batch; output has bounded per-view and cumulative byte budgets.

The existing Humanoid Generator export now packages the eight 512×512 orthographic gameplay views separately from 96 256×256 camera-review images, plus the 96-camera GLB rig and manifest with each view's direction, subject yaw, camera azimuth, elevation, projection, orbit mode, byte length, hash and path. Camera-review images are evidence for angle/identity/continuity inspection; they are not additional playable animation frames. The mobile/gameplay sprite path remains the existing eight-direction atlas and its canonical byte ceiling.

**Capability boundary:** this adds actual still-image coverage for the already specified camera matrix. It does not create a new renderer, animation system or gameplay runtime, and it does not prove human visual quality, photoreal anatomy or physical API 21 performance. Full coverage is an explicit export action, not a per-frame gameplay operation. Image review resolution and archive budgets are deliberately lower/bounded to avoid unbounded allocations on mobile browsers.

## Merged MediaPipe landmark yaw/pitch/roll canonicalization — PR #607

PR #607 merged as `a484acd99b89fc7ea20948d5fc8f45b644e0eec1`. The existing `src/engine/humanoidAnatomy.ts` owner now creates a face-local orthonormal basis from bilateral eye centers, an eye-to-chin vertical vector orthogonalized against the eye axis, and a face normal oriented by the nose. It projects the supplied normalized 468/478 x/y/z landmarks into this basis before fitting the existing 15 semantic anchors and bounded MarchingCubes facial masses. Pose provenance includes reference yaw/pitch estimates and image-plane roll. It remains a sparse landmark fitting method; it does not consume the optional MediaPipe 4×4 facial transformation matrix or blendshape outputs.

Regression tests cover a synthetic yaw 28° / pitch −17° / roll 21° rigid pose, canonical anchor invariance, horizontal mirror invariance for named left/right anchors, 468/478 landmark compatibility, malformed inputs, bounded mass movement and GLB metadata/privacy. Exact-head Web Node 22/24/26, type-check, build, configured CodeQL analyzers and Dependency Review passed. Android scope validation passed; Android build, instrumentation and API 21 jobs were skipped by path scope. Cloud Run container build/start/HTTP smoke passed; deployment itself was skipped because deployment configuration was unavailable.

**Capability boundary:** pose canonicalization does not make the sparse mass scaffold a dense morphable face model, camera-calibrated reconstruction, expression rig, artist-grade retopology or photorealistic accepted asset. Occlusion, extreme profiles, expression changes and relative-depth errors remain failure conditions requiring separate fixtures and visual review. This is geometric landmark fitting only, not identity recognition, identity matching, authentication or biometric-template persistence.

## Merged 2D enemy and companion directional atlas consumption — PR #608

The existing `GameViewport` owner now reads the canonical `directionalSpriteSheet` metadata from existing `2d_enemy`, `2d_companion` and `2d_hero` bindings. Story enemies resolve eight directions from fixed-step Bowo enemy velocity, use the simulation's attack telegraph for the v2 Attack action when present, and select Idle/Walk through the declared per-action duration/loop metadata. Arena enemies and the Co-Play companion resolve eight directions from their simulation movement vectors; the Arena hero also consumes the same metadata. A small fixed-step velocity is added to the existing ArenaCompanion state so it faces correctly while moving; no frame-loop position differencing or second animation clock is introduced. When no validated directional metadata exists, the prior static-image and baked-sprite fallback remains intact.

**Capability boundary:** this wires current 2D Story/Arena/Co-Play renderer paths. It does not certify all generated genres, every scene or runtime, 3D humanoid rigs, or visual identity quality. Existing 8×8/8×32 atlas schema validation, sprite byte ceilings and canonical asset vault/registry remain authoritative. PR #608 merged as `637611b603cd253450478df3a5ab6e9f1f4d3039` after exact-head Node 22/24/26 tests/type-check/build, all configured CodeQL analyzers, Dependency Review and Cloud Run container smoke passed. Android source compilation/instrumentation/API 21 and physical device visual acceptance were not exercised by the TypeScript-only path.


## Non-pixel procedural visual output and photoreal asset acceptance — 2026-12-22

This section makes the output requirement explicit for the prompt → procedural image/model → game-asset path. It extends the existing owners and does not create a second renderer or asset pipeline.

### Non-pixel-grid output contract

For realistic, semi-realistic, painterly, vector-like, cinematic and general procedural image outputs:

- Generate from continuous geometry, vector paths, signed-distance/implicit fields, continuous material coordinates or a high-resolution raster target. Do not construct the source image on a low-resolution pixel grid and enlarge it with nearest-neighbour sampling.
- Use linear-light shading/compositing where applicable, physically coherent normals, anti-aliased coverage, subpixel edge treatment and appropriate texture filtering/mipmaps.
- Keep the authored resolution independent of the final display resolution. Downsample with a defined high-quality filter only after rendering; never upscale a pixel-grid intermediate as the default path.
- Preserve smooth gradients, curved contours, fine silhouette transitions and material microstructure without introducing a visible square-cell pattern.
- The legacy pixel-art rasterizer remains a distinct explicit art-style mode for backward compatibility. It must not be selected by the realistic/procedural default, by photorealism prompts, or as a silent fallback when a continuous renderer/provider is unavailable. A missing renderer is a blocked/unsupported result, not permission to substitute pixel art.
- Tests must inspect decoded output dimensions, alpha bounds, edge continuity and frequency/aliasing regressions using licensed deterministic fixtures. A file extension or descriptor alone is not proof of non-pixel rendering.

### Photorealism is a multi-stage acceptance target

Loomis, Bridgman, Vilppu, Hogarth, Reilly rhythms, Asaro planes and observational construction are complementary design constraints, not interchangeable algorithms. They guide proportion, gesture, mass, planes and anatomy; they do not by themselves create realistic skin, eyes, hair, cloth or lighting.

The existing constructiveDrawing, humanoidAnatomy, humanoidGenerator, proceduralSurfaceMaterials, animation and glTF owners remain canonical. Incremental work must improve those owners and retain deterministic seed behavior. Photorealism acceptance requires all of the following evidence, not merely a prompt keyword or a realistic enum:

1. Construction: head-unit proportions, gesture/line of action, ribcage/pelvis counter-tilt, joint landmarks, weight-bearing balance and plausible anatomical attachment.
2. Face: craniofacial planes, orbital sockets, eyelid surface topology, tear-duct/eyelash regions, nose cartilage/bridge/tip, lip volume, jaw transition, ears, facial asymmetry and coherent expression deformation.
3. Body: muscle-group volumes, tendon/joint transitions, hands/fingers with independent articulation, feet/toes, skin folds and deformation that remains plausible through the full motion set.
4. Materials: calibrated base colour, roughness, normal and displacement/detail response; skin subsurface approximation, eye wetness/cornea, hair strand/clump hierarchy, fabric weave/folds and metal response.
5. Lighting/render: environment and key/fill/rim controls, colour management, tone mapping, shadow quality, anti-aliasing, physically plausible highlights and reproducible render settings.
6. Continuity: identity anchors and silhouette remain stable across all eight facings, the camera elevation/projection matrix, expressions and animation frames.
7. Delivery: validated GLB, textures, rig, clips, manifest, hashes, bounds, material/texture budgets and import/runtime checks.

Sparse MediaPipe Face Landmarker landmarks may be used only as consented geometric reference fitting. They are not facial recognition, identity verification, biometric matching or a basis for inferring who a person is. Do not persist raw frames/landmarks or derive identity templates. If actual identity recognition is ever proposed, it requires a separate privacy/legal/security review and explicit product approval; it is not needed to create consistent fictional characters.

### Eight-direction and camera acceptance matrix

The eight gameplay facings remain the canonical order: front 0°, front-right 45°, right 90°, back-right 135°, back 180°, back-left 225°, left 270°, front-left 315°. Subject yaw and camera orbit are independent variables:

- Fixed orbit: rotate the subject through eight facings while camera position remains fixed; use for directional gameplay atlases.
- Per-direction orbit: rotate camera azimuth for turntable/review coverage; do not mistake these review angles for eight gameplay poses.
- Orthographic: preserve scale/framing for sprites, isometric and tactical views.
- Perspective: record focal length, sensor height/fit, vertical FOV, near/far planes, elevation and target.
- Review matrix: use the existing 10°/25°/45° elevation presets and both projections/orbit modes where the full 96-view coverage is requested.

Every image artifact must carry its direction, yaw, orbit, elevation, projection, dimensions, MIME, byte length, SHA-256 and generator/seed provenance. For animation, sample the same named clip/frame convention across all eight facings and lock shared framing bounds to prevent camera jitter. A camera descriptor is not a rendered image; a rendered image is not an animation; a valid GLB is not proof of gameplay acceptance.

### Required regression and device evidence

- Golden fixtures: front/side/three-quarter and all eight directions; neutral plus representative expression; idle/walk/run/attack/hit/jump/death; at least one perspective and one orthographic camera.
- Structural checks: mesh degeneracy, normals, UV seams, material completeness, skin-weight normalization, rig hierarchy, clip channels, GLB validation and export/import round-trip.
- Visual checks: silhouette continuity, face landmark drift, eye gaze/occlusion, hand/foot deformation, material response, seam visibility, crop/scale stability and no pixel-grid aliasing.
- Security/privacy checks: consent boundary, no raw biometric retention, untrusted prompt/provider output, bounded artifact retrieval and safe import.
- Performance checks: record CPU/GPU time, peak memory, texture/geometry bytes, frame time and thermal behavior on a named Android API 21 device. Mobile preview must remain bounded; 96-view review rendering is an explicit offline/export operation, never a gameplay frame-loop task.

### Completion vocabulary

Use separate statuses: planned, implemented, structurally_validated, rendered, visually_reviewed, engine_imported, runtime_verified, and device_verified. Do not mark the photorealism objective complete until all required visual and runtime gates pass. If only structural tests pass, report structural validation only. This protects the project from overstating artist-grade realism or claiming a bug-free state without evidence.

## Continuous PBR sampling refinement — 2026-12-22

The existing realistic/semi-realistic humanoid owner now raises semantic PBR map resolution to 128×128 (`mobile`), 192×192 (`hero`) and 256×256 (`cinematic`). The four existing skin/cloth/hair/metal material sets remain the only owners; no second material pipeline or dependency is introduced. All base-colour, normal, roughness and metalness maps use linear magnification, trilinear mipmapped minification, and a bounded anisotropy request of 4 (the active graphics backend may clamp this to its supported device limit).

`validateHumanoidAsset` now rejects a realistic material set whose required texture maps are missing or configured for nearest-neighbour/coarse sampling. The generator validates the base mesh before map allocation, then revalidates after the maps have been attached; this preserves the existing transactional cleanup path while making the final quality report cover the actual material state. Deterministic PBR tests cover map resolution, sampling metadata and rejection of a deliberately nearest-filtered map.

**Evidence boundary:** this refinement improves the existing realistic humanoid material maps and guards their sampling configuration. It does not turn every procedural 2D image path into a continuous renderer, does not replace the explicit pixel-art mode, and does not prove photorealistic visual quality or Android GPU performance. Those remain separate renderer-wide, perceptual-review and device-profile gates.


## Continuous non-pixel procedural sprite implementation — 22 December 2026

The existing `pixelSpriteEngine.ts` raster owner now exposes an explicit `renderingMode` on sprite artifacts: `continuous` or `pixel-grid`. The legacy low-resolution pixel path remains opt-in through the explicit `pixel`, `retro` and `raycast` styles or an explicit `renderingMode: 'pixel-grid'`. Unpinned procedural style variation remaps those legacy selections to a non-pixel style rather than silently choosing the pixel rasterizer. The default `GenerationContext` is now `semi_realistic_pbr` with painterly surface technique; explicitly supplied user styles remain authoritative.

Continuous sprites use a bounded 24–512 output dimension (default 256), coverage-aware alpha blending for points, lines, ellipses and rectangles, and 2×2 subpixel coverage for triangles. They bypass the morphological pixel-art AA pass, dithering and default pixel outlines. The image forge keeps explicit pixel-art nearest-neighbour sampling, but continuous output uses allocation-free premultiplied-alpha bilinear sampling and a 256×256 default artifact. The existing sprite LRU applies tighter cache tiers (16 continuous entries, 4 entries above 256px, 64 explicit pixel-grid entries) to bound mobile memory pressure. `ForgedImageAsset.renderingMode` carries the actual mode to downstream consumers. Preview tiles use the same explicit mode metadata.

Regression tests cover continuous fractional-alpha edge coverage, default 256px output, non-pixel default selection, explicit pixel-grid preservation, and the legacy sprite-sheet/pixel mode. The continuous 2D renderer remains a stylized procedural rasterizer built from the existing 32-unit construction grammar; it is not an artist-grade photoreal renderer, a vector scene graph, or a substitute for the existing 3D humanoid GLB pipeline. The 3D photorealism gates (anatomical topology, deformation, visual review, artifact round-trip and API 21 device acceptance) remain separate and open.


## Procedural and multimodal media reference audit — 22 December 2026

Selection note: these ten repositories were selected for domain coverage, sustained adoption, usable implementation artifacts and/or active maintenance. This is a curated reference set, not a star-count ranking or an endorsement. GitHub star counts and push dates below are an audit-time snapshot; they are not quality, security or production-readiness proof.

| Repository | Domain / mechanism | Code and model/data license boundary | Audit snapshot | MungilEngine adoption decision |
|---|---|---|---|---|
| [Blender](https://github.com/blender/blender) | Procedural geometry, Geometry Nodes, sculpting, rigging, Cycles rendering and asset authoring. | Blender source is GPL-3.0-or-later (confirmed by repository COPYING/README; GitHub API SPDX metadata is NOASSERTION). | 24,123 stars; pushed 22 Dec 2026; active. | External authoring/rendering reference and optional headless content pipeline only. Do not embed or copy GPL implementation into the TypeScript/Android runtime. Use its procedural modeling and camera/material concepts as references. |
| [MakeHuman](https://github.com/makehumancommunity/makehuman) | Parametric human proportions, base topology, proxies, pose/expression assets and character export. | Source code AGPL-3.0-or-later; bundled assets CC0 1.0 per LICENSE.md / LICENSE.CODE.md / LICENSE.ASSETS.md. Output likeness/publicity rights still require review. | 1,717 stars; last push 19 Aug 2024; not recently pushed. | Anatomy/topology and asset-organization reference only. No source-code embedding; evaluate CC0 assets individually and retain provenance. Lower maintenance recency than the other references. |
| [MediaPipe](https://github.com/google-ai-edge/mediapipe) | Cross-platform face/body landmark tracking and real-time geometry signals. | Apache-2.0. | 38,276 stars; pushed 22 Dec 2026; active. | Use Face Landmarker for consented landmark fitting, facial proportions, expression geometry and pose alignment. This is not identity recognition, identity matching or biometric template storage. |
| [ComfyUI](https://github.com/Comfy-Org/ComfyUI) | Node-graph image/video workflows, model adapters, conditioning, inpainting, upscaling and workflow execution. | GPL-3.0; model checkpoints, LoRAs and extensions have separate licenses. | 152,456 stars; pushed 22 Dec 2026; active. | Workflow-graph and adapter interoperability reference. Keep any optional worker external; do not copy GPL source into the engine or assume every model/extension is commercially usable. |
| [InvokeAI](https://github.com/invoke-ai/InvokeAI) | Production-oriented image/video generation workflows, model management, editing and asset UX. | Application Apache-2.0; each supported model/provider has its own license and usage terms. | 29,453 stars; pushed 21 Dec 2026; active. | UX, model metadata, workflow and editing reference. Reuse only compatible Apache-licensed components after dependency/license review; do not add a parallel image pipeline. |
| [Open-Sora](https://github.com/hpcaitech/Open-Sora) | Open text/image-to-video training and inference pipeline; VAE/transformer and temporal generation. | Repository Apache-2.0; verify each checkpoint, dataset and third-party dependency separately. | 30,004 stars; last push 9 Apr 2026; active repository, less frequent recent pushes. | Video-generation architecture and evaluation reference for optional server/GPU execution. Not a mobile runtime dependency; GPU, dataset and serving costs must be bounded. |
| [CogVideo](https://github.com/zai-org/CogVideo) | Text/image-to-video generation and temporal video model tooling. | Repository Apache-2.0; README identifies CogVideoX-2B as Apache-2.0 and the 5B checkpoint under a separate CogVideoX license. | 13,419 stars; last push 4 Nov 2025; active repository with lower recent push frequency. | Video model/provider adapter reference. Pin the exact checkpoint and license; never infer that every model size shares the same terms. Server-side only. |
| [LTX-Video](https://github.com/Lightricks/LTX-Video) | Efficient video diffusion, keyframes, conditioning, temporal controls and inference workflows. | Repository code Apache-2.0; checkpoint/weights may use OpenRail-M or other version-specific terms. | 11,793 stars; pushed 2 Nov 2026; active. | Efficient video inference and conditioning reference. Validate each weight license, VRAM requirement and artifact format; use optional GPU service rather than mobile inference. |
| [AudioCraft](https://github.com/facebookresearch/audiocraft) | MusicGen text/melody-conditioned music generation and EnCodec audio tokenization/compression. | Code MIT; model weights CC-BY-NC 4.0 per LICENSE_weights. | 24,079 stars; pushed 3 Mar 2026; active repository, less frequent recent pushes. | Music generation and codec architecture reference. Do not ship the non-commercial weights in a commercial MungilEngine service without a separate commercial grant or compatible weights. |
| [F5-TTS](https://github.com/SWivid/F5-TTS) | Text-to-speech, voice synthesis and speech generation. | Code MIT; pretrained models CC-BY-NC per repository README. | 15,794 stars; pushed 18 Dec 2026; active. | TTS pipeline and evaluation reference. Model weights are not cleared for commercial use by the MIT code license; require separate permission or commercially licensed weights. |

### Integration and license guardrails

- No source code, checkpoints, weights, assets or datasets from these repositories were copied by this audit. The table records studied references and possible adaptation boundaries only.
- Keep MungilEngine's canonical GameSpec → Prompt Director → production compiler/asset graph → provider adapters → Generator QA → runtime acceptance pipeline authoritative. Do not install a second orchestrator or duplicate image/video/audio pipeline.
- For any future reuse, pin exact commit and exact model/checkpoint; review code, model, dataset, extension, asset, voice/likeness and dependency licenses independently. A permissive repository license does not grant rights to every model weight or generated likeness.
- For facial work, use geometric landmarks with explicit consent and data minimization. Do not introduce identity recognition, identity search or biometric identity templates as a character-generation dependency.
- High-compute image/video/music models remain optional server-side provider adapters; mobile runtime consumes validated, compressed artifacts. Provider success is not artifact acceptance.


## Hand and foot phalange surface refinement — 22 December 2026

- The existing realistic appendage detail owner now models the thumb and hallux with two visible phalange surface segments and the remaining four digits with three segments each, plus bounded joint-transition volumes and distal nail plates.
- Each hand and foot exposes validated mesh metadata with the phalanges-per-digit pattern [2, 3, 3, 3, 3] and a 14-segment count; both hands and both feet report 28 segments each. The existing 29-bone humanoid skeleton and GLB joint contract remain unchanged.
- This is surface-level anatomical segmentation attached to the existing hand/toes bones. It is **not** independent finger/toe skeletal articulation, tendon simulation, deformable skin or artist-approved anatomy. Those remain separate acceptance requirements.
- Non-realistic styles allocate none of the additional geometry. Mobile/hero/cinematic detail density continues to follow the existing quality-tier sphere tessellation.

## 9.13 Research refresh — 23 December 2026

A focused review of additional repositories found several useful references that complement the existing ten-repository architecture audit:

| Repository | Observed capability | Adoption boundary |
|---|---|---|
| [MakeHuman Community MPFB2](https://github.com/makehumancommunity/mpfb2) | Parametric human modeling, body/face morphs, rig choices, IK/FK, procedural skin/eyes and asset libraries. | GPL-3.0 source. Use as a separately installed artist-authoring/benchmark tool; do not transplant source or bundled assets into the TypeScript runtime without a specific license review. |
| [CharacterCreator](https://github.com/kblood/CharacterCreator) | Blender/MPFB-to-GLB character pipeline, clothing, cloth physics, animation and Three.js viewer. | Repository identifies GPL-3.0. Study the GLB sidecar, morph/joint-offset and validation workflow; no code/assets copied. |
| [SpriteCast](https://github.com/Sunghwan0112/spritecast) | 3D mannequin-guided pose consistency for eight-direction character sprites and props. | Verify the exact license, model terms and dependency provenance before reuse. Study pose-control and per-direction visual review only. |
| [3D-to-2D Sprite Pipeline](https://github.com/HardRockTech/3d-to-2d-sprite-pipeline) | Blender/Unity multi-view sprite capture with normal, height and shadow masks plus frame metadata. | Verify source and asset licenses at the exact commit. The useful pattern is a typed multi-pass render manifest, not a new Mungil renderer. |
| [SpriteKiln](https://github.com/LucasJRamos/spritekiln) | Declarative procedural 3D character specs, eight-direction animation rendering, normal/emissive layers and engine-specific exports. | Verify current license and asset terms before copying. Compare schema, timing, attachment-point and atlas acceptance contracts with existing Mungil owners. |
| [3D Gen TU](https://github.com/gustavtk/3d-gen-TU) | MakeHuman-derived parametric body morphs, corrective shapes, proxies, clothing/hair and multi-format export. | Dataset and base-mesh provenance are critical; verify the precise license and source assets before any reuse. External benchmark/reference only for now. |

These references reinforce a clear division of responsibility: parametric source meshes and artist-authored corrective shapes are stronger foundations for realistic human anatomy than adding more low-resolution metaball masses; 3D-guided multi-view capture is a robust way to preserve silhouette and pose identity across eight directions; and every output pass should carry a manifest, stable frame timing, view transform, artifact hash and importer validation.

No source code, datasets, models, weights, meshes, textures or other third-party assets from these repositories were copied or merged in this refresh. This is a reference review only. Popularity, README claims and example renders are not evidence of MungilEngine compatibility or production quality.

### Face landmark and privacy boundary

The current optional MediaPipe Face Landmarker adapter consumes caller-supplied 468/478-point geometry after explicit consent. It canonicalizes a single face's pose and fits bounded geometric anchors into the existing craniofacial scaffold. It is **not facial identity recognition, person identification, identity verification or biometric-template matching**. Those capabilities are not required to generate a game character and must not be inferred from geometry fitting. Raw source images and landmark arrays are not retained in generated asset metadata. Reference capture remains opt-in; applications must explain the purpose and obtain consent before processing.

### Current procedural-material increment

The existing proceduralSurfaceMaterials.ts owner now adds restrained profile-specific RGB channel bias and deterministic low-amplitude chromatic modulation to the existing base-color texture. Skin, cloth, leather, hair, metal and stone profiles retain their existing vertex-color swatches as the authored material hue; the generated map is a subtle modulation layer. Tests verify deterministic replay, bounded opaque channels and distinct warm skin response without introducing a new material system.

This is not a scanned-skin substitute and does not generate pores, freckles, micro-wrinkles, subsurface thickness, photo-derived albedo or artist-authored UV detail. Those require separate texture-authoring/baking and perceptual-review evidence. The existing smooth-metaball/MarchingCubes body remains a geometry limitation until production topology, retopology, UV and deformation work is completed.

## 9.14 Craniofacial surface-detail continuation — 23 December 2026

The existing realistic/semi-realistic `Head`-bone detail owner now builds ten additional static facial feature meshes from the canonical craniofacial landmark contract: nose bridge, nose tip, left/right alar wings, left/right ears, upper/lower lip contours, and left/right eyebrows. They are bounded, low-cost Three.js geometry, follow the same head transform and are included in GLB export. Resource ownership is explicit: feature geometries/materials are disposed with the humanoid asset. Stylized/non-realistic profiles allocate none of this PBR detail layer.

This improves the completeness of the surface-detail pass but is not dense facial topology, expression blendshapes, dynamic eyelids, gaze control, skin microgeometry, retopology, UV baking, identity reconstruction or proof of photorealism. The GLB validator confirms structural export; visual anatomy and silhouette still require artist review at frontal, profile and three-quarter views. Facial landmarks remain opt-in geometric references, not biometric identity recognition or matching.

## 9.15 Runtime eye-pose control boundary — 23 December 2026

The existing humanoid generator now exposes `applyHumanoidEyePose()` for runtime-controlled eye gaze and independent blink amounts on the generated realistic PBR eye assemblies. Horizontal gaze is clamped to ±30 degrees, vertical gaze to ±20 degrees, and each blink weight to [0,1]. Calling with an empty pose restores the exact neutral orientation and scale. Non-realistic profiles do not allocate the eye assemblies and reject explicit pose application.

This API is a bounded procedural animation control, not a face detector, camera tracker, expression classifier, identity recognition/matching system or biometric-template workflow. Blink is currently approximated by vertical scaling of the eye assembly; true eyelid-surface deformation, calibrated gaze, expression blendshapes, face inference and artist review remain outstanding.

 
## 9.16 Merge and exact-head verification — 23 December 2026

PR #631 (bounded humanoid eye-pose controls) merged to canonical main as `0ce934fbce882e4beb2c76e38a720886510adc9c`; exact reviewed head: `8730f48ca8304e6ca5becdc4a0d46eb77adbb30d`. The change remains inside the existing humanoid generator owner and adds bounded runtime gaze plus independent blink controls. It does not add a second face system or biometric identity workflow.

Exact-head Web Node 22/24/26, Dependency Review, configured CodeQL analyzers, Android scope classification, and Cloud Run container/HTTP smoke succeeded. Android build, instrumentation and API 21 jobs were skipped by path filters; actual Cloud Run deployment was skipped for unavailable deployment configuration. Local post-merge verification completed the full repository suite (1,018 passed, 0 failed, 6 skipped), focused procedural/prompt/humanoid suites (94/94 passed), TypeScript type-check, and production build.

This narrow merge does not complete issue #382. Remaining work includes anatomical eyelid-surface deformation and expression blendshapes, dense facial topology/retopology and UV detail, artist visual review across all required views, production-DAG artifact binding for all target classes, prompt/provider-to-artifact end-to-end evidence, mobile bundle splitting, and physical Android API 21/low-memory profiling. The current build still reports oversized WABT and Three.js chunks; retain the warning as a measurable optimization task.


## 9.17 Style/form diversity and output-contract clarification — 23 December 2026

The existing local continuous humanoid rasterizer now receives the selected ArtStyleId at its existing humanoid construction owner. Anime, realistic PBR-like and clay style profiles alter head/torso form ratios and facial/hair marks; explicit prompt descriptors for presentation, stature, body build and clothing archetype alter shoulder/torso/leg/mantle/garment masses. Image Studio adds a 256px local detail option and explains that offline raster is deterministic shape-based preview technology, not a diffusion or photoreal image model.

The sprite-sheet contract is clarified in the UI: generateAutoCharacterSpriteSheet with four frames per state and eight state rows creates a 4×8 animation-state sheet. It does not produce eight distinct subject-facing directions. The actual eight-direction view workflow is the 3D Humanoid Generator's directional camera export; a 2D single-view sprite cannot truthfully be rotated into correct unseen side/back geometry.

Evidence on this branch: full repository test command 1,019 passed, 0 failed, 6 skipped; focused procedural/prompt/humanoid suite 87/87 passed; TypeScript type-check and production build passed; diff whitespace check passed. The production build retains the existing large WABT and Three.js chunk warnings.

This refinement does not claim photorealistic output. Offline raster still uses a bounded primitive-based renderer and cannot deliver production anime illustration or photographic skin, hair, cloth and facial detail. Those require a substantially richer 2D renderer or a verified online image/model pipeline, plus artifact QA. Scene generation remains a separate environment-composition requirement; it must not reuse the one-subject sprite result as a scene.


## 9.18 Complete environment scene composition and DAG stage — 23 December 2026

The existing renderProceduralScene landscape field remains the background-field owner. New sceneCompositor.ts composes that field with seeded, semantic environment objects and distinct depth-layer metadata, and emits a runtime Tilemap2D with separate collidable ground, decoration and hazard layers plus a matching bounded tile atlas. Each semantic prop receives a buildConstructiveDrawingPlan result (including the existing Loomis/atelier and architecture/botanical construction methods). Material profiles resolve through the existing createProceduralPbrSurfaceMaps factory; camera framing uses the canonical updateCamera2D controller. No second scene runtime, camera, drawing planner, PBR generator or asset registry is introduced.

gameProductionCompiler.ts now converts Prompt Director scene descriptions into executable scene tasks and creates a fallback primary environment task when no Prompt Director package is supplied. productionPipelineExecutor.ts executes these through the compositor and existing compileSceneArtifact boundary. The artifact is encoded as PNG where a browser Canvas encoder is available or SVG in headless execution; the exact output bytes are SHA-256 hashed and structurally inspected before existing persistence and journal handling. The existing online image provider adapters and artifact verifier remain the route for real provider output; provider generation is not simulated by this deterministic compositor.

The established humanoid subsystem remains authoritative for multi-view: buildHumanoidDirectionalCameraSet, renderHumanoidDirectionalViews, renderHumanoidAnimationDirectionalViews, buildHumanoidCameraCoverageSet, GLB directional camera export, and the existing action/direction atlas composer provide shared identity, shared bounds and distinct action rows. These are covered by the existing humanoid and media atlas tests and are not reimplemented by the scene compositor.

Validation on this branch: 1,025 full-suite tests passed, 0 failed, 6 skipped; focused scene/compiler/pipeline/humanoid/media coverage passed; TypeScript and production build passed; diff check passed. Output is a deterministic procedural environment stage, not photographic environment synthesis. Visual acceptance across the 12 styles, provider-backed scene generation, full 3D environment export/runtime binding, and physical Android performance profiling remain open.


## 9.19 Online scene provider, 3D environment GLB and identity checks — 23 December 2026

Scene tasks can opt into the existing provider router by setting server-side MUNGIL_SCENE_ONLINE_GENERATION=true. IMAGE_GENERATION_PROVIDER selects auto or an explicit configured adapter. Credentials remain in server-side environment configuration. The scene task uses the canonical image prompt profile, passes the task abort signal and seed/variation salt, rejects unsupported MIME types, checks returned byte length and recomputes SHA-256 before handing the bytes to the pipeline's independent artifact verifier. Explicit online mode fails visibly on provider failure rather than silently claiming that the deterministic fallback is a provider result. With the opt-in disabled, the existing deterministic scene raster remains the offline path.

compareImageGenerationResults accepts two to four already verified provider results, rechecks their bytes and hashes, decodes their pixels and reports coarse sampled pixel difference plus RGB histogram distance for same-size outputs. These metrics only indicate output diversity. They do not establish prompt fidelity, composition quality, anatomy, safety, licensing or photorealism; those require target-specific and human visual review.

compileSceneGlb converts the canonical scene composition into a bounded Three.js scene containing terrain, semantic environment props, scalar PBR materials and stable node metadata. It uses the shared gltfExportSupport.ts Node Blob/FileReader compatibility helper, GLTFExporter, canonical preflightGltf, SHA-256 and the GLB structural verifier. Texture baking and complete runtime scene instantiation are not yet certified. The online provider raster and procedural GLB share the prompt but are generated independently, so exact image-to-mesh correspondence is not guaranteed. Persisted GLB artifacts use the existing asset registry; live gameplay binding remains an explicit approval through the existing 3D prop slot bridge.

computeHumanoidIdentityFingerprint hashes stable skeleton topology, geometry bounds and material descriptors. verifyHumanoidDirectionalConsistency validates the full eight-direction set, expected yaws, common dimensions/MIME/projection, shared fingerprint and byte hashes. The animation directional renderer applies this verifier to each action/frame group. Animated bone transforms are deliberately excluded from the identity fingerprint; otherwise normal animation would appear as an identity change.

The Android instrumentation harness records a 180-frame GLES3 sample after warm-up, frame-time percentiles, heap/PSS deltas, GPU renderer/version, GL errors and asset byte ceilings. Its SurfaceView test also records actual frame intervals. It must be run on actual API 21+ hardware; emulator CI is not a substitute for Itel A70 profiling.


## 9.20 Provider/GLB/animation/Android acceptance boundary — 23 December 2026

PR #637 has been reconciled with current canonical main at head `a2c03d8f348d204cd019a4a2e8d9d034dacb5954`. The reconciliation commit uses current main `02dd06a0f91a49c3b51b57bbcb9fa50f5d06c9df` as its first parent and preserves the previous integration head as its second parent. Git comparison reports zero commits behind main. This does not merge the PR into main; exact-head CI must complete before merge.

The current provider-backed scene path is structurally integrated through the existing router and byte verifier, but automated coverage uses a mocked provider endpoint. The comparison helper re-verifies two to four provider outputs and reports coarse pixel/histogram difference; the production scene path does not yet orchestrate multiple provider/model candidates or expose comparison review/selection. Real provider calls must remain opt-in, quota/cost-aware and subject to free-only policy.

The scene GLB is an independently generated semantic 3D preview asset. It currently carries scalar PBR factors, not baked image maps; the raster and mesh are not guaranteed to be geometrically aligned. Its current `3d_prop` consumer normalizes the asset as a small prop and mounts it at a fixed scene location. It must not be described as full terrain/world replacement or as updating world collision/navigation.

Multi-view checks compare source skeleton/geometry/material and lighting fingerprints and verify the rendered output bytes. They do not establish visual identity fidelity, anatomical correctness, garment fit, proportion consistency or subjective lighting quality. Rendered output still needs artist/human review.

The schema-v2 directional atlas uses the existing 2D Hero/Enemy/Companion gameplay slots for present Story/Arena/Co-Play paths. The 3D hero/NPC routes instead load GLB clips with the existing AnimationMixer/MovementAnimator. The current implementation does not prove that every 3D action is mapped to every gameplay state or that every genre/scene uses these paths.

Android CI exercises the GLES3 harness on an emulator. Pbuffer and SurfaceView samples report frame intervals and memory/PSS/renderer/GL diagnostics, while asset-size checks currently use defined budget fixtures. They do not certify actual generated scene asset sizes or physical API 21 hardware. Run and retain a real API 21+ low-end device report (including Itel A70) before making device performance claims.

Keep issue #382 OPEN. Do not close any acceptance item on the strength of descriptor metadata, fingerprints, mocked provider responses or emulator-only profiling.


## 9.21 Scene provider candidate orchestration and comparison — 23 December 2026

The existing scene task now has an opt-in multi-candidate path through MUNGIL_SCENE_COMPARISON_CANDIDATES_JSON. It requires online scene mode and accepts two to four distinct explicit provider/model pairs. Each model is invoked through the canonical image provider router with the same scene prompt, seed, resolution and cancellation signal. Every provider must return the configured provider/model identity and a verified 1024×576 PNG/WebP image with bounded byte length and recomputed SHA-256. Each candidate image is persisted as a separate scene artifact together with the environment GLB.

The first configured candidate is retained as the primary preview; the executor does not choose a winner. Existing compareImageGenerationResults is now called by the production scene path and reports pairwise sampled pixel and RGB-histogram differences. These values measure output diversity only; they are not rankings for quality, semantic fidelity, style, anatomy or suitability.

Comparison config rejects malformed/oversized candidate lists, duplicate provider/model pairs and paid Stability AI/Pollinations candidates when MUNGIL_AI_FREE_ONLY is true or unset. Paid candidates require explicit opt-out from free-only policy. The environment example file documents the optional configuration, while leaving it blank by default. Regression coverage uses mocked Cloudflare model responses and verifies artifact persistence and free-only rejection.

This is executable candidate comparison and persistence, not yet an image-review/selection UI or a live-provider acceptance run. Actual model credentials, quota-safe live smoke, human review and selection approval remain required. Existing GLB/world-runtime, visual multi-view and physical low-end Android acceptance boundaries remain unchanged. Issue #382 remains OPEN.


## 9.22 Generated environment GLB in Sandbox runtime preview — 23 December 2026

The generated environment GLB now has its own `3d_environment` live gameplay asset slot and a Sandbox visual preview consumer. It reuses the canonical bounded live bridge, existing GLB preflight/loader and disposal lifecycle. Asset Workshop exposes the slot through the existing slot descriptor list; filenames containing environment/world/terrain/landscape/scene/biome/level-map/island are suggested to this slot before the Hero/NPC/Prop rules. The slot is deliberately distinct from `3d_prop`, which remains a small standardized landmark.

On binding, Sandbox loads the GLB at its authored 24-unit max extent and shows its generated terrain/buildings/foliage/props while hiding the procedural world/structure visuals. On unbind or load failure it restores those visuals. An async checksum guard prevents an out-of-date GLTF load from attaching after the slot has changed.

This does not synchronize generated geometry with simulation grounding, collision, navigation, world editing or resource interactions. Sandbox's procedural terrain spans 160×160 whereas the current scene GLB is 24×14, so this should be treated as a visual preview layer until a canonical world-scale/coordinate/collision contract and matching simulation fixtures are implemented. Do not call this full gameplay world integration.
