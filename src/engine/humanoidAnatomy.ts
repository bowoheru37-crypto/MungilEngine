/**
 * Deterministic craniofacial construction primitives for the procedural humanoid.
 *
 * This is a geometry scaffold, not a face-identification system or a claim of
 * photorealistic reconstruction. Coordinates are in the generator's canonical
 * humanoid space; all outputs are bounded and serializable for QA evidence.
 */
export interface MediaPipeNormalizedFaceLandmark {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Dependency-free boundary for MediaPipe Face Landmarker normalized output. */
export interface MediaPipeFaceReferenceInput {
  readonly landmarks: readonly MediaPipeNormalizedFaceLandmark[];
  readonly imageWidth: number;
  readonly imageHeight: number;
  /** True when the input frame was mirrored before inference. */
  readonly mirrored?: boolean;
  /**
   * Optional MediaPipe 4×4 canonical-to-observed face pose matrix, flattened
   * row-major. Translation is ignored after eye-center normalization; its
   * validated uniform-scale/rotation portion removes camera yaw, pitch and roll.
   */
  readonly facialTransformationMatrix?: ArrayLike<number>;
}

/** Non-biometric provenance only; raw reference landmarks are deliberately not retained. */
export interface CraniofacialReferenceFit {
  readonly provider: 'mediapipe-face-landmarker';
  readonly sourceLandmarkCount: 468 | 478;
  readonly fittedLandmarkCount: number;
  readonly canonicalFaceWidth: 0.29;
  readonly mirrored: boolean;
  /** In-plane roll removed from the eye axis, or pose-matrix roll when supplied. */
  readonly referenceRollDeg: number;
  /** Pose estimates from the optional canonical-to-observed matrix; zero without it. */
  readonly referenceYawDeg: number;
  readonly referencePitchDeg: number;
  readonly poseCompensated: boolean;
}

export interface CraniofacialMetricInput {
  headUnits: number;
  jawWedgeRatio: number;
  cranialYawDeg: number;
  cranialPitchDeg: number;
  /** Optional, user-supplied geometric reference; never used for identity matching. */
  referenceFace?: MediaPipeFaceReferenceInput;
}

export interface CraniofacialMass {
  name: string;
  x: number;
  y: number;
  z: number;
  strength: number;
  region: 'skin';
}

export interface CraniofacialLandmark {
  name: string;
  position: readonly [number, number, number];
}

export interface CraniofacialConstruction {
  schemaVersion: 2;
  coordinateSpace: 'mungil-humanoid-local';
  method: 'loomis-cranium-jaw-wedge-asaro-reilly';
  headUnits: number;
  jawWidth: number;
  masses: readonly CraniofacialMass[];
  landmarks: readonly CraniofacialLandmark[];
  referenceFit?: CraniofacialReferenceFit;
  limitations: readonly string[];
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

function finiteMetric(name: string, value: number): number {
  if (!Number.isFinite(value)) throw new RangeError(`CRANIOFACIAL_${name.toUpperCase()}_MUST_BE_FINITE`);
  return value;
}

type FacePoint = readonly [number, number, number];

interface MediaPipeFaceFit {
  readonly anchors: Readonly<Record<string, FacePoint>>;
  readonly metadata: CraniofacialReferenceFit;
}

interface FacePoseRotation {
  /** Row-major orthonormal rotation. MediaPipe's uniform scale is removed. */
  readonly rows: readonly [FacePoint, FacePoint, FacePoint];
  readonly yawDeg: number;
  readonly pitchDeg: number;
  readonly rollDeg: number;
}

/**
 * Validates MediaPipe's row-major canonical-to-observed 4×4 affine matrix and
 * extracts only its proper rotation. Translation cancels after face centering;
 * uniform scale is handled by the landmark-derived face-width normalization.
 */
function readMediaPipeFacePoseRotation(matrix: ArrayLike<number> | undefined): FacePoseRotation | undefined {
  if (matrix === undefined) return undefined;
  if (matrix === null || typeof matrix !== 'object' || matrix.length !== 16) {
    throw new TypeError('CRANIOFACIAL_MEDIAPIPE_POSE_MATRIX_INVALID');
  }
  const values = Array.from(matrix);
  if (values.length !== 16 || !values.every(Number.isFinite)) {
    throw new TypeError('CRANIOFACIAL_MEDIAPIPE_POSE_MATRIX_INVALID');
  }
  const epsilon = 1e-4;
  if (Math.abs(values[12]!) > epsilon || Math.abs(values[13]!) > epsilon ||
      Math.abs(values[14]!) > epsilon || Math.abs(values[15]! - 1) > epsilon ||
      Math.abs(values[3]!) > 1e5 || Math.abs(values[7]!) > 1e5 || Math.abs(values[11]!) > 1e5) {
    throw new RangeError('CRANIOFACIAL_MEDIAPIPE_POSE_MATRIX_AFFINE_INVALID');
  }
  const rawRows: [FacePoint, FacePoint, FacePoint] = [
    [values[0]!, values[1]!, values[2]!],
    [values[4]!, values[5]!, values[6]!],
    [values[8]!, values[9]!, values[10]!],
  ];
  const rowLength = (row: FacePoint) => Math.hypot(row[0], row[1], row[2]);
  const lengths = rawRows.map(rowLength);
  const uniformScale = (lengths[0]! + lengths[1]! + lengths[2]!) / 3;
  if (!Number.isFinite(uniformScale) || uniformScale < 0.1 || uniformScale > 10 ||
      lengths.some((value) => Math.abs(value - uniformScale) > uniformScale * 0.02)) {
    throw new RangeError('CRANIOFACIAL_MEDIAPIPE_POSE_MATRIX_SCALE_INVALID');
  }
  const rows = rawRows.map((row) => row.map((value) => value / uniformScale) as unknown as FacePoint) as
    unknown as [FacePoint, FacePoint, FacePoint];
  const dot = (left: FacePoint, right: FacePoint) =>
    left[0] * right[0] + left[1] * right[1] + left[2] * right[2];
  if (Math.abs(dot(rows[0], rows[1])) > 0.02 || Math.abs(dot(rows[0], rows[2])) > 0.02 ||
      Math.abs(dot(rows[1], rows[2])) > 0.02) {
    throw new RangeError('CRANIOFACIAL_MEDIAPIPE_POSE_MATRIX_ORTHOGONALITY_INVALID');
  }
  const [r0, r1, r2] = rows;
  const determinant = r0[0] * (r1[1] * r2[2] - r1[2] * r2[1]) -
    r0[1] * (r1[0] * r2[2] - r1[2] * r2[0]) +
    r0[2] * (r1[0] * r2[1] - r1[1] * r2[0]);
  if (!Number.isFinite(determinant) || determinant < 0.98 || determinant > 1.02) {
    throw new RangeError('CRANIOFACIAL_MEDIAPIPE_POSE_MATRIX_DETERMINANT_INVALID');
  }

  // Standard ZYX yaw/pitch/roll decomposition of the row-major rotation.
  const pitch = Math.asin(clamp(-r2[0], -1, 1));
  const cosinePitch = Math.cos(pitch);
  const yaw = Math.abs(cosinePitch) > 1e-6 ? Math.atan2(r1[0], r0[0]) : Math.atan2(-r0[1], r1[1]);
  const roll = Math.abs(cosinePitch) > 1e-6 ? Math.atan2(r2[1], r2[2]) : 0;
  const toDegrees = (value: number) => Number((value * 180 / Math.PI).toFixed(3));
  return { rows, yawDeg: toDegrees(yaw), pitchDeg: toDegrees(pitch), rollDeg: toDegrees(roll) };
}

/** Converts an observed 3D offset into the canonical face frame using Rᵀ. */
function dePoseFaceOffset(x: number, y: number, z: number, pose: FacePoseRotation): FacePoint {
  const { rows } = pose;
  return [
    rows[0][0] * x + rows[1][0] * y + rows[2][0] * z,
    rows[0][1] * x + rows[1][1] * y + rows[2][1] * z,
    rows[0][2] * x + rows[1][2] * y + rows[2][2] * z,
  ];
}

/**
 * Adapts stable Face Mesh landmark indices to Mungil's local frontal-face space.
 * This is bounded geometry fitting, not biometric identification or identity matching.
 */
function fitMediaPipeFaceLandmarks(input: MediaPipeFaceReferenceInput): MediaPipeFaceFit {
  if (!input || !Array.isArray(input.landmarks) ||
      (input.landmarks.length !== 468 && input.landmarks.length !== 478)) {
    throw new TypeError('CRANIOFACIAL_MEDIAPIPE_LANDMARK_COUNT_INVALID');
  }
  if (!Number.isSafeInteger(input.imageWidth) || !Number.isSafeInteger(input.imageHeight) ||
      input.imageWidth < 32 || input.imageHeight < 32 ||
      input.imageWidth > 8192 || input.imageHeight > 8192) {
    throw new RangeError('CRANIOFACIAL_MEDIAPIPE_IMAGE_DIMENSIONS_INVALID');
  }
  if (input.mirrored !== undefined && typeof input.mirrored !== 'boolean') {
    throw new TypeError('CRANIOFACIAL_MEDIAPIPE_MIRROR_FLAG_INVALID');
  }
  const facePose = readMediaPipeFacePoseRotation(input.facialTransformationMatrix);
  for (const point of input.landmarks) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z) ||
        point.x < -0.05 || point.x > 1.05 || point.y < -0.05 || point.y > 1.05 ||
        Math.abs(point.z) > 2) {
      throw new RangeError('CRANIOFACIAL_MEDIAPIPE_LANDMARK_VALUE_INVALID');
    }
  }

  const get = (index: number): MediaPipeNormalizedFaceLandmark => {
    const point = input.landmarks[index];
    if (!point) throw new RangeError('CRANIOFACIAL_MEDIAPIPE_REQUIRED_LANDMARK_MISSING:' + index);
    return point;
  };
  const average = (indices: readonly number[]): MediaPipeNormalizedFaceLandmark => {
    let x = 0, y = 0, z = 0;
    for (const index of indices) {
      const point = get(index);
      x += point.x; y += point.y; z += point.z;
    }
    return { x: x / indices.length, y: y / indices.length, z: z / indices.length };
  };

  // 234/454 are lateral face anchors; 33/133 and 362/263 are eye corners.
  const faceA = get(234);
  const faceB = get(454);
  const faceDelta = facePose
    ? dePoseFaceOffset(
        (faceB.x - faceA.x) * input.imageWidth,
        -(faceB.y - faceA.y) * input.imageHeight,
        -(faceB.z - faceA.z) * input.imageWidth,
        facePose,
      )
    : undefined;
  const faceWidthPx = faceDelta
    ? Math.hypot(faceDelta[0], faceDelta[1], faceDelta[2])
    : Math.hypot(
        (faceB.x - faceA.x) * input.imageWidth,
        (faceB.y - faceA.y) * input.imageHeight,
      );
  if (!Number.isFinite(faceWidthPx) || faceWidthPx < input.imageWidth * 0.08 ||
      faceWidthPx > input.imageWidth * 0.95) {
    throw new RangeError('CRANIOFACIAL_MEDIAPIPE_FACE_WIDTH_INVALID');
  }
  const eyeA = average([33, 133]);
  const eyeB = average([362, 263]);
  const eyeDeltaX = (eyeB.x - eyeA.x) * input.imageWidth;
  const eyeDeltaY = (eyeB.y - eyeA.y) * input.imageHeight;
  const eyeDelta = facePose
    ? dePoseFaceOffset(
        (eyeB.x - eyeA.x) * input.imageWidth,
        -(eyeB.y - eyeA.y) * input.imageHeight,
        -(eyeB.z - eyeA.z) * input.imageWidth,
        facePose,
      )
    : undefined;
  const eyeSpanPx = eyeDelta
    ? Math.hypot(eyeDelta[0], eyeDelta[1], eyeDelta[2])
    : Math.hypot(eyeDeltaX, eyeDeltaY);
  if (eyeSpanPx < faceWidthPx * 0.12 || eyeSpanPx > faceWidthPx * 0.9) {
    throw new RangeError('CRANIOFACIAL_MEDIAPIPE_EYE_SPAN_INVALID');
  }

  const eyeCenter = average([33, 133, 362, 263]);
  const scale = 0.29 / faceWidthPx;
  const mirrorSign = input.mirrored ? -1 : 1;
  // With a supplied pose matrix, remove the full 3D head orientation before
  // measuring proportions. Otherwise retain the compatible eye-axis roll path.
  let rollRad = facePose ? 0 : Math.atan2(eyeDeltaY, eyeDeltaX);
  if (!facePose && rollRad > Math.PI / 2) rollRad -= Math.PI;
  else if (!facePose && rollRad < -Math.PI / 2) rollRad += Math.PI;
  const cosRoll = Math.cos(rollRad);
  const sinRoll = Math.sin(rollRad);
  const toLocal = (point: MediaPipeNormalizedFaceLandmark): FacePoint => {
    const dx = (point.x - eyeCenter.x) * input.imageWidth;
    const localY = -(point.y - eyeCenter.y) * input.imageHeight;
    const localZ = -(point.z - eyeCenter.z) * input.imageWidth;
    const canonical = facePose
      ? dePoseFaceOffset(dx, localY, localZ, facePose)
      : [dx * cosRoll - localY * sinRoll, dx * sinRoll + localY * cosRoll, localZ] as const;
    return [
      clamp(canonical[0] * scale * mirrorSign, -0.18, 0.18),
      clamp(canonical[1] * scale + 0.025, -0.22, 0.14),
      clamp(0.145 + canonical[2] * scale, 0, 0.30),
    ];
  };
  const byX = (points: readonly FacePoint[]) => [...points].sort((a, b) => a[0] - b[0]);
  const eyes = byX([toLocal(eyeA), toLocal(eyeB)]);
  const mouthCorners = byX([toLocal(get(61)), toLocal(get(291))]);
  const jaw = byX([toLocal(get(172)), toLocal(get(397))]);
  const zygion = byX([toLocal(faceA), toLocal(faceB)]);
  const mouthCenter = toLocal(average([61, 291]));

  const anchors: Record<string, FacePoint> = {
    'left-eye-center': eyes[0]!,
    'right-eye-center': eyes[1]!,
    'brow-center': toLocal(get(9)),
    'nose-bridge': toLocal(get(6)),
    'nose-tip': toLocal(get(4)),
    'mouth-center': mouthCenter,
    'chin': toLocal(get(152)),
    'left-jaw-angle': jaw[0]!,
    'right-jaw-angle': jaw[1]!,
    'left-zygion': zygion[0]!,
    'right-zygion': zygion[1]!,
    'upper-lip-center': toLocal(get(13)),
    'lower-lip-center': toLocal(get(14)),
    'left-mouth-corner': mouthCorners[0]!,
    'right-mouth-corner': mouthCorners[1]!,
  };
  return {
    anchors,
    metadata: {
      provider: 'mediapipe-face-landmarker',
      sourceLandmarkCount: input.landmarks.length as 468 | 478,
      fittedLandmarkCount: Object.keys(anchors).length,
      canonicalFaceWidth: 0.29,
      mirrored: Boolean(input.mirrored),
      referenceRollDeg: facePose ? facePose.rollDeg : Number((rollRad * 180 / Math.PI).toFixed(3)),
      referenceYawDeg: facePose?.yawDeg ?? 0,
      referencePitchDeg: facePose?.pitchDeg ?? 0,
      poseCompensated: Boolean(facePose),
    },
  };
}

