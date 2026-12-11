/**
 * Pure Web Audio Equalizer & Synthetic Reverb DSP Configuration + Analytical Curve Evaluator.
 * Designed for low-overhead mobile browsers (Itel A70):
 * - Deterministic biquad frequency response evaluation (Audio EQ Cookbook formulas)
 * - Bounded stereo exponential-decay impulse response synthesis
 * - Finite clamping and safe localStorage persistence
 */

export type AudioFxPresetId =
  | 'balanced'
  | 'warm_cave'
  | 'crisp_arcade'
  | 'deep_dungeon'
  | 'flat';

export interface AudioFxConfig {
  preset: AudioFxPresetId | 'custom';
  enabled: boolean;
  lowFreqHz: number;
  lowGainDb: number;
  midFreqHz: number;
  midGainDb: number;
  midQ: number;
  highFreqHz: number;
  highGainDb: number;
  lowpassHz: number;
  reverbDecaySec: number;
  reverbWetMix: number;
}

export interface AudioEqCurvePoint {
  freqHz: number;
  gainDb: number;
}

export interface AudioFxPresetMeta {
  id: AudioFxPresetId;
  label: string;
  config: AudioFxConfig;
}

export const AUDIO_FX_STORAGE_KEY = 'mungil_sandbox_audio_fx_v1';
export const AUDIO_FX_MAX_REVERB_DECAY_SEC = 3.5;
export const AUDIO_FX_MAX_REVERB_WET = 0.75;

function clampFinite(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export const AUDIO_FX_PRESETS: Readonly<Record<AudioFxPresetId, AudioFxPresetMeta>> = {
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    config: {
      preset: 'balanced',
      enabled: true,
      lowFreqHz: 160,
      lowGainDb: 1.5,
      midFreqHz: 1250,
      midGainDb: 0.5,
      midQ: 1.1,
      highFreqHz: 4800,
      highGainDb: 2.0,
      lowpassHz: 14000,
      reverbDecaySec: 0.75,
      reverbWetMix: 0.18,
    },
  },
  warm_cave: {
    id: 'warm_cave',
    label: 'Warm Cave',
    config: {
      preset: 'warm_cave',
      enabled: true,
      lowFreqHz: 180,
      lowGainDb: 5.0,
      midFreqHz: 850,
      midGainDb: -2.0,
      midQ: 1.2,
      highFreqHz: 4200,
      highGainDb: -4.0,
      lowpassHz: 6200,
      reverbDecaySec: 2.3,
      reverbWetMix: 0.48,
    },
  },
  crisp_arcade: {
    id: 'crisp_arcade',
    label: 'Crisp Arcade',
    config: {
      preset: 'crisp_arcade',
      enabled: true,
      lowFreqHz: 140,
      lowGainDb: -1.5,
      midFreqHz: 1900,
      midGainDb: 4.5,
      midQ: 1.4,
      highFreqHz: 5200,
      highGainDb: 5.5,
      lowpassHz: 15500,
      reverbDecaySec: 0.35,
      reverbWetMix: 0.1,
    },
  },
  deep_dungeon: {
    id: 'deep_dungeon',
    label: 'Deep Dungeon',
    config: {
      preset: 'deep_dungeon',
      enabled: true,
      lowFreqHz: 130,
      lowGainDb: 6.5,
      midFreqHz: 650,
      midGainDb: -3.5,
      midQ: 1.6,
      highFreqHz: 4000,
      highGainDb: -5.5,
      lowpassHz: 4200,
      reverbDecaySec: 3.1,
      reverbWetMix: 0.6,
    },
  },
  flat: {
    id: 'flat',
    label: 'Flat',
    config: {
      preset: 'flat',
      enabled: true,
      lowFreqHz: 160,
      lowGainDb: 0,
      midFreqHz: 1250,
      midGainDb: 0,
      midQ: 1.0,
      highFreqHz: 4800,
      highGainDb: 0,
      lowpassHz: 16000,
      reverbDecaySec: 0.15,
      reverbWetMix: 0,
    },
  },
};

