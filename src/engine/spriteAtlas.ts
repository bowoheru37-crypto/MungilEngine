import { fnv1a32Bytes } from './runtime/core.ts';
/**
 * Deterministic Bounded Shelf Texture Atlas Packer (Mungil Engine V7)
 * Packed <=1024x1024 pages with edge extrusion to prevent bilinear bleeding on Itel A70 GPUs.
 */

import { clampInt } from './runtime/core.ts';

export type SpriteSource = Readonly<{ id: string; width: number; height: number }>;
export type SpriteAtlasFrame = Readonly<{
  id: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}>;
export type SpriteAtlasPage = Readonly<{
  index: number;
  width: number;
  height: number;
  frameIds: readonly string[];
}>;
export type SpriteAtlas = Readonly<{
  schemaVersion: 1;
  padding: number;
  pages: readonly SpriteAtlasPage[];
  frames: readonly SpriteAtlasFrame[];
}>;
export type SpriteAtlasOptions = Readonly<{
  maxSize?: number;
  maxPages?: number;
  padding?: number;
  maxTextureBytes?: number;
}>;
export type SpriteAtlasResult =
  | Readonly<{ ok: true; atlas: SpriteAtlas }>
  | Readonly<{ ok: false; error: string }>;

export type PixiSpritesheetFrame = Readonly<{
  frame: Readonly<{ x: number; y: number; w: number; h: number }>;
  rotated: false;
  trimmed: false;
  spriteSourceSize: Readonly<{ x: number; y: number; w: number; h: number }>;
  sourceSize: Readonly<{ w: number; h: number }>;
}>;

export type PixiSpritesheetManifest = Readonly<{
  frames: Readonly<Record<string, PixiSpritesheetFrame>>;
  meta: Readonly<{
    app: 'MungilEngine';
    version: '1.0';
    image: string;
    format: 'RGBA8888';
    size: Readonly<{ w: number; h: number }>;
    scale: '1';
  }>;
}>;

export type PixiSpritesheetManifestResult =
  | Readonly<{ ok: true; manifest: PixiSpritesheetManifest }>
  | Readonly<{ ok: false; error: string }>;

/**
 * Adapt the canonical packed atlas into PixiJS metadata without introducing a
 * second grid packer or recomputing frame coordinates. The atlas remains the
 * single source of truth for page layout, padding and frame bounds.
 */
export function buildPixiSpritesheetManifest(
  atlas: SpriteAtlas,
  pageIndex: number,
  image: string,
): PixiSpritesheetManifestResult {
  if (!atlas || atlas.schemaVersion !== 1 || !Array.isArray(atlas.pages) || !Array.isArray(atlas.frames)) {
    return { ok: false, error: 'INVALID_SPRITE_ATLAS' };
  }
  if (!Number.isSafeInteger(pageIndex) || pageIndex < 0) {
    return { ok: false, error: 'INVALID_ATLAS_PAGE_INDEX' };
  }
  if (typeof image !== 'string' || !image.trim() || image.length > 256 || /[\u0000-\u001f]/.test(image)) {
    return { ok: false, error: 'INVALID_SPRITESHEET_IMAGE_NAME' };
  }
  const page = atlas.pages[pageIndex];
  if (!page || !Number.isSafeInteger(page.width) || !Number.isSafeInteger(page.height) || page.width < 1 || page.height < 1) {
    return { ok: false, error: 'ATLAS_PAGE_NOT_FOUND' };
  }
  const frames: Record<string, PixiSpritesheetFrame> = Object.create(null) as Record<string, PixiSpritesheetFrame>;
  for (const source of atlas.frames) {
    if (source.page !== pageIndex) continue;
    if (!ID_PATTERN.test(source.id) ||
        !Number.isSafeInteger(source.x) || !Number.isSafeInteger(source.y) ||
        !Number.isSafeInteger(source.width) || !Number.isSafeInteger(source.height) ||
        source.x < 0 || source.y < 0 || source.width < 1 || source.height < 1 ||
        source.x + source.width > page.width || source.y + source.height > page.height) {
      return { ok: false, error: 'INVALID_ATLAS_FRAME_BOUNDS' };
    }
    const key = source.id + '.png';
    if (Object.prototype.hasOwnProperty.call(frames, key)) {
      return { ok: false, error: 'DUPLICATE_ATLAS_FRAME_ID' };
    }
    frames[key] = Object.freeze({
      frame: Object.freeze({ x: source.x, y: source.y, w: source.width, h: source.height }),
      rotated: false,
      trimmed: false,
      spriteSourceSize: Object.freeze({ x: 0, y: 0, w: source.width, h: source.height }),
      sourceSize: Object.freeze({ w: source.width, h: source.height }),
    });
  }
  if (Object.keys(frames).length === 0) return { ok: false, error: 'ATLAS_PAGE_EMPTY' };
  return {
    ok: true,
    manifest: Object.freeze({
      frames: Object.freeze(frames),
      meta: Object.freeze({
        app: 'MungilEngine',
        version: '1.0',
        image: image.trim(),
        format: 'RGBA8888',
        size: Object.freeze({ w: page.width, h: page.height }),
        scale: '1',
      }),
    }),
  };
}

