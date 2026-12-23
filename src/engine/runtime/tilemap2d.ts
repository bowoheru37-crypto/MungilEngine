/**
 * Bounded Canvas2D tilemap renderer with visible-cell culling, parallax layers,
 * animated tile cycling, world-space tile lookups, and AABB collision sweeps.
 * Tile ID 0 is empty; positive IDs are 1-based atlas cells in row-major order.
 */

import { clampFinite } from './core.ts';
import type { Aabb2D } from './collision.ts';

export interface TileLayer2D {
  id: string;
  tiles: readonly number[];
  visible?: boolean;
  opacity?: number;
  offsetX?: number;
  offsetY?: number;
  parallaxX?: number;
  parallaxY?: number;
  collidable?: boolean;
  oneWay?: boolean;
  hazard?: boolean;
  animatedTiles?: Readonly<Record<number, readonly number[]>>;
  animationPeriodTicks?: number;
}

export interface Tilemap2D {
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  atlasColumns: number;
  atlasRows: number;
  layers: readonly TileLayer2D[];
}

export interface TilemapRenderOptions2D {
  viewportWidth: number;
  viewportHeight: number;
  cameraX?: number;
  cameraY?: number;
  zoom?: number;
  maxCells?: number;
  simulationTick?: number;
}

export interface TilemapRenderMetrics2D {
  drawCalls: number;
  renderedTiles: number;
  skippedTiles: number;
  visibleCells: number;
}

export interface TileHit2D {
  col: number;
  row: number;
  tileId: number;
  rawTileId: number;
  layerId: string;
}

export interface TilemapCollisionResult {
  box: Aabb2D;
  collidedX: boolean;
  collidedY: boolean;
  grounded: boolean;
  hitCeiling: boolean;
  hazardHits: Array<{ col: number; row: number; tileId: number; layerId: string }>;
}

const finite = (n: number | undefined, fallback: number): number =>
  Number.isFinite(n) ? (n as number) : fallback;

function validMap(map: Tilemap2D, maxCells: number): boolean {
  return (
    Number.isSafeInteger(map.width) &&
    Number.isSafeInteger(map.height) &&
    map.width > 0 &&
    map.height > 0 &&
    map.width * map.height <= maxCells &&
    Number.isSafeInteger(map.tileWidth) &&
    Number.isSafeInteger(map.tileHeight) &&
    map.tileWidth > 0 &&
    map.tileHeight > 0 &&
    Number.isSafeInteger(map.atlasColumns) &&
    Number.isSafeInteger(map.atlasRows) &&
    map.atlasColumns > 0 &&
    map.atlasRows > 0 &&
    Array.isArray(map.layers)
  );
}

export function resolveAnimatedTileId(
  layer: TileLayer2D,
  tileId: number,
  simulationTick = 0
): number {
  if (!layer.animatedTiles || !Number.isSafeInteger(tileId) || tileId <= 0) {
    return tileId;
  }
  const sequence = layer.animatedTiles[tileId];
  if (!Array.isArray(sequence) || sequence.length === 0) {
    return tileId;
  }
  const period =
    Number.isFinite(layer.animationPeriodTicks) && (layer.animationPeriodTicks as number) >= 1
      ? Math.floor(layer.animationPeriodTicks as number)
      : 4;
  const safeTick =
    Number.isFinite(simulationTick) && simulationTick > 0 ? Math.floor(simulationTick) : 0;
  const frameIndex = Math.floor(safeTick / period) % sequence.length;
  const candidate = sequence[frameIndex];
  return Number.isSafeInteger(candidate) && (candidate as number) >= 0 ? (candidate as number) : tileId;
}

export function getTileAtWorldPos(
  map: Tilemap2D,
  worldX: number,
  worldY: number,
  layerIndex = 0,
  simulationTick = 0
): TileHit2D | null {
  if (!validMap(map, 1_000_000) || !Number.isFinite(worldX) || !Number.isFinite(worldY)) {
    return null;
  }
  const layer = map.layers[layerIndex];
  if (!layer || !Array.isArray(layer.tiles) || layer.tiles.length !== map.width * map.height) {
    return null;
  }
  const offsetX = finite(layer.offsetX, 0);
  const offsetY = finite(layer.offsetY, 0);
  const col = Math.floor((worldX - offsetX) / map.tileWidth);
  const row = Math.floor((worldY - offsetY) / map.tileHeight);
  if (col < 0 || col >= map.width || row < 0 || row >= map.height) {
    return null;
  }
  const rawTileId = layer.tiles[row * map.width + col] ?? 0;
  const tileId = resolveAnimatedTileId(layer, rawTileId, simulationTick);
  return { col, row, tileId, rawTileId, layerId: layer.id };
}

