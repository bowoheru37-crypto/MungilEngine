import { isAdtsAacBytes, isMidiBytes } from './audio.ts';
import { MAX_GIF_FRAMES } from './mediaFormatDecoders.ts';
import { inspectAssetBytes } from './storage.ts';
import { crc32 } from './zipArchive.ts';

export type WorkshopIntakeKind = '3D' | 'Image' | 'Audio' | 'Video' | 'Other';
export interface WorkshopIntakeClassification {
  category: WorkshopIntakeKind;
  mime: string;
}

function ascii(bytes: Uint8Array, offset: number, value: string): boolean {
  if (offset < 0 || offset + value.length > bytes.length) return false;
  for (let i = 0; i < value.length; i++) {
    if (bytes[offset + i] !== value.charCodeAt(i)) return false;
  }
  return true;
}

function extension(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** Canonical key for case- and Unicode-insensitive portable asset paths. */
export function getWorkshopPortablePathKey(path: string): string {
  if (typeof path !== 'string') throw new TypeError('WORKSHOP_INVALID_ASSET_PATH');
  return path.normalize('NFC')
    .toLowerCase()
    .replace(/\u00df/g, 'ss')
    .replace(/\u1e9e/g, 'ss')
    .replace(/\u017f/g, 's')
    .replace(/\u03c2/g, '\u03c3')
    .normalize('NFC');
}

function isSafeRelativeAssetPath(path: string): boolean {
  if (typeof path !== 'string' || path.length < 1 || path.length > 512 ||
      path !== path.trim() || path.startsWith('/') || path.includes('\\') ||
      path.includes(':')) return false;
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return false;
  }

  return path.split('/').every((segment) => {
    if (!segment || segment === '.' || segment === '..' ||
        segment.endsWith('.') || segment.endsWith(' ')) return false;
    const deviceStem = segment.split('.')[0]!.toLowerCase();
    return !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/.test(deviceStem);
  });
}

const MAX_WORKSHOP_INTAKE_BYTES = 24 * 1024 * 1024;
const MAX_RASTER_DIMENSION = 4096;
const MAX_RASTER_PIXELS = 8_388_608;
const MAX_PNG_CHUNKS = 4096;

