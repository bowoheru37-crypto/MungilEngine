import { analyzeConceptPrompt, MAX_CONCEPT_PROMPT_LENGTH, type ConceptAnalysis } from './conceptIntelligence.ts';
import type { CameraPerspective } from './types.ts';
import { searchAssetReferences, synthesizeAndApplyReferenceAsset, type AssetReferenceItem } from './assetReferences.ts';
import type { LiveGameplaySlotId } from './liveAssetBridge.ts';

export type GameDimension = '2D' | '2.5D' | '3D';
export type GameplayMode =
  | 'platformer' | 'top_down_action' | 'arena_brawler' | 'shooter' | 'rpg'
  | 'roguelite' | 'metroidvania' | 'puzzle' | 'stealth' | 'survival'
  | 'simulation' | 'management' | 'strategy' | 'tower_defense'
  | 'racing' | 'rhythm' | 'narrative' | 'sandbox' | 'harvest' | 'unknown';
export type Projection = 'orthographic' | 'perspective' | 'isometric' | 'oblique' | 'raycast';
export type AssetKind = 'sprite' | 'tileset' | 'background' | 'vector' | 'texture' | 'model' | 'rig' | 'animation' | 'audio' | 'font' | 'ui' | 'vfx' | 'data';
export type AssetRole = 'player' | 'npc' | 'enemy' | 'companion' | 'boss' | 'prop' | 'environment' | 'hud' | 'icon' | 'vfx' | 'music' | 'sfx' | 'voice' | 'animation';

export interface AdaptiveGameOptions {
  platform?: 'android' | 'ios' | 'web' | 'desktop' | 'console' | 'cross_platform';
  preferredDimension?: GameDimension;
  preferredCamera?: CameraPerspective;
  preferredArtStyle?: string;
  targetFps?: number;
  offlineRequired?: boolean;
  scope?: 'prototype' | 'vertical_slice' | 'full_game';
}

export interface AdaptiveAssetRequest {
  id: string;
  role: AssetRole;
  kind: AssetKind;
  description: string;
  searchQueries: string[];
  acceptedFormats: string[];
  preferredFormat: string;
  requiredCapabilities: string[];
  targetSlot: string;
  generationFallback: 'procedural' | 'image_generation' | 'model_generation' | 'audio_generation' | 'built_in' | 'none';
  licensing: { requireKnownLicense: true; allowCommercial: boolean; attributionRequired: boolean | null };
  qualityGates: string[];
}

export interface AdaptiveGamePlan {
  schemaVersion: '1.0';
  sourcePrompt: string;
  analysis: ConceptAnalysis;
  decisions: {
    dimension: GameDimension;
    dimensionReason: string;
    gameplayMode: GameplayMode;
    gameplayReason: string;
    camera: { preset: CameraPerspective; projection: Projection; follow: string; framing: string };
    art: { style: string; rendering: string; spritePipeline: string; modelPipeline: string };
    audiovisual: { musicStrategy: string; sfxStrategy: string; voiceStrategy: string; animationStrategy: string; vfxStrategy: string };
    platform: NonNullable<AdaptiveGameOptions['platform']>;
    targetFps: number;
    offlineRequired: boolean;
    scope: string;
  };
  gameplay: {
    playerVerbs: string[];
    coreLoop: string[];
    rulesToDefine: string[];
    acceptanceChecks: string[];
  };
  assets: AdaptiveAssetRequest[];
  optimization: {
    textureStrategy: string[];
    imageCompression: string[];
    audioCompression: string[];
    geometryStrategy: string[];
    parallaxLayers: number;
    streamingPolicy: string[];
  };
  assumptions: string[];
  unresolvedConflicts: string[];
  provenance: { analyzer: 'conceptIntelligence'; promptChecksum: string; deterministic: true };
}

const has = (s: string, re: RegExp) => re.test(s);
const isPlainRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const unique = (items: string[]) => [...new Set(items)];

function chooseMode(prompt: string, analysis: ConceptAnalysis): { mode: GameplayMode; reason: string } {
  const p = prompt.toLowerCase();
  const ordered: Array<[RegExp, GameplayMode, string]> = [
    [/tower defense|tower defence|menara.*(bertahan|serang)|pertahanan menara/, 'tower_defense', 'Explicit tower-defense signals'],
    [/rhythm|ritme|musik.*(game|permainan)|beat.?match/, 'rhythm', 'Explicit rhythm/music interaction'],
    [/racing|balap|kendaraan|drift|kart/, 'racing', 'Explicit racing/vehicle verbs'],
    [/stealth|menyelinap|infiltrat/, 'stealth', 'Explicit stealth intent'],
    [/roguelike|rogue.?lite|procedural run|permadeath/, 'roguelite', 'Run-based procedural progression'],
    [/metroidvania/, 'metroidvania', 'Explicit interconnected ability-gated exploration'],
    [/platformer|platform|melompat|jump.?and.?run/, 'platformer', 'Traversal and platforming signals'],
    [/first.?person shooter|fps|shooter|tembak|menembak/, 'shooter', 'Ranged aiming and shooting signals'],
    [/arena|wave|gelombang|brawler|beat.?em.?up/, 'arena_brawler', 'Arena combat / wave structure'],
    [/harvest|panen|berkebun|farming/, 'harvest', 'Harvest and cultivation loop'],
    [/city.?builder|management|tycoon|mengelola|membangun kota/, 'management', 'Resource and system management'],
    [/strategy|strategi|tactical|taktik|turn.?based/, 'strategy', 'Strategic planning and tactical decisions'],
    [/survival|bertahan hidup|hunger|thirst|crafting/, 'survival', 'Survival pressure and resource loop'],
    [/simulation|simulasi/, 'simulation', 'Simulation intent'],
    [/puzzle|teka.?teki|logika|matching/, 'puzzle', 'Problem-solving is the primary verb'],
    [/dialogue|dialog|visual novel|naratif|cerita bercabang|branching story/, 'narrative', 'Narrative and dialogue-led intent'],
    [/sandbox|open world|dunia terbuka|bebas membangun/, 'sandbox', 'Open-ended systemic play'],
    [/rpg|role.?playing|level.?up|skill tree|quest/, 'rpg', 'Character progression and quest signals'],
    [/top.?down|dungeon|isometric|eksplorasi|exploration/, 'top_down_action', 'Exploration/action signals'],
  ];
  for (const [re, mode, reason] of ordered) if (re.test(p)) return { mode, reason };
  if (analysis.signals.mechanics.some(x => x.id === 'cooperative')) return { mode: 'sandbox', reason: 'Cooperative play detected; mode remains a reversible proposal' };
  return { mode: 'unknown', reason: 'Insufficient evidence; preserve user choice and request a reversible mode proposal' };
}

