import test from 'node:test';
import assert from 'node:assert/strict';
import { constructMultiPassContext, generateCompleteGameBlueprint } from './generators.ts';

test('multi-pass generator exposes executable Mungil procedural kernel artifacts', () => {
  const input = {
    basePrompt: 'A lantern guardian in a red cloak',
    seed: 90210,
    variationSalt: 3,
  };
  const first = constructMultiPassContext({ ...input, includeProceduralKernel: true });
  const replay = constructMultiPassContext({ ...input, includeProceduralKernel: true });
  const imageOnly = constructMultiPassContext(input);
  assert.equal(imageOnly.proceduralKernel, undefined, 'sprite-oriented multipass work should not compile a kernel by default');
  assert.ok(first.proceduralKernel && replay.proceduralKernel);
  assert.equal(first.proceduralKernel.parityVerified, true);
  assert.equal(first.proceduralKernel.checksum, replay.proceduralKernel.checksum);
  assert.deepEqual(first.proceduralKernel.points, replay.proceduralKernel.points);
  assert.equal(first.proceduralKernel.points.length, 8);
  assert.ok(first.proceduralKernel.mbin2.byteLength > 0);
  assert.ok(first.proceduralKernel.watSource.length > 0);
});

test('generated game blueprint retains the verified Mungil kernel artifact', () => {
  const blueprint = generateCompleteGameBlueprint(
    314159,
    'A small isometric lantern guardian adventure',
    undefined,
    undefined,
    5
  );
  assert.equal(blueprint.proceduralKernel?.parityVerified, true);
  assert.equal(blueprint.proceduralKernel?.points.length, 8);
  assert.ok((blueprint.proceduralKernel?.mbin2.byteLength ?? 0) > 0);
});
