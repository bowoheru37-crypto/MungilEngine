/**
 * MungilEngine Offline Video & Photo Animator (Offline-First Video Engine).
 *
 * Brings uploaded product photos, character portraits, and creative briefs/scripts
 * to life completely offline via Canvas2D motion kinematics + MediaRecorder (WebM),
 * with a pure deterministic RGBA frame kernel for headless verification.
 */

import type {
  MungilVideoAspectRatio,
  MungilVideoContentKind,
  MungilVideoResolution,
} from './mungilVideo.ts';
import { clampByte, fnv1a32Text, truncateCodePoints, uint8ToBase64 } from './runtime/core.ts';

export const OFFLINE_VIDEO_MODEL_ID = 'offline-animator' as const;
export const OFFLINE_VIDEO_FPS = 24;
export const OFFLINE_VIDEO_MAX_BYTES = 24 * 1024 * 1024;

export type OfflineVideoMotionMode =
  | 'product_ad'
  | 'living_portrait'
  | 'game_trailer'
  | 'story_motion';

export type OfflineVideoCameraChoreography =
  | 'dolly_push'
  | 'orbital_sway'
  | 'whip_pan'
  | 'kinetic_punch'
  | 'crane_drift'
  | 'dutch_tilt';

export type OfflineVideoSceneBackdrop =
  | 'mountain_ridges'
  | 'pagoda_skyline'
  | 'cyber_megacity'
  | 'floating_isles'
  | 'ancient_monoliths'
  | 'ocean_horizon';

export type OfflineVideoParticleKind =
  | 'golden_motes'
  | 'monsoon_rain'
  | 'ember_sparks'
  | 'drifting_petals'
  | 'aurora_ribbons'
  | 'neon_shards';

export type OfflineVideoFramingStyle =
  | 'editorial_lower_third'
  | 'cinema_letterbox'
  | 'center_hero'
  | 'minimal_corner';

export interface OfflineVideoPlan {
  readonly motionMode: OfflineVideoMotionMode;
  readonly aspectRatio: MungilVideoAspectRatio;
  readonly resolution: MungilVideoResolution;
  readonly width: number;
  readonly height: number;
  readonly durationSec: number;
  readonly fps: number;
  readonly seed: number;
  readonly variationSeed: number;
  readonly accentHex: string;
  readonly secondaryHex: string;
  readonly bgTopHex: string;
  readonly bgBottomHex: string;
  readonly headline: string;
  readonly subline: string;
  readonly sparkleCount: number;
  readonly cameraChoreography: OfflineVideoCameraChoreography;
  readonly sceneBackdrop: OfflineVideoSceneBackdrop;
  readonly particleKind: OfflineVideoParticleKind;
  readonly framingStyle: OfflineVideoFramingStyle;
}

export interface OfflineVideoSourceRaster {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
  readonly dataUrl?: string;
  readonly label?: string;
}

export interface OfflineVideoGenerationInput {
  readonly prompt: string;
  readonly contentKind: MungilVideoContentKind;
  readonly aspectRatio: MungilVideoAspectRatio;
  readonly durationSec: number;
  readonly resolution: MungilVideoResolution;
  readonly variationSeed?: number;
  readonly sourceImage?: OfflineVideoSourceRaster | null;
  readonly onProgress?: (ratio: number) => void;
}

export interface OfflineVideoGenerationResult {
  readonly id: string;
  readonly model: typeof OFFLINE_VIDEO_MODEL_ID;
  readonly mimeType: string;
  readonly dataUrl: string;
  readonly blob: Blob;
  readonly byteLength: number;
  readonly aspectRatio: MungilVideoAspectRatio;
  readonly duration: string;
  readonly resolution: MungilVideoResolution;
  readonly contentKind: MungilVideoContentKind;
  readonly motionMode: OfflineVideoMotionMode;
  readonly cameraChoreography?: OfflineVideoCameraChoreography;
  readonly sceneBackdrop?: OfflineVideoSceneBackdrop;
  readonly particleKind?: OfflineVideoParticleKind;
  readonly width: number;
  readonly height: number;
  readonly notes: string;
}

const fnv1a = fnv1a32Text;

function clampByteRound(n: number): number {
  return clampByte(Math.round(n));
}

/**
 * Resolves bounded mobile-safe render dimensions preserving the requested aspect ratio.
 * Caps offline canvas dimensions at 720p equivalent so low-RAM Android devices stay well under 300 MB.
 */
export function resolveOfflineRenderDimensions(
  aspectRatio: MungilVideoAspectRatio,
  resolution: MungilVideoResolution
): { readonly width: number; readonly height: number } {
  const longSide = resolution === '360p' ? 640 : 854;
  const shortSide = resolution === '360p' ? 360 : 480;
  return aspectRatio === '9:16'
    ? { width: shortSide, height: longSide }
    : { width: longSide, height: shortSide };
}

export function extractVideoHeadlineAndSubline(prompt: string): { headline: string; subline: string } {
  const cleaned = prompt
    .replace(/\s+/g, ' ')
    .replace(/^(Dynamic studio product commercial:|Bring this character portrait to life with)/i, '')
    .trim();
  if (!cleaned) {
    return { headline: 'Mungil Studio Reel', subline: 'Offline Animated Preview' };
  }
  const sentences = cleaned.split(/(?<=[.!?])\s+|\s*-\s*/).filter(Boolean);
  const first = truncateCodePoints(sentences[0] ?? cleaned, 44).trim();
  const second = truncateCodePoints((sentences[1] ?? cleaned.slice(first.length)).replace(/^[,;:\s]+/, ''), 62).trim();
  return {
    headline: first || 'Mungil Studio',
    subline: second || 'Offline Animated Clip',
  };
}

