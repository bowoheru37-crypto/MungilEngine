import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  applyAnimatedWaterShader,
  applyFoliageWindShader,
  applyPhotorealisticTerrainShader,
  createAtmosphericSkyDome,
  createDriftingCloudDeck,
  createNatureShaderUniforms,
} from '../engine/natureShaders';
import {
  buildInstancedMeadowTuftsSpec,
  buildProceduralNatureAlbedoBytes,
  buildProceduralRoughnessBytes,
  buildProceduralTangentNormalBytes,
  computeGroundAwareCameraPosition,
  createGroundNaturePbrTextureSet,
  sampleTileableReliefField,
} from '../engine/proceduralPbrTextures';
import {
  computeDeviceResolutionBudget,
  detectLowEndHardwareHeuristic,
} from '../engine/powerScaler';
import { generateHumanoidAsset } from '../engine/humanoidGenerator';
import { QUALITY_PRESETS } from '../sandbox/worldGen';

function createShaderStub() {
  return {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader:
      '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>',
  };
}

test('natureShaders injects rotated-safe water normals, PBR terrain strata, and instanced foliage wind', () => {
  const uniforms = createNatureShaderUniforms(48);

  const terrainMatA = new THREE.MeshStandardMaterial({ vertexColors: true });
  const terrainMatB = new THREE.MeshStandardMaterial({ vertexColors: true });
  applyPhotorealisticTerrainShader(terrainMatA, uniforms, { cavityStrength: 0.34, mossStrength: 0.52 });
  applyPhotorealisticTerrainShader(terrainMatB, uniforms, { cavityStrength: 0.18, mossStrength: 0.3 });
  assert.notEqual(terrainMatA.customProgramCacheKey(), terrainMatB.customProgramCacheKey());

  const terrainShader = createShaderStub();
  terrainMatA.onBeforeCompile(terrainShader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  assert.match(terrainShader.vertexShader, /vNatureWorldPos/);
  assert.match(terrainShader.vertexShader, /vNatureWorldNormal/);
  assert.match(terrainShader.fragmentShader, /uCavityStrength/);
  assert.match(terrainShader.fragmentShader, /uMossStrength/);
  assert.match(terrainShader.fragmentShader, /cliffFactor/);
  assert.match(terrainShader.fragmentShader, /shoreWetness/);
  assert.match(terrainShader.fragmentShader, /graniteCol/);
  terrainMatA.dispose();
  terrainMatB.dispose();

  const waterMat = new THREE.MeshStandardMaterial();
  applyAnimatedWaterShader(waterMat, uniforms);
  assert.equal(waterMat.customProgramCacheKey(), 'mungil-nature-water-v2');
  const waterShader = createShaderStub();
  waterMat.onBeforeCompile(waterShader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  assert.match(waterShader.vertexShader, /normalize\(objectNormal\)/);
  assert.match(waterShader.vertexShader, /wPrePos/);
  assert.match(waterShader.vertexShader, /vWaterWorldNormal/);
  assert.match(waterShader.vertexShader, /transformed \+= waterUpLocal/);
  assert.doesNotMatch(waterShader.vertexShader, /transformed\.y \+=/);
  assert.match(waterShader.fragmentShader, /perturbedWaterN/);
  assert.match(waterShader.fragmentShader, /fresnel/);
  assert.match(waterShader.fragmentShader, /sunGlint/);
  assert.match(waterShader.fragmentShader, /foamCrest/);
  waterMat.dispose();

  const foliageMat = new THREE.MeshStandardMaterial();
  applyFoliageWindShader(foliageMat, uniforms, { baseHeight: 0.12, amplitude: 0.11, variant: 'meadow' });
  assert.match(foliageMat.customProgramCacheKey(), /mungil-foliage-wind-v1-meadow/);
  const foliageShader = createShaderStub();
  foliageMat.onBeforeCompile(foliageShader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  assert.match(foliageShader.vertexShader, /#ifdef USE_INSTANCING/);
  assert.match(foliageShader.vertexShader, /instanceMatrix\[3\]/);
  assert.match(foliageShader.vertexShader, /uWindAmp/);
  foliageMat.dispose();
});

test('atmospheric sky dome & drifting cloud deck allocate deterministically and dispose cleanly', () => {
  const uniforms = createNatureShaderUniforms(50);
  const sky = createAtmosphericSkyDome(uniforms, {
    radius: 160,
    zenithColor: '#123456',
    midSkyColor: '#4488cc',
    horizonColor: '#d0e8ff',
  });
  assert.equal(sky.mesh.frustumCulled, false);
  assert.equal(sky.material.side, THREE.BackSide);
  assert.equal((sky.material.uniforms.uZenithColor.value as THREE.Color).getHexString(), '123456');
  sky.dispose();

  const clouds = createDriftingCloudDeck(99, 64);
  assert.equal(clouds.instancedMesh.count, 28, 'cloud instances must clamp to <= 28 for mobile draw budgets');
  const beforeMat = new THREE.Matrix4();
  const afterMat = new THREE.Matrix4();
  clouds.instancedMesh.getMatrixAt(0, beforeMat);
  clouds.step(0.05);
  clouds.instancedMesh.getMatrixAt(0, afterMat);
  assert.ok(afterMat.elements[12]! > beforeMat.elements[12]!, 'clouds should drift along +X on step');
  clouds.dispose();
});

test('procedural PBR textures generate valid linear normals, clamped anisotropy, and SRGB albedo', () => {
  const reliefA = sampleTileableReliefField(32, 777);
  const reliefB = sampleTileableReliefField(32, 777);
  assert.equal(reliefA.length, 32 * 32);
  assert.deepEqual(reliefA, reliefB);
  for (const v of reliefA) {
    assert.ok(Number.isFinite(v) && v >= 0 && v <= 1);
  }

  const albedoBytes = buildProceduralNatureAlbedoBytes(32, 777);
  const normalBytes = buildProceduralTangentNormalBytes(32, 2.0, 777);
  const roughnessBytes = buildProceduralRoughnessBytes(32, 777);
  assert.equal(albedoBytes.length, 32 * 32 * 4);
  assert.equal(normalBytes.length, 32 * 32 * 4);
  assert.equal(roughnessBytes.length, 32 * 32 * 4);

  for (let i = 0; i < normalBytes.length; i += 4) {
    assert.ok(normalBytes[i + 2]! >= 128, 'tangent normal +Z channel must stay in upper hemisphere');
    assert.equal(normalBytes[i + 3], 255);
  }

  const mockRenderer = {
    capabilities: {
      getMaxAnisotropy: () => 2,
    },
  } as unknown as THREE.WebGLRenderer;

  const bundle = createGroundNaturePbrTextureSet(mockRenderer, { size: 32, anisotropy: 16, repeat: 8 });
  assert.equal(bundle.albedoMap.colorSpace, THREE.SRGBColorSpace);
  assert.equal(bundle.normalMap.colorSpace, THREE.NoColorSpace);
  assert.equal(bundle.roughnessMap.colorSpace, THREE.NoColorSpace);
  assert.equal(bundle.albedoMap.anisotropy, 2, 'anisotropy must clamp to GPU capability');
  bundle.dispose();
});

test('ground-aware camera anti-clipping lifts above hills and pulls inward past ridges', () => {
  const ridgeHeight = (x: number, _z: number) => (Math.abs(x - 4) < 2.2 ? 6.0 : 1.0);
  const out = { x: 0, y: 0, z: 0, pulledIn: false };

  // Target at (0, 2, 0), desired at (8, 2.2, 0) crosses ridge of height 6.0 near x=4 -> must pull inward
  computeGroundAwareCameraPosition(
    {
      targetX: 0,
      targetY: 2.0,
      targetZ: 0,
      desiredX: 8.0,
      desiredY: 2.2,
      desiredZ: 0,
      sampleHeight: ridgeHeight,
      minGroundClearance: 1.0,
      probeSteps: 6,
    },
    out
  );
  assert.equal(out.pulledIn, true);
  assert.ok(out.x < 8.0, 'camera should pull inward toward player target when ridge intersects line of sight');
  assert.ok(out.y >= ridgeHeight(out.x, out.z) + 1.0 - 1e-5, 'camera height must respect ground clearance');

  // Clear sightline over flat terrain -> keeps desired position
  const flatOut = computeGroundAwareCameraPosition({
    targetX: 0,
    targetY: 3.0,
    targetZ: 0,
    desiredX: 0,
    desiredY: 6.0,
    desiredZ: 8.0,
    sampleHeight: () => 0.5,
  });
  assert.equal(flatOut.pulledIn, false);
  assert.equal(flatOut.x, 0);
  assert.equal(flatOut.y, 6.0);
  assert.equal(flatOut.z, 8.0);
});

test('instanced meadow grass, mobile quality presets, Itel A70 scaler caps, and humanoid skinning stay bounded', () => {
  const sampleIsland = (x: number, z: number) => {
    const d = Math.hypot(x, z);
    return Math.max(-0.5, 3.2 - d * 0.055);
  };
  const tuftsLow = buildInstancedMeadowTuftsSpec(4207, QUALITY_PRESETS.low.foliageDensity, sampleIsland, 55);
  const tuftsHigh = buildInstancedMeadowTuftsSpec(4207, QUALITY_PRESETS.high.foliageDensity, sampleIsland, 55);
  assert.ok(tuftsLow.count > 0 && tuftsLow.count <= 96);
  assert.ok(tuftsHigh.count >= tuftsLow.count && tuftsHigh.count <= 96);
  for (let i = 0; i < tuftsHigh.count; i++) {
    assert.ok(tuftsHigh.positionsY[i]! >= 0.72 && tuftsHigh.positionsY[i]! <= 4.6);
  }

  assert.equal(detectLowEndHardwareHeuristic({ deviceMemory: 3, hardwareConcurrency: 8 }), true);
  assert.equal(detectLowEndHardwareHeuristic({ userAgent: 'Mozilla/5.0 (Linux; Android 13; itel A70)' }), true);
  assert.equal(detectLowEndHardwareHeuristic({ deviceMemory: 8, hardwareConcurrency: 8 }), false);

  const itelBudget = computeDeviceResolutionBudget({
    logicalWidth: 1600,
    logicalHeight: 900,
    devicePixelRatio: 3,
    renderScale: 0.75,
    lowEndHardware: true,
    isSoftwareGl: false,
  });
  assert.ok(itelBudget.clampedDpr <= 1.25);

  const softGlBudget = computeDeviceResolutionBudget({
    logicalWidth: 1280,
    logicalHeight: 720,
    devicePixelRatio: 2.5,
    renderScale: 0.9,
    isSoftwareGl: true,
  });
  assert.equal(softGlBudget.clampedDpr, 1.0);

  const mobileHero = generateHumanoidAsset({ prompt: 'Woodland explorer', seed: 707, qualityTier: 'mobile' });
  assert.equal(mobileHero.report.valid, true);
  assert.ok(mobileHero.skeleton.bones.length <= 42, 'must stay within BoundedSkinning.MAX_BONES (42)');
  assert.equal(mobileHero.report.maxInfluencesPerVertex, 4);
  mobileHero.dispose();

  const nanTufts = buildInstancedMeadowTuftsSpec(Number.NaN, Number.NaN, sampleIsland, Number.POSITIVE_INFINITY);
  assert.ok(nanTufts.maxCount >= 16 && nanTufts.maxCount <= 96);
  for (let i = 0; i < nanTufts.count; i++) {
    assert.ok(Number.isFinite(nanTufts.positionsX[i]!));
    assert.ok(Number.isFinite(nanTufts.positionsY[i]!));
    assert.ok(Number.isFinite(nanTufts.positionsZ[i]!));
  }
});
