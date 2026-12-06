/**
 * Procedural Pixel & Loomis Sprite Rasterizer (Mungil Engine V7)
 * Zero-external-API 32x32 RGBA character sprite generator diversified by seed, prompt, ArtStyleId & pose.
 */

import { getStyleSpec } from './artStyles';
import { computeChecksum } from './bytecode';
import { parseHexRgba } from './runtime/core';
import type { ArtStyleId, CharacterAnimState } from './types';

export interface RenderedPixelSprite {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  palette: string[];
  pose: CharacterAnimState;
  styleId: ArtStyleId;
  seed: number;
  validation: {
    toneCount: number;
    opaquePixels: number;
    passed: boolean;
  };
}

export interface RenderPixelSpriteOptions {
  poseOverride?: CharacterAnimState;
  lowFpsMode?: boolean;
  framePhase?: number;
  size?: number;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0;
}

function scaleRgba(c: [number, number, number, number], mul: number): [number, number, number, number] {
  return [clampByte(c[0] * mul), clampByte(c[1] * mul), clampByte(c[2] * mul), c[3]];
}

function inferPoseFromPrompt(prompt: string, override?: CharacterAnimState): CharacterAnimState {
  if (override) return override;
  const lower = prompt.toLowerCase();
  if (/attack|serang|slash|slam|fierce|marah/.test(lower)) return 'attack';
  if (/dash|stealth|roll|cepat/.test(lower)) return 'dash';
  if (/jump|lompat|aerial|leap/.test(lower)) return 'jump';
  if (/heal|arcane|lentera/.test(lower)) return 'heal';
  if (/walk|jalan|patrol|ranger|volley/.test(lower)) return 'walk';
  return 'idle';
}

