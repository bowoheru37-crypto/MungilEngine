/**
 * MungilLang Image-to-Game-Asset Compiler (PNG / WEBP / SVG -> Ready-to-Use Game Assets)
 *
 * Transforms validated PNG, WEBP, and sanitized SVG binaries into runtime-ready
 * Character, NPC, Prop, HUD, Background, Tile, or Sprite packages complete with:
 * - Magic-byte + SVG XSS validation (`inspectAssetBytes`)
 * - Tier-0..4 dimension & memory budget clamping (`assetManager`)
 * - Bounded SpriteAtlas shelf packing (`buildSpriteAtlas`)
 * - Universal Movement State FSM animation clips (`UNIVERSAL_STATE_TABLE`)
 * - Compiled & VM-verified MungilLang (`.mg`) controller bytecode (`compileAndRunMungilSource`)
 * - Canonical `UnifiedAssetContract` & `LiveGameplaySlotId` binding metadata
 */

import {
  ASSET_TIER_POLICIES,
  assetManager,
  clampDimensionsToTier,
  type AssetDeviceTier,
} from './assetManager.ts';
import { computeChecksum, type RegisterVmResult } from './bytecode.ts';
import {
  buildUnifiedAssetContract,
  type UnifiedAssetClass,
  type UnifiedAssetContract,
} from './canonicalContracts.ts';
import type { LiveGameplaySlotId } from './liveAssetBridge.ts';
import {
  compileAndRunMungilSource,
  type MungilCompileResult,
  type MungilIrExecutionResult,
} from './mungilLang.ts';
import { buildSpriteAtlas, type SpriteAtlas, type SpriteSource } from './spriteAtlas.ts';
import { inspectAssetBytes, type InspectedAssetMeta } from './storage.ts';
import {
  UNIVERSAL_STATE_TABLE,
  type UniversalStateName,
} from './universalMovementSystem.ts';

export const MUNGIL_IMAGE_ROLES = [
  'character',
  'npc',
  'prop',
  'hud',
  'background',
  'tile',
  'sprite',
] as const;

export type MungilImageAssetRole = (typeof MUNGIL_IMAGE_ROLES)[number];

export type SupportedSourceImageFormat = 'png' | 'webp' | 'svg';

export interface MungilImageCompileOptions {
  role: MungilImageAssetRole;
  fileName: string;
  tier?: AssetDeviceTier;
  includeMovementStates?: boolean;
  friendlyNpc?: boolean;
  frameWidth?: number;
  frameHeight?: number;
  maxStates?: number;
  tintHex?: string;
}

export interface MungilAnimationKeyframe {
  frameIndex: number;
  sliceIndex: number;
  normalizedTime: number;
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  tiltDeg: number;
  hitboxActive: boolean;
  invulnerable: boolean;
}

export interface MungilMovementAnimationClip {
  state: UniversalStateName;
  clipName: string;
  loop: boolean;
  durationSec: number;
  fps: number;
  frameCount: number;
  speedMultiplier: number;
  movementMode: 'input' | 'forward' | 'backward' | 'none';
  pivot: readonly [number, number];
  keyframes: MungilAnimationKeyframe[];
}

export interface MungilRoleRuntimeHints {
  anchor: readonly [number, number];
  repeatWrap: boolean;
  pixelArtFilter: boolean;
  nineSliceMarginsPx?: readonly [number, number, number, number];
  colliderKind: 'capsule' | 'aabb' | 'none';
  layer: 'world' | 'ground' | 'backdrop' | 'hud';
}

export interface MungilCompiledImagePackage {
  ok: true;
  schemaVersion: '1.0.0';
  assetId: string;
  role: MungilImageAssetRole;
  sourceFormat: SupportedSourceImageFormat;
  sourceAsset: InspectedAssetMeta;
  sourceBytes: Uint8Array;
  tier: AssetDeviceTier;
  targetDimensions: { width: number; height: number; scaledForTier: boolean };
  sliceGrid: {
    columns: number;
    rows: number;
    frameWidth: number;
    frameHeight: number;
    totalSlices: number;
  };
  atlas: SpriteAtlas | null;
  movementAnimations: MungilMovementAnimationClip[];
  runtimeHints: MungilRoleRuntimeHints;
  recommendedSlot: LiveGameplaySlotId;
  unifiedContract: UnifiedAssetContract;
  mungilSource: string;
  mungilCompile: MungilCompileResult;
  vmResult: RegisterVmResult;
  irOracleResult: MungilIrExecutionResult | null;
  packageChecksum: string;
}

