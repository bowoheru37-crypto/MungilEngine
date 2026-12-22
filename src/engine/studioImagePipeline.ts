import { getStyleSpec } from './artStyles.ts';
import { createForgedImageFromPrompt, encodeRgbaToCrispDataUrl, type ForgedImageAsset } from './imageForge.ts';
import { DEFAULT_GENERATION_CONTEXT } from './generators.ts';
import { createProceduralPbrSurfaceMaps, type ProceduralSurfaceProfile } from './proceduralSurfaceMaterials.ts';
import { clampByte, parseHexRgb } from './runtime/core.ts';
import { composeProceduralScene, type SceneCompositionOptions } from './sceneCompositor.ts';
import type { ArtStyle, ArtStyleId } from './types.ts';
import type { LiveGameplaySlotId } from './liveAssetBridge.ts';

export type ImageAssetKind = 'scene' | 'sprite';
export type StudioAspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

export const ENGINE_TO_ART_STYLE: Readonly<Record<ArtStyleId, ArtStyle>> = Object.freeze({
  pixel: 'pixel_art',
  retro: 'retro_8bit',
  anime: 'anime_cel',
  clay: 'clay_pastel',
  cyberpunk: 'cyberpunk_neon',
  dark: 'dark_gothic',
  flat: 'flat_vector',
  watercolor: 'watercolor_hand',
  isometric: 'isometric_tactical',
  vector: 'flat_vector',
  realistis: 'semi_realistic_pbr',
  raycast: 'retro_raycast',
});

