import type { GenerationContext } from './types.ts';
import {
  buildCharacterIdentityAnchor,
  buildPromptDirectorSystemPrompt,
  formatCharacterIdentityAnchor,
} from './promptTemplates.ts';
import { createAdaptiveGamePlan, type GameplayMode } from './adaptiveGamePipeline.ts';
import { ART_STYLES, BEHAVIORAL_STYLES, CAMERA_PERSPECTIVES, DIMENSION_MODES, SKILL_MOVEMENTS } from './generationContext.ts';
import { isPlainRecord, truncateCodePoints } from './runtime/core.ts';

/**
 * Structured Meta Model API game-prompt director contract.
 *
 * Muse Wonder creates a production brief; Mungil's local analyzers, asset
 * pipeline and QA remain authoritative for engine compatibility and budgets.
 */
export const PROMPT_DIRECTOR_MODEL = 'muse-wonder-1.0';
export const MAX_PROMPT_DIRECTOR_PROMPT_CHARS = 4_000;
export const MAX_PROMPT_DIRECTOR_BRIEF_CHARS = 3_800;

export const PROMPT_DIRECTOR_SYSTEM_PROMPT = buildPromptDirectorSystemPrompt();

const strings = { type: 'array', items: { type: 'string' } } as const;

export const PROMPT_DIRECTOR_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title', 'conceptSummary', 'designPillars', 'gameplay', 'recommendedSettings',
    'visual', 'audio', 'scenes', 'technicalOptimization', 'productionChecklist',
    'assumptions', 'openQuestions'
  ],
  properties: {
    title: { type: 'string' },
    conceptSummary: { type: 'string' },
    designPillars: { ...strings, minItems: 3, maxItems: 5 },
    gameplay: {
      type: 'object',
      additionalProperties: false,
      required: ['genre', 'playerFantasy', 'playerGoal', 'winLoseConditions', 'coreLoop', 'mechanics', 'controls', 'difficultyCurve', 'feedbackAndGameFeel', 'progression', 'replayability', 'accessibility', 'acceptanceCriteria'],
      properties: {
        genre: { type: 'string' },
        playerFantasy: { type: 'string' },
        playerGoal: { type: 'string' },
        winLoseConditions: { type: 'string' },
        coreLoop: { ...strings, minItems: 3, maxItems: 5 },
        mechanics: { ...strings, minItems: 3, maxItems: 10 },
        controls: { ...strings, minItems: 2, maxItems: 8 },
        difficultyCurve: { type: 'string' },
        feedbackAndGameFeel: { type: 'string' },
        progression: { type: 'string' },
        replayability: { type: 'string' },
        accessibility: { type: 'string' },
        acceptanceCriteria: { ...strings, minItems: 5, maxItems: 10 }
      }
    },
    recommendedSettings: {
      type: 'object',
      additionalProperties: false,
      required: ['dimensionMode', 'cameraPerspective', 'artStyle', 'skillMovement', 'behavioralStyle', 'dressStyle', 'hairStyle', 'colorMood'],
      properties: {
        dimensionMode: { type: 'string', enum: [...DIMENSION_MODES] },
        cameraPerspective: { type: 'string', enum: [...CAMERA_PERSPECTIVES] },
        artStyle: { type: 'string', enum: [...ART_STYLES] },
        skillMovement: { type: 'string', enum: [...SKILL_MOVEMENTS] },
        behavioralStyle: { type: 'string', enum: [...BEHAVIORAL_STYLES] },
        dressStyle: { type: 'string' },
        hairStyle: { type: 'string' },
        colorMood: { type: 'string' }
      }
    },
    visual: {
      type: 'object',
      additionalProperties: false,
      required: ['artDirection', 'palette', 'lighting', 'camera', 'composition', 'negativePrompt', 'assetPrompts', 'animationPrompts', 'vfxPrompts'],
      properties: {
        artDirection: { type: 'string' },
        palette: { ...strings, minItems: 3, maxItems: 8 },
        lighting: { type: 'string' },
        camera: { type: 'string' },
        composition: { type: 'string' },
        negativePrompt: { type: 'string' },
        assetPrompts: {
          type: 'array',
          minItems: 3,
          maxItems: 12,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'assetType', 'purpose', 'positivePrompt', 'negativePrompt', 'exportTarget'],
            properties: {
              name: { type: 'string' },
              assetType: { type: 'string', enum: ['character', 'environment', 'prop', 'ui', 'texture', '3d-model', 'sprite', 'other'] },
              purpose: { type: 'string' },
              positivePrompt: { type: 'string' },
              negativePrompt: { type: 'string' },
              exportTarget: { type: 'string' }
            }
          }
        },
        animationPrompts: { ...strings, minItems: 2, maxItems: 8 },
        vfxPrompts: { ...strings, minItems: 2, maxItems: 8 }
      }
    },
    audio: {
      type: 'object',
      additionalProperties: false,
      required: ['musicPrompt', 'ambiencePrompt', 'voiceDirection', 'mixDirection', 'soundEffects'],
      properties: {
        musicPrompt: { type: 'string' },
        ambiencePrompt: { type: 'string' },
        voiceDirection: { type: 'string' },
        mixDirection: { type: 'string' },
        soundEffects: {
          type: 'array',
          minItems: 3,
          maxItems: 10,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['event', 'prompt', 'priority'],
            properties: {
              event: { type: 'string' },
              prompt: { type: 'string' },
              priority: { type: 'string', enum: ['critical', 'high', 'normal'] }
            }
          }
        }
      }
    },
    scenes: {
      type: 'array',
      minItems: 2,
      maxItems: 8,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'narrativePurpose', 'gameplayBeats', 'visualPrompt', 'lighting', 'audioCues'],
        properties: {
          name: { type: 'string' },
          narrativePurpose: { type: 'string' },
          gameplayBeats: { ...strings, minItems: 2, maxItems: 5 },
          visualPrompt: { type: 'string' },
          lighting: { type: 'string' },
          audioCues: { ...strings, minItems: 1, maxItems: 4 }
        }
      }
    },
    technicalOptimization: { ...strings, minItems: 5, maxItems: 12 },
    productionChecklist: { ...strings, minItems: 5, maxItems: 12 },
    assumptions: { ...strings, maxItems: 8 },
    openQuestions: { ...strings, maxItems: 6 }
  }
} as const;

