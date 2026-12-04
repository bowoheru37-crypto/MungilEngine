import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { MungilWasmRuntime } from "../web/mungil-runtime.mjs";

const modulePath = process.argv[2];
assert.ok(modulePath, "pass path to generated mungil-core.mjs");
const { default: createModule } = await import(pathToFileURL(resolve(modulePath)).href);
const module = await createModule();
const runtime = new MungilWasmRuntime(module);
try {
  const created = runtime.spawn(10, 20);
  assert.equal(created.status, 0);
  assert.notEqual(created.handle, 0);
  assert.equal(runtime.setVelocity(created.handle, 3, -2), 0);
  assert.equal(runtime.step(), 0);
  assert.deepEqual(runtime.read(created.handle), {
    status: 0, entity: { x: 13, y: 18, vx: 3, vy: -2 }
  });
  assert.equal(runtime.destroy(created.handle), 0);
  assert.equal(runtime.read(created.handle).status, 3);
  console.log("MUNGIL WASM smoke test: PASS");
} finally {
  runtime.dispose();
  runtime.dispose();
}
