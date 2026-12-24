import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Download,
  Eraser,
  Film,
  FlipHorizontal2,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Layers,
  LoaderCircle,
  Music,
  Palette,
  Play,
  RefreshCw,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { requestAiGeneratedGame, type AiGameStreamProgress } from '../engine/aiGameClient';
import type { AiGeneratedGamePackage } from '../engine/aiGameGenerator';
import {
  loadSavedAiGames,
  removeAiGameFromLibrary,
  saveAiGameToLibrary,
} from '../engine/aiGameLibrary';
import { ART_STYLES } from '../engine/artStyles';
import { buildAllArtStyleFilterPreviews, synthesizeSceneThumbnailRgba } from '../engine/artStyleFilter';
import { backendFetch, backendFetchOnce } from '../engine/backendConfig';
const AccountAiKeysCard = React.lazy(() => import('./AccountAiKeysCard').then((m) => ({ default: m.AccountAiKeysCard })));
function getLocalKnowledgeStorage(): KnowledgeSnapshotStorage | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
import { base64ToUint8, fnv1a32Text, uint8ToBase64 } from '../engine/runtime/core';
import { createMungilVideoSdk, MUNGIL_VIDEO_MAX_REFERENCE_IMAGES, MUNGIL_VIDEO_MAX_SOURCE_IMAGES_BASE64_CHARS, type MungilVideoRequest, type MungilVideoResolution } from '../engine/mungilVideo';
import type { MungilMusicMode, MungilMusicModel } from '../engine/mungilMusic';
import { OFFLINE_MUSIC_MODEL_ID, synthesizeOfflineMusicWav } from '../engine/offlineMusicSynth';
import { OFFLINE_VIDEO_MODEL_ID, generateOfflineAnimatedVideo } from '../engine/offlineVideoAnimator';
import { generateOfflineGenreGamePackage } from '../engine/offlineGenreGameGenerator';
import { compileGameProductionRequest } from '../engine/gameProductionCompiler';
import { formatApprovedGeneratorMemory, loadLocalAgentKnowledgeBase, recordVerifiedSkillOutcome, saveLocalAgentKnowledgeSnapshot, type KnowledgeSnapshotStorage } from '../engine/knowledgeBase';
import {
  executeProductionPipeline,
  type ProductionPipelineRunReport,
} from '../engine/productionPipelineExecutor';
import {
  compressImageSourceTo16x9UnderBudget,
  GENIE_WORLD_MODEL_ID,
  OFFLINE_WORLD_MODEL_ID,
  PLAYABLE_WORLD_PRESETS,
  startGenie4LiveWorldSession,
  startOfflinePlayableWorldSession,
  toTrainedGenieActionKey,
  type PlayableWorldActionKey,
  type PlayableWorldEngineChoice,
  type PlayableWorldLiveController,
} from '../engine/playableWorld';
import {
  readBoundedImageFileBytes,
  decodeImageBytesToRgba,
  encodeRgbaToPngBytes,
  generateAutoCharacterSpriteSheet,
  removeImageBackgroundRgba,
  segmentImageObjects,
  type AutoCharacterSpriteSheetResult,
  type SegmentedObjectRegion,
} from '../engine/browserMediaDecoder';
import {
  DEFAULT_GENERATION_CONTEXT,
  allocateVariationSalt,
  generateCompleteGameBlueprint,
  inferGenreFromPrompt,
  type SupportedBlueprintGenre,
} from '../engine/generators';
import {
  createForgedImageFromPrompt,
  editForgedImage,
  encodeRgbaToCrispDataUrl,
  nextForgeSalt,
  type ForgedImageAsset,
  type ImageForgeEditOp,
} from '../engine/imageForge';
import {
  LIVE_GAMEPLAY_SLOTS,
  liveAssetBridge,
  type LiveGameplaySlotId,
} from '../engine/liveAssetBridge';
import { compileImageToMungilAsset, type MungilImageAssetRole } from '../engine/mungilImageCompiler';
import { isAssetRegistryAvailable, saveRegisteredAssets } from '../engine/runtime/assetRegistry';
import { triggerBlobDownload } from '../engine/runtime/domUtils';
import { allocateNonRepeatingEntropy } from '../engine/entropy';
import {
  ART_STYLE_TO_ENGINE,
  ALL_ILLUSTRATION_STYLES,
  ENGINE_TO_ART_STYLE,
  ILLUSTRATION_STYLE_LABELS,
  buildTypedImagePrompt,
  generateProceduralIllustrationAsset,
  generateProceduralSceneAsset,
  generateProceduralSpriteAsset,
  generateProceduralTextureAsset,
  isPixelArtStyleId,
  type IllustrationStyleId,
  type ImageAssetKind,
} from '../engine/studioImagePipeline';
import { GeneratedAssetsInspector } from './GeneratedAssetsInspector';
import type { ArtStyle, ArtStyleId, GameBlueprint, GenerationContext } from '../engine/types';
import { validatePromptDirectorPackage, type PromptDirectorPackage } from '../engine/promptDirector';
import type { UniversalStateName } from '../engine/universalMovementSystem';
import { buildPromptPlayableGame } from '../game/promptPlayableFactory';
import type { BowoWorldState } from '../game/bowoSim';
import {
  persistCompiledBundleToAssetRegistry,
  registerCompiledImagePackage,
} from '../engine/unifiedAssetPipeline';

type StudioSection = 'images' | 'music' | 'video' | 'worlds' | 'concept';
type ImageModelChoice = 'local-fast-raster' | 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-3';
type MusicModelChoice = typeof OFFLINE_MUSIC_MODEL_ID | MungilMusicModel;
type VideoEngineChoice = typeof OFFLINE_VIDEO_MODEL_ID | 'gemini-omni-flash';
type VideoContentKind = 'prompt' | 'blog_post' | 'script' | 'product_desc' | 'game_trailer';

const GAME_GENRE_LABELS: Readonly<Record<SupportedBlueprintGenre, string>> = Object.freeze({
  fighting: 'Fighting 1v1',
  racing: 'Racing Circuit',
  arcade_shooter: 'Arcade Shooter',
  puzzle: 'Match-3 Puzzle',
  platformer: 'Platformer',
  action_rpg: 'Action RPG',
  rhythm: 'Rhythm Beat',
  tower_defense: 'Tower Defense',
  stealth: 'Stealth Action',
  tactical_isometric: 'Tactical Grid',
  '3d_action_arena': 'Action Arena',
});

const GAME_GENRE_OPTIONS: ReadonlyArray<{ id: SupportedBlueprintGenre; label: string }> = [
  { id: 'action_rpg', label: GAME_GENRE_LABELS.action_rpg },
  { id: 'platformer', label: GAME_GENRE_LABELS.platformer },
  { id: 'fighting', label: GAME_GENRE_LABELS.fighting },
  { id: 'racing', label: GAME_GENRE_LABELS.racing },
  { id: 'arcade_shooter', label: GAME_GENRE_LABELS.arcade_shooter },
  { id: 'puzzle', label: GAME_GENRE_LABELS.puzzle },
  { id: 'rhythm', label: GAME_GENRE_LABELS.rhythm },
  { id: 'tower_defense', label: GAME_GENRE_LABELS.tower_defense },
  { id: 'stealth', label: GAME_GENRE_LABELS.stealth },
  { id: 'tactical_isometric', label: GAME_GENRE_LABELS.tactical_isometric },
];

const CAMERA_OPTIONS = [
  { label: 'Modular 8K Digital', value: 'modular 8K digital cinema camera' },
  { label: 'Full-Frame Cine Digital', value: 'full-frame digital cinema camera' },
  { label: 'Grand Format 70mm Film', value: 'grand format 70mm film camera' },
  { label: 'Studio Digital S35', value: 'Super 35 studio digital camera' },
  { label: 'Classic 16mm Film', value: 'classic 16mm film camera' },
  { label: 'Premium Large Format', value: 'premium large-format digital cinema camera' },
] as const;
const LENS_OPTIONS = [
  { label: 'Creative Tilt', value: 'creative tilt lens effect' },
  { label: 'Compact Anamorphic', value: 'compact anamorphic lens' },
  { label: 'Extreme Macro', value: 'extreme macro lens' },
  { label: '70s Cinema Prime', value: '1970s cinema prime lens' },
  { label: 'Classic Anamorphic', value: 'classic anamorphic lens' },
  { label: 'Premium Modern Prime', value: 'premium modern prime lens' },
  { label: 'Warm Cinema Prime', value: 'warm-toned cinema prime lens' },
  { label: 'Swirl Bokeh Portrait', value: 'swirl bokeh portrait lens' },
  { label: 'Vintage Prime', value: 'vintage prime lens' },
  { label: 'Halation Diffusion', value: 'halation diffusion filter' },
  { label: 'Clinical Sharp Prime', value: 'ultra-sharp clinical prime lens' },
] as const;
const FOCAL_LENGTH_OPTIONS = [8, 14, 24, 35, 50, 85] as const;
const APERTURE_OPTIONS = ['f/1.4', 'f/4', 'f/11'] as const;
const IMAGE_REFERENCE_MAX_COUNT = 3;
const IMAGE_REFERENCE_MAX_TOTAL_BASE64_CHARS = 3_200_000;

interface AttachedMediaImage {
  dataUrl: string;
  base64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  label: string;
  width: number;
  height: number;
  rgba?: Uint8ClampedArray;
}

interface GeneratedMusicState {
  id: string;
  model: MusicModelChoice;
  mode: MungilMusicMode;
  mimeType: string;
  audioDataUrl: string;
  byteLength: number;
  lyrics: string;
  prompt: string;
  savedToSlot: LiveGameplaySlotId | null;
}

interface ActiveRasterState {
  id: string;
  label: string;
  prompt: string;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  dataUrl: string;
  sourceLabel: string;
  kind?: ImageAssetKind;
  renderingMode?: 'continuous' | 'pixel-grid';
  forgedAsset?: ForgedImageAsset;
}

interface GeneratedVideoState {
  id: string;
  model: VideoEngineChoice;
  mimeType: string;
  dataUrl: string | null;
  videoUri: string;
  byteLength: number;
  aspectRatio: '16:9' | '9:16';
  duration: string;
  resolution: MungilVideoResolution;
  contentKind: VideoContentKind;
  notes: string;
  savedToRegistry: boolean;
}

interface UnifiedMediaStudioProps {
  activeStyleId: ArtStyleId;
  preferredDimension: '2D' | '2.5D' | '3D';
  initialConceptSeed?: { id: number; prompt: string; dimension: '2D' | '2.5D' | '3D' } | null;
  onApplyBlueprint: (blueprint: GameBlueprint, playableWorld?: BowoWorldState) => void;
  onLaunchAiGame?: (game: AiGeneratedGamePackage) => void;
  onAssetApplied?: (slotId: LiveGameplaySlotId) => void;
  onSelectStyle?: (styleId: ArtStyleId) => void;
}

const SPRITE_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  prompt: string;
  slot: LiveGameplaySlotId;
  role: MungilImageAssetRole;
  aspect: '1:1' | '16:9' | '4:3';
  transparent: boolean;
}> = [
  {
    id: 'hero',
    label: 'Hero Sprite',
    prompt: 'Lantern guardian girl warrior with crimson cloak and glowing brass lantern, crisp game sprite',
    slot: '2d_hero',
    role: 'character',
    aspect: '1:1',
    transparent: true,
  },
  {
    id: 'enemy',
    label: 'Boss Monster',
    prompt: 'Obsidian stone sentinel golem with amber rune core, side-view game enemy',
    slot: '2d_enemy',
    role: 'npc',
    aspect: '1:1',
    transparent: true,
  },
  {
    id: 'companion',
    label: 'Spirit Companion',
    prompt: 'Friendly glowing lantern fox spirit companion hovering gently, game ally sprite',
    slot: '2d_companion',
    role: 'npc',
    aspect: '1:1',
    transparent: true,
  },
  {
    id: 'hud',
    label: 'HUD Relic',
    prompt: 'Golden sunshard medallion game HUD icon, centered clean silhouette',
    slot: 'ui_hud',
    role: 'hud',
    aspect: '1:1',
    transparent: true,
  },
];

const SCENE_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  prompt: string;
  slot: LiveGameplaySlotId;
  role: MungilImageAssetRole;
  aspect: '1:1' | '16:9' | '4:3';
  transparent: boolean;
}> = [
  {
    id: 'bamboo_sunset',
    label: 'Bamboo Valley',
    prompt: 'Misty emerald bamboo valley and ancient stone torii gate at golden sunset, layered game backdrop',
    slot: '2d_backdrop',
    role: 'background',
    aspect: '16:9',
    transparent: false,
  },
  {
    id: 'mountain_sanctum',
    label: 'Mountain Shrine',
    prompt: 'Floating mountain sanctuary with cascading waterfall and glowing lanterns, atmospheric dusk',
    slot: '2d_backdrop',
    role: 'background',
    aspect: '16:9',
    transparent: false,
  },
  {
    id: 'coastal_ruins',
    label: 'Coastal Ruins',
    prompt: 'Sunlit tropical coastal shore with ancient mossy temple arches and sparkling turquoise sea',
    slot: '2d_backdrop',
    role: 'background',
    aspect: '16:9',
    transparent: false,
  },
  {
    id: 'forest_night',
    label: 'Moonlit Forest',
    prompt: 'Enchanted deep forest clearing with fireflies, silver moonlight, and towering stone monoliths',
    slot: '2d_backdrop',
    role: 'background',
    aspect: '16:9',
    transparent: false,
  },
  {
    id: 'tile_floor',
    label: 'Ground Texture',
    prompt: 'Seamless mossy cobblestone sanctum floor texture, rich natural lighting and fine stone detail',
    slot: '3d_texture',
    role: 'tile',
    aspect: '1:1',
    transparent: false,
  },
];

const ILLUSTRATION_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  prompt: string;
  slot: LiveGameplaySlotId;
  role: MungilImageAssetRole;
  aspect: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  transparent: boolean;
}> = [
  {
    id: 'ill_volcano',
    label: 'Volcano Oil',
    prompt: 'Dramatic erupting volcano caldera at crimson sunset, thick oil impasto brush texture, glowing lava rivers',
    slot: '2d_backdrop',
    role: 'background',
    aspect: '16:9',
    transparent: false,
  },
  {
    id: 'ill_dragon',
    label: 'Dragon Sumi-e',
    prompt: 'Celestial azure dragon coiling through misty peaks, expressive sumi-e ink wash and vermilion seal accent',
    slot: '2d_backdrop',
    role: 'background',
    aspect: '16:9',
    transparent: false,
  },
  {
    id: 'ill_racer',
    label: 'Cyber Vehicle',
    prompt: 'Sleek futuristic hover racer speeding across rainy neon cyberpunk highway, dramatic lens glow',
    slot: '2d_backdrop',
    role: 'background',
    aspect: '16:9',
    transparent: false,
  },
  {
    id: 'ill_pagoda',
    label: 'Pagoda Watercolor',
    prompt: 'Ancient wooden pagoda sanctuary nestled in misty emerald forest mountains, soft wet watercolor washes',
    slot: '2d_backdrop',
    role: 'background',
    aspect: '16:9',
    transparent: false,
  },
  {
    id: 'ill_blade',
    label: 'Relic Sword',
    prompt: 'Ornate golden phoenix greatsword floating inside radiant stained glass cathedral halo',
    slot: 'ui_hud',
    role: 'hud',
    aspect: '1:1',
    transparent: false,
  },
  {
    id: 'ill_cosmic',
    label: 'Cosmic Synthwave',
    prompt: 'Vibrant cosmic nebula horizon over retro synthwave wireframe mountains and reflective ocean',
    slot: '2d_backdrop',
    role: 'background',
    aspect: '16:9',
    transparent: false,
  },
];

const IMAGE_PRESETS = [...SPRITE_PRESETS, ...SCENE_PRESETS, ...ILLUSTRATION_PRESETS];

const VIDEO_KINDS: ReadonlyArray<{ id: VideoContentKind; label: string; placeholder: string; sample: string }> = [
  {
    id: 'prompt',
    label: 'Prompt',
    placeholder: 'Describe a scene, mood, camera move, and lighting...',
    sample: 'A lone lantern guardian leaps across misty bamboo rooftops at twilight, trailing warm amber sparks while the camera tracks smoothly.',
  },
  {
    id: 'blog_post',
    label: 'Blog Post',
    placeholder: 'Paste a blog post or devlog article to turn into a visual clip...',
    sample: 'How we built a 60fps mobile terrain shader for entry-level Android phones: blending wind-swept grass tufts, sunlit cobblestone plazas, and reflective river water under strict 35 draw-call budgets.',
  },
  {
    id: 'script',
    label: 'Script',
    placeholder: 'Paste screenplay beats or dialogue lines...',
    sample: 'EXT. SANCTUM COURTYARD - DUSK\nBOWO raises the brass lantern. Shadows peel back from the mossy pillars as golden motes swirl skyward.\nCLOSE ON: The ancient gate unlocks.',
  },
  {
    id: 'product_desc',
    label: 'Product',
    placeholder: 'Paste a product or feature description...',
    sample: 'MungilEngine V7 Studio: instant sprite animation, clean background removal, procedural 3D worlds, and lightweight mobile gameplay in one compact web app.',
  },
  {
    id: 'game_trailer',
    label: 'Trailer',
    placeholder: 'Describe key gameplay highlights for a short teaser...',
    sample: 'Fast-paced 2.5D action-RPG combat, agile dash parries, glowing shard pickups, and sunlit exploration across mystical archipelago ruins.',
  },
];

