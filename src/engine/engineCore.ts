import type { CollisionShapeKind, EntityPhysicsConfig, PhysicsPresetId } from './types.ts';

/**
 * Mungil Engine Core — Itel A70 Hardened Budgets & Deterministic Physics Guards
 */
export const MAX_DRAW_CALLS_ECO = 35;
export const MAX_TRIS_ECO = 44_000;
export const MAX_HEAP_MB_HARD_CAP = 300;
export const EVICT_HEAP_MB_TARGET = 280;
export const TARGET_FPS_ECO = 30;
export const DEFAULT_RENDER_SCALE_ECO = 0.85;

export interface BoundsRect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function validateMoveBounds(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  dt: number,
  maxSpeed: number,
  bounds: BoundsRect
): { x: number; y: number; clamped: boolean } {
  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0.016;
  const safeMaxSpeed = Number.isFinite(maxSpeed) && maxSpeed > 0 ? maxSpeed : 0;
  const maxStep = Math.max(4, safeMaxSpeed * safeDt * 2.2);
  let dx = Number.isFinite(toX - fromX) ? toX - fromX : 0;
  let dy = Number.isFinite(toY - fromY) ? toY - fromY : 0;
  const dist = Math.hypot(dx, dy);
  let clamped = false;
  if (dist > maxStep && dist > 0) {
    const ratio = maxStep / dist;
    dx *= ratio;
    dy *= ratio;
    clamped = true;
  }

  const rawX = (Number.isFinite(fromX) ? fromX : bounds.minX) + dx;
  const rawY = (Number.isFinite(fromY) ? fromY : bounds.minY) + dy;
  const x = Math.max(bounds.minX, Math.min(bounds.maxX, rawX));
  const y = Math.max(bounds.minY, Math.min(bounds.maxY, rawY));
  if (x !== rawX || y !== rawY) clamped = true;
  return { x, y, clamped };
}

export const PHYSICS_PRESETS: Record<
  PhysicsPresetId,
  {
    label: string;
    description: string;
    mass: number;
    restitution: number;
    friction: number;
    gravityScale: number;
    linearDamping: number;
    isTrigger: boolean;
  }
> = {
  Default: {
    label: 'Default',
    description: 'Balanced arcade grounding for heroes & props.',
    mass: 1.0,
    restitution: 0.1,
    friction: 0.55,
    gravityScale: 1.0,
    linearDamping: 0.12,
    isTrigger: false,
  },
  Bouncy: {
    label: 'Bouncy',
    description: 'High restitution elastic rebound for orbs, slimes, and pads.',
    mass: 0.75,
    restitution: 0.92,
    friction: 0.25,
    gravityScale: 0.95,
    linearDamping: 0.03,
    isTrigger: false,
  },
  Heavy: {
    label: 'Heavy',
    description: 'High mass armor/stone body that resists knockback.',
    mass: 5.5,
    restitution: 0.02,
    friction: 0.88,
    gravityScale: 1.45,
    linearDamping: 0.28,
    isTrigger: false,
  },
  Ghost: {
    label: 'Ghost',
    description: 'Zero-gravity trigger volume that passes through solid geometry.',
    mass: 0.1,
    restitution: 0.0,
    friction: 0.0,
    gravityScale: 0.0,
    linearDamping: 0.05,
    isTrigger: true,
  },
  Slippery: {
    label: 'Slippery',
    description: 'Ultra-low friction ice/oil glide with preserved momentum.',
    mass: 1.0,
    restitution: 0.18,
    friction: 0.03,
    gravityScale: 1.0,
    linearDamping: 0.01,
    isTrigger: false,
  },
};

export function createPhysicsConfig(
  preset: PhysicsPresetId = 'Default',
  shape: CollisionShapeKind = 'aabb',
  overrides: Partial<EntityPhysicsConfig> = {}
): EntityPhysicsConfig {
  const base = PHYSICS_PRESETS[preset] ?? PHYSICS_PRESETS.Default;
  return {
    preset,
    shape,
    width: overrides.width ?? 32,
    height: overrides.height ?? 32,
    radius: overrides.radius ?? 16,
    mass: overrides.mass ?? base.mass,
    restitution: overrides.restitution ?? base.restitution,
    friction: overrides.friction ?? base.friction,
    gravityScale: overrides.gravityScale ?? base.gravityScale,
    isTrigger: overrides.isTrigger ?? base.isTrigger,
    linearDamping: overrides.linearDamping ?? base.linearDamping,
  };
}

