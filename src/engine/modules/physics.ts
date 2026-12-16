/**
 * Physics Module — Fixed-Step Clock, Spatial Broadphase, Bounded Kinematics & Collision Subsystem.
 */

export { FixedStepClock, type FixedStepClockOptions } from '../runtime/core';
export { UniformSpatialGrid, type UniformGridConfig } from '../runtime/spatial';
export {
  SweepAndPruneBroadphase,
  aabbContainsPoint,
  aabbOverlapsStrict,
  aabbTranslateClamped,
  capsuleVsAabb,
  runBroadphaseParityBenchmark,
  sweptAabbToi,
  validateAabb,
  type Aabb2D,
  type BroadphaseBenchmarkReport,
  type BroadphaseDistribution,
  type Capsule2D,
} from '../runtime/collision';
export {
  MAX_HIERARCHY_DEPTH,
  PHYSICS_PRESETS,
  applyPhysicsPreset,
  checkEntityOverlap,
  createPhysicsConfig,
  groupHierarchyEntities,
  resolveWorldTransform,
  validateMoveBounds,
  type BoundsRect,
  type HierarchyNodeLike,
  type WorldTransformResult,
} from '../engineCore';
export {
  WORLD_CELL_METERS,
  WorldOriginRebaser,
  relativeWorldPosition,
  translateWorldPoint,
  worldPointFromMeters,
  type RelativeWorldPosition,
  type WorldPoint,
} from '../worldScale';
