import type { GameSpecV2 } from './gameSpecV2.ts';

export type ArtStyleId =
  | 'pixel'
  | 'retro'
  | 'anime'
  | 'clay'
  | 'cyberpunk'
  | 'dark'
  | 'flat'
  | 'vector'
  | 'watercolor'
  | 'isometric'
  | 'raycast'
  | 'realistis'
  | 'lowpoly';

export type CharacterAnimState = 'idle' | 'walk' | 'attack' | 'dash' | 'jump' | 'hurt' | 'heal' | 'ko';

export type StudioTab = 'play' | 'forge' | 'inspector' | 'assets' | 'library';

export type RenderMode = '2D' | '2.5D' | 'Isometric' | 'Pseudo3D' | '3D';

export type PhysicsMode = 'Arcade' | 'Platformer' | 'TopDown' | 'Isometric' | 'RigidBodyLite';

export type PerspectiveConnectorId =
  | '2d_side'
  | '2d_topdown'
  | '2_5d_parallax'
  | 'isometric_tile'
  | 'hexagonal_grid'
  | 'pseudo3d_raycast'
  | 'first_person_3d'
  | 'third_person_3d';

export interface DeviceProfile {
  activeTier: 'eco' | 'balanced' | 'hd';
  deviceMemoryGb: number;
  cpuCores: number;
  renderer: 'Canvas' | 'WebGL2' | 'WebGPU';
  targetFps: 30 | 60;
  renderScale: number;
}

export type ArenaMode = 'solo' | 'coplay' | 'vs';
export type ArenaDifficulty = 'Easy' | 'Normal' | 'Hard';
export type ArenaCoachDirective = 'Seimbang' | 'Agresif' | 'Bertahan' | 'Farming';
export type ArenaCompanionOrder = 'Ikut' | 'Serang' | 'Bertahan' | 'Heal' | 'Ambil Item';

export interface WizardGameSpec {
  title?: string;
  genre?: string;
  styleId?: ArtStyleId;
  map?: string;
  characterName?: string;
  difficulty?: ArenaDifficulty;
  enemies?: number;
  items?: number;
}

export type PhysicsPresetId = 'Default' | 'Bouncy' | 'Heavy' | 'Ghost' | 'Slippery';
export type CollisionShapeKind = 'aabb' | 'circle' | 'capsule';

export interface EntityPhysicsConfig {
  preset: PhysicsPresetId;
  shape: CollisionShapeKind;
  width: number;
  height: number;
  radius: number;
  mass: number;
  restitution: number;
  friction: number;
  gravityScale: number;
  isTrigger: boolean;
  linearDamping: number;
}

export interface SceneEntityNode {
  id: string;
  name: string;
  kind: 'player' | 'enemy' | 'prop' | 'trigger' | 'light' | 'platform';
  x: number;
  y: number;
  z?: number;
  scale: number;
  rotationDeg: number;
  visible: boolean;
  physics: EntityPhysicsConfig;
  tag?: string;
}

export interface EventSheetRule {
  id: string;
  event: string;
  condition: string;
  action: string;
  enabled: boolean;
}

export type CameraPerspective =
  | 'side_scrolling'
  | 'top_down'
  | 'isometric'
  | 'first_person'
  | 'third_person'
  | 'portrait_bust'
  | 'orthographic_2_5d';

export type ArtStyle =
  | 'pixel_art'
  | 'retro_8bit'
  | 'anime_cel'
  | 'clay_pastel'
  | 'cyberpunk_neon'
  | 'dark_gothic'
  | 'flat_vector'
  | 'watercolor_hand'
  | 'isometric_tactical'
  | 'lowpoly_3d'
  | 'semi_realistic_pbr'
  | 'retro_raycast';

export type SkillMovement =
  | 'idle_guard'
  | 'dash_slash'
  | 'aerial_leap'
  | 'arcane_cast'
  | 'stealth_roll'
  | 'heavy_slam'
  | 'ranged_volley';

export type BehavioralStyle =
  | 'heroic_guardian'
  | 'agile_trickster'
  | 'stoic_tank'
  | 'tactical_support'
  | 'feral_hunter'
  | 'mystic_sage';

export type CameraAnglePreset =
  | 'eye_level_hero'
  | 'low_angle_dramatic'
  | 'high_three_quarter'
  | 'dutch_action_tilt'
  | 'over_shoulder_dynamic'
  | 'wide_establishing';

export type LightingBiasPreset =
  | 'golden_rim_chiaroscuro'
  | 'cool_moonlit_backlight'
  | 'emerald_canopy_dappled'
  | 'neon_cyber_keylight'
  | 'amber_lantern_underlight'
  | 'overcast_soft_ambient';

