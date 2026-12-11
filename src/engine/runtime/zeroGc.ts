/**
 * Fixed-capacity, allocation-free runtime storage for low-entry Android devices.
 *
 * Allocate worlds, VM scratch and prepared programs during scene/program loading.
 * The methods in the frame/VM hot paths use only preallocated typed arrays and
 * scalar locals. No per-entity objects, iterator helpers, result objects or logs.
 *
 * This is allocation-free after construction, not a claim that the JS engine or
 * host/browser performs literally zero garbage collection.
 */
import { AsmOpcodes, ASM_MAX_PROGRAM_WORDS, ASM_REGISTER_COUNT, ASM_SANDBOX_MEM_WORDS, verifyAssemblyBytecode } from '../bytecode';

export const ZERO_GC_ECS_MAX_CAPACITY = 16_384;
export const ZERO_GC_VM_MAX_SPAWNED = 32;

export class SoAWorld {
  readonly capacity: number;
  readonly active: Uint8Array;
  readonly generation: Uint32Array;
  readonly componentMask: Uint32Array;
  readonly position: Float32Array;
  readonly rotation: Float32Array;
  readonly scale: Float32Array;
  readonly velocity: Float32Array;
  readonly flags: Uint32Array;
  readonly activeSlots: Int32Array;
  private readonly freeSlots: Int32Array;
  private readonly denseIndex: Int32Array;
  private freeTop: number;
  private denseCount = 0;
  private disposed = false;

