import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addVec2, addVec3, clamp, crossVec3, degToRad, derivativeCentral, distanceVec3, dotVec2,
  dotVec3, identityMat4, integrateSimpson, inverseMat4, lerp, lengthVec2, lengthVec3,
  multiplyMat4, normalizeVec2, normalizeVec3, radToDeg, rotationZMat4, scaleVec2, scalingMat4,
  smoothstep, subVec2, subVec3, transformPointMat4, translationMat4, vec2, vec3, wrapRadians,
  MAX_NUMERICAL_INTEGRATION_STEPS,
} from './mungilStdMath.ts';

test('2D vector primitives are finite-safe and normalize correctly', () => {
  const a = vec2(3, 4)!;
  const b = vec2(1, 2)!;
  assert.deepEqual(addVec2(a, b), { x: 4, y: 6 });
  assert.deepEqual(subVec2(a, b), { x: 2, y: 2 });
  assert.deepEqual(scaleVec2(a, 2), { x: 6, y: 8 });
  assert.equal(dotVec2(a, b), 11);
  assert.equal(lengthVec2(a), 5);
  assert.deepEqual(normalizeVec2(a), { x: 0.6, y: 0.8 });
  assert.equal(normalizeVec2(vec2(0, 0)!), null);
  assert.equal(addVec2(a, null), null);
});

test('vector operations preserve right-handed cross-product and reject invalid values', () => {
  const x = vec3(1, 0, 0)!;
  const y = vec3(0, 1, 0)!;
  assert.deepEqual(crossVec3(x, y), { x: 0, y: 0, z: 1 });
  assert.equal(dotVec3(x, y), 0);
  assert.equal(lengthVec3(vec3(3, 4, 0)!), 5);
  assert.deepEqual(normalizeVec3(vec3(0, 3, 4)!), { x: 0, y: 0.6, z: 0.8 });
  assert.equal(normalizeVec3(vec3(0, 0, 0)!), null);
  assert.equal(vec3(Number.NaN, 0, 0), null);
  assert.equal(addVec3(x, vec3(Infinity, 0, 0)), null);
  assert.equal(addVec3(x, null), null);
  assert.deepEqual(subVec3(vec3(4, 5, 6)!, vec3(1, 2, 3)!), { x: 3, y: 3, z: 3 });
  assert.equal(distanceVec3(x, y), Math.SQRT2);
});

test('angle and interpolation helpers define boundaries and reject invalid ranges', () => {
  assert.ok(Math.abs(degToRad(180)! - Math.PI) < 1e-14);
  assert.ok(Math.abs(radToDeg(Math.PI)! - 180) < 1e-12);
  assert.equal(wrapRadians(3 * Math.PI), -Math.PI);
  assert.equal(wrapRadians(Number.POSITIVE_INFINITY), null);
  assert.equal(lerp(2, 4, 0.5), 3);
  assert.equal(clamp(8, 0, 5), 5);
  assert.equal(clamp(1, 2, 0), null);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  assert.equal(smoothstep(1, 1, 0.5), null);
});

test('matrix transforms follow column-major, column-vector convention', () => {
  const translation = translationMat4(4, -2, 3)!;
  const rotation = rotationZMat4(Math.PI / 2)!;
  const scale = scalingMat4(2, 2, 2)!;
  const combined = multiplyMat4(translation, multiplyMat4(rotation, scale)!)!;
  const transformed = transformPointMat4(combined, vec3(1, 0, 0)!);
  assert.ok(transformed);
  assert.ok(Math.abs(transformed.x - 4) < 1e-12);
  assert.ok(Math.abs(transformed.y) < 1e-12);
  assert.ok(Math.abs(transformed.z - 3) < 1e-12);

  const inverse = inverseMat4(combined)!;
  const roundTrip = multiplyMat4(combined, inverse)!;
  const identity = identityMat4();
  for (let i = 0; i < 16; i += 1) assert.ok(Math.abs(roundTrip[i]! - identity[i]!) < 1e-10);
  assert.equal(inverseMat4(scalingMat4(1, 0, 1)!), null);
  assert.equal(multiplyMat4([1, 2], identity), null);
  assert.deepEqual(transformPointMat4(identity, vec3(1, 2, 3)!), { x: 1, y: 2, z: 3 });
});

