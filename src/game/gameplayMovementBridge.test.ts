import test from 'node:test';
import assert from 'node:assert/strict';
import { createMovementAttackHitbox, movementHitboxIntersectsEnemy } from '../engine/gameplayMovementBridge';

test('forward attack capsule hits enemies inside its reach', () => {
  const hitbox = createMovementAttackHitbox(0, 0, 0);
  assert.equal(movementHitboxIntersectsEnemy(hitbox, 0, 2.4, 0.7), true);
  assert.equal(movementHitboxIntersectsEnemy(hitbox, 0, 4.8, 0.5), false);
});

test('forward attack capsule does not hit enemies behind the player', () => {
  const hitbox = createMovementAttackHitbox(0, 0, 0);
  assert.equal(movementHitboxIntersectsEnemy(hitbox, 0, -2, 0.5), false);
});

test('attack capsule follows player yaw', () => {
  const hitbox = createMovementAttackHitbox(1, 2, Math.PI / 2);
  assert.equal(movementHitboxIntersectsEnemy(hitbox, 3.4, 2, 0.6), true);
  assert.equal(movementHitboxIntersectsEnemy(hitbox, 1, 4.5, 0.5), false);
});

test('invalid hitbox dimensions are rejected safely', () => {
  assert.throws(() => createMovementAttackHitbox(0, 0, 0, 0), RangeError);
  const hitbox = createMovementAttackHitbox(0, 0, 0);
  assert.equal(movementHitboxIntersectsEnemy(hitbox, 0, 1, -1), false);
});

test('movement attack timing drives the shared collision hitbox', async () => {
  const { UniversalMovementEngine, createEntityRuntimeController } = await import('../engine/universalMovementSystem');
  const engine = new UniversalMovementEngine();
  const controller = createEntityRuntimeController('integration-hero', 'action_rpg');
  const first = engine.step(controller, 1 / 30, { moveX: 0, moveZ: 0, attack: true });
  assert.equal(first.state, 'attack_light_1');
  let connectedHit = false;
  for (let i = 0; i < 12; i += 1) {
    const step = engine.step(controller, 1 / 30, { moveX: 0, moveZ: 0 });
    if (!step.hitboxActive) continue;
    const hitbox = createMovementAttackHitbox(controller.position[0], controller.position[2], controller.yawRad);
    connectedHit = movementHitboxIntersectsEnemy(hitbox, 0, 2.4, 0.7);
    if (connectedHit) break;
  }
  assert.equal(connectedHit, true);
});

test('movement dodge exposes an invulnerability window for damage filtering', () => {
  const { UniversalMovementEngine, createEntityRuntimeController } = require('../engine/universalMovementSystem');
  const engine = new UniversalMovementEngine();
  const controller = createEntityRuntimeController('integration-hero', 'action_rpg');
  engine.step(controller, 1 / 30, { moveX: 0, moveZ: 0, dodge: true });
  const duringWindow = engine.step(controller, 1 / 30, { moveX: 0, moveZ: 0 });
  assert.equal(duringWindow.state, 'dodge_roll');
  assert.equal(duringWindow.isInvulnerable, true);
});
