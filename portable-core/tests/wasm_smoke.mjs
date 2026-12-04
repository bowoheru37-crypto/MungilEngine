import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { MUNGIL_STATUS, MungilWasmRuntime } from "../web/mungil-runtime.mjs";

const modulePath = process.argv[2];
assert.ok(modulePath, "pass path to generated mungil-core.mjs");
const { default: createModule } = await import(pathToFileURL(resolve(modulePath)).href);
const module = await createModule();
const runtime = new MungilWasmRuntime(module);
try {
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
  assert.throws(() => runtime.read(0), RangeError);
  assert.throws(() => runtime.deserialize(new ArrayBuffer(8)), TypeError);

  assert.equal(runtime.destroy(created.handle), MUNGIL_STATUS.OK);
  assert.equal(runtime.read(created.handle).status, MUNGIL_STATUS.NOT_FOUND);
  console.log("MUNGIL WASM world + persistence smoke test: PASS");
} finally {
  runtime.dispose();
  runtime.dispose();
}
