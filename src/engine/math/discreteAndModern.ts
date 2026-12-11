/**
 * Mungil Mathematics Domains 7 & 8:
 * 7. Discrete & Computer Science Mathematics (Deterministic Finite Automaton DFA,
 *    Bounded 1-Tape Turing Machine Simulator, Hamming(7,4) Error-Correcting Code,
 *    Quantum Statevector Simulator up to 6 Qubits: H, X, Z, CNOT, Born Probabilities)
 * 8. Modern & Interdisciplinary Mathematics (Analytic Number Theory Riemann Zeta / Prime Pi vs Li(x),
 *    Network Science Clustering Coefficient, Social Choice Condorcet & Borda Voting,
 *    Mathematical ML Softmax Cross-Entropy & Ridge Regression, Ethnomathematics & Foundations Taxonomy)
 */

import { complex, complexAdd, complexMul, type Complex } from './geometryAndAnalysis';
import { powModBig } from './foundationsAndAlgebra';

const finite = (v: number): boolean => typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------------------
// 7A. Automata, Bounded Turing Machine & Hamming(7,4) Error-Correcting Code
// ---------------------------------------------------------------------------

export interface DfaSpec<S extends string = string> {
  readonly start: S;
  readonly accept: ReadonlySet<S>;
  readonly transitions: Readonly<Record<S, Readonly<Record<string, S>>>>;
}

export function runDfa<S extends string>(
  dfa: DfaSpec<S>,
  input: string,
  maxSteps = 4096,
): { accepted: boolean; finalState: S; steps: number } | null {
  if (input.length > maxSteps) return null;
  let state = dfa.start;
  for (let i = 0; i < input.length; i += 1) {
    const sym = input[i]!;
    const next = dfa.transitions[state]?.[sym];
    if (!next) return null;
    state = next;
  }
  return { accepted: dfa.accept.has(state), finalState: state, steps: input.length };
}

export interface TuringRule {
  readonly write: string;
  readonly move: 'L' | 'R' | 'S';
  readonly nextState: string;
}

export function runBoundedTuringMachine(input: {
  initialTape: string;
  blankSymbol?: string;
  startState: string;
  haltStates: ReadonlySet<string>;
  transitions: Readonly<Record<string, Readonly<Record<string, TuringRule>>>>;
  maxSteps?: number;
}): { halted: boolean; finalState: string; steps: number; tapeOutput: string } {
  const blank = input.blankSymbol ?? '_';
  const maxSteps = Math.max(1, Math.min(4096, input.maxSteps ?? 1024));
  const tape = new Map<number, string>();
  for (let i = 0; i < input.initialTape.length; i += 1) {
    tape.set(i, input.initialTape[i]!);
  }
  let head = 0;
  let state = input.startState;
  let steps = 0;

  while (steps < maxSteps && !input.haltStates.has(state)) {
    const sym = tape.get(head) ?? blank;
    const rule = input.transitions[state]?.[sym];
    if (!rule) break;
    tape.set(head, rule.write);
    if (rule.move === 'L') head -= 1;
    else if (rule.move === 'R') head += 1;
    state = rule.nextState;
    steps += 1;
  }

  const keys = Array.from(tape.keys()).sort((a, b) => a - b);
  const tapeOutput = keys.map((k) => tape.get(k) ?? blank).join('').replace(new RegExp(`^${blank}+|${blank}+$`, 'g'), '');
  return {
    halted: input.haltStates.has(state),
    finalState: state,
    steps,
    tapeOutput,
  };
}

/** Standard Hamming(7,4) encoding and 1-bit syndrome correction. Bits order [p1, p2, d1, p3, d2, d3, d4]. */
export function hamming74Encode(dataNibble: number): number | null {
  if (!Number.isSafeInteger(dataNibble) || dataNibble < 0 || dataNibble > 15) return null;
  const d1 = (dataNibble >> 3) & 1;
  const d2 = (dataNibble >> 2) & 1;
  const d3 = (dataNibble >> 1) & 1;
  const d4 = dataNibble & 1;
  const p1 = d1 ^ d2 ^ d4;
  const p2 = d1 ^ d3 ^ d4;
  const p3 = d2 ^ d3 ^ d4;
  return (p1 << 6) | (p2 << 5) | (d1 << 4) | (p3 << 3) | (d2 << 2) | (d3 << 1) | d4;
}