function isBoundedPng(bytes: Uint8Array): boolean {
  if (bytes.length < 57 ||
      bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47 ||
      bytes[4] !== 0x0d || bytes[5] !== 0x0a || bytes[6] !== 0x1a || bytes[7] !== 0x0a) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8, false) !== 13 || !ascii(bytes, 12, 'IHDR')) return false;
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  const bitDepth = bytes[24]!;
  const colorType = bytes[25]!;
  const compressionMethod = bytes[26]!;
  const filterMethod = bytes[27]!;
  const interlaceMethod = bytes[28]!;
  const validBitDepth =
    (colorType === 0 && [1, 2, 4, 8, 16].includes(bitDepth)) ||
    (colorType === 2 && [8, 16].includes(bitDepth)) ||
    (colorType === 3 && [1, 2, 4, 8].includes(bitDepth)) ||
    (colorType === 4 && [8, 16].includes(bitDepth)) ||
    (colorType === 6 && [8, 16].includes(bitDepth));
  if (width < 1 || height < 1 ||
      width > MAX_RASTER_DIMENSION || height > MAX_RASTER_DIMENSION ||
      width * height > MAX_RASTER_PIXELS || !validBitDepth ||
      compressionMethod !== 0 || filterMethod !== 0 || interlaceMethod > 1) return false;

  // Walk the complete chunk stream before allowing a browser decoder to see it.
  // Each chunk must fit, have a valid CRC, and obey PNG's IHDR/IDAT/IEND ordering.
  let cursor = 8;
  let chunkIndex = 0;
  let sawImageData = false;
  let endedImageData = false;
  let sawPalette = false;
  let totalImageDataBytes = 0;
  while (cursor <= bytes.length - 12) {
    // PNG files are already byte-bounded; cap the number of tiny chunks too so
    // an attacker cannot turn a small selection into unbounded parser work.
    if (chunkIndex >= MAX_PNG_CHUNKS) return false;
    const chunkLength = view.getUint32(cursor, false);
    const chunkStart = cursor + 4;
    const dataStart = chunkStart + 4;
    if (chunkLength > bytes.length - dataStart - 4) return false;
    const chunkEnd = dataStart + chunkLength;
    const storedCrc = view.getUint32(chunkEnd, false);
    if (crc32(bytes.subarray(chunkStart, chunkEnd)) !== storedCrc) return false;

    const isHeader = ascii(bytes, chunkStart, 'IHDR');
    const isData = ascii(bytes, chunkStart, 'IDAT');
    const isEnd = ascii(bytes, chunkStart, 'IEND');
    const type = bytes.subarray(chunkStart, dataStart);
    for (const code of type) {
      if (!((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a))) return false;
    }
    if ((type[2]! & 0x20) !== 0) return false; // PNG reserves the third type bit as zero.
    if (chunkIndex === 0) {
      if (!isHeader || chunkLength !== 13) return false;
    } else if (isHeader) {
      return false;
    }

    const isPalette = ascii(bytes, chunkStart, 'PLTE');
    const isAncillary = (bytes[chunkStart]! & 0x20) !== 0;
    if (isData) {
      if (endedImageData || (colorType === 3 && !sawPalette)) return false;
      sawImageData = true;
      totalImageDataBytes += chunkLength;
    } else {
      if (sawImageData && !isEnd) endedImageData = true;
      if (!isHeader && !isEnd && !isPalette && !isAncillary) return false;
      if (isPalette) {
        // PLTE is optional for truecolor/truecolor-alpha, required for indexed
        // color, forbidden for grayscale formats, and may appear only once.
        if (sawPalette || sawImageData || colorType === 0 || colorType === 4 ||
            chunkLength < 3 || chunkLength > 768 || chunkLength % 3 !== 0) return false;
        const paletteEntries = chunkLength / 3;
        if (colorType === 3 && paletteEntries > (1 << bitDepth)) return false;
        sawPalette = true;
      }
    }

    cursor = chunkEnd + 4;
    chunkIndex++;
    if (isEnd) {
      return chunkLength === 0 && sawImageData && totalImageDataBytes > 0 &&
        (colorType !== 3 || sawPalette) && cursor === bytes.length;
    }
  }
  return false;
}

function isMp4(bytes: Uint8Array): boolean {
  if (bytes.length < 12 || !ascii(bytes, 4, 'ftyp')) return false;
  const boxSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, false);
  return boxSize >= 12 && boxSize <= bytes.byteLength;
}

function isWebm(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 &&
    bytes[2] === 0xdf && bytes[3] === 0xa3;
}

