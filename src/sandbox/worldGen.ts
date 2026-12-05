import type {
  BiomeId,
  IslandWorldData,
  QualityPreset,
  QualityPresetSettings,
  ResourceKind,
  ResourceNode,
  VillageLandmark,
  WorldChunk,
} from './types';

export const ISLAND_RADIUS = 68;
export const WATER_LEVEL = 0.0;
export const CHUNK_SIZE = 24;

export const QUALITY_PRESETS: Record<QualityPreset, QualityPresetSettings> = {
  low: {
    id: 'low',
    label: 'Low (Battery / Entry)',
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    chunkDrawRadius: 54,
    lod0Distance: 24,
    lod1Distance: 46,
    foliageDensity: 0.55,
  },
  medium: {
    id: 'medium',
    label: 'Medium (Balanced)',
    pixelRatioCap: 1.35,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    chunkDrawRadius: 80,
    lod0Distance: 34,
    lod1Distance: 64,
    foliageDensity: 0.8,
  },
  high: {
    id: 'high',
    label: 'High (Crisp Detail)',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    chunkDrawRadius: 112,
    lod0Distance: 44,
    lod1Distance: 84,
    foliageDensity: 1.0,
  },
};

export function normalizeSeed(seedInput: number | string): number {
  if (typeof seedInput === 'number' && Number.isFinite(seedInput)) {
    const n = Math.floor(Math.abs(seedInput)) % 999999;
    return n > 0 ? n : 4207;
  }
  const text = String(seedInput || '').trim();
  if (!text) return 4207;
  const parsed = Number(text);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.floor(parsed) % 999999 || 4207;
  }
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 999999) + 1;
}

