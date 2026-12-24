import { clamp } from '../engine/runtime/core';

/**
 * Arcade Top-Down Circuit Racing Simulation Core (deterministic, offline-ready).
 * Implements varied closed-loop tracks, drift-boost charging, nitro reserves,
 * off-track drag, boost pads, oil hazards, checkpoint validation, lap counter,
 * real-time race ranking, and waypoint-following AI rivals.
 */

export type TrackLayoutId = 'grand_oval' | 's_curve_gp' | 'coastal_chicane' | 'hairpin_canyon';

export interface TrackPoint {
  readonly x: number;
  readonly y: number;
}

export interface TrackPad {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly kind: 'boost' | 'hazard';
}

export interface RacerInput {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  drift: boolean;
  nitro: boolean;
}

export interface RacerEntity {
  id: string;
  name: string;
  isPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  nitro: number;
  driftCharge: number;
  drifting: boolean;
  miniTurboSec: number;
  hazardSpinSec: number;
  onRoad: boolean;
  lap: number;
  nextCheckpoint: number;
  totalProgress: number;
  rank: number;
  finished: boolean;
  finishTimeSec: number | null;
  color: string;
  accent: string;
  aiLineOffset: number;
  aiSkill: number;
}

export interface RacingSimState {
  trackId: TrackLayoutId;
  waypoints: TrackPoint[];
  trackHalfWidth: number;
  pads: TrackPad[];
  totalLaps: number;
  phase: 'countdown' | 'racing' | 'finished';
  elapsedSec: number;
  countdownSec: number;
  racers: RacerEntity[];
  bestLapSec: number | null;
  currentLapStartSec: number;
  lastEvent: 'none' | 'drift_boost' | 'boost_pad' | 'hazard' | 'lap' | 'finish';
}

export function buildTrackWaypoints(layoutId: TrackLayoutId): TrackPoint[] {
  switch (layoutId) {
    case 's_curve_gp':
      return [
        { x: 260, y: 470 },
        { x: 520, y: 470 },
        { x: 740, y: 430 },
        { x: 820, y: 310 },
        { x: 730, y: 210 },
        { x: 570, y: 225 },
        { x: 470, y: 120 },
        { x: 270, y: 110 },
        { x: 140, y: 205 },
        { x: 150, y: 370 },
      ];
    case 'coastal_chicane':
      return [
        { x: 240, y: 465 },
        { x: 500, y: 465 },
        { x: 710, y: 455 },
        { x: 825, y: 355 },
        { x: 790, y: 225 },
        { x: 645, y: 170 },
        { x: 505, y: 240 },
        { x: 355, y: 120 },
        { x: 170, y: 145 },
        { x: 120, y: 310 },
      ];
    case 'hairpin_canyon':
      return [
        { x: 250, y: 470 },
        { x: 690, y: 470 },
        { x: 830, y: 390 },
        { x: 800, y: 280 },
        { x: 620, y: 295 },
        { x: 560, y: 170 },
        { x: 760, y: 115 },
        { x: 460, y: 95 },
        { x: 180, y: 135 },
        { x: 135, y: 325 },
      ];
    case 'grand_oval':
    default:
      return [
        { x: 300, y: 455 },
        { x: 660, y: 455 },
        { x: 810, y: 365 },
        { x: 810, y: 205 },
        { x: 660, y: 115 },
        { x: 300, y: 115 },
        { x: 150, y: 205 },
        { x: 150, y: 365 },
      ];
  }
}

export function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

export function distanceToTrackCenterline(waypoints: readonly TrackPoint[], px: number, py: number): number {
  let best = Number.POSITIVE_INFINITY;
  const n = waypoints.length;
  for (let i = 0; i < n; i += 1) {
    const a = waypoints[i]!;
    const b = waypoints[(i + 1) % n]!;
    const d = distanceToSegment(px, py, a.x, a.y, b.x, b.y);
    if (d < best) best = d;
  }
  return best;
}

export function emptyRacerInput(): RacerInput {
  return { throttle: false, brake: false, left: false, right: false, drift: false, nitro: false };
}

