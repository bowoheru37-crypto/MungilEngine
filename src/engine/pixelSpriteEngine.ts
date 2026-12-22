/**
 * Procedural Pixel + Continuous Sprite Rasterizer (Mungil Engine V10)
 * Zero-external-API deterministic procedural rasterizer uniting classical fine-art
 * construction with explicit pixel-art and continuous antialiased output modes:
 * - Andrew Loomis proportional head-unit cranium & jaw-wedge scaffold
 * - Glenn Vilppu C/S/I gesture line of action & Burne Hogarth dynamic anatomy
 * - Bridgman constructive interlocking blocks & tapered anatomical limbs
 * - Reilly rhythmic facial lines & Asaro planar head facets
 * - Notan 2-value silhouette readability validation & Golden-Ratio focal anchors
 * - Shape Language modulation (circle / square / triangle) & Line of Action Bezier gesture
 * - Scott Robertson 2-point perspective planes & Francis D.K. Ching / Vitruvian architecture
 * - James Gurney 5-Value Form Principle (highlight, local light, saturated core shadow,
 *   reflected bounce light strictly darker than local light, deep cast/crevice shadow)
 * - Crevice Ambient Occlusion (AO), organic Subsurface Scattering (SSS), directional cast shadows
 * - Snapshot-safe orphan pixel cleanup, selective/uniform outlines, Bayer 4x4 ordered dithering,
 *   morphological pixel-art AA, perceptual palette quantization, multi-frame sprite sheets,
 *   and bounded immutable-return LRU cache for mobile low-RAM devices.
 */

import { getStyleSpec } from './artStyles.ts';
import {
  buildConstructiveDrawingPlan,
  type ConstructiveDrawingPlan,
  type ShapeLanguage,
} from './constructiveDrawing.ts';
import { computeChecksum } from './bytecode.ts';
import type { HarmonicTriad, SilhouetteCraftSpec } from './conceptDiversifier.ts';
import { clampByte, parseHexRgba } from './runtime/core.ts';
import type {
  ArtStyleId,
  BrushTechniquePreset,
  CameraAnglePreset,
  CharacterAnimState,
  LightingBiasPreset,
} from './types.ts';

// ---------- Public Types ----------

export type { ShapeLanguage };
export type RGBA = [number, number, number, number];
export type LightDir = 'top' | 'top-left' | 'top-right' | 'left' | 'right' | 'bottom';
export type PixelShadingMode = '5-value' | 'pillow' | 'banded' | 'cel' | 'flat' | 'rim';
export type ShadingModel = '5-value' | 'pillow' | 'cel';
export type ConstructionStyle =
  | 'auto'
  | 'loomis'
  | 'bridgman'
  | 'reilly'
  | 'asaro'
  | 'vilppu'
  | 'hogarth'
  | 'architectural';
export type PixelOutlineMode = 'selective' | 'uniform' | 'none';

export interface RenderedPixelSprite {
  /** Actual sampling path; continuous sprites are not pixel-art upscales. */
  renderingMode: 'continuous' | 'pixel-grid';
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
    notanLightRatio: number;
    notanPassed: boolean;
  };
}

export interface RenderPixelSpriteOptions {
  renderingMode?: 'continuous' | 'pixel-grid';
  poseOverride?: CharacterAnimState;
  lowFpsMode?: boolean;
  framePhase?: number;
  size?: number;
  silhouette?: SilhouetteCraftSpec;
  harmonicTriad?: HarmonicTriad;
  lockedColorRgb?: RGBA | null;
  cameraAngle?: CameraAnglePreset;
  lightingBias?: LightingBiasPreset;
  brushTechnique?: BrushTechniquePreset;
  stylisticSalt?: number;
  constructionPlan?: ConstructiveDrawingPlan;
  lightDir?: LightDir;
  shadingMode?: PixelShadingMode;
  shadingModel?: ShadingModel;
  shapeLanguage?: ShapeLanguage;
  constructionStyle?: ConstructionStyle;
  outlineMode?: PixelOutlineMode;
  enableDither?: boolean;
  enableAA?: boolean;
  enableSilhouetteCleanup?: boolean;
  enableAmbientOcclusion?: boolean;
  enableSubsurfaceScattering?: boolean;
  enableCastShadow?: boolean;
  paletteLimit?: number; // 0 = no quantization limit
}

export interface RenderPixelSpriteSheetOptions extends Omit<RenderPixelSpriteOptions, 'framePhase'> {
  frameCount?: number;
  poses?: CharacterAnimState[];
}

export interface RenderedPixelSpriteSheet {
  width: number;
  height: number;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  poses: CharacterAnimState[];
  frames: RenderedPixelSprite[];
  rgba: Uint8ClampedArray;
  palette: string[];
  styleId: ArtStyleId;
  seed: number;
}

export interface PixelSpriteCacheStats {
  size: number;
  maxSize: number;
  hits: number;
  misses: number;
}

// ---------- Constants & Precompiled Regexes ----------

const MAX_PIXEL_SPRITE_PROMPT_CHARS = 16_384;
const MAX_SPRITE_SHEET_FRAMES = 8;
const CACHE_MAX = 64;
const CACHE_CONTINUOUS_MAX = 16;
const CACHE_LARGE_RENDER_MAX = 4;

