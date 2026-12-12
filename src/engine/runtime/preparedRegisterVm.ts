/**
 * Prepared register VM with immutable verified instructions and preallocated runtime buffers.
 * Construction/verification happen before gameplay; the execution loop returns only a numeric status.
 * This complements the canonical SoAWorld and runRegisterVm APIs rather than duplicating ECS storage.
 */
import { AsmOpcodes, ASM_MAX_PROGRAM_WORDS, ASM_REGISTER_COUNT, ASM_SANDBOX_MEM_WORDS, verifyAssemblyBytecode } from '../bytecode';
import type { SoAWorld } from './soaWorld';

export const PREPARED_VM_MAX_SPAWNED = 32;
export const PREPARED_VM_MAX_EMITTED = 16;
export const PREPARED_VM_ECO_POOL_SLOTS = 16;
export const PREPARED_VM_DEFAULT_POOL_SLOTS = 32;
export const PREPARED_VM_POOL_MAX_SLOTS = 512;

export type VmMemoryPressure = 'normal' | 'moderate' | 'critical';

const VM_POOL_INT_STRIDE = ASM_REGISTER_COUNT + ASM_SANDBOX_MEM_WORDS + PREPARED_VM_MAX_EMITTED;
const VM_POOL_MEM_OFFSET = ASM_REGISTER_COUNT;
const VM_POOL_EMIT_OFFSET = ASM_REGISTER_COUNT + ASM_SANDBOX_MEM_WORDS;
const MAX_REGISTERED_PROGRAMS = 256;

const ZERO_GC_SIN_Q8_LUT = new Int16Array(64);
for (let i = 0; i < ZERO_GC_SIN_Q8_LUT.length; i += 1) {
  ZERO_GC_SIN_Q8_LUT[i] = Math.round(Math.sin((i / 64) * Math.PI * 2) * 256);
}

export interface PreparedRegisterProgram {
  /** Number of verified instructions. Executable words remain private to this module. */
  readonly instructionCount: number;
}

export interface PreparedVmExecOptions {
  /** Keep sandbox RAM intact between ticks (default false for stateless one-shot parity). */
  preserveMemory?: boolean;
  /** Optional integer inputs seeded into R0..R4 after register reset. */
  seedR0?: number;
  seedR1?: number;
  seedR2?: number;
  seedR3?: number;
  seedR4?: number;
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
  readonly emittedValues = new Int32Array(PREPARED_VM_MAX_EMITTED);
  readonly spawnedX = new Float32Array(PREPARED_VM_MAX_SPAWNED);
  readonly spawnedY = new Float32Array(PREPARED_VM_MAX_SPAWNED);
  readonly spawnedZ = new Float32Array(PREPARED_VM_MAX_SPAWNED);
  steps = 0;
  spawnCount = 0;
  emitCount = 0;
  yawDeg = 0;
  status = 0;
}

/** Numeric VM status codes: 0 halted, 1 gas limit, 2 invalid input/program, 3 runtime trap. */
export const VM_STATUS_HALTED = 0;
export const VM_STATUS_GAS_LIMIT = 1;
export const VM_STATUS_INVALID = 2;
export const VM_STATUS_TRAP = 3;