const ID_PATTERN = /^[A-Za-z0-9_.-]{1,80}$/;
const MAX_SOURCES = 8192;
const MAX_ATLAS_SIZE = 4096;

export function buildSpriteAtlas(
  sources: readonly SpriteSource[],
  options: SpriteAtlasOptions = {}
): SpriteAtlasResult {
  const maxSize = options.maxSize ?? 1024;
  const maxPages = options.maxPages ?? 16;
  const padding = options.padding ?? 2;
  const maxTextureBytes = options.maxTextureBytes ?? 8 * 1024 * 1024;
  if (!Array.isArray(sources) || sources.length > MAX_SOURCES) {
    return { ok: false, error: 'ATLAS_SOURCE_LIMIT' };
  }
  if (
    !Number.isInteger(maxSize) ||
    maxSize < 32 ||
    maxSize > MAX_ATLAS_SIZE ||
    !Number.isInteger(maxPages) ||
    maxPages < 1 ||
    maxPages > 64 ||
    !Number.isInteger(padding) ||
    padding < 0 ||
    padding > 16 ||
    !Number.isSafeInteger(maxTextureBytes) ||
    maxTextureBytes < 4 ||
    maxTextureBytes > 64 * 1024 * 1024
  ) {
    return { ok: false, error: 'INVALID_ATLAS_OPTIONS' };
  }

  const seen = new Set<string>();
  const items: Array<SpriteSource & { paddedWidth: number; paddedHeight: number }> = [];
  for (const source of sources) {
    if (
      !source ||
      typeof source.id !== 'string' ||
      !ID_PATTERN.test(source.id) ||
      seen.has(source.id) ||
      !Number.isSafeInteger(source.width) ||
      !Number.isSafeInteger(source.height) ||
      source.width < 1 ||
      source.height < 1
    ) {
      return { ok: false, error: 'INVALID_ATLAS_SOURCE' };
    }
    seen.add(source.id);
    const paddedWidth = source.width + padding * 2;
    const paddedHeight = source.height + padding * 2;
    if (
      !Number.isSafeInteger(paddedWidth) ||
      !Number.isSafeInteger(paddedHeight) ||
      paddedWidth > maxSize ||
      paddedHeight > maxSize
    ) {
      return { ok: false, error: 'ATLAS_FRAME_TOO_LARGE' };
    }
    items.push({ ...source, paddedWidth, paddedHeight });
  }

  items.sort(
    (a, b) =>
      Math.max(b.paddedWidth, b.paddedHeight) - Math.max(a.paddedWidth, a.paddedHeight) ||
      b.paddedWidth * b.paddedHeight - a.paddedWidth * a.paddedHeight ||
      a.id.localeCompare(b.id)
  );

  type Shelf = { y: number; height: number; x: number };
  type PageState = { shelves: Shelf[]; usedWidth: number; usedHeight: number; ids: string[] };
  const pages: PageState[] = [];
  const frames: SpriteAtlasFrame[] = [];

  for (const item of items) {
    let placed = false;
    for (let pageIndex = 0; pageIndex < pages.length && !placed; pageIndex++) {
      const page = pages[pageIndex]!;
      for (const shelf of page.shelves) {
        if (item.paddedHeight <= shelf.height && shelf.x + item.paddedWidth <= maxSize) {
          frames.push({
            id: item.id,
            page: pageIndex,
            x: shelf.x + padding,
            y: shelf.y + padding,
            width: item.width,
            height: item.height,
          });
          shelf.x += item.paddedWidth;
          page.usedWidth = Math.max(page.usedWidth, shelf.x);
          page.usedHeight = Math.max(page.usedHeight, shelf.y + shelf.height);
          page.ids.push(item.id);
          placed = true;
          break;
        }
      }
      if (placed) break;
      const y = page.usedHeight;
      if (y + item.paddedHeight <= maxSize) {
        const shelf: Shelf = { y, height: item.paddedHeight, x: item.paddedWidth };
        page.shelves.push(shelf);
        frames.push({
          id: item.id,
          page: pageIndex,
          x: padding,
          y: y + padding,
          width: item.width,
          height: item.height,
        });
        page.usedWidth = Math.max(page.usedWidth, item.paddedWidth);
        page.usedHeight = y + item.paddedHeight;
        page.ids.push(item.id);
        placed = true;
      }
    }
    if (!placed) {
      if (pages.length >= maxPages) return { ok: false, error: 'ATLAS_PAGE_LIMIT' };
      const page: PageState = {
        shelves: [{ y: 0, height: item.paddedHeight, x: item.paddedWidth }],
        usedWidth: item.paddedWidth,
        usedHeight: item.paddedHeight,
        ids: [item.id],
      };
      const pageIndex = pages.push(page) - 1;
      frames.push({
        id: item.id,
        page: pageIndex,
        x: padding,
        y: padding,
        width: item.width,
        height: item.height,
      });
    }
  }

  const estimatedBytes = pages.reduce((sum, page) => sum + page.usedWidth * page.usedHeight * 4, 0);
  if (!Number.isSafeInteger(estimatedBytes) || estimatedBytes > maxTextureBytes) {
    return { ok: false, error: 'ATLAS_MEMORY_BUDGET_EXCEEDED' };
  }
  frames.sort((a, b) => a.id.localeCompare(b.id));
  const frozenPages = pages.map((page, index) =>
    Object.freeze({
      index,
      width: Math.max(1, page.usedWidth),
      height: Math.max(1, page.usedHeight),
      frameIds: Object.freeze(page.ids.slice().sort()),
    })
  );
  return {
    ok: true,
    atlas: Object.freeze({
      schemaVersion: 1,
      padding,
      pages: Object.freeze(frozenPages),
      frames: Object.freeze(frames),
    }),
  };
}

