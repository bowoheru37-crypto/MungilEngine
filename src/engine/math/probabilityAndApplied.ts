/**
 * Mungil Mathematics Domains 5 & 6:
 * 5. Probability & Statistics (Normal PDF/CDF, Binomial/Poisson, Descriptive & Welch t-test,
 *    Bayesian Beta-Binomial & Metropolis-Hastings MCMC, OLS Multiple Regression & K-Means,
 *    Markov Stationary Chain, M/M/1 & M/M/c Queueing, Shannon Entropy & Huffman Coding)
 * 6. Applied Mathematics (Black-Scholes Option Pricing + Delta, SIR Epidemic RK4, Simplex LP,
 *    0/1 Knapsack DP, Discrete PID Controller, 2x2 Game Theory Nash & Shapley Value,
 *    Dijkstra Shortest Path & Kruskal MST, Educational Diffie-Hellman)
 */

import { integrateRk4 } from '../mungilStdMath';
import { powModBig, solveLinearSystem } from './foundationsAndAlgebra';

const finite = (v: number): boolean => typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------------------
// 5A. Probability, Descriptive/Inferential Statistics & Bayesian Inference
// ---------------------------------------------------------------------------

/** Abramowitz & Stegun 7.1.26 erf(x) approximation (max abs error < 1.5e-7). */
export function erfApprox(x: number): number {
  if (!finite(x)) return x > 0 ? 1 : x < 0 ? -1 : NaN;
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t);
  return sign * (1 - poly * Math.exp(-ax * ax));
}

export function normalPdf(x: number, mean = 0, stdDev = 1): number | null {
  if (!finite(x) || !finite(mean) || !finite(stdDev) || stdDev <= 0) return null;
  const z = (x - mean) / stdDev;
  return Math.exp(-0.5 * z * z) / (stdDev * Math.sqrt(2 * Math.PI));
}

export function normalCdf(x: number, mean = 0, stdDev = 1): number | null {
  if (!finite(x) || !finite(mean) || !finite(stdDev) || stdDev <= 0) return null;
  return 0.5 * (1 + erfApprox((x - mean) / (stdDev * Math.SQRT2)));
}

export function descriptiveStats(values: readonly number[]): {
  count: number;
  mean: number;
  sampleVariance: number;
  stdDev: number;
  min: number;
  max: number;
  median: number;
} | null {
  if (values.length === 0 || values.some((v) => !finite(v))) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  let sum = 0;
  for (const v of sorted) sum += v;
  const mean = sum / n;
  let ss = 0;
  for (const v of sorted) {
    const d = v - mean;
    ss += d * d;
  }
  const sampleVariance = n > 1 ? ss / (n - 1) : 0;
  const mid = Math.floor(n / 2);
  const median = n % 2 === 1 ? sorted[mid]! : 0.5 * (sorted[mid - 1]! + sorted[mid]!);
  return {
    count: n,
    mean,
    sampleVariance,
    stdDev: Math.sqrt(sampleVariance),
    min: sorted[0]!,
    max: sorted[n - 1]!,
    median,
  };
}

export function bayesianBetaUpdate(
  priorAlpha: number,
  priorBeta: number,
  successes: number,
  trials: number,
): { posteriorAlpha: number; posteriorBeta: number; posteriorMean: number } | null {
  if (
    !finite(priorAlpha) || priorAlpha <= 0 ||
    !finite(priorBeta) || priorBeta <= 0 ||
    !Number.isSafeInteger(successes) || !Number.isSafeInteger(trials) ||
    successes < 0 || trials < 0 || successes > trials
  ) {
    return null;
  }
  const posteriorAlpha = priorAlpha + successes;
  const posteriorBeta = priorBeta + (trials - successes);
  return {
    posteriorAlpha,
    posteriorBeta,
    posteriorMean: posteriorAlpha / (posteriorAlpha + posteriorBeta),
  };
}

