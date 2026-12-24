/**
 * Software Canvas2D command-scene adapter.
 * Deterministic 2D/2.5D/isometric/pseudo-3D drawing with camera zoom,
 * stable layer ordering, parallax, sprite-sheet frames, squash/stretch scaling,
 * tint flash overlays, and SpriteMovementAnimator2D pose bridging.
 * This remains a renderer adapter; simulation and canonical scene ownership live elsewhere.
 */

import {
  resolveCompiledBundleFrame,
  type RegisteredImageAssetBundle,
} from '../unifiedAssetPipeline.ts';
import { clamp } from './core.ts';
import {
  UNIVERSAL_STATE_TABLE,
  type UniversalStateName,
} from '../universalMovementSystem.ts';

export type CommandSceneMode = '2D' | '2.5D' | 'Isometric' | 'Pseudo3D';

export interface CommandSpriteAnimation {
  frameCount: number;
  frameDurationTicks: number;
  startTick: number;
  mode?: 'loop' | 'once' | 'pingpong';
}

export interface CommandSpriteSheet {
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  frameIndex: number;
  animation?: CommandSpriteAnimation;
}

export interface CommandSceneEntity {
  id: string;
  x: number;
  y: number;
  z?: number;
  width: number;
  height: number;
  color: string;
  label?: string;
  kind?: string;
  rotationDeg?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  tintFlashColor?: string;
  tintFlashAlpha?: number;
  /** Higher layers are rendered later. Equal layers preserve input order. */
  layer?: number;
  opacity?: number;
  flipX?: boolean;
  flipY?: boolean;
  image?: CanvasImageSource;
  sourceRect?: Readonly<{ x: number; y: number; width: number; height: number }>;
  spriteSheet?: CommandSpriteSheet;
  /** Camera movement multiplier. 0 = fixed to screen, 1 = world space. */
  parallaxX?: number;
  parallaxY?: number;
}

export interface RenderCommandScene {
  width: number;
  height: number;
  mode: CommandSceneMode;
  backgroundColor?: string;
  gridColor?: string;
  cameraX?: number;
  cameraY?: number;
  zoom?: number;
  /** Deterministic simulation tick; animation never depends on render-frame timing. */
  simulationTick?: number;
  entities: readonly CommandSceneEntity[];
}

export interface CommandRenderMetrics {
  drawCalls: number;
  culledCount: number;
  renderedCount: number;
  mode: CommandSceneMode;
}

export interface SpriteMovementPose2D {
  state: UniversalStateName;
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  flipX: boolean;
  hitboxActive: boolean;
  invulnerable: boolean;
  sourceRect?: Readonly<{ x: number; y: number; width: number; height: number }>;
  spriteSheet?: CommandSpriteSheet;
}

export class SpriteMovementAnimator2D {
  private readonly bundle: RegisteredImageAssetBundle | null;

  constructor(options: { bundle?: RegisteredImageAssetBundle | null } = {}) {
    this.bundle = options.bundle ?? null;
  }

  resolvePose(
    state: UniversalStateName,
    elapsedSec: number,
    flipX = false
  ): SpriteMovementPose2D {
    const safeElapsed = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
    const cfg = UNIVERSAL_STATE_TABLE[state] ?? UNIVERSAL_STATE_TABLE.idle;
    const duration = Math.max(0.05, cfg.durationSec);
    const normalizedTime = cfg.loop
      ? (safeElapsed / duration) % 1
      : Math.min(1, safeElapsed / duration);

    if (this.bundle) {
      const resolved = resolveCompiledBundleFrame(this.bundle, state, normalizedTime);
      const kf = resolved.keyframe;
      const pkg = this.bundle.pkg;
      const spriteSheet: CommandSpriteSheet | undefined =
        pkg.sliceGrid.columns > 0 && pkg.sliceGrid.rows > 0
          ? {
              frameWidth: pkg.sliceGrid.frameWidth,
              frameHeight: pkg.sliceGrid.frameHeight,
              columns: pkg.sliceGrid.columns,
              rows: pkg.sliceGrid.rows,
              frameIndex: resolved.sliceIndex,
            }
          : undefined;
      return {
        state: resolved.state,
        offsetX: flipX ? -kf.offsetX : kf.offsetX,
        offsetY: kf.offsetY,
        scaleX: kf.scaleX,
        scaleY: kf.scaleY,
        rotationDeg: flipX ? -kf.tiltDeg : kf.tiltDeg,
        flipX,
        hitboxActive: kf.hitboxActive,
        invulnerable: kf.invulnerable,
        sourceRect: resolved.sourceRect,
        spriteSheet,
      };
    }

    const inside = (w?: readonly [number, number]) =>
      Boolean(w && normalizedTime >= w[0] && normalizedTime <= w[1]);

    return {
      state,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      flipX,
      hitboxActive: inside(cfg.activeHitboxWindow),
      invulnerable: inside(cfg.invulnerableWindow),
    };
  }
}

