/**
 * Multi-View Visual & Structural Consistency Verifier.
 * Verifies identity (palette/chroma), anatomy (head/centroid vertical alignment),
 * clothing/silhouette (opposing pair symmetry), proportions (bounding-height CV),
 * and lighting (luminance & Notan 2-value balance) across the 8 canonical turnaround views.
 * Also verifies 3D humanoid rig bone symmetry and Loomis proportion alignment.
 */

import { LIVE_DIRECTIONAL_SPRITE_ORDER } from './liveAssetBridge.ts';
import type { HumanoidAsset } from './humanoidGenerator.ts';
import { rec709Luma } from './runtime/core.ts';

export type MultiViewDirection = typeof LIVE_DIRECTIONAL_SPRITE_ORDER[number];

export type MultiViewCheckCategory =
  | 'identity'
  | 'anatomy'
  | 'clothing'
  | 'proportions'
  | 'lighting';

export interface MultiViewRgbaFrame {
  direction: MultiViewDirection;
  width: number;
  height: number;
  rgba: Uint8ClampedArray | Uint8Array;
}

export interface MultiViewCheckResult {
  category: MultiViewCheckCategory;
  passed: boolean;
  metric: string;
  threshold: string;
  detail: string;
}

export interface MultiViewFrameStats {
  direction: MultiViewDirection;
  opaquePixels: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  bboxWidth: number;
  bboxHeight: number;
  centerXNorm: number;
  centerYNorm: number;
  topYNorm: number;
  meanR: number;
  meanG: number;
  meanB: number;
  meanLuminance: number;
  notanLightRatio: number;
}

export interface MultiViewConsistencyOptions {
  alphaThreshold?: number;
  requireAllDirections?: boolean;
  maxPaletteDrift?: number;
  maxVerticalDriftRatio?: number;
  maxOpposingHeightDiffRatio?: number;
  maxOpposingWidthDiffRatio?: number;
  maxHeightCv?: number;
  maxLuminanceDrift?: number;
  maxNotanRatioSpread?: number;
}

export interface MultiViewConsistencyReport {
  passed: boolean;
  coverageCount: number;
  expectedCount: number;
  missingDirections: MultiViewDirection[];
  checks: MultiViewCheckResult[];
  metrics: {
    paletteDrift: number;
    verticalCentroidDriftRatio: number;
    topAlignmentDriftRatio: number;
    opposingHeightDiffRatio: number;
    opposingWidthDiffRatio: number;
    heightCv: number;
    luminanceDrift: number;
    notanRatioSpread: number;
  };
  frameStats: MultiViewFrameStats[];
  note: string;
}

function clampAlphaThreshold(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 16;
  return Math.max(1, Math.min(254, Math.floor(value)));
}

function computeFrameStats(
  frame: MultiViewRgbaFrame,
  alphaThreshold: number,
): MultiViewFrameStats | null {
  const { width, height, rgba, direction } = frame;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return null;
  }
  if (rgba.length < width * height * 4) return null;

  let opaquePixels = 0;
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  let sumX = 0;
  let sumY = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLum = 0;
  let lightPixels = 0;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const i = rowOffset + x * 4;
      const a = rgba[i + 3] ?? 0;
      if (a < alphaThreshold) continue;
      const r = rgba[i] ?? 0;
      const g = rgba[i + 1] ?? 0;
      const b = rgba[i + 2] ?? 0;
      const lum = rec709Luma(r, g, b);
      opaquePixels++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      sumX += x;
      sumY += y;
      sumR += r;
      sumG += g;
      sumB += b;
      sumLum += lum;
      if (lum >= 128) lightPixels++;
    }
  }

  if (opaquePixels === 0 || maxX < minX || maxY < minY) {
    return null;
  }

  const bboxWidth = maxX - minX + 1;
  const bboxHeight = maxY - minY + 1;

  return {
    direction,
    opaquePixels,
    minX,
    maxX,
    minY,
    maxY,
    bboxWidth,
    bboxHeight,
    centerXNorm: sumX / opaquePixels / width,
    centerYNorm: sumY / opaquePixels / height,
    topYNorm: minY / height,
    meanR: sumR / opaquePixels,
    meanG: sumG / opaquePixels,
    meanB: sumB / opaquePixels,
    meanLuminance: sumLum / opaquePixels,
    notanLightRatio: lightPixels / opaquePixels,
  };
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function maxAbsDistanceFromMean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const m = mean(values);
  let maxDist = 0;
  for (const v of values) {
    const d = Math.abs(v - m);
    if (d > maxDist) maxDist = d;
  }
  return maxDist;
}

