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
}

/** Non-biometric provenance only; raw reference landmarks are deliberately not retained. */
export interface CraniofacialReferenceFit {
  readonly provider: 'mediapipe-face-landmarker';
  readonly sourceLandmarkCount: 468 | 478;
  readonly fittedLandmarkCount: number;
  readonly canonicalFaceWidth: 0.29;
  readonly mirrored: boolean;
  /** In-plane roll measured from the supplied eye axis. */
  readonly referenceRollDeg: number;
  /** Approximate yaw/pitch of the reference head in camera coordinates before canonicalization. */
  readonly referenceYawDeg: number;
  readonly referencePitchDeg: number;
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Parses consented MediaPipe Face Landmarker JSON into a bounded geometry-only
 * input. The returned object contains fresh coordinate records and no source image.
 */
export function parseMediaPipeFaceReferenceInput(value: unknown): MediaPipeFaceReferenceInput {
  if (!isPlainObject(value)) throw new TypeError('CRANIOFACIAL_MEDIAPIPE_LANDMARK_COUNT_INVALID');
  const nestedFaces = value.faceLandmarks;
  if (Array.isArray(nestedFaces) && nestedFaces.length !== 1) {
    throw new TypeError('CRANIOFACIAL_MEDIAPIPE_SINGLE_FACE_REQUIRED');
  }
  const rawLandmarks = Array.isArray(value.landmarks)
    ? value.landmarks
    : Array.isArray(nestedFaces) && Array.isArray(nestedFaces[0])
      ? nestedFaces[0]
      : null;
  if (!rawLandmarks || (rawLandmarks.length !== 468 && rawLandmarks.length !== 478)) {
    throw new TypeError('CRANIOFACIAL_MEDIAPIPE_LANDMARK_COUNT_INVALID');
  }
  const imageWidth = value.imageWidth;
  const imageHeight = value.imageHeight;
  if (!Number.isSafeInteger(imageWidth) || !Number.isSafeInteger(imageHeight) ||
      (imageWidth as number) < 32 || (imageHeight as number) < 32 ||
      (imageWidth as number) > 8192 || (imageHeight as number) > 8192) {
    throw new RangeError('CRANIOFACIAL_MEDIAPIPE_IMAGE_DIMENSIONS_INVALID');
  }
  if (value.mirrored !== undefined && typeof value.mirrored !== 'boolean') {
    throw new TypeError('CRANIOFACIAL_MEDIAPIPE_MIRROR_FLAG_INVALID');
  }
  const landmarks = rawLandmarks.map((entry) => {
    if (!isPlainObject(entry)) throw new RangeError('CRANIOFACIAL_MEDIAPIPE_LANDMARK_VALUE_INVALID');
    const x = entry.x;
    const y = entry.y;
    const z = entry.z;
    if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number' ||
        !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) ||
        x < -0.05 || x > 1.05 || y < -0.05 || y > 1.05 || Math.abs(z) > 2) {
      throw new RangeError('CRANIOFACIAL_MEDIAPIPE_LANDMARK_VALUE_INVALID');
    }
    return Object.freeze({ x, y, z });
  });
  return Object.freeze({
    landmarks: Object.freeze(landmarks),
    imageWidth: imageWidth as number,
    imageHeight: imageHeight as number,
    ...(typeof value.mirrored === 'boolean' ? { mirrored: value.mirrored } : {}),
  });
}

/**
 * Adapts stable Face Mesh landmark indices to Mungil's local frontal-face space.
 * This is bounded geometry fitting, not biometric identification or identity matching.
 */
