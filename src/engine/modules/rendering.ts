/**
 * Rendering Module — Unified Rendering, Dynamic Resolution, Projection & LOD/Culling Subsystem.
 * Separates rendering primitives cleanly from physics, input, and state management.
 */

export {
  DynamicResolutionScaler,
  computeDeviceResolutionBudget,
  detectLowEndHardwareHeuristic,
  type DeviceResolutionBudgetInput,
  type DeviceResolutionBudgetResult,
  type DynamicResolutionOptions,
  type DynamicResolutionSnapshot,
  type EffectTier,
  type HardwareProfileLike,
  type ScaledCanvasSize,
} from '../powerScaler';
export {
  FramePacingProbe,
  QualityGovernor,
  type FramePacingSnapshot,
  type QualityTier,
} from '../runtime/core';
export {
  ART_DIRECTION_PROFILES,
  detectCompatibilityTier,
  resolveProjectRuntimeBudget,
  resolveRendererCapabilities,
  type ArtDirectionProfile,
  type CompatibilityTierId,
  type ProjectionRequirement,
  type RendererCapabilityReport,
  type ResolvedProjectBudget,
  type SelectedRenderBackend,
} from '../runtime/profiles';
export {
  updateCamera2D,
  type Camera2DBounds,
  type Camera2DOptions,
  type Camera2DState,
  type Camera2DTarget,
} from '../runtime/camera2d';
export {
  renderTilemap2D,
  type TileLayer2D,
  type Tilemap2D,
  type TilemapRenderMetrics2D,
  type TilemapRenderOptions2D,
} from '../runtime/tilemap2d';
export {
  projectIsoPoint,
  renderCommandScene2D,
  type CommandRenderMetrics,
  type CommandSceneEntity,
  type CommandSceneMode,
  type CommandSpriteSheet,
  type CommandSpriteAnimation,
  resolveSpriteAnimationFrame,
  type RenderCommandScene,
} from '../runtime/canvas2dAdapter';
export {
  projectFake3D,
  projectIsometric,
  unprojectIsometric,
  type Fake3DCamera,
  type IsoPointOut,
  type IsometricConfig,
  type ProjectedPointOut,
} from '../engineCore';
export { isRectInViewport, type ViewportBounds } from '../culling';
export {
  buildSpriteAtlas,
  type SpriteAtlas,
  type SpriteAtlasFrame,
  type SpriteAtlasOptions,
  type SpriteAtlasPage,
  type SpriteAtlasResult,
  type SpriteSource,
} from '../spriteAtlas';
export { preflightGltf, type GltfPreflightReport } from '../gltfPreflight';
export {
  disposeThreeTree,
  loadStandardizedGlbFromBytes,
  loadTextureFromImageBytes,
  type StandardizedGlbModel,
} from '../glbRuntime';
export {
  DEFAULT_MATERIAL_PBR,
  WebGL2PbrMeshRenderer,
  type MaterialPbrProps,
  type WebGL2MeshRenderStatus,
  type WebGL2RenderOptions,
} from '../webgl2Backend';
export {
  CAPABILITY_TIERS_0_4,
  BoundedRenderCommandQueue,
  ResourceLifecycleRegistry,
  buildRenderGraphPlan,
  canTransitionGpuState,
  probeHardwareCapabilities,
  resourceRegistry,
  type CapabilityTierNumber,
  type CapabilityTierSpec,
  type GpuResourceState,
  type HardwareCapabilityReport,
  type RenderCommandKind,
  type RenderControlCommand,
  type RenderGraphPass,
  type RendererBackendId,
  type ResourceHandle,
} from '../runtime/lifecycle';
export {
  Scene3DHierarchy,
  extractFrustumPlanesFromMatrix,
  extractOrthoFrustumPlanes,
  intersectFrustumAabb,
  intersectRayAabb,
  intersectRayTriangle,
  validateMesh3D,
  writeMat4FromTransform,
  writeMat4Identity,
  writeMat4Multiply,
  writeMat4Perspective,
  type Aabb3D,
  type FrustumPlane,
  type GeneratedMeshSpec3D,
  type MeshValidationReport,
  type Quat,
  type Ray3D,
  type Scene3DHandle,
  type Vec3,
} from '../runtime/math3d';
