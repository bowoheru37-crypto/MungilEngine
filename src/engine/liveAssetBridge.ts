import {
  assetManager,
  detectDefaultAssetTier,
  type AssetDeviceTier,
} from './assetManager.ts';
import {
  SAFE_AUDIO_MIMES,
  SUPPORTED_GAME_AUDIO_ACCEPT,
  type MungilAudioBus,
} from './audio.ts';
export { SUPPORTED_GAME_AUDIO_ACCEPT };
import {
  buildUnifiedAssetContract,
  UNIFIED_ASSET_BYTE_CEILINGS,
  type UnifiedAssetClass,
  type UnifiedAssetContract,
} from './canonicalContracts.ts';
import { resolveGltfWithCompanions } from './assetStaging.ts';
import { preflightGltf } from './gltfPreflight.ts';
import { convertObjToGlb } from './objToGlb.ts';
import { safeJsonStorageRead, safeJsonStorageWrite, sanitizeAssetPath } from './runtime/core.ts';
import {
  getRegisteredAssetBytes,
  isAssetRegistryAvailable,
  saveRegisteredAssets,
  type AssetRegistryCategory,
} from './runtime/assetRegistry.ts';
import {
  inspectAssetFile,
  inspectAssetBytes,
  localAssetVault,
  mpak7AssetCache,
  type InspectedAssetMeta,
} from './storage.ts';

export type LiveGameplaySlotId =
  | '2d_hero'
  | '2d_enemy'
  | '2d_companion'
  | '2d_backdrop'
  | '3d_hero'
  | '3d_humanoid'
  | '3d_npc'
  | '3d_prop'
  | '3d_environment'
  | '3d_texture'
  | 'ui_hud'
  | 'vfx_effect'
  | 'audio_bgm'
  | 'audio_sfx';

export interface LiveSlotDescriptor {
  id: LiveGameplaySlotId;
  label: string;
  category: '2d' | '3d' | 'audio';
  assetClass: UnifiedAssetClass;
  accepts: string;
  hint: string;
}

export const LIVE_GAMEPLAY_SLOTS: readonly LiveSlotDescriptor[] = [
  { id: '2d_hero', label: '2D Hero Sprite', category: '2d', assetClass: 'sprite', accepts: 'PNG / WEBP / JPG / SVG / AVIF / GIF', hint: 'Replaces player character in 2D Story & Arena' },
  { id: '2d_enemy', label: '2D Enemy Sprite', category: '2d', assetClass: 'sprite', accepts: 'PNG / WEBP / JPG / SVG / AVIF / GIF', hint: 'Replaces enemies in 2D Story & Arena' },
  { id: '2d_companion', label: '2D Companion Sprite', category: '2d', assetClass: 'sprite', accepts: 'PNG / WEBP / JPG / SVG / AVIF / GIF', hint: 'Replaces AI Companion Qolbu in Co-Play' },
  { id: '2d_backdrop', label: '2D Arena Backdrop', category: '2d', assetClass: 'image', accepts: 'PNG / WEBP / JPG / SVG / AVIF / GIF', hint: 'Replaces floor/arena background layer in 2D' },
  { id: '3d_hero', label: '3D Hero Model', category: '3d', assetClass: 'glb', accepts: 'GLB / GLTF 2.0', hint: 'Replaces player 3D rig in Sandbox & 3D Sanctum' },
  { id: '3d_humanoid', label: '3D Humanoid Rig', category: '3d', assetClass: 'humanoid', accepts: 'GLB / GLTF 2.0 / JSON', hint: 'Skinned humanoid character & rig animations' },
  { id: '3d_npc', label: '3D NPC / Boss Model', category: '3d', assetClass: 'glb', accepts: 'GLB / GLTF 2.0', hint: 'Replaces Villager Kael (Sandbox) & Keeper (3D Arena)' },
  { id: '3d_prop', label: '3D World Prop', category: '3d', assetClass: 'glb', accepts: 'GLB / GLTF 2.0', hint: 'Spawns standardized 3D landmark/prop near plaza' },
  { id: '3d_environment', label: '3D Environment Preview', category: '3d', assetClass: 'glb', accepts: 'GLB / GLTF 2.0', hint: 'Previews the generated environment in Sandbox; gameplay collision/navigation remain simulation-owned' },
  { id: '3d_texture', label: '3D Surface Texture', category: '3d', assetClass: 'image', accepts: 'PNG / WEBP / JPG / SVG / AVIF / GIF', hint: 'Applies repeating terrain/plaza surface texture' },
  { id: 'ui_hud', label: 'HUD Theme / Overlay', category: '2d', assetClass: 'hud', accepts: 'PNG / WEBP / SVG / AVIF / JSON', hint: 'Customizes HUD accent & overlay styling' },
  { id: 'vfx_effect', label: 'VFX Particle Spec', category: '3d', assetClass: 'vfx', accepts: 'PNG / WEBP / SVG / AVIF / JSON', hint: 'Customizes particle burst palette & density (<=64)' },
  { id: 'audio_bgm', label: 'Music Track (BGM)', category: 'audio', assetClass: 'audio', accepts: 'OGG / MIDI / WAV / MP3 / WEBM / AAC', hint: 'Replaces looping BGM across 2D, 3D & Sandbox' },
  { id: 'audio_sfx', label: 'Action SFX', category: 'audio', assetClass: 'audio', accepts: 'OGG / MIDI / WAV / MP3 / WEBM / AAC', hint: 'Plays on attack, harvest, & interaction events' },
];

export const SLOT_TO_UNIFIED_CLASS: Readonly<Record<LiveGameplaySlotId, UnifiedAssetClass>> = {
  '2d_hero': 'sprite',
  '2d_enemy': 'sprite',
  '2d_companion': 'sprite',
  '2d_backdrop': 'image',
  '3d_hero': 'glb',
  '3d_humanoid': 'humanoid',
  '3d_npc': 'glb',
  '3d_prop': 'glb',
  '3d_environment': 'glb',
  '3d_texture': 'image',
  ui_hud: 'hud',
  vfx_effect: 'vfx',
  audio_bgm: 'audio',
  audio_sfx: 'audio',
};

export const LIVE_DIRECTIONAL_SPRITE_ORDER = Object.freeze([
  'front', 'front-right', 'right', 'back-right',
  'back', 'back-left', 'left', 'front-left',
] as const);

export type LiveDirectionalAnimationKey = 'idle' | 'walk' | 'jump' | 'attack';

export interface LiveDirectionalAnimationState {
  key: LiveDirectionalAnimationKey;
  animationName: string;
  rowOffset: number;
  frameDurationMs: number;
  loop: boolean;
}

export interface LiveDirectionalSpriteSheet {
  schemaVersion: 1 | 2;
  layout: 'frame-columns-direction-rows' | 'animation-frame-columns-direction-rows';
  frameWidth: 64 | 128;
  frameHeight: 64 | 128;
  columns: 8;
  rows: 8 | 32;
  frameCount: 8;
  /** Compatibility/default action fields; v2 uses per-state values in animationStates. */
  frameDurationMs: number;
  loop: boolean;
  animationName: string;
  directionOrder: typeof LIVE_DIRECTIONAL_SPRITE_ORDER;
  /** Present only in schema v2; each action owns eight contiguous direction rows. */
  animationStates?: readonly LiveDirectionalAnimationState[];
}

export function validateLiveDirectionalSpriteSheet(
  value: unknown,
  imageWidth?: number,
  imageHeight?: number,
): value is LiveDirectionalSpriteSheet {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const sheet = value as Record<string, unknown>;
  const validDirectionOrder = Array.isArray(sheet.directionOrder) &&
    sheet.directionOrder.length === LIVE_DIRECTIONAL_SPRITE_ORDER.length &&
    sheet.directionOrder.every((entry, index) => entry === LIVE_DIRECTIONAL_SPRITE_ORDER[index]);
  const validAnimationName = (name: unknown) =>
    typeof name === 'string' && /^[A-Za-z0-9 _-]{1,48}$/.test(name);
  const validFrameDuration = (duration: unknown) =>
    typeof duration === 'number' && Number.isFinite(duration) && duration >= 16 && duration <= 1000;
  if (sheet.columns !== 8 || sheet.frameCount !== 8 ||
      typeof sheet.loop !== 'boolean' || !validAnimationName(sheet.animationName) ||
      !validFrameDuration(sheet.frameDurationMs) || !validDirectionOrder) return false;

  let expectedWidth: number;
  let expectedHeight: number;
  if (sheet.schemaVersion === 1) {
    if (sheet.layout !== 'frame-columns-direction-rows' ||
        sheet.frameWidth !== 128 || sheet.frameHeight !== 128 || sheet.rows !== 8 ||
        sheet.animationStates !== undefined) return false;
    expectedWidth = 1024;
    expectedHeight = 1024;
  } else if (sheet.schemaVersion === 2) {
    if (sheet.layout !== 'animation-frame-columns-direction-rows' ||
        sheet.frameWidth !== 64 || sheet.frameHeight !== 64 || sheet.rows !== 32 ||
        !Array.isArray(sheet.animationStates) || sheet.animationStates.length !== 4) return false;
    const keys: LiveDirectionalAnimationKey[] = ['idle', 'walk', 'jump', 'attack'];
    const states = sheet.animationStates as unknown[];
    for (let index = 0; index < keys.length; index++) {
      const state = states[index];
      if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
      const entry = state as Record<string, unknown>;
      if (entry.key !== keys[index] || entry.rowOffset !== index * 8 ||
          !validAnimationName(entry.animationName) ||
          !validFrameDuration(entry.frameDurationMs) || typeof entry.loop !== 'boolean') return false;
    }
    const idle = states[0] as Record<string, unknown>;
    if (idle.animationName !== sheet.animationName || idle.frameDurationMs !== sheet.frameDurationMs ||
        idle.loop !== sheet.loop) return false;
    expectedWidth = 512;
    expectedHeight = 2048;
  } else {
    return false;
  }
  return (imageWidth === undefined || imageWidth === expectedWidth) &&
    (imageHeight === undefined || imageHeight === expectedHeight);
}