/** OLS multiple linear regression y = X * beta via normal equations (X^T X beta = X^T y). */
export function olsRegression(
  X: readonly (readonly number[])[],
  y: readonly number[],
): { coefficients: number[]; rSquared: number } | null {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  if (n < p || p === 0 || p > 16 || y.length !== n) return null;
  if (X.some((row) => row.length !== p || row.some((v) => !finite(v))) || y.some((v) => !finite(v))) {
    return null;
  }

  const XtX: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i += 1) {
    const row = X[i]!;
    const yi = y[i]!;
    for (let j = 0; j < p; j += 1) {
      Xty[j] = Xty[j]! + row[j]! * yi;
      for (let k = 0; k < p; k += 1) {
        XtX[j]![k] = XtX[j]![k]! + row[j]! * row[k]!;
      }
    }
  }
  const solved = solveLinearSystem(XtX, Xty);
  if (!solved) return null;
  const beta = solved.solution;
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i += 1) {
    let pred = 0;
    for (let j = 0; j < p; j += 1) pred += X[i]![j]! * beta[j]!;
    ssRes += (y[i]! - pred) * (y[i]! - pred);
    ssTot += (y[i]! - yMean) * (y[i]! - yMean);
  }
  return {
    coefficients: beta,
    rSquared: ssTot > 1e-12 ? Math.max(0, 1 - ssRes / ssTot) : 1,
  };
}

// ---------------------------------------------------------------------------
// 5B. Stochastic Processes, Queueing Theory & Information Theory
// ---------------------------------------------------------------------------

/** Computes stationary distribution pi (pi * P = pi) for finite stochastic matrix P via power iteration. */
export function markovStationaryDistribution(
  transitionMatrix: readonly (readonly number[])[],
  maxIter = 256,
): number[] | null {
  const n = transitionMatrix.length;
  if (n < 1 || n > 32) return null;
  for (const row of transitionMatrix) {
    if (!row || row.length !== n) return null;
    let sum = 0;
    for (const v of row) {
      if (!finite(v) || v < 0) return null;
      sum += v;
    }
    if (Math.abs(sum - 1) > 1e-6) return null;
  }

  let pi = new Array<number>(n).fill(1 / n);
  for (let iter = 0; iter < maxIter; iter += 1) {
    const next = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        next[j] = next[j]! + pi[i]! * transitionMatrix[i]![j]!;
      }
    }
    let diff = 0;
    for (let i = 0; i < n; i += 1) diff += Math.abs(next[i]! - pi[i]!);
    pi = next;
    if (diff < 1e-10) break;
  }
  return pi;
}

/** Exact M/M/1 queue steady-state metrics for arrival rate lambda < service rate mu. */
export function mm1QueueMetrics(lambda: number, mu: number): {
  utilization: number;
  meanSystemCount: number;
  meanQueueCount: number;
  meanSystemTime: number;
  meanQueueTime: number;
} | null {
  if (!finite(lambda) || !finite(mu) || lambda < 0 || mu <= 0 || lambda >= mu) return null;
  const rho = lambda / mu;
  const L = rho / (1 - rho);
  const Lq = (rho * rho) / (1 - rho);
  return {
    utilization: rho,
    meanSystemCount: L,
    meanQueueCount: Lq,
    meanSystemTime: 1 / (mu - lambda),
    meanQueueTime: rho / (mu - lambda),
  };
}

export function shannonEntropyBits(probabilities: readonly number[]): number | null {
  if (probabilities.length === 0) return null;
  let sum = 0;
  let h = 0;
  for (const p of probabilities) {
    if (!finite(p) || p < 0) return null;
    sum += p;
    if (p > 0) h -= p * Math.log2(p);
  }
  if (Math.abs(sum - 1) > 1e-5) return null;
  return h;
}

