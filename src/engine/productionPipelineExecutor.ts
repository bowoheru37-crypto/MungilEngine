/**
 * Mungil Engine V7 — Bounded, Abortable AI Production Pipeline Executor.
 *
 * Drives the canonical `ProductionRunJournal` reducer (`productionRunJournal.ts`)
 * across `GameProductionCompileResult.promptTasks` (`gameProductionCompiler.ts`)
 * in deterministic topological wave order, with:
 *  - unique per-attempt idempotency keys,
 *  - real deterministic Tier-0 artifact byte synthesis & SHA-256 / container validation,
 *  - bounded retries + evidence-backed repair hook (`onRepairTask`),
 *  - AbortSignal, wall-clock deadline (`maxDurationMs`), and total byte budget caps,
 *  - incremental resume (`resumeProductionPipeline`) with upstream fingerprint invalidation,
 *  - immutable journal replay verification (`replayProductionRunJournal`) and crash recovery.
 */

import { computeChecksum } from './bytecode.ts';
import {
  computeProductionSchedule,
  type GameProductionCompileResult,
  type ProductionPromptTask,
} from './gameProductionCompiler.ts';
import {
  ENGINE_GENERATION_LIMITS,
  computeBytesSha256Hex,
  inspectGenerationArtifactStructureSync,
  type EngineArtifactFormat,
  type GenerationArtifactModalityMetrics,
  type GenerationMaturityLevel,
} from './generationContracts.ts';
import { createForgedImageFromPrompt } from './imageForge.ts';
import { compileMungilSource } from './mungilLang.ts';
import { synthesizeOfflineMusicWav } from './offlineMusicSynth.ts';
import {
  PRODUCTION_RUN_JOURNAL_LIMITS,
  PRODUCTION_RUN_JOURNAL_VERSION,
  applyProductionRunJournalEvent,
  replayProductionRunJournal,
  type ProductionRunJournalEvent,
  type ProductionRunSnapshot,
} from './productionRunJournal.ts';

export interface VerifiedPipelineArtifact {
  readonly artifactRef: string;
  readonly format: EngineArtifactFormat;
  readonly byteLength: number;
  readonly sha256: string;
  readonly maturity: GenerationMaturityLevel;
  readonly metrics?: GenerationArtifactModalityMetrics;
}

export interface RawPipelineArtifactInput {
  readonly artifactRef?: string;
  readonly format: EngineArtifactFormat;
  readonly bytes: Uint8Array;
}

export type ProductionTaskAttemptOutcome =
  | {
      readonly ok: true;
      readonly artifactRefs: readonly string[];
      readonly verifiedArtifacts?: readonly VerifiedPipelineArtifact[];
      readonly rawArtifactBytes?: readonly RawPipelineArtifactInput[];
      readonly summary?: string;
    }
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
  readonly previousReport?: ProductionPipelineRunReport;
  readonly maxDurationMs?: number;
  readonly maxTotalArtifactBytes?: number;
  readonly maxRepairAttemptsPerTask?: number;
  readonly onRepairTask?: (context: {
    readonly task: ProductionPromptTask;
    readonly errorCode: string;
    readonly attempt: number;
    readonly repairAttempt: number;
  }) => ProductionPromptTask | null | Promise<ProductionPromptTask | null>;
  readonly onApprovalRequired?: (summary: {
    readonly runId: string;
    readonly totalTasks: number;
    readonly maxTotalArtifactBytes: number;
    readonly taskKinds: readonly string[];
  }) => boolean | Promise<boolean>;
}

export interface ProductionTaskExecutionRecord {
  readonly taskId: string;
  readonly kind: ProductionPromptTask['kind'];
  readonly target: string;
  readonly status: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  readonly attempts: number;
  readonly artifactRefs: readonly string[];
  readonly verifiedArtifacts: readonly VerifiedPipelineArtifact[];
  readonly totalVerifiedBytes: number;
  readonly inputFingerprint: string;
  readonly reusedFromPrevious: boolean;
  readonly repairCount: number;
  readonly lastErrorCode?: string;
  readonly summary?: string;
}

export type PipelineApprovalStatus = 'not_required' | 'approved' | 'declined' | 'error';
export type PipelineFailureCategory =
  | 'none'
  | 'invalid_input'
  | 'approval_declined'
  | 'cancelled'
  | 'deadline_exceeded'
  | 'budget_exceeded'
  | 'deterministic_error'
  | 'transient_exhausted'
  | 'replay_mismatch';