const VIDEO_PALETTES: ReadonlyArray<{ accentHex: string; secondaryHex: string; bgTopHex: string; bgBottomHex: string }> = [
  { accentHex: '#fbbf24', secondaryHex: '#38bdf8', bgTopHex: '#0d1526', bgBottomHex: '#1e293b' },
  { accentHex: '#22d3ee', secondaryHex: '#e879f9', bgTopHex: '#080b1c', bgBottomHex: '#1d1035' },
  { accentHex: '#34d399', secondaryHex: '#fbbf24', bgTopHex: '#071c19', bgBottomHex: '#102a24' },
  { accentHex: '#fb7185', secondaryHex: '#f59e0b', bgTopHex: '#140c1f', bgBottomHex: '#271226' },
  { accentHex: '#f97316', secondaryHex: '#facc15', bgTopHex: '#241118', bgBottomHex: '#3f1d1f' },
  { accentHex: '#60a5fa', secondaryHex: '#a78bfa', bgTopHex: '#081529', bgBottomHex: '#1e1b4b' },
  { accentHex: '#2dd4bf', secondaryHex: '#f472b6', bgTopHex: '#072227', bgBottomHex: '#221330' },
  { accentHex: '#fde047', secondaryHex: '#fb923c', bgTopHex: '#1a1523', bgBottomHex: '#2e1f2d' },
];

const VIDEO_CAMERAS: readonly OfflineVideoCameraChoreography[] = [
  'dolly_push',
  'orbital_sway',
  'whip_pan',
  'kinetic_punch',
  'crane_drift',
  'dutch_tilt',
];
const VIDEO_BACKDROPS: readonly OfflineVideoSceneBackdrop[] = [
  'mountain_ridges',
  'pagoda_skyline',
  'cyber_megacity',
  'floating_isles',
  'ancient_monoliths',
  'ocean_horizon',
];
const VIDEO_PARTICLES: readonly OfflineVideoParticleKind[] = [
  'golden_motes',
  'monsoon_rain',
  'ember_sparks',
  'drifting_petals',
  'aurora_ribbons',
  'neon_shards',
];
const VIDEO_FRAMINGS: readonly OfflineVideoFramingStyle[] = [
  'editorial_lower_third',
  'cinema_letterbox',
  'center_hero',
  'minimal_corner',
];

