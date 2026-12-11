/**
 * MungilEngine Playable Worlds — Dual-Track Offline-First & Online Genie 4 WebRTC Live World Engine
 *
 * Track 1 (Default, Instant Offline-First):
 *   Deterministic interactive first-person / 2.5D perspective Canvas world simulator with
 *   real-time W/A/S/D + Arrow steering, live natural-language text steering ("Storm & Rain",
 *   "Sunset Lanterns", etc.), optional photo/Studio image sky-ground projection, and
 *   synchronized Web Audio procedural ambient wind + movement footsteps.
 *
 * Track 2 (Online Cloud Streaming):
 *   Google DeepMind Genie 4 (`models/genie-4`) via server-minted ephemeral Interaction token
 *   (`POST /api/ai/playable-world/session`) and browser WebRTC streaming (`@google/genai` loaded
 *   lazily on demand so Tier-0 initial bundle stays zero-bloat).
 */

import { backendFetch } from './backendConfig.ts';

export const OFFLINE_WORLD_MODEL_ID = 'offline-interactive-world' as const;
export const GENIE_WORLD_MODEL_ID = 'models/genie-4' as const;
export const MAX_PLAYABLE_WORLD_PROMPT_CHARS = 2_000;
// Keep raw decoded reference image strictly below 45 KB so full WebRTC DataChannel JSON stays < 64 KB
export const MAX_PLAYABLE_WORLD_REF_IMAGE_BYTES = 45 * 1024;
export const MAX_GENIE_SESSION_SECONDS = 120;

export const VALID_WORLD_ACTIONS = [
  'key_w',
  'key_a',
  'key_s',
  'key_d',
  'arrow_up',
  'arrow_down',
  'arrow_left',
  'arrow_right',
] as const;

export type PlayableWorldActionKey = (typeof VALID_WORLD_ACTIONS)[number];
export type PlayableWorldEngineChoice = typeof OFFLINE_WORLD_MODEL_ID | typeof GENIE_WORLD_MODEL_ID;
export type PlayableWorldBiome = 'forest' | 'coastal' | 'neon' | 'canyon' | 'snow' | 'temple';
export type PlayableWorldWeather = 'clear' | 'rain' | 'embers' | 'snow' | 'fireflies';
export type PlayableWorldTimeOfDay = 'day' | 'sunset' | 'night';

export interface PlayableWorldRequest {
  prompt: string;
  referenceImageBase64?: string;
  referenceImageMimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface GenieWorldSetupEvent {
  event_type: 'world_setup';
  world_prompt: { text: string };
  reference_image?: {
    mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
    data: string;
  };
}

export interface PlayableWorldAtmosphere {
  biome: PlayableWorldBiome;
  weather: PlayableWorldWeather;
  timeOfDay: PlayableWorldTimeOfDay;
  skyTop: string;
  skyHorizon: string;
  groundNear: string;
  groundFar: string;
  accentHex: string;
  foliageHex: string;
  waterHex: string;
  ambientHz: number;
}

export interface OfflineWorldLandmark {
  x: number;
  z: number;
  kind: 'tree' | 'pillar' | 'crystal' | 'lantern';
  scale: number;
  tint: string;
}

export interface OfflineWorldParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

export interface OfflineWorldInput {
  forward: number; // -1..+1
  strafe: number; // -1..+1
  turn: number; // -1..+1
}

export interface OfflineWorldState {
  seed: number;
  prompt: string;
  lastImpulse: string;
  atmosphere: PlayableWorldAtmosphere;
  posX: number;
  posZ: number;
  yawRad: number;
  speed: number;
  distanceWalked: number;
  elapsedSec: number;
  stepPhase: number;
  landmarks: OfflineWorldLandmark[];
  particles: OfflineWorldParticle[];
}

export const PLAYABLE_WORLD_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  prompt: string;
}> = [
  {
    id: 'lantern-forest',
    label: 'Lantern Forest',
    prompt: 'Lush misty bamboo and pine forest trail at twilight with floating amber paper lanterns and gentle fireflies, first-person exploration',
  },
  {
    id: 'coastal-cliffs',
    label: 'Sunlit Coast',
    prompt: 'Bright emerald coastal cliffs overlooking turquoise ocean waves with warm sandstone path and sea breeze, crisp stylized daylight',
  },
  {
    id: 'cyber-rain',
    label: 'Rainy Neon Alley',
    prompt: 'Rain-slick futuristic cyber market avenue with glowing cyan and magenta signs reflecting on puddles, atmospheric cyberpunk',
  },
  {
    id: 'frost-sanctum',
    label: 'Aurora Glacier',
    prompt: 'Snowy alpine valley beneath shimmering green aurora borealis and glowing ice crystals, peaceful winter evening',
  },
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function hashSeed(text: string, seed = 2026): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h || 1;
}

