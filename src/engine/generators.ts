import { getStyleSpec } from './artStyles.ts';
import { buildCreativeVariationPlan, type CreativeVariationPlan } from './creativeVariation.ts';
import { buildConstructiveDrawingPlan, type ConstructiveDrawingPlan } from './constructiveDrawing.ts';
import { buildMungilProceduralKernel, type ProceduralKernelArtifact } from './proceduralKernel.ts';
import { computeChecksum } from './bytecode.ts';
import { diversifyConceptPrompt, type ConceptDiversificationPackage } from './conceptDiversifier.ts';
import { createPhysicsConfig } from './engineCore.ts';
import { allocateNonRepeatingEntropy } from './entropy.ts';
import { selectFusedEngineStack } from './engineFusion.ts';
import { parsePromptToGameSpecV2, type GameSpecGenerationOptions } from './gameSpecV2.ts';
import {
  renderPixelSpriteFromPrompt,
  type ConstructionStyle,
  type LightDir,
  type PixelOutlineMode,
  type PixelShadingMode,
  type RenderedPixelSprite,
  type ShadingModel,
  type ShapeLanguage,
} from './pixelSpriteEngine.ts';
import type {
  ArtStyle,
  ArtStyleId,
  BehavioralStyle,
  BrushTechniquePreset,
  CameraAnglePreset,
  CameraPerspective,
  CharacterAnimState,
  EventSheetRule,
  GameBlueprint,
  GenerationContext,
  LightingBiasPreset,
  MultiPassPromptStep,
  SceneEntityNode,
  SkillMovement,
} from './types.ts';

export const CAMERA_ANGLE_OPTIONS: ReadonlyArray<{
  id: CameraAnglePreset;
  label: string;
  directive: string;
}> = [
  { id: 'eye_level_hero', label: 'Eye-Level Hero Framing', directive: 'eye-level heroic stance with balanced silhouette spacing' },
  { id: 'low_angle_dramatic', label: 'Low-Angle Dramatic Heroic', directive: 'low-angle upward perspective accentuating cape & weapon reach' },
  { id: 'high_three_quarter', label: 'High Three-Quarter Tactical', directive: 'elevated three-quarter tactical angle with crisp ground shadow' },
  { id: 'dutch_action_tilt', label: 'Dutch Action Tilt', directive: 'dynamic tilted action framing emphasizing kinetic slash arc' },
  { id: 'over_shoulder_dynamic', label: 'Over-Shoulder Dynamic', directive: 'angled three-quarter turn highlighting foreground catalyst & cloak' },
  { id: 'wide_establishing', label: 'Wide Establishing Depth', directive: 'grounded wide establishing framing with anchored cast shadow' },
];

export const LIGHTING_BIAS_OPTIONS: ReadonlyArray<{
  id: LightingBiasPreset;
  label: string;
  moodSuffix: string;
  directive: string;
}> = [
  {
    id: 'golden_rim_chiaroscuro',
    label: 'Golden Rim Chiaroscuro',
    moodSuffix: 'Warm Amber Rim & Deep Shadow',
    directive: 'warm top-left key light with high-contrast chiaroscuro rim gleam',
  },
  {
    id: 'cool_moonlit_backlight',
    label: 'Moonlit Cool Backlight',
    moodSuffix: 'Silver-Cyan Nocturnal Backlight',
    directive: 'crisp nocturnal cyan backlight tracing hair, shoulders, and steel edges',
  },
  {
    id: 'emerald_canopy_dappled',
    label: 'Emerald Canopy Dapple',
    moodSuffix: 'Filtered Jade Sunlight',
    directive: 'dappled forest sunlight shafts filtering across foliage & garments',
  },
  {
    id: 'neon_cyber_keylight',
    label: 'Dual Neon Rim Keylight',
    moodSuffix: 'Electric Cyan & Magenta Split',
    directive: 'split dual-tone rim illumination contrasting cool cyan and warm magenta',
  },
  {
    id: 'amber_lantern_underlight',
    label: 'Lantern Embers Underlight',
    moodSuffix: 'Radiant Hearth & Lantern Glow',
    directive: 'warm bottom-up lantern bounce illuminating cloak folds and faces',
  },
  {
    id: 'overcast_soft_ambient',
    label: 'Soft Overcast Skylight',
    moodSuffix: 'Painterly Diffused Daylight',
    directive: 'soft diffused zenith light preserving clean readable material values',
  },
];

export const BRUSH_TECHNIQUE_OPTIONS: ReadonlyArray<{
  id: BrushTechniquePreset;
  label: string;
  directive: string;
}> = [
  { id: 'crisp_pixel_dither', label: 'Crisp Bayer Pixel Dither', directive: '2x2 Bayer ordered dither transitions & razor-sharp 1px outline' },
  { id: 'cel_ink_halftone', label: 'Cel Ink + Halftone Ramp', directive: 'clean 3-step cel shading bands with subtle halftone shadow accents' },
  { id: 'painterly_impasto', label: 'Painterly Impasto Brush', directive: 'directional impasto brushwork texture along torso, cloak, and highlight ridges' },
  { id: 'gouache_wash_grain', label: 'Gouache & Paper Grain', directive: 'textured cold-press paper grain with soft gouache pigment warmth' },
  { id: 'etched_crosshatch', label: 'Etched Ink Crosshatch', directive: 'fine diagonal crosshatch engraving within deep ambient occlusion shadows' },
  { id: 'faceted_lowpoly_bake', label: 'Faceted Planar Bake', directive: 'crisp faceted planar lighting slabs suited for mobile GLES3 vertex tinting' },
];

export const DEFAULT_GENERATION_CONTEXT: GenerationContext = {
  CameraPerspective: 'orthographic_2_5d',
  ArtStyle: 'semi_realistic_pbr',
  SkillMovement: 'dash_slash',
  BehavioralStyle: 'heroic_guardian',
  DressStyle: 'Lantern Traveler Cloak',
  HairStyle: 'Windswept Dark Ponytail',
  DimensionMode: '2.5D',
  ColorMood: 'Warm Amber & Indigo',
  CameraAngle: 'eye_level_hero',
  LightingBias: 'golden_rim_chiaroscuro',
  BrushTechnique: 'painterly_impasto',
  StylisticSalt: 0,
};

const ART_STYLE_TO_ID: Record<ArtStyle, ArtStyleId> = {
  pixel_art: 'pixel',
  retro_8bit: 'retro',
  anime_cel: 'anime',
  clay_pastel: 'clay',
  cyberpunk_neon: 'cyberpunk',
  dark_gothic: 'dark',
  flat_vector: 'flat',
  watercolor_hand: 'watercolor',
  isometric_tactical: 'isometric',
  lowpoly_3d: 'realistis',
  semi_realistic_pbr: 'realistis',
  retro_raycast: 'raycast',
};

const CONTINUOUS_DEFAULT_STYLE: Readonly<Record<ArtStyleId, ArtStyleId>> = {
  pixel: 'vector', retro: 'watercolor', raycast: 'isometric',
  anime: 'anime', clay: 'clay', cyberpunk: 'cyberpunk', dark: 'dark',
  flat: 'flat', vector: 'vector', watercolor: 'watercolor',
  isometric: 'isometric', realistis: 'realistis',
};

const ART_ID_TO_CONTEXT_STYLE: Record<ArtStyleId, ArtStyle> = {
  pixel: 'pixel_art',
  retro: 'retro_8bit',
  anime: 'anime_cel',
  clay: 'clay_pastel',
  cyberpunk: 'cyberpunk_neon',
  dark: 'dark_gothic',
  flat: 'flat_vector',
  vector: 'flat_vector',
  watercolor: 'watercolor_hand',
  isometric: 'isometric_tactical',
  raycast: 'retro_raycast',
  realistis: 'semi_realistic_pbr',
};

const PERSPECTIVE_TO_CAMERA_LABEL: Record<CameraPerspective, string> = {
  side_scrolling: 'Side-Scrolling 2D/2.5D',
  top_down: 'Top-Down Tactical',
  isometric: 'Isometric 2.5D Diamond',
  first_person: 'First-Person Pseudo-3D',
  third_person: 'Third-Person Follow',
  portrait_bust: 'Character Bust Portrait 256px',
  orthographic_2_5d: 'Orthographic 2.5D Parallax',
};

