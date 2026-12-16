import { computeChecksumUint32 } from '../bytecode';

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
  return (
    typeof agent.id === 'string' &&
    agent.id.length > 0 &&
    Number.isFinite(agent.x) &&
    Number.isFinite(agent.z) &&
    Number.isFinite(agent.radius) &&
    Number.isFinite(agent.desiredX) &&
    Number.isFinite(agent.desiredZ) &&
    agent.radius > 0
  );
}

const _seenIdsScratch = new Set<string>();
const _topNeighborsScratch: CrowdAgentSnapshot3D[] = new Array(MAX_NEIGHBORS);
const _topDistScratch = new Float64Array(MAX_NEIGHBORS);

function compareCandidateOrder(distA: number, idA: string, distB: number, idB: string): number {
  if (distA !== distB) return distA - distB;
  return idA < idB ? -1 : idA > idB ? 1 : 0;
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
  options: CrowdAvoidanceOptions3D = {}
): CrowdAvoidanceResult3D {
  if (!finiteAgent(agent)) {
    throw new TypeError(
      'Crowd agent must have a non-empty id and finite coordinates/steering with positive radius'
    );
  }
  if (population.length > MAX_AGENTS) {
    throw new RangeError('Crowd population exceeds the 128-agent safety bound');
  }

  const neighborDistance = options.neighborDistance ?? 2.8;
  const separationWeight = options.separationWeight ?? 1.15;
  const maxNeighbors = options.maxNeighbors ?? 24;
  if (
    !Number.isFinite(neighborDistance) ||
    neighborDistance <= 0 ||
    !Number.isFinite(separationWeight) ||
    separationWeight < 0 ||
    !Number.isInteger(maxNeighbors) ||
    maxNeighbors < 1 ||
    maxNeighbors > MAX_NEIGHBORS
  ) {
    throw new RangeError('Crowd avoidance options are outside their supported bounds');
  }

  _seenIdsScratch.clear();
  let pickedCount = 0;

  try {
    for (let i = 0; i < population.length; i += 1) {
      const other = population[i]!;
      if (!finiteAgent(other)) {
        throw new TypeError('Crowd population contains an invalid agent');
      }
      if (_seenIdsScratch.has(other.id)) {
        throw new TypeError('Crowd population contains duplicate agent ids');
      }
      _seenIdsScratch.add(other.id);
      if (other.id === agent.id) continue;

      const dist = Math.hypot(agent.x - other.x, agent.z - other.z);
      if (pickedCount < maxNeighbors) {
        let insertAt = pickedCount;
        while (
          insertAt > 0 &&
          compareCandidateOrder(dist, other.id, _topDistScratch[insertAt - 1]!, _topNeighborsScratch[insertAt - 1]!.id) < 0
        ) {
          _topDistScratch[insertAt] = _topDistScratch[insertAt - 1]!;
          _topNeighborsScratch[insertAt] = _topNeighborsScratch[insertAt - 1]!;
          insertAt -= 1;
        }
        _topDistScratch[insertAt] = dist;
        _topNeighborsScratch[insertAt] = other;
        pickedCount += 1;
      } else {
        const lastIdx = maxNeighbors - 1;
        if (compareCandidateOrder(dist, other.id, _topDistScratch[lastIdx]!, _topNeighborsScratch[lastIdx]!.id) < 0) {
          let insertAt = lastIdx;
          while (
            insertAt > 0 &&
            compareCandidateOrder(dist, other.id, _topDistScratch[insertAt - 1]!, _topNeighborsScratch[insertAt - 1]!.id) < 0
          ) {
            _topDistScratch[insertAt] = _topDistScratch[insertAt - 1]!;
            _topNeighborsScratch[insertAt] = _topNeighborsScratch[insertAt - 1]!;
            insertAt -= 1;
          }
          _topDistScratch[insertAt] = dist;
          _topNeighborsScratch[insertAt] = other;
        }
      }
    }

    let separationX = 0;
    let separationZ = 0;
    let neighborCount = 0;
    let overlapCount = 0;
    for (let i = 0; i < pickedCount; i += 1) {
      const other = _topNeighborsScratch[i]!;
      const distance = _topDistScratch[i]!;
      const minimumDistance = agent.radius + other.radius;
      const influenceDistance = Math.max(neighborDistance, minimumDistance);
      if (distance >= influenceDistance) continue;

      let awayX: number;
      let awayZ: number;
      if (distance <= EPSILON) {
        const first = agent.id < other.id;
        const key = first ? agent.id + '\u0000' + other.id : other.id + '\u0000' + agent.id;
        const angle = (computeChecksumUint32(key) / 0xffffffff) * Math.PI * 2;
        const sign = first ? 1 : -1;
        awayX = Math.cos(angle) * sign;
        awayZ = Math.sin(angle) * sign;
      } else {
        awayX = (agent.x - other.x) / distance;
        awayZ = (agent.z - other.z) / distance;
      }
      const proximity = (influenceDistance - distance) / influenceDistance;
      const penetration =
        distance < minimumDistance ? (minimumDistance - distance) / minimumDistance : 0;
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
  } finally {
    _seenIdsScratch.clear();
  }
}