export function createSeededRng(seed: number): () => number {
  let state = (Math.floor(seed) || 4207) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(seed: number, ix: number, iz: number): number {
  let h = (seed ^ Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(seed: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(seed, ix, iz);
  const b = hash2D(seed, ix + 1, iz);
  const c = hash2D(seed, ix, iz + 1);
  const d = hash2D(seed, ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Spatial layout of the 3 playable island regions:
 * - Village: Central hearth clearing around (0, 0), radius ~19m
 * - Forest: West & South groves (x < -8 or z > 8 outside village)
 * - Rocky Highlands: Northeast elevated cliffs & plateaus (x > 10 && z < 8, or z < -15)
 */
export function getRegionAt(x: number, z: number): BiomeId {
  const villageDist = Math.hypot(x, z);
  if (villageDist <= 18.5) return 'village';
  if (x > 10 && z < 10) return 'highlands';
  if (z < -17 && x > -12) return 'highlands';
  return 'forest';
}

/**
 * Continuous heightmap shared identically between terrain vertices, object grounding,
 * and player/NPC physics so nothing floats or sinks.
 */
export function groundHeightAt(seed: number, x: number, z: number): number {
  const r = Math.hypot(x, z);
  // Subtle organic coastline modulation from seed
  const coastAngle = Math.atan2(z, x);
  const coastMod =
    Math.sin(coastAngle * 3 + (seed % 17) * 0.3) * 4.5 +
    Math.cos(coastAngle * 5 - (seed % 11) * 0.4) * 2.4;
  const effectiveRadius = ISLAND_RADIUS + coastMod;

  // Beach slope into surrounding water
  const islandMask = 1 - smoothstep(effectiveRadius - 14, effectiveRadius + 4, r);
  if (islandMask <= 0.001) {
    return -1.4;
  }

  const baseNoise = valueNoise2D(seed, x * 0.045, z * 0.045);
  const detailNoise = valueNoise2D(seed + 91, x * 0.11, z * 0.11);

  // Flat playable Village clearing at y = 1.6m
  const villageFlatten = 1 - smoothstep(11, 21, r);

  // Rolling lush Forest hills (1.5m .. 4.4m)
  const forestHills = 1.65 + baseNoise * 2.2 + detailNoise * 0.7;

  // Northeast Rocky Highlands terrace rising smoothly along trail
  const highlandBlend =
    smoothstep(8, 24, x) * (1 - smoothstep(4, 18, z)) +
    smoothstep(-14, -28, z) * smoothstep(-16, -2, x) * 0.85;
  const clampedHighland = Math.min(1, highlandBlend);
  const highlandRidge =
    5.4 +
    Math.floor((baseNoise * 2.8 + detailNoise * 1.1) * 2) * 0.65 +
    detailNoise * 0.55;

  const naturalHeight =
    forestHills * (1 - clampedHighland) + highlandRidge * clampedHighland;
  const blended = 1.65 * villageFlatten + naturalHeight * (1 - villageFlatten);

  // Gentle dip down to sandy beach edge (-1.2m below sea level)
  return -1.2 + (blended + 1.2) * islandMask;
}

export function isInsidePlayableIsland(seed: number, x: number, z: number): boolean {
  return groundHeightAt(seed, x, z) > 0.25;
}

export function createSeededIsland(rawSeed: number | string): IslandWorldData {
  const seed = normalizeSeed(rawSeed);
  const rng = createSeededRng(seed);

  const spawnX = 0;
  const spawnZ = 5.5;
  const spawnY = groundHeightAt(seed, spawnX, spawnZ);

  const checkpointX = 0;
  const checkpointZ = -2.0;
  const checkpointY = groundHeightAt(seed, checkpointX, checkpointZ);

  const landmarks: VillageLandmark[] = [
    {
      id: 'lm_hearth',
      kind: 'hearth',
      name: 'Village Hearth',
      x: checkpointX,
      y: checkpointY,
      z: checkpointZ,
      rotationY: 0,
      halfW: 1.4,
      halfD: 1.4,
    },
    {
      id: 'lm_cottage_elder',
      kind: 'cottage',
      name: "Kael's Timber Cottage",
      x: -7.5,
      y: groundHeightAt(seed, -7.5, -5.5),
      z: -5.5,
      rotationY: 0.35,
      halfW: 2.5,
      halfD: 2.2,
    },
    {
      id: 'lm_cottage_east',
      kind: 'cottage',
      name: 'Stonewright Cabin',
      x: 8.2,
      y: groundHeightAt(seed, 8.2, -5.0),
      z: -5.0,
      rotationY: -0.45,
      halfW: 2.4,
      halfD: 2.1,
    },
    {
      id: 'lm_market_stall',
      kind: 'stall',
      name: 'Village Supply Stall',
      x: 4.5,
      y: groundHeightAt(seed, 4.5, 1.5),
      z: 1.5,
      rotationY: -0.6,
      halfW: 1.5,
      halfD: 1.1,
    },
    {
      id: 'lm_watchtower',
      kind: 'watchtower',
      name: 'Highland Lookout Beacon',
      x: 24.0,
      y: groundHeightAt(seed, 24.0, -18.0),
      z: -18.0,
      rotationY: -0.7,
      halfW: 1.7,
      halfD: 1.7,
    },
    {
      id: 'lm_signpost',
      kind: 'signpost',
      name: 'Crossroads Signpost',
      x: -5.0,
      y: groundHeightAt(seed, -5.0, 2.5),
      z: 2.5,
      rotationY: 0.4,
      halfW: 0.5,
      halfD: 0.5,
    },
  ];

  const nodes: ResourceNode[] = [];
  let nodeSeq = 1;

  const isClearOfLandmarks = (x: number, z: number, minPad = 3.2): boolean => {
    if (Math.hypot(x - spawnX, z - spawnZ) < 4.5) return false;
    for (const lm of landmarks) {
      if (Math.hypot(x - lm.x, z - lm.z) < Math.max(lm.halfW, lm.halfD) + minPad) {
        return false;
      }
    }
    for (const n of nodes) {
      if (Math.hypot(x - n.x, z - n.z) < 2.6) return false;
    }
    return true;
  };

  const tryAddNode = (
    kind: ResourceKind,
    x: number,
    z: number,
    desiredBiome?: BiomeId
  ) => {
    const h = groundHeightAt(seed, x, z);
    if (h < 0.7) return;
    const biome = getRegionAt(x, z);
    if (desiredBiome && biome !== desiredBiome) return;
    if (!isClearOfLandmarks(x, z)) return;

    const id = `node_${kind}_${nodeSeq++}`;
    const scale = 0.85 + rng() * 0.35;
    const rotationY = rng() * Math.PI * 2;
    const yieldItem =
      kind === 'wood' ? 'wood' : kind === 'stone' ? 'stone' : kind === 'ore' ? 'ore' : 'berry';
    const maxHp = kind === 'ore' ? 4 : kind === 'stone' ? 3 : kind === 'wood' ? 3 : 1;
    const yieldAmount = kind === 'wood' ? 2 : kind === 'stone' ? 2 : kind === 'berry' ? 2 : 1;

    nodes.push({
      id,
      kind,
      biome,
      x,
      y: h,
      z,
      scale,
      rotationY,
      hp: maxHp,
      maxHp,
      harvested: false,
      yieldItem,
      yieldAmount,
    });
  };

  // Guarantee accessible starter nodes right near Village outskirts for smooth onboarding
  tryAddNode('wood', -13.5, 6.5);
  tryAddNode('wood', -15.5, 11.0);
  tryAddNode('berry', -11.0, 9.5);
  tryAddNode('stone', 13.0, -8.5);
  tryAddNode('stone', 16.0, -12.0);
  tryAddNode('berry', 7.5, 9.5);

  // Scatter procedural Forest trees & berry shrubs
  for (let i = 0; i < 190; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 17 + rng() * (ISLAND_RADIUS - 24);
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const region = getRegionAt(x, z);
    if (region === 'forest') {
      const roll = rng();
      if (roll < 0.64) tryAddNode('wood', x, z, 'forest');
      else if (roll < 0.88) tryAddNode('berry', x, z, 'forest');
      else tryAddNode('stone', x, z, 'forest');
    } else if (region === 'highlands') {
      const roll = rng();
      if (roll < 0.56) tryAddNode('stone', x, z, 'highlands');
      else if (roll < 0.86) tryAddNode('ore', x, z, 'highlands');
      else tryAddNode('wood', x, z, 'highlands');
    }
  }

  // Partition into spatial chunks for tiered streaming & distance LOD
  const chunkMap = new Map<string, WorldChunk>();
  const minC = -Math.ceil(ISLAND_RADIUS / CHUNK_SIZE);
  const maxC = Math.ceil(ISLAND_RADIUS / CHUNK_SIZE);
  for (let cz = minC; cz <= maxC; cz++) {
    for (let cx = minC; cx <= maxC; cx++) {
      const centerX = cx * CHUNK_SIZE;
      const centerZ = cz * CHUNK_SIZE;
      if (Math.hypot(centerX, centerZ) > ISLAND_RADIUS + CHUNK_SIZE) continue;
      const id = `chunk_${cx}_${cz}`;
      chunkMap.set(id, {
        id,
        cx,
        cz,
        centerX,
        centerZ,
        radius: CHUNK_SIZE * 0.75,
        biome: getRegionAt(centerX, centerZ),
        nodeIds: [],
      });
    }
  }

  for (const node of nodes) {
    const cx = Math.round(node.x / CHUNK_SIZE);
    const cz = Math.round(node.z / CHUNK_SIZE);
    const key = `chunk_${cx}_${cz}`;
    const chunk = chunkMap.get(key);
    if (chunk) {
      chunk.nodeIds.push(node.id);
    }
  }

  return {
    seed,
    radius: ISLAND_RADIUS,
    spawnPoint: { x: spawnX, y: spawnY, z: spawnZ, yaw: Math.PI },
    checkpoint: { x: checkpointX, y: checkpointY, z: checkpointZ },
    landmarks,
    nodes,
    chunks: Array.from(chunkMap.values()),
  };
}
