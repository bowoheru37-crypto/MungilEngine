import { computeChecksum } from './bytecode.ts';
import { clampInt, safeJsonStorageRead, safeJsonStorageWrite } from './runtime/core.ts';
import type { ArtStyleId } from './types.ts';

export type CloudSaveSlotId = 'primary' | 'slot_1' | 'slot_2' | 'slot_3';
export type CloudSyncConnectionStatus = 'idle' | 'syncing' | 'synced' | 'offline_queued' | 'error';

export interface CloudSaveUserSummary {
  uid: string;
  displayName: string;
  photoUrl: string | null;
}

export interface CloudSaveSettings {
  eco30Fps: boolean;
  sunlightContrast: boolean;
  layoutMode: 'auto' | 'portrait' | 'landscape';
  themePreference: 'system' | 'light' | 'dark';
  preferredDimension: '2D' | '2.5D' | '3D';
  qualityTier: 'low' | 'balanced' | 'high';
  audioVolume: number;
  muted: boolean;
}

export interface CloudSaveRecord {
  slotId: CloudSaveSlotId;
  title: string;
  styleId: ArtStyleId;
  level: number;
  unlockedLevels: number[];
  highScore: number;
  bestScoreStory: number;
  bestScoreArena: number;
  bestScoreSandbox: number;
  hp: number;
  maxHp: number;
  shardsCollected: number;
  settings: CloudSaveSettings;
  syncVersion: number;
  checksum: string;
  updatedAtIso: string;
  pendingSync: boolean;
}

export interface CloudSaveSyncSnapshot {
  status: CloudSyncConnectionStatus;
  online: boolean;
  firebaseReady: boolean;
  user: CloudSaveUserSummary | null;
  record: CloudSaveRecord;
  lastSyncedAtIso: string | null;
  lastError: string | null;
}

export interface CloudSaveRemoteTransport {
  readonly isConfigured: () => boolean;
  readonly fetchSaves: (uid: string) => Promise<CloudSaveRecord[]>;
  readonly pushSave: (uid: string, record: CloudSaveRecord) => Promise<void>;
  readonly subscribeSaves: (
    uid: string,
    onRecords: (records: CloudSaveRecord[]) => void,
    onError: (message: string) => void
  ) => () => void;
}

const VALID_ART_STYLES = new Set<string>([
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

const VALID_SLOT_IDS = new Set<string>(['primary', 'slot_1', 'slot_2', 'slot_3']);
const VALID_LAYOUT_MODES = new Set<string>(['auto', 'portrait', 'landscape']);
const VALID_THEMES = new Set<string>(['system', 'light', 'dark']);
const VALID_DIMENSIONS = new Set<string>(['2D', '2.5D', '3D']);
const VALID_QUALITY_TIERS = new Set<string>(['low', 'balanced', 'high']);
const LOCAL_PRIMARY_KEY = 'mungil_cloud_save_primary_v1';
const LOCAL_OUTBOX_KEY = 'mungil_cloud_save_outbox_v1';

export function createDefaultCloudSaveSettings(): CloudSaveSettings {
  return {
    eco30Fps: true,
    sunlightContrast: false,
    layoutMode: 'auto',
    themePreference: 'system',
    preferredDimension: '2.5D',
    qualityTier: 'balanced',
    audioVolume: 85,
    muted: false,
  };
}

export function sanitizeCloudSaveSettings(raw: unknown, base?: CloudSaveSettings): CloudSaveSettings {
  const def = base ?? createDefaultCloudSaveSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...def };
  }
  const s = raw as Record<string, unknown>;
  return {
    eco30Fps: typeof s.eco30Fps === 'boolean' ? s.eco30Fps : def.eco30Fps,
    sunlightContrast: typeof s.sunlightContrast === 'boolean' ? s.sunlightContrast : def.sunlightContrast,
    layoutMode:
      typeof s.layoutMode === 'string' && VALID_LAYOUT_MODES.has(s.layoutMode)
        ? (s.layoutMode as CloudSaveSettings['layoutMode'])
        : def.layoutMode,
    themePreference:
      typeof s.themePreference === 'string' && VALID_THEMES.has(s.themePreference)
        ? (s.themePreference as CloudSaveSettings['themePreference'])
        : def.themePreference,
    preferredDimension:
      typeof s.preferredDimension === 'string' && VALID_DIMENSIONS.has(s.preferredDimension)
        ? (s.preferredDimension as CloudSaveSettings['preferredDimension'])
        : def.preferredDimension,
    qualityTier:
      typeof s.qualityTier === 'string' && VALID_QUALITY_TIERS.has(s.qualityTier)
        ? (s.qualityTier as CloudSaveSettings['qualityTier'])
        : def.qualityTier,
    audioVolume: clampInt(s.audioVolume, 0, 100, def.audioVolume),
    muted: typeof s.muted === 'boolean' ? s.muted : def.muted,
  };
}

