import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUDIO_FX_MAX_REVERB_DECAY_SEC,
  AUDIO_FX_MAX_REVERB_WET,
  buildEqSvgPath,
  computeAudioEqResponseCurve,
  createAudioFxPresetConfig,
  normalizeAudioFxConfig,
  synthesizeReverbImpulseSamples,
} from './audioEqualizer';

test('normalizeAudioFxConfig clamps hostile values and preserves acoustic presets', () => {
  const clamped = normalizeAudioFxConfig({
    preset: 'custom',
    lowFreqHz: 99999,
    lowGainDb: -99,
    midFreqHz: 10,
    midGainDb: 50,
    midQ: Number.NaN,
    highFreqHz: 99999,
    highGainDb: 42,
    lowpassHz: 100,
    reverbDecaySec: 99,
    reverbWetMix: 9,
  });

  assert.equal(clamped.lowFreqHz, 400);
  assert.equal(clamped.lowGainDb, -12);
  assert.equal(clamped.midFreqHz, 350);
  assert.equal(clamped.midGainDb, 12);
  assert.equal(clamped.midQ, 1.1);
  assert.equal(clamped.highFreqHz, 11000);
  assert.equal(clamped.highGainDb, 12);
  assert.equal(clamped.lowpassHz, 1200);
  assert.equal(clamped.reverbDecaySec, AUDIO_FX_MAX_REVERB_DECAY_SEC);
  assert.equal(clamped.reverbWetMix, AUDIO_FX_MAX_REVERB_WET);

  const cave = createAudioFxPresetConfig('warm_cave');
  assert.equal(cave.preset, 'warm_cave');
  assert.ok(cave.lowGainDb > 0);
  assert.ok(cave.reverbDecaySec >= 2);
});

test('computeAudioEqResponseCurve models biquad EQ bands accurately and supports bypass', () => {
  const flat = createAudioFxPresetConfig('flat', { lowpassHz: 16000 });
  const flatCurve = computeAudioEqResponseCurve(flat, 48000);
  assert.ok(flatCurve.length >= 10);
  // At 1kHz, flat EQ with 16kHz lowpass should be near 0 dB
  const midPt = flatCurve.find((pt) => pt.freqHz === 950)!;
  assert.ok(Math.abs(midPt.gainDb) < 0.35);

  const bassBoost = createAudioFxPresetConfig('flat', {
    lowFreqHz: 180,
    lowGainDb: 9,
    lowpassHz: 16000,
  });
  const boostCurve = computeAudioEqResponseCurve(bassBoost, 48000);
  const subPoint = boostCurve[0]!; // 50 Hz
  const highPoint = boostCurve[boostCurve.length - 1]!; // 14000 Hz
  assert.ok(subPoint.gainDb > 6.5, `Expected bass boost at 50Hz, got ${subPoint.gainDb}`);
  assert.ok(subPoint.gainDb > highPoint.gainDb + 6);

  const bypassed = computeAudioEqResponseCurve({ ...bassBoost, enabled: false }, 48000);
  assert.ok(bypassed.every((pt) => pt.gainDb === 0));

  const svg = buildEqSvgPath(boostCurve, 280, 84);
  assert.ok(svg.linePath.startsWith('M '));
  assert.ok(svg.areaPath.endsWith(' Z'));
});

test('synthesizeReverbImpulseSamples produces bounded decaying stereo IR tails', () => {
  const ir = synthesizeReverbImpulseSamples(22050, 1.2);
  assert.equal(ir.sampleRate, 22050);
  assert.equal(ir.frameCount, Math.round(22050 * 1.2));
  assert.equal(ir.left.length, ir.frameCount);
  assert.equal(ir.right.length, ir.frameCount);

  let earlyEnergy = 0;
  let tailEnergy = 0;
  const quarter = Math.floor(ir.frameCount * 0.25);
  for (let i = 0; i < quarter; i += 1) {
    earlyEnergy += ir.left[i]! * ir.left[i]!;
  }
  for (let i = ir.frameCount - quarter; i < ir.frameCount; i += 1) {
    tailEnergy += ir.left[i]! * ir.left[i]!;
  }
  assert.ok(earlyEnergy > 0);
  assert.ok(tailEnergy < earlyEnergy * 0.05, 'Reverb tail should decay cleanly');
  assert.ok(ir.left.every((v) => Number.isFinite(v) && Math.abs(v) <= 1));
  assert.ok(ir.right.every((v) => Number.isFinite(v) && Math.abs(v) <= 1));
});
