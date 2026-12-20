import assert from 'node:assert/strict';
import test from 'node:test';
import {
  POLYGLOT_LANGUAGE_TARGETS,
  resolvePolyglotTargetForCapability,
} from './mungilPluginBridge.ts';

test('polyglot catalog distinguishes implemented core from planned language SDKs', () => {
  const byId = new Map(POLYGLOT_LANGUAGE_TARGETS.map((target) => [target.id, target]));
  for (const id of ['python', 'lua', 'go', 'rust', 'cpp', 'csharp', 'swift'] as const) {
    const target = byId.get(id);
    assert.ok(target, `missing target ${id}`);
    assert.equal(target.bindingStatus, 'planned', `${id} must not be advertised as shipped`);
    assert.equal(target.bindingStrategy, 'c-abi');
    assert.equal(target.executionModel, 'native-ffi');
  }
  assert.equal(byId.get('mungil')?.bindingStatus, 'implemented-core');
  assert.equal(byId.get('wasm')?.bindingStatus, 'implemented-core');
  assert.equal(byId.get('kotlin')?.bindingStatus, 'host-integration');
  assert.equal(byId.get('java')?.bindingStrategy, 'jni');
  assert.equal(byId.get('java')?.executionModel, 'android-jvm');
});

test('polyglot capability resolver identifies requested host language bindings', () => {
  assert.equal(resolvePolyglotTargetForCapability('Python ctypes SDK').id, 'python');
  assert.equal(resolvePolyglotTargetForCapability('LuaJIT game scripting').id, 'lua');
  assert.equal(resolvePolyglotTargetForCapability('Go cgo server').id, 'go');
  assert.equal(resolvePolyglotTargetForCapability('Rust FFI').id, 'rust');
  assert.equal(resolvePolyglotTargetForCapability('C++ RAII wrapper').id, 'cpp');
  assert.equal(resolvePolyglotTargetForCapability('C# .NET').id, 'csharp');
  assert.equal(resolvePolyglotTargetForCapability('Swift native').id, 'swift');
  assert.equal(resolvePolyglotTargetForCapability('Java JNI').id, 'java');
});
