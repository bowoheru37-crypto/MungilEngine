import { preflightGltf } from './gltfPreflight.ts';

const MAX_RESOURCE_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_RESOURCE_BYTES = 24 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export type GltfPackageResourceReader = (path: string) => Promise<Uint8Array | null>;

export interface ResolvedGltfPackage {
  readonly bytes: Uint8Array;
  readonly resolvedPaths: readonly string[];
}

export interface GltfPackageResolverLimits {
  maxInputBytes?: number;
  maxResourceBytes?: number;
  maxTotalResourceBytes?: number;
  maxOutputBytes?: number;
}

function resolveLimits(limits: GltfPackageResolverLimits = {}) {
  const resolved = {
    maxInputBytes: limits.maxInputBytes ?? MAX_OUTPUT_BYTES,
    maxResourceBytes: limits.maxResourceBytes ?? MAX_RESOURCE_BYTES,
    maxTotalResourceBytes: limits.maxTotalResourceBytes ?? MAX_TOTAL_RESOURCE_BYTES,
    maxOutputBytes: limits.maxOutputBytes ?? MAX_OUTPUT_BYTES,
  };
  if (
    !Number.isSafeInteger(resolved.maxInputBytes) ||
    resolved.maxInputBytes < 1 || resolved.maxInputBytes > MAX_OUTPUT_BYTES ||
    !Number.isSafeInteger(resolved.maxResourceBytes) ||
    resolved.maxResourceBytes < 1 || resolved.maxResourceBytes > MAX_RESOURCE_BYTES ||
    !Number.isSafeInteger(resolved.maxTotalResourceBytes) ||
    resolved.maxTotalResourceBytes < 1 || resolved.maxTotalResourceBytes > MAX_TOTAL_RESOURCE_BYTES ||
    !Number.isSafeInteger(resolved.maxOutputBytes) ||
    resolved.maxOutputBytes < 1 || resolved.maxOutputBytes > MAX_OUTPUT_BYTES
  ) {
    throw new Error('GLTF_PACKAGE_LIMITS_INVALID');
  }
  return resolved;
}