export interface LiveDirectionalSpriteFrameRect {
  x: number;
  y: number;
  width: number;
  height: number;
  frameIndex: number;
  directionIndex: number;
  direction: typeof LIVE_DIRECTIONAL_SPRITE_ORDER[number];
  animationKey: LiveDirectionalAnimationKey;
}

export function resolveLiveDirectionalSpriteFrame(
  sheet: LiveDirectionalSpriteSheet,
  velocityX: number,
  velocityY: number,
  facing: number,
  elapsedMs: number,
  animationKey: LiveDirectionalAnimationKey = 'idle',
): LiveDirectionalSpriteFrameRect | null {
  if (!validateLiveDirectionalSpriteSheet(sheet) ||
      ![velocityX, velocityY, facing, elapsedMs].every(Number.isFinite) ||
      !['idle', 'walk', 'jump', 'attack'].includes(animationKey)) return null;
  let directionIndex: number;
  if (Math.hypot(velocityX, velocityY) < 1e-3) {
    directionIndex = facing < 0 ? 6 : 2;
  } else {
    const yawDeg = (Math.atan2(velocityX, velocityY) * 180 / Math.PI + 360) % 360;
    directionIndex = Math.round(yawDeg / 45) % 8;
  }
  const state = sheet.schemaVersion === 2
    ? sheet.animationStates?.find((entry) => entry.key === animationKey) ?? sheet.animationStates?.[0]
    : undefined;
  const frameDurationMs = state?.frameDurationMs ?? sheet.frameDurationMs;
  const loop = state?.loop ?? sheet.loop;
  const rowOffset = state?.rowOffset ?? 0;
  const elapsed = Math.max(0, elapsedMs);
  const elapsedFrames = Math.floor(elapsed / frameDurationMs);
  const frameIndex = loop
    ? elapsedFrames % sheet.frameCount
    : Math.min(sheet.frameCount - 1, elapsedFrames);
  return {
    x: frameIndex * sheet.frameWidth,
    y: (rowOffset + directionIndex) * sheet.frameHeight,
    width: sheet.frameWidth,
    height: sheet.frameHeight,
    frameIndex,
    directionIndex,
    direction: LIVE_DIRECTIONAL_SPRITE_ORDER[directionIndex]!,
    animationKey: state?.key ?? 'idle',
  };
}

export interface LiveSlotBinding {
  slotId: LiveGameplaySlotId;
  assetId: string;
  path: string;
  mime: string;
  bytes: number;
  checksum: string;
  width?: number;
  height?: number;
  triangleCount?: number;
  directionalSpriteSheet?: LiveDirectionalSpriteSheet;
  assignedAt: string;
}

const SLOT_STORAGE_KEY = 'mungil_live_asset_slots_v1';

export function isAssetCompatibleWithSlot(
  asset: Pick<InspectedAssetMeta, 'kind' | 'mime'>,
  slotId: LiveGameplaySlotId
): boolean {
  if (slotId === '2d_hero' || slotId === '2d_enemy' || slotId === '2d_companion' || slotId === '2d_backdrop') {
    return asset.kind === 'image';
  }
  if (slotId === '3d_hero' || slotId === '3d_npc' || slotId === '3d_prop' || slotId === '3d_environment') {
    return asset.kind === 'model';
  }
  if (slotId === '3d_humanoid') {
    return asset.kind === 'model' || asset.kind === 'data';
  }
  if (slotId === 'ui_hud' || slotId === 'vfx_effect') {
    return asset.kind === 'image' || asset.kind === 'data';
  }
  if (slotId === '3d_texture') {
    return asset.kind === 'image' || asset.kind === 'texture';
  }
  if (slotId === 'audio_bgm' || slotId === 'audio_sfx') {
    return asset.kind === 'audio';
  }
  return false;
}

export function suggestGameplaySlot(
  asset: Pick<InspectedAssetMeta, 'id' | 'kind' | 'mime'>
): LiveGameplaySlotId | null {
  const name = asset.id.toLowerCase();
  if (asset.kind === 'audio') {
    if (/(sfx|hit|slash|click|ui|jump|coin|beep|pickup|swing|fx)/i.test(name)) {
      return 'audio_sfx';
    }
    return 'audio_bgm';
  }
  if (asset.kind === 'model') {
    if (/(environment|world|terrain|landscape|scene|biome|level_map|island)/i.test(name)) return '3d_environment';
    if (/(hero|player)/i.test(name)) return '3d_hero';
    if (/(humanoid|avatar|rig|skel|biped)/i.test(name)) return '3d_humanoid';
    if (/(npc|kael|keeper|boss|villager|guard|enemy)/i.test(name)) return '3d_npc';
    if (/(prop|rock|tree|crate|chest|table|house|pillar|barrel|lamp|statue)/i.test(name)) return '3d_prop';
    return '3d_hero';
  }
  if (asset.kind === 'texture') {
    return '3d_texture';
  }
  if (asset.kind === 'data') {
    if (/(vfx|particle|spark|trail)/i.test(name)) return 'vfx_effect';
    if (/(humanoid|rig|skel)/i.test(name)) return '3d_humanoid';
    return 'ui_hud';
  }
  if (asset.kind === 'image') {
    if (/(hud|ui_theme|overlay)/i.test(name)) return 'ui_hud';
    if (/(vfx|particle|spark|flare)/i.test(name)) return 'vfx_effect';
    if (/(backdrop|background|\bbg\b|sky|arena_bg|scene_bg)/i.test(name)) return '2d_backdrop';
    if (/(tex|tile|floor|terrain|grass|stone|brick|sand|uv)/i.test(name)) return '3d_texture';
    if (/(enemy|boss|monster|slime|sentinel|goblin)/i.test(name)) return '2d_enemy';
    if (/(companion|ally|pet|qolbu|fairy|helper)/i.test(name)) return '2d_companion';
    return '2d_hero';
  }
  return null;
}

/** Canonical HTML accept string for all game-ready image formats. */
export const SUPPORTED_GAME_IMAGE_ACCEPT =
  'image/png,image/webp,image/jpeg,image/svg+xml,image/avif,image/gif,.png,.webp,.jpg,.jpeg,.svg,.avif,.gif';

const VALID_LIVE_SLOT_IDS = new Set<string>(LIVE_GAMEPLAY_SLOTS.map((slot) => slot.id));
/** Canonical safe MIME set shared by liveAssetBridge and projectDocument validation. */
export const SAFE_SLOT_MIMES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/svg+xml',
  'image/ktx2',
  'model/gltf-binary',
  'model/gltf+json',
  'application/json',
  ...SAFE_AUDIO_MIMES,
]);

export interface OptimalImageBounds {
  width: number;
  height: number;
  maxEdge: number;
  shouldResize: boolean;
  preserveCrispPixels: boolean;
  powerOfTwo: boolean;
}

function nearestPow2Clamped(value: number, maxPow2: number): number {
  const safe = Math.max(16, Math.min(maxPow2, Math.floor(value)));
  let p = 16;
  while (p * 2 <= maxPow2 && Math.abs(p * 2 - safe) < Math.abs(p - safe)) {
    p *= 2;
  }
  return p;
}

/**
 * Computes optimal game-ready dimensions for an uploaded image slot bounded by
 * the active device tier (low-end Android tier 0 gets tighter memory caps).
 */