function isBoundedBmp(bytes: Uint8Array): boolean {
  if (bytes.length < 54 || !ascii(bytes, 0, 'BM')) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const declaredFileSize = view.getUint32(2, true);
  const pixelOffset = view.getUint32(10, true);
  const dibSize = view.getUint32(14, true);
  if (declaredFileSize !== bytes.byteLength ||
      dibSize < 40 ||
      dibSize > bytes.byteLength - 14) return false;

  const width = view.getInt32(18, true);
  const signedHeight = view.getInt32(22, true);
  // -2^31 cannot be made positive with Math.abs in a signed 32-bit field.
  if (signedHeight === -0x80000000) return false;
  const height = Math.abs(signedHeight);
  const planes = view.getUint16(26, true);
  const bitsPerPixel = view.getUint16(28, true);
  const compression = view.getUint32(30, true);
  const imageSize = view.getUint32(34, true);
  const colorsUsed = view.getUint32(46, true);
  if (width < 1 || height < 1 || planes !== 1 ||
      width > MAX_RASTER_DIMENSION || height > MAX_RASTER_DIMENSION ||
      width * height > MAX_RASTER_PIXELS ||
      ![1, 4, 8, 16, 24, 32].includes(bitsPerPixel)) return false;

  // Accept only uncompressed RGB or bounded BI_BITFIELDS. RLE/JPEG/PNG
  // compression requires a dedicated parser and is deliberately fail-closed.
  if (compression !== 0 &&
      !(compression === 3 && (bitsPerPixel === 16 || bitsPerPixel === 32))) return false;
  if (compression === 3 && dibSize > 40 && dibSize < 52) return false;

  let minimumPixelOffset = 14 + dibSize;
  if (compression === 3 && dibSize === 40) {
    // BITMAPINFOHEADER stores the three channel masks after the 40-byte DIB.
    if (bytes.byteLength < 66) return false;
    const masks = [
      view.getUint32(54, true),
      view.getUint32(58, true),
      view.getUint32(62, true),
    ];
    const maskLimit = bitsPerPixel === 16 ? 0xffff : 0xffffffff;
    if (masks.some((mask) => mask === 0 || mask > maskLimit) ||
        (masks[0]! & masks[1]!) !== 0 ||
        (masks[0]! & masks[2]!) !== 0 ||
        (masks[1]! & masks[2]!) !== 0) return false;
    minimumPixelOffset += 12;
  } else if (compression === 3) {
    // BITMAPV2/V3 headers carry their masks inside the DIB header.
    const masks = [
      view.getUint32(54, true),
      view.getUint32(58, true),
      view.getUint32(62, true),
    ];
    const maskLimit = bitsPerPixel === 16 ? 0xffff : 0xffffffff;
    if (masks.some((mask) => mask === 0 || mask > maskLimit) ||
        (masks[0]! & masks[1]!) !== 0 ||
        (masks[0]! & masks[2]!) !== 0 ||
        (masks[1]! & masks[2]!) !== 0) return false;
  }

  const paletteEntries = colorsUsed || (bitsPerPixel <= 8 ? 1 << bitsPerPixel : 0);
  if (bitsPerPixel <= 8 && paletteEntries > (1 << bitsPerPixel)) return false;
  if (paletteEntries > Math.floor((bytes.byteLength - minimumPixelOffset) / 4)) return false;
  minimumPixelOffset += paletteEntries * 4;
  if (pixelOffset < minimumPixelOffset || pixelOffset > declaredFileSize) return false;

  // BMP rows are padded to a 4-byte boundary. Check the complete pixel array
  // before classifying the file, not just the DIB header and dimensions.
  const rowBytes = Math.ceil((width * bitsPerPixel) / 32) * 4;
  const requiredPixelBytes = rowBytes * height;
  if (imageSize !== 0 && imageSize < requiredPixelBytes) return false;
  if (pixelOffset + requiredPixelBytes > declaredFileSize) return false;
  if (imageSize !== 0 && pixelOffset + imageSize > declaredFileSize) return false;
  return true;
}

function isMidi(bytes: Uint8Array): boolean {
  return isMidiBytes(bytes);
}

const MAX_BINARY_STL_TRIANGLES = 200_000;

function isBoundedStl(bytes: Uint8Array): boolean {
  if (bytes.length >= 84) {
    const triCount = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
    if (triCount <= MAX_BINARY_STL_TRIANGLES && 84 + triCount * 50 === bytes.byteLength) {
      return true;
    }
  }
  const probe = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.min(bytes.byteLength, 4096)));
  return /^\s*solid\b/i.test(probe) && /\bfacet\s+normal\b/i.test(probe);
}

function isBoundedPly(bytes: Uint8Array): boolean {
  if (bytes.length < 24 || !(ascii(bytes, 0, 'ply\n') || ascii(bytes, 0, 'ply\r\n'))) return false;
  const header = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.min(bytes.byteLength, 8192)));
  return /\r?\nformat\s+(?:ascii|binary_little_endian|binary_big_endian)\s+1\.0\r?\n/.test(header) &&
    /\r?\nend_header\r?\n/.test(header);
}

