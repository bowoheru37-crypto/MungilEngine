/**
 * Bounded deterministic XZ-grid navigation for 3D worlds.
 *
 * This is a navigation-grid pathfinder, not a polygon navmesh generator. World
 * collision remains authoritative; callers provide walkability and consume
 * the returned waypoints from their fixed-step simulation.
 */
export interface GridNavigation3DConfig {
  width: number;
  depth: number;
  cellSize: number;
  originX?: number;
  originZ?: number;
}

export interface GridNavigation3DOptions {
  maxExpandedNodes?: number;
  allowDiagonal?: boolean;
  smoothPath?: boolean;
}

export interface NavigationWaypoint3D {
  x: number;
  z: number;
  cellX: number;
  cellZ: number;
}

export interface GridNavigation3DResult {
  status: 'complete' | 'partial' | 'unreachable' | 'invalid';
  path: NavigationWaypoint3D[];
  expandedNodes: number;
  cost: number;
}

const SQRT2 = Math.SQRT2;
const DIRECTIONS = [
  [0, -1, 1], [1, 0, 1], [0, 1, 1], [-1, 0, 1],
  [1, -1, SQRT2], [1, 1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
] as const;

class MinHeap {
  private readonly nodes: Int32Array;
  private readonly positions: Int32Array;
  private size = 0;
  constructor(capacity: number, private readonly score: (node: number) => number, private readonly tie: (node: number) => number) {
    this.nodes = new Int32Array(capacity);
    this.positions = new Int32Array(capacity);
    this.positions.fill(-1);
  }
  get length(): number { return this.size; }
  has(node: number): boolean { return this.positions[node] !== -1; }
  pushOrDecrease(node: number): void {
    let i = this.positions[node];
    if (i === -1) {
      if (this.size >= this.nodes.length) return;
      i = this.size++;
      this.nodes[i] = node;
      this.positions[node] = i;
    }
    this.up(i);
  }
  pop(): number {
    const result = this.nodes[0]!;
    this.positions[result] = -1;
    this.size--;
    if (this.size > 0) {
      const tail = this.nodes[this.size]!;
      this.nodes[0] = tail;
      this.positions[tail] = 0;
      this.down(0);
    }
    return result;
  }
  private less(a: number, b: number): boolean {
    const sa = this.score(a), sb = this.score(b);
    return sa < sb || (sa === sb && (this.tie(a) < this.tie(b) || (this.tie(a) === this.tie(b) && a < b)));
  }
  private swap(a: number, b: number): void {
    const na = this.nodes[a]!, nb = this.nodes[b]!;
    this.nodes[a] = nb; this.nodes[b] = na;
    this.positions[na] = b; this.positions[nb] = a;
  }
  private up(index: number): void {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(this.nodes[i]!, this.nodes[parent]!)) break;
      this.swap(i, parent); i = parent;
    }
  }
  private down(index: number): void {
    let i = index;
    while (true) {
      const left = i * 2 + 1, right = left + 1;
      let best = i;
      if (left < this.size && this.less(this.nodes[left]!, this.nodes[best]!)) best = left;
      if (right < this.size && this.less(this.nodes[right]!, this.nodes[best]!)) best = right;
      if (best === i) break;
      this.swap(i, best); i = best;
    }
  }
}

export class GridNavigation3D {
  readonly columns: number;
  readonly rows: number;
  readonly cellSize: number;
  readonly originX: number;
  readonly originZ: number;
  readonly width: number;
  readonly depth: number;
  private readonly walkable: Uint8Array;

