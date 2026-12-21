import type { ZipAssetFile } from './zipArchive';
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
  const normalized = value.replace(/\\/g, '/').replace(/^res:\/\//i, '').replace(/^\.\/+/, '').replace(/^\/+/, '');
  const safe = sanitizeAssetPath(normalized);
  return safe.valid && safe.normalized === normalized ? safe.normalized : '';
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
  candidates.sort((a, b) => a.priority - b.priority || a.file.path.split('/').length - b.file.path.split('/').length || (a.file.path < b.file.path ? -1 : a.file.path > b.file.path ? 1 : 0));
  return candidates.length ? { engine: candidates[0]!.engine, file: candidates[0]!.file } : { engine: 'unknown', file: null };
}

export async function analyzeGameProject(input: readonly ZipAssetFile[]): Promise<ProjectAnalysisReport> {
  if (!Array.isArray(input)) fail('PROJECT_INPUT_INVALID');
  if (input.length < 1 || input.length > PROJECT_ANALYSIS_LIMITS.maxFiles) fail('PROJECT_FILE_COUNT_LIMIT');
  let totalBytes = 0;
  const seen = new Set<string>();
  for (const file of input) {
    if (!file || typeof file.path !== 'string' || !(file.bytes instanceof Uint8Array)) fail('PROJECT_INPUT_INVALID');
  }
  const files = [...input].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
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
      mappingStatus: 'suggested-only' as const,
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
    let scannedBytes = 0;
    for (const file of scoped) {
      const ext = extension(file.path);
      if (ext === 'tscn' && scenes.length < PROJECT_ANALYSIS_LIMITS.maxScenes) scenes.push(file.path);
      if (!['tscn', 'tres', 'godot'].includes(ext)) continue;
      if (scannedBytes + file.bytes.byteLength > PROJECT_ANALYSIS_LIMITS.maxScannedTextBytes) {
        warnings.push('TEXT_SCAN_BUDGET_REACHED');
        break;
      }
      const text = boundedText(file, PROJECT_ANALYSIS_LIMITS.maxTextFileBytes);
      if (text === null) {
        warnings.push('TEXT_SCAN_SKIPPED:' + file.path);
        continue;
      }
      scannedBytes += file.bytes.byteLength;
      for (const targetRaw of extractGodotRefs(text)) {
        if (dependencyList.length >= PROJECT_ANALYSIS_LIMITS.maxReferences) break;
        const target = normalizeEnginePath(targetRaw);
        const resolved = fileSet.has(lower(target));
        dependencyList.push({ sourcePath: file.path, targetPath: target, kind: 'scene-resource', resolved });
        if (!resolved) missing.add(target);
      }
      if (dependencyList.length >= PROJECT_ANALYSIS_LIMITS.maxReferences) break;
    }
  }

  if (unityProject) {
    const guidToPath = new Map<string, string>();
    const scannedTextByPath = new Map<string, string>();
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
      scannedTextByPath.set(file.path, text);
      const guids = new Set(Array.from(text.matchAll(/\bguid:\s*([a-f0-9]{32})\b/gi), (match) => match[1]!.toLowerCase()));
      for (const guid of guids) {
        if (dependencyList.length >= PROJECT_ANALYSIS_LIMITS.maxReferences) {
          warnings.push('PROJECT_REFERENCE_BUDGET_REACHED');
          break;
        }
        const target = guidToPath.get(guid);
        const resolved = Boolean(target);
        dependencyList.push({ sourcePath: file.path, targetPath: target ?? 'guid:' + guid, kind: 'unity-guid', resolved });
        if (!resolved && guidToPath.size > 0) missing.add('guid:' + guid);
      }
      if (dependencyList.length >= PROJECT_ANALYSIS_LIMITS.maxReferences) break;
    }
    const buildPath = root ? root + '/ProjectSettings/EditorBuildSettings.asset' : 'ProjectSettings/EditorBuildSettings.asset';
    const buildSettings = findPath(scoped, buildPath);
    if (buildSettings) {
      let buildText = scannedTextByPath.get(buildSettings.path) ?? '';
      if (!scannedTextByPath.has(buildSettings.path)) {
        if (scannedBytes + buildSettings.bytes.byteLength > PROJECT_ANALYSIS_LIMITS.maxScannedTextBytes) {
          warnings.push('TEXT_SCAN_BUDGET_REACHED');
          buildText = '';
        } else {
          const decoded = boundedText(buildSettings, PROJECT_ANALYSIS_LIMITS.maxTextFileBytes);
          if (decoded === null) {
            warnings.push('TEXT_SCAN_SKIPPED:' + buildSettings.path);
          } else {
            scannedBytes += buildSettings.bytes.byteLength;
            buildText = decoded;
          }
        }
      }
      for (const match of buildText.matchAll(/^\s*path:\s*(Assets\/[^\r\n]+)$/gim)) {
        if (dependencyList.length >= PROJECT_ANALYSIS_LIMITS.maxReferences) {
          warnings.push('PROJECT_REFERENCE_BUDGET_REACHED');
          break;
        }
        const target = normalizeEnginePath(match[1]!.trim());
        if (!target) {
          warnings.push('UNITY_BUILD_SCENE_PATH_UNSAFE');
          continue;
        }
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
