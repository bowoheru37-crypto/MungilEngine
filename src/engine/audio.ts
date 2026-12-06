/**
 * Mungil Engine Audio Bus — Bounded Low-Overhead Procedural BGM + SFX for Mobile Browsers (Itel A70).
 * - Unlocks cleanly on first user gesture (no console errors on autoplay block)
 * - RUN59 bounded 16-voice cap (`maxVoices = 16`) with drop counter & DynamicsCompressorNode clipping guard
 * - Finite/clamped frequency, duration, gain & optional stereo panning
 * - 3-Chapter pentatonic chiptune sequencer + custom OGG/WebM asset playback + visibility lifecycle
 */

export const MAX_AUDIO_VOICES = 16;
export const MAX_CUSTOM_AUDIO_BYTES = 16 * 1024 * 1024;

const SAFE_AUDIO_MIMES = new Set([
  'audio/ogg',
  'audio/webm',
  'audio/wav',
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/flac',
]);

function sanitizeAudioMime(mime?: string): string {
  const normalized = (mime ?? 'audio/ogg').split(';')[0]?.trim().toLowerCase() ?? 'audio/ogg';
  return SAFE_AUDIO_MIMES.has(normalized) ? normalized : 'audio/ogg';
}

export interface AudioPoolStats {
  activeVoices: number;
  maxVoices: number;
  droppedVoices: number;
  sampleRate: number;
  state: AudioContextState | 'uninitialized';
  compressorActive: boolean;
}

export class BoundedAudioVoicePool {
  readonly maxVoices: number;
  private active = 0;
  private dropped = 0;

  constructor(maxVoices = MAX_AUDIO_VOICES) {
    this.maxVoices = Math.max(1, Math.min(64, Math.floor(maxVoices)));
  }

  tryAcquire(): boolean {
    if (this.active >= this.maxVoices) {
      this.dropped += 1;
      return false;
    }
    this.active += 1;
    return true;
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
  }

  reset(): void {
    this.active = 0;
  }

  get activeVoices(): number {
    return this.active;
  }

  get droppedVoices(): number {
    return this.dropped;
  }
}

export interface MungilAudioBus {
  unlock: () => void;
  suspend: () => void;
  resume: () => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => boolean;
  isMuted: () => boolean;
  setChapter: (chapter: number) => void;
  playSlash: () => void;
  playHit: (heavy?: boolean) => void;
  playDash: () => void;
  playHeal: () => void;
  playPickup: (isPotion?: boolean) => void;
  playGateOpen: () => void;
  playChapterClear: () => void;
  playEnd: (victory: boolean) => void;
  playUi: () => void;
  playSpatialTone?: (freq: number, durSec: number, wave: OscillatorType, peakGain: number, pan?: number) => void;
  speakText: (text: string, langCode?: string, pitch?: number, rate?: number) => void;
  getStats: () => AudioPoolStats;
  setCustomBgmFromBytes: (
    bytes: Uint8Array | null,
    mime?: string
  ) => Promise<{ ok: boolean; durationSec?: number; reason?: string }>;
  setCustomSfxFromBytes: (
    bytes: Uint8Array | null,
    mime?: string
  ) => Promise<{ ok: boolean; durationSec?: number; reason?: string }>;
  playCustomSfx: () => boolean;
  hasCustomBgm: () => boolean;
  hasCustomSfx: () => boolean;
  dispose: () => void;
}

const CHAPTER_SCALES: Readonly<Record<number, readonly number[]>> = {
  1: [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66],
  2: [220.0, 261.63, 293.66, 329.63, 392.0, 329.63, 293.66, 246.94],
  3: [196.0, 233.08, 261.63, 293.66, 349.23, 293.66, 261.63, 220.0],
};

export function normalizeGain(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0.0001, Math.min(0.6, raw));
}

export function normalizeFreq(raw: number): number {
  if (!Number.isFinite(raw)) return 440;
  return Math.max(30, Math.min(14000, raw));
}

export function normalizeDuration(raw: number): number {
  if (!Number.isFinite(raw)) return 0.1;
  return Math.max(0.02, Math.min(4.0, raw));
}

