/**
 * Mungil Project Document — Versioned schema creation, FNV-1a verification, migration & local persistence.
 */

import { computeChecksum } from '../bytecode';
import { createPhysicsConfig } from '../engineCore';
import type {
  ArtStyleId,
  EventSheetRule,
  PerspectiveConnectorId,
  PhysicsMode,
  RenderMode,
  SceneEntityNode,
} from '../types';
import { safeJsonStorageRead, safeJsonStorageWrite } from './core';
import { validateAndNormalizeTilemap } from './levelEditor';
import type { Tilemap2D } from './tilemap2d';
import type { LiveDirectionalSpriteSheet, LiveGameplaySlotId, LiveSlotBinding } from '../liveAssetBridge';

export const MUNGIL_PROJECT_SCHEMA_VERSION = '7.2.0';
export const MUNGIL_LOCAL_PROJECT_KEY = 'mungil_active_project_doc';
export const MUNGIL_PROJECT_LIBRARY_KEY = 'mungil_project_library_v1';
export const MUNGIL_PROJECT_LIBRARY_LIMIT = 32;

export interface MungilProjectDocument {
  schemaVersion: string;
  projectId: string;
  title: string;
  genreId: string;
  styleId: ArtStyleId;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  perspectiveConnector: PerspectiveConnectorId;
  targetTier: string;
  entities: SceneEntityNode[];
  eventRules: EventSheetRule[];
  assetBindings?: Partial<Record<LiveGameplaySlotId, LiveSlotBinding>>;
  tilemap?: Tilemap2D;
  createdAt: string;
  updatedAt: string;
  checksum: string;
}

export interface CreateProjectDocumentInput {
  projectId?: string;
  title: string;
  genreId?: string;
  styleId?: ArtStyleId;
  renderMode?: RenderMode;
  physicsMode?: PhysicsMode;
  perspectiveConnector?: PerspectiveConnectorId;
  targetTier?: string;
  entities?: SceneEntityNode[];
  eventRules?: EventSheetRule[];
  assetBindings?: Partial<Record<LiveGameplaySlotId, LiveSlotBinding>>;
  tilemap?: Tilemap2D;
  createdAt?: string;
  updatedAt?: string;
}

const VALID_STYLE_IDS = new Set<ArtStyleId>([
  'pixel',
  'retro',
  'anime',
  'clay',
  'cyberpunk',
  'dark',
  'flat',
  'vector',
  'watercolor',
  'isometric',
  'raycast',
  'realistis',
]);

const VALID_RENDER_MODES = new Set<RenderMode>(['2D', '2.5D', 'Isometric', 'Pseudo3D', '3D']);
const VALID_PHYSICS_MODES = new Set<PhysicsMode>(['Arcade', 'Platformer', 'TopDown', 'Isometric', 'RigidBodyLite']);
const VALID_CONNECTORS = new Set<PerspectiveConnectorId>([
  '2d_side',
  '2d_topdown',
  '2_5d_parallax',
  'isometric_tile',
  'hexagonal_grid',
  'pseudo3d_raycast',
  'first_person_3d',
  'third_person_3d',
]);

const VALID_ASSET_BINDING_SLOTS = new Set<LiveGameplaySlotId>([
  '2d_hero',
  '2d_enemy',
  '2d_companion',
  '2d_backdrop',
  '3d_hero',
  '3d_humanoid',
  '3d_npc',
  '3d_prop',
  '3d_environment',
  '3d_texture',
  'ui_hud',
  'vfx_effect',
  'audio_bgm',
  'audio_sfx',
]);

const VALID_ASSET_BINDING_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'image/ktx2',
  'model/gltf-binary',
  'model/gltf+json',
  'application/json',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'audio/mpeg',
]);