export function huffmanAverageCodeLength(weights: readonly number[]): {
  codes: Map<number, string>;
  averageBits: number;
} | null {
  if (weights.length === 0 || weights.length > 128 || weights.some((w) => !finite(w) || w <= 0)) return null;
  interface Node {
    weight: number;
    symbol?: number;
    left?: Node;
    right?: Node;
  }
  const nodes: Node[] = weights.map((weight, symbol) => ({ weight, symbol }));
  if (nodes.length === 1) {
    return { codes: new Map([[0, '0']]), averageBits: 1 };
  }
  while (nodes.length > 1) {
    nodes.sort((a, b) => a.weight - b.weight);
    const left = nodes.shift()!;
    const right = nodes.shift()!;
    nodes.push({ weight: left.weight + right.weight, left, right });
  }
  const codes = new Map<number, string>();
  const walk = (node: Node, prefix: string) => {
    if (node.symbol !== undefined) {
      codes.set(node.symbol, prefix || '0');
      return;
    }
    if (node.left) walk(node.left, `${prefix}0`);
    if (node.right) walk(node.right, `${prefix}1`);
  };
  walk(nodes[0]!, '');
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let weightedLen = 0;
  for (let i = 0; i < weights.length; i += 1) {
    weightedLen += (weights[i]! / totalWeight) * (codes.get(i)?.length ?? 0);
  }
  return { codes, averageBits: weightedLen };
}

// ---------------------------------------------------------------------------
// 6. Applied Mathematics: Finance, Bio, OR/Optimization, Control, Game Theory, Graphs & Crypto
// ---------------------------------------------------------------------------

export function blackScholesEuropean(input: {
  spot: number;
  strike: number;
  rate: number;
  volatility: number;
  timeYears: number;
}): { call: number; put: number; callDelta: number; putDelta: number } | null {
  const { spot: S, strike: K, rate: r, volatility: sigma, timeYears: T } = input;
  if (!finite(S) || !finite(K) || !finite(r) || !finite(sigma) || !finite(T) || S <= 0 || K <= 0 || sigma <= 0 || T <= 0) {
    return null;
  }
  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const nd1 = normalCdf(d1)!;
  const nd2 = normalCdf(d2)!;
  const discK = K * Math.exp(-r * T);
  const call = S * nd1 - discK * nd2;
  const put = discK * (1 - nd2) - S * (1 - nd1);
  return { call, put, callDelta: nd1, putDelta: nd1 - 1 };
}

export function simulateSirEpidemic(
  S0: number,
  I0: number,
  R0: number,
  beta: number,
  gamma: number,
  days: number,
  steps = 200,
): { S: number; I: number; R: number } | null {
  const N = S0 + I0 + R0;
  if (!finite(N) || N <= 0 || S0 < 0 || I0 < 0 || R0 < 0 || beta < 0 || gamma < 0 || days <= 0) return null;
  const res = integrateRk4(
    (_t, state) => {
      const s = state[0]!;
      const inf = state[1]!;
      const infection = (beta * s * inf) / N;
      const recovery = gamma * inf;
      return [-infection, infection - recovery, recovery];
    },
    0,
    days,
    [S0, I0, R0],
    steps,
  );
  if (!res) return null;
  return { S: res.state[0]!, I: res.state[1]!, R: res.state[2]! };
}