export function createMungilAudioBus(): MungilAudioBus {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let compressor: DynamicsCompressorNode | null = null;
  let musicGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  const voicePool = new BoundedAudioVoicePool(MAX_AUDIO_VOICES);
  let disposed = false;
  let bgmLoadSeq = 0;
  let sfxLoadSeq = 0;
  let muted = false;
  let chapter = 1;
  let stepIdx = 0;
  let seqTimer = 0;
  let appActive = true;
  let lastSfxTimeMs = 0;
  let customBgmBuffer: AudioBuffer | null = null;
  let customBgmSource: AudioBufferSourceNode | null = null;
  let customBgmElement: HTMLAudioElement | null = null;
  let customBgmBlobUrl: string | null = null;
  let customSfxBuffer: AudioBuffer | null = null;
  let customSfxElement: HTMLAudioElement | null = null;
  let customSfxBlobUrl: string | null = null;

  function ensureContext(): AudioContext | null {
    if (disposed) return null;
    if (ctx) return ctx;
    if (typeof window === 'undefined') return null;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      ctx = new AudioCtor({ latencyHint: 'interactive' });
      master = ctx.createGain();
      musicGain = ctx.createGain();
      sfxGain = ctx.createGain();
      musicGain.gain.value = 0.08;
      sfxGain.gain.value = 0.42;
      master.gain.value = muted ? 0 : 0.85;
      musicGain.connect(master);
      sfxGain.connect(master);
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-16, ctx.currentTime);
        comp.knee.setValueAtTime(18, ctx.currentTime);
        comp.ratio.setValueAtTime(6, ctx.currentTime);
        comp.attack.setValueAtTime(0.005, ctx.currentTime);
        comp.release.setValueAtTime(0.14, ctx.currentTime);
        master.connect(comp);
        comp.connect(ctx.destination);
        compressor = comp;
      } else {
        master.connect(ctx.destination);
      }
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function scheduleTone(
    target: 'music' | 'sfx',
    freq: number,
    durSec: number,
    type: OscillatorType,
    peakGain: number,
    endFreq?: number,
    pan = 0
  ): void {
    if (disposed || !ctx || muted || !appActive) return;
    const bus = target === 'music' ? musicGain : sfxGain;
    if (!bus) return;
    if (!voicePool.tryAcquire()) return;
    const now = ctx.currentTime;
    const safeStartFreq = normalizeFreq(freq);
    const safeDur = normalizeDuration(durSec);
    const safePeak = normalizeGain(peakGain);
    let released = false;
    const releaseVoice = () => {
      if (released) return;
      released = true;
      voicePool.release();
    };
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      let panner: StereoPannerNode | null = null;
      osc.type = type;
      osc.frequency.setValueAtTime(safeStartFreq, now);
      if (typeof endFreq === 'number' && Number.isFinite(endFreq) && endFreq >= 30) {
        osc.frequency.exponentialRampToValueAtTime(normalizeFreq(endFreq), now + safeDur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(safePeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + safeDur);
      if (
        typeof ctx.createStereoPanner === 'function' &&
        Number.isFinite(pan) &&
        Math.abs(pan) > 0.01
      ) {
        panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(bus);
      } else {
        osc.connect(gain);
        gain.connect(bus);
      }
      osc.onended = () => {
        releaseVoice();
        try {
          osc.disconnect();
          gain.disconnect();
          panner?.disconnect();
        } catch {
          // ignore cleanup errors
        }
      };
      osc.start(now);
      osc.stop(now + safeDur + 0.025);
    } catch {
      releaseVoice();
    }
  }

  function tickMusicStep(): void {
    if (!ctx || muted || !appActive || ctx.state !== 'running') return;
    const notes = CHAPTER_SCALES[chapter] ?? CHAPTER_SCALES[1]!;
    const lead = notes[stepIdx % notes.length]!;
    const bass = lead * 0.5;
    scheduleTone('music', lead, 0.24, chapter === 3 ? 'sawtooth' : 'triangle', 0.12);
    if (stepIdx % 2 === 0) {
      scheduleTone('music', bass, 0.36, 'sine', 0.16);
    }
    stepIdx = (stepIdx + 1) % notes.length;
  }

  function stopCustomBgmPlayback(): void {
    if (customBgmSource) {
      try {
        customBgmSource.stop();
        customBgmSource.disconnect();
      } catch {
        // ignore already-stopped node
      }
      customBgmSource = null;
    }
    if (customBgmElement) {
      try {
        customBgmElement.pause();
        customBgmElement.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }

  function startCustomBgmPlayback(): void {
    if (disposed || muted || !appActive) return;
    if (customBgmBuffer && ctx && musicGain && ctx.state === 'running') {
      if (customBgmSource) return;
      try {
        const src = ctx.createBufferSource();
        src.buffer = customBgmBuffer;
        src.loop = true;
        src.connect(musicGain);
        src.start(0);
        customBgmSource = src;
        return;
      } catch {
        customBgmSource = null;
      }
    }
    if (customBgmElement && !customBgmBuffer) {
      customBgmElement.muted = muted;
      customBgmElement.volume = 0.25;
      void customBgmElement.play().catch(() => undefined);
    }
  }

  function startSequencer(): void {
    if (disposed || typeof window === 'undefined' || muted || !appActive) return;
    if (customBgmBuffer || customBgmElement) {
      startCustomBgmPlayback();
      return;
    }
    if (seqTimer !== 0) return;
    seqTimer = window.setInterval(tickMusicStep, chapter === 3 ? 320 : 380);
  }

  function stopSequencer(): void {
    if (typeof window !== 'undefined' && seqTimer !== 0) {
      window.clearInterval(seqTimer);
    }
    seqTimer = 0;
    stopCustomBgmPlayback();
  }

  function canTriggerSfx(minGapMs = 45): boolean {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastSfxTimeMs < minGapMs) return false;
    lastSfxTimeMs = nowMs;
    return true;
  }

  return {
    unlock() {
      if (disposed) return;
      const ac = ensureContext();
      if (!ac) return;
      if (appActive && ac.state === 'suspended') {
        void ac.resume().then(() => {
          if (!disposed && appActive) startSequencer();
        }).catch(() => undefined);
      } else {
        startSequencer();
      }
    },
    suspend() {
      if (disposed) return;
      appActive = false;
      stopSequencer();
      if (ctx && ctx.state === 'running') {
        void ctx.suspend().catch(() => undefined);
      }
    },
    resume() {
      if (disposed) return;
      appActive = true;
      if (!ctx) return;
      if (ctx.state === 'suspended' && !muted) {
        void ctx.resume().then(() => {
          if (!disposed && appActive && !muted) startSequencer();
        }).catch(() => undefined);
      } else {
        startSequencer();
      }
    },
    setMuted(nextMuted: boolean) {
      muted = nextMuted;
      if (disposed) return;
      if (master && ctx) {
        master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.025);
      }
      if (muted) {
        stopSequencer();
        try {
          if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
        } catch {
          // ignore
        }
      } else if (ctx && appActive) {
        if (ctx.state === 'suspended') {
          void ctx.resume().then(() => {
            if (!disposed && appActive && !muted) startSequencer();
          }).catch(() => undefined);
        } else {
          startSequencer();
        }
      }
    },
    toggleMuted() {
      this.setMuted(!muted);
      return muted;
    },
    isMuted: () => muted,
    setChapter(nextChapter: number) {
      const clamped = nextChapter === 2 ? 2 : nextChapter === 3 ? 3 : 1;
      if (clamped !== chapter) {
        chapter = clamped;
        stepIdx = 0;
        if (seqTimer !== 0) {
          stopSequencer();
          startSequencer();
        }
      }
    },
    playSlash() {
      if (!canTriggerSfx(55)) return;
      scheduleTone('sfx', 420, 0.09, 'triangle', 0.14, 190);
    },
    playHit(heavy = false) {
      if (!canTriggerSfx(40)) return;
      scheduleTone('sfx', heavy ? 135 : 220, heavy ? 0.16 : 0.08, 'square', heavy ? 0.18 : 0.11, 70);
    },
    playDash() {
      if (!canTriggerSfx(80)) return;
      scheduleTone('sfx', 240, 0.14, 'sawtooth', 0.1, 520);
    },
    playHeal() {
      if (!canTriggerSfx(80)) return;
      scheduleTone('sfx', 523.25, 0.14, 'sine', 0.14, 783.99);
    },
    playPickup(isPotion = false) {
      if (!canTriggerSfx(40)) return;
      if (isPotion) {
        scheduleTone('sfx', 587.33, 0.15, 'sine', 0.15, 880);
      } else {
        scheduleTone('sfx', 659.25, 0.1, 'triangle', 0.13, 987.77);
      }
    },
    playGateOpen() {
      scheduleTone('sfx', 392, 0.16, 'triangle', 0.16, 659.25);
    },
    playChapterClear() {
      scheduleTone('sfx', 440, 0.18, 'triangle', 0.16, 880);
    },
    playEnd(victory: boolean) {
      if (victory) {
        scheduleTone('sfx', 523.25, 0.25, 'triangle', 0.18, 783.99);
      } else {
        scheduleTone('sfx', 220, 0.28, 'sawtooth', 0.14, 98);
      }
    },
    playUi() {
      if (!canTriggerSfx(40)) return;
      scheduleTone('sfx', 620, 0.05, 'sine', 0.08);
    },
    playSpatialTone(freq: number, durSec: number, wave: OscillatorType, peakGain: number, pan = 0) {
      if (!canTriggerSfx(35)) return;
      scheduleTone('sfx', freq, durSec, wave, peakGain, undefined, pan);
    },
    speakText(text: string, langCode = 'id', pitch = 1, rate = 1) {
      if (muted || !appActive || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(String(text).slice(0, 280));
        utter.lang =
          langCode === 'id'
            ? 'id-ID'
            : langCode === 'ja'
            ? 'ja-JP'
            : langCode === 'ko'
            ? 'ko-KR'
            : langCode === 'es'
            ? 'es-ES'
            : 'en-US';
        utter.pitch = Math.min(1.6, Math.max(0.6, Number.isFinite(pitch) ? pitch : 1));
        utter.rate = Math.min(1.6, Math.max(0.6, Number.isFinite(rate) ? rate : 1));
        window.speechSynthesis.speak(utter);
      } catch {
        // ignore speech synthesis blocks
      }
    },
    getStats(): AudioPoolStats {
      return {
        activeVoices: voicePool.activeVoices,
        maxVoices: voicePool.maxVoices,
        droppedVoices: voicePool.droppedVoices,
        sampleRate: ctx?.sampleRate ?? 48000,
        state: ctx?.state ?? 'uninitialized',
        compressorActive: Boolean(compressor),
      };
    },
    async setCustomBgmFromBytes(bytes: Uint8Array | null, mime = 'audio/ogg') {
      const reqId = ++bgmLoadSeq;
      if (disposed) return { ok: false, reason: 'AUDIO_DISPOSED' };
      if (bytes && bytes.byteLength > MAX_CUSTOM_AUDIO_BYTES) {
        return { ok: false, reason: 'AUDIO_TOO_LARGE' };
      }
      stopCustomBgmPlayback();
      customBgmBuffer = null;
      if (customBgmElement) {
        customBgmElement.src = '';
        customBgmElement = null;
      }
      if (customBgmBlobUrl) {
        URL.revokeObjectURL(customBgmBlobUrl);
        customBgmBlobUrl = null;
      }
      if (!bytes) {
        if (!disposed && !muted && appActive && ctx) startSequencer();
        return { ok: true };
      }
      if (typeof window === 'undefined') {
        return { ok: false, reason: 'NO_BROWSER_AUDIO' };
      }
      const safeMime = sanitizeAudioMime(mime);
      stopSequencer();
      const ac = ensureContext();
      const copyBuf = new Uint8Array(bytes).buffer;
      if (ac) {
        try {
          const decoded = await ac.decodeAudioData(copyBuf);
          if (disposed || reqId !== bgmLoadSeq) {
            return { ok: false, reason: disposed ? 'AUDIO_DISPOSED' : 'SUPERSEDED' };
          }
          customBgmBuffer = decoded;
          if (!muted && appActive && ac.state === 'running') {
            startCustomBgmPlayback();
          }
          return { ok: true, durationSec: Number(decoded.duration.toFixed(2)) };
        } catch {
          if (disposed || reqId !== bgmLoadSeq) {
            return { ok: false, reason: disposed ? 'AUDIO_DISPOSED' : 'SUPERSEDED' };
          }
          // Fall back to <audio> element below
        }
      }
      if (disposed || reqId !== bgmLoadSeq) {
        return { ok: false, reason: disposed ? 'AUDIO_DISPOSED' : 'SUPERSEDED' };
      }
      try {
        const blob = new Blob([new Uint8Array(bytes)], { type: safeMime });
        const blobUrl = URL.createObjectURL(blob);
        if (disposed || reqId !== bgmLoadSeq) {
          URL.revokeObjectURL(blobUrl);
          return { ok: false, reason: disposed ? 'AUDIO_DISPOSED' : 'SUPERSEDED' };
        }
        customBgmBlobUrl = blobUrl;
        const el = new Audio(blobUrl);
        el.loop = true;
        customBgmElement = el;
        if (!muted && appActive) {
          void el.play().catch(() => undefined);
        }
        return { ok: true };
      } catch {
        return { ok: false, reason: 'AUDIO_DECODE_FAILED' };
      }
    },
    async setCustomSfxFromBytes(bytes: Uint8Array | null, mime = 'audio/ogg') {
      const reqId = ++sfxLoadSeq;
      if (disposed) return { ok: false, reason: 'AUDIO_DISPOSED' };
      if (bytes && bytes.byteLength > MAX_CUSTOM_AUDIO_BYTES) {
        return { ok: false, reason: 'AUDIO_TOO_LARGE' };
      }
      customSfxBuffer = null;
      if (customSfxElement) {
        customSfxElement.src = '';
        customSfxElement = null;
      }
      if (customSfxBlobUrl) {
        URL.revokeObjectURL(customSfxBlobUrl);
        customSfxBlobUrl = null;
      }
      if (!bytes) return { ok: true };
      if (typeof window === 'undefined') return { ok: false, reason: 'NO_BROWSER_AUDIO' };
      const safeMime = sanitizeAudioMime(mime);
      const ac = ensureContext();
      if (ac) {
        try {
          const decoded = await ac.decodeAudioData(new Uint8Array(bytes).buffer);
          if (disposed || reqId !== sfxLoadSeq) {
            return { ok: false, reason: disposed ? 'AUDIO_DISPOSED' : 'SUPERSEDED' };
          }
          customSfxBuffer = decoded;
          return { ok: true, durationSec: Number(decoded.duration.toFixed(2)) };
        } catch {
          if (disposed || reqId !== sfxLoadSeq) {
            return { ok: false, reason: disposed ? 'AUDIO_DISPOSED' : 'SUPERSEDED' };
          }
          // Fall back to <audio> element
        }
      }
      if (disposed || reqId !== sfxLoadSeq) {
        return { ok: false, reason: disposed ? 'AUDIO_DISPOSED' : 'SUPERSEDED' };
      }
      try {
        const blob = new Blob([new Uint8Array(bytes)], { type: safeMime });
        const blobUrl = URL.createObjectURL(blob);
        if (disposed || reqId !== sfxLoadSeq) {
          URL.revokeObjectURL(blobUrl);
          return { ok: false, reason: disposed ? 'AUDIO_DISPOSED' : 'SUPERSEDED' };
        }
        customSfxBlobUrl = blobUrl;
        customSfxElement = new Audio(blobUrl);
        return { ok: true };
      } catch {
        return { ok: false, reason: 'AUDIO_DECODE_FAILED' };
      }
    },
    playCustomSfx() {
      if (disposed || muted || !appActive) return false;
      if (!canTriggerSfx(45)) return false;
      if (customSfxBuffer && ctx && sfxGain && ctx.state === 'running') {
        if (!voicePool.tryAcquire()) return false;
        let released = false;
        const releaseVoice = () => {
          if (released) return;
          released = true;
          voicePool.release();
        };
        try {
          const src = ctx.createBufferSource();
          src.buffer = customSfxBuffer;
          src.connect(sfxGain);
          src.onended = () => {
            releaseVoice();
            try {
              src.disconnect();
            } catch {
              // ignore cleanup errors
            }
          };
          src.start(0);
          return true;
        } catch {
          releaseVoice();
          return false;
        }
      }
      if (customSfxElement) {
        try {
          customSfxElement.currentTime = 0;
          customSfxElement.volume = 0.45;
          void customSfxElement.play().catch(() => undefined);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    },
    hasCustomBgm: () => Boolean(customBgmBuffer || customBgmElement),
    hasCustomSfx: () => Boolean(customSfxBuffer || customSfxElement),
    dispose() {
      if (disposed) return;
      disposed = true;
      bgmLoadSeq += 1;
      sfxLoadSeq += 1;
      appActive = false;
      stopSequencer();
      voicePool.reset();
      customBgmBuffer = null;
      customSfxBuffer = null;
      if (customBgmElement) {
        customBgmElement.src = '';
        customBgmElement = null;
      }
      if (customSfxElement) {
        customSfxElement.src = '';
        customSfxElement = null;
      }
      if (customBgmBlobUrl) {
        URL.revokeObjectURL(customBgmBlobUrl);
        customBgmBlobUrl = null;
      }
      if (customSfxBlobUrl) {
        URL.revokeObjectURL(customSfxBlobUrl);
        customSfxBlobUrl = null;
      }
      try {
        if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
      try {
        musicGain?.disconnect();
        sfxGain?.disconnect();
        master?.disconnect();
        compressor?.disconnect();
      } catch {
        // ignore disconnect errors
      }
      if (ctx && ctx.state !== 'closed') {
        void ctx.close().catch(() => undefined);
      }
      ctx = null;
      master = null;
      compressor = null;
      musicGain = null;
      sfxGain = null;
    },
  };
}

// ---------------------------------------------------------------------------
// Mobile Audio Bytecode Pipeline: 4-bit IMA-ADPCM + SMF MIDI -> Note-IR
// ---------------------------------------------------------------------------

const IMA_INDEX_TABLE = new Int8Array([
  -1, -1, -1, -1, 2, 4, 6, 8,
  -1, -1, -1, -1, 2, 4, 6, 8,
]);

const IMA_STEP_TABLE = new Int16Array([
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17,
  19, 21, 23, 25, 28, 31, 34, 37, 41, 45,
  50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
  130, 143, 157, 173, 190, 209, 230, 253, 279, 307,
  337, 371, 408, 449, 494, 544, 598, 658, 724, 796,
  876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066,
  2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358,
  5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899,
  15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
]);

export const MAX_ADPCM_SAMPLES = 8_000_000;
export const MAX_MIDI_BYTES = 1024 * 1024;
export const MAX_MIDI_NOTES = 4_096;
export const MIN_AUDIO_SAMPLE_RATE = 8_000;
export const MAX_AUDIO_SAMPLE_RATE = 96_000;

export function normalizeAudioSampleRate(value: number): number {
  if (!Number.isSafeInteger(value)) return 22_050;
  return Math.max(MIN_AUDIO_SAMPLE_RATE, Math.min(MAX_AUDIO_SAMPLE_RATE, value));
}

export interface AdpcmAudioPacket {
  sampleRate: number;
  sampleCount: number;
  packedNibbles: Uint8Array;
  compressionRatio: number;
}

/**
 * Compresses signed 16-bit mono PCM samples into 4-bit IMA-ADPCM (~4:1 footprint reduction).
 */
export function encodeAdpcmBytecode(pcm: Int16Array, sampleRate = 22050): AdpcmAudioPacket {
  const safePcm = pcm instanceof Int16Array ? pcm : new Int16Array(0);
  const count = Math.min(safePcm.length, MAX_ADPCM_SAMPLES);
  const safeSampleRate = normalizeAudioSampleRate(sampleRate);
  const packed = new Uint8Array(Math.ceil(count / 2));
  let predictor = 0;
  let stepIndex = 0;

  for (let i = 0; i < count; i++) {
    const sample = safePcm[i]!;
    let step = IMA_STEP_TABLE[stepIndex]!;
    let diff = sample - predictor;
    let nibble = 0;
    if (diff < 0) {
      nibble = 8;
      diff = -diff;
    }
    let delta = step >> 3;
    if (diff >= step) {
      nibble |= 4;
      diff -= step;
      delta += step;
    }
    step >>= 1;
    if (diff >= step) {
      nibble |= 2;
      diff -= step;
      delta += step;
    }
    step >>= 1;
    if (diff >= step) {
      nibble |= 1;
      delta += step;
    }

    if (nibble & 8) predictor -= delta;
    else predictor += delta;
    predictor = Math.max(-32768, Math.min(32767, predictor));

    stepIndex = Math.max(0, Math.min(88, stepIndex + IMA_INDEX_TABLE[nibble]!));
    const byteIdx = i >> 1;
    if ((i & 1) === 0) {
      packed[byteIdx] = nibble & 0x0f;
    } else {
      packed[byteIdx] = (packed[byteIdx]! | ((nibble & 0x0f) << 4)) & 0xff;
    }
  }

  const rawBytes = Math.max(1, count * 2);
  return {
    sampleRate: safeSampleRate,
    sampleCount: count,
    packedNibbles: packed,
    compressionRatio: Number((rawBytes / Math.max(1, packed.byteLength)).toFixed(2)),
  };
}

export function decodeAdpcmBytecode(packet: AdpcmAudioPacket): Int16Array {
  if (!packet || !(packet.packedNibbles instanceof Uint8Array)) return new Int16Array(0);
  const safeCount = Number.isFinite(packet.sampleCount)
    ? Math.max(0, Math.min(MAX_ADPCM_SAMPLES, packet.packedNibbles.byteLength * 2, Math.floor(packet.sampleCount)))
    : 0;
  const out = new Int16Array(safeCount);
  let predictor = 0;
  let stepIndex = 0;
  for (let i = 0; i < safeCount; i++) {
    const byteVal = packet.packedNibbles[i >> 1] ?? 0;
    const nibble = (i & 1) === 0 ? byteVal & 0x0f : (byteVal >> 4) & 0x0f;
    const step = IMA_STEP_TABLE[stepIndex]!;
    let delta = step >> 3;
    if (nibble & 4) delta += step;
    if (nibble & 2) delta += step >> 1;
    if (nibble & 1) delta += step >> 2;
    if (nibble & 8) predictor -= delta;
    else predictor += delta;
    predictor = Math.max(-32768, Math.min(32767, predictor));
    out[i] = predictor;
    stepIndex = Math.max(0, Math.min(88, stepIndex + IMA_INDEX_TABLE[nibble]!));
  }
  return out;
}

export function parseWavPcm(bytes: Uint8Array): { sampleRate: number; samples: Int16Array } | null {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 44 || bytes.byteLength > MAX_CUSTOM_AUDIO_BYTES) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, false) !== 0x52494646 || view.getUint32(8, false) !== 0x57415645) {
    return null;
  }
  let offset = 12;
  let sampleRate = 22050;
  let channels = 1;
  let bitsPerSample = 16;
  while (offset + 8 <= bytes.byteLength) {
    const chunkId = view.getUint32(offset, false);
    const chunkSize = view.getUint32(offset + 4, true);
    offset += 8;
    if (chunkId === 0x666d7420 && offset + 16 <= bytes.byteLength) {
      channels = Math.max(1, view.getUint16(offset + 2, true));
      sampleRate = normalizeAudioSampleRate(view.getUint32(offset + 4, true));
      bitsPerSample = view.getUint16(offset + 14, true);
    } else if (chunkId === 0x64617461) {
      const end = Math.min(bytes.byteLength, offset + chunkSize);
      const byteLen = Math.max(0, end - offset);
      if (bitsPerSample === 8) {
        const frameCount = Math.min(MAX_ADPCM_SAMPLES, Math.floor(byteLen / channels));
        const samples = new Int16Array(frameCount);
        for (let i = 0; i < frameCount; i++) {
          samples[i] = ((bytes[offset + i * channels]! - 128) << 8);
        }
        return { sampleRate, samples };
      }
      const frameCount = Math.min(MAX_ADPCM_SAMPLES, Math.floor(byteLen / (2 * channels)));
      const samples = new Int16Array(frameCount);
      for (let i = 0; i < frameCount; i++) {
        samples[i] = view.getInt16(offset + i * 2 * channels, true);
      }
      return { sampleRate, samples };
    }
    offset += chunkSize + (chunkSize & 1);
  }
  return null;
}

