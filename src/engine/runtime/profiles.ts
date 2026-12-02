/**
 * Mungil Engine V7 — Compatibility Tiers (T0-T3), Renderer Capability Resolver,
 * 18-Genre Composition Profiles, and 12-Art-Direction Budget Matrix.
 * Ensures budgets are project/device-driven rather than hardcoded constants, and prevents
 * silent false fallback of perspective 3D scenes onto Canvas2D.
 */

import type { ArtStyleId, DeviceProfile } from '../types';

export type CompatibilityTierId = 'T0' | 'T1' | 'T2' | 'T3';

export type ProjectionRequirement = '2d' | 'isometric' | 'pseudo3d' | 'perspective3d';

export type SelectedRenderBackend = 'Canvas2D' | 'WebGL2' | 'WebGPU' | 'Unsupported3D';

export interface RendererCapabilityReport {
  tier: CompatibilityTierId;
  requestedProjection: ProjectionRequirement;
  backend: SelectedRenderBackend;
  webgl2Available: boolean;
  webgpuAvailable: boolean;
  requiresLegacyFallback: boolean;
  reason: string;
}

export interface GenreCompositionProfile {
  id: string;
  label: string;
  projection: ProjectionRequirement;
  requiredBaseline: string;
  optionalSystems: string[];
  lowEndAdaptation: string;
  starterBudgets: {
    simHz: 30 | 60;
    targetFps: 30 | 60;
    maxEntities: number;
    maxAudioVoices: number;
    maxParticles: number;
    dynamicLights: number;
  };
}

export interface ArtDirectionProfile {
  id: ArtStyleId;
  label: string;
  renderingPath: string;
  requiresWebGL3D: boolean;
  assetRules: string;
  lowEndPolicy: string;
  maxTexturePxTier0: 256 | 512 | 1024;
  antialiasTier0: boolean;
}

export interface ResolvedProjectBudget {
  tier: CompatibilityTierId;
  genre: GenreCompositionProfile;
  artDirection: ArtDirectionProfile;
  simHz: 30 | 60;
  targetFps: 30 | 60;
  maxEntities: number;
  maxParticles: number;
  maxAudioVoices: number;
  maxTexturePx: 256 | 512 | 1024 | 2048;
  shadowsEnabled: boolean;
  postProcessEnabled: boolean;
}

export function detectCompatibilityTier(device: DeviceProfile): CompatibilityTierId {
  if (device.activeTier === 'eco' || device.deviceMemoryGb <= 2 || device.cpuCores <= 4) {
    return device.renderer === 'Canvas' ? 'T0' : 'T1';
  }
  if (device.activeTier === 'hd' && device.renderer === 'WebGPU') {
    return 'T3';
  }
  if (device.activeTier === 'hd' || device.deviceMemoryGb >= 6) {
    return 'T2';
  }
  return 'T1';
}

/**
 * Resolves the safe renderer backend for the requested projection without silently
 * misrepresenting Canvas2D as a true hardware perspective 3D renderer.
 */