export interface MungilCompiledImageError {
  ok: false;
  error: string;
}

export type MungilImageCompileResult = MungilCompiledImagePackage | MungilCompiledImageError;

const MIME_TO_FORMAT: Readonly<Record<string, SupportedSourceImageFormat>> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

const ROLE_CODES: Readonly<Record<MungilImageAssetRole, number>> = {
  character: 1,
  npc: 2,
  prop: 3,
  hud: 4,
  background: 5,
  tile: 6,
  sprite: 7,
};

const ROLE_DEFAULT_STATES: Readonly<Record<MungilImageAssetRole, readonly UniversalStateName[]>> = {
  character: [
    'idle',
    'walk',
    'run',
    'jump_start',
    'fall_loop',
    'land',
    'dodge_roll',
    'attack_light_1',
    'stagger_hit',
    'death',
  ],
  npc: ['idle', 'behavior_patrol', 'behavior_alert', 'behavior_chase', 'stagger_hit', 'death'],
  sprite: ['idle', 'walk', 'attack_light_1'],
  prop: ['idle'],
  hud: [],
  background: [],
  tile: [],
};

function sanitizeModuleSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  if (!cleaned) return 'asset_module';
  return /^[a-z]/.test(cleaned) ? cleaned : `a_${cleaned}`.slice(0, 28);
}

function insideWindow(t: number, window?: readonly [number, number]): boolean {
  return Boolean(window && t >= window[0] && t <= window[1]);
}

function resolveRoleMetadata(
  role: MungilImageAssetRole,
  width: number,
  height: number,
  friendlyNpc?: boolean
): {
  slot: LiveGameplaySlotId;
  assetClass: UnifiedAssetClass;
  hints: MungilRoleRuntimeHints;
} {
  switch (role) {
    case 'character':
      return {
        slot: '2d_hero',
        assetClass: 'sprite',
        hints: {
          anchor: [0.5, 1.0],
          repeatWrap: false,
          pixelArtFilter: width <= 128 && height <= 128,
          colliderKind: 'capsule',
          layer: 'world',
        },
      };
    case 'npc':
      return {
        slot: friendlyNpc ? '2d_companion' : '2d_enemy',
        assetClass: 'sprite',
        hints: {
          anchor: [0.5, 1.0],
          repeatWrap: false,
          pixelArtFilter: width <= 128 && height <= 128,
          colliderKind: 'capsule',
          layer: 'world',
        },
      };
    case 'prop':
      return {
        slot: '3d_texture',
        assetClass: 'image',
        hints: {
          anchor: [0.5, 1.0],
          repeatWrap: false,
          pixelArtFilter: width <= 128 && height <= 128,
          colliderKind: 'aabb',
          layer: 'world',
        },
      };
    case 'hud': {
      const mX = Math.max(4, Math.min(24, Math.round(width * 0.12)));
      const mY = Math.max(4, Math.min(24, Math.round(height * 0.12)));
      return {
        slot: 'ui_hud',
        assetClass: 'hud',
        hints: {
          anchor: [0.5, 0.5],
          repeatWrap: false,
          pixelArtFilter: false,
          nineSliceMarginsPx: [mY, mX, mY, mX],
          colliderKind: 'none',
          layer: 'hud',
        },
      };
    }
    case 'background':
      return {
        slot: '2d_backdrop',
        assetClass: 'image',
        hints: {
          anchor: [0.5, 0.5],
          repeatWrap: false,
          pixelArtFilter: false,
          colliderKind: 'none',
          layer: 'backdrop',
        },
      };
    case 'tile':
      return {
        slot: '3d_texture',
        assetClass: 'image',
        hints: {
          anchor: [0.5, 0.5],
          repeatWrap: true,
          pixelArtFilter: width <= 128 && height <= 128,
          colliderKind: 'aabb',
          layer: 'ground',
        },
      };
    case 'sprite':
    default:
      return {
        slot: '2d_hero',
        assetClass: 'sprite',
        hints: {
          anchor: [0.5, 1.0],
          repeatWrap: false,
          pixelArtFilter: width <= 128 && height <= 128,
          colliderKind: 'capsule',
          layer: 'world',
        },
      };
  }
}

