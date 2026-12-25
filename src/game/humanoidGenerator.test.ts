import test from 'node:test';
import assert from 'node:assert/strict';
import * as humanCharacterFacade from '../engine/humanCharacterSystem';
import {
  computeHumanoidIdentityFingerprint,
  computeHumanoidLightingFingerprint,
  exportHumanoidGlb,
  applyHumanoidEyePose,
  buildHumanoidDirectionalCameraSet,
  buildHumanoidCameraCoverageSet,
  renderHumanoidDirectionalViews,
  renderHumanoidCameraCoverageViews,
  renderHumanoidAnimationDirectionalViews,
  autoRigHumanoidMesh,
  generateHumanoidAsset,
  sampleHumanoidGestureCenterline,
  generateHumanoidLodSet,
  inferHumanoidBoneNameMap,
  retargetHumanoidClip,
  validateHumanoidAsset,
  verifyHumanoidDirectionalConsistency,
} from '../engine/humanoidGenerator';
import { preflightGltf } from '../engine/gltfPreflight';
import { disposeThreeTree } from '../engine/glbRuntime';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { validateBytes } from 'gltf-validator';
import { UNIVERSAL_ANIMATION_PROFILES } from '../engine/proceduralAnimationLibrary';
import { createProceduralTextureResources } from '../engine/proceduralSurfaceMaterials';
import { buildCraniofacialConstruction, parseMediaPipeFaceReferenceInput } from '../engine/humanoidAnatomy';

import { Buffer } from 'node:buffer';
import { deflateSync } from 'node:zlib';
import { crc32 } from '../engine/zipArchive';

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

function readGlbJson(bytes: Uint8Array): Record<string, unknown> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(view.getUint32(0, true), 0x46546c67);
  assert.equal(view.getUint32(4, true), 2);
  const jsonLength = view.getUint32(12, true);
  assert.equal(view.getUint32(16, true), 0x4e4f534a);
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, 20 + jsonLength))) as Record<string, unknown>;
}

