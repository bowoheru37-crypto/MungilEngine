/**
 * Mungil Engine architecture pattern catalog and mobile budget planner.
 *
 * This file maps useful patterns from other engines to existing Mungil modules.
 * It does not bundle third-party engines, instantiate parallel runtimes, or
 * certify feature parity. Runtime ownership remains with the canonical modules.
 */

import { MAX_AUDIO_VOICES } from './audio.ts';
import {
  CANONICAL_MOBILE_BUDGETS,
  verifyCanonicalContractInvariants,
} from './canonicalContracts.ts';
import {
  SUPPORTED_ENGINE_FORMATS,
  type SupportedExternalEngine,
} from './runtime/core.ts';
import { SPACE3D_CONSTANTS } from './qolbuSpace3d.ts';
import { WORLD_CELL_METERS } from './worldScale.ts';

export type FusedEngineId =
  | 'rpg_maker'
  | 'mugen'
  | 'renpy'
  | 'love2d'
  | 'cocos'
  | 'godot'
  | 'unity'
  | 'unreal';

/** Design-time mapping of an external engine's useful patterns to Mungil modules. */
export interface FusedEngineCapability {
  id: FusedEngineId;
  name: string;
  adoptedPattern: string;
  runtimeModule: string;
  mobileOptimization: string;
}

export const ENGINE_FUSION_MATRIX: readonly FusedEngineCapability[] = [
  {
    id: 'rpg_maker',
    name: 'RPG Maker',
    adoptedPattern: 'Tile-chunk batching, global Event/Switch/Variable database, and Quest chapter state',
    runtimeModule: 'gameSimulation.ts + storage.ts',
    mobileOptimization: 'Pre-chunks static terrain tiles into 1 draw call per layer',
  },
  {
    id: 'mugen',
    name: 'M.U.G.E.N',
    adoptedPattern: 'Frame-exact CLSN1/CLSN2 hitboxes, hitstop freeze, and 32-color palette swaps',
    runtimeModule: 'pixelSpriteEngine.ts + artStyles.ts',
    mobileOptimization: 'Table-driven StateDef transitions + indexed MPAK7 color swaps to reduce per-tick overhead',
  },
  {
    id: 'renpy',
    name: "Ren'Py",
    adoptedPattern: 'Branching choice script runner, compact rollback snapshots, and SRT/VTT dubbing sync',
    runtimeModule: 'gameSimulation.ts + generators.ts',
    mobileOptimization: 'Compact <1 KB delta snapshots without cloning full scene DOM',
  },
  {
    id: 'love2d',
    name: 'LÖVE2D',
    adoptedPattern: 'Deterministic load/update/draw loop + SpriteBatch quad consolidation',
    runtimeModule: 'engineCore.ts + runtime/canvas2dAdapter.ts',
    mobileOptimization: 'Single direct-to-canvas drawImage pass per cached texture',
  },
  {
    id: 'cocos',
    name: 'Cocos',
    adoptedPattern: 'Lightweight Node action easing curves + BitmapFont / 512px atlas metadata',
    runtimeModule: 'pixelSpriteEngine.ts + qolbuCore.ts',
    mobileOptimization: 'Avoids heavy CSS/SVG animations via fixed-step numeric interpolation',
  },
  {
    id: 'godot',
    name: 'Godot',
    adoptedPattern: 'Hierarchical SceneTree containers + typed Signal Event Bus (MungilEngineApi)',
    runtimeModule: 'runtime/math3d.ts + bytecode.ts',
    mobileOptimization: 'Flat array propagation with lock/hide culling before draw traversal',
  },
  {
    id: 'unity',
    name: 'Unity',
    adoptedPattern: 'Transform + PhysicsPreset components + Prefab object pooling',
    runtimeModule: 'ecs.ts + runtime/math3d.ts + runtime/core.ts',
    mobileOptimization: 'Pre-allocated FixedObjectPool & SoA TypedArrays to reduce per-frame allocation pressure',
  },
  {
    id: 'unreal',
    name: 'Unreal Engine',
    adoptedPattern: 'Actor/Pawn/Controller split, LOD0-LOD2 decimation, and Forward Mobile material budget',
    runtimeModule: 'qolbuSpace3d.ts + generators.ts',
    mobileOptimization: 'Clamps heavy 3D assets to <=800 tris/char, <=1024px ASTC/WebP, <35 draw calls',
  },
];

export interface MobileAssetOptimizationPlan {
  sourceClass: 'pixel_sprite' | 'image_png_webp' | 'unreal_3d_model';
  targetTris: number;
  requestedInstances: number;
  plannedInstances: number;
  estimatedTrianglesPerFrame: number;
  instanceCountClamped: boolean;
  lodTiers: [number, number, number];
  atlasDimension: 256 | 512 | 1024;
  textureFormat: 'png_indexed_32' | 'webp_alpha' | 'astc_6x6_lite';
  shaderPipeline: 'DirectCanvas2D_ZeroPost' | 'ForwardMobile_LambertFog';
  estimatedDrawCalls: number;
  directToCanvasEligible: boolean;
  prePoolBytes: number;
  fusedEngines: FusedEngineId[];
}

export const MAX_MOBILE_ASSET_DIMENSION = 2048;
export const MAX_MOBILE_ASSET_INSTANCES = 4096;
export const MAX_MOBILE_SOURCE_TRIANGLES = 100_000_000;

type MobileAssetOptimizationInput = {
  sourceClass: MobileAssetOptimizationPlan['sourceClass'];
  rawTriangles?: number;
  width?: number;
  height?: number;
  instanceCount?: number;
  archetype?: 'character' | 'prop' | 'citadel' | 'vehicle' | 'crystal';
};

function boundedPositiveInteger(
  value: number | undefined,
  fallback: number,
  maximum: number,
  field: string
): number {
  const resolved = value ?? fallback;
  if (!Number.isSafeInteger(resolved) || resolved < 1 || resolved > maximum) {
    throw new RangeError(`INVALID_MOBILE_ASSET_${field.toUpperCase()}`);
  }
  return resolved;
}

/**
 * Design-time asset budget planner for the Itel A70 profile. It maps source
 * assets to bounded render plans; it does not import or instantiate Unity,
 * Unreal, Godot or any other third-party engine runtime.
 *
 * Invalid values fail closed rather than propagating NaN/Infinity into a
 * render plan. Source dimensions and work counts are strictly bounded.
 */
