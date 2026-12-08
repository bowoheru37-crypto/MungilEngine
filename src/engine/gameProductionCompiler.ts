/**
 * Additive prompt-to-production compiler.
 *
 * Reuses GameSpecV2, ConceptAnalysis, the provider-neutral generation request,
 * Prompt Director output, canonical UnifiedAssetContract and LiveAssetBridge.
 * This module owns planning metadata only; it does not duplicate asset bytes,
 * the asset registry, scene runtime, simulation, provider execution or compiler.
 */
import { computeChecksum } from './bytecode.ts';
import { analyzeConceptPrompt, MAX_CONCEPT_PROMPT_LENGTH, type ConceptAnalysis } from './conceptIntelligence.ts';
import { parsePromptToGameSpecV2, type GameSpecV2 } from './gameSpecV2.ts';
import {
  createAdaptiveGamePlan,
  validateAdaptiveGamePlan,
  type AdaptiveAssetRequest,
  type AdaptiveGameOptions,
  type AdaptiveGamePlan,
} from './adaptiveGamePipeline.ts';
import {
  ENGINE_GENERATION_SCHEMA_VERSION,
  type EngineGenerationRequest,
  type EngineGenerationTarget,
  type EngineGenerationModule,
} from './generationContracts.ts';
import { validatePromptDirectorPackage, type PromptDirectorPackage, type PromptDirectorAssetPrompt } from './promptDirector.ts';
import {
  UNIFIED_ASSET_CLASSES,
  validateUnifiedAssetContract,
  type UnifiedAssetContract,
  type UnifiedAssetClass,
} from './canonicalContracts.ts';
import { LIVE_GAMEPLAY_SLOTS } from './liveAssetBridge.ts';
import type { LiveGameplaySlotId } from './liveAssetBridge.ts';

export const GAME_PRODUCTION_COMPILER_VERSION = '1.0.0' as const;
export const GAME_PRODUCTION_GRAPH_LIMITS = Object.freeze({
  maxNodes: 128,
  maxEdges: 256,
  maxPromptTasks: 64,
  maxIdLength: 64,
});

export type ProductionNodeKind = 'asset' | 'scene' | 'animation' | 'audio_event';
export type ProductionEdgeKind = 'requires' | 'bound_to' | 'plays_in';
export type ProductionTaskKind = 'image' | 'sprite' | 'animation' | 'audio' | 'voice' | 'video' | 'gameplay' | 'vfx' | 'scene' | 'audio_event';

export interface ProductionGraphNode {
  id: string;
  kind: ProductionNodeKind;
  label: string;
  status: 'planned' | 'pending_asset' | 'validated';
  assetClass?: UnifiedAssetClass;
  targetSlot?: LiveGameplaySlotId;
  sourcePrompt?: string;
  sourceType: 'prompt_director' | 'deterministic_planner';
}

export interface ProductionGraphEdge {
  from: string;
  to: string;
  kind: ProductionEdgeKind;
}

export interface ExecutableAssetGraph {
  schemaVersion: '1.0';
  graphId: string;
  nodes: ProductionGraphNode[];
  edges: ProductionGraphEdge[];
}

export interface ProductionPromptTask {
  id: string;
  kind: ProductionTaskKind;
  target: string;
  prompt: string;
  negativePrompt: string;
  dependsOn: string[];
  outputNodeId?: string;
  requiredForVerticalSlice: boolean;
  status: 'planned';
}

export interface GameProductionCompileInput {
  prompt: string;
  requestId?: string;
  seed?: number;
  variationSalt?: number;
  platform?: string;
  adaptiveOptions?: AdaptiveGameOptions;
  adaptiveGamePlan?: AdaptiveGamePlan;
  promptDirector?: PromptDirectorPackage;
}

export interface GameProductionCompileResult {
  schemaVersion: typeof GAME_PRODUCTION_COMPILER_VERSION;
  request: EngineGenerationRequest;
  concept: ConceptAnalysis;
  gameSpec: GameSpecV2;
  adaptivePlan: AdaptiveGamePlan;
  adaptiveGamePlan: AdaptiveGamePlan;
  promptTasks: ProductionPromptTask[];
  assetGraph: ExecutableAssetGraph;
  assumptions: string[];
  diagnostics: string[];
  status: 'design_ready' | 'assets_pending' | 'blocked';
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const VALID_PLATFORMS = new Set(['android', 'ios', 'web', 'desktop', 'console', 'cross_platform']);
const TARGET_SET = new Set<string>([
  'game_blueprint', 'character', 'sprite', 'image', 'glb', 'humanoid_model', 'hud_layout', 'audiovisual',
]);

function stableId(prefix: string, value: string, index = 0): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 34) || 'item';
  const digest = computeChecksum(prefix + ':' + value + ':' + index).slice(0, 10);
  return (prefix + '_' + slug + '_' + digest).slice(0, GAME_PRODUCTION_GRAPH_LIMITS.maxIdLength);
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

