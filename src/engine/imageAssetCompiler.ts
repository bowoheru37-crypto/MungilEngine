/**
 * MungilLang image-to-game-asset compiler.
 *
 * This module validates source image containers and compiles deterministic asset
 * descriptors. It deliberately does not pretend to decode pixels or invent frames:
 * raster decoding, segmentation and generative inpainting belong to dedicated workers.
 */
import { buildSpriteAtlas, type SpriteAtlas, type SpriteSource } from './spriteAtlas.ts';

export const IMAGE_ASSET_COMPILER_VERSION = '1.0.0' as const;
export const MAX_IMAGE_ASSET_BYTES = 32 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 16_384;
export const MAX_ANIMATION_FRAMES = 4_096;

export type ImageAssetFormat = 'png' | 'webp' | 'svg';
export type ImageAssetKind = 'character' | 'npc' | 'prop' | 'hud' | 'background' | 'tile' | 'sprite';
export const MOVEMENT_ANIMATION_STATES = [
  'idle', 'walk', 'run', 'jump', 'fall', 'attack', 'hurt', 'death',
] as const;
export type MovementAnimationState = (typeof MOVEMENT_ANIMATION_STATES)[number];

export type ImageAssetDiagnostic = Readonly<{
  code: string;
  message: string;
  severity: 'error' | 'warning';
}>;

export type ImageAssetSource = Readonly<{
  id: string;
  fileName: string;
  mimeType?: string;
  bytes: Uint8Array;
}>;

export type SpriteGridOptions = Readonly<{
  columns: number;
  rows: number;
  frameWidth?: number;
  frameHeight?: number;
  frameCount?: number;
}>;

export type AnimationStateInput = Readonly<{
  state: MovementAnimationState;
  startFrame: number;
  endFrame: number;
  fps?: number;
  loop?: boolean;
}>;

export type ImageAssetCompileOptions = Readonly<{
  kind: ImageAssetKind;
  grid?: SpriteGridOptions;
  animations?: readonly AnimationStateInput[];
  maxDimension?: number;
}>;

export type CompiledImageAsset = Readonly<{
  schemaVersion: 1;
  compilerVersion: typeof IMAGE_ASSET_COMPILER_VERSION;
  id: string;
  sourceName: string;
  format: ImageAssetFormat;
  mimeType: string;
  width: number;
  height: number;
  kind: ImageAssetKind;
  byteLength: number;
  checksum: string;
  sanitizedSvg?: string;
  frames: readonly Readonly<{ id: string; index: number; x: number; y: number; width: number; height: number }>[];
  animations: readonly Readonly<{
    state: MovementAnimationState;
    startFrame: number;
    endFrame: number;
    fps: number;
    loop: boolean;
  }>[];
  suggestedStates: readonly MovementAnimationState[];
  diagnostics: readonly ImageAssetDiagnostic[];
}>;

export type ImageAssetCompileResult =
  | Readonly<{ ok: true; asset: CompiledImageAsset }>
  | Readonly<{ ok: false; diagnostics: readonly ImageAssetDiagnostic[] }>;

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
const SAFE_FILE_RE = /^[^\\/\u0000-\u001f]{1,180}\.(png|webp|svg)$/i;
const KINDS = new Set<ImageAssetKind>(['character', 'npc', 'prop', 'hud', 'background', 'tile', 'sprite']);
const STATES = new Set<string>(MOVEMENT_ANIMATION_STATES);

function error(code: string, message: string): ImageAssetDiagnostic {
  return { code, message, severity: 'error' };
}

function readU24LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16);
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] ?? 0) * 0x1000000) +
    ((bytes[offset + 1] ?? 0) << 16) +
    ((bytes[offset + 2] ?? 0) << 8) +
    (bytes[offset + 3] ?? 0)) >>> 0;
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16) | ((bytes[offset + 3] ?? 0) << 24)) >>> 0;
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let value = '';
  for (let i = start; i < start + length && i < bytes.length; i++) value += String.fromCharCode(bytes[i]!);
  return value;
}

function inspectPng(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24 || bytes[0] !== 0x89 || ascii(bytes, 1, 3) !== 'PNG' || ascii(bytes, 4, 4) !== '\r\n\x1a\n' || ascii(bytes, 12, 4) !== 'IHDR' || readU32BE(bytes, 8) !== 13) return null;
  return { width: readU32BE(bytes, 16), height: readU32BE(bytes, 20) };
}

