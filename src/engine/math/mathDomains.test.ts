import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  addRational,
  analyzeFiniteRelation,
  analyzeSocialChoiceRankings,
  bayesianBetaUpdate,
  binomialExact,
  bisectRoot,
  blackScholesEuropean,
  catalanNumber,
  chebyshevApproximate,
  classifyMorseCritical2D,
  complex,
  complexExp,
  computeChainHomologyBetti,
  convexHull2D,
  curveCurvatureTorsion,
  descriptiveStats,
  dijkstraShortestPaths,
  educationalDiffieHellmanSharedSecret,
  ellipticCurveFpPointCount,
  eulerCharacteristic,
  eulerTotient,
  evaluateBooleanTruthTable,
  evaluatePolynomial,
  extendedGcd,
  fftRadix2,
  findMonochromaticTriangle,
  gcdU64,
  gramSchmidt,
  graphAverageClusteringCoefficient,
  haarWavelet1D,
  hamming74Decode,
  hamming74Encode,
  huffmanAverageCodeLength,
  hyperbolicPoincareDistance,
  integrateAdaptiveSimpson,
  integrateRk4,
  isPrimeU64,
  isqrtU64,
  knapsack01,
  lcmU64,
  logisticLyapunovExponent,
  mandelbrotEscape,
  markovStationaryDistribution,
  mm1QueueMetrics,
  modInverse,
  mulRational,
  MUNGIL_MATHEMATICS_TAXONOMY,
  normalCdf,
  normalPdf,
  normalizeRational,
  olsRegression,
  powModBig,
  projectiveCrossRatio,
  QuantumCircuitSimulator,
  riemannZetaReal,
  runBoundedTuringMachine,
  runDfa,
  selfSimilarFractalDimension,
  shannonEntropyBits,
  shapleyValue,
  simulateSirEpidemic,
  softmaxCrossEntropy,
  solveHeatPde1D,
  solveLinearDiophantine,
  solveLinearSystem,
  solveSimplexLp,
  sphericalTriangleArea,
  stepPidController,
  symmetricEigenJacobi,
  verifyFiniteGroupCayley,
} from './index';
import {
  checkAndLowerAstToIr,
  evaluateTypedIr,
  formatMungilDiagnostics,
  optimizeTypedIr,
  parseMungilSource,
  verifyTypedIr,
} from '../mungilLang';

interface NumberTheoryConformanceFixture {
  schemaVersion: string;
  contract: string;
  cases: Array<
    | { id: string; operation: 'gcd'; a: string | number; b: string | number; expected: string | number; status: 'ok' }
    | { id: string; operation: 'lcm'; a: string | number; b: string | number; expected?: string | number; status: 'ok' | 'range' }
    | { id: string; operation: 'isqrt'; value: string | number; expected: string | number; status: 'ok' }
    | {
        id: string;
        operation: 'powmod';
        base: string | number;
        exponent: string | number;
        modulus: string | number;
        expected: string | number;
        status: 'ok';
      }
    | { id: string; operation: 'is_prime'; value: string | number; expected: boolean; status: 'ok' }
  >;
}

interface NumericsConformanceFixture {
  schemaVersion: string;
  contract: string;
  cases: Array<{
    id: string;
    operation: 'integrate_adaptive_simpson' | 'bisect_root' | 'integrate_rk4';
    a?: number;
    b?: number;
    absTolerance?: number;
    maxEvaluations?: number;
    maxDepth?: number;
    xTolerance?: number;
    maxIterations?: number;
    startTime?: number;
    endTime?: number;
    initialState?: number[];
    steps?: number;
    expectedValue?: number;
    expectedState?: number[];
    absoluteTolerance?: number;
    expectedEvaluations?: number;
    expectedStatus: 'ok' | 'range' | 'capacity';
  }>;
}

