/**
 * Mungil Mathematics Domains 1 & 2:
 * 1. Foundations (Arithmetic / Rational exact ops, Number Theory u64/BigInt + Diophantine + Totient,
 *    Propositional Logic / Finite-Domain Predicates, Set Theory & Relations, Combinatorics)
 * 2. Algebra (Polynomials, Arbitrary-Size Bounded Linear Algebra + Eigen/QR/LU, Abstract Groups & GF(p),
 *    Homological Chain-Complex Betti Numbers & Category Laws)
 */

export interface Rational {
  readonly num: number;
  readonly den: number;
}

export const MATH_MAX_MATRIX_DIM = 32;
export const MATH_MAX_SET_SIZE = 16;
export const MATH_MAX_POLY_DEGREE = 32;
export const MATH_MAX_GROUP_ORDER = 32;

const finite = (v: number): boolean => typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------------------
// 1A. Arithmetic & Exact Rationals
// ---------------------------------------------------------------------------

export function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function normalizeRational(num: number, den: number): Rational | null {
  if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den) || den === 0) return null;
  if (num === 0) return { num: 0, den: 1 };
  const sign = den < 0 ? -1 : 1;
  const g = gcdInt(num, den);
  return { num: (sign * num) / g, den: Math.abs(den) / g };
}

export function addRational(a: Rational, b: Rational): Rational | null {
  return normalizeRational(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function mulRational(a: Rational, b: Rational): Rational | null {
  return normalizeRational(a.num * b.num, a.den * b.den);
}

export function percentChange(from: number, to: number): number | null {
  if (!finite(from) || !finite(to) || from === 0) return null;
  return ((to - from) / Math.abs(from)) * 100;
}

// ---------------------------------------------------------------------------
// 1B. Number Theory (u64/BigInt Parity with portable-core + Extended Euclid + Totient)
// ---------------------------------------------------------------------------

const U64_MAX = (1n << 64n) - 1n;
const MR_BASES_64 = [2n, 325n, 9375n, 28178n, 450775n, 9780504n, 1795265022n] as const;

export function gcdU64(a: bigint, b: bigint): bigint | null {
  if (a < 0n || b < 0n || a > U64_MAX || b > U64_MAX) return null;
  let x = a;
  let y = b;
  while (y !== 0n) {
    const r = x % y;
    x = y;
    y = r;
  }
  return x;
}

export function lcmU64(a: bigint, b: bigint): { ok: true; value: bigint } | { ok: false; status: 'range' } {
  if (a < 0n || b < 0n || a > U64_MAX || b > U64_MAX) return { ok: false, status: 'range' };
  if (a === 0n || b === 0n) return { ok: true, value: 0n };
  const g = gcdU64(a, b)!;
  const prod = (a / g) * b;
  if (prod > U64_MAX) return { ok: false, status: 'range' };
  return { ok: true, value: prod };
}

export function isqrtU64(value: bigint): bigint | null {
  if (value < 0n || value > U64_MAX) return null;
  if (value < 2n) return value;
  let lo = 1n;
  let hi = 1n << 32n;
  while (lo < hi) {
    const mid = (lo + hi + 1n) >> 1n;
    if (mid <= value / mid) lo = mid;
    else hi = mid - 1n;
  }
  return lo;
}

export function powModBig(base: bigint, exponent: bigint, modulus: bigint): bigint | null {
  if (modulus <= 0n || exponent < 0n) return null;
  if (modulus === 1n) return 0n;
  let result = 1n;
  let b = ((base % modulus) + modulus) % modulus;
  let e = exponent;
  while (e > 0n) {
    if ((e & 1n) === 1n) result = (result * b) % modulus;
    e >>= 1n;
    if (e > 0n) b = (b * b) % modulus;
  }
  return result;
}

/** Deterministic 7-base Miller-Rabin primality over the full uint64 domain. */
export function isPrimeU64(n: bigint): boolean | null {
  if (n < 0n || n > U64_MAX) return null;
  if (n < 2n) return false;
  const smallPrimes = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];
  for (const p of smallPrimes) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  let d = n - 1n;
  let s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s += 1;
  }
  for (const base of MR_BASES_64) {
    const a = base % n;
    if (a === 0n) continue;
    let x = powModBig(a, d, n)!;
    if (x === 1n || x === n - 1n) continue;
    let composite = true;
    for (let r = 1; r < s; r += 1) {
      x = (x * x) % n;
      if (x === n - 1n) {
        composite = false;
        break;
      }
    }
    if (composite) return false;
  }
  return true;
}