test('generates a deterministic 29-bone humanoid with normalized four-influence skinning', () => {
  const a = generateHumanoidAsset({ prompt: 'Fantasy guardian in ornate armor and cloak', seed: 1234, qualityTier: 'hero' });
  const b = generateHumanoidAsset({ prompt: 'Fantasy guardian in ornate armor and cloak', seed: 1234, qualityTier: 'hero' });
  assert.equal(a.seed, b.seed);
  const faceConstruction = a.root.userData.craniofacialConstruction as {
    method?: string;
    landmarks?: Array<{ name: string; position: number[] }>;
    masses?: Array<{ name: string; x: number; y: number; z: number; strength: number }>;
  };
  assert.equal(faceConstruction.method, 'loomis-cranium-jaw-wedge-asaro-reilly');
  assert.equal(faceConstruction.landmarks?.length, 34);
  assert.ok(faceConstruction.masses && faceConstruction.masses.length >= 10);
  assert.ok(faceConstruction.landmarks?.every((point) => point.position.length === 3 && point.position.every(Number.isFinite)));
  assert.ok(faceConstruction.masses?.every((mass) => [mass.x, mass.y, mass.z, mass.strength].every(Number.isFinite) && mass.strength > 0));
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

test('realistic humanoids generate bounded PBR eye detail assemblies from canonical facial landmarks', async () => {
  const asset = generateHumanoidAsset({
    prompt: 'Photorealistic guardian with blue eyes and layered bronze armor',
    seed: 5621,
    qualityTier: 'mobile',
    artStyle: 'realistic',
  });
  try {
    const eyeRoot = asset.bones.get('Head')?.getObjectByName('MUNGIL_ProceduralEyeDetails');
    assert.ok(eyeRoot, 'realistic style should attach eye details to the existing Head bone');
    assert.equal(asset.root.userData.faceDetailPipeline, 'MUNGIL_PBR_PROCEDURAL_FACE_FEATURES_V2');
    assert.equal(asset.root.userData.proceduralEyeCount, 2);
    assert.equal(asset.mesh.userData.proceduralEyeCount, 2);
    assert.equal(asset.root.userData.proceduralFacialFeatureCount, 10);
    assert.equal(asset.mesh.userData.proceduralFacialFeatureCount, 10);
    for (const name of ['NoseBridge', 'NoseTip', 'NoseWing_left', 'NoseWing_right', 'Ear_left', 'Ear_right', 'UpperLipContour', 'LowerLipContour', 'Eyebrow_left', 'Eyebrow_right']) {
      const feature = eyeRoot.getObjectByName(name) as THREE.Mesh | null;
      assert.ok(feature, 'missing procedural facial feature ' + name);
      assert.ok(feature.geometry.getAttribute('position').count > 0);
      assert.equal(feature.castShadow, true);
    }

    for (const side of ['left', 'right'] as const) {
      const eye = eyeRoot.getObjectByName('MUNGIL_Eye_' + side);
      assert.ok(eye, 'missing eye assembly: ' + side);
      for (const part of ['Sclera_', 'IrisRim_', 'Iris_', 'Pupil_', 'CornealHighlight_']) {
        const mesh = eye.getObjectByName(part + side);
        assert.ok(mesh, 'missing ' + part + side);
        assert.ok((mesh as THREE.Mesh).geometry.getAttribute('position').count > 0);
      }
    }
    for (const name of ['UpperEyelidContour_left', 'LowerEyelidContour_left', 'UpperEyelidContour_right', 'LowerEyelidContour_right']) {
      assert.ok(eyeRoot.getObjectByName(name), 'missing static eyelid contour ' + name);
    }
    const sclera = eyeRoot.getObjectByName('Sclera_left') as THREE.Mesh;
    assert.ok(sclera.material instanceof THREE.MeshPhysicalMaterial);
    const iris = eyeRoot.getObjectByName('Iris_left') as THREE.Mesh;
    assert.ok(iris.material instanceof THREE.MeshStandardMaterial);
    assert.equal((iris.material as THREE.MeshStandardMaterial).color.getHex(), 0x416d9b,
      'explicit blue-eye prompt should determine iris color');

    let geometryDisposed = false;
    let materialDisposed = false;
    let noseGeometryDisposed = false;
    sclera.geometry.addEventListener('dispose', () => { geometryDisposed = true; });
    (sclera.material as THREE.Material).addEventListener('dispose', () => { materialDisposed = true; });
    (eyeRoot.getObjectByName('NoseBridge') as THREE.Mesh).geometry.addEventListener('dispose', () => { noseGeometryDisposed = true; });

    const bytes = await exportHumanoidGlb(asset);
    const validation = await validateBytes(bytes);
    assert.equal(validation.issues.numErrors, 0, 'GLB eye detail export must pass glTF validation');
    const glb = readGlbJson(bytes);
    const nodes = glb.nodes as Array<{ name?: string; extras?: Record<string, unknown> }>;
    for (const name of [
      'MUNGIL_Eye_left', 'MUNGIL_Eye_right', 'Sclera_left', 'Iris_right', 'Pupil_left',
      'UpperEyelidContour_left', 'LowerEyelidContour_right', 'NoseBridge', 'NoseTip',
      'Ear_left', 'Ear_right', 'UpperLipContour', 'LowerLipContour', 'Eyebrow_left', 'Eyebrow_right',
    ]) {
      assert.ok(nodes.some((node) => node.name === name), 'GLB is missing procedural eye node ' + name);
    }

    asset.dispose();
    assert.equal(geometryDisposed, true, 'eye geometry must be disposed with the humanoid asset');
    assert.equal(materialDisposed, true, 'eye material must be disposed with the humanoid asset');
    assert.equal(noseGeometryDisposed, true, 'facial feature geometry must be disposed with the humanoid asset');
  } catch (error) {
    asset.dispose();
    throw error;
  }
});


test('humanoid eye pose applies bounded independent gaze and blink controls and resets deterministically', () => {
  const asset = generateHumanoidAsset({
    prompt: 'Realistic human face with natural brown eyes',
    seed: 7821,
    qualityTier: 'mobile',
    artStyle: 'realistic',
  });
  try {
    const faceRoot = asset.bones.get('Head')?.getObjectByName('MUNGIL_ProceduralEyeDetails');
    assert.ok(faceRoot);
    const left = faceRoot.getObjectByName('MUNGIL_Eye_left')!;
    const right = faceRoot.getObjectByName('MUNGIL_Eye_right')!;
    const neutral = left.quaternion.clone();

    applyHumanoidEyePose(asset, { gazeYawDeg: 18, gazePitchDeg: -9, blinkLeft: 1, blinkRight: 0.25 });
    assert.notDeepEqual(left.quaternion.toArray(), neutral.toArray(), 'gaze should rotate from the neutral orientation');
    assert.ok(Math.abs(left.scale.y - 0.08) < 1e-9, 'full blink should close the left eye assembly');
    assert.ok(Math.abs(right.scale.y - 0.77) < 1e-9, 'right blink should be independently controlled');
    assert.deepEqual(left.userData.mungilEyePose, { gazeYawDeg: 18, gazePitchDeg: -9, blink: 1 });

    applyHumanoidEyePose(asset, { gazeYawDeg: 80, gazePitchDeg: -90, blinkLeft: 2, blinkRight: -1 });
    assert.deepEqual(left.userData.mungilEyePose, { gazeYawDeg: 30, gazePitchDeg: -20, blink: 1 });
    assert.deepEqual(right.userData.mungilEyePose, { gazeYawDeg: 30, gazePitchDeg: -20, blink: 0 });

    applyHumanoidEyePose(asset);
    assert.deepEqual(left.quaternion.toArray(), neutral.toArray(), 'empty pose should restore exact neutral orientation');
    assert.deepEqual(left.scale.toArray(), [1, 1, 1]);
    assert.deepEqual(right.scale.toArray(), [1, 1, 1]);
    assert.deepEqual(left.userData.mungilEyePose, { gazeYawDeg: 0, gazePitchDeg: 0, blink: 0 });

    assert.throws(() => applyHumanoidEyePose(asset, { gazeYawDeg: Number.NaN }), /HUMANOID_EYE_POSE_GAZEYAWDEG_INVALID/);
  } finally {
    asset.dispose();
  }
});

test('non-realistic humanoid styles do not allocate photoreal PBR eye detail geometry', () => {
  const asset = generateHumanoidAsset({
    prompt: 'Pixel art guardian with blue eyes',
    seed: 5621,
    qualityTier: 'mobile',
    artStyle: 'stylized',
  });
  try {
    assert.equal(asset.root.userData.faceDetailPipeline, 'none');
    assert.equal(asset.root.userData.proceduralEyeCount, 0);
    assert.equal(asset.root.userData.proceduralFacialFeatureCount, 0);
    assert.equal(asset.bones.get('Head')?.getObjectByName('MUNGIL_ProceduralEyeDetails'), undefined);
  } finally {
    asset.dispose();
  }
});

test('realistic humanoids generate five-digit hands and five-toe feet with validated GLB export and disposal', async () => {
  const asset = generateHumanoidAsset({
    prompt: 'Photorealistic full-body guardian with anatomically plausible hands and bare feet',
    seed: 6914,
    qualityTier: 'mobile',
    artStyle: 'realistic',
  });
  try {
    assert.equal(asset.skeleton.bones.length, 29, 'appendage details must preserve the canonical rig');
    assert.equal(asset.root.userData.appendageDetailPipeline, 'MUNGIL_PROCEDURAL_HAND_FOOT_DETAILS_V2_PHALANGE_SURFACES');
    assert.equal(asset.root.userData.proceduralHandCount, 2);
    assert.equal(asset.root.userData.proceduralFingerCount, 10);
    assert.equal(asset.root.userData.proceduralFootCount, 2);
    assert.equal(asset.root.userData.proceduralToeCount, 10);
    assert.equal(asset.root.userData.proceduralFingerPhalangeCount, 28,
      'both hands should contain two thumb and three segments on each remaining finger');
    assert.equal(asset.root.userData.proceduralToePhalangeCount, 28,
      'both feet should contain two hallux and three segments on each remaining toe');
    assert.equal(asset.mesh.userData.proceduralFingerCount, 10);
    assert.equal(asset.mesh.userData.proceduralToeCount, 10);

    for (const side of ['Left', 'Right'] as const) {
      const handBone = asset.bones.get(side + 'Hand')!;
      const toesBone = asset.bones.get(side + 'Toes')!;
      const hand = handBone.getObjectByName('HandDigits_' + side) as THREE.Mesh;
      const handNails = handBone.getObjectByName('HandNails_' + side) as THREE.Mesh;
      const foot = toesBone.getObjectByName('FootDigits_' + side) as THREE.Mesh;
      const toeNails = toesBone.getObjectByName('ToeNails_' + side) as THREE.Mesh;
      assert.deepEqual(hand.userData.phalangesPerDigit, [2, 3, 3, 3, 3]);
      assert.equal(hand.userData.phalangeSegmentCount, 14);
      assert.deepEqual(foot.userData.phalangesPerDigit, [2, 3, 3, 3, 3]);
      assert.equal(foot.userData.phalangeSegmentCount, 14);
      for (const [name, mesh] of [
        ['hand digits', hand], ['hand nails', handNails], ['foot digits', foot], ['toe nails', toeNails],
      ] as const) {
        assert.ok(mesh?.isMesh, 'missing ' + side + ' ' + name);
        assert.ok(mesh.geometry.getAttribute('position').count >= 100,
          side + ' ' + name + ' must contain merged procedural geometry');
      }
      assert.strictEqual(hand.parent, handBone, 'hand detail mesh must follow the existing hand bone');
      assert.strictEqual(foot.parent, toesBone, 'toe detail mesh must follow the existing toes bone');
    }

    const handMesh = asset.bones.get('LeftHand')!.getObjectByName('HandDigits_Left') as THREE.Mesh;
    const footMesh = asset.bones.get('RightToes')!.getObjectByName('FootDigits_Right') as THREE.Mesh;
    let handGeometryDisposed = false;
    let footGeometryDisposed = false;
    handMesh.geometry.addEventListener('dispose', () => { handGeometryDisposed = true; });
    footMesh.geometry.addEventListener('dispose', () => { footGeometryDisposed = true; });

    const bytes = await exportHumanoidGlb(asset);
    const validation = await validateBytes(bytes);
    assert.equal(validation.issues.numErrors, 0, 'GLB with procedural hand/foot geometry must pass glTF validation');
    const glb = readGlbJson(bytes);
    const nodes = glb.nodes as Array<{ name?: string; extras?: Record<string, unknown> }>;
    for (const name of ['HandDigits_Left', 'HandNails_Right', 'FootDigits_Left', 'ToeNails_Right']) {
      assert.ok(nodes.some((node) => node.name === name), 'GLB is missing appendage node ' + name);
    }
    const exportedHand = nodes.find((node) => node.name === 'HandDigits_Left');
    const exportedFoot = nodes.find((node) => node.name === 'FootDigits_Right');
    assert.deepEqual(exportedHand?.extras?.phalangesPerDigit, [2, 3, 3, 3, 3],
      'GLB extras must preserve the hand phalange layout contract');
    assert.equal(exportedHand?.extras?.phalangeSegmentCount, 14);
    assert.deepEqual(exportedFoot?.extras?.phalangesPerDigit, [2, 3, 3, 3, 3],
      'GLB extras must preserve the toe phalange layout contract');
    assert.equal(exportedFoot?.extras?.phalangeSegmentCount, 14);

    asset.dispose();
    assert.equal(handGeometryDisposed, true, 'hand geometry must be disposed with the humanoid asset');
    assert.equal(footGeometryDisposed, true, 'foot geometry must be disposed with the humanoid asset');
  } catch (error) {
    asset.dispose();
    throw error;
  }
});

test('non-realistic humanoid styles do not allocate PBR hand, finger or toe geometry', () => {
  const asset = generateHumanoidAsset({
    prompt: 'Pixel art guardian with clear five-finger silhouette',
    seed: 6914,
    qualityTier: 'mobile',
    artStyle: 'stylized',
  });
  try {
    assert.equal(asset.root.userData.appendageDetailPipeline, 'none');
    assert.equal(asset.root.userData.proceduralHandCount, 0);
    assert.equal(asset.root.userData.proceduralFingerCount, 0);
    assert.equal(asset.root.userData.proceduralFootCount, 0);
    assert.equal(asset.root.userData.proceduralToeCount, 0);
    assert.equal(asset.root.userData.proceduralFingerPhalangeCount, 0);
    assert.equal(asset.root.userData.proceduralToePhalangeCount, 0);
    assert.equal(asset.bones.get('LeftHand')?.getObjectByName('HandDigits_Left'), undefined);
    assert.equal(asset.bones.get('LeftToes')?.getObjectByName('FootDigits_Left'), undefined);
  } finally {
    asset.dispose();
  }
});

test('craniofacial construction applies bounded Loomis orientation and rejects non-finite metrics', () => {
  const front = buildCraniofacialConstruction({ headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0 });
  const turned = buildCraniofacialConstruction({ headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 35, cranialPitchDeg: -12 });
  assert.equal(front.schemaVersion, 2);
  assert.equal(front.landmarks.length, 34);
  assert.equal(front.masses.length, 25);
  const landmarkByName = new Map(front.landmarks.map((landmark) => [landmark.name, landmark.position]));
  for (const required of ['glabella', 'nasion', 'left-inner-canthus', 'right-inner-canthus', 'left-zygion', 'right-zygion', 'left-alare', 'right-alare', 'subnasale', 'philtrum', 'upper-lip-center', 'stomion', 'lower-lip-center', 'left-mouth-corner', 'right-mouth-corner', 'menton', 'left-gonion', 'right-gonion', 'left-tragion', 'right-tragion']) {
    assert.ok(landmarkByName.has(required), `missing facial construction landmark: ${required}`);
  }
  const leftEye = landmarkByName.get('left-eye-center')!;
  const rightEye = landmarkByName.get('right-eye-center')!;
  assert.ok(Math.abs(leftEye[0] + rightEye[0]) < 1e-9, 'front-facing eye landmarks must remain horizontally symmetric');
  assert.ok(Math.abs(leftEye[1] - rightEye[1]) < 1e-9, 'front-facing eye landmarks must share height');
  assert.ok(Math.abs(leftEye[2] - rightEye[2]) < 1e-9, 'front-facing eye landmarks must share depth');
  assert.ok(front.masses.every((mass) => [mass.x, mass.y, mass.z, mass.strength].every(Number.isFinite)));
  assert.notDeepEqual(front.landmarks[2]?.position, turned.landmarks[2]?.position, 'cranial orientation must affect landmark geometry');
  assert.throws(
    () => buildCraniofacialConstruction({ headUnits: Number.NaN, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0 }),
    /CRANIOFACIAL_HEAD_UNITS_MUST_BE_FINITE/,
  );
  assert.throws(
    () => buildCraniofacialConstruction({ headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 120, cranialPitchDeg: 0 }),
    /CRANIOFACIAL_CRANIAL_ORIENTATION_OUT_OF_RANGE/,
  );
});

function rotateSyntheticFacePose(
  landmarks: ReturnType<typeof createSyntheticMediaPipeFaceLandmarks>,
  imageWidth: number,
  imageHeight: number,
  pose: { yawDeg: number; pitchDeg: number; rollDeg: number },
) {
  const eyeIndices = [33, 133, 362, 263] as const;
  const center = eyeIndices.reduce((acc, index) => {
    const point = landmarks[index]!;
    acc[0] += point.x * imageWidth / eyeIndices.length;
    acc[1] += point.y * imageHeight / eyeIndices.length;
    acc[2] += point.z * imageWidth / eyeIndices.length;
    return acc;
  }, [0, 0, 0]);
  const yaw = pose.yawDeg * Math.PI / 180;
  const pitch = pose.pitchDeg * Math.PI / 180;
  const roll = pose.rollDeg * Math.PI / 180;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  return landmarks.map((point) => {
    const dx = point.x * imageWidth - center[0]!;
    const dy = point.y * imageHeight - center[1]!;
    const dz = point.z * imageWidth - center[2]!;
    // Apply camera-space R = Ry(yaw) · Rx(pitch) · Rz(roll).
    const rx = dx * cr - dy * sr;
    const ry = dx * sr + dy * cr;
    const rz = dz;
    const px = rx;
    const py = ry * cp - rz * sp;
    const pz = ry * sp + rz * cp;
    const qx = px * cy + pz * sy;
    const qy = py;
    const qz = -px * sy + pz * cy;
    return {
      ...point,
      x: (center[0]! + qx) / imageWidth,
      y: (center[1]! + qy) / imageHeight,
      z: (center[2]! + qz) / imageWidth,
    };
  });
}

function createSyntheticMediaPipeFaceLandmarks(count = 478) {
  const points = Array.from({ length: count }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const set = (index: number, x: number, y: number, z = 0) => { points[index] = { x, y, z }; };
  set(234, 0.30, 0.48); set(454, 0.70, 0.48);
  set(33, 0.42, 0.38); set(133, 0.46, 0.38);
  set(362, 0.54, 0.38); set(263, 0.58, 0.38);
  set(9, 0.50, 0.405, -0.005);
  set(6, 0.50, 0.425, -0.025); set(4, 0.50, 0.48, -0.06);
  set(61, 0.45, 0.53, -0.015); set(291, 0.55, 0.53, -0.015);
  set(13, 0.50, 0.522, -0.02); set(14, 0.50, 0.545, -0.015);
  set(152, 0.50, 0.61, 0.005);
  set(172, 0.37, 0.55, 0); set(397, 0.63, 0.55, 0);
  return points;
}

test('parses consented single-face MediaPipe JSON without retaining source objects', () => {
  const sourceLandmarks = createSyntheticMediaPipeFaceLandmarks(478);
  const parsed = parseMediaPipeFaceReferenceInput({
    landmarks: sourceLandmarks,
    imageWidth: 1000,
    imageHeight: 1000,
    mirrored: true,
  });
  assert.equal(parsed.landmarks.length, 478);
  assert.equal(parsed.imageWidth, 1000);
  assert.equal(parsed.mirrored, true);
  assert.notEqual(parsed.landmarks, sourceLandmarks);
  assert.notEqual(parsed.landmarks[0], sourceLandmarks[0]);

  const faceLandmarkerEnvelope = parseMediaPipeFaceReferenceInput({
    faceLandmarks: [sourceLandmarks],
    imageWidth: 1280,
    imageHeight: 720,
  });
  assert.equal(faceLandmarkerEnvelope.landmarks.length, 478);
  assert.equal(faceLandmarkerEnvelope.imageWidth, 1280);
  assert.equal(faceLandmarkerEnvelope.imageHeight, 720);

  const inheritedEnvelope = Object.assign(Object.create({ inherited: true }), {
    landmarks: sourceLandmarks,
    imageWidth: 1000,
    imageHeight: 1000,
  });
  assert.throws(
    () => parseMediaPipeFaceReferenceInput(inheritedEnvelope),
    /CRANIOFACIAL_MEDIAPIPE_LANDMARK_COUNT_INVALID/,
  );

  assert.throws(() => parseMediaPipeFaceReferenceInput({
    faceLandmarks: [sourceLandmarks, sourceLandmarks],
    imageWidth: 1000,
    imageHeight: 1000,
  }), /CRANIOFACIAL_MEDIAPIPE_SINGLE_FACE_REQUIRED/);
  assert.throws(() => parseMediaPipeFaceReferenceInput({
    landmarks: createSyntheticMediaPipeFaceLandmarks(467),
    imageWidth: 1000,
    imageHeight: 1000,
  }), /CRANIOFACIAL_MEDIAPIPE_LANDMARK_COUNT_INVALID/);
  assert.throws(() => parseMediaPipeFaceReferenceInput({
    landmarks: sourceLandmarks.map((point, index) => index === 2 ? { ...point, x: Number.NaN } : point),
    imageWidth: 1000,
    imageHeight: 1000,
  }), /CRANIOFACIAL_MEDIAPIPE_LANDMARK_VALUE_INVALID/);
});

test('fits opt-in MediaPipe 468/478 facial landmarks into bounded procedural craniofacial masses', () => {
  const base = buildCraniofacialConstruction({
    headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0,
  });
  const referenceFace = {
    landmarks: createSyntheticMediaPipeFaceLandmarks(),
    imageWidth: 1000,
    imageHeight: 1000,
  };
  const fitted = buildCraniofacialConstruction({
    headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0,
    referenceFace,
  });
  assert.equal(fitted.referenceFit?.provider, 'mediapipe-face-landmarker');
  assert.equal(fitted.referenceFit?.sourceLandmarkCount, 478);
  assert.equal(fitted.referenceFit?.fittedLandmarkCount, 15);
  assert.equal(fitted.referenceFit?.canonicalFaceWidth, 0.29);
  assert.equal(fitted.referenceFit?.referenceRollDeg, 0);

  const rollDeg = 25;
  const rollRad = rollDeg * Math.PI / 180;
  const centerX = 0.5, centerY = 0.48;
  const rolledLandmarks = referenceFace.landmarks.map((point) => {
    const dx = point.x - centerX;
    const dy = point.y - centerY;
    return {
      ...point,
      x: centerX + dx * Math.cos(rollRad) - dy * Math.sin(rollRad),
      y: centerY + dx * Math.sin(rollRad) + dy * Math.cos(rollRad),
    };
  });
  const rollCorrected = buildCraniofacialConstruction({
    headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0,
    referenceFace: { ...referenceFace, landmarks: rolledLandmarks },
  });
  assert.equal(rollCorrected.referenceFit?.referenceRollDeg, 25);
  assert.equal(fitted.landmarks.length, base.landmarks.length);
  const baseNose = base.landmarks.find((item) => item.name === 'nose-tip')!.position;
  const fittedNose = fitted.landmarks.find((item) => item.name === 'nose-tip')!.position;
  const correctedNose = rollCorrected.landmarks.find((item) => item.name === 'nose-tip')!.position;
  assert.ok(correctedNose.every((value, index) => Math.abs(value - fittedNose[index]!) < 1e-6),
    'in-plane roll compensation must preserve the canonical nose position');

  const posedReference = {
    ...referenceFace,
    landmarks: rotateSyntheticFacePose(referenceFace.landmarks, 1000, 1000, {
      yawDeg: 28,
      pitchDeg: -17,
      rollDeg: 21,
    }),
  };
  const poseCompensated = buildCraniofacialConstruction({
    headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0,
    referenceFace: posedReference,
  });
  assert.ok(Math.abs(poseCompensated.referenceFit!.referenceYawDeg) > 20,
    '3D face basis should retain measurable reference yaw provenance');
  assert.ok(Math.abs(poseCompensated.referenceFit!.referencePitchDeg) > 10,
    '3D face basis should retain measurable reference pitch provenance');
  for (const name of ['left-eye-center', 'right-eye-center', 'nose-bridge', 'nose-tip', 'mouth-center', 'chin']) {
    const canonicalPoint = fitted.landmarks.find((landmark) => landmark.name === name)!.position;
    const compensatedPoint = poseCompensated.landmarks.find((landmark) => landmark.name === name)!.position;
    assert.ok(compensatedPoint.every((value, index) => Math.abs(value - canonicalPoint[index]!) < 1e-5),
      'yaw/pitch/roll compensation must preserve canonical ' + name);
  }
  assert.notDeepEqual(fittedNose, baseNose, 'reference geometry must alter the procedural nose landmark');
  const baseNoseMass = base.masses.find((item) => item.name === 'nose-tip')!;
  const fittedNoseMass = fitted.masses.find((item) => item.name === 'nose-tip')!;
  assert.notDeepEqual(
    [fittedNoseMass.x, fittedNoseMass.y, fittedNoseMass.z],
    [baseNoseMass.x, baseNoseMass.y, baseNoseMass.z],
    'reference fitting must reach the existing isosurface mass owner',
  );
  assert.ok(fitted.masses.every((mass) => [mass.x, mass.y, mass.z, mass.strength].every(Number.isFinite)));
  assert.ok(fitted.landmarks.every((landmark) => landmark.position.every(Number.isFinite)));
  assert.ok(fitted.limitations.some((item) => item.includes('raw landmarks and source images are not retained')));

  const mirrored = buildCraniofacialConstruction({
    headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0,
    referenceFace: {
      ...referenceFace,
      landmarks: referenceFace.landmarks.map((point) => ({ ...point, x: 1 - point.x })),
      mirrored: true,
    },
  });
  assert.equal(mirrored.referenceFit?.mirrored, true);
  const mirrorInvariantLandmarkNames = ['left-eye-center', 'right-eye-center', 'nose-bridge', 'nose-tip', 'mouth-center', 'chin'];
  for (const name of mirrorInvariantLandmarkNames) {
    const expected = fitted.landmarks.find((item) => item.name === name)!.position;
    const actual = mirrored.landmarks.find((item) => item.name === name)!.position;
    assert.ok(actual.every((value, index) => Math.abs(value - expected[index]!) < 1e-6),
      `mirrored reference must preserve canonical landmark ${name}`);
  }

  const legacy468 = buildCraniofacialConstruction({
    headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0,
    referenceFace: { ...referenceFace, landmarks: createSyntheticMediaPipeFaceLandmarks(468) },
  });
  assert.equal(legacy468.referenceFit?.sourceLandmarkCount, 468);

  assert.throws(
    () => buildCraniofacialConstruction({
      headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0,
      referenceFace: { ...referenceFace, landmarks: createSyntheticMediaPipeFaceLandmarks(467) },
    }),
    /CRANIOFACIAL_MEDIAPIPE_LANDMARK_COUNT_INVALID/,
  );
  assert.throws(
    () => buildCraniofacialConstruction({
      headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0,
      referenceFace: { ...referenceFace, imageWidth: 8 },
    }),
    /CRANIOFACIAL_MEDIAPIPE_IMAGE_DIMENSIONS_INVALID/,
  );
  assert.throws(
    () => buildCraniofacialConstruction({
      headUnits: 7.5, jawWedgeRatio: 0.72, cranialYawDeg: 0, cranialPitchDeg: 0,
      referenceFace: {
        ...referenceFace,
        landmarks: referenceFace.landmarks.map((point, index) => index === 1 ? { ...point, z: Number.NaN } : point),
      },
    }),
    /CRANIOFACIAL_MEDIAPIPE_LANDMARK_VALUE_INVALID/,
  );
});

test('Humanoid generator accepts reference face fitting, exports it to GLB, and omits raw MediaPipe landmarks', async () => {
  const asset = generateHumanoidAsset({
    prompt: 'Photorealistic game hero',
    seed: 842,
    qualityTier: 'mobile',
    artStyle: 'realistic',
    faceLandmarkReference: {
      landmarks: createSyntheticMediaPipeFaceLandmarks(),
      imageWidth: 1000,
      imageHeight: 1000,
    },
  });
  const construction = asset.root.userData.craniofacialConstruction as {
    referenceFit?: { provider?: string; sourceLandmarkCount?: number };
    landmarks?: unknown[];
  };
  assert.equal(construction.referenceFit?.provider, 'mediapipe-face-landmarker');
  assert.equal(construction.referenceFit?.sourceLandmarkCount, 478);
  assert.equal('landmarks' in (construction.referenceFit as object), false);
  assert.equal('faceLandmarkReference' in asset.root.userData, false);
  const bytes = await exportHumanoidGlb(asset, { includeDirectionalCameras: true });
  assert.equal(preflightGltf(bytes).ok, true, 'reference-fitted humanoid must keep the existing GLB import contract');
  const glb = readGlbJson(bytes);
  const nodes = Array.isArray(glb.nodes) ? glb.nodes as Array<Record<string, unknown>> : [];
  const nodeExtras = nodes.map((node) => node.extras).filter(Boolean);
  assert.ok(nodeExtras.length > 0);
  assert.ok(
    !nodeExtras.some((extra) => JSON.stringify(extra).includes('faceLandmarkReference')),
    'raw reference input must not be serialized as an extra',
  );
  asset.dispose();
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
  const glbJson = readGlbJson(bytes);
  assert.equal(Array.isArray(glbJson.cameras) ? glbJson.cameras.length : 0, 0, 'default GLB export must remain camera-free');
  assert.ok(asset.bones.get('Head')!.quaternion.angleTo(beforeExportPose) < 1e-6, 'export must preserve the live preview pose');
  const official = await validateBytes(bytes, { uri: 'mungil-humanoid.glb', format: 'glb', writeTimestamp: false, maxIssues: 0 });
  assert.equal(official.issues.numErrors, 0, JSON.stringify(official.issues.messages));
  const report = preflightGltf(bytes);
  assert.equal(report.ok, true);
  assert.equal(report.format, 'glb');
  assert.ok(report.stats.estimatedTriangles > 1000);
  asset.dispose();
});

test('exports eight directional camera nodes in a validated GLB without changing the default export contract', async () => {
  const asset = generateHumanoidAsset({ prompt: 'Playable humanoid turnaround', seed: 823, qualityTier: 'mobile', artStyle: 'stylized' });
  const bytes = await exportHumanoidGlb(asset, {
    includeDirectionalCameras: true,
    cameraOptions: { projection: 'perspective', aspectRatio: 16 / 9, cameraOrbitAzimuthDeg: 12, cameraOrbitMode: 'per-direction', elevationDeg: 25 },
  });
  const official = await validateBytes(bytes, { uri: 'mungil-humanoid-directional-cameras.glb', format: 'glb', writeTimestamp: false, maxIssues: 0 });
  assert.equal(official.issues.numErrors, 0, JSON.stringify(official.issues.messages));
  const parsed = await new GLTFLoader().parseAsync(toArrayBuffer(bytes), '');
  const cameras: THREE.Camera[] = [];
  parsed.scene.traverse((object) => { if ((object as THREE.Camera).isCamera) cameras.push(object as THREE.Camera); });
  assert.equal(cameras.length, 8);
  assert.deepEqual(
    cameras.map((camera) => camera.userData.direction).sort(),
    ['back', 'back-left', 'back-right', 'front', 'front-left', 'front-right', 'left', 'right'].sort(),
  );
  assert.ok(cameras.every((camera) => camera instanceof THREE.PerspectiveCamera));
  assert.ok(cameras.every((camera) => camera.matrixWorld.elements.every(Number.isFinite)));
  const expectedYaw: Record<string, number> = {
    front: 0, 'front-right': 45, right: 90, 'back-right': 135,
    back: 180, 'back-left': 225, left: 270, 'front-left': 315,
  };
  for (const camera of cameras) {
    assert.equal(camera.userData.subjectFacingYawDeg, expectedYaw[camera.userData.direction]);
    assert.equal(camera.userData.cameraOrbitAzimuthDeg, (12 + expectedYaw[camera.userData.direction]) % 360);
    assert.equal(camera.userData.cameraOrbitMode, 'per-direction');
    assert.equal(camera.userData.elevationDeg, 25);
    assert.equal(camera.userData.projection, 'perspective');
  }
  assert.equal(new Set(cameras.map((camera) => camera.position.toArray().join(','))).size, 8, 'per-direction mode must create eight distinct camera positions');
  assert.equal(asset.mesh.children.filter((child) => (child as THREE.Camera).isCamera).length, 0, 'temporary export cameras must be detached');
  disposeThreeTree(parsed.scene);

  const orthographicBytes = await exportHumanoidGlb(asset, {
    includeDirectionalCameras: true,
    cameraOptions: { projection: 'orthographic', aspectRatio: 1, cameraOrbitAzimuthDeg: 0, elevationDeg: 10 },
  });
  const orthographicOfficial = await validateBytes(orthographicBytes, {
    uri: 'mungil-humanoid-directional-orthographic.glb',
    format: 'glb',
    writeTimestamp: false,
    maxIssues: 0,
  });
  assert.equal(orthographicOfficial.issues.numErrors, 0, JSON.stringify(orthographicOfficial.issues.messages));
  const orthographicParsed = await new GLTFLoader().parseAsync(toArrayBuffer(orthographicBytes), '');
  const orthographicCameras: THREE.Camera[] = [];
  orthographicParsed.scene.traverse((object) => {
    if ((object as THREE.Camera).isCamera) orthographicCameras.push(object as THREE.Camera);
  });
  assert.equal(orthographicCameras.length, 8);
  assert.ok(orthographicCameras.every((camera) => camera instanceof THREE.OrthographicCamera));
  assert.ok(orthographicCameras.every((camera) => camera.userData.projection === 'orthographic'));
  assert.ok(orthographicCameras.every((camera) => camera.matrixWorld.elements.every(Number.isFinite)));
  assert.equal(asset.mesh.children.filter((child) => (child as THREE.Camera).isCamera).length, 0);
  disposeThreeTree(orthographicParsed.scene);
  asset.dispose();
});

test('renders and byte-verifies eight directional PNG artifacts while restoring renderer and subject state', async () => {
  const asset = generateHumanoidAsset({ prompt: 'Directional sprite test guardian', seed: 901, qualityTier: 'mobile', artStyle: 'realistic' });
  const scene = new THREE.Scene();
  scene.add(asset.root);
  const originalQuaternion = asset.root.quaternion.clone().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.17);
  asset.root.quaternion.copy(originalQuaternion);
  const makePng = (pngWidth: number, pngHeight: number) => {
    const chunk = (name: string, data: Buffer) => {
      const typeAndData = Buffer.concat([Buffer.from(name, 'ascii'), data]);
      const result = Buffer.alloc(12 + data.length);
      result.writeUInt32BE(data.length, 0);
      typeAndData.copy(result, 4);
      result.writeUInt32BE(crc32(typeAndData), 8 + data.length);
      return result;
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(pngWidth, 0);
    ihdr.writeUInt32BE(pngHeight, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    const scanlines = Buffer.alloc((pngWidth * 4 + 1) * pngHeight);
    const compressed = deflateSync(scanlines);
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', ihdr),
      chunk('IDAT', compressed),
      chunk('IEND', Buffer.alloc(0)),
    ]);
  };
  const png = makePng(256, 256);
  let corruptDimensions = false;
  const canvas = {
    width: 320,
    height: 200,
    toBlob(callback: (blob: Blob | null) => void, type?: string) {
      const bytes = corruptDimensions ? makePng(64, 64) : canvas.width === 256 && canvas.height === 256 ? png : makePng(canvas.width, canvas.height);
      callback(new Blob([bytes], { type: type ?? 'image/png' }));
    },
  };
  let width = 320;
  let height = 200;
  let pixelRatio = 1.5;
  let activeViewport = new THREE.Vector4(11, 12, 300, 190);
  let activeScissor = new THREE.Vector4(3, 4, 80, 70);
  let activeScissorTest = true;
  const priorRenderTarget = { name: 'editor-preview-target' } as unknown as THREE.WebGLRenderTarget;
  let activeRenderTarget: THREE.WebGLRenderTarget | null = priorRenderTarget;
  const renderedCameras: THREE.Camera[] = [];
  const renderedLegPoses: number[][] = [];
  const renderedHandWorldPositions: number[][] = [];
  const renderedCameraBounds: string[] = [];
  const renderer = {
    domElement: canvas,
    getSize(target: THREE.Vector2) { return target.set(width, height); },
    getPixelRatio() { return pixelRatio; },
    setPixelRatio(value: number) { pixelRatio = value; },
    setSize(nextWidth: number, nextHeight: number) { width = nextWidth; height = nextHeight; canvas.width = nextWidth; canvas.height = nextHeight; },
    getViewport(target: THREE.Vector4) { return target.copy(activeViewport); },
    setViewport(x: number | THREE.Vector4, y?: number, viewportWidth?: number, viewportHeight?: number) {
      activeViewport = x instanceof THREE.Vector4 ? x.clone() : new THREE.Vector4(x, y ?? 0, viewportWidth ?? 0, viewportHeight ?? 0);
    },
    getScissor(target: THREE.Vector4) { return target.copy(activeScissor); },
    setScissor(x: number | THREE.Vector4, y?: number, scissorWidth?: number, scissorHeight?: number) {
      activeScissor = x instanceof THREE.Vector4 ? x.clone() : new THREE.Vector4(x, y ?? 0, scissorWidth ?? 0, scissorHeight ?? 0);
    },
    getScissorTest() { return activeScissorTest; },
    setScissorTest(enabled: boolean) { activeScissorTest = enabled; },
    getRenderTarget() { return activeRenderTarget; },
    setRenderTarget(target: THREE.WebGLRenderTarget | null) { activeRenderTarget = target; },
    render(_scene: THREE.Scene, camera: THREE.Camera) {
      assert.equal(activeRenderTarget, null, 'directional capture must render into the canvas framebuffer');
      assert.deepEqual(activeViewport.toArray(), [0, 0, width, height], 'capture must not inherit the editor viewport');
      assert.deepEqual(activeScissor.toArray(), [0, 0, width, height], 'capture must use full-canvas scissor bounds');
      assert.equal(activeScissorTest, false, 'capture must not inherit editor clipping');
      renderedCameras.push(camera);
      renderedLegPoses.push(asset.bones.get('LeftUpperLeg')!.quaternion.toArray());
      const leftHandWorld = new THREE.Vector3();
      asset.bones.get('LeftHand')!.getWorldPosition(leftHandWorld);
      renderedHandWorldPositions.push(leftHandWorld.toArray());
      renderedCameraBounds.push(JSON.stringify(camera.userData.worldBounds));
    },
  } as unknown as THREE.WebGLRenderer;

  const artifacts = await renderHumanoidDirectionalViews(asset, renderer, scene, {
    width: 256,
    height: 256,
    projection: 'orthographic',
    elevationDeg: 10,
    cameraOrbitMode: 'fixed',
  });
  assert.equal(artifacts.length, 8);
  assert.deepEqual(artifacts.map((item) => item.direction), [
    'front', 'front-right', 'right', 'back-right', 'back', 'back-left', 'left', 'front-left',
  ]);
  assert.equal(new Set(artifacts.map((item) => item.sha256)).size, 1, 'same fixture bytes must produce the same verified digest');
  assert.ok(artifacts.every((item) => item.byteLength === png.byteLength && item.mimeType === 'image/png'));
  assert.equal(renderedCameras.length, 8);
  assert.equal(renderedHandWorldPositions.length, 8);
  assert.equal(
    new Set(renderedHandWorldPositions.slice(0, 8).map((position) => position.map((value) => value.toFixed(5)).join(','))).size,
    8,
    'each direction must rotate real asymmetric rig geometry, not only change its direction label',
  );
  assert.ok(renderedCameras.every((camera) => camera instanceof THREE.OrthographicCamera));
  assert.ok(renderedCameras.every((camera) => camera.matrixWorld.elements.every(Number.isFinite)));
  assert.ok(asset.root.quaternion.toArray().every((value, index) => Math.abs(value - originalQuaternion.toArray()[index]!) < 1e-12), 'subject orientation must be restored');
  assert.equal(width, 320);
  assert.equal(height, 200);
  assert.equal(pixelRatio, 1.5);
  assert.equal(activeRenderTarget, priorRenderTarget, 'the editor render target must be restored');
  assert.deepEqual(activeViewport.toArray(), [11, 12, 300, 190], 'the editor viewport must be restored');
  assert.deepEqual(activeScissor.toArray(), [3, 4, 80, 70], 'the editor scissor rectangle must be restored');
  assert.equal(activeScissorTest, true, 'the editor scissor test must be restored');
  assert.equal(scene.children.filter((child) => (child as THREE.Camera).isCamera).length, 0, 'temporary cameras must be removed');

  const perspectiveArtifacts = await renderHumanoidDirectionalViews(asset, renderer, scene, {
    width: 128,
    height: 64,
    projection: 'perspective',
    verticalFovDeg: 45,
    cameraOrbitMode: 'per-direction',
    elevationDeg: 25,
  });
  assert.equal(perspectiveArtifacts.length, 8);
  assert.ok(perspectiveArtifacts.every((item) => item.projection === 'perspective'));
  assert.ok(renderedCameras.slice(8).every((camera) => camera instanceof THREE.PerspectiveCamera));
  assert.ok(renderedCameras.slice(8).every((camera) => Math.abs((camera as unknown as THREE.PerspectiveCamera).aspect - 2) < 1e-9));
  assert.ok(asset.root.quaternion.toArray().every((value, index) => Math.abs(value - originalQuaternion.toArray()[index]!) < 1e-12));
  assert.equal(scene.children.filter((child) => (child as THREE.Camera).isCamera).length, 0);

  const coverageRenderStart = renderedCameras.length;
  const coverageArtifacts = await renderHumanoidCameraCoverageViews(asset, renderer, scene, {
    width: 256,
    height: 256,
    mimeType: 'image/png',
    elevationsDeg: [10, 25, 45],
    projections: ['orthographic', 'perspective'],
    cameraOrbitModes: ['fixed', 'per-direction'],
    framingPadding: 1.28,
    maxBytesPerView: 512 * 1024,
    maxTotalBytes: 8 * 1024 * 1024,
  });
  assert.equal(coverageArtifacts.length, 96, 'default camera coverage must render all 8×3×2×2 views');
  assert.equal(new Set(coverageArtifacts.map((item) => item.coverageId)).size, 96);
  assert.equal(new Set(coverageArtifacts.map((item) => item.artifactId)).size, 96);
  assert.equal(renderedCameras.length - coverageRenderStart, 96, 'every camera descriptor must render one image');
  assert.deepEqual([...new Set(coverageArtifacts.map((item) => item.elevationDeg))], [10, 25, 45]);
  assert.equal(coverageArtifacts.filter((item) => item.projection === 'orthographic').length, 48);
  assert.equal(coverageArtifacts.filter((item) => item.projection === 'perspective').length, 48);
  assert.equal(coverageArtifacts.filter((item) => item.cameraOrbitMode === 'fixed').length, 48);
  assert.equal(coverageArtifacts.filter((item) => item.cameraOrbitMode === 'per-direction').length, 48);
  for (const artifact of coverageArtifacts) {
    assert.equal(artifact.width, 256);
    assert.equal(artifact.height, 256);
    assert.equal(artifact.mimeType, 'image/png');
    assert.equal(artifact.sha256.length, 64);
    assert.ok(artifact.byteLength > 16 && artifact.byteLength <= 512 * 1024);
    const camera: THREE.Camera = renderedCameras[coverageRenderStart + coverageArtifacts.indexOf(artifact)]!;
    assert.equal(camera.userData.direction, artifact.direction);
    assert.equal(camera.userData.elevationDeg, artifact.elevationDeg);
    assert.equal(camera.userData.projection, artifact.projection);
    assert.equal(camera.userData.cameraOrbitMode, artifact.cameraOrbitMode);
    assert.equal(camera.userData.cameraOrbitAzimuthDeg, artifact.cameraOrbitAzimuthDeg);
  }
  assert.ok(coverageArtifacts.some((item) => item.projection === 'perspective' && item.cameraOrbitMode === 'per-direction' && item.elevationDeg === 45));
  assert.ok(asset.root.quaternion.toArray().every((value, index) => Math.abs(value - originalQuaternion.toArray()[index]!) < 1e-12),
    'full camera coverage must restore the original subject pose');
  assert.equal(scene.children.filter((child) => (child as THREE.Camera).isCamera).length, 0,
    'all 96 temporary cameras must be removed after coverage rendering');
  assert.equal(width, 320);
  assert.equal(height, 200);
  assert.equal(pixelRatio, 1.5);
  assert.equal(activeRenderTarget, priorRenderTarget);
  assert.equal(activeScissorTest, true);

  await assert.rejects(
    renderHumanoidCameraCoverageViews(asset, renderer, scene, {
      width: 256,
      height: 256,
      elevationsDeg: [10],
      projections: ['orthographic'],
      cameraOrbitModes: ['fixed'],
      maxBytesPerView: 1024,
      maxTotalBytes: 1024,
    }),
    /HUMANOID_DIRECTIONAL_TOTAL_BYTE_BUDGET_EXCEEDED/,
    'coverage rendering must stop when the cumulative output exceeds its byte budget',
  );
  assert.equal(scene.children.filter((child) => (child as THREE.Camera).isCamera).length, 0,
    'cameras must be removed after a budget-limited coverage failure');
  assert.equal(width, 320, 'renderer width must be restored after budget failure');
  assert.equal(height, 200, 'renderer height must be restored after budget failure');
  assert.equal(pixelRatio, 1.5, 'renderer pixel ratio must be restored after budget failure');
  assert.equal(activeRenderTarget, priorRenderTarget, 'render target must be restored after budget failure');
  assert.deepEqual(activeViewport.toArray(), [11, 12, 300, 190]);
  assert.deepEqual(activeScissor.toArray(), [3, 4, 80, 70]);
  assert.equal(activeScissorTest, true);

  const previousMeshBoundsReference = asset.mesh.boundingBox;
  const previousMeshSphereReference = asset.mesh.boundingSphere;
  const previousMeshBounds = previousMeshBoundsReference?.clone() ?? null;
  const previousMeshSphere = previousMeshSphereReference?.clone() ?? null;
  const previousBonePose = asset.skeleton.bones.map((bone) => ({
    position: bone.position.toArray(),
    quaternion: bone.quaternion.toArray(),
    scale: bone.scale.toArray(),
  }));
  const assertBonePoseRestored = (context: string) => {
    assert.equal(asset.skeleton.bones.length, previousBonePose.length, context);
    asset.skeleton.bones.forEach((bone, index) => {
      const previous = previousBonePose[index]!;
      assert.deepEqual(bone.position.toArray(), previous.position, context + ': position ' + bone.name);
      assert.deepEqual(bone.quaternion.toArray(), previous.quaternion, context + ': quaternion ' + bone.name);
      assert.deepEqual(bone.scale.toArray(), previous.scale, context + ': scale ' + bone.name);
    });
  };
  const leftLeg = asset.bones.get('LeftUpperLeg')!;
  const leftLegBeforeAnimation = leftLeg.quaternion.clone();
  const animationRenderStart = renderedLegPoses.length;
  const animationBoundsStart = renderedCameraBounds.length;
  const animationArtifacts = await renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
    clipNames: ['Walk'],
    frameCount: 2,
    loop: true,
    width: 128,
    height: 128,
    projection: 'orthographic',
    cameraOrbitMode: 'fixed',
    elevationDeg: 10,
    maxBytesPerView: 2 * 1024 * 1024,
    maxTotalBytes: 4 * 1024 * 1024,
  });
  assert.equal(animationArtifacts.length, 16);
  assert.deepEqual([...new Set(animationArtifacts.map((item) => item.frameIndex))], [0, 1]);
  assert.deepEqual([...new Set(animationArtifacts.map((item) => item.direction))], [
    'front', 'front-right', 'right', 'back-right', 'back', 'back-left', 'left', 'front-left',
  ]);
  assert.ok(animationArtifacts.every((item) => item.animationName === 'Walk' && item.frameCount === 2 && item.looped));
  assert.deepEqual([...new Set(animationArtifacts.map((item) => item.sampleTimeSec))], [0, 0.5]);
  assert.equal(new Set(animationArtifacts.map((item) => item.artifactId)).size, 16);
  assert.ok(animationArtifacts.every((item) => item.sha256.length === 64 && item.byteLength > 0));
  const identityCheck = await verifyHumanoidDirectionalConsistency(asset, animationArtifacts.slice(0, 8));
  assert.equal(identityCheck.valid, true, identityCheck.issues.join(','));
  assert.match(identityCheck.identityFingerprint, /^[a-f0-9]{64}$/);
  assert.ok(animationArtifacts.every((item) => item.identityFingerprint === identityCheck.identityFingerprint));
  assert.ok(animationArtifacts.every((item) => /^[a-f0-9]{64}$/.test(item.lightingFingerprint ?? '')));
  const tamperedDirection = { ...animationArtifacts[0]!, bytes: new Uint8Array(animationArtifacts[0]!.bytes) };
  tamperedDirection.bytes[0] ^= 0xff;
  const tamperedCheck = await verifyHumanoidDirectionalConsistency(asset, [tamperedDirection, ...animationArtifacts.slice(1, 8)]);
  assert.equal(tamperedCheck.valid, false);
  assert.ok(tamperedCheck.issues.includes('ARTIFACT_HASH_MISMATCH:front'));

  const animationBounds = renderedCameraBounds.slice(animationBoundsStart, animationBoundsStart + 16);
  assert.equal(animationBounds.length, 16);
  assert.equal(new Set(animationBounds).size, 1, 'all directions and timestamps must share one deformation-aware world framing box');
  const sharedBoundsData = JSON.parse(animationBounds[0]!) as { min: number[]; max: number[] };
  const sharedBounds = new THREE.Box3(
    new THREE.Vector3().fromArray(sharedBoundsData.min),
    new THREE.Vector3().fromArray(sharedBoundsData.max),
  );
  const handDetailBounds = new THREE.Box3().setFromObject(
    asset.bones.get('LeftHand')!.getObjectByName('HandDigits_Left')!,
  );
  const footDetailBounds = new THREE.Box3().setFromObject(
    asset.bones.get('RightToes')!.getObjectByName('FootDigits_Right')!,
  );
  assert.ok(sharedBounds.containsBox(handDetailBounds),
    'shared animation framing must include bone-parented finger meshes');
  assert.ok(sharedBounds.containsBox(footDetailBounds),
    'shared animation framing must include bone-parented toe meshes');
  const oneShotArtifacts = await renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
    clipNames: ['Attack'],
    frameCount: 2,
    loop: false,
    width: 128,
    height: 128,
    projection: 'orthographic',
    cameraOrbitMode: 'fixed',
    elevationDeg: 10,
    maxBytesPerView: 2 * 1024 * 1024,
    maxTotalBytes: 4 * 1024 * 1024,
  });
  assert.equal(oneShotArtifacts.length, 16);
  assert.deepEqual([...new Set(oneShotArtifacts.map((item) => item.sampleTimeSec))], [0, 0.72]);
  assert.ok(oneShotArtifacts.every((item) => !item.looped));
  assert.ok(oneShotArtifacts.every((item) => item.animationName === 'Attack' && item.frameCount === 2));

  const multiClipArtifacts = await renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
    clipNames: ['Walk', 'Attack'],
    frameCount: 2,
    loop: true,
    loopByClip: { Walk: true, Attack: false },
    width: 64,
    height: 64,
    projection: 'orthographic',
    cameraOrbitMode: 'fixed',
    elevationDeg: 10,
    maxBytesPerView: 2 * 1024 * 1024,
    maxTotalBytes: 4 * 1024 * 1024,
  });
  assert.equal(multiClipArtifacts.length, 32);
  assert.deepEqual([...new Set(multiClipArtifacts.map((item) => item.animationName))], ['Walk', 'Attack']);
  assert.ok(multiClipArtifacts.filter((item) => item.animationName === 'Walk').every((item) => item.looped));
  assert.ok(multiClipArtifacts.filter((item) => item.animationName === 'Attack').every((item) => !item.looped));
  assert.deepEqual([...new Set(multiClipArtifacts.filter((item) => item.animationName === 'Walk').map((item) => item.sampleTimeSec))], [0, 0.5]);
  assert.deepEqual([...new Set(multiClipArtifacts.filter((item) => item.animationName === 'Attack').map((item) => item.sampleTimeSec))], [0, 0.72]);
  assert.equal(new Set(multiClipArtifacts.map((item) => item.artifactId)).size, 32);
  assert.equal(new Set(renderedCameraBounds.slice(-32)).size, 1,
    'selected clips must share a stable framing box across all sampled poses and directions');
  assert.deepEqual(asset.mesh.boundingBox?.min.toArray() ?? null, previousMeshBounds?.min.toArray() ?? null,
    'the pre-export skinned-mesh bounding box cache must be restored');
  assert.deepEqual(asset.mesh.boundingBox?.max.toArray() ?? null, previousMeshBounds?.max.toArray() ?? null);
  assert.deepEqual(asset.mesh.boundingSphere?.center.toArray() ?? null, previousMeshSphere?.center.toArray() ?? null);
  assert.equal(asset.mesh.boundingSphere?.radius ?? null, previousMeshSphere?.radius ?? null);
  assert.strictEqual(asset.mesh.boundingBox, previousMeshBoundsReference, 'the previous bounding box cache object must be preserved');
  assert.strictEqual(asset.mesh.boundingSphere, previousMeshSphereReference, 'the previous bounding sphere cache object must be preserved');
  assertBonePoseRestored('all bone transforms must be restored after successful multi-clip export');

  const firstFramePose = renderedLegPoses[animationRenderStart]!;
  const secondFramePose = renderedLegPoses[animationRenderStart + 8]!;
  assert.ok(firstFramePose.some((value, index) => Math.abs(value - secondFramePose[index]!) > 1e-4),
    'different Walk frame times must render different skeletal poses');
  assert.ok(leftLeg.quaternion.toArray().every((value, index) => Math.abs(value - leftLegBeforeAnimation.toArray()[index]!) < 1e-12),
    'the original skeletal pose must be restored after animation sprite rendering');
  assert.equal(scene.children.filter((child) => (child as THREE.Camera).isCamera).length, 0);

  await assert.rejects(
    renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
      clipNames: [],
      frameCount: 2,
      width: 128,
      height: 128,
      maxBytesPerView: 2 * 1024 * 1024,
      maxTotalBytes: 4 * 1024 * 1024,
    }),
    { message: 'HUMANOID_ANIMATION_CLIP_SELECTION_INVALID' },
  );
  await assert.rejects(
    renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
      clipNames: ['MissingClip'],
      frameCount: 2,
      width: 128,
      height: 128,
      maxBytesPerView: 2 * 1024 * 1024,
      maxTotalBytes: 4 * 1024 * 1024,
    }),
    /HUMANOID_ANIMATION_CLIP_NOT_FOUND_OR_AMBIGUOUS/,
  );
  await assert.rejects(
    renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
      clipNames: ['Walk'],
      frameCount: 9,
      width: 128,
      height: 128,
      maxBytesPerView: 2 * 1024 * 1024,
      maxTotalBytes: 4 * 1024 * 1024,
    }),
    { message: 'HUMANOID_ANIMATION_FRAME_COUNT_OUT_OF_RANGE' },
  );

  await assert.rejects(
    renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
      clipNames: ['Walk'],
      frameCount: 2,
      loopByClip: { Attack: false },
      width: 128,
      height: 128,
      maxBytesPerView: 2 * 1024 * 1024,
      maxTotalBytes: 4 * 1024 * 1024,
    }),
    { message: 'HUMANOID_ANIMATION_LOOP_FLAG_INVALID' },
  );
  await assert.rejects(
    renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
      clipNames: ['Walk'],
      frameCount: 2,
      loopByClip: { Walk: 'yes' as unknown as boolean },
      width: 128,
      height: 128,
      maxBytesPerView: 2 * 1024 * 1024,
      maxTotalBytes: 4 * 1024 * 1024,
    }),
    { message: 'HUMANOID_ANIMATION_LOOP_FLAG_INVALID' },
  );

  const legBeforeFailedAnimation = leftLeg.quaternion.clone();
  corruptDimensions = true;
  await assert.rejects(
    renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
      clipNames: ['Walk'],
      frameCount: 2,
      width: 128,
      height: 128,
      maxBytesPerView: 2 * 1024 * 1024,
      maxTotalBytes: 4 * 1024 * 1024,
    }),
    /HUMANOID_DIRECTIONAL_ARTIFACT_DIMENSIONS_MISMATCH/,
  );
  corruptDimensions = false;
  assert.ok(leftLeg.quaternion.toArray().every((value, index) => Math.abs(value - legBeforeFailedAnimation.toArray()[index]!) < 1e-12),
    'skeletal pose must be restored when animated frame verification fails');
  assert.deepEqual(asset.mesh.boundingBox?.min.toArray() ?? null, previousMeshBounds?.min.toArray() ?? null);
  assert.deepEqual(asset.mesh.boundingBox?.max.toArray() ?? null, previousMeshBounds?.max.toArray() ?? null);
  assert.deepEqual(asset.mesh.boundingSphere?.center.toArray() ?? null, previousMeshSphere?.center.toArray() ?? null);
  assert.equal(asset.mesh.boundingSphere?.radius ?? null, previousMeshSphere?.radius ?? null);
  assert.strictEqual(asset.mesh.boundingBox, previousMeshBoundsReference, 'the previous bounding box cache object must survive failure');
  assert.strictEqual(asset.mesh.boundingSphere, previousMeshSphereReference, 'the previous bounding sphere cache object must survive failure');
  assertBonePoseRestored('all bone transforms must be restored after failed animation export');
  assert.equal(scene.children.filter((child) => (child as THREE.Camera).isCamera).length, 0);

  corruptDimensions = true;
  await assert.rejects(
    renderHumanoidDirectionalViews(asset, renderer, scene, {
      width: 128,
      height: 64,
      projection: 'orthographic',
      cameraOrbitMode: 'fixed',
    }),
    /HUMANOID_DIRECTIONAL_ARTIFACT_DIMENSIONS_MISMATCH/,
  );
  corruptDimensions = false;
  assert.equal(width, 320, 'renderer width must be restored after artifact verification failure');
  assert.equal(height, 200, 'renderer height must be restored after artifact verification failure');
  assert.equal(pixelRatio, 1.5, 'pixel ratio must be restored after artifact verification failure');
  assert.equal(activeRenderTarget, priorRenderTarget, 'render target must be restored after artifact verification failure');
  assert.deepEqual(activeViewport.toArray(), [11, 12, 300, 190], 'viewport must be restored after artifact verification failure');
  assert.deepEqual(activeScissor.toArray(), [3, 4, 80, 70], 'scissor must be restored after artifact verification failure');
  assert.equal(activeScissorTest, true, 'scissor test must be restored after artifact verification failure');
  assert.ok(asset.root.quaternion.toArray().every((value, index) => Math.abs(value - originalQuaternion.toArray()[index]!) < 1e-12));
  assert.equal(scene.children.filter((child) => (child as THREE.Camera).isCamera).length, 0, 'camera nodes must be removed after artifact verification failure');
  asset.dispose();
});

