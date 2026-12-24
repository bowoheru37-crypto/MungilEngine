import assert from 'node:assert/strict';
import test from 'node:test';
import { parseWavPcm } from './audio.ts';
import { inspectAssetBytes } from './storage.ts';
import {
  OFFLINE_MUSIC_MAX_BYTES,
  buildSpatialPcm16Wav,
  encodePcm16WavChannels,
  OFFLINE_MUSIC_MODEL_ID,
  evaluateBytebeatSample,
  extractImageMusicalMood,
  inferRetroSfxPreset,
  planOfflineMusicComposition,
  synthesizeBytebeatWav,
  synthesizeOfflineMusicWav,
  synthesizeRetroSfxWav,
} from './offlineMusicSynth.ts';

test('offline music synthesizer produces valid deterministic PCM WAV accepted by audio bus & asset storage', () => {
  const resA = synthesizeOfflineMusicWav({
    prompt: 'Loopable acoustic bamboo flute and warm marimba at 96 BPM',
    mode: 'bgm',
  });
  const resB = synthesizeOfflineMusicWav({
    prompt: 'Loopable acoustic bamboo flute and warm marimba at 96 BPM',
    mode: 'bgm',
  });

  assert.equal(resA.model, OFFLINE_MUSIC_MODEL_ID);
  assert.equal(resA.mimeType, 'audio/wav');
  assert.equal(resA.bpm, 96);
  assert.equal(resA.timbre, 'flute');
  assert.ok(resA.audioDataUrl.startsWith('data:audio/wav;base64,'));
  assert.ok(resA.byteLength > 44_000 && resA.byteLength <= OFFLINE_MUSIC_MAX_BYTES);
  assert.deepEqual(resA.audioBytes, resB.audioBytes, 'identical inputs must be deterministic');

  const decoded = parseWavPcm(resA.audioBytes);
  assert.ok(decoded, 'parseWavPcm must decode synthesized WAV');
  assert.equal(decoded.sampleRate, resA.sampleRate);
  assert.ok(decoded.samples.length > 20_000);

  let nonZeroSamples = 0;
  for (let i = 0; i < decoded.samples.length; i += 100) {
    if (decoded.samples[i] !== 0) nonZeroSamples += 1;
  }
  assert.ok(nonZeroSamples > 50, 'synthesized waveform must contain musical signal');

  const inspected = inspectAssetBytes(resA.audioBytes, `${resA.id}.wav`);
  assert.equal(inspected.ok, true);
  if (inspected.ok) {
    assert.equal(inspected.asset.kind, 'audio');
    assert.equal(inspected.asset.mime, 'audio/wav');
  }
});

test('offline music synthesizer honors modes and visual mood modulation from reference image', () => {
  const jingle = synthesizeOfflineMusicWav({
    prompt: 'Bright triumphant brass fanfare in D major',
    mode: 'jingle',
  });
  assert.equal(jingle.mode, 'jingle');
  assert.equal(jingle.timbre, 'brass');
  assert.ok(jingle.durationSec >= 2.2 && jingle.durationSec <= 4.5);

  const brightWarmRgba = new Uint8ClampedArray(16 * 16 * 4);
  const darkCoolRgba = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < 16 * 16; i += 1) {
    brightWarmRgba[i * 4] = 250;
    brightWarmRgba[i * 4 + 1] = 200;
    brightWarmRgba[i * 4 + 2] = 60;
    brightWarmRgba[i * 4 + 3] = 255;

    darkCoolRgba[i * 4] = 18;
    darkCoolRgba[i * 4 + 1] = 28;
    darkCoolRgba[i * 4 + 2] = i % 2 === 0 ? 120 : 25;
    darkCoolRgba[i * 4 + 3] = 255;
  }

  const moodWarm = extractImageMusicalMood(16, 16, brightWarmRgba);
  const moodCool = extractImageMusicalMood(16, 16, darkCoolRgba);
  assert.ok(moodWarm.brightness > moodCool.brightness);
  assert.ok(moodWarm.warmth > moodCool.warmth);

  const planWarm = planOfflineMusicComposition({
    prompt: 'Adventure archipelago theme',
    mode: 'bgm',
    sourceImage: { width: 16, height: 16, rgba: brightWarmRgba },
  });
  const planCool = planOfflineMusicComposition({
    prompt: 'Adventure archipelago theme',
    mode: 'bgm',
    sourceImage: { width: 16, height: 16, rgba: darkCoolRgba },
  });

  assert.notEqual(planWarm.seed, planCool.seed);
  assert.notEqual(planWarm.keyLabel, planCool.keyLabel);
});