export type BrushTechniquePreset =
  | 'crisp_pixel_dither'
  | 'cel_ink_halftone'
  | 'painterly_impasto'
  | 'gouache_wash_grain'
  | 'etched_crosshatch'
  | 'faceted_lowpoly_bake';

export interface MultiPassPromptStep {
  pass: number;
  stage: string;
  directive: string;
}

export interface GenerationContext {
  CameraPerspective: CameraPerspective;
  ArtStyle: ArtStyle;
  SkillMovement: SkillMovement;
  BehavioralStyle: BehavioralStyle;
  DressStyle: string;
  HairStyle: string;
  DimensionMode: '2D' | '2.5D' | '3D';
  ColorMood?: string;
  CameraAngle?: CameraAnglePreset;
  LightingBias?: LightingBiasPreset;
  BrushTechnique?: BrushTechniquePreset;
  StylisticSalt?: number;
  PromptPassTrace?: MultiPassPromptStep[];
}

export interface AgentRoleLog {
  role: 'Creative Director' | 'Art Lead' | 'Lead Engineer' | 'QA Tester';
  topic: string;
  summary: string;
}

export interface BuildHistoryEntry {
  id: string;
  title: string;
  genreId: string;
  drawCallsEst: number;
  trisEst: number;
  ramMbEst: number;
  passedGate: boolean;
  createdAt: string;
}

export interface BuildTicket {
  id: string;
  title: string;
  severity: 'info' | 'warn' | 'critical';
  status: 'open' | 'resolved';
  targetTab: StudioTab;
  metric: string;
  createdAt: string;
}

export interface PreBuildValidationItem {
  id: string;
  label: string;
  metric: string;
  target: string;
  passed: boolean;
}

export interface PreBuildValidationReport {
  readyForRelease: boolean;
  passedCount: number;
  totalCount: number;
  checks: PreBuildValidationItem[];
}

export interface GameBlueprint {
  seed: number;
  title: string;
  genreId: string;
  styleId: ArtStyleId;
  cameraPreset: string;
  levelQuests: string[];
  rules: EventSheetRule[];
  prefabs: SceneEntityNode[];
  budgetReport: {
    drawCallsEst: number;
    trisEst: number;
    ramMbEst: number;
    passesA70: boolean;
  };
  customVariation?: {
    variationIndex: number;
    mechanicTwist: string;
  };
  gameSpecV2?: GameSpecV2;
  adaptiveGamePlan?: import('./adaptiveGamePipeline.ts').AdaptiveGamePlan;
  productionCompile?: import('./gameProductionCompiler.ts').GameProductionCompileResult;
  fusedEngines?: string[];
  generationContext?: GenerationContext;
  conceptDiversification?: import('./conceptDiversifier.ts').ConceptDiversificationPackage;
  /** Verified Mungil MBIN2/WAT/C99 kernel artifact attached during game generation. */
  proceduralKernel?: import('./proceduralKernel.ts').ProceduralKernelArtifact;
}

export interface MultiAgentRunResult {
  seed: number;
  prompt: string;
  gdd: {
    title: string;
    genre: string;
    premise: string;
    coreLoop: string[];
    winCondition: string;
    lossCondition: string;
    quests: string[];
  };
  styleBible: {
    styleId: ArtStyleId;
    palette: string[];
    lightingModel: string;
    cameraPreset: string;
    shaderTag: string;
    maxDrawCalls: number;
  };
  blueprint: GameBlueprint;
  fsmMovement: {
    id: string;
    kind: 'movement' | 'behavior';
    states: string[];
    transitions: Array<{ from: string; to: string; condition: string }>;
  };
  fsmBehavior: {
    id: string;
    kind: 'movement' | 'behavior';
    states: string[];
    transitions: Array<{ from: string; to: string; condition: string }>;
  };
  validation: PreBuildValidationReport;
  agentLogs: AgentRoleLog[];
  eventBusTraces: string[];
  generatedAt: string;
  orchestrationMessages?: Array<{
    id: string;
    fromRole: string;
    toRole: string;
    layerIndex: number;
    intent: string;
    checksum: string;
  }>;
  layerAssignments?: Array<{
    layer: number;
    name: string;
    ownerRole: AgentRoleLog['role'];
    status: 'validated' | 'refined';
  }>;
  feedbackLoops?: Array<{
    stage: string;
    attempt: number;
    passed: boolean;
    adjustments: string[];
  }>;
  gameSpecV2?: GameSpecV2;
  productionCompile?: import('./gameProductionCompiler.ts').GameProductionCompileResult;
  fusedEngines?: string[];
}