test('headless GLB export retains live PBR maps and declares omitted embedded maps', async () => {
  const asset = generateHumanoidAsset({
    prompt: 'Photorealistic guardian with realistic skin, leather and metal materials',
    seed: 7129,
    qualityTier: 'mobile',
    artStyle: 'semi_realistic',
  });
  const materials = Array.isArray(asset.mesh.material) ? asset.mesh.material : [asset.mesh.material];
  const snapshots = materials.map((material) => {
    const pbr = material as THREE.MeshStandardMaterial;
    return { map: pbr.map, normalMap: pbr.normalMap, roughnessMap: pbr.roughnessMap, metalnessMap: pbr.metalnessMap };
  });
  assert.ok(snapshots.some((snapshot) => snapshot.map !== null && snapshot.normalMap !== null));
  const bytes = await exportHumanoidGlb(asset, { includeDirectionalCameras: true });
  materials.forEach((material, index) => {
    const pbr = material as THREE.MeshStandardMaterial;
    assert.equal(pbr.map, snapshots[index]?.map, 'base-color DataTexture must be restored after export');
    assert.equal(pbr.normalMap, snapshots[index]?.normalMap, 'normal DataTexture must be restored after export');
    assert.equal(pbr.roughnessMap, snapshots[index]?.roughnessMap, 'roughness DataTexture must be restored after export');
    assert.equal(pbr.metalnessMap, snapshots[index]?.metalnessMap, 'metalness DataTexture must be restored after export');
  });
  if (typeof document === 'undefined') {
    const json = readGlbJson(bytes) as {
      nodes?: Array<{ mesh?: number; extras?: Record<string, unknown> }>;
    };
    const meshNode = (json.nodes ?? []).find((node) => typeof node.mesh === 'number');
    assert.equal(meshNode?.extras?.headlessTextureMapsOmitted, true);
  }
  asset.dispose();
});

