/**
 * Mungil Engine V7 — Concrete Canvas2D Command Renderer Adapter (Run 7).
 * Renderer-neutral command scene execution across:
 *  - '2d': orthographic sprites/rects with ViewportBounds culling
 *  - 'isometric': 2:1 diamond projection with deterministic painter's depth sorting
 *  - 'pseudo3d_road': Mode-7/OutRun scanline road segments & roadside billboards
 *  - 'raycast_grid': bounded DDA column raycaster with fog falloff
 */

import { isRectInViewport, type ViewportBounds } from '../culling';

export type CommandSceneMode = '2d' | 'isometric' | 'pseudo3d_road' | 'raycast_grid';

export interface CommandSceneEntity {
  id: string;
  x: number;
  y: number;
  z?: number;
  w: number;
  h: number;
  color: string;
  strokeColor?: string;
  label?: string;
  kind?: 'actor' | 'prop' | 'tile' | 'gate';
}

export interface RenderCommandScene {
  mode: CommandSceneMode;
  clearColor: string;
  accentColor: string;
  cameraX: number;
  cameraY: number;
  cameraYawRad?: number;
  entities: CommandSceneEntity[];
  /** Optional 2D integer grid (0 = empty, >0 = solid wall) for raycast_grid mode */
  rayGrid?: number[][];
}

export interface CommandRenderMetrics {
  mode: CommandSceneMode;
  drawCalls: number;
  culledEntities: number;
  renderedEntities: number;
}

export function projectIsoPoint(
  gx: number,
  gy: number,
  gz: number,
  originX: number,
  originY: number,
  tileW = 42,
  tileH = 21
): { sx: number; sy: number } {
  return {
    sx: originX + (gx - gy) * (tileW * 0.5),
    sy: originY + (gx + gy) * (tileH * 0.5) - gz,
  };
}

const DEFAULT_RAY_GRID: number[][] = [
  [1, 1, 1, 1, 1, 1, 1, 1],
  [1, 0, 0, 0, 0, 0, 0, 1],
  [1, 0, 2, 0, 0, 2, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 1],
  [1, 0, 0, 1, 0, 0, 0, 1],
  [1, 0, 0, 0, 0, 2, 0, 1],
  [1, 1, 1, 1, 1, 1, 1, 1],
];

/**
 * Pure simulation of Canvas2D command rendering (usable headless for unit tests and telemetry
 * or bound to an actual CanvasRenderingContext2D).
 */
