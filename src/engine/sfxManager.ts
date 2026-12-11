/**
 * Zero-Dependency Procedural Web Audio API Sound Effect Manager (MungilEngine V7).
 *
 * Synthesizes responsive, low-overhead sound effects purely in-browser via Web Audio API nodes:
 * - Player jumps (multi-harmonic rising lift sweep + subtle high shimmer + micro pitch variation)
 * - Player attacks (metallic blade pitch drop + optional band-passed white-noise air-whoosh transient)
 * - Shard collections (ascending crystalline triad sparkle with 2.5s combo streak pitch escalation)
 * - Combat hits, dash bursts, heal chimes, pickups, gate/chapter fanfare & UI clicks
 *
 * Designed for low-entry mobile hardware (Itel A70):
 * - Bounded voice concurrency (`maxVoices = 16`)
 * - Master `DynamicsCompressorNode` clipping protection
 * - Per-channel cooldown debouncing so rapid collisions never saturate audio channels
 * - Pre-generated reusable mono white-noise `AudioBuffer` (zero GC churn per attack)
 * - Graceful degradation on minimal `AudioContext` mocks or headless/autoplay-restricted browsers
 */

export const SFX_MAX_VOICES = 16;
export const SHARD_COMBO_WINDOW_MS = 2500;
export const SHARD_MAX_COMBO_STEP = 6;

export type SfxChannel =
  | 'jump'
  | 'attack'
  | 'shard'
  | 'coin'
  | 'hit'
  | 'enemyHit'
  | 'dash'
  | 'heal'
  | 'potion'
  | 'gate'
  | 'chapter'
  | 'telegraph'
  | 'end'
  | 'ui';

export interface SfxDiagnosticEvent {
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  fields?: Record<string, string | number | boolean>;
}

export interface WebAudioSfxStats {
  activeVoices: number;
  maxVoices: number;
  droppedVoices: number;
  sampleRate: number;
  state: AudioContextState | 'uninitialized';
  compressorActive: boolean;
  muted: boolean;
  volume: number;
  shardStreak: number;
  totalPlayed: number;
}

export interface WebAudioSfxManagerOptions {
  audioContextFactory?: () => AudioContext | null;
  maxVoices?: number;
  initialVolume?: number;
  initialMuted?: boolean;
  nowMs?: () => number;
  onDiagnostic?: (event: SfxDiagnosticEvent) => void;
}

export interface WebAudioSfxManager {
  unlock: () => void;
  suspend: () => void;
  resume: () => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => boolean;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  playJump: (pitchVariance?: number) => boolean;
  playAttack: (heavy?: boolean) => boolean;
  playShard: (comboHint?: number) => boolean;
  playCoin: () => boolean;
  playHit: (heavy?: boolean) => boolean;
  playEnemyHit: (defeated?: boolean) => boolean;
  playTelegraph: (boss?: boolean) => boolean;
  playDash: () => boolean;
  playHeal: () => boolean;
  playPickup: (isPotion?: boolean) => boolean;
  playGateOpen: () => boolean;
  playChapterClear: () => boolean;
  playEnd: (victory: boolean) => boolean;
  playUi: () => boolean;
  resetShardCombo: () => void;
  getStats: () => WebAudioSfxStats;
  dispose: () => void;
}

function clampFinite(raw: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, raw));
}

export function computeShardStreakMultiplier(streakIndex: number): number {
  const step = Math.max(0, Math.min(SHARD_MAX_COMBO_STEP, Math.floor(streakIndex)));
  // Chromatic/pentatonic gentle upward transposition (~1 semitone per shard in combo)
  return Math.pow(2, step / 12);
}