function mixVideoHash(x: number): number {
  let z = ((x >>> 0) + 0x9e3779b9) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

export function computeOfflineVideoPlan(input: {
  prompt: string;
  contentKind: MungilVideoContentKind;
  aspectRatio: MungilVideoAspectRatio;
  durationSec: number;
  resolution: MungilVideoResolution;
  hasSourceImage?: boolean;
  variationSeed?: number;
}): OfflineVideoPlan {
  const prompt = (input.prompt || '').trim();
  const lower = prompt.toLowerCase();
  const hasImage = Boolean(input.hasSourceImage);
  const variationSeed = input.variationSeed !== undefined && Number.isFinite(input.variationSeed)
    ? (input.variationSeed >>> 0)
    : 0;

  let motionMode: OfflineVideoMotionMode = 'story_motion';
  if (
    input.contentKind === 'product_desc' ||
    /\b(product|commercial|ad\b|turntable|showcase|bottle|watch|shoe|merch|relic|gadget)\b/.test(lower)
  ) {
    motionMode = 'product_ad';
  } else if (
    input.contentKind === 'game_trailer' ||
    /\b(trailer|boss|battle|combat|action|parry|dash|leap|teaser)\b/.test(lower)
  ) {
    motionMode = 'game_trailer';
  } else if (
    hasImage ||
    /\b(portrait|character|hero|girl|warrior|knight|face|breathing|cloak|hair|avatar|animate)\b/.test(lower)
  ) {
    motionMode = 'living_portrait';
  }

  let accentHex = '#f59e0b';
  let secondaryHex = '#22d3ee';
  let bgTopHex = '#0b1222';
  let bgBottomHex = '#1b1429';
  let cameraChoreography: OfflineVideoCameraChoreography =
    motionMode === 'product_ad' ? 'orbital_sway' : motionMode === 'game_trailer' ? 'kinetic_punch' : 'dolly_push';
  let sceneBackdrop: OfflineVideoSceneBackdrop = 'mountain_ridges';
  let particleKind: OfflineVideoParticleKind = 'golden_motes';
  let framingStyle: OfflineVideoFramingStyle = 'editorial_lower_third';

  if (motionMode === 'product_ad') {
    accentHex = '#fbbf24';
    secondaryHex = '#38bdf8';
    bgTopHex = '#0d1526';
    bgBottomHex = '#1e293b';
  } else if (motionMode === 'game_trailer') {
    accentHex = '#fb7185';
    secondaryHex = '#f59e0b';
    bgTopHex = '#140c1f';
    bgBottomHex = '#271226';
  } else if (/\b(bamboo|emerald|forest|island|archipelago|moss)\b/.test(lower)) {
    accentHex = '#34d399';
    secondaryHex = '#fbbf24';
    bgTopHex = '#071c19';
    bgBottomHex = '#102a24';
  } else if (/\b(cyber|neon|night|noir|synth)\b/.test(lower)) {
    accentHex = '#22d3ee';
    secondaryHex = '#e879f9';
    bgTopHex = '#080b1c';
    bgBottomHex = '#1d1035';
    sceneBackdrop = 'cyber_megacity';
    particleKind = 'neon_shards';
  }

  const seed = fnv1a(`${motionMode}|${prompt}|${input.aspectRatio}|${variationSeed}`);
  if (variationSeed !== 0) {
    const h1 = mixVideoHash(seed ^ 0x13572469);
    const h2 = mixVideoHash(seed ^ 0x2468135b);
    const h3 = mixVideoHash(seed ^ 0x55aa33cc);
    const h4 = mixVideoHash(seed ^ 0x7f4a7c15);
    const pal = VIDEO_PALETTES[h1 % VIDEO_PALETTES.length]!;
    accentHex = pal.accentHex;
    secondaryHex = pal.secondaryHex;
    bgTopHex = pal.bgTopHex;
    bgBottomHex = pal.bgBottomHex;
    cameraChoreography = VIDEO_CAMERAS[h2 % VIDEO_CAMERAS.length]!;
    sceneBackdrop = VIDEO_BACKDROPS[h3 % VIDEO_BACKDROPS.length]!;
    particleKind = VIDEO_PARTICLES[h4 % VIDEO_PARTICLES.length]!;
    framingStyle = VIDEO_FRAMINGS[(h2 >>> 4) % VIDEO_FRAMINGS.length]!;
  }

  const dims = resolveOfflineRenderDimensions(input.aspectRatio, input.resolution);
  const { headline, subline } = extractVideoHeadlineAndSubline(prompt);
  const clampedDuration = Math.max(3, Math.min(15, Math.round(input.durationSec || 5)));

  return {
    motionMode,
    aspectRatio: input.aspectRatio,
    resolution: input.resolution,
    width: dims.width,
    height: dims.height,
    durationSec: clampedDuration,
    fps: OFFLINE_VIDEO_FPS,
    seed,
    variationSeed,
    accentHex,
    secondaryHex,
    bgTopHex,
    bgBottomHex,
    headline,
    subline,
    sparkleCount: motionMode === 'product_ad' ? 24 : motionMode === 'game_trailer' ? 32 : 20,
    cameraChoreography,
    sceneBackdrop,
    particleKind,
    framingStyle,
  };
}

function hexToRgb(hex: string): readonly [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.padEnd(6, '0').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export interface FrameTransformMetrics {
  readonly scaleX: number;
  readonly scaleY: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly rotationRad: number;
  readonly sweepProgress: number;
  readonly pulseGlow: number;
}

export function computeFrameKinematics(
  plan: OfflineVideoPlan,
  progress: number
): FrameTransformMetrics {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const twoPi = Math.PI * 2;

  if (plan.motionMode === 'product_ad') {
    // 3D turntable perspective sway + subtle zoom + hover bob + diagonal rim sheen
    const angle = Math.sin(p * twoPi) * 0.42;
    const scaleX = (1 + 0.08 * p) * Math.max(0.84, Math.cos(angle));
    const scaleY = 1 + 0.08 * p + Math.sin(p * twoPi * 2) * 0.012;
    return {
      scaleX,
      scaleY,
      offsetX: Math.sin(p * twoPi) * (plan.width * 0.018),
      offsetY: Math.sin(p * twoPi * 1.5) * (plan.height * 0.022) - plan.height * 0.02,
      rotationRad: Math.sin(p * twoPi) * 0.028,
      sweepProgress: (p * 1.6) % 1.4 - 0.2,
      pulseGlow: 0.55 + 0.45 * Math.sin(p * twoPi * 2),
    };
  }

  if (plan.motionMode === 'living_portrait') {
    // Gentle organic breathing wave + slow dolly push-in + subtle head tilt
    const breath = Math.sin(p * twoPi * 2);
    const zoom = 1.0 + 0.075 * p;
    return {
      scaleX: zoom * (1 - breath * 0.008),
      scaleY: zoom * (1 + breath * 0.016),
      offsetX: Math.sin(p * twoPi) * (plan.width * 0.012),
      offsetY: breath * (plan.height * 0.012),
      rotationRad: Math.sin(p * twoPi) * 0.016,
      sweepProgress: (p * 1.2) % 1.3 - 0.15,
      pulseGlow: 0.6 + 0.4 * Math.sin(p * twoPi * 2.5),
    };
  }

  if (plan.motionMode === 'game_trailer') {
    // Rhythmic action punch zooms + kinetic micro-shake
    const beat = (p * 6) % 1;
    const beatPunch = Math.exp(-beat * 5.5) * 0.05;
    return {
      scaleX: 1.03 + p * 0.12 + beatPunch,
      scaleY: 1.03 + p * 0.12 + beatPunch,
      offsetX: Math.sin(p * twoPi * 8) * beatPunch * plan.width * 0.35,
      offsetY: Math.cos(p * twoPi * 6) * beatPunch * plan.height * 0.25,
      rotationRad: Math.sin(p * twoPi * 3) * 0.022,
      sweepProgress: (p * 2.4) % 1.4 - 0.2,
      pulseGlow: 0.5 + 0.5 * Math.exp(-beat * 3.5),
    };
  }

  // Apply camera choreography layer for distinct motion feel across identical prompts
  if (plan.cameraChoreography === 'whip_pan') {
    return {
      scaleX: 1.08 + 0.06 * Math.sin(p * Math.PI),
      scaleY: 1.08 + 0.06 * Math.sin(p * Math.PI),
      offsetX: Math.sin(p * Math.PI * 2 - Math.PI * 0.5) * plan.width * 0.065,
      offsetY: Math.cos(p * Math.PI) * plan.height * 0.015,
      rotationRad: Math.sin(p * twoPi) * 0.012,
      sweepProgress: (p * 1.9) % 1.4 - 0.2,
      pulseGlow: 0.6 + 0.4 * Math.sin(p * twoPi * 2),
    };
  }
  if (plan.cameraChoreography === 'crane_drift') {
    return {
      scaleX: 1.04 + 0.09 * p,
      scaleY: 1.04 + 0.09 * p,
      offsetX: (p - 0.5) * plan.width * 0.032,
      offsetY: (0.5 - p) * plan.height * 0.055,
      rotationRad: (0.5 - p) * 0.015,
      sweepProgress: (p * 1.15) % 1.4 - 0.2,
      pulseGlow: 0.55 + 0.45 * Math.sin(p * Math.PI),
    };
  }
  if (plan.cameraChoreography === 'dutch_tilt') {
    return {
      scaleX: 1.05 + 0.08 * p,
      scaleY: 1.05 + 0.08 * p,
      offsetX: Math.sin(p * twoPi) * plan.width * 0.02,
      offsetY: Math.cos(p * twoPi) * plan.height * 0.015,
      rotationRad: Math.sin(p * Math.PI * 2) * 0.058,
      sweepProgress: (p * 1.6) % 1.4 - 0.2,
      pulseGlow: 0.5 + 0.5 * Math.cos(p * twoPi * 2),
    };
  }

  // Story motion (Ken Burns smooth pan & push-in)
  return {
    scaleX: 1.0 + 0.11 * p,
    scaleY: 1.0 + 0.11 * p,
    offsetX: (p - 0.5) * plan.width * 0.055,
    offsetY: Math.sin(p * Math.PI) * -plan.height * 0.025,
    rotationRad: (p - 0.5) * 0.018,
    sweepProgress: (p * 1.25) % 1.4 - 0.2,
    pulseGlow: 0.5 + 0.5 * Math.sin(p * twoPi),
  };
}

/**
 * Pure CPU RGBA frame kernel usable both in Node unit tests and headless renders.
 * Writes pixels into `out` (length = width * height * 4) for time ratio `progress` in [0, 1].
 */
export function renderOfflineVideoFrameRgba(
  plan: OfflineVideoPlan,
  progress: number,
  sourceImage?: OfflineVideoSourceRaster | null,
  out?: Uint8ClampedArray
): Uint8ClampedArray {
  const w = Math.max(16, Math.min(1280, Math.floor(Number.isFinite(plan.width) ? plan.width : 320)));
  const h = Math.max(16, Math.min(1280, Math.floor(Number.isFinite(plan.height) ? plan.height : 180)));
  const buf = out && out.length >= w * h * 4 ? out : new Uint8ClampedArray(w * h * 4);
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));

  const topRgb = hexToRgb(plan.bgTopHex);
  const botRgb = hexToRgb(plan.bgBottomHex);
  const accentRgb = hexToRgb(plan.accentHex);
  const secRgb = hexToRgb(plan.secondaryHex);
  const kin = computeFrameKinematics(plan, p);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxDistSq = cx * cx + cy * cy;
  const glowCenterX = cx + Math.sin(p * Math.PI * 2) * w * 0.12;
  const glowCenterY = h * (plan.motionMode === 'product_ad' ? 0.68 : 0.45);

  // 1. Background gradient + studio glow + diagonal sheen sweep
  const sweepCenter = kin.sweepProgress * (w + h);
  for (let y = 0; y < h; y += 1) {
    const ty = y / Math.max(1, h - 1);
    const baseR = topRgb[0] + (botRgb[0] - topRgb[0]) * ty;
    const baseG = topRgb[1] + (botRgb[1] - topRgb[1]) * ty;
    const baseB = topRgb[2] + (botRgb[2] - topRgb[2]) * ty;

    for (let x = 0; x < w; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const vignette = Math.max(0.32, 1 - ((dx * dx + dy * dy) / maxDistSq) * 0.62);

      const gdx = x - glowCenterX;
      const gdy = y - glowCenterY;
      const glowFalloff = Math.exp(-(gdx * gdx + gdy * gdy) / (w * h * 0.14)) * 0.42 * kin.pulseGlow;

      const diagDist = Math.abs(x + y * 0.55 - sweepCenter);
      const sheen = diagDist < w * 0.08 ? (1 - diagDist / (w * 0.08)) * 28 : 0;

      const off = (y * w + x) * 4;
      buf[off] = clampByteRound(baseR * vignette + accentRgb[0] * glowFalloff + sheen);
      buf[off + 1] = clampByteRound(baseG * vignette + accentRgb[1] * glowFalloff + sheen);
      buf[off + 2] = clampByteRound(baseB * vignette + secRgb[2] * glowFalloff * 0.8 + sheen);
      buf[off + 3] = 255;
    }
  }

  // 2. Source photo / sprite / portrait compositing with bilinear/nearest crisp blend & breathing/turntable warp
  if (
    sourceImage
    && Number.isInteger(sourceImage.width)
    && Number.isInteger(sourceImage.height)
    && sourceImage.width > 0
    && sourceImage.height > 0
    && sourceImage.rgba.length >= sourceImage.width * sourceImage.height * 4
  ) {
    const sw = sourceImage.width;
    const sh = sourceImage.height;
    const fitScale = Math.min((w * 0.68) / sw, (h * 0.72) / sh);
    const targetW = sw * fitScale * kin.scaleX;
    const targetH = sh * fitScale * kin.scaleY;
    const dstLeft = Math.floor(cx - targetW * 0.5 + kin.offsetX);
    const dstTop = Math.floor(cy - targetH * 0.5 + kin.offsetY);
    const dstRight = Math.min(w, Math.ceil(dstLeft + targetW));
    const dstBottom = Math.min(h, Math.ceil(dstTop + targetH));

    for (let y = Math.max(0, dstTop); y < dstBottom; y += 1) {
      const v = (y - dstTop) / Math.max(1, targetH);
      // Living portrait upper-torso horizontal breathing wave
      const waveShift =
        plan.motionMode === 'living_portrait'
          ? Math.sin(p * Math.PI * 4 + v * 3.1) * (1 - v) * 0.015
          : 0;
      const sy = Math.max(0, Math.min(sh - 1, Math.floor(v * sh)));

      for (let x = Math.max(0, dstLeft); x < dstRight; x += 1) {
        const u = (x - dstLeft) / Math.max(1, targetW) + waveShift;
        if (u < 0 || u >= 1) continue;
        const sx = Math.max(0, Math.min(sw - 1, Math.floor(u * sw)));
        const srcOff = (sy * sw + sx) * 4;
        const alpha = (sourceImage.rgba[srcOff + 3] ?? 255) / 255;
        if (alpha <= 0.02) continue;

        const dstOff = (y * w + x) * 4;
        const inv = 1 - alpha;
        buf[dstOff] = clampByteRound(sourceImage.rgba[srcOff]! * alpha + buf[dstOff]! * inv);
        buf[dstOff + 1] = clampByteRound(sourceImage.rgba[srcOff + 1]! * alpha + buf[dstOff + 1]! * inv);
        buf[dstOff + 2] = clampByteRound(sourceImage.rgba[srcOff + 2]! * alpha + buf[dstOff + 2]! * inv);
      }
    }
  } else {
    // Procedural story orb/emblem when no photo is attached
    const orbX = cx + Math.sin(p * Math.PI * 2) * w * 0.14;
    const orbY = cy * 0.85 + Math.cos(p * Math.PI * 2) * h * 0.06;
    const radius = Math.min(w, h) * (0.14 + 0.02 * kin.pulseGlow);
    const rSq = radius * radius;
    const minY = Math.max(0, Math.floor(orbY - radius));
    const maxY = Math.min(h - 1, Math.ceil(orbY + radius));
    const minX = Math.max(0, Math.floor(orbX - radius));
    const maxX = Math.min(w - 1, Math.ceil(orbX + radius));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dSq = (x - orbX) ** 2 + (y - orbY) ** 2;
        if (dSq > rSq) continue;
        const strength = (1 - dSq / rSq) * 0.65;
        const off = (y * w + x) * 4;
        buf[off] = clampByteRound(buf[off]! + accentRgb[0] * strength);
        buf[off + 1] = clampByteRound(buf[off + 1]! + accentRgb[1] * strength);
        buf[off + 2] = clampByteRound(buf[off + 2]! + secRgb[2] * strength * 0.7);
      }
    }
  }

  // 3. Diversified particle & weather layer (golden_motes, monsoon_rain, ember_sparks, drifting_petals, aurora_ribbons, neon_shards)
  for (let i = 0; i < plan.sparkleCount; i += 1) {
    const hash = (plan.seed + i * 2654435761) >>> 0;
    const baseX = ((hash & 0xffff) / 0xffff) * w;
    const baseY = (((hash >>> 16) & 0xffff) / 0xffff) * h;
    if (plan.particleKind === 'monsoon_rain') {
      const rx = Math.round((baseX - p * w * 0.35 + w * 2) % w);
      const ry = Math.round((baseY + p * h * 1.4) % h);
      for (let d = 0; d < 4; d += 1) {
        const py = ry + d;
        const px = rx - Math.floor(d * 0.4);
        if (py < 0 || py >= h || px < 0 || px >= w) continue;
        const off = (py * w + px) * 4;
        buf[off] = clampByteRound(buf[off]! + secRgb[0] * 0.35 + 32);
        buf[off + 1] = clampByteRound(buf[off + 1]! + secRgb[1] * 0.4 + 40);
        buf[off + 2] = clampByteRound(buf[off + 2]! + secRgb[2] * 0.55 + 52);
      }
    } else if (plan.particleKind === 'aurora_ribbons') {
      const ryBase = Math.round(h * (0.18 + (i % 3) * 0.08));
      const bandX = Math.round((baseX + p * w * 0.12) % w);
      const bandY = Math.round(ryBase + Math.sin(bandX * 0.04 + p * Math.PI * 2 + i) * h * 0.05);
      for (let dx = -3; dx <= 3; dx += 1) {
        const px = (bandX + dx + w) % w;
        if (bandY < 0 || bandY >= h) continue;
        const off = (bandY * w + px) * 4;
        buf[off] = clampByteRound(buf[off]! + secRgb[0] * 0.35);
        buf[off + 1] = clampByteRound(buf[off + 1]! + accentRgb[1] * 0.45);
        buf[off + 2] = clampByteRound(buf[off + 2]! + secRgb[2] * 0.55);
      }
    } else {
      const speedX = plan.particleKind === 'drifting_petals' ? 0.32 : plan.particleKind === 'neon_shards' ? -0.2 : 0.15;
      const speedY = plan.particleKind === 'ember_sparks' ? -0.45 : plan.particleKind === 'drifting_petals' ? 0.28 : -0.25;
      const sx = Math.round((baseX + p * w * (speedX + (i % 3) * 0.05) + w * 2) % w);
      const sy = Math.round((baseY + p * h * (speedY + (i % 4) * 0.06) + h * 2) % h);
      const size = i % 3 === 0 ? 2 : 1;
      for (let dy = -size; dy <= size; dy += 1) {
        const py = sy + dy;
        if (py < 0 || py >= h) continue;
        for (let dx = -size; dx <= size; dx += 1) {
          const px = sx + dx;
          if (px < 0 || px >= w) continue;
          const off = (py * w + px) * 4;
          const tint = i % 2 === 0 ? accentRgb : secRgb;
          buf[off] = clampByteRound(buf[off]! + tint[0] * 0.52);
          buf[off + 1] = clampByteRound(buf[off + 1]! + tint[1] * 0.48);
          buf[off + 2] = clampByteRound(buf[off + 2]! + tint[2] * 0.42);
        }
      }
    }
  }

  // 4. Optional cinema letterbox bars in headless frame kernel
  if (plan.framingStyle === 'cinema_letterbox') {
    const bar = Math.max(2, Math.round(h * 0.08));
    for (let y = 0; y < bar; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const topOff = (y * w + x) * 4;
        const botOff = ((h - 1 - y) * w + x) * 4;
        buf[topOff] = 8; buf[topOff + 1] = 10; buf[topOff + 2] = 18;
        buf[botOff] = 8; buf[botOff + 1] = 10; buf[botOff + 2] = 18;
      }
    }
  }

  return buf;
}

function pickSupportedRecorderMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

async function buildCanvasDrawableFromSource(
  sourceImage: OfflineVideoSourceRaster
): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = Math.max(1, sourceImage.width);
  c.height = Math.max(1, sourceImage.height);
  const ctx = c.getContext('2d');
  if (ctx && sourceImage.rgba.length >= c.width * c.height * 4) {
    const imgData = new ImageData(
      new Uint8ClampedArray(sourceImage.rgba),
      c.width,
      c.height
    );
    ctx.putImageData(imgData, 0, 0);
  }
  return c;
}

function drawCanvasFrame(
  ctx: CanvasRenderingContext2D,
  plan: OfflineVideoPlan,
  progress: number,
  sourceDrawable: HTMLCanvasElement | null
): void {
  const { width: w, height: h } = plan;
  const kin = computeFrameKinematics(plan, progress);
  const twoPi = Math.PI * 2;

  // 1. Studio / Atmospheric Gradient Backdrop
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, plan.bgTopHex);
  grad.addColorStop(1, plan.bgBottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 2. Ambient radial spotlight behind subject
  const glowX = w * 0.5 + Math.sin(progress * twoPi) * w * 0.08;
  const glowY = h * (plan.motionMode === 'product_ad' ? 0.58 : 0.45);
  const radGlow = ctx.createRadialGradient(glowX, glowY, 8, glowX, glowY, w * 0.55);
  radGlow.addColorStop(0, `${plan.accentHex}44`);
  radGlow.addColorStop(0.55, `${plan.secondaryHex}1e`);
  radGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = radGlow;
  ctx.fillRect(0, 0, w, h);

  // 3. Pedestal reflection ring for Product Ad mode
  if (plan.motionMode === 'product_ad') {
    ctx.save();
    const pedY = h * 0.77;
    const pedGrad = ctx.createRadialGradient(w * 0.5, pedY, 10, w * 0.5, pedY, w * 0.34);
    pedGrad.addColorStop(0, `${plan.accentHex}55`);
    pedGrad.addColorStop(0.65, `${plan.secondaryHex}22`);
    pedGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = pedGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, pedY, w * 0.32, h * 0.065, 0, 0, twoPi);
    ctx.fill();
    ctx.restore();
  }

  // 4. Subject Photo / Character Portrait / Story Scene
  if (sourceDrawable) {
    ctx.save();
    const isPixelArt = sourceDrawable.width <= 160 && sourceDrawable.height <= 160;
    ctx.imageSmoothingEnabled = !isPixelArt;

    const fitScale = Math.min((w * 0.74) / sourceDrawable.width, (h * 0.74) / sourceDrawable.height);
    const drawW = sourceDrawable.width * fitScale;
    const drawH = sourceDrawable.height * fitScale;

    ctx.translate(w * 0.5 + kin.offsetX, h * (plan.motionMode === 'product_ad' ? 0.46 : 0.49) + kin.offsetY);
    ctx.rotate(kin.rotationRad);
    ctx.scale(kin.scaleX, kin.scaleY);

    if (plan.motionMode === 'living_portrait') {
      // Slice-based micro breathing & cloak sway for organic living portrait look
      const slices = 16;
      const sliceSrcH = sourceDrawable.height / slices;
      const sliceDstH = drawH / slices;
      for (let s = 0; s < slices; s += 1) {
        const ratioFromTop = s / slices;
        const swayPx = Math.sin(progress * twoPi * 1.5 + ratioFromTop * 2.6) * (0.6 + ratioFromTop * 2.2);
        const breathY = (ratioFromTop - 0.5) * Math.sin(progress * twoPi * 2) * 2.4;
        ctx.drawImage(
          sourceDrawable,
          0,
          s * sliceSrcH,
          sourceDrawable.width,
          Math.ceil(sliceSrcH) + 0.5,
          -drawW * 0.5 + swayPx,
          -drawH * 0.5 + s * sliceDstH + breathY,
          drawW,
          Math.ceil(sliceDstH) + 0.6
        );
      }
    } else {
      ctx.drawImage(sourceDrawable, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
    }
    ctx.restore();

    // Soft radial studio sheen sweep without rectangular bounding-box artifacts
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sheenX = w * 0.5 + kin.sweepProgress * (w * 0.55);
    const sheenY = h * 0.45;
    const sheenRadius = Math.min(w, h) * 0.34;
    const sheenGrad = ctx.createRadialGradient(sheenX, sheenY, 4, sheenX, sheenY, sheenRadius);
    sheenGrad.addColorStop(0, 'rgba(255,255,255,0.16)');
    sheenGrad.addColorStop(0.55, `${plan.accentHex}18`);
    sheenGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheenGrad;
    ctx.beginPath();
    ctx.arc(sheenX, sheenY, sheenRadius, 0, twoPi);
    ctx.fill();
    ctx.restore();
  } else {
    // Text-to-Video Storyboard Scene driven by sceneBackdrop architecture
    ctx.save();
    const sunX = w * (0.28 + progress * 0.44);
    const sunY = h * (0.34 - Math.sin(progress * Math.PI) * 0.08);
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, Math.min(w, h) * 0.24);
    sunGrad.addColorStop(0, '#ffffff');
    sunGrad.addColorStop(0.35, plan.accentHex);
    sunGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, Math.min(w, h) * 0.24, 0, twoPi);
    ctx.fill();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    if (plan.sceneBackdrop === 'cyber_megacity') {
      const cols = 14;
      const cw = w / cols;
      for (let c = 0; c < cols; c += 1) {
        const bh = h * (0.22 + (((plan.seed + c * 97) % 100) / 100) * 0.34);
        const bx = c * cw - ((progress * cw * 1.4) % cw);
        ctx.fillRect(bx, h - bh, cw * 0.86, bh);
        ctx.fillStyle = c % 2 === 0 ? `${plan.accentHex}55` : `${plan.secondaryHex}44`;
        ctx.fillRect(bx + cw * 0.16, h - bh + 8, cw * 0.54, 3);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      }
    } else if (plan.sceneBackdrop === 'pagoda_skyline' || plan.sceneBackdrop === 'ancient_monoliths') {
      for (let t = 0; t < 5; t += 1) {
        const tx = (w * (0.12 + t * 0.2) - progress * 24 + w) % w;
        const tw = w * (plan.sceneBackdrop === 'pagoda_skyline' ? 0.11 : 0.06);
        const th = h * (0.26 + (t % 3) * 0.08);
        ctx.fillRect(tx - tw * 0.5, h - th, tw, th);
        if (plan.sceneBackdrop === 'pagoda_skyline') {
          ctx.beginPath();
          ctx.moveTo(tx - tw * 0.85, h - th + 6);
          ctx.lineTo(tx, h - th - 16);
          ctx.lineTo(tx + tw * 0.85, h - th + 6);
          ctx.closePath();
          ctx.fill();
        }
      }
    } else if (plan.sceneBackdrop === 'floating_isles') {
      for (let f = 0; f < 4; f += 1) {
        const fx = w * (0.18 + f * 0.22) + Math.sin(progress * twoPi + f) * 10;
        const fy = h * (0.56 + (f % 2) * 0.11) + Math.cos(progress * twoPi + f) * 6;
        ctx.beginPath();
        ctx.ellipse(fx, fy, w * 0.09, h * 0.04, 0, 0, twoPi);
        ctx.fill();
      }
    } else if (plan.sceneBackdrop === 'ocean_horizon') {
      ctx.fillRect(0, h * 0.66, w, h * 0.34);
      ctx.strokeStyle = `${plan.accentHex}44`;
      ctx.lineWidth = 1.5;
      for (let r = 0; r < 5; r += 1) {
        const ry = h * (0.7 + r * 0.055);
        ctx.beginPath();
        ctx.moveTo(0, ry);
        for (let x = 0; x <= w; x += 24) {
          ctx.lineTo(x, ry + Math.sin(x * 0.05 + progress * twoPi + r) * 3.5);
        }
        ctx.stroke();
      }
    } else {
      // Parallax mountain ridges
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 16) {
        const wave = Math.sin((x / w) * 6 + progress * 1.4) * h * 0.06;
        ctx.lineTo(x, h * 0.68 + wave);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Diversified Weather / Atmosphere Particles
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < plan.sparkleCount; i += 1) {
    const hash = (plan.seed + i * 2654435761) >>> 0;
    const bx = ((hash & 0xffff) / 0xffff) * w;
    const by = (((hash >>> 16) & 0xffff) / 0xffff) * h;
    if (plan.particleKind === 'monsoon_rain') {
      const x = (bx - progress * w * 0.32 + w * 2) % w;
      const y = (by + progress * h * 1.3) % h;
      ctx.strokeStyle = `${plan.secondaryHex}99`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 16);
      ctx.stroke();
    } else if (plan.particleKind === 'aurora_ribbons' && i < 6) {
      ctx.strokeStyle = i % 2 === 0 ? `${plan.accentHex}55` : `${plan.secondaryHex}55`;
      ctx.lineWidth = 8;
      ctx.beginPath();
      const baseY = h * (0.16 + i * 0.06);
      for (let x = 0; x <= w; x += 28) {
        const yy = baseY + Math.sin(x * 0.015 + progress * twoPi + i) * 18;
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    } else {
      const x = (bx + progress * w * ((plan.particleKind === 'drifting_petals' ? 0.3 : 0.14) + (i % 3) * 0.05)) % w;
      const y = (by + progress * h * ((plan.particleKind === 'ember_sparks' ? -0.4 : plan.particleKind === 'drifting_petals' ? 0.25 : -0.22) + (i % 4) * 0.05) + h * 2) % h;
      const r = i % 4 === 0 ? 3.4 : 1.9;
      const twinkle = 0.45 + 0.55 * Math.sin(progress * twoPi * 3 + i);
      ctx.fillStyle = i % 2 === 0 ? plan.accentHex : plan.secondaryHex;
      ctx.globalAlpha = twinkle * 0.72;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, twoPi);
      ctx.fill();
    }
  }
  ctx.restore();

  // 6. Framing & Caption Typography
  if (plan.framingStyle === 'cinema_letterbox') {
    const bar = Math.round(h * 0.085);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.fillRect(0, 0, w, bar);
    ctx.fillRect(0, h - bar, w, bar);
  }
  if (plan.motionMode === 'product_ad' || !sourceDrawable) {
    ctx.save();
    const fadeIn = Math.min(1, progress * 5);
    ctx.globalAlpha = fadeIn;
    const barH = Math.round(h * 0.17);
    const barGrad = ctx.createLinearGradient(0, h - barH, 0, h);
    barGrad.addColorStop(0, 'rgba(2, 6, 23, 0)');
    barGrad.addColorStop(1, 'rgba(2, 6, 23, 0.84)');
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, h - barH, w, barH);

    const fontPx = Math.max(13, Math.round(w * 0.032));
    ctx.font = `700 ${fontPx}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = plan.framingStyle === 'minimal_corner' ? 'left' : 'center';
    const textX = plan.framingStyle === 'minimal_corner' ? Math.round(w * 0.06) : w * 0.5;
    const textY = plan.framingStyle === 'center_hero' ? Math.round(h * 0.52) : h - Math.round(barH * 0.42);
    ctx.fillText(plan.headline, textX, textY, w * 0.86);
    ctx.font = `500 ${Math.max(10, Math.round(fontPx * 0.68))}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = plan.accentHex;
    ctx.fillText(plan.subline, textX, textY + Math.round(fontPx * 0.95), w * 0.86);
    ctx.restore();
  }
}

