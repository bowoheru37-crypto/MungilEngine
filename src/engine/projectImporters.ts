/**
 * Universal Popular Game Engine Project Importer (Mungil Engine V7).
 * Parses, validates, and converts project/scene files from:
 * - Mungil (.json, .mpak7)
 * - Godot Engine (project.godot, .tscn)
 * - Unity (.unity, .prefab, ProjectSettings.asset)
 * - Unreal Engine (.uproject, .t3d)
 * - RPG Maker MV/MZ (System.json, Map*.json)
 * - GDevelop 5 (game.json)
 * - Construct 3 (.c3proj, project.json)
 * - Tiled Map Editor (.tmj, .tmx)
 * - Ren'Py (.rpy)
 * - LÖVE2D (conf.lua, main.lua)
 * - Phaser 3 (.json)
 * into a unified MungilProjectDocument ready for live editing & gameplay.
 */

import {
  hasUnsafePlainKeys,
  MUNGIL_ARCHIVE_MAX_ASSETS,
  MUNGIL_ARCHIVE_MAX_ASSET_BYTES,
  MUNGIL_PROJECT_ARCHIVE_FORMAT,
  normalizeArchiveAssetPath,
  type ProjectArchiveAssetManifestEntry,
  type ProjectArchiveManifest,
} from './projectArchiveExport';
import { createPhysicsConfig } from './engineCore';
import { sanitizeAssetPath, stripUnsafeKeysDeep } from './runtime/core';
import {
  createProjectDocument,
  validateAndMigrateProjectDocument,
  type MungilProjectDocument,
} from './runtime/projectDocument';
import { Mpak7BinaryAssetCache, rleDecode } from './storage';
import {
  deleteRegisteredAssets,
  getAssetRegistryPathCollisionKey,
  getRegisteredAssetBytes,
  isAssetRegistryAvailable,
  listRegisteredAssetMetadata,
  saveRegisteredAssets,
  type AssetRegistryCategory,
  type AssetRegistryMetadata,
} from './runtime/assetRegistry';
import { crc32, parseZipArchive, ZIP_IMPORT_LIMITS, type ZipAssetFile } from './zipArchive';
import type {
  ArtStyleId,
  CollisionShapeKind,
  PhysicsPresetId,
  RenderMode,
  SceneEntityNode,
} from './types';
import {
  SUPPORTED_ENGINE_FORMATS,
  type SupportedExternalEngine,
} from './runtime/core';
export { SUPPORTED_ENGINE_FORMATS, type SupportedExternalEngine };

export interface ImportedEngineStats {
  players: number;
  enemies: number;
  platforms: number;
  pickups: number;
  total: number;
}

export type EngineImportFidelity = 'native_subset' | 'approximate_scene_subset' | 'descriptor_scaffold';

export interface EngineImportConversionReport {
  schemaVersion: '1.0';
  fidelity: EngineImportFidelity;
  reviewRequired: true;
  /** Adapter-emitted nodes before Mungil normalization; may include documented starter scaffolding. */
  adapterNodeCount: number;
  finalEntityCount: number;
  normalizationAddedEntityCount: number;
  truncatedAdapterNodeCount: number;
  preservedFields: string[];
  normalizationNotes: string[];
  omittedFeatures: string[];
}

function buildConversionReport(params: {
  engineId: SupportedExternalEngine;
  sourceFormat: string;
  adapterNodes: SceneEntityNode[];
  finalEntities: SceneEntityNode[];
}): EngineImportConversionReport {
  const format = params.sourceFormat.toLowerCase();
  const fidelity: EngineImportFidelity =
    params.engineId === 'mungil'
      ? 'native_subset'
      : params.engineId === 'love2d' || params.engineId === 'renpy' ||
          format === 'project.godot' || format.includes('.uproject')
        ? 'descriptor_scaffold'
        : 'approximate_scene_subset';
  const boundedNodes = params.adapterNodes.slice(0, MAX_IMPORT_ENTITIES);
  const normalizationAddedEntityCount = boundedNodes.some((node) => node.kind === 'player') ? 0 : 1;
  const omittedByEngine: Record<SupportedExternalEngine, string[]> = {
    mungil: ['External asset byte payloads and live slot bindings absent from the imported MPAK7 JSON payload.'],
    godot: ['Node parent paths, inherited scenes, subresources, external resource resolution, signals, groups, animation tracks and script behavior.'],
    unity: ['Transform hierarchy, component property graphs, prefab overrides, GUID-backed asset references, animation controllers and script behavior.'],
    unreal: ['Blueprint graphs, actor component hierarchies, material graphs, mesh/texture/audio package payloads and opaque .uasset/.umap data.'],
    rpgmaker: ['Event command execution, plugin behavior, tileset binaries, battle/database semantics and script extensions.'],
    gdevelop: ['Event-sheet execution, extension behavior, external resource payloads and complete layer/effect configuration.'],
    construct3: ['Event sheets, behavior/plugin state, layout/layer hierarchy and external project resources.'],
    tiled: ['Tile-layer cell data, tileset image payloads, object templates, custom property types and Wang/terrain metadata.'],
    renpy: ['Dialogue flow, branching labels, screens, image/audio resources, Python statements and runtime script behavior.'],
    love2d: ['Lua module behavior, callbacks, physics-world state, asset bytes and arbitrary game logic.'],
    phaser: ['Scene lifecycle, runtime systems, plugin behavior, physics-world state and external asset payloads.'],
    pico8: ['Lua cart token code, embedded __gfx__/__sfx__/__music__ hex streams and PICO-8 memory pokes.'],
    bitsy: ['Dialogue scripts, palette animations, room exits/endings and 8x8 tile pixel bitmaps.'],
    defold: ['Lua game object scripts, collection proxies, Spine/particle binaries and native extension builds.'],
    gamemaker: ['GML event scripts, tile layer matrices, shader sources and external sprite/sound resources.'],
    twine: ['Interactive passage macros, CSS/JS story hooks and conditional variable state.'],
  };
  return {
    schemaVersion: '1.0',
    fidelity,
    reviewRequired: true,
    adapterNodeCount: params.adapterNodes.length,
    finalEntityCount: params.finalEntities.length,
    normalizationAddedEntityCount: Math.min(normalizationAddedEntityCount, params.finalEntities.length),
    truncatedAdapterNodeCount: Math.max(0, params.adapterNodes.length - MAX_IMPORT_ENTITIES),
    preservedFields: [
      'Sanitized project title and detected source engine/format.',
      'Adapter-emitted entity names and coarse gameplay kinds, where exposed by the source adapter.',
      'Normalized Mungil positions and generated physics presets for entities represented in the target project.',
      'Selected project descriptor metadata explicitly surfaced by the adapter.',
    ],
    normalizationNotes: [
      'Entity IDs are regenerated for the target project; source GUIDs and native identifiers are not retained as identity contracts.',
      'Coordinates are clamped to the Mungil 960x540 logical playfield; source scale, rotation, depth and coordinate conventions may be approximated.',
      'Physics shapes and body properties use Mungil presets unless a source adapter explicitly maps a supported subset.',
      'A starter player may be synthesized when the adapter output contains no player entity.',
      'This report describes the selected parser subset; it is not a native-engine round-trip guarantee.',
    ],
    omittedFeatures: [
      'Native scene hierarchy and parent-child relationships.',
      'Source scripts, shaders, plugins, visual graphs and executable event logic are never imported or executed.',
      'Native renderer/material settings and referenced mesh, texture, animation, audio and font bytes are not automatically registered.',
      'Complete input/action maps, save-state semantics, collision layers and gameplay rules.',
      ...omittedByEngine[params.engineId],
    ],
  };
}

export interface ImportedArchiveAsset {
  path: string;
  mime: string;
  category: string;
  bytes: Uint8Array;
  crc32: string;
}

type PersistableImportedArchiveAsset = {
  path: string;
  mime: string;
  category: AssetRegistryCategory;
  size: number;
  bytes: Uint8Array;
};

export interface ImportedArchiveAssetRegistryPort {
  isAvailable(): boolean;
  listMetadata(): Promise<AssetRegistryMetadata[]>;
  readBytes(path: string): Promise<Uint8Array | null>;
  save(records: PersistableImportedArchiveAsset[]): Promise<void>;
  remove(paths: readonly string[]): Promise<void>;
}

const DEFAULT_IMPORTED_ARCHIVE_ASSET_REGISTRY: ImportedArchiveAssetRegistryPort = {
  isAvailable: isAssetRegistryAvailable,
  listMetadata: listRegisteredAssetMetadata,
  readBytes: getRegisteredAssetBytes,
  save: async (records) => {
    await saveRegisteredAssets(records, { collisionPolicy: 'reject' });
  },
  remove: deleteRegisteredAssets,
};

const IMPORTED_ARCHIVE_CATEGORIES = new Set<AssetRegistryCategory>([
  '3D',
  'Image',
  'Audio',
  'Video',
  'Other',
]);
const IMPORTED_ARCHIVE_MIME_PATTERN =
  /^[a-z0-9][a-z0-9.+_-]*\/[a-z0-9][a-z0-9.+_-]*$/i;