/** Strict, package-relative URI resolver. It never performs network or filesystem access. */
export function resolveGltfPackagePath(gltfPath: string, uri: string): string {
  if (typeof gltfPath !== 'string' || typeof uri !== 'string' || uri.length === 0 || uri.length > 2048) {
    throw new Error('GLTF_PACKAGE_URI_INVALID');
  }
  if (/^data:/i.test(uri) || /^[a-z][a-z0-9+.-]*:/i.test(uri) ||
      uri.startsWith('/') || uri.startsWith('//') || uri.includes('\\') ||
      /[?#\u0000-\u001f\u007f-\u009f]/.test(uri) || /%(?:2f|5c)/i.test(uri)) {
    throw new Error('GLTF_PACKAGE_URI_UNSAFE');
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(uri).normalize('NFC');
  } catch {
    throw new Error('GLTF_PACKAGE_URI_ENCODING_INVALID');
  }
  if (!decoded || decoded.length > 2048 || decoded.startsWith('/') ||
      decoded.includes('\\') || decoded.includes(':') ||
      /[?#\u0000-\u001f\u007f-\u009f]/.test(decoded)) {
    throw new Error('GLTF_PACKAGE_URI_UNSAFE');
  }

  const normalizedModelPath = normalizePackagePath(gltfPath);
  const slash = normalizedModelPath.lastIndexOf('/');
  const stack = slash < 0 ? [] : normalizedModelPath.slice(0, slash).split('/');
  for (const segment of decoded.split('/')) {
    if (segment.length === 0) throw new Error('GLTF_PACKAGE_URI_EMPTY_SEGMENT');
    if (segment === '.') continue;
    if (segment === '..') {
      if (stack.length === 0) throw new Error('GLTF_PACKAGE_URI_ESCAPES_PACKAGE');
      stack.pop();
      continue;
    }
    validatePortableSegment(segment);
    stack.push(segment);
  }
  if (stack.length === 0) throw new Error('GLTF_PACKAGE_URI_EMPTY_PATH');
  return stack.join('/');
}

function normalizePackagePath(path: string): string {
  if (!path || path.length > 512 || path !== path.trim() ||
      path.startsWith('/') || path.includes('\\') || path.includes(':') ||
      /[\u0000-\u001f\u007f-\u009f]/.test(path)) {
    throw new Error('GLTF_PACKAGE_MODEL_PATH_INVALID');
  }
  const normalized = path.normalize('NFC');
  const segments = normalized.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new Error('GLTF_PACKAGE_MODEL_PATH_INVALID');
  }
  for (const segment of segments) validatePortableSegment(segment);
  return normalized;
}

function validatePortableSegment(segment: string): void {
  if (!segment || segment !== segment.trim() || segment.endsWith('.') || segment.endsWith(' ') ||
      /[\\/:*?"<>|\u0000-\u001f\u007f-\u009f]/.test(segment)) {
    throw new Error('GLTF_PACKAGE_PATH_SEGMENT_INVALID');
  }
  const deviceStem = segment.split('.')[0]!.toLowerCase();
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(deviceStem)) {
    throw new Error('GLTF_PACKAGE_DEVICE_NAME_REJECTED');
  }
}

function encodeBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  let chunk = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1]! : 0;
    const c = hasC ? bytes[i + 2]! : 0;
    const value = (a << 16) | (b << 8) | c;
    chunk += BASE64_ALPHABET[(value >>> 18) & 63]!;
    chunk += BASE64_ALPHABET[(value >>> 12) & 63]!;
    chunk += hasB ? BASE64_ALPHABET[(value >>> 6) & 63]! : '=';
    chunk += hasC ? BASE64_ALPHABET[value & 63]! : '=';
    if (chunk.length >= 8192) {
      chunks.push(chunk);
      chunk = '';
    }
  }
  if (chunk) chunks.push(chunk);
  return chunks.join('');
}