export function projectIsoPoint(
  x: number,
  y: number,
  z = 0,
  originX = 480,
  originY = 120,
  halfWidth = 28,
  halfHeight = 14
): { x: number; y: number; depthKey: number } {
  const gx = x / 48;
  const gy = y / 48;
  return {
    x: originX + (gx - gy) * halfWidth,
    y: originY + (gx + gy) * halfHeight - z,
    depthKey: gx + gy,
  };
}

function validPositive(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) && (value as number) > 0 ? (value as number) : fallback;
}

export function resolveSpriteAnimationFrame(
  sheet: CommandSpriteSheet,
  simulationTick: number
): number {
  const animation = sheet.animation;
  const totalFrames = sheet.columns * sheet.rows;
  if (!animation) return sheet.frameIndex;
  if (
    !Number.isSafeInteger(totalFrames) ||
    totalFrames < 1 ||
    !Number.isSafeInteger(animation.frameCount) ||
    animation.frameCount < 1 ||
    !Number.isSafeInteger(animation.frameDurationTicks) ||
    animation.frameDurationTicks < 1 ||
    !Number.isSafeInteger(animation.startTick) ||
    !Number.isSafeInteger(simulationTick) ||
    !Number.isSafeInteger(sheet.frameIndex) ||
    sheet.frameIndex < 0 ||
    sheet.frameIndex >= totalFrames ||
    animation.frameCount > totalFrames - sheet.frameIndex
  ) {
    return sheet.frameIndex;
  }
  const elapsedTicks = Math.max(0, simulationTick - animation.startTick);
  const step = Math.floor(elapsedTicks / animation.frameDurationTicks);
  const mode = animation.mode ?? 'loop';
  let offset: number;
  if (mode === 'once') {
    offset = Math.min(step, animation.frameCount - 1);
  } else if (mode === 'pingpong') {
    if (animation.frameCount === 1) offset = 0;
    else {
      const period = animation.frameCount * 2 - 2;
      const phase = step % period;
      offset = phase < animation.frameCount ? phase : period - phase;
    }
  } else if (mode === 'loop') {
    offset = step % animation.frameCount;
  } else {
    return sheet.frameIndex;
  }
  return sheet.frameIndex + offset;
}

function getSourceRect(
  entity: CommandSceneEntity,
  simulationTick: number
): Readonly<{ x: number; y: number; width: number; height: number }> | null {
  if (entity.sourceRect) {
    const r = entity.sourceRect;
    return Number.isFinite(r.x) &&
      Number.isFinite(r.y) &&
      Number.isFinite(r.width) &&
      Number.isFinite(r.height) &&
      r.x >= 0 &&
      r.y >= 0 &&
      r.width > 0 &&
      r.height > 0
      ? r
      : null;
  }
  const sheet = entity.spriteSheet;
  if (!sheet) return null;
  if (
    ![sheet.frameWidth, sheet.frameHeight, sheet.columns, sheet.rows, sheet.frameIndex].every(
      Number.isSafeInteger
    ) ||
    sheet.frameWidth < 1 ||
    sheet.frameHeight < 1 ||
    sheet.columns < 1 ||
    sheet.rows < 1 ||
    sheet.frameIndex < 0 ||
    sheet.frameIndex >= sheet.columns * sheet.rows
  ) {
    return null;
  }
  const frameIndex = resolveSpriteAnimationFrame(sheet, simulationTick);
  return {
    x: (frameIndex % sheet.columns) * sheet.frameWidth,
    y: Math.floor(frameIndex / sheet.columns) * sheet.frameHeight,
    width: sheet.frameWidth,
    height: sheet.frameHeight,
  };
}

