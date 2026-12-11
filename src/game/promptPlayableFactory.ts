import { createAdaptiveGamePlan, validateAdaptiveGamePlan, type AdaptiveGamePlan } from '../engine/adaptiveGamePipeline.ts';
import { validateExecutableAssetGraph, type GameProductionCompileResult } from '../engine/gameProductionCompiler.ts';
import { runMultiAgentGamePipeline } from '../engine/multiAgentStudio.ts';
import { validatePromptDirectorPackage, type PromptDirectorPackage } from '../engine/promptDirector.ts';
import type { GameBlueprint, GenerationContext, PreBuildValidationReport } from '../engine/types.ts';
import { createPlayableWorldFromBlueprint } from './blueprintRuntimeAdapter.ts';
import type { BowoWorldState } from './bowoSim.ts';

export interface PromptPlayableBuildInput {
  prompt: string;
  seed: number;
  variationSalt?: number;
  context?: Pick<GenerationContext, 'DimensionMode' | 'ArtStyle'>;
  promptDirector?: PromptDirectorPackage;
}

export interface PromptPlayableBuildResult {
  status: 'ready_to_play';
  prompt: string;
  seed: number;
  variationSalt: number;
  blueprint: GameBlueprint;
  world: BowoWorldState;
  adaptiveGamePlan: AdaptiveGamePlan;
  productionCompile: GameProductionCompileResult;
  preBuildValidation: PreBuildValidationReport;
  readiness: {
    playableNow: true;
    runtime: 'bowo_action_2d';
    dimension: '2D' | '2.5D';
    plannedAssetCount: number;
    controlsReady: readonly ['touch', 'keyboard', 'standard-gamepad'];
  };
}

const MAX_PLAYABLE_PROMPT_CHARS = 4_000;
const MAX_UINT32 = 0xffff_ffff;

function assertUint32(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_UINT32) {
    throw new RangeError(name + '_OUT_OF_RANGE');
  }
}

function applyPromptDirector(
  blueprint: GameBlueprint,
  director: PromptDirectorPackage | undefined
): GameBlueprint {
  if (!director) return blueprint;
  const sceneObjectives = director.scenes.flatMap((scene) =>
    scene.gameplayBeats.map((beat) => scene.name + ': ' + beat)
  );
  const levelQuests = [
    director.gameplay.playerGoal,
    director.gameplay.winLoseConditions,
    ...sceneObjectives,
  ].map((item) => item.trim()).filter(Boolean).slice(0, 8);
  const namedThreats = director.visual.assetPrompts
    .filter((asset) => /enemy|boss|foe|guardian|rival/i.test(asset.name + ' ' + asset.purpose))
    .slice(0, 2);
  let enemyIndex = 0;
  const prefabs = blueprint.prefabs.map((prefab) => {
    if (prefab.kind !== 'enemy') return prefab;
    const authoredThreat = namedThreats[enemyIndex++];
    return authoredThreat ? { ...prefab, name: authoredThreat.name } : prefab;
  });
  const mechanicSuffix = director.gameplay.mechanics.slice(0, 2).join(' / ');
  return {
    ...blueprint,
    title: director.title,
    levelQuests: levelQuests.length > 0 ? levelQuests : blueprint.levelQuests,
    prefabs,
    customVariation: blueprint.customVariation && mechanicSuffix
      ? { ...blueprint.customVariation, mechanicTwist: blueprint.customVariation.mechanicTwist + ' · ' + mechanicSuffix }
      : blueprint.customVariation,
  };
}

/**
 * Executes the supported prompt-to-playable vertical slice:
 * user prompt -> adaptive plan + GameSpec + production asset graph -> generated
 * blueprint -> canonical fixed-step playable world.
 *
 * This deliberately accepts only the 2D/2.5D runtime contract. The separate
 * procedural 3D sandbox is not represented as if it executed arbitrary blueprint
 * event rules. Asset graph nodes are planning metadata; this factory does not
 * claim that external image/model/audio assets have already been generated.
 */
export function buildPromptPlayableGame(input: PromptPlayableBuildInput): PromptPlayableBuildResult {
  if (!input || typeof input.prompt !== 'string') throw new TypeError('PROMPT_REQUIRED');
  const prompt = input.prompt.trim();
  if (prompt.length === 0) throw new RangeError('PROMPT_REQUIRED');
  if (prompt.length > MAX_PLAYABLE_PROMPT_CHARS) throw new RangeError('PROMPT_TOO_LONG');
  assertUint32(input.seed, 'SEED');
  const variationSalt = input.variationSalt ?? 0;
  assertUint32(variationSalt, 'VARIATION_SALT');

  const dimension = input.context?.DimensionMode ?? '2.5D';
  if (dimension === '3D') throw new RangeError('THREE_D_BLUEPRINT_RUNTIME_NOT_CONNECTED');
  const promptDirector = input.promptDirector;
  if (promptDirector !== undefined && !validatePromptDirectorPackage(promptDirector)) {
    throw new TypeError('INVALID_PROMPT_DIRECTOR_PACKAGE');
  }

  const adaptiveGamePlan = createAdaptiveGamePlan(prompt, {
    platform: 'cross_platform',
    preferredDimension: dimension,
    preferredArtStyle: input.context?.ArtStyle,
    offlineRequired: true,
    scope: 'vertical_slice',
  });
  const planErrors = validateAdaptiveGamePlan(adaptiveGamePlan);
  if (planErrors.length > 0) throw new Error('INVALID_ADAPTIVE_GAME_PLAN: ' + planErrors.join(', '));

  const generation = runMultiAgentGamePipeline({
    seed: input.seed,
    prompt,
    variationSalt,
    context: {
      DimensionMode: dimension,
      ...(input.context?.ArtStyle ? { ArtStyle: input.context.ArtStyle } : {}),
    },
    adaptiveGamePlan,
    ...(promptDirector ? { promptDirector } : {}),
  });
  const productionCompile = generation.productionCompile ?? generation.blueprint.productionCompile;
  if (!productionCompile) throw new Error('PRODUCTION_COMPILE_MISSING');
  if (productionCompile.status === 'blocked') {
    throw new Error('PRODUCTION_COMPILE_BLOCKED: ' + productionCompile.diagnostics.join(', '));
  }
  const graphErrors = validateExecutableAssetGraph(productionCompile.assetGraph);
  if (graphErrors.length > 0) throw new Error('INVALID_PRODUCTION_ASSET_GRAPH: ' + graphErrors.join(', '));

  const blueprint = applyPromptDirector({
    ...generation.blueprint,
    productionCompile,
  }, promptDirector);
  const world = createPlayableWorldFromBlueprint(blueprint);
  if (world.status !== 'playing' || world.title !== blueprint.title) {
    throw new Error('PLAYABLE_RUNTIME_BOOT_FAILED');
  }

  return {
    status: 'ready_to_play',
    prompt,
    seed: input.seed,
    variationSalt,
    blueprint,
    world,
    adaptiveGamePlan,
    productionCompile,
    preBuildValidation: generation.validation,
    readiness: {
      playableNow: true,
      runtime: 'bowo_action_2d',
      dimension,
      plannedAssetCount: productionCompile.assetGraph.nodes.filter((node) => node.kind === 'asset').length,
      controlsReady: ['touch', 'keyboard', 'standard-gamepad'],
    },
  };
}
