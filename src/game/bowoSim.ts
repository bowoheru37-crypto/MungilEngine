import { applyPhysicsPreset, createPhysicsConfig, validateMoveBounds } from '../engine/engineCore';
import { UniformSpatialGrid } from '../engine/runtime/spatial';
import type {
  ArtStyleId,
  CollisionShapeKind,
  EntityPhysicsConfig,
  PhysicsPresetId,
  SceneEntityNode,
} from '../engine/types';

export const WORLD_WIDTH = 960;
export const WORLD_HEIGHT = 540;
export const MAX_POOLED_PARTICLES = 64;
export const MAX_POOLED_POPUPS = 16;

/** Canonical gameplay timings shared by the Bowo simulation and its 2D animation atlas. */
export const BOWO_PLAYER_JUMP_INITIAL_VELOCITY = 295;
export const BOWO_WORLD_GRAVITY = 860;
export const BOWO_PLAYER_ATTACK_ANIMATION_SECONDS = 0.18;
export const BOWO_ENEMY_TELEGRAPH_SECONDS = 0.25;
export const BOWO_PLAYER_JUMP_FLIGHT_SECONDS =
  (2 * BOWO_PLAYER_JUMP_INITIAL_VELOCITY) / BOWO_WORLD_GRAVITY;

export type BowoActionAnimationKey = 'jump' | 'attack';

/**
 * Returns action-local elapsed time from authoritative fixed-step simulation state.
 * This deliberately avoids wall-clock/asset-assignment time so one-shot clips restart
 * at frame zero every time the action is triggered.
 */
export function getBowoActionAnimationElapsedMs(
  player: Pick<BowoWorldState['player'], 'jumpVz' | 'slashAnimSec'>,
  animationKey: BowoActionAnimationKey,
): number {
  if (animationKey === 'attack') {
    const remaining = Number.isFinite(player.slashAnimSec)
      ? Math.max(0, Math.min(BOWO_PLAYER_ATTACK_ANIMATION_SECONDS, player.slashAnimSec))
      : 0;
    return (BOWO_PLAYER_ATTACK_ANIMATION_SECONDS - remaining) * 1000;
  }
  const velocity = Number.isFinite(player.jumpVz)
    ? player.jumpVz
    : BOWO_PLAYER_JUMP_INITIAL_VELOCITY;
  const elapsed = (BOWO_PLAYER_JUMP_INITIAL_VELOCITY - velocity) / BOWO_WORLD_GRAVITY;
  return Math.max(0, Math.min(BOWO_PLAYER_JUMP_FLIGHT_SECONDS, elapsed)) * 1000;
}

export type BowoGameStatus = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export interface BowoEnemy {
  id: number;
  name: string;
  kind: 'slime' | 'sentinel' | 'wisp';
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  hurtFlash: number;
  telegraph: number;
  attackCd: number;
  dead: boolean;
  physics: EntityPhysicsConfig;
}

export interface BowoShard {
  id: number;
  x: number;
  y: number;
  kind: 'shard' | 'potion';
  collected: boolean;
}

export interface BowoHazardZone {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  physics: EntityPhysicsConfig;
}

export interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface PooledPopup {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
}

export interface BowoAudioEvents {
  slash: boolean;
  hit: boolean;
  heavyHit: boolean;
  enemyHit: boolean;
  jump: boolean;
  dash: boolean;
  heal: boolean;
  shard: boolean;
  coin: boolean;
  potion: boolean;
  gateOpened: boolean;
  levelUp: boolean;
  victory: boolean;
  gameover: boolean;
}

export interface BowoInputState {
  moveX: number;
  moveY: number;
  attackPressed: boolean;
  dashPressed: boolean;
  healPressed: boolean;
  jumpPressed?: boolean;
}

export interface BowoWorldState {
  title: string;
  styleId: ArtStyleId;
  status: BowoGameStatus;
  level: number;
  maxLevels: number;
  score: number;
  shardsCollected: number;
  shardsTarget: number;
  elapsedSec: number;
  hitstopSec: number;
  shakeIntensity: number;
  gateOpen: boolean;
  gateX: number;
  gateY: number;
  player: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    jumpZ: number;
    jumpVz: number;
    grounded: boolean;
    hp: number;
    maxHp: number;
    facing: 1 | -1;
    attackCd: number;
    dashCd: number;
    healCd: number;
    invulnSec: number;
    slashAnimSec: number;
    squash: number;
    physics: EntityPhysicsConfig;
  };
  enemies: BowoEnemy[];
  shards: BowoShard[];
  zones: BowoHazardZone[];
  particles: PooledParticle[];
  particleCursor: number;
  popups: PooledPopup[];
  popupCursor: number;
  events: BowoAudioEvents;
  lastEventText: string;
}