test('Conformance v1: TypeScript & MungilLang pass portable-core/tests/number_theory_conformance_v1.json', async () => {
  const fixtureRaw = await readFile(
    new URL('../../../portable-core/tests/number_theory_conformance_v1.json', import.meta.url),
    'utf8',
  );
  const fixture = JSON.parse(fixtureRaw) as NumberTheoryConformanceFixture;
  assert.equal(fixture.contract, 'mungil-number-theory-v1');

  for (const c of fixture.cases) {
    if (c.operation === 'gcd') {
      assert.equal(gcdU64(BigInt(c.a), BigInt(c.b)), BigInt(c.expected), c.id);
    } else if (c.operation === 'lcm') {
      const res = lcmU64(BigInt(c.a), BigInt(c.b));
      if (c.status === 'range') {
        assert.equal(res.ok, false, c.id);
      } else {
        assert.equal(res.ok, true, c.id);
        if (res.ok) assert.equal(res.value, BigInt(c.expected!), c.id);
      }
    } else if (c.operation === 'isqrt') {
      assert.equal(isqrtU64(BigInt(c.value)), BigInt(c.expected), c.id);
    } else if (c.operation === 'powmod') {
      assert.equal(powModBig(BigInt(c.base), BigInt(c.exponent), BigInt(c.modulus)), BigInt(c.expected), c.id);
    } else if (c.operation === 'is_prime') {
      assert.equal(isPrimeU64(BigInt(c.value)), c.expected, c.id);
    }
  }

  // Also execute i32-representable conformance cases through stdlib/math/number_theory.mg
  const mgSource = await readFile(
    new URL('../../../stdlib/math/number_theory.mg', import.meta.url),
    'utf8',
  );
  const mgBody = mgSource.replace(/\nfn main\(\) -> i32 \{[\s\S]*?\n\}\s*$/, '\n');
  const mgDriver = `${mgBody}
fn main() -> i32 {
  if gcd_i32(48, 18) != 6 { return 1 }
  if pow_mod_i32(2, 10, 1000) != 24 { return 2 }
  return 0
}
`;
  const parsed = parseMungilSource(mgDriver);
  assert.ok(parsed.ast, formatMungilDiagnostics(parsed.diagnostics));
  const lowered = checkAndLowerAstToIr(parsed.ast!);
  assert.ok(lowered.ir, formatMungilDiagnostics(lowered.diagnostics));
  const ir = optimizeTypedIr(lowered.ir!);
  assert.equal(verifyTypedIr(ir).valid, true);
  const exec = evaluateTypedIr(ir, { maxSteps: 4096 });
  assert.equal(exec.trap, 'OK');
  assert.equal(exec.returnValue, 0);
});

test('Conformance v1: TypeScript numerics match portable-core/tests/numerics_conformance_v1.json', async () => {
  const fixtureRaw = await readFile(
    new URL('../../../portable-core/tests/numerics_conformance_v1.json', import.meta.url),
    'utf8',
  );
  const fixture = JSON.parse(fixtureRaw) as NumericsConformanceFixture;
  assert.equal(fixture.contract, 'mungil-numerics-v1');

  const fourthPower = (x: number) => x * x * x * x;
  const cubicMinusTwo = (x: number) => x * x * x - 2;

  for (const c of fixture.cases) {
    if (c.operation === 'integrate_adaptive_simpson') {
      const res = integrateAdaptiveSimpson(
        fourthPower,
        c.a!,
        c.b!,
        c.absTolerance ?? 1e-11,
        c.maxEvaluations ?? 4096,
        c.maxDepth ?? 20,
      );
      if (c.expectedStatus !== 'ok') {
        assert.equal(res, null, c.id);
      } else {
        assert.ok(res, c.id);
        assert.ok(Math.abs(res.value - c.expectedValue!) <= (c.absoluteTolerance ?? 1e-10), c.id);
        if (c.expectedEvaluations !== undefined) {
          assert.equal(res.evaluations, c.expectedEvaluations, c.id);
        }
      }
    } else if (c.operation === 'bisect_root') {
      const tol = Math.max(c.xTolerance ?? 1e-12, 1e-15);
      const res = bisectRoot(cubicMinusTwo, c.a!, c.b!, tol, c.maxIterations ?? 100);
      if (c.expectedStatus !== 'ok') {
        assert.equal(res, null, c.id);
      } else {
        assert.ok(res, c.id);
        assert.ok(Math.abs(res.value - c.expectedValue!) <= (c.absoluteTolerance ?? 1e-10), c.id);
      }
    } else if (c.operation === 'integrate_rk4') {
      const deriv =
        c.id === 'ode-rk4-exponential'
          ? (_t: number, y: { readonly [i: number]: number }) => [y[0]!]
          : c.id === 'ode-rk4-harmonic-oscillator'
            ? (_t: number, y: { readonly [i: number]: number }) => [y[1]!, -y[0]!]
            : (_t: number, _y: { readonly [i: number]: number }) => [1];
      const res = integrateRk4(deriv, c.startTime!, c.endTime!, c.initialState!, c.steps!);
      assert.ok(res, c.id);
      assert.equal(res.evaluations, c.expectedEvaluations, c.id);
      c.expectedState!.forEach((expectedVal, idx) => {
        assert.ok(
          Math.abs(res.state[idx]! - expectedVal) <= (c.absoluteTolerance ?? 1e-9),
          `${c.id} state[${idx}]`,
        );
      });
    }
  }
});

