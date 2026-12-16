export type BiomeId = 'forest' | 'village' | 'highlands';

export type QualityPreset = 'low' | 'medium' | 'high';

export type SandboxStatus = 'title' | 'playing' | 'paused' | 'respawn' | 'victory';

export type ResourceKind = 'wood' | 'stone' | 'ore' | 'berry';

export type StructureKind = 'timber_wall' | 'timber_floor' | 'stone_wall' | 'campfire';

export type ItemId =
  | 'wood'
  | 'stone'
  | 'ore'
  | 'berry'
  | 'ration'
  | 'stone_axe'
  | 'stone_pickaxe'
  | 'timber_wall'
  | 'timber_floor'
  | 'stone_wall'
  | 'campfire';

export type HotbarSlotId =
  | 'tool_action'
  | 'timber_wall'
  | 'timber_floor'
  | 'stone_wall'
  | 'campfire'
  | 'eat_food';

export type InventoryMap = Record<ItemId, number>;

export interface CraftingRecipe {
  id: ItemId;
  name: string;
  category: 'tool' | 'building' | 'survival';
  description: string;
  yieldCount: number;
  ingredients: Partial<Record<ItemId, number>>;
}

export interface ResourceNode {
  id: string;
  kind: ResourceKind;
  biome: BiomeId;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  harvested: boolean;
  yieldItem: ItemId;
  yieldAmount: number;
}

export interface StructureBlock {
  id: string;
  kind: StructureKind;
  gridX: number;
  gridZ: number;
  x: number;
  y: number;
  z: number;
  placedByPlayer: boolean;
}

export interface WorldChunk {
  id: string;
  cx: number;
  cz: number;
  centerX: number;
  centerZ: number;
  radius: number;
  biome: BiomeId;
  nodeIds: string[];
}

export interface VillageLandmark {
  id: string;
  kind: 'cottage' | 'stall' | 'hearth' | 'signpost' | 'watchtower';
  name: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  halfW: number;
  halfD: number;
}

export interface IslandWorldData {
  seed: number;
  radius: number;
  spawnPoint: { x: number; y: number; z: number; yaw: number };
  checkpoint: { x: number; y: number; z: number };
  landmarks: VillageLandmark[];
  nodes: ResourceNode[];
  chunks: WorldChunk[];
}

export type NpcTimePhase = 'morning' | 'day' | 'evening';

export type NpcBehaviorState =
  | 'gather_morning'
  | 'tend_market'
  | 'rest_hearth'
  | 'conversing'
  | 'observing';

export interface NpcMemoryState {
  interactions: number;
  trust: number;
  giftsGiven: number;
  questIntroduced: boolean;
  questCompleted: boolean;
  lastTopic: string;
  rememberedEvents: string[];
}

export interface NpcState {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  phase: NpcTimePhase;
  behavior: NpcBehaviorState;
  mood: 'calm' | 'friendly' | 'pleased' | 'focused';
  needs: {
    energy: number;
    sociability: number;
    duty: number;
  };
  memory: NpcMemoryState;
}

export type QuestStageId = 'meet_kael' | 'gather_and_craft' | 'build_shelter' | 'report_kael' | 'completed';

export interface QuestProgressState {
  stage: QuestStageId;
  woodGathered: number;
  stoneGathered: number;
  toolsCrafted: number;
  blocksPlaced: number;
  completed: boolean;
  rewardClaimed: boolean;
}

export interface PlayerSurvivalState {
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  coyoteTimer: number;
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  food: number;
  maxFood: number;
  biome: BiomeId;
  swingTimer: number;
  hurtFlash: number;
}

export interface SandboxPerformanceMetrics {
  fps: number;
  frameTimeMs: number;
  ramMb: number | null;
  drawCalls: number;
  loadTimeMs: number;
  visibleChunks: number;
  lodTierSummary: string;
  renderScale?: number;
  powerMode?: string;
}

export interface QualityPresetSettings {
  id: QualityPreset;
  label: string;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  chunkDrawRadius: number;
  lod0Distance: number;
  lod1Distance: number;
  foliageDensity: number;
}

export interface SandboxWorldState {
  status: SandboxStatus;
  seed: number;
  worldTimeSec: number;
  dayCycleSec: number;
  qualityPreset: QualityPreset;
  island: IslandWorldData;
  player: PlayerSurvivalState;
  inventory: InventoryMap;
  selectedHotbar: HotbarSlotId;
  structures: StructureBlock[];
  removedDefaultIds: string[];
  npc: NpcState;
  quest: QuestProgressState;
  tutorialStep: number;
  tutorialDismissed: boolean;
  lastEventText: string;
  respawnTimerSec: number;
  victoryTimestampSec: number | null;
}

export interface SandboxInputState {
  moveX: number;
  moveZ: number;
  yawDelta: number;
  pitchDelta: number;
  sprint: boolean;
  jumpPressed: boolean;
}

export interface SandboxSaveSlot {
  version: 1;
  checksum: string;
  savedAt: string;
  seed: number;
  worldTimeSec: number;
  qualityPreset: QualityPreset;
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    health: number;
    stamina: number;
    food: number;
  };
  inventory: InventoryMap;
  selectedHotbar: HotbarSlotId;
  harvestedNodeIds: string[];
  structures: StructureBlock[];
  removedDefaultIds: string[];
  npc: {
    x: number;
    z: number;
    memory: NpcMemoryState;
  };
  quest: QuestProgressState;
  tutorialStep: number;
  tutorialDismissed: boolean;
}
