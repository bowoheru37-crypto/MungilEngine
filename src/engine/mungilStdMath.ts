/**
 * MungilLang portable numeric foundation (host-side reference implementation).
 *
 * This module is deliberately dependency-free and allocation-conscious. It is not
 * implicitly wired into the .mg compiler or bytecode ABI; that requires a separately
 * versioned intrinsic/stdlib contract and cross-backend conformance fixtures.
 *
 * Matrix convention: 4x4, column-major storage, column vectors, right-handed space.
 * Angles: radians. Invalid/non-finite inputs return null rather than leaking NaN/Infinity.
 */

export const MUNGIL_MATH_ABI = 'mungil-math-v1' as const;
export const MUNGIL_PI = Math.PI;
export const MUNGIL_TAU = 2 * Math.PI;
export const MUNGIL_EPSILON = 1e-12;
export const MAX_NUMERICAL_INTEGRATION_STEPS = 4096;

export type Vec2 = Readonly<{ x: number; y: number }>;
export type Vec3 = Readonly<{ x: number; y: number; z: number }>;
export type Mat4 = Float64Array;

const finite = (value: number): boolean => Number.isFinite(value);
const finiteVec2 = (v: Vec2 | null | undefined): v is Vec2 => v != null && finite(v.x) && finite(v.y);
const finiteVec3 = (v: Vec3 | null | undefined): v is Vec3 => v != null && finite(v.x) && finite(v.y) && finite(v.z);
const validMat4 = (m: ArrayLike<number>): boolean =>
  m.length === 16 && Array.from(m).every(finite);

export function vec2(x: number, y: number): Vec2 | null {
  return finite(x) && finite(y) ? Object.freeze({ x, y }) : null;
}

export function vec3(x: number, y: number, z: number): Vec3 | null {
  return finite(x) && finite(y) && finite(z) ? Object.freeze({ x, y, z }) : null;
}

export function addVec2(a: Vec2 | null, b: Vec2 | null): Vec2 | null {
  return finiteVec2(a) && finiteVec2(b) ? vec2(a.x + b.x, a.y + b.y) : null;
}

export function subVec2(a: Vec2 | null, b: Vec2 | null): Vec2 | null {
  return finiteVec2(a) && finiteVec2(b) ? vec2(a.x - b.x, a.y - b.y) : null;
}

export function scaleVec2(v: Vec2 | null, scalar: number): Vec2 | null {
  return finiteVec2(v) && finite(scalar) ? vec2(v.x * scalar, v.y * scalar) : null;
}

export function dotVec2(a: Vec2 | null, b: Vec2 | null): number | null {
  if (!finiteVec2(a) || !finiteVec2(b)) return null;
  const result = a.x * b.x + a.y * b.y;
  return finite(result) ? result : null;
}

export function lengthVec2(v: Vec2 | null): number | null {
  if (!finiteVec2(v)) return null;
  const result = Math.hypot(v.x, v.y);
  return finite(result) ? result : null;
}

export function normalizeVec2(v: Vec2 | null, epsilon = MUNGIL_EPSILON): Vec2 | null {
  if (!finiteVec2(v) || !finite(epsilon) || epsilon <= 0) return null;
  const length = Math.hypot(v.x, v.y);
  return finite(length) && length > epsilon ? vec2(v.x / length, v.y / length) : null;
}

export function addVec3(a: Vec3 | null, b: Vec3 | null): Vec3 | null {
  return finiteVec3(a) && finiteVec3(b) ? vec3(a.x + b.x, a.y + b.y, a.z + b.z) : null;
}

export function subVec3(a: Vec3 | null, b: Vec3 | null): Vec3 | null {
  return finiteVec3(a) && finiteVec3(b) ? vec3(a.x - b.x, a.y - b.y, a.z - b.z) : null;
}

export function scaleVec3(v: Vec3 | null, scalar: number): Vec3 | null {
  return finiteVec3(v) && finite(scalar) ? vec3(v.x * scalar, v.y * scalar, v.z * scalar) : null;
}