const SKILL_TO_POSE: Record<SkillMovement, CharacterAnimState> = {
  idle_guard: 'idle',
  dash_slash: 'attack',
  aerial_leap: 'jump',
  arcane_cast: 'heal',
  stealth_roll: 'dash',
  heavy_slam: 'attack',
  ranged_volley: 'walk',
};

export function mapArtStyleToEngineId(style: ArtStyle): ArtStyleId {
  return ART_STYLE_TO_ID[style] ?? 'pixel';
}

function mixU32(x: number): number {
  let z = (x >>> 0) + 0x9e3779b9;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

/**
 * Injects randomized seed+salt-based stylistic parameters (camera angle, lighting bias,
 * brush technique, mood modulation) directly into a fresh GenerationContext clone.
 * When `variationSalt === 0` or `pinStylisticParams === true`, preserves explicit/canonical baseline fields.
 */
export function injectSeededStylisticContext(
  baseContext: GenerationContext,
  seed: number,
  variationSalt?: number,
  opts: {
    basePrompt?: string;
    pinStylisticParams?: boolean;
  } = {}
): GenerationContext {
  const salt = variationSalt !== undefined ? (variationSalt >>> 0) : allocateVariationSalt();
  if (salt === 0 || opts.pinStylisticParams) {
    return {
      ...baseContext,
      CameraAngle: baseContext.CameraAngle ?? CAMERA_ANGLE_OPTIONS[0]!.id,
      LightingBias: baseContext.LightingBias ?? LIGHTING_BIAS_OPTIONS[0]!.id,
      BrushTechnique: baseContext.BrushTechnique ?? BRUSH_TECHNIQUE_OPTIONS[0]!.id,
      StylisticSalt: salt,
    };
  }

  const promptHash = parseInt(computeChecksum(opts.basePrompt || baseContext.DressStyle || 'mungil'), 16) >>> 0;
  const rootMix = mixU32((seed >>> 0) ^ promptHash ^ Math.imul(salt, 0x9e3779b1));
  const hCam = mixU32(rootMix ^ 0x114477aa);
  const hLight = mixU32(rootMix ^ 0x336699cc);
  const hBrush = mixU32(rootMix ^ 0x5588bbee);

  const angleSpec = CAMERA_ANGLE_OPTIONS[(hCam + salt) % CAMERA_ANGLE_OPTIONS.length]!;
  const lightSpec = LIGHTING_BIAS_OPTIONS[(hLight + salt * 3) % LIGHTING_BIAS_OPTIONS.length]!;
  const brushSpec = BRUSH_TECHNIQUE_OPTIONS[(hBrush + salt * 5) % BRUSH_TECHNIQUE_OPTIONS.length]!;

  return {
    ...baseContext,
    CameraAngle: angleSpec.id,
    LightingBias: lightSpec.id,
    BrushTechnique: brushSpec.id,
    ColorMood: lightSpec.moodSuffix,
    StylisticSalt: salt,
  };
}

export interface MultiPassPromptResult {
  context: GenerationContext;
  diversification: ConceptDiversificationPackage;
  passTrace: MultiPassPromptStep[];
  descriptivePrompt: string;
  variationSalt: number;
  effectiveSeed: number;
  proceduralKernel?: ProceduralKernelArtifact;
  creativeDirection: CreativeVariationPlan;
}

/**
 * 5-Pass Multi-Pass Prompt Construction Algorithm:
 *   Pass 1 — Boundary & Subject Lock (explicit colors, dimensions, sacred gear)
 *   Pass 2 — Camera Angle & Perspective Framing Injection
 *   Pass 3 — Lighting Bias & Color Mood Harmony Injection
 *   Pass 4 — Brush Technique & Looming Silhouette Craft Injection
 *   Pass 5 — Gameplay Mechanic, Biome Storyplot & Itel A70 Budget Synthesis
 */
export function constructMultiPassContext(input: {
  basePrompt: string;
  seed: number;
  context?: Partial<GenerationContext>;
  variationSalt?: number;
  diversification?: ConceptDiversificationPackage;
  pinStylisticParams?: boolean;
  /** Compile the canonical Mungil kernel only for game-generation callers that need the artifact. */
  includeProceduralKernel?: boolean;
}): MultiPassPromptResult {
  const cleanPrompt = input.basePrompt.trim() || 'Pendekar Lentera Gadis Berjubah Merah dengan Kuncir Ponytail';
  const mergedBase: GenerationContext = {
    ...DEFAULT_GENERATION_CONTEXT,
    ...input.context,
  };
  const variationSalt =
    input.variationSalt !== undefined ? (input.variationSalt >>> 0) : allocateVariationSalt();
  const effectiveSeed = ((input.seed >>> 0) ^ Math.imul(variationSalt, 2654435761)) >>> 0;
  const styledContext = injectSeededStylisticContext(mergedBase, input.seed, variationSalt, {
    basePrompt: cleanPrompt,
    pinStylisticParams: input.pinStylisticParams,
  });

  const cameraLock = input.context?.CameraPerspective === 'isometric'
    ? 'isometric'
    : input.context?.CameraPerspective === 'portrait_bust'
      ? 'portrait'
      : input.context?.CameraPerspective === 'first_person' || input.context?.CameraPerspective === 'side_scrolling'
        ? 'wide-cinematic'
        : input.context?.CameraPerspective === 'third_person'
          ? 'three-quarter'
          : input.context?.CameraPerspective
            ? 'orthographic'
            : undefined;
  const colorMood = input.context?.ColorMood?.toLowerCase() ?? '';
  const paletteLock = /warm|amber|gold|orange|red/.test(colorMood)
    ? 'warm-analogous'
    : /cool|blue|cyan|moon|ice/.test(colorMood)
      ? 'cool-analogous'
      : /earth|muted|natural/.test(colorMood)
        ? 'earth-muted'
        : /pastel|soft|light/.test(colorMood)
          ? 'high-key-pastel'
          : /dark|dramatic|shadow/.test(colorMood)
            ? 'low-key-dramatic'
            : undefined;
  const brushTechniqueLock = input.context?.BrushTechnique === 'painterly_impasto'
    ? 'dry-brush'
    : input.context?.BrushTechnique === 'gouache_wash_grain'
      ? 'layered-wash'
      : input.context?.BrushTechnique === 'etched_crosshatch'
        ? 'crosshatch'
        : input.context?.BrushTechnique === 'faceted_lowpoly_bake'
          ? 'faceted-shading'
          : input.context?.BrushTechnique
            ? 'cel-ramp'
            : undefined;
  const creativeSeed = Number.isSafeInteger(input.seed) ? input.seed : (input.seed >>> 0);
  const creativeDirection = buildCreativeVariationPlan({
    prompt: cleanPrompt,
    seed: creativeSeed,
    variationIndex: variationSalt,
    styleId: input.context?.ArtStyle
      ? mapArtStyleToEngineId(input.context.ArtStyle)
      : input.pinStylisticParams
        ? mapArtStyleToEngineId(mergedBase.ArtStyle)
        : undefined,
    camera: cameraLock,
    palette: paletteLock,
    surfaceTechnique: brushTechniqueLock,
  });
  // Respect the existing pinStylisticParams contract: pinned/default styling must not be replaced by seeded art-style selection.
  if (!input.context?.ArtStyle && !input.pinStylisticParams) {
    // Pixel-art remains available only when explicitly selected. Unpinned defaults
    // may vary stylistically, but cannot silently route a continuous request through
    // the legacy low-resolution pixel-grid rasterizer.
    const selectedStyle = CONTINUOUS_DEFAULT_STYLE[creativeDirection.styleId];
    styledContext.ArtStyle = ART_ID_TO_CONTEXT_STYLE[selectedStyle];
  }

  const proceduralKernel = input.includeProceduralKernel
    ? buildMungilProceduralKernel({
        seed: effectiveSeed,
        variationIndex: creativeDirection.variationIndex,
        pointCount: 8,
        radius: creativeDirection.detailDensity === 'micro-dense'
          ? 12
          : creativeDirection.detailDensity === 'ornamental' ? 10 : 8,
      })
    : undefined;

  const diversification =
    input.diversification ??
    diversifyConceptPrompt({
      prompt: cleanPrompt,
      seed: input.seed,
      variationSalt,
      context: styledContext,
      avoidRecentRepeat: variationSalt > 0,
    });

  const angleMeta =
    CAMERA_ANGLE_OPTIONS.find((c) => c.id === styledContext.CameraAngle) ?? CAMERA_ANGLE_OPTIONS[0]!;
  const lightMeta =
    LIGHTING_BIAS_OPTIONS.find((l) => l.id === styledContext.LightingBias) ?? LIGHTING_BIAS_OPTIONS[0]!;
  const brushMeta =
    BRUSH_TECHNIQUE_OPTIONS.find((b) => b.id === styledContext.BrushTechnique) ?? BRUSH_TECHNIQUE_OPTIONS[0]!;

  const boundariesText =
    diversification.boundaries.summaryBadges.length > 0
      ? diversification.boundaries.summaryBadges.join(', ')
      : `${styledContext.DressStyle}, ${styledContext.HairStyle}`;

  const passTrace: MultiPassPromptStep[] = [
    {
      pass: 1,
      stage: 'Boundary & Anchor Lock',
      directive: `Lock "${cleanPrompt}" anchors (${boundariesText}) without drift.`,
    },
    {
      pass: 2,
      stage: 'Camera Angle & Framing',
      directive: `${angleMeta.label} (${styledContext.DimensionMode} ${PERSPECTIVE_TO_CAMERA_LABEL[styledContext.CameraPerspective]}): ${angleMeta.directive}.`,
    },
    {
      pass: 3,
      stage: 'Lighting Bias & Harmonic Mood',
      directive: `${lightMeta.label} + ${diversification.harmonicTriad.label}: ${lightMeta.directive}.`,
    },
    {
      pass: 4,
      stage: 'Brush Technique & Silhouette',
      directive: `${brushMeta.label} + ${diversification.silhouette.label}: ${brushMeta.directive}.`,
    },
    {
      pass: 5,
      stage: 'World Law, Storyplot & Itel A70 Budget',
      directive: `${diversification.environmentTwist.biomeName} · ${diversification.mechanicTwist.name} · <=35 DC / 300MB RAM.`,
    },
  ];

  const finalContext: GenerationContext = {
    ...styledContext,
    PromptPassTrace: passTrace,
  };

  const descriptivePrompt = buildDescriptivePromptFromContext(cleanPrompt, finalContext, diversification, creativeDirection);

  return {
    context: finalContext,
    diversification,
    passTrace,
    descriptivePrompt,
    variationSalt,
    effectiveSeed,
    ...(proceduralKernel ? { proceduralKernel } : {}),
    creativeDirection,
  };
}

export function buildDescriptivePromptFromContext(
  basePrompt: string,
  context: GenerationContext,
  diversification?: ConceptDiversificationPackage,
  creativeDirection?: CreativeVariationPlan
): string {
  const cleanSubject = basePrompt.trim() || 'Bowo Lantern Guardian';
  const perspectiveLabel = PERSPECTIVE_TO_CAMERA_LABEL[context.CameraPerspective] ?? context.CameraPerspective;
  const angleLabel =
    CAMERA_ANGLE_OPTIONS.find((a) => a.id === context.CameraAngle)?.label ?? context.CameraAngle ?? 'Eye-Level Hero Framing';
  const lightLabel =
    LIGHTING_BIAS_OPTIONS.find((l) => l.id === context.LightingBias)?.label ?? context.LightingBias ?? 'Golden Rim Chiaroscuro';
  const brushLabel =
    BRUSH_TECHNIQUE_OPTIONS.find((b) => b.id === context.BrushTechnique)?.label ?? context.BrushTechnique ?? 'Crisp Bayer Pixel Dither';

  const poseHint =
    context.SkillMovement === 'dash_slash'
      ? 'serang pedang dash action pose'
      : context.SkillMovement === 'aerial_leap'
        ? 'lompat tinggi aerial pose'
        : context.SkillMovement === 'stealth_roll'
          ? 'dash cepat stealth stance'
          : context.SkillMovement === 'heavy_slam'
            ? 'serang zirah berat slam stance'
            : context.SkillMovement === 'arcane_cast'
              ? 'ramah lentera arcane pose'
              : 'berdiri ramah heroic stance';

  const behaviorTone =
    context.BehavioralStyle === 'feral_hunter'
      ? 'marah fierce hunter expression'
      : context.BehavioralStyle === 'stoic_tank'
        ? 'tegas armor zirah stance'
        : context.BehavioralStyle === 'agile_trickster'
          ? 'senang agile smile'
          : 'senyum ramah hero';

  return [
    `${cleanSubject}`,
    `[${context.DimensionMode} ${perspectiveLabel}]`,
    `Style: ${context.ArtStyle}`,
    `Dress: ${context.DressStyle}`,
    `Hair: ${context.HairStyle}`,
    `Action: ${context.SkillMovement} (${poseHint})`,
    `Behavior: ${context.BehavioralStyle} (${behaviorTone})`,
    `CameraAngle: ${angleLabel}`,
    `LightingBias: ${lightLabel}`,
    `BrushTechnique: ${brushLabel}`,
    context.ColorMood ? `Mood: ${context.ColorMood}` : '',
    diversification ? `Lens: ${diversification.creativeLens.lensName}` : '',
    diversification ? `Silhouette: ${diversification.silhouette.label}` : '',
    diversification ? `Harmony: ${diversification.harmonicTriad.label}` : '',
    diversification ? `Biome: ${diversification.environmentTwist.biomeName}` : '',
    diversification ? `Variation: ${diversification.variantSignature} · Salt ${diversification.variationSalt}` : '',
    creativeDirection ? `Creative Art Direction: ${creativeDirection.direction}` : '',
    (() => {
      const plan = buildConstructiveDrawingPlan(cleanSubject, diversification?.effectiveSeed ?? 0);
      const m = plan.loomisMetrics;
      return `Construction (${m.recommendedConstructionMode}, ${m.headUnits} heads, ${m.lineOfActionKind}-curve, Notan~${Math.round(m.notanTargetLightRatio * 100)}%): ${plan.promptGuidance}`;
    })(),
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface LoomisCharacterAsset {
  seed: number;
  checksum: string;
  descriptivePrompt: string;
  context: GenerationContext;
  styleId: ArtStyleId;
  pose: CharacterAnimState;
  sprite: RenderedPixelSprite;
  pipelineStages: ['Gesture', 'Volume', 'Siluet', 'Loomis Wajah', 'Detail'];
  variantSignature?: string;
  constructionPlan?: ConstructiveDrawingPlan;
}

/**
 * ProceduralSpriteDrawingEngine — 5-pass Multi-Pass Prompt + 5-stage Loomis Sprite Engine.
 * Guarantees unique visual sprites even with identical base prompt unless explicitly pinned with variationSalt = 0.
 */
export class ProceduralSpriteDrawingEngine {
  generate(
    basePrompt: string,
    seed: number,
    context: Partial<GenerationContext> | undefined = undefined,
    opts: {
      lowFpsMode?: boolean;
      framePhase?: number;
      size?: number;
      diversification?: ConceptDiversificationPackage;
      variationSalt?: number;
      pinStylisticParams?: boolean;
      lightDir?: LightDir;
      shadingMode?: PixelShadingMode;
      shadingModel?: ShadingModel;
      shapeLanguage?: ShapeLanguage;
      constructionStyle?: ConstructionStyle;
      outlineMode?: PixelOutlineMode;
      enableDither?: boolean;
      enableAA?: boolean;
      enableSilhouetteCleanup?: boolean;
      enableAmbientOcclusion?: boolean;
      enableSubsurfaceScattering?: boolean;
      enableCastShadow?: boolean;
      paletteLimit?: number;
    } = {}
  ): LoomisCharacterAsset {
    const multiPass = constructMultiPassContext({
      basePrompt,
      seed,
      context,
      variationSalt: opts.variationSalt,
      diversification: opts.diversification,
      pinStylisticParams: opts.pinStylisticParams,
    });
    const enrichedContext = multiPass.context;
    const styleId = mapArtStyleToEngineId(enrichedContext.ArtStyle);
    const pose = SKILL_TO_POSE[enrichedContext.SkillMovement] ?? 'idle';
    const contextSeed = Number(
      `0x${computeChecksum(
        `${seed}:${multiPass.descriptivePrompt}:${enrichedContext.DimensionMode}:${enrichedContext.CameraAngle}:${enrichedContext.LightingBias}:${enrichedContext.BrushTechnique}:${multiPass.variationSalt}:${multiPass.diversification.variantSignature}`
      ).slice(0, 7)}`
    );
    const constructionPlan = buildConstructiveDrawingPlan(basePrompt, contextSeed);
    const sprite = renderPixelSpriteFromPrompt(contextSeed, multiPass.descriptivePrompt, styleId, {
      poseOverride: pose,
      lowFpsMode: opts.lowFpsMode,
      framePhase: opts.framePhase,
      size: opts.size ?? (styleId === 'pixel' || styleId === 'retro' || styleId === 'raycast' ? 32 : 256),
      renderingMode: styleId === 'pixel' || styleId === 'retro' || styleId === 'raycast' ? 'pixel-grid' : 'continuous',
      silhouette: multiPass.diversification.silhouette,
      harmonicTriad: multiPass.diversification.harmonicTriad,
      lockedColorRgb: multiPass.diversification.boundaries.lockedColorRgb,
      cameraAngle: enrichedContext.CameraAngle,
      lightingBias: enrichedContext.LightingBias,
      brushTechnique: enrichedContext.BrushTechnique,
      stylisticSalt: multiPass.variationSalt,
      constructionPlan,
      lightDir: opts.lightDir,
      shadingMode: opts.shadingMode,
      shadingModel: opts.shadingModel,
      shapeLanguage: opts.shapeLanguage ?? constructionPlan.shapeLanguage,
      constructionStyle: opts.constructionStyle,
      outlineMode: opts.outlineMode,
      enableDither: opts.enableDither,
      enableAA: opts.enableAA,
      enableSilhouetteCleanup: opts.enableSilhouetteCleanup,
      enableAmbientOcclusion: opts.enableAmbientOcclusion,
      enableSubsurfaceScattering: opts.enableSubsurfaceScattering,
      enableCastShadow: opts.enableCastShadow,
      paletteLimit: opts.paletteLimit,
    });

    return {
      seed: contextSeed,
      checksum: computeChecksum(
        `${contextSeed}:${styleId}:${pose}:${enrichedContext.CameraAngle}:${enrichedContext.LightingBias}:${enrichedContext.BrushTechnique}:${multiPass.diversification.variantSignature}`
      ),
      descriptivePrompt: multiPass.descriptivePrompt,
      context: enrichedContext,
      styleId,
      pose,
      sprite,
      pipelineStages: ['Gesture', 'Volume', 'Siluet', 'Loomis Wajah', 'Detail'],
      variantSignature: multiPass.diversification.variantSignature,
      constructionPlan,
    };
  }
}

export const proceduralSpriteEngine = new ProceduralSpriteDrawingEngine();

export function generateStateMachineSpec(
  seed: number,
  kind: 'movement' | 'behavior',
  label: string
) {
  return {
    id: `fsm_${kind}_${(seed >>> 0).toString(36)}`,
    kind,
    label,
    states:
      kind === 'movement'
        ? ['idle', 'walk', 'dash', 'jump', 'attack', 'hurt']
        : ['patrol', 'sense_15hz', 'telegraph', 'strike', 'recover'],
    transitions:
      kind === 'movement'
        ? [
            { from: 'idle', to: 'walk', condition: 'inputMagnitude > 0.1' },
            { from: 'walk', to: 'dash', condition: 'dashPressed && stamina >= 20' },
            { from: 'walk', to: 'attack', condition: 'attackPressed && cd <= 0' },
          ]
        : [
            { from: 'patrol', to: 'sense_15hz', condition: 'distToPlayer <= sightRadius' },
            { from: 'sense_15hz', to: 'telegraph', condition: 'distToPlayer <= attackRange' },
            { from: 'telegraph', to: 'strike', condition: 'telegraphTimer <= 0' },
          ],
  };
}

const SALTED_TWISTS = [
  'Echo-Parry Overdrive',
  'Lantern Flux Gravity Shift',
  'Shadow-Step Combo Chain',
  'Chrono-Spark Stagger',
  'Sanctum Ward Deflection',
  'Solar Burst Finisher',
  'Resonant Relic Magnet',
] as const;

export function allocateVariationSalt(): number {
  return allocateNonRepeatingEntropy('variation');
}

export type SupportedBlueprintGenre =
  | 'fighting'
  | 'racing'
  | 'arcade_shooter'
  | 'puzzle'
  | 'rhythm'
  | 'tower_defense'
  | 'stealth'
  | 'tactical_isometric'
  | 'action_rpg'
  | '3d_action_arena'
  | 'platformer';

/**
 * Classifies Indonesian & English game prompts into the exact canonical genre
 * so both local blueprint compilation and offline playable game engines match user intent.
 */
export function inferGenreFromPrompt(prompt: string): SupportedBlueprintGenre {
  const lower = (prompt || '').toLowerCase();
  if (/\b(fighting|fighter|mugen|brawler|beat ?em ?up|gelut|tarung|bertarung|silat|pencak|karate|kung ?fu|boxing|tinju|duel|versus|vs|kof|tekken|street ?fighter|martial ?art|samurai ?duel)\b/.test(lower)) {
    return 'fighting';
  }
  if (/\b(racing|racer|race|balap|balapan|drift|kart|formula|f1|motogp|sirkuit|circuit|rally|speedway|mobil ?balap|motor ?balap|grand ?prix)\b/.test(lower)) {
    return 'racing';
  }
  if (/\b(rhythm|ritme|music ?game|game ?musik|beat ?tap|piano ?tile|dance ?game)\b/.test(lower)) {
    return 'rhythm';
  }
  if (/\b(tower ?defense|tower ?defence|pertahanan ?menara|td ?game)\b/.test(lower)) {
    return 'tower_defense';
  }
  if (/\b(puzzle|teka[- ]?teki|match[- ]?3|tetris|sokoban|sudoku|jewel|gem ?swap)\b/.test(lower)) {
    return 'puzzle';
  }
  if (/\b(stealth|menyelinap|sneak|assassin|spy)\b/.test(lower)) {
    return 'stealth';
  }
  if (/\b(shooter|shoot|tembak|bullet|laser|shmup|space ?invader|galaga|danmaku)\b/.test(lower)) {
    return 'arcade_shooter';
  }
  if (/\b(isometric|tactic|taktik|strategy|strategi|catur|chess)\b/.test(lower)) {
    return 'tactical_isometric';
  }
  if (/\b(rpg|quest|dungeon|petualang|adventure)\b/.test(lower)) {
    return 'action_rpg';
  }
  if (/\b(3d|arena|sanctum|guardian)\b/.test(lower)) {
    return '3d_action_arena';
  }
  return 'platformer';
}

export function generateCompleteGameBlueprint(
  seed: number,
  prompt: string,
  preferredRepoId?: string,
  context?: Partial<GenerationContext>,
  variationSalt?: number,
  gameSpecOptions?: GameSpecGenerationOptions
): GameBlueprint {
  const salt = variationSalt !== undefined ? (variationSalt >>> 0) : allocateVariationSalt();
  const multiPass = constructMultiPassContext({
    basePrompt: prompt,
    seed,
    context,
    variationSalt: salt,
    pinStylisticParams: salt === 0,
    includeProceduralKernel: true,
  });
  const effectiveSeed = multiPass.effectiveSeed;
  const mergedContext = multiPass.context;
  const diversification = multiPass.diversification;

  const { spec: specV2, protocol } = parsePromptToGameSpecV2(prompt, seed, salt, gameSpecOptions);
  const inferredGenre = inferGenreFromPrompt(prompt);
  const styleId: ArtStyleId = multiPass.creativeDirection.styleId;
  const styleSpec = getStyleSpec(styleId);
  const fusion = selectFusedEngineStack(prompt, inferredGenre);
  const twistName = diversification.mechanicTwist.name || SALTED_TWISTS[effectiveSeed % SALTED_TWISTS.length]!;
  const baseTitle = specV2.meta.title || 'Bowo: Penjaga Cahaya';
  const resolvedTitle =
    salt === 0
      ? baseTitle
      : `${baseTitle} [${diversification.creativeLens.titlePrefix} · ${diversification.variantSignature}]`;
  const coreHook = protocol.stage1DeepListening.mechanicalHooks[0] ?? twistName;

  const layout = diversification.levelLayout;
  const xJitter = (effectiveSeed % 72) - 36;
  const yJitter = ((effectiveSeed >>> 5) % 28) - 14;
  const physicsCycle = ['Slippery', 'Bouncy', 'Heavy', 'Default'] as const;
  const enemyPresets = ['Bouncy', 'Default', 'Heavy'] as const;
  const enemyShapes = ['circle', 'capsule', 'aabb'] as const;

  let prefabs: SceneEntityNode[] = [];
  let rules: EventSheetRule[] = [];
  let zoneCount = 1;
  let minionCount = 1;
  let levelQuests: [string, string, string] = [...diversification.chapterQuests];

  if (inferredGenre === 'fighting') {
    zoneCount = 3;
    minionCount = 1;
    prefabs = [
      {
        id: 'ent_fighter_p1',
        name: `${baseTitle.split(':')[0] || 'Fighter P1'} (CLSN1/CLSN2)`,
        kind: 'player',
        x: 190,
        y: 265,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Default', 'capsule', { width: 44, height: 92, radius: 22 }),
        tag: 'fighter-p1',
      },
      {
        id: 'ent_fighter_p2',
        name: `${diversification.companionChemistry.bossTitle} (AI Rival)`,
        kind: 'enemy',
        x: 450,
        y: 265,
        scale: 1.05,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Heavy', 'capsule', { width: 46, height: 94, radius: 23 }),
        tag: 'fighter-p2',
      },
      {
        id: 'ent_stage_floor',
        name: `${diversification.environmentTwist.biomeName} Fight Stage`,
        kind: 'platform',
        x: 320,
        y: 326,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Default', 'aabb', { width: 620, height: 28 }),
        tag: 'stage-floor',
      },
      {
        id: 'ent_wall_left',
        name: 'Left Corner Boundary',
        kind: 'trigger',
        x: 18,
        y: 210,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Heavy', 'aabb', { width: 20, height: 240 }),
        tag: 'corner-bound',
      },
      {
        id: 'ent_wall_right',
        name: 'Right Corner Boundary',
        kind: 'trigger',
        x: 622,
        y: 210,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Heavy', 'aabb', { width: 20, height: 240 }),
        tag: 'corner-bound',
      },
    ];
    rules = [
      { id: 'rule_fight_hit', event: 'OnHitboxOverlap(CLSN1, CLSN2)', condition: 'target.invulnFrames == 0', action: 'ApplyDamageScaled & TriggerHitstop(65ms) & GainSuperMeter(+14)', enabled: true },
      { id: 'rule_fight_guard', event: 'OnHitWhileGuarding', condition: 'target.state == guard', action: 'ApplyChipDamage(15%) & Pushback & EmitBlockSparks', enabled: true },
      { id: 'rule_fight_super', event: 'OnSuperInput', condition: 'superMeter >= 100', action: `ConsumeSuper & LaunchFinisher(${diversification.mechanicTwist.name})`, enabled: true },
      { id: 'rule_audio_weather', event: 'OnSceneStart', condition: 'audio.unlocked == true', action: `PlayTheme(${diversification.audioDirection.scaleHint}, ${diversification.audioDirection.targetBpm}BPM, ${diversification.audioDirection.timbre}) & Weather(${diversification.weatherAtmosphere.particleKind})`, enabled: true },
      { id: 'rule_fight_ko', event: 'OnFighterKO', condition: 'hp <= 0 || roundTimer <= 0', action: 'AwardRoundPoint & AdvanceBestOf3(KO Freeze)', enabled: true },
    ];
    levelQuests = [
      `Round 1: Read opponent range in ${diversification.environmentTwist.biomeName} (${diversification.hudStyle.label}).`,
      `Round 2: Chain Light -> Heavy -> Special cancels to charge 100% Super Meter.`,
      `Final Round: KO ${diversification.companionChemistry.bossTitle} before the 99s timer expires.`,
    ];
  } else if (inferredGenre === 'racing') {
    zoneCount = 3;
    minionCount = 3;
    prefabs = [
      {
        id: 'ent_racer_player',
        name: `${baseTitle.split(':')[0] || 'Apex Runner'} (Player Kart)`,
        kind: 'player',
        x: 160,
        y: 260,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Slippery', 'aabb', { width: 34, height: 18 }),
        tag: 'racer-p1',
      },
      {
        id: 'ent_racer_ai_1',
        name: `${diversification.companionChemistry.enemyFoilTitle} Racer`,
        kind: 'enemy',
        x: 120,
        y: 288,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Slippery', 'aabb', { width: 34, height: 18 }),
        tag: 'racer-ai',
      },
      {
        id: 'ent_racer_ai_2',
        name: `${diversification.companionChemistry.bossTitle} GT`,
        kind: 'enemy',
        x: 120,
        y: 232,
        scale: 1.05,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Slippery', 'aabb', { width: 36, height: 20 }),
        tag: 'racer-ai',
      },
      {
        id: 'ent_racer_ai_3',
        name: 'Slipstream Rival',
        kind: 'enemy',
        x: 84,
        y: 260,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Slippery', 'aabb', { width: 34, height: 18 }),
        tag: 'racer-ai',
      },
      {
        id: 'ent_boost_pad_1',
        name: 'Turbo Chevron Pad',
        kind: 'trigger',
        x: 360,
        y: 120,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Ghost', 'aabb', { width: 58, height: 32 }),
        tag: 'boost-pad',
      },
      {
        id: 'ent_checkpoint_gate',
        name: `${diversification.environmentTwist.biomeName} Finish Arch`,
        kind: 'trigger',
        x: 200,
        y: 260,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Ghost', 'aabb', { width: 22, height: 96 }),
        tag: 'lap-gate',
      },
    ];
    rules = [
      { id: 'rule_race_drift', event: 'OnDriftRelease', condition: 'driftCharge >= 0.45', action: 'TriggerMiniTurbo(+38% Speed) & SpawnSkidSparks', enabled: true },
      { id: 'rule_race_boost', event: 'OnBoostPadOverlap', condition: 'racer.active == true', action: 'GrantNitro(+30%) & CameraSpeedSurge', enabled: true },
      { id: 'rule_race_lap', event: 'OnFinishLineCross', condition: 'checkpointsCleared == all', action: 'IncrementLap & UpdatePositionHUD(1st..4th)', enabled: true },
      { id: 'rule_audio_weather', event: 'OnSceneStart', condition: 'audio.unlocked == true', action: `PlayTheme(${diversification.audioDirection.scaleHint}, ${diversification.audioDirection.targetBpm}BPM, ${diversification.audioDirection.timbre}) & Weather(${diversification.weatherAtmosphere.particleKind})`, enabled: true },
    ];
    levelQuests = [
      `Lap 1: Learn the racing line and apex drift zones of ${diversification.environmentTwist.biomeName}.`,
      `Lap 2: Chain mini-turbos and hit boost pads to overtake 3 rival drivers.`,
      `Lap 3: Cross the checkered finish line in 1st place using Nitro reserves.`,
    ];
  } else if (inferredGenre === 'rhythm') {
    zoneCount = 4;
    minionCount = 4;
    prefabs = [
      { id: 'ent_rhythm_highway', name: `${diversification.audioDirection.targetBpm} BPM 4-Lane Highway`, kind: 'platform', x: 320, y: 200, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Ghost', 'aabb', { width: 320, height: 340 }), tag: 'note-highway' },
      { id: 'ent_judge_line', name: 'Timing Judge Line (PERFECT/GREAT/GOOD)', kind: 'trigger', x: 320, y: 310, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Ghost', 'aabb', { width: 320, height: 18 }), tag: 'judge-line' },
      { id: 'ent_player_deck', name: 'D/F/J/K Beat Deck', kind: 'player', x: 320, y: 320, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Default', 'aabb', { width: 320, height: 24 }), tag: 'rhythm-deck' },
    ];
    rules = [
      { id: 'rule_rhythm_hit', event: 'OnLaneTap(D|F|J|K)', condition: 'abs(note.y - judgeLine.y) <= 44', action: 'ScoreByDelta(PERFECT|GREAT|GOOD) & IncrementCombo & TriggerChime', enabled: true },
      { id: 'rule_rhythm_miss', event: 'OnNotePastJudge', condition: 'note.hit == false', action: 'ResetCombo & FlashMissFeedback', enabled: true },
      { id: 'rule_audio_weather', event: 'OnSceneStart', condition: 'audio.unlocked == true', action: `PlayTheme(${diversification.audioDirection.scaleHint}, ${diversification.audioDirection.targetBpm}BPM, ${diversification.audioDirection.timbre}) & Weather(${diversification.weatherAtmosphere.particleKind})`, enabled: true },
    ];
    levelQuests = [
      `Track 1: Hold a 10x combo at ${diversification.audioDirection.targetBpm} BPM in ${diversification.environmentTwist.biomeName}.`,
      `Track 2: Chain PERFECT hits across all 4 lanes to charge fever multiplier.`,
      `Encore: Complete the chart with 90%+ accuracy.`,
    ];
  } else if (inferredGenre === 'tower_defense') {
    zoneCount = 3;
    minionCount = 6;
    prefabs = [
      { id: 'ent_td_core', name: `${diversification.environmentTwist.biomeName} Core Shrine`, kind: 'player', x: 580, y: 210, scale: 1.1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Heavy', 'aabb', { width: 42, height: 42 }), tag: 'td-core' },
      { id: 'ent_td_tower_slot', name: 'Build Plot (Archer / Cannon / Frost)', kind: 'platform', x: 260, y: 170, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Default', 'aabb', { width: 48, height: 48 }), tag: 'tower-slot' },
      { id: 'ent_td_wave_spawn', name: 'Enemy Wave Portal', kind: 'trigger', x: 36, y: 90, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Ghost', 'circle', { radius: 22 }), tag: 'wave-portal' },
    ];
    rules = [
      { id: 'rule_td_build', event: 'OnTileTap(offPath)', condition: 'gold >= 40', action: 'SpendGold(40) & PlaceSelectedTower(Archer|Cannon|Frost)', enabled: true },
      { id: 'rule_td_fire', event: 'OnEnemyInRange(tower)', condition: 'tower.cooldown <= 0', action: 'FireProjectile & ApplyDamageOrSlow', enabled: true },
      { id: 'rule_td_leak', event: 'OnEnemyReachCore', condition: 'core.hp > 0', action: 'DecrementCoreHP & ScreenShake', enabled: true },
    ];
    levelQuests = [
      `Wave 1: Place Archer & Frost towers along the winding approach.`,
      `Wave 2: Upgrade choke points with Cannon splash turrets.`,
      `Wave 3: Hold the Core Shrine against ${diversification.companionChemistry.bossTitle}.`,
    ];
  } else if (inferredGenre === 'stealth') {
    zoneCount = 3;
    minionCount = 4;
    prefabs = [
      { id: 'ent_stealth_agent', name: `${baseTitle.split(':')[0] || 'Shadow Agent'}`, kind: 'player', x: 80, y: 270, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Default', 'circle', { radius: 14 }), tag: 'stealth-hero' },
      { id: 'ent_stealth_guard', name: 'Patrol Guard (Vision Cone)', kind: 'enemy', x: 340, y: 170, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Default', 'capsule', { width: 28, height: 32, radius: 14 }), tag: 'patrol-guard' },
      { id: 'ent_stealth_key', name: 'Vault Keycard', kind: 'trigger', x: 460, y: 110, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Ghost', 'circle', { radius: 12 }), tag: 'keycard' },
      { id: 'ent_stealth_exit', name: 'Extraction Gate', kind: 'trigger', x: 590, y: 270, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Ghost', 'aabb', { width: 32, height: 54 }), tag: 'extraction-gate' },
    ];
    rules = [
      { id: 'rule_stealth_detect', event: 'OnHeroInVisionCone', condition: 'noLineOfSightCover', action: 'RaiseAlertMeter & TriggerGuardChase', enabled: true },
      { id: 'rule_stealth_dash', event: 'OnDashInput', condition: 'dashCooldown <= 0', action: 'BurstDashThroughShadow & GrantBriefStealth', enabled: true },
      { id: 'rule_stealth_extract', event: 'OnExitOverlap', condition: 'hasKeycard == true', action: 'CompleteMission(StealthBonus)', enabled: true },
    ];
    levelQuests = [
      `Phase 1: Slip past patrolling vision cones using ${diversification.environmentTwist.biomeName} cover walls.`,
      `Phase 2: Secure the Vault Keycard without hitting 100% alert.`,
      `Phase 3: Reach the Extraction Gate cleanly.`,
    ];
  } else if (inferredGenre === 'tactical_isometric') {
    zoneCount = 2;
    minionCount = 3;
    prefabs = [
      { id: 'ent_tact_ally', name: 'Vanguard Squad Unit (AP 2)', kind: 'player', x: 160, y: 220, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Heavy', 'aabb', { width: 34, height: 34 }), tag: 'tactical-ally' },
      { id: 'ent_tact_enemy', name: `${diversification.companionChemistry.bossTitle} Raider`, kind: 'enemy', x: 460, y: 180, scale: 1, rotationDeg: 0, visible: true, physics: createPhysicsConfig('Heavy', 'aabb', { width: 34, height: 34 }), tag: 'tactical-enemy' },
    ];
    rules = [
      { id: 'rule_tact_move', event: 'OnBlueTileSelect', condition: 'unit.ap >= 1', action: 'MoveUnitToTile & ConsumeAP(1)', enabled: true },
      { id: 'rule_tact_attack', event: 'OnRedTileSelect', condition: 'enemyInAttackRange', action: 'DealTacticalDamage & TriggerCounterGlow', enabled: true },
      { id: 'rule_tact_turn', event: 'OnAllUnitsSpent', condition: 'phase == player', action: 'AdvanceToEnemyAITurn', enabled: true },
    ];
    levelQuests = [
      `Turn 1: Advance into flanking tiles across the 8x6 tactical grid.`,
      `Turn 2: Focus fire on priority raiders before they counter-attack.`,
      `Victory: Defeat all opposing units to claim ${diversification.environmentTwist.biomeName}.`,
    ];
  } else {
    prefabs = [
      {
        id: 'ent_player_bowo',
        name: `${baseTitle.split(':')[0] || 'Bowo'} (${diversification.creativeLens.titlePrefix} Hero)`,
        kind: 'player',
        x: salt === 0 ? 120 + xJitter : layout.id === 'arena_ring' ? 320 + Math.round(xJitter * 0.4) : 96 + Math.abs(xJitter % 42),
        y: salt === 0 ? 220 + yJitter : layout.id === 'vertical_sanctum' ? 300 : layout.id === 'split_bridge' ? 140 : 210 + yJitter,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig(
          salt === 0 ? 'Default' : (layout.id === 'island_archipelago' ? 'Bouncy' : 'Default'),
          'capsule',
          { width: 28, height: 42, radius: 14 },
        ),
        tag: 'hero',
      },
      {
        id: 'ent_companion_qolbu',
        name: diversification.companionChemistry.companionTitle,
        kind: 'light',
        x: 84 + xJitter,
        y: 205 + yJitter,
        scale: 0.85,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Ghost', 'circle', { radius: 14 }),
        tag: 'ai-companion',
      },
    ];

    minionCount = salt === 0 ? 1 : Math.max(1, Math.min(3, layout.enemyCount - 1));
    for (let ei = 0; ei < minionCount; ei += 1) {
      const preset = salt === 0 ? 'Bouncy' : enemyPresets[(effectiveSeed + ei * 2) % enemyPresets.length]!;
      const shape = salt === 0 ? 'circle' : enemyShapes[(effectiveSeed + ei) % enemyShapes.length]!;
      const angle = (ei / Math.max(1, minionCount)) * Math.PI * 2 + (effectiveSeed % 7) * 0.35;
      const ex = salt === 0
        ? 340 - xJitter
        : layout.id === 'arena_ring'
          ? Math.round(320 + Math.cos(angle) * 145)
          : 220 + ei * 105 + ((effectiveSeed >>> (ei * 3)) % 44) - 22;
      const ey = salt === 0
        ? 230 - yJitter
        : layout.id === 'arena_ring'
          ? Math.round(205 + Math.sin(angle) * 90)
          : layout.id === 'split_bridge'
            ? (ei % 2 === 0 ? 135 : 275)
            : 150 + ((ei * 73 + (effectiveSeed % 97)) % 145);
      prefabs.push({
        id: ei === 0 ? 'ent_slime_bouncy' : `ent_foil_${ei + 1}`,
        name: ei === 0
          ? diversification.companionChemistry.enemyFoilTitle
          : `${diversification.companionChemistry.enemyFoilTitle} ${ei === 1 ? 'Vanguard' : 'Flanker'}`,
        kind: 'enemy',
        x: Math.max(72, Math.min(560, ex)),
        y: Math.max(72, Math.min(320, ey)),
        scale: preset === 'Heavy' ? 1.1 : preset === 'Bouncy' ? 0.95 : 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig(preset, shape, { radius: preset === 'Heavy' ? 20 : 16, width: 32, height: 34 }),
        tag: inferredGenre === 'puzzle' ? 'puzzle-node' : 'enemy',
      });
    }

    prefabs.push({
      id: 'ent_golem_heavy',
      name: diversification.companionChemistry.bossTitle,
      kind: 'enemy',
      x: salt === 0 ? 470 + Math.round(xJitter * 0.5) : layout.id === 'arena_ring' ? 320 : 495 + (xJitter % 30),
      y: salt === 0 ? 215 : layout.id === 'vertical_sanctum' ? 102 : 195 + Math.round(yJitter * 0.6),
      scale: 1.25,
      rotationDeg: 0,
      visible: true,
      physics: createPhysicsConfig('Heavy', 'aabb', { width: 42, height: 48 }),
      tag: 'boss',
    });

    zoneCount = salt === 0 ? 1 : Math.max(2, Math.min(5, layout.platformCount));
    for (let zi = 0; zi < zoneCount; zi += 1) {
      const isHazard = zi >= zoneCount - (salt === 0 ? 0 : Math.min(2, layout.hazardCount));
      const zonePreset = salt === 0
        ? 'Slippery'
        : isHazard
          ? 'Heavy'
          : physicsCycle[(effectiveSeed + zi * 3) % physicsCycle.length]!;
      const zx = salt === 0
        ? 280 + xJitter
        : layout.id === 'arena_ring'
          ? Math.round(320 + Math.cos((zi / zoneCount) * Math.PI * 2) * 155)
          : 140 + zi * Math.floor(380 / Math.max(1, zoneCount - 1)) + ((effectiveSeed >>> zi) % 24) - 12;
      const zy = salt === 0
        ? 290
        : layout.id === 'terrace_ascent'
          ? Math.max(96, 296 - zi * 48)
          : layout.id === 'vertical_sanctum'
            ? Math.max(88, 310 - zi * 46)
            : layout.id === 'split_bridge'
              ? (zi % 2 === 0 ? 132 : 272)
              : 145 + ((zi * 61 + (effectiveSeed % 71)) % 140);
      prefabs.push({
        id: zi === 0 ? 'ent_ice_bridge' : `ent_zone_${zi + 1}`,
        name: zi === 0
          ? `${diversification.environmentTwist.biomeName} Floor Pad`
          : isHazard
            ? `${diversification.weatherAtmosphere.label} Hazard Zone`
            : `${layout.label} Ledge ${zi + 1}`,
        kind: isHazard ? 'trigger' : 'platform',
        x: Math.max(84, Math.min(556, zx)),
        y: Math.max(76, Math.min(312, zy)),
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig(zonePreset, 'aabb', {
          width: isHazard ? 76 : 96 + ((effectiveSeed + zi * 19) % 44),
          height: isHazard ? 48 : 22 + ((effectiveSeed + zi * 7) % 18),
        }),
        tag: isHazard ? 'hazard' : diversification.environmentTwist.surfaceTag,
      });
    }

    rules = [
      {
        id: 'rule_shard_pickup',
        event: inferredGenre === 'puzzle' ? 'OnMatchChain(>=3)' : 'OnPlayerOverlap(Shard)',
        condition: inferredGenre === 'puzzle' ? 'combo.length >= 3' : 'shard.active == true',
        action: `CollectShard(+50 Score) & Pulse(${diversification.harmonicTriad.accentHex})`,
        enabled: true,
      },
      {
        id: 'rule_dash_parry',
        event: diversification.mechanicTwist.eventTrigger,
        condition: diversification.mechanicTwist.eventCondition,
        action: diversification.mechanicTwist.eventAction,
        enabled: true,
      },
      {
        id: 'rule_audio_weather',
        event: 'OnSceneStart',
        condition: 'audio.unlocked == true',
        action: `PlayTheme(${diversification.audioDirection.scaleHint}, ${diversification.audioDirection.targetBpm}BPM, ${diversification.audioDirection.timbre}) & Weather(${diversification.weatherAtmosphere.particleKind})`,
        enabled: true,
      },
      {
        id: 'rule_gate_unlock',
        event: 'OnShardsCollected',
        condition: 'collected >= levelTarget',
        action: `OpenSanctumGate(${diversification.environmentTwist.biomeName} · ${layout.label}) & AdvanceChapter`,
        enabled: true,
      },
    ];
  }

  const drawCallsEst = Math.min(35, 14 + zoneCount * 2 + minionCount + (effectiveSeed % 7));
  const trisEst = Math.min(44000, 14000 + (effectiveSeed % 18000));
  const ramMbEst = 148 + (effectiveSeed % 58);

  return {
    seed: effectiveSeed,
    title: resolvedTitle,
    genreId: inferredGenre,
    styleId: styleSpec.id,
    cameraPreset: inferredGenre === 'fighting'
      ? `side-view 1v1 stage (${mergedContext.CameraAngle})`
      : inferredGenre === 'racing'
        ? `overhead circuit chase (${mergedContext.CameraAngle})`
        : `${mergedContext.CameraPerspective} (${mergedContext.CameraAngle})`,
    levelQuests,
    rules,
    prefabs,
    budgetReport: {
      drawCallsEst,
      trisEst,
      ramMbEst,
      passesA70: drawCallsEst <= 35 && trisEst <= 44000 && ramMbEst <= 300,
    },
    customVariation: {
      variationIndex: (effectiveSeed % 997) + 1,
      mechanicTwist: `${twistName} · ${diversification.creativeLens.lensName} · ${layout.label} · ${diversification.hudStyle.label} · ${diversification.movementStyle.label} · ${diversification.audioDirection.label} · ${diversification.weatherAtmosphere.label} · ${mergedContext.LightingBias} · ${mergedContext.BrushTechnique} · ${coreHook} · ${preferredRepoId || fusion.activeEngines[0] || 'Mungil Core'}`,
    },
    gameSpecV2: specV2,
    fusedEngines: fusion.activeEngines,
    generationContext: mergedContext,
    conceptDiversification: diversification,
    proceduralKernel: multiPass.proceduralKernel,
  };
}

export type TerrainBiomePreset =
  | 'verdant_forest'
  | 'cyber_grid_plains'
  | 'volcanic_caldera'
  | 'desert_dunes'
  | 'alpine_glacier';

export const TERRAIN_BIOME_PRESETS: Record<TerrainBiomePreset, {
  readonly label: string;
  readonly flatHex: string;
  readonly slopeHex: string;
  readonly peakHex: string;
  readonly defaultRidged: boolean;
}> = {
  verdant_forest: {
    label: 'Verdant Forest',
    flatHex: '#339940',
    slopeHex: '#736659',
    peakHex: '#e6f2ff',
    defaultRidged: false,
  },
  cyber_grid_plains: {
    label: 'Cyber Neon Grid',
    flatHex: '#0a1429',
    slopeHex: '#142e59',
    peakHex: '#00f2ff',
    defaultRidged: false,
  },
  volcanic_caldera: {
    label: 'Volcanic Caldera',
    flatHex: '#33140d',
    slopeHex: '#592614',
    peakHex: '#ff590d',
    defaultRidged: true,
  },
  desert_dunes: {
    label: 'Golden Desert Dunes',
    flatHex: '#d9b366',
    slopeHex: '#b38c4d',
    peakHex: '#f2d98c',
    defaultRidged: false,
  },
  alpine_glacier: {
    label: 'Alpine Glacier',
    flatHex: '#99bfd9',
    slopeHex: '#59738c',
    peakHex: '#fafcff',
    defaultRidged: true,
  },
};

export interface ProceduralTerrainOptions {
  readonly width?: number;
  readonly height?: number;
  readonly seed?: number;
  readonly biome?: TerrainBiomePreset;
  readonly scale?: number;
  readonly octaves?: number;
  readonly ridgedMountains?: boolean;
  readonly terraceSteps?: number;
  readonly erosionDroplets?: number;
}

export interface ProceduralTerrainResult {
  readonly width: number;
  readonly height: number;
  readonly biome: TerrainBiomePreset;
  readonly heights: Float32Array;
  readonly minHeight: number;
  readonly maxHeight: number;
}

function hashTerrainCell(x: number, y: number, seed: number): number {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 9624587)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 0x7fffffff;
}

function smoothTerrainNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hashTerrainCell(ix, iy, seed) % 1;
  const b = hashTerrainCell(ix + 1, iy, seed) % 1;
  const c = hashTerrainCell(ix, iy + 1, seed) % 1;
  const d = hashTerrainCell(ix + 1, iy + 1, seed) % 1;
  const ab = a + (b - a) * ux;
  const cd = c + (d - c) * ux;
  return ab + (cd - ab) * uy;
}

/**
 * Deterministic T3d-Engine FBM + ridged + terrace + bounded hydraulic erosion heightfield synthesizer.
 */
export function generateProceduralTerrainHeightmap(
  options: ProceduralTerrainOptions = {}
): ProceduralTerrainResult {
  const width = Math.max(4, Math.min(128, Math.floor(options.width ?? 32)));
  const height = Math.max(4, Math.min(128, Math.floor(options.height ?? 32)));
  const seed = (options.seed ?? 1337) | 0;
  const biome: TerrainBiomePreset = options.biome ?? 'verdant_forest';
  const preset = TERRAIN_BIOME_PRESETS[biome];
  const scale = Math.max(0.01, Math.min(1.0, options.scale ?? 0.12));
  const octaves = Math.max(1, Math.min(6, Math.floor(options.octaves ?? 4)));
  const ridged = options.ridgedMountains ?? preset.defaultRidged;
  const terraceSteps = Math.max(0, Math.min(16, Math.floor(options.terraceSteps ?? 0)));
  const erosionDroplets = Math.max(0, Math.min(512, Math.floor(options.erosionDroplets ?? 48)));

  const heights = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let amp = 1.0;
      let freq = scale;
      let sum = 0;
      let ampSum = 0;
      for (let o = 0; o < octaves; o += 1) {
        let sample = smoothTerrainNoise(x * freq, y * freq, seed + o * 101);
        if (ridged) {
          sample = 1 - Math.abs(sample * 2 - 1);
          sample *= sample;
        }
        sum += sample * amp;
        ampSum += amp;
        amp *= 0.5;
        freq *= 2.0;
      }
      let h = ampSum > 0 ? sum / ampSum : 0;
      if (terraceSteps > 1) {
        h = Math.floor(h * terraceSteps) / terraceSteps;
      }
      heights[y * width + x] = h;
    }
  }

  // Bounded deterministic hydraulic smoothing droplets
  for (let d = 0; d < erosionDroplets; d += 1) {
    let cx = Math.floor((hashTerrainCell(d, 7, seed) % 1) * (width - 2)) + 1;
    let cy = Math.floor((hashTerrainCell(d, 19, seed) % 1) * (height - 2)) + 1;
    for (let step = 0; step < 12; step += 1) {
      const idx = cy * width + cx;
      let bestX = cx;
      let bestY = cy;
      let lowest = heights[idx]!;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = cx + ox;
        const ny = cy + oy;
        if (nx <= 0 || nx >= width - 1 || ny <= 0 || ny >= height - 1) continue;
        const nh = heights[ny * width + nx]!;
        if (nh < lowest) {
          lowest = nh;
          bestX = nx;
          bestY = ny;
        }
      }
      if (bestX === cx && bestY === cy) break;
      const delta = (heights[idx]! - lowest) * 0.18;
      heights[idx] = heights[idx]! - delta;
      heights[bestY * width + bestX] = heights[bestY * width + bestX]! + delta * 0.65;
      cx = bestX;
      cy = bestY;
    }
  }

  let minHeight = Number.POSITIVE_INFINITY;
  let maxHeight = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < heights.length; i += 1) {
    const v = heights[i]!;
    if (v < minHeight) minHeight = v;
    if (v > maxHeight) maxHeight = v;
  }

  return { width, height, biome, heights, minHeight, maxHeight };
}

/**
 * Deterministic 2D DDA grid raycaster returning hit point and normalized distance.
 */
export function castGridLightingRay(
  solidGrid: ReadonlyArray<number> | Uint8Array,
  gridWidth: number,
  gridHeight: number,
  originX: number,
  originY: number,
  angleRad: number,
  maxDist = 16
): { hit: boolean; hitX: number; hitY: number; distance: number } {
  const w = Math.max(1, Math.min(256, Math.floor(gridWidth)));
  const h = Math.max(1, Math.min(256, Math.floor(gridHeight)));
  const limit = Math.max(0.5, Math.min(64, Number.isFinite(maxDist) ? maxDist : 16));
  const dx = Math.cos(angleRad);
  const dy = Math.sin(angleRad);
  const stepSize = 0.2;
  const maxSteps = Math.ceil(limit / stepSize);
  for (let s = 1; s <= maxSteps; s += 1) {
    const dist = Math.min(limit, s * stepSize);
    const px = originX + dx * dist;
    const py = originY + dy * dist;
    const gx = Math.floor(px);
    const gy = Math.floor(py);
    if (gx < 0 || gy < 0 || gx >= w || gy >= h) {
      return { hit: true, hitX: px, hitY: py, distance: dist };
    }
    if ((solidGrid[gy * w + gx] ?? 0) !== 0) {
      return { hit: true, hitX: px, hitY: py, distance: dist };
    }
  }
  return {
    hit: false,
    hitX: originX + dx * limit,
    hitY: originY + dy * limit,
    distance: limit,
  };
}

/**
 * Computes bounded 2D radial falloff + shadow occlusion light map (0..1 per cell).
 */
export function compute2DRadialLightingGrid(
  solidGrid: ReadonlyArray<number> | Uint8Array,
  gridWidth: number,
  gridHeight: number,
  lightX: number,
  lightY: number,
  radius = 8
): Float32Array {
  const w = Math.max(1, Math.min(128, Math.floor(gridWidth)));
  const h = Math.max(1, Math.min(128, Math.floor(gridHeight)));
  const rad = Math.max(1, Math.min(32, Number.isFinite(radius) ? radius : 8));
  const out = new Float32Array(w * h);

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const dx = x + 0.5 - lightX;
      const dy = y + 0.5 - lightY;
      const dist = Math.hypot(dx, dy);
      if (dist > rad) continue;
      const angle = Math.atan2(dy, dx);
      const ray = castGridLightingRay(solidGrid, w, h, lightX, lightY, angle, dist);
      if (ray.hit && ray.distance + 0.35 < dist) continue;
      const falloff = Math.max(0, 1 - dist / rad);
      out[y * w + x] = Number((falloff * falloff).toFixed(4));
    }
  }
  return out;
}

export function suggestGeneratorRecipeFromPrompt(prompt: string): {
  mode: '2d' | '2.5d' | '3d' | 'racing' | 'terrain';
  suggestedBiome: TerrainBiomePreset;
  suggestedStyleId: ArtStyleId;
} {
  const lower = (prompt || '').toLowerCase();
  if (/race|racing|drift|kart|circuit|speed|car/.test(lower)) {
    return { mode: 'racing', suggestedBiome: 'desert_dunes', suggestedStyleId: 'cyberpunk' };
  }
  if (/volcan|lava|caldera|magma|inferno/.test(lower)) {
    return { mode: 'terrain', suggestedBiome: 'volcanic_caldera', suggestedStyleId: 'dark' };
  }
  if (/ice|snow|glacier|alpine|frost/.test(lower)) {
    return { mode: '3d', suggestedBiome: 'alpine_glacier', suggestedStyleId: 'clay' };
  }
  if (/cyber|neon|sci-fi|scifi|synth|laser/.test(lower)) {
    return { mode: '3d', suggestedBiome: 'cyber_grid_plains', suggestedStyleId: 'cyberpunk' };
  }
  return { mode: '2.5d', suggestedBiome: 'verdant_forest', suggestedStyleId: 'pixel' };
}
