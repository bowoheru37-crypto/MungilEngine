/**
 * MungilEngine Offline Music Synthesizer (Offline-First Audio Engine).
 *
 * Generates genuine, seamless, peak-normalized 16-bit PCM WAV soundtracks,
 * game BGM loops, celebratory jingles, and ambient soundscapes completely offline
 * from text prompts and optional image pixel mood analysis.
 */

import { STYLE_MUSIC_THEMES, normalizeAudioSampleRate } from './audio.ts';
import type { MungilMusicMode } from './mungilMusic.ts';
import { fnv1a32Text, uint8ToBase64 } from './runtime/core.ts';
import type { ArtStyleId } from './types.ts';

export const OFFLINE_MUSIC_MODEL_ID = 'offline-studio-synth' as const;
export const OFFLINE_MUSIC_SAMPLE_RATE = 22_050;
export const OFFLINE_MUSIC_MAX_BYTES = 2 * 1024 * 1024; // 2 MB hard cap for Itel A70

export type OfflineMusicTimbre = 'flute' | 'marimba' | 'pluck' | 'brass' | 'synth' | 'pad';

export interface ImageMusicalMood {
  readonly brightness: number; // 0..1
  readonly saturation: number; // 0..1
  readonly warmth: number; // -1 (cool) .. +1 (warm)
  readonly edgeEnergy: number; // 0..1
  readonly pixelHash: number;
}

export interface OfflineMusicPlan {
  readonly mode: MungilMusicMode;
  readonly styleId: ArtStyleId;
  readonly timbre: OfflineMusicTimbre;
  readonly bpm: number;
  readonly keyLabel: string;
  readonly scaleHz: readonly number[];
  readonly bassMultiplier: number;
  readonly durationSec: number;
  readonly barCount: number;
  readonly beatsPerBar: number;
  readonly seed: number;
  readonly drumsEnabled: boolean;
  readonly drumStyle: 'soft' | 'taiko' | 'electronic' | 'none';
  readonly chords: readonly (readonly number[])[];
  readonly moodSummary: string;
}

export interface OfflineMusicGenerationInput {
  readonly prompt: string;
  readonly mode?: MungilMusicMode;
  readonly sampleRate?: number;
  readonly variationSeed?: number;
  readonly sourceImage?: {
    readonly width: number;
    readonly height: number;
    readonly rgba: Uint8ClampedArray;
  } | null;
}

export interface OfflineMusicGenerationResult {
  readonly id: string;
  readonly model: typeof OFFLINE_MUSIC_MODEL_ID;
  readonly mode: MungilMusicMode;
  readonly mimeType: 'audio/wav';
  readonly audioBytes: Uint8Array;
  readonly audioDataUrl: string;
  readonly byteLength: number;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly bpm: number;
  readonly keyLabel: string;
  readonly timbre: OfflineMusicTimbre;
  readonly notes: string;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Extracts lightweight visual mood metrics from a reference RGBA image (O(<=4096) sampled pixels)
 * so offline image-to-music composition reflects palette warmth, brightness, saturation, and contrast.
 */
export function extractImageMusicalMood(
  width: number,
  height: number,
  rgba: Uint8ClampedArray
): ImageMusicalMood {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || rgba.length < 4) {
    return { brightness: 0.5, saturation: 0.4, warmth: 0, edgeEnergy: 0.3, pixelHash: 0 };
  }
  const totalPixels = Math.min(Math.floor(width) * Math.floor(height), Math.floor(rgba.length / 4));
  if (totalPixels <= 0) {
    return { brightness: 0.5, saturation: 0.4, warmth: 0, edgeEnergy: 0.3, pixelHash: 0 };
  }

  const stride = Math.max(1, Math.floor(totalPixels / 1024));
  let count = 0;
  let lumSum = 0;
  let satSum = 0;
  let warmSum = 0;
  let diffSum = 0;
  let prevLum = 0.5;
  let hash = 2166136261;