export function computeOptimalSlotImageBounds(
  slotId: LiveGameplaySlotId,
  srcWidth: number,
  srcHeight: number,
  tier: AssetDeviceTier = 1,
): OptimalImageBounds {
  const safeW = Math.max(1, Math.min(LIVE_BRIDGE_MAX_IMAGE_DIM, Math.floor(Number.isFinite(srcWidth) ? srcWidth : 1)));
  const safeH = Math.max(1, Math.min(LIVE_BRIDGE_MAX_IMAGE_DIM, Math.floor(Number.isFinite(srcHeight) ? srcHeight : 1)));

  if (slotId === '3d_texture') {
    const maxEdge = tier === 0 ? 256 : tier === 1 || tier === 2 ? 512 : 1024;
    const width = nearestPow2Clamped(Math.min(safeW, maxEdge), maxEdge);
    const height = nearestPow2Clamped(Math.min(safeH, maxEdge), maxEdge);
    return {
      width,
      height,
      maxEdge,
      shouldResize: width !== safeW || height !== safeH,
      preserveCrispPixels: safeW <= 128 && safeH <= 128,
      powerOfTwo: true,
    };
  }

  const maxEdge =
    slotId === '2d_backdrop'
      ? tier === 0
        ? 640
        : tier === 1
          ? 1024
          : tier === 2
            ? 1280
            : 1536
      : slotId === 'ui_hud' || slotId === 'vfx_effect'
        ? tier === 0
          ? 256
          : 512
        : tier === 0
          ? 256
          : tier === 1
            ? 384
            : 512;

  const largest = Math.max(safeW, safeH);
  const scale = largest > maxEdge ? maxEdge / largest : 1;
  const width = Math.max(1, Math.round(safeW * scale));
  const height = Math.max(1, Math.round(safeH * scale));
  const isSprite = slotId === '2d_hero' || slotId === '2d_enemy' || slotId === '2d_companion';

  return {
    width,
    height,
    maxEdge,
    shouldResize: scale < 0.999,
    preserveCrispPixels: isSprite && safeW <= 160 && safeH <= 160,
    powerOfTwo: false,
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

/**
 * Extracts a readable primary/secondary accent hex pair from an RGBA pixel buffer
 * so uploaded HUD or VFX images automatically drive matching live UI and particle tints.
 */
export function extractAccentPaletteFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): { primaryHex: string; secondaryHex: string } | null {
  if (!width || !height || rgba.length < width * height * 4) return null;
  const totalPixels = width * height;
  const stride = Math.max(1, Math.floor(totalPixels / 1024));
  const buckets = new Map<number, { count: number; rSum: number; gSum: number; bSum: number; satSum: number }>();

  for (let i = 0; i < totalPixels; i += stride) {
    const o = i * 4;
    const a = rgba[o + 3] ?? 0;
    if (a < 96) continue;
    const r = rgba[o] ?? 0;
    const g = rgba[o + 1] ?? 0;
    const b = rgba[o + 2] ?? 0;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    // Skip very dark shadows / near-white backgrounds when scoring vibrant UI/VFX accents
    const weight = luma < 0.08 || luma > 0.94 ? 0.15 : 1 + sat * 2.5;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const prev = buckets.get(key);
    if (prev) {
      prev.count += weight;
      prev.rSum += r * weight;
      prev.gSum += g * weight;
      prev.bSum += b * weight;
      prev.satSum += sat * weight;
    } else {
      buckets.set(key, { count: weight, rSum: r * weight, gSum: g * weight, bSum: b * weight, satSum: sat * weight });
    }
  }

  if (buckets.size === 0) return null;
  const ranked = [...buckets.values()].sort((a, b) => b.count * (1 + b.satSum / Math.max(0.01, b.count)) - a.count * (1 + a.satSum / Math.max(0.01, a.count)));
  const top = ranked[0]!;
  const primary = { r: top.rSum / top.count, g: top.gSum / top.count, b: top.bSum / top.count };
  let second = ranked[1];
  for (let i = 1; i < ranked.length; i += 1) {
    const c = ranked[i]!;
    const dist = Math.hypot(c.rSum / c.count - primary.r, c.gSum / c.count - primary.g, c.bSum / c.count - primary.b);
    if (dist > 70) {
      second = c;
      break;
    }
  }
  const secondaryHex = second
    ? rgbToHex(second.rSum / second.count, second.gSum / second.count, second.bSum / second.count)
    : rgbToHex(Math.min(255, primary.r + 48), Math.min(255, primary.g + 48), Math.min(255, primary.b + 48));

  return {
    primaryHex: rgbToHex(primary.r, primary.g, primary.b),
    secondaryHex,
  };
}

export interface OptimizedImageUploadResult {
  file: File;
  optimized: boolean;
  originalBytes: number;
  finalBytes: number;
  savedBytes: number;
  width?: number;
  height?: number;
  extractedAccent?: { primaryHex: string; secondaryHex: string } | null;
}

/**
 * Downscales oversized raster images for mobile/low-end game slots, keeps SVG and animated GIF untouched,
 * prefers WebP/PNG whichever is smaller, and extracts HUD/VFX accent palettes automatically.
 */
export async function optimizeImageFileForSlot(
  file: File,
  slotId: LiveGameplaySlotId,
  tier: AssetDeviceTier = detectDefaultAssetTier(),
): Promise<OptimizedImageUploadResult> {
  const originalBytes = file.size;
  const fallback: OptimizedImageUploadResult = {
    file,
    optimized: false,
    originalBytes,
    finalBytes: originalBytes,
    savedBytes: 0,
  };
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    return fallback;
  }
  const mime = file.type.toLowerCase();
  const isImage = mime.startsWith('image/') || /\.(png|webp|jpe?g|svg|avif|gif)$/i.test(file.name);
  if (!isImage) return fallback;
  const isVector = mime === 'image/svg+xml' || /\.svg$/i.test(file.name);
  const isAnimatedCandidate = mime === 'image/gif' || /\.gif$/i.test(file.name);
  const wantsAccent = slotId === 'ui_hud' || slotId === 'vfx_effect';
  if ((isVector || isAnimatedCandidate) && !wantsAccent) {
    return fallback;
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      const done = (v: HTMLImageElement | null) => {
        el.onload = null;
        el.onerror = null;
        resolve(v);
      };
      el.onload = () => done(el.naturalWidth > 0 && el.naturalHeight > 0 ? el : null);
      el.onerror = () => done(null);
      el.src = url;
    });
    if (!img) return fallback;

    const bounds = computeOptimalSlotImageBounds(slotId, img.naturalWidth, img.naturalHeight, tier);
    const canvas = document.createElement('canvas');
    canvas.width = bounds.width;
    canvas.height = bounds.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallback;
    ctx.imageSmoothingEnabled = !bounds.preserveCrispPixels;
    if ('imageSmoothingQuality' in ctx && !bounds.preserveCrispPixels) {
      ctx.imageSmoothingQuality = 'high';
    }
    ctx.clearRect(0, 0, bounds.width, bounds.height);
    ctx.drawImage(img, 0, 0, bounds.width, bounds.height);

    let extractedAccent: { primaryHex: string; secondaryHex: string } | null = null;
    if (wantsAccent) {
      try {
        const sampleW = Math.min(64, bounds.width);
        const sampleH = Math.min(64, bounds.height);
        const probeCanvas = document.createElement('canvas');
        probeCanvas.width = sampleW;
        probeCanvas.height = sampleH;
        const pCtx = probeCanvas.getContext('2d');
        if (pCtx) {
          pCtx.drawImage(img, 0, 0, sampleW, sampleH);
          const pixels = pCtx.getImageData(0, 0, sampleW, sampleH).data;
          extractedAccent = extractAccentPaletteFromRgba(pixels, sampleW, sampleH);
        }
      } catch {
        extractedAccent = null;
      }
    }

    if (isVector || isAnimatedCandidate) {
      return {
        ...fallback,
        width: img.naturalWidth,
        height: img.naturalHeight,
        extractedAccent,
      };
    }

    const toBlob = (targetMime: string, quality?: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob((blob) => resolve(blob), targetMime, quality));

    const webpQuality = slotId === '2d_backdrop' ? 0.86 : slotId === '3d_texture' ? 0.88 : 0.9;
    const webpBlob = await toBlob('image/webp', webpQuality);
    const pngBlob = !webpBlob || (bounds.preserveCrispPixels && webpBlob.size > 0) ? await toBlob('image/png') : null;
    const bestBlob =
      webpBlob && pngBlob
        ? webpBlob.size <= pngBlob.size
          ? webpBlob
          : pngBlob
        : webpBlob ?? pngBlob;

    if (!bestBlob) {
      return { ...fallback, width: img.naturalWidth, height: img.naturalHeight, extractedAccent };
    }

    const shouldSwap = bounds.shouldResize || bestBlob.size < originalBytes * 0.94;
    if (!shouldSwap) {
      return { ...fallback, width: img.naturalWidth, height: img.naturalHeight, extractedAccent };
    }

    const ext = bestBlob.type === 'image/webp' ? 'webp' : 'png';
    const stem = file.name.replace(/\.[^.]+$/, '') || slotId;
    const nextFile = new File([bestBlob], `${stem}.${ext}`, { type: bestBlob.type, lastModified: Date.now() });
    return {
      file: nextFile,
      optimized: true,
      originalBytes,
      finalBytes: bestBlob.size,
      savedBytes: Math.max(0, originalBytes - bestBlob.size),
      width: bounds.width,
      height: bounds.height,
      extractedAccent,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function isValidStoredBinding(slotId: string, raw: unknown): raw is LiveSlotBinding {
  if (!VALID_LIVE_SLOT_IDS.has(slotId) || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return false;
  }
  const rec = raw as Record<string, unknown>;
  return (
    rec.slotId === slotId &&
    typeof rec.assetId === 'string' &&
    /^[A-Za-z0-9_-]{1,64}$/.test(rec.assetId) &&
    typeof rec.path === 'string' &&
    rec.path.length > 0 &&
    rec.path.length <= 180 &&
    typeof rec.mime === 'string' &&
    SAFE_SLOT_MIMES.has(rec.mime) &&
    typeof rec.bytes === 'number' &&
    Number.isFinite(rec.bytes) &&
    rec.bytes > 0 &&
    rec.bytes <= 32 * 1024 * 1024 &&
    typeof rec.checksum === 'string' &&
    rec.checksum.length <= 64 &&
    typeof rec.assignedAt === 'string' &&
    rec.assignedAt.length <= 64
  );
}

export const LIVE_BRIDGE_MAX_BYTES_ENTRIES = 32;
export const LIVE_BRIDGE_MAX_BYTES_TOTAL = 24 * 1024 * 1024;
export const LIVE_BRIDGE_MAX_IMAGE2D_ENTRIES = 24;
const LIVE_BRIDGE_MAX_IMAGE_DIM = 4096;

export interface LiveBridgeTierLimits {
  maxBytesEntries: number;
  maxBytesTotal: number;
  maxImageEntries: number;
  releaseEncodedImageBytesAfterDecode: boolean;
}

export function getLiveBridgeTierLimits(tier: AssetDeviceTier): LiveBridgeTierLimits {
  if (tier === 0) {
    return {
      maxBytesEntries: 12,
      maxBytesTotal: 4 * 1024 * 1024,
      maxImageEntries: 8,
      releaseEncodedImageBytesAfterDecode: true,
    };
  }
  if (tier === 1) {
    return {
      maxBytesEntries: 16,
      maxBytesTotal: 8 * 1024 * 1024,
      maxImageEntries: 12,
      releaseEncodedImageBytesAfterDecode: true,
    };
  }
  if (tier === 2) {
    return {
      maxBytesEntries: 24,
      maxBytesTotal: 16 * 1024 * 1024,
      maxImageEntries: 16,
      releaseEncodedImageBytesAfterDecode: false,
    };
  }
  return {
    maxBytesEntries: LIVE_BRIDGE_MAX_BYTES_ENTRIES,
    maxBytesTotal: LIVE_BRIDGE_MAX_BYTES_TOTAL,
    maxImageEntries: LIVE_BRIDGE_MAX_IMAGE2D_ENTRIES,
    releaseEncodedImageBytesAfterDecode: false,
  };
}

function toBlobPartBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes as Uint8Array<ArrayBuffer>;
  }
  return new Uint8Array(bytes);
}

