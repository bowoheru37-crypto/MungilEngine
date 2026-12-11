import assert from 'node:assert/strict';
import test from 'node:test';
import { SoAWorld, SOA_WORLD_MAX_CAPACITY } from '../engine/runtime/soaWorld';

test('SoAWorld preallocates stable component buffers and enforces capacity', () => {
  const world = new SoAWorld(3);
  const position = world.position;
  const active = world.active;
  assert.equal(world.availableCount, 3);
  assert.equal(world.createEntity(), 0);
  assert.equal(world.createEntity(), 1);
  assert.equal(world.createEntity(), 2);
  assert.equal(world.createEntity(), -1);
  assert.equal(world.activeCount, 3);
  assert.equal(world.position, position);
  assert.equal(world.active, active);
});

test('SoAWorld rejects stale generations and compacts dense active slots on destruction', () => {
  const world = new SoAWorld(4);
  const a = world.createEntity();
  const b = world.createEntity();
  const c = world.createEntity();
  const genA = world.generationOf(a);
  const genB = world.generationOf(b);
  const genC = world.generationOf(c);

  assert.equal(world.destroyEntity(b, genB), true);
  assert.equal(world.destroyEntity(b, genB), false);
  assert.equal(world.activeCount, 2);
  assert.equal(world.slotAtDenseIndex(0), a);
  assert.equal(world.slotAtDenseIndex(1), c);

  const reused = world.createEntity();
  assert.equal(reused, b);
  assert.notEqual(world.generationOf(reused), genB);
  assert.equal(world.isAlive(reused, genB), false);
  assert.equal(world.setVelocity(reused, genB, 1, 2, 3), false);
  assert.equal(world.isAlive(a, genA), true);
  assert.equal(world.isAlive(c, genC), true);
  assert.equal(world.slotAtDenseIndex(3), -1);
});

test('SoAWorld validates finite transforms and integrates only complete component pairs', () => {
  const world = new SoAWorld(3);
  const moving = world.createEntity();
  const stationary = world.createEntity();
  const overflow = world.createEntity();
  const movingGeneration = world.generationOf(moving);
  const stationaryGeneration = world.generationOf(stationary);

  assert.equal(world.setTransform(moving, movingGeneration, 1, 2, 3, 0, 0, 0, 1, 1, 1, 1), true);
  assert.equal(world.setVelocity(moving, movingGeneration, 2, 0, -1), true);
  assert.equal(world.setTransform(stationary, stationaryGeneration, 9, 8, 7, 0, 0, 0, 1, 1, 1, 1), true);
  assert.equal(world.setTransform(moving, movingGeneration, Number.NaN, 0, 0, 0, 0, 0, 1, 1, 1, 1), false);
  assert.equal(world.setVelocity(stationary, stationaryGeneration, Number.POSITIVE_INFINITY, 0, 0), false);
  assert.equal(world.setTransform(moving, movingGeneration, Number.MAX_VALUE, 0, 0, 0, 0, 0, 1, 1, 1, 1), false);
  assert.equal(world.setVelocity(stationary, stationaryGeneration, Number.MAX_VALUE, 0, 0), false);

  const overflowGeneration = world.generationOf(overflow);
  const maxFloat32 = 3.4028234663852886e38;
  const overflowStart = Math.fround(maxFloat32 * 0.98);
  assert.equal(world.setTransform(overflow, overflowGeneration, overflowStart, 0, 0, 0, 0, 0, 1, 1, 1, 1), true);
  assert.equal(world.setVelocity(overflow, overflowGeneration, maxFloat32, 0, 0), true);

  assert.equal(world.integratePositions(0.05), 3);
  assert.deepEqual(Array.from(world.position.slice(moving * 3, moving * 3 + 3)), [Math.fround(1.1), 2, Math.fround(2.95)]);
  assert.deepEqual(Array.from(world.position.slice(stationary * 3, stationary * 3 + 3)), [9, 8, 7]);
  assert.deepEqual(Array.from(world.position.slice(overflow * 3, overflow * 3 + 3)), [overflowStart, 0, 0]);
  assert.equal(world.integratePositions(-0.01), -1);
  assert.equal(world.integratePositions(0.101), -1);
  assert.equal(world.integratePositions(Number.NaN), -1);
});

test('SoAWorld reset invalidates live handles and reuses the same buffers', () => {
  const world = new SoAWorld(2);
  const slot = world.createEntity();
  const generation = world.generationOf(slot);
  const position = world.position;
  world.reset();

  assert.equal(world.activeCount, 0);
  assert.equal(world.availableCount, 2);
  assert.equal(world.isAlive(slot, generation), false);
  const next = world.createEntity();
  assert.equal(next, slot);
  assert.notEqual(world.generationOf(next), generation);
  assert.equal(world.position, position);
});

test('SoAWorld bounds constructor capacity and makes dispose terminal', () => {
  assert.throws(() => new SoAWorld(0), RangeError);
  assert.throws(() => new SoAWorld(SOA_WORLD_MAX_CAPACITY + 1), RangeError);
  const world = new SoAWorld(1);
  const slot = world.createEntity();
  const generation = world.generationOf(slot);
  world.dispose();
  assert.equal(world.activeCount, 0);
  assert.equal(world.createEntity(), -1);
  assert.equal(world.isAlive(slot, generation), false);
  world.dispose();
});
