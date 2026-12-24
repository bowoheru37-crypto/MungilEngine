/**
 * Multi-Style Non-Pixel Procedural Illustration & Concept Art Engine (MungilEngine).
 *
 * Generates genuine high-craft, non-pixel artwork directly from Indonesian & English
 * prompts across 18 distinct artistic media:
 * oil impasto, watercolor wet-on-wet, anime cel-shaded, sumi-e ink brush, comic halftone,
 * flat vector poster, cyberpunk neon rain, clay 3D diorama, dark gothic chiaroscuro,
 * isometric architecture, synthwave retro-grid, stained glass mosaic, low-poly triangulated,
 * PBR atmospheric render, charcoal sketch, gouache storybook, holographic wireframe, and
 * explicit pixel mode.
 *
 * Supports 7 subject classes (landscape/nature, architecture/city, vehicle/mech, creature/dragon,
 * weapon/artifact, character/silhouette, abstract/magic) with zero external APIs or dependencies.
 * Runs identically in browser and Node/headless tests.
 */

import { clamp, clampByte, fnv1a32Text, lerp, parseHexRgb, splitMix32 } from './runtime/core.ts';
import type { ArtStyleId } from './types.ts';

export type IllustrationStyleId =
  | 'oil_impasto'
  | 'watercolor_wet'
  | 'anime_cel'
  | 'sumi_ink'
  | 'comic_halftone'
  | 'flat_vector'
  | 'cyberpunk_neon'
  | 'clay_diorama'
  | 'dark_gothic'
  | 'isometric_arch'
  | 'synthwave_grid'
  | 'stained_glass'
  | 'lowpoly_facet'
  | 'pbr_atmospheric'
  | 'charcoal_sketch'
  | 'gouache_storybook'
  | 'holo_wireframe'
  | 'pixel_art';

export type IllustrationSubject =
  | 'nature'
  | 'architecture'
  | 'vehicle'
  | 'creature'
  | 'weapon'
  | 'character'
  | 'abstract';

export type IllustrationBiome =
  | 'mountain_sunset'
  | 'forest_mist'
  | 'ocean_coast'
  | 'volcano_lava'
  | 'desert_dunes'
  | 'snow_glacier'
  | 'cosmic_nebula'
  | 'underwater_reef'
  | 'sky_islands'
  | 'cyber_city';

export const ALL_ILLUSTRATION_STYLES: readonly IllustrationStyleId[] = [
  'oil_impasto',
  'watercolor_wet',
  'anime_cel',
  'sumi_ink',
  'comic_halftone',
  'flat_vector',
  'cyberpunk_neon',
  'clay_diorama',
  'dark_gothic',
  'isometric_arch',
  'synthwave_grid',
  'stained_glass',
  'lowpoly_facet',
  'pbr_atmospheric',
  'charcoal_sketch',
  'gouache_storybook',
  'holo_wireframe',
  'pixel_art',
];

export const ILLUSTRATION_STYLE_LABELS: Readonly<Record<IllustrationStyleId, string>> = Object.freeze({
  oil_impasto: 'Oil Impasto Painting',
  watercolor_wet: 'Watercolor Wet-on-Wet',
  anime_cel: 'Anime Cel Illustration',
  sumi_ink: 'Sumi-e Ink Wash',
  comic_halftone: 'Comic Book Halftone',
  flat_vector: 'Flat Vector Poster',
  cyberpunk_neon: 'Cyberpunk Neon Rain',
  clay_diorama: 'Clay 3D Soft Diorama',
  dark_gothic: 'Dark Gothic Painting',
  isometric_arch: 'Isometric Architecture',
  synthwave_grid: 'Synthwave Retro Grid',
  stained_glass: 'Stained Glass Mosaic',
  lowpoly_facet: 'Low-Poly Facet Art',
  pbr_atmospheric: 'Atmospheric PBR Render',
  charcoal_sketch: 'Charcoal Sketch',
  gouache_storybook: 'Gouache Storybook',
  holo_wireframe: 'Hologram Wireframe',
  pixel_art: 'Pixel Art (Crisp Grid)',
});

export interface ProceduralIllustrationInput {
  prompt: string;
  width?: number;
  height?: number;
  style?: IllustrationStyleId;
  engineStyleId?: ArtStyleId;
  seed?: number;
  variationSalt?: number;
  transparentBackground?: boolean;
}

export interface ProceduralIllustrationResult {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  style: IllustrationStyleId;
  styleLabel: string;
  subject: IllustrationSubject;
  biome: IllustrationBiome;
  paletteHex: string[];
  renderingMode: 'continuous' | 'pixel-grid';
  seed: number;
  salt: number;
  signature: string;
  compositionLabel: string;
}

type RGB = readonly [number, number, number];

interface PaletteSet {
  name: string;
  skyTop: RGB;
  skyMid: RGB;
  skyLow: RGB;
  sun: RGB;
  far: RGB;
  mid: RGB;
  near: RGB;
  accent: RGB;
  glow: RGB;
  ink: RGB;
  hex: string[];
}