export function optimizeAssetForMobileHardware(
  input: MobileAssetOptimizationInput
): MobileAssetOptimizationPlan {
  if (input === null || typeof input !== 'object' ||
      !['pixel_sprite', 'image_png_webp', 'unreal_3d_model'].includes(input.sourceClass)) {
    throw new TypeError('INVALID_MOBILE_ASSET_SOURCE_CLASS');
  }
  const w = Math.max(16, boundedPositiveInteger(
    input.width, 128, MAX_MOBILE_ASSET_DIMENSION, 'width'
  ));
  const h = Math.max(16, boundedPositiveInteger(
    input.height, 128, MAX_MOBILE_ASSET_DIMENSION, 'height'
  ));
  const instances = boundedPositiveInteger(
    input.instanceCount, 1, MAX_MOBILE_ASSET_INSTANCES, 'instance_count'
  );
  if (input.archetype !== undefined &&
      !['character', 'prop', 'citadel', 'vehicle', 'crystal'].includes(input.archetype)) {
    throw new TypeError('INVALID_MOBILE_ASSET_ARCHETYPE');
  }

  if (input.sourceClass === 'pixel_sprite') {
    const atlasDimension: 256 | 512 | 1024 = w <= 64 && h <= 64 ? 256 : 512;
    return {
      sourceClass: 'pixel_sprite',
      targetTris: 2,
      requestedInstances: instances,
      plannedInstances: instances,
      estimatedTrianglesPerFrame: 2 * instances,
      instanceCountClamped: false,
      lodTiers: [2, 2, 2],
      atlasDimension,
      textureFormat: 'png_indexed_32',
      shaderPipeline: 'DirectCanvas2D_ZeroPost',
      estimatedDrawCalls: Math.min(8, Math.max(1, Math.ceil(instances / 4))),
      directToCanvasEligible: true,
      prePoolBytes: w * h * 4,
      fusedEngines: ['mugen', 'love2d', 'rpg_maker', 'cocos'],
    };
  }

  if (input.sourceClass === 'image_png_webp') {
    const clampedW = Math.min(1024, w);
    const clampedH = Math.min(1024, h);
    const atlasDimension: 256 | 512 | 1024 = clampedW <= 256 ? 256 : clampedW <= 512 ? 512 : 1024;
    return {
      sourceClass: 'image_png_webp',
      targetTris: 2,
      requestedInstances: instances,
      plannedInstances: instances,
      estimatedTrianglesPerFrame: 2 * instances,
      instanceCountClamped: false,
      lodTiers: [2, 2, 2],
      atlasDimension,
      textureFormat: 'webp_alpha',
      shaderPipeline: 'DirectCanvas2D_ZeroPost',
      estimatedDrawCalls: Math.min(12, Math.max(1, Math.ceil(instances / 3))),
      directToCanvasEligible: true,
      prePoolBytes: Math.round(clampedW * clampedH * 1.5),
      fusedEngines: ['cocos', 'love2d', 'renpy', 'godot'],
    };
  }

  if (input.rawTriangles !== undefined &&
      (!Number.isSafeInteger(input.rawTriangles) || input.rawTriangles < 1 ||
       input.rawTriangles > MAX_MOBILE_SOURCE_TRIANGLES)) {
    throw new RangeError('INVALID_MOBILE_ASSET_TRIANGLES');
  }
  const charCap = input.archetype === 'character'
    ? SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT
    : SPACE3D_CONSTANTS.PROP_TRIS_LIMIT;
  const rawTris = Math.max(12, input.rawTriangles ?? charCap);
  const lod0 = Math.min(charCap, rawTris);
  const lod1 = Math.max(12, Math.round(lod0 * 0.45));
  const lod2 = Math.min(12, lod0);
  const triangleBudget = CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame;
  const drawCallBudget = SPACE3D_CONSTANTS.MAX_DRAW_CALLS - 1;
  const instancesPerDrawCall = 3;
  const maxInstancesAtLod0 = Math.max(1, Math.floor(triangleBudget / lod0));
  const maxInstancesAtDrawCallBudget = drawCallBudget * instancesPerDrawCall;
  const plannedInstances = Math.min(
    instances,
    maxInstancesAtLod0,
    maxInstancesAtDrawCallBudget
  );
  const estimatedTrianglesPerFrame = plannedInstances * lod0;
  const batchedDc = Math.ceil(plannedInstances / instancesPerDrawCall);

  return {
    sourceClass: 'unreal_3d_model',
    targetTris: lod0,
    requestedInstances: instances,
    plannedInstances,
    estimatedTrianglesPerFrame,
    instanceCountClamped: plannedInstances !== instances,
    lodTiers: [lod0, lod1, lod2],
    atlasDimension: 1024,
    textureFormat: 'astc_6x6_lite',
    shaderPipeline: 'ForwardMobile_LambertFog',
    estimatedDrawCalls: batchedDc,
    directToCanvasEligible: false,
    prePoolBytes: lod0 * 48 + 1024 * 256,
    fusedEngines: ['unreal', 'unity', 'godot', 'cocos'],
  };
}

/** Returns a design-time set of compatible pattern profiles; it does not instantiate engines. */
export function selectFusedEngineStack(prompt: string, simKind = 'platformer'): {
  activeEngines: FusedEngineId[];
  architectureSummary: string;
} {
  const lower = prompt.toLowerCase();
  const stack = new Set<FusedEngineId>(['godot', 'unity', 'love2d']);

  if (/rpg|quest|npc|tile|desa|dungeon|switch/.test(lower) || simKind === 'rpg') {
    stack.add('rpg_maker');
  }
  if (/fight|combo|hitbox|parry|boss|mugen|sprite|pixel/.test(lower)) {
    stack.add('mugen');
  }
  if (/story|dialog|pilihan|choice|novel|renpy|cutscene|dubbing/.test(lower) || simKind === 'visual_novel') {
    stack.add('renpy');
  }
  if (/3d|unreal|fps|raycast|lowpoly|citadel|knight|mesh/.test(lower)) {
    stack.add('unreal');
  }
  if (/tween|ui|hud|mobile|cocos|card|rhythm/.test(lower)) {
    stack.add('cocos');
  }

  const activeEngines = Array.from(stack);
  return {
    activeEngines,
    architectureSummary: activeEngines
      .map((id) => ENGINE_FUSION_MATRIX.find((e) => e.id === id)?.name ?? id)
      .join(' + '),
  };
}

export type EngineLayerStatus = 'implemented' | 'bounded_mobile' | 'planned';