export interface ProductionPipelineRunReport {
  readonly ok: boolean;
  readonly runId: string;
  readonly graphFingerprint: string;
  readonly snapshot: ProductionRunSnapshot | null;
  readonly events: readonly ProductionRunJournalEvent[];
  readonly replayVerified: boolean;
  readonly error?: string;
  readonly approvalStatus?: PipelineApprovalStatus;
  readonly failureCategory?: PipelineFailureCategory;
  readonly records: readonly ProductionTaskExecutionRecord[];
  readonly waves: readonly (readonly string[])[];
  readonly totalVerifiedBytes: number;
  readonly reusedCount: number;
  readonly completedCount: number;
  readonly failedCount: number;
  readonly cancelledCount: number;
}

const VALID_MATURITY_LEVELS = new Set<GenerationMaturityLevel>([
  'template-only',
  'adapter-integrated',
  'artifact-validated',
  'engine-integrated',
  'runtime-verified',
]);

const NON_RETRYABLE_ERROR_PREFIXES = [
  'INVALID_',
  'UNSUPPORTED_',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'POLICY_',
  'SCHEMA_',
  'PERMISSION_',
  'SIGNATURE_',
  'BUDGET_',
  'ARTIFACT_BYTE_BUDGET',
  'APPROVAL_DECLINED',
  'UPSTREAM_DEPENDENCY_FAILED',
];

function isDeterministicFailureCode(code: string): boolean {
  const upper = code.trim().toUpperCase();
  return NON_RETRYABLE_ERROR_PREFIXES.some((prefix) => upper.startsWith(prefix) || upper === prefix);
}

function clampFiniteInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function hasConsistentVerifiedArtifacts(record: ProductionTaskExecutionRecord): boolean {
  if (!Array.isArray(record.verifiedArtifacts)) return false;
  if (record.verifiedArtifacts.length === 0) return record.totalVerifiedBytes === 0;
  let sumBytes = 0;
  for (const art of record.verifiedArtifacts) {
    if (
      !art
      || typeof art.sha256 !== 'string'
      || !/^[a-f0-9]{64}$/i.test(art.sha256)
      || !Number.isSafeInteger(art.byteLength)
      || art.byteLength < 1
      || art.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes
      || !VALID_MATURITY_LEVELS.has(art.maturity)
    ) {
      return false;
    }
    sumBytes += art.byteLength;
  }
  return sumBytes === record.totalVerifiedBytes;
}

function sanitizeJournalToken(raw: string, fallback: string, maxLen: number): string {
  const cleaned = raw.replace(/[^A-Za-z0-9._:-]/g, '_').replace(/^[^A-Za-z0-9]+/, '');
  const value = cleaned.length > 0 ? cleaned : fallback;
  return value.slice(0, maxLen);
}

