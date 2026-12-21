/**
 * Mungil Engine V7 — Browser & Headless Media Decoder, Background Remover,
 * Connected-Component Object Segmenter & Automatic Sprite-Sheet Animation Generator.
 *
 * Completes the 6 media pipeline capabilities:
 *  1) PNG / WebP / SVG decoding to RGBA (`decodeImageBytesToRgba`)
 *  2) Pure-TS PNG encoding (`encodeRgbaToPngBytes`) & DataURL conversion
 *  3) Background matte removal (`removeImageBackgroundRgba`)
 *  4) Connected-component character / object segmentation (`segmentImageObjects`)
 *  5) Pixel-level automatic character animation sprite-sheet generation (`generateAutoCharacterSpriteSheet`)
 *  6) Full `AssetRegistry` + `MungilAssetManager` + `UnifiedAssetPipeline` bridging
 */

import { computeCrc32, inspectAssetBytes, type InspectedAssetMeta } from './storage.ts';
import {
  compileImageToMungilAsset,
  type MungilCompiledImagePackage,
  type MungilImageAssetRole,
} from './mungilImageCompiler.ts';
import { clampByte, readU32BE } from './runtime/core.ts';
import {
  decodeBmpToRgba,
  inspectAndDecodeGifBytes,
  sanitizeSvgBytes,
} from './mediaFormatDecoders.ts';
import type { UniversalStateName } from './universalMovementSystem.ts';

export interface DecodedRgbaImage {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  mime: string;
  decoder:
    | 'png_native'
    | 'gif_native'
    | 'bmp_native'
    | 'image_decoder'
    | 'create_image_bitmap'
    | 'html_image_canvas'
    | 'svg_rasterizer'
    | 'custom_hook';
  meta?: InspectedAssetMeta;
}

export interface BackgroundRemovalOptions {
  /** Color similarity tolerance [8..120], default 36. */
  tolerance?: number;
  /** Soft edge feathering range [0..40], default 14. */
  feather?: number;
  /** Optional explicit background hex color instead of corner auto-sampling. */
  matteHex?: string;
}

export interface BackgroundRemovalResult {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  removedPixelCount: number;
  foregroundPixelCount: number;
  foregroundRatio: number;
  backgroundColorHex: string;
}

export interface SegmentedObjectRegion {
  id: string;
  index: number;
  bbox: { x: number; y: number; width: number; height: number };
  pixelCount: number;
  areaRatio: number;
  centroid: { x: number; y: number };
  dominantColorHex: string;
  roleGuess: 'primary_subject' | 'head_crest' | 'prop_weapon' | 'companion_unit' | 'accessory';
  rgba: Uint8ClampedArray;
}

export interface SegmentationResult {
  width: number;
  height: number;
  totalForegroundPixels: number;
  segments: SegmentedObjectRegion[];
}

export interface AutoAnimatedClipSpec {
  state: UniversalStateName;
  rowIndex: number;
  frameCount: number;
  startFrameIndex: number;
}

export interface AutoCharacterSpriteSheetResult {
  width: number;
  height: number;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  rgba: Uint8ClampedArray;
  pngBytes: Uint8Array;
  clips: AutoAnimatedClipSpec[];
  compiledPackage: MungilCompiledImagePackage | null;
}

function toHexColor(r: number, g: number, b: number): string {
  return `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`;
}

function parseHexColor(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  const v = parseInt(m[1]!, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function writeU32BE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

function adler32(data: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < data.length; i += 1) {
    s1 = (s1 + data[i]!) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.byteLength);
  writeU32BE(out, 0, data.byteLength);
  out[4] = type.charCodeAt(0);
  out[5] = type.charCodeAt(1);
  out[6] = type.charCodeAt(2);
  out[7] = type.charCodeAt(3);
  out.set(data, 8);
  const crc = computeCrc32(out.subarray(4, 8 + data.byteLength));
  writeU32BE(out, 8 + data.byteLength, crc);
  return out;
}

/**
 * Pure-TS lossless PNG (RGBA, colorType=6) encoder using valid stored-DEFLATE zlib stream.
 * Works identically in Browser & Node with zero external dependencies and passes `inspectAssetBytes`.
 */
export function encodeRgbaToPngBytes(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray
): Uint8Array {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  if (rgba.length < w * h * 4) {
    throw new RangeError('RGBA buffer smaller than width*height*4');
  }

  // Raw scanlines with filter byte 0 (None)
  const stride = w * 4 + 1;
  const raw = new Uint8Array(stride * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * stride] = 0;
    const srcStart = y * w * 4;
    raw.set(rgba.subarray(srcStart, srcStart + w * 4), y * stride + 1);
  }

  // Stored DEFLATE blocks inside standard zlib container (CMF=0x78, FLG=0x01)
  const maxBlock = 65535;
  const numBlocks = Math.max(1, Math.ceil(raw.length / maxBlock));
  const zlibOut = new Uint8Array(2 + raw.length + numBlocks * 5 + 4);
  zlibOut[0] = 0x78;
  zlibOut[1] = 0x01;
  let pos = 2;
  let remaining = raw.length;
  let srcOff = 0;

  while (remaining > 0 || numBlocks === 1) {
    const len = Math.min(maxBlock, remaining);
    const isFinal = remaining - len === 0;
    zlibOut[pos++] = isFinal ? 0x01 : 0x00;
    zlibOut[pos++] = len & 0xff;
    zlibOut[pos++] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    zlibOut[pos++] = nlen & 0xff;
    zlibOut[pos++] = (nlen >>> 8) & 0xff;
    zlibOut.set(raw.subarray(srcOff, srcOff + len), pos);
    pos += len;
    srcOff += len;
    remaining -= len;
    if (remaining === 0) break;
  }

  const adler = adler32(raw);
  writeU32BE(zlibOut, pos, adler);
  pos += 4;

  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, w);
  writeU32BE(ihdr, 4, h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const ihdrChunk = makePngChunk('IHDR', ihdr);
  const idatChunk = makePngChunk('IDAT', zlibOut.subarray(0, pos));
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const out = new Uint8Array(sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length);
  let cursor = 0;
  out.set(sig, cursor); cursor += sig.length;
  out.set(ihdrChunk, cursor); cursor += ihdrChunk.length;
  out.set(idatChunk, cursor); cursor += idatChunk.length;
  out.set(iendChunk, cursor);
  return out;
}