export interface UnifiedEngineArchitectureLayer {
  readonly layer: string;
  readonly name: string;
  readonly status: EngineLayerStatus;
  readonly canonicalModules: readonly string[];
  readonly mobileInvariant: string;
}

export const ENGINE_ARCHITECTURE_LAYERS: readonly UnifiedEngineArchitectureLayer[] = [
  {
    layer: '0.1',
    name: 'Origin-Rebased World Scale & Precision',
    status: 'implemented',
    canonicalModules: ['worldScale.ts'],
    mobileInvariant: '1000m cell rebasing prevents FP32 jitter on entry GPUs',
  },
  {
    layer: '0.2',
    name: 'Fixed-Step Deterministic Simulation Clock',
    status: 'implemented',
    canonicalModules: ['runtime/core.ts', 'canonicalContracts.ts', 'kernel.ts'],
    mobileInvariant: '30Hz fixed-step <= 3 substeps',
  },
  {
    layer: '1',
    name: 'Lazy Asset Streaming & Texture Pooling',
    status: 'implemented',
    canonicalModules: ['assetManager.ts', 'storage.ts'],
    mobileInvariant: 'MPAK7 LRU hard cap <= 300MB',
  },
  {
    layer: '2',
    name: 'Geometry, LOD0-LOD2, Sprites & GLES3 Shaders',
    status: 'implemented',
    canonicalModules: ['qolbuSpace3d.ts', 'browserMediaDecoder.ts', 'Gles3ShaderContract.kt'],
    mobileInvariant: '<= 44000 tris & <= 35 draw calls/frame',
  },
  {
    layer: '3',
    name: 'Particles VFX & Offline Video Animator',
    status: 'bounded_mobile',
    canonicalModules: ['vfxParticles.ts', 'imageForge.ts', 'offlineVideoAnimator.ts'],
    mobileInvariant: 'Deterministic pooled particle bursts & offline Canvas2D/WebM capture',
  },
  {
    layer: '4',
    name: 'Offline Music Synth & Bounded Audio Bus',
    status: 'implemented',
    canonicalModules: ['audio.ts', 'offlineMusicSynth.ts', 'SoundEngine.kt'],
    mobileInvariant: '16-voice capped compressor + offline 22kHz PCM WAV synthesis',
  },
  {
    layer: '5',
    name: 'Universal Movement, Collision & 3D Navigation',
    status: 'implemented',
    canonicalModules: ['universalMovementSystem.ts', 'navigation3d.ts', 'crowdAvoidance3d.ts'],
    mobileInvariant: 'Frame-exact AABB/CLSN boxes and deterministic crowd avoidance',
  },
  {
    layer: '6',
    name: 'Gameplay FSM, Enemy AI & Quest Narrative',
    status: 'implemented',
    canonicalModules: ['gameSimulation.ts', 'enemyAiSystem.ts'],
    mobileInvariant: 'SoA state updates and compact rollback deltas to reduce allocation pressure',
  },
  {
    layer: '7',
    name: 'Failover Deployment & Quota Protection',
    status: 'implemented',
    canonicalModules: ['backendConfig.ts', 'deploymentOrigins.ts', 'boundedRateLimitStore.ts'],
    mobileInvariant: 'Cloud Run failover readiness + bounded memory quota guards',
  },
  {
    layer: '8',
    name: 'Unified Asset Registry & Progressive Pipeline',
    status: 'implemented',
    canonicalModules: ['unifiedAssetPipeline.ts', 'runtime/assetRegistry.ts', 'adaptiveGamePipeline.ts'],
    mobileInvariant: 'Single canonical IndexedDB + runtime slot binding bridge',
  },
  {
    layer: '9',
    name: 'Unified Media Studio, Sandbox & Live Slots',
    status: 'implemented',
    canonicalModules: ['UnifiedMediaStudio.tsx', 'SandboxViewport.tsx', 'liveAssetBridge.ts'],
    mobileInvariant: 'Offline-first Image/Music/Video tools wired directly to gameplay slots',
  },
  {
    layer: '10',
    name: 'MungilLang Compiler, MBIN2 Register VM & C99/WASM',
    status: 'implemented',
    canonicalModules: ['mungilLang.ts', 'bytecode.ts', 'mungilC99Backend.ts', 'wasmWatCompiler.ts'],
    mobileInvariant: 'Capability-sandboxed register VM with C99 & WASM parity fixtures',
  },
  {
    layer: 'M',
    name: 'Itel A70 / Android Release Profile',
    status: 'implemented',
    canonicalModules: ['DeviceProfiler.kt', 'RuntimeDiagnostics.kt', 'AndroidRuntimeMonitor.kt'],
    mobileInvariant: 'Itel A70 (3GB RAM / Forward-Mobile) <= 300MB RAM',
  },
];

export interface UnifiedEngineArchitectureAudit {
  readonly ok: boolean;
  readonly contractVersion: string;
  readonly fusedEnginesCount: number;
  readonly layerCount: number;
  readonly maxDrawCalls: number;
  readonly maxTrianglesPerFrame: number;
  readonly maxManagedHeapMb: number;
  readonly fixedStepHz: number;
  readonly originCellMeters: number;
  readonly maxAudioVoices: number;
  readonly patternProfileCount: number;
  readonly hasModuleMappings: boolean;
  readonly runtimeCoverageVerified: false;
  readonly physicalDeviceBenchmarked: false;
  readonly auditScope: 'catalog-and-contract-invariants-only';
}

export type EngineHardwareTier = 'eco' | 'mid' | 'hd';

export interface WorldEngineSystemEntry {
  readonly id: string;
  readonly layerIndex: number;
  readonly layerName: string;
  readonly systemName: string;
  readonly status: EngineLayerStatus;
  readonly minTier: EngineHardwareTier;
  readonly canonicalModules: readonly string[];
  readonly ecoDegradation: string;
}