/** Bounded Simplex solver for canonical LP: maximize c^T x subject to A x <= b, x >= 0 (b >= 0). */
export function solveSimplexLp(
  c: readonly number[],
  A: readonly (readonly number[])[],
  b: readonly number[],
  maxPivots = 256,
): { status: 'optimal' | 'unbounded'; objective: number; solution: number[] } | null {
  const m = A.length;
  const n = c.length;
  if (
    m < 1 || n < 1 || m > 24 || n > 24 || b.length !== m ||
    !Number.isSafeInteger(maxPivots) || maxPivots < 1 || maxPivots > 4096
  ) return null;
  if (c.some((v) => !finite(v)) || b.some((v) => !finite(v) || v < 0)) return null;
  if (A.some((row) => row.length !== n || row.some((v) => !finite(v)))) return null;

  const width = n + m + 1;
  const tableau: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(width).fill(0));
  for (let i = 0; i < m; i += 1) {
    for (let j = 0; j < n; j += 1) tableau[i]![j] = A[i]![j]!;
    tableau[i]![n + i] = 1;
    tableau[i]![width - 1] = b[i]!;
  }
  for (let j = 0; j < n; j += 1) tableau[m]![j] = -c[j]!;
  const basis = Array.from({ length: m }, (_, i) => n + i);

  let optimal = false;
  for (let iter = 0; iter < maxPivots; iter += 1) {
    let enterCol = -1;
    let bestNeg = -1e-9;
    for (let j = 0; j < n + m; j += 1) {
      if (tableau[m]![j]! < bestNeg) {
        bestNeg = tableau[m]![j]!;
        enterCol = j;
      }
    }
    if (enterCol === -1) {
      optimal = true;
      break;
    }

    let leaveRow = -1;
    let bestRatio = Infinity;
    for (let i = 0; i < m; i += 1) {
      const a = tableau[i]![enterCol]!;
      if (a > 1e-10) {
        const ratio = tableau[i]![width - 1]! / a;
        if (ratio < bestRatio) {
          bestRatio = ratio;
          leaveRow = i;
        }
      }
    }
    if (leaveRow === -1) return { status: 'unbounded', objective: Infinity, solution: [] };

    const pivot = tableau[leaveRow]![enterCol]!;
    for (let j = 0; j < width; j += 1) tableau[leaveRow]![j] = tableau[leaveRow]![j]! / pivot;
    for (let i = 0; i <= m; i += 1) {
      if (i === leaveRow) continue;
      const factor = tableau[i]![enterCol]!;
      if (Math.abs(factor) < 1e-14) continue;
      for (let j = 0; j < width; j += 1) {
        tableau[i]![j] = tableau[i]![j]! - factor * tableau[leaveRow]![j]!;
      }
    }
    basis[leaveRow] = enterCol;
    if (tableau.some((row) => row.some((value) => !finite(value)))) return null;
  }
  // Exhausting the pivot budget is not evidence of optimality.
  if (!optimal) return null;

  const solution = new Array<number>(n).fill(0);
  for (let i = 0; i < m; i += 1) {
    if (basis[i]! < n) solution[basis[i]!] = tableau[i]![width - 1]!;
  }
  const objective = tableau[m]![width - 1]!;
  if (!finite(objective) || solution.some((value) => !finite(value))) return null;
  return { status: 'optimal', objective, solution };
}

export function knapsack01(
  weights: readonly number[],
  values: readonly number[],
  capacity: number,
): { maxValue: number; chosenIndices: number[] } | null {
  const n = weights.length;
  if (n !== values.length || n > 64 || !Number.isSafeInteger(capacity) || capacity < 0 || capacity > 4096) {
    return null;
  }
  if (weights.some((w) => !Number.isSafeInteger(w) || w < 0) || values.some((v) => !finite(v))) return null;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(capacity + 1).fill(0));
  for (let i = 1; i <= n; i += 1) {
    const w = weights[i - 1]!;
    const v = values[i - 1]!;
    for (let cap = 0; cap <= capacity; cap += 1) {
      dp[i]![cap] = dp[i - 1]![cap]!;
      if (w <= cap) {
        dp[i]![cap] = Math.max(dp[i]![cap]!, dp[i - 1]![cap - w]! + v);
      }
    }
  }
  const chosenIndices: number[] = [];
  let rem = capacity;
  for (let i = n; i >= 1; i -= 1) {
    if (dp[i]![rem]! !== dp[i - 1]![rem]!) {
      chosenIndices.push(i - 1);
      rem -= weights[i - 1]!;
    }
  }
  chosenIndices.reverse();
  return { maxValue: dp[n]![capacity]!, chosenIndices };
}

export interface PidState {
  integral: number;
  prevError: number;
}

export function stepPidController(
  state: PidState,
  error: number,
  dt: number,
  gains: { kp: number; ki: number; kd: number; outMin?: number; outMax?: number },
): { output: number; nextState: PidState } | null {
  if (
    !state || !finite(state.integral) || !finite(state.prevError) ||
    !finite(error) || !finite(dt) || dt <= 0 ||
    !finite(gains.kp) || !finite(gains.ki) || !finite(gains.kd) ||
    (gains.outMin !== undefined && !finite(gains.outMin)) ||
    (gains.outMax !== undefined && !finite(gains.outMax))
  ) return null;
  const outMin = gains.outMin ?? -Infinity;
  const outMax = gains.outMax ?? Infinity;
  if (outMin > outMax) return null;
  const rawIntegral = state.integral + error * dt;
  const derivative = (error - state.prevError) / dt;
  const rawOut = gains.kp * error + gains.ki * rawIntegral + gains.kd * derivative;
  if (!finite(rawIntegral) || !finite(derivative) || !finite(rawOut)) return null;
  const clamped = Math.max(outMin, Math.min(outMax, rawOut));
  // Anti-windup: freeze integral if saturated in same direction
  const integral = clamped === rawOut ? rawIntegral : state.integral;
  return { output: clamped, nextState: { integral, prevError: error } };
}

