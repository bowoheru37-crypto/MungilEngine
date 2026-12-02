/**
 * Mungil Engine V7 — Zero-GC Typed-Array Uniform Grid Broadphase.
 * Replaces heap-allocating Map<number, number[]> buckets with Int32Array head/next linked lists
 * and stamp deduplication so mobile devices (Itel A70) execute broadphase queries with 0 allocations.
 */

export interface UniformGridConfig {
  width: number;
  height: number;
  cellSize: number;
  maxEntities: number;
  maxNodeLinks?: number;
}

export class UniformSpatialGrid {
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  readonly maxEntities: number;
  readonly maxNodeLinks: number;

  private readonly cellHeads: Int32Array;
  private readonly nodeEntity: Int32Array;
  private readonly nodeNext: Int32Array;
  private readonly seenStamp: Int32Array;
  private nodeCount = 0;
  private queryStamp = 1;

  constructor(config: UniformGridConfig) {
    if (!Number.isFinite(config.cellSize) || config.cellSize < 8) {
      throw new RangeError('cellSize must be >= 8');
    }
    if (!Number.isInteger(config.maxEntities) || config.maxEntities <= 0 || config.maxEntities > 8192) {
      throw new RangeError('maxEntities must be between 1 and 8192');
    }
    this.cellSize = config.cellSize;
    this.cols = Math.max(1, Math.min(256, Math.ceil(Math.max(1, config.width) / this.cellSize)));
    this.rows = Math.max(1, Math.min(256, Math.ceil(Math.max(1, config.height) / this.cellSize)));
    this.maxEntities = config.maxEntities;
    this.maxNodeLinks = Math.max(this.maxEntities, config.maxNodeLinks ?? this.maxEntities * 4);

    this.cellHeads = new Int32Array(this.cols * this.rows);
    this.nodeEntity = new Int32Array(this.maxNodeLinks);
    this.nodeNext = new Int32Array(this.maxNodeLinks);
    this.seenStamp = new Int32Array(this.maxEntities);
    this.clear();
  }

  clear(): void {
    this.cellHeads.fill(-1);
    this.nodeCount = 0;
  }

  insertAabb(entityId: number, minX: number, minY: number, maxX: number, maxY: number): boolean {
    if (!Number.isInteger(entityId) || entityId < 0 || entityId >= this.maxEntities) return false;
    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
      return false;
    }
    const loX = Math.min(minX, maxX);
    const hiX = Math.max(minX, maxX);
    const loY = Math.min(minY, maxY);
    const hiY = Math.max(minY, maxY);

    const c0 = Math.max(0, Math.min(this.cols - 1, Math.floor(loX / this.cellSize)));
    const c1 = Math.max(0, Math.min(this.cols - 1, Math.floor(hiX / this.cellSize)));
    const r0 = Math.max(0, Math.min(this.rows - 1, Math.floor(loY / this.cellSize)));
    const r1 = Math.max(0, Math.min(this.rows - 1, Math.floor(hiY / this.cellSize)));

    let inserted = false;
    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * this.cols;
      for (let c = c0; c <= c1; c++) {
        if (this.nodeCount >= this.maxNodeLinks) {
          return inserted;
        }
        const cellIdx = rowOffset + c;
        const linkIdx = this.nodeCount;
        this.nodeCount += 1;
        this.nodeEntity[linkIdx] = entityId;
        this.nodeNext[linkIdx] = this.cellHeads[cellIdx];
        this.cellHeads[cellIdx] = linkIdx;
        inserted = true;
      }
    }
    return inserted;
  }

  /**
   * Populates caller-provided `out` array (cleared via `out.length = 0`) with unique entity IDs
   * overlapping the queried AABB cells. Zero allocations per query.
   */
  queryAabb(minX: number, minY: number, maxX: number, maxY: number, out: number[]): number {
    out.length = 0;
    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
      return 0;
    }
    const loX = Math.min(minX, maxX);
    const hiX = Math.max(minX, maxX);
    const loY = Math.min(minY, maxY);
    const hiY = Math.max(minY, maxY);

    const c0 = Math.max(0, Math.min(this.cols - 1, Math.floor(loX / this.cellSize)));
    const c1 = Math.max(0, Math.min(this.cols - 1, Math.floor(hiX / this.cellSize)));
    const r0 = Math.max(0, Math.min(this.rows - 1, Math.floor(loY / this.cellSize)));
    const r1 = Math.max(0, Math.min(this.rows - 1, Math.floor(hiY / this.cellSize)));

    this.queryStamp += 1;
    if (this.queryStamp >= 0x7fffffff) {
      this.seenStamp.fill(0);
      this.queryStamp = 1;
    }
    const stamp = this.queryStamp;

    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * this.cols;
      for (let c = c0; c <= c1; c++) {
        let link = this.cellHeads[rowOffset + c];
        while (link !== -1) {
          const id = this.nodeEntity[link];
          if (this.seenStamp[id] !== stamp) {
            this.seenStamp[id] = stamp;
            out.push(id);
          }
          link = this.nodeNext[link];
        }
      }
    }
    return out.length;
  }

  getStats(): { cols: number; rows: number; usedLinks: number; maxNodeLinks: number } {
    return {
      cols: this.cols,
      rows: this.rows,
      usedLinks: this.nodeCount,
      maxNodeLinks: this.maxNodeLinks,
    };
  }
}