/**
 * Sweeps an AABB cleanly against collidable/one-way tilemap layers (X first, then Y)
 * and collects overlapping hazard tile hits.
 */
export function resolveAabbVsTilemap(
  map: Tilemap2D,
  box: Aabb2D,
  dx: number,
  dy: number,
  simulationTick = 0
): TilemapCollisionResult {
  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;
  const width = Math.max(0, box.maxX - box.minX);
  const height = Math.max(0, box.maxY - box.minY);
  let cur: Aabb2D = { ...box };

  if (!validMap(map, 1_000_000) || width <= 0 || height <= 0) {
    return {
      box: {
        minX: cur.minX + safeDx,
        minY: cur.minY + safeDy,
        maxX: cur.maxX + safeDx,
        maxY: cur.maxY + safeDy,
      },
      collidedX: false,
      collidedY: false,
      grounded: false,
      hitCeiling: false,
      hazardHits: [],
    };
  }

  const eps = 1e-4;
  let collidedX = false;
  let collidedY = false;
  let grounded = false;
  let hitCeiling = false;

  const overIndices = (minVal: number, maxVal: number, tileSize: number, maxCount: number) => {
    const start = Math.max(0, Math.floor((minVal + eps) / tileSize));
    const end = Math.min(maxCount - 1, Math.floor((maxVal - eps) / tileSize));
    return { start, end };
  };

  // Step 1: Horizontal sweep against solid (non-one-way) collidable layers
  let nextMinX = cur.minX + safeDx;
  let nextMaxX = nextMinX + width;
  if (safeDx !== 0) {
    const rows = overIndices(cur.minY, cur.maxY, map.tileHeight, map.height);
    const cols = overIndices(nextMinX, nextMaxX, map.tileWidth, map.width);
    for (const layer of map.layers) {
      if (
        !layer ||
        layer.visible === false ||
        !layer.collidable ||
        layer.oneWay ||
        layer.tiles.length !== map.width * map.height
      ) {
        continue;
      }
      for (let row = rows.start; row <= rows.end; row += 1) {
        for (let col = cols.start; col <= cols.end; col += 1) {
          const rawId = layer.tiles[row * map.width + col] ?? 0;
          const tileId = resolveAnimatedTileId(layer, rawId, simulationTick);
          if (tileId <= 0) continue;
          const tileLeft = col * map.tileWidth;
          const tileRight = tileLeft + map.tileWidth;
          if (safeDx > 0 && nextMaxX > tileLeft && cur.maxX <= tileLeft + eps + Math.abs(safeDx)) {
            nextMaxX = Math.min(nextMaxX, tileLeft);
            nextMinX = nextMaxX - width;
            collidedX = true;
          } else if (safeDx < 0 && nextMinX < tileRight && cur.minX >= tileRight - eps - Math.abs(safeDx)) {
            nextMinX = Math.max(nextMinX, tileRight);
            nextMaxX = nextMinX + width;
            collidedX = true;
          }
        }
      }
    }
  }
  cur = { minX: nextMinX, minY: cur.minY, maxX: nextMaxX, maxY: cur.maxY };

  // Step 2: Vertical sweep against solid + one-way layers
  let nextMinY = cur.minY + safeDy;
  let nextMaxY = nextMinY + height;
  if (safeDy !== 0) {
    const cols = overIndices(cur.minX, cur.maxX, map.tileWidth, map.width);
    const rows = overIndices(nextMinY, nextMaxY, map.tileHeight, map.height);
    for (const layer of map.layers) {
      if (!layer || layer.visible === false || !layer.collidable || layer.tiles.length !== map.width * map.height) {
        continue;
      }
      for (let row = rows.start; row <= rows.end; row += 1) {
        for (let col = cols.start; col <= cols.end; col += 1) {
          const rawId = layer.tiles[row * map.width + col] ?? 0;
          const tileId = resolveAnimatedTileId(layer, rawId, simulationTick);
          if (tileId <= 0) continue;
          const tileTop = row * map.tileHeight;
          const tileBottom = tileTop + map.tileHeight;

          if (safeDy > 0) {
            // Landing downward onto either solid or one-way tile
            if (layer.oneWay) {
              if (cur.maxY <= tileTop + 0.05 && nextMaxY > tileTop) {
                nextMaxY = Math.min(nextMaxY, tileTop);
                nextMinY = nextMaxY - height;
                collidedY = true;
                grounded = true;
              }
            } else if (nextMaxY > tileTop && cur.maxY <= tileTop + eps + Math.abs(safeDy)) {
              nextMaxY = Math.min(nextMaxY, tileTop);
              nextMinY = nextMaxY - height;
              collidedY = true;
              grounded = true;
            }
          } else if (safeDy < 0 && !layer.oneWay) {
            if (nextMinY < tileBottom && cur.minY >= tileBottom - eps - Math.abs(safeDy)) {
              nextMinY = Math.max(nextMinY, tileBottom);
              nextMaxY = nextMinY + height;
              collidedY = true;
              hitCeiling = true;
            }
          }
        }
      }
    }
  }
  cur = { minX: cur.minX, minY: nextMinY, maxX: cur.maxX, maxY: nextMaxY };

  // Also check grounded resting state if dy === 0
  if (safeDy === 0) {
    const cols = overIndices(cur.minX, cur.maxX, map.tileWidth, map.width);
    const footRow = Math.floor((cur.maxY + 0.5) / map.tileHeight);
    if (footRow >= 0 && footRow < map.height) {
      for (const layer of map.layers) {
        if (!layer || layer.visible === false || !layer.collidable || layer.tiles.length !== map.width * map.height) {
          continue;
        }
        const tileTop = footRow * map.tileHeight;
        if (Math.abs(cur.maxY - tileTop) <= 0.5) {
          for (let col = cols.start; col <= cols.end; col += 1) {
            const tileId = resolveAnimatedTileId(layer, layer.tiles[footRow * map.width + col] ?? 0, simulationTick);
            if (tileId > 0) {
              grounded = true;
              break;
            }
          }
        }
      }
    }
  }

  // Step 3: Collect overlapping hazard tiles along the resolved box & swept envelope
  const hazardHits: Array<{ col: number; row: number; tileId: number; layerId: string }> = [];
  const seenHazards = new Set<string>();
  const hCols = overIndices(Math.min(box.minX, cur.minX), Math.max(box.maxX, cur.maxX), map.tileWidth, map.width);
  const hRows = overIndices(Math.min(box.minY, cur.minY), Math.max(box.maxY, cur.maxY), map.tileHeight, map.height);
  for (const layer of map.layers) {
    if (!layer || layer.visible === false || !layer.hazard || layer.tiles.length !== map.width * map.height) {
      continue;
    }
    for (let row = hRows.start; row <= hRows.end; row += 1) {
      for (let col = hCols.start; col <= hCols.end; col += 1) {
        const tileId = resolveAnimatedTileId(layer, layer.tiles[row * map.width + col] ?? 0, simulationTick);
        if (tileId <= 0) continue;
        const key = `${layer.id}:${col}:${row}:${tileId}`;
        if (!seenHazards.has(key)) {
          seenHazards.add(key);
          hazardHits.push({ col, row, tileId, layerId: layer.id });
        }
      }
    }
  }

  return {
    box: cur,
    collidedX,
    collidedY,
    grounded,
    hitCeiling,
    hazardHits,
  };
}

