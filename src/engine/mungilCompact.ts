/**
 * Mungil Compact Container MGC1.
 *
 * MGC1 is an optional compact transport encoding for the existing 32-bit
 * register ISA. It does not change the ISA, VM, MBIN2 v2 wire format, or the
 * legacy 16-bit bytecode. Decoding expands to the canonical Uint32Array and
 * MUST pass the existing register-bytecode verifier before execution.
 *
 * MGC1 uses one to three bytes per instruction:
 * - NOP/HALT/EMIT: 1 byte
 * - register/register and memory instructions: 2 bytes
 * - LOADI and branches: 3 bytes
 *
 * Header: "MGC1" + uint16 instruction count (big-endian).
 * Trailer: FNV-1a checksum of header and payload (uint32 little-endian).
 */
import {
  AsmOpcodes,
  ASM_MAX_PROGRAM_WORDS,
  computeBytesChecksumUint32,
  encodeBinaryProgramMBIN2,
  verifyAssemblyBytecode,
} from './bytecode.ts';
import {
  MUNGIL_LANG_VERSION,
  MUNGIL_PRESET_PROGRAMS,
  MUNGIL_SEMANTICS_V1,
  checkAndLowerAstToIr,
  compileMungilSource,
  lexMungilSource,
  optimizeTypedIr,
  parseMungilSource,
  type MungilCapability,
  type MungilCompileOptions,
  type MungilDiagnostic,
} from './mungilLang.ts';
import { MUNGIL_C99_ABI_VERSION, compileMungilToC99 } from './mungilC99Backend.ts';
import { compileMungilToWat } from './mungilWatBackend.ts';

const MAGIC = [0x4d, 0x47, 0x43, 0x31] as const;
const HEADER_BYTES = 6;
const CHECKSUM_BYTES = 4;
const MAX_MGC1_BYTES = HEADER_BYTES + ASM_MAX_PROGRAM_WORDS * 3 + CHECKSUM_BYTES;

export type Mgc1DecodeResult =
  | { readonly ok: true; readonly instructions: Uint32Array; readonly reason: 'Verified MGC1' }
  | { readonly ok: false; readonly instructions: Uint32Array; readonly reason: string };

function failure(reason: string): Mgc1DecodeResult {
  return { ok: false, instructions: new Uint32Array(0), reason };
}

function isMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && MAGIC.every((value, index) => bytes[index] === value);
}

