import assert from 'node:assert/strict';
import test from 'node:test';
import { SPACE3D_CONSTANTS } from './qolbuSpace3d.ts';
import {
  ENGINE_ARCHITECTURE_LAYERS,
  ENGINE_FUSION_MATRIX,
  MAX_MOBILE_ASSET_DIMENSION,
  MAX_MOBILE_ASSET_INSTANCES,
  auditUnifiedEngineArchitecture,
  optimizeAssetForMobileHardware,
  selectFusedEngineStack,
} from './engineFusion.ts';

test('engine pattern mappings expose 13 layers and enforce bounded Itel A70 frame budgets', () => {
  const audit = auditUnifiedEngineArchitecture();
  assert.equal(audit.ok, true);
  assert.equal(audit.fusedEnginesCount, 8);
  assert.equal(audit.layerCount, 13);
  assert.ok(audit.maxDrawCalls <= 35);
  assert.ok(audit.maxTrianglesPerFrame <= 44_000);
  assert.ok(audit.maxManagedHeapMb <= 300);
  assert.equal(audit.fixedStepHz, 30);
  assert.equal(audit.patternProfileCount, 8);
  assert.equal(audit.hasModuleMappings, true);
  assert.equal(audit.runtimeCoverageVerified, false);
  assert.equal(audit.physicalDeviceBenchmarked, false);
  assert.equal(audit.auditScope, 'catalog-and-contract-invariants-only');

  assert.equal(ENGINE_FUSION_MATRIX.length, 8);
  assert.ok(ENGINE_ARCHITECTURE_LAYERS.some((layer) => layer.layer === '10'));

  const stack = selectFusedEngineStack('3D RPG boss battle with dialogue cutscene', 'rpg');
  assert.ok(stack.activeEngines.includes('rpg_maker'));
  assert.ok(stack.activeEngines.includes('mugen'));
  assert.ok(stack.activeEngines.includes('renpy'));
  assert.ok(stack.activeEngines.includes('unreal'));

  const opt3d = optimizeAssetForMobileHardware({
    sourceClass: 'unreal_3d_model',
    rawTriangles: 25_000,
    instanceCount: 12,
    archetype: 'character',
  });
  assert.ok(opt3d.targetTris <= SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT);
  assert.equal(opt3d.requestedInstances, 12);
  assert.equal(opt3d.plannedInstances, 12);
  assert.equal(opt3d.estimatedTrianglesPerFrame, 12 * opt3d.targetTris);
  assert.equal(opt3d.instanceCountClamped, false);
  assert.ok(opt3d.estimatedTrianglesPerFrame <= audit.maxTrianglesPerFrame);
  assert.ok(opt3d.estimatedDrawCalls < SPACE3D_CONSTANTS.MAX_DRAW_CALLS);

  const crowd = optimizeAssetForMobileHardware({
    sourceClass: 'unreal_3d_model',
    rawTriangles: 25_000,
    instanceCount: 100,
    archetype: 'character',
  });
  assert.equal(crowd.requestedInstances, 100);
  assert.equal(crowd.plannedInstances, 24);
  assert.equal(crowd.instanceCountClamped, true);
  assert.equal(crowd.estimatedTrianglesPerFrame, 43_200);
  assert.ok(crowd.estimatedTrianglesPerFrame <= audit.maxTrianglesPerFrame);
  assert.ok(crowd.estimatedDrawCalls < SPACE3D_CONSTANTS.MAX_DRAW_CALLS);

  const lowPolyCrowd = optimizeAssetForMobileHardware({
    sourceClass: 'unreal_3d_model',
    rawTriangles: 12,
    instanceCount: MAX_MOBILE_ASSET_INSTANCES,
    archetype: 'character',
  });
  assert.equal(lowPolyCrowd.requestedInstances, MAX_MOBILE_ASSET_INSTANCES);
  assert.equal(lowPolyCrowd.plannedInstances, (SPACE3D_CONSTANTS.MAX_DRAW_CALLS - 1) * 3);
  assert.equal(lowPolyCrowd.estimatedDrawCalls, SPACE3D_CONSTANTS.MAX_DRAW_CALLS - 1);
  assert.ok(lowPolyCrowd.estimatedTrianglesPerFrame <= audit.maxTrianglesPerFrame);

  assert.throws(() => optimizeAssetForMobileHardware({
    sourceClass: 'pixel_sprite', width: Number.NaN,
  }), /INVALID_MOBILE_ASSET_WIDTH/);
  assert.throws(() => optimizeAssetForMobileHardware({
    sourceClass: 'pixel_sprite', height: Infinity,
  }), /INVALID_MOBILE_ASSET_HEIGHT/);
  assert.throws(() => optimizeAssetForMobileHardware({
    sourceClass: 'pixel_sprite', instanceCount: 1.5,
  }), /INVALID_MOBILE_ASSET_INSTANCE_COUNT/);
  assert.throws(() => optimizeAssetForMobileHardware({
    sourceClass: 'unreal_3d_model', rawTriangles: Number.NaN,
  }), /INVALID_MOBILE_ASSET_TRIANGLES/);
  assert.throws(() => optimizeAssetForMobileHardware({
    sourceClass: 'image_png_webp', width: MAX_MOBILE_ASSET_DIMENSION + 1,
  }), /INVALID_MOBILE_ASSET_WIDTH/);
  assert.throws(() => optimizeAssetForMobileHardware({
    sourceClass: 'unreal_3d_model', instanceCount: MAX_MOBILE_ASSET_INSTANCES + 1,
  }), /INVALID_MOBILE_ASSET_INSTANCE_COUNT/);
  assert.throws(() => optimizeAssetForMobileHardware({
    sourceClass: 'unreal_3d_model', archetype: 'not-a-profile' as never,
  }), /INVALID_MOBILE_ASSET_ARCHETYPE/);
});
