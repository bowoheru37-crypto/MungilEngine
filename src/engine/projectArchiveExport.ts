import {
  getRegisteredAssetBytes,
  isAssetRegistryAvailable,
  listRegisteredAssetMetadata,
  type AssetRegistryMetadata,
} from './runtime/assetRegistry.ts';
import { sanitizeAssetPath } from './runtime/core.ts';
import {
  validateAndMigrateProjectDocument,
  type MungilProjectDocument,
} from './runtime/projectDocument.ts';
import { createZipArchive, crc32, ZIP_IMPORT_LIMITS } from './zipArchive.ts';

export const MUNGIL_PROJECT_ARCHIVE_FORMAT = 'mungil-project-archive-v1' as const;
export const MUNGIL_ARCHIVE_MAX_ASSETS = 250;
export const MUNGIL_ARCHIVE_MAX_ASSET_BYTES = Math.min(
  ZIP_IMPORT_LIMITS.maxTotalBytes - 4 * 1024 * 1024,
  ZIP_IMPORT_LIMITS.maxArchiveBytes - 4 * 1024 * 1024,
);

export interface ProjectArchiveAssetInput {
  path: string;
  bytes: Uint8Array;
  mime?: string;
  category?: string;
}

export interface ProjectArchiveSkippedAsset {
  path: string;
  reason: string;
  size?: number;
}

export interface ProjectArchiveAssetManifestEntry {
  path: string;
  mime: string;
  category: string;
  bytes: number;
  crc32: string;
}

export interface ProjectArchiveManifest {
  format: typeof MUNGIL_PROJECT_ARCHIVE_FORMAT;
  schemaVersion: string;
  projectId: string;
  title: string;
  exportedAt: string;
  projectChecksum: string;
  projectFile: 'project.json';
  assetCount: number;
  totalAssetBytes: number;
  assets: ProjectArchiveAssetManifestEntry[];
  skippedAssets: ProjectArchiveSkippedAsset[];
}

export interface ProjectJsonBundleResult {
  filename: string;
  jsonText: string;
  bytes: Uint8Array;
  byteLength: number;
  crc32Hex: string;
  doc: MungilProjectDocument;
}

export interface ProjectZipBundleResult {
  filename: string;
  archiveBytes: Uint8Array;
  byteLength: number;
  entryCount: number;
  assetCount: number;
  totalAssetBytes: number;
  skippedCount: number;
  manifest: ProjectArchiveManifest;
}

export interface CollectedArchiveAssets {
  assets: ProjectArchiveAssetInput[];
  skippedAssets: ProjectArchiveSkippedAsset[];
  totalBytes: number;
  scannedCount: number;
}

export type ArchiveExportPhase =
  | 'preparing'
  | 'collecting_assets'
  | 'packaging_zip'
  | 'downloading'
  | 'complete';

export interface ArchiveExportProgress {
  phase: ArchiveExportPhase;
  percent: number;
  processedItems: number;
  totalItems: number;
  processedBytes: number;
  message: string;
  currentPath?: string;
}

export interface ProjectArchiveExportSummary {
  format: 'json' | 'zip';
  filename: string;
  byteLength: number;
  entryCount: number;
  assetCount: number;
  skippedCount: number;
  crc32Hex?: string;
  downloaded: boolean;
}

export function computeArchiveExportPercent(
  phase: ArchiveExportPhase,
  processedItems = 0,
  totalItems = 0
): number {
  switch (phase) {
    case 'preparing':
      return 10;
    case 'collecting_assets': {
      if (!Number.isFinite(totalItems) || totalItems <= 0) return 70;
      const ratio = Math.max(0, Math.min(1, processedItems / totalItems));
      return Math.round(15 + ratio * 60);
    }
    case 'packaging_zip':
      return 85;
    case 'downloading':
      return 95;
    case 'complete':
      return 100;
  }
}

const WINDOWS_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function hasUnsafePlainKeys(value: unknown, maxDepth = 32): boolean {
  const stack: Array<{ node: unknown; depth: number }> = [{ node: value, depth: 0 }];
  const seen = new Set<object>();

  while (stack.length > 0) {
    const current = stack.pop()!;
    const { node, depth } = current;
    if (node === null || typeof node !== 'object') continue;
    if (depth > maxDepth) return true;
    if (seen.has(node)) return true;
    seen.add(node);

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        stack.push({ node: node[i], depth: depth + 1 });
      }
      continue;
    }

    const proto = Object.getPrototypeOf(node);
    if (proto !== Object.prototype && proto !== null) return true;
    const keys = Reflect.ownKeys(node);
    for (const key of keys) {
      if (typeof key !== 'string') return true;
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return true;
      const desc = Object.getOwnPropertyDescriptor(node, key);
      if (!desc || !('value' in desc)) return true;
      stack.push({ node: desc.value, depth: depth + 1 });
    }
  }
  return false;
}