/** Encode verified register instructions into the smaller MGC1 container. */
export function encodeCompactProgramMGC1(instructions: Uint32Array): Uint8Array {
  if (!(instructions instanceof Uint32Array)) {
    throw new TypeError('MGC1 instructions must be a Uint32Array.');
  }
  if (instructions.length > ASM_MAX_PROGRAM_WORDS) {
    throw new RangeError(`MGC1 program exceeds ${ASM_MAX_PROGRAM_WORDS}-instruction limit.`);
  }
  // Report the container's explicit terminal invariant before the verifier's
  // equivalent diagnostic so callers receive a stable, format-specific error.
  if (((instructions[instructions.length - 1] ?? 0) >>> 24) !== AsmOpcodes.HALT) {
    throw new RangeError('MGC1 requires HALT as the final instruction.');
  }
  const verification = verifyAssemblyBytecode(instructions);
  if (!verification.valid) {
    throw new RangeError(`MGC1 refuses unverified instructions: ${verification.errors.join('; ')}`);
  }

  const payload = new Uint8Array(instructions.length * 3);
  let cursor = 0;
  for (let index = 0; index < instructions.length; index += 1) {
    const word = instructions[index]! >>> 0;
    const op = (word >>> 24) & 0xff;
    const a = (word >>> 16) & 0xff;
    const b = (word >>> 8) & 0xff;
    const c = word & 0xff;
    const immediate = word & 0xffff;
    const first = ((op << 4) | (a & 0x0f)) & 0xff;

    switch (op) {
      case AsmOpcodes.NOP:
      case AsmOpcodes.HALT:
        payload[cursor++] = op << 4;
        break;
      case AsmOpcodes.EMIT:
        payload[cursor++] = first;
        break;
      case AsmOpcodes.LOADI:
      case AsmOpcodes.JNZ:
      case AsmOpcodes.JZ:
        payload[cursor++] = first;
        payload[cursor++] = (immediate >>> 8) & 0xff;
        payload[cursor++] = immediate & 0xff;
        break;
      case AsmOpcodes.JMP:
        payload[cursor++] = op << 4;
        payload[cursor++] = (immediate >>> 8) & 0xff;
        payload[cursor++] = immediate & 0xff;
        break;
      case AsmOpcodes.MOV:
      case AsmOpcodes.SINQ:
      case AsmOpcodes.ROTY:
        payload[cursor++] = first;
        payload[cursor++] = b & 0x0f;
        break;
      case AsmOpcodes.ADD:
      case AsmOpcodes.SUB:
      case AsmOpcodes.MULQ:
      case AsmOpcodes.SPAWN3D:
        payload[cursor++] = first;
        payload[cursor++] = ((b & 0x0f) << 4) | (c & 0x0f);
        break;
      case AsmOpcodes.LOADM:
      case AsmOpcodes.STOREM:
        payload[cursor++] = first;
        payload[cursor++] = c & 0x3f;
        break;
      default:
        throw new RangeError(`MGC1 does not support opcode 0x${op.toString(16)}.`);
    }
  }

  const out = new Uint8Array(HEADER_BYTES + cursor + CHECKSUM_BYTES);
  out.set(MAGIC, 0);
  out[4] = (instructions.length >>> 8) & 0xff;
  out[5] = instructions.length & 0xff;
  out.set(payload.subarray(0, cursor), HEADER_BYTES);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint32(HEADER_BYTES + cursor, computeBytesChecksumUint32(out, HEADER_BYTES + cursor), true);
  return out;
}