function inferSliceGrid(
  width: number,
  height: number,
  requestedFrameW?: number,
  requestedFrameH?: number
): {
  columns: number;
  rows: number;
  frameWidth: number;
  frameHeight: number;
  totalSlices: number;
} {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));

  if (
    typeof requestedFrameW === 'number' &&
    typeof requestedFrameH === 'number' &&
    Number.isInteger(requestedFrameW) &&
    Number.isInteger(requestedFrameH) &&
    requestedFrameW >= 8 &&
    requestedFrameH >= 8 &&
    requestedFrameW <= safeW &&
    requestedFrameH <= safeH
  ) {
    const columns = Math.max(1, Math.min(16, Math.floor(safeW / requestedFrameW)));
    const rows = Math.max(1, Math.min(16, Math.floor(safeH / requestedFrameH)));
    return {
      columns,
      rows,
      frameWidth: requestedFrameW,
      frameHeight: requestedFrameH,
      totalSlices: columns * rows,
    };
  }

  // Auto-detect horizontal sprite strip (e.g. 256x64 -> 4 frames of 64x64).
  if (safeW >= safeH * 2 && safeW % safeH === 0) {
    const columns = Math.min(16, Math.max(2, Math.floor(safeW / safeH)));
    return {
      columns,
      rows: 1,
      frameWidth: Math.floor(safeW / columns),
      frameHeight: safeH,
      totalSlices: columns,
    };
  }

  return {
    columns: 1,
    rows: 1,
    frameWidth: safeW,
    frameHeight: safeH,
    totalSlices: 1,
  };
}

function buildMovementClip(
  state: UniversalStateName,
  totalSlices: number,
  stateRowIndex: number
): MungilMovementAnimationClip {
  const cfg = UNIVERSAL_STATE_TABLE[state];
  const frameCount = cfg.loop ? 4 : Math.max(3, Math.min(6, Math.round(cfg.durationSec * 8)));
  const fps = Math.max(6, Math.min(24, Math.round(frameCount / Math.max(0.2, cfg.durationSec))));
  const keyframes: MungilAnimationKeyframe[] = [];

  for (let i = 0; i < frameCount; i += 1) {
    const t = frameCount === 1 ? 0 : i / (cfg.loop ? frameCount : frameCount - 1);
    const wave = Math.sin(t * Math.PI * 2);
    const sliceIndex = (stateRowIndex * frameCount + i) % Math.max(1, totalSlices);

    let offsetX = 0;
    let offsetY = 0;
    let scaleX = 1;
    let scaleY = 1;
    let tiltDeg = 0;

    if (state === 'idle' || state === 'behavior_graze') {
      offsetY = Number((wave * 1.2).toFixed(2));
      scaleY = Number((1 - wave * 0.025).toFixed(3));
      scaleX = Number((1 + wave * 0.015).toFixed(3));
    } else if (state === 'walk' || state === 'behavior_patrol' || state === 'crouch_walk') {
      offsetY = Number((-Math.abs(wave) * 2.5).toFixed(2));
      tiltDeg = Number((wave * 4).toFixed(1));
    } else if (state === 'run' || state === 'sprint' || state === 'behavior_chase') {
      offsetY = Number((-Math.abs(wave) * 4).toFixed(2));
      tiltDeg = Number((6 + wave * 5).toFixed(1));
      scaleX = 1.04;
      scaleY = 0.96;
    } else if (state === 'jump_start' || state === 'fall_loop') {
      offsetY = state === 'jump_start' ? Number((-t * 6).toFixed(2)) : Number((t * 4).toFixed(2));
      scaleX = 0.92;
      scaleY = 1.08;
    } else if (state === 'land') {
      const squash = 1 - Math.abs(t - 0.5) * 2;
      scaleX = Number((1 + squash * 0.12).toFixed(3));
      scaleY = Number((1 - squash * 0.12).toFixed(3));
    } else if (state === 'dodge_roll' || state === 'dash_step') {
      offsetX = Number((t * 6).toFixed(2));
      tiltDeg = Number((t * 18).toFixed(1));
    } else if (state.startsWith('attack_') || state.startsWith('skill_')) {
      const lunge = Math.sin(t * Math.PI);
      offsetX = Number((lunge * 5).toFixed(2));
      tiltDeg = Number((lunge * 10).toFixed(1));
    } else if (state === 'stagger_hit' || state === 'knockdown') {
      offsetX = Number((-Math.sin(t * Math.PI) * 4).toFixed(2));
      tiltDeg = Number((-Math.sin(t * Math.PI) * 12).toFixed(1));
    } else if (state === 'death') {
      tiltDeg = Number((t * 90).toFixed(1));
      scaleY = Number((1 - t * 0.25).toFixed(3));
    }

    keyframes.push({
      frameIndex: i,
      sliceIndex,
      normalizedTime: Number(t.toFixed(3)),
      offsetX,
      offsetY,
      scaleX,
      scaleY,
      tiltDeg,
      hitboxActive: insideWindow(t, cfg.activeHitboxWindow),
      invulnerable: insideWindow(t, cfg.invulnerableWindow),
    });
  }

  return {
    state,
    clipName: cfg.clipName,
    loop: cfg.loop,
    durationSec: cfg.durationSec,
    fps,
    frameCount,
    speedMultiplier: cfg.speedMultiplier,
    movementMode: cfg.movementMode,
    pivot: [0.5, 1.0],
    keyframes,
  };
}