export function createRacingSim(options: {
  trackId?: TrackLayoutId;
  totalLaps?: number;
  playerName?: string;
  playerColor?: string;
  playerAccent?: string;
  skipCountdown?: boolean;
} = {}): RacingSimState {
  const trackId = options.trackId ?? 's_curve_gp';
  const waypoints = buildTrackWaypoints(trackId);
  const trackHalfWidth = 56;
  const start = waypoints[0]!;
  const next = waypoints[1]!;
  const startAngle = Math.atan2(next.y - start.y, next.x - start.x);
  const nx = -Math.sin(startAngle);
  const ny = Math.cos(startAngle);

  const pads: TrackPad[] = [
    { x: waypoints[2]!.x, y: waypoints[2]!.y, radius: 28, kind: 'boost' },
    { x: waypoints[Math.floor(waypoints.length * 0.6)]!.x, y: waypoints[Math.floor(waypoints.length * 0.6)]!.y, radius: 28, kind: 'boost' },
    { x: waypoints[Math.floor(waypoints.length * 0.4)]!.x + 14, y: waypoints[Math.floor(waypoints.length * 0.4)]!.y - 8, radius: 22, kind: 'hazard' },
  ];

  const racers: RacerEntity[] = [
    {
      id: 'racer_p1',
      name: options.playerName ?? 'You',
      isPlayer: true,
      x: start.x - Math.cos(startAngle) * 10 + nx * 16,
      y: start.y - Math.sin(startAngle) * 10 + ny * 16,
      vx: 0,
      vy: 0,
      angle: startAngle,
      speed: 0,
      nitro: 50,
      driftCharge: 0,
      drifting: false,
      miniTurboSec: 0,
      hazardSpinSec: 0,
      onRoad: true,
      lap: 1,
      nextCheckpoint: 1,
      totalProgress: 0,
      rank: 1,
      finished: false,
      finishTimeSec: null,
      color: options.playerColor ?? '#f43f5e',
      accent: options.playerAccent ?? '#fde047',
      aiLineOffset: 0,
      aiSkill: 1,
    },
    {
      id: 'racer_ai_1',
      name: 'Apex Viper',
      isPlayer: false,
      x: start.x - Math.cos(startAngle) * 10 - nx * 16,
      y: start.y - Math.sin(startAngle) * 10 - ny * 16,
      vx: 0,
      vy: 0,
      angle: startAngle,
      speed: 0,
      nitro: 40,
      driftCharge: 0,
      drifting: false,
      miniTurboSec: 0,
      hazardSpinSec: 0,
      onRoad: true,
      lap: 1,
      nextCheckpoint: 1,
      totalProgress: 0,
      rank: 2,
      finished: false,
      finishTimeSec: null,
      color: '#0ea5e9',
      accent: '#7dd3fc',
      aiLineOffset: -14,
      aiSkill: 0.92,
    },
    {
      id: 'racer_ai_2',
      name: 'Cobalt Drift',
      isPlayer: false,
      x: start.x - Math.cos(startAngle) * 44 + nx * 16,
      y: start.y - Math.sin(startAngle) * 44 + ny * 16,
      vx: 0,
      vy: 0,
      angle: startAngle,
      speed: 0,
      nitro: 40,
      driftCharge: 0,
      drifting: false,
      miniTurboSec: 0,
      hazardSpinSec: 0,
      onRoad: true,
      lap: 1,
      nextCheckpoint: 1,
      totalProgress: 0,
      rank: 3,
      finished: false,
      finishTimeSec: null,
      color: '#10b981',
      accent: '#a7f3d0',
      aiLineOffset: 14,
      aiSkill: 0.87,
    },
    {
      id: 'racer_ai_3',
      name: 'Amber Spark',
      isPlayer: false,
      x: start.x - Math.cos(startAngle) * 44 - nx * 16,
      y: start.y - Math.sin(startAngle) * 44 - ny * 16,
      vx: 0,
      vy: 0,
      angle: startAngle,
      speed: 0,
      nitro: 40,
      driftCharge: 0,
      drifting: false,
      miniTurboSec: 0,
      hazardSpinSec: 0,
      onRoad: true,
      lap: 1,
      nextCheckpoint: 1,
      totalProgress: 0,
      rank: 4,
      finished: false,
      finishTimeSec: null,
      color: '#a855f7',
      accent: '#f0abfc',
      aiLineOffset: 0,
      aiSkill: 0.82,
    },
  ];

  return {
    trackId,
    waypoints,
    trackHalfWidth,
    pads,
    totalLaps: Math.max(1, Math.min(10, options.totalLaps ?? 3)),
    phase: options.skipCountdown ? 'racing' : 'countdown',
    elapsedSec: 0,
    countdownSec: options.skipCountdown ? 0 : 2.2,
    racers,
    bestLapSec: null,
    currentLapStartSec: 0,
    lastEvent: 'none',
  };
}

function wrapAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export function computeAiRacerInput(state: RacingSimState, racer: RacerEntity): RacerInput {
  const wp = state.waypoints[racer.nextCheckpoint]!;
  const prev = state.waypoints[(racer.nextCheckpoint - 1 + state.waypoints.length) % state.waypoints.length]!;
  const segAngle = Math.atan2(wp.y - prev.y, wp.x - prev.x);
  const tx = wp.x - Math.sin(segAngle) * racer.aiLineOffset;
  const ty = wp.y + Math.cos(segAngle) * racer.aiLineOffset;
  const desired = Math.atan2(ty - racer.y, tx - racer.x);
  const diff = wrapAngle(desired - racer.angle);
  return {
    throttle: true,
    brake: false,
    left: diff < -0.09,
    right: diff > 0.09,
    drift: Math.abs(diff) > 0.52 && racer.speed > 170,
    nitro: Math.abs(diff) < 0.14 && racer.nitro > 60 && racer.onRoad,
  };
}

function stepRacer(state: RacingSimState, r: RacerEntity, inp: RacerInput, dt: number): void {
  const steerDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  r.onRoad = distanceToTrackCenterline(state.waypoints, r.x, r.y) <= state.trackHalfWidth;

  if (r.hazardSpinSec > 0) {
    r.hazardSpinSec = Math.max(0, r.hazardSpinSec - dt);
    r.angle += 7.5 * dt;
    r.speed *= 0.94;
  } else {
    const isDrifting = inp.drift && steerDir !== 0 && r.speed > 110;
    if (isDrifting) {
      r.drifting = true;
      r.driftCharge = Math.min(1.5, r.driftCharge + dt);
    } else {
      if (r.drifting && r.driftCharge >= 0.45) {
        r.miniTurboSec = Math.min(1.1, 0.4 + r.driftCharge * 0.45);
        r.nitro = Math.min(100, r.nitro + 16);
        if (r.isPlayer) state.lastEvent = 'drift_boost';
      }
      r.drifting = false;
      r.driftCharge = 0;
    }

    const usingNitro = inp.nitro && r.nitro > 1;
    if (usingNitro) r.nitro = Math.max(0, r.nitro - 28 * dt);
    if (r.miniTurboSec > 0) r.miniTurboSec = Math.max(0, r.miniTurboSec - dt);

    const maxSpeed = (r.isPlayer ? 285 : 275 * r.aiSkill)
      * (r.onRoad ? 1 : 0.6)
      * (usingNitro ? 1.28 : 1)
      * (r.miniTurboSec > 0 ? 1.22 : 1);
    const accel = r.isPlayer ? 360 : 320 * r.aiSkill;

    if (inp.throttle) {
      r.speed = Math.min(maxSpeed, r.speed + accel * dt);
    } else if (inp.brake) {
      r.speed = Math.max(-85, r.speed - 380 * dt);
    } else {
      r.speed *= Math.pow(0.28, dt);
      if (Math.abs(r.speed) < 2) r.speed = 0;
    }
    if (r.speed > maxSpeed) {
      r.speed += (maxSpeed - r.speed) * Math.min(1, dt * 4);
    }

    const steerRate = r.drifting ? 3.5 : 2.65;
    const speedFactor = Math.min(1, Math.abs(r.speed) / 80) * (r.speed >= 0 ? 1 : -1);
    r.angle = wrapAngle(r.angle + steerDir * steerRate * speedFactor * dt);
  }

  // Lateral grip blending gives responsive drift slide without uncontrollable spinouts
  const grip = r.drifting ? 3.2 : r.onRoad ? 8.5 : 4.5;
  const targetVx = Math.cos(r.angle) * r.speed;
  const targetVy = Math.sin(r.angle) * r.speed;
  const blend = Math.min(1, grip * dt);
  r.vx += (targetVx - r.vx) * blend;
  r.vy += (targetVy - r.vy) * blend;
  r.x = Math.max(24, Math.min(936, r.x + r.vx * dt));
  r.y = Math.max(24, Math.min(516, r.y + r.vy * dt));

  // Track pads (boost / oil hazard)
  for (const pad of state.pads) {
    if (Math.hypot(r.x - pad.x, r.y - pad.y) <= pad.radius + 10) {
      if (pad.kind === 'boost') {
        r.miniTurboSec = Math.max(r.miniTurboSec, 0.75);
        r.nitro = Math.min(100, r.nitro + 12 * dt * 10);
        if (r.isPlayer) state.lastEvent = 'boost_pad';
      } else if (r.hazardSpinSec <= 0) {
        r.hazardSpinSec = 0.55;
        if (r.isPlayer) state.lastEvent = 'hazard';
      }
    }
  }

  // Checkpoint & lap validation
  const cp = state.waypoints[r.nextCheckpoint]!;
  if (Math.hypot(r.x - cp.x, r.y - cp.y) <= state.trackHalfWidth + 28) {
    if (r.nextCheckpoint === 0) {
      if (r.isPlayer) {
        const lapDur = state.elapsedSec - state.currentLapStartSec;
        if (state.bestLapSec === null || lapDur < state.bestLapSec) state.bestLapSec = lapDur;
        state.currentLapStartSec = state.elapsedSec;
      }
      if (r.lap >= state.totalLaps) {
        if (!r.finished) {
          r.finished = true;
          r.finishTimeSec = state.elapsedSec;
          if (r.isPlayer) {
            state.phase = 'finished';
            state.lastEvent = 'finish';
          }
        }
      } else {
        r.lap += 1;
        if (r.isPlayer) state.lastEvent = 'lap';
      }
    }
    r.nextCheckpoint = (r.nextCheckpoint + 1) % state.waypoints.length;
  }

  const distToNext = Math.hypot(cp.x - r.x, cp.y - r.y);
  const completedInLap = r.nextCheckpoint === 0 ? state.waypoints.length : r.nextCheckpoint;
  r.totalProgress = (r.finished ? state.totalLaps + 1 : r.lap) * state.waypoints.length + completedInLap - Math.min(0.99, distToNext / 600);
}

