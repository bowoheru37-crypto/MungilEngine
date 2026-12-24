/**
 * Mungil Engine Audio Bus — Bounded Low-Overhead Procedural BGM + SFX for Mobile Browsers (Itel A70).
 * - Unlocks cleanly on first user gesture (no console errors on autoplay block)
 * - RUN59 bounded 16-voice cap (`maxVoices = 16`) with drop counter & DynamicsCompressorNode clipping guard
 * - Finite/clamped frequency, duration, gain & optional stereo panning
 * - 3-Chapter pentatonic chiptune sequencer + custom OGG/WebM asset playback + visibility lifecycle
 */

import type { ArtStyleId } from './types.ts';
import {
  createAudioFxPresetConfig,
  normalizeAudioFxConfig,
  synthesizeReverbImpulseSamples,
  type AudioFxConfig,
} from './audioEqualizer.ts';
import {
  computeShardStreakMultiplier,
  SHARD_COMBO_WINDOW_MS,
  SHARD_MAX_COMBO_STEP,
} from './sfxManager.ts';

export const MAX_AUDIO_VOICES = 16;
export const MAX_CUSTOM_AUDIO_BYTES = 16 * 1024 * 1024;

/** Canonical safe audio MIME types shared across intake, storage, slots, and playback. */
export const SAFE_AUDIO_MIMES: ReadonlySet<string> = new Set([
  'audio/ogg',
  'audio/midi',
  'audio/x-midi',
  'audio/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/aac',
  'audio/flac',
]);

/** Canonical HTML file input accept string covering OGG, MIDI, WAV, MP3, WebM, AAC, M4A, and FLAC. */
export const SUPPORTED_GAME_AUDIO_ACCEPT =
  'audio/ogg,audio/midi,audio/x-midi,audio/wav,audio/x-wav,audio/mpeg,audio/mp3,audio/webm,audio/aac,audio/mp4,audio/flac,.ogg,.oga,.mid,.midi,.wav,.mp3,.webm,.aac,.m4a,.flac';

export function isMidiMime(mime?: string): boolean {
  const normalized = (mime ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  return normalized === 'audio/midi' || normalized === 'audio/x-midi';
}

export function isMidiBytes(bytes: Uint8Array): boolean {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 14) return false;
  if (bytes[0] !== 0x4d || bytes[1] !== 0x54 || bytes[2] !== 0x68 || bytes[3] !== 0x64) return false;
  const headerLen = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, false);
  return headerLen === 6;
}

/**
 * Matches raw ADTS AAC syncword (0xFFF0/0xFFF8 with layer bits == 00),
 * cleanly separated from MP3 MPEG frames (layer bits != 00).
 */
export function isAdtsAacBytes(bytes: Uint8Array): boolean {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 7) return false;
  return bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xf6) === 0xf0;
}

