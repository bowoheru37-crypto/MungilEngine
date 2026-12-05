import { STARTER_WIZARD_GAMES } from './aiMcpAgent';
import { computeChecksum } from './bytecodeVm';
import {
  AnalyticsSummary,
  ArtStyleId,
  AuthProfile,
  DEFAULT_TOUCH_CONFIG,
  EventRuleSpec,
  SaveSlotData,
  SaveSlotSummary,
  TouchControlConfig,
  WizardGameSpec,
  WorldSaveProgress,
} from './models';

const KEY_SAVE_PREFIX = 'mungil_v7_save_';
const KEY_TOUCH = 'mungil_v7_touch';
const KEY_ANALYTICS = 'mungil_v7_analytics';
const KEY_AUTH = 'mungil_v7_auth';
const KEY_PIXEL_GRID = 'mungil_v7_pixel_grid';
const KEY_TILEMAP = 'mungil_v7_tilemap';
const KEY_EVENT_RULES = 'mungil_v7_event_rules';
const KEY_WIZARD_GAMES = 'mungil_v7_wizard_games';

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

const ALLOWED_SAVE_SLOTS = new Set(['auto', '1', '2', '3']);
const VALID_STYLE_IDS = new Set<ArtStyleId>([
  'pixel',
  'anime',
  'cartoon',
  'minimal',
  'retro',
  'cyberpunk',
  'lowpoly',
  'watercolor',
  'chibi',
  'isometric',
  'silhouette',
  'voxel',
]);
const DISALLOWED_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isAllowedSaveSlot(slotId: string): boolean {
  return typeof slotId === 'string' && ALLOWED_SAVE_SLOTS.has(slotId);
}

function sanitizeSafeText(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  let cleaned = '';
  for (let i = 0; i < val.length; i += 1) {
    const code = val.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += val[i];
    }
  }
  const trimmed = cleaned.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function safeParseJsonObject(raw: string, maxBytes = 65536): Record<string, unknown> | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > maxBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (!DISALLOWED_OBJECT_KEYS.has(k)) {
      clean[k] = v;
    }
  }
  return clean;
}

function normalizeStyleId(val: unknown): ArtStyleId {
  return typeof val === 'string' && VALID_STYLE_IDS.has(val as ArtStyleId) ? (val as ArtStyleId) : 'pixel';
}

export function buildSavePayload(params: {
  slotId: string;
  gameTitle: string;
  level: number;
  hp: number;
  energy: number;
  coins: number;
  shards: number;
  score: number;
  kills: number;
  potions: number;
  styleId: ArtStyleId;
  worldState?: WorldSaveProgress | null;
}): SaveSlotData {
  const clamp = (v: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : lo)));
  const safeSlot = isAllowedSaveSlot(params.slotId) ? params.slotId : '1';
  const raw: SaveSlotData = {
    version: '7.0.0',
    slotId: safeSlot,
    updatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    gameTitle: sanitizeSafeText(params.gameTitle, 'Bowo: Penjaga Cahaya', 64),
    level: clamp(params.level, 1, 3),
    hp: clamp(params.hp, 0, 100),
    energy: clamp(params.energy, 0, 100),
    coins: clamp(params.coins, 0, 9999),
    shards: clamp(params.shards, 0, 7),
    score: Math.max(0, Math.round(Number.isFinite(params.score) ? params.score : 0)),
    kills: Math.max(0, Math.round(Number.isFinite(params.kills) ? params.kills : 0)),
    potions: clamp(params.potions, 0, 9),
    styleId: normalizeStyleId(params.styleId),
    checksum: '',
    worldState: params.worldState ?? null,
  };
  raw.checksum = computeChecksum(
    `${raw.version}|${raw.slotId}|${raw.level}|${raw.hp}|${raw.coins}|${raw.shards}|${raw.score}`
  );
  return raw;
}

export interface ParsedSaveResult {
  data: SaveSlotData;
  migrated: boolean;
  checksumValid: boolean;
}

const MAX_SAVE_JSON_BYTES = 131072; // 128 KB import safety guard