export function normalizeUnlockedLevels(raw: unknown, currentLevel = 1): number[] {
  const set = new Set<number>([1, clampInt(currentLevel, 1, 99, 1)]);
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === 'number' && Number.isFinite(entry)) {
        set.add(clampInt(entry, 1, 99, 1));
      }
      if (set.size >= 32) break;
    }
  }
  return Array.from(set).sort((a, b) => a - b).slice(0, 32);
}

export function serializeCloudSaveSettings(settings: CloudSaveSettings): string {
  const clean = sanitizeCloudSaveSettings(settings);
  return [
    clean.eco30Fps ? '1' : '0',
    clean.sunlightContrast ? '1' : '0',
    clean.layoutMode,
    clean.themePreference,
    clean.preferredDimension,
    clean.qualityTier,
    clean.audioVolume,
    clean.muted ? '1' : '0',
  ].join(',');
}

export function computeCloudSaveChecksum(
  record: Omit<CloudSaveRecord, 'checksum' | 'updatedAtIso' | 'pendingSync' | 'settings'> & {
    settings?: CloudSaveSettings;
  }
): string {
  const settings = sanitizeCloudSaveSettings(record.settings);
  const payload = [
    record.slotId,
    record.title,
    record.styleId,
    record.level,
    record.unlockedLevels.join(','),
    record.highScore,
    record.bestScoreStory,
    record.bestScoreArena,
    record.bestScoreSandbox,
    record.hp,
    record.maxHp,
    record.shardsCollected,
    record.syncVersion,
    serializeCloudSaveSettings(settings),
  ].join('|');
  const hex = computeChecksum(payload).replace(/[^a-fA-F0-9]/g, '');
  return (hex + '00000000').slice(0, 16);
}

export function createDefaultCloudSaveRecord(): CloudSaveRecord {
  const base = {
    slotId: 'primary' as CloudSaveSlotId,
    title: 'Bowo: Penjaga Cahaya',
    styleId: 'pixel' as ArtStyleId,
    level: 1,
    unlockedLevels: [1],
    highScore: 0,
    bestScoreStory: 0,
    bestScoreArena: 0,
    bestScoreSandbox: 0,
    hp: 100,
    maxHp: 100,
    shardsCollected: 0,
    settings: createDefaultCloudSaveSettings(),
    syncVersion: 1,
  };
  return {
    ...base,
    checksum: computeCloudSaveChecksum(base),
    updatedAtIso: new Date(0).toISOString(),
    pendingSync: false,
  };
}