function nextRand(state: { value: number }): number {
  state.value = (Math.imul(state.value, 1664525) + 1013904223) >>> 0;
  return state.value / 0x100000000;
}

function estimateBase64DecodedBytes(b64: string): number {
  const trimmed = b64.trim();
  if (!trimmed) return 0;
  const padding = trimmed.endsWith('==') ? 2 : trimmed.endsWith('=') ? 1 : 0;
  return Math.floor((trimmed.length * 3) / 4) - padding;
}

export function normalizePlayableWorldRequest(raw: unknown):
  | { ok: true; value: PlayableWorldRequest }
  | { ok: false; error: string; code: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.', code: 'INVALID_BODY' };
  }
  const body = raw as Record<string, unknown>;
  const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!rawPrompt) {
    return { ok: false, error: 'A non-empty world prompt is required.', code: 'WORLD_PROMPT_REQUIRED' };
  }
  if (rawPrompt.length > MAX_PLAYABLE_WORLD_PROMPT_CHARS) {
    return {
      ok: false,
      error: `World prompt must be ${MAX_PLAYABLE_WORLD_PROMPT_CHARS} characters or fewer.`,
      code: 'WORLD_PROMPT_TOO_LONG',
    };
  }

  const rawMime = typeof body.referenceImageMimeType === 'string' ? body.referenceImageMimeType.trim().toLowerCase() : 'image/jpeg';
  const referenceImageMimeType: PlayableWorldRequest['referenceImageMimeType'] =
    rawMime === 'image/png' || rawMime === 'image/webp' ? rawMime : 'image/jpeg';

  let referenceImageBase64: string | undefined;
  if (typeof body.referenceImageBase64 === 'string' && body.referenceImageBase64.trim().length > 0) {
    const cleaned = body.referenceImageBase64.trim().replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
      return { ok: false, error: 'Reference image must be valid base64.', code: 'WORLD_IMAGE_INVALID' };
    }
    if (estimateBase64DecodedBytes(cleaned) > MAX_PLAYABLE_WORLD_REF_IMAGE_BYTES) {
      return {
        ok: false,
        error: `Reference image exceeds the ${Math.round(MAX_PLAYABLE_WORLD_REF_IMAGE_BYTES / 1024)} KB live streaming budget.`,
        code: 'WORLD_IMAGE_TOO_LARGE',
      };
    }
    referenceImageBase64 = cleaned;
  }

  return {
    ok: true,
    value: {
      prompt: rawPrompt,
      referenceImageMimeType,
      ...(referenceImageBase64 ? { referenceImageBase64 } : {}),
    },
  };
}

/**
 * Builds canonical Genie 4 `world_setup` DataChannel event.
 * IMPORTANT: Intentionally omits any `type` field inside `world_prompt` or `reference_image`.
 */
export function buildGenieWorldSetupEvent(request: PlayableWorldRequest): GenieWorldSetupEvent {
  return {
    event_type: 'world_setup',
    world_prompt: { text: request.prompt },
    ...(request.referenceImageBase64
      ? {
          reference_image: {
            mime_type: request.referenceImageMimeType,
            data: request.referenceImageBase64,
          },
        }
      : {}),
  };
}

export function toTrainedGenieActionKey(keyOrCode: string): PlayableWorldActionKey | null {
  switch (keyOrCode) {
    case 'KeyW':
    case 'w':
    case 'W':
    case 'key_w':
      return 'key_w';
    case 'KeyA':
    case 'a':
    case 'A':
    case 'key_a':
      return 'key_a';
    case 'KeyS':
    case 's':
    case 'S':
    case 'key_s':
      return 'key_s';
    case 'KeyD':
    case 'd':
    case 'D':
    case 'key_d':
      return 'key_d';
    case 'ArrowUp':
    case 'arrow_up':
      return 'arrow_up';
    case 'ArrowDown':
    case 'arrow_down':
      return 'arrow_down';
    case 'ArrowLeft':
    case 'arrow_left':
      return 'arrow_left';
    case 'ArrowRight':
    case 'arrow_right':
      return 'arrow_right';
    default:
      return null;
  }
}