  for (let idx = 0; idx < totalPixels; idx += stride) {
    const off = idx * 4;
    const a = (rgba[off + 3] ?? 255) / 255;
    if (a < 0.08) continue;
    const r = (rgba[off] ?? 0) / 255;
    const g = (rgba[off + 1] ?? 0) / 255;
    const b = (rgba[off + 2] ?? 0) / 255;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    const warm = r + 0.35 * g - b;

    lumSum += lum;
    satSum += sat;
    warmSum += warm;
    if (count > 0) diffSum += Math.abs(lum - prevLum);
    prevLum = lum;
    hash = Math.imul(hash ^ ((rgba[off]! << 16) | (rgba[off + 1]! << 8) | rgba[off + 2]!), 16777619) >>> 0;
    count += 1;
  }

  if (count === 0) {
    return { brightness: 0.5, saturation: 0.3, warmth: 0, edgeEnergy: 0.25, pixelHash: hash >>> 0 };
  }

  return {
    brightness: Math.max(0, Math.min(1, lumSum / count)),
    saturation: Math.max(0, Math.min(1, satSum / count)),
    warmth: Math.max(-1, Math.min(1, warmSum / count)),
    edgeEnergy: Math.max(0, Math.min(1, (diffSum / Math.max(1, count - 1)) * 2.5)),
    pixelHash: hash >>> 0,
  };
}

const MAJOR_D_HZ = [293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 554.37, 587.33] as const;
const PENTATONIC_C_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25] as const;
const MINOR_EPIC_HZ = [220.0, 246.94, 261.63, 293.66, 329.63, 349.23, 392.0, 440.0] as const;
const LYDIAN_DREAM_HZ = [261.63, 293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 523.25] as const;

