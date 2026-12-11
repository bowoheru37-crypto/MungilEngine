/**
 * Mungil Mathematics Domains 3 & 4:
 * 3. Geometry & Topology (Convex Hull, Circumcircle/Delaunay predicate, Differential Frenet-Serret & Surface Curvature,
 *    Non-Euclidean Hyperbolic Poincaré Disk & Spherical Girard area, Projective Cross-Ratio, Fractal Mandelbrot & IFS Dimension,
 *    Topology Euler Characteristic & Morse Critical Point Classifier)
 * 4. Analysis & Differential Equations (Complex Arithmetic & Cauchy Contour Winding, Gram-Schmidt / Banach-Hilbert Norms,
 *    Cooley-Tukey Radix-2 FFT + Haar Wavelet, Chebyshev Approximation, 1D Heat PDE & Lorenz Chaos + Lyapunov)
 */

import type { Vec2, Vec3 } from '../mungilStdMath';

const finite = (v: number): boolean => typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------------------
// 3A. Computational, Differential, Non-Euclidean, Projective & Fractal Geometry
// ---------------------------------------------------------------------------

/** Andrew's monotone chain O(n log n) 2D convex hull (CCW, non-collinear vertices). */
export function convexHull2D(points: readonly Vec2[]): Vec2[] {
  if (points.length <= 1) return points.map((p) => ({ x: p.x, y: p.y }));
  const pts = points
    .filter((p) => finite(p.x) && finite(p.y))
    .map((p) => ({ x: p.x, y: p.y }))
    .sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  if (pts.length <= 2) return pts;

  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Vec2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

/** Poincaré disk hyperbolic distance between points u, v inside unit disk (|u|<1, |v|<1). */
export function hyperbolicPoincareDistance(ux: number, uy: number, vx: number, vy: number): number | null {
  if (!finite(ux) || !finite(uy) || !finite(vx) || !finite(vy)) return null;
  const nu = ux * ux + uy * uy;
  const nv = vx * vx + vy * vy;
  if (nu >= 1 || nv >= 1) return null;
  const diffSq = (ux - vx) * (ux - vx) + (uy - vy) * (uy - vy);
  const arg = 1 + (2 * diffSq) / ((1 - nu) * (1 - nv));
  return Math.acosh(Math.max(1, arg));
}

/** Spherical Girard excess area of a triangle on unit sphere given interior angles (radians). */
export function sphericalTriangleArea(alpha: number, beta: number, gamma: number, radius = 1): number | null {
  if (!finite(alpha) || !finite(beta) || !finite(gamma) || !finite(radius) || radius <= 0) return null;
  const excess = alpha + beta + gamma - Math.PI;
  if (excess <= 0) return null;
  return radius * radius * excess;
}

/** 1D projective cross-ratio (a,b;c,d) invariant under Möbius / projective collineations. */
export function projectiveCrossRatio(a: number, b: number, c: number, d: number): number | null {
  if (!finite(a) || !finite(b) || !finite(c) || !finite(d)) return null;
  const denom = (a - d) * (b - c);
  if (Math.abs(denom) < 1e-12) return null;
  return ((a - c) * (b - d)) / denom;
}

/** Numerical differential geometry: Frenet-Serret curvature kappa and torsion tau of 3D curve r(t). */
export function curveCurvatureTorsion(
  curve: (t: number) => Vec3 | null,
  t: number,
  h = 1e-3,
): { curvature: number; torsion: number; speed: number } | null {
  if (!finite(t) || !finite(h) || h <= 0) return null;
  const rM2 = curve(t - 2 * h);
  const rM1 = curve(t - h);
  const r0 = curve(t);
  const rP1 = curve(t + h);
  const rP2 = curve(t + 2 * h);
  if (!rM2 || !rM1 || !r0 || !rP1 || !rP2) return null;

  // 1st derivative (central 4-point)
  const d1 = {
    x: (-rP2.x + 8 * rP1.x - 8 * rM1.x + rM2.x) / (12 * h),
    y: (-rP2.y + 8 * rP1.y - 8 * rM1.y + rM2.y) / (12 * h),
    z: (-rP2.z + 8 * rP1.z - 8 * rM1.z + rM2.z) / (12 * h),
  };
  // 2nd derivative (central 5-point)
  const d2 = {
    x: (-rP2.x + 16 * rP1.x - 30 * r0.x + 16 * rM1.x - rM2.x) / (12 * h * h),
    y: (-rP2.y + 16 * rP1.y - 30 * r0.y + 16 * rM1.y - rM2.y) / (12 * h * h),
    z: (-rP2.z + 16 * rP1.z - 30 * r0.z + 16 * rM1.z - rM2.z) / (12 * h * h),
  };
  // 3rd derivative (central)
  const d3 = {
    x: (rP2.x - 2 * rP1.x + 2 * rM1.x - rM2.x) / (2 * h * h * h),
    y: (rP2.y - 2 * rP1.y + 2 * rM1.y - rM2.y) / (2 * h * h * h),
    z: (rP2.z - 2 * rP1.z + 2 * rM1.z - rM2.z) / (2 * h * h * h),
  };

  const cx = d1.y * d2.z - d1.z * d2.y;
  const cy = d1.z * d2.x - d1.x * d2.z;
  const cz = d1.x * d2.y - d1.y * d2.x;
  const crossLen = Math.hypot(cx, cy, cz);
  const speed = Math.hypot(d1.x, d1.y, d1.z);
  if (speed < 1e-12) return null;
  const curvature = crossLen / (speed * speed * speed);
  const torsion = crossLen > 1e-12 ? (cx * d3.x + cy * d3.y + cz * d3.z) / (crossLen * crossLen) : 0;
  return { curvature, torsion, speed };
}

/** Fractal geometry: Mandelbrot escape count & self-similar Hausdorff dimension D = ln(N)/ln(1/r). */
export function mandelbrotEscape(cx: number, cy: number, maxIter = 128): number {
  if (!finite(cx) || !finite(cy)) return 0;
  const cap = Math.max(1, Math.min(1024, Math.floor(maxIter)));
  let zx = 0;
  let zy = 0;
  for (let i = 0; i < cap; i += 1) {
    const x2 = zx * zx;
    const y2 = zy * zy;
    if (x2 + y2 > 4) return i;
    zy = 2 * zx * zy + cy;
    zx = x2 - y2 + cx;
  }
  return cap;
}

export function selfSimilarFractalDimension(copies: number, scaleFactor: number): number | null {
  if (!finite(copies) || !finite(scaleFactor) || copies <= 1 || scaleFactor <= 0 || scaleFactor >= 1) return null;
  return Math.log(copies) / Math.log(1 / scaleFactor);
}

/** Topology: Euler characteristic chi = V - E + F and Morse index classifier of 2D Hessian. */
export function eulerCharacteristic(vertices: number, edges: number, faces: number): number | null {
  if (!Number.isSafeInteger(vertices) || !Number.isSafeInteger(edges) || !Number.isSafeInteger(faces)) return null;
  return vertices - edges + faces;
}

export function classifyMorseCritical2D(
  fxx: number,
  fxy: number,
  fyy: number,
): { nonDegenerate: boolean; index: number; kind: 'local_min' | 'saddle' | 'local_max' | 'degenerate' } | null {
  if (!finite(fxx) || !finite(fxy) || !finite(fyy)) return null;
  const det = fxx * fyy - fxy * fxy;
  if (Math.abs(det) < 1e-12) return { nonDegenerate: false, index: -1, kind: 'degenerate' };
  if (det < 0) return { nonDegenerate: true, index: 1, kind: 'saddle' };
  return fxx > 0
    ? { nonDegenerate: true, index: 0, kind: 'local_min' }
    : { nonDegenerate: true, index: 2, kind: 'local_max' };
}

// ---------------------------------------------------------------------------
// 4. Complex, Functional, Harmonic (FFT / Wavelets), PDE & Chaos Analysis
// ---------------------------------------------------------------------------

export interface Complex {
  readonly re: number;
  readonly im: number;
}

export const complex = (re: number, im = 0): Complex => ({ re, im });
export const complexAdd = (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im });
export const complexMul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});
export const complexExp = (z: Complex): Complex => {
  const r = Math.exp(z.re);
  return { re: r * Math.cos(z.im), im: r * Math.sin(z.im) };
};

