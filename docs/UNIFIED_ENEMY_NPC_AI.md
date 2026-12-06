# Unified Enemy and NPC Runtime AI

## Purpose and scope

The 3D arena now uses one deterministic decision system for every active combatant rather than embedding chase and contact-damage rules in the render component. Enemy decision logic is renderer-independent and runs from the existing fixed-step simulation. The viewport remains the owner of world state, collision checks, damage application, visuals and audio.

This runtime complements, rather than replaces, the separate NPC authoring/utility-AI foundations documented in RUN76 and the intent-to-world command boundary documented in RUN77. Those Kotlin systems remain separate platform modules; this change does not claim that their commands are automatically dispatched into the browser arena.

## Runtime architecture

- `src/engine/enemyAiSystem.ts` owns the deterministic role-driven state machine and tuning.
- `src/engine/universalMovementSystem.ts` remains the common locomotion, heading, combat animation and reaction state machine.
- `Bowo3DViewport` owns the authoritative arena position, target snapshot, collision/damage authority, invulnerability gate, wave lifecycle and visual/audio feedback.
- Each active enemy receives a stable per-wave AI identity, one AI agent and one movement controller. No AI decision is made in the render-only section.
- The keeper's uploaded GLB uses `ThreeMovementAnimator` and follows the same state transitions; its mixer advances on fixed simulation ticks. Missing named clips retain the first-clip compatibility fallback.

## Decision states

`idle -> alert -> chase -> telegraph -> attack -> recover -> chase`

Additional transitions:
- `telegraph -> chase` when the target escapes the attack window.
- `chase/alert -> idle` when the target leaves the leash radius.
- `any living state -> stagger` after validated gameplay damage.
- `stagger -> chase` after the bounded reaction interval.
- Low-health swarmer, charger and guard agents can enter `flee`; they resume chasing after HP recovers above the configured threshold. Bosses and companion profiles do not use this retreat rule.
- `living state -> dead` when HP reaches zero. Death is terminal.

The decision function returns normalized steering, role movement speed, state-transition events, a one-shot strike event, damage and telegraph status. It never mutates the player, scene graph, renderer, or enemy mesh.

## Role profiles

| Role | Combat identity | Tuning distinction |
|---|---|---|
| Swarmer | Fast close-range pressure | Short tell, quick recovery, lower damage |
| Charger | Deliberate lunge | Longer tell, faster committed strike, longer recovery |
| Keeper | Heavy boss pressure | Largest aggro/leash and attack reach, slow tell, high damage |
| Guard | Hostile general-purpose humanoid NPC | Balanced speed and timing; spawned in each browser arena wave |
| Companion | Allied combat profile; caller supplies the hostile target | Lower damage; follow/heal behavior is not part of this combat FSM |

Tuning is centralized in `ENEMY_AI_TUNING`; role-specific behavior is not scattered through the viewport.

## Simulation and authority contract

1. Build a finite perception snapshot from the current authoritative player/enemy transforms.
2. Advance the AI once per fixed simulation tick.
3. Feed AI steering through `UniversalMovementEngine`; role speed is preserved when reconciling the movement-controller displacement.
4. Map AI state transitions to shared locomotion/combat/reaction states.
5. Use the AI strike event only as a request. The viewport checks the player's current invulnerability and HP state before applying damage.
6. Player hitbox damage is still resolved by the existing forward capsule/hurtbox collision bridge. Applied damage is synchronized to AI HP and movement-controller HP.
7. Clamp enemy positions to the arena boundary and synchronize the controller after knockback/clamping.
8. Advance uploaded keeper animation on fixed simulation ticks and dispose it when the rig is replaced or released.

The AI module is not a physics solver, navmesh or general obstacle-avoidance system. Arena navigation is direct steering in an open arena. More complex worlds must provide path/avoidance steering from their owning navigation system.

## Determinism and bounded work

- Fixed-step-only updates; no render-frame AI decisions.
- Input `dt` must be finite and non-negative and is bounded to 100 ms.
- Per-agent state, cooldown and attack resolution are explicit.
- Each attack resolves at most one strike event.
- Target loss, invulnerability, stagger and death are explicit branches.
- No network, disk, LLM inference, GPU or scene traversal occurs in the decision module.
- Role configuration and tests are renderer-independent.

## Validation coverage

- Valid/invalid agent construction and role tuning invariants.
- Aggro acquisition, alert-to-chase transitions and leash disengagement.
- Cancellable telegraphs and exactly-once strike resolution.
- Target invulnerability suppresses damage without replaying the strike.
- Damage, stagger and terminal death behavior.
- Invalid time/coordinates and large-delta bounds.
- Integration of each arena role with `UniversalMovementEngine`.
- Native Android `GameSimulation` integration through `NpcDecisionScheduler3D` and `NpcWorldCommandDispatcher3D`, including attack/flee command consumption and bounded combat memory.
- Deterministic replay for identical inputs.
- Existing player hitbox, dodge i-frame, movement and repository test suites remain in the CI test command.

Run:
- `npm test`
- `npm run lint`
- `npm run build`

Android JVM tests and debug/release APK builds are also required for changes that touch the Android engine modules. Browser 3D visual acceptance still requires an actual browser/device session; a successful TypeScript build is not a substitute for gameplay playtesting.

## Existing non-combat NPC runtime

The island sandbox's civilian NPC is already updated by `stepNpcController` from `stepSandboxWorld`. It owns daily schedule waypoints, nearby-player observing/conversation behavior, needs, mood, trust, bounded remembered events and quest progression. It is intentionally kept as a schedule/social/quest controller instead of being forced into the arena combat FSM; both are deterministic fixed-step systems, but they have different authoritative inputs and actions. Existing sandbox tests cover the offline schedule, memory and quest loop.

The Android `GameSimulation` now creates a bounded `NpcAgent3D` for each native enemy, evaluates them through `NpcDecisionScheduler3D`, and sends validated intents through `NpcWorldCommandDispatcher3D`. Its simulation-side consumer maps attack, patrol, defend, investigate, stealth-approach and flee intents into native enemy movement and attack behavior; collision and damage remain owned by `GameSimulation`. This closes the previously missing native enemy-command consumer for the active Android game simulation. The bridge still deliberately leaves inventory, dialogue, navigation meshes and quest mutations to their owning systems.

## Explicit remaining boundaries

- The web arena now spawns swarmer, charger, guard and keeper roles from a deterministic, wave-scaled roster. The companion profile remains a contract-only ally profile: it is not spawned as a hostile enemy because follow/heal behavior requires a separate ally-target and support-action contract.
- The uploaded NPC GLB slot is currently attached to the keeper. Additional NPC instances need their own asset-instance/animation ownership before they can share that slot safely.
- The browser arena now applies bounded deterministic local crowd separation to living hostile agents. This reduces overlap and crowd clumping but is not a reciprocal-velocity-obstacle solver and does not replace collision resolution or obstacle avoidance.
- The browser arena and Android `GameSimulation` use separate language-native decision implementations; they share fixed-step and authority boundaries, not a cross-runtime object instance. The Android civilian/social NPC schedule and browser sandbox civilian NPC remain specialized schedule/quest systems rather than combatants. Companion follow/heal behavior, browser-to-Android state replication, navmesh baking, collider-to-grid rasterization and Android navigation integration remain follow-up work. The browser arena uses the bounded grid navigation and local crowd steering modules as separate capabilities; grid pathfinding is not yet the authoritative movement planner for its circular arena.
