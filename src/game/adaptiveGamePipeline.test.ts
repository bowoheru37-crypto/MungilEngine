import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdaptiveGamePlan, discoverAndDownloadAssets, searchBuiltInAssetsForRequest, validateAdaptiveGamePlan, type AssetAcquisitionProvider } from '../engine/adaptiveGamePipeline.ts';
import { evaluateDrawCallBudget, runMultiAgentGamePipeline, runPreBuildAssetValidation } from '../engine/multiAgentStudio.ts';
import { parsePromptToGameSpecV2 } from '../engine/gameSpecV2.ts';
import { validateExecutableAssetGraph } from '../engine/gameProductionCompiler.ts';

test('selects a sprite platformer from Indonesian prompt cues', () => {
  const plan = createAdaptiveGamePlan('Buat game platformer 2D pixel art, karakter melompat dan mengumpulkan koin');
  assert.equal(plan.decisions.dimension, '2D');
  assert.equal(plan.decisions.gameplayMode, 'platformer');
  assert.equal(plan.decisions.camera.preset, 'side_scrolling');
  assert.ok(plan.assets.find(x => x.role === 'player')?.acceptedFormats.includes('png'));
  assert.deepEqual(validateAdaptiveGamePlan(plan), []);
});

test('selects 3D first person shooter and model formats', () => {
  const plan = createAdaptiveGamePlan('Create a 3D first person shooter with GLB enemies');
  assert.equal(plan.decisions.dimension, '3D');
  assert.equal(plan.decisions.gameplayMode, 'shooter');
  assert.equal(plan.decisions.camera.preset, 'first_person');
  assert.ok(plan.assets.find(x => x.role === 'player')?.acceptedFormats.includes('glb'));
});

test('keeps explicit settings authoritative', () => {
  const plan = createAdaptiveGamePlan('pixel platformer', { preferredDimension: '3D', preferredCamera: 'third_person', platform: 'web' });
  assert.equal(plan.decisions.dimension, '3D');
  assert.equal(plan.decisions.camera.preset, 'third_person');
  assert.equal(plan.decisions.platform, 'web');
});

test('does not invent a gameplay mode for an underspecified prompt', () => {
  const plan = createAdaptiveGamePlan('A quiet world made of glass');
  assert.equal(plan.decisions.gameplayMode, 'unknown');
  assert.ok(plan.assumptions.length > 0);
});

test('records provenance and rejects mutated prompt identity', () => {
  const plan = createAdaptiveGamePlan('Harvest herbs in a cozy village');
  assert.deepEqual(validateAdaptiveGamePlan(plan), []);
  plan.sourcePrompt = 'changed';
  assert.ok(validateAdaptiveGamePlan(plan).includes('Prompt provenance mismatch'));
});

test('downloads only license-cleared candidates with bounded bytes and matching signatures', async () => {
  const request = createAdaptiveGamePlan('2D pixel platformer').assets.find(x => x.role === 'player')!;
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  let downloads = 0;
  const provider: AssetAcquisitionProvider = {
    id: 'test-provider',
    async search() {
      return [
        { id: 'ok', title: 'CC0 sprite', sourceUrl: 'https://assets.example/source', downloadUrl: 'https://assets.example/file.png', creator: 'test', licenseId: 'CC0-1.0', commercialUseAllowed: true, fileFormat: 'png' },
        { id: 'unknown-license', title: 'Unknown license', sourceUrl: 'https://assets.example/source2', downloadUrl: 'https://assets.example/file2.png', creator: 'test', licenseId: '', commercialUseAllowed: true, fileFormat: 'png' },
        { id: 'bad-signature', title: 'Bad bytes', sourceUrl: 'https://assets.example/source3', downloadUrl: 'https://assets.example/file3.png', creator: 'test', licenseId: 'CC0-1.0', commercialUseAllowed: true, fileFormat: 'png' },
      ];
    },
    async download(candidate) {
      downloads += 1;
      return { bytes: candidate.id === 'bad-signature' ? new Uint8Array([1, 2, 3]) : png, mimeType: 'image/png', filename: 'sprite.png' };
    },
  };
  const result = await discoverAndDownloadAssets(request, provider);
  assert.equal(result.acquired.length, 1);
  assert.equal(result.acquired[0].state, 'downloaded_pending_inspection');
  assert.equal(result.rejected.length, 2);
  assert.equal(downloads, 2);
});

test('multi-agent generation carries the adaptive plan into the canonical blueprint', () => {
  const run = runMultiAgentGamePipeline({ seed: 731, prompt: 'Create a 2D pixel platformer with precise jumping' });
  assert.equal(run.blueprint.adaptiveGamePlan?.decisions.gameplayMode, 'platformer');
  assert.equal(run.blueprint.generationContext?.DimensionMode, '2D');
  assert.equal(run.blueprint.cameraPreset, 'side_scrolling');
  assert.ok(run.productionCompile);
  assert.deepEqual(validateExecutableAssetGraph(run.productionCompile.assetGraph), []);
  assert.ok(run.blueprint.productionCompile);
  assert.equal(run.blueprint.productionCompile.assetGraph.graphId, run.productionCompile.assetGraph.graphId);
});