test('Bytebeat DSP synthesizer generates bounded 0..255 samples and valid PCM WAV buffers across all formulas', () => {
  const formulas = ['sierpinski_harmony', 'ancient_automaton', 'cosmic_pulse', 'glitch_matrix'] as const;
  for (const formula of formulas) {
    const sample = evaluateBytebeatSample(1024, formula);
    assert.ok(Number.isInteger(sample) && sample >= 0 && sample <= 255);

    const wav = synthesizeBytebeatWav({ formula, durationSec: 0.6, sampleRate: 11025 });
    assert.equal(wav.mimeType, 'audio/wav');
    assert.ok(wav.audioDataUrl.startsWith('data:audio/wav;base64,'));
    const decoded = parseWavPcm(wav.audioBytes);
    assert.ok(decoded && decoded.samples.length >= 6000);
    const inspected = inspectAssetBytes(wav.audioBytes, `bytebeat_${formula}.wav`);
    assert.equal(inspected.ok, true);
  }
});

test('same music prompt with distinct variationSeeds yields broad musical diversity while honoring explicit locks', () => {
  const prompt = 'Mystic lantern temple adventure theme';
  const plans = Array.from({ length: 12 }, (_, idx) =>
    planOfflineMusicComposition({ prompt, mode: 'bgm', variationSeed: 100 + idx * 17 })
  );
  assert.ok(new Set(plans.map((p) => p.keyLabel)).size >= 4);
  assert.ok(new Set(plans.map((p) => p.timbre)).size >= 3);
  assert.ok(new Set(plans.map((p) => p.drumStyle)).size >= 3);
  assert.ok(new Set(plans.map((p) => p.form)).size >= 2);
  assert.ok(new Set(plans.map((p) => p.bpm)).size >= 4);

  const locked = planOfflineMusicComposition({
    prompt: 'Heroic flute theme at 112 BPM in D Major',
    mode: 'bgm',
    variationSeed: 777,
  });
  assert.equal(locked.timbre, 'flute');
  assert.equal(locked.bpm, 112);
  assert.equal(locked.keyLabel, 'D Major');

  const takeA = synthesizeOfflineMusicWav({ prompt, mode: 'bgm', variationSeed: 301 });
  const takeB = synthesizeOfflineMusicWav({ prompt, mode: 'bgm', variationSeed: 302 });
  const takeAReplay = synthesizeOfflineMusicWav({ prompt, mode: 'bgm', variationSeed: 301 });
  assert.deepEqual(takeA.audioBytes, takeAReplay.audioBytes);
  assert.notDeepEqual(takeA.audioBytes, takeB.audioBytes);
});