export interface LiveBridgeTrimResult {
  evictedBytesEntries: number;
  bytesFreed: number;
  evictedImageEntries: number;
}

export class BoundedLiveAssetBridge {
  private bindings: Partial<Record<LiveGameplaySlotId, LiveSlotBinding>> = {};
  private readonly listeners = new Set<() => void>();
  private readonly bytesCache = new Map<string, Uint8Array>();
  private bytesCacheTotalBytes = 0;
  private readonly image2dCache = new Map<string, HTMLImageElement>();
  private readonly imageAccentCache = new Map<string, { primaryHex: string; secondaryHex: string }>();
  private readonly loadingImages = new Set<string>();
  private readonly inFlightBytes = new Map<
    string,
    Promise<{ bytes: Uint8Array; meta?: InspectedAssetMeta } | null>
  >();
  /** Epochs stop older asynchronous reads/decodes from overwriting a newer same-ID import. */
  private readonly assetBytesEpoch = new Map<string, number>();
  private readonly imageLoadEpoch = new Map<string, number>();
  private readonly unifiedRegistry = new Map<string, UnifiedAssetContract>();
  private hydrated = false;
  private activeTier: AssetDeviceTier;
  private maxBytesEntries: number;
  private maxBytesTotal: number;
  private maxImageEntries: number;
  private releaseEncodedImageBytesAfterDecode: boolean;

  constructor(
    maxBytesEntries?: number,
    maxBytesTotal?: number,
    maxImageEntries?: number,
    tier?: AssetDeviceTier,
  ) {
    this.activeTier = tier ?? detectDefaultAssetTier();
    const tierLimits = getLiveBridgeTierLimits(this.activeTier);
    this.maxBytesEntries = maxBytesEntries ?? tierLimits.maxBytesEntries;
    this.maxBytesTotal = maxBytesTotal ?? tierLimits.maxBytesTotal;
    this.maxImageEntries = maxImageEntries ?? tierLimits.maxImageEntries;
    this.releaseEncodedImageBytesAfterDecode = tierLimits.releaseEncodedImageBytesAfterDecode;
    this.loadBindingsFromStorage();
  }

  getTier(): AssetDeviceTier {
    return this.activeTier;
  }

  setTier(tier: AssetDeviceTier): LiveBridgeTrimResult {
    this.activeTier = tier;
    const limits = getLiveBridgeTierLimits(tier);
    this.maxBytesEntries = limits.maxBytesEntries;
    this.maxBytesTotal = limits.maxBytesTotal;
    this.maxImageEntries = limits.maxImageEntries;
    this.releaseEncodedImageBytesAfterDecode = limits.releaseEncodedImageBytesAfterDecode;
    return this.enforceCurrentLimits();
  }

  private enforceCurrentLimits(): LiveBridgeTrimResult {
    let evictedBytesEntries = 0;
    let bytesFreed = 0;
    let evictedImageEntries = 0;
    while (
      this.bytesCache.size > this.maxBytesEntries ||
      this.bytesCacheTotalBytes > this.maxBytesTotal
    ) {
      const oldestKey = this.bytesCache.keys().next().value;
      if (oldestKey === undefined) break;
      const freed = this.evictBytesEntry(oldestKey);
      evictedBytesEntries += 1;
      bytesFreed += freed;
    }
    while (this.image2dCache.size > this.maxImageEntries) {
      const oldestKey = this.image2dCache.keys().next().value;
      if (oldestKey === undefined) break;
      if (this.image2dCache.delete(oldestKey)) {
        evictedImageEntries += 1;
      }
    }
    return { evictedBytesEntries, bytesFreed, evictedImageEntries };
  }

  private collectBoundAssetIds(filter: 'all' | 'non2d' | '2d'): Set<string> {
    const ids = new Set<string>();
    for (const slotId of Object.keys(this.bindings) as LiveGameplaySlotId[]) {
      const binding = this.bindings[slotId];
      if (!binding) continue;
      const is2d = slotId.startsWith('2d_');
      if (filter === 'all' || (filter === '2d' && is2d) || (filter === 'non2d' && !is2d)) {
        ids.add(binding.assetId);
      }
    }
    return ids;
  }

  private evictBytesEntry(assetId: string): number {
    const existing = this.bytesCache.get(assetId);
    if (!existing) return 0;
    const freed = existing.byteLength;
    this.bytesCache.delete(assetId);
    this.bytesCacheTotalBytes = Math.max(0, this.bytesCacheTotalBytes - freed);
    return freed;
  }

  private invalidateAssetCachesForReplacement(assetId: string): void {
    this.assetBytesEpoch.set(assetId, (this.assetBytesEpoch.get(assetId) ?? 0) + 1);
    this.imageLoadEpoch.set(assetId, (this.imageLoadEpoch.get(assetId) ?? 0) + 1);
    this.loadingImages.delete(assetId);
    this.inFlightBytes.delete(assetId);
    this.image2dCache.delete(assetId);
    this.imageAccentCache.delete(assetId);
  }

  cacheBytes(assetId: string, bytes: Uint8Array): void {
    this.evictBytesEntry(assetId);
    if (bytes.byteLength > this.maxBytesTotal) return;
    while (
      this.bytesCache.size >= this.maxBytesEntries ||
      this.bytesCacheTotalBytes + bytes.byteLength > this.maxBytesTotal
    ) {
      const oldestKey = this.bytesCache.keys().next().value;
      if (oldestKey === undefined) break;
      this.evictBytesEntry(oldestKey);
    }
    this.bytesCache.set(assetId, bytes);
    this.bytesCacheTotalBytes += bytes.byteLength;
  }

  private cacheImage2d(assetId: string, img: HTMLImageElement): void {
    if (this.image2dCache.has(assetId)) {
      this.image2dCache.delete(assetId);
    }
    while (this.image2dCache.size >= this.maxImageEntries) {
      const oldestKey = this.image2dCache.keys().next().value;
      if (oldestKey === undefined) break;
      this.image2dCache.delete(oldestKey);
    }
    this.image2dCache.set(assetId, img);
  }

  getCacheStats(): {
    bytesEntries: number;
    bytesTotal: number;
    imageEntries: number;
  } {
    return {
      bytesEntries: this.bytesCache.size,
      bytesTotal: this.bytesCacheTotalBytes,
      imageEntries: this.image2dCache.size,
    };
  }

  getMemoryStats(): {
    tier: AssetDeviceTier;
    bytesEntries: number;
    bytesTotal: number;
    maxBytesEntries: number;
    maxBytesTotal: number;
    imageEntries: number;
    maxImageEntries: number;
    inFlightBytesCount: number;
    loadingImagesCount: number;
  } {
    return {
      tier: this.activeTier,
      bytesEntries: this.bytesCache.size,
      bytesTotal: this.bytesCacheTotalBytes,
      maxBytesEntries: this.maxBytesEntries,
      maxBytesTotal: this.maxBytesTotal,
      imageEntries: this.image2dCache.size,
      maxImageEntries: this.maxImageEntries,
      inFlightBytesCount: this.inFlightBytes.size,
      loadingImagesCount: this.loadingImages.size,
    };
  }

  /**
   * Trims cached encoded bytes and decoded 2D bitmaps in response to OS/visibility memory pressure.
   * Moderate keeps currently bound active assets while dropping stale/duplicate caches;
   * critical reclaims 100% of cached bridge RAM (slots re-hydrate lazily on next access).
   */
  trimMemoryCache(level: 'moderate' | 'critical' = 'moderate'): LiveBridgeTrimResult {
    if (level === 'critical') {
      const evictedBytesEntries = this.bytesCache.size;
      const bytesFreed = this.bytesCacheTotalBytes;
      const evictedImageEntries = this.image2dCache.size;
      this.bytesCache.clear();
      this.bytesCacheTotalBytes = 0;
      this.image2dCache.clear();
      this.unifiedRegistry.clear();
      return { evictedBytesEntries, bytesFreed, evictedImageEntries };
    }

    const activeNon2dIds = this.collectBoundAssetIds('non2d');
    const active2dIds = this.collectBoundAssetIds('2d');
    let evictedBytesEntries = 0;
    let bytesFreed = 0;
    let evictedImageEntries = 0;

    for (const assetId of [...this.bytesCache.keys()]) {
      if (activeNon2dIds.has(assetId)) continue;
      bytesFreed += this.evictBytesEntry(assetId);
      evictedBytesEntries += 1;
    }
    for (const assetId of [...this.image2dCache.keys()]) {
      if (active2dIds.has(assetId)) continue;
      if (this.image2dCache.delete(assetId)) {
        evictedImageEntries += 1;
      }
    }
    if (this.unifiedRegistry.size > 16) {
      const dropCount = this.unifiedRegistry.size - 16;
      let dropped = 0;
      for (const key of this.unifiedRegistry.keys()) {
        if (dropped >= dropCount) break;
        this.unifiedRegistry.delete(key);
        dropped += 1;
      }
    }
    return { evictedBytesEntries, bytesFreed, evictedImageEntries };
  }