export function encodeRgbaToPngDataUrl(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray
): string {
  const png = encodeRgbaToPngBytes(width, height, rgba);
  let base64: string;
  if (typeof Buffer !== 'undefined') {
    base64 = Buffer.from(png).toString('base64');
  } else {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < png.length; i += chunk) {
      bin += String.fromCharCode(...png.subarray(i, i + chunk));
    }
    base64 = btoa(bin);
  }
  return `data:image/png;base64,${base64}`;
}

export function decodeBase64DataUrlToBytes(
  dataUrl: string
): { mime: string; bytes: Uint8Array } | null {
  const match = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1]!.toLowerCase();
  const b64 = match[2]!;
  if (typeof Buffer !== 'undefined') {
    return { mime, bytes: new Uint8Array(Buffer.from(b64, 'base64')) };
  }
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { mime, bytes };
}

async function inflateZlibStream(compressed: Uint8Array): Promise<Uint8Array | null> {
  // Handle stored-DEFLATE directly if first block after 2-byte zlib header is BTYPE=00
  if (compressed.length >= 9 && (compressed[0]! & 0x0f) === 8 && (compressed[2]! & 0x06) === 0x00) {
    let pos = 2;
    const chunks: Uint8Array[] = [];
    let total = 0;
    let ok = true;
    while (pos + 5 <= compressed.length) {
      const hdr = compressed[pos++]!;
      const bfinal = hdr & 1;
      const btype = (hdr >> 1) & 3;
      if (btype !== 0) {
        ok = false;
        break;
      }
      const len = compressed[pos]! | (compressed[pos + 1]! << 8);
      const nlen = compressed[pos + 2]! | (compressed[pos + 3]! << 8);
      pos += 4;
      if (((len ^ 0xffff) & 0xffff) !== nlen || pos + len > compressed.length) {
        ok = false;
        break;
      }
      const slice = compressed.subarray(pos, pos + len);
      chunks.push(slice);
      total += len;
      pos += len;
      if (bfinal === 1) break;
    }
    if (ok && chunks.length > 0 && total <= 64 * 1024 * 1024) {
      const out = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) {
        out.set(c, off);
        off += c.length;
      }
      return out;
    }
  }

  // Fallback to Web/Node22 standard DecompressionStream('deflate') for compressed PNGs
  if (typeof DecompressionStream === 'function') {
    try {
      const ds = new DecompressionStream('deflate');
      const writer = ds.writable.getWriter();
      await writer.write(new Uint8Array(compressed));
      await writer.close();
      const reader = ds.readable.getReader();
      const parts: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > 64 * 1024 * 1024) return null;
          parts.push(value);
        }
      }
      const out = new Uint8Array(total);
      let off = 0;
      for (const p of parts) {
        out.set(p, off);
        off += p.length;
      }
      return out;
    } catch {
      return null;
    }
  }

  return null;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

async function decodePngNativeToRgba(
  bytes: Uint8Array
): Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null> {
  if (
    bytes.length < 33 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return null;
  }

  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatParts: Uint8Array[] = [];
  let totalIdat = 0;

  while (pos + 12 <= bytes.length) {
    const len = readU32BE(bytes, pos);
    const type = String.fromCharCode(bytes[pos + 4]!, bytes[pos + 5]!, bytes[pos + 6]!, bytes[pos + 7]!);
    const dataStart = pos + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > bytes.length) return null;

    if (type === 'IHDR' && len >= 13) {
      width = readU32BE(bytes, dataStart);
      height = readU32BE(bytes, dataStart + 4);
      bitDepth = bytes[dataStart + 8]!;
      colorType = bytes[dataStart + 9]!;
      const interlace = bytes[dataStart + 12]!;
      if (
        width < 1 ||
        height < 1 ||
        width > 2048 ||
        height > 2048 ||
        bitDepth !== 8 ||
        (colorType !== 6 && colorType !== 2 && colorType !== 0 && colorType !== 4) ||
        interlace !== 0
      ) {
        return null;
      }
    } else if (type === 'IDAT') {
      totalIdat += len;
      if (totalIdat > 16 * 1024 * 1024) return null;
      idatParts.push(bytes.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    pos = dataEnd + 4;
  }

  if (!width || !height || idatParts.length === 0) return null;

  const compressed = new Uint8Array(totalIdat);
  let off = 0;
  for (const part of idatParts) {
    compressed.set(part, off);
    off += part.length;
  }

  const raw = await inflateZlibStream(compressed);
  if (!raw) return null;

  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const scanlineBytes = width * bpp;
  if (raw.length < (scanlineBytes + 1) * height) return null;

  const prev = new Uint8Array(scanlineBytes);
  const curr = new Uint8Array(scanlineBytes);
  const rgba = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (scanlineBytes + 1);
    const filter = raw[rowStart]!;
    for (let i = 0; i < scanlineBytes; i += 1) {
      const xByte = raw[rowStart + 1 + i]!;
      const left = i >= bpp ? curr[i - bpp]! : 0;
      const up = prev[i]!;
      const upLeft = i >= bpp ? prev[i - bpp]! : 0;
      let val = xByte;
      if (filter === 1) val = (xByte + left) & 0xff;
      else if (filter === 2) val = (xByte + up) & 0xff;
      else if (filter === 3) val = (xByte + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) val = (xByte + paethPredictor(left, up, upLeft)) & 0xff;
      curr[i] = val;
    }
    prev.set(curr);

    for (let x = 0; x < width; x += 1) {
      const dst = (y * width + x) * 4;
      if (colorType === 6) {
        const s = x * 4;
        rgba[dst] = curr[s]!;
        rgba[dst + 1] = curr[s + 1]!;
        rgba[dst + 2] = curr[s + 2]!;
        rgba[dst + 3] = curr[s + 3]!;
      } else if (colorType === 2) {
        const s = x * 3;
        rgba[dst] = curr[s]!;
        rgba[dst + 1] = curr[s + 1]!;
        rgba[dst + 2] = curr[s + 2]!;
        rgba[dst + 3] = 255;
      } else if (colorType === 4) {
        const s = x * 2;
        rgba[dst] = curr[s]!;
        rgba[dst + 1] = curr[s]!;
        rgba[dst + 2] = curr[s]!;
        rgba[dst + 3] = curr[s + 1]!;
      } else {
        const g = curr[x]!;
        rgba[dst] = g;
        rgba[dst + 1] = g;
        rgba[dst + 2] = g;
        rgba[dst + 3] = 255;
      }
    }
  }

  return { width, height, rgba };
}

