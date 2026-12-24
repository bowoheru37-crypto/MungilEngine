/**
 * AI Arena Simulation (Solo / Co-Play Companion / VS)
 * Logical coordinate space: 360 x 240 with bounded movement, 15Hz AI steering, and tactile combat feedback.
 */

import { clamp } from './runtime/core.ts';
import type {
  ArenaCoachDirective,
  ArenaCompanionOrder,
  ArenaMode,
  ArtStyleId,
} from './types';

export const ARENA_WIDTH = 360;
export const ARENA_HEIGHT = 240;

export interface ArenaPlayer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  facing: 1 | -1;
  attackCd: number;
  dashCd: number;
  healCd: number;
  invulnSec: number;
}

export interface ArenaCompanion {
  x: number;
  y: number;
  /** Actual fixed-step movement velocity, used by directional sprite resolution. */
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  actionCd: number;
}

export interface ArenaEnemy {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  isBoss: boolean;
  dead: boolean;
  hurtFlash: number;
  attackCd: number;
}

export interface ArenaItem {
  id: number;
  x: number;
  y: number;
  kind: 'potion' | 'shard';
  collected: boolean;
}

export interface ArenaWorld {
  mode: ArenaMode;
  title: string;
  styleId: ArtStyleId;
  status: 'playing' | 'victory' | 'gameover';
  score: number;
  tickCount: number;
  elapsedSec: number;
  aiThinkText: string;
  logText: string;
  aiPath: Array<{ x: number; y: number }>;
  player: ArenaPlayer;
  companion: ArenaCompanion;
  enemies: ArenaEnemy[];
  items: ArenaItem[];
}

export function createArenaWorld(
  mode: ArenaMode,
  opts: {
    title?: string;
    styleId?: ArtStyleId;
    enemies?: number;
    items?: number;
  } = {}
): ArenaWorld {
  const enemyCount = Math.max(1, Math.min(8, opts.enemies ?? (mode === 'vs' ? 3 : 3)));
  const itemCount = Math.max(1, Math.min(10, opts.items ?? 4));

  const enemies: ArenaEnemy[] = [];
  for (let i = 0; i < enemyCount; i++) {
    const isBoss = i === enemyCount - 1 && (enemyCount >= 2 || mode === 'vs');
    enemies.push({
      id: i + 1,
      x: 245 + (i % 3) * 32,
      y: 62 + i * Math.floor(110 / Math.max(1, enemyCount - 1 || 1)),
      vx: 0,
      vy: 0,
      hp: isBoss ? 120 : 55,
      maxHp: isBoss ? 120 : 55,
      isBoss,
      dead: false,
      hurtFlash: 0,
      attackCd: 0.9 + i * 0.25,
    });
  }

  const items: ArenaItem[] = [];
  for (let i = 0; i < itemCount; i++) {
    items.push({
      id: i + 1,
      x: 95 + ((i * 67) % 190),
      y: 48 + ((i * 53) % 145),
      kind: i === 0 ? 'potion' : 'shard',
      collected: false,
    });
  }

  const modeLabel =
    mode === 'coplay' ? 'AI Co-Play' : mode === 'vs' ? 'AI VS Duel' : 'Solo Survival';

  return {
    mode,
    title: opts.title ?? 'Mungil AI Arena',
    styleId: opts.styleId ?? 'pixel',
    status: 'playing',
    score: 0,
    tickCount: 0,
    elapsedSec: 0,
    aiThinkText: `${modeLabel} ready · Qolbu Bot scanning targets`,
    logText: `Entered ${modeLabel} arena (${enemyCount} foes, ${itemCount} pickups).`,
    aiPath: [
      { x: 68, y: 120 },
      { x: enemies[0]?.x ?? 250, y: enemies[0]?.y ?? 120 },
    ],
    player: {
      x: 68,
      y: ARENA_HEIGHT * 0.5,
      vx: 0,
      vy: 0,
      hp: 100,
      maxHp: 100,
      facing: 1,
      attackCd: 0,
      dashCd: 0,
      healCd: 0,
      invulnSec: 0,
    },
    companion: {
      x: 48,
      y: ARENA_HEIGHT * 0.5 + 24,
      vx: 0,
      vy: 0,
      hp: 90,
      maxHp: 90,
      actionCd: 0,
    },
    enemies,
    items,
  };
}