const CLAUSE_SPLIT =
  /\s*·\s*(?:\[|Lens:|Mechanic:|Silhouette:|Biome:|Harmony:|Chemistry:|Boundaries:|Direction:)/i;

const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

const RE = {
  attack: /attack|serang|slash|slam|fierce|marah/i,
  dash: /dash|stealth|roll|cepat/i,
  jump: /jump|lompat|aerial|leap/i,
  heal: /heal|arcane|lentera/i,
  walk: /walk|jalan|patrol|ranger|volley/i,
  red: /merah|\bred\b|crimson|fire|flame/i,
  cyan: /cyan|neon|cyber|\bice\b|arcane/i,
  green: /emerald|forest|green|nature/i,
  evil: /evil|boss|corrupt|marah|fierce|demon/i,
  nonHumanSkin: /slime|shadow|ghost|corrupt|\borb\b|wisp/i,
  roundCreature: /\b(?:slime|orb|spirit|wisp|blob|jelly)\b/i,
  humanoid:
    /\b(?:pendekar|gadis|ksatria|knight|warrior|hero|mage|samurai|ronin|prajurit|human|boy|girl|ponytail|kuncir|jubah|cloak|mantle|berjubah|hunter|guardian|paladin|ranger|archer|witch|ninja|monk|pria|wanita|character)\b/i,
  bird: /\b(?:bird|eagle|owl|burung|phoenix|hawk|falcon|crow|raven|bat|dragonfly)\b/i,
  fish: /\b(?:fish|shark|ikan|whale|dolphin|jellyfish|octopus|squid|eel|ray)\b/i,
  quadruped:
    /\b(?:horse|kuda|wolf|serigala|cat|kucing|dog|anjing|lion|singa|tiger|harimau|bear|beruang|deer|rusa|cow|sapi|boar|babi|fox|rubah|rabbit|kelinci|sheep|elephant|gajah)\b/i,
  bipedNonHuman: /\b(?:goblin|orc|troll|ogre|yeti|sasquatch|golem|robot|mech|android)\b/i,
  flying: /\b(?:flying|terbang|bird|eagle|owl|burung|bat|dragon|wyvern|griffin|phoenix|fairy|pixie|angel|seraph)\b/i,
  aquatic: /\b(?:aquatic|fish|shark|ikan|whale|dolphin|jellyfish|octopus|squid|kraken|mermaid|sea serpent|laut|samudra)\b/i,
  building:
    /\b(?:house|rumah|castle|istana|tower|menara|temple|candi|hut|pondok|cabin|fortress|benteng|building|gedung|palace|bridge|jembatan)\b/i,
  prop: /\b(?:barrel|tong|chest|peti|crate|box|pot|torch|obor|lantern|lentera|sign|papan)\b/i,
  weapon: /\b(?:sword|pedang|axe|kapak|bow|panah|staff|tongkat|dagger|pisau|spear|tombak)\b/i,
  item: /\b(?:potion|ramuan|gem|permata|coin|koin|key|kunci|scroll|perkamen|ring|cincin|amulet)\b/i,
  hud: /\b(?:hud|ui|icon|button|tombol|healthbar|mana|crosshair|cursor)\b/i,
  plant: /\b(?:tree|pohon|flower|bunga|bush|semak|mushroom|jamur|vine|cactus|kaktus|plant|bonsai|fern|bamboo)\b/i,
  vehicle: /\b(?:cart|kereta|car|mobil|ship|kapal|boat|perahu|tank|chariot|motorcycle|motor|bike|bicycle|sepeda|aircraft|plane|spaceship|pesawat|vehicle)\b/i,
  furniture: /\b(?:chair|kursi|sofa|bench|bangku|table|meja|bed|kasur|shelf|rak|throne|takhta|cabinet|lemari|desk|furniture)\b/i,
  shield: /shield|tank|paladin|sentinel|guardian|zirah|armor/i,
  helm: /boss|colossus|knight|warrior|samurai|ronin|ksatria/i,
  ponytail: /ponytail|kuncir|gadis/i,
  flower: /flower|bunga|blossom|orchid|anggrek|rose|mawar/i,
  chair: /chair|kursi|sofa|bench|bangku|throne|takhta/i,
};

// ---------- Color & Lighting Utilities ----------

function luma(c: RGBA): number {
  return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
}

function scaleRgba(c: RGBA, mul: number): RGBA {
  return [clampByte(c[0] * mul), clampByte(c[1] * mul), clampByte(c[2] * mul), c[3]];
}

function mixRgba(a: RGBA, b: RGBA, t: number): RGBA {
  const k = Math.max(0, Math.min(1, t));
  return [
    clampByte(a[0] + (b[0] - a[0]) * k),
    clampByte(a[1] + (b[1] - a[1]) * k),
    clampByte(a[2] + (b[2] - a[2]) * k),
    clampByte(a[3] + (b[3] - a[3]) * k),
  ];
}

function saturateRgba(c: RGBA, factor: number): RGBA {
  const lum = luma(c);
  return [
    clampByte(lum + (c[0] - lum) * factor),
    clampByte(lum + (c[1] - lum) * factor),
    clampByte(lum + (c[2] - lum) * factor),
    c[3],
  ];
}

function hueShiftShadow(c: RGBA, shift: number): RGBA {
  return [
    clampByte(c[0] + shift * 10),
    clampByte(c[1] - Math.abs(shift) * 5),
    clampByte(c[2] - shift * 8),
    c[3],
  ];
}

/**
 * Builds a classical 5-Value Atelier Ramp (James Gurney Form Principle):
 *  - [0] Specular Highlight (warm/cool key-tinted gleam)
 *  - [1] Local Light (EXACT base color preserved so locked prompt colors remain 100% faithful)
 *  - [2] Core Shadow (terminator band — darker, richer chroma, complementary hue shift)
 *  - [3] Reflected Bounce Light (strictly darker than Local Light, subtle sky/ground bounce tint)
 *  - [4] Deep Cast Shadow / Crevice Occlusion (deep cool-shifted dark anchor)
 */
export function build5ValueRamp(
  base: RGBA,
  lightDir: LightDir = 'top-left',
  hueShift = 0.35
): [RGBA, RGBA, RGBA, RGBA, RGBA] {
  const warmKey: RGBA = hueShift >= 0 ? [255, 248, 232, base[3]] : [228, 244, 255, base[3]];
  const specular = mixRgba(hueShiftShadow(scaleRgba(base, 1.24), hueShift * 0.55), warmKey, 0.24);

  const localLight: RGBA = [base[0], base[1], base[2], base[3]];

  const coreShadow = hueShiftShadow(saturateRgba(scaleRgba(base, 0.62), 1.2), -hueShift * 1.15);

  // Reflected light receives subtle ambient bounce (warmer ground bounce when lit from top, cooler sky bounce from below)
  const bounceTint: RGBA =
    lightDir === 'bottom' ? [120, 152, 210, base[3]] : [196, 174, 154, base[3]];
  let reflected = mixRgba(scaleRgba(base, 0.72), bounceTint, 0.14);
  // Enforce James Gurney law: reflected light inside shadow MUST stay strictly darker than Local Light
  const localLum = luma(localLight);
  const reflLum = luma(reflected);
  if (localLum > 8 && reflLum > localLum * 0.82) {
    reflected = scaleRgba(reflected, (localLum * 0.8) / Math.max(1, reflLum));
  }

  const castShadow = hueShiftShadow(scaleRgba(base, 0.36), -hueShift * 1.55);

  return [specular, localLight, coreShadow, reflected, castShadow];
}

/**
 * Builds a classical pixel-art tone ramp preserving the true base color at index 1,
 * so locked prompt colors stay faithful while highlights warm up and shadows shift cool/deep.
 */
function buildToneRamp(base: RGBA, steps: number, hueShift = 0.35, lightDir: LightDir = 'top-left'): RGBA[] {
  if (steps <= 1) return [base];
  if (steps === 5) return build5ValueRamp(base, lightDir, hueShift);
  if (steps === 2) {
    return [base, hueShiftShadow(scaleRgba(base, 0.72), -hueShift)];
  }
  if (steps === 3) {
    return [
      hueShiftShadow(scaleRgba(base, 1.2), hueShift * 0.5),
      base,
      hueShiftShadow(scaleRgba(base, 0.66), -hueShift),
    ];
  }
  const ramp: RGBA[] = [
    hueShiftShadow(scaleRgba(base, 1.22), hueShift * 0.6),
    base,
  ];
  for (let i = 2; i < steps; i++) {
    const t = (i - 1) / (steps - 1);
    const darkened = scaleRgba(base, 1 - t * 0.52);
    ramp.push(hueShiftShadow(darkened, -hueShift * t * 1.4));
  }
  return ramp;
}

/**
 * Quadratic Bezier Line of Action offset along vertical spine parameter t in [0..1] (0=feet, 1=head).
 */
function spineCurveX(t: number, pose: CharacterAnimState, phase: number): number {
  const swing = (phase & 1) === 0 ? 1 : -1;
  let midCtrl = 0;
  let topEnd = 0;
  if (pose === 'attack') {
    midCtrl = 1.4;
    topEnd = 1.6;
  } else if (pose === 'dash') {
    midCtrl = 1.8;
    topEnd = 2.2;
  } else if (pose === 'jump') {
    midCtrl = -1.2;
    topEnd = 0.6;
  } else if (pose === 'walk') {
    midCtrl = 0.7 * swing;
    topEnd = 0.35 * swing;
  } else if (pose === 'heal') {
    midCtrl = -0.8;
    topEnd = -0.4;
  }
  const inv = 1 - t;
  return 2 * inv * t * midCtrl + t * t * topEnd;
}

function extractPrimarySubjectClause(prompt: string): string {
  const boundedPrompt = (typeof prompt === 'string' ? prompt : '').slice(0, MAX_PIXEL_SPRITE_PROMPT_CHARS);
  return boundedPrompt.split(CLAUSE_SPLIT)[0]?.trim() || boundedPrompt;
}

function inferPoseFromPrompt(prompt: string, override?: CharacterAnimState): CharacterAnimState {
  if (override) return override;
  const lower = extractPrimarySubjectClause(prompt).toLowerCase();
  if (RE.attack.test(lower)) return 'attack';
  if (RE.dash.test(lower)) return 'dash';
  if (RE.jump.test(lower)) return 'jump';
  if (RE.heal.test(lower)) return 'heal';
  if (RE.walk.test(lower)) return 'walk';
  return 'idle';
}

function lightVector(dir: LightDir): [number, number] {
  switch (dir) {
    case 'top': return [0, -1];
    case 'top-left': return [-1, -1];
    case 'top-right': return [1, -1];
    case 'left': return [-1, 0];
    case 'right': return [1, 0];
    case 'bottom': return [0, 1];
  }
}

function inferLightDirFromBias(bias?: LightingBiasPreset): LightDir {
  switch (bias) {
    case 'golden_rim_chiaroscuro': return 'top-right';
    case 'cool_moonlit_backlight': return 'top';
    case 'neon_cyber_keylight': return 'left';
    case 'amber_lantern_underlight': return 'bottom';
    case 'emerald_canopy_dappled':
    case 'overcast_soft_ambient':
    default:
      return 'top-left';
  }
}

function inferShadingMode(
  styleId: ArtStyleId,
  lightingBias?: LightingBiasPreset,
  brushTechnique?: BrushTechniquePreset
): PixelShadingMode {
  if (styleId === 'flat' || styleId === 'vector') return 'flat';
  if (styleId === 'realistis' || styleId === 'clay' || styleId === 'dark') return '5-value';
  if (lightingBias === 'golden_rim_chiaroscuro' || lightingBias === 'cool_moonlit_backlight') return 'rim';
  if (brushTechnique === 'faceted_lowpoly_bake') return 'cel';
  if (styleId === 'anime' || styleId === 'cyberpunk') return 'cel';
  if (styleId === 'retro' || styleId === 'isometric') return 'banded';
  return 'pillow';
}

function inferConstructionStyle(
  requested: ConstructionStyle | undefined,
  styleId: ArtStyleId,
  category: ConstructiveDrawingPlan['category'],
  plan?: ConstructiveDrawingPlan,
  promptLower?: string
): Exclude<ConstructionStyle, 'auto'> {
  if (requested && requested !== 'auto') return requested;
  if (promptLower) {
    if (/\bloomis\b/.test(promptLower)) return 'loomis';
    if (/\bvilppu\b/.test(promptLower)) return 'vilppu';
    if (/\bhogarth\b/.test(promptLower)) return 'hogarth';
    if (/\breilly\b/.test(promptLower)) return 'reilly';
    if (/\basaro\b/.test(promptLower)) return 'asaro';
    if (/\bbridgman\b/.test(promptLower)) return 'bridgman';
    if (/\b(robertson|ching|vitruvian|architectur\w*)\b/.test(promptLower)) return 'architectural';
  }
  if (category === 'building' || category === 'furniture' || category === 'vehicle') {
    return 'architectural';
  }
  if (styleId === 'anime' || styleId === 'watercolor') return 'reilly';
  if (styleId === 'realistis' || styleId === 'dark' || styleId === 'clay') return 'asaro';
  return plan?.loomisMetrics?.recommendedConstructionMode ?? 'bridgman';
}

function inferOutlineMode(styleId: ArtStyleId): PixelOutlineMode {
  if (styleId === 'flat') return 'none';
  if (styleId === 'retro') return 'uniform';
  return 'selective';
}

function inferEnableDither(styleId: ArtStyleId, brushTechnique?: BrushTechniquePreset): boolean {
  if (styleId === 'retro') return true;
  return (
    brushTechnique === 'crisp_pixel_dither' ||
    brushTechnique === 'cel_ink_halftone' ||
    brushTechnique === 'etched_crosshatch'
  );
}

function inferEnableAA(styleId: ArtStyleId, lowFpsMode?: boolean): boolean {
  if (lowFpsMode) return false;
  return styleId === 'watercolor' || styleId === 'realistis' || styleId === 'clay';
}

function inferEnableAO(styleId: ArtStyleId, shadingMode: PixelShadingMode, lowFpsMode?: boolean): boolean {
  if (lowFpsMode || styleId === 'flat' || styleId === 'vector') return false;
  return shadingMode === '5-value' || styleId === 'realistis' || styleId === 'clay' || styleId === 'dark' || styleId === 'isometric';
}

function inferEnableSSS(
  styleId: ArtStyleId,
  shadingMode: PixelShadingMode,
  isOrganic: boolean,
  lowFpsMode?: boolean
): boolean {
  if (lowFpsMode || !isOrganic || styleId === 'flat' || styleId === 'vector') return false;
  return shadingMode === '5-value' || styleId === 'realistis' || styleId === 'watercolor' || styleId === 'clay';
}

function inferEnableCastShadow(
  styleId: ArtStyleId,
  shadingMode: PixelShadingMode,
  isGrounded: boolean,
  lowFpsMode?: boolean
): boolean {
  if (lowFpsMode || !isGrounded || styleId === 'flat' || styleId === 'vector') return false;
  return shadingMode === '5-value' || styleId === 'realistis' || styleId === 'isometric';
}

// ---------- Rasterizer ----------

class Raster {
  readonly size: number;
  readonly rgba: Uint8ClampedArray;
  readonly opaque: Uint8Array;
  private readonly _w: number;
  private readonly _scale: number;
  private readonly _shearX: number;
  private readonly _continuous: boolean;

  constructor(size: number, shearX = 0, continuous = false) {
    this.size = size;
    this._w = size;
    this._scale = size / 32;
    this._shearX = shearX;
    this._continuous = continuous;
    this.rgba = new Uint8ClampedArray(size * size * 4);
    this.opaque = new Uint8Array(size * size);
  }

  private _tx(x: number, y: number): number {
    const sheared = this._shearX !== 0 ? x + (y - 16) * this._shearX : x;
    return Math.round(sheared * this._scale);
  }

  private _ty(y: number): number {
    return Math.round(y * this._scale);
  }

  private _putNative(x: number, y: number, c: RGBA) {
    if (x < 0 || x >= this._w || y < 0 || y >= this._w) return;
    const idx = y * this._w + x;
    const p = idx << 2;
    this.rgba[p] = c[0];
    this.rgba[p + 1] = c[1];
    this.rgba[p + 2] = c[2];
    this.rgba[p + 3] = c[3];
    if (c[3] > 0) this.opaque[idx] = 1;
  }

  private _blendNative(x: number, y: number, c: RGBA, coverage: number): void {
    if (coverage <= 0 || x < 0 || x >= this._w || y < 0 || y >= this._w) return;
    const p = (y * this._w + x) << 2;
    const srcA = (c[3] / 255) * Math.min(1, coverage);
    const dstA = this.rgba[p + 3]! / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return;
    for (let channel = 0; channel < 3; channel += 1) {
      const value = (c[channel] * srcA + this.rgba[p + channel]! * dstA * (1 - srcA)) / outA;
      this.rgba[p + channel] = clampByte(value);
    }
    this.rgba[p + 3] = clampByte(outA * 255);
    this.opaque[y * this._w + x] = outA > 0 ? 1 : 0;
  }

  private _smoothDisc(cx: number, cy: number, radius: number, c: RGBA): void {
    const x0 = Math.max(0, Math.floor(cx - radius - 1));
    const x1 = Math.min(this._w - 1, Math.ceil(cx + radius + 1));
    const y0 = Math.max(0, Math.floor(cy - radius - 1));
    const y1 = Math.min(this._w - 1, Math.ceil(cy + radius + 1));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        this._blendNative(x, y, c, Math.max(0, Math.min(1, radius + 0.5 - distance)));
      }
    }
  }

  put(x: number, y: number, c: RGBA) {
    const ix = this._tx(x, y);
    const iy = this._ty(y);
    if (this._continuous && this._scale > 1.05) {
      this._smoothDisc(ix + 0.5, iy + 0.5, Math.max(0.75, this._scale * 0.48), c);
      return;
    }
    if (this._scale <= 1.05) {
      this._putNative(ix, iy, c);
      return;
    }
    const span = Math.max(1, Math.round(this._scale));
    for (let dy = 0; dy < span; dy++) {
      for (let dx = 0; dx < span; dx++) {
        this._putNative(ix + dx, iy + dy, c);
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, c: RGBA) {
    let ix0 = this._tx(x0, y0);
    let iy0 = this._ty(y0);
    const ix1 = this._tx(x1, y1);
    const iy1 = this._ty(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    let guard = this._w * 4;
    while (guard-- > 0) {
      if (this._continuous && this._scale > 1.05) {
        this._smoothDisc(ix0 + 0.5, iy0 + 0.5, Math.max(0.65, this._scale * 0.24), c);
      } else {
        this._putNative(ix0, iy0, c);
      }
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = err << 1;
      if (e2 > -dy) {
        err -= dy;
        ix0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  fillRect(x0: number, y0: number, w: number, h: number, c: RGBA) {
    if (w <= 0 || h <= 0) return;
    if (this._continuous) {
      const left = (x0 + (y0 - 16) * this._shearX) * this._scale;
      const top = y0 * this._scale;
      const right = left + w * this._scale;
      const bottom = top + h * this._scale;
      for (let y = Math.max(0, Math.floor(top)); y < Math.min(this._w, Math.ceil(bottom)); y += 1) {
        const coverageY = Math.max(0, Math.min(bottom, y + 1) - Math.max(top, y));
        for (let x = Math.max(0, Math.floor(left)); x < Math.min(this._w, Math.ceil(right)); x += 1) {
          const coverageX = Math.max(0, Math.min(right, x + 1) - Math.max(left, x));
          this._blendNative(x, y, c, coverageX * coverageY);
        }
      }
      return;
    }
    const nx0 = this._tx(x0, y0);
    const ny0 = this._ty(y0);
    const nw = Math.max(1, Math.round(w * this._scale));
    const nh = Math.max(1, Math.round(h * this._scale));
    const xs = Math.max(0, nx0);
    const ys = Math.max(0, ny0);
    const xe = Math.min(this._w, nx0 + nw);
    const ye = Math.min(this._w, ny0 + nh);
    for (let y = ys; y < ye; y++) {
      for (let x = xs; x < xe; x++) {
        this._putNative(x, y, c);
      }
    }
  }

  fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGBA) {
    const ncx = this._tx(cx, cy);
    const ncy = this._ty(cy);
    const rxI = Math.max(0.5, rx * this._scale);
    const ryI = Math.max(0.5, ry * this._scale);
    const antialias = this._continuous ? 1 : 0;
    const y0 = Math.max(0, Math.floor(ncy - ryI - antialias));
    const y1 = Math.min(this._w - 1, Math.ceil(ncy + ryI + antialias));
    const x0 = Math.max(0, Math.floor(ncx - rxI - antialias));
    const x1 = Math.min(this._w - 1, Math.ceil(ncx + rxI + antialias));
    for (let y = y0; y <= y1; y++) {
      const ny = (y + 0.5 - ncy) / ryI;
      const ny2 = ny * ny;
      for (let x = x0; x <= x1; x++) {
        const nx = (x + 0.5 - ncx) / rxI;
        const radial = Math.sqrt(nx * nx + ny2);
        if (this._continuous) {
          const coverage = Math.max(0, Math.min(1, (1 - radial) * Math.min(rxI, ryI) + 0.5));
          this._blendNative(x, y, c, coverage);
        } else if (radial <= 1) {
          this._putNative(x, y, c);
        }
      }
    }
  }

  fillTriangle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, c: RGBA) {
    if (this._continuous) {
      const mapX = (x: number, y: number) => (x + (y - 16) * this._shearX) * this._scale;
      const mapY = (y: number) => y * this._scale;
      const x1 = mapX(ax, ay); const y1 = mapY(ay);
      const x2 = mapX(bx, by); const y2 = mapY(by);
      const x3 = mapX(cx, cy); const y3 = mapY(cy);
      const area = (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1);
      if (Math.abs(area) < 1e-8) return;
      const minX = Math.max(0, Math.floor(Math.min(x1, x2, x3)));
      const maxX = Math.min(this._w - 1, Math.ceil(Math.max(x1, x2, x3)));
      const minY = Math.max(0, Math.floor(Math.min(y1, y2, y3)));
      const maxY = Math.min(this._w - 1, Math.ceil(Math.max(y1, y2, y3)));
      const inside = (px: number, py: number) => {
        const e1 = (px - x1) * (y2 - y1) - (py - y1) * (x2 - x1);
        const e2 = (px - x2) * (y3 - y2) - (py - y2) * (x3 - x2);
        const e3 = (px - x3) * (y1 - y3) - (py - y3) * (x1 - x3);
        return area > 0 ? e1 <= 1e-8 && e2 <= 1e-8 && e3 <= 1e-8 : e1 >= -1e-8 && e2 >= -1e-8 && e3 >= -1e-8;
      };
      const offsets = [0.25, 0.75];
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          let hits = 0;
          for (const oy of offsets) for (const ox of offsets) if (inside(x + ox, y + oy)) hits += 1;
          if (hits) this._blendNative(x, y, c, hits / 4);
        }
      }
      return;
    }
    let x1 = this._tx(ax, ay);
    let y1 = this._ty(ay);
    let x2 = this._tx(bx, by);
    let y2 = this._ty(by);
    let x3 = this._tx(cx, cy);
    let y3 = this._ty(cy);
    if (y1 > y2) {
      [x1, x2] = [x2, x1];
      [y1, y2] = [y2, y1];
    }
    if (y1 > y3) {
      [x1, x3] = [x3, x1];
      [y1, y3] = [y3, y1];
    }
    if (y2 > y3) {
      [x2, x3] = [x3, x2];
      [y2, y3] = [y3, y2];
    }
    const total = y3 - y1;
    if (total === 0) return;
    const minY = Math.max(0, Math.floor(y1));
    const maxY = Math.min(this._w - 1, Math.ceil(y3));
    for (let y = minY; y <= maxY; y++) {
      const secondHalf = y > y2 || y2 === y1;
      const segH = secondHalf ? y3 - y2 : y2 - y1;
      if (segH === 0) continue;
      const alpha = (y - y1) / total;
      const beta = (y - (secondHalf ? y2 : y1)) / segH;
      let xa = x1 + (x3 - x1) * alpha;
      let xb = secondHalf ? x2 + (x3 - x2) * beta : x1 + (x2 - x1) * beta;
      if (xa > xb) {
        const t = xa;
        xa = xb;
        xb = t;
      }
      const xs = Math.max(0, Math.floor(xa));
      const xe = Math.min(this._w - 1, Math.ceil(xb));
      for (let x = xs; x <= xe; x++) {
        this._putNative(x, y, c);
      }
    }
  }

  private _pickTone(tNorm: number, ramp: RGBA[], x: number, y: number, dither: boolean): RGBA {
    const n = ramp.length;
    if (n <= 1) return ramp[0]!;
    const clamped = Math.max(0, Math.min(0.9999, tNorm));
    const scaled = clamped * (n - 1);
    const baseIdx = Math.floor(scaled);
    if (!dither || baseIdx >= n - 1) {
      return ramp[Math.min(n - 1, Math.round(scaled))]!;
    }
    const frac = scaled - baseIdx;
    const threshold = BAYER_4X4[((y & 3) << 2) | (x & 3)]! / 16;
    return frac > threshold ? ramp[baseIdx + 1]! : ramp[baseIdx]!;
  }

  /**
   * Bayer 4x4 ordered-dithered ellipse blending colA (center) into colB (rim).
   */
  ditherEllipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    colA: RGBA,
    colB: RGBA,
    thresholdBias = 0.5
  ) {
    const ncx = this._tx(cx, cy);
    const ncy = this._ty(cy);
    const rxI = Math.max(0.5, rx * this._scale);
    const ryI = Math.max(0.5, ry * this._scale);
    const y0 = Math.max(0, Math.floor(ncy - ryI));
    const y1 = Math.min(this._w - 1, Math.ceil(ncy + ryI));
    const x0 = Math.max(0, Math.floor(ncx - rxI));
    const x1 = Math.min(this._w - 1, Math.ceil(ncx + rxI));
    for (let y = y0; y <= y1; y++) {
      const ny = (y - ncy) / ryI;
      const ny2 = ny * ny;
      for (let x = x0; x <= x1; x++) {
        const nx = (x - ncx) / rxI;
        const r2 = nx * nx + ny2;
        if (r2 > 1) continue;
        const radial = Math.sqrt(r2);
        const bayer = BAYER_4X4[((y & 3) << 2) | (x & 3)]! / 16;
        const mixWeight = Math.max(0, Math.min(1, radial * 0.85 + (1 - thresholdBias) * 0.3));
        this._putNative(x, y, mixWeight > bayer ? colB : colA);
      }
    }
  }

  /**
   * Bridgman Constructive Anatomy tapered cylinder/trapezoid limb from (x1, y1, w1) to (x2, y2, w2)
   * with cross-contour cylindrical shading so limbs carry true 3D anatomical weight and taper.
   */
  fillTaperedLimb(
    x1: number,
    y1: number,
    w1: number,
    x2: number,
    y2: number,
    w2: number,
    ramp: RGBA[],
    dir: LightDir = 'top-left',
    mode: PixelShadingMode = '5-value',
    dither = false
  ) {
    const nx1 = this._tx(x1, y1);
    const ny1 = this._ty(y1);
    const nx2 = this._tx(x2, y2);
    const ny2 = this._ty(y2);
    const hw1 = Math.max(0.5, w1 * 0.5 * this._scale);
    const hw2 = Math.max(0.5, w2 * 0.5 * this._scale);
    const dx = nx2 - nx1;
    const dy = ny2 - ny1;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.25) return;
    const ux = dx / segLen;
    const uy = dy / segLen;
    // Perpendicular cross-contour unit vector
    const px = -uy;
    const py = ux;
    const maxHw = Math.max(hw1, hw2) + 1;
    const minX = Math.max(0, Math.floor(Math.min(nx1, nx2) - maxHw));
    const maxX = Math.min(this._w - 1, Math.ceil(Math.max(nx1, nx2) + maxHw));
    const minY = Math.max(0, Math.floor(Math.min(ny1, ny2) - maxHw));
    const maxY = Math.min(this._w - 1, Math.ceil(Math.max(ny1, ny2) + maxHw));
    const [lx, ly] = lightVector(dir);
    const lLen = Math.hypot(lx, ly) || 1;
    const nlx = lx / lLen;
    const nly = ly / lLen;

    const cSpec = ramp[0]!;
    const cLocal = ramp[Math.min(1, ramp.length - 1)]!;
    const cCore = ramp[Math.min(2, ramp.length - 1)]!;
    const cRefl = ramp[Math.min(3, ramp.length - 1)]!;
    const cDeep = ramp[Math.min(4, ramp.length - 1)]!;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const vx = x - nx1;
        const vy = y - ny1;
        const along = (vx * ux + vy * uy) / segLen;
        if (along < -0.02 || along > 1.02) continue;
        const clampedAlong = Math.max(0, Math.min(1, along));
        const halfW = hw1 + (hw2 - hw1) * clampedAlong;
        const perp = vx * px + vy * py;
        if (Math.abs(perp) > halfW) continue;

        const u = halfW > 0.01 ? perp / halfW : 0; // -1..1 across cylinder cross-section
        let col: RGBA;
        if (mode === 'flat') {
          col = cLocal;
        } else if (mode === '5-value') {
          const nz = Math.sqrt(Math.max(0, 1 - u * u));
          const cnx = px * u;
          const cny = py * u;
          const ndotl = cnx * nlx * 0.78 + cny * nly * 0.78 + nz * 0.62;
          if (ndotl > 0.82) col = cSpec;
          else if (ndotl > 0.34) col = cLocal;
          else if (ndotl > -0.05) col = cCore;
          else if (nz < 0.5) col = cRefl;
          else col = cDeep;
        } else {
          const proj = (px * nlx + py * nly) * u;
          const t = Math.max(0, Math.min(1, (1 - proj) * 0.5 + clampedAlong * 0.14));
          col =
            mode === 'cel' || mode === 'rim'
              ? t < 0.32
                ? cSpec
                : t > 0.68
                  ? cCore
                  : cLocal
              : this._pickTone(t, ramp, x, y, dither);
        }
        this._putNative(x, y, col);
      }
    }
  }

  /**
   * Bridgman / Scott Robertson 3D interlocking prism/wedge block:
   * renders a lit front face, an angled top plane, and a shaded side return plane
   * for structural weight in armor, architecture, furniture, and vehicles.
   */
  fillInterlockingBlock(
    x: number,
    y: number,
    w: number,
    h: number,
    depthX: number,
    depthY: number,
    ramp: RGBA[],
    dir: LightDir = 'top-left',
    mode: PixelShadingMode = '5-value',
    dither = false
  ) {
    if (w <= 0 || h <= 0) return;
    const topCol = ramp[0]!;
    const sideCol = ramp[Math.min(2, ramp.length - 1)]!;
    const deepCol = ramp[Math.min(4, ramp.length - 1)]!;

    // 1. Top plane bevel (projected by depthX, depthY)
    if (depthY !== 0) {
      const ty = y - Math.abs(depthY);
      this.fillTriangle(x, y, x + depthX, ty, x + w + depthX, ty, topCol);
      this.fillTriangle(x, y, x + w + depthX, ty, x + w, y, topCol);
    }

    // 2. Side return plane
    if (depthX !== 0) {
      const sideX = depthX > 0 ? x + w : x;
      const sx2 = sideX + depthX;
      const syTop = y - Math.abs(depthY);
      const planeColor = mode === '5-value' ? deepCol : sideCol;
      this.fillTriangle(sideX, y, sx2, syTop, sx2, syTop + h, planeColor);
      this.fillTriangle(sideX, y, sx2, syTop + h, sideX, y + h, sideCol);
    }

    // 3. Front primary mass
    this.shadeRect(x, y, w, h, ramp, dir, mode === 'pillow' ? 'banded' : mode, dither);
  }

  shadeEllipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    ramp: RGBA[],
    dir: LightDir = 'top-left',
    mode: PixelShadingMode = 'pillow',
    dither = false
  ) {
    if (mode === 'flat') {
      this.fillEllipse(cx, cy, rx, ry, ramp[Math.min(1, ramp.length - 1)]!);
      return;
    }
    const ncx = this._tx(cx, cy);
    const ncy = this._ty(cy);
    const rxI = Math.max(0.5, rx * this._scale);
    const ryI = Math.max(0.5, ry * this._scale);
    const y0 = Math.max(0, Math.floor(ncy - ryI));
    const y1 = Math.min(this._w - 1, Math.ceil(ncy + ryI));
    const x0 = Math.max(0, Math.floor(ncx - rxI));
    const x1 = Math.min(this._w - 1, Math.ceil(ncx + rxI));
    const [lx, ly] = lightVector(dir);
    const len = Math.hypot(lx, ly) || 1;
    const nlx = lx / len;
    const nly = ly / len;
    // 3D hemisphere key light & Blinn-Phong half-vector for classical 5-value modeling
    const l3Len = Math.hypot(nlx * 0.78, nly * 0.78, 0.62) || 1;
    const lx3 = (nlx * 0.78) / l3Len;
    const ly3 = (nly * 0.78) / l3Len;
    const lz3 = 0.62 / l3Len;
    const hLen = Math.hypot(lx3, ly3, lz3 + 1) || 1;
    const hx = lx3 / hLen;
    const hy = ly3 / hLen;
    const hz = (lz3 + 1) / hLen;

    const cSpec = ramp[0]!;
    const cLocal = ramp[Math.min(1, ramp.length - 1)]!;
    const cCore = ramp[Math.min(2, ramp.length - 1)]!;
    const cRefl = ramp[Math.min(3, ramp.length - 1)]!;
    const cDeep = ramp[Math.min(4, ramp.length - 1)]!;

    for (let y = y0; y <= y1; y++) {
      const ny = (y - ncy) / ryI;
      const ny2 = ny * ny;
      if (ny2 > 1) continue;
      for (let x = x0; x <= x1; x++) {
        const nx = (x - ncx) / rxI;
        const r2 = nx * nx + ny2;
        if (r2 > 1) continue;

        let c: RGBA;
        if (mode === '5-value') {
          const nz = Math.sqrt(Math.max(0, 1 - r2));
          const ndotl = nx * lx3 + ny * ly3 + nz * lz3;
          const ndoth = nx * hx + ny * hy + nz * hz;
          const bayer = dither ? BAYER_4X4[((y & 3) << 2) | (x & 3)]! / 16 - 0.5 : 0;
          const ndotlD = ndotl + bayer * 0.11;
          if (ndoth > 0.905 && ndotl > 0.32) {
            c = cSpec;
          } else if (ndotlD > 0.22) {
            c = cLocal;
          } else if (ndotlD > -0.18) {
            c = cCore;
          } else if (nz < 0.56) {
            c = cRefl;
          } else {
            c = cDeep;
          }
        } else if (mode === 'cel' || mode === 'rim') {
          const proj = nx * nlx + ny * nly;
          c = proj > 0.25 ? cSpec : proj < -0.25 ? cCore : cLocal;
        } else if (mode === 'banded') {
          const t = (1 - (nx * nlx + ny * nly)) * 0.5;
          c = this._pickTone(t, ramp, x, y, dither);
        } else {
          // Pillow shading: radial distance from light-biased center
          const dist = Math.hypot(nx - nlx * 0.42, ny - nly * 0.42) / 1.38;
          c = this._pickTone(dist, ramp, x, y, dither);
        }
        if (this._continuous) {
          const coverage = Math.max(0, Math.min(1, (1 - Math.sqrt(r2)) * Math.min(rxI, ryI) + 0.5));
          this._blendNative(x, y, c, coverage);
        } else {
          this._putNative(x, y, c);
        }
      }
    }
  }

  shadeRect(
    x0: number,
    y0: number,
    w: number,
    h: number,
    ramp: RGBA[],
    dir: LightDir = 'top-left',
    mode: PixelShadingMode = 'banded',
    dither = false
  ) {
    if (w <= 0 || h <= 0) return;
    if (mode === 'flat') {
      this.fillRect(x0, y0, w, h, ramp[Math.min(1, ramp.length - 1)]!);
      return;
    }
    const nx0 = this._tx(x0, y0);
    const ny0 = this._ty(y0);
    const nw = Math.max(1, Math.round(w * this._scale));
    const nh = Math.max(1, Math.round(h * this._scale));
    const xs = Math.max(0, nx0);
    const ys = Math.max(0, ny0);
    const xe = Math.min(this._w, nx0 + nw);
    const ye = Math.min(this._w, ny0 + nh);
    const [lx, ly] = lightVector(dir);
    const cSpec = ramp[0]!;
    const cLocal = ramp[Math.min(1, ramp.length - 1)]!;
    const cCore = ramp[Math.min(2, ramp.length - 1)]!;
    const cRefl = ramp[Math.min(3, ramp.length - 1)]!;
    const cDeep = ramp[Math.min(4, ramp.length - 1)]!;

    for (let y = ys; y < ye; y++) {
      const ty = nh > 1 ? (y - ny0) / (nh - 1) : 0.5;
      for (let x = xs; x < xe; x++) {
        const tx = nw > 1 ? (x - nx0) / (nw - 1) : 0.5;
        // Directional gradient in [0..1] where 0 = lit, 1 = shadowed
        const gx = lx < 0 ? tx : lx > 0 ? 1 - tx : 0.5;
        const gy = ly < 0 ? ty : ly > 0 ? 1 - ty : 0.5;
        const t = lx !== 0 && ly !== 0 ? (gx + gy) * 0.5 : lx !== 0 ? gx : gy;

        let c: RGBA;
        if (mode === '5-value') {
          const bayer = dither ? (BAYER_4X4[((y & 3) << 2) | (x & 3)]! / 16 - 0.5) * 0.09 : 0;
          const td = t + bayer;
          const isBounceRim = (lx < 0 && x === xe - 1) || (lx > 0 && x === xs) || (ly < 0 && y === ye - 1);
          if (td < 0.16) c = cSpec;
          else if (td < 0.56) c = cLocal;
          else if (td < 0.80) c = cCore;
          else if (isBounceRim && td < 0.94) c = cRefl;
          else c = cDeep;
        } else if (mode === 'cel' || mode === 'rim') {
          c = t < 0.3 ? cSpec : t > 0.68 ? cCore : cLocal;
        } else {
          c = this._pickTone(t, ramp, x, y, dither);
        }
        if (this._continuous) {
          const coverageX = Math.max(0, Math.min(nx0 + nw, x + 1) - Math.max(nx0, x));
          const coverageY = Math.max(0, Math.min(ny0 + nh, y + 1) - Math.max(ny0, y));
          this._blendNative(x, y, c, coverageX * coverageY);
        } else {
          this._putNative(x, y, c);
        }

      }
    }
  }

  /**
   * Snapshot-safe 3x3 morphological orphan-pixel cleanup.
   * Removes isolated 1px stray speckles (<= 1 opaque 8-neighbor) prior to outlining,
   * keeping silhouettes crisp while guarding minimum sprite pixel mass.
   */
  cleanSilhouette() {
    const s = this._w;
    const srcOpaque = this.opaque.slice();
    let totalOpaque = 0;
    for (let i = 0; i < srcOpaque.length; i++) {
      if (srcOpaque[i] !== 0) totalOpaque += 1;
    }
    if (totalOpaque < 24) return;

    for (let y = 0; y < s; y++) {
      const row = y * s;
      for (let x = 0; x < s; x++) {
        const p = row + x;
        if (srcOpaque[p] === 0) continue;
        let neighbors = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= s) continue;
          const nRow = ny * s;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= s) continue;
            if (srcOpaque[nRow + nx] !== 0) neighbors += 1;
          }
        }
        if (neighbors <= 1 && totalOpaque > 24) {
          const i = p << 2;
          this.rgba[i] = 0;
          this.rgba[i + 1] = 0;
          this.rgba[i + 2] = 0;
          this.rgba[i + 3] = 0;
          this.opaque[p] = 0;
          totalOpaque -= 1;
        }
      }
    }
  }

  /**
   * Snapshot-safe Ambient Occlusion (AO) pass for crevices, concave pockets, and overlapping form seams.
   * Darkens contact seams toward deep cool-umber occlusion strictly inside existing opaque pixels.
   */
  applyAmbientOcclusion(strength = 0.28) {
    if (strength <= 0) return;
    const s = this._w;
    const srcRgba = this.rgba.slice();
    const srcOpaque = this.opaque;

    for (let y = 1; y < s - 1; y++) {
      const row = y * s;
      for (let x = 1; x < s - 1; x++) {
        const p = row + x;
        if (srcOpaque[p] === 0) continue;

        let opaqueCardinals = 0;
        let opaqueDiags = 0;
        if (srcOpaque[p - s] !== 0) opaqueCardinals += 1;
        if (srcOpaque[p + s] !== 0) opaqueCardinals += 1;
        if (srcOpaque[p - 1] !== 0) opaqueCardinals += 1;
        if (srcOpaque[p + 1] !== 0) opaqueCardinals += 1;
        if (srcOpaque[p - s - 1] !== 0) opaqueDiags += 1;
        if (srcOpaque[p - s + 1] !== 0) opaqueDiags += 1;
        if (srcOpaque[p + s - 1] !== 0) opaqueDiags += 1;
        if (srcOpaque[p + s + 1] !== 0) opaqueDiags += 1;

        const i = p << 2;
        const rC = srcRgba[i]!;
        const gC = srcRgba[i + 1]!;
        const bC = srcRgba[i + 2]!;
        const lumC = 0.299 * rC + 0.587 * gC + 0.114 * bC;

        let occ = 0;
        // Concave silhouette pocket (surrounded by 4 cardinals but missing a diagonal corner)
        if (opaqueCardinals === 4 && opaqueDiags < 4) {
          occ = Math.max(occ, (4 - opaqueDiags) * 0.24);
        }
        // Internal form seam: upper neighbor is noticeably darker (eave/chin/collar overhang)
        const iUp = (p - s) << 2;
        if (srcOpaque[p - s] !== 0) {
          const lumUp = 0.299 * srcRgba[iUp]! + 0.587 * srcRgba[iUp + 1]! + 0.114 * srcRgba[iUp + 2]!;
          const colorJump =
            Math.abs(rC - srcRgba[iUp]!) +
            Math.abs(gC - srcRgba[iUp + 1]!) +
            Math.abs(bC - srcRgba[iUp + 2]!);
          if (colorJump > 95 && lumUp <= lumC + 12) {
            occ = Math.max(occ, 0.34);
          }
        }

        if (occ > 0) {
          const k = Math.min(0.45, occ * strength * 1.4);
          this.rgba[i] = clampByte(rC * (1 - k * 1.05));
          this.rgba[i + 1] = clampByte(gC * (1 - k * 1.02));
          this.rgba[i + 2] = clampByte(bC * (1 - k * 0.88));
        }
      }
    }
  }

  /**
   * Snapshot-safe Subsurface Scattering (SSS) pass for organic subjects (skin, ears, petals, foliage).
   * Adds warm translucent crimson/amber scatter along thin terminator/silhouette edges.
   */
  applySubsurfaceScattering(dir: LightDir = 'top-left', intensity = 0.24) {
    if (intensity <= 0) return;
    const s = this._w;
    const srcRgba = this.rgba.slice();
    const srcOpaque = this.opaque;
    const [lx, ly] = lightVector(dir);
    const sssWarm: RGBA = [236, 78, 52, 255];

    for (let y = 1; y < s - 1; y++) {
      const row = y * s;
      for (let x = 1; x < s - 1; x++) {
        const p = row + x;
        if (srcOpaque[p] === 0) continue;

        // Thin organic edge: adjacent to transparency OR near terminator
        const nearEdge =
          srcOpaque[p - s] === 0 ||
          srcOpaque[p + s] === 0 ||
          srcOpaque[p - 1] === 0 ||
          srcOpaque[p + 1] === 0;
        if (!nearEdge) continue;

        const i = p << 2;
        const cur: RGBA = [srcRgba[i]!, srcRgba[i + 1]!, srcRgba[i + 2]!, 255];
        const lum = luma(cur);
        // Apply primarily to mid-tone and shadow-edge organic tissue (skip pure dark eyes/outlines & blown-out highlights)
        if (lum < 34 || lum > 224) continue;

        // Stronger scatter when edge faces slightly across/opposite the key light (backlit translucent ear/petal)
        const exposedOppX = lx !== 0 && srcOpaque[p - lx] === 0;
        const exposedOppY = ly !== 0 && srcOpaque[p - ly * s] === 0;
        const factor = intensity * (exposedOppX || exposedOppY ? 0.92 : 0.48);
        const mixed = mixRgba(cur, sssWarm, factor);
        this.rgba[i] = mixed[0];
        this.rgba[i + 1] = mixed[1];
        this.rgba[i + 2] = mixed[2];
      }
    }
  }

  /**
   * Projects a grounded elliptical cast contact shadow below the lowest opaque pixels,
   * shifted away from lightDir and rendered strictly onto transparent floor pixels.
   */
  applyCastGroundShadow(dir: LightDir = 'top-left', shadowColor: RGBA = [12, 16, 28, 138]) {
    const s = this._w;
    let minX = s;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < s; y++) {
      const row = y * s;
      for (let x = 0; x < s; x++) {
        if (this.opaque[row + x] !== 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxY < 0 || maxX <= minX) return;

    const [lx] = lightVector(dir);
    const footCenterX = (minX + maxX) * 0.5 - lx * Math.max(1, Math.round(this._scale * 1.2));
    const footY = Math.min(s - 1, maxY);
    const rx = Math.max(2.5, (maxX - minX) * 0.42);
    const ry = Math.max(1.2, Math.min(3.2, this._scale * 1.9));

    const y0 = Math.max(0, Math.floor(footY - ry * 0.5));
    const y1 = Math.min(s - 1, Math.ceil(footY + ry));
    const x0 = Math.max(0, Math.floor(footCenterX - rx));
    const x1 = Math.min(s - 1, Math.ceil(footCenterX + rx));

    for (let y = y0; y <= y1; y++) {
      const ny = (y - footY) / ry;
      const ny2 = ny * ny;
      for (let x = x0; x <= x1; x++) {
        const p = y * s + x;
        if (this.opaque[p] !== 0) continue;
        const nx = (x - footCenterX) / rx;
        const r2 = nx * nx + ny2;
        if (r2 > 1) continue;
        const falloff = 1 - Math.sqrt(r2);
        const alpha = clampByte(shadowColor[3] * (0.45 + falloff * 0.72));
        if (alpha < 24) continue;
        const i = p << 2;
        this.rgba[i] = shadowColor[0];
        this.rgba[i + 1] = shadowColor[1];
        this.rgba[i + 2] = shadowColor[2];
        this.rgba[i + 3] = alpha;
        this.opaque[p] = 1;
      }
    }
  }

  /**
   * Applies subtle deterministic painter/gouache grain strictly inside existing opaque pixels.
   */
  applySurfaceGrain(variance: number, seed: number) {
    if (variance <= 0) return;
    let s = (seed ^ 0x9e3779b9) >>> 0;
    const d = this.rgba;
    for (let p = 0; p < this.opaque.length; p++) {
      if (this.opaque[p] === 0) continue;
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const n = ((s >>> 24) / 255 - 0.5) * variance;
      const i = p << 2;
      d[i] = clampByte(d[i]! + n);
      d[i + 1] = clampByte(d[i + 1]! + n);
      d[i + 2] = clampByte(d[i + 2]! + n);
    }
  }

  /**
   * Directional 1px rim light placed on body silhouette pixels opposite the key light.
   * Uses an immutable opaque snapshot so rim pixels never cascade.
   */
  rimLight(color: RGBA, dir: LightDir = 'top-left', intensity = 0.55) {
    const s = this._w;
    const srcOpaque = this.opaque.slice();
    const [lx, ly] = lightVector(dir);
    // Rim sits opposite key light
    const rx = -lx;
    const ry = -ly;
    const rim: RGBA = [
      clampByte(color[0] + (255 - color[0]) * intensity),
      clampByte(color[1] + (255 - color[1]) * intensity),
      clampByte(color[2] + (255 - color[2]) * intensity),
      255,
    ];

    for (let y = 0; y < s; y++) {
      const row = y * s;
      for (let x = 0; x < s; x++) {
        const p = row + x;
        if (srcOpaque[p] === 0) continue;
        const exposedX = rx !== 0 && (x + rx < 0 || x + rx >= s || srcOpaque[p + rx] === 0);
        const exposedY = ry !== 0 && (y + ry < 0 || y + ry >= s || srcOpaque[p + ry * s] === 0);
        if (exposedX || exposedY) {
          const i = p << 2;
          const cur: RGBA = [this.rgba[i]!, this.rgba[i + 1]!, this.rgba[i + 2]!, 255];
          const blended = mixRgba(cur, rim, 0.72);
          this.rgba[i] = blended[0];
          this.rgba[i + 1] = blended[1];
          this.rgba[i + 2] = blended[2];
          this.rgba[i + 3] = 255;
        }
      }
    }
  }

  /**
   * Morphological pixel-art anti-aliasing on interior diagonal corners & jagged 90-degree inner steps.
   * Preserves crisp outer silhouette and transparent pixels.
   */
  applyPixelAA() {
    const s = this._w;
    const srcRgba = this.rgba.slice();
    const srcOpaque = this.opaque;
    for (let y = 1; y < s - 1; y++) {
      const row = y * s;
      for (let x = 1; x < s - 1; x++) {
        const p = row + x;
        if (srcOpaque[p] === 0) continue;
        const opU = srcOpaque[p - s] !== 0;
        const opD = srcOpaque[p + s] !== 0;
        const opL = srcOpaque[p - 1] !== 0;
        const opR = srcOpaque[p + 1] !== 0;
        const i = p << 2;
        const iU = (p - s) << 2;
        const iD = (p + s) << 2;
        const iL = (p - 1) << 2;
        const iR = (p + 1) << 2;

        if (!opU || !opD || !opL || !opR) {
          // Sub-pixel silhouette corner softening on 90-degree staircase outer tips (strictly inside opaque pixels)
          const cardCount = (opU ? 1 : 0) + (opD ? 1 : 0) + (opL ? 1 : 0) + (opR ? 1 : 0);
          if (cardCount === 2 && ((opU && opL) || (opU && opR) || (opD && opL) || (opD && opR))) {
            const aIdx = opU ? iU : iD;
            const bIdx = opL ? iL : iR;
            this.rgba[i] = clampByte(srcRgba[i]! * 0.64 + (srcRgba[aIdx]! + srcRgba[bIdx]!) * 0.18);
            this.rgba[i + 1] = clampByte(srcRgba[i + 1]! * 0.64 + (srcRgba[aIdx + 1]! + srcRgba[bIdx + 1]!) * 0.18);
            this.rgba[i + 2] = clampByte(srcRgba[i + 2]! * 0.64 + (srcRgba[aIdx + 2]! + srcRgba[bIdx + 2]!) * 0.18);
          }
          continue;
        }
        const same = (a: number, b: number) =>
          srcRgba[a] === srcRgba[b] &&
          srcRgba[a + 1] === srcRgba[b + 1] &&
          srcRgba[a + 2] === srcRgba[b + 2];

        let neighborIdx = -1;
        if (same(iU, iL) && !same(i, iU) && !same(iD, iR)) neighborIdx = iU;
        else if (same(iU, iR) && !same(i, iU) && !same(iD, iL)) neighborIdx = iU;
        else if (same(iD, iL) && !same(i, iD) && !same(iU, iR)) neighborIdx = iD;
        else if (same(iD, iR) && !same(i, iD) && !same(iU, iL)) neighborIdx = iD;

        if (neighborIdx >= 0) {
          this.rgba[i] = clampByte(srcRgba[i]! * 0.72 + srcRgba[neighborIdx]! * 0.28);
          this.rgba[i + 1] = clampByte(srcRgba[i + 1]! * 0.72 + srcRgba[neighborIdx + 1]! * 0.28);
          this.rgba[i + 2] = clampByte(srcRgba[i + 2]! * 0.72 + srcRgba[neighborIdx + 2]! * 0.28);
        }
      }
    }
  }

  /**
   * Snapshot-safe 1px selective outline (true pixel-art sel-out):
   * deep dark outline on shadow side, neighbor-tinted dark outline on light-facing side.
   */
  selectiveOutline(color: RGBA, dir: LightDir = 'top-left') {
    const s = this._w;
    const srcOpaque = this.opaque.slice();
    const srcRgba = this.rgba.slice();
    const [lx, ly] = lightVector(dir);

    for (let y = 0; y < s; y++) {
      const row = y * s;
      for (let x = 0; x < s; x++) {
        const p = row + x;
        if (srcOpaque[p] !== 0) continue;
        const up = y > 0 && srcOpaque[p - s] !== 0;
        const dn = y < s - 1 && srcOpaque[p + s] !== 0;
        const lf = x > 0 && srcOpaque[p - 1] !== 0;
        const rt = x < s - 1 && srcOpaque[p + 1] !== 0;
        if (!up && !dn && !lf && !rt) continue;

        // If the sprite body sits toward the light vector from this outline pixel, this pixel is on the shadow side.
        const bodyFromLight =
          (ly < 0 && up) || (ly > 0 && dn) || (lx < 0 && lf) || (lx > 0 && rt);

        let col: RGBA = color;
        if (!bodyFromLight) {
          const nIdx = up ? p - s : dn ? p + s : lf ? p - 1 : p + 1;
          const ni = nIdx << 2;
          const neighbor: RGBA = [srcRgba[ni]!, srcRgba[ni + 1]!, srcRgba[ni + 2]!, 255];
          col = mixRgba(color, neighbor, 0.34);
        }

        const i = p << 2;
        this.rgba[i] = col[0];
        this.rgba[i + 1] = col[1];
        this.rgba[i + 2] = col[2];
        this.rgba[i + 3] = 255;
        this.opaque[p] = 1;
      }
    }
  }

  /**
   * Snapshot-safe 1px uniform dark pixel outline around all opaque regions.
   */
  uniformOutline(color: RGBA) {
    const s = this._w;
    const srcOpaque = this.opaque.slice();
    for (let y = 0; y < s; y++) {
      const row = y * s;
      for (let x = 0; x < s; x++) {
        const p = row + x;
        if (srcOpaque[p] !== 0) continue;
        const hasNeighbor =
          (y > 0 && srcOpaque[p - s] !== 0) ||
          (y < s - 1 && srcOpaque[p + s] !== 0) ||
          (x > 0 && srcOpaque[p - 1] !== 0) ||
          (x < s - 1 && srcOpaque[p + 1] !== 0);
        if (!hasNeighbor) continue;
        const i = p << 2;
        this.rgba[i] = color[0];
        this.rgba[i + 1] = color[1];
        this.rgba[i + 2] = color[2];
        this.rgba[i + 3] = color[3];
        this.opaque[p] = 1;
      }
    }
  }

  validate() {
    const tones = new Set<number>();
    let opaquePixels = 0;
    let minLuma = 255;
    let maxLuma = 0;
    const d = this.rgba;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3]! > 0) {
        opaquePixels += 1;
        tones.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
        const luma = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
        if (luma < minLuma) minLuma = luma;
        if (luma > maxLuma) maxLuma = luma;
      }
    }
    let lightPixels = 0;
    if (opaquePixels > 0) {
      const midLuma = (minLuma + maxLuma) * 0.5;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3]! > 0) {
          const luma = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
          if (luma >= midLuma) lightPixels += 1;
        }
      }
    }
    const notanLightRatio = opaquePixels > 0 ? Number((lightPixels / opaquePixels).toFixed(3)) : 0;
    const notanPassed = opaquePixels > 0 && notanLightRatio >= 0.12 && notanLightRatio <= 0.88;
    return {
      toneCount: tones.size,
      opaquePixels,
      passed: opaquePixels > 0 && tones.size >= 3,
      notanLightRatio,
      notanPassed,
    };
  }
}