/** Decode MGC1 into canonical words; malformed data never reaches the VM. */
export function decodeCompactProgramMGC1(bytes: Uint8Array): Mgc1DecodeResult {
  if (!(bytes instanceof Uint8Array) || bytes.length < HEADER_BYTES + CHECKSUM_BYTES) {
    return failure('MGC1_INPUT_TOO_SHORT');
  }
  if (bytes.length > MAX_MGC1_BYTES) return failure('MGC1_INPUT_TOO_LARGE');
  if (!isMagic(bytes)) return failure('MGC1_MAGIC_INVALID');

  const count = ((bytes[4] ?? 0) << 8) | (bytes[5] ?? 0);
  if (count < 1 || count > ASM_MAX_PROGRAM_WORDS) return failure('MGC1_INSTRUCTION_COUNT_INVALID');

  const checksumOffset = bytes.length - CHECKSUM_BYTES;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const expectedChecksum = view.getUint32(checksumOffset, true);
  const actualChecksum = computeBytesChecksumUint32(bytes, checksumOffset);
  if (expectedChecksum !== actualChecksum) return failure('MGC1_CHECKSUM_MISMATCH');

  const instructions = new Uint32Array(count);
  let cursor = HEADER_BYTES;
  const readByte = (): number | null => {
    if (cursor >= checksumOffset) return null;
    return bytes[cursor++]!;
  };
  const readImmediate = (): number | null => {
    const high = readByte();
    const low = readByte();
    return high === null || low === null ? null : (high << 8) | low;
  };

  for (let index = 0; index < count; index += 1) {
    const first = readByte();
    if (first === null) return failure('MGC1_TRUNCATED_INSTRUCTION');
    const op = (first >>> 4) & 0x0f;
    const a = first & 0x0f;
    let word = (op << 24) >>> 0;

    switch (op) {
      case AsmOpcodes.NOP:
      case AsmOpcodes.HALT:
        if (a !== 0) return failure('MGC1_RESERVED_BITS_NONZERO');
        break;
      case AsmOpcodes.EMIT:
        word = (word | (a << 16)) >>> 0;
        break;
      case AsmOpcodes.LOADI: {
        const immediate = readImmediate();
        if (immediate === null) return failure('MGC1_TRUNCATED_IMMEDIATE');
        word = (word | (a << 16) | immediate) >>> 0;
        break;
      }
      case AsmOpcodes.JMP: {
        if (a !== 0) return failure('MGC1_RESERVED_BITS_NONZERO');
        const immediate = readImmediate();
        if (immediate === null) return failure('MGC1_TRUNCATED_IMMEDIATE');
        word = (word | immediate) >>> 0;
        break;
      }
      case AsmOpcodes.JNZ:
      case AsmOpcodes.JZ: {
        const immediate = readImmediate();
        if (immediate === null) return failure('MGC1_TRUNCATED_IMMEDIATE');
        word = (word | (a << 16) | immediate) >>> 0;
        break;
      }
      case AsmOpcodes.MOV:
      case AsmOpcodes.SINQ:
      case AsmOpcodes.ROTY: {
        const operand = readByte();
        if (operand === null) return failure('MGC1_TRUNCATED_OPERAND');
        if ((operand & 0xf0) !== 0) return failure('MGC1_RESERVED_BITS_NONZERO');
        word = (word | (a << 16) | (operand << 8)) >>> 0;
        break;
      }
      case AsmOpcodes.ADD:
      case AsmOpcodes.SUB:
      case AsmOpcodes.MULQ:
      case AsmOpcodes.SPAWN3D: {
        const operand = readByte();
        if (operand === null) return failure('MGC1_TRUNCATED_OPERAND');
        const b = (operand >>> 4) & 0x0f;
        const c = operand & 0x0f;
        word = (word | (a << 16) | (b << 8) | c) >>> 0;
        break;
      }
      case AsmOpcodes.LOADM:
      case AsmOpcodes.STOREM: {
        const operand = readByte();
        if (operand === null) return failure('MGC1_TRUNCATED_OPERAND');
        if ((operand & 0xc0) !== 0) return failure('MGC1_RESERVED_BITS_NONZERO');
        word = (word | (a << 16) | operand) >>> 0;
        break;
      }
      default:
        return failure('MGC1_OPCODE_UNSUPPORTED');
    }
    instructions[index] = word;
  }

  if (cursor !== checksumOffset) return failure('MGC1_TRAILING_PAYLOAD');
  const verification = verifyAssemblyBytecode(instructions);
  if (!verification.valid) return failure(`MGC1_BYTECODE_REJECTED: ${verification.errors.join('; ')}`);
  if (((instructions[instructions.length - 1] ?? 0) >>> 24) !== AsmOpcodes.HALT) {
    return failure('MGC1_TERMINAL_HALT_REQUIRED');
  }
  return { ok: true, instructions, reason: 'Verified MGC1' };
}

export interface Mgc1CompileResult {
  readonly ok: boolean;
  readonly bytes: Uint8Array;
  readonly diagnostics: readonly MungilDiagnostic[];
  readonly instructionCount: number;
}

/** Compile .mg using the existing frontend/lowering and package its verified ISA compactly. */
export function compileMungilSourceToMGC1(
  source: string,
  options: MungilCompileOptions = {},
): Mgc1CompileResult {
  const compiled = compileMungilSource(source, options);
  if (!compiled.ok || !compiled.assembly) {
    return { ok: false, bytes: new Uint8Array(0), diagnostics: compiled.diagnostics, instructionCount: 0 };
  }
  try {
    const bytes = encodeCompactProgramMGC1(compiled.assembly.instructions);
    return {
      ok: true,
      bytes,
      diagnostics: compiled.diagnostics,
      instructionCount: compiled.assembly.instructions.length,
    };
  } catch (error) {
    return {
      ok: false,
      bytes: new Uint8Array(0),
      diagnostics: [
        ...compiled.diagnostics,
        {
          code: 'MGL090',
          severity: 'error',
          message: error instanceof Error ? error.message : 'Compact encoding failed.',
          span: { line: 1, col: 1, offset: 0 },
        },
      ],
      instructionCount: 0,
    };
  }
}