function decodeBase64Universal(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return Uint8Array.from(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Deterministic topological execution waves of `ProductionPromptTask` IDs.
 */
export function computeProductionWaves(tasks: readonly ProductionPromptTask[]): string[][] {
  const capped = tasks.slice(0, PRODUCTION_RUN_JOURNAL_LIMITS.maxTasks);
  const schedule = computeProductionSchedule(capped);
  const waves = schedule.waves.map((wave) => [...wave.taskIds]);
  const seen = new Set<string>(waves.flat());
  const remaining = capped.filter((t) => !seen.has(t.id)).map((t) => t.id);
  if (remaining.length > 0) {
    waves.push(remaining);
  }
  return waves;
}

/**
 * Computes a deterministic input fingerprint incorporating upstream dependency fingerprints
 * so downstream tasks are cleanly invalidated whenever any upstream task input changes.
 */
export function computeTaskInputFingerprint(
  task: ProductionPromptTask,
  upstreamFingerprints: Readonly<Record<string, string>> = {}
): string {
  const depParts = [...task.dependsOn]
    .sort()
    .map((depId) => `${depId}=${upstreamFingerprints[depId] ?? 'none'}`);
  return computeChecksum(
    [task.id, task.kind, task.target, task.prompt, task.negativePrompt, ...depParts].join('|')
  );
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
  const seed = Number.parseInt(computeChecksum(`${task.id}|${task.target}|${context.attempt}`), 16) || 2026;

  if (task.kind === 'image' || task.kind === 'sprite' || task.kind === 'vfx') {
    const forged = createForgedImageFromPrompt({
      prompt: task.prompt,
      seed,
      salt: context.attempt * 37 + 13,
      size: 64,
    });
    const b64Part = forged.dataUrl.split(',')[1] ?? '';
    const format: EngineArtifactFormat = forged.dataUrl.startsWith('data:image/svg+xml') ? 'svg' : 'png';
    const bytes = decodeBase64Universal(b64Part);
    const ref = sanitizeJournalToken(`asset:raster:${task.kind}:${forged.id}`, `asset:raster:${task.id}`, 160);
    return {
      ok: true,
      artifactRefs: [ref],
      rawArtifactBytes: [{ artifactRef: ref, format, bytes }],
      summary: `Synthesized deterministic ${format.toUpperCase()} (${bytes.byteLength}B) for ${task.target}`,
    };
  }

  if (task.kind === 'audio' || task.kind === 'voice') {
    const synth = synthesizeOfflineMusicWav({
      prompt: task.prompt,
      mode: task.target === 'audio_sfx' ? 'jingle' : 'bgm',
      variationSeed: seed,
    });
    const ref = sanitizeJournalToken(`asset:wav:${synth.id}`, `asset:wav:${task.id}`, 160);
    return {
      ok: true,
      artifactRefs: [ref],
      rawArtifactBytes: [{ artifactRef: ref, format: 'wav', bytes: synth.audioBytes }],
      summary: `Synthesized offline WAV (${synth.byteLength}B, ${synth.bpm} BPM) for ${task.target}`,
    };
  }

  if (task.kind === 'gameplay') {
    const source = [
      `// Mungil gameplay slice for ${sanitizeJournalToken(task.target, 'gameplay', 48)}`,
      `module game.offline_vertical_slice`,
      `capability emit, mem`,
      `fn main() -> void {`,
      `  let score: i32 = 0`,
      `  let stamina: i32 = 3`,
      `  let wave: i32 = 1`,
      `  if stamina > 0 {`,
      `    score += wave * 10`,
      `  }`,
      `  mem_store(0, score)`,
      `  emit(score)`,
      `}`,
    ].join('\n');
    const compiled = compileMungilSource(source);
    if (!compiled.ok) {
      return { ok: false, errorCode: 'OFFLINE_MUNGIL_COMPILE_FAILED', retryable: false };
    }
    const bytes = new TextEncoder().encode(source);
    const ref = sanitizeJournalToken(`asset:mg:${task.id}:${computeChecksum(source)}`, `asset:mg:${task.id}`, 160);
    return {
      ok: true,
      artifactRefs: [ref],
      rawArtifactBytes: [{ artifactRef: ref, format: 'mg', bytes }],
      summary: `Compiled deterministic .mg gameplay script (${compiled.assembly?.instructions.length ?? 0} instr) for ${task.target}`,
    };
  }

  // Model / animation / video offline stage emits structured JSON descriptor (honestly marked artifact-validated, not claimed as GLB/MP4)
  const descriptor = JSON.stringify({
    schemaVersion: '1.0',
    taskId: task.id,
    kind: task.kind,
    target: task.target,
    promptChecksum: computeChecksum(task.prompt),
    offlineStatus: 'descriptor-ready',
  });
  const bytes = new TextEncoder().encode(descriptor);
  const ref = sanitizeJournalToken(`asset:descriptor:${task.kind}:${computeChecksum(descriptor)}`, `asset:descriptor:${task.id}`, 160);
  return {
    ok: true,
    artifactRefs: [ref],
    rawArtifactBytes: [{ artifactRef: ref, format: 'json', bytes }],
    summary: `Synthesized deterministic JSON descriptor (${bytes.byteLength}B) for ${task.kind}:${task.target}`,
  };
}

async function verifyOutcomeArtifacts(
  outcome: Extract<ProductionTaskAttemptOutcome, { ok: true }>,
  refs: readonly string[]
): Promise<{ ok: true; verifiedArtifacts: VerifiedPipelineArtifact[]; addedBytes: number } | { ok: false; errorCode: string }> {
  const verifiedArtifacts: VerifiedPipelineArtifact[] = [];
  let addedBytes = 0;

  if (outcome.rawArtifactBytes && outcome.rawArtifactBytes.length > 0) {
    for (let i = 0; i < outcome.rawArtifactBytes.length; i += 1) {
      const raw = outcome.rawArtifactBytes[i]!;
      const sha256 = await computeBytesSha256Hex(raw.bytes);
      if (!sha256) {
        return { ok: false, errorCode: 'ARTIFACT_HASH_FAILED' };
      }
      const inspected = inspectGenerationArtifactStructureSync(raw.format, raw.bytes, sha256);
      if (!inspected.ok) {
        return { ok: false, errorCode: inspected.error };
      }
      const artifactRef = sanitizeJournalToken(
        raw.artifactRef ?? refs[i] ?? refs[0] ?? `artifact_${i}`,
        `artifact_${i}`,
        512
      );
      verifiedArtifacts.push({
        artifactRef,
        format: raw.format,
        byteLength: inspected.byteLength,
        sha256,
        maturity: inspected.maturity,
        metrics: inspected.metrics,
      });
      addedBytes += inspected.byteLength;
    }
    return { ok: true, verifiedArtifacts, addedBytes };
  }

  if (outcome.verifiedArtifacts && outcome.verifiedArtifacts.length > 0) {
    for (let i = 0; i < outcome.verifiedArtifacts.length; i += 1) {
      const art = outcome.verifiedArtifacts[i]!;
      if (
        !art
        || typeof art.sha256 !== 'string'
        || !/^[a-f0-9]{64}$/i.test(art.sha256)
        || !Number.isSafeInteger(art.byteLength)
        || art.byteLength < 1
        || art.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes
        || !VALID_MATURITY_LEVELS.has(art.maturity)
      ) {
        return { ok: false, errorCode: 'INVALID_VERIFIED_ARTIFACT_METADATA' };
      }
      const artifactRef = sanitizeJournalToken(
        art.artifactRef ?? refs[i] ?? refs[0] ?? `artifact_${i}`,
        `artifact_${i}`,
        512
      );
      verifiedArtifacts.push({
        ...art,
        artifactRef,
        sha256: art.sha256.toLowerCase(),
      });
      addedBytes += art.byteLength;
    }
    return { ok: true, verifiedArtifacts, addedBytes };
  }

  return { ok: true, verifiedArtifacts: [], addedBytes: 0 };
}

/**
 * Executes a compiled Game Production plan through the canonical `ProductionRunJournal`
 * reducer with bounded retries, optional repair, budgets, incremental resume, and replay verification.
 */
export async function executeProductionPipeline(
  compiled: GameProductionCompileResult,
  options: ExecuteProductionPipelineOptions = {}
): Promise<ProductionPipelineRunReport> {
  const orderedTasks = orderProductionTasksDeterministically(compiled.promptTasks);
  const waves = computeProductionWaves(orderedTasks);
  const graphFingerprint = sanitizeJournalToken(
    `graph:${compiled.assetGraph.graphId}:${computeChecksum(
      JSON.stringify(orderedTasks.map((t) => [t.id, t.kind, t.target]))
    )}`,
    'graph:default',
    120
  );
  const defaultRunId = options.previousReport
    ? `${options.previousReport.runId}_resume`
    : `run_${computeChecksum(`${compiled.request.requestId}:${graphFingerprint}`)}`;
  const runId = sanitizeJournalToken(
    options.runId ?? defaultRunId,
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
      approvalStatus: 'not_required',
      failureCategory: 'invalid_input',
      records: [],
      waves,
      totalVerifiedBytes: 0,
      reusedCount: 0,
      completedCount: 0,
      failedCount: 0,
      cancelledCount: 0,
    };
  }

  const maxAttempts = clampFiniteInt(options.maxAttempts, 2, 1, 5);
  const maxRepairAttemptsPerTask = clampFiniteInt(options.maxRepairAttemptsPerTask, 1, 0, 2);
  const maxTotalArtifactBytes = clampFiniteInt(
    options.maxTotalArtifactBytes,
    ENGINE_GENERATION_LIMITS.maxTotalArtifactBytes,
    1024,
    ENGINE_GENERATION_LIMITS.maxTotalArtifactBytes
  );
  const maxDurationMs = options.maxDurationMs !== undefined
    ? clampFiniteInt(options.maxDurationMs, 1, 1, 600_000)
    : undefined;
  const nowFn = options.nowMs ?? (() => Date.now());
  const executor = options.taskExecutor ?? defaultOfflineTaskExecutor;
  const startedAtMs = Math.max(1, Math.floor(nowFn()));
  let lastTimestamp = startedAtMs;
  const nextTimestamp = (): number => {
    const rawNow = nowFn();
    const candidate = Number.isFinite(rawNow) ? Math.floor(rawNow) : lastTimestamp;
    lastTimestamp = candidate >= lastTimestamp ? candidate : lastTimestamp;
    return lastTimestamp;
  };
  const deadlineExceeded = (): boolean => maxDurationMs !== undefined && nextTimestamp() - startedAtMs >= maxDurationMs;

  const events: ProductionRunJournalEvent[] = [];
  const summaries = new Map<string, string>();
  const verifiedByTaskId = new Map<string, VerifiedPipelineArtifact[]>();
  const taskBytesByTaskId = new Map<string, number>();
  const reusedTasks = new Set<string>();
  const repairCounts = new Map<string, number>();
  const fingerprintsByOrigId: Record<string, string> = {};
  let snapshot: ProductionRunSnapshot | null = null;
  let sequence = 0;
  let totalVerifiedBytes = 0;

  const appendEvent = (event: ProductionRunJournalEvent): { ok: true } | { ok: false; error: string } => {
    const res = applyProductionRunJournalEvent(snapshot, event);
    if (!res.ok) return { ok: false, error: res.error };
    snapshot = res.snapshot;
    events.push(event);
    if (options.onSnapshot) {
      try {
        options.onSnapshot(snapshot, event);
      } catch {
        // Observer callbacks must not corrupt the committed journal transition.
      }
    }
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
    fingerprintsByOrigId[t.id] = computeTaskInputFingerprint(t, fingerprintsByOrigId);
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
      waves,
      totalVerifiedBytes: 0,
      reusedCount: 0,
      completedCount: 0,
      failedCount: 0,
      cancelledCount: 0,
    };
  }

  let approvalStatus: PipelineApprovalStatus = 'not_required';
  let cancelReason: string | undefined;
  if (options.onApprovalRequired) {
    let approved = false;
    try {
      approved = Boolean(await options.onApprovalRequired({
        runId,
        totalTasks: orderedTasks.length,
        maxTotalArtifactBytes,
        taskKinds: Array.from(new Set(orderedTasks.map((t) => t.kind))),
      }));
      approvalStatus = approved ? 'approved' : 'declined';
    } catch {
      approvalStatus = 'error';
      approved = false;
    }
    if (!approved) {
      cancelReason = approvalStatus === 'error' ? 'APPROVAL_CALLBACK_FAILED' : 'APPROVAL_DECLINED';
      sequence += 1;
      appendEvent({
        journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
        runId,
        eventId: `evt_${sequence}`,
        sequence,
        occurredAtMs: nextTimestamp(),
        type: 'run_cancel_requested',
        reasonCode: cancelReason,
      });
    }
  }

  const previousByTaskId = new Map<string, ProductionTaskExecutionRecord>();
  if (options.previousReport) {
    for (const rec of options.previousReport.records) {
      previousByTaskId.set(rec.taskId, rec);
    }
  }

  let cancelRequested = snapshot !== null && (snapshot as ProductionRunSnapshot).status === 'cancelled';
  const requestCancelIfNeeded = (reasonCode: string) => {
    if (cancelRequested || !snapshot) return;
    if (snapshot.status === 'completed' || snapshot.status === 'failed' || snapshot.status === 'cancelled') return;
    cancelRequested = true;
    const sanitizedReason = sanitizeJournalToken(reasonCode, 'ABORT_SIGNAL', PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength);
    cancelReason = sanitizedReason;
    sequence += 1;
    appendEvent({
      journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
      runId,
      eventId: `evt_${sequence}`,
      sequence,
      occurredAtMs: nextTimestamp(),
      type: 'run_cancel_requested',
      reasonCode: sanitizedReason,
    });
  };

  const failedDepIds = new Set<string>();
  const invalidatedIds = new Set<string>();

  for (const baseTask of orderedTasks) {
    if (cancelRequested) break;

    const jTaskId = taskIdMap.get(baseTask.id)!;
    const currentFingerprint = fingerprintsByOrigId[baseTask.id]!;

    if (options.signal?.aborted) {
      requestCancelIfNeeded('ABORT_SIGNAL');
      break;
    }
    if (deadlineExceeded()) {
      requestCancelIfNeeded('PIPELINE_DEADLINE_EXCEEDED');
      break;
    }

    // Check if upstream dependency changed or failed
    const upstreamFailed = baseTask.dependsOn.some((dep) => failedDepIds.has(dep));
    const upstreamInvalidated = baseTask.dependsOn.some((dep) => invalidatedIds.has(dep));

    // Check incremental resume eligibility
    const prevRec = previousByTaskId.get(jTaskId);
    const canReusePrevious =
      prevRec !== undefined &&
      prevRec.status === 'succeeded' &&
      prevRec.artifactRefs.length > 0 &&
      prevRec.inputFingerprint === currentFingerprint &&
      hasConsistentVerifiedArtifacts(prevRec) &&
      !upstreamFailed &&
      !upstreamInvalidated;

    if (canReusePrevious && prevRec) {
      if (totalVerifiedBytes + prevRec.totalVerifiedBytes <= maxTotalArtifactBytes) {
        const key = sanitizeJournalToken(`idem:${runId}:${jTaskId}:reuse`, `idem_${sequence + 1}`, PRODUCTION_RUN_JOURNAL_LIMITS.maxIdempotencyKeyLength);
        sequence += 1;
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
          type: 'task_succeeded',
          taskId: jTaskId,
          attempt: 1,
          artifactRefs: prevRec.artifactRefs,
        });
        verifiedByTaskId.set(jTaskId, [...prevRec.verifiedArtifacts]);
        taskBytesByTaskId.set(jTaskId, prevRec.totalVerifiedBytes);
        totalVerifiedBytes += prevRec.totalVerifiedBytes;
        reusedTasks.add(jTaskId);
        if (prevRec.summary) summaries.set(jTaskId, prevRec.summary);
        continue;
      }
    }

    if (prevRec && (prevRec.inputFingerprint !== currentFingerprint || upstreamInvalidated)) {
      invalidatedIds.add(baseTask.id);
    }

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
      failedDepIds.add(baseTask.id);
      continue;
    }

    let currentTask = baseTask;
    let repairCount = 0;
    let taskSucceeded = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (options.signal?.aborted) {
        requestCancelIfNeeded('ABORT_SIGNAL');
        break;
      }
      if (deadlineExceeded()) {
        requestCancelIfNeeded('PIPELINE_DEADLINE_EXCEEDED');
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
        outcome = await executor(currentTask, {
          runId,
          attempt,
          idempotencyKey,
          signal: options.signal,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'EXECUTOR_EXCEPTION';
        const errorCode = sanitizeJournalToken(msg, 'EXECUTOR_EXCEPTION', PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength);
        outcome = {
          ok: false,
          errorCode,
          retryable: attempt < maxAttempts && !isDeterministicFailureCode(errorCode),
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

        const verification = await verifyOutcomeArtifacts(outcome, refs);
        if (!verification.ok) {
          const canRetry = attempt < maxAttempts;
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
            errorCode: sanitizeJournalToken(verification.errorCode, 'ARTIFACT_VERIFICATION_FAILED', PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength),
            retryable: canRetry,
          });
          if (canRetry && options.onRepairTask && repairCount < maxRepairAttemptsPerTask) {
            try {
              const patched = await options.onRepairTask({
                task: currentTask,
                errorCode: verification.errorCode,
                attempt,
                repairAttempt: repairCount + 1,
              });
              if (options.signal?.aborted) {
                requestCancelIfNeeded('ABORT_SIGNAL');
                break;
              }
              if (patched) {
                currentTask = patched;
                repairCount += 1;
                repairCounts.set(jTaskId, repairCount);
              }
            } catch {
              // Repair hook failure must not crash the journal loop; retry proceeds with existing task.
            }
          }
          if (!canRetry) {
            failedDepIds.add(baseTask.id);
            break;
          }
          continue;
        }

        if (totalVerifiedBytes + verification.addedBytes > maxTotalArtifactBytes) {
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
            errorCode: 'ARTIFACT_BYTE_BUDGET_EXCEEDED',
            retryable: false,
          });
          failedDepIds.add(baseTask.id);
          break;
        }

        if (outcome.summary) summaries.set(jTaskId, outcome.summary);
        verifiedByTaskId.set(jTaskId, verification.verifiedArtifacts);
        taskBytesByTaskId.set(jTaskId, verification.addedBytes);
        totalVerifiedBytes += verification.addedBytes;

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

      if (canRetry && options.onRepairTask && repairCount < maxRepairAttemptsPerTask) {
        try {
          const patched = await options.onRepairTask({
            task: currentTask,
            errorCode: outcome.errorCode,
            attempt,
            repairAttempt: repairCount + 1,
          });
          if (options.signal?.aborted) {
            requestCancelIfNeeded('ABORT_SIGNAL');
            break;
          }
          if (patched) {
            currentTask = patched;
            repairCount += 1;
            repairCounts.set(jTaskId, repairCount);
          }
        } catch {
          // Repair hook failure must not crash the journal loop; retry proceeds with existing task.
        }
      }

      if (!canRetry) {
        failedDepIds.add(baseTask.id);
        break;
      }
    }

    if (cancelRequested) break;
    if (!taskSucceeded) {
      failedDepIds.add(baseTask.id);
      invalidatedIds.add(baseTask.id);
    }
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
      verifiedArtifacts: verifiedByTaskId.get(jTaskId) ?? [],
      totalVerifiedBytes: taskBytesByTaskId.get(jTaskId) ?? 0,
      inputFingerprint: fingerprintsByOrigId[task.id] ?? '',
      reusedFromPrevious: reusedTasks.has(jTaskId),
      repairCount: repairCounts.get(jTaskId) ?? 0,
      lastErrorCode: tSnap?.lastErrorCode,
      summary: summaries.get(jTaskId),
    };
  });

  const completedCount = records.filter((r) => r.status === 'succeeded').length;
  const failedCount = records.filter((r) => r.status === 'failed').length;
  const cancelledCount = records.filter((r) => r.status === 'cancelled').length;
  const reusedCount = records.filter((r) => r.reusedFromPrevious).length;

  const failureCategory: PipelineFailureCategory = !replayVerified
    ? 'replay_mismatch'
    : approvalStatus === 'declined' || approvalStatus === 'error'
      ? 'approval_declined'
      : cancelReason === 'PIPELINE_DEADLINE_EXCEEDED'
        ? 'deadline_exceeded'
        : cancelReason
          ? 'cancelled'
          : finalSnapshot?.status === 'completed'
            ? 'none'
            : records.some((r) => r.lastErrorCode === 'ARTIFACT_BYTE_BUDGET_EXCEEDED')
              ? 'budget_exceeded'
              : records.some((r) => r.lastErrorCode && isDeterministicFailureCode(r.lastErrorCode))
                ? 'deterministic_error'
                : 'transient_exhausted';

  return {
    ok: Boolean(finalSnapshot && finalSnapshot.status === 'completed' && replayVerified),
    runId,
    graphFingerprint,
    snapshot: finalSnapshot,
    events,
    replayVerified,
    error: !replayVerified
      ? 'REPLAY_VERIFICATION_FAILED'
      : cancelReason
        ? cancelReason
        : finalSnapshot?.status !== 'completed'
          ? `RUN_STATUS_${(finalSnapshot?.status ?? 'unknown').toUpperCase()}`
          : undefined,
    approvalStatus,
    failureCategory,
    records,
    waves,
    totalVerifiedBytes,
    reusedCount,
    completedCount,
    failedCount,
    cancelledCount,
  };
}

/**
 * Resumes an incomplete, failed, or partially-edited pipeline run by reusing unchanged
 * upstream `succeeded` tasks and re-running failed/cancelled/invalidated downstream work.
 */
export async function resumeProductionPipeline(
  compiled: GameProductionCompileResult,
  previousReport: ProductionPipelineRunReport,
  options: Omit<ExecuteProductionPipelineOptions, 'previousReport'> = {}
): Promise<ProductionPipelineRunReport> {
  return executeProductionPipeline(compiled, {
    ...options,
    previousReport,
  });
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