// ---------- Perceptual Palette Quantization ----------

function quantizePalette(rgba: Uint8ClampedArray, limit: number): void {
  const maxColors = Math.floor(limit);
  if (!Number.isFinite(maxColors) || maxColors < 1) return;

  const counts = new Map<number, number>();
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    const key = (rgba[i]! << 16) | (rgba[i + 1]! << 8) | rgba[i + 2]!;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (counts.size <= maxColors) return;

  const keep = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxColors)
    .map((entry) => entry[0]);
  if (keep.length === 0) return;

  const keepSet = new Set(keep);
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    const r = rgba[i]!;
    const g = rgba[i + 1]!;
    const b = rgba[i + 2]!;
    const key = (r << 16) | (g << 8) | b;
    if (keepSet.has(key)) continue;

    let best = keep[0]!;
    let bestDist = Infinity;
    for (const candidate of keep) {
      const dr = r - ((candidate >> 16) & 255);
      const dg = g - ((candidate >> 8) & 255);
      const db = b - (candidate & 255);
      // Redmean-lite perceptual distance
      const dist = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }
    rgba[i] = (best >> 16) & 255;
    rgba[i + 1] = (best >> 8) & 255;
    rgba[i + 2] = best & 255;
  }
}

// ---------- Bounded LRU Cache ----------

