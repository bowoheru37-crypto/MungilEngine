import assert from 'node:assert/strict';
import test from 'node:test';
import { createMungilAudioBus, dispatchBowoAudioEvents } from '../engine/audio';
import {
  captureArenaAudioSnapshot,
  computeShardStreakMultiplier,
  createWebAudioSfxManager,
  dispatchArenaAudioEvents,
  SFX_MAX_VOICES,
  SHARD_COMBO_WINDOW_MS,
  SHARD_MAX_COMBO_STEP,
} from '../engine/sfxManager';

interface RecordedOscillator {
  type: OscillatorType;
  startFreq: number | null;
  rampFreq: number | null;
  onended: (() => void) | null;
  disconnected: boolean;
}

interface RecordedBufferSource {
  bufferLength: number;
  onended: (() => void) | null;
  disconnected: boolean;
}

function makeRichFakeAudioContext(clockRef: { t: number }, withNoise = true) {
  const oscs: RecordedOscillator[] = [];
  const bufferSources: RecordedBufferSource[] = [];
  let closed = 0;

  const makeParam = (initial = 0, onRamp?: (val: number) => void, onSet?: (val: number) => void) => ({
    value: initial,
    setValueAtTime: (val: number) => {
      onSet?.(val);
    },
    exponentialRampToValueAtTime: (val: number) => {
      onRamp?.(val);
    },
    setTargetAtTime: () => undefined,
  });

  const base: Record<string, unknown> = {
    state: 'running' as AudioContextState,
    get currentTime() {
      return clockRef.t;
    },
    sampleRate: 44_100,
    destination: {},
    createGain: () => ({ gain: makeParam(1), connect: () => undefined, disconnect: () => undefined }),
    createDynamicsCompressor: () => ({
      threshold: makeParam(),
      knee: makeParam(),
      ratio: makeParam(),
      attack: makeParam(),
      release: makeParam(),
      connect: () => undefined,
      disconnect: () => undefined,
    }),
    createOscillator: () => {
      const rec: RecordedOscillator = {
        type: 'sine',
        startFreq: null,
        rampFreq: null,
        onended: null,
        disconnected: false,
      };
      oscs.push(rec);
      return {
        get type() {
          return rec.type;
        },
        set type(v: OscillatorType) {
          rec.type = v;
        },
        frequency: makeParam(
          440,
          (v) => {
            rec.rampFreq = v;
          },
          (v) => {
            if (rec.startFreq === null) rec.startFreq = v;
          }
        ),
        connect: () => undefined,
        disconnect: () => {
          rec.disconnected = true;
        },
        start: () => undefined,
        stop: () => undefined,
        set onended(fn: (() => void) | null) {
          rec.onended = fn;
        },
        get onended() {
          return rec.onended;
        },
      };
    },
    resume: async () => {
      base.state = 'running';
    },
    suspend: async () => {
      base.state = 'suspended';
    },
    close: async () => {
      closed += 1;
      base.state = 'closed';
    },
  };

  if (withNoise) {
    base.createBuffer = (_channels: number, length: number, sampleRate: number) => {
      const data = new Float32Array(length);
      return {
        sampleRate,
        length,
        getChannelData: () => data,
      };
    };
    base.createBufferSource = () => {
      const rec: RecordedBufferSource = {
        bufferLength: 0,
        onended: null,
        disconnected: false,
      };
      bufferSources.push(rec);
      let bufRef: { length?: number } | null = null;
      return {
        get buffer() {
          return bufRef;
        },
        set buffer(b: { length?: number } | null) {
          bufRef = b;
          rec.bufferLength = b?.length ?? 0;
        },
        connect: () => undefined,
        disconnect: () => {
          rec.disconnected = true;
        },
        start: () => undefined,
        stop: () => undefined,
        set onended(fn: (() => void) | null) {
          rec.onended = fn;
        },
        get onended() {
          return rec.onended;
        },
      };
    };
    base.createBiquadFilter = () => ({
      type: 'bandpass',
      frequency: makeParam(1200),
      Q: makeParam(1),
      connect: () => undefined,
      disconnect: () => undefined,
    });
  }

  return {
    ctx: base as unknown as AudioContext,
    oscs,
    bufferSources,
    getClosedCount: () => closed,
  };
}

