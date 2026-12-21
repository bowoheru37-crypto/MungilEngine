import * as THREE from 'three';
import { clamp } from './runtime/core.ts';

export type ProceduralMotionFamily =
  | 'idle' | 'locomotion' | 'crouch' | 'jump' | 'attack' | 'hit'
  | 'death' | 'gesture' | 'swim' | 'sit' | 'kneel' | 'dance'
  | 'roll' | 'spell' | 'aim' | 'interact' | 'pickup' | 'drive' | 'push';

export interface ProceduralAnimationProfile {
  name: string;
  family: ProceduralMotionFamily;
  duration: number;
  loop: boolean;
  stride?: number;
  rootDelta?: readonly [number, number, number];
  side?: -1 | 1;
}

export interface ProceduralAnimationOptions {
  fps?: number;
  seed?: number;
  rootMotion?: boolean;
}

/**
 * Canonical procedural animation catalogue based on the action coverage of the
 * supplied Universal Animation Library. These are newly synthesized curves;
 * no source animation keyframes or geometry are copied.
 */
export const UNIVERSAL_ANIMATION_PROFILES: readonly ProceduralAnimationProfile[] = [
  { name: 'A_TPose', family: 'idle', duration: 1, loop: false },
  { name: 'Crouch_Fwd_Loop', family: 'crouch', duration: 1.2, loop: true, stride: 0.12 },
  { name: 'Crouch_Idle_Loop', family: 'crouch', duration: 1.8, loop: true },
  { name: 'Dance_Loop', family: 'dance', duration: 2.4, loop: true },
  { name: 'Death01', family: 'death', duration: 1.5, loop: false },
  { name: 'Driving_Loop', family: 'drive', duration: 1.6, loop: true },
  { name: 'Fixing_Kneeling', family: 'kneel', duration: 1.8, loop: false },
  { name: 'Hit_Chest', family: 'hit', duration: 0.55, loop: false },
  { name: 'Hit_Head', family: 'hit', duration: 0.48, loop: false, side: 1 },
  { name: 'Idle_Loop', family: 'idle', duration: 2, loop: true },
  { name: 'Idle_Talking_Loop', family: 'gesture', duration: 2.2, loop: true },
  { name: 'Idle_Torch_Loop', family: 'gesture', duration: 2, loop: true, side: -1 },
  { name: 'Interact', family: 'interact', duration: 0.8, loop: false },
  { name: 'Jog_Fwd_Loop', family: 'locomotion', duration: 0.72, loop: true, stride: 0.62, rootDelta: [0, 0, 1.8] },
  { name: 'Jump_Land', family: 'jump', duration: 0.48, loop: false },
  { name: 'Jump_Loop', family: 'jump', duration: 0.72, loop: true },
  { name: 'Jump_Start', family: 'jump', duration: 0.38, loop: false },
  { name: 'PickUp_Table', family: 'pickup', duration: 1.05, loop: false },
  { name: 'Pistol_Aim_Down', family: 'aim', duration: 0.6, loop: true, side: -1 },
  { name: 'Pistol_Aim_Neutral', family: 'aim', duration: 0.6, loop: true },
  { name: 'Pistol_Aim_Up', family: 'aim', duration: 0.6, loop: true, side: 1 },
  { name: 'Pistol_Idle_Loop', family: 'aim', duration: 1.5, loop: true },
  { name: 'Pistol_Reload', family: 'interact', duration: 1.15, loop: false },
  { name: 'Pistol_Shoot', family: 'attack', duration: 0.32, loop: false },
  { name: 'Punch_Cross', family: 'attack', duration: 0.62, loop: false, side: -1 },
  { name: 'Punch_Jab', family: 'attack', duration: 0.48, loop: false },
  { name: 'Push_Loop', family: 'push', duration: 1.1, loop: true },
  { name: 'Roll', family: 'roll', duration: 0.82, loop: false },
  { name: 'Sitting_Enter', family: 'sit', duration: 0.72, loop: false },
  { name: 'Sitting_Exit', family: 'sit', duration: 0.68, loop: false },
  { name: 'Sitting_Idle_Loop', family: 'sit', duration: 1.8, loop: true },
  { name: 'Sitting_Talking_Loop', family: 'gesture', duration: 2, loop: true },
  { name: 'Spell_Simple_Enter', family: 'spell', duration: 0.65, loop: false },
  { name: 'Spell_Simple_Exit', family: 'spell', duration: 0.55, loop: false },
  { name: 'Spell_Simple_Idle_Loop', family: 'spell', duration: 1.8, loop: true },
  { name: 'Spell_Simple_Shoot', family: 'spell', duration: 0.72, loop: false },
  { name: 'Sprint_Loop', family: 'locomotion', duration: 0.52, loop: true, stride: 0.92, rootDelta: [0, 0, 2.8] },
  { name: 'Swim_Fwd_Loop', family: 'swim', duration: 1.25, loop: true, stride: 0.45, rootDelta: [0, 0, 0.9] },
  { name: 'Swim_Idle_Loop', family: 'swim', duration: 1.8, loop: true },
  { name: 'Sword_Attack', family: 'attack', duration: 0.82, loop: false, side: -1 },
  { name: 'Sword_Idle', family: 'aim', duration: 1.4, loop: true },
  { name: 'Walk_Formal_Loop', family: 'locomotion', duration: 1.05, loop: true, stride: 0.34, rootDelta: [0, 0, 1.1] },
  { name: 'Walk_Loop', family: 'locomotion', duration: 0.92, loop: true, stride: 0.48, rootDelta: [0, 0, 1.35] },
] as const;

