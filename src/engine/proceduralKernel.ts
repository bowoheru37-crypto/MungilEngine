/**
 * Deterministic Mungil procedural-kernel bridge.
 *
 * Uses the canonical Mungil frontend, Typed IR verifier/optimizer, MBIN2
 * register VM and WAT backend. This module deliberately defines no second
 * parser, bytecode ISA, VM, or host ABI.
 */
import { compileAssembly, disassembleAssemblyBytecode, encodeBinaryProgramMBIN2 } from './bytecode.ts';
import { lowerTypedIrToC99 } from './mungilC99Backend.ts';
import {
  compileAndRunMungilSource,
  type MungilDiagnostic,
} from './mungilLang.ts';
import { lowerTypedIrToWat, MUNGIL_WASM_HOST_ABI_VERSION } from './mungilWatBackend.ts';
import { fnv1a32BytesHex } from './runtime/core.ts';

export interface ProceduralKernelPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ProceduralKernelSurface {
  /** Vertex zero is the fan center; remaining vertices preserve VM point order. */
  readonly vertices: readonly ProceduralKernelPoint[];
  /** Counter-clockwise triangle fan, with +Y-facing winding. */
  readonly indices: readonly number[];
  /** Flat +Y normals; this stage intentionally emits a planar control surface. */
  readonly normals: readonly ProceduralKernelPoint[];
  readonly triangleCount: number;
}

export interface ProceduralKernelArtifact {
  readonly schemaVersion: 1;
  readonly source: string;
  readonly mbin2: Uint8Array;
  readonly watSource: string;
  readonly assemblySource: string;
  readonly c99Source: string;
  readonly irVersion: 'mungil-ir-v1';
  readonly wasmHostAbiVersion: 1;
  readonly points: readonly ProceduralKernelPoint[];
  readonly surface: ProceduralKernelSurface;
  readonly diagnostics: readonly MungilDiagnostic[];
  readonly instructionCount: number;
  readonly gasUsed: number;
  readonly checksum: string;
  readonly parityVerified: true;
}

export interface ProceduralKernelOptions {
  readonly seed: number;
  readonly variationIndex: number;
  readonly pointCount?: number;
  readonly radius?: number;
  readonly maxSteps?: number;
}

function assertBoundedInteger(value: number, name: string, min: number, max: number): void {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(name + '_OUT_OF_RANGE');
  }
}

const fnv1a = fnv1a32BytesHex;

/**
 * Converts verified VM control points into a bounded planar triangle fan.
 * This is a CPU-side surface construction stage, not a claim of arbitrary
 * topology generation, UV unwrapping, rigging or watertight 3D meshing.
 */
export function buildProceduralControlSurface(
  points: readonly ProceduralKernelPoint[],
): ProceduralKernelSurface {
  if (!Array.isArray(points) || points.length < 3 || points.length > 16) {
    throw new RangeError('PROCEDURAL_SURFACE_POINT_COUNT_OUT_OF_RANGE');
  }
  const seen = new Set<string>();
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  for (const point of points) {
    if (!point || !Number.isSafeInteger(point.x) || !Number.isSafeInteger(point.y) ||
        !Number.isSafeInteger(point.z)) {
      throw new RangeError('PROCEDURAL_SURFACE_POINT_MUST_BE_FINITE_INTEGER');
    }
    const key = point.x + ',' + point.y + ',' + point.z;
    if (seen.has(key)) throw new RangeError('PROCEDURAL_SURFACE_DUPLICATE_POINT');
    seen.add(key);
    sumX += point.x;
    sumY += point.y;
    sumZ += point.z;
  }
  const center = {
    x: Math.round(sumX / points.length),
    y: Math.round(sumY / points.length),
    z: Math.round(sumZ / points.length),
  };
  const vertices = [center, ...points.map((point) => ({ x: point.x, y: point.y, z: point.z }))];
  const indices: number[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const current = vertices[index + 1]!;
    const next = vertices[((index + 1) % points.length) + 1]!;
    const ax = current.x - center.x;
    const az = current.z - center.z;
    const bx = next.x - center.x;
    const bz = next.z - center.z;
    // For an XZ-plane fan, this is the signed Y component of the cross product.
    const signedArea2 = az * bx - ax * bz;
    if (!Number.isSafeInteger(signedArea2) || signedArea2 <= 0) {
      throw new RangeError('PROCEDURAL_SURFACE_DEGENERATE_OR_REVERSED_TRIANGLE');
    }
    indices.push(0, index + 1, ((index + 1) % points.length) + 1);
  }
  const normal = { x: 0, y: 1, z: 0 };
  return {
    vertices,
    indices,
    normals: vertices.map(() => normal),
    triangleCount: points.length,
  };
}

/**
 * Compiles and executes a bounded 3D control-ring kernel.
 * Coordinates are integer world units emitted by Mungil's spawn3d intrinsic.
 */
