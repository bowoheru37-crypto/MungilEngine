import test from 'node:test';
import assert from 'node:assert/strict';
import { constructMultiPassContext } from './generators.ts';

test('multi-pass generator exposes executable Mungil procedural kernel artifacts', () => {
  const input = {
    basePrompt: 'A lantern guardian in a red cloak',
    seed: 90210,
    variationSalt: 3,
  };
  const first = constructMultiPassContext(input);
  const replay = constructMultiPassContext(input);
  assert.equal(first.proceduralKernel.parityVerified, true);
  assert.equal(first.proceduralKernel.checksum, replay.proceduralKernel.checksum);
  assert.deepEqual(first.proceduralKernel.points, replay.proceduralKernel.points);
  assert.equal(first.proceduralKernel.points.length, 8);
  assert.ok(first.proceduralKernel.mbin2.byteLength > 0);
  assert.ok(first.proceduralKernel.watSource.length > 0);
});
