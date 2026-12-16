import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BoundedAudioVoicePool,
  MAX_AUDIO_VOICES,
  MAX_MIDI_BYTES,
  MAX_MIDI_NOTES,
  createMungilAudioBus,
  decodeAdpcmBytecode,
  encodeAdpcmBytecode,
  normalizeAudioSampleRate,
  parseMidiToBytecode,
  parseWavPcm,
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

test('BoundedAudioVoicePool caps concurrent voices at MAX_AUDIO_VOICES and tracks drops', () => {
  const pool = new BoundedAudioVoicePool(MAX_AUDIO_VOICES);
  for (let i = 0; i < MAX_AUDIO_VOICES; i++) {
    assert.equal(pool.tryAcquire(), true);
  }
  assert.equal(pool.activeVoices, MAX_AUDIO_VOICES);
  assert.equal(pool.tryAcquire(), false);
  assert.equal(pool.droppedVoices, 1);
  pool.release();
  assert.equal(pool.activeVoices, MAX_AUDIO_VOICES - 1);
  pool.reset();
  assert.equal(pool.activeVoices, 0);
});

test('parseWavPcm decodes 16-bit RIFF WAVE cleanly and rejects invalid buffers', () => {
  assert.equal(parseWavPcm(new Uint8Array(10)), null);
  const wav = new Uint8Array(48);
  const view = new DataView(wav.buffer);
  wav.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  view.setUint32(4, 40, true);
  wav.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
  wav.set([0x66, 0x6d, 0x74, 0x20], 12); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 22050, true);
  view.setUint16(34, 16, true);
  wav.set([0x64, 0x61, 0x74, 0x61], 36); // data
  view.setUint32(40, 4, true);
  view.setInt16(44, 1234, true);
  view.setInt16(46, -1234, true);

  const parsed = parseWavPcm(wav);
  assert.ok(parsed);
  assert.equal(parsed.sampleRate, 22050);
  assert.deepEqual(Array.from(parsed.samples), [1234, -1234]);
});

