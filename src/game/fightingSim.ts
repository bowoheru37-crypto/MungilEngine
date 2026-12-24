/**
 * MUGEN-inspired 1v1 Side-View Fighting Simulation Core (deterministic, offline-ready).
 * Implements pushbox separation, CLSN1 hitbox vs CLSN2 hurtbox checks, frame-data
 * startup/active/recovery, guard chip damage, hitstop freeze, combo scaling,
 * EX/Super meter, projectile specials, best-of-3 rounds, and reactive AI rival.
 */

export type FighterState =
  | 'idle'
  | 'walk'
  | 'crouch'
  | 'jump'
  | 'guard'
  | 'light'
  | 'heavy'
  | 'special'
  | 'super'
  | 'hitstun'
  | 'blockstun'
  | 'knockdown'
  | 'ko'
  | 'victory';

export interface FighterBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface FighterMoveData {
  readonly state: 'light' | 'heavy' | 'special' | 'super';
  readonly startupFrames: number;
  readonly activeFrames: number;
  readonly recoveryFrames: number;
  readonly damage: number;
  readonly chipDamage: number;
  readonly meterGain: number;
  readonly hitstunFrames: number;
  readonly blockstunFrames: number;
  readonly pushback: number;
  readonly reachX: number;
  readonly heightY: number;
  readonly offsetY: number;
  readonly hitstopFrames: number;
  readonly launches: boolean;
  readonly spawnsProjectile?: boolean;
  readonly meterCost?: number;
}

export const FIGHTER_MOVE_TABLE: Readonly<Record<'light' | 'heavy' | 'special' | 'super', FighterMoveData>> = Object.freeze({
  light: {
    state: 'light',
    startupFrames: 4,
    activeFrames: 5,
    recoveryFrames: 7,
    damage: 7,
    chipDamage: 1,
    meterGain: 7,
    hitstunFrames: 12,
    blockstunFrames: 7,
    pushback: 120,
    reachX: 62,
    heightY: 28,
    offsetY: -56,
    hitstopFrames: 3,
    launches: false,
  },
  heavy: {
    state: 'heavy',
    startupFrames: 9,
    activeFrames: 6,
    recoveryFrames: 14,
    damage: 14,
    chipDamage: 2,
    meterGain: 12,
    hitstunFrames: 20,
    blockstunFrames: 12,
    pushback: 210,
    reachX: 82,
    heightY: 36,
    offsetY: -50,
    hitstopFrames: 6,
    launches: false,
  },
  special: {
    state: 'special',
    startupFrames: 11,
    activeFrames: 8,
    recoveryFrames: 16,
    damage: 16,
    chipDamage: 3,
    meterGain: 10,
    hitstunFrames: 22,
    blockstunFrames: 14,
    pushback: 240,
    reachX: 54,
    heightY: 34,
    offsetY: -52,
    hitstopFrames: 6,
    launches: false,
    spawnsProjectile: true,
  },
  super: {
    state: 'super',
    startupFrames: 10,
    activeFrames: 18,
    recoveryFrames: 18,
    damage: 30,
    chipDamage: 6,
    meterGain: 0,
    hitstunFrames: 32,
    blockstunFrames: 18,
    pushback: 340,
    reachX: 118,
    heightY: 64,
    offsetY: -46,
    hitstopFrames: 10,
    launches: true,
    meterCost: 100,
  },
});

export interface FighterInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  guard: boolean;
  light: boolean;
  heavy: boolean;
  special: boolean;
  superAttack: boolean;
}

export interface FighterEntity {
  id: 'p1' | 'p2';
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  superMeter: number;
  state: FighterState;
  stateFrame: number;
  stunFrames: number;
  moveHasHit: boolean;
  comboCount: number;
  comboTimer: number;
  roundWins: number;
  speedMult: number;
  powerMult: number;
  palettePrimary: string;
  paletteAccent: string;
}