const spriteCache = new Map<string, RenderedPixelSprite>();
let cacheHits = 0;
let cacheMisses = 0;

function cloneSprite(sprite: RenderedPixelSprite): RenderedPixelSprite {
  return {
    ...sprite,
    rgba: new Uint8ClampedArray(sprite.rgba),
    palette: [...sprite.palette],
    validation: { ...sprite.validation },
  };
}

function buildCacheKey(
  seed: number,
  safePrompt: string,
  styleId: ArtStyleId,
  size: number,
  opts: RenderPixelSpriteOptions
): string {
  const promptHash = computeChecksum(safePrompt);
  const sil = opts.silhouette
    ? `${opts.silhouette.mantleCut}:${opts.silhouette.catalystForm}:${opts.silhouette.headAccent}`
    : '';
  const triad = opts.harmonicTriad
    ? `${opts.harmonicTriad.trimRgb.join(',')}/${opts.harmonicTriad.glowRgb.join(',')}`
    : '';
  const locked = opts.lockedColorRgb ? opts.lockedColorRgb.join(',') : '';
  const planKey = opts.constructionPlan
    ? `${opts.constructionPlan.category}:${opts.constructionPlan.seed}`
    : '';
  return [
    seed,
    promptHash,
    styleId,
    size,
    opts.poseOverride ?? '',
    opts.lowFpsMode ? '1' : '0',
    opts.framePhase ?? 0,
    sil,
    triad,
    locked,
    opts.cameraAngle ?? '',
    opts.lightingBias ?? '',
    opts.brushTechnique ?? '',
    opts.stylisticSalt ?? 0,
    planKey,
    opts.lightDir ?? '',
    opts.shadingMode ?? '',
    opts.shadingModel ?? '',
    opts.shapeLanguage ?? '',
    opts.constructionStyle ?? '',
    opts.outlineMode ?? '',
    opts.enableDither === undefined ? '' : opts.enableDither ? '1' : '0',
    opts.enableAA === undefined ? '' : opts.enableAA ? '1' : '0',
    opts.enableSilhouetteCleanup === undefined ? '' : opts.enableSilhouetteCleanup ? '1' : '0',
    opts.enableAmbientOcclusion === undefined ? '' : opts.enableAmbientOcclusion ? '1' : '0',
    opts.enableSubsurfaceScattering === undefined ? '' : opts.enableSubsurfaceScattering ? '1' : '0',
    opts.enableCastShadow === undefined ? '' : opts.enableCastShadow ? '1' : '0',
    opts.paletteLimit ?? 0,
    opts.renderingMode ?? '',
  ].join('|');
}

export function clearPixelSpriteCache(): void {
  spriteCache.clear();
  cacheHits = 0;
  cacheMisses = 0;
}

export function getPixelSpriteCacheStats(): PixelSpriteCacheStats {
  return {
    size: spriteCache.size,
    maxSize: CACHE_MAX,
    hits: cacheHits,
    misses: cacheMisses,
  };
}

// ---------- Main Entry Points ----------