export function normalizeAudioFxConfig(
  raw?: Partial<AudioFxConfig> | null,
  fallbackPreset: AudioFxPresetId = 'balanced',
): AudioFxConfig {
  const base = AUDIO_FX_PRESETS[fallbackPreset].config;
  if (!raw || typeof raw !== 'object') return { ...base };

  const preset: AudioFxPresetId | 'custom' =
    raw.preset === 'balanced' ||
    raw.preset === 'warm_cave' ||
    raw.preset === 'crisp_arcade' ||
    raw.preset === 'deep_dungeon' ||
    raw.preset === 'flat' ||
    raw.preset === 'custom'
      ? raw.preset
      : base.preset;

  return {
    preset,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
    lowFreqHz: Math.round(clampFinite(raw.lowFreqHz ?? base.lowFreqHz, 60, 400, base.lowFreqHz)),
    lowGainDb: Number(clampFinite(raw.lowGainDb ?? base.lowGainDb, -12, 12, base.lowGainDb).toFixed(1)),
    midFreqHz: Math.round(clampFinite(raw.midFreqHz ?? base.midFreqHz, 350, 4500, base.midFreqHz)),
    midGainDb: Number(clampFinite(raw.midGainDb ?? base.midGainDb, -12, 12, base.midGainDb).toFixed(1)),
    midQ: Number(clampFinite(raw.midQ ?? base.midQ, 0.4, 4.5, base.midQ).toFixed(2)),
    highFreqHz: Math.round(clampFinite(raw.highFreqHz ?? base.highFreqHz, 2500, 11000, base.highFreqHz)),
    highGainDb: Number(clampFinite(raw.highGainDb ?? base.highGainDb, -12, 12, base.highGainDb).toFixed(1)),
    lowpassHz: Math.round(clampFinite(raw.lowpassHz ?? base.lowpassHz, 1200, 16000, base.lowpassHz)),
    reverbDecaySec: Number(
      clampFinite(raw.reverbDecaySec ?? base.reverbDecaySec, 0.05, AUDIO_FX_MAX_REVERB_DECAY_SEC, base.reverbDecaySec).toFixed(2),
    ),
    reverbWetMix: Number(
      clampFinite(raw.reverbWetMix ?? base.reverbWetMix, 0, AUDIO_FX_MAX_REVERB_WET, base.reverbWetMix).toFixed(2),
    ),
  };
}

export function createAudioFxPresetConfig(
  presetId: AudioFxPresetId,
  overrides?: Partial<AudioFxConfig>,
): AudioFxConfig {
  const base = AUDIO_FX_PRESETS[presetId]?.config ?? AUDIO_FX_PRESETS.balanced.config;
  return normalizeAudioFxConfig({ ...base, ...overrides, preset: overrides ? 'custom' : presetId });
}

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a0: number;
  a1: number;
  a2: number;
}

function biquadMagnitudeSq(c: BiquadCoeffs, omega: number): number {
  const cosW = Math.cos(omega);
  const sinW = Math.sin(omega);
  const cos2W = cosW * cosW - sinW * sinW;
  const sin2W = 2 * sinW * cosW;

  const numRe = c.b0 + c.b1 * cosW + c.b2 * cos2W;
  const numIm = -(c.b1 * sinW + c.b2 * sin2W);
  const denRe = c.a0 + c.a1 * cosW + c.a2 * cos2W;
  const denIm = -(c.a1 * sinW + c.a2 * sin2W);

  const denSq = denRe * denRe + denIm * denIm;
  if (denSq <= 1e-18) return 1;
  return Math.max(1e-8, (numRe * numRe + numIm * numIm) / denSq);
}

function lowShelfCoeffs(freqHz: number, gainDb: number, sampleRate: number): BiquadCoeffs {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.min(sampleRate * 0.45, freqHz)) / sampleRate;
  const cosW = Math.cos(w0);
  const sinW = Math.sin(w0);
  const alpha = (sinW / 2) * Math.SQRT2;
  const beta = 2 * Math.sqrt(A) * alpha;
  return {
    b0: A * ((A + 1) - (A - 1) * cosW + beta),
    b1: 2 * A * ((A - 1) - (A + 1) * cosW),
    b2: A * ((A + 1) - (A - 1) * cosW - beta),
    a0: (A + 1) + (A - 1) * cosW + beta,
    a1: -2 * ((A - 1) + (A + 1) * cosW),
    a2: (A + 1) + (A - 1) * cosW - beta,
  };
}