export interface PromptDirectorAssetPrompt {
  name: string;
  assetType: 'character' | 'environment' | 'prop' | 'ui' | 'texture' | '3d-model' | 'sprite' | 'other';
  purpose: string;
  positivePrompt: string;
  negativePrompt: string;
  exportTarget: string;
}

export interface PromptDirectorSoundEffect {
  event: string;
  prompt: string;
  priority: 'critical' | 'high' | 'normal';
}

export interface PromptDirectorScene {
  name: string;
  narrativePurpose: string;
  gameplayBeats: string[];
  visualPrompt: string;
  lighting: string;
  audioCues: string[];
}

export interface PromptDirectorPackage {
  title: string;
  conceptSummary: string;
  designPillars: string[];
  gameplay: {
    genre: string;
    playerFantasy: string;
    playerGoal: string;
    winLoseConditions: string;
    coreLoop: string[];
    mechanics: string[];
    controls: string[];
    difficultyCurve: string;
    feedbackAndGameFeel: string;
    progression: string;
    replayability: string;
    accessibility: string;
    acceptanceCriteria: string[];
  };
  recommendedSettings: {
    dimensionMode: GenerationContext['DimensionMode'];
    cameraPerspective: GenerationContext['CameraPerspective'];
    artStyle: GenerationContext['ArtStyle'];
    skillMovement: GenerationContext['SkillMovement'];
    behavioralStyle: GenerationContext['BehavioralStyle'];
    dressStyle: string;
    hairStyle: string;
    colorMood: string;
  };
  visual: {
    artDirection: string;
    palette: string[];
    lighting: string;
    camera: string;
    composition: string;
    negativePrompt: string;
    assetPrompts: PromptDirectorAssetPrompt[];
    animationPrompts: string[];
    vfxPrompts: string[];
  };
  audio: {
    musicPrompt: string;
    ambiencePrompt: string;
    voiceDirection: string;
    mixDirection: string;
    soundEffects: PromptDirectorSoundEffect[];
  };
  scenes: PromptDirectorScene[];
  technicalOptimization: string[];
  productionChecklist: string[];
  assumptions: string[];
  openQuestions: string[];
}


function isText(value: unknown, max = 4_000): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function isStringList(value: unknown, min: number, max: number, itemMax = 2_000): value is string[] {
  return Array.isArray(value) && value.length >= min && value.length <= max && value.every((item) => isText(item, itemMax));
}

const DIMENSIONS = new Set<string>(DIMENSION_MODES);
const CAMERAS = new Set<string>(CAMERA_PERSPECTIVES);
const ART_STYLE_SET = new Set<string>(ART_STYLES);
const SKILLS = new Set<string>(SKILL_MOVEMENTS);
const BEHAVIORS = new Set<string>(BEHAVIORAL_STYLES);
const ASSET_TYPES = new Set(['character', 'environment', 'prop', 'ui', 'texture', '3d-model', 'sprite', 'other']);
const PRIORITIES = new Set(['critical', 'high', 'normal']);

export type PromptDirectorValidationResult =
  | { ok: true; value: PromptDirectorPackage }
  | { ok: false; issues: string[] };

const MAX_VALIDATION_ISSUES = 16;

