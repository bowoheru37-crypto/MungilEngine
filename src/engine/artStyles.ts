import type { ArtStyle, ArtStyleId } from './types.ts';

export interface ArtStyleSpec {
  id: ArtStyleId;
  label: string;
  lightType: string;
  lightColor: string;
  /** Always 10-slot harmonious palette for forward mobile material ramp */
  palette: [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
}

export const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

export const ART_STYLES: Record<ArtStyleId, ArtStyleSpec> = {
  pixel: {
    id: 'pixel',
    label: 'Pixel Art 2D',
    lightType: 'Warm Lantern Rim',
    lightColor: '#f59e0b',
    palette: ['#0b1020', '#162038', '#253559', '#3b5280', '#f59e0b', '#fbbf24', '#fef3c7', '#ef4444', '#22d3ee', '#eef2ff'],
  },
  retro: {
    id: 'retro',
    label: 'Retro 8/16-Bit',
    lightType: 'Fixed 16-Color Step',
    lightColor: '#facc15',
    palette: ['#0f0f1b', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8', '#ff004d', '#ffa300'],
  },
  anime: {
    id: 'anime',
    label: 'Anime Cel-Shaded',
    lightType: 'Crisp Toon Directional',
    lightColor: '#fde68a',
    palette: ['#131126', '#26214a', '#4338ca', '#6366f1', '#f43f5e', '#fb923c', '#fde047', '#38bdf8', '#e0e7ff', '#ffffff'],
  },
  clay: {
    id: 'clay',
    label: 'Clay Soft Pastel',
    lightType: 'Soft Baked Hemisphere',
    lightColor: '#fed7aa',
    palette: ['#1e1b2e', '#352f4d', '#5c5470', '#b9b4c7', '#f4a261', '#e76f51', '#2a9d8f', '#e9c46a', '#faf0e6', '#ffffff'],
  },
  cyberpunk: {
    id: 'cyberpunk',
    label: 'Cyberpunk Neon',
    lightType: 'Additive Cyan/Magenta',
    lightColor: '#22d3ee',
    palette: ['#070712', '#101228', '#1e1b4b', '#312e81', '#22d3ee', '#06b6d4', '#f43f5e', '#ec4899', '#facc15', '#f8fafc'],
  },
  dark: {
    id: 'dark',
    label: 'Dark Fantasy Gothic',
    lightType: 'Torch Vertex Fog',
    lightColor: '#ea580c',
    palette: ['#09090d', '#18181f', '#272736', '#3f3f52', '#991b1b', '#dc2626', '#d97706', '#64748b', '#cbd5e1', '#f1f5f9'],
  },
  flat: {
    id: 'flat',
    label: 'Minimalist Flat',
    lightType: 'Unlit Vector Solid',
    lightColor: '#ffffff',
    palette: ['#0f172a', '#1e293b', '#334155', '#475569', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#e2e8f0', '#ffffff'],
  },
  vector: {
    id: 'vector',
    label: 'Crisp Vector Cutout',
    lightType: 'Clean Key + Rim',
    lightColor: '#e0f2fe',
    palette: ['#111827', '#1f2937', '#374151', '#4b5563', '#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#f3f4f6', '#ffffff'],
  },
  watercolor: {
    id: 'watercolor',
    label: 'Watercolor Illustration',
    lightType: 'Warm Paper Wash',
    lightColor: '#fef08a',
    palette: ['#1c2431', '#2c3d55', '#4f6d7a', '#84a59d', '#f28482', '#f6bd60', '#f5cac3', '#a8dadc', '#f7ede2', '#ffffff'],
  },
  isometric: {
    id: 'isometric',
    label: 'Isometric 2.5D',
    lightType: 'Top-Right 45deg Sun',
    lightColor: '#fef3c7',
    palette: ['#0d1321', '#1d2d44', '#3e5c76', '#748cab', '#f0ebd8', '#f59e0b', '#10b981', '#ef4444', '#38bdf8', '#f8fafc'],
  },
  raycast: {
    id: 'raycast',
    label: 'Pseudo-3D Raycast',
    lightType: 'Distance Fog Band',
    lightColor: '#a7f3d0',
    palette: ['#05080f', '#0f172a', '#1e293b', '#065f46', '#10b981', '#34d399', '#f59e0b', '#dc2626', '#94a3b8', '#f8fafc'],
  },
  realistis: {
    id: 'realistis',
    label: 'Mobile PBR-Lite',
    lightType: 'Matcap + Baked AO',
    lightColor: '#fde68a',
    palette: ['#0c0f16', '#1a202c', '#2d3748', '#4a5568', '#c05621', '#dd6b20', '#2b6cb0', '#2f855a', '#e2e8f0', '#f7fafc'],
  },
  lowpoly: {
    id: 'lowpoly',
    label: 'Low-Poly Faceted 3D',
    lightType: 'Directional Facet Lighting + Baked AO',
    lightColor: '#a7f3d0',
    palette: ['#14232b', '#24434b', '#35665f', '#56866d', '#8ba66b', '#c4b36a', '#d98c52', '#8c657d', '#d4d9c8', '#f4f1df'],
  },
};

export function getStyleSpec(styleId: ArtStyleId | string): ArtStyleSpec {
  return ART_STYLES[(styleId as ArtStyleId)] ?? ART_STYLES.anime;
}

/**
 * Canonical bidirectional mapping between public GenerationContext styles and
 * renderer style identifiers. Keep all style conversion in this module.
 */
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
  lowpoly_3d: 'lowpoly',
  semi_realistic_pbr: 'realistis',
  retro_raycast: 'raycast',
});

export const ENGINE_TO_ART_STYLE: Readonly<Record<ArtStyleId, ArtStyle>> = Object.freeze({
  pixel: 'pixel_art',
  retro: 'retro_8bit',
  anime: 'anime_cel',
  clay: 'clay_pastel',
  cyberpunk: 'cyberpunk_neon',
  dark: 'dark_gothic',
  flat: 'flat_vector',
  vector: 'flat_vector',
  watercolor: 'watercolor_hand',
  isometric: 'isometric_tactical',
  raycast: 'retro_raycast',
  realistis: 'semi_realistic_pbr',
  lowpoly: 'lowpoly_3d',
});

export function mapArtStyleToEngineId(style: ArtStyle): ArtStyleId {
  return ART_STYLE_TO_ENGINE[style] ?? 'anime';
}
