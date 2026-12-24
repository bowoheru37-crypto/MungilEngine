/**
 * MungilEngine Offline Music Synthesizer (Offline-First Audio Engine).
 *
 * Generates genuine, seamless, peak-normalized 16-bit PCM WAV soundtracks,
 * game BGM loops, celebratory jingles, and ambient soundscapes completely offline
 * from text prompts and optional image pixel mood analysis.
 */

import { STYLE_MUSIC_THEMES, normalizeAudioSampleRate } from './audio.ts';
import type { MungilMusicMode } from './mungilMusic.ts';
import { clamp, fnv1a32Text, mulberry32, splitMix32, uint8ToBase64 } from './runtime/core.ts';
import type { ArtStyleId } from './types.ts';

export const OFFLINE_MUSIC_MODEL_ID = 'offline-studio-synth' as const;
export const OFFLINE_MUSIC_SAMPLE_RATE = 22_050;
export const OFFLINE_MUSIC_MAX_BYTES = 2 * 1024 * 1024; // 2 MB hard cap for Itel A70

export type OfflineMusicTimbre =
  | 'flute'
  | 'marimba'
  | 'pluck'
  | 'brass'
  | 'synth'
  | 'pad'
  | 'electric_piano'
  | 'supersaw'
  | 'acid_303'
  | 'gamelan'
  | 'strings'
  | 'organ'
  | 'choir'
  | 'guitar_dist';

export interface ImageMusicalMood {
  readonly brightness: number; // 0..1
  readonly saturation: number; // 0..1
  readonly warmth: number; // -1 (cool) .. +1 (warm)
  readonly edgeEnergy: number; // 0..1
  readonly pixelHash: number;
}

export type OfflineMusicDrumStyle =
  | 'soft'
  | 'taiko'
  | 'electronic'
  | 'breakbeat'
  | 'waltz_shaker'
  | 'gam_bell'
  | 'dnb_fast'
  | 'trap_808'
  | 'bossa_clave'
  | 'four_on_floor'
  | 'koplo_kendang'
  | 'metal_double_kick'
  | 'none';

export type OfflineMusicBassStyle =
  | 'anchor'
  | 'driving_8th'
  | 'syncopated'
  | 'walking'
  | 'sub_drone'
  | 'slap_funk'
  | 'octave_disco'
  | 'acid_pulse';

export type OfflineMusicArpStyle = 'up' | 'down' | 'pendulum' | 'broken' | 'sparse_chime';

export type OfflineMusicForm =
  | 'AB'
  | 'AABA'
  | 'call_response'
  | 'build_drop'
  | 'verse_chorus'
  | 'intro_main_bridge'
  | 'rondo';

export interface OfflineMusicPlan {
  readonly mode: MungilMusicMode;
  readonly genre?: string;
  readonly styleId: ArtStyleId;
  readonly timbre: OfflineMusicTimbre;
  readonly bpm: number;
  readonly keyLabel: string;
  readonly scaleHz: readonly number[];
  readonly bassMultiplier: number;
  readonly durationSec: number;
  readonly barCount: number;
  readonly beatsPerBar: number;
  readonly swingAmount: number;
  readonly seed: number;
  readonly drumsEnabled: boolean;
  readonly drumStyle: OfflineMusicDrumStyle;
  readonly bassStyle: OfflineMusicBassStyle;
  readonly arpStyle: OfflineMusicArpStyle;
  readonly form: OfflineMusicForm;
  readonly reverbWet: number;
  readonly sidechainAmount: number;
  readonly chords: readonly (readonly number[])[];
  readonly bridgeChords: readonly (readonly number[])[];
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
  readonly drumStyle?: OfflineMusicDrumStyle;
  readonly form?: OfflineMusicForm;
  readonly notes: string;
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
    brightness: clamp(lumSum / count, 0, 1),
    saturation: clamp(satSum / count, 0, 1),
    warmth: clamp(warmSum / count, -1, 1),
    edgeEnergy: clamp((diffSum / Math.max(1, count - 1)) * 2.5, 0, 1),
    pixelHash: hash >>> 0,
  };
}

const MAJOR_D_HZ = [293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 554.37, 587.33] as const;
const PENTATONIC_C_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25] as const;
const MINOR_EPIC_HZ = [220.0, 246.94, 261.63, 293.66, 329.63, 349.23, 392.0, 440.0] as const;
const LYDIAN_DREAM_HZ = [261.63, 293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 523.25] as const;
const DORIAN_D_HZ = [293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25, 587.33] as const;
const PHRYGIAN_E_HZ = [246.94, 261.63, 293.66, 329.63, 369.99, 392.0, 440.0, 493.88] as const;
const HARMONIC_MINOR_A_HZ = [220.0, 246.94, 261.63, 293.66, 329.63, 349.23, 415.3, 440.0] as const;
const MELODIC_MINOR_C_HZ = [261.63, 293.66, 311.13, 349.23, 392.0, 440.0, 493.88, 523.25] as const;
const MIXOLYDIAN_G_HZ = [196.0, 220.0, 246.94, 261.63, 293.66, 329.63, 349.23, 392.0] as const;
const LOCRIAN_B_HZ = [246.94, 261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88] as const;
const PENTATONIC_MINOR_A_HZ = [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33] as const;
const HIRAJOSHI_HZ = [261.63, 293.66, 311.13, 392.0, 415.3, 523.25, 587.33, 622.25] as const;
const PELOG_NUSANTARA_HZ = [261.63, 277.18, 311.13, 392.0, 415.3, 523.25, 554.37, 622.25] as const;
const SLENDRO_NUSANTARA_HZ = [261.63, 298.0, 344.0, 396.0, 456.0, 523.25, 596.0, 688.0] as const;
const BLUES_A_HZ = [220.0, 261.63, 293.66, 311.13, 329.63, 392.0, 440.0, 523.25] as const;
const HIJAZ_D_HZ = [293.66, 311.13, 369.99, 392.0, 440.0, 466.16, 554.37, 587.33] as const;

export const ALL_OFFLINE_SCALES: ReadonlyArray<{ readonly label: string; readonly hz: readonly number[]; readonly style: ArtStyleId }> = [
  { label: 'C Pentatonic', hz: PENTATONIC_C_HZ, style: 'anime' },
  { label: 'D Major', hz: MAJOR_D_HZ, style: 'clay' },
  { label: 'A Natural Minor', hz: MINOR_EPIC_HZ, style: 'dark' },
  { label: 'C Lydian', hz: LYDIAN_DREAM_HZ, style: 'watercolor' },
  { label: 'D Dorian', hz: DORIAN_D_HZ, style: 'retro' },
  { label: 'E Phrygian', hz: PHRYGIAN_E_HZ, style: 'dark' },
  { label: 'A Harmonic Minor', hz: HARMONIC_MINOR_A_HZ, style: 'cyberpunk' },
  { label: 'C Melodic Minor', hz: MELODIC_MINOR_C_HZ, style: 'isometric' },
  { label: 'G Mixolydian', hz: MIXOLYDIAN_G_HZ, style: 'vector' },
  { label: 'B Locrian', hz: LOCRIAN_B_HZ, style: 'dark' },
  { label: 'A Minor Pentatonic', hz: PENTATONIC_MINOR_A_HZ, style: 'cyberpunk' },
  { label: 'Hirajoshi', hz: HIRAJOSHI_HZ, style: 'anime' },
  { label: 'Pelog Nusantara', hz: PELOG_NUSANTARA_HZ, style: 'watercolor' },
  { label: 'Slendro Nusantara', hz: SLENDRO_NUSANTARA_HZ, style: 'clay' },
  { label: 'A Blues', hz: BLUES_A_HZ, style: 'retro' },
  { label: 'D Hijaz', hz: HIJAZ_D_HZ, style: 'realistis' },
];
const SCALE_PALETTE = ALL_OFFLINE_SCALES;

