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
/** Validate matrix storage without materializing an intermediate array in hot paths. */
const validMat4 = (m: ArrayLike<number>): boolean => {
  if (m == null || m.length !== 16) return false;
  for (let i = 0; i < 16; i += 1) {
    if (!finite(m[i]!)) return false;
  }
  return true;
};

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
  if (!finite(a) || !finite(b) || !finite(t)) return null;
  const result = a + (b - a) * t;
  return finite(result) ? result : null;
}

export function clamp(value: number, minimum: number, maximum: number): number | null {
  if (!finite(value) || !finite(minimum) || !finite(maximum) || minimum > maximum) return null;
  return Math.min(maximum, Math.max(minimum, value));
}

export function smoothstep(edge0: number, edge1: number, value: number): number | null {
  if (!finite(edge0) || !finite(edge1) || !finite(value) || edge0 >= edge1) return null;
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function identityMat4(): Mat4 {
  return new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function translationMat4(x: number, y: number, z: number): Mat4 | null {
  if (!finite(x) || !finite(y) || !finite(z)) return null;
  const m = identityMat4();
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

export function scalingMat4(x: number, y: number, z: number): Mat4 | null {
  if (!finite(x) || !finite(y) || !finite(z)) return null;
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
  if (!finite(x) || !finite(y) || !finite(z) || !finite(w) || Math.abs(w) <= epsilon) return null;
  return vec3(x / w, y / w, z / w);
}

/** Gauss-Jordan inverse with partial pivoting; singular/ill-conditioned pivots fail closed. */
export function inverseMat4(matrix: ArrayLike<number>, epsilon = MUNGIL_EPSILON): Mat4 | null {
  if (!validMat4(matrix) || !finite(epsilon) || epsilon <= 0) return null;
  // One contiguous scratch buffer replaces an array of four typed-array rows.
  // Row swaps happen in place, with no temporary tuple/array allocations.
  const rows = new Float64Array(32);
  for (let row = 0; row < 4; row += 1) {
    const rowBase = row * 8;
    for (let column = 0; column < 4; column += 1) {
      rows[rowBase + column] = matrix[column * 4 + row]!;
    }
    rows[rowBase + 4 + row] = 1;
  }
  for (let column = 0; column < 4; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < 4; row += 1) {
      const rowValue = rows[row * 8 + column]!;
      const pivotCandidate = rows[pivot * 8 + column]!;
      if (Math.abs(rowValue) > Math.abs(pivotCandidate)) pivot = row;
    }
    const pivotValue = rows[pivot * 8 + column]!;
    if (!finite(pivotValue) || Math.abs(pivotValue) <= epsilon) return null;
    if (pivot !== column) {
      const pivotBase = pivot * 8;
      const columnBase = column * 8;
      for (let j = 0; j < 8; j += 1) {
        const value = rows[columnBase + j]!;
        rows[columnBase + j] = rows[pivotBase + j]!;
        rows[pivotBase + j] = value;
      }
    }
    const pivotBase = column * 8;
    for (let j = 0; j < 8; j += 1) {
      rows[pivotBase + j] = rows[pivotBase + j]! / pivotValue;
    }
    for (let row = 0; row < 4; row += 1) {
      if (row === column) continue;
      const currentBase = row * 8;
      const factor = rows[currentBase + column]!;
      for (let j = 0; j < 8; j += 1) {
        rows[currentBase + j] = rows[currentBase + j]! - factor * rows[pivotBase + j]!;
      }
    }
  }
  const out = new Float64Array(16);
  for (let row = 0; row < 4; row += 1) {
    const rowBase = row * 8;
    for (let column = 0; column < 4; column += 1) {
      const value = rows[rowBase + 4 + column]!;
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
  if (!finite(start) || !finite(end) || !Number.isSafeInteger(steps) ||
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


/** Unit quaternion (x,y,z,w); right-handed active rotation. */
export type Quat = Readonly<{ x: number; y: number; z: number; w: number }>;

const finiteQuat = (q: Quat | null | undefined): q is Quat =>
  q != null && finite(q.x) && finite(q.y) && finite(q.z) && finite(q.w);

export function quat(x: number, y: number, z: number, w: number): Quat | null {
  return finite(x) && finite(y) && finite(z) && finite(w) ? Object.freeze({ x, y, z, w }) : null;
}

export function normalizeQuat(q: Quat | null, epsilon = MUNGIL_EPSILON): Quat | null {
  if (!finiteQuat(q) || !finite(epsilon) || epsilon <= 0) return null;
  const length = Math.hypot(q.x, q.y, q.z, q.w);
  return finite(length) && length > epsilon
    ? quat(q.x / length, q.y / length, q.z / length, q.w / length)
    : null;
}

export function multiplyQuat(a: Quat | null, b: Quat | null): Quat | null {
  if (!finiteQuat(a) || !finiteQuat(b)) return null;
  return quat(
    a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
  );
}

export function quatFromAxisAngle(axis: Vec3 | null, radians: number): Quat | null {
  if (!finiteVec3(axis) || !finite(radians)) return null;
  const unit = normalizeVec3(axis);
  if (!unit) return null;
  const half = radians * 0.5, s = Math.sin(half);
  return normalizeQuat(quat(unit.x * s, unit.y * s, unit.z * s, Math.cos(half)));
}

export function rotateVec3ByQuat(value: Vec3 | null, rotation: Quat | null): Vec3 | null {
  if (!finiteVec3(value)) return null;
  const q = normalizeQuat(rotation);
  if (!q) return null;
  // Algebraically equivalent to q * (v,0) * conjugate(q), without temporary objects.
  const tx = 2 * (q.y * value.z - q.z * value.y);
  const ty = 2 * (q.z * value.x - q.x * value.z);
  const tz = 2 * (q.x * value.y - q.y * value.x);
  return vec3(
    value.x + q.w * tx + q.y * tz - q.z * ty,
    value.y + q.w * ty + q.z * tx - q.x * tz,
    value.z + q.w * tz + q.x * ty - q.y * tx
  );
}

/** Spherical interpolation; t is intentionally not clamped. */
export function slerpQuat(a: Quat | null, b: Quat | null, t: number): Quat | null {
  const qa = normalizeQuat(a), qb0 = normalizeQuat(b);
  if (!qa || !qb0 || !finite(t)) return null;
  let dot = qa.x * qb0.x + qa.y * qb0.y + qa.z * qb0.z + qa.w * qb0.w;
  const qb = dot < 0 ? quat(-qb0.x, -qb0.y, -qb0.z, -qb0.w)! : qb0;
  dot = Math.min(1, Math.max(-1, Math.abs(dot)));
  if (dot > 0.9995) {
    return normalizeQuat(quat(
      qa.x + (qb.x - qa.x) * t, qa.y + (qb.y - qa.y) * t,
      qa.z + (qb.z - qa.z) * t, qa.w + (qb.w - qa.w) * t
    ));
  }
  const theta = Math.acos(dot), sinTheta = Math.sin(theta);
  if (!finite(sinTheta) || Math.abs(sinTheta) <= MUNGIL_EPSILON) return qa;
  const wa = Math.sin((1 - t) * theta) / sinTheta;
  const wb = Math.sin(t * theta) / sinTheta;
  return normalizeQuat(quat(
    qa.x * wa + qb.x * wb, qa.y * wa + qb.y * wb,
    qa.z * wa + qb.z * wb, qa.w * wa + qb.w * wb
  ));
}

/** Right-handed OpenGL perspective projection, NDC depth [-1,+1]. */
export function perspectiveMat4(fovYRadians: number, aspect: number, near: number, far: number): Mat4 | null {
  if (!finite(fovYRadians) || !finite(aspect) || !finite(near) || !finite(far) ||
      fovYRadians <= 0 || fovYRadians >= MUNGIL_PI || aspect <= 0 || near <= 0 || far <= near) return null;
  const f = 1 / Math.tan(fovYRadians / 2);
  const nf = 1 / (near - far);
  const out = new Float64Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0
  ]);
  return validMat4(out) ? out : null;
}

/** Right-handed orthographic projection, NDC depth [-1,+1]. */
export function orthographicMat4(left: number, right: number, bottom: number, top: number, near: number, far: number): Mat4 | null {
  if (!finite(left) || !finite(right) || !finite(bottom) || !finite(top) || !finite(near) || !finite(far) ||
      left === right || bottom === top || near === far) return null;
  const out = new Float64Array([
    2 / (right - left), 0, 0, 0,
    0, 2 / (top - bottom), 0, 0,
    0, 0, -2 / (far - near), 0,
    -(right + left) / (right - left), -(top + bottom) / (top - bottom),
    -(far + near) / (far - near), 1
  ]);
  return validMat4(out) ? out : null;
}

/** Right-handed view matrix; eye, target and up must define a non-degenerate frame. */
export function lookAtMat4(eye: Vec3 | null, target: Vec3 | null, up: Vec3 | null): Mat4 | null {
  if (!finiteVec3(eye) || !finiteVec3(target) || !finiteVec3(up)) return null;
  const forward = normalizeVec3(vec3(target.x - eye.x, target.y - eye.y, target.z - eye.z));
  if (!forward) return null;
  const side = normalizeVec3(crossVec3(forward, up));
  if (!side) return null;
  const actualUp = crossVec3(side, forward);
  if (!actualUp) return null;
  const out = new Float64Array([
    side.x, actualUp.x, -forward.x, 0,
    side.y, actualUp.y, -forward.y, 0,
    side.z, actualUp.z, -forward.z, 0,
    -(side.x * eye.x + side.y * eye.y + side.z * eye.z),
    -(actualUp.x * eye.x + actualUp.y * eye.y + actualUp.z * eye.z),
    forward.x * eye.x + forward.y * eye.y + forward.z * eye.z, 1
  ]);
  return validMat4(out) ? out : null;
}

export type SegmentIntersection2 = Readonly<{ x: number; y: number; t: number; u: number }>;

/** Returns the unique segment intersection; parallel/collinear overlap is reported as null. */
export function intersectSegments2(
  a: Vec2 | null, b: Vec2 | null, c: Vec2 | null, d: Vec2 | null,
  epsilon = MUNGIL_EPSILON
): SegmentIntersection2 | null {
  if (!finiteVec2(a) || !finiteVec2(b) || !finiteVec2(c) || !finiteVec2(d) || !finite(epsilon) || epsilon <= 0) return null;
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y;
  const denominator = rx * sy - ry * sx;
  if (!finite(denominator) || Math.abs(denominator) <= epsilon) return null;
  const qx = c.x - a.x, qy = c.y - a.y;
  const t = (qx * sy - qy * sx) / denominator;
  const u = (qx * ry - qy * rx) / denominator;
  if (!finite(t) || !finite(u) || t < -epsilon || t > 1 + epsilon || u < -epsilon || u > 1 + epsilon) return null;
  const x = a.x + t * rx, y = a.y + t * ry;
  return finite(x) && finite(y) ? Object.freeze({ x, y, t, u }) : null;
}

export type Aabb2 = Readonly<{ min: Vec2; max: Vec2 }>;

/** Constructs a finite, ordered 2D axis-aligned bounding box. */
export function aabb2(min: Vec2 | null, max: Vec2 | null): Aabb2 | null {
  if (!finiteVec2(min) || !finiteVec2(max) || min.x > max.x || min.y > max.y) return null;
  const frozenMin = vec2(min.x, min.y), frozenMax = vec2(max.x, max.y);
  return frozenMin && frozenMax ? Object.freeze({ min: frozenMin, max: frozenMax }) : null;
}

/** Inclusive by default so touching edges and corners count as contained. */
export function containsPointAabb2(bounds: Aabb2 | null, point: Vec2 | null, inclusive = true): boolean {
  if (bounds == null || !finiteVec2(bounds.min) || !finiteVec2(bounds.max) ||
      !finiteVec2(point) || bounds.min.x > bounds.max.x || bounds.min.y > bounds.max.y ||
      typeof inclusive !== 'boolean') return false;
  return inclusive
    ? point.x >= bounds.min.x && point.x <= bounds.max.x && point.y >= bounds.min.y && point.y <= bounds.max.y
    : point.x > bounds.min.x && point.x < bounds.max.x && point.y > bounds.min.y && point.y < bounds.max.y;
}

/** Returns the closed overlap; edge/corner contact is a valid zero-area box. */
export function intersectAabb2(a: Aabb2 | null, b: Aabb2 | null): Aabb2 | null {
  if (a == null || b == null || !finiteVec2(a.min) || !finiteVec2(a.max) ||
      !finiteVec2(b.min) || !finiteVec2(b.max) ||
      a.min.x > a.max.x || a.min.y > a.max.y || b.min.x > b.max.x || b.min.y > b.max.y) return null;
  const minX = Math.max(a.min.x, b.min.x), minY = Math.max(a.min.y, b.min.y);
  const maxX = Math.min(a.max.x, b.max.x), maxY = Math.min(a.max.y, b.max.y);
  return minX <= maxX && minY <= maxY ? aabb2(vec2(minX, minY), vec2(maxX, maxY)) : null;
}

/** Closest point on a closed segment; a degenerate segment resolves to its endpoint. */
export function closestPointOnSegment2(point: Vec2 | null, start: Vec2 | null, end: Vec2 | null): Vec2 | null {
  if (!finiteVec2(point) || !finiteVec2(start) || !finiteVec2(end)) return null;
  const dx = end.x - start.x, dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (!finite(lengthSquared)) return null;
  if (lengthSquared === 0) return vec2(start.x, start.y);
  const projection = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
  if (!finite(projection)) return null;
  const t = Math.min(1, Math.max(0, projection));
  return vec2(start.x + t * dx, start.y + t * dy);
}

export function orient2DSign(a: Vec2 | null, b: Vec2 | null, c: Vec2 | null): -1 | 0 | 1 | null {
  if (!finiteVec2(a) || !finiteVec2(b) || !finiteVec2(c)) return null;

  const acx = a.x - c.x;
  const bcx = b.x - c.x;
  const acy = a.y - c.y;
  const bcy = b.y - c.y;
  const left = acx * bcy;
  const right = acy * bcx;
  const determinant = left - right;
  const determinantSum = Math.abs(left) + Math.abs(right);
  const errorBound = (3 + 16 * Number.EPSILON) * Number.EPSILON * determinantSum;

  if (Number.isFinite(acx) && Number.isFinite(bcx) &&
      Number.isFinite(acy) && Number.isFinite(bcy) &&
      Number.isFinite(left) && Number.isFinite(right) &&
      Number.isFinite(determinant) && Number.isFinite(errorBound) &&
      errorBound > 0 && Math.abs(determinant) > errorBound) {
    return determinant > 0 ? 1 : -1;
  }

  if (typeof BigInt !== 'function') return null;

  const zero = BigInt(0);
  const one = BigInt(1);
  const fractionMask = (one << BigInt(52)) - one;
  // Reuse one scratch buffer for all six coordinates; this path is rare, but
  // avoiding six short-lived ArrayBuffers/DataViews keeps fallback allocation bounded.
  const buffer = new ArrayBuffer(8);
  const view = new DataView(buffer);
  const parts = [a.x, a.y, b.x, b.y, c.x, c.y].map((value) => {
    view.setFloat64(0, value, false);
    const high = view.getUint32(0, false);
    const low = view.getUint32(4, false);
    const bits = (BigInt(high) << BigInt(32)) | BigInt(low);
    const negative = (bits >> BigInt(63)) !== zero;
    const exponentField = Number((bits >> BigInt(52)) & BigInt(0x7ff));
    const fraction = bits & fractionMask;
    const magnitude = exponentField === 0 ? fraction : (one << BigInt(52)) | fraction;
    const mantissa = magnitude === zero ? zero : (negative ? -magnitude : magnitude);
    return {
      mantissa,
      exponent: exponentField === 0 ? -1074 : exponentField - 1023 - 52,
    };
  });

  let minimumExponent = Infinity;
  for (const part of parts) {
    if (part.mantissa !== zero && part.exponent < minimumExponent) {
      minimumExponent = part.exponent;
    }
  }
  if (minimumExponent === Infinity) return 0;

  const integerCoordinates = parts.map((part) =>
    part.mantissa === zero
      ? zero
      : part.mantissa << BigInt(part.exponent - minimumExponent)
  );
  const ax = integerCoordinates[0]!;
  const ay = integerCoordinates[1]!;
  const bx = integerCoordinates[2]!;
  const by = integerCoordinates[3]!;
  const cx = integerCoordinates[4]!;
  const cy = integerCoordinates[5]!;
  const exactDeterminant = (ax - cx) * (by - cy) - (ay - cy) * (bx - cx);
  return exactDeterminant > zero ? 1 : exactDeterminant < zero ? -1 : 0;
}

/** Signed triangle area; positive means counter-clockwise vertex order. */
export function signedTriangleArea2(a: Vec2 | null, b: Vec2 | null, c: Vec2 | null): number | null {
  if (!finiteVec2(a) || !finiteVec2(b) || !finiteVec2(c)) return null;
  const abx = b.x - a.x, aby = b.y - a.y;
  const acx = c.x - a.x, acy = c.y - a.y;
  const twiceArea = abx * acy - aby * acx;
  const area = twiceArea * 0.5;
  return finite(area) ? area : null;
}

export const MAX_POLYGON_VERTICES = 256;

const validatePolygonVertices = (
  vertices: ReadonlyArray<Vec2 | null> | null | undefined,
): vertices is ReadonlyArray<Vec2> => {
  if (!Array.isArray(vertices) || vertices.length < 3 || vertices.length > MAX_POLYGON_VERTICES) {
    return false;
  }
  for (let i = 0; i < vertices.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(vertices, i) || !finiteVec2(vertices[i])) {
      return false;
    }
  }
  return true;
};

const pointOnSegment2 = (point: Vec2, start: Vec2, end: Vec2): boolean => {
  const scale = Math.max(
    1,
    Math.abs(point.x),
    Math.abs(point.y),
    Math.abs(start.x),
    Math.abs(start.y),
    Math.abs(end.x),
    Math.abs(end.y),
  );
  const eps = MUNGIL_EPSILON * scale * scale;
  if (!finite(eps)) return false;
  const orient = (end.x - start.x) * (point.y - start.y) - (end.y - start.y) * (point.x - start.x);
  if (!finite(orient) || Math.abs(orient) > eps) return false;
  const sqrtEps = Math.sqrt(eps);
  return (
    point.x >= Math.min(start.x, end.x) - sqrtEps &&
    point.x <= Math.max(start.x, end.x) + sqrtEps &&
    point.y >= Math.min(start.y, end.y) - sqrtEps &&
    point.y <= Math.max(start.y, end.y) + sqrtEps
  );
};

/** Signed simple polygon area using shoelace summation; positive means CCW winding. */
export function signedPolygonArea2(
  vertices: ReadonlyArray<Vec2 | null> | null | undefined,
): number | null {
  if (!validatePolygonVertices(vertices)) return null;
  let sum = 0;
  const n = vertices.length;
  for (let i = 0; i < n; i += 1) {
    const a = vertices[i]!;
    const b = vertices[(i + 1) % n]!;
    sum += a.x * b.y - b.x * a.y;
  }
  if (!finite(sum)) return null;
  const area = sum * 0.5;
  return finite(area) ? area : null;
}

/** Boundary-inclusive polygon point containment matching portable-core geometry2d. */
export function containsPointPolygon2(
  vertices: ReadonlyArray<Vec2 | null> | null | undefined,
  point: Vec2 | null,
): boolean {
  if (!finiteVec2(point) || !validatePolygonVertices(vertices)) return false;
  const n = vertices.length;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = vertices[j]!;
    const b = vertices[i]!;
    if (pointOnSegment2(point, a, b)) return true;
    if ((b.y > point.y) !== (a.y > point.y)) {
      const xCross = ((a.x - b.x) * (point.y - b.y)) / (a.y - b.y) + b.x;
      if (!finite(xCross)) return false;
      if (point.x < xCross) inside = !inside;
    }
  }
  return inside;
}

export type RootResult = Readonly<{ value: number; iterations: number }>;

/** Bounded bisection root finder. The bracket must contain a sign change. */
export function bisectRoot(
  fn: (x: number) => number, start: number, end: number,
  tolerance = 1e-10, maxIterations = 64
): RootResult | null {
  if (typeof fn !== 'function' || !finite(start) || !finite(end) || !finite(tolerance) ||
      start >= end || tolerance <= 0 ||
      !Number.isSafeInteger(maxIterations) || maxIterations < 1 || maxIterations > 128) return null;
  try {
    let lo = start, hi = end, flo = fn(lo);
    const fhiInitial = fn(hi);
    if (!finite(flo) || !finite(fhiInitial)) return null;
    if (flo === 0) return Object.freeze({ value: lo, iterations: 0 });
    if (fhiInitial === 0) return Object.freeze({ value: hi, iterations: 0 });
    if ((flo < 0) === (fhiInitial < 0)) return null;
    let fhi = fhiInitial;
    for (let i = 1; i <= maxIterations; i += 1) {
      // Avoid overflow for brackets spanning zero, and avoid subnormal underflow
      // when both endpoints have the same sign.
      const mid = lo < 0 && hi > 0 ? lo * 0.5 + hi * 0.5 : lo + (hi - lo) * 0.5;
      if (!finite(mid) || mid < lo || mid > hi) return null;
      if (mid === lo || mid === hi) {
        // No representable interior float remains. Report success only if the
        // requested interval tolerance is already satisfied.
        if (Math.abs(hi - lo) > tolerance) return null;
        const value = Math.abs(flo) <= Math.abs(fhi) ? lo : hi;
        return Object.freeze({ value, iterations: i - 1 });
      }
      const fmid = fn(mid);
      if (!finite(fmid)) return null;
      if (fmid === 0 || Math.abs(hi - lo) <= tolerance) return Object.freeze({ value: mid, iterations: i });
      if ((flo < 0) === (fmid < 0)) { lo = mid; flo = fmid; }
      else { hi = mid; fhi = fmid; }
    }
    // Exhausting the iteration budget is not convergence. Returning the
    // last midpoint here used to turn an incomplete numerical result into a
    // success-shaped value, which is unsafe for callers making decisions.
    return null;
  } catch {
    return null;
  }
}


export const MAX_ADAPTIVE_INTEGRATION_EVALUATIONS = 16_384;

export interface AdaptiveNumericResult {
  readonly value: number;
  readonly evaluations: number;
  readonly estimatedError: number;
  readonly acceptedIntervals: number;
}

interface AdaptiveSimpsonInterval {
  readonly start: number;
  readonly end: number;
  readonly fStart: number;
  readonly fMiddle: number;
  readonly fEnd: number;
  readonly whole: number;
  readonly tolerance: number;
  readonly depth: number;
}

function stableMidpoint(start: number, end: number): number {
  return start < 0 && end > 0
    ? start * 0.5 + end * 0.5
    : start + (end - start) * 0.5;
}

function simpsonEstimate(
  start: number,
  end: number,
  fStart: number,
  fMiddle: number,
  fEnd: number
): number | null {
  const width = end - start;
  const weighted = fStart + 4 * fMiddle + fEnd;
  if (!finite(width) || !finite(weighted)) return null;
  const value = (width / 6) * weighted;
  return finite(value) ? value : null;
}

/**
 * Bounded adaptive Simpson 1/3 integration.
 *
 * The routine uses an explicit interval stack (no recursion), reuses sampled
 * endpoints, and fails closed when the error tolerance cannot be met within
 * the caller's evaluation/depth budget. The reported error is the sum of the
 * accepted local Simpson error estimates; it is an estimate, not a proof.
 */
export function integrateAdaptiveSimpson(
  fn: (x: number) => number,
  start: number,
  end: number,
  tolerance = 1e-9,
  maxEvaluations = 4096,
  maxDepth = 20
): AdaptiveNumericResult | null {
  if (typeof fn !== 'function' || !finite(start) || !finite(end) || !finite(tolerance) ||
      tolerance <= 0 ||
      !Number.isSafeInteger(maxEvaluations) ||
      maxEvaluations < 5 ||
      maxEvaluations > MAX_ADAPTIVE_INTEGRATION_EVALUATIONS ||
      !Number.isSafeInteger(maxDepth) || maxDepth < 1 || maxDepth > 20) return null;

  if (start === end) {
    return Object.freeze({ value: 0, evaluations: 0, estimatedError: 0, acceptedIntervals: 0 });
  }

  const middle = stableMidpoint(start, end);
  if (!finite(middle) || middle === start || middle === end) return null;

  let evaluations = 0;
  const evaluate = (x: number): number | null => {
    if (evaluations >= maxEvaluations) return null;
    evaluations += 1;
    try {
      const value = fn(x);
      return finite(value) ? value : null;
    } catch {
      return null;
    }
  };

  const fStart = evaluate(start);
  const fMiddle = evaluate(middle);
  const fEnd = evaluate(end);
  if (fStart === null || fMiddle === null || fEnd === null) return null;

  const whole = simpsonEstimate(start, end, fStart, fMiddle, fEnd);
  if (whole === null) return null;

  const stack: AdaptiveSimpsonInterval[] = [{
    start, end, fStart, fMiddle, fEnd, whole, tolerance, depth: 0
  }];
  let sum = 0;
  let compensation = 0;
  let estimatedError = 0;
  let acceptedIntervals = 0;

  while (stack.length > 0) {
    const interval = stack.pop()!;
    const center = stableMidpoint(interval.start, interval.end);
    const leftMiddle = stableMidpoint(interval.start, center);
    const rightMiddle = stableMidpoint(center, interval.end);
    if (!finite(leftMiddle) || !finite(rightMiddle) ||
        leftMiddle === interval.start || leftMiddle === center ||
        rightMiddle === center || rightMiddle === interval.end) return null;

    if (evaluations + 2 > maxEvaluations) return null;
    const fLeftMiddle = evaluate(leftMiddle);
    const fRightMiddle = evaluate(rightMiddle);
    if (fLeftMiddle === null || fRightMiddle === null) return null;

    const left = simpsonEstimate(
      interval.start, center, interval.fStart, fLeftMiddle, interval.fMiddle
    );
    const right = simpsonEstimate(
      center, interval.end, interval.fMiddle, fRightMiddle, interval.fEnd
    );
    if (left === null || right === null) return null;

    const refined = left + right;
    const delta = refined - interval.whole;
    if (!finite(refined) || !finite(delta)) return null;
    const localError = Math.abs(delta) / 15;
    if (!finite(localError)) return null;

    if (localError <= interval.tolerance) {
      const corrected = refined + delta / 15;
      if (!finite(corrected)) return null;
      const adjusted = corrected - compensation;
      const next = sum + adjusted;
      if (!finite(adjusted) || !finite(next)) return null;
      compensation = (next - sum) - adjusted;
      sum = next;
      estimatedError += localError;
      if (!finite(estimatedError)) return null;
      acceptedIntervals += 1;
      continue;
    }

    if (interval.depth >= maxDepth) return null;
    const childTolerance = interval.tolerance * 0.5;
    if (!finite(childTolerance) || childTolerance <= 0) return null;

    // Push right first so the bounded iterative traversal processes left-to-right.
    stack.push({
      start: center,
      end: interval.end,
      fStart: interval.fMiddle,
      fMiddle: fRightMiddle,
      fEnd: interval.fEnd,
      whole: right,
      tolerance: childTolerance,
      depth: interval.depth + 1
    });
    stack.push({
      start: interval.start,
      end: center,
      fStart: interval.fStart,
      fMiddle: fLeftMiddle,
      fEnd: interval.fMiddle,
      whole: left,
      tolerance: childTolerance,
      depth: interval.depth + 1
    });
  }

  return finite(sum) && finite(estimatedError)
    ? Object.freeze({ value: sum, evaluations, estimatedError, acceptedIntervals })
    : null;
}


/** Trigonometric helpers use radians for inputs and inverse-function outputs. */
export function sinRadians(angle: number): number | null {
  if (!finite(angle)) return null;
  const result = Math.sin(angle);
  return finite(result) ? result : null;
}

export function cosRadians(angle: number): number | null {
  if (!finite(angle)) return null;
  const result = Math.cos(angle);
  return finite(result) ? result : null;
}

/** Rejects numerically unstable evaluations close to tangent's poles. */
export function tanRadians(angle: number, poleEpsilon = MUNGIL_EPSILON): number | null {
  if (!finite(angle) || !finite(poleEpsilon) || poleEpsilon <= 0) return null;
  const sine = Math.sin(angle);
  const cosine = Math.cos(angle);
  if (!finite(sine) || !finite(cosine) || Math.abs(cosine) <= poleEpsilon) return null;
  const result = sine / cosine;
  return finite(result) ? result : null;
}

export function asinRadians(value: number): number | null {
  if (!finite(value) || value < -1 || value > 1) return null;
  const result = Math.asin(value);
  return finite(result) ? result : null;
}

export function acosRadians(value: number): number | null {
  if (!finite(value) || value < -1 || value > 1) return null;
  const result = Math.acos(value);
  return finite(result) ? result : null;
}

export function atanRadians(value: number): number | null {
  if (!finite(value)) return null;
  const result = Math.atan(value);
  return finite(result) ? result : null;
}

/** atan2 is undefined for the zero vector in this API and therefore returns null. */
export function atan2Radians(y: number, x: number): number | null {
  if (!finite(x) || !finite(y) || (x === 0 && y === 0)) return null;
  const result = Math.atan2(y, x);
  return finite(result) ? result : null;
}

export function sinh(value: number): number | null {
  if (!finite(value)) return null;
  const result = Math.sinh(value);
  return finite(result) ? result : null;
}

export function cosh(value: number): number | null {
  if (!finite(value)) return null;
  const result = Math.cosh(value);
  return finite(result) ? result : null;
}

export function tanh(value: number): number | null {
  if (!finite(value)) return null;
  const result = Math.tanh(value);
  return finite(result) ? result : null;
}

export function asinh(value: number): number | null {
  if (!finite(value)) return null;
  const result = Math.asinh(value);
  return finite(result) ? result : null;
}

export function acosh(value: number): number | null {
  if (!finite(value) || value < 1) return null;
  const result = Math.acosh(value);
  return finite(result) ? result : null;
}

export function atanh(value: number): number | null {
  if (!finite(value) || value <= -1 || value >= 1) return null;
  const result = Math.atanh(value);
  return finite(result) ? result : null;
}

/** Hard limits keep ODE work and scratch storage predictable on small devices. */
export const MAX_ODE_DIMENSION = 32;
export const MAX_ODE_STEPS = 4096;

export interface OdeResult {
  readonly finalTime: number;
  readonly state: readonly number[];
  readonly steps: number;
  readonly evaluations: number;
}

export interface NumericStateView {
  readonly length: number;
  readonly [index: number]: number;
}

/**
 * Fixed-step classical fourth-order Runge-Kutta integration for y'=f(t,y).
 *
 * The callback must be deterministic and must not mutate its state view.
 * Work is exactly four callback evaluations per step. This method is for
 * non-stiff systems; stiff systems need an implicit solver.
 */
export function integrateRk4(
  derivative: (time: number, state: NumericStateView) => ArrayLike<number> | null,
  startTime: number,
  endTime: number,
  initialState: ArrayLike<number>,
  steps = 128
): OdeResult | null {
  if (typeof derivative !== 'function' || !finite(startTime) || !finite(endTime) ||
      initialState == null || !Number.isSafeInteger(initialState.length) ||
      initialState.length < 1 || initialState.length > MAX_ODE_DIMENSION ||
      !Number.isSafeInteger(steps) || steps < 1 || steps > MAX_ODE_STEPS) return null;

  try {
    const dimension = initialState.length;
    const state = new Float64Array(dimension);
    const k1 = new Float64Array(dimension);
    const k2 = new Float64Array(dimension);
    const k3 = new Float64Array(dimension);
    const k4 = new Float64Array(dimension);
    const stage = new Float64Array(dimension);

    for (let i = 0; i < dimension; i += 1) {
      const value = initialState[i]!;
      if (!finite(value)) return null;
      state[i] = value;
    }

    if (startTime === endTime) {
      return Object.freeze({
        finalTime: endTime,
        state: Object.freeze(Array.from(state)),
        steps: 0,
        evaluations: 0
      });
    }

    const interval = endTime - startTime;
    const stepSize = interval / steps;
    const halfStep = stepSize * 0.5;
    if (!finite(interval) || !finite(stepSize) || stepSize === 0 ||
        !finite(halfStep) || halfStep === 0) return null;

    let evaluations = 0;
    const evaluate = (
      time: number,
      input: Float64Array,
      output: Float64Array
    ): boolean => {
      let values: ArrayLike<number> | null;
      try {
        values = derivative(time, input);
      } catch {
        return false;
      }
      evaluations += 1;
      if (values == null || values.length !== dimension) return false;
      for (let i = 0; i < dimension; i += 1) {
        const value = values[i]!;
        if (!finite(value)) return false;
        output[i] = value;
      }
      return true;
    };

    const prepareStage = (slope: Float64Array, factor: number): boolean => {
      if (!finite(factor)) return false;
      for (let i = 0; i < dimension; i += 1) {
        const value = state[i]! + factor * slope[i]!;
        if (!finite(value)) return false;
        stage[i] = value;
      }
      return true;
    };

    let currentTime = startTime;
    for (let step = 0; step < steps; step += 1) {
      const nextTime = step + 1 === steps
        ? endTime
        : startTime + stepSize * (step + 1);
      const midpoint = currentTime + halfStep;
      if (!finite(nextTime) || !finite(midpoint) ||
          nextTime === currentTime || midpoint === currentTime || midpoint === nextTime) return null;

      if (!evaluate(currentTime, state, k1) ||
          !prepareStage(k1, halfStep) ||
          !evaluate(midpoint, stage, k2) ||
          !prepareStage(k2, halfStep) ||
          !evaluate(midpoint, stage, k3) ||
          !prepareStage(k3, stepSize) ||
          !evaluate(nextTime, stage, k4)) return null;

      for (let i = 0; i < dimension; i += 1) {
        const weightedSlope =
          k1[i]! / 6 + k2[i]! / 3 + k3[i]! / 3 + k4[i]! / 6;
        const value = state[i]! + stepSize * weightedSlope;
        if (!finite(weightedSlope) || !finite(value)) return null;
        state[i] = value;
      }
      currentTime = nextTime;
    }

    return Object.freeze({
      finalTime: endTime,
      state: Object.freeze(Array.from(state)),
      steps,
      evaluations
    });
  } catch {
    return null;
  }
}

export interface SpringDamperStepResult {
  readonly position: number;
  readonly velocity: number;
}

/**
 * Unconditionally stable analytical 2nd-order damped spring-damper integrator.
 * Supports underdamped (zeta < 1), critically damped (zeta == 1), and overdamped (zeta > 1) motion.
 */
export function stepSpringDamper1D(
  position: number,
  velocity: number,
  target: number,
  frequencyHz: number,
  dampingRatio: number,
  dtSec: number
): SpringDamperStepResult {
  if (!finite(position) || !finite(velocity) || !finite(target)) {
    return { position: 0, velocity: 0 };
  }
  const dt = Math.min(0.25, Math.max(0, finite(dtSec) ? dtSec : 0));
  if (dt === 0) return { position, velocity };

  const omega = 2 * Math.PI * Math.min(40, Math.max(0.01, finite(frequencyHz) ? frequencyHz : 2));
  const zeta = Math.min(4, Math.max(0, finite(dampingRatio) ? dampingRatio : 1));
  const x0 = position - target;
  const v0 = velocity;

  let nextOffset: number;
  let nextVel: number;

  if (zeta < 1 - 1e-4) {
    // Underdamped
    const omegaD = omega * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega * dt);
    const c2 = (v0 + zeta * omega * x0) / omegaD;
    const cosTerm = Math.cos(omegaD * dt);
    const sinTerm = Math.sin(omegaD * dt);
    nextOffset = decay * (x0 * cosTerm + c2 * sinTerm);
    nextVel = decay * (
      -zeta * omega * (x0 * cosTerm + c2 * sinTerm) +
      omegaD * (-x0 * sinTerm + c2 * cosTerm)
    );
  } else if (zeta <= 1 + 1e-4) {
    // Critically damped
    const decay = Math.exp(-omega * dt);
    const c2 = v0 + omega * x0;
    nextOffset = decay * (x0 + c2 * dt);
    nextVel = decay * (c2 - omega * (x0 + c2 * dt));
  } else {
    // Overdamped
    const root = Math.sqrt(zeta * zeta - 1);
    const r1 = -omega * (zeta - root);
    const r2 = -omega * (zeta + root);
    const denom = r1 - r2;
    const c1 = (v0 - r2 * x0) / denom;
    const c2 = (r1 * x0 - v0) / denom;
    const e1 = Math.exp(r1 * dt);
    const e2 = Math.exp(r2 * dt);
    nextOffset = c1 * e1 + c2 * e2;
    nextVel = c1 * r1 * e1 + c2 * r2 * e2;
  }

  return {
    position: target + nextOffset,
    velocity: nextVel,
  };
}

export interface SpringDamperVec2Result {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
}

export function stepSpringDamperVec2(
  x: number,
  y: number,
  vx: number,
  vy: number,
  targetX: number,
  targetY: number,
  frequencyHz: number,
  dampingRatio: number,
  dtSec: number
): SpringDamperVec2Result {
  const sx = stepSpringDamper1D(x, vx, targetX, frequencyHz, dampingRatio, dtSec);
  const sy = stepSpringDamper1D(y, vy, targetY, frequencyHz, dampingRatio, dtSec);
  return { x: sx.position, y: sy.position, vx: sx.velocity, vy: sy.velocity };
}

export interface SweptCircleToiResult {
  readonly hit: boolean;
  readonly toi: number;
  readonly nx: number;
  readonly ny: number;
}

/**
 * Analytic continuous-time Time-Of-Impact (TOI in [0, 1]) between two moving circles.
 */
export function sweptCircleToi(
  ax: number,
  ay: number,
  avx: number,
  avy: number,
  ar: number,
  bx: number,
  by: number,
  bvx: number,
  bvy: number,
  br: number
): SweptCircleToiResult {
  if (
    !finite(ax) || !finite(ay) || !finite(avx) || !finite(avy) || !finite(ar) ||
    !finite(bx) || !finite(by) || !finite(bvx) || !finite(bvy) || !finite(br)
  ) {
    return { hit: false, toi: 1, nx: 1, ny: 0 };
  }
  const rSum = Math.max(0, ar) + Math.max(0, br);
  const sx = bx - ax;
  const sy = by - ay;
  const c = sx * sx + sy * sy - rSum * rSum;

  const sDist = Math.hypot(sx, sy);
  const baseNx = sDist > MUNGIL_EPSILON ? sx / sDist : 1;
  const baseNy = sDist > MUNGIL_EPSILON ? sy / sDist : 0;

  if (c <= 0) {
    return { hit: true, toi: 0, nx: baseNx, ny: baseNy };
  }

  const rvx = bvx - avx;
  const rvy = bvy - avy;
  const a = rvx * rvx + rvy * rvy;
  if (a <= MUNGIL_EPSILON * MUNGIL_EPSILON) {
    return { hit: false, toi: 1, nx: baseNx, ny: baseNy };
  }

  const b = sx * rvx + sy * rvy;
  if (b >= 0) {
    // Separating
    return { hit: false, toi: 1, nx: baseNx, ny: baseNy };
  }

  const disc = b * b - a * c;
  if (disc < 0) {
    return { hit: false, toi: 1, nx: baseNx, ny: baseNy };
  }

  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0 || t > 1) {
    return { hit: false, toi: 1, nx: baseNx, ny: baseNy };
  }

  const hitDx = sx + rvx * t;
  const hitDy = sy + rvy * t;
  const hitDist = Math.hypot(hitDx, hitDy);
  return {
    hit: true,
    toi: t,
    nx: hitDist > MUNGIL_EPSILON ? hitDx / hitDist : baseNx,
    ny: hitDist > MUNGIL_EPSILON ? hitDy / hitDist : baseNy,
  };
}

