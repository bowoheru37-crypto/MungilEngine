import * as THREE from 'three';
import { clamp } from './runtime/core';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { retargetClip } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { preflightGltf } from './gltfPreflight';
import { createUniversalAnimationLibrary } from './proceduralAnimationLibrary';
import { createProceduralPbrSurfaceMaps, type ProceduralSurfaceMapSet } from './proceduralSurfaceMaterials';
import { buildConstructiveDrawingPlan, type ConstructiveDrawingPlan, type LoomisAtelierMetrics } from './constructiveDrawing';
import {
  buildCraniofacialConstruction,
  type MediaPipeFaceReferenceInput,
} from './humanoidAnatomy';
import { computeBytesSha256Hex, verifyAndInspectGenerationArtifact } from './generationContracts';
import { ensureGlbBinaryFileReaderSupport } from './gltfExportSupport';

export type HumanoidQualityTier = 'mobile' | 'hero' | 'cinematic';
export type HumanoidArtStyle = 'stylized' | 'anime' | 'lowpoly' | 'cyberpunk' | 'semi_realistic' | 'realistic';
export type HumanoidBodyType = 'athletic' | 'slender' | 'broad' | 'heavy' | 'chibi';

export interface HumanoidEyePose {
  /** Horizontal eye aim relative to the generated neutral head pose. */
  gazeYawDeg?: number;
  /** Vertical eye aim relative to the generated neutral head pose. */
  gazePitchDeg?: number;
  /** Closed-eye amount in [0, 1], applied independently to each eye. */
  blinkLeft?: number;
  blinkRight?: number;
}

export interface HumanoidGenerationOptions {
  prompt: string;
  seed?: number;
  qualityTier?: HumanoidQualityTier;
  artStyle?: HumanoidArtStyle;
  bodyType?: HumanoidBodyType;
  includeArmor?: boolean;
  includeCape?: boolean;
  /** Adds explicit Root translation tracks to supported locomotion clips. Defaults to in-place. */
  rootMotion?: boolean;
  /**
   * Optional, consented MediaPipe Face Landmarker geometry input.
   * Raw source landmarks are consumed in memory and are not retained on the asset.
   */
  faceLandmarkReference?: MediaPipeFaceReferenceInput;
}

export interface HumanoidQualityReport {
  valid: boolean;
  vertexCount: number;
  triangleCount: number;
  boneCount: number;
  materialCount: number;
  animationNames: string[];
  maxInfluencesPerVertex: number;
  normalizedWeightVertices: number;
  targetHeight: number;
  issues: string[];
  warnings: string[];
}

export interface HumanoidAsset {
  root: THREE.Group;
  mesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  bones: ReadonlyMap<string, THREE.Bone>;
  animations: THREE.AnimationClip[];
  seed: number;
  qualityTier: HumanoidQualityTier;
  artStyle: HumanoidArtStyle;
  report: HumanoidQualityReport;
  constructionPlan?: ConstructiveDrawingPlan;
  dispose: () => void;
}

type Influence = readonly [boneName: string, weight: number];
type WeightFunction = (position: THREE.Vector3) => Influence[];

const BONE_NAMES = [
  'Root', 'Hips', 'Spine', 'Chest', 'UpperChest', 'Neck', 'Head',
  'LeftShoulder', 'LeftUpperArm', 'LeftLowerArm', 'LeftHand',
  'LeftThumbProximal', 'LeftIndexProximal', 'LeftMiddleProximal',
  'RightShoulder', 'RightUpperArm', 'RightLowerArm', 'RightHand',
  'RightThumbProximal', 'RightIndexProximal', 'RightMiddleProximal',
  'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'LeftToes',
  'RightUpperLeg', 'RightLowerLeg', 'RightFoot', 'RightToes',
] as const;

const QUALITY_SEGMENTS: Record<HumanoidQualityTier, { radial: number; vertical: number }> = {
  mobile: { radial: 12, vertical: 10 },
  hero: { radial: 20, vertical: 16 },
  cinematic: { radial: 28, vertical: 22 },
};

const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / Math.max(1e-6, b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Samples a small, bounded horizontal centerline offset from constructive
 * gesture and opposing ribcage/pelvis tilt metrics. The offset is expressed in
 * the same pre-transform coordinates accepted by the MarchingCubes addBall
 * helper, and is mirrored onto the existing rig's rest-pose translations.
 *
 * This is a controlled proportion/gesture adjustment, not a full anatomical
 * deformation solver or a replacement for a hand-authored pose.
 */
export function sampleHumanoidGestureCenterline(
  metrics: Pick<LoomisAtelierMetrics, 'ribcageTiltDeg' | 'pelvisCounterTiltDeg' | 'lineOfActionKind'>,
  seed: number,
  inputY: number,
): number {
  if (!Number.isSafeInteger(seed)) throw new RangeError('HUMANOID_GESTURE_SEED_MUST_BE_A_SAFE_INTEGER');
  if (!Number.isFinite(inputY)) throw new RangeError('HUMANOID_GESTURE_HEIGHT_MUST_BE_FINITE');
  if (!metrics || !Number.isFinite(metrics.ribcageTiltDeg) || !Number.isFinite(metrics.pelvisCounterTiltDeg)) {
    throw new RangeError('HUMANOID_GESTURE_TILT_METRICS_MUST_BE_FINITE');
  }
  if (metrics.ribcageTiltDeg < -12 || metrics.ribcageTiltDeg > 12 ||
      metrics.pelvisCounterTiltDeg < -10 || metrics.pelvisCounterTiltDeg > 10 ||
      !['C', 'S', 'I'].includes(metrics.lineOfActionKind)) {
    throw new RangeError('HUMANOID_GESTURE_METRICS_OUT_OF_RANGE');
  }

  const pelvisOffset = Math.tan(metrics.pelvisCounterTiltDeg * Math.PI / 180) * 0.055;
  const ribcageOffset = Math.tan(metrics.ribcageTiltDeg * Math.PI / 180) * 0.075;
  const torsoEnvelope = smoothstep(0.48, 0.9, inputY) * (1 - smoothstep(1.72, 2.12, inputY));
  if (torsoEnvelope <= 0) return 0;
  const torsoBlend = smoothstep(0.86, 1.42, inputY);
  const postureOffset = pelvisOffset + (ribcageOffset - pelvisOffset) * torsoBlend;
  const phase = clamp((inputY - 0.68) / 1.4, 0, 1);
  const direction = (seed & 1) === 0 ? 1 : -1;
  const gestureOffset = metrics.lineOfActionKind === 'C'
    ? direction * 0.022 * Math.sin(Math.PI * phase)
    : metrics.lineOfActionKind === 'S'
      ? direction * 0.018 * Math.sin(2 * Math.PI * phase)
      : 0;

  return Math.max(-0.06, Math.min(0.06, (postureOffset + gestureOffset) * torsoEnvelope));
}

function hashSeed(value: string, seed: number): number {
  let h = (seed >>> 0) ^ 0x9e3779b9;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
  }
  return h >>> 0;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x1_0000_0000;
  };
}

function makeBone(
  name: string,
  parent: THREE.Bone | null,
  position: THREE.Vector3,
  bones: THREE.Bone[],
  map: Map<string, THREE.Bone>
): THREE.Bone {
  const bone = new THREE.Bone();
  bone.name = name;
  bone.position.copy(position);
  bone.userData.mungilRestPose = {
    position: bone.position.toArray(),
    quaternion: bone.quaternion.toArray(),
    scale: bone.scale.toArray(),
  };
  if (parent) parent.add(bone);
  bones.push(bone);
  map.set(name, bone);
  return bone;
}

function createHumanoidSkeleton(): { rootBone: THREE.Bone; bones: THREE.Bone[]; map: Map<string, THREE.Bone> } {
  const bones: THREE.Bone[] = [];
  const map = new Map<string, THREE.Bone>();
  const root = makeBone('Root', null, new THREE.Vector3(0, 0, 0), bones, map);
  const hips = makeBone('Hips', root, new THREE.Vector3(0, 0.91, 0), bones, map);
  const spine = makeBone('Spine', hips, new THREE.Vector3(0, 0.10, 0), bones, map);
  const chest = makeBone('Chest', spine, new THREE.Vector3(0, 0.23, 0), bones, map);
  const upperChest = makeBone('UpperChest', chest, new THREE.Vector3(0, 0.16, 0), bones, map);
  const neck = makeBone('Neck', upperChest, new THREE.Vector3(0, 0.15, 0), bones, map);
  makeBone('Head', neck, new THREE.Vector3(0, 0.14, 0), bones, map);

  for (const [side, sign] of [['Left', 1], ['Right', -1]] as const) {
    const shoulder = makeBone(`${side}Shoulder`, upperChest, new THREE.Vector3(sign * 0.17, 0.075, 0), bones, map);
    const upperArm = makeBone(`${side}UpperArm`, shoulder, new THREE.Vector3(sign * 0.12, 0, 0), bones, map);
    const lowerArm = makeBone(`${side}LowerArm`, upperArm, new THREE.Vector3(sign * 0.36, 0, 0), bones, map);
    const hand = makeBone(`${side}Hand`, lowerArm, new THREE.Vector3(sign * 0.32, 0, 0), bones, map);
    makeBone(`${side}ThumbProximal`, hand, new THREE.Vector3(sign * 0.04, -0.025, 0.035), bones, map);
    makeBone(`${side}IndexProximal`, hand, new THREE.Vector3(sign * 0.07, -0.018, 0.065), bones, map);
    makeBone(`${side}MiddleProximal`, hand, new THREE.Vector3(sign * 0.07, -0.018, 0.015), bones, map);

    const upperLeg = makeBone(`${side}UpperLeg`, hips, new THREE.Vector3(sign * 0.115, -0.075, 0), bones, map);
    const lowerLeg = makeBone(`${side}LowerLeg`, upperLeg, new THREE.Vector3(0, -0.42, 0), bones, map);
    const foot = makeBone(`${side}Foot`, lowerLeg, new THREE.Vector3(0, -0.39, 0.025), bones, map);
    makeBone(`${side}Toes`, foot, new THREE.Vector3(0, 0, 0.13), bones, map);
  }
  return { rootBone: root, bones, map };
}

function scaleRigBonePositions(bones: THREE.Bone[], scale: THREE.Vector3): void {
  for (const bone of bones) {
    bone.position.multiply(scale);
    const rest = bone.userData.mungilRestPose as { position?: number[] } | undefined;
    if (rest) rest.position = bone.position.toArray();
  }
}

/**
 * Applies the sampled centerline to the canonical 29-bone rest pose using
 * local X translations only. Quaternion tracks and the animation library stay
 * unchanged. The coordinate conversion matches the MarchingCubes field's
 * current position/scale and addBall height normalization.
 */
function applyGestureCenterlineToRig(
  bones: THREE.Bone[],
  verticalScale: number,
  bodyScaleX: number,
  metrics: Pick<LoomisAtelierMetrics, 'ribcageTiltDeg' | 'pelvisCounterTiltDeg' | 'lineOfActionKind'>,
  seed: number,
): { adjustedBoneCount: number; maxAbsWorldOffset: number } {
  if (!Number.isFinite(verticalScale) || verticalScale <= 0 || !Number.isFinite(bodyScaleX) || bodyScaleX <= 0) {
    throw new RangeError('HUMANOID_GESTURE_BODY_SCALE_INVALID');
  }

  const root = bones[0];
  if (!root) throw new Error('HUMANOID_GESTURE_RIG_ROOT_MISSING');
  root.updateMatrixWorld(true);
  let adjustedBoneCount = 0;
  let maxAbsWorldOffset = 0;

  for (const bone of bones) {
    if (!(bone.parent instanceof THREE.Bone)) continue;
    const parentWorld = new THREE.Vector3();
    const boneWorld = new THREE.Vector3();
    bone.parent.getWorldPosition(parentWorld);
    bone.getWorldPosition(boneWorld);
    const parentInputY = 2 * (parentWorld.y / verticalScale - 0.575);
    const boneInputY = 2 * (boneWorld.y / verticalScale - 0.575);
    const parentOffset = sampleHumanoidGestureCenterline(metrics, seed, parentInputY) * bodyScaleX * 0.5;
    const boneOffset = sampleHumanoidGestureCenterline(metrics, seed, boneInputY) * bodyScaleX * 0.5;
    const localDeltaX = boneOffset - parentOffset;
    if (Math.abs(localDeltaX) > 1e-8) {
      bone.position.x += localDeltaX;
      adjustedBoneCount += 1;
      maxAbsWorldOffset = Math.max(maxAbsWorldOffset, Math.abs(boneOffset));
      bone.userData.mungilRestPose = {
        position: bone.position.toArray(),
        quaternion: bone.quaternion.toArray(),
        scale: bone.scale.toArray(),
      };
      root.updateMatrixWorld(true);
    }
  }
  return { adjustedBoneCount, maxAbsWorldOffset };
}