function runInstructionSlice(
  instructions: Uint32Array,
  count: number,
  budget: number,
  intSlab: Int32Array,
  regBase: number,
  memBase: number,
  emitBase: number,
  spawnX: Float32Array,
  spawnY: Float32Array,
  spawnZ: Float32Array,
  spawnStrideOffset: number,
  metaOut: { steps: number; spawnCount: number; emitCount: number; yawDeg: number; status: number }
): void {
  let pc = 0;
  let halted = false;
  let trap = false;
  let steps = 0;
  let spawnCount = 0;
  let emitCount = 0;
  let yawDeg = 0;

  while (pc < count && steps < budget) {
    const word: number = (instructions[pc] as number) >>> 0;
    const op = word >>> 24;
    const a = (word >>> 16) & 0x0f;
    const b = (word >>> 8) & 0x0f;
    const cRaw = word & 0xff;
    const c = cRaw & 0x0f;
    const imm16 = (word << 16) >> 16;
    const target = word & 0xffff;
    pc += 1;
    steps += 1;
    switch (op) {
      case AsmOpcodes.NOP:
        break;
      case AsmOpcodes.LOADI:
        intSlab[regBase + a] = imm16;
        break;
      case AsmOpcodes.MOV:
        intSlab[regBase + a] = intSlab[regBase + b]!;
        break;
      case AsmOpcodes.ADD:
        intSlab[regBase + a] = (intSlab[regBase + b]! + intSlab[regBase + c]!) | 0;
        break;
      case AsmOpcodes.SUB:
        intSlab[regBase + a] = (intSlab[regBase + b]! - intSlab[regBase + c]!) | 0;
        break;
      case AsmOpcodes.MULQ:
        intSlab[regBase + a] = Math.imul(intSlab[regBase + b]!, intSlab[regBase + c]!) >> 8;
        break;
      case AsmOpcodes.SINQ: {
        const phase = ((intSlab[regBase + b]! % 64) + 64) % 64;
        intSlab[regBase + a] = ZERO_GC_SIN_Q8_LUT[phase]!;
        break;
      }
      case AsmOpcodes.LOADM:
        if (cRaw >= ASM_SANDBOX_MEM_WORDS) {
          trap = true;
          pc = count;
        } else {
          intSlab[regBase + a] = intSlab[memBase + cRaw]!;
        }
        break;
      case AsmOpcodes.STOREM:
        if (cRaw >= ASM_SANDBOX_MEM_WORDS) {
          trap = true;
          pc = count;
        } else {
          intSlab[memBase + cRaw] = intSlab[regBase + a]!;
        }
        break;
      case AsmOpcodes.JMP:
        if (target >= count) {
          trap = true;
          pc = count;
        } else {
          pc = target;
        }
        break;
      case AsmOpcodes.JNZ:
        if (intSlab[regBase + a] !== 0) {
          if (target >= count) {
            trap = true;
            pc = count;
          } else {
            pc = target;
          }
        }
        break;
      case AsmOpcodes.JZ:
        if (intSlab[regBase + a] === 0) {
          if (target >= count) {
            trap = true;
            pc = count;
          } else {
            pc = target;
          }
        }
        break;
      case AsmOpcodes.SPAWN3D:
        if (spawnCount < PREPARED_VM_MAX_SPAWNED) {
          const index = spawnStrideOffset + spawnCount;
          spawnCount += 1;
          spawnX[index] = intSlab[regBase + a]!;
          spawnY[index] = intSlab[regBase + b]!;
          spawnZ[index] = intSlab[regBase + c]!;
        }
        break;
      case AsmOpcodes.ROTY:
        yawDeg = ((Math.imul(intSlab[regBase + b]!, 360) >> 6) % 360) | 0;
        intSlab[regBase + a] = yawDeg;
        break;
      case AsmOpcodes.EMIT:
        if (emitCount < PREPARED_VM_MAX_EMITTED) {
          intSlab[emitBase + emitCount] = intSlab[regBase + a]!;
          emitCount += 1;
        }
        break;
      case AsmOpcodes.HALT:
        halted = true;
        pc = count;
        break;
      default:
        trap = true;
        pc = count;
        break;
    }
  }

  metaOut.steps = steps;
  metaOut.spawnCount = spawnCount;
  metaOut.emitCount = emitCount;
  metaOut.yawDeg = yawDeg;
  metaOut.status = trap ? VM_STATUS_TRAP : halted ? VM_STATUS_HALTED : VM_STATUS_GAS_LIMIT;
}

const SHARED_META_SCRATCH = { steps: 0, spawnCount: 0, emitCount: 0, yawDeg: 0, status: 0 };

/**
 * Executes a previously verified immutable snapshot. Returns a numeric status code.
 * No object/string/array creation occurs in this function or its instruction loop.
 */
export function executePreparedRegisterProgram(
  program: PreparedRegisterProgram,
  buffers: RegisterVmBuffers,
  maxSteps = 512,
  options?: PreparedVmExecOptions
): number {
  if (!(buffers instanceof RegisterVmBuffers)) return VM_STATUS_INVALID;
  const instructions = program && preparedInstructionSnapshots.get(program);
  const count = program?.instructionCount ?? 0;
  const budget = Number.isFinite(maxSteps) ? Math.max(1, Math.min(4096, Math.floor(maxSteps))) : 512;
  if (!instructions || count !== instructions.length || count === 0 || count > ASM_MAX_PROGRAM_WORDS) {
    buffers.status = VM_STATUS_INVALID;
    return buffers.status;
  }
  const regs = buffers.registers;
  const mem = buffers.memory;
  regs.fill(0);
  if (!options?.preserveMemory) {
    mem.fill(0);
  }
  if (options) {
    if (options.seedR0 !== undefined && Number.isFinite(options.seedR0)) regs[0] = options.seedR0 | 0;
    if (options.seedR1 !== undefined && Number.isFinite(options.seedR1)) regs[1] = options.seedR1 | 0;
    if (options.seedR2 !== undefined && Number.isFinite(options.seedR2)) regs[2] = options.seedR2 | 0;
    if (options.seedR3 !== undefined && Number.isFinite(options.seedR3)) regs[3] = options.seedR3 | 0;
    if (options.seedR4 !== undefined && Number.isFinite(options.seedR4)) regs[4] = options.seedR4 | 0;
  }
  buffers.emittedValues.fill(0);
  buffers.steps = 0;
  buffers.spawnCount = 0;
  buffers.emitCount = 0;
  buffers.yawDeg = 0;

  let pc = 0;
  let halted = false;
  let trap = false;
  let steps = 0;
  while (pc < count && steps < budget) {
    const word: number = (instructions[pc] as number) >>> 0;
    const op = word >>> 24;
    const a = (word >>> 16) & 0x0f;
    const b = (word >>> 8) & 0x0f;
    const cRaw = word & 0xff;
    const c = cRaw & 0x0f;
    const imm16 = (word << 16) >> 16;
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
        regs[a] = regs[b]!;
        break;
      case AsmOpcodes.ADD:
        regs[a] = (regs[b]! + regs[c]!) | 0;
        break;
      case AsmOpcodes.SUB:
        regs[a] = (regs[b]! - regs[c]!) | 0;
        break;
      case AsmOpcodes.MULQ:
        regs[a] = Math.imul(regs[b]!, regs[c]!) >> 8;
        break;
      case AsmOpcodes.SINQ: {
        const phase = ((regs[b]! % 64) + 64) % 64;
        regs[a] = ZERO_GC_SIN_Q8_LUT[phase]!;
        break;
      }
      case AsmOpcodes.LOADM:
        if (cRaw >= ASM_SANDBOX_MEM_WORDS) {
          trap = true;
          pc = count;
        } else {
          regs[a] = mem[cRaw]!;
        }
        break;
      case AsmOpcodes.STOREM:
        if (cRaw >= ASM_SANDBOX_MEM_WORDS) {
          trap = true;
          pc = count;
        } else {
          mem[cRaw] = regs[a]!;
        }
        break;
      case AsmOpcodes.JMP:
        if (target >= count) {
          trap = true;
          pc = count;
        } else {
          pc = target;
        }
        break;
      case AsmOpcodes.JNZ:
        if (regs[a] !== 0) {
          if (target >= count) {
            trap = true;
            pc = count;
          } else {
            pc = target;
          }
        }
        break;
      case AsmOpcodes.JZ:
        if (regs[a] === 0) {
          if (target >= count) {
            trap = true;
            pc = count;
          } else {
            pc = target;
          }
        }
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
        buffers.yawDeg = ((Math.imul(regs[b]!, 360) >> 6) % 360) | 0;
        regs[a] = buffers.yawDeg;
        break;
      case AsmOpcodes.EMIT:
        if (buffers.emitCount < PREPARED_VM_MAX_EMITTED) {
          buffers.emittedValues[buffers.emitCount++] = regs[a]!;
        }
        break;
      case AsmOpcodes.HALT:
        halted = true;
        pc = count;
        break;
      default:
        trap = true;
        pc = count;
        break;
    }
  }
  buffers.steps = steps;
  buffers.status = trap ? VM_STATUS_TRAP : halted ? VM_STATUS_HALTED : VM_STATUS_GAS_LIMIT;
  return buffers.status;
}