function createParticlePool(): PooledParticle[] {
  const pool: PooledParticle[] = [];
  for (let i = 0; i < MAX_POOLED_PARTICLES; i++) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.4,
      color: '#fbbf24',
      size: 4,
    });
  }
  return pool;
}

function createPopupPool(): PooledPopup[] {
  const pool: PooledPopup[] = [];
  for (let i = 0; i < MAX_POOLED_POPUPS; i++) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      vy: -26,
      life: 0,
      maxLife: 0.7,
      text: '',
      color: '#fef08a',
    });
  }
  return pool;
}

function createEmptyEvents(): BowoAudioEvents {
  return {
    slash: false,
    hit: false,
    heavyHit: false,
    enemyHit: false,
    jump: false,
    dash: false,
    heal: false,
    shard: false,
    coin: false,
    potion: false,
    gateOpened: false,
    levelUp: false,
    victory: false,
    gameover: false,
  };
}

export function clearBowoEvents(ev: BowoAudioEvents): void {
  ev.slash = false;
  ev.hit = false;
  ev.heavyHit = false;
  ev.enemyHit = false;
  ev.jump = false;
  ev.dash = false;
  ev.heal = false;
  ev.shard = false;
  ev.coin = false;
  ev.potion = false;
  ev.gateOpened = false;
  ev.levelUp = false;
  ev.victory = false;
  ev.gameover = false;
}

export function spawnPooledParticle(
  world: BowoWorldState,
  x: number,
  y: number,
  vx: number,
  vy: number,
  color: string,
  size = 4,
  maxLife = 0.38
): void {
  const idx = world.particleCursor % MAX_POOLED_PARTICLES;
  world.particleCursor = (world.particleCursor + 1) % MAX_POOLED_PARTICLES;
  const p = world.particles[idx];
  p.active = true;
  p.x = x;
  p.y = y;
  p.vx = vx;
  p.vy = vy;
  p.life = maxLife;
  p.maxLife = maxLife;
  p.color = color;
  p.size = size;
}

export function spawnPooledPopup(
  world: BowoWorldState,
  x: number,
  y: number,
  text: string,
  color = '#fef08a',
  maxLife = 0.65
): void {
  const idx = world.popupCursor % MAX_POOLED_POPUPS;
  world.popupCursor = (world.popupCursor + 1) % MAX_POOLED_POPUPS;
  const pop = world.popups[idx];
  pop.active = true;
  pop.x = x;
  pop.y = y;
  pop.vy = -28;
  pop.life = maxLife;
  pop.maxLife = maxLife;
  pop.text = text;
  pop.color = color;
}