/** Exact container-size comparison for a verified program; excludes transport compression. */
export interface Mgc1SizeReport {
  readonly instructionCount: number;
  readonly mbin2Bytes: number;
  readonly mgc1Bytes: number;
  readonly bytesSaved: number;
  readonly savingsPercent: number;
}

/**
 * Measure exact MGC1 versus MBIN2 v2 container sizes without mutating the input.
 * MBIN2 serializes the supplied words; MGC1 additionally requires the existing
 * register-bytecode verifier to accept them before reporting a comparable size.
 */
export function measureMgc1Size(instructions: Uint32Array): Mgc1SizeReport {
  const mbin2 = encodeBinaryProgramMBIN2(instructions);
  const mgc1 = encodeCompactProgramMGC1(instructions);
  const bytesSaved = mbin2.byteLength - mgc1.byteLength;
  return Object.freeze({
    instructionCount: instructions.length,
    mbin2Bytes: mbin2.byteLength,
    mgc1Bytes: mgc1.byteLength,
    bytesSaved,
    savingsPercent: mbin2.byteLength === 0 ? 0 : Number(((bytesSaved / mbin2.byteLength) * 100).toFixed(2)),
  });
}

export type MungilTargetId = 'mbin2_v2' | 'mgc1' | 'wasm_v1' | 'c99_v1' | 'android_host';
export type MungilBuildProfile = 'tiny' | 'portable' | 'balanced' | 'debug';

export interface MungilTargetCapabilityManifest {
  readonly target: MungilTargetId;
  readonly abiVersion: string;
  readonly supportsUserCalls: boolean;
  readonly supportsHostAbi: boolean;
  readonly deterministicGasLimit: boolean;
  readonly supportedCapabilities: readonly MungilCapability[];
  readonly maxProgramInstructions: number | null;
  readonly memoryModel: string;
  readonly scalarTypes: readonly ('i32' | 'q8' | 'bool' | 'void')[];
}

const ALL_TARGET_CAPABILITIES: readonly MungilCapability[] = Object.freeze(['emit', 'spawn3d', 'roty', 'mem']);
const ALL_TARGET_SCALAR_TYPES: readonly ('i32' | 'q8' | 'bool' | 'void')[] = Object.freeze(['i32', 'q8', 'bool', 'void']);