function normalizeProjectAssetBindings(
  raw: unknown,
): Partial<Record<LiveGameplaySlotId, LiveSlotBinding>> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > VALID_ASSET_BINDING_SLOTS.size) return null;
  const normalized: Partial<Record<LiveGameplaySlotId, LiveSlotBinding>> = {};

  for (const [slotKey, value] of entries) {
    if (!VALID_ASSET_BINDING_SLOTS.has(slotKey as LiveGameplaySlotId) ||
        !value || typeof value !== 'object' || Array.isArray(value)) return null;
    const slotId = slotKey as LiveGameplaySlotId;
    const rec = value as Record<string, unknown>;
    const path = rec.path;
    const assignedAt = rec.assignedAt;
    if (
      rec.slotId !== slotId ||
      typeof rec.assetId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(rec.assetId) ||
      typeof path !== 'string' || path.length < 1 || path.length > 180 ||
      path.startsWith('/') || path.includes('..') || path.includes(String.fromCharCode(92)) || [...path].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
      typeof rec.mime !== 'string' || !VALID_ASSET_BINDING_MIMES.has(rec.mime) ||
      typeof rec.bytes !== 'number' || !Number.isFinite(rec.bytes) || rec.bytes < 1 || rec.bytes > 32 * 1024 * 1024 ||
      typeof rec.checksum !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(rec.checksum) ||
      typeof assignedAt !== 'string' || assignedAt.length < 1 || assignedAt.length > 64 ||
      !Number.isFinite(Date.parse(assignedAt))
    ) return null;

    const width = rec.width;
    const height = rec.height;
    const triangleCount = rec.triangleCount;
    if (width !== undefined && (typeof width !== 'number' || !Number.isFinite(width) || width < 1 || width > 8192)) return null;
    if (height !== undefined && (typeof height !== 'number' || !Number.isFinite(height) || height < 1 || height > 8192)) return null;
    if (triangleCount !== undefined && (typeof triangleCount !== 'number' || !Number.isFinite(triangleCount) || triangleCount < 0 || triangleCount > 10_000_000)) return null;

    let directionalSpriteSheet: LiveDirectionalSpriteSheet | undefined;
    if (rec.directionalSpriteSheet !== undefined) {
      const sheet = rec.directionalSpriteSheet;
      if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) return null;
      try {
        const serialized = JSON.stringify(sheet);
        if (!serialized || serialized.length > 8192) return null;
      } catch {
        return null;
      }
      directionalSpriteSheet = sheet as LiveDirectionalSpriteSheet;
    }

    normalized[slotId] = {
      slotId,
      assetId: rec.assetId,
      path,
      mime: rec.mime,
      bytes: rec.bytes,
      checksum: rec.checksum,
      ...(typeof width === 'number' ? { width } : {}),
      ...(typeof height === 'number' ? { height } : {}),
      ...(typeof triangleCount === 'number' ? { triangleCount } : {}),
      ...(directionalSpriteSheet ? { directionalSpriteSheet } : {}),
      assignedAt,
    };
  }
  return normalized;
}

function sanitizeDocText(raw: unknown, fallback: string, maxLen = 64): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001f<>]/g, ' ').trim();
  return (cleaned || fallback).slice(0, maxLen);
}

