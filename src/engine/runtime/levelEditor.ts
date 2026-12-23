/**
 * Mungil Engine V7 — Visual Scene/Map/Level Tilemap Editor & Live Runtime Binder.
 *
 * Built directly on canonical `Tilemap2D` / `TileLayer2D` (`./tilemap2d.ts`) and
 * `createPhysicsConfig` (`../engineCore.ts`).
 * - Provides immutable tile painting, rectangle fill, bounded flood fill, layer toggling,
 *   presets, and capped Undo/Redo history (32 snapshots).
 * - Merges painted horizontal runs into bounded runtime `zones` (<= 48 zones for low-RAM mobile budget)
 *   and synchronizes live simulation world state cleanly without touching player or enemies.
 */

import { createPhysicsConfig } from '../engineCore.ts';
import { clamp } from './core.ts';
import type { EntityPhysicsConfig, PhysicsPresetId } from '../types.ts';
import type { TileLayer2D, Tilemap2D } from './tilemap2d.ts';

export const DEFAULT_LEVEL_COLS = 24;
export const DEFAULT_LEVEL_ROWS = 14;
export const DEFAULT_LEVEL_TILE_WIDTH = 40;
export const DEFAULT_LEVEL_TILE_HEIGHT = 38;
export const MAX_LEVEL_HISTORY_STEPS = 32;
export const MAX_BOUND_RUNTIME_ZONES = 48;
export const MAX_FLOOD_FILL_CELLS = 1024;

export type LevelLayerId = 'solid' | 'oneway' | 'hazard';
export type LevelPresetId = 'courtyard' | 'gauntlet' | 'arena' | 'empty';

export interface LevelTileBrush {
  readonly id: number;
  readonly name: string;
  readonly shortLabel: string;
  readonly defaultLayer: LevelLayerId;
  readonly physicsPreset: PhysicsPresetId;
  readonly swatchClass: string;
}

export const LEVEL_TILE_BRUSHES: readonly LevelTileBrush[] = Object.freeze([
  {
    id: 0,
    name: 'Eraser',
    shortLabel: 'Erase',
    defaultLayer: 'solid',
    physicsPreset: 'Default',
    swatchClass: 'bg-slate-900/70 border-slate-600',
  },
  {
    id: 1,
    name: 'Sanctum Stone',
    shortLabel: 'Stone',
    defaultLayer: 'solid',
    physicsPreset: 'Heavy',
    swatchClass: 'bg-emerald-600 border-emerald-400',
  },
  {
    id: 2,
    name: 'Moss Ledge',
    shortLabel: 'Ledge',
    defaultLayer: 'oneway',
    physicsPreset: 'Default',
    swatchClass: 'bg-cyan-600 border-cyan-400',
  },
  {
    id: 3,
    name: 'Ember Hazard',
    shortLabel: 'Hazard',
    defaultLayer: 'hazard',
    physicsPreset: 'Bouncy',
    swatchClass: 'bg-rose-600 border-rose-400',
  },
  {
    id: 4,
    name: 'Frost Slipway',
    shortLabel: 'Ice',
    defaultLayer: 'solid',
    physicsPreset: 'Slippery',
    swatchClass: 'bg-sky-500 border-sky-300',
  },
]);

export interface RuntimeBoundZone {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  physics: EntityPhysicsConfig;
}

export interface LevelRuntimeBindResult {
  readonly boundZones: RuntimeBoundZone[];
  readonly solidRuns: number;
  readonly oneWayRuns: number;
  readonly hazardRuns: number;
  readonly truncated: boolean;
}

export interface LevelTilemapSummary {
  readonly cols: number;
  readonly rows: number;
  readonly solidTiles: number;
  readonly oneWayTiles: number;
  readonly hazardTiles: number;
  readonly totalPaintedTiles: number;
}

export interface LevelEditorHistory {
  readonly past: readonly Tilemap2D[];
  readonly present: Tilemap2D;
  readonly future: readonly Tilemap2D[];
}

function createEmptyLayer(id: LevelLayerId, cols: number, rows: number): TileLayer2D {
  return {
    id,
    tiles: new Array<number>(cols * rows).fill(0),
    visible: true,
    opacity: 1,
    collidable: id === 'solid',
    oneWay: id === 'oneway',
    hazard: id === 'hazard',
  };
}