export interface RegisterVmPoolStats {
  capacity: number;
  effectiveCapacity: number;
  memoryPressure: VmMemoryPressure;
  activeCount: number;
  availableCount: number;
  peakActive: number;
  exhaustedCount: number;
  totalExecutions: number;
  totalGasUsed: number;
  slabByteLength: number;
  disposed: boolean;
}

export interface VmPoolLease {
  slot: number;
  generation: number;
}

/**
 * Contiguous TypedArray slab pool for Prepared Register VM instances.
 * Packs N entity VM contexts into flat slabs (`intSlab` + `spawn*Slab`) so low-RAM Android
 * hardware (e.g., Itel A70) incurs zero per-frame typed-array allocations or GC pauses.
 */
export class RegisterVmBufferPool {
  readonly capacity: number;
  readonly generations: Uint32Array;
  readonly slotSteps: Uint16Array;
  readonly slotSpawnCount: Uint8Array;
  readonly slotEmitCount: Uint8Array;
  readonly slotYawDeg: Int16Array;
  readonly slotStatus: Uint8Array;

  private readonly intSlab: Int32Array;
  private readonly spawnXSlab: Float32Array;
  private readonly spawnYSlab: Float32Array;
  private readonly spawnZSlab: Float32Array;
  private readonly freeSlots: Int32Array;
  private readonly activeFlags: Uint8Array;

  private freeTop: number;
  private _effectiveCapacity: number;
  private _memoryPressure: VmMemoryPressure = 'normal';
  private _activeCount = 0;
  private _peakActive = 0;
  private _exhaustedCount = 0;
  private _totalExecutions = 0;
  private _totalGasUsed = 0;
  private _disposed = false;

  static forDeviceTier(tier: 'eco' | 'mid' | 'hd'): RegisterVmBufferPool {
    const slots = tier === 'eco' ? PREPARED_VM_ECO_POOL_SLOTS : tier === 'mid' ? 64 : 256;
    return new RegisterVmBufferPool(slots);
  }