test('bounded numerical calculus returns deterministic values and enforces budgets', () => {
  const derivative = derivativeCentral((x) => x * x * x, 2, 1e-4);
  assert.ok(derivative);
  assert.ok(Math.abs(derivative.value - 12) < 1e-6);
  assert.equal(derivative.evaluations, 2);
  const integral = integrateSimpson((x) => x * x, 0, 1, 100);
  assert.ok(integral);
  assert.ok(Math.abs(integral.value - 1 / 3) < 1e-12);
  assert.equal(integral.evaluations, 101);
  assert.equal(integrateSimpson(() => 1, 0, 1, 3), null);
  assert.equal(integrateSimpson(() => 1, 0, 1, MAX_NUMERICAL_INTEGRATION_STEPS + 2), null);
  assert.equal(integrateSimpson(() => Number.NaN, 0, 1, 8), null);
  assert.equal(derivativeCentral(() => { throw new Error('expected'); }, 1), null);
  assert.deepEqual(integrateSimpson(() => 10, 3, 3), { value: 0, evaluations: 0 });
});


test('quaternion rotations and interpolation are normalized and right-handed', async () => {
  const { quat, normalizeQuat, quatFromAxisAngle, rotateVec3ByQuat, slerpQuat } = await import('./mungilStdMath.ts');
  const quarterTurn = quatFromAxisAngle(vec3(0, 0, 1)!, Math.PI / 2)!;
  const rotated = rotateVec3ByQuat(vec3(1, 0, 0)!, quarterTurn)!;
  assert.ok(Math.abs(rotated.x) < 1e-12);
  assert.ok(Math.abs(rotated.y - 1) < 1e-12);
  assert.deepEqual(normalizeQuat(quat(0, 0, 0, 0)), null);
  assert.ok(slerpQuat(quat(0, 0, 0, 1), quarterTurn, 0.5));
  assert.equal(rotateVec3ByQuat(vec3(1, 0, 0)!, null), null);
});

test('projection and look-at matrices follow documented right-handed OpenGL convention', async () => {
  const { perspectiveMat4, orthographicMat4, lookAtMat4 } = await import('./mungilStdMath.ts');
  assert.ok(perspectiveMat4(Math.PI / 2, 1, 0.1, 100));
  assert.equal(perspectiveMat4(0, 1, 0.1, 100), null);
  assert.ok(orthographicMat4(-1, 1, -1, 1, 0.1, 100));
  assert.equal(orthographicMat4(1, 1, -1, 1, 0.1, 100), null);
  const view = lookAtMat4(vec3(0, 0, 5), vec3(0, 0, 0), vec3(0, 1, 0));
  assert.ok(view);
  const origin = transformPointMat4(view, vec3(0, 0, 0)!);
  assert.ok(origin && Math.abs(origin.z + 5) < 1e-12);
  assert.equal(lookAtMat4(vec3(0, 0, 0), vec3(0, 0, 0), vec3(0, 1, 0)), null);
});

test('2D segment intersection and bounded root finding reject ambiguous or unsafe inputs', async () => {
  const { intersectSegments2, bisectRoot } = await import('./mungilStdMath.ts');
  const hit = intersectSegments2(vec2(0, 0), vec2(2, 2), vec2(0, 2), vec2(2, 0));
  assert.ok(hit);
  assert.ok(Math.abs(hit.x - 1) < 1e-12 && Math.abs(hit.y - 1) < 1e-12);
  assert.equal(intersectSegments2(vec2(0, 0), vec2(1, 0), vec2(0, 1), vec2(1, 1)), null);
  assert.equal(intersectSegments2(vec2(0, 0), vec2(2, 0), vec2(1, 0), vec2(3, 0)), null);
  const root = bisectRoot((x) => x * x - 2, 0, 2);
  assert.ok(root && Math.abs(root.value - Math.SQRT2) < 1e-9);
  assert.equal(bisectRoot((x) => x * x + 1, -1, 1), null);
  assert.equal(bisectRoot(() => Number.NaN, 0, 1), null);
  assert.equal(bisectRoot((x) => x - 1, 0, 2, 1e-9, 129), null);
  const extreme = bisectRoot((x) => x, -Number.MAX_VALUE, Number.MAX_VALUE, Number.MIN_VALUE, 8);
  assert.ok(extreme && extreme.value === 0);
  const subnormal = bisectRoot((x) => x - 2 * Number.MIN_VALUE, Number.MIN_VALUE, 3 * Number.MIN_VALUE, Number.MIN_VALUE, 8);
  assert.ok(subnormal && subnormal.value >= Number.MIN_VALUE && subnormal.value <= 3 * Number.MIN_VALUE);

});