function sanitizeIdList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  for (let i = 0; i < raw.length && out.length < 64; i += 1) {
    const n = Number(raw[i]);
    if (Number.isInteger(n) && n >= 0 && n <= 4096) out.push(n);
  }
  return out;
}

export function parseAndMigrateSave(rawJson: string, fallbackSlotId = '1'): ParsedSaveResult {
  if (typeof rawJson !== 'string' || rawJson.length > MAX_SAVE_JSON_BYTES) {
    throw new Error('Save payload exceeds 128KB safety limit');
  }
  const obj = safeParseJsonObject(rawJson, MAX_SAVE_JSON_BYTES);
  if (!obj) {
    throw new Error('Invalid save JSON object');
  }
  const safeFallbackSlot = isAllowedSaveSlot(fallbackSlotId) ? fallbackSlotId : '1';
  const ver = typeof obj.version === 'string' ? obj.version.slice(0, 16) : '6.1.0';
  const migrated = !ver.startsWith('7.');
  if (migrated) {
    const chapter = Number(obj.chapter ?? obj.level ?? 1) || 1;
    const hp = Number(obj.hp ?? 100);
    const coins = Number(obj.coins ?? 0) || 0;
    const shards = Number(obj.shards ?? 0) || 0;
    const score = Number(obj.score ?? 0) || 0;
    const converted = buildSavePayload({
      slotId: safeFallbackSlot,
      gameTitle: sanitizeSafeText(obj.gameTitle, 'Bowo: Penjaga Cahaya', 64),
      level: chapter,
      hp: Number.isFinite(hp) ? hp : 100,
      energy: 100,
      coins,
      shards,
      score,
      kills: 0,
      potions: 2,
      styleId: normalizeStyleId(obj.styleId),
    });
    return { data: converted, migrated: true, checksumValid: true };
  }

  const rawSlot = typeof obj.slotId === 'string' ? obj.slotId.slice(0, 16) : safeFallbackSlot;
  const rawLevel = Number(obj.level);
  const rawHp = Number(obj.hp);
  const rawEnergy = Number(obj.energy ?? 100);
  const rawCoins = Number(obj.coins ?? 0);
  const rawShards = Number(obj.shards ?? 0);
  const rawScore = Number(obj.score ?? 0);
  const rawKills = Number(obj.kills ?? 0);
  const rawPotions = Number(obj.potions ?? 2);
  const rawChecksum = typeof obj.checksum === 'string' ? obj.checksum.slice(0, 16) : '';

  const expected = computeChecksum(
    `${ver}|${rawSlot}|${rawLevel}|${rawHp}|${rawCoins}|${rawShards}|${rawScore}`
  );
  const valid = rawChecksum === expected;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
  const wsRaw = obj.worldState;
  const ws =
    wsRaw && typeof wsRaw === 'object' && !Array.isArray(wsRaw)
      ? (wsRaw as Record<string, unknown>)
      : null;
  const safeWorldState: WorldSaveProgress | null = ws
    ? {
        genreId: sanitizeSafeText(ws.genreId, 'platformer', 32),
        playerX: clamp(Number(ws.playerX ?? 72), -80, 2400),
        playerY: clamp(Number(ws.playerY ?? 280), -120, 960),
        facing: ws.facing === -1 ? -1 : 1,
        time: Math.max(0, Number.isFinite(Number(ws.time)) ? Number(ws.time) : 0),
        collectedShards: sanitizeIdList(ws.collectedShards),
        collectedCoins: sanitizeIdList(ws.collectedCoins),
        activeSwitches: sanitizeIdList(ws.activeSwitches),
        defeatedEnemies: sanitizeIdList(ws.defeatedEnemies),
        vnStep: clamp(Number(ws.vnStep ?? 0), 0, 32),
      }
    : null;

  const updatedAtRaw = typeof obj.updatedAt === 'string' ? obj.updatedAt : '';
  const safeUpdatedAt = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(updatedAtRaw)
    ? updatedAtRaw.slice(0, 32)
    : new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  const clamped: SaveSlotData = {
    version: '7.0.0',
    slotId: isAllowedSaveSlot(rawSlot) ? rawSlot : safeFallbackSlot,
    updatedAt: safeUpdatedAt,
    gameTitle: sanitizeSafeText(obj.gameTitle, 'Bowo: Penjaga Cahaya', 64),
    level: clamp(rawLevel, 1, 3),
    hp: clamp(rawHp, 0, 100),
    energy: clamp(rawEnergy, 0, 100),
    coins: clamp(rawCoins, 0, 9999),
    shards: clamp(rawShards, 0, 7),
    potions: clamp(rawPotions, 0, 9),
    score: Math.max(0, Number.isFinite(rawScore) ? rawScore : 0),
    kills: Math.max(0, Number.isFinite(rawKills) ? rawKills : 0),
    styleId: normalizeStyleId(obj.styleId),
    checksum: rawChecksum,
    worldState: safeWorldState,
  };
  return { data: clamped, migrated: false, checksumValid: valid };
}