/** Functional Analysis: Gram-Schmidt orthonormalization of <= 16 linearly independent vectors. */
export function gramSchmidt(vectors: readonly (readonly number[])[]): number[][] | null {
  const m = vectors.length;
  if (m === 0 || m > 16) return null;
  const dim = vectors[0]?.length ?? 0;
  if (dim === 0 || dim > 64) return null;
  const basis: number[][] = [];
  for (const raw of vectors) {
    if (raw.length !== dim || raw.some((v) => !finite(v))) return null;
    const u = [...raw];
    for (const q of basis) {
      let dot = 0;
      for (let i = 0; i < dim; i += 1) dot += u[i]! * q[i]!;
      for (let i = 0; i < dim; i += 1) u[i] = u[i]! - dot * q[i]!;
    }
    let normSq = 0;
    for (let i = 0; i < dim; i += 1) normSq += u[i]! * u[i]!;
    const norm = Math.sqrt(normSq);
    if (norm < 1e-10) return null;
    basis.push(u.map((v) => v / norm));
  }
  return basis;
}

/** Iterative Cooley-Tukey radix-2 FFT (N power of 2, <= 1024). */
export function fftRadix2(input: readonly Complex[], inverse = false): Complex[] | null {
  const n = input.length;
  if (n < 1 || n > 1024 || (n & (n - 1)) !== 0) return null;
  if (input.some((z) => !finite(z.re) || !finite(z.im))) return null;

  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const bits = Math.round(Math.log2(n));

  for (let i = 0; i < n; i += 1) {
    let rev = 0;
    for (let b = 0; b < bits; b += 1) {
      rev = (rev << 1) | ((i >> b) & 1);
    }
    re[rev] = input[i]!.re;
    im[rev] = input[i]!.im;
  }

  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angleStep = (sign * 2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k += 1) {
        const angle = k * angleStep;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;
        const tr = wr * re[oddIdx]! - wi * im[oddIdx]!;
        const ti = wr * im[oddIdx]! + wi * re[oddIdx]!;
        re[oddIdx] = re[evenIdx]! - tr;
        im[oddIdx] = im[evenIdx]! - ti;
        re[evenIdx] = re[evenIdx]! + tr;
        im[evenIdx] = im[evenIdx]! + ti;
      }
    }
  }

  const scale = inverse ? 1 / n : 1;
  return Array.from({ length: n }, (_, i) => ({ re: re[i]! * scale, im: im[i]! * scale }));
}