export function renderPixelSpriteFromPrompt(
  seed: number,
  prompt: string,
  styleId: ArtStyleId,
  opts: RenderPixelSpriteOptions = {}
): RenderedPixelSprite {
  const safePrompt = (typeof prompt === 'string' ? prompt : '').slice(0, MAX_PIXEL_SPRITE_PROMPT_CHARS);
  const renderingMode = opts.renderingMode ?? (styleId === 'pixel' || styleId === 'retro' || styleId === 'raycast' ? 'pixel-grid' : 'continuous');
  const size = Math.max(24, Math.min(512, Math.floor(opts.size ?? (renderingMode === 'pixel-grid' ? 32 : 256))));
  const key = buildCacheKey(seed, safePrompt, styleId, size, opts);
  const cached = spriteCache.get(key);
  if (cached) {
    spriteCache.delete(key);
    spriteCache.set(key, cached);
    cacheHits += 1;
    return cloneSprite(cached);
  }
  cacheMisses += 1;

  const spec = getStyleSpec(styleId);
  const pose = inferPoseFromPrompt(safePrompt, opts.poseOverride);
  const subject = extractPrimarySubjectClause(safePrompt).toLowerCase();
  const lower = safePrompt.toLowerCase();
  const plan = opts.constructionPlan ?? buildConstructiveDrawingPlan(subject, seed);
  const cat = plan.category;
  const shapeVar = plan.seed % 4;
  const salt = Number.isSafeInteger(opts.stylisticSalt) ? (opts.stylisticSalt! >>> 0) : 0;

  const rawPhase = (opts.framePhase ?? 0) & 3;
  const phase = opts.lowFpsMode ? (rawPhase & 2) : rawPhase;
  const lightDir: LightDir = opts.lightDir ?? inferLightDirFromBias(opts.lightingBias);
  const shadingMode: PixelShadingMode =
    opts.shadingMode ??
    opts.shadingModel ??
    inferShadingMode(styleId, opts.lightingBias, opts.brushTechnique);
  const shapeLanguage: ShapeLanguage = opts.shapeLanguage ?? plan.shapeLanguage;
  const constructionStyle = inferConstructionStyle(opts.constructionStyle, styleId, cat, plan, lower);
  const outlineMode: PixelOutlineMode = opts.outlineMode ?? inferOutlineMode(styleId);
  const enableDither = opts.enableDither ?? (renderingMode === 'pixel-grid' ? inferEnableDither(styleId, opts.brushTechnique) : false);
  const enableAA = opts.enableAA ?? inferEnableAA(styleId, opts.lowFpsMode);
  const enableSilhouetteCleanup = opts.enableSilhouetteCleanup ?? (styleId !== 'flat');

  // Category classification (priority-safe, zero collisions)
  const isBipedMonster = RE.bipedNonHuman.test(subject) && !/\bhumanoid\b/i.test(subject);
  const isHumanoidSubject =
    !isBipedMonster && (cat === 'humanoid' || RE.humanoid.test(subject));
  const isRoundCreature = !isHumanoidSubject && !isBipedMonster && RE.roundCreature.test(subject);
  const isHudSubject = !isHumanoidSubject && !isBipedMonster && !isRoundCreature && RE.hud.test(subject);
  const isItemSubject =
    !isHumanoidSubject && !isBipedMonster && !isRoundCreature && !isHudSubject && (RE.item.test(subject) || RE.weapon.test(subject));
  const isFlyingSubject = !isHumanoidSubject && !isBipedMonster && (RE.flying.test(subject) || RE.bird.test(subject));
  const isAquaticSubject = !isHumanoidSubject && !isBipedMonster && (RE.aquatic.test(subject) || RE.fish.test(subject));

  const isOrganic =
    isHumanoidSubject ||
    isRoundCreature ||
    (isBipedMonster && !/\b(?:robot|mech|android)\b/i.test(subject)) ||
    cat === 'animal' ||
    cat === 'creature' ||
    cat === 'plant' ||
    RE.quadruped.test(subject) ||
    RE.plant.test(subject);
  const isGrounded = !isHudSubject && !isItemSubject && !isFlyingSubject && !isAquaticSubject;

  const enableAO = opts.enableAmbientOcclusion ?? inferEnableAO(styleId, shadingMode, opts.lowFpsMode);
  const enableSSS =
    opts.enableSubsurfaceScattering ?? inferEnableSSS(styleId, shadingMode, isOrganic, opts.lowFpsMode);
  const enableCastShadow =
    opts.enableCastShadow ?? inferEnableCastShadow(styleId, shadingMode, isGrounded, opts.lowFpsMode);

  const hashHex = computeChecksum(
    `${seed}:${safePrompt}:${styleId}:${pose}:${phase}:` +
      `${opts.cameraAngle ?? ''}:${opts.lightingBias ?? ''}:${opts.brushTechnique ?? ''}:` +
      `${lightDir}:${shadingMode}:${shapeLanguage}:${constructionStyle}:${outlineMode}:${salt}`
  );
  const hashInt = parseInt(hashHex, 16) >>> 0;

  // Camera angle & pose animation transforms
  const shearX = opts.cameraAngle === 'dutch_action_tilt' ? 0.1 : 0;
  const camYOffset =
    opts.cameraAngle === 'low_angle_dramatic'
      ? -1
      : opts.cameraAngle === 'high_three_quarter'
        ? 1
        : 0;
  const camXOffset =
    opts.cameraAngle === 'over_shoulder_dynamic'
      ? 1
      : opts.cameraAngle === 'wide_establishing'
        ? -1
        : 0;
  const camStretch =
    opts.cameraAngle === 'low_angle_dramatic'
      ? 1.08
      : opts.cameraAngle === 'high_three_quarter'
        ? 0.92
        : 1.0;

  const r = new Raster(size, shearX, renderingMode === 'continuous');

  const bobY = pose === 'jump' ? -2 : pose === 'dash' ? 1 : (phase & 1) === 1 ? -1 : 0;
  const leanX = pose === 'attack' ? 2 : pose === 'dash' ? 3 : 0;
  const squash = (pose === 'jump' && phase === 2 ? 0.9 : 1.0) / camStretch;
  const stretch = (pose === 'jump' && phase === 0 ? 1.1 : 1.0) * camStretch;

  // Palette anchors (never override locked prompt colors)
  const outline: RGBA = [10, 14, 24, 255];
  const baseBody = parseHexRgba(spec.palette[4 + (hashInt % 4)] ?? '#f59e0b');
  const cloakTint: RGBA = opts.lockedColorRgb
    ? opts.lockedColorRgb
    : RE.red.test(lower)
      ? [220, 48, 62, 255]
      : RE.cyan.test(lower)
        ? [34, 211, 238, 255]
        : RE.green.test(lower)
          ? [16, 185, 129, 255]
          : parseHexRgba(spec.palette[6] ?? '#fbbf24');
  const trimAccent: RGBA = opts.harmonicTriad?.trimRgb ?? scaleRgba(baseBody, 1.25);
  const armorHi = scaleRgba(baseBody, 1.25);
  const skinBase: RGBA = RE.nonHumanSkin.test(subject)
    ? parseHexRgba(spec.palette[7] ?? '#6366f1')
    : [242, 206, 178, 255];
  const visorGlow: RGBA = RE.evil.test(subject)
    ? [244, 63, 94, 255]
    : opts.harmonicTriad?.glowRgb ?? parseHexRgba(spec.palette[8] ?? '#38bdf8');
  const hairColor = parseHexRgba(spec.palette[2 + ((hashInt >> 3) % 3)] ?? '#334155');
  const weaponColor: RGBA = [248, 250, 252, 255];

  // Hue-shifted classical tone ramps calibrated by lighting bias & 5-value mode
  const rampHueShift =
    opts.lightingBias === 'amber_lantern_underlight' || opts.lightingBias === 'golden_rim_chiaroscuro'
      ? 0.45
      : opts.lightingBias === 'cool_moonlit_backlight' || opts.lightingBias === 'neon_cyber_keylight'
        ? -0.35
        : 0.3;
  const rampSteps = shadingMode === '5-value' ? 5 : 4;
  const skinSteps = shadingMode === '5-value' ? 5 : 3;
  const bodyRamp = buildToneRamp(baseBody, rampSteps, rampHueShift, lightDir);
  const cloakRamp = buildToneRamp(cloakTint, rampSteps, rampHueShift, lightDir);
  const skinRamp = buildToneRamp(skinBase, skinSteps, rampHueShift * 0.6, lightDir);

  // Integer-aligned center in 32x32 design space
  const cx = 16 + Math.round(leanX * 0.5) + camXOffset;
  const cy = 16 + bobY + camYOffset;

  // ---------- Category Dispatch ----------
  if (isHumanoidSubject) {
    drawHumanoid(
      r,
      cx,
      cy,
      subject,
      pose,
      phase,
      bodyRamp,
      cloakRamp,
      skinRamp,
      hairColor,
      visorGlow,
      trimAccent,
      weaponColor,
      opts.silhouette,
      lightDir,
      shadingMode,
      shapeLanguage,
      constructionStyle,
      enableDither,
      squash,
      stretch,
      plan.loomisMetrics,
      styleId
    );
  } else if (isBipedMonster) {
    drawBipedMonster(
      r,
      cx,
      cy,
      subject,
      shapeVar,
      pose,
      phase,
      bodyRamp,
      skinRamp,
      visorGlow,
      trimAccent,
      lightDir,
      shadingMode,
      shapeLanguage,
      constructionStyle,
      enableDither,
      squash,
      stretch
    );
  } else if (isRoundCreature) {
    drawRoundCreature(
      r,
      cx,
      cy,
      shapeVar,
      bodyRamp,
      visorGlow,
      trimAccent,
      lightDir,
      shadingMode,
      shapeLanguage,
      enableDither,
      squash
    );
  } else if (cat === 'animal' || RE.quadruped.test(subject)) {
    if (RE.bird.test(subject)) {
      drawFlyingCreature(
        r,
        cx,
        cy,
        subject,
        bodyRamp,
        hairColor,
        visorGlow,
        trimAccent,
        lightDir,
        shadingMode,
        enableDither,
        phase
      );
    } else if (RE.fish.test(subject)) {
      drawAquaticCreature(
        r,
        cx,
        cy,
        subject,
        shapeVar,
        bodyRamp,
        visorGlow,
        trimAccent,
        lightDir,
        shadingMode,
        enableDither,
        phase
      );
    } else {
      drawQuadruped(
        r,
        cx,
        cy,
        subject,
        shapeVar,
        bodyRamp,
        skinRamp,
        hairColor,
        visorGlow,
        trimAccent,
        lightDir,
        shadingMode,
        shapeLanguage,
        enableDither,
        squash,
        stretch
      );
    }
  } else if (isFlyingSubject) {
    drawFlyingCreature(
      r,
      cx,
      cy,
      subject,
      bodyRamp,
      hairColor,
      visorGlow,
      trimAccent,
      lightDir,
      shadingMode,
      enableDither,
      phase
    );
  } else if (isAquaticSubject) {
    drawAquaticCreature(
      r,
      cx,
      cy,
      subject,
      shapeVar,
      bodyRamp,
      visorGlow,
      trimAccent,
      lightDir,
      shadingMode,
      enableDither,
      phase
    );
  } else if (cat === 'creature') {
    drawFantasyCreature(
      r,
      cx,
      cy,
      shapeVar,
      bodyRamp,
      hairColor,
      visorGlow,
      trimAccent,
      lightDir,
      shadingMode,
      shapeLanguage,
      enableDither
    );
  } else if (cat === 'plant' || RE.plant.test(subject)) {
    drawPlant(
      r,
      cx,
      cy,
      subject,
      shapeVar,
      bodyRamp,
      visorGlow,
      trimAccent,
      lightDir,
      shadingMode,
      enableDither
    );
  } else if (cat === 'building' || RE.building.test(subject)) {
    drawBuilding(
      r,
      cx,
      cy,
      shapeVar,
      bodyRamp,
      hairColor,
      visorGlow,
      trimAccent,
      weaponColor,
      lightDir,
      shadingMode,
      constructionStyle,
      enableDither
    );
  } else if (cat === 'furniture' || RE.furniture.test(subject)) {
    drawFurniture(
      r,
      cx,
      cy,
      subject,
      shapeVar,
      bodyRamp,
      lightDir,
      shadingMode,
      constructionStyle,
      enableDither
    );
  } else if (cat === 'vehicle' || RE.vehicle.test(subject)) {
    drawVehicle(
      r,
      cx,
      cy,
      shapeVar,
      bodyRamp,
      visorGlow,
      outline,
      weaponColor,
      lightDir,
      shadingMode,
      constructionStyle,
      enableDither
    );
  } else if (isHudSubject) {
    drawHUD(r, cx, cy, subject, bodyRamp, visorGlow, outline);
  } else if (isItemSubject) {
    drawItem(
      r,
      cx,
      cy,
      subject,
      bodyRamp,
      visorGlow,
      trimAccent,
      weaponColor,
      lightDir,
      shadingMode,
      enableDither
    );
  } else if (RE.prop.test(subject)) {
    drawProp(
      r,
      cx,
      cy,
      subject,
      bodyRamp,
      visorGlow,
      trimAccent,
      lightDir,
      shadingMode,
      constructionStyle,
      enableDither
    );
  } else if (cat === 'object') {
    drawGenericObject(
      r,
      cx,
      cy,
      shapeVar,
      bodyRamp,
      visorGlow,
      trimAccent,
      lightDir,
      shadingMode,
      enableDither
    );
  } else {
    drawHumanoid(
      r,
      cx,
      cy,
      subject,
      pose,
      phase,
      bodyRamp,
      cloakRamp,
      skinRamp,
      hairColor,
      visorGlow,
      trimAccent,
      weaponColor,
      opts.silhouette,
      lightDir,
      shadingMode,
      shapeLanguage,
      constructionStyle,
      enableDither,
      squash,
      stretch,
      plan.loomisMetrics,
      styleId
    );
  }

  // Deterministic seed/prompt/context signature accents
  for (let i = 0; i < 4; i++) {
    const bit = (hashInt >> (i * 4)) & 0xf;
    r.put(
      cx - 3 + (bit % 7),
      cy + 2 + ((bit >> 2) % 3),
      (i & 1) === 0 ? armorHi : cloakTint
    );
  }

  // Brush surface grain for painterly / gouache styles
  if (
    !opts.lowFpsMode &&
    (opts.brushTechnique === 'painterly_impasto' ||
      opts.brushTechnique === 'gouache_wash_grain' ||
      styleId === 'watercolor')
  ) {
    r.applySurfaceGrain(opts.brushTechnique === 'painterly_impasto' ? 14 : 9, hashInt);
  }

  // Classical atelier optics: crevice Ambient Occlusion & organic Subsurface Scattering
  if (enableAO) {
    r.applyAmbientOcclusion(shadingMode === '5-value' ? 0.3 : 0.22);
  }
  if (enableSSS) {
    r.applySubsurfaceScattering(lightDir, shadingMode === '5-value' ? 0.26 : 0.18);
  }

  // Snapshot-safe orphan pixel cleanup prior to AA & outline
  if (enableSilhouetteCleanup) {
    r.cleanSilhouette();
  }

  // Morphological pixel-art AA pass (before rim & outline so silhouette stays razor sharp)
  if (enableAA && renderingMode === 'pixel-grid') {
    r.applyPixelAA();
  }

  // Directional rim light on inner body edges before outer outline
  if (shadingMode === 'rim') {
    r.rimLight(visorGlow, lightDir, 0.55);
  }

  // Snapshot-safe 1px outline pass (omitted for flat minimalist style unless explicitly requested)
  const effectiveOutlineMode = opts.outlineMode ?? (renderingMode === 'continuous' || styleId === 'flat' ? 'none' : outlineMode);
  if (effectiveOutlineMode === 'selective') {
    r.selectiveOutline(outline, lightDir);
  } else if (effectiveOutlineMode === 'uniform') {
    r.uniformOutline(outline);
  }

  // Grounded directional cast contact shadow (applied after outline so floor shadow stays soft)
  if (enableCastShadow) {
    r.applyCastGroundShadow(lightDir, [outline[0], outline[1], outline[2], 138]);
  }

  // Optional perceptual palette quantization
  if (opts.paletteLimit && opts.paletteLimit > 0) {
    quantizePalette(r.rgba, opts.paletteLimit);
  }

  const validation = r.validate();
  const result: RenderedPixelSprite = {
    renderingMode,
    width: size,
    height: size,
    rgba: r.rgba,
    palette: [...spec.palette],
    pose,
    styleId,
    seed,
    validation,
  };

  spriteCache.set(key, result);
  const cacheLimit = size > 256 ? CACHE_LARGE_RENDER_MAX : renderingMode === 'continuous' ? CACHE_CONTINUOUS_MAX : CACHE_MAX;
  while (spriteCache.size > cacheLimit) {
    const oldest = spriteCache.keys().next().value;
    if (oldest === undefined) break;
    spriteCache.delete(oldest);
  }

  return cloneSprite(result);
}

/**
 * Generates a deterministic horizontal sprite sheet (1..8 frames) by composing
 * `renderPixelSpriteFromPrompt` across frame phases or explicit pose lists.
 */
export function renderPixelSpriteSheetFromPrompt(
  seed: number,
  prompt: string,
  styleId: ArtStyleId,
  opts: RenderPixelSpriteSheetOptions = {}
): RenderedPixelSpriteSheet {
  const { frameCount: requestedCount, poses: explicitPoses, ...baseOpts } = opts;
  const defaultCount = opts.lowFpsMode ? 2 : 4;
  const frameCount = Math.max(
    1,
    Math.min(
      MAX_SPRITE_SHEET_FRAMES,
      explicitPoses && explicitPoses.length > 0
        ? explicitPoses.length
        : Math.floor(requestedCount ?? defaultCount)
    )
  );

  const frames: RenderedPixelSprite[] = [];
  const poses: CharacterAnimState[] = [];
  for (let f = 0; f < frameCount; f++) {
    const poseOverride = explicitPoses?.[f] ?? baseOpts.poseOverride;
    const framePhase = opts.lowFpsMode ? (f % 2) * 2 : f & 3;
    const sprite = renderPixelSpriteFromPrompt(seed, prompt, styleId, {
      ...baseOpts,
      poseOverride,
      framePhase,
    });
    frames.push(sprite);
    poses.push(sprite.pose);
  }

  const frameWidth = frames[0]!.width;
  const frameHeight = frames[0]!.height;
  const sheetWidth = frameWidth * frameCount;
  const rgba = new Uint8ClampedArray(sheetWidth * frameHeight * 4);

  for (let f = 0; f < frameCount; f++) {
    const src = frames[f]!.rgba;
    const xOffset = f * frameWidth;
    for (let y = 0; y < frameHeight; y++) {
      const srcRowStart = y * frameWidth * 4;
      const dstRowStart = (y * sheetWidth + xOffset) * 4;
      rgba.set(src.subarray(srcRowStart, srcRowStart + frameWidth * 4), dstRowStart);
    }
  }

  return {
    width: sheetWidth,
    height: frameHeight,
    frameWidth,
    frameHeight,
    frameCount,
    poses,
    frames,
    rgba,
    palette: [...frames[0]!.palette],
    styleId,
    seed,
  };
}

// ---------- Category Drawing Routines (Classical Atelier & Architectural V9) ----------

/**
 * Reilly rhythmic facial lines (brow -> cheekbone -> jaw arc) & Asaro planar head facets
 * overlaid delicately onto the Loomis cranial sphere so stylized and realistic portraits
 * gain sculptural depth while keeping eyes and silhouette crisp.
 */