export function createWebAudioSfxManager(
  options: WebAudioSfxManagerOptions = {}
): WebAudioSfxManager {
  const maxVoices = Math.max(1, Math.min(64, Math.floor(options.maxVoices ?? SFX_MAX_VOICES)));
  const getNowMs = options.nowMs ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));

  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let compressor: DynamicsCompressorNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;

  let activeVoices = 0;
  let droppedVoices = 0;
  let totalPlayed = 0;
  let disposed = false;
  let appActive = true;
  let muted = options.initialMuted === true;
  let volume = clampFinite(options.initialVolume ?? 0.8, 0, 1, 0.8);

  let shardStreak = 0;
  let lastShardMs = -Infinity;
  let playIndex = 0;
  const lastChannelTriggerMs = new Map<SfxChannel, number>();

  function ensureContext(): AudioContext | null {
    if (disposed) return null;
    if (ctx) return ctx;
    try {
      let created: AudioContext | null = null;
      if (options.audioContextFactory) {
        created = options.audioContextFactory();
      } else if (typeof window !== 'undefined') {
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtor) {
          created = new AudioCtor({ latencyHint: 'interactive' });
        }
      }
      if (!created) return null;
      ctx = created;
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : volume;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-14, ctx.currentTime);
        comp.knee.setValueAtTime(16, ctx.currentTime);
        comp.ratio.setValueAtTime(6, ctx.currentTime);
        comp.attack.setValueAtTime(0.004, ctx.currentTime);
        comp.release.setValueAtTime(0.12, ctx.currentTime);
        masterGain.connect(comp);
        comp.connect(ctx.destination);
        compressor = comp;
      } else {
        masterGain.connect(ctx.destination);
      }
      return ctx;
    } catch {
      ctx = null;
      masterGain = null;
      compressor = null;
      options.onDiagnostic?.({
        severity: 'error',
        code: 'AUDIO.CONTEXT_INIT_FAILED',
        message: 'Failed to initialize Web Audio SFX context.',
      });
      return null;
    }
  }

  function ensureWhiteNoiseBuffer(ac: AudioContext): AudioBuffer | null {
    if (noiseBuffer) return noiseBuffer;
    if (typeof ac.createBuffer !== 'function') return null;
    try {
      const rate = clampFinite(ac.sampleRate || 44100, 8000, 96000, 44100);
      const length = Math.max(256, Math.floor(rate * 0.14));
      const buf = ac.createBuffer(1, length, rate);
      const data = buf.getChannelData(0);
      // Deterministic LCG white noise for crisp zero-allocation playback
      let seed = 0x5f3759df;
      for (let i = 0; i < length; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        const raw = (seed / 0xffffffff) * 2 - 1;
        // Fade tail smoothly to avoid clicks
        const env = 1 - i / length;
        data[i] = raw * env;
      }
      noiseBuffer = buf;
      return noiseBuffer;
    } catch {
      return null;
    }
  }

  function tryAcquireVoice(): boolean {
    if (activeVoices >= maxVoices) {
      droppedVoices += 1;
      if (droppedVoices === 1 || droppedVoices % 8 === 0) {
        options.onDiagnostic?.({
          severity: 'warning',
          code: 'AUDIO.SFX_VOICE_DROP',
          message: `SFX voice pool reached cap (${maxVoices}); voice dropped.`,
          fields: { droppedVoices, maxVoices },
        });
      }
      return false;
    }
    activeVoices += 1;
    return true;
  }

  function releaseVoice(): void {
    activeVoices = Math.max(0, activeVoices - 1);
  }

  function canTrigger(channel: SfxChannel, minGapMs: number): boolean {
    if (disposed || muted || !appActive) return false;
    const now = getNowMs();
    const prev = lastChannelTriggerMs.get(channel) ?? -Infinity;
    if (now - prev < minGapMs) return false;
    lastChannelTriggerMs.set(channel, now);
    return true;
  }

  function scheduleOsc(
    freq: number,
    endFreq: number | undefined,
    durSec: number,
    wave: OscillatorType,
    peakGain: number,
    delaySec = 0
  ): boolean {
    const ac = ensureContext();
    if (disposed || !ac || !masterGain || muted || !appActive) return false;
    if (!tryAcquireVoice()) return false;

    const safeDelay = clampFinite(delaySec, 0, 0.8, 0);
    const now = ac.currentTime + safeDelay;
    const safeStart = clampFinite(freq, 30, 14000, 440);
    const safeDur = clampFinite(durSec, 0.02, 2.5, 0.12);
    const safeGain = clampFinite(peakGain, 0.0001, 0.6, 0.14);

    let released = false;
    const done = () => {
      if (released) return;
      released = true;
      releaseVoice();
    };

    try {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(safeStart, now);
      if (typeof endFreq === 'number' && Number.isFinite(endFreq)) {
        osc.frequency.exponentialRampToValueAtTime(clampFinite(endFreq, 30, 14000, safeStart), now + safeDur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(safeGain, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + safeDur);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.onended = () => {
        done();
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };
      osc.start(now);
      osc.stop(now + safeDur + 0.02);
      return true;
    } catch {
      done();
      return false;
    }
  }

  function scheduleNoiseSwipe(
    centerHz: number,
    durSec: number,
    peakGain: number,
    delaySec = 0
  ): boolean {
    const ac = ensureContext();
    if (disposed || !ac || !masterGain || muted || !appActive) return false;
    if (typeof ac.createBufferSource !== 'function') return false;
    const buf = ensureWhiteNoiseBuffer(ac);
    if (!buf) return false;
    if (!tryAcquireVoice()) return false;

    const safeDelay = clampFinite(delaySec, 0, 0.5, 0);
    const now = ac.currentTime + safeDelay;
    const safeDur = clampFinite(durSec, 0.02, 0.35, 0.09);
    const safeGain = clampFinite(peakGain, 0.0001, 0.45, 0.14);

    let released = false;
    const done = () => {
      if (released) return;
      released = true;
      releaseVoice();
    };

    try {
      const src = ac.createBufferSource();
      src.buffer = buf;
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(safeGain, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + safeDur);

      let filter: BiquadFilterNode | null = null;
      if (typeof ac.createBiquadFilter === 'function') {
        filter = ac.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(clampFinite(centerHz, 120, 8000, 1400), now);
        filter.frequency.exponentialRampToValueAtTime(
          clampFinite(centerHz * 0.45, 120, 8000, 620),
          now + safeDur
        );
        filter.Q.setValueAtTime(1.6, now);
        src.connect(filter);
        filter.connect(gain);
      } else {
        src.connect(gain);
      }
      gain.connect(masterGain);

      src.onended = () => {
        done();
        try {
          src.disconnect();
          filter?.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };
      src.start(now);
      src.stop(now + safeDur + 0.015);
      return true;
    } catch {
      done();
      return false;
    }
  }

  function nextMicroVariation(): number {
    playIndex = (playIndex + 1) & 7;
    // Gentle deterministic ±5% pitch variation so repeated actions never sound robotic
    const offsets = [1.0, 1.03, 0.98, 1.045, 0.96, 1.015, 0.99, 1.035] as const;
    return offsets[playIndex]!;
  }

  return {
    unlock() {
      if (disposed) return;
      const ac = ensureContext();
      if (!ac) return;
      if (appActive && ac.state === 'suspended') {
        void ac.resume().catch(() => undefined);
      }
    },
    suspend() {
      if (disposed) return;
      appActive = false;
      if (ctx && ctx.state === 'running') {
        void ctx.suspend().catch(() => undefined);
      }
    },
    resume() {
      if (disposed) return;
      appActive = true;
      if (ctx && ctx.state === 'suspended' && !muted) {
        void ctx.resume().catch(() => undefined);
      }
    },
    setMuted(nextMuted: boolean) {
      muted = Boolean(nextMuted);
      if (disposed) return;
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02);
      }
    },
    toggleMuted() {
      this.setMuted(!muted);
      return muted;
    },
    isMuted: () => muted,
    setVolume(nextVol: number) {
      volume = clampFinite(nextVol, 0, 1, volume);
      if (!disposed && masterGain && ctx && !muted) {
        masterGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
      }
    },
    getVolume: () => volume,

    playJump(pitchVariance) {
      if (!canTrigger('jump', 60)) return false;
      const v = typeof pitchVariance === 'number' && Number.isFinite(pitchVariance)
        ? clampFinite(pitchVariance, 0.75, 1.35, 1)
        : nextMicroVariation();
      // 1) Springy triangle pitch-up body
      const okPrimary = scheduleOsc(215 * v, 560 * v, 0.135, 'triangle', 0.22, 0);
      // 2) Crisp upper lift shimmer
      scheduleOsc(430 * v, 860 * v, 0.085, 'sine', 0.1, 0.014);
      if (okPrimary) totalPlayed += 1;
      return okPrimary;
    },

    playAttack(heavy = false) {
      if (!canTrigger('attack', 55)) return false;
      const v = nextMicroVariation();
      // 1) Blade pitch drop
      const startHz = (heavy ? 540 : 480) * v;
      const endHz = (heavy ? 125 : 175) * v;
      const okPrimary = scheduleOsc(startHz, endHz, heavy ? 0.14 : 0.095, 'triangle', heavy ? 0.24 : 0.19, 0);
      // 2) Subtle metallic harmonic bite
      scheduleOsc(startHz * 1.45, endHz * 1.1, 0.065, 'sawtooth', 0.075, 0.004);
      // 3) Filtered air-slash white-noise transient (automatic graceful skip if mock lacks createBuffer)
      scheduleNoiseSwipe(heavy ? 1750 : 2200, heavy ? 0.11 : 0.08, heavy ? 0.18 : 0.13, 0);
      if (okPrimary) totalPlayed += 1;
      return okPrimary;
    },

    playShard(comboHint) {
      if (!canTrigger('shard', 40)) return false;
      const now = getNowMs();
      if (typeof comboHint === 'number' && Number.isFinite(comboHint)) {
        shardStreak = Math.max(0, Math.min(SHARD_MAX_COMBO_STEP, Math.floor(comboHint)));
      } else if (now - lastShardMs <= SHARD_COMBO_WINDOW_MS) {
        shardStreak = Math.min(SHARD_MAX_COMBO_STEP, shardStreak + 1);
      } else {
        shardStreak = 0;
      }
      lastShardMs = now;
      const mul = computeShardStreakMultiplier(shardStreak);
      // 3-note ascending crystalline triad sparkle (C6 -> E6 -> G6 transposed by streak)
      const okPrimary = scheduleOsc(1046.5 * mul, 1108.73 * mul, 0.075, 'sine', 0.16, 0);
      scheduleOsc(1318.51 * mul, 1396.91 * mul, 0.085, 'triangle', 0.14, 0.045);
      scheduleOsc(1567.98 * mul, 1975.53 * mul, 0.14, 'sine', 0.13, 0.09);
      if (okPrimary) totalPlayed += 1;
      return okPrimary;
    },

    playCoin() {
      if (!canTrigger('coin', 40)) return false;
      const ok = scheduleOsc(659.25, 987.77, 0.08, 'triangle', 0.17, 0);
      scheduleOsc(987.77, 1318.51, 0.11, 'sine', 0.15, 0.055);
      if (ok) totalPlayed += 1;
      return ok;
    },

    playHit(heavy = false) {
      if (!canTrigger('hit', 40)) return false;
      const ok = scheduleOsc(heavy ? 140 : 210, 62, heavy ? 0.16 : 0.09, 'square', heavy ? 0.22 : 0.14, 0);
      if (heavy) scheduleNoiseSwipe(460, 0.1, 0.16, 0);
      if (ok) totalPlayed += 1;
      return ok;
    },

    playEnemyHit(defeated = false) {
      if (!canTrigger('enemyHit', 40)) return false;
      const ok = scheduleOsc(defeated ? 175 : 290, 76, defeated ? 0.17 : 0.095, 'sawtooth', defeated ? 0.22 : 0.18, 0);
      scheduleOsc(defeated ? 125 : 190, 56, defeated ? 0.14 : 0.07, 'square', defeated ? 0.16 : 0.12, 0.012);
      if (defeated) scheduleNoiseSwipe(640, 0.12, 0.14, 0.01);
      if (ok) totalPlayed += 1;
      return ok;
    },

    playTelegraph(boss = false) {
      if (!canTrigger('telegraph', 180)) return false;
      const baseHz = boss ? 310 : 420;
      const ok = scheduleOsc(baseHz, baseHz * 1.32, 0.085, 'triangle', boss ? 0.16 : 0.12, 0);
      scheduleOsc(baseHz * 1.48, baseHz * 1.15, 0.095, 'sine', boss ? 0.14 : 0.1, 0.09);
      if (ok) totalPlayed += 1;
      return ok;
    },

    playDash() {
      if (!canTrigger('dash', 75)) return false;
      const ok = scheduleOsc(240, 560, 0.12, 'sawtooth', 0.13, 0);
      scheduleNoiseSwipe(1600, 0.1, 0.12, 0);
      if (ok) totalPlayed += 1;
      return ok;
    },

    playHeal() {
      if (!canTrigger('heal', 80)) return false;
      const ok = scheduleOsc(523.25, 783.99, 0.14, 'sine', 0.16, 0);
      scheduleOsc(659.25, 1046.5, 0.16, 'sine', 0.12, 0.06);
      if (ok) totalPlayed += 1;
      return ok;
    },

    playPickup(isPotion = false) {
      if (isPotion) {
        if (!canTrigger('potion', 40)) return false;
        const ok = scheduleOsc(587.33, 880, 0.15, 'sine', 0.17, 0);
        if (ok) totalPlayed += 1;
        return ok;
      }
      return this.playShard();
    },

    playGateOpen() {
      if (!canTrigger('gate', 120)) return false;
      const ok = scheduleOsc(392, 659.25, 0.18, 'triangle', 0.18, 0);
      scheduleOsc(523.25, 783.99, 0.22, 'sine', 0.14, 0.09);
      if (ok) totalPlayed += 1;
      return ok;
    },

    playChapterClear() {
      if (!canTrigger('chapter', 160)) return false;
      const ok = scheduleOsc(440, 880, 0.2, 'triangle', 0.18, 0);
      scheduleOsc(659.25, 1318.51, 0.24, 'sine', 0.14, 0.09);
      if (ok) totalPlayed += 1;
      return ok;
    },

    playEnd(victory: boolean) {
      if (!canTrigger('end', 180)) return false;
      if (victory) {
        const ok = scheduleOsc(523.25, 783.99, 0.24, 'triangle', 0.2, 0);
        scheduleOsc(659.25, 1046.5, 0.3, 'sine', 0.18, 0.12);
        if (ok) totalPlayed += 1;
        return ok;
      }
      const ok = scheduleOsc(220, 92, 0.28, 'sawtooth', 0.16, 0);
      if (ok) totalPlayed += 1;
      return ok;
    },

    playUi() {
      if (!canTrigger('ui', 40)) return false;
      const ok = scheduleOsc(640, 720, 0.048, 'sine', 0.095, 0);
      if (ok) totalPlayed += 1;
      return ok;
    },

    resetShardCombo() {
      shardStreak = 0;
      lastShardMs = -Infinity;
    },

    getStats(): WebAudioSfxStats {
      return {
        activeVoices,
        maxVoices,
        droppedVoices,
        sampleRate: ctx?.sampleRate ?? 48000,
        state: ctx?.state ?? 'uninitialized',
        compressorActive: Boolean(compressor),
        muted,
        volume,
        shardStreak,
        totalPlayed,
      };
    },

    dispose() {
      disposed = true;
      lastChannelTriggerMs.clear();
      activeVoices = 0;
      noiseBuffer = null;
      if (ctx) {
        try {
          masterGain?.disconnect();
          compressor?.disconnect();
          void ctx.close?.().catch(() => undefined);
        } catch {
          // ignore
        }
        ctx = null;
      }
      masterGain = null;
      compressor = null;
    },
  };
}