export function buildMungilProceduralKernel(options: ProceduralKernelOptions): ProceduralKernelArtifact {
  if (!options || !Number.isSafeInteger(options.seed)) throw new RangeError('KERNEL_SEED_MUST_BE_SAFE_INTEGER');
  assertBoundedInteger(options.variationIndex, 'KERNEL_VARIATION_INDEX', 0, 0xffffffff);
  // Keep the default inside the current C99 backend's verified 128-slot frame.
  // Larger point counts remain available when their optimized IR fits that target.
  const pointCount = options.pointCount ?? 3;
  const radius = options.radius ?? 8;
  const maxSteps = options.maxSteps ?? 512;
  assertBoundedInteger(pointCount, 'KERNEL_POINT_COUNT', 3, 16);
  assertBoundedInteger(radius, 'KERNEL_RADIUS', 1, 64);
  assertBoundedInteger(maxSteps, 'KERNEL_MAX_STEPS', 1, 4096);

  const seed = options.seed >>> 0;
  const phase = (seed + Math.imul(options.variationIndex, 7)) & 63;
  const sourceLines = [
    'module mungil.procedural.control_ring',
    'capability spawn3d, emit',
    'const RADIUS: q8 = ' + radius + '.0q',
    'fn main() -> void {',
  ];
  for (let index = 0; index < pointCount; index += 1) {
    const angle = (phase + Math.floor((index * 64) / pointCount)) & 63;
    sourceLines.push(
      '  spawn3d(from_q8(sinq(' + angle + ') *q RADIUS), 0, from_q8(cosq(' + angle + ') *q RADIUS))'
    );
  }
  sourceLines.push('  emit(' + pointCount + ')', '}');
  const source = sourceLines.join('\n');

  const executed = compileAndRunMungilSource(source, {
    optimize: true,
    requireMain: true,
    allowedCapabilities: ['spawn3d', 'emit'],
    maxSteps,
  });
  if (!executed.compile.ok || !executed.compile.assembly || !executed.compile.ir || !executed.vm || !executed.irOracle) {
    const reason = executed.compile.diagnostics.map((item) => item.code + ': ' + item.message).join('; ');
    throw new Error('MUNGIL_KERNEL_COMPILE_FAILED: ' + reason);
  }
  if (!executed.vm.verified || !executed.vm.halted || executed.vm.trap !== 'OK' ||
      !executed.irOracle.halted || executed.irOracle.trap !== 'OK') {
    throw new Error('MUNGIL_KERNEL_EXECUTION_FAILED: ' + executed.vm.trap + '/' + executed.irOracle.trap);
  }

  const vmPoints = executed.vm.spawned3d;
  const oraclePoints = executed.irOracle.spawned3d;
  if (vmPoints.length !== pointCount || oraclePoints.length !== pointCount ||
      vmPoints.some((point, index) => point.x !== oraclePoints[index]?.x ||
        point.y !== oraclePoints[index]?.y || point.z !== oraclePoints[index]?.z)) {
    throw new Error('MUNGIL_KERNEL_IR_BYTECODE_PARITY_FAILED');
  }

  // Lower the already-verified optimized Typed IR; avoid a second parse/typecheck pass.
  const wat = lowerTypedIrToWat(executed.compile.ir, {
    allowedCapabilities: ['spawn3d', 'emit'],
    hostAbiVersion: MUNGIL_WASM_HOST_ABI_VERSION,
  });
  if (!wat.ok || wat.watSource.length === 0) {
    throw new Error('MUNGIL_KERNEL_WAT_COMPILE_FAILED: ' +
      wat.diagnostics.map((item) => item.code + ': ' + item.message).join('; '));
  }

  const instructions = executed.compile.assembly.instructions;
  const disassembly = disassembleAssemblyBytecode(instructions);
  if (disassembly.errors.length > 0 || disassembly.source.length === 0) {
    throw new Error('MUNGIL_KERNEL_ASSEMBLY_DISASSEMBLY_FAILED: ' + disassembly.errors.join('; '));
  }
  const assemblyReplay = compileAssembly(disassembly.source);
  if (assemblyReplay.errors.length > 0 || assemblyReplay.instructions.length !== instructions.length ||
      assemblyReplay.instructions.some((word, index) => word !== instructions[index])) {
    throw new Error('MUNGIL_KERNEL_ASSEMBLY_ROUNDTRIP_FAILED: ' + assemblyReplay.errors.join('; '));
  }

  const c99 = lowerTypedIrToC99(executed.compile.ir, {
    allowedCapabilities: ['spawn3d', 'emit'],
  });
  if (!c99.ok || c99.cSource.length === 0) {
    throw new Error('MUNGIL_KERNEL_C99_LOWER_FAILED: ' +
      c99.diagnostics.map((item) => item.code + ': ' + item.message).join('; '));
  }

  const mbin2 = encodeBinaryProgramMBIN2(instructions);
  return {
    schemaVersion: 1,
    source,
    mbin2,
    watSource: wat.watSource,
    assemblySource: disassembly.source,
    c99Source: c99.cSource,
    irVersion: executed.compile.ir.irVersion,
    wasmHostAbiVersion: MUNGIL_WASM_HOST_ABI_VERSION,
    points: vmPoints.map((point) => ({ x: point.x, y: point.y, z: point.z })),
    surface: buildProceduralControlSurface(vmPoints),
    diagnostics: [...executed.compile.diagnostics, ...wat.diagnostics],
    instructionCount: executed.compile.assembly.instructions.length,
    gasUsed: executed.vm.steps,
    checksum: fnv1a(mbin2),
    parityVerified: true,
  };
}
