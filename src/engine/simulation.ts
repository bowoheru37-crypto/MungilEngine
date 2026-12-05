import {
  AiPlayMode,
  GeneratedCharacterSpec,
  GenreSimulationKind,
  HudSnapshot,
  SaveSlotData,
  WorldSaveProgress,
} from './models';
import {
  LEVEL_DEFINITIONS,
  LevelDefinition,
  SimBeatNote,
  SimConfig,
  SimEnemy,
  SimEvent,
  SimInput,
  SimPickup,
  SimPlayer,
  SimProjectile,
  SimRect,
  SimSwitch,
  SimTurret,
  VN_STORY_NODES,
  simKindForGenre,
} from './simulationData';

export interface SimParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  colorKind: number;
}

export interface AiCompanionState {
  active: boolean;
  x: number;
  y: number;
  healCooldown: number;
  thinkTimer: number;
  lastActionText: string;
}

export interface GameWorld {
  level: number;
  def: LevelDefinition;
  genreId: string;
  simKind: GenreSimulationKind;
  customCharacter: GeneratedCharacterSpec | null;
  player: SimPlayer;
  enemies: SimEnemy[];
  shards: SimPickup[];
  coins: SimPickup[];
  switches: SimSwitch[];
  projectiles: SimProjectile[];
  obstacles: SimRect[];
  beatNotes: SimBeatNote[];
  turrets: SimTurret[];
  particles: SimParticle[];
  companion: AiCompanionState;
  lane: number;
  trackDist: number;
  speedKmh: number;
  comboCount: number;
  waveNumber: number;
  doubleJumpsLeft: number;
  vnStep: number;
  status: 'playing' | 'level_clear' | 'victory' | 'gameover';
  time: number;
  cameraX: number;
  shakeTimer: number;
  hitstopTimer: number;
  coinsTotal: number;
  shardsTotal: number;
  kills: number;
  score: number;
  potions: number;
  gateUnlocked: boolean;
  nextProjId: number;
  laneSwitchCd: number;
  lastCulledCount: number;
  lastPickupFlash: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function rectsOverlap(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export function createLevelWorld(
  level: number,
  customChar: GeneratedCharacterSpec | null = null,
  genreId = 'platformer'
): GameWorld {
  const lvl = clamp(level, 1, 3);
  const def = LEVEL_DEFINITIONS[lvl];
  const simKind = simKindForGenre(genreId);
  const maxHp = 100 + (customChar?.hpBonus ?? 0);

  return {
    level: lvl,
    def,
    genreId,
    simKind,
    customCharacter: customChar,
    player: {
      x: def.playerSpawnX,
      y: def.playerSpawnY,
      vx: 0,
      vy: 0,
      w: simKind === 'SHOOTER' ? 16 : 26,
      h: simKind === 'SHOOTER' ? 16 : 36,
      facing: 1,
      hp: maxHp,
      maxHp,
      energy: 100,
      maxEnergy: 100,
      stamina: 100,
      grounded: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      attackTimer: 0,
      attackCooldown: 0,
      dashTimer: 0,
      dashCooldown: 0,
      parryTimer: 0,
      invulnTimer: 0,
      hurtFlash: 0,
      animState: 'idle',
      cloakAngle: -0.1,
      cloakVel: 0,
    },
    enemies: def.enemies.map((e, idx) => ({
      id: idx,
      archetype: e.archetype,
      x: e.x,
      y: e.y,
      vx: 0,
      vy: 0,
      w: e.archetype === 'boss_kala' ? 46 : e.archetype === 'sentinel' ? 34 : 28,
      h: e.archetype === 'boss_kala' ? 56 : e.archetype === 'sentinel' ? 42 : 28,
      patrolMinX: e.patrolMinX,
      patrolMaxX: e.patrolMaxX,
      hp: e.hp,
      maxHp: e.hp,
      dead: false,
      hurtFlash: 0,
      attackTimer: 1.4,
      telegraphTimer: 0,
      bossPhase: 1,
      koProgress: 0,
    })),
    shards: def.shards.map(([x, y], id) => ({ id, x, y, collected: false })),
    coins: def.coins.map(([x, y], id) => ({ id, x, y, collected: false })),
    switches: def.switches.map(([x, y], id) => ({ id, x, y, active: false })),
    projectiles: [],
    obstacles:
      simKind === 'TOPDOWN'
        ? [
            { x: 240, y: 160, w: 56, h: 56 },
            { x: 420, y: 220, w: 64, h: 48 },
            { x: 620, y: 140, w: 56, h: 64 },
            { x: 780, y: 230, w: 54, h: 54 },
          ]
        : [],
    beatNotes:
      simKind === 'RHYTHM'
        ? Array.from({ length: 8 }, (_, i) => ({ id: i, x: 360 + i * 110, lane: i % 3, hit: false, missed: false }))
        : [],
    turrets: [],
    particles: [],
    companion: {
      active: false,
      x: def.playerSpawnX - 28,
      y: def.playerSpawnY - 26,
      healCooldown: 4,
      thinkTimer: 0,
      lastActionText: 'Standby',
    },
    lane: 1,
    trackDist: 0,
    speedKmh: 120,
    comboCount: 0,
    waveNumber: 1,
    doubleJumpsLeft: genreId === 'metroidvania' ? 1 : 0,
    vnStep: 0,
    status: 'playing',
    time: 0,
    cameraX: 0,
    shakeTimer: 0,
    hitstopTimer: 0,
    coinsTotal: 0,
    shardsTotal: 0,
    kills: 0,
    score: 0,
    potions: 2,
    gateUnlocked: false,
    nextProjId: 1,
    laneSwitchCd: 0,
    lastCulledCount: 0,
    lastPickupFlash: 0,
  };
}

export function usePotion(world: GameWorld): boolean {
  if (world.potions <= 0 || world.player.hp >= world.player.maxHp || world.status !== 'playing') return false;
  world.potions -= 1;
  world.player.hp = Math.min(world.player.maxHp, world.player.hp + 40);
  return true;
}

export function selectVisualNovelChoice(world: GameWorld, choiceIndex: number): boolean {
  if (world.simKind !== 'VISUAL_NOVEL' || world.status !== 'playing') return false;
  const node = VN_STORY_NODES[world.vnStep];
  if (!node) return false;
  const bonus = node.choices[choiceIndex]?.[1] ?? 100;
  world.score += bonus;
  if (world.vnStep < world.shards.length && !world.shards[world.vnStep].collected) {
    world.shards[world.vnStep].collected = true;
    world.shardsTotal += 1;
  }
  world.vnStep += 1;
  if (world.vnStep >= VN_STORY_NODES.length) {
    world.gateUnlocked = true;
  }
  return true;
}

function stepAi15Hz(world: GameWorld, mode: AiPlayMode, dt: number): SimInput | null {
  if (mode === 'off') {
    world.companion.active = false;
    return null;
  }
  world.companion.active = true;
  world.companion.healCooldown = Math.max(0, world.companion.healCooldown - dt);
  world.companion.thinkTimer += dt;
  if (world.companion.thinkTimer < 1 / 15) return null;
  world.companion.thinkTimer = 0;

  const tx = world.player.x - world.player.facing * 26;
  const ty = world.player.y - 22;
  world.companion.x += (tx - world.companion.x) * 0.35;
  world.companion.y += (ty - world.companion.y) * 0.35;

  if (mode === 'coop') {
    if (world.player.hp <= 40 && world.companion.healCooldown <= 0) {
      world.player.hp = Math.min(world.player.maxHp, world.player.hp + 15);
      world.companion.healCooldown = 6;
      world.companion.lastActionText = 'Luma Auto-Heal (+15 HP)';
    } else {
      const threat = world.projectiles.find(
        (pr) => !pr.fromPlayer && Math.hypot(pr.x - world.player.x, pr.y - world.player.y) < 88
      );
      if (threat) {
        threat.fromPlayer = true;
        threat.vx = -threat.vx * 1.3;
        world.companion.lastActionText = 'Luma Reflected Bolt';
      } else {
        world.companion.lastActionText = 'Luma Escorting Bowo';
      }
    }
    return null;
  }

  const incoming = world.projectiles.some(
    (pr) => !pr.fromPlayer && Math.hypot(pr.x - world.player.x, pr.y - world.player.y) < 60
  );
  const targetShard = world.shards.find((s) => !s.collected);
  const targetSwitch = world.switches.find((s) => !s.active);
  const targetEnemy = world.enemies.find((e) => !e.dead);
  const goalX = world.gateUnlocked
    ? world.def.gate.x + 12
    : targetSwitch
    ? targetSwitch.x
    : targetShard
    ? targetShard.x
    : targetEnemy
    ? targetEnemy.x
    : world.def.gate.x + 12;

  const dx = goalX - world.player.x;
  const moveX = dx > 12 ? 1 : dx < -12 ? -1 : 0;
  const needJump = ((targetShard && targetShard.y < world.player.y - 28) || incoming) && world.player.grounded;
  const needAttack = Boolean(targetEnemy && Math.abs(targetEnemy.x - world.player.x) < 64);
  world.companion.lastActionText = incoming ? 'Autopilot Dash Parry!' : 'Autopilot -> Gate';

  return {
    moveX,
    moveY: world.simKind === 'TOPDOWN' ? -0.2 : 0,
    jumpPressed: Boolean(needJump),
    jumpHeld: Boolean(needJump),
    attackPressed: needAttack,
    dashPressed: incoming,
    burstPressed: world.player.energy >= 80 && needAttack,
  };
}

function applyEventRule(world: GameWorld, condition: string, cfg: SimConfig) {
  for (const rule of cfg.eventRules) {
    if (!rule.enabled || rule.condition !== condition) continue;
    if (rule.action === 'score_100') world.score += 100;
    else if (rule.action === 'heal_10') world.player.hp = Math.min(world.player.maxHp, world.player.hp + 10);
    else if (rule.action === 'bonus_coin') world.coinsTotal += 5;
  }
}

function damageEnemy(world: GameWorld, e: SimEnemy, dmg: number, events: SimEvent[], cfg: SimConfig) {
  e.hp = Math.max(0, e.hp - dmg);
  e.hurtFlash = 0.16;
  world.hitstopTimer = 0.035;
  world.shakeTimer = Math.max(world.shakeTimer, 0.12);
  events.push({ type: 'hit', panX: e.x - world.cameraX });
  if (e.hp <= 0 && !e.dead) {
    e.dead = true;
    world.kills += 1;
    world.score += e.archetype === 'boss_kala' ? 400 : 100;
    applyEventRule(world, 'enemy_defeated', cfg);
  }
}

function damagePlayer(world: GameWorld, dmg: number, events: SimEvent[]) {
  world.player.hp = Math.max(0, world.player.hp - dmg);
  world.player.invulnTimer = 0.65;
  world.player.hurtFlash = 0.2;
  world.shakeTimer = 0.2;
  events.push({ type: 'hurt', panX: 0 });
  if (world.player.hp <= 0) {
    world.status = 'gameover';
    events.push({ type: 'gameover', panX: 0 });
  }
}

export function stepGameWorld(
  world: GameWorld,
  rawInput: SimInput,
  rawDt: number,
  cfg: SimConfig,
  aiMode: AiPlayMode = 'off'
): SimEvent[] {
  const events: SimEvent[] = [];
  if (world.status !== 'playing') return events;
  const dt = Number.isFinite(rawDt) ? clamp(rawDt, 0.0083, 0.05) : 0.05;
  if (world.hitstopTimer > 0) {
    world.hitstopTimer = Math.max(0, world.hitstopTimer - dt);
    return events;
  }

  const aiOverride = stepAi15Hz(world, aiMode, dt);
  const input = aiOverride ?? rawInput;

  world.time += dt;
  world.shakeTimer = Math.max(0, world.shakeTimer - dt);
  world.laneSwitchCd = Math.max(0, world.laneSwitchCd - dt);
  world.lastPickupFlash = Math.max(0, world.lastPickupFlash - dt);

  const p = world.player;
  p.attackTimer = Math.max(0, p.attackTimer - dt);
  p.attackCooldown = Math.max(0, p.attackCooldown - dt);
  p.dashTimer = Math.max(0, p.dashTimer - dt);
  p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  p.parryTimer = Math.max(0, p.parryTimer - dt);
  p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  p.hurtFlash = Math.max(0, p.hurtFlash - dt);
  p.energy = Math.min(p.maxEnergy, p.energy + 12 * dt);
  p.stamina = Math.min(100, p.stamina + 18 * dt);

  const speedBase = 215 * cfg.speedMul * (world.customCharacter?.speedMul ?? 1);

  if (world.simKind === 'RUNNER') {
    if (world.laneSwitchCd <= 0 && Math.abs(input.moveY) > 0.45) {
      world.lane = clamp(world.lane + (input.moveY > 0 ? 1 : -1), 0, 2);
      world.laneSwitchCd = 0.18;
    }
    world.trackDist += 180 * cfg.speedMul * dt;
    world.speedKmh = Math.min(320, Math.floor(120 + world.trackDist * 0.04));
    p.x = clamp(p.x + (95 + input.moveX * 140) * dt, 36, world.def.worldWidth - 48);
    p.y = 220 + world.lane * 48;
  } else if (world.simKind === 'RHYTHM') {
    if (world.laneSwitchCd <= 0 && Math.abs(input.moveY) > 0.45) {
      world.lane = clamp(world.lane + (input.moveY > 0 ? 1 : -1), 0, 2);
      world.laneSwitchCd = 0.16;
    }
    p.y = 200 + world.lane * 52;
    p.x = clamp(p.x + input.moveX * 120 * dt, 48, world.def.worldWidth - 64);
    for (const note of world.beatNotes) {
      if (note.hit || note.missed) continue;
      note.x -= 155 * dt;
      if (input.attackPressed && note.lane === world.lane && Math.abs(note.x - p.x) < 42) {
        note.hit = true;
        world.comboCount += 1;
        world.score += 160 + world.comboCount * 20;
        events.push({ type: 'parry', panX: p.x - world.cameraX });
      } else if (note.x < p.x - 48) {
        note.missed = true;
        world.comboCount = 0;
      }
    }
  } else if (
    world.simKind === 'TOPDOWN' ||
    world.simKind === 'SHOOTER' ||
    world.simKind === 'BRAWLER' ||
    world.simKind === 'DEFENSE'
  ) {
    p.vx = input.moveX * speedBase;
    p.vy = input.moveY * speedBase;
    p.x = clamp(p.x + p.vx * dt, 16, world.def.worldWidth - p.w - 16);
    p.y = clamp(p.y + p.vy * dt, 48, world.def.groundY - p.h);
    for (const obs of world.obstacles) {
      if (rectsOverlap(p.x, p.y, p.w, p.h, obs.x, obs.y, obs.w, obs.h)) {
        const cx = p.x + p.w * 0.5;
        const cy = p.y + p.h * 0.5;
        const ox = obs.x + obs.w * 0.5;
        const oy = obs.y + obs.h * 0.5;
        const dx = cx - ox;
        const dy = cy - oy;
        const pxOverlap = (p.w + obs.w) * 0.5 - Math.abs(dx);
        const pyOverlap = (p.h + obs.h) * 0.5 - Math.abs(dy);
        if (pxOverlap < pyOverlap) p.x += dx >= 0 ? pxOverlap : -pxOverlap;
        else p.y += dy >= 0 ? pyOverlap : -pyOverlap;
      }
    }
    if (input.moveX > 0.1) p.facing = 1;
    else if (input.moveX < -0.1) p.facing = -1;
  } else {
    const prevY = p.y;
    if (Math.abs(input.moveX) > 0.08) {
      p.facing = input.moveX > 0 ? 1 : -1;
    }
    if (p.dashTimer > 0) {
      p.vx = p.facing * 420;
    } else {
      const accel = cfg.physicsMode === 'Realistic' ? 0.18 : 0.35;
      p.vx += (input.moveX * speedBase - p.vx) * accel;
    }
    const grav =
      cfg.physicsMode === 'Zero-G'
        ? 180 * cfg.gravityMul
        : cfg.physicsMode === 'Realistic'
        ? 980 * cfg.gravityMul
        : 860 * cfg.gravityMul;
    p.vy += grav * dt;

    if (p.grounded) {
      p.coyoteTimer = 0.11;
      if (world.genreId === 'metroidvania') world.doubleJumpsLeft = 1;
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }

    if (input.jumpPressed) p.jumpBufferTimer = 0.12;
    else p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);

    if (p.jumpBufferTimer > 0 && (p.coyoteTimer > 0 || world.doubleJumpsLeft > 0)) {
      if (p.coyoteTimer <= 0) world.doubleJumpsLeft = Math.max(0, world.doubleJumpsLeft - 1);
      p.vy = -375;
      p.grounded = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
      events.push({ type: 'jump', panX: p.x - world.cameraX });
    }
    if (!input.jumpHeld && p.vy < -150) {
      p.vy *= 0.85;
    }

    p.x = clamp(p.x + p.vx * dt, 12, world.def.worldWidth - p.w - 12);
    p.y += p.vy * dt;

    p.grounded = false;
    if (p.y + p.h >= world.def.groundY) {
      p.y = world.def.groundY - p.h;
      p.vy = 0;
      p.grounded = true;
    }
    for (const plat of world.def.platforms) {
      const prevBottom = prevY + p.h;
      const curBottom = p.y + p.h;
      if (
        p.vy >= 0 &&
        prevBottom <= plat.y + 8 &&
        curBottom >= plat.y &&
        p.x + p.w > plat.x + 4 &&
        p.x < plat.x + plat.w - 4
      ) {
        p.y = plat.y - p.h;
        p.vy = 0;
        p.grounded = true;
      }
    }
  }

  if (input.dashPressed && p.dashCooldown <= 0) {
    p.dashTimer = 0.18;
    p.dashCooldown = 0.65;
    p.parryTimer = 0.24;
    p.invulnTimer = 0.22;
    p.stamina = Math.max(0, p.stamina - 18);
    events.push({ type: 'dash', panX: p.x - world.cameraX });
  }

  if (input.attackPressed && p.attackCooldown <= 0) {
    p.attackTimer = 0.22;
    p.attackCooldown = 0.34;
    p.stamina = Math.max(0, p.stamina - 10);
    events.push({ type: 'attack', panX: p.x - world.cameraX });
    if (world.simKind === 'SHOOTER') {
      for (const ang of [-0.22, 0, 0.22]) {
        world.projectiles.push({
          id: world.nextProjId++,
          x: p.x + p.w * 0.5,
          y: p.y + p.h * 0.5,
          vx: Math.cos(ang) * 380 * p.facing,
          vy: Math.sin(ang) * 240,
          fromPlayer: true,
          damage: 18,
          life: 1.4,
          r: 5,
        });
      }
    }
  }

  if (input.burstPressed && p.energy >= 45) {
    p.energy -= 45;
    world.shakeTimer = 0.28;
    events.push({ type: 'burst', panX: p.x - world.cameraX });
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      world.particles.push({
        x: p.x + p.w * 0.5,
        y: p.y + p.h * 0.5,
        vx: Math.cos(a) * 140,
        vy: Math.sin(a) * 140,
        life: 0.45,
        maxLife: 0.45,
        size: 4,
        colorKind: 1,
      });
    }
    if (world.particles.length > 64) {
      world.particles.length = 64;
    }
    for (const e of world.enemies) {
      if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < 120) {
        damageEnemy(world, e, 36, events, cfg);
      }
    }
  }

  if (world.simKind === 'DEFENSE' && input.burstPressed && world.turrets.length < 4) {
    world.turrets.push({ id: world.turrets.length + 1, x: p.x, y: p.y, cooldown: 0.6 });
  }

  if (p.attackTimer > 0.12) {
    const atkX = p.facing > 0 ? p.x + p.w * 0.5 : p.x - 42;
    const atkY = p.y - 6;
    for (const e of world.enemies) {
      if (!e.dead && e.hurtFlash <= 0 && rectsOverlap(atkX, atkY, 46, p.h + 12, e.x - e.w * 0.5, e.y - e.h * 0.5, e.w, e.h)) {
        damageEnemy(world, e, 22, events, cfg);
      }
    }
  }

  for (const sh of world.shards) {
    if (!sh.collected && Math.hypot(sh.x - (p.x + p.w * 0.5), sh.y - (p.y + p.h * 0.5)) < 28) {
      sh.collected = true;
      world.shardsTotal += 1;
      world.score += 100;
      world.lastPickupFlash = 0.25;
      events.push({ type: 'shard', panX: sh.x - world.cameraX });
      applyEventRule(world, 'shard_collect', cfg);
    }
  }

  for (const coin of world.coins) {
    if (coin.collected) continue;
    if (world.simKind === 'COLLECTOR') {
      const dx = p.x + p.w * 0.5 - coin.x;
      const dy = p.y + p.h * 0.5 - coin.y;
      const d = Math.hypot(dx, dy);
      if (d < 160 && d > 1) {
        coin.x += (dx / d) * 170 * dt;
        coin.y += (dy / d) * 170 * dt;
      }
    }
    if (Math.hypot(coin.x - (p.x + p.w * 0.5), coin.y - (p.y + p.h * 0.5)) < 24) {
      coin.collected = true;
      world.coinsTotal += 1;
      world.score += 25;
      world.lastPickupFlash = 0.22;
      events.push({ type: 'coin', panX: coin.x - world.cameraX });
    }
  }

  for (const sw of world.switches) {
    if (!sw.active && Math.hypot(sw.x - (p.x + p.w * 0.5), sw.y - (p.y + p.h)) < 30) {
      sw.active = true;
      world.score += 75;
      events.push({ type: 'switch', panX: sw.x - world.cameraX });
      applyEventRule(world, 'switch_activated', cfg);
    }
  }

  for (const t of world.turrets) {
    t.cooldown -= dt;
    if (t.cooldown <= 0) {
      t.cooldown = 0.9;
      const target = world.enemies.find((e) => !e.dead);
      if (target) {
        const dx = target.x - t.x;
        const dy = target.y - t.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        world.projectiles.push({
          id: world.nextProjId++,
          x: t.x,
          y: t.y,
          vx: (dx / d) * 260,
          vy: (dy / d) * 260,
          fromPlayer: true,
          damage: 16,
          life: 1.5,
          r: 5,
        });
      }
    }
  }

  for (const e of world.enemies) {
    if (e.dead) {
      e.koProgress = Math.min(1, e.koProgress + dt * 2.5);
      continue;
    }
    e.hurtFlash = Math.max(0, e.hurtFlash - dt);
    if (e.archetype === 'boss_kala') {
      const hpRatio = e.hp / e.maxHp;
      const newPhase = hpRatio <= 0.34 ? 3 : hpRatio <= 0.67 ? 2 : 1;
      if (newPhase !== e.bossPhase) {
        e.bossPhase = newPhase;
        events.push({ type: 'boss_phase', panX: e.x - world.cameraX });
      }
    }
    const spd = e.archetype === 'boss_kala' ? 58 + e.bossPhase * 18 : e.archetype === 'sentinel' ? 64 : 48;
    if (e.vx === 0) e.vx = spd;
    e.x += e.vx * dt;
    if (e.x < e.patrolMinX) { e.x = e.patrolMinX; e.vx = spd; }
    if (e.x > e.patrolMaxX) { e.x = e.patrolMaxX; e.vx = -spd; }

    e.attackTimer -= dt;
    e.telegraphTimer = e.attackTimer < 0.45 ? 1 : 0;
    if (e.attackTimer <= 0 && (e.archetype === 'wisp' || e.archetype === 'boss_kala')) {
      e.attackTimer = e.archetype === 'boss_kala' ? Math.max(1.1, 2.2 - e.bossPhase * 0.35) : 2.2;
      const dx = p.x + p.w * 0.5 - e.x;
      const dy = p.y + p.h * 0.5 - e.y;
      const count = e.archetype === 'boss_kala' ? e.bossPhase : 1;
      for (let c = 0; c < count; c += 1) {
        const spread = (c - (count - 1) * 0.5) * 0.25;
        const baseAngle = Math.atan2(dy, dx) + spread;
        world.projectiles.push({
          id: world.nextProjId++,
          x: e.x,
          y: e.y,
          vx: Math.cos(baseAngle) * 185,
          vy: Math.sin(baseAngle) * 185,
          fromPlayer: false,
          damage: e.archetype === 'boss_kala' ? 16 : 12,
          life: 2.6,
          r: 5,
        });
      }
    }

    if (!cfg.practiceMode && p.invulnTimer <= 0 && rectsOverlap(p.x, p.y, p.w, p.h, e.x - e.w * 0.5, e.y - e.h * 0.5, e.w, e.h)) {
      if (p.parryTimer > 0) {
        damageEnemy(world, e, 16, events, cfg);
        events.push({ type: 'parry', panX: p.x - world.cameraX });
      } else {
        damagePlayer(world, e.archetype === 'boss_kala' ? 22 : 14, events);
      }
    }
  }

  for (let i = world.projectiles.length - 1; i >= 0; i -= 1) {
    const pr = world.projectiles[i];
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.life -= dt;
    if (pr.life <= 0) {
      world.projectiles.splice(i, 1);
      continue;
    }
    if (pr.fromPlayer) {
      const hitEnemy = world.enemies.find((e) => !e.dead && Math.hypot(e.x - pr.x, e.y - pr.y) < e.w * 0.6 + pr.r);
      if (hitEnemy) {
        damageEnemy(world, hitEnemy, pr.damage, events, cfg);
        world.projectiles.splice(i, 1);
      }
    } else if (rectsOverlap(pr.x - pr.r, pr.y - pr.r, pr.r * 2, pr.r * 2, p.x, p.y, p.w, p.h)) {
      if (p.parryTimer > 0) {
        pr.fromPlayer = true;
        pr.vx = -pr.vx * 1.4;
        pr.vy = -pr.vy * 1.4;
        world.score += 60;
        events.push({ type: 'parry', panX: p.x - world.cameraX });
      } else if (!cfg.practiceMode && p.invulnTimer <= 0) {
        damagePlayer(world, pr.damage, events);
        world.projectiles.splice(i, 1);
      }
    }
  }

  const bossAlive = world.def.hasBoss && world.enemies.some((e) => e.archetype === 'boss_kala' && !e.dead);
  const activeSwitches = world.switches.filter((s) => s.active).length;
  const wasUnlocked = world.gateUnlocked;
  if (world.shardsTotal >= world.def.requiredShards && activeSwitches >= world.def.requiredSwitches && !bossAlive) {
    world.gateUnlocked = true;
  }
  if (!wasUnlocked && world.gateUnlocked) {
    events.push({ type: 'gate', panX: world.def.gate.x - world.cameraX });
  }

  if (world.gateUnlocked && rectsOverlap(p.x, p.y, p.w, p.h, world.def.gate.x, world.def.gate.y, world.def.gate.w, world.def.gate.h)) {
    if (world.level >= 3) {
      world.status = 'victory';
      world.score += 500;
      events.push({ type: 'victory', panX: 0 });
    } else {
      world.status = 'level_clear';
      world.score += 300;
      events.push({ type: 'level_clear', panX: 0 });
    }
  }

  p.animState =
    p.hp <= 0 ? 'ko' :
    p.hurtFlash > 0 ? 'hurt' :
    p.dashTimer > 0 ? 'dash' :
    p.attackTimer > 0 ? 'attack' :
    !p.grounded && p.vy < -20 ? 'jump' :
    !p.grounded && p.vy > 20 ? 'fall' :
    Math.abs(p.vx) > 22 || Math.abs(p.vy) > 22 ? 'walk' : 'idle';

  const targetAngle =
    p.animState === 'dash' ? -0.85 :
    p.animState === 'hurt' ? -0.55 :
    p.animState === 'attack' ? -0.45 :
    p.animState === 'walk' ? -0.35 :
    p.animState === 'fall' ? 0.42 : -0.1;
  const windOffset = clamp(-p.vx * 0.0022, -0.45, 0.45);
  const acc = (targetAngle + windOffset - p.cloakAngle) * 135 - p.cloakVel * 16;
  p.cloakVel += acc * dt;
  p.cloakAngle += p.cloakVel * dt;

  for (let i = world.particles.length - 1; i >= 0; i -= 1) {
    const pt = world.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      const last = world.particles.length - 1;
      if (i !== last) world.particles[i] = world.particles[last];
      world.particles.pop();
      continue;
    }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 140 * dt;
  }

  world.cameraX = clamp(p.x - 220, 0, Math.max(0, world.def.worldWidth - 520));
  const vpMinX = world.cameraX;
  const vpMaxX = world.cameraX + 540;
  let culled = 0;
  for (const e of world.enemies) {
    if (!e.dead && (e.x + e.w * 0.5 < vpMinX || e.x - e.w * 0.5 > vpMaxX)) culled += 1;
  }
  for (const plat of world.def.platforms) {
    if (plat.x + plat.w < vpMinX || plat.x > vpMaxX) culled += 1;
  }
  world.lastCulledCount = culled;

  return events;
}