function highShelfCoeffs(freqHz: number, gainDb: number, sampleRate: number): BiquadCoeffs {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.min(sampleRate * 0.45, freqHz)) / sampleRate;
  const cosW = Math.cos(w0);
  const sinW = Math.sin(w0);
  const alpha = (sinW / 2) * Math.SQRT2;
  const beta = 2 * Math.sqrt(A) * alpha;
  return {
    b0: A * ((A + 1) + (A - 1) * cosW + beta),
    b1: -2 * A * ((A - 1) + (A + 1) * cosW),
    b2: A * ((A + 1) + (A - 1) * cosW - beta),
    a0: (A + 1) - (A - 1) * cosW + beta,
    a1: 2 * ((A - 1) - (A + 1) * cosW),
    a2: (A + 1) - (A - 1) * cosW - beta,
  };
}

function peakingCoeffs(freqHz: number, gainDb: number, q: number, sampleRate: number): BiquadCoeffs {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.min(sampleRate * 0.45, freqHz)) / sampleRate;
  const cosW = Math.cos(w0);
  const sinW = Math.sin(w0);
  const alpha = sinW / (2 * Math.max(0.1, q));
  return {
    b0: 1 + alpha * A,
    b1: -2 * cosW,
    b2: 1 - alpha * A,
    a0: 1 + alpha / A,
    a1: -2 * cosW,
    a2: 1 - alpha / A,
  };
}

function lowpassCoeffs(freqHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const w0 = (2 * Math.PI * Math.min(sampleRate * 0.47, freqHz)) / sampleRate;
  const cosW = Math.cos(w0);
  const sinW = Math.sin(w0);
  const alpha = sinW / (2 * Math.max(0.5, q));
  return {
    b0: (1 - cosW) / 2,
    b1: 1 - cosW,
    b2: (1 - cosW) / 2,
    a0: 1 + alpha,
    a1: -2 * cosW,
    a2: 1 - alpha,
  };
}

export const DEFAULT_EQ_CURVE_FREQUENCIES = [
  50, 80, 120, 180, 260, 400, 620, 950, 1400, 2100, 3200, 4800, 7200, 10500, 14000,
] as const;

export function computeAudioEqResponseCurve(
  rawConfig: Partial<AudioFxConfig>,
  sampleRate = 48000,
  frequencies: readonly number[] = DEFAULT_EQ_CURVE_FREQUENCIES,
): AudioEqCurvePoint[] {
  const cfg = normalizeAudioFxConfig(rawConfig);
  const sr = clampFinite(sampleRate, 22050, 96000, 48000);

  if (!cfg.enabled) {
    return frequencies.map((freqHz) => ({ freqHz, gainDb: 0 }));
  }

  const low = lowShelfCoeffs(cfg.lowFreqHz, cfg.lowGainDb, sr);
  const mid = peakingCoeffs(cfg.midFreqHz, cfg.midGainDb, cfg.midQ, sr);
  const high = highShelfCoeffs(cfg.highFreqHz, cfg.highGainDb, sr);
  const lp = lowpassCoeffs(cfg.lowpassHz, 0.707, sr);

  return frequencies.map((freqHz) => {
    const safeF = clampFinite(freqHz, 20, sr * 0.48, 1000);
    const omega = (2 * Math.PI * safeF) / sr;
    const totalMagSq =
      biquadMagnitudeSq(low, omega) *
      biquadMagnitudeSq(mid, omega) *
      biquadMagnitudeSq(high, omega) *
      biquadMagnitudeSq(lp, omega);
    const gainDb = clampFinite(10 * Math.log10(Math.max(1e-8, totalMagSq)), -24, 18, 0);
    return {
      freqHz: safeF,
      gainDb: Number(gainDb.toFixed(2)),
    };
  });
}

