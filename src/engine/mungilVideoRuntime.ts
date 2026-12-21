/**
 * Bounded Mungil video-job runtime scheduler.
 * Jobs are dispatched sequentially by default to protect low-memory devices,
 * upstream quotas and predictable user-visible progress.
 */
import type { MungilVideoSdk, MungilVideoGeneratedAsset } from './mungilVideo.ts';
import type { MungilCompiledVideoJob } from './mungilVideoCompiler.ts';

export interface MungilVideoJobEvent {
  readonly jobId: string;
  readonly state: 'started' | 'completed' | 'failed' | 'cancelled';
  readonly asset?: MungilVideoGeneratedAsset;
  readonly error?: string;
}

export interface MungilVideoExecutionResult {
  readonly ok: boolean;
  readonly completed: readonly MungilVideoGeneratedAsset[];
  readonly failedJobId?: string;
  readonly error?: string;
}

function emitSafe(
  onEvent: ((event: MungilVideoJobEvent) => void) | undefined,
  event: MungilVideoJobEvent,
): void {
  if (!onEvent) return;
  try {
    onEvent(event);
  } catch {
    // Listener faults must not abort job execution or lose completed media references.
  }
}

function isValidGeneratedAsset(asset: unknown): asset is MungilVideoGeneratedAsset {
  if (!asset || typeof asset !== 'object') return false;
  const candidate = asset as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || !candidate.id.trim()) return false;
  const hasUri = typeof candidate.videoUri === 'string' && candidate.videoUri.trim().length > 0;
  const hasDataUrl = typeof candidate.dataUrl === 'string' && candidate.dataUrl.trim().length > 0;
  return hasUri || hasDataUrl;
}

export async function executeMungilVideoJobs(
  jobs: readonly MungilCompiledVideoJob[],
  sdk: MungilVideoSdk,
  options: {
    readonly signal?: AbortSignal;
    readonly onEvent?: (event: MungilVideoJobEvent) => void;
    readonly maxJobs?: number;
  } = {},
): Promise<MungilVideoExecutionResult> {
  const rawMaxJobs = options.maxJobs ?? 16;
  const maxJobs = Number.isFinite(rawMaxJobs)
    ? Math.min(16, Math.max(0, Math.floor(rawMaxJobs)))
    : 16;
  if (!Array.isArray(jobs) || jobs.length > maxJobs) {
    return { ok: false, completed: [], error: 'Video execution job count exceeds the configured budget.' };
  }
  if (!sdk || typeof sdk.generate !== 'function') {
    return { ok: false, completed: [], error: 'Video SDK generate handler is unavailable.' };
  }

  const completed: MungilVideoGeneratedAsset[] = [];
  const completedIds = new Set<string>();
  const seenIds = new Set<string>();
  for (const job of jobs) {
    if (!job || typeof job.id !== 'string' || !job.id.trim() || seenIds.has(job.id)) {
      return { ok: false, completed, error: 'Video job list contains an invalid or duplicate job ID.' };
    }
    seenIds.add(job.id);
    if (!Array.isArray(job.dependencies)) {
      return { ok: false, completed, failedJobId: job.id, error: 'Video job dependencies must be an array.' };
    }
    if (options.signal?.aborted) {
      emitSafe(options.onEvent, { jobId: job.id, state: 'cancelled' });
      return { ok: false, completed, failedJobId: job.id, error: 'Video execution was cancelled.' };
    }
    if (!job.dependencies.every((dependency: string) => typeof dependency === 'string' && completedIds.has(dependency))) {
      return { ok: false, completed, failedJobId: job.id, error: 'Video jobs are not in validated dependency order.' };
    }

    emitSafe(options.onEvent, { jobId: job.id, state: 'started' });
    try {
      const asset = await sdk.generate(job.request, options.signal);
      if (options.signal?.aborted) {
        emitSafe(options.onEvent, { jobId: job.id, state: 'cancelled' });
        return { ok: false, completed, failedJobId: job.id, error: 'Video execution was cancelled.' };
      }
      if (!isValidGeneratedAsset(asset)) {
        const message = 'Video SDK returned an invalid media asset payload.';
        emitSafe(options.onEvent, { jobId: job.id, state: 'failed', error: message });
        return { ok: false, completed, failedJobId: job.id, error: message };
      }
      completed.push(asset);
      completedIds.add(job.id);
      emitSafe(options.onEvent, { jobId: job.id, state: 'completed', asset });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Video generation failed.';
      const cancelled = options.signal?.aborted === true;
      emitSafe(options.onEvent, { jobId: job.id, state: cancelled ? 'cancelled' : 'failed', error: message });
      return { ok: false, completed, failedJobId: job.id, error: message };
    }
  }
  return { ok: true, completed };
}
