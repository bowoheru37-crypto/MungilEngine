import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileGameProductionRequest,
  validateExecutableAssetGraph,
  validateProductionAssetBinding,
  validateProductionPromptTasks,
} from '../engine/gameProductionCompiler.ts';
import { buildUnifiedAssetContract } from '../engine/canonicalContracts.ts';

const director = {
  title: 'Tiny Planet',
  conceptSummary: 'A small robot repairs a ship on an alien planet.',
  designPillars: ['Exploration', 'Readable action', 'Resource recovery'],
  gameplay: {
    genre: '2D platformer', playerFantasy: 'Explore as a small robot', playerGoal: 'Repair the ship',
    winLoseConditions: 'Win by repairing the ship; fail when energy reaches zero.',
    coreLoop: ['Explore', 'Collect energy', 'Avoid creatures'],
    mechanics: ['Jump', 'Collect energy', 'Repair ship'],
    controls: ['Touch directional controls', 'Tap interact'],
    difficultyCurve: 'Introduce one hazard at a time.',
    feedbackAndGameFeel: 'Clear hit and pickup feedback.',
    progression: 'Unlock repair components.',
    replayability: 'Optional energy caches.',
    accessibility: 'Remappable controls and readable contrast.',
    acceptanceCriteria: ['Player moves left and right.', 'Jump respects collision.', 'Energy pickup updates HUD.', 'Repair objective completes.', 'Restart resets the level.'],
  },
  recommendedSettings: {
    dimensionMode: '2D', cameraPerspective: 'side_scrolling', artStyle: 'pixel_art',
    skillMovement: 'aerial_leap', behavioralStyle: 'agile_trickster',
    dressStyle: 'Compact repair robot shell', hairStyle: 'None', colorMood: 'Teal and amber',
  },
  visual: {
    artDirection: 'Readable pixel-art science fiction.',
    palette: ['#102a43', '#20c7b7', '#f5b942'],
    lighting: 'Soft alien daylight', camera: 'Side view', composition: 'Clear foreground silhouette',
    negativePrompt: 'No text, watermark, blurry edges.',
    assetPrompts: [
      { name: 'Player Robot', assetType: 'character', purpose: 'Playable player character', positivePrompt: 'Small repair robot sprite, teal shell, amber core.', negativePrompt: 'No extra limbs.', exportTarget: 'PNG transparent sprite' },
      { name: 'Planet Background', assetType: 'environment', purpose: 'First scene backdrop', positivePrompt: 'Alien planet layered background.', negativePrompt: 'No characters.', exportTarget: 'PNG 1024x512' },
      { name: 'Store Cover Key Art', assetType: 'other', purpose: 'Promotional cover art', positivePrompt: 'Robot and alien planet key art.', negativePrompt: 'No logo text.', exportTarget: 'PNG 16:9' },
    ],
    animationPrompts: ['Robot idle loop, 6 frames, 8 fps.', 'Robot walk cycle, 8 frames, 10 fps.'],
    vfxPrompts: ['Energy pickup burst', 'Repair sparks'],
  },
  audio: {
    musicPrompt: 'Looping exploratory synth theme, 90 BPM.',
    ambiencePrompt: 'Quiet alien wind and distant wildlife.',
    voiceDirection: 'Soft synthetic robot voice, Indonesian.',
    mixDirection: 'Keep UI and gameplay cues clear.',
    soundEffects: [
      { event: 'energy_pickup', prompt: 'Short bright energy chime.', priority: 'critical' },
      { event: 'jump', prompt: 'Soft mechanical jump cue.', priority: 'high' },
      { event: 'repair', prompt: 'Warm confirmation repair tone.', priority: 'normal' },
    ],
  },
  scenes: [
    { name: 'Planet Landing', narrativePurpose: 'Introduce the world.', gameplayBeats: ['Move', 'Jump'], visualPrompt: 'Alien landing site.', lighting: 'Soft daylight', audioCues: ['Wind'] },
    { name: 'Ship Repair', narrativePurpose: 'Complete the objective.', gameplayBeats: ['Collect parts', 'Repair'], visualPrompt: 'Damaged ship clearing.', lighting: 'Warm core light', audioCues: ['Repair hum'] },
  ],
  technicalOptimization: [
    'Atlas small sprites by material and animation state.',
    'Stream optional content outside the first playable scene.',
    'Keep texture dimensions within the canonical mobile budget.',
    'Use deterministic simulation ticks for gameplay animation.',
    'Release unused decoded assets when scenes change.',
  ],
  productionChecklist: ['Player', 'Scene', 'Collision', 'Objective', 'HUD'],
  assumptions: [],
  openQuestions: [],
};

