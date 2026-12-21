import assert from 'node:assert/strict';
import test from 'node:test';
import { compileGameProductionRequest } from '../engine/gameProductionCompiler.ts';
import {
  executeProductionPipeline,
  recoverProductionPipelineFromEvents,
} from '../engine/productionPipelineExecutor.ts';
import type { ProductionRunJournalEvent } from '../engine/productionRunJournal.ts';

test('executes compiled game production DAG deterministically with verified ProductionRunJournal replay', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Lantern guardian defending a misty archipelago temple with sword dash and rune puzzles',
    seed: 2026,
    platform: 'web',
  });
  assert.ok(compiled.promptTasks.length > 0);

  const report = await executeProductionPipeline(compiled, { maxAttempts: 2 });
  assert.equal(report.ok, true, JSON.stringify({ error: report.error, snapshot: report.snapshot?.status, replayVerified: report.replayVerified, failed: report.records.filter((record) => record.status === 'failed').map((record) => ({ taskId: record.taskId, lastErrorCode: record.lastErrorCode })) }));
  assert.equal(report.replayVerified, true);
  assert.equal(report.completedCount, compiled.promptTasks.length);
  assert.equal(report.failedCount, 0);
  assert.equal(report.cancelledCount, 0);
  assert.equal(report.snapshot?.status, 'completed');
  assert.ok(report.records.every((r) => r.artifactRefs.length >= 1));

  // Replay recovery from persisted event log must match exact snapshot state
  const recovered = recoverProductionPipelineFromEvents(report.events);
  assert.equal(recovered.ok, true);
  assert.equal(recovered.snapshot?.status, 'completed');
  assert.equal(recovered.recoverableTaskIds.length, 0);
});

test('retries transient task failures up to maxAttempts and succeeds cleanly', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Retro pixel knight fighting slimes in a crystal cave',
    seed: 77,
    platform: 'web',
  });

  const seenAttempts = new Map<string, number>();
  const report = await executeProductionPipeline(compiled, {
    maxAttempts: 3,
    taskExecutor: (task, ctx) => {
      seenAttempts.set(task.id, ctx.attempt);
      if (ctx.attempt === 1) {
        return { ok: false, errorCode: 'PROVIDER_TIMEOUT', retryable: true };
      }
      return { ok: true, artifactRefs: [`asset:retry_ok:${task.id}:${ctx.attempt}`] };
    },
  });

  assert.equal(report.ok, true);
  assert.equal(report.replayVerified, true);
  assert.ok(report.records.every((r) => r.attempts === 2));
});

test('aborts in-flight pipeline via AbortSignal and records valid cancelled journal replay', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Cyberpunk hoverbike courier across neon canals with boss drone encounter',
    seed: 99,
    platform: 'web',
  });
  const controller = new AbortController();
  let executed = 0;

  const report = await executeProductionPipeline(compiled, {
    maxAttempts: 2,
    signal: controller.signal,
    taskExecutor: (task) => {
      executed += 1;
      if (executed === 1) {
        controller.abort();
      }
      return { ok: true, artifactRefs: [`asset:ok:${task.id}`] };
    },
  });

  assert.equal(report.ok, false);
  assert.equal(report.replayVerified, true);
  assert.equal(report.snapshot?.status, 'cancelled');
  assert.ok(report.cancelledCount >= 1);
  assert.ok(report.events.some((e) => e.type === 'run_cancel_requested'));
});

test('crash-recovery rejects tampered event sequences fail-closed and detects pending tasks on partial logs', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Top-down alchemist crafting potions in floating gardens',
    seed: 123,
    platform: 'web',
  });
  const full = await executeProductionPipeline(compiled);
  assert.ok(full.events.length >= 3);

  // Simulate crash right after run_created + first task_started
  const partialEvents = full.events.slice(0, 2);
  const partialRecovered = recoverProductionPipelineFromEvents(partialEvents);
  assert.equal(partialRecovered.ok, true);
  assert.ok(partialRecovered.recoverableTaskIds.length >= 1);

  // Tamper sequence gap -> fail closed
  const corrupted: ProductionRunJournalEvent[] = [
    full.events[0]!,
    { ...full.events[1]!, sequence: 99 },
  ];
  const badRecovered = recoverProductionPipelineFromEvents(corrupted);
  assert.equal(badRecovered.ok, false);
  assert.equal(badRecovered.error, 'NON_CONTIGUOUS_SEQUENCE');
});

test('does not blindly retry deterministic thrown errors and classifies failureCategory', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Isometric tactical tower defense in mossy ruins',
    seed: 314,
    platform: 'web',
  });
  const callsByTask = new Map<string, number>();
  const report = await executeProductionPipeline(compiled, {
    maxAttempts: 4,
    taskExecutor: (task) => {
      callsByTask.set(task.id, (callsByTask.get(task.id) ?? 0) + 1);
      throw new Error('UNAUTHORIZED_PROVIDER_SCOPE');
    },
  });
  assert.equal(report.ok, false);
  assert.equal(report.replayVerified, true);
  assert.equal(report.failureCategory, 'deterministic_error');
  assert.ok(callsByTask.size >= 1);
  for (const count of callsByTask.values()) {
    assert.equal(count, 1);
  }
  const authFailures = report.events.filter(
    (evt) => evt.type === 'task_failed' && evt.errorCode === 'UNAUTHORIZED_PROVIDER_SCOPE'
  );
  assert.equal(authFailures.length, callsByTask.size);
  for (const evt of authFailures) {
    if (evt.type === 'task_failed') assert.equal(evt.retryable, false);
  }
});

test('handles NaN numeric options, approval callback errors, and malformed verifiedArtifacts fail-closed', async () => {
  const compiled = compileGameProductionRequest({
    prompt: '2D pixel art dungeon crawler with torch lighting',
    seed: 42,
    platform: 'web',
  });

  const approvalErrReport = await executeProductionPipeline(compiled, {
    maxAttempts: Number.NaN,
    maxDurationMs: Number.NaN,
    onApprovalRequired: () => {
      throw new Error('UI_BRIDGE_LOST');
    },
  });
  assert.equal(approvalErrReport.ok, false);
  assert.equal(approvalErrReport.approvalStatus, 'error');
  assert.equal(approvalErrReport.failureCategory, 'approval_declined');
  assert.equal(approvalErrReport.replayVerified, true);

  const badMetaReport = await executeProductionPipeline(compiled, {
    maxAttempts: 1,
    taskExecutor: (task) => ({
      ok: true,
      artifactRefs: [`asset:${task.id}`],
      verifiedArtifacts: [
        {
          artifactRef: `asset:${task.id}`,
          format: 'png',
          byteLength: 1024 * 1024 * 1024, // exceeds maxArtifactBytes
          sha256: 'a'.repeat(64),
          maturity: 'artifact-validated',
        },
      ],
    }),
  });
  assert.equal(badMetaReport.ok, false);
  assert.equal(badMetaReport.replayVerified, true);
  assert.equal(badMetaReport.records[0]?.lastErrorCode, 'INVALID_VERIFIED_ARTIFACT_METADATA');
});