export const WORLD_ENGINE_51_SYSTEMS: readonly WorldEngineSystemEntry[] = [
  // LAYER 0: FOUNDATION
  { id: '0.1', layerIndex: 0, layerName: 'Foundation — World Physics', systemName: 'World Scale Engine', status: 'implemented', minTier: 'eco', canonicalModules: ['worldScale.ts'], ecoDegradation: '1000m origin rebasing keeps FP32 vertex precision jitter-free' },
  { id: '0.2', layerIndex: 0, layerName: 'Foundation — World Physics', systemName: 'Multi-Rate Deterministic Tick', status: 'implemented', minTier: 'eco', canonicalModules: ['runtime/core.ts', 'kernel.ts', 'canonicalContracts.ts'], ecoDegradation: '30Hz fixed-step <= 3 substeps; 12Hz deep-idle throttle' },
  { id: '0.3', layerIndex: 0, layerName: 'Foundation — World Physics', systemName: 'Real-World Physics Engine', status: 'bounded_mobile', minTier: 'eco', canonicalModules: ['kineticsAndEcosystem.ts', 'universalMovementSystem.ts'], ecoDegradation: 'AABB/capsule sweeps & aerodynamic drag without soft-body FEM' },
  { id: '0.4', layerIndex: 0, layerName: 'Foundation — World Physics', systemName: 'Coordinate & Precision', status: 'implemented', minTier: 'eco', canonicalModules: ['worldScale.ts', 'runtime/math3d.ts'], ecoDegradation: 'Deterministic sector-offset coords in Int32/Float32 buffers' },
  { id: '0.5', layerIndex: 0, layerName: 'Foundation — World Physics', systemName: 'Weather & Climate Core', status: 'bounded_mobile', minTier: 'eco', canonicalModules: ['proceduralEcosystem.ts', 'natureShaders.ts'], ecoDegradation: 'Biome-driven humidity/wind scalar + sky tint modulation' },

  // LAYER 1: MEMORY & STREAMING
  { id: '1.1', layerIndex: 1, layerName: 'Memory & Streaming', systemName: 'Virtual Texturing', status: 'bounded_mobile', minTier: 'mid', canonicalModules: ['storage.ts', 'assetManager.ts'], ecoDegradation: 'Eco falls back to <=512px MPAK7 mip-capped textures' },
  { id: '1.2', layerIndex: 1, layerName: 'Memory & Streaming', systemName: 'Nanite-Style Mesh Streaming', status: 'bounded_mobile', minTier: 'eco', canonicalModules: ['qolbuSpace3d.ts', 'glbRuntime.ts'], ecoDegradation: '3-tier LOD0..LOD2 instanced decimation <=44k tris/frame' },
  { id: '1.3', layerIndex: 1, layerName: 'Memory & Streaming', systemName: 'Predictive Asset Pre-Loading', status: 'implemented', minTier: 'eco', canonicalModules: ['assetManager.ts', 'storage.ts'], ecoDegradation: 'Bounded concurrent prefetch queue (max 2 on Tier 0)' },
  { id: '1.4', layerIndex: 1, layerName: 'Memory & Streaming', systemName: 'Memory Pool Architecture', status: 'implemented', minTier: 'eco', canonicalModules: ['runtime/preparedRegisterVm.ts', 'assetManager.ts', 'BytecodeVm.kt'], ecoDegradation: 'Zero-GC TypedArray & PcmScratchBuffer pools + trimMemory()' },
  { id: '1.5', layerIndex: 1, layerName: 'Memory & Streaming', systemName: 'Compression Pipeline', status: 'implemented', minTier: 'eco', canonicalModules: ['storage.ts', 'mungilCompact.ts'], ecoDegradation: 'MPAK7 indexed binary + MGC1 compact script serialization' },

  // LAYER 2: GRAPHICS & RENDERING
  { id: '2.1', layerIndex: 2, layerName: 'Graphics & Rendering', systemName: 'Global Illumination', status: 'bounded_mobile', minTier: 'mid', canonicalModules: ['natureShaders.ts', 'Gles3ShaderContract.kt'], ecoDegradation: 'Hemisphere ambient + solar Lambert directional shading' },
  { id: '2.2', layerIndex: 2, layerName: 'Graphics & Rendering', systemName: 'Hybrid Ray Tracing', status: 'planned', minTier: 'hd', canonicalModules: ['PbrLightingReference.kt'], ecoDegradation: 'Disabled on Eco/Mid; uses RoomEnvironment IBL probe' },
  { id: '2.3', layerIndex: 2, layerName: 'Graphics & Rendering', systemName: 'Volumetric Everything', status: 'bounded_mobile', minTier: 'mid', canonicalModules: ['natureShaders.ts', 'vfxParticles.ts'], ecoDegradation: 'Exponential distance fog + drifting cloud deck quads on Eco' },
  { id: '2.4', layerIndex: 2, layerName: 'Graphics & Rendering', systemName: 'Water & Fluid Rendering', status: 'implemented', minTier: 'eco', canonicalModules: ['natureShaders.ts', 'proceduralPbrTextures.ts'], ecoDegradation: 'Dual-wave vertex/normal ocean shader with zero shadow-map cost' },
  { id: '2.5', layerIndex: 2, layerName: 'Graphics & Rendering', systemName: 'Atmospheric Scattering', status: 'implemented', minTier: 'eco', canonicalModules: ['natureShaders.ts'], ecoDegradation: 'Single-pass analytic sky dome with solar azimuth gradient' },

  // LAYER 3: CHARACTER & ANIMATION
  { id: '3.1', layerIndex: 3, layerName: 'Character & Animation', systemName: 'Procedural Muscle & Fat Sim', status: 'bounded_mobile', minTier: 'mid', canonicalModules: ['humanoidGenerator.ts', 'BoundedSkinning.kt'], ecoDegradation: 'Bounded joint skinning (<=24 bones) on Eco' },
  { id: '3.2', layerIndex: 3, layerName: 'Character & Animation', systemName: 'Dynamic Cloth & Hair', status: 'planned', minTier: 'hd', canonicalModules: ['universalMovementSystem.ts'], ecoDegradation: 'Disabled on Eco; baked harmonic cloak sway' },
  { id: '3.3', layerIndex: 3, layerName: 'Character & Animation', systemName: 'Real-Time Facial Rigging', status: 'bounded_mobile', minTier: 'mid', canonicalModules: ['avatarStudio.ts'], ecoDegradation: '2-frame crisp sprite/atlas expression switch on Eco' },
  { id: '3.4', layerIndex: 3, layerName: 'Character & Animation', systemName: 'Adaptive Locomotion', status: 'implemented', minTier: 'eco', canonicalModules: ['universalMovementSystem.ts', 'gameplayMovementBridge.ts'], ecoDegradation: 'Deterministic FSM locomotion with coyote time & step smoothing' },
  { id: '3.5', layerIndex: 3, layerName: 'Character & Animation', systemName: 'Injury & Fatigue Visual', status: 'implemented', minTier: 'eco', canonicalModules: ['bowoSim.ts', 'sandboxSim.ts'], ecoDegradation: 'Emissive damage flash & stamina exhaustion feedback' },

  // LAYER 4: AUDIO
  { id: '4.1', layerIndex: 4, layerName: 'Audio — Sonic Immersion', systemName: 'Physical Modeling Audio', status: 'implemented', minTier: 'eco', canonicalModules: ['audio.ts', 'offlineMusicSynth.ts', 'SoundEngine.kt'], ecoDegradation: '16-voice bounded WebAudio/AudioTrack synth (zero external MP3s)' },
  { id: '4.2', layerIndex: 4, layerName: 'Audio — Sonic Immersion', systemName: 'Acoustic Ray Tracing', status: 'bounded_mobile', minTier: 'mid', canonicalModules: ['SpatialAudioMixer.kt', 'audio.ts'], ecoDegradation: 'Inverse-distance equal-power stereo panning on Eco' },
  { id: '4.3', layerIndex: 4, layerName: 'Audio — Sonic Immersion', systemName: 'Dynamic Music System', status: 'implemented', minTier: 'eco', canonicalModules: ['audio.ts', 'mungilMusic.ts'], ecoDegradation: 'Adaptive combat/exploration stem ducking & low-power pause' },
  { id: '4.4', layerIndex: 4, layerName: 'Audio — Sonic Immersion', systemName: 'Voice & Lip-Sync', status: 'bounded_mobile', minTier: 'eco', canonicalModules: ['SoundEngine.kt', 'generators.ts'], ecoDegradation: 'Platform TextToSpeech + subtitle timing metadata' },

  // LAYER 5: AI & ECOSYSTEM
  { id: '5.1', layerIndex: 5, layerName: 'AI & Ecosystem', systemName: '10,000+ NPC Autonomous Sim', status: 'bounded_mobile', minTier: 'hd', canonicalModules: ['enemyAiSystem.ts', 'crowdAvoidance3d.ts', 'runtime/soaWorld.ts'], ecoDegradation: 'Eco caps active SoA VM agents to <=16..32; Mid <=128' },
  { id: '5.2', layerIndex: 5, layerName: 'AI & Ecosystem', systemName: 'Living Ecosystem AI', status: 'implemented', minTier: 'eco', canonicalModules: ['proceduralEcosystem.ts', 'kineticsAndEcosystem.ts'], ecoDegradation: 'Deterministic biome flora/fauna regrowth & hazard ticks' },
  { id: '5.3', layerIndex: 5, layerName: 'AI & Ecosystem', systemName: 'NPC Memory & Relationship', status: 'implemented', minTier: 'eco', canonicalModules: ['gameSimulation.ts', 'qolbuKnowledge.ts'], ecoDegradation: 'Compact flag/trust registers in <1KB save state' },
  { id: '5.4', layerIndex: 5, layerName: 'AI & Ecosystem', systemName: 'Dynamic Economy Engine', status: 'bounded_mobile', minTier: 'eco', canonicalModules: ['sandboxSim.ts'], ecoDegradation: 'Deterministic village resource/craft recipe scarcity ratios' },
  { id: '5.5', layerIndex: 5, layerName: 'AI & Ecosystem', systemName: 'AI Director / Pacing', status: 'implemented', minTier: 'eco', canonicalModules: ['aiArena.ts', 'decisionJudge.ts'], ecoDegradation: 'Utility-scored wave pacing with zero LLM frame blocking' },

  // LAYER 6: GAMEPLAY & NARRATIVE
  { id: '6.1', layerIndex: 6, layerName: 'Gameplay & Narrative', systemName: 'Emergent Story Engine', status: 'implemented', minTier: 'eco', canonicalModules: ['gameSimulation.ts', 'promptDirector.ts'], ecoDegradation: 'State-driven quest beats & branching dialogue choices' },
  { id: '6.2', layerIndex: 6, layerName: 'Gameplay & Narrative', systemName: 'Destructible Everything', status: 'bounded_mobile', minTier: 'mid', canonicalModules: ['sandboxSim.ts', 'vfxParticles.ts'], ecoDegradation: 'Eco swaps harvested nodes via pooled instanced meshes + burst FX' },
  { id: '6.3', layerIndex: 6, layerName: 'Gameplay & Narrative', systemName: 'Craft & Material Chemistry', status: 'implemented', minTier: 'eco', canonicalModules: ['sandboxSim.ts', 'kineticsAndEcosystem.ts'], ecoDegradation: 'Deterministic recipe graph + wood/stone/fire state rules' },
  { id: '6.4', layerIndex: 6, layerName: 'Gameplay & Narrative', systemName: 'AI Companion System', status: 'implemented', minTier: 'eco', canonicalModules: ['aiArena.ts', 'NpcLocalAi3D.kt'], ecoDegradation: 'Local heuristic Qolbu companion orders (no cloud roundtrip)' },
  { id: '6.5', layerIndex: 6, layerName: 'Gameplay & Narrative', systemName: 'Procedural World Builder', status: 'implemented', minTier: 'eco', canonicalModules: ['generators.ts', 'gameProductionCompiler.ts', 'playableWorld.ts'], ecoDegradation: 'Seeded PRNG biome & level compiler under strict triangle caps' },

  // LAYER 7: NETWORKING & MULTIPLAYER
  { id: '7.1', layerIndex: 7, layerName: 'Networking & Multiplayer', systemName: 'Cloud-Authoritative Net', status: 'bounded_mobile', minTier: 'eco', canonicalModules: ['cloudSaveSync.ts', 'SnapshotPacketCodec.kt', 'SnapshotInterpolationBuffer.kt'], ecoDegradation: 'Offline-first local queue with bounded Firestore delta sync' },
  { id: '7.2', layerIndex: 7, layerName: 'Networking & Multiplayer', systemName: 'Spatial Partition Server', status: 'planned', minTier: 'mid', canonicalModules: ['worldScale.ts', 'SnapshotPacketCodec.kt'], ecoDegradation: 'Single-player local spatial sector grid when offline' },
  { id: '7.3', layerIndex: 7, layerName: 'Networking & Multiplayer', systemName: 'Anti-Cheat Telemetry', status: 'bounded_mobile', minTier: 'eco', canonicalModules: ['bytecode.ts', 'mcpHttpSecurity.ts', 'SaveImportGuard.kt'], ecoDegradation: 'FNV-1a checksum + MBIN2 bytecode verifier + bounded save guard' },
  { id: '7.4', layerIndex: 7, layerName: 'Networking & Multiplayer', systemName: 'Cross-Platform Sync', status: 'implemented', minTier: 'eco', canonicalModules: ['cloudSaveSync.ts', 'storage.ts'], ecoDegradation: 'Versioned JSON + MPAK7 cloud & local save portability' },
  { id: '7.5', layerIndex: 7, layerName: 'Networking & Multiplayer', systemName: 'Spectator & Replay Engine', status: 'implemented', minTier: 'eco', canonicalModules: ['diagnostics/mungilDiagnostics.ts', 'gameSimulation.ts'], ecoDegradation: 'Deterministic seed + bounded event trace ring buffer' },

  // LAYER 8: CONTENT PIPELINE & TOOLS
  { id: '8.1', layerIndex: 8, layerName: 'Content Pipeline & Tools', systemName: 'AI Asset Co-Pilot', status: 'implemented', minTier: 'eco', canonicalModules: ['UnifiedMediaStudio.tsx', 'imageGenerationProviders.ts', 'offlineVideoAnimator.ts'], ecoDegradation: 'Tier-0 offline procedural generators when cloud AI is absent' },
  { id: '8.2', layerIndex: 8, layerName: 'Content Pipeline & Tools', systemName: 'Node-Based Visual Scripting', status: 'implemented', minTier: 'eco', canonicalModules: ['mungilLang.ts', 'blueprintRuntimeAdapter.ts'], ecoDegradation: 'Compiles .mg / No-Code rules to verified MBIN2 bytecode' },
  { id: '8.3', layerIndex: 8, layerName: 'Content Pipeline & Tools', systemName: 'Real-Time Profiler & Debugger', status: 'implemented', minTier: 'eco', canonicalModules: ['DeveloperToolsPanel.tsx', 'AndroidRuntimeMonitor.kt', 'diagnostics/mungilDiagnostics.ts'], ecoDegradation: 'Low-overhead sampled ring buffers; off frame hot path' },
  { id: '8.4', layerIndex: 8, layerName: 'Content Pipeline & Tools', systemName: 'Modding SDK', status: 'implemented', minTier: 'eco', canonicalModules: ['mcpRouter.ts', 'mungilEngineHost.ts', 'portable-core/'], ecoDegradation: 'Capability-sandboxed VM + C99 ABI v1 host bridge' },
  { id: '8.5', layerIndex: 8, layerName: 'Content Pipeline & Tools', systemName: 'Universal Format Importer', status: 'implemented', minTier: 'eco', canonicalModules: ['projectImporters.ts', 'objToGlb.ts', 'gltfPreflight.ts'], ecoDegradation: 'Strict byte-limit preflight + auto-decimation/OBJ->GLB packing' },

  // LAYER 9: PLATFORM & COMPATIBILITY
  { id: '9.1', layerIndex: 9, layerName: 'Platform & Compatibility', systemName: 'Multi-Backend RHI', status: 'implemented', minTier: 'eco', canonicalModules: ['Gles3RenderBackend.kt', 'Bowo3DViewport.tsx', 'GameViewport.tsx'], ecoDegradation: 'WebGL2/WebGL1 + Canvas2D + Android API 21 GLES2/3 fallback' },
  { id: '9.2', layerIndex: 9, layerName: 'Platform & Compatibility', systemName: 'Adaptive Quality Scaler', status: 'implemented', minTier: 'eco', canonicalModules: ['powerScaler.ts', 'ResolutionScaler.tsx', 'Adaptive3DQualityController.kt'], ecoDegradation: 'Thermal-aware FPS limiter + dynamic resolution scaling (0.55x..1x)' },
  { id: '9.3', layerIndex: 9, layerName: 'Platform & Compatibility', systemName: 'Universal Input Layer', status: 'implemented', minTier: 'eco', canonicalModules: ['runtime/deviceInput.ts', 'SandboxViewport.tsx'], ecoDegradation: 'Unified keyboard, mouse, touch virtual pad, and standard Gamepad' },
  { id: '9.4', layerIndex: 9, layerName: 'Platform & Compatibility', systemName: 'Cloud & Edge Streaming', status: 'bounded_mobile', minTier: 'eco', canonicalModules: ['deploymentOrigins.ts', 'mcpOAuthServer.ts'], ecoDegradation: 'Origin-validated OAuth 2.1 + offline local fallback execution' },

  // LAYER 10: SECURITY, QA & DEPLOYMENT
  { id: '10.1', layerIndex: 10, layerName: 'Security, QA & Deployment', systemName: 'Automated AI Playtesting', status: 'implemented', minTier: 'eco', canonicalModules: ['gameProductionCompiler.ts', 'engineFusion.test.ts'], ecoDegradation: 'Headless fixed-step smoke & invariant test verification' },
  { id: '10.2', layerIndex: 10, layerName: 'Security, QA & Deployment', systemName: 'Crash Analytics', status: 'implemented', minTier: 'eco', canonicalModules: ['diagnostics/logStorage.ts', 'RuntimeDiagnostics.kt', 'AndroidRuntimeMonitor.kt'], ecoDegradation: 'Privacy-safe bounded AtomicFile / IndexedDB crash ring buffer' },
  { id: '10.3', layerIndex: 10, layerName: 'Security, QA & Deployment', systemName: 'One-Click Multi-Build', status: 'implemented', minTier: 'eco', canonicalModules: ['storage.ts', 'vite.config.ts'], ecoDegradation: 'Strict-CSP single-file HTML5 export + Vite PWA + Android APK' },
];

