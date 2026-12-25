import { applyProceduralArtStyleFilter } from './artStyleFilter.ts';
import { BAYER_4X4, ENGINE_TO_ART_STYLE, getStyleSpec } from './artStyles.ts';
export { ART_STYLE_TO_ENGINE, ENGINE_TO_ART_STYLE } from './artStyles.ts';
import {
  buildCreativeVariationPlan,
  formatCreativeVariationBrief,
  type CreativeVariationPlan,
} from './creativeVariation.ts';
import { createForgedImageFromPrompt, encodeRgbaToCrispDataUrl, type ForgedImageAsset } from './imageForge.ts';
import { DEFAULT_GENERATION_CONTEXT } from './generators.ts';
import { createProceduralPbrSurfaceMaps, type ProceduralSurfaceProfile } from './proceduralSurfaceMaterials.ts';
import { clamp, clampByte, parseHexRgb, rec709Luma } from './runtime/core.ts';
import { composeProceduralScene, type SceneCompositionOptions } from './sceneCompositor.ts';
import {
  ALL_ILLUSTRATION_STYLES,
  ILLUSTRATION_STYLE_LABELS,
  generateProceduralIllustration,
  type IllustrationStyleId,
  type IllustrationSubject,
} from './proceduralIllustrationEngine.ts';
import type { ArtStyle, ArtStyleId } from './types.ts';
import type { LiveGameplaySlotId } from './liveAssetBridge.ts';

export { ALL_ILLUSTRATION_STYLES, ILLUSTRATION_STYLE_LABELS, type IllustrationStyleId, type IllustrationSubject };
export type ImageAssetKind = 'scene' | 'sprite' | 'illustration';
export type StudioAspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

const PIXEL_STYLE_IDS = new Set<ArtStyleId>(['pixel', 'retro', 'raycast']);

export function isPixelArtStyleId(styleId: ArtStyleId): boolean {
  return PIXEL_STYLE_IDS.has(styleId);
}

const STYLE_PROMPT_DIRECTIVES: Readonly<Record<ArtStyleId, string>> = Object.freeze({
  pixel: 'crisp 16-bit pixel art, limited retro palette, deliberate square pixels, clean dark outlines',
  retro: 'authentic 8-bit retro console pixel art, punchy nostalgic palette, sharp grid dithering',
  anime: 'high-craft anime cel-shaded illustration, smooth clean lineart, vibrant layered shading, NO pixel grid, NO blocky pixels',
  clay: 'soft handcrafted claymation pastel 3D diorama look, rounded tactile forms, gentle studio rim light, NO pixel grid',
  cyberpunk: 'sleek cyberpunk neon illustration, atmospheric rain-slick reflections, volumetric glow, smooth gradients, NO pixel grid',
  dark: 'moody dark gothic fantasy digital painting, rich chiaroscuro lighting, fine painterly texture, NO pixel grid',
  flat: 'modern flat vector illustration, razor-sharp geometric curves, harmonious solid color planes, NO pixel grid',
  watercolor: 'hand-painted watercolor illustration on textured cotton paper, translucent washes, soft pigment blooms, NO pixel grid',
  isometric: 'crisp isometric tactical illustration, clean architectural perspective, readable depth planes, NO pixel grid',
  vector: 'clean geometric vector illustration, smooth Bezier contours, crisp flat shaded color blocks, NO pixel grid',
  realistis: 'semi-realistic PBR 3D game render, physically believable materials, subtle subsurface lighting, fine natural detail, NO pixel grid',
  lowpoly: 'distinct low-poly 3D game art, intentionally reduced polygon count, large readable planar facets, triangulated silhouettes, flat-shaded geometric surfaces, baked ambient occlusion, NO smooth photorealistic surfaces, NO pixel grid',
  raycast: 'classic retro raycaster textured dungeon art, crisp indexed palette, vintage PC game aesthetic',
});

export function getArtStylePromptDirective(styleId: ArtStyleId): string {
  return STYLE_PROMPT_DIRECTIVES[styleId] ?? STYLE_PROMPT_DIRECTIVES.anime;
}