export function renderCommandScene2D(
  ctx: CanvasRenderingContext2D,
  scene: RenderCommandScene
): CommandRenderMetrics {
  const w = Math.max(1, Number.isFinite(scene.width) ? scene.width : 1);
  const h = Math.max(1, Number.isFinite(scene.height) ? scene.height : 1);
  const zoom = validPositive(scene.zoom, 1);
  const simulationTick =
    Number.isSafeInteger(scene.simulationTick) && (scene.simulationTick as number) >= 0
      ? (scene.simulationTick as number)
      : 0;
  const camX = Number.isFinite(scene.cameraX) ? (scene.cameraX as number) : 0;
  const camY = Number.isFinite(scene.cameraY) ? (scene.cameraY as number) : 0;
  let drawCalls = 0;
  let culledCount = 0;
  let renderedCount = 0;

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = scene.backgroundColor ?? '#080c14';
  ctx.fillRect(0, 0, w, h);
  drawCalls += 1;

  if (scene.gridColor && scene.mode === '2D') {
    ctx.strokeStyle = scene.gridColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const step = 48 * zoom;
    const offsetX = -((camX * zoom) % step);
    const offsetY = -((camY * zoom) % step);
    for (let gx = offsetX; gx <= w; gx += step) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
    }
    for (let gy = offsetY; gy <= h; gy += step) {
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
    }
    ctx.stroke();
    drawCalls += 1;
  }

  const projected = scene.entities.map((ent, order) => {
    const baseScale = validPositive(ent.scale, 1) * zoom;
    const scaleX = validPositive(ent.scaleX, 1) * baseScale;
    const scaleY = validPositive(ent.scaleY, 1) * baseScale;
    const ew = Math.max(1, ent.width * scaleX);
    const eh = Math.max(1, ent.height * scaleY);
    const z = Number.isFinite(ent.z) ? (ent.z as number) : 0;
    const px = Number.isFinite(ent.parallaxX) ? (ent.parallaxX as number) : 1;
    const py = Number.isFinite(ent.parallaxY) ? (ent.parallaxY as number) : 1;
    const worldX = ent.x - camX * px;
    const worldY = ent.y - camY * py;
    if (scene.mode === 'Isometric') {
      const iso = projectIsoPoint(worldX * zoom, worldY * zoom, z * zoom, w * 0.5, h * 0.22);
      return {
        ent,
        order,
        sx: iso.x,
        sy: iso.y,
        ew,
        eh,
        depth: iso.depthKey + (ent.layer ?? 0) * 1e6,
      };
    }
    if (scene.mode === 'Pseudo3D') {
      const zoomedX = worldX * zoom;
      const zoomedY = worldY * zoom;
      const depth = Math.max(20, 260 + (zoomedY - h * 0.5) * 0.5);
      const persp = 200 / depth;
      const sx = w * 0.5 + (zoomedX - w * 0.5) * persp;
      const sy = h * 0.42 + (zoomedY - h * 0.42) * persp - z * zoom * persp;
      return {
        ent,
        order,
        sx,
        sy,
        ew: ew * persp,
        eh: eh * persp,
        depth: -depth + (ent.layer ?? 0) * 1e6,
      };
    }
    const sx = worldX * zoom;
    const sy = (worldY - (scene.mode === '2.5D' ? z * 0.65 : 0)) * zoom;
    return { ent, order, sx, sy, ew, eh, depth: (ent.layer ?? 0) * 1e9 + sy };
  });

  projected.sort((a, b) => a.depth - b.depth || a.order - b.order);

  for (const item of projected) {
    const angle =
      ((Number.isFinite(item.ent.rotationDeg) ? (item.ent.rotationDeg as number) : 0) * Math.PI) /
      180;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const boundW = item.ew * cos + item.eh * sin;
    const boundH = item.ew * sin + item.eh * cos;
    if (
      item.sx + boundW * 0.5 < 0 ||
      item.sx - boundW * 0.5 > w ||
      item.sy + boundH * 0.5 < 0 ||
      item.sy - boundH * 0.5 > h
    ) {
      culledCount += 1;
      continue;
    }

    ctx.save();
    ctx.translate(item.sx, item.sy);
    if (angle) ctx.rotate(angle);
    if (item.ent.flipX || item.ent.flipY) {
      ctx.scale(item.ent.flipX ? -1 : 1, item.ent.flipY ? -1 : 1);
    }
    ctx.globalAlpha = Number.isFinite(item.ent.opacity)
      ? clamp(item.ent.opacity as number, 0, 1)
      : 1;

    const rect = getSourceRect(item.ent, simulationTick);
    if (item.ent.image && rect) {
      ctx.drawImage(
        item.ent.image,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        -item.ew * 0.5,
        -item.eh * 0.5,
        item.ew,
        item.eh
      );
      drawCalls += 1;
    } else {
      ctx.fillStyle = item.ent.color;
      ctx.fillRect(-item.ew * 0.5, -item.eh * 0.5, item.ew, item.eh);
      drawCalls += 1;
    }

    if (
      item.ent.tintFlashColor &&
      Number.isFinite(item.ent.tintFlashAlpha) &&
      (item.ent.tintFlashAlpha as number) > 0
    ) {
      ctx.globalAlpha = clamp(item.ent.tintFlashAlpha as number, 0, 1);
      ctx.fillStyle = item.ent.tintFlashColor;
      ctx.fillRect(-item.ew * 0.5, -item.eh * 0.5, item.ew, item.eh);
      drawCalls += 1;
    }

    if (item.ent.label) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#f8fafc';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(item.ent.label, 0, -item.eh * 0.5 - 4);
      drawCalls += 1;
    }
    ctx.restore();
    renderedCount += 1;
  }

  ctx.restore();
  return { drawCalls, culledCount, renderedCount, mode: scene.mode };
}