test('createMungilAudioBus manages WebAudio lifecycle, voice pooling, compressor, mute/chapter/style, and dispose', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const createdOscillators: Array<{ onended: (() => void) | null; disconnected: boolean }> = [];
  let closedCount = 0;

  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined,
    setTargetAtTime: () => undefined,
  });

  class FakeAudioContext {
    state: AudioContextState = 'running';
    currentTime = 0;
    sampleRate = 48_000;
    destination = {};
    createGain = () => ({ gain: makeParam(1), connect: () => undefined, disconnect: () => undefined });
    createDynamicsCompressor = () => ({
      threshold: makeParam(),
      knee: makeParam(),
      ratio: makeParam(),
      attack: makeParam(),
      release: makeParam(),
      connect: () => undefined,
      disconnect: () => undefined,
    });
    createStereoPanner = () => ({ pan: makeParam(), connect: () => undefined, disconnect: () => undefined });
    createOscillator = () => {
      const osc = {
        type: 'sine' as OscillatorType,
        frequency: makeParam(440),
        connect: () => undefined,
        disconnect: () => { osc.disconnected = true; },
        start: () => undefined,
        stop: () => undefined,
        onended: null as (() => void) | null,
        disconnected: false,
      };
      createdOscillators.push(osc);
      return osc;
    };
    resume = async () => { this.state = 'running'; };
    suspend = async () => { this.state = 'suspended'; };
    close = async () => { closedCount += 1; this.state = 'closed'; };
  }

  (globalThis as { window?: unknown }).window = {
    AudioContext: FakeAudioContext,
    setInterval: () => 1,
    clearInterval: () => undefined,
  };

  try {
    const bus = createMungilAudioBus();
    bus.unlock();
    assert.equal(bus.getStats().compressorActive, true);
    assert.equal(bus.getStats().state, 'running');

    bus.setStyleTheme('cyberpunk');
    assert.equal(bus.getStyleTheme(), 'cyberpunk');
    bus.setChapter(3);

    // Exhaust voice pool deterministically (16 active max)
    for (let i = 0; i < MAX_AUDIO_VOICES + 3; i++) {
      bus.playGateOpen();
    }
    assert.equal(bus.getStats().activeVoices, MAX_AUDIO_VOICES);
    assert.equal(bus.getStats().droppedVoices, 3);

    // Finish one oscillator -> releases voice & disconnects nodes cleanly
    createdOscillators[0]?.onended?.();
    assert.equal(createdOscillators[0]?.disconnected, true);
    assert.equal(bus.getStats().activeVoices, MAX_AUDIO_VOICES - 1);

    assert.equal(bus.toggleMuted(), true);
    assert.equal(bus.isMuted(), true);
    bus.suspend();
    bus.resume();
    bus.dispose();
    bus.dispose(); // idempotent
    assert.equal(closedCount, 1);
    assert.equal(bus.getStats().state, 'uninitialized');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('createMungilAudioBus builds EQ BiquadFilterNode chain + ConvolverNode reverb and updates decay/gains cleanly', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const createdFilters: Array<{ type: BiquadFilterType; frequency: { value: number }; gain: { value: number }; Q: { value: number }; disconnected: boolean }> = [];
  const createdConvolvers: Array<{ buffer: AudioBuffer | null; disconnected: boolean }> = [];

  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime(v: number) {
      this.value = v;
    },
    exponentialRampToValueAtTime(v: number) {
      this.value = v;
    },
    setTargetAtTime(v: number) {
      this.value = v;
    },
  });

  class FakeEqContext {
    state: AudioContextState = 'running';
    currentTime = 0;
    sampleRate = 24_000;
    destination = {};
    createGain = () => ({ gain: makeParam(1), connect: () => undefined, disconnect: () => undefined });
    createBiquadFilter = () => {
      const node = {
        type: 'lowshelf' as BiquadFilterType,
        frequency: makeParam(350),
        gain: makeParam(0),
        Q: makeParam(1),
        disconnected: false,
        connect: () => undefined,
        disconnect: () => {
          node.disconnected = true;
        },
      };
      createdFilters.push(node);
      return node;
    };
    createConvolver = () => {
      const conv = {
        buffer: null as AudioBuffer | null,
        disconnected: false,
        connect: () => undefined,
        disconnect: () => {
          conv.disconnected = true;
        },
      };
      createdConvolvers.push(conv);
      return conv;
    };
    createBuffer = (channels: number, length: number, sampleRate: number) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData: (idx: number) => data[idx]!,
        copyToChannel: (src: Float32Array, idx: number) => {
          data[idx]!.set(src);
        },
      };
    };
    createOscillator = () => ({
      type: 'sine' as OscillatorType,
      frequency: makeParam(440),
      connect: () => undefined,
      disconnect: () => undefined,
      start: () => undefined,
      stop: () => undefined,
      onended: null,
    });
    resume = async () => { this.state = 'running'; };
    suspend = async () => { this.state = 'suspended'; };
    close = async () => { this.state = 'closed'; };
  }

  (globalThis as { window?: unknown }).window = {
    AudioContext: FakeEqContext,
    setInterval: () => 1,
    clearInterval: () => undefined,
  };

  try {
    const bus = createMungilAudioBus();
    bus.unlock();

    assert.equal(createdFilters.length, 4);
    assert.equal(createdConvolvers.length, 1);
    assert.ok(createdConvolvers[0]!.buffer);
    const initialIrFrames = createdConvolvers[0]!.buffer!.length;
    assert.equal(bus.getStats().audioFxActive, true);
    assert.equal(bus.getStats().reverbActive, true);

    const updated = bus.setAudioFxConfig({
      preset: 'custom',
      lowGainDb: 7.5,
      midGainDb: -4.0,
      reverbDecaySec: 2.5,
      reverbWetMix: 0.5,
    });
    assert.equal(updated.lowGainDb, 7.5);
    assert.equal(createdFilters[0]!.gain.value, 7.5);
    assert.equal(createdFilters[1]!.gain.value, -4.0);
    assert.ok(createdConvolvers[0]!.buffer!.length > initialIrFrames);

    bus.dispose();
    assert.ok(createdFilters.every((f) => f.disconnected));
    assert.equal(createdConvolvers[0]!.disconnected, true);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

