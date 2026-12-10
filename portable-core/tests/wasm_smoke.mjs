import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { MUNGIL_STATUS, MungilWasmRuntime } from "../web/mungil-runtime.mjs";

const modulePath = process.argv[2];
assert.ok(modulePath, "pass path to generated mungil-core.mjs");
const { default: createModule } = await import(pathToFileURL(resolve(modulePath)).href);
const module = await createModule();
const runtime = new MungilWasmRuntime(module);
const legacyModule = Object.create(module);
for (const name of [
  "_mungil_wasm_world_position_from_meters",
  "_mungil_wasm_world_position_translate",
  "_mungil_wasm_world_position_relative",
]) legacyModule[name] = undefined;
const legacyRuntime = new MungilWasmRuntime(legacyModule);
assert.throws(
  () => legacyRuntime.worldPositionFromMeters(0, 0, 0),
  /optional world-scale ABI extension/
);
legacyRuntime.dispose();
try {
  const canonical = runtime.worldPositionFromMeters(1500, -1500, 0);
  assert.equal(canonical.status, MUNGIL_STATUS.OK);
  assert.deepEqual(canonical.position, {
    cellX: 1, cellY: -2, cellZ: 0,
    offsetX: 500, offsetY: 500, offsetZ: 0,
  });
  const translated = runtime.translateWorldPosition(canonical.position, 1, 0, 0);
  assert.equal(translated.status, MUNGIL_STATUS.OK);
  assert.equal(translated.position.offsetX, 501);
  const relative = runtime.relativeWorldPosition(translated.position, canonical.position, 1000);
  assert.equal(relative.status, MUNGIL_STATUS.OK);
  assert.deepEqual(relative.position, { x: 1, y: 0, z: 0 });

  const safeCellOrigin = {
    cellX: 9007199254740990, cellY: -9007199254740990, cellZ: 0,
    offsetX: 0, offsetY: 0, offsetZ: 0,
  };
  const safeCellPoint = {
    ...safeCellOrigin,
    cellX: 9007199254740991,
    cellY: -9007199254740991,
  };
  const safeCellRelative = runtime.relativeWorldPosition(safeCellPoint, safeCellOrigin);
  assert.equal(safeCellRelative.status, MUNGIL_STATUS.OK);
  assert.deepEqual(safeCellRelative.position, { x: 1000, y: -1000, z: 0 });
  const hugeBoundRelative = runtime.relativeWorldPosition(
    safeCellPoint, safeCellOrigin, Number.MAX_VALUE
  );
  assert.equal(hugeBoundRelative.status, MUNGIL_STATUS.OK);
  assert.deepEqual(hugeBoundRelative.position, { x: 1000, y: -1000, z: 0 });
  const maxCell = Number.MAX_SAFE_INTEGER;
  const cancellingPosition = {
    cellX: -maxCell, cellY: 0, cellZ: 0,
    offsetX: 0, offsetY: 0, offsetZ: 0,
  };
  const cancelled = runtime.translateWorldPosition(
    cancellingPosition, (maxCell * 2 - 2) * 1000, 0, 0
  );
  assert.equal(cancelled.status, MUNGIL_STATUS.OK);
  assert.deepEqual(cancelled.position, {
    cellX: maxCell - 2, cellY: 0, cellZ: 0,
    offsetX: 0, offsetY: 0, offsetZ: 0,
  });

  assert.throws(() => runtime.relativeWorldPosition(
    { ...canonical.position, offsetX: 1000 }, canonical.position
  ), RangeError);

  const created = runtime.spawn(10, 20);
  assert.equal(created.status, MUNGIL_STATUS.OK);
  assert.notEqual(created.handle, 0);
  assert.equal(runtime.setVelocity(created.handle, 3, -2), MUNGIL_STATUS.OK);
  assert.equal(runtime.step(), MUNGIL_STATUS.OK);
  const expected = {
    status: 0, entity: { x: 13, y: 18, vx: 3, vy: -2 }
  };
  assert.deepEqual(runtime.read(created.handle), expected);

  const saved = runtime.serialize();
  assert.equal(saved.status, MUNGIL_STATUS.OK);
  assert.ok(saved.data instanceof Uint8Array);
  assert.ok(saved.data.byteLength >= 20);
  assert.ok(saved.data.byteLength <= module._mungil_wasm_save_max_size());

  assert.equal(runtime.step(), 0);
  assert.deepEqual(runtime.read(created.handle).entity, {
    x: 16, y: 16, vx: 3, vy: -2
  });
  assert.equal(runtime.deserialize(saved.data), MUNGIL_STATUS.OK);
  assert.deepEqual(runtime.read(created.handle), expected);

  const corrupted = saved.data.slice();
  corrupted[corrupted.length - 1] ^= 0x40;
  assert.equal(runtime.deserialize(corrupted), MUNGIL_STATUS.CHECKSUM);
  assert.deepEqual(runtime.read(created.handle), expected);

  assert.throws(() => runtime.spawn(1.5, 0), RangeError);
  assert.throws(() => runtime.setVelocity(created.handle, 0, 2147483648), RangeError);
  assert.equal(runtime.read(0).status, MUNGIL_STATUS.NOT_FOUND);
  assert.equal(runtime.deserialize(new ArrayBuffer(8)), MUNGIL_STATUS.ERR_ARGUMENT);
  assert.equal(runtime.deserialize(new Uint8Array(8)), MUNGIL_STATUS.FORMAT);
  assert.equal(runtime.deserialize(new Uint8Array(module._mungil_wasm_save_max_size() + 1)), MUNGIL_STATUS.BUFFER_TOO_SMALL);

  assert.equal(runtime.destroyEntity(created.handle), MUNGIL_STATUS.OK);
  assert.equal(runtime.read(created.handle).status, MUNGIL_STATUS.NOT_FOUND);
  console.log("MUNGIL WASM world + persistence smoke test: PASS");
} finally {
  runtime.dispose();
  runtime.dispose();
}

