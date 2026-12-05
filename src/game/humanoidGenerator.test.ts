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
  assert.deepEqual(a.report.animationNames, ['Idle', 'Walk', 'Run', 'Jump', 'Attack', 'HitReact', 'Death', 'StrafeLeft', 'StrafeRight', 'Start', 'Stop', 'Turn', 'Fall', 'Land', 'AttackCombo', 'Dodge', 'Block', 'Interact', 'EmoteWave']);
  assert.equal(validateHumanoidAsset(a).valid, true);
  assert.equal(a.report.normalizedWeightVertices, a.report.vertexCount);
  assert.ok(a.report.triangleCount > 1000);
  assert.ok(a.report.triangleCount < 80000);
  assert.equal(a.report.materialCount, 1);
  assert.ok(a.report.vertexCount < a.report.triangleCount * 3, 'isosurface vertices should be welded into an indexed mesh');
  a.dispose();
  b.dispose();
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
  assert.deepEqual(parsed.animations.map((clip) => clip.name).sort(), ['Attack', 'AttackCombo', 'Block', 'Death', 'Dodge', 'EmoteWave', 'Fall', 'HitReact', 'Idle', 'Interact', 'Jump', 'Land', 'Run', 'Start', 'Stop', 'StrafeLeft', 'StrafeRight', 'Turn', 'Walk'].sort());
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
