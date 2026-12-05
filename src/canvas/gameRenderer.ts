import { applyStyleTint } from '../engine/artStyles';
import {
  ArtStyleSpec,
  CharacterAnimState,
  DEFAULT_STYLE_OVERRIDES,
  GeneratedCharacterSpec,
  HybridRender5Mode,
  PerspectiveConnectorId,
  RenderMode,
  SceneEntityNode,
  StyleOverrides,
  WeatherKind,
} from '../engine/models';
import { ArenaWorld } from '../engine/sceneHierarchy';
import { GameWorld } from '../engine/simulation';

function drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function isRectVisible(x: number, y: number, w: number, h: number, vw: number, vh: number, pad = 32): boolean {
  return x + w >= -pad && x <= vw + pad && y + h >= -pad && y <= vh + pad;
}

function isCircleVisible(cx: number, cy: number, r: number, vw: number, vh: number, pad = 16): boolean {
  return cx + r >= -pad && cx - r <= vw + pad && cy + r >= -pad && cy - r <= vh + pad;
}

export function drawMode7Horizon(
  ctx: CanvasRenderingContext2D,
  width: number,
  horizonY: number,
  bottomY: number,
  scrollX: number,
  style: ArtStyleSpec,
  level: number,
  overrides: StyleOverrides = DEFAULT_STYLE_OVERRIDES
): void {
  const cA = applyStyleTint(style.palette[5], overrides);
  const cB = applyStyleTint(style.palette[8], overrides);
  const accent = applyStyleTint(style.palette[1], overrides, 0.35);
  const strips = 7;
  const bandH = Math.max(2, (bottomY - horizonY) / strips);

  for (let i = 0; i < strips; i += 1) {
    const y = horizonY + i * bandH;
    const ratio = (i + 1) / strips;
    ctx.fillStyle = i % 2 === 0 ? cA : cB;
    ctx.fillRect(0, y, width, bandH + 1);

    const spacing = 36 + ratio * 64;
    const shift = (scrollX * (0.4 + ratio)) % spacing;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let gx = -shift; gx < width; gx += spacing) {
      ctx.moveTo(gx, y);
      ctx.lineTo(gx + (gx - width * 0.5) * 0.14, y + bandH);
    }
    ctx.stroke();
  }

  ctx.fillStyle = applyStyleTint(style.palette[3], overrides, level === 3 ? 0.45 : 0.7);
  ctx.beginPath();
  ctx.arc(width * 0.78, horizonY - 22, 24, 0, Math.PI * 2);
  ctx.fill();
}

export function drawGroundTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  style: ArtStyleSpec,
  level: number,
  overrides: StyleOverrides = DEFAULT_STYLE_OVERRIDES
): void {
  ctx.fillStyle = applyStyleTint(style.palette[5], overrides);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = applyStyleTint(level === 3 ? style.palette[7] : style.palette[2], overrides);
  ctx.fillRect(x, y, w, 6);
  if (overrides.outline) {
    ctx.strokeStyle = applyStyleTint(style.palette[6], overrides, 0.4);
    ctx.lineWidth = overrides.strokeWidth;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.stroke();
  }
}