function normalizeEntity(raw: unknown, index: number): SceneEntityNode | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const kindRaw = String(rec.kind || 'prop');
  const kind: SceneEntityNode['kind'] =
    kindRaw === 'player' ||
    kindRaw === 'enemy' ||
    kindRaw === 'prop' ||
    kindRaw === 'trigger' ||
    kindRaw === 'light' ||
    kindRaw === 'platform'
      ? kindRaw
      : 'prop';

  const rawPhysics =
    rec.physics && typeof rec.physics === 'object' && !Array.isArray(rec.physics)
      ? (rec.physics as Record<string, unknown>)
      : {};

  const presetRaw = String(rawPhysics.preset || 'Default');
  const preset =
    presetRaw === 'Bouncy' ||
    presetRaw === 'Heavy' ||
    presetRaw === 'Ghost' ||
    presetRaw === 'Slippery'
      ? presetRaw
      : 'Default';

  const shapeRaw = String(rawPhysics.shape || 'aabb');
  const shape = shapeRaw === 'circle' || shapeRaw === 'capsule' ? shapeRaw : 'aabb';

  const physics = createPhysicsConfig(preset, shape, {
    width: typeof rawPhysics.width === 'number' && Number.isFinite(rawPhysics.width) ? rawPhysics.width : 32,
    height: typeof rawPhysics.height === 'number' && Number.isFinite(rawPhysics.height) ? rawPhysics.height : 32,
    radius: typeof rawPhysics.radius === 'number' && Number.isFinite(rawPhysics.radius) ? rawPhysics.radius : 16,
    mass: typeof rawPhysics.mass === 'number' && Number.isFinite(rawPhysics.mass) ? rawPhysics.mass : undefined,
    restitution:
      typeof rawPhysics.restitution === 'number' && Number.isFinite(rawPhysics.restitution)
        ? rawPhysics.restitution
        : undefined,
    friction:
      typeof rawPhysics.friction === 'number' && Number.isFinite(rawPhysics.friction)
        ? rawPhysics.friction
        : undefined,
    gravityScale:
      typeof rawPhysics.gravityScale === 'number' && Number.isFinite(rawPhysics.gravityScale)
        ? rawPhysics.gravityScale
        : undefined,
    isTrigger: typeof rawPhysics.isTrigger === 'boolean' ? rawPhysics.isTrigger : undefined,
    linearDamping:
      typeof rawPhysics.linearDamping === 'number' && Number.isFinite(rawPhysics.linearDamping)
        ? rawPhysics.linearDamping
        : undefined,
  });

  return {
    id: sanitizeDocText(rec.id, `entity_${index}`, 48).replace(/[^a-zA-Z0-9_-]/g, '_'),
    name: sanitizeDocText(rec.name, `Entity ${index}`, 48),
    kind,
    x: typeof rec.x === 'number' && Number.isFinite(rec.x) ? rec.x : 120,
    y: typeof rec.y === 'number' && Number.isFinite(rec.y) ? rec.y : 270,
    ...(typeof rec.z === 'number' && Number.isFinite(rec.z) ? { z: rec.z } : {}),
    scale: typeof rec.scale === 'number' && Number.isFinite(rec.scale) ? Math.max(0.1, Math.min(10, rec.scale)) : 1,
    rotationDeg: typeof rec.rotationDeg === 'number' && Number.isFinite(rec.rotationDeg) ? rec.rotationDeg : 0,
    visible: typeof rec.visible === 'boolean' ? rec.visible : true,
    physics,
    ...(typeof rec.tag === 'string' ? { tag: sanitizeDocText(rec.tag, kind, 32) } : {}),
  };
}

function normalizeEventRule(raw: unknown, index: number): EventSheetRule | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  return {
    id: sanitizeDocText(rec.id, `rule_${index}`, 48),
    event: sanitizeDocText(rec.event, 'on_tick', 64),
    condition: sanitizeDocText(rec.condition, 'always', 128),
    action: sanitizeDocText(rec.action, 'noop', 128),
    enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
  };
}

export function computeProjectDocumentChecksum(
  doc: Omit<MungilProjectDocument, 'checksum'>
): string {
  const canonicalObj: Record<string, unknown> = {
    schemaVersion: doc.schemaVersion,
    projectId: doc.projectId,
    title: doc.title,
    genreId: doc.genreId,
    styleId: doc.styleId,
    renderMode: doc.renderMode,
    physicsMode: doc.physicsMode,
    perspectiveConnector: doc.perspectiveConnector,
    targetTier: doc.targetTier,
    entities: doc.entities,
    eventRules: doc.eventRules,
  };
  if (doc.tilemap !== undefined) {
    canonicalObj.tilemap = doc.tilemap;
  }
  if (doc.assetBindings !== undefined) {
    canonicalObj.assetBindings = doc.assetBindings;
  }
  return computeChecksum(JSON.stringify(canonicalObj));
}

