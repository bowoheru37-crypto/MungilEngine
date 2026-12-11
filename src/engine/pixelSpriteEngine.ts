/**
 * Procedural Pixel & Loomis Sprite Rasterizer (Mungil Engine V7)
 * Zero-external-API 32x32 RGBA character sprite generator diversified by seed, prompt, ArtStyleId & pose.
 */

import { getStyleSpec } from './artStyles.ts';
import { buildConstructiveDrawingPlan, type ConstructiveDrawingPlan } from './constructiveDrawing.ts';
import { computeChecksum } from './bytecode.ts';
import type { HarmonicTriad, SilhouetteCraftSpec } from './conceptDiversifier.ts';
import { parseHexRgba } from './runtime/core.ts';
import type { ArtStyleId, BrushTechniquePreset, CameraAnglePreset, CharacterAnimState, LightingBiasPreset } from './types.ts';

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
  silhouette?: SilhouetteCraftSpec;
  harmonicTriad?: HarmonicTriad;
  lockedColorRgb?: [number, number, number, number] | null;
  cameraAngle?: CameraAnglePreset;
  lightingBias?: LightingBiasPreset;
  brushTechnique?: BrushTechniquePreset;
  stylisticSalt?: number;
  constructionPlan?: ConstructiveDrawingPlan;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0;
}

function scaleRgba(c: [number, number, number, number], mul: number): [number, number, number, number] {
  return [clampByte(c[0] * mul), clampByte(c[1] * mul), clampByte(c[2] * mul), c[3]];
}

const MAX_PIXEL_SPRITE_PROMPT_CHARS = 16_384;