export interface ElasticCollisionBody2D {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** Mass in kg; 0 indicates immovable static obstacle. */
  mass: number;
}

export interface ElasticCollisionResolution {
  readonly collided: boolean;
  readonly impulse: number;
  readonly penetration: number;
  readonly a: ElasticCollisionBody2D;
  readonly b: ElasticCollisionBody2D;
}

/**
 * Pure impulse + positional-correction 2D circle elastic collision resolver.
 * Preserves linear momentum when both bodies have finite positive mass.
 */
export function resolveElasticCollision2D(
  bodyA: ElasticCollisionBody2D,
  bodyB: ElasticCollisionBody2D,
  restitution = 0.85
): ElasticCollisionResolution {
  const a: ElasticCollisionBody2D = { ...bodyA };
  const b: ElasticCollisionBody2D = { ...bodyB };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rA = Math.max(0, finite(a.radius) ? a.radius : 0);
  const rB = Math.max(0, finite(b.radius) ? b.radius : 0);
  const rSum = rA + rB;
  const distSq = dx * dx + dy * dy;

  if (distSq >= rSum * rSum) {
    return { collided: false, impulse: 0, penetration: 0, a, b };
  }

  const invMassA = finite(a.mass) && a.mass > 0 ? 1 / a.mass : 0;
  const invMassB = finite(b.mass) && b.mass > 0 ? 1 / b.mass : 0;
  const totalInvMass = invMassA + invMassB;
  if (totalInvMass <= 0) {
    return { collided: false, impulse: 0, penetration: 0, a, b };
  }

  const dist = Math.sqrt(distSq);
  const nx = dist > MUNGIL_EPSILON ? dx / dist : 1;
  const ny = dist > MUNGIL_EPSILON ? dy / dist : 0;
  const penetration = Math.max(0, rSum - dist);

  // Separate overlapping bodies proportionally to inverse mass
  const corrMag = penetration / totalInvMass;
  a.x -= nx * corrMag * invMassA;
  a.y -= ny * corrMag * invMassA;
  b.x += nx * corrMag * invMassB;
  b.y += ny * corrMag * invMassB;

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const velAlongNormal = rvx * nx + rvy * ny;
  if (velAlongNormal > 0) {
    return { collided: true, impulse: 0, penetration, a, b };
  }

  const e = Math.min(1, Math.max(0, finite(restitution) ? restitution : 0.85));
  const impulse = (-(1 + e) * velAlongNormal) / totalInvMass;
  a.vx -= impulse * invMassA * nx;
  a.vy -= impulse * invMassA * ny;
  b.vx += impulse * invMassB * nx;
  b.vy += impulse * invMassB * ny;

  return { collided: true, impulse, penetration, a, b };
}