function normalizedInfluences(
  influences: Influence[],
  boneIndex: ReadonlyMap<string, number>
): { indices: [number, number, number, number]; weights: [number, number, number, number] } {
  const ranked = influences
    .filter(([name, weight]) => boneIndex.has(name) && Number.isFinite(weight) && weight > 1e-5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const sum = ranked.reduce((total, [, weight]) => total + weight, 0);
  if (sum <= 1e-8) throw new Error('HUMANOID_VERTEX_WITHOUT_SKIN_WEIGHT');
  const indices: [number, number, number, number] = [0, 0, 0, 0];
  const weights: [number, number, number, number] = [0, 0, 0, 0];
  ranked.forEach(([name, weight], i) => {
    indices[i] = boneIndex.get(name)!;
    weights[i] = weight / sum;
  });
  return { indices, weights };
}

function eulerQuaternion(x: number, y: number, z: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
}

function quaternionTrack(
  boneName: string,
  times: number[],
  eulers: Array<[number, number, number]>
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  for (const [x, y, z] of eulers) {
    const q = eulerQuaternion(x, y, z);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
}

function vectorTrack(
  boneName: string,
  times: number[],
  values: Array<[number, number, number]>
): THREE.VectorKeyframeTrack {
  return new THREE.VectorKeyframeTrack(`${boneName}.position`, times, values.flat());
}

function createAnimationClips(hipsBaseY = 0.91): THREE.AnimationClip[] {
  const loopTimes = [0, 0.5, 1];
  const loop = (name: string, tracks: THREE.KeyframeTrack[], duration = 1) =>
    new THREE.AnimationClip(name, duration, tracks);
  return [
    loop('Idle', [quaternionTrack('Chest', [0, 1, 2], [[0, 0, 0], [0.015, 0, 0.025], [0, 0, 0]]),
      quaternionTrack('Head', [0, 1, 2], [[0, 0, 0], [0, 0.025, 0], [0, 0, 0]])], 2),
    loop('Walk', [
      quaternionTrack('LeftUpperArm', loopTimes, [[-0.35, 0, 0.08], [0.35, 0, 0.08], [-0.35, 0, 0.08]]),
      quaternionTrack('RightUpperArm', loopTimes, [[0.35, 0, -0.08], [-0.35, 0, -0.08], [0.35, 0, -0.08]]),
      quaternionTrack('LeftUpperLeg', loopTimes, [[0.42, 0, 0], [-0.42, 0, 0], [0.42, 0, 0]]),
      quaternionTrack('RightUpperLeg', loopTimes, [[-0.42, 0, 0], [0.42, 0, 0], [-0.42, 0, 0]]),
      quaternionTrack('LeftLowerLeg', loopTimes, [[0, 0, 0], [0.48, 0, 0], [0, 0, 0]]),
      quaternionTrack('RightLowerLeg', loopTimes, [[0.48, 0, 0], [0, 0, 0], [0.48, 0, 0]]),
    ]),
    loop('Run', [quaternionTrack('Chest', [0, 0.325, 0.65], [[0.12, 0, 0], [0.18, 0, 0], [0.12, 0, 0]])], 0.65),
    new THREE.AnimationClip('Jump', 0.8, [
      quaternionTrack('LeftUpperArm', [0, 0.35, 0.8], [[0, 0, 0], [-1.0, 0, 0.15], [0, 0, 0]]),
      quaternionTrack('RightUpperArm', [0, 0.35, 0.8], [[0, 0, 0], [-1.0, 0, -0.15], [0, 0, 0]]),
      quaternionTrack('LeftUpperLeg', [0, 0.35, 0.8], [[0, 0, 0], [0.55, 0, 0], [0, 0, 0]]),
      quaternionTrack('RightUpperLeg', [0, 0.35, 0.8], [[0, 0, 0], [0.55, 0, 0], [0, 0, 0]]),
      vectorTrack('Hips', [0, 0.35, 0.8], [[0, hipsBaseY, 0], [0, hipsBaseY + 0.21, 0], [0, hipsBaseY, 0]]),
    ]),
    new THREE.AnimationClip('Attack', 0.72, [
      quaternionTrack('Chest', [0, 0.22, 0.72], [[0, 0, 0], [0.08, -0.18, 0], [0, 0, 0]]),
      quaternionTrack('RightUpperArm', [0, 0.22, 0.48, 0.72], [[0, 0, 0], [-1.1, 0, -0.35], [0.7, 0, -0.75], [0, 0, 0]]),
      quaternionTrack('RightLowerArm', [0, 0.22, 0.48, 0.72], [[0, 0, 0], [-0.25, 0, 0], [-0.65, 0, 0], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('HitReact', 0.48, [
      quaternionTrack('Chest', [0, 0.16, 0.48], [[0, 0, 0], [-0.24, 0, 0.12], [0, 0, 0]]),
      quaternionTrack('Head', [0, 0.16, 0.48], [[0, 0, 0], [0.18, 0, 0], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('Death', 1.35, [
      quaternionTrack('Hips', [0, 0.6, 1.35], [[0, 0, 0], [0.8, 0, 0], [1.35, 0, 0]]),
      quaternionTrack('LeftUpperArm', [0, 0.6, 1.35], [[0, 0, 0], [0, 0, 0.8], [0, 0, 1.1]]),
      quaternionTrack('RightUpperArm', [0, 0.6, 1.35], [[0, 0, 0], [0, 0, -0.8], [0, 0, -1.1]]),
    ]),
    loop('StrafeLeft', [
      quaternionTrack('LeftUpperLeg', loopTimes, [[0, 0, 0.32], [0, 0, -0.32], [0, 0, 0.32]]),
      quaternionTrack('RightUpperLeg', loopTimes, [[0, 0, -0.32], [0, 0, 0.32], [0, 0, -0.32]]),
      quaternionTrack('Chest', loopTimes, [[0, 0.12, 0], [0, 0.12, 0], [0, 0.12, 0]]),
    ]),
    loop('StrafeRight', [
      quaternionTrack('LeftUpperLeg', loopTimes, [[0, 0, -0.32], [0, 0, 0.32], [0, 0, -0.32]]),
      quaternionTrack('RightUpperLeg', loopTimes, [[0, 0, 0.32], [0, 0, -0.32], [0, 0, 0.32]]),
      quaternionTrack('Chest', loopTimes, [[0, -0.12, 0], [0, -0.12, 0], [0, -0.12, 0]]),
    ]),
    new THREE.AnimationClip('Start', 0.32, [
      quaternionTrack('Chest', [0, 0.16, 0.32], [[0, 0, 0], [0.16, 0, 0], [0.08, 0, 0]]),
      quaternionTrack('LeftUpperArm', [0, 0.16, 0.32], [[0, 0, 0], [-0.18, 0, 0], [-0.08, 0, 0]]),
      quaternionTrack('RightUpperArm', [0, 0.16, 0.32], [[0, 0, 0], [-0.18, 0, 0], [-0.08, 0, 0]]),
    ]),
    new THREE.AnimationClip('Stop', 0.38, [
      quaternionTrack('Chest', [0, 0.18, 0.38], [[0.08, 0, 0], [-0.12, 0, 0], [0, 0, 0]]),
      quaternionTrack('LeftUpperLeg', [0, 0.18, 0.38], [[0.22, 0, 0], [-0.08, 0, 0], [0, 0, 0]]),
      quaternionTrack('RightUpperLeg', [0, 0.18, 0.38], [[-0.22, 0, 0], [0.08, 0, 0], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('Turn', 0.42, [
      quaternionTrack('Hips', [0, 0.21, 0.42], [[0, 0, 0], [0, 0.75, 0], [0, 1.5, 0]]),
      quaternionTrack('Chest', [0, 0.21, 0.42], [[0, 0, 0], [0, -0.18, 0], [0, -0.28, 0]]),
    ]),
    new THREE.AnimationClip('Fall', 0.7, [
      quaternionTrack('Chest', [0, 0.35, 0.7], [[0, 0, 0], [0.45, 0, 0], [0.9, 0, 0]]),
      quaternionTrack('LeftUpperArm', [0, 0.35, 0.7], [[0, 0, 0], [-0.65, 0, 0.4], [-0.9, 0, 0.55]]),
      quaternionTrack('RightUpperArm', [0, 0.35, 0.7], [[0, 0, 0], [-0.65, 0, -0.4], [-0.9, 0, -0.55]]),
    ]),
    new THREE.AnimationClip('Land', 0.45, [
      quaternionTrack('LeftUpperLeg', [0, 0.2, 0.45], [[0.1, 0, 0], [0.55, 0, 0], [0, 0, 0]]),
      quaternionTrack('RightUpperLeg', [0, 0.2, 0.45], [[0.1, 0, 0], [0.55, 0, 0], [0, 0, 0]]),
      quaternionTrack('Chest', [0, 0.2, 0.45], [[0, 0, 0], [0.18, 0, 0], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('AttackCombo', 1.05, [
      quaternionTrack('RightUpperArm', [0, 0.25, 0.52, 0.78, 1.05], [[0, 0, 0], [-0.9, 0, -0.4], [0.65, 0, -0.7], [-1.0, 0, 0.3], [0, 0, 0]]),
      quaternionTrack('RightLowerArm', [0, 0.25, 0.52, 0.78, 1.05], [[0, 0, 0], [-0.2, 0, 0], [-0.6, 0, 0], [-0.25, 0, 0], [0, 0, 0]]),
      quaternionTrack('Chest', [0, 0.25, 0.52, 0.78, 1.05], [[0, 0, 0], [0, -0.12, 0], [0, 0.12, 0], [0, -0.08, 0], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('Dodge', 0.62, [
      quaternionTrack('Hips', [0, 0.31, 0.62], [[0, 0, 0], [0, 0, 0.48], [0, 0, 0]]),
      quaternionTrack('Chest', [0, 0.31, 0.62], [[0, 0, 0], [0, 0, -0.35], [0, 0, 0]]),
      quaternionTrack('LeftUpperArm', [0, 0.31, 0.62], [[0, 0, 0], [-0.7, 0, 0.2], [0, 0, 0]]),
      quaternionTrack('RightUpperArm', [0, 0.31, 0.62], [[0, 0, 0], [-0.7, 0, -0.2], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('Block', 0.55, [
      quaternionTrack('LeftUpperArm', [0, 0.2, 0.55], [[0, 0, 0], [-1.0, 0, 0.35], [-1.0, 0, 0.35]]),
      quaternionTrack('RightUpperArm', [0, 0.2, 0.55], [[0, 0, 0], [-1.0, 0, -0.35], [-1.0, 0, -0.35]]),
      quaternionTrack('LeftLowerArm', [0, 0.2, 0.55], [[0, 0, 0], [-0.5, 0, 0], [-0.5, 0, 0]]),
      quaternionTrack('RightLowerArm', [0, 0.2, 0.55], [[0, 0, 0], [-0.5, 0, 0], [-0.5, 0, 0]]),
    ]),
    new THREE.AnimationClip('Interact', 0.8, [
      quaternionTrack('Chest', [0, 0.4, 0.8], [[0, 0, 0], [0.18, 0, 0], [0, 0, 0]]),
      quaternionTrack('RightUpperArm', [0, 0.4, 0.8], [[0, 0, 0], [-0.55, 0, -0.12], [0, 0, 0]]),
      quaternionTrack('RightLowerArm', [0, 0.4, 0.8], [[0, 0, 0], [-0.45, 0, 0], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('EmoteWave', 1.2, [
      quaternionTrack('RightUpperArm', [0, 0.3, 0.6, 0.9, 1.2], [[0, 0, 0], [-1.3, 0, -0.2], [-1.3, 0, 0.35], [-1.3, 0, -0.2], [0, 0, 0]]),
      quaternionTrack('RightLowerArm', [0, 0.3, 0.6, 0.9, 1.2], [[0, 0, 0], [-0.3, 0, 0], [0.3, 0, 0], [-0.3, 0, 0], [0, 0, 0]]),
      quaternionTrack('Head', [0, 0.6, 1.2], [[0, 0, 0], [0, 0.1, 0], [0, 0, 0]]),
    ]),
  ];
}

export function validateHumanoidAsset(asset: Pick<HumanoidAsset, 'mesh' | 'skeleton' | 'bones' | 'animations'>): HumanoidQualityReport {
  const issues: string[] = [];
  const warnings: string[] = [];
  const position = asset.mesh.geometry.getAttribute('position');
  const skinIndex = asset.mesh.geometry.getAttribute('skinIndex');
  const skinWeight = asset.mesh.geometry.getAttribute('skinWeight');
  const vertexCount = position?.count ?? 0;
  const triangleCount = asset.mesh.geometry.index
    ? Math.floor(asset.mesh.geometry.index.count / 3)
    : Math.floor(vertexCount / 3);
  let normalizedWeightVertices = 0;
  let maxInfluencesPerVertex = 0;

  if (!position || vertexCount < 100) issues.push('HUMANOID_GEOMETRY_TOO_SMALL');
  if (asset.skeleton.bones.length !== 29) issues.push('HUMANOID_BONE_COUNT_MUST_BE_29');
  if (asset.bones.size !== asset.skeleton.bones.length) issues.push('HUMANOID_BONE_MAP_MISMATCH');
  if (!skinIndex || !skinWeight || skinIndex.count !== vertexCount || skinWeight.count !== vertexCount) {
    issues.push('HUMANOID_SKIN_ATTRIBUTES_MISSING');
  } else {
    for (let i = 0; i < vertexCount; i++) {
      let sum = 0;
      let active = 0;
      for (let j = 0; j < 4; j++) {
        const weight = skinWeight.getComponent(i, j);
        const index = skinIndex.getComponent(i, j);
        if (!Number.isFinite(weight) || weight < 0 || !Number.isInteger(index) || index < 0 || index >= asset.skeleton.bones.length) {
          issues.push('HUMANOID_SKIN_ATTRIBUTE_OUT_OF_RANGE');
          break;
        }
        if (weight > 1e-5) active++;
        sum += weight;
      }
      if (Math.abs(sum - 1) <= 0.001) normalizedWeightVertices++;
      else issues.push('HUMANOID_SKIN_WEIGHTS_NOT_NORMALIZED');
      maxInfluencesPerVertex = Math.max(maxInfluencesPerVertex, active);
    }
  }

  const requiredClips = ['Idle', 'Walk', 'Run', 'StrafeLeft', 'StrafeRight', 'Start', 'Stop', 'Turn', 'Jump', 'Fall', 'Land', 'Attack', 'AttackCombo', 'HitReact', 'Dodge', 'Block', 'Interact', 'Death', 'EmoteWave'];
  const boneNames = new Set(asset.skeleton.bones.map((bone) => bone.name));
  for (const name of BONE_NAMES) if (!boneNames.has(name)) issues.push(`HUMANOID_BONE_MISSING_${name.toUpperCase()}`);
  for (const clip of asset.animations) {
    const targets = new Set<string>();
    for (const track of clip.tracks) {
      const target = track.name;
      if (targets.has(target)) issues.push(`HUMANOID_ANIMATION_DUPLICATE_TARGET_${clip.name}`);
      targets.add(target);
      if (track.times.length < 2 || Array.from(track.times).some((time, i, all) =>
        !Number.isFinite(time) || (i > 0 && time <= all[i - 1]!))) {
        issues.push(`HUMANOID_ANIMATION_TIME_INVALID_${clip.name}`);
      }
      if (Array.from(track.values).some((value) => !Number.isFinite(value))) {
        issues.push(`HUMANOID_ANIMATION_VALUE_INVALID_${clip.name}`);
      }
    }
  }
  const animationNames = asset.animations.map((clip) => clip.name);
  for (const name of requiredClips) if (!animationNames.includes(name)) issues.push(`HUMANOID_ANIMATION_MISSING_${name.toUpperCase()}`);
  if (asset.animations.some((clip) => !Number.isFinite(clip.duration) || clip.duration <= 0)) {
    issues.push('HUMANOID_ANIMATION_DURATION_INVALID');
  }
  if (triangleCount < 1) issues.push('HUMANOID_TRIANGLES_MISSING');
  const meshMaterials = Array.isArray(asset.mesh.material) ? asset.mesh.material : [asset.mesh.material];
  const materialCount = meshMaterials.length;
  const elementCount = asset.mesh.geometry.index?.count ?? vertexCount;
  const requiresCompleteMaterialGroups = asset.mesh.userData.surfacePipeline === 'MUNGIL_SEMANTIC_REGION_PBR_MAPS_V2';
  if (requiresCompleteMaterialGroups && asset.mesh.userData.surfaceSampling === 'linear-mipmap-continuous') {
    for (const material of meshMaterials) {
      if (!(material instanceof THREE.MeshStandardMaterial)) {
        issues.push('HUMANOID_SURFACE_MATERIAL_TYPE_INVALID');
        continue;
      }
      const maps = [material.map, material.normalMap, material.roughnessMap, material.metalnessMap];
      if (maps.some((texture) => !texture ||
          texture.magFilter !== THREE.LinearFilter ||
          texture.minFilter !== THREE.LinearMipmapLinearFilter ||
          texture.generateMipmaps !== true)) {
        issues.push('HUMANOID_SURFACE_TEXTURE_FILTERING_INVALID');
      }
    }
  }
  if (requiresCompleteMaterialGroups && asset.mesh.geometry.groups.length === 0) {
    issues.push('HUMANOID_MATERIAL_GROUPS_MISSING');
  }
  let expectedGroupStart = 0;
  for (const group of asset.mesh.geometry.groups) {
    const materialIndex = group.materialIndex;
    if (!Number.isInteger(group.start) || !Number.isInteger(group.count) ||
        typeof materialIndex !== 'number' || !Number.isInteger(materialIndex) ||
        group.start < 0 || group.count <= 0 ||
        group.start + group.count > elementCount || group.start % 3 !== 0 || group.count % 3 !== 0 ||
        materialIndex < 0 || materialIndex >= materialCount ||
        (requiresCompleteMaterialGroups && group.start !== expectedGroupStart)) {
      issues.push('HUMANOID_MATERIAL_GROUP_INVALID');
      break;
    }
    expectedGroupStart = group.start + group.count;
  }
  if (requiresCompleteMaterialGroups && asset.mesh.geometry.groups.length > 0 &&
      expectedGroupStart !== elementCount && !issues.includes('HUMANOID_MATERIAL_GROUP_INVALID')) {
    issues.push('HUMANOID_MATERIAL_GROUP_INVALID');
  }
  if (maxInfluencesPerVertex > 4) issues.push('HUMANOID_INFLUENCE_LIMIT_EXCEEDED');
  if (vertexCount > 65_535) warnings.push('VERTEX_COUNT_EXCEEDS_16BIT_INDEX_BUDGET');
  return {
    valid: issues.length === 0,
    vertexCount,
    triangleCount,
    boneCount: asset.skeleton.bones.length,
    materialCount: Array.isArray(asset.mesh.material) ? asset.mesh.material.length : 1,
    animationNames,
    maxInfluencesPerVertex,
    normalizedWeightVertices,
    targetHeight: (() => { asset.mesh.updateWorldMatrix(true, false); return new THREE.Box3().setFromObject(asset.mesh).getSize(new THREE.Vector3()).y; })(),
    issues: [...new Set(issues)],
    warnings,
  };
}

interface ProceduralEyeResources {
  readonly geometries: THREE.BufferGeometry[];
  readonly materials: THREE.Material[];
  readonly eyeCount: number;
  readonly facialFeatureCount: number;
}

/** Resolves an explicit prompt eye-color hint, with a restrained brown default. */
function resolveProceduralIrisColor(prompt: string, side: 'left' | 'right'): THREE.Color {
  const text = prompt.toLowerCase();
  if (/\b(blue|biru) eyes?\b/.test(text) || /\b(mata|eyes?)\s+(biru|blue)\b/.test(text)) return new THREE.Color(0x416d9b);
  if (/\b(brown|cokelat|coklat) eyes?\b/.test(text) || /\b(mata|eyes?)\s+(brown|cokelat|coklat)\b/.test(text)) return new THREE.Color(0x493022);
  if (/\b(green|hijau) eyes?\b/.test(text) || /\b(mata|eyes?)\s+(hijau|green)\b/.test(text)) return new THREE.Color(0x547b5c);
  if (/\b(hazel|amber) eyes?\b/.test(text) || /\b(mata|eyes?)\s+(hazel|amber)\b/.test(text)) return new THREE.Color(0x9a7142);
  if (/\b(gray|grey|abu-abu) eyes?\b/.test(text) || /\b(mata|eyes?)\s+(gray|grey|abu-abu)\b/.test(text)) return new THREE.Color(0x78858d);
  if (/\b(violet|purple|ungu) eyes?\b/.test(text) || /\b(mata|eyes?)\s+(violet|purple|ungu)\b/.test(text)) return new THREE.Color(0x74618f);
  if (/\bheterochromia|different-colored eyes|mata berbeda warna\b/.test(text)) {
    return side === 'left' ? new THREE.Color(0x4f6e88) : new THREE.Color(0x947044);
  }
  // Brown is the neutral default; never invent a striking iris color.
  return new THREE.Color(0x493022);
}

/**
 * Adds bounded PBR eye, nose, lip and ear details to the existing Head bone.
 * This is a visual detail layer, not a facial identity system, expression rig,
 * dense facial topology or a substitute for artist-reviewed anatomy.
 */
function createProceduralEyeDetails(input: {
  headBone: THREE.Bone;
  landmarks: readonly { name: string; position: readonly [number, number, number] }[];
  bodyScale: { x: number; y: number; z: number };
  headUnits: number;
  skinColor: THREE.Color;
  verticalScale: number;
  cranialYawDeg: number;
  cranialPitchDeg: number;
  qualityTier: HumanoidQualityTier;
  artStyle: HumanoidArtStyle;
  prompt: string;
  seed: number;
}): ProceduralEyeResources {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const realistic = input.artStyle === 'realistic' || input.artStyle === 'semi_realistic';
  if (!realistic) return { geometries, materials, eyeCount: 0, facialFeatureCount: 0 };

  const radialSegments = input.qualityTier === 'mobile' ? 12 : input.qualityTier === 'hero' ? 18 : 24;
  const verticalSegments = Math.max(8, Math.floor(radialSegments * 0.7));
  const bodyUnitScale = Math.min(input.bodyScale.x, input.verticalScale, input.bodyScale.z);
  const cranialScale = Math.max(0.78, Math.min(1.22, 7.5 / input.headUnits));
  const eyeRadius = 0.018 * bodyUnitScale * cranialScale;
  const landmarkByName = new Map(input.landmarks.map((landmark) => [landmark.name, landmark.position]));
  const scleraGeometry = new THREE.SphereGeometry(1, radialSegments, verticalSegments);
  const irisGeometry = new THREE.SphereGeometry(1, radialSegments, verticalSegments);
  const irisRimGeometry = new THREE.TorusGeometry(1, 0.13, 6, radialSegments);
  const pupilGeometry = new THREE.SphereGeometry(1, radialSegments, verticalSegments);
  const highlightGeometry = new THREE.SphereGeometry(1, Math.max(8, radialSegments >> 1), Math.max(6, verticalSegments >> 1));
  const upperLidCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.78, 0, 0.56),
    new THREE.Vector3(-0.48, 0.30, 0.83),
    new THREE.Vector3(0, 0.40, 0.92),
    new THREE.Vector3(0.48, 0.30, 0.83),
    new THREE.Vector3(0.78, 0, 0.56),
  ].map((point) => point.multiplyScalar(eyeRadius)));
  const lowerLidCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.78, 0, 0.56),
    new THREE.Vector3(-0.48, -0.18, 0.82),
    new THREE.Vector3(0, -0.25, 0.90),
    new THREE.Vector3(0.48, -0.18, 0.82),
    new THREE.Vector3(0.78, 0, 0.56),
  ].map((point) => point.multiplyScalar(eyeRadius)));
  const upperLidGeometry = new THREE.TubeGeometry(upperLidCurve, 12, eyeRadius * 0.075, 5, false);
  const lowerLidGeometry = new THREE.TubeGeometry(lowerLidCurve, 12, eyeRadius * 0.065, 5, false);
  geometries.push(scleraGeometry, irisGeometry, irisRimGeometry, pupilGeometry, highlightGeometry, upperLidGeometry, lowerLidGeometry);

  const scleraMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xf1eee7,
    roughness: 0.23,
    metalness: 0,
    clearcoat: 0.32,
    clearcoatRoughness: 0.16,
  });
  const irisRimMaterial = new THREE.MeshStandardMaterial({ color: 0x201a17, roughness: 0.42, metalness: 0 });
  const leftIrisMaterial = new THREE.MeshStandardMaterial({
    color: resolveProceduralIrisColor(input.prompt, 'left'),
    roughness: 0.32,
    metalness: 0,
  });
  const rightIrisMaterial = /\bheterochromia|different-colored eyes|mata berbeda warna\b/i.test(input.prompt)
    ? new THREE.MeshStandardMaterial({
        color: resolveProceduralIrisColor(input.prompt, 'right'),
        roughness: 0.32,
        metalness: 0,
      })
    : leftIrisMaterial;
  const pupilMaterial = new THREE.MeshPhysicalMaterial({ color: 0x08090c, roughness: 0.13, clearcoat: 0.7 });
  const highlightMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const eyelidMaterial = new THREE.MeshStandardMaterial({ color: input.skinColor, roughness: 0.72, metalness: 0 });
  materials.push(scleraMaterial, irisRimMaterial, leftIrisMaterial, pupilMaterial, highlightMaterial, eyelidMaterial);
  if (rightIrisMaterial !== leftIrisMaterial) materials.push(rightIrisMaterial);

  input.headBone.updateWorldMatrix(true, false);
  const eyeRoot = new THREE.Group();
  eyeRoot.name = 'MUNGIL_ProceduralEyeDetails';
  input.headBone.add(eyeRoot);
  const yaw = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    -THREE.MathUtils.degToRad(input.cranialYawDeg),
  );
  const pitch = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    THREE.MathUtils.degToRad(input.cranialPitchDeg),
  );
  const eyeOrientation = yaw.multiply(pitch);
  let eyeCount = 0;
  let facialFeatureCount = 0;
  const featureMaterial = new THREE.MeshStandardMaterial({
    color: input.skinColor,
    roughness: 0.72,
    metalness: 0,
  });
  const lipMaterial = new THREE.MeshStandardMaterial({
    color: input.skinColor.clone().lerp(new THREE.Color(0x75413c), 0.20),
    roughness: 0.78,
    metalness: 0,
  });
  const browMaterial = new THREE.MeshStandardMaterial({ color: 0x38251f, roughness: 0.82, metalness: 0 });
  materials.push(featureMaterial, lipMaterial, browMaterial);
  const featurePoint = (name: string, forwardOffset = 0): THREE.Vector3 => {
    const point = landmarkByName.get(name);
    if (!point) throw new Error('HUMANOID_FACE_LANDMARK_MISSING:' + name);
    return input.headBone.worldToLocal(new THREE.Vector3(
      point[0] * input.bodyScale.x,
      point[1] * input.verticalScale,
      (point[2] + forwardOffset) * input.bodyScale.z,
    ));
  };
  const featureSphere = (name: string, landmark: string, scale: THREE.Vector3, forwardOffset = 0) => {
    const geometry = new THREE.SphereGeometry(1, radialSegments, verticalSegments);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, featureMaterial);
    mesh.name = name;
    mesh.position.copy(featurePoint(landmark, forwardOffset));
    mesh.scale.copy(scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    eyeRoot.add(mesh);
    facialFeatureCount++;
  };

  for (const side of ['left', 'right'] as const) {
    const point = landmarkByName.get(side + '-eye-center') ??
      (side === 'left' ? [-0.052, 1.815, 0.145] as const : [0.052, 1.815, 0.145] as const);
    // The landmark adapter bounds input coordinates; clamp the final centers again
    // so a difficult oblique reference cannot detach an eye from the cranial mass.
    const eyeWorldPosition = new THREE.Vector3(
      THREE.MathUtils.clamp(point[0], -0.095, 0.095) * input.bodyScale.x,
      THREE.MathUtils.clamp(point[1], 1.76, 1.86) * input.verticalScale,
      THREE.MathUtils.clamp(point[2], 0.105, 0.19) * input.bodyScale.z,
    );
    const eye = new THREE.Group();
    eye.name = 'MUNGIL_Eye_' + side;
    eye.position.copy(input.headBone.worldToLocal(eyeWorldPosition));
    eye.quaternion.copy(eyeOrientation);
    eye.userData.mungilRestQuaternion = eyeOrientation.toArray();
    eye.userData.mungilEyePose = { gazeYawDeg: 0, gazePitchDeg: 0, blink: 0 };
    eyeRoot.add(eye);

    const sclera = new THREE.Mesh(scleraGeometry, scleraMaterial);
    sclera.name = 'Sclera_' + side;
    sclera.scale.setScalar(eyeRadius);
    sclera.castShadow = true;
    sclera.receiveShadow = true;
    eye.add(sclera);

    const irisRadius = eyeRadius * 0.46;
    const irisRim = new THREE.Mesh(irisRimGeometry, irisRimMaterial);
    irisRim.name = 'IrisRim_' + side;
    irisRim.scale.set(irisRadius, irisRadius, irisRadius);
    irisRim.position.z = eyeRadius * 0.79;
    eye.add(irisRim);

    const iris = new THREE.Mesh(irisGeometry, side === 'left' ? leftIrisMaterial : rightIrisMaterial);
    iris.name = 'Iris_' + side;
    iris.scale.setScalar(irisRadius);
    iris.position.z = eyeRadius * 0.80;
    eye.add(iris);

    const pupil = new THREE.Mesh(pupilGeometry, pupilMaterial);
    pupil.name = 'Pupil_' + side;
    pupil.scale.setScalar(eyeRadius * 0.205);
    pupil.position.z = eyeRadius * 1.12;
    eye.add(pupil);

    const highlight = new THREE.Mesh(highlightGeometry, highlightMaterial);
    highlight.name = 'CornealHighlight_' + side;
    highlight.scale.setScalar(eyeRadius * 0.075);
    highlight.position.set(-eyeRadius * 0.11, eyeRadius * 0.17, eyeRadius * 1.23);
    eye.add(highlight);

    const upperLid = new THREE.Mesh(upperLidGeometry, eyelidMaterial);
    upperLid.name = 'UpperEyelidContour_' + side;
    eye.add(upperLid);
    const lowerLid = new THREE.Mesh(lowerLidGeometry, eyelidMaterial);
    lowerLid.name = 'LowerEyelidContour_' + side;
    eye.add(lowerLid);
    eyeCount += 1;
  }

  // Low-profile facial forms sit just above the shared craniofacial surface.
  // They follow the same canonical landmarks used by Loomis/Asaro construction
  // and by the consented reference-fit adapter.
  const unitScale = bodyUnitScale * cranialScale;
  featureSphere('NoseBridge', 'nose-bridge', new THREE.Vector3(0.008, 0.026, 0.009).multiplyScalar(unitScale), 0.012);
  featureSphere('NoseTip', 'nose-tip', new THREE.Vector3(0.012, 0.010, 0.012).multiplyScalar(unitScale), 0.012);
  featureSphere('NoseWing_left', 'left-alare', new THREE.Vector3(0.007, 0.006, 0.008).multiplyScalar(unitScale), 0.008);
  featureSphere('NoseWing_right', 'right-alare', new THREE.Vector3(0.007, 0.006, 0.008).multiplyScalar(unitScale), 0.008);
  featureSphere('Ear_left', 'left-ear-attachment', new THREE.Vector3(0.012, 0.027, 0.012).multiplyScalar(unitScale), 0.002);
  featureSphere('Ear_right', 'right-ear-attachment', new THREE.Vector3(0.012, 0.027, 0.012).multiplyScalar(unitScale), 0.002);

  const lipCurve = (names: readonly [string, string, string], offset: number) => new THREE.CatmullRomCurve3(
    names.map((name) => featurePoint(name, offset)),
  );
  for (const [name, points, radius] of [
    ['UpperLipContour', ['left-mouth-corner', 'upper-lip-center', 'right-mouth-corner'], 0.0026],
    ['LowerLipContour', ['left-mouth-corner', 'lower-lip-center', 'right-mouth-corner'], 0.0031],
  ] as const) {
    const curve = lipCurve(points, 0.008);
    const geometry = new THREE.TubeGeometry(curve, 14, radius * unitScale, 5, false);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, lipMaterial);
    mesh.name = name;
    mesh.castShadow = true;
    eyeRoot.add(mesh);
    facialFeatureCount++;
  }

  for (const side of ['left', 'right'] as const) {
    const sign = side === 'left' ? -1 : 1;
    const eyePoint = featurePoint(side + '-eye-center', 0.008);
    const browStart = eyePoint.clone().add(new THREE.Vector3(sign * -0.025 * unitScale, 0.018 * unitScale, 0));
    const browMid = eyePoint.clone().add(new THREE.Vector3(sign * 0.002 * unitScale, 0.026 * unitScale, 0.002 * unitScale));
    const browEnd = eyePoint.clone().add(new THREE.Vector3(sign * 0.026 * unitScale, 0.018 * unitScale, 0));
    const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([browStart, browMid, browEnd]), 10, 0.0028 * unitScale, 5, false);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, browMaterial);
    mesh.name = 'Eyebrow_' + side;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    eyeRoot.add(mesh);
    facialFeatureCount++;
  }

  input.headBone.updateWorldMatrix(true, true);
  return { geometries, materials, eyeCount, facialFeatureCount };
}

/**
 * Applies a bounded, non-biometric runtime eye pose to the generated PBR eye
 * assemblies. This is animation control only; it does not infer identity or
 * facial expression from a camera or source image.
 */
export function applyHumanoidEyePose(asset: HumanoidAsset, pose: HumanoidEyePose = {}): void {
  if (!asset?.root || !asset.bones?.get('Head')) throw new TypeError('HUMANOID_EYE_POSE_ASSET_REQUIRED');
  if (!pose || typeof pose !== 'object' || Array.isArray(pose)) throw new TypeError('HUMANOID_EYE_POSE_INPUT_INVALID');
  const readFinite = (name: keyof HumanoidEyePose, value: number | undefined, fallback: number): number => {
    if (value === undefined) return fallback;
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError('HUMANOID_EYE_POSE_' + String(name).toUpperCase() + '_INVALID');
    return value;
  };
  const yawDeg = THREE.MathUtils.clamp(readFinite('gazeYawDeg', pose.gazeYawDeg, 0), -30, 30);
  const pitchDeg = THREE.MathUtils.clamp(readFinite('gazePitchDeg', pose.gazePitchDeg, 0), -20, 20);
  const blinkBySide = {
    left: THREE.MathUtils.clamp(readFinite('blinkLeft', pose.blinkLeft, 0), 0, 1),
    right: THREE.MathUtils.clamp(readFinite('blinkRight', pose.blinkRight, 0), 0, 1),
  } as const;
  const head = asset.bones.get('Head')!;
  const faceRoot = head.getObjectByName('MUNGIL_ProceduralEyeDetails');
  if (!faceRoot) {
    if (pose.gazeYawDeg === undefined && pose.gazePitchDeg === undefined && pose.blinkLeft === undefined && pose.blinkRight === undefined) return;
    throw new Error('HUMANOID_EYE_POSE_UNSUPPORTED_FOR_ART_STYLE');
  }
  const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(yawDeg));
  const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(pitchDeg));
  for (const side of ['left', 'right'] as const) {
    const eye = faceRoot.getObjectByName('MUNGIL_Eye_' + side);
    if (!eye) throw new Error('HUMANOID_EYE_POSE_ASSEMBLY_MISSING:' + side);
    const rest = eye.userData.mungilRestQuaternion;
    if (!Array.isArray(rest) || rest.length !== 4 || !rest.every((part) => typeof part === 'number' && Number.isFinite(part))) {
      throw new Error('HUMANOID_EYE_POSE_REST_TRANSFORM_MISSING:' + side);
    }
    eye.quaternion.fromArray(rest as number[]).multiply(yaw).multiply(pitch);
    const blink = blinkBySide[side];
    // Scale only the eye assembly vertically; the eye group and all source
    // geometry remain unchanged and the neutral pose is exactly reproducible.
    eye.scale.set(1, 1 - blink * 0.92, 1);
    eye.userData.mungilEyePose = { gazeYawDeg: yawDeg, gazePitchDeg: pitchDeg, blink };
  }
  asset.root.updateMatrixWorld(true);
}


interface ProceduralHandFootResources {
  readonly geometries: THREE.BufferGeometry[];
  readonly materials: THREE.Material[];
  readonly handCount: number;
  readonly fingerCount: number;
  readonly footCount: number;
  readonly toeCount: number;
  readonly fingerPhalangeCount: number;
  readonly toePhalangeCount: number;
}

interface EllipsoidInstance {
  readonly position: THREE.Vector3;
  readonly scale: THREE.Vector3;
  readonly rotation: THREE.Quaternion;
}

/** Merges low-poly ellipsoid details into one mesh per anatomical surface. */
function mergeEllipsoidInstances(
  source: THREE.BufferGeometry,
  instances: readonly EllipsoidInstance[],
): THREE.BufferGeometry {
  if (instances.length === 0) throw new RangeError('HUMANOID_APPENDAGE_INSTANCES_REQUIRED');
  const parts: THREE.BufferGeometry[] = [];
  try {
    for (const instance of instances) {
      const geometry = source.clone();
      geometry.applyMatrix4(new THREE.Matrix4().compose(instance.position, instance.rotation, instance.scale));
      parts.push(geometry);
    }
    const merged = mergeGeometries(parts, false);
    if (!merged) throw new Error('HUMANOID_APPENDAGE_GEOMETRY_MERGE_FAILED');
    return merged;
  } finally {
    parts.forEach((geometry) => geometry.dispose());
  }
}

/**
 * Adds bounded five-digit hand and five-toe details to the existing wrist/foot
 * bones. Details follow the existing limb transforms; no extra skeleton or
 * parallel finger runtime is created.
 */
function createProceduralHandFootDetails(input: {
  bones: ReadonlyMap<string, THREE.Bone>;
  bodyScale: { x: number; y: number; z: number };
  verticalScale: number;
  skinColor: THREE.Color;
  qualityTier: HumanoidQualityTier;
  artStyle: HumanoidArtStyle;
}): ProceduralHandFootResources {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const realistic = input.artStyle === 'realistic' || input.artStyle === 'semi_realistic';
  if (!realistic) return {
    geometries, materials, handCount: 0, fingerCount: 0, footCount: 0, toeCount: 0,
    fingerPhalangeCount: 0, toePhalangeCount: 0,
  };

  const radialSegments = input.qualityTier === 'mobile' ? 8 : input.qualityTier === 'hero' ? 10 : 12;
  const verticalSegments = Math.max(6, radialSegments - 2);
  const unitScale = Math.min(input.bodyScale.x, input.verticalScale, input.bodyScale.z);
  const source = new THREE.SphereGeometry(1, radialSegments, verticalSegments);
  const skinMaterial = new THREE.MeshStandardMaterial({ color: input.skinColor, roughness: 0.66, metalness: 0 });
  const nailMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(input.skinColor).lerp(new THREE.Color(0xe9d8ca), 0.58),
    roughness: 0.48,
    metalness: 0,
  });
  materials.push(skinMaterial, nailMaterial);

  const xAxis = new THREE.Vector3(1, 0, 0);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const makeHandInstances = (sign: number) => {
    const fingers = [
      { base: new THREE.Vector3(sign * 0.04 * input.bodyScale.x, -0.025 * input.verticalScale, 0.035 * input.bodyScale.z), length: 0.052, radius: 0.0090, angle: sign > 0 ? -0.48 : 0.48 },
      { base: new THREE.Vector3(sign * 0.07 * input.bodyScale.x, -0.018 * input.verticalScale, 0.065 * input.bodyScale.z), length: 0.072, radius: 0.0080, angle: sign > 0 ? -0.05 : 0.05 },
      { base: new THREE.Vector3(sign * 0.07 * input.bodyScale.x, -0.018 * input.verticalScale, 0.015 * input.bodyScale.z), length: 0.078, radius: 0.0082, angle: 0 },
      { base: new THREE.Vector3(sign * 0.064 * input.bodyScale.x, -0.020 * input.verticalScale, -0.030 * input.bodyScale.z), length: 0.068, radius: 0.0076, angle: sign > 0 ? 0.04 : -0.04 },
      { base: new THREE.Vector3(sign * 0.053 * input.bodyScale.x, -0.024 * input.verticalScale, -0.068 * input.bodyScale.z), length: 0.054, radius: 0.0066, angle: sign > 0 ? 0.12 : -0.12 },
    ];
    const skin: EllipsoidInstance[] = [];
    const nails: EllipsoidInstance[] = [];
    const phalangesPerFinger = [2, 3, 3, 3, 3] as const;
    for (const [fingerIndex, finger] of fingers.entries()) {
      const length = finger.length * unitScale;
      const radius = finger.radius * unitScale;
      const direction = new THREE.Vector3(sign, 0, 0).applyAxisAngle(yAxis, finger.angle).normalize();
      const rotation = new THREE.Quaternion().setFromUnitVectors(xAxis, direction);
      const isThumb = fingerIndex === 0;
      const centers = isThumb ? [0.29, 0.73] : [0.19, 0.48, 0.79];
      const halfLengths = isThumb ? [0.30, 0.27] : [0.25, 0.24, 0.20];
      const radiusFactors = isThumb ? [1, 0.84] : [1, 0.91, 0.79];
      for (let segment = 0; segment < phalangesPerFinger[fingerIndex]; segment += 1) {
        skin.push({
          position: finger.base.clone().addScaledVector(direction, length * centers[segment]),
          scale: new THREE.Vector3(
            length * halfLengths[segment],
            radius * radiusFactors[segment],
            radius * radiusFactors[segment] * 0.92,
          ),
          rotation,
        });
        if (segment < phalangesPerFinger[fingerIndex] - 1) {
          const jointAt = isThumb ? 0.51 : segment === 0 ? 0.335 : 0.635;
          const jointRadius = radius * (isThumb ? 0.91 : 0.88);
          skin.push({
            position: finger.base.clone().addScaledVector(direction, length * jointAt),
            scale: new THREE.Vector3(length * 0.075, jointRadius, jointRadius * 0.94),
            rotation,
          });
        }
      }
      nails.push({
        position: finger.base.clone().addScaledVector(direction, length * 0.94).addScaledVector(yAxis, radius * 0.58),
        scale: new THREE.Vector3(length * 0.105, radius * 0.15, radius * 0.46),
        rotation,
      });
    }
    return { skin, nails, phalangesPerFinger, phalangeCount: phalangesPerFinger.reduce((sum, count) => sum + count, 0) };
  };

  const makeToeInstances = (sign: number) => {
    const lengths = [0.069, 0.060, 0.053, 0.046, 0.039] as const;
    const radii = [0.0105, 0.0090, 0.0080, 0.0071, 0.0062] as const;
    const skin: EllipsoidInstance[] = [];
    const nails: EllipsoidInstance[] = [];
    const phalangesPerToe = [2, 3, 3, 3, 3] as const;
    for (let i = 0; i < 5; i += 1) {
      const offsetX = (-sign * 0.024 + sign * 0.015 * i) * input.bodyScale.x;
      const length = lengths[i]! * unitScale;
      const radius = radii[i]! * unitScale;
      const spread = (i - 2) * 0.055 * sign;
      const direction = new THREE.Vector3(spread, 0, 1).normalize();
      const rotation = new THREE.Quaternion().setFromUnitVectors(xAxis, direction);
      const base = new THREE.Vector3(offsetX, -0.004 * input.verticalScale, 0);
      const isHallux = i === 0;
      const centers = isHallux ? [0.30, 0.75] : [0.20, 0.51, 0.81];
      const halfLengths = isHallux ? [0.31, 0.27] : [0.25, 0.24, 0.19];
      const radiusFactors = isHallux ? [1, 0.84] : [1, 0.9, 0.78];
      for (let segment = 0; segment < phalangesPerToe[i]; segment += 1) {
        skin.push({
          position: base.clone().addScaledVector(direction, length * centers[segment]),
          scale: new THREE.Vector3(
            length * halfLengths[segment],
            radius * 0.78 * radiusFactors[segment],
            radius * radiusFactors[segment],
          ),
          rotation,
        });
        if (segment < phalangesPerToe[i] - 1) {
          const jointAt = isHallux ? 0.53 : segment === 0 ? 0.36 : 0.67;
          const jointRadius = radius * 0.76 * (isHallux ? 0.9 : 0.86);
          skin.push({
            position: base.clone().addScaledVector(direction, length * jointAt),
            scale: new THREE.Vector3(length * 0.075, jointRadius, jointRadius * 0.92),
            rotation,
          });
        }
      }
      nails.push({
        position: base.clone().addScaledVector(direction, length * 0.94).addScaledVector(yAxis, radius * 0.70),
        scale: new THREE.Vector3(length * 0.12, radius * 0.15, radius * 0.48),
        rotation,
      });
    }
    return { skin, nails, phalangesPerToe, phalangeCount: phalangesPerToe.reduce((sum, count) => sum + count, 0) };
  };

  let handCount = 0;
  let footCount = 0;
  let fingerPhalangeCount = 0;
  let toePhalangeCount = 0;
  try {
    for (const [side, sign] of [['Left', 1], ['Right', -1]] as const) {
      const handBone = input.bones.get(side + 'Hand');
      const toesBone = input.bones.get(side + 'Toes');
      if (!handBone || !toesBone) throw new Error('HUMANOID_APPENDAGE_BONE_MISSING:' + side);

      const handInstances = makeHandInstances(sign);
      const handSkin = mergeEllipsoidInstances(source, handInstances.skin);
      geometries.push(handSkin);
      const handNails = mergeEllipsoidInstances(source, handInstances.nails);
      geometries.push(handNails);
      const handMesh = new THREE.Mesh(handSkin, skinMaterial);
      handMesh.name = 'HandDigits_' + side;
      handMesh.userData.digits = 5;
      handMesh.userData.phalangesPerDigit = handInstances.phalangesPerFinger;
      handMesh.userData.phalangeSegmentCount = handInstances.phalangeCount;
      fingerPhalangeCount += handInstances.phalangeCount;
      handMesh.castShadow = true;
      handMesh.receiveShadow = true;
      const handNailMesh = new THREE.Mesh(handNails, nailMaterial);
      handNailMesh.name = 'HandNails_' + side;
      handNailMesh.castShadow = true;
      handBone.add(handMesh, handNailMesh);
      handCount += 1;

      const toeInstances = makeToeInstances(sign);
      const toeSkin = mergeEllipsoidInstances(source, toeInstances.skin);
      geometries.push(toeSkin);
      const toeNails = mergeEllipsoidInstances(source, toeInstances.nails);
      geometries.push(toeNails);
      const toeMesh = new THREE.Mesh(toeSkin, skinMaterial);
      toeMesh.name = 'FootDigits_' + side;
      toeMesh.userData.digits = 5;
      toeMesh.userData.phalangesPerDigit = toeInstances.phalangesPerToe;
      toeMesh.userData.phalangeSegmentCount = toeInstances.phalangeCount;
      toePhalangeCount += toeInstances.phalangeCount;
      toeMesh.castShadow = true;
      toeMesh.receiveShadow = true;
      const toeNailMesh = new THREE.Mesh(toeNails, nailMaterial);
      toeNailMesh.name = 'ToeNails_' + side;
      toeNailMesh.castShadow = true;
      toesBone.add(toeMesh, toeNailMesh);
      footCount += 1;
    }
  } catch (error) {
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    throw error;
  } finally {
    source.dispose();
  }
  return {
    geometries, materials, handCount, fingerCount: handCount * 5, footCount, toeCount: footCount * 5,
    fingerPhalangeCount, toePhalangeCount,
  };
}

export function generateHumanoidAsset(options: HumanoidGenerationOptions): HumanoidAsset {
  if (!options || typeof options.prompt !== 'string') throw new TypeError('HUMANOID_PROMPT_MUST_BE_A_STRING');
  if (options.seed !== undefined && !Number.isSafeInteger(options.seed)) throw new RangeError('HUMANOID_SEED_MUST_BE_A_SAFE_INTEGER');
  if (options.qualityTier !== undefined && !['mobile', 'hero', 'cinematic'].includes(options.qualityTier)) {
    throw new RangeError('HUMANOID_QUALITY_TIER_UNSUPPORTED');
  }
  if (options.artStyle !== undefined && !['stylized', 'anime', 'lowpoly', 'cyberpunk', 'semi_realistic', 'realistic'].includes(options.artStyle)) {
    throw new RangeError('HUMANOID_ART_STYLE_UNSUPPORTED');
  }
  if (options.bodyType !== undefined && !['athletic', 'slender', 'broad', 'heavy', 'chibi'].includes(options.bodyType)) {
    throw new RangeError('HUMANOID_BODY_TYPE_UNSUPPORTED');
  }
  const prompt = options.prompt.trim().slice(0, 500);
  if (!prompt) throw new Error('HUMANOID_PROMPT_REQUIRED');
  const seed = hashSeed(prompt, options.seed ?? 2026);
  const random = seededRandom(seed);
  const qualityTier = options.qualityTier ?? 'hero';
  const artStyle = options.artStyle ?? 'stylized';
  const bodyType = options.bodyType ?? (
    /chibi|mini|cute/i.test(prompt) ? 'chibi' :
    /tank|heavy|golem|brute/i.test(prompt) ? 'heavy' :
    /knight|warrior|guardian|armou?r/i.test(prompt) ? 'broad' : 'athletic'
  );
  const constructionPlan = buildConstructiveDrawingPlan(prompt, seed);
  const loomis = constructionPlan.loomisMetrics;
  const craniofacialConstruction = buildCraniofacialConstruction({
    headUnits: loomis.headUnits,
    jawWedgeRatio: loomis.jawWedgeRatio,
    cranialYawDeg: loomis.cranialYawDeg,
    cranialPitchDeg: loomis.cranialPitchDeg,
    referenceFace: options.faceLandmarkReference,
  });
  // Gentle bounded shoulder/width modulation derived from Loomis/shape-language metrics (preserves rig height & LOD invariants)
  const loomisWidthFactor = Math.max(0.96, Math.min(1.04, 1 + (loomis.shoulderToPelvisRatio - 1.25) * 0.12));
  const segments = QUALITY_SEGMENTS[qualityTier];
  const baseBodyScale = bodyType === 'chibi' ? { x: 1.12, y: 0.86, z: 1.05 } :
    bodyType === 'slender' ? { x: 0.86, y: 1.02, z: 0.9 } :
    bodyType === 'broad' ? { x: 1.16, y: 1.0, z: 1.08 } :
    bodyType === 'heavy' ? { x: 1.24, y: 0.96, z: 1.18 } : { x: 1, y: 1, z: 1 };
  const bodyScale = {
    x: baseBodyScale.x * loomisWidthFactor,
    y: baseBodyScale.y,
    z: baseBodyScale.z,
  };
  const palette = {
    skin: new THREE.Color(0xf1c7a5),
    outfit: new THREE.Color(0x263b55),
    hair: new THREE.Color(0x241b26),
    armor: new THREE.Color(0x9ba9b8),
    accent: new THREE.Color(0xe7b84b),
  };
  const hue = random();
  if (artStyle === 'anime') {
    palette.outfit.setHSL((0.55 + hue * 0.08) % 1, 0.68, 0.42);
    palette.accent.setHSL((0.08 + hue * 0.12) % 1, 0.82, 0.58);
  } else if (artStyle === 'cyberpunk') {
    palette.outfit.setHSL((0.72 + hue * 0.1) % 1, 0.72, 0.22);
    palette.accent.setHSL(0.49, 0.95, 0.58);
  } else if (artStyle === 'lowpoly') {
    palette.outfit.setHSL((0.28 + hue * 0.18) % 1, 0.48, 0.38);
    palette.accent.setHSL(0.12, 0.72, 0.58);
  } else if (artStyle === 'semi_realistic' || artStyle === 'realistic') {
    palette.outfit.setHSL((0.58 + hue * 0.06) % 1, 0.38, 0.28);
    palette.skin.setHSL(0.07 + random() * 0.025, 0.36, 0.68);
    palette.hair.setHSL(0.07 + random() * 0.08, 0.24, 0.16);
  } else {
    palette.outfit.setHSL((0.52 + hue * 0.12) % 1, 0.48, 0.34);
    palette.accent.setHSL(0.12 + hue * 0.08, 0.72, 0.58);
  }

  const usePhysicalSurfaceMaps = artStyle === 'realistic' || artStyle === 'semi_realistic';
  // Continuous PBR detail stays above the coarse sprite-grid scale, even on mobile.
  // Four semantic material sets at 128² remain bounded to roughly 1.25 MiB of RGBA texels.
  const surfaceSize = qualityTier === 'mobile' ? 128 : qualityTier === 'hero' ? 192 : 256;
  let surfaceMaps: Record<'skin' | 'cloth' | 'hair' | 'metal', ProceduralSurfaceMapSet> | null = null;
  const disposeSurfaceMaps = () => { if (surfaceMaps) Object.values(surfaceMaps).forEach((maps) => maps.dispose()); };
  const makeMaterial = (roughness: number, metalness: number) =>
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness,
      metalness,
      flatShading: artStyle === 'lowpoly',
    });
  const materials = usePhysicalSurfaceMaps
    ? [
        makeMaterial(0.48, 0.015),
        makeMaterial(0.86, 0.005),
        makeMaterial(0.57, 0.005),
        makeMaterial(0.29, 0.82),
      ]
    : [makeMaterial(artStyle === 'cyberpunk' ? 0.68 : 0.82, artStyle === 'cyberpunk' ? 0.18 : 0.06)];

  const verticalScale = bodyScale.y * 0.925;
  const rig = createHumanoidSkeleton();
  scaleRigBonePositions(rig.bones, new THREE.Vector3(bodyScale.x, verticalScale, bodyScale.z));
  const gestureRigResult = applyGestureCenterlineToRig(
    rig.bones,
    verticalScale,
    bodyScale.x,
    loomis,
    seed,
  );
  const centerlineSamples = [0.72, 0.94, 1.12, 1.34, 1.51, 1.65, 1.79, 2.015].map((inputY) => ({
    inputY,
    offsetX: sampleHumanoidGestureCenterline(loomis, seed, inputY),
  }));
  const proceduralConstructionPose = {
    schemaVersion: 1,
    method: 'bounded-loomis-vilppu-centerline-offset',
    applied: true,
    lineOfActionKind: loomis.lineOfActionKind,
    ribcageTiltDeg: loomis.ribcageTiltDeg,
    pelvisCounterTiltDeg: loomis.pelvisCounterTiltDeg,
    maxAbsInputOffsetX: Math.max(...centerlineSamples.map((sample) => Math.abs(sample.offsetX))),
    adjustedBoneCount: gestureRigResult.adjustedBoneCount,
    maxAbsRigWorldOffset: gestureRigResult.maxAbsWorldOffset,
    centerlineSamples,
  };
  const root = new THREE.Group();
  root.name = 'MUNGIL_Humanoid';
  root.userData.generator = 'MUNGIL Professional Humanoid Generator';
  root.userData.seed = seed;
  root.userData.qualityTier = qualityTier;
  root.userData.artStyle = artStyle;
  root.userData.humanoidBoneMap = [...BONE_NAMES];
  root.userData.geometryMethod = 'smooth-metaball-isosurface';
  root.userData.surfacePipeline = usePhysicalSurfaceMaps ? 'MUNGIL_SEMANTIC_REGION_PBR_MAPS_V2' : 'vertex-color-standard-material';
  root.userData.surfaceSeed = seed;
  root.userData.surfaceMapResolution = usePhysicalSurfaceMaps ? surfaceSize : 0;
  root.userData.surfaceSampling = usePhysicalSurfaceMaps ? 'pending-pbr-maps' : 'vertex-color-smooth-geometry';
  root.userData.surfaceMaterialRegions = usePhysicalSurfaceMaps ? ['skin', 'cloth', 'hair', 'metal'] : ['default'];
  root.userData.constructionPlan = constructionPlan;
  root.userData.loomisSpec = loomis;
  root.userData.craniofacialConstruction = craniofacialConstruction;
  root.userData.proceduralConstructionPose = proceduralConstructionPose;
  root.add(rig.rootBone);
  root.updateMatrixWorld(true);
  const boneIndex = new Map(rig.bones.map((bone, index) => [bone.name, index]));

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const groups: Array<{ start: number; count: number; material: number }> = [];
  const semanticSwatches = usePhysicalSurfaceMaps ? [palette.skin, palette.outfit, palette.hair, palette.armor] : null;

  const appendPart = (geometry: THREE.BufferGeometry, materialIndex: number, weightForVertex: WeightFunction, transform: THREE.Matrix4) => {
    geometry.applyMatrix4(transform);
    const pos = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const color = geometry.getAttribute('color');
    const uv = geometry.getAttribute('uv');
    const vertexCount = Number.isFinite(geometry.drawRange.count)
      ? Math.min(pos.count, geometry.drawRange.count)
      : pos.count;
    const baseVertex = positions.length / 3;
    for (let i = 0; i < vertexCount; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i);
      const n = new THREE.Vector3().fromBufferAttribute(normal, i);
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
      colors.push(clamp(color?.getX(i) ?? 1, 0, 1), clamp(color?.getY(i) ?? 1, 0, 1), clamp(color?.getZ(i) ?? 1, 0, 1));
      uvs.push(uv?.getX(i) ?? 0, uv?.getY(i) ?? 0);
      const weights = normalizedInfluences(weightForVertex(p), boneIndex);
      skinIndices.push(...weights.indices);
      skinWeights.push(...weights.weights);
    }
    const sourceIndex = geometry.index;
    const indexCount = sourceIndex
      ? (Number.isFinite(geometry.drawRange.count) ? Math.min(sourceIndex.count, geometry.drawRange.count) : sourceIndex.count)
      : vertexCount;
    if (indexCount % 3 !== 0) {
      geometry.dispose();
      throw new Error('HUMANOID_SOURCE_TRIANGLE_INDEX_COUNT_INVALID');
    }
    const triangleCount = indexCount / 3;
    let activeMaterial = materialIndex;
    let activeStart = indices.length;
    const flushGroup = () => {
      const count = indices.length - activeStart;
      if (count > 0) groups.push({ start: activeStart, count, material: activeMaterial });
    };
    for (let triangle = 0; triangle < triangleCount; triangle++) {
      const offset = triangle * 3;
      const a = sourceIndex ? sourceIndex.getX(offset) : offset;
      const b = sourceIndex ? sourceIndex.getX(offset + 1) : offset + 1;
      const c = sourceIndex ? sourceIndex.getX(offset + 2) : offset + 2;
      let triangleMaterial = materialIndex;
      if (usePhysicalSurfaceMaps && color && semanticSwatches) {
        const r = (color.getX(a) + color.getX(b) + color.getX(c)) / 3;
        const g = (color.getY(a) + color.getY(b) + color.getY(c)) / 3;
        const blue = (color.getZ(a) + color.getZ(b) + color.getZ(c)) / 3;
        let nearest = 0;
        let nearestDistance = Number.POSITIVE_INFINITY;
        for (let candidate = 0; candidate < semanticSwatches.length; candidate++) {
          const swatch = semanticSwatches[candidate]!;
          const dr = r - swatch.r, dg = g - swatch.g, db = blue - swatch.b;
          const distance = dr * dr + dg * dg + db * db;
          if (distance < nearestDistance) { nearestDistance = distance; nearest = candidate; }
        }
        triangleMaterial = nearest;
      }
      if (triangleMaterial !== activeMaterial) {
        flushGroup();
        activeMaterial = triangleMaterial;
        activeStart = indices.length;
      }
      indices.push(baseVertex + a, baseVertex + b, baseVertex + c);
    }
    flushGroup();
    geometry.dispose();
  };

  const segmentsForRig = rig.bones.flatMap((bone) => {
    if (!(bone.parent instanceof THREE.Bone)) return [];
    const startPoint = new THREE.Vector3();
    const endPoint = new THREE.Vector3();
    bone.parent.getWorldPosition(startPoint);
    bone.getWorldPosition(endPoint);
    return [{ name: bone.name, start: startPoint, end: endPoint }];
  });
  const nearestNames = new Array<string>(4);
  const nearestDistances = new Float64Array(4);
  const nearestBoneWeights: WeightFunction = (point) => {
    let count = 0;
    for (const segment of segmentsForRig) {
      const distance = distanceSquaredToSegment(point, segment.start, segment.end);
      let insertAt = count;
      for (let i = 0; i < count; i++) {
        if (distance < nearestDistances[i]!) { insertAt = i; break; }
      }
      if (insertAt >= 4) continue;
      const nextCount = Math.min(4, count + 1);
      for (let i = nextCount - 1; i > insertAt; i--) {
        nearestDistances[i] = nearestDistances[i - 1]!;
        nearestNames[i] = nearestNames[i - 1]!;
      }
      nearestDistances[insertAt] = distance;
      nearestNames[insertAt] = segment.name;
      count = nextCount;
    }
    const raw0 = 1 / Math.max(0.0004, nearestDistances[0]!);
    const raw1 = 1 / Math.max(0.0004, nearestDistances[1]!);
    const raw2 = 1 / Math.max(0.0004, nearestDistances[2]!);
    const raw3 = 1 / Math.max(0.0004, nearestDistances[3]!);
    const total = raw0 + raw1 + raw2 + raw3;
    return [
      [nearestNames[0]!, raw0 / total],
      [nearestNames[1]!, raw1 / total],
      [nearestNames[2]!, raw2 / total],
      [nearestNames[3]!, raw3 / total],
    ];
  };

  // Smooth isosurface construction blends the torso, neck, limbs and hands into one continuous surface.
  // The selected tier controls voxel resolution and a hard polygon-buffer ceiling for mobile memory safety.
  const marchingResolution = Math.max(32, Math.round(segments.radial * 2.3));
  const maxPolyCount = qualityTier === 'mobile' ? 32_000 : qualityTier === 'hero' ? 80_000 : 130_000;
  const field = new MarchingCubes(
    marchingResolution,
    materials[0]!,
    true,
    true,
    maxPolyCount
  );
  field.position.set(0, 1.05 * verticalScale, 0);
  field.scale.set(1.35 * bodyScale.x, 1.15 * verticalScale, 1.25 * bodyScale.z);
  field.isolation = 80;
  field.reset();

  const addBall = (x: number, y: number, z: number, strength: number, color: THREE.Color) => {
    const gestureX = x + sampleHumanoidGestureCenterline(loomis, seed, y);
    const fx = clamp((gestureX / 1.35 + 1) * 0.5, 0, 1);
    const fy = clamp((y + 0.1) / 2.3, 0, 1);
    const fz = clamp((z / 1.25 + 1) * 0.5, 0, 1);
    field.addBall(fx, fy, fz, strength, 12, color);
  };
  const cranialScale = Math.max(0.78, Math.min(1.22, 7.5 / loomis.headUnits));
  const cranialYawRad = loomis.cranialYawDeg * Math.PI / 180;
  const cranialPitchRad = loomis.cranialPitchDeg * Math.PI / 180;
  const addHeadBall = (x: number, y: number, z: number, strength: number, color: THREE.Color) => {
    const sx = x * cranialScale;
    const sy = (y - 1.79) * cranialScale;
    const sz = z * cranialScale;
    const pitchedY = sy * Math.cos(cranialPitchRad) - sz * Math.sin(cranialPitchRad);
    const pitchedZ = sy * Math.sin(cranialPitchRad) + sz * Math.cos(cranialPitchRad);
    const yawedX = sx * Math.cos(cranialYawRad) + pitchedZ * Math.sin(cranialYawRad);
    const yawedZ = -sx * Math.sin(cranialYawRad) + pitchedZ * Math.cos(cranialYawRad);
    addBall(yawedX, 1.79 + pitchedY, yawedZ, strength, color);
  };
  const skinColor = palette.skin;
  const outfitColor = palette.outfit;
  const hairColor = palette.hair;
  const armorColor = palette.armor;
  const accentColor = palette.accent;
  const armorEnabled = options.includeArmor ?? /armor|armour|knight|paladin|guardian/i.test(prompt);
  const capeEnabled = options.includeCape ?? /cape|cloak|mantle/i.test(prompt);
  const headStrength = bodyType === 'chibi' ? 1.35 : 0.78;
  const torsoStrength = bodyType === 'heavy' ? 0.95 : 0.72;

  // Pelvis, abdomen, chest, upper chest, neck and head.
  addBall(0, 0.94, -0.005, torsoStrength * 0.82, outfitColor);
  addBall(0, 1.12, 0, torsoStrength * 0.88, outfitColor);
  addBall(0, 1.34, 0, torsoStrength * 1.15, outfitColor);
  addBall(0, 1.51, 0, torsoStrength * 0.94, armorEnabled ? armorColor : outfitColor);
  addBall(0, 1.65, 0, 0.24, skinColor);
  addHeadBall(0, 1.79, 0, headStrength, skinColor);
  addHeadBall(0, 1.72, 0.07, 0.22, skinColor);
  addHeadBall(0, 1.78, 0.145, 0.055, skinColor);
  addHeadBall(0, 1.91, -0.015, 0.48, hairColor);
  addHeadBall(0, 1.82, -0.105, 0.27, hairColor);
  addHeadBall(0, 1.86, -0.245, 0.34, hairColor);
  addHeadBall(0, 1.70, -0.235, 0.22, hairColor);
  addHeadBall(0, 2.015, -0.085, 0.24, hairColor);

  // Loomis jaw wedge, Asaro cheek/brow planes and Reilly facial rhythm masses.
  // They feed the existing isosurface owner; no parallel mesh or rig is created.
  for (const mass of craniofacialConstruction.masses) {
    addBall(mass.x, mass.y, mass.z, mass.strength, skinColor);
  }

  // Eyes, brows, ears and optional hair silhouettes.
  const useDetailedEyes = artStyle === 'realistic' || artStyle === 'semi_realistic';
  for (const sign of [-1, 1]) {
    if (!useDetailedEyes) {
      addHeadBall(sign * 0.052, 1.815, 0.13, 0.026, hairColor);
      addHeadBall(sign * 0.052, 1.815, 0.151, 0.012, accentColor);
    }
    addHeadBall(sign * 0.132, 1.80, 0, 0.075, skinColor);
  }
  if (/ponytail|long hair|braid/i.test(prompt)) {
    addHeadBall(0, 1.72, -0.17, 0.22, hairColor);
    addHeadBall(0, 1.56, -0.22, 0.14, hairColor);
  }
  if (/hood|hooded/i.test(prompt)) {
    addHeadBall(0, 1.82, -0.04, 0.60, outfitColor);
  }

  // Arms: shoulder-to-hand metaballs overlap deliberately to form continuous elbow and wrist transitions.
  for (const sign of [-1, 1]) {
    const shoulderColor = armorEnabled ? armorColor : outfitColor;
    addBall(sign * 0.20, 1.54, 0, 0.42, shoulderColor);
    addBall(sign * 0.34, 1.53, 0, 0.28, outfitColor);
    addBall(sign * 0.47, 1.52, 0, 0.25, outfitColor);
    addBall(sign * 0.60, 1.50, 0, 0.24, outfitColor);
    addBall(sign * 0.72, 1.49, 0, 0.22, outfitColor);
    addBall(sign * 0.83, 1.48, 0, 0.17, armorEnabled ? armorColor : outfitColor);
    addBall(sign * 0.94, 1.47, 0.018, 0.20, skinColor);
    addBall(sign * 1.015, 1.45, 0.055, 0.055, skinColor);
    addBall(sign * 1.055, 1.47, 0.08, 0.045, skinColor);
    addBall(sign * 1.055, 1.47, 0.025, 0.05, skinColor);
    addBall(sign * 1.05, 1.46, -0.025, 0.045, skinColor);
    if (armorEnabled) {
      addBall(sign * 0.76, 1.49, 0.025, 0.14, armorColor);
    }
  }

  // Legs, knees, calves, ankles and forward-facing feet.
  for (const sign of [-1, 1]) {
    addBall(sign * 0.115, 0.86, 0, 0.36, outfitColor);
    addBall(sign * 0.115, 0.72, 0, 0.36, outfitColor);
    addBall(sign * 0.115, 0.59, 0, 0.31, outfitColor);
    addBall(sign * 0.115, 0.47, 0, 0.22, armorEnabled ? armorColor : outfitColor);
    addBall(sign * 0.115, 0.34, 0, 0.27, outfitColor);
    addBall(sign * 0.115, 0.21, 0, 0.22, outfitColor);
    addBall(sign * 0.115, 0.105, 0.015, 0.16, armorColor);
    addBall(sign * 0.115, 0.075, 0.105, 0.23, armorColor);
    addBall(sign * 0.115, 0.065, 0.205, 0.12, outfitColor);
  }

  // Costume language and faction accents remain separate from gameplay dimensions.
  addBall(0, 1.04, 0.095, 0.12, accentColor);
  if (armorEnabled) {
    addBall(0, 1.36, 0.12, 0.25, armorColor);
    addBall(0, 1.18, 0.105, 0.16, armorColor);
    for (const sign of [-1, 1]) addBall(sign * 0.205, 1.56, 0.015, 0.22, armorColor);
  }
  if (capeEnabled) {
    addBall(0, 1.32, -0.17, 0.30, outfitColor);
    addBall(0, 1.13, -0.19, 0.28, outfitColor);
    addBall(0, 0.94, -0.19, 0.24, outfitColor);
    addBall(0, 0.76, -0.16, 0.18, outfitColor);
  }

  field.update();
  if (field.count < 900 || field.count / 3 >= maxPolyCount) {
    field.geometry.dispose();
    materials.forEach((material) => material.dispose());
    throw new Error('HUMANOID_ISOSURFACE_POLYGON_BUDGET_EXCEEDED');
  }
  field.updateMatrix();
  appendPart(field.geometry, 0, nearestBoneWeights, field.matrix);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.setIndex(indices);
  for (const group of groups) geometry.addGroup(group.start, group.count, group.material);
  const optimizedGeometry = mergeVertices(geometry, 1e-5);
  geometry.dispose();
  optimizedGeometry.computeBoundingSphere();

  const mesh = new THREE.SkinnedMesh(optimizedGeometry, materials);
  mesh.name = 'HumanoidBody';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  Object.assign(mesh.userData, root.userData);
  root.add(mesh);
  mesh.add(rig.rootBone);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(rig.bones);
  skeleton.calculateInverses();
  mesh.bind(skeleton, mesh.matrixWorld);
  mesh.normalizeSkinWeights();
  mesh.userData.humanoid = true;
  mesh.userData.skinningInfluences = 4;

  const headBone = rig.map.get('Head');
  const eyeResources = headBone ? createProceduralEyeDetails({
    headBone,
    landmarks: craniofacialConstruction.landmarks,
    bodyScale,
    headUnits: loomis.headUnits,
    skinColor,
    verticalScale,
    cranialYawDeg: loomis.cranialYawDeg,
    cranialPitchDeg: loomis.cranialPitchDeg,
    qualityTier,
    artStyle,
    prompt,
    seed,
  }) : { geometries: [] as THREE.BufferGeometry[], materials: [] as THREE.Material[], eyeCount: 0, facialFeatureCount: 0 };
  root.userData.faceDetailPipeline = eyeResources.eyeCount > 0 ? 'MUNGIL_PBR_PROCEDURAL_FACE_FEATURES_V2' : 'none';
  root.userData.proceduralEyeCount = eyeResources.eyeCount;
  root.userData.proceduralFacialFeatureCount = eyeResources.facialFeatureCount;
  mesh.userData.faceDetailPipeline = root.userData.faceDetailPipeline;
  mesh.userData.proceduralEyeCount = eyeResources.eyeCount;
  mesh.userData.proceduralFacialFeatureCount = eyeResources.facialFeatureCount;

  const appendageResources = createProceduralHandFootDetails({
    bones: rig.map,
    bodyScale,
    verticalScale,
    skinColor,
    qualityTier,
    artStyle,
  });
  root.userData.appendageDetailPipeline = appendageResources.handCount > 0
    ? 'MUNGIL_PROCEDURAL_HAND_FOOT_DETAILS_V2_PHALANGE_SURFACES'
    : 'none';
  root.userData.proceduralHandCount = appendageResources.handCount;
  root.userData.proceduralFingerCount = appendageResources.fingerCount;
  root.userData.proceduralFootCount = appendageResources.footCount;
  root.userData.proceduralToeCount = appendageResources.toeCount;
  root.userData.proceduralFingerPhalangeCount = appendageResources.fingerPhalangeCount;
  root.userData.proceduralToePhalangeCount = appendageResources.toePhalangeCount;
  mesh.userData.appendageDetailPipeline = root.userData.appendageDetailPipeline;
  mesh.userData.proceduralFingerCount = appendageResources.fingerCount;
  mesh.userData.proceduralToeCount = appendageResources.toeCount;
  mesh.userData.proceduralFingerPhalangeCount = appendageResources.fingerPhalangeCount;
  mesh.userData.proceduralToePhalangeCount = appendageResources.toePhalangeCount;

  const disposeEyeResources = () => {
    eyeResources.geometries.forEach((geometry) => geometry.dispose());
    eyeResources.materials.forEach((material) => material.dispose());
  };
  const disposeAppendageResources = () => {
    appendageResources.geometries.forEach((geometry) => geometry.dispose());
    appendageResources.materials.forEach((material) => material.dispose());
  };
  const baseAnimations = createAnimationClips(rig.map.get('Hips')?.position.y ?? 0.91);
  const existingClipNames = new Set(baseAnimations.map((clip) => clip.name));
  const animations = [
    ...baseAnimations,
    ...createUniversalAnimationLibrary(rig.map, { seed, rootMotion: options.rootMotion })
      .filter((clip) => !existingClipNames.has(clip.name)),
  ];
  const bones = new Map(rig.map);
  const partial = { mesh, skeleton, bones, animations };
  let report = validateHumanoidAsset(partial);
  if (!report.valid) {
    mesh.geometry.dispose();
    materials.forEach((material) => material.dispose());
    disposeEyeResources();
    disposeAppendageResources();
    throw new Error(`HUMANOID_GENERATION_VALIDATION_FAILED:${report.issues.join(',')}`);
  }
  if (usePhysicalSurfaceMaps) {
    const created: ProceduralSurfaceMapSet[] = [];
    try {
      const create = (seedOffset: number, profile: 'skin' | 'cloth' | 'hair' | 'metal', roughness: number, metalness: number, reliefStrength: number) => {
        const maps = createProceduralPbrSurfaceMaps({
          seed: seed ^ seedOffset, size: surfaceSize, profile, roughness, metalness, reliefStrength,
        });
        created.push(maps);
        return maps;
      };
      surfaceMaps = {
        skin: create(0x51ed270b, 'skin', 0.48, 0.015, 0.11),
        cloth: create(0x2c1b3c6d, 'cloth', 0.86, 0.005, 0.14),
        hair: create(0x297a2d39, 'hair', 0.57, 0.005, 0.12),
        metal: create(0x1b873593, 'metal', 0.29, 0.82, 0.055),
      };
      const materialsByRegion = [
        surfaceMaps.skin, surfaceMaps.cloth, surfaceMaps.hair, surfaceMaps.metal,
      ];
      for (let i = 0; i < materialsByRegion.length; i++) {
        const material = materials[i] as THREE.MeshStandardMaterial | undefined;
        const maps = materialsByRegion[i]!;
        if (!material) throw new Error('HUMANOID_PBR_MATERIAL_MAPPING_INVALID');
        material.map = maps.baseColorMap;
        material.normalMap = maps.normalMap;
        material.normalScale.set(0.075, 0.075);
        material.roughnessMap = maps.roughnessMap;
        material.metalnessMap = maps.metalnessMap;
        material.needsUpdate = true;
      }
      root.userData.surfaceMapResolution = surfaceMaps.skin.size;
      mesh.userData.surfaceMapResolution = surfaceMaps.skin.size;
      root.userData.surfaceSampling = 'linear-mipmap-continuous';
      mesh.userData.surfaceSampling = 'linear-mipmap-continuous';
      report = validateHumanoidAsset(partial);
      if (!report.valid) throw new Error('HUMANOID_SURFACE_VALIDATION_FAILED:' + report.issues.join(','));
    } catch (error) {
      created.forEach((maps) => maps.dispose());
      surfaceMaps = null;
      mesh.geometry.dispose();
      materials.forEach((material) => material.dispose());
      disposeEyeResources();
      disposeAppendageResources();
      skeleton.dispose();
      throw error;
    }
  }
  root.userData.qualityReport = report;
  mesh.userData.qualityReport = report;
  return {
    root, mesh, skeleton, bones, animations, seed, qualityTier, artStyle, report, constructionPlan,
    dispose: () => {
      mesh.geometry.dispose();
      materials.forEach((material) => material.dispose());
      disposeSurfaceMaps();
      disposeEyeResources();
      disposeAppendageResources();
      skeleton.dispose();
    },
  };
}


export interface HumanoidLodSet {
  lod0: HumanoidAsset;
  lod1: HumanoidAsset;
  lod2: HumanoidAsset;
}


export type HumanoidFacingDirection =
  | 'front' | 'front-right' | 'right' | 'back-right'
  | 'back' | 'back-left' | 'left' | 'front-left';

export interface HumanoidDirectionalCameraOptions {
  /** Camera orbit is independent of the subject's facing yaw. 0° looks from +Z. */
  cameraOrbitAzimuthDeg?: number;
  /** Fixed keeps one camera for sprite-facing poses; per-direction orbits the camera through all eight azimuths. */
  cameraOrbitMode?: 'fixed' | 'per-direction';
  elevationDeg?: number;
  aspectRatio?: number;
  /** 35 mm-style vertical sensor model; 50 mm + 24 mm sensor height is the default. */
  focalLengthMm?: number;
  sensorHeightMm?: number;
  /** Explicit vertical FOV overrides focal-length-derived FOV. */
  verticalFovDeg?: number;
  /** Optional cloned world-space bounds shared by a full animation/direction export to prevent frame-to-frame camera jitter. */
  framingBounds?: THREE.Box3;
  /** Multiplier applied to the measured bounding-sphere framing. */
  framingPadding?: number;
  projection?: 'perspective' | 'orthographic';
}

export interface HumanoidDirectionalView {
  direction: HumanoidFacingDirection;
  subjectFacingYawDeg: number;
  subjectRotation: THREE.Quaternion;
  cameraOrbitAzimuthDeg: number;
  cameraOrbitMode: 'fixed' | 'per-direction';
  elevationDeg: number;
  projection: 'perspective' | 'orthographic';
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  target: THREE.Vector3;
}

export const HUMANOID_CAMERA_ELEVATION_PRESETS = Object.freeze([10, 25, 45] as const);
export type HumanoidCameraElevationPreset = typeof HUMANOID_CAMERA_ELEVATION_PRESETS[number];

export interface HumanoidCameraCoverageOptions extends Omit<HumanoidDirectionalCameraOptions, 'elevationDeg' | 'projection' | 'cameraOrbitMode'> {
  /** Supported review elevations; defaults to the full 10/25/45-degree set. */
  elevationsDeg?: readonly HumanoidCameraElevationPreset[];
  /** Defaults to both orthographic gameplay and perspective review projections. */
  projections?: readonly ('orthographic' | 'perspective')[];
  /** Defaults to fixed-camera sprites and per-direction orbit review. */
  cameraOrbitModes?: readonly ('fixed' | 'per-direction')[];
}

export interface HumanoidCameraCoverageView extends HumanoidDirectionalView {
  /** Stable key distinguishing the same facing direction at different camera settings. */
  coverageId: string;
}

const HUMANOID_DIRECTIONS: ReadonlyArray<{ direction: HumanoidFacingDirection; yawDeg: number }> = [
  { direction: 'front', yawDeg: 0 },
  { direction: 'front-right', yawDeg: 45 },
  { direction: 'right', yawDeg: 90 },
  { direction: 'back-right', yawDeg: 135 },
  { direction: 'back', yawDeg: 180 },
  { direction: 'back-left', yawDeg: 225 },
  { direction: 'left', yawDeg: 270 },
  { direction: 'front-left', yawDeg: 315 },
];

/**
 * Builds eight subject-facing poses with a shared, independently configurable camera.
 * This returns real Three.js camera matrices and subject quaternions; it does not claim
 * that pixels have been rendered. The caller renders each descriptor and validates bytes.
 */
export function buildHumanoidDirectionalCameraSet(
  asset: HumanoidAsset,
  options: HumanoidDirectionalCameraOptions = {},
): HumanoidDirectionalView[] {
  if (!asset?.root || !asset.mesh) throw new TypeError('HUMANOID_DIRECTIONAL_ASSET_REQUIRED');
  const cameraOrbitAzimuthDeg = options.cameraOrbitAzimuthDeg ?? 0;
  const cameraOrbitMode = options.cameraOrbitMode ?? 'fixed';
  const elevationDeg = options.elevationDeg ?? 25;
  const aspectRatio = options.aspectRatio ?? 1;
  const focalLengthMm = options.focalLengthMm ?? 50;
  const sensorHeightMm = options.sensorHeightMm ?? 24;
  const verticalFovDeg = options.verticalFovDeg ?? THREE.MathUtils.radToDeg(2 * Math.atan(sensorHeightMm / (2 * focalLengthMm)));
  const framingPadding = options.framingPadding ?? 1.15;
  const projection = options.projection ?? 'orthographic';
  for (const [name, value] of Object.entries({ cameraOrbitAzimuthDeg, elevationDeg, aspectRatio, focalLengthMm, sensorHeightMm, verticalFovDeg, framingPadding })) {
    if (!Number.isFinite(value)) throw new RangeError(`HUMANOID_CAMERA_${name.toUpperCase()}_MUST_BE_FINITE`);
  }
  if (elevationDeg <= -89 || elevationDeg >= 89) throw new RangeError('HUMANOID_CAMERA_ELEVATION_OUT_OF_RANGE');
  if (aspectRatio <= 0 || aspectRatio > 16) throw new RangeError('HUMANOID_CAMERA_ASPECT_RATIO_OUT_OF_RANGE');
  if (focalLengthMm <= 1 || focalLengthMm > 1000 || sensorHeightMm <= 1 || sensorHeightMm > 100) throw new RangeError('HUMANOID_CAMERA_SENSOR_MODEL_OUT_OF_RANGE');
  if (verticalFovDeg <= 1 || verticalFovDeg >= 120) throw new RangeError('HUMANOID_CAMERA_FOV_OUT_OF_RANGE');
  if (framingPadding < 1 || framingPadding > 4) throw new RangeError('HUMANOID_CAMERA_FRAMING_PADDING_OUT_OF_RANGE');
  if (projection !== 'perspective' && projection !== 'orthographic') throw new RangeError('HUMANOID_CAMERA_PROJECTION_UNSUPPORTED');
  if (cameraOrbitMode !== 'fixed' && cameraOrbitMode !== 'per-direction') {
    throw new RangeError('HUMANOID_CAMERA_ORBIT_MODE_UNSUPPORTED');
  }

  asset.root.updateMatrixWorld(true);
  const bounds = options.framingBounds?.clone() ?? new THREE.Box3().setFromObject(asset.root);
  if (bounds.isEmpty() ||
      ![bounds.min.x, bounds.min.y, bounds.min.z, bounds.max.x, bounds.max.y, bounds.max.z].every(Number.isFinite) ||
      bounds.min.x > bounds.max.x || bounds.min.y > bounds.max.y || bounds.min.z > bounds.max.z) {
    throw new Error('HUMANOID_CAMERA_BOUNDS_EMPTY_OR_INVALID');
  }
  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) throw new Error('HUMANOID_CAMERA_BOUNDS_INVALID');
  const target = sphere.center.clone();
  const elevation = THREE.MathUtils.degToRad(elevationDeg);
  const horizontal = Math.cos(elevation);
  const perspectiveDistance = (sphere.radius * framingPadding) / Math.sin(THREE.MathUtils.degToRad(verticalFovDeg / 2));

  return HUMANOID_DIRECTIONS.map(({ direction: facingDirection, yawDeg }) => {
    const viewOrbitAzimuthDeg = cameraOrbitAzimuthDeg + (cameraOrbitMode === 'per-direction' ? yawDeg : 0);
    const azimuth = THREE.MathUtils.degToRad(viewOrbitAzimuthDeg);
    const direction = new THREE.Vector3(
      Math.sin(azimuth) * horizontal,
      Math.sin(elevation),
      Math.cos(azimuth) * horizontal,
    ).normalize();
    const cameraPosition = target.clone().addScaledVector(direction, perspectiveDistance);
    const near = Math.max(0.001, perspectiveDistance - sphere.radius * framingPadding * 1.5);
    const far = Math.max(near + 1, perspectiveDistance + sphere.radius * framingPadding * 1.5);
    let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
    if (projection === 'perspective') {
      camera = new THREE.PerspectiveCamera(verticalFovDeg, aspectRatio, near, far);
    } else {
      const halfHeight = sphere.radius * framingPadding;
      camera = new THREE.OrthographicCamera(
        -halfHeight * aspectRatio, halfHeight * aspectRatio, halfHeight, -halfHeight, near, far,
      );
    }
    camera.name = `MUNGIL_${facingDirection.toUpperCase().replaceAll('-', '_')}_${projection.toUpperCase()}`;
    camera.position.copy(cameraPosition);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    camera.userData = {
      generator: 'MUNGIL_DIRECTIONAL_CAMERA_SET_V1',
      direction: facingDirection,
      subjectFacingYawDeg: yawDeg,
      cameraOrbitAzimuthDeg: viewOrbitAzimuthDeg,
      cameraOrbitMode,
      elevationDeg,
      projection,
      verticalFovDeg: projection === 'perspective' ? verticalFovDeg : null,
      focalLengthMm: projection === 'perspective' ? focalLengthMm : null,
      sensorHeightMm: projection === 'perspective' ? sensorHeightMm : null,
      sensorFit: 'vertical',
      orthographicHeight: projection === 'orthographic' ? sphere.radius * framingPadding * 2 : null,
      aspectRatio,
      framingPadding,
      target: target.toArray(),
      worldBounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
    };
    const subjectRotation = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, THREE.MathUtils.degToRad(yawDeg));
    return {
      direction: facingDirection,
      subjectFacingYawDeg: yawDeg,
      subjectRotation,
      cameraOrbitAzimuthDeg: viewOrbitAzimuthDeg,
      cameraOrbitMode,
      elevationDeg,
      projection,
      camera,
      target: target.clone(),
    };
  });
}

/**
 * Builds a bounded camera-coverage matrix over subject-facing yaw, camera orbit,
 * elevation and projection. This is camera metadata/matrices, not rendered pixels.
 * The default matrix is 8 directions × 3 elevations × 2 projections × 2 orbit modes
 * (96 camera views). The original eight-camera helper remains unchanged for lightweight
 * gameplay exports.
 */
export function buildHumanoidCameraCoverageSet(
  asset: HumanoidAsset,
  options: HumanoidCameraCoverageOptions = {},
): HumanoidCameraCoverageView[] {
  const elevationsDeg = options.elevationsDeg ?? HUMANOID_CAMERA_ELEVATION_PRESETS;
  const projections: readonly ('orthographic' | 'perspective')[] = options.projections ?? ['orthographic', 'perspective'];
  const cameraOrbitModes: readonly ('fixed' | 'per-direction')[] = options.cameraOrbitModes ?? ['fixed', 'per-direction'];
  if (!Array.isArray(elevationsDeg) || elevationsDeg.length < 1 || elevationsDeg.length > 3 ||
      new Set(elevationsDeg).size !== elevationsDeg.length ||
      !elevationsDeg.every((value) => HUMANOID_CAMERA_ELEVATION_PRESETS.includes(value))) {
    throw new RangeError('HUMANOID_CAMERA_COVERAGE_ELEVATIONS_INVALID');
  }
  if (!Array.isArray(projections) || projections.length < 1 || projections.length > 2 ||
      new Set(projections).size !== projections.length ||
      !projections.every((value) => value === 'orthographic' || value === 'perspective')) {
    throw new RangeError('HUMANOID_CAMERA_COVERAGE_PROJECTIONS_INVALID');
  }
  if (!Array.isArray(cameraOrbitModes) || cameraOrbitModes.length < 1 || cameraOrbitModes.length > 2 ||
      new Set(cameraOrbitModes).size !== cameraOrbitModes.length ||
      !cameraOrbitModes.every((value) => value === 'fixed' || value === 'per-direction')) {
    throw new RangeError('HUMANOID_CAMERA_COVERAGE_ORBIT_MODES_INVALID');
  }
  const { elevationsDeg: _elevations, projections: _projections, cameraOrbitModes: _orbitModes, ...cameraOptions } = options;
  const coverage: HumanoidCameraCoverageView[] = [];
  for (const elevationDeg of elevationsDeg) {
    for (const projection of projections) {
      for (const cameraOrbitMode of cameraOrbitModes) {
        const views = buildHumanoidDirectionalCameraSet(asset, {
          ...cameraOptions,
          elevationDeg,
          projection,
          cameraOrbitMode,
        });
        for (const view of views) {
          const coverageId = [
            view.direction,
            'e' + elevationDeg,
            projection,
            cameraOrbitMode,
            'o' + view.cameraOrbitAzimuthDeg.toFixed(4),
          ].join(':');
          view.camera.name = [
            'MUNGIL',
            view.direction.toUpperCase().replaceAll('-', '_'),
            'E' + elevationDeg,
            projection.toUpperCase(),
            cameraOrbitMode.toUpperCase().replaceAll('-', '_'),
          ].join('_');
          view.camera.userData = { ...view.camera.userData, coverageId };
          coverage.push({ ...view, coverageId });
        }
      }
    }
  }
  return coverage;
}

export interface HumanoidDirectionalRenderOptions extends HumanoidDirectionalCameraOptions {
  width?: number;
  height?: number;
  mimeType?: 'image/png' | 'image/webp';
  quality?: number;
  maxBytesPerView?: number;
  maxTotalBytes?: number;
  /** Internal reuse anchors for bounded multi-frame exports; verified against source data. */
  identityFingerprint?: string;
  lightingFingerprint?: string;
}

export interface HumanoidDirectionalRenderedArtifact {
  artifactId: string;
  direction: HumanoidFacingDirection;
  subjectFacingYawDeg: number;
  projection: 'perspective' | 'orthographic';
  width: number;
  height: number;
  mimeType: 'image/png' | 'image/webp';
  byteLength: number;
  sha256: string;
  bytes: Uint8Array;
  /** Hash of shared rig, geometry, materials and clothing/accessory structure used by all views. */
  identityFingerprint?: string;
  /** Shared scene-light configuration fingerprint used by every directional view. */
  lightingFingerprint?: string;
}

/** Stable source-model identity anchor for multi-view and animation exports. */
export async function computeHumanoidIdentityFingerprint(
  asset: Pick<HumanoidAsset, 'seed' | 'root' | 'mesh' | 'skeleton'>,
): Promise<string> {
  if (!asset?.root || !asset.mesh || !asset.skeleton?.bones?.length) throw new TypeError('HUMANOID_IDENTITY_SOURCE_INVALID');
  const bones = asset.skeleton.bones.map((bone) => ({ name: bone.name, parent: bone.parent?.name ?? '' }));
  const meshSources: Array<{ mesh: THREE.Mesh; bounds: THREE.Box3 | null; materials: unknown[] }> = [];
  asset.root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bounds: THREE.Box3 | null = mesh.geometry.boundingBox?.clone() ?? null;
    const materials = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((material) => {
      const standard = material as THREE.MeshStandardMaterial;
      return { name: material.name, type: material.type, color: standard.color?.getHex() ?? 0,
        roughness: standard.roughness ?? null, metalness: standard.metalness ?? null,
        opacity: material.opacity, transparent: material.transparent };
    });
    meshSources.push({ mesh, bounds, materials });
  });
  const meshes: Array<Record<string, unknown>> = [];
  for (const source of meshSources) {
    const geometry = source.mesh.geometry;
    const attributeHashes: Record<string, string | null> = {};
    for (const attributeName of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) {
      const attribute = geometry.getAttribute(attributeName);
      if (!attribute) { attributeHashes[attributeName] = null; continue; }
      const array = attribute.array as ArrayBufferView;
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      attributeHashes[attributeName] = await computeBytesSha256Hex(bytes);
    }
    const index = geometry.index?.array;
    const indexHash = index
      ? await computeBytesSha256Hex(new Uint8Array(index.buffer, index.byteOffset, index.byteLength))
      : null;
    meshes.push({
      name: source.mesh.name,
      vertices: geometry.getAttribute('position')?.count ?? 0,
      indices: geometry.index?.count ?? 0,
      geometryHashes: { ...attributeHashes, index: indexHash },
      bounds: source.bounds ? [...source.bounds.min.toArray(), ...source.bounds.max.toArray()] : [],
      parent: source.mesh.parent?.name ?? '',
      transform: {
        position: source.mesh.position.toArray(),
        quaternion: source.mesh.quaternion.toArray(),
        scale: source.mesh.scale.toArray(),
      },
      materials: source.materials,
    });
  }
  const digest = await computeBytesSha256Hex(new TextEncoder().encode(JSON.stringify({ seed: asset.seed, bones, meshes })));
  if (!digest) throw new Error('HUMANOID_IDENTITY_FINGERPRINT_FAILED');
  return digest;
}

export async function computeHumanoidLightingFingerprint(scene: THREE.Scene): Promise<string> {
  if (!scene?.isScene) throw new TypeError('HUMANOID_LIGHTING_SCENE_INVALID');
  const lights: Array<Record<string, unknown>> = [];
  scene.traverse((object) => {
    const light = object as THREE.Light;
    if (!light.isLight) return;
    const color = light.color?.getHex() ?? 0;
    const anyLight = light as THREE.Light & { intensity?: number; distance?: number; decay?: number; angle?: number; penumbra?: number };
    lights.push({
      type: light.type, name: light.name, color, intensity: anyLight.intensity ?? null,
      distance: anyLight.distance ?? null, decay: anyLight.decay ?? null,
      angle: anyLight.angle ?? null, penumbra: anyLight.penumbra ?? null,
      position: light.position.toArray().map((value) => Number(value.toFixed(5))),
      quaternion: light.quaternion.toArray().map((value) => Number(value.toFixed(5))),
    });
  });
  const background = scene.background && (scene.background as THREE.Color).isColor
    ? (scene.background as THREE.Color).getHex()
    : scene.background ? (scene.background as { type?: string }).type ?? null : null;
  const digest = await computeBytesSha256Hex(new TextEncoder().encode(JSON.stringify({ background, lights })));
  if (!digest) throw new Error('HUMANOID_LIGHTING_FINGERPRINT_FAILED');
  return digest;
}

export async function verifyHumanoidDirectionalConsistency(
  asset: Pick<HumanoidAsset, 'seed' | 'root' | 'mesh' | 'skeleton'>,
  artifacts: readonly HumanoidDirectionalRenderedArtifact[],
  trustedIdentityFingerprint?: string,
): Promise<{ valid: boolean; identityFingerprint: string; issues: string[] }> {
  const issues: string[] = [];
  const expected = HUMANOID_DIRECTIONS.map((entry) => entry.direction);
  const identityFingerprint = trustedIdentityFingerprint ?? await computeHumanoidIdentityFingerprint(asset);
  if (!/^[a-f0-9]{64}$/.test(identityFingerprint)) issues.push('IDENTITY_FINGERPRINT_INVALID');
  if (!Array.isArray(artifacts) || artifacts.length !== expected.length) issues.push('DIRECTION_COUNT_MISMATCH');
  else {
    const first = artifacts[0]!;
    if (!first.lightingFingerprint || !/^[a-f0-9]{64}$/.test(first.lightingFingerprint) ||
        artifacts.some((artifact) => artifact.lightingFingerprint !== first.lightingFingerprint)) {
      issues.push('DIRECTION_LIGHTING_FINGERPRINT_DIVERGED');
    }
    for (const direction of expected) {
      if (artifacts.filter((artifact) => artifact.direction === direction).length !== 1) issues.push('DIRECTION_MISSING_OR_DUPLICATE:' + direction);
    }
    if (artifacts.some((artifact) => artifact.width !== first.width || artifact.height !== first.height ||
        artifact.mimeType !== first.mimeType || artifact.projection !== first.projection)) issues.push('DIRECTION_RENDER_SETTINGS_DIVERGED');
    for (const artifact of artifacts) {
      if (!artifact.artifactId.startsWith('humanoid-' + asset.seed + '-')) issues.push('IDENTITY_SEED_MISMATCH:' + artifact.direction);
      if (artifact.identityFingerprint !== identityFingerprint) issues.push('IDENTITY_FINGERPRINT_MISMATCH:' + artifact.direction);
      if (!(artifact.bytes instanceof Uint8Array) || artifact.bytes.byteLength !== artifact.byteLength ||
          !/^[a-f0-9]{64}$/.test(artifact.sha256)) issues.push('ARTIFACT_DESCRIPTOR_INVALID:' + artifact.direction);
      else if (await computeBytesSha256Hex(artifact.bytes) !== artifact.sha256) issues.push('ARTIFACT_HASH_MISMATCH:' + artifact.direction);
      const yaw = HUMANOID_DIRECTIONS.find((entry) => entry.direction === artifact.direction)?.yawDeg;
      if (yaw === undefined || artifact.subjectFacingYawDeg !== yaw) issues.push('DIRECTION_YAW_MISMATCH:' + artifact.direction);
    }
  }
  return { valid: issues.length === 0, identityFingerprint, issues };
}

/**
 * Renders and verifies eight real directional image artifacts using a caller-owned
 * scene and WebGL renderer. The caller supplies scene lighting/material environment;
 * this function only owns temporary cameras, subject yaw, output bounds and byte QA.
 */
export async function renderHumanoidDirectionalViews(
  asset: HumanoidAsset,
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  options: HumanoidDirectionalRenderOptions = {},
): Promise<HumanoidDirectionalRenderedArtifact[]> {
  if (!asset?.root || !asset.mesh || !renderer?.domElement || !scene?.isScene) {
    throw new TypeError('HUMANOID_DIRECTIONAL_RENDER_CONTEXT_REQUIRED');
  }
  let attached = asset.root as THREE.Object3D | null;
  while (attached && attached !== scene) attached = attached.parent;
  if (attached !== scene) throw new Error('HUMANOID_DIRECTIONAL_ASSET_NOT_IN_RENDER_SCENE');

  const width = options.width ?? 512;
  const height = options.height ?? 512;
  const mimeType = options.mimeType ?? 'image/png';
  const quality = options.quality ?? 0.92;
  const maxBytesPerView = options.maxBytesPerView ?? 4 * 1024 * 1024;
  const maxTotalBytes = options.maxTotalBytes ?? 24 * 1024 * 1024;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 64 || height < 64 ||
      width > 2048 || height > 2048 || width * height > 4_194_304) {
    throw new RangeError('HUMANOID_DIRECTIONAL_RENDER_DIMENSIONS_OUT_OF_RANGE');
  }
  if (mimeType !== 'image/png' && mimeType !== 'image/webp') {
    throw new RangeError('HUMANOID_DIRECTIONAL_RENDER_MIME_UNSUPPORTED');
  }
  if (!Number.isFinite(quality) || quality < 0.1 || quality > 1) {
    throw new RangeError('HUMANOID_DIRECTIONAL_RENDER_QUALITY_OUT_OF_RANGE');
  }
  if (!Number.isSafeInteger(maxBytesPerView) || maxBytesPerView < 1024 || maxBytesPerView > 8 * 1024 * 1024 ||
      !Number.isSafeInteger(maxTotalBytes) || maxTotalBytes < maxBytesPerView || maxTotalBytes > 64 * 1024 * 1024) {
    throw new RangeError('HUMANOID_DIRECTIONAL_RENDER_BYTE_BUDGET_OUT_OF_RANGE');
  }
  if (typeof renderer.domElement.toBlob !== 'function') {
    throw new Error('HUMANOID_DIRECTIONAL_CANVAS_ENCODING_UNAVAILABLE');
  }

  const previousSize = renderer.getSize(new THREE.Vector2());
  const previousPixelRatio = renderer.getPixelRatio();
  // Directional export temporarily targets the canvas default framebuffer and a full-canvas
  // viewport. Preserve the editor's active render target and clipping state across success
  // and failure so an export cannot corrupt the caller-owned renderer.
  const previousRenderTarget = renderer.getRenderTarget();
  const previousViewport = renderer.getViewport(new THREE.Vector4()).clone();
  const previousScissor = renderer.getScissor(new THREE.Vector4()).clone();
  const previousScissorTest = renderer.getScissorTest();
  const previousQuaternion = asset.root.quaternion.clone();
  const identityFingerprint = options.identityFingerprint ?? await computeHumanoidIdentityFingerprint(asset);
  const lightingFingerprint = options.lightingFingerprint ?? await computeHumanoidLightingFingerprint(scene);
  const views = buildHumanoidDirectionalCameraSet(asset, { ...options, aspectRatio: width / height });
  const artifacts: HumanoidDirectionalRenderedArtifact[] = [];
  const canvas = renderer.domElement;
  const encodeCanvas = () => new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('HUMANOID_DIRECTIONAL_CANVAS_ENCODING_FAILED'));
      else resolve(blob);
    }, mimeType, quality);
  });

  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, width, height);
    renderer.setScissor(0, 0, width, height);
    renderer.setScissorTest(false);
    for (const view of views) {
      asset.root.quaternion.copy(previousQuaternion).multiply(view.subjectRotation);
      asset.root.updateMatrixWorld(true);
      scene.add(view.camera);
      try {
        renderer.render(scene, view.camera);
        const blob = await encodeCanvas();
        if (blob.type !== mimeType || blob.size < 16 || blob.size > maxBytesPerView) {
          throw new Error('HUMANOID_DIRECTIONAL_ARTIFACT_BUDGET_OR_MIME_INVALID:' + view.direction);
        }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const format: 'png' | 'webp' = mimeType === 'image/png' ? 'png' : 'webp';
        const sha256 = await computeBytesSha256Hex(bytes);
        if (!sha256) throw new Error('HUMANOID_DIRECTIONAL_ARTIFACT_HASH_FAILED:' + view.direction);
        const descriptor = {
          artifactId: `humanoid-${asset.seed}-${view.direction}`,
          target: 'image' as const,
          format,
          byteLength: bytes.byteLength,
          sha256,
          status: 'pending' as const,
        };
        const verification = await verifyAndInspectGenerationArtifact(descriptor, bytes);
        if (!verification.ok) {
          throw new Error(`HUMANOID_DIRECTIONAL_ARTIFACT_INVALID:${view.direction}:${verification.error}`);
        }
        if (verification.metrics.width !== width || verification.metrics.height !== height) {
          throw new Error(`HUMANOID_DIRECTIONAL_ARTIFACT_DIMENSIONS_MISMATCH:${view.direction}`);
        }
        const totalBytes = artifacts.reduce((total, artifact) => total + artifact.byteLength, 0) + bytes.byteLength;
        if (totalBytes > maxTotalBytes) {
          throw new Error('HUMANOID_DIRECTIONAL_TOTAL_BYTE_BUDGET_EXCEEDED');
        }
        artifacts.push({
          artifactId: descriptor.artifactId,
          direction: view.direction,
          subjectFacingYawDeg: view.subjectFacingYawDeg,
          projection: view.projection,
          width,
          height,
          mimeType,
          byteLength: bytes.byteLength,
          sha256,
          bytes,
          identityFingerprint,
          lightingFingerprint,
        });
      } finally {
        view.camera.removeFromParent();
      }
    }
    if (artifacts.length !== HUMANOID_DIRECTIONS.length ||
        new Set(artifacts.map((artifact) => artifact.direction)).size !== HUMANOID_DIRECTIONS.length) {
      throw new Error('HUMANOID_DIRECTIONAL_ARTIFACT_SET_INCOMPLETE');
    }
    const consistency = await verifyHumanoidDirectionalConsistency(asset, artifacts, identityFingerprint);
    if (!consistency.valid || consistency.identityFingerprint !== identityFingerprint) {
      throw new Error('HUMANOID_DIRECTIONAL_IDENTITY_CONSISTENCY_FAILED:' + consistency.issues.join(','));
    }
    return artifacts;
  } finally {
    asset.root.quaternion.copy(previousQuaternion);
    asset.root.updateMatrixWorld(true);
    renderer.setPixelRatio(previousPixelRatio);
    renderer.setSize(previousSize.x, previousSize.y, false);
    renderer.setRenderTarget(previousRenderTarget);
    renderer.setViewport(previousViewport);
    renderer.setScissor(previousScissor);
    renderer.setScissorTest(previousScissorTest);
  }
}