  constructor(capacity = PREPARED_VM_DEFAULT_POOL_SLOTS) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > PREPARED_VM_POOL_MAX_SLOTS) {
      throw new RangeError(`VM pool capacity must be between 1 and ${PREPARED_VM_POOL_MAX_SLOTS}`);
    }
    this.capacity = capacity;
    this._effectiveCapacity = capacity;
    this.intSlab = new Int32Array(capacity * VM_POOL_INT_STRIDE);
    this.spawnXSlab = new Float32Array(capacity * PREPARED_VM_MAX_SPAWNED);
    this.spawnYSlab = new Float32Array(capacity * PREPARED_VM_MAX_SPAWNED);
    this.spawnZSlab = new Float32Array(capacity * PREPARED_VM_MAX_SPAWNED);
    this.freeSlots = new Int32Array(capacity);
    this.activeFlags = new Uint8Array(capacity);
    this.generations = new Uint32Array(capacity);
    this.slotSteps = new Uint16Array(capacity);
    this.slotSpawnCount = new Uint8Array(capacity);
    this.slotEmitCount = new Uint8Array(capacity);
    this.slotYawDeg = new Int16Array(capacity);
    this.slotStatus = new Uint8Array(capacity);

    for (let i = 0; i < capacity; i += 1) {
      this.freeSlots[i] = capacity - 1 - i;
    }
    this.freeTop = capacity;
  }

  get effectiveCapacity(): number {
    return this._disposed ? 0 : this._effectiveCapacity;
  }
  get memoryPressure(): VmMemoryPressure {
    return this._memoryPressure;
  }
  get activeCount(): number {
    return this._activeCount;
  }
  get availableCount(): number {
    if (this._disposed) return 0;
    return Math.max(0, Math.min(this.freeTop, this._effectiveCapacity - this._activeCount));
  }
  get peakActive(): number {
    return this._peakActive;
  }
  get exhaustedCount(): number {
    return this._exhaustedCount;
  }
  get slabByteLength(): number {
    return this._disposed
      ? 0
      : this.intSlab.byteLength +
          this.spawnXSlab.byteLength +
          this.spawnYSlab.byteLength +
          this.spawnZSlab.byteLength;
  }
  get disposed(): boolean {
    return this._disposed;
  }

  private zeroSlotMemory(slot: number): void {
    const intBase = slot * VM_POOL_INT_STRIDE;
    this.intSlab.fill(0, intBase, intBase + VM_POOL_INT_STRIDE);
    const spawnBase = slot * PREPARED_VM_MAX_SPAWNED;
    this.spawnXSlab.fill(0, spawnBase, spawnBase + PREPARED_VM_MAX_SPAWNED);
    this.spawnYSlab.fill(0, spawnBase, spawnBase + PREPARED_VM_MAX_SPAWNED);
    this.spawnZSlab.fill(0, spawnBase, spawnBase + PREPARED_VM_MAX_SPAWNED);
    this.slotSteps[slot] = 0;
    this.slotSpawnCount[slot] = 0;
    this.slotEmitCount[slot] = 0;
    this.slotYawDeg[slot] = 0;
    this.slotStatus[slot] = VM_STATUS_HALTED;
  }

  /**
   * Adjusts logical lease ceiling under low-memory pressure (`normal` = 100%,
   * `moderate` = 75%, `critical` = 50% rounded up, minimum 1) without resizing slabs.
   */
  setMemoryPressure(pressure: VmMemoryPressure): number {
    if (this._disposed) return 0;
    this._memoryPressure = pressure;
    const ratio = pressure === 'critical' ? 0.5 : pressure === 'moderate' ? 0.75 : 1;
    this._effectiveCapacity = Math.max(1, Math.min(this.capacity, Math.ceil(this.capacity * ratio)));
    return this._effectiveCapacity;
  }

  /** Scrubs all inactive slot slices and applies memory pressure ceiling. */
  trimMemory(pressure: VmMemoryPressure = 'moderate'): number {
    if (this._disposed) return 0;
    this.setMemoryPressure(pressure);
    let scrubbed = 0;
    for (let slot = 0; slot < this.capacity; slot += 1) {
      if (this.activeFlags[slot] === 0) {
        this.zeroSlotMemory(slot);
        scrubbed += 1;
      }
    }
    return scrubbed;
  }

  /** Clears a live slot's RAM, registers, emitted values, and spawns without changing generation. */
  clearSlotState(slot: number, generation: number): boolean {
    if (!this.isSlotActive(slot, generation)) return false;
    this.zeroSlotMemory(slot);
    return true;
  }

  /** Leases a pooled VM slot, or returns -1 when capacity/pressure cap is exhausted or disposed. */
  acquireSlot(): number {
    if (this._disposed || this.freeTop === 0 || this._activeCount >= this._effectiveCapacity) {
      if (!this._disposed) this._exhaustedCount += 1;
      return -1;
    }
    const slot = this.freeSlots[--this.freeTop]!;
    this.activeFlags[slot] = 1;
    this.generations[slot] = (this.generations[slot]! + 1) >>> 0 || 1;
    this._activeCount += 1;
    if (this._activeCount > this._peakActive) {
      this._peakActive = this._activeCount;
    }

    this.zeroSlotMemory(slot);
    return slot;
  }

  /** Zero-allocation lease helper writing `{ slot, generation }` into caller-owned object. */
  acquireLease(outLease: VmPoolLease): boolean {
    const slot = this.acquireSlot();
    if (slot < 0) return false;
    outLease.slot = slot;
    outLease.generation = this.generations[slot]!;
    return true;
  }

  isSlotActive(slot: number, generation: number): boolean {
    return (
      !this._disposed &&
      Number.isInteger(slot) &&
      slot >= 0 &&
      slot < this.capacity &&
      Number.isInteger(generation) &&
      this.activeFlags[slot] === 1 &&
      this.generations[slot] === generation
    );
  }

  generationOf(slot: number): number {
    return !this._disposed &&
      Number.isInteger(slot) &&
      slot >= 0 &&
      slot < this.capacity &&
      this.activeFlags[slot] === 1
      ? this.generations[slot]!
      : 0;
  }

  releaseSlot(slot: number, generation: number): boolean {
    if (!this.isSlotActive(slot, generation)) return false;
    this.activeFlags[slot] = 0;
    this.zeroSlotMemory(slot);
    this._activeCount = Math.max(0, this._activeCount - 1);
    this.freeSlots[this.freeTop++] = slot;
    return true;
  }

  /**
   * Executes a prepared program inside an active pooled slot with zero heap allocations.
   */
  executeSlot(
    program: PreparedRegisterProgram,
    slot: number,
    generation: number,
    maxSteps = 512,
    options?: PreparedVmExecOptions
  ): number {
    if (!this.isSlotActive(slot, generation)) return VM_STATUS_INVALID;
    const instructions = program && preparedInstructionSnapshots.get(program);
    const count = program?.instructionCount ?? 0;
    const budget = Number.isFinite(maxSteps) ? Math.max(1, Math.min(4096, Math.floor(maxSteps))) : 512;
    if (!instructions || count !== instructions.length || count === 0 || count > ASM_MAX_PROGRAM_WORDS) {
      this.slotStatus[slot] = VM_STATUS_INVALID;
      return VM_STATUS_INVALID;
    }

    const intBase = slot * VM_POOL_INT_STRIDE;
    const memBase = intBase + VM_POOL_MEM_OFFSET;
    const emitBase = intBase + VM_POOL_EMIT_OFFSET;

    this.intSlab.fill(0, intBase, intBase + ASM_REGISTER_COUNT);
    if (!options?.preserveMemory) {
      this.intSlab.fill(0, memBase, memBase + ASM_SANDBOX_MEM_WORDS);
    }
    this.intSlab.fill(0, emitBase, emitBase + PREPARED_VM_MAX_EMITTED);

    if (options) {
      if (options.seedR0 !== undefined && Number.isFinite(options.seedR0)) this.intSlab[intBase] = options.seedR0 | 0;
      if (options.seedR1 !== undefined && Number.isFinite(options.seedR1)) this.intSlab[intBase + 1] = options.seedR1 | 0;
      if (options.seedR2 !== undefined && Number.isFinite(options.seedR2)) this.intSlab[intBase + 2] = options.seedR2 | 0;
      if (options.seedR3 !== undefined && Number.isFinite(options.seedR3)) this.intSlab[intBase + 3] = options.seedR3 | 0;
      if (options.seedR4 !== undefined && Number.isFinite(options.seedR4)) this.intSlab[intBase + 4] = options.seedR4 | 0;
    }

    const spawnStrideOffset = slot * PREPARED_VM_MAX_SPAWNED;
    runInstructionSlice(
      instructions,
      count,
      budget,
      this.intSlab,
      intBase,
      memBase,
      emitBase,
      this.spawnXSlab,
      this.spawnYSlab,
      this.spawnZSlab,
      spawnStrideOffset,
      SHARED_META_SCRATCH
    );

    this.slotSteps[slot] = SHARED_META_SCRATCH.steps;
    this.slotSpawnCount[slot] = SHARED_META_SCRATCH.spawnCount;
    this.slotEmitCount[slot] = SHARED_META_SCRATCH.emitCount;
    this.slotYawDeg[slot] = SHARED_META_SCRATCH.yawDeg;
    this.slotStatus[slot] = SHARED_META_SCRATCH.status;
    this._totalExecutions += 1;
    this._totalGasUsed += SHARED_META_SCRATCH.steps;
    return SHARED_META_SCRATCH.status;
  }

  readRegister(slot: number, generation: number, regIndex: number): number {
    if (!this.isSlotActive(slot, generation) || regIndex < 0 || regIndex >= ASM_REGISTER_COUNT) return 0;
    return this.intSlab[slot * VM_POOL_INT_STRIDE + regIndex]!;
  }

  readMemory(slot: number, generation: number, addr: number): number {
    if (!this.isSlotActive(slot, generation) || addr < 0 || addr >= ASM_SANDBOX_MEM_WORDS) return 0;
    return this.intSlab[slot * VM_POOL_INT_STRIDE + VM_POOL_MEM_OFFSET + addr]!;
  }

  readEmitted(slot: number, generation: number, index: number): number {
    if (!this.isSlotActive(slot, generation) || index < 0 || index >= this.slotEmitCount[slot]!) return 0;
    return this.intSlab[slot * VM_POOL_INT_STRIDE + VM_POOL_EMIT_OFFSET + index]!;
  }

  readSpawnedInto(
    slot: number,
    generation: number,
    index: number,
    outVec: { x: number; y: number; z: number }
  ): boolean {
    if (!this.isSlotActive(slot, generation) || index < 0 || index >= this.slotSpawnCount[slot]!) return false;
    const idx = slot * PREPARED_VM_MAX_SPAWNED + index;
    outVec.x = this.spawnXSlab[idx]!;
    outVec.y = this.spawnYSlab[idx]!;
    outVec.z = this.spawnZSlab[idx]!;
    return true;
  }

  getStats(out?: RegisterVmPoolStats): RegisterVmPoolStats {
    if (out) {
      out.capacity = this.capacity;
      out.effectiveCapacity = this.effectiveCapacity;
      out.memoryPressure = this._memoryPressure;
      out.activeCount = this._activeCount;
      out.availableCount = this.availableCount;
      out.peakActive = this._peakActive;
      out.exhaustedCount = this._exhaustedCount;
      out.totalExecutions = this._totalExecutions;
      out.totalGasUsed = this._totalGasUsed;
      out.slabByteLength = this.slabByteLength;
      out.disposed = this._disposed;
      return out;
    }
    return {
      capacity: this.capacity,
      effectiveCapacity: this.effectiveCapacity,
      memoryPressure: this._memoryPressure,
      activeCount: this._activeCount,
      availableCount: this.availableCount,
      peakActive: this._peakActive,
      exhaustedCount: this._exhaustedCount,
      totalExecutions: this._totalExecutions,
      totalGasUsed: this._totalGasUsed,
      slabByteLength: this.slabByteLength,
      disposed: this._disposed,
    };
  }

  reset(): void {
    if (this._disposed) return;
    this.intSlab.fill(0);
    this.spawnXSlab.fill(0);
    this.spawnYSlab.fill(0);
    this.spawnZSlab.fill(0);
    this.activeFlags.fill(0);
    this.slotSteps.fill(0);
    this.slotSpawnCount.fill(0);
    this.slotEmitCount.fill(0);
    this.slotYawDeg.fill(0);
    this.slotStatus.fill(VM_STATUS_HALTED);
    for (let i = 0; i < this.capacity; i += 1) {
      this.freeSlots[i] = this.capacity - 1 - i;
    }
    this.freeTop = this.capacity;
    this._activeCount = 0;
  }

  dispose(): void {
    if (this._disposed) return;
    this.reset();
    this.freeTop = 0;
    this._effectiveCapacity = 0;
    this._disposed = true;
  }
}

