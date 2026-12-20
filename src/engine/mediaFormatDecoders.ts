/**
 * Mungil Engine V7 — Pure-TypeScript Bounded Media & 3D Format Decoders + SVG Sanitizer.
 *
 * Complements `assetIntake.ts` and `browserMediaDecoder.ts` with deterministic, headless-safe,
 * memory-bounded parsers/decoders for:
 *  1) GIF87a / GIF89a (bounded metadata parsing + lazy multi-frame RGBA compositor)
 *  2) BMP (24-bit & 32-bit uncompressed DIB RGBA decode, bottom-up & top-down)
 *  3) SVG Sanitizer & Inspector (strips active content, event handlers, unsafe URIs)
 *  4) Video Container Inspector (MP4 ISO BMFF `ftyp`/`moov`/`mvhd` & WebM EBML)
 *  5) 3D Mesh Parsers for STL (binary + ASCII) and PLY (ASCII) into bounded Float32Arrays
 */

import { clampByte, readU32BE } from './runtime/core.ts';

export const MAX_MEDIA_DECODE_BYTES = 16 * 1024 * 1024;
export const MAX_DECODE_DIMENSION = 4096;
export const MAX_DECODE_PIXELS = 4_194_304; // 2048x2048 mobile-safe cap
export const MAX_GIF_FRAMES = 120;
export const MAX_SVG_BYTES = 4 * 1024 * 1024;
export const MAX_MESH_TRIANGLES = 200_000;
export const MAX_MESH_VERTICES = 200_000;

function readU16LE(b: Uint8Array, o: number): number {
  return (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8);
}

function readU32LE(b: Uint8Array, o: number): number {
  return (
    ((b[o] ?? 0) |
      ((b[o + 1] ?? 0) << 8) |
      ((b[o + 2] ?? 0) << 16) |
      ((b[o + 3] ?? 0) << 24)) >>>
    0
  );
}

function readI32LE(b: Uint8Array, o: number): number {
  return readU32LE(b, o) | 0;
}

function readAscii(b: Uint8Array, o: number, len: number): string {
  let out = '';
  const end = Math.min(b.length, o + len);
  for (let i = o; i < end; i += 1) {
    out += String.fromCharCode(b[i]!);
  }
  return out;
}

// ============================================================================
// 1. GIF87a / GIF89a Inspector & Pure-TS LZW First-Frame RGBA Decoder
// ============================================================================

export interface GifDecodeResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly version: 'GIF87a' | 'GIF89a' | 'unknown';
  readonly width: number;
  readonly height: number;
  readonly frameCount: number;
  readonly totalDurationMs: number;
  readonly frameDelaysMs: readonly number[];
  readonly frameDisposalMethods: readonly number[];
  readonly loopCount: number | null;
  readonly hasTransparency: boolean;
  readonly rgba: Uint8ClampedArray;
}

function lzwDecodeGifIndices(
  compressed: Uint8Array,
  minCodeSize: number,
  expectedPixels: number
): Uint8Array | null {
  if (minCodeSize < 2 || minCodeSize > 11) return null;
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const maxTable = 4096;

  const prefix = new Int32Array(maxTable);
  const suffix = new Uint8Array(maxTable);
  const stack = new Uint8Array(maxTable);

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let oldCode = -1;
  let firstChar = 0;

  for (let i = 0; i < clearCode; i += 1) {
    prefix[i] = -1;
    suffix[i] = i;
  }

  const out = new Uint8Array(expectedPixels);
  let outPos = 0;

  let bitBuf = 0;
  let bitCount = 0;
  let bytePos = 0;
  let guardSteps = 0;
  const maxSteps = Math.max(4096, expectedPixels * 4 + 4096);

  const readCode = (): number => {
    while (bitCount < codeSize && bytePos < compressed.length) {
      bitBuf |= compressed[bytePos++]! << bitCount;
      bitCount += 8;
    }
    if (bitCount < codeSize) return -1;
    const mask = (1 << codeSize) - 1;
    const code = bitBuf & mask;
    bitBuf >>>= codeSize;
    bitCount -= codeSize;
    return code;
  };

  let eoiSeen = false;
  while (guardSteps < maxSteps) {
    guardSteps += 1;
    const code = readCode();
    if (code < 0) break;
    if (code === eoiCode) {
      eoiSeen = true;
      break;
    }

    if (code === clearCode) {
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
      oldCode = -1;
      continue;
    }

    if (oldCode === -1) {
      if (code >= clearCode || outPos >= expectedPixels) return null;
      out[outPos++] = suffix[code]!;
      oldCode = code;
      firstChar = code;
      continue;
    }

    let inCode = code;
    let sp = 0;
    if (code === nextCode) {
      stack[sp++] = firstChar;
      inCode = oldCode;
    } else if (code > nextCode) {
      return null;
    }

    let chainGuard = 0;
    while (inCode >= clearCode && chainGuard < maxTable) {
      chainGuard += 1;
      if (sp >= maxTable) return null;
      stack[sp++] = suffix[inCode]!;
      inCode = prefix[inCode]!;
      if (inCode < 0) return null;
    }
    firstChar = suffix[inCode]!;
    if (sp >= maxTable) return null;
    stack[sp++] = firstChar;
    if (outPos + sp > expectedPixels) return null;

    while (sp > 0) {
      out[outPos++] = stack[--sp]!;
    }

    if (nextCode < maxTable) {
      prefix[nextCode] = oldCode;
      suffix[nextCode] = firstChar;
      nextCode += 1;
      if (nextCode === (1 << codeSize) && codeSize < 12) {
        codeSize += 1;
      }
    }
    oldCode = code;
  }

  return eoiSeen && outPos === expectedPixels ? out : null;
}

interface GifFrameData {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly interlaced: boolean;
  readonly palette: Uint8Array;
  readonly lzwMinCodeSize: number;
  readonly compressedBlocks: readonly Uint8Array[];
  readonly compressedLength: number;
  readonly transparentIndex: number;
  readonly delayMs: number;
  readonly disposalMethod: number;
}

interface ParsedGifStructure {
  readonly ok: true;
  readonly version: 'GIF87a' | 'GIF89a';
  readonly width: number;
  readonly height: number;
  readonly frameCount: number;
  readonly totalDurationMs: number;
  readonly frameDelaysMs: readonly number[];
  readonly frameDisposalMethods: readonly number[];
  readonly loopCount: number | null;
  readonly hasTransparency: boolean;
  readonly backgroundIndex: number;
  readonly globalPalette: Uint8Array | null;
  readonly frames: readonly GifFrameData[];
}

type GifStructureResult = ParsedGifStructure | { readonly ok: false; readonly reason: string };

export interface GifFrameDecoderInfo {
  readonly version: 'GIF87a' | 'GIF89a';
  readonly width: number;
  readonly height: number;
  readonly frameCount: number;
  readonly totalDurationMs: number;
  readonly frameDelaysMs: readonly number[];
  readonly frameDisposalMethods: readonly number[];
  readonly loopCount: number | null;
  readonly hasTransparency: boolean;
}

