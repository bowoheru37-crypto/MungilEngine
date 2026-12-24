import assert from 'node:assert/strict';
import test from 'node:test';
import { parseWavPcm } from './audio.ts';
import { inspectAssetBytes } from './storage.ts';
import {
  OFFLINE_MUSIC_MAX_BYTES,
  OFFLINE_MUSIC_MODEL_ID,
  evaluateBytebeatSample,
  extractImageMusicalMood,
  planOfflineMusicComposition,
  synthesizeBytebeatWav,
  synthesizeOfflineMusicWav,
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
