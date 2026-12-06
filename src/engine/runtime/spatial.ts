/**
 * Zero-GC Uniform Spatial Grid for O(1) broadphase collision & proximity queries.
 * Backed entirely by pre-allocated Int32Arrays (no per-frame heap allocations).
 */

export interface UniformGridConfig {
  width: number;
  height: number;
  cellSize: number;
  maxEntities: number;
  maxNodeLinks?: number;
}

export class UniformSpatialGrid {
  readonly width: number;
  readonly height: number;
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
  readonly maxEntities: number;
  readonly maxNodeLinks: number;

  private readonly cellHead: Int32Array;
  private readonly nodeEntity: Int32Array;
  private readonly nodeNext: Int32Array;
  private readonly queryStamps: Int32Array;
  private readonly internalScratch: number[] = [];
  private linkCount = 0;
  private queryEpoch = 1;

  constructor(config: UniformGridConfig) {
    this.width = Number.isFinite(config.width) && config.width > 0 ? config.width : 960;
    this.height = Number.isFinite(config.height) && config.height > 0 ? config.height : 540;
    this.cellSize = Number.isFinite(config.cellSize) && config.cellSize >= 8 ? config.cellSize : 64;
    this.cols = Math.max(1, Math.ceil(this.width / this.cellSize));
    this.rows = Math.max(1, Math.ceil(this.height / this.cellSize));
    this.maxEntities = Math.max(1, Math.floor(config.maxEntities));
    this.maxNodeLinks = Math.max(
      this.maxEntities * 4,
      Math.floor(config.maxNodeLinks ?? this.maxEntities * 16)
    );

    this.cellHead = new Int32Array(this.cols * this.rows);
    this.cellHead.fill(-1);
    this.nodeEntity = new Int32Array(this.maxNodeLinks);
    this.nodeNext = new Int32Array(this.maxNodeLinks);
    this.queryStamps = new Int32Array(this.maxEntities);
  }

  clear(): void {
    this.cellHead.fill(-1);
    this.linkCount = 0;
  }

  private clampCol(x: number): number {
    const col = Math.floor(x / this.cellSize);
    return col < 0 ? 0 : col >= this.cols ? this.cols - 1 : col;
  }

  private clampRow(y: number): number {
    const row = Math.floor(y / this.cellSize);
    return row < 0 ? 0 : row >= this.rows ? this.rows - 1 : row;
  }

  insertAabb(entityId: number, minX: number, minY: number, maxX: number, maxY: number): boolean {
    if (
      !Number.isInteger(entityId) ||
      entityId < 0 ||
      entityId >= this.maxEntities ||
      !Number.isFinite(minX) ||
      !Number.isFinite(minY) ||
      !Number.isFinite(maxX) ||
      !Number.isFinite(maxY)
    ) {
      return false;
    }

    const loX = minX <= maxX ? minX : maxX;
    const hiX = minX <= maxX ? maxX : minX;
    const loY = minY <= maxY ? minY : maxY;
    const hiY = minY <= maxY ? maxY : minY;

    const c0 = this.clampCol(loX);
    const c1 = this.clampCol(hiX);
    const r0 = this.clampRow(loY);
    const r1 = this.clampRow(hiY);

    const needed = (c1 - c0 + 1) * (r1 - r0 + 1);
    if (this.linkCount + needed > this.maxNodeLinks) {
      return false;
    }

    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * this.cols;
      for (let c = c0; c <= c1; c++) {
        const cellIdx = rowOffset + c;
        const linkIdx = this.linkCount++;
        this.nodeEntity[linkIdx] = entityId;
        this.nodeNext[linkIdx] = this.cellHead[cellIdx]!;
        this.cellHead[cellIdx] = linkIdx;
      }
    }

    return true;
  }

  queryAabb(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    outScratch: number[] = this.internalScratch
  ): number {
    if (
      !Number.isFinite(minX) ||
      !Number.isFinite(minY) ||
      !Number.isFinite(maxX) ||
      !Number.isFinite(maxY)
    ) {
      return 0;
    }

    const loX = minX <= maxX ? minX : maxX;
    const hiX = minX <= maxX ? maxX : minX;
    const loY = minY <= maxY ? minY : maxY;
    const hiY = minY <= maxY ? maxY : minY;

    this.queryEpoch += 1;
    if (this.queryEpoch >= 0x7ffffff0) {
      this.queryStamps.fill(0);
      this.queryEpoch = 1;
    }
    const epoch = this.queryEpoch;

    const c0 = this.clampCol(loX);
    const c1 = this.clampCol(hiX);
    const r0 = this.clampRow(loY);
    const r1 = this.clampRow(hiY);

    let count = 0;
    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * this.cols;
      for (let c = c0; c <= c1; c++) {
        let linkIdx = this.cellHead[rowOffset + c]!;
        while (linkIdx !== -1) {
          const eid = this.nodeEntity[linkIdx]!;
          if (this.queryStamps[eid] !== epoch) {
            this.queryStamps[eid] = epoch;
            outScratch[count++] = eid;
          }
          linkIdx = this.nodeNext[linkIdx]!;
        }
      }
    }
    return count;
  }
}