export interface GifCompositedFrame {
  readonly index: number;
  readonly delayMs: number;
  readonly disposalMethod: number;
  /**
   * Borrowed compositor canvas. It is reused and may change on the next call to
   * nextFrame(), reset(), or dispose(); consumers must draw/copy it immediately.
   */
  readonly rgba: Uint8ClampedArray;
}

export type GifFrameDecodeStep =
  | { readonly ok: true; readonly frame: GifCompositedFrame }
  | { readonly ok: false; readonly reason: string };

export interface GifFrameDecoder {
  readonly info: GifFrameDecoderInfo;
  /** Returns null after the last frame; returned RGBA storage is reused. */
  nextFrame(): GifFrameDecodeStep | null;
  /** Rewinds to frame zero and clears the canvas; returns false after dispose. */
  reset(): boolean;
  /** Releases frame descriptors and compressed sub-block references. */
  dispose(): void;
}

export type GifFrameDecoderCreateResult =
  | { readonly ok: true; readonly decoder: GifFrameDecoder }
  | { readonly ok: false; readonly reason: string };

const MAX_GIF_SUBBLOCKS = 131_072;
const MAX_GIF_FRAME_COMPRESSED_BYTES = 8 * 1024 * 1024;
const MAX_GIF_PREVIOUS_DISPOSAL_BACKUP_BYTES = 4 * 1024 * 1024;

function parseGifStructure(bytes: Uint8Array): GifStructureResult {
  const fail = (reason: string): GifStructureResult => ({ ok: false, reason });

  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 14) return fail('GIF_TOO_SHORT');
  if (bytes.byteLength > MAX_MEDIA_DECODE_BYTES) return fail('GIF_EXCEEDS_MAX_BYTES');

  const sig = readAscii(bytes, 0, 6);
  if (sig !== 'GIF87a' && sig !== 'GIF89a') return fail('GIF_INVALID_MAGIC');

  const width = readU16LE(bytes, 6);
  const height = readU16LE(bytes, 8);
  if (width < 1 || height < 1 || width > MAX_DECODE_DIMENSION || height > MAX_DECODE_DIMENSION) {
    return fail('GIF_INVALID_DIMENSIONS');
  }
  if (width * height > MAX_DECODE_PIXELS) return fail('GIF_EXCEEDS_MAX_PIXELS');

  const packed = bytes[10]!;
  const hasGct = (packed & 0x80) !== 0;
  const gctSize = hasGct ? 1 << ((packed & 0x07) + 1) : 0;
  const backgroundIndex = bytes[11]!;

  let cursor = 13;
  let globalPalette: Uint8Array | null = null;
  if (hasGct) {
    const gctBytes = gctSize * 3;
    if (cursor + gctBytes > bytes.length) return fail('GIF_TRUNCATED_GCT');
    globalPalette = bytes.subarray(cursor, cursor + gctBytes);
    cursor += gctBytes;
  }

  let frameCount = 0;
  let totalFramePixels = 0;
  let totalDurationMs = 0;
  let totalSubBlocks = 0;
  const frameDelaysMs: number[] = [];
  const frameDisposalMethods: number[] = [];
  const frames: GifFrameData[] = [];
  let loopCount: number | null = null;
  let hasTransparency = false;

  let pendingDelayMs = 100;
  let pendingDisposalMethod = 0;
  let pendingTransparentIndex = -1;
  let trailerSeen = false;

  const walkSubBlocks = (onFirstBlock?: (block: Uint8Array) => void): boolean => {
    let firstBlock = true;
    while (cursor < bytes.length) {
      const len = bytes[cursor++]!;
      if (len === 0) return true;
      totalSubBlocks += 1;
      if (totalSubBlocks > MAX_GIF_SUBBLOCKS || cursor + len > bytes.length) return false;
      const block = bytes.subarray(cursor, cursor + len);
      if (firstBlock) {
        onFirstBlock?.(block);
        firstBlock = false;
      }
      cursor += len;
    }
    return false;
  };

  while (cursor < bytes.length) {
    const marker = bytes[cursor++]!;
    if (marker === 0x3b) {
      trailerSeen = true;
      if (cursor !== bytes.length) return fail('GIF_TRAILING_DATA');
      break;
    }

    if (marker === 0x21) {
      if (cursor >= bytes.length) return fail('GIF_TRUNCATED_EXTENSION');
      const label = bytes[cursor++]!;

      if (label === 0xf9) {
        if (cursor >= bytes.length) return fail('GIF_TRUNCATED_GCE');
        const blockSize = bytes[cursor++]!;
        if (blockSize !== 4) return fail('GIF_INVALID_GCE_BLOCK_SIZE');
        if (cursor + blockSize + 1 > bytes.length) return fail('GIF_TRUNCATED_GCE');

        const gcePacked = bytes[cursor++]!;
        if ((gcePacked & 0xe0) !== 0) return fail('GIF_INVALID_GCE_FLAGS');
        const disposalMethod = (gcePacked >>> 2) & 0x07;
        if (disposalMethod > 3) return fail('GIF_UNSUPPORTED_DISPOSAL_METHOD');
        const delayCs = readU16LE(bytes, cursor);
        cursor += 2;
        const transparentIdx = bytes[cursor++]!;
        const terminator = bytes[cursor++]!;
        if (terminator !== 0) return fail('GIF_INVALID_GCE_TERMINATOR');

        pendingDelayMs = delayCs > 0 ? delayCs * 10 : 100;
        pendingDisposalMethod = disposalMethod;
        pendingTransparentIndex = (gcePacked & 0x01) !== 0 ? transparentIdx : -1;
        if (pendingTransparentIndex >= 0) hasTransparency = true;
      } else if (label === 0xff) {
        if (cursor >= bytes.length) return fail('GIF_TRUNCATED_APP_EXT');
        const appLen = bytes[cursor++]!;
        if (appLen !== 11) return fail('GIF_INVALID_APP_HEADER_SIZE');
        if (cursor + appLen > bytes.length) return fail('GIF_TRUNCATED_APP_ID');
        const appId = readAscii(bytes, cursor, appLen);
        cursor += appLen;
        const firstDataBlocks: Uint8Array[] = [];
        if (!walkSubBlocks((block) => { firstDataBlocks.push(block); })) {
          return fail('GIF_TRUNCATED_APP_SUBBLOCK');
        }
        const firstDataBlock = firstDataBlocks[0];
        if ((appId === 'NETSCAPE2.0' || appId === 'ANIMEXTS1.0') &&
            firstDataBlock !== undefined && firstDataBlock.length >= 3 && firstDataBlock[0] === 1) {
          loopCount = readU16LE(firstDataBlock, 1);
        }
      } else if (label === 0xfe) {
        if (!walkSubBlocks()) return fail('GIF_TRUNCATED_EXT_SUBBLOCK');
      } else if (label === 0x01) {
        if (cursor >= bytes.length || bytes[cursor++] !== 12) {
          return fail('GIF_INVALID_PLAIN_TEXT_HEADER');
        }
        if (cursor + 12 > bytes.length) return fail('GIF_TRUNCATED_PLAIN_TEXT_HEADER');
        cursor += 12;
        if (!walkSubBlocks()) return fail('GIF_TRUNCATED_PLAIN_TEXT_DATA');
        // A preceding GCE applies to the plain-text rendering block, not the next image.
        pendingDelayMs = 100;
        pendingDisposalMethod = 0;
        pendingTransparentIndex = -1;
      } else {
        return fail('GIF_UNSUPPORTED_EXTENSION');
      }
      continue;
    }

    if (marker !== 0x2c) {
      if (marker === 0x00) continue;
      return fail('GIF_INVALID_BLOCK_MARKER');
    }

    if (frameCount >= MAX_GIF_FRAMES) return fail('GIF_EXCEEDS_MAX_FRAMES');
    if (cursor + 9 > bytes.length) return fail('GIF_TRUNCATED_IMAGE_DESC');

    const left = readU16LE(bytes, cursor);
    const top = readU16LE(bytes, cursor + 2);
    const frameWidth = readU16LE(bytes, cursor + 4);
    const frameHeight = readU16LE(bytes, cursor + 6);
    const descriptorPacked = bytes[cursor + 8]!;
    if ((descriptorPacked & 0x18) !== 0) return fail('GIF_INVALID_IMAGE_DESCRIPTOR_FLAGS');
    cursor += 9;

    if (
      frameWidth < 1 ||
      frameHeight < 1 ||
      frameWidth > MAX_DECODE_DIMENSION ||
      frameHeight > MAX_DECODE_DIMENSION
    ) return fail('GIF_INVALID_FRAME_DIMENSIONS');

    const framePixels = frameWidth * frameHeight;
    if (framePixels > MAX_DECODE_PIXELS) return fail('GIF_FRAME_EXCEEDS_MAX_PIXELS');
    if (left + frameWidth > width || top + frameHeight > height) {
      return fail('GIF_FRAME_OUT_OF_BOUNDS');
    }
    if (totalFramePixels > MAX_DECODE_PIXELS - framePixels) {
      return fail('GIF_EXCEEDS_MAX_TOTAL_FRAME_PIXELS');
    }
    if (pendingDisposalMethod === 3 &&
        framePixels * 4 > MAX_GIF_PREVIOUS_DISPOSAL_BACKUP_BYTES) {
      return fail('GIF_PREVIOUS_DISPOSAL_EXCEEDS_MEMORY_BUDGET');
    }
    totalFramePixels += framePixels;

    const hasLocalPalette = (descriptorPacked & 0x80) !== 0;
    const interlaced = (descriptorPacked & 0x40) !== 0;
    const localPaletteSize = hasLocalPalette ? 1 << ((descriptorPacked & 0x07) + 1) : 0;
    let palette = globalPalette;
    if (hasLocalPalette) {
      const paletteBytes = localPaletteSize * 3;
      if (cursor + paletteBytes > bytes.length) return fail('GIF_TRUNCATED_LCT');
      palette = bytes.subarray(cursor, cursor + paletteBytes);
      cursor += paletteBytes;
    }
    if (!palette || palette.length < 6) return fail('GIF_MISSING_COLOR_TABLE');

    if (cursor >= bytes.length) return fail('GIF_MISSING_LZW_MIN_SIZE');
    const lzwMinCodeSize = bytes[cursor++]!;
    if (lzwMinCodeSize < 2 || lzwMinCodeSize > 8) {
      return fail('GIF_INVALID_LZW_MIN_CODE_SIZE');
    }

    const compressedBlocks: Uint8Array[] = [];
    let compressedLength = 0;
    let imageDataTerminated = false;
    while (cursor < bytes.length) {
      const subLen = bytes[cursor++]!;
      if (subLen === 0) {
        imageDataTerminated = true;
        break;
      }
      totalSubBlocks += 1;
      if (totalSubBlocks > MAX_GIF_SUBBLOCKS || cursor + subLen > bytes.length) {
        return fail('GIF_TRUNCATED_IMAGE_DATA');
      }
      compressedLength += subLen;
      if (compressedLength > MAX_GIF_FRAME_COMPRESSED_BYTES) {
        return fail('GIF_COMPRESSED_FRAME_EXCEEDS_MEMORY_BUDGET');
      }
      compressedBlocks.push(bytes.subarray(cursor, cursor + subLen));
      cursor += subLen;
    }
    if (!imageDataTerminated) return fail('GIF_TRUNCATED_IMAGE_DATA');
    if (compressedLength === 0) return fail('GIF_EMPTY_IMAGE_DATA');

    const frameDelayMs = pendingDelayMs;
    const frameDisposalMethod = pendingDisposalMethod;
    frames.push({
      left,
      top,
      width: frameWidth,
      height: frameHeight,
      interlaced,
      palette,
      lzwMinCodeSize,
      compressedBlocks,
      compressedLength,
      transparentIndex: pendingTransparentIndex,
      delayMs: frameDelayMs,
      disposalMethod: frameDisposalMethod,
    });

    frameCount += 1;
    totalDurationMs += frameDelayMs;
    frameDelaysMs.push(frameDelayMs);
    frameDisposalMethods.push(frameDisposalMethod);
    pendingDelayMs = 100;
    pendingDisposalMethod = 0;
    pendingTransparentIndex = -1;
  }

  if (!trailerSeen) return fail('GIF_MISSING_TRAILER');
  if (frameCount === 0) return fail('GIF_NO_IMAGE_FRAMES');

  return {
    ok: true,
    version: sig,
    width,
    height,
    frameCount,
    totalDurationMs,
    frameDelaysMs,
    frameDisposalMethods,
    loopCount,
    hasTransparency,
    backgroundIndex,
    globalPalette,
    frames,
  };
}

