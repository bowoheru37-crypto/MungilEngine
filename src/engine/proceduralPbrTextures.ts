/**
 * Mungil Engine — Zero-404 Procedural PBR Textures, Instanced Meadow Grass & Ground-Aware Camera Rig
 *
 * Pure pixel generators work in Node unit tests without DOM canvases; Three.js wrappers attach
 * strict SRGBColorSpace for albedo maps, linear NoColorSpace for normal/roughness maps, clamped
 * anisotropy, and deterministic disposal.
 */

import * as THREE from 'three';
import { assetManager } from './assetManager.ts';

export interface NaturePbrTextureBundle {
  albedoMap: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  dispose: () => void;
}

export interface ProceduralTextureOptions {
  size?: number;
  repeat?: number;
  anisotropy?: number;
  normalStrength?: number;
  seed?: number;
  respectTierCap?: boolean;
}

function tileHash2D(ix: number, iz: number, size: number, seed: number): number {
  const wx = ((ix % size) + size) % size;
  const wz = ((iz % size) + size) % size;
  let h = (seed ^ Math.imul(wx, 374761393) ^ Math.imul(wz, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function tileValueNoise(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = tileHash2D(ix, iy, period, seed);
  const b = tileHash2D(ix + 1, iy, period, seed);
  const c = tileHash2D(ix, iy + 1, period, seed);
  const d = tileHash2D(ix + 1, iy + 1, period, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/**
 * Generates seamless tileable grayscale micro-relief height field [0..1] for terrain/stone PBR.
 */
export function sampleTileableReliefField(size: number, seed = 4207, out?: Float32Array): Float32Array {
  const safeSize = Math.max(16, Math.min(256, Math.floor(size)));
  const total = safeSize * safeSize;
  const field = out && out.length >= total ? out : new Float32Array(total);
  for (let y = 0; y < safeSize; y++) {
    for (let x = 0; x < safeSize; x++) {
      const n1 = tileValueNoise((x / safeSize) * 8, (y / safeSize) * 8, 8, seed);
      const n2 = tileValueNoise((x / safeSize) * 16, (y / safeSize) * 16, 16, seed + 17);
      const n3 = tileValueNoise((x / safeSize) * 32, (y / safeSize) * 32, 32, seed + 53);
      field[y * safeSize + x] = n1 * 0.52 + n2 * 0.32 + n3 * 0.16;
    }
  }
  return field;
}

/**
 * Builds seamless RGBA albedo pixel buffer (SRGB intended) from micro-relief & speckle variation.
 */
export function buildProceduralNatureAlbedoBytes(
  size = 128,
  seed = 4207,
  outBuffer?: Uint8Array,
  sharedRelief?: Float32Array,
): Uint8Array {
  const safeSize = Math.max(16, Math.min(256, Math.floor(size)));
  const relief = sharedRelief ?? sampleTileableReliefField(safeSize, seed);
  const needed = safeSize * safeSize * 4;
  const out = outBuffer && outBuffer.length >= needed ? outBuffer : new Uint8Array(needed);
  for (let i = 0; i < safeSize * safeSize; i++) {
    const v = relief[i]!;
    const lum = Math.max(150, Math.min(248, Math.round(192 + (v - 0.5) * 78)));
    const p = i * 4;
    out[p] = lum;
    out[p + 1] = Math.min(255, lum + 3);
    out[p + 2] = Math.max(0, lum - 2);
    out[p + 3] = 255;
  }
  return out;
}

/**
 * Builds linear tangent-space normal map RGBA bytes via Sobel finite differences on the height field.
 * Intended for THREE.NoColorSpace.
 */
export function buildProceduralTangentNormalBytes(
  size = 128,
  strength = 1.9,
  seed = 4207,
  outBuffer?: Uint8Array,
  sharedRelief?: Float32Array,
): Uint8Array {
  const safeSize = Math.max(16, Math.min(256, Math.floor(size)));
  const relief = sharedRelief ?? sampleTileableReliefField(safeSize, seed);
  const needed = safeSize * safeSize * 4;
  const out = outBuffer && outBuffer.length >= needed ? outBuffer : new Uint8Array(needed);
  const sample = (x: number, y: number): number => {
    const wx = ((x % safeSize) + safeSize) % safeSize;
    const wy = ((y % safeSize) + safeSize) % safeSize;
    return relief[wy * safeSize + wx]!;
  };

  for (let y = 0; y < safeSize; y++) {
    for (let x = 0; x < safeSize; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const p = (y * safeSize + x) * 4;
      out[p] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      out[p + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      out[p + 2] = Math.max(128, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      out[p + 3] = 255;
    }
  }
  return out;
}

/**
 * Builds linear roughness map RGBA bytes (peaks smoother, crevices rougher).
 * Intended for THREE.NoColorSpace.
 */
export function buildProceduralRoughnessBytes(
  size = 128,
  seed = 4207,
  outBuffer?: Uint8Array,
  sharedRelief?: Float32Array,
): Uint8Array {
  const safeSize = Math.max(16, Math.min(256, Math.floor(size)));
  const relief = sharedRelief ?? sampleTileableReliefField(safeSize, seed);
  const needed = safeSize * safeSize * 4;
  const out = outBuffer && outBuffer.length >= needed ? outBuffer : new Uint8Array(needed);
  for (let i = 0; i < safeSize * safeSize; i++) {
    const rough = Math.max(150, Math.min(250, Math.round(236 - relief[i]! * 62)));
    const p = i * 4;
    out[p] = rough;
    out[p + 1] = rough;
    out[p + 2] = rough;
    out[p + 3] = 255;
  }
  return out;
}

/**
 * Allocates calibrated Three.js PBR DataTexture set using assetManager TexturePool
 * (albedo SRGB + tangent normal/roughness linear) for Zero-GC reuse across scene mounts.
 */
export function createGroundNaturePbrTextureSet(
  renderer: THREE.WebGLRenderer,
  options: ProceduralTextureOptions = {}
): NaturePbrTextureBundle {
  const tierPolicy = assetManager.getPolicy();
  const maxAllowed = options.respectTierCap ? Math.min(256, tierPolicy.maxTextureDimension) : 256;
  const size = Math.max(32, Math.min(maxAllowed, Math.floor(options.size ?? (options.respectTierCap && tierPolicy.tier === 0 ? 64 : 128))));
  const repeat = Math.max(1, options.repeat ?? 14);
  const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() ?? 1;
  const anisoCeiling = options.respectTierCap ? Math.min(maxAniso, tierPolicy.maxAnisotropy) : maxAniso;
  const anisotropy = Math.max(1, Math.min(options.anisotropy ?? 4, anisoCeiling));
  const seed = options.seed ?? 4207;
  const normalStrength = options.normalStrength ?? 2.1;

  const sharedRelief = sampleTileableReliefField(size, seed);
  const exactDimensions = !options.respectTierCap;

  const albedoHandle = assetManager.acquireDataTexture({
    width: size,
    height: size,
    colorSpace: THREE.SRGBColorSpace,
    kind: 'albedo',
    repeat,
    anisotropy,
    exactDimensions,
    fillPixels: (buf, w) => {
      buildProceduralNatureAlbedoBytes(w, seed, buf, sharedRelief);
    },
  });

  const normalHandle = assetManager.acquireDataTexture({
    width: size,
    height: size,
    colorSpace: THREE.NoColorSpace,
    kind: 'normal',
    repeat,
    anisotropy,
    exactDimensions,
    fillPixels: (buf, w) => {
      buildProceduralTangentNormalBytes(w, normalStrength, seed, buf, sharedRelief);
    },
  });

  const roughnessHandle = assetManager.acquireDataTexture({
    width: size,
    height: size,
    colorSpace: THREE.NoColorSpace,
    kind: 'roughness',
    repeat,
    anisotropy,
    exactDimensions,
    fillPixels: (buf, w) => {
      buildProceduralRoughnessBytes(w, seed, buf, sharedRelief);
    },
  });

  return {
    albedoMap: albedoHandle.texture,
    normalMap: normalHandle.texture,
    roughnessMap: roughnessHandle.texture,
    dispose: () => {
      albedoHandle.release();
      normalHandle.release();
      roughnessHandle.release();
    },
  };
}

export interface CameraTerrainGuardInput {
  targetX: number;
  targetY: number;
  targetZ: number;
  desiredX: number;
  desiredY: number;
  desiredZ: number;
  sampleHeight: (x: number, z: number) => number;
  minGroundClearance?: number;
  probeSteps?: number;
}

export interface CameraTerrainGuardOutput {
  x: number;
  y: number;
  z: number;
  pulledIn: boolean;
}

/**
 * Pure camera terrain anti-clipping & slope pull-in solver.
 * Sweeps from target toward desired camera position and lifts/pulls inward if hills intersect sightline.
 */
export function computeGroundAwareCameraPosition(
  input: CameraTerrainGuardInput,
  out: CameraTerrainGuardOutput = { x: 0, y: 0, z: 0, pulledIn: false }
): CameraTerrainGuardOutput {
  const clearance = Math.max(0.45, input.minGroundClearance ?? 1.05);
  const steps = Math.max(3, Math.min(10, Math.floor(input.probeSteps ?? 5)));
  const dx = input.desiredX - input.targetX;
  const dy = input.desiredY - input.targetY;
  const dz = input.desiredZ - input.targetZ;

  let bestT = 1.0;
  let pulledIn = false;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = input.targetX + dx * t;
    const py = input.targetY + dy * t;
    const pz = input.targetZ + dz * t;
    const groundY = input.sampleHeight(px, pz);
    if (py < groundY + clearance * 0.75) {
      bestT = Math.min(bestT, Math.max(0.32, (i - 0.5) / steps));
      pulledIn = true;
      break;
    }
  }

  const finalX = input.targetX + dx * bestT;
  const finalZ = input.targetZ + dz * bestT;
  const minSafeY = input.sampleHeight(finalX, finalZ) + clearance;
  let finalY = input.targetY + dy * bestT;
  if (finalY < minSafeY) {
    finalY = minSafeY;
    pulledIn = true;
  }

  out.x = finalX;
  out.y = finalY;
  out.z = finalZ;
  out.pulledIn = pulledIn;
  return out;
}

export interface GrassScatterSpec {
  maxCount: number;
  seed: number;
  positionsX: Float32Array;
  positionsY: Float32Array;
  positionsZ: Float32Array;
  rotationsY: Float32Array;
  scales: Float32Array;
  tintsRgb: Float32Array;
  count: number;
}

/**
 * Precomputes instanced meadow grass cluster transforms grounded on valid biome hills.
 * Bounded for Itel A70 mobile budgets (18..76 tufts -> 1 single InstancedMesh draw call).
 */
export function buildInstancedMeadowTuftsSpec(
  seed: number,
  density: number,
  sampleHeight: (x: number, z: number) => number,
  islandRadius = 60
): GrassScatterSpec {
  const maxCount = Math.max(16, Math.min(96, Math.round(76 * Math.max(0.25, Math.min(1, density)))));
  const positionsX = new Float32Array(maxCount);
  const positionsY = new Float32Array(maxCount);
  const positionsZ = new Float32Array(maxCount);
  const rotationsY = new Float32Array(maxCount);
  const scales = new Float32Array(maxCount);
  const tintsRgb = new Float32Array(maxCount * 3);

  let count = 0;
  let cursor = 0;
  while (count < maxCount && cursor < maxCount * 5) {
    cursor++;
    const h1 = tileHash2D(cursor, seed & 0xffff, 4096, seed);
    const h2 = tileHash2D(cursor * 3 + 7, seed & 0xffff, 4096, seed + 13);
    const h3 = tileHash2D(cursor * 7 + 19, seed & 0xffff, 4096, seed + 41);
    const ang = h1 * Math.PI * 2;
    const dist = 5.5 + h2 * Math.max(14, islandRadius - 14);
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const y = sampleHeight(x, z);
    // Only meadow/forest ground above wet sand and below jagged alpine ridge
    if (y < 0.72 || y > 4.6) continue;

    positionsX[count] = x;
    positionsY[count] = y;
    positionsZ[count] = z;
    rotationsY[count] = h3 * Math.PI * 2;
    scales[count] = 0.78 + h1 * 0.55;

    // Rich linear-light emerald / sunlit meadow grass tint per tuft (prevents ACES washout)
    tintsRgb[count * 3] = 0.045 + h2 * 0.065;
    tintsRgb[count * 3 + 1] = 0.2 + h3 * 0.14;
    tintsRgb[count * 3 + 2] = 0.025 + h1 * 0.04;
    count++;
  }

  return {
    maxCount,
    seed,
    positionsX,
    positionsY,
    positionsZ,
    rotationsY,
    scales,
    tintsRgb,
    count,
  };
}