export function sanitizeCloudSaveRecord(raw: unknown): CloudSaveRecord {
  const def = createDefaultCloudSaveRecord();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;
  const slotId: CloudSaveSlotId =
    typeof r.slotId === 'string' && VALID_SLOT_IDS.has(r.slotId) ? (r.slotId as CloudSaveSlotId) : 'primary';
  const rawTitle = typeof r.title === 'string' ? r.title.trim().slice(0, 120) : def.title;
  const title = rawTitle.length > 0 ? rawTitle : def.title;
  const styleId: ArtStyleId =
    typeof r.styleId === 'string' && VALID_ART_STYLES.has(r.styleId) ? (r.styleId as ArtStyleId) : 'pixel';
  const level = clampInt(r.level, 1, 99, 1);
  const unlockedLevels = normalizeUnlockedLevels(r.unlockedLevels, level);
  const bestScoreStory = clampInt(r.bestScoreStory, 0, 999_999_999, 0);
  const bestScoreArena = clampInt(r.bestScoreArena, 0, 999_999_999, 0);
  const bestScoreSandbox = clampInt(r.bestScoreSandbox, 0, 999_999_999, 0);
  const highScore = Math.max(
    clampInt(r.highScore, 0, 999_999_999, 0),
    bestScoreStory,
    bestScoreArena,
    bestScoreSandbox
  );
  const maxHp = clampInt(r.maxHp, 1, 9999, 100);
  const hp = clampInt(r.hp, 0, maxHp, maxHp);
  const shardsCollected = clampInt(r.shardsCollected, 0, 9999, 0);
  const settings = sanitizeCloudSaveSettings(r.settings, def.settings);
  const syncVersion = clampInt(r.syncVersion, 1, 999_999_999, 1);

  const normalizedBase = {
    slotId,
    title,
    styleId,
    level,
    unlockedLevels,
    highScore,
    bestScoreStory,
    bestScoreArena,
    bestScoreSandbox,
    hp,
    maxHp,
    shardsCollected,
    settings,
    syncVersion,
  };
  const updatedAtIso =
    typeof r.updatedAtIso === 'string' && !Number.isNaN(Date.parse(r.updatedAtIso))
      ? r.updatedAtIso
      : new Date().toISOString();

  return {
    ...normalizedBase,
    checksum: computeCloudSaveChecksum(normalizedBase),
    updatedAtIso,
    pendingSync: Boolean(r.pendingSync),
  };
}

/**
 * Verifies integrity of a persisted local CloudSaveRecord before loading it.
 */
export function isCloudSaveChecksumValid(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.checksum !== 'string' || !/^[a-fA-F0-9]{8,64}$/.test(r.checksum)) return false;
  const sanitized = sanitizeCloudSaveRecord(raw);
  return sanitized.checksum.toLowerCase() === r.checksum.toLowerCase();
}

/**
 * Monotonic conflict-free merge across local offline state and Firestore cloud state:
 * - Level unlocks & high scores never regress.
 * - Newest syncVersion / updatedAt wins mutable title/style/HP/checkpoint/settings fields.
 */
export function mergeCloudSaveRecords(localRaw: CloudSaveRecord, remoteRaw: CloudSaveRecord): CloudSaveRecord {
  const local = sanitizeCloudSaveRecord(localRaw);
  const remote = sanitizeCloudSaveRecord(remoteRaw);

  const localTime = Date.parse(local.updatedAtIso) || 0;
  const remoteTime = Date.parse(remote.updatedAtIso) || 0;
  const preferLocalMutable =
    local.syncVersion > remote.syncVersion ||
    (local.syncVersion === remote.syncVersion && localTime >= remoteTime);

  const newer = preferLocalMutable ? local : remote;
  const unlockedLevels = normalizeUnlockedLevels(
    [...local.unlockedLevels, ...remote.unlockedLevels],
    Math.max(local.level, remote.level)
  );
  const bestScoreStory = Math.max(local.bestScoreStory, remote.bestScoreStory);
  const bestScoreArena = Math.max(local.bestScoreArena, remote.bestScoreArena);
  const bestScoreSandbox = Math.max(local.bestScoreSandbox, remote.bestScoreSandbox);
  const highScore = Math.max(local.highScore, remote.highScore, bestScoreStory, bestScoreArena, bestScoreSandbox);
  const maxVersion = Math.max(local.syncVersion, remote.syncVersion);

  const base = {
    slotId: newer.slotId,
    title: newer.title,
    styleId: newer.styleId,
    level: Math.max(1, Math.min(99, newer.level)),
    unlockedLevels,
    highScore,
    bestScoreStory,
    bestScoreArena,
    bestScoreSandbox,
    hp: newer.hp,
    maxHp: newer.maxHp,
    shardsCollected: newer.shardsCollected,
    settings: sanitizeCloudSaveSettings(newer.settings),
    syncVersion: maxVersion,
  };

  return {
    ...base,
    checksum: computeCloudSaveChecksum(base),
    updatedAtIso: new Date(Math.max(localTime, remoteTime)).toISOString(),
    // Re-upload whenever the merged payload differs from the remote record.
    // Count-only comparisons miss equal-length unlock changes and per-mode score gains.
    pendingSync: local.pendingSync || computeCloudSaveChecksum(base) !== remote.checksum,
  };
}

