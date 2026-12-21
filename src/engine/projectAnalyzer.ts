import { crc32, type ZipAssetFile } from './zipArchive';
import { sanitizeAssetPath } from './runtime/core';

export const PROJECT_ANALYSIS_LIMITS = Object.freeze({
  maxFiles: 256,
  maxTotalBytes: 64 * 1024 * 1024,
  maxDescriptorBytes: 1024 * 1024,
  maxTextFileBytes: 512 * 1024,
  maxScannedTextBytes: 4 * 1024 * 1024,
  maxReferences: 1024,
  maxScenes: 128,
});

export const ISO9660_ANALYSIS_LIMITS = Object.freeze({
  sectorBytes: 2048,
  descriptorStartSector: 16,
  maxDescriptors: 32,
  maxDirectoryBytes: 4 * 1024 * 1024,
  maxTotalDirectoryBytes: 8 * 1024 * 1024,
  maxDirectories: 64,
  maxDepth: 8,
  maxEntries: 4096,
});

export type DetectedGameEngine = 'godot' | 'unity' | 'unreal' | 'unknown';
export type CanonicalAssetTarget = 'scene' | 'model' | 'texture' | 'audio' | 'font' | 'data' | 'opaque' | 'manual-review';

export interface ProjectAnalysisAsset {
  path: string;
  byteLength: number;
  category: string;
  suggestedTarget: CanonicalAssetTarget;
  mappingStatus: 'suggested-only';
  sourceExtension: string;
}

export interface ProjectDependency {
  sourcePath: string;
  targetPath: string;
  kind: 'scene-resource' | 'unity-guid' | 'project-config';
  resolved: boolean;
}

export interface ProjectAnalysisReport {
  schemaVersion: 'mungil.project-analysis.v1';
  readOnly: true;
  engine: DetectedGameEngine;
  projectRoot: string;
  projectName: string;
  engineVersion: string | null;
  confidence: 'high' | 'medium' | 'low';
  fileCount: number;
  totalBytes: number;
  scenes: string[];
  assets: ProjectAnalysisAsset[];
  dependencies: ProjectDependency[];
  missingReferences: string[];
  unsupportedFiles: string[];
  descriptorProvenance: Array<{ path: string; byteLength: number; sha256: string | null }>;
  warnings: string[];
  mappingPolicy: 'user-confirmation-required';
  sourceMutation: false;
}

const decoder = new TextDecoder('utf-8');
const HEX = '0123456789abcdef';

function fail(code: string): never {
  throw new Error(code);
}

function lower(path: string): string {
  return path.toLowerCase();
}