export function stepRacingSim(state: RacingSimState, dtSec: number, playerInput: RacerInput): RacingSimState {
  const dt = Number.isFinite(dtSec) ? Math.max(0, Math.min(0.05, dtSec)) : 1 / 60;
  state.lastEvent = 'none';

  if (state.phase === 'countdown') {
    state.countdownSec = Math.max(0, state.countdownSec - dt);
    if (state.countdownSec === 0) {
      state.phase = 'racing';
      state.currentLapStartSec = state.elapsedSec;
    }
    return state;
  }
  if (state.phase === 'finished') return state;

  state.elapsedSec += dt;
  for (const r of state.racers) {
    const inp = r.isPlayer ? playerInput : computeAiRacerInput(state, r);
    stepRacer(state, r, inp, dt);
  }

  // Soft bumper separation between racers
  for (let i = 0; i < state.racers.length; i += 1) {
    for (let j = i + 1; j < state.racers.length; j += 1) {
      const a = state.racers[i]!;
      const b = state.racers[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.001 && dist < 24) {
        const push = (24 - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  // Ranking update (1st..4th)
  const ordered = [...state.racers].sort((a, b) => b.totalProgress - a.totalProgress);
  ordered.forEach((r, idx) => {
    r.rank = idx + 1;
  });

  return state;
}