export function deriveWorldAtmosphereSpec(
  prompt: string,
  rgbaHint?: Uint8ClampedArray
): PlayableWorldAtmosphere {
  const lower = prompt.toLowerCase();

  const biome: PlayableWorldBiome =
    /neon|cyber|city|alley|futur|market|street/.test(lower)
      ? 'neon'
      : /snow|ice|frost|glacier|winter|arctic|aurora/.test(lower)
        ? 'snow'
        : /coast|ocean|beach|sea|island|shore|wave/.test(lower)
          ? 'coastal'
          : /desert|canyon|dune|volcan|lava|sand|mars/.test(lower)
            ? 'canyon'
            : /temple|ruin|sanctum|shrine|palace|stone/.test(lower)
              ? 'temple'
              : 'forest';

  const weather: PlayableWorldWeather =
    /rain|storm|monsoon|thunder|wet|puddle/.test(lower)
      ? 'rain'
      : /snow|blizzard|frost|flurr/.test(lower)
        ? 'snow'
        : /ember|fire|lava|volcan|spark|torch/.test(lower)
          ? 'embers'
          : /firefl|lantern|magic|mist|twilight|glow|forest/.test(lower)
            ? 'fireflies'
            : 'clear';

  const timeOfDay: PlayableWorldTimeOfDay =
    /night|midnight|moon|aurora|neon|cyber|dark|star/.test(lower)
      ? 'night'
      : /sunset|dusk|twilight|dawn|amber|golden/.test(lower)
        ? 'sunset'
        : 'day';

  const basePalettes: Record<PlayableWorldBiome, Omit<PlayableWorldAtmosphere, 'biome' | 'weather' | 'timeOfDay'>> = {
    forest: {
      skyTop: timeOfDay === 'night' ? '#09152b' : timeOfDay === 'sunset' ? '#2c1e4a' : '#2b6cb0',
      skyHorizon: timeOfDay === 'night' ? '#1b3554' : timeOfDay === 'sunset' ? '#e88254' : '#8dd3f5',
      groundNear: '#274d33',
      groundFar: '#163022',
      accentHex: '#fbbf24',
      foliageHex: '#3f8f54',
      waterHex: '#1f6e7a',
      ambientHz: 110,
    },
    coastal: {
      skyTop: timeOfDay === 'night' ? '#0b1e3b' : timeOfDay === 'sunset' ? '#402652' : '#1b6dc1',
      skyHorizon: timeOfDay === 'sunset' ? '#f59e56' : '#a7e2fc',
      groundNear: '#d8c08e',
      groundFar: '#7ca871',
      accentHex: '#fde047',
      foliageHex: '#3fa362',
      waterHex: '#0ea5e9',
      ambientHz: 130.8,
    },
    neon: {
      skyTop: '#070617',
      skyHorizon: '#301454',
      groundNear: '#15192e',
      groundFar: '#0b0e1d',
      accentHex: '#22d3ee',
      foliageHex: '#e879f9',
      waterHex: '#2563eb',
      ambientHz: 98,
    },
    canyon: {
      skyTop: timeOfDay === 'night' ? '#1c122e' : '#7c2d12',
      skyHorizon: timeOfDay === 'night' ? '#4a1d3d' : '#fdba74',
      groundNear: '#b4532a',
      groundFar: '#6b2c1a',
      accentHex: '#f97316',
      foliageHex: '#ca8a04',
      waterHex: '#92400e',
      ambientHz: 103.8,
    },
    snow: {
      skyTop: timeOfDay === 'night' ? '#081a2c' : '#356696',
      skyHorizon: timeOfDay === 'night' ? '#1f6466' : '#cbe6f7',
      groundNear: '#e2eef7',
      groundFar: '#94b2ca',
      accentHex: '#34d399',
      foliageHex: '#67e8f9',
      waterHex: '#38bdf8',
      ambientHz: 146.8,
    },
    temple: {
      skyTop: timeOfDay === 'night' ? '#111827' : '#3b2660',
      skyHorizon: timeOfDay === 'sunset' ? '#f59e0b' : '#7dd3fc',
      groundNear: '#475569',
      groundFar: '#1e293b',
      accentHex: '#fbbf24',
      foliageHex: '#34d399',
      waterHex: '#0284c7',
      ambientHz: 123.5,
    },
  };

  const chosen = { ...basePalettes[biome] };

  // Blend in optional photo/reference image average upper/lower color when available
  if (rgbaHint && rgbaHint.length >= 16) {
    let topR = 0;
    let topG = 0;
    let topB = 0;
    let botR = 0;
    let botG = 0;
    let botB = 0;
    const pixels = Math.floor(rgbaHint.length / 4);
    const half = Math.max(1, Math.floor(pixels / 2));
    const step = Math.max(1, Math.floor(pixels / 256));
    let tc = 0;
    let bc = 0;
    for (let i = 0; i < pixels; i += step) {
      const idx = i * 4;
      if (i < half) {
        topR += rgbaHint[idx]!;
        topG += rgbaHint[idx + 1]!;
        topB += rgbaHint[idx + 2]!;
        tc++;
      } else {
        botR += rgbaHint[idx]!;
        botG += rgbaHint[idx + 1]!;
        botB += rgbaHint[idx + 2]!;
        bc++;
      }
    }
    if (tc > 0) {
      chosen.skyHorizon = `rgb(${Math.round(topR / tc)}, ${Math.round(topG / tc)}, ${Math.round(topB / tc)})`;
    }
    if (bc > 0) {
      chosen.groundNear = `rgb(${Math.round(botR / bc)}, ${Math.round(botG / bc)}, ${Math.round(botB / bc)})`;
    }
  }

  return {
    biome,
    weather,
    timeOfDay,
    ...chosen,
  };
}