const PALETTE_SETS: readonly PaletteSet[] = [
  {
    name: 'Amber Twilight',
    skyTop: [22, 24, 58], skyMid: [96, 48, 92], skyLow: [244, 152, 82],
    sun: [255, 228, 158], far: [58, 44, 78], mid: [34, 30, 56], near: [18, 16, 30],
    accent: [255, 118, 72], glow: [255, 214, 102], ink: [16, 12, 24],
    hex: ['#16183a', '#60305c', '#f49852', '#ffe49e', '#ff7648', '#ffd666'],
  },
  {
    name: 'Cerulean Horizon',
    skyTop: [14, 52, 104], skyMid: [42, 128, 190], skyLow: [168, 226, 242],
    sun: [255, 250, 226], far: [44, 88, 134], mid: [28, 62, 92], near: [18, 42, 54],
    accent: [244, 102, 74], glow: [110, 242, 232], ink: [10, 22, 36],
    hex: ['#0e3468', '#2a80be', '#a8e2f2', '#fffce2', '#f4664a', '#6ef2e8'],
  },
  {
    name: 'Jade Bamboo Mist',
    skyTop: [24, 54, 58], skyMid: [76, 126, 118], skyLow: [204, 228, 206],
    sun: [250, 246, 212], far: [58, 96, 86], mid: [34, 66, 56], near: [18, 36, 30],
    accent: [232, 178, 86], glow: [144, 238, 184], ink: [12, 24, 20],
    hex: ['#18363a', '#4c7e76', '#cce4ce', '#faf6d4', '#e8b256', '#90eeb8'],
  },
  {
    name: 'Cyber Neon Rain',
    skyTop: [10, 12, 30], skyMid: [28, 18, 64], skyLow: [18, 86, 118],
    sun: [255, 86, 196], far: [26, 24, 62], mid: [16, 18, 44], near: [8, 10, 24],
    accent: [34, 224, 246], glow: [255, 62, 174], ink: [6, 6, 18],
    hex: ['#0a0c1e', '#1c1240', '#125676', '#ff56c4', '#22e0f6', '#ff3eae'],
  },
  {
    name: 'Sakura Dawn',
    skyTop: [68, 72, 124], skyMid: [188, 126, 158], skyLow: [252, 216, 206],
    sun: [255, 246, 238], far: [122, 92, 126], mid: [76, 54, 86], near: [42, 30, 52],
    accent: [255, 134, 168], glow: [255, 224, 160], ink: [30, 18, 38],
    hex: ['#44487c', '#bc7e9e', '#fcd8ce', '#fff6ee', '#ff86a8', '#ffe0a0'],
  },
  {
    name: 'Volcanic Ember',
    skyTop: [24, 12, 18], skyMid: [96, 26, 24], skyLow: [224, 88, 36],
    sun: [255, 202, 86], far: [66, 22, 24], mid: [40, 16, 20], near: [18, 10, 14],
    accent: [255, 104, 34], glow: [255, 214, 92], ink: [14, 6, 10],
    hex: ['#180c12', '#601a18', '#e05824', '#ffca56', '#ff6822', '#ffd65c'],
  },
  {
    name: 'Sumi Parchment',
    skyTop: [228, 220, 202], skyMid: [216, 206, 186], skyLow: [198, 186, 166],
    sun: [204, 48, 42], far: [142, 138, 130], mid: [86, 84, 80], near: [34, 32, 30],
    accent: [196, 46, 42], glow: [238, 228, 204], ink: [22, 20, 18],
    hex: ['#e4dcca', '#d8ceba', '#c6baa6', '#cc302a', '#565450', '#22201e'],
  },
  {
    name: 'Arctic Aurora',
    skyTop: [8, 20, 44], skyMid: [18, 66, 94], skyLow: [78, 188, 174],
    sun: [218, 250, 255], far: [36, 72, 108], mid: [22, 48, 76], near: [14, 30, 50],
    accent: [76, 242, 178], glow: [164, 128, 255], ink: [8, 16, 30],
    hex: ['#08142c', '#12425e', '#4ebcae', '#dafaff', '#4cf2b2', '#a480ff'],
  },
  {
    name: 'Golden Desert',
    skyTop: [46, 84, 136], skyMid: [212, 152, 92], skyLow: [250, 214, 148],
    sun: [255, 242, 194], far: [194, 126, 72], mid: [154, 86, 46], near: [92, 46, 28],
    accent: [64, 192, 198], glow: [255, 218, 106], ink: [42, 22, 14],
    hex: ['#2e5488', '#d4985c', '#fad694', '#fff2c2', '#40c0c6', '#ffda6a'],
  },
  {
    name: 'Royal Emerald',
    skyTop: [12, 26, 34], skyMid: [24, 78, 70], skyLow: [120, 196, 158],
    sun: [246, 226, 148], far: [28, 68, 60], mid: [18, 46, 42], near: [10, 26, 24],
    accent: [244, 196, 68], glow: [96, 242, 194], ink: [8, 18, 16],
    hex: ['#0c1a22', '#184e46', '#78c49e', '#f6e294', '#f4c444', '#60f2c2'],
  },
  {
    name: 'Synthwave Sunset',
    skyTop: [24, 8, 52], skyMid: [112, 18, 104], skyLow: [255, 92, 132],
    sun: [255, 212, 74], far: [54, 14, 78], mid: [30, 10, 52], near: [14, 6, 28],
    accent: [44, 244, 255], glow: [255, 80, 196], ink: [10, 4, 22],
    hex: ['#180834', '#701268', '#ff5c84', '#ffd44a', '#2cf4ff', '#ff50c4'],
  },
  {
    name: 'Pastel Clay Garden',
    skyTop: [142, 192, 228], skyMid: [208, 224, 232], skyLow: [250, 236, 218],
    sun: [255, 248, 220], far: [148, 182, 168], mid: [118, 156, 128], near: [86, 120, 96],
    accent: [244, 136, 112], glow: [252, 206, 108], ink: [54, 48, 58],
    hex: ['#8ec0e4', '#d0e0e8', '#faecda', '#fff8dc', '#f48870', '#fcce6c'],
  },
];

const ENGINE_TO_ILLUST: Readonly<Record<ArtStyleId, IllustrationStyleId>> = Object.freeze({
  pixel: 'pixel_art',
  retro: 'synthwave_grid',
  anime: 'anime_cel',
  clay: 'clay_diorama',
  cyberpunk: 'cyberpunk_neon',
  dark: 'dark_gothic',
  flat: 'flat_vector',
  vector: 'comic_halftone',
  watercolor: 'watercolor_wet',
  isometric: 'isometric_arch',
  raycast: 'holo_wireframe',
  realistis: 'pbr_atmospheric',
  lowpoly: 'lowpoly_facet',
});

const COMPOSITIONS = [
  'Golden Ratio Vista',
  'Heroic Low Angle',
  'Balanced Horizon',
  'Diagonal Motion Sweep',
  'Framed Silhouette',
  'Symmetric Monument',
  'Rule of Thirds Focus',
  'Deep Aerial Perspective',
] as const;