export interface ProjectImportDocumentCommitResult {
  ok: boolean;
  reason?: string;
}

/**
 * Atomically persists all archive assets before committing the project document.
 * Asset bytes remain byte-identical to the verified ZIP entries; this deliberately
 * avoids the Workshop glTF sidecar bundler, which is a conversion operation.
 * New asset records are removed again if document persistence fails.
 */
export async function commitImportedProjectArchive(
  assets: ReadonlyArray<ImportedArchiveAsset>,
  commitDocument: () => ProjectImportDocumentCommitResult | Promise<ProjectImportDocumentCommitResult>,
  registry: ImportedArchiveAssetRegistryPort = DEFAULT_IMPORTED_ARCHIVE_ASSET_REGISTRY,
): Promise<void> {
  const rollbackPaths: string[] = [];
  if (!Array.isArray(assets) || assets.length > MUNGIL_ARCHIVE_MAX_ASSETS) {
    throw new Error('ARCHIVE_ASSET_COUNT_LIMIT');
  }

  if (assets.length > 0) {
    if (!registry.isAvailable()) throw new Error('ASSET_REGISTRY_UNAVAILABLE');

    let totalBytes = 0;
    const seenPaths = new Set<string>();
    const records: PersistableImportedArchiveAsset[] = [];

    for (const asset of assets) {
      if (
        !asset ||
        typeof asset !== 'object' ||
        typeof asset.path !== 'string' ||
        !(asset.bytes instanceof Uint8Array) ||
        asset.bytes.byteLength < 1 ||
        asset.bytes.byteLength > ZIP_IMPORT_LIMITS.maxSingleEntryBytes ||
        typeof asset.crc32 !== 'string' ||
        !/^[0-9a-f]{8}$/i.test(asset.crc32)
      ) {
        throw new Error('ARCHIVE_ASSET_RECORD_INVALID');
      }

      const safePath = sanitizeAssetPath(asset.path);
      if (!safePath.valid || safePath.normalized !== asset.path) {
        throw new Error('ARCHIVE_ASSET_PATH_INVALID');
      }

      const collisionKey = getAssetRegistryPathCollisionKey(asset.path);
      if (seenPaths.has(collisionKey)) throw new Error('ARCHIVE_DUPLICATE_ASSET_PATH');
      seenPaths.add(collisionKey);

      if (!IMPORTED_ARCHIVE_CATEGORIES.has(asset.category as AssetRegistryCategory)) {
        throw new Error('ARCHIVE_ASSET_CATEGORY_INVALID');
      }
      if (
        typeof asset.mime !== 'string' ||
        asset.mime.length < 1 ||
        asset.mime.length > 128 ||
        !IMPORTED_ARCHIVE_MIME_PATTERN.test(asset.mime)
      ) {
        throw new Error('ARCHIVE_ASSET_MIME_INVALID');
      }

      const actualCrc = crc32(asset.bytes).toString(16).padStart(8, '0');
      if (actualCrc !== asset.crc32.toLowerCase()) {
        throw new Error('ARCHIVE_ASSET_CRC_MISMATCH');
      }

      if (totalBytes > MUNGIL_ARCHIVE_MAX_ASSET_BYTES - asset.bytes.byteLength) {
        throw new Error('ARCHIVE_ASSET_TOTAL_BYTES_LIMIT');
      }
      totalBytes += asset.bytes.byteLength;
      records.push({
        path: asset.path,
        category: asset.category as AssetRegistryCategory,
        mime: asset.mime,
        size: asset.bytes.byteLength,
        bytes: asset.bytes,
      });
    }

    const existing = await registry.listMetadata();
    const existingByKey = new Map(
      existing.map((record) => [getAssetRegistryPathCollisionKey(record.path), record]),
    );
    const recordsToSave: PersistableImportedArchiveAsset[] = [];

    for (const record of records) {
      const existingRecord = existingByKey.get(getAssetRegistryPathCollisionKey(record.path));
      if (!existingRecord) {
        recordsToSave.push(record);
        continue;
      }
      if (
        existingRecord.path !== record.path ||
        existingRecord.category !== record.category ||
        existingRecord.mime !== record.mime ||
        existingRecord.size !== record.size
      ) {
        throw new Error('ARCHIVE_ASSET_PATH_EXISTS');
      }
      const stored = await registry.readBytes(record.path);
      if (
        !stored ||
        stored.byteLength !== record.bytes.byteLength ||
        stored.some((value, index) => value !== record.bytes[index])
      ) {
        throw new Error('ARCHIVE_ASSET_PATH_EXISTS');
      }
    }

    if (recordsToSave.length > 0) {
      rollbackPaths.push(...recordsToSave.map((record) => record.path));
      await registry.save(recordsToSave);
    }

    try {
      for (const record of records) {
        const stored = await registry.readBytes(record.path);
        if (
          !stored ||
          stored.byteLength !== record.bytes.byteLength ||
          stored.some((value, index) => value !== record.bytes[index])
        ) {
          throw new Error('ARCHIVE_ASSET_REGISTRY_VERIFY_FAILED');
        }
      }
    } catch (error) {
      if (rollbackPaths.length > 0) {
        await registry.remove(rollbackPaths);
        rollbackPaths.length = 0;
      }
      throw error;
    }
  }

  try {
    const documentResult = await commitDocument();
    if (!documentResult || documentResult.ok !== true) {
      throw new Error(documentResult?.reason ?? 'PROJECT_DOCUMENT_PERSIST_FAILED');
    }
  } catch (error) {
    if (rollbackPaths.length > 0) {
      try {
        await registry.remove(rollbackPaths);
      } catch {
        throw new Error('PROJECT_IMPORT_ASSET_ROLLBACK_FAILED');
      }
    }
    throw error;
  }
}

export type EngineImportResult =
  | {
      ok: true;
      engineId: SupportedExternalEngine;
      engineLabel: string;
      sourceFormat: string;
      preferredDimension: '2D' | '2.5D' | '3D';
      projectDocument: MungilProjectDocument;
      stats: ImportedEngineStats;
      warnings: string[];
      summary: string;
      conversionReport: EngineImportConversionReport;
      importedArchiveAssets?: ReadonlyArray<ImportedArchiveAsset>;
      archiveManifest?: ProjectArchiveManifest;
      snapshotOverride?: {
        level?: number;
        score?: number;
        hp?: number;
        shardsCollected?: number;
      };
    }
  | {
      ok: false;
      error: string;
    };

export const MAX_PROJECT_IMPORT_BYTES = 8 * 1024 * 1024;
export const MAX_PROJECT_ARCHIVE_IMPORT_BYTES = ZIP_IMPORT_LIMITS.maxArchiveBytes;
export const MAX_IMPORT_ENTITIES = 128;
export const MAX_IMPORT_SCAN_LINES = 50_000;
const LOGICAL_W = 960;
const LOGICAL_H = 540;

function clampWorldX(x: number): number {
  if (!Number.isFinite(x)) return 480;
  return Math.round(Math.max(48, Math.min(LOGICAL_W - 48, x)));
}

function clampWorldY(y: number): number {
  if (!Number.isFinite(y)) return 270;
  return Math.round(Math.max(52, Math.min(LOGICAL_H - 52, y)));
}

function sanitizeTitle(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[\u0000-\u001f<>]/g, ' ').trim();
  return (cleaned || fallback).slice(0, 64);
}

function inferEntityKind(rawName: string, rawType = ''): SceneEntityNode['kind'] {
  const text = `${rawName} ${rawType}`.toLowerCase();
  // Check enemies/bosses before Godot/Unity engine type keywords (e.g. CharacterBody2D)
  if (/(enemy|boss|slime|sentinel|goblin|monster|guard|warden|mob|zombie|skeleton)/.test(text)) {
    return 'enemy';
  }
  if (/(player|hero|bowo|actor_0|knight|protagonist)/.test(text)) {
    return 'player';
  }
  if (/(coin|shard|gem|potion|pickup|loot|item|chest|key|collect|star)/.test(text)) {
    return 'prop';
  }
  if (/(npc|villager|kael|merchant|elder|dialogue|speaker|pawn)/.test(text)) {
    return 'prop';
  }
  if (/(trigger|portal|gate|door|zone|area|sensor)/.test(text)) {
    return 'trigger';
  }
  if (/(platform|floor|wall|tile|ground|terrain|brick|ice|stone|staticbody|collider|box)/.test(text)) {
    return 'platform';
  }
  if (/(characterbody|kinematic)/.test(text)) {
    return 'player';
  }
  return 'prop';
}