function selectTargets(concept: ConceptAnalysis): EngineGenerationTarget[] {
  const targets: EngineGenerationTarget[] = ['game_blueprint'];
  if (concept.intent === 'character' || concept.intent === 'hybrid' || concept.signals.character.length > 0) {
    targets.push('character', 'sprite');
  }
  if (concept.intent === 'game' || concept.intent === 'hybrid') {
    targets.push('image', 'hud_layout', 'audiovisual');
  }
  return unique(targets).filter((target) => TARGET_SET.has(target));
}

function mapAsset(asset: PromptDirectorAssetPrompt, dimension: string): {
  assetClass: UnifiedAssetClass;
  slot: LiveGameplaySlotId | undefined;
  taskKind: ProductionTaskKind;
} {
  const type = asset.assetType;
  const label = (asset.name + ' ' + asset.purpose).toLowerCase();
  if (/cover|key art|store art|marketing|poster|thumbnail/.test(label)) {
    return { assetClass: 'image', slot: undefined, taskKind: 'image' };
  }
  if (type === 'character' || type === 'sprite') {
    return dimension === '3D'
      ? { assetClass: 'humanoid', slot: '3d_humanoid', taskKind: 'image' }
      : { assetClass: 'sprite', slot: '2d_hero', taskKind: 'sprite' };
  }
  if (type === 'environment' || type === 'texture') {
    return dimension === '3D'
      ? { assetClass: 'image', slot: '3d_texture', taskKind: 'image' }
      : { assetClass: 'image', slot: '2d_backdrop', taskKind: 'image' };
  }
  if (type === '3d-model') return { assetClass: 'glb', slot: '3d_prop', taskKind: 'image' };
  if (type === 'ui') return { assetClass: 'hud', slot: 'ui_hud', taskKind: 'image' };
  return { assetClass: 'image', slot: undefined, taskKind: 'image' };
}

