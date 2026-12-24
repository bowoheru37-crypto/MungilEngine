/**
 * Mungil Engine — Photorealistic Natural PBR Terrain, Water & Atmospheric Sky Shaders
 * Uses MeshStandardMaterial.onBeforeCompile to preserve directional shadows + RoomEnvironment IBL
 * while keeping draw calls & fragment texture fetches within Itel A70 mobile budgets.
 */

import * as THREE from 'three';
import { clamp } from './runtime/core.ts';

export interface TerrainShaderOptions {
  /** Ambient crevice/cavity occlusion strength [0..1] (default 0.28). */
  cavityStrength?: number;
  /** Grass moss blend weight [0..1] (default 0.46). */
  mossStrength?: number;
}

export interface FoliageWindOptions {
  /** Local Y below which vertices stay pinned to ground/trunk (default 0.25). */
  baseHeight?: number;
  /** Sway amplitude in world units (default 0.14). */
  amplitude?: number;
  /** Cache key suffix if sharing multiple wind profiles. */
  variant?: string;
}

export interface SkyDomeOptions {
  radius?: number;
  zenithColor?: string;
  midSkyColor?: string;
  horizonColor?: string;
}

export interface NatureShaderUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uIslandRadius: { value: number };
}

export function createNatureShaderUniforms(islandRadius = 46): NatureShaderUniforms {
  return {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
    uIslandRadius: { value: islandRadius },
  };
}

/**
 * Enhances a vertex-colored MeshStandardMaterial terrain with multi-biome slope stratification,
 * procedural micro-relief crevice AO, shoreline wet sand specular sheen, organic grass variegation,
 * and basalt highland cliff grain while keeping directional shadows + RoomEnvironment IBL active.
 */