  registerProceduralContract(
    input: Omit<UnifiedAssetContract, 'contractVersion' | 'passesMobileBudget'>
  ): UnifiedAssetContract {
    const contract = buildUnifiedAssetContract(input);
    const key = `${contract.slotId}:${contract.assetId}`;
    if (this.unifiedRegistry.has(key)) {
      this.unifiedRegistry.delete(key);
    }
    while (this.unifiedRegistry.size >= 32) {
      const oldest = this.unifiedRegistry.keys().next().value;
      if (oldest === undefined) break;
      this.unifiedRegistry.delete(oldest);
    }
    this.unifiedRegistry.set(key, contract);
    return contract;
  }

  getUnifiedContracts(): UnifiedAssetContract[] {
    const list: UnifiedAssetContract[] = [];
    for (const slotId of Object.keys(this.bindings) as LiveGameplaySlotId[]) {
      const b = this.bindings[slotId];
      if (!b) continue;
      list.push(
        buildUnifiedAssetContract({
          assetClass: SLOT_TO_UNIFIED_CLASS[slotId],
          assetId: b.assetId,
          slotId,
          mime: b.mime,
          bytes: b.bytes,
          checksum: b.checksum,
          width: b.width,
          height: b.height,
          triangleCount: b.triangleCount,
        })
      );
    }
    return list;
  }

  getUnifiedRegistry(): UnifiedAssetContract[] {
    const merged = new Map<string, UnifiedAssetContract>();
    for (const item of this.unifiedRegistry.values()) {
      merged.set(`${item.slotId}:${item.assetId}`, item);
    }
    for (const bound of this.getUnifiedContracts()) {
      merged.set(`${bound.slotId}:${bound.assetId}`, bound);
    }
    return [...merged.values()];
  }

  setImageAccent(assetId: string, accent: { primaryHex: string; secondaryHex: string } | null): void {
    if (!accent) {
      this.imageAccentCache.delete(assetId);
      return;
    }
    if (/^#[0-9a-fA-F]{6}$/.test(accent.primaryHex) && /^#[0-9a-fA-F]{6}$/.test(accent.secondaryHex)) {
      this.imageAccentCache.set(assetId, {
        primaryHex: accent.primaryHex.toLowerCase(),
        secondaryHex: accent.secondaryHex.toLowerCase(),
      });
    }
  }

