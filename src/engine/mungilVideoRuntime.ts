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

export async function executeMungilVideoJobs(
  jobs: readonly MungilCompiledVideoJob[],
  sdk: MungilVideoSdk,
  options: {
    readonly signal?: AbortSignal;
    readonly onEvent?: (event: MungilVideoJobEvent) => void;
    readonly maxJobs?: number;
  } = {},
): Promise<MungilVideoExecutionResult> {
  const maxJobs = Math.min(16, Math.max(0, Math.floor(options.maxJobs ?? 16)));
  if (!Array.isArray(jobs) || jobs.length > maxJobs) {
    return { ok: false, completed: [], error: 'Video execution job count exceeds the configured budget.' };
  }

  const completed: MungilVideoGeneratedAsset[] = [];
  const completedIds = new Set<string>();
  for (const job of jobs) {
    if (options.signal?.aborted) {
      options.onEvent?.({ jobId: job.id, state: 'cancelled' });
      return { ok: false, completed, failedJobId: job.id, error: 'Video execution was cancelled.' };
    }
    if (!job.dependencies.every((dependency: string) => completedIds.has(dependency))) {
      return { ok: false, completed, failedJobId: job.id, error: 'Video jobs are not in validated dependency order.' };
    }

    options.onEvent?.({ jobId: job.id, state: 'started' });
    try {
      const asset = await sdk.generate(job.request, options.signal);
      completed.push(asset);
      completedIds.add(job.id);
      options.onEvent?.({ jobId: job.id, state: 'completed', asset });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Video generation failed.';
      const cancelled = options.signal?.aborted === true;
      options.onEvent?.({ jobId: job.id, state: cancelled ? 'cancelled' : 'failed', error: message });
      return { ok: false, completed, failedJobId: job.id, error: message };
    }
  }
  return { ok: true, completed };
}