/** Hard limits applied before the browser's GIF decoder is allowed to run. */
const MAX_GIF_DIMENSION = 4096;
const MAX_GIF_CANVAS_PIXELS = 4_194_304;
const MAX_GIF_TOTAL_FRAME_PIXELS = 4_194_304;

function isBoundedGif(bytes: Uint8Array): boolean {
  if (bytes.length < 27 || !(ascii(bytes, 0, 'GIF87a') || ascii(bytes, 0, 'GIF89a'))) return false;
  const readU16 = (offset: number) => bytes[offset]! | (bytes[offset + 1]! << 8);
  const screenWidth = readU16(6);
  const screenHeight = readU16(8);
  const screenPixels = screenWidth * screenHeight;
  if (screenWidth < 1 || screenHeight < 1 ||
      screenWidth > MAX_GIF_DIMENSION || screenHeight > MAX_GIF_DIMENSION ||
      screenPixels > MAX_GIF_CANVAS_PIXELS) return false;

  let cursor = 13;
  const screenPacked = bytes[10]!;
  // Color-resolution and sort bits in the logical screen descriptor are valid metadata.
  if ((screenPacked & 0x80) !== 0) {
    cursor += 3 * (1 << ((screenPacked & 0x07) + 1));
    if (cursor > bytes.length) return false;
  }

  let frameCount = 0;
  let totalFramePixels = 0;
  const skipSubBlocks = (start: number, requirePayload = false): number | null => {
    let offset = start;
    let payloadBytes = 0;
    while (offset < bytes.length) {
      const size = bytes[offset++]!;
      if (size === 0) return !requirePayload || payloadBytes > 0 ? offset : null;
      if (size > bytes.length - offset) return null;
      payloadBytes += size;
      offset += size;
    }
    return null;
  };

  while (cursor < bytes.length) {
    const marker = bytes[cursor++]!;
    if (marker === 0x3b) return cursor === bytes.length && frameCount > 0;
    if (marker === 0x21) {
      if (cursor >= bytes.length) return false;
      const label = bytes[cursor++]!;
      if (label === 0xf9) {
        // Graphic Control Extension has one fixed four-byte payload and a
        // mandatory zero terminator; accepting arbitrary sub-blocks here can
        // let malformed control metadata reach the browser decoder.
        if (cursor + 6 > bytes.length || bytes[cursor] !== 4 || bytes[cursor + 5] !== 0) return false;
        const packed = bytes[cursor + 1]!;
        const disposalMethod = (packed >>> 2) & 0x07;
        if ((packed & 0xe0) !== 0 || disposalMethod > 3) return false;
        cursor += 6;
      } else if (label === 0x01 || label === 0xff) {
        // Plain Text and Application extensions begin with fixed-size headers.
        const expectedHeaderSize = label === 0x01 ? 12 : 11;
        if (cursor >= bytes.length || bytes[cursor] !== expectedHeaderSize ||
            expectedHeaderSize > bytes.length - cursor - 1) return false;
        cursor += expectedHeaderSize + 1;
        const end = skipSubBlocks(cursor);
        if (end === null) return false;
        cursor = end;
      } else if (label === 0xfe) {
        // Comment extensions contain only a terminated sub-block sequence.
        const end = skipSubBlocks(cursor);
        if (end === null) return false;
        cursor = end;
      } else {
        // Reject unknown extension labels rather than guessing their layout.
        return false;
      }
      continue;
    }
    if (marker !== 0x2c || cursor + 9 > bytes.length) return false;

    const left = readU16(cursor);
    const top = readU16(cursor + 2);
    const width = readU16(cursor + 4);
    const height = readU16(cursor + 6);
    const descriptorPacked = bytes[cursor + 8]!;
    const framePixels = width * height;
    // Bits 3-4 are reserved in the image descriptor.
    if ((descriptorPacked & 0x18) !== 0 ||
        width < 1 || height < 1 || left + width > screenWidth || top + height > screenHeight ||
        framePixels > MAX_GIF_TOTAL_FRAME_PIXELS ||
        totalFramePixels > MAX_GIF_TOTAL_FRAME_PIXELS - framePixels) return false;
    totalFramePixels += framePixels;
    frameCount++;
    if (frameCount > MAX_GIF_FRAMES) return false;
    cursor += 9;

    if ((descriptorPacked & 0x80) !== 0) {
      cursor += 3 * (1 << ((descriptorPacked & 0x07) + 1));
      if (cursor > bytes.length) return false;
    }
    if (cursor >= bytes.length) return false;
    const lzwMinimumCodeSize = bytes[cursor++]!;
    if (lzwMinimumCodeSize < 2 || lzwMinimumCodeSize > 8) return false;
    const end = skipSubBlocks(cursor, true);
    if (end === null) return false;
    cursor = end;
  }
  return false;
}