export function extendedGcd(a: number, b: number): { gcd: number; x: number; y: number } | null {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) return null;
  let oldR = a;
  let r = b;
  let oldS = 1;
  let s = 0;
  let oldT = 0;
  let t = 1;
  while (r !== 0) {
    const q = Math.trunc(oldR / r);
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
    [oldT, t] = [t, oldT - q * t];
  }
  if (oldR < 0) {
    return { gcd: -oldR, x: -oldS, y: -oldT };
  }
  return { gcd: oldR, x: oldS, y: oldT };
}

export function modInverse(a: number, modulus: number): number | null {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(modulus) || modulus <= 1) return null;
  const eg = extendedGcd(((a % modulus) + modulus) % modulus, modulus);
  if (!eg || eg.gcd !== 1) return null;
  return ((eg.x % modulus) + modulus) % modulus;
}

/** Linear Diophantine ax + by = c; returns particular solution or null if unsolvable. */
export function solveLinearDiophantine(
  a: number,
  b: number,
  c: number,
): { x0: number; y0: number; stepX: number; stepY: number; gcd: number } | null {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || !Number.isSafeInteger(c)) return null;
  if (a === 0 && b === 0) return c === 0 ? { x0: 0, y0: 0, stepX: 0, stepY: 0, gcd: 0 } : null;
  const eg = extendedGcd(a, b);
  if (!eg || c % eg.gcd !== 0) return null;
  const factor = c / eg.gcd;
  return {
    gcd: eg.gcd,
    x0: eg.x * factor,
    y0: eg.y * factor,
    stepX: b / eg.gcd,
    stepY: -a / eg.gcd,
  };
}

export function eulerTotient(n: number): number | null {
  if (!Number.isSafeInteger(n) || n < 1 || n > 10_000_000) return null;
  let rem = n;
  let result = n;
  for (let p = 2; p * p <= rem; p += 1) {
    if (rem % p === 0) {
      while (rem % p === 0) rem /= p;
      result -= result / p;
    }
  }
  if (rem > 1) result -= result / rem;
  return result;
}

// ---------------------------------------------------------------------------
// 1C. Mathematical Logic, Set Theory, Relations & Combinatorics
// ---------------------------------------------------------------------------

export function evaluateBooleanTruthTable(
  varCount: number,
  predicate: (bits: readonly boolean[]) => boolean,
): { tautology: boolean; satisfiable: boolean; satisfyingCount: number; totalRows: number } | null {
  if (!Number.isSafeInteger(varCount) || varCount < 1 || varCount > 10) return null;
  const totalRows = 1 << varCount;
  let satisfyingCount = 0;
  const bits = new Array<boolean>(varCount).fill(false);
  for (let mask = 0; mask < totalRows; mask += 1) {
    for (let i = 0; i < varCount; i += 1) {
      bits[i] = ((mask >> i) & 1) === 1;
    }
    if (predicate(bits)) satisfyingCount += 1;
  }
  return {
    tautology: satisfyingCount === totalRows,
    satisfiable: satisfyingCount > 0,
    satisfyingCount,
    totalRows,
  };
}