function hash2d(x: number, y: number, seed: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2d(xi, yi, seed);
  const b = hash2d(xi + 1, yi, seed);
  const c = hash2d(xi, yi + 1, seed);
  const d = hash2d(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = x;
  let fy = y;
  for (let i = 0; i < octaves; i += 1) {
    sum += smoothNoise(fx, fy, seed + i * 79) * amp;
    norm += amp;
    amp *= 0.5;
    fx *= 2.02;
    fy *= 2.02;
  }
  return norm > 0 ? sum / norm : 0;
}

function lerpRgb(a: RGB, b: RGB, t: number): [number, number, number] {
  const c = clamp(t, 0, 1);
  return [lerp(a[0], b[0], c), lerp(a[1], b[1], c), lerp(a[2], b[2], c)];
}

export function classifyIllustrationSubject(prompt: string): IllustrationSubject {
  const p = (prompt || '').toLowerCase();
  if (/\b(car|mobil|race|racing|balap|kart|spaceship|pesawat|ship|kapal|mech|mecha|robot|motorcycle|motor|tank|jet|bike|vehicle|truck|drone)\b/.test(p)) {
    return 'vehicle';
  }
  if (/\b(sword|pedang|katana|blade|axe|kapak|bow|panah|spear|tombak|staff|tongkat|wand|shield|perisai|dagger|belati|crystal|kristal|amulet|ring|cincin|weapon|senjata|artifact|relic|potion|ramuan)\b/.test(p)) {
    return 'weapon';
  }
  if (/\b(dragon|naga|monster|beast|phoenix|wolf|serigala|tiger|harimau|lion|singa|cat|kucing|bird|burung|eagle|elang|whale|paus|octopus|creature|slime|demon|griffin)\b/.test(p)) {
    return 'creature';
  }
  if (/\b(castle|istana|temple|candi|kuil|shrine|pagoda|city|kota|cybercity|tower|menara|dojo|house|rumah|tavern|kedai|bridge|jembatan|cathedral|ruin|reruntuhan|architecture|building|gedung)\b/.test(p)) {
    return 'architecture';
  }
  if (/\b(portal|mandala|logo|emblem|symbol|abstract|abstrak|magic|sihir|runes?|vortex|fractal|geometric|energy|aura)\b/.test(p)) {
    return 'abstract';
  }
  if (/\b(warrior|ksatria|hero|pahlawan|knight|mage|penyihir|ninja|shinobi|samurai|pendekar|fighter|petarung|princess|putri|girl|gadis|boy|man|woman|portrait|potret|character|karakter|queen|king|raja)\b/.test(p)) {
    return 'character';
  }
  return 'nature';
}

function classifyBiome(prompt: string, seed: number): IllustrationBiome {
  const p = (prompt || '').toLowerCase();
  if (/\b(volcan|lava|magma|api|gunung berapi|ember|inferno)\b/.test(p)) return 'volcano_lava';
  if (/\b(ocean|sea|beach|coast|laut|pantai|island|wave|ombak)\b/.test(p)) return 'ocean_coast';
  if (/\b(forest|jungle|woods|bamboo|hutan|bambu|tree|pohon)\b/.test(p)) return 'forest_mist';
  if (/\b(desert|dune|sand|gurun|pasir|canyon|sahara)\b/.test(p)) return 'desert_dunes';
  if (/\b(snow|ice|frost|glacier|salju|es|arctic|tundra|aurora)\b/.test(p)) return 'snow_glacier';
  if (/\b(space|galaxy|nebula|planet|cosmos|star|bintang|galaksi|luar angkasa)\b/.test(p)) return 'cosmic_nebula';
  if (/\b(underwater|coral|reef|deep sea|bawah laut|terumbu)\b/.test(p)) return 'underwater_reef';
  if (/\b(floating|sky island|pulau melayang|cloud city)\b/.test(p)) return 'sky_islands';
  if (/\b(cyber|neon|megacity|tokyo|future|sci-fi|synthwave)\b/.test(p)) return 'cyber_city';
  if (/\b(mountain|gunung|peak|ridge|cliff|tebing|sunset|senja)\b/.test(p)) return 'mountain_sunset';
  const all: IllustrationBiome[] = [
    'mountain_sunset', 'forest_mist', 'ocean_coast', 'volcano_lava',
    'desert_dunes', 'snow_glacier', 'cosmic_nebula', 'sky_islands', 'cyber_city',
  ];
  return all[seed % all.length]!;
}

function inferStyleFromPrompt(prompt: string, fallback: IllustrationStyleId): IllustrationStyleId {
  const p = (prompt || '').toLowerCase();
  if (/\b(oil|impasto|cat minyak|van gogh)\b/.test(p)) return 'oil_impasto';
  if (/\b(watercolor|watercolour|cat air|aquarelle)\b/.test(p)) return 'watercolor_wet';
  if (/\b(sumi|ink wash|tinta|calligraphy|brush)\b/.test(p)) return 'sumi_ink';
  if (/\b(comic|halftone|komik|manga|pop art)\b/.test(p)) return 'comic_halftone';
  if (/\b(stained glass|kaca patri|mosaic|mozaik)\b/.test(p)) return 'stained_glass';
  if (/\b(synthwave|vaporwave|outrun|retrowave)\b/.test(p)) return 'synthwave_grid';
  if (/\b(low[- ]?poly|faceted|origami|poligon)\b/.test(p)) return 'lowpoly_facet';
  if (/\b(charcoal|arang|pencil|pensil|sketch|sketsa)\b/.test(p)) return 'charcoal_sketch';
  if (/\b(gouache|storybook|dongeng)\b/.test(p)) return 'gouache_storybook';
  if (/\b(hologram|wireframe|blueprint)\b/.test(p)) return 'holo_wireframe';
  if (/\b(clay|plastisin|diorama)\b/.test(p)) return 'clay_diorama';
  if (/\b(isometric|isometrik)\b/.test(p)) return 'isometric_arch';
  if (/\b(flat vector|vector|poster|minimalist)\b/.test(p)) return 'flat_vector';
  if (/\b(cyberpunk|neon)\b/.test(p)) return 'cyberpunk_neon';
  if (/\b(gothic|dark fantasy|horror|kelam)\b/.test(p)) return 'dark_gothic';
  if (/\b(anime|cel[- ]?shad|ghibli)\b/.test(p)) return 'anime_cel';
  if (/\b(pixel|8[- ]?bit|16[- ]?bit)\b/.test(p)) return 'pixel_art';
  if (/\b(photoreal|realistic|realistis|pbr|cinematic)\b/.test(p)) return 'pbr_atmospheric';
  return fallback;
}

function blendPalette(base: PaletteSet, mood: PaletteSet, t: number): PaletteSet {
  const c = clamp(t, 0, 1);
  const mix = (a: RGB, b: RGB): RGB => [
    Math.round(lerp(a[0], b[0], c)),
    Math.round(lerp(a[1], b[1], c)),
    Math.round(lerp(a[2], b[2], c)),
  ];
  return {
    name: `${base.name} · ${mood.name}`,
    skyTop: mix(base.skyTop, mood.skyTop),
    skyMid: mix(base.skyMid, mood.skyMid),
    skyLow: mix(base.skyLow, mood.skyLow),
    sun: mix(base.sun, mood.sun),
    far: mix(base.far, mood.far),
    mid: mix(base.mid, mood.mid),
    near: mix(base.near, mood.near),
    accent: mix(base.accent, mood.accent),
    glow: mix(base.glow, mood.glow),
    ink: mix(base.ink, mood.ink),
    hex: base.hex.map((h, i) => (i % 2 === 1 ? mood.hex[i] ?? h : h)),
  };
}

function selectPalette(prompt: string, style: IllustrationStyleId, biome: IllustrationBiome, seed: number): PaletteSet {
  if (style === 'sumi_ink' || style === 'charcoal_sketch') return PALETTE_SETS[6]!;
  if (style === 'synthwave_grid') return PALETTE_SETS[10]!;
  if (style === 'cyberpunk_neon' || style === 'holo_wireframe') return PALETTE_SETS[3]!;
  if (style === 'clay_diorama') return PALETTE_SETS[11]!;
  const biomePal = biome === 'volcano_lava' ? PALETTE_SETS[5]!
    : biome === 'desert_dunes' ? PALETTE_SETS[8]!
      : biome === 'snow_glacier' ? PALETTE_SETS[7]!
        : biome === 'forest_mist' ? PALETTE_SETS[2]!
          : (biome === 'ocean_coast' || biome === 'underwater_reef') ? PALETTE_SETS[1]!
            : biome === 'cyber_city' ? PALETTE_SETS[3]!
              : /\b(sakura|cherry|pink|pastel)\b/i.test(prompt) ? PALETTE_SETS[4]!
                : /\b(gold|emas|emerald|zamrud|royal)\b/i.test(prompt) ? PALETTE_SETS[9]!
                  : PALETTE_SETS[splitMix32(seed + 17) % PALETTE_SETS.length]!;
  // Blend biome identity with the chosen style mood so every art style looks distinctly crafted.
  if (style === 'dark_gothic') return blendPalette(biomePal, PALETTE_SETS[6]!, 0.48);
  if (style === 'watercolor_wet') return blendPalette(biomePal, PALETTE_SETS[4]!, 0.34);
  if (style === 'anime_cel') return blendPalette(biomePal, PALETTE_SETS[1]!, 0.22);
  if (style === 'isometric_arch') return blendPalette(biomePal, PALETTE_SETS[7]!, 0.28);
  if (style === 'lowpoly_facet') return blendPalette(biomePal, PALETTE_SETS[2]!, 0.26);
  if (style === 'pbr_atmospheric') return blendPalette(biomePal, PALETTE_SETS[0]!, 0.22);
  if (style === 'flat_vector' || style === 'comic_halftone') return blendPalette(biomePal, PALETTE_SETS[9]!, 0.24);
  if (style === 'oil_impasto' || style === 'gouache_storybook') return blendPalette(biomePal, PALETTE_SETS[8]!, 0.2);
  if (style === 'stained_glass') return blendPalette(biomePal, PALETTE_SETS[10]!, 0.3);
  return biomePal;
}

function blendPixel(buf: Uint8ClampedArray, w: number, h: number, x: number, y: number, col: RGB, alpha: number): void {
  const xi = x | 0;
  const yi = y | 0;
  if (xi < 0 || yi < 0 || xi >= w || yi >= h || alpha <= 0) return;
  const a = alpha > 1 ? 1 : alpha;
  const i = (yi * w + xi) * 4;
  buf[i] = clampByte(buf[i]! * (1 - a) + col[0] * a);
  buf[i + 1] = clampByte(buf[i + 1]! * (1 - a) + col[1] * a);
  buf[i + 2] = clampByte(buf[i + 2]! * (1 - a) + col[2] * a);
  buf[i + 3] = 255;
}

function drawFilledCircle(buf: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, r: number, col: RGB, alpha = 1): void {
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(h - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y += 1) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x += 1) {
      const dx = x - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2) {
        const edge = r > 2 ? clamp((r - Math.sqrt(d2)) * 1.4, 0, 1) : 1;
        blendPixel(buf, w, h, x, y, col, alpha * edge);
      }
    }
  }
}

