/**
 * MungilEngine — deterministic procedural micro-surface maps for physically based assets.
 *
 * Maps are generated locally from a seed: no network, external assets, or ambient randomness.
 * Base color is sRGB; normal, roughness and metalness are linear data textures.
 */
import * as THREE from 'three';

export interface ProceduralSurfaceMapSet {
  baseColorMap: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  metalnessMap: THREE.DataTexture;
  seed: number;
  size: number;
  dispose: () => void;
}

export interface ProceduralSurfaceMapOptions {
  seed?: number;
  size?: number;
  roughness?: number;
  metalness?: number;
  reliefStrength?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function finiteOption(name: string, value: number | undefined, fallback: number): number {
  const resolved = value ?? fallback;
  if (!Number.isFinite(resolved)) throw new RangeError(`PROCEDURAL_SURFACE_${name.toUpperCase()}_MUST_BE_FINITE`);
  return resolved;
}
const fract = (v: number) => v - Math.floor(v);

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
  const wrap = (n: number) => ((n % cells) + cells) % cells;
  const a = hash2(wrap(ix), wrap(iy), seed);
  const b = hash2(wrap(ix + 1), wrap(iy), seed);
  const c = hash2(wrap(ix), wrap(iy + 1), seed);
  const d = hash2(wrap(ix + 1), wrap(iy + 1), seed);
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

/**
 * Creates a seamless multi-frequency micro-relief material set.
 * Detail is deliberately low amplitude: it enriches highlights without replacing macro geometry.
 */
export function createProceduralPbrSurfaceMaps(options: ProceduralSurfaceMapOptions = {}): ProceduralSurfaceMapSet {
  if (options.seed !== undefined && !Number.isSafeInteger(options.seed)) {
    throw new RangeError('PROCEDURAL_SURFACE_SEED_MUST_BE_A_SAFE_INTEGER');
  }
  const seed = (options.seed ?? 20261210) >>> 0;
  const size = Math.floor(clamp(finiteOption('size', options.size, 128), 32, 256));
  const roughnessBase = clamp(finiteOption('roughness', options.roughness, 0.68), 0.08, 1);
  const metalnessBase = clamp(finiteOption('metalness', options.metalness, 0.08), 0, 1);
  const reliefStrength = clamp(finiteOption('reliefStrength', options.reliefStrength, 0.16), 0.01, 0.45);
  const pixels = size * size * 4;
  const base = new Uint8Array(pixels);
  const normal = new Uint8Array(pixels);
  const roughness = new Uint8Array(pixels);
  const metalness = new Uint8Array(pixels);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const macro = periodicNoise(u, v, 4, seed);
      const meso = periodicNoise(u, v, 12, seed ^ 0x51ed270b);
      const micro = periodicNoise(u, v, 32, seed ^ 0x2c1b3c6d);
      const grain = periodicNoise(u, v, 64, seed ^ 0x297a2d39);
      height[y * size + x] = macro * 0.48 + meso * 0.29 + micro * 0.16 + grain * 0.07;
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
      const broad = periodicNoise(x / size, y / size, 5, seed ^ 0x1b873593);
      const fine = periodicNoise(x / size, y / size, 48, seed ^ 0x85ebca6b);
      const albedo = clamp(0.955 + (h - 0.5) * 0.075 + (fine - 0.5) * 0.018, 0.88, 1);
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * reliefStrength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * reliefStrength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;

      const r = clamp(roughnessBase + (broad - 0.5) * 0.13 + (fine - 0.5) * 0.07, 0.08, 1);
      const m = clamp(metalnessBase + (periodicNoise(x / size, y / size, 7, seed ^ 0x9e3779b9) - 0.5) * 0.025, 0, 1);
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

  const maps = [
    createTexture(base, size, THREE.SRGBColorSpace),
    createTexture(normal, size, THREE.NoColorSpace),
    createTexture(roughness, size, THREE.NoColorSpace),
    createTexture(metalness, size, THREE.NoColorSpace),
  ];
  return {
    baseColorMap: maps[0]!,
    normalMap: maps[1]!,
    roughnessMap: maps[2]!,
    metalnessMap: maps[3]!,
    seed,
    size,
    dispose: () => maps.forEach((map) => map.dispose()),
  };
}