function inspectWebp(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 30 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return null;
  const riffEnd = readU32LE(bytes, 4) + 8;
  if (riffEnd > bytes.length || riffEnd < 30) return null;
  let offset = 12;
  while (offset + 8 <= riffEnd) {
    const chunk = ascii(bytes, offset, 4);
    const size = readU32LE(bytes, offset + 4);
    const data = offset + 8;
    if (data + size > riffEnd) return null;
    if (chunk === 'VP8X' && size >= 10) {
      return { width: readU24LE(bytes, data + 4) + 1, height: readU24LE(bytes, data + 7) + 1 };
    }
    if (chunk === 'VP8L' && size >= 5 && bytes[data] === 0x2f) {
      const b1 = bytes[data + 1]!;
      const b2 = bytes[data + 2]!;
      const b3 = bytes[data + 3]!;
      const b4 = bytes[data + 4]!;
      return {
        width: 1 + (((b2 & 0x3f) << 8) | b1),
        height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)),
      };
    }
    if (chunk === 'VP8 ' && size >= 10 && bytes[data + 3] === 0x9d && bytes[data + 4] === 0x01 && bytes[data + 5] === 0x2a) {
      return { width: readU16LE(bytes, data + 6) & 0x3fff, height: readU16LE(bytes, data + 8) & 0x3fff };
    }
    offset = data + size + (size & 1);
  }
  return null;
}