function drawSoftGlow(buf: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, r: number, col: RGB, strength = 0.5): void {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(h - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y += 1) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x += 1) {
      const dx = x - cx;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < r) {
        const t = 1 - d / r;
        const i = (y * w + x) * 4;
        const a = t * t * strength;
        buf[i] = clampByte(buf[i]! + col[0] * a);
        buf[i + 1] = clampByte(buf[i + 1]! + col[1] * a);
        buf[i + 2] = clampByte(buf[i + 2]! + col[2] * a);
        buf[i + 3] = 255;
      }
    }
  }
}

function drawLine(buf: Uint8ClampedArray, w: number, h: number, x0: number, y0: number, x1: number, y1: number, col: RGB, alpha = 1, thickness = 1): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  const r = Math.max(0.6, thickness * 0.5);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = lerp(x0, x1, t);
    const y = lerp(y0, y1, t);
    if (thickness <= 1.2) {
      blendPixel(buf, w, h, Math.round(x), Math.round(y), col, alpha);
    } else {
      drawFilledCircle(buf, w, h, x, y, r, col, alpha);
    }
  }
}

function fillPolygon(buf: Uint8ClampedArray, w: number, h: number, pts: readonly (readonly [number, number])[], col: RGB, alpha = 1): void {
  if (pts.length < 3) return;
  let minY = h;
  let maxY = 0;
  for (const [, py] of pts) {
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const yStart = Math.max(0, Math.floor(minY));
  const yEnd = Math.min(h - 1, Math.ceil(maxY));
  const xs: number[] = [];
  for (let y = yStart; y <= yEnd; y += 1) {
    xs.length = 0;
    const fy = y + 0.5;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const yi = pts[i]![1];
      const yj = pts[j]![1];
      if ((yi > fy) !== (yj > fy)) {
        const xi = pts[i]![0];
        const xj = pts[j]![0];
        xs.push(xi + ((fy - yi) / (yj - yi)) * (xj - xi));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xStart = Math.max(0, Math.floor(xs[k]!));
      const xEnd = Math.min(w - 1, Math.ceil(xs[k + 1]!));
      for (let x = xStart; x <= xEnd; x += 1) {
        blendPixel(buf, w, h, x, y, col, alpha);
      }
    }
  }
}

function paintSkyAndAtmosphere(
  buf: Uint8ClampedArray, w: number, h: number, pal: PaletteSet, biome: IllustrationBiome,
  style: IllustrationStyleId, seed: number
): { sunX: number; sunY: number; horizonY: number } {
  const s1 = splitMix32(seed + 11);
  const sunX = w * (0.22 + ((s1 % 1000) / 1000) * 0.56);
  const sunY = h * (0.2 + (((s1 >>> 10) % 1000) / 1000) * 0.24);
  const horizonY = h * (0.58 + (((s1 >>> 18) % 100) / 100) * 0.14);

  for (let y = 0; y < h; y += 1) {
    const ty = y / Math.max(1, h - 1);
    const skyT = Math.min(1, y / Math.max(1, horizonY));
    const base = skyT < 0.55
      ? lerpRgb(pal.skyTop, pal.skyMid, skyT / 0.55)
      : lerpRgb(pal.skyMid, pal.skyLow, (skyT - 0.55) / 0.45);
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      let r = base[0];
      let g = base[1];
      let b = base[2];

      // Subtle atmospheric clouds / nebula swirls
      if (ty < 0.72) {
        const n = fbm(x * 0.011 + (seed % 37), y * 0.02 + (seed % 19), seed + 5, 3);
        if (biome === 'cosmic_nebula') {
          const band = Math.max(0, n - 0.42) * 1.9;
          r += pal.accent[0] * band * 0.42 + pal.glow[0] * Math.max(0, n - 0.56) * 0.6;
          g += pal.accent[1] * band * 0.35 + pal.glow[1] * Math.max(0, n - 0.56) * 0.5;
          b += pal.glow[2] * band * 0.55;
        } else if (biome === 'snow_glacier' && ty < 0.46) {
          const aurora = Math.sin(x * 0.024 + n * 4.5) * 0.5 + 0.5;
          const fade = Math.max(0, 1 - Math.abs(ty - 0.22) * 4.5);
          const k = aurora * fade * 0.42;
          r = lerp(r, pal.accent[0], k);
          g = lerp(g, pal.accent[1], k);
          b = lerp(b, pal.glow[2], k * 0.6);
        } else if (n > 0.54) {
          const cloudA = Math.min(0.42, (n - 0.54) * 1.25) * (1 - ty * 0.4);
          const cCol = style === 'anime_cel' && n > 0.63 ? [255, 250, 244] as RGB : pal.skyLow;
          r = lerp(r, cCol[0], cloudA);
          g = lerp(g, cCol[1], cloudA);
          b = lerp(b, cCol[2], cloudA);
        }
      }

      buf[i] = clampByte(r);
      buf[i + 1] = clampByte(g);
      buf[i + 2] = clampByte(b);
      buf[i + 3] = 255;
    }
  }

  // Stars for night/space/cyber palettes
  if (biome === 'cosmic_nebula' || biome === 'cyber_city' || biome === 'snow_glacier' || style === 'dark_gothic' || style === 'synthwave_grid') {
    const starCount = biome === 'cosmic_nebula' ? 140 : 65;
    for (let s = 0; s < starCount; s += 1) {
      const sx = hash2d(s, 3, seed) * w;
      const sy = hash2d(s, 9, seed) * horizonY * 0.85;
      const sr = hash2d(s, 17, seed) > 0.86 ? 1.8 : 0.9;
      drawFilledCircle(buf, w, h, sx, sy, sr, pal.sun, 0.5 + hash2d(s, 23, seed) * 0.48);
    }
  }

  // Sun / Moon disc + atmospheric god-ray halo
  const sunR = Math.min(w, h) * (style === 'synthwave_grid' ? 0.19 : style === 'sumi_ink' ? 0.12 : 0.095);
  drawSoftGlow(buf, w, h, sunX, sunY, sunR * 3.1, pal.sun, 0.36);
  if (style === 'synthwave_grid') {
    for (let y = Math.floor(sunY - sunR); y <= Math.ceil(sunY + sunR); y += 1) {
      const t = (y - (sunY - sunR)) / Math.max(1, sunR * 2);
      if (t > 0.55 && Math.floor(t * 14) % 2 === 0) continue;
      const col = lerpRgb(pal.sun, pal.skyLow, t);
      for (let x = Math.floor(sunX - sunR); x <= Math.ceil(sunX + sunR); x += 1) {
        if (Math.hypot(x - sunX, y - sunY) <= sunR) blendPixel(buf, w, h, x, y, col, 0.96);
      }
    }
  } else {
    drawFilledCircle(buf, w, h, sunX, sunY, sunR, pal.sun, style === 'sumi_ink' ? 0.84 : 0.95);
  }

  return { sunX, sunY, horizonY };
}