export function sanitizeArchiveFilename(rawTitle: string, fallback = 'mungil-project'): string {
  const ascii = rawTitle
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const candidate = ascii || fallback;
  return WINDOWS_RESERVED_NAME.test(candidate) ? `${candidate}-bundle` : candidate;
}

export function normalizeArchiveAssetPath(rawPath: string): string {
  if (
    typeof rawPath !== 'string' ||
    !rawPath ||
    rawPath.length > 220 ||
    rawPath.includes(':') ||
    rawPath.includes('\u0000')
  ) {
    throw new Error('ARCHIVE_INVALID_ASSET_PATH');
  }
  const stripped = rawPath.replace(/^\/+/, '').replace(/^assets\//i, '');
  if (!stripped || stripped.split('/').some((seg) => seg !== seg.trim() || /[ .]$/.test(seg))) {
    throw new Error('ARCHIVE_INVALID_ASSET_PATH');
  }
  const checked = sanitizeAssetPath(stripped.normalize('NFC'));
  if (!checked.valid || checked.normalized.length > 200) {
    throw new Error('ARCHIVE_INVALID_ASSET_PATH');
  }
  const segments = checked.normalized.split('/');
  for (const segment of segments) {
    if (/[ .]$/.test(segment)) throw new Error('ARCHIVE_INVALID_ASSET_PATH');
    const stem = segment.split('.')[0] ?? '';
    if (WINDOWS_RESERVED_NAME.test(stem)) throw new Error('ARCHIVE_INVALID_ASSET_PATH');
  }
  const fullPath = `assets/${checked.normalized}`;
  if (fullPath.length > 240) throw new Error('ARCHIVE_INVALID_ASSET_PATH');
  return fullPath;
}

export function validateProjectForArchive(rawDoc: MungilProjectDocument): MungilProjectDocument {
  if (hasUnsafePlainKeys(rawDoc)) {
    throw new Error('ARCHIVE_UNSAFE_PROJECT_KEYS');
  }
  const validated = validateAndMigrateProjectDocument(rawDoc);
  if (!validated.ok || !validated.doc) {
    throw new Error(validated.error ?? 'ARCHIVE_INVALID_PROJECT_DOCUMENT');
  }
  return validated.doc;
}

export function buildProjectJsonBundle(rawDoc: MungilProjectDocument): ProjectJsonBundleResult {
  const doc = validateProjectForArchive(rawDoc);
  const jsonText = `${JSON.stringify(doc, null, 2)}\n`;
  const bytes = new TextEncoder().encode(jsonText);
  if (bytes.byteLength > ZIP_IMPORT_LIMITS.maxSingleEntryBytes) {
    throw new Error('ARCHIVE_PROJECT_JSON_TOO_LARGE');
  }
  const crc32Hex = crc32(bytes).toString(16).padStart(8, '0');
  const slug = sanitizeArchiveFilename(doc.title, doc.projectId || 'mungil-project');
  return {
    filename: `${slug}.mungil-project.json`,
    jsonText,
    bytes,
    byteLength: bytes.byteLength,
    crc32Hex,
    doc,
  };
}

export function buildProjectZipBundle(input: {
  doc: MungilProjectDocument;
  assets?: ReadonlyArray<ProjectArchiveAssetInput>;
  exportedAt?: string;
  skippedAssets?: ReadonlyArray<ProjectArchiveSkippedAsset>;
  maxOutputBytes?: number;
}): ProjectZipBundleResult {
  const jsonBundle = buildProjectJsonBundle(input.doc);
  const rawAssets = input.assets ?? [];
  if (!Array.isArray(rawAssets)) {
    throw new Error('ARCHIVE_ASSETS_INVALID');
  }
  if (rawAssets.length > MUNGIL_ARCHIVE_MAX_ASSETS) {
    throw new Error('ARCHIVE_ASSET_COUNT_LIMIT');
  }

  const encoder = new TextEncoder();
  const seenLowerPaths = new Set<string>(['manifest.json', 'project.json']);
  const preparedAssets: Array<{
    zipPath: string;
    bytes: Uint8Array;
    manifestEntry: ProjectArchiveAssetManifestEntry;
  }> = [];

  let totalAssetBytes = 0;
  for (const asset of rawAssets) {
    if (!asset || !(asset.bytes instanceof Uint8Array) || asset.bytes.byteLength <= 0) {
      throw new Error('ARCHIVE_ASSET_BYTES_INVALID');
    }
    if (asset.bytes.byteLength > ZIP_IMPORT_LIMITS.maxSingleEntryBytes) {
      throw new Error('ARCHIVE_SINGLE_ASSET_LIMIT');
    }
    const zipPath = normalizeArchiveAssetPath(asset.path);
    const lowerKey = zipPath.toLowerCase();
    if (seenLowerPaths.has(lowerKey)) {
      throw new Error('ARCHIVE_DUPLICATE_ASSET_PATH');
    }
    seenLowerPaths.add(lowerKey);

    totalAssetBytes += asset.bytes.byteLength;
    if (totalAssetBytes > MUNGIL_ARCHIVE_MAX_ASSET_BYTES) {
      throw new Error('ARCHIVE_ASSET_TOTAL_BYTES_LIMIT');
    }

    const assetCrcHex = crc32(asset.bytes).toString(16).padStart(8, '0');
    const mime =
      typeof asset.mime === 'string' && asset.mime.trim().length > 0
        ? asset.mime.trim().slice(0, 128)
        : 'application/octet-stream';
    const category =
      typeof asset.category === 'string' && asset.category.trim().length > 0
        ? asset.category.trim().slice(0, 32)
        : 'Other';

    preparedAssets.push({
      zipPath,
      bytes: asset.bytes,
      manifestEntry: {
        path: zipPath,
        mime,
        category,
        bytes: asset.bytes.byteLength,
        crc32: assetCrcHex,
      },
    });
  }

  preparedAssets.sort((a, b) => (a.zipPath < b.zipPath ? -1 : a.zipPath > b.zipPath ? 1 : 0));

  // Use the stable project revision timestamp when the caller does not supply
  // an explicit export timestamp. Wall-clock defaults made otherwise identical
  // project archives produce different manifest bytes on every export.
  const exportedAt =
    typeof input.exportedAt === 'string' && input.exportedAt.trim().length > 0
      ? input.exportedAt.trim()
      : jsonBundle.doc.updatedAt || jsonBundle.doc.createdAt || '1970-01-01T00:00:00.000Z';

  const skippedAssets: ProjectArchiveSkippedAsset[] = (input.skippedAssets ?? [])
    .slice(0, 64)
    .map((item) => ({
      path: String(item.path ?? '').slice(0, 220),
      reason: String(item.reason ?? 'SKIPPED').slice(0, 120),
      ...(typeof item.size === 'number' && Number.isFinite(item.size) ? { size: item.size } : {}),
    }))
    .sort((left, right) => {
      if (left.path !== right.path) return left.path < right.path ? -1 : 1;
      if (left.reason !== right.reason) return left.reason < right.reason ? -1 : 1;
      const leftSize = left.size ?? -1;
      const rightSize = right.size ?? -1;
      return leftSize - rightSize;
    });

  const manifest: ProjectArchiveManifest = {
    format: MUNGIL_PROJECT_ARCHIVE_FORMAT,
    schemaVersion: jsonBundle.doc.schemaVersion,
    projectId: jsonBundle.doc.projectId,
    title: jsonBundle.doc.title,
    exportedAt,
    projectChecksum: jsonBundle.doc.checksum,
    projectFile: 'project.json',
    assetCount: preparedAssets.length,
    totalAssetBytes,
    assets: preparedAssets.map((item) => item.manifestEntry),
    skippedAssets,
  };

  const manifestBytes = encoder.encode(`${JSON.stringify(manifest, null, 2)}\n`);
  const zipEntries: Array<{ path: string; bytes: Uint8Array }> = [
    { path: 'manifest.json', bytes: manifestBytes },
    { path: 'project.json', bytes: jsonBundle.bytes },
    ...preparedAssets.map((item) => ({ path: item.zipPath, bytes: item.bytes })),
  ];

  const maxOutputBytes = input.maxOutputBytes ?? ZIP_IMPORT_LIMITS.maxArchiveBytes;
  const archiveBytes = createZipArchive(zipEntries, maxOutputBytes);
  const slug = sanitizeArchiveFilename(jsonBundle.doc.title, jsonBundle.doc.projectId || 'mungil-project');

  return {
    filename: `${slug}.mungil-bundle.zip`,
    archiveBytes,
    byteLength: archiveBytes.byteLength,
    entryCount: zipEntries.length,
    assetCount: preparedAssets.length,
    totalAssetBytes,
    skippedCount: skippedAssets.length,
    manifest,
  };
}

function throwIfArchiveExportAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error('ARCHIVE_EXPORT_ABORTED');
  }
}