export function planOfflineMusicComposition(input: OfflineMusicGenerationInput): OfflineMusicPlan {
  const prompt = (input.prompt || 'Mystic game adventure melody').trim();
  const lower = prompt.toLowerCase();
  const mode: MungilMusicMode = input.mode ?? 'bgm';
  const mood = input.sourceImage
    ? extractImageMusicalMood(input.sourceImage.width, input.sourceImage.height, input.sourceImage.rgba)
    : null;

  // Detect explicit BPM in prompt (e.g. "96 BPM", "138 bpm")
  const bpmMatch = lower.match(/\b(\d{2,3})\s*bpm\b/);
  let bpm = bpmMatch ? Math.max(62, Math.min(176, Number(bpmMatch[1]))) : 0;

  // Infer style & scale from keywords
  let styleId: ArtStyleId = 'anime';
  let timbre: OfflineMusicTimbre = 'flute';
  let keyLabel = 'C Pentatonic';
  let scaleHz: readonly number[] = PENTATONIC_C_HZ;
  let drumStyle: OfflineMusicPlan['drumStyle'] = 'soft';

  if (/boss|taiko|combat|battle|action|rock|shamisen|war|intense|fast|overdrive/.test(lower) || mode === 'soundtrack') {
    styleId = /cyber|synth|neon|laser/.test(lower) ? 'cyberpunk' : 'dark';
    timbre = /synth|cyber|neon|bass/.test(lower) ? 'synth' : /shamisen|guitar|pluck|koto/.test(lower) ? 'pluck' : 'brass';
    keyLabel = /d major|heroic|victory/.test(lower) ? 'D Major' : 'A Natural Minor';
    scaleHz = /d major|heroic|victory/.test(lower) ? MAJOR_D_HZ : MINOR_EPIC_HZ;
    drumStyle = /cyber|synth|electronic|retro/.test(lower) ? 'electronic' : 'taiko';
    if (!bpm) bpm = mode === 'soundtrack' ? 128 : 134;
  } else if (/victory|fanfare|jingle|stinger|triumphant|win|level up|celebrat/.test(lower) || mode === 'jingle') {
    styleId = 'anime';
    timbre = /chime|bell|crystal/.test(lower) ? 'marimba' : 'brass';
    keyLabel = 'D Major';
    scaleHz = MAJOR_D_HZ;
    drumStyle = 'soft';
    if (!bpm) bpm = 124;
  } else if (/ambient|ocean|wave|calm|mist|kalimba|pad|dream|lofi|sleep|meditat/.test(lower) || mode === 'ambient') {
    styleId = 'watercolor';
    timbre = /kalimba|marimba|bell/.test(lower) ? 'marimba' : 'pad';
    keyLabel = 'C Lydian';
    scaleHz = LYDIAN_DREAM_HZ;
    drumStyle = /ocean|wave|rain/.test(lower) ? 'none' : 'soft';
    if (!bpm) bpm = 78;
  } else if (/flute|bamboo|sanctum|forest|village|meadow|rpg/.test(lower)) {
    styleId = 'clay';
    timbre = /marimba/.test(lower) ? 'marimba' : 'flute';
    keyLabel = 'C Pentatonic';
    scaleHz = PENTATONIC_C_HZ;
    drumStyle = 'soft';
    if (!bpm) bpm = 96;
  } else if (/8-bit|chiptune|pixel|arcade|retro/.test(lower)) {
    styleId = 'retro';
    timbre = 'synth';
    keyLabel = 'D Dorian';
    scaleHz = STYLE_MUSIC_THEMES.retro.scaleHz;
    drumStyle = 'electronic';
    if (!bpm) bpm = 132;
  } else {
    const theme = STYLE_MUSIC_THEMES[styleId];
    scaleHz = theme.scaleHz;
    if (!bpm) bpm = 104;
  }

  // Override timbre explicitly if named in prompt
  if (/\b(flute|suling|ocarina|woodwind)\b/.test(lower)) timbre = 'flute';
  else if (/\b(marimba|kalimba|xylophone|piano|chime|bell)\b/.test(lower)) timbre = 'marimba';
  else if (/\b(shamisen|harp|lute|guitar|pluck|koto)\b/.test(lower)) timbre = 'pluck';
  else if (/\b(brass|trumpet|horn|fanfare|orchestra)\b/.test(lower)) timbre = 'brass';
  else if (/\b(synth|chiptune|8-bit|8bit|neon|cyber)\b/.test(lower)) timbre = 'synth';
  else if (/\b(pad|ambient|choir|strings)\b/.test(lower)) timbre = 'pad';

  // Apply optional image mood modulation when BPM wasn't explicitly locked
  if (mood) {
    if (!bpmMatch) {
      const tempoShift = Math.round((mood.edgeEnergy - 0.3) * 26 + mood.saturation * 10);
      bpm = Math.max(66, Math.min(168, bpm + tempoShift));
    }
    if (mood.brightness < 0.34 && mode !== 'jingle') {
      scaleHz = MINOR_EPIC_HZ;
      keyLabel = 'A Minor (Moonlit)';
    } else if (mood.warmth > 0.25 && mode === 'bgm') {
      scaleHz = PENTATONIC_C_HZ;
      keyLabel = 'C Pentatonic (Sunlit)';
    }
  }

  const beatsPerBar = 4;
  let barCount = mode === 'jingle' ? 2 : mode === 'ambient' ? 4 : 4;
  const beatSec = 60 / bpm;
  let durationSec = barCount * beatsPerBar * beatSec;

  // Keep jingles concise (~2.5s - 4.2s) and loops compact for fast mobile decoding (< 16s)
  if (mode === 'jingle') {
    durationSec = Math.max(2.4, Math.min(4.2, barCount * beatsPerBar * beatSec));
  } else {
    while (durationSec > 14 && barCount > 2) {
      barCount -= 1;
      durationSec = barCount * beatsPerBar * beatSec;
    }
    while (durationSec < 6.0 && barCount < 6) {
      barCount += 1;
      durationSec = barCount * beatsPerBar * beatSec;
    }
  }

  const chords: readonly (readonly number[])[] =
    keyLabel.includes('Minor')
      ? [
          [0, 2, 4], // i
          [5, 7, 1], // VI
          [2, 4, 6], // III
          [4, 6, 1], // v
        ]
      : mode === 'jingle'
        ? [
            [0, 2, 4], // I
            [4, 6, 7], // V -> I resolve
          ]
        : [
            [0, 2, 4], // I
            [3, 5, 7], // IV / V feel
            [4, 6, 1], // V
            [0, 2, 4], // I
          ];

  const seedBase = fnv1a32Text(`${prompt}|${mode}|${input.variationSeed ?? 0}`);
  const seed = mood ? (seedBase ^ mood.pixelHash) >>> 0 : seedBase;

  return {
    mode,
    styleId,
    timbre,
    bpm,
    keyLabel,
    scaleHz,
    bassMultiplier: 0.5,
    durationSec: Number(durationSec.toFixed(3)),
    barCount,
    beatsPerBar,
    seed,
    drumsEnabled: drumStyle !== 'none' && mode !== 'ambient',
    drumStyle,
    chords,
    moodSummary: mood
      ? `Image-modulated (${Math.round(mood.brightness * 100)}% bright, ${mood.warmth >= 0 ? 'warm' : 'cool'})`
      : 'Prompt-directed synthesis',
  };
}

