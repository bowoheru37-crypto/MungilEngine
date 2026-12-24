import test from 'node:test';
import assert from 'node:assert/strict';
import { compileGameProductionRequest, orderExecutableAssetGraph, validateExecutableAssetGraph, validateProductionAssetBinding } from '../engine/gameProductionCompiler.ts';
import { buildUnifiedAssetContract } from '../engine/canonicalContracts.ts';
import { createAdaptiveGamePlan } from '../engine/adaptiveGamePipeline.ts';
import { runMultiAgentGamePipeline } from '../engine/multiAgentStudio.ts';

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
  assert.ok(result.promptTasks.some((task) => task.kind === 'scene' && task.target === 'scene_environment'));
  assert.ok(result.assetGraph.nodes.some((node) => node.kind === 'scene' && node.label === 'Planet Landing'));
  assert.equal(result.assetGraph.nodes.find((node) => node.kind === 'scene' && node.label === 'Planet Landing')?.targetSlot, '3d_environment');
  assert.ok(result.promptTasks.some((task) => task.kind === 'animation' && /anticipation/i.test(task.prompt)));
  assert.ok(result.promptTasks.some((task) => task.kind === 'vfx' && /particle count\/lifetime/i.test(task.prompt)));
  assert.ok(result.promptTasks.some((task) => task.kind === 'video' && /shot sequence/i.test(task.prompt)));
  assert.ok(result.promptTasks.some((task) => task.kind === 'sprite' && /SPRITE TASK/.test(task.prompt)));
  assert.ok(result.promptTasks.some((task) => task.kind === 'audio' && /AUDIO|MUSIC TASK/.test(task.prompt)));
  assert.ok(result.assetGraph.nodes.some((node) => node.label === 'Store Cover Key Art' && !node.targetSlot));
  assert.deepEqual(validateExecutableAssetGraph(result.assetGraph), []);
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


test('adaptive planner decisions and canonical asset requests compile into one runtime graph', () => {
  const prompt = 'Build a web 2D side-scrolling platformer about a small robot, with enemy drones, a forest backdrop, music and collectible energy.';
  const adaptiveGamePlan = createAdaptiveGamePlan(prompt, { platform: 'web', preferredDimension: '2D', scope: 'vertical_slice' });
  const result = compileGameProductionRequest({ prompt, seed: 42, adaptiveGamePlan });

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
});

test('3D production planning emits explicit model tasks rather than image-generation tasks', () => {
  const options = { platform: 'android' as const, preferredDimension: '3D' as const, scope: 'vertical_slice' as const };
  const result = compileGameProductionRequest({
    prompt: 'Build a 3D exploration game with a playable character and modular props.',
    adaptiveOptions: options,
    promptDirector: director as never,
  });
  const character = result.promptTasks.find((task) => task.target === '3d_humanoid');
  assert.ok(character);
  assert.equal(character?.kind, 'model');
  assert.match(character?.prompt ?? '', /MODEL3D TASK/);
  assert.match(character?.prompt ?? '', /topology/i);

  const offline = compileGameProductionRequest({
    prompt: 'Build a 3D exploration game with a playable character and modular props.',
    adaptiveOptions: options,
  });
  assert.ok(offline.promptTasks.some((task) => task.kind === 'model' && /MODEL3D TASK/.test(task.prompt)));
});

test('multi-agent studio publishes the same adaptive decision and compiled graph', () => {
  const run = runMultiAgentGamePipeline({
    seed: 20261208,
    prompt: 'Buat game platformer 2D robot kecil untuk web, menjelajah hutan dan mengumpulkan energi.',
  });
  assert.ok(run.blueprint.adaptiveGamePlan);
  assert.ok(run.productionCompile);
  assert.equal(run.productionCompile.adaptiveGamePlan.decisions.platform, run.blueprint.adaptiveGamePlan.decisions.platform);
  assert.equal(run.productionCompile.adaptiveGamePlan.decisions.dimension, run.blueprint.adaptiveGamePlan.decisions.dimension);
  assert.deepEqual(validateExecutableAssetGraph(run.productionCompile.assetGraph), []);
});

