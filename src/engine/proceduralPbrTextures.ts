/**
 * Mungil Engine — Zero-404 Procedural PBR Textures, Instanced Meadow Grass & Ground-Aware Camera Rig
 *
 * Pure pixel generators work in Node unit tests without DOM canvases; Three.js wrappers attach
 * strict SRGBColorSpace for albedo maps, linear NoColorSpace for normal/roughness maps, clamped
 * anisotropy, and deterministic disposal.
 */

import * as THREE from 'three';
import { assetManager } from './assetManager.ts';
import { clampFinite, clampInt } from './runtime/core.ts';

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

interface ReliefOctaveTable {
  period: number;
  idx0: Uint16Array;
  idx1: Uint16Array;
  u: Float64Array;
  grid: Float64Array | null;
}

function buildReliefOctaveTable(safeSize: number, period: number, seed: number, total: number): ReliefOctaveTable {
  const idx0 = new Uint16Array(safeSize);
  const idx1 = new Uint16Array(safeSize);
  const u = new Float64Array(safeSize);

  for (let i = 0; i < safeSize; i++) {
    const coord = (i / safeSize) * period;
    const ic = Math.floor(coord);
    const fc = coord - ic;
    const c0 = ((ic % period) + period) % period;
    idx0[i] = c0;
    idx1[i] = c0 + 1 === period ? 0 : c0 + 1;
    u[i] = fc * fc * (3 - 2 * fc);
  }

  let grid: Float64Array | null = null;
  if (period * period <= total) {
    grid = new Float64Array(period * period);
    for (let gy = 0; gy < period; gy++) {
      const row = gy * period;
      for (let gx = 0; gx < period; gx++) {
        grid[row + gx] = tileHash2D(gx, gy, period, seed);
      }
    }
  }

  return { period, idx0, idx1, u, grid };
}

/**
 * Generates seamless tileable grayscale micro-relief height field [0..1] for terrain/stone PBR.
 */