export function createProjectDocument(input: CreateProjectDocumentInput): MungilProjectDocument {
  const now = new Date().toISOString();
  const normalizedTilemap = input.tilemap !== undefined ? validateAndNormalizeTilemap(input.tilemap) : null;
  const normalizedAssetBindings = input.assetBindings !== undefined
    ? normalizeProjectAssetBindings(input.assetBindings)
    : undefined;
  if (input.assetBindings !== undefined && normalizedAssetBindings === null) {
    throw new Error('INVALID_PROJECT_ASSET_BINDINGS');
  }
  const safeAssetBindings = normalizedAssetBindings === null ? undefined : normalizedAssetBindings;
  const base: Omit<MungilProjectDocument, 'checksum'> = {
    schemaVersion: MUNGIL_PROJECT_SCHEMA_VERSION,
    projectId: sanitizeDocText(input.projectId, `proj_${Date.now().toString(36)}`, 64),
    title: sanitizeDocText(input.title, 'Mungil Untitled Project', 64),
    genreId: sanitizeDocText(input.genreId, 'action-rpg', 40),
    styleId: VALID_STYLE_IDS.has(input.styleId as ArtStyleId) ? (input.styleId as ArtStyleId) : 'pixel',
    renderMode: VALID_RENDER_MODES.has(input.renderMode as RenderMode)
      ? (input.renderMode as RenderMode)
      : '2.5D',
    physicsMode: VALID_PHYSICS_MODES.has(input.physicsMode as PhysicsMode)
      ? (input.physicsMode as PhysicsMode)
      : 'Arcade',
    perspectiveConnector: VALID_CONNECTORS.has(input.perspectiveConnector as PerspectiveConnectorId)
      ? (input.perspectiveConnector as PerspectiveConnectorId)
      : '2_5d_parallax',
    targetTier: sanitizeDocText(input.targetTier, 'T1', 16),
    entities: (input.entities ?? []).slice(0, 256).map((e, i) => normalizeEntity(e, i)).filter((e): e is SceneEntityNode => e !== null),
    eventRules: (input.eventRules ?? []).slice(0, 128).map((r, i) => normalizeEventRule(r, i)).filter((r): r is EventSheetRule => r !== null),
    ...(safeAssetBindings !== undefined ? { assetBindings: safeAssetBindings } : {}),
    ...(normalizedTilemap ? { tilemap: normalizedTilemap } : {}),
    createdAt: typeof input.createdAt === 'string' && input.createdAt ? input.createdAt : now,
    updatedAt: typeof input.updatedAt === 'string' && input.updatedAt ? input.updatedAt : now,
  };

  return {
    ...base,
    checksum: computeProjectDocumentChecksum(base),
  };
}