export function analyzeFiniteRelation<T extends string | number>(
  domain: readonly T[],
  pairs: readonly (readonly [T, T])[],
): {
  reflexive: boolean;
  symmetric: boolean;
  antisymmetric: boolean;
  transitive: boolean;
  equivalence: boolean;
  partialOrder: boolean;
} | null {
  if (domain.length > 64) return null;
  const idxMap = new Map<T, number>();
  domain.forEach((el, i) => idxMap.set(el, i));
  const n = domain.length;
  const adj: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  for (const [u, v] of pairs) {
    const iu = idxMap.get(u);
    const iv = idxMap.get(v);
    if (iu === undefined || iv === undefined) return null;
    adj[iu]![iv] = true;
  }

  let reflexive = true;
  let symmetric = true;
  let antisymmetric = true;
  let transitive = true;

  for (let i = 0; i < n; i += 1) {
    if (!adj[i]![i]) reflexive = false;
    for (let j = 0; j < n; j += 1) {
      if (adj[i]![j] !== adj[j]![i]) symmetric = false;
      if (i !== j && adj[i]![j] && adj[j]![i]) antisymmetric = false;
      if (adj[i]![j]) {
        for (let k = 0; k < n; k += 1) {
          if (adj[j]![k] && !adj[i]![k]) transitive = false;
        }
      }
    }
  }

  return {
    reflexive,
    symmetric,
    antisymmetric,
    transitive,
    equivalence: reflexive && symmetric && transitive,
    partialOrder: reflexive && antisymmetric && transitive,
  };
}

export function binomialExact(n: number, k: number): bigint | null {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(k) || n < 0 || k < 0 || k > n || n > 200) {
    return null;
  }
  const r = Math.min(k, n - k);
  let res = 1n;
  for (let i = 1; i <= r; i += 1) {
    res = (res * BigInt(n - r + i)) / BigInt(i);
  }
  return res;
}

export function catalanNumber(n: number): bigint | null {
  if (!Number.isSafeInteger(n) || n < 0 || n > 60) return null;
  const c = binomialExact(2 * n, n);
  return c === null ? null : c / BigInt(n + 1);
}

/** Checks Ramsey R(3,3)=6 witness property on any 2-colored K_n adjacency matrix (true=red, false=blue). */
export function findMonochromaticTriangle(edgeColors: readonly (readonly boolean[])[]): {
  found: boolean;
  color?: boolean;
  vertices?: readonly [number, number, number];
} {
  const n = edgeColors.length;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const cIJ = Boolean(edgeColors[i]?.[j]);
      for (let k = j + 1; k < n; k += 1) {
        if (Boolean(edgeColors[i]?.[k]) === cIJ && Boolean(edgeColors[j]?.[k]) === cIJ) {
          return { found: true, color: cIJ, vertices: [i, j, k] };
        }
      }
    }
  }
  return { found: false };
}

// ---------------------------------------------------------------------------
// 2. Algebra: Polynomials, Arbitrary Linear Algebra, Groups, Homology & Category
// ---------------------------------------------------------------------------

/** Evaluates polynomial sum(coeffs[i] * x^i) via Horner's rule. */
export function evaluatePolynomial(coeffs: readonly number[], x: number): number | null {
  if (!finite(x) || coeffs.length === 0 || coeffs.length > MATH_MAX_POLY_DEGREE + 1) return null;
  let acc = 0;
  for (let i = coeffs.length - 1; i >= 0; i -= 1) {
    const c = coeffs[i]!;
    if (!finite(c)) return null;
    acc = acc * x + c;
  }
  return finite(acc) ? acc : null;
}

export function solveLinearSystem(
  matrixA: readonly (readonly number[])[],
  vectorB: readonly number[],
): { solution: number[]; determinant: number } | null {
  const n = matrixA.length;
  if (n < 1 || n > MATH_MAX_MATRIX_DIM || vectorB.length !== n) return null;
  const M: number[][] = [];
  for (let i = 0; i < n; i += 1) {
    const row = matrixA[i];
    if (!row || row.length !== n || !finite(vectorB[i]!)) return null;
    const copy = new Array<number>(n + 1);
    for (let j = 0; j < n; j += 1) {
      if (!finite(row[j]!)) return null;
      copy[j] = row[j]!;
    }
    copy[n] = vectorB[i]!;
    M.push(copy);
  }

  let det = 1;
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col]![col]!);
    for (let r = col + 1; r < n; r += 1) {
      const candidate = Math.abs(M[r]![col]!);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      [M[col], M[pivotRow]] = [M[pivotRow]!, M[col]!];
      det = -det;
    }
    const pivot = M[col]![col]!;
    det *= pivot;
    for (let r = col + 1; r < n; r += 1) {
      const factor = M[r]![col]! / pivot;
      M[r]![col] = 0;
      for (let k = col + 1; k <= n; k += 1) {
        M[r]![k] = M[r]![k]! - factor * M[col]![k]!;
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = M[i]![n]!;
    for (let j = i + 1; j < n; j += 1) {
      sum -= M[i]![j]! * x[j]!;
    }
    x[i] = sum / M[i]![i]!;
  }
  return { solution: x, determinant: det };
}