function mapGifInterlacedRow(rowIndex: number, frameHeight: number): number {
  const passStarts = [0, 4, 2, 1];
  const passSteps = [8, 8, 4, 2];
  let accumulated = 0;
  for (let pass = 0; pass < 4; pass += 1) {
    const count = Math.ceil(Math.max(0, frameHeight - passStarts[pass]!) / passSteps[pass]!);
    if (rowIndex < accumulated + count) {
      return passStarts[pass]! + (rowIndex - accumulated) * passSteps[pass]!;
    }
    accumulated += count;
  }
  return rowIndex;
}

function decodeGifFrameIndices(frame: GifFrameData): Uint8Array | null {
  const compressed = new Uint8Array(frame.compressedLength);
  let offset = 0;
  for (const block of frame.compressedBlocks) {
    compressed.set(block, offset);
    offset += block.length;
  }
  return lzwDecodeGifIndices(compressed, frame.lzwMinCodeSize, frame.width * frame.height);
}

/**
 * Creates a lazy, memory-bounded compositor. Each call decodes only the requested
 * frame; the returned RGBA canvas is reused and is valid only until the next call.
 * Dispose the decoder when the asset is switched or the preview is closed.
 */
export function createGifFrameDecoder(bytes: Uint8Array): GifFrameDecoderCreateResult {
  const parsed = parseGifStructure(bytes);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };

  const info: GifFrameDecoderInfo = Object.freeze({
    version: parsed.version,
    width: parsed.width,
    height: parsed.height,
    frameCount: parsed.frameCount,
    totalDurationMs: parsed.totalDurationMs,
    frameDelaysMs: Object.freeze(parsed.frameDelaysMs.slice()),
    frameDisposalMethods: Object.freeze(parsed.frameDisposalMethods.slice()),
    loopCount: parsed.loopCount,
    hasTransparency: parsed.hasTransparency,
  });

  const rgba = new Uint8ClampedArray(parsed.width * parsed.height * 4);
  const frames = parsed.frames as GifFrameData[];
  let frameIndex = 0;
  let previousFrame: GifFrameData | null = null;
  let previousRestore: Uint8ClampedArray | null = null;
  let disposed = false;
  const close = (): void => {
    disposed = true;
    frames.length = 0;
    previousFrame = null;
    previousRestore = null;
  };

  const copyFrameRect = (frame: GifFrameData): Uint8ClampedArray => {
    const snapshot = new Uint8ClampedArray(frame.width * frame.height * 4);
    const rowBytes = frame.width * 4;
    for (let row = 0; row < frame.height; row += 1) {
      const sourceStart = ((frame.top + row) * parsed.width + frame.left) * 4;
      snapshot.set(rgba.subarray(sourceStart, sourceStart + rowBytes), row * rowBytes);
    }
    return snapshot;
  };

  const restoreFrameRect = (frame: GifFrameData, snapshot: Uint8ClampedArray): void => {
    const rowBytes = frame.width * 4;
    for (let row = 0; row < frame.height; row += 1) {
      const targetStart = ((frame.top + row) * parsed.width + frame.left) * 4;
      rgba.set(snapshot.subarray(row * rowBytes, (row + 1) * rowBytes), targetStart);
    }
  };

  const clearFrameRectToBackground = (frame: GifFrameData): void => {
    const transparentBackground =
      frame.transparentIndex >= 0 && frame.transparentIndex === parsed.backgroundIndex;
    const backgroundOffset = parsed.backgroundIndex * 3;
    const canUseBackgroundColor =
      !transparentBackground &&
      parsed.globalPalette !== null &&
      backgroundOffset + 2 < parsed.globalPalette.length;
    for (let row = 0; row < frame.height; row += 1) {
      const start = ((frame.top + row) * parsed.width + frame.left) * 4;
      if (!canUseBackgroundColor) {
        rgba.fill(0, start, start + frame.width * 4);
        continue;
      }
      const red = parsed.globalPalette![backgroundOffset]!;
      const green = parsed.globalPalette![backgroundOffset + 1]!;
      const blue = parsed.globalPalette![backgroundOffset + 2]!;
      for (let column = 0; column < frame.width; column += 1) {
        const offset = start + column * 4;
        rgba[offset] = red;
        rgba[offset + 1] = green;
        rgba[offset + 2] = blue;
        rgba[offset + 3] = 255;
      }
    }
  };

  const nextFrame = (): GifFrameDecodeStep | null => {
    if (disposed) return { ok: false, reason: 'GIF_DECODER_CLOSED' };
    if (frameIndex >= frames.length) return null;

    if (previousFrame) {
      if (previousFrame.disposalMethod === 2) {
        clearFrameRectToBackground(previousFrame);
      } else if (previousFrame.disposalMethod === 3 && previousRestore) {
        restoreFrameRect(previousFrame, previousRestore);
      }
    }
    previousFrame = null;
    previousRestore = null;

    const frame = frames[frameIndex]!;
    const restore = frame.disposalMethod === 3 ? copyFrameRect(frame) : null;
    const indices = decodeGifFrameIndices(frame);
    if (!indices) {
      close();
      return { ok: false, reason: 'GIF_LZW_DECODE_FAILED' };
    }

    for (let row = 0; row < frame.height; row += 1) {
      const destinationY = frame.top + (frame.interlaced
        ? mapGifInterlacedRow(row, frame.height)
        : row);
      for (let column = 0; column < frame.width; column += 1) {
        const colorIndex = indices[row * frame.width + column]!;
        if (colorIndex === frame.transparentIndex) continue;
        const colorOffset = colorIndex * 3;
        if (colorOffset + 2 >= frame.palette.length) {
          close();
          return { ok: false, reason: 'GIF_PALETTE_INDEX_OUT_OF_RANGE' };
        }
        const destinationOffset = (destinationY * parsed.width + frame.left + column) * 4;
        rgba[destinationOffset] = frame.palette[colorOffset]!;
        rgba[destinationOffset + 1] = frame.palette[colorOffset + 1]!;
        rgba[destinationOffset + 2] = frame.palette[colorOffset + 2]!;
        rgba[destinationOffset + 3] = 255;
      }
    }

    previousFrame = frame;
    previousRestore = restore;
    const result: GifCompositedFrame = {
      index: frameIndex,
      delayMs: frame.delayMs,
      disposalMethod: frame.disposalMethod,
      rgba,
    };
    frameIndex += 1;
    return { ok: true, frame: result };
  };

  const decoder: GifFrameDecoder = {
    info,
    nextFrame,
    reset: () => {
      if (disposed) return false;
      rgba.fill(0);
      frameIndex = 0;
      previousFrame = null;
      previousRestore = null;
      return true;
    },
    dispose: close,
  };

  return { ok: true, decoder };
}