/**
 * Draws only cells intersecting the viewport. The caller owns image loading and
 * asset provenance; this function accepts an already-validated CanvasImageSource.
 */
export function renderTilemap2D(
  ctx: CanvasRenderingContext2D,
  map: Tilemap2D,
  atlas: CanvasImageSource,
  options: TilemapRenderOptions2D
): TilemapRenderMetrics2D {
  const empty = { drawCalls: 0, renderedTiles: 0, skippedTiles: 0, visibleCells: 0 };
  const maxCells =
    Number.isSafeInteger(options.maxCells) && (options.maxCells as number) > 0
      ? Math.min(options.maxCells as number, 1_000_000)
      : 1_000_000;
  if (!validMap(map, maxCells)) return empty;

  const viewportWidth = Math.max(1, finite(options.viewportWidth, 1));
  const viewportHeight = Math.max(1, finite(options.viewportHeight, 1));
  const zoom = Math.max(0.05, Math.min(8, finite(options.zoom, 1)));
  const cameraX = finite(options.cameraX, 0);
  const cameraY = finite(options.cameraY, 0);
  const simulationTick =
    Number.isSafeInteger(options.simulationTick) && (options.simulationTick as number) >= 0
      ? (options.simulationTick as number)
      : 0;
  const atlasTileCount = map.atlasColumns * map.atlasRows;
  let drawCalls = 0;
  let renderedTiles = 0;
  let skippedTiles = 0;
  let visibleCells = 0;

  for (const layer of map.layers) {
    if (
      !layer ||
      layer.visible === false ||
      !Array.isArray(layer.tiles) ||
      layer.tiles.length !== map.width * map.height
    ) {
      continue;
    }
    const parallaxX = finite(layer.parallaxX, 1);
    const parallaxY = finite(layer.parallaxY, 1);
    const offsetX = finite(layer.offsetX, 0);
    const offsetY = finite(layer.offsetY, 0);
    const worldLeft = cameraX * parallaxX - offsetX;
    const worldTop = cameraY * parallaxY - offsetY;
    const startCol = Math.max(0, Math.floor(worldLeft / map.tileWidth));
    const startRow = Math.max(0, Math.floor(worldTop / map.tileHeight));
    const endCol = Math.min(
      map.width,
      Math.ceil((worldLeft + viewportWidth / zoom) / map.tileWidth)
    );
    const endRow = Math.min(
      map.height,
      Math.ceil((worldTop + viewportHeight / zoom) / map.tileHeight)
    );
    if (endCol <= startCol || endRow <= startRow) continue;

    const opacity = clampFinite(layer.opacity, 0, 1, 1);
    ctx.save();
    ctx.globalAlpha = opacity;
    for (let row = startRow; row < endRow; row++) {
      for (let col = startCol; col < endCol; col++) {
        visibleCells += 1;
        const rawTileId = layer.tiles[row * map.width + col]!;
        const tileId = resolveAnimatedTileId(layer, rawTileId, simulationTick);
        if (!Number.isSafeInteger(tileId) || tileId < 0 || tileId > atlasTileCount) {
          skippedTiles += 1;
          continue;
        }
        if (tileId === 0) continue;
        const atlasIndex = tileId - 1;
        const sx = (atlasIndex % map.atlasColumns) * map.tileWidth;
        const sy = Math.floor(atlasIndex / map.atlasColumns) * map.tileHeight;
        const dx = (col * map.tileWidth + offsetX - cameraX * parallaxX) * zoom;
        const dy = (row * map.tileHeight + offsetY - cameraY * parallaxY) * zoom;
        try {
          ctx.drawImage(
            atlas,
            sx,
            sy,
            map.tileWidth,
            map.tileHeight,
            dx,
            dy,
            map.tileWidth * zoom,
            map.tileHeight * zoom
          );
          drawCalls += 1;
          renderedTiles += 1;
        } catch {
          skippedTiles += 1;
        }
      }
    }
    ctx.restore();
  }

  return { drawCalls, renderedTiles, skippedTiles, visibleCells };
}