function imageMimeFromSignature(path: string, bytes: Uint8Array): string | null {
  const ext = path.slice(path.lastIndexOf('/') + 1).split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'png' && bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png';
  if ((ext === 'jpg' || ext === 'jpeg') && bytes.length >= 3 &&
      bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (ext === 'webp' && bytes.length >= 12 &&
      String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') return 'image/webp';
  if (ext === 'avif' && bytes.length >= 12 &&
      String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp' &&
      ['avif', 'avis', 'mif1'].includes(String.fromCharCode(...bytes.subarray(8, 12)))) return 'image/avif';
  return null;
}

function isDataUri(uri: string): boolean {
  return /^data:/i.test(uri);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

/**
 * Embeds only package-local glTF buffers and raster images into data URIs.
 * External URLs, path escapes, missing files, unsupported image encodings and
 * oversized resources fail closed. Imported files are never executed.
 */
export async function resolveGltfPackageResources(
  gltfBytes: Uint8Array,
  gltfPath: string,
  readAsset: GltfPackageResourceReader,
  limits: GltfPackageResolverLimits = {}
): Promise<ResolvedGltfPackage> {
  const budget = resolveLimits(limits);
  if (!(gltfBytes instanceof Uint8Array) || gltfBytes.byteLength === 0 ||
      gltfBytes.byteLength > budget.maxInputBytes || typeof readAsset !== 'function') {
    throw new Error('GLTF_PACKAGE_INPUT_INVALID');
  }
  const initial = preflightGltf(gltfBytes);
  if (initial.format !== 'gltf-json') {
    throw new Error('GLTF_PACKAGE_JSON_REQUIRED');
  }
  if (!initial.ok) {
    const topIssue = initial.issues.find((item) => item.severity === 'error');
    throw new Error(topIssue?.code ?? 'GLTF_PACKAGE_PREFLIGHT_FAILED');
  }

  let document: Record<string, unknown>;
  try {
    document = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(gltfBytes)) as Record<string, unknown>;
  } catch {
    throw new Error('GLTF_PACKAGE_JSON_INVALID');
  }
  const buffers = Array.isArray(document.buffers) ? document.buffers : [];
  const images = Array.isArray(document.images) ? document.images : [];
  const resolvedPaths: string[] = [];
  const resourceCache = new Map<string, Uint8Array>();
  let totalResourceBytes = 0;

  const readPackageResource = async (uri: string): Promise<{ path: string; bytes: Uint8Array }> => {
    const path = resolveGltfPackagePath(gltfPath, uri);
    let bytes = resourceCache.get(path);
    if (!bytes) {
      const loaded = await readAsset(path);
      if (!(loaded instanceof Uint8Array) || loaded.byteLength === 0 ||
          loaded.byteLength > budget.maxResourceBytes) {
        throw new Error('GLTF_PACKAGE_RESOURCE_MISSING_OR_OVERSIZED: ' + path);
      }
      if (loaded.byteLength > budget.maxTotalResourceBytes - totalResourceBytes) {
        throw new Error('GLTF_PACKAGE_RESOURCE_BUDGET_EXCEEDED');
      }
      bytes = loaded.slice();
      resourceCache.set(path, bytes);
      totalResourceBytes += bytes.byteLength;
      resolvedPaths.push(path);
    }
    return { path, bytes };
  };

  for (let i = 0; i < buffers.length; i += 1) {
    const buffer = asRecord(buffers[i]);
    if (!buffer || typeof buffer.uri !== 'string' || isDataUri(buffer.uri)) continue;
    const { path, bytes } = await readPackageResource(buffer.uri);
    const declaredByteLength = buffer.byteLength;
    if (typeof declaredByteLength !== 'number' || !Number.isSafeInteger(declaredByteLength) ||
        declaredByteLength < 1 || bytes.byteLength < declaredByteLength) {
      throw new Error('GLTF_PACKAGE_BUFFER_LENGTH_MISMATCH: ' + path);
    }
    // glTF requires the referenced resource to be at least byteLength bytes.
    // Bundle only the referenced prefix; trailing package bytes are not part of the buffer.
    buffer.uri = 'data:application/octet-stream;base64,' + encodeBase64(bytes.subarray(0, declaredByteLength));
  }

  for (let i = 0; i < images.length; i += 1) {
    const image = asRecord(images[i]);
    if (!image || typeof image.uri !== 'string' || isDataUri(image.uri)) continue;
    const { path, bytes } = await readPackageResource(image.uri);
    const mime = imageMimeFromSignature(path, bytes);
    if (!mime || (image.mimeType !== undefined && String(image.mimeType).toLowerCase() !== mime)) {
      throw new Error('GLTF_PACKAGE_IMAGE_SIGNATURE_OR_MIME_INVALID: ' + path);
    }
    image.uri = 'data:' + mime + ';base64,' + encodeBase64(bytes);
    image.mimeType = mime;
  }

  let output: Uint8Array;
  try {
    output = new TextEncoder().encode(JSON.stringify(document));
  } catch {
    throw new Error('GLTF_PACKAGE_SERIALIZATION_FAILED');
  }
  if (output.byteLength > budget.maxOutputBytes) throw new Error('GLTF_PACKAGE_OUTPUT_BUDGET_EXCEEDED');

  const finalReport = preflightGltf(output, { requireEmbeddedResources: true });
  if (!finalReport.ok) {
    const topIssue = finalReport.issues.find((item) => item.severity === 'error');
    throw new Error(topIssue?.code ?? 'GLTF_PACKAGE_FINAL_PREFLIGHT_FAILED');
  }
  return Object.freeze({
    bytes: output,
    resolvedPaths: Object.freeze([...resolvedPaths]),
  });
}