export function saveSlotLocal(slotId: string, payload: SaveSlotData): { ok: boolean; bytes: number } {
  if (!isAllowedSaveSlot(slotId)) {
    return { ok: false, bytes: 0 };
  }
  const text = JSON.stringify({ ...payload, slotId });
  safeSet(`${KEY_SAVE_PREFIX}${slotId}`, text);
  return { ok: true, bytes: new TextEncoder().encode(text).length };
}

export function loadSlotLocal(slotId: string): ParsedSaveResult | null {
  if (!isAllowedSaveSlot(slotId)) return null;
  const raw = safeGet(`${KEY_SAVE_PREFIX}${slotId}`);
  if (!raw) return null;
  try {
    return parseAndMigrateSave(raw, slotId);
  } catch {
    return null;
  }
}

export function deleteSlotLocal(slotId: string): void {
  if (!isAllowedSaveSlot(slotId)) return;
  safeRemove(`${KEY_SAVE_PREFIX}${slotId}`);
}

export function exportSlotJson(slotId: string): string | null {
  if (!isAllowedSaveSlot(slotId)) return null;
  return safeGet(`${KEY_SAVE_PREFIX}${slotId}`);
}

export function listSaveSummaries(): SaveSlotSummary[] {
  return ['auto', '1', '2', '3'].map((id) => {
    const loaded = loadSlotLocal(id);
    if (!loaded) {
      return { id, exists: false, updatedAt: '', level: 1, hp: 100, score: 0, coins: 0, gameTitle: '' };
    }
    const d = loaded.data;
    return {
      id,
      exists: true,
      updatedAt: d.updatedAt,
      level: d.level,
      hp: d.hp,
      score: d.score,
      coins: d.coins,
      gameTitle: d.gameTitle,
    };
  });
}

export function getLatestSaveSlot(): SaveSlotSummary | null {
  const existing = listSaveSummaries().filter((s) => s.exists);
  if (existing.length === 0) return null;
  return existing.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
}

export function loadTouchConfig(): TouchControlConfig {
  const raw = safeGet(KEY_TOUCH);
  if (!raw) return { ...DEFAULT_TOUCH_CONFIG };
  const obj = safeParseJsonObject(raw, 8192);
  if (!obj) return { ...DEFAULT_TOUCH_CONFIG };
  const clamp = (v: unknown, def: number, lo: number, hi: number) => {
    const n = Number(v);
    return Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : def));
  };
  return {
    joystickSide: obj.joystickSide === 'right' ? 'right' : 'left',
    joystickOffsetX: clamp(obj.joystickOffsetX, DEFAULT_TOUCH_CONFIG.joystickOffsetX, 0, 120),
    joystickOffsetY: clamp(obj.joystickOffsetY, DEFAULT_TOUCH_CONFIG.joystickOffsetY, 0, 120),
    buttonSize: clamp(obj.buttonSize, DEFAULT_TOUCH_CONFIG.buttonSize, 48, 84),
    joystickDiameter: clamp(obj.joystickDiameter, DEFAULT_TOUCH_CONFIG.joystickDiameter, 88, 176),
    opacity: clamp(obj.opacity, DEFAULT_TOUCH_CONFIG.opacity, 0.25, 1.0),
    deadzone: clamp(obj.deadzone, DEFAULT_TOUCH_CONFIG.deadzone, 0.05, 0.45),
    haptics: typeof obj.haptics === 'boolean' ? obj.haptics : DEFAULT_TOUCH_CONFIG.haptics,
    showLabels: typeof obj.showLabels === 'boolean' ? obj.showLabels : DEFAULT_TOUCH_CONFIG.showLabels,
  };
}

