import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_MIDI_BYTES,
  MAX_MIDI_NOTES,
  decodeAdpcmBytecode,
  encodeAdpcmBytecode,
  normalizeAudioSampleRate,
  parseMidiToBytecode,
} from '../engine/audio';

function makeSingleNoteMidi(): Uint8Array {
  const bytes = new Uint8Array(34);
  bytes.set([0x4d,0x54,0x68,0x64, 0,0,0,6, 0,0, 0,1, 0,96], 0);
  bytes.set([0x4d,0x54,0x72,0x6b, 0,0,0,12], 14);
  bytes.set([0,0x90,60,100, 0,0x80,60,0, 0,0xff,0x2f,0], 22);
  return bytes;
}

test('ADPCM encoder clamps hostile sample rates to the supported audio range', () => {
  assert.equal(normalizeAudioSampleRate(1), 8_000);
  assert.equal(normalizeAudioSampleRate(999_999), 96_000);
  assert.equal(normalizeAudioSampleRate(Number.NaN), 22_050);
  assert.equal(encodeAdpcmBytecode(new Int16Array([0, 1000]), 999_999).sampleRate, 96_000);
});

test('ADPCM decoder fails closed for malformed packet containers', () => {
  assert.deepEqual(decodeAdpcmBytecode(null as never), new Int16Array(0));
  assert.deepEqual(decodeAdpcmBytecode({ sampleRate: 22050, sampleCount: 4, packedNibbles: [] } as never), new Int16Array(0));
});

test('MIDI parser bounds input bytes and note allocation', () => {
  assert.equal(MAX_MIDI_BYTES, 1024 * 1024);
  assert.equal(MAX_MIDI_NOTES, 4096);
  const oversized = parseMidiToBytecode(new Uint8Array(MAX_MIDI_BYTES + 1));
  assert.equal(oversized.noteCount, 0);
  assert.equal(parseMidiToBytecode(makeSingleNoteMidi(), 0).noteCount, 0);
  const one = parseMidiToBytecode(makeSingleNoteMidi(), 1);
  assert.equal(one.noteCount, 1);
  assert.equal(one.bytecode.byteLength, 4);
  assert.equal(one.notes[0]?.note, 60);
});

test('MIDI parser uses a bounded fallback for invalid note limits', () => {
  const result = parseMidiToBytecode(makeSingleNoteMidi(), Number.NaN);
  assert.equal(result.noteCount, 1);
});