export function buildTypedImagePrompt(input: {
  prompt: string;
  kind: ImageAssetKind;
  styleId: ArtStyleId;
  transparentBg?: boolean;
  seed?: number;
  salt?: number;
  creativePlan?: CreativeVariationPlan;
}): string {
  const clean = input.prompt.trim();
  const styleDirective = getArtStylePromptDirective(input.styleId);
  const variationPlan = input.creativePlan ?? (
    input.salt !== undefined
      ? buildCreativeVariationPlan({
          prompt: clean || (input.kind === 'scene' ? 'game environment scene' : 'game sprite character'),
          seed: Number.isSafeInteger(input.seed) ? input.seed! : 2026,
          variationIndex: Math.max(0, Math.floor(input.salt)) >>> 0,
          styleId: input.styleId,
        })
      : undefined
  );
  const variationCue = variationPlan
    ? `Creative variation (${variationPlan.variantSignature}): camera ${variationPlan.camera}, composition ${variationPlan.composition}, palette ${variationPlan.palette} (${variationPlan.colorTemperature}), atmosphere ${variationPlan.atmosphere}, lighting ${variationPlan.lightDirection}, surface ${variationPlan.surfaceTechnique}, material ${variationPlan.materialFinish}, linework ${variationPlan.lineLanguage}, focal treatment ${variationPlan.focalTreatment}, scale ${variationPlan.scaleContrast}, secondary motif ${variationPlan.elementTwist}. Keep the user subject, identity, colors, and exclusions invariant`
    : '';
  if (input.kind === 'scene') {
    return [
      clean,
      `Game environment scene backdrop`,
      `Art style: ${styleDirective}`,
      `Composition: wide environmental depth with distinct sky, far background, midground landmarks, playable ground plane, and atmospheric lighting; no isolated UI icons or text`,
      variationCue,
    ].filter(Boolean).join('. ');
  }
  if (input.kind === 'illustration') {
    return [
      clean,
      `High-craft non-pixel game concept illustration`,
      `Art style: ${styleDirective}`,
      `Composition: cohesive focal subject, layered depth, cinematic lighting, rich painterly/vector media texture; no UI overlays or text`,
      variationCue,
    ].filter(Boolean).join('. ');
  }
  const bgDirective = input.transparentBg
    ? 'clean transparent or uniform empty background for crisp cutout extraction'
    : 'simple uncluttered studio backdrop separating subject clearly';
  return [
    clean,
    `Single isolated game sprite asset`,
    `Art style: ${styleDirective}`,
    `Framing: centered full silhouette, strong figure-ground readability, consistent studio lighting, ${bgDirective}; no scenery clutter or text`,
    variationCue,
  ].filter(Boolean).join('. ');
}

export function getSceneDimensionsForAspect(
  aspectRatio: StudioAspectRatio,
  maxEdge = 512,
): { width: number; height: number } {
  const boundedMax = Math.max(128, Math.min(640, Math.floor(maxEdge)));
  switch (aspectRatio) {
    case '16:9': {
      const width = boundedMax;
      const height = Math.max(96, Math.round((width * 9) / 16 / 8) * 8);
      return { width, height };
    }
    case '4:3': {
      const width = boundedMax;
      const height = Math.max(96, Math.round((width * 3) / 4 / 8) * 8);
      return { width, height };
    }
    case '9:16': {
      const height = boundedMax;
      const width = Math.max(96, Math.round((height * 9) / 16 / 8) * 8);
      return { width, height };
    }
    case '3:4': {
      const height = boundedMax;
      const width = Math.max(96, Math.round((height * 3) / 4 / 8) * 8);
      return { width, height };
    }
    case '1:1':
    default: {
      const size = Math.min(boundedMax, 384);
      return { width: size, height: size };
    }
  }
}

export interface GeneratedSceneAssetResult {
  id: string;
  kind: 'scene';
  prompt: string;
  styleId: ArtStyleId;
  artStyle: ArtStyle;
  renderingMode: 'continuous' | 'pixel-grid';
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  dataUrl: string;
  seed: number;
  salt: number;
  objectCount: number;
  layers: readonly string[];
  paletteHex: string[];
  sourceLabel: string;
  variationSignature: string;
  variationDirection: string;
}

const LIGHT_DIRECTION_VECTORS: Readonly<Record<CreativeVariationPlan['lightDirection'], readonly [number, number, number]>> = Object.freeze({
  'front-soft': [-0.18, -0.22, 0.96],
  'side-key': [-0.72, -0.28, 0.64],
  'back-rim': [0.58, -0.42, 0.69],
  'top-diffuse': [0.06, -0.68, 0.73],
  'underlight': [-0.24, 0.64, 0.73],
  'environment-wrap': [0.32, -0.34, 0.88],
});

const TEMPERATURE_RGB_BIAS: Readonly<Record<CreativeVariationPlan['colorTemperature'], readonly [number, number, number]>> = Object.freeze({
  'warm-biased': [1.06, 1.01, 0.93],
  'cool-biased': [0.94, 1.01, 1.07],
  'dual-split': [1.03, 0.98, 1.04],
  'neutral-balanced': [1.0, 1.0, 1.0],
  'jewel-rich': [1.04, 0.99, 1.03],
  'pastel-airy': [1.05, 1.04, 1.04],
  'ochre-vintage': [1.07, 1.02, 0.9],
});