const CHORD_PROGRESSIONS: ReadonlyArray<readonly (readonly number[])[]> = [
  [[0, 2, 4, 6], [3, 5, 7, 1], [4, 6, 1, 3], [0, 2, 4, 7]], // Imaj7 - IVmaj7 - V7 - I
  [[0, 2, 4], [4, 6, 1], [5, 7, 2], [3, 5, 7]], // Pop I - V - vi - IV
  [[0, 2, 4, 6], [5, 7, 1, 3], [2, 4, 6, 0], [4, 6, 1, 3]], // Epic i - VI - III - v
  [[0, 2, 4], [5, 7, 2], [3, 5, 7], [4, 6, 1]], // Classic I - vi - IV - V
  [[0, 2, 4], [3, 5, 0], [4, 6, 1], [0, 2, 4]], // i - iv - v - i
  [[1, 3, 5, 7], [4, 6, 1, 3], [0, 2, 4, 6], [5, 7, 2, 4]], // Jazz ii7 - V7 - Imaj7 - vi7
  [[3, 5, 7, 1], [4, 6, 1, 3], [2, 4, 6, 0], [5, 7, 2, 4]], // Anime Royal Road IV - V - iii - vi
  [[0, 4, 7], [2, 5, 7], [0, 4, 7], [4, 6, 7]], // Open suspended ambient
  [[0, 2, 4], [6, 1, 3], [5, 7, 2], [4, 6, 1]], // Andalusian i - bVII - bVI - V
  [[0, 3, 4], [1, 4, 5], [0, 3, 4], [4, 6, 0]], // Boss Phrygian pedal
  [[0, 2, 4, 6], [2, 4, 6, 1], [5, 7, 2, 4], [3, 5, 0, 2]], // Neo-soul lush 7ths
  [[0, 4, 7], [0, 4, 7], [3, 5, 7], [4, 6, 7]], // Gamelan/folk open drone
  [[0, 2, 5], [4, 6, 1], [3, 5, 7], [5, 7, 2]], // Eurobeat lift
  [[0, 2, 4], [3, 5, 7], [0, 2, 4], [4, 6, 1]], // 12-bar blues turnaround hint
  [[0, 2, 4], [1, 3, 5], [2, 4, 6], [4, 6, 1]], // Ascending tension
  [[5, 7, 2], [3, 5, 7], [0, 2, 4], [4, 6, 1]], // vi - IV - I - V anthem
];

export const ALL_OFFLINE_TIMBRES: readonly OfflineMusicTimbre[] = [
  'flute', 'marimba', 'pluck', 'brass', 'synth', 'pad',
  'electric_piano', 'supersaw', 'acid_303', 'gamelan', 'strings', 'organ', 'choir', 'guitar_dist',
];
export const ALL_OFFLINE_DRUM_GROOVES: readonly OfflineMusicDrumStyle[] = [
  'soft', 'taiko', 'electronic', 'breakbeat', 'waltz_shaker', 'gam_bell',
  'dnb_fast', 'trap_808', 'bossa_clave', 'four_on_floor', 'koplo_kendang', 'metal_double_kick',
];
export const ALL_OFFLINE_BASS_STYLES: readonly OfflineMusicBassStyle[] = [
  'anchor', 'driving_8th', 'syncopated', 'walking', 'sub_drone', 'slap_funk', 'octave_disco', 'acid_pulse',
];
const ALL_ARP_STYLES: readonly OfflineMusicArpStyle[] = ['up', 'down', 'pendulum', 'broken', 'sparse_chime'];
export const ALL_OFFLINE_FORMS: readonly OfflineMusicForm[] = [
  'AB', 'AABA', 'call_response', 'build_drop', 'verse_chorus', 'intro_main_bridge', 'rondo',
];

const ALL_TIMBRES = ALL_OFFLINE_TIMBRES;
const ALL_DRUM_GROOVES = ALL_OFFLINE_DRUM_GROOVES;
const ALL_BASS_STYLES = ALL_OFFLINE_BASS_STYLES;
const ALL_FORMS = ALL_OFFLINE_FORMS;

const mixHash32 = splitMix32;