function applyFacialPlanes(
  r: Raster,
  hx: number,
  hy: number,
  skinRamp: RGBA[],
  construction: Exclude<ConstructionStyle, 'auto'>,
  shapeLang: ShapeLanguage,
  loomisMetrics?: ConstructiveDrawingPlan['loomisMetrics']
) {
  const hi = skinRamp[0]!;
  const core = skinRamp[Math.min(2, skinRamp.length - 1)]!;
  const deep = skinRamp[Math.min(4, skinRamp.length - 1)]!;
  const yawShift = loomisMetrics ? Math.max(-1, Math.min(1, Math.round(loomisMetrics.cranialYawDeg / 22))) : 0;
  if (construction === 'loomis') {
    // Loomis ball-and-plane: temple side-plane bevels, subtle brow/centerline cross-guide, balanced thirds
    r.line(hx - 4, hy - 2, hx - 4, hy + 1, core);
    r.line(hx + 4, hy - 2, hx + 4, hy + 1, core);
    r.line(hx - 3, hy - 1, hx + 3, hy - 1, hi);
    r.line(hx + yawShift, hy - 3, hx + yawShift, hy + 2, hi);
    r.put(hx + yawShift, hy + 3, core);
  } else if (construction === 'vilppu') {
    // Vilppu sweeping C/S gesture flow across brow, nose bridge and lower face
    const curveDir = loomisMetrics?.lineOfActionKind === 'C' ? -1 : 1;
    r.line(hx - 3, hy - 2, hx + 2 * curveDir, hy - 2, hi);
    r.put(hx + curveDir, hy - 1, hi);
    r.put(hx + yawShift, hy, hi);
    r.put(hx - curveDir, hy + 1, core);
    r.line(hx - 2, hy + 2, hx + 2, hy + 2, core);
  } else if (construction === 'hogarth') {
    // Hogarth dramatic sculptural planes: bold brow overhang, heavy zygomatic wedge, deep jaw undercut
    r.line(hx - 3, hy - 2, hx + 3, hy - 2, deep);
    r.line(hx - 2, hy - 3, hx + 2, hy - 3, hi);
    r.fillRect(hx - 3, hy, 2, 2, hi);
    r.fillRect(hx + 2, hy, 2, 2, core);
    r.line(hx - 2, hy + 3, hx + 2, hy + 3, deep);
  } else if (construction === 'reilly') {
    // Rhythmic brow ridge & cheekbone highlight sweeping toward delicate tapered chin
    r.line(hx - 3, hy - 2, hx + 3, hy - 2, hi);
    r.put(hx - 2, hy + 1, hi);
    r.put(hx + 2, hy + 1, hi);
    r.line(hx - 1, hy + 3, hx + 1, hy + 3, core);
  } else if (construction === 'asaro') {
    // Planar brow overhang shadow, bright nasal bridge, side-plane cheek shadow, angular jaw wedge
    r.line(hx - 3, hy - 2, hx + 3, hy - 2, core);
    r.line(hx, hy - 1, hx, hy + 1, hi);
    r.fillRect(hx + 2, hy - 1, 2, 3, core);
    r.line(hx - 2, hy + 3, hx + 2, hy + 3, deep);
  } else if (construction === 'bridgman') {
    // Cranial box bevel & zygomatic cheekbone shelf
    r.line(hx - 3, hy - 3, hx + 2, hy - 3, hi);
    r.put(hx - 3, hy + 1, core);
    r.put(hx + 3, hy + 1, core);
  }
  if (shapeLang === 'square') {
    // Sturdy heroic jawline
    r.fillRect(hx - 3, hy + 2, 7, 2, skinRamp[Math.min(1, skinRamp.length - 1)]!);
  } else if (shapeLang === 'triangle') {
    // Sharp tapered chin wedge
    r.fillTriangle(hx - 3, hy + 1, hx + 3, hy + 1, hx, hy + 5, skinRamp[Math.min(1, skinRamp.length - 1)]!);
  }
}

function drawHumanoid(
  r: Raster,
  cx: number,
  cy: number,
  subject: string,
  pose: CharacterAnimState,
  phase: number,
  bodyRamp: RGBA[],
  cloakRamp: RGBA[],
  skinRamp: RGBA[],
  hair: RGBA,
  glow: RGBA,
  trim: RGBA,
  weapon: RGBA,
  sil: SilhouetteCraftSpec | undefined,
  lightDir: LightDir,
  shading: PixelShadingMode,
  shapeLang: ShapeLanguage,
  construction: Exclude<ConstructionStyle, 'auto'>,
  dither: boolean,
  squash: number,
  stretch: number,
  loomisMetrics?: ConstructiveDrawingPlan['loomisMetrics'],
  styleId: ArtStyleId = 'pixel'
) {
  const femininePresentation = /\b(?:girl|woman|female|gadis|wanita|perempuan|feminine)\b/i.test(subject);
  const masculinePresentation = /\b(?:man|boy|male|pria|lelaki|laki[- ]laki|masculine)\b/i.test(subject);
  const petiteBuild = /\b(?:petite|short|small[- ]framed|mungil|pendek|kecil)\b/i.test(subject);
  const tallBuild = /\b(?:tall|long[- ]legged|tinggi|jangkung)\b/i.test(subject);
  const slenderBuild = /\b(?:slender|slim|lean|ramping|langsing)\b/i.test(subject);
  const muscularBuild = /\b(?:muscular|bodybuilder|brawny|berotot|kekar)\b/i.test(subject);
  const heavyBuild = /\b(?:heavyset|stocky|large[- ]bodied|gemuk|besar)\b/i.test(subject);
  const dressClothing = /\b(?:dress|gown|skirt|gaun|rok|kimono)\b/i.test(subject);
  const robeClothing = /\b(?:robe|tunic|jubah|kimono)\b/i.test(subject);
  const armorClothing = /\b(?:armor|armour|plate|cuirass|zirah|baju besi)\b/i.test(subject);
  const coatClothing = /\b(?:coat|jacket|mantle|overcoat|jaket|mantel)\b/i.test(subject);
  const animeForm = styleId === 'anime';
  const realisticForm = styleId === 'realistis';
  const clayForm = styleId === 'clay';
  const formScale = petiteBuild ? 0.88 : tallBuild ? 1.12 : 1;
  const shoulderScale = muscularBuild ? 1.24 : slenderBuild || femininePresentation ? 0.88 : masculinePresentation ? 1.12 : 1;
  const hipScale = femininePresentation || dressClothing ? 1.18 : muscularBuild ? 0.94 : heavyBuild ? 1.12 : 1;
  const torsoScale = heavyBuild ? 1.18 : slenderBuild ? 0.86 : muscularBuild ? 1.12 : 1;
  const mantleCut = sil?.mantleCut ?? 'layered_cape';
  const catalyst = sil?.catalystForm ?? 'crescent_blade';
  const headAccent = sil?.headAccent ?? 'twin_ribbon_clasp';
  const lx = Math.max(0, pose === 'attack' ? 2 : pose === 'dash' ? 3 : 0);
  const rectShading: PixelShadingMode = shading === 'pillow' ? 'banded' : shading;

  // Contrapposto offset derived from Loomis/Vilppu ribcage & pelvis counter-tilt (bounded +-1px at 32x32)
  const contrappostoChest = loomisMetrics
    ? Math.max(-1, Math.min(1, Math.round(loomisMetrics.ribcageTiltDeg / 8)))
    : 0;
  const contrappostoPelvis = loomisMetrics
    ? Math.max(-1, Math.min(1, Math.round(loomisMetrics.pelvisCounterTiltDeg / 8)))
    : 0;
  const gestureBoost = construction === 'vilppu' ? contrappostoChest : 0;

  // Quadratic Bezier Line of Action along spine (0=pelvis, 0.65=chest, 1.0=head)
  const pelvisX = cx + Math.round(spineCurveX(0.25, pose, phase)) + (construction === 'vilppu' || construction === 'loomis' ? contrappostoPelvis : 0);
  const chestX = cx + Math.round(spineCurveX(0.65, pose, phase)) + gestureBoost;
  const headX = cx + Math.round(spineCurveX(1.0, pose, phase)) + (construction === 'loomis' ? Math.max(-1, Math.min(1, Math.round((loomisMetrics?.cranialYawDeg ?? 0) / 28))) : 0);
  const rampSteps = shading === '5-value' ? 5 : 3;

  // 1. Mantle / Cloak silhouette (preserving exact locked cloakRamp[1] mass)
  const mx = chestX - 6 - lx;
  if (mantleCut === 'split_tail') {
    r.shadeRect(mx, cy - 2, 12, 9, cloakRamp, lightDir, rectShading, dither);
    r.fillRect(mx - 2, cy + 6, 4, 5, cloakRamp[1]!);
    r.fillRect(mx + 9, cy + 6, 4, 5, cloakRamp[2]!);
  } else if (mantleCut === 'asymmetric_shoulder') {
    r.shadeRect(mx - 1, cy - 3, 7, 12, cloakRamp, lightDir, rectShading, dither);
    r.fillRect(mx - 2, cy - 3, 5, 4, trim);
    r.fillRect(chestX, cy - 1, 5, 8, cloakRamp[1]!);
  } else if (mantleCut === 'high_collar_scarf') {
    r.shadeRect(mx, cy - 4, 12, 4, cloakRamp, lightDir, rectShading, dither);
    r.fillRect(mx - 3, cy - 1, 4, 6, trim);
    r.shadeRect(mx + 1, cy, 10, 9, cloakRamp, lightDir, rectShading, dither);
  } else if (mantleCut === 'sash_ribbon') {
    r.shadeRect(mx, cy - 2, 12, 10, cloakRamp, lightDir, rectShading, dither);
    r.fillRect(chestX - 7, cy + 4, 14, 2, trim);
    r.fillRect(chestX - 9, cy + 6, 3, 6, trim);
  } else if (mantleCut === 'plated_coat') {
    r.shadeRect(mx, cy - 2, 12, 12, cloakRamp, lightDir, rectShading, dither);
    r.fillRect(chestX - 6, cy - 1, 2, 10, trim);
    r.fillRect(chestX + 4, cy - 1, 2, 10, trim);
  } else {
    const mantleWidth = Math.max(8, Math.round(12 * (dressClothing || robeClothing ? 1.28 : formScale)));
    r.shadeRect(mx - Math.floor((mantleWidth - 12) / 2), cy - 2, mantleWidth, dressClothing || robeClothing ? 14 : 11, cloakRamp, lightDir, rectShading, dither);
    r.fillRect(mx - 1, cy + 5, 4, 4, cloakRamp[Math.min(3, cloakRamp.length - 1)]!);
  }
  if (dressClothing || robeClothing) {
    r.fillTriangle(pelvisX - 4, cy + 4, pelvisX + 4, cy + 4, pelvisX + Math.round(7 * hipScale), cy + 14, cloakRamp[1]!);
    r.fillTriangle(pelvisX - 4, cy + 4, pelvisX + Math.round(7 * hipScale), cy + 14, pelvisX - Math.round(7 * hipScale), cy + 14, cloakRamp[2]!);
  } else if (armorClothing) {
    r.fillRect(chestX - 6, cy - 2, 3, 5, trim);
    r.fillRect(chestX + 3, cy - 2, 3, 5, trim);
    r.fillRect(pelvisX - 4, cy + 5, 8, 2, bodyRamp[0]!);
  } else if (coatClothing) {
    r.fillRect(chestX - 5, cy - 1, 2, 9, trim);
    r.fillRect(chestX + 3, cy - 1, 2, 9, trim);
  }

  // 2. Bridgman Tapered Cylindrical Legs & Dynamic Stride
  const stride = pose === 'walk' || pose === 'dash' ? 2 : 0;
  const legH = Math.max(4, Math.round(6 * stretch * formScale));
  const thighW = (shapeLang === 'square' ? 3.4 : shapeLang === 'circle' ? 3.2 : 2.8) * (heavyBuild ? 1.2 : slenderBuild ? 0.84 : 1);
  const ankleW = shapeLang === 'square' ? 2.6 : 1.9;
  r.fillTaperedLimb(
    pelvisX - 2.5,
    cy + 6,
    thighW,
    pelvisX - 3 - stride,
    cy + 6 + legH,
    ankleW,
    bodyRamp,
    lightDir,
    shading,
    dither
  );
  r.fillTaperedLimb(
    pelvisX + 2.5,
    cy + 6,
    thighW,
    pelvisX + 3 + stride,
    cy + 6 + legH,
    ankleW,
    bodyRamp,
    lightDir,
    shading,
    dither
  );

  // 3. Bridgman Interlocking Ribcage + Pelvis + Loomis/Hogarth/Shape Language Torso
  const torsoRx = (shapeLang === 'circle' ? 5.6 : shapeLang === 'square' ? 5.2 : 4.8) * shoulderScale * torsoScale * (animeForm ? 0.92 : realisticForm ? 1.08 : clayForm ? 1.12 : 1);
  const torsoRy = Math.max(3.5, 4.5 * squash * torsoScale);
  if (construction === 'hogarth') {
    // Dynamic Hogarth pectoral wedge + sculpted torque overhang
    r.fillTriangle(chestX - 7, cy - 2, chestX + 7, cy - 2, pelvisX, cy + 6, bodyRamp[1]!);
    r.shadeEllipse(chestX, cy, torsoRx + 0.6, torsoRy * 0.78, bodyRamp, lightDir, shading, dither);
    r.fillRect(chestX - 7, cy - 3, 4, 3, trim);
    r.fillRect(chestX + 4, cy - 3, 4, 3, trim);
  } else if (construction === 'loomis') {
    // Clean Loomis oval ribcage + proportional shoulder-to-pelvis balance
    const loomisScale = loomisMetrics ? Math.max(0.95, Math.min(1.18, loomisMetrics.shoulderToPelvisRatio / 1.25)) : 1;
    r.shadeEllipse(chestX, cy + 1, torsoRx * loomisScale, torsoRy * 0.96, bodyRamp, lightDir, shading, dither);
    r.fillRect(chestX - 5, cy - 2, 10, 2, trim);
  } else if (shapeLang === 'square' || construction === 'bridgman') {
    r.fillInterlockingBlock(
      chestX - 5,
      cy - 2,
      10,
      Math.max(5, Math.round(7 * squash)),
      1,
      1,
      bodyRamp,
      lightDir,
      shading,
      dither
    );
    // Broad interlocking shoulder blocks
    r.shadeRect(chestX - 7, cy - 2, 3, 3, buildToneRamp(trim, rampSteps, 0.3, lightDir), lightDir, rectShading, dither);
    r.shadeRect(chestX + 4, cy - 2, 3, 3, buildToneRamp(trim, rampSteps, 0.3, lightDir), lightDir, rectShading, dither);
  } else if (shapeLang === 'triangle') {
    // Dynamic heroic/aggressive V-tapered chest wedge + angular shoulder spikes
    r.fillTriangle(chestX - 6, cy - 2, chestX + 6, cy - 2, pelvisX, cy + 6, bodyRamp[1]!);
    r.shadeEllipse(chestX, cy + 1, torsoRx, torsoRy * 0.85, bodyRamp, lightDir, shading, dither);
    r.fillTriangle(chestX - 6, cy - 2, chestX - 9, cy - 4, chestX - 4, cy + 1, trim);
    r.fillTriangle(chestX + 6, cy - 2, chestX + 9, cy - 4, chestX + 4, cy + 1, trim);
  } else {
    // Friendly organic rounded silhouette
    r.shadeEllipse(chestX, cy + 2, torsoRx, torsoRy, bodyRamp, lightDir, shading, dither);
  }
  r.fillRect(chestX - 1, cy, 2, 3, glow);
  r.fillRect(pelvisX - 4, cy + 5, 8, 1, trim);

  // 4. Head (Loomis cranium + Vilppu/Hogarth/Reilly/Asaro/Bridgman planes + hair + diversified head accent)
  const headStyleScale = animeForm ? 1.24 : realisticForm ? 0.9 : clayForm ? 1.12 : 1;
  const headRx = (shapeLang === 'circle' ? 4.9 : shapeLang === 'triangle' ? 4.2 : 4.6) * headStyleScale;
  const headRy = (shapeLang === 'circle' ? 4.6 : 4.5) * headStyleScale;
  r.shadeEllipse(headX, cy - 7, headRx, headRy, skinRamp, lightDir, shading, dither);
  applyFacialPlanes(r, headX, cy - 7, skinRamp, construction, shapeLang, loomisMetrics);
  r.shadeRect(
    headX - 5,
    cy - 12,
    10,
    4,
    buildToneRamp(hair, rampSteps, 0.3, lightDir),
    lightDir,
    rectShading,
    dither
  );
  if (RE.ponytail.test(subject)) {
    r.fillTaperedLimb(headX - 6, cy - 10, 3, headX - 8, cy - 4, 1.8, buildToneRamp(hair, rampSteps, 0.3, lightDir), lightDir, shading, dither);
    r.fillRect(headX - 7, cy - 10, 2, 2, trim);
  }
  switch (headAccent) {
    case 'twin_ribbon_clasp':
      r.fillRect(headX - 6, cy - 12, 2, 2, glow);
      r.fillRect(headX + 4, cy - 12, 2, 2, glow);
      break;
    case 'brass_hairpin':
      r.fillRect(headX + 2, cy - 13, 5, 1, trim);
      r.put(headX + 6, cy - 12, glow);
      break;
    case 'crescent_circlet':
      r.fillRect(headX - 3, cy - 13, 6, 1, trim);
      r.fillRect(headX - 1, cy - 14, 2, 1, glow);
      break;
    case 'shadow_hood':
      r.fillRect(headX - 6, cy - 13, 12, 3, cloakRamp[1]!);
      break;
    case 'ember_crest':
      r.fillRect(headX - 1, cy - 15, 2, 3, glow);
      r.put(headX, cy - 15, trim);
      break;
    case 'feather_plume':
      r.fillRect(headX - 6, cy - 14, 3, 3, trim);
      r.put(headX - 7, cy - 13, glow);
      break;
  }
  if (RE.helm.test(subject)) {
    r.fillRect(headX - 6, cy - 11, 2, 4, bodyRamp[0]!);
    r.fillRect(headX + 4, cy - 11, 2, 4, bodyRamp[0]!);
  }
  if (animeForm) {
    r.fillRect(headX - 3, cy - 7, 2, 1, glow);
    r.fillRect(headX + 2, cy - 7, 2, 1, glow);
    r.fillTriangle(headX - 5, cy - 10, headX - 2, cy - 14, headX + 1, cy - 10, hair);
    r.fillTriangle(headX + 1, cy - 10, headX + 4, cy - 14, headX + 6, cy - 10, hair);
  } else if (realisticForm) {
    r.put(headX - 2, cy - 7, skinRamp[Math.min(2, skinRamp.length - 1)]!);
    r.put(headX + 2, cy - 7, skinRamp[Math.min(2, skinRamp.length - 1)]!);
    r.fillRect(headX - 3, cy - 9, 2, 1, glow);
    r.fillRect(headX + 2, cy - 9, 2, 1, glow);
  } else {
    r.put(headX - 2, cy - 7, glow);
    r.put(headX + 2, cy - 7, glow);
  }

  // 5. Catalyst / Weapon / Shield
  const slashOffset = pose === 'attack' ? 4 : 1;
  switch (catalyst) {
    case 'swing_lantern':
      r.fillRect(chestX + 5, cy - 4, 2, 7, weapon);
      r.shadeEllipse(chestX + 7, cy - 2 + slashOffset, 2, 3, buildToneRamp(glow, rampSteps, 0.3, lightDir), lightDir, shading, dither);
      r.fillRect(chestX - 8, cy + 1, 1, 3, trim);
      r.fillRect(chestX - 9, cy + 4, 3, 4, glow);
      break;
    case 'twin_orb_satellite':
      r.fillRect(chestX + 5, cy - 3, 2, 6, weapon);
      r.shadeEllipse(chestX - 8, cy - 5, 2, 2, buildToneRamp(glow, rampSteps, 0.3, lightDir), lightDir, shading, dither);
      r.shadeEllipse(chestX + 8, cy - 8, 2, 2, buildToneRamp(trim, rampSteps, 0.3, lightDir), lightDir, shading, dither);
      break;
    case 'spear_halberd':
      r.fillRect(chestX + 6, cy - 11, 2, 17, weapon);
      r.fillRect(chestX + 5, cy - 13, 4, 3, trim);
      r.put(chestX + 8, cy - 10, glow);
      break;
    case 'scroll_staff':
      r.fillRect(chestX + 6, cy - 10, 2, 16, trim);
      r.fillRect(chestX + 5, cy - 12, 4, 3, glow);
      r.fillRect(chestX - 8, cy + 2, 3, 4, trim);
      break;
    case 'hex_buckler':
      r.fillRect(chestX + 5, cy - 3, 2, 6, weapon);
      r.shadeRect(chestX - 9, cy - 2, 4, 6, buildToneRamp(trim, rampSteps, 0.3, lightDir), lightDir, rectShading, dither);
      r.fillRect(chestX - 8, cy, 2, 2, glow);
      break;
    default:
      r.fillRect(chestX + 5, cy - 4, 2, 7, weapon);
      r.fillRect(chestX + 6, cy - 7 + slashOffset, 3, 8, pose === 'attack' ? glow : cloakRamp[1]!);
      break;
  }
  if (RE.shield.test(subject) && catalyst !== 'hex_buckler') {
    r.shadeRect(chestX - 8, cy - 2, 3, 7, buildToneRamp(bodyRamp[0]!, rampSteps, 0.3, lightDir), lightDir, rectShading, dither);
    r.fillRect(chestX - 7, cy, 1, 3, glow);
  }
}

