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
import { parsePromptToGameSpecV2, type GameSpecV2, type GameSpecGenerationOptions } from './gameSpecV2.ts';
import {
  createAdaptiveGamePlan,
  validateAdaptiveGamePlan,
  type AdaptiveGamePlan,
  type AdaptiveGameOptions,
  type AdaptiveAssetRequest,
} from './adaptiveGamePipeline.ts';
import {
  ENGINE_GENERATION_SCHEMA_VERSION,
  type EngineGenerationRequest,
  type EngineGenerationTarget,
  type EngineGenerationModule,
} from './generationContracts.ts';
import { validatePromptDirectorPackage, type PromptDirectorPackage, type PromptDirectorAssetPrompt } from './promptDirector.ts';
import {
  CANONICAL_CONTRACT_VERSION,
  CANONICAL_SIMULATION_PHASES,
  UNIFIED_ASSET_CLASSES,
  validateUnifiedAssetContract,
  type UnifiedAssetContract,
  type UnifiedAssetClass,
} from './canonicalContracts.ts';
import { validateCanonicalV1Envelope, type CanonicalV1ReferenceValidation } from './canonicalContractV1.ts';
import { LIVE_GAMEPLAY_SLOTS } from './liveAssetBridge.ts';
import type { LiveGameplaySlotId } from './liveAssetBridge.ts';
import { buildMungilProductionPrompt } from './promptTemplates.ts';
import { countCodePoints, truncateCodePoints, uniqueItems as unique } from './runtime/core.ts';

export const GAME_PRODUCTION_COMPILER_VERSION = '1.0.0' as const;
export const GAME_PRODUCTION_GRAPH_LIMITS = Object.freeze({
  maxNodes: 128,
  maxEdges: 256,
  maxPromptTasks: 64,
  maxIdLength: 64,
});