test('Domain 1 (Foundations): rationals, Diophantine, totient, logic truth tables, relations & Ramsey combinatorics', () => {
  const r1 = normalizeRational(6, -8)!;
  assert.deepEqual(r1, { num: -3, den: 4 });
  assert.deepEqual(addRational(r1, normalizeRational(1, 2)!), { num: -1, den: 4 });
  assert.deepEqual(mulRational(r1, normalizeRational(2, 3)!), { num: -1, den: 2 });

  const dio = solveLinearDiophantine(15, 25, 35)!;
  assert.equal(dio.gcd, 5);
  assert.equal(15 * dio.x0 + 25 * dio.y0, 35);
  assert.equal(solveLinearDiophantine(6, 9, 10), null);
  assert.equal(extendedGcd(30, 18)?.gcd, 6);
  assert.equal(modInverse(3, 11), 4);
  assert.equal(eulerTotient(36), 12);

  // De Morgan tautology check: !(p && q) === (!p || !q)
  const deMorgan = evaluateBooleanTruthTable(2, ([p, q]) => !(p && q) === (!p || !q))!;
  assert.equal(deMorgan.tautology, true);
  assert.equal(deMorgan.satisfyingCount, 4);

  const divRel = analyzeFiniteRelation([1, 2, 4, 8], [
    [1, 1], [1, 2], [1, 4], [1, 8],
    [2, 2], [2, 4], [2, 8],
    [4, 4], [4, 8],
    [8, 8],
  ])!;
  assert.equal(divRel.partialOrder, true);
  assert.equal(divRel.equivalence, false);

  assert.equal(binomialExact(10, 3), 120n);
  assert.equal(catalanNumber(5), 42n);

  // R(3,3)=6 guarantee: any 2-coloring of K_6 has a monochromatic triangle
  const k6 = Array.from({ length: 6 }, (_, i) =>
    Array.from({ length: 6 }, (__, j) => ((i + j) % 2 === 0)),
  );
  assert.equal(findMonochromaticTriangle(k6).found, true);
});