export function createPresetLevelTilemap(preset: LevelPresetId = 'courtyard'): Tilemap2D {
  const cols = DEFAULT_LEVEL_COLS;
  const rows = DEFAULT_LEVEL_ROWS;
  const solid = new Array<number>(cols * rows).fill(0);
  const oneway = new Array<number>(cols * rows).fill(0);
  const hazard = new Array<number>(cols * rows).fill(0);

  const set = (arr: number[], col: number, row: number, id: number) => {
    if (col >= 0 && col < cols && row >= 0 && row < rows) {
      arr[row * cols + col] = id;
    }
  };

  if (preset === 'courtyard') {
    // Border stone pillars + central frost slipway + elevated moss ledges + ember pit
    for (let c = 2; c <= 6; c += 1) set(solid, c, 10, 1);
    for (let c = 17; c <= 21; c += 1) set(solid, c, 10, 1);
    for (let c = 9; c <= 14; c += 1) set(solid, c, 8, 4);
    for (let c = 5; c <= 8; c += 1) set(oneway, c, 5, 2);
    for (let c = 15; c <= 18; c += 1) set(oneway, c, 5, 2);
    for (let c = 10; c <= 13; c += 1) set(hazard, c, 12, 3);
  } else if (preset === 'gauntlet') {
    // Stepping ledges over hazard lanes with ice center bridge
    for (let c = 1; c <= 4; c += 1) set(solid, c, 11, 1);
    for (let c = 7; c <= 10; c += 1) set(oneway, c, 9, 2);
    for (let c = 12; c <= 15; c += 1) set(solid, c, 7, 4);
    for (let c = 18; c <= 22; c += 1) set(solid, c, 9, 1);
    for (let c = 5; c <= 17; c += 1) set(hazard, c, 12, 3);
  } else if (preset === 'arena') {
    // Symmetric boss arena with 4 corner stone blocks and 2 mid-air ledges
    for (let c = 3; c <= 5; c += 1) {
      set(solid, c, 4, 1);
      set(solid, c, 10, 1);
    }
    for (let c = 18; c <= 20; c += 1) {
      set(solid, c, 4, 1);
      set(solid, c, 10, 1);
    }
    for (let c = 9; c <= 14; c += 1) set(oneway, c, 6, 2);
    set(hazard, 11, 11, 3);
    set(hazard, 12, 11, 3);
  }

  return {
    width: cols,
    height: rows,
    tileWidth: DEFAULT_LEVEL_TILE_WIDTH,
    tileHeight: DEFAULT_LEVEL_TILE_HEIGHT,
    atlasColumns: 4,
    atlasRows: 4,
    layers: [
      { id: 'solid', tiles: solid, visible: true, opacity: 1, collidable: true, oneWay: false, hazard: false },
      { id: 'oneway', tiles: oneway, visible: true, opacity: 1, collidable: false, oneWay: true, hazard: false },
      { id: 'hazard', tiles: hazard, visible: true, opacity: 1, collidable: false, oneWay: false, hazard: true },
    ],
  };
}

export function cloneTilemap(map: Tilemap2D): Tilemap2D {
  return {
    width: map.width,
    height: map.height,
    tileWidth: map.tileWidth,
    tileHeight: map.tileHeight,
    atlasColumns: map.atlasColumns,
    atlasRows: map.atlasRows,
    layers: map.layers.map((layer) => ({
      ...layer,
      tiles: [...layer.tiles],
    })),
  };
}

/**
 * Normalizes and validates an untrusted Tilemap2D (e.g. from imported/persisted `MungilProjectDocument`).
 * Enforces strict dimension, layer count, and tile ID bounds.
 */