function drawBipedMonster(
  r: Raster,
  cx: number,
  cy: number,
  subject: string,
  shapeVar: number,
  pose: CharacterAnimState,
  phase: number,
  bodyRamp: RGBA[],
  skinRamp: RGBA[],
  glow: RGBA,
  trim: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  shapeLang: ShapeLanguage,
  construction: Exclude<ConstructionStyle, 'auto'>,
  dither: boolean,
  squash: number,
  stretch: number
) {
  const isMech = /\b(?:robot|mech|android)\b/i.test(subject);
  const rectShading: PixelShadingMode = shading === 'pillow' ? 'banded' : shading;
  const stride = pose === 'walk' || pose === 'dash' ? 2 : 0;
  const chestX = cx + Math.round(spineCurveX(0.6, pose, phase));
  const rampSteps = shading === '5-value' ? 5 : 3;

  // Heavy Bridgman / Robertson shoulders & torso
  if (isMech || construction === 'architectural') {
    r.fillInterlockingBlock(chestX - 7, cy - 4, 14, Math.round(10 * squash), 2, 1, bodyRamp, lightDir, shading, dither);
    r.fillInterlockingBlock(chestX - 10, cy - 5, 4, 6, -1, 1, buildToneRamp(trim, rampSteps, 0.3, lightDir), lightDir, shading, dither);
    r.fillInterlockingBlock(chestX + 6, cy - 5, 4, 6, 1, 1, buildToneRamp(trim, rampSteps, 0.3, lightDir), lightDir, shading, dither);
    // Visor head
    r.fillInterlockingBlock(chestX - 4, cy - 11, 8, 6, 1, 1, buildToneRamp(bodyRamp[0]!, rampSteps, 0.3, lightDir), lightDir, shading, dither);
    r.fillRect(chestX - 3, cy - 9, 6, 2, glow);
    // Antenna
    r.fillRect(chestX + 3, cy - 14, 1, 3, trim);
  } else {
    // Organic brute (goblin/orc/troll/golem) modulated by shape language
    const rx = (shapeLang === 'circle' ? 8 : 7) + (shapeVar & 1);
    r.shadeEllipse(chestX, cy + 1, rx, Math.round(6 * squash), bodyRamp, lightDir, shading, dither);
    if (shapeLang === 'triangle') {
      r.fillTriangle(chestX - 8, cy - 2, chestX - 11, cy - 6, chestX - 4, cy - 3, trim);
      r.fillTriangle(chestX + 8, cy - 2, chestX + 11, cy - 6, chestX + 4, cy - 3, trim);
    }
    r.shadeEllipse(chestX, cy - 7, 5, 4, skinRamp, lightDir, shading, dither);
    // Pointed ears / tusks
    r.fillTriangle(chestX - 5, cy - 8, chestX - 9, cy - 10, chestX - 5, cy - 6, skinRamp[1]!);
    r.fillTriangle(chestX + 5, cy - 8, chestX + 9, cy - 10, chestX + 5, cy - 6, skinRamp[1]!);
    r.put(chestX - 2, cy - 8, glow);
    r.put(chestX + 2, cy - 8, glow);
    r.put(chestX - 2, cy - 4, trim);
    r.put(chestX + 2, cy - 4, trim);
  }

  // Bridgman tapered muscular arms & sturdy pillar legs
  r.fillTaperedLimb(chestX - 8.5, cy - 1, 3.6, chestX - 9.5, cy + 7, 2.6, bodyRamp, lightDir, shading, dither);
  r.fillTaperedLimb(chestX + 8.5, cy - 1, 3.6, chestX + 9.5, cy + 7, 2.6, bodyRamp, lightDir, shading, dither);
  const legH = Math.max(4, Math.round(6 * stretch));
  r.fillTaperedLimb(cx - 3.5, cy + 6, 4.2, cx - 3.5 - stride, cy + 6 + legH, 3.2, bodyRamp, 'top', rectShading, dither);
  r.fillTaperedLimb(cx + 3.5, cy + 6, 4.2, cx + 3.5 + stride, cy + 6 + legH, 3.2, bodyRamp, 'top', rectShading, dither);
  r.fillRect(chestX - 2, cy, 4, 2, glow);
}

function drawRoundCreature(
  r: Raster,
  cx: number,
  cy: number,
  shapeVar: number,
  bodyRamp: RGBA[],
  glow: RGBA,
  trim: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  shapeLang: ShapeLanguage,
  dither: boolean,
  squash: number
) {
  const rx = (shapeLang === 'circle' ? 9 : shapeLang === 'triangle' ? 7 : 8) + (shapeVar & 1);
  const ry = Math.max(5, Math.round((7 + ((shapeVar >> 1) & 1)) * squash));
  r.shadeEllipse(cx, cy + 2, rx, ry, bodyRamp, lightDir, shading, dither);
  if (shapeLang === 'triangle') {
    r.fillTriangle(cx - 5, cy - 2, cx, cy - 9, cx + 5, cy - 2, bodyRamp[0]!);
  } else if (shapeLang === 'square') {
    r.shadeRect(cx - 6, cy + 2, 12, 5, bodyRamp, lightDir, shading === 'pillow' ? 'banded' : shading, dither);
  }
  r.shadeEllipse(cx - 2, cy, 4, 2.5, buildToneRamp(bodyRamp[0]!, 2), lightDir, shading, dither);
  r.fillRect(cx - 5, cy + 5, 10, 2, bodyRamp[Math.min(3, bodyRamp.length - 1)]!);
  // Expressive eyes + floating spark
  r.put(cx - 3, cy + 1, glow);
  r.put(cx + 2, cy + 1, glow);
  r.put(cx, cy - 5, trim);
}

function drawQuadruped(
  r: Raster,
  cx: number,
  cy: number,
  subject: string,
  shapeVar: number,
  bodyRamp: RGBA[],
  skinRamp: RGBA[],
  mane: RGBA,
  glow: RGBA,
  trim: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  shapeLang: ShapeLanguage,
  dither: boolean,
  squash: number,
  stretch: number
) {
  const rectShading: PixelShadingMode = shading === 'pillow' ? 'banded' : shading;
  const bodyRx = (shapeLang === 'square' ? 9 : 8) + (shapeVar & 1);
  const bodyRy = Math.max(4, Math.round((5 + ((shapeVar >> 1) & 1)) * squash));
  r.shadeEllipse(cx - 1, cy + 2, bodyRx, bodyRy, bodyRamp, lightDir, shading, dither);
  r.shadeEllipse(cx + 7, cy - 2, 4, 3, skinRamp, lightDir, shading, dither);
  r.put(cx + 10, cy - 1, glow);
  r.fillTriangle(cx + 4, cy - 5, cx + 5, cy - 10, cx + 8, cy - 5, mane);
  r.fillTriangle(cx + 8, cy - 5, cx + 10, cy - 9, cx + 12, cy - 4, mane);
  const legH = Math.max(5, Math.round(7 * stretch));
  const backLegRamp = buildToneRamp(bodyRamp[2]!, shading === '5-value' ? 5 : 2, 0.3, lightDir);
  // Bridgman tapered beast legs (wider upper haunch/shoulder tapering down to paw/hoof)
  r.fillTaperedLimb(cx - 6, cy + 5, 2.8, cx - 7, cy + 5 + legH, 1.8, backLegRamp, lightDir, shading, dither);
  r.fillTaperedLimb(cx, cy + 5, 2.6, cx - 1, cy + 5 + legH, 1.8, backLegRamp, lightDir, shading, dither);
  r.fillTaperedLimb(cx + 6, cy + 4, 2.8, cx + 5, cy + 4 + legH, 1.8, bodyRamp, lightDir, shading, dither);
  r.fillTaperedLimb(cx + 10, cy + 4, 2.6, cx + 9, cy + 4 + legH, 1.8, bodyRamp, lightDir, shading, dither);
  r.fillRect(cx - 12 - shapeVar, cy, 4, 2, trim);
  if (/\b(?:horse|kuda|lion|singa)\b/i.test(subject)) {
    r.shadeRect(cx + 3, cy - 6, 5, 4, buildToneRamp(mane, 3), lightDir, rectShading, dither);
  }
}

function drawFlyingCreature(
  r: Raster,
  cx: number,
  cy: number,
  subject: string,
  bodyRamp: RGBA[],
  mane: RGBA,
  glow: RGBA,
  trim: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  dither: boolean,
  phase: number
) {
  const wingFlap = phase % 2 === 0 ? -2 : 2;
  const rectShading: PixelShadingMode = shading === 'pillow' ? 'banded' : shading;
  r.shadeEllipse(cx, cy, 5, 4, bodyRamp, lightDir, shading, dither);
  r.shadeEllipse(cx + 5, cy - 2, 3, 3, buildToneRamp(mane, 3), lightDir, shading, dither);
  r.put(cx + 6, cy - 2, glow);
  const wingRamp = buildToneRamp(trim, shading === '5-value' ? 5 : 4, 0.3, lightDir);
  r.shadeRect(cx - 12, cy - 4 + wingFlap, 10, 6, wingRamp, lightDir, rectShading, dither);
  r.shadeRect(cx + 4, cy - 4 - wingFlap, 10, 6, wingRamp, lightDir, rectShading, dither);
  r.fillTriangle(cx - 5, cy + 2, cx - 10, cy + 6, cx - 4, cy + 5, bodyRamp[2]!);
  if (/\b(?:dragon|wyvern)\b/i.test(subject)) {
    r.fillTriangle(cx + 3, cy - 5, cx + 2, cy - 9, cx + 6, cy - 5, trim);
    r.fillTriangle(cx + 6, cy - 5, cx + 8, cy - 9, cx + 9, cy - 4, trim);
  } else {
    // Beak for birds/raptors
    r.fillTriangle(cx + 8, cy - 3, cx + 12, cy - 1, cx + 8, cy, trim);
  }
}

function drawAquaticCreature(
  r: Raster,
  cx: number,
  cy: number,
  subject: string,
  shapeVar: number,
  bodyRamp: RGBA[],
  glow: RGBA,
  trim: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  dither: boolean,
  phase: number
) {
  const swim = phase % 2 === 0 ? 1 : -1;
  r.shadeEllipse(cx, cy, 10, 4 + (shapeVar & 1), bodyRamp, lightDir, shading, dither);
  r.fillTriangle(cx - 10, cy + swim, cx - 15, cy - 4 + swim, cx - 15, cy + 4 + swim, trim);
  r.fillTriangle(cx - 2, cy - 4, cx + 2, cy - 8, cx + 4, cy - 3, trim);
  r.put(cx + 6, cy - 1, glow);
  if (/\b(?:jellyfish|octopus|squid|kraken)\b/i.test(subject)) {
    for (let i = 0; i < 5; i++) {
      r.fillRect(cx - 6 + i * 3, cy + 4, 1, 5 + (i % 2), bodyRamp[2]!);
    }
  }
}

function drawFantasyCreature(
  r: Raster,
  cx: number,
  cy: number,
  shapeVar: number,
  bodyRamp: RGBA[],
  mane: RGBA,
  glow: RGBA,
  trim: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  shapeLang: ShapeLanguage,
  dither: boolean
) {
  const rx = (shapeLang === 'circle' ? 9 : 8) + (shapeVar & 1);
  r.shadeEllipse(cx, cy + 2, rx, 6, bodyRamp, lightDir, shading, dither);
  r.shadeEllipse(cx + 6, cy - 4, 4, 4, buildToneRamp(mane, shading === '5-value' ? 5 : 3, 0.3, lightDir), lightDir, shading, dither);
  r.fillTriangle(cx + 3, cy - 7, cx + 2, cy - 13, cx + 7, cy - 8, trim);
  r.fillTriangle(cx + 8, cy - 7, cx + 11, cy - 13, cx + 12, cy - 6, trim);
  r.fillTriangle(cx - 5, cy - 1, cx - 14, cy - 8, cx - 9, cy + 3, bodyRamp[Math.min(3, bodyRamp.length - 1)]!);
  const legRamp = buildToneRamp(bodyRamp[2]!, shading === '5-value' ? 5 : 2, 0.3, lightDir);
  r.fillTaperedLimb(cx - 4.5, cy + 7, 3.2, cx - 5, cy + 12, 2.2, legRamp, lightDir, shading, dither);
  r.fillTaperedLimb(cx + 4.5, cy + 7, 3.2, cx + 4.5, cy + 12, 2.2, legRamp, lightDir, shading, dither);
  r.fillRect(cx + 8, cy - 4, 2, 2, glow);
  r.fillRect(cx + 4, cy - 4, 2, 2, glow);
}