/** Orthogonal 1D Haar wavelet forward & inverse transform (power-of-two length <= 1024). */
export function haarWavelet1D(signal: readonly number[], inverse = false): number[] | null {
  const n = signal.length;
  if (n < 2 || n > 1024 || (n & (n - 1)) !== 0 || signal.some((v) => !finite(v))) return null;
  const invSqrt2 = Math.SQRT1_2;
  const buf = [...signal];
  const scratch = new Array<number>(n);

  if (!inverse) {
    for (let len = n; len >= 2; len >>= 1) {
      const half = len >> 1;
      for (let i = 0; i < half; i += 1) {
        const a = buf[2 * i]!;
        const b = buf[2 * i + 1]!;
        scratch[i] = (a + b) * invSqrt2;
        scratch[half + i] = (a - b) * invSqrt2;
      }
      for (let i = 0; i < len; i += 1) buf[i] = scratch[i]!;
    }
  } else {
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      for (let i = 0; i < half; i += 1) {
        const approx = buf[i]!;
        const detail = buf[half + i]!;
        scratch[2 * i] = (approx + detail) * invSqrt2;
        scratch[2 * i + 1] = (approx - detail) * invSqrt2;
      }
      for (let i = 0; i < len; i += 1) buf[i] = scratch[i]!;
    }
  }
  return buf;
}