export function inspectAndDecodeGifBytes(bytes: Uint8Array): GifDecodeResult {
  const fail = (reason: string): GifDecodeResult => ({
    ok: false,
    reason,
    version: 'unknown',
    width: 0,
    height: 0,
    frameCount: 0,
    totalDurationMs: 0,
    frameDelaysMs: [],
    frameDisposalMethods: [],
    loopCount: null,
    hasTransparency: false,
    rgba: new Uint8ClampedArray(0),
  });

  const created = createGifFrameDecoder(bytes);
  if (!created.ok) return fail(created.reason);
  const first = created.decoder.nextFrame();
  if (!first || !first.ok) {
    created.decoder.dispose();
    return fail(first?.reason ?? 'GIF_NO_IMAGE_FRAMES');
  }

  const info = created.decoder.info;
  const rgba = first.frame.rgba;
  created.decoder.dispose();
  return {
    ok: true,
    ...info,
    rgba,
  };
}

// ============================================================================
// 2. Pure-TS Bounded BMP (24-bit & 32-bit DIB) RGBA Decoder
// ============================================================================

export interface BmpDecodeResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly width: number;
  readonly height: number;
  readonly bitsPerPixel: number;
  readonly rgba: Uint8ClampedArray;
}

export function decodeBmpToRgba(bytes: Uint8Array): BmpDecodeResult {
  const fail = (reason: string): BmpDecodeResult => ({
    ok: false,
    reason,
    width: 0,
    height: 0,
    bitsPerPixel: 0,
    rgba: new Uint8ClampedArray(0),
  });

  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 54) return fail('BMP_TOO_SHORT');
  if (bytes.byteLength > MAX_MEDIA_DECODE_BYTES) return fail('BMP_EXCEEDS_MAX_BYTES');
  if (bytes[0] !== 0x42 || bytes[1] !== 0x4d) return fail('BMP_INVALID_MAGIC');

  const pixelOffset = readU32LE(bytes, 10);
  const dibSize = readU32LE(bytes, 14);
  if (dibSize < 40 || dibSize > bytes.byteLength - 14) return fail('BMP_INVALID_HEADER');

  const rawWidth = readI32LE(bytes, 18);
  const rawHeight = readI32LE(bytes, 22);
  const planes = readU16LE(bytes, 26);
  const bpp = readU16LE(bytes, 28);
  const compression = readU32LE(bytes, 30);
  if (planes !== 1) return fail('BMP_INVALID_PLANES');
  if (bpp !== 16 && bpp !== 24 && bpp !== 32) return fail(`BMP_UNSUPPORTED_BPP:${bpp}`);
  if (compression !== 0 && compression !== 3) return fail(`BMP_UNSUPPORTED_COMPRESSION:${compression}`);
  if (compression === 3 && bpp === 24) return fail('BMP_UNSUPPORTED_BITFIELDS_BPP');

  const width = rawWidth;
  const topDown = rawHeight < 0;
  if (rawHeight === -0x80000000) return fail('BMP_INVALID_DIMENSIONS');
  const height = Math.abs(rawHeight);
  if (width < 1 || height < 1 || width > MAX_DECODE_DIMENSION || height > MAX_DECODE_DIMENSION) {
    return fail('BMP_INVALID_DIMENSIONS');
  }
  if (width * height > MAX_DECODE_PIXELS) return fail('BMP_EXCEEDS_MAX_PIXELS');

  let redMask = bpp === 16 ? 0x7c00 : 0x00ff0000;
  let greenMask = bpp === 16 ? 0x03e0 : 0x0000ff00;
  let blueMask = bpp === 16 ? 0x001f : 0x000000ff;
  let alphaMask = 0;
  let minimumPixelOffset = 14 + dibSize;

  if (compression === 3) {
    if (dibSize === 40) {
      if (bytes.byteLength < 66) return fail('BMP_TRUNCATED_BITFIELDS');
      redMask = readU32LE(bytes, 54);
      greenMask = readU32LE(bytes, 58);
      blueMask = readU32LE(bytes, 62);
      minimumPixelOffset += 12;
    } else if (dibSize >= 52) {
      redMask = readU32LE(bytes, 54);
      greenMask = readU32LE(bytes, 58);
      blueMask = readU32LE(bytes, 62);
      if (dibSize >= 56) alphaMask = readU32LE(bytes, 66);
    } else {
      return fail('BMP_INVALID_BITFIELDS_HEADER');
    }
  } else if (bpp === 32 && dibSize >= 56) {
    // V3/V4/V5 32-bit BI_RGB files may carry an explicit alpha mask.
    alphaMask = readU32LE(bytes, 66);
  }

  const pixelMask = bpp === 32 ? 0xffffffff : 0xffff;
  const validChannelMask = (mask: number): boolean => {
    if (mask === 0 || (bpp === 16 && mask > pixelMask)) return false;
    let shift = 0;
    while (shift < 32 && ((mask >>> shift) & 1) === 0) shift += 1;
    const normalized = mask >>> shift;
    return shift < bpp && (((normalized & (normalized + 1)) >>> 0) === 0);
  };
  if (![redMask, greenMask, blueMask].every(validChannelMask) ||
      (alphaMask !== 0 && !validChannelMask(alphaMask)) ||
      (redMask & greenMask) !== 0 ||
      (redMask & blueMask) !== 0 ||
      (greenMask & blueMask) !== 0 ||
      (alphaMask !== 0 && ((alphaMask & redMask) !== 0 ||
        (alphaMask & greenMask) !== 0 || (alphaMask & blueMask) !== 0))) {
    return fail('BMP_INVALID_BITFIELDS_MASKS');
  }
  if (pixelOffset < minimumPixelOffset || pixelOffset > bytes.byteLength) {
    return fail('BMP_INVALID_PIXEL_OFFSET');
  }

  const extractChannel = (pixel: number, mask: number): number => {
    if (mask === 0) return 255;
    let shift = 0;
    while (((mask >>> shift) & 1) === 0) shift += 1;
    const maximum = mask >>> shift;
    const value = (pixel & mask) >>> shift;
    return Math.round((value * 255) / maximum);
  };

  const bytesPerPixel = bpp / 8;
  const rowStride = ((width * bytesPerPixel + 3) & ~3) >>> 0;
  if (pixelOffset + rowStride * height > bytes.length) return fail('BMP_TRUNCATED_PIXEL_DATA');

  const rgba = new Uint8ClampedArray(width * height * 4);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let y = 0; y < height; y += 1) {
    const srcRow = topDown ? y : height - 1 - y;
    const rowStart = pixelOffset + srcRow * rowStride;
    for (let x = 0; x < width; x += 1) {
      const s = rowStart + x * bytesPerPixel;
      const d = (y * width + x) * 4;
      if (bpp === 24) {
        rgba[d] = bytes[s + 2]!;
        rgba[d + 1] = bytes[s + 1]!;
        rgba[d + 2] = bytes[s]!;
        rgba[d + 3] = 255;
      } else {
        const pixel = bpp === 16 ? view.getUint16(s, true) : view.getUint32(s, true);
        rgba[d] = extractChannel(pixel, redMask);
        rgba[d + 1] = extractChannel(pixel, greenMask);
        rgba[d + 2] = extractChannel(pixel, blueMask);
        // BI_RGB's fourth byte is reserved unless an explicit alpha mask exists.
        rgba[d + 3] = alphaMask === 0 ? 255 : extractChannel(pixel, alphaMask);
      }
    }
  }

  return { ok: true, width, height, bitsPerPixel: bpp, rgba };
}

