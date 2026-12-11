import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PLAYABLE_WORLD_PROMPT_CHARS,
  MAX_PLAYABLE_WORLD_REF_IMAGE_BYTES,
  applyWorldTextImpulse,
  buildGenieWorldSetupEvent,
  createOfflineWorldState,
  deriveWorldAtmosphereSpec,
  normalizePlayableWorldRequest,
  stepOfflineWorldState,
  toTrainedGenieActionKey,
} from './playableWorld.ts';

test('normalizePlayableWorldRequest enforces prompt bounds and 45 KB reference image limit', () => {
  const empty = normalizePlayableWorldRequest({ prompt: '   ' });
  assert.equal(empty.ok, false);

  const tooLong = normalizePlayableWorldRequest({ prompt: 'a'.repeat(MAX_PLAYABLE_WORLD_PROMPT_CHARS + 1) });
  assert.equal(tooLong.ok, false);

  const tinyJpegBase64 = Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64');
  const valid = normalizePlayableWorldRequest({
    prompt: 'Bamboo forest twilight',
    referenceImageBase64: `data:image/jpeg;base64,${tinyJpegBase64}`,
    referenceImageMimeType: 'image/jpeg',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.prompt, 'Bamboo forest twilight');
    assert.equal(valid.value.referenceImageBase64, tinyJpegBase64);
  }

  const oversizedBytes = Buffer.alloc(MAX_PLAYABLE_WORLD_REF_IMAGE_BYTES + 256, 0x41).toString('base64');
  const rejected = normalizePlayableWorldRequest({
    prompt: 'Bamboo forest',
    referenceImageBase64: oversizedBytes,
    referenceImageMimeType: 'image/jpeg',
  });
  assert.equal(rejected.ok, false);
  if (!rejected.ok) {
    assert.equal(rejected.code, 'WORLD_IMAGE_TOO_LARGE');
  }
});

test('buildGenieWorldSetupEvent produces canonical protobuf JSON without nested type fields', () => {
  const tinyPngBase64 = Buffer.from([137, 80, 78, 71]).toString('base64');
  const evt = buildGenieWorldSetupEvent({
    prompt: 'Crystal canyon at dawn',
    referenceImageBase64: tinyPngBase64,
    referenceImageMimeType: 'image/jpeg',
  });

  assert.equal(evt.event_type, 'world_setup');
  assert.equal(evt.world_prompt.text, 'Crystal canyon at dawn');
  assert.equal('type' in evt.world_prompt, false);
  assert.ok(evt.reference_image);
  assert.equal(evt.reference_image?.mime_type, 'image/jpeg');
  assert.equal(evt.reference_image?.data, tinyPngBase64);
  assert.equal('type' in evt.reference_image!, false);
});

test('toTrainedGenieActionKey maps only trained movement keys', () => {
  assert.equal(toTrainedGenieActionKey('KeyW'), 'key_w');
  assert.equal(toTrainedGenieActionKey('KeyS'), 'key_s');
  assert.equal(toTrainedGenieActionKey('ArrowUp'), 'arrow_up');
  assert.equal(toTrainedGenieActionKey('ArrowRight'), 'arrow_right');
  assert.equal(toTrainedGenieActionKey('KeyE'), null);
  assert.equal(toTrainedGenieActionKey('Space'), null);
});

test('OfflinePlayableWorld state responds deterministically to steering and text impulses', () => {
  const rgbaHint = new Uint8ClampedArray(64 * 4);
  for (let i = 0; i < 64; i++) {
    rgbaHint[i * 4] = i < 32 ? 20 : 80;
    rgbaHint[i * 4 + 1] = 140;
    rgbaHint[i * 4 + 2] = 190;
    rgbaHint[i * 4 + 3] = 255;
  }
  const atmo = deriveWorldAtmosphereSpec('Neon cyber market avenue in rain', rgbaHint);
  assert.equal(atmo.biome, 'neon');
  assert.equal(atmo.weather, 'rain');

  const world = createOfflineWorldState('Bamboo forest trail at twilight');
  assert.equal(world.atmosphere.biome, 'forest');

  let footstepCount = 0;
  for (let i = 0; i < 20; i++) {
    const res = stepOfflineWorldState(world, { forward: 1, strafe: 0, turn: 0.25 }, 0.05);
    if (res.steppedFoot) footstepCount += 1;
  }
  assert.ok(world.distanceWalked > 5);
  assert.ok(world.yawRad > 0.2);
  assert.ok(footstepCount >= 1);

  applyWorldTextImpulse(world, 'heavy rain storm snow');
  assert.equal(world.atmosphere.weather, 'rain');
  assert.equal(world.lastImpulse, 'heavy rain storm snow');
});