/**
 * Collects stored IndexedDB assets via metadata-only cursor enumeration and sequential
 * on-demand byte reads so mobile browsers (e.g. 3 GB RAM Itel A70) do not bulk-load blobs.
 */
export async function collectAssetRegistryEntriesForExport(options?: {
  maxAssets?: number;
  maxTotalBytes?: number;
  listMetadata?: () => Promise<AssetRegistryMetadata[]>;
  readBytes?: (id: string) => Promise<Uint8Array | null>;
  onProgress?: (progress: ArchiveExportProgress) => void;
  signal?: AbortSignal;
}): Promise<CollectedArchiveAssets> {
  throwIfArchiveExportAborted(options?.signal);
  const maxAssets = Math.max(1, Math.min(MUNGIL_ARCHIVE_MAX_ASSETS, options?.maxAssets ?? MUNGIL_ARCHIVE_MAX_ASSETS));
  const maxTotalBytes = Math.max(
    1,
    Math.min(MUNGIL_ARCHIVE_MAX_ASSET_BYTES, options?.maxTotalBytes ?? MUNGIL_ARCHIVE_MAX_ASSET_BYTES),
  );

  const listMetadataFn = options?.listMetadata ?? (isAssetRegistryAvailable() ? listRegisteredAssetMetadata : null);
  const readBytesFn = options?.readBytes ?? (isAssetRegistryAvailable() ? getRegisteredAssetBytes : null);
  if (!listMetadataFn || !readBytesFn) {
    options?.onProgress?.({
      phase: 'collecting_assets',
      percent: computeArchiveExportPercent('collecting_assets', 0, 0),
      processedItems: 0,
      totalItems: 0,
      processedBytes: 0,
      message: 'Vault asset store unavailable; packaging project metadata only.',
    });
    return { assets: [], skippedAssets: [], totalBytes: 0, scannedCount: 0 };
  }

  const rows = await listMetadataFn();
  throwIfArchiveExportAborted(options?.signal);
  const sorted = [...rows].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const assets: ProjectArchiveAssetInput[] = [];
  const skippedAssets: ProjectArchiveSkippedAsset[] = [];
  const seenLower = new Set<string>();
  let totalBytes = 0;

  options?.onProgress?.({
    phase: 'collecting_assets',
    percent: sorted.length === 0 ? 70 : 15,
    processedItems: 0,
    totalItems: sorted.length,
    processedBytes: 0,
    message:
      sorted.length === 0
        ? 'No binary Vault assets queued.'
        : `Scanning ${sorted.length} Vault asset${sorted.length === 1 ? '' : 's'}…`,
  });

  for (let i = 0; i < sorted.length; i += 1) {
    throwIfArchiveExportAborted(options?.signal);
    const meta = sorted[i]!;
    let zipPath: string;
    try {
      zipPath = normalizeArchiveAssetPath(meta.path);
    } catch {
      skippedAssets.push({ path: meta.path, reason: 'INVALID_ASSET_PATH', size: meta.size });
      options?.onProgress?.({
        phase: 'collecting_assets',
        percent: computeArchiveExportPercent('collecting_assets', i + 1, sorted.length),
        processedItems: i + 1,
        totalItems: sorted.length,
        processedBytes: totalBytes,
        message: `Collecting assets (${i + 1}/${sorted.length})…`,
        currentPath: meta.path,
      });
      continue;
    }

    if (seenLower.has(zipPath.toLowerCase())) {
      skippedAssets.push({ path: meta.path, reason: 'DUPLICATE_ASSET_PATH', size: meta.size });
      options?.onProgress?.({
        phase: 'collecting_assets',
        percent: computeArchiveExportPercent('collecting_assets', i + 1, sorted.length),
        processedItems: i + 1,
        totalItems: sorted.length,
        processedBytes: totalBytes,
        message: `Collecting assets (${i + 1}/${sorted.length})…`,
        currentPath: meta.path,
      });
      continue;
    }

    if (assets.length >= maxAssets) {
      skippedAssets.push({ path: meta.path, reason: 'MAX_ARCHIVE_ASSETS_REACHED', size: meta.size });
      options?.onProgress?.({
        phase: 'collecting_assets',
        percent: computeArchiveExportPercent('collecting_assets', i + 1, sorted.length),
        processedItems: i + 1,
        totalItems: sorted.length,
        processedBytes: totalBytes,
        message: `Collecting assets (${i + 1}/${sorted.length})…`,
        currentPath: meta.path,
      });
      continue;
    }

    if (!Number.isSafeInteger(meta.size) || meta.size <= 0) {
      skippedAssets.push({ path: meta.path, reason: 'EMPTY_ASSET_METADATA', size: meta.size });
      options?.onProgress?.({
        phase: 'collecting_assets',
        percent: computeArchiveExportPercent('collecting_assets', i + 1, sorted.length),
        processedItems: i + 1,
        totalItems: sorted.length,
        processedBytes: totalBytes,
        message: `Collecting assets (${i + 1}/${sorted.length})…`,
        currentPath: meta.path,
      });
      continue;
    }

    if (meta.size > ZIP_IMPORT_LIMITS.maxSingleEntryBytes || totalBytes + meta.size > maxTotalBytes) {
      skippedAssets.push({ path: meta.path, reason: 'EXCEEDS_ARCHIVE_BYTE_BUDGET', size: meta.size });
      options?.onProgress?.({
        phase: 'collecting_assets',
        percent: computeArchiveExportPercent('collecting_assets', i + 1, sorted.length),
        processedItems: i + 1,
        totalItems: sorted.length,
        processedBytes: totalBytes,
        message: `Collecting assets (${i + 1}/${sorted.length})…`,
        currentPath: meta.path,
      });
      continue;
    }

    const bytes = await readBytesFn(meta.id);
    throwIfArchiveExportAborted(options?.signal);
    if (!(bytes instanceof Uint8Array) || bytes.byteLength <= 0) {
      skippedAssets.push({ path: meta.path, reason: 'MISSING_ASSET_BYTES', size: meta.size });
      options?.onProgress?.({
        phase: 'collecting_assets',
        percent: computeArchiveExportPercent('collecting_assets', i + 1, sorted.length),
        processedItems: i + 1,
        totalItems: sorted.length,
        processedBytes: totalBytes,
        message: `Collecting assets (${i + 1}/${sorted.length})…`,
        currentPath: meta.path,
      });
      continue;
    }
    if (bytes.byteLength > ZIP_IMPORT_LIMITS.maxSingleEntryBytes || totalBytes + bytes.byteLength > maxTotalBytes) {
      skippedAssets.push({ path: meta.path, reason: 'EXCEEDS_ARCHIVE_BYTE_BUDGET', size: bytes.byteLength });
      options?.onProgress?.({
        phase: 'collecting_assets',
        percent: computeArchiveExportPercent('collecting_assets', i + 1, sorted.length),
        processedItems: i + 1,
        totalItems: sorted.length,
        processedBytes: totalBytes,
        message: `Collecting assets (${i + 1}/${sorted.length})…`,
        currentPath: meta.path,
      });
      continue;
    }

    seenLower.add(zipPath.toLowerCase());
    totalBytes += bytes.byteLength;
    assets.push({
      path: meta.path,
      bytes,
      mime: meta.mime,
      category: meta.category,
    });
    options?.onProgress?.({
      phase: 'collecting_assets',
      percent: computeArchiveExportPercent('collecting_assets', i + 1, sorted.length),
      processedItems: i + 1,
      totalItems: sorted.length,
      processedBytes: totalBytes,
      message: `Collected ${meta.path} (${i + 1}/${sorted.length})`,
      currentPath: meta.path,
    });
  }

  return {
    assets,
    skippedAssets,
    totalBytes,
    scannedCount: sorted.length,
  };
}

