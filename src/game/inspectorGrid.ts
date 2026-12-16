import type { SceneEntityNode } from '../engine/types';

export const GRID_PRESET_SIZES = [8, 16, 32, 64] as const;

export const WORLD_SNAP_BOUNDS = {
  minX: 0,
  maxX: 960,
  minY: 0,
  maxY: 540,
} as const;

export type StageAlignmentAnchor =
  | 'left'
  | 'center-x'
  | 'right'
  | 'top'
  | 'middle-y'
  | 'bottom';

export function normalizeGridSize(gridSize: number): number {
  if (!Number.isFinite(gridSize) || gridSize <= 0) return 16;
  return Math.max(2, Math.min(256, Math.round(gridSize)));
}

export function snapScalarToGrid(
  value: number,
  gridSize: number,
  min: number = WORLD_SNAP_BOUNDS.minX,
  max: number = WORLD_SNAP_BOUNDS.maxX
): number {
  const safeVal = Number.isFinite(value) ? value : min;
  const step = normalizeGridSize(gridSize);
  const snapped = Math.round(safeVal / step) * step;
  return Math.max(min, Math.min(max, snapped));
}

export function snapEntityToGrid(
  entity: SceneEntityNode,
  gridSize: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number } = WORLD_SNAP_BOUNDS
): SceneEntityNode {
  const step = normalizeGridSize(gridSize);
  return {
    ...entity,
    x: snapScalarToGrid(entity.x, step, bounds.minX, bounds.maxX),
    y: snapScalarToGrid(entity.y, step, bounds.minY, bounds.maxY),
  };
}

export function snapAllEntitiesToGrid(
  entities: readonly SceneEntityNode[],
  gridSize: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number } = WORLD_SNAP_BOUNDS
): SceneEntityNode[] {
  return entities.map((entity) => snapEntityToGrid(entity, gridSize, bounds));
}

function getEntityHalfExtent(entity: SceneEntityNode): { hw: number; hh: number } {
  const scale = Number.isFinite(entity.scale) ? Math.max(0.1, entity.scale) : 1;
  if (entity.physics.shape === 'circle') {
    const r = Math.max(6, entity.physics.radius * scale);
    return { hw: r, hh: r };
  }
  return {
    hw: Math.max(4, (entity.physics.width * scale) / 2),
    hh: Math.max(4, (entity.physics.height * scale) / 2),
  };
}

export function alignEntityToStage(
  entity: SceneEntityNode,
  anchor: StageAlignmentAnchor,
  snapGridSize?: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number } = WORLD_SNAP_BOUNDS
): SceneEntityNode {
  const { hw, hh } = getEntityHalfExtent(entity);
  let nextX = entity.x;
  let nextY = entity.y;

  switch (anchor) {
    case 'left':
      nextX = bounds.minX + hw;
      break;
    case 'center-x':
      nextX = (bounds.minX + bounds.maxX) / 2;
      break;
    case 'right':
      nextX = bounds.maxX - hw;
      break;
    case 'top':
      nextY = bounds.minY + hh;
      break;
    case 'middle-y':
      nextY = (bounds.minY + bounds.maxY) / 2;
      break;
    case 'bottom':
      nextY = bounds.maxY - hh;
      break;
  }

  if (snapGridSize && snapGridSize > 0) {
    nextX = snapScalarToGrid(nextX, snapGridSize, bounds.minX, bounds.maxX);
    nextY = snapScalarToGrid(nextY, snapGridSize, bounds.minY, bounds.maxY);
  } else {
    nextX = Math.round(nextX);
    nextY = Math.round(nextY);
  }

  return {
    ...entity,
    x: Math.max(bounds.minX, Math.min(bounds.maxX, nextX)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, nextY)),
  };
}

export function distributeEntitiesHorizontally(
  entities: readonly SceneEntityNode[],
  snapGridSize?: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number } = WORLD_SNAP_BOUNDS
): SceneEntityNode[] {
  if (entities.length <= 2) {
    return snapGridSize ? snapAllEntitiesToGrid(entities, snapGridSize, bounds) : [...entities];
  }
  const margin = 72;
  const usableMin = bounds.minX + margin;
  const usableMax = Math.max(usableMin + 1, bounds.maxX - margin);
  const sortedIds = [...entities]
    .sort((a, b) => a.x - b.x || a.id.localeCompare(b.id))
    .map((e) => e.id);
  const indexById = new Map<string, number>();
  sortedIds.forEach((id, idx) => indexById.set(id, idx));

  const count = entities.length;
  return entities.map((entity) => {
    const rank = indexById.get(entity.id) ?? 0;
    const rawX = usableMin + (rank / Math.max(1, count - 1)) * (usableMax - usableMin);
    const x =
      snapGridSize && snapGridSize > 0
        ? snapScalarToGrid(rawX, snapGridSize, bounds.minX, bounds.maxX)
        : Math.round(rawX);
    return { ...entity, x };
  });
}

export function alignEntitiesToSelectedAxis(
  entities: readonly SceneEntityNode[],
  anchorEntityId: string,
  axis: 'x' | 'y',
  snapGridSize?: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number } = WORLD_SNAP_BOUNDS
): SceneEntityNode[] {
  const anchor = entities.find((e) => e.id === anchorEntityId);
  if (!anchor) return [...entities];
  const rawCoord = axis === 'x' ? anchor.x : anchor.y;
  const targetCoord =
    snapGridSize && snapGridSize > 0
      ? snapScalarToGrid(
          rawCoord,
          snapGridSize,
          axis === 'x' ? bounds.minX : bounds.minY,
          axis === 'x' ? bounds.maxX : bounds.maxY
        )
      : Math.round(rawCoord);

  return entities.map((entity) =>
    axis === 'x' ? { ...entity, x: targetCoord } : { ...entity, y: targetCoord }
  );
}
