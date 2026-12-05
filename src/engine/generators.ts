import { getStyleSpec } from './artStyles';
import { computeChecksum } from './bytecode';
import { createPhysicsConfig } from './engineCore';
import { selectFusedEngineStack } from './engineFusion';
import { parsePromptToGameSpecV2 } from './gameSpecV2';
import { renderPixelSpriteFromPrompt, type RenderedPixelSprite } from './pixelSpriteEngine';
import type {
  ArtStyle,
  ArtStyleId,
  BehavioralStyle,
  CameraPerspective,
  CharacterAnimState,
  EventSheetRule,
  GameBlueprint,
  GenerationContext,
  SceneEntityNode,
  SkillMovement,
} from './types';

export const DEFAULT_GENERATION_CONTEXT: GenerationContext = {
  CameraPerspective: 'orthographic_2_5d',
  ArtStyle: 'pixel_art',
  SkillMovement: 'dash_slash',
  BehavioralStyle: 'heroic_guardian',
  DressStyle: 'Lantern Traveler Cloak',
  HairStyle: 'Windswept Dark Ponytail',
  DimensionMode: '2.5D',
  ColorMood: 'Warm Amber & Indigo',
};

const ART_STYLE_TO_ID: Record<ArtStyle, ArtStyleId> = {
  pixel_art: 'pixel',
  retro_8bit: 'retro',
  anime_cel: 'anime',
  clay_pastel: 'clay',
  cyberpunk_neon: 'cyberpunk',
  dark_gothic: 'dark',
  flat_vector: 'flat',
  watercolor_hand: 'watercolor',
  isometric_tactical: 'isometric',
  lowpoly_3d: 'realistis',
  semi_realistic_pbr: 'realistis',
  retro_raycast: 'raycast',
};

const PERSPECTIVE_TO_CAMERA_LABEL: Record<CameraPerspective, string> = {
  side_scrolling: 'Side-Scrolling 2D/2.5D',
  top_down: 'Top-Down Tactical',
  isometric: 'Isometric 2.5D Diamond',
  first_person: 'First-Person Pseudo-3D',
  third_person: 'Third-Person Follow',
  portrait_bust: 'Character Bust Portrait 256px',
  orthographic_2_5d: 'Orthographic 2.5D Parallax',
};

const SKILL_TO_POSE: Record<SkillMovement, CharacterAnimState> = {
  idle_guard: 'idle',
  dash_slash: 'attack',
  aerial_leap: 'jump',
  arcane_cast: 'heal',
  stealth_roll: 'dash',
  heavy_slam: 'attack',
  ranged_volley: 'walk',
};

export function mapArtStyleToEngineId(style: ArtStyle): ArtStyleId {
  return ART_STYLE_TO_ID[style] ?? 'pixel';
}