// ── Fixed-Point Q16.16, Packing, LFSR, Easing, Isometric & Layer Blend Math ──

const Q16_SCALE = 65536;

export function floatToQ16(value: number): number | null {
  if (!finite(value) || value < -32768 || value >= 32768) return null;
  return Math.round(value * Q16_SCALE) | 0;
}

export function q16ToFloat(q16: number): number | null {
  if (!Number.isSafeInteger(q16) || q16 < -0x80000000 || q16 > 0x7fffffff) return null;
  return q16 / Q16_SCALE;
}

export function q16Mul(a: number, b: number): number | null {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) return null;
  const prod = Number((BigInt(a | 0) * BigInt(b | 0)) >> 16n);
  if (!Number.isSafeInteger(prod)) return null;
  return Math.max(-0x80000000, Math.min(0x7fffffff, prod)) | 0;
}

export function q16Div(a: number, b: number): number | null {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || (b | 0) === 0) return null;
  const num = BigInt(a | 0) << 16n;
  const den = BigInt(b | 0);
  const res = Number(num / den);
  if (!Number.isSafeInteger(res) || res < -0x80000000 || res > 0x7fffffff) return null;
  return res | 0;
}

export function packCoordsI16(x: number, y: number): number | null {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return null;
  if (x < -32768 || x > 32767 || y < -32768 || y > 32767) return null;
  return (((x & 0xffff) << 16) | (y & 0xffff)) | 0;
}