export interface HumanoidCameraCoverageRenderOptions extends HumanoidCameraCoverageOptions {
  /** Defaults to a review-friendly 256×256 render; gameplay sprites remain a separate 512px export. */
  width?: number;
  height?: number;
  mimeType?: 'image/png' | 'image/webp';
  quality?: number;
  maxBytesPerView?: number;
  maxTotalBytes?: number;
}

export interface HumanoidCameraCoverageRenderedArtifact extends HumanoidDirectionalRenderedArtifact {
  coverageId: string;
  elevationDeg: HumanoidCameraElevationPreset;
  cameraOrbitMode: 'fixed' | 'per-direction';
  cameraOrbitAzimuthDeg: number;
}

/**
 * Renders the complete canonical camera matrix as byte-verified image artifacts.
 * The default is 8 facings × 3 elevations × 2 projections × 2 orbit modes = 96 images.
 * It reuses the canonical eight-direction renderer sequentially, bounds cumulative
 * bytes, and leaves the caller's renderer, scene and subject pose restored per batch.
 */
export async function renderHumanoidCameraCoverageViews(
  asset: HumanoidAsset,
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  options: HumanoidCameraCoverageRenderOptions = {},
): Promise<HumanoidCameraCoverageRenderedArtifact[]> {
  const width = options.width ?? 256;
  const height = options.height ?? 256;
  const mimeType = options.mimeType ?? 'image/png';
  const quality = options.quality ?? 0.92;
  const maxBytesPerView = options.maxBytesPerView ?? 512 * 1024;
  const maxTotalBytes = options.maxTotalBytes ?? 32 * 1024 * 1024;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 64 || height < 64 || width > 2048 || height > 2048 || width * height > 4_194_304) {
    throw new RangeError('HUMANOID_CAMERA_COVERAGE_RENDER_DIMENSIONS_OUT_OF_RANGE');
  }
  if (mimeType !== 'image/png' && mimeType !== 'image/webp') {
    throw new RangeError('HUMANOID_CAMERA_COVERAGE_RENDER_MIME_UNSUPPORTED');
  }
  if (!Number.isFinite(quality) || quality < 0.1 || quality > 1) {
    throw new RangeError('HUMANOID_CAMERA_COVERAGE_RENDER_QUALITY_OUT_OF_RANGE');
  }
  if (!Number.isSafeInteger(maxBytesPerView) || maxBytesPerView < 1024 || maxBytesPerView > 8 * 1024 * 1024 ||
      !Number.isSafeInteger(maxTotalBytes) || maxTotalBytes < maxBytesPerView || maxTotalBytes > 64 * 1024 * 1024) {
    throw new RangeError('HUMANOID_CAMERA_COVERAGE_RENDER_BYTE_BUDGET_OUT_OF_RANGE');
  }

  const {
    elevationsDeg = HUMANOID_CAMERA_ELEVATION_PRESETS,
    projections = ['orthographic', 'perspective'],
    cameraOrbitModes = ['fixed', 'per-direction'],
    ...cameraOptions
  } = options;
  const aspectRatio = width / height;
  const coverage = buildHumanoidCameraCoverageSet(asset, {
    ...cameraOptions,
    elevationsDeg,
    projections,
    cameraOrbitModes,
    aspectRatio,
  });
  const viewKey = (direction: HumanoidFacingDirection, elevationDeg: number, projection: string, orbitMode: string) =>
    [direction, elevationDeg, projection, orbitMode].join('|');
  const viewByKey = new Map(coverage.map((view) => [
    viewKey(view.direction, view.elevationDeg, view.projection, view.cameraOrbitMode),
    view,
  ]));
  const configurations = new Map<string, {
    elevationDeg: HumanoidCameraElevationPreset;
    projection: 'orthographic' | 'perspective';
    cameraOrbitMode: 'fixed' | 'per-direction';
  }>();
  for (const view of coverage) {
    const key = [view.elevationDeg, view.projection, view.cameraOrbitMode].join('|');
    if (!configurations.has(key)) {
      configurations.set(key, {
        elevationDeg: view.elevationDeg as HumanoidCameraElevationPreset,
        projection: view.projection,
        cameraOrbitMode: view.cameraOrbitMode,
      });
    }
  }

  const artifacts: HumanoidCameraCoverageRenderedArtifact[] = [];
  let totalBytes = 0;
  for (const configuration of configurations.values()) {
    const remainingBytes = maxTotalBytes - totalBytes;
    if (remainingBytes < 1024) throw new Error('HUMANOID_CAMERA_COVERAGE_TOTAL_BYTE_BUDGET_EXCEEDED');
    const batchMaxBytesPerView = Math.min(maxBytesPerView, remainingBytes);
    const batch = await renderHumanoidDirectionalViews(asset, renderer, scene, {
      ...cameraOptions,
      width,
      height,
      aspectRatio,
      mimeType,
      quality,
      elevationDeg: configuration.elevationDeg,
      projection: configuration.projection,
      cameraOrbitMode: configuration.cameraOrbitMode,
      maxBytesPerView: batchMaxBytesPerView,
      maxTotalBytes: remainingBytes,
    });
    if (batch.length !== HUMANOID_DIRECTIONS.length) {
      throw new Error('HUMANOID_CAMERA_COVERAGE_DIRECTION_BATCH_INCOMPLETE');
    }
    for (const artifact of batch) {
      const coverageView = viewByKey.get(viewKey(
        artifact.direction,
        configuration.elevationDeg,
        configuration.projection,
        configuration.cameraOrbitMode,
      ));
      if (!coverageView) throw new Error('HUMANOID_CAMERA_COVERAGE_VIEW_METADATA_MISSING');
      totalBytes += artifact.byteLength;
      if (totalBytes > maxTotalBytes) throw new Error('HUMANOID_CAMERA_COVERAGE_TOTAL_BYTE_BUDGET_EXCEEDED');
      const slug = coverageView.coverageId.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      artifacts.push({
        ...artifact,
        artifactId: `humanoid-${asset.seed}-camera-${slug}`,
        coverageId: coverageView.coverageId,
        elevationDeg: configuration.elevationDeg,
        cameraOrbitMode: configuration.cameraOrbitMode,
        cameraOrbitAzimuthDeg: coverageView.cameraOrbitAzimuthDeg,
      });
    }
  }

  const expectedCount = coverage.length;
  if (artifacts.length !== expectedCount ||
      new Set(artifacts.map((artifact) => artifact.coverageId)).size !== expectedCount ||
      new Set(artifacts.map((artifact) => artifact.artifactId)).size !== expectedCount) {
    throw new Error('HUMANOID_CAMERA_COVERAGE_RENDER_SET_INCOMPLETE');
  }
  return artifacts;
}