function buildPromptTasks(
  prompt: string,
  director: PromptDirectorPackage | undefined,
  adaptivePlan: AdaptiveGamePlan
): { tasks: ProductionPromptTask[]; nodes: ProductionGraphNode[]; edges: ProductionGraphEdge[]; sceneNodes: ProductionGraphNode[] } {
  const tasks: ProductionPromptTask[] = [];
  const nodes: ProductionGraphNode[] = [];
  const edges: ProductionGraphEdge[] = [];
  const sceneNodes: ProductionGraphNode[] = [];
  const nodeCount = () => nodes.length + sceneNodes.length;
  const canAdd = (taskCount = 1, nodeCountToAdd = 1, edgeCountToAdd = 0) =>
    tasks.length + taskCount <= GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks &&
    nodeCount() + nodeCountToAdd <= GAME_PRODUCTION_GRAPH_LIMITS.maxNodes &&
    edges.length + edgeCountToAdd <= GAME_PRODUCTION_GRAPH_LIMITS.maxEdges;

  const gameplayId = stableId('task', 'gameplay vertical slice');
  const gameplayDetails = director
    ? [
        'Implement the authoritative gameplay vertical slice from the validated design package.',
        'Genre: ' + director.gameplay.genre,
        'Player fantasy: ' + director.gameplay.playerFantasy,
        'Player goal: ' + director.gameplay.playerGoal,
        'Win/loss: ' + director.gameplay.winLoseConditions,
        'Core loop: ' + director.gameplay.coreLoop.join(' -> '),
        'Mechanics: ' + director.gameplay.mechanics.join('; '),
        'Controls: ' + director.gameplay.controls.join('; '),
        'Difficulty: ' + director.gameplay.difficultyCurve,
        'Progression: ' + director.gameplay.progression,
        'Accessibility: ' + director.gameplay.accessibility,
        'Acceptance criteria: ' + director.gameplay.acceptanceCriteria.join('; '),
        'Original brief: ' + prompt.slice(0, 1800),
      ].join('\n')
    : 'Compile the supplied brief into bounded Mungil gameplay modules. Preserve explicit mechanics; define player input, state transitions, objective, win/loss and restart. Source brief: ' + prompt.slice(0, 1800);
  tasks.push({
    id: gameplayId, kind: 'gameplay', target: 'mungil_gameplay',
    prompt: gameplayDetails,
    negativePrompt: 'No unrestricted native code, arbitrary scripts, unverified runtime capabilities, or presentation-only state mutation.',
    dependsOn: [], requiredForVerticalSlice: true, status: 'planned',
  });

  if (!director) {
    const canonicalClassFor = (request: AdaptiveAssetRequest): UnifiedAssetClass => {
      if (request.kind === 'sprite') return 'sprite';
      if (request.kind === 'model') return 'glb';
      if (request.kind === 'rig') return 'humanoid';
      if (request.kind === 'audio') return 'audio';
      if (request.kind === 'ui') return 'hud';
      if (request.kind === 'vfx') return 'vfx';
      return 'image';
    };
    const taskKindFor = (request: AdaptiveAssetRequest): ProductionTaskKind => {
      if (request.role === 'voice') return 'voice';
      if (request.kind === 'audio') return 'audio';
      if (request.kind === 'animation') return 'animation';
      if (request.kind === 'sprite') return 'sprite';
      if (request.kind === 'vfx') return 'vfx';
      return 'image';
    };

    adaptivePlan.assets.slice(0, GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks - tasks.length).forEach((request, index) => {
      const assetClass = canonicalClassFor(request);
      const targetSlot = LIVE_GAMEPLAY_SLOTS.some((slot) => slot.id === request.targetSlot)
        ? request.targetSlot as LiveGameplaySlotId
        : undefined;
      const audioNeedsEvent = request.kind === 'audio' && targetSlot !== undefined;
      if (!canAdd(audioNeedsEvent ? 2 : 1, audioNeedsEvent ? 2 : 1, audioNeedsEvent ? 1 : 0)) return;

      const assetId = stableId('asset', request.id, index);
      const taskId = stableId('task', request.id, index);
      const sourcePrompt = [
        request.description,
        'Search queries: ' + request.searchQueries.join(' | '),
        'Accepted formats: ' + request.acceptedFormats.join(', '),
        'Preferred format: ' + request.preferredFormat,
        'Required capabilities: ' + request.requiredCapabilities.join(', '),
        'Quality gates: ' + request.qualityGates.join('; '),
        'License: require known license provenance and commercial-use permission.',
        'Fallback: ' + request.generationFallback,
      ].join('\n').slice(0, 8_000);
      nodes.push({
        id: assetId,
        kind: 'asset',
        label: (request.role + ': ' + request.description).slice(0, 240),
        status: 'planned',
        assetClass,
        targetSlot,
        sourcePrompt,
        sourceType: 'deterministic_planner',
      });
      tasks.push({
        id: taskId,
        kind: taskKindFor(request),
        target: targetSlot ?? request.targetSlot,
        prompt: sourcePrompt,
        negativePrompt: 'Do not use unknown-license assets, active scripts, executable shaders, or unsupported runtime formats.',
        dependsOn: [],
        outputNodeId: assetId,
        requiredForVerticalSlice: ['player', 'environment', 'hud', 'music', 'sfx'].includes(request.role),
        status: 'planned',
      });

      if (audioNeedsEvent) {
        const eventId = stableId('event', request.id, index);
        const eventTaskId = stableId('task_event', request.id, index);
        nodes.push({
          id: eventId,
          kind: 'audio_event',
          label: (request.role + ' event binding').slice(0, 240),
          status: 'planned',
          sourcePrompt: request.description,
          sourceType: 'deterministic_planner',
        });
        edges.push({ from: eventId, to: assetId, kind: 'requires' });
        tasks.push({
          id: eventTaskId,
          kind: 'audio_event',
          target: 'audio_event_binding',
          prompt: 'Bind the validated audio asset to its gameplay trigger. Define event ID, concurrency, priority, cooldown and fallback.',
          negativePrompt: 'Do not execute imported scripts or untrusted event handlers.',
          dependsOn: [],
          outputNodeId: eventId,
          requiredForVerticalSlice: true,
          status: 'planned',
        });
      }
    });
    return { tasks, nodes, edges, sceneNodes };
  }

  const dimension = adaptivePlan.decisions.dimension;
  director.visual.assetPrompts.forEach((asset, index) => {
    if (!canAdd()) return;
    const mapped = mapAsset(asset, dimension);
    const id = stableId('asset', asset.name, index);
    const taskId = stableId('task', asset.name, index);
    const isPromotional = /cover|key art|store art|marketing|poster|thumbnail/i.test(asset.name + ' ' + asset.purpose);
    nodes.push({
      id, kind: 'asset', label: asset.name, status: 'planned',
      assetClass: mapped.assetClass, targetSlot: isPromotional ? undefined : mapped.slot,
      sourcePrompt: asset.positivePrompt, sourceType: 'prompt_director',
    });
    tasks.push({
      id: taskId, kind: mapped.taskKind, target: mapped.slot ?? (isPromotional ? 'promotional_art' : mapped.assetClass),
      prompt: asset.positivePrompt + ' Export: ' + asset.exportTarget,
      negativePrompt: [asset.negativePrompt, director.visual.negativePrompt].filter(Boolean).join('; '),
      dependsOn: [], outputNodeId: id,
      requiredForVerticalSlice: !isPromotional && /player|hero|character|environment|background|terrain/i.test(asset.name + ' ' + asset.purpose),
      status: 'planned',
    });
  });

  const addAudioTask = (name: string, kind: 'audio' | 'voice', promptText: string, index: number, slot?: LiveGameplaySlotId) => {
    if (!canAdd(2, 2, 1)) return;
    const id = stableId('asset', name, index);
    const taskId = stableId('task', name, index);
    const eventId = stableId('event', name, index);
    const eventTaskId = stableId('task_event', name, index);
    nodes.push({
      id, kind: 'asset', label: name, status: 'planned', assetClass: 'audio',
      targetSlot: slot, sourcePrompt: promptText, sourceType: 'prompt_director',
    });
    nodes.push({
      id: eventId, kind: 'audio_event', label: name + ' event binding', status: 'planned',
      sourcePrompt: promptText, sourceType: 'prompt_director',
    });
    edges.push({ from: eventId, to: id, kind: 'requires' });
    tasks.push({
      id: taskId, kind, target: kind === 'audio' ? (slot ?? 'audio_asset') : 'voice',
      prompt: promptText, negativePrompt: 'No copyrighted melodies, unlicensed samples, or imitation of a living artist.',
      dependsOn: [], outputNodeId: id,
      requiredForVerticalSlice: name === 'Gameplay BGM' || name === 'SFX energy_pickup' || name === 'SFX jump',
      status: 'planned',
    });
    tasks.push({
      id: eventTaskId, kind: 'audio_event', target: 'audio_event_binding',
      prompt: 'Bind the validated audio asset to the gameplay event "' + name + '". Define trigger, concurrency, priority, cooldown and fallback behavior.',
      negativePrompt: 'Do not execute imported scripts or untrusted event handlers.',
      dependsOn: [], outputNodeId: eventId,
      requiredForVerticalSlice: name.startsWith('SFX '), status: 'planned',
    });
  };
  addAudioTask('Gameplay BGM', 'audio', director.audio.musicPrompt, 0, 'audio_bgm');
  addAudioTask('Environment ambience', 'audio', director.audio.ambiencePrompt, 1);
  addAudioTask('Character voice', 'voice', director.audio.voiceDirection, 2);
  director.audio.soundEffects.forEach((effect, index) => {
    addAudioTask('SFX ' + effect.event, 'audio', effect.prompt, index + 3, 'audio_sfx');
  });

  director.visual.animationPrompts.forEach((animation, index) => {
    if (!canAdd()) return;
    const id = stableId('animation', animation, index);
    const taskId = stableId('task', 'animation ' + animation, index);
    nodes.push({
      id, kind: 'animation', label: animation.slice(0, 120), status: 'planned',
      sourcePrompt: animation, sourceType: 'prompt_director',
    });
    tasks.push({
      id: taskId, kind: 'animation', target: 'animation_state',
      prompt: animation + ' Preserve the character identity, frame geometry, pivot, orientation, timing and loop semantics.',
      negativePrompt: 'No inconsistent character redesign, invalid sprite grid, or collision inferred from visual pixels.',
      dependsOn: [], outputNodeId: id, requiredForVerticalSlice: index === 0, status: 'planned',
    });
  });

  director.visual.vfxPrompts.forEach((vfx, index) => {
    if (!canAdd()) return;
    const id = stableId('asset_vfx', vfx, index);
    const taskId = stableId('task_vfx', vfx, index);
    nodes.push({
      id, kind: 'asset', label: 'VFX ' + (index + 1), status: 'planned',
      assetClass: 'vfx', targetSlot: 'vfx_effect', sourcePrompt: vfx, sourceType: 'prompt_director',
    });
    tasks.push({
      id: taskId, kind: 'vfx', target: 'vfx_effect',
      prompt: vfx + ' Produce a bounded event-driven VFX specification with explicit lifetime, particle count, overdraw and mobile fallback limits.',
      negativePrompt: 'No unbounded particle spawning, imported executable shaders, or unbounded overdraw.',
      dependsOn: [], outputNodeId: id, requiredForVerticalSlice: index === 0, status: 'planned',
    });
  });

  director.scenes.forEach((scene, index) => {
    if (!canAdd(1, 1)) return;
    const id = stableId('scene', scene.name, index);
    sceneNodes.push({
      id, kind: 'scene', label: scene.name, status: 'planned',
      sourcePrompt: scene.visualPrompt, sourceType: 'prompt_director',
    });
    tasks.push({
      id: stableId('task_scene', scene.name, index), kind: 'scene', target: 'scene_blueprint',
      prompt: [
        'Build scene blueprint "' + scene.name + '".',
        'Narrative purpose: ' + scene.narrativePurpose,
        'Gameplay beats: ' + scene.gameplayBeats.join('; '),
        'Visual: ' + scene.visualPrompt,
        'Lighting: ' + scene.lighting,
        'Audio cues: ' + scene.audioCues.join('; '),
      ].join('\n'),
      negativePrompt: 'Do not execute scene scripts or mutate authoritative simulation state from presentation systems.',
      dependsOn: [], outputNodeId: id, requiredForVerticalSlice: index === 0, status: 'planned',
    });
  });

  // Only add explainable relationships: scene tokens must overlap asset name/purpose tokens.
  const meaningful = (value: string) => new Set(value.toLowerCase().split(/[^a-z0-9]+/).filter((part) => part.length >= 4));
  for (const [scene, index] of director.scenes.map((scene, index) => [scene, index] as const)) {
    const sceneId = stableId('scene', scene.name, index);
    if (!sceneNodes.some((node) => node.id === sceneId)) continue;
    const sceneTokens = meaningful(scene.name + ' ' + scene.visualPrompt);
    for (const node of nodes) {
      if (node.kind !== 'asset') continue;
      const assetTokens = meaningful(node.label + ' ' + (node.sourcePrompt ?? ''));
      if ([...assetTokens].some((token) => sceneTokens.has(token)) && edges.length < GAME_PRODUCTION_GRAPH_LIMITS.maxEdges) {
        edges.push({ from: sceneId, to: node.id, kind: 'requires' });
      }
    }
  }
  const characterNode = nodes.find((node) => node.kind === 'asset' && (node.targetSlot === '2d_hero' || node.targetSlot === '3d_humanoid'));
  if (characterNode) {
    for (const animation of nodes.filter((node) => node.kind === 'animation')) {
      if (edges.length >= GAME_PRODUCTION_GRAPH_LIMITS.maxEdges) break;
      edges.push({ from: animation.id, to: characterNode.id, kind: 'requires' });
    }
  }
  return { tasks, nodes, edges, sceneNodes };
}

