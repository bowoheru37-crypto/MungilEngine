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