function sampleOscillator(waveform: OfflineMusicTimbre, phase: number, brightness: number): number {
  const twoPiPhase = phase * Math.PI * 2;
  switch (waveform) {
    case 'flute': {
      const fundamental = Math.sin(twoPiPhase);
      const second = Math.sin(twoPiPhase * 2) * (0.14 + brightness * 0.1);
      const third = Math.sin(twoPiPhase * 3) * 0.04;
      return fundamental * 0.84 + second + third;
    }
    case 'marimba': {
      const fundamental = Math.sin(twoPiPhase);
      const overtone = Math.sin(twoPiPhase * 4) * 0.18;
      return fundamental * 0.85 + overtone;
    }
    case 'pluck': {
      const saw = 2 * (phase - Math.floor(phase + 0.5));
      const sine = Math.sin(twoPiPhase);
      return sine * 0.55 + saw * (0.3 + brightness * 0.15);
    }
    case 'brass': {
      const tri = 2 * Math.abs(2 * (phase - Math.floor(phase + 0.5))) - 1;
      const odd = Math.sin(twoPiPhase) * 0.5 + Math.sin(twoPiPhase * 3) * 0.25 + Math.sin(twoPiPhase * 5) * 0.12;
      return tri * 0.45 + odd * 0.55;
    }
    case 'synth': {
      const sq = Math.sin(twoPiPhase) >= 0 ? 0.65 : -0.65;
      const tri = 2 * Math.abs(2 * (phase - Math.floor(phase + 0.5))) - 1;
      return sq * 0.48 + tri * 0.52;
    }
    case 'pad': {
      return (
        Math.sin(twoPiPhase) * 0.6 +
        Math.sin(twoPiPhase * 1.5) * 0.22 +
        Math.sin(twoPiPhase * 2) * 0.18
      );
    }
  }
}

function noteEnvelope(t: number, dur: number, timbre: OfflineMusicTimbre): number {
  if (t < 0 || t >= dur) return 0;
  const attack = timbre === 'pad' ? 0.14 : timbre === 'flute' ? 0.045 : timbre === 'brass' ? 0.03 : 0.008;
  const release = timbre === 'pad' ? 0.18 : timbre === 'marimba' ? 0.12 : 0.06;
  const attGain = t < attack ? t / Math.max(0.001, attack) : 1;
  const decay = timbre === 'marimba' || timbre === 'pluck'
    ? Math.exp(-t * (timbre === 'marimba' ? 5.8 : 4.2))
    : 1 - 0.25 * (t / Math.max(0.01, dur));
  const relStart = Math.max(attack, dur - release);
  const relGain = t > relStart ? Math.max(0, 1 - (t - relStart) / Math.max(0.001, release)) : 1;
  return attGain * decay * relGain;
}

function encodeMonoPcm16Wav(samples: Int16Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      out[offset + i] = text.charCodeAt(i);
    }
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i += 1) {
    view.setInt16(44 + i * 2, samples[i]!, true);
  }
  return out;
}

/**
 * Generates a playable, loop-safe 16-bit PCM WAV track offline from prompt + optional reference image.
 */