export function formatAudioBadgeLabel(mime?: string, midiNoteCount?: number): string {
  const clean = (mime ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (clean === 'audio/midi' || clean === 'audio/x-midi') {
    return typeof midiNoteCount === 'number' && midiNoteCount > 0
      ? `MIDI · ${midiNoteCount} notes`
      : 'MIDI';
  }
  if (clean === 'audio/ogg') return 'OGG';
  if (clean === 'audio/wav' || clean === 'audio/x-wav') return 'WAV';
  if (clean === 'audio/mpeg' || clean === 'audio/mp3') return 'MP3';
  if (clean === 'audio/webm') return 'WebM Audio';
  if (clean === 'audio/aac') return 'AAC';
  if (clean === 'audio/mp4') return 'M4A / AAC';
  if (clean === 'audio/flac') return 'FLAC';
  return clean.split('/')[1]?.toUpperCase() || 'AUDIO';
}

function sanitizeAudioMime(mime?: string): string {
  const normalized = (mime ?? 'audio/ogg').split(';')[0]?.trim().toLowerCase() ?? 'audio/ogg';
  if (normalized === 'audio/mp3') return 'audio/mpeg';
  if (normalized === 'audio/x-wav') return 'audio/wav';
  if (normalized === 'audio/x-midi') return 'audio/midi';
  return SAFE_AUDIO_MIMES.has(normalized) ? normalized : 'audio/ogg';
}

export interface AudioDiagnosticEvent {
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  fields?: Record<string, string | number | boolean>;
}

export interface AudioPoolStats {
  activeVoices: number;
  maxVoices: number;
  droppedVoices: number;
  sampleRate: number;
  state: AudioContextState | 'uninitialized';
  compressorActive: boolean;
  audioFxActive?: boolean;
  reverbActive?: boolean;
  activeStyleId?: ArtStyleId;
  chapter?: number;
  sequencerRunning?: boolean;
  lowPowerMode?: boolean;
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

export interface ProceduralMusicTheme {
  styleId: ArtStyleId;
  label: string;
  tempoMs: number;
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  arpWave: OscillatorType;
  scaleHz: readonly [number, number, number, number, number, number, number, number];
  bassMultiplier: number;
  arpRatio: number;
  leadGain: number;
  bassGain: number;
  arpGain: number;
  noteDurationSec: number;
  stereoSpread: number;
}

export interface ProceduralMusicStepNotes {
  styleId: ArtStyleId;
  chapter: number;
  tempoMs: number;
  leadHz: number;
  bassHz: number;
  arpHz: number | null;
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  arpWave: OscillatorType;
  leadGain: number;
  bassGain: number;
  arpGain: number;
  noteDurationSec: number;
  pan: number;
}

export const STYLE_MUSIC_THEMES: Readonly<Record<ArtStyleId, ProceduralMusicTheme>> = {
  pixel: {
    styleId: 'pixel',
    label: 'Chiptune Sanctuary Pulse',
    tempoMs: 360,
    leadWave: 'square',
    bassWave: 'triangle',
    arpWave: 'square',
    scaleHz: [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66],
    bassMultiplier: 0.5,
    arpRatio: 1.5,
    leadGain: 0.1,
    bassGain: 0.15,
    arpGain: 0.06,
    noteDurationSec: 0.22,
    stereoSpread: 0.22,
  },
  retro: {
    styleId: 'retro',
    label: '8-Bit Arcade Overdrive',
    tempoMs: 280,
    leadWave: 'square',
    bassWave: 'square',
    arpWave: 'triangle',
    scaleHz: [293.66, 349.23, 392.0, 440.0, 523.25, 440.0, 392.0, 349.23],
    bassMultiplier: 0.5,
    arpRatio: 2.0,
    leadGain: 0.095,
    bassGain: 0.12,
    arpGain: 0.065,
    noteDurationSec: 0.18,
    stereoSpread: 0.28,
  },
  anime: {
    styleId: 'anime',
    label: 'Cel-Shaded Sky Anthem',
    tempoMs: 320,
    leadWave: 'triangle',
    bassWave: 'sine',
    arpWave: 'sine',
    scaleHz: [329.63, 392.0, 440.0, 493.88, 587.33, 493.88, 440.0, 392.0],
    bassMultiplier: 0.5,
    arpRatio: 1.25,
    leadGain: 0.12,
    bassGain: 0.16,
    arpGain: 0.075,
    noteDurationSec: 0.24,
    stereoSpread: 0.3,
  },
  clay: {
    styleId: 'clay',
    label: 'Pastel Marimba Meadow',
    tempoMs: 410,
    leadWave: 'sine',
    bassWave: 'sine',
    arpWave: 'triangle',
    scaleHz: [261.63, 329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 329.63],
    bassMultiplier: 0.5,
    arpRatio: 1.5,
    leadGain: 0.13,
    bassGain: 0.15,
    arpGain: 0.06,
    noteDurationSec: 0.28,
    stereoSpread: 0.18,
  },
  cyberpunk: {
    styleId: 'cyberpunk',
    label: 'Neon Synthwave Bassline',
    tempoMs: 250,
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    arpWave: 'square',
    scaleHz: [220.0, 233.08, 293.66, 329.63, 392.0, 329.63, 293.66, 261.63],
    bassMultiplier: 0.5,
    arpRatio: 1.5,
    leadGain: 0.095,
    bassGain: 0.14,
    arpGain: 0.07,
    noteDurationSec: 0.19,
    stereoSpread: 0.38,
  },
  dark: {
    styleId: 'dark',
    label: 'Gothic Torch Lament',
    tempoMs: 420,
    leadWave: 'sawtooth',
    bassWave: 'triangle',
    arpWave: 'sine',
    scaleHz: [196.0, 207.65, 246.94, 293.66, 311.13, 293.66, 246.94, 207.65],
    bassMultiplier: 0.5,
    arpRatio: 1.5,
    leadGain: 0.09,
    bassGain: 0.16,
    arpGain: 0.06,
    noteDurationSec: 0.31,
    stereoSpread: 0.25,
  },
  flat: {
    styleId: 'flat',
    label: 'Minimalist Geometric Calm',
    tempoMs: 440,
    leadWave: 'sine',
    bassWave: 'sine',
    arpWave: 'sine',
    scaleHz: [261.63, 293.66, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66],
    bassMultiplier: 0.5,
    arpRatio: 2.0,
    leadGain: 0.11,
    bassGain: 0.13,
    arpGain: 0.055,
    noteDurationSec: 0.3,
    stereoSpread: 0.12,
  },
  vector: {
    styleId: 'vector',
    label: 'Vector Cutout Pluck',
    tempoMs: 340,
    leadWave: 'triangle',
    bassWave: 'triangle',
    arpWave: 'sine',
    scaleHz: [293.66, 329.63, 440.0, 493.88, 587.33, 493.88, 440.0, 329.63],
    bassMultiplier: 0.5,
    arpRatio: 1.5,
    leadGain: 0.115,
    bassGain: 0.14,
    arpGain: 0.065,
    noteDurationSec: 0.22,
    stereoSpread: 0.24,
  },
  watercolor: {
    styleId: 'watercolor',
    label: 'Lydian Paper Wash',
    tempoMs: 450,
    leadWave: 'sine',
    bassWave: 'triangle',
    arpWave: 'sine',
    scaleHz: [261.63, 293.66, 369.99, 392.0, 493.88, 440.0, 369.99, 329.63],
    bassMultiplier: 0.5,
    arpRatio: 1.25,
    leadGain: 0.12,
    bassGain: 0.14,
    arpGain: 0.065,
    noteDurationSec: 0.34,
    stereoSpread: 0.32,
  },
  isometric: {
    styleId: 'isometric',
    label: 'Isometric Tactics Clockwork',
    tempoMs: 350,
    leadWave: 'triangle',
    bassWave: 'sine',
    arpWave: 'triangle',
    scaleHz: [246.94, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66],
    bassMultiplier: 0.5,
    arpRatio: 1.5,
    leadGain: 0.115,
    bassGain: 0.15,
    arpGain: 0.07,
    noteDurationSec: 0.24,
    stereoSpread: 0.26,
  },
  raycast: {
    styleId: 'raycast',
    label: 'Dungeon Corridor Pulse',
    tempoMs: 295,
    leadWave: 'sawtooth',
    bassWave: 'square',
    arpWave: 'triangle',
    scaleHz: [207.65, 233.08, 261.63, 311.13, 349.23, 311.13, 261.63, 233.08],
    bassMultiplier: 0.5,
    arpRatio: 1.5,
    leadGain: 0.09,
    bassGain: 0.13,
    arpGain: 0.06,
    noteDurationSec: 0.2,
    stereoSpread: 0.28,
  },
  realistis: {
    styleId: 'realistis',
    label: 'Frontier Sanctum Brass',
    tempoMs: 375,
    leadWave: 'triangle',
    bassWave: 'sine',
    arpWave: 'sine',
    scaleHz: [220.0, 261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 261.63],
    bassMultiplier: 0.5,
    arpRatio: 1.5,
    leadGain: 0.125,
    bassGain: 0.17,
    arpGain: 0.07,
    noteDurationSec: 0.27,
    stereoSpread: 0.2,
  },
  lowpoly: {
    styleId: 'lowpoly',
    label: 'Faceted Polygonal Expedition',
    tempoMs: 385,
    leadWave: 'triangle',
    bassWave: 'triangle',
    arpWave: 'sine',
    scaleHz: [246.94, 293.66, 369.99, 440.0, 493.88, 440.0, 369.99, 293.66],
    bassMultiplier: 0.5,
    arpRatio: 1.5,
    leadGain: 0.115,
    bassGain: 0.155,
    arpGain: 0.06,
    noteDurationSec: 0.26,
    stereoSpread: 0.24,
  },
};

export function normalizeMusicStyleId(styleId: ArtStyleId | string | undefined): ArtStyleId {
  if (typeof styleId === 'string' && styleId in STYLE_MUSIC_THEMES) {
    return styleId as ArtStyleId;
  }
  return 'pixel';
}

export function getProceduralMusicTheme(
  styleId: ArtStyleId | string,
  chapter = 1
): ProceduralMusicTheme & { effectiveTempoMs: number; pitchFactor: number } {
  const normalizedId = normalizeMusicStyleId(styleId);
  const base = STYLE_MUSIC_THEMES[normalizedId];
  const ch = chapter === 2 ? 2 : chapter === 3 ? 3 : 1;
  const tempoScale = ch === 3 ? 0.86 : ch === 2 ? 0.93 : 1.0;
  const pitchFactor = ch === 3 ? 0.8909 : ch === 2 ? 0.94387 : 1.0;
  return {
    ...base,
    effectiveTempoMs: Math.max(180, Math.min(520, Math.round(base.tempoMs * tempoScale))),
    pitchFactor,
  };
}

export function computeThemeStepNotes(
  styleId: ArtStyleId | string,
  chapter: number,
  stepIdx: number
): ProceduralMusicStepNotes {
  const theme = getProceduralMusicTheme(styleId, chapter);
  const safeStep = Number.isFinite(stepIdx) ? Math.abs(Math.floor(stepIdx)) : 0;
  const baseFreq = theme.scaleHz[safeStep % theme.scaleHz.length]!;
  const leadHz = normalizeFreq(baseFreq * theme.pitchFactor);
  const bassHz = normalizeFreq(leadHz * theme.bassMultiplier);
  const hasArp = safeStep % 4 === 1 || safeStep % 4 === 3;
  const arpHz = hasArp ? normalizeFreq(leadHz * theme.arpRatio) : null;
  const panDir = safeStep % 2 === 0 ? 1 : -1;
  return {
    styleId: theme.styleId,
    chapter: chapter === 2 ? 2 : chapter === 3 ? 3 : 1,
    tempoMs: theme.effectiveTempoMs,
    leadHz,
    bassHz,
    arpHz,
    leadWave: theme.leadWave,
    bassWave: theme.bassWave,
    arpWave: theme.arpWave,
    leadGain: theme.leadGain,
    bassGain: theme.bassGain,
    arpGain: theme.arpGain,
    noteDurationSec: theme.noteDurationSec,
    pan: Number((panDir * theme.stereoSpread).toFixed(3)),
  };
}

export interface BowoAudioDispatchInput {
  slash: boolean;
  hit: boolean;
  heavyHit: boolean;
  enemyHit?: boolean;
  jump?: boolean;
  dash: boolean;
  heal: boolean;
  shard: boolean;
  coin?: boolean;
  potion: boolean;
  gateOpened: boolean;
  levelUp: boolean;
  victory: boolean;
  gameover: boolean;
}

export interface MungilAudioBusOptions {
  audioContextFactory?: () => AudioContext | null;
  onDiagnostic?: (event: AudioDiagnosticEvent) => void;
}

export interface MungilAudioBus {
  unlock: () => void;
  suspend: () => void;
  resume: () => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => boolean;
  isMuted: () => boolean;
  setLowPowerMode?: (enabled: boolean) => void;
  setChapter: (chapter: number) => void;
  setStyleTheme: (styleId: ArtStyleId | string) => void;
  getStyleTheme: () => ArtStyleId;
  playSlash: () => void;
  playAttack: (heavy?: boolean) => void;
  playJump: () => void;
  playHit: (heavy?: boolean) => void;
  playEnemyHit: (defeated?: boolean) => void;
  playTelegraph: (boss?: boolean) => void;
  playShard: (comboHint?: number) => void;
  playCoin: () => void;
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
  ) => Promise<{ ok: boolean; durationSec?: number; format?: string; noteCount?: number; reason?: string }>;
  setCustomSfxFromBytes: (
    bytes: Uint8Array | null,
    mime?: string
  ) => Promise<{ ok: boolean; durationSec?: number; format?: string; noteCount?: number; reason?: string }>;
  playCustomSfx: () => boolean;
  hasCustomBgm: () => boolean;
  hasCustomSfx: () => boolean;
  getAudioFxConfig: () => AudioFxConfig;
  setAudioFxConfig: (next: Partial<AudioFxConfig>) => AudioFxConfig;
  dispose: () => void;
}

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

export function createMungilAudioBus(options: MungilAudioBusOptions = {}): MungilAudioBus {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let compressor: DynamicsCompressorNode | null = null;
  let musicGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let sfxEqLow: BiquadFilterNode | null = null;
  let sfxEqMid: BiquadFilterNode | null = null;
  let sfxEqHigh: BiquadFilterNode | null = null;
  let sfxLowpass: BiquadFilterNode | null = null;
  let sfxDryGain: GainNode | null = null;
  let sfxWetGain: GainNode | null = null;
  let sfxConvolver: ConvolverNode | null = null;
  let lastImpulseDecaySec = -1;
  let audioFxConfig: AudioFxConfig = createAudioFxPresetConfig('balanced');
  const voicePool = new BoundedAudioVoicePool(MAX_AUDIO_VOICES);
  let disposed = false;
  let bgmLoadSeq = 0;
  let sfxLoadSeq = 0;
  let muted = false;
  let chapter = 1;
  let currentStyleId: ArtStyleId = 'pixel';
  let stepIdx = 0;
  let seqTimer = 0;
  let appActive = true;
  let lowPowerMode = false;
  const lastSfxByChannel = new Map<string, number>();
  let shardStreak = 0;
  let lastShardMs = -Infinity;
  let sfxNoiseBuffer: AudioBuffer | null = null;
  let customBgmBuffer: AudioBuffer | null = null;
  let customBgmSource: AudioBufferSourceNode | null = null;
  let customBgmElement: HTMLAudioElement | null = null;
  let customBgmBlobUrl: string | null = null;
  let customBgmMidiPlan: MidiPlaybackPlan | null = null;
  let midiBgmTimer = 0;
  let midiBgmLoopStartSec = 0;
  let midiBgmNextIdx = 0;
  let midiBgmLastPosSec = 0;
  let customSfxBuffer: AudioBuffer | null = null;
  let customSfxElement: HTMLAudioElement | null = null;
  let customSfxBlobUrl: string | null = null;
  let customSfxMidiPlan: MidiPlaybackPlan | null = null;

  function setAudioParamSmooth(param: AudioParam | undefined, targetValue: number): void {
    if (!param || !ctx || !Number.isFinite(targetValue)) return;
    try {
      if (typeof param.setTargetAtTime === 'function') {
        param.setTargetAtTime(targetValue, ctx.currentTime, 0.015);
      } else {
        param.value = targetValue;
      }
    } catch {
      try {
        param.value = targetValue;
      } catch {
        // ignore mock read-only errors
      }
    }
  }

  function refreshReverbImpulse(force = false): void {
    if (!ctx || !sfxConvolver || typeof ctx.createBuffer !== 'function') return;
    if (!force && Math.abs(audioFxConfig.reverbDecaySec - lastImpulseDecaySec) < 0.02) return;
    try {
      const rate = Math.max(8000, Math.min(48000, Math.floor(ctx.sampleRate || 44100)));
      const ir = synthesizeReverbImpulseSamples(rate, audioFxConfig.reverbDecaySec);
      const buf = ctx.createBuffer(2, ir.frameCount, ir.sampleRate);
      if (typeof buf.copyToChannel === 'function') {
        buf.copyToChannel(ir.left, 0);
        buf.copyToChannel(ir.right, 1);
      } else {
        buf.getChannelData(0).set(ir.left);
        if (buf.numberOfChannels > 1) buf.getChannelData(1).set(ir.right);
      }
      sfxConvolver.buffer = buf;
      lastImpulseDecaySec = audioFxConfig.reverbDecaySec;
    } catch {
      // keep existing buffer if context restricts buffer allocation
    }
  }

  function applyAudioFxToGraph(): void {
    if (!ctx) return;
    const active = audioFxConfig.enabled;
    if (sfxEqLow && sfxEqMid && sfxEqHigh && sfxLowpass) {
      setAudioParamSmooth(sfxEqLow.frequency, audioFxConfig.lowFreqHz);
      setAudioParamSmooth(sfxEqLow.gain, active ? audioFxConfig.lowGainDb : 0);

      setAudioParamSmooth(sfxEqMid.frequency, audioFxConfig.midFreqHz);
      setAudioParamSmooth(sfxEqMid.gain, active ? audioFxConfig.midGainDb : 0);
      setAudioParamSmooth(sfxEqMid.Q, audioFxConfig.midQ);

      setAudioParamSmooth(sfxEqHigh.frequency, audioFxConfig.highFreqHz);
      setAudioParamSmooth(sfxEqHigh.gain, active ? audioFxConfig.highGainDb : 0);

      setAudioParamSmooth(sfxLowpass.frequency, active ? audioFxConfig.lowpassHz : 16000);
    }
    if (sfxDryGain && sfxWetGain) {
      const wet = active ? audioFxConfig.reverbWetMix : 0;
      const dry = active ? Math.max(0.45, 1 - wet * 0.35) : 1;
      setAudioParamSmooth(sfxDryGain.gain, dry);
      setAudioParamSmooth(sfxWetGain.gain, wet);
    }
    if (sfxConvolver && (active || lastImpulseDecaySec < 0)) {
      refreshReverbImpulse();
    }
  }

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
      master = ctx.createGain();
      musicGain = ctx.createGain();
      sfxGain = ctx.createGain();
      musicGain.gain.value = 0.08;
      sfxGain.gain.value = 0.42;
      master.gain.value = muted ? 0 : 0.85;
      musicGain.connect(master);

      if (typeof ctx.createBiquadFilter === 'function') {
        sfxEqLow = ctx.createBiquadFilter();
        sfxEqLow.type = 'lowshelf';
        sfxEqMid = ctx.createBiquadFilter();
        sfxEqMid.type = 'peaking';
        sfxEqHigh = ctx.createBiquadFilter();
        sfxEqHigh.type = 'highshelf';
        sfxLowpass = ctx.createBiquadFilter();
        sfxLowpass.type = 'lowpass';
        sfxLowpass.Q.value = 0.707;

        sfxGain.connect(sfxEqLow);
        sfxEqLow.connect(sfxEqMid);
        sfxEqMid.connect(sfxEqHigh);
        sfxEqHigh.connect(sfxLowpass);

        if (typeof ctx.createConvolver === 'function' && typeof ctx.createBuffer === 'function') {
          sfxDryGain = ctx.createGain();
          sfxWetGain = ctx.createGain();
          sfxConvolver = ctx.createConvolver();
          sfxLowpass.connect(sfxDryGain);
          sfxDryGain.connect(master);
          sfxLowpass.connect(sfxWetGain);
          sfxWetGain.connect(sfxConvolver);
          sfxConvolver.connect(master);
        } else {
          sfxLowpass.connect(master);
        }
        applyAudioFxToGraph();
      } else {
        sfxGain.connect(master);
      }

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
      options.onDiagnostic?.({
        severity: 'error',
        code: 'AUDIO.CONTEXT_INIT_FAILED',
        message: 'Failed to initialize Web Audio bus context.',
      });
      return null;
    }
  }

  function acquireBusVoice(channelLabel: string): boolean {
    if (voicePool.tryAcquire()) return true;
    const dropped = voicePool.droppedVoices;
    if (dropped === 1 || dropped % 8 === 0) {
      options.onDiagnostic?.({
        severity: 'warning',
        code: 'AUDIO.BUS_VOICE_DROP',
        message: `Audio voice pool saturated (${voicePool.maxVoices}); dropped ${channelLabel} voice.`,
        fields: { droppedVoices: dropped, maxVoices: voicePool.maxVoices, channel: channelLabel },
      });
    }
    return false;
  }

  function scheduleTone(
    target: 'music' | 'sfx',
    freq: number,
    durSec: number,
    type: OscillatorType,
    peakGain: number,
    endFreq?: number,
    pan = 0,
    delaySec = 0
  ): void {
    if (disposed || !ctx || muted || !appActive) return;
    const bus = target === 'music' ? musicGain : sfxGain;
    if (!bus) return;
    if (!acquireBusVoice(target)) return;
    const safeDelay = Number.isFinite(delaySec) ? Math.max(0, Math.min(1, delaySec)) : 0;
    const now = ctx.currentTime + safeDelay;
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
    const step = computeThemeStepNotes(currentStyleId, chapter, stepIdx);
    scheduleTone('music', step.leadHz, step.noteDurationSec, step.leadWave, step.leadGain, undefined, step.pan);
    if (stepIdx % 2 === 0) {
      scheduleTone('music', step.bassHz, Math.min(0.45, step.noteDurationSec * 1.45), step.bassWave, step.bassGain, undefined, 0);
    }
    // Skip optional arpeggio voice in low-power mode to cut oscillator CPU wakeups by ~33%.
    if (!lowPowerMode && step.arpHz !== null) {
      scheduleTone('music', step.arpHz, Math.max(0.08, step.noteDurationSec * 0.68), step.arpWave, step.arpGain, undefined, -step.pan);
    }
    stepIdx = (stepIdx + 1) % 8;
  }

  function midiChannelWave(channel: number): OscillatorType {
    if (channel === 9) return 'triangle';
    if (channel === 1 || channel === 2) return 'sawtooth';
    if (channel === 3 || channel === 4) return 'square';
    return 'triangle';
  }

  function tickMidiBgmScheduler(): void {
    if (disposed || muted || !appActive || !ctx || ctx.state !== 'running' || !customBgmMidiPlan) {
      return;
    }
    const plan = customBgmMidiPlan;
    if (plan.notes.length === 0 || plan.totalDurationSec <= 0) return;
    const loopDur = Math.max(0.25, plan.totalDurationSec);
    const lookaheadSec = lowPowerMode ? 0.14 : 0.2;
    const now = ctx.currentTime;
    const elapsed = now - midiBgmLoopStartSec;
    if (elapsed >= loopDur) {
      const wrapped = elapsed % loopDur;
      midiBgmLoopStartSec = now - wrapped;
      midiBgmNextIdx = 0;
      midiBgmLastPosSec = -0.001;
    }
    const relNow = now - midiBgmLoopStartSec;
    const windowEnd = relNow + lookaheadSec;
    let scheduled = 0;
    const maxPerTick = lowPowerMode ? 6 : 12;

    while (midiBgmNextIdx < plan.notes.length && scheduled < maxPerTick) {
      const note = plan.notes[midiBgmNextIdx]!;
      if (note.timeSec > windowEnd) break;
      midiBgmNextIdx += 1;
      if (note.timeSec + 0.04 < midiBgmLastPosSec) continue;
      const delaySec = Math.max(0, note.timeSec - relNow);
      const isDrum = note.channel === 9;
      const peakGain = Math.min(0.2, Math.max(0.03, note.velocity * (isDrum ? 0.16 : 0.13)));
      const pan = ((note.channel % 5) - 2) * 0.14;
      scheduleTone(
        'music',
        isDrum ? (note.midiNote < 40 ? 92 : note.midiNote < 48 ? 168 : 290) : note.freqHz,
        isDrum ? 0.075 : note.durationSec,
        midiChannelWave(note.channel),
        peakGain,
        isDrum ? 44 : undefined,
        pan,
        delaySec,
      );
      scheduled += 1;
    }
    midiBgmLastPosSec = relNow;

    if (midiBgmNextIdx >= plan.notes.length && windowEnd >= loopDur) {
      midiBgmLoopStartSec += loopDur;
      midiBgmNextIdx = 0;
      midiBgmLastPosSec = -0.001;
    }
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
    if (typeof window !== 'undefined' && midiBgmTimer !== 0) {
      window.clearInterval(midiBgmTimer);
    }
    midiBgmTimer = 0;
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
    if (customBgmMidiPlan && ctx && musicGain && ctx.state === 'running' && typeof window !== 'undefined') {
      if (midiBgmTimer !== 0) return;
      midiBgmLoopStartSec = ctx.currentTime;
      midiBgmNextIdx = 0;
      midiBgmLastPosSec = -0.001;
      tickMidiBgmScheduler();
      midiBgmTimer = window.setInterval(tickMidiBgmScheduler, lowPowerMode ? 90 : 65);
      return;
    }
    if (customBgmElement && !customBgmBuffer && !customBgmMidiPlan) {
      customBgmElement.muted = muted;
      customBgmElement.volume = 0.25;
      void customBgmElement.play().catch(() => undefined);
    }
  }

  function startSequencer(): void {
    if (disposed || typeof window === 'undefined' || muted || !appActive) return;
    if (customBgmBuffer || customBgmMidiPlan || customBgmElement) {
      startCustomBgmPlayback();
      return;
    }
    if (seqTimer !== 0) return;
    const theme = getProceduralMusicTheme(currentStyleId, chapter);
    seqTimer = window.setInterval(tickMusicStep, theme.effectiveTempoMs);
  }

  function stopSequencer(): void {
    if (typeof window !== 'undefined' && seqTimer !== 0) {
      window.clearInterval(seqTimer);
    }
    seqTimer = 0;
    stopCustomBgmPlayback();
  }

  function canTriggerSfx(channel: string, minGapMs = 45): boolean {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const lastMs = lastSfxByChannel.get(channel) ?? -Infinity;
    if (nowMs - lastMs < minGapMs) return false;
    lastSfxByChannel.set(channel, nowMs);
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
    setLowPowerMode(enabled: boolean) {
      const next = Boolean(enabled);
      if (next === lowPowerMode) return;
      lowPowerMode = next;
      if (musicGain && ctx) {
        setAudioParamSmooth(musicGain.gain, next ? 0.055 : 0.08);
      }
      if (sfxWetGain && ctx) {
        const wet = !next && audioFxConfig.enabled ? audioFxConfig.reverbWetMix : 0;
        setAudioParamSmooth(sfxWetGain.gain, wet);
      }
    },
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
    setStyleTheme(nextStyleId: ArtStyleId | string) {
      const normalized = normalizeMusicStyleId(nextStyleId);
      if (normalized !== currentStyleId) {
        currentStyleId = normalized;
        stepIdx = 0;
        if (seqTimer !== 0) {
          stopSequencer();
          startSequencer();
        }
      }
    },
    getStyleTheme: () => currentStyleId,
    playSlash() {
      if (!canTriggerSfx('slash', 55)) return;
      scheduleTone('sfx', 420, 0.09, 'triangle', 0.14, 190);
    },
    playAttack(heavy = false) {
      if (!canTriggerSfx('attack', 55)) return;
      const startHz = heavy ? 540 : 480;
      const endHz = heavy ? 125 : 175;
      scheduleTone('sfx', startHz, heavy ? 0.14 : 0.095, 'triangle', heavy ? 0.19 : 0.15, endHz);
      scheduleTone('sfx', startHz * 1.45, 0.065, 'sawtooth', 0.065, endHz * 1.1, 0, 0.004);
      if (
        !lowPowerMode &&
        !disposed &&
        ctx &&
        sfxGain &&
        !muted &&
        appActive &&
        typeof ctx.createBuffer === 'function' &&
        typeof ctx.createBufferSource === 'function'
      ) {
        if (!voicePool.tryAcquire()) return;
        let released = false;
        const releaseNoise = () => {
          if (released) return;
          released = true;
          voicePool.release();
        };
        try {
          if (!sfxNoiseBuffer) {
            const rate = Math.max(8000, Math.min(96000, Math.floor(ctx.sampleRate || 44100)));
            const len = Math.max(256, Math.floor(rate * 0.12));
            const buf = ctx.createBuffer(1, len, rate);
            const ch = buf.getChannelData(0);
            let seed = 0x5f3759df;
            for (let i = 0; i < len; i++) {
              seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
              ch[i] = ((seed / 0xffffffff) * 2 - 1) * (1 - i / len);
            }
            sfxNoiseBuffer = buf;
          }
          const now = ctx.currentTime;
          const dur = heavy ? 0.11 : 0.08;
          const src = ctx.createBufferSource();
          src.buffer = sfxNoiseBuffer;
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(heavy ? 0.16 : 0.11, now + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          let filter: BiquadFilterNode | null = null;
          if (typeof ctx.createBiquadFilter === 'function') {
            filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(heavy ? 1750 : 2200, now);
            filter.frequency.exponentialRampToValueAtTime(heavy ? 780 : 960, now + dur);
            filter.Q.setValueAtTime(1.6, now);
            src.connect(filter);
            filter.connect(gain);
          } else {
            src.connect(gain);
          }
          gain.connect(sfxGain);
          src.onended = () => {
            releaseNoise();
            try {
              src.disconnect();
              filter?.disconnect();
              gain.disconnect();
            } catch {
              // ignore
            }
          };
          src.start(now);
          src.stop(now + dur + 0.015);
        } catch {
          releaseNoise();
        }
      }
    },
    playJump() {
      if (!canTriggerSfx('jump', 65)) return;
      scheduleTone('sfx', 220, 0.13, 'triangle', 0.14, 540);
      scheduleTone('sfx', 440, 0.09, 'sine', 0.07, 820, 0, 0.015);
    },
    playHit(heavy = false) {
      if (!canTriggerSfx('hit', 40)) return;
      scheduleTone('sfx', heavy ? 135 : 220, heavy ? 0.16 : 0.08, 'square', heavy ? 0.18 : 0.11, 70);
    },
    playEnemyHit(defeated = false) {
      if (!canTriggerSfx('enemyHit', 40)) return;
      scheduleTone('sfx', defeated ? 165 : 280, defeated ? 0.16 : 0.09, 'sawtooth', defeated ? 0.18 : 0.15, 78);
      scheduleTone('sfx', defeated ? 120 : 185, defeated ? 0.14 : 0.07, 'square', defeated ? 0.14 : 0.11, 58, 0, 0.012);
    },
    playTelegraph(boss = false) {
      if (!canTriggerSfx('telegraph', 180)) return;
      const baseHz = boss ? 310 : 420;
      scheduleTone('sfx', baseHz, 0.085, 'triangle', boss ? 0.15 : 0.11, baseHz * 1.32);
      scheduleTone('sfx', baseHz * 1.48, 0.095, 'sine', boss ? 0.13 : 0.095, baseHz * 1.15, 0, 0.09);
    },
    playShard(comboHint) {
      if (!canTriggerSfx('shard', 40)) return;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (typeof comboHint === 'number' && Number.isFinite(comboHint)) {
        shardStreak = Math.max(0, Math.min(SHARD_MAX_COMBO_STEP, Math.floor(comboHint)));
      } else if (nowMs - lastShardMs <= SHARD_COMBO_WINDOW_MS) {
        shardStreak = Math.min(SHARD_MAX_COMBO_STEP, shardStreak + 1);
      } else {
        shardStreak = 0;
      }
      lastShardMs = nowMs;
      const mul = computeShardStreakMultiplier(shardStreak);
      scheduleTone('sfx', 1046.5 * mul, 0.075, 'sine', 0.14, 1108.73 * mul);
      scheduleTone('sfx', 1318.51 * mul, 0.085, 'triangle', 0.12, 1396.91 * mul, 0.18, 0.045);
      scheduleTone('sfx', 1567.98 * mul, 0.14, 'sine', 0.11, 1975.53 * mul, -0.18, 0.09);
    },
    playCoin() {
      if (!canTriggerSfx('coin', 40)) return;
      scheduleTone('sfx', 659.25, 0.08, 'triangle', 0.13, 987.77);
      scheduleTone('sfx', 987.77, 0.11, 'sine', 0.12, 1318.51, 0, 0.055);
    },
    playDash() {
      if (!canTriggerSfx('dash', 80)) return;
      scheduleTone('sfx', 240, 0.14, 'sawtooth', 0.1, 520);
    },
    playHeal() {
      if (!canTriggerSfx('heal', 80)) return;
      scheduleTone('sfx', 523.25, 0.14, 'sine', 0.14, 783.99);
    },
    playPickup(isPotion = false) {
      if (isPotion) {
        if (!canTriggerSfx('potion', 40)) return;
        scheduleTone('sfx', 587.33, 0.15, 'sine', 0.15, 880);
      } else {
        this.playCoin();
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
      if (!canTriggerSfx('ui', 40)) return;
      scheduleTone('sfx', 620, 0.05, 'sine', 0.08);
    },
    playSpatialTone(freq: number, durSec: number, wave: OscillatorType, peakGain: number, pan = 0) {
      if (!canTriggerSfx('spatial', 35)) return;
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
        audioFxActive: Boolean(sfxEqLow && audioFxConfig.enabled),
        reverbActive: Boolean(sfxConvolver && audioFxConfig.enabled && audioFxConfig.reverbWetMix > 0),
        activeStyleId: currentStyleId,
        chapter,
        sequencerRunning: seqTimer !== 0 || Boolean(customBgmSource) || midiBgmTimer !== 0,
        lowPowerMode,
      };
    },
    async setCustomBgmFromBytes(bytes: Uint8Array | null, mime = 'audio/ogg') {
      const reqId = ++bgmLoadSeq;
      if (disposed) return { ok: false, reason: 'AUDIO_DISPOSED' };
      if (bytes && bytes.byteLength > MAX_CUSTOM_AUDIO_BYTES) {
        options.onDiagnostic?.({
          severity: 'warning',
          code: 'AUDIO.CUSTOM_BGM_TOO_LARGE',
          message: `Custom BGM payload rejected (${bytes.byteLength} bytes exceeds cap).`,
          fields: { byteLength: bytes.byteLength, maxBytes: MAX_CUSTOM_AUDIO_BYTES },
        });
        return { ok: false, reason: 'AUDIO_TOO_LARGE' };
      }
      stopCustomBgmPlayback();
      customBgmBuffer = null;
      customBgmMidiPlan = null;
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

      if (isMidiMime(safeMime) || isMidiBytes(bytes)) {
        const plan = buildMidiPlaybackPlan(bytes, 512);
        if (plan.noteCount === 0) {
          options.onDiagnostic?.({
            severity: 'warning',
            code: 'AUDIO.CUSTOM_BGM_MIDI_EMPTY',
            message: 'MIDI file contains no playable Note-On events.',
          });
          return { ok: false, reason: 'MIDI_EMPTY_OR_INVALID' };
        }
        if (disposed || reqId !== bgmLoadSeq) {
          return { ok: false, reason: disposed ? 'AUDIO_DISPOSED' : 'SUPERSEDED' };
        }
        customBgmMidiPlan = plan;
        if (ac && !muted && appActive && ac.state === 'running') {
          startCustomBgmPlayback();
        }
        return {
          ok: true,
          durationSec: Number(plan.totalDurationSec.toFixed(2)),
          format: 'midi',
          noteCount: plan.noteCount,
        };
      }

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
        options.onDiagnostic?.({
          severity: 'warning',
          code: 'AUDIO.CUSTOM_BGM_DECODE_FAILED',
          message: `Failed to decode custom BGM (${safeMime}).`,
          fields: { mime: safeMime },
        });
        return { ok: false, reason: 'AUDIO_DECODE_FAILED' };
      }
    },
    async setCustomSfxFromBytes(bytes: Uint8Array | null, mime = 'audio/ogg') {
      const reqId = ++sfxLoadSeq;
      if (disposed) return { ok: false, reason: 'AUDIO_DISPOSED' };
      if (bytes && bytes.byteLength > MAX_CUSTOM_AUDIO_BYTES) {
        options.onDiagnostic?.({
          severity: 'warning',
          code: 'AUDIO.CUSTOM_SFX_TOO_LARGE',
          message: `Custom SFX payload rejected (${bytes.byteLength} bytes exceeds cap).`,
          fields: { byteLength: bytes.byteLength, maxBytes: MAX_CUSTOM_AUDIO_BYTES },
        });
        return { ok: false, reason: 'AUDIO_TOO_LARGE' };
      }
      customSfxBuffer = null;
      customSfxMidiPlan = null;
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
      if (isMidiMime(safeMime) || isMidiBytes(bytes)) {
        const plan = buildMidiPlaybackPlan(bytes, 32);
        if (plan.noteCount === 0) {
          return { ok: false, reason: 'MIDI_EMPTY_OR_INVALID' };
        }
        if (disposed || reqId !== sfxLoadSeq) {
          return { ok: false, reason: disposed ? 'AUDIO_DISPOSED' : 'SUPERSEDED' };
        }
        customSfxMidiPlan = plan;
        return {
          ok: true,
          durationSec: Number(Math.min(2.5, plan.totalDurationSec).toFixed(2)),
          format: 'midi',
          noteCount: plan.noteCount,
        };
      }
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
        options.onDiagnostic?.({
          severity: 'warning',
          code: 'AUDIO.CUSTOM_SFX_DECODE_FAILED',
          message: `Failed to decode custom SFX (${safeMime}).`,
          fields: { mime: safeMime },
        });
        return { ok: false, reason: 'AUDIO_DECODE_FAILED' };
      }
    },
    playCustomSfx() {
      if (disposed || muted || !appActive) return false;
      if (!canTriggerSfx('customSfx', 45)) return false;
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
      if (customSfxMidiPlan && ctx && sfxGain && ctx.state === 'running') {
        const notes = customSfxMidiPlan.notes.slice(0, 12);
        const baseTime = notes[0]?.timeSec ?? 0;
        let triggered = false;
        for (const n of notes) {
          const delaySec = Math.max(0, Math.min(1, n.timeSec - baseTime));
          const isDrum = n.channel === 9;
          scheduleTone(
            'sfx',
            isDrum ? (n.midiNote < 44 ? 110 : 280) : n.freqHz,
            Math.min(0.45, Math.max(0.05, n.durationSec)),
            midiChannelWave(n.channel),
            Math.min(0.24, Math.max(0.05, n.velocity * 0.22)),
            isDrum ? 48 : undefined,
            0,
            delaySec,
          );
          triggered = true;
        }
        return triggered;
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
    hasCustomBgm: () => Boolean(customBgmBuffer || customBgmMidiPlan || customBgmElement),
    hasCustomSfx: () => Boolean(customSfxBuffer || customSfxMidiPlan || customSfxElement),
    getAudioFxConfig: () => ({ ...audioFxConfig }),
    setAudioFxConfig(next: Partial<AudioFxConfig>) {
      audioFxConfig = normalizeAudioFxConfig({ ...audioFxConfig, ...next });
      applyAudioFxToGraph();
      return { ...audioFxConfig };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      bgmLoadSeq += 1;
      sfxLoadSeq += 1;
      appActive = false;
      stopSequencer();
      voicePool.reset();
      customBgmBuffer = null;
      customBgmMidiPlan = null;
      customSfxBuffer = null;
      customSfxMidiPlan = null;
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
        sfxEqLow?.disconnect();
        sfxEqMid?.disconnect();
        sfxEqHigh?.disconnect();
        sfxLowpass?.disconnect();
        sfxDryGain?.disconnect();
        sfxWetGain?.disconnect();
        sfxConvolver?.disconnect();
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
      sfxEqLow = null;
      sfxEqMid = null;
      sfxEqHigh = null;
      sfxLowpass = null;
      sfxDryGain = null;
      sfxWetGain = null;
      sfxConvolver = null;
      lastImpulseDecaySec = -1;
    },
  };
}