  constructor(config: GridNavigation3DConfig) {
    if (![config.width, config.depth, config.cellSize].every(Number.isFinite) ||
      config.width <= 0 || config.depth <= 0 || config.cellSize <= 0) {
      throw new RangeError('Navigation dimensions and cellSize must be finite and positive');
    }
    const originX = config.originX ?? 0, originZ = config.originZ ?? 0;
    if (!Number.isFinite(originX) || !Number.isFinite(originZ) ||
      !Number.isFinite(originX + config.width) || !Number.isFinite(originZ + config.depth)) {
      throw new RangeError('Navigation origin must be finite');
    }
    const columns = Math.ceil(config.width / config.cellSize);
    const rows = Math.ceil(config.depth / config.cellSize);
    if (columns > 256 || rows > 256 || columns * rows > 65_536) {
      throw new RangeError('Navigation grid exceeds the 256x256 / 65,536-cell safety bound');
    }
    this.width = config.width; this.depth = config.depth;
    this.cellSize = config.cellSize; this.originX = originX; this.originZ = originZ;
    this.columns = columns; this.rows = rows;
    this.walkable = new Uint8Array(columns * rows);
    this.walkable.fill(1);
  }

  setWalkable(cellX: number, cellZ: number, value: boolean): boolean {
    if (!this.isCellInBounds(cellX, cellZ)) return false;
    this.walkable[this.index(cellX, cellZ)] = value ? 1 : 0;
    return true;
  }

  isWalkable(cellX: number, cellZ: number): boolean {
    return this.isCellInBounds(cellX, cellZ) && this.walkable[this.index(cellX, cellZ)] === 1;
  }

  worldToCell(x: number, z: number): { cellX: number; cellZ: number } | null {
    if (!Number.isFinite(x) || !Number.isFinite(z) || x < this.originX || z < this.originZ ||
      x >= this.originX + this.width || z >= this.originZ + this.depth) return null;
    const cellX = Math.floor((x - this.originX) / this.cellSize);
    const cellZ = Math.floor((z - this.originZ) / this.cellSize);
    return this.isCellInBounds(cellX, cellZ) ? { cellX, cellZ } : null;
  }

  cellToWorld(cellX: number, cellZ: number): NavigationWaypoint3D | null {
    if (!this.isCellInBounds(cellX, cellZ)) return null;
    const localX = cellX * this.cellSize;
    const localZ = cellZ * this.cellSize;
    const cellWidth = Math.min(this.cellSize, this.width - localX);
    const cellDepth = Math.min(this.cellSize, this.depth - localZ);
    return {
      cellX, cellZ,
      x: this.originX + localX + cellWidth * 0.5,
      z: this.originZ + localZ + cellDepth * 0.5,
    };
  }

  findPath(startX: number, startZ: number, goalX: number, goalZ: number, options: GridNavigation3DOptions = {}): GridNavigation3DResult {
    const start = this.worldToCell(startX, startZ), goal = this.worldToCell(goalX, goalZ);
    if (!start || !goal) return { status: 'invalid', path: [], expandedNodes: 0, cost: 0 };
    const startId = this.index(start.cellX, start.cellZ), goalId = this.index(goal.cellX, goal.cellZ);
    if (!this.walkable[startId] || !this.walkable[goalId]) {
      return { status: 'unreachable', path: [], expandedNodes: 0, cost: 0 };
    }
    if (startId === goalId) {
      return { status: 'complete', path: [this.cellToWorld(start.cellX, start.cellZ)!], expandedNodes: 0, cost: 0 };
    }

    const total = this.walkable.length;
    const requestedBudget = options.maxExpandedNodes ?? total;
    if (!Number.isFinite(requestedBudget) || !Number.isInteger(requestedBudget) || requestedBudget <= 0) {
      return { status: 'invalid', path: [], expandedNodes: 0, cost: 0 };
    }
    const maxExpanded = Math.min(total, requestedBudget);
    const diagonal = options.allowDiagonal !== false;
    const gScore = new Float64Array(total); gScore.fill(Number.POSITIVE_INFINITY);
    const fScore = new Float64Array(total); fScore.fill(Number.POSITIVE_INFINITY);
    const parent = new Int32Array(total); parent.fill(-1);
    const closed = new Uint8Array(total);
    const heuristic = (id: number): number => {
      const x = id % this.columns, z = Math.floor(id / this.columns);
      const dx = Math.abs(goal.cellX - x), dz = Math.abs(goal.cellZ - z);
      return diagonal ? Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz) : dx + dz;
    };
    gScore[startId] = 0; fScore[startId] = heuristic(startId);
    const open = new MinHeap(total, (id) => fScore[id]!, heuristic);
    open.pushOrDecrease(startId);
    let expandedNodes = 0, best = startId;
    let bestH = heuristic(startId);
    let found = false;

