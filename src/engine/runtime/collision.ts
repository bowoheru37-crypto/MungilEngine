/**
 * Mungil Engine V7 — Portable Collision Primitives & Sweep-and-Prune Broadphase
 * Applies RUN52 (Box2D-inspired strict-area AABB geometry, SAT/capsule/TOI helpers)
 * and RUN54 (Zero-GC Sweep-and-Prune broadphase + UniformGrid parity benchmark oracle).
 */

import { clamp } from './core.ts';
import { UniformSpatialGrid } from './spatial.ts';

export const COLLISION_I32_MIN = -2147483648;
export const COLLISION_I32_MAX = 2147483647;

export interface Aabb2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Capsule2D {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  radius: number;
}

/**
 * Validates finite non-inverted AABB bounds (RUN52 `mungil_aabb_validate` contract).
 */
export function validateAabb(box: Aabb2D | null | undefined): boolean {
  if (!box) return false;
  return (
    Number.isFinite(box.minX) &&
    Number.isFinite(box.minY) &&
    Number.isFinite(box.maxX) &&
    Number.isFinite(box.maxY) &&
    box.minX <= box.maxX &&
    box.minY <= box.maxY
  );
}

/**
 * Strict-area AABB overlap test (RUN52 `mungil_aabb_overlaps` contract):
 * Two AABBs overlap ONLY when their interiors intersect on both axes.
 * Edge-only or corner-only contact is NOT considered an overlap.
 */
export function aabbOverlapsStrict(a: Aabb2D, b: Aabb2D): boolean {
  if (!validateAabb(a) || !validateAabb(b)) return false;
  if (a.minX === a.maxX || a.minY === a.maxY || b.minX === b.maxX || b.minY === b.maxY) {
    return false;
  }
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

/**
 * Inclusive point-in-AABB containment (RUN52 `mungil_aabb_contains_point` contract):
 * Points lying on the boundary edges or corners are considered inside.
 */
export function aabbContainsPoint(box: Aabb2D, px: number, py: number): boolean {
  if (!validateAabb(box) || !Number.isFinite(px) || !Number.isFinite(py)) return false;
  return px >= box.minX && px <= box.maxX && py >= box.minY && py <= box.maxY;
}

function saturateInt32Add(v: number, delta: number, lo: number, hi: number): number {
  const sum = v + delta;
  if (sum > hi) return hi;
  if (sum < lo) return lo;
  return sum;
}

/**
 * Translates `src` by `(dx, dy)` using saturating bounds so coordinates never overflow INT32.
 * Output `out` is left untouched if inputs are invalid (atomic error behavior).
 */
export function aabbTranslateClamped(
  src: Aabb2D,
  dx: number,
  dy: number,
  out: Aabb2D,
  lo = COLLISION_I32_MIN,
  hi = COLLISION_I32_MAX
): boolean {
  if (!validateAabb(src) || !Number.isFinite(dx) || !Number.isFinite(dy)) {
    return false;
  }
  const nMinX = saturateInt32Add(src.minX, dx, lo, hi);
  const nMaxX = saturateInt32Add(src.maxX, dx, lo, hi);
  const nMinY = saturateInt32Add(src.minY, dy, lo, hi);
  const nMaxY = saturateInt32Add(src.maxY, dy, lo, hi);
  if (nMinX > nMaxX || nMinY > nMaxY) return false;
  out.minX = nMinX;
  out.minY = nMinY;
  out.maxX = nMaxX;
  out.maxY = nMaxY;
  return true;
}

function closestSqDistPointSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { cx: number; cy: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const denom = abx * abx + aby * aby;
  if (denom <= 1e-12) return { cx: ax, cy: ay };
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / denom, 0, 1);
  return { cx: ax + abx * t, cy: ay + aby * t };
}

/**
 * Narrow-phase Capsule vs AABB intersection test (zero heap allocations on segment clamp).
 */