function makeNode(
  id: string,
  name: string,
  kind: SceneEntityNode['kind'],
  x: number,
  y: number,
  opts: {
    preset?: PhysicsPresetId;
    shape?: CollisionShapeKind;
    width?: number;
    height?: number;
    tag?: string;
  } = {}
): SceneEntityNode {
  const isPickup = /(coin|shard|gem|potion|pickup|loot|item|chest|key|collect|star)/i.test(
    `${name} ${opts.tag ?? ''}`
  );
  const preset: PhysicsPresetId =
    opts.preset ??
    (kind === 'enemy' && /boss|warden|heavy/i.test(name)
      ? 'Heavy'
      : kind === 'enemy' && /slime|bounc/i.test(name)
        ? 'Bouncy'
        : isPickup || kind === 'trigger'
          ? 'Ghost'
          : /ice|slip/i.test(name)
            ? 'Slippery'
            : 'Default');

  const shape: CollisionShapeKind =
    opts.shape ?? (kind === 'platform' || kind === 'trigger' ? 'aabb' : isPickup ? 'circle' : 'capsule');

  return {
    id: id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || `node_${Math.round(x)}_${Math.round(y)}`,
    name: sanitizeTitle(name, kind.toUpperCase()).slice(0, 48),
    kind,
    x: clampWorldX(x),
    y: clampWorldY(y),
    scale: kind === 'enemy' && /boss|warden/i.test(name) ? 1.25 : 1,
    rotationDeg: 0,
    visible: true,
    physics: createPhysicsConfig(preset, shape, {
      width: Math.max(20, Math.min(240, Math.round(opts.width ?? (kind === 'platform' ? 140 : 32)))),
      height: Math.max(20, Math.min(200, Math.round(opts.height ?? (kind === 'platform' ? 56 : 36)))),
      radius: 16,
    }),
    tag: opts.tag ?? (isPickup ? 'pickup' : kind),
  };
}

function finalizeEntityList(nodes: SceneEntityNode[], fallbackTitle: string): SceneEntityNode[] {
  const bounded = nodes.slice(0, MAX_IMPORT_ENTITIES);
  const hasPlayer = bounded.some((n) => n.kind === 'player');
  if (!hasPlayer) {
    if (bounded.length >= MAX_IMPORT_ENTITIES) bounded.pop();
    bounded.unshift(
      makeNode('player_bowo', `${fallbackTitle.slice(0, 18)} Hero`, 'player', 120, 270, {
        tag: 'player',
      })
    );
  }
  return bounded;
}

function computeStats(entities: SceneEntityNode[]): ImportedEngineStats {
  let players = 0;
  let enemies = 0;
  let platforms = 0;
  let pickups = 0;
  for (const e of entities) {
    if (e.kind === 'player') players++;
    else if (e.kind === 'enemy') enemies++;
    else if (e.kind === 'platform') platforms++;
    else if (
      e.tag === 'pickup' ||
      /(coin|shard|gem|potion|pickup|loot|item|chest|key|collect|star)/i.test(e.name)
    ) {
      pickups++;
    }
  }
  return { players, enemies, platforms, pickups, total: entities.length };
}

function inferStyleFromText(text: string): ArtStyleId {
  const lower = text.toLowerCase();
  if (/(cyber|neon|sci-fi|scifi|synth|laser|holo)/.test(lower)) return 'cyberpunk';
  if (/(gothic|dark|dungeon|shadow|crypt|horror)/.test(lower)) return 'dark';
  if (/(anime|cel|manga|jrpg|visual novel|renpy)/.test(lower)) return 'anime';
  if (/(clay|pastel|cozy|farm|village)/.test(lower)) return 'clay';
  if (/(lowpoly|low-poly|faceted|polygonal)/.test(lower)) return 'lowpoly';
  if (/(3d|unreal|unity|godot 3d|pbr|photoreal)/.test(lower)) return 'realistis';
  if (/(vector|flat|geometric)/.test(lower)) return 'vector';
  return 'pixel';
}

function buildSuccessResult(params: {
  engineId: SupportedExternalEngine;
  engineLabel: string;
  sourceFormat: string;
  title: string;
  genreId: string;
  preferredDimension: '2D' | '2.5D' | '3D';
  styleId: ArtStyleId;
  entities: SceneEntityNode[];
  warnings?: string[];
  snapshotOverride?: { level?: number; score?: number; hp?: number; shardsCollected?: number };
}): EngineImportResult {
  const finalEntities = finalizeEntityList(params.entities, params.title);
  const renderMode: RenderMode = params.preferredDimension === '3D' ? '3D' : params.preferredDimension;
  const doc = createProjectDocument({
    projectId: `imp_${params.engineId}_${Date.now().toString(36)}`,
    title: sanitizeTitle(params.title, `${params.engineLabel} Project`),
    genreId: params.genreId,
    styleId: params.styleId,
    renderMode,
    physicsMode: 'Arcade',
    perspectiveConnector:
      params.preferredDimension === '3D'
        ? 'third_person_3d'
        : params.preferredDimension === '2D'
          ? '2d_side'
          : '2_5d_parallax',
    targetTier: 'T1',
    entities: finalEntities,
    eventRules: [],
  });

  const stats = computeStats(finalEntities);
  const warnings = params.warnings ?? [];
  return {
    ok: true,
    engineId: params.engineId,
    engineLabel: params.engineLabel,
    sourceFormat: params.sourceFormat,
    preferredDimension: params.preferredDimension,
    projectDocument: doc,
    stats,
    warnings,
    conversionReport: buildConversionReport({ engineId: params.engineId, sourceFormat: params.sourceFormat, adapterNodes: params.entities, finalEntities }),
    summary: `${params.engineLabel} (${params.sourceFormat}) imported: "${doc.title}" · ${stats.total} entities (${stats.enemies} enemies, ${stats.platforms} platforms)`,
    ...(params.snapshotOverride ? { snapshotOverride: params.snapshotOverride } : {}),
  };
}

function parseGodotTscn(text: string, filename: string): EngineImportResult {
  const warnings: string[] = [];
  const is3D = /Node3D|CharacterBody3D|RigidBody3D|StaticBody3D|MeshInstance3D|Transform3D/.test(text);
  const entities: SceneEntityNode[] = [];
  let rootTitle = filename.replace(/\.[^.]+$/, '');

  const lines = text.split(/\r?\n/);
  let current: { name: string; type: string; parent: string; x: number; y: number; isFirst: boolean } | null = null;

  const flush = () => {
    if (!current) return;
    if (current.isFirst && !current.parent) {
      rootTitle = current.name || rootTitle;
    }
    const kind = current.isFirst && /root|level|world|main|scene/i.test(current.name)
      ? null
      : inferEntityKind(current.name, current.type);
    if (kind) {
      entities.push(
        makeNode(
          `godot_${entities.length + 1}`,
          current.name,
          kind,
          current.x,
          current.y,
          { tag: current.type || 'godot_node' }
        )
      );
    }
    current = null;
  };

  for (let lineIdx = 0; lineIdx < lines.length && lineIdx < MAX_IMPORT_SCAN_LINES && entities.length < MAX_IMPORT_ENTITIES; lineIdx++) {
    const line = lines[lineIdx]!.trim();
    if (line.startsWith('[node ')) {
      flush();
      if (entities.length >= MAX_IMPORT_ENTITIES) break;
      const nameM = line.match(/name="([^"]+)"/);
      const typeM = line.match(/type="([^"]+)"/);
      const parentM = line.match(/parent="([^"]*)"/);
      current = {
        name: nameM?.[1] || `Node_${entities.length + 1}`,
        type: typeM?.[1] || 'Node2D',
        parent: parentM?.[1] ?? '',
        x: 160 + ((entities.length * 130) % 660),
        y: 120 + ((entities.length * 85) % 300),
        isFirst: entities.length === 0 && !parentM,
      };
    } else if (line.startsWith('[')) {
      flush();
    } else if (current) {
      const v2 = line.match(/position\s*=\s*Vector2\(\s*([-0-9.]+)\s*,\s*([-0-9.]+)\s*\)/);
      if (v2) {
        current.x = Number(v2[1]);
        current.y = Number(v2[2]);
      }
      const v3 = line.match(/Transform3D\([^)]*?,\s*([-0-9.]+)\s*,\s*([-0-9.]+)\s*,\s*([-0-9.]+)\s*\)/);
      if (v3) {
        current.x = 480 + Number(v3[1]) * 24;
        current.y = 270 + Number(v3[3]) * 24;
      }
    }
  }
  flush();

  if (entities.length === 0) {
    warnings.push('No explicit child entity nodes found; generated starter hero & guard.');
    entities.push(makeNode('godot_guard', 'Godot Sentinel', 'enemy', 580, 270));
  }

  return buildSuccessResult({
    engineId: 'godot',
    engineLabel: 'Godot Engine',
    sourceFormat: '.tscn Scene',
    title: rootTitle,
    genreId: 'action-rpg',
    preferredDimension: is3D ? '3D' : '2.5D',
    styleId: inferStyleFromText(text + ' ' + filename),
    entities,
    warnings,
  });
}

