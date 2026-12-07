/**
 * Mungil Portable Core — Narrow WebAssembly JavaScript Facade (ABI v1 / MNG1 v2)
 * Wraps Emscripten exports from `portable-core/src/wasm_bridge.c` using bounded
 * reusable scratch/save buffers and idempotent deterministic disposal.
 */

export const MUNGIL_WASM_ABI_VERSION = 1;

export const MUNGIL_STATUS = Object.freeze({
  OK: 0,
  ERR_ARGUMENT: 1,
  ARGUMENT: 1,
  ERR_RANGE: 2,
  RANGE: 2,
  ERR_CAPACITY: 3,
  CAPACITY: 3,
  ERR_NOT_FOUND: 4,
  NOT_FOUND: 4,
  ERR_FORMAT: 5,
  FORMAT: 5,
  ERR_BUFFER_TOO_SMALL: 6,
  BUFFER_TOO_SMALL: 6,
  ERR_CHECKSUM: 7,
  CHECKSUM: 7,
});

function assertInt32(value, name) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < -0x80000000 || value > 0x7fffffff) {
    throw new RangeError(`${name} must be a 32-bit signed integer.`);
  }
}

export class MungilWasmRuntime {
  constructor(module) {
    if (!module || typeof module !== 'object') {
      throw new TypeError('Emscripten module instance is required.');
    }
    const requiredFns = [
      '_malloc',
      '_free',
      '_mungil_wasm_abi_version',
      '_mungil_wasm_save_max_size',
      '_mungil_wasm_world_create',
      '_mungil_wasm_world_destroy',
      '_mungil_wasm_world_spawn',
      '_mungil_wasm_world_destroy_entity',
      '_mungil_wasm_world_set_velocity',
      '_mungil_wasm_world_step',
      '_mungil_wasm_world_read',
      '_mungil_wasm_world_serialize',
      '_mungil_wasm_world_deserialize',
    ];
    for (const fn of requiredFns) {
      if (typeof module[fn] !== 'function') {
        throw new TypeError(`Missing required WASM export: ${fn}`);
      }
    }
    if (!(module.HEAPU8 instanceof Uint8Array)) {
      throw new TypeError('Missing required WASM export: HEAPU8');
    }

    const abi = module._mungil_wasm_abi_version() >>> 0;
    if (abi !== MUNGIL_WASM_ABI_VERSION) {
      throw new Error(`Unsupported Mungil WASM ABI version: ${abi}`);
    }

    const maxSaveBytes = module._mungil_wasm_save_max_size() >>> 0;
    if (maxSaveBytes < 20 || maxSaveBytes > 1024 * 1024) {
      throw new RangeError(`Invalid WASM save buffer ceiling: ${maxSaveBytes}`);
    }

    this.mod = module;
    this.disposed = false;
    this.worldPtr = 0;
    this.scratchPtr = 0;
    this.savePtr = 0;
    this.saveCap = maxSaveBytes;

    try {
      this.worldPtr = module._mungil_wasm_world_create() >>> 0;
      if (!this.worldPtr) {
        throw new Error('Failed to allocate MungilWorld inside WASM heap.');
      }
      this.scratchPtr = module._malloc(24) >>> 0;
      if (!this.scratchPtr) {
        throw new Error('Failed to allocate scratch buffer inside WASM heap.');
      }
      this.savePtr = module._malloc(this.saveCap) >>> 0;
      if (!this.savePtr) {
        throw new Error('Failed to allocate save buffer inside WASM heap.');
      }
    } catch (err) {
      this.dispose();
      throw err;
    }
  }

  _ensureActive() {
    if (this.disposed || !this.worldPtr) {
      throw new Error('MungilWasmRuntime has already been disposed.');
    }
  }

  _dataView() {
    const heap = this.mod.HEAPU8;
    return new DataView(heap.buffer, heap.byteOffset, heap.byteLength);
  }

  spawn(x, y) {
    this._ensureActive();
    assertInt32(x, 'x');
    assertInt32(y, 'y');
    const status = this.mod._mungil_wasm_world_spawn(this.worldPtr, x, y, this.scratchPtr);
    const handle = status === MUNGIL_STATUS.OK ? this._dataView().getUint32(this.scratchPtr, true) : 0;
    return { status, handle };
  }

  destroyEntity(handle) {
    this._ensureActive();
    return this.mod._mungil_wasm_world_destroy_entity(this.worldPtr, handle >>> 0);
  }

  setVelocity(handle, vx, vy) {
    this._ensureActive();
    assertInt32(vx, 'vx');
    assertInt32(vy, 'vy');
    return this.mod._mungil_wasm_world_set_velocity(this.worldPtr, handle >>> 0, vx, vy);
  }

  step() {
    this._ensureActive();
    return this.mod._mungil_wasm_world_step(this.worldPtr);
  }

  read(handle) {
    this._ensureActive();
    const p = this.scratchPtr;
    const status = this.mod._mungil_wasm_world_read(this.worldPtr, handle >>> 0, p, p + 4, p + 8, p + 12);
    if (status !== MUNGIL_STATUS.OK) {
      return { status, entity: null };
    }
    const dv = this._dataView();
    return {
      status,
      entity: {
        x: dv.getInt32(p, true),
        y: dv.getInt32(p + 4, true),
        vx: dv.getInt32(p + 8, true),
        vy: dv.getInt32(p + 12, true),
      },
    };
  }

  serialize() {
    this._ensureActive();
    const outLenPtr = this.scratchPtr;
    const status = this.mod._mungil_wasm_world_serialize(this.worldPtr, this.savePtr, this.saveCap, outLenPtr);
    if (status !== MUNGIL_STATUS.OK) {
      return { status, data: null };
    }
    const written = this._dataView().getUint32(outLenPtr, true);
    if (written > this.saveCap) {
      return { status: MUNGIL_STATUS.BUFFER_TOO_SMALL, data: null };
    }
    const data = this.mod.HEAPU8.slice(this.savePtr, this.savePtr + written);
    return { status, data };
  }

  deserialize(bytes) {
    this._ensureActive();
    if (!(bytes instanceof Uint8Array)) {
      return MUNGIL_STATUS.ERR_ARGUMENT;
    }
    if (bytes.byteLength > this.saveCap) {
      return MUNGIL_STATUS.ERR_BUFFER_TOO_SMALL;
    }
    this.mod.HEAPU8.set(bytes, this.savePtr);
    return this.mod._mungil_wasm_world_deserialize(this.worldPtr, this.savePtr, bytes.byteLength);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.savePtr) {
      this.mod._free(this.savePtr);
      this.savePtr = 0;
    }
    if (this.scratchPtr) {
      this.mod._free(this.scratchPtr);
      this.scratchPtr = 0;
    }
    if (this.worldPtr) {
      this.mod._mungil_wasm_world_destroy(this.worldPtr);
      this.worldPtr = 0;
    }
  }
}