test('WebAudioSfxManager synthesizes jump, layered noise attack, and escalating shard combo chimes cleanly', () => {
  const audioClock = { t: 0 };
  let simMs = 1000;
  const fake = makeRichFakeAudioContext(audioClock, true);

  const sfx = createWebAudioSfxManager({
    audioContextFactory: () => fake.ctx,
    nowMs: () => simMs,
  });

  sfx.unlock();
  assert.equal(sfx.getStats().compressorActive, true);
  assert.equal(sfx.getStats().maxVoices, SFX_MAX_VOICES);

  // Jump: rising pitch sweep across 2 harmonic oscillators
  assert.equal(sfx.playJump(1.0), true);
  assert.equal(fake.oscs.length, 2);
  assert.ok(fake.oscs[0]!.rampFreq! > fake.oscs[0]!.startFreq!);

  // Attack: blade oscillator harmonics + filtered white-noise air-whoosh buffer source
  assert.equal(sfx.playAttack(false), true);
  assert.equal(fake.oscs.length, 4);
  assert.ok(fake.oscs[2]!.rampFreq! < fake.oscs[2]!.startFreq!);
  assert.equal(fake.bufferSources.length, 1);
  assert.ok(fake.bufferSources[0]!.bufferLength > 256);

  // Shard 1 & Shard 2 inside combo window -> pitch escalates cleanly
  assert.equal(sfx.playShard(), true);
  const shard1Freq = fake.oscs[4]!.startFreq!;
  simMs += 400; // within SHARD_COMBO_WINDOW_MS
  assert.equal(sfx.playShard(), true);
  const shard2Freq = fake.oscs[7]!.startFreq!;
  assert.ok(shard2Freq > shard1Freq, 'rapid second shard must escalate pitch');
  assert.equal(sfx.getStats().shardStreak, 1);

  // Past combo window -> resets streak back to 0
  simMs += SHARD_COMBO_WINDOW_MS + 100;
  assert.equal(sfx.playShard(), true);
  assert.equal(sfx.getStats().shardStreak, 0);
  assert.ok(Math.abs(fake.oscs[10]!.startFreq! - shard1Freq) < 0.5);

  // Streak multiplier clamps cleanly at max step
  assert.equal(
    computeShardStreakMultiplier(SHARD_MAX_COMBO_STEP + 20),
    computeShardStreakMultiplier(SHARD_MAX_COMBO_STEP)
  );

  // Cleanup releases voices & closes context once
  fake.oscs[0]?.onended?.();
  assert.equal(fake.oscs[0]?.disconnected, true);
  fake.bufferSources[0]?.onended?.();
  assert.equal(fake.bufferSources[0]?.disconnected, true);

  sfx.dispose();
  sfx.dispose();
  assert.equal(fake.getClosedCount(), 1);
  assert.equal(sfx.playJump(), false);
});

test('WebAudioSfxManager enforces mute, volume clamping, debounce, voice cap, and minimal context fallback', () => {
  const audioClock = { t: 0 };
  let simMs = 500;
  const minimal = makeRichFakeAudioContext(audioClock, false); // no createBuffer / createBufferSource

  const sfx = createWebAudioSfxManager({
    audioContextFactory: () => minimal.ctx,
    maxVoices: 4,
    nowMs: () => simMs,
  });

  sfx.setVolume(2.5);
  assert.equal(sfx.getVolume(), 1);
  sfx.setVolume(-1);
  assert.equal(sfx.getVolume(), 0);
  sfx.setVolume(0.6);

  // Debounce drops rapid duplicate jump within 60ms window
  assert.equal(sfx.playJump(), true);
  simMs += 10;
  assert.equal(sfx.playJump(), false);

  // Minimal AudioContext without buffer API still plays attack tones gracefully
  simMs += 100;
  assert.equal(sfx.playAttack(true), true);
  assert.equal(minimal.bufferSources.length, 0);

  // Voice pool is now full at maxVoices=4 -> additional voice is bounded/dropped until one ends
  simMs += 200;
  assert.equal(sfx.playShard(), false);
  assert.ok(sfx.getStats().droppedVoices >= 1);
  minimal.oscs[0]?.onended?.();

  // Muting blocks new voices until unmuted
  assert.equal(sfx.toggleMuted(), true);
  simMs += 500;
  assert.equal(sfx.playShard(), false);
  assert.equal(sfx.toggleMuted(), false);
  simMs += 500;
  assert.equal(sfx.playShard(), true);
  sfx.dispose();
});

test('MungilAudioBus playAttack & playShard + dispatchArenaAudioEvents integrate seamlessly', () => {
  const audioClock = { t: 0 };
  const fake = makeRichFakeAudioContext(audioClock, true);
  const bus = createMungilAudioBus({ audioContextFactory: () => fake.ctx });
  bus.unlock();

  bus.playAttack(false);
  assert.equal(fake.oscs.length, 2);
  assert.equal(fake.bufferSources.length, 1);

  bus.playShard(0);
  assert.equal(fake.oscs.length, 5);

  // Story shard-only event routes to playShard (3 oscs), while coin+shard stays on coin path
  dispatchBowoAudioEvents(
    bus,
    {
      slash: false,
      hit: false,
      heavyHit: false,
      dash: false,
      heal: false,
      shard: true,
      coin: false,
      potion: false,
      gateOpened: false,
      levelUp: false,
      victory: false,
      gameover: false,
    },
    1
  );
  assert.equal(fake.oscs.length, 5, 'debounced shard within 40ms cooldown stays bounded');

  // Arena diff helper triggers exact events on shard, potion, enemy KO, player damage, and victory
  const calls: string[] = [];
  const spyBus = {
    playHit: (heavy?: boolean) => calls.push(heavy ? 'hit_heavy' : 'hit'),
    playEnemyHit: (defeated?: boolean) => calls.push(defeated ? 'enemy_ko' : 'enemy_hit'),
    playShard: () => calls.push('shard'),
    playCoin: () => calls.push('coin'),
    playPickup: (isPotion?: boolean) => calls.push(isPotion ? 'potion' : 'pickup'),
    playEnd: (victory: boolean) => calls.push(victory ? 'victory' : 'defeat'),
  };

  const before = captureArenaAudioSnapshot({
    status: 'playing',
    score: 0,
    player: { hp: 100 },
    enemies: [{ dead: false }],
    items: [
      { kind: 'shard', collected: false },
      { kind: 'potion', collected: false },
    ],
  });

  dispatchArenaAudioEvents(spyBus, before, {
    status: 'victory',
    score: 120,
    player: { hp: 82 },
    enemies: [{ dead: true }],
    items: [
      { kind: 'shard', collected: true },
      { kind: 'potion', collected: true },
    ],
  });

  assert.deepEqual(calls, ['shard', 'potion', 'enemy_ko', 'hit_heavy', 'victory']);
  bus.dispose();
});