function defaultExportYield(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  return new Promise((resolve) => window.setTimeout(resolve, 16));
}

export async function exportProjectArchiveWithProgress(input: {
  doc: MungilProjectDocument;
  format: 'json' | 'zip';
  includeVaultAssets?: boolean;
  collectOptions?: Parameters<typeof collectAssetRegistryEntriesForExport>[0];
  onProgress?: (progress: ArchiveExportProgress) => void;
  downloadFn?: (filename: string, data: Uint8Array | string, mimeType: string) => boolean;
  yieldTick?: () => Promise<void>;
  signal?: AbortSignal;
}): Promise<ProjectArchiveExportSummary> {
  const signal = input.signal ?? input.collectOptions?.signal;
  throwIfArchiveExportAborted(signal);
  const yieldStep = input.yieldTick ?? defaultExportYield;
  const download = input.downloadFn ?? triggerArchiveDownload;

  input.onProgress?.({
    phase: 'preparing',
    percent: computeArchiveExportPercent('preparing'),
    processedItems: 0,
    totalItems: 1,
    processedBytes: 0,
    message: `Validating ${input.doc.title || 'project'} document…`,
  });
  await yieldStep();
  throwIfArchiveExportAborted(signal);

  if (input.format === 'json') {
    const bundle = buildProjectJsonBundle(input.doc);
    input.onProgress?.({
      phase: 'downloading',
      percent: computeArchiveExportPercent('downloading'),
      processedItems: 1,
      totalItems: 1,
      processedBytes: bundle.byteLength,
      message: `Preparing ${bundle.filename} (${formatArchiveBytes(bundle.byteLength)})…`,
    });
    await yieldStep();
    throwIfArchiveExportAborted(signal);
    const downloaded = download(bundle.filename, bundle.bytes, 'application/json');
    input.onProgress?.({
      phase: 'complete',
      percent: 100,
      processedItems: 1,
      totalItems: 1,
      processedBytes: bundle.byteLength,
      message: `Exported ${bundle.filename}`,
    });
    return {
      format: 'json',
      filename: bundle.filename,
      byteLength: bundle.byteLength,
      entryCount: 1,
      assetCount: 0,
      skippedCount: 0,
      crc32Hex: bundle.crc32Hex,
      downloaded,
    };
  }

  const collected =
    input.includeVaultAssets !== false
      ? await collectAssetRegistryEntriesForExport({
          ...input.collectOptions,
          signal,
          onProgress: (assetProgress) => {
            input.collectOptions?.onProgress?.(assetProgress);
            input.onProgress?.(assetProgress);
          },
        })
      : { assets: [], skippedAssets: [], totalBytes: 0, scannedCount: 0 };

  throwIfArchiveExportAborted(signal);
  input.onProgress?.({
    phase: 'packaging_zip',
    percent: computeArchiveExportPercent('packaging_zip'),
    processedItems: collected.assets.length,
    totalItems: Math.max(1, collected.scannedCount),
    processedBytes: collected.totalBytes,
    message: `Packaging ZIP (${collected.assets.length} asset${collected.assets.length === 1 ? '' : 's'})…`,
  });
  await yieldStep();
  throwIfArchiveExportAborted(signal);

  const zipBundle = buildProjectZipBundle({
    doc: input.doc,
    assets: collected.assets,
    skippedAssets: collected.skippedAssets,
  });

  input.onProgress?.({
    phase: 'downloading',
    percent: computeArchiveExportPercent('downloading'),
    processedItems: zipBundle.entryCount,
    totalItems: zipBundle.entryCount,
    processedBytes: zipBundle.byteLength,
    message: `Starting download (${formatArchiveBytes(zipBundle.byteLength)})…`,
  });
  await yieldStep();
  throwIfArchiveExportAborted(signal);

  const downloaded = download(zipBundle.filename, zipBundle.archiveBytes, 'application/zip');
  input.onProgress?.({
    phase: 'complete',
    percent: 100,
    processedItems: zipBundle.entryCount,
    totalItems: zipBundle.entryCount,
    processedBytes: zipBundle.byteLength,
    message: `Exported ${zipBundle.filename}`,
  });

  return {
    format: 'zip',
    filename: zipBundle.filename,
    byteLength: zipBundle.byteLength,
    entryCount: zipBundle.entryCount,
    assetCount: zipBundle.assetCount,
    skippedCount: zipBundle.skippedCount,
    downloaded,
  };
}

export function triggerArchiveDownload(filename: string, data: Uint8Array | string, mimeType: string): boolean {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return false;
  }
  let blobPart: BlobPart;
  if (typeof data === 'string') {
    blobPart = data;
  } else {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    blobPart = copy.buffer;
  }
  const blob = new Blob([blobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (typeof window !== 'undefined') {
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  } else {
    URL.revokeObjectURL(url);
  }
  return true;
}

export function formatArchiveBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