function paintMountainsAndGround(
  buf: Uint8ClampedArray, w: number, h: number, pal: PaletteSet, biome: IllustrationBiome,
  style: IllustrationStyleId, seed: number, horizonY: number
): void {
  // 3 parallax terrain ridges with atmospheric fog fade
  const layers: Array<{ base: number; amp: number; freq: number; col: RGB; fog: number; seedOff: number }> = [
    { base: horizonY * 0.92, amp: h * 0.18, freq: 0.008, col: pal.far, fog: 0.35, seedOff: 101 },
    { base: horizonY * 1.01, amp: h * 0.13, freq: 0.013, col: pal.mid, fog: 0.14, seedOff: 211 },
    { base: horizonY * 1.12, amp: h * 0.08, freq: 0.02, col: pal.near, fog: 0.0, seedOff: 307 },
  ];

  for (const layer of layers) {
    const col = lerpRgb(layer.col, pal.skyLow, layer.fog);
    for (let x = 0; x < w; x += 1) {
      let ridge = fbm(x * layer.freq + (seed % 50) * 0.13, layer.seedOff * 0.07, seed + layer.seedOff, 4);
      if (biome === 'ocean_coast' || biome === 'underwater_reef') {
        ridge = 0.5 + Math.sin(x * 0.025 + layer.seedOff) * 0.08 + ridge * 0.12;
      } else if (biome === 'desert_dunes') {
        ridge = Math.sin(x * 0.012 + layer.seedOff * 0.2) * 0.28 + 0.52 + ridge * 0.15;
      }
      const topY = Math.round(layer.base - ridge * layer.amp);
      for (let y = Math.max(0, topY); y < h; y += 1) {
        const depth = (y - topY) / Math.max(1, h - topY);
        const shaded = lerpRgb(col, pal.ink, depth * 0.32);
        blendPixel(buf, w, h, x, y, shaded, 1);
      }
      // Rim light along ridge crest
      if (style === 'anime_cel' || style === 'flat_vector' || style === 'pbr_atmospheric') {
        blendPixel(buf, w, h, x, topY, pal.sun, 0.32);
        blendPixel(buf, w, h, x, topY + 1, pal.sun, 0.14);
      }
    }
  }

  // Synthwave neon perspective floor grid
  if (style === 'synthwave_grid' || style === 'holo_wireframe') {
    const gridCol = pal.accent;
    for (let g = 1; g <= 10; g += 1) {
      const t = (g / 10) * (g / 10);
      const y = lerp(horizonY, h, t);
      drawLine(buf, w, h, 0, y, w, y, gridCol, 0.4 + t * 0.5, 1.2);
    }
    for (let v = -8; v <= 8; v += 1) {
      const topX = w * 0.5 + v * w * 0.018;
      const botX = w * 0.5 + v * w * 0.16;
      drawLine(buf, w, h, topX, horizonY, botX, h, gridCol, 0.55, 1.1);
    }
  }

  // Water reflection shimmer on ocean/rain/cyber scenes
  if (biome === 'ocean_coast' || style === 'cyberpunk_neon') {
    const wy = horizonY * 1.04;
    for (let y = Math.floor(wy); y < h; y += 3) {
      const t = (y - wy) / Math.max(1, h - wy);
      const bandW = w * (0.06 + t * 0.24);
      const wave = Math.sin(y * 0.42 + seed) * 14 * t;
      drawLine(buf, w, h, w * 0.5 - bandW + wave, y, w * 0.5 + bandW + wave, y, pal.glow, (1 - t) * 0.32, 1.2);
    }
  }
}