export function triggerArenaPlayerAction(
  arena: ArenaWorld,
  action: 'attack' | 'dash' | 'heal'
): boolean {
  if (arena.status !== 'playing') return false;
  const p = arena.player;

  if (action === 'attack') {
    if (p.attackCd > 0) return false;
    p.attackCd = 0.28;
    let hits = 0;
    for (const enemy of arena.enemies) {
      if (enemy.dead) continue;
      const dist = Math.hypot(enemy.x - p.x, enemy.y - p.y);
      if (dist <= 64) {
        const dmg = 26;
        enemy.hp = Math.max(0, enemy.hp - dmg);
        enemy.hurtFlash = 0.22;
        const d = dist || 1;
        enemy.vx += ((enemy.x - p.x) / d) * 85;
        enemy.vy += ((enemy.y - p.y) / d) * 85;
        hits += 1;
        arena.score += 35;
        if (enemy.hp <= 0) {
          enemy.dead = true;
          arena.score += enemy.isBoss ? 220 : 100;
        }
      }
    }
    arena.logText = hits > 0 ? `Arena Slash hit ${hits} target${hits > 1 ? 's' : ''}!` : 'Arena Slash swung!';
    if (arena.enemies.every((e) => e.dead)) {
      arena.status = 'victory';
      arena.logText = `Arena Cleared! Score ${arena.score}`;
    }
    return true;
  }

  if (action === 'dash') {
    if (p.dashCd > 0) return false;
    p.dashCd = 0.75;
    p.invulnSec = Math.max(p.invulnSec, 0.28);
    p.vx = p.facing * 260;
    arena.logText = 'Arena Dash burst!';
    return true;
  }

  if (action === 'heal') {
    if (p.healCd > 0 || p.hp >= p.maxHp) return false;
    p.healCd = 3.2;
    p.hp = Math.min(p.maxHp, p.hp + 25);
    arena.logText = 'Recovered +25 HP!';
    return true;
  }

  return false;
}