// ============================================================================
// 3. Strict SVG Sanitizer & Inspector
// ============================================================================

export interface SvgSanitizeResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly sanitizedText: string;
  readonly sanitizedBytes: Uint8Array;
  readonly width: number | null;
  readonly height: number | null;
  readonly viewBox: string | null;
  readonly elementCount: number;
  readonly strippedCount: number;
  readonly warnings: readonly string[];
}

const MAX_SVG_SANITIZE_PASSES = 32;

interface SvgReplacementResult {
  readonly text: string;
  readonly replacements: number;
  readonly converged: boolean;
}

/**
 * Re-apply a multi-character SVG sanitizer until stable. Removing a nested
 * match can reconstruct a dangerous prefix (for example, <scrip<script>).
 * The pass limit bounds adversarial work; non-converging input is rejected.
 */
function replaceSvgUntilStable(
  input: string,
  pattern: RegExp,
  replacement: (match: string) => string,
): SvgReplacementResult {
  let current = input;
  let replacements = 0;

  for (let pass = 0; pass < MAX_SVG_SANITIZE_PASSES; pass += 1) {
    const next = current.replace(pattern, (match) => {
      replacements += 1;
      return replacement(match);
    });
    if (next === current) {
      return { text: current, replacements, converged: true };
    }
    current = next;
  }

  pattern.lastIndex = 0;
  const hasRemainingMatch = pattern.test(current);
  pattern.lastIndex = 0;
  return { text: current, replacements, converged: !hasRemainingMatch };
}

