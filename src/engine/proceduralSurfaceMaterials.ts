/**
 * MungilEngine — deterministic, bounded procedural PBR surface maps.
 *
 * CPU-only generation; no network, canvas, ambient randomness or browser APIs.
 * Base color is sRGB. Normal, roughness and metalness are linear data textures.
 */
import * as THREE from 'three';
import { clamp } from './runtime/core.ts';

export type ProceduralSurfaceProfile = 'neutral' | 'skin' | 'cloth' | 'leather' | 'metal' | 'hair' | 'stone';

export interface ProceduralSurfaceMapSet {
  baseColorMap: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  metalnessMap: THREE.DataTexture;
  /** Linear cavity Ambient Occlusion map derived from micro/meso height relief. */
  aoMap: THREE.DataTexture;
  seed: number;
  size: number;
  profile: ProceduralSurfaceProfile;
  /** Idempotently releases all five GPU-uploadable texture resources. */
  dispose: () => void;
}

export interface ProceduralSurfaceMapOptions {
  seed?: number;
  size?: number;
  roughness?: number;
  metalness?: number;
  reliefStrength?: number;
  /** Semantic response preset; does not replace authored albedo or geometry. */
  profile?: ProceduralSurfaceProfile;
}

const fract = (v: number) => v - Math.floor(v);

function finiteOption(name: string, value: number | undefined, fallback: number): number {
  const resolved = value ?? fallback;
  if (!Number.isFinite(resolved)) throw new RangeError(`PROCEDURAL_SURFACE_${name.toUpperCase()}_MUST_BE_FINITE`);
  return resolved;
}

