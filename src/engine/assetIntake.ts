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

function isMp4(bytes: Uint8Array): boolean {
  if (bytes.length < 12 || !ascii(bytes, 4, 'ftyp')) return false;
  const boxSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, false);
  return boxSize >= 12 && boxSize <= bytes.byteLength;
}

function isWebm(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 &&
    bytes[2] === 0xdf && bytes[3] === 0xa3;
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
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > maxBytes) return null;
  const ext = extension(path);
  const basename = path.slice(path.lastIndexOf('/') + 1);

  if (ext === 'glb' || ext === 'gltf' || ext === 'obj') {
    const inspected = inspectAssetBytes(bytes, basename, { maxSingleBytes: maxBytes });
    return inspected.ok && inspected.asset.kind === 'model'
      ? { category: '3D', mime: ext === 'glb' ? 'model/gltf-binary' : ext === 'gltf' ? 'model/gltf+json' : 'model/obj' }
      : null;
  }
  if (ext === 'svg') {
    const inspected = inspectAssetBytes(bytes, basename, { maxSingleBytes: maxBytes });
    return inspected.ok && inspected.asset.kind === 'image'
      ? { category: 'Image', mime: 'image/svg+xml' }
      : null;
  }
  if (ext === 'png' && bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 'PNG') &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return { category: 'Image', mime: 'image/png' };
  }
  if ((ext === 'jpg' || ext === 'jpeg') && bytes.length >= 3 &&
      bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { category: 'Image', mime: 'image/jpeg' };
  }
  if (ext === 'webp' && bytes.length >= 12 && ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) {
    return { category: 'Image', mime: 'image/webp' };
  }
  if (ext === 'gif' && bytes.length >= 10 &&
      (ascii(bytes, 0, 'GIF87a') || ascii(bytes, 0, 'GIF89a'))) {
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
      /[\\/:\u0000-\u001f\u007f-\u009f]/.test(rawName)) return null;

  const normalized = rawName.normalize('NFC');
  if (normalized.length < 1 || normalized.length > 160 ||
      normalized === '.' || normalized === '..' ||
      normalized.endsWith('.') || normalized.endsWith(' ')) return null;

  // Keep single-file imports portable across Windows, macOS and Linux.
  // Windows device names remain reserved even when an extension is present.
  const deviceStem = normalized.split('.')[0]!.toLowerCase();
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(deviceStem)) return null;
  return normalized;
}
