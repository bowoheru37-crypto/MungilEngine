import * as THREE from 'three';
import { preflightGltf } from './gltfPreflight';

export type HumanoidQualityTier = 'mobile' | 'hero' | 'cinematic';
export type HumanoidArtStyle = 'stylized' | 'anime' | 'lowpoly' | 'cyberpunk' | 'semi_realistic' | 'realistic';
export type HumanoidBodyType = 'athletic' | 'slender' | 'broad' | 'heavy' | 'chibi';

export interface HumanoidGenerationOptions {
  prompt: string;
  seed?: number;
  qualityTier?: HumanoidQualityTier;
  artStyle?: HumanoidArtStyle;
  bodyType?: HumanoidBodyType;
  includeArmor?: boolean;
  includeCape?: boolean;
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

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / Math.max(1e-6, b - a));
  return t * t * (3 - 2 * t);
};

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
    const upperArm = makeBone(`${side}UpperArm`, shoulder, new THREE.Vector3(sign * 0.075, 0, 0), bones, map);
    const lowerArm = makeBone(`${side}LowerArm`, upperArm, new THREE.Vector3(sign * 0.29, 0, 0), bones, map);
    const hand = makeBone(`${side}Hand`, lowerArm, new THREE.Vector3(sign * 0.25, 0, 0), bones, map);
    makeBone(`${side}ThumbProximal`, hand, new THREE.Vector3(sign * 0.005, -0.025, 0.035), bones, map);
    makeBone(`${side}IndexProximal`, hand, new THREE.Vector3(sign * 0.015, -0.018, 0.065), bones, map);
    makeBone(`${side}MiddleProximal`, hand, new THREE.Vector3(sign * 0.015, -0.018, 0.015), bones, map);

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

function single(name: string): WeightFunction {
  return () => [[name, 1]];
}

function blendAtHeight(low: string, high: string, minY: number, maxY: number): WeightFunction {
  return (p) => {
    const t = smoothstep(minY, maxY, p.y);
    return [[low, 1 - t], [high, t]];
  };
}