export function hamming74Decode(codeword7: number): {
  dataNibble: number;
  errorBitPosition1Based: number;
  correctedCodeword: number;
} | null {
  if (!Number.isSafeInteger(codeword7) || codeword7 < 0 || codeword7 > 127) return null;
  const b = [
    (codeword7 >> 6) & 1, // pos 1 (p1)
    (codeword7 >> 5) & 1, // pos 2 (p2)
    (codeword7 >> 4) & 1, // pos 3 (d1)
    (codeword7 >> 3) & 1, // pos 4 (p3)
    (codeword7 >> 2) & 1, // pos 5 (d2)
    (codeword7 >> 1) & 1, // pos 6 (d3)
    codeword7 & 1,        // pos 7 (d4)
  ];
  const s1 = b[0]! ^ b[2]! ^ b[4]! ^ b[6]!;
  const s2 = b[1]! ^ b[2]! ^ b[5]! ^ b[6]!;
  const s3 = b[3]! ^ b[4]! ^ b[5]! ^ b[6]!;
  const syndrome = (s3 << 2) | (s2 << 1) | s1;
  if (syndrome > 0 && syndrome <= 7) {
    b[syndrome - 1] = b[syndrome - 1]! ^ 1;
  }
  const correctedCodeword =
    (b[0]! << 6) | (b[1]! << 5) | (b[2]! << 4) | (b[3]! << 3) | (b[4]! << 2) | (b[5]! << 1) | b[6]!;
  const dataNibble = (b[2]! << 3) | (b[4]! << 2) | (b[5]! << 1) | b[6]!;
  return { dataNibble, errorBitPosition1Based: syndrome, correctedCodeword };
}

// ---------------------------------------------------------------------------
// 7B. Bounded Quantum Computing Statevector Simulator (1..6 Qubits)
// ---------------------------------------------------------------------------

export class QuantumCircuitSimulator {
  readonly numQubits: number;
  readonly state: Complex[];

  constructor(numQubits: number) {
    if (!Number.isSafeInteger(numQubits) || numQubits < 1 || numQubits > 6) {
      throw new RangeError('QUBIT_COUNT_OUT_OF_RANGE');
    }
    this.numQubits = numQubits;
    this.state = Array.from({ length: 1 << numQubits }, (_, i) => (i === 0 ? complex(1, 0) : complex(0, 0)));
  }

  private applySingleGate(target: number, m00: Complex, m01: Complex, m10: Complex, m11: Complex): void {
    if (!Number.isSafeInteger(target) || target < 0 || target >= this.numQubits) return;
    const bit = 1 << target;
    for (let i = 0; i < this.state.length; i += 1) {
      if ((i & bit) !== 0) continue;
      const a = this.state[i]!;
      const b = this.state[i | bit]!;
      this.state[i] = complexAdd(complexMul(m00, a), complexMul(m01, b));
      this.state[i | bit] = complexAdd(complexMul(m10, a), complexMul(m11, b));
    }
  }

  h(target: number): this {
    const s = Math.SQRT1_2;
    this.applySingleGate(target, complex(s), complex(s), complex(s), complex(-s));
    return this;
  }

  x(target: number): this {
    this.applySingleGate(target, complex(0), complex(1), complex(1), complex(0));
    return this;
  }

  z(target: number): this {
    this.applySingleGate(target, complex(1), complex(0), complex(0), complex(-1));
    return this;
  }

  cnot(control: number, target: number): this {
    if (
      control === target ||
      !Number.isSafeInteger(control) || control < 0 || control >= this.numQubits ||
      !Number.isSafeInteger(target) || target < 0 || target >= this.numQubits
    ) {
      return this;
    }
    const cBit = 1 << control;
    const tBit = 1 << target;
    for (let i = 0; i < this.state.length; i += 1) {
      if ((i & cBit) !== 0 && (i & tBit) === 0) {
        const j = i | tBit;
        [this.state[i], this.state[j]] = [this.state[j]!, this.state[i]!];
      }
    }
    return this;
  }

  probabilities(): number[] {
    return this.state.map((amp) => amp.re * amp.re + amp.im * amp.im);
  }
}

// ---------------------------------------------------------------------------
// 8. Modern & Interdisciplinary Mathematics
// ---------------------------------------------------------------------------

/** Analytic Number Theory: Riemann zeta Dirichlet series for Re(s) > 1.05. */
export function riemannZetaReal(s: number, terms = 2000): number | null {
  if (!finite(s) || s <= 1.05 || !Number.isSafeInteger(terms) || terms < 1 || terms > 16384) return null;
  let sum = 0;
  for (let n = 1; n <= terms; n += 1) sum += Math.pow(n, -s);
  return sum;
}