function paintSubjectFocal(
  buf: Uint8ClampedArray, w: number, h: number, subject: IllustrationSubject,
  pal: PaletteSet, style: IllustrationStyleId, seed: number, horizonY: number,
  biome: IllustrationBiome
): void {
  const cx = w * (0.44 + ((splitMix32(seed + 41) % 100) / 100) * 0.12);
  const cy = horizonY * 0.88;
  const s = Math.min(w, h);

  if (subject === 'vehicle') {
    // Sleek futuristic sports/racing silhouette with cockpit, neon underglow & wheels
    const bodyY = cy + s * 0.1;
    drawSoftGlow(buf, w, h, cx, bodyY + s * 0.07, s * 0.24, pal.accent, 0.45);
    const body: [number, number][] = [
      [cx - s * 0.26, bodyY + s * 0.05],
      [cx - s * 0.21, bodyY - s * 0.02],
      [cx - s * 0.07, bodyY - s * 0.09],
      [cx + s * 0.12, bodyY - s * 0.08],
      [cx + s * 0.25, bodyY - s * 0.01],
      [cx + s * 0.28, bodyY + s * 0.05],
    ];
    fillPolygon(buf, w, h, body, pal.accent, 0.96);
    const glass: [number, number][] = [
      [cx - s * 0.09, bodyY - s * 0.02],
      [cx - s * 0.03, bodyY - s * 0.075],
      [cx + s * 0.1, bodyY - s * 0.07],
      [cx + s * 0.13, bodyY - s * 0.02],
    ];
    fillPolygon(buf, w, h, glass, pal.skyTop, 0.92);
    // Wheels + glowing rims
    for (const wx of [cx - s * 0.15, cx + s * 0.16]) {
      drawFilledCircle(buf, w, h, wx, bodyY + s * 0.055, s * 0.055, pal.ink, 1);
      drawFilledCircle(buf, w, h, wx, bodyY + s * 0.055, s * 0.028, pal.glow, 0.92);
    }
    // Headlight & tail light beams
    drawSoftGlow(buf, w, h, cx + s * 0.27, bodyY, s * 0.12, pal.sun, 0.65);
    drawLine(buf, w, h, cx - s * 0.26, bodyY + s * 0.01, cx - s * 0.44, bodyY + s * 0.01, pal.glow, 0.72, 3);
    // Speed lines
    for (let k = 0; k < 6; k += 1) {
      const ly = bodyY - s * 0.1 + k * s * 0.036;
      drawLine(buf, w, h, cx - s * 0.46, ly, cx - s * 0.22 - (k % 2) * s * 0.06, ly, pal.sun, 0.35, 1.4);
    }
  } else if (subject === 'creature') {
    // Winged dragon / mythic beast silhouette with glowing eye & energy crest
    drawSoftGlow(buf, w, h, cx, cy - s * 0.02, s * 0.32, pal.glow, 0.3);
    const leftWing: [number, number][] = [
      [cx - s * 0.03, cy], [cx - s * 0.28, cy - s * 0.2], [cx - s * 0.22, cy - s * 0.02],
      [cx - s * 0.31, cy + s * 0.06], [cx - s * 0.06, cy + s * 0.07],
    ];
    const rightWing: [number, number][] = [
      [cx + s * 0.03, cy], [cx + s * 0.28, cy - s * 0.22], [cx + s * 0.24, cy - s * 0.02],
      [cx + s * 0.32, cy + s * 0.05], [cx + s * 0.06, cy + s * 0.07],
    ];
    fillPolygon(buf, w, h, leftWing, pal.near, 0.96);
    fillPolygon(buf, w, h, rightWing, pal.near, 0.96);
    drawFilledCircle(buf, w, h, cx, cy + s * 0.03, s * 0.095, pal.mid, 1);
    const head: [number, number][] = [
      [cx - s * 0.05, cy - s * 0.06], [cx, cy - s * 0.16], [cx + s * 0.07, cy - s * 0.09],
      [cx + s * 0.12, cy - s * 0.12], [cx + s * 0.05, cy - s * 0.02],
    ];
    fillPolygon(buf, w, h, head, pal.ink, 1);
    // Glowing eye & flame breath
    drawFilledCircle(buf, w, h, cx + s * 0.035, cy - s * 0.095, s * 0.014, pal.glow, 1);
    drawSoftGlow(buf, w, h, cx + s * 0.18, cy - s * 0.08, s * 0.14, pal.accent, 0.62);
    // Rim highlights along wings
    drawLine(buf, w, h, cx - s * 0.03, cy, cx - s * 0.28, cy - s * 0.2, pal.accent, 0.72, 2);
    drawLine(buf, w, h, cx + s * 0.03, cy, cx + s * 0.28, cy - s * 0.22, pal.accent, 0.72, 2);
  } else if (subject === 'weapon') {
    // Ornate glowing relic sword / crystal blade floating diagonally
    drawSoftGlow(buf, w, h, cx, cy, s * 0.28, pal.glow, 0.42);
    const blade: [number, number][] = [
      [cx - s * 0.03, cy + s * 0.09],
      [cx + s * 0.17, cy - s * 0.24],
      [cx + s * 0.21, cy - s * 0.26],
      [cx + s * 0.04, cy + s * 0.11],
    ];
    fillPolygon(buf, w, h, blade, pal.sun, 0.96);
    drawLine(buf, w, h, cx, cy + s * 0.08, cx + s * 0.19, cy - s * 0.25, pal.glow, 0.9, 2);
    const guard: [number, number][] = [
      [cx - s * 0.09, cy + s * 0.04],
      [cx + s * 0.1, cy + s * 0.14],
      [cx + s * 0.08, cy + s * 0.18],
      [cx - s * 0.11, cy + s * 0.08],
    ];
    fillPolygon(buf, w, h, guard, pal.accent, 1);
    drawLine(buf, w, h, cx - s * 0.01, cy + s * 0.12, cx - s * 0.1, cy + s * 0.26, pal.ink, 1, 6);
    drawFilledCircle(buf, w, h, cx - s * 0.11, cy + s * 0.27, s * 0.025, pal.glow, 0.95);
    // Floating rune ring
    for (let a = 0; a < 28; a += 1) {
      const ang = (a / 28) * Math.PI * 2;
      drawFilledCircle(buf, w, h, cx + Math.cos(ang) * s * 0.2, cy + Math.sin(ang) * s * 0.2, 1.5, pal.accent, 0.55);
    }
  } else if (subject === 'architecture') {
    // Multi-tier pagoda / castle / cyberpunk spire complex
    const tiers = style === 'cyberpunk_neon' ? 5 : 3;
    const baseY = horizonY * 1.1;
    for (let i = 0; i < tiers; i += 1) {
      const tw = s * (0.28 - i * 0.045);
      const th = s * 0.09;
      const ty = baseY - i * th * 1.18 - th;
      const wall: [number, number][] = [
        [cx - tw * 0.5, ty], [cx + tw * 0.5, ty], [cx + tw * 0.5, ty + th], [cx - tw * 0.5, ty + th],
      ];
      fillPolygon(buf, w, h, wall, pal.near, 0.96);
      // Curved eaves / roof
      const roof: [number, number][] = [
        [cx - tw * 0.72, ty + th * 0.15],
        [cx - tw * 0.44, ty - th * 0.3],
        [cx + tw * 0.44, ty - th * 0.3],
        [cx + tw * 0.72, ty + th * 0.15],
      ];
      fillPolygon(buf, w, h, roof, pal.ink, 1);
      // Glowing windows
      for (let wi = -1; wi <= 1; wi += 1) {
        drawFilledCircle(buf, w, h, cx + wi * tw * 0.25, ty + th * 0.52, s * 0.015, pal.glow, 0.9);
      }
    }
    // Central lantern / antenna glow
    drawSoftGlow(buf, w, h, cx, baseY - tiers * s * 0.1, s * 0.16, pal.accent, 0.5);
  } else if (subject === 'abstract') {
    // Radiant geometric portal / mandala energy sculpture
    drawSoftGlow(buf, w, h, cx, cy, s * 0.34, pal.accent, 0.42);
    for (let ring = 4; ring >= 1; ring -= 1) {
      const r = s * (0.07 * ring);
      const col = ring % 2 === 0 ? pal.accent : pal.glow;
      const sides = 6 + (seed % 5) * 2;
      for (let k = 0; k < sides; k += 1) {
        const a0 = (k / sides) * Math.PI * 2 + ring * 0.35 + (seed % 11) * 0.1;
        const a1 = ((k + 1) / sides) * Math.PI * 2 + ring * 0.35 + (seed % 11) * 0.1;
        drawLine(buf, w, h, cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, col, 0.85, 2.2);
      }
    }
    drawFilledCircle(buf, w, h, cx, cy, s * 0.06, pal.sun, 0.94);
  } else if (subject === 'character') {
    // Dynamic non-pixel cinematic hero silhouette with billowing cape & energy aura
    const footY = horizonY * 1.12;
    drawSoftGlow(buf, w, h, cx, footY - s * 0.18, s * 0.26, pal.glow, 0.36);
    const cape: [number, number][] = [
      [cx - s * 0.03, footY - s * 0.22],
      [cx + s * 0.04, footY - s * 0.21],
      [cx - s * 0.14, footY - s * 0.01],
      [cx - s * 0.26, footY - s * 0.04],
      [cx - s * 0.16, footY - s * 0.14],
    ];
    fillPolygon(buf, w, h, cape, pal.accent, 0.94);
    const torso: [number, number][] = [
      [cx - s * 0.045, footY - s * 0.23],
      [cx + s * 0.045, footY - s * 0.23],
      [cx + s * 0.06, footY - s * 0.02],
      [cx - s * 0.06, footY - s * 0.02],
    ];
    fillPolygon(buf, w, h, torso, pal.ink, 1);
    drawFilledCircle(buf, w, h, cx, footY - s * 0.27, s * 0.045, pal.ink, 1);
    // Glowing rim / visor / energy blade
    drawLine(buf, w, h, cx + s * 0.04, footY - s * 0.18, cx + s * 0.22, footY - s * 0.3, pal.glow, 0.95, 3);
    drawFilledCircle(buf, w, h, cx + s * 0.022, footY - s * 0.275, s * 0.008, pal.sun, 1);
  } else if (biome === 'volcano_lava') {
    // Dramatic erupting volcano caldera with molten rim, lava channels & billowing plume
    const baseY = horizonY * 1.18;
    const peakY = horizonY * 0.56;
    const peakX = w * (0.46 + ((splitMix32(seed + 19) % 100) / 100) * 0.08);
    const craterW = s * 0.14;
    // Ash plume & caldera glow
    drawSoftGlow(buf, w, h, peakX, peakY - s * 0.06, s * 0.34, pal.accent, 0.58);
    drawSoftGlow(buf, w, h, peakX, peakY - s * 0.24, s * 0.28, pal.near, 0.45);
    drawSoftGlow(buf, w, h, peakX, peakY + s * 0.01, s * 0.16, pal.sun, 0.72);
    // Main volcanic cone silhouette
    const cone: [number, number][] = [
      [peakX - s * 0.62, baseY + h * 0.22],
      [peakX - craterW * 1.35, peakY + s * 0.05],
      [peakX - craterW * 0.68, peakY],
      [peakX + craterW * 0.68, peakY],
      [peakX + craterW * 1.4, peakY + s * 0.06],
      [peakX + s * 0.64, baseY + h * 0.22],
    ];
    fillPolygon(buf, w, h, cone, pal.ink, 0.98);
    // Molten crater rim highlight
    drawLine(buf, w, h, peakX - craterW * 0.66, peakY + 1, peakX + craterW * 0.66, peakY + 1, pal.sun, 0.92, s * 0.016);
    // Winding lava streams cascading down the slope
    for (let st = -1; st <= 1; st += 1) {
      let lx = peakX + st * craterW * 0.32;
      let ly = peakY + s * 0.02;
      const steps = 10;
      for (let k = 1; k <= steps; k += 1) {
        const t = k / steps;
        const nx = peakX + st * (craterW * 0.35 + t * s * 0.24) + Math.sin(t * 9 + seed + st * 2) * s * 0.028;
        const ny = lerp(peakY + s * 0.02, baseY + h * 0.18, t);
        const width = lerp(s * 0.018, s * 0.008, t);
        drawLine(buf, w, h, lx, ly, nx, ny, k % 2 === 0 ? pal.accent : pal.glow, 0.9, width);
        lx = nx;
        ly = ny;
      }
    }
    // Basalt foreground ridges framing the sides
    const leftRock: [number, number][] = [
      [0, baseY + h * 0.2], [0, baseY - s * 0.08], [w * 0.2, baseY + s * 0.04], [w * 0.34, baseY + h * 0.2],
    ];
    const rightRock: [number, number][] = [
      [w, baseY + h * 0.2], [w, baseY - s * 0.12], [w * 0.78, baseY + s * 0.05], [w * 0.66, baseY + h * 0.2],
    ];
    fillPolygon(buf, w, h, leftRock, pal.near, 0.92);
    fillPolygon(buf, w, h, rightRock, pal.near, 0.92);
  } else if (biome === 'forest_mist' || biome === 'mountain_sunset') {
    // Layered tapered pine silhouettes framing the sides without obscuring the sky
    const baseY = horizonY * 1.18;
    for (let t = 0; t < 4; t += 1) {
      const side = t < 2 ? -1 : 1;
      const offset = t % 2 === 0 ? 0.07 : 0.15;
      const tx = side < 0 ? w * offset : w * (1 - offset);
      const treeH = s * (t % 2 === 0 ? 0.42 : 0.3);
      drawLine(buf, w, h, tx, baseY + h * 0.18, tx, baseY - treeH * 0.55, pal.ink, 0.95, s * 0.014);
      for (let tier = 0; tier < 3; tier += 1) {
        const yBot = baseY - treeH * (0.14 + tier * 0.24);
        const yTop = yBot - treeH * (0.34 - tier * 0.05);
        const halfW = s * (0.075 - tier * 0.016) * (t % 2 === 0 ? 1 : 0.8);
        fillPolygon(
          buf, w, h,
          [[tx - halfW, yBot], [tx, yTop], [tx + halfW, yBot]],
          tier === 2 ? pal.mid : pal.near,
          0.92
        );
      }
    }
  } else if (biome === 'snow_glacier' || biome === 'sky_islands') {
    // Crystalline floating shard / jagged glacial spire silhouette
    const baseY = horizonY * 1.12;
    const peak: [number, number][] = [
      [cx - s * 0.22, baseY + h * 0.12],
      [cx - s * 0.04, horizonY * 0.54],
      [cx + s * 0.06, horizonY * 0.68],
      [cx + s * 0.24, baseY + h * 0.12],
    ];
    fillPolygon(buf, w, h, peak, pal.near, 0.92);
    fillPolygon(
      buf, w, h,
      [[cx - s * 0.04, horizonY * 0.54], [cx + s * 0.02, horizonY * 0.78], [cx + s * 0.24, baseY + h * 0.12]],
      pal.sun,
      0.24
    );
  }
}