export function createOfflineWorldState(
  prompt: string,
  seed = 2026,
  rgbaHint?: Uint8ClampedArray
): OfflineWorldState {
  const cleanPrompt = prompt.trim() || PLAYABLE_WORLD_PRESETS[0]!.prompt;
  const rng = { value: hashSeed(cleanPrompt, seed) };
  const atmosphere = deriveWorldAtmosphereSpec(cleanPrompt, rgbaHint);

  const landmarks: OfflineWorldLandmark[] = [];
  const kindsByBiome: Record<PlayableWorldBiome, OfflineWorldLandmark['kind'][]> = {
    forest: ['tree', 'tree', 'lantern', 'tree'],
    coastal: ['tree', 'pillar', 'lantern', 'tree'],
    neon: ['pillar', 'lantern', 'crystal', 'pillar'],
    canyon: ['pillar', 'crystal', 'lantern', 'pillar'],
    snow: ['crystal', 'tree', 'lantern', 'crystal'],
    temple: ['pillar', 'lantern', 'crystal', 'pillar'],
  };
  const pool = kindsByBiome[atmosphere.biome];
  for (let i = 0; i < 48; i++) {
    const laneSign = i % 2 === 0 ? -1 : 1;
    landmarks.push({
      x: laneSign * (2.0 + nextRand(rng) * 14),
      z: ((i / 48) - 0.1) * 84,
      kind: pool[i % pool.length]!,
      scale: 0.8 + nextRand(rng) * 0.85,
      tint: i % 3 === 0 ? atmosphere.accentHex : atmosphere.foliageHex,
    });
  }

  const particles: OfflineWorldParticle[] = [];
  for (let i = 0; i < 42; i++) {
    particles.push({
      x: nextRand(rng),
      y: nextRand(rng),
      vx: (nextRand(rng) - 0.5) * 0.14,
      vy: atmosphere.weather === 'rain' ? 0.65 + nextRand(rng) * 0.45 : atmosphere.weather === 'snow' ? 0.18 + nextRand(rng) * 0.12 : -(0.04 + nextRand(rng) * 0.08),
      size: atmosphere.weather === 'rain' ? 1.8 : 2.2 + nextRand(rng) * 2.2,
      alpha: 0.35 + nextRand(rng) * 0.55,
    });
  }

  return {
    seed,
    prompt: cleanPrompt,
    lastImpulse: '',
    atmosphere,
    posX: 0,
    posZ: 0,
    yawRad: 0,
    speed: 0,
    distanceWalked: 0,
    elapsedSec: 0,
    stepPhase: 0,
    landmarks,
    particles,
  };
}

export function applyWorldTextImpulse(state: OfflineWorldState, steerText: string): OfflineWorldState {
  const trimmed = steerText.trim();
  if (!trimmed) return state;
  const combinedPrompt = `${state.prompt} ${trimmed}`;
  const nextAtmo = deriveWorldAtmosphereSpec(combinedPrompt);
  state.lastImpulse = trimmed;
  state.atmosphere = nextAtmo;
  for (let i = 0; i < state.landmarks.length; i++) {
    state.landmarks[i]!.tint = i % 3 === 0 ? nextAtmo.accentHex : nextAtmo.foliageHex;
  }
  for (let i = 0; i < state.particles.length; i++) {
    const pt = state.particles[i]!;
    pt.vy =
      nextAtmo.weather === 'rain'
        ? 0.72 + (i % 5) * 0.08
        : nextAtmo.weather === 'snow'
          ? 0.2 + (i % 4) * 0.04
          : -(0.05 + (i % 3) * 0.03);
  }
  return state;
}