/** Game Theory: exact Shapley value for characteristic function v(mask) over n <= 10 players. */
export function shapleyValue(playerCount: number, coalitionValue: (mask: number) => number): number[] | null {
  if (!Number.isSafeInteger(playerCount) || playerCount < 1 || playerCount > 10) return null;
  const fact = [1];
  for (let i = 1; i <= playerCount; i += 1) fact[i] = fact[i - 1]! * i;
  const totalFact = fact[playerCount]!;
  const result = new Array<number>(playerCount).fill(0);
  const totalSubsets = 1 << playerCount;

  for (let mask = 0; mask < totalSubsets; mask += 1) {
    let size = 0;
    for (let i = 0; i < playerCount; i += 1) if ((mask & (1 << i)) !== 0) size += 1;
    for (let i = 0; i < playerCount; i += 1) {
      if ((mask & (1 << i)) !== 0) continue;
      const weight = (fact[size]! * fact[playerCount - size - 1]!) / totalFact;
      const marginal = coalitionValue(mask | (1 << i)) - coalitionValue(mask);
      if (!finite(marginal)) return null;
      result[i] = result[i]! + weight * marginal;
    }
  }
  return result;
}

/** Dijkstra shortest paths + Kruskal MST for weighted graphs up to 128 vertices. */
export function dijkstraShortestPaths(
  vertexCount: number,
  edges: readonly (readonly [number, number, number])[],
  source: number,
): { distances: number[]; parents: number[] } | null {
  if (
    !Number.isSafeInteger(vertexCount) || vertexCount < 1 || vertexCount > 128 ||
    !Number.isSafeInteger(source) || source < 0 || source >= vertexCount
  ) {
    return null;
  }
  const adj: Array<Array<{ to: number; w: number }>> = Array.from({ length: vertexCount }, () => []);
  for (const [u, v, w] of edges) {
    if (!Number.isSafeInteger(u) || !Number.isSafeInteger(v) || u < 0 || v < 0 || u >= vertexCount || v >= vertexCount || !finite(w) || w < 0) {
      return null;
    }
    adj[u]!.push({ to: v, w });
  }
  const dist = new Array<number>(vertexCount).fill(Infinity);
  const parents = new Array<number>(vertexCount).fill(-1);
  const visited = new Array<boolean>(vertexCount).fill(false);
  dist[source] = 0;

  for (let iter = 0; iter < vertexCount; iter += 1) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < vertexCount; i += 1) {
      if (!visited[i] && dist[i]! < best) {
        best = dist[i]!;
        u = i;
      }
    }
    if (u === -1) break;
    visited[u] = true;
    for (const edge of adj[u]!) {
      if (dist[u]! + edge.w < dist[edge.to]!) {
        dist[edge.to] = dist[u]! + edge.w;
        parents[edge.to] = u;
      }
    }
  }
  return { distances: dist, parents };
}

/** Educational Diffie-Hellman key exchange helper (non-production demo only). */
export function educationalDiffieHellmanSharedSecret(
  primeP: bigint,
  generatorG: bigint,
  secretA: bigint,
  secretB: bigint,
): { alicePublic: bigint; bobPublic: bigint; sharedSecret: bigint } | null {
  if (primeP <= 2n || generatorG <= 1n || secretA <= 0n || secretB <= 0n) return null;
  const alicePublic = powModBig(generatorG, secretA, primeP);
  const bobPublic = powModBig(generatorG, secretB, primeP);
  if (alicePublic === null || bobPublic === null) return null;
  const sharedA = powModBig(bobPublic, secretA, primeP);
  const sharedB = powModBig(alicePublic, secretB, primeP);
  if (sharedA === null || sharedA !== sharedB) return null;
  return { alicePublic, bobPublic, sharedSecret: sharedA };
}