function segmentWeights(
  start: THREE.Vector3,
  end: THREE.Vector3,
  startBone: string,
  endBone: string
): WeightFunction {
  const axis = end.clone().sub(start);
  const lengthSq = Math.max(1e-8, axis.lengthSq());
  return (p) => {
    const t = clamp01(p.clone().sub(start).dot(axis) / lengthSq);
    const blend = smoothstep(0.18, 0.82, t);
    return [[startBone, 1 - blend], [endBone, blend]];
  };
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

function createAnimationClips(): THREE.AnimationClip[] {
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
      vectorTrack('Hips', [0, 0.35, 0.8], [[0, 0.91, 0], [0, 1.12, 0], [0, 0.91, 0]]),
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
      const target = track.name.slice(0, track.name.lastIndexOf('.'));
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

export function generateHumanoidAsset(options: HumanoidGenerationOptions): HumanoidAsset {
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
  const segments = QUALITY_SEGMENTS[qualityTier];
  const bodyScale = bodyType === 'chibi' ? { x: 1.12, y: 0.86, z: 1.05 } :
    bodyType === 'slender' ? { x: 0.86, y: 1.02, z: 0.9 } :
    bodyType === 'broad' ? { x: 1.16, y: 1.0, z: 1.08 } :
    bodyType === 'heavy' ? { x: 1.24, y: 0.96, z: 1.18 } : { x: 1, y: 1, z: 1 };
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

  const materials = [
    new THREE.MeshStandardMaterial({ color: palette.skin, roughness: artStyle === 'realistic' ? 0.72 : 0.82 }),
    new THREE.MeshStandardMaterial({ color: palette.outfit, roughness: 0.78 }),
    new THREE.MeshStandardMaterial({ color: palette.hair, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: palette.armor, roughness: 0.38, metalness: 0.52 }),
    new THREE.MeshStandardMaterial({ color: palette.accent, roughness: 0.34, metalness: 0.28, emissive: palette.accent.clone().multiplyScalar(0.035) }),
  ];

  const rig = createHumanoidSkeleton();
  scaleRigBonePositions(rig.bones, new THREE.Vector3(bodyScale.x, bodyScale.y, bodyScale.z));
  const root = new THREE.Group();
  root.name = 'MUNGIL_Humanoid';
  root.userData.generator = 'MUNGIL Professional Humanoid Generator';
  root.userData.seed = seed;
  root.userData.qualityTier = qualityTier;
  root.userData.artStyle = artStyle;
  root.userData.humanoidBoneMap = [...BONE_NAMES];
  root.add(rig.rootBone);
  root.updateMatrixWorld(true);
  const boneIndex = new Map(rig.bones.map((bone, index) => [bone.name, index]));

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const groups: Array<{ start: number; count: number; material: number }> = [];

  const appendPart = (geometry: THREE.BufferGeometry, materialIndex: number, weightForVertex: WeightFunction, transform: THREE.Matrix4) => {
    geometry.applyMatrix4(transform);
    const pos = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    const baseVertex = positions.length / 3;
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i);
      const n = new THREE.Vector3().fromBufferAttribute(normal, i);
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
      uvs.push(uv?.getX(i) ?? 0, uv?.getY(i) ?? 0);
      const weights = normalizedInfluences(weightForVertex(p), boneIndex);
      skinIndices.push(...weights.indices);
      skinWeights.push(...weights.weights);
    }
    const sourceIndex = geometry.index;
    const start = indices.length;
    if (sourceIndex) {
      for (let i = 0; i < sourceIndex.count; i++) indices.push(baseVertex + sourceIndex.getX(i));
    } else {
      for (let i = 0; i < pos.count; i++) indices.push(baseVertex + i);
    }
    groups.push({ start, count: indices.length - start, material: materialIndex });
    geometry.dispose();
  };

  const addSphere = (
    center: [number, number, number],
    scale: [number, number, number],
    material: number,
    weights: WeightFunction,
    detail = 1
  ) => {
    const geo = new THREE.SphereGeometry(1, Math.max(8, Math.round(segments.radial * detail)), Math.max(6, Math.round(segments.vertical * detail)));
    const transform = new THREE.Matrix4().compose(
      new THREE.Vector3(center[0], center[1], center[2]),
      new THREE.Quaternion(),
      new THREE.Vector3(scale[0], scale[1], scale[2])
    );
    appendPart(geo, material, weights, transform);
  };

  const addCapsuleSegment = (
    start: [number, number, number],
    end: [number, number, number],
    radiusStart: number,
    radiusEnd: number,
    material: number,
    startBone: string,
    endBone: string
  ) => {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const direction = b.clone().sub(a);
    const length = direction.length();
    const geometry = new THREE.CylinderGeometry(radiusEnd, radiusStart, Math.max(0.001, length), segments.radial, 4, false);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    const transform = new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), quaternion, new THREE.Vector3(1, 1, 1));
    appendPart(geometry, material, segmentWeights(a.clone().addScaledVector(direction, -length * 0.5), a.clone().addScaledVector(direction, length * 0.5), startBone, endBone), transform);
  };

  // Core torso: overlapping sculptural volumes are deliberately kept inside a single skinned draw call.
  addSphere([0, 0.93, 0], [0.19, 0.17, 0.13], 1, blendAtHeight('Hips', 'Spine', 0.85, 1.12));
  addSphere([0, 1.13, 0], [0.16, 0.22, 0.115], 1, blendAtHeight('Spine', 'Chest', 1.03, 1.36));
  addSphere([0, 1.39, 0], [0.225, 0.23, 0.145], 1, blendAtHeight('Chest', 'UpperChest', 1.24, 1.59));
  addSphere([0, 1.56, 0], [0.24, 0.115, 0.14], options.includeArmor ? 3 : 1, single('UpperChest'));
  addSphere([0, 1.66, 0], [0.065, 0.105, 0.07], 0, blendAtHeight('Neck', 'Head', 1.60, 1.76));
  addSphere([0, 1.80, 0], [0.13, 0.17, 0.12], 0, single('Head'));
  addSphere([0, 1.73, 0.085], [0.092, 0.07, 0.055], 0, single('Head'));
  addSphere([0, 1.79, 0.115], [0.018, 0.026, 0.012], 4, single('Head'));
  addSphere([0, 1.87, -0.012], [0.14, 0.075, 0.13], 2, single('Head'));
  addSphere([0, 1.83, -0.085], [0.115, 0.105, 0.055], 2, single('Head'));

  // Facial details and hairline. Eyes are paired and mirrored with a consistent forward (+Z) axis.
  for (const sign of [-1, 1]) {
    addSphere([sign * 0.052, 1.805, 0.111], [0.018, 0.012, 0.009], 2, single('Head'));
    addSphere([sign * 0.052, 1.805, 0.12], [0.007, 0.007, 0.004], 4, single('Head'));
    addSphere([sign * 0.17, 1.54, 0], [0.105, 0.115, 0.13], options.includeArmor ? 3 : 1, single(sign > 0 ? 'LeftShoulder' : 'RightShoulder'));
    addSphere([sign * 0.63, 1.50, 0], [0.075, 0.075, 0.075], 1, single(sign > 0 ? 'LeftLowerArm' : 'RightLowerArm'));
    addSphere([sign * 0.88, 1.48, 0.015], [0.10, 0.06, 0.07], 0, single(sign > 0 ? 'LeftHand' : 'RightHand'));
    addSphere([sign * 0.115, 0.90, 0], [0.11, 0.14, 0.12], 1, single(sign > 0 ? 'LeftUpperLeg' : 'RightUpperLeg'));
    addSphere([sign * 0.115, 0.48, 0], [0.075, 0.085, 0.085], 3, single(sign > 0 ? 'LeftLowerLeg' : 'RightLowerLeg'));
    addSphere([sign * 0.115, 0.075, 0.065], [0.078, 0.065, 0.16], 3, single(sign > 0 ? 'LeftFoot' : 'RightFoot'));
    addSphere([sign * 0.115, 0.07, 0.19], [0.065, 0.05, 0.09], 1, single(sign > 0 ? 'LeftToes' : 'RightToes'));
  }

  // Limbs use segment-aware two-bone blending around shoulders, elbows, wrists, hips and knees.
  for (const [side, sign] of [['Left', 1], ['Right', -1]] as const) {
    addCapsuleSegment([sign * 0.24, 1.52, 0], [sign * 0.62, 1.50, 0], 0.085, 0.06, 1, `${side}UpperArm`, `${side}LowerArm`);
    addCapsuleSegment([sign * 0.64, 1.50, 0], [sign * 0.88, 1.48, 0], 0.061, 0.045, 0, `${side}LowerArm`, `${side}Hand`);
    addSphere([sign * 0.98, 1.47, 0.02], [0.065, 0.035, 0.045], 0, single(`${side}Hand`));
    addSphere([sign * 1.005, 1.45, 0.055], [0.018, 0.018, 0.035], 0, single(`${side}ThumbProximal`));
    addSphere([sign * 1.015, 1.47, 0.08], [0.015, 0.015, 0.035], 0, single(`${side}IndexProximal`));
    addSphere([sign * 1.015, 1.47, 0.015], [0.015, 0.015, 0.035], 0, single(`${side}MiddleProximal`));

    addCapsuleSegment([sign * 0.115, 0.86, 0], [sign * 0.115, 0.49, 0], 0.105, 0.073, 1, `${side}UpperLeg`, `${side}LowerLeg`);
    addCapsuleSegment([sign * 0.115, 0.46, 0], [sign * 0.115, 0.12, 0], 0.074, 0.052, 1, `${side}LowerLeg`, `${side}Foot`);
  }

  // Belt, chest insignia, armor panels, optional cape and accessory forms.
  addSphere([0, 1.04, 0.006], [0.18, 0.035, 0.125], 3, single('Hips'));
  addSphere([0, 1.42, 0.13], [0.055, 0.065, 0.022], 4, single('Chest'));
  if (options.includeArmor ?? /armor|armour|knight|paladin|guardian/i.test(prompt)) {
    addSphere([0, 1.36, 0.145], [0.15, 0.16, 0.035], 3, single('Chest'));
    addSphere([0, 1.17, 0.12], [0.14, 0.075, 0.025], 3, single('Spine'));
    for (const sign of [-1, 1]) {
      addSphere([sign * 0.2, 1.55, 0], [0.12, 0.09, 0.14], 3, single(sign > 0 ? 'LeftUpperArm' : 'RightUpperArm'));
    }
  }
  if (options.includeCape ?? /cape|cloak|mantle/i.test(prompt)) {
    const cape = new THREE.BoxGeometry(0.36, 0.62, 0.035);
    const capeTransform = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 1.18, -0.17),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    appendPart(cape, 1, (p) => [[p.y > 1.45 ? 'UpperChest' : 'Spine', 1]], capeTransform);
  }

  for (let i = 0; i < positions.length; i += 3) {
    positions[i] *= bodyScale.x;
    positions[i + 1] *= bodyScale.y;
    positions[i + 2] *= bodyScale.z;
    const nx = normals[i]! / bodyScale.x;
    const ny = normals[i + 1]! / bodyScale.y;
    const nz = normals[i + 2]! / bodyScale.z;
    const normalLength = Math.max(1e-8, Math.hypot(nx, ny, nz));
    normals[i] = nx / normalLength;
    normals[i + 1] = ny / normalLength;
    normals[i + 2] = nz / normalLength;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.setIndex(indices);
  for (const group of groups) geometry.addGroup(group.start, group.count, group.material);
  geometry.computeBoundingSphere();

  const mesh = new THREE.SkinnedMesh(geometry, materials);
  mesh.name = 'HumanoidBody';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(rig.bones);
  skeleton.calculateInverses();
  mesh.bind(skeleton, mesh.matrixWorld);
  mesh.normalizeSkinWeights();
  mesh.userData.humanoid = true;
  mesh.userData.skinningInfluences = 4;

  const animations = createAnimationClips();
  const bones = new Map(rig.map);
  const partial = { mesh, skeleton, bones, animations };
  const report = validateHumanoidAsset(partial);
  if (!report.valid) {
    mesh.geometry.dispose();
    materials.forEach((material) => material.dispose());
    throw new Error(`HUMANOID_GENERATION_VALIDATION_FAILED:${report.issues.join(',')}`);
  }
  root.userData.qualityReport = report;
  return {
    root, mesh, skeleton, bones, animations, seed, qualityTier, artStyle, report,
    dispose: () => {
      mesh.geometry.dispose();
      materials.forEach((material) => material.dispose());
      skeleton.dispose();
    },
  };
}