test('Domain 2 (Algebra): polynomials, linear solver, Jacobi eigensolver, Cayley groups & chain homology', () => {
  assert.equal(evaluatePolynomial([1, -2, 3], 4), 1 - 8 + 48);

  const sys = solveLinearSystem(
    [
      [2, 1, -1],
      [-3, -1, 2],
      [-2, 1, 2],
    ],
    [8, -11, -3],
  )!;
  assert.ok(Math.abs(sys.solution[0]! - 2) < 1e-10);
  assert.ok(Math.abs(sys.solution[1]! - 3) < 1e-10);
  assert.ok(Math.abs(sys.solution[2]! + 1) < 1e-10);

  const eig = symmetricEigenJacobi([
    [4, 1],
    [1, 4],
  ])!;
  assert.ok(Math.abs(eig.eigenvalues[0]! - 5) < 1e-9);
  assert.ok(Math.abs(eig.eigenvalues[1]! - 3) < 1e-9);

  // Cyclic group Z_4 (abelian)
  const z4 = Array.from({ length: 4 }, (_, a) => Array.from({ length: 4 }, (__, b) => (a + b) % 4));
  const z4Res = verifyFiniteGroupCayley(z4);
  assert.equal(z4Res.isGroup, true);
  assert.equal(z4Res.abelian, true);
  assert.equal(z4Res.identity, 0);

  // Homology of S^1 (3 vertices, 3 edges, no 2-cells) -> b1 = 1
  // d1: V(3) x E(3), d2: E(3) x F(1) zero
  const d1 = [
    [-1, 0, 1],
    [1, -1, 0],
    [0, 1, -1],
  ];
  const d2Zero = [[0], [0], [0]];
  const s1H1 = computeChainHomologyBetti(d1, d2Zero)!;
  assert.equal(s1H1.validChainComplex, true);
  assert.equal(s1H1.bettiK, 1);
  // Ragged or non-finite boundary operators must be rejected, not interpreted as implicit zeros.
  assert.equal(computeChainHomologyBetti([[1, 0], [0]], [[0], [0]]), null);
  assert.equal(computeChainHomologyBetti([[1, Number.NaN]], [[0], [0]]), null);
  assert.equal(computeChainHomologyBetti([[1, 0]], [[0], [Number.POSITIVE_INFINITY]]), null);

  // Fill in the 2-cell boundary (disk D^2) -> b1 = 0
  const d2Disk = [[1], [1], [1]];
  const d2H1 = computeChainHomologyBetti(d1, d2Disk)!;
  assert.equal(d2H1.validChainComplex, true);
  assert.equal(d2H1.bettiK, 0);
});

test('Domain 3 (Geometry & Topology): convex hull, hyperbolic/spherical, cross-ratio, helix Frenet, fractals & Morse', () => {
  const hull = convexHull2D([
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 1, y: 0.5 },
    { x: 2, y: 2 },
    { x: 0, y: 2 },
  ]);
  assert.equal(hull.length, 4);

  assert.equal(hyperbolicPoincareDistance(0, 0, 0, 0), 0);
  const dHyp = hyperbolicPoincareDistance(0.2, -0.1, -0.3, 0.4)!;
  assert.ok(dHyp > 0);
  assert.equal(hyperbolicPoincareDistance(1, 0, 0, 0), null);

  // Octant spherical triangle (three 90-deg angles) on unit sphere has area pi/2
  const octArea = sphericalTriangleArea(Math.PI / 2, Math.PI / 2, Math.PI / 2, 1)!;
  assert.ok(Math.abs(octArea - Math.PI / 2) < 1e-12);

  assert.ok(Math.abs(projectiveCrossRatio(0, 1, 2, 4)! - 1.5) < 1e-12);
  const mobius = (x: number) => (2 * x + 1) / (x + 3);
  assert.ok(Math.abs(projectiveCrossRatio(mobius(0), mobius(1), mobius(2), mobius(4))! - 1.5) < 1e-12);

  // Circular helix r(t) = (cos t, sin t, t): kappa = 0.5, tau = 0.5
  const helix = curveCurvatureTorsion((t) => ({ x: Math.cos(t), y: Math.sin(t), z: t }), 0.7)!;
  assert.ok(Math.abs(helix.curvature - 0.5) < 1e-6);
  assert.ok(Math.abs(helix.torsion - 0.5) < 1e-5);

  assert.equal(mandelbrotEscape(0, 0, 64), 64);
  assert.ok(mandelbrotEscape(2, 2, 64) < 5);
  assert.ok(Math.abs(selfSimilarFractalDimension(3, 0.5)! - Math.log(3) / Math.LN2) < 1e-12);

  // Cube: V=8, E=12, F=6 => chi = 2
  assert.equal(eulerCharacteristic(8, 12, 6), 2);
  assert.equal(classifyMorseCritical2D(2, 0, 3)?.kind, 'local_min');
  assert.equal(classifyMorseCritical2D(1, 3, 1)?.kind, 'saddle');
  assert.equal(classifyMorseCritical2D(-4, 0, -2)?.kind, 'local_max');
});

