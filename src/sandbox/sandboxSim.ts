import { computeChecksum } from '../engine/bytecode';
import { safeJsonStorageRead, safeJsonStorageWrite } from '../engine/runtime/core';
import { createInitialNpcState, evaluateWorldQuestState, stepNpcController } from './npcAi';
import type {
  CraftingRecipe,
  InventoryMap,
  ItemId,
  QualityPreset,
  ResourceNode,
  SandboxInputState,
  SandboxSaveSlot,
  SandboxWorldState,
  StructureBlock,
  StructureKind,
} from './types';
import {
  ISLAND_RADIUS,
  createSeededIsland,
  getRegionAt,
  groundHeightAt,
  normalizeSeed,
} from './worldGen';

export const SANDBOX_SAVE_STORAGE_KEY = 'mungil_sandbox_save_v1';
export const VOXEL_GRID_SIZE = 1.5;

export const CRAFTING_RECIPES: CraftingRecipe[] = [
  {
    id: 'stone_axe',
    name: 'Stone Axe',
    category: 'tool',
    description: 'Chops Forest trees in 1-2 swings and grants +1 bonus Wood.',
    yieldCount: 1,
    ingredients: { wood: 2, stone: 2 },
  },
  {
    id: 'stone_pickaxe',
    name: 'Stone Pickaxe',
    category: 'tool',
    description: 'Breaks Highland stone and ore veins faster with bonus yield.',
    yieldCount: 1,
    ingredients: { wood: 2, stone: 3 },
  },
  {
    id: 'timber_wall',
    name: 'Timber Wall (x2)',
    category: 'building',
    description: 'Sturdy timber shelter wall block snap-placed on the island.',
    yieldCount: 2,
    ingredients: { wood: 2 },
  },
  {
    id: 'timber_floor',
    name: 'Timber Floor (x2)',
    category: 'building',
    description: 'Raised wooden deck tile for village paths or camps.',
    yieldCount: 2,
    ingredients: { wood: 2 },
  },
  {
    id: 'stone_wall',
    name: 'Stone Block (x2)',
    category: 'building',
    description: 'Solid highland masonry block for cottages or watchwalls.',
    yieldCount: 2,
    ingredients: { stone: 2 },
  },
  {
    id: 'campfire',
    name: 'Campfire',
    category: 'building',
    description: 'Warm hearth block that slowly restores health when nearby.',
    yieldCount: 1,
    ingredients: { wood: 2, stone: 1 },
  },
  {
    id: 'ration',
    name: 'Campfire Ration',
    category: 'survival',
    description: 'Restores +45 Food and +20 Health on use.',
    yieldCount: 1,
    ingredients: { berry: 2, wood: 1 },
  },
];

export function createEmptyInventory(): InventoryMap {
  return {
    wood: 0,
    stone: 0,
    ore: 0,
    berry: 2,
    ration: 1,
    stone_axe: 0,
    stone_pickaxe: 0,
    timber_wall: 0,
    timber_floor: 0,
    stone_wall: 0,
    campfire: 0,
  };
}

export function createSandboxWorld(
  rawSeed: number | string = 4207,
  qualityPreset: QualityPreset = 'medium',
  startPlaying = false
): SandboxWorldState {
  const seed = normalizeSeed(rawSeed);
  const island = createSeededIsland(seed);

  const starterStructures: StructureBlock[] = [
    {
      id: 'default_dock_1',
      kind: 'timber_floor',
      gridX: 0,
      gridZ: 6,
      x: 0,
      y: groundHeightAt(seed, 0, 9),
      z: 9,
      placedByPlayer: false,
    },
    {
      id: 'default_hearth_wall',
      kind: 'stone_wall',
      gridX: -2,
      gridZ: -3,
      x: -3,
      y: groundHeightAt(seed, -3, -4.5),
      z: -4.5,
      placedByPlayer: false,
    },
  ];

  return {
    status: startPlaying ? 'playing' : 'title',
    seed,
    worldTimeSec: 18, // Start at pleasant sunlit morning
    dayCycleSec: 240,
    qualityPreset,
    island,
    player: {
      x: island.spawnPoint.x,
      y: island.spawnPoint.y,
      z: island.spawnPoint.z,
      vy: 0,
      yaw: island.spawnPoint.yaw,
      pitch: 0.24,
      grounded: true,
      coyoteTimer: 0,
      health: 100,
      maxHealth: 100,
      stamina: 100,
      maxStamina: 100,
      food: 88,
      maxFood: 100,
      biome: getRegionAt(island.spawnPoint.x, island.spawnPoint.z),
      swingTimer: 0,
      hurtFlash: 0,
    },
    inventory: createEmptyInventory(),
    selectedHotbar: 'tool_action',
    structures: starterStructures,
    removedDefaultIds: [],
    npc: createInitialNpcState(seed),
    quest: {
      stage: 'meet_kael',
      woodGathered: 0,
      stoneGathered: 0,
      toolsCrafted: 0,
      blocksPlaced: 0,
      completed: false,
      rewardClaimed: false,
    },
    tutorialStep: 0,
    tutorialDismissed: false,
    lastEventText: 'Explore Forest (West) & Highlands (NE), craft a Stone Axe, build 2 blocks, and speak with Kael.',
    respawnTimerSec: 0,
    victoryTimestampSec: null,
  };
}