export function dotVec3(a: Vec3 | null, b: Vec3 | null): number | null {
  if (!finiteVec3(a) || !finiteVec3(b)) return null;
  const result = a.x * b.x + a.y * b.y + a.z * b.z;
  return finite(result) ? result : null;
}

export function crossVec3(a: Vec3 | null, b: Vec3 | null): Vec3 | null {
  if (!finiteVec3(a) || !finiteVec3(b)) return null;
  return vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

export function lengthVec3(v: Vec3): number | null {
  if (!finiteVec3(v)) return null;
  const result = Math.hypot(v.x, v.y, v.z);
  return finite(result) ? result : null;
}

export function normalizeVec3(v: Vec3 | null, epsilon = MUNGIL_EPSILON): Vec3 | null {
  if (!finiteVec3(v) || !finite(epsilon) || epsilon <= 0) return null;
  const length = Math.hypot(v.x, v.y, v.z);
  return finite(length) && length > epsilon ? vec3(v.x / length, v.y / length, v.z / length) : null;
}

export function distanceVec3(a: Vec3 | null, b: Vec3 | null): number | null {
  if (!finiteVec3(a) || !finiteVec3(b)) return null;
  const result = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  return finite(result) ? result : null;
}

export function degToRad(degrees: number): number | null {
  if (!finite(degrees)) return null;
  const result = degrees * (MUNGIL_PI / 180);
  return finite(result) ? result : null;
}

export function radToDeg(radians: number): number | null {
  if (!finite(radians)) return null;
  const result = radians * (180 / MUNGIL_PI);
  return finite(result) ? result : null;
}

export function wrapRadians(radians: number): number | null {
  if (!finite(radians)) return null;
  const wrapped = ((radians + MUNGIL_PI) % MUNGIL_TAU + MUNGIL_TAU) % MUNGIL_TAU - MUNGIL_PI;
  return finite(wrapped) ? wrapped : null;
}

export function lerp(a: number, b: number, t: number): number | null {
  if (![a, b, t].every(finite)) return null;
  const result = a + (b - a) * t;
  return finite(result) ? result : null;
}

export function clamp(value: number, minimum: number, maximum: number): number | null {
  if (![value, minimum, maximum].every(finite) || minimum > maximum) return null;
  return Math.min(maximum, Math.max(minimum, value));
}

export function smoothstep(edge0: number, edge1: number, value: number): number | null {
  if (![edge0, edge1, value].every(finite) || edge0 >= edge1) return null;
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function identityMat4(): Mat4 {
  return new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function translationMat4(x: number, y: number, z: number): Mat4 | null {
  if (![x, y, z].every(finite)) return null;
  const m = identityMat4();
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

export function scalingMat4(x: number, y: number, z: number): Mat4 | null {
  if (![x, y, z].every(finite)) return null;
  return new Float64Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
}

export function rotationZMat4(radians: number): Mat4 | null {
  if (!finite(radians)) return null;
  const c = Math.cos(radians), s = Math.sin(radians);
  return new Float64Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

/** Computes a*b for column-major matrices and column vectors. */
export function multiplyMat4(a: ArrayLike<number>, b: ArrayLike<number>): Mat4 | null {
  if (!validMat4(a) || !validMat4(b)) return null;
  const out = new Float64Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      let value = 0;
      for (let k = 0; k < 4; k += 1) value += a[k * 4 + row]! * b[column * 4 + k]!;
      if (!finite(value)) return null;
      out[column * 4 + row] = value;
    }
  }
  return out;
}

/** Applies a homogeneous transform to a point (w=1), including perspective divide. */
export function transformPointMat4(matrix: ArrayLike<number>, point: Vec3 | null, epsilon = MUNGIL_EPSILON): Vec3 | null {
  if (!validMat4(matrix) || !finiteVec3(point) || !finite(epsilon) || epsilon <= 0) return null;
  const x = matrix[0]! * point.x + matrix[4]! * point.y + matrix[8]! * point.z + matrix[12]!;
  const y = matrix[1]! * point.x + matrix[5]! * point.y + matrix[9]! * point.z + matrix[13]!;
  const z = matrix[2]! * point.x + matrix[6]! * point.y + matrix[10]! * point.z + matrix[14]!;
  const w = matrix[3]! * point.x + matrix[7]! * point.y + matrix[11]! * point.z + matrix[15]!;
  if (![x, y, z, w].every(finite) || Math.abs(w) <= epsilon) return null;
  return vec3(x / w, y / w, z / w);
}

/** Gauss-Jordan inverse with partial pivoting; singular/ill-conditioned pivots fail closed. */
export function inverseMat4(matrix: ArrayLike<number>, epsilon = MUNGIL_EPSILON): Mat4 | null {
  if (!validMat4(matrix) || !finite(epsilon) || epsilon <= 0) return null;
  const rows = Array.from({ length: 4 }, (_, row) => {
    const values = new Float64Array(8);
    for (let column = 0; column < 4; column += 1) values[column] = matrix[column * 4 + row]!;
    values[4 + row] = 1;
    return values;
  });
  for (let column = 0; column < 4; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < 4; row += 1) {
      if (Math.abs(rows[row]![column]!) > Math.abs(rows[pivot]![column]!)) pivot = row;
    }
    const pivotValue = rows[pivot]![column]!;
    if (!finite(pivotValue) || Math.abs(pivotValue) <= epsilon) return null;
    [rows[column], rows[pivot]] = [rows[pivot]!, rows[column]!];
    const pivotRow = rows[column]!;
    for (let j = 0; j < 8; j += 1) pivotRow[j] = pivotRow[j]! / pivotValue;
    for (let row = 0; row < 4; row += 1) {
      if (row === column) continue;
      const current = rows[row]!;
      const factor = current[column]!;
      for (let j = 0; j < 8; j += 1) current[j] = current[j]! - factor * pivotRow[j]!;
    }
  }
  const out = new Float64Array(16);
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const value = rows[row]![4 + column]!;
      if (!finite(value)) return null;
      out[column * 4 + row] = value;
    }
  }
  return out;
}