function chooseDimension(prompt: string, analysis: ConceptAnalysis, options: AdaptiveGameOptions): { dimension: GameDimension; reason: string } {
  if (options.preferredDimension) return { dimension: options.preferredDimension, reason: 'Explicit project setting takes precedence' };
  const p = prompt.toLowerCase();
  if (analysis.constraints.dimensions.length === 1) return { dimension: analysis.constraints.dimensions[0], reason: 'Explicit dimension detected in prompt' };
  if (has(p, /isometric|parallax|2\.5d|2,5d|2½d/)) return { dimension: '2.5D', reason: 'Isometric/parallax/2.5D cues' };
  if (has(p, /first.?person|third.?person|3d|three.?dimensional|glb|gltf|fbx|obj/)) return { dimension: '3D', reason: '3D camera or model-format cues' };
  if (has(p, /pixel|sprite|spritesheet|tile.?map|side.?scroll|top.?down/)) return { dimension: '2D', reason: 'Sprite/tile-based cues' };
  return { dimension: '2D', reason: 'Conservative low-cost default; can be changed without losing concept data' };
}

function buildAssetRequests(prompt: string, dimension: GameDimension, mode: GameplayMode, artStyle: string): AdaptiveAssetRequest[] {
  const requests: AdaptiveAssetRequest[] = [];
  const add = (role: AssetRole, kind: AssetKind, description: string, slot: string, formats: string[], preferred: string, fallback: AdaptiveAssetRequest['generationFallback'], caps: string[] = []) => {
    const id = `${role}_${requests.length + 1}`;
    requests.push({
      id, role, kind, description,
      searchQueries: unique([`${description} game asset ${artStyle}`, `${role} ${kind} ${dimension} ${mode} game asset`]),
      acceptedFormats: formats, preferredFormat: preferred, requiredCapabilities: caps, targetSlot: slot,
      generationFallback: fallback,
      licensing: { requireKnownLicense: true, allowCommercial: true, attributionRequired: null },
      qualityGates: ['Verify file signature and MIME; do not trust extension', 'Record source URL, creator, license and attribution', 'Validate dimensions/geometry/duration and size limits', 'Preview in target camera and lighting', 'Check visual consistency and gameplay readability', 'Hash, deduplicate and retain provenance'],
    });
  };
  add('player', dimension === '3D' ? 'model' : 'sprite', 'Playable character with consistent silhouette, facing directions and locomotion states', dimension === '3D' ? '3d_hero' : '2d_hero', dimension === '3D' ? ['glb','gltf','fbx','obj'] : ['png','webp','svg','aseprite','json'], dimension === '3D' ? 'glb' : 'png', dimension === '3D' ? 'model_generation' : 'image_generation', dimension === '3D' ? ['rig compatibility','skeleton','animation clips','LOD'] : ['transparent background','sprite sheet metadata','consistent frame bounds']);
  add('npc', dimension === '3D' ? 'model' : 'sprite', 'Named NPCs with identity-consistent portraits, dialogue states and interaction poses', dimension === '3D' ? '3d_npc' : '2d_enemy', dimension === '3D' ? ['glb','gltf','fbx','obj'] : ['png','webp','svg','aseprite','json'], dimension === '3D' ? 'glb' : 'png', dimension === '3D' ? 'model_generation' : 'image_generation');
  if (/arena|brawler|shooter|survival|horror|roguelike|roguelite|enemy|musuh|boss|combat|action|platformer/i.test(prompt) || ['arena_brawler','shooter','survival','roguelite','platformer'].includes(mode)) {
    add('enemy', dimension === '3D' ? 'model' : 'sprite', 'Enemy archetypes with readable threat silhouettes, attack telegraphs and damage/death states', dimension === '3D' ? '3d_npc' : '2d_enemy', dimension === '3D' ? ['glb','gltf','fbx','obj'] : ['png','webp','svg','aseprite','json'], dimension === '3D' ? 'glb' : 'png', dimension === '3D' ? 'model_generation' : 'image_generation');
  }
  if (/companion|pet|ally|pendamping|teman|familiar/i.test(prompt)) {
    add('companion', dimension === '3D' ? 'model' : 'sprite', 'Companion with idle, follow, assist and reaction states', dimension === '3D' ? '3d_humanoid' : '2d_companion', dimension === '3D' ? ['glb','gltf','fbx'] : ['png','webp','svg','aseprite','json'], dimension === '3D' ? 'glb' : 'png', dimension === '3D' ? 'model_generation' : 'image_generation');
  }
  if (/boss|raid|final enemy|musuh terakhir/i.test(prompt)) {
    add('boss', dimension === '3D' ? 'model' : 'sprite', 'Boss with phase-specific silhouette, telegraphs, hit reactions and defeat state', dimension === '3D' ? '3d_npc' : '2d_enemy', dimension === '3D' ? ['glb','gltf','fbx'] : ['png','webp','aseprite','json'], dimension === '3D' ? 'glb' : 'png', dimension === '3D' ? 'model_generation' : 'image_generation');
  }
  add('environment', dimension === '3D' ? 'model' : 'tileset', 'Reusable environment kit, terrain, collision-aware modular pieces and landmarks', dimension === '3D' ? '3d_prop' : '2d_backdrop', dimension === '3D' ? ['glb','gltf','obj','fbx'] : ['png','webp','svg','tmx','tsx','ldtk'], dimension === '3D' ? 'glb' : 'png', dimension === '3D' ? 'procedural' : 'built_in');
  if (dimension === '3D') {
    add('environment', 'texture', 'PBR environment texture set with albedo, normal, roughness and ambient-occlusion maps', '3d_texture', ['png','webp','jpg','jpeg','ktx2'], 'webp', 'procedural', ['map convention metadata','resolution variants','runtime decoder support']);
  } else {
    add('environment', 'background', 'Layered scene background with foreground, midground and distant parallax planes', '2d_backdrop', ['png','webp','svg'], 'png', 'image_generation', ['separate layer exports','parallax depth metadata','seamless tiling where required']);
  }
  add('prop', dimension === '3D' ? 'model' : 'sprite', 'Interactive props with pivot, bounds, interaction point and state variants', dimension === '3D' ? '3d_prop' : '2d_backdrop', dimension === '3D' ? ['glb','gltf','obj'] : ['png','webp','svg'], dimension === '3D' ? 'glb' : 'webp', 'procedural');
  add('hud', 'ui', 'Readable HUD, menus, icons, prompts and scalable nine-slice panels', 'ui_hud', ['svg','png','webp','json'], 'svg', 'built_in');
  add('animation', 'animation', 'Gameplay animation set for idle, locomotion, action, reaction, interaction and transitions', 'animation_library', dimension === '3D' ? ['glb','gltf','json'] : ['json','png','webp'], dimension === '3D' ? 'glb' : 'json', 'procedural', ['loop/one-shot metadata','timing and state mapping']);
  add('vfx', 'vfx', 'Gameplay-readable impact, feedback and ambient effects', 'vfx_effect', ['json','png','webp'], 'json', 'procedural');
  add('music', 'audio', 'Adaptive background music with loop points and state transitions', 'audio_bgm', ['ogg','opus','mp3','wav','webm'], 'ogg', 'audio_generation');
  add('sfx', 'audio', 'Event-bound UI, movement, interaction, combat and reward sound effects', 'audio_sfx', ['ogg','opus','wav','mp3'], 'ogg', 'audio_generation');
  if (/voice|dialogue|dialog|narration|narrator|speech|subtitle|cerita|percakapan/i.test(prompt)) {
    add('voice', 'audio', 'Localized dialogue and narration with speaker identity, language, emotion and subtitle timing', 'audio_sfx', ['ogg','opus','wav','mp3'], 'ogg', 'audio_generation', ['speaker metadata','locale metadata','timed transcript','consent and usage rights']);
  }
  return requests;
}