function parseProjectGodot(text: string): EngineImportResult {
  const nameMatch = text.match(/config\/name\s*=\s*"([^"]+)"/);
  const mainScene = text.match(/run\/main_scene\s*=\s*"([^"]+)"/);
  const widthM = text.match(/window\/size\/viewport_width\s*=\s*(\d+)/);
  const rendererM = text.match(/rendering\/renderer\/rendering_method\s*=\s*"([^"]+)"/);
  const title = nameMatch?.[1] || 'Godot Project';
  const is3D = /forward_plus/i.test(rendererM?.[1] || '') || /3d/i.test(title);
  const warnings: string[] = [];
  if (mainScene?.[1]) {
    warnings.push(`Entry scene detected: ${mainScene[1]} (import its .tscn file to bring in full actors).`);
  }
  if (widthM?.[1]) {
    warnings.push(`Viewport configured at ${widthM[1]}px width — normalized to Mungil 960x540 logical space.`);
  }

  return buildSuccessResult({
    engineId: 'godot',
    engineLabel: 'Godot Engine',
    sourceFormat: 'project.godot',
    title,
    genreId: 'platformer',
    preferredDimension: is3D ? '3D' : '2.5D',
    styleId: inferStyleFromText(text),
    entities: [
      makeNode('godot_player', `${title.slice(0, 16)} Hero`, 'player', 120, 270),
      makeNode('godot_enemy_1', 'Godot Slime Scout', 'enemy', 560, 210, { preset: 'Bouncy' }),
      makeNode('godot_plat_1', 'Imported Floor', 'platform', 380, 320, { width: 180, height: 64 }),
    ],
    warnings,
  });
}

function parseUnityYaml(text: string, filename: string): EngineImportResult {
  const hasNonZeroZ = /m_LocalPosition:\s*\{x:[^}]*z:\s*(?!0(?:\.0+)?\})[-0-9.]+/.test(text);
  const is3D =
    (/MeshRenderer:|MeshFilter:|BoxCollider:|Rigidbody:|SphereCollider:/.test(text) || hasNonZeroZ) &&
    !/SpriteRenderer:|Collider2D/.test(text);
  const prodName = text.match(/productName:\s*(.+)/)?.[1]?.trim();
  const title = prodName || filename.replace(/\.[^.]+$/, '');

  // Split YAML documents (--- !u!type &fileId)
  const docs = text.split(/^--- /m);
  const gameObjects = new Map<string, { name: string }>();
  const transforms: Array<{ goId: string; x: number; y: number; z: number }> = [];

  for (let docIdx = 0; docIdx < docs.length && docIdx < MAX_IMPORT_SCAN_LINES; docIdx++) {
    const doc = docs[docIdx]!;
    const goMatch = doc.match(/^!u!1\s+&(\d+)/);
    if (goMatch) {
      if (gameObjects.size < MAX_IMPORT_ENTITIES * 4) {
        const mName = doc.match(/m_Name:\s*([^\r\n]+)/)?.[1]?.trim() || 'GameObject';
        gameObjects.set(goMatch[1]!, { name: mName });
      }
      continue;
    }
    const trMatch = doc.match(/^!u!(?:4|224)\s+&\d+/);
    if (trMatch && transforms.length < MAX_IMPORT_ENTITIES * 4) {
      const goRef = doc.match(/m_GameObject:\s*\{fileID:\s*(\d+)/)?.[1];
      const posM = doc.match(/m_LocalPosition:\s*\{x:\s*([-0-9.eE]+),\s*y:\s*([-0-9.eE]+),\s*z:\s*([-0-9.eE]+)\}/);
      if (goRef && posM) {
        transforms.push({
          goId: goRef,
          x: Number(posM[1]),
          y: Number(posM[2]),
          z: Number(posM[3]),
        });
      }
    }
  }

  const entities: SceneEntityNode[] = [];
  const usedGo = new Set<string>();
  for (const tr of transforms) {
    if (entities.length >= MAX_IMPORT_ENTITIES) break;
    const go = gameObjects.get(tr.goId);
    if (!go) continue;
    if (/main camera|directional light|eventSystem|canvas/i.test(go.name)) continue;
    usedGo.add(tr.goId);
    const kind = inferEntityKind(go.name);
    const px = 480 + tr.x * 36;
    const py = is3D ? 270 + tr.z * 36 : 270 - tr.y * 36;
    entities.push(makeNode(`unity_${tr.goId}`, go.name, kind, px, py, { tag: 'unity_go' }));
  }

  for (const [id, go] of gameObjects) {
    if (entities.length >= MAX_IMPORT_ENTITIES) break;
    if (usedGo.has(id) || /main camera|directional light|eventSystem|canvas/i.test(go.name)) continue;
    const idx = entities.length;
    entities.push(
      makeNode(`unity_${id}`, go.name, inferEntityKind(go.name), 220 + ((idx * 130) % 580), 150 + ((idx * 90) % 240))
    );
  }

  return buildSuccessResult({
    engineId: 'unity',
    engineLabel: 'Unity Engine',
    sourceFormat: filename.toLowerCase().endsWith('.prefab') ? '.prefab' : '.unity Scene',
    title,
    genreId: 'action-rpg',
    preferredDimension: is3D ? '3D' : '2.5D',
    styleId: inferStyleFromText(text + ' ' + title),
    entities,
  });
}

function parseUnrealT3d(text: string, filename: string): EngineImportResult {
  const entities: SceneEntityNode[] = [];
  const actorBlocks = text.split(/Begin Actor\s+/i).slice(1);
  for (let i = 0; i < actorBlocks.length && entities.length < MAX_IMPORT_ENTITIES; i++) {
    const blk = actorBlocks[i]!;
    const cls = blk.match(/Class=([^\s]+)/)?.[1] || 'Actor';
    const name = blk.match(/Name=([^\s]+)/)?.[1] || cls;
    if (/SkyLight|DirectionalLight|ExponentialHeightFog|PlayerStart/i.test(cls) && !/PlayerStart/i.test(cls)) continue;
    const loc = blk.match(/RelativeLocation=\(X=([-0-9.]+),\s*Y=([-0-9.]+),\s*Z=([-0-9.]+)\)/);
    const ux = loc ? Number(loc[1]) / 10 : (i * 120) % 600;
    const uy = loc ? Number(loc[2]) / 10 : (i * 75) % 280;
    const kind = /PlayerStart/i.test(cls) ? 'player' : inferEntityKind(name, cls);
    entities.push(makeNode(`ue_${i + 1}`, name, kind, 480 + ux, 270 + uy, { tag: cls }));
  }

  return buildSuccessResult({
    engineId: 'unreal',
    engineLabel: 'Unreal Engine',
    sourceFormat: '.t3d Level',
    title: filename.replace(/\.[^.]+$/, ''),
    genreId: 'sandbox-3d',
    preferredDimension: '3D',
    styleId: 'realistis',
    entities,
    warnings: ['Unreal meshes/actors mapped to Itel A70 lightweight 3D entity budget.'],
  });
}

function parseTiledTmx(xml: string, filename: string): EngineImportResult {
  const entities: SceneEntityNode[] = [];
  const mapM = xml.match(/<map[^>]*width="(\d+)"[^>]*height="(\d+)"[^>]*tilewidth="(\d+)"[^>]*tileheight="(\d+)"/i);
  const mapPxW = mapM ? Math.max(1, Number(mapM[1]) * Number(mapM[3])) : 960;
  const mapPxH = mapM ? Math.max(1, Number(mapM[2]) * Number(mapM[4])) : 540;

  const objMatches = xml.matchAll(/<object\b([^>]*)\/?>/gi);
  let idx = 0;
  for (const m of objMatches) {
    if (entities.length >= MAX_IMPORT_ENTITIES) break;
    const attrs = m[1] || '';
    const name = attrs.match(/\bname="([^"]+)"/i)?.[1] || `Object_${idx + 1}`;
    const type = attrs.match(/\b(?:type|class)="([^"]+)"/i)?.[1] || '';
    const ox = Number(attrs.match(/\bx="([-0-9.]+)"/i)?.[1] || 180);
    const oy = Number(attrs.match(/\by="([-0-9.]+)"/i)?.[1] || 240);
    const ow = Number(attrs.match(/\bwidth="([0-9.]+)"/i)?.[1] || 36);
    const oh = Number(attrs.match(/\bheight="([0-9.]+)"/i)?.[1] || 36);

    entities.push(
      makeNode(
        `tmx_${idx + 1}`,
        name,
        inferEntityKind(name, type),
        (ox / mapPxW) * LOGICAL_W,
        (oy / mapPxH) * LOGICAL_H,
        { width: ow, height: oh, tag: type || 'tiled_object' }
      )
    );
    idx++;
  }

  return buildSuccessResult({
    engineId: 'tiled',
    engineLabel: 'Tiled Map Editor',
    sourceFormat: '.tmx XML',
    title: filename.replace(/\.[^.]+$/, ''),
    genreId: 'rpg',
    preferredDimension: '2D',
    styleId: inferStyleFromText(xml),
    entities,
  });
}