export function synthesizeOfflineMusicWav(input: OfflineMusicGenerationInput): OfflineMusicGenerationResult {
  const plan = planOfflineMusicComposition(input);
  const sampleRate = normalizeAudioSampleRate(input.sampleRate ?? OFFLINE_MUSIC_SAMPLE_RATE);
  const maxFrames = Math.floor((OFFLINE_MUSIC_MAX_BYTES - 44) / 2);
  const totalFrames = Math.max(
    Math.floor(sampleRate * 1.5),
    Math.min(maxFrames, Math.floor(plan.durationSec * sampleRate))
  );
  const mix = new Float32Array(totalFrames);
  const rng = mulberry32(plan.seed);

  const stepSec = 60 / plan.bpm / 2; // eighth-note grid
  const totalSteps = Math.max(4, Math.floor(totalFrames / (stepSec * sampleRate)));
  const scale = plan.scaleHz;

  // Build deterministic melodic motif (8-step A + 8-step B call-and-response)
  const motifA: number[] = [];
  const motifB: number[] = [];
  if (plan.mode === 'jingle') {
    motifA.push(0, 2, 4, 7, 4, 5, 7, 7);
    motifB.push(0, 2, 4, 7, 7, 7, 7, 7);
  } else {
    let cursor = Math.floor(rng() * 3);
    for (let i = 0; i < 8; i += 1) {
      if (i % 2 === 1 && rng() < 0.25) {
        motifA.push(-1); // expressive rest
      } else {
        const delta = Math.floor(rng() * 5) - 2;
        cursor = Math.max(0, Math.min(scale.length - 1, cursor + delta));
        motifA.push(cursor);
      }
    }
    for (let i = 0; i < 8; i += 1) {
      if (i === 7) {
        motifB.push(0); // cadence back to root
      } else if (i % 3 === 2 && rng() < 0.3) {
        motifB.push(-1);
      } else {
        const delta = Math.floor(rng() * 5) - 2;
        cursor = Math.max(0, Math.min(scale.length - 1, cursor + delta));
        motifB.push(cursor);
      }
    }
  }

  let leadPhase = 0;
  let bassPhase = 0;
  let arpPhase = 0;
  let padPhaseA = 0;
  let padPhaseB = 0;
  let lfsr = (plan.seed | 1) >>> 0;

  const isLoopMode = plan.mode === 'bgm' || plan.mode === 'ambient';
  const fadeSamples = Math.min(Math.floor(sampleRate * (isLoopMode ? 0.04 : 0.25)), Math.floor(totalFrames / 6));

  for (let i = 0; i < totalFrames; i += 1) {
    const timeSec = i / sampleRate;
    const stepIndex = Math.min(totalSteps - 1, Math.floor(timeSec / stepSec));
    const localStepTime = timeSec - stepIndex * stepSec;
    const barIndex = Math.floor(stepIndex / 8) % plan.chords.length;
    const stepInBar = stepIndex % 8;
    const chord = plan.chords[barIndex]!;

    // 1. Lead melody
    const activeMotif = barIndex % 2 === 0 ? motifA : motifB;
    const noteDeg = activeMotif[stepInBar] ?? 0;
    let leadSample = 0;
    if (noteDeg >= 0) {
      const baseHz = scale[noteDeg % scale.length]!;
      const vibrato = plan.timbre === 'flute' || plan.timbre === 'pad'
        ? 1 + Math.sin(timeSec * Math.PI * 2 * 5.2) * 0.006
        : 1;
      const freq = baseHz * vibrato;
      leadPhase = (leadPhase + freq / sampleRate) % 1;
      const env = noteEnvelope(localStepTime, stepSec * (plan.mode === 'jingle' && stepIndex >= totalSteps - 2 ? 1.8 : 0.92), plan.timbre);
      leadSample = sampleOscillator(plan.timbre, leadPhase, 0.5) * env * 0.36;
    }

    // 2. Bassline (warm anchor on beats 1 & 3, or driving eighth-note pulse in battle tracks)
    const bassFreq = scale[chord[0]! % scale.length]! * plan.bassMultiplier;
    bassPhase = (bassPhase + bassFreq / sampleRate) % 1;
    const playBassPulse =
      plan.drumStyle === 'electronic' || plan.mode === 'soundtrack'
        ? stepInBar % 2 === 0
        : stepInBar === 0 || stepInBar === 4;
    const bassLocalT = playBassPulse ? localStepTime : localStepTime + stepSec;
    const bassEnv = noteEnvelope(bassLocalT, stepSec * 1.9, 'pluck');
    const bassSample = (Math.sin(bassPhase * Math.PI * 2) * 0.72 + Math.sin(bassPhase * Math.PI * 4) * 0.22) * bassEnv * 0.34;

    // 3. Harmonic Arp & Warm Pad
    const arpDegree = chord[stepInBar % chord.length]!;
    const arpHz = scale[arpDegree % scale.length]! * (plan.mode === 'ambient' ? 1 : 1.5);
    arpPhase = (arpPhase + arpHz / sampleRate) % 1;
    const arpEnv = noteEnvelope(localStepTime, stepSec * 0.85, 'marimba');
    const arpSample = Math.sin(arpPhase * Math.PI * 2) * arpEnv * (plan.mode === 'ambient' ? 0.2 : 0.14);

    const padHzA = scale[chord[0]! % scale.length]!;
    const padHzB = scale[chord[1]! % scale.length]!;
    padPhaseA = (padPhaseA + padHzA / sampleRate) % 1;
    padPhaseB = (padPhaseB + padHzB / sampleRate) % 1;
    const padSwell = 0.65 + 0.35 * Math.sin(timeSec * Math.PI * 2 * 0.25);
    const padSample =
      (sampleOscillator('pad', padPhaseA, 0.3) + sampleOscillator('pad', padPhaseB, 0.3)) *
      0.095 *
      padSwell;

    // 4. Deterministic Light Percussion / Ocean Wash
    let percSample = 0;
    if (plan.drumsEnabled) {
      if ((stepInBar === 0 || stepInBar === 4) && localStepTime < 0.11) {
        const kickFreq = plan.drumStyle === 'taiko' ? 115 - localStepTime * 480 : 140 - localStepTime * 750;
        const kickEnv = Math.exp(-localStepTime * (plan.drumStyle === 'taiko' ? 18 : 28));
        percSample += Math.sin(localStepTime * Math.max(42, kickFreq) * Math.PI * 2) * kickEnv * 0.28;
      }
      if ((stepInBar === 2 || stepInBar === 6) && localStepTime < 0.08) {
        lfsr ^= lfsr << 13;
        lfsr ^= lfsr >>> 17;
        lfsr ^= lfsr << 5;
        const noise = ((lfsr >>> 0) / 4294967295) * 2 - 1;
        const snareEnv = Math.exp(-localStepTime * 36);
        percSample += noise * snareEnv * (plan.drumStyle === 'soft' ? 0.08 : 0.15);
      }
      if (plan.drumStyle !== 'soft' && localStepTime < 0.03) {
        lfsr ^= lfsr << 13;
        lfsr ^= lfsr >>> 17;
        lfsr ^= lfsr << 5;
        const noise = ((lfsr >>> 0) / 4294967295) * 2 - 1;
        percSample += noise * Math.exp(-localStepTime * 80) * 0.06;
      }
    } else if (plan.mode === 'ambient') {
      // Gentle filtered wave shimmer
      lfsr ^= lfsr << 13;
      lfsr ^= lfsr >>> 17;
      lfsr ^= lfsr << 5;
      const noise = ((lfsr >>> 0) / 4294967295) * 2 - 1;
      const waveLfo = 0.5 + 0.5 * Math.sin(timeSec * Math.PI * 2 * 0.18);
      percSample += noise * waveLfo * 0.025;
    }

    let sample = leadSample + bassSample + arpSample + padSample + percSample;

    // Fade in / fade out edges for click-free loops & clean endings
    if (i < fadeSamples) {
      sample *= i / Math.max(1, fadeSamples);
    } else if (i >= totalFrames - fadeSamples) {
      sample *= (totalFrames - 1 - i) / Math.max(1, fadeSamples);
    }

    mix[i] = sample;
  }

  // Peak normalize with gentle soft-limiter
  let peak = 0;
  for (let i = 0; i < totalFrames; i += 1) {
    const abs = Math.abs(mix[i]!);
    if (abs > peak) peak = abs;
  }
  const gain = peak > 0.001 ? 0.86 / peak : 1;
  const pcm = new Int16Array(totalFrames);
  for (let i = 0; i < totalFrames; i += 1) {
    const scaled = Math.tanh(mix[i]! * gain);
    pcm[i] = Math.max(-32767, Math.min(32767, Math.round(scaled * 32767)));
  }

  const audioBytes = encodeMonoPcm16Wav(pcm, sampleRate);
  const audioDataUrl = `data:audio/wav;base64,${uint8ToBase64(audioBytes)}`;
  const durationSec = Number((totalFrames / sampleRate).toFixed(2));
  const id = `synth_${plan.mode}_${plan.seed.toString(36).slice(0, 6)}`;

  return {
    id,
    model: OFFLINE_MUSIC_MODEL_ID,
    mode: plan.mode,
    mimeType: 'audio/wav',
    audioBytes,
    audioDataUrl,
    byteLength: audioBytes.byteLength,
    sampleRate,
    durationSec,
    bpm: plan.bpm,
    keyLabel: plan.keyLabel,
    timbre: plan.timbre,
    notes: `${plan.bpm} BPM · ${plan.keyLabel} · ${plan.timbre.toUpperCase()} · ${durationSec}s · ${plan.moodSummary}`,
  };
}

