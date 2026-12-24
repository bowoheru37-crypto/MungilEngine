import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CANONICAL_MOBILE_BUDGETS, validateCanonicalSceneGraphContract } from './canonicalContracts.ts';
import {
  resolveElasticCollision2D,
  stepSpringDamper1D,
  stepSpringDamperVec2,
  sweptCircleToi,
} from './mungilStdMath.ts';
import { generateProceduralEcosystem, verifyEcosystemConformance } from './proceduralEcosystem.ts';
import type { ArtStyleId } from './types.ts';

test('stepSpringDamper1D and stepSpringDamperVec2 converge cleanly across damping regimes without divergence', () => {
  for (const zeta of [0.45, 1.0, 2.2]) {
    let pos = 0;
    let vel = 0;
    for (let i = 0; i < 180; i += 1) {
      const step = stepSpringDamper1D(pos, vel, 10, 3.0, zeta, 1 / 60);
      pos = step.position;
      vel = step.velocity;
      assert.ok(Number.isFinite(pos) && Number.isFinite(vel));
    }
    assert.ok(Math.abs(pos - 10) < 0.05, `Expected convergence near target=10 for zeta=${zeta}, got ${pos}`);
    assert.ok(Math.abs(vel) < 0.25, `Expected near-zero velocity for zeta=${zeta}, got ${vel}`);
  }

  // High-frequency stiff spring at coarse dt remains bounded
  const stiff = stepSpringDamper1D(12, -50, 0, 35, 0.8, 0.25);
  assert.ok(Number.isFinite(stiff.position) && Math.abs(stiff.position) <= 12);

  // 2D spring converges cleanly
  let v2 = { x: -4, y: 6, vx: 0, vy: 0 };
  for (let i = 0; i < 120; i += 1) {
    v2 = stepSpringDamperVec2(v2.x, v2.y, v2.vx, v2.vy, 3, -2, 2.5, 1.0, 1 / 60);
  }
  assert.ok(Math.hypot(v2.x - 3, v2.y + 2) < 0.05);
});

test('sweptCircleToi computes exact contact time, normal, initial overlap, and separating misses', () => {
  // Distance between edges = 2, closing relative speed = 4 -> exact TOI = 0.5
  const headOn = sweptCircleToi(0, 0, 2, 0, 1, 4, 0, -2, 0, 1);
  assert.equal(headOn.hit, true);
  assert.ok(Math.abs(headOn.toi - 0.5) < 1e-6);
  assert.ok(Math.abs(headOn.nx - 1) < 1e-6);
  assert.ok(Math.abs(headOn.ny) < 1e-6);

  // Already overlapping at t=0
  const overlapping = sweptCircleToi(0, 0, 0, 0, 1.5, 1, 0, 0, 0, 1.0);
  assert.equal(overlapping.hit, true);
  assert.equal(overlapping.toi, 0);

  // Moving apart
  const separating = sweptCircleToi(0, 0, -2, 0, 1, 4, 0, 2, 0, 1);
  assert.equal(separating.hit, false);

  // Parallel trajectories outside radii sum
  const parallelMiss = sweptCircleToi(0, 0, 5, 0, 1, 0, 3, 5, 0, 1);
  assert.equal(parallelMiss.hit, false);
});

test('resolveElasticCollision2D conserves linear momentum and respects immovable static bodies', () => {
  const a = { x: 0, y: 0, vx: 6, vy: 0, radius: 1, mass: 2 };
  const b = { x: 1.5, y: 0, vx: -2, vy: 0, radius: 1, mass: 1 };
  const initialMomentumX = a.mass * a.vx + b.mass * b.vx;

  const res = resolveElasticCollision2D(a, b, 1.0);
  assert.equal(res.collided, true);
  assert.ok(Math.abs(res.penetration - 0.5) < 1e-6);
  assert.ok(Math.hypot(res.b.x - res.a.x, res.b.y - res.a.y) >= 1.999);

  const finalMomentumX = res.a.mass * res.a.vx + res.b.mass * res.b.vx;
  assert.ok(Math.abs(finalMomentumX - initialMomentumX) < 1e-6);
  assert.ok(res.a.vx < a.vx && res.b.vx > b.vx);

  // Static wall collision
  const ball = { x: 0, y: 0, vx: 4, vy: 0, radius: 1, mass: 1 };
  const wall = { x: 1.8, y: 0, vx: 0, vy: 0, radius: 1, mass: 0 };
  const staticHit = resolveElasticCollision2D(ball, wall, 1.0);
  assert.equal(staticHit.collided, true);
  assert.equal(staticHit.b.x, 1.8);
  assert.equal(staticHit.b.vx, 0);
  assert.ok(Math.abs(staticHit.a.vx + 4) < 1e-6);
});

test('generateProceduralEcosystem is deterministic, clears player spawn, and conforms to Tier-0 canonical scene budgets', () => {
  const eco1 = generateProceduralEcosystem(2026, 'pixel');
  const eco2 = generateProceduralEcosystem(2026, 'pixel');
  assert.deepEqual(eco1, eco2);
  assert.equal(eco1.budgetCheck.ok, true);
  assert.ok(eco1.entities.length >= 8);
  assert.ok(eco1.trophicBalance.producerCount >= 4);

  // Origin spawn clearance check
  for (const ent of eco1.entities) {
    assert.ok(Math.hypot(ent.x, ent.z) >= 2.6 + ent.radius - 1e-4);
  }

  const styles: ArtStyleId[] = ['pixel', 'cyberpunk', 'dark', 'watercolor', 'anime', 'clay', 'retro'];
  for (let i = 0; i < 25; i += 1) {
    const style = styles[i % styles.length]!;
    const eco = generateProceduralEcosystem(100 + i * 73, style, { maxEntities: 24 });
    const sceneCheck = validateCanonicalSceneGraphContract(eco.sceneGraph);
    assert.equal(sceneCheck.ok, true);
    if (sceneCheck.ok) {
      assert.ok(sceneCheck.totalDrawCallsEst <= CANONICAL_MOBILE_BUDGETS.maxDrawCalls);
      assert.ok(sceneCheck.totalTrianglesEst <= CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame);
    }
    const conformance = verifyEcosystemConformance(eco);
    assert.equal(conformance.ok, true);
  }

  const nanEco = generateProceduralEcosystem(2026, 'pixel', {
    worldRadius: Number.NaN,
    maxEntities: Number.POSITIVE_INFINITY,
  });
  assert.equal(nanEco.worldRadius, 28);
  assert.equal(nanEco.budgetCheck.ok, true);
  assert.ok(nanEco.entities.length >= 8);

  const minEco = generateProceduralEcosystem(404, 'pixel', { maxEntities: 8 });
  assert.ok(minEco.entities.length <= 8);
  assert.equal(minEco.budgetCheck.ok, true);
  assert.ok(minEco.trophicBalance.producerCount >= 4);
  assert.ok(minEco.trophicBalance.herbivoreCount >= 1);
  assert.ok(minEco.trophicBalance.predatorCount >= 1);
  assert.ok(minEco.trophicBalance.hazardCount >= 1);
});
