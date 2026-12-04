# RUN76 — Engine-aware Game Creation AI and Local NPC AI

## 1. Two separate AI roles

### GameCreationAi3D

The authoring-time planner converts a prompt into a staged work graph. It uses the existing deterministic prompt analyzer and local knowledge retrieval. It does not pretend that planned engine systems already exist.

Pipeline:
1. Validate and normalize the game specification and device tier.
2. Match requested features against the explicit engine capability matrix.
3. Retrieve engine-specific references and implementation constraints.
4. Build a 2D or 3D scene blueprint task.
5. Plan and validate assets.
6. Define controls and camera.
7. Assemble gameplay systems.
8. Optionally create NPC profiles and behavior plans.
9. Configure renderer/material budgets.
10. Apply platform budgets, run QA, and only then export.

Every plan reports AVAILABLE, FOUNDATION_ONLY, and NOT_IMPLEMENTED features. Current 3D foundations include MGB3, MSH1 validation/CPU import, scene graph/serialization, renderer command queue, and deterministic NPC rules. The current planner explicitly marks production GLES3/WebGL2 backends, material/shader implementation, glTF importer, 3D physics solver, and local LLM inference as incomplete.

### NpcAgent3D

The runtime NPC subsystem is separate from the authoring agent. It uses deterministic, low-cost rules as the always-available behavior layer. Its output is an intent; navigation, animation, physics, combat and quest systems remain authoritative consumers.

## 2. Character identity model

Each `NpcProfile3D` has:
- Identity: stable ID, display name, role.
- Personality: bravery, curiosity, sociability, aggression, loyalty, caution, greed, humor (0–100).
- Special traits: e.g. MEDIC, TRACKER, SCAVENGER, PACIFIST, BERSERKER, COWARD, MERCHANT, PRANKSTER, NIGHT_OWL, PHOTOPHOBIC, FIRE_RESISTANT, AQUATIC, STEALTHY, LONE_WOLF.
- Goals: SURVIVE, PROTECT, EXPLORE, SOCIALIZE, ACQUIRE, SERVE, REST, DOMINATE.
- Home/faction anchors and dialogue style.

Trait and personality values are validated. The initial decision layer uses a bounded candidate set and deterministic utility rules. Role/environment traits can drive scavenging, tracking, stealth approach, seeking shade, fire/water hazard avoidance, and role-specific social/combat behavior. The returned intent includes action, target entity, utility, mood, tick, dialogue style and reason code.

## 3. Decision and memory behavior

Perception is provided by game systems as a bounded snapshot. The AI does not query the scene graph or physics engine directly. Decisions are throttled by a configurable tick interval (default 6 simulation ticks). `NpcDecisionScheduler3D` spreads work round-robin with a hard per-update cap (default 8 decisions and at most 8 perception visits), and rejects registries larger than 4,096 agents.

Memory is a fixed-capacity ring (default 16, maximum 64) containing compact event facts. It is not a vector database and does not persist across sessions yet. Game save/load integration remains a future task.

The decision layer does not perform pathfinding, collision, animation blending, voice synthesis, or world-state mutation. It returns intent only.

## 4. Optional local dialogue model

`NpcDialogueContext3D` creates a bounded context (maximum 2,048 characters) from profile, current intent and up to eight recent facts. It labels world facts as data, sanitizes text fields, and does not grant the model authority over gameplay.

A future inference adapter must:
- Run on a worker at low priority and obey cancellation/time limits.
- Use a quantized model selected against actual device RAM/storage/thermal budgets.
- Keep prompts, KV cache, tokens/sec, and concurrency bounded.
- Validate output against a small response schema and reject tool/action commands.
- Cache common lines and use authored dialogue templates when inference is unavailable, slow or low confidence.
- Never run model inference in the render or fixed physics loop.

No model weights, tokenizer, inference runtime, or speech model are bundled by this change. This implementation supplies the character, behavior and safe context contracts, not a completed local LLM.

## 5. Integration contract

- Perception systems build `NpcPerception3D` from the current authoritative world state.
- Scheduler calls agents at a lower cadence than rendering.
- Navigation maps MOVE_TO/FOLLOW/PATROL/GUARD/INVESTIGATE/FLEE intents to path requests.
- Combat validates ATTACK/DEFEND against faction, range, cooldown and server/simulation authority.
- Quest/inventory systems validate HELP/TRADE/INTERACT.
- Animation maps action and mood to authored state-machine parameters.
- Dialogue consumes the profile and intent context asynchronously; it cannot directly execute gameplay commands.

## 6. Resource and safety constraints

- No network, file I/O, GPU call or LLM inference inside `NpcAgent3D.decide`.
- Decision cadence and scheduler work are bounded.
- Memory capacity and dialogue context length are bounded.
- No untrusted model response can mutate authoritative world state.
- Deterministic rules remain available offline and provide fallback behavior.

## 7. Tests

JVM tests cover personality-driven behavior, special-trait overrides, environmental traits, decision throttling, bounded memory, scheduler caps, dialogue-context sanitization/size, and engine-aware creation plans. Android CI on the exact PR head is still required before the work is considered validated.