function fitMediaPipeFaceLandmarks(input: MediaPipeFaceReferenceInput): MediaPipeFaceFit {
  input = parseMediaPipeFaceReferenceInput(input);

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

  // Build a head-local orthonormal basis from 3D eye, chin and nose landmarks.
  // MediaPipe x/y are normalized to image dimensions; z is scaled relative to width.
  const faceA = get(234);
  const faceB = get(454);
  const eyeA = average([33, 133]);
  const eyeB = average([362, 263]);
  const eyeCenter = average([33, 133, 362, 263]);
  const toCameraSpace = (point: MediaPipeNormalizedFaceLandmark): FacePoint => [
    (point.x - eyeCenter.x) * input.imageWidth,
    (point.y - eyeCenter.y) * input.imageHeight,
    (point.z - eyeCenter.z) * input.imageWidth,
  ];
  const subtract3 = (a: FacePoint, b: FacePoint): FacePoint => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot3 = (a: FacePoint, b: FacePoint): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const length3 = (value: FacePoint): number => Math.hypot(value[0], value[1], value[2]);
  const normalize3 = (value: FacePoint, errorCode: string): FacePoint => {
    const length = length3(value);
    if (!Number.isFinite(length) || length < 1e-6) throw new RangeError(errorCode);
    return [value[0] / length, value[1] / length, value[2] / length];
  };
  const cross3 = (a: FacePoint, b: FacePoint): FacePoint => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const addScaled3 = (a: FacePoint, b: FacePoint, scale: number): FacePoint => [
    a[0] + b[0] * scale,
    a[1] + b[1] * scale,
    a[2] + b[2] * scale,
  ];

  const faceWidthPx = length3(subtract3(toCameraSpace(faceB), toCameraSpace(faceA)));
  if (!Number.isFinite(faceWidthPx) || faceWidthPx < input.imageWidth * 0.08 ||
      faceWidthPx > input.imageWidth * 0.95) {
    throw new RangeError('CRANIOFACIAL_MEDIAPIPE_FACE_WIDTH_INVALID');
  }
  const eyeA3 = toCameraSpace(eyeA);
  const eyeB3 = toCameraSpace(eyeB);
  const eyeVector = subtract3(eyeB3, eyeA3);
  const eyeSpanPx = length3(eyeVector);
  if (!Number.isFinite(eyeSpanPx) || eyeSpanPx < faceWidthPx * 0.12 ||
      eyeSpanPx > faceWidthPx * 0.9) {
    throw new RangeError('CRANIOFACIAL_MEDIAPIPE_EYE_SPAN_INVALID');
  }

  const eyeDeltaX = (eyeB.x - eyeA.x) * input.imageWidth;
  const eyeDeltaY = (eyeB.y - eyeA.y) * input.imageHeight;
  let rollRad = Math.atan2(eyeDeltaY, eyeDeltaX);
  if (rollRad > Math.PI / 2) rollRad -= Math.PI;
  else if (rollRad < -Math.PI / 2) rollRad += Math.PI;

  const rightAxis = normalize3(eyeVector, 'CRANIOFACIAL_MEDIAPIPE_EYE_AXIS_INVALID');
  const chinVector = toCameraSpace(get(152));
  const downUnprojected = addScaled3(chinVector, rightAxis, -dot3(chinVector, rightAxis));
  const downAxis = normalize3(downUnprojected, 'CRANIOFACIAL_MEDIAPIPE_VERTICAL_AXIS_INVALID');
  let normalAxis = normalize3(cross3(rightAxis, downAxis), 'CRANIOFACIAL_MEDIAPIPE_FACE_NORMAL_INVALID');
  const noseVector = toCameraSpace(get(4));
  if (dot3(noseVector, normalAxis) > 0) {
    normalAxis = [-normalAxis[0], -normalAxis[1], -normalAxis[2]];
  }
  // These are measured reference-pose metadata only. The basis below removes
  // the reference yaw, pitch and roll from fitted geometry before canonicalization.
  const referenceYawDeg = Math.atan2(normalAxis[0], normalAxis[2]) * 180 / Math.PI;
  const referencePitchDeg = Math.atan2(
    -normalAxis[1],
    Math.hypot(normalAxis[0], normalAxis[2]),
  ) * 180 / Math.PI;
  const scale = 0.29 / faceWidthPx;
  const toLocal = (point: MediaPipeNormalizedFaceLandmark): FacePoint => {
    const relative = toCameraSpace(point);
    return [
      clamp(dot3(relative, rightAxis) * scale, -0.18, 0.18),
      clamp(-dot3(relative, downAxis) * scale + 0.025, -0.22, 0.14),
      clamp(0.145 - dot3(relative, normalAxis) * scale, 0, 0.30),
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
      referenceRollDeg: Number((rollRad * 180 / Math.PI).toFixed(3)),
      referenceYawDeg: Number(referenceYawDeg.toFixed(3)),
      referencePitchDeg: Number(referencePitchDeg.toFixed(3)),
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
        ? 'MediaPipe facial landmarks use a bounded 3D eye/chin/nose basis to canonicalize reference yaw, pitch and in-plane roll; raw landmarks and source images are not retained; only fitted geometry and minimal pose provenance remain.'
        : 'Landmarks are geometric guides and are not fitted to a reference image.',
      'Sparse pose estimates remain sensitive to occlusion, extreme profile views and expression changes; this is not a camera-calibrated morphable face model.',
      'Photorealistic facial detail still requires production topology, UVs, textures, hair, skin shading and perceptual review.',
    ],
  };
}