export function applyPhotorealisticTerrainShader(
  material: THREE.MeshStandardMaterial,
  uniforms: NatureShaderUniforms,
  options: TerrainShaderOptions = {}
): void {
  const cavityStrength = clamp(options.cavityStrength ?? 0.28, 0, 0.65);
  const mossStrength = clamp(options.mossStrength ?? 0.46, 0, 0.85);
  const cacheKey = `mungil-nature-terrain-v2-${cavityStrength.toFixed(2)}-${mossStrength.toFixed(2)}`;
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uCavityStrength = { value: cavityStrength };
    shader.uniforms.uMossStrength = { value: mossStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vNatureWorldPos;
varying vec3 vNatureWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 natureWp = modelMatrix * vec4(transformed, 1.0);
vNatureWorldPos = natureWp.xyz;
vNatureWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform vec3 uSunDir;
uniform float uCavityStrength;
uniform float uMossStrength;
varying vec3 vNatureWorldPos;
varying vec3 vNatureWorldNormal;

float natureHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float natureNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = natureHash21(i);
  float b = natureHash21(i + vec2(1.0, 0.0));
  float c = natureHash21(i + vec2(0.0, 1.0));
  float d = natureHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float slopeUp = clamp(vNatureWorldNormal.y, 0.0, 1.0);
float macroPatch = natureNoise2(vNatureWorldPos.xz * 0.14);
float microGrain = natureNoise2(vNatureWorldPos.xz * 1.15);
float fineDetail = natureNoise2(vNatureWorldPos.xz * 3.4);
float strata = 0.5 + 0.5 * sin(vNatureWorldPos.y * 3.6 + macroPatch * 4.2);

// Rocky cliff blending on steep slopes (linear PBR albedo)
float cliffFactor = smoothstep(0.84, 0.56, slopeUp);
vec3 graniteCol = mix(vec3(0.065, 0.08, 0.105), vec3(0.20, 0.22, 0.255), strata * 0.65 + microGrain * 0.35);

// Rich sunlit foliage micro-variegation on meadow & moss (linear PBR albedo)
vec3 mossTint = mix(vec3(0.042, 0.195, 0.046), vec3(0.145, 0.345, 0.068), macroPatch * 0.65 + fineDetail * 0.35);
float grassWeight = smoothstep(0.45, 1.18, vNatureWorldPos.y) * (1.0 - cliffFactor);

// Wet coastal sand darkening near waterline
float wetSand = 1.0 - smoothstep(-0.25, 0.68, vNatureWorldPos.y);
diffuseColor.rgb = mix(diffuseColor.rgb, mossTint, grassWeight * max(0.56, uMossStrength));
diffuseColor.rgb = mix(diffuseColor.rgb, graniteCol, cliffFactor * 0.78);
diffuseColor.rgb *= mix(1.0, 0.74 + 0.14 * microGrain, wetSand);

// Crevice & strata contact ambient occlusion
float creviceMask = (1.0 - strata) * cliffFactor * 0.65 + (1.0 - microGrain) * 0.38;
diffuseColor.rgb *= (1.0 - clamp(creviceMask, 0.0, 1.0) * uCavityStrength);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
float shoreWetness = 1.0 - smoothstep(-0.2, 0.55, vNatureWorldPos.y);
roughnessFactor = mix(roughnessFactor, 0.20, shoreWetness * 0.85);`
      );
  };
}

/**
 * Enhances water MeshStandardMaterial with normal-aligned animated wave ripples (safe for both
 * mesh-level and geometry-level X rotations), wave-normal Fresnel sky reflection, sun glints,
 * and turquoise shallow-shoreline foam ring while retaining PBR lighting.
 */
export function applyAnimatedWaterShader(
  material: THREE.MeshStandardMaterial,
  uniforms: NatureShaderUniforms
): void {
  material.customProgramCacheKey = () => 'mungil-nature-water-v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uIslandRadius = uniforms.uIslandRadius;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
varying vec3 vWaterWorldPos;
varying vec3 vWaterWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec3 waterUpLocal = normalize(objectNormal);
vec3 wPrePos = (modelMatrix * vec4(transformed, 1.0)).xyz;
float w1 = sin(wPrePos.x * 0.28 + uTime * 1.45) * cos(wPrePos.z * 0.22 + uTime * 1.1);
float w2 = sin((wPrePos.x + wPrePos.z) * 0.42 - uTime * 1.9) * 0.45;
transformed += waterUpLocal * ((w1 + w2) * 0.08);
vec4 wPos = modelMatrix * vec4(transformed, 1.0);
vWaterWorldPos = wPos.xyz;
vWaterWorldNormal = normalize(mat3(modelMatrix) * waterUpLocal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform vec3 uSunDir;
uniform float uIslandRadius;
varying vec3 vWaterWorldPos;
varying vec3 vWaterWorldNormal;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float distCenter = length(vWaterWorldPos.xz);
float rippleA = sin(vWaterWorldPos.x * 1.7 + uTime * 2.1 + cos(vWaterWorldPos.z * 1.4));
float rippleB = cos(vWaterWorldPos.z * 2.1 - uTime * 1.7 + sin(vWaterWorldPos.x * 1.3));
float rippleMix = (rippleA + rippleB) * 0.5;

// Shallow shoreline turquoise + rhythmic surf foam ring
float shoreBand = 1.0 - smoothstep(uIslandRadius - 8.5, uIslandRadius + 7.5, distCenter);
float foamCrest = smoothstep(0.68, 0.92, sin(distCenter * 1.6 - uTime * 2.4) * 0.5 + 0.5) * shoreBand;

vec3 deepOcean = vec3(0.03, 0.24, 0.42);
vec3 shallowTurquoise = vec3(0.10, 0.62, 0.70);
vec3 crestFoam = vec3(0.86, 0.96, 1.0);

vec3 waterCol = mix(deepOcean, shallowTurquoise, clamp(shoreBand * 0.85 + rippleMix * 0.08, 0.0, 1.0));
waterCol = mix(waterCol, crestFoam, foamCrest * 0.52);
diffuseColor.rgb = waterCol;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
float gradX = cos(vWaterWorldPos.x * 1.65 + uTime * 2.0) * 0.45 + cos((vWaterWorldPos.x + vWaterWorldPos.z) * 0.9 - uTime * 1.7) * 0.35;
float gradZ = sin(vWaterWorldPos.z * 1.85 - uTime * 1.8) * 0.45 + cos((vWaterWorldPos.x - vWaterWorldPos.z) * 0.95 + uTime * 1.4) * 0.35;
vec3 perturbedWaterN = normalize(vWaterWorldNormal + vec3(-gradX, 0.0, -gradZ) * 0.24);
vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
float fresnel = pow(1.0 - max(dot(viewDirW, perturbedWaterN), 0.0), 3.0);
vec3 sunRefl = reflect(-normalize(uSunDir), perturbedWaterN);
float sunGlint = pow(max(dot(viewDirW, sunRefl), 0.0), 42.0);
float sparkle = pow(max(0.0, sin(vWaterWorldPos.x * 3.1 + uTime * 2.7) * cos(vWaterWorldPos.z * 2.9 - uTime * 2.2)), 6.0);
totalEmissiveRadiance += mix(vec3(0.02, 0.08, 0.14), vec3(0.36, 0.62, 0.82), fresnel * 0.46) + vec3(1.0, 0.93, 0.76) * (sparkle * 0.20 + sunGlint * 0.55);`
      );
  };
}