export function canCraftRecipe(world: SandboxWorldState, recipeId: ItemId): boolean {
  const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return false;
  for (const [item, qty] of Object.entries(recipe.ingredients)) {
    if ((world.inventory[item as ItemId] ?? 0) < (qty ?? 0)) {
      return false;
    }
  }
  return true;
}

export function craftRecipe(world: SandboxWorldState, recipeId: ItemId): { ok: boolean; message: string } {
  const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { ok: false, message: 'Unknown recipe.' };
  if (!canCraftRecipe(world, recipeId)) {
    return { ok: false, message: `Missing ingredients for ${recipe.name}.` };
  }
  for (const [item, qty] of Object.entries(recipe.ingredients)) {
    world.inventory[item as ItemId] -= qty ?? 0;
  }
  world.inventory[recipe.id] += recipe.yieldCount;

  // Auto-select newly crafted building block when applicable
  if (
    recipe.id === 'timber_wall' ||
    recipe.id === 'timber_floor' ||
    recipe.id === 'stone_wall' ||
    recipe.id === 'campfire'
  ) {
    world.selectedHotbar = recipe.id;
  }

  evaluateWorldQuestState(world);
  if (world.tutorialStep < 2 && recipe.category === 'tool') {
    world.tutorialStep = 2;
  }
  world.lastEventText = `Crafted ${recipe.name}!`;
  return { ok: true, message: world.lastEventText };
}

export function eatFoodItem(world: SandboxWorldState, preferred?: 'ration' | 'berry'): { ok: boolean; message: string } {
  const target: 'ration' | 'berry' | null =
    preferred && world.inventory[preferred] > 0
      ? preferred
      : world.inventory.ration > 0
        ? 'ration'
        : world.inventory.berry > 0
          ? 'berry'
          : null;

  if (!target) {
    return { ok: false, message: 'No berries or rations left in inventory.' };
  }

  world.inventory[target] -= 1;
  if (target === 'ration') {
    world.player.food = Math.min(world.player.maxFood, world.player.food + 45);
    world.player.health = Math.min(world.player.maxHealth, world.player.health + 20);
    world.lastEventText = 'Ate Campfire Ration (+45 Food, +20 HP)';
  } else {
    world.player.food = Math.min(world.player.maxFood, world.player.food + 18);
    world.player.health = Math.min(world.player.maxHealth, world.player.health + 8);
    world.lastEventText = 'Ate Forest Berries (+18 Food, +8 HP)';
  }
  return { ok: true, message: world.lastEventText };
}