function buildLevelEntities(level: number): {
  enemies: BowoEnemy[];
  shards: BowoShard[];
  zones: BowoHazardZone[];
  shardsTarget: number;
} {
  const shardsTarget = 4 + level;
  const shards: BowoShard[] = [];
  for (let i = 0; i < shardsTarget + 1; i++) {
    const isPotion = i === shardsTarget;
    shards.push({
      id: i + 1,
      x: 180 + ((i * 145 + level * 40) % (WORLD_WIDTH - 280)),
      y: 95 + ((i * 97 + level * 55) % (WORLD_HEIGHT - 190)),
      kind: isPotion ? 'potion' : 'shard',
      collected: false,
    });
  }

  const enemyCount = 2 + level;
  const enemies: BowoEnemy[] = [];
  for (let i = 0; i < enemyCount; i++) {
    const isBoss = level === 3 && i === enemyCount - 1;
    const isSlime = !isBoss && i % 2 === 0;
    const preset: PhysicsPresetId = isBoss ? 'Heavy' : isSlime ? 'Bouncy' : 'Default';
    const shape: CollisionShapeKind = isBoss ? 'aabb' : isSlime ? 'circle' : 'capsule';
    const maxHp = isBoss ? 140 : isSlime ? 48 : 68;
    enemies.push({
      id: i + 1,
      name: isBoss ? 'Kala Warden' : isSlime ? `Bouncy Slime ${i + 1}` : `Shadow Guard ${i + 1}`,
      kind: isBoss ? 'sentinel' : isSlime ? 'slime' : 'wisp',
      x: 420 + ((i * 110) % 440),
      y: 110 + ((i * 105) % 320),
      vx: isSlime ? (i % 2 === 0 ? 75 : -75) : 0,
      vy: isSlime ? 65 : 0,
      hp: maxHp,
      maxHp,
      hurtFlash: 0,
      telegraph: 0,
      attackCd: 0.9 + i * 0.2,
      dead: false,
      physics: createPhysicsConfig(preset, shape, {
        width: isBoss ? 44 : 30,
        height: isBoss ? 48 : 30,
        radius: isBoss ? 24 : 16,
      }),
    });
  }

  const zones: BowoHazardZone[] = [
    {
      id: 'zone_ice_1',
      name: 'Crystal Ice Floor',
      x: 360,
      y: 230,
      w: 190,
      h: 96,
      physics: createPhysicsConfig('Slippery', 'aabb', { width: 190, height: 96 }),
    },
  ];

  return { enemies, shards, zones, shardsTarget };
}

const CHAPTER_LORE: Readonly<Record<number, string>> = {
  1: 'Ch.1 Lantern Awakening: Gather 5 Light Shards to open the Sanctum Gate.',
  2: 'Ch.2 Crystal Frost Vault: Watch icy footing and claim 6 Light Shards.',
  3: 'Ch.3 Sanctum Core: Defeat Kala Warden and restore the 7 Light Shards.',
};

export function createInitialBowoWorld(opts: {
  title?: string;
  styleId?: ArtStyleId;
  status?: BowoGameStatus;
  level?: number;
} = {}): BowoWorldState {
  const level = Math.max(1, Math.min(3, opts.level ?? 1));
  const layout = buildLevelEntities(level);

  return {
    title: opts.title || 'Bowo: Penjaga Cahaya',
    styleId: opts.styleId || 'pixel',
    status: opts.status || 'title',
    level,
    maxLevels: 3,
    score: 0,
    shardsCollected: 0,
    shardsTarget: layout.shardsTarget,
    elapsedSec: 0,
    hitstopSec: 0,
    shakeIntensity: 0,
    gateOpen: false,
    gateX: WORLD_WIDTH - 86,
    gateY: WORLD_HEIGHT * 0.5,
    player: {
      x: 110,
      y: WORLD_HEIGHT * 0.5,
      vx: 0,
      vy: 0,
      jumpZ: 0,
      jumpVz: 0,
      grounded: true,
      hp: 100,
      maxHp: 100,
      facing: 1,
      attackCd: 0,
      dashCd: 0,
      healCd: 0,
      invulnSec: 0,
      slashAnimSec: 0,
      squash: 1,
      physics: createPhysicsConfig('Default', 'capsule', { width: 28, height: 40, radius: 15 }),
    },
    enemies: layout.enemies,
    shards: layout.shards,
    zones: layout.zones,
    particles: createParticlePool(),
    particleCursor: 0,
    popups: createPopupPool(),
    popupCursor: 0,
    events: createEmptyEvents(),
    lastEventText: CHAPTER_LORE[level] || `Chapter ${level}: Collect ${layout.shardsTarget} Light Shards.`,
  };
}

export function advanceToNextLevel(world: BowoWorldState): void {
  if (world.level >= world.maxLevels) {
    world.status = 'victory';
    world.events.victory = true;
    world.lastEventText = `Victory! Sanctum restored with score ${world.score}.`;
    return;
  }
  world.level += 1;
  world.events.levelUp = true;
  const layout = buildLevelEntities(world.level);
  world.shards = layout.shards;
  world.enemies = layout.enemies;
  world.zones = layout.zones;
  world.shardsCollected = 0;
  world.shardsTarget = layout.shardsTarget;
  world.gateOpen = false;
  world.player.x = 110;
  world.player.y = WORLD_HEIGHT * 0.5;
  world.player.jumpZ = 0;
  world.player.jumpVz = 0;
  world.player.grounded = true;
  world.player.hp = Math.min(world.player.maxHp, world.player.hp + 25);
  world.score += 200;
  spawnPooledPopup(world, world.player.x, world.player.y - 28, `CHAPTER ${world.level}!`, '#38bdf8', 0.95);
  world.lastEventText = CHAPTER_LORE[world.level] || `Entered Chapter ${world.level}! Gather ${world.shardsTarget} Shards.`;
}