export function sampleTileableReliefField(size: number, seed = 4207, out?: Float32Array): Float32Array {
  const safeSize = clampInt(size, 16, 256, 128);
  const safeSeed = Number.isFinite(seed) ? (seed | 0) : 4207;
  const total = safeSize * safeSize;
  const field = out && out.length >= total ? out : new Float32Array(total);
  const seed2 = safeSeed + 17;
  const seed3 = safeSeed + 53;
  const t1 = buildReliefOctaveTable(safeSize, 8, safeSeed, total);
  const t2 = buildReliefOctaveTable(safeSize, 16, seed2, total);
  const t3 = buildReliefOctaveTable(safeSize, 32, seed3, total);

  const g1 = t1.grid;
  const g2 = t2.grid;
  const g3 = t3.grid;
  const p1 = t1.period;
  const p2 = t2.period;
  const p3 = t3.period;

  if (g1 !== null && g2 !== null && g3 !== null) {
    const t1Idx0 = t1.idx0, t1Idx1 = t1.idx1, t1U = t1.u;
    const t2Idx0 = t2.idx0, t2Idx1 = t2.idx1, t2U = t2.u;
    const t3Idx0 = t3.idx0, t3Idx1 = t3.idx1, t3U = t3.u;

    for (let y = 0; y < safeSize; y++) {
      const row = y * safeSize;
      const r1_0 = t1Idx0[y]! * p1, r1_1 = t1Idx1[y]! * p1, ty1 = t1U[y]!;
      const r2_0 = t2Idx0[y]! * p2, r2_1 = t2Idx1[y]! * p2, ty2 = t2U[y]!;
      const r3_0 = t3Idx0[y]! * p3, r3_1 = t3Idx1[y]! * p3, ty3 = t3U[y]!;

      for (let x = 0; x < safeSize; x++) {
        const x10 = t1Idx0[x]!, x11 = t1Idx1[x]!, tx1 = t1U[x]!;
        const a1 = g1[r1_0 + x10]!, b1 = g1[r1_0 + x11]!, c1 = g1[r1_1 + x10]!, d1 = g1[r1_1 + x11]!;
        const n1 = a1 + (b1 - a1) * tx1 + (c1 - a1) * ty1 + (a1 - b1 - c1 + d1) * tx1 * ty1;

        const x20 = t2Idx0[x]!, x21 = t2Idx1[x]!, tx2 = t2U[x]!;
        const a2 = g2[r2_0 + x20]!, b2 = g2[r2_0 + x21]!, c2 = g2[r2_1 + x20]!, d2 = g2[r2_1 + x21]!;
        const n2 = a2 + (b2 - a2) * tx2 + (c2 - a2) * ty2 + (a2 - b2 - c2 + d2) * tx2 * ty2;

        const x30 = t3Idx0[x]!, x31 = t3Idx1[x]!, tx3 = t3U[x]!;
        const a3 = g3[r3_0 + x30]!, b3 = g3[r3_0 + x31]!, c3 = g3[r3_1 + x30]!, d3 = g3[r3_1 + x31]!;
        const n3 = a3 + (b3 - a3) * tx3 + (c3 - a3) * ty3 + (a3 - b3 - c3 + d3) * tx3 * ty3;

        field[row + x] = n1 * 0.52 + n2 * 0.32 + n3 * 0.16;
      }
    }
  } else {
    const sampleFallback = (tbl: ReliefOctaveTable, x: number, y: number, s: number): number => {
      const gx0 = tbl.idx0[x]!, gx1 = tbl.idx1[x]!, tx = tbl.u[x]!;
      const gy0 = tbl.idx0[y]!, gy1 = tbl.idx1[y]!, ty = tbl.u[y]!;
      const a = tbl.grid ? tbl.grid[gy0 * tbl.period + gx0]! : tileHash2D(gx0, gy0, tbl.period, s);
      const b = tbl.grid ? tbl.grid[gy0 * tbl.period + gx1]! : tileHash2D(gx1, gy0, tbl.period, s);
      const c = tbl.grid ? tbl.grid[gy1 * tbl.period + gx0]! : tileHash2D(gx0, gy1, tbl.period, s);
      const d = tbl.grid ? tbl.grid[gy1 * tbl.period + gx1]! : tileHash2D(gx1, gy1, tbl.period, s);
      return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    };
    for (let y = 0; y < safeSize; y++) {
      const row = y * safeSize;
      for (let x = 0; x < safeSize; x++) {
        const n1 = sampleFallback(t1, x, y, seed);
        const n2 = sampleFallback(t2, x, y, seed2);
        const n3 = sampleFallback(t3, x, y, seed3);
        field[row + x] = n1 * 0.52 + n2 * 0.32 + n3 * 0.16;
      }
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
  const safeSize = clampInt(size, 16, 256, 128);
  const relief = sharedRelief ?? sampleTileableReliefField(safeSize, seed);
  const pixelCount = safeSize * safeSize;
  const needed = pixelCount * 4;
  const out = outBuffer && outBuffer.length >= needed ? outBuffer : new Uint8Array(needed);
  for (let i = 0; i < pixelCount; i++) {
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
  const safeSize = clampInt(size, 16, 256, 128);
  const safeStrength = clampFinite(strength, 0.05, 16, 1.9);
  const relief = sharedRelief ?? sampleTileableReliefField(safeSize, seed);
  const needed = safeSize * safeSize * 4;
  const out = outBuffer && outBuffer.length >= needed ? outBuffer : new Uint8Array(needed);
  const sizeMinus1 = safeSize - 1;

  for (let y = 0; y < safeSize; y++) {
    const row = y * safeSize;
    const rowYm = (y === 0 ? sizeMinus1 : y - 1) * safeSize;
    const rowYp = (y === sizeMinus1 ? 0 : y + 1) * safeSize;
    for (let x = 0; x < safeSize; x++) {
      const xm = x === 0 ? sizeMinus1 : x - 1;
      const xp = x === sizeMinus1 ? 0 : x + 1;
      const dx = (relief[row + xp]! - relief[row + xm]!) * safeStrength;
      const dy = (relief[rowYp + x]! - relief[rowYm + x]!) * safeStrength;
      const nx = -dx;
      const ny = -dy;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1.0);
      const rx = nx * invLen;
      const ry = ny * invLen;
      const rz = invLen;

      const p = (row + x) * 4;
      out[p] = Math.max(0, Math.min(255, Math.round((rx * 0.5 + 0.5) * 255)));
      out[p + 1] = Math.max(0, Math.min(255, Math.round((ry * 0.5 + 0.5) * 255)));
      out[p + 2] = Math.max(128, Math.min(255, Math.round((rz * 0.5 + 0.5) * 255)));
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
  const safeSize = clampInt(size, 16, 256, 128);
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
  const defaultSize = options.respectTierCap && tierPolicy.tier === 0 ? 64 : 128;
  const size = clampInt(options.size, 32, maxAllowed, Math.min(maxAllowed, defaultSize));
  const repeat = clampFinite(options.repeat, 1, 256, 14);
  const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() ?? 1;
  const anisoCeiling = options.respectTierCap ? Math.min(maxAniso, tierPolicy.maxAnisotropy) : maxAniso;
  const anisotropy = clampFinite(options.anisotropy, 1, Math.max(1, anisoCeiling), Math.min(4, Math.max(1, anisoCeiling)));
  const seed = Number.isFinite(options.seed) ? (options.seed! | 0) : 4207;
  const normalStrength = clampFinite(options.normalStrength, 0.05, 16, 2.1);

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
      buildProceduralNatureAlbedoBytes(w, seed, buf, sharedRelief.length === w * w ? sharedRelief : undefined);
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
      buildProceduralTangentNormalBytes(w, normalStrength, seed, buf, sharedRelief.length === w * w ? sharedRelief : undefined);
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
      buildProceduralRoughnessBytes(w, seed, buf, sharedRelief.length === w * w ? sharedRelief : undefined);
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
  const clearance = clampFinite(input.minGroundClearance, 0.45, 32, 1.05);
  const steps = clampInt(input.probeSteps, 3, 10, 5);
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
  const safeSeed = Number.isFinite(seed) ? (seed | 0) : 0;
  const safeDensity = clampFinite(density, 0.25, 1, 0.6);
  const safeRadius = clampFinite(islandRadius, 12, 512, 60);
  const maxCount = Math.max(16, Math.min(96, Math.round(76 * safeDensity)));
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
    const h1 = tileHash2D(cursor, safeSeed & 0xffff, 4096, safeSeed);
    const h2 = tileHash2D(cursor * 3 + 7, safeSeed & 0xffff, 4096, safeSeed + 13);
    const h3 = tileHash2D(cursor * 7 + 19, safeSeed & 0xffff, 4096, safeSeed + 41);
    const ang = h1 * Math.PI * 2;
    const dist = 5.5 + h2 * Math.max(14, safeRadius - 14);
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