function extension(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function parentPath(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

function relativeToRoot(path: string, root: string): string {
  if (!root) return path;
  const prefix = root + '/';
  return path.startsWith(prefix) ? path.slice(prefix.length) : path;
}

function boundedText(file: ZipAssetFile, maximum: number): string | null {
  if (file.bytes.byteLength > maximum || file.bytes.includes(0)) return null;
  return decoder.decode(file.bytes);
}

function findPath(files: ZipAssetFile[], target: string): ZipAssetFile | undefined {
  const wanted = lower(target);
  return files.find((file) => lower(file.path) === wanted);
}

function classifyAsset(path: string): { category: string; target: CanonicalAssetTarget } {
  const ext = extension(path);
  if (['tscn', 'scn', 'unity', 'umap'].includes(ext)) return { category: 'scene', target: 'scene' };
  if (['glb', 'gltf', 'obj', 'fbx', 'dae', '3ds', 'blend'].includes(ext)) return { category: '3d-model', target: 'model' };
  if (['png', 'jpg', 'jpeg', 'webp', 'avif', 'tga', 'bmp', 'exr', 'hdr', 'tif', 'tiff'].includes(ext)) return { category: 'image-texture', target: 'texture' };
  if (['wav', 'ogg', 'mp3', 'flac', 'm4a', 'aiff', 'opus'].includes(ext)) return { category: 'audio', target: 'audio' };
  if (['ttf', 'otf', 'woff', 'woff2'].includes(ext)) return { category: 'font', target: 'font' };
  if (['json', 'toml', 'ini', 'cfg', 'tres', 'res', 'yaml', 'yml'].includes(ext)) return { category: 'data-resource', target: 'data' };
  if (['uasset', 'pak', 'ucas', 'utoc', 'bundle', 'assetbundle', 'bank', 'resource', 'resources'].includes(ext)) {
    return { category: 'opaque-engine-binary', target: 'opaque' };
  }
  if (['gd', 'cs', 'cpp', 'h', 'hpp', 'js', 'ts', 'py', 'lua', 'shader', 'gdshader', 'hlsl', 'glsl'].includes(ext)) {
    return { category: 'source-or-executable-content', target: 'manual-review' };
  }
  return { category: 'other', target: 'manual-review' };
}

async function sha256(bytes: Uint8Array): Promise<string | null> {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) return null;
  try {
    const digest = await cryptoApi.subtle.digest('SHA-256', bytes.slice().buffer as ArrayBuffer);
    return Array.from(new Uint8Array(digest), (value) => HEX[(value >>> 4) & 15] + HEX[value & 15]).join('');
  } catch {
    return null;
  }
}

function godotVersion(text: string): string | null {
  const match = text.match(/config\/features\s*=\s*PackedStringArray\s*\(\s*"(\d+(?:\.\d+){1,2})"/i);
  return match?.[1] ?? null;
}

function godotName(text: string): string | null {
  const match = text.match(/^\s*config\/name\s*=\s*"([^"\r\n]{1,120})"/m);
  return match?.[1] ?? null;
}

function unityVersion(text: string): string | null {
  const match = text.match(/^\s*m_EditorVersion:\s*([^\r\n]{1,80})/m);
  return match?.[1]?.trim() ?? null;
}

function safeProjectJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function extractGodotRefs(text: string): string[] {
  const refs: string[] = [];
  const pattern = /res:\/\/([^"'\s)]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null && refs.length < PROJECT_ANALYSIS_LIMITS.maxReferences) {
    const path = match[1]!.replace(/\\/g, '/').replace(/^\/+/, '');
    if (path && !path.split('/').some((part) => part === '..' || part === '.')) refs.push(path);
  }
  return refs;
}

function normalizeEnginePath(value: string): string {
  return value.replace(/\\/g, '/').replace(/^res:\/\//i, '').replace(/^\.\/+/, '').replace(/^\/+/, '');
}

function chooseEngineDescriptor(files: ZipAssetFile[]): { engine: DetectedGameEngine; file: ZipAssetFile | null } {
  const candidates: Array<{ engine: DetectedGameEngine; file: ZipAssetFile; priority: number }> = [];
  for (const file of files) {
    const p = lower(file.path);
    if (p === 'project.godot' || p.endsWith('/project.godot')) candidates.push({ engine: 'godot', file, priority: 0 });
    if (p === 'projectsettings/projectversion.txt' || p.endsWith('/projectsettings/projectversion.txt')) {
      candidates.push({ engine: 'unity', file, priority: 1 });
    }
    if (p.endsWith('.uproject')) candidates.push({ engine: 'unreal', file, priority: 2 });
  }
  candidates.sort((a, b) => a.priority - b.priority || a.file.path.split('/').length - b.file.path.split('/').length || a.file.path.localeCompare(b.file.path));
  return candidates.length ? { engine: candidates[0]!.engine, file: candidates[0]!.file } : { engine: 'unknown', file: null };
}

export async function analyzeGameProject(input: readonly ZipAssetFile[]): Promise<ProjectAnalysisReport> {
  if (input.length < 1 || input.length > PROJECT_ANALYSIS_LIMITS.maxFiles) fail('PROJECT_FILE_COUNT_LIMIT');
  let totalBytes = 0;
  const seen = new Set<string>();
  if (!Array.isArray(input)) fail('PROJECT_INPUT_INVALID');
  for (const file of input) {
    if (!file || typeof file.path !== 'string' || !(file.bytes instanceof Uint8Array)) fail('PROJECT_INPUT_INVALID');
  }
  const files = [...input].sort((a, b) => a.path.localeCompare(b.path));
  for (const file of files) {
    if (!file || !(file.bytes instanceof Uint8Array) || typeof file.path !== 'string') fail('PROJECT_INPUT_INVALID');
    const safe = sanitizeAssetPath(file.path);
    if (!safe.valid || safe.normalized !== file.path) fail('PROJECT_PATH_UNSAFE');
    const key = lower(file.path);
    if (seen.has(key)) fail('PROJECT_DUPLICATE_PATH');
    seen.add(key);
    totalBytes += file.bytes.byteLength;
    if (!Number.isSafeInteger(totalBytes) || totalBytes > PROJECT_ANALYSIS_LIMITS.maxTotalBytes) fail('PROJECT_TOTAL_SIZE_LIMIT');
  }

  const selected = chooseEngineDescriptor(files);
  const descriptor = selected.file;
  let root = descriptor ? parentPath(descriptor.path) : '';
  if (selected.engine === 'unity' && root) root = parentPath(root);
  const scoped = files.filter((file) => !root || file.path.startsWith(root + '/'));
  const relative = (file: ZipAssetFile) => relativeToRoot(file.path, root);
  const warnings: string[] = [];
  const scenes: string[] = [];
  const assets: ProjectAnalysisAsset[] = scoped.map((file) => {
    const classified = classifyAsset(file.path);
    return {
      path: file.path,
      byteLength: file.bytes.byteLength,
      category: classified.category,
      suggestedTarget: classified.target,
      mappingStatus: 'suggested-only',
      sourceExtension: extension(file.path),
    };
  }).slice(0, PROJECT_ANALYSIS_LIMITS.maxFiles);

  const dependencyList: ProjectDependency[] = [];
  const missing = new Set<string>();
  const unsupported = new Set<string>();
  const fileSet = new Set(scoped.map((file) => lower(relative(file))));
  const descriptorProvenance: ProjectAnalysisReport['descriptorProvenance'] = [];
  let projectName = root ? root.split('/').pop() ?? 'Game Project' : 'Unclassified Project';
  let engineVersion: string | null = null;
  let confidence: ProjectAnalysisReport['confidence'] = 'low';

  if (descriptor) {
    const descriptorText = boundedText(descriptor, PROJECT_ANALYSIS_LIMITS.maxDescriptorBytes);
    if (descriptorText === null) {
      warnings.push('PROJECT_DESCRIPTOR_TOO_LARGE_OR_BINARY');
    } else {
      descriptorProvenance.push({ path: descriptor.path, byteLength: descriptor.bytes.byteLength, sha256: await sha256(descriptor.bytes) });
      confidence = 'high';
      if (selected.engine === 'godot') {
        engineVersion = godotVersion(descriptorText);
        projectName = godotName(descriptorText) ?? projectName;
        for (const match of descriptorText.matchAll(/run\/main_scene\s*=\s*"res:\/\/([^"]+)"/g)) {
          const target = normalizeEnginePath(match[1]!);
          if (target) dependencyList.push({ sourcePath: descriptor.path, targetPath: target, kind: 'project-config', resolved: fileSet.has(lower(target)) });
          if (target && !fileSet.has(lower(target))) missing.add(target);
        }
      } else if (selected.engine === 'unity') {
        engineVersion = unityVersion(descriptorText);
        if (!engineVersion) warnings.push('UNITY_EDITOR_VERSION_NOT_FOUND');
        const rootName = root.split('/').pop();
        if (rootName) projectName = rootName;
      } else if (selected.engine === 'unreal') {
        const json = safeProjectJson(descriptorText);
        if (!json) {
          warnings.push('UNREAL_UPROJECT_JSON_INVALID');
          confidence = 'medium';
        } else {
          if (typeof json.EngineAssociation === 'string' && json.EngineAssociation.length <= 80) engineVersion = json.EngineAssociation;
          if (Array.isArray(json.Modules)) {
            for (const item of json.Modules) {
              if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).Name === 'string') {
                const name = (item as Record<string, unknown>).Name as string;
                if (name.length <= 80) warnings.push('UNREAL_MODULE_DECLARED:' + name);
              }
            }
          }
          if (typeof json.Name === 'string' && json.Name.length <= 120) projectName = json.Name;
        }
      }
    }
  } else {
    warnings.push('ENGINE_DESCRIPTOR_NOT_FOUND');
  }

  if (new Set(files.map((file) => parentPath(file.path))).size > 1 && !root) warnings.push('MULTIPLE_TOP_LEVEL_DIRECTORIES');
  const godotProject = selected.engine === 'godot';
  const unityProject = selected.engine === 'unity';
  const unrealProject = selected.engine === 'unreal';

  if (godotProject) {
    for (const file of scoped) {
      const ext = extension(file.path);
      if (ext === 'tscn' && scenes.length < PROJECT_ANALYSIS_LIMITS.maxScenes) scenes.push(file.path);
      if (!['tscn', 'tres', 'godot'].includes(ext)) continue;
      const text = boundedText(file, PROJECT_ANALYSIS_LIMITS.maxTextFileBytes);
      if (text === null) {
        warnings.push('TEXT_SCAN_SKIPPED:' + file.path);
        continue;
      }
      for (const targetRaw of extractGodotRefs(text)) {
        if (dependencyList.length >= PROJECT_ANALYSIS_LIMITS.maxReferences) break;
        const target = normalizeEnginePath(targetRaw);
        const resolved = fileSet.has(lower(target));
        dependencyList.push({ sourcePath: file.path, targetPath: target, kind: 'scene-resource', resolved });
        if (!resolved) missing.add(target);
      }
    }
  }

  if (unityProject) {
    const guidToPath = new Map<string, string>();
    let scannedBytes = 0;
    for (const file of scoped) {
      if (!lower(file.path).endsWith('.meta')) continue;
      if (scannedBytes + file.bytes.byteLength > PROJECT_ANALYSIS_LIMITS.maxScannedTextBytes) break;
      const text = boundedText(file, PROJECT_ANALYSIS_LIMITS.maxTextFileBytes);
      if (text === null) continue;
      scannedBytes += file.bytes.byteLength;
      const match = text.match(/^\s*guid:\s*([a-f0-9]{32})\s*$/im);
      if (match) guidToPath.set(match[1]!.toLowerCase(), relative(file).slice(0, -5));
    }
    if (guidToPath.size === 0) warnings.push('UNITY_META_GUID_MAP_UNAVAILABLE');
    for (const file of scoped) {
      const ext = extension(file.path);
      if (ext === 'unity' && scenes.length < PROJECT_ANALYSIS_LIMITS.maxScenes) scenes.push(file.path);
      if (!['unity', 'prefab', 'asset'].includes(ext)) continue;
      if (scannedBytes + file.bytes.byteLength > PROJECT_ANALYSIS_LIMITS.maxScannedTextBytes) {
        warnings.push('TEXT_SCAN_BUDGET_REACHED');
        break;
      }
      const text = boundedText(file, PROJECT_ANALYSIS_LIMITS.maxTextFileBytes);
      if (text === null) continue;
      scannedBytes += file.bytes.byteLength;
      const guids = new Set(Array.from(text.matchAll(/\bguid:\s*([a-f0-9]{32})\b/gi), (match) => match[1]!.toLowerCase()));
      for (const guid of guids) {
        if (dependencyList.length >= PROJECT_ANALYSIS_LIMITS.maxReferences) break;
        const target = guidToPath.get(guid);
        const resolved = Boolean(target);
        dependencyList.push({ sourcePath: file.path, targetPath: target ?? 'guid:' + guid, kind: 'unity-guid', resolved });
        if (!resolved && guidToPath.size > 0) missing.add('guid:' + guid);
      }
    }
    const buildPath = root ? root + '/ProjectSettings/EditorBuildSettings.asset' : 'ProjectSettings/EditorBuildSettings.asset';
    const buildSettings = findPath(scoped, buildPath);
    if (buildSettings) {
      const text = boundedText(buildSettings, PROJECT_ANALYSIS_LIMITS.maxTextFileBytes);
      for (const match of (text ?? '').matchAll(/^\s*path:\s*(Assets\/[^\r\n]+)$/gim)) {
        const target = normalizeEnginePath(match[1]!.trim());
        const fullPath = root ? root + '/' + target : target;
        if (scenes.length < PROJECT_ANALYSIS_LIMITS.maxScenes && !scenes.includes(fullPath)) scenes.push(fullPath);
        const resolved = fileSet.has(lower(target));
        dependencyList.push({ sourcePath: buildSettings.path, targetPath: target, kind: 'project-config', resolved });
        if (!resolved) missing.add(target);
      }
    }
  }

  if (unrealProject) {
    for (const file of scoped) {
      const ext = extension(file.path);
      if (ext === 'umap' && scenes.length < PROJECT_ANALYSIS_LIMITS.maxScenes) scenes.push(file.path);
      if (['uasset', 'umap', 'pak', 'ucas', 'utoc'].includes(ext)) unsupported.add(file.path);
    }
  }

  const unsupportedExtensions = new Set(['uasset', 'umap', 'pak', 'ucas', 'utoc', 'ress', 'resource', 'bank', 'bundle', 'assetbundle']);
  for (const file of scoped) {
    if (unsupportedExtensions.has(extension(file.path))) unsupported.add(file.path);
  }

  return {
    schemaVersion: 'mungil.project-analysis.v1',
    readOnly: true,
    engine: selected.engine,
    projectRoot: root,
    projectName,
    engineVersion,
    confidence,
    fileCount: scoped.length,
    totalBytes: scoped.reduce((sum, file) => sum + file.bytes.byteLength, 0),
    scenes: scenes.sort().slice(0, PROJECT_ANALYSIS_LIMITS.maxScenes),
    assets,
    dependencies: dependencyList.slice(0, PROJECT_ANALYSIS_LIMITS.maxReferences),
    missingReferences: [...missing].sort().slice(0, PROJECT_ANALYSIS_LIMITS.maxReferences),
    unsupportedFiles: [...unsupported].sort().slice(0, PROJECT_ANALYSIS_LIMITS.maxFiles),
    descriptorProvenance,
    warnings: [...new Set(warnings)].slice(0, 128),
    mappingPolicy: 'user-confirmation-required',
    sourceMutation: false,
  };
}