function buildAtmosphereHintPhrase(plan: CreativeVariationPlan): string {
  switch (plan.atmosphere) {
    case 'clear-dawn': return 'dawn morning sky';
    case 'golden-hour-haze': return 'golden sunset haze';
    case 'monsoon-mist': return 'rain mist clouds';
    case 'zenith-crisp': return 'bright daylight';
    case 'twilight-indigo': return 'indigo twilight dusk';
    case 'amber-dusk': return 'amber sunset';
    case 'bioluminescent-night': return 'glowing night lantern';
    case 'overcast-silver': return 'silver mist overcast';
    case 'dust-storm-glow': return 'warm golden dust';
    case 'lantern-fog': return 'foggy lantern night';
  }
}

export function generateProceduralSceneAsset(input: {
  prompt: string;
  styleId: ArtStyleId;
  seed: number;
  salt: number;
  aspectRatio?: StudioAspectRatio;
  width?: number;
  height?: number;
}): GeneratedSceneAssetResult {
  const aspect = input.aspectRatio ?? '16:9';
  const defaultDims = getSceneDimensionsForAspect(aspect, isPixelArtStyleId(input.styleId) ? 320 : 512);
  const width = input.width ?? defaultDims.width;
  const height = input.height ?? defaultDims.height;
  const effectiveSeed = ((input.seed >>> 0) ^ Math.imul(input.salt >>> 0, 2654435761)) >>> 0;
  const artStyle = ENGINE_TO_ART_STYLE[input.styleId] ?? 'anime_cel';
  const renderingMode: 'continuous' | 'pixel-grid' = isPixelArtStyleId(input.styleId) ? 'pixel-grid' : 'continuous';
  const basePrompt = input.prompt.trim() || 'Misty bamboo sanctum sunset environment';
  const creativePlan = buildCreativeVariationPlan({
    prompt: basePrompt,
    seed: Number.isSafeInteger(input.seed) ? input.seed : (input.seed >>> 0),
    variationIndex: Math.max(0, Math.floor(input.salt)) >>> 0,
    styleId: input.styleId,
  });
  // Keep user prompt primary while subtly weaving atmospheric & motif cues on varied runs.
  const scenePrompt = input.salt > 0
    ? `${basePrompt}, ${buildAtmosphereHintPhrase(creativePlan)}, ${creativePlan.elementTwist.replace(/-/g, ' ')}`
    : basePrompt;

  const composed = composeProceduralScene({
    prompt: scenePrompt,
    seed: effectiveSeed,
    width,
    height,
    artStyle: artStyle as SceneCompositionOptions['artStyle'],
  });
  // Ensure every one of the 13 ArtStyleIds imparts a genuinely distinct visual signature.
  const styledRgba = applyProceduralArtStyleFilter(composed.width, composed.height, composed.rgba, input.styleId);
  const blendWeight = (renderingMode === 'pixel-grid' || input.styleId === 'flat' || input.styleId === 'lowpoly') ? 0.88 : 0.62;
  const finalRgba = new Uint8ClampedArray(composed.rgba.length);
  for (let i = 0; i < finalRgba.length; i += 4) {
    finalRgba[i] = clampByte(composed.rgba[i]! * (1 - blendWeight) + styledRgba[i]! * blendWeight);
    finalRgba[i + 1] = clampByte(composed.rgba[i + 1]! * (1 - blendWeight) + styledRgba[i + 1]! * blendWeight);
    finalRgba[i + 2] = clampByte(composed.rgba[i + 2]! * (1 - blendWeight) + styledRgba[i + 2]! * blendWeight);
    finalRgba[i + 3] = composed.rgba[i + 3]!;
  }
  const dataUrl = encodeRgbaToCrispDataUrl(composed.width, composed.height, finalRgba, renderingMode);
  const styleSpec = getStyleSpec(input.styleId);

  return {
    id: `scene_${effectiveSeed.toString(36)}`,
    kind: 'scene',
    prompt: input.prompt,
    styleId: input.styleId,
    artStyle,
    renderingMode,
    width: composed.width,
    height: composed.height,
    rgba: finalRgba,
    dataUrl,
    seed: effectiveSeed,
    salt: input.salt,
    objectCount: composed.objects.length,
    layers: composed.layers,
    paletteHex: styleSpec.palette.slice(0, 6),
    sourceLabel: renderingMode === 'pixel-grid'
      ? `Scene Compositor · Pixel (${composed.width}x${composed.height}) · ${creativePlan.variantSignature}`
      : `Scene Compositor · ${styleSpec.label} (${composed.width}x${composed.height}) · ${creativePlan.variantSignature}`,
    variationSignature: creativePlan.variantSignature,
    variationDirection: formatCreativeVariationBrief(creativePlan, { compact: true }),
  };
}

