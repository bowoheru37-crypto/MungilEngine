import test from 'node:test';
import assert from 'node:assert/strict';
import { createArenaEnemyRoster, createEnemyAiAgent, stepEnemyAi, damageEnemyAi } from '../engine/enemyAiSystem';
import { UniversalMovementEngine, createEntityRuntimeController } from '../engine/universalMovementSystem';

function simulate(role: 'swarmer' | 'charger' | 'keeper' | 'guard' | 'companion', frames: number) {
  const ai = createEnemyAiAgent('integration-' + role, role, 60, 60);
  const movement = new UniversalMovementEngine();
  const controller = createEntityRuntimeController('integration-' + role, 'action_rpg');
  let x = 0;
  let z = 0;
  let totalDamage = 0;
  let telegraphs = 0;
  let attacks = 0;
  for (let i = 0; i < frames; i++) {
    const result = stepEnemyAi(ai, 1 / 30, {
      x, z, targetX: 0, targetZ: 5.5, targetInvulnerable: false,
    });
    if (result.telegraphing) telegraphs++;
    if (result.attackStarted) attacks++;
    if (result.attackHit) totalDamage += result.damage;
    if (result.stateChanged && result.state === 'attack') {
      movement.requestState(controller, role === 'keeper' || role === 'charger' ? 'attack_heavy' : 'attack_light_1', true);
    } else if (result.stateChanged && result.state === 'stagger') {
      movement.requestState(controller, 'stagger_hit', true);
    } else if (result.stateChanged && result.state === 'dead') {
      movement.requestState(controller, 'death', true);
    }
    const beforeX = controller.position[0];
    const beforeZ = controller.position[2];
    const mag = result.moveSpeed / (4.2 * 1.85);
    movement.step(controller, 1 / 30, { moveX: result.moveX * mag, moveZ: result.moveZ * mag });
    const dx = controller.position[0] - beforeX;
    const dz = controller.position[2] - beforeZ;
    const actual = Math.hypot(dx, dz);
    const desired = result.moveSpeed * Math.min(1, Math.hypot(result.moveX, result.moveZ)) / 30;
    if (actual > 1e-8 && desired > 0) {
      const scale = desired / actual;
      controller.position[0] = beforeX + dx * scale;
      controller.position[2] = beforeZ + dz * scale;
    }
    x = controller.position[0];
    z = controller.position[2];
    assert.ok(Number.isFinite(x) && Number.isFinite(z));
    assert.ok(Math.hypot(x, z) < 100);
  }
  return { ai, x, z, totalDamage, telegraphs, attacks };
}

test('AI decisions and UniversalMovementEngine locomotion integrate for every arena role', () => {
  for (const role of ['swarmer', 'charger', 'keeper', 'guard', 'companion'] as const) {
    const result = simulate(role, 600);
    assert.ok(result.telegraphs > 0, role + ' should telegraph attacks');
    assert.ok(result.attacks > 0, role + ' should enter attack state');
    assert.ok(result.totalDamage > 0, role + ' should resolve a valid hit');
    assert.ok(Math.abs(result.z - 5.5) < 3, role + ' should close distance to target');
  }
});

test('player damage propagates through AI state and movement controller death', () => {
  const ai = createEnemyAiAgent('boss', 'keeper', 30);
  const controller = createEntityRuntimeController('boss', 'action_rpg', { hp: 30, maxHp: 30 });
  const applied = damageEnemyAi(ai, 40);
  controller.hp = ai.hp;
  assert.equal(applied, 30);
  assert.equal(ai.state, 'dead');
  assert.equal(controller.hp, 0);
  assert.equal(new UniversalMovementEngine().requestState(controller, 'death', true), true);
  assert.equal(controller.currentState, 'death');
});

test('simulation is deterministic for identical inputs', () => {
  const a = simulate('charger', 360);
  const b = simulate('charger', 360);
  assert.deepEqual(
    { x: a.x, z: a.z, totalDamage: a.totalDamage, attacks: a.attacks, telegraphs: a.telegraphs, state: a.ai.state },
    { x: b.x, z: b.z, totalDamage: b.totalDamage, attacks: b.attacks, telegraphs: b.telegraphs, state: b.ai.state },
  );
});


test('arena wave roster includes a bounded hostile Guard and scales boss health deterministically', () => {
  const first = createArenaEnemyRoster(1);
  const later = createArenaEnemyRoster(4);
  assert.deepEqual(first.map((entry) => entry.role), ['swarmer', 'swarmer', 'charger', 'guard', 'keeper']);
  assert.equal(first[3]!.hp, 55);
  assert.equal(later[3]!.hp, 64);
  assert.equal(first[4]!.hp, 140);
  assert.equal(later[4]!.hp, 275);
  assert.ok(first.every((entry) => Number.isFinite(entry.x) && Number.isFinite(entry.z) && entry.hp > 0 && entry.radius > 0));
  assert.throws(() => createArenaEnemyRoster(0), RangeError);
  assert.throws(() => createArenaEnemyRoster(1.5), RangeError);
});
