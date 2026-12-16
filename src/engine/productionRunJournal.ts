/**
 * Provider-neutral production run journal contract and deterministic replay reducer.
 *
 * This module deliberately owns no storage backend or provider dispatch. A storage adapter
 * must provide atomic append-if-next-sequence semantics before this reducer can be used
 * for crash-safe recovery or multi-instance scheduling.
 */
export const PRODUCTION_RUN_JOURNAL_VERSION = 1 as const;
export const PRODUCTION_RUN_JOURNAL_LIMITS = Object.freeze({
  maxTasks: 128,
  maxEvents: 8192,
  maxArtifactsPerTask: 32,
  maxIdLength: 96,
  maxErrorCodeLength: 96,
  maxIdempotencyKeyLength: 160,
});

export type ProductionRunTaskStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';
export type ProductionRunStatus = 'created' | 'running' | 'cancelling' | 'completed' | 'failed' | 'cancelled';

interface JournalEventBase {
  readonly journalVersion: typeof PRODUCTION_RUN_JOURNAL_VERSION;
  readonly runId: string;
  readonly eventId: string;
  readonly sequence: number;
  readonly occurredAtMs: number;
}

export type ProductionRunJournalEvent =
  | (JournalEventBase & {
      readonly type: 'run_created';
      readonly taskIds: readonly string[];
      readonly maxAttempts: number;
      readonly graphFingerprint: string;
    })
  | (JournalEventBase & {
      readonly type: 'task_started';
      readonly taskId: string;
      readonly attempt: number;
      readonly idempotencyKey: string;
    })
  | (JournalEventBase & {
      readonly type: 'task_succeeded';
      readonly taskId: string;
      readonly attempt: number;
      readonly artifactRefs: readonly string[];
    })
  | (JournalEventBase & {
      readonly type: 'task_failed';
      readonly taskId: string;
      readonly attempt: number;
      readonly errorCode: string;
      readonly retryable: boolean;
    })
  | (JournalEventBase & {
      readonly type: 'task_cancelled';
      readonly taskId: string;
      readonly attempt: number;
      readonly reasonCode: string;
    })
  | (JournalEventBase & { readonly type: 'run_cancel_requested'; readonly reasonCode: string });

export interface ProductionRunTaskSnapshot {
  readonly taskId: string;
  readonly status: ProductionRunTaskStatus;
  readonly attempt: number;
  readonly idempotencyKey?: string;
  readonly artifactRefs: readonly string[];
  readonly lastErrorCode?: string;
  readonly retryable: boolean;
}

export interface ProductionRunSnapshot {
  readonly journalVersion: typeof PRODUCTION_RUN_JOURNAL_VERSION;
  readonly runId: string;
  readonly graphFingerprint: string;
  readonly maxAttempts: number;
  readonly status: ProductionRunStatus;
  readonly lastSequence: number;
  readonly lastOccurredAtMs: number;
  readonly eventIds: readonly string[];
  readonly idempotencyKeys: readonly string[];
  readonly cancelReasonCode?: string;
  readonly tasks: Readonly<Record<string, ProductionRunTaskSnapshot>>;
}

export type ProductionRunJournalResult =
  | { readonly ok: true; readonly snapshot: ProductionRunSnapshot }
  | { readonly ok: false; readonly error: string; readonly sequence: number };

const SAFE_TOKEN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;

function validToken(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength && SAFE_TOKEN.test(value);
}

function fail(error: string, sequence: number): ProductionRunJournalResult {
  return { ok: false, error, sequence: Number.isSafeInteger(sequence) && sequence >= 0 ? sequence : 0 };
}

function deriveRunStatus(snapshot: ProductionRunSnapshot): ProductionRunStatus {
  const tasks = Object.values(snapshot.tasks);
  if (snapshot.cancelReasonCode !== undefined) {
    return tasks.some((task) => task.status === 'running') ? 'cancelling' : 'cancelled';
  }
  if (tasks.length > 0 && tasks.every((task) => task.status === 'succeeded')) return 'completed';
  if (tasks.length > 0 && tasks.every((task) => task.status === 'succeeded' || task.status === 'cancelled' || (task.status === 'failed' && !task.retryable))) return 'failed';
  return snapshot.lastSequence === 1 ? 'created' : 'running';
}