export const CARDINAL_MASK_NORTH = 1;
export const CARDINAL_MASK_EAST = 2;
export const CARDINAL_MASK_SOUTH = 4;
export const CARDINAL_MASK_WEST = 8;
export const MAX_TILEMAP_BFS_CELLS = 250_000;

export interface CardinalAutoTileMask {
  bitmask: number;
  north: boolean;
  east: boolean;
  south: boolean;
  west: boolean;
}

export interface TilemapPlayabilityInput {
  width: number;
  height: number;
  walkable: ArrayLike<number>;
  spawnCol: number;
  spawnRow: number;
  goalCol: number;
  goalRow: number;
  hazards?: ArrayLike<number>;
  walkableThreshold?: number;
}

export interface TilemapPlayabilityReport {
  valid: boolean;
  reachable: boolean;
  shortestSteps: number;
  visitedCount: number;
  hazardHitsOnPath: number;
  reason?: string;
}

function isMatchingTileCell(
  grid: ArrayLike<number>,
  width: number,
  height: number,
  col: number,
  row: number,
  matchValue?: number
): boolean {
  if (col < 0 || col >= width || row < 0 || row >= height) return false;
  const val = grid[row * width + col] ?? 0;
  return matchValue === undefined ? val > 0 : val === matchValue;
}

