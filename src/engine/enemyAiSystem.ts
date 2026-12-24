import { clamp } from './runtime/core.ts';
/**
 * Deterministic, role-driven AI state machine shared by arena enemies and NPCs.
 * Decision making is deliberately renderer-independent so it can be replayed and tested.
 */
export type EnemyAiRole = 'swarmer' | 'charger' | 'keeper' | 'guard' | 'companion';
export type EnemyAiState =
  | 'idle' | 'alert' | 'chase' | 'telegraph' | 'attack'
  | 'recover' | 'stagger' | 'flee' | 'dead';

export interface EnemyAiAgent {
  readonly id: string;
  readonly role: EnemyAiRole;
  state: EnemyAiState;
  stateElapsedSec: number;
  stateTimerSec: number;
  attackCooldownSec: number;
  attackResolved: boolean;
  hp: number;
  maxHp: number;
  lastKnownTargetX: number;
  lastKnownTargetZ: number;
  facingX: number;
  facingZ: number;
}

export interface EnemyAiContext {
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  targetAlive?: boolean;
  targetInvulnerable?: boolean;
}

export interface EnemyAiStep {
  state: EnemyAiState;
  stateChanged: boolean;
  moveX: number;
  moveZ: number;
  moveSpeed: number;
  attackStarted: boolean;
  attackHit: boolean;
  damage: number;
  telegraphing: boolean;
  distance: number;
}

export interface EnemyAiTuning {
  aggroRadius: number;
  leashRadius: number;
  attackRange: number;
  moveSpeed: number;
  telegraphSec: number;
  attackDurationSec: number;
  strikeAtSec: number;
  recoverySec: number;
  cooldownSec: number;
  damage: number;
  lungeSpeed: number;
}

export const ENEMY_AI_TUNING: Readonly<Record<EnemyAiRole, EnemyAiTuning>> = {
  swarmer: { aggroRadius: 13, leashRadius: 20, attackRange: 1.8, moveSpeed: 4.4, telegraphSec: 0.28, attackDurationSec: 0.34, strikeAtSec: 0.13, recoverySec: 0.34, cooldownSec: 0.82, damage: 8, lungeSpeed: 0 },
  charger: { aggroRadius: 15, leashRadius: 23, attackRange: 2.45, moveSpeed: 3.5, telegraphSec: 0.62, attackDurationSec: 0.48, strikeAtSec: 0.19, recoverySec: 0.55, cooldownSec: 1.25, damage: 13, lungeSpeed: 8.5 },
  keeper: { aggroRadius: 18, leashRadius: 27, attackRange: 2.85, moveSpeed: 2.35, telegraphSec: 0.82, attackDurationSec: 0.62, strikeAtSec: 0.31, recoverySec: 0.72, cooldownSec: 1.55, damage: 18, lungeSpeed: 0 },
  guard: { aggroRadius: 12, leashRadius: 19, attackRange: 2, moveSpeed: 3.2, telegraphSec: 0.42, attackDurationSec: 0.4, strikeAtSec: 0.17, recoverySec: 0.42, cooldownSec: 1.05, damage: 10, lungeSpeed: 0 },
  companion: { aggroRadius: 16, leashRadius: 22, attackRange: 2.2, moveSpeed: 3.8, telegraphSec: 0.32, attackDurationSec: 0.38, strikeAtSec: 0.16, recoverySec: 0.36, cooldownSec: 0.9, damage: 7, lungeSpeed: 0 },
};

const clampDt = (dt: number): number => clamp(dt, 0, 0.1);
const finite = (n: number): boolean => Number.isFinite(n);
const TIMER_EPSILON = 1e-8;
const transition = (agent: EnemyAiAgent, state: EnemyAiState, timer = 0): boolean => {
  if (agent.state === state) return false;
  agent.state = state;
  agent.stateElapsedSec = 0;
  agent.stateTimerSec = timer;
  if (state === 'attack') agent.attackResolved = false;
  return true;
};