export function sanitizeSvgBytes(bytes: Uint8Array): SvgSanitizeResult {
  const fail = (reason: string): SvgSanitizeResult => ({
    ok: false,
    reason,
    sanitizedText: '',
    sanitizedBytes: new Uint8Array(0),
    width: null,
    height: null,
    viewBox: null,
    elementCount: 0,
    strippedCount: 0,
    warnings: [reason],
  });

  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) return fail('SVG_EMPTY');
  if (bytes.byteLength > MAX_SVG_BYTES) return fail('SVG_EXCEEDS_MAX_BYTES');

  const rawText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (!/<svg\b/i.test(rawText)) return fail('SVG_MISSING_ROOT_ELEMENT');

  let text = rawText;
  let strippedCount = 0;
  const warnings: string[] = [];

  // Strip dangerous paired tags (script, foreignObject, iframe, object, embed, applet, style with imports)
  const dangerousBlockRe =
    /<\s*(script|foreignObject|iframe|object|embed|applet|meta|link)\b[\s\S]*?<\s*\/\s*\1\s*>/gi;
  const strippedBlocks = replaceSvgUntilStable(text, dangerousBlockRe, () => {
    strippedCount += 1;
    warnings.push('Stripped active/embedded SVG element.');
    return '';
  });
  if (!strippedBlocks.converged) return fail('SVG_SANITIZATION_DID_NOT_CONVERGE');
  text = strippedBlocks.text;

  // Strip self-closing or unclosed dangerous tags, including tags exposed by
  // earlier removals. Never return a partially sanitized document.
  const dangerousSingleRe = /<\s*(script|foreignObject|iframe|object|embed|applet|meta|link)\b[^>]*\/?>/gi;
  const strippedSingles = replaceSvgUntilStable(text, dangerousSingleRe, () => {
    strippedCount += 1;
    warnings.push('Stripped dangerous self-closing SVG element.');
    return '';
  });
  if (!strippedSingles.converged) return fail('SVG_SANITIZATION_DID_NOT_CONVERGE');
  text = strippedSingles.text;

  // Strip XML entity declarations (XXE prevention)
  text = text.replace(/<!DOCTYPE[\s\S]*?>/gi, () => {
    strippedCount += 1;
    warnings.push('Stripped DOCTYPE/ENTITY declaration.');
    return '';
  });

  // Strip inline event handler attributes (onClick, onload, onerror, etc.)
  const eventAttributes = replaceSvgUntilStable(
    text,
    /\s+on[a-zA-Z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
    () => {
      strippedCount += 1;
      warnings.push('Stripped inline SVG event handler.');
      return '';
    },
  );
  if (!eventAttributes.converged) return fail('SVG_SANITIZATION_DID_NOT_CONVERGE');
  text = eventAttributes.text;

  // Strip unsafe href/xlink:href/src values (javascript:, vbscript:, external http(s):, non-image data:)
  text = text.replace(
    /\s+(?:xlink:)?(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (full, dq: string | undefined, sq: string | undefined) => {
      const val = (dq ?? sq ?? '').trim();
      if (val.startsWith('#')) return full; // Safe local fragment reference (#grad1)
      if (/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(val)) return full;
      strippedCount += 1;
      warnings.push('Stripped unsafe or external SVG URI reference.');
      return '';
    }
  );

  // Strip javascript:/expression()/url(http...) inside style attributes
  text = text.replace(/javascript\s*:|vbscript\s*:|expression\s*\(|url\(\s*['"]?\s*https?:/gi, () => {
    strippedCount += 1;
    warnings.push('Stripped unsafe CSS/URI directive in SVG.');
    return 'none';
  });

  const svgTagMatch = /<svg\b([^>]*)>/i.exec(text);
  const svgAttrs = svgTagMatch?.[1] ?? '';
  const viewBox = /\bviewBox\s*=\s*["']([^"']+)["']/i.exec(svgAttrs)?.[1]?.trim() ?? null;
  let width: number | null = null;
  let height: number | null = null;

  const wMatch = /\bwidth\s*=\s*["'](\d+(?:\.\d+)?)/i.exec(svgAttrs);
  const hMatch = /\bheight\s*=\s*["'](\d+(?:\.\d+)?)/i.exec(svgAttrs);
  if (wMatch) width = Math.round(Number(wMatch[1]));
  if (hMatch) height = Math.round(Number(hMatch[1]));
  if ((width === null || height === null) && viewBox) {
    const parts = viewBox.split(/[\s,]+/).map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
      width = width ?? Math.round(Math.abs(parts[2]!));
      height = height ?? Math.round(Math.abs(parts[3]!));
    }
  }

  const elementMatches = text.match(/<[a-zA-Z][a-zA-Z0-9:_-]*\b/g);
  const elementCount = elementMatches ? elementMatches.length : 0;

  return {
    ok: true,
    sanitizedText: text,
    sanitizedBytes: new TextEncoder().encode(text),
    width,
    height,
    viewBox,
    elementCount,
    strippedCount,
    warnings: Array.from(new Set(warnings)),
  };
}

// ============================================================================
// 4. Video Container Inspector (MP4 ISO BMFF & WebM EBML)
// ============================================================================

export interface VideoInspectResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly container: 'mp4' | 'webm' | 'unknown';
  readonly majorBrand: string | null;
  readonly durationSec: number | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly codecs: readonly string[];
  readonly byteSize: number;
}

const KNOWN_MP4_CODECS = ['avc1', 'avc3', 'hvc1', 'hev1', 'vp09', 'av01', 'mp4a', 'Opus', 'mp4v'];
const KNOWN_WEBM_CODECS = ['V_VP8', 'V_VP9', 'V_AV1', 'A_OPUS', 'A_VORBIS'];

export function inspectVideoContainerBytes(bytes: Uint8Array): VideoInspectResult {
  const fail = (reason: string): VideoInspectResult => ({
    ok: false,
    reason,
    container: 'unknown',
    majorBrand: null,
    durationSec: null,
    width: null,
    height: null,
    codecs: [],
    byteSize: bytes instanceof Uint8Array ? bytes.byteLength : 0,
  });

  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12) return fail('VIDEO_TOO_SHORT');
  if (bytes.byteLength > MAX_MEDIA_DECODE_BYTES) return fail('VIDEO_EXCEEDS_MAX_BYTES');

  // Check MP4 / ISO BMFF (`ftyp` box at offset 4)
  if (readAscii(bytes, 4, 4) === 'ftyp') {
    const majorBrand = bytes.length >= 12 ? readAscii(bytes, 8, 4).trim() : null;
    let durationSec: number | null = null;
    let width: number | null = null;
    let height: number | null = null;
    const foundCodecs = new Set<string>();

    const scanBoxes = (start: number, end: number, depth: number) => {
      if (depth > 6) return;
      let pos = start;
      let iter = 0;
      while (pos + 8 <= end && iter < 256) {
        iter += 1;
        let size = readU32BE(bytes, pos);
        const type = readAscii(bytes, pos + 4, 4);
        let headerLen = 8;
        if (size === 0) {
          size = end - pos;
        } else if (size === 1 && pos + 16 <= end) {
          // 64-bit extended size (read lower 32 bits within bounded file size)
          const hi = readU32BE(bytes, pos + 8);
          const lo = readU32BE(bytes, pos + 12);
          if (hi > 0) break;
          size = lo;
          headerLen = 16;
        }
        if (size < headerLen || pos + size > end) break;

        const boxStart = pos + headerLen;
        const boxEnd = pos + size;

        if (type === 'mvhd' && boxStart + 20 <= boxEnd) {
          const version = bytes[boxStart]!;
          if (version === 0 && boxStart + 20 <= boxEnd) {
            const timescale = readU32BE(bytes, boxStart + 12);
            const dur = readU32BE(bytes, boxStart + 16);
            if (timescale > 0) durationSec = Number((dur / timescale).toFixed(3));
          } else if (version === 1 && boxStart + 32 <= boxEnd) {
            const timescale = readU32BE(bytes, boxStart + 20);
            const durHi = readU32BE(bytes, boxStart + 24);
            const durLo = readU32BE(bytes, boxStart + 28);
            if (timescale > 0) {
              const dur = durHi * 4294967296 + durLo;
              durationSec = Number((dur / timescale).toFixed(3));
            }
          }
        } else if (type === 'tkhd' && boxStart + 84 <= boxEnd) {
          const version = bytes[boxStart]!;
          const dimOff = version === 1 ? boxStart + 88 : boxStart + 76;
          if (dimOff + 8 <= boxEnd) {
            const w = readU32BE(bytes, dimOff) >>> 16;
            const h = readU32BE(bytes, dimOff + 4) >>> 16;
            if (w > 0 && h > 0 && width === null) {
              width = w;
              height = h;
            }
          }
        } else if (
          type === 'moov' ||
          type === 'trak' ||
          type === 'mdia' ||
          type === 'minf' ||
          type === 'stbl'
        ) {
          scanBoxes(boxStart, boxEnd, depth + 1);
        } else if (type === 'stsd' && boxStart + 8 <= boxEnd) {
          scanBoxes(boxStart + 8, boxEnd, depth + 1);
        } else if (KNOWN_MP4_CODECS.includes(type)) {
          foundCodecs.add(type);
        }

        pos += size;
      }
    };

    scanBoxes(0, bytes.length, 0);

    return {
      ok: true,
      container: 'mp4',
      majorBrand,
      durationSec,
      width,
      height,
      codecs: Array.from(foundCodecs),
      byteSize: bytes.byteLength,
    };
  }

  // Check WebM / Matroska EBML header (0x1A 0x45 0xDF 0xA3)
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    const scanLen = Math.min(bytes.length, 64 * 1024);
    const headerAscii = readAscii(bytes, 0, scanLen);
    const isWebm = headerAscii.includes('webm');
    const isMatroska = headerAscii.includes('matroska');
    if (!isWebm && !isMatroska) return fail('EBML_NOT_WEBM_OR_MATROSKA');

    const codecs = KNOWN_WEBM_CODECS.filter((codec) => headerAscii.includes(codec));
    return {
      ok: true,
      container: 'webm',
      majorBrand: isWebm ? 'webm' : 'matroska',
      durationSec: null,
      width: null,
      height: null,
      codecs,
      byteSize: bytes.byteLength,
    };
  }

  return fail('UNSUPPORTED_VIDEO_CONTAINER');
}

// ============================================================================
// 5. Bounded 3D Mesh Parsers: STL (Binary + ASCII) & PLY (ASCII)
// ============================================================================

export interface Parsed3DMeshBounds {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
}

export interface Parsed3DMeshResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly format: 'stl_binary' | 'stl_ascii' | 'ply_ascii';
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly bounds: Parsed3DMeshBounds;
}

