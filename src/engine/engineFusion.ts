/**
 * Mungil Engine architecture pattern catalog and mobile budget planner.
 *
 * This file maps useful patterns from other engines to existing Mungil modules.
 * It does not bundle third-party engines, instantiate parallel runtimes, or
 * certify feature parity. Runtime ownership remains with the canonical modules.
 */

import { MAX_AUDIO_VOICES } from './audio.ts';
import { CANONICAL_MOBILE_BUDGETS, verifyCanonicalContractInvariants } from './canonicalContracts.ts';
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

export function auditUnifiedEngineArchitecture(): UnifiedEngineArchitectureAudit {
  const canonical = verifyCanonicalContractInvariants();
  const hasAllFused = ENGINE_FUSION_MATRIX.length === 8;
  const hasAllLayers = ENGINE_ARCHITECTURE_LAYERS.length === 13;
  const hasModuleMappings = ENGINE_ARCHITECTURE_LAYERS.every((entry) => entry.canonicalModules.length > 0);
  const ok =
    canonical.ok &&
    hasAllFused &&
    hasAllLayers &&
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

