import { inspectAssetBytes } from './storage.ts';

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

function isBoundedPng(bytes: Uint8Array): boolean {
  if (bytes.length < 33 ||
      bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47 ||
      bytes[4] !== 0x0d || bytes[5] !== 0x0a || bytes[6] !== 0x1a || bytes[7] !== 0x0a) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8, false) !== 13 || !ascii(bytes, 12, 'IHDR')) return false;
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return width > 0 && height > 0 &&
    width <= MAX_RASTER_DIMENSION && height <= MAX_RASTER_DIMENSION &&
    width * height <= MAX_RASTER_PIXELS;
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
  const dibSize = view.getUint32(14, true);
  if (dibSize < 40) return false;
  const width = view.getInt32(18, true);
  const height = Math.abs(view.getInt32(22, true));
  return width > 0 && height > 0 &&
    width <= MAX_RASTER_DIMENSION && height <= MAX_RASTER_DIMENSION &&
    width * height <= MAX_RASTER_PIXELS;
}

function isMidi(bytes: Uint8Array): boolean {
  if (bytes.length < 14 || !ascii(bytes, 0, 'MThd')) return false;
  const headerLen = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, false);
  return headerLen === 6;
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
const MAX_GIF_DIMENSION = 8192;
const MAX_GIF_CANVAS_PIXELS = 8_388_608;
const MAX_GIF_TOTAL_FRAME_PIXELS = 8_388_608;
const MAX_GIF_FRAMES = 120;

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
      cursor++; // Extension label; payload follows the GIF sub-block encoding.
      const end = skipSubBlocks(cursor);
      if (end === null) return false;
      cursor = end;
      continue;
    }
    if (marker !== 0x2c || cursor + 9 > bytes.length) return false;

    const left = readU16(cursor);
    const top = readU16(cursor + 2);
    const width = readU16(cursor + 4);
    const height = readU16(cursor + 6);
    const descriptorPacked = bytes[cursor + 8]!;
    const framePixels = width * height;
    if (width < 1 || height < 1 || left + width > screenWidth || top + height > screenHeight ||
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

export const MUNGIL_IMAGE_REFERENCE_MAX_COUNT = 3;
export const MUNGIL_IMAGE_REFERENCE_MAX_TOTAL_BASE64_CHARS = 3_200_000;

export interface MungilImageReferencePayload {
  readonly imageBase64: string;
  readonly mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
}

export type MungilImageReferenceValidation =
  | { readonly ok: true; readonly images: readonly MungilImageReferencePayload[] }
  | { readonly ok: false; readonly code: string; readonly error: string };

/** Validate bounded, inline image references against both their MIME and file signatures. */
export function validateMungilImageReferencePayloads(value: unknown): MungilImageReferenceValidation {
  if (value === undefined) return { ok: true, images: [] };
  if (!Array.isArray(value) || value.length < 1 || value.length > MUNGIL_IMAGE_REFERENCE_MAX_COUNT) {
    return { ok: false, code: 'IMAGE_REFERENCE_LIST_INVALID', error: 'Provide between 1 and 3 image references.' };
  }

  const images: MungilImageReferencePayload[] = [];
  const seen = new Set<string>();
  let totalChars = 0;
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, code: 'IMAGE_REFERENCE_ITEM_INVALID', error: 'Each image reference must be an object.' };
    }
    const record = item as Record<string, unknown>;
    const imageBase64 = record.imageBase64;
    const mimeType = record.mimeType;
    if (typeof imageBase64 !== 'string' || imageBase64.length < 4 ||
        imageBase64.length > MUNGIL_IMAGE_REFERENCE_MAX_TOTAL_BASE64_CHARS ||
        imageBase64.length % 4 !== 0 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(imageBase64)) {
      return { ok: false, code: 'IMAGE_REFERENCE_BASE64_INVALID', error: 'Image reference data must be valid bounded base64.' };
    }
    if (mimeType !== 'image/png' && mimeType !== 'image/jpeg' && mimeType !== 'image/webp') {
      return { ok: false, code: 'IMAGE_REFERENCE_MIME_UNSUPPORTED', error: 'Image references must be PNG, JPEG, or WebP.' };
    }
    totalChars += imageBase64.length;
    if (totalChars > MUNGIL_IMAGE_REFERENCE_MAX_TOTAL_BASE64_CHARS) {
      return { ok: false, code: 'IMAGE_REFERENCE_TOTAL_SIZE_EXCEEDED', error: 'Image references exceed the combined 2.4 MB upload budget.' };
    }
    if (seen.has(imageBase64)) continue;

    try {
      const binary = atob(imageBase64);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/jpeg' ? 'jpg' : 'webp';
      const classification = classifyWorkshopIntake('reference.' + extension, bytes, 2_400_000);
      if (!classification || classification.mime !== mimeType) {
        return { ok: false, code: 'IMAGE_REFERENCE_SIGNATURE_MISMATCH', error: 'Image reference bytes do not match the declared MIME type.' };
      }
    } catch {
      return { ok: false, code: 'IMAGE_REFERENCE_BASE64_INVALID', error: 'Image reference data could not be decoded.' };
    }
    seen.add(imageBase64);
    images.push({ imageBase64, mimeType });
  }
  if (images.length === 0) {
    return { ok: false, code: 'IMAGE_REFERENCE_LIST_INVALID', error: 'At least one unique image reference is required.' };
  }
  return { ok: true, images };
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