function drawPlant(
  r: Raster,
  cx: number,
  cy: number,
  subject: string,
  shapeVar: number,
  bodyRamp: RGBA[],
  glow: RGBA,
  trim: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  dither: boolean
) {
  const rampSteps = shading === '5-value' ? 5 : 3;
  const trunkRamp = buildToneRamp(bodyRamp[2]!, rampSteps, 0.3, lightDir);
  // Organic tapered trunk & root flare
  r.fillTaperedLimb(cx, cy - 2, 2.6, cx, cy + 12, 4.2, trunkRamp, lightDir, shading, dither);
  r.fillTriangle(cx, cy + 11, cx - 5, cy + 14, cx + 5, cy + 14, bodyRamp[Math.min(3, bodyRamp.length - 1)]!);
  if (dither || shading === '5-value') {
    r.ditherEllipse(cx - 5 - (shapeVar === 1 ? 2 : 0), cy - 5, 5 + (shapeVar & 1), 4, bodyRamp[1]!, bodyRamp[2]!, 0.55);
  }
  r.shadeEllipse(
    cx - 5 - (shapeVar === 1 ? 2 : 0),
    cy - 5,
    5 + (shapeVar & 1),
    4,
    bodyRamp,
    lightDir,
    shading,
    dither
  );
  r.shadeEllipse(
    cx + 5 + (shapeVar === 2 ? 2 : 0),
    cy - 8,
    6 + (shapeVar & 1),
    4,
    buildToneRamp(bodyRamp[0]!, rampSteps, 0.3, lightDir),
    lightDir,
    shading,
    dither
  );
  r.shadeEllipse(cx, cy - 13, 5 + (shapeVar & 1), 4, bodyRamp, lightDir, shading, dither);
  r.shadeEllipse(cx - 9, cy - 10, 4, 3, buildToneRamp(trim, rampSteps, 0.3, lightDir), lightDir, shading, dither);
  r.shadeEllipse(cx + 10, cy - 4, 4, 3, buildToneRamp(trim, rampSteps, 0.3, lightDir), lightDir, shading, dither);
  if (RE.flower.test(subject)) {
    r.shadeEllipse(cx, cy - 15, 3, 3, buildToneRamp(glow, rampSteps, 0.3, lightDir), lightDir, shading, dither);
    r.shadeEllipse(cx - 3, cy - 15, 3, 2, buildToneRamp(trim, rampSteps, 0.3, lightDir), lightDir, shading, dither);
    r.shadeEllipse(cx + 3, cy - 15, 3, 2, buildToneRamp(trim, rampSteps, 0.3, lightDir), lightDir, shading, dither);
  }
}

function drawBuilding(
  r: Raster,
  cx: number,
  cy: number,
  shapeVar: number,
  bodyRamp: RGBA[],
  roof: RGBA,
  glow: RGBA,
  trim: RGBA,
  weapon: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  construction: Exclude<ConstructionStyle, 'auto'>,
  dither: boolean
) {
  const rectShading: PixelShadingMode = shading === 'pillow' ? 'banded' : shading;
  const rampSteps = shading === '5-value' ? 5 : 3;
  const deepCrevice = bodyRamp[Math.min(4, bodyRamp.length - 1)]!;

  // Francis D.K. Ching / Vitruvian stepped plinth foundation & 3D return wing
  r.shadeRect(cx - 12, cy + 11, 24, 2, buildToneRamp(bodyRamp[2]!, rampSteps, 0.3, lightDir), 'top', rectShading, dither);
  if (construction === 'architectural' || shading === '5-value') {
    r.fillInterlockingBlock(cx - 11, cy - 3, 20, 14, 2, 1, buildToneRamp(bodyRamp[2]!, rampSteps, 0.3, lightDir), lightDir, shading, dither);
    r.fillInterlockingBlock(cx - 9, cy - 5, 18, 16, 2, 1, bodyRamp, lightDir, shading, dither);
  } else {
    r.shadeRect(cx - 11, cy - 3, 22, 16, buildToneRamp(bodyRamp[2]!, rampSteps, 0.3, lightDir), 'top', rectShading, dither);
    r.shadeRect(cx - 9, cy - 5, 18, 16, bodyRamp, lightDir, rectShading, dither);
  }

  // Eave cornice cast shadow across top facade wall
  r.fillRect(cx - 9, cy - 5, 18, 2, deepCrevice);

  if (shapeVar === 0) {
    // Classic pitched gable roof
    r.fillTriangle(cx - 13, cy - 5, cx, cy - 15, cx + 13, cy - 5, trim);
    r.fillTriangle(cx - 10, cy - 5, cx, cy - 13, cx + 2, cy - 5, bodyRamp[0]!);
  } else if (shapeVar === 1) {
    // Battlement / twin spire roof
    r.fillRect(cx - 13, cy - 9, 26, 3, trim);
    r.fillTriangle(cx - 13, cy - 9, cx - 8, cy - 14, cx - 3, cy - 9, bodyRamp[0]!);
    r.fillTriangle(cx + 3, cy - 9, cx + 8, cy - 14, cx + 13, cy - 9, bodyRamp[0]!);
  } else if (shapeVar === 2) {
    // Domed roof
    r.shadeEllipse(cx, cy - 8, 13, 6, buildToneRamp(roof, rampSteps, 0.3, lightDir), lightDir, shading, dither);
  } else {
    // Tiered temple / pagoda roof
    r.fillRect(cx - 13, cy - 7, 26, 2, trim);
    r.fillRect(cx - 10, cy - 10, 20, 3, bodyRamp[0]!);
    r.fillRect(cx - 6, cy - 13, 12, 3, trim);
  }

  // Recessed doorway with lintel AO + specular glazed windows
  r.fillRect(cx - 4, cy + 2, 8, 1, deepCrevice);
  r.shadeRect(cx - 3, cy + 3, 6, 8, buildToneRamp(roof, rampSteps, 0.3, lightDir), 'top', rectShading, dither);
  r.fillRect(cx - 7, cy - 1, 4, 4, glow);
  r.fillRect(cx + 3, cy - 1, 4, 4, glow);
  r.put(cx - 6, cy, weapon);
  r.put(cx + 4, cy, weapon);
}

function drawFurniture(
  r: Raster,
  cx: number,
  cy: number,
  subject: string,
  shapeVar: number,
  bodyRamp: RGBA[],
  lightDir: LightDir,
  shading: PixelShadingMode,
  construction: Exclude<ConstructionStyle, 'auto'>,
  dither: boolean
) {
  const rectShading: PixelShadingMode = shading === 'pillow' ? 'banded' : shading;
  const rampSteps = shading === '5-value' ? 5 : 3;
  if (construction === 'architectural' || shading === '5-value') {
    r.fillInterlockingBlock(cx - 10, cy - 3, 20, 3, 2, 1, buildToneRamp(bodyRamp[0]!, rampSteps, 0.3, lightDir), lightDir, shading, dither);
  } else {
    r.shadeRect(cx - 10, cy - 3, 20, 3, buildToneRamp(bodyRamp[0]!, rampSteps, 0.3, lightDir), lightDir, rectShading, dither);
  }
  r.fillTaperedLimb(cx - 6.5, cy, 3.2, cx - 6.5, cy + 12, 2.4, buildToneRamp(bodyRamp[2]!, rampSteps, 0.3, lightDir), lightDir, shading, dither);
  r.fillTaperedLimb(cx + 6.5, cy, 3.2, cx + 6.5, cy + 12, 2.4, buildToneRamp(bodyRamp[2]!, rampSteps, 0.3, lightDir), lightDir, shading, dither);
  r.fillRect(cx - 10, cy - 7, 3, 7, bodyRamp[1]!);
  r.fillRect(cx + 7, cy - 7, 3, 7, bodyRamp[1]!);
  if (RE.chair.test(subject)) {
    r.fillRect(cx - 10, cy - (shapeVar === 2 ? 14 : 12), 20, 3, bodyRamp[1]!);
    r.fillRect(cx - 9, cy - 9, 2, 7, bodyRamp[Math.min(3, bodyRamp.length - 1)]!);
    r.fillRect(cx + 7, cy - 9, 2, 7, bodyRamp[Math.min(3, bodyRamp.length - 1)]!);
  }
}

function drawVehicle(
  r: Raster,
  cx: number,
  cy: number,
  shapeVar: number,
  bodyRamp: RGBA[],
  glow: RGBA,
  outline: RGBA,
  weapon: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  construction: Exclude<ConstructionStyle, 'auto'>,
  dither: boolean
) {
  const rectShading: PixelShadingMode = shading === 'pillow' ? 'banded' : shading;
  const deepCrevice = bodyRamp[Math.min(4, bodyRamp.length - 1)]!;

  // Scott Robertson 2-point perspective chassis block + sloped cockpit canopy
  if (construction === 'architectural' || shading === '5-value') {
    r.fillInterlockingBlock(cx - 12, cy, 24, 7, 2, 1, bodyRamp, lightDir, shading, dither);
  } else {
    r.shadeRect(cx - 12, cy, 24, 7, bodyRamp, lightDir, rectShading, dither);
  }
  r.fillTriangle(
    cx - 7,
    cy,
    cx - 3,
    cy - (shapeVar === 1 ? 6 : 8),
    cx + (shapeVar === 2 ? 9 : 6),
    cy - (shapeVar === 1 ? 6 : 8),
    bodyRamp[0]!
  );
  // Sloped specular windshield with crisp diagonal reflection streak
  r.fillRect(cx - 3, cy - (shapeVar === 1 ? 5 : 6), 8 + (shapeVar === 2 ? 2 : 0), 5, glow);
  r.line(cx - 2, cy - (shapeVar === 1 ? 4 : 5), cx + 1, cy - 2, weapon);
  // Recessed wheel-well shadow arches + spoked rims
  r.fillEllipse(cx - 7, cy + 6, 4.5, 3, deepCrevice);
  r.fillEllipse(cx + 8, cy + 6, 4.5, 3, deepCrevice);
  r.fillEllipse(cx - 7, cy + 7, 4, 4, outline);
  r.fillEllipse(cx + 8, cy + 7, 4, 4, outline);
  r.fillEllipse(cx - 7, cy + 7, 2, 2, bodyRamp[0]!);
  r.fillEllipse(cx + 8, cy + 7, 2, 2, bodyRamp[0]!);
}

function drawProp(
  r: Raster,
  cx: number,
  cy: number,
  subject: string,
  bodyRamp: RGBA[],
  glow: RGBA,
  trim: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  construction: Exclude<ConstructionStyle, 'auto'>,
  dither: boolean
) {
  const rectShading: PixelShadingMode = shading === 'pillow' ? 'banded' : shading;
  if (/\b(?:barrel|tong)\b/i.test(subject)) {
    r.shadeEllipse(cx, cy, 5, 7, bodyRamp, lightDir, shading, dither);
    r.fillRect(cx - 5, cy - 2, 10, 1, trim);
    r.fillRect(cx - 5, cy + 2, 10, 1, trim);
  } else if (/\b(?:chest|peti)\b/i.test(subject)) {
    if (construction === 'architectural' || shading === '5-value') {
      r.fillInterlockingBlock(cx - 6, cy - 3, 12, 8, 2, 1, bodyRamp, lightDir, shading, dither);
    } else {
      r.shadeRect(cx - 6, cy - 3, 12, 8, bodyRamp, lightDir, rectShading, dither);
    }
    r.fillRect(cx - 6, cy - 1, 12, 1, trim);
    r.fillRect(cx - 1, cy, 2, 2, glow);
  } else if (/\b(?:torch|obor|lantern|lentera)\b/i.test(subject)) {
    r.fillRect(cx - 1, cy - 1, 2, 9, bodyRamp[2]!);
    r.fillRect(cx - 3, cy - 2, 6, 1, trim);
    r.shadeEllipse(cx, cy - 6, 3.5, 4, buildToneRamp(glow, shading === '5-value' ? 5 : 3, 0.3, lightDir), lightDir, shading, dither);
  } else {
    r.shadeEllipse(cx, cy, 6, 6, bodyRamp, lightDir, shading, dither);
    r.fillRect(cx - 1, cy - 1, 2, 2, glow);
  }
}

function drawItem(
  r: Raster,
  cx: number,
  cy: number,
  subject: string,
  bodyRamp: RGBA[],
  glow: RGBA,
  trim: RGBA,
  weapon: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  dither: boolean
) {
  if (RE.weapon.test(subject)) {
    if (/\b(?:sword|pedang|dagger|pisau)\b/i.test(subject)) {
      r.fillRect(cx - 1, cy - 10, 2, 14, weapon);
      r.fillRect(cx - 3, cy + 3, 6, 2, trim);
      r.fillRect(cx - 1, cy + 5, 2, 4, bodyRamp[2]!);
    } else if (/\b(?:bow|panah)\b/i.test(subject)) {
      r.fillTriangle(cx - 2, cy - 8, cx - 5, cy, cx - 2, cy + 8, bodyRamp[2]!);
      r.line(cx - 2, cy - 8, cx - 2, cy + 8, trim);
      r.line(cx - 4, cy, cx + 5, cy, weapon);
    } else {
      r.fillRect(cx - 1, cy - 8, 2, 16, weapon);
      r.shadeEllipse(cx, cy - 10, 3, 2.5, buildToneRamp(glow, 3), lightDir, shading, dither);
    }
  } else if (/\b(?:potion|ramuan)\b/i.test(subject)) {
    r.shadeEllipse(cx, cy + 2, 4.5, 5, buildToneRamp(glow, 3), lightDir, shading, dither);
    r.fillRect(cx - 1, cy - 4, 2, 3, bodyRamp[2]!);
    r.fillRect(cx - 2, cy - 5, 4, 1, trim);
  } else if (/\b(?:gem|permata)\b/i.test(subject)) {
    r.fillTriangle(cx, cy - 6, cx - 5, cy, cx + 5, cy, glow);
    r.fillTriangle(cx - 5, cy, cx, cy + 6, cx + 5, cy, bodyRamp[2]!);
    r.put(cx - 1, cy - 2, weapon);
  } else if (/\b(?:coin|koin|ring|cincin)\b/i.test(subject)) {
    r.shadeEllipse(cx, cy, 5, 5, buildToneRamp(trim, 3), lightDir, shading, dither);
    r.fillRect(cx - 1, cy - 1, 2, 2, glow);
  } else {
    r.shadeEllipse(cx, cy, 5, 5, bodyRamp, lightDir, shading, dither);
    r.put(cx, cy, glow);
  }
}

function drawHUD(
  r: Raster,
  cx: number,
  cy: number,
  subject: string,
  bodyRamp: RGBA[],
  glow: RGBA,
  outline: RGBA
) {
  if (/\b(?:healthbar|mana)\b/i.test(subject)) {
    r.fillRect(cx - 10, cy - 2, 20, 4, outline);
    r.fillRect(cx - 9, cy - 1, 18, 2, bodyRamp[3]!);
    r.fillRect(cx - 9, cy - 1, 12, 2, glow);
  } else if (/\b(?:crosshair|cursor)\b/i.test(subject)) {
    r.fillRect(cx - 1, cy - 5, 2, 3, glow);
    r.fillRect(cx - 1, cy + 2, 2, 3, glow);
    r.fillRect(cx - 5, cy - 1, 3, 2, glow);
    r.fillRect(cx + 2, cy - 1, 3, 2, glow);
    r.put(cx, cy, outline);
  } else {
    r.fillRect(cx - 6, cy - 6, 12, 12, bodyRamp[2]!);
    r.fillRect(cx - 5, cy - 5, 10, 10, bodyRamp[0]!);
    r.fillRect(cx - 2, cy - 2, 4, 4, glow);
  }
}

function drawGenericObject(
  r: Raster,
  cx: number,
  cy: number,
  shapeVar: number,
  bodyRamp: RGBA[],
  glow: RGBA,
  trim: RGBA,
  lightDir: LightDir,
  shading: PixelShadingMode,
  dither: boolean
) {
  const rectShading: PixelShadingMode = shading === 'pillow' ? 'banded' : shading;
  if (shapeVar === 0) r.shadeEllipse(cx, cy + 1, 8, 9, bodyRamp, lightDir, shading, dither);
  else if (shapeVar === 1) r.shadeRect(cx - 7, cy - 7, 15, 17, bodyRamp, lightDir, rectShading, dither);
  else if (shapeVar === 2) r.shadeEllipse(cx, cy + 1, 5, 11, bodyRamp, lightDir, shading, dither);
  else r.shadeEllipse(cx, cy + 1, 11, 6, bodyRamp, lightDir, shading, dither);
  r.shadeEllipse(cx - 2, cy - 3, 4, 4, buildToneRamp(bodyRamp[0]!, 3), lightDir, shading, dither);
  r.fillRect(cx + 6, cy - 2, 3, 7, bodyRamp[3]!);
  r.fillRect(cx - 2, cy + 8, 4, 2, trim);
  r.put(cx + 1, cy, glow);
}