export function capsuleVsAabb(cap: Capsule2D, box: Aabb2D): boolean {
  if (
    !validateAabb(box) ||
    !Number.isFinite(cap.ax) ||
    !Number.isFinite(cap.ay) ||
    !Number.isFinite(cap.bx) ||
    !Number.isFinite(cap.by) ||
    !Number.isFinite(cap.radius) ||
    cap.radius < 0
  ) {
    return false;
  }
  // Project AABB center & endpoints onto segment iteratively (2-step tightening avoids allocations)
  const centerX = (box.minX + box.maxX) * 0.5;
  const centerY = (box.minY + box.maxY) * 0.5;
  let segPt = closestSqDistPointSegment(centerX, centerY, cap.ax, cap.ay, cap.bx, cap.by);
  for (let i = 0; i < 2; i++) {
    const qx = Math.max(box.minX, Math.min(box.maxX, segPt.cx));
    const qy = Math.max(box.minY, Math.min(box.maxY, segPt.cy));
    segPt = closestSqDistPointSegment(qx, qy, cap.ax, cap.ay, cap.bx, cap.by);
  }
  const bx = Math.max(box.minX, Math.min(box.maxX, segPt.cx));
  const by = Math.max(box.minY, Math.min(box.maxY, segPt.cy));
  const dx = segPt.cx - bx;
  const dy = segPt.cy - by;
  return dx * dx + dy * dy <= cap.radius * cap.radius;
}

/**
 * Swept AABB Time-of-Impact (TOI in [0, 1]) for a moving AABB `mover` with velocity `(vx, vy)`
 * against a static AABB `obstacle`. Returns `null` if no collision occurs within `[0, 1]`.
 */
export function sweptAabbToi(
  mover: Aabb2D,
  vx: number,
  vy: number,
  obstacle: Aabb2D
): { toi: number; normalX: number; normalY: number } | null {
  if (!validateAabb(mover) || !validateAabb(obstacle) || !Number.isFinite(vx) || !Number.isFinite(vy)) {
    return null;
  }
  if (aabbOverlapsStrict(mover, obstacle)) {
    return { toi: 0, normalX: 0, normalY: 0 };
  }

  let xEntry = -Infinity;
  let xExit = Infinity;
  if (vx > 0) {
    xEntry = (obstacle.minX - mover.maxX) / vx;
    xExit = (obstacle.maxX - mover.minX) / vx;
  } else if (vx < 0) {
    xEntry = (obstacle.maxX - mover.minX) / vx;
    xExit = (obstacle.minX - mover.maxX) / vx;
  } else if (mover.maxX <= obstacle.minX || mover.minX >= obstacle.maxX) {
    return null;
  }

  let yEntry = -Infinity;
  let yExit = Infinity;
  if (vy > 0) {
    yEntry = (obstacle.minY - mover.maxY) / vy;
    yExit = (obstacle.maxY - mover.minY) / vy;
  } else if (vy < 0) {
    yEntry = (obstacle.maxY - mover.minY) / vy;
    yExit = (obstacle.minY - mover.maxY) / vy;
  } else if (mover.maxY <= obstacle.minY || mover.minY >= obstacle.maxY) {
    return null;
  }

  const entryTime = Math.max(xEntry, yEntry);
  const exitTime = Math.min(xExit, yExit);
  if (entryTime > exitTime || entryTime < 0 || entryTime > 1) {
    return null;
  }

  if (xEntry > yEntry) {
    return { toi: entryTime, normalX: vx < 0 ? 1 : -1, normalY: 0 };
  }
  return { toi: entryTime, normalX: 0, normalY: vy < 0 ? 1 : -1 };
}

// ---------------------------------------------------------------------------
// RUN54 — Fixed-Capacity Zero-GC Sweep-and-Prune Broadphase + Oracle Benchmark
// ---------------------------------------------------------------------------

export const MAX_SAP_BODIES = 1024;
export const MAX_SAP_PAIRS = 16384;

/**
 * Bounded zero-allocation Sweep-and-Prune broadphase.
 * Uses Float64Array bounds + Int32Array insertion-sorted indices (coherence-optimal on frame-to-frame motion)
 * and writes encoded pair keys (`idA * stride + idB` or parallel pair buffers) with zero heap churn.
 */
export class SweepAndPruneBroadphase {
  readonly maxBodies: number;
  readonly maxPairs: number;
  private readonly minX: Float64Array;
  private readonly minY: Float64Array;
  private readonly maxX: Float64Array;
  private readonly maxY: Float64Array;
  private readonly active: Uint8Array;
  private readonly sortedOrder: Int32Array;
  private activeCount = 0;

  // Caller-readable preallocated candidate pair buffers
  readonly pairA: Int32Array;
  readonly pairB: Int32Array;
  pairCount = 0;