function sanitizeSvg(source: string): { ok: true; svg: string; width: number; height: number } | { ok: false; reason: string } {
  if (source.length > 2 * 1024 * 1024) return { ok: false, reason: 'SVG exceeds the 2 MiB text limit.' };
  if (!/^\s*<svg(?:\s|>)/i.test(source)) return { ok: false, reason: 'SVG root element is missing.' };
  if (/<!DOCTYPE|<!ENTITY|<\\s*(?:script|foreignObject|iframe|object|embed|audio|video|animate|animateMotion|animateTransform|set)\\b|<\\?(?!xml\\s)[\\s\\S]*?\\?>/i.test(source)) {
    return { ok: false, reason: 'SVG contains a forbidden active or external document feature.' };
  }
  if (/\\bon[a-z]+\\s*=|\\b(?:href|xlink:href)\\s*=\\s*['\"](?!\\s*#)[^'\"]*['\"]/i.test(source)) {
    return { ok: false, reason: 'SVG contains event handlers or external resource references.' };
  }
  if (/@import|url\s*\(|expression\s*\(/i.test(source)) {
    return { ok: false, reason: 'SVG contains external CSS or executable CSS expressions.' };
  }
  const svg = source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s(?:on[a-z]+)\s*=\s*("[^"]*"|'[^']*')/gi, '');
  const root = /^\s*<svg\b([^>]*)>/i.exec(svg);
  if (!root) return { ok: false, reason: 'SVG root element is malformed.' };
  const attrs = root[1] ?? '';
  const widthRaw = /\bwidth\s*=\s*['"]([0-9.]+)(?:px)?['"]/i.exec(attrs)?.[1];
  const heightRaw = /\bheight\s*=\s*['"]([0-9.]+)(?:px)?['"]/i.exec(attrs)?.[1];
  const viewBox = /\bviewBox\s*=\s*['"]\s*[-+\d.e]+[ ,]+[-+\d.e]+[ ,]+([\d.e+]+)[ ,]+([\d.e+]+)\s*['"]/i.exec(attrs);
  const width = Math.floor(Number(widthRaw ?? viewBox?.[1]));
  const height = Math.floor(Number(heightRaw ?? viewBox?.[2]));
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    return { ok: false, reason: 'SVG must declare positive width/height or a valid positive viewBox.' };
  }
  return { ok: true, svg, width, height };
}

function fnv1a(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i]!;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function compileImageAsset(
  source: ImageAssetSource,
  options: ImageAssetCompileOptions,
): ImageAssetCompileResult {
  const diagnostics: ImageAssetDiagnostic[] = [];
  if (!source || !ID_RE.test(source.id) || !SAFE_FILE_RE.test(source.fileName) || !(source.bytes instanceof Uint8Array)) {
    return { ok: false, diagnostics: [error('MIA001', 'Invalid asset identity, filename, or byte buffer.')] };
  }
  if (source.bytes.byteLength < 12 || source.bytes.byteLength > MAX_IMAGE_ASSET_BYTES) {
    return { ok: false, diagnostics: [error('MIA002', 'Image must be between 12 bytes and 32 MiB.')] };
  }
  if (!options || !KINDS.has(options.kind)) {
    return { ok: false, diagnostics: [error('MIA003', 'Unsupported game asset kind.')] };
  }

  const ext = source.fileName.toLowerCase().split('.').pop();
  const expectedMime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/svg+xml';
  if (source.mimeType && source.mimeType.toLowerCase() !== expectedMime) {
    return { ok: false, diagnostics: [error('MIA012', 'Declared MIME type does not match the file extension.')] };
  }
  let format: ImageAssetFormat;
  let mimeType: string;
  let width = 0;
  let height = 0;
  let sanitizedSvg: string | undefined;

  if (ext === 'png') {
    const dimensions = inspectPng(source.bytes);
    if (!dimensions) return { ok: false, diagnostics: [error('MIA004', 'Invalid PNG signature or IHDR header.')] };
    ({ width, height } = dimensions);
    format = 'png';
    mimeType = 'image/png';
  } else if (ext === 'webp') {
    const dimensions = inspectWebp(source.bytes);
    if (!dimensions) return { ok: false, diagnostics: [error('MIA005', 'Invalid or unsupported WebP container.')] };
    ({ width, height } = dimensions);
    format = 'webp';
    mimeType = 'image/webp';
  } else {
    let decoded: string;
    try { decoded = new TextDecoder('utf-8', { fatal: true }).decode(source.bytes); }
    catch { return { ok: false, diagnostics: [error('MIA006', 'SVG must be valid UTF-8.')] }; }
    const result = sanitizeSvg(decoded);
    if (!result.ok) return { ok: false, diagnostics: [error('MIA007', result.reason)] };
    ({ width, height, svg: sanitizedSvg } = result);
    format = 'svg';
    mimeType = 'image/svg+xml';
  }

  const maxDimension = options.maxDimension ?? MAX_IMAGE_DIMENSION;
  if (!Number.isSafeInteger(maxDimension) || maxDimension < 1 || maxDimension > MAX_IMAGE_DIMENSION ||
      width < 1 || height < 1 || width > maxDimension || height > maxDimension) {
    return { ok: false, diagnostics: [error('MIA008', 'Image dimensions exceed the configured safe limit.')] };
  }

  const grid = options.grid;
  const frames: Array<{ id: string; index: number; x: number; y: number; width: number; height: number }> = [];
  if (grid) {
    const { columns, rows } = grid;
    const frameWidth = grid.frameWidth ?? Math.floor(width / columns);
    const frameHeight = grid.frameHeight ?? Math.floor(height / rows);
    const total = grid.frameCount ?? columns * rows;
    if (!Number.isSafeInteger(columns) || !Number.isSafeInteger(rows) || columns < 1 || rows < 1 ||
        columns * rows > MAX_ANIMATION_FRAMES || !Number.isSafeInteger(total) || total < 1 ||
        total > columns * rows || !Number.isSafeInteger(frameWidth) || !Number.isSafeInteger(frameHeight) ||
        frameWidth < 1 || frameHeight < 1 || frameWidth * columns !== width || frameHeight * rows !== height) {
      return { ok: false, diagnostics: [error('MIA009', 'Sprite grid must evenly partition the full source image.')] };
    }
    for (let index = 0; index < total; index++) {
      const x = (index % columns) * frameWidth;
      const y = Math.floor(index / columns) * frameHeight;
      frames.push({ id: `${source.id}_f${index.toString().padStart(4, '0')}`, index, x, y, width: frameWidth, height: frameHeight });
    }
  } else {
    frames.push({ id: `${source.id}_f0000`, index: 0, x: 0, y: 0, width, height });
  }

  const animations: Array<{ state: MovementAnimationState; startFrame: number; endFrame: number; fps: number; loop: boolean }> = [];
  const usedStates = new Set<string>();
  for (const animation of options.animations ?? []) {
    if (!STATES.has(animation.state) || usedStates.has(animation.state) ||
        !Number.isSafeInteger(animation.startFrame) || !Number.isSafeInteger(animation.endFrame) ||
        animation.startFrame < 0 || animation.endFrame < animation.startFrame || animation.endFrame >= frames.length ||
        !Number.isFinite(animation.fps ?? 8) || (animation.fps ?? 8) < 1 || (animation.fps ?? 8) > 60) {
      return { ok: false, diagnostics: [error('MIA010', 'Animation state, frame range, or FPS is invalid.')] };
    }
    usedStates.add(animation.state);
    animations.push({
      state: animation.state,
      startFrame: animation.startFrame,
      endFrame: animation.endFrame,
      fps: animation.fps ?? 8,
      loop: animation.loop ?? animation.state !== 'death',
    });
  }
  if (options.animations?.length && !grid) {
    return { ok: false, diagnostics: [error('MIA011', 'Animation states require an explicit sprite grid.')] };
  }

  const suggestedStates = options.kind === 'character' || options.kind === 'npc'
    ? MOVEMENT_ANIMATION_STATES
    : options.kind === 'prop'
      ? ['idle', 'hurt'] as const
      : options.kind === 'hud'
        ? ['idle'] as const
        : [] as const;

  const asset: CompiledImageAsset = {
    schemaVersion: 1,
    compilerVersion: IMAGE_ASSET_COMPILER_VERSION,
    id: source.id,
    sourceName: source.fileName,
    format,
    mimeType,
    width,
    height,
    kind: options.kind,
    byteLength: source.bytes.byteLength,
    checksum: fnv1a(source.bytes),
    ...(sanitizedSvg === undefined ? {} : { sanitizedSvg }),
    frames,
    animations,
    suggestedStates,
    diagnostics,
  };
  return { ok: true, asset };
}

export function buildImageAssetAtlas(
  assets: readonly CompiledImageAsset[],
  options: { maxSize?: number; maxPages?: number; padding?: number; maxTextureBytes?: number } = {},
): ReturnType<typeof buildSpriteAtlas> {
  if (!Array.isArray(assets) || assets.length > 8192) return { ok: false, error: 'ATLAS_SOURCE_LIMIT' };
  const sources: SpriteSource[] = assets.flatMap((asset) =>
    asset.frames.map((frame) => ({
      id: frame.id,
      width: frame.width,
      height: frame.height,
    }))
  );
  return buildSpriteAtlas(sources, options);
}


export const MAX_DECODED_RGBA_BYTES = 64 * 1024 * 1024;
export const DEFAULT_SPRITE_OUTPUT_BYTES = 32 * 1024 * 1024;

export type RgbaSpriteFrame = Readonly<{
  index: number;
  sourceRect: Readonly<{ x: number; y: number; width: number; height: number }>;
  trimRect: Readonly<{ x: number; y: number; width: number; height: number }>;
  /** Pivot in the trimmed frame's pixel coordinate space; defaults to source-frame bottom center. */
  pivot: Readonly<{ x: number; y: number }>;
  width: number;
  height: number;
  rgba: Uint8Array;
  empty: boolean;
}>;

export type RgbaSpriteSliceResult =
  | Readonly<{ ok: true; frames: readonly RgbaSpriteFrame[]; outputBytes: number }>
  | Readonly<{ ok: false; error: string }>;

/**
 * Slice an already-decoded RGBA sprite sheet. The caller owns decoding and must
 * release its source buffer; this function bounds both input and copied output.
 */
export function sliceRgbaSpriteSheet(
  rgba: Uint8Array,
  width: number,
  height: number,
  grid: SpriteGridOptions,
  options: { trimTransparent?: boolean; alphaThreshold?: number; maxOutputBytes?: number } = {},
): RgbaSpriteSliceResult {
  if (!(rgba instanceof Uint8Array) || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    return { ok: false, error: 'INVALID_RGBA_SOURCE' };
  }
  const expectedBytes = width * height * 4;
  if (!Number.isSafeInteger(expectedBytes) || expectedBytes > MAX_DECODED_RGBA_BYTES || rgba.byteLength !== expectedBytes) {
    return { ok: false, error: 'RGBA_SOURCE_BUDGET_OR_LENGTH' };
  }
  if (!grid || typeof grid !== 'object') return { ok: false, error: 'INVALID_RGBA_GRID_OR_OPTIONS' };
  const columns = grid.columns;
  const rows = grid.rows;
  const frameWidth = grid.frameWidth ?? Math.floor(width / columns);
  const frameHeight = grid.frameHeight ?? Math.floor(height / rows);
  const frameCount = grid.frameCount ?? columns * rows;
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_SPRITE_OUTPUT_BYTES;
  const alphaThreshold = options.alphaThreshold ?? 0;
  if (!Number.isSafeInteger(columns) || !Number.isSafeInteger(rows) || columns < 1 || rows < 1 ||
      columns * rows > MAX_ANIMATION_FRAMES || !Number.isSafeInteger(frameCount) || frameCount < 1 ||
      frameCount > columns * rows || !Number.isSafeInteger(frameWidth) || !Number.isSafeInteger(frameHeight) ||
      frameWidth < 1 || frameHeight < 1 || frameWidth * columns !== width || frameHeight * rows !== height ||
      !Number.isSafeInteger(maxOutputBytes) || maxOutputBytes < 0 || maxOutputBytes > MAX_DECODED_RGBA_BYTES ||
      !Number.isInteger(alphaThreshold) || alphaThreshold < 0 || alphaThreshold > 255) {
    return { ok: false, error: 'INVALID_RGBA_GRID_OR_OPTIONS' };
  }

  const frames: RgbaSpriteFrame[] = [];
  let outputBytes = 0;
  const trim = options.trimTransparent ?? true;
  for (let index = 0; index < frameCount; index++) {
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
      for (let y = 0; y < frameHeight; y++) {
        for (let x = 0; x < frameWidth; x++) {
          const alpha = rgba[((sourceY + y) * width + sourceX + x) * 4 + 3]!;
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
    if (outputBytes + byteLength > maxOutputBytes) return { ok: false, error: 'RGBA_OUTPUT_BUDGET_EXCEEDED' };
    const frameBytes = new Uint8Array(byteLength);
    for (let y = 0; y < cropHeight; y++) {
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