export interface HumanoidLodSet {
  lod0: HumanoidAsset;
  lod1: HumanoidAsset;
  lod2: HumanoidAsset;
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
  const t = clamp01((apx * abx + apy * aby + apz * abz) / lengthSq);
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
  root.add(mesh);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(rig.bones);
  skeleton.calculateInverses();
  mesh.bind(skeleton, mesh.matrixWorld);
  mesh.normalizeSkinWeights();

  const animations = createAnimationClips();
  const bones = new Map(rig.map);
  const report = validateHumanoidAsset({ mesh, skeleton, bones, animations });
  if (!report.valid) {
    geometry.dispose();
    materials.forEach((material) => material.dispose());
    skeleton.dispose();
    throw new Error('HUMANOID_AUTO_RIG_VALIDATION_FAILED:' + report.issues.join(','));
  }
  root.userData.qualityReport = report;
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

/** Exports a validated, portable GLB 2.0 with skin, inverse bind matrices and named clips. */
export async function exportHumanoidGlb(asset: HumanoidAsset): Promise<Uint8Array> {
  const before = validateHumanoidAsset(asset);
  if (!before.valid) throw new Error(`HUMANOID_EXPORT_SOURCE_INVALID:${before.issues.join(',')}`);
  const snapshots = asset.skeleton.bones.map((bone) => ({
    bone,
    position: bone.position.clone(),
    quaternion: bone.quaternion.clone(),
    scale: bone.scale.clone(),
  }));
  try {
    resetHumanoidRestPose(asset);
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const exporter = new GLTFExporter();
    asset.root.updateMatrixWorld(true);
    const exported = await exporter.parseAsync(asset.root, {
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
      if (!exportedNames.includes(required)) throw new Error(`HUMANOID_EXPORT_ANIMATION_MISSING:${required}`);
    }
    return bytes;
  } finally {
    for (const snapshot of snapshots) {
      snapshot.bone.position.copy(snapshot.position);
      snapshot.bone.quaternion.copy(snapshot.quaternion);
      snapshot.bone.scale.copy(snapshot.scale);
    }
    asset.root.updateMatrixWorld(true);
  }
}
