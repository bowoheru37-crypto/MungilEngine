/**
 * Small, allocation-bounded JavaScript facade for the MUNGIL WASM core.
 * Pass an initialized Emscripten module instance. This file has no DOM dependency.
 */
export class MungilWasmRuntime {
  constructor(module) {
    if (!module || typeof module._mungil_wasm_world_create !== "function") {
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
    this.disposed = false;
  }

  assertActive() {
    if (this.disposed) throw new Error("MUNGIL runtime has been disposed");
  }

  spawn(x, y) {
    this.assertActive();
    if (!Number.isInteger(x) || !Number.isInteger(y)) {
      throw new TypeError("Entity coordinates must be 32-bit integers");
    }
    const m = this.module;
    const status = m._mungil_wasm_world_spawn(this.world, x, y, this.scratch);
    if (status !== 0) return { status, handle: 0 };
    return { status: 0, handle: m.HEAPU32[this.scratch >>> 2] };
  }

  destroy(handle) {
    this.assertActive();
    return this.module._mungil_wasm_world_destroy_entity(this.world, handle >>> 0);
  }

  setVelocity(handle, vx, vy) {
    this.assertActive();
    if (!Number.isInteger(vx) || !Number.isInteger(vy)) {
      throw new TypeError("Velocity components must be 32-bit integers");
    }
    return this.module._mungil_wasm_world_set_velocity(
      this.world, handle >>> 0, vx, vy
    );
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
      this.world, handle >>> 0, p, p + 4, p + 8, p + 12
    );
    if (status !== 0) return { status, entity: null };
    const i = p >>> 2;
    return {
      status: 0,
      entity: { x: m.HEAP32[i], y: m.HEAP32[i + 1],
        vx: m.HEAP32[i + 2], vy: m.HEAP32[i + 3] }
    };
  }

  dispose() {
    if (this.disposed) return;
    const m = this.module;
    m._free(this.scratch);
    m._mungil_wasm_world_destroy(this.world);
    this.scratch = 0;
    this.world = 0;
    this.disposed = true;
  }
}