export function resolveRendererCapabilities(opts: {
  tier: CompatibilityTierId;
  projection: ProjectionRequirement;
  webgl2Available: boolean;
  webgpuAvailable: boolean;
  preferWebGPU?: boolean;
}): RendererCapabilityReport {
  const { tier, projection, webgl2Available, webgpuAvailable, preferWebGPU = false } = opts;

  if (projection === 'perspective3d') {
    if (preferWebGPU && webgpuAvailable && (tier === 'T2' || tier === 'T3')) {
      return {
        tier,
        requestedProjection: projection,
        backend: 'WebGPU',
        webgl2Available,
        webgpuAvailable,
        requiresLegacyFallback: false,
        reason: 'Hardware WebGPU enabled on T2/T3 tier.',
      };
    }
    if (webgl2Available) {
      return {
        tier,
        requestedProjection: projection,
        backend: 'WebGL2',
        webgl2Available,
        webgpuAvailable,
        requiresLegacyFallback: false,
        reason: 'Using WebGL2 forward-mobile path (no WebGL1 silent degradation).',
      };
    }
    return {
      tier,
      requestedProjection: projection,
      backend: 'Unsupported3D',
      webgl2Available,
      webgpuAvailable,
      requiresLegacyFallback: true,
      reason: 'Perspective 3D requires WebGL2/WebGPU; select pseudo-3D/2.5D mode on Canvas-only WebViews.',
    };
  }

  // 2D, Isometric 2.5D, and Pseudo-3D work cleanly on Canvas2D (T0) as well as WebGL2/WebGPU
  if (tier === 'T0' || !webgl2Available) {
    return {
      tier,
      requestedProjection: projection,
      backend: 'Canvas2D',
      webgl2Available,
      webgpuAvailable,
      requiresLegacyFallback: false,
      reason: 'Universal Canvas2D path active for Android 5+ / legacy WebView compatibility.',
    };
  }

  if (preferWebGPU && webgpuAvailable && tier === 'T3') {
    return {
      tier,
      requestedProjection: projection,
      backend: 'WebGPU',
      webgl2Available,
      webgpuAvailable,
      requiresLegacyFallback: false,
      reason: 'High-tier WebGPU path active.',
    };
  }

  return {
    tier,
    requestedProjection: projection,
    backend: 'Canvas2D',
    webgl2Available,
    webgpuAvailable,
    requiresLegacyFallback: false,
    reason: 'Zero-shader-stutter Canvas2D batch adapter active (WebGL2 available for 3D upgrades).',
  };
}