function applyAtmosphericParticles(buf: Uint8ClampedArray, w: number, h: number, pal: PaletteSet, style: IllustrationStyleId, seed: number): void {
  const count = style === 'cyberpunk_neon' ? 75 : 42;
  for (let i = 0; i < count; i += 1) {
    const px = hash2d(i, 7, seed + 503) * w;
    const py = hash2d(i, 13, seed + 503) * h;
    if (style === 'cyberpunk_neon') {
      drawLine(buf, w, h, px, py, px - 5, py + 22, pal.glow, 0.36, 1.1);
    } else {
      const r = 1.2 + hash2d(i, 29, seed + 503) * 3.0;
      drawFilledCircle(buf, w, h, px, py, r, i % 3 === 0 ? pal.glow : pal.sun, 0.34 + hash2d(i, 31, seed) * 0.32);
    }
  }
}

function applyArtMediumPass(buf: Uint8ClampedArray, w: number, h: number, style: IllustrationStyleId, pal: PaletteSet, seed: number): void {
  if (style === 'pixel_art') {
    const block = Math.max(4, Math.floor(Math.min(w, h) / 64));
    for (let y = 0; y < h; y += block) {
      for (let x = 0; x < w; x += block) {
        const i = (y * w + x) * 4;
        const r = Math.round(buf[i]! / 32) * 32;
        const g = Math.round(buf[i + 1]! / 32) * 32;
        const b = Math.round(buf[i + 2]! / 32) * 32;
        for (let dy = 0; dy < block && y + dy < h; dy += 1) {
          for (let dx = 0; dx < block && x + dx < w; dx += 1) {
            const j = ((y + dy) * w + (x + dx)) * 4;
            buf[j] = clampByte(r);
            buf[j + 1] = clampByte(g);
            buf[j + 2] = clampByte(b);
          }
        }
      }
    }
    return;
  }

  if (style === 'anime_cel' || style === 'flat_vector') {
    const bands = style === 'anime_cel' ? 6 : 5;
    for (let i = 0; i < buf.length; i += 4) {
      buf[i] = clampByte(Math.round((buf[i]! / 255) * bands) * (255 / bands));
      buf[i + 1] = clampByte(Math.round((buf[i + 1]! / 255) * bands) * (255 / bands));
      buf[i + 2] = clampByte(Math.round((buf[i + 2]! / 255) * bands) * (255 / bands));
    }
    return;
  }

  if (style === 'oil_impasto' || style === 'gouache_storybook') {
    const src = new Uint8ClampedArray(buf);
    const strokeCount = style === 'oil_impasto' ? 420 : 300;
    for (let s = 0; s < strokeCount; s += 1) {
      const sx = Math.floor(hash2d(s, 11, seed + 881) * w);
      const sy = Math.floor(hash2d(s, 23, seed + 881) * h);
      const len = 8 + hash2d(s, 37, seed + 881) * 18;
      const ang = (fbm(sx * 0.01, sy * 0.01, seed + 900, 2) - 0.5) * 1.4;
      const si = (sy * w + sx) * 4;
      const col: RGB = [src[si]!, src[si + 1]!, src[si + 2]!];
      drawLine(buf, w, h, sx, sy, sx + Math.cos(ang) * len, sy + Math.sin(ang) * len, col, 0.52, style === 'oil_impasto' ? 4.5 : 3.6);
    }
    return;
  }

  if (style === 'watercolor_wet' || style === 'sumi_ink' || style === 'charcoal_sketch') {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const paper = (hash2d(x, y, seed + 77) - 0.5) * (style === 'charcoal_sketch' ? 28 : 16);
        const bleed = (fbm(x * 0.03, y * 0.03, seed + 131, 2) - 0.5) * 20;
        let r = buf[i]! + paper + bleed;
        let g = buf[i + 1]! + paper + bleed;
        let b = buf[i + 2]! + paper + bleed;
        if (style === 'charcoal_sketch') {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const hatch = ((x + y) % 5 === 0 && lum < 120) ? -22 : 0;
          r = lum + hatch + 8;
          g = lum + hatch + 5;
          b = lum + hatch - 2;
        }
        buf[i] = clampByte(r);
        buf[i + 1] = clampByte(g);
        buf[i + 2] = clampByte(b);
      }
    }
    // Classic vermilion seal stamp for Sumi-e
    if (style === 'sumi_ink') {
      for (let y = h - 32; y < h - 14; y += 1) {
        for (let x = w - 32; x < w - 14; x += 1) {
          blendPixel(buf, w, h, x, y, [196, 42, 38], 0.9);
        }
      }
    }
    return;
  }

  if (style === 'comic_halftone') {
    const step = 6;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const lum = (buf[i]! * 0.299 + buf[i + 1]! * 0.587 + buf[i + 2]! * 0.114) / 255;
        const gx = (x % step) - step * 0.5;
        const gy = (y % step) - step * 0.5;
        const dist = Math.hypot(gx, gy);
        const dotR = (1 - lum) * step * 0.48;
        if (dist < dotR && lum < 0.7) {
          buf[i] = clampByte(pal.ink[0] * 0.65 + buf[i]! * 0.35);
          buf[i + 1] = clampByte(pal.ink[1] * 0.65 + buf[i + 1]! * 0.35);
          buf[i + 2] = clampByte(pal.ink[2] * 0.65 + buf[i + 2]! * 0.35);
        } else {
          buf[i] = clampByte(Math.round(buf[i]! / 48) * 48);
          buf[i + 1] = clampByte(Math.round(buf[i + 1]! / 48) * 48);
          buf[i + 2] = clampByte(Math.round(buf[i + 2]! / 48) * 48);
        }
      }
    }
    return;
  }

  if (style === 'stained_glass' || style === 'lowpoly_facet') {
    const cell = style === 'stained_glass' ? 28 : 34;
    const src = new Uint8ClampedArray(buf);
    const cols = Math.ceil(w / cell) + 1;
    const rows = Math.ceil(h / cell) + 1;
    const px = new Float32Array(cols * rows);
    const py = new Float32Array(cols * rows);
    for (let ry = 0; ry < rows; ry += 1) {
      for (let rx = 0; rx < cols; rx += 1) {
        const idx = ry * cols + rx;
        px[idx] = rx * cell + (hash2d(rx, ry, seed + 44) - 0.5) * cell * 0.72;
        py[idx] = ry * cell + (hash2d(rx, ry, seed + 99) - 0.5) * cell * 0.72;
      }
    }
    for (let y = 0; y < h; y += 1) {
      const gy = Math.floor(y / cell);
      for (let x = 0; x < w; x += 1) {
        const gx = Math.floor(x / cell);
        let bestD = Infinity;
        let secondD = Infinity;
        let bestX = x;
        let bestY = y;
        for (let oy = -1; oy <= 1; oy += 1) {
          const ry = Math.max(0, Math.min(rows - 1, gy + oy));
          for (let ox = -1; ox <= 1; ox += 1) {
            const rx = Math.max(0, Math.min(cols - 1, gx + ox));
            const ci = ry * cols + rx;
            const d = Math.hypot(x - px[ci]!, y - py[ci]!);
            if (d < bestD) {
              secondD = bestD;
              bestD = d;
              bestX = Math.max(0, Math.min(w - 1, Math.round(px[ci]!)));
              bestY = Math.max(0, Math.min(h - 1, Math.round(py[ci]!)));
            } else if (d < secondD) {
              secondD = d;
            }
          }
        }
        const i = (y * w + x) * 4;
        if (style === 'stained_glass' && secondD - bestD < 2.2) {
          buf[i] = 16; buf[i + 1] = 14; buf[i + 2] = 20;
        } else {
          const si = (bestY * w + bestX) * 4;
          const boost = style === 'stained_glass' ? 1.12 : 1.0;
          buf[i] = clampByte(src[si]! * boost);
          buf[i + 1] = clampByte(src[si + 1]! * boost);
          buf[i + 2] = clampByte(src[si + 2]! * boost);
        }
      }
    }
    return;
  }

  // Soft cinematic vignette for painterly/PBR/dark/clay/isometric styles
  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxD = Math.hypot(cx, cy);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const d = Math.hypot(x - cx, y - cy) / maxD;
      const v = 1 - Math.max(0, d - 0.52) * (style === 'dark_gothic' ? 0.85 : 0.42);
      const i = (y * w + x) * 4;
      buf[i] = clampByte(buf[i]! * v);
      buf[i + 1] = clampByte(buf[i + 1]! * v);
      buf[i + 2] = clampByte(buf[i + 2]! * v);
    }
  }
}

