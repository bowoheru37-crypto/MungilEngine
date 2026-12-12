import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createMungilAudioBus } from '../engine/audio.ts';
import { createWebAudioSfxManager } from '../engine/sfxManager.ts';
import {
  analyzeDiagnosticConflicts,
  MungilDiagnostics,
  sanitizeDiagnosticText,
} from '../engine/diagnostics/mungilDiagnostics.ts';
import {
  parseDiagnosticsJsonl,
  PersistentBrowserLogStore,
  serializeDiagnosticsJsonl,
} from '../engine/diagnostics/logStorage.ts';
import {
  resolveConfinedLogPath,
  ServerDiagnosticLogStore,
} from '../engine/diagnostics/serverLogStore.ts';

function createMockAudioContext() {
  let state: AudioContextState = 'running';
  return {
    sampleRate: 48000,
    currentTime: 0,
    get state() {
      return state;
    },
    destination: {},
    createGain() {
      return {
        gain: { value: 1, setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
      };
    },
    createDynamicsCompressor() {
      return {
        threshold: { setValueAtTime() {} },
        knee: { setValueAtTime() {} },
        ratio: { setValueAtTime() {} },
        attack: { setValueAtTime() {} },
        release: { setValueAtTime() {} },
        connect() {},
        disconnect() {},
      };
    },
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
        onended: null as (() => void) | null,
      };
    },
    resume: async () => { state = 'running'; },
    suspend: async () => { state = 'suspended'; },
    close: async () => { state = 'closed'; },
  } as unknown as AudioContext;
}

test('sanitizeDiagnosticText redacts Bearer tokens, URLs, API keys, and control chars', () => {
  const dirty = 'Auth fail Bearer secret_token_12345 at https://evil.example/cb?key=1 AIzaSyDummyKey1234567890\n\x00';
  const clean = sanitizeDiagnosticText(dirty);
  assert.equal(clean.includes('secret_token_12345'), false);
  assert.equal(clean.includes('https://evil.example'), false);
  assert.equal(clean.includes('AIzaSyDummyKey1234567890'), false);
  assert.match(clean, /Bearer \[redacted\]/);
  assert.match(clean, /\[redacted-url\]/);
  assert.match(clean, /\[redacted-key\]/);
});

test('analyzeDiagnosticConflicts detects repeated errors, audio contention, asset conflicts, performance drops, compiler traps, and security rejections', () => {
  const diag = new MungilDiagnostics({ capacity: 64 });
  for (let i = 0; i < 3; i += 1) {
    diag.record({ category: 'runtime', severity: 'error', code: 'RUNTIME.TICK_FAIL', message: 'Step failed' });
  }
  diag.record({ category: 'audio', severity: 'warning', code: 'AUDIO.SFX_VOICE_DROP', message: 'Voice cap' });
  diag.record({ category: 'asset', severity: 'warning', code: 'ASSET.TIER_EVICTION', message: 'Evicted 2' });
  diag.record({ category: 'performance', severity: 'warning', code: 'PERF.FRAME_DROP', message: 'Slow tick', durationMs: 42 });
  diag.record({ category: 'compiler', severity: 'error', code: 'VM.GAS_EXCEEDED', message: 'Gas cap hit' });
  diag.record({ category: 'security', severity: 'warning', code: 'HTTP.ORIGIN_REJECTED', message: 'Origin blocked' });

  const report = diag.analyzeConflicts();
  const kinds = new Set(report.conflicts.map((c) => c.kind));
  assert.ok(kinds.has('repeated_error'));
  assert.ok(kinds.has('audio_contention'));
  assert.ok(kinds.has('asset_conflict'));
  assert.ok(kinds.has('performance_drop'));
  assert.ok(kinds.has('compiler_trap'));
  assert.ok(kinds.has('security_rejection'));
});

test('PersistentBrowserLogStore persists bounded logs across localStorage reload and filters safely', async () => {
  const storageMap = new Map<string, string>();
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = {
    get length() { return storageMap.size; },
    clear() { storageMap.clear(); },
    key(index: number) { return [...storageMap.keys()][index] ?? null; },
    getItem(key: string) { return storageMap.get(key) ?? null; },
    setItem(key: string, val: string) { storageMap.set(key, val); },
    removeItem(key: string) { storageMap.delete(key); },
  };

  try {
    const storeA = new PersistentBrowserLogStore({ maxEntries: 16, storageKey: 'test_diag_ls' });
    await storeA.init();
    assert.equal(storeA.getBackendMode(), 'localstorage');
    for (let i = 0; i < 20; i += 1) {
      await storeA.append({
        sequence: i + 1,
        timestamp: 1_700_000_000_000 + i,
        severity: i % 5 === 0 ? 'error' : 'info',
        category: i % 2 === 0 ? 'audio' : 'asset',
        code: `TEST.EV_${i}`,
        message: `Event ${i}`,
        fields: {},
      });
    }

    const storeB = new PersistentBrowserLogStore({ maxEntries: 16, storageKey: 'test_diag_ls' });
    const reloaded = await storeB.list();
    assert.equal(reloaded.length, 16);
    assert.equal(reloaded[0]?.code, 'TEST.EV_4');
    assert.equal(reloaded[15]?.code, 'TEST.EV_19');

    const filtered = await storeB.list({ severity: 'error', category: 'audio' });
    assert.ok(filtered.every((r) => r.severity === 'error' && r.category === 'audio'));

    const jsonl = serializeDiagnosticsJsonl(reloaded);
    const parsed = parseDiagnosticsJsonl(`${jsonl}\n{corrupt_json\n["array_ignored"]`);
    assert.equal(parsed.length, 16);

    await storeB.clear();
    assert.equal((await storeB.list()).length, 0);
  } finally {
    if (prevLs === undefined) delete (globalThis as { localStorage?: Storage }).localStorage;
    else (globalThis as { localStorage?: Storage }).localStorage = prevLs;
  }
});

