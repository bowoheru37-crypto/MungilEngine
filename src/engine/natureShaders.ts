/**
 * Mungil Engine — Photorealistic Natural PBR Terrain, Water & Atmospheric Sky Shaders
 * Uses MeshStandardMaterial.onBeforeCompile to preserve directional shadows + RoomEnvironment IBL
 * while keeping draw calls & fragment texture fetches within Itel A70 mobile budgets.
 */

import * as THREE from 'three';

export interface NatureShaderUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uIslandRadius: { value: number };
  uWaterRadius: { value: number };
}

export function createNatureShaderUniforms(islandRadius = 46): NatureShaderUniforms {
  return {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
    uIslandRadius: { value: islandRadius },
    uWaterRadius: { value: islandRadius },
  };
}

/**
 * Enhances a vertex-colored MeshStandardMaterial terrain with multi-biome slope stratification,
 * shoreline wet sand specular sheen, organic grass variegation, and basalt highland cliff grain.
 */
export function applyPhotorealisticTerrainShader(
  material: THREE.MeshStandardMaterial,
  uniforms: NatureShaderUniforms
): void {
  material.customProgramCacheKey = () => 'mungil-nature-terrain-v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uIslandRadius = uniforms.uIslandRadius;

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
uniform float uIslandRadius;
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
float strata = 0.5 + 0.5 * sin(vNatureWorldPos.y * 3.6 + macroPatch * 4.2);

// Rocky cliff blending on steep slopes
float cliffFactor = 1.0 - smoothstep(0.58, 0.82, slopeUp);
vec3 graniteCol = mix(vec3(0.28, 0.31, 0.36), vec3(0.49, 0.52, 0.57), strata * 0.65 + microGrain * 0.35);

// Rich sunlit foliage micro-variegation on meadow & moss
vec3 mossTint = mix(vec3(0.18, 0.44, 0.22), vec3(0.42, 0.66, 0.29), macroPatch * 0.7 + microGrain * 0.3);
float grassWeight = (0.22 + 0.28 * macroPatch) * (1.0 - cliffFactor);

// Wet coastal sand darkening near waterline
float terrainRadius = length(vNatureWorldPos.xz);
float wetSand = 1.0 - smoothstep(uIslandRadius - 1.5, uIslandRadius + 1.5, terrainRadius);
diffuseColor.rgb = mix(diffuseColor.rgb, mossTint, grassWeight * 0.42);
diffuseColor.rgb = mix(diffuseColor.rgb, graniteCol, cliffFactor * 0.78);
diffuseColor.rgb *= mix(1.0, 0.78 + 0.12 * microGrain, wetSand);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
float shoreWetness = 1.0 - smoothstep(uIslandRadius - 1.5, uIslandRadius + 1.5, length(vNatureWorldPos.xz));
roughnessFactor = mix(roughnessFactor, 0.22, shoreWetness * 0.85);`
      );
  };
}

/**
 * Enhances water MeshStandardMaterial with animated wave ripples, Fresnel sky reflection tint,
 * sun glints, and turquoise shallow-shoreline foam ring while retaining PBR lighting.
 */
export function applyAnimatedWaterShader(
  material: THREE.MeshStandardMaterial,
  uniforms: NatureShaderUniforms
): void {
  material.customProgramCacheKey = () => 'mungil-nature-water-v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uWaterRadius = uniforms.uWaterRadius;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
// RingGeometry is authored in local XY and rotated onto the XZ world plane.
float w1 = sin(position.x * 0.28 + uTime * 1.45) * cos(position.y * 0.22 + uTime * 1.1);
float w2 = sin((position.x + position.y) * 0.42 - uTime * 1.9) * 0.45;
transformed.z += (w1 + w2) * 0.08;
vec4 wPos = modelMatrix * vec4(transformed, 1.0);
vWaterWorldPos = wPos.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform vec3 uSunDir;
uniform float uWaterRadius;
varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float distCenter = length(vWaterWorldPos.xz);
float rippleA = sin(vWaterWorldPos.x * 1.7 + uTime * 2.1 + cos(vWaterWorldPos.z * 1.4));
float rippleB = cos(vWaterWorldPos.z * 2.1 - uTime * 1.7 + sin(vWaterWorldPos.x * 1.3));
float rippleMix = (rippleA + rippleB) * 0.5;

// Shallow shoreline turquoise + rhythmic surf foam ring
float shoreBand = 1.0 - smoothstep(uWaterRadius - 8.5, uWaterRadius + 7.5, distCenter);
float foamCrest = smoothstep(0.68, 0.92, sin(distCenter * 1.6 - uTime * 2.4) * 0.5 + 0.5) * shoreBand;

vec3 deepOcean = vec3(0.03, 0.24, 0.42);
vec3 shallowTurquoise = vec3(0.10, 0.62, 0.70);
vec3 crestFoam = vec3(0.86, 0.96, 1.0);

vec3 waterCol = mix(deepOcean, shallowTurquoise, clamp(shoreBand * 0.85 + rippleMix * 0.08, 0.0, 1.0));
waterCol = mix(waterCol, crestFoam, foamCrest * 0.48);
diffuseColor.rgb = waterCol;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
float fresnel = pow(1.0 - max(dot(viewDirW, vec3(0.0, 1.0, 0.0)), 0.0), 3.0);
float sparkle = pow(max(0.0, sin(vWaterWorldPos.x * 3.1 + uTime * 2.7) * cos(vWaterWorldPos.z * 2.9 - uTime * 2.2)), 6.0);
totalEmissiveRadiance += mix(vec3(0.02, 0.08, 0.14), vec3(0.32, 0.55, 0.72), fresnel * 0.42) + vec3(1.0, 0.92, 0.72) * sparkle * 0.22;`
      );
  };
}

/**
 * Creates a lightweight atmospheric BackSide sky dome (1 draw call) with Rayleigh sky gradient,
 * warm Mie horizon scatter, and crisp sun disc driven by shared uSunDir.
 */
export function createAtmosphericSkyDome(
  uniforms: NatureShaderUniforms,
  radius = 195
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial; geometry: THREE.BufferGeometry } {
  const geometry = new THREE.SphereGeometry(radius, 20, 12);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: uniforms.uSunDir,
      uTime: uniforms.uTime,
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
varying vec3 vSkyDir;

void main() {
  vec3 dir = normalize(vSkyDir);
  float h = clamp(dir.y, -0.2, 1.0);
  vec3 zenithCol = vec3(0.11, 0.36, 0.72);
  vec3 midSkyCol = vec3(0.40, 0.69, 0.92);
  vec3 horizonCol = vec3(0.76, 0.89, 0.96);

  vec3 sky = mix(horizonCol, midSkyCol, smoothstep(0.0, 0.32, h));
  sky = mix(sky, zenithCol, smoothstep(0.28, 0.92, h));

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
  return { mesh, material, geometry };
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