export function buildDescriptivePromptFromContext(
  basePrompt: string,
  context: GenerationContext
): string {
  const cleanSubject = basePrompt.trim() || 'Bowo Lantern Guardian';
  const perspectiveLabel = PERSPECTIVE_TO_CAMERA_LABEL[context.CameraPerspective] ?? context.CameraPerspective;
  const poseHint =
    context.SkillMovement === 'dash_slash'
      ? 'serang pedang dash action pose'
      : context.SkillMovement === 'aerial_leap'
        ? 'lompat tinggi aerial pose'
        : context.SkillMovement === 'stealth_roll'
          ? 'dash cepat stealth stance'
          : context.SkillMovement === 'heavy_slam'
            ? 'serang zirah berat slam stance'
            : context.SkillMovement === 'arcane_cast'
              ? 'ramah lentera arcane pose'
              : 'berdiri ramah heroic stance';

  const behaviorTone =
    context.BehavioralStyle === 'feral_hunter'
      ? 'marah fierce hunter expression'
      : context.BehavioralStyle === 'stoic_tank'
        ? 'tegas armor zirah stance'
        : context.BehavioralStyle === 'agile_trickster'
          ? 'senang agile smile'
          : 'senyum ramah hero';

  return [
    `${cleanSubject}`,
    `[${context.DimensionMode} ${perspectiveLabel}]`,
    `Style: ${context.ArtStyle}`,
    `Dress: ${context.DressStyle}`,
    `Hair: ${context.HairStyle}`,
    `Action: ${context.SkillMovement} (${poseHint})`,
    `Behavior: ${context.BehavioralStyle} (${behaviorTone})`,
    context.ColorMood ? `Mood: ${context.ColorMood}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface LoomisCharacterAsset {
  seed: number;
  checksum: string;
  descriptivePrompt: string;
  context: GenerationContext;
  styleId: ArtStyleId;
  pose: CharacterAnimState;
  sprite: RenderedPixelSprite;
  pipelineStages: ['Gesture', 'Volume', 'Siluet', 'Loomis Wajah', 'Detail'];
}

/**
 * ProceduralSpriteDrawingEngine — 5-stage Loomis synthesis diversified by GenerationContext.
 */
export class ProceduralSpriteDrawingEngine {
  generate(
    basePrompt: string,
    seed: number,
    context: GenerationContext = DEFAULT_GENERATION_CONTEXT,
    opts: { lowFpsMode?: boolean; framePhase?: number } = {}
  ): LoomisCharacterAsset {
    const styleId = mapArtStyleToEngineId(context.ArtStyle);
    const pose = SKILL_TO_POSE[context.SkillMovement] ?? 'idle';
    const descriptivePrompt = buildDescriptivePromptFromContext(basePrompt, context);
    const contextSeed = Number(
      `0x${computeChecksum(`${seed}:${descriptivePrompt}:${context.DimensionMode}`).slice(0, 7)}`
    );
    const sprite = renderPixelSpriteFromPrompt(contextSeed, descriptivePrompt, styleId, {
      poseOverride: pose,
      lowFpsMode: opts.lowFpsMode,
      framePhase: opts.framePhase,
    });

    return {
      seed: contextSeed,
      checksum: computeChecksum(`${contextSeed}:${styleId}:${pose}`),
      descriptivePrompt,
      context,
      styleId,
      pose,
      sprite,
      pipelineStages: ['Gesture', 'Volume', 'Siluet', 'Loomis Wajah', 'Detail'],
    };
  }
}

export const proceduralSpriteEngine = new ProceduralSpriteDrawingEngine();

export function generateStateMachineSpec(
  seed: number,
  kind: 'movement' | 'behavior',
  label: string
) {
  return {
    id: `fsm_${kind}_${(seed >>> 0).toString(36)}`,
    kind,
    label,
    states:
      kind === 'movement'
        ? ['idle', 'walk', 'dash', 'jump', 'attack', 'hurt']
        : ['patrol', 'sense_15hz', 'telegraph', 'strike', 'recover'],
    transitions:
      kind === 'movement'
        ? [
            { from: 'idle', to: 'walk', condition: 'inputMagnitude > 0.1' },
            { from: 'walk', to: 'dash', condition: 'dashPressed && stamina >= 20' },
            { from: 'walk', to: 'attack', condition: 'attackPressed && cd <= 0' },
          ]
        : [
            { from: 'patrol', to: 'sense_15hz', condition: 'distToPlayer <= sightRadius' },
            { from: 'sense_15hz', to: 'telegraph', condition: 'distToPlayer <= attackRange' },
            { from: 'telegraph', to: 'strike', condition: 'telegraphTimer <= 0' },
          ],
  };
}

const SALTED_TWISTS = [
  'Echo-Parry Overdrive',
  'Lantern Flux Gravity Shift',
  'Shadow-Step Combo Chain',
  'Chrono-Spark Stagger',
  'Sanctum Ward Deflection',
  'Solar Burst Finisher',
  'Resonant Relic Magnet',
] as const;

let generatorSaltCounter = 1;

export function allocateVariationSalt(): number {
  generatorSaltCounter = (generatorSaltCounter + 1) % 999983;
  const jitter = typeof performance !== 'undefined' ? Math.floor(performance.now() * 13) % 997 : Date.now() % 997;
  return (generatorSaltCounter * 41 + jitter + 17) >>> 0;
}

export function generateCompleteGameBlueprint(
  seed: number,
  prompt: string,
  preferredRepoId?: string,
  context?: Partial<GenerationContext>,
  variationSalt?: number
): GameBlueprint {
  const salt = variationSalt !== undefined ? (variationSalt >>> 0) : allocateVariationSalt();
  const effectiveSeed = ((seed >>> 0) ^ (salt * 2654435761)) >>> 0;
  const mergedContext: GenerationContext = {
    ...DEFAULT_GENERATION_CONTEXT,
    ...context,
  };
  const { spec: specV2, protocol } = parsePromptToGameSpecV2(prompt, seed, salt);
  const lower = prompt.toLowerCase();
  const inferredGenre = /rpg|quest|dungeon|petualang/.test(lower)
    ? 'action_rpg'
    : /isometric|tactic|strategy/.test(lower)
      ? 'tactical_isometric'
      : /shooter|bullet|laser/.test(lower)
        ? 'arcade_shooter'
        : /3d|arena|sanctum|guardian/.test(lower)
          ? '3d_action_arena'
          : 'platformer';
  const styleId: ArtStyleId = context?.ArtStyle
    ? mapArtStyleToEngineId(context.ArtStyle)
    : /cyber|neon/.test(lower)
      ? 'cyberpunk'
      : /anime|cel/.test(lower)
        ? 'anime'
        : /iso/.test(lower)
          ? 'isometric'
          : 'pixel';
  const styleSpec = getStyleSpec(styleId);
  const fusion = selectFusedEngineStack(prompt, inferredGenre);
  const twistName = SALTED_TWISTS[effectiveSeed % SALTED_TWISTS.length]!;
  const baseTitle = specV2.meta.title || 'Bowo: Penjaga Cahaya';
  const resolvedTitle = salt === 0 ? baseTitle : `${baseTitle} [${twistName.split(' ')[0]} #${(effectiveSeed % 97) + 1}]`;
  const coreHook = protocol.stage1DeepListening.mechanicalHooks[0] ?? twistName;

  const xJitter = (effectiveSeed % 50) - 25;
  const prefabs: SceneEntityNode[] = [
    {
      id: 'ent_player_bowo',
      name: `${baseTitle.split(':')[0] || 'Bowo'} (Hero)`,
      kind: 'player',
      x: 120 + xJitter,
      y: 220,
      scale: 1,
      rotationDeg: 0,
      visible: true,
      physics: createPhysicsConfig('Default', 'capsule', { width: 28, height: 42, radius: 14 }),
      tag: 'hero',
    },
    {
      id: 'ent_companion_qolbu',
      name: 'Qolbu AI Companion',
      kind: 'light',
      x: 84 + xJitter,
      y: 205,
      scale: 0.85,
      rotationDeg: 0,
      visible: true,
      physics: createPhysicsConfig('Ghost', 'circle', { radius: 14 }),
      tag: 'ai-companion',
    },
    {
      id: 'ent_slime_bouncy',
      name: 'Lantern Slime',
      kind: 'enemy',
      x: 340 - xJitter,
      y: 230,
      scale: 1,
      rotationDeg: 0,
      visible: true,
      physics: createPhysicsConfig('Bouncy', 'circle', { radius: 18 }),
      tag: 'enemy',
    },
    {
      id: 'ent_golem_heavy',
      name: 'Stone Sentinel',
      kind: 'enemy',
      x: 470 + Math.round(xJitter * 0.5),
      y: 215,
      scale: 1.25,
      rotationDeg: 0,
      visible: true,
      physics: createPhysicsConfig('Heavy', 'aabb', { width: 42, height: 48 }),
      tag: 'boss',
    },
    {
      id: 'ent_ice_bridge',
      name: 'Crystal Floor Pad',
      kind: 'platform',
      x: 280 + xJitter,
      y: 290,
      scale: 1,
      rotationDeg: 0,
      visible: true,
      physics: createPhysicsConfig('Slippery', 'aabb', { width: 120, height: 22 }),
      tag: 'surface',
    },
  ];

  const rules: EventSheetRule[] = [
    {
      id: 'rule_shard_pickup',
      event: 'OnPlayerOverlap(Shard)',
      condition: 'shard.active == true',
      action: 'CollectShard(+50 Score) & PulseLantern(+8 Energy)',
      enabled: true,
    },
    {
      id: 'rule_dash_parry',
      event: 'OnPlayerDashNearEnemy',
      condition: 'enemy.telegraph > 0',
      action: `TriggerHitstop(60ms) & ${twistName}`,
      enabled: true,
    },
    {
      id: 'rule_gate_unlock',
      event: 'OnShardsCollected',
      condition: 'collected >= levelTarget',
      action: 'OpenSanctumGate & AdvanceChapter',
      enabled: true,
    },
  ];

  const drawCallsEst = Math.min(35, 16 + (effectiveSeed % 11));
  const trisEst = Math.min(44000, 14000 + (effectiveSeed % 18000));
  const ramMbEst = 148 + (effectiveSeed % 58);

  return {
    seed: effectiveSeed,
    title: resolvedTitle,
    genreId: inferredGenre,
    styleId: styleSpec.id,
    cameraPreset: mergedContext.CameraPerspective,
    levelQuests: [
      `Chapter 1: Gather Light Shards in ${specV2.worldLogic.realityType} (${inferredGenre})`,
      `Chapter 2: Outmaneuver ${mergedContext.BehavioralStyle} Sentinels with ${mergedContext.SkillMovement}`,
      `Chapter 3: Clear Sanctum Boss via ${twistName}`,
    ],
    rules,
    prefabs,
    budgetReport: {
      drawCallsEst,
      trisEst,
      ramMbEst,
      passesA70: drawCallsEst <= 35 && trisEst <= 44000 && ramMbEst <= 300,
    },
    customVariation: {
      variationIndex: (effectiveSeed % 9) + 1,
      mechanicTwist: `${twistName} · ${coreHook} · ${preferredRepoId || fusion.activeEngines[0] || 'Mungil Core'}`,
    },
    gameSpecV2: specV2,
    fusedEngines: fusion.activeEngines,
    generationContext: mergedContext,
  };
}