export function validateAndMigrateProjectDocument(raw: unknown): {
  ok: boolean;
  doc?: MungilProjectDocument;
  migrated?: boolean;
  error?: string;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'INVALID_PROJECT_DOCUMENT_ROOT' };
  }

  const rec = raw as Record<string, unknown>;
  if (
    Object.prototype.hasOwnProperty.call(rec, '__proto__') ||
    Object.prototype.hasOwnProperty.call(rec, 'constructor') ||
    Object.prototype.hasOwnProperty.call(rec, 'prototype')
  ) {
    return { ok: false, error: 'UNSAFE_PROJECT_DOCUMENT_KEYS' };
  }

  if (!Array.isArray(rec.entities)) {
    return { ok: false, error: 'MISSING_PROJECT_ENTITIES' };
  }

  const incomingSchema = typeof rec.schemaVersion === 'string' ? rec.schemaVersion.trim() : '';
  const migrated = incomingSchema !== MUNGIL_PROJECT_SCHEMA_VERSION;

  const entities = rec.entities
    .slice(0, 256)
    .map((e, idx) => normalizeEntity(e, idx))
    .filter((e): e is SceneEntityNode => e !== null);

  const eventRules = Array.isArray(rec.eventRules)
    ? rec.eventRules
        .slice(0, 128)
        .map((r, idx) => normalizeEventRule(r, idx))
        .filter((r): r is EventSheetRule => r !== null)
    : [];

  const normalizedTilemap = rec.tilemap !== undefined ? validateAndNormalizeTilemap(rec.tilemap) : null;
  const normalizedAssetBindings = rec.assetBindings !== undefined
    ? normalizeProjectAssetBindings(rec.assetBindings)
    : undefined;
  if (rec.assetBindings !== undefined && normalizedAssetBindings === null) {
    return { ok: false, error: 'INVALID_PROJECT_ASSET_BINDINGS' };
  }
  // Validation and schema normalization are reads, not user edits. Preserve stable
  // source timestamps so loading/exporting a project does not rewrite its revision.
  const stableCreatedAt =
    typeof rec.createdAt === 'string' && rec.createdAt.length > 0
      ? rec.createdAt
      : '1970-01-01T00:00:00.000Z';
  const stableUpdatedAt =
    typeof rec.updatedAt === 'string' && rec.updatedAt.length > 0
      ? rec.updatedAt
      : stableCreatedAt;

  const doc = createProjectDocument({
    projectId: typeof rec.projectId === 'string' ? rec.projectId : undefined,
    title: typeof rec.title === 'string' ? rec.title : 'Imported Mungil Project',
    genreId: typeof rec.genreId === 'string' ? rec.genreId : 'action-rpg',
    styleId: rec.styleId as ArtStyleId,
    renderMode: rec.renderMode as RenderMode,
    physicsMode: rec.physicsMode as PhysicsMode,
    perspectiveConnector: rec.perspectiveConnector as PerspectiveConnectorId,
    targetTier: typeof rec.targetTier === 'string' ? rec.targetTier : 'T1',
    entities,
    eventRules,
    ...(normalizedAssetBindings && normalizedAssetBindings !== null ? { assetBindings: normalizedAssetBindings } : {}),
    ...(normalizedTilemap ? { tilemap: normalizedTilemap } : {}),
    createdAt: stableCreatedAt,
    updatedAt: stableUpdatedAt,
  });

  return { ok: true, doc, migrated };
}

export function saveProjectDocumentLocal(doc: MungilProjectDocument): {
  ok: boolean;
  bytes: number;
  reason?: string;
} {
  return safeJsonStorageWrite(MUNGIL_LOCAL_PROJECT_KEY, doc);
}

export interface MungilProjectLibraryEntry {
  projectId: string;
  title: string;
  genreId: string;
  renderMode: string;
  updatedAt: string;
}

export function readProjectLibraryIndex(): MungilProjectLibraryEntry[] {
  const raw = safeJsonStorageRead<unknown>(MUNGIL_PROJECT_LIBRARY_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MUNGIL_PROJECT_LIBRARY_LIMIT).filter((entry): entry is MungilProjectLibraryEntry => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const value = entry as Record<string, unknown>;
    return typeof value.projectId === 'string' && /^proj_[a-zA-Z0-9_-]{1,56}$/.test(value.projectId) &&
      typeof value.title === 'string' && typeof value.updatedAt === 'string';
  }).map((entry) => ({
    projectId: entry.projectId,
    title: entry.title.slice(0, 64),
    genreId: typeof entry.genreId === 'string' ? entry.genreId.slice(0, 40) : 'action-rpg',
    renderMode: typeof entry.renderMode === 'string' ? entry.renderMode.slice(0, 16) : '2.5D',
    updatedAt: entry.updatedAt,
  }));
}