export function drawTreeAsset(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  scale: number,
  style: ArtStyleSpec,
  overrides: StyleOverrides = DEFAULT_STYLE_OVERRIDES
): void {
  ctx.fillStyle = applyStyleTint(style.palette[3], overrides, 0.75);
  ctx.fillRect(cx - 5 * scale, groundY - 30 * scale, 10 * scale, 30 * scale);
  ctx.fillStyle = applyStyleTint(style.palette[2], overrides);
  ctx.beginPath();
  ctx.arc(cx, groundY - 40 * scale, 18 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = applyStyleTint(style.palette[1], overrides, 0.6);
  ctx.beginPath();
  ctx.arc(cx - 6 * scale, groundY - 46 * scale, 11 * scale, 0, Math.PI * 2);
  ctx.fill();
}

export function drawGateAsset(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  unlocked: boolean,
  style: ArtStyleSpec,
  timeSec: number,
  overrides: StyleOverrides = DEFAULT_STYLE_OVERRIDES
): void {
  ctx.fillStyle = applyStyleTint(style.palette[9], overrides);
  drawRoundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  const pulse = unlocked ? 0.7 + 0.3 * Math.sin(timeSec * 5) : 0.35;
  ctx.fillStyle = applyStyleTint(unlocked ? style.palette[2] : style.palette[4], overrides, pulse);
  drawRoundRect(ctx, x + 6, y + 8, Math.max(4, w - 12), Math.max(4, h - 10), 8);
  ctx.fill();
}

export function drawBowoCharacter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  style: ArtStyleSpec,
  pose: CharacterAnimState,
  facing: number,
  timeSec: number,
  rig3d: boolean,
  yawRad = 0.25,
  cloakAngle = -0.15,
  overrides: StyleOverrides = DEFAULT_STYLE_OVERRIDES,
  customChar: GeneratedCharacterSpec | null = null
): void {
  const primaryHex = customChar?.primaryColor ?? style.palette[1];
  const cloakHex = customChar?.cloakColor ?? style.palette[2];
  const accentHex = customChar?.accentColor ?? style.palette[3];

  const bodyCol = applyStyleTint(primaryHex, overrides);
  const cloakCol = applyStyleTint(cloakHex, overrides);
  const accentCol = applyStyleTint(accentHex, overrides);
  const rimCol = applyStyleTint(style.palette[6], overrides);

  const bob =
    pose === 'walk'
      ? Math.abs(Math.sin(timeSec * 10)) * -4
      : pose === 'idle'
      ? Math.sin(timeSec * 3.5) * 2
      : pose === 'jump'
      ? -4
      : pose === 'dash'
      ? 1
      : 0;
  const yPos = cy + bob;

  if (overrides.shadow) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + size * 0.61, size * 0.55, size * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (customChar && customChar.spriteGrid.length === 12 && !rig3d) {
    const cell = (size * 1.15) / 12;
    const startX = cx - cell * 6;
    const startY = yPos - cell * 6;
    for (let r = 0; r < customChar.spriteGrid.length; r += 1) {
      const row = customChar.spriteGrid[r];
      for (let c = 0; c < row.length; c += 1) {
        const ch = row[c];
        if (ch === '.') continue;
        ctx.fillStyle = ch === 'H' ? accentCol : ch === 'C' ? cloakCol : bodyCol;
        const drawC = facing < 0 ? 11 - c : c;
        ctx.fillRect(startX + drawC * cell, startY + r * cell, cell + 0.5, cell + 0.5);
      }
    }
    return;
  }

  const cloakShift = Math.sin(cloakAngle) * size * 0.45;
  ctx.fillStyle = cloakCol;
  ctx.beginPath();
  ctx.moveTo(cx - facing * size * 0.1, yPos - size * 0.1);
  ctx.lineTo(cx - facing * (size * 0.65 + Math.abs(cloakShift)), yPos + size * 0.48);
  ctx.lineTo(cx + facing * size * 0.15, yPos + size * 0.42);
  ctx.closePath();
  ctx.fill();

  const slices = rig3d ? 5 : 1;
  const yawShift = rig3d ? Math.sin(yawRad) * 4.5 : 0;
  for (let s = 0; s < slices; s += 1) {
    const depth = s - (slices - 1) * 0.5;
    const sx = cx + depth * yawShift * 0.4;
    const sy = yPos - depth * 1.4;
    ctx.fillStyle = s === slices - 1 ? bodyCol : applyStyleTint(primaryHex, overrides, 0.78);
    drawRoundRect(ctx, sx - size * 0.32, sy - size * 0.18, size * 0.64, size * 0.58, 6);
    ctx.fill();
  }

  const headScale = style.id === 'chibi' ? 1.3 : 1;
  const headR = size * 0.32 * headScale;
  ctx.fillStyle = rimCol;
  ctx.beginPath();
  ctx.arc(cx + yawShift * 0.5, yPos - size * 0.44, headR, 0, Math.PI * 2);
  ctx.fill();
  if (overrides.outline) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.lineWidth = overrides.strokeWidth;
    ctx.stroke();
  }

  ctx.fillStyle = pose === 'hurt' ? '#f43f5e' : accentCol;
  ctx.beginPath();
  ctx.arc(cx + facing * headR * 0.36 + yawShift * 0.5, yPos - size * 0.44, headR * 0.25, 0, Math.PI * 2);
  ctx.fill();

  const atkRad = ((pose === 'attack' ? facing * 58 : facing * 12) * Math.PI) / 180;
  ctx.save();
  ctx.translate(cx + facing * size * 0.24, yPos);
  ctx.rotate(atkRad);
  ctx.fillStyle = accentCol;
  drawRoundRect(ctx, -2, -size * 0.42, 5, size * 0.62, 3);
  ctx.fill();
  ctx.restore();

  if (pose === 'attack') {
    ctx.strokeStyle = applyStyleTint(accentHex, overrides, 0.75);
    ctx.lineWidth = 4;
    ctx.beginPath();
    const startA = facing > 0 ? (-60 * Math.PI) / 180 : (120 * Math.PI) / 180;
    const endA = startA + (120 * Math.PI) / 180;
    ctx.ellipse(cx, yPos - size * 0.05, size * 0.85, size * 0.7, 0, startA, endA);
    ctx.stroke();
  }
}