const TIER_RANK: Readonly<Record<EngineHardwareTier, number>> = {
  eco: 0,
  mid: 1,
  hd: 2,
};

export interface EvaluatedSystemCapability {
  readonly id: string;
  readonly layerIndex: number;
  readonly systemName: string;
  readonly status: EngineLayerStatus;
  readonly minTier: EngineHardwareTier;
  readonly mode: 'native' | 'degraded_eco' | 'disabled_for_tier';
  readonly canonicalModules: readonly string[];
  readonly note: string;
}

export function evaluateLayerCapabilitiesForTier(tier: EngineHardwareTier): {
  tier: EngineHardwareTier;
  layerCount: number;
  systemCount: number;
  nativeCount: number;
  degradedCount: number;
  disabledCount: number;
  systems: EvaluatedSystemCapability[];
} {
  const rank = TIER_RANK[tier];
  let nativeCount = 0;
  let degradedCount = 0;
  let disabledCount = 0;
  const systems: EvaluatedSystemCapability[] = WORLD_ENGINE_51_SYSTEMS.map((sys) => {
    const tierMet = rank >= TIER_RANK[sys.minTier];
    const mode: EvaluatedSystemCapability['mode'] =
      sys.status === 'planned'
        ? 'disabled_for_tier'
        : tierMet && (sys.status === 'implemented' || tier !== 'eco')
          ? 'native'
          : 'degraded_eco';
    if (mode === 'native') nativeCount += 1;
    else if (mode === 'degraded_eco') degradedCount += 1;
    else disabledCount += 1;
    return {
      id: sys.id,
      layerIndex: sys.layerIndex,
      systemName: sys.systemName,
      status: sys.status,
      minTier: sys.minTier,
      mode,
      canonicalModules: sys.canonicalModules,
      note: sys.ecoDegradation,
    };
  });
  const layerCount = new Set(WORLD_ENGINE_51_SYSTEMS.map((s) => s.layerIndex)).size;
  return {
    tier,
    layerCount,
    systemCount: WORLD_ENGINE_51_SYSTEMS.length,
    nativeCount,
    degradedCount,
    disabledCount,
    systems,
  };
}