export function saveTouchConfig(cfg: TouchControlConfig): void {
  safeSet(KEY_TOUCH, JSON.stringify(cfg));
}

export function loadAnalytics(): AnalyticsSummary {
  const fallback: AnalyticsSummary = {
    sessions: 1,
    totalPlaySec: 0,
    level1Clears: 0,
    level2Clears: 0,
    level3Clears: 0,
    enemiesDefeated: 0,
    shardsCollected: 0,
    deaths: 0,
    activeSeconds: 0,
  };
  const raw = safeGet(KEY_ANALYTICS);
  if (!raw) return fallback;
  const obj = safeParseJsonObject(raw, 8192);
  if (!obj) return fallback;
  const nonNegInt = (v: unknown, def: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1_000_000, Math.round(n))) : def;
  };
  return {
    sessions: Math.max(1, nonNegInt(obj.sessions, 1)),
    totalPlaySec: nonNegInt(obj.totalPlaySec, 0),
    level1Clears: nonNegInt(obj.level1Clears, 0),
    level2Clears: nonNegInt(obj.level2Clears, 0),
    level3Clears: nonNegInt(obj.level3Clears, 0),
    enemiesDefeated: nonNegInt(obj.enemiesDefeated, 0),
    shardsCollected: nonNegInt(obj.shardsCollected, 0),
    deaths: nonNegInt(obj.deaths, 0),
    activeSeconds: nonNegInt(obj.activeSeconds, 0),
  };
}

export function saveAnalytics(summary: AnalyticsSummary): void {
  safeSet(KEY_ANALYTICS, JSON.stringify(summary));
}

export function loadAuthProfile(): AuthProfile {
  const fallback: AuthProfile = {
    provider: 'Local Guest (Offline)',
    uid: 'bowo_local_01',
    displayName: 'Bowo Penjaga',
    syncedAt: 'Offline Mode',
  };
  const raw = safeGet(KEY_AUTH);
  if (!raw) return fallback;
  const obj = safeParseJsonObject(raw, 4096);
  if (!obj) return fallback;
  return {
    provider: sanitizeSafeText(obj.provider, fallback.provider, 48),
    uid: sanitizeSafeText(obj.uid, fallback.uid, 48),
    displayName: sanitizeSafeText(obj.displayName, fallback.displayName, 48),
    syncedAt: sanitizeSafeText(obj.syncedAt, fallback.syncedAt, 48),
  };
}

export function saveAuthProfile(profile: AuthProfile): void {
  safeSet(KEY_AUTH, JSON.stringify(profile));
}

export function loadEventRules(): EventRuleSpec[] {
  const raw = safeGet(KEY_EVENT_RULES);
  if (raw && raw.length <= 65536) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const sanitized: EventRuleSpec[] = [];
        for (let i = 0; i < parsed.length && sanitized.length < 64; i += 1) {
          const item = parsed[i];
          if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
          const rec = item as Record<string, unknown>;
          const id = sanitizeSafeText(rec.id, '', 32);
          const condition = sanitizeSafeText(rec.condition, '', 48);
          const action = sanitizeSafeText(rec.action, '', 48);
          if (!id || !condition || !action) continue;
          sanitized.push({
            id,
            condition,
            action,
            enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
          });
        }
        return sanitized;
      }
    } catch {
      // fallback
    }
  }
  return [
    { id: 'r1', condition: 'shard_collect', action: 'score_100', enabled: true },
    { id: 'r2', condition: 'enemy_defeated', action: 'heal_10', enabled: true },
    { id: 'r3', condition: 'switch_activated', action: 'play_gate', enabled: true },
  ];
}

export function saveEventRules(rules: EventRuleSpec[]): void {
  safeSet(KEY_EVENT_RULES, JSON.stringify(rules.slice(0, 64)));
}

