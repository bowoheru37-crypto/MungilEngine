import type { GameBlueprint, SceneEntityNode } from '../engine/types';
import { clampFinite } from '../engine/runtime/core.ts';
import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  createInitialBowoWorld,
  type BowoEnemy,
  type BowoHazardZone,
  type BowoShard,
  type BowoWorldState,
} from './bowoSim';

const clamp = (value: number, min: number, max: number): number =>
  clampFinite(value, min, max, min);

function sanitizePhysicsProfile(physics: SceneEntityNode['physics']): SceneEntityNode['physics'] {
  return {
    ...physics,
    mass: clamp(physics.mass, 0.1, 100),
    restitution: clamp(physics.restitution, 0, 1),
    friction: clamp(physics.friction, 0, 1),
    gravityScale: clamp(physics.gravityScale, 0, 4),
    linearDamping: clamp(physics.linearDamping, 0, 1),
    width: clamp(physics.width, 8, 512),
    height: clamp(physics.height, 8, 512),
    radius: clamp(physics.radius, 4, 256),
  };
}

function stableRandom(seed: number, index: number): number {
  let value = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b);
  value ^= value >>> 16;
  return (value >>> 0) / 0x1_0000_0000;
}

function enemyFromPrefab(prefab: SceneEntityNode, index: number): BowoEnemy {
  const isBoss = prefab.tag === 'boss' || prefab.physics.preset === 'Heavy';
  const isBouncy = prefab.physics.preset === 'Bouncy';
  const maxHp = isBoss ? 150 : isBouncy ? 52 : 72;
  return {
    id: index + 1,
    name: prefab.name.trim().slice(0, 80) || (isBoss ? 'Guardian Boss' : `Generated Enemy ${index + 1}`),
    kind: isBoss ? 'sentinel' : isBouncy ? 'slime' : 'wisp',
    x: clamp(prefab.x, 48, WORLD_WIDTH - 48),
    y: clamp(prefab.y, 48, WORLD_HEIGHT - 48),
    vx: isBouncy ? (index % 2 === 0 ? 64 : -64) : 0,
    vy: isBouncy ? 42 : 0,
    hp: maxHp,
    maxHp,
    hurtFlash: 0,
    telegraph: 0,
    attackCd: 0.8 + index * 0.15,
    dead: false,
    physics: sanitizePhysicsProfile(prefab.physics),
  };
}

function zoneFromPrefab(prefab: SceneEntityNode, index: number): BowoHazardZone {
  const safePhysics = sanitizePhysicsProfile(prefab.physics);
  const width = clamp(safePhysics.width, 48, 320);
  const height = clamp(safePhysics.height, 28, 180);
  return {
    id: `generated_zone_${index + 1}`,
    name: prefab.name.trim().slice(0, 80) || `Generated Terrain ${index + 1}`,
    x: clamp(prefab.x - width / 2, 32, WORLD_WIDTH - width - 32),
    y: clamp(prefab.y - height / 2, 32, WORLD_HEIGHT - height - 32),
    w: width,
    h: height,
    physics: safePhysics,
  };
}

