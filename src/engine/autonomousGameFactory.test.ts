import assert from 'node:assert/strict';
import test from 'node:test';
import { runMungilAutonomousGameFactory } from './autonomousGameFactory';

test('factory rejects invalid prompt before starting generation', async () => {
  const result = await runMungilAutonomousGameFactory({ runId: 'invalid', prompt: ' ', seed: 1 });
  assert.equal(result.status, 'failed');
  assert.equal(result.failureCode, 'INVALID_FACTORY_PROMPT');
  assert.equal(result.events.length, 0);
});

test('factory integrates planning, bounded checkpoints and validation without overstating playability', async () => {
  const checkpoints: string[] = [];
  const checkpointSignals: AbortSignal[] = [];
  const result = await runMungilAutonomousGameFactory({
    runId: 'factory_smoke', prompt: 'Buat game platformer 2D pixel art dengan dash dan tiga level', seed: 20261211,
    maxRepairAttempts: 0,
  }, {
    saveCheckpoint: (checkpoint, signal) => {
      checkpoints.push(checkpoint.stage);
      checkpointSignals.push(signal);
    },
  });
  assert.ok(result.build);
  assert.ok(result.validation);
  assert.ok(result.validation.checks.length > 0, 'release validation must contain at least one explicit gate');
  assert.equal(result.playtest, null);
  assert.equal(result.status, result.validation.passed ? 'needs_playtest' : 'blocked');
  assert.ok(result.events.some((event) => event.stage === 'plan' && event.status === 'completed'));
  assert.ok(result.events.some((event) => event.stage === 'build' && event.status === 'completed'));
  assert.ok(result.events.some((event) => event.stage === 'validate' && event.status === 'completed'));
  assert.ok(result.events.some((event) => event.stage === 'playtest' && event.status === 'skipped'));
  assert.deepEqual(checkpoints, ['plan', 'build', 'validate']);
  assert.equal(checkpointSignals.length, checkpoints.length);
  assert.ok(checkpointSignals.every((signal) => signal instanceof AbortSignal && !signal.aborted));

  const firstDetail = result.validation.checks[0].detail;
  result.build.validation.checks[0].label = 'mutated after factory completion';
  assert.equal(result.validation.checks[0].detail, firstDetail, 'validated gates must not share mutable check objects');
});

test('factory propagates cancellation before planning', async () => {
  const controller = new AbortController();
  controller.abort();
  const result = await runMungilAutonomousGameFactory({
    runId: 'factory_cancel', prompt: 'Create a puzzle game', seed: 2,
  }, { signal: controller.signal });
  assert.equal(result.status, 'failed');
  assert.equal(result.failureCode, 'FACTORY_ABORTED');
});


test('factory rejects invalid runtime options without throwing', async () => {
  const result = await runMungilAutonomousGameFactory({
    runId: 'factory_options', prompt: 'Create a puzzle game', seed: 1,
  }, null as never);
  assert.equal(result.status, 'failed');
  assert.equal(result.failureCode, 'INVALID_FACTORY_OPTIONS');
});

test('factory rejects prompts containing null bytes before planning', async () => {
  const result = await runMungilAutonomousGameFactory({
    runId: 'factory_null_byte', prompt: 'Create a puzzle\u0000game', seed: 1,
  });
  assert.equal(result.status, 'failed');
  assert.equal(result.failureCode, 'INVALID_FACTORY_PROMPT');
  assert.equal(result.events.length, 0);
});

test('factory rejects malformed repair adapter output deterministically', async () => {
  const result = await runMungilAutonomousGameFactory({
    runId: 'factory_bad_repair',
    prompt: 'Create a 2D pixel platformer with jump and dash',
    seed: 7,
    buttonSize: 20, // intentionally fails 44px touch check so repair runs
    maxRepairAttempts: 1,
  }, {
    repair: async () => ({} as never),
  });
  assert.equal(result.status, 'failed');
  assert.equal(result.failureCode, 'INVALID_FACTORY_REPAIR_RESULT');
});