export function unpackCoordX(packed: number): number {
  return (packed >> 16) << 16 >> 16;
}

export function unpackCoordY(packed: number): number {
  return (packed << 16) >> 16;
}

export function stepLfsr16(state: number): number {
  const s = (state & 0xffff) || 0xace1;
  const lsb = s & 1;
  let next = s >>> 1;
  if (lsb !== 0) next ^= 0xb400;
  return next & 0xffff;
}

export type TweenEasingId =
  | 'linear'
  | 'easeInQuad'
  | 'easeOutQuad'
  | 'easeInOutCubic'
  | 'easeOutBack'
  | 'easeOutBounce';

export function evaluateEasing(t: number, mode: TweenEasingId): number {
  if (!finite(t)) return 0;
  const u = Math.max(0, Math.min(1, t));
  switch (mode) {
    case 'linear':
      return u;
    case 'easeInQuad':
      return u * u;
    case 'easeOutQuad':
      return 1 - (1 - u) * (1 - u);
    case 'easeInOutCubic':
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case 'easeOutBack': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
    }
    case 'easeOutBounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (u < 1 / d1) return n1 * u * u;
      if (u < 2 / d1) {
        const k = u - 1.5 / d1;
        return n1 * k * k + 0.75;
      }
      if (u < 2.5 / d1) {
        const k = u - 2.25 / d1;
        return n1 * k * k + 0.9375;
      }
      const k = u - 2.625 / d1;
      return n1 * k * k + 0.984375;
    }
  }
}

