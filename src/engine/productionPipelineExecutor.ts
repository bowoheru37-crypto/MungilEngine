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

import { allocateNonRepeatingEntropy } from './entropy.ts';
import { computeChecksum } from './bytecode.ts';
import { base64ToUint8, clampInt } from './runtime/core.ts';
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
import { ENGINE_TO_ART_STYLE } from './artStyles.ts';
import { buildCreativeVariationPlan, formatCreativeVariationBrief } from './creativeVariation.ts';
import { createForgedImageFromPrompt } from './imageForge.ts';
import { compileMungilSource } from './mungilLang.ts';
import { inferRetroSfxPreset, synthesizeOfflineMusicWav, synthesizeRetroSfxWav } from './offlineMusicSynth.ts';
import {
  PRODUCTION_RUN_JOURNAL_LIMITS,
  PRODUCTION_RUN_JOURNAL_VERSION,
  applyProductionRunJournalEvent,
  replayProductionRunJournal,
  type ProductionRunJournalEvent,
  type ProductionRunSnapshot,
} from './productionRunJournal.ts';

/**
 * Derive a stable per-task creative seed from the logical generation run.
 * A fresh default run gets a fresh run ID; explicit run IDs remain replayable.
 * The executor passes the original logical run ID when resuming a suffixed journal run.
 */
export function deriveProductionTaskSeed(task: ProductionPromptTask, runId: string, baseSeed = 2026): number {
  if (!Number.isSafeInteger(baseSeed) || baseSeed < 0 || baseSeed > 0xffff_ffff) {
    throw new RangeError('PRODUCTION_CREATIVE_BASE_SEED_MUST_BE_UINT32');
  }
  const digest = computeChecksum(
    [baseSeed >>> 0, runId, task.id, task.target, computeChecksum(task.prompt)].join('|'),
  );
  return Number.parseInt(digest, 16) >>> 0;
}

function createDefaultProductionRunId(): string {
  const nativeId = globalThis.crypto?.randomUUID?.();
  if (typeof nativeId === 'string' && /^[a-f0-9-]{36}$/i.test(nativeId)) {
    return 'run_' + nativeId.replace(/-/g, '');
  }
  // Keep the existing 32-hex run-ID contract in browsers without randomUUID.
  // Each word comes from the shared non-repeating entropy allocator.
  const words = Array.from({ length: 4 }, () =>
    allocateNonRepeatingEntropy('production-run').toString(16).padStart(8, '0'),
  );
  return 'run_' + words.join('');
}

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

export interface PersistProductionArtifactInput {
  readonly runId: string;
  readonly task: ProductionPromptTask;
  readonly attempt: number;
  /** Stable across retry attempts for the same verified artifact content. */
  readonly idempotencyKey: string;
  readonly artifact: VerifiedPipelineArtifact;
  /** Verified bytes; persistence adapters must not mutate this buffer. */
  readonly bytes: Uint8Array;
}

export type PersistProductionArtifactFn = (
  input: PersistProductionArtifactInput
) => Promise<string | null> | string | null;

export interface ExecuteProductionPipelineOptions {
  readonly runId?: string;
  readonly maxAttempts?: number;
  readonly signal?: AbortSignal;
  readonly nowMs?: () => number;
  readonly taskExecutor?: ProductionTaskExecutorFn;
  /** Overrides the browser AssetRegistry adapter. Return null when no durable store is available. */
  readonly persistArtifact?: PersistProductionArtifactFn;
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
  /** Optional online scene-image generator hook; falls back explicitly to deterministic sceneCompositor if unavailable. */
  readonly sceneProvider?: SceneProviderTaskExecutorFn;
  /** When true, compares online scene provider output alongside the deterministic compositor using objective artifact checks. */
  readonly sceneProviderCompare?: boolean;
}

export interface SceneProviderTaskResult {
  readonly ok: boolean;
  readonly provider: string;
  readonly model: string;
  readonly format: 'png' | 'webp';
  readonly bytes?: Uint8Array;
  readonly width?: number;
  readonly height?: number;
  readonly latencyMs?: number;
  readonly sha256?: string;
  readonly decodeStatus?: 'decoded' | 'structure-only';
  readonly errorCode?: string;
}

export type SceneProviderTaskExecutorFn = (input: {
  readonly task: ProductionPromptTask;
  readonly brief: string;
  readonly seed: number;
  readonly width: number;
  readonly height: number;
  readonly signal?: AbortSignal;
}) => Promise<SceneProviderTaskResult | SceneProviderTaskResult[]>;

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

function extractHumanoidGenerationBrief(prompt: string): string {
  const marker = 'ORIGINAL USER BRIEF (preserve meaning and distinctive details):';
  const markerIndex = prompt.indexOf(marker);
  if (markerIndex < 0) return prompt.trim().slice(0, 500);
  const escapedNewline = String.fromCharCode(92) + 'n';
  let remainder = prompt.slice(markerIndex + marker.length).trim();
  while (remainder.startsWith(escapedNewline)) remainder = remainder.slice(escapedNewline.length).trimStart();
  const escapedSeparator = escapedNewline + escapedNewline;
  const actualSeparator = String.fromCharCode(10).repeat(2);
  const escapedIndex = remainder.indexOf(escapedSeparator);
  const actualIndex = remainder.indexOf(actualSeparator);
  const sectionEnd = escapedIndex < 0 ? actualIndex : actualIndex < 0 ? escapedIndex : Math.min(escapedIndex, actualIndex);
  return (sectionEnd >= 0 ? remainder.slice(0, sectionEnd) : remainder).trim().slice(0, 500);
}

function normalizeHumanoidPrompt(prompt: string): string {
  return prompt.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/ +/g, ' ');
}

function promptContainsAny(normalizedPrompt: string, phrases: readonly string[]): boolean {
  const tokens = normalizedPrompt.split(' ');
  return phrases.some((phrase) => {
    if (!phrase.includes(' ')) return tokens.includes(phrase);
    return normalizedPrompt.includes(phrase);
  });
}

