import { preflightGltf, type GltfIssue, type GltfPreflightReport } from './gltfPreflight.ts';
import { classifyWorkshopIntake, deduplicateWorkshopIntake, normalizeWorkshopFileName } from './assetIntake.ts';
import { resolveGltfPackagePath, resolveGltfPackageResources } from './gltfPackageResolver.ts';
import { sanitizeAssetPath, safeJsonStorageRead, safeJsonStorageWrite } from './runtime/core.ts';
import { getAssetRegistryPathCollisionKey, type AssetRegistryCategory, type AssetRegistryMetadata } from './runtime/assetRegistry.ts';
import { createZipArchive, parseZipArchive, ZIP_IMPORT_LIMITS, type ZipImportLimits } from './zipArchive.ts';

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

  // Companion data is staged inertly and is never interpreted as executable code.
  if (ext === 'mtl') return { status: 'supported', category: 'Other', mime: 'text/plain', ext };
  if (ext === 'bin') return { status: 'supported', category: 'Other', mime: 'application/octet-stream', ext };

  // Use the same byte-signature and bounded-parser intake policy as the single-file
  // upload path. Extensions alone never make a previewable asset trustworthy.
  const strict = classifyWorkshopIntake(path, bytes, DEFAULT_MAX_SINGLE_ASSET_BYTES);
  if (strict) {
    return {
      status: 'supported',
      category: strict.category as AssetRegistryCategory,
      mime: strict.mime,
      ext,
    };
  }

  return {
    status: 'unsupported',
    category: 'Other',
    mime: 'application/octet-stream',
    ext,
    reason: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'wav', 'ogg', 'oga', 'mp3', 'm4a', 'mp4', 'webm', 'gif'].includes(ext)
      ? `File "${path}" does not match valid .${ext} header bytes or bounded payload.`
      : ext
        ? `File "${path}" does not match a supported .${ext} payload or parser.`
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

function resolveCompanionEntry(
  companions: ReadonlyMap<string, Uint8Array>,
  basePath: string,
  refUri: string
): { path: string; bytes: Uint8Array } | null {
  let resolvedPath: string;
  try {
    resolvedPath = resolveGltfPackagePath(basePath, refUri);
  } catch {
    return null;
  }
  const bytes = companions.get(resolvedPath);
  return bytes ? { path: resolvedPath, bytes } : null;
}