export type SoAVmWriteBackMode = 'none' | 'velocity_q8' | 'position_q8';

export interface SoAVmExecutorOptions {
  pool?: RegisterVmBufferPool;
  poolCapacity?: number;
}

export interface SoAVmStepOptions {
  maxTickGas?: number;
  defaultEntityGas?: number;
  writeBack?: SoAVmWriteBackMode;
}

export interface SoAVmStepStats {
  boundCount: number;
  executedCount: number;
  deferredCount: number;
  reclaimedCount: number;
  totalGasUsed: number;
  haltedCount: number;
  gasLimitedCount: number;
  trappedCount: number;
}

/**
 * Deterministic, zero-allocation ECS bytecode batch runner binding SoAWorld entity handles
 * to pooled RegisterVmBufferPool slots with generation checks and round-robin frame gas fairness.
 */
export class SoAVmExecutor {
  readonly world: SoAWorld;
  readonly pool: RegisterVmBufferPool;
  private readonly ownsPool: boolean;

  private readonly programs: PreparedRegisterProgram[] = [];
  private readonly programIdsByEntity: Int32Array;
  private readonly entityGens: Uint32Array;
  private readonly vmSlots: Int32Array;
  private readonly vmSlotGens: Uint32Array;
  private readonly perEntityGas: Uint16Array;
  private readonly preserveRamFlags: Uint8Array;
  private readonly lastStatus: Uint8Array;
  private readonly boundEntities: Int32Array;
  private readonly boundDenseIndex: Int32Array;