export function loadWizardGames(): WizardGameSpec[] {
  const raw = safeGet(KEY_WIZARD_GAMES);
  if (raw && raw.length <= 131072) {
    try {
      const list = JSON.parse(raw) as unknown;
      if (Array.isArray(list) && list.length > 0) {
        const sanitized: WizardGameSpec[] = [];
        for (let i = 0; i < list.length && sanitized.length < 32; i += 1) {
          const item = list[i];
          if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
          const rec = item as Record<string, unknown>;
          const id = sanitizeSafeText(rec.id, '', 40);
          const name = sanitizeSafeText(rec.name, '', 64);
          if (!id || !name) continue;
          const clampInt = (v: unknown, def: number, lo: number, hi: number) => {
            const n = Number(v);
            return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : def;
          };
          sanitized.push({
            id,
            name,
            genre: sanitizeSafeText(rec.genre, 'Platformer', 32),
            sprite: sanitizeSafeText(rec.sprite, 'hero', 32),
            characterName: sanitizeSafeText(rec.characterName, 'Bowo', 48),
            preset: sanitizeSafeText(rec.preset, 'pixel', 32),
            map: sanitizeSafeText(rec.map, 'Desa Fajar', 48),
            enemies: clampInt(rec.enemies, 3, 0, 64),
            items: clampInt(rec.items, 4, 0, 64),
            aiMode: sanitizeSafeText(rec.aiMode, 'Co-Play', 24),
            difficulty: sanitizeSafeText(rec.difficulty, 'Normal', 24),
            durationSec: clampInt(rec.durationSec, 120, 15, 3600),
            createdAt: sanitizeSafeText(rec.createdAt, 'Offline', 32),
          });
        }
        if (sanitized.length > 0) return sanitized;
      }
    } catch {
      // fallback
    }
  }
  return [...STARTER_WIZARD_GAMES];
}

export function saveWizardGames(games: WizardGameSpec[]): void {
  safeSet(KEY_WIZARD_GAMES, JSON.stringify(games.slice(0, 32)));
}

export function loadPixelGrid(size = 16): number[] {
  const raw = safeGet(KEY_PIXEL_GRID);
  if (raw && raw.length <= 8192) {
    const parts = raw
      .split(',')
      .map((s) => parseInt(s, 10))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 16);
    if (parts.length === size * size) return parts;
  }
  return Array.from({ length: size * size }, (_, idx) => {
    const x = idx % size;
    const y = Math.floor(idx / size);
    return x >= 5 && x <= 10 && y >= 4 && y <= 11 ? 1 : 0;
  });
}

export function savePixelGrid(grid: number[]): void {
  safeSet(KEY_PIXEL_GRID, grid.slice(0, 1024).join(','));
}

export function loadTilemap(): number[] {
  const raw = safeGet(KEY_TILEMAP);
  if (raw && raw.length <= 8192) {
    const parts = raw
      .split(',')
      .map((s) => parseInt(s, 10))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 16);
    if (parts.length === 12 * 8) return parts;
  }
  return Array.from({ length: 12 * 8 }, (_, idx) => {
    const y = Math.floor(idx / 12);
    const x = idx % 12;
    if (y === 7) return 1;
    if (y === 5 && x >= 3 && x <= 5) return 2;
    if (y === 6 && x === 9) return 3;
    return 0;
  });
}

export function saveTilemap(tiles: number[]): void {
  safeSet(KEY_TILEMAP, tiles.slice(0, 256).join(','));
}

export interface ManagedAsset {
  id: string;
  name: string;
  biome: string;
  bytes: number;
  loaded: boolean;
  pinned: boolean;
  lastUsedTick: number;
  refCount: number;
}

export interface AssetManagerStats {
  usedBytes: number;
  budgetBytes: number;
  loadedCount: number;
  evictions: number;
}