/**
 * Generates a real, playable WebM (or MP4 where supported) animated video clip completely offline
 * in the browser via Canvas2D + MediaRecorder, with AbortSignal cancellation & zero leak cleanup.
 */
export async function generateOfflineAnimatedVideo(
  input: OfflineVideoGenerationInput,
  signal?: AbortSignal
): Promise<OfflineVideoGenerationResult> {
  if (signal?.aborted) {
    const abortErr = new Error('Video animation was cancelled.');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Offline video recording requires a browser Canvas & MediaRecorder context.');
  }

  const mimeType = pickSupportedRecorderMimeType();
  if (!mimeType) {
    throw new Error('Browser does not support offline WebM/MP4 MediaRecorder capture.');
  }

  const plan = computeOfflineVideoPlan({
    prompt: input.prompt,
    contentKind: input.contentKind,
    aspectRatio: input.aspectRatio,
    durationSec: input.durationSec,
    resolution: input.resolution,
    hasSourceImage: Boolean(input.sourceImage),
    variationSeed: input.variationSeed,
  });

  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') {
    throw new Error('Canvas stream capture is unavailable in this browser.');
  }

  const sourceDrawable = input.sourceImage
    ? await buildCanvasDrawableFromSource(input.sourceImage)
    : null;

  const stream = canvas.captureStream(plan.fps);
  const videoTrack = stream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: plan.resolution === '360p' ? 950_000 : 1_400_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const totalMs = plan.durationSec * 1000;
  const frameIntervalMs = Math.round(1000 / plan.fps);

  const blob = await new Promise<Blob>((resolve, reject) => {
    let settled = false;
    let rafTimer: number | null = null;
    let stopDelayTimer: number | null = null;
    let stopping = false;
    const startTime = performance.now();

    const cleanup = () => {
      if (rafTimer !== null) {
        window.clearInterval(rafTimer);
        rafTimer = null;
      }
      if (stopDelayTimer !== null) {
        window.clearTimeout(stopDelayTimer);
        stopDelayTimer = null;
      }
      signal?.removeEventListener('abort', onAbort);
      stream.getTracks().forEach((track) => track.stop());
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore stop errors
      }
      cleanup();
      const abortErr = new Error('Offline video animation cancelled.');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('MediaRecorder failed while encoding offline animation.'));
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const normalizedMime = (recorder.mimeType || mimeType).split(';')[0] || 'video/webm';
      resolve(new Blob(chunks, { type: normalizedMime }));
    };

    // Paint initial frame before starting recorder so stream starts cleanly with valid pixels
    drawCanvasFrame(ctx, plan, 0, sourceDrawable);
    videoTrack?.requestFrame?.();
    recorder.start(200);

    rafTimer = window.setInterval(() => {
      if (settled || stopping) return;
      const elapsed = performance.now() - startTime;
      const progress = Math.min(1, elapsed / totalMs);
      drawCanvasFrame(ctx, plan, progress, sourceDrawable);
      videoTrack?.requestFrame?.();
      input.onProgress?.(progress);
      if (elapsed >= totalMs) {
        stopping = true;
        if (rafTimer !== null) {
          window.clearInterval(rafTimer);
          rafTimer = null;
        }
        stopDelayTimer = window.setTimeout(() => {
          if (!settled && recorder.state !== 'inactive') {
            recorder.stop();
          }
        }, 90);
      }
    }, frameIntervalMs);
  });

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.byteLength === 0) {
    throw new Error('Offline video encoder produced 0 bytes.');
  }
  const cleanMime = (blob.type || mimeType.split(';')[0] || 'video/webm').split(';')[0]!;
  const dataUrl = `data:${cleanMime};base64,${uint8ToBase64(bytes)}`;

  return {
    id: `offline_vid_${plan.seed.toString(36).slice(0, 6)}_${Date.now().toString(36).slice(-4)}`,
    model: OFFLINE_VIDEO_MODEL_ID,
    mimeType: cleanMime,
    dataUrl,
    blob,
    byteLength: bytes.byteLength,
    aspectRatio: plan.aspectRatio,
    duration: `${plan.durationSec}s`,
    resolution: plan.resolution,
    contentKind: input.contentKind,
    motionMode: plan.motionMode,
    cameraChoreography: plan.cameraChoreography,
    sceneBackdrop: plan.sceneBackdrop,
    particleKind: plan.particleKind,
    width: plan.width,
    height: plan.height,
    notes: `Offline ${plan.motionMode.replace('_', ' ')} · ${plan.cameraChoreography} · ${plan.sceneBackdrop} · ${plan.particleKind} (${plan.width}x${plan.height} @ ${plan.fps}fps)`,
  };
}