export function buildEqSvgPath(
  points: readonly AudioEqCurvePoint[],
  width = 280,
  height = 84,
  minFreq = 50,
  maxFreq = 14000,
): { linePath: string; areaPath: string; zeroY: number } {
  const safeW = Math.max(40, width);
  const safeH = Math.max(24, height);
  const zeroY = safeH * 0.5;
  if (points.length === 0) {
    return {
      linePath: `M 0 ${zeroY} L ${safeW} ${zeroY}`,
      areaPath: `M 0 ${zeroY} L ${safeW} ${zeroY} L ${safeW} ${safeH} L 0 ${safeH} Z`,
      zeroY,
    };
  }

  const logMin = Math.log10(Math.max(20, minFreq));
  const logSpan = Math.max(0.1, Math.log10(Math.max(minFreq + 10, maxFreq)) - logMin);

  const coords = points.map((pt) => {
    const normX = clampFinite((Math.log10(Math.max(20, pt.freqHz)) - logMin) / logSpan, 0, 1, 0);
    // +15 dB top, -15 dB bottom
    const normGain = clampFinite(pt.gainDb, -16, 16, 0) / 16;
    const x = Number((normX * safeW).toFixed(2));
    const y = Number((zeroY - normGain * (safeH * 0.44)).toFixed(2));
    return { x, y };
  });

  const lineCmds = coords.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`);
  const linePath = lineCmds.join(' ');
  const first = coords[0]!;
  const last = coords[coords.length - 1]!;
  const areaPath = `${linePath} L ${last.x} ${zeroY.toFixed(2)} L ${first.x} ${zeroY.toFixed(2)} Z`;

  return { linePath, areaPath, zeroY };
}

export interface SyntheticReverbImpulse {
  sampleRate: number;
  decaySec: number;
  frameCount: number;
  left: Float32Array<ArrayBuffer>;
  right: Float32Array<ArrayBuffer>;
}

/**
 * Generates a lightweight, deterministic stereo exponential-decay impulse response
 * for Web Audio ConvolverNode. Capped in length for low-RAM mobile hardware (Itel A70).
 */
export function synthesizeReverbImpulseSamples(
  sampleRate: number,
  decaySec: number,
  hfDamping = 0.28,
): SyntheticReverbImpulse {
  const safeRate = Math.round(clampFinite(sampleRate, 8000, 48000, 44100));
  const safeDecay = clampFinite(decaySec, 0.05, AUDIO_FX_MAX_REVERB_DECAY_SEC, 0.75);
  const damp = clampFinite(hfDamping, 0, 0.85, 0.28);
  const frameCount = Math.max(256, Math.min(safeRate * 4, Math.round(safeRate * safeDecay)));

  const left = new Float32Array(new ArrayBuffer(frameCount * 4));
  const right = new Float32Array(new ArrayBuffer(frameCount * 4));

  let seedL = 0x13579bdf;
  let seedR = 0x2468ace1;
  let prevL = 0;
  let prevR = 0;

  for (let i = 0; i < frameCount; i += 1) {
    const t = i / frameCount;
    // Slight early-reflection shimmer + smooth RT60-like exponential tail
    const env = Math.pow(1 - t, 2.2) * Math.exp(-3.2 * t);

    seedL = (Math.imul(1664525, seedL) + 1013904223) >>> 0;
    seedR = (Math.imul(1664525, seedR) + 1013904223) >>> 0;

    const rawL = ((seedL / 0xffffffff) * 2 - 1) * env;
    const rawR = ((seedR / 0xffffffff) * 2 - 1) * env;

    // 1-pole high-frequency air absorption damping
    prevL = prevL * damp + rawL * (1 - damp);
    prevR = prevR * damp + rawR * (1 - damp);

    left[i] = prevL * 0.55;
    right[i] = prevR * 0.55;
  }

  return {
    sampleRate: safeRate,
    decaySec: safeDecay,
    frameCount,
    left,
    right,
  };
}

export function loadSavedAudioFxConfig(): AudioFxConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createAudioFxPresetConfig('balanced');
  }
  try {
    const raw = window.localStorage.getItem(AUDIO_FX_STORAGE_KEY);
    if (!raw) return createAudioFxPresetConfig('balanced');
    const parsed = JSON.parse(raw) as Partial<AudioFxConfig>;
    return normalizeAudioFxConfig(parsed);
  } catch {
    return createAudioFxPresetConfig('balanced');
  }
}

export function saveAudioFxConfig(config: AudioFxConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(AUDIO_FX_STORAGE_KEY, JSON.stringify(normalizeAudioFxConfig(config)));
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}
