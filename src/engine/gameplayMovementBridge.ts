import { capsuleVsAabb, type Capsule2D } from './runtime/collision';

/** Gameplay sword reach, measured in world units on the X/Z ground plane. */
export const MOVEMENT_ATTACK_REACH = 3.6;
export const MOVEMENT_ATTACK_RADIUS = 0.9;

/**
 * Builds a forward-facing capsule in world X/Z coordinates.
 * The short rear offset prevents the player body from being the attack origin.
 */
export function createMovementAttackHitbox(
  x: number,
  z: number,
  yawRad: number,
  reach = MOVEMENT_ATTACK_REACH,
  radius = MOVEMENT_ATTACK_RADIUS
): Capsule2D {
  if (![x, z, yawRad, reach, radius].every(Number.isFinite) || reach <= 0 || radius < 0) {
    throw new RangeError('Invalid movement attack hitbox parameters');
  }
  const forwardX = Math.sin(yawRad);
  const forwardZ = Math.cos(yawRad);
  return {
    ax: x + forwardX * 0.35,
    ay: z + forwardZ * 0.35,
    bx: x + forwardX * reach,
    by: z + forwardZ * reach,
    radius,
  };
}

/** Uses the engine's shared capsule-vs-AABB narrow phase for enemy hurtboxes. */
export function movementHitboxIntersectsEnemy(
  hitbox: Capsule2D,
  x: number,
  z: number,
  radius: number
): boolean {
  if (![x, z, radius].every(Number.isFinite) || radius < 0) return false;
  return capsuleVsAabb(hitbox, {
    minX: x - radius,
    minY: z - radius,
    maxX: x + radius,
    maxY: z + radius,
  });
}