export function renderCommandScene2D(
  ctx: CanvasRenderingContext2D | null,
  width: number,
  height: number,
  scene: RenderCommandScene
): CommandRenderMetrics {
  let drawCalls = 0;
  let culledEntities = 0;
  let renderedEntities = 0;

  if (ctx) {
    ctx.fillStyle = scene.clearColor;
    ctx.fillRect(0, 0, width, height);
  }
  drawCalls += 1;

  if (scene.mode === 'raycast_grid') {
    const grid = scene.rayGrid && scene.rayGrid.length > 0 ? scene.rayGrid : DEFAULT_RAY_GRID;
    const rows = grid.length;
    const cols = grid[0]?.length ?? 8;
    const px = Math.max(1.2, Math.min(cols - 1.2, scene.cameraX));
    const py = Math.max(1.2, Math.min(rows - 1.2, scene.cameraY));
    const yaw = scene.cameraYawRad ?? 0.35;
    const fov = 1.04;
    const stripW = width <= 420 ? 4 : 6;
    const numRays = Math.max(16, Math.ceil(width / stripW));

    if (ctx) {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, width, height * 0.5);
      ctx.fillStyle = '#182235';
      ctx.fillRect(0, height * 0.5, width, height * 0.5);
    }
    drawCalls += 2;

    for (let i = 0; i < numRays; i++) {
      const rayAngle = yaw - fov * 0.5 + (i / numRays) * fov;
      const dx = Math.cos(rayAngle);
      const dy = Math.sin(rayAngle);

      let mapX = Math.floor(px);
      let mapY = Math.floor(py);
      const deltaDistX = Math.abs(dx) < 1e-6 ? 1e6 : Math.abs(1 / dx);
      const deltaDistY = Math.abs(dy) < 1e-6 ? 1e6 : Math.abs(1 / dy);

      const stepX = dx < 0 ? -1 : 1;
      const stepY = dy < 0 ? -1 : 1;
      let sideDistX = dx < 0 ? (px - mapX) * deltaDistX : (mapX + 1 - px) * deltaDistX;
      let sideDistY = dy < 0 ? (py - mapY) * deltaDistY : (mapY + 1 - py) * deltaDistY;

      let hit = 0;
      let side = 0;
      for (let step = 0; step < 32; step++) {
        if (sideDistX < sideDistY) {
          sideDistX += deltaDistX;
          mapX += stepX;
          side = 0;
        } else {
          sideDistY += deltaDistY;
          mapY += stepY;
          side = 1;
        }
        if (mapY < 0 || mapY >= rows || mapX < 0 || mapX >= cols) {
          hit = 1;
          break;
        }
        if (grid[mapY][mapX] > 0) {
          hit = grid[mapY][mapX];
          break;
        }
      }

      const rawDist = side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY;
      const perpDist = Math.max(0.25, rawDist * Math.cos(rayAngle - yaw));
      const wallH = Math.min(height, height / perpDist);
      const top = (height - wallH) * 0.5;
      const shade = Math.max(0.2, Math.min(1, (1 - perpDist / 8) * (side === 1 ? 0.78 : 1)));

      if (ctx) {
        ctx.fillStyle = hit === 2 ? scene.accentColor : `rgba(56, 189, 248, ${shade.toFixed(2)})`;
        ctx.fillRect(i * stripW, top, stripW + 0.5, wallH);
      }
      drawCalls += 1;
    }

    renderedEntities = scene.entities.length;
    return { mode: scene.mode, drawCalls, culledEntities, renderedEntities };
  }

  if (scene.mode === 'pseudo3d_road') {
    const horizonY = Math.round(height * 0.42);
    const roadH = height - horizonY;
    const strips = 18;
    const stripH = Math.ceil(roadH / strips);
    const curve = Math.sin(scene.cameraX * 0.015) * 42;

    for (let i = 0; i < strips; i++) {
      const t0 = (i + 1) / strips;
      const z = t0 * t0;
      const rw = width * (0.14 + z * 0.76);
      const cx = width * 0.5 + curve * (1 - z);
      const sy = horizonY + i * stripH;
      if (ctx) {
        ctx.fillStyle = (i + Math.floor(scene.cameraX * 0.1)) % 2 === 0 ? '#1e293b' : '#334155';
        ctx.fillRect(cx - rw * 0.5, sy, rw, stripH + 1);
        ctx.fillStyle = (i + Math.floor(scene.cameraX * 0.1)) % 2 === 0 ? scene.accentColor : '#f8fafc';
        ctx.fillRect(cx - 2, sy, 4, stripH);
      }
      drawCalls += 1;
    }

    for (const ent of scene.entities) {
      const depth = Math.max(0.15, Math.min(1, (ent.y % 200) / 200));
      const sx = width * 0.5 + (ent.x - scene.cameraX) * depth;
      const sy = horizonY + roadH * depth;
      const sw = Math.max(8, ent.w * depth);
      const sh = Math.max(8, ent.h * depth);
      if (sx + sw < 0 || sx > width) {
        culledEntities += 1;
        continue;
      }
      if (ctx) {
        ctx.fillStyle = ent.color;
        ctx.fillRect(sx - sw * 0.5, sy - sh, sw, sh);
      }
      renderedEntities += 1;
      drawCalls += 1;
    }
    return { mode: scene.mode, drawCalls, culledEntities, renderedEntities };
  }

  if (scene.mode === 'isometric') {
    const originX = width * 0.5 - scene.cameraX * 0.4;
    const originY = height * 0.24 - scene.cameraY * 0.3;

    // Ground diamond reference grid (1 batched path)
    if (ctx) {
      ctx.strokeStyle = 'rgba(148,163,184,0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 0; gx <= 6; gx++) {
        const a = projectIsoPoint(gx, 0, 0, originX, originY);
        const b = projectIsoPoint(gx, 6, 0, originX, originY);
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
      }
      for (let gy = 0; gy <= 6; gy++) {
        const a = projectIsoPoint(0, gy, 0, originX, originY);
        const b = projectIsoPoint(6, gy, 0, originX, originY);
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
      }
      ctx.stroke();
    }
    drawCalls += 1;

    // Painter's depth sort by (gridX + gridY) then z
    const sorted = [...scene.entities].sort((a, b) => a.x / 40 + a.y / 40 - (b.x / 40 + b.y / 40));
    for (const ent of sorted) {
      const gx = ent.x / 60;
      const gy = ent.y / 60;
      const pt = projectIsoPoint(gx, gy, ent.z ?? 0, originX, originY);
      if (pt.sx + ent.w < -40 || pt.sx - ent.w > width + 40 || pt.sy < -40 || pt.sy - ent.h > height + 40) {
        culledEntities += 1;
        continue;
      }
      if (ctx) {
        // Extruded isometric block
        ctx.fillStyle = ent.color;
        ctx.fillRect(pt.sx - ent.w * 0.5, pt.sy - ent.h, ent.w, ent.h);
        ctx.fillStyle = scene.accentColor;
        ctx.beginPath();
        ctx.moveTo(pt.sx, pt.sy - ent.h - 8);
        ctx.lineTo(pt.sx + ent.w * 0.5, pt.sy - ent.h);
        ctx.lineTo(pt.sx, pt.sy - ent.h + 8);
        ctx.lineTo(pt.sx - ent.w * 0.5, pt.sy - ent.h);
        ctx.closePath();
        ctx.fill();
      }
      renderedEntities += 1;
      drawCalls += 1;
    }
    return { mode: scene.mode, drawCalls, culledEntities, renderedEntities };
  }

  // Standard 2D Orthographic mode with ViewportBounds culling
  const vp: ViewportBounds = {
    left: scene.cameraX,
    right: scene.cameraX + width,
    top: scene.cameraY,
    bottom: scene.cameraY + height,
  };
  for (const ent of scene.entities) {
    if (!isRectInViewport(ent.x, ent.y, ent.w, ent.h, vp, 32)) {
      culledEntities += 1;
      continue;
    }
    if (ctx) {
      ctx.fillStyle = ent.color;
      ctx.fillRect(ent.x - scene.cameraX, ent.y - scene.cameraY, ent.w, ent.h);
      if (ent.strokeColor) {
        ctx.strokeStyle = ent.strokeColor;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(ent.x - scene.cameraX, ent.y - scene.cameraY, ent.w, ent.h);
      }
    }
    renderedEntities += 1;
    drawCalls += 1;
  }

  return { mode: scene.mode, drawCalls, culledEntities, renderedEntities };
}