export function dispatchBowoAudioEvents(
  bus: Pick<
    MungilAudioBus,
    | 'playCustomSfx'
    | 'playSlash'
    | 'playJump'
    | 'playHit'
    | 'playEnemyHit'
    | 'playCoin'
    | 'playDash'
    | 'playHeal'
    | 'playPickup'
    | 'playGateOpen'
    | 'setChapter'
    | 'playChapterClear'
    | 'playEnd'
  > & { playShard?: () => void },
  ev: BowoAudioDispatchInput,
  level: number
): void {
  if (ev.jump) bus.playJump();
  if (ev.slash) {
    if (!bus.playCustomSfx()) bus.playSlash();
  }
  if (ev.enemyHit) {
    bus.playEnemyHit(ev.heavyHit);
  } else if (ev.heavyHit) {
    bus.playHit(true);
  } else if (ev.hit) {
    bus.playHit(false);
  }
  if (ev.dash) bus.playDash();
  if (ev.heal) bus.playHeal();
  if (ev.potion) {
    bus.playPickup(true);
  } else if (ev.coin) {
    bus.playCoin();
  } else if (ev.shard) {
    if (bus.playShard) bus.playShard();
    else bus.playCoin();
  }
  if (ev.gateOpened) bus.playGateOpen();
  if (ev.levelUp) {
    bus.setChapter(level);
    bus.playChapterClear();
  }
  if (ev.victory) bus.playEnd(true);
  if (ev.gameover) bus.playEnd(false);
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
  if (bytes[0] !== 0x4d || bytes[1] !== 0x54 || bytes[2] !== 0x68 || bytes[3] !== 0x64) return empty;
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

export interface MidiPlaybackNote {
  timeSec: number;
  freqHz: number;
  midiNote: number;
  velocity: number;
  channel: number;
  durationSec: number;
}

export interface MidiPlaybackPlan {
  format: number;
  division: number;
  bpm: number;
  noteCount: number;
  totalDurationSec: number;
  notes: MidiPlaybackNote[];
}

export function midiNoteToHz(midiNote: number): number {
  const safe = Number.isFinite(midiNote) ? Math.max(0, Math.min(127, midiNote)) : 69;
  return normalizeFreq(440 * Math.pow(2, (safe - 69) / 12));
}

/**
 * Compiles a Standard MIDI (.mid/.midi) file (Type 0 or Type 1) into a bounded,
 * time-sorted Web Audio playback plan supporting tempo events, polyphony, and drums.
 */
export function buildMidiPlaybackPlan(bytes: Uint8Array, maxNotes = 512): MidiPlaybackPlan {
  const empty: MidiPlaybackPlan = {
    format: 0,
    division: 480,
    bpm: 120,
    noteCount: 0,
    totalDurationSec: 0,
    notes: [],
  };
  if (!isMidiBytes(bytes) || bytes.byteLength > MAX_MIDI_BYTES) return empty;
  const noteLimit = Number.isSafeInteger(maxNotes) ? Math.max(0, Math.min(MAX_MIDI_NOTES, maxNotes)) : 512;
  if (noteLimit === 0) return empty;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const format = view.getUint16(8, false);
  const trackCount = Math.min(512, view.getUint16(10, false));
  const rawDivision = view.getUint16(12, false) || 480;
  // Negative division indicates SMPTE frames-per-second; fall back to 480 PPQ safely.
  const division = (rawDivision & 0x8000) !== 0 ? 480 : Math.max(1, rawDivision);

  interface RawTrackEvent {
    tick: number;
    kind: 'on' | 'off' | 'tempo';
    channel: number;
    note: number;
    velocity: number;
    microsPerQuarter: number;
  }

  const events: RawTrackEvent[] = [];
  let offset = 14;
  const maxRawEvents = noteLimit * 3 + 128;

  for (let t = 0; t < trackCount && offset + 8 <= bytes.byteLength && events.length < maxRawEvents; t++) {
    const chunkId = view.getUint32(offset, false);
    const chunkLen = view.getUint32(offset + 4, false);
    offset += 8;
    const trackEnd = Math.min(bytes.byteLength, offset + chunkLen);
    if (chunkId !== 0x4d54726b) {
      offset = trackEnd;
      continue;
    }

    let pos = offset;
    let absTick = 0;
    let runningStatus = 0;
    while (pos < trackEnd && events.length < maxRawEvents) {
      let delta = 0;
      for (let k = 0; k < 4 && pos < trackEnd; k++) {
        const b = bytes[pos++]!;
        delta = (delta << 7) | (b & 0x7f);
        if ((b & 0x80) === 0) break;
      }
      absTick += delta;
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
        const metaType = bytes[pos++]!;
        let metaLen = 0;
        for (let k = 0; k < 4 && pos < trackEnd; k++) {
          const b = bytes[pos++]!;
          metaLen = (metaLen << 7) | (b & 0x7f);
          if ((b & 0x80) === 0) break;
        }
        if (metaType === 0x51 && metaLen === 3 && pos + 3 <= trackEnd) {
          const mpq = (bytes[pos]! << 16) | (bytes[pos + 1]! << 8) | bytes[pos + 2]!;
          if (mpq >= 100_000 && mpq <= 2_000_000) {
            events.push({
              tick: absTick,
              kind: 'tempo',
              channel: 0,
              note: 0,
              velocity: 0,
              microsPerQuarter: mpq,
            });
          }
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
          events.push({
            tick: absTick,
            kind: 'on',
            channel: ch,
            note: d1 & 0x7f,
            velocity: d2 & 0x7f,
            microsPerQuarter: 0,
          });
        } else if (high === 0x80 || (high === 0x90 && d2 === 0)) {
          events.push({
            tick: absTick,
            kind: 'off',
            channel: ch,
            note: d1 & 0x7f,
            velocity: 0,
            microsPerQuarter: 0,
          });
        }
      }
    }
    offset = trackEnd;
  }

  events.sort((a, b) => a.tick - b.tick || (a.kind === 'tempo' ? -1 : b.kind === 'tempo' ? 1 : 0));

  let microsPerQuarter = 500_000;
  let initialBpm = 120;
  let seenTempo = false;
  let lastTick = 0;
  let currentTimeSec = 0;
  const activeNotes = new Map<string, MidiPlaybackNote>();
  const notes: MidiPlaybackNote[] = [];

  for (const ev of events) {
    const dtTicks = Math.max(0, ev.tick - lastTick);
    currentTimeSec += (dtTicks / division) * (microsPerQuarter / 1_000_000);
    lastTick = ev.tick;

    if (ev.kind === 'tempo') {
      microsPerQuarter = ev.microsPerQuarter;
      if (!seenTempo) {
        seenTempo = true;
        initialBpm = Math.max(30, Math.min(300, Math.round(60_000_000 / microsPerQuarter)));
      }
      continue;
    }

    const key = `${ev.channel}:${ev.note}`;
    if (ev.kind === 'on') {
      if (notes.length >= noteLimit || currentTimeSec > 300) continue;
      const entry: MidiPlaybackNote = {
        timeSec: Number(currentTimeSec.toFixed(4)),
        freqHz: midiNoteToHz(ev.note),
        midiNote: ev.note,
        velocity: Math.max(0.08, Math.min(1, ev.velocity / 127)),
        channel: ev.channel,
        durationSec: 0.28,
      };
      notes.push(entry);
      activeNotes.set(key, entry);
    } else if (ev.kind === 'off') {
      const open = activeNotes.get(key);
      if (open) {
        open.durationSec = Math.max(0.05, Math.min(2.0, Number((currentTimeSec - open.timeSec).toFixed(3))));
        activeNotes.delete(key);
      }
    }
  }

  let totalDurationSec = 0;
  for (const n of notes) {
    const end = n.timeSec + n.durationSec;
    if (end > totalDurationSec) totalDurationSec = end;
  }

  return {
    format,
    division,
    bpm: initialBpm,
    noteCount: notes.length,
    totalDurationSec: Number(Math.max(0, Math.min(300, totalDurationSec)).toFixed(3)),
    notes,
  };
}


