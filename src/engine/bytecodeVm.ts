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
const REGISTER_COUNT = 16;
const SANDBOX_MEM_WORDS = 64;
const MAX_PROGRAM_WORDS = 512;
const MAX_SOURCE_CHARS = 65536;
const MAX_RLE_OUTPUT_BYTES = 2 * 1024 * 1024; // 2 MB strict anti-zip-bomb guard

// Deterministic 64-entry Q8.8 sine lookup table (eliminates cross-CPU FPU drift)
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

export const ASM_PRESET_PROGRAMS: { id: string; title: string; source: string }[] = [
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

const VALID_OPCODE_SET = new Set<number>(Object.values(BytecodeOpcodes));

export function verifyBytecode(instructions: number[]): BytecodeVerificationResult {
  const errors: string[] = [];
  if (instructions.length === 0) {
    errors.push('Empty instruction stream');
  }
  if (instructions.length > MAX_PROGRAM_WORDS) {
    errors.push(`Program exceeds ${MAX_PROGRAM_WORDS}-instruction sandbox cap (${instructions.length})`);
  }
  let hasEnd = false;
  for (let i = 0; i < instructions.length; i += 1) {
    const word = instructions[i];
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

function parseRegToken(tok: string | undefined): number {
  if (!tok) return -1;
  const clean = tok.replace(/,/g, '').trim().toUpperCase();
  if (!/^R\d{1,2}$/.test(clean)) return -1;
  const n = parseInt(clean.slice(1), 10);
  return n >= 0 && n < REGISTER_COUNT ? n : -1;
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
  if (!/^-?\d+$/.test(clean)) return null;
  const val = parseInt(clean, 10);
  return Number.isSafeInteger(val) ? val : null;
}

export function encodeBinaryProgramMBIN2(instructions: Uint32Array): Uint8Array {
  // Header: 'MBIN2' (5 bytes) + count uint16 BE (2 bytes) + 4*N little-endian instructions + 4-byte FNV-1a footer
  const headerLen = 7;
  const payloadLen = instructions.length * 4;
  const buf = new Uint8Array(headerLen + payloadLen + 4);
  buf[0] = 0x4d; // M
  buf[1] = 0x42; // B
  buf[2] = 0x49; // I
  buf[3] = 0x4e; // N
  buf[4] = 0x32; // 2
  buf[5] = (instructions.length >>> 8) & 0xff;
  buf[6] = instructions.length & 0xff;

  const view = new DataView(buf.buffer);
  for (let i = 0; i < instructions.length; i += 1) {
    view.setUint32(headerLen + i * 4, instructions[i] >>> 0, true);
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < headerLen + payloadLen; i += 1) {
    hash ^= buf[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  view.setUint32(headerLen + payloadLen, hash >>> 0, true);
  return buf;
}

export function decodeBinaryProgramMBIN2(bytes: Uint8Array): { ok: boolean; instructions: Uint32Array; reason: string } {
  if (bytes.length < 11) return { ok: false, instructions: new Uint32Array(0), reason: 'Binary too short' };
  if (bytes[0] !== 0x4d || bytes[1] !== 0x42 || bytes[2] !== 0x49 || bytes[3] !== 0x4e || bytes[4] !== 0x32) {
    return { ok: false, instructions: new Uint32Array(0), reason: 'Invalid MBIN2 magic header' };
  }
  const count = (bytes[5] << 8) | bytes[6];
  if (count > MAX_PROGRAM_WORDS || bytes.length !== 7 + count * 4 + 4) {
    return { ok: false, instructions: new Uint32Array(0), reason: 'Corrupted length header' };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let hash = 0x811c9dc5;
  for (let i = 0; i < 7 + count * 4; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const expected = view.getUint32(7 + count * 4, true);
  if ((hash >>> 0) !== expected) {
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
      binaryBytes: encodeBinaryProgramMBIN2(empty),
      disassembly: [],
      labels: {},
      errors: [`Source exceeds ${MAX_SOURCE_CHARS}-char safety limit`],
    };
  }
  const rawLines = source.split(/\r?\n/);
  const errors: string[] = [];
  const labels: Record<string, number> = {};
  const stripped: { lineNo: number; text: string }[] = [];

  rawLines.forEach((raw, idx) => {
    const trimmedRaw = raw.trim();
    if (!trimmedRaw || trimmedRaw.startsWith('#')) return;
    const noComment = trimmedRaw.split(/;|\/\//)[0].trim();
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

  if (stripped.length > MAX_PROGRAM_WORDS) {
    errors.push(`Program exceeds ${MAX_PROGRAM_WORDS}-instruction cap (${stripped.length})`);
  }

  const words: number[] = [];
  const disassembly: string[] = [];

  for (let pc = 0; pc < stripped.length && pc < MAX_PROGRAM_WORDS; pc += 1) {
    const { lineNo, text } = stripped[pc];
    const tokens = text.split(/[\s,]+/).filter(Boolean);
    const opStr = (tokens[0] ?? '').toUpperCase();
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
        if (r < 0 || slot < 0 || slot > 255) {
          errors.push(`Line ${lineNo}: ${opStr} expects R0..R15, M0..M63`);
          word = 0;
          break;
        }
        word = ((op << 24) | (r << 16) | (slot & 0xff)) >>> 0;
        break;
      }
      case 'JMP': {
        const targetTok = tokens[1];
        const target = targetTok && targetTok in labels ? labels[targetTok] : parseImmToken(targetTok);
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
        const target = targetTok && targetTok in labels ? labels[targetTok] : parseImmToken(targetTok);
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

  const instructions = new Uint32Array(words);
  const binaryBytes = encodeBinaryProgramMBIN2(instructions);
  return { instructions, binaryBytes, disassembly, labels, errors };
}

export function verifyAssemblyBytecode(instructions: Uint32Array): BytecodeVerificationResult {
  const errors: string[] = [];
  if (instructions.length === 0) errors.push('Empty instruction stream');
  if (instructions.length > MAX_PROGRAM_WORDS) {
    errors.push(`Program exceeds ${MAX_PROGRAM_WORDS}-instruction cap`);
  }
  let hasHalt = false;
  for (let pc = 0; pc < instructions.length; pc += 1) {
    const word = instructions[pc] >>> 0;
    const op = (word >>> 24) & 0xff;
    const a = (word >>> 16) & 0xff;
    const b = (word >>> 8) & 0xff;
    const c = word & 0xff;
    const imm16 = word & 0xffff;

    if (!VALID_ASM_OPCODES.has(op)) {
      errors.push(`PC ${pc}: illegal opcode 0x${op.toString(16)}`);
      continue;
    }
    if (op === AsmOpcodes.HALT) hasHalt = true;

    if (op === AsmOpcodes.LOADM || op === AsmOpcodes.STOREM) {
      if (a >= REGISTER_COUNT) errors.push(`PC ${pc}: register R${a} out of range`);
      if (c >= SANDBOX_MEM_WORDS) errors.push(`PC ${pc}: RAM slot M${c} out of sandbox bounds (0..63)`);
    } else if (op === AsmOpcodes.JMP || op === AsmOpcodes.JNZ || op === AsmOpcodes.JZ) {
      if (op !== AsmOpcodes.JMP && a >= REGISTER_COUNT) errors.push(`PC ${pc}: register R${a} out of range`);
      if (imm16 >= instructions.length) errors.push(`PC ${pc}: branch target ${imm16} out of bounds`);
    } else if (op === AsmOpcodes.ADD || op === AsmOpcodes.SUB || op === AsmOpcodes.MULQ || op === AsmOpcodes.SPAWN3D) {
      if (a >= REGISTER_COUNT || b >= REGISTER_COUNT || c >= REGISTER_COUNT) {
        errors.push(`PC ${pc}: register operand out of range`);
      }
    } else if (op !== AsmOpcodes.NOP && op !== AsmOpcodes.HALT) {
      if (a >= REGISTER_COUNT) errors.push(`PC ${pc}: register R${a} out of range`);
    }
  }
  if (!hasHalt) errors.push('Missing terminal HALT instruction');
  return {
    valid: errors.length === 0,
    hasTerminalEnd: hasHalt,
    instructionCount: instructions.length,
    errors,
  };
}

export function runRegisterVm(instructions: Uint32Array, maxSteps = 512): RegisterVmResult {
  const regs = new Int32Array(REGISTER_COUNT);
  const mem = new Int32Array(SANDBOX_MEM_WORDS);
  const verification = verifyAssemblyBytecode(instructions);
  const binaryChecksum = computeChecksum(
    Array.from(instructions, (w) => w.toString(16).padStart(8, '0')).join(':')
  );

  if (!verification.valid && verification.errors.some((e) => !e.includes('Missing terminal HALT'))) {
    return {
      halted: false,
      verified: false,
      trap: 'VERIFIER_BLOCKED',
      steps: 0,
      gasRemaining: maxSteps,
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
  const spawned3d: { x: number; y: number; z: number }[] = [];
  const log: string[] = [];

  while (pc < instructions.length && steps < maxSteps) {
    const word = instructions[pc] >>> 0;
    const op = (word >>> 24) & 0xff;
    const a = (word >>> 16) & 0xff;
    const b = (word >>> 8) & 0xff;
    const c = word & 0xff;
    const imm16 = (word & 0xffff) << 16 >> 16;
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
        regs[a] = regs[b];
        break;
      case AsmOpcodes.ADD:
        regs[a] = (regs[b] + regs[c]) | 0;
        break;
      case AsmOpcodes.SUB:
        regs[a] = (regs[b] - regs[c]) | 0;
        break;
      case AsmOpcodes.MULQ:
        regs[a] = Math.imul(regs[b], regs[c]) >> 8;
        break;
      case AsmOpcodes.SINQ:
        regs[a] = SIN_Q8_LUT[((regs[b] % 64) + 64) % 64];
        break;
      case AsmOpcodes.LOADM:
        if (c >= SANDBOX_MEM_WORDS) {
          trap = 'TRAP_MEM_OOB';
          pc = instructions.length;
        } else {
          regs[a] = mem[c];
        }
        break;
      case AsmOpcodes.STOREM:
        if (c >= SANDBOX_MEM_WORDS) {
          trap = 'TRAP_MEM_OOB';
          pc = instructions.length;
        } else {
          mem[c] = regs[a];
        }
        break;
      case AsmOpcodes.JMP:
        if (target >= instructions.length) {
          trap = 'TRAP_BAD_JUMP';
          pc = instructions.length;
        } else {
          pc = target;
        }
        break;
      case AsmOpcodes.JNZ:
        if (regs[a] !== 0) {
          if (target >= instructions.length) {
            trap = 'TRAP_BAD_JUMP';
            pc = instructions.length;
          } else {
            pc = target;
          }
        }
        break;
      case AsmOpcodes.JZ:
        if (regs[a] === 0) {
          if (target >= instructions.length) {
            trap = 'TRAP_BAD_JUMP';
            pc = instructions.length;
          } else {
            pc = target;
          }
        }
        break;
      case AsmOpcodes.SPAWN3D:
        if (spawned3d.length < 32) {
          spawned3d.push({ x: regs[a], y: regs[b], z: regs[c] });
        }
        log.push(`SPAWN3D (${regs[a]}, ${regs[b]}, ${regs[c]})`);
        break;
      case AsmOpcodes.ROTY:
        yawDeg = ((regs[b] * 360) >> 6) % 360;
        regs[a] = yawDeg;
        log.push(`ROTY yaw=${yawDeg}°`);
        break;
      case AsmOpcodes.EMIT:
        log.push(`EMIT R${a}=${regs[a]}`);
        break;
      case AsmOpcodes.HALT:
        halted = true;
        pc = instructions.length;
        break;
      default:
        trap = 'TRAP_ILLEGAL_OP';
        pc = instructions.length;
        break;
    }
  }

  if (!halted && trap === 'OK' && steps >= maxSteps) {
    trap = 'GAS_LIMIT';
    log.push(`[GAS GUARD] Halted cleanly at ${maxSteps} step budget`);
  }

  const memoryNonZero: { slot: number; value: number }[] = [];
  for (let i = 0; i < SANDBOX_MEM_WORDS; i += 1) {
    if (mem[i] !== 0) memoryNonZero.push({ slot: i, value: mem[i] });
  }

  return {
    halted,
    verified: verification.valid,
    trap,
    steps,
    gasRemaining: Math.max(0, maxSteps - steps),
    registers: Array.from(regs),
    memoryNonZero,
    spawned3d,
    yawDeg,
    log,
    binaryChecksum,
  };
}

export interface SeedWorldTile {
  x: number;
  y: number;
  kind: string;
}

export interface SeedWorldResult {
  seed: number;
  biome: string;
  difficulty: number;
  tiles: SeedWorldTile[];
}

export interface RlePackResult {
  header: string;
  originalBytes: number;
  packedBytes: number;
  ratioPct: number;
  bytes: Uint8Array;
}

export function compileBytecode(source: string): CompiledBytecode {
  if (typeof source !== 'string' || source.length > MAX_SOURCE_CHARS) {
    return {
      instructions: [],
      errors: [`Bytecode source exceeds ${MAX_SOURCE_CHARS}-char safety limit`],
    };
  }
  const lines = source
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));
  const words: number[] = [];
  const errors: string[] = [];

  if (lines.length > MAX_PROGRAM_WORDS) {
    errors.push(`Program exceeds ${MAX_PROGRAM_WORDS}-instruction sandbox cap (${lines.length})`);
  }

  lines.slice(0, MAX_PROGRAM_WORDS).forEach((line, idx) => {
    const parts = line.split(/\s+/);
    const opName = parts[0].toUpperCase();
    const arg = parts[1] !== undefined ? parseInt(parts[1], 10) : 0;
    if (Number.isNaN(arg) || arg < 0 || arg > 0x0fff) {
      errors.push(`Line ${idx + 1}: operand ${parts[1] ?? ''} out of 12-bit range (0..4095)`);
      return;
    }
    let opCode: number;
    switch (opName) {
      case 'NOP': opCode = BytecodeOpcodes.NOP; break;
      case 'SET': opCode = BytecodeOpcodes.SET; break;
      case 'ADD': opCode = BytecodeOpcodes.ADD; break;
      case 'SUB': opCode = BytecodeOpcodes.SUB; break;
      case 'SAY': opCode = BytecodeOpcodes.SAY; break;
      case 'SPAWN': opCode = BytecodeOpcodes.SPAWN; break;
      case 'END':
      case 'HALT':
        opCode = BytecodeOpcodes.END;
        break;
      default:
        errors.push(`Line ${idx + 1}: unknown opcode ${opName}`);
        return;
    }
    words.push(((opCode & 0xf) << 12) | (arg & 0x0fff));
  });

  return { instructions: words, errors };
}

export function runBytecodeVm(instructions: number[], maxSteps = 256): BytecodeVmResult {
  const regs = new Array<number>(16).fill(0);
  const log: string[] = [];
  const verification = verifyBytecode(instructions);
  if (instructions.length === 0 || verification.errors.some((e) => e.includes('illegal') || e.includes('exceeds') || e.includes('invalid'))) {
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
    const word = instructions[pc++];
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
        regs[0] += arg;
        break;
      case BytecodeOpcodes.SUB:
        regs[0] -= arg;
        break;
      case BytecodeOpcodes.SAY:
        regs[1] = arg;
        log.push(`SAY #${arg} (R0=${regs[0]})`);
        break;
      case BytecodeOpcodes.SPAWN:
        regs[2] += arg;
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

export function createSeedRng(seed: number): () => number {
  let state = (seed | 0) === 0 ? 0x6d2b79f5 : seed | 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function generateSeedWorld(seed: number): SeedWorldResult {
  const rng = createSeedRng(seed);
  const biomes = ['Desa Fajar', 'Jembatan Badai', 'Menara Kala'];
  const biome = biomes[Math.min(2, Math.floor(rng() * biomes.length))];
  const difficulty = 1 + Math.floor(rng() * 5);
  const tiles: SeedWorldTile[] = [];
  for (let i = 0; i < 12; i += 1) {
    const kind =
      i === 0 ? 'spawn' :
      i === 11 ? 'gate' :
      rng() < 0.28 ? 'shard' :
      rng() < 0.55 ? 'enemy' : 'platform';
    tiles.push({ x: i * 64, y: 180 + Math.floor(rng() * 90), kind });
  }
  return { seed, biome, difficulty, tiles };
}

export function computeChecksum(text: string): string {
  let hash = 0x811c9dc5;
  const bytes = new TextEncoder().encode(text);
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function packRleBytes(input: string): RlePackResult {
  const raw = new TextEncoder().encode(input);
  const out: number[] = [0x4d, 0x50, 0x41, 0x4b, 0x37]; // 'MPAK7'
  let i = 0;
  while (i < raw.length) {
    const b = raw[i];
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
  // Pass 1: validate exact unpacked length and enforce MAX_RLE_OUTPUT_BYTES anti-OOM bound
  let totalBytes = 0;
  for (let i = 5; i + 1 < packed.length; i += 2) {
    totalBytes += packed[i] & 0xff;
    if (totalBytes > MAX_RLE_OUTPUT_BYTES) return '';
  }
  const out = new Uint8Array(totalBytes);
  let pos = 0;
  for (let i = 5; i + 1 < packed.length; i += 2) {
    const count = packed[i] & 0xff;
    const value = packed[i + 1];
    out.fill(value, pos, pos + count);
    pos += count;
  }
  return new TextDecoder().decode(out);
}

export function runMungilApiSummary(command: string): string {
  const trimmed = command.trim();
  if (trimmed.startsWith('E.create')) return `Spawned entity via ${trimmed}`;
  if (trimmed.startsWith('E.move')) return `Displaced actor via ${trimmed}`;
  if (trimmed.startsWith('E.on')) return `Bound No-Code event rule via ${trimmed}`;
  if (trimmed.startsWith('E.playSound')) return `Triggered AudioPool16 SFX via ${trimmed}`;
  if (trimmed.startsWith('E.setMode')) return `Switched render pipeline via ${trimmed}`;
  if (trimmed.startsWith('E.setPhysics')) return `Applied physics profile via ${trimmed}`;
  if (trimmed.startsWith('E.cameraShake')) return `Queued camera impulse via ${trimmed}`;
  return `Executed MungilE command: ${trimmed}`;
}
