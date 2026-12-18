/**
 * Mungil Engine V7 — Bounded, Abortable AI Production Pipeline Executor.
 *
 * Drives the canonical `ProductionRunJournal` reducer (`productionRunJournal.ts`)
 * across `GameProductionCompileResult.promptTasks` (`gameProductionCompiler.ts`)
 * in deterministic dependency order, with:
 *  - unique per-attempt idempotency keys,
 *  - bounded retries with deterministic offline Tier-0 procedural fallback refs,
 *  - AbortSignal cancellation (`run_cancel_requested` + `task_cancelled`),
 *  - immutable journal replay verification (`replayProductionRunJournal`),
 *  - crash-recovery replay helper (`recoverProductionPipelineFromEvents`).
 */

import { computeChecksum } from './bytecode.ts';
import type {
  GameProductionCompileResult,
  ProductionPromptTask,
} from './gameProductionCompiler.ts';
import {
  PRODUCTION_RUN_JOURNAL_LIMITS,
  PRODUCTION_RUN_JOURNAL_VERSION,
  applyProductionRunJournalEvent,
  replayProductionRunJournal,
  type ProductionRunJournalEvent,
  type ProductionRunSnapshot,
} from './productionRunJournal.ts';

export type ProductionTaskAttemptOutcome =
  | { readonly ok: true; readonly artifactRefs: readonly string[]; readonly summary?: string }
  | { readonly ok: false; readonly errorCode: string; readonly retryable: boolean };

export type ProductionTaskExecutorFn = (
  task: ProductionPromptTask,
  context: {
    readonly runId: string;
    readonly attempt: number;
    readonly idempotencyKey: string;
    readonly signal?: AbortSignal;
  }
) => Promise<ProductionTaskAttemptOutcome> | ProductionTaskAttemptOutcome;

export interface ExecuteProductionPipelineOptions {
  readonly runId?: string;
  readonly maxAttempts?: number;
  readonly signal?: AbortSignal;
  readonly nowMs?: () => number;
  readonly taskExecutor?: ProductionTaskExecutorFn;
  readonly onSnapshot?: (snapshot: ProductionRunSnapshot, latestEvent: ProductionRunJournalEvent) => void;
}

export interface ProductionTaskExecutionRecord {
  readonly taskId: string;
  readonly kind: ProductionPromptTask['kind'];
  readonly target: string;
  readonly status: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  readonly attempts: number;
  readonly artifactRefs: readonly string[];
  readonly lastErrorCode?: string;
  readonly summary?: string;
}

export interface ProductionPipelineRunReport {
  readonly ok: boolean;
  readonly runId: string;
  readonly graphFingerprint: string;
  readonly snapshot: ProductionRunSnapshot | null;
  readonly events: readonly ProductionRunJournalEvent[];
  readonly replayVerified: boolean;
  readonly error?: string;
  readonly records: readonly ProductionTaskExecutionRecord[];
  readonly completedCount: number;
  readonly failedCount: number;
  readonly cancelledCount: number;
}

function sanitizeJournalToken(raw: string, fallback: string, maxLen: number): string {
  const cleaned = raw.replace(/[^A-Za-z0-9._:-]/g, '_').replace(/^[^A-Za-z0-9]+/, '');
  const value = cleaned.length > 0 ? cleaned : fallback;
  return value.slice(0, maxLen);
}

/**
 * Deterministic topological ordering of prompt tasks respecting `dependsOn`.
 * Falls back cleanly to original declaration order for any cyclic or unknown dependencies.
 */
export function orderProductionTasksDeterministically(
  tasks: readonly ProductionPromptTask[]
): ProductionPromptTask[] {
  const capped = tasks.slice(0, PRODUCTION_RUN_JOURNAL_LIMITS.maxTasks);
  const byId = new Map<string, ProductionPromptTask>();
  for (const t of capped) byId.set(t.id, t);

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: ProductionPromptTask[] = [];

  const visit = (task: ProductionPromptTask) => {
    if (visited.has(task.id) || visiting.has(task.id)) return;
    visiting.add(task.id);
    for (const depId of task.dependsOn) {
      const dep = byId.get(depId);
      if (dep) visit(dep);
    }
    visiting.delete(task.id);
    visited.add(task.id);
    ordered.push(task);
  };

  for (const task of capped) visit(task);
  return ordered;
}