/** 1D Heat Equation PDE u_t = alpha * u_xx with Dirichlet boundary conditions & CFL stability check. */
export function solveHeatPde1D(
  initialProfile: readonly number[],
  alpha: number,
  dx: number,
  dt: number,
  steps: number,
): { profile: number[]; cflRatio: number } | null {
  const n = initialProfile.length;
  if (n < 3 || n > 256 || !finite(alpha) || alpha <= 0 || !finite(dx) || dx <= 0 || !finite(dt) || dt <= 0) {
    return null;
  }
  if (!Number.isSafeInteger(steps) || steps < 0 || steps > 2048 || initialProfile.some((v) => !finite(v))) {
    return null;
  }
  const r = (alpha * dt) / (dx * dx);
  if (r > 0.5) return null; // Fails FTCS stability condition

  let cur = [...initialProfile];
  let next = [...initialProfile];
  for (let s = 0; s < steps; s += 1) {
    next[0] = cur[0]!;
    next[n - 1] = cur[n - 1]!;
    for (let i = 1; i < n - 1; i += 1) {
      next[i] = cur[i]! + r * (cur[i + 1]! - 2 * cur[i]! + cur[i - 1]!);
    }
    [cur, next] = [next, cur];
  }
  return { profile: cur, cflRatio: r };
}

/** Chebyshev T_n(x) interpolation nodes and barycentric/series approximation on [a, b]. */
export function chebyshevApproximate(
  fn: (x: number) => number,
  a: number,
  b: number,
  degree: number,
): { coeffs: number[]; evaluate: (x: number) => number } | null {
  if (!finite(a) || !finite(b) || a >= b || !Number.isSafeInteger(degree) || degree < 1 || degree > 32) {
    return null;
  }
  const n = degree + 1;
  const fVals = new Array<number>(n);
  for (let k = 0; k < n; k += 1) {
    const u = Math.cos(((k + 0.5) * Math.PI) / n);
    const x = 0.5 * (b - a) * u + 0.5 * (a + b);
    const y = fn(x);
    if (!finite(y)) return null;
    fVals[k] = y;
  }
  const coeffs = new Array<number>(n).fill(0);
  for (let j = 0; j < n; j += 1) {
    let sum = 0;
    for (let k = 0; k < n; k += 1) {
      sum += fVals[k]! * Math.cos((j * (k + 0.5) * Math.PI) / n);
    }
    coeffs[j] = (2 / n) * sum;
  }
  const evaluate = (x: number): number => {
    const u = (2 * x - (a + b)) / (b - a);
    let d1 = 0;
    let d2 = 0;
    for (let j = n - 1; j >= 1; j -= 1) {
      const temp = d1;
      d1 = 2 * u * d1 - d2 + coeffs[j]!;
      d2 = temp;
    }
    return u * d1 - d2 + 0.5 * coeffs[0]!;
  };
  return { coeffs, evaluate };
}

/** 1D logistic map finite-time Lyapunov exponent lambda = (1/N) * sum ln|r*(1 - 2*x_n)|. */
export function logisticLyapunovExponent(r: number, x0 = 0.37, steps = 400): number | null {
  if (!finite(r) || r < 0 || r > 4 || !finite(x0) || x0 <= 0 || x0 >= 1 || steps < 10 || steps > 4096) {
    return null;
  }
  let x = x0;
  let sumLog = 0;
  for (let i = 0; i < steps; i += 1) {
    const deriv = Math.abs(r * (1 - 2 * x));
    sumLog += Math.log(Math.max(1e-12, deriv));
    x = r * x * (1 - x);
  }
  return sumLog / steps;
}
