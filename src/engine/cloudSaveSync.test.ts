import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OfflineFirstCloudSaveManager,
  computeCloudSaveChecksum,
  createDefaultCloudSaveRecord,
  isCloudSaveChecksumValid,
  mergeCloudSaveRecords,
  normalizeUnlockedLevels,
  sanitizeCloudSaveRecord,
  type CloudSaveRecord,
  type CloudSaveRemoteTransport,
} from './cloudSaveSync.ts';

function withMockBrowserEnv<T>(fn: () => Promise<T>): Promise<T> {
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const store = new Map<string, string>();
  (globalThis as { localStorage: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };

  return fn().finally(() => {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage: Storage }).localStorage = prevStorage as Storage;
    }
  });
}

test('computeCloudSaveChecksum & isCloudSaveChecksumValid detect tampering', () => {
  const base = createDefaultCloudSaveRecord();
  assert.equal(isCloudSaveChecksumValid(base), true);

  const tampered: CloudSaveRecord = {
    ...base,
    highScore: 999999,
  };
  assert.equal(isCloudSaveChecksumValid(tampered), false);

  const expectedChecksum = computeCloudSaveChecksum({
    slotId: base.slotId,
    title: base.title,
    styleId: base.styleId,
    level: base.level,
    unlockedLevels: base.unlockedLevels,
    highScore: base.highScore,
    bestScoreStory: base.bestScoreStory,
    bestScoreArena: base.bestScoreArena,
    bestScoreSandbox: base.bestScoreSandbox,
    hp: base.hp,
    maxHp: base.maxHp,
    shardsCollected: base.shardsCollected,
    syncVersion: base.syncVersion,
  });
  assert.equal(base.checksum, expectedChecksum);
});

test('mergeCloudSaveRecords monotonically preserves unlocks and best mode scores', () => {
  const localRec = sanitizeCloudSaveRecord({
    ...createDefaultCloudSaveRecord(),
    level: 2,
    unlockedLevels: [1, 2],
    highScore: 450,
    bestScoreStory: 450,
    bestScoreArena: 120,
    bestScoreSandbox: 310,
    syncVersion: 3,
    updatedAtIso: '2026-12-09T10:00:00.000Z',
  });

  const remoteRec = sanitizeCloudSaveRecord({
    ...createDefaultCloudSaveRecord(),
    level: 3,
    unlockedLevels: [1, 3],
    highScore: 600,
    bestScoreStory: 390,
    bestScoreArena: 600,
    bestScoreSandbox: 180,
    syncVersion: 5,
    updatedAtIso: '2026-12-09T11:00:00.000Z',
  });

  const merged = mergeCloudSaveRecords(localRec, remoteRec);
  assert.equal(merged.level, 3);
  assert.deepEqual(merged.unlockedLevels, [1, 2, 3]);
  assert.equal(merged.highScore, 600);
  assert.equal(merged.bestScoreStory, 450);
  assert.equal(merged.bestScoreArena, 600);
  assert.equal(merged.bestScoreSandbox, 310);
  assert.equal(merged.syncVersion, 5);
  assert.equal(merged.pendingSync, true, 'merged local per-mode score/unlock data must be uploaded even when aggregate high score and item counts do not increase');
  assert.equal(isCloudSaveChecksumValid(merged), true);
  assert.deepEqual(normalizeUnlockedLevels([3, 1, 2, 2], 2), [1, 2, 3]);
});

