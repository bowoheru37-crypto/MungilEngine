/**
 * Deterministic, capability-mediated command boundary between Mungil WASM
 * and the engine simulation. WASM never receives direct scene/physics/audio
 * objects; it can only stage bounded commands for a caller-owned simulation tick.
 */

export const MAX_MUNGIL_HOST_COMMANDS_PER_BATCH = 256;
export const DEFAULT_MUNGIL_ENGINE_COMMAND_QUEUE_CAPACITY = 1024;
export const MAX_MUNGIL_SIMULATION_TICK = 0xffff_ffff;
const MAX_MUNGIL_SEQUENCE = 0xffff_ffff;

export type MungilHostCommand =
  | Readonly<{ type: 'emit'; value: number }>
  | Readonly<{ type: 'spawn3d'; x: number; y: number; z: number }>
  | Readonly<{ type: 'roty'; angle: number; yawDeg: number }>;

/**
 * Synchronous atomic commit contract. Implementations must either accept the
 * entire immutable batch or reject it without applying any command.
 */
export interface MungilHostCommandSink {
  commitBatch(commands: readonly MungilHostCommand[]): boolean;
}

export interface MungilEngineCommandTarget {
  emit(value: number, tick: number, sequence: number): void;
  spawn3d(x: number, y: number, z: number, tick: number, sequence: number): void;
  roty(angle: number, yawDeg: number, tick: number, sequence: number): void;
}

export interface MungilCommandDrainReport {
  drained: number;
  pending: number;
  failedSequence: number | null;
}

function isInt32(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= -0x8000_0000 && (value as number) <= 0x7fff_ffff;
}

function isValidTick(tick: unknown): tick is number {
  return Number.isInteger(tick) && (tick as number) >= 0 && (tick as number) <= MAX_MUNGIL_SIMULATION_TICK;
}

function commandIsValid(command: unknown): command is MungilHostCommand {
  if (command === null || typeof command !== 'object' || Array.isArray(command)) return false;

  try {
    const prototype = Object.getPrototypeOf(command);
    if (prototype !== Object.prototype && prototype !== null) return false;

    const item = command as Record<string, unknown>;
    const ownKeys = Reflect.ownKeys(item);
    if (ownKeys.some((key) => typeof key !== 'string')) return false;

    const descriptors = Object.getOwnPropertyDescriptors(item);
    // Never invoke caller-controlled getters while validating a command batch.
    for (const key of ownKeys as string[]) {
      const descriptor = descriptors[key];
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return false;
    }

    const hasExactDataKeys = (expected: readonly string[]): boolean =>
      ownKeys.length === expected.length &&
      expected.every((key) => Object.prototype.hasOwnProperty.call(descriptors, key));

    switch (descriptors.type?.value) {
      case 'emit':
        return hasExactDataKeys(['type', 'value']) && isInt32(descriptors.value?.value);
      case 'spawn3d':
        return hasExactDataKeys(['type', 'x', 'y', 'z']) &&
          isInt32(descriptors.x?.value) &&
          isInt32(descriptors.y?.value) &&
          isInt32(descriptors.z?.value);
      case 'roty':
        return hasExactDataKeys(['type', 'angle', 'yawDeg']) &&
          isInt32(descriptors.angle?.value) &&
          isInt32(descriptors.yawDeg?.value);
      default:
        return false;
    }
  } catch {
    // Proxies and exotic objects can throw from reflection traps; reject the
    // entire batch instead of letting hostile objects escape the boundary.
    return false;
  }
}

/**
 * Fixed-capacity simulation queue backed by preallocated typed arrays.
 * Enqueues are all-or-nothing, ordered by nondecreasing tick and preserve
 * command order within a batch. The consumer drains from the fixed-step
 * simulation/event phase, never from an arbitrary WASM callback.
 */
export class MungilEngineCommandQueue {
  readonly capacity: number;
  private readonly opCodes: Uint8Array;
  private readonly ticks: Uint32Array;
  private readonly sequences: Uint32Array;
  private readonly a: Int32Array;
  private readonly b: Int32Array;
  private readonly c: Int32Array;
  private head = 0;
  private count = 0;
  private nextSequence = 0;
  private lastEnqueuedTick = -1;
  private lastDrainedTick = -1;
  private draining = false;

