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
export type ProductionTaskKind = 'image' | 'sprite' | 'animation' | 'audio' | 'voice' | 'video' | 'gameplay';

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
  promptDirector?: PromptDirectorPackage;
}

export interface GameProductionCompileResult {
  schemaVersion: typeof GAME_PRODUCTION_COMPILER_VERSION;
  request: EngineGenerationRequest;
  concept: ConceptAnalysis;
  gameSpec: GameSpecV2;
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
  director: PromptDirectorPackage | undefined
): { tasks: ProductionPromptTask[]; nodes: ProductionGraphNode[]; edges: ProductionGraphEdge[]; sceneNodes: ProductionGraphNode[] } {
  const tasks: ProductionPromptTask[] = [];
  const nodes: ProductionGraphNode[] = [];
  const edges: ProductionGraphEdge[] = [];
  const sceneNodes: ProductionGraphNode[] = [];
  if (!director) {
    const id = stableId('task', 'gameplay vertical slice');
    tasks.push({
      id, kind: 'gameplay', target: 'mungil_gameplay',
      prompt: 'Compile the supplied brief into bounded Mungil gameplay modules. Preserve explicit mechanics; define player input, state transitions, objective, win/loss and restart. Source brief: ' + prompt.slice(0, 1800),
      negativePrompt: 'No unrestricted native code, arbitrary scripts, or unverified runtime capabilities.',
      dependsOn: [], requiredForVerticalSlice: true, status: 'planned',
    });
    return { tasks, nodes, edges, sceneNodes };
  }

  const dimension = director.recommendedSettings.dimensionMode;
  director.visual.assetPrompts.forEach((asset, index) => {
    if (tasks.length >= GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks) return;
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
      dependsOn: [], outputNodeId: id, requiredForVerticalSlice: !isPromotional && /player|hero|character|environment|background|terrain/i.test(asset.name + ' ' + asset.purpose),
      status: 'planned',
    });
  });

  const addAudioTask = (name: string, kind: 'audio' | 'voice', promptText: string, index: number, slot?: LiveGameplaySlotId) => {
    if (tasks.length >= GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks) return;
    const id = stableId('asset', name, index);
    const taskId = stableId('task', name, index);
    nodes.push({
      id, kind: 'asset', label: name, status: 'planned', assetClass: 'audio',
      targetSlot: slot,
      sourcePrompt: promptText, sourceType: 'prompt_director',
    });
    const eventId = stableId('event', name, index);
    nodes.push({ id: eventId, kind: 'audio_event', label: name, status: 'planned', sourcePrompt: promptText, sourceType: 'prompt_director' });
    edges.push({ from: eventId, to: id, kind: 'requires' });
    tasks.push({
      id: taskId, kind, target: kind === 'audio' ? 'audio_bgm' : 'voice',
      prompt: promptText, negativePrompt: 'No copyrighted melodies, unlicensed samples, or imitation of a living artist.',
      dependsOn: [], outputNodeId: id, requiredForVerticalSlice: name === 'Gameplay BGM' || name === 'Essential SFX',
      status: 'planned',
    });
  };
  addAudioTask('Gameplay BGM', 'audio', director.audio.musicPrompt, 0, 'audio_bgm');
  addAudioTask('Environment ambience', 'audio', director.audio.ambiencePrompt, 1);
  addAudioTask('Character voice', 'voice', director.audio.voiceDirection, 2);
  director.audio.soundEffects.forEach((effect, index) => {
    addAudioTask('SFX ' + effect.event, 'audio', effect.prompt, index + 3, 'audio_sfx');
  });

  director.visual.animationPrompts.forEach((animation, index) => {
    if (tasks.length >= GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks) return;
    const id = stableId('animation', animation, index);
    const taskId = stableId('task', 'animation ' + animation, index);
    nodes.push({ id, kind: 'animation', label: animation.slice(0, 120), status: 'planned', sourcePrompt: animation, sourceType: 'prompt_director' });
    tasks.push({
      id: taskId, kind: 'animation', target: 'animation_state',
      prompt: animation + ' Preserve the character identity, frame geometry, pivot, orientation, timing and loop semantics.',
      negativePrompt: 'No inconsistent character redesign, invalid sprite grid, or collision inferred from visual pixels.',
      dependsOn: [], requiredForVerticalSlice: index === 0, status: 'planned',
    });
  });

  director.scenes.forEach((scene, index) => {
    const id = stableId('scene', scene.name, index);
    sceneNodes.push({ id, kind: 'scene', label: scene.name, status: 'planned', sourcePrompt: scene.visualPrompt, sourceType: 'prompt_director' });
  });
  // Add only explainable relationships: scene-name tokens must overlap asset name/purpose tokens.
  const meaningful = (value: string) => new Set(value.toLowerCase().split(/[^a-z0-9]+/).filter((part) => part.length >= 4));
  for (const scene of director.scenes) {
    const sceneId = stableId('scene', scene.name, director.scenes.indexOf(scene));
    const sceneTokens = meaningful(scene.name + ' ' + scene.visualPrompt);
    for (const node of nodes) {
      if (node.kind !== 'asset') continue;
      const assetTokens = meaningful(node.label + ' ' + (node.sourcePrompt ?? ''));
      if ([...assetTokens].some((token) => sceneTokens.has(token))) {
        edges.push({ from: sceneId, to: node.id, kind: 'requires' });
      }
    }
  }
  const characterNode = nodes.find((node) => node.kind === 'asset' && (node.targetSlot === '2d_hero' || node.targetSlot === '3d_humanoid'));
  if (characterNode) {
    for (const animation of nodes.filter((node) => node.kind === 'animation')) {
      edges.push({ from: animation.id, to: characterNode.id, kind: 'requires' });
    }
  }
  return { tasks, nodes, edges, sceneNodes };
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
    if (node.targetSlot !== undefined && !LIVE_GAMEPLAY_SLOTS.some((slot) => slot.id === node.targetSlot)) errors.push('INVALID_NODE_SLOT');
    if (node.assetClass !== undefined && !UNIFIED_ASSET_CLASSES.includes(node.assetClass)) errors.push('INVALID_NODE_ASSET_CLASS');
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
  const gameSpec = parsePromptToGameSpecV2(input.prompt, seed, variationSalt).spec;
  const requestedPlatform = (typeof input.platform === 'string' && input.platform.trim()) || concept.constraints.platforms[0] || 'android';
  const platformValid = VALID_PLATFORMS.has(requestedPlatform);
  const platform = platformValid ? requestedPlatform : 'android';
  const diagnostics: string[] = [];
  const assumptions: string[] = [];
  if (!input.platform && concept.constraints.platforms.length === 0) assumptions.push('Target platform defaults to Android using the existing Mungil mobile-first profile.');
  if (!platformValid) diagnostics.push('UNSUPPORTED_PLATFORM:' + requestedPlatform);
  if (concept.conflicts.length) diagnostics.push(...concept.conflicts.map((item) => 'PROMPT_CONFLICT:' + item));
  if (concept.ambiguities.length) diagnostics.push(...concept.ambiguities.map((item) => 'PROMPT_AMBIGUITY:' + item));

  const requestId = input.requestId ?? stableId('request', concept.checksum);
  if (!SAFE_ID.test(requestId)) throw new TypeError('INVALID_GAME_PRODUCTION_REQUEST_ID');
  const dimensions = concept.constraints.dimensions.length ? concept.constraints.dimensions : ['2D' as const];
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
      dimensions: [...dimensions],
      offlineRequired: concept.constraints.offlineRequired ?? true,
      targetFps: concept.constraints.targetFps ?? 30,
    },
  };

  const directorValid = input.promptDirector === undefined || validatePromptDirectorPackage(input.promptDirector);
  if (!directorValid) diagnostics.push('INVALID_PROMPT_DIRECTOR_PACKAGE');
  const production = buildPromptTasks(input.prompt, directorValid ? input.promptDirector : undefined);
  const graph: ExecutableAssetGraph = {
    schemaVersion: '1.0',
    graphId: stableId('graph', requestId),
    nodes: [...production.nodes, ...production.sceneNodes],
    edges: production.edges,
  };
  diagnostics.push(...validateExecutableAssetGraph(graph));
  if (production.tasks.length === 0) diagnostics.push('NO_PRODUCTION_TASKS');
  const status = diagnostics.some((item) => item.startsWith('UNSUPPORTED_PLATFORM') || item.startsWith('PROMPT_CONFLICT') || item === 'INVALID_PROMPT_DIRECTOR_PACKAGE')
    ? 'blocked'
    : production.nodes.some((node) => node.kind === 'asset')
      ? 'assets_pending'
      : 'design_ready';

  return {
    schemaVersion: GAME_PRODUCTION_COMPILER_VERSION,
    request, concept, gameSpec, promptTasks: production.tasks, assetGraph: graph,
    assumptions, diagnostics, status,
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
