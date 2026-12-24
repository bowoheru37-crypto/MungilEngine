import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnemyAiAgent, damageEnemyAi, ENEMY_AI_TUNING, stepEnemyAi } from '../engine/enemyAiSystem';

const ctx = (distance: number, extra: Partial<{ targetAlive: boolean; targetInvulnerable: boolean }> = {}) => ({
  x: 0, z: 0, targetX: distance, targetZ: 0, ...extra,
});
function advance(agent: ReturnType<typeof createEnemyAiAgent>, seconds: number, distance: number, invulnerable = false) {
  let last = stepEnemyAi(agent, 0, ctx(distance, { targetInvulnerable: invulnerable }));
  const steps = Math.ceil(seconds / 0.02);
  for (let i = 0; i < steps; i++) last = stepEnemyAi(agent, Math.min(0.02, seconds - i * 0.02), ctx(distance, { targetInvulnerable: invulnerable }));
  return last;
}

test('all supported enemy and NPC roles have bounded, distinct tuning', () => {
  for (const role of ['swarmer', 'charger', 'keeper', 'guard', 'companion'] as const) {
    const t = ENEMY_AI_TUNING[role];
    assert.ok(t.aggroRadius > t.attackRange);
    assert.ok(t.leashRadius > t.aggroRadius);
    assert.ok(t.telegraphSec > 0 && t.attackDurationSec > 0 && t.cooldownSec > 0);
    assert.ok(t.moveSpeed > 0 && t.damage > 0);
  }
  assert.notEqual(ENEMY_AI_TUNING.swarmer.moveSpeed, ENEMY_AI_TUNING.keeper.moveSpeed);
});

test('agent construction validates identity, health and cooldown', () => {
  assert.throws(() => createEnemyAiAgent('', 'guard', 10), TypeError);
  assert.throws(() => createEnemyAiAgent('bad', 'guard', 11, 10), RangeError);
  assert.throws(() => createEnemyAiAgent('bad', 'guard', 10, 10, -1), RangeError);
  assert.equal(createEnemyAiAgent('dead', 'guard', 0, 10).state, 'dead');
});

test('idle agents acquire targets and transition through alert into chase', () => {
  const a = createEnemyAiAgent('s1', 'swarmer', 30);
  assert.equal(stepEnemyAi(a, 1 / 30, ctx(10)).state, 'alert');
  assert.equal(advance(a, 0.3, 10).state, 'chase');
  const moving = stepEnemyAi(a, 1 / 30, ctx(8));
  assert.ok(moving.moveX > 0.9);
  assert.ok(moving.moveSpeed > 0);
});

test('agents respect aggro and leash radii and reacquire deterministically', () => {
  const a = createEnemyAiAgent('s2', 'guard', 30);
  assert.equal(stepEnemyAi(a, 0.1, ctx(50)).state, 'idle');
  stepEnemyAi(a, 0.1, ctx(10));
  advance(a, 0.3, 10);
  assert.equal(stepEnemyAi(a, 0.1, ctx(40)).state, 'idle');
});

test('attack telegraph is cancellable and strike resolves once', () => {
  const a = createEnemyAiAgent('charger', 'charger', 50);
  advance(a, 0.3, 3);
  assert.equal(a.state, 'chase');
  const telegraph = stepEnemyAi(a, 0.02, ctx(2));
  assert.equal(telegraph.state, 'telegraph');
  assert.equal(telegraph.telegraphing, true);
  assert.equal(stepEnemyAi(a, 0.02, ctx(8)).state, 'chase');
  advance(a, 0.3, 2);
  stepEnemyAi(a, 0.02, ctx(2));
  advance(a, 0.3, 2);
  assert.equal(a.state, 'attack');
  let hits = 0;
  for (let i = 0; i < 20; i++) if (stepEnemyAi(a, 0.02, ctx(2)).attackHit) hits++;
  assert.equal(hits, 1);
});

test('invulnerable target blocks damage but consumes the attack window', () => {
  const a = createEnemyAiAgent('s3', 'swarmer', 30);
  advance(a, 0.24, 1.5);
  stepEnemyAi(a, 0.02, ctx(1.5));
  advance(a, 0.4, 1.5, true);
  assert.equal(a.state, 'attack');
  const result = stepEnemyAi(a, 0.02, ctx(1.5, { targetInvulnerable: true }));
  assert.equal(result.attackHit, true);
  assert.equal(result.damage, 0);
});

test('low-health non-boss agents retreat until they recover above the flee threshold', () => {
  const a = createEnemyAiAgent('retreat', 'swarmer', 100, 100);
  damageEnemyAi(a, 85);
  advance(a, 0.3, 4);
  assert.equal(a.state, 'flee');
  const retreat = stepEnemyAi(a, 1 / 30, ctx(4));
  assert.ok(retreat.moveX < 0);
  a.hp = 40;
  assert.equal(stepEnemyAi(a, 1 / 30, ctx(4)).state, 'chase');
});

test('damage causes stagger and death is terminal', () => {
  const a = createEnemyAiAgent('s4', 'keeper', 20);
  assert.equal(damageEnemyAi(a, 5), 5);
  assert.equal(a.state, 'stagger');
  assert.equal(damageEnemyAi(a, 100), 15);
  assert.equal(a.state, 'dead');
  assert.equal(damageEnemyAi(a, 1), 0);
  assert.equal(stepEnemyAi(a, 0.1, ctx(1)).state, 'dead');
});

test('invalid time and coordinates are rejected; large dt is bounded', () => {
  const a = createEnemyAiAgent('s5', 'guard', 30);
  assert.throws(() => stepEnemyAi(a, Number.NaN, ctx(1)), RangeError);
  assert.throws(() => stepEnemyAi(a, 0.1, { ...ctx(1), targetX: Infinity }), TypeError);
  assert.equal(stepEnemyAi(a, 1, ctx(10)).state, 'alert');
});

test('wounded non-boss agents transition from alert straight to flee and chargers lock aim late in telegraph', () => {
  const wounded = createEnemyAiAgent('wounded', 'swarmer', 15, 100);
  assert.equal(stepEnemyAi(wounded, 0.05, ctx(8)).state, 'alert');
  // Advance past alertSec without stalling in chase
  let sawChase = false;
  for (let i = 0; i < 15; i++) {
    const out = stepEnemyAi(wounded, 0.02, ctx(8));
    if (out.state === 'chase') sawChase = true;
    if (out.state === 'flee') break;
  }
  assert.equal(wounded.state, 'flee');
  assert.equal(sawChase, false);

  const charger = createEnemyAiAgent('lock', 'charger', 60);
  advance(charger, 0.3, 3);
  stepEnemyAi(charger, 0.02, ctx(2));
  assert.equal(charger.state, 'telegraph');
  // Advance into the final 35% of the telegraph window facing +X
  advance(charger, ENEMY_AI_TUNING.charger.telegraphSec * 0.72, 2);
  const lockedFx = charger.facingX;
  const lockedFz = charger.facingZ;
  stepEnemyAi(charger, 0.02, { x: 0, z: 0, targetX: 0, targetZ: 2 });
  assert.ok(Math.abs(charger.facingX - lockedFx) < 1e-6);
  assert.ok(Math.abs(charger.facingZ - lockedFz) < 1e-6);
});