export function validatePromptDirectorPackageDetailed(value: unknown): PromptDirectorValidationResult {
  const issues: string[] = [];
  const push = (issue: string) => {
    if (issues.length < MAX_VALIDATION_ISSUES) issues.push(issue);
  };

  if (!isPlainRecord(value)) {
    return { ok: false, issues: ['root: expected JSON object'] };
  }
  if (!isPlainRecord(value.gameplay)) push('gameplay: expected object');
  if (!isPlainRecord(value.recommendedSettings)) push('recommendedSettings: expected object');
  if (!isPlainRecord(value.visual)) push('visual: expected object');
  if (!isPlainRecord(value.audio)) push('audio: expected object');
  if (issues.length > 0) return { ok: false, issues };

  const settings = value.recommendedSettings as Record<string, unknown>;
  const visual = value.visual as Record<string, unknown>;
  const audio = value.audio as Record<string, unknown>;
  const gameplay = value.gameplay as Record<string, unknown>;

  if (!isText(value.title, 160)) push('title: expected non-empty string <= 160 chars');
  if (!isText(value.conceptSummary)) push('conceptSummary: expected non-empty string');
  if (!isStringList(value.designPillars, 3, 5)) push('designPillars: expected 3..5 non-empty strings');

  if (!isText(gameplay.genre, 120)) push('gameplay.genre: expected non-empty string <= 120 chars');
  if (!isText(gameplay.playerFantasy)) push('gameplay.playerFantasy: expected non-empty string');
  if (!isText(gameplay.playerGoal)) push('gameplay.playerGoal: expected non-empty string');
  if (!isText(gameplay.winLoseConditions)) push('gameplay.winLoseConditions: expected non-empty string');
  if (!isStringList(gameplay.coreLoop, 3, 5)) push('gameplay.coreLoop: expected 3..5 non-empty strings');
  if (!isStringList(gameplay.mechanics, 3, 10)) push('gameplay.mechanics: expected 3..10 non-empty strings');
  if (!isStringList(gameplay.controls, 2, 8, 500)) push('gameplay.controls: expected 2..8 non-empty strings');
  if (!isText(gameplay.difficultyCurve)) push('gameplay.difficultyCurve: expected non-empty string');
  if (!isText(gameplay.feedbackAndGameFeel)) push('gameplay.feedbackAndGameFeel: expected non-empty string');
  if (!isText(gameplay.progression)) push('gameplay.progression: expected non-empty string');
  if (!isText(gameplay.replayability)) push('gameplay.replayability: expected non-empty string');
  if (!isText(gameplay.accessibility)) push('gameplay.accessibility: expected non-empty string');
  if (!isStringList(gameplay.acceptanceCriteria, 5, 10, 500)) push('gameplay.acceptanceCriteria: expected 5..10 non-empty strings');

  if (!DIMENSIONS.has(String(settings.dimensionMode))) push('recommendedSettings.dimensionMode: unsupported option');
  if (!CAMERAS.has(String(settings.cameraPerspective))) push('recommendedSettings.cameraPerspective: unsupported option');
  if (!ART_STYLE_SET.has(String(settings.artStyle))) push('recommendedSettings.artStyle: unsupported option');
  if (!SKILLS.has(String(settings.skillMovement))) push('recommendedSettings.skillMovement: unsupported option');
  if (!BEHAVIORS.has(String(settings.behavioralStyle))) push('recommendedSettings.behavioralStyle: unsupported option');
  if (!isText(settings.dressStyle, 180)) push('recommendedSettings.dressStyle: expected non-empty string <= 180 chars');
  if (!isText(settings.hairStyle, 180)) push('recommendedSettings.hairStyle: expected non-empty string <= 180 chars');
  if (!isText(settings.colorMood, 180)) push('recommendedSettings.colorMood: expected non-empty string <= 180 chars');

  if (!isText(visual.artDirection)) push('visual.artDirection: expected non-empty string');
  if (!isStringList(visual.palette, 3, 8, 120)) push('visual.palette: expected 3..8 non-empty colors');
  if (!isText(visual.lighting)) push('visual.lighting: expected non-empty string');
  if (!isText(visual.camera)) push('visual.camera: expected non-empty string');
  if (!isText(visual.composition)) push('visual.composition: expected non-empty string');
  if (!isText(visual.negativePrompt)) push('visual.negativePrompt: expected non-empty string');
  if (!Array.isArray(visual.assetPrompts) || visual.assetPrompts.length < 3 || visual.assetPrompts.length > 12) {
    push('visual.assetPrompts: expected 3..12 items');
  } else {
    visual.assetPrompts.forEach((asset, index) => {
      if (!isPlainRecord(asset) || !isText(asset.name, 120) || !ASSET_TYPES.has(String(asset.assetType)) ||
          !isText(asset.purpose, 500) || !isText(asset.positivePrompt) ||
          !isText(asset.negativePrompt) || !isText(asset.exportTarget, 240)) {
        push(`visual.assetPrompts[${index}]: invalid asset prompt contract`);
      }
    });
  }
  if (!isStringList(visual.animationPrompts, 2, 8)) push('visual.animationPrompts: expected 2..8 non-empty strings');
  if (!isStringList(visual.vfxPrompts, 2, 8)) push('visual.vfxPrompts: expected 2..8 non-empty strings');

  if (!isText(audio.musicPrompt)) push('audio.musicPrompt: expected non-empty string');
  if (!isText(audio.ambiencePrompt)) push('audio.ambiencePrompt: expected non-empty string');
  if (!isText(audio.voiceDirection)) push('audio.voiceDirection: expected non-empty string');
  if (!isText(audio.mixDirection)) push('audio.mixDirection: expected non-empty string');
  if (!Array.isArray(audio.soundEffects) || audio.soundEffects.length < 3 || audio.soundEffects.length > 10) {
    push('audio.soundEffects: expected 3..10 sound effect entries');
  } else {
    audio.soundEffects.forEach((effect, index) => {
      if (!isPlainRecord(effect) || !isText(effect.event, 120) || !isText(effect.prompt) ||
          !PRIORITIES.has(String(effect.priority))) {
        push(`audio.soundEffects[${index}]: invalid sound effect entry`);
      }
    });
  }

  if (!Array.isArray(value.scenes) || value.scenes.length < 2 || value.scenes.length > 8) {
    push('scenes: expected 2..8 scenes');
  } else {
    value.scenes.forEach((scene, index) => {
      if (!isPlainRecord(scene) || !isText(scene.name, 120) || !isText(scene.narrativePurpose, 500) ||
          !isStringList(scene.gameplayBeats, 2, 5, 500) || !isText(scene.visualPrompt) ||
          !isText(scene.lighting, 500) || !isStringList(scene.audioCues, 1, 4, 300)) {
        push(`scenes[${index}]: invalid scene entry`);
      }
    });
  }

  if (!isStringList(value.technicalOptimization, 5, 12)) push('technicalOptimization: expected 5..12 items');
  if (!isStringList(value.productionChecklist, 5, 12)) push('productionChecklist: expected 5..12 items');
  if (!Array.isArray(value.assumptions) || value.assumptions.length > 8 || !value.assumptions.every((item) => isText(item, 500))) {
    push('assumptions: expected array of <= 8 non-empty strings');
  }
  if (!Array.isArray(value.openQuestions) || value.openQuestions.length > 6 || !value.openQuestions.every((item) => isText(item, 500))) {
    push('openQuestions: expected array of <= 6 non-empty strings');
  }

  return issues.length === 0
    ? { ok: true, value: value as unknown as PromptDirectorPackage }
    : { ok: false, issues };
}

export function validatePromptDirectorPackage(value: unknown): value is PromptDirectorPackage {
  return validatePromptDirectorPackageDetailed(value).ok;
}