const MODE_VERBS: Readonly<Record<GameplayMode, readonly string[]>> = {
  platformer: ['run', 'jump', 'dash', 'land on ledges'],
  top_down_action: ['move', 'dash', 'strike', 'interact'],
  arena_brawler: ['move', 'combo strike', 'dodge', 'parry'],
  shooter: ['aim', 'fire', 'reload', 'take cover'],
  rpg: ['explore', 'battle', 'equip', 'complete quests'],
  roguelite: ['delve', 'fight', 'pick relic', 'adapt build'],
  metroidvania: ['traverse', 'unlock ability', 'backtrack', 'defeat guardian'],
  puzzle: ['observe', 'manipulate', 'test hypothesis', 'solve'],
  stealth: ['crouch', 'observe patrol', 'distract', 'infiltrate'],
  survival: ['gather', 'craft', 'manage vitals', 'shelter'],
  simulation: ['configure', 'observe system', 'tune parameters', 'iterate'],
  management: ['allocate resources', 'build', 'assign tasks', 'balance upkeep'],
  strategy: ['scout', 'position units', 'counter', 'capture objective'],
  tower_defense: ['place towers', 'upgrade lanes', 'trigger ability', 'defend core'],
  racing: ['accelerate', 'steer', 'drift', 'use boost'],
  rhythm: ['read beat cue', 'tap on timing', 'hold', 'chain combo'],
  narrative: ['read scene', 'inspect clue', 'choose response', 'shape outcome'],
  sandbox: ['explore freely', 'build', 'combine elements', 'experiment'],
  harvest: ['plant', 'tend', 'harvest', 'trade'],
  unknown: ['move or navigate', 'interact with the world', 'make a meaningful choice'],
};

