/**
 * Canonical public entrypoint for Mungil human-character construction.
 *
 * This file deliberately contains no second implementation: Loomis/gesture
 * planning, craniofacial construction, and mesh/rig generation remain owned by
 * their existing modules. Consumers that need the complete character system
 * should import through this facade so the project has one stable API surface.
 */

export {
  buildConstructiveDrawingPlan,
  inferDrawingCategory,
  inferShapeLanguage,
} from './constructiveDrawing.ts';

export {
  buildCraniofacialConstruction,
  parseMediaPipeFaceReferenceInput,
} from './humanoidAnatomy.ts';

export {
  applyHumanoidEyePose,
  autoRigHumanoidMesh,
  HUMANOID_CAMERA_ELEVATION_PRESETS,
  buildHumanoidCameraCoverageSet,
  buildHumanoidDirectionalCameraSet,
  computeHumanoidIdentityFingerprint,
  computeHumanoidLightingFingerprint,
  exportHumanoidGlb,
  generateHumanoidAsset,
  generateHumanoidAsset as createHumanCharacter,
  generateHumanoidLodSet,
  renderHumanoidAnimationDirectionalViews,
  renderHumanoidCameraCoverageViews,
  renderHumanoidDirectionalViews,
  resetHumanoidRestPose,
  retargetHumanoidClip,
  sampleHumanoidGestureCenterline,
  validateHumanoidAsset,
  verifyHumanoidDirectionalConsistency,
} from './humanoidGenerator.ts';

export type {
  ConstructiveDrawingPlan,
  DrawingCategory,
  DrawingPrimitive,
  DrawingStage,
  LoomisAtelierMetrics,
  PhotorealismConstructionProfile,
  RecommendedConstructionMode,
  ShapeLanguage,
} from './constructiveDrawing.ts';

export type {
  CraniofacialConstruction,
  CraniofacialLandmark,
  CraniofacialMass,
  CraniofacialMetricInput,
  CraniofacialReferenceFit,
  MediaPipeFaceReferenceInput,
  MediaPipeNormalizedFaceLandmark,
} from './humanoidAnatomy.ts';

export type {
  HumanoidAnimationDirectionalRenderOptions,
  HumanoidAnimationDirectionalRenderedArtifact,
  HumanoidArtStyle,
  HumanoidAsset,
  HumanoidBodyType,
  HumanoidCameraCoverageOptions,
  HumanoidCameraCoverageRenderOptions,
  HumanoidCameraCoverageRenderedArtifact,
  HumanoidCameraCoverageView,
  HumanoidCameraElevationPreset,
  HumanoidDirectionalCameraOptions,
  HumanoidDirectionalRenderOptions,
  HumanoidDirectionalRenderedArtifact,
  HumanoidDirectionalView,
  HumanoidFacingDirection,
  HumanoidEyePose,
  HumanoidGenerationOptions,
  HumanoidQualityReport,
  HumanoidQualityTier,
} from './humanoidGenerator.ts';
