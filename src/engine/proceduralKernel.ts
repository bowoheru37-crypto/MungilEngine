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

export interface ProceduralKernelPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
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

function fnv1a(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i]!;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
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
    diagnostics: [...executed.compile.diagnostics, ...wat.diagnostics],
    instructionCount: executed.compile.assembly.instructions.length,
    gasUsed: executed.vm.steps,
    checksum: fnv1a(mbin2),
    parityVerified: true,
  };
}