export interface FighterProjectile {
  active: boolean;
  owner: 'p1' | 'p2';
  x: number;
  y: number;
  vx: number;
  radius: number;
  damage: number;
  lifeSec: number;
  color: string;
}

export interface FightingSimState {
  stageWidth: number;
  groundY: number;
  leftBound: number;
  rightBound: number;
  round: number;
  roundsToWin: number;
  roundTimerSec: number;
  hitstopFrames: number;
  superFlashFrames: number;
  phase: 'intro' | 'fighting' | 'round_over' | 'match_over';
  phaseTimerSec: number;
  winner: 'p1' | 'p2' | 'draw' | null;
  lastEvent: 'none' | 'hit' | 'block' | 'special' | 'super' | 'ko' | 'round_start';
  p1: FighterEntity;
  p2: FighterEntity;
  projectiles: FighterProjectile[];
  seed: number;
  elapsedSec: number;
  maxComboP1: number;
  maxComboP2: number;
  frameCount: number;
}

const MAX_FIGHT_PROJECTILES = 12;
const GRAVITY = 1650;
const JUMP_VELOCITY = -620;
const BASE_WALK_SPEED = 240;
const PUSHBOX_HALF_W = 24;
const PUSHBOX_HEIGHT = 92;

function nextFightRand(state: FightingSimState): number {
  let x = state.seed | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.seed = x >>> 0;
  return (x >>> 0) / 4294967296;
}

export function createFightingSim(options: {
  p1Name?: string;
  p2Name?: string;
  p1Color?: string;
  p2Color?: string;
  p1Accent?: string;
  p2Accent?: string;
  seed?: number;
  speedMult?: number;
} = {}): FightingSimState {
  const seed = ((options.seed ?? 2026) >>> 0) || 1;
  const speedMult = Number.isFinite(options.speedMult) ? Math.max(0.75, Math.min(1.4, options.speedMult!)) : 1;
  return {
    stageWidth: 960,
    groundY: 420,
    leftBound: 56,
    rightBound: 904,
    round: 1,
    roundsToWin: 2,
    roundTimerSec: 99,
    hitstopFrames: 0,
    superFlashFrames: 0,
    phase: 'fighting',
    phaseTimerSec: 0,
    winner: null,
    lastEvent: 'round_start',
    seed,
    elapsedSec: 0,
    maxComboP1: 0,
    maxComboP2: 0,
    frameCount: 0,
    p1: {
      id: 'p1',
      name: options.p1Name ?? 'Vanguard P1',
      x: 310,
      y: 420,
      vx: 0,
      vy: 0,
      facing: 1,
      hp: 100,
      maxHp: 100,
      superMeter: 0,
      state: 'idle',
      stateFrame: 0,
      stunFrames: 0,
      moveHasHit: false,
      comboCount: 0,
      comboTimer: 0,
      roundWins: 0,
      speedMult,
      powerMult: 1,
      palettePrimary: options.p1Color ?? '#e11d48',
      paletteAccent: options.p1Accent ?? '#fbbf24',
    },
    p2: {
      id: 'p2',
      name: options.p2Name ?? 'Rival Boss',
      x: 650,
      y: 420,
      vx: 0,
      vy: 0,
      facing: -1,
      hp: 100,
      maxHp: 100,
      superMeter: 0,
      state: 'idle',
      stateFrame: 0,
      stunFrames: 0,
      moveHasHit: false,
      comboCount: 0,
      comboTimer: 0,
      roundWins: 0,
      speedMult: speedMult * 0.96,
      powerMult: 1,
      palettePrimary: options.p2Color ?? '#0284c7',
      paletteAccent: options.p2Accent ?? '#22d3ee',
    },
    projectiles: Array.from({ length: MAX_FIGHT_PROJECTILES }, () => ({
      active: false,
      owner: 'p1' as const,
      x: 0,
      y: 0,
      vx: 0,
      radius: 16,
      damage: 11,
      lifeSec: 0,
      color: '#fde047',
    })),
  };
}