export function extractMetaResponseText(payload: unknown): string {
  if (!isPlainRecord(payload)) return '';
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) return payload.output_text.trim();
  if (!Array.isArray(payload.output)) return '';
  const chunks: string[] = [];
  for (const item of payload.output) {
    if (!isPlainRecord(item) || !Array.isArray(item.content)) continue;
    for (const part of item.content) {
      if (isPlainRecord(part) && part.type === 'output_text' &&
          typeof part.text === 'string' && part.text.trim()) chunks.push(part.text.trim());
    }
  }
  return chunks.join('\n').trim();
}

export function buildPromptDirectorBrief(result: PromptDirectorPackage): string {
  const assets = result.visual.assetPrompts.map((asset) =>
    '- ' + asset.name + ' [' + asset.assetType + ']: ' + asset.positivePrompt +
    ' | Negative: ' + asset.negativePrompt + ' | Export: ' + asset.exportTarget
  ).join('\n');
  const scenes = result.scenes.map((scene) =>
    '- ' + scene.name + ': ' + scene.visualPrompt + ' | Gameplay: ' +
    scene.gameplayBeats.join('; ') + ' | Audio: ' + scene.audioCues.join('; ')
  ).join('\n');
  const text = [
    'GAME PROJECT: ' + result.title,
    'CONCEPT: ' + result.conceptSummary,
    'DESIGN PILLARS: ' + result.designPillars.join(' | '),
    'GAMEPLAY: ' + result.gameplay.genre + ' — ' + result.gameplay.playerFantasy,
    'PLAYER GOAL: ' + result.gameplay.playerGoal,
    'WIN / LOSS / FAILURE: ' + result.gameplay.winLoseConditions,
    'CORE LOOP: ' + result.gameplay.coreLoop.join(' -> '),
    'MECHANICS: ' + result.gameplay.mechanics.join('; '),
    'CONTROLS: ' + result.gameplay.controls.join('; '),
    'DIFFICULTY CURVE: ' + result.gameplay.difficultyCurve,
    'GAME FEEL & FEEDBACK: ' + result.gameplay.feedbackAndGameFeel,
    'PROGRESSION: ' + result.gameplay.progression,
    'REPLAYABILITY: ' + result.gameplay.replayability,
    'ACCESSIBILITY: ' + result.gameplay.accessibility,
    'GAMEPLAY ACCEPTANCE CRITERIA: ' + result.gameplay.acceptanceCriteria.join('; '),
    'ART DIRECTION: ' + result.visual.artDirection,
    'PALETTE: ' + result.visual.palette.join(', '),
    'LIGHTING: ' + result.visual.lighting,
    'CAMERA: ' + result.visual.camera,
    'COMPOSITION: ' + result.visual.composition,
    'ASSET GENERATION PROMPTS:\n' + assets,
    'ANIMATION PROMPTS:\n' + result.visual.animationPrompts.map((item) => '- ' + item).join('\n'),
    'VFX PROMPTS:\n' + result.visual.vfxPrompts.map((item) => '- ' + item).join('\n'),
    'MUSIC: ' + result.audio.musicPrompt,
    'AMBIENCE: ' + result.audio.ambiencePrompt,
    'VOICE: ' + result.audio.voiceDirection,
    'SOUND EFFECTS: ' + result.audio.soundEffects.map((item) => item.event + ': ' + item.prompt).join('; '),
    'SCENE PLAN:\n' + scenes,
    'MOBILE OPTIMIZATION: ' + result.technicalOptimization.join('; '),
    'PRODUCTION CHECKLIST: ' + result.productionChecklist.join('; ')
  ].join('\n\n');
  return truncateCodePoints(text, MAX_PROMPT_DIRECTOR_BRIEF_CHARS);
}

interface FallbackModeBlueprint {
  genreLabel: string;
  goal: string;
  winLose: string;
  mechanics: [string, string, string];
  controls: [string, string];
  scenes: [
    { name: string; purpose: string; beats: [string, string]; sfxCue: string },
    { name: string; purpose: string; beats: [string, string]; sfxCue: string },
  ];
  sfx: [PromptDirectorSoundEffect, PromptDirectorSoundEffect, PromptDirectorSoundEffect];
  bpm: string;
}