export const GENRE_COMPOSITION_PROFILES: GenreCompositionProfile[] = [
  {
    id: 'platformer',
    label: 'Platformer / Metroidvania',
    projection: '2d',
    requiredBaseline: '2D camera, tilemap, AABB/capsule collision, animation FSM',
    optionalSystems: ['slopes', 'one-way platforms', 'ledge grab', 'particles', 'dialogue'],
    lowEndAdaptation: 'Tile chunks, fixed collision grid, sprite atlases',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 128, maxAudioVoices: 8, maxParticles: 32, dynamicLights: 0 },
  },
  {
    id: 'topdown_action',
    label: 'Top-Down Action / Adventure',
    projection: '2d',
    requiredBaseline: 'Orthographic camera, input actions, hitboxes, FSM',
    optionalSystems: ['inventory', 'quest', 'dialogue', 'stealth', 'light cones'],
    lowEndAdaptation: 'Grid/sector culling, simple blob shadows',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 128, maxAudioVoices: 8, maxParticles: 32, dynamicLights: 0 },
  },
  {
    id: 'jrpg',
    label: 'JRPG / Turn-Based RPG',
    projection: 'isometric',
    requiredBaseline: 'Scene state, turn scheduler, data-driven abilities, UI',
    optionalSystems: ['status effects', 'party', 'crafting', 'dialogue graphs'],
    lowEndAdaptation: 'Zero continuous physics; turn-based AI budget',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 64, maxAudioVoices: 8, maxParticles: 24, dynamicLights: 0 },
  },
  {
    id: 'roguelite',
    label: 'ARPG / Roguelite',
    projection: '2d',
    requiredBaseline: 'Fixed-step combat, object pools, hitbox/hurtbox, drops',
    optionalSystems: ['procedural rooms', 'build synergies', 'nav grid'],
    lowEndAdaptation: 'Bounded active enemies/projectiles, pooled particles',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 128, maxAudioVoices: 8, maxParticles: 40, dynamicLights: 0 },
  },
  {
    id: 'fighting',
    label: 'Fighting / Beat-Em-Up',
    projection: '2d',
    requiredBaseline: 'Deterministic input buffer, frame windows, hitbox sets, FSM',
    optionalSystems: ['rollback netcode', 'cancels', 'juggle', 'training recorder'],
    lowEndAdaptation: 'Fixed animation sampling, no per-frame mesh deform',
    starterBudgets: { simHz: 60, targetFps: 30, maxEntities: 48, maxAudioVoices: 8, maxParticles: 24, dynamicLights: 0 },
  },
  {
    id: 'racing',
    label: 'Racing / Kart / Pseudo-3D',
    projection: 'pseudo3d',
    requiredBaseline: 'Road/track representation, projection, vehicle state',
    optionalSystems: ['tire/suspension', 'drift', 'ghost replay', 'traffic'],
    lowEndAdaptation: 'Segment culling, low-poly sprites, baked road textures',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 64, maxAudioVoices: 8, maxParticles: 24, dynamicLights: 0 },
  },
  {
    id: 'shooter',
    label: 'FPS / TPS / Bullet Hell',
    projection: 'pseudo3d',
    requiredBaseline: 'Camera, ray/shape casts, projectile pool, aim input',
    optionalSystems: ['recoil', 'ballistic penetration', 'squad AI', 'multiplayer'],
    lowEndAdaptation: 'Pooled projectiles, simple materials, baked lighting',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 160, maxAudioVoices: 8, maxParticles: 48, dynamicLights: 0 },
  },
  {
    id: 'strategy',
    label: 'RTS / Tactics / Tower Defense',
    projection: 'isometric',
    requiredBaseline: 'Grid/nav graph, selection, command queue, deterministic ticks',
    optionalSystems: ['fog of war', 'economy', 'formation', 'replay'],
    lowEndAdaptation: 'Hierarchical pathfinding, staggered 15Hz AI ticks',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 256, maxAudioVoices: 8, maxParticles: 32, dynamicLights: 0 },
  },
  {
    id: 'sports',
    label: 'Sports',
    projection: 'isometric',
    requiredBaseline: 'Input sampling, deterministic match state, animation FSM',
    optionalSystems: ['ball/vehicle physics', 'team AI', 'replay'],
    lowEndAdaptation: 'Simplified collision and animation LOD',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 64, maxAudioVoices: 8, maxParticles: 20, dynamicLights: 0 },
  },
  {
    id: 'puzzle',
    label: 'Puzzle / Logic / Board',
    projection: '2d',
    requiredBaseline: 'Turn/state machine, grid, undo/redo, serialization',
    optionalSystems: ['procedural puzzle generator', 'hints', 'editor'],
    lowEndAdaptation: 'Canvas2D default, zero continuous simulation when idle',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 64, maxAudioVoices: 6, maxParticles: 16, dynamicLights: 0 },
  },
  {
    id: 'rhythm',
    label: 'Rhythm / Music',
    projection: '2d',
    requiredBaseline: 'Audio clock, event timeline, latency calibration',
    optionalSystems: ['MIDI import', 'beat maps', 'scoring replay'],
    lowEndAdaptation: 'Precompute chart; sync notes to audio clock',
    starterBudgets: { simHz: 60, targetFps: 30, maxEntities: 96, maxAudioVoices: 10, maxParticles: 24, dynamicLights: 0 },
  },
  {
    id: 'visual_novel',
    label: 'Visual Novel / Narrative',
    projection: '2d',
    requiredBaseline: 'Dialogue graph, text renderer, save slots',
    optionalSystems: ['branching variables', 'voice', 'portrait animation'],
    lowEndAdaptation: 'Static art layers, compressed procedural audio',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 32, maxAudioVoices: 6, maxParticles: 12, dynamicLights: 0 },
  },
  {
    id: 'simulation',
    label: 'Simulation / Tycoon / Idle',
    projection: 'isometric',
    requiredBaseline: 'Entity components, schedules, economy, persistence',
    optionalSystems: ['behavior trees', 'transport networks', 'weather'],
    lowEndAdaptation: 'Aggregate distant agents; simulate active region',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 256, maxAudioVoices: 6, maxParticles: 24, dynamicLights: 0 },
  },
  {
    id: 'survival',
    label: 'Survival / Crafting',
    projection: '2d',
    requiredBaseline: 'Inventory, interaction, needs, world state',
    optionalSystems: ['weather', 'temperature', 'farming', 'building'],
    lowEndAdaptation: 'Coarse world ticks; chunked persistence',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 160, maxAudioVoices: 8, maxParticles: 32, dynamicLights: 0 },
  },
  {
    id: 'sandbox',
    label: 'Sandbox / Builder',
    projection: 'isometric',
    requiredBaseline: 'Transform gizmos, grid snapping, undo/redo, save',
    optionalSystems: ['physics joints', 'blueprints', 'procedural generation'],
    lowEndAdaptation: 'Editor tools stripped from player export bundle',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 256, maxAudioVoices: 8, maxParticles: 32, dynamicLights: 0 },
  },
  {
    id: 'open_world',
    label: 'Open World',
    projection: 'perspective3d',
    requiredBaseline: 'Chunk streaming, origin rebasing, LOD, navigation',
    optionalSystems: ['crowds', 'climate', 'vehicles', 'multiplayer'],
    lowEndAdaptation: 'Small active cell radius, billboard impostors, baked light',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 256, maxAudioVoices: 8, maxParticles: 32, dynamicLights: 1 },
  },
  {
    id: 'rhythm_action',
    label: 'Rhythm-Action / Hybrid',
    projection: '2d',
    requiredBaseline: 'Input buffer, fixed-step state, audio clock',
    optionalSystems: ['beat-synced VFX', 'score replay'],
    lowEndAdaptation: 'Event-driven effects and capped particle pool',
    starterBudgets: { simHz: 60, targetFps: 30, maxEntities: 112, maxAudioVoices: 10, maxParticles: 32, dynamicLights: 0 },
  },
  {
    id: 'educational',
    label: 'Educational / Serious Game',
    projection: '2d',
    requiredBaseline: 'Scene state, UI, accessibility, progress save',
    optionalSystems: ['assessment', 'analytics', 'offline content'],
    lowEndAdaptation: 'Canvas2D + reduced-motion accessibility default',
    starterBudgets: { simHz: 30, targetFps: 30, maxEntities: 64, maxAudioVoices: 6, maxParticles: 16, dynamicLights: 0 },
  },
];