export interface GeneratedSpriteAssetResult {
  id: string;
  kind: 'sprite';
  prompt: string;
  styleId: ArtStyleId;
  artStyle: ArtStyle;
  renderingMode: 'continuous' | 'pixel-grid';
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  dataUrl: string;
  seed: number;
  salt: number;
  forgedAsset: ForgedImageAsset;
  sourceLabel: string;
  variationSignature: string;
  variationDirection: string;
}

export interface GeneratedTextureAssetResult {
  id: string;
  kind: 'texture';
  prompt: string;
  styleId: ArtStyleId;
  artStyle: ArtStyle;
  renderingMode: 'continuous' | 'pixel-grid';
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  dataUrl: string;
  seed: number;
  salt: number;
  profile: ProceduralSurfaceProfile;
  paletteHex: string[];
  sourceLabel: string;
  variationSignature: string;
  variationDirection: string;
}

export const TILE_MATERIAL_KINDS = [
  'stone', 'moss_jungle', 'sand_dune', 'snow_ice', 'lava_magma', 'water_ripple',
  'wood_planks', 'brick_wall', 'neon_circuit', 'hex_scifi', 'tatami_mat',
  'marble_vein', 'metal_plate', 'cobblestone',
] as const;
export type TileMaterialKind = (typeof TILE_MATERIAL_KINDS)[number];

function inferGroundProfileAndColors(
  prompt: string,
  styleSpec: ReturnType<typeof getStyleSpec>,
): { profile: ProceduralSurfaceProfile; tileKind: TileMaterialKind; baseHex: string; midHex: string; highlightHex: string } {
  const lower = prompt.toLowerCase();
  const p = styleSpec.palette;
  if (/\b(sand|desert|dune|dunes|beach|coast|pasir|gurun)\b/.test(lower)) {
    return { profile: 'stone', tileKind: 'sand_dune', baseHex: '#9c7848', midHex: '#c8a66b', highlightHex: '#e8d09f' };
  }
  if (/\b(snow|ice|frost|glacier|tundra|salju|es)\b/.test(lower)) {
    return { profile: 'neutral', tileKind: 'snow_ice', baseHex: '#9eb6cc', midHex: '#d2e2ef', highlightHex: '#f1f7fc' };
  }
  if (/\b(lava|volcan\w*|obsidian|magma|ember|api)\b/.test(lower)) {
    return { profile: 'stone', tileKind: 'lava_magma', baseHex: '#251a1d', midHex: '#4b2a25', highlightHex: '#f97316' };
  }
  if (/\b(water|ocean|sea|pool|river|air|laut|ripple)\b/.test(lower)) {
    return { profile: 'neutral', tileKind: 'water_ripple', baseHex: '#0c4a6e', midHex: '#0284c7', highlightHex: '#7dd3fc' };
  }
  if (/\b(wood|wooden|plank|planks|deck|timber|kayu|papan)\b/.test(lower)) {
    return { profile: 'leather', tileKind: 'wood_planks', baseHex: '#4a2f1d', midHex: '#7c5333', highlightHex: '#b38258' };
  }
  if (/\b(tatami|straw|woven|anyaman)\b/.test(lower)) {
    return { profile: 'leather', tileKind: 'tatami_mat', baseHex: '#6c6a43', midHex: '#9ea06a', highlightHex: '#d2d49a' };
  }
  if (/\b(marble|palace|ivory|marmer)\b/.test(lower)) {
    return { profile: 'neutral', tileKind: 'marble_vein', baseHex: '#9ca3af', midHex: '#d1d5db', highlightHex: '#f9fafb' };
  }
  if (/\b(brick|bricks|bata|wall|dinding)\b/.test(lower)) {
    return { profile: 'stone', tileKind: 'brick_wall', baseHex: '#5b2b27', midHex: '#8d4338', highlightHex: '#c27161' };
  }
  if (/\b(hex|honeycomb|armor|scifi|sci-fi)\b/.test(lower)) {
    return { profile: 'metal', tileKind: 'hex_scifi', baseHex: '#152032', midHex: '#2b3e59', highlightHex: '#38bdf8' };
  }
  if (/\b(cyber|cyberpunk|neon|circuit|grid|tech)\b/.test(lower)) {
    return { profile: 'metal', tileKind: 'neon_circuit', baseHex: p[0] || '#101829', midHex: p[2] || '#233554', highlightHex: p[5] || '#22d3ee' };
  }
  if (/\b(metal|steel|plate|mech|besi)\b/.test(lower)) {
    return { profile: 'metal', tileKind: 'metal_plate', baseHex: '#2f3742', midHex: '#596575', highlightHex: '#a3b1c2' };
  }
  if (/\b(cobble|cobblestone|road|street|aspal)\b/.test(lower)) {
    return { profile: 'stone', tileKind: 'cobblestone', baseHex: '#383e45', midHex: '#5a636d', highlightHex: '#8d969f' };
  }
  const hasGreenery = /\b(bamboo|moss|mossy|grass|forest|jungle|meadow|garden|leaf|lumut|rumput|hutan)\b/.test(lower);
  const hasStone = /\b(stone|dungeon|ruin|temple|cobble|cobblestone|marble|brick|castle|sanctum|batu|candi)\b/.test(lower);
  if (hasStone && hasGreenery) {
    return { profile: 'stone', tileKind: 'stone', baseHex: '#37483e', midHex: '#5a6f5e', highlightHex: '#89a087' };
  }
  if (hasStone) {
    return { profile: 'stone', tileKind: 'stone', baseHex: '#434c54', midHex: '#6c767d', highlightHex: '#9da7aa' };
  }
  if (hasGreenery) {
    return { profile: 'leather', tileKind: 'moss_jungle', baseHex: '#2f4634', midHex: '#506f50', highlightHex: '#84a474' };
  }
  return {
    profile: 'stone',
    tileKind: 'stone',
    baseHex: '#3f494f',
    midHex: '#657375',
    highlightHex: '#96a5a0',
  };
}