export function validateAndNormalizeTilemap(raw: unknown): Tilemap2D | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const width = Number(rec.width);
  const height = Number(rec.height);
  const tileWidth = Number(rec.tileWidth);
  const tileHeight = Number(rec.tileHeight);
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 4 ||
    width > 64 ||
    height < 4 ||
    height > 64 ||
    width * height > 2048 ||
    !Number.isInteger(tileWidth) ||
    !Number.isInteger(tileHeight) ||
    tileWidth < 8 ||
    tileWidth > 128 ||
    tileHeight < 8 ||
    tileHeight > 128
  ) {
    return null;
  }

  if (!Array.isArray(rec.layers) || rec.layers.length === 0 || rec.layers.length > 8) {
    return null;
  }

  const expectedCells = width * height;
  const layers: TileLayer2D[] = [];
  for (let i = 0; i < rec.layers.length; i += 1) {
    const rawLayer = rec.layers[i];
    if (!rawLayer || typeof rawLayer !== 'object' || Array.isArray(rawLayer)) return null;
    const lRec = rawLayer as Record<string, unknown>;
    if (!Array.isArray(lRec.tiles) || lRec.tiles.length !== expectedCells) return null;
    const id = typeof lRec.id === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(lRec.id) ? lRec.id : `layer_${i}`;
    const tiles = new Array<number>(expectedCells);
    for (let c = 0; c < expectedCells; c += 1) {
      const v = Number(lRec.tiles[c]);
      tiles[c] = Number.isInteger(v) && v >= 0 && v <= 64 ? v : 0;
    }
    layers.push({
      id,
      tiles,
      visible: typeof lRec.visible === 'boolean' ? lRec.visible : true,
      opacity: typeof lRec.opacity === 'number' && Number.isFinite(lRec.opacity)
        ? Math.max(0, Math.min(1, lRec.opacity))
        : 1,
      collidable: Boolean(lRec.collidable),
      oneWay: Boolean(lRec.oneWay),
      hazard: Boolean(lRec.hazard),
    });
  }

  return {
    width,
    height,
    tileWidth,
    tileHeight,
    atlasColumns:
      Number.isInteger(Number(rec.atlasColumns)) && Number(rec.atlasColumns) >= 1
        ? Math.min(32, Number(rec.atlasColumns))
        : 4,
    atlasRows:
      Number.isInteger(Number(rec.atlasRows)) && Number(rec.atlasRows) >= 1
        ? Math.min(32, Number(rec.atlasRows))
        : 4,
    layers,
  };
}

export function paintTileCell(
  map: Tilemap2D,
  layerId: LevelLayerId,
  col: number,
  row: number,
  tileId: number
): Tilemap2D {
  if (col < 0 || col >= map.width || row < 0 || row >= map.height) return map;
  const safeTileId = Number.isInteger(tileId) && tileId >= 0 && tileId <= 64 ? tileId : 0;
  const idx = row * map.width + col;

  const targetLayer = map.layers.find((l) => l.id === layerId);
  if (!targetLayer) {
    const cloned = cloneTilemap(map);
    const created = createEmptyLayer(layerId, map.width, map.height);
    const mutable = [...created.tiles];
    mutable[idx] = safeTileId;
    return {
      ...cloned,
      layers: [...cloned.layers, { ...created, tiles: mutable }],
    };
  }
  if (targetLayer.tiles[idx] === safeTileId) return map;

  return {
    ...map,
    layers: map.layers.map((layer) => {
      if (layer.id !== layerId) return layer;
      const nextTiles = [...layer.tiles];
      nextTiles[idx] = safeTileId;
      return { ...layer, tiles: nextTiles };
    }),
  };
}

export function fillTileRect(
  map: Tilemap2D,
  layerId: LevelLayerId,
  c0: number,
  r0: number,
  c1: number,
  r1: number,
  tileId: number
): Tilemap2D {
  const minC = Math.max(0, Math.min(c0, c1));
  const maxC = Math.min(map.width - 1, Math.max(c0, c1));
  const minR = Math.max(0, Math.min(r0, r1));
  const maxR = Math.min(map.height - 1, Math.max(r0, r1));
  if (minC > maxC || minR > maxR) return map;

  const safeTileId = Number.isInteger(tileId) && tileId >= 0 && tileId <= 64 ? tileId : 0;
  return {
    ...map,
    layers: map.layers.map((layer) => {
      if (layer.id !== layerId) return layer;
      const nextTiles = [...layer.tiles];
      for (let r = minR; r <= maxR; r += 1) {
        for (let c = minC; c <= maxC; c += 1) {
          nextTiles[r * map.width + c] = safeTileId;
        }
      }
      return { ...layer, tiles: nextTiles };
    }),
  };
}