function parseRenpyScript(text: string, filename: string): EngineImportResult {
  const entities: SceneEntityNode[] = [];
  const chars = text.matchAll(/define\s+([a-zA-Z0-9_]+)\s*=\s*Character\(\s*["']([^"']+)["']/g);
  let idx = 0;
  for (const m of chars) {
    if (entities.length >= MAX_IMPORT_ENTITIES) break;
    const kind: SceneEntityNode['kind'] = idx === 0 ? 'player' : 'prop';
    entities.push(makeNode(`renpy_${m[1]}`, m[2]!, kind, 140 + idx * 180, 260, { tag: 'dialogue_actor' }));
    idx++;
  }
  return buildSuccessResult({
    engineId: 'renpy',
    engineLabel: "Ren'Py Engine",
    sourceFormat: '.rpy Script',
    title: filename.replace(/\.[^.]+$/, ''),
    genreId: 'narrative-rpg',
    preferredDimension: '2D',
    styleId: 'anime',
    entities,
  });
}

function parseLove2dLua(text: string, filename: string): EngineImportResult {
  const title = text.match(/t\.(?:window\.)?title\s*=\s*["']([^"']+)["']/)?.[1] || filename.replace(/\.[^.]+$/, '');
  const w = Number(text.match(/t\.window\.width\s*=\s*(\d+)/)?.[1] || 960);
  const h = Number(text.match(/t\.window\.height\s*=\s*(\d+)/)?.[1] || 540);
  return buildSuccessResult({
    engineId: 'love2d',
    engineLabel: 'LÖVE2D',
    sourceFormat: filename,
    title,
    genreId: 'arcade',
    preferredDimension: '2D',
    styleId: inferStyleFromText(text),
    entities: [
      makeNode('love_player', `${title.slice(0, 14)} Hero`, 'player', 120, 270),
      makeNode('love_enemy', 'Lua Sentinel', 'enemy', 600, 270),
    ],
    warnings: [`LÖVE2D window ${w}x${h} adapted cleanly to responsive Mungil 960x540 playfield.`],
  });
}

function parsePico8Cart(text: string, filename: string): EngineImportResult {
  const titleMatch = text.match(/--\s*([^\r\n]+)/);
  const title = titleMatch?.[1]?.trim() || filename.replace(/\.[^.]+$/, '');
  const hasGfx = /__gfx__/.test(text);
  const hasMap = /__map__/.test(text);
  const hasSfx = /__sfx__/.test(text);
  return buildSuccessResult({
    engineId: 'pico8',
    engineLabel: 'PICO-8 Fantasy Console',
    sourceFormat: '.p8 Cart',
    title,
    genreId: 'arcade',
    preferredDimension: '2D',
    styleId: 'retro',
    entities: [
      makeNode('p8_player', `${title.slice(0, 14)} Runner`, 'player', 140, 270, { tag: 'pico8_actor' }),
      makeNode('p8_enemy', 'Pixel Hazard', 'enemy', 560, 250, { tag: 'pico8_enemy' }),
      makeNode('p8_floor', '128x128 Cart Stage', 'platform', 480, 380, { width: 200, height: 48 }),
    ],
    warnings: [`PICO-8 cart sections detected (${[hasGfx && 'gfx', hasMap && 'map', hasSfx && 'sfx'].filter(Boolean).join(', ') || 'lua'}).`],
  });
}

function parseBitsyWorld(text: string, filename: string): EngineImportResult {
  const lines = text.split(/\r?\n/);
  const firstLine = lines[0]?.trim() || '';
  const title = firstLine && !firstLine.startsWith('#') && !firstLine.startsWith('!')
    ? firstLine
    : filename.replace(/\.[^.]+$/, '');
  const entities: SceneEntityNode[] = [];
  let currentName = '';
  for (let i = 0; i < lines.length && i < MAX_IMPORT_SCAN_LINES && entities.length < MAX_IMPORT_ENTITIES; i++) {
    const line = lines[i]!.trim();
    const sprM = line.match(/^SPR\s+([A-Za-z0-9_]+)/);
    if (sprM) {
      currentName = sprM[1]!;
      continue;
    }
    const nameM = line.match(/^NAME\s+(.+)/);
    if (nameM && currentName) {
      currentName = nameM[1]!.trim();
      continue;
    }
    const posM = line.match(/^POS\s+(\d+)\s+(\d+)/);
    if (posM && currentName) {
      const gx = Number(posM[1]);
      const gy = Number(posM[2]);
      const isAvatar = currentName.toUpperCase() === 'A' || /avatar|player/i.test(currentName);
      entities.push(makeNode(
        `bitsy_${entities.length + 1}`,
        isAvatar ? 'Bitsy Avatar' : currentName,
        isAvatar ? 'player' : inferEntityKind(currentName),
        (gx / 16) * LOGICAL_W,
        (gy / 16) * LOGICAL_H,
        { tag: 'bitsy_sprite' }
      ));
      currentName = '';
    }
  }
  return buildSuccessResult({
    engineId: 'bitsy',
    engineLabel: 'Bitsy Game Maker',
    sourceFormat: '.bitsy World',
    title,
    genreId: 'narrative-rpg',
    preferredDimension: '2D',
    styleId: 'pixel',
    entities,
  });
}

function parseDefoldProject(text: string, filename: string): EngineImportResult {
  const title = text.match(/^title\s*=\s*(.+)$/m)?.[1]?.trim() || filename.replace(/\.[^.]+$/, '');
  const width = Number(text.match(/^width\s*=\s*(\d+)$/m)?.[1] || 960);
  const height = Number(text.match(/^height\s*=\s*(\d+)$/m)?.[1] || 540);
  const is3D = /render_order|3d|forward/i.test(text);
  return buildSuccessResult({
    engineId: 'defold',
    engineLabel: 'Defold Engine',
    sourceFormat: 'game.project',
    title,
    genreId: 'arcade',
    preferredDimension: is3D ? '3D' : '2.5D',
    styleId: inferStyleFromText(text),
    entities: [
      makeNode('defold_player', `${title.slice(0, 14)} Hero`, 'player', 140, 270),
      makeNode('defold_enemy', 'Defold Sentinel', 'enemy', 580, 240),
    ],
    warnings: [`Defold display ${width}x${height} mapped to responsive Mungil 960x540 stage.`],
  });
}

function parseTwineTwee(text: string, filename: string): EngineImportResult {
  const titleMatch = text.match(/::\s*StoryTitle\s*\r?\n+([^\r\n]+)/);
  const title = titleMatch?.[1]?.trim() || filename.replace(/\.[^.]+$/, '');
  const entities: SceneEntityNode[] = [];
  const passageMatches = text.matchAll(/^::\s*([^[\r\n{]+)/gm);
  let idx = 0;
  for (const m of passageMatches) {
    if (entities.length >= MAX_IMPORT_ENTITIES) break;
    const pName = m[1]!.trim();
    if (!pName || /^Story(?:Title|Data)$/i.test(pName)) continue;
    entities.push(makeNode(
      `twee_${idx + 1}`,
      pName,
      idx === 0 ? 'player' : 'trigger',
      140 + ((idx * 155) % 660),
      150 + ((idx * 95) % 240),
      { tag: 'twine_passage' }
    ));
    idx++;
  }
  return buildSuccessResult({
    engineId: 'twine',
    engineLabel: 'Twine / Twee',
    sourceFormat: '.twee Narrative',
    title,
    genreId: 'narrative-rpg',
    preferredDimension: '2D',
    styleId: 'anime',
    entities,
  });
}

function parseJsonProject(raw: Record<string, unknown>, filename: string): EngineImportResult {
  const lowerName = filename.toLowerCase();

  // 1. Mungil native MungilProjectDocument
  if (typeof raw.schemaVersion === 'string' && Array.isArray(raw.entities)) {
    const res = validateAndMigrateProjectDocument(raw);
    if (res.ok && res.doc) {
      const dim = res.doc.renderMode === '3D' ? '3D' : res.doc.renderMode === '2D' ? '2D' : '2.5D';
      return {
        ok: true,
        engineId: 'mungil',
        engineLabel: 'Mungil Engine',
        sourceFormat: 'MungilProjectDocument .json',
        preferredDimension: dim,
        projectDocument: res.doc,
        stats: computeStats(res.doc.entities),
        warnings: res.migrated ? ['Migrated project schema to v7.2.0.'] : [],
        summary: `Mungil Project "${res.doc.title}" loaded (${res.doc.entities.length} entities).`,
        conversionReport: buildConversionReport({
          engineId: 'mungil',
          sourceFormat: 'MungilProjectDocument .json',
          adapterNodes: res.doc.entities,
          finalEntities: res.doc.entities,
        }),
      };
    }
  }

  // 2. Mungil Quick Save Snapshot JSON
  if (typeof raw.level === 'number' || typeof raw.score === 'number') {
    const title = typeof raw.title === 'string' ? raw.title : 'Bowo Snapshot';
    return buildSuccessResult({
      engineId: 'mungil',
      engineLabel: 'Mungil Engine',
      sourceFormat: 'Save Snapshot .json',
      title,
      genreId: 'action-rpg',
      preferredDimension: '2.5D',
      styleId: (typeof raw.styleId === 'string' ? raw.styleId : 'pixel') as ArtStyleId,
      entities: [makeNode('player_bowo', 'Bowo (Hero)', 'player', 110, 270)],
      snapshotOverride: {
        level: typeof raw.level === 'number' ? raw.level : undefined,
        score: typeof raw.score === 'number' ? raw.score : undefined,
        hp: typeof raw.hp === 'number' ? raw.hp : undefined,
        shardsCollected: typeof raw.shardsCollected === 'number' ? raw.shardsCollected : undefined,
      },
    });
  }

  // 3. Unreal Engine .uproject JSON
  if (typeof raw.EngineAssociation === 'string' || Array.isArray(raw.Modules) || lowerName.endsWith('.uproject')) {
    const desc = typeof raw.Description === 'string' && raw.Description.trim() ? raw.Description : filename.replace(/\.[^.]+$/, '');
    const modules = Array.isArray(raw.Modules)
      ? (raw.Modules as Array<Record<string, unknown>>).map((m, idx) =>
          makeNode(`ue_mod_${idx}`, String(m.Name || `Module_${idx}`), idx === 0 ? 'player' : 'platform', 180 + idx * 170, 260)
        )
      : [];
    return buildSuccessResult({
      engineId: 'unreal',
      engineLabel: 'Unreal Engine',
      sourceFormat: '.uproject',
      title: desc,
      genreId: 'sandbox-3d',
      preferredDimension: '3D',
      styleId: 'realistis',
      entities: modules,
      warnings: [`EngineAssociation: ${String(raw.EngineAssociation || 'UE5')}`],
    });
  }

  // 4. Tiled Map Editor .tmj / JSON map
  if (Array.isArray(raw.layers) && typeof raw.tilewidth === 'number') {
    const mapPxW = Math.max(1, Number(raw.width || 30) * Number(raw.tilewidth || 32));
    const mapPxH = Math.max(1, Number(raw.height || 17) * Number(raw.tileheight || 32));
    const entities: SceneEntityNode[] = [];
    for (const layer of raw.layers as Array<Record<string, unknown>>) {
      if (!Array.isArray(layer.objects)) continue;
      for (const obj of layer.objects as Array<Record<string, unknown>>) {
        const name = String(obj.name || obj.type || `TileObj_${entities.length + 1}`);
        const type = String(obj.type || obj.class || '');
        entities.push(
          makeNode(
            `tmj_${entities.length + 1}`,
            name,
            inferEntityKind(name, type),
            (Number(obj.x || 150) / mapPxW) * LOGICAL_W,
            (Number(obj.y || 240) / mapPxH) * LOGICAL_H,
            {
              width: Number(obj.width || 40),
              height: Number(obj.height || 40),
              tag: type || 'tiled_object',
            }
          )
        );
      }
    }
    return buildSuccessResult({
      engineId: 'tiled',
      engineLabel: 'Tiled Map Editor',
      sourceFormat: '.tmj JSON',
      title: filename.replace(/\.[^.]+$/, ''),
      genreId: 'rpg',
      preferredDimension: '2D',
      styleId: 'pixel',
      entities,
    });
  }

  // 5. RPG Maker MV/MZ System.json or Map*.json
  if (typeof raw.gameTitle === 'string' || Array.isArray(raw.events)) {
    const title =
      typeof raw.gameTitle === 'string'
        ? raw.gameTitle
        : typeof raw.displayName === 'string' && raw.displayName.trim()
          ? raw.displayName
          : filename.replace(/\.[^.]+$/, '');
    const entities: SceneEntityNode[] = [];
    if (Array.isArray(raw.events)) {
      const mapW = Math.max(1, Number(raw.width || 17));
      const mapH = Math.max(1, Number(raw.height || 13));
      for (const ev of raw.events as Array<Record<string, unknown> | null>) {
        if (!ev || typeof ev !== 'object') continue;
        const name = String(ev.name || `Event_${ev.id || entities.length + 1}`);
        entities.push(
          makeNode(
            `rm_${ev.id ?? entities.length + 1}`,
            name,
            inferEntityKind(name),
            (Number(ev.x || 4) / mapW) * LOGICAL_W,
            (Number(ev.y || 6) / mapH) * LOGICAL_H,
            { tag: 'rpgmaker_event' }
          )
        );
      }
    }
    return buildSuccessResult({
      engineId: 'rpgmaker',
      engineLabel: 'RPG Maker MV/MZ',
      sourceFormat: typeof raw.gameTitle === 'string' ? 'System.json' : 'Map.json',
      title,
      genreId: 'rpg',
      preferredDimension: '2D',
      styleId: 'pixel',
      entities,
    });
  }

  // 6. GDevelop 5 game.json
  if (raw.properties && typeof raw.properties === 'object' && Array.isArray(raw.layouts)) {
    const props = raw.properties as Record<string, unknown>;
    const title = String(props.name || 'GDevelop Game');
    const entities: SceneEntityNode[] = [];
    const layouts = raw.layouts as Array<Record<string, unknown>>;
    const firstLayout = layouts[0];
    if (firstLayout && Array.isArray(firstLayout.instances)) {
      for (const inst of firstLayout.instances as Array<Record<string, unknown>>) {
        const name = String(inst.name || `GD_${entities.length + 1}`);
        entities.push(
          makeNode(
            `gd_${entities.length + 1}`,
            name,
            inferEntityKind(name),
            Number(inst.x || 220),
            Number(inst.y || 240),
            { tag: 'gdevelop_instance' }
          )
        );
      }
    }
    return buildSuccessResult({
      engineId: 'gdevelop',
      engineLabel: 'GDevelop 5',
      sourceFormat: 'game.json',
      title,
      genreId: 'platformer',
      preferredDimension: '2D',
      styleId: 'vector',
      entities,
    });
  }

  // 7. Construct 3 (.c3proj / project.json)
  if (
    lowerName.endsWith('.c3proj') ||
    Array.isArray(raw.objectTypes) ||
    (raw.objectTypes && typeof raw.objectTypes === 'object') ||
    raw.firstLayout !== undefined
  ) {
    const title = typeof raw.name === 'string' ? raw.name : filename.replace(/\.[^.]+$/, '');
    const entities: SceneEntityNode[] = [];
    const otSource = Array.isArray(raw.objectTypes)
      ? raw.objectTypes
      : raw.objectTypes && typeof raw.objectTypes === 'object' && Array.isArray((raw.objectTypes as { items?: unknown }).items)
        ? ((raw.objectTypes as { items: unknown[] }).items)
        : [];
    otSource.forEach((ot, idx) => {
      const name =
        typeof ot === 'string'
          ? ot
          : String((ot as Record<string, unknown>).name || `C3Object_${idx + 1}`);
      const pluginId =
        typeof ot === 'object' && ot !== null
          ? String((ot as Record<string, unknown>)['plugin-id'] || '')
          : '';
      entities.push(
        makeNode(
          `c3_${idx + 1}`,
          name,
          inferEntityKind(name, pluginId),
          150 + ((idx * 145) % 660),
          130 + ((idx * 95) % 280),
          { tag: 'construct3' }
        )
      );
    });
    return buildSuccessResult({
      engineId: 'construct3',
      engineLabel: 'Construct 3',
      sourceFormat: '.c3proj',
      title,
      genreId: 'arcade',
      preferredDimension: '2D',
      styleId: 'vector',
      entities,
    });
  }

  // 8. Phaser 3 Config/Scene JSON
  if (raw.physics !== undefined || raw.scene !== undefined || raw.renderer !== undefined) {
    const title = typeof raw.title === 'string' ? raw.title : filename.replace(/\.[^.]+$/, '');
    const entities: SceneEntityNode[] = [];
    if (Array.isArray(raw.entities)) {
      (raw.entities as Array<Record<string, unknown>>).forEach((ent, idx) => {
        const name = String(ent.name || `PhaserObj_${idx + 1}`);
        entities.push(
          makeNode(`phaser_${idx + 1}`, name, inferEntityKind(name, String(ent.type || '')), Number(ent.x || 240 + idx * 120), Number(ent.y || 260))
        );
      });
    }
    return buildSuccessResult({
      engineId: 'phaser',
      engineLabel: 'Phaser 3',
      sourceFormat: 'Phaser JSON',
      title,
      genreId: 'arcade',
      preferredDimension: '2D',
      styleId: 'pixel',
      entities,
    });
  }

  // 9. GameMaker .yyp Project JSON
  if (lowerName.endsWith('.yyp') || (Array.isArray(raw.resources) && Array.isArray(raw.RoomOrderNodes))) {
    const title = typeof raw.name === 'string' && raw.name.trim() ? raw.name : filename.replace(/\.[^.]+$/, '');
    const entities: SceneEntityNode[] = [];
    const resources = Array.isArray(raw.resources) ? (raw.resources as Array<Record<string, unknown>>) : [];
    for (let i = 0; i < resources.length && entities.length < MAX_IMPORT_ENTITIES; i++) {
      const entry = resources[i];
      const idObj = entry && typeof entry.id === 'object' && entry.id !== null ? (entry.id as Record<string, unknown>) : null;
      const name = String(idObj?.name || `GMObj_${i + 1}`);
      entities.push(makeNode(
        `gm_${i + 1}`,
        name,
        inferEntityKind(name),
        150 + ((entities.length * 145) % 660),
        140 + ((entities.length * 90) % 260),
        { tag: 'gamemaker_resource' }
      ));
    }
    return buildSuccessResult({
      engineId: 'gamemaker',
      engineLabel: 'GameMaker',
      sourceFormat: '.yyp Project',
      title,
      genreId: 'arcade',
      preferredDimension: '2D',
      styleId: 'pixel',
      entities,
    });
  }

  return {
    ok: false,
    error: 'UNRECOGNIZED_JSON_PROJECT_SCHEMA',
  };
}

function isZipMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

async function parseMungilZipBundle(bytes: Uint8Array, _filename: string): Promise<EngineImportResult> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 22 || bytes.byteLength > MAX_PROJECT_ARCHIVE_IMPORT_BYTES) {
    return { ok: false, error: 'ARCHIVE_SIZE_OUT_OF_RANGE' };
  }

  let entries: ZipAssetFile[];
  try {
    entries = await parseZipArchive(bytes, {
      maxArchiveBytes: MAX_PROJECT_ARCHIVE_IMPORT_BYTES,
      maxEntries: 256,
      maxSingleEntryBytes: ZIP_IMPORT_LIMITS.maxSingleEntryBytes,
      maxTotalBytes: ZIP_IMPORT_LIMITS.maxTotalBytes,
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'ZIP_ARCHIVE_PARSE_FAILED' };
  }

  const byPath = new Map<string, ZipAssetFile>();
  for (const entry of entries) {
    if (byPath.has(entry.path)) {
      return { ok: false, error: 'ARCHIVE_DUPLICATE_ASSET_ENTRY' };
    }
    byPath.set(entry.path, entry);
  }

  const manifestEntry = byPath.get('manifest.json');
  const projectEntry = byPath.get('project.json');
  if (!manifestEntry || !projectEntry) {
    return { ok: false, error: 'ARCHIVE_MISSING_REQUIRED_FILES' };
  }

  const utf8 = new TextDecoder('utf-8', { fatal: true });
  let rawManifest: unknown;
  try {
    rawManifest = JSON.parse(utf8.decode(manifestEntry.bytes)) as unknown;
  } catch {
    return { ok: false, error: 'ARCHIVE_INVALID_MANIFEST_JSON' };
  }
  if (!rawManifest || typeof rawManifest !== 'object' || Array.isArray(rawManifest) || hasUnsafePlainKeys(rawManifest)) {
    return { ok: false, error: 'ARCHIVE_UNSAFE_MANIFEST_KEYS' };
  }

  const manifestObj = stripUnsafeKeysDeep(rawManifest as Record<string, unknown>) as Partial<ProjectArchiveManifest>;
  if (manifestObj.format !== MUNGIL_PROJECT_ARCHIVE_FORMAT) {
    return { ok: false, error: 'ARCHIVE_UNSUPPORTED_FORMAT' };
  }
  if (
    manifestObj.projectFile !== 'project.json' ||
    typeof manifestObj.projectChecksum !== 'string' ||
    !manifestObj.projectChecksum ||
    !Array.isArray(manifestObj.assets) ||
    !Number.isSafeInteger(manifestObj.assetCount) ||
    manifestObj.assetCount !== manifestObj.assets.length ||
    !Number.isSafeInteger(manifestObj.totalAssetBytes) ||
    (manifestObj.totalAssetBytes as number) < 0
  ) {
    return { ok: false, error: 'ARCHIVE_INVALID_MANIFEST' };
  }

  let rawProject: unknown;
  try {
    rawProject = JSON.parse(utf8.decode(projectEntry.bytes)) as unknown;
  } catch {
    return { ok: false, error: 'ARCHIVE_INVALID_PROJECT_JSON' };
  }
  if (!rawProject || typeof rawProject !== 'object' || Array.isArray(rawProject) || hasUnsafePlainKeys(rawProject)) {
    return { ok: false, error: 'ARCHIVE_UNSAFE_PROJECT_KEYS' };
  }

  const validated = validateAndMigrateProjectDocument(rawProject);
  if (!validated.ok || !validated.doc) {
    return { ok: false, error: validated.error ?? 'ARCHIVE_INVALID_PROJECT_DOCUMENT' };
  }
  if (manifestObj.projectChecksum !== validated.doc.checksum) {
    return { ok: false, error: 'ARCHIVE_CHECKSUM_MISMATCH' };
  }
  if (typeof manifestObj.projectId === 'string' && manifestObj.projectId !== validated.doc.projectId) {
    return { ok: false, error: 'ARCHIVE_PROJECT_ID_MISMATCH' };
  }

  const importedAssets: ImportedArchiveAsset[] = [];
  const normalizedManifestAssets: ProjectArchiveAssetManifestEntry[] = [];
  const matchedPaths = new Set<string>(['manifest.json', 'project.json']);
  let sumAssetBytes = 0;

  for (const rawAsset of manifestObj.assets as unknown[]) {
    if (!rawAsset || typeof rawAsset !== 'object' || Array.isArray(rawAsset) || hasUnsafePlainKeys(rawAsset)) {
      return { ok: false, error: 'ARCHIVE_INVALID_MANIFEST_ASSET' };
    }
    const assetEntry = rawAsset as Partial<ProjectArchiveAssetManifestEntry>;
    if (
      typeof assetEntry.path !== 'string' ||
      typeof assetEntry.crc32 !== 'string' ||
      !/^[0-9a-f]{8}$/i.test(assetEntry.crc32) ||
      !Number.isSafeInteger(assetEntry.bytes) ||
      (assetEntry.bytes as number) <= 0
    ) {
      return { ok: false, error: 'ARCHIVE_INVALID_MANIFEST_ASSET' };
    }

    let normalizedPath: string;
    try {
      normalizedPath = normalizeArchiveAssetPath(assetEntry.path);
    } catch {
      return { ok: false, error: 'ARCHIVE_INVALID_ASSET_PATH' };
    }
    if (assetEntry.path !== normalizedPath) {
      return { ok: false, error: 'ARCHIVE_NONCANONICAL_ASSET_PATH' };
    }
    if (matchedPaths.has(normalizedPath)) {
      return { ok: false, error: 'ARCHIVE_DUPLICATE_ASSET_ENTRY' };
    }

    const zipAsset = byPath.get(normalizedPath);
    if (!zipAsset) {
      return { ok: false, error: 'ARCHIVE_MISSING_ASSET_ENTRY' };
    }
    if (zipAsset.bytes.byteLength !== assetEntry.bytes) {
      return { ok: false, error: 'ARCHIVE_ASSET_SIZE_MISMATCH' };
    }

    const actualCrcHex = crc32(zipAsset.bytes).toString(16).padStart(8, '0');
    if (actualCrcHex !== assetEntry.crc32.toLowerCase()) {
      return { ok: false, error: 'ARCHIVE_ASSET_CRC_MISMATCH' };
    }

    matchedPaths.add(normalizedPath);
    sumAssetBytes += zipAsset.bytes.byteLength;
    const mime =
      typeof assetEntry.mime === 'string' && assetEntry.mime.trim().length > 0
        ? assetEntry.mime.trim().slice(0, 128)
        : 'application/octet-stream';
    const category =
      typeof assetEntry.category === 'string' && assetEntry.category.trim().length > 0
        ? assetEntry.category.trim().slice(0, 32)
        : 'Other';

    importedAssets.push({
      path: normalizedPath,
      mime,
      category,
      bytes: zipAsset.bytes,
      crc32: actualCrcHex,
    });
    normalizedManifestAssets.push({
      path: normalizedPath,
      mime,
      category,
      bytes: zipAsset.bytes.byteLength,
      crc32: actualCrcHex,
    });
  }

  if (sumAssetBytes !== manifestObj.totalAssetBytes) {
    return { ok: false, error: 'ARCHIVE_TOTAL_BYTES_MISMATCH' };
  }
  if (matchedPaths.size !== byPath.size) {
    return { ok: false, error: 'ARCHIVE_UNDECLARED_ZIP_ENTRY' };
  }

  const doc = validated.doc;
  const dim = doc.renderMode === '3D' ? '3D' : doc.renderMode === '2D' ? '2D' : '2.5D';
  const warnings: string[] = [];
  if (validated.migrated) warnings.push('Migrated project schema to v7.2.0.');
  const skippedList = Array.isArray(manifestObj.skippedAssets)
    ? manifestObj.skippedAssets
        .filter((item): item is { path: string; reason: string; size?: number } =>
          Boolean(item && typeof item === 'object' && typeof item.path === 'string' && typeof item.reason === 'string')
        )
        .slice(0, 64)
    : [];
  if (skippedList.length > 0) {
    warnings.push(`Source archive recorded ${skippedList.length} skipped asset(s) during export.`);
  }

  const cleanManifest: ProjectArchiveManifest = {
    format: MUNGIL_PROJECT_ARCHIVE_FORMAT,
    schemaVersion: typeof manifestObj.schemaVersion === 'string' ? manifestObj.schemaVersion : doc.schemaVersion,
    projectId: doc.projectId,
    title: doc.title,
    exportedAt: typeof manifestObj.exportedAt === 'string' ? manifestObj.exportedAt : '',
    projectChecksum: doc.checksum,
    projectFile: 'project.json',
    assetCount: importedAssets.length,
    totalAssetBytes: sumAssetBytes,
    assets: normalizedManifestAssets,
    skippedAssets: skippedList,
  };

  return {
    ok: true,
    engineId: 'mungil',
    engineLabel: 'Mungil Engine',
    sourceFormat: '.mungil-bundle.zip Archive',
    preferredDimension: dim,
    projectDocument: doc,
    stats: computeStats(doc.entities),
    warnings,
    summary: `Mungil Bundle "${doc.title}" loaded (${doc.entities.length} entities, ${importedAssets.length} verified assets).`,
    conversionReport: buildConversionReport({
      engineId: 'mungil',
      sourceFormat: '.mungil-bundle.zip Archive',
      adapterNodes: doc.entities,
      finalEntities: doc.entities,
    }),
    importedArchiveAssets: importedAssets,
    archiveManifest: cleanManifest,
  };
}

export function importExternalEngineProjectBytes(
  bytes: Uint8Array,
  filename: string
): EngineImportResult {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 4 || bytes.byteLength > MAX_PROJECT_IMPORT_BYTES) {
    return { ok: false, error: 'PROJECT_FILE_SIZE_OUT_OF_RANGE' };
  }
  const lower = filename.toLowerCase();
  if (isZipMagicBytes(bytes) || lower.endsWith('.zip')) {
    return { ok: false, error: 'USE_ASYNC_ZIP_ARCHIVE_IMPORTER' };
  }
  if (isZipMagicBytes(bytes) || lower.endsWith('.zip')) {
    return { ok: false, error: 'USE_ASYNC_ZIP_ARCHIVE_IMPORTER' };
  }

  // Binary MPAK7 Packet
  if (lower.endsWith('.mpak7')) {
    const decodedPacket = Mpak7BinaryAssetCache.decodePacket(bytes);
    if (!decodedPacket.valid) {
      return { ok: false, error: 'INVALID_MPAK7_HEADER' };
    }
    const rawJsonBytes = rleDecode(decodedPacket.payload);
    if (!rawJsonBytes) {
      return { ok: false, error: 'INVALID_MPAK7_RLE_STREAM' };
    }
    try {
      const parsedRaw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(rawJsonBytes)) as unknown;
      if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
        return { ok: false, error: 'CORRUPT_MPAK7_BLUEPRINT_JSON' };
      }
      const parsed = stripUnsafeKeysDeep(parsedRaw as Record<string, unknown>);
      const nodes = Array.isArray(parsed.entities) ? (parsed.entities as SceneEntityNode[]).slice(0, MAX_IMPORT_ENTITIES) : [];
      return buildSuccessResult({
        engineId: 'mungil',
        engineLabel: 'Mungil Engine',
        sourceFormat: 'RLE .mpak7 Bundle',
        title: typeof parsed.title === 'string' ? parsed.title : 'MPAK7 Project',
        genreId: 'action-rpg',
        preferredDimension: '2.5D',
        styleId: 'pixel',
        entities: nodes,
        snapshotOverride: {
          level: typeof parsed.level === 'number' ? parsed.level : undefined,
          score: typeof parsed.score === 'number' ? parsed.score : undefined,
        },
      });
    } catch {
      return { ok: false, error: 'CORRUPT_MPAK7_BLUEPRINT_JSON' };
    }
  }

  let text = '';
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, error: 'PROJECT_FILE_NOT_UTF8_TEXT' };
  }

  if (lower.endsWith('.tscn') || /\[gd_scene\b/.test(text)) {
    return parseGodotTscn(text, filename);
  }
  if (lower.endsWith('.godot') || /config_version=\d/.test(text)) {
    return parseProjectGodot(text);
  }
  if (lower.endsWith('.unity') || lower.endsWith('.prefab') || lower.endsWith('.asset') || /%YAML 1\.1/.test(text)) {
    return parseUnityYaml(text, filename);
  }
  if (lower.endsWith('.t3d') || /Begin Actor\s+/i.test(text)) {
    return parseUnrealT3d(text, filename);
  }
  if (lower.endsWith('.tmx') || /<map\b[^>]*tilewidth=/i.test(text)) {
    return parseTiledTmx(text, filename);
  }
  if (lower.endsWith('.rpy') || /define\s+\w+\s*=\s*Character\(/.test(text)) {
    return parseRenpyScript(text, filename);
  }
  if (lower.endsWith('.lua') || /function\s+love\.conf/.test(text)) {
    return parseLove2dLua(text, filename);
  }
  if (lower.endsWith('.p8') || /pico-8\s+cartridge/i.test(text)) {
    return parsePico8Cart(text, filename);
  }
  if (lower.endsWith('.bitsy') || (/#\s*BITSY VERSION/i.test(text) && /\n(?:ROOM|SPR)\s+/.test(text))) {
    return parseBitsyWorld(text, filename);
  }
  if (lower.endsWith('game.project') || (/^\[project\]/m.test(text) && /^\[display\]/m.test(text))) {
    return parseDefoldProject(text, filename);
  }
  if (lower.endsWith('.twee') || lower.endsWith('.tw') || /^::\s*Story(?:Title|Data)/m.test(text)) {
    return parseTwineTwee(text, filename);
  }

  // JSON-backed formats (Mungil, Unreal .uproject, RPG Maker, GDevelop, Construct 3, Tiled .tmj, Phaser)
  try {
    const parsedRaw = JSON.parse(text) as unknown;
    if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
      return { ok: false, error: 'INVALID_JSON_PROJECT_ROOT' };
    }
    const sanitized = stripUnsafeKeysDeep(parsedRaw as Record<string, unknown>);
    return parseJsonProject(sanitized, filename);
  } catch {
    return { ok: false, error: 'UNSUPPORTED_OR_MALFORMED_ENGINE_PROJECT' };
  }
}

export async function importExternalEngineProjectBytesAsync(
  bytes: Uint8Array,
  filename: string
): Promise<EngineImportResult> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 4) {
    return { ok: false, error: 'PROJECT_FILE_SIZE_OUT_OF_RANGE' };
  }
  const lower = filename.toLowerCase();
  if (isZipMagicBytes(bytes) || lower.endsWith('.zip')) {
    return parseMungilZipBundle(bytes, filename);
  }
  return importExternalEngineProjectBytes(bytes, filename);
}