  private boundCount = 0;
  private roundRobinCursor = 0;
  private disposed = false;

  private readonly execOptionsScratch: PreparedVmExecOptions = {
    preserveMemory: false,
    seedR0: 0,
    seedR1: 0,
    seedR2: 0,
    seedR3: 0,
    seedR4: 0,
  };

  constructor(world: SoAWorld, options: SoAVmExecutorOptions = {}) {
    this.world = world;
    if (options.pool) {
      this.pool = options.pool;
      this.ownsPool = false;
    } else {
      const cap = options.poolCapacity ?? Math.max(16, Math.min(PREPARED_VM_POOL_MAX_SLOTS, world.capacity));
      this.pool = new RegisterVmBufferPool(cap);
      this.ownsPool = true;
    }

    const cap = world.capacity;
    this.programIdsByEntity = new Int32Array(cap).fill(-1);
    this.entityGens = new Uint32Array(cap);
    this.vmSlots = new Int32Array(cap).fill(-1);
    this.vmSlotGens = new Uint32Array(cap);
    this.perEntityGas = new Uint16Array(cap);
    this.preserveRamFlags = new Uint8Array(cap);
    this.lastStatus = new Uint8Array(cap);
    this.boundEntities = new Int32Array(cap);
    this.boundDenseIndex = new Int32Array(cap).fill(-1);
  }

  get activeBoundCount(): number {
    return this.boundCount;
  }

  setMemoryPressure(pressure: VmMemoryPressure): number {
    if (this.disposed) return 0;
    return this.pool.setMemoryPressure(pressure);
  }

  trimMemory(pressure: VmMemoryPressure = 'moderate'): number {
    if (this.disposed) return 0;
    this.sweepDeadEntities();
    return this.pool.trimMemory(pressure);
  }

  /** Registers a verified program snapshot once; returns its numeric table index or -1. */
  registerProgram(program: PreparedRegisterProgram): number {
    if (this.disposed || !program || !preparedInstructionSnapshots.has(program)) return -1;
    const existing = this.programs.indexOf(program);
    if (existing >= 0) return existing;
    if (this.programs.length >= MAX_REGISTERED_PROGRAMS) return -1;
    this.programs.push(program);
    return this.programs.length - 1;
  }