export function floodFillTiles(
  map: Tilemap2D,
  layerId: LevelLayerId,
  startCol: number,
  startRow: number,
  replacementTileId: number
): Tilemap2D {
  if (startCol < 0 || startCol >= map.width || startRow < 0 || startRow >= map.height) return map;
  const layer = map.layers.find((l) => l.id === layerId);
  if (!layer) return map;

  const safeTileId = Number.isInteger(replacementTileId) && replacementTileId >= 0 && replacementTileId <= 64
    ? replacementTileId
    : 0;
  const startIdx = startRow * map.width + startCol;
  const targetVal = layer.tiles[startIdx] ?? 0;
  if (targetVal === safeTileId) return map;

  const nextTiles = [...layer.tiles];
  const visited = new Uint8Array(map.width * map.height);
  const queue: number[] = [startIdx];
  visited[startIdx] = 1;
  let filled = 0;

  while (queue.length > 0 && filled < MAX_FLOOD_FILL_CELLS) {
    const idx = queue.shift()!;
    if (nextTiles[idx] !== targetVal) continue;
    nextTiles[idx] = safeTileId;
    filled += 1;

    const col = idx % map.width;
    const row = (idx - col) / map.width;
    const neighbors = [
      col > 0 ? idx - 1 : -1,
      col + 1 < map.width ? idx + 1 : -1,
      row > 0 ? idx - map.width : -1,
      row + 1 < map.height ? idx + map.width : -1,
    ];
    for (const n of neighbors) {
      if (n >= 0 && !visited[n] && nextTiles[n] === targetVal) {
        visited[n] = 1;
        queue.push(n);
      }
    }
  }

  return {
    ...map,
    layers: map.layers.map((l) => (l.id === layerId ? { ...l, tiles: nextTiles } : l)),
  };
}

export function toggleLayerVisibility(map: Tilemap2D, layerId: LevelLayerId): Tilemap2D {
  return {
    ...map,
    layers: map.layers.map((layer) =>
      layer.id === layerId ? { ...layer, visible: layer.visible === false ? true : false } : layer
    ),
  };
}

export interface TilePatternStamp {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly number[];
}

export const MAX_BRUSH_RADIUS = 4;
export const MAX_STAMP_SPAN = 12;

/**
 * Paints a bounded square/circular brush stroke (radius 0..4) with optional horizontal symmetry.
 */
export function paintBrushStroke(
  map: Tilemap2D,
  layerId: LevelLayerId,
  col: number,
  row: number,
  tileId: number,
  radius = 0,
  opts: { shape?: 'square' | 'circle'; mirrorX?: boolean } = {}
): Tilemap2D {
  const safeRadius = clamp(Math.floor(radius), 0, MAX_BRUSH_RADIUS);
  const safeTileId = Number.isInteger(tileId) && tileId >= 0 && tileId <= 64 ? tileId : 0;
  const layer = map.layers.find((l) => l.id === layerId);
  if (!layer) return paintTileCell(map, layerId, col, row, safeTileId);

  const shape = opts.shape ?? 'square';
  const mirrorX = Boolean(opts.mirrorX);
  let changed = false;
  const nextTiles = [...layer.tiles];

  const stampCell = (c: number, r: number) => {
    if (c < 0 || c >= map.width || r < 0 || r >= map.height) return;
    const idx = r * map.width + c;
    if (nextTiles[idx] !== safeTileId) {
      nextTiles[idx] = safeTileId;
      changed = true;
    }
  };

  for (let dr = -safeRadius; dr <= safeRadius; dr += 1) {
    for (let dc = -safeRadius; dc <= safeRadius; dc += 1) {
      if (shape === 'circle' && dc * dc + dr * dr > safeRadius * safeRadius + 0.25) continue;
      const tc = col + dc;
      const tr = row + dr;
      stampCell(tc, tr);
      if (mirrorX) {
        stampCell(map.width - 1 - tc, tr);
      }
    }
  }

  if (!changed) return map;
  return {
    ...map,
    layers: map.layers.map((l) => (l.id === layerId ? { ...l, tiles: nextTiles } : l)),
  };
}

/**
 * Paints a continuous Bresenham line between two grid cells using an optional brush radius.
 */