export interface MidiNoteEventIR {
  deltaTicks: number;
  channel: number;
  note: number;
  velocity: number;
}

export interface MidiBytecodeResult {
  format: number;
  division: number;
  noteCount: number;
  bytecode: Uint8Array;
  notes: MidiNoteEventIR[];
}

/**
 * Parses Standard MIDI (.mid) Note-On events into ultra-compact 4-byte Note-IR bytecode tuples
 * [deltaLo, deltaHi, note, velocity+channelNib] for tiny mobile soundtrack storage.
 */
export function parseMidiToBytecode(bytes: Uint8Array, maxNotes = 512): MidiBytecodeResult {
  const empty: MidiBytecodeResult = { format: 0, division: 480, noteCount: 0, bytecode: new Uint8Array(0), notes: [] };
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 14 || bytes.byteLength > MAX_MIDI_BYTES) return empty;
  const noteLimit = Number.isSafeInteger(maxNotes) ? Math.max(0, Math.min(MAX_MIDI_NOTES, maxNotes)) : 512;
  if (noteLimit === 0) return empty;
  if (bytes[0] !== 0x4d || bytes[1] !== 0x54 || bytes[2] !== 0x68 || bytes[3] !== 0x64) {
    return empty;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const format = view.getUint16(8, false);
  const trackCount = Math.min(512, view.getUint16(10, false));
  const division = view.getUint16(12, false) || 480;
  let offset = 14;
  const notes: MidiNoteEventIR[] = [];

  for (let t = 0; t < trackCount && offset + 8 <= bytes.byteLength && notes.length < noteLimit; t++) {
    const chunkId = view.getUint32(offset, false);
    const chunkLen = view.getUint32(offset + 4, false);
    offset += 8;
    const trackEnd = Math.min(bytes.byteLength, offset + chunkLen);
    if (chunkId !== 0x4d54726b) {
      offset = trackEnd;
      continue;
    }

    let pos = offset;
    let runningStatus = 0;
    while (pos < trackEnd && notes.length < noteLimit) {
      let delta = 0;
      for (let k = 0; k < 4 && pos < trackEnd; k++) {
        const b = bytes[pos++]!;
        delta = (delta << 7) | (b & 0x7f);
        if ((b & 0x80) === 0) break;
      }
      if (pos >= trackEnd) break;
      let status = bytes[pos]!;
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        if (pos >= trackEnd) break;
        pos++; // meta type
        let metaLen = 0;
        for (let k = 0; k < 4 && pos < trackEnd; k++) {
          const b = bytes[pos++]!;
          metaLen = (metaLen << 7) | (b & 0x7f);
          if ((b & 0x80) === 0) break;
        }
        pos = Math.min(trackEnd, pos + metaLen);
      } else if (status === 0xf0 || status === 0xf7) {
        let sysLen = 0;
        for (let k = 0; k < 4 && pos < trackEnd; k++) {
          const b = bytes[pos++]!;
          sysLen = (sysLen << 7) | (b & 0x7f);
          if ((b & 0x80) === 0) break;
        }
        pos = Math.min(trackEnd, pos + sysLen);
      } else {
        const high = status & 0xf0;
        const ch = status & 0x0f;
        const d1 = pos < trackEnd ? bytes[pos++]! : 0;
        const d2 = high === 0xc0 || high === 0xd0 ? 0 : pos < trackEnd ? bytes[pos++]! : 0;
        if (high === 0x90 && d2 > 0) {
          notes.push({
            deltaTicks: Math.min(65535, delta),
            channel: ch,
            note: d1 & 0x7f,
            velocity: d2 & 0x7f,
          });
        }
      }
    }
    offset = trackEnd;
  }

  const bytecode = new Uint8Array(notes.length * 4);
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i]!;
    bytecode[i * 4] = n.deltaTicks & 0xff;
    bytecode[i * 4 + 1] = (n.deltaTicks >> 8) & 0xff;
    bytecode[i * 4 + 2] = n.note & 0x7f;
    bytecode[i * 4 + 3] = ((n.velocity & 0x7f) >> 1) | ((n.channel & 0x03) << 6);
  }

  return {
    format,
    division,
    noteCount: notes.length,
    bytecode,
    notes,
  };
}