export type BytebeatFormulaId =
  | 'sierpinski_harmony'
  | 'ancient_automaton'
  | 'cosmic_pulse'
  | 'glitch_matrix';

export interface BytebeatSynthesisOptions {
  readonly formula: BytebeatFormulaId;
  readonly durationSec?: number;
  readonly sampleRate?: number;
  readonly volume?: number;
}

export interface BytebeatSynthesisResult {
  readonly formula: BytebeatFormulaId;
  readonly mimeType: 'audio/wav';
  readonly audioBytes: Uint8Array;
  readonly audioDataUrl: string;
  readonly sampleRate: number;
  readonly durationSec: number;
}

/**
 * Pure integer bitwise Bytebeat oscillator returning 0..255 per tick (DevMber DSP bridge).
 */
export function evaluateBytebeatSample(t: number, formula: BytebeatFormulaId): number {
  const n = Math.max(0, Math.floor(Number.isFinite(t) ? t : 0)) | 0;
  let value = 128;
  switch (formula) {
    case 'sierpinski_harmony':
      value = n & (n >> 8);
      break;
    case 'ancient_automaton':
      value = (n * ((n >> 5) | (n >> 8))) >> (n >> 16);
      break;
    case 'cosmic_pulse':
      value = ((n * ((n >> 8) | (n >> 9))) & 46 & (n >> 8)) ^ ((n & (n >> 13)) | (n >> 6));
      break;
    case 'glitch_matrix':
      value = ((n * 5) & (n >> 7)) | ((n * 3) & (n >> 10));
      break;
  }
  return value & 0xff;
}