export function paintTileLine(
  map: Tilemap2D,
  layerId: LevelLayerId,
  c0: number,
  r0: number,
  c1: number,
  r1: number,
  tileId: number,
  radius = 0,
  mirrorX = false
): Tilemap2D {
  let x0 = Math.round(c0);
  let y0 = Math.round(r0);
  const x1 = Math.round(c1);
  const y1 = Math.round(r1);
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let current = map;
  let guard = (map.width + map.height) * 4;

  while (guard-- > 0) {
    current = paintBrushStroke(current, layerId, x0, y0, tileId, radius, { mirrorX });
    if (x0 === x1 && y0 === y1) break;
    const e2 = err << 1;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
  return current;
}

/**
 * Copies a bounded rectangular region from a layer into a reusable stamp pattern.
 */
export function extractTileStamp(
  map: Tilemap2D,
  layerId: LevelLayerId,
  c0: number,
  r0: number,
  c1: number,
  r1: number
): TilePatternStamp | null {
  const layer = map.layers.find((l) => l.id === layerId);
  if (!layer) return null;
  const minC = Math.max(0, Math.min(c0, c1));
  const maxC = Math.min(map.width - 1, Math.max(c0, c1));
  const minR = Math.max(0, Math.min(r0, r1));
  const maxR = Math.min(map.height - 1, Math.max(r0, r1));
  if (minC > maxC || minR > maxR) return null;

  const width = Math.min(MAX_STAMP_SPAN, maxC - minC + 1);
  const height = Math.min(MAX_STAMP_SPAN, maxR - minR + 1);
  const tiles = new Array<number>(width * height);
  for (let r = 0; r < height; r += 1) {
    for (let c = 0; c < width; c += 1) {
      tiles[r * width + c] = layer.tiles[(minR + r) * map.width + (minC + c)] ?? 0;
    }
  }
  return { width, height, tiles };
}

/**
 * Stamps a copied pattern onto a target layer with optional skip-empty transparency.
 */
export function stampTilePattern(
  map: Tilemap2D,
  layerId: LevelLayerId,
  dstCol: number,
  dstRow: number,
  stamp: TilePatternStamp,
  skipEmpty = true
): Tilemap2D {
  const layer = map.layers.find((l) => l.id === layerId);
  if (!layer || stamp.width <= 0 || stamp.height <= 0) return map;
  const nextTiles = [...layer.tiles];
  let changed = false;

  for (let r = 0; r < stamp.height; r += 1) {
    const tr = dstRow + r;
    if (tr < 0 || tr >= map.height) continue;
    for (let c = 0; c < stamp.width; c += 1) {
      const tc = dstCol + c;
      if (tc < 0 || tc >= map.width) continue;
      const val = stamp.tiles[r * stamp.width + c] ?? 0;
      if (skipEmpty && val === 0) continue;
      const safeVal = Number.isInteger(val) && val >= 0 && val <= 64 ? val : 0;
      const idx = tr * map.width + tc;
      if (nextTiles[idx] !== safeVal) {
        nextTiles[idx] = safeVal;
        changed = true;
      }
    }
  }

  if (!changed) return map;
  return {
    ...map,
    layers: map.layers.map((l) => (l.id === layerId ? { ...l, tiles: nextTiles } : l)),
  };
}

export function createLevelHistory(initial: Tilemap2D): LevelEditorHistory {
  return {
    past: [],
    present: cloneTilemap(initial),
    future: [],
  };
}

export function pushLevelHistory(history: LevelEditorHistory, next: Tilemap2D): LevelEditorHistory {
  if (next === history.present) return history;
  const nextPast = [...history.past, history.present].slice(-MAX_LEVEL_HISTORY_STEPS);
  return {
    past: nextPast,
    present: next,
    future: [],
  };
}

export function applyHistoryEdit(
  history: LevelEditorHistory,
  editFn: (current: Tilemap2D) => Tilemap2D
): LevelEditorHistory {
  const next = editFn(history.present);
  return pushLevelHistory(history, next);
}

export function undoLevelHistory(history: LevelEditorHistory): LevelEditorHistory {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1]!;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, MAX_LEVEL_HISTORY_STEPS),
  };
}