const out2 = module._malloc(8);
assert.ok(out2);
try {
  assert.equal(module._mungil_wasm_vec2_add(1, 2, 3, 4, out2, out2 + 4), MUNGIL_STATUS.OK);
  assert.equal(module.HEAPF32[out2 >>> 2], 4);
  assert.equal(module.HEAPF32[(out2 + 4) >>> 2], 6);
  const hitPtr = module._malloc(1);
  const floatPtr = module._malloc(16);
  try {
    assert.equal(module._mungil_wasm_segment2_intersect(0, 0, 2, 2, 0, 2, 2, 0,
      hitPtr, floatPtr, floatPtr + 4, floatPtr + 8, floatPtr + 12), MUNGIL_STATUS.OK);
    assert.equal(module.HEAPU8[hitPtr], 1);
    assert.equal(module.HEAPF32[floatPtr >>> 2], 1);
    assert.equal(module.HEAPF32[(floatPtr + 4) >>> 2], 1);
    assert.equal(module.HEAPF32[(floatPtr + 8) >>> 2], 0.5);
  } finally {
    module._free(hitPtr);
    module._free(floatPtr);
  }
} finally {
  module._free(out2);
}

const polygonPtr = module._malloc(5 * 2 * 4);
const insidePtr = module._malloc(1);
assert.ok(polygonPtr && insidePtr);
try {
  module.HEAPF32.set([0, 0, 4, 0, 4, 3, 2, 4, 0, 3], polygonPtr >>> 2);
  assert.equal(module._mungil_wasm_polygon2_contains_point(polygonPtr, 5, 2, 2, insidePtr), MUNGIL_STATUS.OK);
  assert.equal(module.HEAPU8[insidePtr], 1);
  assert.equal(module._mungil_wasm_polygon2_contains_point(polygonPtr, 5, 5, 2, insidePtr), MUNGIL_STATUS.OK);
  assert.equal(module.HEAPU8[insidePtr], 0);
} finally {
  module._free(polygonPtr);
  module._free(insidePtr);
}