export function drawEnemyEntity(
  ctx: CanvasRenderingContext2D,
  archetype: string,
  cx: number,
  cy: number,
  r: number,
  style: ArtStyleSpec,
  timeSec: number,
  flash: number,
  telegraphRatio: number,
  koProgress: number,
  bossPhase: number,
  overrides: StyleOverrides = DEFAULT_STYLE_OVERRIDES
): void {
  if (koProgress >= 0.99) return;
  const alpha = Math.min(1, Math.max(0, 1 - koProgress));
  const colHex =
    archetype === 'boss_kala'
      ? bossPhase >= 3
        ? style.palette[4]
        : style.palette[7]
      : archetype === 'sentinel'
      ? style.palette[3]
      : archetype === 'wisp'
      ? style.palette[1]
      : style.palette[4];
  const fill = flash > 0 ? `rgba(255,255,255,${alpha})` : applyStyleTint(colHex, overrides, alpha);

  if (telegraphRatio > 0) {
    ctx.strokeStyle = `rgba(251, 191, 36, ${Math.min(1, telegraphRatio) * 0.8})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  const bob = Math.sin(timeSec * 5 + cx * 0.03) * 3;
  ctx.fillStyle = fill;
  if (archetype === 'boss_kala') {
    ctx.beginPath();
    ctx.arc(cx, cy + bob, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx, cy + bob - r * 0.2, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    if (overrides.outline) {
      ctx.strokeStyle = `rgba(0,0,0,${alpha})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy + bob, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (archetype === 'sentinel') {
    drawRoundRect(ctx, cx - r, cy - r, r * 2, r * 2, 6);
    ctx.fill();
  } else if (archetype === 'wisp') {
    ctx.beginPath();
    ctx.arc(cx, cy + bob, r * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.7 * alpha})`;
    ctx.beginPath();
    ctx.arc(cx, cy + bob, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(cx, cy + bob * 0.5, r, r * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

const SKY_GRADIENT_CACHE = new WeakMap<CanvasRenderingContext2D, { key: string; grad: CanvasGradient }>();

export function drawGameWorld(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  world: GameWorld,
  style: ArtStyleSpec,
  renderMode: RenderMode,
  weather: WeatherKind,
  physicsDebug: boolean,
  overrides: StyleOverrides,
  hybridMode: HybridRender5Mode = 'hybrid_2_5d_billboard',
  perspective: PerspectiveConnectorId = '2_5d_parallax'
): void {
  const scaleX = w / 540;
  const scaleY = h / 380;
  const camX = world.cameraX;
  const tSec = world.time;

  const skyTop = applyStyleTint(world.level === 3 ? '#090414' : world.level === 2 ? '#0c192c' : style.palette[0], overrides);
  const skyBot = applyStyleTint(world.level === 3 ? '#1e1038' : world.level === 2 ? '#1b365d' : style.palette[5], overrides);
  const gradKey = `${w}x${h}|${skyTop}|${skyBot}`;
  let cachedSky = SKY_GRADIENT_CACHE.get(ctx);
  if (!cachedSky || cachedSky.key !== gradKey) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, skyTop);
    grad.addColorStop(1, skyBot);
    cachedSky = { key: gradKey, grad };
    SKY_GRADIENT_CACHE.set(ctx, cachedSky);
  }
  ctx.fillStyle = cachedSky.grad;
  ctx.fillRect(0, 0, w, h);

  if (hybridMode === 'raycast_pseudo3d' || perspective === 'fake_3d_raycast') {
    const cols = 24;
    const colW = w / cols;
    for (let c = 0; c < cols; c += 1) {
      const depth = 0.35 + 0.55 * Math.abs(Math.sin(c * 0.32 + camX * 0.008));
      const wallH = h * 0.52 * depth;
      const topY = (h - wallH) * 0.42;
      ctx.fillStyle = applyStyleTint(style.palette[5], overrides, Math.min(0.9, Math.max(0.25, 1 - depth * 0.5)));
      ctx.fillRect(c * colW, topY, colW + 1, wallH);
    }
  } else if (renderMode !== '2D') {
    drawMode7Horizon(ctx, w, h * 0.48, world.def.groundY * scaleY, camX * scaleX, style, world.level, overrides);
  }

  const groundScreenY = world.def.groundY * scaleY;
  drawGroundTile(ctx, 0, groundScreenY, w, h - groundScreenY, style, world.level, overrides);
  drawTreeAsset(ctx, (120 - camX) * scaleX, groundScreenY, scaleY * 0.9, style, overrides);
  drawTreeAsset(ctx, (520 - camX) * scaleX, groundScreenY, scaleY * 1.05, style, overrides);

  ctx.fillStyle = applyStyleTint(style.palette[2], overrides);
  for (const plat of world.def.platforms) {
    const sx = (plat.x - camX) * scaleX;
    const sy = plat.y * scaleY;
    const sw = plat.w * scaleX;
    const sh = plat.h * scaleY;
    if (!isRectVisible(sx, sy, sw, sh, w, h, 32)) continue;
    drawRoundRect(ctx, sx, sy, sw, sh, 4);
    ctx.fill();
  }

  ctx.fillStyle = applyStyleTint(style.palette[7], overrides, 0.85);
  for (const obs of world.obstacles) {
    const sx = (obs.x - camX) * scaleX;
    const sy = obs.y * scaleY;
    const sw = obs.w * scaleX;
    const sh = obs.h * scaleY;
    if (!isRectVisible(sx, sy, sw, sh, w, h, 24)) continue;
    drawRoundRect(ctx, sx, sy, sw, sh, 6);
    ctx.fill();
  }

  const gateX = (world.def.gate.x - camX) * scaleX;
  const gateY = world.def.gate.y * scaleY;
  const gateW = world.def.gate.w * scaleX;
  const gateH = world.def.gate.h * scaleY;
  if (isRectVisible(gateX, gateY, gateW, gateH, w, h, 48)) {
    drawGateAsset(ctx, gateX, gateY, gateW, gateH, world.gateUnlocked, style, tSec, overrides);
  }

  for (const sw of world.switches) {
    const sx = (sw.x - camX) * scaleX;
    const sy = sw.y * scaleY;
    const swW = 28 * scaleX;
    const swH = 8 * scaleY;
    if (!isRectVisible(sx - 14 * scaleX, sy - 8 * scaleY, swW, swH, w, h, 16)) continue;
    ctx.fillStyle = sw.active ? '#34d399' : '#f59e0b';
    drawRoundRect(ctx, sx - 14 * scaleX, sy - 8 * scaleY, swW, swH, 3);
    ctx.fill();
  }

  for (const sh of world.shards) {
    if (sh.collected) continue;
    const sx = (sh.x - camX) * scaleX;
    const sy = (sh.y + Math.sin(tSec * 4 + sh.id) * 4) * scaleY;
    if (!isCircleVisible(sx, sy, 9 * scaleX, w, h, 12)) continue;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(sx, sy, 9 * scaleX, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, 4 * scaleX, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#fbbf24';
  for (const coin of world.coins) {
    if (coin.collected) continue;
    const sx = (coin.x - camX) * scaleX;
    const sy = coin.y * scaleY;
    if (!isCircleVisible(sx, sy, 6 * scaleX, w, h, 10)) continue;
    ctx.beginPath();
    ctx.arc(sx, sy, 6 * scaleX, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const note of world.beatNotes) {
    if (note.hit || note.missed) continue;
    const nx = (note.x - camX) * scaleX;
    const ny = (200 + note.lane * 52) * scaleY;
    if (!isCircleVisible(nx, ny, 11 * scaleX, w, h, 12)) continue;
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(nx, ny, 11 * scaleX, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(nx, ny, 5 * scaleX, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#38bdf8';
  for (const t of world.turrets) {
    const tx = (t.x - camX) * scaleX;
    const ty = t.y * scaleY;
    if (!isCircleVisible(tx, ty, 12 * scaleX, w, h, 16)) continue;
    ctx.beginPath();
    ctx.arc(tx, ty, 12 * scaleX, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const e of world.enemies) {
    const ex = (e.x - camX) * scaleX;
    const ey = e.y * scaleY;
    if (!isRectVisible(ex - e.w * 0.5 * scaleX, ey - e.h * 0.5 * scaleY, e.w * scaleX, e.h * scaleY, w, h, 60)) continue;
    drawEnemyEntity(ctx, e.archetype, ex, ey, e.w * 0.5 * scaleX, style, tSec, e.hurtFlash, e.telegraphTimer, e.koProgress, e.bossPhase, overrides);
  }

  if (world.companion.active) {
    const lx = (world.companion.x - camX) * scaleX;
    const ly = (world.companion.y + Math.sin(tSec * 6) * 5) * scaleY;
    if (isCircleVisible(lx, ly, 14 * scaleX, w, h, 16)) {
      ctx.fillStyle = 'rgba(52, 211, 153, 0.35)';
      ctx.beginPath();
      ctx.arc(lx, ly, 14 * scaleX, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6ee7b7';
      ctx.beginPath();
      ctx.arc(lx, ly, 7 * scaleX, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const px = (world.player.x + world.player.w * 0.5 - camX) * scaleX;
  const py = (world.player.y + world.player.h * 0.5) * scaleY;
  drawBowoCharacter(
    ctx,
    px,
    py,
    28 * scaleY,
    style,
    world.player.animState,
    world.player.facing,
    tSec,
    renderMode === '3D-Stack',
    Math.sin(tSec * 2) * 0.35,
    world.player.cloakAngle,
    overrides,
    world.customCharacter
  );

  for (const pr of world.projectiles) {
    const sx = (pr.x - camX) * scaleX;
    const sy = pr.y * scaleY;
    if (!isCircleVisible(sx, sy, pr.r * scaleX, w, h, 12)) continue;
    ctx.fillStyle = pr.fromPlayer ? '#38bdf8' : '#f43f5e';
    ctx.beginPath();
    ctx.arc(sx, sy, pr.r * scaleX, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const p of world.particles) {
    const sx = (p.x - camX) * scaleX;
    const sy = p.y * scaleY;
    const pr = p.size * scaleX;
    if (!isCircleVisible(sx, sy, pr, w, h, 8)) continue;
    const a = Math.min(1, Math.max(0, p.life / Math.max(0.01, p.maxLife)));
    ctx.fillStyle = `rgba(253, 224, 71, ${a})`;
    ctx.beginPath();
    ctx.arc(sx, sy, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  if (weather === 'Hujan') {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 24; i += 1) {
      const rx = (i * 53 + Math.floor(tSec * 260)) % Math.max(1, Math.floor(w));
      const ry = (i * 37 + Math.floor(tSec * 480)) % Math.max(1, Math.floor(h));
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6, ry + 16);
    }
    ctx.stroke();
  } else if (weather === 'Salju') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    for (let i = 0; i < 24; i += 1) {
      const rx = (i * 61 + Math.floor(tSec * 45)) % Math.max(1, Math.floor(w));
      const ry = (i * 41 + Math.floor(tSec * 90)) % Math.max(1, Math.floor(h));
      ctx.moveTo(rx + 2.5, ry);
      ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  if (physicsDebug) {
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.5;
    ctx.strokeRect((world.player.x - camX) * scaleX, world.player.y * scaleY, world.player.w * scaleX, world.player.h * scaleY);
    ctx.strokeStyle = '#f43f5e';
    for (const e of world.enemies) {
      if (e.dead) continue;
      ctx.strokeRect((e.x - e.w * 0.5 - camX) * scaleX, (e.y - e.h * 0.5) * scaleY, e.w * scaleX, e.h * scaleY);
    }
  }

  if (overrides.scanline) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let sy = 0; sy < h; sy += 4) {
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
    }
    ctx.stroke();
  }
}

export function drawSceneEditorCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  entities: SceneEntityNode[],
  selectedId: string,
  selectedMultiIds: string[]
): void {
  const sx = w / 360;
  const sy = h / 240;
  ctx.fillStyle = '#070e1c';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(30, 41, 59, 0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 0; gx < 360; gx += 30) {
    ctx.moveTo(gx * sx, 0);
    ctx.lineTo(gx * sx, h);
  }
  for (let gy = 0; gy < 240; gy += 30) {
    ctx.moveTo(0, gy * sy);
    ctx.lineTo(w, gy * sy);
  }
  ctx.stroke();

  for (const node of entities) {
    if (!node.visible) continue;
    const cx = node.x * sx;
    const cy = node.y * sy;
    const isSel = node.id === selectedId || selectedMultiIds.includes(node.id);
    const col =
      node.kind === 'player'
        ? '#38bdf8'
        : node.kind === 'enemy'
        ? '#f43f5e'
        : node.kind === 'companion'
        ? '#34d399'
        : node.kind === 'container'
        ? '#a78bfa'
        : node.kind === 'pickup'
        ? '#fbbf24'
        : '#94a3b8';

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((node.rotationDeg * Math.PI) / 180);

    if (node.collider.kind === 'circle') {
      const r = node.collider.radius * node.scaleX * sx;
      ctx.fillStyle = `${col}38`;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isSel ? '#fde047' : col;
      ctx.lineWidth = isSel ? 2.5 : 1.4;
      ctx.stroke();
    } else if (node.collider.kind === 'polygon') {
      const r = node.collider.radius * node.scaleX * sx;
      ctx.fillStyle = `${col}38`;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.9, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.9, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = isSel ? '#fde047' : col;
      ctx.lineWidth = isSel ? 2.5 : 1.4;
      ctx.stroke();
    } else {
      const bw = node.collider.width * node.scaleX * sx;
      const bh = node.collider.height * node.scaleY * sy;
      ctx.fillStyle = `${col}38`;
      ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
      ctx.strokeStyle = isSel ? '#fde047' : col;
      ctx.lineWidth = isSel ? 2.5 : 1.4;
      ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
    }

    ctx.restore();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '10px sans-serif';
    ctx.fillText(node.name.slice(0, 14), cx - 22, cy - 16);
  }
}

export function drawArenaCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  arena: ArenaWorld,
  showAiPath: boolean
): void {
  const sx = w / 360;
  const sy = h / 240;
  ctx.fillStyle = arena.hitFlashTimer > 0 ? '#2b0d17' : '#081020';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(30, 41, 59, 0.6)';
  ctx.strokeRect(18 * sx, 18 * sy, 324 * sx, 204 * sy);

  if (showAiPath && arena.aiPath.length >= 2) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(arena.aiPath[0][0] * sx, arena.aiPath[0][1] * sy);
    ctx.lineTo(arena.aiPath[1][0] * sx, arena.aiPath[1][1] * sy);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  for (const it of arena.items) {
    if (it.collected) continue;
    ctx.fillStyle = it.kind === 'potion' ? '#f43f5e' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(it.x * sx, it.y * sy, 7 * sx, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const e of arena.enemies) {
    if (e.dead) continue;
    const ex = e.x * sx;
    const ey = e.y * sy;
    const er = (e.isBoss ? 20 : 12) * sx;
    if (e.telegraph > 0) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ex, ey, er + 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = e.hurtFlash > 0 ? '#ffffff' : e.isBoss ? '#a855f7' : '#f43f5e';
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
  }

  if (arena.mode === 'coplay') {
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(arena.companion.x * sx, arena.companion.y * sy, 9 * sx, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(arena.player.x * sx, arena.player.y * sy, 12 * sx, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(arena.player.x * sx + 4, arena.player.y * sy - 2, 4 * sx, 0, Math.PI * 2);
  ctx.fill();
}