function linkPromptTaskDependencies(tasks: ProductionPromptTask[], edges: ProductionGraphEdge[]): void {
  const taskForOutput = new Map<string, string>();
  for (const task of tasks) {
    if (task.outputNodeId) taskForOutput.set(task.outputNodeId, task.id);
  }
  for (const task of tasks) {
    if (!task.outputNodeId) continue;
    const dependencies = edges
      .filter((edge) => edge.kind === 'requires' && edge.from === task.outputNodeId)
      .map((edge) => taskForOutput.get(edge.to))
      .filter((id): id is string => Boolean(id) && id !== task.id);
    task.dependsOn = unique(dependencies);
  }
}

export function validateProductionPromptTasks(
  tasks: ProductionPromptTask[],
  graph: ExecutableAssetGraph
): string[] {
  if (!Array.isArray(tasks) || tasks.length === 0 || tasks.length > GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks) {
    return ['INVALID_PRODUCTION_TASK_COUNT'];
  }
  const errors: string[] = [];
  const taskIds = new Set<string>();
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  for (const task of tasks) {
    if (!task || typeof task.id !== 'string' || !SAFE_ID.test(task.id) || taskIds.has(task.id)) errors.push('INVALID_OR_DUPLICATE_TASK_ID');
    else taskIds.add(task.id);
    if (!['image', 'sprite', 'animation', 'audio', 'voice', 'video', 'gameplay', 'vfx', 'scene', 'audio_event'].includes(task.kind)) errors.push('INVALID_TASK_KIND');
    if (typeof task.prompt !== 'string' || task.prompt.length === 0 || task.prompt.length > 8_000) errors.push('INVALID_TASK_PROMPT');
    if (task.outputNodeId !== undefined && !nodeIds.has(task.outputNodeId)) errors.push('TASK_OUTPUT_NODE_MISSING');
    if (!Array.isArray(task.dependsOn) || task.dependsOn.length > GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks) errors.push('INVALID_TASK_DEPENDENCIES');
    if (Array.isArray(task.dependsOn)) {
      if (new Set(task.dependsOn).size !== task.dependsOn.length) errors.push('DUPLICATE_TASK_DEPENDENCY');
      for (const dependency of task.dependsOn) {
        if (!taskIds.has(dependency) && !tasks.some((candidate) => candidate.id === dependency)) errors.push('UNKNOWN_TASK_DEPENDENCY');
        if (dependency === task.id) errors.push('SELF_TASK_DEPENDENCY');
      }
    }
  }
  const adjacency = new Map<string, string[]>();
  for (const task of tasks) adjacency.set(task.id, task.dependsOn);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string) => {
    if (visiting.has(id)) { errors.push('TASK_DEPENDENCY_CYCLE'); return; }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const next of adjacency.get(id) ?? []) if (adjacency.has(next)) visit(next);
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of taskIds) visit(id);
  return unique(errors);
}
export function validateExecutableAssetGraph(graph: ExecutableAssetGraph): string[] {
  const errors: string[] = [];
  if (!graph || typeof graph !== 'object' || graph.schemaVersion !== '1.0' || typeof graph.graphId !== 'string' || !SAFE_ID.test(graph.graphId)) return ['INVALID_GRAPH_ENVELOPE'];
  if (!Array.isArray(graph.nodes) || graph.nodes.length > GAME_PRODUCTION_GRAPH_LIMITS.maxNodes) return ['GRAPH_NODE_LIMIT_EXCEEDED'];
  if (!Array.isArray(graph.edges) || graph.edges.length > GAME_PRODUCTION_GRAPH_LIMITS.maxEdges) return ['GRAPH_EDGE_LIMIT_EXCEEDED'];
  const ids = new Set<string>();
  for (const node of graph.nodes) {
    if (!node || typeof node !== 'object' || typeof node.id !== 'string' || !SAFE_ID.test(node.id) || ids.has(node.id)) {
      errors.push('INVALID_OR_DUPLICATE_NODE_ID');
      continue;
    }
    ids.add(node.id);
    if (!['asset', 'scene', 'animation', 'audio_event'].includes(node.kind)) errors.push('INVALID_NODE_KIND');
    if (typeof node.label !== 'string' || node.label.length < 1 || node.label.length > 240) errors.push('INVALID_NODE_LABEL');
    if (!['planned', 'pending_asset', 'validated'].includes(node.status)) errors.push('INVALID_NODE_STATUS');
    if (!['prompt_director', 'deterministic_planner'].includes(node.sourceType)) errors.push('INVALID_NODE_SOURCE');
    const slot = node.targetSlot === undefined ? undefined : LIVE_GAMEPLAY_SLOTS.find((candidate) => candidate.id === node.targetSlot);
    if (node.targetSlot !== undefined && !slot) errors.push('INVALID_NODE_SLOT');
    if (node.assetClass !== undefined && !UNIFIED_ASSET_CLASSES.includes(node.assetClass)) errors.push('INVALID_NODE_ASSET_CLASS');
    if (slot && node.assetClass && slot.assetClass !== node.assetClass) errors.push('NODE_SLOT_ASSET_CLASS_MISMATCH');
  }
  const adjacency = new Map<string, string[]>();
  const edgeKeys = new Set<string>();
  for (const edge of graph.edges) {
    if (!edge || typeof edge !== 'object' || typeof edge.from !== 'string' || typeof edge.to !== 'string') {
      errors.push('INVALID_GRAPH_EDGE');
      continue;
    }
    if (!ids.has(edge.from) || !ids.has(edge.to)) errors.push('DANGLING_GRAPH_EDGE');
    if (!['requires', 'bound_to', 'plays_in'].includes(edge.kind)) errors.push('INVALID_EDGE_KIND');
    const key = edge.from + ':' + edge.kind + ':' + edge.to;
    if (edgeKeys.has(key)) errors.push('DUPLICATE_GRAPH_EDGE');
    edgeKeys.add(key);
    if (edge.kind === 'requires') adjacency.set(edge.from, [...(adjacency.get(edge.from) ?? []), edge.to]);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) { errors.push('DEPENDENCY_CYCLE'); return; }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const next of adjacency.get(id) ?? []) visit(next);
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of ids) visit(id);
  return unique(errors);
}

