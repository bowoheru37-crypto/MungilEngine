import { createAdaptiveGamePlan, type AdaptiveGameOptions } from './adaptiveGamePipeline';
import { runMultiAgentGamePipeline } from './multiAgentStudio';
import { countCodePoints, truncateCodePoints } from './runtime/core';
import type { GenerationContext, MultiAgentRunResult } from './types';

export const AUTONOMOUS_FACTORY_LIMITS = Object.freeze({
  maxPromptCodePoints: 4_000, maxRepairAttempts: 3, maxStageTimeoutMs: 120_000,
  maxTotalTimeoutMs: 300_000, maxChecks: 64,
});
export type FactoryStage = 'plan' | 'build' | 'validate' | 'playtest' | 'repair';
export type FactoryStatus = 'completed' | 'needs_playtest' | 'blocked' | 'failed';
export interface FactoryGateCheck { id: string; passed: boolean; detail?: string }
export interface FactoryGateResult { passed: boolean; checks: FactoryGateCheck[] }
export interface FactoryEvent {
  runId: string; sequence: number; stage: FactoryStage;
  status: 'started' | 'completed' | 'failed' | 'skipped'; elapsedMs: number; code?: string;
}
export interface FactoryInput {
  runId: string; prompt: string; seed: number; context?: Partial<GenerationContext>;
  adaptiveOptions?: AdaptiveGameOptions; buttonSize?: number; variationSalt?: number;
  preferredRepoId?: string; maxRepairAttempts?: number;
}
export interface FactoryRepairContext {
  build: MultiAgentRunResult; validation: FactoryGateResult;
  playtest: FactoryGateResult | null; attempt: number;
}
export interface FactoryOptions {
  stageTimeoutMs?: number; totalTimeoutMs?: number; signal?: AbortSignal;
  onEvent?: (event: FactoryEvent) => void;
  playtest?: (build: MultiAgentRunResult, signal: AbortSignal) => Promise<FactoryGateResult>;
  repair?: (context: FactoryRepairContext, signal: AbortSignal) => Promise<MultiAgentRunResult>;
  saveCheckpoint?: (checkpoint: {
    runId: string; stage: FactoryStage; build?: MultiAgentRunResult;
    validation?: FactoryGateResult; playtest?: FactoryGateResult | null; repairAttempts: number;
  }, signal: AbortSignal) => void | Promise<void>;
}
export interface FactoryResult {
  runId: string; status: FactoryStatus; build: MultiAgentRunResult | null;
  validation: FactoryGateResult | null; playtest: FactoryGateResult | null;
  repairAttempts: number; elapsedMs: number; events: FactoryEvent[]; failureCode?: string;
}
function gate(value: unknown): FactoryGateResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('INVALID_FACTORY_GATE');
  const input = value as FactoryGateResult;
  if (typeof input.passed !== 'boolean' || !Array.isArray(input.checks) || input.checks.length === 0 || input.checks.length > AUTONOMOUS_FACTORY_LIMITS.maxChecks) {
    throw new Error('INVALID_FACTORY_GATE');
  }
  const ids = new Set<string>();
  for (const check of input.checks) {
    if (!check || typeof check.id !== 'string' || !/^[a-zA-Z0-9_.:-]{1,96}$/.test(check.id) ||
        ids.has(check.id) || typeof check.passed !== 'boolean' ||
        (check.detail !== undefined && (typeof check.detail !== 'string' || check.detail.length > 256))) {
      throw new Error('INVALID_FACTORY_GATE_CHECK');
    }
    ids.add(check.id);
  }
  if (input.passed !== input.checks.every((check) => check.passed)) throw new Error('INCONSISTENT_FACTORY_GATE');
  const checks = input.checks.map((check) => Object.freeze({
    id: check.id, passed: check.passed,
    ...(check.detail === undefined ? {} : { detail: check.detail }),
  }));
  return Object.freeze({ passed: input.passed, checks: Object.freeze(checks) }) as FactoryGateResult;
}
function code(error: unknown): string {
  return error instanceof Error && /^[A-Z0-9_:-]{1,96}$/.test(error.message) ? error.message : 'FACTORY_STAGE_FAILED';
}
function emit(event: FactoryEvent, events: FactoryEvent[], options: FactoryOptions): void {
  events.push(event);
  try { options.onEvent?.(event); } catch { /* Telemetry is non-critical. */ }
}
async function stage<T>(
  runId: string, name: FactoryStage, seq: number, started: number, timeoutMs: number,
  totalMs: number, signal: AbortSignal, events: FactoryEvent[], options: FactoryOptions,
  work: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  if (signal.aborted) throw new Error('FACTORY_ABORTED');
  const remaining = totalMs - (Date.now() - started);
  if (remaining <= 0) throw new Error('FACTORY_TOTAL_TIMEOUT');
  const controller = new AbortController();
  const relay = () => controller.abort();
  signal.addEventListener('abort', relay, { once: true });
  const budget = Math.min(timeoutMs, remaining);
  const stageStarted = Date.now();
  emit({ runId, sequence: seq, stage: name, status: 'started', elapsedMs: stageStarted - started }, events, options);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(remaining <= timeoutMs ? 'FACTORY_TOTAL_TIMEOUT' : 'FACTORY_STAGE_TIMEOUT'));
      }, budget);
    });
    const result = await Promise.race([work(controller.signal), timeout]);
    if (signal.aborted) throw new Error('FACTORY_ABORTED');
    const elapsedStageMs = Date.now() - stageStarted;
    if (elapsedStageMs > budget) throw new Error(remaining <= timeoutMs ? 'FACTORY_TOTAL_TIMEOUT' : 'FACTORY_STAGE_TIMEOUT');
    emit({ runId, sequence: seq, stage: name, status: 'completed', elapsedMs: Date.now() - started }, events, options);
    return result;
  } catch (error) {
    const failure = signal.aborted ? 'FACTORY_ABORTED' : code(error);
    emit({ runId, sequence: seq, stage: name, status: 'failed', elapsedMs: Date.now() - started, code: failure }, events, options);
    throw new Error(failure);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    signal.removeEventListener('abort', relay);
  }
}