const MODE_CORE_LOOPS: Readonly<Record<GameplayMode, readonly string[]>> = {
  platformer: ['Read platform gap and hazard rhythm', 'Time jump/dash across obstacles', 'Reach checkpoint or collectible shard', 'Advance to tighter traversal sequence'],
  top_down_action: ['Scout room layout and threats', 'Reposition and strike openings', 'Collect drops or trigger switches', 'Unlock next chamber'],
  arena_brawler: ['Read enemy telegraph pose', 'Dodge or parry into combo strike', 'Clear active wave before overwhelm', 'Earn upgrade for stronger foes'],
  shooter: ['Acquire target sightline and cover', 'Fire controlled bursts and reposition', 'Manage ammo/cooldowns under pressure', 'Secure zone objective'],
  rpg: ['Accept quest and prepare loadout', 'Explore area and overcome encounters', 'Gain XP/items to unlock abilities', 'Confront chapter boss or milestone'],
  roguelite: ['Enter procedural chamber', 'Clear enemies using current build', 'Choose one high-impact relic upgrade', 'Push deeper or restart smarter'],
  metroidvania: ['Explore connected biome routes', 'Discover ability-gated barrier', 'Acquire new traversal skill', 'Revisit routes to unlock secrets'],
  puzzle: ['Inspect rule constraints and state', 'Perform reversible state manipulation', 'Observe immediate system reaction', 'Solve chamber to unlock next'],
  stealth: ['Study guard cones and light zones', 'Slip past or create a distraction', 'Acquire target objective undetected', 'Extract before alarm locks route'],
  survival: ['Scavenge raw materials before dusk', 'Craft tools and maintain stamina/HP', 'Defend shelter from hazards', 'Expand sustainable territory'],
  simulation: ['Set initial system inputs', 'Run live fixed-step simulation', 'Inspect emergent telemetry', 'Refine configuration for targets'],
  management: ['Review income, upkeep and queue', 'Invest resources in production nodes', 'Resolve bottleneck or demand spike', 'Scale operations efficiently'],
  strategy: ['Assess terrain and unit matchups', 'Execute turn or real-time maneuvers', 'Trade efficiently for map control', 'Secure decisive win condition'],
  tower_defense: ['Inspect incoming enemy pathing', 'Place and space complementary towers', 'Survive wave and spend earned gold', 'Upgrade defenses for boss wave'],
  racing: ['Hit clean apexes along track', 'Drift corners to charge boost', 'Overtake rivals and avoid hazards', 'Cross finish line with fastest split'],
  rhythm: ['Track approaching beat markers', 'Input accurately on beat window', 'Sustain combo multiplier for score', 'Clear track above pass threshold'],
  narrative: ['Observe character dialogue and mood', 'Investigate key environmental details', 'Make consequential story choices', 'Experience branching scene payoff'],
  sandbox: ['Gather world materials freely', 'Combine props or rules creatively', 'Test emergent physics reactions', 'Share or save custom creation'],
  harvest: ['Clear plot and sow seasonal seeds', 'Water crops and tend livestock', 'Harvest produce and fulfill orders', 'Reinvest earnings in farm tools'],
  unknown: ['Player observes a readable opportunity or threat', 'Player performs a meaningful verb', 'World state changes and gives immediate feedback', 'Consequence creates a new decision, reward or risk'],
};

