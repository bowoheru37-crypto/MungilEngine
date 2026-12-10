/**
 * Layer 0.1 World Scale Engine — Origin-Rebased Cell Coordinates.
 * Keeps GPU-facing floats within millimeter precision across 1,000km+ worlds
 * without single-precision float jitter on low-entry Android GPUs (Itel A70).
 */

export const WORLD_CELL_METERS = 1_000;

export type WorldPoint = Readonly<{
  cellX: number;
  cellY: number;
  cellZ: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}>;

export type RelativeWorldPosition = Readonly<{ x: number; y: number; z: number }>;

interface MutableAxisResult {
  cell: number;
  offset: number;
}

/** Writes into caller-owned scratch state, avoiding one tuple allocation per axis. */
function normalizeAxisInto(cell: number, offset: number, output: MutableAxisResult): void {
  if (!Number.isSafeInteger(cell) || !Number.isFinite(offset)) {
    throw new RangeError('INVALID_WORLD_COORDINATE');
  }
  const shift = Math.floor(offset / WORLD_CELL_METERS);
  const nextCell = cell + shift;
  if (!Number.isSafeInteger(nextCell)) {
    throw new RangeError('WORLD_CELL_RANGE_EXCEEDED');
  }
  let local = offset - shift * WORLD_CELL_METERS;
  let finalCell = nextCell;
  if (local >= WORLD_CELL_METERS) {
    local -= WORLD_CELL_METERS;
    finalCell += 1;
  }
  if (local < 0) {
    local += WORLD_CELL_METERS;
    finalCell -= 1;
  }
  if (!Number.isSafeInteger(finalCell) || !Number.isFinite(local) || local < 0 || local >= WORLD_CELL_METERS) {
    throw new RangeError('WORLD_COORDINATE_NORMALIZATION_FAILED');
  }
  output.cell = finalCell;
  output.offset = local;
}

/** Rejects unnormalized or forged coordinates before relative math or rebasing. */
function isValidWorldPoint(point: WorldPoint | null | undefined): point is WorldPoint {
  if (point === null || typeof point !== 'object') return false;
  try {
    return Number.isSafeInteger(point.cellX) &&
      Number.isSafeInteger(point.cellY) &&
      Number.isSafeInteger(point.cellZ) &&
      Number.isFinite(point.offsetX) && point.offsetX >= 0 && point.offsetX < WORLD_CELL_METERS &&
      Number.isFinite(point.offsetY) && point.offsetY >= 0 && point.offsetY < WORLD_CELL_METERS &&
      Number.isFinite(point.offsetZ) && point.offsetZ >= 0 && point.offsetZ < WORLD_CELL_METERS;
  } catch {
    return false;
  }
}

export function worldPointFromMeters(x: number, y: number, z: number): WorldPoint {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    throw new TypeError('WORLD_POSITION_MUST_BE_FINITE');
  }
  const axis: MutableAxisResult = { cell: 0, offset: 0 };
  normalizeAxisInto(0, x, axis);
  const cellX = axis.cell;
  const offsetX = axis.offset;
  normalizeAxisInto(0, y, axis);
  const cellY = axis.cell;
  const offsetY = axis.offset;
  normalizeAxisInto(0, z, axis);
  const cellZ = axis.cell;
  const offsetZ = axis.offset;
  return Object.freeze({ cellX, cellY, cellZ, offsetX, offsetY, offsetZ });
}

export function translateWorldPoint(point: WorldPoint, dx: number, dy: number, dz: number): WorldPoint {
  if (!isValidWorldPoint(point) ||
      !Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) {
    throw new TypeError('INVALID_WORLD_TRANSLATION');
  }
  const axis: MutableAxisResult = { cell: 0, offset: 0 };
  normalizeAxisInto(point.cellX, point.offsetX + dx, axis);
  const cellX = axis.cell;
  const offsetX = axis.offset;
  normalizeAxisInto(point.cellY, point.offsetY + dy, axis);
  const cellY = axis.cell;
  const offsetY = axis.offset;
  normalizeAxisInto(point.cellZ, point.offsetZ + dz, axis);
  const cellZ = axis.cell;
  const offsetZ = axis.offset;
  return Object.freeze({ cellX, cellY, cellZ, offsetX, offsetY, offsetZ });
}

function relativeAxis(
  cellA: number,
  offsetA: number,
  cellB: number,
  offsetB: number,
  maxDistance: number,
  maxCellDelta: number
): number | null {
  const cellDelta = cellA - cellB;
  if (!Number.isSafeInteger(cellDelta) || Math.abs(cellDelta) > maxCellDelta) return null;
  const value = cellDelta * WORLD_CELL_METERS + offsetA - offsetB;
  return Number.isFinite(value) && Math.abs(value) <= maxDistance ? value : null;
}

/**
 * Returns local GPU-safe coordinates relative to origin, or null if invalid or outside maxDistance.
 * Inputs must use canonical cell coordinates with offsets in [0, WORLD_CELL_METERS).
 */
export function relativeWorldPosition(
  point: WorldPoint,
  origin: WorldPoint,
  maxDistance = 1_000_000
): RelativeWorldPosition | null {
  if (!isValidWorldPoint(point) || !isValidWorldPoint(origin) ||
      !Number.isFinite(maxDistance) || maxDistance <= 0) return null;
  const maxCellDelta = Math.ceil(maxDistance / WORLD_CELL_METERS) + 1;
  const x = relativeAxis(point.cellX, point.offsetX, origin.cellX, origin.offsetX, maxDistance, maxCellDelta);
  const y = relativeAxis(point.cellY, point.offsetY, origin.cellY, origin.offsetY, maxDistance, maxCellDelta);
  const z = relativeAxis(point.cellZ, point.offsetZ, origin.cellZ, origin.offsetZ, maxDistance, maxCellDelta);
  return x === null || y === null || z === null ? null : Object.freeze({ x, y, z });
}

/**
 * Re-centers the active rendering origin around focus when distance exceeds thresholdMeters.
 */
export class WorldOriginRebaser {
  private current: WorldPoint;
  readonly thresholdMeters: number;

  constructor(initialOrigin: WorldPoint = worldPointFromMeters(0, 0, 0), thresholdMeters = 500) {
    if (!isValidWorldPoint(initialOrigin)) {
      throw new RangeError('INVALID_REBASE_ORIGIN');
    }
    if (!Number.isFinite(thresholdMeters) || thresholdMeters < 1 || thresholdMeters >= WORLD_CELL_METERS * 100) {
      throw new RangeError('INVALID_REBASE_THRESHOLD');
    }
    this.current = initialOrigin;
    this.thresholdMeters = thresholdMeters;
  }

  get origin(): WorldPoint {
    return this.current;
  }

  update(focus: WorldPoint): boolean {
    if (!isValidWorldPoint(focus)) return false;
    const relative = relativeWorldPosition(focus, this.current, this.thresholdMeters * 2);
    if (!relative) {
      this.current = focus;
      return true;
    }
    if (
      relative.x * relative.x + relative.y * relative.y + relative.z * relative.z >
      this.thresholdMeters * this.thresholdMeters
    ) {
      this.current = focus;
      return true;
    }
    return false;
  }

  toLocal(point: WorldPoint, maxDistance = this.thresholdMeters * 4): RelativeWorldPosition | null {
    return relativeWorldPosition(point, this.current, maxDistance);
  }
}
