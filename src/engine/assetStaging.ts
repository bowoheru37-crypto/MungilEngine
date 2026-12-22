import { preflightGltf, type GltfIssue, type GltfPreflightReport } from './gltfPreflight.ts';
import { sanitizeAssetPath, safeJsonStorageRead, safeJsonStorageWrite } from './runtime/core.ts';
import type { AssetRegistryCategory, AssetRegistryMetadata } from './runtime/assetRegistry.ts';
import { createZipArchive, parseZipArchive, ZIP_IMPORT_LIMITS, type ZipImportLimits } from './zipArchive.ts';
import { classifyWorkshopIntake, deduplicateWorkshopIntake, getWorkshopPortablePathKey, normalizeWorkshopFileName } from './assetIntake.ts';

export type WorkshopAssetSupportStatus = 'supported' | 'blocked' | 'unsupported';
export type ConflictPolicy = 'overwrite' | 'keep_both' | 'skip';

export interface WorkshopClassification {
  status: WorkshopAssetSupportStatus;
  category: AssetRegistryCategory;
  mime: string;
  ext: string;
  reason?: string;
}

export interface StagedWorkshopFile {
  path: string;
  originalPath: string;
  name: string;
  ext: string;
  category: AssetRegistryCategory;
  mime: string;
  size: number;
  bytes: Uint8Array;
}

export interface UnsupportedAssetDiagnostic {
  path: string;
  ext: string;
  reason: string;
}

export interface MissingCompanionDiagnostic {
  assetPath: string;
  missingUri: string;
  kind: 'buffer' | 'image' | 'material';
}

export interface StagedAssetBatch {
  ok: boolean;
  error?: string;
  stagedRecords: readonly StagedWorkshopFile[];
  blockedFiles: readonly string[];
  unsupportedFiles: readonly UnsupportedAssetDiagnostic[];
  skippedConflicts: readonly string[];
  missingDependencies: readonly MissingCompanionDiagnostic[];
  projectedTotalBytes: number;
  projectedTotalCount: number;
  commit: (
    persistFn: (records: readonly StagedWorkshopFile[]) => Promise<void> | void,
    rollbackFn?: (records: readonly StagedWorkshopFile[]) => Promise<void> | void
  ) => Promise<{ committed: number; rolledBack: boolean; error?: string }>;
}

export const BLOCKED_WORKSHOP_EXTENSIONS = new Set([
  'aab', 'apk', 'bat', 'class', 'cmd', 'com', 'cpl', 'csh', 'dll', 'dmg', 'exe',
  'hta', 'html', 'htm', 'jar', 'js', 'jse', 'mjs', 'cjs', 'msi', 'php', 'phtml',
  'ps1', 'py', 'rb', 'scr', 'sh', 'so', 'vbs', 'wasm', 'wsf',
]);

export const UNSUPPORTED_WORKSHOP_FORMATS: Readonly<Record<string, string>> = Object.freeze({
  fbx: 'Autodesk FBX binary/ASCII has no built-in parser. Export as GLB or glTF 2.0.',
  blend: 'Blender .blend scene files cannot be decoded directly. Export as GLB or OBJ+MTL.',
  dae: 'COLLADA .dae is unsupported. Convert to GLB or glTF 2.0.',
  '3ds': '3D Studio .3ds is unsupported. Convert to GLB or OBJ.',
  max: '3ds Max .max scenes are proprietary. Export as GLB or OBJ+MTL.',
  c4d: 'Cinema 4D .c4d scenes are proprietary. Export as GLB or glTF 2.0.',
  ma: 'Maya ASCII .ma scenes are unsupported. Export as GLB or OBJ+MTL.',
  mb: 'Maya Binary .mb scenes are unsupported. Export as GLB or OBJ+MTL.',
  uasset: 'Unreal Engine cooked .uasset requires Unreal Editor export to GLB/OBJ.',
  umap: 'Unreal Engine .umap level packages cannot be imported directly.',
  unitypackage: 'Unity .unitypackage archives require extraction/conversion to GLB/PNG/WAV.',
  psd: 'Adobe Photoshop .psd layered documents are unsupported. Export as PNG or WebP.',
  xcf: 'GIMP .xcf layered documents are unsupported. Export as PNG or WebP.',
  tga: 'Targa .tga textures are not web-decodable. Convert to PNG or WebP.',
  exr: 'OpenEXR .exr HDR images are unsupported. Convert to PNG/WebP or KTX2.',
  hdr: 'Radiance .hdr environment maps have no browser texture decoder in Workshop.',
  tif: 'TIFF .tif raster images are unsupported. Convert to PNG or WebP.',
  tiff: 'TIFF .tiff raster images are unsupported. Convert to PNG or WebP.',
  flac: 'FLAC lossless audio is unsupported in low-end Android fallback targets. Export as OGG/WAV/MP3.',
  aac: 'Raw ADTS .aac is unsupported. Wrap in M4A or export as OGG/WAV/MP3.',
  wma: 'Windows Media Audio .wma is unsupported. Convert to OGG, MP3, or WAV.',
  mkv: 'Matroska .mkv video containers are unsupported. Convert to MP4 or WebM.',
  mov: 'QuickTime .mov containers are unsupported. Convert to MP4 (H.264) or WebM.',
  avi: 'Legacy .avi video containers are unsupported. Convert to MP4 or WebM.',
});

export const DEFAULT_MAX_BATCH_ENTRIES = 256;
export const DEFAULT_MAX_SINGLE_ASSET_BYTES = 24 * 1024 * 1024;
export const DEFAULT_MAX_REGISTRY_BYTES = 256 * 1024 * 1024;
export const DEFAULT_MAX_REGISTRY_COUNT = 2048;