export type ProductionNodeKind = 'asset' | 'scene' | 'animation' | 'audio_event';
export type ProductionEdgeKind = 'requires' | 'bound_to' | 'plays_in';
export type ProductionTaskKind = 'image' | 'sprite' | 'model' | 'scene' | 'animation' | 'vfx' | 'audio' | 'voice' | 'video' | 'gameplay';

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
  // Build a bounded ASCII slug without backtracking regular expressions on prompt-derived input.
  let slug = '';
  let pendingSeparator = false;
  for (const character of value) {
    const code = character.charCodeAt(0);
    const isUpper = code >= 65 && code <= 90;
    const isLower = code >= 97 && code <= 122;
    const isDigit = code >= 48 && code <= 57;
    if (isUpper || isLower || isDigit) {
      if (pendingSeparator && slug.length > 0 && slug.length < 34) slug += '_';
      pendingSeparator = false;
      if (slug.length < 34) slug += String.fromCharCode(isUpper ? code + 32 : code);
      if (slug.length >= 34) break;
    } else {
      pendingSeparator = true;
    }
  }
  if (slug.length === 0) slug = 'item';
  const digest = computeChecksum(prefix + ':' + value + ':' + index).slice(0, 10);
  return (prefix + '_' + slug + '_' + digest).slice(0, GAME_PRODUCTION_GRAPH_LIMITS.maxIdLength);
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
      ? { assetClass: 'humanoid', slot: '3d_humanoid', taskKind: 'model' }
      : { assetClass: 'sprite', slot: '2d_hero', taskKind: 'sprite' };
  }
  if (type === 'environment' || type === 'texture') {
    return dimension === '3D'
      ? { assetClass: 'image', slot: '3d_texture', taskKind: 'image' }
      : { assetClass: 'image', slot: '2d_backdrop', taskKind: 'image' };
  }
  if (type === 'prop' && dimension === '3D') return { assetClass: 'glb', slot: '3d_prop', taskKind: 'model' };
  if (type === '3d-model') {
    const explicitlyPlayableHumanoid =
      dimension === '3D' &&
      /\b(?:player|hero|protagonist)\b/.test(label) &&
      /\b(?:character|humanoid|biped|avatar|rig)\b/.test(label);
    return explicitlyPlayableHumanoid
      ? { assetClass: 'humanoid', slot: '3d_humanoid', taskKind: 'model' }
      : { assetClass: 'glb', slot: '3d_prop', taskKind: 'model' };
  }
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
  if (!director) {
    const gameplayId = stableId('task', 'gameplay vertical slice');
    const gameplayTask: ProductionPromptTask = {
      id: gameplayId,
      kind: 'gameplay',
      target: 'mungil_gameplay',
      prompt: [
        'Compile the supplied brief into bounded Mungil gameplay modules.',
        'Preserve explicit player verbs and rules; define state transitions, objective, win/loss and restart.',
        'Core loop: ' + adaptivePlan.gameplay.coreLoop.join(' -> '),
        'Acceptance: ' + adaptivePlan.gameplay.acceptanceChecks.join('; '),
        'Source brief: ' + truncateCodePoints(prompt, 1800),
      ].join(' '),
      negativePrompt: 'No unrestricted native code, arbitrary scripts, or unverified runtime capabilities.',
      dependsOn: [], requiredForVerticalSlice: true, status: 'planned',
    };
    tasks.push(gameplayTask);
    const sceneId = stableId('scene', 'primary environment', 0);
    const sceneTaskId = stableId('task', 'primary environment compositor', 0);
    const scenePrompt = buildMungilProductionPrompt('image', {
      title: 'Complete gameplay environment',
      purpose: 'Generate a complete layered game environment, not a character sprite or enlarged single object.',
      brief: 'Compose a coherent foreground, play space, midground and distant background from this game brief: ' + truncateCodePoints(prompt, 1600),
      composition: 'Wide playable environment with depth-separated layers, readable traversal space, terrain, environmental props and consistent camera framing.',
      constraints: ['Build environment geometry and semantic props from constructive drawing plans.', 'Keep collision/play-space geometry distinct from decorative foreground.', 'Export a verified environment image and a runtime Tilemap2D layout.'],
    });
    sceneNodes.push({ id: sceneId, kind: 'scene', label: 'Primary environment', status: 'planned', assetClass: 'glb', targetSlot: '3d_environment', sourcePrompt: scenePrompt, sourceType: 'deterministic_planner' });
    tasks.push({
      id: sceneTaskId, kind: 'scene', target: 'scene_environment', prompt: scenePrompt,
      negativePrompt: 'No character-only sprite, no enlarged single asset, no unlayered flat background, no overlapping gameplay-critical geometry.',
      dependsOn: [], outputNodeId: sceneId, requiredForVerticalSlice: true, status: 'planned',
    });
    gameplayTask.dependsOn.push(sceneTaskId);

    const canonicalClassFor = (
      request: AdaptiveAssetRequest,
      resolvedTargetSlot?: LiveGameplaySlotId
    ): UnifiedAssetClass => {
      if (request.kind === 'sprite') return 'sprite';
      if (request.kind === 'rig' || resolvedTargetSlot === '3d_humanoid') return 'humanoid';
      if (request.kind === 'model') return 'glb';
      if (request.kind === 'audio') return 'audio';
      if (request.kind === 'ui') return 'hud';
      if (request.kind === 'vfx') return 'vfx';
      return 'image';
    };
    const taskKindFor = (request: AdaptiveAssetRequest): ProductionTaskKind => {
      if (request.role === 'voice') return 'voice';
      if (request.kind === 'model') return 'model';
      if (request.kind === 'vfx') return 'vfx';
      if (request.kind === 'audio') return 'audio';
      if (request.kind === 'animation') return 'animation';
      if (request.kind === 'sprite') return 'sprite';
      return 'image';
    };
    let heroTaskId: string | undefined;
    const animationTaskIndices: number[] = [];
    adaptivePlan.assets.slice(0, GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks - 2).forEach((request, index) => {
      const assetId = stableId('asset', request.id, index);
      const taskId = stableId('task', request.id, index);
      const requestedSlot =
        request.role === 'player' &&
        request.kind === 'model' &&
        adaptivePlan.decisions.dimension === '3D' &&
        request.targetSlot === '3d_hero'
          ? '3d_humanoid'
          : request.targetSlot;
      const targetSlot = LIVE_GAMEPLAY_SLOTS.some((slot) => slot.id === requestedSlot)
        ? requestedSlot as LiveGameplaySlotId
        : undefined;
      const assetClass = canonicalClassFor(request, targetSlot);
      const taskKind = taskKindFor(request);
      if (!heroTaskId && request.role === 'player' && (taskKind === 'sprite' || taskKind === 'model')) {
        heroTaskId = taskId;
      }
      const profile = request.kind === 'model' ? 'model3d'
        : request.kind === 'sprite' ? 'sprite'
          : request.kind === 'texture' ? 'texture'
            : request.kind === 'animation' ? 'animation'
              : request.kind === 'vfx' ? 'vfx'
                : request.kind === 'audio' ? request.role === 'voice' ? 'voice' : request.role === 'sfx' ? 'sfx' : 'music'
                  : 'image';
      const sourcePrompt = buildMungilProductionPrompt(profile, {
        title: request.role + ' ' + request.kind,
        purpose: request.description,
        brief: request.description,
        targetFormat: request.preferredFormat + ' (accepted: ' + request.acceptedFormats.join(', ') + ')',
        constraints: [
          'Required capabilities: ' + request.requiredCapabilities.join(', '),
          ...request.qualityGates,
          'License: require known license provenance and commercial-use permission.',
          'Fallback: ' + request.generationFallback,
          'Search references only; do not claim an asset was downloaded or imported.',
        ],
      });
      nodes.push({
        id: assetId,
        kind: 'asset',
        label: request.role + ': ' + truncateCodePoints(request.description, 180),
        status: 'planned',
        assetClass,
        targetSlot,
        sourcePrompt,
        sourceType: 'deterministic_planner',
      });
      const requiredForVerticalSlice = ['player', 'environment', 'hud', 'music', 'sfx'].includes(request.role);
      const taskIndex = tasks.length;
      tasks.push({
        id: taskId,
        kind: taskKind,
        target: targetSlot ?? request.targetSlot,
        prompt: sourcePrompt,
        negativePrompt: 'Do not use unknown-license assets, active scripts, shaders, or unsupported runtime formats.',
        dependsOn: [],
        outputNodeId: assetId,
        requiredForVerticalSlice,
        status: 'planned',
      });
      if (taskKind === 'animation') {
        animationTaskIndices.push(taskIndex);
      }
      if (requiredForVerticalSlice) {
        gameplayTask.dependsOn.push(taskId);
      }
      if (request.kind === 'audio' && targetSlot) {
        const eventId = stableId('event', request.id, index);
        nodes.push({
          id: eventId,
          kind: 'audio_event',
          label: request.role + ' event: ' + request.id,
          status: 'planned',
          sourcePrompt: request.description,
          sourceType: 'deterministic_planner',
        });
        edges.push({ from: eventId, to: assetId, kind: 'requires' });
      }
    });
    if (heroTaskId) {
      for (const animIdx of animationTaskIndices) {
        const animTask = tasks[animIdx];
        if (animTask && !animTask.dependsOn.includes(heroTaskId)) {
          animTask.dependsOn.push(heroTaskId);
        }
      }
    }
    return { tasks, nodes, edges, sceneNodes };
  }

  const dimension = adaptivePlan.decisions.dimension;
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
    const promptProfile = asset.assetType === '3d-model' || (dimension === '3D' && ['character', 'prop'].includes(asset.assetType)) ? 'model3d'
      : asset.assetType === 'texture' || (dimension === '3D' && mapped.slot === '3d_texture') ? 'texture'
        : mapped.taskKind === 'sprite' ? 'sprite' : 'image';
    const negativePrompt = [asset.negativePrompt, director.visual.negativePrompt].filter(Boolean).join('; ');
    tasks.push({
      id: taskId, kind: mapped.taskKind, target: mapped.slot ?? (isPromotional ? 'promotional_art' : mapped.assetClass),
      prompt: buildMungilProductionPrompt(promptProfile, {
        title: asset.name,
        purpose: asset.purpose,
        brief: asset.positivePrompt,
        identityAnchors: director.visual.artDirection,
        visualStyle: director.recommendedSettings.artStyle,
        palette: director.visual.palette,
        camera: director.visual.camera,
        lighting: director.visual.lighting,
        composition: director.visual.composition,
        targetFormat: asset.exportTarget,
        negativePrompt,
        platform: adaptivePlan.decisions.platform,
        constraints: director.technicalOptimization,
      }),
      negativePrompt,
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
    const profile = kind === 'voice' ? 'voice'
      : /ambience/i.test(name) ? 'ambience'
        : /sfx/i.test(name) ? 'sfx' : 'music';
    tasks.push({
      id: taskId, kind, target: kind === 'voice' ? 'audio_voice' : profile === 'sfx' ? 'audio_sfx' : profile === 'ambience' ? 'audio_ambience' : 'audio_bgm',
      prompt: buildMungilProductionPrompt(profile, {
        title: name, purpose: 'Game production audio asset', brief: promptText,
        targetFormat: 'Engine-compatible compressed audio; confirm exact codec in the active asset contract.',
        constraints: [director.audio.mixDirection, 'Preserve clear priority for critical gameplay cues.'],
      }),
      negativePrompt: 'No copyrighted melodies, unlicensed samples, or imitation of a living artist.',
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

  const heroAssetTask = tasks.find((task) => task.target === '2d_hero' || task.target === '3d_humanoid');
  director.visual.animationPrompts.forEach((animation, index) => {
    if (tasks.length >= GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks) return;
    const id = stableId('animation', animation, index);
    const taskId = stableId('task', 'animation ' + animation, index);
    nodes.push({ id, kind: 'animation', label: truncateCodePoints(animation, 120), status: 'planned', sourcePrompt: animation, sourceType: 'prompt_director' });
    tasks.push({
      id: taskId, kind: 'animation', target: 'animation_state',
      prompt: buildMungilProductionPrompt('animation', {
        title: 'Gameplay animation ' + (index + 1),
        purpose: 'Readable gameplay animation for the approved character and action.',
        brief: animation,
        identityAnchors: director.visual.artDirection + '; palette: ' + director.visual.palette.join(', '),
        visualStyle: director.recommendedSettings.artStyle,
        constraints: ['Preserve rig, pivot, facing direction and approved character proportions.', 'State loop/one-shot, duration, frame rate and root-motion behavior explicitly.'],
      }),
      negativePrompt: 'No inconsistent character redesign, invalid sprite grid, foot sliding, pose popping, or collision inferred from visual pixels.',
      dependsOn: heroAssetTask ? [heroAssetTask.id] : [], requiredForVerticalSlice: index === 0, status: 'planned',
    });
  });

  director.visual.vfxPrompts.forEach((effect, index) => {
    if (tasks.length >= GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks) return;
    const id = stableId('vfx', effect, index);
    const taskId = stableId('task', 'vfx ' + effect, index);
    nodes.push({ id, kind: 'asset', label: 'VFX ' + (index + 1), status: 'planned', assetClass: 'vfx', sourcePrompt: effect, sourceType: 'prompt_director' });
    tasks.push({
      id: taskId, kind: 'vfx', target: 'vfx_particle',
      prompt: buildMungilProductionPrompt('vfx', {
        title: 'Gameplay VFX ' + (index + 1),
        purpose: 'Gameplay-readable effect with bounded runtime cost.',
        brief: effect,
        visualStyle: director.recommendedSettings.artStyle,
        palette: director.visual.palette,
        constraints: director.technicalOptimization,
      }),
      negativePrompt: 'No unbounded emitters, excessive overdraw, full-screen obstruction or unreadable gameplay state.',
      dependsOn: [], outputNodeId: id, requiredForVerticalSlice: index === 0, status: 'planned',
    });
  });

  if (tasks.length < GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks && director.scenes.length > 0) {
    const trailerBrief = director.scenes.map((scene, index) =>
      'Beat ' + (index + 1) + ' — ' + scene.name + ': ' + scene.visualPrompt +
      ' Gameplay: ' + scene.gameplayBeats.join('; ') + '. Audio: ' + scene.audioCues.join('; ')
    ).join('\n');
    const id = stableId('task', 'gameplay trailer');
    const sliceDependencies = tasks.filter((task) => task.requiredForVerticalSlice).map((task) => task.id);
    tasks.push({
      id, kind: 'video', target: 'game_trailer',
      prompt: buildMungilProductionPrompt('video', {
        title: director.title + ' gameplay teaser',
        purpose: 'Optional short gameplay showcase; do not imply unimplemented mechanics are playable.',
        brief: trailerBrief,
        identityAnchors: director.visual.artDirection + '; palette: ' + director.visual.palette.join(', '),
        visualStyle: director.recommendedSettings.artStyle,
        camera: director.visual.camera,
        lighting: director.visual.lighting,
        composition: director.visual.composition,
        duration: 'Short teaser; use provider-supported duration and aspect ratio at dispatch.',
        constraints: ['Show only mechanics and scenes described in the approved game package.', 'Keep player silhouette and gameplay feedback readable.'],
      }),
      negativePrompt: 'No invented gameplay features, identity drift, flicker, morphing, duplicated characters or incoherent screen direction.',
      dependsOn: sliceDependencies, requiredForVerticalSlice: false, status: 'planned',
    });
  }

  director.scenes.forEach((scene, index) => {
    if (tasks.length >= GAME_PRODUCTION_GRAPH_LIMITS.maxPromptTasks) return;
    const id = stableId('scene', scene.name, index);
    const scenePrompt = buildMungilProductionPrompt('image', {
      title: scene.name,
      purpose: scene.narrativePurpose,
      brief: scene.visualPrompt,
      visualStyle: director.recommendedSettings.artStyle,
      palette: director.visual.palette,
      camera: director.visual.camera,
      lighting: scene.lighting || director.visual.lighting,
      composition: director.visual.composition,
      constraints: [
        'Compose an environment with distinct sky/distant/midground/play-space/foreground layers.',
        'Derive architecture, foliage, terrain and props from constructive drawing plans.',
        'Keep navigable collision geometry separate from decorative layers.',
        ...scene.gameplayBeats,
      ],
    });
    sceneNodes.push({ id, kind: 'scene', label: scene.name, status: 'planned', ...(index === 0 ? { assetClass: 'glb' as const, targetSlot: '3d_environment' as const } : {}), sourcePrompt: scenePrompt, sourceType: 'prompt_director' });
    tasks.push({
      id: stableId('task', scene.name + ' environment', index),
      kind: 'scene',
      target: 'scene_environment',
      prompt: scenePrompt,
      negativePrompt: 'No character-only sprite, no enlarged single object, no inconsistent perspective or overlapping gameplay-critical geometry.',
      dependsOn: [],
      outputNodeId: id,
      requiredForVerticalSlice: index === 0,
      status: 'planned',
    });
  });
  // Add only explainable relationships: scene-name tokens must overlap asset name/purpose tokens.
  const meaningful = (value: string) => new Set(value.toLowerCase().split(/[^a-z0-9]+/).filter((part) => part.length >= 4));
  for (let sceneIndex = 0; sceneIndex < director.scenes.length; sceneIndex += 1) {
    const scene = director.scenes[sceneIndex]!;
    const sceneId = stableId('scene', scene.name, sceneIndex);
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
    if (typeof node.sourceType !== 'string' || !['prompt_director', 'deterministic_planner'].includes(node.sourceType)) errors.push('INVALID_NODE_SOURCE');
    if (node.sourcePrompt !== undefined && (typeof node.sourcePrompt !== 'string' || node.sourcePrompt.length > 16_000)) errors.push('INVALID_NODE_SOURCE_PROMPT');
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
    if (edge.kind === 'requires') {
      const dependencies = adjacency.get(edge.from);
      if (dependencies) dependencies.push(edge.to);
      else adjacency.set(edge.from, [edge.to]);
    }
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

export interface ProductionScheduleWave {
  waveIndex: number;
  taskIds: string[];
}

export interface ProductionSchedule {
  waves: ProductionScheduleWave[];
  orderedTaskIds: string[];
  criticalPathIds: string[];
  verticalSliceTaskIds: string[];
  hasCycle: boolean;
  unresolvedDependencies: Array<{ taskId: string; missingDepId: string }>;
}

/**
 * Deterministic topological DAG scheduler for ProductionPromptTask pipelines.
 * Produces parallel execution waves, vertical-slice closure, and critical path.
 */
export function computeProductionSchedule(tasks: readonly ProductionPromptTask[]): ProductionSchedule {
  const indexById = new Map<string, number>();
  const taskById = new Map<string, ProductionPromptTask>();
  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i]!;
    if (!indexById.has(task.id)) {
      indexById.set(task.id, i);
      taskById.set(task.id, task);
    }
  }

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  const validDeps = new Map<string, string[]>();
  const unresolvedDependencies: Array<{ taskId: string; missingDepId: string }> = [];

  for (const task of tasks) {
    if (!inDegree.has(task.id)) inDegree.set(task.id, 0);
    if (!dependents.has(task.id)) dependents.set(task.id, []);
    if (!validDeps.has(task.id)) validDeps.set(task.id, []);
  }

  for (const task of tasks) {
    const seenDeps = new Set<string>();
    for (const depId of task.dependsOn) {
      if (depId === task.id) continue;
      if (!taskById.has(depId)) {
        unresolvedDependencies.push({ taskId: task.id, missingDepId: depId });
        continue;
      }
      if (seenDeps.has(depId)) continue;
      seenDeps.add(depId);
      validDeps.get(task.id)!.push(depId);
      dependents.get(depId)!.push(task.id);
      inDegree.set(task.id, (inDegree.get(task.id) ?? 0) + 1);
    }
  }

  const waves: ProductionScheduleWave[] = [];
  const orderedTaskIds: string[] = [];
  const longestDist = new Map<string, number>();
  const predecessor = new Map<string, string | null>();

  let frontier = Array.from(taskById.keys())
    .filter((id) => (inDegree.get(id) ?? 0) === 0)
    .sort((a, b) => (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0));

  for (const id of frontier) {
    longestDist.set(id, 1);
    predecessor.set(id, null);
  }

  while (frontier.length > 0) {
    waves.push({ waveIndex: waves.length, taskIds: frontier });
    const nextFrontierSet = new Set<string>();
    for (const id of frontier) {
      orderedTaskIds.push(id);
      const baseDist = longestDist.get(id) ?? 1;
      for (const nextId of dependents.get(id) ?? []) {
        const candDist = baseDist + 1;
        if (candDist > (longestDist.get(nextId) ?? 0)) {
          longestDist.set(nextId, candDist);
          predecessor.set(nextId, id);
        }
        const remaining = (inDegree.get(nextId) ?? 0) - 1;
        inDegree.set(nextId, remaining);
        if (remaining === 0) {
          nextFrontierSet.add(nextId);
        }
      }
    }
    frontier = Array.from(nextFrontierSet).sort(
      (a, b) => (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0),
    );
  }

  const hasCycle = orderedTaskIds.length < taskById.size;

  // Reconstruct deterministic longest chain (critical path) across scheduled nodes.
  let bestEndId: string | null = null;
  let bestLen = 0;
  for (const id of orderedTaskIds) {
    const dist = longestDist.get(id) ?? 1;
    if (dist > bestLen) {
      bestLen = dist;
      bestEndId = id;
    }
  }
  const criticalPathIds: string[] = [];
  let cursor = bestEndId;
  while (cursor) {
    criticalPathIds.push(cursor);
    cursor = predecessor.get(cursor) ?? null;
  }
  criticalPathIds.reverse();

  // Compute transitive vertical-slice closure preserving topological/input order.
  const sliceSet = new Set<string>();
  const stack = tasks.filter((t) => t.requiredForVerticalSlice).map((t) => t.id);
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (sliceSet.has(current)) continue;
    sliceSet.add(current);
    for (const depId of validDeps.get(current) ?? []) {
      if (!sliceSet.has(depId)) stack.push(depId);
    }
  }
  const orderedLookup = new Set(orderedTaskIds);
  const verticalSliceTaskIds = [
    ...orderedTaskIds.filter((id) => sliceSet.has(id)),
    ...tasks.map((t) => t.id).filter((id) => sliceSet.has(id) && !orderedLookup.has(id)),
  ];

  return {
    waves,
    orderedTaskIds,
    criticalPathIds,
    verticalSliceTaskIds,
    hasCycle,
    unresolvedDependencies,
  };
}

export type ExecutableAssetGraphOrder =
  | { ok: true; orderedNodeIds: string[] }
  | { ok: false; errors: string[] };

/**
 * Return a deterministic dependency-first order for a validated production graph.
 * A requires edge is oriented dependent -> prerequisite, so prerequisites are
 * emitted before their dependents. Presentation/binding edges do not schedule work.
 */
export function orderExecutableAssetGraph(graph: ExecutableAssetGraph): ExecutableAssetGraphOrder {
  const errors = validateExecutableAssetGraph(graph);
  if (errors.length > 0) return { ok: false, errors };

  const remainingDependencies = new Map<string, number>();
  const dependentsByPrerequisite = new Map<string, string[]>();
  for (const node of graph.nodes) remainingDependencies.set(node.id, 0);
  for (const edge of graph.edges) {
    if (edge.kind !== 'requires') continue;
    remainingDependencies.set(edge.from, (remainingDependencies.get(edge.from) ?? 0) + 1);
    const dependents = dependentsByPrerequisite.get(edge.to);
    if (dependents) dependents.push(edge.from);
    else dependentsByPrerequisite.set(edge.to, [edge.from]);
  }

  // A min-heap preserves lexical tie-breaking without Array.shift() or repeated full sorts.
  const ready: string[] = [];
  const pushReady = (value: string): void => {
    let index = ready.length;
    ready.push(value);
    while (index > 0) {
      const parentIndex = (index - 1) >> 1;
      const parent = ready[parentIndex]!;
      if (parent <= value) break;
      ready[index] = parent;
      index = parentIndex;
    }
    ready[index] = value;
  };
  const popReady = (): string | undefined => {
    if (ready.length === 0) return undefined;
    const first = ready[0]!;
    const last = ready.pop()!;
    if (ready.length === 0) return first;
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      if (left >= ready.length) break;
      const right = left + 1;
      let smallest = left;
      if (right < ready.length && ready[right]! < ready[left]!) smallest = right;
      if (ready[smallest]! >= last) break;
      ready[index] = ready[smallest]!;
      index = smallest;
    }
    ready[index] = last;
    return first;
  };

  for (const node of graph.nodes) {
    if (remainingDependencies.get(node.id) === 0) pushReady(node.id);
  }
  const orderedNodeIds: string[] = [];
  while (ready.length > 0) {
    const id = popReady();
    if (id === undefined) break;
    orderedNodeIds.push(id);
    for (const dependent of dependentsByPrerequisite.get(id) ?? []) {
      const remaining = (remainingDependencies.get(dependent) ?? 0) - 1;
      remainingDependencies.set(dependent, remaining);
      if (remaining === 0) pushReady(dependent);
    }
  }

  if (orderedNodeIds.length !== graph.nodes.length) return { ok: false, errors: ['DEPENDENCY_CYCLE'] };
  return { ok: true, orderedNodeIds };
}

/** Compile one user brief into existing canonical contracts plus production planning metadata. */
export function compileGameProductionRequest(input: GameProductionCompileInput): GameProductionCompileResult {
  if (!input || typeof input.prompt !== 'string' || input.prompt.trim().length === 0) {
    throw new TypeError('INVALID_GAME_PRODUCTION_PROMPT');
  }
  if (countCodePoints(input.prompt) > MAX_CONCEPT_PROMPT_LENGTH) throw new RangeError('GAME_PRODUCTION_PROMPT_TOO_LARGE');
  const seed = input.seed ?? 3201;
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('INVALID_GAME_PRODUCTION_SEED');
  const variationSalt = input.variationSalt ?? 0;
  if (!Number.isSafeInteger(variationSalt) || variationSalt < 0 || variationSalt > 0xffffffff) throw new RangeError('INVALID_GAME_PRODUCTION_VARIATION_SALT');

  const concept = analyzeConceptPrompt(input.prompt);
  const requestedPlatform = (typeof input.platform === 'string' && input.platform.trim()) || undefined;
  const platformValid = requestedPlatform === undefined || VALID_PLATFORMS.has(requestedPlatform);
  const plannerOptions: AdaptiveGameOptions = {
    ...input.adaptiveOptions,
    ...(platformValid && requestedPlatform ? { platform: requestedPlatform as NonNullable<AdaptiveGameOptions['platform']> } : {}),
    scope: input.adaptiveOptions?.scope ?? 'vertical_slice',
  };
  const suppliedPlanErrors = input.adaptiveGamePlan === undefined ? [] : validateAdaptiveGamePlan(input.adaptiveGamePlan);
  const adaptiveGamePlan = input.adaptiveGamePlan && suppliedPlanErrors.length === 0
    ? input.adaptiveGamePlan
    : createAdaptiveGamePlan(input.prompt, plannerOptions);
  const adaptivePlanErrors = input.adaptiveGamePlan === undefined ? [] : suppliedPlanErrors;
  const platform = adaptiveGamePlan.decisions.platform;
  const performanceTier: GameSpecGenerationOptions['performanceTier'] =
    platform === 'android' || platform === 'ios' ? 'low'
      : platform === 'web' || platform === 'cross_platform' ? 'balanced' : 'high';
  const gameSpec = parsePromptToGameSpecV2(input.prompt, seed, variationSalt, {
    platform,
    targetFps: adaptiveGamePlan.decisions.targetFps,
    offlineRequired: adaptiveGamePlan.decisions.offlineRequired,
    performanceTier,
  }).spec;
  const diagnostics: string[] = [];
  const assumptions: string[] = [...adaptiveGamePlan.assumptions];
  if (!platformValid) diagnostics.push('UNSUPPORTED_PLATFORM:' + requestedPlatform);
  if (adaptivePlanErrors.length) diagnostics.push(...adaptivePlanErrors.map((item) => 'INVALID_ADAPTIVE_GAME_PLAN:' + item));
  if (concept.conflicts.length) diagnostics.push(...concept.conflicts.map((item) => 'PROMPT_CONFLICT:' + item));
  if (concept.ambiguities.length) diagnostics.push(...concept.ambiguities.map((item) => 'PROMPT_AMBIGUITY:' + item));

  const requestId = input.requestId ?? stableId('request', concept.checksum);
  if (!SAFE_ID.test(requestId)) throw new TypeError('INVALID_GAME_PRODUCTION_REQUEST_ID');
  const dimensions = [adaptiveGamePlan.decisions.dimension];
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
      offlineRequired: adaptiveGamePlan.decisions.offlineRequired,
      targetFps: adaptiveGamePlan.decisions.targetFps,
    },
  };

  const directorValid = input.promptDirector === undefined || validatePromptDirectorPackage(input.promptDirector);
  if (!directorValid) diagnostics.push('INVALID_PROMPT_DIRECTOR_PACKAGE');
  const production = buildPromptTasks(input.prompt, directorValid ? input.promptDirector : undefined, adaptiveGamePlan);
  const graph: ExecutableAssetGraph = {
    schemaVersion: '1.0',
    graphId: stableId('graph', requestId),
    nodes: [...production.nodes, ...production.sceneNodes],
    edges: production.edges,
  };
  diagnostics.push(...validateExecutableAssetGraph(graph));
  const schedule = computeProductionSchedule(production.tasks);
  if (schedule.hasCycle) diagnostics.push('TASK_DEPENDENCY_CYCLE');
  for (const unresolved of schedule.unresolvedDependencies) {
    diagnostics.push(`TASK_UNRESOLVED_DEPENDENCY:${unresolved.taskId}->${unresolved.missingDepId}`);
  }
  if (production.tasks.length === 0) diagnostics.push('NO_PRODUCTION_TASKS');
  const status = diagnostics.some((item) =>
    item.startsWith('UNSUPPORTED_PLATFORM')
    || item.startsWith('PROMPT_CONFLICT')
    || item === 'INVALID_PROMPT_DIRECTOR_PACKAGE'
    || item === 'TASK_DEPENDENCY_CYCLE'
    || item.startsWith('TASK_UNRESOLVED_DEPENDENCY:')
    || item === 'DEPENDENCY_CYCLE'
    || item === 'DANGLING_GRAPH_EDGE'
  )
    ? 'blocked'
    : production.nodes.some((node) => node.kind === 'asset')
      ? 'assets_pending'
      : 'design_ready';

  return {
    schemaVersion: GAME_PRODUCTION_COMPILER_VERSION,
    request, concept, gameSpec, adaptiveGamePlan, promptTasks: production.tasks, assetGraph: graph,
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

function deterministicHex64(seedStr: string): string {
  const c1 = computeChecksum(seedStr + ':a').padEnd(8, '0').slice(0, 8);
  const c2 = computeChecksum(seedStr + ':b').padEnd(8, '0').slice(0, 8);
  const c3 = computeChecksum(seedStr + ':c').padEnd(8, '0').slice(0, 8);
  const c4 = computeChecksum(seedStr + ':d').padEnd(8, '0').slice(0, 8);
  return (c1 + c2 + c3 + c4 + c1 + c2 + c3 + c4).toLowerCase().slice(0, 64);
}

/**
 * Emit a schema-validated Canonical Domain Contracts v1 envelope directly from a
 * compiled production result (Prompt -> AI/Planner -> Generator -> Canonical v1 bridge).
 */
export function buildCanonicalV1EnvelopeFromProduction(
  compiled: GameProductionCompileResult,
  timestampIso = '2026-12-09T00:00:00Z',
): Record<string, unknown> {
  const projectId = stableId('proj', compiled.request.requestId);
  const gameSpecId = stableId('spec', compiled.request.requestId);
  const sceneId = stableId('scene', compiled.request.requestId);
  const rawDim = compiled.adaptiveGamePlan.decisions.dimension;
  const dimension: '2d' | '2.5d' | '3d' = rawDim === '3D' ? '3d' : rawDim === '2D' ? '2d' : '2.5d';
  const rawPlatform = compiled.adaptiveGamePlan.decisions.platform;
  const canonicalPlatform: 'web' | 'android' | 'wasm' | 'desktop' =
    rawPlatform === 'android' || rawPlatform === 'ios'
      ? 'android'
      : rawPlatform === 'desktop' || rawPlatform === 'console'
        ? 'desktop'
        : 'web';

  const assetNodes = compiled.assetGraph.nodes.filter((n) => n.kind === 'asset');
  const assets = assetNodes.map((node, index) => {
    const assetClass: UnifiedAssetClass = node.assetClass ?? 'image';
    const mime =
      assetClass === 'audio'
        ? 'audio/wav'
        : assetClass === 'glb' || assetClass === 'humanoid'
          ? 'model/gltf-binary'
          : 'image/png';
    return {
      assetId: node.id,
      assetClass,
      mime,
      byteLength: 1024 + index * 128,
      sha256: deterministicHex64(node.id),
      ...(assetClass === 'image' || assetClass === 'sprite' || assetClass === 'hud'
        ? { width: 512, height: 512 }
        : {}),
    };
  });

  const clips = assetNodes
    .filter((n) => n.assetClass === 'sprite' || n.assetClass === 'humanoid')
    .slice(0, 16)
    .map((n, index) => ({
      clipId: stableId('clip', n.id, index),
      assetId: n.id,
      durationMs: 800,
      loop: true,
    }));

  const genrePrimary = (compiled.concept.signals.genre[0]?.id ?? 'action').slice(0, 48);
  const genreTags = unique([
    ...compiled.concept.signals.genre.map((s) => s.id.slice(0, 48)),
    dimension,
  ]).slice(0, 8);

  const envelope = {
    schemaVersion: '1.0.0',
    engineContractVersion: CANONICAL_CONTRACT_VERSION,
    project: {
      projectId,
      name: truncateCodePoints(compiled.gameSpec.meta.title || 'Mungil Project', 120),
      gameSpecId,
      sceneIds: [sceneId],
      defaultSceneId: sceneId,
      createdAt: timestampIso,
      updatedAt: timestampIso,
    },
    gameSpec: {
      gameSpecId,
      projectId,
      title: truncateCodePoints(compiled.gameSpec.meta.title || 'Mungil Game', 120),
      genre: { primary: genrePrimary, tags: genreTags },
      camera: {
        projection: dimension === '2d' ? 'orthographic' : 'perspective',
        perspective: dimension === '3d' ? 'third_person' : 'side_scrolling',
        ...(dimension === '2d' ? { orthographicSize: 10 } : { fieldOfViewDegrees: 60 }),
      },
      dimension,
      targetPlatforms: unique([canonicalPlatform, 'web', 'android', 'wasm']),
      offlineFirst: compiled.adaptiveGamePlan.decisions.offlineRequired,
    },
    scene: {
      sceneId,
      projectId,
      dimension,
      entities: [
        {
          entityId: stableId('ent', 'player'),
          kind: 'player',
          transform: {
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0, w: 1 },
            scale: { x: 1, y: 1, z: 1 },
          },
          enabled: true,
          componentIds: ['comp_controller', 'comp_physics'],
        },
        {
          entityId: stableId('ent', 'camera_main'),
          kind: 'camera',
          transform: {
            position: { x: 0, y: 3, z: 8 },
            rotation: { x: 0, y: 0, z: 0, w: 1 },
            scale: { x: 1, y: 1, z: 1 },
          },
          enabled: true,
        },
      ],
    },
    simulation: {
      tick: 0,
      fixedStepHz: 30,
      maxSubsteps: 3,
      phaseOrder: [...CANONICAL_SIMULATION_PHASES],
      authoritative: true,
    },
    physics: {
      enabled: true,
      mode: 'arcade',
      gravity: { x: 0, y: -9.81, z: 0 },
      maxBodies: 128,
    },
    gameplay: {
      rulesetId: stableId('rules', compiled.request.requestId),
      maxActiveRules: 64,
      deterministic: true,
      questIds: [stableId('quest', compiled.request.requestId)],
      inventorySlots: 24,
    },
    animation: {
      maxActiveClips: 16,
      clips,
    },
    audio: {
      sampleRateHz: 44100,
      maxConcurrentVoices: 16,
      bgmVoices: 2,
      sfxVoices: 12,
      voiceOverVoices: 2,
      decodedBufferBytes: 4_194_304,
    },
    assetRegistry: {
      registryVersion: 1,
      assets,
    },
    saveGame: {
      saveId: stableId('save', compiled.request.requestId),
      projectId,
      sceneId,
      tick: 0,
      format: 'MNG1-v2',
      payloadSha256: deterministicHex64('save:' + compiled.request.requestId),
      payloadBytes: 6164,
    },
    runtime: {
      platform: canonicalPlatform,
      capabilities: ['fixed-step', 'audio', 'asset-streaming'],
      maxEntities: 256,
      fixedStepHz: 30,
    },
    aiTask: {
      taskId: stableId('aitask', compiled.request.requestId),
      taskType: 'build',
      projectId,
      requestedCapabilities: ['scene.read', 'asset.read'],
      maxInputBytes: 65_536,
      maxOutputBytes: 1_048_576,
      maxCostMicros: 1_000_000,
      idempotencyKey: ('idem_' + compiled.request.sourceChecksum).slice(0, 48).padEnd(16, '0'),
    },
    buildManifest: {
      buildId: stableId('build', compiled.request.requestId),
      projectId,
      contractVersion: CANONICAL_CONTRACT_VERSION,
      targetPlatform: canonicalPlatform,
      artifactIds: [stableId('art', canonicalPlatform)],
      sourceRevision: deterministicHex64('rev:' + compiled.request.requestId).slice(0, 40),
      reproducible: true,
    },
  };
  return envelope;
}

export function compilePromptToCanonicalProject(input: GameProductionCompileInput): {
  production: GameProductionCompileResult;
  canonicalEnvelope: Record<string, unknown>;
  canonicalValidation: CanonicalV1ReferenceValidation;
} {
  const production = compileGameProductionRequest(input);
  const canonicalEnvelope = buildCanonicalV1EnvelopeFromProduction(production);
  const canonicalValidation = validateCanonicalV1Envelope(canonicalEnvelope);
  return { production, canonicalEnvelope, canonicalValidation };
}