export function getFighterHurtbox(f: FighterEntity, groundY: number): FighterBox {
  const height = f.state === 'crouch' ? PUSHBOX_HEIGHT * 0.66 : PUSHBOX_HEIGHT;
  return {
    x: f.x - PUSHBOX_HALF_W,
    y: Math.min(groundY, f.y) - height,
    w: PUSHBOX_HALF_W * 2,
    h: height,
  };
}

export function getFighterActiveHitbox(f: FighterEntity): FighterBox | null {
  if (f.state !== 'light' && f.state !== 'heavy' && f.state !== 'special' && f.state !== 'super') {
    return null;
  }
  const move = FIGHTER_MOVE_TABLE[f.state];
  if (f.stateFrame < move.startupFrames || f.stateFrame >= move.startupFrames + move.activeFrames) {
    return null;
  }
  const left = f.facing === 1 ? f.x + 8 : f.x - 8 - move.reachX;
  return {
    x: left,
    y: f.y + move.offsetY - move.heightY * 0.5,
    w: move.reachX,
    h: move.heightY,
  };
}

function boxesOverlap(a: FighterBox, b: FighterBox): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function emptyFighterInput(): FighterInput {
  return { left: false, right: false, up: false, down: false, guard: false, light: false, heavy: false, special: false, superAttack: false };
}

export function computeAiFighterInput(state: FightingSimState, actor: FighterEntity, target: FighterEntity): FighterInput {
  const inp = emptyFighterInput();
  if (state.phase !== 'fighting') return inp;
  const dist = target.x - actor.x;
  const absDist = Math.abs(dist);
  const towardRight = dist > 0;
  const r = nextFightRand(state);

  const targetAttacking =
    target.state === 'light' || target.state === 'heavy' || target.state === 'special' || target.state === 'super';
  if (targetAttacking && absDist < 150 && r < 0.42) {
    inp.guard = true;
    if (towardRight) inp.left = true;
    else inp.right = true;
    return inp;
  }

  if (actor.superMeter >= 100 && absDist < 140 && r < 0.14) {
    inp.superAttack = true;
    return inp;
  }

  if (absDist > 190) {
    if (r < 0.035) inp.special = true;
    else if (towardRight) inp.right = true;
    else inp.left = true;
  } else if (absDist > 86) {
    if (r < 0.06) inp.heavy = true;
    else if (r < 0.085) inp.special = true;
    else if (r < 0.11) inp.up = true;
    else if (towardRight) inp.right = true;
    else inp.left = true;
  } else {
    if (r < 0.12) inp.light = true;
    else if (r < 0.19) inp.heavy = true;
    else if (r < 0.23) inp.guard = true;
    else if (r < 0.26) inp.down = true;
  }
  return inp;
}

function isAttackState(s: FighterState): s is 'light' | 'heavy' | 'special' | 'super' {
  return s === 'light' || s === 'heavy' || s === 'special' || s === 'super';
}

function spawnFighterProjectile(state: FightingSimState, owner: FighterEntity): void {
  const slot = state.projectiles.find((p) => !p.active);
  if (!slot) return;
  slot.active = true;
  slot.owner = owner.id;
  slot.x = owner.x + owner.facing * 42;
  slot.y = owner.y - 52;
  slot.vx = owner.facing * 460;
  slot.radius = 18;
  slot.damage = Math.round(12 * owner.powerMult);
  slot.lifeSec = 1.65;
  slot.color = owner.paletteAccent;
}

