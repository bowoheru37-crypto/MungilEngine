/**
 * Fixed-capacity structure-of-arrays storage for ECS transform hot paths.
 *
 * Buffers are allocated once when the world is constructed. Entity creation,
 * destruction and transform integration reuse those buffers and do not create
 * per-entity objects. This is a bounded storage primitive, not a claim that
 * the JavaScript runtime or the rest of the engine is process-wide zero-GC.
 */
export const SOA_WORLD_MAX_CAPACITY = 16_384;
const MAX_FLOAT32 = 3.4028234663852886e38;
const isFiniteFloat32 = (value: number): boolean => Number.isFinite(value) && Math.abs(value) <= MAX_FLOAT32;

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
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > SOA_WORLD_MAX_CAPACITY) {
      throw new RangeError(`ECS capacity must be between 1 and ${SOA_WORLD_MAX_CAPACITY}`);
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

  /** Returns a dense slot, or -1 when capacity is exhausted or disposed. */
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
    this.rotation[q] = 0; this.rotation[q + 1] = 0;
    this.rotation[q + 2] = 0; this.rotation[q + 3] = 1;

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
    return !this.disposed && Number.isInteger(slot) && slot >= 0 && slot < this.capacity &&
      this.active[slot] === 1 ? this.generation[slot]! : 0;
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

  setTransform(
    slot: number, generation: number,
    px: number, py: number, pz: number,
    qx: number, qy: number, qz: number, qw: number,
    sx: number, sy: number, sz: number,
  ): boolean {
    if (!this.isAlive(slot, generation) ||
      !isFiniteFloat32(px) || !isFiniteFloat32(py) || !isFiniteFloat32(pz) ||
      !isFiniteFloat32(qx) || !isFiniteFloat32(qy) || !isFiniteFloat32(qz) || !isFiniteFloat32(qw) ||
      !isFiniteFloat32(sx) || !isFiniteFloat32(sy) || !isFiniteFloat32(sz)) return false;

    const p = slot * 3;
    const q = slot * 4;
    this.position[p] = px; this.position[p + 1] = py; this.position[p + 2] = pz;
    this.rotation[q] = qx; this.rotation[q + 1] = qy;
    this.rotation[q + 2] = qz; this.rotation[q + 3] = qw;
    this.scale[p] = sx; this.scale[p + 1] = sy; this.scale[p + 2] = sz;
    this.componentMask[slot] = this.componentMask[slot]! | 1;
    return true;
  }

  setVelocity(slot: number, generation: number, vx: number, vy: number, vz: number): boolean {
    if (!this.isAlive(slot, generation) ||
      !isFiniteFloat32(vx) || !isFiniteFloat32(vy) || !isFiniteFloat32(vz)) return false;
    const p = slot * 3;
    this.velocity[p] = vx; this.velocity[p + 1] = vy; this.velocity[p + 2] = vz;
    this.componentMask[slot] = this.componentMask[slot]! | 2;
    return true;
  }

  /** Integrates only entities with both transform and velocity components. */
  integratePositions(dtSec: number): number {
    if (this.disposed || !Number.isFinite(dtSec) || dtSec < 0 || dtSec > 0.1) return -1;
    const count = this.denseCount;
    const activeSlots = this.activeSlots;
    const componentMask = this.componentMask;
    const position = this.position;
    const velocity = this.velocity;
    for (let i = 0; i < count; i += 1) {
      const slot = activeSlots[i]!;
      if ((componentMask[slot]! & 3) !== 3) continue;
      const p = slot * 3;
      const nextX = position[p]! + velocity[p]! * dtSec;
      const nextY = position[p + 1]! + velocity[p + 1]! * dtSec;
      const nextZ = position[p + 2]! + velocity[p + 2]! * dtSec;
      // Float32Array silently converts finite-but-too-large JS numbers to Infinity.
      // Keep the previous transform intact rather than poisoning the world state.
      if (
        !(nextX >= -MAX_FLOAT32 && nextX <= MAX_FLOAT32) ||
        !(nextY >= -MAX_FLOAT32 && nextY <= MAX_FLOAT32) ||
        !(nextZ >= -MAX_FLOAT32 && nextZ <= MAX_FLOAT32)
      ) {
        continue;
      }
      position[p] = nextX;
      position[p + 1] = nextY;
      position[p + 2] = nextZ;
    }
    return count;
  }

  slotAtDenseIndex(index: number): number {
    return Number.isInteger(index) && index >= 0 && index < this.denseCount
      ? this.activeSlots[index]! : -1;
  }

  reset(): void {
    if (this.disposed) return;
    this.active.fill(0);
    this.componentMask.fill(0);
    this.flags.fill(0);
    this.denseIndex.fill(-1);
    for (let i = 0; i < this.capacity; i += 1) this.freeSlots[i] = this.capacity - 1 - i;
    this.freeTop = this.capacity;
    this.denseCount = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.reset();
    this.disposed = true;
  }
}