export function createAdaptiveGamePlan(rawPrompt: string, options: AdaptiveGameOptions = {}): AdaptiveGamePlan {
  const prompt = (typeof rawPrompt === 'string' ? rawPrompt : '').slice(0, 16_384);
  const analysis = analyzeConceptPrompt(prompt);
  const decisionPrompt = analysis.normalizedPrompt;
  const dimension = chooseDimension(decisionPrompt, analysis, options);
  const mode = chooseMode(decisionPrompt, analysis);
  const p = decisionPrompt.toLowerCase();
  const camera: CameraPerspective = options.preferredCamera || (
    /first.?person|fps/.test(p) ? 'first_person' :
    /third.?person|over.?shoulder/.test(p) ? 'third_person' :
    /isometric/.test(p) ? 'isometric' :
    /side.?scroll|platformer/.test(p) ? 'side_scrolling' :
    /top.?down|tactical|strategy/.test(p) ? 'top_down' :
    dimension.dimension === '3D' ? 'third_person' : 'top_down'
  );
  const projection: Projection = camera === 'isometric' ? 'isometric' : camera === 'first_person' || camera === 'third_person' ? 'perspective' : camera === 'side_scrolling' || camera === 'top_down' ? 'orthographic' : 'oblique';
  const artStyle = options.preferredArtStyle || analysis.signals.visualStyle[0]?.id || (dimension.dimension === '3D' ? 'stylized_3d' : 'pixel_art');
  const mentionsIos = /\bios\b|\biphone\b|\bipad\b/i.test(p);
  const requestedPlatforms = [
    ...(/\bandroid\b/i.test(p) || (!mentionsIos && /\bmobile\b|\bphone\b/i.test(p)) ? ['android'] : []),
    ...(mentionsIos ? ['ios'] : []),
    ...(/\bweb\b|\bbrowser\b|\bpwa\b/i.test(p) ? ['web'] : []),
    ...(/\bdesktop\b|\bwindows\b|\blinux\b|\bmacos\b/i.test(p) ? ['desktop'] : []),
    ...(/\bconsole\b|\bplaystation\b|\bxbox\b|\bswitch\b/i.test(p) ? ['console'] : []),
  ];
  const inferredPlatform: NonNullable<AdaptiveGameOptions['platform']> =
    requestedPlatforms.length > 1 ? 'cross_platform' : (requestedPlatforms[0] as NonNullable<AdaptiveGameOptions['platform']> | undefined) ?? 'android';
  const platform = options.platform ?? inferredPlatform;
  const assets = buildAssetRequests(decisionPrompt, dimension.dimension, mode.mode, artStyle);
  const conflicts = [...analysis.conflicts];
  const assumptions: string[] = [];
  if (mode.mode === 'unknown') assumptions.push('Gameplay mode is unresolved; keep this decision editable before scene generation.');
  if (!options.preferredDimension && analysis.constraints.dimensions.length > 1) assumptions.push('Multiple dimensions detected; selected a conservative reversible default.');
  if (!options.platform) assumptions.push('Platform not stated; Android-compatible budgets remain the default Mungil profile.');
  const verbs = unique([
    ...(analysis.signals.mechanics.some(x => x.id === 'movement') ? ['move'] : []),
    ...(analysis.signals.mechanics.some(x => x.id === 'combat') ? ['attack or defend'] : []),
    ...(analysis.signals.mechanics.some(x => x.id === 'exploration') ? ['explore'] : []),
    ...(analysis.signals.mechanics.some(x => x.id === 'interaction') ? ['interact'] : []),
    ...MODE_VERBS[mode.mode],
  ]);
  return {
    schemaVersion: '1.0', sourcePrompt: prompt, analysis,
    decisions: {
      dimension: dimension.dimension, dimensionReason: dimension.reason,
      gameplayMode: mode.mode, gameplayReason: mode.reason,
      camera: { preset: camera, projection, follow: camera === 'first_person' ? 'camera_pitch_yaw_player_body_split' : 'damped_target_follow', framing: camera === 'side_scrolling' ? 'horizontal_playfield_with_forward_look_ahead' : 'keep_player_and_interaction_space_visible' },
      art: { style: artStyle, rendering: dimension.dimension === '3D' ? 'mesh_material_lighting_lod' : dimension.dimension === '2.5D' ? 'layered_2d_with_depth_and_parallax' : 'sprite_tile_vector_compositing', spritePipeline: 'source_asset -> inspect -> trim -> pivot -> atlas -> mip/scale variants -> runtime import', modelPipeline: 'source_asset -> sandboxed preflight -> normalize axes/scale -> rig/material validation -> LOD/collision -> runtime import' },
      audiovisual: { musicStrategy: 'state-driven adaptive loops with explicit loop points and crossfade', sfxStrategy: 'event-to-cue mapping with priority, concurrency and cooldown', voiceStrategy: 'optional localized dialogue; subtitle-first fallback', animationStrategy: 'state-machine clips with root-motion opt-in and deterministic fallback', vfxStrategy: 'event-driven bounded effects with overdraw and lifetime budgets' },
      platform, targetFps: Math.max(15, Math.min(240, Math.round(options.targetFps ?? analysis.constraints.targetFps ?? (platform === 'android' || platform === 'ios' ? 30 : 60)))),
      offlineRequired: options.offlineRequired ?? analysis.constraints.offlineRequired ?? (platform === 'android' || platform === 'ios'), scope: options.scope || 'vertical_slice',
    },
    gameplay: {
      playerVerbs: verbs.length ? verbs : [...MODE_VERBS.unknown],
      coreLoop: [...MODE_CORE_LOOPS[mode.mode]],
      rulesToDefine: ['Win, loss and fail-forward conditions', 'Input mapping and accessibility', 'Movement, collision and interaction ranges', 'Resource costs, cooldowns and state transitions', 'Enemy/NPC perception, intent and response', 'Save, pause, restart and offline behavior'],
      acceptanceChecks: ['A first-time player can identify the primary goal', 'Every core verb changes game state and provides readable feedback', 'Win/loss conditions are reachable and testable', 'All controls work on the selected input device', 'No required asset is missing or silently substituted'],
    },
    assets,
    optimization: {
      textureStrategy: ['Atlas small related sprites; preserve standalone textures for streaming/large assets', 'Use mipmaps only where scale and filtering benefit', 'Keep source masters and deterministic derived variants'],
      imageCompression: ['PNG for lossless pixel art/alpha masters', 'WebP for photographic or painted raster delivery where decoder support is verified', 'SVG for scalable UI/vector source; rasterize unsupported SVG features during import', 'KTX2/Basis Universal for GPU texture delivery only when runtime support is verified'],
      audioCompression: ['OGG/Opus for streamed music and ambience when supported', 'Short low-latency SFX may use PCM/ADPCM according to decoder and memory budget', 'Keep loop metadata and source masters'],
      geometryStrategy: ['Prefer GLB/glTF 2.0 for rigged/animated PBR assets', 'OBJ for static geometry only; do not expect skeleton or animation preservation', 'FBX/DAE/BLEND require explicit converter/importer capability checks', 'Generate LODs, collision proxies and bounds as separate validated artifacts'],
      parallaxLayers: dimension.dimension === '2D' || dimension.dimension === '2.5D' ? 3 : 0,
      streamingPolicy: ['Bound download size, decompressed size, dimensions, duration, vertex count and memory', 'Verify checksums and content signatures', 'Cache by content hash; evict by explicit LRU budget', 'Never execute imported scripts or shaders from downloaded assets'],
    },
    assumptions: analysis.sourceTruncated ? [...assumptions, 'Prompt exceeded the local analyzer limit; decisions use the first 4,000 Unicode code points while the bounded source prompt is retained.'] : assumptions, unresolvedConflicts: conflicts,
    provenance: { analyzer: 'conceptIntelligence', promptChecksum: analysis.checksum, deterministic: true },
  };
}