/**
 * Creates a bounded Loomis/Asaro/Reilly-inspired face scaffold.
 * The masses are consumed by the existing MarchingCubes body owner so the
 * generator retains one mesh, one skeleton and its established export contract.
 */
export function buildCraniofacialConstruction(input: CraniofacialMetricInput): CraniofacialConstruction {
  const headUnits = clamp(finiteMetric('head_units', input.headUnits), 3, 9);
  const jawWedgeRatio = clamp(finiteMetric('jaw_wedge_ratio', input.jawWedgeRatio), 0.35, 1.2);
  const yaw = finiteMetric('cranial_yaw_deg', input.cranialYawDeg);
  const pitch = finiteMetric('cranial_pitch_deg', input.cranialPitchDeg);
  if (Math.abs(yaw) > 90 || Math.abs(pitch) > 90) {
    throw new RangeError('CRANIOFACIAL_CRANIAL_ORIENTATION_OUT_OF_RANGE');
  }

  const scale = clamp(7.5 / headUnits, 0.78, 1.22);
  const jawWidth = clamp(0.105 * jawWedgeRatio / 0.72, 0.075, 0.145);
  const centerY = 1.79;
  const yawRad = yaw * Math.PI / 180;
  const pitchRad = pitch * Math.PI / 180;
  const transformPoint = (x: number, y: number, z: number): readonly [number, number, number] => {
    const sx = x * scale;
    const sy = y * scale;
    const sz = z * scale;
    const pitchedY = sy * Math.cos(pitchRad) - sz * Math.sin(pitchRad);
    const pitchedZ = sy * Math.sin(pitchRad) + sz * Math.cos(pitchRad);
    const yawedX = sx * Math.cos(yawRad) + pitchedZ * Math.sin(yawRad);
    const yawedZ = -sx * Math.sin(yawRad) + pitchedZ * Math.cos(yawRad);
    return [yawedX, centerY + pitchedY, yawedZ];
  };
  const at = transformPoint;

  const masses: CraniofacialMass[] = [
    { name: 'jaw-wedge-left', x: -jawWidth * 0.62, y: -0.105, z: 0.045, strength: 0.31, region: 'skin' },
    { name: 'jaw-wedge-right', x: jawWidth * 0.62, y: -0.105, z: 0.045, strength: 0.31, region: 'skin' },
    { name: 'chin-plane', x: 0, y: -0.15, z: 0.082, strength: 0.17, region: 'skin' },
    { name: 'cheek-plane-left', x: -0.092, y: -0.035, z: 0.075, strength: 0.12, region: 'skin' },
    { name: 'cheek-plane-right', x: 0.092, y: -0.035, z: 0.075, strength: 0.12, region: 'skin' },
    { name: 'brow-ridge-left', x: -0.052, y: 0.047, z: 0.112, strength: 0.075, region: 'skin' },
    { name: 'brow-ridge-right', x: 0.052, y: 0.047, z: 0.112, strength: 0.075, region: 'skin' },
    { name: 'nose-bridge', x: 0, y: -0.005, z: 0.145, strength: 0.085, region: 'skin' },
    { name: 'nose-tip', x: 0, y: -0.052, z: 0.176, strength: 0.055, region: 'skin' },
    { name: 'mouth-muzzle', x: 0, y: -0.095, z: 0.125, strength: 0.045, region: 'skin' },
    { name: 'ear-left', x: -0.145, y: -0.005, z: 0.005, strength: 0.065, region: 'skin' },
    { name: 'ear-right', x: 0.145, y: -0.005, z: 0.005, strength: 0.065, region: 'skin' },
    { name: 'zygomatic-left', x: -0.115, y: -0.02, z: 0.065, strength: 0.055, region: 'skin' },
    { name: 'zygomatic-right', x: 0.115, y: -0.02, z: 0.065, strength: 0.055, region: 'skin' },
    { name: 'orbit-rim-left', x: -0.066, y: 0.028, z: 0.12, strength: 0.04, region: 'skin' },
    { name: 'orbit-rim-right', x: 0.066, y: 0.028, z: 0.12, strength: 0.04, region: 'skin' },
    { name: 'alar-left', x: -0.034, y: -0.058, z: 0.142, strength: 0.035, region: 'skin' },
    { name: 'alar-right', x: 0.034, y: -0.058, z: 0.142, strength: 0.035, region: 'skin' },
    { name: 'philtrum', x: 0, y: -0.087, z: 0.137, strength: 0.02, region: 'skin' },
    { name: 'upper-lip', x: 0, y: -0.109, z: 0.137, strength: 0.033, region: 'skin' },
    { name: 'lower-lip', x: 0, y: -0.134, z: 0.125, strength: 0.03, region: 'skin' },
    { name: 'mouth-corner-left', x: -0.044, y: -0.112, z: 0.121, strength: 0.018, region: 'skin' },
    { name: 'mouth-corner-right', x: 0.044, y: -0.112, z: 0.121, strength: 0.018, region: 'skin' },
    { name: 'mandibular-body-left', x: -jawWidth * 0.5, y: -0.14, z: 0.06, strength: 0.05, region: 'skin' },
    { name: 'mandibular-body-right', x: jawWidth * 0.5, y: -0.14, z: 0.06, strength: 0.05, region: 'skin' },
  ];

  const landmarks: CraniofacialLandmark[] = [
    { name: 'cranium-center', position: at(0, 0, 0) },
    { name: 'brow-center', position: at(0, 0.047, 0.112) },
    { name: 'left-eye-center', position: at(-0.052, 0.025, 0.145) },
    { name: 'right-eye-center', position: at(0.052, 0.025, 0.145) },
    { name: 'nose-bridge', position: at(0, -0.005, 0.145) },
    { name: 'nose-tip', position: at(0, -0.052, 0.176) },
    { name: 'mouth-center', position: at(0, -0.095, 0.125) },
    { name: 'chin', position: at(0, -0.15, 0.082) },
    { name: 'left-jaw-angle', position: at(-jawWidth * 0.62, -0.105, 0.045) },
    { name: 'right-jaw-angle', position: at(jawWidth * 0.62, -0.105, 0.045) },
    { name: 'left-ear-attachment', position: at(-0.145, -0.005, 0.005) },
    { name: 'right-ear-attachment', position: at(0.145, -0.005, 0.005) },
    { name: 'glabella', position: at(0, 0.04, 0.12) },
    { name: 'nasion', position: at(0, 0.018, 0.137) },
    { name: 'left-inner-canthus', position: at(-0.027, 0.025, 0.145) },
    { name: 'left-outer-canthus', position: at(-0.078, 0.025, 0.137) },
    { name: 'right-inner-canthus', position: at(0.027, 0.025, 0.145) },
    { name: 'right-outer-canthus', position: at(0.078, 0.025, 0.137) },
    { name: 'left-zygion', position: at(-0.13, -0.025, 0.06) },
    { name: 'right-zygion', position: at(0.13, -0.025, 0.06) },
    { name: 'left-alare', position: at(-0.037, -0.057, 0.141) },
    { name: 'right-alare', position: at(0.037, -0.057, 0.141) },
    { name: 'subnasale', position: at(0, -0.073, 0.151) },
    { name: 'philtrum', position: at(0, -0.087, 0.137) },
    { name: 'upper-lip-center', position: at(0, -0.109, 0.137) },
    { name: 'stomion', position: at(0, -0.122, 0.135) },
    { name: 'lower-lip-center', position: at(0, -0.134, 0.125) },
    { name: 'left-mouth-corner', position: at(-0.044, -0.112, 0.121) },
    { name: 'right-mouth-corner', position: at(0.044, -0.112, 0.121) },
    { name: 'menton', position: at(0, -0.18, 0.075) },
    { name: 'left-gonion', position: at(-jawWidth * 0.62, -0.105, 0.045) },
    { name: 'right-gonion', position: at(jawWidth * 0.62, -0.105, 0.045) },
    { name: 'left-tragion', position: at(-0.15, -0.005, 0.005) },
    { name: 'right-tragion', position: at(0.15, -0.005, 0.005) },
  ];

  const baseLandmarkByName = new Map(landmarks.map((landmark) => [landmark.name, landmark.position]));
  const referenceFit = input.referenceFace ? fitMediaPipeFaceLandmarks(input.referenceFace) : undefined;
  const fittedAnchorByName = new Map<string, FacePoint>();
  if (referenceFit) {
    for (const [name, point] of Object.entries(referenceFit.anchors)) {
      fittedAnchorByName.set(name, at(point[0], point[1], point[2]));
    }
  }
  const finalLandmarks = landmarks.map((landmark) => {
    const fitted = fittedAnchorByName.get(landmark.name);
    return fitted ? { ...landmark, position: fitted } : landmark;
  });
  const massAnchorNames: Readonly<Record<string, string>> = {
    'jaw-wedge-left': 'left-jaw-angle',
    'jaw-wedge-right': 'right-jaw-angle',
    'chin-plane': 'chin',
    'cheek-plane-left': 'left-zygion',
    'cheek-plane-right': 'right-zygion',
    'brow-ridge-left': 'left-eye-center',
    'brow-ridge-right': 'right-eye-center',
    'nose-bridge': 'nose-bridge',
    'nose-tip': 'nose-tip',
    'mouth-muzzle': 'mouth-center',
    'zygomatic-left': 'left-zygion',
    'zygomatic-right': 'right-zygion',
    'orbit-rim-left': 'left-eye-center',
    'orbit-rim-right': 'right-eye-center',
    'alar-left': 'nose-tip',
    'alar-right': 'nose-tip',
    'philtrum': 'mouth-center',
    'upper-lip': 'upper-lip-center',
    'lower-lip': 'lower-lip-center',
    'mouth-corner-left': 'left-mouth-corner',
    'mouth-corner-right': 'right-mouth-corner',
    'mandibular-body-left': 'left-jaw-angle',
    'mandibular-body-right': 'right-jaw-angle',
  };
  const finalMasses = masses.map((mass) => {
    const [baseX, baseY, baseZ] = transformPoint(mass.x, mass.y, mass.z);
    const anchorName = massAnchorNames[mass.name];
    const baseAnchor = anchorName ? baseLandmarkByName.get(anchorName) : undefined;
    const fittedAnchor = anchorName ? fittedAnchorByName.get(anchorName) : undefined;
    if (!baseAnchor || !fittedAnchor) return { ...mass, x: baseX, y: baseY, z: baseZ };
    // Bound displacement so imperfect/oblique reference captures cannot explode the isosurface.
    const dx = clamp(fittedAnchor[0] - baseAnchor[0], -0.12, 0.12);
    const dy = clamp(fittedAnchor[1] - baseAnchor[1], -0.12, 0.12);
    const dz = clamp(fittedAnchor[2] - baseAnchor[2], -0.12, 0.12);
    return { ...mass, x: baseX + dx, y: baseY + dy, z: baseZ + dz };
  });

  return {
    schemaVersion: 2,
    coordinateSpace: 'mungil-humanoid-local',
    method: 'loomis-cranium-jaw-wedge-asaro-reilly',
    headUnits,
    jawWidth: jawWidth * scale,
    masses: finalMasses,
    landmarks: finalLandmarks,
    ...(referenceFit ? { referenceFit: referenceFit.metadata } : {}),
    limitations: [
      'Procedural proportion scaffold only; not identity recognition or identity matching.',
      referenceFit
        ? 'MediaPipe facial landmarks adjust a bounded subset of geometric masses; raw landmarks and source images are not retained.'
        : 'Landmarks are geometric guides and are not fitted to a reference image.',
      'Photorealistic facial detail still requires production topology, UVs, textures, hair, skin shading and perceptual review.',
      facePose
        ? 'The supplied MediaPipe pose matrix removes bounded global yaw/pitch/roll from normalized landmark offsets; it is not dense 3D reconstruction or identity recognition.'
        : 'No facial pose matrix was supplied; only image-plane eye-axis roll compensation is available.',
    ],
  };
}