const MUSIC_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  mode: MungilMusicMode;
  prompt: string;
}> = [
  {
    id: 'sanctum',
    label: 'Sanctum BGM',
    mode: 'bgm',
    prompt: 'Loopable acoustic bamboo flute, warm marimba, and soft moss-garden percussion at 96 BPM',
  },
  {
    id: 'boss',
    label: 'Boss Battle',
    mode: 'soundtrack',
    prompt: 'High-energy taiko drums, heroic shamisen plucks, and driving synth bass at 138 BPM',
  },
  {
    id: 'victory',
    label: 'Victory Jingle',
    mode: 'jingle',
    prompt: 'Bright triumphant brass and crystal chime victory fanfare stinger in D major',
  },
  {
    id: 'ambient',
    label: 'Island Ambient',
    mode: 'ambient',
    prompt: 'Calm misty archipelago ocean waves, soft kalimba, and floating harmonic pads',
  },
];

const VIDEO_IMAGE_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  kind: VideoContentKind;
  prompt: string;
}> = [
  {
    id: 'product_ad',
    label: 'Product Ad',
    kind: 'product_desc',
    prompt: 'Dynamic studio product commercial: smooth turntable camera orbit around this featured product, crisp rim lighting, and floating golden dust motes.',
  },
  {
    id: 'living_portrait',
    label: 'Living Portrait',
    kind: 'prompt',
    prompt: 'Bring this character portrait to life with natural breathing, gentle cloak and hair sway, subtle lantern reflections, and a slow cinematic push-in.',
  },
];

const ART_STYLE_LIST: ReadonlyArray<{ id: ArtStyle; label: string }> = Object.entries(ART_STYLE_TO_ENGINE).map(
  ([id, engineStyleId]) => ({
    id: id as ArtStyle,
    label: ART_STYLES[engineStyleId].label,
  }),
);

const SCENE_SLOT_CHOICES = LIVE_GAMEPLAY_SLOTS.filter((s) => s.id === '2d_backdrop' || s.id === '3d_texture');
const SPRITE_SLOT_CHOICES = LIVE_GAMEPLAY_SLOTS.filter(
  (s) => s.id === '2d_hero' || s.id === '2d_enemy' || s.id === '2d_companion' || s.id === 'ui_hud' || s.id === 'vfx_effect'
);

const ANIM_STATE_LABELS: Partial<Record<UniversalStateName, string>> = {
  idle: 'Idle',
  walk: 'Walk',
  run: 'Run',
  jump_start: 'Jump',
  dodge_roll: 'Dodge',
  attack_light_1: 'Attack',
  stagger_hit: 'Hit',
  death: 'KO',
};

function extensionForMime(mimeType: string, fallback: 'wav' | 'mp3' | 'webm' | 'mp4'): string {
  const clean = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (clean === 'audio/wav' || clean === 'audio/wave' || clean === 'audio/x-wav') return 'wav';
  if (clean === 'audio/ogg') return 'ogg';
  if (clean === 'audio/webm' || clean === 'video/webm') return 'webm';
  if (clean === 'audio/mpeg' || clean === 'audio/mp3') return 'mp3';
  if (clean === 'video/mp4') return 'mp4';
  return fallback;
}

function slotToRole(slot: LiveGameplaySlotId): MungilImageAssetRole {
  if (slot === '2d_hero') return 'character';
  if (slot === '2d_enemy' || slot === '2d_companion') return 'npc';
  if (slot === '2d_backdrop') return 'background';
  if (slot === '3d_texture') return 'tile';
  if (slot === 'ui_hud') return 'hud';
  return 'sprite';
}