export function extractWorldSaveProgress(world: GameWorld): WorldSaveProgress {
  return {
    genreId: world.genreId,
    playerX: world.player.x,
    playerY: world.player.y,
    facing: world.player.facing,
    time: world.time,
    collectedShards: world.shards.filter((s) => s.collected).map((s) => s.id),
    collectedCoins: world.coins.filter((c) => c.collected).map((c) => c.id),
    activeSwitches: world.switches.filter((s) => s.active).map((s) => s.id),
    defeatedEnemies: world.enemies.filter((e) => e.dead).map((e) => e.id),
    vnStep: world.vnStep,
  };
}

export function restoreWorldFromSave(
  save: SaveSlotData,
  customChar: GeneratedCharacterSpec | null = null
): GameWorld {
  const genreId = save.worldState?.genreId ?? 'platformer';
  const world = createLevelWorld(save.level, customChar, genreId);
  world.player.hp = clamp(save.hp, 1, world.player.maxHp);
  world.player.energy = clamp(save.energy, 0, world.player.maxEnergy);
  world.coinsTotal = save.coins;
  world.score = save.score;
  world.kills = save.kills;
  world.potions = save.potions;
  const ws = save.worldState;
  if (!ws) return world;
  world.player.x = ws.playerX;
  world.player.y = ws.playerY;
  world.player.facing = ws.facing;
  world.time = ws.time;
  world.vnStep = ws.vnStep;
  for (const id of ws.collectedShards) {
    const s = world.shards.find((x) => x.id === id);
    if (s) s.collected = true;
  }
  for (const id of ws.collectedCoins) {
    const c = world.coins.find((x) => x.id === id);
    if (c) c.collected = true;
  }
  for (const id of ws.activeSwitches) {
    const sw = world.switches.find((x) => x.id === id);
    if (sw) sw.active = true;
  }
  for (const id of ws.defeatedEnemies) {
    const e = world.enemies.find((x) => x.id === id);
    if (e) { e.dead = true; e.hp = 0; }
  }
  world.shardsTotal = world.shards.filter((s) => s.collected).length;
  const bossAlive = world.def.hasBoss && world.enemies.some((e) => e.archetype === 'boss_kala' && !e.dead);
  if (world.shardsTotal >= world.def.requiredShards && world.switches.filter((s) => s.active).length >= world.def.requiredSwitches && !bossAlive) {
    world.gateUnlocked = true;
  }
  return world;
}

