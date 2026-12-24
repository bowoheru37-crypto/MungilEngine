import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfflineSingleplayerAdapter } from '../sandbox/multiplayerInterfaces';
import {
  defaultOfflineNpcAdapter,
  getTimePhase,
  openNpcDialogue,
  stepNpcController,
} from '../sandbox/npcAi';
import {
  confirmRespawnAtCheckpoint,
  craftRecipe,
  createSandboxWorld,
  eatFoodItem,
  harvestNode,
  loadSandboxWorldSlot,
  placeStructureBlock,
  removeNearestStructure,
  restoreSandboxWorldFromSlot,
  saveSandboxWorld,
  stepSandboxWorld,
  triggerPlayerHazardDamage,
} from '../sandbox/sandboxSim';
import { fnv1a32Text, mulberry32 } from '../engine/runtime/core';
import { createSeededIsland, createSeededRng, getRegionAt, groundHeightAt, normalizeSeed } from '../sandbox/worldGen';

test('sandbox seeded RNG reuses the canonical runtime generator without changing seed fallback semantics', () => {
  for (const seed of [8801, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const actual = createSeededRng(seed);
    const expected = mulberry32(Math.floor(seed) || 4207);
    for (let i = 0; i < 8; i += 1) {
      assert.equal(actual(), expected());
    }
  }
});

test('sandbox seed normalization reuses canonical FNV-1a text hashing for UTF-16 input', () => {
  for (const value of ['Mungil', 'world-seed-2026', '山と森']) {
    assert.equal(normalizeSeed(value), (fnv1a32Text(value) % 999999) + 1);
  }
});

function setupMockStorage(): Map<string, string> {
  const mem = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
    clear: () => mem.clear(),
    key: (idx: number) => Array.from(mem.keys())[idx] ?? null,
    get length() {
      return mem.size;
    },
  };
  return mem;
}

test('Seeded island deterministically generates 3 playable regions, heightmap, and spatial chunks', () => {
  const islandA = createSeededIsland(8801);
  const islandB = createSeededIsland(8801);
  const islandC = createSeededIsland(9912);

  assert.equal(islandA.nodes.length, islandB.nodes.length);
  assert.equal(islandA.nodes[12]?.x, islandB.nodes[12]?.x);
  assert.notEqual(islandA.nodes[12]?.x, islandC.nodes[12]?.x);
  assert.ok(islandA.chunks.length >= 9);

  assert.equal(getRegionAt(0, 0), 'village');
  assert.equal(getRegionAt(-24, 14), 'forest');
  assert.equal(getRegionAt(24, -18), 'highlands');

  const villageH = groundHeightAt(8801, 0, 0);
  const highlandH = groundHeightAt(8801, 24, -18);
  assert.ok(highlandH > villageH + 2.0, 'Rocky Highlands must elevate meaningfully above Village clearing');
  assert.ok(groundHeightAt(8801, 90, 90) < 0, 'Outer perimeter must slope beneath coastal water');
});

test('Core loop: harvest Forest wood & Highland stone, craft Stone Axe, build/remove blocks, and complete Village Quest', () => {
  const world = createSandboxWorld(4207, 'medium', true);

  // Move near starter Forest trees & harvest wood
  const woodNodes = world.island.nodes.filter((n) => n.kind === 'wood').slice(0, 2);
  assert.ok(woodNodes.length === 2);
  for (const wn of woodNodes) {
    world.player.x = wn.x;
    world.player.z = wn.z + 1.4;
    world.player.stamina = 100;
    for (let hit = 0; hit < 4 && !wn.harvested; hit++) {
      harvestNode(world, wn);
    }
    assert.equal(wn.harvested, true);
  }
  assert.ok(world.inventory.wood >= 4);

  // Harvest stone in Rocky Highlands
  const stoneNodes = world.island.nodes.filter((n) => n.kind === 'stone').slice(0, 2);
  assert.ok(stoneNodes.length >= 2);
  for (const sn of stoneNodes) {
    world.player.x = sn.x;
    world.player.z = sn.z + 1.4;
    world.player.stamina = 100;
    for (let hit = 0; hit < 4 && !sn.harvested; hit++) {
      harvestNode(world, sn);
    }
    assert.equal(sn.harvested, true);
  }
  assert.ok(world.inventory.stone >= 4);

  // Craft Stone Axe + Timber Walls
  const craftAxe = craftRecipe(world, 'stone_axe');
  assert.equal(craftAxe.ok, true);
  assert.equal(world.inventory.stone_axe, 1);

  const craftWall = craftRecipe(world, 'timber_wall');
  assert.equal(craftWall.ok, true);
  assert.equal(world.inventory.timber_wall, 2);

  // Build 2 blocks & verify removal refunds block
  world.player.x = 0;
  world.player.z = 5;
  const p1 = placeStructureBlock(world, 'timber_wall', 4.5, 4.5);
  const p2 = placeStructureBlock(world, 'timber_wall', 6.0, 4.5);
  assert.equal(p1.ok, true);
  assert.equal(p2.ok, true);
  assert.equal(world.quest.stage, 'report_kael');

  // Dismantle one and re-place it
  const removed = removeNearestStructure(world, p2.block?.id);
  assert.equal(removed.ok, true);
  assert.equal(world.inventory.timber_wall, 1);
  assert.equal(placeStructureBlock(world, 'timber_wall', 6.0, 4.5).ok, true);
  assert.equal(world.quest.stage, 'report_kael');

  // Talk to Kael & complete Homestead Quest
  const turn = openNpcDialogue(world, 'progress_quest');
  assert.equal(turn.questCompletedNow, true);
  assert.equal(world.quest.completed, true);
  assert.equal(world.npc.memory.questCompleted, true);
});

