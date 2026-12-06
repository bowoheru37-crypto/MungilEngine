import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectWasmImportsExports, inspectWasmSections } from '../engine/wasm/moduleInspector';

const HEADER = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];

function moduleBytes(...sections: number[]): Uint8Array {
  return new Uint8Array([...HEADER, ...sections]);
}

test('WASM section inspector reports standard and custom section boundaries', () => {
  const bytes = moduleBytes(
    0x00, 0x05, 0x04, 0x6e, 0x61, 0x6d, 0x65,
    0x01, 0x04, 0x01, 0x60, 0x00, 0x00
  );
  const sections = inspectWasmSections(bytes);
  assert.equal(sections.length, 2);
  assert.deepEqual(sections[0], {
    id: 0, name: 'Custom', offset: 8, size: 5, customName: 'name',
  });
  assert.deepEqual(sections[1], {
    id: 1, name: 'Type', offset: 15, size: 4,
  });
});

test('WASM section inspector rejects invalid headers and unsupported versions', () => {
  assert.throws(() => inspectWasmSections(new Uint8Array([0, 1, 2])), /WASM_HEADER_TRUNCATED/);
  assert.throws(() => inspectWasmSections(new Uint8Array([0xff, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])), /WASM_MAGIC_INVALID/);
  assert.throws(() => inspectWasmSections(new Uint8Array([...HEADER.slice(0, 4), 2, 0, 0, 0])), /WASM_VERSION_UNSUPPORTED/);
});

test('WASM section inspector bounds lengths, LEB128 values and section identifiers', () => {
  assert.throws(() => inspectWasmSections(moduleBytes(0x01, 0x10, 0x00)), /WASM_SECTION_OUT_OF_BOUNDS/);
  assert.throws(() => inspectWasmSections(moduleBytes(0x01, 0x80)), /WASM_SECTION_LENGTH_TRUNCATED/);
  assert.throws(() => inspectWasmSections(moduleBytes(0x0e, 0x00)), /WASM_SECTION_ID_INVALID/);
  assert.throws(() => inspectWasmSections(moduleBytes(0x01, 0x80, 0x80, 0x80, 0x80, 0x10)), /WASM_LEB128_U32_OVERFLOW/);
});

test('WASM custom section names must be bounded UTF-8 strings inside the section', () => {
  assert.throws(() => inspectWasmSections(moduleBytes(0x00, 0x02, 0x03, 0x61, 0x62)), /WASM_CUSTOM_SECTION_NAME_INVALID/);
  assert.throws(() => inspectWasmSections(moduleBytes(0x00, 0x02, 0x01, 0xff)), /WASM_CUSTOM_SECTION_NAME_INVALID/);
});


test('WASM metadata inspector reads bounded import and export names without module instantiation', () => {
  const bytes = moduleBytes(
    0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,
    0x02, 0x0b, 0x01, 0x03, 0x65, 0x6e, 0x76, 0x03, 0x61, 0x64, 0x64, 0x00, 0x00,
    0x07, 0x07, 0x01, 0x03, 0x72, 0x75, 0x6e, 0x00, 0x00
  );
  const ownedBytes = new Uint8Array(bytes.byteLength);
  ownedBytes.set(bytes);
  assert.equal(WebAssembly.validate(ownedBytes.buffer), true);
  assert.deepEqual(inspectWasmImportsExports(bytes), {
    imports: ['env.add (function)'],
    exports: ['run (function)'],
  });
});

test('WASM metadata inspector bounds vectors and rejects malformed UTF-8 names', () => {
  assert.throws(
    () => inspectWasmImportsExports(moduleBytes(0x02, 0x02, 0x81, 0x10)),
    /WASM_IMPORT_COUNT_LIMIT/
  );
  assert.throws(
    () => inspectWasmImportsExports(moduleBytes(0x02, 0x07, 0x01, 0x01, 0xff, 0x01, 0x61, 0x00, 0x00)),
    /WASM_METADATA_NAME_INVALID_UTF8/
  );
});