  bindEntity(
    entitySlot: number,
    entityGen: number,
    programOrId: PreparedRegisterProgram | number,
    options?: { perEntityGas?: number; preserveMemory?: boolean }
  ): boolean {
    if (this.disposed || this.pool.disposed || !this.world.isAlive(entitySlot, entityGen)) return false;

    const progId =
      typeof programOrId === 'number'
        ? Number.isInteger(programOrId) && programOrId >= 0 && programOrId < this.programs.length
          ? programOrId
          : -1
        : this.registerProgram(programOrId);
    if (progId < 0) return false;

    const gas =
      options?.perEntityGas !== undefined && Number.isFinite(options.perEntityGas)
        ? Math.max(1, Math.min(4096, Math.floor(options.perEntityGas)))
        : 256;
    const preserve = options?.preserveMemory ? 1 : 0;

    // Clean stale binding if this entity slot previously belonged to an older generation.
    if (this.boundDenseIndex[entitySlot]! >= 0 && this.entityGens[entitySlot] !== entityGen) {
      this.unbindSlotInternal(entitySlot);
    }

    if (this.boundDenseIndex[entitySlot]! < 0) {
      const vmSlot = this.pool.acquireSlot();
      if (vmSlot < 0) return false;
      const vmGen = this.pool.generationOf(vmSlot);
      const denseIdx = this.boundCount++;
      this.boundEntities[denseIdx] = entitySlot;
      this.boundDenseIndex[entitySlot] = denseIdx;
      this.vmSlots[entitySlot] = vmSlot;
      this.vmSlotGens[entitySlot] = vmGen;
      this.entityGens[entitySlot] = entityGen;
    } else if (this.programIdsByEntity[entitySlot] !== progId) {
      // Clear previous program RAM/spawns when hot-swapping programs on an active entity.
      this.pool.clearSlotState(this.vmSlots[entitySlot]!, this.vmSlotGens[entitySlot]!);
    }

    this.programIdsByEntity[entitySlot] = progId;
    this.perEntityGas[entitySlot] = gas;
    this.preserveRamFlags[entitySlot] = preserve;
    this.lastStatus[entitySlot] = VM_STATUS_HALTED;
    return true;
  }

  unbindEntity(entitySlot: number, entityGen?: number): boolean {
    if (this.disposed || !Number.isInteger(entitySlot) || entitySlot < 0 || entitySlot >= this.world.capacity) {
      return false;
    }
    if (this.boundDenseIndex[entitySlot]! < 0) return false;
    if (entityGen !== undefined && this.entityGens[entitySlot] !== entityGen) return false;
    this.unbindSlotInternal(entitySlot);
    return true;
  }

  private unbindSlotInternal(entitySlot: number): void {
    const denseIdx = this.boundDenseIndex[entitySlot]!;
    if (denseIdx < 0) return;
    const vmSlot = this.vmSlots[entitySlot]!;
    const vmGen = this.vmSlotGens[entitySlot]!;
    if (vmSlot >= 0) {
      this.pool.releaseSlot(vmSlot, vmGen);
    }

    const lastIdx = --this.boundCount;
    const movedEntity = this.boundEntities[lastIdx]!;
    if (denseIdx !== lastIdx) {
      this.boundEntities[denseIdx] = movedEntity;
      this.boundDenseIndex[movedEntity] = denseIdx;
    }
    this.boundDenseIndex[entitySlot] = -1;
    this.programIdsByEntity[entitySlot] = -1;
    this.entityGens[entitySlot] = 0;
    this.vmSlots[entitySlot] = -1;
    this.vmSlotGens[entitySlot] = 0;
    this.perEntityGas[entitySlot] = 0;
    this.preserveRamFlags[entitySlot] = 0;
    if (this.boundCount === 0) {
      this.roundRobinCursor = 0;
    } else if (this.roundRobinCursor >= this.boundCount) {
      this.roundRobinCursor = this.roundRobinCursor % this.boundCount;
    }
  }

  /** Releases VM pool slots held by destroyed or generation-stale entities. */
  sweepDeadEntities(): number {
    if (this.disposed) return 0;
    let reclaimed = 0;
    for (let i = this.boundCount - 1; i >= 0; i -= 1) {
      const entitySlot = this.boundEntities[i]!;
      const gen = this.entityGens[entitySlot]!;
      if (!this.world.isAlive(entitySlot, gen)) {
        this.unbindSlotInternal(entitySlot);
        reclaimed += 1;
      }
    }
    return reclaimed;
  }

  getEntityVmHandle(entitySlot: number, entityGen: number): VmPoolLease | null {
    if (!this.world.isAlive(entitySlot, entityGen) || this.boundDenseIndex[entitySlot]! < 0) return null;
    if (this.entityGens[entitySlot] !== entityGen) return null;
    const slot = this.vmSlots[entitySlot]!;
    const generation = this.vmSlotGens[entitySlot]!;
    return this.pool.isSlotActive(slot, generation) ? { slot, generation } : null;
  }