test('ServerDiagnosticLogStore confines paths, rotates NDJSON files, survives disk reload, and scrubs secrets', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mungil-log-store-'));
  try {
    assert.throws(() => resolveConfinedLogPath(dir, '../escape.ndjson'), /INVALID_LOG_FILENAME/);
    assert.throws(() => resolveConfinedLogPath(dir, 'sub/bad.ndjson'), /INVALID_LOG_FILENAME/);

    const store = new ServerDiagnosticLogStore({
      baseDir: dir,
      maxFileBytes: 4096,
      maxMemoryRecords: 64,
    });
    for (let i = 0; i < 40; i += 1) {
      store.append({
        severity: i % 2 === 0 ? 'warning' : 'info',
        category: 'runtime',
        code: `SRV.EVENT_${i}`,
        message: `Entry ${i} Bearer top_secret_value_should_scrub`,
      }, 'server');
    }

    assert.ok(fs.existsSync(store.activeFilePath));
    assert.ok(fs.existsSync(store.archiveFilePath), 'NDJSON rotation must create archive file when maxFileBytes exceeded');

    const rawDisk = fs.readFileSync(store.activeFilePath, 'utf8');
    assert.equal(rawDisk.includes('top_secret_value_should_scrub'), false);

    const reloaded = new ServerDiagnosticLogStore({ baseDir: dir, maxFileBytes: 4096, maxMemoryRecords: 64 });
    const q = reloaded.query({ severity: 'warning', limit: 50 });
    assert.ok(q.events.length > 0);
    assert.equal(q.logFileName, 'mungil-diagnostics.ndjson');

    const beforeSeq = reloaded.query({ limit: 1 }).events[0]?.sequence ?? 0;
    const batch = reloaded.appendBatch([
      { sequence: 1, severity: 'info', category: 'audio', code: 'CLIENT.EV_1', message: 'Client batch item 1' },
      { sequence: 2, severity: 'warning', category: 'audio', code: 'CLIENT.EV_2', message: 'Client batch item 2' },
    ], 'client');
    assert.equal(batch.length, 2);
    assert.equal(batch[0]!.sequence, beforeSeq + 1);
    assert.equal(batch[1]!.sequence, beforeSeq + 2);
    assert.equal(batch[0]!.fields.clientSequence, 1);

    reloaded.clear();
    assert.equal(fs.existsSync(store.activeFilePath), false);
    assert.equal(fs.existsSync(store.archiveFilePath), false);

    // Duplicate sequences in pre-existing NDJSON on disk must normalize strictly monotonically.
    fs.writeFileSync(
      path.join(dir, 'dup.ndjson'),
      `${JSON.stringify({ sequence: 5, timestamp: 1000, severity: 'info', category: 'runtime', code: 'A', message: 'one', source: 'server' })}\n` +
      `${JSON.stringify({ sequence: 5, timestamp: 1001, severity: 'info', category: 'runtime', code: 'B', message: 'two', source: 'server' })}\n`,
      'utf8',
    );
    const dupStore = new ServerDiagnosticLogStore({ baseDir: dir, fileName: 'dup.ndjson' });
    const restored = dupStore.query({ limit: 10 }).events;
    assert.deepEqual(restored.map((e) => e.sequence), [5, 6]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Audio bus & SFX manager expose telegraph cues, sequencer metadata, and diagnostic saturation telemetry', async () => {
  const sfxEvents: Array<{ code: string; severity: string }> = [];
  const sfx = createWebAudioSfxManager({
    audioContextFactory: createMockAudioContext,
    maxVoices: 1,
    onDiagnostic: (ev) => sfxEvents.push({ code: ev.code, severity: ev.severity }),
  });
  sfx.unlock();
  assert.equal(sfx.playTelegraph(true), true);
  assert.equal(sfx.getStats().droppedVoices >= 1, true);
  assert.ok(sfxEvents.some((e) => e.code === 'AUDIO.SFX_VOICE_DROP'));
  sfx.dispose();

  const busEvents: Array<{ code: string; severity: string }> = [];
  const bus = createMungilAudioBus({
    audioContextFactory: createMockAudioContext,
    onDiagnostic: (ev) => busEvents.push({ code: ev.code, severity: ev.severity }),
  });
  bus.unlock();
  bus.setStyleTheme('cyberpunk');
  bus.setChapter(2);
  bus.playTelegraph(false);
  const stats = bus.getStats();
  assert.equal(stats.activeStyleId, 'cyberpunk');
  assert.equal(stats.chapter, 2);
  assert.equal(typeof stats.sequencerRunning, 'boolean');

  const oversized = new Uint8Array(16 * 1024 * 1024 + 4);
  const bgmRes = await bus.setCustomBgmFromBytes(oversized, 'audio/ogg');
  assert.equal(bgmRes.ok, false);
  assert.ok(busEvents.some((e) => e.code === 'AUDIO.CUSTOM_BGM_TOO_LARGE'));
  bus.dispose();
});