function emptyMesh(format: Parsed3DMeshResult['format'], reason: string): Parsed3DMeshResult {
  return {
    ok: false,
    reason,
    format,
    positions: new Float32Array(0),
    normals: new Float32Array(0),
    vertexCount: 0,
    triangleCount: 0,
    bounds: { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 },
  };
}

function computeTriangleNormal(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
): [number, number, number] {
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-8) return [0, 1, 0];
  return [nx / len, ny / len, nz / len];
}

function computeBounds(positions: Float32Array): Parsed3DMeshBounds {
  if (positions.length < 3) {
    return { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

export function parseStlBytesToMeshData(bytes: Uint8Array): Parsed3DMeshResult {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 15) {
    return emptyMesh('stl_binary', 'STL_TOO_SHORT');
  }
  if (bytes.byteLength > MAX_MEDIA_DECODE_BYTES) {
    return emptyMesh('stl_binary', 'STL_EXCEEDS_MAX_BYTES');
  }

  // Exact binary STL size check: 80-byte header + 4-byte triangle count + 50 bytes per triangle
  if (bytes.byteLength >= 84) {
    const triCount = readU32LE(bytes, 80);
    if (triCount > 0 && 84 + triCount * 50 === bytes.byteLength) {
      if (triCount > MAX_MESH_TRIANGLES) {
        return emptyMesh('stl_binary', 'STL_EXCEEDS_TRIANGLE_BUDGET');
      }
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const positions = new Float32Array(triCount * 9);
      const normals = new Float32Array(triCount * 9);

      for (let t = 0; t < triCount; t += 1) {
        const off = 84 + t * 50;
        let nx = view.getFloat32(off, true);
        let ny = view.getFloat32(off + 4, true);
        let nz = view.getFloat32(off + 8, true);

        const ax = view.getFloat32(off + 12, true);
        const ay = view.getFloat32(off + 16, true);
        const az = view.getFloat32(off + 20, true);
        const bx = view.getFloat32(off + 24, true);
        const by = view.getFloat32(off + 28, true);
        const bz = view.getFloat32(off + 32, true);
        const cx = view.getFloat32(off + 36, true);
        const cy = view.getFloat32(off + 40, true);
        const cz = view.getFloat32(off + 44, true);

        if (
          !Number.isFinite(ax) ||
          !Number.isFinite(ay) ||
          !Number.isFinite(az) ||
          !Number.isFinite(bx) ||
          !Number.isFinite(by) ||
          !Number.isFinite(bz) ||
          !Number.isFinite(cx) ||
          !Number.isFinite(cy) ||
          !Number.isFinite(cz)
        ) {
          return emptyMesh('stl_binary', 'STL_NON_FINITE_VERTEX');
        }

        if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) || Math.hypot(nx, ny, nz) < 1e-6) {
          [nx, ny, nz] = computeTriangleNormal(ax, ay, az, bx, by, bz, cx, cy, cz);
        }

        const dst = t * 9;
        positions[dst] = ax;
        positions[dst + 1] = ay;
        positions[dst + 2] = az;
        positions[dst + 3] = bx;
        positions[dst + 4] = by;
        positions[dst + 5] = bz;
        positions[dst + 6] = cx;
        positions[dst + 7] = cy;
        positions[dst + 8] = cz;

        for (let v = 0; v < 3; v += 1) {
          normals[dst + v * 3] = nx;
          normals[dst + v * 3 + 1] = ny;
          normals[dst + v * 3 + 2] = nz;
        }
      }

      return {
        ok: true,
        format: 'stl_binary',
        positions,
        normals,
        vertexCount: triCount * 3,
        triangleCount: triCount,
        bounds: computeBounds(positions),
      };
    }
  }

  // ASCII STL fallback
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (!/^\s*solid\b/i.test(text)) {
    return emptyMesh('stl_ascii', 'STL_INVALID_FORMAT');
  }

  const posList: number[] = [];
  const normList: number[] = [];
  const lines = text.split(/\r?\n/);
  let currentNormal: [number, number, number] = [0, 1, 0];
  let facetVerts: Array<[number, number, number]> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^facet\s+normal\b/i.test(line)) {
      const parts = line.split(/\s+/);
      const nx = Number(parts[2]);
      const ny = Number(parts[3]);
      const nz = Number(parts[4]);
      currentNormal =
        Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz) ? [nx, ny, nz] : [0, 1, 0];
      facetVerts = [];
    } else if (/^vertex\b/i.test(line)) {
      const parts = line.split(/\s+/);
      const x = Number(parts[1]);
      const y = Number(parts[2]);
      const z = Number(parts[3]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        return emptyMesh('stl_ascii', 'STL_ASCII_INVALID_VERTEX');
      }
      facetVerts.push([x, y, z]);
      if (facetVerts.length === 3) {
        if (posList.length / 9 >= MAX_MESH_TRIANGLES) {
          return emptyMesh('stl_ascii', 'STL_EXCEEDS_TRIANGLE_BUDGET');
        }
        const [a, b, c] = facetVerts as [[number, number, number], [number, number, number], [number, number, number]];
        const n =
          Math.hypot(currentNormal[0], currentNormal[1], currentNormal[2]) < 1e-6
            ? computeTriangleNormal(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
            : currentNormal;
        posList.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        normList.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
        facetVerts = [];
      }
    }
  }

  if (posList.length === 0) return emptyMesh('stl_ascii', 'STL_ASCII_NO_TRIANGLES');
  const positions = new Float32Array(posList);
  const normals = new Float32Array(normList);
  return {
    ok: true,
    format: 'stl_ascii',
    positions,
    normals,
    vertexCount: positions.length / 3,
    triangleCount: positions.length / 9,
    bounds: computeBounds(positions),
  };
}

