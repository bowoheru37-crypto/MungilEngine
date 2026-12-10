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

const WORLD_CELL_METERS = 1000;
const WORLD_AXES = Object.freeze(['X', 'Y', 'Z']);

function assertFiniteNumber(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number.`);
  }
}

function assertWorldPosition(position, name = 'position') {
  if (!position || typeof position !== 'object') {
    throw new TypeError(`${name} must be a world position object.`);
  }
  for (const axis of WORLD_AXES) {
    const cell = position[`cell${axis}`];
    const offset = position[`offset${axis}`];
    if (!Number.isSafeInteger(cell)) {
      throw new RangeError(`${name}.cell${axis} must be a JavaScript safe integer.`);
    }
    if (typeof offset !== 'number' || !Number.isFinite(offset) ||
        offset < 0 || offset >= WORLD_CELL_METERS) {
      throw new RangeError(`${name}.offset${axis} must be normalized to [0, 1000).`);
    }
  }
}

// Split safe JS integers into signed 64-bit little-endian words without BigInt.
// This keeps the adapter usable in older Android WebViews that lack BigInt.
function writeSafeInt64(view, offset, value) {
  view.setUint32(offset, value >>> 0, true);
  view.setInt32(offset + 4, Math.floor(value / 0x100000000), true);
}

function readSafeInt64(view, offset) {
  return view.getInt32(offset + 4, true) * 0x100000000 +
    view.getUint32(offset, true);
}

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
    const worldScaleFns = [
      '_mungil_wasm_world_position_from_meters',
      '_mungil_wasm_world_position_translate',
      '_mungil_wasm_world_position_relative',
    ];
    const availableWorldScaleFns = worldScaleFns.filter(fn => typeof module[fn] === 'function').length;
    if (availableWorldScaleFns !== 0 && availableWorldScaleFns !== worldScaleFns.length) {
      throw new TypeError('Incomplete optional world-scale WASM ABI extension.');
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
    this.hasWorldScale = availableWorldScaleFns === worldScaleFns.length;
    this.disposed = false;
    this.worldPtr = 0;
    this.scratchPtr = 0;
    this.savePtr = 0;
    this.worldScratchPtr = 0;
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
      if (this.hasWorldScale) {
        this.worldScratchPtr = module._malloc(120) >>> 0;
        if (!this.worldScratchPtr) {
          throw new Error('Failed to allocate world-coordinate scratch memory inside WASM heap.');
        }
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

  _ensureWorldScale() {
    this._ensureActive();
    if (!this.hasWorldScale) {
      throw new Error('This WASM module does not expose the optional world-scale ABI extension.');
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

  worldPositionFromMeters(x, y, z) {
    this._ensureWorldScale();
    assertFiniteNumber(x, 'x');
    assertFiniteNumber(y, 'y');
    assertFiniteNumber(z, 'z');
    const status = this.mod._mungil_wasm_world_position_from_meters(
      x, y, z, this.worldScratchPtr
    );
    return {
      status,
      position: status === MUNGIL_STATUS.OK
        ? Object.freeze(this._readWorldPosition(this.worldScratchPtr))
        : null,
    };
  }

  translateWorldPosition(position, dx, dy, dz) {
    this._ensureWorldScale();
    assertWorldPosition(position);
    assertFiniteNumber(dx, 'dx');
    assertFiniteNumber(dy, 'dy');
    assertFiniteNumber(dz, 'dz');
    const inputPtr = this.worldScratchPtr;
    const outputPtr = inputPtr + 48;
    this._writeWorldPosition(inputPtr, position);
    const status = this.mod._mungil_wasm_world_position_translate(
      inputPtr, dx, dy, dz, outputPtr
    );
    return {
      status,
      position: status === MUNGIL_STATUS.OK
        ? Object.freeze(this._readWorldPosition(outputPtr))
        : null,
    };
  }

  relativeWorldPosition(position, origin, maxDistance = 1000000) {
    this._ensureWorldScale();
    assertWorldPosition(position, 'position');
    assertWorldPosition(origin, 'origin');
    assertFiniteNumber(maxDistance, 'maxDistance');
    if (maxDistance <= 0) {
      throw new RangeError('maxDistance must be positive.');
    }
    const pointPtr = this.worldScratchPtr;
    const originPtr = pointPtr + 48;
    const relativePtr = pointPtr + 96;
    this._writeWorldPosition(pointPtr, position);
    this._writeWorldPosition(originPtr, origin);
    const status = this.mod._mungil_wasm_world_position_relative(
      pointPtr, originPtr, maxDistance, relativePtr
    );
    if (status !== MUNGIL_STATUS.OK) {
      return { status, position: null };
    }
    const view = this._dataView();
    return {
      status,
      position: Object.freeze({
        x: view.getFloat64(relativePtr, true),
        y: view.getFloat64(relativePtr + 8, true),
        z: view.getFloat64(relativePtr + 16, true),
      }),
    };
  }

  _writeWorldPosition(ptr, position) {
    const view = this._dataView();
    writeSafeInt64(view, ptr, position.cellX);
    writeSafeInt64(view, ptr + 8, position.cellY);
    writeSafeInt64(view, ptr + 16, position.cellZ);
    view.setFloat64(ptr + 24, position.offsetX, true);
    view.setFloat64(ptr + 32, position.offsetY, true);
    view.setFloat64(ptr + 40, position.offsetZ, true);
  }

  _readWorldPosition(ptr) {
    const view = this._dataView();
    return {
      cellX: readSafeInt64(view, ptr),
      cellY: readSafeInt64(view, ptr + 8),
      cellZ: readSafeInt64(view, ptr + 16),
      offsetX: view.getFloat64(ptr + 24, true),
      offsetY: view.getFloat64(ptr + 32, true),
      offsetZ: view.getFloat64(ptr + 40, true),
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
    if (this.worldScratchPtr) {
      this.mod._free(this.worldScratchPtr);
      this.worldScratchPtr = 0;
    }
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