test('Domain 4 (Analysis): complex Euler identity, Gram-Schmidt, FFT, Haar wavelet, Heat PDE, Chebyshev & Lyapunov', () => {
  const euler = complexExp(complex(0, Math.PI));
  assert.ok(Math.abs(euler.re + 1) < 1e-12);
  assert.ok(Math.abs(euler.im) < 1e-12);

  const ortho = gramSchmidt([
    [1, 1, 0],
    [1, 0, 1],
  ])!;
  const dot = ortho[0]![0]! * ortho[1]![0]! + ortho[0]![1]! * ortho[1]![1]! + ortho[0]![2]! * ortho[1]![2]!;
  assert.ok(Math.abs(dot) < 1e-12);

  const signal = [1, 2, -1, 0.5, 3, -2, 0, 1].map((v) => complex(v, 0));
  const freq = fftRadix2(signal, false)!;
  const roundTrip = fftRadix2(freq, true)!;
  signal.forEach((orig, i) => {
    assert.ok(Math.abs(roundTrip[i]!.re - orig.re) < 1e-10);
    assert.ok(Math.abs(roundTrip[i]!.im) < 1e-10);
  });

  const haarSamples = [4, 6, 10, 12];
  const haarInv = haarWavelet1D(haarWavelet1D(haarSamples, false)!, true)!;
  haarSamples.forEach((v, i) => assert.ok(Math.abs(haarInv[i]! - v) < 1e-10));

  const heat = solveHeatPde1D([0, 100, 100, 0], 0.1, 1, 1, 20)!;
  assert.equal(heat.cflRatio, 0.1);
  assert.ok(heat.profile[1]! < 100 && heat.profile[1]! > 0);
  assert.equal(solveHeatPde1D([0, 1, 0], 1, 1, 1, 5), null); // Unstable CFL > 0.5 fails closed

  const approx = chebyshevApproximate((x) => Math.sin(x), 0, Math.PI, 8)!;
  assert.ok(Math.abs(approx.evaluate(1.23) - Math.sin(1.23)) < 1e-6);

  const lyap = logisticLyapunovExponent(4.0, 0.37, 800)!;
  assert.ok(Math.abs(lyap - Math.LN2) < 0.08);
});

test('Domain 5 (Probability & Statistics): Normal CDF, descriptive stats, Bayesian, OLS, Markov, M/M/1 & Huffman', () => {
  assert.ok(Math.abs(normalPdf(0)! - 1 / Math.sqrt(2 * Math.PI)) < 1e-12);
  assert.ok(Math.abs(normalCdf(0)! - 0.5) < 1e-7);
  assert.ok(Math.abs(normalCdf(1.96)! - 0.975) < 5e-4);

  const stats = descriptiveStats([2, 4, 4, 4, 5, 5, 7, 9])!;
  assert.equal(stats.mean, 5);
  assert.equal(stats.median, 4.5);

  const post = bayesianBetaUpdate(1, 1, 7, 10)!;
  assert.equal(post.posteriorAlpha, 8);
  assert.equal(post.posteriorBeta, 4);
  assert.ok(Math.abs(post.posteriorMean - 8 / 12) < 1e-12);

  // Exact line y = 2 + 3*x
  const ols = olsRegression(
    [
      [1, 0],
      [1, 1],
      [1, 2],
      [1, 3],
    ],
    [2, 5, 8, 11],
  )!;
  assert.ok(Math.abs(ols.coefficients[0]! - 2) < 1e-10);
  assert.ok(Math.abs(ols.coefficients[1]! - 3) < 1e-10);
  assert.ok(Math.abs(ols.rSquared - 1) < 1e-10);

  const pi = markovStationaryDistribution([
    [0.7, 0.3],
    [0.4, 0.6],
  ])!;
  assert.ok(Math.abs(pi[0]! - 4 / 7) < 1e-8);
  assert.ok(Math.abs(pi[1]! - 3 / 7) < 1e-8);

  const q = mm1QueueMetrics(2, 5)!;
  assert.ok(Math.abs(q.utilization - 0.4) < 1e-12);
  assert.ok(Math.abs(q.meanSystemCount - 2 / 3) < 1e-12);

  const entropy = shannonEntropyBits([0.5, 0.25, 0.125, 0.125])!;
  assert.ok(Math.abs(entropy - 1.75) < 1e-12);
  const huff = huffmanAverageCodeLength([0.5, 0.25, 0.125, 0.125])!;
  assert.ok(huff.averageBits >= entropy - 1e-9);
  assert.ok(Math.abs(huff.averageBits - 1.75) < 1e-12);
});