    while (open.length > 0 && expandedNodes < maxExpanded) {
      const current = open.pop();
      if (closed[current]) continue;
      if (current === goalId) { best = current; found = true; break; }
      closed[current] = 1; expandedNodes++;
      const cx = current % this.columns, cz = Math.floor(current / this.columns);
      const h = heuristic(current);
      if (h < bestH || (h === bestH && gScore[current]! < gScore[best]!)) { best = current; bestH = h; }

      for (let i = 0; i < (diagonal ? 8 : 4); i++) {
        const [dx, dz, moveCost] = DIRECTIONS[i]!;
        const nx = cx + dx, nz = cz + dz;
        if (!this.isWalkable(nx, nz)) continue;
        if (dx !== 0 && dz !== 0 && (!this.isWalkable(cx + dx, cz) || !this.isWalkable(cx, cz + dz))) continue;
        const next = this.index(nx, nz);
        if (closed[next]) continue;
        const tentative = gScore[current]! + moveCost;
        if (tentative + 1e-9 >= gScore[next]!) continue;
        parent[next] = current;
        gScore[next] = tentative;
        const nextH = heuristic(next);
        fScore[next] = tentative + nextH;
        open.pushOrDecrease(next);
        if (nextH < bestH || (nextH === bestH && tentative < gScore[best]!)) {
          best = next;
          bestH = nextH;
        }
      }
    }

    if (!found && best === startId) {
      return { status: 'unreachable', path: [], expandedNodes, cost: 0 };
    }
    const ids: number[] = [];
    let cursor = best;
    while (cursor !== -1 && ids.length <= total) {
      ids.push(cursor);
      if (cursor === startId) break;
      cursor = parent[cursor]!;
    }
    if (ids[ids.length - 1] !== startId) {
      return { status: 'unreachable', path: [], expandedNodes, cost: 0 };
    }
    ids.reverse();
    let waypoints = ids.map((id) => this.cellToWorld(id % this.columns, Math.floor(id / this.columns))!);
    if (options.smoothPath !== false && waypoints.length > 2) waypoints = this.smooth(waypoints);
    return {
      status: found ? 'complete' : 'partial',
      path: waypoints,
      expandedNodes,
      cost: gScore[best]!,
    };
  }

  private smooth(path: NavigationWaypoint3D[]): NavigationWaypoint3D[] {
    const result: NavigationWaypoint3D[] = [path[0]!];
    let anchor = 0;
    while (anchor < path.length - 1) {
      let next = path.length - 1;
      while (next > anchor + 1 && !this.hasLineOfSight(path[anchor]!, path[next]!)) next--;
      result.push(path[next]!);
      anchor = next;
    }
    return result;
  }

  private hasLineOfSight(a: NavigationWaypoint3D, b: NavigationWaypoint3D): boolean {
    let x = a.cellX, z = a.cellZ;
    const dx = Math.abs(b.cellX - x), dz = Math.abs(b.cellZ - z);
    const sx = x < b.cellX ? 1 : -1, sz = z < b.cellZ ? 1 : -1;
    let error = dx - dz;
    while (x !== b.cellX || z !== b.cellZ) {
      const twice = error * 2;
      let nx = x, nz = z;
      if (twice > -dz) { error -= dz; nx += sx; }
      if (twice < dx) { error += dx; nz += sz; }
      if (!this.isWalkable(nx, nz)) return false;
      if (nx !== x && nz !== z && (!this.isWalkable(nx, z) || !this.isWalkable(x, nz))) return false;
      x = nx; z = nz;
    }
    return true;
  }

  private isCellInBounds(x: number, z: number): boolean {
    return Number.isInteger(x) && Number.isInteger(z) && x >= 0 && z >= 0 && x < this.columns && z < this.rows;
  }
  private index(x: number, z: number): number { return z * this.columns + x; }
}