/**
 * Computes the 4-bit cardinal neighbor mask (N=1, E=2, S=4, W=8) with zero heap allocations.
 * When `matchValue` is omitted, any positive tile ID (> 0) counts as connected.
 */
export function computeCardinalAutoTileMaskInt(
  grid: ArrayLike<number>,
  width: number,
  height: number,
  col: number,
  row: number,
  matchValue?: number
): number {
  if (
    !grid ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width * height > 1_000_000 ||
    grid.length < width * height ||
    !Number.isSafeInteger(col) ||
    !Number.isSafeInteger(row) ||
    col < 0 ||
    col >= width ||
    row < 0 ||
    row >= height
  ) {
    return 0;
  }
  if (!isMatchingTileCell(grid, width, height, col, row, matchValue)) {
    return 0;
  }
  let mask = 0;
  if (isMatchingTileCell(grid, width, height, col, row - 1, matchValue)) mask |= CARDINAL_MASK_NORTH;
  if (isMatchingTileCell(grid, width, height, col + 1, row, matchValue)) mask |= CARDINAL_MASK_EAST;
  if (isMatchingTileCell(grid, width, height, col, row + 1, matchValue)) mask |= CARDINAL_MASK_SOUTH;
  if (isMatchingTileCell(grid, width, height, col - 1, row, matchValue)) mask |= CARDINAL_MASK_WEST;
  return mask;
}

export function computeCardinalAutoTileMask(
  grid: ArrayLike<number>,
  width: number,
  height: number,
  col: number,
  row: number,
  matchValue?: number
): CardinalAutoTileMask {
  const bitmask = computeCardinalAutoTileMaskInt(grid, width, height, col, row, matchValue);
  return {
    bitmask,
    north: (bitmask & CARDINAL_MASK_NORTH) !== 0,
    east: (bitmask & CARDINAL_MASK_EAST) !== 0,
    south: (bitmask & CARDINAL_MASK_SOUTH) !== 0,
    west: (bitmask & CARDINAL_MASK_WEST) !== 0,
  };
}

/**
 * Batch-populates 4-bit cardinal masks into caller-owned `Uint8Array`/`Int32Array` storage.
 * Returns the number of cells written, or 0 if dimensions or buffer capacity are invalid.
 */
export function writeCardinalAutoTileMasks(
  grid: ArrayLike<number>,
  width: number,
  height: number,
  out: Uint8Array | Int32Array,
  matchValue?: number
): number {
  if (
    !grid ||
    !out ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width * height > 1_000_000
  ) {
    return 0;
  }
  const total = width * height;
  if (grid.length < total || out.length < total) return 0;

  for (let row = 0; row < height; row += 1) {
    const rowOffset = row * width;
    for (let col = 0; col < width; col += 1) {
      const idx = rowOffset + col;
      const cell = grid[idx] ?? 0;
      const matches = matchValue === undefined ? cell > 0 : cell === matchValue;
      if (!matches) {
        out[idx] = 0;
        continue;
      }
      let mask = 0;
      if (row > 0) {
        const nVal = grid[idx - width] ?? 0;
        if (matchValue === undefined ? nVal > 0 : nVal === matchValue) mask |= CARDINAL_MASK_NORTH;
      }
      if (col + 1 < width) {
        const eVal = grid[idx + 1] ?? 0;
        if (matchValue === undefined ? eVal > 0 : eVal === matchValue) mask |= CARDINAL_MASK_EAST;
      }
      if (row + 1 < height) {
        const sVal = grid[idx + width] ?? 0;
        if (matchValue === undefined ? sVal > 0 : sVal === matchValue) mask |= CARDINAL_MASK_SOUTH;
      }
      if (col > 0) {
        const wVal = grid[idx - 1] ?? 0;
        if (matchValue === undefined ? wVal > 0 : wVal === matchValue) mask |= CARDINAL_MASK_WEST;
      }
      out[idx] = mask;
    }
  }
  return total;
}

/**
 * Bounded flat-TypedArray BFS reachability validator verifying a connected path
 * from spawn to goal and tracking hazard crossings along the shortest path.
 */