export async function importExternalEngineProjectFile(file: File): Promise<EngineImportResult> {
  const isZipName = file.name.toLowerCase().endsWith('.zip');
  const maxBytes = isZipName ? MAX_PROJECT_ARCHIVE_IMPORT_BYTES : MAX_PROJECT_IMPORT_BYTES;
  if (file.size > maxBytes) {
    return { ok: false, error: isZipName ? 'ARCHIVE_SIZE_OUT_OF_RANGE' : 'PROJECT_FILE_EXCEEDS_8MB_LIMIT' };
  }
  try {
    const buf = await file.arrayBuffer();
    return await importExternalEngineProjectBytesAsync(new Uint8Array(buf), file.name);
  } catch {
    return { ok: false, error: 'PROJECT_FILE_READ_FAILED' };
  }
}

export const SAMPLE_ENGINE_PROJECT_TEMPLATES: ReadonlyArray<{
  id: string;
  label: string;
  engineBadge: string;
  filename: string;
  content: string;
}> = [
  {
    id: 'sample_godot_tscn',
    label: 'Godot 4 Action Scene (.tscn)',
    engineBadge: 'Godot',
    filename: 'NeonTempleLevel.tscn',
    content: `[gd_scene load_steps=3 format=3]
[node name="NeonTempleLevel" type="Node2D"]
[node name="PlayerHero" type="CharacterBody2D" parent="."]
position = Vector2(140, 270)
[node name="CyberSlime" type="CharacterBody2D" parent="."]
position = Vector2(540, 210)
[node name="SentinelBoss" type="CharacterBody2D" parent="."]
position = Vector2(740, 320)
[node name="IceBridgePlatform" type="StaticBody2D" parent="."]
position = Vector2(440, 260)
`,
  },
  {
    id: 'sample_unity_scene',
    label: 'Unity 3D Sanctum Scene (.unity)',
    engineBadge: 'Unity',
    filename: 'SanctumKeep.unity',
    content: `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &101
GameObject:
  m_Name: PaladinPlayer
--- !u!4 &102
Transform:
  m_GameObject: {fileID: 101}
  m_LocalPosition: {x: -6, y: 0, z: 1}
--- !u!1 &201
GameObject:
  m_Name: HeavyStoneWardenBoss
--- !u!4 &202
Transform:
  m_GameObject: {fileID: 201}
  m_LocalPosition: {x: 5, y: 0, z: -2}
--- !u!1 &301
GameObject:
  m_Name: IceBridgePlatform
--- !u!4 &302
Transform:
  m_GameObject: {fileID: 301}
  m_LocalPosition: {x: 0, y: 0, z: 0}
`,
  },
  {
    id: 'sample_tiled_tmj',
    label: 'Tiled RPG Courtyard (.tmj)',
    engineBadge: 'Tiled',
    filename: 'VillageCourtyard.tmj',
    content: JSON.stringify(
      {
        width: 30,
        height: 17,
        tilewidth: 32,
        tileheight: 32,
        layers: [
          {
            name: 'Entities',
            type: 'objectgroup',
            objects: [
              { name: 'HeroSpawn', type: 'player', x: 120, y: 270, width: 32, height: 40 },
              { name: 'ForestSlime', type: 'enemy', x: 520, y: 180, width: 32, height: 32 },
              { name: 'ShadowKnight', type: 'enemy', x: 680, y: 340, width: 36, height: 42 },
              { name: 'IceCourtyard', type: 'platform', x: 380, y: 240, width: 170, height: 80 },
            ],
          },
        ],
      },
      null,
      2
    ),
  },
];