export function findNearestInteractableNode(world: SandboxWorldState, maxDist = 4.2): ResourceNode | null {
  let best: ResourceNode | null = null;
  let bestDist = maxDist;
  for (const node of world.island.nodes) {
    if (node.harvested) continue;
    const d = Math.hypot(node.x - world.player.x, node.z - world.player.z);
    if (d <= bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}

export function harvestNode(
  world: SandboxWorldState,
  targetNode?: ResourceNode | null
): { ok: boolean; harvested: boolean; yieldItem?: ItemId; yieldAmount?: number; message: string } {
  const node = targetNode ?? findNearestInteractableNode(world, 4.4);
  if (!node || node.harvested) {
    return { ok: false, harvested: false, message: 'Move closer to a tree, rock, berry bush, or ore vein.' };
  }
  if (world.player.stamina < 6) {
    return { ok: false, harvested: false, message: 'Low stamina! Pause sprinting to recover.' };
  }

  world.player.stamina = Math.max(0, world.player.stamina - 7);
  world.player.swingTimer = 0.28;
  world.player.yaw = Math.atan2(node.x - world.player.x, node.z - world.player.z);

  const hasAxe = world.inventory.stone_axe > 0;
  const hasPick = world.inventory.stone_pickaxe > 0;
  let damage = 1;
  let bonus = 0;

  if (node.kind === 'wood' && hasAxe) {
    damage = 2;
    bonus = 1;
  } else if ((node.kind === 'stone' || node.kind === 'ore') && hasPick) {
    damage = 2;
    bonus = 1;
  }

  node.hp = Math.max(0, node.hp - damage);
  if (node.hp > 0) {
    world.lastEventText = `Striking ${node.kind} (${node.hp}/${node.maxHp} left)`;
    return { ok: true, harvested: false, message: world.lastEventText };
  }

  node.harvested = true;
  const amount = node.yieldAmount + bonus;
  world.inventory[node.yieldItem] += amount;

  if (node.yieldItem === 'wood') {
    world.quest.woodGathered += amount;
  } else if (node.yieldItem === 'stone') {
    world.quest.stoneGathered += amount;
  }
  if (world.tutorialStep < 1) {
    world.tutorialStep = 1;
  }
  evaluateWorldQuestState(world);
  world.lastEventText = `+${amount} ${node.yieldItem} gathered!`;
  return {
    ok: true,
    harvested: true,
    yieldItem: node.yieldItem,
    yieldAmount: amount,
    message: world.lastEventText,
  };
}

export function getPlacementPreviewCoords(
  world: SandboxWorldState,
  reachMeters = 2.6
): { gridX: number; gridZ: number; x: number; y: number; z: number } {
  const rawX = world.player.x + Math.sin(world.player.yaw) * reachMeters;
  const rawZ = world.player.z + Math.cos(world.player.yaw) * reachMeters;
  const gridX = Math.round(rawX / VOXEL_GRID_SIZE);
  const gridZ = Math.round(rawZ / VOXEL_GRID_SIZE);
  const x = gridX * VOXEL_GRID_SIZE;
  const z = gridZ * VOXEL_GRID_SIZE;
  const y = groundHeightAt(world.seed, x, z);
  return { gridX, gridZ, x, y, z };
}

export function placeStructureBlock(
  world: SandboxWorldState,
  kind: StructureKind,
  customX?: number,
  customZ?: number
): { ok: boolean; block?: StructureBlock; message: string } {
  if (world.inventory[kind] <= 0) {
    return { ok: false, message: `No ${kind.replace('_', ' ')} in inventory. Craft more in Bag.` };
  }

  const preview =
    typeof customX === 'number' && typeof customZ === 'number'
      ? {
          gridX: Math.round(customX / VOXEL_GRID_SIZE),
          gridZ: Math.round(customZ / VOXEL_GRID_SIZE),
          x: Math.round(customX / VOXEL_GRID_SIZE) * VOXEL_GRID_SIZE,
          z: Math.round(customZ / VOXEL_GRID_SIZE) * VOXEL_GRID_SIZE,
          y: groundHeightAt(
            world.seed,
            Math.round(customX / VOXEL_GRID_SIZE) * VOXEL_GRID_SIZE,
            Math.round(customZ / VOXEL_GRID_SIZE) * VOXEL_GRID_SIZE
          ),
        }
      : getPlacementPreviewCoords(world);

  if (preview.y < 0.2) {
    return { ok: false, message: 'Cannot build in deep ocean water.' };
  }
  if (Math.hypot(preview.x - world.player.x, preview.z - world.player.z) < 0.95 && kind !== 'timber_floor') {
    return { ok: false, message: 'Step slightly back before placing a solid wall block.' };
  }

  const occupied = world.structures.some(
    (s) => s.gridX === preview.gridX && s.gridZ === preview.gridZ
  );
  if (occupied) {
    return { ok: false, message: 'A structure already occupies that tile.' };
  }

  world.inventory[kind] -= 1;
  const block: StructureBlock = {
    id: `blk_${preview.gridX}_${preview.gridZ}_${Date.now().toString(36).slice(-4)}`,
    kind,
    gridX: preview.gridX,
    gridZ: preview.gridZ,
    x: preview.x,
    y: preview.y,
    z: preview.z,
    placedByPlayer: true,
  };
  world.structures.push(block);
  if (world.tutorialStep < 3) {
    world.tutorialStep = 3;
  }
  evaluateWorldQuestState(world);
  world.lastEventText = `Built ${kind.replace('_', ' ')}!`;
  return { ok: true, block, message: world.lastEventText };
}

export function removeNearestStructure(
  world: SandboxWorldState,
  targetId?: string
): { ok: boolean; message: string } {
  let idx = -1;
  if (targetId) {
    idx = world.structures.findIndex((s) => s.id === targetId);
  } else {
    let bestDist = 4.6;
    world.structures.forEach((s, i) => {
      const d = Math.hypot(s.x - world.player.x, s.z - world.player.z);
      if (d < bestDist) {
        bestDist = d;
        idx = i;
      }
    });
  }

  if (idx < 0) {
    return { ok: false, message: 'No nearby structure to dismantle.' };
  }

  const removed = world.structures[idx]!;
  world.structures.splice(idx, 1);
  if (!removed.placedByPlayer && !world.removedDefaultIds.includes(removed.id)) {
    world.removedDefaultIds.push(removed.id);
  }
  // Refund block directly to inventory
  world.inventory[removed.kind] += 1;
  evaluateWorldQuestState(world);
  world.lastEventText = `Dismantled ${removed.kind.replace('_', ' ')} (returned to inventory).`;
  return { ok: true, message: world.lastEventText };
}

export function triggerPlayerHazardDamage(world: SandboxWorldState, amount: number, reason: string): void {
  if (world.status !== 'playing') return;
  world.player.health = Math.max(0, world.player.health - Math.max(0, amount));
  world.player.hurtFlash = 0.35;
  world.lastEventText = `${reason} (-${Math.round(amount)} HP)`;
  if (world.player.health <= 0) {
    world.status = 'respawn';
    world.respawnTimerSec = 2.0;
    world.lastEventText = 'You collapsed! Recovering at Village Checkpoint...';
  }
}

export function confirmRespawnAtCheckpoint(world: SandboxWorldState): void {
  const cp = world.island.checkpoint;
  world.player.x = cp.x;
  world.player.z = cp.z + 2.2;
  world.player.y = groundHeightAt(world.seed, world.player.x, world.player.z);
  world.player.vy = 0;
  world.player.grounded = true;
  world.player.health = world.player.maxHealth;
  world.player.stamina = world.player.maxStamina;
  world.player.food = Math.max(60, world.player.food);
  world.player.hurtFlash = 0;
  world.player.biome = getRegionAt(world.player.x, world.player.z);
  world.respawnTimerSec = 0;
  world.status = 'playing';
  world.lastEventText = 'Respawned at Village Hearth with carried inventory intact.';
}

export function stepSandboxWorld(
  world: SandboxWorldState,
  rawDt: number,
  input: SandboxInputState
): void {
  const dt = Math.max(0, Math.min(0.05, rawDt));

  if (world.status === 'respawn') {
    world.respawnTimerSec = Math.max(0, world.respawnTimerSec - dt);
    if (world.respawnTimerSec <= 0) {
      confirmRespawnAtCheckpoint(world);
    }
    return;
  }

  if (world.status !== 'playing' && world.status !== 'victory') return;

  world.worldTimeSec += dt;
  const p = world.player;
  p.swingTimer = Math.max(0, p.swingTimer - dt);
  p.hurtFlash = Math.max(0, p.hurtFlash - dt);

  // Camera yaw/pitch updates
  if (Number.isFinite(input.yawDelta)) {
    p.yaw += input.yawDelta;
  }
  if (Number.isFinite(input.pitchDelta)) {
    p.pitch = Math.max(0.08, Math.min(0.95, p.pitch + input.pitchDelta));
  }

  // Movement vector aligned with camera yaw
  const inLen = Math.hypot(input.moveX, input.moveZ);
  let moveWorldX = 0;
  let moveWorldZ = 0;
  const isSprinting = input.sprint && inLen > 0.1 && p.stamina > 4;

  if (inLen > 0.05) {
    const nx = input.moveX / Math.max(1, inLen);
    const nz = input.moveZ / Math.max(1, inLen);
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    // Forward vector is (sinY, cosY); right vector is (-cosY, sinY)
    moveWorldX = -nz * sinY - nx * cosY;
    moveWorldZ = -nz * cosY + nx * sinY;
  }

  const baseSpeed = isSprinting ? 9.4 : 6.2;
  const nextX = p.x + moveWorldX * baseSpeed * dt;
  const nextZ = p.z + moveWorldZ * baseSpeed * dt;

  // Check island boundary + solid landmarks/walls collision
  const clampedR = Math.hypot(nextX, nextZ);
  let blocked = clampedR > ISLAND_RADIUS - 3;

  if (!blocked) {
    for (const lm of world.island.landmarks) {
      if (lm.kind === 'signpost' || lm.kind === 'hearth') continue;
      if (Math.abs(nextX - lm.x) < lm.halfW + 0.55 && Math.abs(nextZ - lm.z) < lm.halfD + 0.55) {
        blocked = true;
        break;
      }
    }
  }
  if (!blocked) {
    for (const blk of world.structures) {
      if (blk.kind === 'timber_floor' || blk.kind === 'campfire') continue;
      if (Math.abs(nextX - blk.x) < 0.95 && Math.abs(nextZ - blk.z) < 0.95 && p.y < blk.y + 1.2) {
        blocked = true;
        break;
      }
    }
  }

  if (!blocked) {
    const curH = groundHeightAt(world.seed, p.x, p.z);
    const nextH = groundHeightAt(world.seed, nextX, nextZ);
    const stepDelta = nextH - curH;
    // Allow smooth stair/slope traversal while preventing clipping straight through steep cliff walls
    if (stepDelta <= 1.15 || !p.grounded) {
      p.x = nextX;
      p.z = nextZ;
    }
  }

  // Gravity & Jump with Coyote Time
  const groundY = groundHeightAt(world.seed, p.x, p.z);
  if (p.grounded) {
    p.coyoteTimer = 0.1;
  } else {
    p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
  }

  if (input.jumpPressed && p.coyoteTimer > 0 && p.stamina >= 6) {
    p.vy = 8.4;
    p.grounded = false;
    p.coyoteTimer = 0;
    p.stamina = Math.max(0, p.stamina - 6);
  }

  const prevVy = p.vy;
  p.vy -= 21.0 * dt;
  p.y += p.vy * dt;

  if (p.y <= groundY) {
    // Fall damage from heavy cliff drops
    if (!p.grounded && prevVy < -13.8) {
      const dmg = Math.round((-prevVy - 13.8) * 6.5);
      if (dmg > 0) {
        triggerPlayerHazardDamage(world, dmg, 'Highland fall impact');
      }
    }
    p.y = groundY;
    p.vy = 0;
    p.grounded = true;
  } else {
    p.grounded = false;
  }

  p.biome = getRegionAt(p.x, p.z);

  // Survival mechanics: Stamina, Food depletion, Starvation/Campfire warmth
  if (isSprinting) {
    p.stamina = Math.max(0, p.stamina - 16 * dt);
    p.food = Math.max(0, p.food - 0.55 * dt);
  } else {
    p.stamina = Math.min(p.maxStamina, p.stamina + (p.food > 15 ? 14 : 6) * dt);
    p.food = Math.max(0, p.food - 0.16 * dt);
  }

  if (p.food <= 0.01) {
    triggerPlayerHazardDamage(world, 2.5 * dt, 'Starvation');
  } else {
    // Gentle hearth or campfire warmth regeneration when fed
    const nearHearth = Math.hypot(p.x - world.island.checkpoint.x, p.z - world.island.checkpoint.z) < 4.5;
    const nearCampfire = world.structures.some(
      (s) => s.kind === 'campfire' && Math.hypot(p.x - s.x, p.z - s.z) < 4.5
    );
    if ((nearHearth || nearCampfire) && p.food >= 35 && p.health < p.maxHealth) {
      p.health = Math.min(p.maxHealth, p.health + 2.2 * dt);
    }
  }

  stepNpcController(world, dt);
}

export function serializeSandboxWorld(world: SandboxWorldState): SandboxSaveSlot {
  const harvestedNodeIds = world.island.nodes.filter((n) => n.harvested).map((n) => n.id);
  const body = {
    version: 1 as const,
    savedAt: new Date().toISOString(),
    seed: world.seed,
    worldTimeSec: world.worldTimeSec,
    qualityPreset: world.qualityPreset,
    player: {
      x: Number(world.player.x.toFixed(3)),
      y: Number(world.player.y.toFixed(3)),
      z: Number(world.player.z.toFixed(3)),
      yaw: Number(world.player.yaw.toFixed(4)),
      pitch: Number(world.player.pitch.toFixed(4)),
      health: Number(world.player.health.toFixed(2)),
      stamina: Number(world.player.stamina.toFixed(2)),
      food: Number(world.player.food.toFixed(2)),
    },
    inventory: { ...world.inventory },
    selectedHotbar: world.selectedHotbar,
    harvestedNodeIds,
    structures: world.structures.map((s) => ({ ...s })),
    removedDefaultIds: [...world.removedDefaultIds],
    npc: {
      x: Number(world.npc.x.toFixed(3)),
      z: Number(world.npc.z.toFixed(3)),
      memory: {
        ...world.npc.memory,
        rememberedEvents: [...world.npc.memory.rememberedEvents],
      },
    },
    quest: { ...world.quest },
    tutorialStep: world.tutorialStep,
    tutorialDismissed: world.tutorialDismissed,
  };
  const payloadStr = JSON.stringify(body);
  return {
    ...body,
    checksum: computeChecksum(payloadStr),
  };
}

export function restoreSandboxWorldFromSlot(
  slot: SandboxSaveSlot,
  startPlaying = true
): SandboxWorldState {
  const world = createSandboxWorld(slot.seed, slot.qualityPreset, startPlaying);
  world.worldTimeSec = slot.worldTimeSec;

  world.player.x = slot.player.x;
  world.player.y = slot.player.y;
  world.player.z = slot.player.z;
  world.player.yaw = slot.player.yaw;
  world.player.pitch = slot.player.pitch;
  world.player.health = Math.max(1, Math.min(100, slot.player.health));
  world.player.stamina = Math.max(0, Math.min(100, slot.player.stamina));
  world.player.food = Math.max(0, Math.min(100, slot.player.food));
  world.player.biome = getRegionAt(world.player.x, world.player.z);

  world.inventory = { ...createEmptyInventory(), ...slot.inventory };
  world.selectedHotbar = slot.selectedHotbar;

  const harvestedSet = new Set(slot.harvestedNodeIds);
  for (const node of world.island.nodes) {
    if (harvestedSet.has(node.id)) {
      node.harvested = true;
      node.hp = 0;
    }
  }

  world.removedDefaultIds = [...(slot.removedDefaultIds || [])];
  world.structures = (slot.structures || []).map((s) => ({ ...s }));

  world.npc.x = slot.npc.x;
  world.npc.z = slot.npc.z;
  world.npc.y = groundHeightAt(world.seed, world.npc.x, world.npc.z);
  world.npc.memory = {
    ...slot.npc.memory,
    rememberedEvents: [...(slot.npc.memory?.rememberedEvents || [])],
  };
  world.quest = { ...slot.quest };
  world.tutorialStep = slot.tutorialStep ?? 0;
  world.tutorialDismissed = Boolean(slot.tutorialDismissed);
  evaluateWorldQuestState(world);
  world.lastEventText = `Loaded saved world (Seed ${world.seed}).`;
  return world;
}

export function saveSandboxWorld(world: SandboxWorldState): { ok: boolean; bytes: number; reason?: string } {
  const slot = serializeSandboxWorld(world);
  const res = safeJsonStorageWrite(SANDBOX_SAVE_STORAGE_KEY, slot);
  if (res.ok) {
    world.lastEventText = `World saved (${res.bytes} bytes).`;
  }
  return res;
}

export function loadSandboxWorldSlot(): SandboxSaveSlot | null {
  const raw = safeJsonStorageRead<SandboxSaveSlot>(SANDBOX_SAVE_STORAGE_KEY);
  if (!raw || raw.version !== 1 || typeof raw.checksum !== 'string') return null;
  const { checksum, ...body } = raw;
  const recomputed = computeChecksum(JSON.stringify(body));
  if (recomputed !== checksum) return null;
  return raw;
}

export function hasSavedSandboxWorld(): boolean {
  return loadSandboxWorldSlot() !== null;
}
