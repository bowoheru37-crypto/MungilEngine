import assert from 'node:assert/strict';
import test from 'node:test';
import { distanceToSegment } from './racingSim';
import {
  COLLISION_I32_MAX,
  COLLISION_I32_MIN,
  SweepAndPruneBroadphase,
  aabbContainsPoint,
  aabbOverlapsStrict,
  aabbTranslateClamped,
  capsuleVsAabb,
  runBroadphaseParityBenchmark,
  sweptAabbToi,
  validateAabb,
} from '../engine/runtime/collision';
import {
  FixedStepClock,
  WorldOriginRebaser,
  applyPhysicsPreset,
  checkEntityOverlap,
  createPhysicsConfig,
  resolveWorldTransform,
  worldPointFromMeters,
} from '../engine/modules/physics';

test('AABB validation, strict-area overlap, inclusive point containment, and saturating translation', () => {
  assert.equal(validateAabb(null), false);
  assert.equal(validateAabb({ minX: 10, minY: 0, maxX: 5, maxY: 2 }), false);
  assert.equal(validateAabb({ minX: 0, minY: 0, maxX: Number.NaN, maxY: 1 }), false);
  assert.equal(validateAabb({ minX: 0, minY: 0, maxX: 10, maxY: 10 }), true);

  // Edge-only contact and zero-area boxes must NOT count as strict overlaps
  const left = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  const touchingEdge = { minX: 10, minY: 0, maxX: 20, maxY: 10 };
  const degenerateLine = { minX: 5, minY: 2, maxX: 5, maxY: 8 };
  const overlapping = { minX: 9, minY: 9, maxX: 12, maxY: 12 };
  assert.equal(aabbOverlapsStrict(left, touchingEdge), false);
  assert.equal(aabbOverlapsStrict(left, degenerateLine), false);
  assert.equal(aabbOverlapsStrict(left, overlapping), true);

  // Point containment is inclusive of edges/corners
  assert.equal(aabbContainsPoint(left, 0, 10), true);
  assert.equal(aabbContainsPoint(left, 10, 5), true);
  assert.equal(aabbContainsPoint(left, 10.01, 5), false);

  // Atomic failure leaves out untouched; saturating clamp keeps bounds within INT32
  const out = { minX: 1, minY: 2, maxX: 3, maxY: 4 };
  assert.equal(aabbTranslateClamped(left, Number.POSITIVE_INFINITY, 0, out), false);
  assert.deepEqual(out, { minX: 1, minY: 2, maxX: 3, maxY: 4 });

  assert.equal(
    aabbTranslateClamped({ minX: COLLISION_I32_MAX - 5, minY: COLLISION_I32_MIN + 5, maxX: COLLISION_I32_MAX, maxY: COLLISION_I32_MIN + 10 }, 50, -50, out),
    true
  );
  assert.equal(out.maxX, COLLISION_I32_MAX);
  assert.equal(out.minY, COLLISION_I32_MIN);
});

test('capsuleVsAabb and sweptAabbToi detect hits, misses, and boundary normals accurately', () => {
  const box = { minX: 10, minY: 10, maxX: 20, maxY: 20 };
  assert.equal(capsuleVsAabb({ ax: 5, ay: 15, bx: 9, by: 15, radius: 1.5 }, box), true);
  assert.equal(capsuleVsAabb({ ax: 5, ay: 15, bx: 7, by: 15, radius: 1.5 }, box), false);
  assert.equal(capsuleVsAabb({ ax: 0, ay: 0, bx: 2, by: 2, radius: -1 }, box), false);

  const mover = { minX: 0, minY: 12, maxX: 4, maxY: 16 };
  const hit = sweptAabbToi(mover, 12, 0, box);
  assert.ok(hit);
  assert.ok(Math.abs(hit.toi - 0.5) < 1e-9);
  assert.equal(hit.normalX, -1);
  assert.equal(hit.normalY, 0);

  // Too slow to reach within [0, 1]
  assert.equal(sweptAabbToi(mover, 2, 0, box), null);
  // Already overlapping strictly at t=0
  const zeroHit = sweptAabbToi({ minX: 12, minY: 12, maxX: 16, maxY: 16 }, 5, 0, box);
  assert.deepEqual(zeroHit, { toi: 0, normalX: 0, normalY: 0 });
});