test('compiles one brief into existing GameSpec and generation contracts', () => {
  const result = compileGameProductionRequest({
    prompt: 'Buat game platformer 2D tentang robot kecil menjelajahi planet asing, mengumpulkan energi dan memperbaiki pesawat.',
    seed: 42,
    promptDirector: director as never,
  });
  assert.equal(result.request.schemaVersion, '1.0.0');
  assert.equal(result.gameSpec.meta.originalPrompt, 'Buat game platformer 2D tentang robot kecil menjelajahi planet asing, mengumpulkan energi dan memperbaiki pesawat.');
  assert.ok(result.request.targets.includes('game_blueprint'));
  assert.ok(result.promptTasks.some((task) => task.kind === 'sprite'));
  assert.ok(result.promptTasks.some((task) => task.kind === 'audio'));
  assert.ok(result.promptTasks.some((task) => task.kind === 'gameplay' && task.requiredForVerticalSlice));
  assert.ok(result.promptTasks.some((task) => task.kind === 'vfx'));
  assert.ok(result.promptTasks.some((task) => task.kind === 'scene' && task.outputNodeId));
  assert.ok(result.promptTasks.some((task) => task.kind === 'audio_event' && task.dependsOn.length === 1));
  assert.ok(result.assetGraph.nodes.some((node) => node.label === 'Store Cover Key Art' && !node.targetSlot));
  assert.equal(result.request.constraints.platforms[0], result.adaptivePlan.decisions.platform);
  assert.equal(result.gameSpec.technicalReality.platformTargets?.[0], result.adaptivePlan.decisions.platform);
  assert.equal(result.request.constraints.targetFps, result.adaptivePlan.decisions.targetFps);
  assert.equal(result.gameSpec.technicalReality.targetFps, result.adaptivePlan.decisions.targetFps);
  const playerNode = result.assetGraph.nodes.find((node) => node.kind === 'asset' && node.targetSlot === '2d_hero');
  const playerTask = result.promptTasks.find((task) => task.outputNodeId === playerNode?.id);
  const animationTask = result.promptTasks.find((task) => task.kind === 'animation');
  assert.ok(playerTask && animationTask?.outputNodeId);
  assert.ok(animationTask.dependsOn.includes(playerTask.id), 'animation task must depend on its bound character asset');
  assert.deepEqual(validateExecutableAssetGraph(result.assetGraph), []);
  assert.deepEqual(validateProductionPromptTasks(result.promptTasks, result.assetGraph), []);
});

test('keeps explicit platform, dimensions, FPS and offline policy aligned across all canonical plans', () => {
  const result = compileGameProductionRequest({
    prompt: 'Create a web browser puzzle game with 3D scenes at 60 FPS.',
    platform: 'web',
  });
  assert.equal(result.adaptivePlan.decisions.platform, 'web');
  assert.equal(result.adaptivePlan.decisions.dimension, '3D');
  assert.equal(result.gameSpec.technicalReality.primaryTarget, 'modern mobile and desktop browsers');
  assert.ok(result.gameSpec.technicalReality.platformTargets?.includes('web'));
  assert.deepEqual(result.request.constraints.platforms, ['web']);
  assert.deepEqual(result.request.constraints.dimensions, ['3D']);
  assert.equal(result.request.constraints.targetFps, 60);
  assert.equal(result.request.constraints.offlineRequired, false);
  assert.equal(result.gameSpec.technicalReality.offlineRequired, false);
});