function detectGltfImageMime(path: string, bytes: Uint8Array): string | null {
  if (hasValidBinarySignature('png', bytes)) return 'image/png';
  if (hasValidBinarySignature('jpg', bytes)) return 'image/jpeg';
  if (hasValidBinarySignature('webp', bytes)) return 'image/webp';
  if (hasValidBinarySignature('avif', bytes)) return 'image/avif';
  // KTX2 remains unsupported until a bounded, conformant parser/adapter is installed.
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

  if (Array.isArray(parsed.buffers)) {
    for (const entry of parsed.buffers) {
      if (!entry || typeof entry !== 'object') continue;
      const buf = entry as Record<string, unknown>;
      if (typeof buf.uri === 'string' && !buf.uri.startsWith('data:')) {
        const declaredByteLength = buf.byteLength;
        if (typeof declaredByteLength !== 'number' || !Number.isSafeInteger(declaredByteLength) || declaredByteLength < 1) {
          return { ok: false, missingDependencies, issues: [], error: 'GLTF_BUFFER_BYTE_LENGTH_INVALID' };
        }
        const hit = resolveCompanionEntry(companionFiles, gltfPath, buf.uri);
        if (!hit || hit.bytes.byteLength < declaredByteLength) {
          missingDependencies.push({ assetPath: gltfPath, missingUri: buf.uri, kind: 'buffer' });
          continue;
        }
        if (hit.bytes.byteLength > 32 * 1024 * 1024) {
          return { ok: false, missingDependencies, issues: [], error: 'GLTF_COMPANION_SIZE_OUT_OF_RANGE' };
        }
        // The glTF resource may contain trailing bytes; only bundle the declared prefix.
        // Preserve byteLength instead of expanding it to the physical sidecar length.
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
        const hit = resolveCompanionEntry(companionFiles, gltfPath, img.uri);
        if (!hit) {
          missingDependencies.push({ assetPath: gltfPath, missingUri: img.uri, kind: 'image' });
          continue;
        }
        if (hit.bytes.byteLength > 32 * 1024 * 1024) {
          return {
            ok: false,
            missingDependencies,
            issues: [],
            error: 'GLTF_COMPANION_SIZE_OUT_OF_RANGE',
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
        img.uri = `data:${mime};base64,${uint8ArrayToBase64(hit.bytes)}`;
        if (img.mimeType !== undefined) img.mimeType = mime;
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
    if (!usedLowerPaths.has(getAssetRegistryPathCollisionKey(next))) {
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

  const expanded: Array<{ path: string; bytes: Uint8Array }> = [];
  const blockedFiles: string[] = [];
  const unsupportedFiles: UnsupportedAssetDiagnostic[] = [];
  const skippedConflicts: string[] = [];
  const missingDependencies: MissingCompanionDiagnostic[] = [];

  for (const input of inputs) {
    if (options.signal?.aborted) return emptyFailure('IMPORT_ABORTED');
    const lower = input.path.toLowerCase();
    if (input.isZip || lower.endsWith('.zip')) {
      try {
        const archiveFiles = await parseZipArchive(input.bytes, options.zipLimits ?? {});
        for (const entry of archiveFiles) {
          expanded.push({ path: entry.path, bytes: entry.bytes });
        }
      } catch (err) {
        return emptyFailure(err instanceof Error ? err.message : 'ZIP_ARCHIVE_INVALID');
      }
    } else {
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
  expanded.splice(0, expanded.length, ...deduplicated.accepted);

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

  // Resolve glTF sidecars using canonical package-relative URIs only. Remote URLs,
  // traversal, ambiguous basename matches and over-budget resources fail closed.
  const invalidGltfPaths = new Set<string>();
  for (const file of rawSupported) {
    if (file.ext === 'gltf') {
      try {
        const resolvedPackage = await resolveGltfPackageResources(
          file.bytes,
          file.path,
          async (resourcePath) => companionPool.get(resourcePath) ?? null,
        );

        // Stage the self-contained document, not the original document with external
        // sidecar URIs. The canonical registry/preview path reads stagedRecords, so
        // replacing the bytes here ensures GLTFLoader receives the resolved package.
        if (resolvedPackage.bytes.byteLength > maxSingleAssetBytes) {
          unsupportedFiles.push({
            path: file.path,
            ext: file.ext,
            reason: `Resolved glTF package size (${resolvedPackage.bytes.byteLength} B) exceeds single-asset limit (${maxSingleAssetBytes} B).`,
          });
          invalidGltfPaths.add(file.path);
          continue;
        }
        file.bytes = resolvedPackage.bytes;
        file.size = resolvedPackage.bytes.byteLength;
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'GLTF_PACKAGE_RESOLUTION_FAILED';
        const missing = /^GLTF_PACKAGE_RESOURCE_MISSING_OR_OVERSIZED:\s*(.+)$/.exec(reason);
        if (missing?.[1]) {
          const ext = getWorkshopExtension(missing[1]);
          missingDependencies.push({
            assetPath: file.path,
            missingUri: missing[1],
            kind: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'ktx2'].includes(ext) ? 'image' : 'buffer',
          });
        } else {
          unsupportedFiles.push({ path: file.path, ext: file.ext, reason: reason.slice(0, 240) });
        }
        invalidGltfPaths.add(file.path);
      }
    } else if (file.ext === 'obj') {
      const objSource = new TextDecoder('utf-8', { fatal: false }).decode(file.bytes);
      const mtlMatch = /^\s*mtllib\s+(.+)$/im.exec(objSource);
      if (mtlMatch?.[1]) {
        const mtlUri = mtlMatch[1].trim();
        const hit = resolveCompanionEntry(companionPool, file.path, mtlUri);
        if (!hit) {
          missingDependencies.push({ assetPath: file.path, missingUri: mtlUri, kind: 'material' });
        }
      }
    }
  }

  // Conflict resolution & deduplication within the batch
  const existingByLower = new Map<string, { path: string; size: number }>();
  for (const row of existingMetadata) {
    existingByLower.set(getAssetRegistryPathCollisionKey(row.path), row);
  }
  const usedLowerPaths = new Set<string>(existingByLower.keys());
  const stagedByLower = new Map<string, StagedWorkshopFile>();

  for (const item of rawSupported) {
    if (invalidGltfPaths.has(item.path)) continue;
    const lowerPath = getAssetRegistryPathCollisionKey(item.path);
    const existsInRegistry = existingByLower.has(lowerPath);
    const existsInBatch = stagedByLower.has(lowerPath);

    if (existsInRegistry || existsInBatch) {
      if (conflictPolicy === 'skip') {
        skippedConflicts.push(item.path);
        continue;
      }
      if (conflictPolicy === 'keep_both') {
        const uniquePath = makeUniqueConflictPath(item.path, usedLowerPaths);
        const uniqueKey = getAssetRegistryPathCollisionKey(uniquePath);
        usedLowerPaths.add(uniqueKey);
        stagedByLower.set(uniqueKey, {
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
    const prev = existingByLower.get(getAssetRegistryPathCollisionKey(rec.path));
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
    .filter(
      (item): item is OfflineWorkshopQueueEntry =>
        !!item &&
        typeof item === 'object' &&
        typeof (item as OfflineWorkshopQueueEntry).id === 'string' &&
        typeof (item as OfflineWorkshopQueueEntry).path === 'string'
    )
    .slice(0, MAX_OFFLINE_QUEUE_ENTRIES);
}

export function enqueueOfflineWorkshopEntries(
  entries: ReadonlyArray<Omit<OfflineWorkshopQueueEntry, 'queuedAt'>>
): OfflineWorkshopQueueEntry[] {
  const existing = readOfflineWorkshopQueue();
  const byId = new Map(existing.map((e) => [e.id, e]));
  const now = new Date().toISOString();
  for (const item of entries) {
    byId.set(item.id, { ...item, queuedAt: now });
  }
  const bounded = [...byId.values()].slice(-MAX_OFFLINE_QUEUE_ENTRIES);
  safeJsonStorageWrite(OFFLINE_QUEUE_KEY, bounded);
  return bounded;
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