export function parsePlyBytesToMeshData(bytes: Uint8Array): Parsed3DMeshResult {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 16) {
    return emptyMesh('ply_ascii', 'PLY_TOO_SHORT');
  }
  if (bytes.byteLength > MAX_MEDIA_DECODE_BYTES) {
    return emptyMesh('ply_ascii', 'PLY_EXCEEDS_MAX_BYTES');
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim().toLowerCase() !== 'ply') {
    return emptyMesh('ply_ascii', 'PLY_INVALID_MAGIC');
  }

  let isAscii = false;
  let vertexCount = 0;
  let faceCount = 0;
  let currentElement: 'vertex' | 'face' | 'other' = 'other';
  const vertexProps: string[] = [];
  let headerEndLine = -1;

  for (let i = 1; i < Math.min(lines.length, 512); i += 1) {
    const line = lines[i]!.trim();
    if (!line || line.startsWith('comment')) continue;
    if (line === 'end_header') {
      headerEndLine = i;
      break;
    }
    const parts = line.split(/\s+/);
    if (parts[0] === 'format') {
      if (parts[1] === 'ascii') isAscii = true;
      else return emptyMesh('ply_ascii', `PLY_UNSUPPORTED_FORMAT:${parts[1] ?? 'unknown'}`);
    } else if (parts[0] === 'element') {
      const count = Number(parts[2]);
      if (!Number.isInteger(count) || count < 0) return emptyMesh('ply_ascii', 'PLY_INVALID_ELEMENT_COUNT');
      if (parts[1] === 'vertex') {
        currentElement = 'vertex';
        vertexCount = count;
      } else if (parts[1] === 'face') {
        currentElement = 'face';
        faceCount = count;
      } else {
        currentElement = 'other';
      }
    } else if (parts[0] === 'property' && currentElement === 'vertex' && parts.length >= 3) {
      vertexProps.push(parts[parts.length - 1]!);
    }
  }

  if (!isAscii || headerEndLine < 0) return emptyMesh('ply_ascii', 'PLY_INVALID_HEADER');
  if (vertexCount < 3 || vertexCount > MAX_MESH_VERTICES) {
    return emptyMesh('ply_ascii', 'PLY_VERTEX_COUNT_OUT_OF_RANGE');
  }

  const ix = vertexProps.indexOf('x');
  const iy = vertexProps.indexOf('y');
  const iz = vertexProps.indexOf('z');
  if (ix < 0 || iy < 0 || iz < 0) return emptyMesh('ply_ascii', 'PLY_MISSING_XYZ_PROPERTIES');

  const verts = new Float32Array(vertexCount * 3);
  let lineCursor = headerEndLine + 1;
  let readVerts = 0;
  while (lineCursor < lines.length && readVerts < vertexCount) {
    const line = lines[lineCursor++]!.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    const x = Number(parts[ix]);
    const y = Number(parts[iy]);
    const z = Number(parts[iz]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return emptyMesh('ply_ascii', 'PLY_NON_FINITE_VERTEX');
    }
    verts[readVerts * 3] = x;
    verts[readVerts * 3 + 1] = y;
    verts[readVerts * 3 + 2] = z;
    readVerts += 1;
  }
  if (readVerts !== vertexCount) return emptyMesh('ply_ascii', 'PLY_TRUNCATED_VERTICES');

  const posList: number[] = [];
  const normList: number[] = [];
  let readFaces = 0;
  while (lineCursor < lines.length && readFaces < faceCount) {
    const line = lines[lineCursor++]!.trim();
    if (!line) continue;
    const parts = line.split(/\s+/).map(Number);
    const n = parts[0] ?? 0;
    if (!Number.isInteger(n) || n < 3 || parts.length < n + 1) {
      return emptyMesh('ply_ascii', 'PLY_INVALID_FACE');
    }
    const i0 = parts[1]!;
    for (let k = 1; k + 1 < n; k += 1) {
      const i1 = parts[1 + k]!;
      const i2 = parts[2 + k]!;
      if (
        !Number.isInteger(i0) ||
        !Number.isInteger(i1) ||
        !Number.isInteger(i2) ||
        i0 < 0 ||
        i0 >= vertexCount ||
        i1 < 0 ||
        i1 >= vertexCount ||
        i2 < 0 ||
        i2 >= vertexCount
      ) {
        return emptyMesh('ply_ascii', 'PLY_FACE_INDEX_OOB');
      }
      if (posList.length / 9 >= MAX_MESH_TRIANGLES) {
        return emptyMesh('ply_ascii', 'PLY_EXCEEDS_TRIANGLE_BUDGET');
      }
      const ax = verts[i0 * 3]!;
      const ay = verts[i0 * 3 + 1]!;
      const az = verts[i0 * 3 + 2]!;
      const bx = verts[i1 * 3]!;
      const by = verts[i1 * 3 + 1]!;
      const bz = verts[i1 * 3 + 2]!;
      const cx = verts[i2 * 3]!;
      const cy = verts[i2 * 3 + 1]!;
      const cz = verts[i2 * 3 + 2]!;
      const [nx, ny, nz] = computeTriangleNormal(ax, ay, az, bx, by, bz, cx, cy, cz);
      posList.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      normList.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    }
    readFaces += 1;
  }

  if (posList.length === 0) return emptyMesh('ply_ascii', 'PLY_NO_TRIANGLES');
  const positions = new Float32Array(posList);
  const normals = new Float32Array(normList);
  return {
    ok: true,
    format: 'ply_ascii',
    positions,
    normals,
    vertexCount: positions.length / 3,
    triangleCount: positions.length / 9,
    bounds: computeBounds(positions),
  };
}