function generateMungilControllerSource(params: {
  moduleSlug: string;
  role: MungilImageAssetRole;
  width: number;
  height: number;
  columns: number;
  rows: number;
  stateCount: number;
  hasAttackWindow: boolean;
  repeatWrap: boolean;
}): string {
  const roleCode = ROLE_CODES[params.role];
  const primaryClipSpeedQ = params.role === 'character' || params.role === 'npc' ? '2.0q' : '1.0q';
  const wrapFlag = params.repeatWrap ? 1 : 0;
  const attackFlag = params.hasAttackWindow ? 1 : 0;

  return `module game.${params.moduleSlug}
capability emit, roty, mem

const ROLE_CODE: i32 = ${roleCode}
const SPRITE_W: i32 = ${params.width}
const SPRITE_H: i32 = ${params.height}
const GRID_COLS: i32 = ${params.columns}
const GRID_ROWS: i32 = ${params.rows}
const STATE_COUNT: i32 = ${params.stateCount}
const WRAP_REPEAT: i32 = ${wrapFlag}
const HAS_HITBOX: i32 = ${attackFlag}

fn main() -> void {
  let phase: i32 = 16
  let anim_bob: i32 = from_q8(sinq(phase) *q ${primaryClipSpeedQ})
  let yaw: i32 = roty(8)
  mem_store(0, ROLE_CODE)
  mem_store(1, SPRITE_W)
  mem_store(2, SPRITE_H)
  mem_store(3, GRID_COLS * GRID_ROWS)
  mem_store(4, STATE_COUNT)
  mem_store(5, anim_bob)
  mem_store(6, WRAP_REPEAT)
  mem_store(7, HAS_HITBOX)
  mem_store(8, yaw)
  emit(ROLE_CODE)
}`;
}