export function createEnemyAiAgent(
  id: string,
  role: EnemyAiRole,
  hp: number,
  maxHp = hp,
  initialCooldownSec = 0
): EnemyAiAgent {
  if (!id.trim()) throw new TypeError('Enemy AI id must not be empty');
  if (!finite(hp) || !finite(maxHp) || maxHp <= 0 || hp < 0 || hp > maxHp) {
    throw new RangeError('Enemy AI health must be finite and within maxHp');
  }
  if (!finite(initialCooldownSec) || initialCooldownSec < 0) {
    throw new RangeError('Enemy AI cooldown must be finite and non-negative');
  }
  return {
    id, role, state: hp <= 0 ? 'dead' : 'idle',
    stateElapsedSec: 0, stateTimerSec: 0, attackCooldownSec: initialCooldownSec,
    attackResolved: false, hp, maxHp, lastKnownTargetX: 0, lastKnownTargetZ: 0,
    facingX: 0, facingZ: 1,
  };
}

/** Applies gameplay damage once and immediately moves the agent into stagger/death. */
export function damageEnemyAi(agent: EnemyAiAgent, amount: number): number {
  if (!finite(amount) || amount <= 0 || agent.state === 'dead') return 0;
  const before = agent.hp;
  agent.hp = Math.max(0, before - amount);
  const applied = before - agent.hp;
  transition(agent, agent.hp <= 0 ? 'dead' : 'stagger', agent.hp <= 0 ? 0 : 0.28);
  return applied;
}

/**
 * Advances one deterministic AI decision tick. Movement is returned as normalized steering;
 * the caller feeds it into UniversalMovementEngine for shared locomotion and animation state.
 */