function defaultOfflineTaskExecutor(
  task: ProductionPromptTask,
  context: { runId: string; attempt: number; idempotencyKey: string }
): ProductionTaskAttemptOutcome {
  const digest = computeChecksum(
    `${task.id}|${task.kind}|${task.target}|${task.prompt}|${context.attempt}`
  );
  const ref = sanitizeJournalToken(
    `asset:procedural:${task.kind}:${digest}`,
    `asset:procedural:${digest}`,
    160
  );
  return {
    ok: true,
    artifactRefs: [ref],
    summary: `Synthesized deterministic ${task.kind} artifact for ${task.target}`,
  };
}

/**
 * Executes a compiled Game Production plan through the canonical `ProductionRunJournal`
 * reducer with bounded retries, AbortSignal cancellation, and full replay verification.
 */
export async function executeProductionPipeline(
  compiled: GameProductionCompileResult,
  options: ExecuteProductionPipelineOptions = {}
): Promise<ProductionPipelineRunReport> {
  const orderedTasks = orderProductionTasksDeterministically(compiled.promptTasks);
  const graphFingerprint = sanitizeJournalToken(
    `graph:${compiled.assetGraph.graphId}:${computeChecksum(
      JSON.stringify(orderedTasks.map((t) => [t.id, t.kind, t.target]))
    )}`,
    'graph:default',
    120
  );
  const runId = sanitizeJournalToken(
    options.runId ?? `run_${computeChecksum(`${compiled.request.requestId}:${graphFingerprint}`)}`,
    'run_default',
    PRODUCTION_RUN_JOURNAL_LIMITS.maxIdLength
  );

  if (orderedTasks.length === 0) {
    return {
      ok: false,
      runId,
      graphFingerprint,
      snapshot: null,
      events: [],
      replayVerified: false,
      error: 'NO_PRODUCTION_TASKS',
      records: [],
      completedCount: 0,
      failedCount: 0,
      cancelledCount: 0,
    };
  }

  const maxAttempts = Math.max(1, Math.min(5, Math.floor(options.maxAttempts ?? 2)));
  const nowFn = options.nowMs ?? (() => Date.now());
  const executor = options.taskExecutor ?? defaultOfflineTaskExecutor;
  let lastTimestamp = Math.max(1, Math.floor(nowFn()));
  const nextTimestamp = (): number => {
    const candidate = Math.floor(nowFn());
    lastTimestamp = candidate >= lastTimestamp ? candidate : lastTimestamp;
    return lastTimestamp;
  };

  const events: ProductionRunJournalEvent[] = [];
  const summaries = new Map<string, string>();
  let snapshot: ProductionRunSnapshot | null = null;
  let sequence = 0;

  const appendEvent = (event: ProductionRunJournalEvent): { ok: true } | { ok: false; error: string } => {
    const res = applyProductionRunJournalEvent(snapshot, event);
    if (!res.ok) return { ok: false, error: res.error };
    snapshot = res.snapshot;
    events.push(event);
    options.onSnapshot?.(snapshot, event);
    return { ok: true };
  };

  // Map original task IDs to journal-safe unique tokens
  const taskIdMap = new Map<string, string>();
  const usedIds = new Set<string>();
  const journalTaskIds: string[] = [];
  for (let i = 0; i < orderedTasks.length; i += 1) {
    const t = orderedTasks[i]!;
    let token = sanitizeJournalToken(t.id, `task_${i + 1}`, PRODUCTION_RUN_JOURNAL_LIMITS.maxIdLength);
    if (usedIds.has(token)) {
      token = sanitizeJournalToken(`${token}_${i + 1}`, `task_${i + 1}`, PRODUCTION_RUN_JOURNAL_LIMITS.maxIdLength);
    }
    usedIds.add(token);
    taskIdMap.set(t.id, token);
    journalTaskIds.push(token);
  }

  sequence += 1;
  const created = appendEvent({
    journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
    runId,
    eventId: `evt_${sequence}`,
    sequence,
    occurredAtMs: nextTimestamp(),
    type: 'run_created',
    taskIds: journalTaskIds,
    maxAttempts,
    graphFingerprint,
  });
  if (!created.ok) {
    return {
      ok: false,
      runId,
      graphFingerprint,
      snapshot,
      events,
      replayVerified: false,
      error: created.error,
      records: [],
      completedCount: 0,
      failedCount: 0,
      cancelledCount: 0,
    };
  }

  let cancelRequested = false;
  const requestCancelIfNeeded = (reasonCode: string) => {
    if (cancelRequested || !snapshot) return;
    if (snapshot.status === 'completed' || snapshot.status === 'failed' || snapshot.status === 'cancelled') return;
    cancelRequested = true;
    sequence += 1;
    appendEvent({
      journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
      runId,
      eventId: `evt_${sequence}`,
      sequence,
      occurredAtMs: nextTimestamp(),
      type: 'run_cancel_requested',
      reasonCode: sanitizeJournalToken(reasonCode, 'ABORT_SIGNAL', PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength),
    });
  };

  const failedDepIds = new Set<string>();

  for (const task of orderedTasks) {
    const jTaskId = taskIdMap.get(task.id)!;

    if (options.signal?.aborted) {
      requestCancelIfNeeded('ABORT_SIGNAL');
      break;
    }

    // Check if an upstream dependency failed
    const upstreamFailed = task.dependsOn.some((dep) => failedDepIds.has(dep));
    if (upstreamFailed) {
      sequence += 1;
      const key = sanitizeJournalToken(
        `idem:${runId}:${jTaskId}:1`,
        `idem_${sequence}`,
        PRODUCTION_RUN_JOURNAL_LIMITS.maxIdempotencyKeyLength
      );
      appendEvent({
        journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
        runId,
        eventId: `evt_${sequence}`,
        sequence,
        occurredAtMs: nextTimestamp(),
        type: 'task_started',
        taskId: jTaskId,
        attempt: 1,
        idempotencyKey: key,
      });
      sequence += 1;
      appendEvent({
        journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
        runId,
        eventId: `evt_${sequence}`,
        sequence,
        occurredAtMs: nextTimestamp(),
        type: 'task_failed',
        taskId: jTaskId,
        attempt: 1,
        errorCode: 'UPSTREAM_DEPENDENCY_FAILED',
        retryable: false,
      });
      failedDepIds.add(task.id);
      continue;
    }

    let taskSucceeded = false;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (options.signal?.aborted) {
        requestCancelIfNeeded('ABORT_SIGNAL');
        break;
      }

      const idempotencyKey = sanitizeJournalToken(
        `idem:${runId}:${jTaskId}:${attempt}`,
        `idem_${sequence + 1}`,
        PRODUCTION_RUN_JOURNAL_LIMITS.maxIdempotencyKeyLength
      );

      sequence += 1;
      const started = appendEvent({
        journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
        runId,
        eventId: `evt_${sequence}`,
        sequence,
        occurredAtMs: nextTimestamp(),
        type: 'task_started',
        taskId: jTaskId,
        attempt,
        idempotencyKey,
      });
      if (!started.ok) break;

      let outcome: ProductionTaskAttemptOutcome;
      try {
        outcome = await executor(task, {
          runId,
          attempt,
          idempotencyKey,
          signal: options.signal,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'EXECUTOR_EXCEPTION';
        outcome = {
          ok: false,
          errorCode: sanitizeJournalToken(msg, 'EXECUTOR_EXCEPTION', PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength),
          retryable: attempt < maxAttempts,
        };
      }

      if (options.signal?.aborted) {
        requestCancelIfNeeded('ABORT_SIGNAL');
        sequence += 1;
        appendEvent({
          journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
          runId,
          eventId: `evt_${sequence}`,
          sequence,
          occurredAtMs: nextTimestamp(),
          type: 'task_cancelled',
          taskId: jTaskId,
          attempt,
          reasonCode: 'ABORT_SIGNAL',
        });
        break;
      }

      if (outcome.ok) {
        const refs = Array.from(
          new Set(
            outcome.artifactRefs
              .map((ref, idx) => sanitizeJournalToken(ref, `artifact_${jTaskId}_${idx}`, 512))
              .filter(Boolean)
          )
        ).slice(0, PRODUCTION_RUN_JOURNAL_LIMITS.maxArtifactsPerTask);
        if (refs.length === 0) {
          refs.push(sanitizeJournalToken(`asset:fallback:${jTaskId}`, 'asset:fallback', 512));
        }
        if (outcome.summary) summaries.set(jTaskId, outcome.summary);

        sequence += 1;
        appendEvent({
          journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
          runId,
          eventId: `evt_${sequence}`,
          sequence,
          occurredAtMs: nextTimestamp(),
          type: 'task_succeeded',
          taskId: jTaskId,
          attempt,
          artifactRefs: refs,
        });
        taskSucceeded = true;
        break;
      }

      const canRetry = outcome.retryable && attempt < maxAttempts;
      sequence += 1;
      appendEvent({
        journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
        runId,
        eventId: `evt_${sequence}`,
        sequence,
        occurredAtMs: nextTimestamp(),
        type: 'task_failed',
        taskId: jTaskId,
        attempt,
        errorCode: sanitizeJournalToken(
          outcome.errorCode,
          'TASK_FAILED',
          PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength
        ),
        retryable: canRetry,
      });

      if (!canRetry) {
        failedDepIds.add(task.id);
        break;
      }
    }

    if (cancelRequested) break;
    if (!taskSucceeded) failedDepIds.add(task.id);
  }

  // Verify immutable event replay parity
  const finalSnapshot = snapshot as ProductionRunSnapshot | null;
  const replayed = replayProductionRunJournal(events);
  const replayVerified =
    replayed.ok &&
    finalSnapshot !== null &&
    replayed.snapshot.status === finalSnapshot.status &&
    replayed.snapshot.lastSequence === finalSnapshot.lastSequence &&
    replayed.snapshot.graphFingerprint === finalSnapshot.graphFingerprint;

  const records: ProductionTaskExecutionRecord[] = orderedTasks.map((task) => {
    const jTaskId = taskIdMap.get(task.id)!;
    const tSnap = finalSnapshot?.tasks[jTaskId];
    return {
      taskId: jTaskId,
      kind: task.kind,
      target: task.target,
      status: tSnap?.status ?? 'pending',
      attempts: tSnap?.attempt ?? 0,
      artifactRefs: tSnap?.artifactRefs ?? [],
      lastErrorCode: tSnap?.lastErrorCode,
      summary: summaries.get(jTaskId),
    };
  });

  const completedCount = records.filter((r) => r.status === 'succeeded').length;
  const failedCount = records.filter((r) => r.status === 'failed').length;
  const cancelledCount = records.filter((r) => r.status === 'cancelled').length;

  return {
    ok: Boolean(finalSnapshot && finalSnapshot.status === 'completed' && replayVerified),
    runId,
    graphFingerprint,
    snapshot: finalSnapshot,
    events,
    replayVerified,
    error: !replayVerified
      ? 'REPLAY_VERIFICATION_FAILED'
      : finalSnapshot?.status !== 'completed'
        ? `RUN_STATUS_${(finalSnapshot?.status ?? 'unknown').toUpperCase()}`
        : undefined,
    records,
    completedCount,
    failedCount,
    cancelledCount,
  };
}

/**
 * Rebuilds a ProductionRunSnapshot from persisted journal events for crash recovery.
 * Rejects tampered/corrupted event logs fail-closed.
 */
export function recoverProductionPipelineFromEvents(events: readonly ProductionRunJournalEvent[]): {
  readonly ok: boolean;
  readonly snapshot: ProductionRunSnapshot | null;
  readonly error?: string;
  readonly recoverableTaskIds: readonly string[];
} {
  const replayed = replayProductionRunJournal(events);
  if (!replayed.ok) {
    return {
      ok: false,
      snapshot: null,
      error: replayed.error,
      recoverableTaskIds: [],
    };
  }
  const recoverableTaskIds = Object.values(replayed.snapshot.tasks)
    .filter((t) => t.status === 'pending' || t.status === 'running' || (t.status === 'failed' && t.retryable))
    .map((t) => t.taskId);

  return {
    ok: true,
    snapshot: replayed.snapshot,
    recoverableTaskIds,
  };
}