test('OfflineFirstCloudSaveManager queues offline progress and flushes when back online & signed in', async () => {
  await withMockBrowserEnv(async () => {
    const pushed: CloudSaveRecord[] = [];
    let unsubscribed = false;

    const transport: CloudSaveRemoteTransport = {
      isConfigured: () => true,
      fetchSaves: async () => [],
      pushSave: async (_uid, record) => {
        pushed.push(record);
      },
      subscribeSaves: () => () => {
        unsubscribed = true;
      },
    };

    const manager = new OfflineFirstCloudSaveManager();
    manager.setTransport(transport);
    manager.setOnlineState(false);

    const offlineRec = manager.recordGameplayProgress({
      mode: 'story',
      level: 2,
      score: 820,
      hp: 85,
      maxHp: 100,
      shardsCollected: 6,
    });
    assert.equal(offlineRec.pendingSync, true);
    assert.equal(manager.getSnapshot().status, 'offline_queued');
    assert.equal(pushed.length, 0);

    manager.setOnlineState(true);
    manager.setUser({ uid: 'user_abc', displayName: 'Bowo Player', photoUrl: null });
    await manager.flushNow();

    assert.ok(pushed.length >= 1, 'Expected queued offline progress to flush to cloud transport');
    assert.equal(pushed[pushed.length - 1]!.bestScoreStory, 820);
    assert.deepEqual(pushed[pushed.length - 1]!.unlockedLevels, [1, 2]);
    assert.equal(manager.getSnapshot().status, 'synced');
    assert.equal(manager.getSnapshot().record.pendingSync, false);

    // Flushing again with no changes should not trigger duplicate remote writes
    const countBefore = pushed.length;
    await manager.flushNow();
    assert.equal(pushed.length, countBefore);

    manager.setUser(null);
    assert.equal(unsubscribed, true);
  });
});


test('flushNow preserves gameplay progress recorded while an earlier snapshot is uploading', async () => {
  await withMockBrowserEnv(async () => {
    let resolvePush: (() => void) | undefined;
    const pushed: CloudSaveRecord[] = [];
    const transport: CloudSaveRemoteTransport = {
      isConfigured: () => true,
      fetchSaves: async () => [],
      pushSave: async (_uid, record) => {
        pushed.push(record);
        await new Promise<void>((resolve) => {
          resolvePush = resolve;
        });
      },
      subscribeSaves: () => () => {},
    };

    const manager = new OfflineFirstCloudSaveManager(transport);
    manager.setUser({ uid: 'user_race', displayName: 'Player', photoUrl: null });
    manager.setOnlineState(true);
    manager.recordGameplayProgress({ mode: 'story', score: 100, level: 2 });
    const firstFlush = manager.flushNow();

    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(pushed.length, 1, 'first immutable snapshot should begin uploading');

    manager.recordGameplayProgress({ mode: 'story', score: 250, level: 3 });
    assert.equal(manager.getSnapshot().record.bestScoreStory, 250);
    assert.equal(manager.getSnapshot().record.pendingSync, true);

    resolvePush?.();
    await firstFlush;

    assert.equal(manager.getSnapshot().record.bestScoreStory, 250);
    assert.equal(manager.getSnapshot().record.pendingSync, true, 'newer progress must remain queued after older upload completes');
    assert.notEqual(manager.getSnapshot().record.checksum, pushed[0]?.checksum);
    manager.dispose();
  });
});


test('local cloud saves are isolated between authenticated accounts', async () => {
  await withMockBrowserEnv(async () => {
    const transport: CloudSaveRemoteTransport = {
      isConfigured: () => true,
      fetchSaves: async () => [],
      pushSave: async () => {},
      subscribeSaves: () => () => {},
    };
    const manager = new OfflineFirstCloudSaveManager(transport);

    // Anonymous progress is adopted by the first account exactly once.
    manager.recordGameplayProgress({ mode: 'story', score: 777, level: 4 });
    manager.setUser({ uid: 'account_a', displayName: 'A', photoUrl: null });
    assert.equal(manager.getSnapshot().record.bestScoreStory, 777);

    // Signing out returns to the anonymous namespace, not account A's save.
    manager.setUser(null);
    assert.equal(manager.getSnapshot().record.bestScoreStory, 0);

    // New anonymous progress must not be silently merged into an existing account.
    manager.recordGameplayProgress({ mode: 'story', score: 999, level: 6 });
    manager.setUser({ uid: 'account_a', displayName: 'A', photoUrl: null });
    assert.equal(manager.getSnapshot().record.bestScoreStory, 777);

    // A different account must start from its own local namespace.
    manager.setUser(null);
    manager.setUser({ uid: 'account_b', displayName: 'B', photoUrl: null });
    assert.equal(manager.getSnapshot().record.bestScoreStory, 0);

    // Returning to account A restores A's own persisted save.
    manager.setUser({ uid: 'account_a', displayName: 'A', photoUrl: null });
    assert.equal(manager.getSnapshot().record.bestScoreStory, 777);
    manager.dispose();
  });
});