test('GenQ spatial audio export writes bounded stereo PCM and extensible 5.1 WAV headers', () => {
  const left = new Float32Array([1, -1, 0.25, Number.NaN]);
  const right = new Float32Array([-1, 1, -0.25, Number.POSITIVE_INFINITY]);
  const stereo = encodePcm16WavChannels([left, right], 22050);
  const stereoView = new DataView(stereo.buffer, stereo.byteOffset, stereo.byteLength);
  assert.equal(stereoView.getUint16(20, true), 1);
  assert.equal(stereoView.getUint16(22, true), 2);
  assert.equal(stereoView.getUint16(32, true), 4);
  assert.equal(stereoView.getUint32(40, true), left.length * 4);
  assert.equal(stereo.byteLength, 44 + left.length * 4);

  const channels = Array.from({ length: 6 }, (_, index) =>
    new Float32Array([index / 6, -index / 6, 0.1, 0]),
  );
  const surround = encodePcm16WavChannels(channels, 22050);
  const surroundView = new DataView(surround.buffer, surround.byteOffset, surround.byteLength);
  assert.equal(surroundView.getUint16(20, true), 0xfffe);
  assert.equal(surroundView.getUint16(22, true), 6);
  assert.equal(surroundView.getUint16(32, true), 12);
  assert.equal(surroundView.getUint32(40, true), 0x3f);
  assert.equal(surroundView.getUint32(64, true), channels[0]!.length * 12);
  assert.equal(surround.byteLength, 68 + channels[0]!.length * 12);
});

test('GenQ spatial upmixer produces deterministic stereo, binaural and 5.1 output within the mobile byte budget', () => {
  const left = Float32Array.from({ length: 256 }, (_, i) => Math.sin(i * 0.07) * 0.4);
  const right = Float32Array.from({ length: 256 }, (_, i) => Math.cos(i * 0.05) * 0.3);
  for (const mode of ['stereo', 'binaural', 'surround-5.1'] as const) {
    const a = buildSpatialPcm16Wav(left, right, 22050, mode, 35);
    const b = buildSpatialPcm16Wav(left, right, 22050, mode, 35);
    assert.deepEqual(a, b);
    assert.ok(a.byteLength <= OFFLINE_MUSIC_MAX_BYTES);
    assert.equal(new DataView(a.buffer, a.byteOffset, a.byteLength).getUint32(0, false), 0x52494646);
  }
  assert.throws(() => encodePcm16WavChannels([left, new Float32Array(2)]), /PCM_CHANNEL_LENGTH_MISMATCH/);
  assert.throws(() => buildSpatialPcm16Wav(left, new Float32Array(2), 22050, 'stereo'), /INVALID_SPATIAL_AUDIO_INPUT/);
});

test('GenQ arcade SFX presets are deterministic, seed-sensitive and valid WAV assets', () => {
  const presets = ['coin', 'laser', 'jump', 'explosion', 'powerup', 'hit', 'select', 'fanfare'] as const;
  for (const preset of presets) {
    const first = synthesizeRetroSfxWav(preset, 101);
    const replay = synthesizeRetroSfxWav(preset, 101);
    const alternate = synthesizeRetroSfxWav(preset, 102);
    assert.deepEqual(first.audioBytes, replay.audioBytes);
    assert.notDeepEqual(first.audioBytes, alternate.audioBytes);
    assert.equal(first.mimeType, 'audio/wav');
    assert.ok(first.audioBytes.byteLength <= OFFLINE_MUSIC_MAX_BYTES);
    assert.ok(first.audioDataUrl.startsWith('data:audio/wav;base64,'));
    const decoded = parseWavPcm(first.audioBytes);
    assert.ok(decoded);
    assert.ok(decoded.samples.some((sample) => sample !== 0));
  }
});


test('offline SFX prompt classification preserves event-specific responsibilities', () => {
  assert.equal(inferRetroSfxPreset('SFX energy_pickup: short bright energy chime'), 'coin');
  assert.equal(inferRetroSfxPreset('SFX jump: a soft mechanical jump cue'), 'jump');
  assert.equal(inferRetroSfxPreset('Laser blaster projectile shot'), 'laser');
  assert.equal(inferRetroSfxPreset('Repair station upgrade power-up confirmation'), 'powerup');
  assert.equal(inferRetroSfxPreset('Boss defeated victory fanfare'), 'fanfare');
  assert.equal(inferRetroSfxPreset('A bomb explosion blast'), 'explosion');
  assert.equal(inferRetroSfxPreset('Menu button click select'), 'select');
  assert.equal(inferRetroSfxPreset('Sword strike impact attack'), 'hit');
  assert.equal(inferRetroSfxPreset('generic impact effect'), 'hit');
});