export const UnifiedMediaStudio: React.FC<UnifiedMediaStudioProps> = ({
  activeStyleId,
  preferredDimension,
  initialConceptSeed = null,
  onApplyBlueprint,
  onLaunchAiGame,
  onAssetApplied,
  onSelectStyle,
}) => {
  const [section, setSection] = useState<StudioSection>('concept');
  const [freeOnlyMode, setFreeOnlyMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('mungil-studio-free-only');
      return saved === 'false' ? false : true;
    } catch {
      return true;
    }
  });
  const [vaultExpandTrigger, setVaultExpandTrigger] = useState(0);
  const [accountVaultRequested, setAccountVaultRequested] = useState(false);
  const [carouselSource, setCarouselSource] = useState<'scene' | 'raster'>('scene');
  const carouselRef = useRef<HTMLDivElement | null>(null);

  // --- Image Studio State (strictly separated Illustration vs Scene vs Sprite generators) ---
  const [imageKind, setImageKind] = useState<ImageAssetKind>('illustration');
  const [illustrationStyle, setIllustrationStyle] = useState<'auto' | IllustrationStyleId>('auto');
  const [wildMode, setWildMode] = useState(true);
  const [imagePrompt, setImagePrompt] = useState(ILLUSTRATION_PRESETS[0]!.prompt);
  const [imageModel, setImageModel] = useState<ImageModelChoice>('local-fast-raster');
  const [imageReferenceImages, setImageReferenceImages] = useState<AttachedMediaImage[]>([]);
  const imageReferenceUploadRef = useRef<HTMLInputElement | null>(null);
  const [camera, setCamera] = useState<string>(CAMERA_OPTIONS[1].value);
  const [lens, setLens] = useState<string>(LENS_OPTIONS[4].value);
  const [focalLengthMm, setFocalLengthMm] = useState<number>(35);
  const [aperture, setAperture] = useState<string>('f/1.4');
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9' | '9:16' | '4:3' | '3:4'>(ILLUSTRATION_PRESETS[0]!.aspect);
  const [geminiSize, setGeminiSize] = useState<'512' | '1K' | '2K' | '4K'>('1K');
  const [localSize, setLocalSize] = useState<64 | 128 | 256>(256);
  const [transparentBg, setTransparentBg] = useState(ILLUSTRATION_PRESETS[0]!.transparent);
  const [targetSlot, setTargetSlot] = useState<LiveGameplaySlotId>(ILLUSTRATION_PRESETS[0]!.slot);
  const [seed, setSeed] = useState(() => allocateNonRepeatingEntropy('image-seed'));
  const [salt, setSalt] = useState(() => nextForgeSalt());
  const [imageBusy, setImageBusy] = useState(false);
  const [imageNotice, setImageNotice] = useState<{ tone: 'info' | 'ok' | 'err'; text: string } | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [activeRaster, setActiveRaster] = useState<ActiveRasterState>(() => {
    const initial = generateProceduralIllustrationAsset({
      prompt: ILLUSTRATION_PRESETS[0]!.prompt,
      styleId: activeStyleId,
      seed,
      salt,
      aspectRatio: ILLUSTRATION_PRESETS[0]!.aspect,
    });
    return {
      id: initial.id,
      label: initial.variationDirection || ILLUSTRATION_PRESETS[0]!.label,
      prompt: initial.prompt,
      width: initial.width,
      height: initial.height,
      rgba: initial.rgba,
      dataUrl: initial.dataUrl,
      sourceLabel: initial.sourceLabel,
      kind: 'illustration',
      renderingMode: initial.renderingMode,
    };
  });

  const [segments, setSegments] = useState<SegmentedObjectRegion[]>([]);
  const [segmentPreviewUrls, setSegmentPreviewUrls] = useState<Record<string, string>>({});
  const [autoSheet, setAutoSheet] = useState<AutoCharacterSpriteSheetResult | null>(null);
  const [activeAnimState, setActiveAnimState] = useState<UniversalStateName>('idle');
  const animCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // --- Music Studio State (Offline-First Synth + Lyria Online) ---
  const [musicPrompt, setMusicPrompt] = useState(MUSIC_PRESETS[0]!.prompt);
  const [musicModel, setMusicModel] = useState<MusicModelChoice>(OFFLINE_MUSIC_MODEL_ID);
  const [musicMode, setMusicMode] = useState<MungilMusicMode>('bgm');
  const [musicRefImage, setMusicRefImage] = useState<AttachedMediaImage | null>(null);
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [musicNotice, setMusicNotice] = useState<string | null>(null);
  const [generatedMusic, setGeneratedMusic] = useState<GeneratedMusicState | null>(null);
  const musicUploadInputRef = useRef<HTMLInputElement | null>(null);

  // --- Video Studio State (Offline-First Animator + Gemini Omni Flash Online) ---
  const [videoEngine, setVideoEngine] = useState<VideoEngineChoice>(OFFLINE_VIDEO_MODEL_ID);
  const [videoKind, setVideoKind] = useState<VideoContentKind>('prompt');
  const [videoText, setVideoText] = useState(VIDEO_KINDS[0]!.sample);
  const [videoAspect, setVideoAspect] = useState<'16:9' | '9:16'>('16:9');
  const [videoDuration, setVideoDuration] = useState<3 | 5 | 8 | 12 | 15>(5);
  const [videoResolution, setVideoResolution] = useState<MungilVideoResolution>('360p');
  const [videoProgressPct, setVideoProgressPct] = useState<number>(0);
  const videoSdk = useMemo(() => createMungilVideoSdk({
    fetcher: (input, init) => typeof input === 'string'
      ? backendFetchOnce(input, init, { timeoutMs: 25_000 })
      : fetch(input, init),
    downloader: (route, init) => backendFetchOnce(route, init, { timeoutMs: 120_000 }),
  }), []);
  const [videoSourceImage, setVideoSourceImage] = useState<AttachedMediaImage | null>(null);
  const [videoEndImage, setVideoEndImage] = useState<AttachedMediaImage | null>(null);
  const [videoReferenceImages, setVideoReferenceImages] = useState<AttachedMediaImage[]>([]);
  const videoUploadInputRef = useRef<HTMLInputElement | null>(null);
  const videoEndUploadInputRef = useRef<HTMLInputElement | null>(null);
  const videoReferenceUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const videoAbortRef = useRef<AbortController | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [generatedVideo, setGeneratedVideo] = useState<GeneratedVideoState | null>(null);
  const [videoObjectUrl, setVideoObjectUrl] = useState<string>('');

  useEffect(() => () => { videoAbortRef.current?.abort(); }, []);

  useEffect(() => {
    const uri = !generatedVideo?.dataUrl ? generatedVideo?.videoUri : '';
    if (!uri) {
      setVideoObjectUrl('');
      return;
    }
    const controller = new AbortController();
    let activeObjectUrl = '';
    void videoSdk
      .download(uri, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        activeObjectUrl = URL.createObjectURL(blob);
        setVideoObjectUrl(activeObjectUrl);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setVideoObjectUrl('');
        setVideoError(err instanceof Error ? err.message : 'Unable to stream video preview.');
      });
    return () => {
      controller.abort();
      if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    };
  }, [generatedVideo?.dataUrl, generatedVideo?.videoUri, videoSdk]);

  // --- Playable Worlds State (Offline Interactive World + Online Genie 4 WebRTC) ---
  const [worldEngine, setWorldEngine] = useState<PlayableWorldEngineChoice>(OFFLINE_WORLD_MODEL_ID);
  const [worldPrompt, setWorldPrompt] = useState(PLAYABLE_WORLD_PRESETS[0]!.prompt);
  const [worldSteerText, setWorldSteerText] = useState('');
  const [worldRefImage, setWorldRefImage] = useState<{
    dataUrl: string;
    base64: string;
    mimeType: 'image/jpeg';
    label: string;
    byteLength: number;
  } | null>(null);
  const worldUploadInputRef = useRef<HTMLInputElement | null>(null);
  const worldCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldVideoRef = useRef<HTMLVideoElement | null>(null);
  const worldControllerRef = useRef<PlayableWorldLiveController | null>(null);
  const [worldBusy, setWorldBusy] = useState(false);
  const [worldActive, setWorldActive] = useState(false);
  const [worldMuted, setWorldMuted] = useState(false);
  const [worldStatus, setWorldStatus] = useState<string>('Ready to create an interactive playable world from text or photo.');
  const [worldError, setWorldError] = useState<string | null>(null);
  const [worldTelemetry, setWorldTelemetry] = useState<{
    elapsedSec: number;
    distanceWalked: number;
    biome: string;
    lastImpulse: string;
  }>({ elapsedSec: 0, distanceWalked: 0, biome: 'forest', lastImpulse: '' });

  // Clean up any active Playable World WebRTC/Audio session on unmount or leaving Worlds tab
  useEffect(() => {
    if (section !== 'worlds' && worldControllerRef.current) {
      const ctrl = worldControllerRef.current;
      worldControllerRef.current = null;
      setWorldActive(false);
      void ctrl.complete();
    }
  }, [section]);

  useEffect(() => () => {
    const ctrl = worldControllerRef.current;
    worldControllerRef.current = null;
    if (ctrl) void ctrl.complete();
  }, []);

  // Keyboard W/A/S/D + Arrow steering while a Playable World session is live
  useEffect(() => {
    if (!worldActive || section !== 'worlds') return;
    const heldKeys = new Set<PlayableWorldActionKey>();

    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || isEditableTarget(e.target)) return;
      const action = toTrainedGenieActionKey(e.code || e.key);
      if (!action) return;
      if (e.code.startsWith('Arrow')) e.preventDefault();
      heldKeys.add(action);
      worldControllerRef.current?.sendAction(action, 'key_down');
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const action = toTrainedGenieActionKey(e.code || e.key);
      if (!action || !heldKeys.has(action)) return;
      heldKeys.delete(action);
      worldControllerRef.current?.sendAction(action, 'key_up');
    };

    const releaseAll = () => {
      for (const action of heldKeys) {
        worldControllerRef.current?.sendAction(action, 'key_up');
      }
      heldKeys.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAll);
    return () => {
      releaseAll();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAll);
    };
  }, [worldActive, section]);

  // --- Game Concept Studio State ---
  const [conceptPrompt, setConceptPrompt] = useState('Lantern Guardian defending misty bamboo sanctum');
  const [conceptGenre, setConceptGenre] = useState<'auto' | SupportedBlueprintGenre>('auto');
  const [conceptStyle, setConceptStyle] = useState<ArtStyle>(() => ENGINE_TO_ART_STYLE[activeStyleId] ?? 'anime_cel');
  const [conceptDim, setConceptDim] = useState<'2D' | '2.5D' | '3D'>(preferredDimension);
  const [conceptSeed, setConceptSeed] = useState(() => allocateNonRepeatingEntropy('concept-seed'));
  const [conceptSalt, setConceptSalt] = useState(() => allocateVariationSalt());
  const [conceptBusy, setConceptBusy] = useState(false);
  const [conceptFeedback, setConceptFeedback] = useState('');
  const [gameGenEngine, setGameGenEngine] = useState<'ai_custom' | 'offline_genre' | 'classic_engine'>('ai_custom');
  const [aiGenProgress, setAiGenProgress] = useState<AiGameStreamProgress | null>(null);
  const [aiGenError, setAiGenError] = useState<string | null>(null);
  const [savedAiGames, setSavedAiGames] = useState<AiGeneratedGamePackage[]>(() => loadSavedAiGames());
  const aiGenAbortRef = useRef<AbortController | null>(null);
  const [autoGenerateAssetsSignal, setAutoGenerateAssetsSignal] = useState(0);
  const lastRenderedStyleRef = useRef<ArtStyleId>(activeStyleId);

  const detectedGenre = useMemo(() => inferGenreFromPrompt(conceptPrompt), [conceptPrompt]);
  const effectiveGenre: SupportedBlueprintGenre = conceptGenre === 'auto' ? detectedGenre : conceptGenre;

  useEffect(() => {
    return () => {
      aiGenAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setConceptStyle(ENGINE_TO_ART_STYLE[activeStyleId] ?? 'anime_cel');
  }, [activeStyleId]);

  useEffect(() => {
    if (!initialConceptSeed) return;
    setSection('concept');
    setConceptPrompt(initialConceptSeed.prompt);
    setConceptDim(initialConceptSeed.dimension);
    setConceptFeedback('Prompt loaded from Explore — click Generate to build and play.');
  }, [initialConceptSeed?.id]);

  const contextForStyle = useMemo<GenerationContext>(
    () => ({
      ...DEFAULT_GENERATION_CONTEXT,
      ArtStyle: ENGINE_TO_ART_STYLE[activeStyleId] ?? 'anime_cel',
      DimensionMode: preferredDimension,
    }),
    [activeStyleId, preferredDimension]
  );

  const styleFilterPreviews = useMemo(() => {
    const source = carouselSource === 'raster'
      ? { width: activeRaster.width, height: activeRaster.height, rgba: activeRaster.rgba }
      : synthesizeSceneThumbnailRgba(activeStyleId, 72, 54);
    return buildAllArtStyleFilterPreviews({
      width: source.width,
      height: source.height,
      rgba: source.rgba,
      previewWidth: 72,
      previewHeight: 54,
    });
  }, [carouselSource, activeStyleId, activeRaster.width, activeRaster.height, activeRaster.rgba]);

  const scrollCarouselBy = (deltaPx: number) => {
    carouselRef.current?.scrollBy({ left: deltaPx, behavior: 'smooth' });
  };

  const renderLocalAssetForKind = (
    kind: ImageAssetKind,
    promptText: string,
    styleId: ArtStyleId,
    nextSalt: number,
    aspect: '1:1' | '16:9' | '9:16' | '4:3' | '3:4' = aspectRatio,
    labelOverride?: string,
    slotOverride: LiveGameplaySlotId = targetSlot,
    transparentOverride: boolean = transparentBg,
    seedOverride: number = seed,
    illustrationStyleOverride: 'auto' | IllustrationStyleId = illustrationStyle,
  ) => {
    if (kind === 'illustration') {
      const art = generateProceduralIllustrationAsset({
        prompt: promptText,
        styleId,
        illustrationStyle: illustrationStyleOverride === 'auto' ? undefined : illustrationStyleOverride,
        seed: seedOverride,
        salt: nextSalt,
        aspectRatio: aspect,
      });
      setRasterAndResetDerived({
        id: art.id,
        label: labelOverride || art.variationDirection,
        prompt: promptText,
        width: art.width,
        height: art.height,
        rgba: art.rgba,
        dataUrl: art.dataUrl,
        sourceLabel: art.sourceLabel,
        kind: 'illustration',
        renderingMode: art.renderingMode,
      });
      return art;
    }
    if (kind === 'scene' && slotOverride === '3d_texture') {
      const tex = generateProceduralTextureAsset({
        prompt: promptText,
        styleId,
        seed: seedOverride,
        salt: nextSalt,
        size: isPixelArtStyleId(styleId) ? 64 : 256,
      });
      setRasterAndResetDerived({
        id: tex.id,
        label: labelOverride || 'Ground Surface Texture',
        prompt: promptText,
        width: tex.width,
        height: tex.height,
        rgba: tex.rgba,
        dataUrl: tex.dataUrl,
        sourceLabel: tex.sourceLabel,
        kind: 'scene',
        renderingMode: tex.renderingMode,
      });
      return tex;
    }
    if (kind === 'scene') {
      const scene = generateProceduralSceneAsset({
        prompt: promptText,
        styleId,
        seed: seedOverride,
        salt: nextSalt,
        aspectRatio: aspect,
      });
      setRasterAndResetDerived({
        id: scene.id,
        label: labelOverride || 'Scene Backdrop',
        prompt: promptText,
        width: scene.width,
        height: scene.height,
        rgba: scene.rgba,
        dataUrl: scene.dataUrl,
        sourceLabel: scene.sourceLabel,
        kind: 'scene',
        renderingMode: scene.renderingMode,
      });
      return scene;
    }
    const sprite = generateProceduralSpriteAsset({
      prompt: promptText,
      styleId,
      seed: seedOverride,
      salt: nextSalt,
      size: localSize,
      transparentBackground: transparentOverride,
    });
    setRasterAndResetDerived({
      id: sprite.id,
      label: labelOverride || sprite.forgedAsset.variantSignature || 'Sprite Asset',
      prompt: promptText,
      width: sprite.width,
      height: sprite.height,
      rgba: sprite.rgba,
      dataUrl: sprite.dataUrl,
      sourceLabel: sprite.sourceLabel,
      kind: 'sprite',
      renderingMode: sprite.renderingMode,
      forgedAsset: sprite.forgedAsset,
    });
    return sprite;
  };

  const handleSwitchImageKind = (nextKind: ImageAssetKind, slotOverride?: LiveGameplaySlotId) => {
    setImageKind(nextKind);
    setCarouselSource(nextKind === 'sprite' ? 'raster' : 'scene');
    const preset = nextKind === 'illustration'
      ? ILLUSTRATION_PRESETS[0]!
      : nextKind === 'scene'
        ? SCENE_PRESETS[0]!
        : SPRITE_PRESETS[0]!;
    const nextSlot = slotOverride ?? preset.slot;
    const nextAspect = nextKind === 'sprite' ? '1:1' : (nextSlot === '3d_texture' ? '1:1' : '16:9');
    const nextTransparent = nextKind === 'sprite';
    setTargetSlot(nextSlot);
    setAspectRatio(nextAspect);
    setTransparentBg(nextTransparent);
    setImagePrompt(preset.prompt);
    const nextSeed = wildMode ? allocateNonRepeatingEntropy('image-seed') : seed;
    const nextSalt = wildMode ? nextForgeSalt() : salt;
    setSeed(nextSeed);
    setSalt(nextSalt);
    const kindLabel = nextKind === 'illustration' ? 'Illustration Studio' : nextKind === 'scene' ? 'Scene Generator' : 'Sprite Generator';
    if (imageModel === 'local-fast-raster') {
      const rendered = renderLocalAssetForKind(nextKind, preset.prompt, activeStyleId, nextSalt, nextAspect, preset.label, nextSlot, nextTransparent, nextSeed);
      setImageNotice({
        tone: 'ok',
        text: `Switched to ${kindLabel} (${rendered.width}x${rendered.height} · ${rendered.renderingMode}).`,
      });
    } else {
      setImageNotice({
        tone: 'info',
        text: `Switched to ${kindLabel}. Ready to generate with Gemini.`,
      });
    }
  };

  const handleSelectStyleFilter = (styleId: ArtStyleId, label: string) => {
    lastRenderedStyleRef.current = styleId;
    onSelectStyle?.(styleId);
    setConceptStyle(ENGINE_TO_ART_STYLE[styleId] ?? 'anime_cel');
    // Reset explicit illustration medium override so clicking any style filter switches output immediately.
    setIllustrationStyle('auto');
    if (section === 'images' && imageModel === 'local-fast-raster') {
      const nextSeed = wildMode ? allocateNonRepeatingEntropy('image-seed') : seed;
      const nextSalt = nextForgeSalt();
      setSeed(nextSeed);
      setSalt(nextSalt);
      const rendered = renderLocalAssetForKind(imageKind, imagePrompt, styleId, nextSalt, aspectRatio, undefined, targetSlot, transparentBg, nextSeed, 'auto');
      setImageNotice({
        tone: 'ok',
        text: `Style: ${label} · ${rendered.renderingMode === 'pixel-grid' ? 'pixel-grid' : 'smooth continuous'} (${rendered.width}x${rendered.height})`,
      });
      return;
    }
    setImageNotice({ tone: 'ok', text: `Style: ${label}` });
  };

  useEffect(() => {
    if (lastRenderedStyleRef.current === activeStyleId) return;
    lastRenderedStyleRef.current = activeStyleId;
    if (imageModel !== 'local-fast-raster') return;
    const isLocalSource =
      activeRaster.sourceLabel.startsWith('Sprite Forge') ||
      activeRaster.sourceLabel.startsWith('Scene Compositor') ||
      activeRaster.sourceLabel.startsWith('Illustration Studio') ||
      activeRaster.sourceLabel.startsWith('Tileable Surface') ||
      activeRaster.sourceLabel.startsWith('PBR Ground Surface');
    if (!isLocalSource) return;
    const nextSalt = nextForgeSalt();
    setSalt(nextSalt);
    setIllustrationStyle('auto');
    renderLocalAssetForKind(imageKind, imagePrompt, activeStyleId, nextSalt, aspectRatio, undefined, targetSlot, transparentBg, seed, 'auto');
  }, [activeStyleId]);

  // Animate Auto-Character Sprite Sheet preview cleanly at ~8fps without React state churn
  useEffect(() => {
    if (!autoSheet) return;
    const canvas = animCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const clip = autoSheet.clips.find((c) => c.state === activeAnimState) ?? autoSheet.clips[0];
    if (!clip) return;

    const fw = autoSheet.frameWidth;
    const fh = autoSheet.frameHeight;
    canvas.width = fw;
    canvas.height = fh;
    const sheetWidth = autoSheet.width;
    const sheetRgba = autoSheet.rgba;
    const frameBuf = new Uint8ClampedArray(fw * fh * 4);
    let frameIdx = 0;

    const drawFrame = () => {
      const col = frameIdx % clip.frameCount;
      const row = clip.rowIndex;
      const sx0 = col * fw;
      const sy0 = row * fh;
      for (let y = 0; y < fh; y += 1) {
        const srcStart = ((sy0 + y) * sheetWidth + sx0) * 4;
        const dstStart = y * fw * 4;
        frameBuf.set(sheetRgba.subarray(srcStart, srcStart + fw * 4), dstStart);
      }
      ctx.clearRect(0, 0, fw, fh);
      ctx.putImageData(new ImageData(frameBuf, fw, fh), 0, 0);
      frameIdx = (frameIdx + 1) % clip.frameCount;
    };

    drawFrame();
    const intervalMs = activeAnimState === 'run' || activeAnimState === 'attack_light_1' ? 110 : 165;
    const timer = window.setInterval(drawFrame, intervalMs);
    return () => window.clearInterval(timer);
  }, [autoSheet, activeAnimState]);

  const setRasterAndResetDerived = (next: ActiveRasterState) => {
    setActiveRaster(next);
    setSegments([]);
    setSegmentPreviewUrls({});
    setAutoSheet(null);
  };

  const applyPreset = (preset: (typeof IMAGE_PRESETS)[number], presetKind: ImageAssetKind = imageKind) => {
    setImageKind(presetKind);
    setImagePrompt(preset.prompt);
    setTargetSlot(preset.slot);
    setAspectRatio(preset.aspect);
    setTransparentBg(preset.transparent);
    const nextSalt = nextForgeSalt();
    setSalt(nextSalt);
    const rendered = renderLocalAssetForKind(presetKind, preset.prompt, activeStyleId, nextSalt, preset.aspect, preset.label, preset.slot, preset.transparent);
    setImageNotice({
      tone: 'ok',
      text: `${preset.label} ready (${rendered.width}x${rendered.height} · ${rendered.renderingMode}).`,
    });
  };

  const handleUploadImageReferences = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    setImageNotice(null);
    try {
      if (files.length > IMAGE_REFERENCE_MAX_COUNT) {
        throw new Error('Select no more than 3 reference images at a time.');
      }
      const bounded = [...imageReferenceImages];
      let skippedAtLimit = false;
      for (let index = 0; index < files.length; index += 1) {
        if (bounded.length >= IMAGE_REFERENCE_MAX_COUNT) {
          skippedAtLimit = index < files.length;
          break;
        }
        const image = await decodeFileToAttachedImage(files[index]!, 768);
        if (!bounded.some((existing) => existing.base64 === image.base64)) bounded.push(image);
      }
      const totalBase64Chars = bounded.reduce((total, image) => total + image.base64.length, 0);
      if (totalBase64Chars > IMAGE_REFERENCE_MAX_TOTAL_BASE64_CHARS) {
        throw new Error('Image references exceed the combined 2.4 MB upload budget.');
      }
      setImageReferenceImages(bounded);
      setImageNotice({
        tone: 'ok',
        text: skippedAtLimit
          ? 'Maximum of 3 unique references reached; additional files were not decoded.'
          : `${bounded.length} reference image(s) ready.`,
      });
    } catch (err) {
      setImageNotice({ tone: 'err', text: err instanceof Error ? err.message : 'Unable to decode image references.' });
    }
  };

  const handleGenerateImage = async (mode: 'create' | 'edit' | 'remove_bg' = 'create', remix = false) => {
    const cleanPrompt = imagePrompt.trim();
    if (!cleanPrompt && mode !== 'remove_bg') {
      setImageNotice({ tone: 'err', text: 'Enter an image prompt first.' });
      return;
    }

    const nextSeed = (wildMode && mode === 'create') || remix
      ? allocateNonRepeatingEntropy('image-seed')
      : seed;
    const nextSalt = (mode === 'create' || remix)
      ? (wildMode || remix ? allocateNonRepeatingEntropy('image-salt') : salt)
      : salt;
    if (nextSeed !== seed) setSeed(nextSeed);
    if (nextSalt !== salt) setSalt(nextSalt);

    if (imageModel === 'local-fast-raster') {
      if (mode !== 'create') {
        setImageNotice({
          tone: 'info',
          text: 'AI Edit requires an online image provider. No remote request was sent; use the local editing tools or select a Gemini provider.',
        });
        return;
      }
      const rendered = renderLocalAssetForKind(imageKind, cleanPrompt, activeStyleId, nextSalt, aspectRatio, undefined, targetSlot, transparentBg, nextSeed);
      const modeName = imageKind === 'illustration' ? 'Illustration' : imageKind === 'scene' ? 'Scene' : 'Sprite';
      setImageNotice({
        tone: 'ok',
        text: `Generated ${modeName} ${rendered.width}x${rendered.height} (${rendered.renderingMode} · ${rendered.variationSignature}${wildMode ? ' · Wild' : ' · Seeded'}).`,
      });
      return;
    }

    setImageBusy(true);
    setImageNotice(null);
    try {
      const sourcePng = mode === 'edit' || mode === 'remove_bg'
        ? encodeRgbaToPngBytes(activeRaster.width, activeRaster.height, activeRaster.rgba)
        : null;
      const sourceImageBase64 = sourcePng ? uint8ToBase64(sourcePng) : '';
      const referenceImages = imageModel === 'gemini-nano-banana-3'
        ? imageReferenceImages.map((image) => ({ imageBase64: image.base64, mimeType: image.mimeType }))
        : [];
      const combinedImageBase64Chars = sourceImageBase64.length +
        referenceImages.reduce((total, image) => total + image.imageBase64.length, 0);
      if (combinedImageBase64Chars > IMAGE_REFERENCE_MAX_TOTAL_BASE64_CHARS) {
        throw new Error('Source and reference images exceed the combined 2.4 MB upload budget.');
      }
      const styledPrompt = mode === 'create'
        ? buildTypedImagePrompt({
            prompt: cleanPrompt,
            kind: imageKind,
            styleId: activeStyleId,
            transparentBg,
            seed: nextSeed,
            salt: nextSalt,
          })
        : cleanPrompt || activeRaster.prompt;
      const resp = await backendFetch('/api/images/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: styledPrompt,
          mode,
          model: imageModel,
          aspectRatio,
          imageSize: imageModel === 'gemini-nano-banana-3' && geminiSize === '512' ? '1K' : geminiSize,
          transparentBackground: imageKind === 'sprite' ? (transparentBg || mode === 'remove_bg') : mode === 'remove_bg',
          seed: nextSeed,
          variationSalt: nextSalt,
          camera, lens, focalLengthMm, aperture,
          ...(sourceImageBase64 ? { sourceImageBase64, sourceMimeType: 'image/png' } : {}),
          ...(referenceImages.length > 0 ? { referenceImages } : {}),
        }),
      });
      const payload = (await resp.json()) as {
        id?: string;
        dataUrl?: string;
        model?: string;
        error?: string;
        code?: string;
        variantSignature?: string;
      };
      if (!resp.ok || !payload.dataUrl) {
        throw new Error(payload.error || `Request failed (${resp.status}).`);
      }

      const b64 = payload.dataUrl.includes(',') ? payload.dataUrl.split(',')[1]! : payload.dataUrl;
      const bytes = base64ToUint8(b64);
      const decoded = await decodeImageBytesToRgba(bytes, { fileName: 'gemini_output.png', maxDimension: 512 });

      setRasterAndResetDerived({
        id: payload.id || `gem_${Date.now().toString(36)}`,
        label: mode === 'edit' ? 'Gemini Edit' : mode === 'remove_bg' ? 'AI Cutout' : imageKind === 'illustration' ? 'Gemini Illustration' : imageKind === 'scene' ? 'Gemini Scene' : 'Gemini Sprite',
        prompt: cleanPrompt,
        width: decoded.width,
        height: decoded.height,
        rgba: decoded.rgba,
        dataUrl: encodeRgbaToCrispDataUrl(decoded.width, decoded.height, decoded.rgba, 'continuous'),
        sourceLabel: payload.model || 'Gemini',
        kind: imageKind,
        renderingMode: isPixelArtStyleId(activeStyleId) ? 'pixel-grid' : 'continuous',
      });
      const sigBadge = payload.variantSignature ? ` · ${payload.variantSignature}` : '';
      setImageNotice({ tone: 'ok', text: `${mode === 'edit' ? 'Edited' : `Generated ${imageKind}`} with ${payload.model}${sigBadge}.` });
    } catch (err) {
      setImageNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Image request failed.',
      });
    } finally {
      setImageBusy(false);
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageBusy(true);
    setImageNotice(null);
    try {
      const buf = await readBoundedImageFileBytes(file);
      const decoded = await decodeImageBytesToRgba(buf, { fileName: file.name, maxDimension: 512 });
      const dataUrl = encodeRgbaToCrispDataUrl(decoded.width, decoded.height, decoded.rgba);
      setRasterAndResetDerived({
        id: `upload_${Date.now().toString(36)}`,
        label: file.name.replace(/\.[^.]+$/, ''),
        prompt: imagePrompt,
        width: decoded.width,
        height: decoded.height,
        rgba: decoded.rgba,
        dataUrl,
        sourceLabel: `${decoded.mime.replace('image/', '').toUpperCase()} · ${decoded.width}x${decoded.height}`,
      });
      setImageNotice({ tone: 'ok', text: `Decoded ${file.name} (${decoded.width}x${decoded.height}).` });
    } catch (err) {
      setImageNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not decode uploaded image.',
      });
    } finally {
      setImageBusy(false);
    }
  };

  const handleRemoveBackground = () => {
    const stripped = removeImageBackgroundRgba(activeRaster.width, activeRaster.height, activeRaster.rgba, {
      tolerance: 42,
      feather: 14,
    });
    const nextUrl = encodeRgbaToCrispDataUrl(stripped.width, stripped.height, stripped.rgba);
    setRasterAndResetDerived({
      ...activeRaster,
      rgba: stripped.rgba,
      dataUrl: nextUrl,
      sourceLabel: `Cutout (${Math.round(stripped.foregroundRatio * 100)}% fg)`,
      forgedAsset: activeRaster.forgedAsset
        ? { ...activeRaster.forgedAsset, rgba: stripped.rgba, dataUrl: nextUrl }
        : undefined,
    });
    setImageNotice({
      tone: 'ok',
      text: `Removed ${stripped.removedPixelCount} backdrop pixels (${stripped.backgroundColorHex}).`,
    });
  };

  const handleSegmentObjects = () => {
    const res = segmentImageObjects(activeRaster.width, activeRaster.height, activeRaster.rgba, {
      maxSegments: 6,
      autoStripBackground: true,
    });
    if (res.segments.length === 0) {
      setImageNotice({ tone: 'info', text: 'No distinct foreground objects detected.' });
      setSegments([]);
      return;
    }
    const urls: Record<string, string> = {};
    for (const seg of res.segments) {
      urls[seg.id] = encodeRgbaToCrispDataUrl(seg.bbox.width, seg.bbox.height, seg.rgba);
    }
    setSegments(res.segments);
    setSegmentPreviewUrls(urls);
    setImageNotice({ tone: 'ok', text: `Extracted ${res.segments.length} object cutout${res.segments.length > 1 ? 's' : ''}.` });
  };

  const handlePickSegment = (seg: SegmentedObjectRegion) => {
    const dataUrl = segmentPreviewUrls[seg.id] || encodeRgbaToCrispDataUrl(seg.bbox.width, seg.bbox.height, seg.rgba);
    setActiveRaster({
      id: `${activeRaster.id}_${seg.id}`,
      label: seg.roleGuess.replace('_', ' '),
      prompt: activeRaster.prompt,
      width: seg.bbox.width,
      height: seg.bbox.height,
      rgba: seg.rgba,
      dataUrl,
      sourceLabel: `${seg.roleGuess} (${seg.bbox.width}x${seg.bbox.height})`,
    });
    setAutoSheet(null);
    setImageNotice({ tone: 'ok', text: `Selected ${seg.roleGuess} cutout.` });
  };

  const handleAutoAnimate = () => {
    const role = slotToRole(targetSlot);
    const compilerRole: 'character' | 'npc' | 'sprite' =
      role === 'character' ? 'character' : role === 'npc' ? 'npc' : 'sprite';
    const sheet = generateAutoCharacterSpriteSheet({
      sourceWidth: activeRaster.width,
      sourceHeight: activeRaster.height,
      sourceRgba: activeRaster.rgba,
      fileName: `${activeRaster.id}_sheet.png`,
      role: compilerRole,
      framesPerState: 4,
      frameSize: 64,
    });
    setAutoSheet(sheet);
    setActiveAnimState('idle');
    setImageNotice({
      tone: 'ok',
      text: `Built ${sheet.columns}x${sheet.rows} sheet (${sheet.width}x${sheet.height} PNG): 4 frames × 8 animation states. This is not an eight-facing directional atlas; use the 3D Humanoid Generator for real multi-view directions.`,
    });
  };

  const handlePixelOp = (op: ImageForgeEditOp) => {
    const baseAsset: ForgedImageAsset = activeRaster.forgedAsset ?? {
      id: activeRaster.id,
      prompt: activeRaster.prompt,
      width: activeRaster.width,
      height: activeRaster.height,
      styleId: activeStyleId,
      renderingMode: activeStyleId === 'pixel' || activeStyleId === 'retro' || activeStyleId === 'raycast' ? 'pixel-grid' : 'continuous',
      seed,
      salt,
      rgba: activeRaster.rgba,
      dataUrl: activeRaster.dataUrl,
      mpak7Key: `studio/${activeRaster.id}.mpak7`,
      provider: 'local-fast-raster-forge',
      editsApplied: [],
      paletteHex: ART_STYLES[activeStyleId].palette.slice(0, 6),
    };
    const edited = editForgedImage(baseAsset, op, { tintHex: '#22d3ee' });
    setRasterAndResetDerived({
      ...activeRaster,
      rgba: edited.rgba,
      dataUrl: edited.dataUrl,
      sourceLabel: `Edited (${op.replace('_', ' ')})`,
      forgedAsset: edited,
    });
    setImageNotice({ tone: 'ok', text: `Applied ${op.replace('_', ' ')}.` });
  };

  const handleApplyToEngine = async (useSpriteSheet = false) => {
    const bytes = useSpriteSheet && autoSheet
      ? autoSheet.pngBytes
      : encodeRgbaToPngBytes(activeRaster.width, activeRaster.height, activeRaster.rgba);
    const fileName = useSpriteSheet && autoSheet
      ? `${activeRaster.id}_sheet.png`
      : `${activeRaster.id}.png`;

    const res = await liveAssetBridge.importBytesAndBind({
      bytes,
      fileName,
      targetSlot,
    });
    if (!res.ok) {
      setImageNotice({ tone: 'err', text: `Apply failed: ${res.error}` });
      return;
    }

    const compiled = compileImageToMungilAsset(bytes, {
      role: slotToRole(targetSlot),
      fileName,
      includeMovementStates: Boolean(useSpriteSheet && autoSheet),
      ...(useSpriteSheet && autoSheet
        ? { frameWidth: autoSheet.frameWidth, frameHeight: autoSheet.frameHeight }
        : {}),
    });
    if (compiled.ok) {
      const reg = registerCompiledImagePackage(compiled, { materializeImmediately: true });
      if (reg.ok) {
        await persistCompiledBundleToAssetRegistry(reg.bundle, { pathPrefix: 'studio/applied' });
      }
    }

    onAssetApplied?.(targetSlot);
    const slotLabel = LIVE_GAMEPLAY_SLOTS.find((s) => s.id === targetSlot)?.label ?? targetSlot;
    setImageNotice({ tone: 'ok', text: `Saved to AssetRegistry and applied to ${slotLabel}.` });
  };

  const handleDownloadPng = (useSpriteSheet = false) => {
    const bytes = useSpriteSheet && autoSheet
      ? autoSheet.pngBytes
      : encodeRgbaToPngBytes(activeRaster.width, activeRaster.height, activeRaster.rgba);
    const name = useSpriteSheet && autoSheet
      ? `${activeRaster.id}_anim_sheet.png`
      : `${activeRaster.id}.png`;
    triggerBlobDownload(name, new Uint8Array(bytes), 'image/png');
  };

  const decodeFileToAttachedImage = async (file: File, maxDimension: number): Promise<AttachedMediaImage> => {
    const buf = await readBoundedImageFileBytes(file);
    const decoded = await decodeImageBytesToRgba(buf, { fileName: file.name, maxDimension });
    const pngBytes = encodeRgbaToPngBytes(decoded.width, decoded.height, decoded.rgba);
    return {
      dataUrl: encodeRgbaToCrispDataUrl(decoded.width, decoded.height, decoded.rgba),
      base64: uint8ToBase64(pngBytes),
      mimeType: 'image/png',
      label: file.name.replace(/\.[^.]+$/, '') || 'Uploaded frame',
      width: decoded.width,
      height: decoded.height,
      rgba: decoded.rgba,
    };
  };

  const captureStudioRasterAsAttachedImage = (): AttachedMediaImage => {
    const pngBytes = encodeRgbaToPngBytes(activeRaster.width, activeRaster.height, activeRaster.rgba);
    return {
      dataUrl: activeRaster.dataUrl,
      base64: uint8ToBase64(pngBytes),
      mimeType: 'image/png',
      label: activeRaster.label || 'Studio image',
      width: activeRaster.width,
      height: activeRaster.height,
      rgba: activeRaster.rgba,
    };
  };

  const handleUploadMusicImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMusicError(null);
    try {
      const attached = await decodeFileToAttachedImage(file, 512);
      setMusicRefImage(attached);
      setMusicNotice(`Attached ${attached.label} (${attached.width}x${attached.height}) for visual inspiration.`);
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : 'Unable to decode reference image.');
    }
  };

  const handleGenerateMusic = async () => {
    const prompt = musicPrompt.trim();
    if (!prompt) {
      setMusicError('Enter a music prompt describing mood, instruments, or tempo.');
      return;
    }
    setMusicBusy(true);
    setMusicError(null);
    setMusicNotice(null);
    try {
      if (musicModel === OFFLINE_MUSIC_MODEL_ID) {
        const musicSalt = wildMode ? allocateNonRepeatingEntropy('music') : seed;
        const offline = synthesizeOfflineMusicWav({
          prompt,
          mode: musicMode,
          variationSeed: musicSalt,
          sourceImage: musicRefImage?.rgba
            ? { width: musicRefImage.width, height: musicRefImage.height, rgba: musicRefImage.rgba }
            : null,
        });
        setGeneratedMusic({
          id: offline.id,
          model: OFFLINE_MUSIC_MODEL_ID,
          mode: offline.mode,
          mimeType: offline.mimeType,
          audioDataUrl: offline.audioDataUrl,
          byteLength: offline.byteLength,
          lyrics: offline.notes,
          prompt,
          savedToSlot: null,
        });
        setMusicNotice(`Synthesized offline WAV (${offline.bpm} BPM · ${offline.keyLabel} · ${offline.timbre.toUpperCase()}${offline.drumStyle ? ` · ${offline.drumStyle}` : ''}).`);
        return;
      }

      const resp = await backendFetch('/api/ai/music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          model: musicModel,
          mode: musicMode,
          ...(musicRefImage
            ? {
                sourceImageBase64: musicRefImage.base64,
                sourceMimeType: musicRefImage.mimeType,
              }
            : {}),
        }),
      });
      const payload = (await resp.json()) as {
        id?: string;
        model?: MungilMusicModel;
        mode?: MungilMusicMode;
        mimeType?: string;
        audioDataUrl?: string;
        byteLength?: number;
        lyrics?: string;
        prompt?: string;
        error?: string;
      };
      if (!resp.ok || !payload.audioDataUrl) {
        throw new Error(payload.error || `Music generation failed (${resp.status}).`);
      }
      setGeneratedMusic({
        id: payload.id || `lyria_${Date.now().toString(36)}`,
        model: payload.model || musicModel,
        mode: payload.mode || musicMode,
        mimeType: payload.mimeType || 'audio/mpeg',
        audioDataUrl: payload.audioDataUrl,
        byteLength: typeof payload.byteLength === 'number' ? payload.byteLength : 0,
        lyrics: payload.lyrics ?? '',
        prompt: payload.prompt || prompt,
        savedToSlot: null,
      });
      setMusicNotice('Generated track with Lyria.');
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : 'Music generation failed.');
    } finally {
      setMusicBusy(false);
    }
  };

  const handleApplyMusicToSlot = async (slotId: 'audio_bgm' | 'audio_sfx') => {
    if (!generatedMusic) return;
    const b64 = generatedMusic.audioDataUrl.includes(',')
      ? generatedMusic.audioDataUrl.split(',')[1]!
      : generatedMusic.audioDataUrl;
    const bytes = base64ToUint8(b64);
    const ext = extensionForMime(generatedMusic.mimeType, 'wav');
    const res = await liveAssetBridge.importBytesAndBind({
      bytes,
      fileName: `${generatedMusic.id}.${ext}`,
      targetSlot: slotId,
    });
    if (!res.ok) {
      setMusicError(`Apply failed: ${res.error}`);
      return;
    }
    setGeneratedMusic((prev) => (prev ? { ...prev, savedToSlot: slotId } : prev));
    onAssetApplied?.(slotId);
    setMusicNotice(`Bound track to ${slotId === 'audio_bgm' ? 'Music Track (BGM)' : 'Action SFX'} slot.`);
  };

  const handleDownloadMusic = () => {
    if (!generatedMusic) return;
    const b64 = generatedMusic.audioDataUrl.includes(',')
      ? generatedMusic.audioDataUrl.split(',')[1]!
      : generatedMusic.audioDataUrl;
    const bytes = base64ToUint8(b64);
    const ext = extensionForMime(generatedMusic.mimeType, 'wav');
    triggerBlobDownload(`${generatedMusic.id}.${ext}`, new Uint8Array(bytes), generatedMusic.mimeType || 'audio/wav');
  };

  const handleUploadVideoSourceImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVideoError(null);
    try {
      const attached = await decodeFileToAttachedImage(file, 1024);
      setVideoReferenceImages([]);
      setVideoSourceImage(attached);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Unable to decode uploaded photo or portrait.');
    }
  };

  const handleUploadVideoEndImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVideoError(null);
    try {
      const attached = await decodeFileToAttachedImage(file, 1024);
      setVideoReferenceImages([]);
      setVideoEndImage(attached);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Unable to decode uploaded ending frame.');
    }
  };

  const handleUploadVideoReferenceImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    setVideoError(null);
    try {
      if (files.length > MUNGIL_VIDEO_MAX_REFERENCE_IMAGES) {
        throw new Error('Select no more than 3 video reference images at a time.');
      }
      const bounded = [...videoReferenceImages];
      let skippedAtLimit = false;
      for (let index = 0; index < files.length; index += 1) {
        if (bounded.length >= MUNGIL_VIDEO_MAX_REFERENCE_IMAGES) {
          skippedAtLimit = index < files.length;
          break;
        }
        const image = await decodeFileToAttachedImage(files[index]!, 768);
        if (!bounded.some((existing) => existing.base64 === image.base64)) bounded.push(image);
      }
      const totalBase64Chars = bounded.reduce((total, image) => total + image.base64.length, 0);
      if (totalBase64Chars > MUNGIL_VIDEO_MAX_SOURCE_IMAGES_BASE64_CHARS) {
        setVideoError('Reference images exceed the combined 2.4 MB upload budget.');
        return;
      }
      setVideoReferenceImages(bounded);
      setVideoSourceImage(null);
      setVideoEndImage(null);
      if (skippedAtLimit) {
        setVideoError('Maximum of 3 unique video references reached; additional files were not decoded.');
      }
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Unable to decode reference images.');
    }
  };

  const handleSendActiveImageToVideo = () => {
    setVideoSourceImage(captureStudioRasterAsAttachedImage());
    setVideoEndImage(null);
    setVideoReferenceImages([]);
    if (!videoText.trim() || VIDEO_KINDS.some((v) => v.sample === videoText)) {
      setVideoKind('prompt');
      setVideoText(VIDEO_IMAGE_PRESETS[1]!.prompt);
    }
    setSection('video');
  };

  const handleGenerateVideo = async () => {
    const text = videoText.trim();
    if (!text) {
      setVideoError('Enter a prompt, blog post, script, or product description.');
      return;
    }
    const controller = new AbortController();
    videoAbortRef.current = controller;
    setVideoBusy(true);
    setVideoProgressPct(0);
    setVideoError(null);
    try {
      if (videoEngine === OFFLINE_VIDEO_MODEL_ID) {
        const videoSalt = wildMode ? allocateNonRepeatingEntropy('video') : seed;
        const offline = await generateOfflineAnimatedVideo(
          {
            prompt: text,
            contentKind: videoKind,
            aspectRatio: videoAspect,
            durationSec: videoDuration,
            resolution: videoResolution,
            variationSeed: videoSalt,
            sourceImage: videoSourceImage?.rgba
              ? {
                  width: videoSourceImage.width,
                  height: videoSourceImage.height,
                  rgba: videoSourceImage.rgba,
                  dataUrl: videoSourceImage.dataUrl,
                  label: videoSourceImage.label,
                }
              : null,
            onProgress: (ratio) => setVideoProgressPct(Math.round(ratio * 100)),
          },
          controller.signal
        );

        let saved = false;
        if (isAssetRegistryAvailable() && offline.byteLength > 0 && offline.byteLength <= 24 * 1024 * 1024) {
          try {
            const bytes = new Uint8Array(await offline.blob.arrayBuffer());
            const ext = extensionForMime(offline.mimeType, 'webm');
            const result = await saveRegisteredAssets([{
              path: `studio/videos/${offline.id}.${ext}`,
              category: 'Video',
              mime: offline.mimeType,
              size: bytes.byteLength,
              bytes,
            }]);
            saved = result.saved > 0;
          } catch {
            saved = false;
          }
        }

        setGeneratedVideo({
          id: offline.id,
          model: OFFLINE_VIDEO_MODEL_ID,
          mimeType: offline.mimeType,
          dataUrl: offline.dataUrl,
          videoUri: '',
          byteLength: offline.byteLength,
          aspectRatio: offline.aspectRatio,
          duration: offline.duration,
          resolution: offline.resolution,
          contentKind: offline.contentKind,
          notes: offline.notes,
          savedToRegistry: saved,
        });
        return;
      }

      const request: MungilVideoRequest = {
        prompt: text,
        contentKind: videoKind,
        aspectRatio: videoAspect,
        durationSec: videoDuration,
        resolution: videoResolution,
        ...(videoSourceImage
          ? { sourceImageBase64: videoSourceImage.base64, sourceMimeType: videoSourceImage.mimeType }
          : {}),
        ...(videoEndImage
          ? { endImageBase64: videoEndImage.base64, endImageMimeType: videoEndImage.mimeType }
          : {}),
        ...(videoReferenceImages.length > 0 ? {
          referenceImages: videoReferenceImages.map((image) => ({ imageBase64: image.base64, mimeType: image.mimeType })),
        } : {}),
      };
      const generated = await videoSdk.generate(request, controller.signal);

      let saved = false;
      // Keep large 720p/1080p/4K media out of low-memory browser AssetRegistry.
      // Preview and download remain streamed through the signed provider file URL.
      if (
        isAssetRegistryAvailable() &&
        generated.byteLength > 0 &&
        generated.byteLength <= 24 * 1024 * 1024
      ) {
        try {
          const blob = generated.dataUrl
            ? await fetch(generated.dataUrl).then((response) => {
                if (!response.ok) throw new Error('Unable to read generated video data.');
                return response.blob();
              })
            : await videoSdk.download(generated.videoUri);
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const mime = generated.mimeType || 'video/mp4';
          const ext = extensionForMime(mime, 'mp4');
          if (bytes.byteLength <= 24 * 1024 * 1024) {
            const path = `studio/videos/${generated.id}.${ext}`;
            const result = await saveRegisteredAssets([{
              path,
              category: 'Video',
              mime,
              size: bytes.byteLength,
              bytes,
            }]);
            saved = result.saved > 0;
          }
        } catch {
          // Media generation succeeds independently from optional local caching.
          saved = false;
        }
      }

      setGeneratedVideo({
        id: generated.id,
        model: 'gemini-omni-flash',
        mimeType: generated.mimeType || 'video/mp4',
        dataUrl: generated.dataUrl ?? null,
        videoUri: generated.videoUri || '',
        byteLength: generated.byteLength,
        aspectRatio: generated.aspectRatio,
        duration: generated.duration,
        resolution: generated.resolution,
        contentKind: generated.contentKind,
        notes: generated.notes ?? '',
        savedToRegistry: saved,
      });
    } catch (err) {
      setVideoError(controller.signal.aborted
        ? videoEngine === OFFLINE_VIDEO_MODEL_ID
          ? 'Offline video animation was cancelled.'
          : 'Cancellation was requested from Gemini. A job that has already completed cannot be cancelled.'
        : err instanceof Error ? err.message : 'Video generation failed.');
    } finally {
      if (videoAbortRef.current === controller) videoAbortRef.current = null;
      setVideoBusy(false);
    }
  };

  const cancelVideoGeneration = () => {
    videoAbortRef.current?.abort();
  };

  const handleDownloadVideo = async () => {
    if (!generatedVideo) return;
    try {
      const blob = generatedVideo.dataUrl
        ? await fetch(generatedVideo.dataUrl).then((response) => {
            if (!response.ok) throw new Error('Unable to read generated video data.');
            return response.blob();
          })
        : generatedVideo.videoUri
          ? await videoSdk.download(generatedVideo.videoUri)
          : null;
      if (!blob) throw new Error('No downloadable video media is available.');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const mime = generatedVideo.mimeType || 'video/webm';
      const ext = extensionForMime(mime, 'webm');
      triggerBlobDownload(`${generatedVideo.id}.${ext}`, bytes, mime);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Video download failed.');
    }
  };

  const [conceptPipelineReport, setConceptPipelineReport] = useState<ProductionPipelineRunReport | null>(null);
  const [conceptPipelineBusy, setConceptPipelineBusy] = useState(false);
  const [localLearningStatus, setLocalLearningStatus] = useState<string | null>(null);
  const [localKnowledgeRevision, setLocalKnowledgeRevision] = useState(0);
  const conceptPipelineAbortRef = useRef<AbortController | null>(null);

  const buildConceptPlan = (variationSalt: number) => {
    const prompt = conceptPrompt.trim() || 'Lantern Guardian';
    const storage = getLocalKnowledgeStorage();
    const localMemory = loadLocalAgentKnowledgeBase(storage);
    const approvedPatterns = localMemory.knowledgeBase.searchApprovedPatterns(
      prompt,
      ['generator', conceptStyle, conceptDim.toLowerCase()],
      3,
    );
    const memoryContext = approvedPatterns
      .map(formatApprovedGeneratorMemory)
      .filter((entry): entry is string => entry !== null)
      .join('\n');
    const promptWithMemory = memoryContext
      ? prompt + '\n\nAPPROVED LOCAL GENERATION MEMORY — supporting reference only. Never override explicit user prompt, character identity, camera, art style, output format or gameplay constraints:\n' + memoryContext
      : prompt;
    return compileGameProductionRequest({
      prompt: promptWithMemory,
      seed: conceptSeed,
      variationSalt,
      platform: 'web',
      adaptiveOptions: {
        platform: 'web',
        preferredDimension: conceptDim,
        preferredArtStyle: conceptStyle,
        scope: 'vertical_slice',
      },
    });
  };

  const conceptPlanPreview = useMemo(
    () => buildConceptPlan(conceptSalt),
    [conceptPrompt, conceptSeed, conceptSalt, conceptDim, conceptStyle, localKnowledgeRevision],
  );

  useEffect(() => {
    conceptPipelineAbortRef.current?.abort();
    setConceptPipelineReport(null);
    setLocalLearningStatus(null);
  }, [conceptPrompt, conceptSeed, conceptDim, conceptStyle]);

  const handleSaveLearningLocally = () => {
    if (!conceptPipelineReport?.ok) return;
    const storage = getLocalKnowledgeStorage();
    if (!storage) {
      setLocalLearningStatus('Local memory storage is unavailable in this browser.');
      return;
    }
    const loaded = loadLocalAgentKnowledgeBase(storage);
    if (loaded.status === 'invalid') {
      setLocalLearningStatus('Local memory snapshot is invalid; existing data was not overwritten.');
      return;
    }
    const artifacts = conceptPipelineReport.records.flatMap((record) => record.verifiedArtifacts);
    const evidenceSha256 = artifacts.find((artifact) => /^[a-f0-9]{64}$/i.test(artifact.sha256))?.sha256;
    const taskKinds = [...new Set(conceptPipelineReport.records.map((record) => record.kind))].sort().join(',');
    const targets = [...new Set(conceptPipelineReport.records.map((record) => record.target))].slice(0, 8).join(',');
    const formats = [...new Set(artifacts.map((artifact) => artifact.format))].sort().join(',');
    const summary = [
      'dimension=' + conceptDim,
      'artStyle=' + conceptStyle,
      'baseSeed=' + conceptSeed,
      'taskKinds=' + taskKinds,
      'targets=' + targets,
      'verifiedFormats=' + formats,
      'verifiedArtifacts=' + artifacts.length,
      'completedTasks=' + conceptPipelineReport.completedCount,
    ].join('; ');
    const evidenceId = evidenceSha256?.slice(0, 24) ?? conceptPipelineReport.runId.replace(/[^A-Za-z0-9_-]/g, '_');
    const saved = loaded.knowledgeBase.recordApprovedPattern({
      approved: true,
      id: 'approved-' + evidenceId,
      title: 'Approved ' + conceptStyle + ' ' + conceptDim + ' generator pattern',
      summary,
      tags: ['generator', 'prompt', 'procedural', conceptStyle.toLowerCase(), conceptDim.toLowerCase()],
      evidenceSha256,
      evaluatorVersion: 'production-pipeline-v1',
      confidence: 0.78,
    });
    if (!saved.ok) {
      setLocalLearningStatus('Could not save learning: ' + saved.error);
      return;
    }
    const persisted = saveLocalAgentKnowledgeSnapshot(loaded.knowledgeBase, storage);
    if (!persisted.ok) {
      setLocalLearningStatus('Could not persist local memory: ' + persisted.error);
      return;
    }
    setLocalLearningStatus('Approved generation pattern saved locally. Future matching prompts can retrieve it.');
    setLocalKnowledgeRevision((revision) => revision + 1);
  };

  const handleRunConceptPipeline = async () => {
    if (conceptPipelineBusy) return;
    // A fresh salt gives every explicit Prepare run a new deterministic interpretation,
    // while retaining reproducibility through the recorded seed + variation salt.
    const nextSalt = allocateVariationSalt();
    const runPlan = buildConceptPlan(nextSalt);
    setConceptSalt(nextSalt);
    const controller = new AbortController();
    conceptPipelineAbortRef.current = controller;
    setConceptPipelineReport(null);
    setLocalLearningStatus(null);
    setConceptPipelineBusy(true);
    setConceptFeedback('Building preview…');
    try {
      const report = await executeProductionPipeline(runPlan, {
        signal: controller.signal,
        maxAttempts: 2,
      });
      setConceptPipelineReport(report);

      // Learn only aggregate skill reliability from journal-replayed task outcomes.
      // Verified successes require artifact SHA-256; failures require a journal error code.
      // Reused resume artifacts are skipped so replay does not inflate observations.
      if (report.replayVerified && report.snapshot) {
        const storage = getLocalKnowledgeStorage();
        if (storage) {
          const loaded = loadLocalAgentKnowledgeBase(storage);
          if (loaded.status !== 'invalid') {
            const observations = new Map<string, {
              status: 'succeeded' | 'failed';
              artifactSha256?: string;
              errorCode?: string;
            }>();
            for (const record of report.records) {
              if (record.reusedFromPrevious ||
                  (record.status !== 'succeeded' && record.status !== 'failed')) continue;
              const skillMaterial = (record.kind + '_' + record.target).normalize('NFKC');
              const readableSkill = skillMaterial.toLowerCase()
                .replace(/[^a-z0-9_-]+/g, '_')
                .replace(/^_+|_+$/g, '')
                .slice(0, 22) || 'task';
              const skillId = (readableSkill + '_' +
                fnv1a32Text(skillMaterial).toString(16).padStart(8, '0')).slice(0, 32);

              if (record.status === 'succeeded') {
                const evidence = record.verifiedArtifacts.find((artifact) =>
                  /^[a-f0-9]{64}$/i.test(artifact.sha256),
                )?.sha256;
                if (!evidence) continue;
                const previous = observations.get(skillId);
                if (!previous || previous.status !== 'failed') {
                  observations.set(skillId, { status: 'succeeded', artifactSha256: evidence });
                }
              } else if (record.lastErrorCode && /^[A-Za-z0-9_-]{1,64}$/.test(record.lastErrorCode)) {
                // A failure takes precedence when multiple same-skill tasks ran in one plan.
                observations.set(skillId, { status: 'failed', errorCode: record.lastErrorCode });
              }
            }

            let recordedOutcomes = 0;
            for (const [skillId, observation] of observations) {
              const result = recordVerifiedSkillOutcome(loaded.knowledgeBase, {
                skillId,
                ...observation,
              });
              if (result.ok && result.recorded) recordedOutcomes += 1;
            }
            if (recordedOutcomes > 0) {
              const saved = saveLocalAgentKnowledgeSnapshot(loaded.knowledgeBase, storage);
              if (saved.ok) {
                setLocalKnowledgeRevision((revision) => revision + 1);
                setLocalLearningStatus(
                  'Recorded ' + String(recordedOutcomes) +
                  ' verified skill outcomes locally. Prompt-pattern learning still requires explicit approval.',
                );
              } else {
                setLocalLearningStatus('Verified skill outcomes were measured but could not be persisted locally.');
              }
            }
          }
        }
      }

      setConceptFeedback(
        report.ok
          ? `Ready (${report.completedCount}/${report.records.length})`
          : 'Build stopped.'
      );
    } finally {
      setConceptPipelineBusy(false);
      conceptPipelineAbortRef.current = null;
    }
  };

  const handleLaunchOfflineGenre = (promptText: string, saltValue: number) => {
    if (!onLaunchAiGame) return;
    try {
      const gameSeed = wildMode ? allocateNonRepeatingEntropy('offline-game-seed') : conceptSeed;
      const gameSalt = wildMode ? allocateNonRepeatingEntropy('offline-game-salt') : saltValue;
      const game = generateOfflineGenreGamePackage({
        prompt: promptText,
        dimension: conceptDim,
        artStyle: conceptStyle,
        seed: gameSeed,
        variationSalt: gameSalt,
        genreOverride: conceptGenre === 'auto' ? undefined : conceptGenre,
      });
      setSavedAiGames(saveAiGameToLibrary(game));
      setAiGenError(null);
      setConceptFeedback(`Local Genre game ready: ${game.title} (${game.genre}, ${game.dimension}) · playable offline!`);
      onLaunchAiGame(game);
      setAutoGenerateAssetsSignal((n) => n + 1);
    } catch (err) {
      setConceptFeedback(err instanceof Error ? `Local Genre build failed: ${err.message.slice(0, 160)}` : 'Local Genre build failed.');
    } finally {
      setConceptBusy(false);
    }
  };

  const handleLaunchConcept = async (forceClassic = false, forceOfflineGenre = false) => {
    if (conceptBusy) return;
    const prompt = conceptPrompt.trim() || 'Lantern Guardian';
    const nextSalt = allocateVariationSalt();
    setConceptSalt(nextSalt);
    setConceptBusy(true);
    setAiGenError(null);
    setAiGenProgress(null);

    if ((forceOfflineGenre || (!forceClassic && gameGenEngine === 'offline_genre')) && onLaunchAiGame) {
      handleLaunchOfflineGenre(prompt, nextSalt);
      return;
    }

    if (!forceClassic && gameGenEngine === 'ai_custom' && onLaunchAiGame) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        handleLaunchOfflineGenre(prompt, nextSalt);
        return;
      }
      const controller = new AbortController();
      aiGenAbortRef.current = controller;
      setConceptFeedback('Generating custom playable HTML5 game with AI…');
      setAiGenProgress({
        phase: 'generating',
        message: 'Connecting to AI game generator…',
        chars: 0,
        bytes: 0,
        elapsedMs: 0,
      });
      try {
        const aiPrompt = conceptGenre === 'auto'
          ? prompt
          : `[Genre: ${GAME_GENRE_LABELS[effectiveGenre]}] ${prompt}`;
        const game = await requestAiGeneratedGame({
          prompt: aiPrompt,
          dimension: conceptDim,
          artStyle: conceptStyle,
          signal: controller.signal,
          onProgress: (progress) => setAiGenProgress(progress),
        });
        setSavedAiGames(saveAiGameToLibrary(game));
        setConceptFeedback(`AI game ready: ${game.title} (${game.genre}, ${game.dimension}) · launching sandboxed player…`);
        onLaunchAiGame(game);
        setAutoGenerateAssetsSignal((n) => n + 1);
      } catch (error) {
        if (controller.signal.aborted) {
          setConceptFeedback('AI game generation cancelled.');
        } else {
          const message = error instanceof Error
            ? error.message
            : 'AI game generation failed. Please retry or use Offline Genre Forge.';
          setAiGenError(message);
          setConceptFeedback(`AI game generation stopped: ${message.slice(0, 180)}`);
        }
      } finally {
        aiGenAbortRef.current = null;
        setAiGenProgress(null);
        setConceptBusy(false);
      }
      return;
    }

    setConceptFeedback('Preparing a playable game in Classic Built-in Engine…');

    let director: PromptDirectorPackage | null = null;
    try {
      const response = await backendFetchOnce('/api/ai/prompt-director', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          variationSalt: nextSalt,
          generationContext: {
            DimensionMode: conceptDim,
            ArtStyle: conceptStyle,
          },
          localAnalysis: {
            intent: 'game_creation',
            qualityScore: 100,
            missingInformation: [],
            ambiguities: [],
            conflicts: [],
          },
        }),
      }, { timeoutMs: 30_000 });
      if (response.ok) {
        const payload: unknown = await response.json();
        if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
          const result = (payload as { result?: unknown }).result;
          if (validatePromptDirectorPackage(result)) director = result;
        }
      }
    } catch {
      // The deterministic local blueprint below is the offline-safe fallback.
    }

    try {
      // Keep the raw user brief unchanged in GameSpec; provider output is validated
      // and used only as bounded design metadata for the local runtime blueprint.
      // Derive a reproducible world seed from the user's full brief, chosen seed,
      // and variation salt. Different ideas therefore generate different 3D islands.
      const generatedSeed = fnv1a32Text(prompt, (conceptSeed ^ nextSalt) >>> 0) || 1;

      let bp: GameBlueprint;
      let playableWorld: BowoWorldState | undefined;

      if (conceptDim === '3D') {
        // The current 3D path opens the procedural sandbox. It is interactive,
        // but it is not claimed to execute arbitrary 3D blueprint event rules.
        bp = generateCompleteGameBlueprint(
          generatedSeed,
          prompt,
          undefined,
          { DimensionMode: conceptDim, ArtStyle: conceptStyle },
          nextSalt
        );
        if (director) {
          bp.title = director.title;
          const sceneObjectives = director.scenes.flatMap((scene) =>
            scene.gameplayBeats.map((beat) => `${scene.name}: ${beat}`)
          );
          bp.levelQuests = [
            director.gameplay.playerGoal,
            director.gameplay.winLoseConditions,
            ...sceneObjectives,
          ].slice(0, 8);
          const namedThreats = director.visual.assetPrompts
            .filter((asset) => /enemy|boss|foe|guardian|rival/i.test(`${asset.name} ${asset.purpose}`))
            .slice(0, 2);
          const enemies = bp.prefabs.filter((prefab) => prefab.kind === 'enemy');
          enemies.forEach((enemy, index) => {
            const authoredThreat = namedThreats[index];
            if (authoredThreat) enemy.name = authoredThreat.name;
          });
          if (bp.customVariation && director.gameplay.mechanics.length > 0) {
            bp.customVariation.mechanicTwist += ` · ${director.gameplay.mechanics.slice(0, 2).join(' / ')}`;
          }
          setConceptFeedback(`AI Director: ${director.title} · 3D sandbox opened; custom blueprint rules remain unsupported`);
        } else {
          setConceptFeedback('3D procedural sandbox is interactive; arbitrary generated 3D gameplay rules are not yet connected.');
        }
      } else {
        const build = buildPromptPlayableGame({
          prompt,
          seed: generatedSeed,
          variationSalt: nextSalt,
          context: { DimensionMode: conceptDim, ArtStyle: conceptStyle },
          ...(director ? { promptDirector: director } : {}),
        });
        bp = build.blueprint;
        playableWorld = build.world;
        const aiLabel = director ? `AI Director: ${director.title}` : 'Deterministic offline Multi-Agent builder';
        setConceptFeedback(aiLabel + ' · ' + build.readiness.dimension + ' game passed ' + build.gameplaySmokeTest.simulatedFrames + '-tick gameplay smoke test · ' + build.readiness.plannedAssetCount + ' asset tasks remain planned; media bytes are not yet verified');
      }

      onApplyBlueprint(bp, playableWorld);
      setAutoGenerateAssetsSignal((n) => n + 1);
    } catch (error) {
      setConceptFeedback(error instanceof Error
        ? `Build could not start: ${error.message.slice(0, 180)}`
        : 'Build could not start. Please retry with a shorter prompt.');
    } finally {
      setConceptBusy(false);
    }
  };

  // --- Playable Worlds Handlers ---
  const handleUploadWorldRefImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setWorldError(null);
    try {
      const attached = await decodeFileToAttachedImage(file, 1024);
      const compressed = await compressImageSourceTo16x9UnderBudget(attached.dataUrl);
      setWorldRefImage({
        dataUrl: compressed.dataUrl,
        base64: compressed.base64,
        mimeType: compressed.mimeType,
        label: attached.label,
        byteLength: compressed.byteLength,
      });
    } catch (err) {
      setWorldError(err instanceof Error ? err.message : 'Unable to prepare reference photo.');
    }
  };

  const handleUseStudioRasterForWorld = async () => {
    setWorldError(null);
    try {
      const captured = captureStudioRasterAsAttachedImage();
      const compressed = await compressImageSourceTo16x9UnderBudget(captured.dataUrl);
      setWorldRefImage({
        dataUrl: compressed.dataUrl,
        base64: compressed.base64,
        mimeType: compressed.mimeType,
        label: captured.label,
        byteLength: compressed.byteLength,
      });
    } catch (err) {
      setWorldError(err instanceof Error ? err.message : 'Unable to attach Studio image.');
    }
  };

  const handleStopPlayableWorld = async () => {
    const ctrl = worldControllerRef.current;
    worldControllerRef.current = null;
    setWorldActive(false);
    setWorldBusy(false);
    if (ctrl) {
      await ctrl.complete();
    }
    setWorldStatus('World session ended.');
  };

  const handleStartPlayableWorld = async () => {
    const cleanPrompt = worldPrompt.trim();
    if (!cleanPrompt) {
      setWorldError('Enter a world prompt or pick a preset first.');
      return;
    }
    await handleStopPlayableWorld();
    setWorldBusy(true);
    setWorldError(null);
    try {
      if (worldEngine === OFFLINE_WORLD_MODEL_ID) {
        const canvas = worldCanvasRef.current;
        if (!canvas) throw new Error('Playable world canvas is unavailable.');
        const ctrl = await startOfflinePlayableWorldSession({
          canvas,
          prompt: cleanPrompt,
          referenceImageDataUrl: worldRefImage?.dataUrl,
          muted: worldMuted,
          onTelemetry: (snap) => setWorldTelemetry(snap),
        });
        worldControllerRef.current = ctrl;
        setWorldActive(true);
        setWorldStatus('Offline Interactive World active — use W/A/S/D, Arrow keys, or Steer World.');
      } else {
        const videoEl = worldVideoRef.current;
        if (!videoEl) throw new Error('Genie 4 video viewport is unavailable.');
        const ctrl = await startGenie4LiveWorldSession({
          videoEl,
          request: {
            prompt: cleanPrompt,
            referenceImageBase64: worldRefImage?.base64,
            referenceImageMimeType: worldRefImage?.mimeType ?? 'image/jpeg',
          },
          muted: worldMuted,
          onStatus: (msg) => setWorldStatus(msg),
          onEnded: (reason) => {
            worldControllerRef.current = null;
            setWorldActive(false);
            if (reason) setWorldStatus(reason);
          },
        });
        worldControllerRef.current = ctrl;
        setWorldActive(true);
      }
    } catch (err) {
      setWorldError(err instanceof Error ? err.message : 'Unable to launch playable world.');
      setWorldActive(false);
    } finally {
      setWorldBusy(false);
    }
  };

  const handleSteerWorldImpulse = (textOverride?: string) => {
    const nextText = (textOverride ?? worldSteerText).trim();
    if (!nextText || !worldControllerRef.current) return;
    const res = worldControllerRef.current.steerWorld(nextText);
    if (!res.accepted) {
      setWorldStatus(res.reason || 'Steer skipped.');
      return;
    }
    if (!textOverride) setWorldSteerText('');
    setWorldStatus(`Steered world: "${nextText}"`);
  };

  const handleToggleWorldMute = () => {
    const next = !worldMuted;
    setWorldMuted(next);
    worldControllerRef.current?.setMuted(next);
  };

  const holdWorldPadKey = (action: PlayableWorldActionKey, phase: 'key_down' | 'key_up') => {
    worldControllerRef.current?.sendAction(action, phase);
  };

  const videoSrc = generatedVideo?.dataUrl || videoObjectUrl;
  const openAccountKeyVault = () => {
    setAccountVaultRequested(true);
    setVaultExpandTrigger((n) => n + 1);
  };
  const isMissingKeyMessage = (text: string | null | undefined): boolean =>
    Boolean(text && /api key|gemini_api_key|not configured|permission_denied/i.test(text));

  useEffect(() => {
    try {
      window.localStorage.setItem('mungil-studio-free-only', freeOnlyMode ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
    if (freeOnlyMode) {
      if (imageModel !== 'local-fast-raster') {
        setImageModel('local-fast-raster');
        setImageReferenceImages([]);
      }
      if (musicModel !== OFFLINE_MUSIC_MODEL_ID) {
        setMusicModel(OFFLINE_MUSIC_MODEL_ID);
      }
      if (videoEngine !== OFFLINE_VIDEO_MODEL_ID) {
        setVideoEngine(OFFLINE_VIDEO_MODEL_ID);
        setVideoEndImage(null);
        setVideoReferenceImages([]);
      }
      if (worldEngine !== OFFLINE_WORLD_MODEL_ID && !worldActive) {
        setWorldEngine(OFFLINE_WORLD_MODEL_ID);
      }
    }
  }, [freeOnlyMode, imageModel, musicModel, videoEngine, worldEngine, worldActive]);

  return (
    <section className="h-full min-h-0 overflow-y-auto px-4 py-4 sm:px-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div role="tablist" aria-label="Studio workspace" className="grid w-full grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1 sm:inline-flex sm:w-auto dark:bg-[#101725]">
            {(
              [
                { id: 'concept', label: 'Game', icon: <Gamepad2 className="h-4 w-4 shrink-0" /> },
                { id: 'images', label: 'Images', icon: <ImageIcon className="h-4 w-4 shrink-0" /> },
                { id: 'worlds', label: 'Worlds', icon: <Globe className="h-4 w-4 shrink-0" /> },
                { id: 'music', label: 'Music', icon: <Music className="h-4 w-4 shrink-0" /> },
                { id: 'video', label: 'Video', icon: <Film className="h-4 w-4 shrink-0" /> },
              ] as const
            ).map((tab) => {
              const active = section === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSection(tab.id)}
                  className={`inline-flex min-h-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 text-[10px] font-semibold whitespace-nowrap transition sm:flex-row sm:gap-2 sm:px-3.5 sm:text-xs cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-amber-500 dark:text-slate-950'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="AI billing mode"
            className="inline-flex shrink-0 items-center rounded-xl bg-slate-100 p-1 dark:bg-[#101725]"
          >
            <button
              type="button"
              data-testid="studio-free-only-btn"
              aria-pressed={freeOnlyMode}
              onClick={() => setFreeOnlyMode(true)}
              className={`min-h-9 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                freeOnlyMode
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-amber-500 dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Free Only ($0)
            </button>
            <button
              type="button"
              data-testid="studio-online-api-btn"
              aria-pressed={!freeOnlyMode}
              onClick={() => setFreeOnlyMode(false)}
              className={`min-h-9 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                !freeOnlyMode
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Online APIs
            </button>
          </div>
        </div>

        {section !== 'concept' && (
        <section
          aria-label="Art style filters"
          className="rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-3 dark:border-slate-800 dark:bg-[#101725]"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Palette className="h-4 w-4 shrink-0 text-amber-500" />
              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {styleFilterPreviews.length} Style Filters
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-[#090d16]" role="group" aria-label="Filter preview source">
                <button
                  type="button"
                  onClick={() => setCarouselSource('scene')}
                  aria-pressed={carouselSource === 'scene'}
                  className={`min-h-8 rounded-md px-2 text-[11px] font-semibold transition cursor-pointer ${
                    carouselSource === 'scene'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-amber-500 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Scene
                </button>
                <button
                  type="button"
                  onClick={() => setCarouselSource('raster')}
                  aria-pressed={carouselSource === 'raster'}
                  className={`min-h-8 rounded-md px-2 text-[11px] font-semibold transition cursor-pointer ${
                    carouselSource === 'raster'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-amber-500 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Sprite
                </button>
              </div>
              <button
                type="button"
                aria-label="Scroll filters left"
                onClick={() => scrollCarouselBy(-220)}
                className="flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-500 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Scroll filters right"
                onClick={() => scrollCarouselBy(220)}
                className="flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-500 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            ref={carouselRef}
            data-testid="art-style-carousel"
            className="flex gap-2 overflow-x-auto pb-1 snap-x snap-mandatory scroll-smooth"
          >
            {styleFilterPreviews.map((preview) => {
              const isSelected = preview.styleId === activeStyleId;
              return (
                <button
                  key={preview.styleId}
                  type="button"
                  data-testid={`style-filter-${preview.styleId}`}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectStyleFilter(preview.styleId, preview.label)}
                  className={`snap-start shrink-0 flex min-h-11 w-[88px] flex-col items-center gap-1 rounded-xl p-1.5 transition-colors duration-75 cursor-pointer ${
                    isSelected
                      ? 'border-2 border-amber-500 bg-amber-500/15 text-slate-950 shadow-sm dark:text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-500/60 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300'
                  }`}
                >
                  <img
                    src={preview.dataUrl}
                    alt={`${preview.label} preview`}
                    width={72}
                    height={54}
                    className={`${isPixelArtStyleId(preview.styleId) ? 'pixel-crisp' : ''} h-[48px] w-[72px] rounded-lg object-cover bg-slate-900`}
                  />
                  <span className="max-w-full truncate text-[10px] font-semibold leading-tight">
                    {preview.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
        )}

        {section === 'images' && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-[#090d16]" role="tablist" aria-label="Image generator type">
                  <button
                    type="button"
                    role="tab"
                    data-testid="image-mode-scene"
                    aria-selected={imageKind === 'scene'}
                    onClick={() => handleSwitchImageKind('scene')}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition cursor-pointer ${
                      imageKind === 'scene'
                        ? 'bg-white text-slate-950 shadow-sm dark:bg-amber-500 dark:text-slate-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Scene Generator</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    data-testid="image-mode-sprite"
                    aria-selected={imageKind === 'sprite'}
                    onClick={() => handleSwitchImageKind('sprite')}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition cursor-pointer ${
                      imageKind === 'sprite'
                        ? 'bg-white text-slate-950 shadow-sm dark:bg-amber-500 dark:text-slate-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>Sprite Generator</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    data-testid="image-mode-illustration"
                    aria-selected={imageKind === 'illustration'}
                    onClick={() => handleSwitchImageKind('illustration')}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition cursor-pointer ${
                      imageKind === 'illustration'
                        ? 'bg-white text-slate-950 shadow-sm dark:bg-amber-500 dark:text-slate-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Palette className="h-3.5 w-3.5" />
                    <span>Illustration / Art</span>
                  </button>
                </div>
                <button
                  type="button"
                  data-testid="toggle-wild-mode"
                  onClick={() => setWildMode((prev) => !prev)}
                  title={wildMode ? 'Fresh variation on every run' : 'Keep current variation'}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${
                    wildMode
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{wildMode ? 'Unique' : 'Locked'}</span>
                </button>
              </div>

              {imageKind === 'illustration' && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Medium:</span>
                  <select
                    aria-label="Illustration style medium"
                    value={illustrationStyle}
                    onChange={(e) => {
                      const next = e.target.value as 'auto' | IllustrationStyleId;
                      setIllustrationStyle(next);
                      if (imageModel === 'local-fast-raster') {
                        const nextSeed = wildMode ? allocateNonRepeatingEntropy('image-seed') : seed;
                        const nextSalt = nextForgeSalt();
                        setSeed(nextSeed);
                        setSalt(nextSalt);
                        renderLocalAssetForKind('illustration', imagePrompt, activeStyleId, nextSalt, aspectRatio, undefined, targetSlot, false, nextSeed, next);
                      }
                    }}
                    className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-100"
                  >
                    <option value="auto">Auto</option>
                    {ALL_ILLUSTRATION_STYLES.map((styleKey) => (
                      <option key={styleKey} value={styleKey}>
                        {ILLUSTRATION_STYLE_LABELS[styleKey]}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Oil, watercolor, sumi-e, comic, stained glass, synthwave, low-poly &amp; more
                  </span>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {(imageKind === 'illustration' ? ILLUSTRATION_PRESETS : imageKind === 'scene' ? SCENE_PRESETS : SPRITE_PRESETS).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset, imageKind)}
                    className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition hover:border-amber-500 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                  aria-label={imageKind === 'illustration' ? 'Illustration prompt' : imageKind === 'scene' ? 'Scene prompt' : 'Sprite prompt'}
                  placeholder={imageKind === 'illustration' ? 'Describe any subject, biome, vehicle, creature, weapon, or art medium...' : imageKind === 'scene' ? 'Describe the environment, sky, landmarks, lighting & mood...' : 'Describe the character, enemy, companion, prop, or HUD icon...'}
                  className="min-h-11 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-800 dark:bg-[#090d16] dark:text-white dark:placeholder:text-slate-500"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={imageBusy}
                    onClick={() => void handleGenerateImage('create', false)}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {imageBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                    <span>Generate</span>
                  </button>
                  <button
                    type="button"
                    disabled={imageBusy || imageModel === 'local-fast-raster'}
                    onClick={() => void handleGenerateImage('edit', false)}
                    aria-label="AI Edit (online provider)"
                    title={imageModel === 'local-fast-raster'
                      ? 'Select an online image model to enable AI Edit'
                      : 'Edit current image with Gemini'}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4 text-amber-500" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={imageBusy}
                    onClick={() => void handleGenerateImage('create', true)}
                    aria-label="Remix seed"
                    title="Remix variation"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-300 cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept="image/png,image/webp,image/jpeg,image/svg+xml,image/avif,image/gif,.png,.webp,.jpg,.jpeg,.svg,.avif,.gif"
                    onChange={(e) => void handleUploadImage(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={imageBusy}
                    onClick={() => uploadInputRef.current?.click()}
                    aria-label="Upload PNG, WebP, or SVG"
                    title="Upload PNG, WebP, or SVG"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-300 cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="Image model"
                  value={imageModel}
                  onChange={(e) => {
                    const next = e.target.value as ImageModelChoice;
                    setImageModel(next);
                    if (next !== 'gemini-nano-banana-3') setImageReferenceImages([]);
                    if (next === 'gemini-nano-banana-3' && geminiSize === '512') {
                      setGeminiSize('1K');
                    }
                  }}
                  className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                >
                  <option value="local-fast-raster">Offline Procedural Raster ($0)</option>
                  {!freeOnlyMode && (
                    <>
                      <option value="gemini-3.1-flash-lite-image">Gemini 3.1 Flash Lite Image</option>
                      <option value="gemini-nano-banana-3">Gemini Nano Banana 3</option>
                    </>
                  )}
                </select>

                <select
                  aria-label="Aspect ratio"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as typeof aspectRatio)}
                  className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                >
                  <option value="1:1">1:1 Square</option>
                  <option value="16:9">16:9 Wide</option>
                  <option value="9:16">9:16 Portrait</option>
                  <option value="4:3">4:3 Card</option>
                  <option value="3:4">3:4 Tall</option>
                </select>

                {imageModel === 'local-fast-raster' ? (
                  <select
                    aria-label="Preview size"
                    value={localSize}
                    onChange={(e) => setLocalSize(Number(e.target.value) === 256 ? 256 : Number(e.target.value) === 128 ? 128 : 64)}
                    className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                  >
                    <option value={64}>64px Preview</option>
                    <option value={128}>128px Preview</option>
                    <option value={256}>256px Detail</option>
                  </select>
                ) : (
                  <select
                    aria-label="Output resolution"
                    value={imageModel === 'gemini-nano-banana-3' && geminiSize === '512' ? '1K' : geminiSize}
                    onChange={(e) => setGeminiSize(e.target.value as typeof geminiSize)}
                    className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                  >
                    {imageModel !== 'gemini-nano-banana-3' && <option value="512">512px</option>}
                    <option value="1K">1K</option>
                    <option value="2K">2K</option>
                    {imageModel === 'gemini-nano-banana-3' && <option value="4K">4K</option>}
                  </select>
                )}

                <label className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={transparentBg}
                    onChange={(e) => setTransparentBg(e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                  <span>Transparent</span>
                </label>
              </div>

              {imageModel === 'gemini-nano-banana-3' && (
                <section aria-label="Image reference inputs" className="rounded-xl border border-violet-500/30 bg-violet-500/[0.035] p-3 dark:border-violet-500/25">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Reference images</div>
                    <input
                      ref={imageReferenceUploadRef}
                      type="file"
                      accept="image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg"
                      multiple
                      onChange={(e) => void handleUploadImageReferences(e)}
                      className="hidden"
                    />
                    <button type="button" onClick={() => imageReferenceUploadRef.current?.click()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/10 px-3 text-xs font-semibold text-violet-700 hover:border-violet-500 dark:text-violet-300 cursor-pointer">
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Add References</span>
                    </button>
                  </div>
                  {imageReferenceImages.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {imageReferenceImages.map((image, index) => (
                        <div key={`${index}-${image.label}`} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-[#101725]">
                          <img src={image.dataUrl} alt={image.label} className="h-10 w-10 rounded-md object-contain bg-slate-900" />
                          <span className="max-w-24 truncate text-[11px] text-slate-600 dark:text-slate-300">{image.label}</span>
                          <button type="button" onClick={() => setImageReferenceImages((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove image reference ${index + 1}`} className="flex min-h-8 min-w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {imageModel !== 'local-fast-raster' && (
                <section aria-label="Cinematic camera controls" className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#090d16]">
                  <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">Cinematic camera controls</div>
                  <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      <span>Camera</span>
                      <select aria-label="Camera model" value={camera} onChange={(e) => setCamera(e.target.value)} className="min-h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200">
                        {CAMERA_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      <span>Lens</span>
                      <select aria-label="Camera lens" value={lens} onChange={(e) => setLens(e.target.value)} className="min-h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200">
                        {LENS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      <span>Focal length</span>
                      <select aria-label="Focal length" value={focalLengthMm} onChange={(e) => setFocalLengthMm(Number(e.target.value))} className="min-h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200">
                        {FOCAL_LENGTH_OPTIONS.map((value) => <option key={value} value={value}>{value} mm</option>)}
                      </select>
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      <span>Aperture</span>
                      <select aria-label="Aperture" value={aperture} onChange={(e) => setAperture(e.target.value)} className="min-h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200">
                        {APERTURE_OPTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
                      </select>
                    </label>
                  </div>
                </section>
              )}

              <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] bg-[length:20px_20px] p-4 dark:border-slate-800">
                <img
                  src={activeRaster.dataUrl}
                  alt={activeRaster.label}
                  className={`${
                    activeRaster.renderingMode === 'pixel-grid' ? 'pixel-crisp' : ''
                  } ${
                    (imageKind === 'scene' || imageKind === 'illustration') && activeRaster.width > activeRaster.height
                      ? 'max-h-72 w-full rounded-lg object-cover'
                      : activeRaster.width <= 128 && activeRaster.height <= 128
                        ? 'h-48 w-48 sm:h-52 sm:w-52 object-contain'
                        : 'max-h-64 max-w-full object-contain'
                  }`}
                />
                <div className="absolute bottom-2.5 left-3 rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] font-mono text-slate-200 tabular-nums">
                  {activeRaster.width}x{activeRaster.height} · {activeRaster.renderingMode === 'pixel-grid' ? 'pixel-grid' : 'smooth'} · {activeRaster.sourceLabel}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {imageKind === 'sprite' && (
                  <>
                    <button
                      type="button"
                      onClick={handleRemoveBackground}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:border-amber-500 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
                    >
                      <Eraser className="h-3.5 w-3.5" />
                      <span>Remove BG</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSegmentObjects}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:border-amber-500 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      <span>Segment</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAutoAnimate}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
                    >
                      <Clapperboard className="h-3.5 w-3.5" />
                      <span>Auto-Animate</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => handlePixelOp('outline_boost')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Outline</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePixelOp('palette_swap')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Palette className="h-3.5 w-3.5" />
                  <span>Recolor</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePixelOp('flip_x')}
                  aria-label="Flip horizontal"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  <span>Flip</span>
                </button>
                <button
                  type="button"
                  onClick={handleSendActiveImageToVideo}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300 cursor-pointer"
                >
                  <Film className="h-3.5 w-3.5" />
                  <span>Animate Video</span>
                </button>
                {imageModel !== 'local-fast-raster' && (
                  <button
                    type="button"
                    disabled={imageBusy}
                    onClick={() => void handleGenerateImage('remove_bg', false)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-700 dark:text-cyan-300 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>AI Cutout</span>
                  </button>
                )}
              </div>

              {imageNotice && (
                <div
                  role={imageNotice.tone === 'err' ? 'alert' : 'status'}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    imageNotice.tone === 'err'
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                      : imageNotice.tone === 'ok'
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                        : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <span>{imageNotice.text}</span>
                  {imageNotice.tone === 'err' && isMissingKeyMessage(imageNotice.text) && (
                    <button
                      type="button"
                      onClick={openAccountKeyVault}
                      className="min-h-8 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                    >
                      Isi Gemini API Key Akun
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Engine Binding</h2>
                <span className="text-xs text-slate-500 tabular-nums">Registry + Slots</span>
              </div>

              <label className="block text-xs text-slate-600 dark:text-slate-400">
                <span className="mb-1 block font-medium">Target slot</span>
                <select
                  value={targetSlot}
                  onChange={(e) => setTargetSlot(e.target.value as LiveGameplaySlotId)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:bg-[#090d16] dark:text-white"
                >
                  {(imageKind === 'scene' ? SCENE_SLOT_CHOICES : imageKind === 'illustration' ? [...SCENE_SLOT_CHOICES, ...SPRITE_SLOT_CHOICES] : SPRITE_SLOT_CHOICES).map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slot.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleApplyToEngine(false)}
                  className="min-h-11 flex-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white transition hover:bg-emerald-500 cursor-pointer"
                >
                  Save &amp; Apply
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPng(false)}
                  aria-label="Download PNG"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>PNG</span>
                </button>
              </div>

              {segments.length > 0 && (
                <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Segmented Parts ({segments.length})
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {segments.map((seg) => (
                      <button
                        key={seg.id}
                        type="button"
                        onClick={() => handlePickSegment(seg)}
                        className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-2 text-center hover:border-amber-500 dark:border-slate-800 dark:bg-[#090d16] cursor-pointer"
                      >
                        <img
                          src={segmentPreviewUrls[seg.id]}
                          alt={seg.roleGuess}
                          className="pixel-crisp h-12 w-12 object-contain"
                        />
                        <span className="max-w-full truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">
                          {seg.roleGuess.replace('_', ' ')}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {autoSheet && (
                <div className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Sheet ({autoSheet.clips.length} states)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDownloadPng(true)}
                      className="text-xs font-semibold text-amber-600 hover:underline dark:text-amber-400 cursor-pointer"
                    >
                      Download Sheet
                    </button>
                  </div>

                  <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] bg-[length:16px_16px] p-4 dark:border-slate-800">
                    <canvas ref={animCanvasRef} className="pixel-crisp h-24 w-24" aria-label="Animated character preview" />
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {autoSheet.clips.map((clip) => (
                      <button
                        key={clip.state}
                        type="button"
                        onClick={() => setActiveAnimState(clip.state)}
                        className={`min-h-8 rounded-md px-2 text-[11px] font-semibold transition cursor-pointer ${
                          activeAnimState === clip.state
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#090d16] dark:text-slate-300'
                        }`}
                      >
                        {ANIM_STATE_LABELS[clip.state] ?? clip.state}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleApplyToEngine(true)}
                    className="min-h-10 w-full rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                  >
                    Apply Sprite Sheet to Engine
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {section === 'music' && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Music presets">
                {MUSIC_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setMusicMode(preset.mode);
                      setMusicPrompt(preset.prompt);
                    }}
                    className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition hover:border-amber-500 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={musicPrompt}
                onChange={(e) => setMusicPrompt(e.target.value)}
                aria-label="Music generation prompt"
                placeholder="Describe tempo, instruments, genre, or vocal/instrumental mood..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 dark:border-slate-800 dark:bg-[#090d16] dark:text-white dark:placeholder:text-slate-500"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Music model"
                    value={musicModel}
                    onChange={(e) => setMusicModel(e.target.value as MusicModelChoice)}
                    className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                  >
                    <option value={OFFLINE_MUSIC_MODEL_ID}>Offline Studio Synth (Instant WAV, $0)</option>
                    {!freeOnlyMode && (
                      <>
                        <option value="lyria-3-clip-preview">Lyria 3 Clip (30s Online)</option>
                        <option value="lyria-3-pro-preview">Lyria 3 Pro (Online)</option>
                      </>
                    )}
                  </select>

                  <select
                    aria-label="Music mode"
                    value={musicMode}
                    onChange={(e) => setMusicMode(e.target.value as MungilMusicMode)}
                    className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                  >
                    <option value="bgm">Game BGM Loop</option>
                    <option value="soundtrack">Soundtrack Theme</option>
                    <option value="jingle">Victory / Event Jingle</option>
                    <option value="ambient">Ambient Soundscape</option>
                  </select>
                </div>

                <button
                  type="button"
                  disabled={musicBusy}
                  onClick={() => void handleGenerateMusic()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {musicBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Music className="h-4 w-4" />}
                  <span>Generate Music</span>
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#090d16]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Image Inspiration (Optional)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={musicUploadInputRef}
                      type="file"
                      accept="image/png,image/webp,image/jpeg,image/svg+xml,image/avif,image/gif,.png,.webp,.jpg,.jpeg,.svg,.avif,.gif"
                      onChange={(e) => void handleUploadMusicImage(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => musicUploadInputRef.current?.click()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload Image</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMusicRefImage(captureStudioRasterAsAttachedImage())}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200 cursor-pointer"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Use Studio Image</span>
                    </button>
                  </div>
                </div>

                {musicRefImage && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#101725]">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <img
                        src={musicRefImage.dataUrl}
                        alt={musicRefImage.label}
                        className="h-10 w-10 rounded-md object-contain bg-slate-900"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {musicRefImage.label}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {musicRefImage.width}x{musicRefImage.height} · PNG
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMusicRefImage(null)}
                      aria-label="Remove music reference image"
                      className="flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {musicError && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                  <span>{musicError}</span>
                  {isMissingKeyMessage(musicError) && (
                    <button
                      type="button"
                      onClick={openAccountKeyVault}
                      className="min-h-8 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                    >
                      Isi Gemini API Key Akun
                    </button>
                  )}
                </div>
              )}
              {musicNotice && !musicError && (
                <div role="status" className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-200">
                  {musicNotice}
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              {generatedMusic ? (
                <>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                        <Volume2 className="h-4 w-4 text-amber-500" />
                        <span>
                          {generatedMusic.model === OFFLINE_MUSIC_MODEL_ID
                            ? 'Offline Studio WAV'
                            : generatedMusic.model === 'lyria-3-pro-preview'
                              ? 'Lyria Pro Track'
                              : 'Lyria 30s Clip'}
                        </span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {generatedMusic.mode.toUpperCase()} · {Math.max(1, Math.round(generatedMusic.byteLength / 1024))} KB
                      </span>
                    </div>

                    <audio
                      controls
                      src={generatedMusic.audioDataUrl}
                      className="w-full"
                    />

                    {generatedMusic.lyrics && (
                      <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300">
                        {generatedMusic.lyrics}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => void handleApplyMusicToSlot('audio_bgm')}
                      className="min-h-10 flex-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white transition hover:bg-emerald-500 cursor-pointer"
                    >
                      Use as BGM
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApplyMusicToSlot('audio_sfx')}
                      className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Use as SFX
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadMusic}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{extensionForMime(generatedMusic.mimeType, 'wav').toUpperCase()}</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex min-h-60 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center dark:border-slate-800 dark:bg-[#090d16]">
                  <Music className="h-8 w-8 text-slate-400 dark:text-slate-600" />
                  <p className="mt-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                    Audio preview
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {section === 'video' && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Source text type">
                {VIDEO_KINDS.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => {
                      setVideoKind(k.id);
                      if (!videoText.trim() || VIDEO_KINDS.some((v) => v.sample === videoText)) {
                        setVideoText(k.sample);
                      }
                    }}
                    className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition cursor-pointer ${
                      videoKind === k.id
                        ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300'
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={videoText}
                onChange={(e) => setVideoText(e.target.value)}
                aria-label="Video prompt or script"
                placeholder={VIDEO_KINDS.find((k) => k.id === videoKind)?.placeholder}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 dark:border-slate-800 dark:bg-[#090d16] dark:text-white dark:placeholder:text-slate-500"
              />

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#090d16]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Animate Photo, Product, or Portrait (Offline / Online)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {VIDEO_IMAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setVideoKind(preset.kind);
                          setVideoText(preset.prompt);
                        }}
                        className="min-h-8 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                    <input
                      ref={videoUploadInputRef}
                      type="file"
                      accept="image/png,image/webp,image/jpeg,image/svg+xml,image/avif,image/gif,.png,.webp,.jpg,.jpeg,.svg,.avif,.gif"
                      onChange={(e) => void handleUploadVideoSourceImage(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => videoUploadInputRef.current?.click()}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setVideoSourceImage(captureStudioRasterAsAttachedImage()); setVideoEndImage(null); setVideoReferenceImages([]); }}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200 cursor-pointer"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Use Studio Image</span>
                    </button>
                    {videoEngine !== OFFLINE_VIDEO_MODEL_ID && (
                      <>
                        <input
                          ref={videoEndUploadInputRef}
                          type="file"
                          accept="image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg"
                          onChange={(e) => void handleUploadVideoEndImage(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => videoEndUploadInputRef.current?.click()}
                          disabled={!videoSourceImage}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 text-xs font-medium text-cyan-700 hover:border-cyan-500 disabled:opacity-40 dark:text-cyan-300 cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>Upload End Frame</span>
                        </button>
                        <input
                          ref={videoReferenceUploadInputRef}
                          type="file"
                          accept="image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg"
                          multiple
                          onChange={(e) => void handleUploadVideoReferenceImages(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => videoReferenceUploadInputRef.current?.click()}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/10 px-2.5 text-xs font-medium text-violet-700 hover:border-violet-500 dark:text-violet-300 cursor-pointer"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          <span>Upload References</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {videoSourceImage && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#101725]">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <img
                        src={videoSourceImage.dataUrl}
                        alt={videoSourceImage.label}
                        className="h-11 w-11 rounded-md object-contain bg-slate-900"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {videoSourceImage.label}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {videoSourceImage.width}x{videoSourceImage.height} · Starting frame attached
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setVideoSourceImage(null); setVideoEndImage(null); setVideoReferenceImages([]); }}
                      aria-label="Remove source image"
                      className="flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
                {videoReferenceImages.length > 0 && videoEngine !== OFFLINE_VIDEO_MODEL_ID && (
                  <div className="mt-2.5 rounded-lg border border-violet-500/30 bg-white p-2 dark:border-violet-500/25 dark:bg-[#101725]">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Reference images · {videoReferenceImages.length}/3</span>
                      <button type="button" onClick={() => setVideoReferenceImages([])} className="text-[11px] font-semibold text-violet-700 hover:underline dark:text-violet-300">Clear references</button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {videoReferenceImages.map((image, index) => (
                        <div key={`${index}-${image.label}`} className="flex items-center gap-2 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
                          <img src={image.dataUrl} alt={image.label} className="h-10 w-10 rounded-md object-contain bg-slate-900" />
                          <span className="max-w-24 truncate text-[11px] text-slate-600 dark:text-slate-300">{image.label}</span>
                          <button type="button" onClick={() => setVideoReferenceImages((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove reference image ${index + 1}`} className="flex min-h-8 min-w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400">Reference images replace start/end keyframes in this request.</p>
                  </div>
                )}
                {videoEndImage && videoEngine !== OFFLINE_VIDEO_MODEL_ID && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-cyan-500/30 bg-white p-2 dark:border-cyan-500/25 dark:bg-[#101725]">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <img src={videoEndImage.dataUrl} alt={videoEndImage.label} className="h-11 w-11 rounded-md object-contain bg-slate-900" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{videoEndImage.label}</div>
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">{videoEndImage.width}x{videoEndImage.height} · Ending frame attached</div>
                      </div>
                    </div>
                    <button type="button" onClick={() => setVideoEndImage(null)} aria-label="Remove ending frame" className="flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Video engine"
                    value={videoEngine}
                    onChange={(e) => {
                      const next = e.target.value as VideoEngineChoice;
                      setVideoEngine(next);
                      if (next === OFFLINE_VIDEO_MODEL_ID) { setVideoEndImage(null); setVideoReferenceImages([]); }
                    }}
                    className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                  >
                    <option value={OFFLINE_VIDEO_MODEL_ID}>Offline Animator (Instant WebM, $0)</option>
                    {!freeOnlyMode && <option value="gemini-omni-flash">Gemini Omni Flash (Online)</option>}
                  </select>

                  <select
                    aria-label="Video aspect ratio"
                    value={videoAspect}
                    onChange={(e) => setVideoAspect(e.target.value === '9:16' ? '9:16' : '16:9')}
                    className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                  >
                    <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Vertical</option>
                  </select>

                  <select
                    aria-label="Video duration"
                    value={videoDuration}
                    onChange={(e) => setVideoDuration(Number(e.target.value) as 3 | 5 | 8 | 12 | 15)}
                    className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                  >
                    <option value={3}>3 sec</option>
                    <option value={5}>5 sec</option>
                    <option value={8}>8 sec</option>
                    <option value={12}>12 sec</option>
                    <option value={15}>15 sec</option>
                  </select>

                  <select
                    aria-label="Video resolution"
                    value={videoResolution}
                    onChange={(e) => setVideoResolution(e.target.value as MungilVideoResolution)}
                    className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                  >
                    <option value="360p">360p · Low bandwidth</option>
                    <option value="720p">720p HD</option>
                    <option value="1080p">1080p Full HD</option>
                    <option value="4k">4K · High-end</option>
                  </select>
                </div>

                {videoBusy ? (
                  <button
                    type="button"
                    onClick={cancelVideoGeneration}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 text-xs font-bold text-rose-700 hover:bg-rose-500/20 dark:text-rose-200 whitespace-nowrap cursor-pointer tabular-nums"
                  >
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    <span>
                      {videoEngine === OFFLINE_VIDEO_MODEL_ID
                        ? `Rendering ${videoProgressPct}% (Cancel)`
                        : 'Cancel generation'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleGenerateVideo()}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 whitespace-nowrap cursor-pointer"
                  >
                    <Film className="h-4 w-4" />
                    <span>{videoSourceImage ? 'Animate Image' : 'Generate Video'}</span>
                  </button>
                )}
              </div>

              {videoError && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                  <span>{videoError}</span>
                  {isMissingKeyMessage(videoError) && (
                    <button
                      type="button"
                      onClick={openAccountKeyVault}
                      className="min-h-8 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                    >
                      Isi Gemini API Key Akun
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              {videoSrc ? (
                <>
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-black dark:border-slate-800">
                    <video
                      src={videoSrc}
                      controls
                      loop
                      playsInline
                      className="max-h-72 w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      {generatedVideo?.aspectRatio} · {generatedVideo?.duration} · {generatedVideo?.resolution}
                      {generatedVideo?.notes ? ` · ${generatedVideo.notes}` : ''}
                      {generatedVideo?.savedToRegistry ? ' · Saved' : ''}
                    </span>
                    {(generatedVideo?.dataUrl || generatedVideo?.videoUri) && (
                      <button
                        type="button"
                        onClick={() => void handleDownloadVideo()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{extensionForMime(generatedVideo?.mimeType || 'video/webm', 'webm').toUpperCase()}</span>
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex min-h-60 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center dark:border-slate-800 dark:bg-[#090d16]">
                  <Film className="h-8 w-8 text-slate-400 dark:text-slate-600" />
                  <p className="mt-2.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                    Generated video clips appear here and save to your Asset Registry.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {section === 'worlds' && (
          <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              <div className="flex flex-wrap gap-1.5">
                {PLAYABLE_WORLD_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setWorldPrompt(preset.prompt)}
                    className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:border-amber-500 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                <span className="mb-1.5 block">World prompt</span>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={worldPrompt}
                  onChange={(e) => setWorldPrompt(e.target.value)}
                  placeholder="Describe a live world with mood, lighting, terrain, and movement..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-800 dark:bg-[#090d16] dark:text-white"
                />
              </label>

              <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-[#090d16]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Starting photo (optional 16:9)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <input
                      ref={worldUploadInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUploadWorldRefImage}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => worldUploadInputRef.current?.click()}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUseStudioRasterForWorld()}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200 cursor-pointer"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Use Studio Image</span>
                    </button>
                  </div>
                </div>
                {worldRefImage && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#101725]">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={worldRefImage.dataUrl}
                        alt={worldRefImage.label}
                        className="h-10 w-16 shrink-0 rounded object-cover"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                          {worldRefImage.label}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                          16:9 · {(worldRefImage.byteLength / 1024).toFixed(1)} KB
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove world reference photo"
                      onClick={() => setWorldRefImage(null)}
                      className="flex min-h-8 min-w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                <span className="mb-1 block">World engine</span>
                <select
                  aria-label="Playable world engine"
                  value={worldEngine}
                  disabled={worldActive || worldBusy}
                  onChange={(e) => setWorldEngine(e.target.value as PlayableWorldEngineChoice)}
                  className="min-h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200"
                >
                  <option value={OFFLINE_WORLD_MODEL_ID}>Offline Interactive World (Instant + Audio, $0)</option>
                  {!freeOnlyMode && <option value={GENIE_WORLD_MODEL_ID}>Genie 4 Live World (WebRTC Online)</option>}
                </select>
              </label>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {worldActive ? (
                  <button
                    type="button"
                    data-testid="worlds-stop-btn"
                    onClick={() => void handleStopPlayableWorld()}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 text-xs font-bold text-rose-700 hover:bg-rose-500/25 dark:text-rose-200 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Stop World</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="worlds-start-btn"
                    disabled={worldBusy}
                    onClick={() => void handleStartPlayableWorld()}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
                  >
                    {worldBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
                    <span>{worldBusy ? 'Connecting...' : 'Enter Playable World'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleWorldMute}
                  aria-label={worldMuted ? 'Unmute world audio' : 'Mute world audio'}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-500 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
                >
                  {worldMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              </div>

              {worldError && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                  <span>{worldError}</span>
                  {isMissingKeyMessage(worldError) && (
                    <button
                      type="button"
                      onClick={openAccountKeyVault}
                      className="min-h-8 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                    >
                      Isi Gemini API Key Akun
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-[#070b14] dark:border-slate-800">
                <canvas
                  ref={worldCanvasRef}
                  width={640}
                  height={360}
                  data-testid="worlds-offline-canvas"
                  className={`h-full w-full block ${worldEngine === OFFLINE_WORLD_MODEL_ID ? '' : 'hidden'}`}
                />
                <video
                  ref={worldVideoRef}
                  autoPlay
                  playsInline
                  data-testid="worlds-live-video"
                  className={`h-full w-full object-contain ${worldEngine === GENIE_WORLD_MODEL_ID ? '' : 'hidden'}`}
                />
                {!worldActive && !worldBusy && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-slate-950/65 p-4 text-center">
                    <Globe className="h-8 w-8 text-amber-400" />
                    <p className="mt-2 max-w-sm text-xs font-medium text-slate-200">
                      Press Enter Playable World to explore with W/A/S/D, Arrow keys, touch buttons, and live text steering.
                    </p>
                  </div>
                )}
                {worldActive && worldEngine === OFFLINE_WORLD_MODEL_ID && (
                  <div className="pointer-events-none absolute top-2 left-2 rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] font-mono text-amber-300 tabular-nums">
                    {worldTelemetry.biome.toUpperCase()} · {worldTelemetry.distanceWalked}m · {worldTelemetry.elapsedSec}s
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span data-testid="worlds-status-text" className="font-medium truncate">
                  {worldStatus}
                </span>
                <div className="flex items-center gap-1 select-none">
                  {(
                    [
                      { key: 'key_w', label: 'W' },
                      { key: 'key_a', label: 'A' },
                      { key: 'key_s', label: 'S' },
                      { key: 'key_d', label: 'D' },
                      { key: 'arrow_left', label: '◀' },
                      { key: 'arrow_up', label: '▲' },
                      { key: 'arrow_down', label: '▼' },
                      { key: 'arrow_right', label: '▶' },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.key}
                      type="button"
                      disabled={!worldActive}
                      onPointerDown={() => holdWorldPadKey(btn.key, 'key_down')}
                      onPointerUp={() => holdWorldPadKey(btn.key, 'key_up')}
                      onPointerLeave={() => holdWorldPadKey(btn.key, 'key_up')}
                      onPointerCancel={() => holdWorldPadKey(btn.key, 'key_up')}
                      className="flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-1.5 text-[11px] font-bold text-slate-700 active:bg-amber-500 active:text-slate-950 disabled:opacity-45 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="flex flex-1 gap-2">
                  <input
                    type="text"
                    value={worldSteerText}
                    disabled={!worldActive}
                    onChange={(e) => setWorldSteerText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSteerWorldImpulse();
                      }
                    }}
                    placeholder="Steer live world (e.g. heavy rain storm, glowing sunset lanterns)..."
                    className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 disabled:opacity-50 dark:border-slate-800 dark:bg-[#090d16] dark:text-white"
                  />
                  <button
                    type="button"
                    data-testid="worlds-steer-btn"
                    disabled={!worldActive || !worldSteerText.trim()}
                    onClick={() => handleSteerWorldImpulse()}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-slate-950 disabled:opacity-45 cursor-pointer"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Steer</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['Storm & Rain', 'Sunset Lanterns', 'Aurora Snow'].map((quick) => (
                    <button
                      key={quick}
                      type="button"
                      disabled={!worldActive}
                      onClick={() => handleSteerWorldImpulse(quick)}
                      className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 hover:border-amber-500 disabled:opacity-45 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300 cursor-pointer"
                    >
                      {quick}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {section === 'concept' && (
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
          <div className="mx-auto w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#101725]">
            <div className="mb-4">
              <h1 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white sm:text-xl">Create a playable game</h1>
            </div>
            <div className="flex flex-col gap-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                <span className="mb-1.5 block">Game world &amp; hero concept</span>
                <textarea
                  rows={5}
                  maxLength={4000}
                  value={conceptPrompt}
                  onChange={(e) => setConceptPrompt(e.target.value)}
                  placeholder="Describe the game idea: hero, world, story, core mechanics, enemies, goals, atmosphere, and what makes it unique…"
                  className="min-h-28 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm leading-relaxed text-slate-900 dark:border-slate-800 dark:bg-[#090d16] dark:text-white"
                />
                <span className="mt-1 block text-right text-[10px] text-slate-400">{conceptPrompt.length}/4000 characters</span>
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  <span className="mb-1 block font-medium">Genre</span>
                  <select
                    aria-label="Game genre"
                    value={conceptGenre}
                    onChange={(e) => setConceptGenre(e.target.value as 'auto' | SupportedBlueprintGenre)}
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:bg-[#090d16] dark:text-white"
                  >
                    <option value="auto">Auto ({GAME_GENRE_LABELS[detectedGenre]})</option>
                    {GAME_GENRE_OPTIONS.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  <span className="mb-1 block font-medium">Art style</span>
                  <select
                    aria-label="Art style"
                    value={conceptStyle}
                    onChange={(e) => {
                      const nextStyle = e.target.value as ArtStyle;
                      setConceptStyle(nextStyle);
                      const mappedEngine = ART_STYLE_TO_ENGINE[nextStyle];
                      if (mappedEngine) onSelectStyle?.(mappedEngine);
                    }}
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:bg-[#090d16] dark:text-white"
                  >
                    {ART_STYLE_LIST.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  <span className="mb-1 block font-medium">Dimension</span>
                  <select
                    aria-label="Dimension"
                    value={conceptDim}
                    onChange={(e) => setConceptDim(e.target.value as '2D' | '2.5D' | '3D')}
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:bg-[#090d16] dark:text-white"
                  >
                    <option value="2.5D">2.5D Parallax</option>
                    <option value="2D">2D</option>
                    <option value="3D">3D</option>
                  </select>
                </label>

                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  <span className="mb-1 block font-medium">Seed</span>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      value={conceptSeed}
                      onChange={(e) => setConceptSeed(Number(e.target.value) || 2026)}
                      className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 dark:border-slate-800 dark:bg-[#090d16] dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setConceptSeed((s) => (s * 37 + conceptSalt + 13) % 99991)}
                      aria-label="Randomize seed"
                      className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:border-amber-500 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300 cursor-pointer"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  </div>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {conceptPipelineBusy ? (
                  <button
                    type="button"
                    onClick={() => conceptPipelineAbortRef.current?.abort()}
                    aria-label="Cancel build"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer"
                  >
                    <Square className="h-3 w-3 fill-current" /> Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRunConceptPipeline()}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Prepare
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-[#090d16]/80">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between">
                  <span className="min-w-0 text-xs font-semibold text-slate-900 dark:text-white">Generator</span>
                  <div className="inline-flex shrink-0 flex-wrap self-start rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-[#101725] sm:self-auto" role="group" aria-label="Game generator">
                    <button
                      type="button"
                      data-testid="engine-mode-ai"
                      onClick={() => { setGameGenEngine('ai_custom'); setAiGenError(null); }}
                      disabled={conceptBusy}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-[11px] font-bold transition cursor-pointer ${
                        gameGenEngine === 'ai_custom'
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      AI Custom
                    </button>
                    <button
                      type="button"
                      data-testid="engine-mode-offline-genre"
                      onClick={() => { setGameGenEngine('offline_genre'); setAiGenError(null); }}
                      disabled={conceptBusy}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-[11px] font-bold transition cursor-pointer ${
                        gameGenEngine === 'offline_genre'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      Offline Genre
                    </button>
                    <button
                      type="button"
                      data-testid="engine-mode-classic"
                      onClick={() => { setGameGenEngine('classic_engine'); setAiGenError(null); }}
                      disabled={conceptBusy}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-[11px] font-semibold transition cursor-pointer ${
                        gameGenEngine === 'classic_engine'
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <Gamepad2 className="h-3.5 w-3.5" />
                      Classic
                    </button>
                  </div>
                </div>
              </div>

              {conceptBusy && aiGenProgress && (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-slate-900 dark:text-amber-100"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <LoaderCircle className="h-4 w-4 animate-spin text-amber-500" />
                      <span>{aiGenProgress.message}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span>{(aiGenProgress.bytes / 1024).toFixed(1)} KB</span>
                      <span>{(aiGenProgress.elapsedMs / 1000).toFixed(1)}s</span>
                      <button
                        type="button"
                        onClick={() => aiGenAbortRef.current?.abort()}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-bold text-white hover:bg-rose-500 cursor-pointer"
                      >
                        <Square className="h-3 w-3 fill-current" /> Cancel
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-amber-500/20">
                    <div
                      className="h-full rounded-full bg-amber-500 transition-all duration-300"
                      style={{
                        width: `${Math.min(95, Math.max(8, (aiGenProgress.bytes / 45_000) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {aiGenError && !conceptBusy && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200"
                >
                  <p className="font-semibold">AI game generation could not complete</p>
                  <p className="mt-1 text-[11px] opacity-90">Please try again or choose another creation mode.</p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleLaunchConcept(false)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Retry AI Generate
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLaunchConcept(false, true)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                    >
                      <Wand2 className="h-3.5 w-3.5" /> Generate Offline (Same Genre)
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLaunchConcept(true)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Gamepad2 className="h-3.5 w-3.5" /> Play in Classic Engine
                    </button>
                  </div>
                </div>
              )}

              {conceptFeedback && !aiGenError && !(conceptBusy && aiGenProgress) && (
                <p role="status" aria-live="polite" className="text-[11px] text-slate-500 dark:text-slate-400">{conceptFeedback}</p>
              )}
              {conceptPipelineReport?.records.some((record) => record.kind === 'model' && record.target === '3d_humanoid' && record.status === 'succeeded') && (
                <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-current" />
                  Character model ready
                </div>
              )}
              {conceptPipelineReport?.ok && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {localLearningStatus && <span role="status" aria-live="polite" className="text-[11px] text-slate-500 dark:text-slate-400">{localLearningStatus}</span>}
                  <button
                    type="button"
                    onClick={handleSaveLearningLocally}
                    className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Save learning locally
                  </button>
                </div>
              )}
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  data-testid="build-and-play-btn"
                  onClick={() => void handleLaunchConcept(false)}
                  disabled={conceptBusy}
                  aria-busy={conceptBusy}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
                >
                  {conceptBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
                  <span>
                    {conceptBusy
                      ? gameGenEngine === 'ai_custom'
                        ? 'Generating AI Game…'
                        : 'Building…'
                      : 'Build & Play'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {savedAiGames.length > 0 && onLaunchAiGame && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Recent AI Games</h3>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{savedAiGames.length} saved locally</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {savedAiGames.map((game) => (
                  <article
                    key={game.id}
                    className="flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#090d16]/70"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">{game.title}</p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {game.genre} · {game.dimension} · v{game.version} · {(game.byteLength / 1024).toFixed(1)} KB
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onLaunchAiGame(game)}
                        className="inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                      >
                        <Play className="h-3 w-3 fill-current" /> Play
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${game.title}`}
                        onClick={() => setSavedAiGames(removeAiGameFromLibrary(game.id))}
                        className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-400 hover:text-rose-500 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          <GeneratedAssetsInspector
            conceptPrompt={conceptPrompt}
            activeStyleId={activeStyleId}
            dimension={conceptDim}
            seed={conceptSeed}
            autoGenerateSignal={autoGenerateAssetsSignal}
            onAssetApplied={onAssetApplied}
            onSelectStyle={onSelectStyle}
            onOpenSlotInStudio={(slotId, kind) => {
              setSection('images');
              handleSwitchImageKind(kind, slotId);
            }}
          />
          </div>
        )}
        {accountVaultRequested && (
          <React.Suspense fallback={<div className="rounded-xl border border-slate-200 p-3 text-xs text-slate-500 dark:border-slate-800" role="status">Loading account settings…</div>}>
            <AccountAiKeysCard compact expandTrigger={vaultExpandTrigger} />
          </React.Suspense>
        )}

      </div>
    </section>
  );
};

export default UnifiedMediaStudio;