export function gridToIsoScreen(
  gx: number,
  gy: number,
  tileWidth = 64,
  tileHeight = 32
): { sx: number; sy: number } | null {
  if (!finite(gx) || !finite(gy) || !finite(tileWidth) || !finite(tileHeight) || tileWidth <= 0 || tileHeight <= 0) {
    return null;
  }
  return {
    sx: (gx - gy) * (tileWidth * 0.5),
    sy: (gx + gy) * (tileHeight * 0.5),
  };
}

export function isoScreenToGrid(
  sx: number,
  sy: number,
  tileWidth = 64,
  tileHeight = 32
): { gx: number; gy: number } | null {
  if (!finite(sx) || !finite(sy) || !finite(tileWidth) || !finite(tileHeight) || tileWidth <= 0 || tileHeight <= 0) {
    return null;
  }
  const halfW = tileWidth * 0.5;
  const halfH = tileHeight * 0.5;
  return {
    gx: (sx / halfW + sy / halfH) * 0.5,
    gy: (sy / halfH - sx / halfW) * 0.5,
  };
}

export type LayerBlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'add';

export function blendRgbaPixel(
  dstR: number, dstG: number, dstB: number, dstA: number,
  srcR: number, srcG: number, srcB: number, srcA: number,
  mode: LayerBlendMode = 'normal'
): [number, number, number, number] {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(finite(v) ? v : 0)));
  const dr = clampByte(dstR) / 255;
  const dg = clampByte(dstG) / 255;
  const db = clampByte(dstB) / 255;
  const da = clampByte(dstA) / 255;
  const sr = clampByte(srcR) / 255;
  const sg = clampByte(srcG) / 255;
  const sb = clampByte(srcB) / 255;
  const sa = clampByte(srcA) / 255;

  const mixChannel = (d: number, s: number): number => {
    switch (mode) {
      case 'normal':
        return s;
      case 'multiply':
        return d * s;
      case 'screen':
        return 1 - (1 - d) * (1 - s);
      case 'overlay':
        return d < 0.5 ? 2 * d * s : 1 - 2 * (1 - d) * (1 - s);
      case 'add':
        return Math.min(1, d + s);
    }
  };

  const outA = sa + da * (1 - sa);
  if (outA <= 1e-6) return [0, 0, 0, 0];
  const br = mixChannel(dr, sr);
  const bg = mixChannel(dg, sg);
  const bb = mixChannel(db, sb);
  const cr = ((1 - sa) * da * dr + sa * (1 - da) * sr + sa * da * br) / outA;
  const cg = ((1 - sa) * da * dg + sa * (1 - da) * sg + sa * da * bg) / outA;
  const cb = ((1 - sa) * da * db + sa * (1 - da) * sb + sa * da * bb) / outA;
  return [
    clampByte(cr * 255),
    clampByte(cg * 255),
    clampByte(cb * 255),
    clampByte(outA * 255),
  ];
}