function resetForNextRound(state: FightingSimState): void {
  state.round += 1;
  state.roundTimerSec = 99;
  state.hitstopFrames = 0;
  state.superFlashFrames = 0;
  state.phase = 'fighting';
  state.phaseTimerSec = 0;
  state.lastEvent = 'round_start';
  const reset = (f: FighterEntity, x: number, facing: 1 | -1) => {
    f.x = x;
    f.y = state.groundY;
    f.vx = 0;
    f.vy = 0;
    f.facing = facing;
    f.hp = f.maxHp;
    f.state = 'idle';
    f.stateFrame = 0;
    f.stunFrames = 0;
    f.moveHasHit = false;
    f.comboCount = 0;
    f.comboTimer = 0;
  };
  reset(state.p1, 310, 1);
  reset(state.p2, 650, -1);
  for (const p of state.projectiles) p.active = false;
}

function applyHit(
  state: FightingSimState,
  attacker: FighterEntity,
  defender: FighterEntity,
  move: FighterMoveData,
  isProjectile: boolean,
): void {
  const holdingBack = defender.state === 'guard';
  const isBlocked = holdingBack && defender.state !== 'knockdown';
  if (isBlocked) {
    defender.hp = Math.max(1, defender.hp - move.chipDamage);
    defender.state = 'blockstun';
    defender.stateFrame = 0;
    defender.stunFrames = move.blockstunFrames;
    defender.vx = attacker.facing * move.pushback * 0.65;
    attacker.superMeter = Math.min(100, attacker.superMeter + Math.ceil(move.meterGain * 0.4));
    defender.superMeter = Math.min(100, defender.superMeter + 4);
    state.hitstopFrames = Math.max(state.hitstopFrames, Math.max(2, Math.floor(move.hitstopFrames * 0.6)));
    state.lastEvent = 'block';
    return;
  }

  attacker.comboCount = attacker.comboTimer > 0 ? attacker.comboCount + 1 : 1;
  attacker.comboTimer = 1.1;
  if (attacker.id === 'p1') state.maxComboP1 = Math.max(state.maxComboP1, attacker.comboCount);
  else state.maxComboP2 = Math.max(state.maxComboP2, attacker.comboCount);

  const comboScale = Math.max(0.45, 1 - (attacker.comboCount - 1) * 0.1);
  const finalDmg = Math.max(1, Math.round(move.damage * attacker.powerMult * comboScale));
  defender.hp = Math.max(0, defender.hp - finalDmg);
  defender.state = move.launches || defender.hp <= 0 ? 'knockdown' : 'hitstun';
  defender.stateFrame = 0;
  defender.stunFrames = move.hitstunFrames;
  defender.vx = attacker.facing * move.pushback;
  if (move.launches || defender.hp <= 0) defender.vy = -340;
  attacker.superMeter = Math.min(100, attacker.superMeter + move.meterGain);
  defender.superMeter = Math.min(100, defender.superMeter + 6);
  state.hitstopFrames = Math.max(state.hitstopFrames, isProjectile ? 4 : move.hitstopFrames);
  state.lastEvent = move.state === 'super' ? 'super' : move.state === 'special' ? 'special' : 'hit';
}