/** Arithmetic Geometry: counts affine F_p points on y^2 = x^3 + ax + b mod p (p odd prime <= 4999) + checks Hasse bound. */
export function ellipticCurveFpPointCount(
  a: number,
  b: number,
  p: number,
): { totalPointsWithInfinity: number; hasseSatisfied: boolean } | null {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || !Number.isSafeInteger(p) || p < 3 || p > 4999) {
    return null;
  }
  const disc = (4 * a * a * a + 27 * b * b) % p;
  if (disc === 0) return null; // Singular curve
  let count = 1; // Point at infinity
  const P = BigInt(p);
  const exp = (P - 1n) >> 1n;
  for (let x = 0; x < p; x += 1) {
    const rhs = ((x * x * x + a * x + b) % p + p) % p;
    if (rhs === 0) {
      count += 1;
    } else if (powModBig(BigInt(rhs), exp, P) === 1n) {
      count += 2;
    }
  }
  const trace = Math.abs(count - (p + 1));
  return {
    totalPointsWithInfinity: count,
    hasseSatisfied: trace <= 2 * Math.sqrt(p) + 1e-9,
  };
}

/** Network Science: global average clustering coefficient on undirected adjacency matrix. */
export function graphAverageClusteringCoefficient(adj: readonly (readonly boolean[])[]): number | null {
  const n = adj.length;
  if (n < 1 || n > 128) return null;
  let totalC = 0;
  for (let i = 0; i < n; i += 1) {
    const neighbors: number[] = [];
    for (let j = 0; j < n; j += 1) {
      if (i !== j && adj[i]?.[j]) neighbors.push(j);
    }
    const k = neighbors.length;
    if (k < 2) continue;
    let links = 0;
    for (let a = 0; a < k; a += 1) {
      for (let b = a + 1; b < k; b += 1) {
        if (adj[neighbors[a]!]?.[neighbors[b]!]) links += 1;
      }
    }
    totalC += (2 * links) / (k * (k - 1));
  }
  return totalC / n;
}

/** Social Choice Theory: Condorcet pairwise winner & Borda count aggregation. */
export function analyzeSocialChoiceRankings<T extends string>(
  candidates: readonly T[],
  ballots: readonly (readonly T[])[],
): { condorcetWinner: T | null; bordaWinner: T; bordaScores: Record<string, number> } | null {
  if (candidates.length < 2 || candidates.length > 24 || ballots.length === 0) return null;
  const idxMap = new Map<T, number>();
  candidates.forEach((c, idx) => idxMap.set(c, idx));
  const m = candidates.length;
  const wins: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  const borda = new Array<number>(m).fill(0);

  for (const ballot of ballots) {
    if (ballot.length !== m) return null;
    const seen = new Set<T>(ballot);
    if (seen.size !== m) return null;
    for (let i = 0; i < m; i += 1) {
      const ci = idxMap.get(ballot[i]!);
      if (ci === undefined) return null;
      borda[ci] = borda[ci]! + (m - 1 - i);
      for (let j = i + 1; j < m; j += 1) {
        const cj = idxMap.get(ballot[j]!);
        if (cj === undefined) return null;
        wins[ci]![cj] = wins[ci]![cj]! + 1;
      }
    }
  }

  let condorcetWinner: T | null = null;
  for (let i = 0; i < m; i += 1) {
    let beatsAll = true;
    for (let j = 0; j < m; j += 1) {
      if (i !== j && wins[i]![j]! <= wins[j]![i]!) {
        beatsAll = false;
        break;
      }
    }
    if (beatsAll) {
      condorcetWinner = candidates[i]!;
      break;
    }
  }

  let bestBordaIdx = 0;
  const bordaScores: Record<string, number> = {};
  for (let i = 0; i < m; i += 1) {
    bordaScores[candidates[i]!] = borda[i]!;
    if (borda[i]! > borda[bestBordaIdx]!) bestBordaIdx = i;
  }

  return { condorcetWinner, bordaWinner: candidates[bestBordaIdx]!, bordaScores };
}

