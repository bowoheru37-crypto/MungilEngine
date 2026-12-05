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
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));
  const raw: SaveSlotData = {
    version: '7.0.0',
    slotId: params.slotId,
    updatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    gameTitle: (params.gameTitle || 'Bowo: Penjaga Cahaya').slice(0, 64),
    level: clamp(params.level, 1, 3),
    hp: clamp(params.hp, 0, 100),
    energy: clamp(params.energy, 0, 100),
    coins: clamp(params.coins, 0, 9999),
    shards: clamp(params.shards, 0, 7),
    score: Math.max(0, Math.round(params.score)),
    kills: Math.max(0, Math.round(params.kills)),
    potions: clamp(params.potions, 0, 9),
    styleId: params.styleId,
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

export function parseAndMigrateSave(rawJson: string, fallbackSlotId = '1'): ParsedSaveResult {
  const obj = JSON.parse(rawJson) as Record<string, unknown>;
  const ver = typeof obj.version === 'string' ? obj.version : '6.1.0';
  const migrated = !ver.startsWith('7.');
  if (migrated) {
    const chapter = Number(obj.chapter ?? obj.level ?? 1) || 1;
    const hp = Number(obj.hp ?? 100);
    const coins = Number(obj.coins ?? 0) || 0;
    const shards = Number(obj.shards ?? 0) || 0;
    const score = Number(obj.score ?? 0) || 0;
    const converted = buildSavePayload({
      slotId: fallbackSlotId,
      gameTitle: 'Bowo: Penjaga Cahaya',
      level: chapter,
      hp: Number.isFinite(hp) ? hp : 100,
      energy: 100,
      coins,
      shards,
      score,
      kills: 0,
      potions: 2,
      styleId: 'pixel',
    });
    return { data: converted, migrated: true, checksumValid: true };
  }

  const decoded = obj as unknown as SaveSlotData;
  const expected = computeChecksum(
    `${decoded.version}|${decoded.slotId}|${decoded.level}|${decoded.hp}|${decoded.coins}|${decoded.shards}|${decoded.score}`
  );
  const valid = decoded.checksum === expected;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
  const clamped: SaveSlotData = {
    ...decoded,
    level: clamp(decoded.level, 1, 3),
    hp: clamp(decoded.hp, 0, 100),
    energy: clamp(decoded.energy, 0, 100),
    coins: clamp(decoded.coins, 0, 9999),
    shards: clamp(decoded.shards, 0, 7),
    potions: clamp(decoded.potions, 0, 9),
    score: Math.max(0, decoded.score || 0),
  };
  return { data: clamped, migrated: false, checksumValid: valid };
}

export function saveSlotLocal(slotId: string, payload: SaveSlotData): { ok: boolean; bytes: number } {
  const text = JSON.stringify(payload);
  safeSet(`${KEY_SAVE_PREFIX}${slotId}`, text);
  return { ok: true, bytes: new TextEncoder().encode(text).length };
}

export function loadSlotLocal(slotId: string): ParsedSaveResult | null {
  const raw = safeGet(`${KEY_SAVE_PREFIX}${slotId}`);
  if (!raw) return null;
  try {
    return parseAndMigrateSave(raw, slotId);
  } catch {
    return null;
  }
}

export function deleteSlotLocal(slotId: string): void {
  safeRemove(`${KEY_SAVE_PREFIX}${slotId}`);
}

export function exportSlotJson(slotId: string): string | null {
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
  try {
    return { ...DEFAULT_TOUCH_CONFIG, ...(JSON.parse(raw) as Partial<TouchControlConfig>) };
  } catch {
    return { ...DEFAULT_TOUCH_CONFIG };
  }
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
  try {
    return { ...fallback, ...(JSON.parse(raw) as Partial<AnalyticsSummary>) };
  } catch {
    return fallback;
  }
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
  try {
    return { ...fallback, ...(JSON.parse(raw) as Partial<AuthProfile>) };
  } catch {
    return fallback;
  }
}

export function saveAuthProfile(profile: AuthProfile): void {
  safeSet(KEY_AUTH, JSON.stringify(profile));
}

export function loadEventRules(): EventRuleSpec[] {
  const raw = safeGet(KEY_EVENT_RULES);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as EventRuleSpec[];
      if (Array.isArray(parsed)) return parsed;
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
  safeSet(KEY_EVENT_RULES, JSON.stringify(rules));
}

export function loadWizardGames(): WizardGameSpec[] {
  const raw = safeGet(KEY_WIZARD_GAMES);
  if (raw) {
    try {
      const list = JSON.parse(raw) as WizardGameSpec[];
      if (Array.isArray(list) && list.length > 0) return list;
    } catch {
      // fallback
    }
  }
  return [...STARTER_WIZARD_GAMES];
}

export function saveWizardGames(games: WizardGameSpec[]): void {
  safeSet(KEY_WIZARD_GAMES, JSON.stringify(games));
}

export function loadPixelGrid(size = 16): number[] {
  const raw = safeGet(KEY_PIXEL_GRID);
  if (raw) {
    const parts = raw.split(',').map((s) => parseInt(s, 10)).filter((n) => !Number.isNaN(n));
    if (parts.length === size * size) return parts;
  }
  return Array.from({ length: size * size }, (_, idx) => {
    const x = idx % size;
    const y = Math.floor(idx / size);
    return x >= 5 && x <= 10 && y >= 4 && y <= 11 ? 1 : 0;
  });
}

export function savePixelGrid(grid: number[]): void {
  safeSet(KEY_PIXEL_GRID, grid.join(','));
}

export function loadTilemap(): number[] {
  const raw = safeGet(KEY_TILEMAP);
  if (raw) {
    const parts = raw.split(',').map((s) => parseInt(s, 10)).filter((n) => !Number.isNaN(n));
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
  safeSet(KEY_TILEMAP, tiles.join(','));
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