export function validateAdaptiveGamePlan(value: unknown): string[] {
  if (!isPlainRecord(value) || value.schemaVersion !== '1.0') return ['Unsupported adaptive plan schema'];
  if (
    !isPlainRecord(value.analysis) ||
    !isPlainRecord(value.provenance) ||
    !isPlainRecord(value.decisions) ||
    !isPlainRecord(value.gameplay) ||
    !isPlainRecord(value.optimization) ||
    !Array.isArray(value.assets)
  ) return ['Adaptive plan is missing required structural sections'];

  const plan = value as unknown as AdaptiveGamePlan;
  const errors: string[] = [];
  const decisions = value.decisions as Record<string, unknown>;
  const analysis = value.analysis as Record<string, unknown>;
  const provenance = value.provenance as Record<string, unknown>;
  const gameplay = value.gameplay as Record<string, unknown>;
  const optimization = value.optimization as Record<string, unknown>;

  if (typeof value.sourcePrompt !== 'string' || value.sourcePrompt.length > 16_384 || typeof analysis.sourcePrompt !== 'string') {
    errors.push('Prompt provenance is invalid');
  } else {
    const expectedAnalyzerSource = Array.from(value.sourcePrompt).slice(0, MAX_CONCEPT_PROMPT_LENGTH).join('');
    if (expectedAnalyzerSource !== analysis.sourcePrompt) errors.push('Prompt provenance mismatch');
  }
  if (provenance.analyzer !== 'conceptIntelligence' || provenance.deterministic !== true ||
      typeof provenance.promptChecksum !== 'string' || provenance.promptChecksum !== analysis.checksum ||
      typeof analysis.checksum !== 'string') errors.push('Deterministic provenance mismatch');

  if (!['2D', '2.5D', '3D'].includes(String(decisions.dimension))) errors.push('Unsupported game dimension');
  if (typeof decisions.dimensionReason !== 'string' || typeof decisions.gameplayReason !== 'string') errors.push('Decision rationale is invalid');
  if (!['platformer', 'top_down_action', 'arena_brawler', 'shooter', 'rpg', 'roguelite', 'metroidvania', 'puzzle', 'stealth', 'survival', 'simulation', 'management', 'strategy', 'tower_defense', 'racing', 'rhythm', 'narrative', 'sandbox', 'harvest', 'unknown'].includes(String(decisions.gameplayMode))) {
    errors.push('Unsupported gameplay mode');
  }
  if (!isPlainRecord(decisions.camera) || !isPlainRecord(decisions.art) || !isPlainRecord(decisions.audiovisual)) {
    errors.push('Camera, art or audiovisual decision is malformed');
  } else {
    const camera = decisions.camera;
    if (!['side_scrolling', 'top_down', 'isometric', 'first_person', 'third_person', 'orthographic_2_5d', 'portrait_bust'].includes(String(camera.preset))) errors.push('Unsupported camera preset');
    if (!['orthographic', 'perspective', 'isometric', 'oblique', 'raycast'].includes(String(camera.projection))) errors.push('Unsupported camera projection');
  }
  if (typeof decisions.targetFps !== 'number' || !Number.isFinite(decisions.targetFps) || decisions.targetFps < 15 || decisions.targetFps > 240) errors.push('Target FPS out of bounds');
  if (!['android', 'ios', 'web', 'desktop', 'console', 'cross_platform'].includes(String(decisions.platform))) errors.push('Unsupported target platform');
  if (typeof decisions.offlineRequired !== 'boolean') errors.push('Offline requirement must be explicit');
  if (typeof decisions.scope !== 'string' || !['prototype', 'vertical_slice', 'full_game'].includes(decisions.scope)) errors.push('Unsupported production scope');

  for (const key of ['playerVerbs', 'coreLoop', 'rulesToDefine', 'acceptanceChecks']) {
    if (!Array.isArray(gameplay[key]) || !(gameplay[key] as unknown[]).every((item) => typeof item === 'string' && item.length <= 500)) {
      errors.push('Gameplay section is malformed: ' + key);
    }
  }
  for (const key of ['textureStrategy', 'imageCompression', 'audioCompression', 'geometryStrategy', 'streamingPolicy']) {
    if (!Array.isArray(optimization[key]) || !(optimization[key] as unknown[]).every((item) => typeof item === 'string' && item.length <= 500)) {
      errors.push('Optimization section is malformed: ' + key);
    }
  }
  if (typeof optimization.parallaxLayers !== 'number' || !Number.isInteger(optimization.parallaxLayers) || optimization.parallaxLayers < 0 || optimization.parallaxLayers > 12) {
    errors.push('Parallax layer count out of bounds');
  }
  if (plan.assets.length < 5 || plan.assets.length > 64) errors.push('Asset plan count is out of bounds');

  const ids = new Set<string>();
  for (const [index, rawAsset] of (value.assets as unknown[]).entries()) {
    if (!isPlainRecord(rawAsset)) {
      errors.push('Asset request is malformed at index ' + index);
      continue;
    }
    const asset = rawAsset as unknown as AdaptiveAssetRequest;
    if (typeof asset.id !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/i.test(asset.id)) {
      errors.push('Asset request id is invalid at index ' + index);
    } else {
      if (ids.has(asset.id)) errors.push('Duplicate asset request id: ' + asset.id);
      ids.add(asset.id);
    }
    if (!['player', 'npc', 'enemy', 'companion', 'boss', 'prop', 'environment', 'hud', 'icon', 'vfx', 'music', 'sfx', 'voice', 'animation'].includes(String(asset.role))) {
      errors.push('Asset request role is invalid at index ' + index);
    }
    if (!['sprite', 'tileset', 'background', 'vector', 'texture', 'model', 'rig', 'animation', 'audio', 'font', 'ui', 'vfx', 'data'].includes(String(asset.kind))) {
      errors.push('Asset request kind is invalid at index ' + index);
    }
    if (typeof asset.description !== 'string' || asset.description.length < 1 || asset.description.length > 1000 ||
        typeof asset.targetSlot !== 'string' || asset.targetSlot.length > 64) errors.push('Asset request description or slot is invalid at index ' + index);
    if (!Array.isArray(asset.searchQueries) || asset.searchQueries.length < 1 || asset.searchQueries.length > 8 ||
        !asset.searchQueries.every((query) => typeof query === 'string' && query.length > 0 && query.length <= 400)) {
      errors.push('Asset request ' + (typeof asset.id === 'string' ? asset.id : index) + ' lacks bounded search queries');
    }
    if (!Array.isArray(asset.acceptedFormats) || asset.acceptedFormats.length < 1 || asset.acceptedFormats.length > 12 ||
        !asset.acceptedFormats.every((format) => typeof format === 'string' && /^[a-z0-9.+-]{1,24}$/i.test(format))) {
      errors.push('Asset request ' + (typeof asset.id === 'string' ? asset.id : index) + ' lacks bounded format constraints');
    }
    if (!Array.isArray(asset.requiredCapabilities) || !Array.isArray(asset.qualityGates) ||
        !asset.qualityGates.every((gate) => typeof gate === 'string' && gate.length <= 500)) {
      errors.push('Asset request capability or quality gates are malformed at index ' + index);
    }
    if (!['procedural', 'image_generation', 'model_generation', 'audio_generation', 'built_in', 'none'].includes(String(asset.generationFallback))) {
      errors.push('Asset request fallback is invalid at index ' + index);
    }
    if (!isPlainRecord(asset.licensing) || asset.licensing.requireKnownLicense !== true ||
        typeof asset.licensing.allowCommercial !== 'boolean' ||
        !(asset.licensing.attributionRequired === null || typeof asset.licensing.attributionRequired === 'boolean')) {
      errors.push('Asset request ' + (typeof asset.id === 'string' ? asset.id : index) + ' must require license provenance');
    }
  }
  if (!Array.isArray(plan.assumptions) || !Array.isArray(plan.unresolvedConflicts) ||
      !plan.assumptions.every((item) => typeof item === 'string') ||
      !plan.unresolvedConflicts.every((item) => typeof item === 'string')) {
    errors.push('Adaptive plan assumptions or conflicts are malformed');
  }
  return errors;
}