test('recordSettingsUpdate sanitizes, checkpoints, and syncs player settings offline-first', async () => {
  await withMockBrowserEnv(async () => {
    const pushed: CloudSaveRecord[] = [];
    const transport: CloudSaveRemoteTransport = {
      isConfigured: () => true,
      fetchSaves: async () => [],
      pushSave: async (_uid, record) => {
        pushed.push(record);
      },
      subscribeSaves: () => () => {},
    };

    const manager = new OfflineFirstCloudSaveManager(transport);
    manager.setOnlineState(false);

    const rec = manager.recordSettingsUpdate({
      eco30Fps: false,
      sunlightContrast: true,
      layoutMode: 'landscape',
      themePreference: 'dark',
      preferredDimension: '3D',
      qualityTier: 'high',
      audioVolume: 142, // should clamp to 100
      muted: true,
    });

    assert.equal(rec.settings.eco30Fps, false);
    assert.equal(rec.settings.sunlightContrast, true);
    assert.equal(rec.settings.layoutMode, 'landscape');
    assert.equal(rec.settings.themePreference, 'dark');
    assert.equal(rec.settings.preferredDimension, '3D');
    assert.equal(rec.settings.qualityTier, 'high');
    assert.equal(rec.settings.audioVolume, 100);
    assert.equal(rec.settings.muted, true);
    assert.equal(rec.pendingSync, true);
    assert.equal(isCloudSaveChecksumValid(rec), true);

    // Tampering with settings invalidates the checksum
    const tampered = { ...rec, settings: { ...rec.settings, audioVolume: 10 } };
    assert.equal(isCloudSaveChecksumValid(tampered), false);

    // Replaying identical settings must not bump syncVersion
    const versionBefore = rec.syncVersion;
    const repeated = manager.recordSettingsUpdate({ audioVolume: 100, muted: true });
    assert.equal(repeated.syncVersion, versionBefore);

    manager.setOnlineState(true);
    manager.setUser({ uid: 'user_settings', displayName: 'Player', photoUrl: null });
    await manager.flushNow();

    assert.ok(pushed.length >= 1);
    assert.equal(pushed[pushed.length - 1]!.settings.themePreference, 'dark');
    assert.equal(pushed[pushed.length - 1]!.settings.audioVolume, 100);
    assert.equal(manager.getSnapshot().status, 'synced');
    manager.dispose();
  });
});


test('stale cloud snapshots and errors from a previous account are ignored after account switch', async () => {
  await withMockBrowserEnv(async () => {
    const subscriptions = new Map<string, { onRecords: (records: CloudSaveRecord[]) => void; onError: (message: string) => void }>();
    const transport: CloudSaveRemoteTransport = {
      isConfigured: () => true,
      fetchSaves: async () => [],
      pushSave: async () => {},
      subscribeSaves: (uid, onRecords, onError) => {
        subscriptions.set(uid, { onRecords, onError });
        return () => {};
      },
    };
    const manager = new OfflineFirstCloudSaveManager(transport);
    manager.setUser({ uid: 'account_a', displayName: 'A', photoUrl: null });
    const oldAccountSubscription = subscriptions.get('account_a');
    assert.ok(oldAccountSubscription);

    manager.setUser({ uid: 'account_b', displayName: 'B', photoUrl: null });
    manager.recordGameplayProgress({ mode: 'story', score: 222, level: 2 });
    const accountBChecksum = manager.getSnapshot().record.checksum;

    // Simulate Firestore delivering an already-queued callback after unsubscribe.
    oldAccountSubscription!.onRecords([sanitizeCloudSaveRecord({
      ...createDefaultCloudSaveRecord(),
      highScore: 999_999,
      bestScoreStory: 999_999,
      syncVersion: 50,
      pendingSync: false,
    })]);
    oldAccountSubscription!.onError('stale account A error');

    assert.equal(manager.getSnapshot().user?.uid, 'account_b');
    assert.equal(manager.getSnapshot().record.checksum, accountBChecksum);
    assert.equal(manager.getSnapshot().record.bestScoreStory, 222);
    assert.notEqual(manager.getSnapshot().lastError, 'stale account A error');
    manager.dispose();
  });
});