export function compileImageToMungilAsset(
  bytes: Uint8Array,
  options: MungilImageCompileOptions
): MungilImageCompileResult {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    return { ok: false, error: 'EMPTY_IMAGE_BYTES' };
  }
  if (!MUNGIL_IMAGE_ROLES.includes(options.role)) {
    return { ok: false, error: 'UNSUPPORTED_MUNGIL_ASSET_ROLE' };
  }

  const inspected = inspectAssetBytes(bytes, options.fileName, {
    maxSingleBytes: 8 * 1024 * 1024,
    maxImageDimension: 4096,
  });
  if (!inspected.ok) {
    return { ok: false, error: inspected.error };
  }
  const sourceAsset = inspected.asset;
  const sourceFormat = MIME_TO_FORMAT[sourceAsset.mime];
  if (!sourceFormat || sourceAsset.kind !== 'image') {
    return { ok: false, error: 'ONLY_PNG_WEBP_SVG_SUPPORTED' };
  }

  const tier = options.tier ?? assetManager.getTier();
  const tierPolicy = ASSET_TIER_POLICIES[tier];
  const rawW = Math.max(1, sourceAsset.width ?? 128);
  const rawH = Math.max(1, sourceAsset.height ?? 128);
  const clamped = clampDimensionsToTier(rawW, rawH, tierPolicy.maxTextureDimension);
  const targetDimensions = {
    width: clamped.width,
    height: clamped.height,
    scaledForTier: clamped.scaled,
  };

  const sliceGrid = inferSliceGrid(
    targetDimensions.width,
    targetDimensions.height,
    options.frameWidth,
    options.frameHeight
  );

  const defaultStates = ROLE_DEFAULT_STATES[options.role];
  const shouldBuildMovement =
    options.includeMovementStates ??
    (options.role === 'character' || options.role === 'npc' || options.role === 'sprite' || sliceGrid.totalSlices > 1);
  const maxStates = Math.max(1, Math.min(12, options.maxStates ?? defaultStates.length));
  const selectedStates = shouldBuildMovement ? defaultStates.slice(0, maxStates) : [];

  const movementAnimations: MungilMovementAnimationClip[] = selectedStates.map((state, idx) =>
    buildMovementClip(state, sliceGrid.totalSlices, idx)
  );

  const atlasSources: SpriteSource[] = [];
  if (movementAnimations.length > 0) {
    movementAnimations.forEach((clip) => {
      atlasSources.push({
        id: `${sourceAsset.id}_${clip.state}`.slice(0, 80).replace(/[^A-Za-z0-9_.-]/g, '_'),
        width: Math.min(tierPolicy.maxTextureDimension, Math.max(16, sliceGrid.frameWidth)),
        height: Math.min(tierPolicy.maxTextureDimension, Math.max(16, sliceGrid.frameHeight)),
      });
    });
  } else {
    atlasSources.push({
      id: sourceAsset.id.slice(0, 80).replace(/[^A-Za-z0-9_.-]/g, '_'),
      width: Math.min(tierPolicy.maxTextureDimension, Math.max(16, targetDimensions.width)),
      height: Math.min(tierPolicy.maxTextureDimension, Math.max(16, targetDimensions.height)),
    });
  }

  const atlasRes = buildSpriteAtlas(atlasSources, {
    maxSize: Math.max(64, Math.min(1024, tierPolicy.maxTextureDimension * 2)),
    maxPages: 8,
    padding: 2,
    maxTextureBytes: Math.min(8 * 1024 * 1024, tierPolicy.maxTexturePoolBytes),
  });
  const atlas = atlasRes.ok ? atlasRes.atlas : null;

  const { slot, assetClass, hints } = resolveRoleMetadata(
    options.role,
    targetDimensions.width,
    targetDimensions.height,
    options.friendlyNpc
  );

  const mungilSource = generateMungilControllerSource({
    moduleSlug: sanitizeModuleSlug(sourceAsset.id),
    role: options.role,
    width: targetDimensions.width,
    height: targetDimensions.height,
    columns: sliceGrid.columns,
    rows: sliceGrid.rows,
    stateCount: movementAnimations.length,
    hasAttackWindow: movementAnimations.some((clip) => clip.keyframes.some((kf) => kf.hitboxActive)),
    repeatWrap: hints.repeatWrap,
  });

  const exec = compileAndRunMungilSource(mungilSource, { optimize: true, maxSteps: 256 });
  if (!exec.compile.ok || !exec.vm || exec.vm.trap !== 'OK') {
    return { ok: false, error: 'MUNGIL_CONTROLLER_COMPILE_FAILED' };
  }

  const unifiedContract = buildUnifiedAssetContract({
    assetClass,
    assetId: sourceAsset.id,
    slotId: slot,
    mime: sourceAsset.mime,
    bytes: sourceAsset.bytes,
    checksum: sourceAsset.checksum,
    width: targetDimensions.width,
    height: targetDimensions.height,
    ...(options.tintHex && /^#[0-9a-fA-F]{6}$/.test(options.tintHex) ? { accentHex: options.tintHex } : {}),
  });

  const packageChecksum = computeChecksum(
    `${sourceAsset.checksum}:${options.role}:${tier}:${exec.compile.asmSource.length}:${movementAnimations.length}`
  );

  return {
    ok: true,
    schemaVersion: '1.0.0',
    assetId: sourceAsset.id,
    role: options.role,
    sourceFormat,
    sourceAsset,
    sourceBytes: bytes.slice(),
    tier,
    targetDimensions,
    sliceGrid,
    atlas,
    movementAnimations,
    runtimeHints: hints,
    recommendedSlot: slot,
    unifiedContract,
    mungilSource,
    mungilCompile: exec.compile,
    vmResult: exec.vm,
    irOracleResult: exec.irOracle,
    packageChecksum,
  };
}