export interface ProgressUpdateInput {
  mode: 'story' | 'arena' | 'sandbox';
  score: number;
  level?: number;
  unlockedLevel?: number;
  hp?: number;
  maxHp?: number;
  shardsCollected?: number;
  title?: string;
  styleId?: ArtStyleId;
  settings?: Partial<CloudSaveSettings>;
}

export class OfflineFirstCloudSaveManager {
  private record: CloudSaveRecord;
  private storageScope = 'anonymous';
  private status: CloudSyncConnectionStatus = 'idle';
  private online: boolean;
  private user: CloudSaveUserSummary | null = null;
  private transport: CloudSaveRemoteTransport | null = null;
  private unsubscribeRemote: (() => void) | null = null;
  private remoteSubscriptionEpoch = 0;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPushedChecksum = '';
  private flushInProgress = false;
  private lastSyncedAtIso: string | null = null;
  private lastError: string | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(transport?: CloudSaveRemoteTransport) {
    this.online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    this.transport = transport ?? null;
    this.record = this.loadLocalRecord();
    if (this.record.pendingSync) {
      this.status = 'offline_queued';
    }
  }

  private scopedStorageKey(base: string, scope = this.storageScope): string {
    return scope === 'anonymous' ? base : `${base}_${encodeURIComponent(scope)}`;
  }

  private hasLocalRecord(scope: string): boolean {
    return safeJsonStorageRead<unknown>(this.scopedStorageKey(LOCAL_PRIMARY_KEY, scope)) !== null;
  }

  private loadLocalRecord(scope = this.storageScope): CloudSaveRecord {
    const raw = safeJsonStorageRead<unknown>(this.scopedStorageKey(LOCAL_PRIMARY_KEY, scope));
    const outbox = safeJsonStorageRead<{ pending?: boolean }>(this.scopedStorageKey(LOCAL_OUTBOX_KEY, scope));
    if (raw && isCloudSaveChecksumValid(raw)) {
      const rec = sanitizeCloudSaveRecord(raw);
      return {
        ...rec,
        pendingSync: Boolean(outbox?.pending || rec.pendingSync),
      };
    }
    return createDefaultCloudSaveRecord();
  }

  private persistLocal(): void {
    safeJsonStorageWrite(this.scopedStorageKey(LOCAL_PRIMARY_KEY), this.record);
    safeJsonStorageWrite(this.scopedStorageKey(LOCAL_OUTBOX_KEY), {
      pending: this.record.pendingSync,
      updatedAtIso: this.record.updatedAtIso,
    });
  }