export function composeSpriteAtlasPage(
  atlas: SpriteAtlas,
  pageIndex: number,
  sources: ReadonlyMap<string, CanvasImageSource>,
  createCanvas: (width: number, height: number) => HTMLCanvasElement = (width, height) => {
    if (typeof document === 'undefined') throw new Error('CANVAS_FACTORY_REQUIRED');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
): HTMLCanvasElement | null {
  const page = atlas.pages[pageIndex];
  if (!page || !sources || typeof sources.get !== 'function') return null;
  const canvas = createCanvas(page.width, page.height);
  if (canvas.width !== page.width || canvas.height !== page.height) {
    throw new RangeError('ATLAS_CANVAS_DIMENSION_MISMATCH');
  }
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) throw new Error('ATLAS_CANVAS_CONTEXT_UNAVAILABLE');
  context.clearRect(0, 0, page.width, page.height);
  for (const frame of atlas.frames) {
    if (frame.page !== pageIndex) continue;
    const source = sources.get(frame.id);
    if (!source) throw new Error('ATLAS_SOURCE_MISSING:' + frame.id);
    context.drawImage(source, frame.x, frame.y, frame.width, frame.height);
    const pad = atlas.padding;
    if (pad > 0) {
      context.drawImage(source, 0, 0, 1, frame.height, frame.x - pad, frame.y, pad, frame.height);
      context.drawImage(source, frame.width - 1, 0, 1, frame.height, frame.x + frame.width, frame.y, pad, frame.height);
      context.drawImage(source, 0, 0, frame.width, 1, frame.x, frame.y - pad, frame.width, pad);
      context.drawImage(source, 0, frame.height - 1, frame.width, 1, frame.x, frame.y + frame.height, frame.width, pad);
      context.drawImage(source, 0, 0, 1, 1, frame.x - pad, frame.y - pad, pad, pad);
      context.drawImage(source, frame.width - 1, 0, 1, 1, frame.x + frame.width, frame.y - pad, pad, pad);
      context.drawImage(source, 0, frame.height - 1, 1, 1, frame.x - pad, frame.y + frame.height, pad, pad);
      context.drawImage(source, frame.width - 1, frame.height - 1, 1, 1, frame.x + frame.width, frame.y + frame.height, pad, pad);
    }
  }
  return canvas;
}

const MAX_RGBA_HASH_BYTES = 16 * 1024 * 1024;

/**
 * Bounded 32-bit FNV-1a hash over RGBA pixel slices for fast sprite/tile deduplication.
 * Throws RangeError on invalid slice bounds or buffers exceeding 16 MiB.
 */