export interface Iso9660FileEntry {
  path: string;
  isDirectory: boolean;
  byteOffset: number;
  byteLength: number;
  extentLba: number;
  multiExtent: boolean;
}

export interface Iso9660Report {
  schemaVersion: 'mungil.iso9660-analysis.v1';
  readOnly: true;
  format: 'ISO-9660 / ECMA-119';
  volumeIdentifier: string;
  volumeSectors: number;
  logicalBlockBytes: 2048;
  descriptorCount: number;
  rootOnly: false;
  files: Iso9660FileEntry[];
  warnings: string[];
  extractionPolicy: 'metadata-only-user-review-required';
  drmBypass: false;
}

function readBothEndian32(view: DataView, offset: number, code: string): number {
  if (offset + 8 > view.byteLength) return fail(code);
  const little = view.getUint32(offset, true);
  const big = view.getUint32(offset + 4, false);
  if (little !== big) return fail(code);
  return little;
}

function readBothEndian16(view: DataView, offset: number, code: string): number {
  if (offset + 4 > view.byteLength) return fail(code);
  const little = view.getUint16(offset, true);
  const big = view.getUint16(offset + 2, false);
  if (little !== big) return fail(code);
  return little;
}

function sectorOffset(lba: number): number {
  const offset = lba * ISO9660_ANALYSIS_LIMITS.sectorBytes;
  if (!Number.isSafeInteger(offset) || offset < 0) return fail('ISO9660_OFFSET_OVERFLOW');
  return offset;
}

