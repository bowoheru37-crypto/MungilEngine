/**
 * Mungil Engine — Zero-GC Bounded VFX Particle Pool & Configurable Three.js Emitter
 * Strictly bounded typed-array particle pool suitable for low-end mobile (<=64 particles Tier-0, <=160 HD).
 * Supports Sparks, Dust, and Magic Aura presets in 3D Sandbox & Arena plus Canvas2D burst particles.
 */

import * as THREE from 'three';
import { clampFinite, writeHexRgbNorm } from './runtime/core.ts';

export type VfxParticleKind = 'ember' | 'mist' | 'spark' | 'heal' | 'dash';
export type ParticleEmitterPresetId = 'sparks' | 'dust' | 'magic_aura';
export type ParticleEmitterAnchor = 'player' | 'hearth' | 'ambient';

export interface ParticleEmitterConfig {
  enabled: boolean;
  preset: ParticleEmitterPresetId;
  anchor: ParticleEmitterAnchor;
  ratePerSec: number;
  speed: number;
  spreadRadius: number;
  pointSize: number;
  gravity: number;
  swirl: number;
  colorHex: string;
  secondaryColorHex: string;
  maxParticles: number;
}

const KIND_RGB: Record<VfxParticleKind, [number, number, number]> = {
  ember: [1.0, 0.62, 0.18],
  mist: [0.76, 0.94, 1.0],
  spark: [0.99, 0.88, 0.35],
  heal: [0.22, 0.92, 0.62],
  dash: [0.22, 0.84, 0.98],
};

export const PARTICLE_PRESET_CONFIGS: Readonly<Record<ParticleEmitterPresetId, ParticleEmitterConfig>> = {
  sparks: {
    enabled: true,
    preset: 'sparks',
    anchor: 'player',
    ratePerSec: 28,
    speed: 2.6,
    spreadRadius: 0.45,
    pointSize: 0.34,
    gravity: -4.2,
    swirl: 0.4,
    colorHex: '#fbbf24',
    secondaryColorHex: '#f97316',
    maxParticles: 128,
  },
  dust: {
    enabled: true,
    preset: 'dust',
    anchor: 'ambient',
    ratePerSec: 18,
    speed: 0.55,
    spreadRadius: 3.4,
    pointSize: 0.28,
    gravity: 0.18,
    swirl: 0.35,
    colorHex: '#e7d7b1',
    secondaryColorHex: '#cbd5e1',
    maxParticles: 128,
  },
  magic_aura: {
    enabled: true,
    preset: 'magic_aura',
    anchor: 'player',
    ratePerSec: 26,
    speed: 1.25,
    spreadRadius: 1.15,
    pointSize: 0.44,
    gravity: 0.85,
    swirl: 3.1,
    colorHex: '#38bdf8',
    secondaryColorHex: '#c084fc',
    maxParticles: 128,
  },
};

export function parseHexColorRgb(hex: string, fallback: [number, number, number] = [1, 0.85, 0.35]): [number, number, number] {
  if (typeof hex !== 'string') return fallback;
  const clean = hex.trim();
  const match = clean.match(/^#([0-9a-fA-F]{6})$/);
  if (!match) return fallback;
  const intVal = parseInt(match[1]!, 16);
  return [
    ((intVal >> 16) & 0xff) / 255,
    ((intVal >> 8) & 0xff) / 255,
    (intVal & 0xff) / 255,
  ];
}

export function createParticlePresetConfig(
  preset: ParticleEmitterPresetId,
  overrides: Partial<ParticleEmitterConfig> = {}
): ParticleEmitterConfig {
  const base = PARTICLE_PRESET_CONFIGS[preset] ?? PARTICLE_PRESET_CONFIGS.sparks;
  return normalizeParticleConfig({ ...base, ...overrides, preset });
}

export function normalizeParticleConfig(raw: Partial<ParticleEmitterConfig> | null | undefined): ParticleEmitterConfig {
  const preset: ParticleEmitterPresetId =
    raw?.preset === 'dust' || raw?.preset === 'magic_aura' ? raw.preset : 'sparks';
  const base = PARTICLE_PRESET_CONFIGS[preset];
  const anchor: ParticleEmitterAnchor =
    raw?.anchor === 'hearth' || raw?.anchor === 'ambient' ? raw.anchor : 'player';
  const colorHex = typeof raw?.colorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.colorHex.trim())
    ? raw.colorHex.trim().toLowerCase()
    : base.colorHex;
  const secondaryColorHex =
    typeof raw?.secondaryColorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.secondaryColorHex.trim())
      ? raw.secondaryColorHex.trim().toLowerCase()
      : base.secondaryColorHex;

  return {
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : base.enabled,
    preset,
    anchor,
    ratePerSec: clampFinite(raw?.ratePerSec, 0, 60, base.ratePerSec),
    speed: clampFinite(raw?.speed, 0.1, 6.0, base.speed),
    spreadRadius: clampFinite(raw?.spreadRadius, 0.15, 5.0, base.spreadRadius),
    pointSize: clampFinite(raw?.pointSize, 0.12, 1.25, base.pointSize),
    gravity: clampFinite(raw?.gravity, -8.0, 4.0, base.gravity),
    swirl: clampFinite(raw?.swirl, 0, 6.0, base.swirl),
    colorHex,
    secondaryColorHex,
    maxParticles: Math.round(clampFinite(raw?.maxParticles, 8, 192, base.maxParticles)),
  };
}