/**
 * Bounded RGBA sprite-sheet slicing for already-decoded pixels.
 * Pixel decoding stays in browserMediaDecoder; this helper only copies validated frames.
 */
export const MAX_MUNGIL_DECODED_RGBA_BYTES = 64 * 1024 * 1024;
export const DEFAULT_MUNGIL_RGBA_OUTPUT_BYTES = 32 * 1024 * 1024;
export const MAX_MUNGIL_RGBA_SPRITE_FRAMES = 4_096;

export interface MungilRgbaSpriteGrid {
  columns: number;
  rows: number;
  frameWidth?: number;
  frameHeight?: number;
  frameCount?: number;
}

export interface MungilRgbaSpriteFrame {
  index: number;
  sourceRect: { x: number; y: number; width: number; height: number };
  trimRect: { x: number; y: number; width: number; height: number };
  /** Pivot in the trimmed frame coordinate space; defaults to bottom center. */
  pivot: { x: number; y: number };
  width: number;
  height: number;
  rgba: Uint8Array;
  empty: boolean;
}

export type MungilRgbaSpriteSliceResult =
  | { ok: true; frames: readonly MungilRgbaSpriteFrame[]; outputBytes: number }
  | { ok: false; error: string };

/**
 * Slices an RGBA sprite sheet without mutating the input. The input and copied
 * output have independent byte ceilings to prevent decompression-bomb/OOM paths.
 * Both Uint8Array and browser-produced Uint8ClampedArray inputs are accepted.
 */
