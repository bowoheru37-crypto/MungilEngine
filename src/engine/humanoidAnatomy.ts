/**
 * Deterministic craniofacial construction primitives for the procedural humanoid.
 *
 * This is a geometry scaffold, not a face-identification system or a claim of
 * photorealistic reconstruction. Coordinates are in the generator's canonical
 * humanoid space; all outputs are bounded and serializable for QA evidence.
 */
export interface CraniofacialMetricInput {
  headUnits: number;
  jawWedgeRatio: number;
  cranialYawDeg: number;
  cranialPitchDeg: number;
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
  schemaVersion: 1;
  coordinateSpace: 'mungil-humanoid-local';
  method: 'loomis-cranium-jaw-wedge-asaro-reilly';
  headUnits: number;
  jawWidth: number;
  masses: readonly CraniofacialMass[];
  landmarks: readonly CraniofacialLandmark[];
  limitations: readonly string[];
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

function finiteMetric(name: string, value: number): number {
  if (!Number.isFinite(value)) throw new RangeError(`CRANIOFACIAL_${name.toUpperCase()}_MUST_BE_FINITE`);
  return value;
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
  ];

  return {
    schemaVersion: 1,
    coordinateSpace: 'mungil-humanoid-local',
    method: 'loomis-cranium-jaw-wedge-asaro-reilly',
    headUnits,
    jawWidth: jawWidth * scale,
    masses: masses.map((mass) => {
      const [x, y, z] = transformPoint(mass.x, mass.y, mass.z);
      return { ...mass, x, y, z };
    }),
    landmarks,
    limitations: [
      'Procedural proportion scaffold only; not identity recognition.',
      'Landmarks are geometric guides and are not fitted to a reference image.',
      'Photorealistic facial detail requires validated topology, UVs, materials and perceptual review.',
    ],
  };
}
