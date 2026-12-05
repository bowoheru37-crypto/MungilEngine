# Universal Movement Runtime

The runtime is implemented in `src/engine/universalMovementSystem.ts` and exposed by `MovementModule` in `src/engine/modules/movement.ts`.

It provides 37 typed states for locomotion, airborne movement, combat, skills, AI behavior, reactions, gathering/building, vehicles and mounts. It includes bounded fixed-step kinematics, normalized diagonal input, gravity/jump/landing, combo timing, hitbox and invulnerability windows, resource costs, and a structural adapter for Three.js GLB animation clips with exact normalized-name lookup and crossfades.

## Integration contract

Use the existing `FixedStepClock` as the only simulation accumulator. Call `UniversalMovementEngine.step(controller, dt, input)` from its fixed-step callback. Pass the returned state to `ThreeMovementAnimator.play(state)` when it changes, and update the mixer exactly once per simulation tick. Dispose the animator when its GLB rig is replaced or destroyed.

Attack, jump, dodge, block, heavy-attack and skill inputs should be one-tick pulses; movement axes remain current each tick. The module clamps positive `dt` to 0.1 seconds and rejects negative/non-finite values.

Hitbox and i-frame values are signals, not collision resolution. The caller must use the existing `runtime/collision.ts` and world damage layer to query overlaps and honor invulnerability. The movement module does not replace broadphase, obstacle response, slopes or rigid-body physics.

Run `npm test` and `npm run lint` for verification.
## Technical references

- [Glenn Fiedler — Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/): fixed-step accumulation, bounded frame delta and interpolation.
- [Robert Nystrom — Game Programming Patterns, State](https://gameprogrammingpatterns.com/state.html): finite-state-machine transitions, state entry/exit and state-machine trade-offs.
- [Three.js AnimationMixer](https://threejs.org/docs/pages/AnimationMixer.html): clip actions, mixer update lifecycle and root-scoped cleanup.
- [Three.js AnimationAction](https://threejs.org/docs/pages/AnimationAction.html): looping, one-shot playback, clamping and fade transitions.
- [Khronos glTF 2.0 Specification — Animations](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#animations): animation channels, samplers, keyframe time and interpolation. glTF defines animation data, while runtime playback policy (selection, looping and transitions) belongs to the application.

## Bowo3DViewport gameplay wiring

`Bowo3DViewport` now owns one `UniversalMovementEngine` and one player controller for the active run. Keyboard and touch axes are passed through the existing `FixedStepClock` callback; the controller position and yaw are the source of truth for the rendered hero. The arena boundary clamps the controller position after each movement step.

- Light attacks and combo stages use the movement state's normalized active-hitbox window. The viewport creates a forward capsule and queries enemy hurtbox AABBs through `capsuleVsAabb` from `runtime/collision.ts`. Each enemy can be hit once per attack stage.
- Dash input requests `dodge_roll`. Its returned `isInvulnerable` signal is combined with the existing short damage-grace timer before enemy contact damage is applied.
- Incoming damage updates controller HP and requests `stagger_hit` or the terminal `death` state. Healing and wave HP rewards are synchronized back into the controller.
- Uploaded hero GLB clips are passed to `ThreeMovementAnimator`. State changes select normalized clip names, with the first clip retained only as a compatibility fallback when the GLB has no matching idle clip. The hero mixer advances on fixed simulation ticks and is disposed before its GLB rig is replaced or released.
- Arena enemies now use the shared deterministic role-driven AI state machine. AI steering is consumed by `UniversalMovementEngine`; telegraph, attack, stagger and death transitions are synchronized with gameplay and the keeper GLB animator. Shard collection, wave progression, HUD, audio, rendering scaler and NPC/prop asset paths remain intact.

The attack collision bridge is covered by `src/game/gameplayMovementBridge.test.ts`, including forward/rear hit detection, yaw rotation, invalid bounds, attack-window timing and dodge invulnerability.


## Unified enemy and NPC AI

See [UNIFIED_ENEMY_NPC_AI.md](./UNIFIED_ENEMY_NPC_AI.md) for the role profiles, decision-state contract, fixed-step integration, authority boundaries, test coverage and explicitly unimplemented navigation capabilities. The AI module is exported through `AiModule` in `src/engine/modules/index.ts`.
