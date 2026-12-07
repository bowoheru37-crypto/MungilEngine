/**
 * Mungil Engine — Zero-GC Bounded VFX Particle Pool
 * Strictly bounded typed-array particle pool suitable for low-end mobile (<=64 particles Eco, <=128 Balanced/HD).
 * Supports both Three.js Points rendering (3D Sandbox & Arena) and Canvas2D burst particles (2D mode).
 */

import * as THREE from 'three';

export type VfxParticleKind = 'ember' | 'mist' | 'spark' | 'heal' | 'dash';

const KIND_RGB: Record<VfxParticleKind, [number, number, number]> = {
  ember: [1.0, 0.62, 0.18],
  mist: [0.76, 0.94, 1.0],
  spark: [0.99, 0.88, 0.35],
  heal: [0.22, 0.92, 0.62],
  dash: [0.22, 0.84, 0.98],
};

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
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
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

    const rgb = KIND_RGB[kind];
    this.col[i3] = rgb[0];
    this.col[i3 + 1] = rgb[1];
    this.col[i3 + 2] = rgb[2];

    const dur = Math.max(0.15, Math.min(3.5, durationSec));
    this.life[idx] = dur;
    this.maxLife[idx] = dur;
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
    const dt = Math.min(0.1, Math.max(0, dtSec));
    if (dt === 0) return;

    let count = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      const nextLife = this.life[i]! - dt;
      if (nextLife <= 0) {
        this.active[i] = 0;
        this.life[i] = 0;
        this.pos[i * 3 + 1] = -9999; // move offscreen cleanly
        continue;
      }
      this.life[i] = nextLife;
      count++;

      const i3 = i * 3;
      this.pos[i3] = this.pos[i3]! + this.vel[i3]! * dt;
      this.pos[i3 + 1] = this.pos[i3 + 1]! + this.vel[i3 + 1]! * dt;
      this.pos[i3 + 2] = this.pos[i3 + 2]! + this.vel[i3 + 2]! * dt;

      // Gentle upward buoyancy + velocity damping
      this.vel[i3] = this.vel[i3]! * 0.94;
      this.vel[i3 + 1] = this.vel[i3 + 1]! * 0.96 + 0.18 * dt;
      this.vel[i3 + 2] = this.vel[i3 + 2]! * 0.94;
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

  return { pool, points, syncAndStep, dispose };
}