export interface HumanoidAnimationDirectionalRenderOptions extends HumanoidDirectionalRenderOptions {
  /** Exact clip names to render. Between one and four clips are accepted per export. */
  clipNames: readonly string[];
  /** Samples per clip and direction, bounded to keep atlas/frame exports mobile-safe. */
  frameCount?: number;
  /** Default loop policy for clips not explicitly overridden. */
  loop?: boolean;
  /** Per-clip loop policy, allowing idle/walk loops alongside one-shot jump/attack clips. */
  loopByClip?: Readonly<Record<string, boolean>>;
}

export interface HumanoidAnimationDirectionalRenderedArtifact extends HumanoidDirectionalRenderedArtifact {
  animationName: string;
  frameIndex: number;
  frameCount: number;
  sampleTimeSec: number;
  looped: boolean;
}

/**
 * Renders byte-verified animation frames for every one of the eight subject-facing
 * directions. Uses the same caller-owned renderer and artifact verifier as the
 * neutral-pose export. Frames are returned individually so the canonical importer
 * can build atlases or timeline sequences without a second rendering implementation.
 *
 * Looping clips sample [0,duration) without duplicating the seam frame; one-shot clips
 * include both endpoints. The caller owns the output package and any atlas layout.
 */
export async function renderHumanoidAnimationDirectionalViews(
  asset: HumanoidAsset,
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  options: HumanoidAnimationDirectionalRenderOptions,
): Promise<HumanoidAnimationDirectionalRenderedArtifact[]> {
  if (!options || !Array.isArray(options.clipNames) || options.clipNames.length < 1 ||
      options.clipNames.length > 4 || options.clipNames.some((name) => typeof name !== 'string' || !name.trim() || name.length > 96) ||
      new Set(options.clipNames).size !== options.clipNames.length) {
    throw new TypeError('HUMANOID_ANIMATION_CLIP_SELECTION_INVALID');
  }
  const frameCount = options.frameCount ?? 8;
  if (!Number.isSafeInteger(frameCount) || frameCount < 2 || frameCount > 8) {
    throw new RangeError('HUMANOID_ANIMATION_FRAME_COUNT_OUT_OF_RANGE');
  }
  const defaultLooped = options.loop ?? true;
  const loopByClip = options.loopByClip;
  if (typeof defaultLooped !== 'boolean' || (loopByClip !== undefined &&
      (loopByClip === null || typeof loopByClip !== 'object' || Array.isArray(loopByClip) ||
       (Object.getPrototypeOf(loopByClip) !== Object.prototype && Object.getPrototypeOf(loopByClip) !== null) ||
       Object.entries(loopByClip).some(([name, value]) =>
         !options.clipNames.includes(name) || typeof value !== 'boolean')))) {
    throw new TypeError('HUMANOID_ANIMATION_LOOP_FLAG_INVALID');
  }
  const isLooped = (clipName: string) =>
    loopByClip && Object.prototype.hasOwnProperty.call(loopByClip, clipName)
      ? loopByClip[clipName]!
      : defaultLooped;
  const maxTotalBytes = options.maxTotalBytes ?? 32 * 1024 * 1024;
  const maxBytesPerView = options.maxBytesPerView ?? 2 * 1024 * 1024;
  if (!Number.isSafeInteger(maxTotalBytes) || maxTotalBytes < maxBytesPerView || maxTotalBytes > 64 * 1024 * 1024) {
    throw new RangeError('HUMANOID_ANIMATION_TOTAL_BYTE_BUDGET_OUT_OF_RANGE');
  }
  if (!Number.isSafeInteger(maxBytesPerView) || maxBytesPerView < 1024 || maxBytesPerView > 8 * 1024 * 1024) {
    throw new RangeError('HUMANOID_ANIMATION_FRAME_BYTE_BUDGET_OUT_OF_RANGE');
  }
  if (!asset?.animations?.length) throw new Error('HUMANOID_ANIMATION_CLIPS_UNAVAILABLE');

  const selectedClips = options.clipNames.map((name) => {
    const matches = asset.animations.filter((clip) => clip.name === name);
    if (matches.length !== 1) throw new Error('HUMANOID_ANIMATION_CLIP_NOT_FOUND_OR_AMBIGUOUS:' + name);
    const clip = matches[0]!;
    if (!Number.isFinite(clip.duration) || clip.duration <= 0 || clip.tracks.length === 0) {
      throw new Error('HUMANOID_ANIMATION_CLIP_INVALID:' + name);
    }
    return clip;
  });
  const width = options.width ?? 256;
  const height = options.height ?? 256;
  const identityFingerprint = await computeHumanoidIdentityFingerprint(asset);
  const lightingFingerprint = await computeHumanoidLightingFingerprint(scene);
  const renderOptions: HumanoidDirectionalRenderOptions = {
    ...options,
    identityFingerprint,
    lightingFingerprint,
    width,
    height,
    maxBytesPerView,
  };
  const mixer = new THREE.AnimationMixer(asset.root);
  const boneSnapshots = asset.skeleton.bones.map((bone) => ({
    bone,
    position: bone.position.clone(),
    quaternion: bone.quaternion.clone(),
    scale: bone.scale.clone(),
  }));
  const rootQuaternion = asset.root.quaternion.clone();
  const previousMeshBounds = asset.mesh.boundingBox;
  const previousMeshBoundsSnapshot = previousMeshBounds?.clone() ?? null;
  const previousMeshSphere = asset.mesh.boundingSphere;
  const previousMeshSphereSnapshot = previousMeshSphere?.clone() ?? null;
  const output: HumanoidAnimationDirectionalRenderedArtifact[] = [];
  let totalBytes = 0;
  const restoreRigPose = () => {
    for (const snapshot of boneSnapshots) {
      snapshot.bone.position.copy(snapshot.position);
      snapshot.bone.quaternion.copy(snapshot.quaternion);
      snapshot.bone.scale.copy(snapshot.scale);
    }
    asset.root.quaternion.copy(rootQuaternion);
    asset.root.updateMatrixWorld(true);
    asset.mesh.skeleton.update();
  };
  try {
    // A single fixed world-space framing box is computed across every requested
    // clip/time sample and all eight subject-facing yaws. SkinnedMesh.computeBoundingBox
    // uses getVertexPosition(), so this prepass measures the actually deformed vertices.
    const sharedFramingBounds = new THREE.Box3().makeEmpty();
    // SkinnedMesh.computeBoundingBox() measures only its own vertex stream.
    // Keep local bounds for rigid detail meshes (eyes, fingers, nails, toes)
    // so bone-parented accessories cannot be clipped by the shared atlas frame.
    const attachedDetailBounds: Array<{ mesh: THREE.Mesh; localBounds: THREE.Box3 }> = [];
    asset.root.traverse((object) => {
      const detailMesh = object as THREE.Mesh;
      if (!detailMesh.isMesh || object === asset.mesh) return;
      const position = detailMesh.geometry.getAttribute('position');
      if (!position || position.count === 0) return;
      const localBounds = new THREE.Box3().makeEmpty();
      const point = new THREE.Vector3();
      for (let index = 0; index < position.count; index += 1) {
        localBounds.expandByPoint(point.fromBufferAttribute(position, index));
      }
      if (!localBounds.isEmpty()) attachedDetailBounds.push({ mesh: detailMesh, localBounds });
    });
    const directions = HUMANOID_DIRECTIONS;
    for (const clip of selectedClips) {
      const clipLooped = isLooped(clip.name);
      mixer.stopAllAction();
      restoreRigPose();
      mixer.setTime(0);
      const action = mixer.clipAction(clip);
      action.reset();
      action.setLoop(clipLooped ? THREE.LoopRepeat : THREE.LoopOnce, clipLooped ? Infinity : 1);
      action.clampWhenFinished = !clipLooped;
      action.play();
      for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
        const sampleTimeSec = clipLooped
          ? (clip.duration * frameIndex) / frameCount
          : (clip.duration * frameIndex) / (frameCount - 1);
        asset.root.quaternion.copy(rootQuaternion);
        asset.root.updateMatrixWorld(true);
        mixer.setTime(sampleTimeSec);
        asset.root.updateMatrixWorld(true);
        asset.mesh.skeleton.update();
        asset.mesh.computeBoundingBox();
        const deformedLocalBounds = asset.mesh.boundingBox;
        if (!deformedLocalBounds || deformedLocalBounds.isEmpty()) {
          throw new Error('HUMANOID_ANIMATION_DEFORMED_BOUNDS_INVALID:' + clip.name + ':' + frameIndex);
        }
        for (const direction of directions) {
          const facing = new THREE.Quaternion().setFromAxisAngle(
            THREE.Object3D.DEFAULT_UP,
            THREE.MathUtils.degToRad(direction.yawDeg),
          );
          asset.root.quaternion.copy(rootQuaternion).multiply(facing);
          asset.root.updateMatrixWorld(true);
          asset.mesh.skeleton.update();
          sharedFramingBounds.union(deformedLocalBounds.clone().applyMatrix4(asset.mesh.matrixWorld));
          for (const detail of attachedDetailBounds) {
            sharedFramingBounds.union(detail.localBounds.clone().applyMatrix4(detail.mesh.matrixWorld));
          }
        }
      }
    }
    if (sharedFramingBounds.isEmpty() ||
        ![sharedFramingBounds.min.x, sharedFramingBounds.min.y, sharedFramingBounds.min.z,
          sharedFramingBounds.max.x, sharedFramingBounds.max.y, sharedFramingBounds.max.z].every(Number.isFinite)) {
      throw new Error('HUMANOID_ANIMATION_SHARED_FRAMING_BOUNDS_INVALID');
    }

    // Reset after the bounds prepass; all camera views reuse one fixed world-space box.
    mixer.stopAllAction();
    restoreRigPose();
    mixer.setTime(0);
    for (const clip of selectedClips) {
      const clipLooped = isLooped(clip.name);
      mixer.stopAllAction();
      restoreRigPose();
      mixer.setTime(0);
      const action = mixer.clipAction(clip);
      action.reset();
      action.setLoop(clipLooped ? THREE.LoopRepeat : THREE.LoopOnce, clipLooped ? Infinity : 1);
      action.clampWhenFinished = !clipLooped;
      action.play();

      for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
        const sampleTimeSec = clipLooped
          ? (clip.duration * frameIndex) / frameCount
          : (clip.duration * frameIndex) / (frameCount - 1);
        asset.root.quaternion.copy(rootQuaternion);
        asset.root.updateMatrixWorld(true);
        mixer.setTime(sampleTimeSec);
        asset.root.updateMatrixWorld(true);
        const remainingBytes = maxTotalBytes - totalBytes;
        if (remainingBytes < 1024) {
          throw new Error('HUMANOID_ANIMATION_TOTAL_BYTE_BUDGET_EXCEEDED');
        }
        const batchMaxBytesPerView = Math.min(maxBytesPerView, remainingBytes);
        const directional = await renderHumanoidDirectionalViews(asset, renderer, scene, {
          ...renderOptions,
          framingBounds: sharedFramingBounds,
          maxBytesPerView: batchMaxBytesPerView,
          maxTotalBytes: remainingBytes,
        });
        const clipSlug = clip.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'animation';
        const clipKey = hashSeed(clip.name, asset.seed).toString(16).padStart(8, '0');
        for (const frame of directional) {
          totalBytes += frame.byteLength;
          if (totalBytes > maxTotalBytes) {
            throw new Error('HUMANOID_ANIMATION_TOTAL_BYTE_BUDGET_EXCEEDED');
          }
          output.push({
            ...frame,
            artifactId: `humanoid-${asset.seed}-${clipSlug}-${clipKey}-f${frameIndex}-${frame.direction}`,
            animationName: clip.name,
            frameIndex,
            frameCount,
            sampleTimeSec,
            looped: clipLooped,
          });
        }
      }
    }
    const expectedCount = selectedClips.length * frameCount * HUMANOID_DIRECTIONS.length;
    if (output.length !== expectedCount ||
        new Set(output.map((artifact) => artifact.artifactId)).size !== expectedCount) {
      throw new Error('HUMANOID_ANIMATION_DIRECTIONAL_ARTIFACT_SET_INCOMPLETE');
    }
    for (const clip of selectedClips) {
      for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
        const frameSet = output.filter((artifact) => artifact.animationName === clip.name && artifact.frameIndex === frameIndex);
        const consistency = await verifyHumanoidDirectionalConsistency(asset, frameSet, identityFingerprint);
        if (!consistency.valid) throw new Error('HUMANOID_ANIMATION_IDENTITY_CONSISTENCY_FAILED:' + clip.name + ':' + frameIndex + ':' + consistency.issues.join(','));
      }
    }
    return output;
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(asset.root);
    restoreRigPose();
    if (previousMeshBounds && previousMeshBoundsSnapshot) previousMeshBounds.copy(previousMeshBoundsSnapshot);
    if (previousMeshSphere && previousMeshSphereSnapshot) previousMeshSphere.copy(previousMeshSphereSnapshot);
    asset.mesh.boundingBox = previousMeshBounds;
    asset.mesh.boundingSphere = previousMeshSphere;
  }
}