export class BoundedParticlePool {
  readonly capacity: number;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly col: Float32Array;
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  readonly active: Uint8Array;
  private cursor = 0;
  private activeCount = 0;

  constructor(capacity = 64) {
    this.capacity = Math.max(8, Math.min(192, Math.floor(capacity)));
    this.pos = new Float32Array(this.capacity * 3);
    this.vel = new Float32Array(this.capacity * 3);
    this.col = new Float32Array(this.capacity * 3);
    this.life = new Float32Array(this.capacity);
    this.maxLife = new Float32Array(this.capacity);
    this.active = new Uint8Array(this.capacity);
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) {
      this.active[i] = 0;
      this.life[i] = 0;
      this.pos[i * 3 + 1] = -9999;
    }
    this.activeCount = 0;
  }

  spawnParticleRgb(
    r: number,
    g: number,
    b: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    durationSec = 0.85,
    maxActiveAllowed = this.capacity
  ): void {
    const cap = Math.max(1, Math.min(this.capacity, Math.floor(maxActiveAllowed)));
    let idx = this.cursor % cap;
    if (this.active[idx] === 1 && this.activeCount < cap) {
      for (let probe = 0; probe < cap; probe++) {
        const cand = (idx + probe) % cap;
        if (this.active[cand] === 0) {
          idx = cand;
          break;
        }
      }
    }
    this.cursor = (idx + 1) % cap;
    if (this.active[idx] === 0) {
      this.active[idx] = 1;
      this.activeCount++;
    }
    const i3 = idx * 3;
    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.col[i3] = r;
    this.col[i3 + 1] = g;
    this.col[i3 + 2] = b;

    const dur = Math.max(0.15, Math.min(3.5, durationSec));
    this.life[idx] = dur;
    this.maxLife[idx] = dur;
  }

  spawnParticle(
    kind: VfxParticleKind,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    durationSec = 0.85
  ): void {
    const rgb = KIND_RGB[kind];
    this.spawnParticleRgb(rgb[0], rgb[1], rgb[2], x, y, z, vx, vy, vz, durationSec);
  }

  spawnBurst(
    kind: VfxParticleKind,
    x: number,
    y: number,
    z: number,
    count = 8,
    speed = 2.4,
    durationSec = 0.7
  ): void {
    const n = Math.min(24, Math.max(1, Math.floor(count)));
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + (this.cursor * 0.37);
      const elev = kind === 'ember' || kind === 'heal' ? 0.65 + (i % 3) * 0.25 : 0.25 + (i % 3) * 0.3;
      this.spawnParticle(
        kind,
        x + Math.cos(ang) * 0.14,
        y + (i % 2) * 0.08,
        z + Math.sin(ang) * 0.14,
        Math.cos(ang) * speed,
        elev * speed,
        Math.sin(ang) * speed,
        durationSec + (i % 3) * 0.12
      );
    }
  }

  step(dtSec: number): void {
    this.stepWithForces(dtSec, 0.18, 0, 0, 0, 0.94);
  }

  stepWithForces(
    dtSec: number,
    gravityY: number,
    swirlStrength: number,
    anchorX: number,
    anchorZ: number,
    drag = 0.95
  ): void {
    const dt = Math.min(0.1, Math.max(0, dtSec));
    if (dt === 0) return;

    const damp = Math.pow(Math.max(0.5, Math.min(0.999, drag)), dt * 60);
    let count = 0;

    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      const nextLife = this.life[i]! - dt;
      if (nextLife <= 0) {
        this.active[i] = 0;
        this.life[i] = 0;
        this.pos[i * 3 + 1] = -9999;
        continue;
      }
      this.life[i] = nextLife;
      count++;

      const i3 = i * 3;
      if (swirlStrength > 0.01) {
        const rx = this.pos[i3]! - anchorX;
        const rz = this.pos[i3 + 2]! - anchorZ;
        const dist = Math.hypot(rx, rz);
        if (dist > 0.05) {
          const tx = -rz / dist;
          const tz = rx / dist;
          // Mild tangential swirl + gentle centripetal pull to keep aura cohesive
          this.vel[i3] = this.vel[i3]! + (tx * swirlStrength - rx * 0.35) * dt;
          this.vel[i3 + 2] = this.vel[i3 + 2]! + (tz * swirlStrength - rz * 0.35) * dt;
        }
      }

      this.vel[i3] = this.vel[i3]! * damp;
      this.vel[i3 + 1] = this.vel[i3 + 1]! * damp + gravityY * dt;
      this.vel[i3 + 2] = this.vel[i3 + 2]! * damp;

      this.pos[i3] = this.pos[i3]! + this.vel[i3]! * dt;
      this.pos[i3 + 1] = this.pos[i3 + 1]! + this.vel[i3 + 1]! * dt;
      this.pos[i3 + 2] = this.pos[i3 + 2]! + this.vel[i3 + 2]! * dt;
    }
    this.activeCount = count;
  }

  renderToCanvas2d(ctx: CanvasRenderingContext2D, offsetX = 0, offsetY = 0): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      const ratio = Math.max(0, Math.min(1, this.life[i]! / Math.max(0.01, this.maxLife[i]!)));
      const i3 = i * 3;
      const r = Math.round(this.col[i3]! * 255);
      const g = Math.round(this.col[i3 + 1]! * 255);
      const b = Math.round(this.col[i3 + 2]! * 255);
      ctx.fillStyle = `rgba(${r},${g},${b},${(ratio * 0.88).toFixed(2)})`;
      const radius = 2 + ratio * 3.2;
      ctx.beginPath();
      ctx.arc(this.pos[i3]! + offsetX, this.pos[i3 + 1]! + offsetY, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export interface ThreeParticleRig {
  pool: BoundedParticlePool;
  points: THREE.Points;
  material: THREE.PointsMaterial;
  syncAndStep: (dtSec: number) => void;
  dispose: () => void;
}

function createSoftParticleTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.65)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createThreeParticleRig(capacity = 72, pointSize = 0.42): ThreeParticleRig {
  const pool = new BoundedParticlePool(capacity);
  const geometry = new THREE.BufferGeometry();

  // Initialize hidden positions so idle particles stay below ocean floor
  for (let i = 0; i < pool.capacity; i++) {
    pool.pos[i * 3 + 1] = -9999;
  }

  const posAttr = new THREE.BufferAttribute(pool.pos, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(pool.col, 3);
  colAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('color', colAttr);

  const spriteTex = createSoftParticleTexture();
  const material = new THREE.PointsMaterial({
    size: pointSize,
    map: spriteTex ?? undefined,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  const syncAndStep = (dtSec: number) => {
    pool.step(dtSec);
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  };

  const dispose = () => {
    geometry.dispose();
    material.dispose();
    spriteTex?.dispose();
  };

  return { pool, points, material, syncAndStep, dispose };
}

/**
 * Deterministic, zero-GC continuous emitter controller for Sandbox Sparks, Dust, and Magic Aura.
 */
export class ConfigurableParticleEmitter {
  private emitAccum = 0;
  private rngState = 0x9e3779b9;
  private lastPrimaryHex = '';
  private lastSecondaryHex = '';
  private readonly cachedPrimaryRgb = new Float32Array([1, 0.85, 0.35]);
  private readonly cachedSecondaryRgb = new Float32Array([1, 0.85, 0.35]);
  private readonly primaryFallbackScratch: [number, number, number] = [1, 0.85, 0.35];

  private nextRand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 0x100000000;
  }

  resetAccumulator(): void {
    this.emitAccum = 0;
  }

  emitOne(
    pool: BoundedParticlePool,
    originX: number,
    originY: number,
    originZ: number,
    config: ParticleEmitterConfig,
    maxActiveAllowed: number
  ): void {
    const primaryHex = typeof config.colorHex === 'string' ? config.colorHex : '';
    const secondaryHex = typeof config.secondaryColorHex === 'string' ? config.secondaryColorHex : '';
    let primaryDirty = false;
    if (primaryHex !== this.lastPrimaryHex) {
      this.lastPrimaryHex = primaryHex;
      writeHexRgbNorm(primaryHex, this.cachedPrimaryRgb, [1, 0.85, 0.35]);
      this.primaryFallbackScratch[0] = this.cachedPrimaryRgb[0]!;
      this.primaryFallbackScratch[1] = this.cachedPrimaryRgb[1]!;
      this.primaryFallbackScratch[2] = this.cachedPrimaryRgb[2]!;
      primaryDirty = true;
    }
    if (primaryDirty || secondaryHex !== this.lastSecondaryHex) {
      this.lastSecondaryHex = secondaryHex;
      writeHexRgbNorm(secondaryHex, this.cachedSecondaryRgb, this.primaryFallbackScratch);
    }
    const mix = this.nextRand();
    const r = this.cachedPrimaryRgb[0]! * (1 - mix) + this.cachedSecondaryRgb[0]! * mix;
    const g = this.cachedPrimaryRgb[1]! * (1 - mix) + this.cachedSecondaryRgb[1]! * mix;
    const b = this.cachedPrimaryRgb[2]! * (1 - mix) + this.cachedSecondaryRgb[2]! * mix;

    const ang = this.nextRand() * Math.PI * 2;
    const radial = (config.preset === 'magic_aura' ? 0.55 + this.nextRand() * 0.45 : this.nextRand()) * config.spreadRadius;
    const sx = originX + Math.cos(ang) * radial;
    const sz = originZ + Math.sin(ang) * radial;

    if (config.preset === 'sparks') {
      const sy = originY + 0.35 + this.nextRand() * 0.55;
      const outSpeed = (0.45 + this.nextRand() * 0.75) * config.speed;
      const vy = (0.55 + this.nextRand() * 0.8) * config.speed;
      const life = 0.48 + this.nextRand() * 0.48;
      pool.spawnParticleRgb(
        r, g, b, sx, sy, sz,
        Math.cos(ang) * outSpeed, vy, Math.sin(ang) * outSpeed,
        life, maxActiveAllowed
      );
    } else if (config.preset === 'dust') {
      const sy = originY + 0.18 + this.nextRand() * 1.9;
      const driftAng = ang + 0.4;
      const spd = (0.3 + this.nextRand() * 0.7) * config.speed;
      const vy = (this.nextRand() - 0.3) * 0.35 * config.speed;
      const life = 1.45 + this.nextRand() * 1.15;
      pool.spawnParticleRgb(
        r, g, b, sx, sy, sz,
        Math.cos(driftAng) * spd, vy, Math.sin(driftAng) * spd,
        life, maxActiveAllowed
      );
    } else {
      // Magic Aura: swirling orbital halo around the anchor
      const sy = originY + 0.15 + this.nextRand() * 1.1;
      const tx = -Math.sin(ang);
      const tz = Math.cos(ang);
      const tangSpeed = (0.65 + this.nextRand() * 0.45) * config.speed;
      const vy = (0.35 + this.nextRand() * 0.55) * config.speed;
      const life = 1.05 + this.nextRand() * 0.85;
      pool.spawnParticleRgb(
        r, g, b, sx, sy, sz,
        tx * tangSpeed, vy, tz * tangSpeed,
        life, maxActiveAllowed
      );
    }
  }

  triggerBurst(
    pool: BoundedParticlePool,
    originX: number,
    originY: number,
    originZ: number,
    config: ParticleEmitterConfig,
    count = 18,
    maxActiveAllowed = config.maxParticles
  ): void {
    const n = Math.min(36, Math.max(1, Math.floor(count)));
    for (let i = 0; i < n; i++) {
      this.emitOne(pool, originX, originY, originZ, config, maxActiveAllowed);
    }
  }

  step(
    pool: BoundedParticlePool,
    dtSec: number,
    originX: number,
    originY: number,
    originZ: number,
    config: ParticleEmitterConfig,
    tierMaxCap: number
  ): void {
    const dt = Math.min(0.1, Math.max(0, dtSec));
    const effectiveMax = Math.max(8, Math.min(pool.capacity, config.maxParticles, tierMaxCap));

    if (config.enabled && config.ratePerSec > 0 && dt > 0) {
      this.emitAccum += dt * config.ratePerSec;
      const maxSpawnThisStep = Math.min(8, effectiveMax);
      let spawned = 0;
      while (this.emitAccum >= 1 && spawned < maxSpawnThisStep) {
        this.emitAccum -= 1;
        this.emitOne(pool, originX, originY, originZ, config, effectiveMax);
        spawned++;
      }
      if (this.emitAccum > 6) this.emitAccum = 6;
    } else if (!config.enabled) {
      this.emitAccum = 0;
    }

    const drag = config.preset === 'sparks' ? 0.93 : config.preset === 'dust' ? 0.97 : 0.96;
    pool.stepWithForces(dt, config.gravity, config.swirl, originX, originZ, drag);
  }
}
