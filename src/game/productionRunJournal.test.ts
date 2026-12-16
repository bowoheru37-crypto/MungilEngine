import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyProductionRunJournalEvent,
  replayProductionRunJournal,
  type ProductionRunJournalEvent,
} from '../engine/productionRunJournal.ts';

function event<T extends ProductionRunJournalEvent['type']>(
  sequence: number,
  eventId: string,
  type: T,
  fields: Omit<Extract<ProductionRunJournalEvent, { type: T }>, 'journalVersion' | 'runId' | 'eventId' | 'sequence' | 'occurredAtMs' | 'type'>,
  occurredAtMs = sequence * 100,
): Extract<ProductionRunJournalEvent, { type: T }> {
  return {
    journalVersion: 1,
    runId: 'run_alpha',
    eventId,
    sequence,
    occurredAtMs,
    type,
    ...fields,
  } as Extract<ProductionRunJournalEvent, { type: T }>;
}

test('replays deterministic task lifecycle and bounded retry attempts', () => {
  const events: ProductionRunJournalEvent[] = [
    event(1, 'evt_create', 'run_created', { taskIds: ['task_a'], maxAttempts: 2, graphFingerprint: 'graph_fingerprint_1' }),
    event(2, 'evt_start_1', 'task_started', { taskId: 'task_a', attempt: 1, idempotencyKey: 'task_a_attempt_1' }),
    event(3, 'evt_fail_1', 'task_failed', { taskId: 'task_a', attempt: 1, errorCode: 'PROVIDER_TIMEOUT', retryable: true }),
    event(4, 'evt_start_2', 'task_started', { taskId: 'task_a', attempt: 2, idempotencyKey: 'task_a_attempt_2' }),
    event(5, 'evt_success', 'task_succeeded', { taskId: 'task_a', attempt: 2, artifactRefs: ['asset:sha256:abc123'] }),
  ];
  const first = replayProductionRunJournal(events);
  const second = replayProductionRunJournal(events);
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (first.ok && second.ok) {
    assert.deepEqual(first.snapshot, second.snapshot);
    assert.deepEqual(first.snapshot.eventIds, events.map((item) => item.eventId));
    assert.equal(first.snapshot.status, 'completed');
    assert.equal(first.snapshot.tasks.task_a?.attempt, 2);
    assert.deepEqual(first.snapshot.tasks.task_a?.artifactRefs, ['asset:sha256:abc123']);
  }
});

test('replay rejects null and primitive runtime events without throwing', () => {
  assert.deepEqual(replayProductionRunJournal([null as unknown as ProductionRunJournalEvent]), {
    ok: false, error: 'INVALID_EVENT', sequence: 0,
  });
  assert.deepEqual(replayProductionRunJournal([
    event(1, 'evt_create', 'run_created', { taskIds: ['task_a'], maxAttempts: 1, graphFingerprint: 'graph_fingerprint_1' }),
    null as unknown as ProductionRunJournalEvent,
  ]), { ok: false, error: 'INVALID_EVENT', sequence: 0 });
});

test('rejects sequence gaps, event-time regression and duplicate event identity', () => {
  const created = event(1, 'evt_create', 'run_created', {
    taskIds: ['task_a'], maxAttempts: 1, graphFingerprint: 'graph_fingerprint_1',
  });
  const started = event(3, 'evt_start', 'task_started', {
    taskId: 'task_a', attempt: 1, idempotencyKey: 'task_a_attempt_1',
  });
  const gap = replayProductionRunJournal([created, started]);
  assert.equal(gap.ok, false);
  if (!gap.ok) assert.equal(gap.error, 'NON_CONTIGUOUS_SEQUENCE');

  const timeRegression = replayProductionRunJournal([
    created,
    event(2, 'evt_start', 'task_started', {
      taskId: 'task_a', attempt: 1, idempotencyKey: 'task_a_attempt_1',
    }, 50),
  ]);
  assert.equal(timeRegression.ok, false);
  if (!timeRegression.ok) assert.equal(timeRegression.error, 'EVENT_TIME_REGRESSION');

  const duplicate = replayProductionRunJournal([
    created,
    event(2, 'evt_create', 'task_started', {
      taskId: 'task_a', attempt: 1, idempotencyKey: 'task_a_attempt_1',
    }),
  ]);
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.equal(duplicate.error, 'DUPLICATE_EVENT_ID');
});

test('rejects task success without verified artifact references', () => {
  const created = event(1, 'evt_create', 'run_created', {
    taskIds: ['task_a'], maxAttempts: 1, graphFingerprint: 'graph_fingerprint_1',
  });
  const started = event(2, 'evt_start', 'task_started', {
    taskId: 'task_a', attempt: 1, idempotencyKey: 'task_a_attempt_1',
  });
  const invalidSuccess = event(3, 'evt_success', 'task_succeeded', {
    taskId: 'task_a', attempt: 1, artifactRefs: [],
  });
  const result = replayProductionRunJournal([created, started, invalidSuccess]);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.error, 'INVALID_TASK_SUCCESS');
});

test('cancellation prevents pending tasks from starting and waits for running tasks', () => {
  const events: ProductionRunJournalEvent[] = [
    event(1, 'evt_create', 'run_created', {
      taskIds: ['task_running', 'task_pending'], maxAttempts: 2, graphFingerprint: 'graph_fingerprint_1',
    }),
    event(2, 'evt_start', 'task_started', {
      taskId: 'task_running', attempt: 1, idempotencyKey: 'task_running_attempt_1',
    }),
    event(3, 'evt_cancel', 'run_cancel_requested', { reasonCode: 'USER_REQUEST' }),
    event(4, 'evt_cancel_task', 'task_cancelled', {
      taskId: 'task_running', attempt: 1, reasonCode: 'USER_REQUEST',
    }),
  ];
  const result = replayProductionRunJournal(events);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.snapshot.status, 'cancelled');
    assert.equal(result.snapshot.tasks.task_running?.status, 'cancelled');
    assert.equal(result.snapshot.tasks.task_pending?.status, 'cancelled');
  }
});