/**
 * Synthesizes a compact, click-free 16-bit PCM WAV buffer from a Bytebeat DSP formula.
 */
export function synthesizeBytebeatWav(options: BytebeatSynthesisOptions): BytebeatSynthesisResult {
  const sampleRate = normalizeAudioSampleRate(options.sampleRate ?? 11_025);
  const durationSec = Math.max(0.25, Math.min(8, Number.isFinite(options.durationSec) ? Number(options.durationSec) : 2.5));
  const volume = Math.max(0.1, Math.min(0.95, Number.isFinite(options.volume) ? Number(options.volume) : 0.72));
  const maxFrames = Math.floor((OFFLINE_MUSIC_MAX_BYTES - 44) / 2);
  const totalFrames = Math.max(256, Math.min(maxFrames, Math.floor(sampleRate * durationSec)));
  const pcm = new Int16Array(totalFrames);
  const fadeSamples = Math.min(256, Math.floor(totalFrames / 8));
  const clockScale = 8000 / sampleRate;

  for (let i = 0; i < totalFrames; i += 1) {
    const tick = Math.floor(i * clockScale);
    const rawByte = evaluateBytebeatSample(tick, options.formula);
    let normalized = ((rawByte - 128) / 128) * volume;
    if (i < fadeSamples) normalized *= i / Math.max(1, fadeSamples);
    else if (i >= totalFrames - fadeSamples) normalized *= (totalFrames - 1 - i) / Math.max(1, fadeSamples);
    pcm[i] = Math.max(-32767, Math.min(32767, Math.round(normalized * 32767)));
  }

  const audioBytes = encodeMonoPcm16Wav(pcm, sampleRate);
  return {
    formula: options.formula,
    mimeType: 'audio/wav',
    audioBytes,
    audioDataUrl: `data:audio/wav;base64,${uint8ToBase64(audioBytes)}`,
    sampleRate,
    durationSec: Number((totalFrames / sampleRate).toFixed(3)),
  };
}