test('computes deterministic topological production waves and deduplicates unsupported platform diagnostics', async () => {
  const { computeProductionSchedule } = await import('../engine/gameProductionCompiler.ts');

  const compiled = compileGameProductionRequest({
    prompt: 'Build a 2D pixel platformer with a robot hero and energy pickups.',
    platform: 'invalid_console_x',
    promptDirector: director as never,
  });
  const unsupportedCount = compiled.diagnostics.filter((d) => d.startsWith('UNSUPPORTED_PLATFORM:')).length;
  assert.equal(unsupportedCount, 1);

  const animTask = compiled.promptTasks.find((t) => t.kind === 'animation');
  const heroTask = compiled.promptTasks.find((t) => t.target === '2d_hero');
  const videoTask = compiled.promptTasks.find((t) => t.kind === 'video');
  assert.ok(animTask && heroTask && videoTask);
  assert.ok(animTask.dependsOn.includes(heroTask.id));
  assert.ok(videoTask.dependsOn.includes(heroTask.id));

  const schedule = computeProductionSchedule(compiled.promptTasks);
  assert.equal(schedule.hasCycle, false);
  assert.deepEqual(schedule.unresolvedDependencies, []);
  assert.ok(schedule.waves.length >= 2);
  assert.ok(schedule.orderedTaskIds.indexOf(heroTask.id) < schedule.orderedTaskIds.indexOf(animTask.id));
  assert.ok(schedule.orderedTaskIds.indexOf(animTask.id) < schedule.orderedTaskIds.indexOf(videoTask.id));
  assert.ok(schedule.criticalPathIds.includes(heroTask.id));

  // Cycle detection safety
  const cyclicSchedule = computeProductionSchedule([
    { ...compiled.promptTasks[0]!, id: 'task_a', dependsOn: ['task_b'], requiredForVerticalSlice: true },
    { ...compiled.promptTasks[1]!, id: 'task_b', dependsOn: ['task_a', 'missing_dep'], requiredForVerticalSlice: false },
  ]);
  assert.equal(cyclicSchedule.hasCycle, true);
  assert.equal(cyclicSchedule.unresolvedDependencies.length, 1);
});