function getFallbackModeBlueprint(mode: GameplayMode, dimension: GenerationContext['DimensionMode'], isId: boolean): FallbackModeBlueprint {
  switch (mode) {
    case 'racing':
      return {
        genreLabel: `${dimension} Arcade Drift Racing`,
        goal: isId ? 'Tuntaskan lintasan dengan catatan waktu terbaik sambil menjaga momentum drift.' : 'Complete the circuit with the fastest split while chaining drift boosts.',
        winLose: isId ? 'Menang saat melewati garis finis sebelum waktu habis; gagal jika waktu habis atau keluar jalur berulang.' : 'Win by crossing the finish line within par time; fail on timer expiry, with instant retry.',
        mechanics: ['30 Hz fixed-step steering and slip-angle drift accumulation', 'Corner boost charge unlocked by sustained drift control', 'Track hazard slowdown and checkpoint split timing'],
        controls: ['Touch: Left steer pad and Right gas/drift-boost button (44px+)', 'Keyboard: WASD/Arrows steer & throttle, Space drift, Shift boost'],
        scenes: [
          { name: 'Warmup Chicane & Starting Grid', purpose: 'Introduce steering grip and drift initiation safely.', beats: ['Accelerate past start banner', 'Hold clean drift around wide curve'], sfxCue: 'sfx_engine_rev' },
          { name: 'Final Hairpin & Finish Gate', purpose: 'Chain drift boost past rivals to cross the checkered gate.', beats: ['Time apex boost out of hairpin', 'Cross finish line ahead of par time'], sfxCue: 'sfx_boost_burst' },
        ],
        sfx: [
          { event: 'drift_screech', prompt: 'Filtered tire slide texture scaled cleanly with turn angle.', priority: 'high' },
          { event: 'boost_burst', prompt: 'Tight rising turbine whoosh + crisp exhaust pop.', priority: 'critical' },
          { event: 'checkpoint_split', prompt: 'Clean dual-tone synth chime for lap sector clearance.', priority: 'high' },
        ],
        bpm: '132 BPM driving pulse',
      };
    case 'puzzle':
      return {
        genreLabel: `${dimension} Rule-Based Puzzle`,
        goal: isId ? 'Selesaikan teka-teki ruang dengan manipulasi mekanisme secara efisien.' : 'Solve each spatial mechanism chamber within optimal reversible moves.',
        winLose: isId ? 'Menang saat semua segel mekanisme aktif; gagal jika terkunci buntu, dengan undo/restart instan.' : 'Win when all mechanism locks align; reset or step back instantly on deadlock.',
        mechanics: ['Deterministic grid/state transitions with step undo', 'Coupled switches, beams, or movable blocks with clear preview cues', 'Star rating based on move efficiency'],
        controls: ['Touch: Tap cell/node or swipe direction + Undo/Reset button (44px+)', 'Keyboard: WASD/Arrows step, Space activate, Z undo, R restart'],
        scenes: [
          { name: 'Rule Primer Chamber', purpose: 'Teach core puzzle interaction without text walls.', beats: ['Observe coupled glyph state', 'Align first lock mechanism'], sfxCue: 'sfx_switch_click' },
          { name: 'Interlocking Sanctum Vault', purpose: 'Combine two mechanics in a multi-step spatial solution.', beats: ['Sequence dual mechanism relays', 'Open vault gate and clear slice'], sfxCue: 'sfx_puzzle_solve' },
        ],
        sfx: [
          { event: 'switch_click', prompt: 'Tactile stone/brass latch click with subtle resonance.', priority: 'critical' },
          { event: 'state_shift', prompt: 'Clean sliding stone hum indicating state transition.', priority: 'high' },
          { event: 'puzzle_solve', prompt: 'Harmonic ascending chime chord signaling chamber unlock.', priority: 'critical' },
        ],
        bpm: '86 BPM contemplative pulse',
      };
    case 'tower_defense':
      return {
        genreLabel: `${dimension} Tactical Tower Defense`,
        goal: isId ? 'Lindungi inti pertahanan dari gelombang musuh menggunakan penempatan menara cerdas.' : 'Defend the sanctuary core across incoming enemy waves using tactical tower placement.',
        winLose: isId ? 'Menang setelah seluruh gelombang bertahan; gagal jika nyawa inti mencapai nol.' : 'Win by surviving all waves; fail when core integrity hits zero.',
        mechanics: ['Lane waypoint pathing with legible enemy telegraphs', 'Bounded build slots with upgrade/sell economy', 'Tactical active cooldown skill for wave spikes'],
        controls: ['Touch: Tap build pad to place/upgrade tower + drag skill reticle', 'Keyboard/Mouse: Click pad to build/upgrade, 1-3 select tower, Space active skill'],
        scenes: [
          { name: 'Outer Bastion Approach', purpose: 'Teach tower placement before fast flankers arrive.', beats: ['Deploy initial slow/damage pair', 'Clear scout wave cleanly'], sfxCue: 'sfx_tower_build' },
          { name: 'Core Gate Last Stand', purpose: 'Test upgrade priority against armored wave.', beats: ['Upgrade choke-point bastion', 'Neutralize boss wave before core'], sfxCue: 'sfx_wave_clear' },
        ],
        sfx: [
          { event: 'tower_build', prompt: 'Punchy wood-and-stone construction thud + chime.', priority: 'critical' },
          { event: 'turret_fire', prompt: 'Short distinct projectile release transient.', priority: 'high' },
          { event: 'wave_clear', prompt: 'Crisp horn/bell flourish marking survived wave.', priority: 'normal' },
        ],
        bpm: '112 BPM tactical march',
      };
    case 'rhythm':
      return {
        genreLabel: `${dimension} Beat-Sync Rhythm Action`,
        goal: isId ? 'Ikuti ketukan musik secara akurat untuk mempertahankan kombo hingga akhir lagu.' : 'Hit beat cues on the fixed-step timing window to sustain combo through the track.',
        winLose: isId ? 'Menang saat mencapai skor target lagu; gagal bila meter sinkronisasi habis.' : 'Win by clearing the song above threshold grade; fail if sync meter drains.',
        mechanics: ['Audio-clock aligned beat judgment windows (Perfect/Good/Miss)', 'Combo multiplier scaling visual stage reactivity', 'Readable lane cues legible on portrait/landscape mobile'],
        controls: ['Touch: Multi-lane tap zones >= 44px height with clear feedback flash', 'Keyboard: D/F/J/K or Arrow keys aligned with beat lanes'],
        scenes: [
          { name: 'Tempo Calibration Intro', purpose: 'Introduce beat cadence at forgiving pace.', beats: ['Lock onto quarter-note pulse', 'Build initial 8x combo streak'], sfxCue: 'sfx_beat_hit' },
          { name: 'Encore Climax Drop', purpose: 'Deliver syncopated finale pattern with visual payoff.', beats: ['Hit alternating hold-and-tap phrases', 'Clear final chorus flourish'], sfxCue: 'sfx_combo_peak' },
        ],
        sfx: [
          { event: 'beat_hit', prompt: 'Ultra-low-latency crisp snare/woodblock transient.', priority: 'critical' },
          { event: 'hold_sustain', prompt: 'Warm shimmering harmonic pad tail during holds.', priority: 'high' },
          { event: 'combo_miss', prompt: 'Muted low dull thump signaling timing miss.', priority: 'normal' },
        ],
        bpm: '124 BPM tight electronic groove',
      };
    case 'harvest':
      return {
        genreLabel: `${dimension} Cozy Harvest & Village Sim`,
        goal: isId ? 'Tanam, rawat, panen, dan tukarkan hasil kebun untuk membangun desa.' : 'Cultivate plots, harvest crops, and fulfill village orders before dusk.',
        winLose: isId ? 'Menang saat target panen/pesanan terpenuhi; gagal bila target harian terlewat.' : 'Win by fulfilling chapter harvest quota; fail if stamina depletes unrecovered.',
        mechanics: ['Deterministic crop growth stages driven by watering state', 'Inventory slots for seeds, tools, and harvested produce', 'Day/dusk pacing with cozy villager trade requests'],
        controls: ['Touch: Virtual stick move + contextual Interact/Tool button (44px+)', 'Keyboard: WASD move, E/Space use tool/harvest, Tab switch tool'],
        scenes: [
          { name: 'Morning Garden Plot', purpose: 'Introduce soil prep, sowing, and watering loop.', beats: ['Till and water starter seed beds', 'Harvest first ripe crop bundle'], sfxCue: 'sfx_water_splash' },
          { name: 'Twilight Market Square', purpose: 'Deliver produce for tool upgrades and town progression.', beats: ['Trade harvest crate at market stall', 'Unlock upgraded watering can'], sfxCue: 'sfx_trade_bell' },
        ],
        sfx: [
          { event: 'water_splash', prompt: 'Gentle refreshing water pour droplet loop.', priority: 'high' },
          { event: 'harvest_pop', prompt: 'Warm hollow pop + soft leaf rustle.', priority: 'critical' },
          { event: 'trade_bell', prompt: 'Cozy wooden shop bell chime on order fulfillment.', priority: 'high' },
        ],
        bpm: '92 BPM warm acoustic marimba & flute',
      };
    case 'stealth':
      return {
        genreLabel: `${dimension} Tactical Stealth Infiltration`,
        goal: isId ? 'Menyelinap melewati penjaga, matikan alarm, dan ambil relik target.' : 'Infiltrate patrol zones unseen, disable security, and extract the target.',
        winLose: isId ? 'Menang setelah ekstraksi sukses; gagal bila terdeteksi penuh atau HP habis.' : 'Win on clean extraction; fail on full alert capture, with fast checkpoint retry.',
        mechanics: ['Readable sight-cone and noise-radius indicators', 'Shadow cover state and distraction throwables', 'Alert escalation states (Patrol -> Suspicious -> Alert)'],
        controls: ['Touch: Virtual stick + Crouch/Silent-Action/Distract buttons (44px+)', 'Keyboard: WASD move, C crouch, F throw lure, E silent interact'],
        scenes: [
          { name: 'Perimeter Courtyard', purpose: 'Teach vision cones and cover timing safely.', beats: ['Duck behind cover past sweeping lantern', 'Toss lure to turn sentry'], sfxCue: 'sfx_footstep_soft' },
          { name: 'Inner Vault Extraction', purpose: 'Navigate overlapping patrols to steal objective and escape.', beats: ['Disable relay switch', 'Extract undetected through side gate'], sfxCue: 'sfx_lock_open' },
        ],
        sfx: [
          { event: 'footstep_soft', prompt: 'Quiet muffled boot tap changing with crouch state.', priority: 'normal' },
          { event: 'alert_ping', prompt: 'Sharp tense metallic sting when spotted.', priority: 'critical' },
          { event: 'lock_open', prompt: 'Precise tumbler release click on vault objective.', priority: 'high' },
        ],
        bpm: '96 BPM tense muted bass pulse',
      };
    default:
      return {
        genreLabel: dimension === '3D' ? '3D Action Exploration' : `${dimension} ${mode === 'unknown' ? 'Action Platformer' : mode.replace(/_/g, ' ')}`,
        goal: isId ? 'Jelajahi arena vertical-slice, kalahkan rintangan atau penjaga, dan capai gerbang akhir.' : 'Navigate the vertical-slice arena, resolve hazards or guardians, and reach the exit beacon.',
        winLose: isId ? 'Menang setelah menyelesaikan target utama slice; gagal bila HP habis, dengan restart instan.' : 'Win by completing the primary slice objective; fail when health reaches zero, with immediate restart.',
        mechanics: [
          'Fixed 30 Hz deterministic simulation step with buffered action input.',
          'Primary traversal and attack/interact verb with predictable cooldown.',
          'Collectible shard/objective state tracked in bounded entity memory.',
        ],
        controls: [
          'Touch: Virtual stick (left) and 44px+ action/jump buttons (right).',
          'Keyboard/Gamepad: WASD/Arrows move, Space jump/action, J interact/attack.',
        ],
        scenes: [
          { name: 'Vertical Slice Entry Courtyard', purpose: 'Introduce controls safely and establish world atmosphere.', beats: ['Spawn on safe platform and test core action input.', 'Collect first visible objective beacon.'], sfxCue: 'sfx_collect' },
          { name: 'Guardian Trial & Exit Sanctuary', purpose: 'Present core hazard/enemy challenge and completion goal.', beats: ['Evade or defeat guardian pattern using timed movement/action.', 'Activate exit altar to complete slice.'], sfxCue: 'sfx_victory' },
        ],
        sfx: [
          { event: 'player_jump', prompt: 'Snappy upward pitch-envelope pop for jump takeoff.', priority: 'critical' },
          { event: 'player_attack', prompt: 'Clean filtered noise whoosh + crisp transient impact.', priority: 'critical' },
          { event: 'collect_shard', prompt: 'Bright harmonic bell chime rising cleanly on pickup.', priority: 'high' },
        ],
        bpm: '105 BPM rhythmic pulse',
      };
  }
}

