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
  compileMungilSource,
  type MungilCompileOptions,
  type MungilDiagnostic,
} from './mungilLang.ts';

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