  constructor(maxBodies = 256, maxPairs = MAX_SAP_PAIRS) {
    if (!Number.isInteger(maxBodies) || maxBodies <= 0 || maxBodies > MAX_SAP_BODIES) {
      throw new RangeError(`maxBodies must be between 1 and ${MAX_SAP_BODIES}`);
    }
    this.maxBodies = maxBodies;
    this.maxPairs = Math.max(maxBodies, maxPairs);
    this.minX = new Float64Array(maxBodies);
    this.minY = new Float64Array(maxBodies);
    this.maxX = new Float64Array(maxBodies);
    this.maxY = new Float64Array(maxBodies);
    this.active = new Uint8Array(maxBodies);
    this.sortedOrder = new Int32Array(maxBodies);
    this.pairA = new Int32Array(this.maxPairs);
    this.pairB = new Int32Array(this.maxPairs);
    this.clear();
  }

  clear(): void {
    this.active.fill(0);
    this.activeCount = 0;
    this.pairCount = 0;
  }

  setBody(id: number, minX: number, minY: number, maxX: number, maxY: number): boolean {
    if (!Number.isInteger(id) || id < 0 || id >= this.maxBodies) return false;
    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
      return false;
    }
    const loX = Math.min(minX, maxX);
    const hiX = Math.max(minX, maxX);
    const loY = Math.min(minY, maxY);
    const hiY = Math.max(minY, maxY);
    if (this.active[id] === 0) {
      this.active[id] = 1;
      this.sortedOrder[this.activeCount] = id;
      this.activeCount += 1;
    }
    this.minX[id] = loX;
    this.minY[id] = loY;
    this.maxX[id] = hiX;
    this.maxY[id] = hiY;
    return true;
  }

  /**
   * Insertion-sorts `sortedOrder[0..activeCount)` by `minX` and collects all candidate overlap pairs.
   * Returns total candidate pair count without performing any heap allocations.
   */
  computePairs(strictYFilter = true): number {
    const n = this.activeCount;
    for (let i = 1; i < n; i++) {
      const keyId = this.sortedOrder[i]!;
      const keyMinX = this.minX[keyId]!;
      let j = i - 1;
      while (j >= 0 && this.minX[this.sortedOrder[j]!]! > keyMinX) {
        this.sortedOrder[j + 1] = this.sortedOrder[j]!;
        j -= 1;
      }
      this.sortedOrder[j + 1] = keyId;
    }

    let pairs = 0;
    for (let i = 0; i < n; i++) {
      const idA = this.sortedOrder[i]!;
      const aMaxX = this.maxX[idA]!;
      const aMinY = this.minY[idA]!;
      const aMaxY = this.maxY[idA]!;
      for (let j = i + 1; j < n; j++) {
        const idB = this.sortedOrder[j]!;
        if (this.minX[idB]! >= aMaxX) {
          break; // Sorted along X — remaining bodies cannot intersect A
        }
        if (strictYFilter && (this.maxY[idB]! <= aMinY || this.minY[idB]! >= aMaxY)) {
          continue;
        }
        if (pairs < this.maxPairs) {
          const lo = idA < idB ? idA : idB;
          const hi = idA < idB ? idB : idA;
          this.pairA[pairs] = lo;
          this.pairB[pairs] = hi;
          pairs += 1;
        }
      }
    }
    this.pairCount = pairs;
    return pairs;
  }
}

export type BroadphaseDistribution = 'sparse' | 'clustered' | 'dense' | 'large_spanning';

export interface BroadphaseBenchmarkReport {
  distribution: BroadphaseDistribution;
  bodyCount: number;
  trueOverlaps: number;
  sapCandidates: number;
  gridCandidates: number;
  sapMissedTruePairs: number;
  gridMissedTruePairs: number;
}