export function redoLevelHistory(history: LevelEditorHistory): LevelEditorHistory {
  if (history.future.length === 0) return history;
  const next = history.future[0]!;
  return {
    past: [...history.past, history.present].slice(-MAX_LEVEL_HISTORY_STEPS),
    present: next,
    future: history.future.slice(1),
  };
}

export function summarizeLevelTilemap(map: Tilemap2D): LevelTilemapSummary {
  let solidTiles = 0;
  let oneWayTiles = 0;
  let hazardTiles = 0;
  for (const layer of map.layers) {
    if (layer.visible === false) continue;
    let count = 0;
    for (let i = 0; i < layer.tiles.length; i += 1) {
      if ((layer.tiles[i] ?? 0) > 0) count += 1;
    }
    if (layer.hazard || layer.id === 'hazard') hazardTiles += count;
    else if (layer.oneWay || layer.id === 'oneway') oneWayTiles += count;
    else solidTiles += count;
  }
  return {
    cols: map.width,
    rows: map.height,
    solidTiles,
    oneWayTiles,
    hazardTiles,
    totalPaintedTiles: solidTiles + oneWayTiles + hazardTiles,
  };
}

/**
 * Compiles contiguous horizontal tile runs from visible `Tilemap2D` layers into
 * bounded `RuntimeBoundZone[]` (<= 48 zones) and applies them directly onto the
 * live simulation world without disturbing player or enemy state.
 */
export function compileTilemapToRuntimeZones(map: Tilemap2D): LevelRuntimeBindResult {
  const boundZones: RuntimeBoundZone[] = [];
  let solidRuns = 0;
  let oneWayRuns = 0;
  let hazardRuns = 0;
  let truncated = false;

  for (const layer of map.layers) {
    if (layer.visible === false) continue;
    const isHazard = Boolean(layer.hazard || layer.id === 'hazard');
    const isOneWay = Boolean(layer.oneWay || layer.id === 'oneway');

    for (let row = 0; row < map.height; row += 1) {
      let col = 0;
      while (col < map.width) {
        const tileId = layer.tiles[row * map.width + col] ?? 0;
        if (tileId <= 0) {
          col += 1;
          continue;
        }
        const startCol = col;
        while (col < map.width && (layer.tiles[row * map.width + col] ?? 0) === tileId) {
          col += 1;
        }
        const spanCols = col - startCol;

        if (boundZones.length >= MAX_BOUND_RUNTIME_ZONES) {
          truncated = true;
          continue;
        }

        const w = spanCols * map.tileWidth;
        const h = map.tileHeight;
        const x = startCol * map.tileWidth + w / 2;
        const y = row * map.tileHeight + h / 2;

        let preset: PhysicsPresetId = 'Heavy';
        let label = 'Stone Wall';
        if (isHazard) {
          preset = 'Bouncy';
          label = 'Ember Hazard';
          hazardRuns += 1;
        } else if (isOneWay) {
          preset = 'Default';
          label = 'Moss Ledge';
          oneWayRuns += 1;
        } else if (tileId === 4) {
          preset = 'Slippery';
          label = 'Frost Slipway';
          solidRuns += 1;
        } else {
          solidRuns += 1;
        }

        boundZones.push({
          id: `tile_${layer.id}_r${row}_c${startCol}`,
          name: `${label} (${startCol},${row})`,
          x,
          y,
          w,
          h,
          physics: createPhysicsConfig(preset, 'aabb', {
            width: w,
            height: h,
            isTrigger: isHazard || preset === 'Slippery',
          }),
        });
      }
    }
  }

  return {
    boundZones,
    solidRuns,
    oneWayRuns,
    hazardRuns,
    truncated,
  };
}

export function bindLevelTilemapToWorld<TWorld extends { zones: RuntimeBoundZone[]; lastEventText: string }>(
  map: Tilemap2D,
  world: TWorld
): LevelRuntimeBindResult {
  const compiled = compileTilemapToRuntimeZones(map);
  world.zones = compiled.boundZones.map((z) => ({
    ...z,
    physics: { ...z.physics },
  }));
  world.lastEventText = `Bound tilemap (${compiled.boundZones.length} zones: ${compiled.solidRuns} solid, ${compiled.oneWayRuns} ledge, ${compiled.hazardRuns} hazard).`;
  return compiled;
}