test('builds eight deterministic facing poses with independent perspective and orthographic camera matrices', () => {
  const asset = generateHumanoidAsset({ prompt: 'Photorealistic playable humanoid turnaround', seed: 822, qualityTier: 'mobile', artStyle: 'realistic' });
  const expected = ['front', 'front-right', 'right', 'back-right', 'back', 'back-left', 'left', 'front-left'];
  const orthographic = buildHumanoidDirectionalCameraSet(asset, { projection: 'orthographic', elevationDeg: 25, cameraOrbitAzimuthDeg: 15 });
  const perspective = buildHumanoidDirectionalCameraSet(asset, { projection: 'perspective', elevationDeg: 45, cameraOrbitAzimuthDeg: 0, aspectRatio: 16 / 9, verticalFovDeg: 50 });
  assert.deepEqual(orthographic.map((view) => view.direction), expected);
  assert.deepEqual(orthographic.map((view) => view.subjectFacingYawDeg), [0, 45, 90, 135, 180, 225, 270, 315]);
  assert.equal(new Set(orthographic.map((view) => view.subjectRotation.toArray().join(','))).size, 8);
  assert.ok(orthographic.every((view) => view.camera instanceof THREE.OrthographicCamera));
  assert.ok(perspective.every((view) => view.camera instanceof THREE.PerspectiveCamera));
  assert.ok(orthographic.every((view) => view.camera.matrixWorld.elements.every(Number.isFinite)));
  assert.ok(perspective.every((view) => view.camera.projectionMatrix.elements.every(Number.isFinite)));
  assert.ok(perspective.every((view) => view.camera.userData.focalLengthMm === 50));
  assert.ok(perspective.every((view) => view.camera.userData.sensorHeightMm === 24));
  assert.ok(perspective.every((view) => Number(view.camera.userData.verticalFovDeg) > 1));
  assert.ok(orthographic.every((view) => view.cameraOrbitAzimuthDeg === 15 && view.cameraOrbitMode === 'fixed' && view.elevationDeg === 25));
  assert.ok(perspective.every((view) => view.cameraOrbitAzimuthDeg === 0 && view.cameraOrbitMode === 'fixed' && view.elevationDeg === 45));
  const orbitViews = buildHumanoidDirectionalCameraSet(asset, { projection: 'perspective', cameraOrbitAzimuthDeg: 10, cameraOrbitMode: 'per-direction' });
  assert.deepEqual(orbitViews.map((view) => view.cameraOrbitAzimuthDeg), [10, 55, 100, 145, 190, 235, 280, 325]);
  assert.equal(new Set(orbitViews.map((view) => view.camera.position.toArray().join(','))).size, 8);
  assert.throws(() => buildHumanoidDirectionalCameraSet(asset, { elevationDeg: 90 }), { message: 'HUMANOID_CAMERA_ELEVATION_OUT_OF_RANGE' });
  assert.throws(() => buildHumanoidDirectionalCameraSet(asset, { framingPadding: 0.5 }), { message: 'HUMANOID_CAMERA_FRAMING_PADDING_OUT_OF_RANGE' });
  asset.dispose();
});

