import assert from 'node:assert/strict';
import test from 'node:test';
import { SPACE3D_CONSTANTS } from './qolbuSpace3d.ts';
import { SUPPORTED_ENGINE_FORMATS } from './projectImporters.ts';
import {
  ENGINE_ARCHITECTURE_LAYERS,
  ENGINE_FUSION_MATRIX,
  MAX_MOBILE_ASSET_DIMENSION,
  MAX_MOBILE_ASSET_INSTANCES,
  WORLD_ENGINE_51_SYSTEMS,
  auditUnifiedEngineArchitecture,
  evaluateLayerCapabilitiesForTier,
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

test('WORLD_ENGINE_51_SYSTEMS covers all 11 layers and gates heavy systems by hardware tier', () => {
  assert.equal(WORLD_ENGINE_51_SYSTEMS.length, 51);
  const uniqueIds = new Set(WORLD_ENGINE_51_SYSTEMS.map((s) => s.id));
  const uniqueLayers = new Set(WORLD_ENGINE_51_SYSTEMS.map((s) => s.layerIndex));
  assert.equal(uniqueIds.size, 51);
  assert.equal(uniqueLayers.size, 11);
  for (let layer = 0; layer <= 10; layer += 1) {
    assert.equal(uniqueLayers.has(layer), true, `Missing Layer ${layer}`);
  }
  assert.equal(WORLD_ENGINE_51_SYSTEMS.every((s) => s.canonicalModules.length > 0), true);

  const eco = evaluateLayerCapabilitiesForTier('eco');
  assert.equal(eco.layerCount, 11);
  assert.equal(eco.systemCount, 51);
  assert.equal(eco.systems.find((s) => s.id === '2.2')?.mode, 'disabled_for_tier'); // Hybrid Ray Tracing
  assert.equal(eco.systems.find((s) => s.id === '3.2')?.mode, 'disabled_for_tier'); // Dynamic Cloth & Hair
  assert.equal(eco.systems.find((s) => s.id === '5.1')?.mode, 'degraded_eco');      // 10,000+ NPC Autonomous Sim

  const mid = evaluateLayerCapabilitiesForTier('mid');
  assert.equal(mid.systems.find((s) => s.id === '2.2')?.mode, 'disabled_for_tier');
  assert.equal(mid.systems.find((s) => s.id === '1.1')?.mode, 'native'); // Virtual Texturing minTier: mid

  const hd = evaluateLayerCapabilitiesForTier('hd');
  assert.equal(hd.degradedCount, 0);
  assert.equal(hd.systems.find((s) => s.id === '5.1')?.mode, 'native');
  assert.equal(hd.systems.find((s) => s.id === '2.2')?.mode, 'disabled_for_tier'); // status === 'planned'

  // Import capability metadata belongs to the canonical project-importer owner,
  // not the engine pattern catalog. Keep this test tied to the real registry.
  assert.ok(SUPPORTED_ENGINE_FORMATS.length >= 15);
  assert.equal(SUPPORTED_ENGINE_FORMATS.find((adapter) => adapter.id === 'pico8')?.extensions.includes('.p8'), true);
  assert.equal(SUPPORTED_ENGINE_FORMATS.find((adapter) => adapter.id === 'gamemaker')?.extensions.includes('.yyp'), true);
});

test('UNIFIED_ECOSYSTEM_REPOSITORIES bridges all 7 ecosystem domains cleanly within mobile hardware budgets', async () => {
  const {
    UNIFIED_ECOSYSTEM_REPOSITORIES,
    resolveUnifiedEcosystemBridge,
  } = await import('./engineFusion.ts');

  assert.equal(UNIFIED_ECOSYSTEM_REPOSITORIES.length, 7);
  const repoIds = new Set(UNIFIED_ECOSYSTEM_REPOSITORIES.map((r) => r.id));
  for (const expected of [
    'qengine',
    'litember',
    't3d_engine',
    'devmber',
    'mungil_engine_v',
    'mungil_engine_prompt',
    'graphics_design_editor',
  ] as const) {
    assert.equal(repoIds.has(expected), true);
  }
  const validWorldIds = new Set(WORLD_ENGINE_51_SYSTEMS.map((s) => s.id));
  for (const repo of UNIFIED_ECOSYSTEM_REPOSITORIES) {
    assert.ok(repo.canonicalModules.length > 0);
    assert.ok(repo.worldLayerIds.every((id) => validWorldIds.has(id)));
  }

  const eco3d = resolveUnifiedEcosystemBridge('Build a 3D racing terrain game with lowpoly camera', 'eco');
  assert.ok(eco3d.activeRepos.includes('t3d_engine'));
  assert.ok(eco3d.activeRepos.includes('litember'));
  assert.ok(eco3d.maxDrawCalls <= 35);
  assert.ok(eco3d.maxTrianglesPerFrame <= 44_000);
  assert.ok(eco3d.maxManagedHeapMb <= 300);

  const sprite2d = resolveUnifiedEcosystemBridge('Build a 2D pixel sprite puzzle game with crisp HUD', 'eco');
  assert.ok(sprite2d.activeRepos.includes('graphics_design_editor'));
  assert.equal(sprite2d.activeRepos.includes('t3d_engine'), false);
});