export function toHudSnapshot(
  world: GameWorld,
  fps: number,
  dynamicScale: number,
  aiMode: AiPlayMode
): HudSnapshot {
  const boss = world.enemies.find((e) => e.archetype === 'boss_kala' && !e.dead);
  const vnNode = world.simKind === 'VISUAL_NOVEL' ? VN_STORY_NODES[world.vnStep] : undefined;
  const obj = world.gateUnlocked
    ? 'Masuk ke Gerbang Cahaya Timur!'
    : world.def.hasBoss && boss
    ? `Kalahkan Boss Kala & kumpulkan Light Shard (${world.shardsTotal}/${world.def.requiredShards})`
    : world.def.requiredSwitches > 0
    ? `Aktifkan ${world.def.requiredSwitches} saklar & ambil ${world.def.requiredShards} Shard`
    : `Kumpulkan ${world.def.requiredShards} Light Shard untuk buka Gerbang`;

  const dayIdx = Math.floor((world.time % 80) / 20);
  const dayPhase = dayIdx === 0 ? 'Pagi' : dayIdx === 1 ? 'Siang' : dayIdx === 2 ? 'Senja' : 'Malam';

  return {
    level: world.level,
    levelName: world.def.name,
    hp: world.player.hp,
    maxHp: world.player.maxHp,
    energy: Math.floor(world.player.energy),
    maxEnergy: Math.floor(world.player.maxEnergy),
    coins: world.coinsTotal,
    shards: world.shardsTotal,
    requiredShards: world.def.requiredShards,
    switchesActive: world.switches.filter((s) => s.active).length,
    requiredSwitches: world.def.requiredSwitches,
    potions: world.potions,
    score: world.score,
    kills: world.kills,
    gateUnlocked: world.gateUnlocked,
    fps,
    dynamicScale,
    drawCalls: 11 + world.enemies.filter((e) => !e.dead).length + world.projectiles.length - Math.min(4, world.lastCulledCount),
    culledCount: world.lastCulledCount,
    activeEntities: 4 + world.enemies.length + world.projectiles.length,
    heapMb: 16.4 + world.projectiles.length * 0.08,
    bossHp: boss?.hp ?? 0,
    bossMaxHp: boss?.maxHp ?? 0,
    bossPhase: boss?.bossPhase ?? 1,
    objective: obj,
    parryFlash: world.player.parryTimer > 0,
    genreId: world.genreId,
    simKind: world.simKind,
    aiMode,
    aiCompanionActive: world.companion.active,
    aiStatusText: world.companion.lastActionText,
    comboCount: world.comboCount,
    waveNumber: world.waveNumber,
    trackDist: Math.floor(world.trackDist),
    speedKmh: Math.floor(world.speedKmh),
    dayPhase,
    stamina: Math.floor(world.player.stamina),
    vnDialog: vnNode
      ? {
          speaker: vnNode.speaker,
          text: vnNode.text,
          step: world.vnStep + 1,
          totalSteps: VN_STORY_NODES.length,
          choices: vnNode.choices.map((c) => c[0]),
        }
      : null,
  };
}