function decodeIsoIdentifier(bytes: Uint8Array): string {
  if (bytes.length === 1 && (bytes[0] === 0 || bytes[0] === 1)) return '';
  let value = '';
  for (const byte of bytes) {
    if (byte < 0x20 || byte > 0x7e || byte === 0x2f || byte === 0x5c) return fail('ISO9660_IDENTIFIER_INVALID');
    value += String.fromCharCode(byte);
  }
  return value.replace(/;[0-9]+$/, '').replace(/\.$/, '');
}

interface IsoDirectoryTask {
  path: string;
  extentLba: number;
  extendedAttributeSectors: number;
  byteLength: number;
  depth: number;
}

export async function analyzeIso9660(blob: Blob): Promise<Iso9660Report> {
  if (!blob || !Number.isSafeInteger(blob.size) || blob.size < 17 * ISO9660_ANALYSIS_LIMITS.sectorBytes) {
    fail('ISO9660_IMAGE_TOO_SMALL');
  }
  const sectorBytes = ISO9660_ANALYSIS_LIMITS.sectorBytes;
  const descriptorStart = ISO9660_ANALYSIS_LIMITS.descriptorStartSector * sectorBytes;
  const descriptorLength = ISO9660_ANALYSIS_LIMITS.maxDescriptors * sectorBytes;
  const descriptorBytes = new Uint8Array(await blob.slice(descriptorStart, descriptorStart + descriptorLength).arrayBuffer());
  const descriptorView = new DataView(descriptorBytes.buffer, descriptorBytes.byteOffset, descriptorBytes.byteLength);
  let primary: Uint8Array | null = null;
  let descriptorCount = 0;
  let terminated = false;
  for (let index = 0; index < ISO9660_ANALYSIS_LIMITS.maxDescriptors; index++) {
    const offset = index * sectorBytes;
    if (offset + sectorBytes > descriptorBytes.byteLength) break;
    const type = descriptorView.getUint8(offset);
    let identifier = '';
    for (let i = 0; i < 5; i++) identifier += String.fromCharCode(descriptorView.getUint8(offset + 1 + i));
    if (identifier !== 'CD001' || descriptorView.getUint8(offset + 6) !== 1) fail('ISO9660_VOLUME_DESCRIPTOR_INVALID');
    descriptorCount++;
    if (type === 1 && !primary) primary = descriptorBytes.slice(offset, offset + sectorBytes);
    if (type === 255) {
      terminated = true;
      break;
    }
  }
  if (!terminated) fail('ISO9660_DESCRIPTOR_TERMINATOR_NOT_FOUND');
  if (!primary) fail('ISO9660_PRIMARY_DESCRIPTOR_NOT_FOUND');
  const pvd = new DataView(primary.buffer, primary.byteOffset, primary.byteLength);
  const volumeSectors = readBothEndian32(pvd, 80, 'ISO9660_VOLUME_SIZE_MISMATCH');
  const blockBytes = readBothEndian16(pvd, 128, 'ISO9660_BLOCK_SIZE_MISMATCH');
  if (blockBytes !== sectorBytes || volumeSectors < 17) fail('ISO9660_BLOCK_SIZE_UNSUPPORTED');
  const volumeBytes = volumeSectors * sectorBytes;
  if (!Number.isSafeInteger(volumeBytes) || volumeBytes > blob.size) fail('ISO9660_VOLUME_EXCEEDS_IMAGE');
  const volumeIdentifier = decoder.decode(primary.slice(40, 72)).replace(/[\u0000 ]+$/g, '').trim();
  const rootRecordLength = pvd.getUint8(156);
  if (rootRecordLength < 34 || 156 + rootRecordLength > sectorBytes) fail('ISO9660_ROOT_RECORD_INVALID');
  const rootRecord = primary.slice(156, 156 + rootRecordLength);
  const rootView = new DataView(rootRecord.buffer, rootRecord.byteOffset, rootRecord.byteLength);
  const rootIdentifierLength = rootView.getUint8(32);
  if (rootIdentifierLength !== 1 || rootView.getUint8(33) !== 0 || (rootView.getUint8(25) & 0x02) === 0) {
    fail('ISO9660_ROOT_DIRECTORY_INVALID');
  }
  const rootTask: IsoDirectoryTask = {
    path: '',
    extentLba: readBothEndian32(rootView, 2, 'ISO9660_ROOT_EXTENT_MISMATCH'),
    extendedAttributeSectors: rootView.getUint8(1),
    byteLength: readBothEndian32(rootView, 10, 'ISO9660_ROOT_LENGTH_MISMATCH'),
    depth: 0,
  };
  if (rootTask.byteLength < 1 || rootTask.byteLength > ISO9660_ANALYSIS_LIMITS.maxDirectoryBytes) {
    fail('ISO9660_DIRECTORY_SIZE_LIMIT');
  }

  const queue: IsoDirectoryTask[] = [rootTask];
  const visited = new Set<string>();
  const files: Iso9660FileEntry[] = [];
  const warnings: string[] = [];
  let totalDirectoryBytes = 0;
  const seenFilePaths = new Set<string>();
  while (queue.length > 0) {
    const task = queue.shift()!;
    const directoryKey = task.extentLba + ':' + task.byteLength;
    if (visited.has(directoryKey)) {
      warnings.push('ISO9660_DIRECTORY_CYCLE_SKIPPED');
      continue;
    }
    visited.add(directoryKey);
    if (visited.size > ISO9660_ANALYSIS_LIMITS.maxDirectories) {
      warnings.push('ISO9660_DIRECTORY_COUNT_LIMIT');
      break;
    }
    if (task.depth > ISO9660_ANALYSIS_LIMITS.maxDepth) {
      warnings.push('ISO9660_DIRECTORY_DEPTH_LIMIT');
      continue;
    }
    totalDirectoryBytes += task.byteLength;
    if (totalDirectoryBytes > ISO9660_ANALYSIS_LIMITS.maxTotalDirectoryBytes) {
      warnings.push('ISO9660_TOTAL_DIRECTORY_BYTES_LIMIT');
      break;
    }
    if (task.extentLba < 16 + descriptorCount) fail('ISO9660_DIRECTORY_OVERLAPS_VOLUME_DESCRIPTORS');
    const start = sectorOffset(task.extentLba + task.extendedAttributeSectors);
    const end = start + task.byteLength;
    if (!Number.isSafeInteger(end) || end > volumeBytes || end > blob.size) fail('ISO9660_DIRECTORY_OUT_OF_RANGE');
    const directoryBytes = new Uint8Array(await blob.slice(start, end).arrayBuffer());
    if (directoryBytes.byteLength !== task.byteLength) fail('ISO9660_DIRECTORY_READ_TRUNCATED');
    let cursor = 0;
    while (cursor < directoryBytes.byteLength && files.length < ISO9660_ANALYSIS_LIMITS.maxEntries) {
      const recordLength = directoryBytes[cursor]!;
      if (recordLength === 0) {
        cursor = Math.min(directoryBytes.byteLength, Math.ceil((cursor + 1) / sectorBytes) * sectorBytes);
        continue;
      }
      if (recordLength < 34 || cursor + recordLength > directoryBytes.byteLength ||
          (cursor % sectorBytes) + recordLength > sectorBytes) fail('ISO9660_DIRECTORY_RECORD_INVALID');
      const record = directoryBytes.subarray(cursor, cursor + recordLength);
      const view = new DataView(record.buffer, record.byteOffset, record.byteLength);
      const identifierLength = view.getUint8(32);
      const requiredLength = 33 + identifierLength + (identifierLength % 2 === 0 ? 1 : 0);
      if (identifierLength < 1 || requiredLength > recordLength) fail('ISO9660_FILE_IDENTIFIER_LENGTH_INVALID');
      const identifierBytes = record.subarray(33, 33 + identifierLength);
      cursor += recordLength;
      if (identifierBytes.length === 1 && (identifierBytes[0] === 0 || identifierBytes[0] === 1)) continue;
      const name = decodeIsoIdentifier(identifierBytes);
      if (!name || name.length > 255 || name.includes('..')) fail('ISO9660_FILE_IDENTIFIER_INVALID');
      const isDirectory = (view.getUint8(25) & 0x02) !== 0;
      const multiExtent = (view.getUint8(25) & 0x80) !== 0;
      const extentLba = readBothEndian32(view, 2, 'ISO9660_FILE_EXTENT_MISMATCH');
      const byteLength = readBothEndian32(view, 10, 'ISO9660_FILE_LENGTH_MISMATCH');
      const extendedAttributeSectors = view.getUint8(1);
      if (extentLba < 16 + descriptorCount) fail('ISO9660_FILE_OVERLAPS_VOLUME_DESCRIPTORS');
      const byteOffset = sectorOffset(extentLba + extendedAttributeSectors);
      const fileEnd = byteOffset + byteLength;
      if (!Number.isSafeInteger(fileEnd) || byteOffset > volumeBytes || fileEnd > volumeBytes || fileEnd > blob.size) {
        fail('ISO9660_FILE_OUT_OF_RANGE');
      }
      if (multiExtent) warnings.push('ISO9660_MULTI_EXTENT_ENTRY_NOT_ASSEMBLED:' + name);
      const path = task.path ? task.path + '/' + name : name;
      const normalizedPathKey = path.toLowerCase();
      if (seenFilePaths.has(normalizedPathKey)) fail('ISO9660_DUPLICATE_PATH');
      seenFilePaths.add(normalizedPathKey);
      files.push({ path, isDirectory, byteOffset, byteLength, extentLba, multiExtent });
      if (isDirectory && !multiExtent) {
        if (task.depth >= ISO9660_ANALYSIS_LIMITS.maxDepth) {
          warnings.push('ISO9660_DIRECTORY_DEPTH_LIMIT:' + path);
        } else {
          queue.push({ path, extentLba, extendedAttributeSectors, byteLength, depth: task.depth + 1 });
        }
      }
    }
    if (files.length >= ISO9660_ANALYSIS_LIMITS.maxEntries && queue.length > 0) warnings.push('ISO9660_ENTRY_COUNT_LIMIT');
  }
  return {
    schemaVersion: 'mungil.iso9660-analysis.v1',
    readOnly: true,
    format: 'ISO-9660 / ECMA-119',
    volumeIdentifier,
    volumeSectors,
    logicalBlockBytes: sectorBytes,
    descriptorCount,
    rootOnly: false,
    files: files.sort((a, b) => a.path.localeCompare(b.path)),
    warnings: [...new Set(warnings)].slice(0, 128),
    extractionPolicy: 'metadata-only-user-review-required',
    drmBypass: false,
  };
}


