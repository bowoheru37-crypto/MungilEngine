import assert from 'node:assert/strict';
import test from 'node:test';
import { MungilAssetManager } from '../engine/assetManager.ts';
import { compileGameProductionRequest } from '../engine/gameProductionCompiler.ts';
import {
  buildSampleSvgAssetBytes,
  compileImageToMungilAsset,
} from '../engine/mungilImageCompiler.ts';
import { ResourceLifecycleRegistry } from '../engine/runtime/lifecycle.ts';
import {
  evaluateProductionGraphReadiness,
  registerCompiledImagePackage,
  releaseRegisteredImageBundle,
  resolveCompiledBundleFrame,
} from '../engine/unifiedAssetPipeline.ts';

const minimalDirector = {
  title: 'Arena Slice',
  conceptSummary: 'Playable 2D hero vertical slice.',
  designPillars: ['Responsive movement'],
  gameplay: {
    genre: '2D platformer',
    playerFantasy: 'Explore and fight',
    playerGoal: 'Reach exit',
    winLoseConditions: 'Reach goal or lose HP',
    coreLoop: ['Move', 'Jump'],
    mechanics: ['Jump', 'Attack'],
    controls: ['Keyboard', 'Touch'],
    difficultyCurve: 'Steady',
    feedbackAndGameFeel: 'Crisp pose feedback',
    progression: 'Stages',
    replayability: 'Score',
    accessibility: 'Remapping',
    acceptanceCriteria: ['Hero moves', 'Hero collides'],
  },
  recommendedSettings: {
    dimensionMode: '2D',
    cameraPerspective: 'side_scrolling',
    artStyle: 'pixel_art',
    skillMovement: 'aerial_leap',
    behavioralStyle: 'agile_trickster',
    dressStyle: 'Scout cloak',
    hairStyle: 'Short',
    colorMood: 'Cyan and slate',
  },
  visual: {
    artDirection: 'Crisp pixel sprites',
    palette: ['#0f172a', '#22d3ee', '#fbbf24'],
    lighting: 'Daylight',
    camera: 'Side',
    composition: 'Clear foreground',
    negativePrompt: 'No watermark',
    assetPrompts: [
      {
        name: 'Hero Sprite',
        assetType: 'character',
        purpose: 'Playable hero',
        positivePrompt: 'Pixel hero sprite',
        negativePrompt: 'None',
        exportTarget: 'PNG',
      },
    ],
    animationPrompts: ['Idle loop'],
    vfxPrompts: ['Dust'],
  },
  audio: {
    musicPrompt: 'Upbeat theme',
    ambiencePrompt: 'Wind',
    voiceDirection: 'None',
    mixDirection: 'Clear',
    soundEffects: [{ event: 'jump', prompt: 'Jump sound', priority: 'high' }],
  },
  scenes: [
    {
      name: 'Stage 1',
      narrativePurpose: 'Playable intro',
      gameplayBeats: ['Move', 'Jump'],
      visualPrompt: 'Platform courtyard',
      lighting: 'Bright',
      audioCues: ['Jump'],
    },
  ],
  technicalOptimization: ['Atlas sprites', 'Lazy load tier 0'],
  productionChecklist: ['Player', 'Scene', 'Collision'],
  assumptions: [],
  openQuestions: [],
};

