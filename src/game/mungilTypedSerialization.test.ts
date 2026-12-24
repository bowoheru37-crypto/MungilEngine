import assert from 'node:assert/strict';
import test from 'node:test';
import { compileMungilSource, MUNGIL_PRESET_PROGRAMS } from '../engine/mungilLang.ts';
import {
  MUNGIL_TYPED_BUNDLE_VERSION,
  decodeBytesBase64,
  deserializeTypedProgramBundle,
  encodeBytesBase64,
  serializeTypedProgramBundle,
  verifyTypedBundleRoundTrip,
} from '../engine/mungilTypedSerialization.ts';

const MULTI_FN_SOURCE = `
module gameplay.combat_math
capability emit

fn scale_damage(base: i32, mult: q8) -> i32 {
  let scaled: q8 = to_q8(base) *q mult
  return from_q8(scaled)
}

fn is_crit(val: i32) -> bool {
  return val >= 20
}

fn main() -> i32 {
  let dmg: i32 = scale_damage(16, 1.5q)
  if is_crit(dmg) {
    emit(dmg)
  }
  return dmg
}
`;

test('base64 encode/decode round-trips arbitrary binary bytes and rejects malformed input', () => {
  const sample = new Uint8Array([0, 1, 2, 127, 128, 254, 255, 42]);
  const b64 = encodeBytesBase64(sample);
  const decoded = decodeBytesBase64(b64);
  assert.ok(decoded);
  assert.deepEqual(Array.from(decoded), Array.from(sample));
  assert.deepEqual(Array.from(decodeBytesBase64(` ${b64.slice(0, 4)}\n${b64.slice(4)} `) ?? []), Array.from(sample));
  assert.equal(decodeBytesBase64(''), null);
  assert.equal(decodeBytesBase64('***not-base64***'), null);
  assert.equal(decodeBytesBase64('abc'), null);
});

test('serializes and deserializes multi-function typed Mungil program with exact signature and IR parity', () => {
  const compiled = compileMungilSource(MULTI_FN_SOURCE, { optimize: false });
  assert.equal(compiled.ok, true);
  assert.ok(compiled.ir);

  const serialized = serializeTypedProgramBundle(compiled, { includeMgc1: true });
  assert.equal(serialized.ok, true);
  if (!serialized.ok) return;

  assert.equal(serialized.bundle.bundleVersion, MUNGIL_TYPED_BUNDLE_VERSION);
  assert.equal(serialized.bundle.moduleName, 'gameplay.combat_math');
  assert.equal(serialized.bundle.functions.length, 3);
  assert.equal(
    serialized.bundle.functions[0]?.signatureText,
    'fn scale_damage(base: i32, mult: q8) -> i32'
  );
  assert.equal(
    serialized.bundle.functions[1]?.signatureText,
    'fn is_crit(val: i32) -> bool'
  );
  assert.equal(serialized.bundle.functions[2]?.isEntry, true);

  const restored = deserializeTypedProgramBundle(serialized.json);
  assert.equal(restored.ok, true);
  if (!restored.ok) return;
  assert.equal(restored.bundle.checksum, serialized.bundle.checksum);
  assert.equal(restored.bundle.functions.length, 3);

  const roundTrip = verifyTypedBundleRoundTrip(MULTI_FN_SOURCE, { optimize: false });
  assert.equal(roundTrip.ok, true);
  assert.equal(roundTrip.originalExec?.returnValue, 24);
  assert.equal(roundTrip.restoredExec?.returnValue, 24);
});

test('all built-in Mungil presets pass full typed bundle + MGC1 round-trip verification', () => {
  for (const preset of MUNGIL_PRESET_PROGRAMS) {
    const report = verifyTypedBundleRoundTrip(preset.source, { optimize: true });
    assert.equal(report.ok, true, `Preset ${preset.id} failed round-trip: ${report.reason}`);
    assert.ok(report.functionCount >= 1);
    assert.ok(report.checksum && /^[0-9a-f]{8}$/.test(report.checksum));
    if (report.sizeReport) {
      assert.ok(report.mgc1Verified, `Preset ${preset.id} MGC1 parity mismatch`);
      assert.ok(report.sizeReport.mgc1Bytes <= report.sizeReport.mbin2Bytes);
    }
  }
});

test('deserializer fails closed on tampered checksum, prototype pollution, and disallowed capabilities', () => {
  const compiled = compileMungilSource(MUNGIL_PRESET_PROGRAMS[0]!.source, { optimize: true });
  const serialized = serializeTypedProgramBundle(compiled);
  assert.equal(serialized.ok, true);
  if (!serialized.ok) return;

  // 1) Tampered checksum
  const tamperedChecksum = serialized.json.replace(serialized.bundle.checksum, 'deadbeef');
  const r1 = deserializeTypedProgramBundle(tamperedChecksum);
  assert.equal(r1.ok, false);
  if (!r1.ok) assert.equal(r1.error, 'TYPED_BUNDLE_CHECKSUM_MISMATCH');

  // 2) Prototype pollution key in raw JSON
  const polluted = '{"__proto__":{"polluted":true},"bundleVersion":"1.0.0"}';
  const r2 = deserializeTypedProgramBundle(polluted);
  assert.equal(r2.ok, false);
  if (!r2.ok) assert.equal(r2.error, 'TYPED_BUNDLE_FORBIDDEN_KEY_IN_JSON');

  // 3) Disallowed capability enforcement on deserialize
  const r3 = deserializeTypedProgramBundle(serialized.json, { allowedCapabilities: [] });
  if (serialized.bundle.capabilitiesUsed.length > 0) {
    assert.equal(r3.ok, false);
    if (!r3.ok) assert.equal(r3.error, 'TYPED_BUNDLE_IR_VERIFICATION_FAILED');
  }
});
