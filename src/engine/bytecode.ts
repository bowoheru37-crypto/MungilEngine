/**
 * Mungil Engine V7 — Unified Binary, Register Assembly VM & Event Bus Foundation
 * - FNV-1a deterministic checksums (string & byte-stream)
 * - Zero-GC MungilEngineApi event bus with listener error isolation
 * - 32-bit Register Assembly ISA (R0..R15 + 64-word sandbox RAM + Q8.8 Sin LUT)
 * - MBIN2 verified binary program container + MPAK7 bounded RLE codec
 * - Legacy 16-bit bytecode compatibility + deterministic gas/bounds traps
 */

export const MAX_CHECKSUM_INPUT_CHARS = 8 * 1024 * 1024;

export function computeChecksumUint32(input: string): number {
  if (typeof input !== 'string') throw new TypeError('Checksum input must be a string.');
  const inputLength = input.length;
  if (!Number.isSafeInteger(inputLength) || inputLength > MAX_CHECKSUM_INPUT_CHARS) {
    throw new RangeError('Checksum input exceeds the 8 MiB character limit.');
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < inputLength; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function computeChecksum(input: string): string {
  return computeChecksumUint32(input).toString(16).padStart(8, '0');
}

export function computeBytesChecksumUint32(bytes: Uint8Array, length = bytes.length): number {
  let hash = 0x811c9dc5;
  const cap = Math.max(0, Math.min(bytes.length, length));
  for (let i = 0; i < cap; i++) {
    hash ^= bytes[i]!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function computeWordsChecksumHex(instructions: Uint32Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < instructions.length; i += 1) {
    const w = (instructions[i] ?? 0) >>> 0;
    hash ^= w & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= (w >>> 8) & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= (w >>> 16) & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= (w >>> 24) & 0xff;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export type EngineEventHandler = (payload: unknown) => void;

export class MungilEngineApi {
  private readonly listeners = new Map<string, Set<EngineEventHandler>>();

  on(event: string, handler: EngineEventHandler): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set<EngineEventHandler>();
      this.listeners.set(event, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
      if (set && set.size === 0) {
        this.listeners.delete(event);
      }
    };
  }

  emit(event: string, payload?: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(payload);
      } catch {
        // Error boundary: never allow a listener failure to crash the main loop
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}

export const BytecodeOpcodes = {
  NOP: 0x0,
  SET: 0x1,
  ADD: 0x2,
  SUB: 0x3,
  SAY: 0x4,
  SPAWN: 0x5,
  END: 0xf,
} as const;

export const AsmOpcodes = {
  NOP: 0x00,
  LOADI: 0x01,
  MOV: 0x02,
  ADD: 0x03,
  SUB: 0x04,
  MULQ: 0x05,
  SINQ: 0x06,
  LOADM: 0x07,
  STOREM: 0x08,
  JMP: 0x09,
  JNZ: 0x0a,
  JZ: 0x0b,
  SPAWN3D: 0x0c,
  ROTY: 0x0d,
  EMIT: 0x0e,
  HALT: 0x0f,
} as const;

const ASM_OP_NAMES: Record<number, string> = {
  [AsmOpcodes.NOP]: 'NOP',
  [AsmOpcodes.LOADI]: 'LOADI',
  [AsmOpcodes.MOV]: 'MOV',
  [AsmOpcodes.ADD]: 'ADD',
  [AsmOpcodes.SUB]: 'SUB',
  [AsmOpcodes.MULQ]: 'MULQ',
  [AsmOpcodes.SINQ]: 'SINQ',
  [AsmOpcodes.LOADM]: 'LOADM',
  [AsmOpcodes.STOREM]: 'STOREM',
  [AsmOpcodes.JMP]: 'JMP',
  [AsmOpcodes.JNZ]: 'JNZ',
  [AsmOpcodes.JZ]: 'JZ',
  [AsmOpcodes.SPAWN3D]: 'SPAWN3D',
  [AsmOpcodes.ROTY]: 'ROTY',
  [AsmOpcodes.EMIT]: 'EMIT',
  [AsmOpcodes.HALT]: 'HALT',
};

const VALID_ASM_OPCODES = new Set<number>(Object.values(AsmOpcodes));
const ASM_OPERAND_COUNTS: Readonly<Record<string, number>> = Object.freeze({
  NOP: 0, HALT: 0, END: 0, LOADI: 2, MOV: 2, SINQ: 2, ROTY: 2,
  ADD: 3, SUB: 3, MULQ: 3, LOADM: 2, STOREM: 2, JMP: 1, JNZ: 2, JZ: 2,
  SPAWN3D: 3, EMIT: 1,
});
const VALID_OPCODE_SET = new Set<number>(Object.values(BytecodeOpcodes));
export const ASM_REGISTER_COUNT = 16;
export const ASM_SANDBOX_MEM_WORDS = 64;
export const ASM_MAX_PROGRAM_WORDS = 512;
const MAX_SOURCE_CHARS = 65536;
const MAX_RLE_OUTPUT_BYTES = 2 * 1024 * 1024; // 2 MiB strict anti-zip-bomb limit
const MAX_RLE_INPUT_BYTES = 2 * 1024 * 1024; // Bound encoder input before allocating UTF-8 and RLE buffers

// Deterministic 64-entry Q8.8 sine lookup table (zero cross-CPU FPU trig drift)
const SIN_Q8_LUT = new Int16Array(64);
for (let i = 0; i < 64; i += 1) {
  SIN_Q8_LUT[i] = Math.round(Math.sin((i / 64) * Math.PI * 2) * 256);
}

export interface CompiledBytecode {
  instructions: number[];
  errors: string[];
}

export interface BytecodeVerificationResult {
  valid: boolean;
  hasTerminalEnd: boolean;
  instructionCount: number;
  errors: string[];
}

export interface BytecodeVmResult {
  halted: boolean;
  verified: boolean;
  steps: number;
  registers: number[];
  log: string[];
}

export interface CompiledAssemblyProgram {
  instructions: Uint32Array;
  binaryBytes: Uint8Array;
  disassembly: string[];
  labels: Record<string, number>;
  errors: string[];
}

export interface RegisterVmResult {
  halted: boolean;
  verified: boolean;
  trap: 'OK' | 'GAS_LIMIT' | 'TRAP_MEM_OOB' | 'TRAP_BAD_JUMP' | 'TRAP_ILLEGAL_OP' | 'VERIFIER_BLOCKED';
  steps: number;
  gasRemaining: number;
  registers: number[];
  memoryNonZero: { slot: number; value: number }[];
  spawned3d: { x: number; y: number; z: number }[];
  yawDeg: number;
  log: string[];
  binaryChecksum: string;
}

export interface RegisterVmTraceEntry {
  step: number;
  pc: number;
  opcode: string;
  wordHex: string;
  rd: number;
  rdValue: number;
}

export interface RegisterVmDiagnostics {
  trapPc: number | null;
  trapWordHex: string | null;
  trapOpcode: string | null;
  gasUsed: number;
  gasBudget: number;
  gasUtilizationPct: number;
  memoryReads: number;
  memoryWrites: number;
  branchCount: number;
  backwardJumps: number;
  opcodeHistogram: Record<string, number>;
  trace: RegisterVmTraceEntry[];
  traceTruncated: boolean;
}

export interface RegisterVmDiagnosticRun {
  result: RegisterVmResult;
  diagnostics: RegisterVmDiagnostics;
}

export const ASM_PRESET_PROGRAMS: readonly { id: string; title: string; source: string }[] = [
  {
    id: 'orbit_3d',
    title: '3D Orbit & Fixed-Point SinQ',
    source: `; MUNGIL-ASM v2: Deterministic 3D Orbit + Q8.8 Sin LUT
LOADI R0, #16      ; angle index (0..63)
SINQ  R1, R0       ; R1 = sin(angle) * 256
LOADI R2, #48      ; cos phase offset
ADD   R2, R2, R0
SINQ  R3, R2       ; R3 = cos(angle) * 256
LOADI R4, #32      ; radius Q8
MULQ  R1, R1, R4   ; x = sin * r
MULQ  R3, R3, R4   ; z = cos * r
LOADI R5, #12      ; y altitude
SPAWN3D R1, R5, R3 ; emit 3D entity coord
ROTY  R6, R0       ; rotate yaw
STOREM R1, M0      ; persist x in M0
EMIT  R1
HALT`,
  },
  {
    id: 'loop_mem',
    title: 'Register Loop & Sandboxed RAM',
    source: `; Bounded loop accumulating into sandbox RAM[0..3]
LOADI R0, #4       ; loop counter
LOADI R1, #10      ; accumulator
LOADI R2, #1       ; step decrement
LOADI R3, #5       ; increment delta
loop:
ADD   R1, R1, R3
STOREM R1, M0
SUB   R0, R0, R2
JNZ   R0, loop
LOADM R4, M0
EMIT  R4
HALT`,
  },
  {
    id: 'gas_trap',
    title: 'Infinite-Loop Gas Meter Guard',
    source: `; Demonstrates deterministic gas-cap termination
LOADI R0, #1
LOADI R1, #0
spin:
ADD   R1, R1, R0
JMP   spin
HALT`,
  },
  {
    id: 'oob_trap',
    title: 'Memory Bounds Safety Test',
    source: `; Verifier catches out-of-range RAM slot > 63
LOADI R0, #77
STOREM R0, M99
HALT`,
  },
];

function parseRegToken(tok: string | undefined): number {
  if (!tok) return -1;
  const clean = tok.replace(/,/g, '').trim().toUpperCase();
  if (!/^R\d{1,2}$/.test(clean)) return -1;
  const n = parseInt(clean.slice(1), 10);
  return n >= 0 && n < ASM_REGISTER_COUNT ? n : -1;
}

function parseMemSlotToken(tok: string | undefined): number {
  if (!tok) return -1;
  const clean = tok.replace(/[,[\]]/g, '').trim().toUpperCase();
  const numStr = clean.startsWith('M') ? clean.slice(1) : clean;
  if (!/^\d{1,3}$/.test(numStr)) return -1;
  return parseInt(numStr, 10);
}

function parseImmToken(tok: string | undefined): number | null {
  if (!tok) return null;
  const clean = tok.replace(/,/g, '').replace(/^#/, '').trim();
  if (/^-?0x[0-9a-fA-F]+$/.test(clean)) {
    const neg = clean.startsWith('-');
    const hex = neg ? clean.slice(3) : clean.slice(2);
    const mag = Number.parseInt(hex, 16);
    const val = neg ? -mag : mag;
    return Number.isSafeInteger(val) ? val : null;
  }
  if (!/^-?\d+$/.test(clean)) return null;
  const val = parseInt(clean, 10);
  return Number.isSafeInteger(val) ? val : null;
}

export function encodeBinaryProgramMBIN2(instructions: Uint32Array): Uint8Array {
  if (!(instructions instanceof Uint32Array)) {
    throw new TypeError('MBIN2 instructions must be a Uint32Array.');
  }
  if (instructions.length > ASM_MAX_PROGRAM_WORDS) {
    throw new RangeError(`MBIN2 program exceeds ${ASM_MAX_PROGRAM_WORDS}-instruction limit.`);
  }
  const count = instructions.length;
  const headerLen = 7;
  const payloadLen = count * 4;
  const buf = new Uint8Array(headerLen + payloadLen + 4);
  buf[0] = 0x4d; // M
  buf[1] = 0x42; // B
  buf[2] = 0x49; // I
  buf[3] = 0x4e; // N
  buf[4] = 0x32; // 2
  buf[5] = (count >>> 8) & 0xff;
  buf[6] = count & 0xff;

  const view = new DataView(buf.buffer);
  for (let i = 0; i < count; i += 1) {
    view.setUint32(headerLen + i * 4, (instructions[i] ?? 0) >>> 0, true);
  }
  const hash = computeBytesChecksumUint32(buf, headerLen + payloadLen);
  view.setUint32(headerLen + payloadLen, hash, true);
  return buf;
}

export function decodeBinaryProgramMBIN2(bytes: Uint8Array): {
  ok: boolean;
  instructions: Uint32Array;
  reason: string;
} {
  if (!(bytes instanceof Uint8Array) || bytes.length < 11) {
    return { ok: false, instructions: new Uint32Array(0), reason: 'Binary too short' };
  }
  if (bytes[0] !== 0x4d || bytes[1] !== 0x42 || bytes[2] !== 0x49 || bytes[3] !== 0x4e || bytes[4] !== 0x32) {
    return { ok: false, instructions: new Uint32Array(0), reason: 'Invalid MBIN2 magic header' };
  }
  const count = ((bytes[5] ?? 0) << 8) | (bytes[6] ?? 0);
  if (count > ASM_MAX_PROGRAM_WORDS || bytes.length !== 7 + count * 4 + 4) {
    return { ok: false, instructions: new Uint32Array(0), reason: 'Corrupted length header' };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const actualHash = computeBytesChecksumUint32(bytes, 7 + count * 4);
  const expected = view.getUint32(7 + count * 4, true);
  if (actualHash !== expected) {
    return { ok: false, instructions: new Uint32Array(0), reason: 'FNV-1a checksum mismatch' };
  }
  const out = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) {
    out[i] = view.getUint32(7 + i * 4, true);
  }
  return { ok: true, instructions: out, reason: 'Verified MBIN2' };
}

export function compileAssembly(source: string): CompiledAssemblyProgram {
  if (typeof source !== 'string' || source.length > MAX_SOURCE_CHARS) {
    const empty = new Uint32Array(0);
    return {
      instructions: empty,
      binaryBytes: new Uint8Array(0),
      disassembly: [],
      labels: {},
      errors: [`Source exceeds ${MAX_SOURCE_CHARS}-char safety limit`],
    };
  }
  const rawLines = source.split(/\r?\n/);
  const errors: string[] = [];
  const labels = Object.create(null) as Record<string, number>;
  const stripped: { lineNo: number; text: string }[] = [];

  rawLines.forEach((raw, idx) => {
    const trimmedRaw = raw.trim();
    if (!trimmedRaw || trimmedRaw.startsWith('#')) return;
    const noComment = (trimmedRaw.split(/;|\/\//)[0] ?? '').trim();
    if (!noComment) return;
    let rest = noComment;
    if (rest.includes(':')) {
      const colonIdx = rest.indexOf(':');
      const label = rest.slice(0, colonIdx).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(label)) {
        errors.push(`Line ${idx + 1}: invalid label "${label}"`);
      } else if (label in labels) {
        errors.push(`Line ${idx + 1}: duplicate label "${label}"`);
      } else {
        labels[label] = stripped.length;
      }
      rest = rest.slice(colonIdx + 1).trim();
      if (!rest) return;
    }
    stripped.push({ lineNo: idx + 1, text: rest });
  });

  if (stripped.length > ASM_MAX_PROGRAM_WORDS) {
    errors.push(`Program exceeds ${ASM_MAX_PROGRAM_WORDS}-instruction cap (${stripped.length})`);
  }

  const words: number[] = [];
  const disassembly: string[] = [];

  for (let pc = 0; pc < stripped.length && pc < ASM_MAX_PROGRAM_WORDS; pc += 1) {
    const { lineNo, text } = stripped[pc]!;
    const tokens = text.split(/[\s,]+/).filter(Boolean);
    const opStr = (tokens[0] ?? '').toUpperCase();
    const expectedOperands = ASM_OPERAND_COUNTS[opStr];
    if (expectedOperands !== undefined && tokens.length !== expectedOperands + 1) {
      errors.push(`Line ${lineNo}: ${opStr} expects exactly ${expectedOperands} operand(s), received ${tokens.length - 1}`);
      continue;
    }
    let word = 0;

    switch (opStr) {
      case 'NOP':
        word = (AsmOpcodes.NOP << 24) >>> 0;
        break;
      case 'HALT':
      case 'END':
        word = (AsmOpcodes.HALT << 24) >>> 0;
        break;
      case 'LOADI': {
        const rd = parseRegToken(tokens[1]);
        const imm = parseImmToken(tokens[2]);
        if (rd < 0 || imm === null || imm < -32768 || imm > 32767) {
          errors.push(`Line ${lineNo}: LOADI expects R0..R15, -32768..32767`);
          word = 0;
          break;
        }
        word = ((AsmOpcodes.LOADI << 24) | (rd << 16) | (imm & 0xffff)) >>> 0;
        break;
      }
      case 'MOV':
      case 'SINQ':
      case 'ROTY': {
        const op = opStr === 'MOV' ? AsmOpcodes.MOV : opStr === 'SINQ' ? AsmOpcodes.SINQ : AsmOpcodes.ROTY;
        const rd = parseRegToken(tokens[1]);
        const rs = parseRegToken(tokens[2]);
        if (rd < 0 || rs < 0) {
          errors.push(`Line ${lineNo}: ${opStr} expects Rd, Rs`);
          word = 0;
          break;
        }
        word = ((op << 24) | (rd << 16) | (rs << 8)) >>> 0;
        break;
      }
      case 'ADD':
      case 'SUB':
      case 'MULQ': {
        const op = opStr === 'ADD' ? AsmOpcodes.ADD : opStr === 'SUB' ? AsmOpcodes.SUB : AsmOpcodes.MULQ;
        const rd = parseRegToken(tokens[1]);
        const r1 = parseRegToken(tokens[2]);
        const r2 = parseRegToken(tokens[3]);
        if (rd < 0 || r1 < 0 || r2 < 0) {
          errors.push(`Line ${lineNo}: ${opStr} expects Rd, Rs1, Rs2`);
          word = 0;
          break;
        }
        word = ((op << 24) | (rd << 16) | (r1 << 8) | r2) >>> 0;
        break;
      }
      case 'LOADM':
      case 'STOREM': {
        const op = opStr === 'LOADM' ? AsmOpcodes.LOADM : AsmOpcodes.STOREM;
        const r = parseRegToken(tokens[1]);
        const slot = parseMemSlotToken(tokens[2]);
        if (r < 0 || slot < 0 || slot >= ASM_SANDBOX_MEM_WORDS) {
          errors.push(`Line ${lineNo}: ${opStr} expects R0..R15, M0..M63`);
          word = 0;
          break;
        }
        word = ((op << 24) | (r << 16) | (slot & 0xff)) >>> 0;
        break;
      }
      case 'JMP': {
        const targetTok = tokens[1];
        const target = targetTok && targetTok in labels ? labels[targetTok]! : parseImmToken(targetTok);
        if (target === null || target < 0 || target > 0xffff) {
          errors.push(`Line ${lineNo}: JMP unknown label/address "${targetTok ?? ''}"`);
          word = 0;
          break;
        }
        word = ((AsmOpcodes.JMP << 24) | (target & 0xffff)) >>> 0;
        break;
      }
      case 'JNZ':
      case 'JZ': {
        const op = opStr === 'JNZ' ? AsmOpcodes.JNZ : AsmOpcodes.JZ;
        const rs = parseRegToken(tokens[1]);
        const targetTok = tokens[2];
        const target = targetTok && targetTok in labels ? labels[targetTok]! : parseImmToken(targetTok);
        if (rs < 0 || target === null || target < 0 || target > 0xffff) {
          errors.push(`Line ${lineNo}: ${opStr} expects Rs, label/pc`);
          word = 0;
          break;
        }
        word = ((op << 24) | (rs << 16) | (target & 0xffff)) >>> 0;
        break;
      }
      case 'SPAWN3D': {
        const rx = parseRegToken(tokens[1]);
        const ry = parseRegToken(tokens[2]);
        const rz = parseRegToken(tokens[3]);
        if (rx < 0 || ry < 0 || rz < 0) {
          errors.push(`Line ${lineNo}: SPAWN3D expects Rx, Ry, Rz`);
          word = 0;
          break;
        }
        word = ((AsmOpcodes.SPAWN3D << 24) | (rx << 16) | (ry << 8) | rz) >>> 0;
        break;
      }
      case 'EMIT': {
        const r = parseRegToken(tokens[1]);
        if (r < 0) {
          errors.push(`Line ${lineNo}: EMIT expects R0..R15`);
          word = 0;
          break;
        }
        word = ((AsmOpcodes.EMIT << 24) | (r << 16)) >>> 0;
        break;
      }
      default:
        errors.push(`Line ${lineNo}: unknown mnemonic "${opStr}"`);
        word = 0;
        break;
    }

    words.push(word);
    disassembly.push(
      `0x${pc.toString(16).padStart(3, '0')}: 0x${word.toString(16).padStart(8, '0')}  ${ASM_OP_NAMES[(word >>> 24) & 0xff] ?? 'OP'}`
    );
  }

  // Verify the completed instruction stream before exposing executable output.
  // Function declarations are hoisted, so the canonical ISA verifier is shared here.
  const candidateInstructions = errors.length === 0 ? new Uint32Array(words) : new Uint32Array(0);
  if (errors.length === 0 && candidateInstructions.length > 0) {
    const verification = verifyAssemblyBytecode(candidateInstructions);
    if (!verification.valid) {
      errors.push(...verification.errors.map((error) => `Assembly verification: ${error}`));
    }
  }

  // Compilation is atomic: invalid assembly never exposes executable words or binary bytes.
  const instructions = errors.length === 0 ? candidateInstructions : new Uint32Array(0);
  const binaryBytes = errors.length === 0 ? encodeBinaryProgramMBIN2(instructions) : new Uint8Array(0);
  return { instructions, binaryBytes, disassembly, labels, errors };
}

export interface DisassembledAssemblyProgram {
  source: string;
  errors: string[];
}

/**
 * Convert a verified MBIN2 register instruction stream back to canonical assembly.
 * Branches are emitted as absolute program counters so output is independent of
 * source labels and can be reassembled without changing instruction words.
 */
export function disassembleAssemblyBytecode(instructions: Uint32Array): DisassembledAssemblyProgram {
  const verification = verifyAssemblyBytecode(instructions);
  if (!verification.valid) {
    return { source: '', errors: [...verification.errors] };
  }

  const lines: string[] = [];
  for (let pc = 0; pc < instructions.length; pc += 1) {
    const word = (instructions[pc] ?? 0) >>> 0;
    const op = (word >>> 24) & 0xff;
    const a = (word >>> 16) & 0xff;
    const b = (word >>> 8) & 0xff;
    const c = word & 0xff;
    const imm16 = (word & 0xffff);
    const signedImm16 = (imm16 << 16) >> 16;

    switch (op) {
      case AsmOpcodes.NOP:
        lines.push('NOP');
        break;
      case AsmOpcodes.LOADI:
        lines.push(`LOADI R${a}, #${signedImm16}`);
        break;
      case AsmOpcodes.MOV:
      case AsmOpcodes.SINQ:
      case AsmOpcodes.ROTY:
        lines.push(`${ASM_OP_NAMES[op]} R${a}, R${b}`);
        break;
      case AsmOpcodes.ADD:
      case AsmOpcodes.SUB:
      case AsmOpcodes.MULQ:
        lines.push(`${ASM_OP_NAMES[op]} R${a}, R${b}, R${c}`);
        break;
      case AsmOpcodes.LOADM:
      case AsmOpcodes.STOREM:
        lines.push(`${ASM_OP_NAMES[op]} R${a}, M${c}`);
        break;
      case AsmOpcodes.JMP:
        lines.push(`JMP ${imm16}`);
        break;
      case AsmOpcodes.JNZ:
      case AsmOpcodes.JZ:
        lines.push(`${ASM_OP_NAMES[op]} R${a}, ${imm16}`);
        break;
      case AsmOpcodes.SPAWN3D:
        lines.push(`SPAWN3D R${a}, R${b}, R${c}`);
        break;
      case AsmOpcodes.EMIT:
        lines.push(`EMIT R${a}`);
        break;
      case AsmOpcodes.HALT:
        lines.push('HALT');
        break;
      default:
        return { source: '', errors: [`PC ${pc}: unsupported opcode 0x${op.toString(16)}`] };
    }
  }
  return { source: lines.join('\n'), errors: [] };
}

export function disassembleMungilBinary(bytes: Uint8Array): {
  ok: boolean;
  source: string;
  instructions: Uint32Array;
  errors: string[];
} {
  const decoded = decodeBinaryProgramMBIN2(bytes);
  if (!decoded.ok) {
    return { ok: false, source: '', instructions: new Uint32Array(0), errors: [decoded.reason] };
  }
  const dis = disassembleAssemblyBytecode(decoded.instructions);
  if (dis.errors.length > 0) {
    return { ok: false, source: '', instructions: decoded.instructions, errors: dis.errors };
  }
  return { ok: true, source: dis.source, instructions: decoded.instructions, errors: [] };
}

export function verifyAssemblyBytecode(instructions: Uint32Array): BytecodeVerificationResult {
  const errors: string[] = [];
  if (!(instructions instanceof Uint32Array)) {
    errors.push('Instruction stream must be a Uint32Array');
    return { valid: false, hasTerminalEnd: false, instructionCount: 0, errors };
  }

  const instructionCount = instructions.length;
  if (instructionCount === 0) errors.push('Empty instruction stream');
  // Reject before scanning an attacker-controlled oversized typed array.
  if (instructionCount > ASM_MAX_PROGRAM_WORDS) {
    errors.push(`Program exceeds ${ASM_MAX_PROGRAM_WORDS}-instruction cap`);
    return { valid: false, hasTerminalEnd: false, instructionCount, errors };
  }

  const lastWord = instructionCount > 0 ? (instructions[instructionCount - 1] ?? 0) >>> 0 : 0;
  const hasTerminalEnd = instructionCount > 0 && ((lastWord >>> 24) & 0xff) === AsmOpcodes.HALT;

  for (let pc = 0; pc < instructionCount; pc += 1) {
    const word = (instructions[pc] ?? 0) >>> 0;
    const op = (word >>> 24) & 0xff;
    const a = (word >>> 16) & 0xff;
    const b = (word >>> 8) & 0xff;
    const c = word & 0xff;
    const imm16 = word & 0xffff;

    if (!VALID_ASM_OPCODES.has(op)) {
      errors.push(`PC ${pc}: illegal opcode 0x${op.toString(16)}`);
      continue;
    }
    if (op === AsmOpcodes.HALT && pc !== instructionCount - 1) {
      errors.push(`PC ${pc}: HALT must be the final instruction`);
    }

    switch (op) {
      case AsmOpcodes.NOP:
      case AsmOpcodes.HALT:
        if (a !== 0 || b !== 0 || c !== 0) {
          errors.push(`PC ${pc}: ${ASM_OP_NAMES[op]} reserved operand bits must be zero`);
        }
        break;
      case AsmOpcodes.LOADI:
        if (a >= ASM_REGISTER_COUNT) errors.push(`PC ${pc}: register R${a} out of range`);
        break;
      case AsmOpcodes.MOV:
      case AsmOpcodes.SINQ:
      case AsmOpcodes.ROTY:
        if (a >= ASM_REGISTER_COUNT || b >= ASM_REGISTER_COUNT) {
          errors.push(`PC ${pc}: register operand out of range`);
        }
        if (c !== 0) errors.push(`PC ${pc}: ${ASM_OP_NAMES[op]} reserved operand bits must be zero`);
        break;
      case AsmOpcodes.ADD:
      case AsmOpcodes.SUB:
      case AsmOpcodes.MULQ:
      case AsmOpcodes.SPAWN3D:
        if (a >= ASM_REGISTER_COUNT || b >= ASM_REGISTER_COUNT || c >= ASM_REGISTER_COUNT) {
          errors.push(`PC ${pc}: register operand out of range`);
        }
        break;
      case AsmOpcodes.LOADM:
      case AsmOpcodes.STOREM:
        if (a >= ASM_REGISTER_COUNT) errors.push(`PC ${pc}: register R${a} out of range`);
        if (b !== 0) errors.push(`PC ${pc}: ${ASM_OP_NAMES[op]} reserved operand bits must be zero`);
        if (c >= ASM_SANDBOX_MEM_WORDS) errors.push(`PC ${pc}: RAM slot M${c} out of sandbox bounds (0..63)`);
        break;
      case AsmOpcodes.JMP:
        if (a !== 0) errors.push(`PC ${pc}: JMP reserved operand bits must be zero`);
        if (imm16 >= instructionCount) errors.push(`PC ${pc}: branch target ${imm16} out of bounds`);
        break;
      case AsmOpcodes.JNZ:
      case AsmOpcodes.JZ:
        if (a >= ASM_REGISTER_COUNT) errors.push(`PC ${pc}: register R${a} out of range`);
        if (imm16 >= instructionCount) errors.push(`PC ${pc}: branch target ${imm16} out of bounds`);
        break;
      case AsmOpcodes.EMIT:
        if (a >= ASM_REGISTER_COUNT) errors.push(`PC ${pc}: register R${a} out of range`);
        if (b !== 0 || c !== 0) errors.push(`PC ${pc}: EMIT reserved operand bits must be zero`);
        break;
      default:
        errors.push(`PC ${pc}: unsupported opcode 0x${op.toString(16)}`);
        break;
    }
  }

  if (!hasTerminalEnd) errors.push('Missing terminal HALT instruction');
  return { valid: errors.length === 0, hasTerminalEnd, instructionCount, errors };
}

/**
 * Checks only the bounded program envelope for the trusted skipVerify fast path.
 * Operand and opcode validation remain the caller's responsibility, but an
 * unbounded or fall-through program is never executable.
 */
function verifyAssemblyExecutionEnvelope(instructions: Uint32Array): BytecodeVerificationResult {
  const errors: string[] = [];
  const instructionCount = instructions.length;
  if (instructionCount === 0) errors.push('Empty instruction stream');
  if (instructionCount > ASM_MAX_PROGRAM_WORDS) {
    errors.push(`Program exceeds ${ASM_MAX_PROGRAM_WORDS}-instruction cap`);
    return { valid: false, hasTerminalEnd: false, instructionCount, errors };
  }

  const hasTerminalEnd =
    instructionCount > 0 &&
    (((instructions[instructionCount - 1] ?? 0) >>> 24) & 0xff) === AsmOpcodes.HALT;
  for (let pc = 0; pc < instructionCount - 1; pc += 1) {
    if ((((instructions[pc] ?? 0) >>> 24) & 0xff) === AsmOpcodes.HALT) {
      errors.push(`PC ${pc}: HALT must be the final instruction`);
    }
  }
  if (!hasTerminalEnd) errors.push('Missing terminal HALT instruction');
  return { valid: errors.length === 0, hasTerminalEnd, instructionCount, errors };
}

export interface RegisterVmScratchState {
  regs: Int32Array;
  mem: Int32Array;
  log: string[];
  spawned3d: { x: number; y: number; z: number }[];
}

export function createRegisterVmScratch(): RegisterVmScratchState {
  return {
    regs: new Int32Array(ASM_REGISTER_COUNT),
    mem: new Int32Array(ASM_SANDBOX_MEM_WORDS),
    log: [],
    spawned3d: [],
  };
}

function isRegisterVmScratchState(value: unknown): value is RegisterVmScratchState {
  if (!value || typeof value !== 'object') return false;
  try {
    const candidate = value as Partial<RegisterVmScratchState>;
    return candidate.regs instanceof Int32Array &&
      candidate.regs.length === ASM_REGISTER_COUNT &&
      candidate.mem instanceof Int32Array &&
      candidate.mem.length === ASM_SANDBOX_MEM_WORDS &&
      Array.isArray(candidate.log) &&
      Array.isArray(candidate.spawned3d);
  } catch {
    return false;
  }
}

export function runRegisterVmReuse(
  instructions: Uint32Array,
  scratch: RegisterVmScratchState,
  maxSteps = 512,
  options: { skipVerify?: boolean } = {}
): RegisterVmResult {
  const safeInstructions = instructions instanceof Uint32Array ? instructions : new Uint32Array(0);
  const safeMaxSteps = Number.isFinite(maxSteps) ? Math.max(1, Math.min(4096, Math.floor(maxSteps))) : 512;
  if (!isRegisterVmScratchState(scratch)) {
    return {
      halted: false,
      verified: false,
      trap: 'VERIFIER_BLOCKED',
      steps: 0,
      gasRemaining: safeMaxSteps,
      registers: new Array<number>(ASM_REGISTER_COUNT).fill(0),
      memoryNonZero: [],
      spawned3d: [],
      yawDeg: 0,
      log: ['[VERIFIER BLOCKED] Invalid Register VM scratch state'],
      binaryChecksum: '',
    };
  }
  const regs = scratch.regs;
  const mem = scratch.mem;
  regs.fill(0);
  mem.fill(0);
  scratch.log.length = 0;
  scratch.spawned3d.length = 0;

  const verification = options?.skipVerify
    ? verifyAssemblyExecutionEnvelope(safeInstructions)
    : verifyAssemblyBytecode(safeInstructions);
  // Avoid an unbounded checksum pass for invalid oversized input.
  const binaryChecksum = safeInstructions.length <= ASM_MAX_PROGRAM_WORDS
    ? computeWordsChecksumHex(safeInstructions)
    : '';

  if (!verification.valid) {
    return {
      halted: false,
      verified: false,
      trap: 'VERIFIER_BLOCKED',
      steps: 0,
      gasRemaining: safeMaxSteps,
      registers: Array.from(regs),
      memoryNonZero: [],
      spawned3d: [],
      yawDeg: 0,
      log: verification.errors.map((e) => `[VERIFIER BLOCKED] ${e}`),
      binaryChecksum,
    };
  }

  let pc = 0;
  let steps = 0;
  let halted = false;
  let trap: RegisterVmResult['trap'] = 'OK';
  let yawDeg = 0;
  const spawned3d = scratch.spawned3d;
  const log = scratch.log;

  while (pc < safeInstructions.length && steps < safeMaxSteps) {
    const word = (safeInstructions[pc] ?? 0) >>> 0;
    const op = (word >>> 24) & 0xff;
    const a = (word >>> 16) & 0x0f;
    const b = (word >>> 8) & 0x0f;
    const cRaw = word & 0xff;
    const c = cRaw & 0x0f;
    const imm16 = ((word & 0xffff) << 16) >> 16;
    const target = word & 0xffff;
    pc += 1;
    steps += 1;

    switch (op) {
      case AsmOpcodes.NOP:
        break;
      case AsmOpcodes.LOADI:
        regs[a] = imm16;
        break;
      case AsmOpcodes.MOV:
        regs[a] = regs[b] ?? 0;
        break;
      case AsmOpcodes.ADD:
        regs[a] = ((regs[b] ?? 0) + (regs[c] ?? 0)) | 0;
        break;
      case AsmOpcodes.SUB:
        regs[a] = ((regs[b] ?? 0) - (regs[c] ?? 0)) | 0;
        break;
      case AsmOpcodes.MULQ:
        regs[a] = Math.imul(regs[b] ?? 0, regs[c] ?? 0) >> 8;
        break;
      case AsmOpcodes.SINQ:
        regs[a] = SIN_Q8_LUT[(((regs[b] ?? 0) % 64) + 64) % 64] ?? 0;
        break;
      case AsmOpcodes.LOADM:
        if (cRaw >= ASM_SANDBOX_MEM_WORDS) {
          trap = 'TRAP_MEM_OOB';
          pc = safeInstructions.length;
        } else {
          regs[a] = mem[cRaw] ?? 0;
        }
        break;
      case AsmOpcodes.STOREM:
        if (cRaw >= ASM_SANDBOX_MEM_WORDS) {
          trap = 'TRAP_MEM_OOB';
          pc = safeInstructions.length;
        } else {
          mem[cRaw] = regs[a] ?? 0;
        }
        break;
      case AsmOpcodes.JMP:
        if (target >= safeInstructions.length) {
          trap = 'TRAP_BAD_JUMP';
          pc = safeInstructions.length;
        } else {
          pc = target;
        }
        break;
      case AsmOpcodes.JNZ:
        if ((regs[a] ?? 0) !== 0) {
          if (target >= safeInstructions.length) {
            trap = 'TRAP_BAD_JUMP';
            pc = safeInstructions.length;
          } else {
            pc = target;
          }
        }
        break;
      case AsmOpcodes.JZ:
        if ((regs[a] ?? 0) === 0) {
          if (target >= safeInstructions.length) {
            trap = 'TRAP_BAD_JUMP';
            pc = safeInstructions.length;
          } else {
            pc = target;
          }
        }
        break;
      case AsmOpcodes.SPAWN3D:
        if (spawned3d.length < 32) {
          spawned3d.push({ x: regs[a] ?? 0, y: regs[b] ?? 0, z: regs[c] ?? 0 });
        }
        log.push(`SPAWN3D (${regs[a]}, ${regs[b]}, ${regs[c]})`);
        break;
      case AsmOpcodes.ROTY: {
        const rawYaw = (Math.imul(regs[b] ?? 0, 360) >> 6) % 360;
        yawDeg = rawYaw === 0 ? 0 : rawYaw;
        regs[a] = yawDeg;
        log.push(`ROTY yaw=${yawDeg}°`);
        break;
      }
      case AsmOpcodes.EMIT:
        log.push(`EMIT R${a}=${regs[a]}`);
        break;
      case AsmOpcodes.HALT:
        halted = true;
        pc = safeInstructions.length;
        break;
      default:
        trap = 'TRAP_ILLEGAL_OP';
        pc = safeInstructions.length;
        break;
    }
  }

  if (!halted && trap === 'OK' && steps >= safeMaxSteps) {
    trap = 'GAS_LIMIT';
    log.push(`[GAS GUARD] Halted cleanly at ${safeMaxSteps} step budget`);
  }

  const memoryNonZero: { slot: number; value: number }[] = [];
  for (let i = 0; i < ASM_SANDBOX_MEM_WORDS; i += 1) {
    const val = mem[i] ?? 0;
    if (val !== 0) memoryNonZero.push({ slot: i, value: val });
  }

  return {
    halted,
    verified: verification.valid,
    trap,
    steps,
    gasRemaining: Math.max(0, safeMaxSteps - steps),
    registers: Array.from(regs),
    memoryNonZero,
    spawned3d: spawned3d.slice(),
    yawDeg,
    log: log.slice(),
    binaryChecksum,
  };
}

export function runRegisterVm(instructions: Uint32Array, maxSteps = 512): RegisterVmResult {
  return runRegisterVmReuse(instructions, createRegisterVmScratch(), maxSteps);
}

/**
 * Builds a deterministic PC-to-source-line map matching `compileAssembly` normalization.
 */
export function buildAssemblySourceMap(source: string): {
  lineByPc: number[];
  textByPc: string[];
  labels: Record<string, number>;
} {
  if (typeof source !== 'string' || source.length > MAX_SOURCE_CHARS) {
    return { lineByPc: [], textByPc: [], labels: {} };
  }
  const lineByPc: number[] = [];
  const textByPc: string[] = [];
  const labels = Object.create(null) as Record<string, number>;
  const rawLines = source.split(/\r?\n/);

  rawLines.forEach((raw, idx) => {
    const trimmedRaw = raw.trim();
    if (!trimmedRaw || trimmedRaw.startsWith('#')) return;
    const noComment = (trimmedRaw.split(/;|\/\//)[0] ?? '').trim();
    if (!noComment) return;
    let rest = noComment;
    if (rest.includes(':')) {
      const colonIdx = rest.indexOf(':');
      const label = rest.slice(0, colonIdx).trim();
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(label) && !(label in labels)) {
        labels[label] = textByPc.length;
      }
      rest = rest.slice(colonIdx + 1).trim();
      if (!rest) return;
    }
    lineByPc.push(idx + 1);
    textByPc.push(rest);
  });

  return { lineByPc, textByPc, labels };
}

/**
 * Executes the Register VM with deterministic execution diagnostics:
 * trap PC/opcode, gas utilization, RAM read/write counters, branch/loop telemetry,
 * opcode histogram, and a bounded instruction trace buffer.
 */
export function runRegisterVmWithDiagnostics(
  instructions: Uint32Array,
  maxSteps = 512,
  options: { traceLimit?: number; scratch?: RegisterVmScratchState } = {}
): RegisterVmDiagnosticRun {
  const safeInstructions = instructions instanceof Uint32Array ? instructions : new Uint32Array(0);
  const safeMaxSteps = Number.isFinite(maxSteps) ? Math.max(1, Math.min(4096, Math.floor(maxSteps))) : 512;
  const traceLimit = Number.isFinite(options?.traceLimit)
    ? Math.max(0, Math.min(256, Math.floor(options.traceLimit!)))
    : 64;
  const scratch = options?.scratch ?? createRegisterVmScratch();
  if (!isRegisterVmScratchState(scratch)) {
    return {
      result: {
        halted: false,
        verified: false,
        trap: 'VERIFIER_BLOCKED',
        steps: 0,
        gasRemaining: safeMaxSteps,
        registers: new Array<number>(ASM_REGISTER_COUNT).fill(0),
        memoryNonZero: [],
        spawned3d: [],
        yawDeg: 0,
        log: ['[VERIFIER BLOCKED] Invalid Register VM scratch state'],
        binaryChecksum: '',
      },
      diagnostics: {
        trapPc: null,
        trapWordHex: null,
        trapOpcode: 'VERIFIER_BLOCKED',
        gasUsed: 0,
        gasBudget: safeMaxSteps,
        gasUtilizationPct: 0,
        memoryReads: 0,
        memoryWrites: 0,
        branchCount: 0,
        backwardJumps: 0,
        opcodeHistogram: {},
        trace: [],
        traceTruncated: false,
      },
    };
  }
  const regs = scratch.regs;
  const mem = scratch.mem;
  regs.fill(0);
  mem.fill(0);
  scratch.log.length = 0;
  scratch.spawned3d.length = 0;

  const verification = verifyAssemblyBytecode(safeInstructions);
  // Verification is capped at the MBIN2 instruction limit; only hash accepted-size inputs.
  const binaryChecksum = safeInstructions.length <= ASM_MAX_PROGRAM_WORDS
    ? computeWordsChecksumHex(safeInstructions)
    : '';
  const opcodeHistogram: Record<string, number> = {};
  const trace: RegisterVmTraceEntry[] = [];

  if (!verification.valid) {
    return {
      result: {
        halted: false,
        verified: false,
        trap: 'VERIFIER_BLOCKED',
        steps: 0,
        gasRemaining: safeMaxSteps,
        registers: Array.from(regs),
        memoryNonZero: [],
        spawned3d: [],
        yawDeg: 0,
        log: verification.errors.map((e) => `[VERIFIER BLOCKED] ${e}`),
        binaryChecksum,
      },
      diagnostics: {
        trapPc: 0,
        trapWordHex: safeInstructions.length > 0 ? `0x${(safeInstructions[0]! >>> 0).toString(16).padStart(8, '0')}` : null,
        trapOpcode: 'VERIFIER_BLOCKED',
        gasUsed: 0,
        gasBudget: safeMaxSteps,
        gasUtilizationPct: 0,
        memoryReads: 0,
        memoryWrites: 0,
        branchCount: 0,
        backwardJumps: 0,
        opcodeHistogram,
        trace,
        traceTruncated: false,
      },
    };
  }

  let pc = 0;
  let steps = 0;
  let halted = false;
  let trap: RegisterVmResult['trap'] = 'OK';
  let yawDeg = 0;
  let trapPc: number | null = null;
  let trapWordHex: string | null = null;
  let trapOpcode: string | null = null;
  let memoryReads = 0;
  let memoryWrites = 0;
  let branchCount = 0;
  let backwardJumps = 0;
  let traceTruncated = false;
  const spawned3d = scratch.spawned3d;
  const log = scratch.log;

  while (pc < safeInstructions.length && steps < safeMaxSteps) {
    const execPc = pc;
    const word = (safeInstructions[execPc] ?? 0) >>> 0;
    const op = (word >>> 24) & 0xff;
    const opName = ASM_OP_NAMES[op] ?? `OP_0x${op.toString(16)}`;
    const a = (word >>> 16) & 0x0f;
    const b = (word >>> 8) & 0x0f;
    const cRaw = word & 0xff;
    const c = cRaw & 0x0f;
    const imm16 = ((word & 0xffff) << 16) >> 16;
    const target = word & 0xffff;
    pc += 1;
    steps += 1;
    opcodeHistogram[opName] = (opcodeHistogram[opName] ?? 0) + 1;

    switch (op) {
      case AsmOpcodes.NOP:
        break;
      case AsmOpcodes.LOADI:
        regs[a] = imm16;
        break;
      case AsmOpcodes.MOV:
        regs[a] = regs[b] ?? 0;
        break;
      case AsmOpcodes.ADD:
        regs[a] = ((regs[b] ?? 0) + (regs[c] ?? 0)) | 0;
        break;
      case AsmOpcodes.SUB:
        regs[a] = ((regs[b] ?? 0) - (regs[c] ?? 0)) | 0;
        break;
      case AsmOpcodes.MULQ:
        regs[a] = Math.imul(regs[b] ?? 0, regs[c] ?? 0) >> 8;
        break;
      case AsmOpcodes.SINQ:
        regs[a] = SIN_Q8_LUT[(((regs[b] ?? 0) % 64) + 64) % 64] ?? 0;
        break;
      case AsmOpcodes.LOADM:
        if (cRaw >= ASM_SANDBOX_MEM_WORDS) {
          trap = 'TRAP_MEM_OOB';
          trapPc = execPc;
          trapWordHex = `0x${word.toString(16).padStart(8, '0')}`;
          trapOpcode = opName;
          pc = safeInstructions.length;
        } else {
          regs[a] = mem[cRaw] ?? 0;
          memoryReads += 1;
        }
        break;
      case AsmOpcodes.STOREM:
        if (cRaw >= ASM_SANDBOX_MEM_WORDS) {
          trap = 'TRAP_MEM_OOB';
          trapPc = execPc;
          trapWordHex = `0x${word.toString(16).padStart(8, '0')}`;
          trapOpcode = opName;
          pc = safeInstructions.length;
        } else {
          mem[cRaw] = regs[a] ?? 0;
          memoryWrites += 1;
        }
        break;
      case AsmOpcodes.JMP:
        branchCount += 1;
        if (target >= safeInstructions.length) {
          trap = 'TRAP_BAD_JUMP';
          trapPc = execPc;
          trapWordHex = `0x${word.toString(16).padStart(8, '0')}`;
          trapOpcode = opName;
          pc = safeInstructions.length;
        } else {
          if (target <= execPc) backwardJumps += 1;
          pc = target;
        }
        break;
      case AsmOpcodes.JNZ:
        if ((regs[a] ?? 0) !== 0) {
          branchCount += 1;
          if (target >= safeInstructions.length) {
            trap = 'TRAP_BAD_JUMP';
            trapPc = execPc;
            trapWordHex = `0x${word.toString(16).padStart(8, '0')}`;
            trapOpcode = opName;
            pc = safeInstructions.length;
          } else {
            if (target <= execPc) backwardJumps += 1;
            pc = target;
          }
        }
        break;
      case AsmOpcodes.JZ:
        if ((regs[a] ?? 0) === 0) {
          branchCount += 1;
          if (target >= safeInstructions.length) {
            trap = 'TRAP_BAD_JUMP';
            trapPc = execPc;
            trapWordHex = `0x${word.toString(16).padStart(8, '0')}`;
            trapOpcode = opName;
            pc = safeInstructions.length;
          } else {
            if (target <= execPc) backwardJumps += 1;
            pc = target;
          }
        }
        break;
      case AsmOpcodes.SPAWN3D:
        if (spawned3d.length < 32) {
          spawned3d.push({ x: regs[a] ?? 0, y: regs[b] ?? 0, z: regs[c] ?? 0 });
        }
        log.push(`SPAWN3D (${regs[a]}, ${regs[b]}, ${regs[c]})`);
        break;
      case AsmOpcodes.ROTY: {
        const rawYaw = (Math.imul(regs[b] ?? 0, 360) >> 6) % 360;
        yawDeg = rawYaw === 0 ? 0 : rawYaw;
        regs[a] = yawDeg;
        log.push(`ROTY yaw=${yawDeg}°`);
        break;
      }
      case AsmOpcodes.EMIT:
        log.push(`EMIT R${a}=${regs[a]}`);
        break;
      case AsmOpcodes.HALT:
        halted = true;
        pc = safeInstructions.length;
        break;
      default:
        trap = 'TRAP_ILLEGAL_OP';
        trapPc = execPc;
        trapWordHex = `0x${word.toString(16).padStart(8, '0')}`;
        trapOpcode = opName;
        pc = safeInstructions.length;
        break;
    }

    if (trace.length < traceLimit) {
      trace.push({
        step: steps,
        pc: execPc,
        opcode: opName,
        wordHex: `0x${word.toString(16).padStart(8, '0')}`,
        rd: a < ASM_REGISTER_COUNT ? a : 0,
        rdValue: a < ASM_REGISTER_COUNT ? (regs[a] ?? 0) : 0,
      });
    } else if (traceLimit > 0) {
      traceTruncated = true;
    }
  }

  if (!halted && trap === 'OK' && steps >= safeMaxSteps) {
    trap = 'GAS_LIMIT';
    trapPc = Math.min(pc, Math.max(0, safeInstructions.length - 1));
    const w = (safeInstructions[trapPc] ?? 0) >>> 0;
    trapWordHex = `0x${w.toString(16).padStart(8, '0')}`;
    trapOpcode = ASM_OP_NAMES[(w >>> 24) & 0xff] ?? 'OP';
    log.push(`[GAS GUARD] Halted cleanly at ${safeMaxSteps} step budget`);
  }

  const memoryNonZero: { slot: number; value: number }[] = [];
  for (let i = 0; i < ASM_SANDBOX_MEM_WORDS; i += 1) {
    const val = mem[i] ?? 0;
    if (val !== 0) memoryNonZero.push({ slot: i, value: val });
  }

  return {
    result: {
      halted,
      verified: verification.valid,
      trap,
      steps,
      gasRemaining: Math.max(0, safeMaxSteps - steps),
      registers: Array.from(regs),
      memoryNonZero,
      spawned3d: spawned3d.slice(),
      yawDeg,
      log: log.slice(),
      binaryChecksum,
    },
    diagnostics: {
      trapPc,
      trapWordHex,
      trapOpcode,
      gasUsed: steps,
      gasBudget: safeMaxSteps,
      gasUtilizationPct: Number(((steps / safeMaxSteps) * 100).toFixed(1)),
      memoryReads,
      memoryWrites,
      branchCount,
      backwardJumps,
      opcodeHistogram,
      trace,
      traceTruncated,
    },
  };
}

export function verifyBytecode(instructions: number[]): BytecodeVerificationResult {
  const errors: string[] = [];
  if (instructions.length === 0) {
    errors.push('Empty instruction stream');
  }
  if (instructions.length > ASM_MAX_PROGRAM_WORDS) {
    errors.push(`Program exceeds ${ASM_MAX_PROGRAM_WORDS}-instruction sandbox cap (${instructions.length})`);
  }
  let hasEnd = false;
  for (let i = 0; i < instructions.length; i += 1) {
    const word = instructions[i]!;
    if (!Number.isInteger(word) || word < 0 || word > 0xffff) {
      errors.push(`Instruction #${i}: invalid 16-bit encoding`);
      continue;
    }
    const op = (word >>> 12) & 0xf;
    if (!VALID_OPCODE_SET.has(op)) {
      errors.push(`Instruction #${i}: illegal opcode 0x${op.toString(16)}`);
    }
    if (op === BytecodeOpcodes.END) hasEnd = true;
  }
  if (!hasEnd) {
    errors.push('Missing terminal END/HALT instruction (sandbox auto-cap will guard)');
  }
  return {
    valid: errors.length === 0,
    hasTerminalEnd: hasEnd,
    instructionCount: instructions.length,
    errors,
  };
}

export function compileBytecode(source: string): CompiledBytecode {
  if (typeof source !== 'string' || source.length > MAX_SOURCE_CHARS) {
    return { instructions: [], errors: ['Bytecode source exceeds ' + MAX_SOURCE_CHARS + '-char safety limit'] };
  }
  const lines = source
    .split(/\r?\n/)
    .map((line) => line.split(/;|\/\//)[0]?.trim() ?? '')
    .filter((line) => line.length > 0);
  const words: number[] = [];
  const errors: string[] = [];

  if (lines.length > ASM_MAX_PROGRAM_WORDS) {
    errors.push('Program exceeds ' + ASM_MAX_PROGRAM_WORDS + '-instruction sandbox cap (' + lines.length + ')');
    return { instructions: [], errors };
  }

  lines.forEach((line, idx) => {
    const parts = line.split(/\s+/);
    const opName = (parts[0] ?? '').toUpperCase();
    let opCode: number;
    let operandCount: number;
    switch (opName) {
      case 'NOP': opCode = BytecodeOpcodes.NOP; operandCount = 0; break;
      case 'SET': opCode = BytecodeOpcodes.SET; operandCount = 1; break;
      case 'ADD': opCode = BytecodeOpcodes.ADD; operandCount = 1; break;
      case 'SUB': opCode = BytecodeOpcodes.SUB; operandCount = 1; break;
      case 'SAY': opCode = BytecodeOpcodes.SAY; operandCount = 1; break;
      case 'SPAWN': opCode = BytecodeOpcodes.SPAWN; operandCount = 1; break;
      case 'END':
      case 'HALT':
        opCode = BytecodeOpcodes.END;
        operandCount = 0;
        break;
      default:
        errors.push('Line ' + (idx + 1) + ': unknown opcode ' + opName);
        return;
    }

    if (parts.length !== operandCount + 1) {
      errors.push('Line ' + (idx + 1) + ': ' + opName + ' expects exactly ' + operandCount + ' operand(s)');
      return;
    }
    let arg = 0;
    if (operandCount === 1) {
      const token = parts[1] ?? '';
      if (!/^\d+$/.test(token)) {
        errors.push('Line ' + (idx + 1) + ': invalid 12-bit operand "' + token + '"');
        return;
      }
      arg = Number(token);
      if (!Number.isSafeInteger(arg) || arg < 0 || arg > 0x0fff) {
        errors.push('Line ' + (idx + 1) + ': operand ' + token + ' out of 12-bit range (0..4095)');
        return;
      }
    }
    words.push(((opCode & 0xf) << 12) | (arg & 0x0fff));
  });

  return errors.length > 0 ? { instructions: [], errors } : { instructions: words, errors };
}

export function runBytecodeVm(instructions: number[], maxSteps = 256): BytecodeVmResult {
  const regs = new Array<number>(ASM_REGISTER_COUNT).fill(0);
  const log: string[] = [];
  const verification = verifyBytecode(instructions);
  if (
    instructions.length === 0 ||
    verification.errors.some((e) => e.includes('illegal') || e.includes('exceeds') || e.includes('invalid'))
  ) {
    return {
      halted: false,
      verified: false,
      steps: 0,
      registers: regs,
      log: verification.errors.map((e) => `[VERIFIER BLOCKED] ${e}`),
    };
  }
  let pc = 0;
  let steps = 0;
  let halted = false;

  while (pc < instructions.length && steps < maxSteps) {
    const word = instructions[pc++]!;
    const op = (word >>> 12) & 0xf;
    const arg = word & 0x0fff;
    steps += 1;
    switch (op) {
      case BytecodeOpcodes.NOP:
        break;
      case BytecodeOpcodes.SET:
        regs[0] = arg;
        break;
      case BytecodeOpcodes.ADD:
        regs[0] = (regs[0] ?? 0) + arg;
        break;
      case BytecodeOpcodes.SUB:
        regs[0] = (regs[0] ?? 0) - arg;
        break;
      case BytecodeOpcodes.SAY:
        regs[1] = arg;
        log.push(`SAY #${arg} (R0=${regs[0]})`);
        break;
      case BytecodeOpcodes.SPAWN:
        regs[2] = (regs[2] ?? 0) + arg;
        log.push(`SPAWN entity x${arg} (total R2=${regs[2]})`);
        break;
      case BytecodeOpcodes.END:
        halted = true;
        pc = instructions.length;
        break;
    }
  }

  return { halted, verified: verification.valid, steps, registers: regs, log };
}

export interface RlePackResult {
  header: 'MPAK7';
  originalBytes: number;
  packedBytes: number;
  ratioPct: number;
  bytes: Uint8Array;
}

function estimateUtf8BytesWithinLimit(value: string, limit: number): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3; // TextEncoder replaces an unpaired surrogate with U+FFFD.
      }
    } else {
      bytes += 3;
    }
    if (bytes > limit) return -1;
  }
  return bytes;
}

export function packRleBytes(input: string): RlePackResult {
  if (typeof input !== 'string') {
    throw new TypeError('MPAK7 input must be a string.');
  }
  if (estimateUtf8BytesWithinLimit(input, MAX_RLE_INPUT_BYTES) < 0) {
    throw new RangeError('MPAK7 input exceeds the 2 MiB encoded-byte limit.');
  }
  const raw = new TextEncoder().encode(input);
  const out: number[] = [0x4d, 0x50, 0x41, 0x4b, 0x37]; // 'MPAK7'
  let i = 0;
  while (i < raw.length) {
    const b = raw[i]!;
    let run = 1;
    while (i + run < raw.length && raw[i + run] === b && run < 255) {
      run += 1;
    }
    out.push(run, b);
    i += run;
  }
  const bytes = new Uint8Array(out);
  const ratioPct = raw.length === 0 ? 100 : Math.floor((bytes.length * 100) / raw.length);
  return {
    header: 'MPAK7',
    originalBytes: raw.length,
    packedBytes: bytes.length,
    ratioPct,
    bytes,
  };
}

export function unpackRleBytes(packed: Uint8Array): string {
  if (packed.length < 5 || (packed.length - 5) % 2 !== 0) return '';
  if (
    packed[0] !== 0x4d ||
    packed[1] !== 0x50 ||
    packed[2] !== 0x41 ||
    packed[3] !== 0x4b ||
    packed[4] !== 0x37
  ) {
    return '';
  }
  // Pass 1: validate every run > 0 and enforce strict anti-OOM bound before allocating
  let totalBytes = 0;
  for (let i = 5; i + 1 < packed.length; i += 2) {
    const count = packed[i]! & 0xff;
    if (count === 0) return '';
    totalBytes += count;
    if (totalBytes > MAX_RLE_OUTPUT_BYTES) return '';
  }
  const out = new Uint8Array(totalBytes);
  let pos = 0;
  for (let i = 5; i + 1 < packed.length; i += 2) {
    const count = packed[i]! & 0xff;
    const value = packed[i + 1]!;
    out.fill(value, pos, pos + count);
    pos += count;
  }
  return new TextDecoder().decode(out);
}
