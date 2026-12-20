import assert from 'node:assert/strict';
import test from 'node:test';
import wabtFactory from 'wabt';
import { MAX_WAT_SOURCE_CHARS, validateWatSource } from '../engine/wasm/compilerLimits';
import { readFileSync as readBrowserFsSync } from '../engine/wasm/browserFsStub';
import { inspectWasmImportsExports } from '../engine/wasm/moduleInspector';

const VALID_WAT = `(module
  (func $add (param $a i32) (param $b i32) (result i32)
    local.get $a
    local.get $b
    i32.add
  )
  (export "add" (func $add))
)`;

test('WAT source limits reject empty and oversized drafts before worker startup', () => {
  assert.throws(() => validateWatSource('  '), /WAT_SOURCE_EMPTY/);
  assert.throws(() => validateWatSource('x'.repeat(MAX_WAT_SOURCE_CHARS + 1)), /WAT_SOURCE_SIZE_LIMIT/);
  assert.equal(validateWatSource(VALID_WAT), VALID_WAT);
});

test('browser WABT filesystem boundary fails closed if the Node-only branch is reached', () => {
  assert.throws(
    () => readBrowserFsSync('unexpected.wasm'),
    /WABT_NODE_FILESYSTEM_UNAVAILABLE_IN_BROWSER/,
  );
});

test('WABT compiles WAT to a valid WebAssembly module without instantiating it', async () => {
  const wabt = await wabtFactory();
  const parsed = wabt.parseWat('test-module.wat', VALID_WAT);
  try {
    parsed.resolveNames();
    parsed.validate();
    const output = parsed.toBinary({
      log: false,
      canonicalize_lebs: true,
      relocatable: false,
      write_debug_names: true,
    });
    assert.ok(output.buffer.byteLength >= 8);
    // Materialize an owned ArrayBuffer so TypeScript's BufferSource contract
    // does not inherit the broader ArrayBufferLike type from WABT's view.
    const wasmBytes = new Uint8Array(output.buffer.byteLength);
    wasmBytes.set(output.buffer);
    assert.equal(WebAssembly.validate(wasmBytes.buffer), true);
    assert.deepEqual(inspectWasmImportsExports(wasmBytes).exports, ['add (function)']);
  } finally {
    parsed.destroy();
  }
});

test('WABT semantic validation rejects a type-invalid module', async () => {
  const wabt = await wabtFactory();
  const parsed = wabt.parseWat('invalid-type.wat', '(module (func (result i32) f32.const 1))');
  try {
    assert.throws(() => parsed.validate());
  } finally {
    parsed.destroy();
  }
});