function coefficientOfVariation(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const m = mean(values);
  if (m <= 1e-6) return 0;
  const variance = values.reduce((acc, v) => acc + (v - m) ** 2, 0) / values.length;
  return Math.sqrt(variance) / m;
}

/**
 * Verifies visual consistency across turnaround RGBA frames covering identity,
 * anatomy, clothing/silhouette symmetry, proportions, and lighting/Notan balance.
 */
export function verifyMultiViewRgbaConsistency(
  frames: readonly MultiViewRgbaFrame[],
  options: MultiViewConsistencyOptions = {},
): MultiViewConsistencyReport {
  const alphaThreshold = clampAlphaThreshold(options.alphaThreshold);
  const requireAllDirections = options.requireAllDirections ?? true;
  const maxPaletteDrift = options.maxPaletteDrift ?? 42;
  const maxVerticalDriftRatio = options.maxVerticalDriftRatio ?? 0.08;
  const maxOpposingHeightDiffRatio = options.maxOpposingHeightDiffRatio ?? 0.14;
  const maxOpposingWidthDiffRatio = options.maxOpposingWidthDiffRatio ?? 0.25;
  const maxHeightCv = options.maxHeightCv ?? 0.09;
  const maxLuminanceDrift = options.maxLuminanceDrift ?? 36;
  const maxNotanRatioSpread = options.maxNotanRatioSpread ?? 0.35;

  const byDirection = new Map<MultiViewDirection, MultiViewFrameStats>();
  for (const frame of frames) {
    const stats = computeFrameStats(frame, alphaThreshold);
    if (stats && !byDirection.has(frame.direction)) {
      byDirection.set(frame.direction, stats);
    }
  }

  const missingDirections = LIVE_DIRECTIONAL_SPRITE_ORDER.filter(
    (dir) => !byDirection.has(dir),
  );
  const frameStats = LIVE_DIRECTIONAL_SPRITE_ORDER
    .map((dir) => byDirection.get(dir))
    .filter((entry): entry is MultiViewFrameStats => entry !== undefined);

  const coverageCount = frameStats.length;
  const expectedCount = LIVE_DIRECTIONAL_SPRITE_ORDER.length;
  const coverageOk = requireAllDirections ? missingDirections.length === 0 : coverageCount >= 2;

  // Identity: max Euclidean RGB distance from the turnaround mean color.
  const meanR = mean(frameStats.map((s) => s.meanR));
  const meanG = mean(frameStats.map((s) => s.meanG));
  const meanB = mean(frameStats.map((s) => s.meanB));
  let paletteDrift = 0;
  for (const s of frameStats) {
    const dist = Math.hypot(s.meanR - meanR, s.meanG - meanG, s.meanB - meanB);
    if (dist > paletteDrift) paletteDrift = dist;
  }

  // Anatomy: vertical centroid & top-of-head alignment drift normalized by frame height.
  const verticalCentroidDriftRatio = maxAbsDistanceFromMean(
    frameStats.map((s) => s.centerYNorm),
  );
  const topAlignmentDriftRatio = maxAbsDistanceFromMean(
    frameStats.map((s) => s.topYNorm),
  );

  // Clothing / Silhouette symmetry across opposing turnaround pairs.
  const opposingPairs: readonly (readonly [MultiViewDirection, MultiViewDirection])[] = [
    ['front', 'back'],
    ['left', 'right'],
    ['front-left', 'front-right'],
    ['back-left', 'back-right'],
  ];
  let opposingHeightDiffRatio = 0;
  let opposingWidthDiffRatio = 0;
  let pairedCount = 0;
  for (const [dirA, dirB] of opposingPairs) {
    const a = byDirection.get(dirA);
    const b = byDirection.get(dirB);
    if (!a || !b) continue;
    pairedCount++;
    const hDiff = Math.abs(a.bboxHeight - b.bboxHeight) / Math.max(1, Math.max(a.bboxHeight, b.bboxHeight));
    const wDiff = Math.abs(a.bboxWidth - b.bboxWidth) / Math.max(1, Math.max(a.bboxWidth, b.bboxWidth));
    if (hDiff > opposingHeightDiffRatio) opposingHeightDiffRatio = hDiff;
    if (wDiff > opposingWidthDiffRatio) opposingWidthDiffRatio = wDiff;
  }

  // Proportions: coefficient of variation of opaque bounding-box height across all views.
  const heightCv = coefficientOfVariation(frameStats.map((s) => s.bboxHeight));

  // Lighting: mean luminance drift & Notan 2-value light-ratio spread across all views.
  const luminanceDrift = maxAbsDistanceFromMean(frameStats.map((s) => s.meanLuminance));
  const notanRatios = frameStats.map((s) => s.notanLightRatio);
  const notanRatioSpread =
    notanRatios.length >= 2
      ? Math.max(...notanRatios) - Math.min(...notanRatios)
      : 0;

  const checks: MultiViewCheckResult[] = [
    {
      category: 'identity',
      passed: coverageOk && paletteDrift <= maxPaletteDrift,
      metric: `${paletteDrift.toFixed(1)} RGB`,
      threshold: `<= ${maxPaletteDrift.toFixed(1)} RGB (${coverageCount}/${expectedCount} views)`,
      detail: coverageOk
        ? `Max palette drift from turnaround mean is ${paletteDrift.toFixed(1)} RGB.`
        : `Missing views: ${missingDirections.join(', ')}.`,
    },
    {
      category: 'anatomy',
      passed:
        coverageOk &&
        verticalCentroidDriftRatio <= maxVerticalDriftRatio &&
        topAlignmentDriftRatio <= maxVerticalDriftRatio,
      metric: `center ${(verticalCentroidDriftRatio * 100).toFixed(1)}% / top ${(topAlignmentDriftRatio * 100).toFixed(1)}%`,
      threshold: `<= ${(maxVerticalDriftRatio * 100).toFixed(1)}%`,
      detail: `Head/crown and center-of-mass alignment stay anchored across ${coverageCount} directions.`,
    },
    {
      category: 'clothing',
      passed:
        coverageOk &&
        pairedCount > 0 &&
        opposingHeightDiffRatio <= maxOpposingHeightDiffRatio &&
        opposingWidthDiffRatio <= maxOpposingWidthDiffRatio,
      metric: `dH ${(opposingHeightDiffRatio * 100).toFixed(1)}% / dW ${(opposingWidthDiffRatio * 100).toFixed(1)}%`,
      threshold: `dH <= ${(maxOpposingHeightDiffRatio * 100).toFixed(1)}%, dW <= ${(maxOpposingWidthDiffRatio * 100).toFixed(1)}%`,
      detail: `Evaluated ${pairedCount} opposing silhouette pairs for outfit/cloak consistency.`,
    },
    {
      category: 'proportions',
      passed: coverageOk && heightCv <= maxHeightCv,
      metric: `CV ${(heightCv * 100).toFixed(1)}%`,
      threshold: `<= ${(maxHeightCv * 100).toFixed(1)}%`,
      detail: `Opaque silhouette height coefficient of variation across ${coverageCount} views.`,
    },
    {
      category: 'lighting',
      passed:
        coverageOk &&
        luminanceDrift <= maxLuminanceDrift &&
        notanRatioSpread <= maxNotanRatioSpread,
      metric: `lum ${luminanceDrift.toFixed(1)} / notan ${(notanRatioSpread * 100).toFixed(1)}%`,
      threshold: `lum <= ${maxLuminanceDrift.toFixed(1)}, notan <= ${(maxNotanRatioSpread * 100).toFixed(1)}%`,
      detail: `Key/shadow luminance and Notan 2-value balance measured across ${coverageCount} views.`,
    },
  ];

  return {
    passed: checks.every((c) => c.passed),
    coverageCount,
    expectedCount,
    missingDirections,
    checks,
    metrics: {
      paletteDrift,
      verticalCentroidDriftRatio,
      topAlignmentDriftRatio,
      opposingHeightDiffRatio,
      opposingWidthDiffRatio,
      heightCv,
      luminanceDrift,
      notanRatioSpread,
    },
    frameStats,
    note: 'Objective pixel-level multi-view consistency metrics only; does not replace human visual review for fine facial/costume details.',
  };
}