  stepAll(dtSec: number, options?: SoAVmStepOptions): SoAVmStepStats {
    const out: SoAVmStepStats = {
      boundCount: 0,
      executedCount: 0,
      deferredCount: 0,
      reclaimedCount: 0,
      totalGasUsed: 0,
      haltedCount: 0,
      gasLimitedCount: 0,
      trappedCount: 0,
    };
    return this.stepAllInto(dtSec, out, options);
  }

  /** Zero-allocation batch tick writing execution telemetry into caller-owned `outStats`. */
  stepAllInto(dtSec: number, outStats: SoAVmStepStats, options?: SoAVmStepOptions): SoAVmStepStats {
    outStats.boundCount = 0;
    outStats.executedCount = 0;
    outStats.deferredCount = 0;
    outStats.reclaimedCount = 0;
    outStats.totalGasUsed = 0;
    outStats.haltedCount = 0;
    outStats.gasLimitedCount = 0;
    outStats.trappedCount = 0;

    if (this.disposed || this.pool.disposed || !Number.isFinite(dtSec) || dtSec < 0 || dtSec > 0.1) {
      return outStats;
    }

    const reclaimed = this.sweepDeadEntities();
    outStats.reclaimedCount = reclaimed;
    outStats.boundCount = this.boundCount;
    if (this.boundCount === 0) return outStats;

    const maxTickGas =
      options?.maxTickGas !== undefined && Number.isFinite(options.maxTickGas)
        ? Math.max(1, Math.min(262_144, Math.floor(options.maxTickGas)))
        : 4096;
    const defaultEntityGas =
      options?.defaultEntityGas !== undefined && Number.isFinite(options.defaultEntityGas)
        ? Math.max(1, Math.min(4096, Math.floor(options.defaultEntityGas)))
        : 256;
    const writeBack = options?.writeBack ?? 'none';

    const dtMs = Math.round(dtSec * 1000) | 0;
    let remainingGas = maxTickGas;
    let processed = 0;
    const total = this.boundCount;
    const startCursor = this.roundRobinCursor % total;

    for (let offset = 0; offset < total; offset += 1) {
      if (remainingGas <= 0) break;
      const denseIdx = (startCursor + offset) % total;
      const entitySlot = this.boundEntities[denseIdx]!;
      const entityGen = this.entityGens[entitySlot]!;
      const progId = this.programIdsByEntity[entitySlot]!;
      const program = this.programs[progId];
      const vmSlot = this.vmSlots[entitySlot]!;
      const vmGen = this.vmSlotGens[entitySlot]!;
      if (!program || vmSlot < 0) continue;

      const p = entitySlot * 3;
      this.execOptionsScratch.preserveMemory = this.preserveRamFlags[entitySlot] === 1;
      this.execOptionsScratch.seedR0 = Math.round(this.world.position[p]! * 256) | 0;
      this.execOptionsScratch.seedR1 = Math.round(this.world.position[p + 1]! * 256) | 0;
      this.execOptionsScratch.seedR2 = Math.round(this.world.position[p + 2]! * 256) | 0;
      this.execOptionsScratch.seedR3 = dtMs;
      this.execOptionsScratch.seedR4 = entitySlot | 0;

      const reqGas = this.perEntityGas[entitySlot]! || defaultEntityGas;
      const entityBudget = reqGas < remainingGas ? reqGas : remainingGas;
      const status = this.pool.executeSlot(program, vmSlot, vmGen, entityBudget, this.execOptionsScratch);
      const used = this.pool.slotSteps[vmSlot]!;
      this.lastStatus[entitySlot] = status;
      remainingGas -= used;
      processed += 1;
      outStats.executedCount += 1;
      outStats.totalGasUsed += used;

      if (status === VM_STATUS_HALTED) outStats.haltedCount += 1;
      else if (status === VM_STATUS_GAS_LIMIT) outStats.gasLimitedCount += 1;
      else outStats.trappedCount += 1;

      if (status !== VM_STATUS_TRAP && status !== VM_STATUS_INVALID && writeBack !== 'none') {
        const vx = this.pool.readRegister(vmSlot, vmGen, 5) / 256;
        const vy = this.pool.readRegister(vmSlot, vmGen, 6) / 256;
        const vz = this.pool.readRegister(vmSlot, vmGen, 7) / 256;
        if (writeBack === 'velocity_q8') {
          this.world.setVelocity(entitySlot, entityGen, vx, vy, vz);
        } else if (writeBack === 'position_q8') {
          const q = entitySlot * 4;
          this.world.setTransform(
            entitySlot,
            entityGen,
            vx,
            vy,
            vz,
            this.world.rotation[q]!,
            this.world.rotation[q + 1]!,
            this.world.rotation[q + 2]!,
            this.world.rotation[q + 3]!,
            this.world.scale[p]!,
            this.world.scale[p + 1]!,
            this.world.scale[p + 2]!
          );
        }
      }
    }

    outStats.deferredCount = Math.max(0, total - processed);
    this.roundRobinCursor = (startCursor + processed) % total;
    return outStats;
  }

  dispose(): void {
    if (this.disposed) return;
    while (this.boundCount > 0) {
      this.unbindSlotInternal(this.boundEntities[this.boundCount - 1]!);
    }
    this.programs.length = 0;
    if (this.ownsPool) {
      this.pool.dispose();
    }
    this.disposed = true;
  }
}

