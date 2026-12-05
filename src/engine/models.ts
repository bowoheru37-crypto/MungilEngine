export type LanguageCode = 'id' | 'en' | 'ja' | 'ko' | 'es';

export const LANGUAGE_CODES: { code: LanguageCode; label: string }[] = [
  { code: 'id', label: 'Indonesia' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'es', label: 'Español' },
];

export type ArtStyleId =
  | 'pixel'
  | 'anime'
  | 'cartoon'
  | 'minimal'
  | 'retro'
  | 'cyberpunk'
  | 'lowpoly'
  | 'watercolor'
  | 'chibi'
  | 'isometric'
  | 'silhouette'
  | 'voxel';

export type RenderMode = '2D' | '2.5D' | '3D-Stack';
export type PhysicsMode = 'Arcade' | 'Realistic' | 'Zero-G';
export type WeatherKind = 'Cerah' | 'Hujan' | 'Salju';

export type LutGradingPresetId =
  | 'neutral'
  | 'dawn_warm'
  | 'storm_cool'
  | 'obsidian_noir'
  | 'arcade_crt';

export interface LutGradingPreset {
  id: LutGradingPresetId;
  label: string;
  warmth: number;
  saturation: number;
  tintHex: string;
}

export const LUT_PRESETS: LutGradingPreset[] = [
  { id: 'neutral', label: 'Neutral LUT', warmth: 1.0, saturation: 1.0, tintHex: '#FFFFFF' },
  { id: 'dawn_warm', label: 'Dawn 256x16', warmth: 1.15, saturation: 1.08, tintHex: '#FDE68A' },
  { id: 'storm_cool', label: 'Storm Cyan LUT', warmth: 0.85, saturation: 0.92, tintHex: '#7DD3FC' },
  { id: 'obsidian_noir', label: 'Kala Violet LUT', warmth: 0.90, saturation: 1.18, tintHex: '#C084FC' },
  { id: 'arcade_crt', label: 'Retro Phosphor LUT', warmth: 1.06, saturation: 1.25, tintHex: '#6EE7B7' },
];

export type DeviceTierId = 'auto' | 'eco' | 'mid' | 'hd';

export type GameShellState =
  | 'LANDING'
  | 'TITLE'
  | 'PLAYING'
  | 'PAUSED'
  | 'VICTORY'
  | 'GAMEOVER'
  | 'STUDIO';

export type StudioTab =
  | 'play'
  | 'scene'
  | 'agent'
  | 'arena'
  | 'assets'
  | 'generators'
  | 'controls'
  | 'art'
  | 'lab'
  | 'skills'
  | 'services'
  | 'export';

export const STUDIO_TABS: StudioTab[] = [
  'play',
  'scene',
  'agent',
  'arena',
  'assets',
  'generators',
  'controls',
  'art',
  'lab',
  'skills',
  'services',
  'export',
];

export type AiPlayMode = 'off' | 'coop' | 'autopilot';

export type PerspectiveConnectorId =
  | '2d_side_h'
  | '2d_side_v'
  | 'top_down'
  | 'isometric'
  | 'hexagonal'
  | '2_5d_parallax'
  | 'pseudo_3d_zstack'
  | 'fake_3d_raycast'
  | 'third_person'
  | 'first_person';

export type Camera3DPresetId = 'iso_fixed' | 'follow_3_4' | 'fps_raycast';

export type HybridRender5Mode =
  | 'hybrid_2_5d_billboard'
  | 'isometric_painter'
  | 'raycast_pseudo3d'
  | 'mode7_voxel'
  | 'real_3d_lowpoly';

export type VisualQualityPresetId =
  | 'pixel_retro'
  | 'mobile_eco'
  | 'smooth_hd'
  | 'vivid_glow';