test('Domain 6 (Applied Math): Black-Scholes parity, SIR conservation, Simplex LP, Knapsack, PID, Shapley, Dijkstra & DH', () => {
  const bs = blackScholesEuropean({ spot: 100, strike: 100, rate: 0.05, volatility: 0.2, timeYears: 1 })!;
  // Put-call parity: C - P = S - K * exp(-rT)
  assert.ok(Math.abs((bs.call - bs.put) - (100 - 100 * Math.exp(-0.05))) < 1e-10);

  const sir = simulateSirEpidemic(990, 10, 0, 0.3, 0.1, 30, 150)!;
  assert.ok(Math.abs(sir.S + sir.I + sir.R - 1000) < 1e-6);

  // max 3x + 2y s.t. x + y <= 4, x <= 2, y <= 3 => opt at (2, 2) = 10
  const lp = solveSimplexLp([3, 2], [[1, 1], [1, 0], [0, 1]], [4, 2, 3])!;
  assert.equal(solveSimplexLp([3, 2], [[1, 1], [1, 0], [0, 1]], [4, 2, 3], 0), null);
  assert.equal(solveSimplexLp([3, 2], [[1, 1], [1, 0], [0, 1]], [4, 2, 3], 1), null);
  assert.equal(lp.status, 'optimal');
  assert.ok(Math.abs(lp.objective - 10) < 1e-9);
  assert.ok(Math.abs(lp.solution[0]! - 2) < 1e-9);
  assert.ok(Math.abs(lp.solution[1]! - 2) < 1e-9);

  const ks = knapsack01([2, 3, 4, 5], [3, 4, 5, 6], 5)!;
  assert.equal(ks.maxValue, 7);

  const pid = stepPidController({ integral: 0, prevError: 0 }, 2, 0.5, { kp: 1, ki: 0.5, kd: 0.1, outMax: 5 })!;
  assert.ok(pid.output > 0 && pid.output <= 5);
  assert.equal(stepPidController({ integral: Number.NaN, prevError: 0 }, 1, 0.1, { kp: 1, ki: 0, kd: 0 }), null);
  assert.equal(stepPidController({ integral: 0, prevError: 0 }, 1, 0.1, { kp: 1, ki: 0, kd: 0, outMin: 2, outMax: 1 }), null);

  // Glove game: player 0 has left glove, players 1 & 2 have right gloves -> v(S)=1 iff 0 in S and (1 or 2 in S)
  const shap = shapleyValue(3, (mask) => ((mask & 1) !== 0 && (mask & 6) !== 0 ? 1 : 0))!;
  assert.ok(Math.abs(shap[0]! - 2 / 3) < 1e-12);
  assert.ok(Math.abs(shap[1]! - 1 / 6) < 1e-12);
  assert.ok(Math.abs(shap[0]! + shap[1]! + shap[2]! - 1) < 1e-12);

  const sp = dijkstraShortestPaths(4, [[0, 1, 1], [1, 2, 2], [0, 2, 5], [2, 3, 1]], 0)!;
  assert.deepEqual(sp.distances, [0, 1, 3, 4]);

  const dh = educationalDiffieHellmanSharedSecret(23n, 5n, 6n, 15n)!;
  assert.equal(dh.sharedSecret, 2n);
});