export function renderPixelSpriteFromPrompt(
  seed: number,
  prompt: string,
  styleId: ArtStyleId,
  opts: RenderPixelSpriteOptions = {}
): RenderedPixelSprite {
  const size = Math.max(24, Math.min(64, Math.floor(opts.size ?? 32)));
  const rgba = new Uint8ClampedArray(size * size * 4);
  const opaqueMask = new Uint8Array(size * size);
  const spec = getStyleSpec(styleId);
  const pose = inferPoseFromPrompt(prompt, opts.poseOverride);
  const lower = prompt.toLowerCase();

  const hashHex = computeChecksum(`${seed}:${prompt}:${styleId}:${pose}:${opts.framePhase ?? 0}`);
  const hashInt = parseInt(hashHex, 16) >>> 0;
  const phase = (opts.framePhase ?? 0) & 3;
  const bobY = pose === 'jump' ? -2 : pose === 'dash' ? 1 : (phase % 2 === 1 ? -1 : 0);
  const leanX = pose === 'attack' ? 2 : pose === 'dash' ? 3 : 0;

  // Pick harmonious style tones + prompt-aware accents
  const outline: [number, number, number, number] = [10, 14, 24, 255];
  const baseBody = parseHexRgba(spec.palette[4 + (hashInt % 4)] ?? '#f59e0b');
  const cloakTint: [number, number, number, number] = /merah|red|crimson|fire/.test(lower)
    ? [220, 48, 62, 255]
    : /cyan|neon|cyber|ice|arcane/.test(lower)
      ? [34, 211, 238, 255]
      : /emerald|forest|green|nature/.test(lower)
        ? [16, 185, 129, 255]
        : parseHexRgba(spec.palette[6] ?? '#fbbf24');
  const armorHighlight = scaleRgba(baseBody, 1.25);
  const armorShadow = scaleRgba(baseBody, 0.65);
  const skinBase: [number, number, number, number] = /slime|shadow|ghost|corrupt/.test(lower)
    ? parseHexRgba(spec.palette[7] ?? '#6366f1')
    : [242, 206, 178, 255];
  const visorGlow = /evil|boss|corrupt|marah|fierce/.test(lower)
    ? ([244, 63, 94, 255] as [number, number, number, number])
    : parseHexRgba(spec.palette[8] ?? '#38bdf8');
  const hairColor = parseHexRgba(spec.palette[2 + ((hashInt >> 3) % 3)] ?? '#334155');
  const weaponColor: [number, number, number, number] = [248, 250, 252, 255];

  const put = (x: number, y: number, col: [number, number, number, number]) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= size || iy < 0 || iy >= size) return;
    const pxIdx = iy * size + ix;
    if (col[3] > 0) opaqueMask[pxIdx] = 1;
    const idx = pxIdx * 4;
    rgba[idx] = col[0];
    rgba[idx + 1] = col[1];
    rgba[idx + 2] = col[2];
    rgba[idx + 3] = col[3];
  };

  const fillRect = (x0: number, y0: number, rw: number, rh: number, col: [number, number, number, number]) => {
    for (let dy = 0; dy < rh; dy++) {
      for (let dx = 0; dx < rw; dx++) {
        put(x0 + dx, y0 + dy, col);
      }
    }
  };

  const fillEllipse = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    col: [number, number, number, number]
  ) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x - cx) / Math.max(0.5, rx);
        const ny = (y - cy) / Math.max(0.5, ry);
        if (nx * nx + ny * ny <= 1.0) {
          put(x, y, col);
        }
      }
    }
  };

  const cx = Math.floor(size * 0.5) + leanX * 0.5;
  const cy = Math.floor(size * 0.5) + bobY;
  const hasShield = /shield|tank|paladin|sentinel|guardian|zirah|armor/.test(lower);
  const hasHornOrHelm = /boss|colossus|knight|warrior|samurai|ronin|ksatria/.test(lower);
  const isRoundCreature = /slime|orb|spirit|wisp/.test(lower);

  if (isRoundCreature) {
    fillEllipse(cx, cy + 2, 9, 7, baseBody);
    fillEllipse(cx - 2, cy, 5, 3, armorHighlight);
    fillRect(cx - 5, cy + 5, 10, 3, armorShadow);
    // Expressive eyes
    put(cx - 3, cy + 1, visorGlow);
    put(cx + 2, cy + 1, visorGlow);
  } else {
    // 1. Cloak / back silhouette
    fillRect(cx - 6 - Math.max(0, leanX), cy - 2, 12, 11, cloakTint);
    fillRect(cx - 7 - Math.max(0, leanX), cy + 5, 4, 4, armorShadow);

    // 2. Legs / stride
    const stride = pose === 'walk' || pose === 'dash' ? 2 : 0;
    fillRect(cx - 4 - stride, cy + 7, 3, 6, armorShadow);
    fillRect(cx + 1 + stride, cy + 7, 3, 6, baseBody);

    // 3. Torso & chest emblem
    fillRect(cx - 5, cy - 2, 10, 9, baseBody);
    fillRect(cx - 3, cy - 1, 6, 4, armorHighlight);
    fillRect(cx - 1, cy, 2, 3, visorGlow);

    // 4. Head (Loomis cranium + hair/helm)
    fillEllipse(cx, cy - 7, 4.5, 4.5, skinBase);
    fillRect(cx - 5, cy - 12, 10, 4, hairColor);
    if (hasHornOrHelm) {
      fillRect(cx - 6, cy - 11, 2, 4, armorHighlight);
      fillRect(cx + 4, cy - 11, 2, 4, armorHighlight);
    }
    // Eyes
    put(cx - 2, cy - 7, visorGlow);
    put(cx + 2, cy - 7, visorGlow);

    // 5. Weapon / Lantern / Shield accessories driven by prompt & pose
    const slashOffset = pose === 'attack' ? 4 : 1;
    fillRect(cx + 5, cy - 4, 2, 7, weaponColor);
    fillRect(cx + 6, cy - 7 + slashOffset, 3, 8, pose === 'attack' ? visorGlow : cloakTint);
    if (hasShield) {
      fillRect(cx - 8, cy - 2, 3, 7, armorHighlight);
      fillRect(cx - 7, cy, 1, 3, visorGlow);
    }
  }

  // Deterministic seed/prompt signature pixel accents on belt/crest for uniqueness
  for (let i = 0; i < 4; i++) {
    const bit = (hashInt >> (i * 4)) & 0xf;
    const ax = cx - 3 + (bit % 7);
    const ay = cy + 2 + ((bit >> 2) % 3);
    put(ax, ay, i % 2 === 0 ? armorHighlight : cloakTint);
  }

  // 1px crisp dark outline pass around opaque pixels (unless flat minimalist)
  if (styleId !== 'flat') {
    for (let y = 1; y < size - 1; y++) {
      const rowOff = y * size;
      for (let x = 1; x < size - 1; x++) {
        const pxIdx = rowOff + x;
        if (opaqueMask[pxIdx] !== 0) continue;
        if (
          opaqueMask[pxIdx - size] !== 0 ||
          opaqueMask[pxIdx + size] !== 0 ||
          opaqueMask[pxIdx - 1] !== 0 ||
          opaqueMask[pxIdx + 1] !== 0
        ) {
          const idx = pxIdx * 4;
          rgba[idx] = outline[0];
          rgba[idx + 1] = outline[1];
          rgba[idx + 2] = outline[2];
          rgba[idx + 3] = outline[3];
        }
      }
    }
  }

  // Validate tone diversity (>= 3 opaque tones required by tests)
  const uniqueTones = new Set<number>();
  let opaquePixels = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3]! > 0) {
      opaquePixels += 1;
      uniqueTones.add((rgba[i]! << 16) | (rgba[i + 1]! << 8) | rgba[i + 2]!);
    }
  }

  return {
    width: size,
    height: size,
    rgba,
    palette: [...spec.palette],
    pose,
    styleId,
    seed,
    validation: {
      toneCount: uniqueTones.size,
      opaquePixels,
      passed: opaquePixels > 0 && uniqueTones.size >= 3,
    },
  };
}