/** Creates compatible high/medium/low topology variants with an identical humanoid bone contract. */
export function generateHumanoidLodSet(options: HumanoidGenerationOptions): HumanoidLodSet {
  const common = { ...options };
  const lod0 = generateHumanoidAsset({ ...common, qualityTier: 'cinematic' });
  let lod1: HumanoidAsset | null = null;
  let lod2: HumanoidAsset | null = null;
  try {
    lod1 = generateHumanoidAsset({ ...common, qualityTier: 'hero' });
    lod2 = generateHumanoidAsset({ ...common, qualityTier: 'mobile' });
    lod0.root.userData.lodLevel = 0;
    lod1.root.userData.lodLevel = 1;
    lod2.root.userData.lodLevel = 2;
    if (!(lod0.report.triangleCount > lod1.report.triangleCount &&
          lod1.report.triangleCount > lod2.report.triangleCount)) {
      throw new Error('HUMANOID_LOD_TRIANGLE_ORDER_INVALID');
    }
    return { lod0, lod1, lod2 };
  } catch (error) {
    lod0.dispose();
    lod1?.dispose();
    lod2?.dispose();
    throw error;
  }
}

function distanceSquaredToSegment(point: THREE.Vector3, start: THREE.Vector3, end: THREE.Vector3): number {
  const abx = end.x - start.x;
  const aby = end.y - start.y;
  const abz = end.z - start.z;
  const lengthSq = Math.max(1e-8, abx * abx + aby * aby + abz * abz);
  const apx = point.x - start.x;
  const apy = point.y - start.y;
  const apz = point.z - start.z;
  const t = clamp((apx * abx + apy * aby + apz * abz) / lengthSq, 0, 1);
  const dx = point.x - (start.x + abx * t);
  const dy = point.y - (start.y + aby * t);
  const dz = point.z - (start.z + abz * t);
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Best-effort automatic skinning for a clean, centered, neutral T-pose biped mesh.
 * This does not repair topology or infer arbitrary poses; it builds a standard 29-bone
 * rig and assigns four nearest-segment weights using bounded inverse-distance weighting.
 */
export function autoRigHumanoidMesh(source: THREE.Mesh, prompt = 'Imported humanoid'): HumanoidAsset {
  if (source instanceof THREE.SkinnedMesh) throw new Error('HUMANOID_SOURCE_ALREADY_SKINNED');
  if (!source.geometry?.getAttribute('position')) throw new Error('HUMANOID_SOURCE_POSITION_MISSING');
  source.updateWorldMatrix(true, false);
  const geometry = source.geometry.clone();
  const sourcePosition = geometry.getAttribute('position');
  const sourceTriangles = geometry.index ? Math.floor(geometry.index.count / 3) : Math.floor(sourcePosition.count / 3);
  if (sourcePosition.count > 200_000 || sourceTriangles > 400_000) {
    geometry.dispose();
    throw new Error('HUMANOID_SOURCE_COMPLEXITY_LIMIT');
  }
  geometry.applyMatrix4(source.matrixWorld);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  if (!bounds) { geometry.dispose(); throw new Error('HUMANOID_SOURCE_BOUNDS_MISSING'); }
  const size = bounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(size.y) || size.y < 0.45 || size.x / size.y < 0.22 || size.x / size.y > 1.75 || size.z / size.y > 0.72) {
    geometry.dispose();
    throw new Error('HUMANOID_SOURCE_PROPORTIONS_UNSUPPORTED');
  }
  const scale = 1.85 / size.y;
  const center = bounds.getCenter(new THREE.Vector3());
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(
      i,
      (position.getX(i) - center.x) * scale,
      (position.getY(i) - bounds.min.y) * scale,
      (position.getZ(i) - center.z) * scale
    );
  }
  position.needsUpdate = true;
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  geometry.deleteAttribute('skinIndex');
  geometry.deleteAttribute('skinWeight');

  const rig = createHumanoidSkeleton();
  const root = new THREE.Group();
  root.name = 'MUNGIL_AutoRiggedHumanoid';
  root.userData.generator = 'MUNGIL Humanoid Auto-Rig';
  root.userData.sourceName = prompt.slice(0, 96);
  root.userData.riggingMethod = 'nearest-bone-segment-four-influence';
  const widthScale = Math.max(0.55, Math.min(1.45, size.x * scale / 2.05));
  const depthScale = Math.max(0.55, Math.min(1.8, size.z * scale / 0.30));
  scaleRigBonePositions(rig.bones, new THREE.Vector3(widthScale, 1, depthScale));
  root.add(rig.rootBone);
  root.updateMatrixWorld(true);

  const boneIndex = new Map(rig.bones.map((bone, index) => [bone.name, index]));
  const segments: Array<{ name: string; start: THREE.Vector3; end: THREE.Vector3 }> = [];
  for (const bone of rig.bones) {
    if (!(bone.parent instanceof THREE.Bone)) continue;
    const start = new THREE.Vector3();
    const end = new THREE.Vector3();
    bone.parent.getWorldPosition(start);
    bone.getWorldPosition(end);
    segments.push({ name: bone.name, start, end });
  }
  if (segments.length < 20) {
    geometry.dispose();
    throw new Error('HUMANOID_RIG_SEGMENTS_INCOMPLETE');
  }

  const indices: number[] = [];
  const weights: number[] = [];
  const point = new THREE.Vector3();
  const nearestIndices = [-1, -1, -1, -1];
  const nearestDistances = [Infinity, Infinity, Infinity, Infinity];
  for (let vertex = 0; vertex < position.count; vertex++) {
    point.fromBufferAttribute(position, vertex);
    nearestIndices.fill(-1);
    nearestDistances.fill(Infinity);
    for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex++) {
      const segment = segments[segmentIndex]!;
      const distance = distanceSquaredToSegment(point, segment.start, segment.end);
      for (let slot = 0; slot < 4; slot++) {
        if (distance >= nearestDistances[slot]!) continue;
        for (let shift = 3; shift > slot; shift--) {
          nearestDistances[shift] = nearestDistances[shift - 1]!;
          nearestIndices[shift] = nearestIndices[shift - 1]!;
        }
        nearestDistances[slot] = distance;
        nearestIndices[slot] = segmentIndex;
        break;
      }
    }
    let total = 0;
    const raw = [0, 0, 0, 0];
    for (let slot = 0; slot < 4; slot++) {
      raw[slot] = 1 / Math.max(0.0004, nearestDistances[slot]!);
      total += raw[slot]!;
    }
    for (let slot = 0; slot < 4; slot++) {
      const segment = segments[nearestIndices[slot]!]!;
      indices.push(boneIndex.get(segment.name)!);
      weights.push(raw[slot]! / total);
    }
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));

  const sourceMaterials = Array.isArray(source.material) ? source.material : [source.material];
  const materials = sourceMaterials.map((material) => material.clone());
  const maxMaterialIndex = geometry.groups.reduce((max, group) => Math.max(max, group.materialIndex ?? 0), 0);
  while (materials.length <= maxMaterialIndex) materials.push(sourceMaterials[0]!.clone());
  const mesh = new THREE.SkinnedMesh(geometry, materials);
  mesh.name = 'AutoRiggedHumanoidMesh';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  Object.assign(mesh.userData, root.userData);
  root.add(mesh);
  mesh.add(rig.rootBone);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(rig.bones);
  skeleton.calculateInverses();
  mesh.bind(skeleton, mesh.matrixWorld);
  mesh.normalizeSkinWeights();

  const baseAnimations = createAnimationClips(rig.map.get('Hips')?.position.y ?? 0.91);
  const existingClipNames = new Set(baseAnimations.map((clip) => clip.name));
  const animations = [
    ...baseAnimations,
    ...createUniversalAnimationLibrary(rig.map, { seed: hashSeed(prompt, 0) })
      .filter((clip) => !existingClipNames.has(clip.name)),
  ];
  const bones = new Map(rig.map);
  const report = validateHumanoidAsset({ mesh, skeleton, bones, animations });
  if (!report.valid) {
    geometry.dispose();
    materials.forEach((material) => material.dispose());
    skeleton.dispose();
    throw new Error('HUMANOID_AUTO_RIG_VALIDATION_FAILED:' + report.issues.join(','));
  }
  root.userData.qualityReport = report;
  mesh.userData.qualityReport = report;
  return {
    root, mesh, skeleton, bones, animations,
    seed: hashSeed(prompt, 0), qualityTier: 'hero', artStyle: 'stylized', report,
    dispose: () => {
      geometry.dispose();
      materials.forEach((material) => material.dispose());
      skeleton.dispose();
    },
  };
}