export type GenreSimulationKind =
  | 'PLATFORMER'
  | 'TOPDOWN'
  | 'SHOOTER'
  | 'RUNNER'
  | 'RHYTHM'
  | 'BRAWLER'
  | 'DEFENSE'
  | 'COLLECTOR'
  | 'VISUAL_NOVEL';

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'fall'
  | 'attack'
  | 'dash'
  | 'hurt'
  | 'ko';

export const CHARACTER_ANIM_STATES: CharacterAnimState[] = [
  'idle',
  'walk',
  'jump',
  'fall',
  'attack',
  'dash',
  'hurt',
  'ko',
];

export interface ArtStyleSpec {
  id: ArtStyleId;
  name: string;
  subtitle: string;
  palette: string[];
  strokeWidth: number;
  glow: boolean;
  flatFill: boolean;
  pixelSnap: boolean;
  shaderHint: string;
}

export interface StyleOverrides {
  outline: boolean;
  shadow: boolean;
  glow: boolean;
  scanline: boolean;
  sdfOutline: boolean;
  lutPreset: LutGradingPresetId;
  strokeWidth: number;
  brightness: number;
  contrast: number;
}

export const DEFAULT_STYLE_OVERRIDES: StyleOverrides = {
  outline: true,
  shadow: true,
  glow: true,
  scanline: false,
  sdfOutline: true,
  lutPreset: 'neutral',
  strokeWidth: 2,
  brightness: 1,
  contrast: 1,
};

export interface DeviceProfile {
  requestedTier: DeviceTierId;
  activeTier: DeviceTierId;
  targetFps: number;
  dprCap: number;
  dynamicScale: number;
  shadowBlur: number;
  particleMax: number;
  powerSaveAuto: boolean;
  renderer: string;
}

export interface TouchControlConfig {
  joystickSide: 'left' | 'right';
  joystickOffsetX: number;
  joystickOffsetY: number;
  joystickDiameter: number;
  buttonSize: number;
  opacity: number;
  deadzone: number;
  haptics: boolean;
  showLabels: boolean;
}

export const DEFAULT_TOUCH_CONFIG: TouchControlConfig = {
  joystickSide: 'left',
  joystickOffsetX: 20,
  joystickOffsetY: 22,
  joystickDiameter: 116,
  buttonSize: 56,
  opacity: 0.85,
  deadzone: 0.14,
  haptics: true,
  showLabels: true,
};

export interface WorldSaveProgress {
  genreId: string;
  playerX: number;
  playerY: number;
  facing: number;
  time: number;
  collectedShards: number[];
  collectedCoins: number[];
  activeSwitches: number[];
  defeatedEnemies: number[];
  vnStep: number;
}

export interface SaveSlotData {
  version: string;
  slotId: string;
  updatedAt: string;
  gameTitle: string;
  level: number;
  hp: number;
  energy: number;
  coins: number;
  shards: number;
  score: number;
  kills: number;
  potions: number;
  styleId: string;
  checksum: string;
  worldState?: WorldSaveProgress | null;
}

export interface SaveSlotSummary {
  id: string;
  exists: boolean;
  updatedAt: string;
  level: number;
  hp: number;
  score: number;
  coins: number;
  gameTitle: string;
}

export interface AuthProfile {
  provider: string;
  uid: string;
  displayName: string;
  syncedAt: string;
}

export interface AnalyticsSummary {
  sessions: number;
  totalPlaySec: number;
  level1Clears: number;
  level2Clears: number;
  level3Clears: number;
  enemiesDefeated: number;
  shardsCollected: number;
  deaths: number;
  activeSeconds: number;
}

export interface GenreTemplate {
  id: string;
  name: string;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  styleId: ArtStyleId;
  weather: WeatherKind;
  gravityMul: number;
  speedMul: number;
  desc: string;
}

export interface AssetCatalogItem {
  id: string;
  name: string;
  category: string;
  memoryKb: number;
  desc: string;
}

export interface RepoCredit {
  tier: string;
  name: string;
  license: string;
  url: string;
  adoption: string;
}

export interface EventRuleSpec {
  id: string;
  condition: string;
  action: string;
  enabled: boolean;
}