function inferHumanoidArtStyle(prompt: string): 'stylized' | 'anime' | 'lowpoly' | 'cyberpunk' | 'semi_realistic' | 'realistic' {
  const normalized = normalizeHumanoidPrompt(prompt);
  if (normalized.includes('semi realistic')) return 'semi_realistic';
  if (promptContainsAny(normalized, ['anime', 'manga'])) return 'anime';
  if (promptContainsAny(normalized, ['low poly', 'lowpoly', 'faceted'])) return 'lowpoly';
  if (promptContainsAny(normalized, ['cyberpunk', 'neon noir'])) return 'cyberpunk';
  if (promptContainsAny(normalized, ['photoreal', 'photorealistic', 'photo real', 'realistic', 'physically based', 'pbr'])) return 'realistic';
  return 'stylized';
}

export function resolveProductionPipelineEnvironment(
  runtimeProcess: { readonly env?: Readonly<Record<string, string | undefined>> } | undefined,
): Record<string, string | undefined> {
  return runtimeProcess?.env ? { ...runtimeProcess.env } : {};
}

async function defaultOfflineTaskExecutor(
  task: ProductionPromptTask,
  context: {
    runId: string;
    attempt: number;
    idempotencyKey: string;
    generationSeed: number;
    generationRunId: string;
    signal?: AbortSignal;
    sceneProvider?: SceneProviderTaskExecutorFn;
    sceneProviderCompare?: boolean;
  }
): Promise<ProductionTaskAttemptOutcome> {
  const runtimeEnv = resolveProductionPipelineEnvironment(typeof process === 'undefined' ? undefined : process);
  const seed = deriveProductionTaskSeed(task, context.generationRunId, context.generationSeed);

  if (task.kind === 'scene' && task.target === 'scene_environment') {
    if (context.signal?.aborted) return { ok: false, errorCode: 'ABORT_SIGNAL', retryable: false };
    try {
      const { composeProceduralScene, compileSceneArtifact, compileSceneGlb } = await import('./sceneCompositor.ts');
      const brief = extractHumanoidGenerationBrief(task.prompt) || task.prompt;
      const sceneCreativePlan = buildCreativeVariationPlan({
        prompt: brief,
        seed: seed >>> 0,
        variationIndex: seed >>> 0,
      });
      const sceneVariationDirection = formatCreativeVariationBrief(sceneCreativePlan, { compact: true });
      const creativeBrief = brief + '\n\nCREATIVE VARIATION DIRECTION: ' + sceneVariationDirection;
      const targetWidth = 640;
      const targetHeight = 360;
      const scene = composeProceduralScene({
        prompt: creativeBrief,
        seed: seed >>> 0,
        width: targetWidth,
        height: targetHeight,
        artStyle: ENGINE_TO_ART_STYLE[sceneCreativePlan.styleId],
      });
      if (context.signal?.aborted) return { ok: false, errorCode: 'ABORT_SIGNAL', retryable: false };
      const glb = await compileSceneGlb(scene);
      if (glb.byteLength < 1 || glb.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes) {
        return { ok: false, errorCode: 'SCENE_GLB_BYTE_BUDGET_EXCEEDED', retryable: false };
      }

      const onlineGeneration = runtimeEnv.MUNGIL_SCENE_ONLINE_GENERATION?.trim().toLowerCase() === 'true';
      const comparisonConfig = runtimeEnv.MUNGIL_SCENE_COMPARISON_CANDIDATES_JSON?.trim() || '';
      if (comparisonConfig && !onlineGeneration) {
        return { ok: false, errorCode: 'SCENE_COMPARISON_REQUIRES_ONLINE_GENERATION', retryable: false };
      }

      const imageArtifacts: Array<{ artifactRef: string; format: EngineArtifactFormat; bytes: Uint8Array }> = [];
      let imageSummary = '';

      if (onlineGeneration) {
        const { generateImageWithProvider, compareImageGenerationResults } = await import('./imageGenerationProviders.ts');
        type SceneProviderCandidate = {
          provider: import('./imageGenerationProviders.ts').ImageProviderId;
          model?: string;
        };
        const candidates: SceneProviderCandidate[] = [];
        if (comparisonConfig) {
          if (comparisonConfig.length > 4_096) {
            return { ok: false, errorCode: 'SCENE_COMPARISON_CONFIGURATION_TOO_LARGE', retryable: false };
          }
          let parsed: unknown;
          try {
            parsed = JSON.parse(comparisonConfig);
          } catch {
            return { ok: false, errorCode: 'SCENE_COMPARISON_CONFIGURATION_INVALID', retryable: false };
          }
          if (!Array.isArray(parsed) || parsed.length < 2 || parsed.length > 4) {
            return { ok: false, errorCode: 'SCENE_COMPARISON_CANDIDATE_COUNT_INVALID', retryable: false };
          }
          const allowedProviders = [
            'stable-diffusion-webui', 'comfyui', 'cloudflare-workers-ai',
            'stability-ai', 'huggingface', 'pollinations-ai',
          ] as const;
          const freeOnly = runtimeEnv.MUNGIL_AI_FREE_ONLY?.trim().toLowerCase() !== 'false';
          const seenCandidates = new Set<string>();
          for (const candidateValue of parsed) {
            if (!candidateValue || typeof candidateValue !== 'object' || Array.isArray(candidateValue)) {
              return { ok: false, errorCode: 'SCENE_COMPARISON_CANDIDATE_INVALID', retryable: false };
            }
            const candidate = candidateValue as Record<string, unknown>;
            const provider = typeof candidate.provider === 'string' ? candidate.provider.trim() : '';
            if (!allowedProviders.includes(provider as typeof allowedProviders[number])) {
              return { ok: false, errorCode: 'SCENE_COMPARISON_PROVIDER_UNSUPPORTED', retryable: false };
            }
            const rawModel = candidate.model;
            let model: string | undefined;
            if (rawModel !== undefined) {
              if (typeof rawModel !== 'string' || !rawModel.trim() || rawModel.trim().length > 160 ||
                  /[\u0000-\u001f]/.test(rawModel)) {
                return { ok: false, errorCode: 'SCENE_COMPARISON_MODEL_INVALID', retryable: false };
              }
              model = rawModel.trim();
            }
            if (freeOnly && (provider === 'stability-ai' || provider === 'pollinations-ai')) {
              return { ok: false, errorCode: 'SCENE_COMPARISON_PROVIDER_BLOCKED_BY_FREE_ONLY_POLICY', retryable: false };
            }
            const uniqueKey = provider + '\u0000' + (model || '');
            if (seenCandidates.has(uniqueKey)) {
              return { ok: false, errorCode: 'SCENE_COMPARISON_DUPLICATE_CANDIDATE', retryable: false };
            }
            seenCandidates.add(uniqueKey);
            candidates.push({ provider: provider as SceneProviderCandidate['provider'], ...(model ? { model } : {}) });
          }
        } else {
          candidates.push({
            provider: (runtimeEnv.IMAGE_GENERATION_PROVIDER || 'auto') as SceneProviderCandidate['provider'],
          });
        }

        const generationPrompt = creativeBrief + '\nComplete playable environment scene. Wide establishing composition, coherent foreground, midground, distant background, terrain and architecture. Never return a single enlarged character sprite.';
        const generationOptions = candidates.map(candidate => ({
          provider: candidate.provider,
          ...(candidate.model ? { model: candidate.model } : {}),
          promptProfile: 'image' as const,
          prompt: generationPrompt,
          negativePrompt: 'single sprite, character portrait, icon, isolated object, cropped environment, text, watermark',
          seed: seed >>> 0,
          variationSalt: seed >>> 0,
          width: 1024,
          height: 576,
          aspectRatio: '16:9',
          signal: context.signal,
        }));
        let generatedResults: Awaited<ReturnType<typeof generateImageWithProvider>>[];
        try {
          generatedResults = await Promise.all(
            generationOptions.map(options => generateImageWithProvider(options, runtimeEnv)),
          );
        } catch (providerError) {
          const reason = providerError instanceof Error ? providerError.message : 'ONLINE_SCENE_PROVIDER_FAILED';
          return {
            ok: false,
            errorCode: sanitizeJournalToken(reason, 'ONLINE_SCENE_PROVIDER_FAILED', PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength),
            retryable: false,
          };
        }
        if (context.signal?.aborted) return { ok: false, errorCode: 'ABORT_SIGNAL', retryable: false };

        const verifiedOutputs: Array<{
          provider: string;
          model: string;
          bytes: Uint8Array;
          format: EngineArtifactFormat;
          sha256: string;
        }> = [];
        for (let index = 0; index < generatedResults.length; index++) {
          const generated = generatedResults[index]!;
          const candidate = candidates[index]!;
          if (candidate.provider !== 'auto' && generated.provider !== candidate.provider) {
            return { ok: false, errorCode: 'SCENE_PROVIDER_IDENTITY_MISMATCH', retryable: false };
          }
          if (candidate.model && generated.model !== candidate.model) {
            return { ok: false, errorCode: 'SCENE_PROVIDER_MODEL_MISMATCH', retryable: false };
          }
          if (generated.verificationStatus !== 'artifact-validated' || !generated.sha256 ||
              !/^[a-f0-9]{64}$/.test(generated.sha256) ||
              generated.width !== 1024 || generated.height !== 576 ||
              !Number.isSafeInteger(generated.byteLength) || generated.byteLength! < 1 ||
              generated.byteLength! > ENGINE_GENERATION_LIMITS.maxArtifactBytes) {
            return { ok: false, errorCode: 'SCENE_PROVIDER_ARTIFACT_NOT_VERIFIED', retryable: false };
          }
          const comma = generated.dataUrl.indexOf(',');
          if (comma < 0) return { ok: false, errorCode: 'SCENE_PROVIDER_DATA_URL_INVALID', retryable: false };
          const bytes = base64ToUint8(generated.dataUrl.slice(comma + 1));
          const format: EngineArtifactFormat = generated.mimeType === 'image/png'
            ? 'png'
            : generated.mimeType === 'image/webp'
              ? 'webp'
              : 'json';
          const actualSha256 = await computeBytesSha256Hex(bytes);
          if (format === 'json' || bytes.byteLength !== generated.byteLength || actualSha256 !== generated.sha256) {
            return { ok: false, errorCode: 'SCENE_PROVIDER_BYTE_VERIFICATION_FAILED', retryable: false };
          }
          verifiedOutputs.push({
            provider: generated.provider,
            model: generated.model,
            bytes,
            format,
            sha256: actualSha256,
          });
        }

        const comparison = comparisonConfig
          ? await compareImageGenerationResults(generatedResults)
          : null;
        for (let index = 0; index < verifiedOutputs.length; index++) {
          const output = verifiedOutputs[index]!;
          const artifactRef = sanitizeJournalToken(
            'asset:scene:image:' + task.id + ':' + String(index + 1) + ':' + output.sha256.slice(0, 16),
            'asset:scene:image:' + task.id,
            160,
          );
          imageArtifacts.push({ artifactRef, format: output.format, bytes: output.bytes });
        }
        if (comparison) {
          const pairs = comparison.pairs.map(pair =>
            pair.leftProvider + '/' + pair.leftModel + ' vs ' + pair.rightProvider + '/' + pair.rightModel +
            ' (pixelΔ=' + (pair.pixelDifference === null ? 'n/a' : pair.pixelDifference.toFixed(3)) +
            ', histogramΔ=' + (pair.histogramDistance === null ? 'n/a' : pair.histogramDistance.toFixed(3)) + ')',
          );
          imageSummary = 'Scene comparison: ' + verifiedOutputs.length +
            ' verified candidates; first configured candidate is the primary preview. Pairwise diversity diagnostics: ' +
            pairs.join('; ') + '. Pixel/histogram values are not a quality ranking.';
        } else {
          const generated = generatedResults[0]!;
          imageSummary = 'Online provider ' + generated.provider + '/' + generated.model +
            ' returned verified ' + generated.mimeType + ' (' + generated.byteLength + ' bytes, SHA-256 ' + generated.sha256 + ').';
        }
      } else {
        const onlineCandidates: SceneProviderTaskResult[] = [];
        const onlineErrors: string[] = [];
        if (context.sceneProvider) {
          try {
            const startedAt = Date.now();
            const raw = await context.sceneProvider({
              task,
              brief: creativeBrief,
              seed: seed >>> 0,
              width: targetWidth,
              height: targetHeight,
              signal: context.signal,
            });
            if (context.signal?.aborted) return { ok: false, errorCode: 'ABORT_SIGNAL', retryable: false };
            const list = Array.isArray(raw) ? raw : [raw];
            for (const item of list.slice(0, 6)) {
              onlineCandidates.push({
                ...item,
                latencyMs: item.latencyMs ?? Math.max(0, Date.now() - startedAt),
              });
            }
          } catch (providerError) {
            if (context.signal?.aborted) return { ok: false, errorCode: 'ABORT_SIGNAL', retryable: false };
            onlineErrors.push(providerError instanceof Error ? providerError.message.slice(0, 120) : 'ONLINE_SCENE_PROVIDER_FAILED');
          }
        }

        const validOnline: SceneProviderTaskResult[] = [];
        for (const candidate of onlineCandidates) {
          if (!candidate.ok ||
              (candidate.format !== 'png' && candidate.format !== 'webp') ||
              !(candidate.bytes instanceof Uint8Array) ||
              candidate.bytes.byteLength < 1 ||
              candidate.bytes.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes ||
              !/^[0-9a-f]{64}$/i.test(candidate.sha256 ?? '') ||
              candidate.width !== targetWidth ||
              candidate.height !== targetHeight) {
            continue;
          }
          const actualSha256 = await computeBytesSha256Hex(candidate.bytes);
          if (!actualSha256 || actualSha256.toLowerCase() !== candidate.sha256!.toLowerCase()) {
            continue;
          }
          const inspection = inspectGenerationArtifactStructureSync(candidate.format, candidate.bytes, actualSha256);
          if (!inspection.ok ||
              inspection.metrics.width !== targetWidth ||
              inspection.metrics.height !== targetHeight ||
              inspection.byteLength !== candidate.bytes.byteLength) {
            continue;
          }
          validOnline.push({ ...candidate, sha256: actualSha256 });
        }
        let useOffline = validOnline.length === 0;
        let selected: SceneProviderTaskResult | undefined = validOnline[0];
        if (validOnline.length > 0 && (context.sceneProviderCompare || validOnline.length > 1 || onlineErrors.length > 0)) {
          const offlinePreview = await compileSceneArtifact(scene);
          const { compareSceneProviderResults } = await import('./imageGenerationProviders.ts');
          const comparison = compareSceneProviderResults([
            ...onlineCandidates.map(candidate => {
              const verified = validOnline.some(valid =>
                valid.provider === candidate.provider &&
                valid.model === candidate.model &&
                valid.bytes === candidate.bytes &&
                valid.sha256?.toLowerCase() === candidate.sha256?.toLowerCase()
              );
              return {
                provider: candidate.provider,
                model: candidate.model,
                sourceKind: 'online-provider' as const,
                ok: verified,
                width: candidate.width,
                height: candidate.height,
                requestedWidth: targetWidth,
                requestedHeight: targetHeight,
                byteLength: candidate.bytes?.byteLength,
                latencyMs: candidate.latencyMs,
                sha256: verified ? candidate.sha256 : undefined,
                decodeStatus: candidate.decodeStatus,
                verificationStatus: (verified ? 'artifact-validated' : 'failed') as 'artifact-validated' | 'failed',
                errorCode: candidate.errorCode ?? (verified ? undefined : 'SCENE_PROVIDER_BYTE_VERIFICATION_FAILED'),
              };
            }),
            {
              provider: 'mungil-scene-compositor',
              model: 'deterministic-v1',
              sourceKind: 'deterministic-compositor',
              ok: true,
              width: offlinePreview.width,
              height: offlinePreview.height,
              requestedWidth: targetWidth,
              requestedHeight: targetHeight,
              byteLength: offlinePreview.byteLength,
              latencyMs: 0,
              sha256: offlinePreview.sha256,
              decodeStatus: 'decoded',
              verificationStatus: 'artifact-validated',
            },
          ]);
          const winner = comparison.winner;
          selected = winner?.sourceKind === 'online-provider'
            ? validOnline.find(candidate => candidate.sha256?.toLowerCase() === winner.sha256)
            : undefined;
          useOffline = !selected;
          if (!useOffline && selected) {
            imageArtifacts.push({
              artifactRef: sanitizeJournalToken('asset:scene:image:' + task.id + ':' + selected.sha256!.slice(0, 16), 'asset:scene:image:' + task.id, 160),
              format: selected.format,
              bytes: selected.bytes!,
            });
          } else {
            imageArtifacts.push({
              artifactRef: sanitizeJournalToken('asset:scene:image:' + task.id + ':' + offlinePreview.sha256.slice(0, 16), 'asset:scene:image:' + task.id, 160),
              format: offlinePreview.format,
              bytes: offlinePreview.bytes,
            });
          }
          imageSummary = 'Compared ' + comparison.totalCandidates + ' scene candidates; ' +
            (selected ? 'selected online ' + selected.provider + '/' + selected.model + '.' : 'deterministic compositor fallback selected.') +
            ' Visual aesthetics require human review.';
        } else if (selected) {
          imageArtifacts.push({
            artifactRef: sanitizeJournalToken('asset:scene:image:' + task.id + ':' + selected.sha256!.slice(0, 16), 'asset:scene:image:' + task.id, 160),
            format: selected.format,
            bytes: selected.bytes!,
          });
          imageSummary = 'Online provider ' + selected.provider + '/' + selected.model + ' returned an artifact validated by the scene provider contract.';
        } else {
          const offline = await compileSceneArtifact(scene);
          imageArtifacts.push({
            artifactRef: sanitizeJournalToken('asset:scene:image:' + task.id + ':' + offline.sha256.slice(0, 16), 'asset:scene:image:' + task.id, 160),
            format: offline.format,
            bytes: offline.bytes,
          });
          imageSummary = 'Deterministic offline scene image ' + offline.format.toUpperCase() +
            ' (' + offline.byteLength + ' bytes).' +
            (onlineErrors.length ? ' Online provider failed: ' + onlineErrors[0] + '.' : '');
        }
      }

      const totalSceneBytes = imageArtifacts.reduce((total, artifact) => total + artifact.bytes.byteLength, 0) + glb.byteLength;
      if (!imageArtifacts.length ||
          imageArtifacts.some(artifact => artifact.bytes.byteLength < 1 || artifact.bytes.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes) ||
          glb.byteLength < 1 || glb.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes ||
          totalSceneBytes > ENGINE_GENERATION_LIMITS.maxArtifactBytes) {
        return { ok: false, errorCode: 'SCENE_ARTIFACT_BYTE_BUDGET_EXCEEDED', retryable: false };
      }
      const glbRef = sanitizeJournalToken('asset:scene:glb:' + task.id + ':' + glb.sha256.slice(0, 16), 'asset:scene:glb:' + task.id, 160);
      return {
        ok: true,
        artifactRefs: [...imageArtifacts.map(artifact => artifact.artifactRef), glbRef],
        rawArtifactBytes: [
          ...imageArtifacts,
          { artifactRef: glbRef, format: 'glb', bytes: glb.bytes },
        ],
        summary: 'Composed layered environment (' + scene.objects.length + ' semantic props, ' +
          scene.layers.length + ' depth layers, ' + scene.tilemap.width + 'x' + scene.tilemap.height +
          ' runtime tiles). Creative variation ' + sceneCreativePlan.variantSignature +
          ' (' + sceneCreativePlan.styleLabel + '). ' + imageSummary + ' GLB includes ' + glb.meshCount +
          ' meshes and ' + glb.materialCount + ' PBR materials; GLB preflight and SHA-256 passed.',
      };
    } catch (error) {
      const errorCode = error instanceof Error
        ? sanitizeJournalToken(error.message, 'SCENE_COMPOSITION_FAILED', PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength)
        : 'SCENE_COMPOSITION_FAILED';
      return { ok: false, errorCode, retryable: false };
    }
  }

  if (task.kind === 'model' && task.target === '3d_humanoid') {
    if (context.signal?.aborted) return { ok: false, errorCode: 'ABORT_SIGNAL', retryable: false };
    let asset: import('./humanoidGenerator.ts').HumanoidAsset | null = null;
    try {
      const { generateHumanoidAsset, exportHumanoidGlb } = await import('./humanoidGenerator.ts');
      const generationSeed = deriveProductionTaskSeed(task, context.runId, context.generationSeed);
      const generationPrompt = extractHumanoidGenerationBrief(task.prompt);
      const artStyle = inferHumanoidArtStyle(task.prompt);
      const normalizedTaskPrompt = normalizeHumanoidPrompt(task.prompt);
      const headlessTextureFallback = typeof document === 'undefined';
      asset = generateHumanoidAsset({
        prompt: generationPrompt || task.target,
        seed: generationSeed,
        qualityTier: 'mobile',
        artStyle,
        includeArmor: promptContainsAny(normalizedTaskPrompt, ['armor', 'armour', 'armored', 'armoured', 'plate armor', 'knight']),
        includeCape: promptContainsAny(normalizedTaskPrompt, ['cape', 'cloak', 'mantle']),
      });
      if (!asset.report.valid) {
        return { ok: false, errorCode: 'HUMANOID_GENERATOR_QUALITY_GATE_FAILED', retryable: false };
      }
      if (asset.report.triangleCount > 32_000 || asset.report.boneCount > ENGINE_GENERATION_LIMITS.maxBones) {
        return { ok: false, errorCode: 'HUMANOID_MOBILE_BUDGET_EXCEEDED', retryable: false };
      }
      if (context.signal?.aborted) return { ok: false, errorCode: 'ABORT_SIGNAL', retryable: false };
      const bytes = await exportHumanoidGlb(asset, {
        includeDirectionalCameras: true,
        cameraOptions: {
          projection: promptContainsAny(normalizedTaskPrompt, ['first person', 'third person', 'perspective', 'over the shoulder'])
            ? 'perspective'
            : 'orthographic',
          cameraOrbitMode: 'fixed',
          aspectRatio: 16 / 9,
        },
      });
      if (context.signal?.aborted) return { ok: false, errorCode: 'ABORT_SIGNAL', retryable: false };
      if (bytes.byteLength === 0 || bytes.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes) {
        return { ok: false, errorCode: 'HUMANOID_GLB_BYTE_BUDGET_EXCEEDED', retryable: false };
      }
      const ref = sanitizeJournalToken(
        'asset:glb:humanoid:' + task.id + ':' + generationSeed.toString(16) + ':' + computeChecksum(task.prompt),
        'asset:glb:humanoid:' + task.id,
        160
      );
      return {
        ok: true,
        artifactRefs: [ref],
        rawArtifactBytes: [{ artifactRef: ref, format: 'glb', bytes }],
        summary: 'Generated mobile humanoid GLB (' + asset.report.triangleCount + ' triangles, ' +
          asset.report.boneCount + ' bones, ' + artStyle +
          ' profile) with eight directional camera nodes. Raster sprite rendering is a separate stage.' +
          (headlessTextureFallback
            ? ' Headless export omitted raster PBR maps because no Canvas encoder is available; the GLB carries scalar PBR materials, not the generated texture maps.'
            : ''),
      };
    } catch (error) {
      const errorCode = error instanceof Error
        ? sanitizeJournalToken(error.message, 'HUMANOID_GENERATION_FAILED', PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength)
        : 'HUMANOID_GENERATION_FAILED';
      return { ok: false, errorCode, retryable: false };
    } finally {
      asset?.dispose();
    }
  }

  if (task.kind === 'image' || task.kind === 'sprite' || task.kind === 'vfx') {
    // Use the run/task-derived seed as the variation axis as well as the base seed.
    // This keeps retries/resume reproducible while preventing the pipeline from
    // pinning every image task to the former zero-salt / zero-variant behavior.
    const variationSalt = (seed >>> 0) === 0 ? 1 : seed >>> 0;
    const onlineImageGeneration = runtimeEnv.MUNGIL_IMAGE_ONLINE_GENERATION?.trim().toLowerCase() === 'true';
    if (onlineImageGeneration) {
      try {
        const { generateImageWithProvider } = await import('./imageGenerationProviders.ts');
        const promptProfile = task.kind === 'sprite'
          ? 'sprite'
          : /texture/i.test(task.target)
            ? 'texture'
            : 'image';
        const squareOutput = promptProfile === 'sprite' || promptProfile === 'texture';
        const creativePlan = buildCreativeVariationPlan({
          prompt: task.prompt,
          seed: seed >>> 0,
          variationIndex: variationSalt,
        });
        const variationAppendix = '\n\nCREATIVE VARIATION DIRECTION: ' + formatCreativeVariationBrief(creativePlan, { compact: true, includeConstraints: false });
        const providerPrompt = task.prompt.length + variationAppendix.length <= 8_192
          ? task.prompt + variationAppendix
          : task.prompt;
        const generated = await generateImageWithProvider({
          provider: (runtimeEnv.IMAGE_GENERATION_PROVIDER || 'auto') as import('./imageGenerationProviders.ts').ImageProviderId,
          prompt: providerPrompt,
          negativePrompt: task.negativePrompt,
          seed: seed >>> 0,
          variationSalt,
          width: 1024,
          height: squareOutput ? 1024 : 576,
          aspectRatio: squareOutput ? '1:1' : '16:9',
          signal: context.signal,
        }, runtimeEnv);
        if (context.signal?.aborted) return { ok: false, errorCode: 'ABORT_SIGNAL', retryable: false };
        const format: EngineArtifactFormat | null = generated.mimeType === 'image/png'
          ? 'png'
          : generated.mimeType === 'image/webp'
            ? 'webp'
            : null;
        if (!format) return { ok: false, errorCode: 'IMAGE_PROVIDER_OUTPUT_FORMAT_UNSUPPORTED', retryable: false };
        const b64Part = generated.dataUrl.split(',')[1] ?? '';
        const bytes = base64ToUint8(b64Part);
        if (bytes.byteLength !== generated.byteLength || bytes.byteLength < 1 ||
            bytes.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes) {
          return { ok: false, errorCode: 'IMAGE_PROVIDER_OUTPUT_LENGTH_INVALID', retryable: false };
        }
        const actualSha256 = await computeBytesSha256Hex(bytes);
        if (!actualSha256 || (generated.sha256 && generated.sha256 !== actualSha256)) {
          return { ok: false, errorCode: 'IMAGE_PROVIDER_SHA256_MISMATCH', retryable: false };
        }
        const ref = sanitizeJournalToken(
          'asset:provider:' + task.kind + ':' + task.id + ':' + actualSha256.slice(0, 16),
          'asset:provider:' + task.id,
          160,
        );
        return {
          ok: true,
          artifactRefs: [ref],
          rawArtifactBytes: [{ artifactRef: ref, format, bytes }],
          summary: 'Generated provider-backed ' + format.toUpperCase() + ' via ' +
            generated.provider + '/' + generated.model + ' (' + bytes.byteLength + 'B, SHA-256 ' +
            actualSha256 + ', seed ' + generated.seed + ', variation salt ' + generated.variationSalt + ').',
        };
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'ONLINE_IMAGE_PROVIDER_FAILED';
        return {
          ok: false,
          errorCode: sanitizeJournalToken(reason, 'ONLINE_IMAGE_PROVIDER_FAILED', PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength),
          retryable: false,
        };
      }
    }

    // Offline generation must consume the same creative-direction contract as online
    // providers. Keep the user prompt authoritative and append only secondary art direction.
    const offlineCreativePlan = buildCreativeVariationPlan({
      prompt: task.prompt,
      seed: seed >>> 0,
      variationIndex: variationSalt,
    });
    const offlineVariationPrompt = task.prompt.length + 1_024 <= 16_384
      ? task.prompt + '\n\nCREATIVE VARIATION DIRECTION: ' +
        formatCreativeVariationBrief(offlineCreativePlan, { compact: true })
      : task.prompt;
    const forged = createForgedImageFromPrompt({
      prompt: offlineVariationPrompt,
      seed,
      salt: variationSalt,
      size: 64,
    });
    const b64Part = forged.dataUrl.split(',')[1] ?? '';
    const format: EngineArtifactFormat = forged.dataUrl.startsWith('data:image/svg+xml') ? 'svg' : 'png';
    const bytes = base64ToUint8(b64Part);
    const ref = sanitizeJournalToken(`asset:raster:${task.kind}:${forged.id}`, `asset:raster:${task.id}`, 160);
    return {
      ok: true,
      artifactRefs: [ref],
      rawArtifactBytes: [{ artifactRef: ref, format, bytes }],
      summary: `Synthesized deterministic ${format.toUpperCase()} (${bytes.byteLength}B, variation salt ${variationSalt}) for ${task.target}`,
    };
  }

  if (task.kind === 'voice') {
    // Voice direction is a specification until a compatible TTS runtime/provider is configured.
    // Do not mislabel a music track as a spoken character voice asset.
    const descriptor = JSON.stringify({
      schemaVersion: '1.0',
      taskId: task.id,
      kind: 'voice',
      target: task.target,
      voiceDirection: task.prompt,
      promptChecksum: computeChecksum(task.prompt),
      offlineStatus: 'provider-required',
      requiredCapability: 'audio-voice',
    });
    const bytes = new TextEncoder().encode(descriptor);
    const ref = sanitizeJournalToken(
      `asset:voice-plan:${task.id}:${computeChecksum(descriptor)}`,
      `asset:voice-plan:${task.id}`,
      160,
    );
    return {
      ok: true,
      artifactRefs: [ref],
      rawArtifactBytes: [{ artifactRef: ref, format: 'json', bytes }],
      summary: `Prepared a voice cue specification (${bytes.byteLength}B); no spoken audio was synthesized because this offline executor has no configured TTS runtime.`,
    };
  }

  if (task.kind === 'audio' && task.target === 'audio_sfx') {
    const preset = inferRetroSfxPreset(task.prompt);
    const synth = synthesizeRetroSfxWav(preset, seed);
    const sha256 = await computeBytesSha256Hex(synth.audioBytes);
    if (!sha256) return { ok: false, errorCode: 'OFFLINE_SFX_SHA256_FAILED', retryable: false };
    const ref = sanitizeJournalToken(
      `asset:sfx:wav:${task.id}:${sha256.slice(0, 16)}`,
      `asset:sfx:wav:${task.id}`,
      160,
    );
    return {
      ok: true,
      artifactRefs: [ref],
      rawArtifactBytes: [{ artifactRef: ref, format: 'wav', bytes: synth.audioBytes }],
      summary: `Synthesized offline ${synth.preset} SFX WAV (${synth.audioBytes.byteLength}B, ${synth.durationSec}s, ${synth.sampleRate}Hz) for ${task.target}.`,
    };
  }

  if (task.kind === 'audio') {
    const mode = task.target === 'audio_ambience' || /ambience|ambient|soundscape|room[- ]tone|suasana(?: lingkungan)?/i.test(task.prompt)
      ? 'ambient'
      : 'bgm';
    const synth = synthesizeOfflineMusicWav({
      prompt: task.prompt,
      mode,
      variationSeed: seed,
    });
    const ref = sanitizeJournalToken(`asset:wav:${synth.id}`, `asset:wav:${task.id}`, 160);
    return {
      ok: true,
      artifactRefs: [ref],
      rawArtifactBytes: [{ artifactRef: ref, format: 'wav', bytes: synth.audioBytes }],
      summary: `Synthesized offline ${mode} WAV (${synth.byteLength}B, ${synth.bpm} BPM) for ${task.target}`,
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

const ASSET_REGISTRY_MAX_SINGLE_BYTES = 24 * 1024 * 1024;

function artifactStorageDescriptor(format: EngineArtifactFormat): {
  extension: string;
  category: '3D' | 'Image' | 'Audio' | 'Other';
  mime: string;
} {
  switch (format) {
    case 'glb': return { extension: 'glb', category: '3D', mime: 'model/gltf-binary' };
    case 'png': return { extension: 'png', category: 'Image', mime: 'image/png' };
    case 'webp': return { extension: 'webp', category: 'Image', mime: 'image/webp' };
    case 'svg': return { extension: 'svg', category: 'Image', mime: 'image/svg+xml' };
    case 'wav': return { extension: 'wav', category: 'Audio', mime: 'audio/wav' };
    case 'ogg': return { extension: 'ogg', category: 'Audio', mime: 'audio/ogg' };
    case 'json': return { extension: 'json', category: 'Other', mime: 'application/json' };
    case 'mg': return { extension: 'mg', category: 'Other', mime: 'text/plain' };
    case 'mpak7': return { extension: 'mpak7', category: 'Other', mime: 'application/octet-stream' };
  }
}

/** Persists verified binary output to the existing bounded IndexedDB AssetRegistry. */
export async function persistProductionArtifactToAssetRegistry(
  input: PersistProductionArtifactInput
): Promise<string | null> {
  if (
    !input ||
    !input.artifact ||
    !/^[a-f0-9]{64}$/i.test(input.artifact.sha256) ||
    !(input.bytes instanceof Uint8Array) ||
    input.bytes.byteLength !== input.artifact.byteLength
  ) {
    throw new Error('ARTIFACT_PERSISTENCE_INPUT_INVALID');
  }
  if (input.bytes.byteLength > ASSET_REGISTRY_MAX_SINGLE_BYTES) {
    throw new Error('ASSET_REGISTRY_SINGLE_ARTIFACT_LIMIT');
  }

  const { isAssetRegistryAvailable, saveRegisteredAssets, getRegisteredAssetBytes } =
    await import('./runtime/assetRegistry.ts');
  if (!isAssetRegistryAvailable()) return null;

  const descriptor = artifactStorageDescriptor(input.artifact.format);
  const safeSegment = (value: string): string =>
    sanitizeJournalToken(value, 'item', 64).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
  const path = [
    'generated',
    safeSegment(input.runId),
    safeSegment(input.task.id),
    input.artifact.sha256.slice(0, 16),
    descriptor.extension,
  ].join('-');
  await saveRegisteredAssets([{
    path,
    category: descriptor.category,
    mime: descriptor.mime,
    size: input.bytes.byteLength,
    bytes: input.bytes,
  }], { collisionPolicy: 'replace' });

  const storedBytes = await getRegisteredAssetBytes(path);
  if (!storedBytes || storedBytes.byteLength !== input.artifact.byteLength) {
    throw new Error('ASSET_REGISTRY_READBACK_LENGTH_MISMATCH');
  }
  const storedSha256 = await computeBytesSha256Hex(storedBytes);
  if (!storedSha256 || storedSha256 !== input.artifact.sha256.toLowerCase()) {
    throw new Error('ASSET_REGISTRY_READBACK_HASH_MISMATCH');
  }
  return path;
}

async function persistVerifiedOutcomeArtifacts(
  outcome: Extract<ProductionTaskAttemptOutcome, { ok: true }>,
  verification: { verifiedArtifacts: VerifiedPipelineArtifact[] },
  task: ProductionPromptTask,
  context: { runId: string; attempt: number; idempotencyKey: string },
  persistArtifact: PersistProductionArtifactFn
): Promise<
  | { ok: true; verifiedArtifacts: VerifiedPipelineArtifact[]; artifactRefs: string[]; storageUnavailable: boolean }
  | { ok: false; errorCode: string }
> {
  if (!outcome.rawArtifactBytes || outcome.rawArtifactBytes.length === 0) {
    return {
      ok: true,
      verifiedArtifacts: verification.verifiedArtifacts,
      artifactRefs: verification.verifiedArtifacts.map((artifact) => artifact.artifactRef),
      storageUnavailable: false,
    };
  }
  if (outcome.rawArtifactBytes.length !== verification.verifiedArtifacts.length) {
    return { ok: false, errorCode: 'ARTIFACT_PERSISTENCE_ALIGNMENT_FAILED' };
  }

  const verifiedArtifacts: VerifiedPipelineArtifact[] = [];
  const artifactRefs: string[] = [];
  let storageUnavailable = false;
  try {
    for (let index = 0; index < outcome.rawArtifactBytes.length; index += 1) {
      const raw = outcome.rawArtifactBytes[index]!;
      const artifact = verification.verifiedArtifacts[index]!;
      const stableIdempotencyKey = sanitizeJournalToken(
        'persist:' + context.runId + ':' + task.id + ':' + artifact.sha256,
        'persist:' + task.id + ':' + artifact.sha256,
        PRODUCTION_RUN_JOURNAL_LIMITS.maxIdempotencyKeyLength
      );
      const persistedRef = await persistArtifact({
        runId: context.runId,
        task,
        attempt: context.attempt,
        idempotencyKey: stableIdempotencyKey,
        artifact,
        bytes: raw.bytes,
      });
      if (persistedRef !== null && (typeof persistedRef !== 'string' || !persistedRef.trim())) {
        return { ok: false, errorCode: 'ARTIFACT_PERSISTENCE_REFERENCE_INVALID' };
      }
      if (persistedRef === null) storageUnavailable = true;
      const artifactRef = persistedRef === null
        ? artifact.artifactRef
        : persistedRef.trim();
      if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,511}$/.test(artifactRef)) {
        return { ok: false, errorCode: 'ARTIFACT_PERSISTENCE_REFERENCE_INVALID' };
      }
      verifiedArtifacts.push({ ...artifact, artifactRef });
      artifactRefs.push(artifactRef);
    }
  } catch {
    return { ok: false, errorCode: 'ARTIFACT_PERSISTENCE_FAILED' };
  }

  return {
    ok: true,
    verifiedArtifacts,
    artifactRefs: Array.from(new Set(artifactRefs)),
    storageUnavailable,
  };
}

/**
 * Executes a compiled Game Production plan through the canonical ProductionRunJournal
 * reducer with bounded retries, optional repair, budgets, artifact persistence, and replay verification.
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
    : createDefaultProductionRunId();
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

  const maxAttempts = clampInt(options.maxAttempts, 1, 5, 2);
  const maxRepairAttemptsPerTask = clampInt(options.maxRepairAttemptsPerTask, 0, 2, 1);
  const maxTotalArtifactBytes = clampInt(
    options.maxTotalArtifactBytes,
    1024,
    ENGINE_GENERATION_LIMITS.maxTotalArtifactBytes,
    ENGINE_GENERATION_LIMITS.maxTotalArtifactBytes
  );
  const maxDurationMs = options.maxDurationMs !== undefined
    ? clampInt(options.maxDurationMs, 1, 600_000, 1)
    : undefined;
  const nowFn = options.nowMs ?? (() => Date.now());
  const executor: ProductionTaskExecutorFn = options.taskExecutor ?? ((t, ctx) =>
    defaultOfflineTaskExecutor(t, {
      ...ctx,
      generationSeed: compiled.request.seed,
      generationRunId: options.previousReport?.runId ?? runId,
      sceneProvider: options.sceneProvider,
      sceneProviderCompare: options.sceneProviderCompare,
    })
  );
  const persistArtifact = options.persistArtifact ?? persistProductionArtifactToAssetRegistry;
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
        let refs = Array.from(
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

        const persistence = await persistVerifiedOutcomeArtifacts(
          outcome,
          verification,
          currentTask,
          { runId, attempt, idempotencyKey },
          persistArtifact
        );
        if (!persistence.ok) {
          const canRetry = attempt < maxAttempts;
          sequence += 1;
          appendEvent({
            journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
            runId,
            eventId: 'evt_' + sequence,
            sequence,
            occurredAtMs: nextTimestamp(),
            type: 'task_failed',
            taskId: jTaskId,
            attempt,
            errorCode: sanitizeJournalToken(
              persistence.errorCode,
              'ARTIFACT_PERSISTENCE_FAILED',
              PRODUCTION_RUN_JOURNAL_LIMITS.maxErrorCodeLength
            ),
            retryable: canRetry,
          });
          if (!canRetry) failedDepIds.add(baseTask.id);
          continue;
        }
        if (options.signal?.aborted) {
          requestCancelIfNeeded('ABORT_SIGNAL');
          sequence += 1;
          appendEvent({
            journalVersion: PRODUCTION_RUN_JOURNAL_VERSION,
            runId,
            eventId: 'evt_' + sequence,
            sequence,
            occurredAtMs: nextTimestamp(),
            type: 'task_cancelled',
            taskId: jTaskId,
            attempt,
            reasonCode: 'ABORT_SIGNAL',
          });
          break;
        }
        if (persistence.artifactRefs.length > 0) refs = persistence.artifactRefs;

        if (outcome.summary) {
          summaries.set(
            jTaskId,
            persistence.storageUnavailable
              ? outcome.summary + ' Artifact bytes verified in memory; no durable store was available in this runtime.'
              : outcome.summary
          );
        }
        verifiedByTaskId.set(jTaskId, persistence.verifiedArtifacts);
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