export function applyPhysicsPreset(
  current: EntityPhysicsConfig,
  preset: PhysicsPresetId
): EntityPhysicsConfig {
  const p = PHYSICS_PRESETS[preset] ?? PHYSICS_PRESETS.Default;
  return {
    ...current,
    preset,
    mass: p.mass,
    restitution: p.restitution,
    friction: p.friction,
    gravityScale: p.gravityScale,
    linearDamping: p.linearDamping,
    isTrigger: p.isTrigger,
  };
}

export interface HierarchyNodeLike {
  id: string;
  name?: string;
  x: number;
  y: number;
  rotationDeg?: number;
  scale?: number;
  parentId?: string | null;
  children?: string[];
  physics?: EntityPhysicsConfig;
}

export interface WorldTransformResult {
  x: number;
  y: number;
  rotationRad: number;
  scaleX: number;
  scaleY: number;
}

export const MAX_HIERARCHY_DEPTH = 32;

export function resolveWorldTransform<T extends HierarchyNodeLike>(
  entity: T | undefined | null,
  byId: Map<string, T>,
  depth = 0,
  visited = new Set<string>()
): WorldTransformResult | null {
  if (!entity || depth > MAX_HIERARCHY_DEPTH || visited.has(entity.id)) return null;
  const scale = Number.isFinite(entity.scale) ? Math.max(0.01, Math.min(100, entity.scale!)) : 1;
  const local: WorldTransformResult = {
    x: Number.isFinite(entity.x) ? entity.x : 0,
    y: Number.isFinite(entity.y) ? entity.y : 0,
    rotationRad: ((Number.isFinite(entity.rotationDeg) ? entity.rotationDeg! : 0) * Math.PI) / 180,
    scaleX: scale,
    scaleY: scale,
  };
  if (!entity.parentId) return local;
  visited.add(entity.id);
  const parent = byId.get(entity.parentId);
  const parentWorld = resolveWorldTransform(parent, byId, depth + 1, visited);
  visited.delete(entity.id);
  if (!parentWorld) return null;
  const cos = Math.cos(parentWorld.rotationRad);
  const sin = Math.sin(parentWorld.rotationRad);
  const lx = local.x * parentWorld.scaleX;
  const ly = local.y * parentWorld.scaleY;
  return {
    x: parentWorld.x + lx * cos - ly * sin,
    y: parentWorld.y + lx * sin + ly * cos,
    rotationRad: parentWorld.rotationRad + local.rotationRad,
    scaleX: parentWorld.scaleX * local.scaleX,
    scaleY: parentWorld.scaleY * local.scaleY,
  };
}

export function groupHierarchyEntities<T extends HierarchyNodeLike>(
  entities: T[],
  selectedIds: string[],
  containerId: string,
  createContainer: (centerX: number, centerY: number, childIds: string[], containerId: string) => T
): { ok: boolean; error?: string; container?: T } {
  if (!Array.isArray(entities) || selectedIds.length < 2) {
    return { ok: false, error: 'SELECT_AT_LEAST_TWO' };
  }
  if (!/^[a-zA-Z0-9_-]{1,96}$/.test(containerId)) {
    return { ok: false, error: 'INVALID_CONTAINER_ID' };
  }
  if (entities.some((e) => e.id === containerId)) {
    return { ok: false, error: 'DUPLICATE_CONTAINER_ID' };
  }
  const selectedSet = new Set(selectedIds);
  const selected = entities.filter((e) => selectedSet.has(e.id));
  if (selected.length !== selectedSet.size) {
    return { ok: false, error: 'INVALID_SELECTION' };
  }
  if (selected.some((e) => Boolean(e.parentId))) {
    return { ok: false, error: 'NESTED_GROUPING_NOT_SUPPORTED' };
  }
  const cx = selected.reduce((sum, e) => sum + e.x, 0) / selected.length;
  const cy = selected.reduce((sum, e) => sum + e.y, 0) / selected.length;
  const container = createContainer(cx, cy, selected.map((e) => e.id), containerId);
  for (const item of selected) {
    item.parentId = containerId;
    item.x -= cx;
    item.y -= cy;
  }
  entities.push(container);
  return { ok: true, container };
}

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function satAxisSeparated(
  ax: number,
  ay: number,
  dx: number,
  dy: number,
  hwA: number,
  hhA: number,
  ac: number,
  as: number,
  hwB: number,
  hhB: number,
  bc: number,
  bs: number
): boolean {
  const dist = Math.abs(dx * ax + dy * ay);
  const ra = hwA * Math.abs(ac * ax + as * ay) + hhA * Math.abs(-as * ax + ac * ay);
  const rb = hwB * Math.abs(bc * ax + bs * ay) + hhB * Math.abs(-bs * ax + bc * ay);
  return dist > ra + rb;
}