/**
 * Generates a seamless top-down tileable ground/surface texture using procedural PBR maps
 * (normal relief, cavity AO, roughness) tinted to match the prompt & style palette — no sky/horizon.
 */
export function generateProceduralTextureAsset(input: {
  prompt: string;
  styleId: ArtStyleId;
  seed: number;
  salt: number;
  size?: 64 | 128 | 256;
}): GeneratedTextureAssetResult {
  const effectiveSeed = ((input.seed >>> 0) ^ Math.imul(input.salt >>> 0, 2654435761)) >>> 0;
  const artStyle = ENGINE_TO_ART_STYLE[input.styleId] ?? 'anime_cel';
  const pixelStyle = isPixelArtStyleId(input.styleId);
  const renderingMode: 'continuous' | 'pixel-grid' = pixelStyle ? 'pixel-grid' : 'continuous';
  const mapSize = pixelStyle ? 64 : (input.size ?? 128);
  const basePrompt = input.prompt.trim() || 'Tileable game ground surface texture';
  const creativePlan = buildCreativeVariationPlan({
    prompt: basePrompt,
    seed: Number.isSafeInteger(input.seed) ? input.seed : (input.seed >>> 0),
    variationIndex: Math.max(0, Math.floor(input.salt)) >>> 0,
    styleId: input.styleId,
  });
  const styleSpec = getStyleSpec(input.styleId);
  const { profile, baseHex, midHex, highlightHex } = inferGroundProfileAndColors(input.prompt, styleSpec);
  const rawBaseRgb = parseHexRgb(baseHex);
  const rawMidRgb = parseHexRgb(midHex);
  const rawHiRgb = parseHexRgb(highlightHex);
  const styleLowRgb = parseHexRgb(styleSpec.palette[1] ?? baseHex);
  const styleMidRgb = parseHexRgb(styleSpec.palette[3] ?? midHex);
  const styleAccRgb = parseHexRgb(styleSpec.lightColor);
  const palBlend = input.styleId === 'cyberpunk' ? 0.34
    : input.styleId === 'dark' ? 0.32
      : input.styleId === 'clay' ? 0.28
        : input.styleId === 'realistis' ? 0.14
          : 0.22;
  const baseRgb = [
    rawBaseRgb[0] * (1 - palBlend) + styleLowRgb[0] * palBlend,
    rawBaseRgb[1] * (1 - palBlend) + styleLowRgb[1] * palBlend,
    rawBaseRgb[2] * (1 - palBlend) + styleLowRgb[2] * palBlend,
  ] as const;
  const midRgb = [
    rawMidRgb[0] * (1 - palBlend) + styleMidRgb[0] * palBlend,
    rawMidRgb[1] * (1 - palBlend) + styleMidRgb[1] * palBlend,
    rawMidRgb[2] * (1 - palBlend) + styleMidRgb[2] * palBlend,
  ] as const;
  const hiRgb = [
    rawHiRgb[0] * (1 - palBlend * 0.7) + styleAccRgb[0] * (palBlend * 0.7),
    rawHiRgb[1] * (1 - palBlend * 0.7) + styleAccRgb[1] * (palBlend * 0.7),
    rawHiRgb[2] * (1 - palBlend * 0.7) + styleAccRgb[2] * (palBlend * 0.7),
  ] as const;
  const lower = input.prompt.toLowerCase();
  const isStoneGrid = /stone|cobble|tile|brick|temple|ruin|dungeon|sanctum|cyber|grid/.test(lower);
  const reliefBase = isStoneGrid ? 0.28 : 0.2;
  const reliefStrength = creativePlan.detailDensity === 'micro-dense'
    ? reliefBase + 0.06
    : creativePlan.detailDensity === 'sparse-focal'
      ? Math.max(0.12, reliefBase - 0.06)
      : reliefBase;

  const maps = createProceduralPbrSurfaceMaps({
    seed: effectiveSeed,
    size: mapSize,
    profile,
    reliefStrength,
  });

  try {
    const out = new Uint8ClampedArray(mapSize * mapSize * 4);
    const baseData = maps.baseColorMap.image.data as Uint8Array;
    const normalData = maps.normalMap.image.data as Uint8Array;
    const aoData = maps.aoMap.image.data as Uint8Array;
    const [lightX, lightY, lightZ] = LIGHT_DIRECTION_VECTORS[creativePlan.lightDirection];
    const [tempR, tempG, tempB] = TEMPERATURE_RGB_BIAS[creativePlan.colorTemperature];
    const tileCount = creativePlan.detailDensity === 'micro-dense'
      ? 5
      : creativePlan.detailDensity === 'sparse-focal'
        ? 3
        : 4;

    for (let y = 0; y < mapSize; y++) {
      for (let x = 0; x < mapSize; x++) {
        const idx = (y * mapSize + x) * 4;
        const lum = (rec709Luma(baseData[idx]!, baseData[idx + 1]!, baseData[idx + 2]!) / 255 - 0.88) / 0.12;
        const t = clamp(lum, 0, 1);
        const ao = 0.58 + 0.42 * (aoData[idx]! / 255);
        const nx = (normalData[idx]! / 255) * 2 - 1;
        const ny = (normalData[idx + 1]! / 255) * 2 - 1;
        const nz = (normalData[idx + 2]! / 255) * 2 - 1;
        const rawNdotL = nx * lightX + ny * lightY + nz * lightZ;
        const ndotl = Math.max(0.5, Math.min(1.25, 0.78 + rawNdotL * 0.42));

        // Optional seamless stone/tile grout bevel for architectural/sanctum ground prompts.
        let groutMask = 1;
        let isGrout = false;
        if (isStoneGrid) {
          const u = ((x / mapSize) * tileCount) % 1;
          const row = Math.floor((y / mapSize) * tileCount);
          const uOff = (u + (row % 2) * 0.5) % 1;
          const v = ((y / mapSize) * tileCount) % 1;
          const edge = Math.min(uOff, 1 - uOff, v, 1 - v);
          if (edge < 0.045) {
            groutMask = 0.56 + (edge / 0.045) * 0.44;
            isGrout = true;
          } else if (edge < 0.085) groutMask = 1.07;
        }

        // Apply distinct per-style tonal quantization & micro-texture finish.
        const bayerOffset = input.styleId === 'retro' ? (BAYER_4X4[(y & 3) * 4 + (x & 3)]! / 15 - 0.5) * 0.18 : 0;
        const tone = pixelStyle
          ? clamp(Math.round((t + bayerOffset) * 4) / 4, 0, 1)
          : (input.styleId === 'anime' || input.styleId === 'vector')
            ? Math.round(t * 3) / 3
            : input.styleId === 'flat'
              ? Math.round(t * 2) / 2
              : input.styleId === 'lowpoly'
                ? clamp(Math.round((((Math.floor(x / 8) * 7 + Math.floor(y / 8) * 13) % 5) * 0.1 + t * 0.5) * 4) / 4, 0, 1)
                : t;
        let rBase = tone < 0.5
          ? baseRgb[0] + (midRgb[0] - baseRgb[0]) * (tone * 2)
          : midRgb[0] + (hiRgb[0] - midRgb[0]) * ((tone - 0.5) * 2);
        let gBase = tone < 0.5
          ? baseRgb[1] + (midRgb[1] - baseRgb[1]) * (tone * 2)
          : midRgb[1] + (hiRgb[1] - midRgb[1]) * ((tone - 0.5) * 2);
        let bBase = tone < 0.5
          ? baseRgb[2] + (midRgb[2] - baseRgb[2]) * (tone * 2)
          : midRgb[2] + (hiRgb[2] - midRgb[2]) * ((tone - 0.5) * 2);

        let shade = ao * ndotl * groutMask;
        if (input.styleId === 'clay') {
          rBase = rBase * 0.8 + 240 * 0.2;
          gBase = gBase * 0.8 + 225 * 0.2;
          bBase = bBase * 0.8 + 215 * 0.2;
          shade = 0.84 + 0.18 * ndotl * groutMask;
        } else if (input.styleId === 'watercolor') {
          const grain = (((x * 13 + y * 29) % 11) - 5) * 1.4;
          rBase = rBase * 0.84 + 244 * 0.16 + grain;
          gBase = gBase * 0.84 + 236 * 0.16 + grain;
          bBase = bBase * 0.84 + 224 * 0.16 + grain;
        } else if (input.styleId === 'cyberpunk' && (isGrout || ((x % 16 === 0 || y % 16 === 0) && t > 0.45))) {
          rBase = rBase * 0.35 + styleAccRgb[0] * 0.65;
          gBase = gBase * 0.35 + styleAccRgb[1] * 0.65;
          bBase = bBase * 0.35 + styleAccRgb[2] * 0.65;
          shade = 1.15;
        } else if (input.styleId === 'dark') {
          shade = Math.pow(Math.max(0.2, shade), 1.32);
        } else if (input.styleId === 'isometric' && ((x + y) % 16 === 0 || (x - y + mapSize) % 16 === 0)) {
          shade *= 0.84;
        } else if (input.styleId === 'realistis') {
          // Subtle Blinn-Phong PBR specular glint on raised micro-normals
          const spec = Math.pow(Math.max(0, rawNdotL), 10) * 0.28;
          rBase += spec * 255;
          gBase += spec * 245;
          bBase += spec * 228;
        }

        out[idx] = clampByte(rBase * shade * tempR);
        out[idx + 1] = clampByte(gBase * shade * tempG);
        out[idx + 2] = clampByte(bBase * shade * tempB);
        out[idx + 3] = 255;
      }
    }

    const dataUrl = encodeRgbaToCrispDataUrl(mapSize, mapSize, out, renderingMode);
    return {
      id: `tex_${effectiveSeed.toString(36)}`,
      kind: 'texture',
      prompt: input.prompt,
      styleId: input.styleId,
      artStyle,
      renderingMode,
      width: mapSize,
      height: mapSize,
      rgba: out,
      dataUrl,
      seed: effectiveSeed,
      salt: input.salt,
      profile,
      paletteHex: [baseHex, midHex, highlightHex, ...styleSpec.palette.slice(0, 3)],
      sourceLabel: renderingMode === 'pixel-grid'
        ? `Tileable Surface · Pixel (${mapSize}x${mapSize}) · ${creativePlan.variantSignature}`
        : `PBR Ground Surface · ${styleSpec.label} (${mapSize}x${mapSize}) · ${creativePlan.variantSignature}`,
      variationSignature: creativePlan.variantSignature,
      variationDirection: formatCreativeVariationBrief(creativePlan, { compact: true }),
    };
  } finally {
    maps.dispose();
  }
}