export function planOfflineMusicComposition(input: OfflineMusicGenerationInput): OfflineMusicPlan {
  const prompt = (input.prompt || 'Mystic game adventure melody').trim();
  const lower = prompt.toLowerCase();
  const mode: MungilMusicMode = input.mode ?? 'bgm';
  const variationSalt = input.variationSeed !== undefined && Number.isFinite(input.variationSeed)
    ? (input.variationSeed >>> 0)
    : 0;
  const mood = input.sourceImage
    ? extractImageMusicalMood(input.sourceImage.width, input.sourceImage.height, input.sourceImage.rgba)
    : null;

  // Detect explicit BPM in prompt (e.g. "96 BPM", "138 bpm")
  const bpmMatch = lower.match(/\b(\d{2,3})\s*bpm\b/);
  let bpm = bpmMatch ? Math.max(62, Math.min(182, Number(bpmMatch[1]))) : 0;

  // Detect explicit timbre keyword so explicit choices stay strictly honored
  const explicitTimbre: OfflineMusicTimbre | null =
    /\b(flute|suling|ocarina|woodwind)\b/.test(lower) ? 'flute'
      : /\b(gamelan|saron|bonang|gong)\b/.test(lower) ? 'gamelan'
      : /\b(rhodes|electric piano|e-piano|epiano)\b/.test(lower) ? 'electric_piano'
      : /\b(supersaw|trance lead|eurobeat)\b/.test(lower) ? 'supersaw'
      : /\b(acid|303|tb-303)\b/.test(lower) ? 'acid_303'
      : /\b(organ|hammond)\b/.test(lower) ? 'organ'
      : /\b(choir|vocal|pad choir)\b/.test(lower) ? 'choir'
      : /\b(strings|violin|cello|orchestral strings)\b/.test(lower) ? 'strings'
      : /\b(metal guitar|electric guitar|distorted guitar|rock guitar)\b/.test(lower) ? 'guitar_dist'
      : /\b(marimba|kalimba|xylophone|piano|chime|bell)\b/.test(lower) ? 'marimba'
      : /\b(shamisen|harp|lute|guitar|pluck|koto)\b/.test(lower) ? 'pluck'
      : /\b(brass|trumpet|horn|fanfare|orchestra)\b/.test(lower) ? 'brass'
      : /\b(synth|chiptune|8-bit|8bit|neon|cyber)\b/.test(lower) ? 'synth'
      : /\b(pad|ambient)\b/.test(lower) ? 'pad'
      : null;

  // Infer rich genre-authentic defaults
  let genre = 'adventure_bgm';
  let styleId: ArtStyleId = 'anime';
  let timbre: OfflineMusicTimbre = 'flute';
  let keyLabel = 'C Pentatonic';
  let scaleHz: readonly number[] = PENTATONIC_C_HZ;
  let drumStyle: OfflineMusicDrumStyle = 'soft';
  let bassStyle: OfflineMusicBassStyle = 'anchor';
  let arpStyle: OfflineMusicArpStyle = 'up';
  let form: OfflineMusicForm = 'verse_chorus';
  let swingAmount = 0;
  let sidechainAmount = 0;
  let chords: readonly (readonly number[])[] = CHORD_PROGRESSIONS[1]!;

  if (/gamelan|nusantara|jawa|bali|wayang|pelog|slendro/.test(lower)) {
    genre = 'gamelan_nusantara'; styleId = 'watercolor'; timbre = 'gamelan';
    keyLabel = /slendro/.test(lower) ? 'Slendro Nusantara' : 'Pelog Nusantara';
    scaleHz = /slendro/.test(lower) ? SLENDRO_NUSANTARA_HZ : PELOG_NUSANTARA_HZ;
    drumStyle = 'gam_bell'; bassStyle = 'sub_drone'; arpStyle = 'pendulum'; form = 'rondo';
    chords = CHORD_PROGRESSIONS[11]!;
    if (!bpm) bpm = 92;
  } else if (/dangdut|koplo|kendang/.test(lower)) {
    genre = 'dangdut_koplo'; styleId = 'anime'; timbre = 'flute';
    keyLabel = 'D Hijaz'; scaleHz = HIJAZ_D_HZ;
    drumStyle = 'koplo_kendang'; bassStyle = 'syncopated'; arpStyle = 'broken'; form = 'verse_chorus';
    chords = CHORD_PROGRESSIONS[8]!;
    if (!bpm) bpm = 136;
  } else if (/dnb|drum ?(?:and|&|n) ?bass|jungle|liquid/.test(lower)) {
    genre = 'drum_and_bass'; styleId = 'cyberpunk'; timbre = 'supersaw';
    keyLabel = 'C Melodic Minor'; scaleHz = MELODIC_MINOR_C_HZ;
    drumStyle = 'dnb_fast'; bassStyle = 'driving_8th'; form = 'build_drop'; sidechainAmount = 0.28;
    chords = CHORD_PROGRESSIONS[10]!;
    if (!bpm) bpm = 172;
  } else if (/trap|hip ?hop|808|drill|rap/.test(lower)) {
    genre = 'trap_dark'; styleId = 'dark'; timbre = 'electric_piano';
    keyLabel = 'A Minor Pentatonic'; scaleHz = PENTATONIC_MINOR_A_HZ;
    drumStyle = 'trap_808'; bassStyle = 'sub_drone'; arpStyle = 'sparse_chime'; swingAmount = 0.08;
    chords = CHORD_PROGRESSIONS[2]!;
    if (!bpm) bpm = 138;
  } else if (/bossa|samba|latin|tropical|island/.test(lower)) {
    genre = 'bossa_nova'; styleId = 'clay'; timbre = 'electric_piano';
    keyLabel = 'C Lydian'; scaleHz = LYDIAN_DREAM_HZ;
    drumStyle = 'bossa_clave'; bassStyle = 'walking'; swingAmount = 0.14;
    chords = CHORD_PROGRESSIONS[5]!;
    if (!bpm) bpm = 114;
  } else if (/jazz|funk|blues|soul|lofi|lo-fi|chill/.test(lower)) {
    genre = /funk/.test(lower) ? 'funk_groove' : /blues/.test(lower) ? 'blues' : 'jazz_lofi';
    styleId = 'watercolor'; timbre = /funk/.test(lower) ? 'organ' : 'electric_piano';
    keyLabel = /blues/.test(lower) ? 'A Blues' : 'D Dorian';
    scaleHz = /blues/.test(lower) ? BLUES_A_HZ : DORIAN_D_HZ;
    drumStyle = /funk/.test(lower) ? 'breakbeat' : 'soft';
    bassStyle = /funk/.test(lower) ? 'slap_funk' : 'walking';
    swingAmount = /lofi|lo-fi|jazz|blues/.test(lower) ? 0.22 : 0.12;
    chords = CHORD_PROGRESSIONS[5]!;
    if (!bpm) bpm = /funk/.test(lower) ? 112 : 84;
  } else if (/house|club|edm|disco|techno|trance|eurobeat|race|racing|balap|drift/.test(lower)) {
    genre = /race|racing|balap|drift|eurobeat/.test(lower) ? 'racing_eurobeat' : 'electronic_club';
    styleId = 'cyberpunk'; timbre = /acid|techno/.test(lower) ? 'acid_303' : 'supersaw';
    keyLabel = 'A Harmonic Minor'; scaleHz = HARMONIC_MINOR_A_HZ;
    drumStyle = 'four_on_floor'; bassStyle = /acid/.test(lower) ? 'acid_pulse' : 'octave_disco';
    sidechainAmount = 0.34; form = 'build_drop';
    chords = CHORD_PROGRESSIONS[12]!;
    if (!bpm) bpm = /race|racing|balap|eurobeat/.test(lower) ? 148 : 126;
  } else if (/metal|heavy|punk|rock|boss|taiko|combat|battle|fight|tarung|mugen|action|war|intense/.test(lower) || mode === 'soundtrack') {
    genre = /fight|tarung|mugen/.test(lower) ? 'fighting_arcade' : 'metal_boss';
    styleId = /cyber|synth|neon|laser/.test(lower) ? 'cyberpunk' : 'dark';
    timbre = /synth|cyber|neon/.test(lower) ? 'synth' : /shamisen|pluck|koto/.test(lower) ? 'pluck' : /metal|rock|guitar/.test(lower) ? 'guitar_dist' : 'brass';
    keyLabel = /d major|heroic|victory/.test(lower) ? 'D Major' : /phrygian/.test(lower) ? 'E Phrygian' : 'A Natural Minor';
    scaleHz = /d major|heroic|victory/.test(lower) ? MAJOR_D_HZ : /phrygian/.test(lower) ? PHRYGIAN_E_HZ : MINOR_EPIC_HZ;
    drumStyle = /metal/.test(lower) ? 'metal_double_kick' : /cyber|synth|electronic/.test(lower) ? 'electronic' : 'taiko';
    bassStyle = 'driving_8th'; form = 'intro_main_bridge';
    chords = CHORD_PROGRESSIONS[9]!;
    if (!bpm) bpm = mode === 'soundtrack' ? 128 : 138;
  } else if (/samurai|japan|jepang|hirajoshi|sakura/.test(lower)) {
    genre = 'japanese_samurai'; styleId = 'anime'; timbre = 'pluck';
    keyLabel = 'Hirajoshi'; scaleHz = HIRAJOSHI_HZ;
    drumStyle = 'taiko'; bassStyle = 'anchor'; form = 'AABA';
    chords = CHORD_PROGRESSIONS[11]!;
    if (!bpm) bpm = 104;
  } else if (/arab|desert|gurun|hijaz|middle ?east|egypt/.test(lower)) {
    genre = 'desert_mystic'; styleId = 'realistis'; timbre = 'pluck';
    keyLabel = 'D Hijaz'; scaleHz = HIJAZ_D_HZ;
    drumStyle = 'bossa_clave'; bassStyle = 'sub_drone'; form = 'call_response';
    chords = CHORD_PROGRESSIONS[8]!;
    if (!bpm) bpm = 102;
  } else if (/horror|creepy|seram|ghost|hantu|tension|dark/.test(lower)) {
    genre = 'horror_tension'; styleId = 'dark'; timbre = 'choir';
    keyLabel = 'B Locrian'; scaleHz = LOCRIAN_B_HZ;
    drumStyle = 'taiko'; bassStyle = 'sub_drone'; arpStyle = 'sparse_chime';
    chords = CHORD_PROGRESSIONS[9]!;
    if (!bpm) bpm = 82;
  } else if (/victory|fanfare|jingle|stinger|triumphant|win|level up|celebrat/.test(lower) || mode === 'jingle') {
    genre = 'fanfare_jingle'; styleId = 'anime';
    timbre = /chime|bell|crystal/.test(lower) ? 'marimba' : 'brass';
    keyLabel = 'D Major'; scaleHz = MAJOR_D_HZ;
    drumStyle = 'soft'; form = 'AB';
    if (!bpm) bpm = 124;
  } else if (/ambient|ocean|wave|calm|mist|kalimba|pad|dream|sleep|meditat/.test(lower) || mode === 'ambient') {
    genre = 'ambient_celestial'; styleId = 'watercolor';
    timbre = /kalimba|marimba|bell/.test(lower) ? 'marimba' : /choir/.test(lower) ? 'choir' : 'pad';
    keyLabel = 'C Lydian'; scaleHz = LYDIAN_DREAM_HZ;
    drumStyle = /ocean|wave|rain/.test(lower) ? 'none' : 'soft';
    bassStyle = 'sub_drone'; arpStyle = 'sparse_chime';
    chords = CHORD_PROGRESSIONS[7]!;
    if (!bpm) bpm = 76;
  } else if (/flute|bamboo|sanctum|forest|village|meadow|rpg|orchestra|epic/.test(lower)) {
    genre = /orchestra|epic/.test(lower) ? 'orchestral_epic' : 'rpg_folk';
    styleId = 'clay'; timbre = /orchestra|epic/.test(lower) ? 'strings' : /marimba/.test(lower) ? 'marimba' : 'flute';
    keyLabel = 'C Pentatonic'; scaleHz = PENTATONIC_C_HZ;
    drumStyle = 'soft'; form = 'intro_main_bridge';
    chords = CHORD_PROGRESSIONS[6]!;
    if (!bpm) bpm = 96;
  } else if (/8-bit|chiptune|pixel|arcade|retro|synthwave/.test(lower)) {
    genre = /synthwave/.test(lower) ? 'synthwave_80s' : 'chiptune_16bit';
    styleId = 'retro'; timbre = /synthwave/.test(lower) ? 'supersaw' : 'synth';
    keyLabel = 'D Dorian'; scaleHz = STYLE_MUSIC_THEMES.retro.scaleHz;
    drumStyle = 'electronic'; bassStyle = 'driving_8th'; sidechainAmount = /synthwave/.test(lower) ? 0.25 : 0;
    chords = CHORD_PROGRESSIONS[15]!;
    if (!bpm) bpm = /synthwave/.test(lower) ? 118 : 132;
  } else {
    const theme = STYLE_MUSIC_THEMES[styleId];
    scaleHz = theme.scaleHz;
    if (!bpm) bpm = 104;
  }

  // Override explicit timbre if named in prompt
  if (explicitTimbre) timbre = explicitTimbre;

  // Apply explicit musical scale/key if named in prompt (always authoritative)
  const explicitKeyMatch =
    /\bd major\b/.test(lower) ? { label: 'D Major', hz: MAJOR_D_HZ, style: 'clay' as ArtStyleId }
      : /\ba(?: natural)? minor\b/.test(lower) ? { label: 'A Natural Minor', hz: MINOR_EPIC_HZ, style: 'dark' as ArtStyleId }
      : /\ba harmonic minor\b/.test(lower) ? { label: 'A Harmonic Minor', hz: HARMONIC_MINOR_A_HZ, style: 'cyberpunk' as ArtStyleId }
      : /\bc melodic minor\b/.test(lower) ? { label: 'C Melodic Minor', hz: MELODIC_MINOR_C_HZ, style: 'isometric' as ArtStyleId }
      : /\bc lydian\b/.test(lower) ? { label: 'C Lydian', hz: LYDIAN_DREAM_HZ, style: 'watercolor' as ArtStyleId }
      : /\bd dorian\b/.test(lower) ? { label: 'D Dorian', hz: DORIAN_D_HZ, style: 'retro' as ArtStyleId }
      : /\be phrygian\b/.test(lower) ? { label: 'E Phrygian', hz: PHRYGIAN_E_HZ, style: 'dark' as ArtStyleId }
      : /\bg mixolydian\b/.test(lower) ? { label: 'G Mixolydian', hz: MIXOLYDIAN_G_HZ, style: 'vector' as ArtStyleId }
      : /\bhirajoshi\b/.test(lower) ? { label: 'Hirajoshi', hz: HIRAJOSHI_HZ, style: 'anime' as ArtStyleId }
      : /\bpelog\b/.test(lower) ? { label: 'Pelog Nusantara', hz: PELOG_NUSANTARA_HZ, style: 'watercolor' as ArtStyleId }
      : /\bslendro\b/.test(lower) ? { label: 'Slendro Nusantara', hz: SLENDRO_NUSANTARA_HZ, style: 'clay' as ArtStyleId }
      : /\bhijaz\b/.test(lower) ? { label: 'D Hijaz', hz: HIJAZ_D_HZ, style: 'realistis' as ArtStyleId }
      : /\bblues\b/.test(lower) ? { label: 'A Blues', hz: BLUES_A_HZ, style: 'retro' as ArtStyleId }
      : null;
  if (explicitKeyMatch) {
    keyLabel = explicitKeyMatch.label;
    scaleHz = explicitKeyMatch.hz;
    styleId = explicitKeyMatch.style;
  }

  // Diversify musical DNA orthogonally when a non-zero variationSeed is supplied
  const seedBase = fnv1a32Text(`${prompt}|${mode}|${variationSalt}`);
  const explicitKeyLocked = Boolean(explicitKeyMatch);
  let bridgeChords: readonly (readonly number[])[] = CHORD_PROGRESSIONS[6]!;
  if (keyLabel.includes('Minor') && variationSalt === 0) chords = CHORD_PROGRESSIONS[2]!;
  if (mode === 'jingle') chords = [[0, 2, 4], [4, 6, 7]];

  if (variationSalt !== 0) {
    const v1 = mixHash32(seedBase ^ 0x13572469);
    const v2 = mixHash32(seedBase ^ 0x2468135b);
    const v3 = mixHash32(seedBase ^ 0x55aa33cc);
    const v4 = mixHash32(seedBase ^ 0x7f4a7c15);

    if (!explicitKeyLocked && mode !== 'jingle') {
      const pickScale = SCALE_PALETTE[v1 % SCALE_PALETTE.length]!;
      scaleHz = pickScale.hz;
      keyLabel = pickScale.label;
      styleId = pickScale.style;
    }
    if (!explicitTimbre) {
      timbre = ALL_TIMBRES[v2 % ALL_TIMBRES.length]!;
    }
    if (!bpmMatch && mode !== 'jingle') {
      const shift = ((v3 % 45) - 22); // wide -22..+22 BPM swing
      bpm = Math.max(mode === 'ambient' ? 62 : 74, Math.min(176, bpm + shift));
    }
    if (drumStyle !== 'none' && mode !== 'ambient') {
      drumStyle = ALL_DRUM_GROOVES[v3 % ALL_DRUM_GROOVES.length]!;
    }
    bassStyle = ALL_BASS_STYLES[(v4 >>> 3) % ALL_BASS_STYLES.length]!;
    arpStyle = ALL_ARP_STYLES[(v4 >>> 7) % ALL_ARP_STYLES.length]!;
    form = ALL_FORMS[(v4 >>> 11) % ALL_FORMS.length]!;
    swingAmount = (v4 >>> 16) % 3 === 0 ? 0.16 : (v4 >>> 16) % 3 === 1 ? 0.08 : 0;
    sidechainAmount = (drumStyle === 'four_on_floor' || timbre === 'supersaw' || timbre === 'acid_303') ? 0.3 : 0.08;
    if (mode !== 'jingle') {
      chords = CHORD_PROGRESSIONS[(v2 >>> 4) % CHORD_PROGRESSIONS.length]!;
      bridgeChords = CHORD_PROGRESSIONS[((v2 >>> 4) + 5 + (v1 % 7)) % CHORD_PROGRESSIONS.length]!;
    }
  } else {
    bridgeChords = CHORD_PROGRESSIONS[(seedBase + 3) % CHORD_PROGRESSIONS.length]!;
  }

  // Apply optional image mood modulation when BPM wasn't explicitly locked
  if (mood) {
    if (!bpmMatch) {
      const tempoShift = Math.round((mood.edgeEnergy - 0.3) * 26 + mood.saturation * 10);
      bpm = Math.max(66, Math.min(174, bpm + tempoShift));
    }
    if (mood.brightness < 0.34 && mode !== 'jingle') {
      scaleHz = MINOR_EPIC_HZ;
      keyLabel = 'A Minor (Moonlit)';
    } else if (mood.warmth > 0.25 && mode === 'bgm' && variationSalt === 0) {
      scaleHz = PENTATONIC_C_HZ;
      keyLabel = 'C Pentatonic (Sunlit)';
    }
  }

  const beatsPerBar = 4;
  let barCount = mode === 'jingle' ? 2 : mode === 'ambient' ? 6 : 8;
  const beatSec = 60 / bpm;
  let durationSec = barCount * beatsPerBar * beatSec;

  if (mode === 'jingle') {
    durationSec = Math.max(2.4, Math.min(4.2, barCount * beatsPerBar * beatSec));
  } else {
    while (durationSec > 18 && barCount > 4) {
      barCount -= 1;
      durationSec = barCount * beatsPerBar * beatSec;
    }
    while (durationSec < 7.5 && barCount < 10) {
      barCount += 1;
      durationSec = barCount * beatsPerBar * beatSec;
    }
  }

  const seed = mood ? (seedBase ^ mood.pixelHash) >>> 0 : seedBase;
  const reverbWet = mode === 'ambient' ? 0.36 : timbre === 'flute' || timbre === 'pad' || timbre === 'choir' || timbre === 'strings' ? 0.28 : 0.19;

  return {
    mode,
    genre,
    styleId,
    timbre,
    bpm,
    keyLabel,
    scaleHz,
    bassMultiplier: 0.5,
    durationSec: Number(durationSec.toFixed(3)),
    barCount,
    beatsPerBar,
    swingAmount,
    seed,
    drumsEnabled: drumStyle !== 'none' && mode !== 'ambient',
    drumStyle,
    bassStyle,
    arpStyle,
    form,
    reverbWet,
    sidechainAmount,
    chords,
    bridgeChords,
    moodSummary: mood
      ? `Image-modulated (${Math.round(mood.brightness * 100)}% bright, ${mood.warmth >= 0 ? 'warm' : 'cool'})`
      : variationSalt !== 0
        ? `${genre} · ${form} · ${drumStyle} · ${bassStyle}${swingAmount > 0 ? ' · swing' : ''}`
        : `${genre} · Prompt-directed synthesis`,
  };
}

