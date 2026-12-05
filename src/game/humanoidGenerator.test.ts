import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exportHumanoidGlb,
  generateHumanoidAsset,
  validateHumanoidAsset,
} from '../engine/humanoidGenerator';
import { preflightGltf } from '../engine/gltfPreflight';

test('generates a deterministic 29-bone humanoid with normalized four-influence skinning', () => {
  const a = generateHumanoidAsset({ prompt: 'Fantasy guardian in ornate armor and cloak', seed: 1234, qualityTier: 'hero' });
  const b = generateHumanoidAsset({ prompt: 'Fantasy guardian in ornate armor and cloak', seed: 1234, qualityTier: 'hero' });
  assert.equal(a.seed, b.seed);
  assert.equal(a.skeleton.bones.length, 29);
  assert.deepEqual(a.report.animationNames, ['Idle', 'Walk', 'Run', 'Jump', 'Attack', 'HitReact', 'Death']);
  assert.equal(validateHumanoidAsset(a).valid, true);
  assert.equal(a.report.normalizedWeightVertices, a.report.vertexCount);
  assert.ok(a.report.triangleCount > 1000);
  assert.ok(a.report.triangleCount < 65000);
  a.dispose();
  b.dispose();
});

test('supports all mobile quality tiers and body silhouettes without breaking rig invariants', () => {
  for (const qualityTier of ['mobile', 'hero', 'cinematic'] as const) {
    for (const bodyType of ['athletic', 'slender', 'broad', 'heavy', 'chibi'] as const) {
      const asset = generateHumanoidAsset({ prompt: 'Stylized playable humanoid', seed: 99, qualityTier, bodyType });
      assert.equal(asset.report.valid, true, `${qualityTier}/${bodyType}`);
      assert.equal(asset.report.boneCount, 29);
      asset.dispose();
    }
  }
});

test('exports a self-contained GLB with one humanoid skin and named gameplay clips', async () => {
  const asset = generateHumanoidAsset({ prompt: 'Lantern knight hero', seed: 2026, qualityTier: 'mobile' });
  const bytes = await exportHumanoidGlb(asset);
  const report = preflightGltf(bytes);
  assert.equal(report.ok, true);
  assert.equal(report.format, 'glb');
  assert.ok(report.stats.estimatedTriangles > 1000);
  asset.dispose();
});
