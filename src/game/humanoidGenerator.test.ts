import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exportHumanoidGlb,
  autoRigHumanoidMesh,
  generateHumanoidAsset,
  generateHumanoidLodSet,
  inferHumanoidBoneNameMap,
  retargetHumanoidClip,
  validateHumanoidAsset,
} from '../engine/humanoidGenerator';
import { preflightGltf } from '../engine/gltfPreflight';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { validateBytes } from 'gltf-validator';
import { UNIVERSAL_ANIMATION_PROFILES } from '../engine/proceduralAnimationLibrary';
import { createProceduralPbrSurfaceMaps } from '../engine/proceduralSurfaceMaterials';

import { Buffer } from 'node:buffer';

class NodeFileReaderPolyfill {
  result: string | ArrayBuffer | null = null;
  error: DOMException | null = null;
  readyState = 0;
  onload: ((event: ProgressEvent<FileReader>) => void) | null = null;
  onloadend: ((event: ProgressEvent<FileReader>) => void) | null = null;
  onerror: ((event: ProgressEvent<FileReader>) => void) | null = null;

  readAsArrayBuffer(blob: Blob): void {
    this.readyState = 1;
    blob.arrayBuffer().then((value) => {
      this.result = value;
      this.readyState = 2;
      const event = {} as ProgressEvent<FileReader>;
      this.onload?.(event);
      this.onloadend?.(event);
    }).catch((error: unknown) => {
      this.error = error instanceof DOMException ? error : new DOMException(String(error));
      this.readyState = 2;
      this.onerror?.({} as ProgressEvent<FileReader>);
      this.onloadend?.({} as ProgressEvent<FileReader>);
    });
  }

