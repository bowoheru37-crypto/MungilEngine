/**
 * Allocation-bounded JavaScript facade for the MUNGIL WASM core.
 * Pass an initialized Emscripten module instance. This file has no DOM dependency.
 */
export const MUNGIL_STATUS = Object.freeze({
  OK: 0,
  ARGUMENT: 1,
  CAPACITY: 2,
  NOT_FOUND: 3,
  BUFFER_TOO_SMALL: 4,
  FORMAT: 5,
  CHECKSUM: 6,
  RANGE: 7
});

function toI32(value, label) {
  if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) {
    throw new RangeError(label + " must be a signed 32-bit integer");
  }
  return value;
}

function toHandle(value) {
  if (!Number.isInteger(value) || value < 1 || value > 0xffffffff) {
    throw new RangeError("Entity handle must be a non-zero unsigned 32-bit integer");
  }
  return value;
}

export class MungilWasmRuntime {
  constructor(module) {
    const required = [
      "_mungil_wasm_abi_version", "_mungil_wasm_save_max_size",
      "_mungil_wasm_world_create", "_mungil_wasm_world_destroy",
      "_mungil_wasm_world_spawn", "_mungil_wasm_world_destroy_entity",
      "_mungil_wasm_world_set_velocity", "_mungil_wasm_world_step",
      "_mungil_wasm_world_read", "_mungil_wasm_world_serialize",
      "_mungil_wasm_world_deserialize", "_malloc", "_free"
    ];
    if (!module || required.some(name => typeof module[name] !== "function") ||
        !(module.HEAP32 instanceof Int32Array) ||
        !(module.HEAPU32 instanceof Uint32Array) ||
        !(module.HEAPU8 instanceof Uint8Array)) {
      throw new TypeError("A compatible MUNGIL WASM module is required");
    }
    if (module._mungil_wasm_abi_version() !== 1) {
      throw new Error("Unsupported MUNGIL WASM ABI version");
    }
    this.module = module;
    this.world = module._mungil_wasm_world_create();
    if (!this.world) throw new Error("Unable to allocate MUNGIL world");
    this.scratch = module._malloc(16);
    if (!this.scratch) {
      module._mungil_wasm_world_destroy(this.world);
      this.world = 0;
      throw new Error("Unable to allocate WASM read buffer");
    }
    this.saveCapacity = module._mungil_wasm_save_max_size();
    this.saveBuffer = module._malloc(this.saveCapacity);
    if (!this.saveCapacity || !this.saveBuffer) {
      if (this.saveBuffer) module._free(this.saveBuffer);
      module._free(this.scratch);
      module._mungil_wasm_world_destroy(this.world);
      this.saveBuffer = 0;
      this.scratch = 0;
      this.world = 0;
      throw new Error("Unable to allocate bounded WASM save buffer");
    }
    this.disposed = false;
  }

  assertActive() {
    if (this.disposed) throw new Error("MUNGIL runtime has been disposed");
  }

  spawn(x, y) {
    this.assertActive();
    x = toI32(x, "x");
    y = toI32(y, "y");
    const m = this.module;
    const status = m._mungil_wasm_world_spawn(this.world, x, y, this.scratch);
    if (status !== 0) return { status, handle: 0 };
    return { status: 0, handle: m.HEAPU32[this.scratch >>> 2] };
  }

  destroy(handle) {
    this.assertActive();
    return this.module._mungil_wasm_world_destroy_entity(this.world, toHandle(handle));
  }

  setVelocity(handle, vx, vy) {
    this.assertActive();
    handle = toHandle(handle);
    vx = toI32(vx, "vx");
    vy = toI32(vy, "vy");
    return this.module._mungil_wasm_world_set_velocity(this.world, handle, vx, vy);
  }

  step() {
    this.assertActive();
    return this.module._mungil_wasm_world_step(this.world);
  }

  read(handle) {
    this.assertActive();
    const m = this.module;
    const p = this.scratch;
    const status = m._mungil_wasm_world_read(
      this.world, toHandle(handle), p, p + 4, p + 8, p + 12
    );
    if (status !== 0) return { status, entity: null };
    const i = p >>> 2;
    return {
      status: 0,
      entity: { x: m.HEAP32[i], y: m.HEAP32[i + 1],
        vx: m.HEAP32[i + 2], vy: m.HEAP32[i + 3] }
    };
  }

  serialize() {
    this.assertActive();
    const m = this.module;
    const sizePointer = this.scratch;
    const status = m._mungil_wasm_world_serialize(
      this.world, this.saveBuffer, this.saveCapacity, sizePointer
    );
    if (status !== 0) return { status, data: null };
    const size = m.HEAPU32[sizePointer >>> 2];
    if (size > this.saveCapacity) {
      throw new Error("WASM core returned an invalid save size");
    }
    return { status: 0, data: m.HEAPU8.slice(this.saveBuffer, this.saveBuffer + size) };
  }

  deserialize(data) {
    this.assertActive();
    if (!(data instanceof Uint8Array)) {
      throw new TypeError("Save data must be a Uint8Array");
    }
    if (data.byteLength < 20) return MUNGIL_STATUS.FORMAT;
    if (data.byteLength > this.saveCapacity) return MUNGIL_STATUS.RANGE;
    const m = this.module;
    m.HEAPU8.set(data, this.saveBuffer);
    return m._mungil_wasm_world_deserialize(this.world, this.saveBuffer, data.byteLength);
  }

  dispose() {
    if (this.disposed) return;
    const m = this.module;
    m._free(this.saveBuffer);
    m._free(this.scratch);
    m._mungil_wasm_world_destroy(this.world);
    this.saveBuffer = 0;
    this.scratch = 0;
    this.world = 0;
    this.disposed = true;
  }
}
