/**
 * Software Canvas2D command-scene adapter.
 * Deterministic 2D/2.5D/isometric/pseudo-3D drawing with camera zoom,
 * stable layer ordering, parallax, sprite-sheet frames and conservative culling.
 * This remains a renderer adapter; simulation and canonical scene ownership live elsewhere.
 */

export type CommandSceneMode = '2D' | '2.5D' | 'Isometric' | 'Pseudo3D';

export interface CommandSpriteSheet {
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  frameIndex: number;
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
  entities: readonly CommandSceneEntity[];
}

export interface CommandRenderMetrics {
  drawCalls: number;
  culledCount: number;
  renderedCount: number;
  mode: CommandSceneMode;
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
  return Number.isFinite(value) && (value as number) > 0 ? value as number : fallback;
}

function getSourceRect(entity: CommandSceneEntity): Readonly<{ x: number; y: number; width: number; height: number }> | null {
  if (entity.sourceRect) {
    const r = entity.sourceRect;
    return Number.isFinite(r.x) && Number.isFinite(r.y) &&
      Number.isFinite(r.width) && Number.isFinite(r.height) && r.x >= 0 && r.y >= 0 &&
      r.width > 0 && r.height > 0 ? r : null;
  }
  const sheet = entity.spriteSheet;
  if (!sheet) return null;
  if (![sheet.frameWidth, sheet.frameHeight, sheet.columns, sheet.rows, sheet.frameIndex].every(Number.isSafeInteger) ||
      sheet.frameWidth < 1 || sheet.frameHeight < 1 || sheet.columns < 1 || sheet.rows < 1 ||
      sheet.frameIndex < 0 || sheet.frameIndex >= sheet.columns * sheet.rows) return null;
  return {
    x: (sheet.frameIndex % sheet.columns) * sheet.frameWidth,
    y: Math.floor(sheet.frameIndex / sheet.columns) * sheet.frameHeight,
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
  const camX = Number.isFinite(scene.cameraX) ? scene.cameraX as number : 0;
  const camY = Number.isFinite(scene.cameraY) ? scene.cameraY as number : 0;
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
    const scale = validPositive(ent.scale, 1) * zoom;
    const ew = Math.max(1, ent.width * scale);
    const eh = Math.max(1, ent.height * scale);
    const z = Number.isFinite(ent.z) ? ent.z as number : 0;
    const px = Number.isFinite(ent.parallaxX) ? ent.parallaxX as number : 1;
    const py = Number.isFinite(ent.parallaxY) ? ent.parallaxY as number : 1;
    const worldX = ent.x - camX * px;
    const worldY = ent.y - camY * py;
    if (scene.mode === 'Isometric') {
      const iso = projectIsoPoint(worldX, worldY, z * zoom, w * 0.5, h * 0.22);
      return { ent, order, sx: iso.x, sy: iso.y, ew, eh, depth: iso.depthKey + (ent.layer ?? 0) * 1e6 };
    }
    if (scene.mode === 'Pseudo3D') {
      const depth = Math.max(20, 260 + (worldY - h * 0.5) * 0.5);
      const persp = 200 / depth;
      const sx = w * 0.5 + (worldX - w * 0.5) * persp;
      const sy = h * 0.42 + (worldY - h * 0.42) * persp - z * persp;
      return { ent, order, sx, sy, ew: ew * persp, eh: eh * persp, depth: -depth + (ent.layer ?? 0) * 1e6 };
    }
    const sx = worldX * zoom;
    const sy = (worldY - (scene.mode === '2.5D' ? z * 0.65 : 0)) * zoom;
    return { ent, order, sx, sy, ew, eh, depth: (ent.layer ?? 0) * 1e9 + sy };
  });

  projected.sort((a, b) => a.depth - b.depth || a.order - b.order);

  for (const item of projected) {
    const angle = (Number.isFinite(item.ent.rotationDeg) ? item.ent.rotationDeg as number : 0) * Math.PI / 180;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const boundW = item.ew * cos + item.eh * sin;
    const boundH = item.ew * sin + item.eh * cos;
    if (item.sx + boundW * 0.5 < 0 || item.sx - boundW * 0.5 > w ||
        item.sy + boundH * 0.5 < 0 || item.sy - boundH * 0.5 > h) {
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
      ? Math.max(0, Math.min(1, item.ent.opacity as number)) : 1;

    const rect = getSourceRect(item.ent);
    if (item.ent.image && rect) {
      ctx.drawImage(item.ent.image, rect.x, rect.y, rect.width, rect.height, -item.ew * 0.5, -item.eh * 0.5, item.ew, item.eh);
      drawCalls += 1;
    } else {
      ctx.fillStyle = item.ent.color;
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