export function stepEnemyAi(
  agent: EnemyAiAgent,
  dt: number,
  context: EnemyAiContext
): EnemyAiStep {
  if (!finite(dt) || dt < 0) throw new RangeError('Enemy AI dt must be finite and non-negative');
  if (![context.x, context.z, context.targetX, context.targetZ].every(finite)) {
    throw new TypeError('Enemy AI context coordinates must be finite');
  }
  const d = clampDt(dt);
  const tuning = ENEMY_AI_TUNING[agent.role];
  const dx = context.targetX - context.x;
  const dz = context.targetZ - context.z;
  const distance = Math.hypot(dx, dz);
  const invDistance = distance > 1e-8 ? 1 / distance : 0;
  const dirX = dx * invDistance;
  const dirZ = dz * invDistance;
  const previous = agent.state;
  let attackHit = false;
  let attackStarted = false;
  let moveX = 0;
  let moveZ = 0;

  agent.attackCooldownSec = Math.max(0, agent.attackCooldownSec - d);
  agent.stateElapsedSec += d;
  if (context.targetAlive === false && agent.state !== 'dead') {
    transition(agent, 'idle');
  }

  if (agent.hp <= 0) transition(agent, 'dead');
  if (agent.state !== 'dead' && context.targetAlive !== false) {
    const lockChargerAim =
      agent.role === 'charger' &&
      agent.state === 'telegraph' &&
      agent.stateTimerSec <= tuning.telegraphSec * 0.35;
    if (distance <= tuning.leashRadius) {
      agent.lastKnownTargetX = context.targetX;
      agent.lastKnownTargetZ = context.targetZ;
      if (distance > 1e-8 && !lockChargerAim) {
        agent.facingX = dirX;
        agent.facingZ = dirZ;
      }
    }

    const shouldFlee =
      agent.role !== 'keeper' &&
      agent.role !== 'companion' &&
      agent.hp / agent.maxHp <= 0.2;

    switch (agent.state) {
      case 'idle':
        if (distance <= tuning.aggroRadius) {
          transition(agent, 'alert', 0.24);
        }
        break;
      case 'alert':
        agent.stateTimerSec = Math.max(0, agent.stateTimerSec - d);
        if (distance > tuning.leashRadius) transition(agent, 'idle');
        else if (agent.stateTimerSec <= TIMER_EPSILON) transition(agent, shouldFlee ? 'flee' : 'chase');
        break;
      case 'chase':
        if (shouldFlee) {
          transition(agent, 'flee');
        } else if (distance > tuning.leashRadius) {
          transition(agent, 'idle');
        } else if (distance <= tuning.attackRange && agent.attackCooldownSec <= 0) {
          transition(agent, 'telegraph', tuning.telegraphSec);
        } else if (distance > tuning.attackRange * 0.82) {
          moveX = dirX;
          moveZ = dirZ;
        }
        break;
      case 'flee':
        if (agent.hp / agent.maxHp >= 0.35) {
          transition(agent, 'chase');
        } else if (distance > tuning.leashRadius) {
          transition(agent, 'idle');
        } else {
          moveX = -dirX;
          moveZ = -dirZ;
        }
        break;
      case 'telegraph':
        agent.stateTimerSec = Math.max(0, agent.stateTimerSec - d);
        if (distance > tuning.attackRange * 1.8) {
          transition(agent, 'chase');
        } else if (agent.stateTimerSec <= TIMER_EPSILON) {
          transition(agent, 'attack');
          attackStarted = true;
        }
        break;
      case 'attack':
        if (agent.role === 'charger' && agent.stateElapsedSec < 0.22) {
          moveX = agent.facingX;
          moveZ = agent.facingZ;
        }
        if (!agent.attackResolved && agent.stateElapsedSec >= tuning.strikeAtSec) {
          agent.attackResolved = true;
          attackHit = distance <= tuning.attackRange + (agent.role === 'charger' ? 1.15 : 0);
        }
        if (agent.stateElapsedSec >= tuning.attackDurationSec) {
          agent.attackCooldownSec = tuning.cooldownSec;
          transition(agent, 'recover', tuning.recoverySec);
        }
        break;
      case 'recover':
        agent.stateTimerSec = Math.max(0, agent.stateTimerSec - d);
        if (agent.stateTimerSec <= TIMER_EPSILON) transition(agent, distance <= tuning.leashRadius ? 'chase' : 'idle');
        break;
      case 'stagger':
        agent.stateTimerSec = Math.max(0, agent.stateTimerSec - d);
        if (agent.stateTimerSec <= TIMER_EPSILON) transition(agent, 'chase');
        break;
    }
  }

  const speed = agent.state === 'attack' && agent.role === 'charger'
    ? tuning.lungeSpeed
    : tuning.moveSpeed;
  return {
    state: agent.state,
    stateChanged: previous !== agent.state,
    moveX,
    moveZ,
    moveSpeed: speed,
    attackStarted,
    attackHit,
    damage: attackHit && context.targetInvulnerable !== true ? tuning.damage : 0,
    telegraphing: agent.state === 'telegraph',
    distance,
  };
}


export type EnemyAiArenaRole = Exclude<EnemyAiRole, 'companion'>;

export interface EnemyAiSpawnConfig {
  role: EnemyAiArenaRole;
  x: number;
  z: number;
  hp: number;
  radius: number;
}

/** Deterministic hostile arena roster. Companion allies use a separate target/follow contract. */
export function createArenaEnemyRoster(wave: number): EnemyAiSpawnConfig[] {
  if (!Number.isInteger(wave) || wave < 1 || wave > 10_000) {
    throw new RangeError('Arena wave must be an integer between 1 and 10000');
  }
  return [
    { role: 'swarmer', x: -7, z: -5, hp: 35, radius: 0.72 },
    { role: 'swarmer', x: 7, z: -6, hp: 35, radius: 0.72 },
    { role: 'charger', x: -5, z: -10, hp: 65, radius: 0.9 },
    { role: 'guard', x: 9, z: -8, hp: 55 + Math.floor((wave - 1) * 3), radius: 0.82 },
    { role: 'keeper', x: 0, z: -11, hp: 140 + (wave - 1) * 45, radius: 1.35 },
  ];
}