export function sliceRgbaSpriteSheet(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  grid: MungilRgbaSpriteGrid,
  options: { trimTransparent?: boolean; alphaThreshold?: number; maxOutputBytes?: number } = {},
): MungilRgbaSpriteSliceResult {
  if (!(rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray) ||
      !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || width > 16_384 || height > 16_384) {
    return { ok: false, error: 'INVALID_RGBA_SOURCE' };
  }
  const expectedBytes = width * height * 4;
  if (!Number.isSafeInteger(expectedBytes) ||
      expectedBytes > MAX_MUNGIL_DECODED_RGBA_BYTES ||
      rgba.byteLength !== expectedBytes) {
    return { ok: false, error: 'RGBA_SOURCE_BUDGET_OR_LENGTH' };
  }
  if (!grid || typeof grid !== 'object' || !options || typeof options !== 'object') {
    return { ok: false, error: 'INVALID_RGBA_GRID_OR_OPTIONS' };
  }

  const columns = grid.columns;
  const rows = grid.rows;
  const frameWidth = grid.frameWidth ?? Math.floor(width / columns);
  const frameHeight = grid.frameHeight ?? Math.floor(height / rows);
  const frameCount = grid.frameCount ?? columns * rows;
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MUNGIL_RGBA_OUTPUT_BYTES;
  const alphaThreshold = options.alphaThreshold ?? 0;

  if (!Number.isSafeInteger(columns) || !Number.isSafeInteger(rows) ||
      columns < 1 || rows < 1 || columns * rows > MAX_MUNGIL_RGBA_SPRITE_FRAMES ||
      !Number.isSafeInteger(frameCount) || frameCount < 1 || frameCount > columns * rows ||
      !Number.isSafeInteger(frameWidth) || !Number.isSafeInteger(frameHeight) ||
      frameWidth < 1 || frameHeight < 1 ||
      frameWidth * columns !== width || frameHeight * rows !== height ||
      !Number.isSafeInteger(maxOutputBytes) || maxOutputBytes < 0 ||
      maxOutputBytes > MAX_MUNGIL_DECODED_RGBA_BYTES ||
      !Number.isInteger(alphaThreshold) || alphaThreshold < 0 || alphaThreshold > 255) {
    return { ok: false, error: 'INVALID_RGBA_GRID_OR_OPTIONS' };
  }

  const frames: MungilRgbaSpriteFrame[] = [];
  const trim = options.trimTransparent ?? true;
  let outputBytes = 0;

  for (let index = 0; index < frameCount; index += 1) {
    const sourceX = (index % columns) * frameWidth;
    const sourceY = Math.floor(index / columns) * frameHeight;
    let minX = 0;
    let minY = 0;
    let maxX = frameWidth - 1;
    let maxY = frameHeight - 1;
    let empty = false;

    if (trim) {
      minX = frameWidth;
      minY = frameHeight;
      maxX = -1;
      maxY = -1;
      for (let y = 0; y < frameHeight; y += 1) {
        for (let x = 0; x < frameWidth; x += 1) {
          const alpha = rgba[((sourceY + y) * width + sourceX + x) * 4 + 3] ?? 0;
          if (alpha > alphaThreshold) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      empty = maxX < minX || maxY < minY;
    }

    const cropWidth = empty ? 0 : maxX - minX + 1;
    const cropHeight = empty ? 0 : maxY - minY + 1;
    const byteLength = cropWidth * cropHeight * 4;
    if (!Number.isSafeInteger(byteLength) || outputBytes + byteLength > maxOutputBytes) {
      return { ok: false, error: 'RGBA_OUTPUT_BUDGET_EXCEEDED' };
    }

    const frameBytes = new Uint8Array(byteLength);
    for (let y = 0; y < cropHeight; y += 1) {
      const sourceStart = ((sourceY + minY + y) * width + sourceX + minX) * 4;
      frameBytes.set(rgba.subarray(sourceStart, sourceStart + cropWidth * 4), y * cropWidth * 4);
    }
    outputBytes += byteLength;

    frames.push({
      index,
      sourceRect: { x: sourceX, y: sourceY, width: frameWidth, height: frameHeight },
      trimRect: { x: empty ? 0 : minX, y: empty ? 0 : minY, width: cropWidth, height: cropHeight },
      pivot: { x: empty ? 0 : frameWidth / 2 - minX, y: empty ? 0 : frameHeight - minY },
      width: cropWidth,
      height: cropHeight,
      rgba: frameBytes,
      empty,
    });
  }

  return { ok: true, frames, outputBytes };
}

/**
 * Generates deterministic minimal PNG or SVG sample fixtures (for instant studio testing & QA).
 */
export function buildSampleSvgAssetBytes(role: MungilImageAssetRole): { fileName: string; bytes: Uint8Array } {
  const accent =
    role === 'character'
      ? '#f59e0b'
      : role === 'npc'
        ? '#ef4444'
        : role === 'prop'
          ? '#10b981'
          : role === 'hud'
            ? '#38bdf8'
            : role === 'background'
              ? '#6366f1'
              : role === 'tile'
                ? '#84cc16'
                : '#a855f7';
  const w = role === 'character' || role === 'npc' ? 256 : 128;
  const h = role === 'character' || role === 'npc' ? 64 : 128;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="12" fill="#0f172a" stroke="${accent}" stroke-width="4" />
  <circle cx="${Math.round(w / 2)}" cy="${Math.round(h / 2)}" r="${Math.round(Math.min(w, h) * 0.28)}" fill="${accent}" />
</svg>`;
  return {
    fileName: `mungil_${role}_sample.svg`,
    bytes: new TextEncoder().encode(svg),
  };
}