export interface GeneratedIllustrationAssetResult {
  id: string;
  kind: 'illustration';
  prompt: string;
  styleId: ArtStyleId;
  illustrationStyle: IllustrationStyleId;
  subject: IllustrationSubject;
  artStyle: ArtStyle;
  renderingMode: 'continuous' | 'pixel-grid';
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  dataUrl: string;
  seed: number;
  salt: number;
  paletteHex: string[];
  sourceLabel: string;
  variationSignature: string;
  variationDirection: string;
}

/**
 * Generates non-pixel multi-style concept illustrations (oil impasto, watercolor, anime cel,
 * sumi-e ink, comic halftone, stained glass, synthwave, low-poly, PBR atmospheric, etc.)
 * across landscapes, vehicles, creatures, weapons, architecture, characters, and abstract art.
 */
export function generateProceduralIllustrationAsset(input: {
  prompt: string;
  styleId: ArtStyleId;
  illustrationStyle?: IllustrationStyleId;
  seed: number;
  salt: number;
  aspectRatio?: StudioAspectRatio;
}): GeneratedIllustrationAssetResult {
  const aspect = input.aspectRatio ?? '16:9';
  const dims = getSceneDimensionsForAspect(aspect, 480);
  const art = generateProceduralIllustration({
    prompt: input.prompt,
    style: input.illustrationStyle,
    engineStyleId: input.styleId,
    seed: input.seed,
    variationSalt: input.salt,
    width: dims.width,
    height: dims.height,
  });
  const dataUrl = encodeRgbaToCrispDataUrl(art.width, art.height, art.rgba, art.renderingMode);
  return {
    id: `ill_${art.seed.toString(36)}`,
    kind: 'illustration',
    prompt: input.prompt,
    styleId: input.styleId,
    illustrationStyle: art.style,
    subject: art.subject,
    artStyle: ENGINE_TO_ART_STYLE[input.styleId] ?? 'anime_cel',
    renderingMode: art.renderingMode,
    width: art.width,
    height: art.height,
    rgba: art.rgba,
    dataUrl,
    seed: art.seed,
    salt: input.salt,
    paletteHex: art.paletteHex,
    sourceLabel: `Illustration Studio · ${art.styleLabel} · ${art.subject} (${art.width}x${art.height})`,
    variationSignature: art.signature,
    variationDirection: `${art.styleLabel} · ${art.compositionLabel} · ${art.biome.replace(/_/g, ' ')}`,
  };
}