/** Apply one strictly sequenced event. Invalid transitions never mutate the input snapshot. */
function applyProductionRunJournalEventInternal(
  previous: ProductionRunSnapshot | null,
  event: ProductionRunJournalEvent,
  knownEventIds?: ReadonlySet<string>,
): ProductionRunJournalResult {
  if (!event || typeof event !== 'object') return fail('INVALID_EVENT', 0);
  const eventSequence = event.sequence;
  if (event.journalVersion !== PRODUCTION_RUN_JOURNAL_VERSION) return fail('UNSUPPORTED_JOURNAL_VERSION', eventSequence);
  if (!validToken(event.runId, PRODUCTION_RUN_JOURNAL_LIMITS.maxIdLength)
    || !validToken(event.eventId, PRODUCTION_RUN_JOURNAL_LIMITS.maxIdLength)
    || !Number.isSafeInteger(event.sequence) || event.sequence < 1
    || !Number.isFinite(event.occurredAtMs) || event.occurredAtMs < 0) {
    return fail('INVALID_EVENT_ENVELOPE', event.sequence);
  }
  if (knownEventIds?.has(event.eventId) || (!knownEventIds && previous?.eventIds.includes(event.eventId))) {
    return fail('DUPLICATE_EVENT_ID', event.sequence);
  }
  if (event.type === 'run_created') {
    if (previous !== null || event.sequence !== 1) return fail('RUN_ALREADY_CREATED_OR_SEQUENCE_INVALID', event.sequence);
    if (!validToken(event.graphFingerprint, 128) || !Array.isArray(event.taskIds)
      || event.taskIds.length < 1 || event.taskIds.length > PRODUCTION_RUN_JOURNAL_LIMITS.maxTasks
      || !Number.isSafeInteger(event.maxAttempts) || event.maxAttempts < 1 || event.maxAttempts > 8) {
      return fail('INVALID_RUN_CREATED', event.sequence);
    }
    const tasks: Record<string, ProductionRunTaskSnapshot> = Object.create(null) as Record<string, ProductionRunTaskSnapshot>;
    for (const taskId of event.taskIds) {
      if (!validToken(taskId, PRODUCTION_RUN_JOURNAL_LIMITS.maxIdLength) || tasks[taskId]) {
        return fail('INVALID_OR_DUPLICATE_TASK_ID', event.sequence);
      }
      tasks[taskId] = Object.freeze({
        taskId, status: 'pending', attempt: 0, artifactRefs: Object.freeze([]), retryable: false,
      });
    }
    const snapshot: ProductionRunSnapshot = Object.freeze({
      journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
      runId: event.runId,
      graphFingerprint: event.graphFingerprint,
      maxAttempts: event.maxAttempts,
      status: 'created',
      lastSequence: 1,
      lastOccurredAtMs: event.occurredAtMs,
      eventIds: Object.freeze([event.eventId]),
      idempotencyKeys: Object.freeze([]),
      tasks: Object.freeze(tasks),
    });
    return { ok: true, snapshot };
  }
  if (!['task_started', 'task_succeeded', 'task_failed', 'task_cancelled', 'run_cancel_requested'].includes(event.type)) {
    return fail('UNKNOWN_EVENT_TYPE', eventSequence);
  }
  if (!previous) return fail('RUN_NOT_CREATED', event.sequence);
  if (event.runId !== previous.runId) return fail('RUN_ID_MISMATCH', event.sequence);
  if (event.sequence !== previous.lastSequence + 1) return fail('NON_CONTIGUOUS_SEQUENCE', event.sequence);
  if (event.occurredAtMs < previous.lastOccurredAtMs) return fail('EVENT_TIME_REGRESSION', event.sequence);
  if (previous.lastSequence >= PRODUCTION_RUN_JOURNAL_LIMITS.maxEvents) return fail('EVENT_LIMIT_EXCEEDED', event.sequence);
  if (['completed', 'failed', 'cancelled'].includes(previous.status)) return fail('RUN_ALREADY_TERMINAL', event.sequence);

  const tasks: Record<string, ProductionRunTaskSnapshot> = { ...previous.tasks };
  let cancelReasonCode = previous.cancelReasonCode;
  if (event.type === 'run_cancel_requested') {
    if (cancelReasonCode !== undefined || !validToken(event.reasonCode, PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength)) {
      return fail('INVALID_OR_DUPLICATE_CANCEL_REQUEST', event.sequence);
    }
    cancelReasonCode = event.reasonCode;
    for (const [taskId, task] of Object.entries(tasks)) {
      if (task.status === 'pending') tasks[taskId] = Object.freeze({ ...task, status: 'cancelled' });
    }
  } else {
    if (!validToken(event.taskId, PRODUCTION_RUN_JOURNAL_LIMITS.maxIdLength) || !tasks[event.taskId]) {
      return fail('UNKNOWN_TASK', event.sequence);
    }
    const task = tasks[event.taskId]!;
    if (event.type === 'task_started') {
      if (cancelReasonCode !== undefined || !validToken(event.idempotencyKey, PRODUCTION_RUN_JOURNAL_LIMITS.maxIdempotencyKeyLength)
        || !Number.isSafeInteger(event.attempt) || event.attempt !== task.attempt + 1
        || !(task.status === 'pending' || (task.status === 'failed' && task.retryable))
        || event.attempt > previous.maxAttempts) return fail('INVALID_TASK_START', event.sequence);
      if (previous.idempotencyKeys.includes(event.idempotencyKey)) {
        return fail('DUPLICATE_IDEMPOTENCY_KEY', event.sequence);
      }
      tasks[event.taskId] = Object.freeze({
        ...task, status: 'running', attempt: event.attempt, idempotencyKey: event.idempotencyKey,
        artifactRefs: Object.freeze([]), lastErrorCode: undefined, retryable: false,
      });
    } else if (event.type === 'task_succeeded') {
      if (task.status !== 'running' || event.attempt !== task.attempt || !Array.isArray(event.artifactRefs)
        || event.artifactRefs.length < 1 || event.artifactRefs.length > PRODUCTION_RUN_JOURNAL_LIMITS.maxArtifactsPerTask
        || event.artifactRefs.some((ref) => !validToken(ref, 512))
        || new Set(event.artifactRefs).size !== event.artifactRefs.length) return fail('INVALID_TASK_SUCCESS', event.sequence);
      tasks[event.taskId] = Object.freeze({ ...task, status: 'succeeded', artifactRefs: Object.freeze([...event.artifactRefs]) });
    } else if (event.type === 'task_failed') {
      if (task.status !== 'running' || event.attempt !== task.attempt
        || !validToken(event.errorCode, PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength)
        || typeof event.retryable !== 'boolean'
        || (event.retryable && event.attempt >= previous.maxAttempts)) return fail('INVALID_TASK_FAILURE', event.sequence);
      tasks[event.taskId] = Object.freeze({
        ...task, status: 'failed', lastErrorCode: event.errorCode, retryable: event.retryable,
      });
    } else if (event.type === 'task_cancelled') {
      if (cancelReasonCode === undefined || task.status !== 'running' || event.attempt !== task.attempt
        || !validToken(event.reasonCode, PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength)) return fail('INVALID_TASK_CANCELLATION', event.sequence);
      tasks[event.taskId] = Object.freeze({ ...task, status: 'cancelled', retryable: false });
    } else {
      return fail('UNKNOWN_EVENT_TYPE', eventSequence);
    }
  }
  const snapshot: ProductionRunSnapshot = Object.freeze({
    ...previous,
    status: deriveRunStatus({ ...previous, lastSequence: previous.lastSequence + 1, tasks, cancelReasonCode }),
    lastSequence: event.sequence,
    lastOccurredAtMs: event.occurredAtMs,
    eventIds: Object.freeze(knownEventIds ? [...previous.eventIds] : [...previous.eventIds, event.eventId]),
    idempotencyKeys: Object.freeze(event.type === 'task_started'
      ? [...previous.idempotencyKeys, event.idempotencyKey]
      : [...previous.idempotencyKeys]),
    ...(cancelReasonCode !== undefined ? { cancelReasonCode } : {}),
    tasks: Object.freeze(tasks),
  });
  return { ok: true, snapshot };
}