function updateFighter(state: FightingSimState, f: FighterEntity, opp: FighterEntity, inp: FighterInput, dt: number): void {
  const grounded = f.y >= state.groundY - 0.5;
  if (f.comboTimer > 0) {
    f.comboTimer = Math.max(0, f.comboTimer - dt);
    if (f.comboTimer === 0) f.comboCount = 0;
  }

  if (f.state === 'hitstun' || f.state === 'blockstun' || f.state === 'knockdown') {
    f.stunFrames -= 1;
    if (grounded && f.stunFrames <= 0 && f.hp > 0) {
      f.state = 'idle';
      f.stateFrame = 0;
    }
  } else if (isAttackState(f.state)) {
    f.stateFrame += 1;
    const move = FIGHTER_MOVE_TABLE[f.state];
    if (move.spawnsProjectile && f.stateFrame === move.startupFrames) {
      spawnFighterProjectile(state, f);
    }
    const total = move.startupFrames + move.activeFrames + move.recoveryFrames;
    // Allow snappy Light -> Heavy -> Special cancel on hit
    const canCancel = f.moveHasHit && f.stateFrame >= move.startupFrames + 1 && (
      (f.state === 'light' && (inp.heavy || inp.special)) ||
      (f.state === 'heavy' && (inp.special || (inp.superAttack && f.superMeter >= 100)))
    );
    if (canCancel) {
      const next: FighterState = inp.superAttack && f.superMeter >= 100 ? 'super' : inp.special ? 'special' : 'heavy';
      if (next === 'super') {
        f.superMeter -= 100;
        state.superFlashFrames = 14;
      }
      f.state = next;
      f.stateFrame = 0;
      f.moveHasHit = false;
    } else if (f.stateFrame >= total) {
      f.state = grounded ? 'idle' : 'jump';
      f.stateFrame = 0;
      f.moveHasHit = false;
    }
  } else if (f.state !== 'ko' && f.state !== 'victory' && state.phase === 'fighting') {
    // Always face opponent when neutral/grounded
    if (grounded) f.facing = opp.x >= f.x ? 1 : -1;

    if (inp.superAttack && f.superMeter >= 100) {
      f.superMeter -= 100;
      f.state = 'super';
      f.stateFrame = 0;
      f.moveHasHit = false;
      f.vx = f.facing * 180;
      state.superFlashFrames = 14;
    } else if (inp.special) {
      f.state = 'special';
      f.stateFrame = 0;
      f.moveHasHit = false;
      f.vx *= 0.25;
    } else if (inp.heavy) {
      f.state = 'heavy';
      f.stateFrame = 0;
      f.moveHasHit = false;
      f.vx *= 0.35;
    } else if (inp.light) {
      f.state = 'light';
      f.stateFrame = 0;
      f.moveHasHit = false;
      f.vx *= 0.45;
    } else if (inp.guard || ((f.facing === 1 && inp.left && opp.state !== 'idle') || (f.facing === -1 && inp.right && opp.state !== 'idle'))) {
      f.state = 'guard';
      f.vx *= 0.6;
    } else if (grounded && inp.up) {
      f.vy = JUMP_VELOCITY;
      f.y -= 1;
      f.state = 'jump';
      f.stateFrame = 0;
      const moveX = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      f.vx = moveX * BASE_WALK_SPEED * f.speedMult * 1.05;
    } else if (grounded && inp.down) {
      f.state = 'crouch';
      f.vx *= 0.65;
    } else if (grounded) {
      const moveX = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      if (moveX !== 0) {
        f.vx = moveX * BASE_WALK_SPEED * f.speedMult;
        f.state = 'walk';
      } else {
        f.vx *= 0.72;
        f.state = 'idle';
      }
    }
  }

  // Kinematics integration
  f.x += f.vx * dt;
  if (grounded && f.state !== 'walk') {
    f.vx *= 0.84;
  }
  f.vy += GRAVITY * dt;
  f.y += f.vy * dt;
  if (f.y >= state.groundY) {
    f.y = state.groundY;
    f.vy = 0;
    if (f.state === 'jump') f.state = 'idle';
  }
  f.x = Math.max(state.leftBound, Math.min(state.rightBound, f.x));
}

