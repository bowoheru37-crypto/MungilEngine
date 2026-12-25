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
  autoRigHumanoidMesh,
  exportHumanoidGlb,
  generateHumanoidAsset,
  generateHumanoidAsset as createHumanCharacter,
  generateHumanoidLodSet,
  resetHumanoidRestPose,
  retargetHumanoidClip,
  sampleHumanoidGestureCenterline,
  validateHumanoidAsset,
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
  HumanoidArtStyle,
  HumanoidAsset,
  HumanoidBodyType,
  HumanoidEyePose,
  HumanoidGenerationOptions,
  HumanoidQualityReport,
  HumanoidQualityTier,
} from './humanoidGenerator.ts';