export interface HumanoidRigMultiViewCheck {
  id: string;
  passed: boolean;
  metric: string;
  threshold: string;
}

export interface HumanoidRigMultiViewReport {
  passed: boolean;
  boneCount: number;
  maxSymmetryErrorMeters: number;
  checks: HumanoidRigMultiViewCheck[];
}

const SYMMETRIC_BONE_PAIRS: readonly (readonly [string, string])[] = [
  ['LeftShoulder', 'RightShoulder'],
  ['LeftUpperArm', 'RightUpperArm'],
  ['LeftLowerArm', 'RightLowerArm'],
  ['LeftHand', 'RightHand'],
  ['LeftUpperLeg', 'RightUpperLeg'],
  ['LeftLowerLeg', 'RightLowerLeg'],
  ['LeftFoot', 'RightFoot'],
];

/**
 * Verifies 3D humanoid rig symmetry, bone completeness, and Loomis metric validity
 * so front/side/back/diagonal renders maintain consistent anatomical proportions.
 */
export function verifyHumanoidMultiViewRig(
  asset: Pick<HumanoidAsset, 'bones' | 'report' | 'constructionPlan'>,
  maxSymmetryErrorMeters = 0.015,
): HumanoidRigMultiViewReport {
  const boneMap = asset.bones;
  let maxSymmetryError = 0;
  let checkedPairs = 0;
  const missingPairs: string[] = [];

  for (const [leftName, rightName] of SYMMETRIC_BONE_PAIRS) {
    const left = boneMap.get(leftName);
    const right = boneMap.get(rightName);
    if (!left || !right) {
      missingPairs.push(`${leftName}/${rightName}`);
      continue;
    }
    checkedPairs++;
    const leftLen = Math.hypot(left.position.x, left.position.y, left.position.z);
    const rightLen = Math.hypot(right.position.x, right.position.y, right.position.z);
    const err = Math.abs(leftLen - rightLen);
    if (err > maxSymmetryError) maxSymmetryError = err;
  }

  const boneCount = boneMap.size;
  const height = asset.report?.targetHeight ?? 0;
  const finiteHeight = Number.isFinite(height) && height >= 0.4 && height <= 3.5;
  const loomis = asset.constructionPlan?.loomisMetrics;
  const loomisValid = loomis
    ? Number.isFinite(loomis.headUnits) &&
      loomis.headUnits >= 2 &&
      loomis.headUnits <= 10 &&
      Number.isFinite(loomis.shoulderToPelvisRatio) &&
      loomis.shoulderToPelvisRatio > 0
    : true;

  const checks: HumanoidRigMultiViewCheck[] = [
    {
      id: 'canonical_bone_count',
      passed: boneCount >= 20 && missingPairs.length === 0,
      metric: `${boneCount} bones (${checkedPairs}/${SYMMETRIC_BONE_PAIRS.length} L/R pairs)`,
      threshold: '>= 20 bones, all L/R pairs present',
    },
    {
      id: 'bilateral_bone_symmetry',
      passed: missingPairs.length === 0 && maxSymmetryError <= maxSymmetryErrorMeters,
      metric: `${(maxSymmetryError * 1000).toFixed(2)} mm`,
      threshold: `<= ${(maxSymmetryErrorMeters * 1000).toFixed(1)} mm`,
    },
    {
      id: 'target_height_bounds',
      passed: finiteHeight,
      metric: `${height.toFixed(3)} m`,
      threshold: '0.400 m .. 3.500 m',
    },
    {
      id: 'loomis_metrics_validity',
      passed: loomisValid,
      metric: loomis
        ? `${loomis.headUnits.toFixed(1)} heads / S:P ${loomis.shoulderToPelvisRatio.toFixed(2)}`
        : 'not attached',
      threshold: '2..10 heads, positive S:P ratio',
    },
  ];

  return {
    passed: checks.every((c) => c.passed),
    boneCount,
    maxSymmetryErrorMeters: maxSymmetryError,
    checks,
  };
}