export interface VnDialogView {
  speaker: string;
  text: string;
  step: number;
  totalSteps: number;
  choices: string[];
}

export interface HudSnapshot {
  level: number;
  levelName: string;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  coins: number;
  shards: number;
  requiredShards: number;
  switchesActive: number;
  requiredSwitches: number;
  potions: number;
  score: number;
  kills: number;
  gateUnlocked: boolean;
  fps: number;
  dynamicScale: number;
  drawCalls: number;
  culledCount: number;
  activeEntities: number;
  heapMb: number;
  bossHp: number;
  bossMaxHp: number;
  bossPhase: number;
  objective: string;
  parryFlash: boolean;
  genreId: string;
  simKind: GenreSimulationKind;
  aiMode: AiPlayMode;
  aiCompanionActive: boolean;
  aiStatusText: string;
  comboCount: number;
  waveNumber: number;
  trackDist: number;
  speedKmh: number;
  dayPhase: string;
  stamina: number;
  vnDialog: VnDialogView | null;
}

export interface GeneratedCharacterSpec {
  id: string;
  name: string;
  seed: number;
  dimension: string;
  archetype: string;
  primaryColor: string;
  cloakColor: string;
  accentColor: string;
  weapon: string;
  hpBonus: number;
  speedMul: number;
  spriteGrid: string[];
}

export interface GeneratedTrackSpec {
  seed: number;
  title: string;
  scale: string;
  bpm: number;
  leadNotes: number[];
  bassNotes: number[];
  percHits: number[];
}

export interface GeneratedSfxSpec {
  seed: number;
  name: string;
  preset: string;
  wave: OscillatorType;
  freqStart: number;
  freqEnd: number;
  durationSec: number;
  volume: number;
}

export interface CutsceneKeyframe {
  timeSec: number;
  pose: CharacterAnimState;
  xNorm: number;
  yNorm: number;
  caption: string;
  effect: string;
}

export interface GeneratedCutsceneSpec {
  seed: number;
  title: string;
  durationSec: number;
  weather: WeatherKind;
  keyframes: CutsceneKeyframe[];
  rifeFpsTarget: number;
  omniLottieJson: string;
}

export interface GeneratedTerrainPlatform {
  x: number;
  y: number;
  w: number;
}

export interface GeneratedTerrainSpec {
  seed: number;
  name: string;
  mode: string;
  biome: string;
  heights: number[];
  platforms: GeneratedTerrainPlatform[];
}

export interface GeneratedPropSpec {
  seed: number;
  name: string;
  kind: string;
  color: string;
  pixelGrid: string[];
}

export interface GeneratedImageSpriteSpec {
  seed: number;
  prompt: string;
  size: number;
  palette: string[];
  grid: string[];
}

export interface AtelierSetupSpec {
  presetId: string;
  label: string;
  tint: string;
  sy: number;
  animSpeed: number;
  animBlend: number;
  poseAnglesDeg: Record<string, number>;
  rawJson: string;
}

export interface GeneratedRig3DSpec {
  character: GeneratedCharacterSpec;
  atelier: AtelierSetupSpec;
}

export interface FsmTransitionSpec {
  from: string;
  event: string;
  to: string;
  guard: string;
}

export interface GeneratedStateMachineSpec {
  seed: number;
  kind: string;
  initialState: string;
  states: string[];
  transitions: FsmTransitionSpec[];
  bytecodePreview: string;
  riveJson: string;
  gmrDsl: string;
}

export interface GeneratedDubbingSpec {
  seed: number;
  speaker: string;
  line: string;
  lang: string;
  durationSec: number;
  pitch: number;
  rate: number;
  srtText: string;
  vttText: string;
}

export interface GeneratedPlatformTargetSpec {
  seed: number;
  target: string;
  appName: string;
  packageId: string;
  summary: string;
  configJson: string;
}

export interface Mesh3DVertex {
  x: number;
  y: number;
  z: number;
}