export function auditUnifiedEngineArchitecture(): UnifiedEngineArchitectureAudit {
  const canonical = verifyCanonicalContractInvariants();
  const hasAllFused = ENGINE_FUSION_MATRIX.length === 8;
  const hasAllLayers = ENGINE_ARCHITECTURE_LAYERS.length === 13;
  const has51Systems = WORLD_ENGINE_51_SYSTEMS.length === 51;
  const has11WorldLayers = new Set(WORLD_ENGINE_51_SYSTEMS.map((s) => s.layerIndex)).size === 11;
  const hasModuleMappings =
    ENGINE_ARCHITECTURE_LAYERS.every((entry) => entry.canonicalModules.length > 0) &&
    WORLD_ENGINE_51_SYSTEMS.every((entry) => entry.canonicalModules.length > 0);
  const ok =
    canonical.ok &&
    hasAllFused &&
    hasAllLayers &&
    has51Systems &&
    has11WorldLayers &&
    hasModuleMappings &&
    CANONICAL_MOBILE_BUDGETS.maxDrawCalls <= 35 &&
    CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame <= 44_000 &&
    CANONICAL_MOBILE_BUDGETS.maxManagedHeapMb <= 300;

  return {
    ok,
    contractVersion: CANONICAL_MOBILE_BUDGETS.contractVersion,
    fusedEnginesCount: ENGINE_FUSION_MATRIX.length,
    layerCount: ENGINE_ARCHITECTURE_LAYERS.length,
    maxDrawCalls: CANONICAL_MOBILE_BUDGETS.maxDrawCalls,
    maxTrianglesPerFrame: CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame,
    maxManagedHeapMb: CANONICAL_MOBILE_BUDGETS.maxManagedHeapMb,
    fixedStepHz: canonical.budgets.fixedStepHz,
    originCellMeters: WORLD_CELL_METERS,
    maxAudioVoices: MAX_AUDIO_VOICES,
    patternProfileCount: ENGINE_FUSION_MATRIX.length,
    hasModuleMappings,
    runtimeCoverageVerified: false,
    physicalDeviceBenchmarked: false,
    auditScope: 'catalog-and-contract-invariants-only',
  };
}