/**
 * Unified Zero-GC SAT OBB & Circle overlap test supporting parented entity transforms.
 */
export function checkEntityOverlap<T extends HierarchyNodeLike>(
  a: T,
  b: T,
  byId?: Map<string, T>
): boolean {
  if (!a.physics || !b.physics) return false;

  let waX = 0, waY = 0, waRot = 0, waSx = 1, waSy = 1;
  let wbX = 0, wbY = 0, wbRot = 0, wbSx = 1, wbSy = 1;

  if (!a.parentId) {
    const s = Number.isFinite(a.scale) ? Math.max(0.01, Math.min(100, a.scale!)) : 1;
    waX = Number.isFinite(a.x) ? a.x : 0;
    waY = Number.isFinite(a.y) ? a.y : 0;
    waRot = ((Number.isFinite(a.rotationDeg) ? a.rotationDeg! : 0) * Math.PI) / 180;
    waSx = s;
    waSy = s;
  } else {
    const wa = byId ? resolveWorldTransform(a, byId) : null;
    if (!wa) return false;
    waX = wa.x; waY = wa.y; waRot = wa.rotationRad; waSx = wa.scaleX; waSy = wa.scaleY;
  }

  if (!b.parentId) {
    const s = Number.isFinite(b.scale) ? Math.max(0.01, Math.min(100, b.scale!)) : 1;
    wbX = Number.isFinite(b.x) ? b.x : 0;
    wbY = Number.isFinite(b.y) ? b.y : 0;
    wbRot = ((Number.isFinite(b.rotationDeg) ? b.rotationDeg! : 0) * Math.PI) / 180;
    wbSx = s;
    wbSy = s;
  } else {
    const wb = byId ? resolveWorldTransform(b, byId) : null;
    if (!wb) return false;
    wbX = wb.x; wbY = wb.y; wbRot = wb.rotationRad; wbSx = wb.scaleX; wbSy = wb.scaleY;
  }

  const isCircleA = a.physics.shape === 'circle';
  const isCircleB = b.physics.shape === 'circle';

  if (isCircleA && isCircleB) {
    const ra = a.physics.radius * Math.max(waSx, waSy);
    const rb = b.physics.radius * Math.max(wbSx, wbSy);
    const dx = waX - wbX;
    const dy = waY - wbY;
    return dx * dx + dy * dy <= (ra + rb) * (ra + rb);
  }

  if (isCircleA || isCircleB) {
    const circleX = isCircleA ? waX : wbX;
    const circleY = isCircleA ? waY : wbY;
    const circleR =
      (isCircleA ? a.physics.radius : b.physics.radius) *
      Math.max(isCircleA ? waSx : wbSx, isCircleA ? waSy : wbSy);
    const boxX = isCircleA ? wbX : waX;
    const boxY = isCircleA ? wbY : waY;
    const boxRot = isCircleA ? wbRot : waRot;
    const boxSx = isCircleA ? wbSx : waSx;
    const boxSy = isCircleA ? wbSy : waSy;
    const boxP = isCircleA ? b.physics : a.physics;
    const hw = (boxP.width * boxSx) * 0.5;
    const hh = (boxP.height * boxSy) * 0.5;
    const cos = Math.cos(boxRot);
    const sin = Math.sin(boxRot);
    const dx = circleX - boxX;
    const dy = circleY - boxY;
    const localX = dx * cos + dy * sin;
    const localY = -dx * sin + dy * cos;
    const nx = clampVal(localX, -hw, hw);
    const ny = clampVal(localY, -hh, hh);
    const ox = localX - nx;
    const oy = localY - ny;
    return ox * ox + oy * oy <= circleR * circleR;
  }

  // OBB vs OBB SAT (scalar unrolled across 4 axes — 0 allocations)
  const hwA = (a.physics.width * waSx) * 0.5;
  const hhA = (a.physics.height * waSy) * 0.5;
  const hwB = (b.physics.width * wbSx) * 0.5;
  const hhB = (b.physics.height * wbSy) * 0.5;
  const ac = Math.cos(waRot);
  const as = Math.sin(waRot);
  const bc = Math.cos(wbRot);
  const bs = Math.sin(wbRot);
  const dx = wbX - waX;
  const dy = wbY - waY;

  if (satAxisSeparated(ac, as, dx, dy, hwA, hhA, ac, as, hwB, hhB, bc, bs)) return false;
  if (satAxisSeparated(-as, ac, dx, dy, hwA, hhA, ac, as, hwB, hhB, bc, bs)) return false;
  if (satAxisSeparated(bc, bs, dx, dy, hwA, hhA, ac, as, hwB, hhB, bc, bs)) return false;
  if (satAxisSeparated(-bs, bc, dx, dy, hwA, hhA, ac, as, hwB, hhB, bc, bs)) return false;
  return true;
}