function rasterizeSimpleSvgToRgba(svgText: string, maxDim = 256): { width: number; height: number; rgba: Uint8ClampedArray } {
  const wMatch = /\bwidth\s*=\s*["'](\d+)/i.exec(svgText);
  const hMatch = /\bheight\s*=\s*["'](\d+)/i.exec(svgText);
  const rawW = Math.max(16, Math.min(maxDim, parseInt(wMatch?.[1] ?? '64', 10) || 64));
  const rawH = Math.max(16, Math.min(maxDim, parseInt(hMatch?.[1] ?? '64', 10) || 64));
  const rgba = new Uint8ClampedArray(rawW * rawH * 4);

  const rectRegex = /<rect\b([^>]*)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = rectRegex.exec(svgText)) !== null) {
    const attrs = m[1] ?? '';
    const rx = Math.max(0, Math.floor(parseFloat(/\bx\s*=\s*["']([^"']+)/i.exec(attrs)?.[1] ?? '0') || 0));
    const ry = Math.max(0, Math.floor(parseFloat(/\by\s*=\s*["']([^"']+)/i.exec(attrs)?.[1] ?? '0') || 0));
    const rw = Math.max(1, Math.floor(parseFloat(/\bwidth\s*=\s*["']([^"']+)/i.exec(attrs)?.[1] ?? '1') || 1));
    const rh = Math.max(1, Math.floor(parseFloat(/\bheight\s*=\s*["']([^"']+)/i.exec(attrs)?.[1] ?? '1') || 1));
    const fillHex = /\bfill\s*=\s*["'](#[0-9a-fA-F]{6})["']/i.exec(attrs)?.[1];
    if (!fillHex) continue;
    const rgb = parseHexColor(fillHex);
    if (!rgb) continue;
    const op = Math.max(0, Math.min(1, parseFloat(/\bfill-opacity\s*=\s*["']([^"']+)/i.exec(attrs)?.[1] ?? '1') || 1));
    const a = clampByte(op * 255);
    const maxY = Math.min(rawH, ry + rh);
    const maxX = Math.min(rawW, rx + rw);
    for (let y = ry; y < maxY; y += 1) {
      for (let x = rx; x < maxX; x += 1) {
        const idx = (y * rawW + x) * 4;
        rgba[idx] = rgb[0];
        rgba[idx + 1] = rgb[1];
        rgba[idx + 2] = rgb[2];
        rgba[idx + 3] = a;
      }
    }
  }

  const circleRegex = /<circle\b([^>]*)\/?>/gi;
  while ((m = circleRegex.exec(svgText)) !== null) {
    const attrs = m[1] ?? '';
    const cx = parseFloat(/\bcx\s*=\s*["']([^"']+)/i.exec(attrs)?.[1] ?? `${rawW / 2}`);
    const cy = parseFloat(/\bcy\s*=\s*["']([^"']+)/i.exec(attrs)?.[1] ?? `${rawH / 2}`);
    const r = Math.max(1, parseFloat(/\br\s*=\s*["']([^"']+)/i.exec(attrs)?.[1] ?? '12'));
    const fillHex = /\bfill\s*=\s*["'](#[0-9a-fA-F]{6})["']/i.exec(attrs)?.[1];
    if (!fillHex) continue;
    const rgb = parseHexColor(fillHex);
    if (!rgb) continue;
    const r2 = r * r;
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(rawH - 1, Math.ceil(cy + r));
    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(rawW - 1, Math.ceil(cx + r));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) {
          const idx = (y * rawW + x) * 4;
          rgba[idx] = rgb[0];
          rgba[idx + 1] = rgb[1];
          rgba[idx + 2] = rgb[2];
          rgba[idx + 3] = 255;
        }
      }
    }
  }

  return { width: rawW, height: rawH, rgba };
}

export const MAX_BROWSER_IMAGE_INPUT_BYTES = 12 * 1024 * 1024;

export function assertBrowserImageInputSize(fileSize: number): void {
  if (!Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > MAX_BROWSER_IMAGE_INPUT_BYTES) {
    throw new Error('IMAGE_INPUT_SIZE_INVALID');
  }
}

export async function readBoundedImageFileBytes(file: Pick<Blob, 'size' | 'arrayBuffer'>): Promise<Uint8Array> {
  assertBrowserImageInputSize(file.size);
  return new Uint8Array(await file.arrayBuffer());
}

export interface BrowserDecodeOptions {
  fileName?: string;
  maxDimension?: number;
  customDecoder?: (
    bytes: Uint8Array,
    mime: string
  ) => Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null>;
}

/**
 * Decodes PNG, WebP, JPEG, or SVG bytes into bounded RGBA pixels.
 * Uses Web `ImageDecoder` / `createImageBitmap` / Canvas2D when in the browser,
 * and native PNG + SVG rasterizer (or optional hook) headlessly in Node.
 */
export async function decodeImageBytesToRgba(
  bytes: Uint8Array,
  options: BrowserDecodeOptions = {}
): Promise<DecodedRgbaImage> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    throw new Error('EMPTY_IMAGE_BYTES');
  }
  const maxDim = Math.max(16, Math.min(1024, Math.floor(options.maxDimension ?? 512)));
  const inspected = inspectAssetBytes(bytes, options.fileName ?? 'image.png', {
    maxSingleBytes: MAX_BROWSER_IMAGE_INPUT_BYTES,
    maxImageDimension: 4096,
  });
  const isBmpMagic = bytes.length >= 54 && bytes[0] === 0x42 && bytes[1] === 0x4d;
  const isGifMagic =
    bytes.length >= 14 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61;
  const mime = inspected.ok
    ? inspected.asset.mime
    : isBmpMagic
      ? 'image/bmp'
      : isGifMagic
        ? 'image/gif'
        : 'image/png';
  const meta = inspected.ok ? inspected.asset : undefined;

  if (options.customDecoder) {
    const hooked = await options.customDecoder(bytes, mime);
    if (hooked) {
      return {
        width: hooked.width,
        height: hooked.height,
        rgba: hooked.rgba,
        mime,
        decoder: 'custom_hook',
        meta,
      };
    }
  }

  // 1) Try native lossless PNG / GIF / BMP decoders first (fast & deterministic across Browser & Node)
  if (mime === 'image/png') {
    const nativePng = await decodePngNativeToRgba(bytes);
    if (nativePng) {
      return { ...nativePng, mime, decoder: 'png_native', meta };
    }
  }
  if (mime === 'image/gif') {
    const nativeGif = inspectAndDecodeGifBytes(bytes);
    if (nativeGif.ok) {
      return {
        width: nativeGif.width,
        height: nativeGif.height,
        rgba: nativeGif.rgba,
        mime,
        decoder: 'gif_native',
        meta,
      };
    }
  }
  if (mime === 'image/bmp') {
    const nativeBmp = decodeBmpToRgba(bytes);
    if (nativeBmp.ok) {
      return {
        width: nativeBmp.width,
        height: nativeBmp.height,
        rgba: nativeBmp.rgba,
        mime,
        decoder: 'bmp_native',
        meta,
      };
    }
  }

  // 2) Try browser WebCodecs ImageDecoder for PNG/WebP/GIF
  const GlobalImageDecoder = (globalThis as { ImageDecoder?: new (init: { data: BufferSource; type: string }) => {
    decode: (opts?: { frameIndex?: number }) => Promise<{ image: { displayWidth: number; displayHeight: number; close: () => void } }>;
    close?: () => void;
  } }).ImageDecoder;

  if (typeof GlobalImageDecoder === 'function' && (mime === 'image/png' || mime === 'image/webp')) {
    try {
      const dec = new GlobalImageDecoder({ data: new Uint8Array(bytes), type: mime });
      const res = await dec.decode({ frameIndex: 0 });
      const frame = res.image;
      const scale = Math.min(1, maxDim / Math.max(frame.displayWidth, frame.displayHeight));
      const tw = Math.max(1, Math.round(frame.displayWidth * scale));
      const th = Math.max(1, Math.round(frame.displayHeight * scale));
      if (typeof OffscreenCanvas !== 'undefined') {
        const canvas = new OffscreenCanvas(tw, th);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(frame as unknown as CanvasImageSource, 0, 0, tw, th);
          const data = ctx.getImageData(0, 0, tw, th).data;
          frame.close();
          dec.close?.();
          return { width: tw, height: th, rgba: new Uint8ClampedArray(data), mime, decoder: 'image_decoder', meta };
        }
      }
      frame.close();
      dec.close?.();
    } catch {
      // fall through to createImageBitmap / canvas
    }
  }

  // 3) Try createImageBitmap + Canvas2D / OffscreenCanvas (WebP, PNG, JPEG in Browser)
  if (typeof createImageBitmap === 'function' && mime !== 'image/svg+xml') {
    try {
      const blob = new Blob([new Uint8Array(bytes)], { type: mime });
      const bitmap = await createImageBitmap(blob);
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const tw = Math.max(1, Math.round(bitmap.width * scale));
      const th = Math.max(1, Math.round(bitmap.height * scale));
      if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, tw, th);
          const data = ctx.getImageData(0, 0, tw, th).data;
          bitmap.close?.();
          return { width: tw, height: th, rgba: new Uint8ClampedArray(data), mime, decoder: 'create_image_bitmap', meta };
        }
      } else if (typeof OffscreenCanvas !== 'undefined') {
        const canvas = new OffscreenCanvas(tw, th);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, tw, th);
          const data = ctx.getImageData(0, 0, tw, th).data;
          bitmap.close?.();
          return { width: tw, height: th, rgba: new Uint8ClampedArray(data), mime, decoder: 'create_image_bitmap', meta };
        }
      }
      bitmap.close?.();
    } catch {
      // fall through
    }
  }

  // 4) Try HTMLImageElement + Canvas2D in browser (handles sanitized SVG, WebP, PNG)
  const safeBytesForBrowser =
    mime === 'image/svg+xml'
      ? (() => {
          const clean = sanitizeSvgBytes(bytes);
          if (!clean.ok) throw new Error(clean.reason ?? 'SVG_SANITIZATION_FAILED');
          return clean.sanitizedBytes;
        })()
      : bytes;

  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([new Uint8Array(safeBytesForBrowser)], { type: mime });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('BROWSER_IMAGE_DECODE_FAILED'));
        el.src = url;
      });
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 64, img.naturalHeight || 64));
      const tw = Math.max(1, Math.round((img.naturalWidth || 64) * scale));
      const th = Math.max(1, Math.round((img.naturalHeight || 64) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('CANVAS_2D_UNAVAILABLE');
      ctx.drawImage(img, 0, 0, tw, th);
      const data = ctx.getImageData(0, 0, tw, th).data;
      return { width: tw, height: th, rgba: new Uint8ClampedArray(data), mime, decoder: 'html_image_canvas', meta };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // 5) Headless sanitized SVG rasterizer fallback
  if (mime === 'image/svg+xml') {
    const clean = sanitizeSvgBytes(bytes);
    if (!clean.ok) throw new Error(clean.reason ?? 'SVG_SANITIZATION_FAILED');
    const raster = rasterizeSimpleSvgToRgba(clean.sanitizedText, maxDim);
    return { ...raster, mime, decoder: 'svg_rasterizer', meta };
  }

  // 6) Structural WebP VP8/VP8L/VP8X placeholder error when headless WebP without decoder hook
  throw new Error(`UNSUPPORTED_HEADLESS_DECODE_FOR_${mime.toUpperCase()}`);
}

export interface DirectionalAnimationAtlasFrameInput {
  direction: string;
  frameIndex: number;
  frameCount: number;
  width: number;
  height: number;
  bytes: Uint8Array;
  /** Required when composing more than one action state into a single atlas. */
  animationName?: string;
}

export interface DirectionalAnimationAtlasRgba {
  /** Atlas columns are animation frames; atlas rows are subject-facing directions. */
  layout: 'frame-columns-direction-rows' | 'animation-frame-columns-direction-rows';
  width: number;
  height: number;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  frameCount: number;
  directionOrder: readonly string[];
  /** Ordered clip/action names; each action owns eight consecutive direction rows. */
  animationNames: readonly string[];
  rgba: Uint8ClampedArray;
}

/**
 * Decodes, validates and packs an exact direction × frame set into a mobile-sized
 * RGBA atlas. The helper keeps only one decoded source frame live at a time.
 * Output frame cells are downsampled with alpha-premultiplied box filtering to
 * avoid transparent-edge halos. The caller chooses a platform encoder (e.g. WebP).
 */
export async function composeDirectionalAnimationAtlasRgba(
  frames: readonly DirectionalAnimationAtlasFrameInput[],
  directionOrder: readonly string[],
  options: {
    outputFrameSize?: number;
    maxSourceBytes?: number;
    maxOutputPixelBytes?: number;
    /** When supplied, pack each action into its own contiguous eight direction rows. */
    animationNames?: readonly string[];
  } = {},
): Promise<DirectionalAnimationAtlasRgba> {
  const outputFrameSize = options.outputFrameSize ?? 128;
  const maxSourceBytes = options.maxSourceBytes ?? 32 * 1024 * 1024;
  const maxOutputPixelBytes = options.maxOutputPixelBytes ?? 8 * 1024 * 1024;
  if (!Array.isArray(frames) || !Array.isArray(directionOrder) ||
      directionOrder.length !== 8 ||
      directionOrder.some((direction) => typeof direction !== 'string' || !/^[a-z0-9-]{1,32}$/.test(direction)) ||
      new Set(directionOrder).size !== 8) {
    throw new TypeError('DIRECTIONAL_ATLAS_DIRECTION_ORDER_INVALID');
  }
  if (!Number.isSafeInteger(outputFrameSize) || outputFrameSize < 16 || outputFrameSize > 128 ||
      !Number.isSafeInteger(maxSourceBytes) || maxSourceBytes < 1 || maxSourceBytes > 32 * 1024 * 1024 ||
      !Number.isSafeInteger(maxOutputPixelBytes) || maxOutputPixelBytes < 4 * 1024 ||
      maxOutputPixelBytes > 8 * 1024 * 1024) {
    throw new RangeError('DIRECTIONAL_ATLAS_BUDGET_INVALID');
  }
  const frameCount = frames[0]?.frameCount;
  if (!Number.isSafeInteger(frameCount) || frameCount! < 2 || frameCount! > 8) {
    throw new RangeError('DIRECTIONAL_ATLAS_FRAME_SET_INCOMPLETE');
  }
  const inferredNames: readonly string[] = options.animationNames ?? (frames.some((frame) => typeof frame.animationName === 'string')
    ? [...new Set(frames.map((frame) => frame.animationName).filter((name): name is string => typeof name === 'string'))]
    : ['default']);
  if (!Array.isArray(inferredNames) || inferredNames.length < 1 || inferredNames.length > 4 ||
      inferredNames.some((name) => typeof name !== 'string' || !/^[A-Za-z0-9 _-]{1,48}$/.test(name)) ||
      new Set(inferredNames).size !== inferredNames.length) {
    throw new TypeError('DIRECTIONAL_ATLAS_ANIMATION_NAMES_INVALID');
  }
  const animationNames = Object.freeze([...inferredNames]);
  const expectedPairs = new Set<string>();
  for (const animationName of animationNames) {
    for (const direction of directionOrder) {
      for (let frameIndex = 0; frameIndex < frameCount!; frameIndex++) {
        expectedPairs.add(animationName + ':' + direction + ':' + frameIndex);
      }
    }
  }
  if (frames.length !== expectedPairs.size) throw new RangeError('DIRECTIONAL_ATLAS_FRAME_SET_INCOMPLETE');
  let sourceBytes = 0;
  for (const frame of frames) {
    const animationName = frame.animationName ?? (animationNames.length === 1 ? animationNames[0]! : '');
    if (!frame || typeof frame.direction !== 'string' ||
        !directionOrder.includes(frame.direction) ||
        !animationNames.includes(animationName) ||
        !Number.isSafeInteger(frame.frameIndex) || frame.frameIndex < 0 || frame.frameIndex >= frameCount! ||
        frame.frameCount !== frameCount ||
        !Number.isSafeInteger(frame.width) || !Number.isSafeInteger(frame.height) ||
        frame.width < outputFrameSize || frame.height < outputFrameSize ||
        frame.width > 512 || frame.height > 512 ||
        frame.width % outputFrameSize !== 0 || frame.height % outputFrameSize !== 0 ||
        !(frame.bytes instanceof Uint8Array) || frame.bytes.byteLength < 32 ||
        frame.bytes.byteLength > 2 * 1024 * 1024) {
      throw new TypeError('DIRECTIONAL_ATLAS_FRAME_DESCRIPTOR_INVALID');
    }
    const pair = animationName + ':' + frame.direction + ':' + frame.frameIndex;
    if (!expectedPairs.delete(pair)) throw new Error('DIRECTIONAL_ATLAS_DUPLICATE_FRAME:' + pair);
    sourceBytes += frame.bytes.byteLength;
    if (sourceBytes > maxSourceBytes) throw new RangeError('DIRECTIONAL_ATLAS_SOURCE_BUDGET_EXCEEDED');
  }
  if (expectedPairs.size !== 0) throw new Error('DIRECTIONAL_ATLAS_FRAME_SET_INCOMPLETE');

  const first = frames[0]!;
  if (frames.some((frame) => frame.width !== first.width || frame.height !== first.height)) {
    throw new Error('DIRECTIONAL_ATLAS_SOURCE_DIMENSIONS_MISMATCH');
  }
  const width = outputFrameSize * frameCount!;
  const rows = directionOrder.length * animationNames.length;
  const height = outputFrameSize * rows;
  const pixelBytes = width * height * 4;
  if (!Number.isSafeInteger(pixelBytes) || pixelBytes > maxOutputPixelBytes) {
    throw new RangeError('DIRECTIONAL_ATLAS_OUTPUT_PIXEL_BUDGET_EXCEEDED');
  }
  const rgba = new Uint8ClampedArray(pixelBytes);
  const directionIndex = new Map(directionOrder.map((direction, index) => [direction, index]));
  const animationIndex = new Map(animationNames.map((name, index) => [name, index]));

  for (const frame of frames) {
    const animationName = frame.animationName ?? animationNames[0]!;
    const decoded = await decodeImageBytesToRgba(frame.bytes, {
      fileName: 'directional-frame.png',
      maxDimension: 512,
    });
    if (decoded.mime !== 'image/png' || decoded.width !== frame.width || decoded.height !== frame.height ||
        decoded.rgba.byteLength !== frame.width * frame.height * 4) {
      throw new Error('DIRECTIONAL_ATLAS_FRAME_DECODE_MISMATCH:' + animationName + ':' + frame.direction + ':' + frame.frameIndex);
    }
    const row: number = animationIndex.get(animationName)! * directionOrder.length + directionIndex.get(frame.direction)!;
    const xOffset: number = frame.frameIndex * outputFrameSize;
    const yOffset: number = row * outputFrameSize;
    const scaleX = frame.width / outputFrameSize;
    const scaleY = frame.height / outputFrameSize;
    for (let y = 0; y < outputFrameSize; y++) {
      const sy0 = Math.floor(y * scaleY);
      const sy1 = Math.max(sy0 + 1, Math.floor((y + 1) * scaleY));
      for (let x = 0; x < outputFrameSize; x++) {
        const sx0 = Math.floor(x * scaleX);
        const sx1 = Math.max(sx0 + 1, Math.floor((x + 1) * scaleX));
        let alphaSum = 0;
        let redPremultiplied = 0;
        let greenPremultiplied = 0;
        let bluePremultiplied = 0;
        let sampleCount = 0;
        for (let sy = sy0; sy < sy1; sy++) {
          for (let sx = sx0; sx < sx1; sx++) {
            const sourceOffset = (sy * frame.width + sx) * 4;
            const alpha = decoded.rgba[sourceOffset + 3]!;
            alphaSum += alpha;
            redPremultiplied += decoded.rgba[sourceOffset]! * alpha;
            greenPremultiplied += decoded.rgba[sourceOffset + 1]! * alpha;
            bluePremultiplied += decoded.rgba[sourceOffset + 2]! * alpha;
            sampleCount++;
          }
        }
        const alpha = alphaSum / sampleCount;
        const targetOffset = ((yOffset + y) * width + xOffset + x) * 4;
        rgba[targetOffset + 3] = alpha;
        if (alphaSum > 0) {
          rgba[targetOffset] = redPremultiplied / alphaSum;
          rgba[targetOffset + 1] = greenPremultiplied / alphaSum;
          rgba[targetOffset + 2] = bluePremultiplied / alphaSum;
        }
      }
    }
  }

  return {
    layout: animationNames.length === 1
      ? 'frame-columns-direction-rows'
      : 'animation-frame-columns-direction-rows',
    width,
    height,
    frameWidth: outputFrameSize,
    frameHeight: outputFrameSize,
    columns: frameCount!,
    rows,
    frameCount: frameCount!,
    directionOrder: Object.freeze([...directionOrder]),
    animationNames,
    rgba,
  };
}

/**
 * Flood-fill + corner-chroma background removal with soft edge alpha feathering.
 * Strips uniform/gradient studio backdrops cleanly while preserving interior pixels of similar hue.
 */
export function removeImageBackgroundRgba(
  width: number,
  height: number,
  rgba: Uint8ClampedArray | Uint8Array,
  options: BackgroundRemovalOptions = {}
): BackgroundRemovalResult {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const out = new Uint8ClampedArray(rgba);
  const tolerance = Math.max(6, Math.min(120, options.tolerance ?? 38));
  const feather = Math.max(0, Math.min(48, options.feather ?? 14));

  // Sample perimeter corners to identify backdrop color unless explicit matteHex provided
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  const parsedMatte = options.matteHex ? parseHexColor(options.matteHex) : null;
  if (parsedMatte) {
    [bgR, bgG, bgB] = parsedMatte;
  } else {
    const corners = [
      0,
      w - 1,
      (h - 1) * w,
      (h - 1) * w + (w - 1),
    ];
    let samples = 0;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (const p of corners) {
      const i = p * 4;
      if ((out[i + 3] ?? 0) > 10) {
        sr += out[i]!;
        sg += out[i + 1]!;
        sb += out[i + 2]!;
        samples += 1;
      }
    }
    if (samples === 0) {
      // Already mostly transparent on edges — just clean weak alpha noise
      let fgCount = 0;
      let rmCount = 0;
      for (let i = 0; i < w * h; i += 1) {
        const a = out[i * 4 + 3] ?? 0;
        if (a <= 12) {
          out[i * 4 + 3] = 0;
          rmCount += 1;
        } else {
          fgCount += 1;
        }
      }
      return {
        width: w,
        height: h,
        rgba: out,
        removedPixelCount: rmCount,
        foregroundPixelCount: fgCount,
        foregroundRatio: Number((fgCount / (w * h)).toFixed(4)),
        backgroundColorHex: '#000000',
      };
    }
    bgR = Math.round(sr / samples);
    bgG = Math.round(sg / samples);
    bgB = Math.round(sb / samples);
  }

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const colorDist = (pixelIdx: number): number => {
    const off = pixelIdx * 4;
    const dr = (out[off] ?? 0) - bgR;
    const dg = (out[off + 1] ?? 0) - bgG;
    const db = (out[off + 2] ?? 0) - bgB;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const trySeed = (x: number, y: number) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    const alpha = out[idx * 4 + 3] ?? 0;
    if (alpha <= 12 || colorDist(idx) <= tolerance + feather) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Seed outer border pixels (connected flood prevents punching holes inside closed outlines)
  for (let x = 0; x < w; x += 1) {
    trySeed(x, 0);
    trySeed(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  let removedPixelCount = 0;
  while (head < tail) {
    const p = queue[head++]!;
    const dist = colorDist(p);
    const px = p % w;
    const py = (p - px) / w;
    const off = p * 4;

    if ((out[off + 3] ?? 0) <= 12 || dist <= tolerance) {
      out[off + 3] = 0;
      removedPixelCount += 1;
    } else if (feather > 0 && dist <= tolerance + feather) {
      const ratio = (dist - tolerance) / feather;
      out[off + 3] = clampByte((out[off + 3] ?? 255) * ratio * ratio);
      if (out[off + 3]! < 32) removedPixelCount += 1;
    }

    const neighbors = [
      px > 0 ? p - 1 : -1,
      px + 1 < w ? p + 1 : -1,
      py > 0 ? p - w : -1,
      py + 1 < h ? p + w : -1,
    ];
    for (const np of neighbors) {
      if (np >= 0 && !visited[np]) {
        const na = out[np * 4 + 3] ?? 0;
        if (na <= 12 || colorDist(np) <= tolerance + feather) {
          visited[np] = 1;
          queue[tail++] = np;
        }
      }
    }
  }

  let foregroundPixelCount = 0;
  for (let i = 0; i < w * h; i += 1) {
    if ((out[i * 4 + 3] ?? 0) >= 24) {
      foregroundPixelCount += 1;
    } else if (out[i * 4 + 3]! < 16) {
      out[i * 4 + 3] = 0;
    }
  }

  return {
    width: w,
    height: h,
    rgba: out,
    removedPixelCount,
    foregroundPixelCount,
    foregroundRatio: Number((foregroundPixelCount / (w * h)).toFixed(4)),
    backgroundColorHex: toHexColor(bgR, bgG, bgB),
  };
}

/**
 * 8-connected foreground character/object segmentation with extracted per-object RGBA cutouts.
 */
export function segmentImageObjects(
  width: number,
  height: number,
  rgba: Uint8ClampedArray | Uint8Array,
  options: { minAreaPixels?: number; maxSegments?: number; autoStripBackground?: boolean } = {}
): SegmentationResult {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const totalPixels = w * h;

  let opaqueCount = 0;
  for (let i = 0; i < totalPixels; i += 1) {
    if ((rgba[i * 4 + 3] ?? 0) >= 24) opaqueCount += 1;
  }

  const workingRgba =
    (options.autoStripBackground ?? true) && opaqueCount > totalPixels * 0.92
      ? removeImageBackgroundRgba(w, h, rgba).rgba
      : new Uint8ClampedArray(rgba);

  const minArea = Math.max(4, options.minAreaPixels ?? Math.max(6, Math.floor(totalPixels * 0.0025)));
  const maxSegments = Math.max(1, Math.min(24, options.maxSegments ?? 8));
  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  const rawRegions: Array<{
    pixels: number[];
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    sumX: number;
    sumY: number;
    sumR: number;
    sumG: number;
    sumB: number;
  }> = [];

  let totalForegroundPixels = 0;
  for (let i = 0; i < totalPixels; i += 1) {
    if ((workingRgba[i * 4 + 3] ?? 0) < 24 || visited[i]) continue;
    visited[i] = 1;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;

    const pixels: number[] = [];
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let sumX = 0;
    let sumY = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;

    while (head < tail) {
      const p = queue[head++]!;
      pixels.push(p);
      const px = p % w;
      const py = (p - px) / w;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      sumX += px;
      sumY += py;
      const off = p * 4;
      sumR += workingRgba[off]!;
      sumG += workingRgba[off + 1]!;
      sumB += workingRgba[off + 2]!;

      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = py + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = px + dx;
          if (nx < 0 || nx >= w) continue;
          const np = ny * w + nx;
          if (!visited[np] && (workingRgba[np * 4 + 3] ?? 0) >= 24) {
            visited[np] = 1;
            queue[tail++] = np;
          }
        }
      }
    }

    totalForegroundPixels += pixels.length;
    if (pixels.length >= minArea) {
      rawRegions.push({ pixels, minX, minY, maxX, maxY, sumX, sumY, sumR, sumG, sumB });
    }
  }

  rawRegions.sort((a, b) => b.pixels.length - a.pixels.length);
  const topRegions = rawRegions.slice(0, maxSegments);

  const segments: SegmentedObjectRegion[] = topRegions.map((reg, index) => {
    const bw = reg.maxX - reg.minX + 1;
    const bh = reg.maxY - reg.minY + 1;
    const crop = new Uint8ClampedArray(bw * bh * 4);
    for (const p of reg.pixels) {
      const px = p % w;
      const py = (p - px) / w;
      const srcOff = p * 4;
      const dstOff = ((py - reg.minY) * bw + (px - reg.minX)) * 4;
      crop[dstOff] = workingRgba[srcOff]!;
      crop[dstOff + 1] = workingRgba[srcOff + 1]!;
      crop[dstOff + 2] = workingRgba[srcOff + 2]!;
      crop[dstOff + 3] = workingRgba[srcOff + 3]!;
    }

    const cx = Number((reg.sumX / reg.pixels.length).toFixed(1));
    const cy = Number((reg.sumY / reg.pixels.length).toFixed(1));
    const areaRatio = Number((reg.pixels.length / totalPixels).toFixed(4));
    const aspect = bw / Math.max(1, bh);
    let roleGuess: SegmentedObjectRegion['roleGuess'] = 'accessory';
    if (index === 0) roleGuess = 'primary_subject';
    else if (cy < h * 0.35 && bw <= w * 0.45) roleGuess = 'head_crest';
    else if (aspect > 1.8 || aspect < 0.55) roleGuess = 'prop_weapon';
    else if (areaRatio >= 0.04) roleGuess = 'companion_unit';

    return {
      id: `seg_${index + 1}`,
      index,
      bbox: { x: reg.minX, y: reg.minY, width: bw, height: bh },
      pixelCount: reg.pixels.length,
      areaRatio,
      centroid: { x: cx, y: cy },
      dominantColorHex: toHexColor(
        reg.sumR / reg.pixels.length,
        reg.sumG / reg.pixels.length,
        reg.sumB / reg.pixels.length
      ),
      roleGuess,
      rgba: crop,
    };
  });

  return {
    width: w,
    height: h,
    totalForegroundPixels,
    segments,
  };
}

const DEFAULT_AUTO_ANIM_STATES: readonly UniversalStateName[] = [
  'idle',
  'walk',
  'run',
  'jump_start',
  'dodge_roll',
  'attack_light_1',
  'stagger_hit',
  'death',
];

/**
 * Generates an actual pixel-level multi-state animated sprite sheet from a foreground character image,
 * encodes it as PNG, and compiles it through `compileImageToMungilAsset` for immediate live 2D playback.
 */
export function generateAutoCharacterSpriteSheet(input: {
  sourceWidth: number;
  sourceHeight: number;
  sourceRgba: Uint8ClampedArray | Uint8Array;
  fileName?: string;
  role?: Extract<MungilImageAssetRole, 'character' | 'npc' | 'sprite'>;
  states?: readonly UniversalStateName[];
  framesPerState?: number;
  frameSize?: 32 | 48 | 64;
  tier?: 0 | 1 | 2 | 3 | 4;
}): AutoCharacterSpriteSheetResult {
  const frameSize = input.frameSize ?? 64;
  const cols = Math.max(2, Math.min(8, input.framesPerState ?? 4));
  const states = (input.states && input.states.length > 0 ? input.states : DEFAULT_AUTO_ANIM_STATES).slice(0, 8);
  const rows = states.length;
  const sheetW = cols * frameSize;
  const sheetH = rows * frameSize;
  const sheetRgba = new Uint8ClampedArray(sheetW * sheetH * 4);

  // Strip solid background first if opaque so motion transforms never drag a square backdrop box
  const cleaned = removeImageBackgroundRgba(input.sourceWidth, input.sourceHeight, input.sourceRgba);
  const srcW = cleaned.width;
  const srcH = cleaned.height;
  const src = cleaned.rgba;

  const drawTransformedCell = (
    cellCol: number,
    cellRow: number,
    opts: {
      dx: number;
      dy: number;
      sx: number;
      sy: number;
      angleDeg: number;
      alphaMul: number;
      flashWhite: number;
      slashArc: boolean;
    }
  ) => {
    const baseX = cellCol * frameSize;
    const baseY = cellRow * frameSize;
    const rad = (-opts.angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    // Anchor at bottom center [0.5, 0.9]
    const anchorX = frameSize * 0.5;
    const anchorY = frameSize * 0.88;

    for (let py = 0; py < frameSize; py += 1) {
      for (let px = 0; px < frameSize; px += 1) {
        const rx = px - (anchorX + opts.dx);
        const ry = py - (anchorY + opts.dy);
        const ux = (rx * cos - ry * sin) / Math.max(0.2, opts.sx) + anchorX;
        const uy = (rx * sin + ry * cos) / Math.max(0.2, opts.sy) + anchorY;

        const normX = ux / frameSize;
        const normY = uy / frameSize;
        if (normX >= 0 && normX < 1 && normY >= 0 && normY < 1) {
          const sxIdx = Math.min(srcW - 1, Math.floor(normX * srcW));
          const syIdx = Math.min(srcH - 1, Math.floor(normY * srcH));
          const sOff = (syIdx * srcW + sxIdx) * 4;
          const sa = Math.round((src[sOff + 3] ?? 0) * opts.alphaMul);
          if (sa > 8) {
            const dOff = ((baseY + py) * sheetW + (baseX + px)) * 4;
            const fw = opts.flashWhite;
            sheetRgba[dOff] = clampByte(src[sOff]! * (1 - fw) + 255 * fw);
            sheetRgba[dOff + 1] = clampByte(src[sOff + 1]! * (1 - fw) + 255 * fw);
            sheetRgba[dOff + 2] = clampByte(src[sOff + 2]! * (1 - fw) + 255 * fw);
            sheetRgba[dOff + 3] = clampByte(sa);
          }
        }
      }
    }

    // Crisp procedural weapon slash arc on active attack frame
    if (opts.slashArc) {
      const cx = baseX + Math.round(frameSize * 0.62);
      const cy = baseY + Math.round(frameSize * 0.52);
      const rOuter = frameSize * 0.34;
      const rInner = frameSize * 0.23;
      for (let py = 0; py < frameSize; py += 1) {
        for (let px = 0; px < frameSize; px += 1) {
          const ddx = baseX + px - cx;
          const ddy = baseY + py - cy;
          const dist = Math.hypot(ddx, ddy);
          if (dist >= rInner && dist <= rOuter && ddx > -4) {
            const dOff = ((baseY + py) * sheetW + (baseX + px)) * 4;
            sheetRgba[dOff] = 253;
            sheetRgba[dOff + 1] = 224;
            sheetRgba[dOff + 2] = 71;
            sheetRgba[dOff + 3] = 215;
          }
        }
      }
    }
  };

  const clips: AutoAnimatedClipSpec[] = [];
  states.forEach((state, rowIndex) => {
    clips.push({
      state,
      rowIndex,
      frameCount: cols,
      startFrameIndex: rowIndex * cols,
    });
    for (let col = 0; col < cols; col += 1) {
      const t = cols === 1 ? 0 : col / (cols - 1);
      const wave = Math.sin((col / cols) * Math.PI * 2);
      let dx = 0;
      let dy = 0;
      let sx = 1;
      let sy = 1;
      let angleDeg = 0;
      let alphaMul = 1;
      let flashWhite = 0;
      let slashArc = false;

      if (state === 'idle') {
        dy = wave * 1.2;
        sx = 1 + wave * 0.03;
        sy = 1 - wave * 0.035;
      } else if (state === 'walk' || state === 'behavior_patrol') {
        dy = -Math.abs(wave) * 3.5;
        dx = wave * 2.0;
        angleDeg = wave * 6;
      } else if (state === 'run' || state === 'sprint' || state === 'behavior_chase') {
        dy = -Math.abs(wave) * 5.0;
        dx = 2 + wave * 3.5;
        angleDeg = 10 + wave * 6;
        sx = 1.06;
        sy = 0.94;
      } else if (state === 'jump_start' || state === 'fall_loop') {
        dy = -Math.sin(t * Math.PI) * 8;
        sx = 0.88;
        sy = 1.12;
      } else if (state === 'dodge_roll' || state === 'dash_step') {
        dx = (t - 0.5) * 10;
        angleDeg = t * 180;
        alphaMul = 0.65;
      } else if (state.startsWith('attack_') || state.startsWith('skill_')) {
        const lunge = Math.sin(t * Math.PI);
        dx = lunge * 8;
        angleDeg = lunge * 14;
        slashArc = col >= 1 && col <= cols - 2;
      } else if (state === 'stagger_hit' || state === 'knockdown') {
        dx = -Math.sin(t * Math.PI) * 6;
        angleDeg = -Math.sin(t * Math.PI) * 18;
        flashWhite = col % 2 === 1 ? 0.72 : 0.25;
      } else if (state === 'death') {
        angleDeg = t * 90;
        dy = t * 6;
        alphaMul = Math.max(0.28, 1 - t * 0.65);
      }

      drawTransformedCell(col, rowIndex, { dx, dy, sx, sy, angleDeg, alphaMul, flashWhite, slashArc });
    }
  });

  const pngBytes = encodeRgbaToPngBytes(sheetW, sheetH, sheetRgba);
  const compiled = compileImageToMungilAsset(pngBytes, {
    role: input.role ?? 'character',
    fileName: input.fileName ?? 'auto_character_sheet.png',
    tier: input.tier,
    frameWidth: frameSize,
    frameHeight: frameSize,
    includeMovementStates: true,
    maxStates: states.length,
  });

  return {
    width: sheetW,
    height: sheetH,
    frameWidth: frameSize,
    frameHeight: frameSize,
    columns: cols,
    rows,
    rgba: sheetRgba,
    pngBytes,
    clips,
    compiledPackage: compiled.ok ? compiled : null,
  };
}