export const ART_STYLE_TO_ENGINE: Readonly<Record<ArtStyle, ArtStyleId>> = Object.freeze({
  pixel_art: 'pixel',
  retro_8bit: 'retro',
  anime_cel: 'anime',
  clay_pastel: 'clay',
  cyberpunk_neon: 'cyberpunk',
  dark_gothic: 'dark',
  flat_vector: 'flat',
  watercolor_hand: 'watercolor',
  isometric_tactical: 'isometric',
  lowpoly_3d: 'vector',
  semi_realistic_pbr: 'realistis',
  retro_raycast: 'raycast',
});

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
}): string {
  const clean = input.prompt.trim();
  const styleDirective = getArtStylePromptDirective(input.styleId);
  if (input.kind === 'scene') {
    return [
      clean,
      `Game environment scene backdrop`,
      `Art style: ${styleDirective}`,
      `Composition: wide environmental depth with distinct sky, far background, midground landmarks, playable ground plane, and atmospheric lighting; no isolated UI icons or text`,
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

  const scene = composeProceduralScene({
    prompt: input.prompt.trim() || 'Misty bamboo sanctum sunset environment',
    seed: effectiveSeed,
    width,
    height,
    artStyle: artStyle as SceneCompositionOptions['artStyle'],
  });
  const dataUrl = encodeRgbaToCrispDataUrl(scene.width, scene.height, scene.rgba, renderingMode);
  const styleSpec = getStyleSpec(input.styleId);

  return {
    id: `scene_${effectiveSeed.toString(36)}`,
    kind: 'scene',
    prompt: input.prompt,
    styleId: input.styleId,
    artStyle,
    renderingMode,
    width: scene.width,
    height: scene.height,
    rgba: scene.rgba,
    dataUrl,
    seed: effectiveSeed,
    salt: input.salt,
    objectCount: scene.objects.length,
    layers: scene.layers,
    paletteHex: styleSpec.palette.slice(0, 6),
    sourceLabel: renderingMode === 'pixel-grid'
      ? `Scene Compositor · Pixel (${scene.width}x${scene.height})`
      : `Scene Compositor · ${styleSpec.label} (${scene.width}x${scene.height})`,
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
}

function inferGroundProfileAndColors(
  prompt: string,
  styleSpec: ReturnType<typeof getStyleSpec>,
): { profile: ProceduralSurfaceProfile; baseHex: string; midHex: string; highlightHex: string } {
  const lower = prompt.toLowerCase();
  const p = styleSpec.palette;
  if (/sand|desert|dune|beach|coast/.test(lower)) {
    return { profile: 'stone', baseHex: '#9c7848', midHex: '#c8a66b', highlightHex: '#e8d09f' };
  }
  if (/snow|ice|frost|glacier|tundra/.test(lower)) {
    return { profile: 'neutral', baseHex: '#9eb6cc', midHex: '#d2e2ef', highlightHex: '#f1f7fc' };
  }
  if (/lava|volcan|obsidian|magma|ember/.test(lower)) {
    return { profile: 'stone', baseHex: '#251a1d', midHex: '#4b2a25', highlightHex: '#d95b26' };
  }
  if (/cyber|neon|metal|mech|steel|grid|sci-fi|tech/.test(lower)) {
    return { profile: 'metal', baseHex: p[0] || '#171f2e', midHex: p[2] || '#2b3a54', highlightHex: p[5] || '#22d3ee' };
  }
  const hasGreenery = /bamboo|moss|grass|forest|jungle|meadow|garden|leaf/.test(lower);
  const hasStone = /stone|dungeon|ruin|temple|cobble|marble|brick|castle|sanctum/.test(lower);
  if (hasStone && hasGreenery) {
    return { profile: 'stone', baseHex: '#37483e', midHex: '#5a6f5e', highlightHex: '#89a087' };
  }
  if (hasStone) {
    return { profile: 'stone', baseHex: '#434c54', midHex: '#6c767d', highlightHex: '#9da7aa' };
  }
  if (hasGreenery) {
    return { profile: 'leather', baseHex: '#2f4634', midHex: '#506f50', highlightHex: '#84a474' };
  }
  return {
    profile: 'stone',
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
  const styleSpec = getStyleSpec(input.styleId);
  const { profile, baseHex, midHex, highlightHex } = inferGroundProfileAndColors(input.prompt, styleSpec);
  const baseRgb = parseHexRgb(baseHex);
  const midRgb = parseHexRgb(midHex);
  const hiRgb = parseHexRgb(highlightHex);
  const lower = input.prompt.toLowerCase();
  const isStoneGrid = /stone|cobble|tile|brick|temple|ruin|dungeon|sanctum|cyber|grid/.test(lower);

  const maps = createProceduralPbrSurfaceMaps({
    seed: effectiveSeed,
    size: mapSize,
    profile,
    reliefStrength: isStoneGrid ? 0.28 : 0.2,
  });

  try {
    const out = new Uint8ClampedArray(mapSize * mapSize * 4);
    const baseData = maps.baseColorMap.image.data as Uint8Array;
    const normalData = maps.normalMap.image.data as Uint8Array;
    const aoData = maps.aoMap.image.data as Uint8Array;
    const lightX = -0.52;
    const lightY = -0.46;
    const lightZ = 0.72;

    for (let y = 0; y < mapSize; y++) {
      for (let x = 0; x < mapSize; x++) {
        const idx = (y * mapSize + x) * 4;
        const lum = ((baseData[idx]! * 0.299 + baseData[idx + 1]! * 0.587 + baseData[idx + 2]! * 0.114) / 255 - 0.88) / 0.12;
        const t = Math.max(0, Math.min(1, lum));
        const ao = 0.58 + 0.42 * (aoData[idx]! / 255);
        const nx = (normalData[idx]! / 255) * 2 - 1;
        const ny = (normalData[idx + 1]! / 255) * 2 - 1;
        const nz = (normalData[idx + 2]! / 255) * 2 - 1;
        const ndotl = Math.max(0.5, Math.min(1.25, 0.78 + (nx * lightX + ny * lightY + nz * lightZ) * 0.42));

        // Optional seamless stone/tile grout bevel for architectural/sanctum ground prompts.
        let groutMask = 1;
        if (isStoneGrid) {
          const tileCount = 4;
          const u = ((x / mapSize) * tileCount) % 1;
          const row = Math.floor((y / mapSize) * tileCount);
          const uOff = (u + (row % 2) * 0.5) % 1;
          const v = ((y / mapSize) * tileCount) % 1;
          const edge = Math.min(uOff, 1 - uOff, v, 1 - v);
          if (edge < 0.045) groutMask = 0.56 + (edge / 0.045) * 0.44;
          else if (edge < 0.085) groutMask = 1.07;
        }

        // Quantize tonal bands only in pixel-grid mode to respect selected art style.
        const tone = pixelStyle ? Math.round(t * 4) / 4 : t;
        const rBase = tone < 0.5
          ? baseRgb[0] + (midRgb[0] - baseRgb[0]) * (tone * 2)
          : midRgb[0] + (hiRgb[0] - midRgb[0]) * ((tone - 0.5) * 2);
        const gBase = tone < 0.5
          ? baseRgb[1] + (midRgb[1] - baseRgb[1]) * (tone * 2)
          : midRgb[1] + (hiRgb[1] - midRgb[1]) * ((tone - 0.5) * 2);
        const bBase = tone < 0.5
          ? baseRgb[2] + (midRgb[2] - baseRgb[2]) * (tone * 2)
          : midRgb[2] + (hiRgb[2] - midRgb[2]) * ((tone - 0.5) * 2);

        const shade = ao * ndotl * groutMask;
        out[idx] = clampByte(rBase * shade);
        out[idx + 1] = clampByte(gBase * shade);
        out[idx + 2] = clampByte(bBase * shade);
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
        ? `Tileable Surface · Pixel (${mapSize}x${mapSize})`
        : `PBR Ground Surface · ${styleSpec.label} (${mapSize}x${mapSize})`,
    };
  } finally {
    maps.dispose();
  }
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
  const created = createForgedImageFromPrompt({
    prompt: input.prompt.trim() || 'Hero guardian character game sprite',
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
      ? `Sprite Forge · Pixel (${created.width}x${created.height})`
      : `Sprite Forge · ${styleSpec.label} (${created.width}x${created.height})`,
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