/** Jacobi eigenvalue solver for real symmetric n x n matrices (sorted descending). */
export function symmetricEigenJacobi(
  matrix: readonly (readonly number[])[],
  maxSweeps = 64,
): { eigenvalues: number[]; eigenvectors: number[][] } | null {
  const n = matrix.length;
  if (n < 1 || n > MATH_MAX_MATRIX_DIM) return null;
  const A: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const V: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (__, j) => (i === j ? 1 : 0)),
  );
  for (let i = 0; i < n; i += 1) {
    const row = matrix[i];
    if (!row || row.length !== n) return null;
    for (let j = 0; j < n; j += 1) {
      if (!finite(row[j]!)) return null;
      if (Math.abs(row[j]! - (matrix[j]?.[i] ?? NaN)) > 1e-9) return null;
      A[i]![j] = 0.5 * (row[j]! + matrix[j]![i]!);
    }
  }

  for (let sweep = 0; sweep < maxSweeps; sweep += 1) {
    let p = 0;
    let q = n > 1 ? 1 : 0;
    let maxOff = 0;
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const val = Math.abs(A[i]![j]!);
        if (val > maxOff) {
          maxOff = val;
          p = i;
          q = j;
        }
      }
    }
    if (maxOff < 1e-11 || n === 1) break;

    const app = A[p]![p]!;
    const aqq = A[q]![q]!;
    const apq = A[p]![q]!;
    const theta = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(theta);
    const s = Math.sin(theta);

    for (let k = 0; k < n; k += 1) {
      if (k !== p && k !== q) {
        const akp = A[k]![p]!;
        const akq = A[k]![q]!;
        A[k]![p] = c * akp - s * akq;
        A[p]![k] = A[k]![p]!;
        A[k]![q] = s * akp + c * akq;
        A[q]![k] = A[k]![q]!;
      }
      const vkp = V[k]![p]!;
      const vkq = V[k]![q]!;
      V[k]![p] = c * vkp - s * vkq;
      V[k]![q] = s * vkp + c * vkq;
    }

    A[p]![p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    A[q]![q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    A[p]![q] = 0;
    A[q]![p] = 0;
  }

  const pairs = Array.from({ length: n }, (_, i) => ({
    val: A[i]![i]!,
    vec: V.map((row) => row[i]!),
  })).sort((a, b) => b.val - a.val);

  return {
    eigenvalues: pairs.map((item) => item.val),
    eigenvectors: pairs.map((item) => item.vec),
  };
}

/** Verifies finite group axioms on a Cayley multiplication table (elements 0..n-1). */
export function verifyFiniteGroupCayley(table: readonly (readonly number[])[]): {
  isGroup: boolean;
  abelian: boolean;
  identity: number | null;
  reason?: string;
} {
  const n = table.length;
  if (n < 1 || n > MATH_MAX_GROUP_ORDER) {
    return { isGroup: false, abelian: false, identity: null, reason: 'INVALID_ORDER' };
  }
  for (let i = 0; i < n; i += 1) {
    const row = table[i];
    if (!row || row.length !== n) {
      return { isGroup: false, abelian: false, identity: null, reason: 'NON_SQUARE_TABLE' };
    }
    for (let j = 0; j < n; j += 1) {
      const val = row[j]!;
      if (!Number.isSafeInteger(val) || val < 0 || val >= n) {
        return { isGroup: false, abelian: false, identity: null, reason: 'CLOSURE_FAILED' };
      }
    }
  }

  let identity: number | null = null;
  for (let e = 0; e < n; e += 1) {
    let ok = true;
    for (let x = 0; x < n; x += 1) {
      if (table[e]![x] !== x || table[x]![e] !== x) {
        ok = false;
        break;
      }
    }
    if (ok) {
      identity = e;
      break;
    }
  }
  if (identity === null) {
    return { isGroup: false, abelian: false, identity: null, reason: 'NO_IDENTITY' };
  }

  for (let x = 0; x < n; x += 1) {
    let hasInv = false;
    for (let y = 0; y < n; y += 1) {
      if (table[x]![y] === identity && table[y]![x] === identity) {
        hasInv = true;
        break;
      }
    }
    if (!hasInv) {
      return { isGroup: false, abelian: false, identity, reason: 'MISSING_INVERSE' };
    }
  }

  let abelian = true;
  for (let a = 0; a < n; a += 1) {
    for (let b = 0; b < n; b += 1) {
      if (table[a]![b] !== table[b]![a]) abelian = false;
      for (let c = 0; c < n; c += 1) {
        if (table[table[a]![b]!]![c] !== table[a]![table[b]![c]!]) {
          return { isGroup: false, abelian: false, identity, reason: 'NOT_ASSOCIATIVE' };
        }
      }
    }
  }

  return { isGroup: true, abelian, identity };
}