export interface HumanoidRetargetOptions {
  /** Explicit target-bone -> source-bone names; inferred Mixamo/common names are used when omitted. */
  boneNameMap?: Record<string, string>;
  fps?: number;
  scale?: number;
  useFirstFramePosition?: boolean;
}

const RETARGET_BONE_ALIASES: Record<string, string[]> = {
  Root: ['Root', 'root'],
  Hips: ['Hips', 'Hip', 'Pelvis', 'pelvis'],
  Spine: ['Spine', 'Spine1', 'Spine01', 'spine_01'],
  Chest: ['Chest', 'Spine2', 'Spine02', 'spine_02'],
  UpperChest: ['UpperChest', 'Spine3', 'Spine03', 'spine_03'],
  Neck: ['Neck', 'Neck01', 'Neck_01', 'neck_01'],
  Head: ['Head'],
  LeftShoulder: ['LeftShoulder', 'LeftClavicle', 'clavicle_l'],
  LeftUpperArm: ['LeftUpperArm', 'LeftArm', 'upperarm_l'],
  LeftLowerArm: ['LeftLowerArm', 'LeftForeArm', 'lowerarm_l'],
  LeftHand: ['LeftHand', 'hand_l'],
  LeftThumbProximal: ['LeftThumbProximal', 'LeftHandThumb1', 'LeftThumb1', 'thumb_01_l'],
  LeftIndexProximal: ['LeftIndexProximal', 'LeftHandIndex1', 'LeftIndex1', 'index_01_l'],
  LeftMiddleProximal: ['LeftMiddleProximal', 'LeftHandMiddle1', 'LeftMiddle1', 'middle_01_l'],
  RightShoulder: ['RightShoulder', 'RightClavicle', 'clavicle_r'],
  RightUpperArm: ['RightUpperArm', 'RightArm', 'upperarm_r'],
  RightLowerArm: ['RightLowerArm', 'RightForeArm', 'lowerarm_r'],
  RightHand: ['RightHand', 'hand_r'],
  RightThumbProximal: ['RightThumbProximal', 'RightHandThumb1', 'RightThumb1', 'thumb_01_r'],
  RightIndexProximal: ['RightIndexProximal', 'RightHandIndex1', 'RightIndex1', 'index_01_r'],
  RightMiddleProximal: ['RightMiddleProximal', 'RightHandMiddle1', 'RightMiddle1', 'middle_01_r'],
  LeftUpperLeg: ['LeftUpperLeg', 'LeftUpLeg', 'thigh_l'],
  LeftLowerLeg: ['LeftLowerLeg', 'LeftLeg', 'calf_l'],
  LeftFoot: ['LeftFoot', 'foot_l'],
  LeftToes: ['LeftToes', 'LeftToeBase', 'ball_l', 'ball_leaf_l'],
  RightUpperLeg: ['RightUpperLeg', 'RightUpLeg', 'thigh_r'],
  RightLowerLeg: ['RightLowerLeg', 'RightLeg', 'calf_r'],
  RightFoot: ['RightFoot', 'foot_r'],
  RightToes: ['RightToes', 'RightToeBase', 'ball_r', 'ball_leaf_r'],
};