test('failed tasks become terminal when retry is not allowed', () => {
  const result = replayProductionRunJournal([
    event(1, 'evt_create', 'run_created', {
      taskIds: ['task_a'], maxAttempts: 1, graphFingerprint: 'graph_fingerprint_1',
    }),
    event(2, 'evt_start', 'task_started', {
      taskId: 'task_a', attempt: 1, idempotencyKey: 'task_a_attempt_1',
    }),
    event(3, 'evt_fail', 'task_failed', {
      taskId: 'task_a', attempt: 1, errorCode: 'INVALID_OUTPUT', retryable: false,
    }),
  ]);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.snapshot.status, 'failed');
});

test('incremental application is immutable and rejects replayed event ids', () => {
  const created = event(1, 'evt_create', 'run_created', {
    taskIds: ['task_a'], maxAttempts: 1, graphFingerprint: 'graph_fingerprint_1',
  });
  const initial = applyProductionRunJournalEvent(null, created);
  assert.equal(initial.ok, true);
  if (!initial.ok) return;
  const duplicate = applyProductionRunJournalEvent(initial.snapshot, created);
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.equal(duplicate.error, 'DUPLICATE_EVENT_ID');
  assert.equal(initial.snapshot.lastSequence, 1);
  assert.equal(initial.snapshot.tasks.task_a?.status, 'pending');
});


test('rejects task cancellation without a preceding run cancellation request', () => {
  const result = replayProductionRunJournal([
    event(1, 'evt_create', 'run_created', {
      taskIds: ['task_a'], maxAttempts: 1, graphFingerprint: 'graph_fingerprint_1',
    }),
    event(2, 'evt_start', 'task_started', {
      taskId: 'task_a', attempt: 1, idempotencyKey: 'task_a_attempt_1',
    }),
    event(3, 'evt_cancel_task', 'task_cancelled', {
      taskId: 'task_a', attempt: 1, reasonCode: 'USER_REQUEST',
    }),
  ]);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.error, 'INVALID_TASK_CANCELLATION');
});


test('rejects idempotency-key reuse across task attempts', () => {
  const result = replayProductionRunJournal([
    event(1, 'evt_create', 'run_created', {
      taskIds: ['task_a'], maxAttempts: 2, graphFingerprint: 'graph_fingerprint_1',
    }),
    event(2, 'evt_start_1', 'task_started', {
      taskId: 'task_a', attempt: 1, idempotencyKey: 'same_provider_key',
    }),
    event(3, 'evt_fail_1', 'task_failed', {
      taskId: 'task_a', attempt: 1, errorCode: 'TIMEOUT', retryable: true,
    }),
    event(4, 'evt_start_2', 'task_started', {
      taskId: 'task_a', attempt: 2, idempotencyKey: 'same_provider_key',
    }),
  ]);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.error, 'DUPLICATE_IDEMPOTENCY_KEY');
});


test('rejects unknown runtime event discriminants without advancing the journal', () => {
  const created = event(1, 'evt_create', 'run_created', {
    taskIds: ['task_a'], maxAttempts: 1, graphFingerprint: 'graph_fingerprint_1',
  });
  const initial = applyProductionRunJournalEvent(null, created);
  assert.equal(initial.ok, true);
  if (!initial.ok) return;
  const malformed = {
    journalVersion: 1,
    runId: 'run_alpha',
    eventId: 'evt_unknown',
    sequence: 2,
    occurredAtMs: 200,
    type: 'task_unknown',
    taskId: 'task_a',
  } as unknown as ProductionRunJournalEvent;
  const result = applyProductionRunJournalEvent(initial.snapshot, malformed);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.error, 'UNKNOWN_EVENT_TYPE');
  assert.equal(initial.snapshot.lastSequence, 1);
});


test('malformed event envelopes return a stable numeric sequence and unknown types fail closed', () => {
  const missingIdentity = {
    journalVersion: 1,
    runId: 'run_alpha',
    sequence: Number.NaN,
    occurredAtMs: 100,
    type: 'run_created',
    taskIds: ['task_a'],
    maxAttempts: 1,
    graphFingerprint: 'graph_fingerprint_1',
  } as unknown as ProductionRunJournalEvent;
  const invalid = applyProductionRunJournalEvent(null, missingIdentity);
  assert.deepEqual(invalid, { ok: false, error: 'INVALID_EVENT_ENVELOPE', sequence: 0 });

  const created = event(1, 'evt_create', 'run_created', {
    taskIds: ['task_a'], maxAttempts: 1, graphFingerprint: 'graph_fingerprint_1',
  });
  const initial = applyProductionRunJournalEvent(null, created);
  assert.equal(initial.ok, true);
  if (!initial.ok) return;
  const unknown = {
    journalVersion: 1,
    runId: 'run_alpha',
    eventId: 'evt_unknown_without_task',
    sequence: 2,
    occurredAtMs: 200,
    type: 'unknown_event',
  } as unknown as ProductionRunJournalEvent;
  const result = applyProductionRunJournalEvent(initial.snapshot, unknown);
  assert.deepEqual(result, { ok: false, error: 'UNKNOWN_EVENT_TYPE', sequence: 2 });
  assert.equal(initial.snapshot.lastSequence, 1);
});