export interface Fake3DCamera {
  cx: number;
  cy: number;
  cz: number;
  centerX: number;
  horizonY: number;
  focalLength: number;
  nearClip?: number;
}

export interface ProjectedPointOut {
  x: number;
  y: number;
  scale: number;
  depth: number;
}

/** Zero-GC Fake3D projection reusing caller's output object. */
export function projectFake3D(
  x: number,
  y: number,
  z: number,
  camera: Fake3DCamera,
  out: ProjectedPointOut
): boolean {
  const near = Math.max(0.0001, camera.nearClip ?? 0.1);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || camera.focalLength <= 0) {
    return false;
  }
  const depth = z - camera.cz;
  if (depth <= near) return false;
  const scale = camera.focalLength / depth;
  out.x = camera.centerX + (x - camera.cx) * scale;
  out.y = camera.horizonY - (y - camera.cy) * scale;
  out.scale = scale;
  out.depth = depth;
  return Number.isFinite(out.x) && Number.isFinite(out.y);
}

export interface IsometricConfig {
  originX: number;
  originY: number;
  halfWidth: number;
  halfHeight: number;
  heightScale?: number;
}

export interface IsoPointOut {
  x: number;
  y: number;
  depthKey: number;
}

export function projectIsometric(
  gx: number,
  gy: number,
  gz: number,
  cfg: IsometricConfig,
  out: IsoPointOut
): boolean {
  if (
    !Number.isFinite(cfg.halfWidth) ||
    !Number.isFinite(cfg.halfHeight) ||
    cfg.halfWidth <= 0 ||
    cfg.halfHeight <= 0
  ) {
    return false;
  }
  const hScale = cfg.heightScale ?? 1;
  if (!Number.isFinite(hScale)) return false;
  out.x = cfg.originX + (gx - gy) * cfg.halfWidth;
  out.y = cfg.originY + (gx + gy) * cfg.halfHeight - gz * hScale;
  out.depthKey = gx + gy;
  return Number.isFinite(out.x) && Number.isFinite(out.y);
}

export function unprojectIsometric(
  sx: number,
  sy: number,
  gz: number,
  cfg: IsometricConfig,
  out: { x: number; y: number; z: number }
): boolean {
  if (
    !Number.isFinite(cfg.halfWidth) ||
    !Number.isFinite(cfg.halfHeight) ||
    cfg.halfWidth <= 0 ||
    cfg.halfHeight <= 0
  ) {
    return false;
  }
  const hScale = cfg.heightScale ?? 1;
  if (!Number.isFinite(hScale)) return false;
  const diff = (sx - cfg.originX) / cfg.halfWidth;
  const sum = (sy - cfg.originY + gz * hScale) / cfg.halfHeight;
  out.x = (sum + diff) * 0.5;
  out.y = (sum - diff) * 0.5;
  out.z = gz;
  return Number.isFinite(out.x) && Number.isFinite(out.y);
}

