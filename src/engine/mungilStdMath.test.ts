import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addVec2, addVec3, clamp, crossVec3, degToRad, derivativeCentral, distanceVec3, dotVec2, orient2DSign,
  dotVec3, identityMat4, integrateRk4, integrateSimpson, inverseMat4, lerp, lengthVec2, lengthVec3,
  multiplyMat4, normalizeVec2, normalizeVec3, radToDeg, rotationZMat4, scaleVec2, scalingMat4,
  smoothstep, subVec2, subVec3, transformPointMat4, translationMat4, vec2, vec3, wrapRadians,
  MAX_NUMERICAL_INTEGRATION_STEPS, MAX_ODE_DIMENSION, MAX_ODE_STEPS,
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
  assert.equal(bisectRoot((x) => x * x - 2, 0, 2, 1e-15, 1), null);
  assert.equal(bisectRoot((x) => x * x - 2, 0, 2, 1e-15, 2), null);
  assert.equal(bisectRoot((x) => x, 1, 1 + Number.EPSILON, Number.MIN_VALUE, 8), null);
  assert.equal(bisectRoot(null as unknown as (x: number) => number, 0, 1), null);
  assert.equal(bisectRoot((x) => x - 1, 0, 2, 1e-9, 129), null);
  const extreme = bisectRoot((x) => x, -Number.MAX_VALUE, Number.MAX_VALUE, Number.MIN_VALUE, 8);
  assert.ok(extreme && extreme.value === 0);
  const subnormal = bisectRoot((x) => x - 2 * Number.MIN_VALUE, Number.MIN_VALUE, 3 * Number.MIN_VALUE, Number.MIN_VALUE, 8);
  assert.ok(subnormal && subnormal.value >= Number.MIN_VALUE && subnormal.value <= 3 * Number.MIN_VALUE);

});