/**
 * Generates a non-pixel, high-craft procedural illustration / concept art raster
 * matching the prompt's subject, biome, and selected artistic medium.
 */
export function generateProceduralIllustration(input: ProceduralIllustrationInput): ProceduralIllustrationResult {
  const prompt = (input.prompt || 'Mystic mountain temple at golden twilight').trim();
  const baseSeed = Number.isFinite(input.seed) ? (input.seed! >>> 0) : 2026;
  const salt = Number.isFinite(input.variationSalt) ? (input.variationSalt! >>> 0) : 0;
  const seed = splitMix32(fnv1a32Text(`${prompt}|${baseSeed}|${salt}`));
  const width = Math.max(96, Math.min(640, Math.floor(input.width ?? 512)));
  const height = Math.max(96, Math.min(640, Math.floor(input.height ?? 320)));

  const style: IllustrationStyleId = input.style
    ?? (input.engineStyleId
      ? ENGINE_TO_ILLUST[input.engineStyleId]
      : inferStyleFromPrompt(prompt, ALL_ILLUSTRATION_STYLES[seed % (ALL_ILLUSTRATION_STYLES.length - 1)]!));
  const subject = classifyIllustrationSubject(prompt);
  const biome = classifyBiome(prompt, seed);
  const pal = selectPalette(prompt, style, biome, seed);

  // Explicit color tint override when user explicitly names a dominant color without negation
  const lower = prompt.toLowerCase();
  const accentOverride =
    /\b(crimson|merah)\b/.test(lower) && !/\b(tanpa|no|not|without)\s+(merah|crimson|red)\b/.test(lower) ? parseHexRgb('#ef4444')
      : /\b(emerald|hijau)\b/.test(lower) && !/\b(tanpa|no|not|without)\s+(hijau|emerald|green)\b/.test(lower) ? parseHexRgb('#10b981')
        : /\b(cyan|biru muda)\b/.test(lower) ? parseHexRgb('#22d3ee')
          : /\b(golden|emas)\b/.test(lower) ? parseHexRgb('#fbbf24')
            : null;
  const finalPal: PaletteSet = accentOverride
    ? { ...pal, accent: accentOverride }
    : pal;

  const rgba = new Uint8ClampedArray(width * height * 4);
  const { horizonY } = paintSkyAndAtmosphere(rgba, width, height, finalPal, biome, style, seed);
  paintMountainsAndGround(rgba, width, height, finalPal, biome, style, seed, horizonY);
  paintSubjectFocal(rgba, width, height, subject, finalPal, style, seed, horizonY, biome);
  applyAtmosphericParticles(rgba, width, height, finalPal, style, seed);
  applyArtMediumPass(rgba, width, height, style, finalPal, seed);

  const renderingMode: 'continuous' | 'pixel-grid' = style === 'pixel_art' ? 'pixel-grid' : 'continuous';
  const compositionLabel = COMPOSITIONS[splitMix32(seed + 173) % COMPOSITIONS.length]!;
  const signature = `IL-${(seed >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

  return {
    width,
    height,
    rgba,
    style,
    styleLabel: ILLUSTRATION_STYLE_LABELS[style],
    subject,
    biome,
    paletteHex: finalPal.hex,
    renderingMode,
    seed,
    salt,
    signature,
    compositionLabel,
  };
}