export interface Mesh3DTriangle {
  a: number;
  b: number;
  c: number;
  color: string;
}

export interface GeneratedMesh3DSpec {
  seed: number;
  prompt: string;
  category: string;
  sourceRepo: string;
  vertices: Mesh3DVertex[];
  triangles: Mesh3DTriangle[];
  lodCounts: [number, number, number];
  objText: string;
  gltfJson: string;
  budgetOk: boolean;
}

export interface BlueprintPrefabSpec {
  name: string;
  role: string;
  meshCategory: string;
  triCount: number;
  collider: string;
}

export interface BlueprintBudgetReport {
  targetFps: number;
  drawCallsEst: number;
  trisEst: number;
  heapMbEst: number;
  passesA70: boolean;
}

export interface GeneratedGameBlueprintSpec {
  seed: number;
  title: string;
  prompt: string;
  genreId: string;
  simKind: GenreSimulationKind;
  perspective: PerspectiveConnectorId;
  cameraPreset: Camera3DPresetId;
  hybridMode: HybridRender5Mode;
  physicsMode: PhysicsMode;
  renderMode: RenderMode;
  styleId: ArtStyleId;
  weather: WeatherKind;
  aiMode: AiPlayMode;
  repoStack: string[];
  prefabs: BlueprintPrefabSpec[];
  levelQuests: string[];
  rules: EventRuleSpec[];
  budgetReport: BlueprintBudgetReport;
  stateMachineJson: string;
  atlasSpecSummary: string;
}

export type PhysicsPresetId = 'normal' | 'bouncy' | 'heavy' | 'ghost' | 'slippery' | 'ball';
export type ColliderShapeKind = 'box' | 'circle' | 'polygon';

export interface EntityPhysicsProps {
  presetId: PhysicsPresetId;
  mass: number;
  friction: number;
  restitution: number;
  gravityScale: number;
  linearDamp: number;
  isTrigger: boolean;
  ccd: boolean;
}

export interface ColliderShapeSpec {
  kind: ColliderShapeKind;
  width: number;
  height: number;
  radius: number;
  polygonPoints: [number, number][];
}

export interface MaterialPbrProps {
  albedoHex: string;
  metallic: number;
  roughness: number;
  emissive: number;
  normalStrength: number;
  lodTier: 0 | 1 | 2;
}

export const DEFAULT_MATERIAL_PBR: MaterialPbrProps = {
  albedoHex: '#38bdf8',
  metallic: 0.25,
  roughness: 0.55,
  emissive: 0.1,
  normalStrength: 0.5,
  lodTier: 0,
};

export interface SceneEntityNode {
  id: string;
  name: string;
  kind: string;
  parentId: string | null;
  children: string[];
  x: number;
  y: number;
  localX: number;
  localY: number;
  scaleX: number;
  scaleY: number;
  localScaleX: number;
  localScaleY: number;
  rotationDeg: number;
  localRotationDeg: number;
  visible: boolean;
  physics: EntityPhysicsProps;
  collider: ColliderShapeSpec;
  material?: MaterialPbrProps;
}

export interface CollisionOverlapInfo {
  aId: string;
  aName: string;
  bId: string;
  bName: string;
  penetrationPx: number;
  isTriggerOverlap: boolean;
  near: boolean;
}

export type ArenaMode = 'solo' | 'coplay' | 'vs';
export type ArenaCoachDirective = 'Agresif' | 'Seimbang' | 'Bertahan' | 'Farming';
export type ArenaCompanionOrder = 'Ikut' | 'Serang' | 'Bertahan' | 'Ambil Item' | 'Heal';
export type ArenaDifficulty = 'Easy' | 'Normal' | 'Hard';

export interface WizardGameSpec {
  id: string;
  name: string;
  genre: string;
  sprite: string;
  characterName: string;
  preset: string;
  map: string;
  enemies: number;
  items: number;
  aiMode: string;
  difficulty: string;
  durationSec: number;
  createdAt: string;
}