/**
 * Strict, extension-aware intake classification. Unknown or mismatched payloads
 * remain rejected instead of being treated as previewable based on their name.
 * Deep format validation still belongs to the relevant parser/preflight adapter.
 */
export function classifyWorkshopIntake(
  path: string,
  bytes: Uint8Array,
  maxBytes = 24 * 1024 * 1024
): WorkshopIntakeClassification | null {
  if (!isSafeRelativeAssetPath(path) ||
      !(bytes instanceof Uint8Array) ||
      !Number.isSafeInteger(maxBytes) ||
      maxBytes < 1 ||
      maxBytes > MAX_WORKSHOP_INTAKE_BYTES ||
      bytes.byteLength < 1 ||
      bytes.byteLength > maxBytes) return null;
  const ext = extension(path);
  const basename = path.slice(path.lastIndexOf('/') + 1);

  if (ext === 'glb' || ext === 'gltf' || ext === 'obj') {
    const inspected = inspectAssetBytes(bytes, basename, { maxSingleBytes: maxBytes });
    return inspected.ok && inspected.asset.kind === 'model'
      ? { category: '3D', mime: ext === 'glb' ? 'model/gltf-binary' : ext === 'gltf' ? 'model/gltf+json' : 'model/obj' }
      : null;
  }
  if (ext === 'stl' && isBoundedStl(bytes)) {
    return { category: '3D', mime: 'model/stl' };
  }
  if (ext === 'ply' && isBoundedPly(bytes)) {
    return { category: '3D', mime: 'model/ply' };
  }
  if (ext === 'svg') {
    const inspected = inspectAssetBytes(bytes, basename, { maxSingleBytes: maxBytes });
    return inspected.ok && inspected.asset.kind === 'image'
      ? { category: 'Image', mime: 'image/svg+xml' }
      : null;
  }
  if (ext === 'png' && isBoundedPng(bytes)) {
    return { category: 'Image', mime: 'image/png' };
  }
  if ((ext === 'jpg' || ext === 'jpeg') && bytes.length >= 3 &&
      bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { category: 'Image', mime: 'image/jpeg' };
  }
  if (ext === 'webp' && bytes.length >= 12 && ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) {
    return { category: 'Image', mime: 'image/webp' };
  }
  if (ext === 'bmp' && isBoundedBmp(bytes)) {
    return { category: 'Image', mime: 'image/bmp' };
  }
  if (ext === 'gif' && isBoundedGif(bytes)) {
    return { category: 'Image', mime: 'image/gif' };
  }
  if (ext === 'avif' && bytes.length >= 12 && ascii(bytes, 4, 'ftyp') &&
      (ascii(bytes, 8, 'avif') || ascii(bytes, 8, 'avis') || ascii(bytes, 8, 'mif1'))) {
    return { category: 'Image', mime: 'image/avif' };
  }
  if (ext === 'wav' && bytes.length >= 12 && ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WAVE')) {
    return { category: 'Audio', mime: 'audio/wav' };
  }
  if ((ext === 'ogg' || ext === 'oga') && bytes.length >= 4 && ascii(bytes, 0, 'OggS')) {
    return { category: 'Audio', mime: 'audio/ogg' };
  }
  if (ext === 'flac' && bytes.length >= 42 && ascii(bytes, 0, 'fLaC')) {
    return { category: 'Audio', mime: 'audio/flac' };
  }
  if ((ext === 'mid' || ext === 'midi') && isMidi(bytes)) {
    return { category: 'Audio', mime: 'audio/midi' };
  }
  if (ext === 'aac' && (isAdtsAacBytes(bytes) || isMp4(bytes))) {
    return { category: 'Audio', mime: isAdtsAacBytes(bytes) ? 'audio/aac' : 'audio/mp4' };
  }
  if (ext === 'mp3' && bytes.length >= 3 &&
      (ascii(bytes, 0, 'ID3') || (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0))) {
    return { category: 'Audio', mime: 'audio/mpeg' };
  }
  if (ext === 'm4a' && isMp4(bytes)) return { category: 'Audio', mime: 'audio/mp4' };
  if (ext === 'mp4' && isMp4(bytes)) return { category: 'Video', mime: 'video/mp4' };
  if (ext === 'webm' && isWebm(bytes)) return { category: 'Video', mime: 'video/webm' };
  if (ext === 'json') {
    try {
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      return { category: 'Other', mime: 'application/json' };
    } catch {
      return null;
    }
  }
  return null;
}