test('finds compatible ready-to-apply built-in assets for an adaptive request', () => {
  const plan = createAdaptiveGamePlan('Create a 2D pixel RPG hero');
  const playerRequest = plan.assets.find(asset => asset.role === 'player')!;
  const matches = searchBuiltInAssetsForRequest(playerRequest);
  assert.ok(matches.some(item => item.id === 'ref_2d_lantern_paladin'));
  assert.ok(matches.every(item => item.slotId === playerRequest.targetSlot));
});

test('selects web platform defaults without imposing Android offline constraints', () => {
  const plan = createAdaptiveGamePlan('Create a web browser puzzle game');
  assert.equal(plan.decisions.platform, 'web');
  assert.equal(plan.decisions.targetFps, 60);
  assert.equal(plan.decisions.offlineRequired, false);
  const { spec } = parsePromptToGameSpecV2('Create a web browser puzzle game');
  assert.equal(spec.technicalReality.primaryTarget, 'modern mobile and desktop browsers');
  assert.equal(spec.technicalReality.offlineRequired, false);
  assert.ok(!spec.technicalReality.nonNegotiables.includes('must run offline'));
});

test('preserves the Android-first default while allowing explicit target overrides', () => {
  const { spec } = parsePromptToGameSpecV2('Buat game pixel RPG offline');
  assert.equal(spec.technicalReality.primaryTarget, 'low-end Android');
  assert.equal(spec.technicalReality.targetFps, 30);
  assert.equal(spec.technicalReality.offlineRequired, true);
  const desktop = parsePromptToGameSpecV2('Create a desktop 3D action game at 120 FPS', 3201, 0, { performanceTier: 'high' }).spec;
  assert.equal(desktop.technicalReality.primaryTarget, 'desktop PC');
  assert.equal(desktop.technicalReality.targetFps, 120);
  assert.equal(desktop.technicalReality.performanceTier, 'high');
});

test('supports cross-platform plans and retains long-prompt provenance safely', () => {
  const crossPlatform = createAdaptiveGamePlan('Build an Android and web cross-platform puzzle game');
  assert.equal(crossPlatform.decisions.platform, 'cross_platform');
  assert.ok(crossPlatform.decisions.targetFps >= 15);
  const longPrompt = 'Create a pixel adventure game with unusual mechanics. '.repeat(110);
  const longPlan = createAdaptiveGamePlan(longPrompt);
  assert.equal(longPlan.analysis.sourceTruncated, true);
  assert.deepEqual(validateAdaptiveGamePlan(longPlan), []);
});


test('rejects malformed nested adaptive plans without throwing', () => {
  const plan = createAdaptiveGamePlan('Create a 2D pixel platformer');
  const malformedCamera = {
    ...plan,
    decisions: { ...plan.decisions, camera: null },
  };
  const cameraErrors = validateAdaptiveGamePlan(malformedCamera);
  assert.ok(cameraErrors.includes('Camera, art or audiovisual decision is malformed'));

  const malformedAsset = { ...plan, assets: [null] };
  const assetErrors = validateAdaptiveGamePlan(malformedAsset);
  assert.ok(assetErrors.includes('Asset plan count is out of bounds'));
  assert.ok(assetErrors.includes('Asset request is malformed at index 0'));

  const inheritedAnalysis = Object.assign(Object.create({ inherited: true }), plan.analysis);
  const inheritedPrototypePlan = { ...plan, analysis: inheritedAnalysis };
  assert.deepEqual(validateAdaptiveGamePlan(inheritedPrototypePlan), ['Adaptive plan is missing required structural sections']);
});


test('draw-call budget evaluation preserves measurements and never manufactures a passing result', () => {
  const overBudget = evaluateDrawCallBudget(99, true);
  assert.equal(overBudget.drawCallsEst, 99);
  assert.equal(overBudget.passesA70, false);
  assert.equal(overBudget.passed, false);
  assert.match(overBudget.adjustments[0] ?? '', /no scene repair was performed/);

  const invalid = evaluateDrawCallBudget(Number.NaN, true);
  assert.equal(Number.isNaN(invalid.drawCallsEst), true);
  assert.equal(invalid.passed, false);

  const withinBudget = evaluateDrawCallBudget(20, true);
  assert.equal(withinBudget.drawCallsEst, 20);
  assert.equal(withinBudget.passesA70, true);
  assert.equal(withinBudget.passed, true);

  const otherBudgetFailed = evaluateDrawCallBudget(20, false);
  assert.equal(otherBudgetFailed.passed, false);
});

test('pre-build QA measures the supplied touch target and draw-call estimate without clamping', () => {
  const report = runPreBuildAssetValidation({
    drawCallsEst: 99,
    trisEst: 100,
    ramMbEst: 1,
    buttonSize: 32,
    styleId: 'pixel',
  });
  assert.equal(report.readyForRelease, false);
  assert.equal(report.checks.find(check => check.id === 'dc_cap')?.passed, false);
  assert.equal(report.checks.find(check => check.id === 'touch_hit')?.passed, false);
});