// Bound glTF companion embedding before base64 expansion and JSON serialization.
const MAX_GLTF_COMPANION_RESOURCE_BYTES = 16 * 1024 * 1024;
const MAX_GLTF_TOTAL_COMPANION_BYTES = 24 * 1024 * 1024;
const MAX_GLTF_BUNDLED_BYTES = 32 * 1024 * 1024;

const STRICT_WORKSHOP_INTAKE_EXTENSIONS = new Set([
  'glb', 'gltf', 'obj', 'stl', 'ply', 'svg', 'gif', 'json', 'png', 'jpg', 'jpeg',
  'webp', 'avif', 'wav', 'ogg', 'oga', 'mp3', 'm4a', 'mp4', 'webm',
]);
const STRICT_INTAKE_CATEGORIES: Readonly<Record<string, AssetRegistryCategory>> = Object.freeze({
  glb: '3D', gltf: '3D', obj: '3D', stl: '3D', ply: '3D',
  svg: 'Image', gif: 'Image', png: 'Image', jpg: 'Image', jpeg: 'Image',
  webp: 'Image', avif: 'Image',
  wav: 'Audio', ogg: 'Audio', oga: 'Audio', mp3: 'Audio', m4a: 'Audio',
  mp4: 'Video', webm: 'Video', json: 'Other',
});


