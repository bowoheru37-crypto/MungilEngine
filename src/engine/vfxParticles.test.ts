import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoundedParticlePool,
  ConfigurableParticleEmitter,
  PARTICLE_PRESET_CONFIGS,
  createParticlePresetConfig,
  normalizeParticleConfig,
  parseHexColorRgb,
} from './vfxParticles';

test('createParticlePresetConfig produces distinct Sparks, Dust, and Magic Aura defaults', () => {
  const sparks = createParticlePresetConfig('sparks');
  const dust = createParticlePresetConfig('dust');
  const aura = createParticlePresetConfig('magic_aura');

  assert.equal(sparks.preset, 'sparks');
  assert.equal(sparks.anchor, 'player');
  assert.ok(sparks.gravity < 0, 'sparks should fall with negative gravity');

  assert.equal(dust.preset, 'dust');
  assert.equal(dust.anchor, 'ambient');
  assert.equal(dust.swirl, 0.35);

  assert.equal(aura.preset, 'magic_aura');
  assert.equal(aura.anchor, 'player');
  assert.ok(aura.swirl >= 1.5, 'magic aura should swirl visibly');
  assert.equal(PARTICLE_PRESET_CONFIGS.sparks.colorHex, sparks.colorHex);
});

test('normalizeParticleConfig clamps unsafe values and sanitizes hex color', () => {
  const normalized = normalizeParticleConfig({
    enabled: false,
    preset: 'sparks',
    anchor: 'hearth',
    ratePerSec: 999,
    speed: -5,
    spreadRadius: 100,
    pointSize: 99,
    gravity: -999,
    swirl: 99,
    colorHex: 'not-a-color',
    maxParticles: 999,
  });

  assert.equal(normalized.enabled, false);
  assert.equal(normalized.preset, 'sparks');
  assert.equal(normalized.anchor, 'hearth');
  assert.equal(normalized.ratePerSec, 60);
  assert.equal(normalized.speed, 0.1);
  assert.equal(normalized.spreadRadius, 5.0);
  assert.equal(normalized.pointSize, 1.25);
  assert.equal(normalized.gravity, -8);
  assert.equal(normalized.swirl, 6);
  assert.equal(normalized.maxParticles, 192);
  assert.equal(normalized.colorHex, PARTICLE_PRESET_CONFIGS.sparks.colorHex);

  assert.deepEqual(parseHexColorRgb('#ff8800', [1, 1, 1]), [1, 136 / 255, 0]);
  assert.deepEqual(parseHexColorRgb('bad', [0, 1, 0]), [0, 1, 0]);
});

test('ConfigurableParticleEmitter respects bounded tier cap and updates motion deterministically', () => {
  const pool = new BoundedParticlePool(128);
  const emitter = new ConfigurableParticleEmitter();
  const sparksConfig = createParticlePresetConfig('sparks');

  emitter.triggerBurst(pool, 10, 2, -5, sparksConfig, 16, 64);
  assert.equal(pool.getActiveCount(), 16);

  const firstLifeBefore = pool.life[0]!;
  emitter.step(pool, 0.05, 10, 2, -5, { ...sparksConfig, ratePerSec: 0 }, 64);
  assert.ok(pool.life[0]! < firstLifeBefore, 'step must age active particles');
  assert.ok(Number.isFinite(pool.pos[0]) && Number.isFinite(pool.pos[1]));

  // Verify continuous + burst emission respects tierMaxCap (e.g. Tier-0 cap 64)
  pool.clear();
  for (let i = 0; i < 40; i++) {
    emitter.step(pool, 0.08, 0, 2, 0, { ...sparksConfig, ratePerSec: 60 }, 64);
  }
  assert.ok(pool.getActiveCount() <= 64, 'active particles must remain capped at 64');
  assert.ok(pool.getActiveCount() > 0, 'continuous emitter should spawn particles over steps');

  // When disabled, continuous emission does not spawn new particles
  pool.clear();
  emitter.step(pool, 0.25, 0, 2, 0, { ...sparksConfig, enabled: false, ratePerSec: 40 }, 64);
  assert.equal(pool.getActiveCount(), 0);
});

test('BoundedParticlePool guards NaN capacity, duration, and burst count cleanly', () => {
  const pool = new BoundedParticlePool(Number.NaN);
  assert.equal(pool.capacity, 64);

  pool.spawnParticleRgb(1, 0.5, 0.2, 0, 1, 0, 0, 1, 0, Number.NaN, Number.NaN);
  assert.equal(pool.getActiveCount(), 1);
  assert.ok(Number.isFinite(pool.life[0]) && pool.life[0]! >= 0.15);

  pool.clear();
  pool.spawnBurst('spark', 0, 1, 0, Number.NaN, 2, Number.NaN);
  assert.equal(pool.getActiveCount(), 8);
});