test('SweepAndPruneBroadphase and UniformSpatialGrid have zero missed overlap pairs across all 4 benchmarks', () => {
  assert.throws(() => new SweepAndPruneBroadphase(0), RangeError);
  const sap = new SweepAndPruneBroadphase(8, 16);
  assert.equal(sap.setBody(-1, 0, 0, 1, 1), false);
  assert.equal(sap.setBody(0, 0, 0, 5, 5), true);
  assert.equal(sap.setBody(1, 5, 0, 10, 5), true); // edge-touching -> 0 strict pairs
  assert.equal(sap.computePairs(true), 0);

  for (const dist of ['sparse', 'clustered', 'dense', 'large_spanning'] as const) {
    const report = runBroadphaseParityBenchmark(dist, 96, 4096);
    assert.equal(report.sapMissedTruePairs, 0, `${dist}: SAP missed pairs`);
    assert.equal(report.gridMissedTruePairs, 0, `${dist}: Grid missed pairs`);
  }
});

test('physics module facade: FixedStepClock, WorldOriginRebaser, presets, hierarchy transforms, and SAT overlap', () => {
  const clock = new FixedStepClock({ stepSec: 1 / 30, maxSubsteps: 3 });
  let steps = 0;
  clock.reset(1000);
  clock.tick(1500, () => {
    steps += 1;
  });
  assert.equal(steps, 3);
  assert.ok(clock.droppedBacklogSec > 0);
  clock.pause();
  const pausedRes = clock.tick(1600, () => {
    steps += 1;
  });
  assert.equal(pausedRes.stepsRun, 0);
  assert.equal(steps, 3);

  const rebaser = new WorldOriginRebaser(worldPointFromMeters(0, 0, 0), 500);
  const near = worldPointFromMeters(120, 0, 10);
  assert.equal(rebaser.update(near), false);
  const far = worldPointFromMeters(125_400, 12, -89_300);
  assert.equal(rebaser.update(far), true);
  const local = rebaser.toLocal(far);
  assert.deepEqual(local, { x: 0, y: 0, z: 0 });

  const cfg = applyPhysicsPreset(createPhysicsConfig('Default', 'aabb', { width: 40, height: 24 }), 'Ghost');
  assert.equal(cfg.isTrigger, true);
  assert.equal(cfg.gravityScale, 0);

  const root = { id: 'root', x: 100, y: 50, rotationDeg: 90, scale: 2, physics: createPhysicsConfig('Default', 'aabb') };
  const child = { id: 'child', parentId: 'root', x: 10, y: 0, rotationDeg: 0, scale: 1, physics: createPhysicsConfig('Default', 'aabb') };
  const map = new Map([['root', root], ['child', child]]);
  const xf = resolveWorldTransform(child, map);
  assert.ok(xf);
  // (10 * 2) rotated +90 deg around (100, 50) -> (100, 70)
  assert.ok(Math.abs(xf.x - 100) < 1e-6);
  assert.ok(Math.abs(xf.y - 70) < 1e-6);
  assert.equal(checkEntityOverlap(root, child, map), true);

  // Cycle in hierarchy returns null cleanly instead of stack overflow
  const cycA = { id: 'a', parentId: 'b', x: 0, y: 0 };
  const cycB = { id: 'b', parentId: 'a', x: 0, y: 0 };
  assert.equal(resolveWorldTransform(cycA, new Map([['a', cycA], ['b', cycB]])), null);
});


test('racing segment distance uses stable clamped projection for interior, exterior, and degenerate segments', () => {
  assert.equal(distanceToSegment(5, 3, 0, 0, 10, 0), 3);
  assert.equal(distanceToSegment(-2, 0, 0, 0, 10, 0), 2);
  assert.equal(distanceToSegment(12, 0, 0, 0, 10, 0), 2);
  assert.equal(distanceToSegment(3, 4, 1, 1, 1, 1),  Math.hypot(2, 3));
});