test('builds the bounded 8-direction × elevation × projection × orbit camera coverage matrix', () => {
  const asset = generateHumanoidAsset({ prompt: 'Playable humanoid camera coverage', seed: 823, qualityTier: 'mobile', artStyle: 'realistic' });
  const coverage = buildHumanoidCameraCoverageSet(asset, { aspectRatio: 16 / 9 });
  assert.equal(coverage.length, 96);
  assert.equal(new Set(coverage.map((view) => view.coverageId)).size, 96);
  assert.equal(new Set(coverage.map((view) => view.camera.name)).size, 96);
  assert.deepEqual([...new Set(coverage.map((view) => view.elevationDeg))], [10, 25, 45]);
  assert.deepEqual([...new Set(coverage.map((view) => view.projection))], ['orthographic', 'perspective']);
  assert.deepEqual([...new Set(coverage.map((view) => view.cameraOrbitMode))], ['fixed', 'per-direction']);
  for (const view of coverage) {
    assert.ok(view.camera.matrixWorld.elements.every(Number.isFinite), view.coverageId);
    assert.ok(view.camera.projectionMatrix.elements.every(Number.isFinite), view.coverageId);
    assert.equal(view.camera.userData.coverageId, view.coverageId);
    assert.equal(view.camera.userData.direction, view.direction);
    assert.equal(view.camera.userData.elevationDeg, view.elevationDeg);
    assert.equal(view.camera.userData.projection, view.projection);
    assert.equal(view.camera.userData.cameraOrbitMode, view.cameraOrbitMode);
    assert.ok(view.coverageId.endsWith(':o' + view.cameraOrbitAzimuthDeg.toFixed(4)));
    if (view.projection === 'perspective') {
      assert.equal(view.camera.userData.focalLengthMm, 50);
      assert.equal(view.camera.userData.sensorHeightMm, 24);
    } else {
      assert.ok(Number(view.camera.userData.orthographicHeight) > 0);
    }
  }
  const compact = buildHumanoidCameraCoverageSet(asset, {
    elevationsDeg: [25],
    projections: ['perspective'],
    cameraOrbitModes: ['per-direction'],
  });
  assert.equal(compact.length, 8);
  assert.ok(compact.every((view) => view.elevationDeg === 25 && view.projection === 'perspective' && view.cameraOrbitMode === 'per-direction'));
  assert.throws(() => buildHumanoidCameraCoverageSet(asset, { elevationsDeg: [10, 10] }), {
    message: 'HUMANOID_CAMERA_COVERAGE_ELEVATIONS_INVALID',
  });
  assert.throws(() => buildHumanoidCameraCoverageSet(asset, { elevationsDeg: [5 as unknown as 10] }), {
    message: 'HUMANOID_CAMERA_COVERAGE_ELEVATIONS_INVALID',
  });
  assert.throws(() => buildHumanoidCameraCoverageSet(asset, { projections: ['fisheye' as unknown as 'perspective'] }), {
    message: 'HUMANOID_CAMERA_COVERAGE_PROJECTIONS_INVALID',
  });
  assert.throws(() => buildHumanoidCameraCoverageSet(asset, { cameraOrbitModes: ['unknown' as unknown as 'fixed'] }), {
    message: 'HUMANOID_CAMERA_COVERAGE_ORBIT_MODES_INVALID',
  });
  asset.dispose();
});