export type GitHubRepoCategory =
  | 'all'
  | 'fake_3d_raycast'
  | 'mode7_voxel'
  | 'isometric_2_5d'
  | 'web_mobile_lightweight'
  | '3d_mesh_generators'
  | 'ai_game_generators';

export interface GitHubRepoPlugin {
  id: string;
  repo: string;
  url: string;
  category: GitHubRepoCategory;
  license: string;
  starsLabel: string;
  dnaPattern: string;
  supportedPerspectives: PerspectiveConnectorId[];
  recommendedHybridMode: HybridRender5Mode;
  recommendedCamera: Camera3DPresetId;
  maxDrawCallsBudget: number;
  maxTrisBudget: number;
  source: string;
}

export interface AgentSkillFile {
  filename: string;
  platform: string;
  title: string;
  summary: string;
  content: string;
}

export function createDeviceProfile(
  requestedTier: DeviceTierId,
  powerSaveAuto: boolean
): DeviceProfile {
  const activeTier: DeviceTierId =
    requestedTier === 'auto'
      ? typeof navigator !== 'undefined' && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4
        ? 'eco'
        : 'mid'
      : requestedTier;
  const targetFps = activeTier === 'eco' || powerSaveAuto ? 30 : activeTier === 'hd' ? 60 : 45;
  const dynamicScale = activeTier === 'eco' ? 0.75 : activeTier === 'hd' ? 1.0 : 0.9;
  const particleMax = activeTier === 'eco' ? 45 : activeTier === 'hd' ? 160 : 96;
  return {
    requestedTier,
    activeTier,
    targetFps,
    dprCap: activeTier === 'eco' ? 1.25 : 2.0,
    dynamicScale,
    shadowBlur: activeTier === 'eco' ? 0 : 8,
    particleMax,
    powerSaveAuto,
    renderer: 'HTML5 Canvas 2D / WebGL2',
  };
}

let idSeq = 0;
export function createUniqueId(prefix: string, existingIds: string[] = []): string {
  const known = new Set(existingIds);
  while (true) {
    idSeq += 1;
    const candidate = `${prefix}_${Date.now().toString(36)}_${idSeq.toString(36)}`;
    if (!known.has(candidate)) return candidate;
  }
}

export type CapabilityTierNumber = 0 | 1 | 2 | 3 | 4;

export type RendererBackendId =
  | 'compatibility_canvas2d'
  | 'mobile_webgl2'
  | 'highend_pbr';

export interface HardwareCapabilityReport {
  tier: CapabilityTierNumber;
  tierLabel: string;
  recommendedBackend: RendererBackendId;
  webgl2Supported: boolean;
  maxTextureSize: number;
  cpuCores: number;
  deviceMemoryGb: number;
  dpr: number;
  supportsInstancing: boolean;
  supportsFloatTextures: boolean;
  targetFps: number;
  maxEntities: number;
  maxDrawCalls: number;
  reason: string;
}

export interface AssetProvenanceEntry {
  id: string;
  kind: 'character' | 'mesh3d' | 'sprite' | 'music' | 'sfx' | 'cutscene' | 'terrain' | 'blueprint';
  name: string;
  contentHash: string;
  license: string;
  source: 'procedural-seed' | 'user-edited' | 'ai-pipeline';
  seed: number;
  dedupHits: number;
  createdAt: string;
}

export interface PipelineStageResult {
  stage: number;
  id: string;
  label: string;
  status: 'passed' | 'repaired' | 'failed';
  detail: string;
  durationMs: number;
}

export interface MultiAgentPipelineRun {
  runId: string;
  prompt: string;
  seed: number;
  schemaValid: boolean;
  repairedCount: number;
  qaPassed: boolean;
  stages: PipelineStageResult[];
  blueprint: GeneratedGameBlueprintSpec;
  generatedEntities: SceneEntityNode[];
  provenance: AssetProvenanceEntry[];
  createdAt: string;
}