export const ART_DIRECTION_PROFILES: ArtDirectionProfile[] = [
  { id: 'pixel', label: 'Pixel Art 2D', renderingPath: 'Canvas2D / Batched WebGL2', requiresWebGL3D: false, assetRules: 'Integer scale, nearest filtering, palette constraints', lowEndPolicy: 'Native low resolution, zero MSAA', maxTexturePxTier0: 256, antialiasTier0: false },
  { id: 'retro', label: 'Retro Arcade 8/16-Bit', renderingPath: 'Canvas2D / Scanline CRT optional', requiresWebGL3D: false, assetRules: 'Fixed 16-color bank, integer scroll snap', lowEndPolicy: 'Disable CRT blur on T0; crisp pixel blit', maxTexturePxTier0: 256, antialiasTier0: false },
  { id: 'anime', label: 'Anime / Cel-Shaded', renderingPath: 'Canvas2D / WebGL2 Toon Ramp', requiresWebGL3D: false, assetRules: 'Palette ramps, crisp silhouette outlines', lowEndPolicy: '1 directional light, baked ramp shading', maxTexturePxTier0: 512, antialiasTier0: false },
  { id: 'clay', label: 'Clay / Soft Pastel 3D-Look', renderingPath: 'Canvas2D Layered / WebGL2', requiresWebGL3D: false, assetRules: 'Pre-shaded rounded forms, soft blob contact shadows', lowEndPolicy: 'Use pre-shaded sprites instead of dynamic blur', maxTexturePxTier0: 512, antialiasTier0: false },
  { id: 'cyberpunk', label: 'Cyberpunk Neon', renderingPath: 'Canvas2D Additive / WebGL2', requiresWebGL3D: false, assetRules: 'High-contrast emissive accents on dark backdrop', lowEndPolicy: 'Replace expensive bloom with crisp additive stroke', maxTexturePxTier0: 512, antialiasTier0: false },
  { id: 'dark', label: 'Dark Fantasy Gothic', renderingPath: 'Canvas2D / WebGL2 Fog', requiresWebGL3D: false, assetRules: 'Linear distance fog, rim highlights', lowEndPolicy: 'Vertex fog + static lightmaps, 0 real-time shadows', maxTexturePxTier0: 512, antialiasTier0: false },
  { id: 'flat', label: 'Minimalist Flat', renderingPath: 'Canvas2D Vector Batch', requiresWebGL3D: false, assetRules: 'Clean solid shapes, zero gradient overdraw', lowEndPolicy: 'Fastest possible fillRect batching', maxTexturePxTier0: 256, antialiasTier0: true },
  { id: 'vector', label: 'Crisp Vector / Cutout', renderingPath: 'Canvas2D / Atlas Raster', requiresWebGL3D: false, assetRules: 'Static vectors baked to target atlas scales', lowEndPolicy: 'Avoid per-frame complex Bezier tessellation', maxTexturePxTier0: 512, antialiasTier0: true },
  { id: 'watercolor', label: 'Watercolor Illustration', renderingPath: 'Canvas2D Layered Sprites', requiresWebGL3D: false, assetRules: 'Trim transparent bounds, premultiplied alpha', lowEndPolicy: 'Cap overlapping translucent layers <= 3', maxTexturePxTier0: 512, antialiasTier0: true },
  { id: 'isometric', label: 'Isometric 2.5D', renderingPath: 'Canvas2D Painter-Sort / WebGL2', requiresWebGL3D: false, assetRules: 'Explicit sort origin (gridX+gridY), static ground cache', lowEndPolicy: 'Chunk sorting, offscreen static floor caching', maxTexturePxTier0: 512, antialiasTier0: false },
  { id: 'raycast', label: 'Pseudo-3D Raycast / Mode-7', renderingPath: 'Canvas2D Column/Strip Blit', requiresWebGL3D: false, assetRules: 'Integer DDA stepping, bounded fog table', lowEndPolicy: '4px–6px column strips on T0 for locked 30 FPS', maxTexturePxTier0: 256, antialiasTier0: false },
  { id: 'realistis', label: 'Semi-Realistic Mobile PBR-Lite', renderingPath: 'Forward WebGL2 / Baked Canvas2D', requiresWebGL3D: false, assetRules: 'Matcap/baked normal + packed ORM atlas, max 1024px', lowEndPolicy: 'Use matcap shading & baked shadow blobs on T0/T1', maxTexturePxTier0: 512, antialiasTier0: false },
];