test('bounded 2D geometry handles AABB boundaries, segment projection, polygon containment and winding', async () => {
  const {
    aabb2, containsPointAabb2, intersectAabb2, closestPointOnSegment2, signedTriangleArea2,
    MAX_POLYGON_VERTICES, signedPolygonArea2, containsPointPolygon2,
  } = await import('./mungilStdMath.ts');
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

  const lShape = [
    vec2(0, 0)!, vec2(4, 0)!, vec2(4, 1)!, vec2(1, 1)!, vec2(1, 4)!, vec2(0, 4)!,
  ];
  assert.equal(signedPolygonArea2(lShape), 7);
  assert.equal(signedPolygonArea2([...lShape].reverse()), -7);
  assert.equal(containsPointPolygon2(lShape, vec2(0.5, 3)), true);
  assert.equal(containsPointPolygon2(lShape, vec2(2, 2)), false);
  assert.equal(containsPointPolygon2(lShape, vec2(4, 0.5)), true);
  assert.equal(containsPointPolygon2(lShape, vec2(1, 1)), true);
  assert.equal(signedPolygonArea2([vec2(0, 0)!, vec2(1, 0)!]), null);
  assert.equal(containsPointPolygon2([vec2(0, 0)!, vec2(1, 0)!], vec2(0.5, 0)), false);

  const oversized = Array.from({ length: MAX_POLYGON_VERTICES + 1 }, (_, i) => vec2(Math.cos(i), Math.sin(i)));
  assert.equal(signedPolygonArea2(oversized), null);
  assert.equal(containsPointPolygon2(oversized, vec2(0, 0)), false);

  const sparse = new Array(4);
  sparse[0] = vec2(0, 0);
  sparse[1] = vec2(2, 0);
  sparse[2] = vec2(2, 2);
  assert.equal(signedPolygonArea2(sparse), null);
  assert.equal(containsPointPolygon2(sparse, vec2(1, 0)), false);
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

 
test('finite-safe trigonometric and hyperbolic primitives define units and domains', async () => {
  const {
    sinRadians, cosRadians, tanRadians, asinRadians, acosRadians, atanRadians,
    atan2Radians, sinh, cosh, tanh, asinh, acosh, atanh
  } = await import('./mungilStdMath.ts');

  assert.ok(Math.abs((sinRadians(Math.PI / 2) ?? 0) - 1) < 1e-14);
  assert.ok(Math.abs((cosRadians(Math.PI) ?? 0) + 1) < 1e-14);
  assert.equal(tanRadians(0), 0);
  assert.equal(tanRadians(Math.PI / 2), null);
  assert.equal(tanRadians(0, 0), null);

  assert.ok(Math.abs((asinRadians(0.5) ?? 0) - Math.PI / 6) < 1e-14);
  assert.ok(Math.abs((acosRadians(0.5) ?? 0) - Math.PI / 3) < 1e-14);
  assert.ok(Math.abs((atanRadians(1) ?? 0) - Math.PI / 4) < 1e-14);
  assert.ok(Math.abs((atan2Radians(1, 0) ?? 0) - Math.PI / 2) < 1e-14);
  assert.equal(atan2Radians(0, 0), null);

  assert.ok(Math.abs((sinh(1) ?? 0) - Math.sinh(1)) < 1e-14);
  assert.equal(cosh(0), 1);
  assert.equal(tanh(0), 0);
  assert.ok(Math.abs((asinh(1) ?? 0) - Math.asinh(1)) < 1e-14);
  assert.equal(acosh(1), 0);
  assert.equal(atanh(0), 0);

  assert.equal(sinRadians(Number.NaN), null);
  assert.equal(cosRadians(Infinity), null);
  assert.equal(tanRadians(1, -1), null);
  assert.equal(asinRadians(1.01), null);
  assert.equal(acosRadians(-1.01), null);
  assert.equal(atanRadians(Number.NEGATIVE_INFINITY), null);
  assert.equal(atan2Radians(Number.NaN, 1), null);
  assert.equal(sinh(1000), null);
  assert.equal(cosh(1000), null);
  assert.equal(tanh(Number.NaN), null);
  assert.equal(asinh(Infinity), null);
  assert.equal(acosh(0.99), null);
  assert.equal(atanh(1), null);
});

test('matrix validation accepts generic array-like storage and rejects malformed entries', async () => {
  const { identityMat4, multiplyMat4, transformPointMat4, vec3 } = await import('./mungilStdMath.ts');
  const identity = identityMat4();
  const arrayLike = { length: 16, ...Object.fromEntries(Array.from(identity, (value, index) => [index, value])) };
  assert.ok(multiplyMat4(arrayLike, identity));
  assert.deepEqual(transformPointMat4(arrayLike, vec3(2, 3, 4)!), { x: 2, y: 3, z: 4 });

  const malformed = { ...arrayLike, 7: Number.NaN };
  assert.equal(multiplyMat4(malformed, identity), null);
  assert.equal(transformPointMat4(malformed, vec3(2, 3, 4)!), null);
  assert.equal(multiplyMat4({ length: 15 }, identity), null);
});

test('bounded RK4 ODE integration solves scalar and coupled systems with fixed work', () => {
  const exponential = integrateRk4((_time, state) => [state[0]!], 0, 1, [1], 100);
  assert.ok(exponential);
  assert.ok(Math.abs(exponential.state[0]! - Math.E) < 5e-10);
  assert.equal(exponential.steps, 100);
  assert.equal(exponential.evaluations, 400);
  assert.equal(Object.isFrozen(exponential), true);
  assert.equal(Object.isFrozen(exponential.state), true);

  const oscillator = integrateRk4(
    (_time, state) => [state[1]!, -state[0]!],
    0, 2 * Math.PI, [1, 0], 256
  );
  assert.ok(oscillator);
  assert.ok(Math.abs(oscillator.state[0]! - 1) < 1e-6);
  assert.ok(Math.abs(oscillator.state[1]!) < 1e-6);

  const reverse = integrateRk4(() => [1], 1, 0, [2], 16);
  assert.ok(reverse);
  assert.ok(Math.abs(reverse.state[0]! - 1) < 1e-14);
  assert.equal(reverse.finalTime, 0);
});

test('RK4 rejects malformed, non-finite, unrepresentable and over-budget systems', () => {
  assert.equal(integrateRk4(() => [1], 0, 1, [0], 0), null);
  assert.equal(integrateRk4(() => [1], 0, 1, [0], MAX_ODE_STEPS + 1), null);
  assert.equal(integrateRk4(() => [1], 0, 1, new Array(MAX_ODE_DIMENSION + 1).fill(0)), null);
  assert.equal(integrateRk4(() => [1], 0, 1, [Number.NaN]), null);
  assert.equal(integrateRk4(() => [Number.POSITIVE_INFINITY], 0, 1, [0]), null);
  assert.equal(integrateRk4(() => [1, 2], 0, 1, [0]), null);
  assert.equal(integrateRk4(() => { throw new Error('expected'); }, 0, 1, [0]), null);
  assert.equal(integrateRk4(() => [1], Number.NaN, 1, [0]), null);
  assert.equal(integrateRk4(() => [1], 1, 1 + Number.EPSILON, [0], 2), null);

  const zero = integrateRk4(() => { throw new Error('must not run'); }, 3, 3, [4, 5]);
  assert.deepEqual(zero, {
    finalTime: 3, state: [4, 5], steps: 0, evaluations: 0
  });
});


test('finite-safe scalar and projection helpers preserve valid outputs and reject non-finite inputs', async () => {
  const { perspectiveMat4, orthographicMat4, translationMat4, scalingMat4, quat } =
    await import('./mungilStdMath.ts');
  assert.equal(lerp(0, 10, 0.25), 2.5);
  assert.equal(lerp(Number.NaN, 1, 0), null);
  assert.equal(clamp(2, 0, 1), 1);
  assert.equal(clamp(Number.POSITIVE_INFINITY, 0, 1), null);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  assert.equal(smoothstep(0, 1, Number.NaN), null);
  assert.equal(quat(0, 0, 0, 1)?.w, 1);
  assert.equal(quat(Number.NaN, 0, 0, 1), null);
  assert.equal(translationMat4(1, 2, 3)?.[12], 1);
  assert.equal(translationMat4(1, Number.NaN, 3), null);
  assert.ok(scalingMat4(2, 3, 4));
  assert.equal(scalingMat4(2, Number.POSITIVE_INFINITY, 4), null);
  assert.ok(perspectiveMat4(Math.PI / 3, 16 / 9, 0.1, 100));
  assert.equal(perspectiveMat4(Math.PI / 3, Number.NaN, 0.1, 100), null);
  assert.ok(orthographicMat4(-1, 1, -1, 1, 0.1, 10));
  assert.equal(orthographicMat4(-1, 1, -1, 1, 0.1, Infinity), null);
});

test('matrix inversion reuses one flat scratch buffer and remains numerically correct', async () => {
  const { translationMat4, scalingMat4 } = await import('./mungilStdMath.ts');
  const matrix = multiplyMat4(
    translationMat4(3, -2, 7)!,
    scalingMat4(2, 4, 0.5)!
  );
  assert.ok(matrix);
  const inverse = inverseMat4(matrix);
  assert.ok(inverse);
  const product = multiplyMat4(matrix, inverse);
  assert.ok(product);
  for (let i = 0; i < 16; i += 1) {
    const expected = i % 5 === 0 ? 1 : 0;
    assert.ok(Math.abs(product[i]! - expected) < 1e-12);
  }
  const singular = new Float64Array(16);
  assert.equal(inverseMat4(singular), null);
});

test('Q16.16 fixed-point, i16 packing, LFSR16, easing curves, 2:1 isometric transforms, and RGBA blend modes are exact', async () => {
  const {
    floatToQ16, q16ToFloat, q16Mul, q16Div,
    packCoordsI16, unpackCoordX, unpackCoordY,
    stepLfsr16, evaluateEasing,
    gridToIsoScreen, isoScreenToGrid, blendRgbaPixel,
  } = await import('./mungilStdMath.ts');

  const qA = floatToQ16(2.5)!;
  const qB = floatToQ16(1.5)!;
  assert.equal(q16ToFloat(q16Mul(qA, qB)!), 3.75);
  assert.ok(Math.abs(q16ToFloat(q16Div(qA, qB)!)! - 2.5 / 1.5) < 1e-4);
  assert.equal(q16Div(qA, 0), null);
  assert.equal(floatToQ16(Number.NaN), null);

  const packed = packCoordsI16(-42, 319)!;
  assert.equal(unpackCoordX(packed), -42);
  assert.equal(unpackCoordY(packed), 319);
  assert.equal(packCoordsI16(40000, 0), null);

  const s1 = stepLfsr16(0xace1);
  const s2 = stepLfsr16(s1);
  assert.notEqual(s1, 0);
  assert.notEqual(s1, s2);

  assert.equal(evaluateEasing(0, 'easeOutBounce'), 0);
  assert.equal(evaluateEasing(1, 'easeOutBounce'), 1);
  assert.ok(evaluateEasing(0.8, 'easeOutBack') > 0.9);
  assert.equal(evaluateEasing(Number.NaN, 'linear'), 0);

  const screen = gridToIsoScreen(5, 2, 64, 32)!;
  const roundTrip = isoScreenToGrid(screen.sx, screen.sy, 64, 32)!;
  assert.ok(Math.abs(roundTrip.gx - 5) < 1e-9);
  assert.ok(Math.abs(roundTrip.gy - 2) < 1e-9);

  assert.deepEqual(blendRgbaPixel(200, 100, 50, 255, 128, 128, 128, 255, 'multiply'), [100, 50, 25, 255]);
  assert.deepEqual(blendRgbaPixel(200, 200, 200, 255, 100, 100, 100, 255, 'add'), [255, 255, 255, 255]);
});

test('orient2DSign returns exact orientation for near-collinear, subnormal and overflowing determinants', () => {
  const origin = vec2(0, 0)!;
  const near = vec2(2, 2 + 2 * Number.EPSILON)!; // one representable ULP above 2
  assert.equal(orient2DSign(origin, vec2(1, 1)!, near), 1);
  assert.equal(orient2DSign(origin, near, vec2(1, 1)!), -1);
  assert.equal(orient2DSign(origin, vec2(1, 1)!, vec2(2, 2)!), 0);

  // The exact product is positive but underflows to zero in binary64.
  assert.equal(orient2DSign(
    origin,
    vec2(Number.MIN_VALUE, 0)!,
    vec2(0, Number.MIN_VALUE)!
  ), 1);

  // The exact product is positive but overflows to Infinity in binary64.
  assert.equal(orient2DSign(
    origin,
    vec2(1e308, 0)!,
    vec2(0, 1e308)!
  ), 1);

  assert.equal(orient2DSign(null, vec2(1, 0)!, vec2(0, 1)!), null);
  assert.equal(orient2DSign(origin, vec2(Number.NaN, 1)!, vec2(0, 1)!), null);
});


test('orient2DSign matches an independent BigInt oracle across seeded integer triples and affine invariants', () => {
  // Integer coordinates are represented exactly in binary64 within this range,
  // so this oracle is independent of the predicate's dyadic decomposition.
  const exactOracle = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): -1 | 0 | 1 => {
    const determinant =
      (BigInt(bx) - BigInt(ax)) * (BigInt(cy) - BigInt(ay)) -
      (BigInt(by) - BigInt(ay)) * (BigInt(cx) - BigInt(ax));
    return determinant > 0n ? 1 : determinant < 0n ? -1 : 0;
  };
  let state = 0x6d2b79f5;
  const nextInt = () => {
    state = (Math.imul(state ^ (state >>> 15), state | 1) + 0x6d2b79f5) | 0;
    state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
    return (state ^ (state >>> 14)) % 1_000_000_000;
  };

  for (let i = 0; i < 512; i++) {
    const ax = nextInt(), ay = nextInt();
    const bx = nextInt(), by = nextInt();
    const cx = nextInt(), cy = nextInt();
    const a = vec2(ax, ay)!;
    const b = vec2(bx, by)!;
    const c = vec2(cx, cy)!;
    const expected = exactOracle(ax, ay, bx, by, cx, cy);
    assert.equal(orient2DSign(a, b, c), expected, 'seeded case ' + i);
    assert.equal(orient2DSign(a, c, b), expected === 0 ? 0 : -expected, 'swap B/C ' + i);
    assert.equal(orient2DSign(b, c, a), expected, 'cyclic permutation ' + i);

    const translatedA = vec2(ax + 1234567, ay - 7654321)!;
    const translatedB = vec2(bx + 1234567, by - 7654321)!;
    const translatedC = vec2(cx + 1234567, cy - 7654321)!;
    assert.equal(orient2DSign(translatedA, translatedB, translatedC), expected, 'translation ' + i);

    const scaledA = vec2(ax * 2, ay * 2)!;
    const scaledB = vec2(bx * 2, by * 2)!;
    const scaledC = vec2(cx * 2, cy * 2)!;
    assert.equal(orient2DSign(scaledA, scaledB, scaledC), expected, 'positive scale ' + i);
  }
});
