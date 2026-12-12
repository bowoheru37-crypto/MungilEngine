/**
 * Prepared register VM with immutable verified instructions and preallocated runtime buffers.
 * Construction/verification happen before gameplay; the execution loop returns only a numeric status.
 * This complements the canonical SoAWorld and runRegisterVm APIs rather than duplicating ECS storage.
 */
import { AsmOpcodes, ASM_MAX_PROGRAM_WORDS, ASM_REGISTER_COUNT, ASM_SANDBOX_MEM_WORDS, verifyAssemblyBytecode } from '../bytecode';

export const PREPARED_VM_MAX_SPAWNED = 32;

const ZERO_GC_SIN_Q8_LUT = new Int16Array(64);
for (let i = 0; i < ZERO_GC_SIN_Q8_LUT.length; i += 1) {
  ZERO_GC_SIN_Q8_LUT[i] = Math.round(Math.sin((i / 64) * Math.PI * 2) * 256);
}

export interface PreparedRegisterProgram {
  /** Number of verified instructions. Executable words remain private to this module. */
  readonly instructionCount: number;
}

/**
 * Keep verified instructions outside the public object: TypeScript readonly does
 * not make TypedArray elements immutable at runtime. A WeakMap prevents callers
 * from mutating executable code after verification and releases snapshots with
 * their prepared-program handles.
 */
const preparedInstructionSnapshots = new WeakMap<PreparedRegisterProgram, Uint32Array>();

/** Verify and snapshot once at load time; later caller mutation cannot alter executable code. */
export function prepareRegisterProgram(source: Uint32Array): PreparedRegisterProgram | null {
  if (!(source instanceof Uint32Array) || source.length === 0 || source.length > ASM_MAX_PROGRAM_WORDS) return null;
  const snapshot = new Uint32Array(source);
  if (!verifyAssemblyBytecode(snapshot).valid) return null;
  const prepared = Object.freeze({ instructionCount: snapshot.length });
  preparedInstructionSnapshots.set(prepared, snapshot);
  return prepared;
}

export class RegisterVmBuffers {
  readonly registers = new Int32Array(ASM_REGISTER_COUNT);
  readonly memory = new Int32Array(ASM_SANDBOX_MEM_WORDS);
  readonly spawnedX = new Float32Array(PREPARED_VM_MAX_SPAWNED);
  readonly spawnedY = new Float32Array(PREPARED_VM_MAX_SPAWNED);
  readonly spawnedZ = new Float32Array(PREPARED_VM_MAX_SPAWNED);
  steps = 0;
  spawnCount = 0;
  yawDeg = 0;
  status = 0;
}

/** Numeric VM status codes: 0 halted, 1 gas limit, 2 invalid input/program, 3 runtime trap. */
export const VM_STATUS_HALTED = 0;
export const VM_STATUS_GAS_LIMIT = 1;
export const VM_STATUS_INVALID = 2;
export const VM_STATUS_TRAP = 3;

/**
 * Executes a previously verified immutable snapshot. Returns a numeric status code.
 * No object/string/array creation occurs in this function or its instruction loop.
 */
export function executePreparedRegisterProgram(
  program: PreparedRegisterProgram,
  buffers: RegisterVmBuffers,
  maxSteps = 512
): number {
  if (!(buffers instanceof RegisterVmBuffers)) return VM_STATUS_INVALID;
  const instructions = program && preparedInstructionSnapshots.get(program);
  const count = program?.instructionCount ?? 0;
  const budget = Number.isFinite(maxSteps) ? Math.max(1, Math.min(4096, Math.floor(maxSteps))) : 512;
  if (!instructions || count !== instructions.length || count === 0 || count > ASM_MAX_PROGRAM_WORDS) {
    buffers.status = VM_STATUS_INVALID; return buffers.status;
  }
  const regs = buffers.registers; const mem = buffers.memory;
  regs.fill(0); mem.fill(0);
  buffers.steps = 0; buffers.spawnCount = 0; buffers.yawDeg = 0;
  let pc = 0; let halted = false; let trap = false; let steps = 0;
  while (pc < count && steps < budget) {
    const word: number = (instructions[pc] as number) >>> 0;
    const op = word >>> 24; const a = (word >>> 16) & 0xff;
    const b = (word >>> 8) & 0xff; const c = word & 0xff;
    const imm16 = (word << 16) >> 16; const target = word & 0xffff;
    pc += 1; steps += 1;
    switch (op) {
      case AsmOpcodes.NOP: break;
      case AsmOpcodes.LOADI: regs[a] = imm16; break;
      case AsmOpcodes.MOV: regs[a] = regs[b]!; break;
      case AsmOpcodes.ADD: regs[a] = (regs[b]! + regs[c]!) | 0; break;
      case AsmOpcodes.SUB: regs[a] = (regs[b]! - regs[c]!) | 0; break;
      case AsmOpcodes.MULQ: regs[a] = Math.imul(regs[b]!, regs[c]!) >> 8; break;
      case AsmOpcodes.SINQ: {
        const phase = ((regs[b]! % 64) + 64) % 64;
        regs[a] = ZERO_GC_SIN_Q8_LUT[phase]!;
        break;
      }
      case AsmOpcodes.LOADM:
        if (c >= ASM_SANDBOX_MEM_WORDS) { trap = true; pc = count; }
        else regs[a] = mem[c]!;
        break;
      case AsmOpcodes.STOREM:
        if (c >= ASM_SANDBOX_MEM_WORDS) { trap = true; pc = count; }
        else mem[c] = regs[a]!;
        break;
      case AsmOpcodes.JMP:
        if (target >= count) { trap = true; pc = count; } else pc = target;
        break;
      case AsmOpcodes.JNZ:
        if (regs[a] !== 0) { if (target >= count) { trap = true; pc = count; } else pc = target; }
        break;
      case AsmOpcodes.JZ:
        if (regs[a] === 0) { if (target >= count) { trap = true; pc = count; } else pc = target; }
        break;
      case AsmOpcodes.SPAWN3D:
        if (buffers.spawnCount < PREPARED_VM_MAX_SPAWNED) {
          const index = buffers.spawnCount++;
          buffers.spawnedX[index] = regs[a]!;
          buffers.spawnedY[index] = regs[b]!;
          buffers.spawnedZ[index] = regs[c]!;
        }
        break;
      case AsmOpcodes.ROTY:
        buffers.yawDeg = (Math.imul(regs[b]!, 360) >> 6) % 360;
        regs[a] = buffers.yawDeg;
        break;
      case AsmOpcodes.EMIT: break;
      case AsmOpcodes.HALT: halted = true; pc = count; break;
      default: trap = true; pc = count; break;
    }
  }
  buffers.steps = steps;
  buffers.status = trap ? VM_STATUS_TRAP : halted ? VM_STATUS_HALTED : VM_STATUS_GAS_LIMIT;
  return buffers.status;
}