function extractPrimarySubjectClause(prompt: string): string {
  const boundedPrompt = (typeof prompt === 'string' ? prompt : '').slice(0, MAX_PIXEL_SPRITE_PROMPT_CHARS);
  return (
    boundedPrompt
      .split(/\s*·\s*(?:\[|Lens:|Mechanic:|Silhouette:|Biome:|Harmony:|Chemistry:|Boundaries:|Direction:)/i)[0]
      ?.trim() || boundedPrompt
  );
}

function inferPoseFromPrompt(prompt: string, override?: CharacterAnimState): CharacterAnimState {
  if (override) return override;
  const lower = extractPrimarySubjectClause(prompt).toLowerCase();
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
  if (!Number.isSafeInteger(seed)) throw new RangeError('PIXEL_SPRITE_SEED_MUST_BE_A_SAFE_INTEGER');
  if (opts.size !== undefined && !Number.isFinite(opts.size)) throw new RangeError('PIXEL_SPRITE_SIZE_MUST_BE_FINITE');
  if (opts.framePhase !== undefined && !Number.isSafeInteger(opts.framePhase)) throw new RangeError('PIXEL_SPRITE_FRAME_PHASE_MUST_BE_A_SAFE_INTEGER');
  if (opts.stylisticSalt !== undefined && !Number.isSafeInteger(opts.stylisticSalt)) throw new RangeError('PIXEL_SPRITE_STYLISTIC_SALT_MUST_BE_A_SAFE_INTEGER');
  prompt = (typeof prompt === 'string' ? prompt : '').slice(0, MAX_PIXEL_SPRITE_PROMPT_CHARS);
  const size = Math.max(24, Math.min(64, Math.floor(opts.size ?? 32)));
  const rgba = new Uint8ClampedArray(size * size * 4);
  const opaqueMask = new Uint8Array(size * size);
  const spec = getStyleSpec(styleId);
  const pose = inferPoseFromPrompt(prompt, opts.poseOverride);
  const subjectLower = extractPrimarySubjectClause(prompt).toLowerCase();
  const lower = prompt.toLowerCase();
  const constructionPlan = opts.constructionPlan ?? buildConstructiveDrawingPlan(subjectLower, seed);
  const drawingCategory = constructionPlan.category;
  const shapeVariant = constructionPlan.seed % 4;

  const stylisticSalt = Number.isSafeInteger(opts.stylisticSalt) ? (opts.stylisticSalt! >>> 0) : 0;
  const hashHex = computeChecksum(`${seed}:${prompt}:${styleId}:${pose}:${opts.framePhase ?? 0}:${opts.cameraAngle ?? ''}:${opts.lightingBias ?? ''}:${opts.brushTechnique ?? ''}:${stylisticSalt}`);
  const hashInt = parseInt(hashHex, 16) >>> 0;
  const phase = (opts.framePhase ?? 0) & 3;
  const bobY = pose === 'jump' ? -2 : pose === 'dash' ? 1 : (phase % 2 === 1 ? -1 : 0);
  const leanX = pose === 'attack' ? 2 : pose === 'dash' ? 3 : 0;

  // Pick harmonious style tones + prompt-aware anchors (never override locked prompt colors)
  const outline: [number, number, number, number] = [10, 14, 24, 255];
  const baseBody = parseHexRgba(spec.palette[4 + (hashInt % 4)] ?? '#f59e0b');
  const cloakTint: [number, number, number, number] = opts.lockedColorRgb
    ? opts.lockedColorRgb
    : /merah|red|crimson|fire/.test(lower)
      ? [220, 48, 62, 255]
      : /cyan|neon|cyber|ice|arcane/.test(lower)
        ? [34, 211, 238, 255]
        : /emerald|forest|green|nature/.test(lower)
          ? [16, 185, 129, 255]
          : parseHexRgba(spec.palette[6] ?? '#fbbf24');
  const trimAccent: [number, number, number, number] = opts.harmonicTriad
    ? opts.harmonicTriad.trimRgb
    : scaleRgba(baseBody, 1.25);
  const armorHighlight = scaleRgba(baseBody, 1.25);
  const armorShadow = scaleRgba(baseBody, 0.65);
  const skinBase: [number, number, number, number] = /slime|shadow|ghost|corrupt/.test(subjectLower)
    ? parseHexRgba(spec.palette[7] ?? '#6366f1')
    : [242, 206, 178, 255];
  const visorGlow: [number, number, number, number] = /evil|boss|corrupt|marah|fierce/.test(subjectLower)
    ? [244, 63, 94, 255]
    : opts.harmonicTriad
      ? opts.harmonicTriad.glowRgb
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

  const fillTriangle = (
    ax: number, ay: number, bx: number, by: number, cx: number, cy: number,
    col: [number, number, number, number]
  ) => {
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
    const edge = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) =>
      (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const d1 = edge(x, y, ax, ay, bx, by);
      const d2 = edge(x, y, bx, by, cx, cy);
      const d3 = edge(x, y, cx, cy, ax, ay);
      if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) put(x, y, col);
    }
  };

  const cx = Math.floor(size * 0.5) + leanX * 0.5;
  const cy = Math.floor(size * 0.5) + bobY;
  const hasShield = /shield|tank|paladin|sentinel|guardian|zirah|armor/.test(subjectLower);
  const hasHornOrHelm = /boss|colossus|knight|warrior|samurai|ronin|ksatria/.test(subjectLower);
  const isHumanoidSubject =
    /pendekar|gadis|ksatria|knight|warrior|hero|mage|samurai|ronin|prajurit|human|boy|girl|ponytail|kuncir|jubah|cloak|mantle|berjubah|hunter|guardian|paladin|ranger|archer/.test(
      subjectLower
    );
  const isRoundCreature = !isHumanoidSubject && /slime|orb|spirit|wisp/.test(subjectLower);

  if (drawingCategory === 'animal') {
    // Species construction: torso barrel, skull, muzzle, limbs, tail and species landmarks.
    fillEllipse(cx - 1, cy + 2, 8 + (shapeVariant % 2), 5 + ((shapeVariant >> 1) & 1), baseBody);
    fillEllipse(cx + 7, cy - 2, 4, 3, armorHighlight);
    fillEllipse(cx + 10, cy - 1, 2, 2, skinBase);
    fillTriangle(cx + 4, cy - 5, cx + 5, cy - 10, cx + 8, cy - 5, hairColor);
    fillTriangle(cx + 8, cy - 5, cx + 10, cy - 9, cx + 12, cy - 4, hairColor);
    fillRect(cx - 7, cy + 5, 2, 7, armorShadow);
    fillRect(cx - 1, cy + 5, 2, 7, armorShadow);
    fillRect(cx + 5, cy + 4, 2, 7, baseBody);
    fillRect(cx - 12 - shapeVariant, cy, 4, 2, trimAccent);
    if (/bird|eagle|owl|burung|phoenix/.test(subjectLower)) {
      fillEllipse(cx - 1, cy, 7, 3, armorHighlight);
      fillTriangle(cx + 9, cy - 2, cx + 14, cy, cx + 9, cy + 1, trimAccent);
      fillTriangle(cx - 5, cy + 1, cx - 12, cy - 5, cx - 7, cy + 4, armorShadow);
    }
    if (/fish|shark|ikan|whale/.test(subjectLower)) {
      fillTriangle(cx - 9, cy + 2, cx - 15, cy - 2, cx - 15, cy + 6, trimAccent);
      fillTriangle(cx - 1, cy - 2, cx + 2, cy - 7, cx + 4, cy - 1, armorHighlight);
    }
    put(cx + 8, cy - 2, visorGlow);
  } else if (drawingCategory === 'creature') {
    // Fantasy creature construction: primary mass, skull, appendage roots and grounded limbs.
    fillEllipse(cx, cy + 2, 8 + (shapeVariant % 2), 6, baseBody);
    fillEllipse(cx + 6, cy - 4, 4, 4, armorHighlight);
    fillTriangle(cx + 3, cy - 7, cx + 2, cy - 13, cx + 7, cy - 8, trimAccent);
    fillTriangle(cx + 8, cy - 7, cx + 11, cy - 13, cx + 12, cy - 6, trimAccent);
    fillTriangle(cx - 5, cy - 1, cx - 14, cy - 8, cx - 9, cy + 3, armorShadow);
    fillRect(cx - 6, cy + 7, 3, 5, armorShadow);
    fillRect(cx + 3, cy + 7, 3, 5, armorShadow);
    fillRect(cx + 8, cy - 4, 2, 2, visorGlow);
    fillRect(cx + 4, cy - 4, 2, 2, visorGlow);
  } else if (drawingCategory === 'plant') {
    // Botanical hierarchy: stem/trunk, branch nodes, canopy clusters and root flare.
    fillRect(cx - 1, cy - 1, 3, 13, armorShadow);
    fillTriangle(cx, cy + 11, cx - 5, cy + 14, cx + 5, cy + 14, armorShadow);
    fillEllipse(cx - 5 - (shapeVariant === 1 ? 2 : 0), cy - 5, 5 + (shapeVariant % 2), 4, baseBody);
    fillEllipse(cx + 5 + (shapeVariant === 2 ? 2 : 0), cy - 8, 6 + (shapeVariant % 2), 4, armorHighlight);
    fillEllipse(cx, cy - 13, 5 + (shapeVariant % 2), 4, baseBody);
    fillEllipse(cx - 9, cy - 10, 4, 3, trimAccent);
    fillEllipse(cx + 10, cy - 4, 4, 3, trimAccent);
    if (/flower|bunga|blossom|orchid|anggrek/.test(subjectLower)) {
      fillEllipse(cx, cy - 16, 3, 3, visorGlow);
      fillEllipse(cx - 3, cy - 16, 3, 2, trimAccent);
      fillEllipse(cx + 3, cy - 16, 3, 2, trimAccent);
    }
  } else if (drawingCategory === 'building') {
    // Architectural massing: foundation, wall volume, roof and aligned openings.
    fillRect(cx - 11, cy - 3, 22, 16, armorShadow);
    fillRect(cx - 9, cy - 5, 18, 16, baseBody);
    if (shapeVariant === 0) {
      fillTriangle(cx - 13, cy - 5, cx, cy - 15, cx + 13, cy - 5, trimAccent);
    } else if (shapeVariant === 1) {
      fillRect(cx - 13, cy - 9, 26, 3, trimAccent);
      fillTriangle(cx - 13, cy - 9, cx - 8, cy - 14, cx - 3, cy - 9, armorHighlight);
      fillTriangle(cx + 3, cy - 9, cx + 8, cy - 14, cx + 13, cy - 9, armorHighlight);
    } else if (shapeVariant === 2) {
      fillEllipse(cx, cy - 8, 13, 6, trimAccent);
    } else {
      fillRect(cx - 13, cy - 7, 26, 2, trimAccent);
      fillRect(cx - 10, cy - 10, 20, 3, armorHighlight);
      fillRect(cx - 6, cy - 13, 12, 3, trimAccent);
    }
    fillRect(cx - 3, cy + 3, 6, 9, hairColor);
    fillRect(cx - 7, cy - 1, 4, 4, visorGlow);
    fillRect(cx + 3, cy - 1, 4, 4, visorGlow);
  } else if (drawingCategory === 'furniture') {
    // Functional construction: seat/top, support legs, rails and backrest.
    fillRect(cx - 10, cy - 3, 20, 3, armorHighlight);
    fillRect(cx - 8, cy, 3, 12, armorShadow);
    fillRect(cx + 5, cy, 3, 12, armorShadow);
    fillRect(cx - 10, cy - 7, 3, 7, baseBody);
    fillRect(cx + 7, cy - 7, 3, 7, baseBody);
    if (/chair|kursi|sofa|bench|bangku/.test(subjectLower)) {
      fillRect(cx - 10, cy - (shapeVariant === 2 ? 14 : 12), 20, 3, baseBody);
      fillRect(cx - 9, cy - 9, 2, 7, armorShadow);
      fillRect(cx + 7, cy - 9, 2, 7, armorShadow);
    }
  } else if (drawingCategory === 'vehicle') {
    // Vehicle construction: chassis, cabin, wheelbase and paired wheels.
    fillRect(cx - 12, cy, 24, 7, baseBody);
    fillTriangle(cx - 7, cy, cx - 3, cy - (shapeVariant === 1 ? 6 : 8), cx + (shapeVariant === 2 ? 9 : 6), cy - (shapeVariant === 1 ? 6 : 8), armorHighlight);
    fillRect(cx - 3, cy - (shapeVariant === 1 ? 5 : 6), 8 + (shapeVariant === 2 ? 2 : 0), 5, visorGlow);
    fillEllipse(cx - 7, cy + 7, 4, 4, outline);
    fillEllipse(cx + 8, cy + 7, 4, 4, outline);
    fillEllipse(cx - 7, cy + 7, 2, 2, armorHighlight);
    fillEllipse(cx + 8, cy + 7, 2, 2, armorHighlight);
  } else if (drawingCategory === 'object') {
    // Generic object: one stable major volume plus identifying attachments.
    if (shapeVariant === 0) fillEllipse(cx, cy + 1, 8, 9, baseBody);
    else if (shapeVariant === 1) fillRect(cx - 7, cy - 7, 15, 17, baseBody);
    else if (shapeVariant === 2) fillEllipse(cx, cy + 1, 5, 11, baseBody);
    else fillEllipse(cx, cy + 1, 11, 6, baseBody);
    fillEllipse(cx - 2, cy - 3, 4, 4, armorHighlight);
    fillRect(cx + 6, cy - 2, 3, 7, armorShadow);
    fillRect(cx - 2, cy + 8, 4, 2, trimAccent);
    put(cx + 1, cy, visorGlow);
  } else if (isRoundCreature) {
    fillEllipse(cx, cy + 2, 9, 7, baseBody);
    fillEllipse(cx - 2, cy, 5, 3, armorHighlight);
    fillRect(cx - 5, cy + 5, 10, 3, armorShadow);
    // Expressive eyes
    put(cx - 3, cy + 1, visorGlow);
    put(cx + 2, cy + 1, visorGlow);
  } else {
    const mantleCut = opts.silhouette?.mantleCut ?? 'layered_cape';
    const catalystForm = opts.silhouette?.catalystForm ?? 'crescent_blade';
    const headAccent = opts.silhouette?.headAccent ?? 'twin_ribbon_clasp';

    // 1. Diversified Cloak / Mantle silhouette
    if (mantleCut === 'split_tail') {
      fillRect(cx - 6 - Math.max(0, leanX), cy - 2, 12, 9, cloakTint);
      fillRect(cx - 8 - Math.max(0, leanX), cy + 6, 4, 5, cloakTint);
      fillRect(cx + 3 - Math.max(0, leanX), cy + 6, 4, 5, scaleRgba(cloakTint, 0.82));
    } else if (mantleCut === 'asymmetric_shoulder') {
      fillRect(cx - 7 - Math.max(0, leanX), cy - 3, 7, 12, cloakTint);
      fillRect(cx - 8 - Math.max(0, leanX), cy - 3, 5, 4, trimAccent);
      fillRect(cx, cy - 1, 5, 8, scaleRgba(cloakTint, 0.85));
    } else if (mantleCut === 'high_collar_scarf') {
      fillRect(cx - 6 - Math.max(0, leanX), cy - 4, 12, 4, cloakTint);
      fillRect(cx - 9 - Math.max(0, leanX), cy - 1, 4, 6, trimAccent);
      fillRect(cx - 5 - Math.max(0, leanX), cy, 10, 9, cloakTint);
    } else if (mantleCut === 'sash_ribbon') {
      fillRect(cx - 6 - Math.max(0, leanX), cy - 2, 12, 10, cloakTint);
      fillRect(cx - 7, cy + 4, 14, 2, trimAccent);
      fillRect(cx - 9, cy + 6, 3, 6, trimAccent);
    } else if (mantleCut === 'plated_coat') {
      fillRect(cx - 6 - Math.max(0, leanX), cy - 2, 12, 12, scaleRgba(cloakTint, 0.9));
      fillRect(cx - 6, cy - 1, 2, 10, trimAccent);
      fillRect(cx + 4, cy - 1, 2, 10, trimAccent);
    } else {
      fillRect(cx - 6 - Math.max(0, leanX), cy - 2, 12, 11, cloakTint);
      fillRect(cx - 7 - Math.max(0, leanX), cy + 5, 4, 4, armorShadow);
    }

    // 2. Legs / stride
    const stride = pose === 'walk' || pose === 'dash' ? 2 : 0;
    fillRect(cx - 4 - stride, cy + 7, 3, 6, armorShadow);
    fillRect(cx + 1 + stride, cy + 7, 3, 6, baseBody);

    // 3. Torso & chest emblem
    fillRect(cx - 5, cy - 2, 10, 9, baseBody);
    fillRect(cx - 3, cy - 1, 6, 4, armorHighlight);
    fillRect(cx - 1, cy, 2, 3, visorGlow);
    fillRect(cx - 4, cy + 5, 8, 1, trimAccent);

    // 4. Head (Loomis cranium + hair/ponytail + diversified head accent)
    fillEllipse(cx, cy - 7, 4.5, 4.5, skinBase);
    fillRect(cx - 5, cy - 12, 10, 4, hairColor);
    if (/ponytail|kuncir|gadis/.test(subjectLower)) {
      fillRect(cx - 8, cy - 10, 3, 6, hairColor);
      fillRect(cx - 7, cy - 10, 2, 2, trimAccent);
    }
    if (headAccent === 'twin_ribbon_clasp') {
      fillRect(cx - 6, cy - 12, 2, 2, visorGlow);
      fillRect(cx + 4, cy - 12, 2, 2, visorGlow);
    } else if (headAccent === 'brass_hairpin') {
      fillRect(cx + 2, cy - 13, 5, 1, trimAccent);
      put(cx + 6, cy - 12, visorGlow);
    } else if (headAccent === 'crescent_circlet') {
      fillRect(cx - 3, cy - 13, 6, 1, trimAccent);
      fillRect(cx - 1, cy - 14, 2, 1, visorGlow);
    } else if (headAccent === 'shadow_hood') {
      fillRect(cx - 6, cy - 13, 12, 3, cloakTint);
    } else if (headAccent === 'ember_crest') {
      fillRect(cx - 1, cy - 15, 2, 3, visorGlow);
      put(cx, cy - 15, trimAccent);
    } else if (headAccent === 'feather_plume') {
      fillRect(cx - 6, cy - 14, 3, 3, trimAccent);
      put(cx - 7, cy - 13, visorGlow);
    }
    if (hasHornOrHelm) {
      fillRect(cx - 6, cy - 11, 2, 4, armorHighlight);
      fillRect(cx + 4, cy - 11, 2, 4, armorHighlight);
    }
    // Eyes
    put(cx - 2, cy - 7, visorGlow);
    put(cx + 2, cy - 7, visorGlow);

    // 5. Diversified Weapon / Lantern / Shield accessories driven by prompt, pose & silhouette
    const slashOffset = pose === 'attack' ? 4 : 1;
    if (catalystForm === 'swing_lantern') {
      fillRect(cx + 5, cy - 4, 2, 7, weaponColor);
      fillRect(cx + 6, cy - 6 + slashOffset, 3, 7, cloakTint);
      fillRect(cx - 8, cy + 1, 1, 3, trimAccent);
      fillRect(cx - 9, cy + 4, 3, 4, visorGlow);
    } else if (catalystForm === 'twin_orb_satellite') {
      fillRect(cx + 5, cy - 3, 2, 6, weaponColor);
      fillRect(cx - 9, cy - 6, 3, 3, visorGlow);
      fillRect(cx + 7, cy - 9, 3, 3, trimAccent);
    } else if (catalystForm === 'spear_halberd') {
      fillRect(cx + 6, cy - 11, 2, 17, weaponColor);
      fillRect(cx + 5, cy - 13, 4, 3, trimAccent);
      put(cx + 8, cy - 10, visorGlow);
    } else if (catalystForm === 'scroll_staff') {
      fillRect(cx + 6, cy - 10, 2, 16, trimAccent);
      fillRect(cx + 5, cy - 12, 4, 3, visorGlow);
      fillRect(cx - 8, cy + 2, 3, 4, trimAccent);
    } else if (catalystForm === 'hex_buckler') {
      fillRect(cx + 5, cy - 3, 2, 6, weaponColor);
      fillRect(cx - 9, cy - 2, 4, 6, trimAccent);
      fillRect(cx - 8, cy, 2, 2, visorGlow);
    } else {
      fillRect(cx + 5, cy - 4, 2, 7, weaponColor);
      fillRect(cx + 6, cy - 7 + slashOffset, 3, 8, pose === 'attack' ? visorGlow : cloakTint);
    }
    if (hasShield && catalystForm !== 'hex_buckler') {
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

  // Geometry-aware pixel form shading: infer a tiny 2D normal from the alpha mask.
  // This adds directional light and concavity darkening without random noise or extra buffers.
  if (styleId !== 'flat') {
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const pxIdx = y * size + x;
        if (opaqueMask[pxIdx] === 0) continue;
        const left = opaqueMask[pxIdx - 1]! + opaqueMask[pxIdx - size - 1]! + opaqueMask[pxIdx + size - 1]!;
        const right = opaqueMask[pxIdx + 1]! + opaqueMask[pxIdx - size + 1]! + opaqueMask[pxIdx + size + 1]!;
        const top = opaqueMask[pxIdx - size - 1]! + opaqueMask[pxIdx - size]! + opaqueMask[pxIdx - size + 1]!;
        const bottom = opaqueMask[pxIdx + size - 1]! + opaqueMask[pxIdx + size]! + opaqueMask[pxIdx + size + 1]!;
        const neighbors =
          opaqueMask[pxIdx - size - 1]! + opaqueMask[pxIdx - size]! + opaqueMask[pxIdx - size + 1]! +
          opaqueMask[pxIdx - 1]! + opaqueMask[pxIdx + 1]! +
          opaqueMask[pxIdx + size - 1]! + opaqueMask[pxIdx + size]! + opaqueMask[pxIdx + size + 1]!;
        const directional = Math.max(-1, Math.min(1, ((left - right) * -0.6 + (top - bottom) * -0.8) / 3));
        const concavity = Math.max(0, 5 - neighbors) * 0.012;
        const factor = Math.max(0.82, Math.min(1.12, 1 + directional * 0.1 - concavity));
        const colorIndex = pxIdx * 4;
        rgba[colorIndex] = clampByte(rgba[colorIndex]! * factor);
        rgba[colorIndex + 1] = clampByte(rgba[colorIndex + 1]! * factor);
        rgba[colorIndex + 2] = clampByte(rgba[colorIndex + 2]! * factor);
      }
    }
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
