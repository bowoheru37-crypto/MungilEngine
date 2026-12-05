/**
 * Rendering Module — Unified Rendering, Dynamic Resolution, Projection & LOD/Culling Subsystem.
 * Separates rendering primitives cleanly from physics, input, and state management.
 */

export {
  DynamicResolutionScaler,
  type DynamicResolutionOptions,
  type DynamicResolutionSnapshot,
  type EffectTier,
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
  projectIsoPoint,
  renderCommandScene2D,
  type CommandRenderMetrics,
  type CommandSceneEntity,
  type CommandSceneMode,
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
