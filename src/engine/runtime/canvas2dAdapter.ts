/**
 * Software Canvas2D Command Scene Adapter
 * Supports 2D, 2.5D, Isometric, and Pseudo3D draw-command scenes with frustum culling & Zero-GC metrics.
 */

export type CommandSceneMode = '2D' | '2.5D' | 'Isometric' | 'Pseudo3D';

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
}

export interface RenderCommandScene {
  width: number;
  height: number;
  mode: CommandSceneMode;
  backgroundColor?: string;
  gridColor?: string;
  cameraX?: number;
  cameraY?: number;
  entities: CommandSceneEntity[];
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

export function renderCommandScene2D(
  ctx: CanvasRenderingContext2D,
  scene: RenderCommandScene
): CommandRenderMetrics {
  const w = Math.max(1, scene.width);
  const h = Math.max(1, scene.height);
  const camX = scene.cameraX ?? 0;
  const camY = scene.cameraY ?? 0;
  let drawCalls = 0;
  let culledCount = 0;
  let renderedCount = 0;

  ctx.fillStyle = scene.backgroundColor ?? '#080c14';
  ctx.fillRect(0, 0, w, h);
  drawCalls += 1;

  if (scene.gridColor) {
    ctx.strokeStyle = scene.gridColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = 0; gx <= w; gx += 48) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
    }
    for (let gy = 0; gy <= h; gy += 48) {
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
    }
    ctx.stroke();
    drawCalls += 1;
  }

  const projected = scene.entities.map((ent) => {
    const scale = ent.scale ?? 1;
    const ew = Math.max(4, ent.width * scale);
    const eh = Math.max(4, ent.height * scale);
    const z = ent.z ?? 0;

    if (scene.mode === 'Isometric') {
      const iso = projectIsoPoint(ent.x - camX, ent.y - camY, z, w * 0.5, h * 0.22);
      return { ent, sx: iso.x, sy: iso.y, ew, eh, depth: iso.depthKey };
    }

    if (scene.mode === 'Pseudo3D') {
      const depth = Math.max(20, 260 + (ent.y - camY - h * 0.5) * 0.5);
      const persp = 200 / depth;
      const sx = w * 0.5 + (ent.x - camX - w * 0.5) * persp;
      const sy = h * 0.42 + (ent.y - camY - h * 0.42) * persp - z * persp;
      return { ent, sx, sy, ew: ew * persp, eh: eh * persp, depth: -depth };
    }

    const sx = ent.x - camX;
    const sy = ent.y - camY - (scene.mode === '2.5D' ? z * 0.65 : 0);
    return { ent, sx, sy, ew, eh, depth: sy };
  });

  if (scene.mode === 'Isometric' || scene.mode === '2.5D' || scene.mode === 'Pseudo3D') {
    projected.sort((a, b) => a.depth - b.depth);
  }

  for (const item of projected) {
    if (
      item.sx + item.ew < 0 ||
      item.sx - item.ew > w ||
      item.sy + item.eh < 0 ||
      item.sy - item.eh > h
    ) {
      culledCount += 1;
      continue;
    }

    ctx.save();
    ctx.translate(item.sx, item.sy);
    if (item.ent.rotationDeg) {
      ctx.rotate((item.ent.rotationDeg * Math.PI) / 180);
    }
    ctx.fillStyle = item.ent.color;
    ctx.fillRect(-item.ew * 0.5, -item.eh * 0.5, item.ew, item.eh);
    drawCalls += 1;

    if (item.ent.label) {
      ctx.fillStyle = '#f8fafc';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(item.ent.label, 0, -item.eh * 0.5 - 4);
      drawCalls += 1;
    }
    ctx.restore();
    renderedCount += 1;
  }

  return {
    drawCalls,
    culledCount,
    renderedCount,
    mode: scene.mode,
  };
}