export const MUNGIL_TARGET_CAPABILITY_MANIFESTS: Readonly<Record<MungilTargetId, MungilTargetCapabilityManifest>> = Object.freeze({
  mbin2_v2: Object.freeze({
    target: 'mbin2_v2',
    abiVersion: 'mbin2-v2',
    supportsUserCalls: false,
    supportsHostAbi: false,
    deterministicGasLimit: true,
    supportedCapabilities: ALL_TARGET_CAPABILITIES,
    maxProgramInstructions: ASM_MAX_PROGRAM_WORDS,
    memoryModel: 'fixed-64-words-sandbox',
    scalarTypes: ALL_TARGET_SCALAR_TYPES,
  }),
  mgc1: Object.freeze({
    target: 'mgc1',
    abiVersion: 'mgc1-over-mbin2-v2',
    supportsUserCalls: false,
    supportsHostAbi: false,
    deterministicGasLimit: true,
    supportedCapabilities: ALL_TARGET_CAPABILITIES,
    maxProgramInstructions: ASM_MAX_PROGRAM_WORDS,
    memoryModel: 'fixed-64-words-sandbox',
    scalarTypes: ALL_TARGET_SCALAR_TYPES,
  }),
  wasm_v1: Object.freeze({
    target: 'wasm_v1',
    abiVersion: 'wasm-host-abi-v1',
    supportsUserCalls: true,
    supportsHostAbi: true,
    deterministicGasLimit: true,
    supportedCapabilities: ALL_TARGET_CAPABILITIES,
    maxProgramInstructions: null,
    memoryModel: 'linear-memory-sandbox',
    scalarTypes: ALL_TARGET_SCALAR_TYPES,
  }),
  c99_v1: Object.freeze({
    target: 'c99_v1',
    abiVersion: `c99-abi-v${MUNGIL_C99_ABI_VERSION}`,
    supportsUserCalls: true,
    supportsHostAbi: false,
    deterministicGasLimit: true,
    supportedCapabilities: ALL_TARGET_CAPABILITIES,
    maxProgramInstructions: null,
    memoryModel: 'caller-owned-fixed-context',
    scalarTypes: ALL_TARGET_SCALAR_TYPES,
  }),
  android_host: Object.freeze({
    target: 'android_host',
    abiVersion: 'mbin2-v2+c99-tier0',
    supportsUserCalls: true,
    supportsHostAbi: true,
    deterministicGasLimit: true,
    supportedCapabilities: ALL_TARGET_CAPABILITIES,
    maxProgramInstructions: ASM_MAX_PROGRAM_WORDS,
    memoryModel: 'bounded-mobile-budget-<=300mb',
    scalarTypes: ALL_TARGET_SCALAR_TYPES,
  }),
});

export interface MungilBuildManifest {
  readonly ok: boolean;
  readonly compilerVersion: string;
  readonly semanticsVersion: string;
  readonly irVersion: 'mungil-ir-v1';
  readonly target: MungilTargetId;
  readonly profile: MungilBuildProfile;
  readonly optimize: boolean;
  readonly rawSourceHash: string;
  readonly semanticHash: string;
  readonly declaredCapabilities: readonly MungilCapability[];
  readonly usedCapabilities: readonly MungilCapability[];
  readonly featureSet: readonly string[];
  readonly rawFunctionCount: number;
  readonly liveFunctionCount: number;
  readonly unreachableFunctionsEliminated: number;
  readonly diagnostics: readonly MungilDiagnostic[];
}

function hashUtf8Hex(text: string): string {
  const encoded = new TextEncoder().encode(text);
  const hash = computeBytesChecksumUint32(encoded, encoded.length);
  return hash.toString(16).padStart(8, '0');
}

function collectUsedCapabilitiesFromIr(
  functions: ReadonlyArray<{ instrs: ReadonlyArray<{ op: string; name?: string }> }>
): MungilCapability[] {
  const used = new Set<MungilCapability>();
  for (const fn of functions) {
    for (const ins of fn.instrs) {
      if (ins.op !== 'intrinsic') continue;
      if (ins.name === 'emit') used.add('emit');
      else if (ins.name === 'spawn3d') used.add('spawn3d');
      else if (ins.name === 'roty') used.add('roty');
      else if (ins.name === 'mem_load' || ins.name === 'mem_store') used.add('mem');
    }
  }
  return Array.from(used).sort();
}

/**
 * Deterministic compiler build manifest: ignores comments/formatting in `semanticHash`
 * so equivalent source semantics yield identical build identifiers across targets.
 */