export class AssetManager {
  readonly budgetBytes = 2097152;
  private tick = 1;
  private evictions = 0;
  private assets: ManagedAsset[] = [
    { id: 'player_bowo_rig', name: 'Bowo 15-Bone Hero Rig', biome: 'shared', bytes: 48000, loaded: true, pinned: true, lastUsedTick: 1, refCount: 1 },
    { id: 'luma_ai_drone', name: 'Luma Companion Wisp', biome: 'shared', bytes: 16000, loaded: true, pinned: true, lastUsedTick: 1, refCount: 1 },
    { id: 'ui_touch_atlas', name: '1024x1024 ETC2/ASTC Atlas', biome: 'shared', bytes: 28000, loaded: true, pinned: true, lastUsedTick: 1, refCount: 1 },
    { id: 'env_dawn_village', name: 'Desa Fajar Biome', biome: 'level1', bytes: 180000, loaded: true, pinned: false, lastUsedTick: 1, refCount: 1 },
    { id: 'mob_slime_pack', name: 'Shadow Slime Sprites', biome: 'level1', bytes: 64000, loaded: true, pinned: false, lastUsedTick: 1, refCount: 1 },
    { id: 'env_storm_bridge', name: 'Jembatan Badai Biome', biome: 'level2', bytes: 210000, loaded: false, pinned: false, lastUsedTick: 0, refCount: 0 },
    { id: 'mob_wisp_sentinel', name: 'Wisp & Sentinel Pack', biome: 'level2', bytes: 96000, loaded: false, pinned: false, lastUsedTick: 0, refCount: 0 },
    { id: 'env_menara_kala', name: 'Menara Kala Obsidian', biome: 'level3', bytes: 260000, loaded: false, pinned: false, lastUsedTick: 0, refCount: 0 },
    { id: 'boss_kala_3phase', name: 'Boss Kala 3-Phase Rig', biome: 'level3', bytes: 148000, loaded: false, pinned: false, lastUsedTick: 0, refCount: 0 },
  ];

  listAssets(): ManagedAsset[] {
    return this.assets.map((a) => ({ ...a }));
  }

  getUsedBytes(): number {
    return this.assets.filter((a) => a.loaded).reduce((acc, a) => acc + a.bytes, 0);
  }

  getStats(): AssetManagerStats {
    return {
      usedBytes: this.getUsedBytes(),
      budgetBytes: this.budgetBytes,
      loadedCount: this.assets.filter((a) => a.loaded).length,
      evictions: this.evictions,
    };
  }

  setPinned(id: string, pinned: boolean): void {
    const found = this.assets.find((a) => a.id === id);
    if (found) found.pinned = pinned;
  }

  registerGeneratedAsset(id: string, name: string, biome = 'generated', bytes = 24000): void {
    this.tick += 1;
    const existing = this.assets.find((a) => a.id === id);
    if (existing) {
      existing.loaded = true;
      existing.lastUsedTick = this.tick;
      existing.refCount += 1;
    } else {
      this.assets.push({ id, name, biome, bytes, loaded: true, pinned: false, lastUsedTick: this.tick, refCount: 1 });
    }
    this.enforceBudget();
  }

  loadLevelBundle(level: number): { loaded: string[]; unloaded: string[] } {
    this.tick += 1;
    const targetBiome = `level${Math.min(3, Math.max(1, level))}`;
    const loaded: string[] = [];
    const unloaded: string[] = [];
    for (const a of this.assets) {
      if (a.biome.startsWith('level') && a.biome !== targetBiome && a.loaded && !a.pinned) {
        a.loaded = false;
        a.refCount = 0;
        unloaded.push(a.id);
      }
    }
    for (const a of this.assets) {
      if (a.biome === 'shared' || a.biome === targetBiome) {
        a.loaded = true;
        a.lastUsedTick = this.tick;
        a.refCount = Math.max(1, a.refCount);
        loaded.push(a.id);
      }
    }
    this.enforceBudget();
    return { loaded, unloaded };
  }

  unloadUnused(): string[] {
    const unloaded: string[] = [];
    for (const a of this.assets) {
      if (a.loaded && !a.pinned && a.biome !== 'shared') {
        a.loaded = false;
        a.refCount = 0;
        unloaded.push(a.id);
      }
    }
    return unloaded;
  }

  private enforceBudget(): void {
    while (this.getUsedBytes() > this.budgetBytes) {
      const candidates = this.assets.filter((a) => a.loaded && !a.pinned);
      if (candidates.length === 0) break;
      candidates.sort((a, b) => a.lastUsedTick - b.lastUsedTick);
      candidates[0].loaded = false;
      candidates[0].refCount = 0;
      this.evictions += 1;
    }
  }
}