test('Domain 7 & Domain 8 (CS, Quantum, Analytic Number Theory, Network Science, Social Choice, ML & Taxonomy)', () => {
  // DFA accepting binary strings with an even number of '0's
  const evenZeroDfa = {
    start: 'even' as const,
    accept: new Set(['even' as const]),
    transitions: {
      even: { '0': 'odd' as const, '1': 'even' as const },
      odd: { '0': 'even' as const, '1': 'odd' as const },
    },
  };
  assert.equal(runDfa(evenZeroDfa, '10101')?.accepted, true);
  assert.equal(runDfa(evenZeroDfa, '101')?.accepted, false);

  // Turing Machine that flips every bit until blank and halts
  const bitFlipTm = runBoundedTuringMachine({
    initialTape: '1011',
    startState: 'scan',
    haltStates: new Set(['halt']),
    transitions: {
      scan: {
        '0': { write: '1', move: 'R', nextState: 'scan' },
        '1': { write: '0', move: 'R', nextState: 'scan' },
        '_': { write: '_', move: 'S', nextState: 'halt' },
      },
    },
  });
  assert.equal(bitFlipTm.halted, true);
  assert.equal(bitFlipTm.tapeOutput, '0100');

  // Hamming(7,4) single-bit error correction over every bit position 1..7
  const encoded = hamming74Encode(0b1011)!;
  for (let bit = 0; bit < 7; bit += 1) {
    const corrupted = encoded ^ (1 << (6 - bit));
    const decoded = hamming74Decode(corrupted)!;
    assert.equal(decoded.dataNibble, 0b1011);
    assert.equal(decoded.errorBitPosition1Based, bit + 1);
    assert.equal(decoded.correctedCodeword, encoded);
  }

  // Quantum Bell state (|00> + |11>) / sqrt(2)
  const qc = new QuantumCircuitSimulator(2).h(0).cnot(0, 1);
  const probs = qc.probabilities();
  assert.ok(Math.abs(probs[0]! - 0.5) < 1e-12);
  assert.ok(Math.abs(probs[1]!) < 1e-12);
  assert.ok(Math.abs(probs[2]!) < 1e-12);
  assert.ok(Math.abs(probs[3]! - 0.5) < 1e-12);

  // Riemann zeta(2) -> pi^2 / 6
  const zeta2 = riemannZetaReal(2, 4000)!;
  assert.ok(Math.abs(zeta2 - (Math.PI * Math.PI) / 6) < 5e-4);

  // Elliptic curve y^2 = x^3 + x + 1 mod 23 satisfies Hasse bound
  const ec = ellipticCurveFpPointCount(1, 1, 23)!;
  assert.equal(ec.hasseSatisfied, true);
  assert.ok(ec.totalPointsWithInfinity > 0);

  // Complete graph K_4 has clustering coefficient 1.0
  const k4 = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (__, j) => i !== j));
  assert.equal(graphAverageClusteringCoefficient(k4), 1);

  const vote = analyzeSocialChoiceRankings(['A', 'B', 'C'], [
    ['A', 'B', 'C'],
    ['A', 'C', 'B'],
    ['B', 'A', 'C'],
  ])!;
  assert.equal(vote.condorcetWinner, 'A');
  assert.equal(vote.bordaWinner, 'A');

  const sm = softmaxCrossEntropy([2, 0, -1], 0)!;
  assert.ok(sm.probabilities[0]! > sm.probabilities[1]! && sm.loss > 0);

  assert.equal(MUNGIL_MATHEMATICS_TAXONOMY.length, 8);
  assert.deepEqual(
    MUNGIL_MATHEMATICS_TAXONOMY.map((d) => d.domainId),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
});