export function stepArenaWorld(
  arena: ArenaWorld,
  dtSec: number,
  input: { moveX: number; moveY: number },
  opts: {
    coachDirective: ArenaCoachDirective;
    companionOrder: ArenaCompanionOrder;
    speedMul: number;
  }
): void {
  if (arena.status !== 'playing') return;

  const dt = Math.min(0.05, Math.max(0.005, dtSec)) * Math.max(0.25, Math.min(2.5, opts.speedMul || 1));
  arena.tickCount += 1;
  arena.elapsedSec += dt;

  const p = arena.player;
  p.attackCd = Math.max(0, p.attackCd - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.healCd = Math.max(0, p.healCd - dt);
  p.invulnSec = Math.max(0, p.invulnSec - dt);

  const mag = Math.hypot(input.moveX, input.moveY);
  const nx = mag > 1 ? input.moveX / mag : input.moveX;
  const ny = mag > 1 ? input.moveY / mag : input.moveY;
  const speed = 118;
  p.vx += (nx * speed - p.vx) * Math.min(1, dt * 10);
  p.vy += (ny * speed - p.vy) * Math.min(1, dt * 10);
  if (Math.abs(nx) > 0.1) p.facing = nx >= 0 ? 1 : -1;

  p.x = clamp(p.x + p.vx * dt, 16, ARENA_WIDTH - 16);
  p.y = clamp(p.y + p.vy * dt, 18, ARENA_HEIGHT - 18);

  // Pickups
  for (const item of arena.items) {
    if (item.collected) continue;
    if (Math.hypot(item.x - p.x, item.y - p.y) <= 18) {
      item.collected = true;
      if (item.kind === 'potion') {
        p.hp = Math.min(p.maxHp, p.hp + 20);
        arena.score += 30;
        arena.logText = 'Picked up Sun Potion (+20 HP)';
      } else {
        arena.score += 60;
        arena.logText = 'Collected Arena Shard (+60)';
      }
    }
  }

  // Zero-allocation scans for nearest active enemy and nearest uncollected item
  const comp = arena.companion;
  comp.actionCd = Math.max(0, comp.actionCd - dt);
  comp.vx = 0;
  comp.vy = 0;

  let activeEnemyCount = 0;
  let nearestEnemyToComp: ArenaEnemy | null = null;
  let nearestEnemyToCompDistSq = Infinity;
  let nearestEnemyToPlayer: ArenaEnemy | null = null;
  let nearestEnemyToPlayerDistSq = Infinity;
  for (let i = 0; i < arena.enemies.length; i++) {
    const enemy = arena.enemies[i]!;
    if (enemy.dead) continue;
    activeEnemyCount += 1;
    const cdx = enemy.x - comp.x;
    const cdy = enemy.y - comp.y;
    const cdSq = cdx * cdx + cdy * cdy;
    if (cdSq < nearestEnemyToCompDistSq) {
      nearestEnemyToCompDistSq = cdSq;
      nearestEnemyToComp = enemy;
    }
    const pdx = enemy.x - p.x;
    const pdy = enemy.y - p.y;
    const pdSq = pdx * pdx + pdy * pdy;
    if (pdSq < nearestEnemyToPlayerDistSq) {
      nearestEnemyToPlayerDistSq = pdSq;
      nearestEnemyToPlayer = enemy;
    }
  }

  let nearestItem: ArenaItem | null = null;
  let nearestItemDistSq = Infinity;
  for (let i = 0; i < arena.items.length; i++) {
    const item = arena.items[i]!;
    if (item.collected) continue;
    const dx = item.x - comp.x;
    const dy = item.y - comp.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < nearestItemDistSq) {
      nearestItemDistSq = dSq;
      nearestItem = item;
    }
  }

  const setAiPath = (x0: number, y0: number, x1: number, y1: number) => {
    if (arena.aiPath.length < 2) {
      arena.aiPath.length = 0;
      arena.aiPath.push({ x: x0, y: y0 }, { x: x1, y: y1 });
    } else {
      arena.aiPath[0]!.x = x0;
      arena.aiPath[0]!.y = y0;
      arena.aiPath[1]!.x = x1;
      arena.aiPath[1]!.y = y1;
      arena.aiPath.length = 2;
    }
  };

  if (arena.mode === 'coplay') {
    let targetX = p.x - p.facing * 26;
    let targetY = p.y + 18;
    let think = `Coach:${opts.coachDirective} · Order:${opts.companionOrder}`;

    const needsAutoHeal =
      (opts.companionOrder === 'Heal' && p.hp < p.maxHp) ||
      (opts.coachDirective === 'Bertahan' && p.hp < p.maxHp * 0.55);

    if (needsAutoHeal && comp.actionCd <= 0) {
      p.hp = Math.min(p.maxHp, p.hp + 12);
      comp.actionCd = 3.5;
      think = 'Companion cast Lantern Heal (+12 HP)';
      arena.logText = think;
    } else if (
      (opts.companionOrder === 'Ambil Item' || opts.coachDirective === 'Farming') &&
      nearestItem !== null
    ) {
      targetX = nearestItem.x;
      targetY = nearestItem.y;
      think = `Companion fetching ${nearestItem.kind}`;
      if (nearestItemDistSq <= 14 * 14) {
        nearestItem.collected = true;
        if (nearestItem.kind === 'potion') {
          if (p.hp < p.maxHp) {
            p.hp = Math.min(p.maxHp, p.hp + 20);
          } else {
            comp.hp = Math.min(comp.maxHp, comp.hp + 20);
          }
          arena.score += 30;
          arena.logText = 'Companion delivered Sun Potion (+20 HP)';
        } else {
          arena.score += 60;
          arena.logText = 'Companion collected Arena Shard (+60)';
        }
      }
    } else if (
      opts.companionOrder === 'Bertahan' &&
      nearestEnemyToPlayer !== null &&
      nearestEnemyToPlayerDistSq <= 96 * 96
    ) {
      targetX = nearestEnemyToPlayer.x;
      targetY = nearestEnemyToPlayer.y;
      think = `Companion peeling nearest ${nearestEnemyToPlayer.isBoss ? 'Boss' : 'Foe'}`;
      if (Math.hypot(nearestEnemyToPlayer.x - comp.x, nearestEnemyToPlayer.y - comp.y) <= 28 && comp.actionCd <= 0) {
        comp.actionCd = 0.85;
        nearestEnemyToPlayer.hp = Math.max(0, nearestEnemyToPlayer.hp - 12);
        nearestEnemyToPlayer.hurtFlash = 0.16;
        const kdx = nearestEnemyToPlayer.x - p.x;
        const kdy = nearestEnemyToPlayer.y - p.y;
        const kd = Math.hypot(kdx, kdy) || 1;
        nearestEnemyToPlayer.vx += (kdx / kd) * 65;
        nearestEnemyToPlayer.vy += (kdy / kd) * 65;
        if (nearestEnemyToPlayer.hp <= 0) {
          nearestEnemyToPlayer.dead = true;
          arena.score += nearestEnemyToPlayer.isBoss ? 200 : 85;
        }
      }
    } else if (
      (opts.companionOrder === 'Serang' || opts.coachDirective === 'Agresif') &&
      nearestEnemyToComp !== null
    ) {
      targetX = nearestEnemyToComp.x;
      targetY = nearestEnemyToComp.y;
      think = `Companion engaging ${nearestEnemyToComp.isBoss ? 'Boss' : 'Foe'}`;
      if (nearestEnemyToCompDistSq <= 28 * 28 && comp.actionCd <= 0) {
        comp.actionCd = 0.85;
        nearestEnemyToComp.hp = Math.max(0, nearestEnemyToComp.hp - 14);
        nearestEnemyToComp.hurtFlash = 0.16;
        if (nearestEnemyToComp.hp <= 0) {
          nearestEnemyToComp.dead = true;
          arena.score += nearestEnemyToComp.isBoss ? 200 : 85;
        }
      }
    }

    const dx = targetX - comp.x;
    const dy = targetY - comp.y;
    const d = Math.hypot(dx, dy);
    if (d > 2) {
      const cSpeed = 95;
      const stepDistance = Math.min(d, cSpeed * dt);
      const nextX = clamp(comp.x + (dx / d) * stepDistance, 16, ARENA_WIDTH - 16);
      const nextY = clamp(comp.y + (dy / d) * stepDistance, 18, ARENA_HEIGHT - 18);
      comp.vx = (nextX - comp.x) / dt;
      comp.vy = (nextY - comp.y) / dt;
      comp.x = nextX;
      comp.y = nextY;
    }
    arena.aiThinkText = think;
    setAiPath(comp.x, comp.y, targetX, targetY);
  } else if (activeEnemyCount > 0 && nearestEnemyToPlayer !== null) {
    arena.aiThinkText = `${arena.mode === 'vs' ? 'Rival AI' : 'Wave AI'} · ${activeEnemyCount} foes active`;
    setAiPath(p.x, p.y, nearestEnemyToPlayer.x, nearestEnemyToPlayer.y);
  } else {
    arena.aiPath.length = 0;
  }

  // Enemy updates with pairwise separation so packs stay legible on small mobile screens
  const enemyCount = arena.enemies.length;
  for (let ei = 0; ei < enemyCount; ei++) {
    const enemy = arena.enemies[ei]!;
    if (enemy.dead) continue;
    enemy.hurtFlash = Math.max(0, enemy.hurtFlash - dt);
    enemy.attackCd = Math.max(0, enemy.attackCd - dt);

    const dx = p.x - enemy.x;
    const dy = p.y - enemy.y;
    const dist = Math.hypot(dx, dy) || 1;
    const eSpeed = enemy.isBoss ? 44 : 58;

    let sepX = 0;
    let sepY = 0;
    for (let oi = 0; oi < enemyCount; oi++) {
      if (oi === ei) continue;
      const other = arena.enemies[oi]!;
      if (other.dead) continue;
      const odx = enemy.x - other.x;
      const ody = enemy.y - other.y;
      const odSq = odx * odx + ody * ody;
      const minSep = enemy.isBoss || other.isBoss ? 30 : 22;
      if (odSq > 0.001 && odSq < minSep * minSep) {
        const od = Math.sqrt(odSq);
        const push = (minSep - od) / minSep;
        sepX += (odx / od) * push * 52;
        sepY += (ody / od) * push * 52;
      }
    }

    const steer = Math.min(1, dt * 4);
    enemy.vx += ((dx / dist) * eSpeed + sepX - enemy.vx) * steer;
    enemy.vy += ((dy / dist) * eSpeed + sepY - enemy.vy) * steer;
    enemy.x = clamp(enemy.x + enemy.vx * dt, 18, ARENA_WIDTH - 18);
    enemy.y = clamp(enemy.y + enemy.vy * dt, 18, ARENA_HEIGHT - 18);

    const postDist = Math.hypot(p.x - enemy.x, p.y - enemy.y);
    if (postDist <= 20 && enemy.attackCd <= 0 && p.invulnSec <= 0) {
      enemy.attackCd = enemy.isBoss ? 1.15 : 1.35;
      const dmg = enemy.isBoss ? 12 : 8;
      p.hp = Math.max(0, p.hp - dmg);
      p.invulnSec = 0.45;
      arena.logText = `${enemy.isBoss ? 'Boss' : 'Sentinel'} dealt -${dmg} HP!`;
    }
  }

  if (p.hp <= 0) {
    arena.status = 'gameover';
    arena.logText = 'Defeated in Arena! Press Start to retry.';
  } else if (arena.enemies.every((e) => e.dead)) {
    arena.status = 'victory';
    arena.logText = `Arena Victory! Score ${arena.score}`;
  }
}