export function generateProceduralSpriteAsset(input: {
  prompt: string;
  styleId: ArtStyleId;
  seed: number;
  salt: number;
  size?: 64 | 128 | 256;
  transparentBackground?: boolean;
}): GeneratedSpriteAssetResult {
  const artStyle = ENGINE_TO_ART_STYLE[input.styleId] ?? 'anime_cel';
  const pixelStyle = isPixelArtStyleId(input.styleId);
  const targetSize: 64 | 128 | 256 = pixelStyle ? (input.size ?? 64) : 256;
  const basePrompt = input.prompt.trim() || 'Hero guardian character game sprite';
  const creativePlan = buildCreativeVariationPlan({
    prompt: basePrompt,
    seed: Number.isSafeInteger(input.seed) ? input.seed : (input.seed >>> 0),
    variationIndex: Math.max(0, Math.floor(input.salt)) >>> 0,
    styleId: input.styleId,
  });
  const variationDirection = formatCreativeVariationBrief(creativePlan, { compact: true });
  const variationPrompt = basePrompt.length + variationDirection.length + 40 <= 8_192
    ? basePrompt + '\\n\\nCREATIVE VARIATION DIRECTION: ' + variationDirection
    : basePrompt;
  const created = createForgedImageFromPrompt({
    // Feed the variation plan into the actual raster renderer, not only its label.
    prompt: variationPrompt,
    context: {
      ...DEFAULT_GENERATION_CONTEXT,
      ArtStyle: artStyle,
    },
    seed: input.seed,
    salt: input.salt,
    size: targetSize,
    transparentBackground: input.transparentBackground ?? true,
  });
  const styleSpec = getStyleSpec(created.styleId);
  return {
    id: created.id,
    kind: 'sprite',
    prompt: input.prompt,
    styleId: created.styleId,
    artStyle,
    renderingMode: created.renderingMode,
    width: created.width,
    height: created.height,
    rgba: created.rgba,
    dataUrl: created.dataUrl,
    seed: created.seed,
    salt: created.salt,
    forgedAsset: created,
    sourceLabel: created.renderingMode === 'pixel-grid'
      ? `Sprite Forge · Pixel (${created.width}x${created.height}) · ${creativePlan.variantSignature}`
      : `Sprite Forge · ${styleSpec.label} (${created.width}x${created.height}) · ${creativePlan.variantSignature}`,
    variationSignature: creativePlan.variantSignature,
    variationDirection: formatCreativeVariationBrief(creativePlan, { compact: true }),
  };
}