  private notify(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        // isolate subscriber failures
      }
    }
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  setTransport(transport: CloudSaveRemoteTransport): void {
    this.transport = transport;
    if (this.user && this.online) {
      this.attachRemoteSync(this.user);
    }
    this.notify();
  }

  setOnlineState(isOnline: boolean): void {
    if (this.online === isOnline) return;
    this.online = isOnline;
    if (!isOnline) {
      this.status = this.record.pendingSync ? 'offline_queued' : 'idle';
      this.notify();
      return;
    }
    if (this.user && this.record.pendingSync) {
      void this.flushNow();
    } else {
      this.notify();
    }
  }

  setUser(user: CloudSaveUserSummary | null): void {
    if (this.user?.uid === user?.uid) return;
    this.user = user;
    // Invalidate callbacks already queued by the previous account before detaching.
    this.remoteSubscriptionEpoch += 1;
    this.unsubscribeRemote?.();
    this.unsubscribeRemote = null;
    this.lastPushedChecksum = '';
    this.lastError = null;

    if (!user) {
      // Never expose an authenticated account's local save to the signed-out state.
      this.storageScope = 'anonymous';
      this.record = this.loadLocalRecord('anonymous');
      this.status = this.record.pendingSync ? 'offline_queued' : 'idle';
      this.notify();
      return;
    }

    const accountHasLocalRecord = this.hasLocalRecord(user.uid);
    if (this.storageScope === 'anonymous' && !accountHasLocalRecord) {
      // First sign-in adopts existing anonymous progress once, then clears the
      // anonymous slot so it cannot be copied into a different account later.
      const anonymousRecord = this.record;
      this.storageScope = user.uid;
      this.record = { ...anonymousRecord, pendingSync: true };
      safeJsonStorageWrite(LOCAL_PRIMARY_KEY, createDefaultCloudSaveRecord());
      safeJsonStorageWrite(LOCAL_OUTBOX_KEY, { pending: false, updatedAtIso: new Date(0).toISOString() });
    } else {
      // An existing account save takes precedence over stale anonymous data.
      // Clear that namespace before another account can ever adopt it.
      if (this.storageScope === 'anonymous') {
        safeJsonStorageWrite(LOCAL_PRIMARY_KEY, createDefaultCloudSaveRecord());
        safeJsonStorageWrite(LOCAL_OUTBOX_KEY, { pending: false, updatedAtIso: new Date(0).toISOString() });
      }
      // Switching accounts loads only that account's namespace; never merge A into B.
      this.storageScope = user.uid;
      this.record = this.loadLocalRecord(user.uid);
    }

    this.persistLocal();
    this.attachRemoteSync(user);
    this.notify();
  }

  private attachRemoteSync(user: CloudSaveUserSummary): void {
    this.unsubscribeRemote?.();
    this.unsubscribeRemote = null;
    const subscriptionEpoch = ++this.remoteSubscriptionEpoch;
    const isCurrentSubscription = (): boolean =>
      this.remoteSubscriptionEpoch === subscriptionEpoch &&
      this.user?.uid === user.uid &&
      this.storageScope === user.uid;
    if (!this.transport || !this.transport.isConfigured()) return;

    this.status = 'syncing';
    this.unsubscribeRemote = this.transport.subscribeSaves(
      user.uid,
      (remoteRecords) => {
        // Unsubscribe cannot retract a callback already queued by the SDK.
        // Ignore stale snapshots so one account can never overwrite another account's local state.
        if (!isCurrentSubscription()) return;
        const remotePrimary = remoteRecords.find((r) => r.slotId === 'primary') ?? remoteRecords[0];
        if (remotePrimary) {
          this.lastPushedChecksum = remotePrimary.checksum;
          const merged = mergeCloudSaveRecords(this.record, remotePrimary);
          this.record = merged;
          this.persistLocal();
          if (merged.pendingSync && this.online) {
            this.scheduleFlush(1200);
          } else {
            this.status = 'synced';
            this.lastSyncedAtIso = new Date().toISOString();
          }
        } else if (this.online) {
          this.scheduleFlush(1200);
        }
        this.lastError = null;
        this.notify();
      },
      (errMessage) => {
        if (!isCurrentSubscription()) return;
        this.lastError = errMessage;
        this.status = this.online ? 'error' : 'offline_queued';
        this.notify();
      }
    );
  }

  recordGameplayProgress(input: ProgressUpdateInput): CloudSaveRecord {
    const score = clampInt(input.score, 0, 999_999_999, 0);
    const level = clampInt(input.level ?? this.record.level, 1, 99, this.record.level);
    const unlockedCandidate = clampInt(input.unlockedLevel ?? level, 1, 99, level);
    const unlockedLevels = normalizeUnlockedLevels(
      [...this.record.unlockedLevels, level, unlockedCandidate],
      level
    );

    const bestScoreStory =
      input.mode === 'story' ? Math.max(this.record.bestScoreStory, score) : this.record.bestScoreStory;
    const bestScoreArena =
      input.mode === 'arena' ? Math.max(this.record.bestScoreArena, score) : this.record.bestScoreArena;
    const bestScoreSandbox =
      input.mode === 'sandbox' ? Math.max(this.record.bestScoreSandbox, score) : this.record.bestScoreSandbox;
    const highScore = Math.max(this.record.highScore, score, bestScoreStory, bestScoreArena, bestScoreSandbox);

    const maxHp = clampInt(input.maxHp ?? this.record.maxHp, 1, 9999, this.record.maxHp);
    const hp = clampInt(input.hp ?? this.record.hp, 0, maxHp, this.record.hp);
    const shardsCollected = clampInt(
      input.shardsCollected ?? this.record.shardsCollected,
      0,
      9999,
      this.record.shardsCollected
    );
    const title =
      typeof input.title === 'string' && input.title.trim().length > 0
        ? input.title.trim().slice(0, 120)
        : this.record.title;
    const styleId: ArtStyleId =
      input.styleId && VALID_ART_STYLES.has(input.styleId) ? input.styleId : this.record.styleId;

    const settings = sanitizeCloudSaveSettings(
      input.settings ? { ...this.record.settings, ...input.settings } : this.record.settings,
      this.record.settings
    );

    const candidateBase = {
      slotId: 'primary' as CloudSaveSlotId,
      title,
      styleId,
      level,
      unlockedLevels,
      highScore,
      bestScoreStory,
      bestScoreArena,
      bestScoreSandbox,
      hp,
      maxHp,
      shardsCollected,
      settings,
      syncVersion: this.record.syncVersion,
    };

    const nextChecksum = computeCloudSaveChecksum({
      ...candidateBase,
      syncVersion: this.record.syncVersion + 1,
    });
    const currentComparable = computeCloudSaveChecksum({
      ...candidateBase,
      syncVersion: this.record.syncVersion,
    });
    if (currentComparable === this.record.checksum) {
      return this.record;
    }

    const bumped = {
      ...candidateBase,
      syncVersion: this.record.syncVersion + 1,
    };
    this.record = {
      ...bumped,
      checksum: nextChecksum,
      updatedAtIso: new Date().toISOString(),
      pendingSync: true,
    };
    this.persistLocal();

    if (this.user && this.online && this.transport?.isConfigured()) {
      this.status = 'syncing';
      this.scheduleFlush(1500);
    } else {
      this.status = 'offline_queued';
    }

    this.notify();
    return this.record;
  }

  recordSettingsUpdate(partial: Partial<CloudSaveSettings>): CloudSaveRecord {
    const settings = sanitizeCloudSaveSettings(
      { ...this.record.settings, ...partial },
      this.record.settings
    );
    const candidateBase = {
      slotId: this.record.slotId,
      title: this.record.title,
      styleId: this.record.styleId,
      level: this.record.level,
      unlockedLevels: this.record.unlockedLevels,
      highScore: this.record.highScore,
      bestScoreStory: this.record.bestScoreStory,
      bestScoreArena: this.record.bestScoreArena,
      bestScoreSandbox: this.record.bestScoreSandbox,
      hp: this.record.hp,
      maxHp: this.record.maxHp,
      shardsCollected: this.record.shardsCollected,
      settings,
      syncVersion: this.record.syncVersion,
    };
    const currentComparable = computeCloudSaveChecksum(candidateBase);
    if (currentComparable === this.record.checksum) {
      return this.record;
    }
    const nextVersion = this.record.syncVersion + 1;
    const bumped = {
      ...candidateBase,
      syncVersion: nextVersion,
    };
    this.record = {
      ...bumped,
      checksum: computeCloudSaveChecksum(bumped),
      updatedAtIso: new Date().toISOString(),
      pendingSync: true,
    };
    this.persistLocal();

    if (this.user && this.online && this.transport?.isConfigured()) {
      this.status = 'syncing';
      this.scheduleFlush(1500);
    } else {
      this.status = 'offline_queued';
    }

    this.notify();
    return this.record;
  }

  private scheduleFlush(delayMs = 1500): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
    }
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushNow();
    }, delayMs);
  }

  async flushNow(): Promise<{ ok: boolean; reason?: string }> {
    if (!this.user) {
      this.status = this.record.pendingSync ? 'offline_queued' : 'idle';
      this.notify();
      return { ok: false, reason: 'SIGN_IN_REQUIRED' };
    }
    if (!this.online) {
      this.status = 'offline_queued';
      this.notify();
      return { ok: false, reason: 'OFFLINE_QUEUED' };
    }
    if (!this.transport || !this.transport.isConfigured()) {
      this.status = 'offline_queued';
      this.notify();
      return { ok: false, reason: 'REMOTE_TRANSPORT_UNAVAILABLE' };
    }
    if (!this.record.pendingSync && this.lastPushedChecksum === this.record.checksum) {
      this.status = 'synced';
      this.notify();
      return { ok: true };
    }

    if (this.flushInProgress) {
      return { ok: false, reason: 'SYNC_IN_PROGRESS' };
    }

    this.flushInProgress = true;
    const uid = this.user.uid;
    const snapshot = this.record;
    const pushedChecksum = snapshot.checksum;
    this.status = 'syncing';
    this.lastError = null;
    this.notify();

    try {
      await this.transport.pushSave(uid, snapshot);
      // Authentication or gameplay state may change while the network write is pending.
      if (this.user?.uid !== uid) {
        return { ok: false, reason: 'AUTH_CONTEXT_CHANGED' };
      }
      this.lastPushedChecksum = pushedChecksum;
      if (this.record.checksum === pushedChecksum) {
        this.record = { ...this.record, pendingSync: false };
        this.status = 'synced';
        this.lastSyncedAtIso = new Date().toISOString();
      } else {
        // Never clear a newer local update just because an older snapshot finished uploading.
        this.record = { ...this.record, pendingSync: true };
        this.status = 'syncing';
      }
      this.persistLocal();
      this.notify();
      if (this.record.pendingSync && this.online) this.scheduleFlush(0);
      return { ok: true };
    } catch (err) {
      if (this.user?.uid !== uid) {
        return { ok: false, reason: 'AUTH_CONTEXT_CHANGED' };
      }
      const msg = err instanceof Error ? err.message : 'CLOUD_SYNC_FAILED';
      this.lastError = msg.slice(0, 200);
      this.status = this.online ? 'error' : 'offline_queued';
      this.notify();
      return { ok: false, reason: this.lastError };
    } finally {
      this.flushInProgress = false;
    }
  }

  getSnapshot(): CloudSaveSyncSnapshot {
    return {
      status: this.status,
      online: this.online,
      firebaseReady: Boolean(this.transport?.isConfigured()),
      user: this.user,
      record: this.record,
      lastSyncedAtIso: this.lastSyncedAtIso,
      lastError: this.lastError,
    };
  }

  dispose(): void {
    this.remoteSubscriptionEpoch += 1;
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.unsubscribeRemote?.();
    this.unsubscribeRemote = null;
  }
}

export const cloudSaveManager = new OfflineFirstCloudSaveManager();