/** Runs Mungil's adaptive planner and deterministic multi-agent builder behind bounded gates. */
export async function runMungilAutonomousGameFactory(input: FactoryInput, options: FactoryOptions = {}): Promise<FactoryResult> {
  const invalid = typeof input?.runId !== 'string' || !/^[a-zA-Z0-9_-]{1,96}$/.test(input.runId) ? 'INVALID_FACTORY_RUN_ID'
    : typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.includes('\u0000') || countCodePoints(input.prompt) > AUTONOMOUS_FACTORY_LIMITS.maxPromptCodePoints ? 'INVALID_FACTORY_PROMPT'
    : !Number.isSafeInteger(input.seed) || input.seed < 0 || input.seed > 0xffffffff ? 'INVALID_FACTORY_SEED'
    : input.maxRepairAttempts !== undefined && (!Number.isInteger(input.maxRepairAttempts) || input.maxRepairAttempts < 0 || input.maxRepairAttempts > 3) ? 'INVALID_FACTORY_REPAIR_LIMIT'
    : null;
  const failed = (failureCode: string): FactoryResult => ({
    runId: typeof input?.runId === 'string' ? input.runId.slice(0, 96) : 'invalid',
    status: 'failed', build: null, validation: null, playtest: null, repairAttempts: 0,
    elapsedMs: 0, events: [], failureCode,
  });
  if (invalid) return failed(invalid);
  if (!options || typeof options !== 'object' || Array.isArray(options)) return failed('INVALID_FACTORY_OPTIONS');
  if (['onEvent', 'playtest', 'repair', 'saveCheckpoint'].some((key) =>
    (options as Record<string, unknown>)[key] !== undefined &&
    typeof (options as Record<string, unknown>)[key] !== 'function')) return failed('INVALID_FACTORY_ADAPTER');
  const stageTimeoutMs = options.stageTimeoutMs ?? 30_000;
  const totalTimeoutMs = options.totalTimeoutMs ?? 120_000;
  if (!Number.isInteger(stageTimeoutMs) || stageTimeoutMs < 1 || stageTimeoutMs > 120_000 ||
      !Number.isInteger(totalTimeoutMs) || totalTimeoutMs < 1 || totalTimeoutMs > 300_000) return failed('INVALID_FACTORY_TIMEOUT');

  const started = Date.now(), events: FactoryEvent[] = [], controller = new AbortController();
  const external = options.signal, relay = () => controller.abort();
  if (external?.aborted) controller.abort(); else external?.addEventListener('abort', relay, { once: true });
  let sequence = 0, repairAttempts = 0;
  let build: MultiAgentRunResult | null = null, validation: FactoryGateResult | null = null, playtest: FactoryGateResult | null = null;
  const runStage = <T>(name: FactoryStage, work: (signal: AbortSignal) => Promise<T>) =>
    stage(input.runId, name, ++sequence, started, stageTimeoutMs, totalTimeoutMs, controller.signal, events, options, work);
  const checkpoint = async (name: FactoryStage, signal: AbortSignal) => options.saveCheckpoint?.({
    runId: input.runId, stage: name, build: build ?? undefined, validation: validation ?? undefined,
    playtest, repairAttempts,
  }, signal);
  try {
    const plan = await runStage('plan', async (signal) => {
      const result = createAdaptiveGamePlan(input.prompt, input.adaptiveOptions);
      await checkpoint('plan', signal);
      return result;
    });
    build = await runStage('build', async (signal) => {
      const result = await runMultiAgentGamePipeline({
        seed: input.seed, prompt: input.prompt, context: input.context, adaptiveGamePlan: plan,
        buttonSize: input.buttonSize, preferredRepoId: input.preferredRepoId, variationSalt: input.variationSalt,
      });
      build = result;
      await checkpoint('build', signal);
      return result;
    });
    const maxRepairs = input.maxRepairAttempts ?? 0;
    while (true) {
      validation = await runStage('validate', async (signal) => {
        const result = gate({ passed: build!.validation.readyForRelease, checks: build!.validation.checks.map((item) => ({
          id: item.id, passed: item.passed, detail: truncateCodePoints(item.label, 256),
        })) });
        validation = result;
        await checkpoint('validate', signal);
        return result;
      });
      if (!validation.passed) playtest = null;
      else if (options.playtest) {
        playtest = await runStage('playtest', async (signal) => {
          const result = gate(await options.playtest!(build!, signal));
          playtest = result;
          await checkpoint('playtest', signal);
          return result;
        });
      } else {
        playtest = null;
        emit({ runId: input.runId, sequence: ++sequence, stage: 'playtest', status: 'skipped',
          elapsedMs: Date.now() - started, code: 'PLAYTEST_ADAPTER_NOT_CONFIGURED' }, events, options);
      }
      if ((validation.passed && (playtest === null || playtest.passed)) || !options.repair || repairAttempts >= maxRepairs) break;
      repairAttempts += 1;
      build = await runStage('repair', async (signal) => {
        const repaired = await options.repair!({
          build: build!, validation: validation!, playtest, attempt: repairAttempts,
        }, signal);
        if (
          !repaired
          || typeof repaired !== 'object'
          || !repaired.validation
          || typeof repaired.validation.readyForRelease !== 'boolean'
          || !Array.isArray(repaired.validation.checks)
          || repaired.validation.checks.length === 0
        ) {
          throw new Error('INVALID_FACTORY_REPAIR_RESULT');
        }
        build = repaired;
        await checkpoint('repair', signal);
        return repaired;
      });
    }
    const status: FactoryStatus = !validation.passed ? 'blocked'
      : playtest === null ? 'needs_playtest' : playtest.passed ? 'completed' : 'blocked';
    return { runId: input.runId, status, build, validation, playtest, repairAttempts, elapsedMs: Date.now() - started, events };
  } catch (error) {
    return { runId: input.runId, status: 'failed', build, validation, playtest, repairAttempts,
      elapsedMs: Date.now() - started, events, failureCode: code(error) };
  } finally {
    external?.removeEventListener('abort', relay);
  }
}