/** Browser File.name should be a basename; reject path-like and control-character names. */
export function normalizeWorkshopFileName(rawName: string): string | null {
  if (typeof rawName !== 'string' || rawName.length < 1 || rawName.length > 320 ||
      /[<>:"\/\\|?*\u0000-\u001f\u007f-\u009f]/.test(rawName)) return null;

  const normalized = rawName.normalize('NFC');
  if (normalized.length < 1 || normalized.length > 160 ||
      normalized === '.' || normalized === '..' ||
      normalized.endsWith('.') || normalized.endsWith(' ')) return null;

  // Keep single-file imports portable across Windows, macOS and Linux.
  // Windows device names remain reserved even when an extension is present.
  const deviceStem = normalized.split('.')[0]!.toLowerCase();
  if (/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/.test(deviceStem)) return null;
  return normalized;
}

export interface WorkshopIntakeCandidate {
  path: string;
  bytes: Uint8Array;
}

/**
 * Deduplicates one intake batch using NFC + case-insensitive portable paths.
 * Identical bytes at the exact same path are safe duplicates; ambiguous path
 * aliases or different payloads are excluded rather than silently overwritten.
 */
export function deduplicateWorkshopIntake<T extends WorkshopIntakeCandidate>(
  candidates: readonly T[]
): { accepted: T[]; duplicateCount: number; conflictingPaths: string[] } {
  const byPortablePath = new Map<string, T | null>();
  const conflicts = new Set<string>();
  let duplicateCount = 0;

  for (const candidate of candidates) {
    const key = getWorkshopPortablePathKey(candidate.path);
    if (!byPortablePath.has(key)) {
      byPortablePath.set(key, candidate);
      continue;
    }
    const previous = byPortablePath.get(key);
    // Map.get() remains possibly undefined under strict indexed access even
    // after the preceding has() check; preserve the candidate defensively.
    if (previous === undefined) {
      byPortablePath.set(key, candidate);
      continue;
    }
    if (previous === null) {
      conflicts.add(candidate.path);
      continue;
    }
    if (previous.path === candidate.path && previous.bytes.byteLength === candidate.bytes.byteLength) {
      let identical = true;
      for (let i = 0; i < candidate.bytes.byteLength; i++) {
        if (previous.bytes[i] !== candidate.bytes[i]) {
          identical = false;
          break;
        }
      }
      if (identical) {
        duplicateCount++;
        continue;
      }
    }
    byPortablePath.set(key, null);
    conflicts.add(previous.path);
    conflicts.add(candidate.path);
  }

  return {
    accepted: [...byPortablePath.values()].filter((candidate): candidate is T => candidate !== null),
    duplicateCount,
    conflictingPaths: [...conflicts],
  };
}