function sampleOscillator(waveform: OfflineMusicTimbre, phase: number, brightness: number): number {
  const twoPiPhase = phase * Math.PI * 2;
  const saw = 2 * (phase - Math.floor(phase + 0.5));
  const tri = 2 * Math.abs(saw) - 1;
  switch (waveform) {
    case 'flute': {
      return Math.sin(twoPiPhase) * 0.82 + Math.sin(twoPiPhase * 2) * (0.14 + brightness * 0.1) + Math.sin(twoPiPhase * 3) * 0.05;
    }
    case 'marimba': {
      return Math.sin(twoPiPhase) * 0.82 + Math.sin(twoPiPhase * 4) * 0.18 + Math.sin(twoPiPhase * 10) * 0.04;
    }
    case 'pluck': {
      return Math.sin(twoPiPhase) * 0.52 + saw * (0.32 + brightness * 0.16);
    }
    case 'brass': {
      const odd = Math.sin(twoPiPhase) * 0.48 + Math.sin(twoPiPhase * 3) * 0.28 + Math.sin(twoPiPhase * 5) * 0.14;
      return tri * 0.38 + odd * 0.62;
    }
    case 'synth': {
      const sq = Math.sin(twoPiPhase) >= 0 ? 0.62 : -0.62;
      return sq * 0.48 + tri * 0.52;
    }
    case 'pad': {
      return Math.sin(twoPiPhase) * 0.56 + Math.sin(twoPiPhase * 1.5) * 0.24 + Math.sin(twoPiPhase * 2) * 0.2;
    }
    case 'electric_piano': {
      // Warm Rhodes tine + FM bell shimmer
      const fm = Math.sin(twoPiPhase + Math.sin(twoPiPhase * 14) * (0.18 * (1 - brightness * 0.4)));
      return fm * 0.72 + Math.sin(twoPiPhase * 2) * 0.18 + Math.sin(twoPiPhase * 0.5) * 0.1;
    }
    case 'supersaw': {
      const s2 = 2 * (((phase * 1.007) % 1) - 0.5);
      const s3 = 2 * (((phase * 0.993) % 1) - 0.5);
      return (saw * 0.45 + s2 * 0.28 + s3 * 0.27);
    }
    case 'acid_303': {
      // Squelchy TB-303 inspired harmonic blend with saturation
      return Math.tanh((saw * 0.75 + Math.sin(twoPiPhase * 2) * 0.35) * (1.2 + brightness * 1.4));
    }
    case 'gamelan': {
      // Inharmonic bronze metallophone with classic Javanese/Balinese paired beating
      return (
        Math.sin(twoPiPhase) * 0.52 +
        Math.sin(twoPiPhase * 1.012) * 0.22 +
        Math.sin(twoPiPhase * 2.71) * 0.18 +
        Math.sin(twoPiPhase * 4.09) * 0.08
      );
    }
    case 'strings': {
      const v2 = Math.sin(twoPiPhase * 1.004 + 0.6);
      const v3 = Math.sin(twoPiPhase * 0.996 + 1.4);
      return saw * 0.22 + (Math.sin(twoPiPhase) + v2 + v3) * 0.26;
    }
    case 'organ': {
      // Drawbar additive stack (16', 8', 4', 2 2/3', 2')
      return (
        Math.sin(twoPiPhase * 0.5) * 0.22 +
        Math.sin(twoPiPhase) * 0.42 +
        Math.sin(twoPiPhase * 2) * 0.22 +
        Math.sin(twoPiPhase * 3) * 0.1 +
        Math.sin(twoPiPhase * 4) * 0.08
      );
    }
    case 'choir': {
      // Warm formant-inspired vocal overtone balance
      return (
        Math.sin(twoPiPhase) * 0.44 +
        Math.sin(twoPiPhase * 2) * 0.24 +
        Math.sin(twoPiPhase * 3) * 0.2 +
        Math.sin(twoPiPhase * 5) * 0.08
      );
    }
    case 'guitar_dist': {
      return Math.tanh((saw * 0.55 + Math.sin(twoPiPhase) * 0.45 + Math.sin(twoPiPhase * 3) * 0.25) * 2.6);
    }
  }
}