function hash2(x: number, y: number, seed: number): number {
  let h = (seed ^ Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x119de1f3)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

interface PeriodicOctaveTable {
  cells: number;
  x0: Uint16Array;
  x1: Uint16Array;
  sx: Float64Array;
  y0: Uint16Array;
  y1: Uint16Array;
  sy: Float64Array;
  grid: Float64Array | null;
}

function buildOctaveTable(size: number, cells: number, seed: number, pixelCount: number): PeriodicOctaveTable {
  const x0 = new Uint16Array(size);
  const x1 = new Uint16Array(size);
  const sx = new Float64Array(size);
  const y0 = new Uint16Array(size);
  const y1 = new Uint16Array(size);
  const sy = new Float64Array(size);

  for (let i = 0; i < size; i++) {
    const p = (i / size) * cells;
    const ip = Math.floor(p);
    const f = p - ip;
    const s = f * f * (3 - 2 * f);
    const c0 = ((ip % cells) + cells) % cells;
    const c1 = c0 + 1 === cells ? 0 : c0 + 1;
    x0[i] = c0;
    x1[i] = c1;
    sx[i] = s;
    y0[i] = c0;
    y1[i] = c1;
    sy[i] = s;
  }

  let grid: Float64Array | null = null;
  if (cells * cells <= pixelCount) {
    grid = new Float64Array(cells * cells);
    for (let gy = 0; gy < cells; gy++) {
      const row = gy * cells;
      for (let gx = 0; gx < cells; gx++) {
        grid[row + gx] = hash2(gx, gy, seed);
      }
    }
  }

  return { cells, x0, x1, sx, y0, y1, sy, grid };
}

function sampleOctaveAt(table: PeriodicOctaveTable, x: number, y: number, seed: number): number {
  const gx0 = table.x0[x]!;
  const gx1 = table.x1[x]!;
  const gy0 = table.y0[y]!;
  const gy1 = table.y1[y]!;
  const tsx = table.sx[x]!;
  const tsy = table.sy[y]!;
  const grid = table.grid;
  let a: number;
  let b: number;
  let c: number;
  let d: number;
  if (grid !== null) {
    const row0 = gy0 * table.cells;
    const row1 = gy1 * table.cells;
    a = grid[row0 + gx0]!;
    b = grid[row0 + gx1]!;
    c = grid[row1 + gx0]!;
    d = grid[row1 + gx1]!;
  } else {
    a = hash2(gx0, gy0, seed);
    b = hash2(gx1, gy0, seed);
    c = hash2(gx0, gy1, seed);
    d = hash2(gx1, gy1, seed);
  }
  const ab = a + (b - a) * tsx;
  const cd = c + (d - c) * tsx;
  return ab + (cd - ab) * tsy;
}

function createTexture(bytes: Uint8Array, size: number, colorSpace: THREE.ColorSpace): THREE.DataTexture {
  const texture = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  // A small anisotropic budget preserves continuous detail at oblique camera angles.
  texture.anisotropy = 4;
  texture.flipY = false;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** @internal Transactional resource factory used to guarantee cleanup after partial allocation. */
export function createProceduralTextureResources<T extends { dispose: () => void }>(
  factories: readonly (() => T)[]
): T[] {
  const resources: T[] = [];
  try {
    for (const factory of factories) resources.push(factory());
    return resources;
  } catch (error) {
    // Cleanup is best-effort: one broken disposer must not prevent later
    // resources from being released or mask the original allocation failure.
    for (const resource of resources) {
      try {
        resource.dispose();
      } catch {
        // Preserve the factory error as the primary failure.
      }
    }
    throw error;
  }
}

const PROFILES: Record<ProceduralSurfaceProfile, {
  relief: number;
  roughnessVariation: number;
  metalVariation: number;
  roughnessDefault: number;
  macro: number;
  meso: number;
  micro: number;
  grain: number;
  direction: number;
  /** Subtle channel bias; vertex colors still carry the authored material hue. */
  albedoTint: readonly [number, number, number];
  /** Bounded chromatic mottling, not a substitute for scanned/photo texture data. */
  chromaVariation: number;
}> = {
  neutral: { relief: 1, roughnessVariation: 1, metalVariation: 1, roughnessDefault: 0.68, macro: 0.48, meso: 0.29, micro: 0.16, grain: 0.07, direction: 0, albedoTint: [1, 1, 1], chromaVariation: 0.004 },
  skin: { relief: 0.34, roughnessVariation: 0.55, metalVariation: 0.15, roughnessDefault: 0.48, macro: 0.56, meso: 0.30, micro: 0.11, grain: 0.03, direction: 0, albedoTint: [1, 0.982, 0.952], chromaVariation: 0.014 },
  cloth: { relief: 0.82, roughnessVariation: 0.72, metalVariation: 0.1, roughnessDefault: 0.88, macro: 0.22, meso: 0.22, micro: 0.30, grain: 0.26, direction: 0.78, albedoTint: [0.99, 0.995, 1], chromaVariation: 0.008 },
  leather: { relief: 1.12, roughnessVariation: 0.85, metalVariation: 0.12, roughnessDefault: 0.72, macro: 0.46, meso: 0.32, micro: 0.16, grain: 0.06, direction: 0.18, albedoTint: [1, 0.976, 0.94], chromaVariation: 0.012 },
  metal: { relief: 0.24, roughnessVariation: 0.42, metalVariation: 0.08, roughnessDefault: 0.28, macro: 0.18, meso: 0.22, micro: 0.42, grain: 0.18, direction: 0.42, albedoTint: [0.995, 0.998, 1], chromaVariation: 0.006 },
  hair: { relief: 0.72, roughnessVariation: 0.62, metalVariation: 0.05, roughnessDefault: 0.58, macro: 0.16, meso: 0.24, micro: 0.26, grain: 0.34, direction: 0.92, albedoTint: [1, 0.976, 0.948], chromaVariation: 0.012 },
  stone: { relief: 1.3, roughnessVariation: 0.9, metalVariation: 0.05, roughnessDefault: 0.92, macro: 0.58, meso: 0.27, micro: 0.12, grain: 0.03, direction: 0.08, albedoTint: [0.995, 0.995, 0.99], chromaVariation: 0.01 },
};

/**
 * Builds five seamless, deterministic maps. The 32–256 texture-size ceiling
 * bounds peak typed-array working memory to approximately 1.5 MiB at 256×256: five RGBA Uint8Array maps (1.25 MiB) and one Float32Array height field (0.25 MiB).
 * Results are CPU-generated DataTextures; callers own and must dispose them.
 */
export function createProceduralPbrSurfaceMaps(options: ProceduralSurfaceMapOptions = {}): ProceduralSurfaceMapSet {
  if (options.seed !== undefined && !Number.isSafeInteger(options.seed)) {
    throw new RangeError('PROCEDURAL_SURFACE_SEED_MUST_BE_A_SAFE_INTEGER');
  }
  const profile = options.profile ?? 'neutral';
  if (!Object.prototype.hasOwnProperty.call(PROFILES, profile)) {
    throw new RangeError('PROCEDURAL_SURFACE_PROFILE_UNSUPPORTED');
  }
  const profileConfig = PROFILES[profile];
  const seed = (options.seed ?? 20261210) >>> 0;
  const size = Math.floor(clamp(finiteOption('size', options.size, 128), 32, 256));
  const roughnessBase = clamp(finiteOption('roughness', options.roughness, profileConfig.roughnessDefault), 0.08, 1);
  const metalnessBase = clamp(finiteOption('metalness', options.metalness, profile === 'metal' ? 0.82 : 0.08), 0, 1);
  const reliefStrength = clamp(finiteOption('reliefStrength', options.reliefStrength, 0.16), 0.01, 0.45) * profileConfig.relief;
  const pixelCount = size * size;
  const pixels = pixelCount * 4;
  const base = new Uint8Array(pixels);
  const normal = new Uint8Array(pixels);
  const roughness = new Uint8Array(pixels);
  const metalness = new Uint8Array(pixels);
  const ao = new Uint8Array(pixels);
  const height = new Float32Array(pixelCount);

  const seedMeso = seed ^ 0x51ed270b;
  const seedMicro = seed ^ 0x2c1b3c6d;
  const seedGrain = seed ^ 0x297a2d39;
  const seedBroad = seed ^ 0x1b873593;
  const seedFine = seed ^ 0x85ebca6b;
  const seedMetal = seed ^ 0x9e3779b9;
  const seedDirection = seed ^ 0x27d4eb2f;

  const tMacro = buildOctaveTable(size, 4, seed, pixelCount);
  const tMeso = buildOctaveTable(size, 12, seedMeso, pixelCount);
  const tMicro = buildOctaveTable(size, 32, seedMicro, pixelCount);
  const tGrain = buildOctaveTable(size, 64, seedGrain, pixelCount);

  const wMacro = profileConfig.macro;
  const wMeso = profileConfig.meso;
  const wMicro = profileConfig.micro;
  const wGrain = profileConfig.grain;

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const macro = sampleOctaveAt(tMacro, x, y, seed);
      const meso = sampleOctaveAt(tMeso, x, y, seedMeso);
      const micro = sampleOctaveAt(tMicro, x, y, seedMicro);
      const grain = sampleOctaveAt(tGrain, x, y, seedGrain);
      height[row + x] = macro * wMacro + meso * wMeso + micro * wMicro + grain * wGrain;
    }
  }

  const tBroad = buildOctaveTable(size, 5, seedBroad, pixelCount);
  const tFine = buildOctaveTable(size, 48, seedFine, pixelCount);
  const tMetal = buildOctaveTable(size, 7, seedMetal, pixelCount);
  const dirWeight = profileConfig.direction;
  const tDirection = dirWeight !== 0 ? buildOctaveTable(size, 40, seedDirection, pixelCount) : null;
  const roughVar = profileConfig.roughnessVariation;
  const metalVar = profileConfig.metalVariation;
  const sizeMinus1 = size - 1;

  for (let y = 0; y < size; y++) {
    const row = y * size;
    const rowYm = (y === 0 ? sizeMinus1 : y - 1) * size;
    const rowYp = (y === sizeMinus1 ? 0 : y + 1) * size;
    for (let x = 0; x < size; x++) {
      const i = row + x;
      const p = i * 4;
      const h = height[i]!;
      const broad = Math.fround(sampleOctaveAt(tBroad, x, y, seedBroad));
      const mesoColor = Math.fround(sampleOctaveAt(tMeso, x, y, seedMeso));
      const fine = Math.fround(sampleOctaveAt(tFine, x, y, seedFine));
      const dirVal = tDirection !== null ? Math.fround(sampleOctaveAt(tDirection, x, y, seedDirection)) : 0.5;
      const anisotropic = dirWeight * (dirVal - 0.5) * 0.035;
      const albedo = clamp(0.955 + (h - 0.5) * 0.075 + (fine - 0.5) * 0.018, 0.88, 1);

      const xm = x === 0 ? sizeMinus1 : x - 1;
      const xp = x === sizeMinus1 ? 0 : x + 1;
      const dx = (height[row + xp]! - height[row + xm]!) * reliefStrength;
      const dy = (height[rowYp + x]! - height[rowYm + x]!) * reliefStrength;
      const neighborMean =
        (height[row + xm]! +
          height[row + xp]! +
          height[rowYm + x]! +
          height[rowYp + x]! +
          height[rowYm + xm]! +
          height[rowYm + xp]! +
          height[rowYp + xm]! +
          height[rowYp + xp]!) *
        0.125;
      const cavity = Math.max(0, neighborMean - h);
      const aoVal = clamp(1 - cavity * (2.4 + reliefStrength * 4.5), 0.35, 1);
      let nx = -dx - anisotropic;
      let ny = -dy;
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const r = clamp(roughnessBase + (broad - 0.5) * 0.13 * roughVar +
        (fine - 0.5) * 0.07 * roughVar + Math.abs(anisotropic), 0.08, 1);
      const metalNoise = Math.fround(sampleOctaveAt(tMetal, x, y, seedMetal));
      const m = clamp(metalnessBase + (metalNoise - 0.5) * 0.025 * metalVar, 0, 1);
      // Keep this texture a gentle modulation over authored vertex swatches.
      // Organic profiles receive restrained channel variation; this is not a
      // pore/freckle model and does not replace scanned or authored albedo.
      const chroma = profileConfig.chromaVariation;
      const red = clamp(albedo * profileConfig.albedoTint[0] + (broad - 0.5) * chroma, 0, 1);
      const green = clamp(albedo * profileConfig.albedoTint[1] + (mesoColor - 0.5) * chroma, 0, 1);
      const blue = clamp(albedo * profileConfig.albedoTint[2] + (fine - 0.5) * chroma, 0, 1);
      base[p] = Math.round(red * 255);
      base[p + 1] = Math.round(green * 255);
      base[p + 2] = Math.round(blue * 255);
      base[p + 3] = 255;
      normal[p] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[p + 3] = 255;
      const rv = Math.round(r * 255);
      roughness[p] = rv; roughness[p + 1] = rv; roughness[p + 2] = rv; roughness[p + 3] = 255;
      const mv = Math.round(m * 255);
      metalness[p] = mv; metalness[p + 1] = mv; metalness[p + 2] = mv; metalness[p + 3] = 255;
      const av = Math.round(aoVal * 255);
      ao[p] = av; ao[p + 1] = av; ao[p + 2] = av; ao[p + 3] = 255;
    }
  }

  // Texture construction is transactional: if a later DataTexture allocation
  // throws (for example under memory pressure), release every earlier texture.
  const maps = createProceduralTextureResources<THREE.DataTexture>([
    () => createTexture(base, size, THREE.SRGBColorSpace),
    () => createTexture(normal, size, THREE.NoColorSpace),
    () => createTexture(roughness, size, THREE.NoColorSpace),
    () => createTexture(metalness, size, THREE.NoColorSpace),
    () => createTexture(ao, size, THREE.NoColorSpace),
  ]);
  let disposed = false;
  return {
    baseColorMap: maps[0]!,
    normalMap: maps[1]!,
    roughnessMap: maps[2]!,
    metalnessMap: maps[3]!,
    aoMap: maps[4]!,
    seed,
    size,
    profile,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      maps.forEach((map) => map.dispose());
    },
  };
}