export type UnifiedEcosystemRepoId =
  | 'qengine'
  | 'litember'
  | 't3d_engine'
  | 'devmber'
  | 'mungil_engine_v'
  | 'mungil_engine_prompt'
  | 'graphics_design_editor';

export interface UnifiedEcosystemRepoEntry {
  readonly id: UnifiedEcosystemRepoId;
  readonly displayName: string;
  readonly domain: string;
  readonly canonicalModules: readonly string[];
  readonly worldLayerIds: readonly string[];
  readonly fusedEngineIds: readonly FusedEngineId[];
  readonly ecoInvariant: string;
}

export const UNIFIED_ECOSYSTEM_REPOSITORIES: readonly UnifiedEcosystemRepoEntry[] = [
  {
    id: 'qengine',
    displayName: 'QEngine',
    domain: 'Web/PWA IDE, Multi-Tab Scripting, Scene Inspector & Live Runtime Shell',
    canonicalModules: ['engineCore.ts', 'gameProductionCompiler.ts', 'blueprintRuntimeAdapter.ts', 'mcpRouter.ts'],
    worldLayerIds: ['0.2', '6.5', '8.2', '8.4'],
    fusedEngineIds: ['godot', 'unity'],
    ecoInvariant: '30Hz fixed-step authoritative shell with sandboxed VM dispatch',
  },
  {
    id: 'litember',
    displayName: 'LiteMber',
    domain: 'Entry-Level Android / Itel A70 Power-Aware Frame & Zero-GC Runtime',
    canonicalModules: ['powerScaler.ts', 'runtime/preparedRegisterVm.ts', 'runtime/soaWorld.ts'],
    worldLayerIds: ['1.4', '5.1', '9.2'],
    fusedEngineIds: ['love2d', 'unity'],
    ecoInvariant: 'Zero-GC typed slabs + thermal FPS cap <=30Hz & <=300MB RAM',
  },
  {
    id: 't3d_engine',
    displayName: 'T3d-Engine',
    domain: 'Forward-Mobile 3D Geometry, LOD0-LOD2 Decimation, Navigation & Shaders',
    canonicalModules: ['qolbuSpace3d.ts', 'navigation3d.ts', 'crowdAvoidance3d.ts', 'natureShaders.ts'],
    worldLayerIds: ['0.1', '1.2', '2.1', '2.4', '2.5'],
    fusedEngineIds: ['unreal', 'godot'],
    ecoInvariant: 'LOD0<=800 tris/char, <=44k tris/frame, <=35 draw calls',
  },
  {
    id: 'devmber',
    displayName: 'DevMber',
    domain: 'MungilLang Compiler, MBIN2 Bytecode Verifier, C99/WASM Backends & Diagnostics',
    canonicalModules: ['mungilLang.ts', 'bytecode.ts', 'mungilC99Backend.ts', 'wasmWatCompiler.ts', 'diagnostics/mungilDiagnostics.ts'],
    worldLayerIds: ['7.3', '8.3', '10.1', '10.2'],
    fusedEngineIds: ['godot', 'love2d'],
    ecoInvariant: 'Deterministic MBIN2 v2 verification & bounded execution gas',
  },
  {
    id: 'mungil_engine_v',
    displayName: 'Mungil-Engine-v',
    domain: 'Unified Engine Core, Audio Synth, Video Capture, Physics & MPAK7 Storage',
    canonicalModules: ['audio.ts', 'offlineMusicSynth.ts', 'offlineVideoAnimator.ts', 'storage.ts', 'universalMovementSystem.ts'],
    worldLayerIds: ['0.3', '1.5', '3.4', '4.1', '4.3', '10.3'],
    fusedEngineIds: ['rpg_maker', 'mugen', 'renpy'],
    ecoInvariant: 'Tier-0 offline synthesis & MPAK7 compressed single-bundle export',
  },
  {
    id: 'mungil_engine_prompt',
    displayName: 'Mungil-engine-prompt-',
    domain: 'Cross-Modal Prompt Compiler, Concept Intelligence, Identity Anchor & AI Router',
    canonicalModules: ['promptTemplates.ts', 'promptDirector.ts', 'conceptIntelligence.ts', 'adaptiveGamePipeline.ts', 'aiPromptRouter.ts'],
    worldLayerIds: ['5.5', '6.1', '6.5', '8.1'],
    fusedEngineIds: ['renpy', 'rpg_maker'],
    ecoInvariant: 'Schema-validated JSON contracts with zero LLM calls in the frame loop',
  },
  {
    id: 'graphics_design_editor',
    displayName: 'graphics-design-editor',
    domain: '2D Vector/Pixel Sprite Forge, Atlas Packing, PBR Procedural Textures & VFX',
    canonicalModules: ['imageForge.ts', 'pixelSpriteEngine.ts', 'proceduralPbrTextures.ts', 'artStyles.ts', 'vfxParticles.ts'],
    worldLayerIds: ['2.4', '3.3', '6.2', '8.1'],
    fusedEngineIds: ['mugen', 'cocos', 'love2d'],
    ecoInvariant: '<=1024px ASTC/WebP texture atlases & pooled zero-overdraw VFX bursts',
  },
];