/**
 * Lightweight GPU vertex wind sway compatible with both single Meshes and InstancedMesh
 * foliage/grass tufts (uses instanceMatrix translation for per-tuft phase variation).
 */
export function applyFoliageWindShader(
  material: THREE.MeshStandardMaterial,
  uniforms: NatureShaderUniforms,
  options: FoliageWindOptions = {}
): void {
  const baseHeight = Math.max(0, options.baseHeight ?? 0.25);
  const amplitude = Math.max(0.01, Math.min(0.45, options.amplitude ?? 0.14));
  const variant = options.variant ?? 'default';
  const cacheKey = `mungil-foliage-wind-v1-${variant}-${baseHeight.toFixed(2)}-${amplitude.toFixed(2)}`;
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWindBaseY = { value: baseHeight };
    shader.uniforms.uWindAmp = { value: amplitude };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uWindBaseY;
uniform float uWindAmp;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float windFlex = clamp((position.y - uWindBaseY) * 0.35, 0.0, 1.6);
vec3 windOrigin = vec3(0.0);
#ifdef USE_INSTANCING
  windOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#endif
float gust = sin(uTime * 1.85 + windOrigin.x * 0.35 + windOrigin.z * 0.28 + position.x * 0.7);
float flutter = cos(uTime * 3.1 + windOrigin.z * 0.52 + position.z * 0.9) * 0.35;
transformed.x += (gust + flutter) * windFlex * uWindAmp;
transformed.z += (gust * 0.55 - flutter) * windFlex * uWindAmp * 0.65;`
      );
  };
}

/**
 * Creates a lightweight atmospheric BackSide sky dome (1 draw call) with Rayleigh sky gradient,
 * warm Mie horizon scatter, crisp sun disc, and high-altitude cirrus wisps driven by shared uSunDir.
 */
export function createAtmosphericSkyDome(
  uniforms: NatureShaderUniforms,
  options: number | SkyDomeOptions = 195
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial; geometry: THREE.BufferGeometry; dispose: () => void } {
  const opts: SkyDomeOptions = typeof options === 'number' ? { radius: options } : options;
  const radius = opts.radius ?? 195;
  const zenith = new THREE.Color(opts.zenithColor ?? '#1c5cb8');
  const midSky = new THREE.Color(opts.midSkyColor ?? '#66b0eb');
  const horizon = new THREE.Color(opts.horizonColor ?? '#c2e3f5');

  const geometry = new THREE.SphereGeometry(radius, 20, 12);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: uniforms.uSunDir,
      uTime: uniforms.uTime,
      uZenithColor: { value: zenith },
      uMidSkyColor: { value: midSky },
      uHorizonColor: { value: horizon },
    },
    vertexShader: `
varying vec3 vSkyDir;
void main() {
  vSkyDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform vec3 uSunDir;
uniform float uTime;
uniform vec3 uZenithColor;
uniform vec3 uMidSkyColor;
uniform vec3 uHorizonColor;
varying vec3 vSkyDir;

void main() {
  vec3 dir = normalize(vSkyDir);
  float h = clamp(dir.y, -0.2, 1.0);

  vec3 sky = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.32, h));
  sky = mix(sky, uZenithColor, smoothstep(0.28, 0.92, h));

  // Subtle high-altitude drifting sky wisps
  float cirrus = sin(dir.x * 7.5 + uTime * 0.04) * cos(dir.z * 6.0 - uTime * 0.03);
  float wispMask = smoothstep(0.18, 0.65, dir.y) * smoothstep(0.2, 0.9, cirrus);
  sky = mix(sky, mix(uHorizonColor, vec3(1.0), 0.55), wispMask * 0.14);

  float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
  float mieGlow = pow(sunCos, 10.0) * 0.36 + pow(sunCos, 96.0) * 0.85;
  float sunDisc = smoothstep(0.9965, 0.9992, sunCos);
  sky += vec3(1.0, 0.84, 0.56) * mieGlow + vec3(1.0, 0.97, 0.88) * sunDisc;

  gl_FragColor = vec4(sky, 1.0);
}`,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  const dispose = () => {
    geometry.dispose();
    material.dispose();
  };
  return { mesh, material, geometry, dispose };
}

export interface DriftingCloudDeck {
  instancedMesh: THREE.InstancedMesh;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  step: (dtSec: number) => void;
  dispose: () => void;
}

/**
 * Single-draw-call instanced soft volumetric-style cloud puffs drifting gently above the island.
 */
export function createDriftingCloudDeck(seed: number, count = 18): DriftingCloudDeck {
  const safeCount = Math.max(4, Math.min(28, Math.floor(count)));
  const geometry = new THREE.DodecahedronGeometry(1.0, 1);
  const material = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    emissive: '#e0f2fe',
    emissiveIntensity: 0.25,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.84,
  });

  const instancedMesh = new THREE.InstancedMesh(geometry, material, safeCount);
  instancedMesh.frustumCulled = false;
  instancedMesh.castShadow = false;
  instancedMesh.receiveShadow = false;

  const basePositions = new Float32Array(safeCount * 3);
  const scales = new Float32Array(safeCount * 3);
  const speeds = new Float32Array(safeCount);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < safeCount; i++) {
    const h = (((seed + i * 97) * 2654435761) >>> 0) / 0xffffffff;
    const h2 = (((seed + i * 193) * 2246822519) >>> 0) / 0xffffffff;
    basePositions[i * 3] = (h - 0.5) * 180;
    basePositions[i * 3 + 1] = 28 + h2 * 14;
    basePositions[i * 3 + 2] = (h2 - 0.5) * 165;
    scales[i * 3] = 4.6 + h * 5.2;
    scales[i * 3 + 1] = 1.6 + h2 * 1.4;
    scales[i * 3 + 2] = 3.2 + h * 3.8;
    speeds[i] = 0.8 + (i % 5) * 0.25;

    dummy.position.set(basePositions[i * 3]!, basePositions[i * 3 + 1]!, basePositions[i * 3 + 2]!);
    dummy.scale.set(scales[i * 3]!, scales[i * 3 + 1]!, scales[i * 3 + 2]!);
    dummy.updateMatrix();
    instancedMesh.setMatrixAt(i, dummy.matrix);
  }
  instancedMesh.instanceMatrix.needsUpdate = true;

  const step = (dtSec: number) => {
    const dt = Math.min(0.1, Math.max(0, dtSec));
    for (let i = 0; i < safeCount; i++) {
      let x = basePositions[i * 3]! + speeds[i]! * dt;
      if (x > 95) x = -95;
      basePositions[i * 3] = x;
      dummy.position.set(x, basePositions[i * 3 + 1]!, basePositions[i * 3 + 2]!);
      dummy.scale.set(scales[i * 3]!, scales[i * 3 + 1]!, scales[i * 3 + 2]!);
      dummy.updateMatrix();
      instancedMesh.setMatrixAt(i, dummy.matrix);
    }
    instancedMesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = () => {
    geometry.dispose();
    material.dispose();
  };

  return { instancedMesh, geometry, material, step, dispose };
}