export interface AssetSearchCandidate {
  id: string;
  title: string;
  sourceUrl: string;
  downloadUrl: string;
  creator: string;
  licenseId: string;
  attributionText?: string;
  commercialUseAllowed: boolean;
  fileFormat: string;
  declaredBytes?: number;
}

export interface AssetDownloadPayload {
  bytes: Uint8Array;
  mimeType: string;
  filename: string;
}

export interface AssetAcquisitionProvider {
  /** Trusted backend adapter only: enforce host allowlists, DNS/IP checks, redirect revalidation, timeouts and archive safety. */
  id: string;
  search(request: AdaptiveAssetRequest, signal?: AbortSignal): Promise<AssetSearchCandidate[]>;
  download(candidate: AssetSearchCandidate, maxBytes: number, signal?: AbortSignal): Promise<AssetDownloadPayload>;
}

export interface AcquiredAssetCandidate {
  candidate: AssetSearchCandidate;
  providerId: string;
  bytes: Uint8Array;
  mimeType: string;
  filename: string;
  checksum: string;
  state: 'downloaded_pending_inspection';
  warnings: string[];
}

export interface AssetAcquisitionPolicy {
  maxCandidates?: number;
  maxBytesPerAsset?: number;
  allowHttp?: boolean;
  requireCommercialUse?: boolean;
}