export interface Iso9660ExtractionLimits {
  maxFiles?: number;
  maxSingleFileBytes?: number;
  maxTotalBytes?: number;
}

export const ISO9660_EXTRACTION_LIMITS: Readonly<Required<Iso9660ExtractionLimits>> = Object.freeze({
  maxFiles: 256,
  maxSingleFileBytes: 24 * 1024 * 1024,
  maxTotalBytes: 64 * 1024 * 1024,
});

/** Extract only user-selected ordinary extents from a locally supplied ISO image. */
export async function extractIso9660Files(
  blob: Blob,
  report: Iso9660Report,
  selectedPaths: readonly string[],
  limits: Iso9660ExtractionLimits = {},
  signal?: AbortSignal
): Promise<ZipAssetFile[]> {
  if (!blob || !report || report.schemaVersion !== 'mungil.iso9660-analysis.v1') fail('ISO9660_EXTRACTION_INPUT_INVALID');
  const effective = { ...ISO9660_EXTRACTION_LIMITS, ...limits };
  for (const key of Object.keys(effective) as Array<keyof typeof effective>) {
    const value = effective[key];
    if (!Number.isSafeInteger(value) || value < 1 || value > ISO9660_EXTRACTION_LIMITS[key]) {
      fail('ISO9660_EXTRACTION_LIMIT_OVERRIDE_INVALID');
    }
  }
  if (!Array.isArray(selectedPaths) || selectedPaths.length < 1 || selectedPaths.length > effective.maxFiles) {
    fail('ISO9660_EXTRACTION_FILE_COUNT_LIMIT');
  }
  const selected = new Set(selectedPaths);
  if (selected.size !== selectedPaths.length) fail('ISO9660_EXTRACTION_DUPLICATE_SELECTION');
  // Re-parse the supplied image and compare selected extents. A caller-provided
  // report is mutable data and must never be trusted as an extraction authority.
  if (signal?.aborted) fail('ISO9660_EXTRACTION_CANCELLED');
  const verifiedReport = await analyzeIso9660(blob);
  if (report.volumeIdentifier !== verifiedReport.volumeIdentifier ||
      report.volumeSectors !== verifiedReport.volumeSectors ||
      report.logicalBlockBytes !== verifiedReport.logicalBlockBytes) {
    fail('ISO9660_EXTRACTION_REPORT_MISMATCH');
  }
  const suppliedEntries = new Map(report.files.map((entry) => [entry.path, entry]));
  const entries = new Map(verifiedReport.files.map((entry) => [entry.path, entry]));
  for (const path of selectedPaths) {
    const supplied = suppliedEntries.get(path);
    const verified = entries.get(path);
    if (!supplied || !verified || supplied.byteOffset !== verified.byteOffset ||
        supplied.byteLength !== verified.byteLength || supplied.extentLba !== verified.extentLba ||
        supplied.isDirectory !== verified.isDirectory || supplied.multiExtent !== verified.multiExtent) {
      fail('ISO9660_EXTRACTION_REPORT_MISMATCH');
    }
  }
  const output: ZipAssetFile[] = [];
  let totalBytes = 0;
  for (const path of selectedPaths) {
    if (signal?.aborted) fail('ISO9660_EXTRACTION_CANCELLED');
    const entry = entries.get(path);
    if (!entry || entry.isDirectory || entry.multiExtent) fail('ISO9660_EXTRACTION_UNSUPPORTED_ENTRY');
    if (!Number.isSafeInteger(entry.byteOffset) || !Number.isSafeInteger(entry.byteLength) ||
        entry.byteOffset < 0 || entry.byteLength < 0 || entry.byteOffset + entry.byteLength > blob.size) {
      fail('ISO9660_EXTRACTION_RANGE_INVALID');
    }
    if (entry.byteLength > effective.maxSingleFileBytes) fail('ISO9660_EXTRACTION_SINGLE_FILE_LIMIT');
    totalBytes += entry.byteLength;
    if (!Number.isSafeInteger(totalBytes) || totalBytes > effective.maxTotalBytes) fail('ISO9660_EXTRACTION_TOTAL_SIZE_LIMIT');
    const bytes = new Uint8Array(await blob.slice(entry.byteOffset, entry.byteOffset + entry.byteLength).arrayBuffer());
    if (signal?.aborted) fail('ISO9660_EXTRACTION_CANCELLED');
    if (bytes.byteLength !== entry.byteLength) fail('ISO9660_EXTRACTION_READ_TRUNCATED');
    output.push({ path: 'iso/' + path, bytes, crc32: crc32(bytes) });
  }
  return output;
}