export function stepFightingSim(
  state: FightingSimState,
  dtSec: number,
  p1Input: FighterInput,
  p2Input?: FighterInput,
): FightingSimState {
  const dt = Number.isFinite(dtSec) ? Math.max(0, Math.min(0.05, dtSec)) : 1 / 60;
  state.elapsedSec += dt;
  state.frameCount += 1;
  state.lastEvent = 'none';

  if (state.phase === 'match_over') return state;

  if (state.phase === 'round_over') {
    state.phaseTimerSec -= dt;
    if (state.phaseTimerSec <= 0) {
      if (state.p1.roundWins >= state.roundsToWin) {
        state.phase = 'match_over';
        state.winner = 'p1';
      } else if (state.p2.roundWins >= state.roundsToWin) {
        state.phase = 'match_over';
        state.winner = 'p2';
      } else {
        resetForNextRound(state);
      }
    }
    return state;
  }

  if (state.superFlashFrames > 0) {
    state.superFlashFrames -= 1;
    return state;
  }
  if (state.hitstopFrames > 0) {
    state.hitstopFrames -= 1;
    return state;
  }

  const aiInput = p2Input ?? computeAiFighterInput(state, state.p2, state.p1);
  updateFighter(state, state.p1, state.p2, p1Input, dt);
  updateFighter(state, state.p2, state.p1, aiInput, dt);

  // Pushbox separation (prevents fighters overlapping on the same pixel)
  const dx = state.p2.x - state.p1.x;
  const minSep = PUSHBOX_HALF_W * 2;
  if (Math.abs(dx) < minSep && Math.abs(state.p1.y - state.p2.y) < PUSHBOX_HEIGHT * 0.75) {
    const push = (minSep - Math.abs(dx)) * 0.5;
    const sign = dx >= 0 ? 1 : -1;
    state.p1.x = Math.max(state.leftBound, Math.min(state.rightBound, state.p1.x - sign * push));
    state.p2.x = Math.max(state.leftBound, Math.min(state.rightBound, state.p2.x + sign * push));
  }

  // CLSN1 vs CLSN2 melee checks
  const pairs: Array<[FighterEntity, FighterEntity]> = [
    [state.p1, state.p2],
    [state.p2, state.p1],
  ];
  for (const [att, def] of pairs) {
    if (att.moveHasHit || !isAttackState(att.state)) continue;
    const hitbox = getFighterActiveHitbox(att);
    if (!hitbox) continue;
    const hurtbox = getFighterHurtbox(def, state.groundY);
    if (boxesOverlap(hitbox, hurtbox)) {
      att.moveHasHit = true;
      applyHit(state, att, def, FIGHTER_MOVE_TABLE[att.state], false);
    }
  }

  // Projectiles
  for (const proj of state.projectiles) {
    if (!proj.active) continue;
    proj.x += proj.vx * dt;
    proj.lifeSec -= dt;
    if (proj.lifeSec <= 0 || proj.x < state.leftBound - 40 || proj.x > state.rightBound + 40) {
      proj.active = false;
      continue;
    }
    const att = proj.owner === 'p1' ? state.p1 : state.p2;
    const def = proj.owner === 'p1' ? state.p2 : state.p1;
    const pBox: FighterBox = {
      x: proj.x - proj.radius,
      y: proj.y - proj.radius,
      w: proj.radius * 2,
      h: proj.radius * 2,
    };
    if (boxesOverlap(pBox, getFighterHurtbox(def, state.groundY))) {
      proj.active = false;
      applyHit(state, att, def, FIGHTER_MOVE_TABLE.special, true);
    }
  }

  // Round timer & KO check
  state.roundTimerSec = Math.max(0, state.roundTimerSec - dt);
  if (state.p1.hp <= 0 || state.p2.hp <= 0 || state.roundTimerSec <= 0) {
    state.phase = 'round_over';
    state.phaseTimerSec = 1.6;
    state.lastEvent = 'ko';
    if (state.p1.hp > state.p2.hp) {
      state.p1.roundWins += 1;
      state.p1.state = 'victory';
      state.p2.state = state.p2.hp <= 0 ? 'ko' : 'idle';
    } else if (state.p2.hp > state.p1.hp) {
      state.p2.roundWins += 1;
      state.p2.state = 'victory';
      state.p1.state = state.p1.hp <= 0 ? 'ko' : 'idle';
    } else {
      // Double KO: award round to challenger if tied to keep match advancing cleanly
      state.p1.roundWins += 1;
    }
  }

  return state;
}