/**
 * Deterministic offline synthesis of a schema-valid `PromptDirectorPackage` when
 * upstream AI providers are offline or disabled. Adapts to gameplay mode, language,
 * and cross-modal character identity anchors.
 */
export function buildPromptDirectorPackageFallback(
  rawPrompt: string,
  context?: Partial<GenerationContext>,
): PromptDirectorPackage {
  const prompt = truncateCodePoints(rawPrompt.trim(), MAX_PROMPT_DIRECTOR_PROMPT_CHARS) || 'Lantern Keeper';
  const isIndonesian = /\b(buat|permainan|game|karakter|dengan|yang|melawan|desa|hutan|kuil|petualangan|balap|teka-teki|panen|lentera|pendekar)\b/i.test(prompt);
  const plan = createAdaptiveGamePlan(prompt, {
    preferredDimension: context?.DimensionMode,
    preferredCamera: context?.CameraPerspective,
    preferredArtStyle: context?.ArtStyle,
    scope: 'vertical_slice',
  });
  const dimensionMode: GenerationContext['DimensionMode'] =
    (DIMENSION_MODES as readonly string[]).includes(context?.DimensionMode ?? '')
      ? (context!.DimensionMode as GenerationContext['DimensionMode'])
      : plan.decisions.dimension;
  const cameraPerspective: GenerationContext['CameraPerspective'] =
    (CAMERA_PERSPECTIVES as readonly string[]).includes(context?.CameraPerspective ?? '')
      ? (context!.CameraPerspective as GenerationContext['CameraPerspective'])
      : (CAMERA_PERSPECTIVES as readonly string[]).includes(plan.decisions.camera.preset)
        ? plan.decisions.camera.preset
        : 'side_scrolling';
  const artStyle: GenerationContext['ArtStyle'] =
    (ART_STYLES as readonly string[]).includes(context?.ArtStyle ?? '')
      ? (context!.ArtStyle as GenerationContext['ArtStyle'])
      : (ART_STYLES as readonly string[]).includes(plan.decisions.art.style)
        ? (plan.decisions.art.style as GenerationContext['ArtStyle'])
        : 'pixel_art';
  const skillMovement: GenerationContext['SkillMovement'] =
    (SKILL_MOVEMENTS as readonly string[]).includes(context?.SkillMovement ?? '')
      ? (context!.SkillMovement as GenerationContext['SkillMovement'])
      : SKILL_MOVEMENTS[1];
  const behavioralStyle: GenerationContext['BehavioralStyle'] =
    (BEHAVIORAL_STYLES as readonly string[]).includes(context?.BehavioralStyle ?? '')
      ? (context!.BehavioralStyle as GenerationContext['BehavioralStyle'])
      : BEHAVIORAL_STYLES[0];
  const dressStyle = (context?.DressStyle?.trim() || 'Practical layered tunic with weathered trim').slice(0, 120);
  const hairStyle = (context?.HairStyle?.trim() || 'Wind-swept practical crop').slice(0, 120);
  const colorMood = (context?.ColorMood?.trim() || 'Warm amber and twilight teal').slice(0, 120);

  const titleWords = prompt
    .replace(/[^A-Za-z0-9\s-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .join(' ');
  const title = (titleWords ? titleWords : 'Mungil Vertical Slice').slice(0, 80);

  const identity = buildCharacterIdentityAnchor({
    name: title,
    brief: prompt,
    visualStyle: artStyle,
    dressStyle,
    hairStyle,
    colorMood,
    palette: ['#0f172a', '#06b6d4', '#f59e0b', '#e2e8f0'],
  });
  const identityLine = formatCharacterIdentityAnchor(identity);
  const modeSpec = getFallbackModeBlueprint(plan.decisions.gameplayMode, dimensionMode, isIndonesian);
  const coreLoop = plan.gameplay.coreLoop.map((step) => step.trim()).filter(Boolean).slice(0, 4);
  while (coreLoop.length < 3) coreLoop.push('Complete slice objective and evaluate feedback');

  return {
    title,
    conceptSummary: isIndonesian
      ? `Vertical slice playable (${modeSpec.genreLabel}) yang dikompilasi langsung dari brief "${truncateCodePoints(prompt, 200)}" untuk eksekusi mobile 30 FPS.`
      : `Compact, playable vertical slice (${modeSpec.genreLabel}) compiled from "${truncateCodePoints(prompt, 200)}" for mobile-first 30 FPS execution.`,
    designPillars: [
      'Responsive player input with readable anticipation -> action -> feedback timing.',
      `Locked character/world identity (${identity.id}) clearly separated from background layers.`,
      'Bounded draw-call (<= 35), triangle (<= 44k), and audio voice (<= 16) budgets for entry Android.',
    ],
    gameplay: {
      genre: modeSpec.genreLabel.slice(0, 120),
      playerFantasy: `Master ${plan.gameplay.playerVerbs.slice(0, 3).join(', ')} around ${title}.`,
      playerGoal: modeSpec.goal,
      winLoseConditions: modeSpec.winLose,
      coreLoop,
      mechanics: modeSpec.mechanics,
      controls: modeSpec.controls,
      difficultyCurve: 'Introduces core verb safely first, then escalates hazard density cleanly.',
      feedbackAndGameFeel: 'Crisp audio SFX, subtle hit-flash, and clear cooldown indicators without excessive screen shake.',
      progression: 'Unlock slice completion grade and persistent local/cloud high score.',
      replayability: 'Deterministic seeded variations and fast restart support.',
      accessibility: 'High-contrast silhouette separation, >=44px touch targets, and clear non-color cues.',
      acceptanceCriteria: [
        'Player spawns inside valid scene bounds and responds within 1 fixed step (33.3 ms).',
        'Collision prevents tunneling through floors or solid boundaries.',
        'Primary interaction updates entity/objective state deterministically.',
        'Loss triggers failure state and clean instant restart resets tick and entities.',
        'Victory triggers completion state and updates persistent progression.',
      ],
    },
    recommendedSettings: {
      dimensionMode,
      cameraPerspective,
      artStyle,
      skillMovement,
      behavioralStyle,
      dressStyle,
      hairStyle,
      colorMood,
    },
    visual: {
      artDirection: `${artStyle} direction locked to ${colorMood}; Identity Anchor: ${identityLine}`.slice(0, 1_200),
      palette: ['#0f172a', '#06b6d4', '#f59e0b', '#e2e8f0'],
      lighting: 'Single crisp directional key light with cool ambient bounce to keep mobile fill rate low.',
      camera: `${cameraPerspective} framing with steady lead-ahead offset.`,
      composition: 'Foreground playable lane separated cleanly from muted parallax background layers.',
      negativePrompt: 'blurry silhouette, cluttered UI overlay, harsh lens flare, photorealistic noise, watermark',
      assetPrompts: [
        {
          name: `${identity.name} Hero`,
          assetType: dimensionMode === '3D' ? '3d-model' : 'character',
          purpose: 'Player character rig/sprite anchored to 2d_hero or 3d_humanoid.',
          positivePrompt: `Game protagonist for "${truncateCodePoints(prompt, 160)}", ${identityLine}, crisp full-body readable silhouette.`,
          negativePrompt: 'cropped head, extra limbs, muddy contrast, blurry lines, identity drift',
          exportTarget: dimensionMode === '3D' ? 'GLB (canonical 29-bone humanoid rig; mobile LOD target <= 32,000 triangles; four skin influences maximum)' : '1024px RGBA sprite sheet',
        },
        {
          name: 'Environment Arena Tile & Backdrop',
          assetType: 'environment',
          purpose: 'Playable terrain platforms and backdrop mood framing.',
          positivePrompt: `Game environment backdrop and modular stage for "${truncateCodePoints(prompt, 160)}", ${artStyle}, ${colorMood}, clean foreground/background separation.`,
          negativePrompt: 'noisy high-frequency clutter hiding collision edges, text',
          exportTarget: '1024px ASTC-ready atlas',
        },
        {
          name: 'HUD Emblem & Objective Beacon',
          assetType: 'ui',
          purpose: 'Compact HUD health/objective icon set and primary goal marker.',
          positivePrompt: `Readable game HUD icons and glowing objective beacon for "${truncateCodePoints(prompt, 120)}", clean vector edges matching ${colorMood}.`,
          negativePrompt: 'tiny unreadable micro-text, clutter',
          exportTarget: '512px RGBA HUD atlas',
        },
      ],
      animationPrompts: [
        `Looping idle and locomotion cycle preserving ${identity.id} (${identity.proportions}), 4-8 frames at 120ms cadence.`,
        `One-shot primary action/skill impulse for ${identity.name} with 2-frame anticipation and crisp recovery.`,
      ],
      vfxPrompts: [
        'Compact radial burst particle puff (< 24 sprites, < 350ms lifetime) on impact/collect.',
        'Lightweight movement trail or accent shimmer keeping gameplay silhouette unobstructed.',
      ],
    },
    audio: {
      musicPrompt: `Looping procedural-friendly BGM matching ${colorMood}, ${modeSpec.bpm}, seamless loop, <= 2 channels.`,
      ambiencePrompt: 'Subtle filtered air/room-tone loop keeping dialogue and SFX clear.',
      voiceDirection: 'Short reactive player callouts, clean mono compression.',
      mixDirection: 'Reserve headroom for critical gameplay SFX cues above BGM.',
      soundEffects: modeSpec.sfx,
    },
    scenes: [
      {
        name: modeSpec.scenes[0].name,
        narrativePurpose: modeSpec.scenes[0].purpose,
        gameplayBeats: modeSpec.scenes[0].beats,
        visualPrompt: `Entry stage for "${truncateCodePoints(prompt, 140)}" in ${colorMood} lighting with open center lane.`,
        lighting: 'Warm key light marking objective sightline.',
        audioCues: ['bgm_explore', modeSpec.scenes[0].sfxCue],
      },
      {
        name: modeSpec.scenes[1].name,
        narrativePurpose: modeSpec.scenes[1].purpose,
        gameplayBeats: modeSpec.scenes[1].beats,
        visualPrompt: `Climax stage for "${truncateCodePoints(prompt, 140)}" with high-contrast focal landmark.`,
        lighting: 'Cool twilight fill with bright amber objective spotlight.',
        audioCues: ['bgm_explore', modeSpec.scenes[1].sfxCue, 'sfx_victory'],
      },
    ],
    technicalOptimization: [
      'Cap active scene draw calls at <= 35 and visible triangles at <= 44,000 for Itel A70.',
      'Fix simulation at 30 Hz with maxSubsteps = 3 and deterministic phase ordering.',
      'Keep texture atlases <= 1024 px and asset memory cache <= 300 MB.',
      'Route SFX through Web Audio synthesizer or bounded decoded buffers <= 16 MB.',
      'Maintain >= 44 px touch controls with zero overlapping mobile HUD controls.',
    ],
    productionChecklist: [
      'Validate Canonical v1 contract envelope before export.',
      'Compile Mungil (.mg) gameplay script across IR Oracle and MBIN2 VM.',
      'Verify vertical slice spawn bounds, physics collision, and restart loop.',
      'Verify 44px touch ergonomics on 390px portrait and landscape viewports.',
      'Test offline fallback synthesis and MPAK7 cache restore.',
    ],
    assumptions: [
      `Synthesized deterministically via Mungil Engine fallback planner (mode=${plan.decisions.gameplayMode}, anchor=${identity.id}).`,
      ...plan.assumptions.slice(0, 3),
    ],
    openQuestions: [],
  };
}

/**
 * Strips markdown code fences and extracts bounded JSON object text from raw model output.
 */
export function extractJsonFromModelText(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return cleaned.slice(start, end + 1);
  }
  return cleaned;
}

/**
 * Normalizes untrusted AI director output by stripping control characters and compacting whitespace.
 */
export function sanitizeAiDirectorOutput(raw: string, maxChars = 65_536): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, maxChars);
}