function normalizeBoneName(name: string): string {
  const leaf = name.split(/[|/]/).pop() ?? name;
  return leaf.toLowerCase().replace(/^mixamorig[:_]?/, '').replace(/[^a-z0-9]/g, '');
}

export function inferHumanoidBoneNameMap(sourceSkeleton: THREE.Skeleton): Record<string, string> {
  const sourceNames = sourceSkeleton.bones.map((bone) => bone.name);
  const normalized = new Map(sourceNames.map((name) => [normalizeBoneName(name), name]));
  const mapping: Record<string, string> = {};
  for (const [targetName, aliases] of Object.entries(RETARGET_BONE_ALIASES)) {
    for (const alias of aliases) {
      const found = normalized.get(normalizeBoneName(alias));
      if (found) {
        mapping[targetName] = found;
        break;
      }
    }
  }
  return mapping;
}

/** Retargets a source GLB animation onto the standard humanoid rig and appends a validated clip. */
export function retargetHumanoidClip(
  target: HumanoidAsset,
  sourceRoot: THREE.Object3D,
  sourceSkeleton: THREE.Skeleton,
  sourceClip: THREE.AnimationClip,
  options: HumanoidRetargetOptions = {}
): THREE.AnimationClip {
  if (!sourceClip.tracks.length || sourceClip.duration <= 0) throw new Error('HUMANOID_RETARGET_SOURCE_CLIP_INVALID');
  if (!sourceSkeleton.bones.length) throw new Error('HUMANOID_RETARGET_SOURCE_SKELETON_EMPTY');
  const sourceObjectIds = new Set<number>();
  sourceRoot.traverse((object) => sourceObjectIds.add(object.id));
  if (sourceSkeleton.bones.some((bone) => !sourceObjectIds.has(bone.id))) {
    throw new Error('HUMANOID_RETARGET_SOURCE_BONES_NOT_IN_SCENE');
  }

  const names = options.boneNameMap ?? inferHumanoidBoneNameMap(sourceSkeleton);
  const required = ['Hips', 'Spine', 'Head', 'LeftUpperArm', 'RightUpperArm', 'LeftUpperLeg', 'RightUpperLeg'];
  for (const name of required) {
    if (!names[name] || !sourceSkeleton.bones.some((bone) => bone.name === names[name])) {
      throw new Error('HUMANOID_RETARGET_BONE_MAP_INCOMPLETE:' + name);
    }
  }

  const sourceCarrier = sourceRoot as THREE.Object3D & { skeleton?: THREE.Skeleton };
  const targetCarrier = target.root as THREE.Group & { skeleton?: THREE.Skeleton };
  const previousSourceSkeleton = sourceCarrier.skeleton;
  const previousTargetSkeleton = targetCarrier.skeleton;
  const snapshot = (skeleton: THREE.Skeleton) => skeleton.bones.map((bone) => ({
    bone,
    position: bone.position.clone(),
    quaternion: bone.quaternion.clone(),
    scale: bone.scale.clone(),
  }));
  const sourcePose = snapshot(sourceSkeleton);
  const targetPose = snapshot(target.skeleton);

  try {
    sourceCarrier.skeleton = sourceSkeleton;
    targetCarrier.skeleton = target.skeleton;
    sourceRoot.updateMatrixWorld(true);
    target.root.updateMatrixWorld(true);
    const clip = retargetClip(targetCarrier, sourceCarrier, sourceClip, {
      names,
      hip: names.Hips ?? 'Hips',
      fps: options.fps ?? 30,
      scale: options.scale ?? 1,
      useFirstFramePosition: options.useFirstFramePosition ?? false,
      preserveBoneMatrix: true,
      preserveHipPosition: true,
    });
    clip.name = 'Retargeted_' + (sourceClip.name || 'Animation');
    const existingIndex = target.animations.findIndex((item) => item.name === clip.name);
    const previousClip = existingIndex >= 0 ? target.animations[existingIndex] : undefined;
    if (existingIndex >= 0) target.animations[existingIndex] = clip;
    else target.animations.push(clip);

    const report = validateHumanoidAsset(target);
    if (!report.valid) {
      if (existingIndex >= 0 && previousClip) target.animations[existingIndex] = previousClip;
      else target.animations.pop();
      throw new Error('HUMANOID_RETARGET_VALIDATION_FAILED:' + report.issues.join(','));
    }
    target.report = report;
    target.root.userData.qualityReport = report;
    target.mesh.userData.qualityReport = report;
    const retargetedNames = target.animations
      .filter((item) => item.name.startsWith('Retargeted_'))
      .map((item) => item.name);
    target.root.userData.retargetedClipNames = retargetedNames;
    target.mesh.userData.retargetedClipNames = retargetedNames;
    return clip;
  } finally {
    for (const state of sourcePose) {
      state.bone.position.copy(state.position);
      state.bone.quaternion.copy(state.quaternion);
      state.bone.scale.copy(state.scale);
    }
    for (const state of targetPose) {
      state.bone.position.copy(state.position);
      state.bone.quaternion.copy(state.quaternion);
      state.bone.scale.copy(state.scale);
    }
    if (previousSourceSkeleton) sourceCarrier.skeleton = previousSourceSkeleton;
    else delete sourceCarrier.skeleton;
    if (previousTargetSkeleton) targetCarrier.skeleton = previousTargetSkeleton;
    else delete targetCarrier.skeleton;
    sourceRoot.updateMatrixWorld(true);
    target.root.updateMatrixWorld(true);
  }
}