test('Survival mechanics & failure recovery: Health=0 triggers Respawn at Village Checkpoint while retaining inventory', () => {
  const world = createSandboxWorld(4207, 'low', true);
  world.inventory.wood = 7;
  world.inventory.stone_axe = 1;
  world.player.x = 24;
  world.player.z = -18;
  world.player.food = 40;

  eatFoodItem(world, 'ration');
  assert.equal(world.player.food, 85);

  triggerPlayerHazardDamage(world, 120, 'Severe highland fall');
  assert.equal(world.status, 'respawn');
  assert.equal(world.player.health, 0);

  // Advance respawn timer (2.0s)
  for (let i = 0; i < 45; i++) {
    stepSandboxWorld(world, 0.05, {
      moveX: 0,
      moveZ: 0,
      yawDelta: 0,
      pitchDelta: 0,
      sprint: false,
      jumpPressed: false,
    });
  }
  assert.equal(world.status, 'playing');
  assert.equal(world.player.health, 100);
  assert.ok(Math.hypot(world.player.x - world.island.checkpoint.x, world.player.z - world.island.checkpoint.z) < 4);
  // Inventory MUST remain intact across respawn
  assert.equal(world.inventory.wood, 7);
  assert.equal(world.inventory.stone_axe, 1);

  // Also test manual confirm helper
  world.status = 'respawn';
  world.player.health = 0;
  confirmRespawnAtCheckpoint(world);
  assert.equal(world.status, 'playing');
  assert.equal(world.player.health, 100);
});

test('NPC AI follows deterministic daily schedule, builds persistent memory, and works 100% offline', () => {
  const world = createSandboxWorld(1337, 'medium', true);

  // Morning phase -> Forest edge patrol
  world.worldTimeSec = 10;
  assert.equal(getTimePhase(world.worldTimeSec, world.dayCycleSec), 'morning');
  stepNpcController(world, 0.05);
  assert.equal(world.npc.behavior, 'gather_morning');

  // Midday phase -> Market stall
  world.worldTimeSec = 110;
  assert.equal(getTimePhase(world.worldTimeSec, world.dayCycleSec), 'day');
  stepNpcController(world, 0.05);
  assert.equal(world.npc.behavior, 'tend_market');

  // Evening phase -> Hearth rest
  world.worldTimeSec = 200;
  assert.equal(getTimePhase(world.worldTimeSec, world.dayCycleSec), 'evening');
  stepNpcController(world, 0.05);
  assert.equal(world.npc.behavior, 'rest_hearth');

  // Memory & Trust persistence on gift + conversation
  const t1 = openNpcDialogue(world, 'gift_berry');
  assert.ok(t1.trust > 25);
  assert.equal(world.npc.memory.giftsGiven, 1);
  assert.ok(defaultOfflineNpcAdapter.generateDeterministicReply(world, 'ask_regions').includes('Forest'));
});

test('Save/Load persistence restores world mutations, inventory, NPC memory, and rejects tampered saves', () => {
  const mem = setupMockStorage();
  const world = createSandboxWorld(5521, 'high', true);

  const firstWood = world.island.nodes.find((n) => n.kind === 'wood')!;
  firstWood.harvested = true;
  firstWood.hp = 0;
  world.inventory.wood = 11;
  world.inventory.stone_axe = 1;
  world.inventory.campfire = 1;
  const placed = placeStructureBlock(world, 'campfire', 3.0, 3.0);
  assert.equal(placed.ok, true);
  openNpcDialogue(world, 'gift_berry');

  const saveRes = saveSandboxWorld(world);
  assert.equal(saveRes.ok, true);

  const loadedSlot = loadSandboxWorldSlot();
  assert.ok(loadedSlot);
  const restored = restoreSandboxWorldFromSlot(loadedSlot!, true);
  assert.equal(restored.seed, 5521);
  assert.equal(restored.qualityPreset, 'high');
  assert.equal(restored.inventory.wood, 11);
  assert.equal(restored.inventory.stone_axe, 1);
  assert.equal(restored.island.nodes.find((n) => n.id === firstWood.id)?.harvested, true);
  assert.ok(restored.structures.some((s) => s.kind === 'campfire' && s.placedByPlayer));
  assert.equal(restored.npc.memory.giftsGiven, 1);

  // Tamper checksum test
  const raw = JSON.parse(mem.get('mungil_sandbox_save_v1')!);
  raw.inventory.wood = 9999;
  mem.set('mungil_sandbox_save_v1', JSON.stringify(raw));
  assert.equal(loadSandboxWorldSlot(), null);

  // Reserved multiplayer contract check
  const mpStub = createOfflineSingleplayerAdapter();
  assert.equal(mpStub.isActiveNetworking, false);
});