export function saveProjectToLibraryLocal(doc: MungilProjectDocument): {
  ok: boolean;
  bytes: number;
  reason?: string;
} {
  if (!/^proj_[a-zA-Z0-9_-]{1,56}$/.test(doc.projectId) || doc.projectId === 'proj_active_workspace') {
    return { ok: false, bytes: 0, reason: 'INVALID_LIBRARY_PROJECT_ID' };
  }
  const index = readProjectLibraryIndex();
  const exists = index.some((entry) => entry.projectId === doc.projectId);
  if (!exists && index.length >= MUNGIL_PROJECT_LIBRARY_LIMIT) {
    return { ok: false, bytes: 0, reason: 'PROJECT_LIBRARY_LIMIT_REACHED' };
  }

  const projectKey = 'mungil_project_' + doc.projectId;
  const previousDoc = safeJsonStorageRead<unknown>(projectKey);
  const projectWrite = safeJsonStorageWrite(projectKey, doc);
  if (!projectWrite.ok) return projectWrite;

  const nextIndex: MungilProjectLibraryEntry[] = [{
    projectId: doc.projectId,
    title: doc.title,
    genreId: doc.genreId,
    renderMode: doc.renderMode,
    updatedAt: doc.updatedAt,
  }, ...index.filter((entry) => entry.projectId !== doc.projectId)].slice(0, MUNGIL_PROJECT_LIBRARY_LIMIT);
  const indexWrite = safeJsonStorageWrite(MUNGIL_PROJECT_LIBRARY_KEY, nextIndex);
  if (!indexWrite.ok) {
    try {
      if (typeof window !== 'undefined') {
        if (previousDoc === null) window.localStorage.removeItem(projectKey);
        else window.localStorage.setItem(projectKey, JSON.stringify(previousDoc));
      }
    } catch {
      // Best-effort rollback when browser storage is unavailable.
    }
    return indexWrite;
  }
  return projectWrite;
}

export function deleteProjectFromLibraryLocal(projectId: string): {
  ok: boolean;
  bytes: number;
  reason?: string;
} {
  if (!/^proj_[a-zA-Z0-9_-]{1,56}$/.test(projectId) || projectId === 'proj_active_workspace') {
    return { ok: false, bytes: 0, reason: 'INVALID_LIBRARY_PROJECT_ID' };
  }
  const index = readProjectLibraryIndex();
  const nextIndex = index.filter((entry) => entry.projectId !== projectId);
  const indexWrite = safeJsonStorageWrite(MUNGIL_PROJECT_LIBRARY_KEY, nextIndex);
  if (!indexWrite.ok) return indexWrite;
  try {
    const storage = typeof window !== 'undefined'
      ? window.localStorage
      : (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
    storage?.removeItem('mungil_project_' + projectId);
  } catch {
    return { ok: false, bytes: indexWrite.bytes, reason: 'PROJECT_DOCUMENT_CLEANUP_FAILED' };
  }
  return indexWrite;
}

export function loadProjectDocumentFromLibrary(projectId: string): MungilProjectDocument | null {
  if (!/^proj_[a-zA-Z0-9_-]{1,56}$/.test(projectId)) return null;
  const raw = safeJsonStorageRead<unknown>('mungil_project_' + projectId);
  const result = validateAndMigrateProjectDocument(raw);
  return result.ok && result.doc && result.doc.projectId === projectId ? result.doc : null;
}

export function clearProjectDocumentLocal(): { ok: boolean; bytes: number; reason?: string } {
  try {
    const storage = typeof window !== 'undefined'
      ? window.localStorage
      : (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
    if (!storage) return { ok: false, bytes: 0, reason: 'LOCAL_STORAGE_UNAVAILABLE' };
    storage.removeItem(MUNGIL_LOCAL_PROJECT_KEY);
    return { ok: true, bytes: 0 };
  } catch {
    return { ok: false, bytes: 0, reason: 'LOCAL_PROJECT_CLEAR_FAILED' };
  }
}

export function loadProjectDocumentLocal(): MungilProjectDocument | null {
  const raw = safeJsonStorageRead<unknown>(MUNGIL_LOCAL_PROJECT_KEY);
  if (!raw) return null;
  const res = validateAndMigrateProjectDocument(raw);
  return res.ok && res.doc ? res.doc : null;
}