function sniffAssetMime(bytes: Uint8Array, _declaredMime: string): string | null {
  const ascii = (start: number, length: number) => String.fromCharCode(...bytes.slice(start, start + length));
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(1, 3) === 'PNG') return 'image/png';
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && bytes[0] === 0xab && bytes[1] === 0x4b && bytes[2] === 0x54 && bytes[3] === 0x58 && bytes[4] === 0x20 && bytes[5] === 0x32 && bytes[6] === 0x30 && bytes[7] === 0xbb) return 'image/ktx2';
  if (bytes.length >= 4 && ascii(0, 4) === 'glTF') return 'model/gltf-binary';
  if (bytes.length >= 4 && ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') return 'audio/wav';
  if (bytes.length >= 3 && ascii(0, 3) === 'ID3') return 'audio/mpeg';
  if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return 'audio/mpeg';
  if (bytes.length >= 4 && bytes[0] === 0xa5 && bytes[1] === 0x1e) return 'application/x-aseprite';
  const head = new TextDecoder().decode(bytes.slice(0, Math.min(bytes.length, 2048))).trimStart();
  if (/^(?:<\?xml[\s\S]*?)?<svg\b/i.test(head)) {
    if (/<script\b|<foreignObject\b|<!DOCTYPE|<!ENTITY|@import|url\s*\(|\bon\w+\s*=|(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/|javascript:|data:|file:)/i.test(head)) return null;
    return 'image/svg+xml';
  }
  if (/^(?:<\?xml[\s\S]*?)?<(?:map|tileset)\b/i.test(head)) return 'application/x-tiled-map';
  if (/^(?:; FBX|Kaydara FBX Binary)/i.test(head)) return 'application/x-fbx';
  if (/^(?:v|vn|vt|f)\s+[-+0-9.]/m.test(head)) return 'model/obj';
  if (/^[\[{]/.test(head)) {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { asset?: { version?: string } };
      return parsed && typeof parsed === 'object' && parsed.asset?.version ? 'model/gltf+json' : 'application/json';
    } catch { return null; }
  }
  return null;
}
const KNOWN_COMMERCIAL_LICENSES = new Set(['CC0-1.0', 'CC-BY-4.0', 'CC-BY-3.0', 'CC-BY-SA-4.0', 'CC-BY-SA-3.0', 'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'OFL-1.1']);

const MIME_TO_FORMATS: Record<string, string[]> = {
  'image/png': ['png'], 'image/webp': ['webp'], 'image/jpeg': ['jpg', 'jpeg'], 'image/ktx2': ['ktx2'], 'image/svg+xml': ['svg'],
  'model/gltf-binary': ['glb'], 'model/gltf+json': ['gltf'], 'model/obj': ['obj'], 'application/x-fbx': ['fbx'], 'application/x-aseprite': ['aseprite'], 'application/x-tiled-map': ['tmx', 'tsx'],
  'audio/ogg': ['ogg', 'opus'], 'audio/wav': ['wav'], 'audio/mpeg': ['mp3'],
  'application/json': ['json'],
};

export async function discoverAndDownloadAssets(
  request: AdaptiveAssetRequest,
  provider: AssetAcquisitionProvider,
  policy: AssetAcquisitionPolicy = {},
  signal?: AbortSignal,
): Promise<{ acquired: AcquiredAssetCandidate[]; rejected: Array<{ candidateId: string; reason: string }> }> {
  const maxCandidates = Math.max(1, Math.min(20, Math.floor(policy.maxCandidates ?? 8)));
  const maxBytes = Math.max(1_024, Math.min(25 * 1024 * 1024, Math.floor(policy.maxBytesPerAsset ?? 12 * 1024 * 1024)));
  const candidates = (await provider.search(request, signal)).slice(0, maxCandidates);
  const acquired: AcquiredAssetCandidate[] = [];
  const rejected: Array<{ candidateId: string; reason: string }> = [];
  for (const candidate of candidates) {
    if (signal?.aborted) throw new Error('Asset acquisition cancelled');
    let source: URL;
    let download: URL;
    try {
      source = new URL(candidate.sourceUrl);
      download = new URL(candidate.downloadUrl);
    } catch {
      rejected.push({ candidateId: candidate.id, reason: 'Invalid source or download URL' });
      continue;
    }
    if ((!policy.allowHttp && (source.protocol !== 'https:' || download.protocol !== 'https:')) ||
        (policy.allowHttp && !['https:', 'http:'].includes(source.protocol)) ||
        (policy.allowHttp && !['https:', 'http:'].includes(download.protocol))) {
      rejected.push({ candidateId: candidate.id, reason: 'Only approved HTTPS sources are accepted by default' });
      continue;
    }
    if (!KNOWN_COMMERCIAL_LICENSES.has(candidate.licenseId) || (policy.requireCommercialUse !== false && !candidate.commercialUseAllowed) || (candidate.licenseId.startsWith('CC-BY') && !candidate.attributionText?.trim())) {
      rejected.push({ candidateId: candidate.id, reason: 'License is missing or does not permit the requested commercial use' });
      continue;
    }
    if (!request.acceptedFormats.includes(candidate.fileFormat.toLowerCase())) {
      rejected.push({ candidateId: candidate.id, reason: 'Candidate format is not accepted by this asset slot' });
      continue;
    }
    if (candidate.declaredBytes !== undefined && (candidate.declaredBytes < 1 || candidate.declaredBytes > maxBytes)) {
      rejected.push({ candidateId: candidate.id, reason: 'Declared download size exceeds policy' });
      continue;
    }
    try {
      const payload = await provider.download(candidate, maxBytes, signal);
      if (!(payload.bytes instanceof Uint8Array) || payload.bytes.byteLength < 1 || payload.bytes.byteLength > maxBytes) {
        rejected.push({ candidateId: candidate.id, reason: 'Downloaded bytes are empty or exceed the size limit' });
        continue;
      }
      const mimeType = sniffAssetMime(payload.bytes, payload.mimeType);
      const formats = mimeType ? MIME_TO_FORMATS[mimeType] || [] : [];
      if (!mimeType || !formats.some(format => request.acceptedFormats.includes(format))) {
        rejected.push({ candidateId: candidate.id, reason: 'File signature or MIME does not match accepted asset formats' });
        continue;
      }
      if (mimeType === 'image/svg+xml') {
        const svg = new TextDecoder().decode(payload.bytes);
        if (/<script\b|<foreignObject\b|<!DOCTYPE|<!ENTITY|@import|url\s*\(|\bon\w+\s*=|(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/|javascript:|data:|file:)/i.test(svg)) {
          rejected.push({ candidateId: candidate.id, reason: 'SVG contains active content or external references' });
          continue;
        }
      }
      const digest = await globalThis.crypto.subtle.digest('SHA-256', new Uint8Array(payload.bytes).buffer);
      const checksum = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      acquired.push({
        candidate, providerId: provider.id, bytes: payload.bytes, mimeType, filename: payload.filename,
        checksum, state: 'downloaded_pending_inspection',
        warnings: ['Downloaded only; run full asset preflight, malware scanning, adaptation and gameplay slot QA before use.'],
      });
    } catch (error) {
      rejected.push({ candidateId: candidate.id, reason: error instanceof Error ? error.message.slice(0, 240) : 'Provider download failed' });
    }
  }
  return { acquired, rejected };
}


const BUILT_IN_ROLE_TERMS: Record<AssetRole, string[]> = {
  player: ['hero', 'character'],
  npc: ['npc', 'villager', 'character'],
  enemy: ['enemy', 'monster'],
  companion: ['companion', 'ally'],
  boss: ['boss', 'enemy'],
  prop: ['prop', 'object', 'item'],
  environment: ['background', 'environment', 'terrain', 'backdrop'],
  hud: ['hud', 'ui'],
  icon: ['icon', 'ui'],
  vfx: ['effect', 'vfx'],
  music: ['music', 'bgm'],
  sfx: ['sfx', 'sound', 'audio'],
  voice: ['voice', 'dialogue'],
  animation: ['animation', 'motion'],
};

export function searchBuiltInAssetsForRequest(request: AdaptiveAssetRequest): AssetReferenceItem[] {
  const category = request.kind === 'audio' ? 'audio' : request.kind === 'model' || request.kind === 'rig' ? '3d' : '2d';
  const formats = request.acceptedFormats.map(value => value.toLowerCase());
  const matches = BUILT_IN_ROLE_TERMS[request.role].flatMap(term => searchAssetReferences(term, category));
  const seen = new Set<string>();
  return matches.filter(item => {
    if (item.slotId !== request.targetSlot || seen.has(item.id)) return false;
    const format = item.formatLabel.toLowerCase().startsWith('glb') ? 'glb' : item.formatLabel.toLowerCase().startsWith('wav') ? 'wav' : item.formatLabel.toLowerCase();
    if (!formats.includes(format)) return false;
    seen.add(item.id);
    return true;
  });
}

export async function applyBuiltInAssetReference(
  request: AdaptiveAssetRequest,
  referenceId: string,
): Promise<Awaited<ReturnType<typeof synthesizeAndApplyReferenceAsset>> | { ok: false; error: string }> {
  const match = searchBuiltInAssetsForRequest(request).find(item => item.id === referenceId);
  if (!match) return { ok: false, error: 'REFERENCE_NOT_COMPATIBLE_WITH_ASSET_REQUEST' };
  return synthesizeAndApplyReferenceAsset(match.id, request.targetSlot as LiveGameplaySlotId);
}