const TAU = Math.PI * 2;
const smooth = (a: number, b: number, value: number): number => {
  const t = clamp((value - a) / Math.max(1e-6, b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const pulse = (a: number, b: number, c: number, d: number, t: number): number =>
  smooth(a, b, t) * (1 - smooth(c, d, t));

function stableUnit(seed: number, label: string): number {
  let h = seed >>> 0;
  for (let i = 0; i < label.length; i++) h = Math.imul(h ^ label.charCodeAt(i), 0x45d9f3b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 0xffffffff;
}

const _animEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _animQuat = new THREE.Quaternion();

const SAMPLE_BONE_NAMES = [
  'Root',
  'Chest',
  'Head',
  'LeftUpperLeg',
  'RightUpperLeg',
  'LeftLowerLeg',
  'RightLowerLeg',
  'LeftFoot',
  'RightFoot',
  'LeftUpperArm',
  'RightUpperArm',
  'LeftLowerArm',
  'RightLowerArm',
  'Hips',
] as const;

const BONE_ROOT = 0;
const BONE_CHEST = 1;
const BONE_HEAD = 2;
const BONE_LEFT_UPPER_LEG = 3;
const BONE_RIGHT_UPPER_LEG = 4;
const BONE_LEFT_LOWER_LEG = 5;
const BONE_RIGHT_LOWER_LEG = 6;
const BONE_LEFT_FOOT = 7;
const BONE_RIGHT_FOOT = 8;
const BONE_LEFT_UPPER_ARM = 9;
const BONE_RIGHT_UPPER_ARM = 10;
const BONE_LEFT_LOWER_ARM = 11;
const BONE_RIGHT_LOWER_ARM = 12;
const BONE_HIPS = 13;
const SAMPLE_BONE_COUNT = SAMPLE_BONE_NAMES.length;
const MAX_SAMPLE_FRAMES = 241;

function sampleProfileFrames(
  profile: ProceduralAnimationProfile,
  numFrames: number,
  phase: number,
  amp: number,
  rootMotion: boolean,
  hipsBaseY: number,
  rotBuf: Float64Array,
  hipsYBuf: Float64Array,
  rootBuf: Float32Array,
  boneUsed: Uint8Array,
  activeBones: number[]
): { hipsChanged: boolean; hasRootDelta: boolean } {
  activeBones.length = 0;
  boneUsed.fill(0);
  rotBuf.fill(0, 0, numFrames * SAMPLE_BONE_COUNT * 3);

  const frameDenom = numFrames - 1;
  if (profile.name === 'A_TPose') {
    boneUsed[BONE_ROOT] = 1;
    activeBones.push(BONE_ROOT);
    hipsYBuf.fill(hipsBaseY, 0, numFrames);
    return { hipsChanged: false, hasRootDelta: false };
  }

  const p = profile.side ?? 1;
  const stride = (profile.stride ?? 0.4) * amp;
  const rootDelta = profile.rootDelta;
  let hipsChanged = false;
  let hasRootDelta = false;

  for (let frame = 0; frame < numFrames; frame++) {
    const t = frame / frameDenom;
    const wave = Math.sin(TAU * t + phase);
    const envelope = Math.sin(Math.PI * t);
    const strike = pulse(0.18, 0.34, 0.52, 0.76, t);
    const frameBoneBase = frame * SAMPLE_BONE_COUNT * 3;
    const put = (boneIdx: number, x = 0, y = 0, z = 0) => {
      if (!boneUsed[boneIdx]) {
        boneUsed[boneIdx] = 1;
        activeBones.push(boneIdx);
      }
      const off = frameBoneBase + boneIdx * 3;
      rotBuf[off] = x * amp;
      rotBuf[off + 1] = y * amp;
      rotBuf[off + 2] = z * amp;
    };

    let hipsY = hipsBaseY;
    let rx = 0;
    let ry = 0;
    let rz = 0;

    switch (profile.family) {
      case 'idle':
        put(BONE_CHEST, 0.012 * wave, 0, 0.018 * wave);
        put(BONE_HEAD, 0, 0.018 * Math.sin(TAU * t + phase + 0.4), 0);
        hipsY += 0.012 * Math.sin(TAU * t + phase);
        break;
      case 'locomotion': {
        const gait = wave;
        const kneeL = Math.max(0, -gait);
        const kneeR = Math.max(0, gait);
        put(BONE_LEFT_UPPER_LEG, stride * gait, 0, 0);
        put(BONE_RIGHT_UPPER_LEG, -stride * gait, 0, 0);
        put(BONE_LEFT_LOWER_LEG, 0.68 * kneeL * amp, 0, 0);
        put(BONE_RIGHT_LOWER_LEG, 0.68 * kneeR * amp, 0, 0);
        put(BONE_LEFT_FOOT, -0.28 * kneeL * amp, 0, 0);
        put(BONE_RIGHT_FOOT, -0.28 * kneeR * amp, 0, 0);
        put(BONE_LEFT_UPPER_ARM, -stride * gait * 0.72, 0, 0.04);
        put(BONE_RIGHT_UPPER_ARM, stride * gait * 0.72, 0, -0.04);
        put(BONE_LEFT_LOWER_ARM, 0.12 + 0.18 * kneeR, 0, 0);
        put(BONE_RIGHT_LOWER_ARM, 0.12 + 0.18 * kneeL, 0, 0);
        put(BONE_CHEST, 0.035 * Math.abs(gait), 0, -0.035 * gait);
        hipsY += 0.025 * Math.abs(Math.cos(TAU * t + phase));
        if (rootMotion && rootDelta) {
          const eased = profile.loop ? t : smooth(0, 1, t);
          rx = rootDelta[0] * eased;
          rz = rootDelta[2] * eased;
          hasRootDelta = true;
        }
        break;
      }
      case 'crouch':
        put(BONE_LEFT_UPPER_LEG, -0.62 + stride * wave, 0, 0);
        put(BONE_RIGHT_UPPER_LEG, -0.62 - stride * wave, 0, 0);
        put(BONE_LEFT_LOWER_LEG, 1.05 + 0.12 * wave, 0, 0);
        put(BONE_RIGHT_LOWER_LEG, 1.05 - 0.12 * wave, 0, 0);
        put(BONE_CHEST, 0.32, 0, 0);
        hipsY -= 0.16 + (profile.loop ? 0.012 * wave : 0);
        break;
      case 'jump': {
        const lift = profile.name === 'Jump_Loop' ? 0.12 + 0.08 * Math.sin(TAU * t) : 0.28 * envelope;
        const crouch = profile.name === 'Jump_Start' ? 0.28 * (1 - smooth(0.15, 1, t)) : 0;
        hipsY += lift - crouch;
        put(BONE_LEFT_UPPER_ARM, -0.9 * envelope, 0, 0.14);
        put(BONE_RIGHT_UPPER_ARM, -0.9 * envelope, 0, -0.14);
        put(BONE_LEFT_UPPER_LEG, 0.42 * envelope, 0, 0);
        put(BONE_RIGHT_UPPER_LEG, 0.42 * envelope, 0, 0);
        put(BONE_LEFT_LOWER_LEG, 0.45 * envelope, 0, 0);
        put(BONE_RIGHT_LOWER_LEG, 0.45 * envelope, 0, 0);
        break;
      }
      case 'attack':
        put(BONE_CHEST, 0.05 * strike, 0.22 * p * strike, -0.12 * p * strike);
        put(p > 0 ? BONE_RIGHT_UPPER_ARM : BONE_LEFT_UPPER_ARM, -1.0 * strike, 0, -0.5 * p * strike);
        put(p > 0 ? BONE_RIGHT_LOWER_ARM : BONE_LEFT_LOWER_ARM, -0.72 * strike, 0, 0);
        put(BONE_HIPS, 0, 0.16 * p * strike, 0);
        break;
      case 'hit':
        put(BONE_CHEST, -0.3 * envelope, 0.12 * p * envelope, 0.18 * envelope);
        put(BONE_HEAD, 0.24 * envelope, -0.08 * p * envelope, 0);
        put(BONE_LEFT_UPPER_ARM, -0.22 * envelope, 0, 0.24 * envelope);
        put(BONE_RIGHT_UPPER_ARM, -0.22 * envelope, 0, -0.24 * envelope);
        break;
      case 'death':
        put(BONE_HIPS, 1.2 * smooth(0.05, 1, t), 0, 0.22 * smooth(0.05, 1, t));
        put(BONE_CHEST, 0.62 * smooth(0.05, 1, t), 0, 0.12 * smooth(0.05, 1, t));
        put(BONE_LEFT_UPPER_ARM, 0.15, 0, 0.9 * smooth(0.1, 1, t));
        put(BONE_RIGHT_UPPER_ARM, 0.15, 0, -0.9 * smooth(0.1, 1, t));
        hipsY -= 0.22 * smooth(0.25, 1, t);
        break;
      case 'gesture':
        put(BONE_RIGHT_UPPER_ARM, -1.0, 0, -0.2 + 0.22 * wave);
        put(BONE_RIGHT_LOWER_ARM, -0.35 + 0.32 * Math.sin(TAU * t * 2 + phase), 0, 0);
        put(BONE_HEAD, 0, 0.05 * wave, 0);
        put(BONE_CHEST, 0.025 * wave, 0, 0);
        break;
      case 'swim':
        put(BONE_LEFT_UPPER_ARM, 0.85 * wave, 0, 0.1);
        put(BONE_RIGHT_UPPER_ARM, -0.85 * wave, 0, -0.1);
        put(BONE_LEFT_LOWER_ARM, 0.45 + 0.35 * wave, 0, 0);
        put(BONE_RIGHT_LOWER_ARM, 0.45 - 0.35 * wave, 0, 0);
        put(BONE_LEFT_UPPER_LEG, 0.3 * Math.sin(TAU * t + phase + 1), 0, 0);
        put(BONE_RIGHT_UPPER_LEG, -0.3 * Math.sin(TAU * t + phase + 1), 0, 0);
        put(BONE_CHEST, -0.16, 0, 0);
        hipsY += 0.025 * wave;
        if (rootMotion && rootDelta) {
          rz = rootDelta[2] * t;
          hasRootDelta = true;
        }
        break;
      case 'sit':
        put(BONE_LEFT_UPPER_LEG, -1.2, 0, 0);
        put(BONE_RIGHT_UPPER_LEG, -1.2, 0, 0);
        put(BONE_LEFT_LOWER_LEG, 1.15, 0, 0);
        put(BONE_RIGHT_LOWER_LEG, 1.15, 0, 0);
        put(BONE_CHEST, -0.08, 0, 0);
        if (profile.name === 'Sitting_Enter') hipsY -= 0.18 * smooth(0, 1, t);
        if (profile.name === 'Sitting_Exit') hipsY -= 0.18 * (1 - smooth(0, 1, t));
        break;
      case 'kneel':
        put(BONE_LEFT_UPPER_LEG, -0.82, 0, 0);
        put(BONE_RIGHT_UPPER_LEG, -0.82, 0, 0);
        put(BONE_LEFT_LOWER_LEG, 1.3, 0, 0);
        put(BONE_RIGHT_LOWER_LEG, 1.3, 0, 0);
        put(BONE_CHEST, 0.16, 0, 0);
        put(BONE_RIGHT_UPPER_ARM, -0.55, 0, -0.15);
        hipsY -= 0.18;
        break;
      case 'dance':
        put(BONE_CHEST, 0.08 * wave, 0.18 * Math.sin(TAU * t + phase + 1), 0.14 * Math.sin(TAU * t * 2 + phase));
        put(BONE_HIPS, 0, 0.2 * wave, 0.12 * wave);
        put(BONE_LEFT_UPPER_ARM, -0.7 + 0.3 * wave, 0, 0.45);
        put(BONE_RIGHT_UPPER_ARM, -0.7 - 0.3 * wave, 0, -0.45);
        put(BONE_LEFT_UPPER_LEG, 0.22 * wave, 0, 0.12);
        put(BONE_RIGHT_UPPER_LEG, -0.22 * wave, 0, -0.12);
        break;
      case 'roll':
        put(BONE_HIPS, 0, 0, TAU * smooth(0, 1, t));
        put(BONE_CHEST, 0.42 * envelope, 0, 0.2 * envelope);
        put(BONE_LEFT_UPPER_ARM, -0.5 * envelope, 0, 0.45);
        put(BONE_RIGHT_UPPER_ARM, -0.5 * envelope, 0, -0.45);
        hipsY -= 0.08 * envelope;
        break;
      case 'spell':
        put(BONE_LEFT_UPPER_ARM, -0.72 - 0.12 * wave, 0, 0.28);
        put(BONE_RIGHT_UPPER_ARM, -0.95 - 0.12 * wave, 0, -0.28);
        put(BONE_LEFT_LOWER_ARM, -0.35, 0, 0);
        put(BONE_RIGHT_LOWER_ARM, -0.55 + 0.12 * wave, 0, 0);
        put(BONE_CHEST, -0.06, 0.04 * wave, 0);
        break;
      case 'aim':
        put(BONE_RIGHT_UPPER_ARM, -0.88 + (profile.side ?? 0) * 0.12, 0, -0.18);
        put(BONE_RIGHT_LOWER_ARM, -0.18, 0, 0);
        put(BONE_LEFT_UPPER_ARM, -0.78, 0, 0.2);
        put(BONE_LEFT_LOWER_ARM, -0.12, 0, 0);
        put(BONE_HEAD, 0, 0.025 * wave, 0);
        break;
      case 'interact':
        put(BONE_RIGHT_UPPER_ARM, -0.62 * envelope, 0, -0.12);
        put(BONE_RIGHT_LOWER_ARM, -0.52 * envelope, 0, 0);
        put(BONE_CHEST, 0.12 * envelope, 0, 0);
        if (profile.name === 'Pistol_Reload') put(BONE_LEFT_UPPER_ARM, -0.55 * envelope, 0, 0.2);
        break;
      case 'pickup':
        put(BONE_LEFT_UPPER_LEG, -0.68 * envelope, 0, 0);
        put(BONE_RIGHT_UPPER_LEG, -0.68 * envelope, 0, 0);
        put(BONE_LEFT_LOWER_LEG, 0.9 * envelope, 0, 0);
        put(BONE_RIGHT_LOWER_LEG, 0.9 * envelope, 0, 0);
        put(BONE_CHEST, 0.48 * envelope, 0, 0);
        put(BONE_RIGHT_UPPER_ARM, -0.72 * envelope, 0, -0.15);
        hipsY -= 0.14 * envelope;
        break;
      case 'drive':
        put(BONE_LEFT_UPPER_LEG, -1.15, 0, 0);
        put(BONE_RIGHT_UPPER_LEG, -1.15, 0, 0);
        put(BONE_LEFT_LOWER_LEG, 1.1, 0, 0);
        put(BONE_RIGHT_LOWER_LEG, 1.1, 0, 0);
        put(BONE_LEFT_UPPER_ARM, -0.72, 0, 0.22);
        put(BONE_RIGHT_UPPER_ARM, -0.72, 0, -0.22);
        put(BONE_LEFT_LOWER_ARM, -0.35, 0, 0);
        put(BONE_RIGHT_LOWER_ARM, -0.35, 0, 0);
        break;
      case 'push':
        put(BONE_CHEST, 0.22 + 0.04 * wave, 0, 0);
        put(BONE_LEFT_UPPER_ARM, -1.12, 0, 0.18);
        put(BONE_RIGHT_UPPER_ARM, -1.12, 0, -0.18);
        put(BONE_LEFT_LOWER_ARM, -0.18, 0, 0);
        put(BONE_RIGHT_LOWER_ARM, -0.18, 0, 0);
        put(BONE_LEFT_UPPER_LEG, -0.18, 0, 0);
        put(BONE_RIGHT_UPPER_LEG, -0.18, 0, 0);
        break;
    }

    if (profile.name === 'Pistol_Aim_Up') put(BONE_CHEST, -0.08, 0, 0);
    if (profile.name === 'Pistol_Aim_Down') put(BONE_CHEST, 0.12, 0, 0);
    if (profile.name === 'Jump_Land') hipsY -= 0.16 * Math.exp(-Math.pow((t - 0.2) * 8, 2));
    if (profile.name === 'Spell_Simple_Shoot') put(BONE_RIGHT_UPPER_ARM, -1.25 + 0.12 * envelope, 0, -0.22);
    if (profile.name === 'Pistol_Shoot') put(BONE_RIGHT_UPPER_ARM, -0.9, 0, -0.18);

    hipsYBuf[frame] = hipsY;
    if (!hipsChanged && Math.abs(hipsY - hipsBaseY) > 1e-6) hipsChanged = true;
    const rOff = frame * 3;
    rootBuf[rOff] = rx;
    rootBuf[rOff + 1] = ry;
    rootBuf[rOff + 2] = rz;
  }

  return { hipsChanged, hasRootDelta: hasRootDelta || Boolean(rootMotion && rootDelta) };
}

/**
 * Generates a deterministic, bounded, retarget-friendly set of 43 humanoid clips.
 * Curves are sampled at a fixed FPS; loop endpoints are phase-continuous.
 * Root motion is opt-in and represented only on the Root node translation track.
 */
export function createUniversalAnimationLibrary(
  bones: ReadonlyMap<string, THREE.Bone>,
  options: ProceduralAnimationOptions = {}
): THREE.AnimationClip[] {
  const requestedFps = options.fps ?? 30;
  const fps = Number.isFinite(requestedFps) ? clamp(Math.floor(requestedFps), 12, 60) : 30;
  const seed = Number.isFinite(options.seed) ? Math.trunc(options.seed!) : 0;
  const rootMotion = options.rootMotion === true;
  const rawHipsY = bones.get('Hips')?.position.y;
  const hipsBaseY = typeof rawHipsY === 'number' && Number.isFinite(rawHipsY) ? rawHipsY : 0.91;
  const hasHipsBone = bones.has('Hips');
  const hasRootBone = bones.has('Root');

  const rotBuf = new Float64Array(MAX_SAMPLE_FRAMES * SAMPLE_BONE_COUNT * 3);
  const hipsYBuf = new Float64Array(MAX_SAMPLE_FRAMES);
  const rootBuf = new Float32Array(MAX_SAMPLE_FRAMES * 3);
  const boneUsed = new Uint8Array(SAMPLE_BONE_COUNT);
  const activeBones: number[] = [];

  return UNIVERSAL_ANIMATION_PROFILES.map((profile) => {
    const frameCount = clamp(Math.ceil(profile.duration * fps), 2, 240);
    const numFrames = frameCount + 1;
    const times = new Float32Array(numFrames);
    for (let i = 0; i < numFrames; i++) {
      times[i] = (profile.duration * i) / frameCount;
    }
    const phase = stableUnit(seed, profile.name) * 0.08;
    const amp = 0.985 + stableUnit(seed ^ 0x6d2b79f5, profile.name) * 0.03;

    const { hipsChanged } = sampleProfileFrames(
      profile,
      numFrames,
      phase,
      amp,
      rootMotion,
      hipsBaseY,
      rotBuf,
      hipsYBuf,
      rootBuf,
      boneUsed,
      activeBones
    );

    const tracks: THREE.KeyframeTrack[] = [];
    for (let b = 0; b < activeBones.length; b++) {
      const boneIdx = activeBones[b]!;
      const boneName = SAMPLE_BONE_NAMES[boneIdx]!;
      if (!bones.has(boneName)) continue;
      const quatData = new Float32Array(numFrames * 4);
      for (let f = 0; f < numFrames; f++) {
        const off = (f * SAMPLE_BONE_COUNT + boneIdx) * 3;
        _animEuler.set(rotBuf[off]!, rotBuf[off + 1]!, rotBuf[off + 2]!, 'XYZ');
        _animQuat.setFromEuler(_animEuler).normalize();
        const qOff = f * 4;
        quatData[qOff] = _animQuat.x;
        quatData[qOff + 1] = _animQuat.y;
        quatData[qOff + 2] = _animQuat.z;
        quatData[qOff + 3] = _animQuat.w;
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(boneName + '.quaternion', times as unknown as number[], quatData as unknown as number[]));
    }
    if (hipsChanged && hasHipsBone) {
      const hipsPosData = new Float32Array(numFrames * 3);
      for (let f = 0; f < numFrames; f++) {
        hipsPosData[f * 3 + 1] = hipsYBuf[f]!;
      }
      tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times as unknown as number[], hipsPosData as unknown as number[]));
    }
    if (rootMotion && profile.rootDelta && hasRootBone) {
      const rootPosData = rootBuf.slice(0, numFrames * 3);
      tracks.push(new THREE.VectorKeyframeTrack('Root.position', times as unknown as number[], rootPosData as unknown as number[]));
    }

    const clip = new THREE.AnimationClip(profile.name, profile.duration, tracks);
    clip.userData = {
      generator: 'MUNGIL_PROCEDURAL_ANIMATION_LIBRARY',
      profile: profile.family,
      loop: profile.loop,
      previewLoop: profile.loop && !(rootMotion && Boolean(profile.rootDelta)),
      fps,
      rootMotion: rootMotion && Boolean(profile.rootDelta),
      rootDelta: rootMotion ? profile.rootDelta ?? [0, 0, 0] : [0, 0, 0],
      seed,
    };
    return clip;
  });
}
