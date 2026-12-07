/**
 * Unified 8-Engine Streamlined Architecture Fusion (Mungil Engine V7)
 * Seamlessly blends RPG Maker, M.U.G.E.N, Ren'Py, LÖVE2D, Cocos, Godot, Unity, and Unreal
 * into zero-allocation, mobile-first runtime adapters for 2D pixel sprites, PNG/WebP images,
 * and Unreal-class 3D models on low-entry Android devices (Itel A70).
 */

import { SPACE3D_CONSTANTS } from './qolbuSpace3d.js';

export type FusedEngineId =
  | 'rpg_maker'
  | 'mugen'
  | 'renpy'
  | 'love2d'
  | 'cocos'
  | 'godot'
  | 'unity'
  | 'unreal';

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
    mobileOptimization: 'Zero-GC table-driven StateDef transitions + indexed MPAK7 color swaps',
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
    mobileOptimization: 'Pre-allocated FixedObjectPool & SoA TypedArrays (Zero-GC at 30 FPS)',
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
  lodTiers: [number, number, number];
  atlasDimension: 256 | 512 | 1024;
  textureFormat: 'png_indexed_32' | 'webp_alpha' | 'astc_6x6_lite';
  shaderPipeline: 'DirectCanvas2D_ZeroPost' | 'ForwardMobile_LambertFog';
  estimatedDrawCalls: number;
  directToCanvasEligible: boolean;
  prePoolBytes: number;
  fusedEngines: FusedEngineId[];
}

/**
 * Normalizes 2D pixel sprites, PNG/WebP textures, or Unreal-grade 3D meshes so they execute
 * stably inside Itel A70 hardware limits (<=35 draw calls, <=300MB RAM, 30 FPS lock).
 */
export function optimizeAssetForMobileHardware(input: {
  sourceClass: MobileAssetOptimizationPlan['sourceClass'];
  rawTriangles?: number;
  width?: number;
  height?: number;
  instanceCount?: number;
  archetype?: 'character' | 'prop' | 'citadel' | 'vehicle' | 'crystal';
}): MobileAssetOptimizationPlan {
  const w = Math.max(16, input.width ?? 128);
  const h = Math.max(16, input.height ?? 128);
  const instances = Math.max(1, input.instanceCount ?? 1);

  if (input.sourceClass === 'pixel_sprite') {
    const atlasDimension: 256 | 512 | 1024 = w <= 64 && h <= 64 ? 256 : 512;
    return {
      sourceClass: 'pixel_sprite',
      targetTris: 2 * instances,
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
      targetTris: 2 * instances,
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

  // Unreal-class 3D mesh mobile optimization: aggressive LOD decimation + instanced draw call clamping
  const charCap = input.archetype === 'character' ? SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT : SPACE3D_CONSTANTS.PROP_TRIS_LIMIT;
  const rawTris = Math.max(12, input.rawTriangles ?? charCap);
  const lod0 = Math.min(charCap, rawTris);
  const lod1 = Math.max(12, Math.round(lod0 * 0.45));
  const lod2 = Math.min(12, lod0);
  const batchedDc = Math.min(SPACE3D_CONSTANTS.MAX_DRAW_CALLS - 1, Math.max(1, Math.ceil(instances / 3)));

  return {
    sourceClass: 'unreal_3d_model',
    targetTris: lod0,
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