function noteEnvelope(t: number, dur: number, timbre: OfflineMusicTimbre): number {
  if (t < 0 || t >= dur) return 0;
  const attack =
    timbre === 'pad' || timbre === 'choir' || timbre === 'strings' ? 0.11
      : timbre === 'flute' ? 0.042
        : timbre === 'brass' ? 0.028
          : 0.006;
  const release =
    timbre === 'pad' || timbre === 'choir' ? 0.16
      : timbre === 'gamelan' || timbre === 'marimba' || timbre === 'electric_piano' ? 0.14
        : 0.055;
  const attGain = t < attack ? t / Math.max(0.001, attack) : 1;
  const decay =
    timbre === 'marimba' ? Math.exp(-t * 5.2)
      : timbre === 'pluck' || timbre === 'gamelan' ? Math.exp(-t * 3.4)
        : timbre === 'electric_piano' ? Math.exp(-t * 2.6)
          : 1 - 0.2 * (t / Math.max(0.01, dur));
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
 * Generates a rich, multi-section, loop-safe 16-bit PCM WAV track offline from prompt + optional reference image.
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
  const totalSteps = Math.max(8, Math.floor(totalFrames / (stepSec * sampleRate)));
  const scale = plan.scaleHz;

  // Build 4 distinct motifs: A (verse/theme), B (answer), C (chorus lift), D (bridge reflection)
  const buildMotif = (startDeg: number, restProb: number, highBias: number, resolveRoot: boolean): number[] => {
    const out: number[] = [];
    let cursor = clamp(startDeg, 0, scale.length - 1);
    for (let i = 0; i < 8; i += 1) {
      if (resolveRoot && i === 7) {
        out.push(0);
      } else if (i % 2 === 1 && rng() < restProb) {
        out.push(-1);
      } else {
        const jump = rng() < 0.2 ? (Math.floor(rng() * 5) - 2) * 2 : Math.floor(rng() * 5) - 2;
        cursor = clamp(cursor + jump + (rng() < highBias ? 1 : 0), 0, scale.length - 1);
        out.push(cursor);
      }
    }
    return out;
  };

  const motifA: number[] = [];
  const motifB: number[] = [];
  const motifC: number[] = [];
  const motifD: number[] = [];
  if (plan.mode === 'jingle') {
    motifA.push(0, 2, 4, 7, 4, 5, 7, 7);
    motifB.push(0, 2, 4, 7, 7, 7, 7, 7);
    motifC.push(...motifA);
    motifD.push(...motifB);
  } else {
    motifA.push(...buildMotif(Math.floor(rng() * 3), 0.22, 0.08, false));
    motifB.push(...buildMotif(2 + Math.floor(rng() * 3), 0.24, 0.0, true));
    motifC.push(...buildMotif(4, 0.12, 0.25, false));
    motifD.push(...buildMotif(1, 0.34, 0.05, true));
  }

  // Velocity accent pattern per 8 steps for genuine human groove
  const velTable = [1.14, 0.78, 0.96, 0.84, 1.08, 0.76, 0.94, 0.88];

  let leadPhase = 0;
  let leadDetunePhase = 0;
  let counterPhase = 0;
  let bassPhase = 0;
  let arpPhase = 0;
  let padPhaseA = 0;
  let padPhaseB = 0;
  let padPhaseC = 0;
  let lfsr = (plan.seed | 1) >>> 0;
  const nextNoise = (): number => {
    lfsr ^= lfsr << 13;
    lfsr ^= lfsr >>> 17;
    lfsr ^= lfsr << 5;
    return ((lfsr >>> 0) / 4294967295) * 2 - 1;
  };

  const isLoopMode = plan.mode === 'bgm' || plan.mode === 'ambient';
  const fadeSamples = Math.min(Math.floor(sampleRate * (isLoopMode ? 0.04 : 0.25)), Math.floor(totalFrames / 6));

  // Dual-tap zero-GC Schroeder-style delay/reverb network for spacious studio sound
  const delaySamplesA = Math.max(256, Math.min(Math.floor(sampleRate * 0.118), 2800));
  const delaySamplesB = Math.max(384, Math.min(Math.floor(sampleRate * 0.213), 4900));
  const delayBufA = new Float32Array(delaySamplesA);
  const delayBufB = new Float32Array(delaySamplesB);
  let delayCurA = 0;
  let delayCurB = 0;
  let lpState = 0;
  let lpVel = 0;

  for (let i = 0; i < totalFrames; i += 1) {
    const timeSec = i / sampleRate;
    const rawStepF = timeSec / stepSec;
    // Apply genuine swing on odd eighth-notes
    const pairIdx = Math.floor(rawStepF / 2);
    const inPair = rawStepF - pairIdx * 2;
    const swingSplit = 1 + plan.swingAmount;
    const stepIndex = Math.min(totalSteps - 1, pairIdx * 2 + (inPair >= swingSplit ? 1 : 0));
    const localStepTime = (inPair >= swingSplit ? inPair - swingSplit : inPair) * stepSec;

    const barRaw = Math.floor(stepIndex / 8);
    const stepInBar = stepIndex % 8;
    const isLastBarOfPhrase = (barRaw % 4 === 3) && stepInBar >= 5;

    // Multi-section form automation (intro / verse / chorus / bridge / drop)
    const isChorus =
      plan.form === 'verse_chorus' ? (barRaw % 4 === 2 || barRaw % 4 === 3)
        : plan.form === 'build_drop' ? (barRaw % 4 >= 2)
          : plan.form === 'intro_main_bridge' ? (barRaw % 8 === 2 || barRaw % 8 === 3 || barRaw % 8 === 6 || barRaw % 8 === 7)
            : plan.form === 'rondo' ? (barRaw % 4 === 0 || barRaw % 4 === 2)
              : false;
    const isBridge =
      (plan.form === 'AABA' && barRaw % 4 === 2) ||
      (plan.form === 'intro_main_bridge' && (barRaw % 8 === 4 || barRaw % 8 === 5)) ||
      (plan.form === 'rondo' && barRaw % 4 === 3);
    const isIntro = plan.mode !== 'jingle' && barRaw === 0 && plan.barCount >= 6;
    const activeChordProg = isBridge ? plan.bridgeChords : plan.chords;
    const chord = activeChordProg[barRaw % activeChordProg.length]!;
    const sectionEnergy = isIntro ? 0.72 : isBridge ? 0.8 : isChorus ? 1.15 : 0.96;

    // Sidechain ducking pulse on electronic/racing/club grooves
    const beatFrac = (stepInBar % 2) + localStepTime / stepSec;
    const sidechain = plan.sidechainAmount > 0 && plan.drumsEnabled && !isIntro && !isBridge
      ? 1 - plan.sidechainAmount * Math.exp(-beatFrac * 5.2)
      : 1;

    // 1. Lead melody with expressive vibrato + chorus detune + chorus octave double
    const activeMotif = isBridge
      ? motifD
      : isChorus
        ? motifC
        : (plan.form === 'call_response' ? (stepInBar >= 4 ? motifB : motifA) : (barRaw % 2 === 1 ? motifB : motifA));
    const noteDeg = activeMotif[stepInBar] ?? 0;
    const vel = velTable[stepInBar] ?? 1;
    let leadSample = 0;
    let counterSample = 0;

    if (noteDeg >= 0) {
      const baseHz = scale[noteDeg % scale.length]!;
      const vibrato = plan.timbre === 'flute' || plan.timbre === 'pad' || plan.timbre === 'brass' || plan.timbre === 'strings' || plan.timbre === 'choir'
        ? 1 + Math.sin(timeSec * Math.PI * 2 * 5.4) * 0.006
        : 1;
      const freq = baseHz * vibrato;
      leadPhase = (leadPhase + freq / sampleRate) % 1;
      leadDetunePhase = (leadDetunePhase + (freq * 1.0045) / sampleRate) % 1;
      const env = noteEnvelope(
        localStepTime,
        stepSec * (plan.mode === 'jingle' && stepIndex >= totalSteps - 2 ? 1.9 : 0.94),
        plan.timbre
      );
      const bright = isChorus ? 0.85 : isBridge ? 0.35 : 0.56;
      const oscMain = sampleOscillator(plan.timbre, leadPhase, bright);
      const oscChorus = sampleOscillator(plan.timbre, leadDetunePhase, bright * 0.8);
      leadSample = (oscMain * 0.72 + oscChorus * 0.28) * env * 0.34 * vel * (isIntro ? 0.45 : 1);

      // Harmony counter-melody (3rd/5th above or below) during Chorus/Main sections
      if (isChorus || (barRaw % 4 === 1 && stepInBar % 2 === 0)) {
        const harmDeg = (noteDeg + (isChorus ? 2 : 4)) % scale.length;
        const harmHz = scale[harmDeg]! * (isChorus ? 1.0 : 0.5);
        counterPhase = (counterPhase + harmHz / sampleRate) % 1;
        counterSample = sampleOscillator(isChorus ? 'strings' : 'flute', counterPhase, 0.45) * env * (isChorus ? 0.14 : 0.08);
      }
    }

    // 2. Dynamic Bassline (8 styles: anchor, driving_8th, syncopated, walking, sub_drone, slap_funk, octave_disco, acid_pulse)
    const walkDeg =
      plan.bassStyle === 'walking' ? chord[stepInBar % chord.length]!
        : plan.bassStyle === 'slap_funk' ? (stepInBar % 4 === 2 ? chord[2 % chord.length]! : chord[0]!)
          : chord[0]!;
    const octJump = plan.bassStyle === 'octave_disco' && stepInBar % 2 === 1 ? 2 : 1;
    const bassFreq = scale[walkDeg % scale.length]! * plan.bassMultiplier * octJump;
    bassPhase = (bassPhase + bassFreq / sampleRate) % 1;
    const playBassPulse =
      plan.bassStyle === 'driving_8th' || plan.bassStyle === 'octave_disco' || plan.bassStyle === 'acid_pulse' ? true
        : plan.bassStyle === 'syncopated' ? (stepInBar === 0 || stepInBar === 3 || stepInBar === 6)
          : plan.bassStyle === 'slap_funk' ? (stepInBar === 0 || stepInBar === 2 || stepInBar === 5 || stepInBar === 7)
            : plan.bassStyle === 'walking' ? stepInBar % 2 === 0
              : plan.bassStyle === 'sub_drone' ? stepInBar === 0
                : (stepInBar === 0 || stepInBar === 4);
    const bassLocalT = playBassPulse ? localStepTime : localStepTime + stepSec;
    const bassDur = plan.bassStyle === 'sub_drone' ? stepSec * 7.2 : stepSec * 1.4;
    const bassEnv = noteEnvelope(bassLocalT, bassDur, plan.bassStyle === 'sub_drone' ? 'pad' : 'pluck');
    const rawBass = plan.bassStyle === 'acid_pulse'
      ? Math.tanh(sampleOscillator('acid_303', bassPhase, isChorus ? 0.9 : 0.45) * 1.4)
      : Math.sin(bassPhase * Math.PI * 2) * 0.72 + Math.sin(bassPhase * Math.PI * 4) * 0.22;
    const bassSample = rawBass * bassEnv * 0.34 * sidechain;

    // 3. Harmonic Arp + Lush 3-Voice Chord Pad
    const arpIdx =
      plan.arpStyle === 'down' ? chord.length - 1 - (stepInBar % chord.length)
        : plan.arpStyle === 'pendulum' ? (stepInBar % 4 === 3 ? 1 : stepInBar % chord.length)
          : plan.arpStyle === 'broken' ? ((stepInBar * 2) % chord.length)
            : (stepInBar % chord.length);
    const arpDegree = chord[Math.max(0, Math.min(chord.length - 1, arpIdx))]!;
    const arpActive = plan.arpStyle !== 'sparse_chime' || (stepInBar === 0 || stepInBar === 3 || stepInBar === 6);
    const arpHz = scale[arpDegree % scale.length]! * (plan.mode === 'ambient' ? 1 : isChorus ? 2 : 1.5);
    arpPhase = (arpPhase + arpHz / sampleRate) % 1;
    const arpEnv = arpActive ? noteEnvelope(localStepTime, stepSec * (plan.arpStyle === 'sparse_chime' ? 1.8 : 0.8), 'marimba') : 0;
    const arpSample = (Math.sin(arpPhase * Math.PI * 2) + Math.sin(arpPhase * Math.PI * 4) * 0.16) * arpEnv * (plan.mode === 'ambient' ? 0.18 : 0.12) * sidechain;

    padPhaseA = (padPhaseA + scale[chord[0]! % scale.length]! / sampleRate) % 1;
    padPhaseB = (padPhaseB + scale[chord[1]! % scale.length]! / sampleRate) % 1;
    padPhaseC = (padPhaseC + scale[chord[Math.min(2, chord.length - 1)]! % scale.length]! / sampleRate) % 1;
    const padSwell = 0.62 + 0.38 * Math.sin(timeSec * Math.PI * 2 * 0.22);
    const padSample =
      (sampleOscillator('pad', padPhaseA, 0.3) + sampleOscillator('pad', padPhaseB, 0.3) + sampleOscillator('pad', padPhaseC, 0.3)) *
      0.078 *
      padSwell *
      sidechain;

    // 4. 12 Expressive Percussion Grooves + Bar-End Fills + Crash Cymbals on Section Entry
    let percSample = 0;
    if (plan.drumsEnabled && !isIntro) {
      const ds = plan.drumStyle;
      const kickHit =
        ds === 'four_on_floor' ? (stepInBar % 2 === 0)
          : ds === 'metal_double_kick' ? true
            : ds === 'dnb_fast' ? (stepInBar === 0 || stepInBar === 5)
              : ds === 'trap_808' ? (stepInBar === 0 || stepInBar === 6)
                : ds === 'breakbeat' ? (stepInBar === 0 || stepInBar === 3 || stepInBar === 5)
                  : ds === 'koplo_kendang' ? (stepInBar === 0 || stepInBar === 3 || stepInBar === 4 || stepInBar === 7)
                    : ds === 'waltz_shaker' ? stepInBar === 0
                      : (stepInBar === 0 || stepInBar === 4);
      if (kickHit && localStepTime < 0.12) {
        const baseK = ds === 'taiko' ? 108 : ds === 'trap_808' ? 88 : ds === 'koplo_kendang' ? 158 : 146;
        const kickFreq = Math.max(38, baseK - localStepTime * (ds === 'trap_808' ? 320 : 720));
        const kickEnv = Math.exp(-localStepTime * (ds === 'trap_808' ? 10 : ds === 'taiko' ? 16 : 26));
        percSample += Math.sin(localStepTime * kickFreq * Math.PI * 2) * kickEnv * (ds === 'metal_double_kick' ? 0.22 : 0.3) * sectionEnergy;
      }

      const snareHit =
        isLastBarOfPhrase ? true // Automatic drum fill at end of 4-bar phrase!
          : ds === 'bossa_clave' ? (stepInBar === 0 || stepInBar === 3 || stepInBar === 6)
            : ds === 'koplo_kendang' ? (stepInBar === 2 || stepInBar === 5 || stepInBar === 6)
              : ds === 'waltz_shaker' ? (stepInBar === 2 || stepInBar === 4 || stepInBar === 6)
                : (stepInBar === 2 || stepInBar === 6);
      if (snareHit && localStepTime < 0.09) {
        const noise = nextNoise();
        const decay = isLastBarOfPhrase ? 28 : ds === 'waltz_shaker' ? 54 : 34;
        const toneBody = isLastBarOfPhrase ? Math.sin(localStepTime * (190 + stepInBar * 38) * Math.PI * 2) * 0.14 : 0;
        percSample += (noise * (ds === 'soft' ? 0.08 : 0.15) + toneBody) * Math.exp(-localStepTime * decay) * sectionEnergy;
      }

      if (ds === 'gam_bell' && (stepInBar === 1 || stepInBar === 3 || stepInBar === 7) && localStepTime < 0.2) {
        const bellHz = scale[chord[0]! % scale.length]! * 2;
        const bellEnv = Math.exp(-localStepTime * 12);
        percSample += (Math.sin(localStepTime * bellHz * Math.PI * 2) * 0.65 + Math.sin(localStepTime * bellHz * 2.71 * Math.PI * 2) * 0.35) * bellEnv * 0.12;
      } else if (ds === 'trap_808' && localStepTime < 0.025) {
        percSample += nextNoise() * Math.exp(-localStepTime * 95) * 0.08;
      } else if (ds !== 'soft' && localStepTime < 0.03) {
        percSample += nextNoise() * Math.exp(-localStepTime * 82) * (isChorus ? 0.075 : 0.048);
      }

      // Crash cymbal accent entering chorus/drop
      if (isChorus && barRaw % 4 === 2 && stepInBar === 0 && localStepTime < 0.45) {
        percSample += nextNoise() * Math.exp(-localStepTime * 5.2) * 0.09;
      }
    } else if (plan.mode === 'ambient') {
      const waveLfo = 0.5 + 0.5 * Math.sin(timeSec * Math.PI * 2 * 0.18);
      percSample += nextNoise() * waveLfo * 0.022;
    }

    const dry = (leadSample + counterSample + bassSample + arpSample + padSample) * sectionEnergy + percSample;

    // Dual-tap stereo-like reverb/echo network
    const tapA = delayBufA[delayCurA]!;
    const tapB = delayBufB[delayCurB]!;
    delayBufA[delayCurA] = dry + tapB * 0.24;
    delayBufB[delayCurB] = dry * 0.55 + tapA * 0.32;
    delayCurA = (delayCurA + 1) % delaySamplesA;
    delayCurB = (delayCurB + 1) % delaySamplesB;
    const blended = dry * (1 - plan.reverbWet * 0.4) + (tapA * 0.6 + tapB * 0.4) * plan.reverbWet;

    // Resonant state-variable low-pass filter sweep across song form
    const cutoff = isChorus ? 0.72 : isBridge ? 0.42 : 0.58 + 0.14 * Math.sin(timeSec * 0.5);
    const res = plan.timbre === 'acid_303' ? 0.24 : 0.1;
    const acc = (blended - lpState) * cutoff - lpVel * (1 - res);
    lpVel += acc * 0.55;
    lpState += lpVel * 0.55;
    let sample = blended * 0.45 + lpState * 0.55;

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
  const gain = peak > 0.001 ? 0.88 / peak : 1;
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
    drumStyle: plan.drumStyle,
    form: plan.form,
    notes: `${plan.bpm} BPM · ${plan.keyLabel} · ${plan.timbre.toUpperCase()} · ${plan.drumStyle} · ${plan.form} · ${durationSec}s · ${plan.moodSummary}`,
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

/**
 * Multi-channel PCM export adapted from the user's GenQ audio engine and merged
 * into Mungil's single offline synthesizer. Six-channel files use WAVE_FORMAT_EXTENSIBLE
 * with the standard 5.1 speaker mask: FL, FR, FC, LFE, BL, BR.
 */
export type SpatialAudioMode = 'stereo' | 'binaural' | 'surround-5.1';

export function encodePcm16WavChannels(
  channels: readonly Float32Array[],
  requestedSampleRate = OFFLINE_MUSIC_SAMPLE_RATE,
): Uint8Array {
  if (
    !Array.isArray(channels) ||
    (channels.length !== 2 && channels.length !== 6) ||
    channels.some((channel) => !(channel instanceof Float32Array))
  ) {
    throw new TypeError('INVALID_PCM_CHANNELS');
  }
  const frames = channels[0]!.length;
  if (channels.some((channel) => channel.length !== frames)) {
    throw new RangeError('PCM_CHANNEL_LENGTH_MISMATCH');
  }
  const sampleRate = normalizeAudioSampleRate(requestedSampleRate);
  const channelCount = channels.length;
  const blockAlign = channelCount * 2;
  const extensible = channelCount === 6;
  const headerBytes = extensible ? 68 : 44;
  const dataBytes = frames * blockAlign;
  if (!Number.isSafeInteger(dataBytes) || dataBytes + headerBytes > OFFLINE_MUSIC_MAX_BYTES) {
    throw new RangeError('PCM_WAV_SIZE_LIMIT');
  }

  const buffer = new ArrayBuffer(headerBytes + dataBytes);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, buffer.byteLength - 8, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, extensible ? 40 : 16, true);
  view.setUint16(20, extensible ? 0xfffe : 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);

  let dataOffset = 36;
  if (extensible) {
    view.setUint16(36, 22, true);
    view.setUint16(38, 16, true);
    view.setUint32(40, 0x3f, true);
    const pcmSubType = [
      0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x00,
      0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71,
    ];
    for (let i = 0; i < pcmSubType.length; i += 1) view.setUint8(44 + i, pcmSubType[i]!);
    dataOffset = 60;
  }
  writeAscii(dataOffset, 'data');
  view.setUint32(dataOffset + 4, dataBytes, true);

  let offset = headerBytes;
  for (let frame = 0; frame < frames; frame += 1) {
    for (let channel = 0; channel < channelCount; channel += 1) {
      const raw = channels[channel]![frame]!;
      const sample = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
      view.setInt16(offset, sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff), true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}

/**
 * Converts mono/stereo source PCM into stereo, headphone binaural, or 5.1 PCM WAV.
 * This is a bounded deterministic spatial mix, not a replacement for HRTF convolution.
 */
export function buildSpatialPcm16Wav(
  inputLeft: Float32Array,
  inputRight: Float32Array | null,
  requestedSampleRate: number,
  mode: SpatialAudioMode,
  panAngleDeg = 0,
): Uint8Array {
  if (!(inputLeft instanceof Float32Array) ||
      (inputRight !== null && (!(inputRight instanceof Float32Array) || inputRight.length !== inputLeft.length)) ||
      !Number.isFinite(panAngleDeg)) {
    throw new TypeError('INVALID_SPATIAL_AUDIO_INPUT');
  }
  const sampleRate = normalizeAudioSampleRate(requestedSampleRate);
  const rightSource = inputRight ?? inputLeft;
  const frames = inputLeft.length;
  const pan = Math.max(-1, Math.min(1, panAngleDeg / 90));
  const angle = (pan + 1) * Math.PI / 4;
  const panLeft = Math.cos(angle);
  const panRight = Math.sin(angle);

  if (mode === 'stereo') {
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    for (let i = 0; i < frames; i += 1) {
      left[i] = inputLeft[i]! * panLeft;
      right[i] = rightSource[i]! * panRight;
    }
    return encodePcm16WavChannels([left, right], sampleRate);
  }

  if (mode === 'binaural') {
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    const itd = Math.max(0, Math.round(sampleRate * 0.00055 * Math.abs(pan)));
    const delayLeft = pan > 0 ? itd : 0;
    const delayRight = pan < 0 ? itd : 0;
    const roomTap = Math.max(1, Math.round(sampleRate * 0.022));
    for (let i = 0; i < frames; i += 1) {
      const directLeft = i >= delayLeft ? inputLeft[i - delayLeft]! : 0;
      const directRight = i >= delayRight ? rightSource[i - delayRight]! : 0;
      const roomLeft = i >= roomTap ? rightSource[i - roomTap]! * 0.12 : 0;
      const roomRight = i >= roomTap ? inputLeft[i - roomTap]! * 0.12 : 0;
      left[i] = directLeft * (0.65 + 0.35 * panLeft) + roomLeft;
      right[i] = directRight * (0.65 + 0.35 * panRight) + roomRight;
    }
    return encodePcm16WavChannels([left, right], sampleRate);
  }

  if (mode !== 'surround-5.1') throw new TypeError('UNSUPPORTED_SPATIAL_AUDIO_MODE');
  const maxFrames = Math.floor((OFFLINE_MUSIC_MAX_BYTES - 68) / 12);
  if (frames > maxFrames) throw new RangeError('PCM_WAV_SIZE_LIMIT');
  const frontLeft = new Float32Array(frames);
  const frontRight = new Float32Array(frames);
  const center = new Float32Array(frames);
  const lfe = new Float32Array(frames);
  const backLeft = new Float32Array(frames);
  const backRight = new Float32Array(frames);
  const delay = Math.max(1, Math.round(sampleRate * 0.018));
  const dt = 1 / sampleRate;
  const rc = 1 / (2 * Math.PI * 120);
  const alpha = dt / (rc + dt);
  const frontGain = Math.max(0.25, (Math.cos(pan * Math.PI / 2) + 1) * 0.5);
  const rearGain = Math.max(0.22, 1 - frontGain * 0.6);
  let lowPass = 0;
  for (let i = 0; i < frames; i += 1) {
    const left = inputLeft[i]!;
    const right = rightSource[i]!;
    const mid = (left + right) * 0.5;
    lowPass += alpha * (mid - lowPass);
    frontLeft[i] = left * panLeft * frontGain;
    frontRight[i] = right * panRight * frontGain;
    center[i] = mid * 0.72 * frontGain;
    lfe[i] = lowPass * 0.85;
    backLeft[i] = (i >= delay ? inputLeft[i - delay]! : 0) * rearGain * 0.68;
    backRight[i] = (i >= delay ? rightSource[i - delay]! : 0) * rearGain * 0.68;
  }
  return encodePcm16WavChannels([frontLeft, frontRight, center, lfe, backLeft, backRight], sampleRate);
}

export type RetroSfxPreset = 'coin' | 'laser' | 'jump' | 'explosion' | 'powerup' | 'hit' | 'select' | 'fanfare';
/**
 * Maps an event-oriented SFX brief to the closest supported offline synthesis preset.
 * The mapping is deterministic and intentionally small; it never treats voice direction
 * or ambience as a sound-effect request.
 */
export function inferRetroSfxPreset(prompt: string): RetroSfxPreset {
  const normalized = prompt.normalize('NFC').toLowerCase().replace(/[_-]+/g, ' ');
  if (/\b(explosion|explode|blast|bomb|detonation|ledakan|meledak|bom)\b/.test(normalized)) return 'explosion';
  if (/\b(victory|fanfare|triumph|level.?up|achievement|celebration|menang|kemenangan|juara|naik level)\b/.test(normalized)) return 'fanfare';
  if (/\b(heal|healing|health|restore|restoration|potion|power.?up|buff|upgrade|repair|pulih|sembuh|ramuan|perbaiki|perbaikan)\b/.test(normalized)) return 'powerup';
  if (/\b(coin|pickup|pick.?up|collect|collectible|shard|gem|token|energy.?cell|koin|ambil|mengambil|permata|pecahan)\b/.test(normalized)) return 'coin';
  if (/\b(laser|blaster|plasma|beam|projectile|shoot|shot|tembak|menembak|sinar energi)\b/.test(normalized)) return 'laser';
  if (/\b(jump|leap|hop|dash|dodge|evade|lompat|melompat|menghindar|hindaran)\b/.test(normalized)) return 'jump';
  if (/\b(select|click|button|menu|ui|hover|klik|pilih|tombol|navigasi)\b/.test(normalized)) return 'select';
  if (/\b(attack|hit|strike|impact|punch|slash|sword|damage|serang|tebas|pukul|tabrak|benturan|serangan)\b/.test(normalized)) return 'hit';
  return 'hit';
}


export interface RetroSfxWavResult {
  readonly preset: RetroSfxPreset;
  readonly mimeType: 'audio/wav';
  readonly audioBytes: Uint8Array;
  readonly audioDataUrl: string;
  readonly sampleRate: number;
  readonly durationSec: number;
}

/** Deterministic lightweight arcade SFX synthesis adapted from GenQ's WAV engine. */
export function synthesizeRetroSfxWav(
  preset: RetroSfxPreset,
  seed = 42,
  requestedSampleRate = OFFLINE_MUSIC_SAMPLE_RATE,
): RetroSfxWavResult {
  const durations: Record<RetroSfxPreset, number> = {
    coin: 0.34, laser: 0.28, jump: 0.26, explosion: 0.56,
    powerup: 0.48, hit: 0.18, select: 0.12, fanfare: 0.72,
  };
  const sampleRate = normalizeAudioSampleRate(requestedSampleRate);
  const durationSec = durations[preset];
  const maxFrames = Math.floor((OFFLINE_MUSIC_MAX_BYTES - 44) / 2);
  const frameCount = Math.max(1, Math.min(maxFrames, Math.floor(sampleRate * durationSec)));
  const samples = new Float32Array(frameCount);
  const random = mulberry32(seed >>> 0);
  const pitchJitter = 0.92 + random() * 0.18;
  let phase = 0;

  for (let i = 0; i < frameCount; i += 1) {
    const time = i / sampleRate;
    const progress = i / frameCount;
    let frequency = 440;
    let envelope = 1;
    let wave = 0;
    switch (preset) {
      case 'coin':
        frequency = (progress < 0.28 ? 987 : 1318) * pitchJitter;
        envelope = progress < 0.02 ? progress / 0.02 : Math.pow(1 - progress, 1.5);
        phase += (2 * Math.PI * frequency) / sampleRate;
        wave = Math.sin(phase) > 0 ? 0.55 : -0.55;
        break;
      case 'laser':
        frequency = 1320 * Math.pow(0.12, progress) * pitchJitter;
        envelope = Math.pow(1 - progress, 1.25);
        phase += (2 * Math.PI * frequency) / sampleRate;
        wave = ((phase / Math.PI) % 2) - 1;
        break;
      case 'jump':
        frequency = (240 + 520 * Math.pow(progress, 0.7)) * pitchJitter;
        envelope = Math.sin(Math.min(1, progress * 1.1) * Math.PI * 0.5) * Math.pow(1 - progress, 0.85);
        phase += (2 * Math.PI * frequency) / sampleRate;
        wave = Math.sin(phase) > 0 ? 0.52 : -0.52;
        break;
      case 'explosion': {
        frequency = 120 * Math.pow(0.18, progress);
        envelope = Math.pow(1 - progress, 1.7);
        const noise = random() * 2 - 1;
        const hold = i % Math.max(1, Math.floor(1 + progress * 8)) === 0 ? noise : (samples[i - 1] ?? 0);
        phase += (2 * Math.PI * frequency) / sampleRate;
        wave = hold * 0.78 + Math.sin(phase) * 0.28;
        break;
      }
      case 'powerup': {
        const notes = [523, 659, 784, 1046, 1318];
        const noteIndex = Math.min(notes.length - 1, Math.floor(progress * notes.length));
        frequency = notes[noteIndex]! * pitchJitter * (1 + Math.sin(time * 48) * 0.02);
        envelope = Math.pow(1 - progress, 0.65);
        phase += (2 * Math.PI * frequency) / sampleRate;
        wave = Math.asin(Math.sin(phase)) * (2 / Math.PI) * 0.78;
        break;
      }
      case 'hit':
        frequency = 180 * (1 - progress * 0.65) * pitchJitter;
        envelope = Math.pow(1 - progress, 2.1);
        phase += (2 * Math.PI * frequency) / sampleRate;
        wave = (random() * 2 - 1) * 0.45 + (Math.sin(phase) > 0 ? 0.55 : -0.55);
        break;
      case 'select':
        frequency = (660 + (progress > 0.4 ? 220 : 0)) * pitchJitter;
        envelope = Math.pow(1 - progress, 1.2);
        phase += (2 * Math.PI * frequency) / sampleRate;
        wave = Math.sin(phase) > 0 ? 0.42 : -0.42;
        break;
      case 'fanfare': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        const noteIndex = Math.min(notes.length - 1, Math.floor(progress * notes.length));
        const localProgress = (progress * notes.length) % 1;
        frequency = notes[noteIndex]! * pitchJitter * (1 + Math.sin(time * 28) * 0.012);
        envelope = (noteIndex === notes.length - 1
          ? Math.pow(1 - localProgress, 0.8)
          : 0.92 - localProgress * 0.25) * Math.min(1, progress * 20);
        phase += (2 * Math.PI * frequency) / sampleRate;
        wave = (Math.sin(phase) > 0 ? 0.45 : -0.45) + Math.sin(phase * 0.5) * 0.22;
        break;
      }
    }
    samples[i] = Math.max(-1, Math.min(1, wave * envelope * 0.78));
  }

  const pcm = new Int16Array(frameCount);
  for (let i = 0; i < frameCount; i += 1) {
    const sample = Number.isFinite(samples[i]) ? samples[i]! : 0;
    pcm[i] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
  }
  const audioBytes = encodeMonoPcm16Wav(pcm, sampleRate);
  return {
    preset,
    mimeType: 'audio/wav',
    audioBytes,
    audioDataUrl: `data:audio/wav;base64,${uint8ToBase64(audioBytes)}`,
    sampleRate,
    durationSec: Number((frameCount / sampleRate).toFixed(3)),
  };
}