const sharedSpatialGrid = new UniformSpatialGrid({
  cellSize: 64,
  width: WORLD_WIDTH,
  height: WORLD_HEIGHT,
  maxEntities: 128,
});
const sharedNearbyIds: number[] = [];

export function stepBowoWorld(
  world: BowoWorldState,
  rawDt: number,
  input: BowoInputState
): void {
  if (world.status !== 'playing') return;

  const dt = Math.min(0.05, Math.max(0.005, rawDt));
  world.shakeIntensity = Math.max(0, world.shakeIntensity - dt * 18);

  if (world.hitstopSec > 0) {
    world.hitstopSec = Math.max(0, world.hitstopSec - dt);
    return;
  }

  world.elapsedSec += dt;
  const p = world.player;
  p.attackCd = Math.max(0, p.attackCd - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.healCd = Math.max(0, p.healCd - dt);
  p.invulnSec = Math.max(0, p.invulnSec - dt);
  p.slashAnimSec = Math.max(0, p.slashAnimSec - dt);
  p.squash += (1 - p.squash) * Math.min(1, dt * 14);

  // Check if player is standing on a slippery floor zone
  const inSlipperyZone = world.zones.some(
    (z) => p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h
  );
  const activeFriction = inSlipperyZone ? 0.04 : p.physics.friction;
  const accelFactor = Math.min(1, Math.max(0.08, activeFriction * 18) * dt * 6);
  const speedBase = p.physics.mass > 2.5 ? 165 : 225;

  const mag = Math.hypot(input.moveX, input.moveY);
  const nx = mag > 1 ? input.moveX / mag : input.moveX;
  const ny = mag > 1 ? input.moveY / mag : input.moveY;
  const targetVx = nx * speedBase;
  const targetVy = ny * speedBase;

  p.vx += (targetVx - p.vx) * accelFactor;
  p.vy += (targetVy - p.vy) * accelFactor;

  if (Math.abs(nx) > 0.1) {
    p.facing = nx >= 0 ? 1 : -1;
  }

  // Jump hop physics (grounded state + gravity arc)
  if (input.jumpPressed && p.grounded) {
    p.grounded = false;
    p.jumpVz = BOWO_PLAYER_JUMP_INITIAL_VELOCITY;
    p.squash = 1.18;
    world.events.jump = true;
    world.lastEventText = 'Lantern Jump!';
    for (let i = 0; i < 4; i++) {
      spawnPooledParticle(world, p.x + (i - 1.5) * 6, p.y + 12, (i - 1.5) * 26, -18 - i * 6, '#e2e8f0', 3, 0.28);
    }
  }
  if (!p.grounded || p.jumpZ > 0) {
    p.jumpZ += p.jumpVz * dt;
    p.jumpVz -= BOWO_WORLD_GRAVITY * dt;
    if (p.jumpZ <= 0) {
      p.jumpZ = 0;
      p.jumpVz = 0;
      p.grounded = true;
      p.squash = 0.84;
    }
  }

  // Dash action
  if (input.dashPressed && p.dashCd <= 0) {
    p.dashCd = 0.85;
    p.invulnSec = Math.max(p.invulnSec, 0.28);
    p.vx = p.facing * 480;
    p.squash = 0.72;
    world.events.dash = true;
    world.lastEventText = 'Lantern Dash!';
    spawnPooledPopup(world, p.x, p.y - 24, 'DASH!', '#22d3ee', 0.45);
    for (let i = 0; i < 6; i++) {
      spawnPooledParticle(world, p.x, p.y, -p.facing * (45 + i * 18), (i - 2.5) * 24, '#22d3ee', 4, 0.3);
    }
  }

  // Heal action
  if (input.healPressed && p.healCd <= 0 && p.hp < p.maxHp) {
    p.healCd = 4.0;
    p.hp = Math.min(p.maxHp, p.hp + 25);
    p.squash = 1.24;
    world.events.heal = true;
    world.lastEventText = 'Lantern Grace (+25 HP)!';
    spawnPooledPopup(world, p.x, p.y - 26, '+25 HP', '#34d399', 0.7);
    for (let i = 0; i < 6; i++) {
      spawnPooledParticle(world, p.x, p.y, Math.cos(i) * 45, -35 - i * 8, '#34d399', 4, 0.42);
    }
  }

  const nextPos = validateMoveBounds(p.x, p.y, p.x + p.vx * dt, p.y + p.vy * dt, dt, 620, {
    minX: 34,
    maxX: WORLD_WIDTH - 34,
    minY: 42,
    maxY: WORLD_HEIGHT - 42,
  });
  p.x = nextPos.x;
  p.y = nextPos.y;

  // Populate UniformSpatialGrid for O(1) broadphase indexing by enemy slot
  sharedSpatialGrid.clear();
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i]!;
    if (!e.dead && i < 128) {
      sharedSpatialGrid.insertAabb(i, e.x - 20, e.y - 20, e.x + 20, e.y + 20);
    }
  }

  // Attack action
  if (input.attackPressed && p.attackCd <= 0) {
    p.attackCd = 0.32;
    p.slashAnimSec = BOWO_PLAYER_ATTACK_ANIMATION_SECONDS;
    p.squash = 1.2;
    world.events.slash = true;
    const nearbyCount = sharedSpatialGrid.queryAabb(p.x - 92, p.y - 92, p.x + 92, p.y + 92, sharedNearbyIds);
    let hits = 0;
    for (let idx = 0; idx < nearbyCount; idx++) {
      const enemy = world.enemies[sharedNearbyIds[idx]!];
      if (!enemy || enemy.dead) continue;
      if (Math.hypot(enemy.x - p.x, enemy.y - p.y) <= 84) {
        enemy.hp = Math.max(0, enemy.hp - 26);
        enemy.hurtFlash = 0.2;
        const knockResist = Math.max(0.2, 1 / Math.max(0.4, enemy.physics.mass));
        const dx = enemy.x - p.x || p.facing;
        const dy = enemy.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        enemy.vx += (dx / d) * 190 * knockResist;
        enemy.vy += (dy / d) * 190 * knockResist;
        hits++;
        world.score += 30;
        spawnPooledPopup(world, enemy.x, enemy.y - 22, '-26', '#fef08a', 0.55);
        world.events.enemyHit = true;
        if (enemy.hp <= 0) {
          enemy.dead = true;
          world.events.heavyHit = true;
          const bonus = enemy.kind === 'sentinel' ? 250 : 100;
          world.score += bonus;
          spawnPooledPopup(world, enemy.x, enemy.y - 34, `+${bonus}`, '#fb923c', 0.75);
          const burstCount = enemy.kind === 'sentinel' ? 16 : 12;
          for (let k = 0; k < burstCount; k++) {
            const ang = (k / burstCount) * Math.PI * 2 + (k % 2) * 0.14;
            const speed = (k % 2 === 0 ? 115 : 82) + (k % 3) * 18;
            spawnPooledParticle(
              world,
              enemy.x,
              enemy.y,
              Math.cos(ang) * speed,
              Math.sin(ang) * speed - 18,
              k % 2 === 0 ? '#f59e0b' : '#fef08a',
              k % 2 === 0 ? 6 : 4.5,
              0.46 + (k % 3) * 0.08
            );
          }
        } else {
          world.events.hit = true;
          for (let k = 0; k < 4; k++) {
            const ang = (k / 4) * Math.PI * 2 + 0.4;
            spawnPooledParticle(world, enemy.x, enemy.y, Math.cos(ang) * 72, Math.sin(ang) * 72, '#fef08a', 3.5, 0.25);
          }
        }
      }
    }
    if (hits > 0) {
      world.hitstopSec = 0.045;
      world.shakeIntensity = 5;
      world.lastEventText = `Lantern Slash hit ${hits} foe${hits > 1 ? 's' : ''}!`;
    }
  }

  // Collect shards / coins / potions
  for (const shard of world.shards) {
    if (shard.collected) continue;
    if (Math.hypot(shard.x - p.x, shard.y - p.y) <= 32) {
      shard.collected = true;
      if (shard.kind === 'potion') {
        p.hp = Math.min(p.maxHp, p.hp + 20);
        world.score += 40;
        world.events.potion = true;
        world.lastEventText = 'Collected Sun Potion (+20 HP)';
        spawnPooledPopup(world, shard.x, shard.y - 16, '+20 HP', '#34d399', 0.65);
      } else {
        world.shardsCollected += 1;
        world.score += 75;
        world.events.shard = true;
        world.events.coin = true;
        world.lastEventText = `Light Shard (${world.shardsCollected}/${world.shardsTarget})`;
        spawnPooledPopup(world, shard.x, shard.y - 16, '+75', '#fbbf24', 0.65);
      }
      const pickupCount = 12;
      for (let i = 0; i < pickupCount; i++) {
        const ang = (i / pickupCount) * Math.PI * 2;
        const speed = i % 2 === 0 ? 92 : 64;
        const color =
          shard.kind === 'potion'
            ? (i % 2 === 0 ? '#34d399' : '#bef264')
            : (i % 2 === 0 ? '#fbbf24' : '#7dd3fc');
        spawnPooledParticle(
          world,
          shard.x,
          shard.y,
          Math.cos(ang) * speed,
          Math.sin(ang) * speed - 14,
          color,
          i % 2 === 0 ? 5.5 : 4,
          0.38 + (i % 3) * 0.07
        );
      }
    }
  }

  if (!world.gateOpen && world.shardsCollected >= world.shardsTarget) {
    world.gateOpen = true;
    world.events.gateOpened = true;
    spawnPooledPopup(world, world.gateX, world.gateY - 36, 'GATE OPEN!', '#10b981', 0.95);
    world.lastEventText = 'Sanctum Gate Opened! Head to the right portal.';
  }

  // Step enemies with physics preset traits (Bouncy restitution, Heavy mass, Ghost trigger)
  const enemyCount = world.enemies.length;
  for (let ei = 0; ei < enemyCount; ei++) {
    const e = world.enemies[ei]!;
    if (e.dead) continue;
    e.hurtFlash = Math.max(0, e.hurtFlash - dt);
    e.attackCd = Math.max(0, e.attackCd - dt);
    e.telegraph = Math.max(0, e.telegraph - dt);

    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.hypot(dx, dy) || 1;
    const chaseSpeed = e.kind === 'sentinel' ? 68 : e.kind === 'slime' ? 92 : 84;

    if (e.physics.preset === 'Bouncy') {
      // Bouncy entities preserve momentum and rebound cleanly only when moving into a wall
      e.vx += (dx / dist) * 45 * dt;
      e.vy += (dy / dist) * 45 * dt;
      const nxPos = e.x + e.vx * dt;
      const nyPos = e.y + e.vy * dt;
      const bounce = Math.max(0.6, Math.min(1.0, e.physics.restitution));
      if ((nxPos < 40 && e.vx < 0) || (nxPos > WORLD_WIDTH - 40 && e.vx > 0)) {
        e.vx = -e.vx * bounce;
      }
      if ((nyPos < 48 && e.vy < 0) || (nyPos > WORLD_HEIGHT - 48 && e.vy > 0)) {
        e.vy = -e.vy * bounce;
      }
    } else {
      const steerFactor = Math.min(1, dt * 4);
      let sepX = 0;
      let sepY = 0;
      // Zero-allocation pairwise separation prevents enemies from collapsing onto one pixel
      for (let oi = 0; oi < enemyCount; oi++) {
        if (oi === ei) continue;
        const other = world.enemies[oi]!;
        if (other.dead) continue;
        const odx = e.x - other.x;
        const ody = e.y - other.y;
        const odSq = odx * odx + ody * ody;
        const minSep = e.kind === 'sentinel' || other.kind === 'sentinel' ? 44 : 34;
        if (odSq > 0.001 && odSq < minSep * minSep) {
          const od = Math.sqrt(odSq);
          const push = (minSep - od) / minSep;
          sepX += (odx / od) * push * 96;
          sepY += (ody / od) * push * 96;
        }
      }
      e.vx += ((dx / dist) * chaseSpeed + sepX - e.vx) * steerFactor;
      e.vy += ((dy / dist) * chaseSpeed + sepY - e.vy) * steerFactor;
    }

    const boundedE = validateMoveBounds(e.x, e.y, e.x + e.vx * dt, e.y + e.vy * dt, dt, 320, {
      minX: 38,
      maxX: WORLD_WIDTH - 38,
      minY: 46,
      maxY: WORLD_HEIGHT - 46,
    });
    e.x = boundedE.x;
    e.y = boundedE.y;

    // Ghost trigger entities pass through without physical contact damage; jumping clears low contact.
    // Measure distance after movement so dash/knockback hitboxes match rendered positions.
    const postDist = Math.hypot(p.x - e.x, p.y - e.y);
    if (!e.physics.isTrigger && p.jumpZ < 16 && postDist < 34 && e.attackCd <= 0 && p.invulnSec <= 0) {
      const dmg = e.kind === 'sentinel' ? 16 : 10;
      p.hp = Math.max(0, p.hp - dmg);
      p.invulnSec = 0.7;
      p.squash = 0.75;
      e.attackCd = 1.25;
      e.telegraph = BOWO_ENEMY_TELEGRAPH_SECONDS;
      world.shakeIntensity = 6;
      world.events.hit = true;
      spawnPooledPopup(world, p.x, p.y - 26, `-${dmg}`, '#f87171', 0.65);
      world.lastEventText = `${e.name} struck Bowo (-${dmg} HP)!`;
      if (p.hp <= 0) {
        world.status = 'gameover';
        world.events.gameover = true;
        world.lastEventText = 'Lantern Extinguished — Try Again!';
        return;
      }
    }
  }

  // Update pooled particles (zero allocations)
  for (let i = 0; i < MAX_POOLED_PARTICLES; i++) {
    const pt = world.particles[i];
    if (!pt.active) continue;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) {
      pt.active = false;
    }
  }

  // Update pooled floating popups (zero allocations)
  for (let i = 0; i < MAX_POOLED_POPUPS; i++) {
    const pop = world.popups[i];
    if (!pop.active) continue;
    pop.y += pop.vy * dt;
    pop.life -= dt;
    if (pop.life <= 0) {
      pop.active = false;
    }
  }

  // Gate completion check
  if (world.gateOpen && Math.hypot(p.x - world.gateX, p.y - world.gateY) <= 46) {
    advanceToNextLevel(world);
  }
}