export interface ArenaAudioSnapshot {
  status: 'playing' | 'victory' | 'gameover';
  hp: number;
  score: number;
  aliveEnemies: number;
  collectedShards: number;
  collectedPotions: number;
}

export interface ArenaAudioWorldLike {
  status: 'playing' | 'victory' | 'gameover';
  score: number;
  player: { hp: number };
  enemies: ReadonlyArray<{ dead: boolean }>;
  items: ReadonlyArray<{ kind: 'potion' | 'shard'; collected: boolean }>;
}

export interface ArenaAudioDispatchTarget {
  playHit: (heavy?: boolean) => void;
  playEnemyHit: (defeated?: boolean) => void;
  playShard?: (comboHint?: number) => void;
  playCoin: () => void;
  playPickup: (isPotion?: boolean) => void;
  playEnd: (victory: boolean) => void;
}

export function captureArenaAudioSnapshot(arena: ArenaAudioWorldLike): ArenaAudioSnapshot {
  let aliveEnemies = 0;
  for (let i = 0; i < arena.enemies.length; i++) {
    if (!arena.enemies[i]!.dead) aliveEnemies += 1;
  }
  let collectedShards = 0;
  let collectedPotions = 0;
  for (let i = 0; i < arena.items.length; i++) {
    const item = arena.items[i]!;
    if (!item.collected) continue;
    if (item.kind === 'potion') collectedPotions += 1;
    else collectedShards += 1;
  }
  return {
    status: arena.status,
    hp: arena.player.hp,
    score: arena.score,
    aliveEnemies,
    collectedShards,
    collectedPotions,
  };
}

export function dispatchArenaAudioEvents(
  bus: ArenaAudioDispatchTarget,
  prev: ArenaAudioSnapshot,
  nextArena: ArenaAudioWorldLike
): ArenaAudioSnapshot {
  const after = captureArenaAudioSnapshot(nextArena);

  if (after.collectedShards > prev.collectedShards) {
    if (bus.playShard) bus.playShard(after.collectedShards - 1);
    else bus.playCoin();
  }
  if (after.collectedPotions > prev.collectedPotions) {
    bus.playPickup(true);
  }
  if (after.aliveEnemies < prev.aliveEnemies) {
    bus.playEnemyHit(true);
  } else if (after.score > prev.score && after.collectedShards === prev.collectedShards && after.collectedPotions === prev.collectedPotions) {
    bus.playEnemyHit(false);
  }
  if (after.hp < prev.hp) {
    bus.playHit(prev.hp - after.hp >= 15);
  }
  if (prev.status === 'playing' && after.status !== 'playing') {
    bus.playEnd(after.status === 'victory');
  }
  return after;
}

