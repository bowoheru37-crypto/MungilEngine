/**
 * Deterministic, bounded local crowd separation for fixed-step 3D simulations.
 * This is steering assistance, not a physics solver or collision authority.
 */
export interface CrowdAgentSnapshot3D {
  id: string;
  x: number;
  z: number;
  radius: number;
  desiredX: number;
  desiredZ: number;
}

export interface CrowdAvoidanceOptions3D {
  neighborDistance?: number;
  separationWeight?: number;
  maxNeighbors?: number;
}

export interface CrowdAvoidanceResult3D {
  moveX: number;
  moveZ: number;
  neighborCount: number;
  overlapCount: number;
}

const MAX_AGENTS = 128;
const MAX_NEIGHBORS = 64;
const EPSILON = 1e-8;

function finiteAgent(agent: CrowdAgentSnapshot3D): boolean {
  return typeof agent.id === 'string' && agent.id.length > 0 &&
    [agent.x, agent.z, agent.radius, agent.desiredX, agent.desiredZ].every(Number.isFinite) &&
    agent.radius > 0;
}

function stableCoincidentDirection(a: string, b: string): readonly [number, number] {
  const first = a < b;
  let hash = 2166136261;
  const key = first ? a + '\u0000' + b : b + '\u0000' + a;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const angle = ((hash >>> 0) / 0xffffffff) * Math.PI * 2;
  const sign = first ? 1 : -1;
  return [Math.cos(angle) * sign, Math.sin(angle) * sign];
}

/**
 * Combines desired movement with deterministic short-range separation.
 * Input order does not affect the result; the nearest neighbors are selected
 * before the bounded steering pass, with stable ID tie-breaking. Coincident
 * agents receive a pair-specific separation axis rather than NaN or randomness.
 */
export function computeCrowdSteering3D(
  agent: CrowdAgentSnapshot3D,
  population: readonly CrowdAgentSnapshot3D[],
  options: CrowdAvoidanceOptions3D = {},
): CrowdAvoidanceResult3D {
  if (!finiteAgent(agent)) throw new TypeError('Crowd agent must have a non-empty id and finite coordinates/steering with positive radius');
  if (population.length > MAX_AGENTS) throw new RangeError('Crowd population exceeds the 128-agent safety bound');

  const neighborDistance = options.neighborDistance ?? 2.8;
  const separationWeight = options.separationWeight ?? 1.15;
  const maxNeighbors = options.maxNeighbors ?? 24;
  if (!Number.isFinite(neighborDistance) || neighborDistance <= 0 ||
      !Number.isFinite(separationWeight) || separationWeight < 0 ||
      !Number.isInteger(maxNeighbors) || maxNeighbors < 1 || maxNeighbors > MAX_NEIGHBORS) {
    throw new RangeError('Crowd avoidance options are outside their supported bounds');
  }

  const seenIds = new Set<string>();
  const candidates = population.map((other) => {
    if (!finiteAgent(other)) throw new TypeError('Crowd population contains an invalid agent');
    if (seenIds.has(other.id)) throw new TypeError('Crowd population contains duplicate agent ids');
    seenIds.add(other.id);
    return other;
  }).filter((other) => other.id !== agent.id)
    .map((other) => ({ other, distance: Math.hypot(agent.x - other.x, agent.z - other.z) }))
    .sort((a, b) => a.distance - b.distance ||
      (a.other.id < b.other.id ? -1 : a.other.id > b.other.id ? 1 : 0))
    .slice(0, maxNeighbors)
    .map(({ other }) => other);

  let separationX = 0;
  let separationZ = 0;
  let neighborCount = 0;
  let overlapCount = 0;
  for (const other of candidates) {
    const dx = agent.x - other.x;
    const dz = agent.z - other.z;
    const distance = Math.hypot(dx, dz);
    const minimumDistance = agent.radius + other.radius;
    const influenceDistance = Math.max(neighborDistance, minimumDistance);
    if (distance >= influenceDistance) continue;

    let awayX: number;
    let awayZ: number;
    if (distance <= EPSILON) {
      [awayX, awayZ] = stableCoincidentDirection(agent.id, other.id);
    } else {
      awayX = dx / distance;
      awayZ = dz / distance;
    }
    const proximity = (influenceDistance - distance) / influenceDistance;
    const penetration = distance < minimumDistance
      ? (minimumDistance - distance) / minimumDistance
      : 0;
    const strength = proximity + penetration;
    separationX += awayX * strength;
    separationZ += awayZ * strength;
    neighborCount++;
    if (distance < minimumDistance) overlapCount++;
  }

  const desiredLength = Math.hypot(agent.desiredX, agent.desiredZ);
  const desiredX = desiredLength > EPSILON ? agent.desiredX / desiredLength : 0;
  const desiredZ = desiredLength > EPSILON ? agent.desiredZ / desiredLength : 0;
  const separationLength = Math.hypot(separationX, separationZ);
  if (separationLength > EPSILON) {
    separationX /= separationLength;
    separationZ /= separationLength;
  } else {
    separationX = 0;
    separationZ = 0;
  }

  let moveX = desiredX + separationX * separationWeight;
  let moveZ = desiredZ + separationZ * separationWeight;
  const magnitude = Math.hypot(moveX, moveZ);
  if (magnitude > 1) {
    moveX /= magnitude;
    moveZ /= magnitude;
  }
  return { moveX, moveZ, neighborCount, overlapCount };
}
