import * as THREE from 'three';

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
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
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

function makeRotationTrack(
  name: string,
  times: number[],
  values: Array<readonly [number, number, number]>
): THREE.QuaternionKeyframeTrack {
  const data: number[] = [];
  for (const [x, y, z] of values) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ')).normalize();
    data.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(name + '.quaternion', times, data);
}

function makePositionTrack(name: string, times: number[], values: Array<readonly [number, number, number]>): THREE.VectorKeyframeTrack {
  return new THREE.VectorKeyframeTrack(name + '.position', times, values.flatMap((v) => [...v]));
}

interface PoseSample {
  rotations: Map<string, [number, number, number]>;
  hipsY: number;
  root: [number, number, number];
}

function sampleProfile(profile: ProceduralAnimationProfile, t: number, phase: number, amp: number, rootMotion: boolean, hipsBaseY: number): PoseSample {
  if (profile.name === 'A_TPose') return { rotations: new Map([['Root', [0, 0, 0]]]), hipsY: hipsBaseY, root: [0, 0, 0] };
  const p = profile.side ?? 1;
  const wave = Math.sin(TAU * t + phase);
  const envelope = Math.sin(Math.PI * t);
  const strike = pulse(0.18, 0.34, 0.52, 0.76, t);
  const rotations = new Map<string, [number, number, number]>();
  const put = (bone: string, x = 0, y = 0, z = 0) => rotations.set(bone, [x * amp, y * amp, z * amp]);
  let hipsY = hipsBaseY;
  let root: [number, number, number] = [0, 0, 0];
  const stride = (profile.stride ?? 0.4) * amp;

  switch (profile.family) {
    case 'idle':
      put('Chest', 0.012 * wave, 0, 0.018 * wave);
      put('Head', 0, 0.018 * Math.sin(TAU * t + phase + 0.4), 0);
      hipsY += 0.012 * Math.sin(TAU * t + phase);
      break;
    case 'locomotion': {
      const gait = Math.sin(TAU * t + phase);
      const kneeL = Math.max(0, -gait);
      const kneeR = Math.max(0, gait);
      put('LeftUpperLeg', stride * gait, 0, 0);
      put('RightUpperLeg', -stride * gait, 0, 0);
      put('LeftLowerLeg', 0.68 * kneeL * amp, 0, 0);
      put('RightLowerLeg', 0.68 * kneeR * amp, 0, 0);
      put('LeftFoot', -0.28 * kneeL * amp, 0, 0);
      put('RightFoot', -0.28 * kneeR * amp, 0, 0);
      put('LeftUpperArm', -stride * gait * 0.72, 0, 0.04);
      put('RightUpperArm', stride * gait * 0.72, 0, -0.04);
      put('LeftLowerArm', 0.12 + 0.18 * kneeR, 0, 0);
      put('RightLowerArm', 0.12 + 0.18 * kneeL, 0, 0);
      put('Chest', 0.035 * Math.abs(gait), 0, -0.035 * gait);
      hipsY += 0.025 * Math.abs(Math.cos(TAU * t + phase));
      if (rootMotion && profile.rootDelta) {
        const eased = profile.loop ? t : smooth(0, 1, t);
        root = [profile.rootDelta[0] * eased, 0, profile.rootDelta[2] * eased];
      }
      break;
    }
    case 'crouch':
      put('LeftUpperLeg', -0.62 + stride * wave, 0, 0);
      put('RightUpperLeg', -0.62 - stride * wave, 0, 0);
      put('LeftLowerLeg', 1.05 + 0.12 * wave, 0, 0);
      put('RightLowerLeg', 1.05 - 0.12 * wave, 0, 0);
      put('Chest', 0.32, 0, 0);
      hipsY -= 0.16 + (profile.loop ? 0.012 * wave : 0);
      break;
    case 'jump': {
      const lift = profile.name === 'Jump_Loop' ? 0.12 + 0.08 * Math.sin(TAU * t) : 0.28 * Math.sin(Math.PI * t);
      const crouch = profile.name === 'Jump_Start' ? 0.28 * (1 - smooth(0.15, 1, t)) : 0;
      hipsY += lift - crouch;
      put('LeftUpperArm', -0.9 * envelope, 0, 0.14);
      put('RightUpperArm', -0.9 * envelope, 0, -0.14);
      put('LeftUpperLeg', 0.42 * envelope, 0, 0);
      put('RightUpperLeg', 0.42 * envelope, 0, 0);
      put('LeftLowerLeg', 0.45 * envelope, 0, 0);
      put('RightLowerLeg', 0.45 * envelope, 0, 0);
      break;
    }
    case 'attack':
      put('Chest', 0.05 * strike, 0.22 * p * strike, -0.12 * p * strike);
      put(p > 0 ? 'RightUpperArm' : 'LeftUpperArm', -1.0 * strike, 0, -0.5 * p * strike);
      put(p > 0 ? 'RightLowerArm' : 'LeftLowerArm', -0.72 * strike, 0, 0);
      put('Hips', 0, 0.16 * p * strike, 0);
      break;
    case 'hit':
      put('Chest', -0.3 * envelope, 0.12 * p * envelope, 0.18 * envelope);
      put('Head', 0.24 * envelope, -0.08 * p * envelope, 0);
      put('LeftUpperArm', -0.22 * envelope, 0, 0.24 * envelope);
      put('RightUpperArm', -0.22 * envelope, 0, -0.24 * envelope);
      break;
    case 'death':
      put('Hips', 1.2 * smooth(0.05, 1, t), 0, 0.22 * smooth(0.05, 1, t));
      put('Chest', 0.62 * smooth(0.05, 1, t), 0, 0.12 * smooth(0.05, 1, t));
      put('LeftUpperArm', 0.15, 0, 0.9 * smooth(0.1, 1, t));
      put('RightUpperArm', 0.15, 0, -0.9 * smooth(0.1, 1, t));
      hipsY -= 0.22 * smooth(0.25, 1, t);
      break;
    case 'gesture':
      put('RightUpperArm', -1.0, 0, -0.2 + 0.22 * wave);
      put('RightLowerArm', -0.35 + 0.32 * Math.sin(TAU * t * 2 + phase), 0, 0);
      put('Head', 0, 0.05 * wave, 0);
      put('Chest', 0.025 * wave, 0, 0);
      break;
    case 'swim':
      put('LeftUpperArm', 0.85 * Math.sin(TAU * t + phase), 0, 0.1);
      put('RightUpperArm', -0.85 * Math.sin(TAU * t + phase), 0, -0.1);
      put('LeftLowerArm', 0.45 + 0.35 * wave, 0, 0);
      put('RightLowerArm', 0.45 - 0.35 * wave, 0, 0);
      put('LeftUpperLeg', 0.3 * Math.sin(TAU * t + phase + 1), 0, 0);
      put('RightUpperLeg', -0.3 * Math.sin(TAU * t + phase + 1), 0, 0);
      put('Chest', -0.16, 0, 0);
      hipsY += 0.025 * wave;
      if (rootMotion && profile.rootDelta) root = [0, 0, profile.rootDelta[2] * t];
      break;
    case 'sit':
      put('LeftUpperLeg', -1.2, 0, 0);
      put('RightUpperLeg', -1.2, 0, 0);
      put('LeftLowerLeg', 1.15, 0, 0);
      put('RightLowerLeg', 1.15, 0, 0);
      put('Chest', -0.08, 0, 0);
      if (profile.name === 'Sitting_Enter') hipsY -= 0.18 * smooth(0, 1, t);
      if (profile.name === 'Sitting_Exit') hipsY -= 0.18 * (1 - smooth(0, 1, t));
      break;
    case 'kneel':
      put('LeftUpperLeg', -0.82, 0, 0);
      put('RightUpperLeg', -0.82, 0, 0);
      put('LeftLowerLeg', 1.3, 0, 0);
      put('RightLowerLeg', 1.3, 0, 0);
      put('Chest', 0.16, 0, 0);
      put('RightUpperArm', -0.55, 0, -0.15);
      hipsY -= 0.18;
      break;
    case 'dance':
      put('Chest', 0.08 * wave, 0.18 * Math.sin(TAU * t + phase + 1), 0.14 * Math.sin(TAU * t * 2 + phase));
      put('Hips', 0, 0.2 * Math.sin(TAU * t + phase), 0.12 * wave);
      put('LeftUpperArm', -0.7 + 0.3 * wave, 0, 0.45);
      put('RightUpperArm', -0.7 - 0.3 * wave, 0, -0.45);
      put('LeftUpperLeg', 0.22 * wave, 0, 0.12);
      put('RightUpperLeg', -0.22 * wave, 0, -0.12);
      break;
    case 'roll':
      put('Hips', 0, 0, TAU * smooth(0, 1, t));
      put('Chest', 0.42 * envelope, 0, 0.2 * envelope);
      put('LeftUpperArm', -0.5 * envelope, 0, 0.45);
      put('RightUpperArm', -0.5 * envelope, 0, -0.45);
      hipsY -= 0.08 * envelope;
      break;
    case 'spell':
      put('LeftUpperArm', -0.72 - 0.12 * wave, 0, 0.28);
      put('RightUpperArm', -0.95 - 0.12 * wave, 0, -0.28);
      put('LeftLowerArm', -0.35, 0, 0);
      put('RightLowerArm', -0.55 + 0.12 * wave, 0, 0);
      put('Chest', -0.06, 0.04 * wave, 0);
      break;
    case 'aim':
      put('RightUpperArm', -0.88 + (profile.side ?? 0) * 0.12, 0, -0.18);
      put('RightLowerArm', -0.18, 0, 0);
      put('LeftUpperArm', -0.78, 0, 0.2);
      put('LeftLowerArm', -0.12, 0, 0);
      put('Head', 0, 0.025 * wave, 0);
      break;
    case 'interact':
      put('RightUpperArm', -0.62 * envelope, 0, -0.12);
      put('RightLowerArm', -0.52 * envelope, 0, 0);
      put('Chest', 0.12 * envelope, 0, 0);
      if (profile.name === 'Pistol_Reload') put('LeftUpperArm', -0.55 * envelope, 0, 0.2);
      break;
    case 'pickup':
      put('LeftUpperLeg', -0.68 * envelope, 0, 0);
      put('RightUpperLeg', -0.68 * envelope, 0, 0);
      put('LeftLowerLeg', 0.9 * envelope, 0, 0);
      put('RightLowerLeg', 0.9 * envelope, 0, 0);
      put('Chest', 0.48 * envelope, 0, 0);
      put('RightUpperArm', -0.72 * envelope, 0, -0.15);
      hipsY -= 0.14 * envelope;
      break;
    case 'drive':
      put('LeftUpperLeg', -1.15, 0, 0);
      put('RightUpperLeg', -1.15, 0, 0);
      put('LeftLowerLeg', 1.1, 0, 0);
      put('RightLowerLeg', 1.1, 0, 0);
      put('LeftUpperArm', -0.72, 0, 0.22);
      put('RightUpperArm', -0.72, 0, -0.22);
      put('LeftLowerArm', -0.35, 0, 0);
      put('RightLowerArm', -0.35, 0, 0);
      break;
    case 'push':
      put('Chest', 0.22 + 0.04 * wave, 0, 0);
      put('LeftUpperArm', -1.12, 0, 0.18);
      put('RightUpperArm', -1.12, 0, -0.18);
      put('LeftLowerArm', -0.18, 0, 0);
      put('RightLowerArm', -0.18, 0, 0);
      put('LeftUpperLeg', -0.18, 0, 0);
      put('RightUpperLeg', -0.18, 0, 0);
      break;
  }

  if (profile.name === 'Pistol_Aim_Up') put('Chest', -0.08, 0, 0);
  if (profile.name === 'Pistol_Aim_Down') put('Chest', 0.12, 0, 0);
  if (profile.name === 'Jump_Land') hipsY -= 0.16 * Math.exp(-Math.pow((t - 0.2) * 8, 2));
  if (profile.name === 'Spell_Simple_Shoot') put('RightUpperArm', -1.25 + 0.12 * envelope, 0, -0.22);
  if (profile.name === 'Pistol_Shoot') put('RightUpperArm', -0.9, 0, -0.18);

  return { rotations, hipsY, root };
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
  return UNIVERSAL_ANIMATION_PROFILES.map((profile) => {
    const frameCount = clamp(Math.ceil(profile.duration * fps), 2, 240);
    const times = Array.from({ length: frameCount + 1 }, (_, index) => profile.duration * index / frameCount);
    const phase = stableUnit(seed, profile.name) * 0.08;
    const amp = 0.985 + stableUnit(seed ^ 0x6d2b79f5, profile.name) * 0.03;
    const hipsBaseY = bones.get('Hips')?.position.y ?? 0.91;
    const samples = times.map((time) => sampleProfile(profile, time / profile.duration, phase, amp, rootMotion, hipsBaseY));
    const tracks: THREE.KeyframeTrack[] = [];
    const targetBones = new Set<string>();
    for (const sample of samples) for (const name of sample.rotations.keys()) targetBones.add(name);
    for (const name of targetBones) {
      if (!bones.has(name)) continue;
      const values = samples.map((sample) => sample.rotations.get(name) ?? [0, 0, 0] as [number, number, number]);
      tracks.push(makeRotationTrack(name, times, values));
    }
    if (samples.some((sample) => Math.abs(sample.hipsY - hipsBaseY) > 1e-6) && bones.has('Hips')) {
      tracks.push(makePositionTrack('Hips', times, samples.map((sample) => [0, sample.hipsY, 0] as const)));
    }
    if (rootMotion && profile.rootDelta && bones.has('Root')) {
      tracks.push(makePositionTrack('Root', times, samples.map((sample) => sample.root)));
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