export function buildSceneNodesFromWorld(world: BowoWorldState): SceneEntityNode[] {
  const nodes: SceneEntityNode[] = [
    {
      id: 'player_bowo',
      name: 'Bowo (Hero)',
      kind: 'player',
      x: Math.round(world.player.x),
      y: Math.round(world.player.y),
      scale: 1,
      rotationDeg: 0,
      visible: true,
      physics: { ...world.player.physics },
      tag: 'player',
    },
  ];
  for (const e of world.enemies) {
    nodes.push({
      id: `enemy_${e.id}`,
      name: e.name,
      kind: 'enemy',
      x: Math.round(e.x),
      y: Math.round(e.y),
      scale: e.kind === 'sentinel' ? 1.25 : 1,
      rotationDeg: 0,
      visible: !e.dead,
      physics: { ...e.physics },
      tag: e.kind,
    });
  }
  for (const z of world.zones) {
    nodes.push({
      id: z.id,
      name: z.name,
      kind: 'platform',
      x: Math.round(z.x),
      y: Math.round(z.y),
      scale: 1,
      rotationDeg: 0,
      visible: true,
      physics: { ...z.physics },
      tag: 'surface',
    });
  }
  return nodes;
}

export function applyPresetToWorldEntity(
  world: BowoWorldState,
  entityId: string,
  preset: PhysicsPresetId
): boolean {
  if (entityId === 'player_bowo') {
    world.player.physics = applyPhysicsPreset(world.player.physics, preset);
    return true;
  }
  for (const e of world.enemies) {
    if (`enemy_${e.id}` === entityId) {
      e.physics = applyPhysicsPreset(e.physics, preset);
      return true;
    }
  }
  for (const z of world.zones) {
    if (z.id === entityId) {
      z.physics = applyPhysicsPreset(z.physics, preset);
      return true;
    }
  }
  return false;
}
