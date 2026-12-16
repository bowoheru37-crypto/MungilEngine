import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCrowdSteering3D, type CrowdAgentSnapshot3D } from '../engine/runtime/crowdAvoidance3d';

const agent = (id: string, x: number, z: number, desiredX = 1, desiredZ = 0): CrowdAgentSnapshot3D => ({
  id, x, z, radius: 0.6, desiredX, desiredZ,
});

test('crowd separation preserves desired direction when no neighbors are nearby', () => {
  const result = computeCrowdSteering3D(agent('a', 0, 0), [agent('b', 10, 0)]);
  assert.equal(result.neighborCount, 0);
  assert.ok(Math.abs(result.moveX - 1) < 1e-9);
  assert.equal(result.moveZ, 0);
});

test('crowd steering pushes overlapping agents apart and remains normalized', () => {
  const result = computeCrowdSteering3D(agent('a', 0, 0), [agent('b', 0.5, 0)]);
  assert.equal(result.overlapCount, 1);
  assert.ok(result.moveX < 0);
  assert.ok(Math.hypot(result.moveX, result.moveZ) <= 1 + 1e-9);
});

test('coincident agents receive finite deterministic opposite separation', () => {
  const a = computeCrowdSteering3D(agent('a', 0, 0, 0, 0), [agent('b', 0, 0, 0, 0)]);
  const b = computeCrowdSteering3D(agent('b', 0, 0, 0, 0), [agent('a', 0, 0, 0, 0)]);
  assert.ok(Number.isFinite(a.moveX) && Number.isFinite(a.moveZ));
  assert.ok(Math.abs(a.moveX + b.moveX) < 1e-9);
  assert.ok(Math.abs(a.moveZ + b.moveZ) < 1e-9);
});

test('neighbor ordering does not change the deterministic result', () => {
  const population = [agent('c', 0.7, 0.1), agent('b', -0.6, 0.2), agent('d', 0.1, -0.8)];
  const first = computeCrowdSteering3D(agent('a', 0, 0), population);
  const second = computeCrowdSteering3D(agent('a', 0, 0), [...population].reverse());
  assert.deepEqual(first, second);
});

test('crowd options and population sizes are strictly bounded', () => {
  assert.throws(() => computeCrowdSteering3D(agent('a', 0, 0), [], { maxNeighbors: 65 }), RangeError);
  assert.throws(() => computeCrowdSteering3D(agent('a', 0, 0), [], { neighborDistance: 0 }), RangeError);
  assert.throws(() => computeCrowdSteering3D(agent('a', 0, 0), Array.from({ length: 129 }, (_, i) => agent(String(i), i, 0))), RangeError);
  assert.throws(() => computeCrowdSteering3D(agent('a', 0, 0), [agent('bad', NaN, 0)]), TypeError);
});

test('selects the nearest neighbors before applying the bounded neighbor budget', () => {
  const result = computeCrowdSteering3D(
    agent('center', 0, 0),
    [agent('aaa-far', 8, 0), agent('zzz-near', 0.5, 0)],
    { maxNeighbors: 1 },
  );
  assert.equal(result.neighborCount, 1);
  assert.equal(result.overlapCount, 1);
  assert.ok(result.moveX < 0);
});

test('rejects duplicate population identities to preserve deterministic ordering', () => {
  assert.throws(
    () => computeCrowdSteering3D(agent('center', 0, 0), [
      agent('duplicate', 0.5, 0),
      agent('duplicate', -0.5, 0),
    ]),
    /duplicate agent ids/,
  );
});