export function stepOfflineWorldState(
  state: OfflineWorldState,
  input: OfflineWorldInput,
  dtSec: number
): { steppedFoot: boolean } {
  const dt = clamp(dtSec, 0, 0.1);
  state.elapsedSec += dt;

  const turnRate = 1.65;
  state.yawRad += clamp(input.turn, -1, 1) * turnRate * dt;

  const moveFwd = clamp(input.forward, -1, 1);
  const moveStrafe = clamp(input.strafe, -1, 1);
  const maxSpeed = 7.4;
  const targetVx = (Math.sin(state.yawRad) * moveFwd + Math.cos(state.yawRad) * moveStrafe) * maxSpeed;
  const targetVz = (Math.cos(state.yawRad) * moveFwd - Math.sin(state.yawRad) * moveStrafe) * maxSpeed;

  state.posX += targetVx * dt;
  state.posZ += targetVz * dt;
  const instSpeed = Math.hypot(targetVx, targetVz);
  state.speed = state.speed * 0.8 + instSpeed * 0.2;
  state.distanceWalked += instSpeed * dt;

  let steppedFoot = false;
  if (instSpeed > 0.6) {
    const prevCycle = Math.floor(state.stepPhase / Math.PI);
    state.stepPhase += dt * (4.5 + instSpeed * 0.45);
    const nextCycle = Math.floor(state.stepPhase / Math.PI);
    if (nextCycle > prevCycle) {
      steppedFoot = true;
    }
  }

  // Wrap landmarks infinitely around player camera
  for (let i = 0; i < state.landmarks.length; i++) {
    const lm = state.landmarks[i]!;
    const dx = lm.x - state.posX;
    const dz = lm.z - state.posZ;
    if (dx > 45) lm.x -= 90;
    else if (dx < -45) lm.x += 90;
    if (dz > 45) lm.z -= 90;
    else if (dz < -45) lm.z += 90;
  }

  // Step normalized [0..1] screen weather particles
  for (let i = 0; i < state.particles.length; i++) {
    const pt = state.particles[i]!;
    pt.x = (pt.x + (pt.vx - input.turn * 0.28) * dt + 1) % 1;
    pt.y = (pt.y + pt.vy * dt + 1) % 1;
  }

  return { steppedFoot };
}

export async function compressImageSourceTo16x9UnderBudget(
  sourceDataUrl: string,
  maxBytes = MAX_PLAYABLE_WORLD_REF_IMAGE_BYTES - 3 * 1024
): Promise<{ base64: string; mimeType: 'image/jpeg'; dataUrl: string; byteLength: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode reference image.'));
    el.src = sourceDataUrl;
  });

  const canvas = document.createElement('canvas');
  const dims: Array<[number, number]> = [
    [640, 360],
    [480, 270],
    [384, 216],
  ];
  const qualities = [0.78, 0.62, 0.46, 0.34];

  for (const [w, h] of dims) {
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    // Cover crop 16:9
    const srcRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const dstRatio = w / h;
    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;
    if (srcRatio > dstRatio) {
      sw = Math.round(img.naturalHeight * dstRatio);
      sx = Math.round((img.naturalWidth - sw) / 2);
    } else if (srcRatio < dstRatio) {
      sh = Math.round(img.naturalWidth / dstRatio);
      sy = Math.round((img.naturalHeight - sh) / 2);
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

    for (const q of qualities) {
      const outUrl = canvas.toDataURL('image/jpeg', q);
      const b64 = outUrl.replace(/^data:image\/jpeg;base64,/, '');
      const byteLength = estimateBase64DecodedBytes(b64);
      if (byteLength <= maxBytes) {
        return { base64: b64, mimeType: 'image/jpeg', dataUrl: outUrl, byteLength };
      }
    }
  }

  // Guaranteed tiny fallback at 320x180
  canvas.width = 320;
  canvas.height = 180;
  const fallbackCtx = canvas.getContext('2d');
  fallbackCtx?.drawImage(img, 0, 0, 320, 180);
  const outUrl = canvas.toDataURL('image/jpeg', 0.4);
  const b64 = outUrl.replace(/^data:image\/jpeg;base64,/, '');
  return {
    base64: b64,
    mimeType: 'image/jpeg',
    dataUrl: outUrl,
    byteLength: estimateBase64DecodedBytes(b64),
  };
}

export interface PlayableWorldLiveController {
  engine: PlayableWorldEngineChoice;
  sendAction: (action: PlayableWorldActionKey, phase: 'key_down' | 'key_up') => void;
  steerWorld: (text: string) => { accepted: boolean; reason?: string };
  setMuted: (muted: boolean) => void;
  complete: () => Promise<void>;
}