test('orders production DAG prerequisites before dependents deterministically', () => {
  const graph = {
    schemaVersion: '1.0' as const,
    graphId: 'dag_order_test',
    nodes: [
      { id: 'scene_main', kind: 'scene' as const, label: 'Main scene', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
      { id: 'asset_hero', kind: 'asset' as const, label: 'Hero', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
      { id: 'anim_idle', kind: 'animation' as const, label: 'Idle', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
      { id: 'asset_backdrop', kind: 'asset' as const, label: 'Backdrop', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
    ],
    edges: [
      { from: 'scene_main', to: 'asset_hero', kind: 'requires' as const },
      { from: 'anim_idle', to: 'asset_hero', kind: 'requires' as const },
      { from: 'scene_main', to: 'asset_backdrop', kind: 'requires' as const },
    ],
  };
  const ordered = orderExecutableAssetGraph(graph);
  assert.equal(ordered.ok, true);
  if (!ordered.ok) return;
  const index = (id: string) => ordered.orderedNodeIds.indexOf(id);
  assert.ok(index('asset_hero') < index('scene_main'));
  assert.ok(index('asset_backdrop') < index('scene_main'));
  assert.ok(index('asset_hero') < index('anim_idle'));
  assert.deepEqual(ordered, orderExecutableAssetGraph(graph));
});

test('rejects dependency cycles before production scheduling', () => {
  const graph = {
    schemaVersion: '1.0' as const,
    graphId: 'dag_cycle_test',
    nodes: [
      { id: 'node_a', kind: 'asset' as const, label: 'A', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
      { id: 'node_b', kind: 'asset' as const, label: 'B', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
    ],
    edges: [
      { from: 'node_a', to: 'node_b', kind: 'requires' as const },
      { from: 'node_b', to: 'node_a', kind: 'requires' as const },
    ],
  };
  const result = orderExecutableAssetGraph(graph);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.errors.includes('DEPENDENCY_CYCLE'));
});

test('reports an unsupported platform diagnostic exactly once', () => {
  const result = compileGameProductionRequest({
    prompt: 'Build a small 2D platform game.',
    platform: 'unsupported-platform',
  });
  assert.equal(result.diagnostics.filter((item) => item === 'UNSUPPORTED_PLATFORM:unsupported-platform').length, 1);
});

test('orders independent nodes lexically and ignores presentation-only edges', () => {
  const graph = {
    schemaVersion: '1.0' as const,
    graphId: 'dag_non_execution_edges',
    nodes: [
      { id: 'z_asset', kind: 'asset' as const, label: 'Z', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
      { id: 'a_scene', kind: 'scene' as const, label: 'A', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
      { id: 'm_animation', kind: 'animation' as const, label: 'M', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
    ],
    edges: [
      { from: 'a_scene', to: 'z_asset', kind: 'bound_to' as const },
      { from: 'm_animation', to: 'a_scene', kind: 'plays_in' as const },
    ],
  };
  const result = orderExecutableAssetGraph(graph);
  assert.deepEqual(result, { ok: true, orderedNodeIds: ['a_scene', 'm_animation', 'z_asset'] });
});

test('does not return a partial order for an invalid production graph', () => {
  const graph = {
    schemaVersion: '1.0' as const,
    graphId: 'dag_invalid_edge',
    nodes: [
      { id: 'asset_valid', kind: 'asset' as const, label: 'Asset', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
    ],
    edges: [{ from: 'asset_valid', to: 'missing_asset', kind: 'requires' as const }],
  };
  const result = orderExecutableAssetGraph(graph);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.errors.includes('DANGLING_GRAPH_EDGE'));
});


test('orders maximum-size production DAGs deterministically without insertion-order dependence', () => {
  const nodeIds = Array.from({ length: 127 }, (_, index) => 'node_' + String(index).padStart(3, '0'));
  const nodes = [
    ...nodeIds.map((id) => ({
      id,
      kind: 'asset' as const,
      label: id,
      status: 'planned' as const,
      sourceType: 'deterministic_planner' as const,
    })),
    { id: 'zz_final', kind: 'scene' as const, label: 'Final scene', status: 'planned' as const, sourceType: 'deterministic_planner' as const },
  ];
  const edges = nodeIds.map((id) => ({ from: 'zz_final', to: id, kind: 'requires' as const }));
  const expected = { ok: true as const, orderedNodeIds: [...nodeIds, 'zz_final'] };

  assert.deepEqual(orderExecutableAssetGraph({ schemaVersion: '1.0', graphId: 'dag_heap_stress', nodes, edges }), expected);
  assert.deepEqual(orderExecutableAssetGraph({
    schemaVersion: '1.0',
    graphId: 'dag_heap_stress',
    nodes: [...nodes].reverse(),
    edges: [...edges].reverse(),
  }), expected);
});

test('validates graph node source metadata and keeps duplicate scene node IDs distinct', () => {
  const errors = validateExecutableAssetGraph({
    schemaVersion: '1.0',
    graphId: 'graph_source_checks',
    nodes: [
      {
        id: 'asset_bad_source',
        kind: 'asset',
        label: 'Bad source',
        status: 'planned',
        sourceType: 'untrusted_llm' as never,
      },
      {
        id: 'asset_huge_prompt',
        kind: 'asset',
        label: 'Huge prompt',
        status: 'planned',
        sourceType: 'prompt_director',
        sourcePrompt: 'x'.repeat(16_001),
      },
    ],
    edges: [],
  });
  assert.ok(errors.includes('INVALID_NODE_SOURCE'));
  assert.ok(errors.includes('INVALID_NODE_SOURCE_PROMPT'));

  const dupDirector = {
    ...director,
    scenes: [director.scenes[0]!, { ...director.scenes[0]! }],
  };
  const compiled = compileGameProductionRequest({
    prompt: 'Buat game platformer 2D dengan dua scene sama.',
    seed: 7,
    promptDirector: dupDirector as never,
  });
  const sceneNodes = compiled.assetGraph.nodes.filter((n) => n.kind === 'scene');
  assert.equal(sceneNodes.length, 2);
  assert.notEqual(sceneNodes[0]!.id, sceneNodes[1]!.id);
  assert.deepEqual(validateExecutableAssetGraph(compiled.assetGraph), []);
});


test('adaptive voice-over tasks remain separate from the gameplay SFX slot', () => {
  const compiled = compileGameProductionRequest({
    prompt: '2D side-scrolling platformer with NPC dialogue, spoken narration and action sound effects.',
    seed: 20261225,
    platform: 'web',
  });
  const voiceTask = compiled.promptTasks.find((task) => task.kind === 'voice');
  const sfxTask = compiled.promptTasks.find((task) => task.target === 'audio_sfx');

  assert.ok(voiceTask, 'voice direction must compile into a separate voice task');
  assert.equal(voiceTask.target, 'audio_voice');
  assert.ok(sfxTask, 'gameplay sound effects must retain the dedicated SFX target');

  const voiceNode = compiled.assetGraph.nodes.find((node) => node.id === voiceTask.outputNodeId);
  assert.ok(voiceNode, 'voice task must retain its canonical asset graph node');
  assert.equal(voiceNode.targetSlot, undefined, 'voice cue specifications must not bind to the SFX gameplay slot');
  assert.deepEqual(validateExecutableAssetGraph(compiled.assetGraph), []);
});