const memoryBytes = module.HEAPU8.buffer.byteLength;
for (let i = 0; i < 64; i++) {
  const transient = new MungilWasmRuntime(module);
  const entity = transient.spawn(i, -i);
  assert.equal(entity.status, MUNGIL_STATUS.OK);
  assert.equal(transient.step(), MUNGIL_STATUS.OK);
  transient.dispose();
  transient.dispose();
}
assert.equal(module.HEAPU8.buffer.byteLength, memoryBytes);
console.log("MUNGIL WASM repeated lifecycle and fixed-memory test: PASS");


const worldPointPtr = module._malloc(48);
const worldOriginPtr = module._malloc(48);
const relativePtr = module._malloc(24);
assert.ok(worldPointPtr && worldOriginPtr && relativePtr);
const worldView = new DataView(module.HEAPU8.buffer);
try {
  assert.equal(module._mungil_wasm_world_position_from_meters(1500, -1500, 0, worldPointPtr), MUNGIL_STATUS.OK);
  assert.equal(worldView.getBigInt64(worldPointPtr, true), 1n);
  assert.equal(worldView.getBigInt64(worldPointPtr + 8, true), -2n);
  assert.equal(worldView.getFloat64(worldPointPtr + 24, true), 500);
  assert.equal(worldView.getFloat64(worldPointPtr + 32, true), 500);

  assert.equal(module._mungil_wasm_world_position_from_meters(1400, -1500, 0, worldOriginPtr), MUNGIL_STATUS.OK);
  assert.equal(module._mungil_wasm_world_position_relative(
    worldPointPtr, worldOriginPtr, 1000, relativePtr), MUNGIL_STATUS.OK);
  assert.equal(worldView.getFloat64(relativePtr, true), 100);
  assert.equal(worldView.getFloat64(relativePtr + 8, true), 0);
  assert.equal(worldView.getFloat64(relativePtr + 16, true), 0);

  worldView.setBigInt64(worldPointPtr, 101n, true);
  worldView.setBigInt64(worldOriginPtr, 100n, true);
  for (const offset of [24, 32, 40]) {
    worldView.setFloat64(worldPointPtr + offset, 0, true);
    worldView.setFloat64(worldOriginPtr + offset, 0, true);
  }
  assert.equal(module._mungil_wasm_world_position_relative(
    worldPointPtr, worldOriginPtr, Number.MAX_VALUE, relativePtr), MUNGIL_STATUS.OK);
  assert.equal(worldView.getFloat64(relativePtr, true), 1000);
  assert.equal(worldView.getFloat64(relativePtr + 8, true), 0);
  assert.equal(worldView.getFloat64(relativePtr + 16, true), 0);

  worldView.setBigInt64(worldPointPtr, 9007199254740991n, true);
  worldView.setBigInt64(worldOriginPtr, -9007199254740991n, true);
  worldView.setFloat64(relativePtr, 7, true);
  worldView.setFloat64(relativePtr + 8, 8, true);
  worldView.setFloat64(relativePtr + 16, 9, true);
  assert.equal(module._mungil_wasm_world_position_relative(
    worldPointPtr, worldOriginPtr, Number.MAX_VALUE, relativePtr), MUNGIL_STATUS.RANGE);
  assert.equal(worldView.getFloat64(relativePtr, true), 7);
  assert.equal(worldView.getFloat64(relativePtr + 8, true), 8);
  assert.equal(worldView.getFloat64(relativePtr + 16, true), 9);
  console.log("MUNGIL WASM canonical world-scale ABI smoke test: PASS");
} finally {
  module._free(worldPointPtr);
  module._free(worldOriginPtr);
  module._free(relativePtr);
}