export function buildMungilCompilerManifest(
  source: string,
  options: MungilCompileOptions & {
    target?: MungilTargetId;
    profile?: MungilBuildProfile;
  } = {},
): MungilBuildManifest {
  const target: MungilTargetId = options.target ?? 'mgc1';
  const profile: MungilBuildProfile = options.profile ?? 'balanced';
  const optimize = options.optimize !== false;
  const rawSourceHash = hashUtf8Hex(source);

  const lexed = lexMungilSource(source);
  const tokenSignature = lexed.tokens
    .filter((t) => t.kind !== 'eof')
    .map((t) => `${t.kind}:${t.numericValue !== undefined ? t.numericValue : t.value}`)
    .join('|');
  const semanticHash = hashUtf8Hex(
    `${MUNGIL_LANG_VERSION}|${MUNGIL_SEMANTICS_V1.id}|${target}|${profile}|opt=${optimize ? 1 : 0}|${tokenSignature}`
  );

  const parsed = parseMungilSource(source);
  if (!parsed.ast || parsed.diagnostics.some((d) => d.severity === 'error')) {
    return Object.freeze({
      ok: false,
      compilerVersion: MUNGIL_LANG_VERSION,
      semanticsVersion: MUNGIL_SEMANTICS_V1.id,
      irVersion: 'mungil-ir-v1',
      target,
      profile,
      optimize,
      rawSourceHash,
      semanticHash,
      declaredCapabilities: [],
      usedCapabilities: [],
      featureSet: [],
      rawFunctionCount: 0,
      liveFunctionCount: 0,
      unreachableFunctionsEliminated: 0,
      diagnostics: parsed.diagnostics,
    });
  }

  const checked = checkAndLowerAstToIr(parsed.ast, options);
  if (!checked.ir || checked.diagnostics.some((d) => d.severity === 'error')) {
    return Object.freeze({
      ok: false,
      compilerVersion: MUNGIL_LANG_VERSION,
      semanticsVersion: MUNGIL_SEMANTICS_V1.id,
      irVersion: 'mungil-ir-v1',
      target,
      profile,
      optimize,
      rawSourceHash,
      semanticHash,
      declaredCapabilities: [...(parsed.ast.declaredCapabilities ?? [])],
      usedCapabilities: [],
      featureSet: [],
      rawFunctionCount: 0,
      liveFunctionCount: 0,
      unreachableFunctionsEliminated: 0,
      diagnostics: [...parsed.diagnostics, ...checked.diagnostics],
    });
  }

  const finalIr = optimize ? optimizeTypedIr(checked.ir) : checked.ir;
  const features = new Set<string>(['scalar-i32']);
  for (const fn of finalIr.functions) {
    for (const ins of fn.instrs) {
      if ((ins.op === 'const' || ins.op === 'binop') && 'type' in ins && ins.type === 'q8') {
        features.add('fixed-q8.8');
      }
      if (ins.op === 'binop' && ins.binop === '*q') features.add('fixed-q8.8');
      if (ins.op === 'call') features.add('user-calls');
      if (ins.op === 'intrinsic') {
        if (ins.name === 'sinq' || ins.name === 'cosq') features.add('trig-lut-q8');
        if (ins.name === 'lerpq') features.add('fixed-q8.8');
      }
    }
  }
  if ((parsed.ast.enums?.length ?? 0) > 0) features.add('enums');

  return Object.freeze({
    ok: true,
    compilerVersion: MUNGIL_LANG_VERSION,
    semanticsVersion: MUNGIL_SEMANTICS_V1.id,
    irVersion: 'mungil-ir-v1',
    target,
    profile,
    optimize,
    rawSourceHash,
    semanticHash,
    declaredCapabilities: Object.freeze([...(parsed.ast.declaredCapabilities ?? [])]),
    usedCapabilities: Object.freeze(collectUsedCapabilitiesFromIr(finalIr.functions)),
    featureSet: Object.freeze(Array.from(features).sort()),
    rawFunctionCount: checked.ir.functions.length,
    liveFunctionCount: finalIr.functions.length,
    unreachableFunctionsEliminated: Math.max(0, checked.ir.functions.length - finalIr.functions.length),
    diagnostics: Object.freeze([...parsed.diagnostics, ...checked.diagnostics]),
  });
}

export interface MungilMultiTargetSizeReport {
  readonly ok: boolean;
  readonly sourceBytes: number;
  readonly mbin2Bytes: number | null;
  readonly mgc1Bytes: number | null;
  readonly mgc1SavingsPercent: number | null;
  readonly watBytes: number | null;
  readonly c99Bytes: number | null;
  readonly manifest: MungilBuildManifest;
}