export function getWorkshopExtension(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function textAt(bytes: Uint8Array, offset: number, value: string): boolean {
  if (offset < 0 || offset + value.length > bytes.length) return false;
  for (let i = 0; i < value.length; i++) {
    if (bytes[offset + i] !== value.charCodeAt(i)) return false;
  }
  return true;
}

function hasValidBinarySignature(ext: string, bytes: Uint8Array): boolean {
  if (ext === 'png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      textAt(bytes, 1, 'PNG') &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (ext === 'jpg' || ext === 'jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (ext === 'webp') {
    return bytes.length >= 12 && textAt(bytes, 0, 'RIFF') && textAt(bytes, 8, 'WEBP');
  }
  if (ext === 'avif') {
    return (
      bytes.length >= 12 &&
      textAt(bytes, 4, 'ftyp') &&
      (textAt(bytes, 8, 'avif') || textAt(bytes, 8, 'avis') || textAt(bytes, 8, 'mif1'))
    );
  }
  if (ext === 'wav') {
    return bytes.length >= 12 && textAt(bytes, 0, 'RIFF') && textAt(bytes, 8, 'WAVE');
  }
  if (ext === 'ogg' || ext === 'oga') {
    return bytes.length >= 4 && textAt(bytes, 0, 'OggS');
  }
  if (ext === 'mp3') {
    return (
      bytes.length >= 3 &&
      (textAt(bytes, 0, 'ID3') || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0))
    );
  }
  if (ext === 'm4a') {
    return bytes.length >= 12 && textAt(bytes, 4, 'ftyp');
  }
  if (ext === 'glb') {
    return bytes.length >= 12 && textAt(bytes, 0, 'glTF');
  }
  return true;
}

export function classifyWorkshopAsset(path: string, bytes: Uint8Array): WorkshopClassification {
  const ext = getWorkshopExtension(path);
  if (BLOCKED_WORKSHOP_EXTENSIONS.has(ext)) {
    return {
      status: 'blocked',
      category: 'Other',
      mime: 'application/octet-stream',
      ext,
      reason: `Executable or script extension ".${ext}" is blocked by Workshop security policy.`,
    };
  }
  if (UNSUPPORTED_WORKSHOP_FORMATS[ext]) {
    return {
      status: 'unsupported',
      category: 'Other',
      mime: 'application/octet-stream',
      ext,
      reason: UNSUPPORTED_WORKSHOP_FORMATS[ext],
    };
  }

  if (STRICT_WORKSHOP_INTAKE_EXTENSIONS.has(ext)) {
    const intake = classifyWorkshopIntake(path, bytes);
    if (!intake) {
      return {
        status: 'unsupported',
        category: STRICT_INTAKE_CATEGORIES[ext] ?? 'Other',
        mime: 'application/octet-stream',
        ext,
        reason: `File "${path}" failed strict signature, payload, or resource-limit validation.`,
      };
    }
    return { status: 'supported', category: intake.category, mime: intake.mime, ext };
  }


  if (ext === 'mtl') return { status: 'supported', category: 'Other', mime: 'text/plain', ext };
  if (ext === 'bin') return { status: 'supported', category: 'Other', mime: 'application/octet-stream', ext };

  return {
    status: 'unsupported',
    category: 'Other',
    mime: 'application/octet-stream',
    ext,
    reason: ext
      ? `Format ".${ext}" has no supported Workshop parser or previewer.`
      : 'Files without a recognized extension are not supported.',
  };
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function stripOptionalQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function extractMtlTextureRefs(mtlSource: string): string[] {
  const refs: string[] = [];
  const directiveRegex = /^\s*(?:map_Ka|map_Kd|map_Ks|map_Ns|map_Ke|map_d|map_Bump|bump|disp|decal)\s+(.+?)\s*(?:#.*)?$/gim;
  for (const match of mtlSource.matchAll(directiveRegex)) {
    const rest = match[1]?.trim();
    if (!rest) continue;
    const quoted = /"([^"]+)"\s*$/.exec(rest);
    if (quoted?.[1]) {
      refs.push(quoted[1].trim());
      continue;
    }
    const tokens = rest.split(/\s+/);
    const candidate = tokens[tokens.length - 1];
    if (candidate && !candidate.startsWith('-')) {
      refs.push(candidate);
    }
  }
  return refs;
}

/**
 * Resolves a glTF, OBJ, or MTL companion URI strictly against its package-relative
 * path, rejecting traversal, remote URIs, encoded separators, and basename guessing.
 */
function resolveGltfPackageCompanionEntry(
  companions: ReadonlyMap<string, Uint8Array>,
  gltfPath: string,
  refUri: string
): { path: string; bytes: Uint8Array } | null {
  if (typeof refUri !== 'string' || refUri.length === 0 || refUri.length > 2048 ||
      refUri !== refUri.trim() || /^data:/i.test(refUri) ||
      /^[a-z][a-z0-9+.-]*:/i.test(refUri) || refUri.startsWith('/') ||
      refUri.startsWith('//') || refUri.includes('\\') ||
      /[?#\u0000-\u001f\u007f-\u009f]/.test(refUri) ||
      /%(?:2f|5c)/i.test(refUri)) {
    return null;
  }

  const safeModelPath = sanitizeAssetPath(gltfPath);
  if (!safeModelPath.valid) return null;

  let decodedUri: string;
  try {
    decodedUri = decodeURIComponent(refUri).normalize('NFC');
  } catch {
    return null;
  }
  if (!decodedUri || decodedUri.length > 2048 || decodedUri.startsWith('/') ||
      decodedUri.includes('\\') || decodedUri.includes(':') ||
      /[?#\u0000-\u001f\u007f-\u009f]/.test(decodedUri)) {
    return null;
  }

  const modelSegments = safeModelPath.normalized.split('/');
  const stack = modelSegments.slice(0, -1);
  for (const segment of decodedUri.split('/')) {
    if (!segment) return null;
    if (segment === '.') continue;
    if (segment === '..') {
      if (stack.length === 0) return null;
      stack.pop();
      continue;
    }
    stack.push(segment);
  }
  if (stack.length === 0) return null;

  const resolvedPath = stack.join('/');
  const safeResolvedPath = sanitizeAssetPath(resolvedPath);
  if (!safeResolvedPath.valid || safeResolvedPath.normalized !== resolvedPath) return null;
  const bytes = companions.get(resolvedPath);
  return bytes instanceof Uint8Array ? { path: resolvedPath, bytes } : null;
}

function detectGltfImageMime(_path: string, bytes: Uint8Array): string | null {
  if (hasValidBinarySignature('png', bytes)) return 'image/png';
  if (hasValidBinarySignature('jpg', bytes)) return 'image/jpeg';
  if (hasValidBinarySignature('webp', bytes)) return 'image/webp';
  if (hasValidBinarySignature('avif', bytes)) return 'image/avif';
  // Do not infer KTX2 support from the filename alone; add it only with a
  // bounded container/signature validator and decoder contract.
  return null;
}

export type ResolveGltfCompanionsResult =
  | {
      ok: true;
      bundledBytes: Uint8Array;
      resolvedCompanions: readonly string[];
      preflight: GltfPreflightReport;
    }
  | {
      ok: false;
      missingDependencies: readonly MissingCompanionDiagnostic[];
      issues: readonly GltfIssue[];
      error: string;
    };

/**
 * Resolves external .bin buffers and texture images referenced by a glTF 2.0 JSON file
 * into self-contained base64 data URIs and verifies embedded-resource preflight.
 */
export function resolveGltfWithCompanions(
  gltfPath: string,
  gltfBytes: Uint8Array,
  companionFiles: ReadonlyMap<string, Uint8Array>
): ResolveGltfCompanionsResult {
  if (!(gltfBytes instanceof Uint8Array) || gltfBytes.byteLength === 0 || gltfBytes.byteLength > 32 * 1024 * 1024) {
    return { ok: false, missingDependencies: [], issues: [], error: 'GLTF_SIZE_OUT_OF_RANGE' };
  }
  if (
    gltfBytes.byteLength >= 4 &&
    gltfBytes[0] === 0x67 && gltfBytes[1] === 0x6c && gltfBytes[2] === 0x54 && gltfBytes[3] === 0x46
  ) {
    const report = preflightGltf(gltfBytes, { requireEmbeddedResources: true });
    if (!report.ok) {
      return {
        ok: false,
        missingDependencies: [],
        issues: report.issues,
        error: report.issues[0]?.message ?? 'INVALID_GLB_CONTAINER',
      };
    }
    return { ok: true, bundledBytes: gltfBytes, resolvedCompanions: [], preflight: report };
  }

  let parsed: Record<string, unknown>;
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(gltfBytes);
    const json = JSON.parse(decoded);
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      return { ok: false, missingDependencies: [], issues: [], error: 'GLTF_ROOT_NOT_OBJECT' };
    }
    parsed = structuredClone(json) as Record<string, unknown>;
  } catch {
    return { ok: false, missingDependencies: [], issues: [], error: 'GLTF_JSON_INVALID' };
  }

  const missingDependencies: MissingCompanionDiagnostic[] = [];
  const resolvedCompanions: string[] = [];
  let totalCompanionBytes = 0;
  let totalEncodedCompanionBytes = 0;
  const reserveCompanion = (bytes: Uint8Array): boolean => {
    const encodedBytes = 4 * Math.ceil(bytes.byteLength / 3);
    if (
      bytes.byteLength < 1 ||
      bytes.byteLength > MAX_GLTF_COMPANION_RESOURCE_BYTES ||
      bytes.byteLength > MAX_GLTF_TOTAL_COMPANION_BYTES - totalCompanionBytes ||
      encodedBytes > MAX_GLTF_BUNDLED_BYTES - totalEncodedCompanionBytes ||
      gltfBytes.byteLength > MAX_GLTF_BUNDLED_BYTES - totalEncodedCompanionBytes - encodedBytes
    ) return false;
    totalCompanionBytes += bytes.byteLength;
    totalEncodedCompanionBytes += encodedBytes;
    return true;
  };

  if (Array.isArray(parsed.buffers)) {
    for (const entry of parsed.buffers) {
      if (!entry || typeof entry !== 'object') continue;
      const buf = entry as Record<string, unknown>;
      if (typeof buf.uri === 'string' && !buf.uri.startsWith('data:')) {
        const hit = resolveGltfPackageCompanionEntry(companionFiles, gltfPath, buf.uri);
        if (!hit) {
          missingDependencies.push({ assetPath: gltfPath, missingUri: buf.uri, kind: 'buffer' });
          continue;
        }
        if (!reserveCompanion(hit.bytes)) {
          return {
            ok: false,
            missingDependencies,
            issues: [],
            error: 'GLTF_COMPANION_RESOURCE_BUDGET_EXCEEDED',
          };
        }
        const declaredByteLength = buf.byteLength;
        if (typeof declaredByteLength !== 'number' || !Number.isSafeInteger(declaredByteLength) ||
            declaredByteLength < 1 || declaredByteLength > hit.bytes.byteLength) {
          return {
            ok: false,
            missingDependencies,
            issues: [],
            error: `GLTF_BUFFER_LENGTH_MISMATCH: ${hit.path}`,
          };
        }
        // glTF byteLength describes the referenced prefix; do not silently include
        // trailing sidecar bytes or rewrite the document's declared buffer length.
        buf.uri = `data:application/gltf-buffer;base64,${uint8ArrayToBase64(hit.bytes.subarray(0, declaredByteLength))}`;
        resolvedCompanions.push(hit.path);
      }
    }
  }

  if (Array.isArray(parsed.images)) {
    for (const entry of parsed.images) {
      if (!entry || typeof entry !== 'object') continue;
      const img = entry as Record<string, unknown>;
      if (typeof img.uri === 'string' && !img.uri.startsWith('data:')) {
        const hit = resolveGltfPackageCompanionEntry(companionFiles, gltfPath, img.uri);
        if (!hit) {
          missingDependencies.push({ assetPath: gltfPath, missingUri: img.uri, kind: 'image' });
          continue;
        }
        if (!reserveCompanion(hit.bytes)) {
          return {
            ok: false,
            missingDependencies,
            issues: [],
            error: 'GLTF_COMPANION_RESOURCE_BUDGET_EXCEEDED',
          };
        }
        const mime = detectGltfImageMime(hit.path, hit.bytes);
        if (!mime) {
          return {
            ok: false,
            missingDependencies,
            issues: [],
            error: `Unsupported or corrupt glTF texture "${hit.path}".`,
          };
        }
        if (img.mimeType !== undefined &&
            (typeof img.mimeType !== 'string' || img.mimeType.toLowerCase() !== mime)) {
          return {
            ok: false,
            missingDependencies,
            issues: [],
            error: `GLTF_IMAGE_MIME_MISMATCH: ${hit.path}`,
          };
        }
        img.uri = `data:${mime};base64,${uint8ArrayToBase64(hit.bytes)}`;
        img.mimeType = mime;
        resolvedCompanions.push(hit.path);
      }
    }
  }

  if (missingDependencies.length > 0) {
    return {
      ok: false,
      missingDependencies,
      issues: [],
      error: `Missing companion file${missingDependencies.length > 1 ? 's' : ''}: ${missingDependencies.map((d) => d.missingUri).join(', ')}`,
    };
  }

  const bundledBytes = new TextEncoder().encode(JSON.stringify(parsed));
  if (bundledBytes.byteLength > MAX_GLTF_BUNDLED_BYTES) {
    return {
      ok: false,
      missingDependencies: [],
      issues: [],
      error: 'GLTF_BUNDLED_OUTPUT_BUDGET_EXCEEDED',
    };
  }
  const preflight = preflightGltf(bundledBytes, { requireEmbeddedResources: true });
  if (!preflight.ok) {
    return {
      ok: false,
      missingDependencies: [],
      issues: preflight.issues,
      error: preflight.issues.find((i) => i.severity === 'error')?.message ?? 'GLTF_PREFLIGHT_FAILED',
    };
  }
  return {
    ok: true,
    bundledBytes,
    resolvedCompanions,
    preflight,
  };
}

function makeUniqueConflictPath(candidate: string, usedLowerPaths: Set<string>): string {
  const clean = candidate.replace(/^\/+/, '');
  const slashIdx = clean.lastIndexOf('/');
  const dir = slashIdx >= 0 ? clean.slice(0, slashIdx + 1) : '';
  const file = slashIdx >= 0 ? clean.slice(slashIdx + 1) : clean;
  const dot = file.lastIndexOf('.');
  const stem = dot > 0 ? file.slice(0, dot) : file;
  const ext = dot > 0 ? file.slice(dot) : '';

  let counter = 1;
  while (counter < 10_000) {
    const next = `${dir}${stem}_${counter}${ext}`.slice(0, 240);
    if (!usedLowerPaths.has(getWorkshopPortablePathKey(next))) {
      return next;
    }
    counter++;
  }
  throw new Error('ASSET_PATH_CONFLICT_EXHAUSTED');
}

export interface StageBatchOptions {
  conflictPolicy?: ConflictPolicy;
  signal?: AbortSignal;
  maxBatchEntries?: number;
  maxSingleAssetBytes?: number;
  /** Maximum total expanded bytes across every input and ZIP in this batch. */
  maxExpandedBatchBytes?: number;
  maxRegistryBytes?: number;
  maxRegistryCount?: number;
  zipLimits?: ZipImportLimits;
  existingCompanions?: ReadonlyMap<string, Uint8Array>;
}

/**
 * Transactional Two-Phase Staging Batch for Workshop imports:
 * 1. Expands ZIP archives safely, checks cancellation, classifies supported/blocked/unsupported.
 * 2. Checks companion dependencies (.gltf -> .bin/images, .obj -> .mtl) and quota limits before commit.
 * 3. Exposes atomic commit() with rollback support.
 */
export async function stageWorkshopAssetBatch(
  inputs: ReadonlyArray<{ path: string; bytes: Uint8Array; isZip?: boolean }>,
  existingMetadata: ReadonlyArray<Pick<AssetRegistryMetadata, 'path' | 'size'>>,
  options: StageBatchOptions = {}
): Promise<StagedAssetBatch> {
  const conflictPolicy = options.conflictPolicy ?? 'overwrite';
  const maxBatchEntries = options.maxBatchEntries ?? DEFAULT_MAX_BATCH_ENTRIES;
  const maxSingleAssetBytes = options.maxSingleAssetBytes ?? DEFAULT_MAX_SINGLE_ASSET_BYTES;
  const maxRegistryBytes = options.maxRegistryBytes ?? DEFAULT_MAX_REGISTRY_BYTES;
  const maxRegistryCount = options.maxRegistryCount ?? DEFAULT_MAX_REGISTRY_COUNT;
  const requestedExpandedBudget =
    options.maxExpandedBatchBytes ?? options.zipLimits?.maxTotalBytes ?? ZIP_IMPORT_LIMITS.maxTotalBytes;
  const maxExpandedBatchBytes =
    Number.isSafeInteger(requestedExpandedBudget) && requestedExpandedBudget > 0 &&
    requestedExpandedBudget <= ZIP_IMPORT_LIMITS.maxTotalBytes
      ? requestedExpandedBudget
      : 0;

  const emptyFailure = (error: string): StagedAssetBatch => ({
    ok: false,
    error,
    stagedRecords: [],
    blockedFiles: [],
    unsupportedFiles: [],
    skippedConflicts: [],
    missingDependencies: [],
    projectedTotalBytes: existingMetadata.reduce((sum, m) => sum + m.size, 0),
    projectedTotalCount: existingMetadata.length,
    commit: async () => ({ committed: 0, rolledBack: false, error }),
  });

  if (options.signal?.aborted) {
    return emptyFailure('IMPORT_ABORTED');
  }
  if (maxExpandedBatchBytes === 0) {
    return emptyFailure('ASSET_IMPORT_EXPANSION_LIMIT_CONFIG_INVALID');
  }
  if (!Number.isSafeInteger(maxBatchEntries) || maxBatchEntries < 1 || inputs.length > maxBatchEntries) {
    return emptyFailure('ASSET_REGISTRY_BATCH_LIMIT');
  }

  const expanded: Array<{ path: string; bytes: Uint8Array }> = [];
  let expandedBytes = 0;
  const blockedFiles: string[] = [];
  const unsupportedFiles: UnsupportedAssetDiagnostic[] = [];
  const skippedConflicts: string[] = [];
  const missingDependencies: MissingCompanionDiagnostic[] = [];

  for (const input of inputs) {
    if (options.signal?.aborted) return emptyFailure('IMPORT_ABORTED');
    const lower = input.path.toLowerCase();
    if (input.isZip || lower.endsWith('.zip')) {
      try {
        const remainingExpandedBytes = maxExpandedBatchBytes - expandedBytes;
        if (remainingExpandedBytes < 1) return emptyFailure('ASSET_IMPORT_EXPANSION_LIMIT');
        const configuredZipLimits = options.zipLimits ?? {};
        const configuredArchiveTotal = configuredZipLimits.maxTotalBytes ?? ZIP_IMPORT_LIMITS.maxTotalBytes;
        // Let ZIP central-directory preflight reject over-budget archives before inflate allocates payloads.
        const archiveLimits: ZipImportLimits = {
          ...configuredZipLimits,
          maxTotalBytes: Math.min(configuredArchiveTotal, remainingExpandedBytes),
        };
        const archiveFiles = await parseZipArchive(input.bytes, archiveLimits);
        let archiveExpandedBytes = 0;
        for (const entry of archiveFiles) {
          const entryBytes = entry.bytes.byteLength;
          if (!Number.isSafeInteger(entryBytes) || entryBytes < 0 ||
              archiveExpandedBytes > maxExpandedBatchBytes - entryBytes) {
            return emptyFailure('ASSET_IMPORT_EXPANSION_LIMIT');
          }
          archiveExpandedBytes += entryBytes;
        }
        if (expanded.length + archiveFiles.length > maxBatchEntries) {
          return emptyFailure('ASSET_REGISTRY_BATCH_LIMIT');
        }
        if (expandedBytes > maxExpandedBatchBytes - archiveExpandedBytes) {
          return emptyFailure('ASSET_IMPORT_EXPANSION_LIMIT');
        }
        expandedBytes += archiveExpandedBytes;
        for (const entry of archiveFiles) {
          expanded.push({ path: entry.path, bytes: entry.bytes });
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'ZIP_ARCHIVE_INVALID';
        return emptyFailure(
          reason === 'ZIP_TOTAL_UNCOMPRESSED_LIMIT' || reason === 'ARCHIVE_TOTAL_SIZE_EXCEEDED'
            ? 'ASSET_IMPORT_EXPANSION_LIMIT'
            : reason
        );
      }
    } else {
      const entryBytes = input.bytes.byteLength;
      if (!Number.isSafeInteger(entryBytes) || entryBytes < 0 ||
          expandedBytes > maxExpandedBatchBytes - entryBytes) {
        return emptyFailure('ASSET_IMPORT_EXPANSION_LIMIT');
      }
      const sanitized = sanitizeAssetPath(input.path);
      const safePath = sanitized.valid ? sanitized.normalized : input.path.replace(/^\/+/, '').slice(0, 160);
      if (!safePath || !sanitized.valid) {
        unsupportedFiles.push({
          path: input.path,
          ext: getWorkshopExtension(input.path),
          reason: 'Unsafe or invalid relative asset path.',
        });
        continue;
      }
      if (expanded.length >= maxBatchEntries) return emptyFailure('ASSET_REGISTRY_BATCH_LIMIT');
      expandedBytes += entryBytes;
      expanded.push({ path: safePath, bytes: input.bytes });
    }
  }

  // Normalize every expanded path (including ZIP members) to NFC and reject
  // non-portable segments before collision detection or registry mutation.
  for (let index = expanded.length - 1; index >= 0; index -= 1) {
    const item = expanded[index]!;
    const sanitized = sanitizeAssetPath(item.path);
    if (!sanitized.valid) {
      unsupportedFiles.push({
        path: item.path,
        ext: getWorkshopExtension(item.path),
        reason: 'Unsafe or invalid relative asset path.',
      });
      expanded.splice(index, 1);
      continue;
    }
    const segments = sanitized.normalized.split('/');
    const normalizedSegments = segments.map((segment) => normalizeWorkshopFileName(segment));
    if (normalizedSegments.some((segment) => segment === null)) {
      unsupportedFiles.push({
        path: item.path,
        ext: getWorkshopExtension(item.path),
        reason: 'Path contains a non-portable filename segment or reserved device name.',
      });
      expanded.splice(index, 1);
      continue;
    }
    item.path = (normalizedSegments as string[]).join('/');
  }

  const deduplicated = deduplicateWorkshopIntake(expanded);
  for (const path of deduplicated.conflictingPaths) {
    unsupportedFiles.push({
      path,
      ext: getWorkshopExtension(path),
      reason: 'NFC/case-insensitive path collision; all colliding entries were rejected.',
    });
  }
  expanded.length = 0;
  for (const item of deduplicated.accepted) expanded.push(item);

  const rawSupported: StagedWorkshopFile[] = [];
  for (const item of expanded) {
    if (options.signal?.aborted) return emptyFailure('IMPORT_ABORTED');
    const classification = classifyWorkshopAsset(item.path, item.bytes);
    if (classification.status === 'blocked') {
      blockedFiles.push(item.path);
      continue;
    }
    if (classification.status === 'unsupported') {
      unsupportedFiles.push({
        path: item.path,
        ext: classification.ext,
        reason: classification.reason ?? 'Unsupported asset format.',
      });
      continue;
    }
    if (item.bytes.byteLength < 1 || item.bytes.byteLength > maxSingleAssetBytes) {
      unsupportedFiles.push({
        path: item.path,
        ext: classification.ext,
        reason: `File size (${item.bytes.byteLength} B) exceeds single-asset limit (${maxSingleAssetBytes} B).`,
      });
      continue;
    }
    rawSupported.push({
      path: item.path,
      originalPath: item.path,
      name: item.path.slice(item.path.lastIndexOf('/') + 1).slice(0, 160),
      ext: classification.ext,
      category: classification.category,
      mime: classification.mime,
      size: item.bytes.byteLength,
      bytes: item.bytes,
    });
  }

  if (rawSupported.length > maxBatchEntries) {
    return emptyFailure('ASSET_REGISTRY_BATCH_LIMIT');
  }

  // Companion lookup combines already-present companions + staged records
  const companionPool = new Map<string, Uint8Array>(options.existingCompanions ?? []);
  for (const file of rawSupported) {
    companionPool.set(file.path, file.bytes);
  }

  // Check companion references for .gltf and .obj without aborting valid siblings,
  // while collecting exact diagnostics for UI reporting.
  for (const file of rawSupported) {
    if (file.ext === 'gltf') {
      const check = resolveGltfWithCompanions(file.path, file.bytes, companionPool);
      if (!check.ok && check.missingDependencies.length > 0) {
        missingDependencies.push(...check.missingDependencies);
      } else if (check.ok) {
        // The registry and preview loader consume stagedRecords. Store the resolved
        // self-contained glTF document there so preview never depends on sidecar paths.
        if (check.bundledBytes.byteLength > maxSingleAssetBytes) {
          unsupportedFiles.push({
            path: file.path,
            ext: file.ext,
            reason: `Resolved glTF package size (${check.bundledBytes.byteLength} B) exceeds single-asset limit (${maxSingleAssetBytes} B).`,
          });
          file.size = 0;
          file.bytes = new Uint8Array();
        } else {
          file.bytes = check.bundledBytes;
          file.size = check.bundledBytes.byteLength;
        }
      }
    } else if (file.ext === 'obj') {
      const objSource = new TextDecoder('utf-8', { fatal: false }).decode(file.bytes);
      for (const mtlMatch of objSource.matchAll(/^\s*mtllib\s+(.+?)\s*(?:#.*)?$/gim)) {
        const rawMtl = mtlMatch[1] ? stripOptionalQuotes(mtlMatch[1]) : '';
        if (!rawMtl) continue;
        const hit = resolveGltfPackageCompanionEntry(companionPool, file.path, rawMtl);
        if (!hit) {
          missingDependencies.push({ assetPath: file.path, missingUri: rawMtl, kind: 'material' });
        } else {
          const mtlSource = new TextDecoder('utf-8', { fatal: false }).decode(hit.bytes);
          for (const texUri of extractMtlTextureRefs(mtlSource)) {
            if (!resolveGltfPackageCompanionEntry(companionPool, hit.path, texUri)) {
              missingDependencies.push({ assetPath: hit.path, missingUri: texUri, kind: 'image' });
            }
          }
        }
      }
    } else if (file.ext === 'mtl') {
      const mtlSource = new TextDecoder('utf-8', { fatal: false }).decode(file.bytes);
      for (const texUri of extractMtlTextureRefs(mtlSource)) {
        if (!resolveGltfPackageCompanionEntry(companionPool, file.path, texUri)) {
          missingDependencies.push({ assetPath: file.path, missingUri: texUri, kind: 'image' });
        }
      }
    }
  }

  // Conflict resolution & deduplication within the batch
  const existingByLower = new Map<string, { path: string; size: number }>();
  for (const row of existingMetadata) {
    existingByLower.set(getWorkshopPortablePathKey(row.path), row);
  }
  const usedLowerPaths = new Set<string>(existingByLower.keys());
  const stagedByLower = new Map<string, StagedWorkshopFile>();

  for (const item of rawSupported) {
    if (item.size < 1) continue; // rejected resolved packages are never committed
    const lowerPath = getWorkshopPortablePathKey(item.path);
    const existsInRegistry = existingByLower.has(lowerPath);
    const existsInBatch = stagedByLower.has(lowerPath);

    if (existsInRegistry || existsInBatch) {
      if (conflictPolicy === 'skip') {
        skippedConflicts.push(item.path);
        continue;
      }
      if (conflictPolicy === 'keep_both') {
        const uniquePath = makeUniqueConflictPath(item.path, usedLowerPaths);
        usedLowerPaths.add(getWorkshopPortablePathKey(uniquePath));
        stagedByLower.set(getWorkshopPortablePathKey(uniquePath), {
          ...item,
          path: uniquePath,
          name: uniquePath.slice(uniquePath.lastIndexOf('/') + 1).slice(0, 160),
        });
        continue;
      }
    }

    usedLowerPaths.add(lowerPath);
    stagedByLower.set(lowerPath, item);
  }

  const stagedRecords = [...stagedByLower.values()];
  let projectedTotalBytes = existingMetadata.reduce((sum, row) => sum + row.size, 0);
  let newCount = 0;
  for (const rec of stagedRecords) {
    const prev = existingByLower.get(getWorkshopPortablePathKey(rec.path));
    if (!prev) newCount++;
    projectedTotalBytes += rec.size - (prev?.size ?? 0);
  }
  const projectedTotalCount = existingMetadata.length + newCount;

  if (projectedTotalCount > maxRegistryCount || projectedTotalBytes > maxRegistryBytes) {
    return {
      ok: false,
      error: 'ASSET_REGISTRY_QUOTA_LIMIT',
      stagedRecords: [],
      blockedFiles,
      unsupportedFiles,
      skippedConflicts,
      missingDependencies,
      projectedTotalBytes,
      projectedTotalCount,
      commit: async () => ({ committed: 0, rolledBack: false, error: 'ASSET_REGISTRY_QUOTA_LIMIT' }),
    };
  }

  return {
    ok: stagedRecords.length > 0,
    error: stagedRecords.length === 0 ? 'NO_SUPPORTED_ASSETS_STAGED' : undefined,
    stagedRecords,
    blockedFiles,
    unsupportedFiles,
    skippedConflicts,
    missingDependencies,
    projectedTotalBytes,
    projectedTotalCount,
    commit: async (persistFn, rollbackFn) => {
      if (options.signal?.aborted) {
        return { committed: 0, rolledBack: false, error: 'IMPORT_ABORTED' };
      }
      if (stagedRecords.length === 0) {
        return { committed: 0, rolledBack: false, error: 'NO_SUPPORTED_ASSETS_STAGED' };
      }
      try {
        await persistFn(stagedRecords);
        return { committed: stagedRecords.length, rolledBack: false };
      } catch (err) {
        if (rollbackFn) {
          await Promise.resolve(rollbackFn(stagedRecords)).catch(() => undefined);
        }
        return {
          committed: 0,
          rolledBack: Boolean(rollbackFn),
          error: err instanceof Error ? err.message : 'ASSET_COMMIT_FAILED',
        };
      }
    },
  };
}

export interface OfflineWorkshopQueueEntry {
  id: string;
  path: string;
  category: AssetRegistryCategory;
  mime: string;
  size: number;
  queuedAt: string;
  reason: string;
}

const OFFLINE_QUEUE_KEY = 'mungil_workshop_offline_queue_v1';
const MAX_OFFLINE_QUEUE_ENTRIES = 32;

export function readOfflineWorkshopQueue(): OfflineWorkshopQueueEntry[] {
  const raw = safeJsonStorageRead<unknown>(OFFLINE_QUEUE_KEY);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isOfflineWorkshopQueueEntry)
    .slice(0, MAX_OFFLINE_QUEUE_ENTRIES);
}

export type OfflineWorkshopQueueFailure = 'INVALID_ENTRY' | 'QUEUE_LIMIT' | 'STORAGE_UNAVAILABLE' | 'WRITE_NOT_VERIFIED';
export type OfflineWorkshopQueueResult =
  | { ok: true; entries: OfflineWorkshopQueueEntry[] }
  | { ok: false; entries: OfflineWorkshopQueueEntry[]; reason: OfflineWorkshopQueueFailure };

const OFFLINE_QUEUE_CATEGORIES = new Set<AssetRegistryCategory>(['3D', 'Image', 'Audio', 'Video', 'Other']);

function isOfflineQueueMime(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 128) return false;
  const slash = value.indexOf('/');
  if (slash < 1 || slash !== value.lastIndexOf('/') || slash === value.length - 1) return false;
  const validToken = (token: string) => /^[a-z0-9][a-z0-9.+-]*$/i.test(token);
  return validToken(value.slice(0, slash)) && validToken(value.slice(slash + 1));
}

function isOfflineWorkshopQueueEntry(value: unknown): value is OfflineWorkshopQueueEntry {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<OfflineWorkshopQueueEntry>;
  const safePath = typeof item.path === 'string' ? sanitizeAssetPath(item.path) : null;
  return typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 512 &&
    typeof item.path === 'string' && item.path.length > 0 && item.path.length <= 512 &&
    safePath?.valid === true && safePath.normalized === item.path &&
    OFFLINE_QUEUE_CATEGORIES.has(item.category as AssetRegistryCategory) &&
    isOfflineQueueMime(item.mime) &&
    Number.isSafeInteger(item.size) && (item.size ?? 0) > 0 && (item.size ?? 0) <= 24 * 1024 * 1024 &&
    typeof item.queuedAt === 'string' && Number.isFinite(Date.parse(item.queuedAt)) &&
    typeof item.reason === 'string' && item.reason.length > 0 && item.reason.length <= 160;
}

export function tryEnqueueOfflineWorkshopEntries(
  entries: ReadonlyArray<Omit<OfflineWorkshopQueueEntry, 'queuedAt'>>
): OfflineWorkshopQueueResult {
  if (!Array.isArray(entries) || entries.some((item) => {
    if (!item || typeof item.id !== 'string' || item.id.length === 0 || item.id.length > 512 ||
        typeof item.path !== 'string' || item.path.length === 0 || item.path.length > 512 ||
        !OFFLINE_QUEUE_CATEGORIES.has(item.category) || !isOfflineQueueMime(item.mime) ||
        !Number.isSafeInteger(item.size) || item.size <= 0 || item.size > 24 * 1024 * 1024 ||
        typeof item.reason !== 'string' || item.reason.length === 0 || item.reason.length > 160) {
      return true;
    }
    const safePath = sanitizeAssetPath(item.path);
    return !safePath.valid || safePath.normalized !== item.path;
  })) {
    return { ok: false, entries: readOfflineWorkshopQueue(), reason: 'INVALID_ENTRY' };
  }
  try {
    if (typeof localStorage === 'undefined') {
      return { ok: false, entries: readOfflineWorkshopQueue(), reason: 'STORAGE_UNAVAILABLE' };
    }
  } catch {
    return { ok: false, entries: readOfflineWorkshopQueue(), reason: 'STORAGE_UNAVAILABLE' };
  }

  const existing = readOfflineWorkshopQueue();
  const byId = new Map(existing.map((entry) => [entry.id, entry]));
  const now = new Date().toISOString();
  for (const item of entries) byId.set(item.id, { ...item, queuedAt: now });
  // Never silently evict older pending metadata when the bounded queue is full.
  if (byId.size > MAX_OFFLINE_QUEUE_ENTRIES) {
    return { ok: false, entries: existing, reason: 'QUEUE_LIMIT' };
  }

  const next = [...byId.values()];
  const write = safeJsonStorageWrite(OFFLINE_QUEUE_KEY, next);
  if (!write.ok) return { ok: false, entries: existing, reason: 'STORAGE_UNAVAILABLE' };
  const persisted = safeJsonStorageRead<unknown>(OFFLINE_QUEUE_KEY);
  if (!Array.isArray(persisted) || persisted.length !== next.length || !persisted.every(isOfflineWorkshopQueueEntry)) {
    return { ok: false, entries: existing, reason: 'WRITE_NOT_VERIFIED' };
  }
  const expectedById = new Map(next.map((entry) => [entry.id, entry]));
  const readBackMatches = persisted.every((entry) => {
    const expected = expectedById.get(entry.id);
    return expected !== undefined &&
      entry.path === expected.path &&
      entry.category === expected.category &&
      entry.size === expected.size &&
      entry.mime === expected.mime &&
      entry.reason === expected.reason &&
      entry.queuedAt === expected.queuedAt;
  });
  if (!readBackMatches || persisted.length !== expectedById.size) {
    return { ok: false, entries: existing, reason: 'WRITE_NOT_VERIFIED' };
  }
  return { ok: true, entries: persisted };
}

/** Backward-compatible wrapper; failed persistence returns no queued entries. */
export function enqueueOfflineWorkshopEntries(
  entries: ReadonlyArray<Omit<OfflineWorkshopQueueEntry, 'queuedAt'>>
): OfflineWorkshopQueueEntry[] {
  const result = tryEnqueueOfflineWorkshopEntries(entries);
  return result.ok ? result.entries : [];
}

export function removeOfflineWorkshopQueueEntries(
  ids: readonly string[]
): OfflineWorkshopQueueResult {
  const existing = readOfflineWorkshopQueue();
  if (!Array.isArray(ids) || ids.some((id) =>
    typeof id !== 'string' || id.length === 0 || id.length > 512
  )) {
    return { ok: false, entries: existing, reason: 'INVALID_ENTRY' };
  }

  let storageAvailable = false;
  try {
    storageAvailable = typeof localStorage !== 'undefined';
  } catch {
    storageAvailable = false;
  }
  if (!storageAvailable) {
    return { ok: false, entries: existing, reason: 'STORAGE_UNAVAILABLE' };
  }

  const removeIds = new Set(ids);
  if (removeIds.size === 0) return { ok: true, entries: existing };
  const next = existing.filter((entry) => !removeIds.has(entry.id));
  const write = safeJsonStorageWrite(OFFLINE_QUEUE_KEY, next);
  if (!write.ok) {
    return { ok: false, entries: existing, reason: 'STORAGE_UNAVAILABLE' };
  }

  const persisted = readOfflineWorkshopQueue();
  const expectedById = new Map(next.map((entry) => [entry.id, entry]));
  const verified = persisted.length === expectedById.size && persisted.every((entry) => {
    const expected = expectedById.get(entry.id);
    return expected !== undefined &&
      entry.path === expected.path &&
      entry.category === expected.category &&
      entry.size === expected.size &&
      entry.mime === expected.mime &&
      entry.reason === expected.reason &&
      entry.queuedAt === expected.queuedAt;
  });
  if (!verified) {
    return { ok: false, entries: existing, reason: 'WRITE_NOT_VERIFIED' };
  }
  return { ok: true, entries: persisted };
}

export function clearOfflineWorkshopQueue(): void {
  safeJsonStorageWrite(OFFLINE_QUEUE_KEY, []);
}

export function buildWorkshopZipBundle(
  files: ReadonlyArray<{ path: string; bytes: Uint8Array }>,
  maxOutputBytes = Math.floor(ZIP_IMPORT_LIMITS.maxTotalBytes / 2)
): Uint8Array {
  return createZipArchive(files, maxOutputBytes);
}