  constructor(capacity = DEFAULT_MUNGIL_ENGINE_COMMAND_QUEUE_CAPACITY) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 65_536) {
      throw new RangeError('Mungil command queue capacity must be an integer in [1, 65536].');
    }
    this.capacity = capacity;
    this.opCodes = new Uint8Array(capacity);
    this.ticks = new Uint32Array(capacity);
    this.sequences = new Uint32Array(capacity);
    this.a = new Int32Array(capacity);
    this.b = new Int32Array(capacity);
    this.c = new Int32Array(capacity);
  }

  get pendingCount(): number {
    return this.count;
  }

  /**
   * Captures the authoritative tick for one WASM invocation. The returned sink
   * is synchronous so commands are committed at a deterministic phase boundary.
   */
  createSink(tick: number): MungilHostCommandSink {
    const validTick = isValidTick(tick);
    return Object.freeze({
      commitBatch: (commands: readonly MungilHostCommand[]) =>
        validTick && this.enqueueBatch(tick, commands),
    });
  }

  enqueueBatch(tick: number, commands: readonly MungilHostCommand[]): boolean {
    if (!isValidTick(tick) || !Array.isArray(commands)) return false;
    const length = commands.length;
    if (length === 0) return true;
    if (
      length > MAX_MUNGIL_HOST_COMMANDS_PER_BATCH ||
      this.count + length > this.capacity ||
      tick < this.lastEnqueuedTick ||
      tick < this.lastDrainedTick ||
      this.nextSequence + length - 1 > MAX_MUNGIL_SEQUENCE
    ) {
      return false;
    }

    // Validate the complete batch before mutating the queue.
    for (let index = 0; index < length; index += 1) {
      if (!commandIsValid(commands[index])) return false;
    }

    // All fields are now known to fit; the following writes cannot fail.
    for (let index = 0; index < length; index += 1) {
      const command = commands[index]!;
      const slot = (this.head + this.count + index) % this.capacity;
      this.ticks[slot] = tick;
      this.sequences[slot] = this.nextSequence + index;
      switch (command.type) {
        case 'emit':
          this.opCodes[slot] = 1;
          this.a[slot] = command.value;
          this.b[slot] = 0;
          this.c[slot] = 0;
          break;
        case 'spawn3d':
          this.opCodes[slot] = 2;
          this.a[slot] = command.x;
          this.b[slot] = command.y;
          this.c[slot] = command.z;
          break;
        case 'roty':
          this.opCodes[slot] = 3;
          this.a[slot] = command.angle;
          this.b[slot] = command.yawDeg;
          this.c[slot] = 0;
          break;
      }
    }

    this.count += length;
    this.nextSequence += length;
    this.lastEnqueuedTick = tick;
    return true;
  }

  /**
   * Delivers queued commands through the given simulation tick in FIFO order.
   * A throwing target leaves the failing command at the head for retry; targets
   * should be idempotent by sequence when external effects are possible.
   */
  drainThroughTick(tick: number, target: MungilEngineCommandTarget): MungilCommandDrainReport {
    if (
      !isValidTick(tick) ||
      tick < this.lastDrainedTick ||
      this.draining ||
      !target ||
      typeof target.emit !== 'function' ||
      typeof target.spawn3d !== 'function' ||
      typeof target.roty !== 'function'
    ) {
      return { drained: 0, pending: this.count, failedSequence: null };
    }

    this.draining = true;
    this.lastDrainedTick = tick;
    let drained = 0;
    let available = this.count;
    let failedSequence: number | null = null;
    try {
      // Drain only the queue snapshot present at entry; commands enqueued by
      // trusted consumers during dispatch are deferred to a later phase/tick.
      while (available > 0 && this.count > 0) {
        const slot = this.head;
        if (this.ticks[slot]! > tick) break;
        const sequence = this.sequences[slot]!;
        try {
          switch (this.opCodes[slot]) {
            case 1:
              target.emit(this.a[slot]!, this.ticks[slot]!, sequence);
              break;
            case 2:
              target.spawn3d(this.a[slot]!, this.b[slot]!, this.c[slot]!, this.ticks[slot]!, sequence);
              break;
            case 3:
              target.roty(this.a[slot]!, this.b[slot]!, this.ticks[slot]!, sequence);
              break;
            default:
              failedSequence = sequence;
              return { drained, pending: this.count, failedSequence };
          }
        } catch {
          failedSequence = sequence;
          return { drained, pending: this.count, failedSequence };
        }
        this.head = (this.head + 1) % this.capacity;
        this.count -= 1;
        drained += 1;
        available -= 1;
      }
      return { drained, pending: this.count, failedSequence };
    } finally {
      this.draining = false;
    }
  }

  clear(): void {
    this.opCodes.fill(0);
    this.ticks.fill(0);
    this.sequences.fill(0);
    this.a.fill(0);
    this.b.fill(0);
    this.c.fill(0);
    this.head = 0;
    this.count = 0;
    this.nextSequence = 0;
    this.lastEnqueuedTick = -1;
    this.lastDrainedTick = -1;
    this.draining = false;
  }
}