export function hashRgbaTileBytes(
  bytes: Uint8Array,
  byteOffset = 0,
  byteLength = bytes.byteLength - byteOffset
): number {
  if (!(bytes instanceof Uint8Array)) {
    throw new TypeError('bytes must be a Uint8Array.');
  }
  if (
    !Number.isSafeInteger(byteOffset) ||
    !Number.isSafeInteger(byteLength) ||
    byteOffset < 0 ||
    byteLength < 0 ||
    byteOffset + byteLength > bytes.byteLength ||
    byteLength > MAX_RGBA_HASH_BYTES
  ) {
    throw new RangeError('Invalid or oversized RGBA tile byte slice.');
  }
  return fnv1a32Bytes(bytes, byteOffset, byteLength);
}

export interface SpritePixelFrameInput {
  id: string;
  width: number;
  height: number;
  rgba: Uint8Array;
}

export interface DeduplicatedSpriteFrame {
  id: string;
  canonicalId: string;
  width: number;
  height: number;
  hash: number;
  duplicate: boolean;
}

export interface SpriteDeduplicationResult {
  uniqueSources: SpriteSource[];
  frames: DeduplicatedSpriteFrame[];
  duplicateCount: number;
  savedBytes: number;
}

function rgbaBuffersEqual(a: Uint8Array, b: Uint8Array, expectedBytes: number): boolean {
  for (let i = 0; i < expectedBytes; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Deduplicates identical RGBA tile/animation frames by dimension + FNV-1a hash
 * with exact byte verification so duplicate sprites share a single atlas region.
 */
export function deduplicateTileFrames(
  inputs: readonly SpritePixelFrameInput[]
): SpriteDeduplicationResult {
  if (!Array.isArray(inputs) || inputs.length > MAX_SOURCES) {
    throw new RangeError('Tile frame input list is invalid or exceeds MAX_SOURCES.');
  }
  const bySignature = new Map<string, Array<{ id: string; width: number; height: number; rgba: Uint8Array; expectedBytes: number }>>();
  const uniqueSources: SpriteSource[] = [];
  const frames: DeduplicatedSpriteFrame[] = [];
  const seenIds = new Set<string>();
  let duplicateCount = 0;
  let savedBytes = 0;

  for (const frame of inputs) {
    if (
      !frame ||
      typeof frame.id !== 'string' ||
      !ID_PATTERN.test(frame.id) ||
      seenIds.has(frame.id) ||
      !Number.isSafeInteger(frame.width) ||
      !Number.isSafeInteger(frame.height) ||
      frame.width < 1 ||
      frame.height < 1 ||
      frame.width > MAX_ATLAS_SIZE ||
      frame.height > MAX_ATLAS_SIZE ||
      !(frame.rgba instanceof Uint8Array)
    ) {
      throw new RangeError(`Invalid sprite frame input: ${frame?.id ?? 'unknown'}`);
    }
    const expectedBytes = frame.width * frame.height * 4;
    if (frame.rgba.byteLength !== expectedBytes) {
      throw new RangeError(`RGBA length mismatch for ${frame.id}: expected ${expectedBytes} bytes.`);
    }
    seenIds.add(frame.id);
    const hash = hashRgbaTileBytes(frame.rgba, 0, expectedBytes);
    const key = `${frame.width}x${frame.height}:${hash}`;
    const bucket = bySignature.get(key);
    let canonicalMatch: string | null = null;
    if (bucket) {
      for (const candidate of bucket) {
        if (rgbaBuffersEqual(candidate.rgba, frame.rgba, expectedBytes)) {
          canonicalMatch = candidate.id;
          break;
        }
      }
    }
    if (canonicalMatch) {
      duplicateCount += 1;
      savedBytes += expectedBytes;
      frames.push({
        id: frame.id,
        canonicalId: canonicalMatch,
        width: frame.width,
        height: frame.height,
        hash,
        duplicate: true,
      });
    } else {
      const entry = { id: frame.id, width: frame.width, height: frame.height, rgba: frame.rgba, expectedBytes };
      if (bucket) bucket.push(entry);
      else bySignature.set(key, [entry]);
      uniqueSources.push({ id: frame.id, width: frame.width, height: frame.height });
      frames.push({
        id: frame.id,
        canonicalId: frame.id,
        width: frame.width,
        height: frame.height,
        hash,
        duplicate: false,
      });
    }
  }

  return { uniqueSources, frames, duplicateCount, savedBytes };
}

export type SpriteSliceRect = Readonly<{
  x: number;
  y: number;
  width: number;
  height: number;
}>;

export type SpriteGridSliceOptions = Readonly<{
  frameWidth?: number;
  frameHeight?: number;
  rows?: number;
  cols?: number;
  offsetX?: number;
  offsetY?: number;
  paddingX?: number;
  paddingY?: number;
}>;

export type SpriteIslandDetectOptions = Readonly<{
  alphaThreshold?: number;
  minFrameSize?: number;
  mergeDistance?: number;
}>;

/**
 * Pure grid slicer calculating bounded sprite rectangles inside a sheet.
 */
export function computeSpriteGridRects(
  sheetWidth: number,
  sheetHeight: number,
  options: SpriteGridSliceOptions = {}
): SpriteSliceRect[] {
  if (
    !Number.isSafeInteger(sheetWidth) || !Number.isSafeInteger(sheetHeight) ||
    sheetWidth < 1 || sheetHeight < 1 ||
    sheetWidth > MAX_ATLAS_SIZE || sheetHeight > MAX_ATLAS_SIZE
  ) {
    return [];
  }
  const safeInt = (val: number | undefined, fallback: number, min: number, max: number): number =>
    val !== undefined && Number.isFinite(val) ? Math.min(max, Math.max(min, Math.floor(val))) : fallback;
  const offsetX = safeInt(options.offsetX, 0, 0, MAX_ATLAS_SIZE);
  const offsetY = safeInt(options.offsetY, 0, 0, MAX_ATLAS_SIZE);
  const paddingX = safeInt(options.paddingX, 0, 0, MAX_ATLAS_SIZE);
  const paddingY = safeInt(options.paddingY, 0, 0, MAX_ATLAS_SIZE);
  const cols = options.cols !== undefined && Number.isFinite(options.cols) && options.cols > 0 ? Math.min(256, Math.floor(options.cols)) : 0;
  const rows = options.rows !== undefined && Number.isFinite(options.rows) && options.rows > 0 ? Math.min(256, Math.floor(options.rows)) : 0;
  const fw = options.frameWidth !== undefined && Number.isFinite(options.frameWidth) && options.frameWidth > 0
    ? Math.min(MAX_ATLAS_SIZE, Math.max(1, Math.floor(options.frameWidth)))
    : cols > 0
      ? Math.max(1, Math.floor((sheetWidth - offsetX - Math.max(0, cols - 1) * paddingX) / cols))
      : 32;
  const fh = options.frameHeight !== undefined && Number.isFinite(options.frameHeight) && options.frameHeight > 0
    ? Math.min(MAX_ATLAS_SIZE, Math.max(1, Math.floor(options.frameHeight)))
    : rows > 0
      ? Math.max(1, Math.floor((sheetHeight - offsetY - Math.max(0, rows - 1) * paddingY) / rows))
      : 32;
  const stepX = fw + paddingX;
  const stepY = fh + paddingY;
  if (stepX <= 0 || stepY <= 0) return [];

  const rects: SpriteSliceRect[] = [];
  for (let y = offsetY; y + fh <= sheetHeight && rects.length < MAX_SOURCES; y += stepY) {
    for (let x = offsetX; x + fw <= sheetWidth && rects.length < MAX_SOURCES; x += stepX) {
      rects.push({ x, y, width: fw, height: fh });
    }
  }
  return rects;
}

/**
 * Computes tight alpha-trimmed sub-rectangle inside an RGBA sprite frame.
 */
export function trimRgbaRectAlpha(
  rgba: Uint8Array,
  sheetWidth: number,
  sheetHeight: number,
  rect: SpriteSliceRect,
  alphaThreshold = 10
): SpriteSliceRect | null {
  if (
    !(rgba instanceof Uint8Array) ||
    !Number.isSafeInteger(sheetWidth) || !Number.isSafeInteger(sheetHeight) ||
    sheetWidth < 1 || sheetHeight < 1 ||
    sheetWidth > MAX_ATLAS_SIZE || sheetHeight > MAX_ATLAS_SIZE ||
    rgba.byteLength !== sheetWidth * sheetHeight * 4
  ) {
    return null;
  }
  if (
    !rect ||
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height)
  ) {
    return null;
  }
  const safeThreshold = clampInt(alphaThreshold, 0, 254, 10);
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(sheetWidth, Math.floor(rect.x + rect.width));
  const y1 = Math.min(sheetHeight, Math.floor(rect.y + rect.height));
  if (x1 <= x0 || y1 <= y0) return null;

  let minX = x1;
  let minY = y1;
  let maxX = -1;
  let maxY = -1;
  for (let y = y0; y < y1; y += 1) {
    const rowOff = y * sheetWidth;
    for (let x = x0; x < x1; x += 1) {
      if ((rgba[(rowOff + x) * 4 + 3] ?? 0) > safeThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

/**
 * Pure iterative BFS connected-component alpha island detector ported from LiteMber SpriteSheetSlicerEngine.
 * Bounded to <= MAX_ATLAS_SIZE dimensions so memory remains predictable on mobile/Node runtimes.
 */
export function detectRgbaSpriteIslands(
  rgba: Uint8Array,
  width: number,
  height: number,
  options: SpriteIslandDetectOptions = {}
): SpriteSliceRect[] {
  if (
    !(rgba instanceof Uint8Array) ||
    !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
    width < 1 || height < 1 ||
    width > MAX_ATLAS_SIZE || height > MAX_ATLAS_SIZE ||
    rgba.byteLength !== width * height * 4
  ) {
    return [];
  }
  const alphaThresh = clampInt(options.alphaThreshold, 0, 254, 10);
  const minSize = clampInt(options.minFrameSize, 1, 256, 4);
  const mergeDist = clampInt(options.mergeDistance, 0, 32, 1);

  const totalPixels = width * height;
  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  const boxes: Array<{ minX: number; minY: number; maxX: number; maxY: number }> = [];

  for (let y = 0; y < height && boxes.length < MAX_SOURCES; y += 1) {
    for (let x = 0; x < width && boxes.length < MAX_SOURCES; x += 1) {
      const startIdx = y * width + x;
      if (visited[startIdx] !== 0) continue;
      if ((rgba[startIdx * 4 + 3] ?? 0) <= alphaThresh) continue;

      let qHead = 0;
      let qTail = 0;
      queue[qTail++] = startIdx;
      visited[startIdx] = 1;

      let minX = x;
      let minY = y;
      let maxX = x;
      let maxY = y;

      while (qHead < qTail) {
        const curr = queue[qHead++]!;
        const cx = curr % width;
        const cy = Math.floor(curr / width);
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const left = cx > 0 ? curr - 1 : -1;
        const right = cx + 1 < width ? curr + 1 : -1;
        const up = cy > 0 ? curr - width : -1;
        const down = cy + 1 < height ? curr + width : -1;

        if (left >= 0 && visited[left] === 0 && (rgba[left * 4 + 3] ?? 0) > alphaThresh) {
          visited[left] = 1;
          queue[qTail++] = left;
        }
        if (right >= 0 && visited[right] === 0 && (rgba[right * 4 + 3] ?? 0) > alphaThresh) {
          visited[right] = 1;
          queue[qTail++] = right;
        }
        if (up >= 0 && visited[up] === 0 && (rgba[up * 4 + 3] ?? 0) > alphaThresh) {
          visited[up] = 1;
          queue[qTail++] = up;
        }
        if (down >= 0 && visited[down] === 0 && (rgba[down * 4 + 3] ?? 0) > alphaThresh) {
          visited[down] = 1;
          queue[qTail++] = down;
        }
      }

      if (maxX - minX + 1 >= minSize && maxY - minY + 1 >= minSize) {
        boxes.push({ minX, minY, maxX, maxY });
      }
    }
  }

  if (mergeDist > 0 && boxes.length > 1) {
    let mergedAny = true;
    while (mergedAny) {
      mergedAny = false;
      for (let i = 0; i < boxes.length; i += 1) {
        const a = boxes[i]!;
        for (let j = i + 1; j < boxes.length; j += 1) {
          const b = boxes[j]!;
          const overlaps =
            a.minX - mergeDist <= b.maxX &&
            a.maxX + mergeDist >= b.minX &&
            a.minY - mergeDist <= b.maxY &&
            a.maxY + mergeDist >= b.minY;
          if (overlaps) {
            a.minX = Math.min(a.minX, b.minX);
            a.minY = Math.min(a.minY, b.minY);
            a.maxX = Math.max(a.maxX, b.maxX);
            a.maxY = Math.max(a.maxY, b.maxY);
            boxes.splice(j, 1);
            j -= 1;
            mergedAny = true;
          }
        }
      }
    }
  }

  return boxes.map((box) => ({
    x: box.minX,
    y: box.minY,
    width: box.maxX - box.minX + 1,
    height: box.maxY - box.minY + 1,
  }));
}