export type NumericResult = Readonly<{ value: number; evaluations: number }>;

/** Central finite difference. The callback is evaluated exactly twice. */
export function derivativeCentral(
  fn: (x: number) => number,
  x: number,
  step = Math.cbrt(Number.EPSILON) * Math.max(1, Math.abs(x))
): NumericResult | null {
  if (!finite(x) || !finite(step) || step <= 0) return null;
  const left = x - step, right = x + step;
  if (!finite(left) || !finite(right) || left === right) return null;
  try {
    const fLeft = fn(left), fRight = fn(right);
    if (!finite(fLeft) || !finite(fRight)) return null;
    const value = (fRight - fLeft) / (2 * step);
    return finite(value) ? Object.freeze({ value, evaluations: 2 }) : null;
  } catch {
    return null;
  }
}

/** Composite Simpson integration; steps are even and strictly bounded. */
export function integrateSimpson(
  fn: (x: number) => number,
  start: number,
  end: number,
  steps = 256
): NumericResult | null {
  if (![start, end].every(finite) || !Number.isSafeInteger(steps) ||
      steps < 2 || steps > MAX_NUMERICAL_INTEGRATION_STEPS || steps % 2 !== 0) return null;
  if (start === end) return Object.freeze({ value: 0, evaluations: 0 });
  const h = (end - start) / steps;
  if (!finite(h) || h === 0) return null;
  let sum = 0;
  try {
    for (let i = 0; i <= steps; i += 1) {
      const x = i === steps ? end : start + i * h;
      const y = fn(x);
      if (!finite(y)) return null;
      sum += y * (i === 0 || i === steps ? 1 : i % 2 === 0 ? 2 : 4);
      if (!finite(sum)) return null;
    }
  } catch {
    return null;
  }
  const value = (h / 3) * sum;
  return finite(value) ? Object.freeze({ value, evaluations: steps + 1 }) : null;
}