/** Synchronized Web Audio ambient wind + footstep synthesizer for Offline Playable World */
class OfflineWorldAudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private muted = false;

  start(atmosphere: PlayableWorldAtmosphere, muted: boolean): void {
    this.muted = muted;
    if (typeof window === 'undefined') return;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.16;
      master.connect(ctx.destination);
      this.masterGain = master;

      // 2-second loopable brown noise buffer for ambient wind/rain/surf
      const sampleRate = ctx.sampleRate;
      const len = sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.025 * white) / 1.025;
        data[i] = lastOut * 2.6;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = atmosphere.weather === 'rain' ? 920 : atmosphere.biome === 'coastal' ? 420 : 280;
      filter.Q.value = atmosphere.weather === 'rain' ? 0.65 : 1.1;
      src.connect(filter);
      filter.connect(master);
      src.start();
      this.filter = filter;
      this.noiseSource = src;
    } catch {
      this.ctx = null;
    }
  }

  updateAtmosphere(atmosphere: PlayableWorldAtmosphere): void {
    if (!this.ctx || !this.filter) return;
    const freq = atmosphere.weather === 'rain' ? 980 : atmosphere.biome === 'coastal' ? 440 : 300;
    this.filter.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.25);
  }

  playFootstep(biome: PlayableWorldBiome): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = biome === 'neon' || biome === 'temple' ? 'triangle' : 'sine';
    const baseHz = biome === 'snow' ? 165 : biome === 'neon' ? 132 : 95;
    osc.frequency.setValueAtTime(baseHz + Math.random() * 22, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.08);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  playImpulseChime(hz: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz * 2, t);
    osc.frequency.exponentialRampToValueAtTime(hz * 3, t + 0.22);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.16, this.ctx.currentTime, 0.05);
    }
  }

  dispose(): void {
    try {
      this.noiseSource?.stop();
      this.noiseSource?.disconnect();
    } catch {
      // noop
    }
    this.noiseSource = null;
    this.filter = null;
    this.masterGain = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) {
      void ctx.close().catch(() => {});
    }
  }
}

