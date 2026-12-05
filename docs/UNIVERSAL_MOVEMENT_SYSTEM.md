# Universal Movement Runtime

The runtime is implemented in `src/engine/universalMovementSystem.ts` and exposed by `MovementModule` in `src/engine/modules/movement.ts`.

It provides 37 typed states for locomotion, airborne movement, combat, skills, AI behavior, reactions, gathering/building, vehicles and mounts. It includes bounded fixed-step kinematics, normalized diagonal input, gravity/jump/landing, combo timing, hitbox and invulnerability windows, resource costs, and a structural adapter for Three.js GLB animation clips with exact normalized-name lookup and crossfades.

## Integration contract

Use the existing `FixedStepClock` as the only simulation accumulator. Call `UniversalMovementEngine.step(controller, dt, input)` from its fixed-step callback. Pass the returned state to `ThreeMovementAnimator.play(state)` when it changes, and update the mixer exactly once per simulation tick. Dispose the animator when its GLB rig is replaced or destroyed.

Attack, jump, dodge, block, heavy-attack and skill inputs should be one-tick pulses; movement axes remain current each tick. The module clamps positive `dt` to 0.1 seconds and rejects negative/non-finite values.

Hitbox and i-frame values are signals, not collision resolution. The caller must use the existing `runtime/collision.ts` and world damage layer to query overlaps and honor invulnerability. The movement module does not replace broadphase, obstacle response, slopes or rigid-body physics.

Run `npm test` and `npm run lint` for verification.
