/**
 * MungilEngine — deterministic, bounded procedural PBR surface maps.
 *
 * CPU-only generation; no network, canvas, ambient randomness or browser APIs.
 * Base color is sRGB. Normal, roughness and metalness are linear data textures.
 */
import * as THREE from 'three';

export type ProceduralSurfaceProfile = 'neutral' | 'skin' | 'cloth' | 'leather' | 'metal' | 'hair' | 'stone';

export interface ProceduralSurfaceMapSet {
  baseColorMap: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  metalnessMap: THREE.DataTexture;
  seed: number;
  size: number;
  profile: ProceduralSurfaceProfile;
  /** Idempotently releases all four GPU-uploadable texture resources. */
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

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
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

function periodicNoise(x: number, y: number, cells: number, seed: number): number {
  const px = x * cells;
  const py = y * cells;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = fract(px);
  const fy = fract(py);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % cells) + cells) % cells;
  const y0 = ((iy % cells) + cells) % cells;
  const x1 = x0 + 1 === cells ? 0 : x0 + 1;
  const y1 = y0 + 1 === cells ? 0 : y0 + 1;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  const ab = a + (b - a) * sx;
  const cd = c + (d - c) * sx;
  return ab + (cd - ab) * sy;
}

function createTexture(bytes: Uint8Array, size: number, colorSpace: THREE.ColorSpace): THREE.DataTexture {
  const texture = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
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
}> = {
  neutral: { relief: 1, roughnessVariation: 1, metalVariation: 1, roughnessDefault: 0.68, macro: 0.48, meso: 0.29, micro: 0.16, grain: 0.07, direction: 0 },
  skin: { relief: 0.34, roughnessVariation: 0.55, metalVariation: 0.15, roughnessDefault: 0.48, macro: 0.56, meso: 0.30, micro: 0.11, grain: 0.03, direction: 0 },
  cloth: { relief: 0.82, roughnessVariation: 0.72, metalVariation: 0.1, roughnessDefault: 0.88, macro: 0.22, meso: 0.22, micro: 0.30, grain: 0.26, direction: 0.78 },
  leather: { relief: 1.12, roughnessVariation: 0.85, metalVariation: 0.12, roughnessDefault: 0.72, macro: 0.46, meso: 0.32, micro: 0.16, grain: 0.06, direction: 0.18 },
  metal: { relief: 0.24, roughnessVariation: 0.42, metalVariation: 0.08, roughnessDefault: 0.28, macro: 0.18, meso: 0.22, micro: 0.42, grain: 0.18, direction: 0.42 },
  hair: { relief: 0.72, roughnessVariation: 0.62, metalVariation: 0.05, roughnessDefault: 0.58, macro: 0.16, meso: 0.24, micro: 0.26, grain: 0.34, direction: 0.92 },
  stone: { relief: 1.3, roughnessVariation: 0.9, metalVariation: 0.05, roughnessDefault: 0.92, macro: 0.58, meso: 0.27, micro: 0.12, grain: 0.03, direction: 0.08 },
};

/**
 * Builds four seamless, deterministic maps. The 32–256 texture-size ceiling
 * bounds peak typed-array working memory to approximately 2.25 MiB at 256×256: four RGBA Uint8Array maps (1 MiB) and five Float32Array fields (1.25 MiB).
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
  const height = new Float32Array(pixelCount);
  const broadField = new Float32Array(pixelCount);
  const fineField = new Float32Array(pixelCount);
  const metalField = new Float32Array(pixelCount);
  const directionField = new Float32Array(pixelCount);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const u = x / size;
      const macro = periodicNoise(u, v, 4, seed);
      const meso = periodicNoise(u, v, 12, seed ^ 0x51ed270b);
      const micro = periodicNoise(u, v, 32, seed ^ 0x2c1b3c6d);
      const grain = periodicNoise(u, v, 64, seed ^ 0x297a2d39);
      height[i] = macro * profileConfig.macro + meso * profileConfig.meso +
        micro * profileConfig.micro + grain * profileConfig.grain;
      broadField[i] = periodicNoise(u, v, 5, seed ^ 0x1b873593);
      fineField[i] = periodicNoise(u, v, 48, seed ^ 0x85ebca6b);
      metalField[i] = periodicNoise(u, v, 7, seed ^ 0x9e3779b9);
      directionField[i] = periodicNoise(u, v, 40, seed ^ 0x27d4eb2f);
    }
  }

  const sample = (x: number, y: number) => {
    const sx = (x + size) % size;
    const sy = (y + size) % size;
    return height[sy * size + sx]!;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const p = i * 4;
      const h = height[i]!;
      const broad = broadField[i]!;
      const fine = fineField[i]!;
      const anisotropic = profileConfig.direction * (directionField[i]! - 0.5) * 0.035;
      const albedo = clamp(0.955 + (h - 0.5) * 0.075 + (fine - 0.5) * 0.018, 0.88, 1);
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * reliefStrength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * reliefStrength;
      let nx = -dx - anisotropic;
      let ny = -dy;
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const r = clamp(roughnessBase + (broad - 0.5) * 0.13 * profileConfig.roughnessVariation +
        (fine - 0.5) * 0.07 * profileConfig.roughnessVariation + Math.abs(anisotropic), 0.08, 1);
      const m = clamp(metalnessBase + (metalField[i]! - 0.5) * 0.025 * profileConfig.metalVariation, 0, 1);
      const srgb = Math.round(albedo * 255);
      base[p] = srgb; base[p + 1] = srgb; base[p + 2] = srgb; base[p + 3] = 255;
      normal[p] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[p + 3] = 255;
      const rv = Math.round(r * 255);
      roughness[p] = rv; roughness[p + 1] = rv; roughness[p + 2] = rv; roughness[p + 3] = 255;
      const mv = Math.round(m * 255);
      metalness[p] = mv; metalness[p + 1] = mv; metalness[p + 2] = mv; metalness[p + 3] = 255;
    }
  }

  // Texture construction is transactional: if a later DataTexture allocation
  // throws (for example under memory pressure), release every earlier texture.
  const maps = createProceduralTextureResources<THREE.DataTexture>([
    () => createTexture(base, size, THREE.SRGBColorSpace),
    () => createTexture(normal, size, THREE.NoColorSpace),
    () => createTexture(roughness, size, THREE.NoColorSpace),
    () => createTexture(metalness, size, THREE.NoColorSpace),
  ]);
  let disposed = false;
  return {
    baseColorMap: maps[0]!,
    normalMap: maps[1]!,
    roughnessMap: maps[2]!,
    metalnessMap: maps[3]!,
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