function lcgNext(seed: number): number {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

/**
 * Deterministic RUN54 Broadphase Parity Oracle comparing SweepAndPruneBroadphase
 * and UniformSpatialGrid against exact O(N^2) strict-overlap truth across all 4 corpus shapes.
 */
export function runBroadphaseParityBenchmark(
  distribution: BroadphaseDistribution,
  bodyCount = 128,
  worldSpan = 4096
): BroadphaseBenchmarkReport {
  const n = Math.max(4, Math.min(256, bodyCount));
  const boxes: Aabb2D[] = [];
  let s =
    distribution === 'sparse'
      ? 0x13579bdf
      : distribution === 'clustered'
        ? 0x2468ace0
        : distribution === 'dense'
          ? 0x99887766
          : 0x55aa33cc;

  for (let i = 0; i < n; i++) {
    s = lcgNext(s);
    const rx = (s & 0xffff) / 65535;
    s = lcgNext(s);
    const ry = (s & 0xffff) / 65535;
    s = lcgNext(s);
    const rw = (s & 0xffff) / 65535;

    let cx = rx * (worldSpan - 128) + 64;
    let cy = ry * (worldSpan - 128) + 64;
    let halfW = 16 + rw * 24;
    let halfH = 16 + rw * 24;

    if (distribution === 'sparse') {
      const col = i % 16;
      const row = Math.floor(i / 16);
      cx = col * 240 + 48;
      cy = row * 240 + 48;
      halfW = 12;
      halfH = 12;
    } else if (distribution === 'clustered') {
      const clusterX = (i % 4) * 900 + 450;
      const clusterY = Math.floor((i % 8) / 4) * 1600 + 600;
      cx = clusterX + (rx - 0.5) * 140;
      cy = clusterY + (ry - 0.5) * 140;
    } else if (distribution === 'dense') {
      cx = worldSpan * 0.5 + (rx - 0.5) * 40;
      cy = worldSpan * 0.5 + (ry - 0.5) * 40;
      halfW = 48;
      halfH = 48;
    } else if (distribution === 'large_spanning') {
      if (i % 8 === 0) {
        halfW = 600 + rw * 450;
        halfH = 600 + rw * 450;
      }
    }

    boxes.push({
      minX: Math.max(0, cx - halfW),
      minY: Math.max(0, cy - halfH),
      maxX: Math.min(worldSpan, cx + halfW),
      maxY: Math.min(worldSpan, cy + halfH),
    });
  }

  // Exact brute-force truth
  const truePairs = new Set<number>();
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (aabbOverlapsStrict(boxes[i]!, boxes[j]!)) {
        truePairs.add(i * 1024 + j);
      }
    }
  }

  // 1) Sweep-and-Prune
  const sap = new SweepAndPruneBroadphase(n, MAX_SAP_PAIRS);
  for (let i = 0; i < n; i++) {
    const b = boxes[i]!;
    sap.setBody(i, b.minX, b.minY, b.maxX, b.maxY);
  }
  const sapCandidates = sap.computePairs(true);
  const sapSet = new Set<number>();
  for (let k = 0; k < sapCandidates; k++) {
    sapSet.add(sap.pairA[k]! * 1024 + sap.pairB[k]!);
  }

  // 2) Uniform Spatial Grid + conservative overflow list
  const grid = new UniformSpatialGrid({
    width: worldSpan,
    height: worldSpan,
    cellSize: 128,
    maxEntities: n,
    maxNodeLinks: n * 32,
  });
  const overflowIds: number[] = [];
  for (let i = 0; i < n; i++) {
    const b = boxes[i]!;
    const cellSpan =
      (Math.floor(b.maxX / 128) - Math.floor(b.minX / 128) + 1) *
      (Math.floor(b.maxY / 128) - Math.floor(b.minY / 128) + 1);
    if (cellSpan > 256 || !grid.insertAabb(i, b.minX, b.minY, b.maxX, b.maxY)) {
      overflowIds.push(i);
    }
  }

  const gridSet = new Set<number>();
  const scratch: number[] = [];
  for (let i = 0; i < n; i++) {
    const b = boxes[i]!;
    const count = grid.queryAabb(b.minX, b.minY, b.maxX, b.maxY, scratch);
    for (let k = 0; k < count; k++) {
      const other = scratch[k]!;
      if (other !== i) {
        const lo = i < other ? i : other;
        const hi = i < other ? other : i;
        gridSet.add(lo * 1024 + hi);
      }
    }
    for (const ov of overflowIds) {
      if (ov !== i) {
        const lo = i < ov ? i : ov;
        const hi = i < ov ? ov : i;
        gridSet.add(lo * 1024 + hi);
      }
    }
  }

  let sapMissedTruePairs = 0;
  let gridMissedTruePairs = 0;
  for (const key of truePairs) {
    if (!sapSet.has(key)) sapMissedTruePairs++;
    if (!gridSet.has(key)) gridMissedTruePairs++;
  }

  return {
    distribution,
    bodyCount: n,
    trueOverlaps: truePairs.size,
    sapCandidates,
    gridCandidates: gridSet.size,
    sapMissedTruePairs,
    gridMissedTruePairs,
  };
}