export function validateTilemapPlayability(input: TilemapPlayabilityInput): TilemapPlayabilityReport {
  const { width, height, walkable, spawnCol, spawnRow, goalCol, goalRow, hazards } = input;
  const threshold = Number.isFinite(input.walkableThreshold) ? (input.walkableThreshold as number) : 1;

  if (
    !walkable ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return { valid: false, reachable: false, shortestSteps: -1, visitedCount: 0, hazardHitsOnPath: 0, reason: 'INVALID_GRID' };
  }
  const total = width * height;
  if (!Number.isSafeInteger(total) || total > MAX_TILEMAP_BFS_CELLS) {
    return { valid: false, reachable: false, shortestSteps: -1, visitedCount: 0, hazardHitsOnPath: 0, reason: 'GRID_TOO_LARGE' };
  }
  if (walkable.length < total || (hazards !== undefined && hazards.length < total)) {
    return { valid: false, reachable: false, shortestSteps: -1, visitedCount: 0, hazardHitsOnPath: 0, reason: 'GRID_LENGTH_MISMATCH' };
  }
  if (
    !Number.isSafeInteger(spawnCol) ||
    !Number.isSafeInteger(spawnRow) ||
    !Number.isSafeInteger(goalCol) ||
    !Number.isSafeInteger(goalRow) ||
    spawnCol < 0 ||
    spawnCol >= width ||
    spawnRow < 0 ||
    spawnRow >= height ||
    goalCol < 0 ||
    goalCol >= width ||
    goalRow < 0 ||
    goalRow >= height
  ) {
    return { valid: false, reachable: false, shortestSteps: -1, visitedCount: 0, hazardHitsOnPath: 0, reason: 'OUT_OF_BOUNDS_ENDPOINT' };
  }

  const spawnIdx = spawnRow * width + spawnCol;
  const goalIdx = goalRow * width + goalCol;
  if ((walkable[spawnIdx] ?? 0) < threshold) {
    return { valid: true, reachable: false, shortestSteps: -1, visitedCount: 0, hazardHitsOnPath: 0, reason: 'SPAWN_BLOCKED' };
  }
  if ((walkable[goalIdx] ?? 0) < threshold) {
    return { valid: true, reachable: false, shortestSteps: -1, visitedCount: 0, hazardHitsOnPath: 0, reason: 'GOAL_BLOCKED' };
  }

  const dist = new Int32Array(total);
  dist.fill(-1);
  const hazardHits = new Int32Array(total);
  const queue = new Int32Array(total);

  const isHazard = (idx: number): number => (hazards && (hazards[idx] ?? 0) > 0 ? 1 : 0);
  dist[spawnIdx] = 0;
  hazardHits[spawnIdx] = isHazard(spawnIdx);
  let head = 0;
  let tail = 0;
  queue[tail++] = spawnIdx;

  while (head < tail) {
    const idx = queue[head++]!;
    if (idx === goalIdx) {
      return {
        valid: true,
        reachable: true,
        shortestSteps: dist[idx]!,
        visitedCount: tail,
        hazardHitsOnPath: hazardHits[idx]!,
      };
    }
    const col = idx % width;
    const row = (idx - col) / width;
    const nextDist = dist[idx]! + 1;
    const curHazards = hazardHits[idx]!;

    if (row > 0) {
      const nIdx = idx - width;
      if (dist[nIdx] === -1 && (walkable[nIdx] ?? 0) >= threshold) {
        dist[nIdx] = nextDist;
        hazardHits[nIdx] = curHazards + isHazard(nIdx);
        queue[tail++] = nIdx;
      }
    }
    if (col + 1 < width) {
      const eIdx = idx + 1;
      if (dist[eIdx] === -1 && (walkable[eIdx] ?? 0) >= threshold) {
        dist[eIdx] = nextDist;
        hazardHits[eIdx] = curHazards + isHazard(eIdx);
        queue[tail++] = eIdx;
      }
    }
    if (row + 1 < height) {
      const sIdx = idx + width;
      if (dist[sIdx] === -1 && (walkable[sIdx] ?? 0) >= threshold) {
        dist[sIdx] = nextDist;
        hazardHits[sIdx] = curHazards + isHazard(sIdx);
        queue[tail++] = sIdx;
      }
    }
    if (col > 0) {
      const wIdx = idx - 1;
      if (dist[wIdx] === -1 && (walkable[wIdx] ?? 0) >= threshold) {
        dist[wIdx] = nextDist;
        hazardHits[wIdx] = curHazards + isHazard(wIdx);
        queue[tail++] = wIdx;
      }
    }
  }

  return {
    valid: true,
    reachable: false,
    shortestSteps: -1,
    visitedCount: tail,
    hazardHitsOnPath: 0,
    reason: 'GOAL_UNREACHABLE',
  };
}