export interface UnifiedEcosystemBridgeResolution {
  readonly tier: EngineHardwareTier;
  readonly activeRepos: readonly UnifiedEcosystemRepoId[];
  readonly canonicalModules: readonly string[];
  readonly worldSystemIds: readonly string[];
  readonly fusedEngines: readonly FusedEngineId[];
  readonly maxDrawCalls: number;
  readonly maxTrianglesPerFrame: number;
  readonly maxManagedHeapMb: number;
}

/**
 * Resolves a cohesive cross-repository subsystem slice without spawning duplicate
 * registries or exceeding the canonical Itel A70 / Android API 21 hardware budget.
 */
export function resolveUnifiedEcosystemBridge(
  prompt: string,
  tier: EngineHardwareTier = 'eco',
): UnifiedEcosystemBridgeResolution {
  const lower = prompt.toLowerCase();
  const activeSet = new Set<UnifiedEcosystemRepoId>([
    'qengine',
    'litember',
    'devmber',
    'mungil_engine_v',
    'mungil_engine_prompt',
  ]);
  if (/\b(3d|mesh|glb|gltf|unreal|lowpoly|terrain|navigation|camera|fps|racing)\b/.test(lower)) {
    activeSet.add('t3d_engine');
  }
  if (/\b(sprite|pixel|vector|texture|pbr|vfx|poster|shader|ui|hud|image|portrait|editor)\b/.test(lower) || !activeSet.has('t3d_engine')) {
    activeSet.add('graphics_design_editor');
  }

  const activeRepos = UNIFIED_ECOSYSTEM_REPOSITORIES
    .filter((entry) => activeSet.has(entry.id))
    .map((entry) => entry.id);

  const modules = new Set<string>();
  const worldIds = new Set<string>();
  const fused = new Set<FusedEngineId>();

  for (const entry of UNIFIED_ECOSYSTEM_REPOSITORIES) {
    if (!activeSet.has(entry.id)) continue;
    entry.canonicalModules.forEach((m) => modules.add(m));
    entry.worldLayerIds.forEach((id) => worldIds.add(id));
    entry.fusedEngineIds.forEach((f) => fused.add(f));
  }

  return {
    tier,
    activeRepos,
    canonicalModules: Array.from(modules),
    worldSystemIds: Array.from(worldIds),
    fusedEngines: Array.from(fused),
    maxDrawCalls: tier === 'eco' ? CANONICAL_MOBILE_BUDGETS.maxDrawCalls : tier === 'mid' ? 64 : 120,
    maxTrianglesPerFrame: tier === 'eco' ? CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame : tier === 'mid' ? 110_000 : 250_000,
    maxManagedHeapMb: tier === 'eco' ? CANONICAL_MOBILE_BUDGETS.maxManagedHeapMb : tier === 'mid' ? 512 : 1024,
  };
}

export interface EcosystemEngineMigrationAdapter {
  readonly id: SupportedExternalEngine;
  readonly label: string;
  readonly extensions: string;
}

/** Canonical view of supported cross-engine migration formats owned by projectImporters.ts. */
export const TOP_ECOSYSTEM_ENGINE_ADAPTERS: readonly EcosystemEngineMigrationAdapter[] =
  SUPPORTED_ENGINE_FORMATS;

/** Resolves a file name, extension, or engine identifier to its canonical migration adapter. */
export function resolveEngineMigrationAdapter(
  fileNameOrHint: string,
): EcosystemEngineMigrationAdapter | null {
  const normalized = fileNameOrHint.trim().toLowerCase();
  if (!normalized) return null;
  const basename = normalized.split(/[\\/]/).pop() ?? normalized;

  // Prefer specific multi-part/exact markers before generic `.json` or `.txt` fallbacks.
  for (const entry of TOP_ECOSYSTEM_ENGINE_ADAPTERS) {
    const tokens = entry.extensions
      .toLowerCase()
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && t !== '.json' && t !== '.txt');
    for (const token of tokens) {
      if (token.startsWith('map*') && /^map\d*\.json$/.test(basename)) {
        return entry;
      }
      if (basename === token || basename.endsWith(token) || normalized === entry.id) {
        return entry;
      }
    }
  }

  for (const entry of TOP_ECOSYSTEM_ENGINE_ADAPTERS) {
    const tokens = entry.extensions
      .toLowerCase()
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.some((token) => basename.endsWith(token))) {
      return entry;
    }
  }

  return null;
}