/** Compile one user brief into existing canonical contracts plus production planning metadata. */
export function compileGameProductionRequest(input: GameProductionCompileInput): GameProductionCompileResult {
  if (!input || typeof input.prompt !== 'string' || input.prompt.trim().length === 0) {
    throw new TypeError('INVALID_GAME_PRODUCTION_PROMPT');
  }
  if (Array.from(input.prompt).length > MAX_CONCEPT_PROMPT_LENGTH) throw new RangeError('GAME_PRODUCTION_PROMPT_TOO_LARGE');
  const seed = input.seed ?? 3201;
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('INVALID_GAME_PRODUCTION_SEED');
  const variationSalt = input.variationSalt ?? 0;
  if (!Number.isSafeInteger(variationSalt) || variationSalt < 0 || variationSalt > 0xffffffff) throw new RangeError('INVALID_GAME_PRODUCTION_VARIATION_SALT');

  const concept = analyzeConceptPrompt(input.prompt);
  const directorValid = input.promptDirector === undefined || validatePromptDirectorPackage(input.promptDirector);
  const suppliedPlanErrors = input.adaptiveGamePlan ? validateAdaptiveGamePlan(input.adaptiveGamePlan) : [];
  const suppliedPlanValid = Boolean(input.adaptiveGamePlan && suppliedPlanErrors.length === 0);
  const explicitPlatform = (typeof input.platform === 'string' && input.platform.trim())
    ? input.platform.trim()
    : input.adaptiveOptions?.platform;
  const inferredPlan = suppliedPlanValid && input.adaptiveGamePlan
    ? input.adaptiveGamePlan
    : createAdaptiveGamePlan(input.prompt, {
        ...input.adaptiveOptions,
        platform: VALID_PLATFORMS.has(String(explicitPlatform)) ? explicitPlatform as NonNullable<AdaptiveGameOptions['platform']> : undefined,
        preferredDimension: directorValid
          ? input.promptDirector?.recommendedSettings.dimensionMode ?? input.adaptiveOptions?.preferredDimension
          : input.adaptiveOptions?.preferredDimension,
      });
  const requestedPlatform = explicitPlatform ?? inferredPlan.decisions.platform;
  const platformValid = VALID_PLATFORMS.has(requestedPlatform);
  const platform = (platformValid ? requestedPlatform : 'android') as NonNullable<AdaptiveGameOptions['platform']>;
  const adaptivePlan = suppliedPlanValid && input.adaptiveGamePlan &&
      input.adaptiveGamePlan.decisions.platform === platform
    ? input.adaptiveGamePlan
    : createAdaptiveGamePlan(input.prompt, {
        ...input.adaptiveOptions,
        platform,
        preferredDimension: directorValid
          ? input.promptDirector?.recommendedSettings.dimensionMode ?? input.adaptiveOptions?.preferredDimension
          : input.adaptiveOptions?.preferredDimension,
      });
  const adaptiveErrors = validateAdaptiveGamePlan(adaptivePlan);
  const performanceTier: 'low' | 'balanced' | 'high' =
    platform === 'android' || platform === 'ios' ? 'low' :
      platform === 'desktop' || platform === 'console' ? 'high' : 'balanced';
  const gameSpec = parsePromptToGameSpecV2(input.prompt, seed, variationSalt, {
    platform,
    targetFps: adaptivePlan.decisions.targetFps,
    offlineRequired: adaptivePlan.decisions.offlineRequired,
    performanceTier,
  }).spec;

  const diagnostics: string[] = [];
  const assumptions: string[] = [...adaptivePlan.assumptions];
  if (!input.platform && concept.constraints.platforms.length === 0) assumptions.push('Target platform defaults to Android using the existing Mungil mobile-first profile.');
  if (!platformValid) diagnostics.push('UNSUPPORTED_PLATFORM:' + requestedPlatform);
  if (concept.conflicts.length) diagnostics.push(...concept.conflicts.map((item) => 'PROMPT_CONFLICT:' + item));
  if (concept.ambiguities.length) diagnostics.push(...concept.ambiguities.map((item) => 'PROMPT_AMBIGUITY:' + item));
  diagnostics.push(...adaptiveErrors.map((error) => 'ADAPTIVE_PLAN:' + error));
  if (!directorValid) diagnostics.push('INVALID_PROMPT_DIRECTOR_PACKAGE');
  if (input.adaptiveGamePlan && !suppliedPlanValid) diagnostics.push('INVALID_ADAPTIVE_PLAN:' + suppliedPlanErrors.join('; '));

  const requestId = input.requestId ?? stableId('request', concept.checksum);
  if (!SAFE_ID.test(requestId)) throw new TypeError('INVALID_GAME_PRODUCTION_REQUEST_ID');
  const dimensions = [adaptivePlan.decisions.dimension];
  const targets = selectTargets(concept);
  const modules: EngineGenerationModule[] = ['mechanics', 'logic', 'process', 'algorithms'];
  const request: EngineGenerationRequest = {
    schemaVersion: ENGINE_GENERATION_SCHEMA_VERSION,
    requestId,
    seed,
    sourcePrompt: concept.normalizedPrompt,
    sourceChecksum: concept.checksum,
    sourceTruncated: concept.sourceTruncated,
    intent: concept.intent,
    targets,
    modules,
    hints: {
      genres: concept.signals.genre.map((signal) => signal.id),
      mechanics: concept.signals.mechanics.map((signal) => signal.id),
      visualStyles: concept.signals.visualStyle.map((signal) => signal.id),
    },
    constraints: {
      platforms: [platform],
      dimensions,
      offlineRequired: adaptivePlan.decisions.offlineRequired,
      targetFps: adaptivePlan.decisions.targetFps,
    },
  };

  const production = buildPromptTasks(input.prompt, directorValid ? input.promptDirector : undefined, adaptivePlan);
  const graph: ExecutableAssetGraph = {
    schemaVersion: '1.0',
    graphId: stableId('graph', requestId),
    nodes: [...production.nodes, ...production.sceneNodes],
    edges: production.edges,
  };
  linkPromptTaskDependencies(production.tasks, graph.edges);
  diagnostics.push(...validateExecutableAssetGraph(graph));
  diagnostics.push(...validateProductionPromptTasks(production.tasks, graph));
  if (production.tasks.length === 0) diagnostics.push('NO_PRODUCTION_TASKS');
  const status = diagnostics.some((item) =>
    item.startsWith('UNSUPPORTED_PLATFORM') ||
    item.startsWith('PROMPT_CONFLICT') ||
    item === 'INVALID_PROMPT_DIRECTOR_PACKAGE' ||
    item.startsWith('INVALID_ADAPTIVE_PLAN:') ||
    item.startsWith('ADAPTIVE_PLAN:')
  )
    ? 'blocked'
    : graph.nodes.some((node) => node.kind === 'asset')
      ? 'assets_pending'
      : 'design_ready';

  return {
    schemaVersion: GAME_PRODUCTION_COMPILER_VERSION,
    request, concept, gameSpec, adaptivePlan, adaptiveGamePlan: adaptivePlan,
    promptTasks: production.tasks, assetGraph: graph,
    assumptions: unique(assumptions), diagnostics: unique(diagnostics), status,
  };
}
/** Validate a real registered asset against both the graph plan and canonical runtime contract. */
export function validateProductionAssetBinding(
  graph: ExecutableAssetGraph,
  contract: UnifiedAssetContract
): { ok: true } | { ok: false; reason: string } {
  const graphErrors = validateExecutableAssetGraph(graph);
  if (graphErrors.length > 0) return { ok: false, reason: 'INVALID_PRODUCTION_GRAPH:' + graphErrors[0] };
  const canonical = validateUnifiedAssetContract(contract);
  if (!canonical.ok) return canonical;
  const node = graph.nodes.find((item) => item.kind === 'asset' && item.id === contract.assetId);
  if (!node) return { ok: false, reason: 'ASSET_NOT_DECLARED_IN_PRODUCTION_GRAPH' };
  if (!node.targetSlot) return { ok: false, reason: 'ASSET_NOT_RUNTIME_BINDABLE' };
  if (node.assetClass && node.assetClass !== contract.assetClass) return { ok: false, reason: 'ASSET_CLASS_MISMATCH' };
  if (node.targetSlot && node.targetSlot !== contract.slotId) return { ok: false, reason: 'ASSET_SLOT_MISMATCH' };
  return { ok: true };
}
