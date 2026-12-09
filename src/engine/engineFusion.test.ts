import assert from 'node:assert/strict';
import test from 'node:test';
import { SPACE3D_CONSTANTS } from './qolbuSpace3d.ts';
import {
  ENGINE_ARCHITECTURE_LAYERS,
  ENGINE_FUSION_MATRIX,
  auditUnifiedEngineArchitecture,
  optimizeAssetForMobileHardware,
  selectFusedEngineStack,
} from './engineFusion.ts';

test('unified engine fusion exposes 13 architecture layers, 8 fused paradigms, and enforces Itel A70 budgets', () => {
  const audit = auditUnifiedEngineArchitecture();
  assert.equal(audit.ok, true);
  assert.equal(audit.fusedEnginesCount, 8);
  assert.equal(audit.layerCount, 13);
  assert.ok(audit.maxDrawCalls <= 35);
  assert.ok(audit.maxTrianglesPerFrame <= 44_000);
  assert.ok(audit.maxManagedHeapMb <= 300);
  assert.equal(audit.fixedStepHz, 30);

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
  assert.ok(opt3d.estimatedDrawCalls < SPACE3D_CONSTANTS.MAX_DRAW_CALLS);
});