/** Mathematical ML: numerically stable softmax & cross-entropy loss. */
export function softmaxCrossEntropy(
  logits: readonly number[],
  targetIndex: number,
): { probabilities: number[]; loss: number } | null {
  if (logits.length === 0 || !Number.isSafeInteger(targetIndex) || targetIndex < 0 || targetIndex >= logits.length) {
    return null;
  }
  if (logits.some((v) => !finite(v))) return null;
  const maxLogit = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - maxLogit));
  const sum = exps.reduce((a, b) => a + b, 0);
  const probabilities = exps.map((e) => e / sum);
  const targetProb = Math.max(1e-15, probabilities[targetIndex]!);
  return { probabilities, loss: -Math.log(targetProb) };
}

export interface MathBranchTaxonomyEntry {
  readonly domainId: number;
  readonly domainName: string;
  readonly subBranches: readonly string[];
  readonly referenceModule: string;
}

export const MUNGIL_MATHEMATICS_TAXONOMY: readonly MathBranchTaxonomyEntry[] = Object.freeze([
  {
    domainId: 1,
    domainName: 'Matematika Dasar & Fondasi',
    subBranches: ['Aritmetika', 'Teori Bilangan', 'Logika Matematika', 'Teori Himpunan', 'Kombinatorika'],
    referenceModule: 'src/engine/math/foundationsAndAlgebra.ts',
  },
  {
    domainId: 2,
    domainName: 'Aljabar',
    subBranches: [
      'Aljabar Elementer',
      'Aljabar Linear',
      'Aljabar Abstrak',
      'Aljabar Homologis',
      'Aljabar Komutatif',
      'Teori Representasi',
      'Teori Kategori',
    ],
    referenceModule: 'src/engine/math/foundationsAndAlgebra.ts',
  },
  {
    domainId: 3,
    domainName: 'Geometri & Topologi',
    subBranches: [
      'Geometri Euklides',
      'Geometri Analitik',
      'Geometri Diferensial',
      'Geometri Aljabar',
      'Geometri Non-Euklides',
      'Geometri Projektif',
      'Geometri Fraktal',
      'Topologi Umum',
      'Topologi Diferensial',
      'Geometri Komputasional',
    ],
    referenceModule: 'src/engine/math/geometryAndAnalysis.ts',
  },
  {
    domainId: 4,
    domainName: 'Analisis',
    subBranches: [
      'Kalkulus',
      'Analisis Riil',
      'Analisis Kompleks',
      'Analisis Fungsional',
      'Teori Ukuran',
      'Analisis Harmonik',
      'Analisis Numerik',
      'Persamaan Diferensial Biasa (ODE)',
      'Persamaan Diferensial Parsial (PDE)',
      'Sistem Dinamik & Teori Kekacauan',
      'Teori Aproksimasi',
    ],
    referenceModule: 'src/engine/math/geometryAndAnalysis.ts',
  },
  {
    domainId: 5,
    domainName: 'Probabilitas & Statistika',
    subBranches: [
      'Teori Probabilitas',
      'Statistika Deskriptif',
      'Statistika Inferensial',
      'Statistika Bayesian',
      'Analisis Multivariat',
      'Proses Stokastik',
      'Teori Antrean',
      'Teori Informasi',
    ],
    referenceModule: 'src/engine/math/probabilityAndApplied.ts',
  },
  {
    domainId: 6,
    domainName: 'Matematika Terapan',
    subBranches: [
      'Matematika Keuangan',
      'Biomatematika',
      'Fisika Matematis',
      'Riset Operasi',
      'Optimasi',
      'Teori Kontrol',
      'Teori Permainan',
      'Teori Graf',
      'Matematika Komputasional',
      'Kriptografi Matematis',
    ],
    referenceModule: 'src/engine/math/probabilityAndApplied.ts',
  },
  {
    domainId: 7,
    domainName: 'Matematika Diskrit & Komputer',
    subBranches: [
      'Matematika Diskrit',
      'Teori Komputabilitas',
      'Teori Automata & Bahasa Formal',
      'Teori Pengkodean',
      'Komputasi Kuantum',
    ],
    referenceModule: 'src/engine/math/discreteAndModern.ts',
  },
  {
    domainId: 8,
    domainName: 'Cabang Modern & Interdisipliner',
    subBranches: [
      'Topologi Aljabar',
      'Geometri Aritmetika',
      'Teori Bilangan Analitik',
      'Matematika Keuangan Kuantitatif',
      'Pembelajaran Mesin & Data Science Matematis',
      'Sains Jaringan',
      'Teori Pilihan Sosial',
      'Etnomatematika & Sejarah-Filosofi Fondasi',
    ],
    referenceModule: 'src/engine/math/discreteAndModern.ts',
  },
]);