test('registerCompiledImagePackage bridges SVG compile -> lazy AssetManager -> ExecutableAssetGraph -> release lifecycle', () => {
  const sample = buildSampleSvgAssetBytes('character');
  const compiled = compileImageToMungilAsset(sample.bytes, {
    role: 'character',
    fileName: sample.fileName,
    tier: 0,
    includeMovementStates: true,
  });
  assert.equal(compiled.ok, true);
  if (!compiled.ok) return;

  const production = compileGameProductionRequest({
    prompt: 'Buat game platformer 2D dengan karakter utama robot scout.',
    seed: 7,
    promptDirector: minimalDirector as never,
  });

  const beforeReadiness = evaluateProductionGraphReadiness(production.assetGraph);
  assert.equal(beforeReadiness.status, 'assets_pending');
  assert.ok(beforeReadiness.requiredCount >= 1);
  assert.equal(beforeReadiness.validatedCount, 0);

  const focusedSliceGraph = {
    ...production.assetGraph,
    nodes: production.assetGraph.nodes.filter((n) => n.targetSlot === '2d_hero'),
    edges: [],
  };

  const manager = new MungilAssetManager(0);
  const registry = new ResourceLifecycleRegistry();

  const reg = registerCompiledImagePackage(compiled, {
    assetManager: manager,
    resourceRegistry: registry,
    graph: focusedSliceGraph,
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) return;

  assert.ok(reg.bundle.boundGraphNodeId);
  assert.equal(reg.readiness?.status, 'slice_buildable');
  assert.equal(reg.readiness?.validatedCount, 1);

  const multiGraphReadiness = evaluateProductionGraphReadiness(
    production.assetGraph,
    new Map([[reg.bundle.boundGraphNodeId!, reg.bundle.contract]])
  );
  assert.equal(multiGraphReadiness.validatedCount, 1);
  assert.equal(multiGraphReadiness.status, 'assets_pending');
  assert.equal(manager.hasAsset(reg.bundle.assetKey), true);
  assert.equal(manager.getRefCount(reg.bundle.assetKey), 1);

  // Lazy binary materialization works only when requested
  assert.equal(manager.getBinaryAsset(reg.bundle.assetKey)?.byteLength, sample.bytes.byteLength);
  assert.equal(registry.getSnapshot().activeCount, 1);

  // Frame pose resolution yields valid clip + sourceRect + attack hitbox window
  const attackPose = resolveCompiledBundleFrame(reg.bundle, 'attack_light_1', 0.45);
  assert.equal(attackPose.state, 'attack_light_1');
  assert.ok(attackPose.sourceRect.width > 0 && attackPose.sourceRect.height > 0);
  assert.equal(attackPose.keyframe.hitboxActive, true);

  // Release + idempotent second release frees both manager cache and GPU lifecycle entry
  const rel1 = releaseRegisteredImageBundle(reg.bundle, { unloadUnused: true });
  assert.equal(rel1.released, true);
  assert.equal(rel1.remainingRefs, 0);
  assert.equal(registry.getSnapshot().activeCount, 0);

  const rel2 = releaseRegisteredImageBundle(reg.bundle, { unloadUnused: true });
  assert.equal(rel2.released, false);
});

test('registerCompiledImagePackage rejects invalid graphs without leaking resources and sanitizes pathPrefix', async () => {
  const sample = buildSampleSvgAssetBytes('character');
  const compiled = compileImageToMungilAsset(sample.bytes, {
    role: 'character',
    fileName: sample.fileName,
    tier: 0,
    includeMovementStates: true,
  });
  assert.equal(compiled.ok, true);
  if (!compiled.ok) return;

  const manager = new MungilAssetManager(0);
  const registry = new ResourceLifecycleRegistry();
  const invalidGraph = {
    schemaVersion: '1.0' as const,
    graphId: 'broken_graph',
    nodes: [{ id: 'asset_a', kind: 'asset' as const, label: 'A', status: 'planned' as const, sourceType: 'deterministic_planner' as const }],
    edges: [{ from: 'asset_a', to: 'nonexistent', kind: 'requires' as const }],
  };

  const res = registerCompiledImagePackage(compiled, {
    assetManager: manager,
    resourceRegistry: registry,
    graph: invalidGraph,
  });
  assert.equal(res.ok, false);
  assert.equal(registry.getSnapshot().activeCount, 0);

  const valid = registerCompiledImagePackage(compiled, { assetManager: manager });
  assert.equal(valid.ok, true);
  if (!valid.ok) return;
  const { persistCompiledBundleToAssetRegistry } = await import('../engine/unifiedAssetPipeline.ts');
  let savedPath = '';
  const persisted = await persistCompiledBundleToAssetRegistry(valid.bundle, {
    pathPrefix: '../../etc\\evil/../studio',
    saveFn: async (records) => {
      savedPath = records[0]?.path ?? '';
      return { saved: 1, totalBytes: records[0]?.size ?? 0 };
    },
  });
  assert.equal(persisted.savedToRegistry, true);
  assert.ok(!savedPath.includes('..'));
  assert.ok(!savedPath.includes('\\'));
  releaseRegisteredImageBundle(valid.bundle, { unloadUnused: true });
});