/** Apply one strictly sequenced event. Invalid transitions never mutate the input snapshot. */
export function applyProductionRunJournalEvent(
  previous: ProductionRunSnapshot | null,
  event: ProductionRunJournalEvent,
): ProductionRunJournalResult {
  return applyProductionRunJournalEventInternal(previous, event);
}

/** Replay a bounded immutable event batch; storage must enforce atomic append separately. */
export function replayProductionRunJournal(
  events: readonly ProductionRunJournalEvent[],
): ProductionRunJournalResult {
  if (!Array.isArray(events) || events.length < 1 || events.length > PRODUCTION_RUN_JOURNAL_LIMITS.maxEvents) {
    return fail('INVALID_EVENT_BATCH_SIZE', 0);
  }
  let snapshot: ProductionRunSnapshot | null = null;
  const eventIds = new Set<string>();
  for (const event of events) {
    // Validate the runtime boundary before reading discriminant or identity fields.
    if (!event || typeof event !== 'object') return fail('INVALID_EVENT', 0);
    const result = applyProductionRunJournalEventInternal(snapshot, event, eventIds);
    if (!result.ok) return result;
    eventIds.add(event.eventId);
    snapshot = result.snapshot;
  }
  return snapshot
    ? { ok: true, snapshot: Object.freeze({ ...snapshot, eventIds: Object.freeze([...eventIds]) }) }
    : fail('EMPTY_EVENT_BATCH', 0);
}