function buildGeneratedPickups(blueprint: GameBlueprint): { shards: BowoShard[]; target: number } {
  const successCriteriaCount = blueprint.gameSpecV2?.generationGuidance.successCriteria.length ?? 0;
  const questCount = blueprint.levelQuests?.length ?? 0;
  const layout = blueprint.conceptDiversification?.levelLayout;
  const layoutShardHint = layout?.shardCount ?? 4;
  const target = clamp(Math.max(4, layoutShardHint, successCriteriaCount, questCount + 2), 4, 9);
  const seed = blueprint.seed >>> 0;
  const shards: BowoShard[] = [];
  const layoutId = layout?.id ?? 'terrace_ascent';

  for (let index = 0; index < target; index++) {
    const t = target > 1 ? index / (target - 1) : 0.5;
    const rx = stableRandom(seed, index * 2);
    const ry = stableRandom(seed, index * 2 + 1);
    let x = 150 + rx * (WORLD_WIDTH - 300);
    let y = 72 + ry * (WORLD_HEIGHT - 144);
    if (layoutId === 'arena_ring') {
      const ang = (index / target) * Math.PI * 2 + (seed % 7) * 0.25;
      x = WORLD_WIDTH * 0.5 + Math.cos(ang) * (WORLD_WIDTH * 0.28);
      y = WORLD_HEIGHT * 0.5 + Math.sin(ang) * (WORLD_HEIGHT * 0.30);
    } else if (layoutId === 'terrace_ascent') {
      x = 140 + t * (WORLD_WIDTH - 280);
      y = WORLD_HEIGHT * 0.78 - t * (WORLD_HEIGHT * 0.56) + (ry - 0.5) * 44;
    } else if (layoutId === 'vertical_sanctum') {
      x = WORLD_WIDTH * 0.5 + (index % 2 === 0 ? -1 : 1) * (110 + rx * 90);
      y = WORLD_HEIGHT * 0.82 - t * (WORLD_HEIGHT * 0.64);
    } else if (layoutId === 'split_bridge') {
      x = 150 + t * (WORLD_WIDTH - 300);
      y = index % 2 === 0 ? WORLD_HEIGHT * 0.26 + (ry - 0.5) * 36 : WORLD_HEIGHT * 0.74 + (ry - 0.5) * 36;
    } else if (layoutId === 'corridor_gauntlet') {
      x = 135 + t * (WORLD_WIDTH - 270);
      y = WORLD_HEIGHT * 0.5 + Math.sin(t * Math.PI * 2) * (WORLD_HEIGHT * 0.24);
    }
    shards.push({
      id: index + 1,
      x: clamp(x, 76, WORLD_WIDTH - 76),
      y: clamp(y, 64, WORLD_HEIGHT - 64),
      kind: 'shard',
      collected: false,
    });
  }

  shards.push({
    id: target + 1,
    x: clamp(WORLD_WIDTH * 0.52 + stableRandom(seed, 91) * 180 - 90, 80, WORLD_WIDTH - 80),
    y: clamp(WORLD_HEIGHT * 0.5 + stableRandom(seed, 92) * 120 - 60, 60, WORLD_HEIGHT - 60),
    kind: 'potion',
    collected: false,
  });
  return { shards, target };
}

/**
 * Converts the validated deterministic GameBlueprint into the built-in playable
 * 2D/2.5D action-adventure runtime. Only supported prefab kinds and safe physics
 * metadata are applied; unknown/free-form event actions are never executed.
 *
 * This is a bounded vertical-slice adapter, not a general-purpose compiler for
 * arbitrary genres or arbitrary native scripts.
 */
export function createPlayableWorldFromBlueprint(blueprint: GameBlueprint): BowoWorldState {
  const world = createInitialBowoWorld({
    title: blueprint.title,
    styleId: blueprint.styleId,
    status: 'playing',
    level: 1,
  });

  const playerPrefab = blueprint.prefabs.find((item) => item.kind === 'player' && item.visible);
  if (playerPrefab) {
    world.player.x = clamp(playerPrefab.x, 42, WORLD_WIDTH - 42);
    world.player.y = clamp(playerPrefab.y, 42, WORLD_HEIGHT - 42);
    world.player.physics = sanitizePhysicsProfile(playerPrefab.physics);
  }

  const enemyPrefabs = blueprint.prefabs.filter((item) => item.kind === 'enemy' && item.visible).slice(0, 12);
  if (enemyPrefabs.length > 0) {
    world.enemies = enemyPrefabs.map((prefab, index) => enemyFromPrefab(prefab, index));
  }

  const terrainPrefabs = blueprint.prefabs
    .filter((item) => (item.kind === 'platform' || item.kind === 'trigger') && item.visible)
    .slice(0, 8);
  if (terrainPrefabs.length > 0) {
    world.zones = terrainPrefabs.map((prefab, index) => zoneFromPrefab(prefab, index));
  }

  const pickups = buildGeneratedPickups(blueprint);
  world.shards = pickups.shards;
  world.shardsTarget = pickups.target;
  world.shardsCollected = 0;
  world.gateOpen = false;
  const layoutId = blueprint.conceptDiversification?.levelLayout?.id;
  world.gateX = layoutId === 'vertical_sanctum' ? WORLD_WIDTH * 0.5 : WORLD_WIDTH - 86;
  world.gateY = layoutId === 'vertical_sanctum'
    ? 68
    : layoutId === 'terrace_ascent'
      ? 92
      : WORLD_HEIGHT * 0.5;
  world.lastEventText = blueprint.levelQuests?.[0]?.slice(0, 180)
    || blueprint.gameSpecV2?.vision.coreFantasy.slice(0, 180)
    || `Gather ${pickups.target} objective shards and reach the exit.`;

  return world;
}