  getLiveHudAccent(): string | null {
    const binding = this.bindings.ui_hud;
    if (!binding) return null;
    if (binding.mime.startsWith('image/')) {
      return this.imageAccentCache.get(binding.assetId)?.primaryHex ?? null;
    }
    const raw = this.bytesCache.get(binding.assetId);
    if (!raw || binding.mime !== 'application/json') return null;
    try {
      const parsed = JSON.parse(new TextDecoder().decode(raw)) as { accentHex?: unknown };
      if (typeof parsed.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentHex)) {
        return parsed.accentHex.toLowerCase();
      }
    } catch {
      return null;
    }
    return null;
  }

  getLiveVfxConfig(): { primaryHex: string; secondaryHex: string; maxParticles: number } | null {
    const binding = this.bindings.vfx_effect;
    if (!binding) return null;
    if (binding.mime.startsWith('image/')) {
      const cached = this.imageAccentCache.get(binding.assetId);
      if (!cached) return null;
      return {
        primaryHex: cached.primaryHex,
        secondaryHex: cached.secondaryHex,
        maxParticles: this.activeTier === 0 ? 18 : 32,
      };
    }
    const raw = this.bytesCache.get(binding.assetId);
    if (!raw || binding.mime !== 'application/json') return null;
    try {
      const parsed = JSON.parse(new TextDecoder().decode(raw)) as {
        primaryHex?: unknown;
        secondaryHex?: unknown;
        maxParticles?: unknown;
      };
      const primaryHex =
        typeof parsed.primaryHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.primaryHex)
          ? parsed.primaryHex.toLowerCase()
          : '#f59e0b';
      const secondaryHex =
        typeof parsed.secondaryHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.secondaryHex)
          ? parsed.secondaryHex.toLowerCase()
          : '#22d3ee';
      const maxParticles =
        typeof parsed.maxParticles === 'number' && Number.isFinite(parsed.maxParticles)
          ? Math.max(1, Math.min(64, Math.floor(parsed.maxParticles)))
          : 24;
      return { primaryHex, secondaryHex, maxParticles };
    } catch {
      return null;
    }
  }

  clearMemoryCache(): void {
    this.bytesCache.clear();
    this.bytesCacheTotalBytes = 0;
    this.image2dCache.clear();
    this.imageAccentCache.clear();
    this.unifiedRegistry.clear();
  }

  private loadBindingsFromStorage(): void {
    const saved = safeJsonStorageRead<Record<string, unknown>>(SLOT_STORAGE_KEY);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return;
    const next: Partial<Record<LiveGameplaySlotId, LiveSlotBinding>> = {};
    for (const key of Object.keys(saved)) {
      const candidate = saved[key];
      if (!isValidStoredBinding(key, candidate)) continue;
      next[key as LiveGameplaySlotId] = {
        slotId: candidate.slotId,
        assetId: candidate.assetId,
        path: candidate.path,
        mime: candidate.mime,
        bytes: candidate.bytes,
        checksum: candidate.checksum,
        ...(typeof candidate.width === 'number' && Number.isFinite(candidate.width) ? { width: candidate.width } : {}),
        ...(typeof candidate.height === 'number' && Number.isFinite(candidate.height) ? { height: candidate.height } : {}),
        ...(typeof candidate.triangleCount === 'number' && Number.isFinite(candidate.triangleCount)
          ? { triangleCount: candidate.triangleCount }
          : {}),
        ...((key === '2d_hero' || key === '2d_enemy' || key === '2d_companion') &&
          (candidate.mime === 'image/png' || candidate.mime === 'image/webp') &&
          validateLiveDirectionalSpriteSheet(candidate.directionalSpriteSheet, candidate.width, candidate.height)
          ? { directionalSpriteSheet: candidate.directionalSpriteSheet }
          : {}),
        assignedAt: candidate.assignedAt,
      };
    }
    this.bindings = next;
  }

  private persistBindings(): { ok: boolean; reason?: string } {
    const result = safeJsonStorageWrite(SLOT_STORAGE_KEY, this.bindings);
    return result.ok ? { ok: true } : { ok: false, reason: result.reason };
  }

  private notify(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        // isolate subscriber errors
      }
    }
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    if (!this.hydrated) {
      this.hydrated = true;
      void this.hydrateBoundImages();
    }
    return () => {
      this.listeners.delete(cb);
    };
  }

  private async hydrateBoundImages(): Promise<void> {
    const slots: Array<LiveGameplaySlotId> = [
      '2d_hero',
      '2d_enemy',
      '2d_companion',
      '2d_backdrop',
      'ui_hud',
      'vfx_effect',
    ];
    for (const s of slots) {
      const b = this.bindings[s];
      if (b && b.mime.startsWith('image/')) {
        await this.ensureImageLoaded(b.assetId, b.mime);
      }
    }
  }

  getBindings(): Partial<Record<LiveGameplaySlotId, LiveSlotBinding>> {
    return { ...this.bindings };
  }

  getBinding(slotId: LiveGameplaySlotId): LiveSlotBinding | null {
    return this.bindings[slotId] ?? null;
  }

  /**
   * Restores project-scoped gameplay bindings only after every referenced Vault asset
   * has been re-read and its metadata/checksum contract has been revalidated. The
   * current binding set is not mutated unless the entire candidate set is valid.
   */
  async restoreBindings(
    candidate: unknown,
  ): Promise<{ ok: true; error?: undefined } | { ok: false; error: string }> {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      return { ok: false, error: 'PROJECT_ASSET_BINDINGS_INVALID' };
    }

    const entries = Object.entries(candidate as Record<string, unknown>);
    if (entries.length > LIVE_GAMEPLAY_SLOTS.length) {
      return { ok: false, error: 'PROJECT_ASSET_BINDINGS_LIMIT_EXCEEDED' };
    }

    const next: Partial<Record<LiveGameplaySlotId, LiveSlotBinding>> = {};
    const verified: Array<{ assetId: string; bytes: Uint8Array; mime: string }> = [];

    for (const [rawSlotId, rawBinding] of entries) {
      if (!isValidStoredBinding(rawSlotId, rawBinding)) {
        return { ok: false, error: 'PROJECT_ASSET_BINDING_INVALID:' + rawSlotId };
      }
      const slotId = rawSlotId as LiveGameplaySlotId;
      const binding = rawBinding;
      const safePath = sanitizeAssetPath(binding.path);
      if (!safePath.valid || safePath.normalized !== binding.path) {
        return { ok: false, error: 'PROJECT_ASSET_PATH_INVALID:' + binding.assetId };
      }

      const loaded = await this.ensureBytes(binding.assetId);
      if (!loaded || !(loaded.bytes instanceof Uint8Array)) {
        return { ok: false, error: 'PROJECT_ASSET_BYTES_MISSING:' + binding.assetId };
      }
      const bytes = loaded.bytes;
      const storedMeta = loaded.meta;
      if (bytes.byteLength !== binding.bytes || (storedMeta && (
        storedMeta.id !== binding.assetId ||
        storedMeta.path !== binding.path ||
        storedMeta.mime !== binding.mime ||
        storedMeta.bytes !== binding.bytes ||
        storedMeta.checksum !== binding.checksum
      ))) {
        return { ok: false, error: 'PROJECT_ASSET_METADATA_MISMATCH:' + binding.assetId };
      }

      const filename = binding.path.slice(binding.path.lastIndexOf('/') + 1);
      const inspected = inspectAssetBytes(bytes, filename);
      if (!inspected.ok ||
          inspected.asset.id !== binding.assetId ||
          inspected.asset.mime !== binding.mime ||
          inspected.asset.bytes !== binding.bytes ||
          inspected.asset.checksum !== binding.checksum ||
          (binding.width !== undefined && inspected.asset.width !== binding.width) ||
          (binding.height !== undefined && inspected.asset.height !== binding.height)) {
        return { ok: false, error: 'PROJECT_ASSET_INTEGRITY_FAILED:' + binding.assetId };
      }
      if (!isAssetCompatibleWithSlot(inspected.asset, slotId)) {
        return { ok: false, error: 'PROJECT_ASSET_SLOT_MISMATCH:' + slotId };
      }

      let triangleCount: number | undefined;
      if (inspected.asset.kind === 'model') {
        const preflight = preflightGltf(bytes);
        if (!preflight.ok) {
          return { ok: false, error: 'PROJECT_ASSET_GLTF_INVALID:' + (preflight.issues[0]?.code ?? 'UNKNOWN') };
        }
        triangleCount = preflight.stats.estimatedTriangles;
        if (binding.triangleCount !== undefined && binding.triangleCount !== triangleCount) {
          return { ok: false, error: 'PROJECT_ASSET_TRIANGLE_COUNT_MISMATCH:' + binding.assetId };
        }
      }

      if (binding.directionalSpriteSheet !== undefined &&
          (!(slotId === '2d_hero' || slotId === '2d_enemy' || slotId === '2d_companion') ||
           (binding.mime !== 'image/png' && binding.mime !== 'image/webp') ||
           !validateLiveDirectionalSpriteSheet(binding.directionalSpriteSheet, inspected.asset.width, inspected.asset.height))) {
        return { ok: false, error: 'PROJECT_ASSET_DIRECTIONAL_SHEET_INVALID:' + slotId };
      }

      const unified = buildUnifiedAssetContract({
        assetClass: SLOT_TO_UNIFIED_CLASS[slotId],
        assetId: inspected.asset.id,
        slotId,
        mime: inspected.asset.mime,
        bytes: inspected.asset.bytes,
        checksum: inspected.asset.checksum,
        width: inspected.asset.width,
        height: inspected.asset.height,
        ...(typeof triangleCount === 'number' ? { triangleCount } : {}),
      });
      if (!unified.passesMobileBudget) {
        return { ok: false, error: 'PROJECT_ASSET_MOBILE_BUDGET_EXCEEDED:' + slotId };
      }

      next[slotId] = {
        slotId,
        assetId: binding.assetId,
        path: binding.path,
        mime: binding.mime,
        bytes: binding.bytes,
        checksum: binding.checksum,
        ...(typeof inspected.asset.width === 'number' ? { width: inspected.asset.width } : {}),
        ...(typeof inspected.asset.height === 'number' ? { height: inspected.asset.height } : {}),
        ...(typeof triangleCount === 'number' ? { triangleCount } : {}),
        ...(binding.directionalSpriteSheet ? { directionalSpriteSheet: binding.directionalSpriteSheet } : {}),
        assignedAt: binding.assignedAt,
      };
      if (!verified.some((item) => item.assetId === binding.assetId)) {
        verified.push({ assetId: binding.assetId, bytes, mime: binding.mime });
      }
    }

    // Decode images before publishing the new binding set where a browser DOM exists.
    if (typeof document !== 'undefined') {
      for (const item of verified) {
        const belongsTo2dSlot = Object.values(next).some((binding) =>
          binding?.assetId === item.assetId && binding.slotId.startsWith('2d_'));
        if (belongsTo2dSlot) {
          this.cacheBytes(item.assetId, item.bytes);
          const image = await this.ensureImageLoaded(item.assetId, item.mime);
          if (!image) return { ok: false, error: 'PROJECT_ASSET_IMAGE_DECODE_FAILED:' + item.assetId };
        }
      }
    }

    const previous = this.bindings;
    this.bindings = next;
    // Node-based conformance tests do not have durable browser storage; the
    // browser path remains fail-closed and rolls back if local persistence fails.
    const persisted = typeof window === 'undefined' ? { ok: true } : this.persistBindings();
    if (!persisted.ok) {
      this.bindings = previous;
      return { ok: false, error: 'PROJECT_ASSET_BINDINGS_PERSIST_FAILED:' + (persisted.reason ?? 'UNKNOWN') };
    }
    this.notify();
    return { ok: true };
  }


  private async ensureBytes(assetId: string): Promise<{ bytes: Uint8Array; meta?: InspectedAssetMeta } | null> {
    const cached = this.bytesCache.get(assetId);
    if (cached) {
      this.bytesCache.delete(assetId);
      this.bytesCache.set(assetId, cached);
      return { bytes: cached };
    }
    const existingFlight = this.inFlightBytes.get(assetId);
    if (existingFlight) {
      return existingFlight;
    }

    const readEpoch = this.assetBytesEpoch.get(assetId) ?? 0;
    const flight: Promise<{ bytes: Uint8Array; meta?: InspectedAssetMeta } | null> = (async () => {
      const entry = await localAssetVault.getEntry(assetId);
      if (readEpoch !== (this.assetBytesEpoch.get(assetId) ?? 0)) {
        const newest = this.bytesCache.get(assetId);
        return newest ? { bytes: newest } : null;
      }
      if (entry && entry.bytesData instanceof Uint8Array) {
        this.cacheBytes(assetId, entry.bytesData);
        return { bytes: entry.bytesData, meta: entry };
      }
      if (isAssetRegistryAvailable()) {
        const boundPath = Object.values(this.bindings).find((b) => b?.assetId === assetId)?.path;
        const candidateId = boundPath || assetId;
        try {
          const regBytes = await getRegisteredAssetBytes(candidateId);
          if (readEpoch !== (this.assetBytesEpoch.get(assetId) ?? 0)) {
            const newest = this.bytesCache.get(assetId);
            return newest ? { bytes: newest } : null;
          }
          if (regBytes) {
            this.cacheBytes(assetId, regBytes);
            return { bytes: regBytes };
          }
        } catch {
          // ignore IndexedDB read errors cleanly
        }
      }
      return null;
    })();

    this.inFlightBytes.set(assetId, flight);
    const clearFlight = () => {
      if (this.inFlightBytes.get(assetId) === flight) {
        this.inFlightBytes.delete(assetId);
      }
    };
    flight.then(clearFlight, clearFlight);
    return flight;
  }

  private async ensureImageLoaded(assetId: string, mime: string): Promise<HTMLImageElement | null> {
    const existing = this.image2dCache.get(assetId);
    if (existing && existing.complete && existing.naturalWidth > 0) return existing;
    if (typeof document === 'undefined' || typeof URL === 'undefined') return null;
    if (this.loadingImages.has(assetId)) return null;
    const loadEpoch = this.imageLoadEpoch.get(assetId) ?? 0;
    this.loadingImages.add(assetId);

    try {
      const loaded = await this.ensureBytes(assetId);
      if (!loaded || loadEpoch !== (this.imageLoadEpoch.get(assetId) ?? 0)) return null;
      const safeMime = SAFE_SLOT_MIMES.has(mime) && mime.startsWith('image/') ? mime : 'image/png';
      const blob = new Blob([toBlobPartBytes(loaded.bytes)], { type: safeMime });
      const url = URL.createObjectURL(blob);
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        const settle = (value: HTMLImageElement | null) => {
          el.onload = null;
          el.onerror = null;
          URL.revokeObjectURL(url);
          resolve(value);
        };
        el.onload = () => {
          if (
            el.naturalWidth < 1 ||
            el.naturalHeight < 1 ||
            el.naturalWidth > LIVE_BRIDGE_MAX_IMAGE_DIM ||
            el.naturalHeight > LIVE_BRIDGE_MAX_IMAGE_DIM
          ) {
            settle(null);
            return;
          }
          settle(el);
        };
        el.onerror = () => settle(null);
        el.src = url;
      });
      if (img && loadEpoch === (this.imageLoadEpoch.get(assetId) ?? 0)) {
        this.cacheImage2d(assetId, img);
        // Extract palette automatically when an image is bound to HUD or VFX slots.
        if (
          !this.imageAccentCache.has(assetId) &&
          (this.bindings.ui_hud?.assetId === assetId || this.bindings.vfx_effect?.assetId === assetId) &&
          typeof document !== 'undefined'
        ) {
          try {
            const pCanvas = document.createElement('canvas');
            pCanvas.width = Math.min(64, img.naturalWidth);
            pCanvas.height = Math.min(64, img.naturalHeight);
            const pCtx = pCanvas.getContext('2d');
            if (pCtx) {
              pCtx.drawImage(img, 0, 0, pCanvas.width, pCanvas.height);
              const accent = extractAccentPaletteFromRgba(
                pCtx.getImageData(0, 0, pCanvas.width, pCanvas.height).data,
                pCanvas.width,
                pCanvas.height,
              );
              if (accent) this.setImageAccent(assetId, accent);
            }
          } catch {
            // ignore tainted/restricted canvas reads
          }
        }
        // On low-memory Android tiers, drop raw encoded image bytes once decoded into Canvas bitmap
        // unless another non-2D slot (e.g. 3D texture) still shares this assetId.
        if (
          this.releaseEncodedImageBytesAfterDecode &&
          !this.collectBoundAssetIds('non2d').has(assetId)
        ) {
          this.evictBytesEntry(assetId);
        }
        this.notify();
        return img;
      }
      return null;
    } finally {
      if (loadEpoch === (this.imageLoadEpoch.get(assetId) ?? 0)) {
        this.loadingImages.delete(assetId);
      }
    }
  }

  /**
   * Synchronous image getter for 60fps Canvas2D gameplay loops. Lazily triggers hydration if uncached.
   */
  getLive2DImage(slotId: '2d_hero' | '2d_enemy' | '2d_companion' | '2d_backdrop'): HTMLImageElement | null {
    const binding = this.bindings[slotId];
    if (!binding) return null;
    const cached = this.image2dCache.get(binding.assetId);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      return cached;
    }
    void this.ensureImageLoaded(binding.assetId, binding.mime);
    return null;
  }

  /**
   * Resolves the active directional sprite atlas frame rectangle for a 2D gameplay slot.
   * Returns null when no valid directional sprite sheet is bound to the slot.
   */
  resolveSlotDirectionalFrame(
    slotId: '2d_hero' | '2d_enemy' | '2d_companion',
    velocityX: number,
    velocityY: number,
    facing: number,
    elapsedMs: number,
    animationKey: LiveDirectionalAnimationKey = 'idle',
  ): LiveDirectionalSpriteFrameRect | null {
    const sheet = this.bindings[slotId]?.directionalSpriteSheet;
    if (!sheet) return null;
    return resolveLiveDirectionalSpriteFrame(
      sheet,
      velocityX,
      velocityY,
      facing,
      elapsedMs,
      animationKey,
    );
  }

  async getSlotBytes(
    slotId: LiveGameplaySlotId
  ): Promise<{ binding: LiveSlotBinding; bytes: Uint8Array } | null> {
    const binding = this.bindings[slotId];
    if (!binding) return null;
    const data = await this.ensureBytes(binding.assetId);
    if (!data) return null;
    return { binding, bytes: data.bytes };
  }

  async importAndBindFile(
    file: File,
    targetSlot: LiveGameplaySlotId | 'auto' | 'none' = 'auto',
    options?: { companions?: ReadonlyMap<string, Uint8Array> }
  ): Promise<
    | {
        ok: true;
        asset: InspectedAssetMeta;
        bytes: Uint8Array;
        slotApplied: LiveGameplaySlotId | null;
        triangleCount?: number;
      }
    | { ok: false; error: string }
  > {
    const inspected = await inspectAssetFile(file);
    if (!inspected.ok) return inspected;

    let triangleCount: number | undefined;
    let assetMeta = inspected.asset;
    let runtimeBytes = inspected.bytes;
    if (inspected.asset.kind === 'model') {
      if (inspected.asset.mime === 'model/obj') {
        try {
          runtimeBytes = convertObjToGlb(inspected.bytes, file.name, { companions: options?.companions });
          const normalized = inspectAssetBytes(runtimeBytes, `${inspected.asset.id}.glb`);
          if (!normalized.ok) return { ok: false, error: normalized.error };
          assetMeta = normalized.asset;
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : 'OBJ_CONVERSION_FAILED' };
        }
      } else if (inspected.asset.mime === 'model/gltf+json') {
        const resolved = resolveGltfWithCompanions(file.name, inspected.bytes, options?.companions ?? new Map());
        if (!resolved.ok) {
          return { ok: false, error: resolved.error };
        }
        runtimeBytes = resolved.bundledBytes;
        triangleCount = resolved.preflight.stats.estimatedTriangles;
      }
      const preflight = preflightGltf(runtimeBytes);
      if (!preflight.ok) {
        const issue = preflight.issues[0];
        return { ok: false, error: issue ? `${issue.code}: ${issue.message}` : 'INVALID_GLTF_MODEL' };
      }
      triangleCount = preflight.stats.estimatedTriangles;
    }

    let resolvedSlot: LiveGameplaySlotId | null = null;
    if (targetSlot === 'auto') {
      resolvedSlot = suggestGameplaySlot(assetMeta);
    } else if (targetSlot !== 'none') {
      if (!isAssetCompatibleWithSlot(assetMeta, targetSlot)) {
        return { ok: false, error: `INCOMPATIBLE_SLOT_${targetSlot.toUpperCase()}` };
      }
      resolvedSlot = targetSlot;
    }

    if (assetMeta.kind === 'data') {
      try {
        const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(runtimeBytes));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return { ok: false, error: 'INVALID_JSON_OBJECT_SPEC' };
        }
        const rec = parsed as Record<string, unknown>;
        if (resolvedSlot === 'vfx_effect' && typeof rec.maxParticles === 'number') {
          if (!Number.isFinite(rec.maxParticles) || rec.maxParticles < 1 || rec.maxParticles > 64) {
            return { ok: false, error: 'VFX_PARTICLE_CAP_EXCEEDED' };
          }
        }
        if (resolvedSlot === '3d_humanoid' && typeof rec.triangleCount === 'number') {
          if (!Number.isFinite(rec.triangleCount) || rec.triangleCount < 1 || rec.triangleCount > 44_000) {
            return { ok: false, error: 'HUMANOID_TRIANGLE_BUDGET_EXCEEDED' };
          }
          triangleCount = Math.floor(rec.triangleCount);
        }
      } catch {
        return { ok: false, error: 'INVALID_JSON_ASSET_ENCODING' };
      }
    }

    if (assetMeta.kind === 'image') this.invalidateAssetCachesForReplacement(assetMeta.id);
    this.cacheBytes(assetMeta.id, runtimeBytes);
    await localAssetVault.put(assetMeta, runtimeBytes, false);

    // Mirror into IndexedDB AssetRegistry when available so studio/runtime share one registry
    if (isAssetRegistryAvailable()) {
      const category: AssetRegistryCategory =
        assetMeta.kind === 'model'
          ? '3D'
          : assetMeta.kind === 'image' || assetMeta.kind === 'texture'
            ? 'Image'
            : assetMeta.kind === 'audio'
              ? 'Audio'
              : 'Other';
      const safePath = (assetMeta.path || `studio/${assetMeta.id}`).replace(/^\/+/, '');
      void saveRegisteredAssets([
        {
          path: safePath,
          category,
          mime: assetMeta.mime,
          size: runtimeBytes.byteLength,
          bytes: runtimeBytes,
        },
      ]).catch(() => undefined);
    }

    // Mirror into MPAK7 cache so mobile pool stats stay accurate
    if (assetMeta.kind === 'image' || assetMeta.kind === 'texture') {
      mpak7AssetCache.put(
        `vault/${assetMeta.id}`,
        assetMeta.kind === 'texture' ? 'texture' : 'sprite',
        runtimeBytes.subarray(0, Math.min(runtimeBytes.byteLength, 32768)),
        {
          width: assetMeta.width ?? 128,
          height: assetMeta.height ?? 128,
          declaredSizeBytes: assetMeta.bytes,
        }
      );
    } else if (assetMeta.kind === 'audio') {
      mpak7AssetCache.put(
        `vault/${assetMeta.id}`,
        'audio_pcm',
        inspected.bytes.subarray(0, Math.min(inspected.bytes.byteLength, 32768)),
        { declaredSizeBytes: inspected.asset.bytes }
      );
    }

    if (resolvedSlot) {
      const unified = buildUnifiedAssetContract({
        assetClass: SLOT_TO_UNIFIED_CLASS[resolvedSlot],
        assetId: assetMeta.id,
        slotId: resolvedSlot,
        mime: assetMeta.mime,
        bytes: assetMeta.bytes,
        checksum: assetMeta.checksum,
        width: assetMeta.width,
        height: assetMeta.height,
        triangleCount,
      });
      if (!unified.passesMobileBudget) {
        return { ok: false, error: 'UNIFIED_MOBILE_BUDGET_EXCEEDED' };
      }
      this.bindings[resolvedSlot] = {
        slotId: resolvedSlot,
        assetId: assetMeta.id,
        path: assetMeta.path,
        mime: assetMeta.mime,
        bytes: assetMeta.bytes,
        checksum: assetMeta.checksum,
        width: assetMeta.width,
        height: assetMeta.height,
        ...(typeof triangleCount === 'number' ? { triangleCount } : {}),

        assignedAt: new Date().toISOString(),
      };
      this.persistBindings();
      if (resolvedSlot.startsWith('2d_')) {
        await this.ensureImageLoaded(assetMeta.id, assetMeta.mime);
      }
      this.notify();
    }

    return {
      ok: true,
      asset: assetMeta,
      bytes: runtimeBytes,
      slotApplied: resolvedSlot,
      triangleCount,
    };
  }

  /**
   * Registers raw validated bytes (from Image Studio, Cutouts, Auto-Animator, or Video Export)
   * directly into localAssetVault, AssetRegistry, MPAK7 cache, and optional LiveGameplaySlot.
   */
  async importBytesAndBind(input: {
    bytes: Uint8Array;
    fileName: string;
    targetSlot?: LiveGameplaySlotId | 'auto' | 'none';
    directionalSpriteSheet?: LiveDirectionalSpriteSheet;
  }): Promise<
    | {
        ok: true;
        asset: InspectedAssetMeta;
        bytes: Uint8Array;
        slotApplied: LiveGameplaySlotId | null;
      }
    | { ok: false; error: string }
  > {
    const inspected = inspectAssetBytes(input.bytes, input.fileName);
    if (!inspected.ok) return inspected;

    const assetMeta = inspected.asset;
    const runtimeBytes = input.bytes.slice();
    const targetSlot = input.targetSlot ?? 'auto';
    let resolvedSlot: LiveGameplaySlotId | null = null;
    if (targetSlot === 'auto') {
      resolvedSlot = suggestGameplaySlot(assetMeta);
    } else if (targetSlot !== 'none') {
      if (!isAssetCompatibleWithSlot(assetMeta, targetSlot)) {
        return { ok: false, error: `INCOMPATIBLE_SLOT_${targetSlot.toUpperCase()}` };
      }
      resolvedSlot = targetSlot;
    }
    if (input.directionalSpriteSheet !== undefined) {
      const isSpriteSlot = resolvedSlot === '2d_hero' || resolvedSlot === '2d_enemy' || resolvedSlot === '2d_companion';
      if (!isSpriteSlot || assetMeta.kind !== 'image' ||
          (assetMeta.mime !== 'image/png' && assetMeta.mime !== 'image/webp') ||
          !validateLiveDirectionalSpriteSheet(input.directionalSpriteSheet, assetMeta.width, assetMeta.height)) {
        return { ok: false, error: 'DIRECTIONAL_SPRITE_SHEET_CONTRACT_INVALID' };
      }
      if (runtimeBytes.byteLength > UNIFIED_ASSET_BYTE_CEILINGS.sprite) {
        return { ok: false, error: 'DIRECTIONAL_SPRITE_SHEET_EXCEEDS_MOBILE_BYTE_BUDGET' };
      }
    }

    if (assetMeta.kind === 'image') this.invalidateAssetCachesForReplacement(assetMeta.id);
    this.cacheBytes(assetMeta.id, runtimeBytes);
    const vaultWrite = await localAssetVault.put(assetMeta, runtimeBytes, false);
    if (input.directionalSpriteSheet && !vaultWrite.ok) {
      this.evictBytesEntry(assetMeta.id);
      return { ok: false, error: 'DIRECTIONAL_SPRITE_ATLAS_PERSIST_FAILED:' + (vaultWrite.error ?? 'UNKNOWN') };
    }

    if (isAssetRegistryAvailable()) {
      const category: AssetRegistryCategory =
        assetMeta.kind === 'model'
          ? '3D'
          : assetMeta.kind === 'image' || assetMeta.kind === 'texture'
            ? 'Image'
            : assetMeta.kind === 'audio'
              ? 'Audio'
              : 'Other';
      const safePath = (assetMeta.path || `studio/${assetMeta.id}`).replace(/^\/+/, '');
      await saveRegisteredAssets([
        {
          path: safePath,
          category,
          mime: assetMeta.mime,
          size: runtimeBytes.byteLength,
          bytes: runtimeBytes,
        },
      ]).catch(() => undefined);
    }

    if (assetMeta.kind === 'image' || assetMeta.kind === 'texture') {
      mpak7AssetCache.put(
        `vault/${assetMeta.id}`,
        assetMeta.kind === 'texture' ? 'texture' : 'sprite',
        runtimeBytes.subarray(0, Math.min(runtimeBytes.byteLength, 32768)),
        {
          width: assetMeta.width ?? 128,
          height: assetMeta.height ?? 128,
          declaredSizeBytes: assetMeta.bytes,
        }
      );
    }

    if (resolvedSlot) {
      const unified = buildUnifiedAssetContract({
        assetClass: SLOT_TO_UNIFIED_CLASS[resolvedSlot],
        assetId: assetMeta.id,
        slotId: resolvedSlot,
        mime: assetMeta.mime,
        bytes: assetMeta.bytes,
        checksum: assetMeta.checksum,
        width: assetMeta.width,
        height: assetMeta.height,
      });
      if (!unified.passesMobileBudget) {
        return { ok: false, error: 'UNIFIED_MOBILE_BUDGET_EXCEEDED' };
      }
      this.bindings[resolvedSlot] = {
        slotId: resolvedSlot,
        assetId: assetMeta.id,
        path: assetMeta.path,
        mime: assetMeta.mime,
        bytes: assetMeta.bytes,
        checksum: assetMeta.checksum,
        width: assetMeta.width,
        height: assetMeta.height,
        ...(input.directionalSpriteSheet ? { directionalSpriteSheet: input.directionalSpriteSheet } : {}),
        assignedAt: new Date().toISOString(),
      };
      this.persistBindings();
      if (resolvedSlot.startsWith('2d_')) {
        await this.ensureImageLoaded(assetMeta.id, assetMeta.mime);
      }
      this.notify();
    }

    return {
      ok: true,
      asset: assetMeta,
      bytes: runtimeBytes,
      slotApplied: resolvedSlot,
    };
  }

  async assignVaultAssetToSlot(
    assetId: string,
    slotId: LiveGameplaySlotId
  ): Promise<{ ok: boolean; error?: string }> {
    const entry = await localAssetVault.getEntry(assetId);
    if (!entry) return { ok: false, error: 'ASSET_NOT_FOUND_IN_VAULT' };
    if (!isAssetCompatibleWithSlot(entry, slotId)) {
      return { ok: false, error: `INCOMPATIBLE_ASSET_FOR_${slotId.toUpperCase()}` };
    }
    this.cacheBytes(entry.id, entry.bytesData);

    let triangleCount: number | undefined;
    if (entry.kind === 'model') {
      const preflight = preflightGltf(entry.bytesData);
      if (!preflight.ok) {
        return { ok: false, error: preflight.issues[0]?.code || 'INVALID_GLTF_MODEL' };
      }
      triangleCount = preflight.stats.estimatedTriangles;
    }

    this.bindings[slotId] = {
      slotId,
      assetId: entry.id,
      path: entry.path,
      mime: entry.mime,
      bytes: entry.bytes,
      checksum: entry.checksum,
      width: entry.width,
      height: entry.height,
      ...(typeof triangleCount === 'number' ? { triangleCount } : {}),
      assignedAt: new Date().toISOString(),
    };
    this.persistBindings();
    if (slotId.startsWith('2d_')) {
      await this.ensureImageLoaded(entry.id, entry.mime);
    }
    this.notify();
    return { ok: true };
  }

  clearSlot(slotId: LiveGameplaySlotId): void {
    if (!this.bindings[slotId]) return;
    delete this.bindings[slotId];
    this.persistBindings();
    this.notify();
  }

  async deleteAsset(assetId: string): Promise<boolean> {
    let changed = false;
    for (const slotKey of Object.keys(this.bindings) as LiveGameplaySlotId[]) {
      if (this.bindings[slotKey]?.assetId === assetId) {
        delete this.bindings[slotKey];
        changed = true;
      }
    }
    this.evictBytesEntry(assetId);
    this.image2dCache.delete(assetId);
    this.imageAccentCache.delete(assetId);
    mpak7AssetCache.delete(`vault/${assetId}`);
    const deleted = await localAssetVault.delete(assetId);
    if (changed) {
      this.persistBindings();
      this.notify();
    }
    return deleted;
  }

  async createPreviewBlobUrl(assetId: string, mime: string): Promise<string | null> {
    if (typeof URL === 'undefined') return null;
    const loaded = await this.ensureBytes(assetId);
    if (!loaded) return null;
    const safeMime = SAFE_SLOT_MIMES.has(mime) ? mime : 'application/octet-stream';
    return URL.createObjectURL(new Blob([new Uint8Array(loaded.bytes)], { type: safeMime }));
  }
}