  constructor(capacity = 1024) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > ZERO_GC_ECS_MAX_CAPACITY) {
      throw new RangeError(`ECS capacity must be between 1 and ${ZERO_GC_ECS_MAX_CAPACITY}`);
    }
    this.capacity = capacity;
    this.active = new Uint8Array(capacity);
    this.generation = new Uint32Array(capacity);
    this.componentMask = new Uint32Array(capacity);
    this.position = new Float32Array(capacity * 3);
    this.rotation = new Float32Array(capacity * 4);
    this.scale = new Float32Array(capacity * 3);
    this.velocity = new Float32Array(capacity * 3);
    this.flags = new Uint32Array(capacity);
    this.activeSlots = new Int32Array(capacity);
    this.freeSlots = new Int32Array(capacity);
    this.denseIndex = new Int32Array(capacity);
    for (let i = 0; i < capacity; i += 1) {
      this.freeSlots[i] = capacity - 1 - i;
      this.scale[i * 3] = 1;
      this.scale[i * 3 + 1] = 1;
      this.scale[i * 3 + 2] = 1;
      this.rotation[i * 4 + 3] = 1;
      this.denseIndex[i] = -1;
    }
    this.freeTop = capacity;
  }

  get activeCount(): number { return this.denseCount; }
  get availableCount(): number { return this.freeTop; }

  /** Returns a slot, or -1 when full/disposed. No handle object is allocated. */
  createEntity(): number {
    if (this.disposed || this.freeTop === 0) return -1;
    const slot = this.freeSlots[--this.freeTop]!;
    this.active[slot] = 1;
    this.componentMask[slot] = 0;
    this.flags[slot] = 0;
    const p = slot * 3;
    this.position[p] = 0; this.position[p + 1] = 0; this.position[p + 2] = 0;
    this.velocity[p] = 0; this.velocity[p + 1] = 0; this.velocity[p + 2] = 0;
    this.scale[p] = 1; this.scale[p + 1] = 1; this.scale[p + 2] = 1;
    const q = slot * 4;
    this.rotation[q] = 0; this.rotation[q + 1] = 0; this.rotation[q + 2] = 0; this.rotation[q + 3] = 1;
    this.denseIndex[slot] = this.denseCount;
    this.activeSlots[this.denseCount++] = slot;
    this.generation[slot] = (this.generation[slot]! + 1) >>> 0 || 1;
    return slot;
  }

  isAlive(slot: number, generation: number): boolean {
    return !this.disposed && Number.isInteger(slot) && slot >= 0 && slot < this.capacity &&
      Number.isInteger(generation) && this.active[slot] === 1 && this.generation[slot] === generation;
  }

  generationOf(slot: number): number {
    return !this.disposed && Number.isInteger(slot) && slot >= 0 && slot < this.capacity && this.active[slot] === 1 ? this.generation[slot]! : 0;
  }

  destroyEntity(slot: number, generation: number): boolean {
    if (!this.isAlive(slot, generation)) return false;
    const dense = this.denseIndex[slot]!;
    const lastIndex = --this.denseCount;
    const moved = this.activeSlots[lastIndex]!;
    if (dense !== lastIndex) {
      this.activeSlots[dense] = moved;
      this.denseIndex[moved] = dense;
    }
    this.denseIndex[slot] = -1;
    this.active[slot] = 0;
    this.componentMask[slot] = 0;
    this.flags[slot] = 0;
    this.freeSlots[this.freeTop++] = slot;
    return true;
  }

  /** Writes a complete TRS tuple atomically after validating all values. */
  setTransform(slot: number, generation: number, px: number, py: number, pz: number,
    qx: number, qy: number, qz: number, qw: number,
    sx: number, sy: number, sz: number): boolean {
    if (!this.isAlive(slot, generation) || !Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) ||
      !Number.isFinite(qx) || !Number.isFinite(qy) || !Number.isFinite(qz) || !Number.isFinite(qw) ||
      !Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)) return false;
    const p = slot * 3; const q = slot * 4;
    this.position[p] = px; this.position[p + 1] = py; this.position[p + 2] = pz;
    this.rotation[q] = qx; this.rotation[q + 1] = qy; this.rotation[q + 2] = qz; this.rotation[q + 3] = qw;
    this.scale[p] = sx; this.scale[p + 1] = sy; this.scale[p + 2] = sz;
    this.componentMask[slot] = this.componentMask[slot]! | 1;
    return true;
  }

  setVelocity(slot: number, generation: number, vx: number, vy: number, vz: number): boolean {
    if (!this.isAlive(slot, generation) || !Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)) return false;
    const p = slot * 3;
    this.velocity[p] = vx; this.velocity[p + 1] = vy; this.velocity[p + 2] = vz;
    this.componentMask[slot] = this.componentMask[slot]! | 2;
    return true;
  }

  /** Fixed-step integration over dense active slots; no callbacks or temporary arrays. */
  integratePositions(dtSec: number): number {
    if (this.disposed || !Number.isFinite(dtSec) || dtSec < 0 || dtSec > 0.1) return -1;
    for (let i = 0; i < this.denseCount; i += 1) {
      const slot = this.activeSlots[i]!;
      if ((this.componentMask[slot]! & 3) !== 3) continue;
      const p = slot * 3;
      this.position[p] = this.position[p]! + this.velocity[p]! * dtSec;
      this.position[p + 1] = this.position[p + 1]! + this.velocity[p + 1]! * dtSec;
      this.position[p + 2] = this.position[p + 2]! + this.velocity[p + 2]! * dtSec;
    }
    return this.denseCount;
  }

  /** Iteration is index-based so callers do not allocate iterators/closures per frame. */
  slotAtDenseIndex(index: number): number {
    return Number.isInteger(index) && index >= 0 && index < this.denseCount ? this.activeSlots[index]! : -1;
  }

  reset(): void {
    if (this.disposed) return;
    this.active.fill(0); this.componentMask.fill(0); this.flags.fill(0); this.denseIndex.fill(-1);
    for (let i = 0; i < this.capacity; i += 1) this.freeSlots[i] = this.capacity - 1 - i;
    this.freeTop = this.capacity;
    this.denseCount = 0;
  }

  dispose(): void {
    this.reset();
    this.disposed = true;
  }
}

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
  readonly spawnedX = new Float32Array(ZERO_GC_VM_MAX_SPAWNED);
  readonly spawnedY = new Float32Array(ZERO_GC_VM_MAX_SPAWNED);
  readonly spawnedZ = new Float32Array(ZERO_GC_VM_MAX_SPAWNED);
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
        if (buffers.spawnCount < ZERO_GC_VM_MAX_SPAWNED) {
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