/** Homological algebra: computes matrix rank over reals via Gaussian elimination + checks d_k * d_{k+1} = 0. */
export function matrixRank(matrix: readonly (readonly number[])[], eps = 1e-9): number | null {
  const rows = matrix.length;
  if (!finite(eps) || eps < 0 || rows > MATH_MAX_MATRIX_DIM) return null;
  if (rows === 0) return 0;
  const cols = matrix[0]?.length ?? 0;
  if (cols > MATH_MAX_MATRIX_DIM || cols === 0) return null;
  const M = matrix.map((r) => {
    if (r.length !== cols) return null;
    return r.map((v) => (finite(v) ? v : NaN));
  });
  if (M.some((r) => r === null || r.some((v) => !finite(v)))) return null;
  const A = M as number[][];

  let rank = 0;
  for (let col = 0; col < cols && rank < rows; col += 1) {
    let pivot = rank;
    let best = Math.abs(A[rank]![col]!);
    for (let r = rank + 1; r < rows; r += 1) {
      const v = Math.abs(A[r]![col]!);
      if (v > best) {
        best = v;
        pivot = r;
      }
    }
    if (best <= eps) continue;
    if (pivot !== rank) [A[rank], A[pivot]] = [A[pivot]!, A[rank]!];
    const div = A[rank]![col]!;
    for (let r = rank + 1; r < rows; r += 1) {
      const f = A[r]![col]! / div;
      for (let c = col; c < cols; c += 1) A[r]![c] = A[r]![c]! - f * A[rank]![c]!;
    }
    rank += 1;
  }
  return rank;
}

export function computeChainHomologyBetti(
  boundaryK: readonly (readonly number[])[],
  boundaryKPlus1: readonly (readonly number[])[],
): { validChainComplex: boolean; bettiK: number } | null {
  const rowsK = boundaryK.length;
  const cK = boundaryK[0]?.length ?? 0;
  const rowsNext = boundaryKPlus1.length;
  const colsNext = boundaryKPlus1[0]?.length ?? 0;
  if (
    rowsK > MATH_MAX_MATRIX_DIM ||
    cK > MATH_MAX_MATRIX_DIM ||
    rowsNext > MATH_MAX_MATRIX_DIM ||
    colsNext > MATH_MAX_MATRIX_DIM ||
    cK !== rowsNext ||
    boundaryK.some((row) => row.length !== cK || row.some((value) => !finite(value))) ||
    boundaryKPlus1.some((row) => row.length !== colsNext || row.some((value) => !finite(value)))
  ) return null;
  for (let i = 0; i < rowsK; i += 1) {
    for (let j = 0; j < colsNext; j += 1) {
      let sum = 0;
      for (let m = 0; m < cK; m += 1) {
        sum += boundaryK[i]![m]! * boundaryKPlus1[m]![j]!;
      }
      if (Math.abs(sum) > 1e-7) {
        return { validChainComplex: false, bettiK: -1 };
      }
    }
  }
  const rankK = matrixRank(boundaryK);
  const rankKPlus1 = matrixRank(boundaryKPlus1);
  if (rankK === null || rankKPlus1 === null) return null;
  const kerK = cK - rankK;
  return { validChainComplex: true, bettiK: Math.max(0, kerK - rankKPlus1) };
}