export function renderOfflineWorldFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: OfflineWorldState,
  photoImg?: HTMLImageElement | null
): void {
  const atmo = state.atmosphere;
  const bobY = Math.sin(state.stepPhase) * Math.min(8, state.speed * 1.15);
  const horizonY = Math.round(height * 0.48 + bobY * 0.5);

  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  skyGrad.addColorStop(0, atmo.skyTop);
  skyGrad.addColorStop(1, atmo.skyHorizon);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, horizonY);

  // Optional starting-frame photo projection softly blended onto sky horizon
  if (photoImg && photoImg.complete && photoImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    const shiftX = ((-state.yawRad / (Math.PI * 2)) * width) % width;
    ctx.drawImage(photoImg, shiftX - width, 0, width, horizonY);
    ctx.drawImage(photoImg, shiftX, 0, width, horizonY);
    ctx.drawImage(photoImg, shiftX + width, 0, width, horizonY);
    ctx.restore();
  }

  // Sun / Moon disc wrapping horizontally with yaw
  const sunScreenX = (((0.5 - state.yawRad / (Math.PI * 2)) % 1) + 1) % 1 * width;
  const sunY = horizonY * (atmo.timeOfDay === 'sunset' ? 0.78 : 0.36);
  ctx.save();
  ctx.fillStyle = atmo.accentHex;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(sunScreenX, sunY, atmo.timeOfDay === 'night' ? 18 : 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.arc(sunScreenX, sunY, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Perspective ground gradient + grid lines
  const groundGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  groundGrad.addColorStop(0, atmo.groundFar);
  groundGrad.addColorStop(1, atmo.groundNear);
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // Scrolling ground depth bands & path
  ctx.save();
  ctx.strokeStyle = atmo.biome === 'neon' ? atmo.accentHex : 'rgba(255,255,255,0.12)';
  ctx.lineWidth = atmo.biome === 'neon' ? 1.5 : 1;
  const groundH = height - horizonY;
  const zOffset = ((state.posZ * 0.25) % 1 + 1) % 1;
  for (let i = 1; i <= 10; i++) {
    const t = Math.pow((i - zOffset) / 10, 1.85);
    const y = horizonY + clamp(t, 0, 1) * groundH;
    ctx.globalAlpha = clamp(t * 0.45, 0.05, 0.42);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  // Camera-space sorted landmarks
  const cosY = Math.cos(state.yawRad);
  const sinY = Math.sin(state.yawRad);
  const projected: Array<{ sx: number; sy: number; size: number; depth: number; lm: OfflineWorldLandmark }> = [];

  for (let i = 0; i < state.landmarks.length; i++) {
    const lm = state.landmarks[i]!;
    const dx = lm.x - state.posX;
    const dz = lm.z - state.posZ;
    const camZ = dx * sinY + dz * cosY;
    if (camZ <= 1.1 || camZ > 44) continue;
    const camX = dx * cosY - dz * sinY;
    const fov = width * 0.72;
    const sx = width * 0.5 + (camX / camZ) * fov;
    if (sx < -80 || sx > width + 80) continue;
    const sy = horizonY + (1.35 / camZ) * groundH * 0.92;
    const size = ((height * 0.48) / camZ) * lm.scale;
    projected.push({ sx, sy, size, depth: camZ, lm });
  }
  projected.sort((a, b) => b.depth - a.depth);

  for (const item of projected) {
    const { sx, sy, size, depth, lm } = item;
    const alpha = clamp(1.15 - depth / 44, 0.15, 0.98);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (lm.kind === 'tree') {
      ctx.fillStyle = '#472d1f';
      ctx.fillRect(sx - size * 0.12, sy - size * 0.95, size * 0.24, size * 0.95);
      ctx.fillStyle = lm.tint;
      ctx.beginPath();
      ctx.moveTo(sx, sy - size * 2.15);
      ctx.lineTo(sx - size * 0.65, sy - size * 0.68);
      ctx.lineTo(sx + size * 0.65, sy - size * 0.68);
      ctx.closePath();
      ctx.fill();
    } else if (lm.kind === 'pillar') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(sx - size * 0.22, sy - size * 1.9, size * 0.44, size * 1.9);
      ctx.fillStyle = lm.tint;
      ctx.fillRect(sx - size * 0.26, sy - size * 1.55, size * 0.52, size * 0.16);
    } else if (lm.kind === 'crystal') {
      ctx.fillStyle = lm.tint;
      ctx.beginPath();
      ctx.moveTo(sx, sy - size * 1.55);
      ctx.lineTo(sx - size * 0.34, sy - size * 0.55);
      ctx.lineTo(sx, sy);
      ctx.lineTo(sx + size * 0.34, sy - size * 0.55);
      ctx.closePath();
      ctx.fill();
    } else {
      // Glowing floating lantern
      ctx.fillStyle = atmo.accentHex;
      ctx.beginPath();
      ctx.arc(sx, sy - size * 1.1, size * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.3;
      ctx.beginPath();
      ctx.arc(sx, sy - size * 1.1, size * 0.52, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Weather particles (rain, snow, embers, fireflies)
  ctx.save();
  for (let i = 0; i < state.particles.length; i++) {
    const pt = state.particles[i]!;
    const px = pt.x * width;
    const py = pt.y * height;
    ctx.globalAlpha = pt.alpha;
    if (atmo.weather === 'rain') {
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - 2, py + 11);
      ctx.stroke();
    } else if (atmo.weather === 'snow') {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(px, py, pt.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (atmo.weather === 'embers' || atmo.weather === 'fireflies') {
      ctx.fillStyle = atmo.accentHex;
      ctx.beginPath();
      ctx.arc(px, py, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export async function startOfflinePlayableWorldSession(opts: {
  canvas: HTMLCanvasElement;
  prompt: string;
  referenceImageDataUrl?: string;
  muted: boolean;
  onTelemetry?: (snap: { elapsedSec: number; distanceWalked: number; biome: PlayableWorldBiome; lastImpulse: string }) => void;
}): Promise<PlayableWorldLiveController> {
  const worldState = createOfflineWorldState(opts.prompt, 2026);
  const audio = new OfflineWorldAudioSynth();
  audio.start(worldState.atmosphere, opts.muted);

  let photoImg: HTMLImageElement | null = null;
  if (opts.referenceImageDataUrl) {
    photoImg = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = opts.referenceImageDataUrl!;
    });
  }

  const held = new Set<PlayableWorldActionKey>();
  let alive = true;
  let rafId = 0;
  let lastMs = performance.now();
  let telemetryMs = 0;

  const computeInput = (): OfflineWorldInput => {
    const forward =
      (held.has('key_w') || held.has('arrow_up') ? 1 : 0) -
      (held.has('key_s') || held.has('arrow_down') ? 1 : 0);
    const turn =
      (held.has('arrow_right') ? 1 : 0) -
      (held.has('arrow_left') ? 1 : 0);
    const strafe =
      (held.has('key_d') ? 1 : 0) -
      (held.has('key_a') ? 1 : 0);
    return { forward, strafe, turn };
  };

  const loop = (now: number) => {
    if (!alive) return;
    const dt = (now - lastMs) / 1000;
    lastMs = now;
    const { steppedFoot } = stepOfflineWorldState(worldState, computeInput(), dt);
    if (steppedFoot) {
      audio.playFootstep(worldState.atmosphere.biome);
    }

    const ctx = opts.canvas.getContext('2d');
    if (ctx) {
      renderOfflineWorldFrame(ctx, opts.canvas.width, opts.canvas.height, worldState, photoImg);
    }

    telemetryMs += dt * 1000;
    if (telemetryMs >= 160) {
      telemetryMs = 0;
      opts.onTelemetry?.({
        elapsedSec: Math.round(worldState.elapsedSec),
        distanceWalked: Math.round(worldState.distanceWalked),
        biome: worldState.atmosphere.biome,
        lastImpulse: worldState.lastImpulse,
      });
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  return {
    engine: OFFLINE_WORLD_MODEL_ID,
    sendAction: (action, phase) => {
      if (!alive) return;
      if (phase === 'key_down') held.add(action);
      else held.delete(action);
    },
    steerWorld: (text) => {
      if (!alive) return { accepted: false, reason: 'Session stopped.' };
      const trimmed = text.trim();
      if (!trimmed) return { accepted: false, reason: 'Enter steering text.' };
      applyWorldTextImpulse(worldState, trimmed);
      audio.updateAtmosphere(worldState.atmosphere);
      audio.playImpulseChime(worldState.atmosphere.ambientHz);
      opts.onTelemetry?.({
        elapsedSec: Math.round(worldState.elapsedSec),
        distanceWalked: Math.round(worldState.distanceWalked),
        biome: worldState.atmosphere.biome,
        lastImpulse: worldState.lastImpulse,
      });
      return { accepted: true };
    },
    setMuted: (muted) => audio.setMuted(muted),
    complete: async () => {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(rafId);
      held.clear();
      audio.dispose();
    },
  };
}

export async function startGenie4LiveWorldSession(opts: {
  videoEl: HTMLVideoElement;
  request: PlayableWorldRequest;
  muted: boolean;
  onStatus?: (message: string) => void;
  onEnded?: (reason?: string) => void;
}): Promise<PlayableWorldLiveController> {
  const normalized = normalizePlayableWorldRequest(opts.request);
  if (!normalized.ok) {
    throw new Error(normalized.error);
  }

  opts.onStatus?.('Minting live Genie 4 session token...');
  const tokenRes = await backendFetch('/api/ai/playable-world/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(normalized.value),
  });
  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    interactionId?: string;
    authToken?: string;
    error?: string;
  };
  if (!tokenRes.ok || !tokenData.interactionId || !tokenData.authToken) {
    throw new Error(tokenData.error || 'Genie 4 session creation failed on server.');
  }

  opts.onStatus?.('Connecting WebRTC live stream...');
  const { GoogleGenAI } = await import('@google/genai');
  const clientAi = new GoogleGenAI({
    apiKey: tokenData.authToken,
    apiVersion: 'v1beta',
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const session = await (clientAi.interactions as any).connect(tokenData.interactionId, {
    transport: 'webrtc',
  });

  let closed = false;
  let steerCooldownUntil = 0;

  try {
    session.transport?.setVideoElement?.(opts.videoEl);
    opts.videoEl.muted = opts.muted;
    const setupEvent = buildGenieWorldSetupEvent(normalized.value);
    await session.send(setupEvent);
    opts.onStatus?.('Genie 4 Live World active (W/A/S/D or Arrows to explore).');
  } catch (err) {
    try {
      await session.complete();
    } catch {
      session.detach?.();
    }
    throw err;
  }

  // Drain session.receive() loop for errors / interaction.completed
  void (async () => {
    try {
      for await (const event of session.receive()) {
        if (closed) break;
        if (event?.event_type === 'error') {
          opts.onEnded?.(event.error?.message || 'Genie 4 stream error.');
          break;
        }
        if (event?.event_type === 'interaction.completed') {
          opts.onEnded?.('Genie 4 session reached 2-minute duration limit.');
          break;
        }
      }
    } catch {
      if (!closed) {
        opts.onEnded?.('Genie 4 WebRTC stream disconnected.');
      }
    }
  })();

  const complete = async () => {
    if (closed) return;
    closed = true;
    try {
      await session.complete();
    } catch {
      try {
        session.detach?.();
      } catch {
        // noop
      }
    }
  };

  return {
    engine: GENIE_WORLD_MODEL_ID,
    sendAction: (action, phase) => {
      if (closed) return;
      void session
        .send({
          event_type: 'user_action',
          action,
          action_phase: phase,
        })
        .catch(() => {});
    },
    steerWorld: (text) => {
      if (closed) return { accepted: false, reason: 'Session has ended.' };
      const trimmed = text.trim();
      if (!trimmed) return { accepted: false, reason: 'Enter steering text.' };
      const now = Date.now();
      if (now < steerCooldownUntil) {
        return { accepted: false, reason: 'Steer cooling down (2s)...' };
      }
      steerCooldownUntil = now + 2_000;
      const pulse = () =>
        void session
          .send({
            event_type: 'user_action',
            prompt_text: trimmed,
            action: 'key_w',
            action_phase: 'key_down',
          })
          .catch(() => {});
      pulse();
      for (let i = 1; i < 10; i++) {
        setTimeout(() => {
          if (!closed) pulse();
        }, i * 150);
      }
      return { accepted: true };
    },
    setMuted: (muted) => {
      opts.videoEl.muted = muted;
    },
    complete,
  };
}