/**
 * Measure exact output sizes across MBIN2 v2, MGC1, WAT, and C99 for the same source
 * without altering semantics or stripping verifier safety checks.
 */
export function measureMungilMultiTargetSizes(
  source: string,
  options: MungilCompileOptions & { profile?: MungilBuildProfile } = {},
): MungilMultiTargetSizeReport {
  const encoder = new TextEncoder();
  const sourceBytes = encoder.encode(source).byteLength;
  const manifest = buildMungilCompilerManifest(source, { ...options, target: 'mgc1' });
  if (!manifest.ok) {
    return Object.freeze({
      ok: false,
      sourceBytes,
      mbin2Bytes: null,
      mgc1Bytes: null,
      mgc1SavingsPercent: null,
      watBytes: null,
      c99Bytes: null,
      manifest,
    });
  }

  const mbin2Res = compileMungilSource(source, options);
  let mbin2Bytes: number | null = null;
  let mgc1Bytes: number | null = null;
  let mgc1SavingsPercent: number | null = null;
  if (mbin2Res.ok && mbin2Res.assembly) {
    const sizeReport = measureMgc1Size(mbin2Res.assembly.instructions);
    mbin2Bytes = sizeReport.mbin2Bytes;
    mgc1Bytes = sizeReport.mgc1Bytes;
    mgc1SavingsPercent = sizeReport.savingsPercent;
  }

  const watRes = compileMungilToWat(source, options);
  const watBytes = watRes.ok ? encoder.encode(watRes.watSource).byteLength : null;

  const c99Res = compileMungilToC99(source, { ...options, optimize: options.optimize ?? true });
  const c99Bytes = c99Res.ok ? encoder.encode(c99Res.cSource).byteLength : null;

  return Object.freeze({
    ok: watRes.ok || c99Res.ok || mbin2Bytes !== null,
    sourceBytes,
    mbin2Bytes,
    mgc1Bytes,
    mgc1SavingsPercent,
    watBytes,
    c99Bytes,
    manifest,
  });
}

export interface MungilCorpusBaselineEntry {
  readonly tier: 'tiny' | 'typical' | 'engine_realistic';
  readonly id: string;
  readonly report: MungilMultiTargetSizeReport;
}

/**
 * Canonical 3-tier baseline measurement across tiny, typical, and engine-realistic programs.
 */
export function measureCanonicalCorpusBaseline(): readonly MungilCorpusBaselineEntry[] {
  const tinySource = 'module corpus.tiny\ncapability emit\nfn main() -> void { emit(7) }';
  const typicalPreset = MUNGIL_PRESET_PROGRAMS.find((p) => p.id === 'loop_lerp') ?? MUNGIL_PRESET_PROGRAMS[0]!;
  const engineRealistic = MUNGIL_PRESET_PROGRAMS.find((p) => p.id === 'enum_for_patrol') ?? MUNGIL_PRESET_PROGRAMS[0]!;

  const entries: MungilCorpusBaselineEntry[] = [
    Object.freeze({
      tier: 'tiny',
      id: 'tiny_emit',
      report: measureMungilMultiTargetSizes(tinySource, {
        allowedCapabilities: ['emit'],
        profile: 'tiny',
      }),
    }),
    Object.freeze({
      tier: 'typical',
      id: typicalPreset.id,
      report: measureMungilMultiTargetSizes(typicalPreset.source, {
        allowedCapabilities: ['emit', 'mem'],
        profile: 'balanced',
      }),
    }),
    Object.freeze({
      tier: 'engine_realistic',
      id: engineRealistic.id,
      report: measureMungilMultiTargetSizes(engineRealistic.source, {
        allowedCapabilities: ['emit', 'spawn3d', 'mem'],
        profile: 'portable',
      }),
    }),
  ];
  return Object.freeze(entries);
}