test('exports and verifies an optional 96-camera GLB coverage rig without changing the default camera export', async () => {
  const asset = generateHumanoidAsset({ prompt: 'Rigged humanoid camera coverage export', seed: 824, qualityTier: 'mobile', artStyle: 'realistic' });
  await assert.rejects(
    exportHumanoidGlb(asset, { cameraCoverage: { aspectRatio: 16 / 9 } }),
    { message: 'HUMANOID_CAMERA_COVERAGE_REQUIRES_DIRECTIONAL_CAMERAS' },
  );
  const bytes = await exportHumanoidGlb(asset, {
    includeDirectionalCameras: true,
    cameraCoverage: { aspectRatio: 16 / 9 },
  });
  const validation = await validateBytes(bytes, {
    uri: 'mungil-humanoid-96-camera-coverage.glb',
    format: 'glb',
    writeTimestamp: false,
    maxIssues: 0,
  });
  assert.equal(validation.issues.numErrors, 0, JSON.stringify(validation.issues.messages));
  const json = readGlbJson(bytes) as {
    cameras?: unknown[];
    nodes?: Array<{ camera?: number; extras?: Record<string, unknown> }>;
  };
  const cameraNodes = (json.nodes ?? []).filter((node) => Number.isInteger(node.camera));
  assert.equal(json.cameras?.length, 96);
  assert.equal(cameraNodes.length, 96);
  assert.equal(new Set(cameraNodes.map((node) => node.extras?.coverageId)).size, 96);
  assert.ok(cameraNodes.every((node) => typeof node.extras?.direction === 'string'));
  assert.ok(cameraNodes.every((node) => [10, 25, 45].includes(Number(node.extras?.elevationDeg))));
  assert.ok(cameraNodes.every((node) => ['orthographic', 'perspective'].includes(String(node.extras?.projection))));
  assert.ok(cameraNodes.every((node) => ['fixed', 'per-direction'].includes(String(node.extras?.cameraOrbitMode))));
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

test('realistic humanoids assign deterministic semantic skin, cloth, hair and metal PBR regions', () => {
  const options = {
    prompt: 'Realistic knight with leather cloak and dark hair',
    seed: 812,
    qualityTier: 'mobile' as const,
    artStyle: 'realistic' as const,
  };
  const first = generateHumanoidAsset(options);
  const replay = generateHumanoidAsset(options);
  assert.equal(first.report.valid, true);
  assert.equal(first.report.materialCount, 4);
  assert.deepEqual(first.root.userData.surfaceMaterialRegions, ['skin', 'cloth', 'hair', 'metal']);
  assert.equal(first.root.userData.surfacePipeline, 'MUNGIL_SEMANTIC_REGION_PBR_MAPS_V2');
  assert.equal(first.root.userData.surfaceMapResolution, 128);
  assert.equal(first.root.userData.surfaceSampling, 'linear-mipmap-continuous');
  const a = first.mesh.material as THREE.MeshStandardMaterial[];
  const b = replay.mesh.material as THREE.MeshStandardMaterial[];
  assert.deepEqual(a.map((m) => [m.roughness, m.metalness]), [
    [0.48, 0.015], [0.86, 0.005], [0.57, 0.005], [0.29, 0.82],
  ]);
  for (let i = 0; i < a.length; i++) {
    assert.ok(a[i]!.map && a[i]!.normalMap && a[i]!.roughnessMap && a[i]!.metalnessMap);
    for (const texture of [a[i]!.map, a[i]!.normalMap, a[i]!.roughnessMap, a[i]!.metalnessMap]) {
      assert.equal(texture!.magFilter, THREE.LinearFilter);
      assert.equal(texture!.minFilter, THREE.LinearMipmapLinearFilter);
      assert.equal(texture!.generateMipmaps, true);
      assert.equal(texture!.anisotropy, 4);
    }
    assert.deepEqual(
      Array.from((a[i]!.normalMap as THREE.DataTexture).image.data as Uint8Array),
      Array.from((b[i]!.normalMap as THREE.DataTexture).image.data as Uint8Array),
    );
    assert.equal(a[i]!.map!.colorSpace, THREE.SRGBColorSpace);
    assert.equal(a[i]!.normalMap!.colorSpace, THREE.NoColorSpace);
  }
  assert.deepEqual(first.mesh.geometry.groups, replay.mesh.geometry.groups);
  assert.ok(first.mesh.geometry.groups.length > 0);
  assert.deepEqual(
    [...new Set(first.mesh.geometry.groups.map((group) => group.materialIndex))].sort(),
    [0, 1, 2, 3],
  );
  let nextStart = 0;
  for (const group of first.mesh.geometry.groups) {
    assert.equal(group.start, nextStart, 'semantic groups must be ordered and contiguous');
    nextStart += group.count;
  }
  assert.equal(nextStart, first.mesh.geometry.index!.count);
  first.dispose();
  first.dispose();
  replay.dispose();
});

test('humanoid material validation rejects missing, incomplete and out-of-range PBR groups', () => {
  const asset = generateHumanoidAsset({
    prompt: 'Realistic test hero',
    seed: 17,
    qualityTier: 'mobile',
    artStyle: 'realistic',
  });
  const indexCount = asset.mesh.geometry.index!.count;
  const validGroups = asset.mesh.geometry.groups.map((group) => ({
    start: group.start, count: group.count, materialIndex: group.materialIndex,
  }));

  asset.mesh.geometry.clearGroups();
  assert.ok(validateHumanoidAsset(asset).issues.includes('HUMANOID_MATERIAL_GROUPS_MISSING'));

  asset.mesh.geometry.addGroup(0, indexCount - 3, 0);
  assert.ok(validateHumanoidAsset(asset).issues.includes('HUMANOID_MATERIAL_GROUP_INVALID'));

  asset.mesh.geometry.clearGroups();
  asset.mesh.geometry.addGroup(0, indexCount, 4);
  assert.ok(validateHumanoidAsset(asset).issues.includes('HUMANOID_MATERIAL_GROUP_INVALID'));

  asset.mesh.geometry.clearGroups();
  asset.mesh.geometry.addGroup(0, indexCount, 0);
  asset.mesh.geometry.addGroup(indexCount, 3, 1);
  assert.ok(validateHumanoidAsset(asset).issues.includes('HUMANOID_MATERIAL_GROUP_INVALID'));

  asset.mesh.geometry.clearGroups();
  for (const group of validGroups) {
    asset.mesh.geometry.addGroup(group.start, group.count, group.materialIndex);
  }
  const firstMaterial = (asset.mesh.material as THREE.MeshStandardMaterial[])[0]!;
  const originalFilter = firstMaterial.map!.magFilter;
  firstMaterial.map!.magFilter = THREE.NearestFilter;
  assert.ok(validateHumanoidAsset(asset).issues.includes('HUMANOID_SURFACE_TEXTURE_FILTERING_INVALID'));
  firstMaterial.map!.magFilter = originalFilter;
  assert.equal(validateHumanoidAsset(asset).valid, true);
  asset.dispose();
});

test('humanoid generator rejects malformed runtime options with stable errors', () => {
  assert.throws(() => generateHumanoidAsset({ prompt: null as never }), {
    name: 'TypeError', message: 'HUMANOID_PROMPT_MUST_BE_A_STRING',
  });
  assert.throws(() => generateHumanoidAsset({ prompt: 'hero', seed: Number.NaN }), {
    name: 'RangeError', message: 'HUMANOID_SEED_MUST_BE_A_SAFE_INTEGER',
  });
  assert.throws(() => generateHumanoidAsset({ prompt: 'hero', qualityTier: 'ultra' as never }), {
    name: 'RangeError', message: 'HUMANOID_QUALITY_TIER_UNSUPPORTED',
  });
  assert.throws(() => generateHumanoidAsset({ prompt: 'hero', artStyle: 'oil-paint' as never }), {
    name: 'RangeError', message: 'HUMANOID_ART_STYLE_UNSUPPORTED',
  });
  assert.throws(() => generateHumanoidAsset({ prompt: 'hero', bodyType: 'giant' as never }), {
    name: 'RangeError', message: 'HUMANOID_BODY_TYPE_UNSUPPORTED',
  });
});


test('procedural PBR resource allocation disposes every partial resource on factory failure', () => {
  const disposed: number[] = [];
  const resource = (id: number) => ({
    dispose: () => { disposed.push(id); },
  });
  assert.throws(() => createProceduralTextureResources([
    () => resource(1),
    () => resource(2),
    () => { throw new Error('injected texture allocation failure'); },
    () => resource(4),
  ]), /injected texture allocation failure/);
  assert.deepEqual(disposed, [1, 2]);

  disposed.length = 0;
  const complete = createProceduralTextureResources([
    () => resource(5),
    () => resource(6),
  ]);
  assert.equal(complete.length, 2);
  assert.equal(disposed.length, 0);
  complete.forEach((item) => item.dispose());
  assert.deepEqual(disposed, [5, 6]);

  disposed.length = 0;
  const allocationFailure = new Error('primary allocation failure');
  const cleanupFailure = new Error('secondary disposal failure');
  assert.throws(() => createProceduralTextureResources([
    () => ({ dispose: () => { disposed.push(7); throw cleanupFailure; } }),
    () => ({ dispose: () => { disposed.push(8); } }),
    () => { throw allocationFailure; },
  ]), (error: unknown) => error === allocationFailure);
  assert.deepEqual(disposed, [7, 8], 'all allocated resources must receive a disposal attempt');
});

test('attaches deterministic Loomis and constructive atelier metadata to generated humanoids', () => {
  const hero = generateHumanoidAsset({ prompt: 'Heroic knight guardian in dramatic armor', seed: 2026, qualityTier: 'mobile' });
  try {
    assert.equal(hero.report.valid, true);
    assert.ok(hero.constructionPlan);
    assert.equal(hero.constructionPlan.category, 'humanoid');
    assert.equal(hero.constructionPlan.loomisMetrics.headUnits, 8.0);
    assert.equal(hero.root.userData.constructionPlan, hero.constructionPlan);
    assert.deepEqual(hero.root.userData.loomisSpec, hero.constructionPlan.loomisMetrics);
    assert.ok(hero.constructionPlan.masterMethods.some((m) => /Andrew Loomis/i.test(m)));
    assert.ok(hero.constructionPlan.masterMethods.some((m) => /Notan/i.test(m)));
  } finally {
    hero.dispose();
  }
});

test('bounded Loomis/Vilppu centerline samples are finite, deterministic and clamped', () => {
  const metrics = {
    ribcageTiltDeg: 9,
    pelvisCounterTiltDeg: -7,
    lineOfActionKind: 'S' as const,
  };
  const heights = Array.from({ length: 81 }, (_, index) => -0.2 + index * 0.03);
  const first = heights.map((height) => sampleHumanoidGestureCenterline(metrics, 1234, height));
  const replay = heights.map((height) => sampleHumanoidGestureCenterline(metrics, 1234, height));
  assert.deepEqual(first, replay);
  assert.ok(first.every((value) => Number.isFinite(value) && Math.abs(value) <= 0.06));
  assert.equal(sampleHumanoidGestureCenterline(metrics, 1234, 0.1), 0, 'offset must be zero outside the torso envelope');
  assert.notEqual(
    sampleHumanoidGestureCenterline({ ...metrics, lineOfActionKind: 'C' }, 1234, 1.1),
    sampleHumanoidGestureCenterline({ ...metrics, lineOfActionKind: 'S' }, 1234, 1.1),
  );
  assert.throws(
    () => sampleHumanoidGestureCenterline(metrics, 1, Number.NaN),
    /HUMANOID_GESTURE_HEIGHT_MUST_BE_FINITE/,
  );
  assert.throws(
    () => sampleHumanoidGestureCenterline({ ...metrics, ribcageTiltDeg: 40 }, 1, 1.1),
    /HUMANOID_GESTURE_METRICS_OUT_OF_RANGE/,
  );
});

test('humanoid generator applies matching bounded gesture centerline offsets to the mesh and canonical rig', () => {
  const asset = generateHumanoidAsset({
    prompt: 'Dynamic running guardian with an S-curve line of action and opposing contrapposto',
    seed: 731,
    qualityTier: 'mobile',
  });
  try {
    const pose = asset.root.userData.proceduralConstructionPose as {
      schemaVersion: number;
      method: string;
      applied: boolean;
      lineOfActionKind: 'C' | 'S' | 'I';
      adjustedBoneCount: number;
      maxAbsRigWorldOffset: number;
      maxAbsInputOffsetX: number;
      centerlineSamples: Array<{ inputY: number; offsetX: number }>;
    };
    assert.equal(pose.schemaVersion, 1);
    assert.equal(pose.method, 'bounded-loomis-vilppu-centerline-offset');
    assert.equal(pose.applied, true);
    assert.ok(['C', 'S'].includes(pose.lineOfActionKind));
    assert.ok(pose.adjustedBoneCount > 0);
    assert.ok(Number.isFinite(pose.maxAbsRigWorldOffset) && pose.maxAbsRigWorldOffset <= 0.06);
    assert.ok(Number.isFinite(pose.maxAbsInputOffsetX) && pose.maxAbsInputOffsetX <= 0.06);
    assert.equal(pose.centerlineSamples.length, 8);
    assert.ok(pose.centerlineSamples.every((sample) =>
      Number.isFinite(sample.inputY) && Number.isFinite(sample.offsetX) && Math.abs(sample.offsetX) <= 0.06
    ));
    assert.ok(asset.bones.get('Spine')!.position.toArray().every(Number.isFinite));
    assert.ok(asset.bones.get('Chest')!.position.toArray().every(Number.isFinite));
    assert.equal(asset.skeleton.bones.length, 29);
    assert.equal(validateHumanoidAsset(asset).valid, true);
  } finally {
    asset.dispose();
  }
});

test('canonical human-character facade exposes the shared eight-direction and camera-coverage pipeline', () => {
  assert.deepEqual(humanCharacterFacade.HUMANOID_CAMERA_ELEVATION_PRESETS, [10, 25, 45]);
  assert.equal(humanCharacterFacade.buildHumanoidDirectionalCameraSet, buildHumanoidDirectionalCameraSet);
  assert.equal(humanCharacterFacade.buildHumanoidCameraCoverageSet, buildHumanoidCameraCoverageSet);
  assert.equal(humanCharacterFacade.renderHumanoidDirectionalViews, renderHumanoidDirectionalViews);
  assert.equal(humanCharacterFacade.renderHumanoidCameraCoverageViews, renderHumanoidCameraCoverageViews);
  assert.equal(humanCharacterFacade.renderHumanoidAnimationDirectionalViews, renderHumanoidAnimationDirectionalViews);
  assert.equal(humanCharacterFacade.computeHumanoidIdentityFingerprint, computeHumanoidIdentityFingerprint);
  assert.equal(humanCharacterFacade.computeHumanoidLightingFingerprint, computeHumanoidLightingFingerprint);
  assert.equal(humanCharacterFacade.verifyHumanoidDirectionalConsistency, verifyHumanoidDirectionalConsistency);
});

