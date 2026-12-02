/**
 * Mungil Engine V7 — Versioned Renderer-Neutral Project Document & Bounded Undo/Redo History (Run 7).
 * Decouples project manifest, scenes, entities, budgets, and accessibility flags from renderer backends.
 */

import { computeChecksum } from '../bytecode';
import type {
  ArtStyleId,
  EventSheetRule,
  PerspectiveConnectorId,
  PhysicsMode,
  RenderMode,
  SceneEntityNode,
} from '../types';
import { safeJsonStorageRead, safeJsonStorageWrite } from './core';
import type { CompatibilityTierId } from './profiles';

export const PROJECT_DOCUMENT_SCHEMA_VERSION = '7.1.0';
export const PROJECT_DOC_STORAGE_KEY = 'mungil_v7_project_doc';

export interface MungilProjectDocument {
  schemaVersion: string;
  projectId: string;
  title: string;
  genreId: string;
  styleId: ArtStyleId;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  perspectiveConnector: PerspectiveConnectorId;
  targetTier: CompatibilityTierId;
  entities: SceneEntityNode[];
  eventRules: EventSheetRule[];
  accessibility: {
    reducedMotion: boolean;
    highContrast: boolean;
    textScalePct: number;
  };
  updatedAt: string;
  checksum: string;
}

export function createProjectDocument(input: {
  projectId?: string;
  title: string;
  genreId: string;
  styleId: ArtStyleId;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  perspectiveConnector: PerspectiveConnectorId;
  targetTier: CompatibilityTierId;
  entities: SceneEntityNode[];
  eventRules: EventSheetRule[];
  reducedMotion?: boolean;
  highContrast?: boolean;
  textScalePct?: number;
}): MungilProjectDocument {
  const base = {
    schemaVersion: PROJECT_DOCUMENT_SCHEMA_VERSION,
    projectId: (input.projectId || 'proj_bowo_main').slice(0, 48),
    title: (input.title || 'Bowo: Penjaga Cahaya').slice(0, 64),
    genreId: input.genreId || 'platformer',
    styleId: input.styleId,
    renderMode: input.renderMode,
    physicsMode: input.physicsMode,
    perspectiveConnector: input.perspectiveConnector,
    targetTier: input.targetTier,
    entities: input.entities.slice(0, 256),
    eventRules: input.eventRules.slice(0, 64),
    accessibility: {
      reducedMotion: Boolean(input.reducedMotion),
      highContrast: Boolean(input.highContrast),
      textScalePct: Math.max(85, Math.min(140, Math.round(input.textScalePct ?? 100))),
    },
    updatedAt: new Date().toISOString(),
  };
  return {
    ...base,
    checksum: computeChecksum(JSON.stringify(base)),
  };
}

export function validateAndMigrateProjectDocument(raw: unknown): {
  ok: boolean;
  doc: MungilProjectDocument | null;
  migrated: boolean;
  error?: string;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, doc: null, migrated: false, error: 'Project document must be an object.' };
  }
  const r = raw as Record<string, unknown>;
  const title = typeof r.title === 'string' && r.title.trim() ? r.title.trim().slice(0, 64) : '';
  if (!title) {
    return { ok: false, doc: null, migrated: false, error: 'Missing required project title.' };
  }
  const entities = Array.isArray(r.entities) ? (r.entities as SceneEntityNode[]) : null;
  if (!entities) {
    return { ok: false, doc: null, migrated: false, error: 'Missing entities array.' };
  }
  const rules = Array.isArray(r.eventRules) ? (r.eventRules as EventSheetRule[]) : [];
  const rawVersion = typeof r.schemaVersion === 'string' ? r.schemaVersion : '7.0.0';
  const migrated = rawVersion !== PROJECT_DOCUMENT_SCHEMA_VERSION;
  const acc = (r.accessibility && typeof r.accessibility === 'object' ? r.accessibility : {}) as Record<string, unknown>;

  const doc = createProjectDocument({
    projectId: typeof r.projectId === 'string' ? r.projectId : 'proj_migrated',
    title,
    genreId: typeof r.genreId === 'string' ? r.genreId : 'platformer',
    styleId: (typeof r.styleId === 'string' ? r.styleId : 'pixel') as ArtStyleId,
    renderMode: (typeof r.renderMode === 'string' ? r.renderMode : '2.5D') as RenderMode,
    physicsMode: (typeof r.physicsMode === 'string' ? r.physicsMode : 'Arcade') as PhysicsMode,
    perspectiveConnector: (typeof r.perspectiveConnector === 'string' ? r.perspectiveConnector : '2_5d_parallax') as PerspectiveConnectorId,
    targetTier: (typeof r.targetTier === 'string' ? r.targetTier : 'T1') as CompatibilityTierId,
    entities,
    eventRules: rules,
    reducedMotion: Boolean(acc.reducedMotion),
    highContrast: Boolean(acc.highContrast),
    textScalePct: Number(acc.textScalePct ?? 100),
  });

  return { ok: true, doc, migrated };
}

export function saveProjectDocumentLocal(doc: MungilProjectDocument): { ok: boolean; bytes: number; reason?: string } {
  return safeJsonStorageWrite(PROJECT_DOC_STORAGE_KEY, doc);
}

export function loadProjectDocumentLocal(): MungilProjectDocument | null {
  const raw = safeJsonStorageRead<unknown>(PROJECT_DOC_STORAGE_KEY);
  if (!raw) return null;
  const res = validateAndMigrateProjectDocument(raw);
  return res.ok ? res.doc : null;
}

/**
 * Bounded Undo/Redo History Stack (Run 7).
 * Caps history length so editing scenes on 3GB Android phones never leaks memory.
 */
export class UndoRedoHistory<T> {
  readonly maxEntries: number;
  private past: T[] = [];
  private future: T[] = [];
  private present: T;

  constructor(initialState: T, maxEntries = 30) {
    this.maxEntries = Math.max(2, Math.min(100, Math.floor(maxEntries)));
    this.present = this.clone(initialState);
  }

  private clone(val: T): T {
    return JSON.parse(JSON.stringify(val)) as T;
  }

  current(): T {
    return this.present;
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  counts(): { past: number; future: number } {
    return { past: this.past.length, future: this.future.length };
  }

  push(nextState: T): T {
    this.past.push(this.clone(this.present));
    if (this.past.length > this.maxEntries) {
      this.past.shift();
    }
    this.present = this.clone(nextState);
    this.future = [];
    return this.present;
  }

  undo(): T | null {
    if (this.past.length === 0) return null;
    this.future.push(this.clone(this.present));
    const prev = this.past.pop()!;
    this.present = this.clone(prev);
    return this.present;
  }

  redo(): T | null {
    if (this.future.length === 0) return null;
    this.past.push(this.clone(this.present));
    const next = this.future.pop()!;
    this.present = this.clone(next);
    return this.present;
  }

  reset(state: T): void {
    this.past = [];
    this.future = [];
    this.present = this.clone(state);
  }
}