export function resolveProjectRuntimeBudget(
  genreId: string,
  styleId: ArtStyleId,
  tier: CompatibilityTierId
): ResolvedProjectBudget {
  const genre =
    GENRE_COMPOSITION_PROFILES.find((g) => g.id === genreId) ??
    GENRE_COMPOSITION_PROFILES[0];
  const artDirection =
    ART_DIRECTION_PROFILES.find((a) => a.id === styleId) ??
    ART_DIRECTION_PROFILES[0];

  const isLow = tier === 'T0' || tier === 'T1';
  const tierScale = tier === 'T0' ? 0.75 : tier === 'T1' ? 1.0 : tier === 'T2' ? 1.5 : 2.0;

  return {
    tier,
    genre,
    artDirection,
    simHz: isLow ? 30 : genre.starterBudgets.simHz,
    targetFps: isLow ? 30 : 60,
    maxEntities: Math.max(24, Math.round(genre.starterBudgets.maxEntities * tierScale)),
    maxParticles: Math.max(12, Math.round(genre.starterBudgets.maxParticles * tierScale)),
    maxAudioVoices: isLow ? genre.starterBudgets.maxAudioVoices : 16,
    maxTexturePx: tier === 'T0' ? artDirection.maxTexturePxTier0 : tier === 'T1' ? 1024 : 2048,
    shadowsEnabled: tier === 'T2' || tier === 'T3',
    postProcessEnabled: tier === 'T3',
  };
}