test('rejects slot and canonical asset-class mismatches in graph nodes', () => {
  const result = compileGameProductionRequest({ prompt: 'Create a 2D pixel game' });
  const mutable = JSON.parse(JSON.stringify(result.assetGraph)) as typeof result.assetGraph;
  mutable.nodes.push({
    id: 'bad_vfx_slot', kind: 'asset', label: 'Bad slot', status: 'planned',
    assetClass: 'image', targetSlot: 'vfx_effect', sourceType: 'deterministic_planner',
  });
  assert.ok(validateExecutableAssetGraph(mutable).includes('NODE_SLOT_ASSET_CLASS_MISMATCH'));
});

test('adaptive asset requests compile into tasks without a Prompt Director package', () => {
  const prompt = 'Build a web 2D side-scrolling platformer about a small robot, with enemy drones, a forest backdrop, music and collectible energy.';
  const adaptiveGamePlan = createAdaptiveGamePlan(prompt, { platform: 'web', preferredDimension: '2D', scope: 'vertical_slice' });
  const result = compileGameProductionRequest({ prompt, seed: 42, adaptiveGamePlan });

  assert.equal(result.adaptivePlan, adaptiveGamePlan);
  assert.equal(result.adaptiveGamePlan, adaptiveGamePlan);
  assert.equal(result.request.constraints.platforms[0], 'web');
  assert.equal(result.request.constraints.dimensions[0], '2D');
  assert.equal(result.request.constraints.targetFps, adaptiveGamePlan.decisions.targetFps);
  assert.equal(result.gameSpec.technicalReality.primaryTarget, 'modern mobile and desktop browsers');
  assert.ok(result.promptTasks.some((task) => task.kind === 'gameplay'));
  assert.ok(result.promptTasks.some((task) => task.kind === 'sprite' && task.target === '2d_hero'));
  assert.ok(result.promptTasks.some((task) => task.kind === 'audio' && task.target === 'audio_bgm'));
  assert.ok(result.assetGraph.nodes.some((node) => node.kind === 'asset' && node.targetSlot === '2d_hero'));
  assert.ok(result.assetGraph.nodes.some((node) => node.kind === 'asset' && node.targetSlot === 'ui_hud'));
  assert.deepEqual(validateExecutableAssetGraph(result.assetGraph), []);
  assert.deepEqual(validateProductionPromptTasks(result.promptTasks, result.assetGraph), []);
});

test('rejects malformed graph identifiers and dangling dependencies', () => {
  const errors = validateExecutableAssetGraph({
    schemaVersion: '1.0', graphId: 'graph_1',
    nodes: [{ id: 'asset_1', kind: 'asset', label: 'Asset', status: 'planned', sourceType: 'deterministic_planner' }],
    edges: [{ from: 'asset_1', to: 'missing', kind: 'requires' }],
  });
  assert.ok(errors.includes('DANGLING_GRAPH_EDGE'));
});

test('requires real canonical asset metadata before graph binding', () => {
  const result = compileGameProductionRequest({
    prompt: 'Buat game platformer 2D dengan karakter robot.',
    promptDirector: director as never,
  });
  const asset = result.assetGraph.nodes.find((node) => node.kind === 'asset' && node.targetSlot === '2d_hero');
  assert.ok(asset);
  const contract = buildUnifiedAssetContract({
    assetClass: 'sprite', assetId: asset!.id, slotId: '2d_hero',
    mime: 'image/png', bytes: 1024, checksum: 'sha256:example',
  });
  assert.equal(validateProductionAssetBinding(result.assetGraph, contract).ok, true);
  const cover = result.assetGraph.nodes.find((node) => node.kind === 'asset' && node.label === 'Store Cover Key Art');
  assert.ok(cover);
  const coverContract = buildUnifiedAssetContract({
    assetClass: 'image', assetId: cover!.id, slotId: '2d_backdrop',
    mime: 'image/png', bytes: 1024, checksum: 'sha256:cover',
  });
  assert.deepEqual(validateProductionAssetBinding(result.assetGraph, coverContract), { ok: false, reason: 'ASSET_NOT_RUNTIME_BINDABLE' });
  const wrong = buildUnifiedAssetContract({
    assetClass: 'image', assetId: asset!.id, slotId: '2d_backdrop',
    mime: 'image/png', bytes: 1024, checksum: 'sha256:example',
  });
  assert.deepEqual(validateProductionAssetBinding(result.assetGraph, wrong), { ok: false, reason: 'ASSET_CLASS_MISMATCH' });
});