function extractGlbJson(bytes: Uint8Array): Record<string, unknown> {
  if (bytes.length < 20 || bytes[0] !== 0x67 || bytes[1] !== 0x6c || bytes[2] !== 0x54 || bytes[3] !== 0x46) {
    throw new Error('HUMANOID_EXPORT_NOT_GLB');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  const jsonType = view.getUint32(16, true);
  if (jsonType !== 0x4e4f534a || jsonLength > bytes.byteLength - 20) throw new Error('HUMANOID_EXPORT_JSON_CHUNK_INVALID');
  const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, 20 + jsonLength)).replace(/[\\u0000\\u0020]+$/g, '');
  const parsed: unknown = JSON.parse(json);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('HUMANOID_EXPORT_JSON_INVALID');
  return parsed as Record<string, unknown>;
}

/** Restores the neutral bind pose before export or a new animation preview. */
export function resetHumanoidRestPose(asset: Pick<HumanoidAsset, 'root' | 'skeleton'>): void {
  for (const bone of asset.skeleton.bones) {
    const rest = bone.userData.mungilRestPose as {
      position?: [number, number, number];
      quaternion?: [number, number, number, number];
      scale?: [number, number, number];
    } | undefined;
    if (!rest?.position || !rest.quaternion || !rest.scale) continue;
    bone.position.fromArray(rest.position);
    bone.quaternion.fromArray(rest.quaternion);
    bone.scale.fromArray(rest.scale);
  }
  asset.root.updateMatrixWorld(true);
}

export interface HumanoidGlbExportOptions {
  /** Include the eight named directional cameras as real glTF camera nodes. */
  includeDirectionalCameras?: boolean;
  /** Applied only when includeDirectionalCameras is enabled. */
  cameraOptions?: HumanoidDirectionalCameraOptions;
  /** Optional 8–96 camera coverage matrix. Takes precedence over cameraOptions. */
  cameraCoverage?: HumanoidCameraCoverageOptions;
}

/**
 * Exports a validated, portable GLB 2.0 with skin, inverse bind matrices and named clips.
 * Directional camera nodes are opt-in to preserve the existing compact export contract.
 */
export async function exportHumanoidGlb(
  asset: HumanoidAsset,
  options: HumanoidGlbExportOptions = {},
): Promise<Uint8Array> {
  const before = validateHumanoidAsset(asset);
  if (!before.valid) throw new Error(`HUMANOID_EXPORT_SOURCE_INVALID:${before.issues.join(',')}`);
  const snapshots = asset.skeleton.bones.map((bone) => ({
    bone,
    position: bone.position.clone(),
    quaternion: bone.quaternion.clone(),
    scale: bone.scale.clone(),
  }));
  const directionalCameras: HumanoidDirectionalView[] = [];
  const canEncodeTextureMaps = typeof document !== 'undefined';
  const exportMaterials = Array.isArray(asset.mesh.material) ? asset.mesh.material : [asset.mesh.material];
  const previousHeadlessTextureMapsOmitted = asset.mesh.userData.headlessTextureMapsOmitted;
  const textureSnapshots = exportMaterials.map((material) => {
    const pbr = material as THREE.MeshStandardMaterial;
    return {
      material: pbr,
      map: pbr.map,
      normalMap: pbr.normalMap,
      roughnessMap: pbr.roughnessMap,
      metalnessMap: pbr.metalnessMap,
    };
  });
  try {
    if (!canEncodeTextureMaps) {
      for (const snapshot of textureSnapshots) {
        snapshot.material.map = null;
        snapshot.material.normalMap = null;
        snapshot.material.roughnessMap = null;
        snapshot.material.metalnessMap = null;
      }
      asset.mesh.userData.headlessTextureMapsOmitted = true;
    }
    resetHumanoidRestPose(asset);
    asset.root.updateMatrixWorld(true);
    if (options.cameraCoverage && !options.includeDirectionalCameras) {
      throw new Error('HUMANOID_CAMERA_COVERAGE_REQUIRES_DIRECTIONAL_CAMERAS');
    }
    if (options.includeDirectionalCameras) {
      directionalCameras.push(...(
        options.cameraCoverage
          ? buildHumanoidCameraCoverageSet(asset, options.cameraCoverage)
          : buildHumanoidDirectionalCameraSet(asset, options.cameraOptions)
      ));
      for (const view of directionalCameras) asset.mesh.attach(view.camera);
    }
    ensureGlbBinaryFileReaderSupport();
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const exporter = new GLTFExporter();
    asset.root.updateMatrixWorld(true);
    const exported = await exporter.parseAsync(asset.mesh, {
      binary: true,
      trs: true,
      onlyVisible: true,
      animations: [...asset.animations],
    });
    if (!(exported instanceof ArrayBuffer)) throw new Error('HUMANOID_EXPORT_BINARY_REQUIRED');
    const bytes = new Uint8Array(exported);
    const preflight = preflightGltf(bytes);
    if (!preflight.ok) throw new Error(`HUMANOID_EXPORT_GLTF_INVALID:${preflight.issues[0]?.code ?? 'UNKNOWN'}`);
    const json = extractGlbJson(bytes);
    const skins = Array.isArray(json.skins) ? json.skins : [];
    const animations = Array.isArray(json.animations) ? json.animations : [];
    if (!skins.length) throw new Error('HUMANOID_EXPORT_SKIN_MISSING');
    const firstSkin = skins[0] as { joints?: unknown[]; inverseBindMatrices?: number };
    if (!Array.isArray(firstSkin.joints) || firstSkin.joints.length !== 29) throw new Error('HUMANOID_EXPORT_JOINT_MAP_INVALID');
    if (!Number.isInteger(firstSkin.inverseBindMatrices)) throw new Error('HUMANOID_EXPORT_INVERSE_BIND_MATRICES_MISSING');
    const exportedNames = animations.map((item) => (item as { name?: string }).name ?? '');
    for (const required of before.animationNames) {
      if (!exportedNames.includes(required)) throw new Error('HUMANOID_EXPORT_ANIMATION_MISSING:' + required);
    }
    if (options.includeDirectionalCameras) {
      const nodes = Array.isArray(json.nodes) ? json.nodes as Array<Record<string, unknown>> : [];
      const cameraNodes = nodes.filter((node) => Number.isInteger(node.camera));
      const cameraExtras = cameraNodes.map((node) => (
        node.extras && typeof node.extras === 'object'
          ? node.extras as Record<string, unknown>
          : {}
      ));
      if (options.cameraCoverage) {
        const expectedIds = directionalCameras.map((view) => view.camera.userData.coverageId);
        const exportedIds = cameraExtras.map((extras) => extras.coverageId);
        if (expectedIds.some((coverageId) => typeof coverageId !== 'string') ||
            new Set(expectedIds).size !== directionalCameras.length ||
            cameraNodes.length !== directionalCameras.length ||
            new Set(exportedIds).size !== expectedIds.length ||
            expectedIds.some((coverageId) => !exportedIds.includes(coverageId))) {
          throw new Error('HUMANOID_EXPORT_CAMERA_COVERAGE_INVALID');
        }
      } else {
        const expectedDirections = HUMANOID_DIRECTIONS.map(({ direction }) => direction);
        const exportedDirections = cameraExtras.map((extras) => extras.direction);
        if (cameraNodes.length !== expectedDirections.length) {
          throw new Error('HUMANOID_EXPORT_DIRECTIONAL_CAMERA_COUNT_INVALID');
        }
        for (const direction of expectedDirections) {
          if (!exportedDirections.includes(direction)) {
            throw new Error('HUMANOID_EXPORT_DIRECTIONAL_CAMERA_MISSING:' + direction);
          }
        }
      }
    }
    return bytes;
  } finally {
    for (const view of directionalCameras) view.camera.removeFromParent();
    for (const snapshot of textureSnapshots) {
      snapshot.material.map = snapshot.map;
      snapshot.material.normalMap = snapshot.normalMap;
      snapshot.material.roughnessMap = snapshot.roughnessMap;
      snapshot.material.metalnessMap = snapshot.metalnessMap;
    }
    if (previousHeadlessTextureMapsOmitted === undefined) {
      delete asset.mesh.userData.headlessTextureMapsOmitted;
    } else {
      asset.mesh.userData.headlessTextureMapsOmitted = previousHeadlessTextureMapsOmitted;
    }
    for (const snapshot of snapshots) {
      snapshot.bone.position.copy(snapshot.position);
      snapshot.bone.quaternion.copy(snapshot.quaternion);
      snapshot.bone.scale.copy(snapshot.scale);
    }
    asset.root.updateMatrixWorld(true);
  }
}