test('bounded 2D geometry handles AABB boundaries, segment projection and winding', async () => {
  const { aabb2, containsPointAabb2, intersectAabb2, closestPointOnSegment2, signedTriangleArea2 } =
    await import('./mungilStdMath.ts');
  const a = aabb2(vec2(0, 0), vec2(4, 4));
  const b = aabb2(vec2(4, 1), vec2(6, 3));
  assert.ok(a && b);
  assert.equal(Object.isFrozen(a), true);
  assert.equal(Object.isFrozen(a.min), true);
  assert.equal(containsPointAabb2(a, vec2(0, 2)), true);
  assert.equal(containsPointAabb2(a, vec2(0, 2), false), false);
  assert.deepEqual(intersectAabb2(a, b), { min: { x: 4, y: 1 }, max: { x: 4, y: 3 } });
  assert.equal(intersectAabb2(a, aabb2(vec2(5, 5), vec2(6, 6))), null);
  assert.equal(aabb2(vec2(2, 0), vec2(1, 1)), null);
  assert.deepEqual(closestPointOnSegment2(vec2(2, 3), vec2(0, 0), vec2(4, 0)), { x: 2, y: 0 });
  assert.deepEqual(closestPointOnSegment2(vec2(5, 1), vec2(1, 1), vec2(1, 1)), { x: 1, y: 1 });
  assert.equal(closestPointOnSegment2(vec2(Number.NaN, 0), vec2(0, 0), vec2(1, 1)), null);
  assert.equal(signedTriangleArea2(vec2(0, 0), vec2(2, 0), vec2(0, 2)), 2);
  assert.equal(signedTriangleArea2(vec2(0, 0), vec2(0, 2), vec2(2, 0)), -2);
  assert.equal(signedTriangleArea2(vec2(0, 0), vec2(Number.MAX_VALUE, 0), vec2(0, Number.MAX_VALUE)), null);
});


test('bounded adaptive Simpson integration estimates smooth and reversed integrals', async () => {
  const { integrateAdaptiveSimpson } = await import('./mungilStdMath.ts');

  const quartic = integrateAdaptiveSimpson((x) => x ** 4, 0, 1, 1e-10);
  assert.ok(quartic);
  assert.ok(Math.abs(quartic.value - 0.2) <= 1e-10);
  assert.ok(quartic.estimatedError <= 1e-10);
  assert.ok(quartic.evaluations <= 4096);
  assert.ok(quartic.acceptedIntervals > 0);
  assert.equal(Object.isFrozen(quartic), true);

  const sine = integrateAdaptiveSimpson(Math.sin, 0, Math.PI, 1e-10);
  assert.ok(sine);
  assert.ok(Math.abs(sine.value - 2) <= 1e-10);

  const reversed = integrateAdaptiveSimpson((x) => x * x, 1, 0, 1e-10);
  assert.ok(reversed);
  assert.ok(Math.abs(reversed.value + 1 / 3) <= 1e-10);
});

test('adaptive Simpson integration reuses samples and reports exact evaluation counts', async () => {
  const { integrateAdaptiveSimpson } = await import('./mungilStdMath.ts');
  let calls = 0;
  const result = integrateAdaptiveSimpson(() => { calls += 1; return 7; }, -2, 3);
  assert.ok(result);
  assert.equal(result.value, 35);
  assert.equal(result.evaluations, 5);
  assert.equal(calls, result.evaluations);
  assert.equal(result.estimatedError, 0);

  assert.deepEqual(
    integrateAdaptiveSimpson(() => { throw new Error('must not run'); }, 4, 4),
    { value: 0, evaluations: 0, estimatedError: 0, acceptedIntervals: 0 }
  );
});