  readAsDataURL(blob: Blob): void {
    this.readyState = 1;
    blob.arrayBuffer().then((value) => {
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(value).toString('base64')}`;
      this.readyState = 2;
      const event = {} as ProgressEvent<FileReader>;
      this.onload?.(event);
      this.onloadend?.(event);
    }).catch((error: unknown) => {
      this.error = error instanceof DOMException ? error : new DOMException(String(error));
      this.readyState = 2;
      this.onerror?.({} as ProgressEvent<FileReader>);
      this.onloadend?.({} as ProgressEvent<FileReader>);
    });
  }
}

if (typeof globalThis.FileReader === 'undefined') {
  Object.defineProperty(globalThis, 'FileReader', { value: NodeFileReaderPolyfill, configurable: true });
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

test('generates a deterministic 29-bone humanoid with normalized four-influence skinning', () => {
  const a = generateHumanoidAsset({ prompt: 'Fantasy guardian in ornate armor and cloak', seed: 1234, qualityTier: 'hero' });
  const b = generateHumanoidAsset({ prompt: 'Fantasy guardian in ornate armor and cloak', seed: 1234, qualityTier: 'hero' });
  assert.equal(a.seed, b.seed);
  assert.equal(a.skeleton.bones.length, 29);
  assert.deepEqual(a.report.animationNames.slice(0, 19), ['Idle', 'Walk', 'Run', 'Jump', 'Attack', 'HitReact', 'Death', 'StrafeLeft', 'StrafeRight', 'Start', 'Stop', 'Turn', 'Fall', 'Land', 'AttackCombo', 'Dodge', 'Block', 'Interact', 'EmoteWave']);
  assert.equal(UNIVERSAL_ANIMATION_PROFILES.length, 43);
  assert.equal(a.animations.filter((clip) => clip.userData.generator === 'MUNGIL_PROCEDURAL_ANIMATION_LIBRARY').length, 42);
  assert.equal(a.report.animationNames.length, 61);
  assert.equal(validateHumanoidAsset(a).valid, true);
  assert.equal(a.report.normalizedWeightVertices, a.report.vertexCount);
  assert.ok(a.report.triangleCount > 1000);
  assert.ok(a.report.triangleCount < 80000);
  assert.equal(a.report.materialCount, 1);
  assert.ok(a.report.vertexCount < a.report.triangleCount * 3, 'isosurface vertices should be welded into an indexed mesh');
  a.dispose();
  b.dispose();
});

test('realistic humanoids assign deterministic semantic skin, cloth, hair and metal PBR regions', () => {
  const options = { prompt: 'Realistic knight with leather cloak and dark hair', seed: 812, qualityTier: 'mobile' as const, artStyle: 'realistic' as const };
  const first = generateHumanoidAsset(options), replay = generateHumanoidAsset(options);
  assert.equal(first.report.valid, true);
  assert.equal(first.report.materialCount, 4);
  assert.deepEqual(first.root.userData.surfaceMaterialRegions, ['skin', 'cloth', 'hair', 'metal']);
  const a = first.mesh.material as THREE.MeshStandardMaterial[], b = replay.mesh.material as THREE.MeshStandardMaterial[];
  assert.deepEqual(a.map((m) => [m.roughness, m.metalness]), [[0.48, 0.015], [0.86, 0.005], [0.57, 0.005], [0.29, 0.82]]);
  for (let i = 0; i < a.length; i++) {
    assert.ok(a[i]!.map && a[i]!.normalMap && a[i]!.roughnessMap && a[i]!.metalnessMap);
    assert.deepEqual(Array.from((a[i]!.normalMap as THREE.DataTexture).image.data as Uint8Array),
      Array.from((b[i]!.normalMap as THREE.DataTexture).image.data as Uint8Array));
  }
  assert.deepEqual(first.mesh.geometry.groups, replay.mesh.geometry.groups);
  assert.ok(first.mesh.geometry.groups.length > 0);
  assert.deepEqual(
    [...new Set(first.mesh.geometry.groups.map((group) => group.materialIndex))].sort(),
    [0, 1, 2, 3]
  );
  assert.equal(
    first.mesh.geometry.groups.reduce((total, group) => total + group.count, 0),
    first.mesh.geometry.index!.count
  );
  first.dispose(); replay.dispose();
});

test('supports all mobile quality tiers and body silhouettes without breaking rig invariants', () => {
  for (const qualityTier of ['mobile', 'hero', 'cinematic'] as const) {
    for (const bodyType of ['athletic', 'slender', 'broad', 'heavy', 'chibi'] as const) {
      const asset = generateHumanoidAsset({ prompt: 'Stylized playable humanoid', seed: 99, qualityTier, bodyType });
      assert.equal(asset.report.valid, true, `${qualityTier}/${bodyType}`);
      assert.equal(asset.report.boneCount, 29);
      asset.dispose();
    }
  }
});

test('exports a self-contained GLB with one humanoid skin and named gameplay clips', async () => {
  const asset = generateHumanoidAsset({ prompt: 'Lantern knight hero', seed: 2026, qualityTier: 'mobile' });
  asset.bones.get('Head')!.rotation.y = 0.27;
  const beforeExportPose = asset.bones.get('Head')!.quaternion.clone();
  const bytes = await exportHumanoidGlb(asset);
  assert.ok(asset.bones.get('Head')!.quaternion.angleTo(beforeExportPose) < 1e-6, 'export must preserve the live preview pose');
  const official = await validateBytes(bytes, { uri: 'mungil-humanoid.glb', format: 'glb', writeTimestamp: false, maxIssues: 0 });
  assert.equal(official.issues.numErrors, 0, JSON.stringify(official.issues.messages));
  const report = preflightGltf(bytes);
  assert.equal(report.ok, true);
  assert.equal(report.format, 'glb');
  assert.ok(report.stats.estimatedTriangles > 1000);
  asset.dispose();
});

test('builds three compatible LOD variants with monotonic triangle budgets', () => {
  const variants = generateHumanoidLodSet({ prompt: 'Knight with a short cloak', seed: 81 });
  assert.ok(variants.lod0.report.triangleCount > variants.lod1.report.triangleCount);
  assert.ok(variants.lod1.report.triangleCount > variants.lod2.report.triangleCount);
  assert.deepEqual(
    [variants.lod0, variants.lod1, variants.lod2].map((asset) => asset.skeleton.bones.map((bone) => bone.name)),
    [variants.lod0.skeleton.bones.map((bone) => bone.name), variants.lod0.skeleton.bones.map((bone) => bone.name), variants.lod0.skeleton.bones.map((bone) => bone.name)]
  );
  variants.lod0.dispose();
  variants.lod1.dispose();
  variants.lod2.dispose();
});

test('auto-rigs a clean static humanoid mesh with bounded nearest-segment weights and valid GLB export', async () => {
  const sourceAsset = generateHumanoidAsset({ prompt: 'Neutral T-pose source', seed: 17, qualityTier: 'mobile' });
  const source = new THREE.Mesh(sourceAsset.mesh.geometry.clone(), (sourceAsset.mesh.material as THREE.Material[]).map((material) => material.clone()));
  const rigged = autoRigHumanoidMesh(source, 'source-character.glb');
  assert.equal(rigged.report.valid, true);
  assert.equal(rigged.report.boneCount, 29);
  assert.equal(rigged.report.normalizedWeightVertices, rigged.report.vertexCount);
  assert.equal(rigged.report.maxInfluencesPerVertex, 4);
  const riggedBytes = await exportHumanoidGlb(rigged);
  const riggedValidation = await validateBytes(riggedBytes, { uri: 'mungil-auto-rigged.glb', format: 'glb', writeTimestamp: false, maxIssues: 0 });
  assert.equal(riggedValidation.issues.numErrors, 0, JSON.stringify(riggedValidation.issues.messages));
  const riggedParsed = await new GLTFLoader().parseAsync(toArrayBuffer(riggedBytes), '');
  assert.ok(riggedParsed.animations.some((clip) => clip.name === 'Idle'));
  rigged.dispose();
  source.geometry.dispose();
  const sourceMaterials = Array.isArray(source.material) ? source.material : [source.material];
  sourceMaterials.forEach((material) => material.dispose());
  sourceAsset.dispose();
});

test('GLB export round-trips through Three GLTFLoader with skin and all action clips', async () => {
  const asset = generateHumanoidAsset({ prompt: 'Anime ranger', seed: 77, qualityTier: 'mobile', artStyle: 'anime' });
  const bytes = await exportHumanoidGlb(asset);
  const official = await validateBytes(bytes, { uri: 'mungil-humanoid-roundtrip.glb', format: 'glb', writeTimestamp: false, maxIssues: 0 });
  assert.equal(official.issues.numErrors, 0, JSON.stringify(official.issues.messages));
  const loader = new GLTFLoader();
  const parsed = await loader.parseAsync(toArrayBuffer(bytes), '');
  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  parsed.scene.traverse((object) => {
    if ((object as THREE.SkinnedMesh).isSkinnedMesh) skinnedMeshes.push(object as THREE.SkinnedMesh);
  });
  assert.ok(skinnedMeshes.length > 0);
  assert.equal(skinnedMeshes[0]!.skeleton.bones.length, 29);
  const coreNames = ['Attack', 'AttackCombo', 'Block', 'Death', 'Dodge', 'EmoteWave', 'Fall', 'HitReact', 'Idle', 'Interact', 'Jump', 'Land', 'Run', 'Start', 'Stop', 'StrafeLeft', 'StrafeRight', 'Turn', 'Walk'];
  const additionalNames = UNIVERSAL_ANIMATION_PROFILES.map((profile) => profile.name).filter((name) => !coreNames.includes(name));
  assert.deepEqual(parsed.animations.map((clip) => clip.name).sort(), [...coreNames, ...additionalNames].sort());
  asset.dispose();
});

test('retargets an imported humanoid action clip and preserves both source and target poses', async () => {
  const source = generateHumanoidAsset({ prompt: 'Source Mixamo-style biped', seed: 501, qualityTier: 'mobile' });
  const target = generateHumanoidAsset({ prompt: 'Target stylized guardian', seed: 502, qualityTier: 'mobile' });
  const sourceHeadPose = source.bones.get('Head')!.quaternion.clone();
  const targetHeadPose = target.bones.get('Head')!.quaternion.clone();
  const sourceWalk = source.animations.find((clip) => clip.name === 'Walk')!;
  const retargeted = retargetHumanoidClip(target, source.root, source.skeleton, sourceWalk);
  assert.equal(retargeted.name, 'Retargeted_Walk');
  assert.ok(retargeted.tracks.length >= 10);
  assert.ok(target.animations.includes(retargeted));
  assert.equal(validateHumanoidAsset(target).valid, true);
  assert.ok(source.bones.get('Head')!.quaternion.angleTo(sourceHeadPose) < 1e-6);
  assert.ok(target.bones.get('Head')!.quaternion.angleTo(targetHeadPose) < 1e-6);
  const retargetedBytes = await exportHumanoidGlb(target);
  const retargetedValidation = await validateBytes(retargetedBytes, { uri: 'mungil-retargeted.glb', format: 'glb', writeTimestamp: false, maxIssues: 0 });
  assert.equal(retargetedValidation.issues.numErrors, 0, JSON.stringify(retargetedValidation.issues.messages));
  const retargetedParsed = await new GLTFLoader().parseAsync(toArrayBuffer(retargetedBytes), '');
  assert.ok(retargetedParsed.animations.some((clip) => clip.name === 'Retargeted_Walk'));
  source.dispose();
  target.dispose();
});

test('infers common Mixamo humanoid bone names without changing target conventions', () => {
  const sourceBones = [
    'mixamorig:Hips', 'mixamorig:Spine', 'mixamorig:Head',
    'mixamorig:LeftArm', 'mixamorig:RightArm',
    'mixamorig:LeftUpLeg', 'mixamorig:RightUpLeg',
  ].map((name) => {
    const bone = new THREE.Bone();
    bone.name = name;
    return bone;
  });
  const mapping = inferHumanoidBoneNameMap(new THREE.Skeleton(sourceBones));
  assert.equal(mapping.Hips, 'mixamorig:Hips');
  assert.equal(mapping.Spine, 'mixamorig:Spine');
  assert.equal(mapping.LeftUpperArm, 'mixamorig:LeftArm');
  assert.equal(mapping.RightUpperArm, 'mixamorig:RightArm');
  assert.equal(mapping.LeftUpperLeg, 'mixamorig:LeftUpLeg');
  assert.equal(mapping.RightUpperLeg, 'mixamorig:RightUpLeg');
});


test('all gameplay clips keep sampled skinned vertices finite and inside conservative deformation bounds', () => {
  const asset = generateHumanoidAsset({
    prompt: 'Deformation QA humanoid',
    seed: 314159,
    qualityTier: 'mobile',
    bodyType: 'athletic',
  });
  const position = asset.mesh.geometry.getAttribute('position');
  const mixer = new THREE.AnimationMixer(asset.root);
  const sampleCount = Math.min(128, position.count);
  const stride = Math.max(1, Math.floor(position.count / sampleCount));
  const sampleIndices = Array.from({ length: sampleCount }, (_, i) => Math.min(position.count - 1, i * stride));
  const vertex = new THREE.Vector3();

  try {
    for (const clip of asset.animations) {
      mixer.stopAllAction();
      mixer.clipAction(clip).reset().play();
      const sampleTimes = [0, clip.duration * 0.25, clip.duration * 0.5, clip.duration * 0.75, clip.duration];
      for (const time of sampleTimes) {
        mixer.setTime(time);
        asset.root.updateMatrixWorld(true);
        asset.mesh.updateMatrixWorld(true);
        asset.skeleton.update();

        let minY = Number.POSITIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;
        let maxAbsX = 0;
        let maxAbsZ = 0;
        for (const index of sampleIndices) {
          vertex.fromBufferAttribute(position, index);
          asset.mesh.applyBoneTransform(index, vertex);
          assert.ok(Number.isFinite(vertex.x) && Number.isFinite(vertex.y) && Number.isFinite(vertex.z),
            clip.name + ' produced a non-finite skinned vertex at t=' + time);
          minY = Math.min(minY, vertex.y);
          maxY = Math.max(maxY, vertex.y);
          maxAbsX = Math.max(maxAbsX, Math.abs(vertex.x));
          maxAbsZ = Math.max(maxAbsZ, Math.abs(vertex.z));
        }
        assert.ok(minY > -1.25, clip.name + ' moved sampled geometry below the conservative floor bound');
        assert.ok(maxY < 4.25, clip.name + ' moved sampled geometry above the conservative height bound');
        assert.ok(maxAbsX < 3.25 && maxAbsZ < 3.25,
          clip.name + ' moved sampled geometry outside the conservative lateral bound');
      }
    }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(asset.root);
    asset.dispose();
  }
});

test('adds a deterministic 43-clip universal library with opt-in root motion tracks', () => {
  const inPlace = generateHumanoidAsset({ prompt: 'Universal animation test', seed: 42, qualityTier: 'mobile' });
  const withRootMotion = generateHumanoidAsset({ prompt: 'Universal animation test', seed: 42, qualityTier: 'mobile', rootMotion: true });
  const walkInPlace = inPlace.animations.find((clip) => clip.name === 'Walk_Loop');
  const walkRootMotion = withRootMotion.animations.find((clip) => clip.name === 'Walk_Loop');
  assert.ok(walkInPlace);
  assert.ok(walkRootMotion);
  assert.equal(walkInPlace.userData.rootMotion, false);
  assert.equal(walkInPlace.tracks.some((track) => track.name === 'Root.position'), false);
  assert.equal(walkRootMotion.userData.rootMotion, true);
  assert.equal(walkRootMotion.userData.previewLoop, false);
  assert.equal(walkInPlace.userData.previewLoop, true);
  const rootTrack = walkRootMotion.tracks.find((track) => track.name === 'Root.position');
  assert.ok(rootTrack);
  assert.ok(rootTrack!.values[rootTrack!.values.length - 1]! > 1.3);
  assert.equal(withRootMotion.report.valid, true);
  assert.deepEqual(
    withRootMotion.animations.filter((clip) => clip.userData.generator === 'MUNGIL_PROCEDURAL_ANIMATION_LIBRARY').map((clip) => clip.name),
    inPlace.animations.filter((clip) => clip.userData.generator === 'MUNGIL_PROCEDURAL_ANIMATION_LIBRARY').map((clip) => clip.name)
  );
  const chibi = generateHumanoidAsset({ prompt: 'Chibi baseline test', seed: 42, qualityTier: 'mobile', bodyType: 'chibi' });
  const chibiIdle = chibi.animations.find((clip) => clip.name === 'Idle_Loop');
  const chibiHipsTrack = chibiIdle?.tracks.find((track) => track.name === 'Hips.position');
  assert.ok(chibiHipsTrack);
  const chibiRestY = chibi.bones.get('Hips')!.position.y;
  const chibiJump = chibi.animations.find((clip) => clip.name === 'Jump');
  const chibiJumpHips = chibiJump?.tracks.find((track) => track.name === 'Hips.position');
  assert.ok(chibiJumpHips);
  assert.ok(Math.abs(chibiJumpHips!.values[1]! - chibiRestY) < 1e-5);
  for (let index = 1; index < chibiHipsTrack!.values.length; index += 3) {
    assert.ok(Math.abs(chibiHipsTrack!.values[index]! - chibiRestY) < 0.013);
  }
  chibi.dispose();
  inPlace.dispose();
  withRootMotion.dispose();
});

test('maps Universal Animation Library snake_case humanoid bones to the canonical rig', () => {
  const names = [
    'root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
    'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'thumb_01_l', 'index_01_l', 'middle_01_l',
    'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thumb_01_r', 'index_01_r', 'middle_01_r',
    'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r',
  ];
  const bones = names.map((name) => {
    const bone = new THREE.Bone();
    bone.name = name;
    return bone;
  });
  const map = inferHumanoidBoneNameMap(new THREE.Skeleton(bones));
  assert.equal(map.Root, 'root');
  assert.equal(map.Hips, 'pelvis');
  assert.equal(map.Spine, 'spine_01');
  assert.equal(map.Chest, 'spine_02');
  assert.equal(map.UpperChest, 'spine_03');
  assert.equal(map.Neck, 'neck_01');
  assert.equal(map.LeftUpperArm, 'upperarm_l');
  assert.equal(map.LeftLowerArm, 'lowerarm_l');
  assert.equal(map.LeftUpperLeg, 'thigh_l');
  assert.equal(map.LeftLowerLeg, 'calf_l');
  assert.equal(map.RightUpperArm, 'upperarm_r');
  assert.equal(map.RightUpperLeg, 'thigh_r');
  assert.equal(map.LeftIndexProximal, 'index_01_l');
  assert.equal(map.RightThumbProximal, 'thumb_01_r');
});


test('procedural PBR maps are deterministic, tileable in layout, and use correct color spaces', () => {
  const a = createProceduralPbrSurfaceMaps({ seed: 991, size: 64, roughness: 0.64, metalness: 0.05 });
  const b = createProceduralPbrSurfaceMaps({ seed: 991, size: 64, roughness: 0.64, metalness: 0.05 });
  assert.equal(a.seed, 991);
  assert.equal(a.size, 64);
  assert.equal(a.baseColorMap.colorSpace, THREE.SRGBColorSpace);
  assert.equal(a.normalMap.colorSpace, THREE.NoColorSpace);
  assert.equal(a.roughnessMap.colorSpace, THREE.NoColorSpace);
  assert.equal(a.metalnessMap.colorSpace, THREE.NoColorSpace);
  assert.deepEqual(
    Array.from(a.normalMap.image.data as Uint8Array),
    Array.from(b.normalMap.image.data as Uint8Array),
  );
  assert.deepEqual(
    Array.from(a.roughnessMap.image.data as Uint8Array),
    Array.from(b.roughnessMap.image.data as Uint8Array),
  );
  a.dispose();
  b.dispose();
});

test('realistic humanoids attach bounded deterministic PBR maps and preserve the baseline GLB export path', async () => {
  const realistic = generateHumanoidAsset({
    prompt: 'Photorealistic field explorer with weathered leather and metal details',
    seed: 8841,
    qualityTier: 'hero',
    artStyle: 'realistic',
  });
  const stylized = generateHumanoidAsset({
    prompt: 'Stylized fantasy explorer',
    seed: 8841,
    qualityTier: 'hero',
    artStyle: 'stylized',
  });
  const realisticMaterial = (Array.isArray(realistic.mesh.material) ? realistic.mesh.material[0] : realistic.mesh.material) as THREE.MeshStandardMaterial;
  const stylizedMaterial = (Array.isArray(stylized.mesh.material) ? stylized.mesh.material[0] : stylized.mesh.material) as THREE.MeshStandardMaterial;
  assert.ok(realisticMaterial.map);
  assert.ok(realisticMaterial.normalMap);
  assert.ok(realisticMaterial.roughnessMap);
  assert.ok(realisticMaterial.metalnessMap);
  assert.equal(realistic.root.userData.surfacePipeline, 'MUNGIL_SEMANTIC_REGION_PBR_MAPS_V2');
  assert.equal(realistic.root.userData.surfaceMapResolution, 128);
  assert.equal(stylizedMaterial.normalMap, null);
  assert.equal(stylized.root.userData.surfacePipeline, 'vertex-color-standard-material');
  assert.equal(realistic.report.valid, true);
  // Three's GLTFExporter needs a browser canvas to encode DataTexture maps. Keep
  // this Node test focused on map attachment and validate the canvas-independent
  // GLB path with the stylized asset; browser export coverage belongs in browser CI.
  const glb = await exportHumanoidGlb(stylized);
  const official = await validateBytes(glb, { uri: 'mungil-stylized-humanoid.glb', format: 'glb', writeTimestamp: false, maxIssues: 0 });
  assert.equal(official.issues.numErrors, 0, JSON.stringify(official.issues.messages));
  assert.equal(preflightGltf(glb).ok, true);
  realistic.dispose();
  stylized.dispose();
});


test('procedural PBR map inputs reject non-finite values and keep texture allocation bounded', () => {
  assert.throws(() => createProceduralPbrSurfaceMaps({ size: Number.NaN }), /SIZE_MUST_BE_FINITE/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ roughness: Number.POSITIVE_INFINITY }), /ROUGHNESS_MUST_BE_FINITE/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ metalness: Number.NaN }), /METALNESS_MUST_BE_FINITE/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ reliefStrength: Number.NEGATIVE_INFINITY }), /RELIEFSTRENGTH_MUST_BE_FINITE/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ seed: 1.5 }), /SEED_MUST_BE_A_SAFE_INTEGER/);

  const minimum = createProceduralPbrSurfaceMaps({ size: 1 });
  const maximum = createProceduralPbrSurfaceMaps({ size: 4096 });
  assert.equal(minimum.size, 32);
  assert.equal(maximum.size, 256);
  minimum.dispose();
  maximum.dispose();
});


test('humanoid generation rejects invalid runtime options with stable errors', () => {
  assert.throws(() => generateHumanoidAsset({ prompt: 42 as unknown as string }), /PROMPT_MUST_BE_A_STRING/);
  assert.throws(() => generateHumanoidAsset({ prompt: 'hero', seed: Number.NaN }), /SEED_MUST_BE_A_SAFE_INTEGER/);
  assert.throws(() => generateHumanoidAsset({ prompt: 'hero', qualityTier: 'ultra' as never }), /QUALITY_TIER_UNSUPPORTED/);
  assert.throws(() => generateHumanoidAsset({ prompt: 'hero', artStyle: 'oil-paint' as never }), /ART_STYLE_UNSUPPORTED/);
  assert.throws(() => generateHumanoidAsset({ prompt: 'hero', bodyType: 'giant' as never }), /BODY_TYPE_UNSUPPORTED/);
});


test('semantic PBR profiles are deterministic and produce distinct bounded responses', () => {
  const profiles = (['skin', 'cloth', 'leather', 'metal', 'hair', 'stone'] as const).map((profile) =>
    createProceduralPbrSurfaceMaps({ seed: 7731, size: 64, profile }),
  );
  assert.deepEqual(profiles.map((maps) => maps.profile), ['skin', 'cloth', 'leather', 'metal', 'hair', 'stone']);
  const roughnessMeans = profiles.map((maps) => {
    const bytes = maps.roughnessMap.image.data as Uint8Array;
    let total = 0;
    for (let i = 0; i < bytes.length; i += 4) total += bytes[i]!;
    return total / (bytes.length / 4);
  });
  const metalMeans = profiles.map((maps) => {
    const bytes = maps.metalnessMap.image.data as Uint8Array;
    let total = 0;
    for (let i = 0; i < bytes.length; i += 4) total += bytes[i]!;
    return total / (bytes.length / 4);
  });
  assert.ok(metalMeans[3]! > metalMeans[0]! + 150, 'metal preset should be materially more metallic');
  assert.ok(new Set(roughnessMeans.map((value) => Math.round(value))).size >= 3, 'profiles should not collapse to one roughness response');
  const repeated = createProceduralPbrSurfaceMaps({ seed: 7731, size: 64, profile: 'cloth' });
  assert.deepEqual(
    Array.from(profiles[1]!.normalMap.image.data as Uint8Array),
    Array.from(repeated.normalMap.image.data as Uint8Array),
  );
  assert.throws(() => createProceduralPbrSurfaceMaps({ profile: 'unknown' as never }), /PROFILE_UNSUPPORTED/);
  profiles.forEach((maps) => maps.dispose());
  repeated.dispose();
});