export const liveAssetBridge = new BoundedLiveAssetBridge();

assetManager.registerMemoryPressureTrimHook((level) => {
  const result = liveAssetBridge.trimMemoryCache(level);
  return {
    bytesFreed: result.bytesFreed,
    evictedEntries: result.evictedBytesEntries + result.evictedImageEntries,
  };
});

/**
 * Synchronizes custom uploaded BGM/SFX slots with an active MungilAudioBus
 * and returns a clean unsubscribe/cancellation function.
 */
export function attachLiveAudioSlots(bus: MungilAudioBus): () => void {
  let active = true;
  let lastBgmChk = '';
  let lastSfxChk = '';

  const syncLiveAudio = async () => {
    if (!active) return;
    const bgmData = await liveAssetBridge.getSlotBytes('audio_bgm');
    if (!active) return;
    const bChk = bgmData?.binding.checksum ?? '';
    if (bChk !== lastBgmChk) {
      lastBgmChk = bChk;
      await bus.setCustomBgmFromBytes(bgmData ? bgmData.bytes : null, bgmData?.binding.mime);
    }
    const sfxData = await liveAssetBridge.getSlotBytes('audio_sfx');
    if (!active) return;
    const sChk = sfxData?.binding.checksum ?? '';
    if (sChk !== lastSfxChk) {
      lastSfxChk = sChk;
      await bus.setCustomSfxFromBytes(sfxData ? sfxData.bytes : null, sfxData?.binding.mime);
    }
  };

  void syncLiveAudio();
  const unsub = liveAssetBridge.subscribe(() => {
    void syncLiveAudio();
  });

  return () => {
    active = false;
    unsub();
  };
}