export interface StarterAssetSpec {
  slotId: LiveGameplaySlotId;
  label: string;
  assetKind: 'scene' | 'sprite' | 'texture' | 'hud' | 'vfx' | 'audio';
  prompt: string;
}

export function buildStarterAssetSpecs(
  conceptPrompt: string,
  dimension: '2D' | '2.5D' | '3D' = '2.5D',
): StarterAssetSpec[] {
  const clean = conceptPrompt.trim() || 'Lantern Guardian defending misty bamboo sanctum';
  const specs: StarterAssetSpec[] = [
    {
      slotId: '2d_backdrop',
      label: 'Arena Scene Backdrop',
      assetKind: 'scene',
      prompt: `${clean}, wide game environment backdrop with layered depth and atmospheric sky`,
    },
    {
      slotId: '3d_texture',
      label: 'Ground Surface Texture',
      assetKind: 'texture',
      prompt: `${clean}, seamless ground terrain surface texture, rich natural detail`,
    },
    {
      slotId: '2d_hero',
      label: 'Hero Sprite',
      assetKind: 'sprite',
      prompt: `${clean}, main hero playable character, crisp full silhouette`,
    },
    {
      slotId: '2d_enemy',
      label: 'Enemy / Boss Sprite',
      assetKind: 'sprite',
      prompt: `${clean}, rival guardian boss enemy creature, strong silhouette`,
    },
    {
      slotId: '2d_companion',
      label: 'Companion Sprite',
      assetKind: 'sprite',
      prompt: `${clean}, friendly glowing spirit companion ally`,
    },
    {
      slotId: 'ui_hud',
      label: 'HUD Theme Accent',
      assetKind: 'hud',
      prompt: `${clean}, luminous HUD theme relic accent`,
    },
    {
      slotId: 'vfx_effect',
      label: 'VFX Particle Spec',
      assetKind: 'vfx',
      prompt: `${clean}, energy sparks and ambient particles`,
    },
    {
      slotId: 'audio_bgm',
      label: 'Music Track (BGM)',
      assetKind: 'audio',
      prompt: `${clean}, ${dimension === '3D' ? 'expansive adventure' : 'energetic game'} background music loop`,
    },
    {
      slotId: 'audio_sfx',
      label: 'Action SFX',
      assetKind: 'audio',
      prompt: `${clean}, crisp action hit and collect sound effect jingle`,
    },
  ];
  return specs;
}