test('adaptive Simpson integration fails closed on invalid inputs and exhausted budgets', async () => {
  const { integrateAdaptiveSimpson, MAX_ADAPTIVE_INTEGRATION_EVALUATIONS } =
    await import('./mungilStdMath.ts');
  assert.equal(integrateAdaptiveSimpson(() => 1, 0, 1, 0), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, 0, 1, 1e-9, 4), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, 0, 1, 1e-9, MAX_ADAPTIVE_INTEGRATION_EVALUATIONS + 1), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, 0, 1, 1e-9, 4096, 0), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, 0, 1, 1e-9, 4096, 21), null);
  assert.equal(integrateAdaptiveSimpson(() => Number.NaN, 0, 1), null);
  assert.equal(integrateAdaptiveSimpson(() => Infinity, 0, 1), null);
  assert.equal(integrateAdaptiveSimpson(() => { throw new Error('expected'); }, 0, 1), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, Number.NaN, 1), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, Number.MIN_VALUE, 2 * Number.MIN_VALUE), null);
  assert.equal(integrateAdaptiveSimpson((x) => x ** 4, 0, 1, 1e-14, 4096, 1), null);
  assert.equal(integrateAdaptiveSimpson(Math.sin, 0, 100, 1e-14, 5, 20), null);
});

 
test('bounded adaptive Simpson integration estimates smooth and reversed integrals', async () => {
  const { integrateAdaptiveSimpson } = await import('./mungilStdMath.ts');

  const quartic = integrateAdaptiveSimpson((x) => x ** 4, 0, 1, 1e-10);
  assert.ok(quartic);
  assert.ok(Math.abs(quartic.value - 0.2) <= 1e-10);
  assert.ok(quartic.estimatedError <= 1e-10);
  assert.ok(quartic.evaluations <= 4096);
  assert.ok(quartic.acceptedIntervals > 0);
  assert.equal(Object.isFrozen(quartic), true);

  const sine = integrateAdaptiveSimpson(Math.sin, 0, Math.PI, 1e-10);
  assert.ok(sine);
  assert.ok(Math.abs(sine.value - 2) <= 1e-10);

  const reversed = integrateAdaptiveSimpson((x) => x * x, 1, 0, 1e-10);
  assert.ok(reversed);
  assert.ok(Math.abs(reversed.value + 1 / 3) <= 1e-10);
});

test('adaptive Simpson integration reuses samples and reports exact evaluation counts', async () => {
  const { integrateAdaptiveSimpson } = await import('./mungilStdMath.ts');
  let calls = 0;
  const result = integrateAdaptiveSimpson(() => { calls += 1; return 7; }, -2, 3);
  assert.ok(result);
  assert.equal(result.value, 35);
  assert.equal(result.evaluations, 5);
  assert.equal(calls, result.evaluations);
  assert.equal(result.estimatedError, 0);

  assert.deepEqual(
    integrateAdaptiveSimpson(() => { throw new Error('must not run'); }, 4, 4),
    { value: 0, evaluations: 0, estimatedError: 0, acceptedIntervals: 0 }
  );
});

test('adaptive Simpson integration fails closed on invalid inputs and exhausted budgets', async () => {
  const { integrateAdaptiveSimpson, MAX_ADAPTIVE_INTEGRATION_EVALUATIONS } =
    await import('./mungilStdMath.ts');
  assert.equal(integrateAdaptiveSimpson(() => 1, 0, 1, 0), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, 0, 1, 1e-9, 4), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, 0, 1, 1e-9, MAX_ADAPTIVE_INTEGRATION_EVALUATIONS + 1), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, 0, 1, 1e-9, 4096, 0), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, 0, 1, 1e-9, 4096, 21), null);
  assert.equal(integrateAdaptiveSimpson(() => Number.NaN, 0, 1), null);
  assert.equal(integrateAdaptiveSimpson(() => Infinity, 0, 1), null);
  assert.equal(integrateAdaptiveSimpson(() => { throw new Error('expected'); }, 0, 1), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, Number.NaN, 1), null);
  assert.equal(integrateAdaptiveSimpson(() => 1, Number.MIN_VALUE, 2 * Number.MIN_VALUE), null);
  assert.equal(integrateAdaptiveSimpson((x) => x ** 4, 0, 1, 1e-14, 4096, 1), null);
  assert.equal(integrateAdaptiveSimpson(Math.sin, 0, 100, 1e-14, 5, 20), null);
});
