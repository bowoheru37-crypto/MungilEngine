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

export const MUNGIL_PROJECT_SCHEMA_VERSION = '7.1.0';
export const MUNGIL_LOCAL_PROJECT_KEY = 'mungil_active_project_doc';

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
  return computeChecksum(JSON.stringify(canonicalObj));
}

export function createProjectDocument(input: CreateProjectDocumentInput): MungilProjectDocument {
  const now = new Date().toISOString();
  const normalizedTilemap = input.tilemap !== undefined ? validateAndNormalizeTilemap(input.tilemap) : null;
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

export function loadProjectDocumentLocal(): MungilProjectDocument | null {
  const raw = safeJsonStorageRead<unknown>(MUNGIL_LOCAL_PROJECT_KEY);
  if (!raw) return null;
  const res = validateAndMigrateProjectDocument(raw);
  return res.ok && res.doc ? res.doc : null;
}
