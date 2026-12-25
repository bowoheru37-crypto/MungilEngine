/**
 * Provider-neutral image generation execution adapters.
 *
 * Credentials and endpoint URLs are server-side configuration only. The local
 * procedural renderer remains a separate explicit fallback, never masquerading
 * as a diffusion model. Variation salt changes the actual sampler seed.
 */
import { allocateNonRepeatingEntropy } from './entropy.ts';
import { computeBytesSha256Hex, inspectGenerationArtifactStructureSync, inspectJpegDimensions } from './generationContracts.ts';
import { decodeImageBytesToRgba } from './browserMediaDecoder.ts';
import { buildMungilProductionPrompt } from './promptTemplates.ts';
import { clampFinite, clampInt, isPublicHttpsOriginUrl, readBoundedResponseBytes, splitMix32 } from './runtime/core.ts';

export type ImageProviderId =
  | 'auto'
  | 'local-fast-raster'
  | 'stable-diffusion-webui'
  | 'comfyui'
  | 'cloudflare-workers-ai'
  | 'stability-ai'
  | 'huggingface'
  | 'pollinations-ai';
export interface ImageProviderRequestCredentials {
  provider: 'cloudflare-workers-ai' | 'stability-ai' | 'huggingface';
  apiKey: string;
  accountId?: string;
}
export type ImagePromptProfile = 'image' | 'sprite' | 'texture';
export interface ImageGenerationOptions {
  provider?: ImageProviderId;
  promptProfile?: ImagePromptProfile;
  prompt: string;
  negativePrompt?: string;
  seed?: number;
  variationSalt?: number;
  model?: string;
  width?: number;
  height?: number;
  steps?: number;
  cfgScale?: number;
  sampler?: string;
  scheduler?: string;
  denoise?: number;
  guidanceScale?: number;
  aspectRatio?: string;
  stylePreset?: string;
  signal?: AbortSignal;
}
export interface ImageGenerationResult {
  provider: Exclude<ImageProviderId, 'auto' | 'local-fast-raster'>;
  model: string;
  seed: number;
  variationSalt: number;
  width: number;
  height: number;
  mimeType: string;
  dataUrl: string;
  byteLength?: number;
  sha256?: string;
  verificationStatus?: 'artifact-validated';
  /** Actual pixel decode evidence; WebP/JPEG remain structural-only in headless Node. */
  decodeStatus?: 'decoded' | 'structure-only';
  skippedProviders?: Array<{ provider: string; reason: string }>;
  appliedParameters: Record<string, string | number | boolean>;
  ignoredParameters: string[];
  finishReason?: string;
}
export interface ImageProviderEnvironment {
  MUNGIL_AI_FREE_ONLY?: string;
  MUNGIL_AI_OFFLINE_ONLY?: string;
  IMAGE_GENERATION_PROVIDER?: string;
  STABILITY_API_KEY?: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_IMAGE_MODEL?: string;
  HF_TOKEN?: string;
  HUGGINGFACE_API_KEY?: string;
  HF_IMAGE_MODEL?: string;
  MUNGIL_T2I_02_API_KEY?: string;
  MUNGIL_T2I_02_MODEL?: string;
  STABLE_DIFFUSION_WEBUI_URL?: string;
  STABLE_DIFFUSION_WEBUI_USERNAME?: string;
  STABLE_DIFFUSION_WEBUI_PASSWORD?: string;
  COMFYUI_BASE_URL?: string;
  COMFYUI_WORKFLOW_JSON?: string;
  COMFYUI_NODE_MAP_JSON?: string;
}

const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const responseTimeouts = new WeakMap<Response, () => void>();
const DEFAULT_TIMEOUT_MS = process.env.VERCEL ? 25_000 : 90_000;

function normalizeSeed(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? (Math.floor(value) >>> 0) : 2026;
}
export function deriveImageVariationSeed(baseSeed: number, variationSalt: number): number {
  // The sampler accepts a uint32 seed. Use the shared avalanche mixer rather than
  // importing Node crypto into a browser-shared module; artifact integrity still
  // uses the full SHA-256 digest through Web Crypto below.
  const seed = normalizeSeed(baseSeed);
  const salt = normalizeSeed(variationSalt);
  const mixed = (
    Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) +
    Math.imul(salt ^ 0xc2b2ae35, 0x27d4eb2f)
  ) >>> 0;
  return splitMix32(mixed) || 1;
}
const isPublicHttpsImageEndpoint = isPublicHttpsOriginUrl;
const CLOUDFLARE_SUPPORTED_IMAGE_MODELS = new Set([
  '@cf/black-forest-labs/flux-2-dev',
  '@cf/black-forest-labs/flux-2-klein-4b',
  '@cf/black-forest-labs/flux-2-klein-9b',
]);
const STABILITY_ALLOWED_RATIOS = new Set(['16:9', '1:1', '21:9', '2:3', '3:2', '4:5', '5:4', '9:16', '9:21']);
const STABILITY_ALLOWED_STYLES = new Set(['3d-model', 'analog-film', 'anime', 'cinematic', 'comic-book', 'digital-art', 'enhance', 'fantasy-art', 'isometric', 'line-art', 'low-poly', 'modeling-compound', 'neon-punk', 'origami', 'photographic', 'pixel-art', 'tile-texture']);

function safeBaseUrl(value: string | undefined, label: string): URL {
  if (!value) throw new Error(label + '_NOT_CONFIGURED');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(label + '_URL_INVALID'); }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const octets = host.split('.').map(Number);
  const validIpv4 = octets.length === 4 && octets.every(n => Number.isInteger(n) && n >= 0 && n <= 255);
  const isLinkLocal = validIpv4 && octets[0] === 169 && octets[1] === 254;
  if (isLinkLocal) throw new Error(label + '_URL_UNSAFE');
  const privateIpv4 = validIpv4 &&
    (octets[0] === 10 || (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
      (octets[0] === 192 && octets[1] === 168));
  const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1' || host === '10.0.2.2' || privateIpv4;
  if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '') || !(url.protocol === 'https:' || (url.protocol === 'http:' && local))) {
    throw new Error(label + '_URL_UNSAFE');
  }
  return url;
}
async function readBoundedBytes(response: Response, limit: number): Promise<Uint8Array> {
  const cleanup = responseTimeouts.get(response);
  responseTimeouts.delete(response);
  try {
    const bytes = await readBoundedResponseBytes(response, limit, {
      checkContentLength: true,
      onExceedError: () => new Error('IMAGE_OUTPUT_SIZE_INVALID'),
    });
    if (!bytes) throw new Error('IMAGE_OUTPUT_SIZE_INVALID');
    return bytes;
  } finally {
    cleanup?.();
  }
}
async function readBoundedText(response: Response, limit: number): Promise<string> {
  const bytes = await readBoundedBytes(response, limit);
  return new TextDecoder().decode(bytes);
}
async function verifyAndInspectImageBytes(
  bytes: Uint8Array,
  mime: string,
  _fallbackWidth: number,
  _fallbackHeight: number,
): Promise<{ width: number; height: number; byteLength: number; sha256: string; decodeStatus: 'decoded' | 'structure-only' }> {
  if (!/^image\/(png|jpeg|webp)$/.test(mime)) {
    throw new Error('IMAGE_OUTPUT_MIME_UNSUPPORTED');
  }
  const sha256 = await computeBytesSha256Hex(bytes);
  if (!sha256) throw new Error('IMAGE_OUTPUT_HASH_FAILED');
  if (mime === 'image/png' || mime === 'image/webp') {
    const format = mime === 'image/png' ? 'png' : 'webp';
    const inspected = inspectGenerationArtifactStructureSync(format, bytes, sha256);
    if (!inspected.ok) {
      throw new Error(inspected.error === 'GENERATION_ARTIFACT_SIGNATURE_MISMATCH'
        ? 'IMAGE_OUTPUT_SIGNATURE_INVALID'
        : 'IMAGE_OUTPUT_DIMENSIONS_INVALID');
    }
    const width = inspected.metrics.width ?? 0;
    const height = inspected.metrics.height ?? 0;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 8192 || height > 8192 || width * height > 67_108_864) {
      throw new Error('IMAGE_OUTPUT_DIMENSIONS_INVALID');
    }
    if (mime === 'image/png' && width <= 2048 && height <= 2048) {
      try {
        const decoded = await decodeImageBytesToRgba(bytes, { maxDimension: 64, fileName: 'provider-output.png' });
        if (decoded.mime !== mime || decoded.width !== width || decoded.height !== height ||
            decoded.rgba.byteLength !== width * height * 4) {
          throw new Error('IMAGE_OUTPUT_DECODE_DIMENSIONS_INVALID');
        }
      } catch (error) {
        if (error instanceof Error && error.message === 'IMAGE_OUTPUT_DECODE_DIMENSIONS_INVALID') throw error;
        throw new Error('IMAGE_OUTPUT_DECODE_FAILED');
      }
      return { width, height, byteLength: bytes.byteLength, sha256, decodeStatus: 'decoded' };
    }
    return { width, height, byteLength: bytes.byteLength, sha256, decodeStatus: 'structure-only' };
  }
  const jpegCheck = inspectJpegDimensions(bytes);
  if (!jpegCheck.ok) {
    throw new Error(jpegCheck.details.includes('SOI') ? 'IMAGE_OUTPUT_SIGNATURE_INVALID' : 'IMAGE_OUTPUT_DIMENSIONS_INVALID');
  }
  return { width: jpegCheck.width, height: jpegCheck.height, byteLength: bytes.byteLength, sha256, decodeStatus: 'structure-only' };
}

function boundedDataUrl(bytes: Uint8Array, mime: string): string {
  if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('IMAGE_OUTPUT_SIZE_INVALID');
  if (!/^image\/(png|jpeg|webp)$/.test(mime)) throw new Error('IMAGE_OUTPUT_MIME_UNSUPPORTED');
  return 'data:' + mime + ';base64,' + Buffer.from(bytes).toString('base64');
}

function parseImageRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (/^\d{1,3}$/.test(trimmed)) {
    return Math.min(1_200, Math.max(50, Number(trimmed) * 1000));
  }
  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    return Math.min(1_200, Math.max(50, parsed - Date.now()));
  }
  return null;
}

function waitMsWithAbort(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  input: string | URL,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  externalSignal?: AbortSignal,
): Promise<Response> {
  if (externalSignal?.aborted) throw new Error('IMAGE_GENERATION_ABORTED');
  const makeController = () => {
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return {
      controller,
      cleanup: () => {
        clearTimeout(timer);
        externalSignal?.removeEventListener('abort', onExternalAbort);
      },
    };
  };

  let attempt = makeController();
  try {
    let response = await fetchImpl(input, { ...init, redirect: 'error', signal: attempt.controller.signal });
    if (!response.ok && (response.status === 429 || response.status === 503) && !externalSignal?.aborted) {
      const waitMs = parseImageRetryAfterMs(response.headers?.get('retry-after') ?? null);
      if (waitMs !== null) {
        attempt.cleanup();
        await response.body?.cancel().catch(() => undefined);
        const slept = await waitMsWithAbort(waitMs, externalSignal);
        if (!slept || externalSignal?.aborted) throw new Error('IMAGE_GENERATION_ABORTED');
        attempt = makeController();
        response = await fetchImpl(input, { ...init, redirect: 'error', signal: attempt.controller.signal });
      }
    }
    // Retain the controller cleanup itself; clearing only a wrapper timeout
    // left the original abort timer alive after the response body was consumed.
    responseTimeouts.set(response, attempt.cleanup);
    return response;
  } catch (error) {
    attempt.cleanup();
    if (externalSignal?.aborted) throw new Error('IMAGE_GENERATION_ABORTED');
    throw error;
  }
}

async function readImageResponse(response: Response, provider: ImageGenerationResult['provider'], model: string, seed: number, salt: number, width: number, height: number, appliedParameters: ImageGenerationResult['appliedParameters'], ignoredParameters: string[]): Promise<ImageGenerationResult> {
  if (!response.ok) {
    const message = (await readBoundedText(response, 2_048)).slice(0, 500);
    throw new Error(provider.toUpperCase().replace(/-/g, '_') + '_HTTP_' + response.status + ':' + message);
  }
  const mime = (response.headers.get('content-type') || 'image/png').split(';')[0]!.trim().toLowerCase();
  const bytes = await readBoundedBytes(response, MAX_IMAGE_BYTES);
  const inspected = await verifyAndInspectImageBytes(bytes, mime, width, height);
  const seedHeader = response.headers.get('seed');
  const responseSeed = seedHeader === null ? Number.NaN : Number(seedHeader);
  const actualSeed = Number.isInteger(responseSeed) && responseSeed >= 0 && responseSeed <= 4_294_967_294 ? responseSeed : seed;
  const finishReason = response.headers.get('finish-reason') || undefined;
  return {
    provider,
    model,
    seed: actualSeed,
    variationSalt: salt,
    width: inspected.width,
    height: inspected.height,
    mimeType: mime,
    dataUrl: boundedDataUrl(bytes, mime),
    byteLength: inspected.byteLength,
    sha256: inspected.sha256,
    verificationStatus: 'artifact-validated',
    decodeStatus: inspected.decodeStatus,
    appliedParameters: { ...appliedParameters, seed: actualSeed },
    ignoredParameters,
    ...(finishReason ? { finishReason } : {}),
  };
}
function buildNormalized(input: ImageGenerationOptions) {
  if (typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 8_192) throw new Error('IMAGE_PROMPT_INVALID');
  const baseSeed = normalizeSeed(input.seed);
  const salt = input.variationSalt === undefined ? allocateNonRepeatingEntropy('image-provider-variation') : normalizeSeed(input.variationSalt);
  const seed = deriveImageVariationSeed(baseSeed, salt);
  const width = clampInt(input.width, 256, 2048, 1024);
  const height = clampInt(input.height, 256, 2048, 1024);
  const negativePrompt = (input.negativePrompt || '').slice(0, 8_192);
  const structuredPrompt = input.promptProfile
    ? buildMungilProductionPrompt(input.promptProfile, {
        brief: input.prompt,
        negativePrompt,
        targetFormat: width + 'x' + height + ' image output',
        variationSeed: baseSeed,
        variationIndex: salt,
        constraints: ['Preserve explicit subject, composition and identity details from the source brief.'],
      })
    : input.prompt.trim();
  const prompt = structuredPrompt.length <= 8_192 ? structuredPrompt : input.prompt.trim();
  if (prompt.length > 8_192) throw new Error('IMAGE_PROMPT_INVALID');
  return {
    prompt,
    negativePrompt,
    seed, salt, width, height,
    steps: clampInt(input.steps, 1, 100, 28),
    cfgScale: clampFinite(input.cfgScale, 0, 30, 7),
    sampler: (input.sampler || 'DPM++ 2M').slice(0, 80),
    scheduler: (input.scheduler || 'karras').slice(0, 80),
    denoise: clampFinite(input.denoise, 0, 1, 1),
    guidanceScale: clampFinite(input.guidanceScale, 0, 30, 7),
    aspectRatio: (input.aspectRatio || '1:1').slice(0, 16),
    stylePreset: (input.stylePreset || '').slice(0, 80),
    model: (input.model || '').slice(0, 160),
    signal: input.signal,
  };
}

async function runStableDiffusionWebUi(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const root = safeBaseUrl(env.STABLE_DIFFUSION_WEBUI_URL, 'STABLE_DIFFUSION_WEBUI');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (Boolean(env.STABLE_DIFFUSION_WEBUI_USERNAME) !== Boolean(env.STABLE_DIFFUSION_WEBUI_PASSWORD)) throw new Error('STABLE_DIFFUSION_WEBUI_AUTH_INCOMPLETE');
  if (env.STABLE_DIFFUSION_WEBUI_USERNAME && env.STABLE_DIFFUSION_WEBUI_PASSWORD) {
    headers.Authorization = 'Basic ' + Buffer.from(env.STABLE_DIFFUSION_WEBUI_USERNAME + ':' + env.STABLE_DIFFUSION_WEBUI_PASSWORD).toString('base64');
  }
  const body = {
    prompt: input.prompt, negative_prompt: input.negativePrompt,
    seed: input.seed, width: input.width, height: input.height,
    steps: input.steps, cfg_scale: input.cfgScale, sampler_name: input.sampler,
    scheduler: input.scheduler, denoising_strength: input.denoise,
    batch_size: 1, n_iter: 1, override_settings: input.model ? { sd_model_checkpoint: input.model } : {},
  };
  const response = await fetchWithTimeout(fetchImpl, new URL('/sdapi/v1/txt2img', root), { method: 'POST', headers, body: JSON.stringify(body) }, DEFAULT_TIMEOUT_MS, input.signal);
  if (!response.ok) throw new Error('STABLE_DIFFUSION_WEBUI_HTTP_' + response.status + ':' + (await readBoundedText(response, 2_048)).slice(0, 500));
  const json = JSON.parse(await readBoundedText(response, 18 * 1024 * 1024)) as { images?: string[]; info?: string };
  const encoded = json.images?.[0];
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 256) throw new Error('STABLE_DIFFUSION_WEBUI_IMAGE_INVALID');
  const bytes = Buffer.from(encoded.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  const inspected = await verifyAndInspectImageBytes(bytes, 'image/png', input.width, input.height);
  const dataUrl = boundedDataUrl(bytes, 'image/png');
  return { provider: 'stable-diffusion-webui', model: input.model || 'configured-checkpoint', seed: input.seed, variationSalt: input.salt, width: inspected.width, height: inspected.height, mimeType: 'image/png', dataUrl, byteLength: inspected.byteLength, sha256: inspected.sha256, verificationStatus: 'artifact-validated', decodeStatus: inspected.decodeStatus, appliedParameters: { seed: input.seed, width: inspected.width, height: inspected.height, steps: input.steps, cfgScale: input.cfgScale, sampler: input.sampler, scheduler: input.scheduler, negativePrompt: Boolean(input.negativePrompt), ...(input.model ? { model: input.model } : {}) }, ignoredParameters: ['guidanceScale', 'denoise', 'stylePreset'] };
}

function normalizeComfySampler(value: string): string {
  const key = value.trim().toLowerCase();
  const known: Record<string, string> = {
    'dpm++ 2m': 'dpmpp_2m',
    'dpm++ 2m sde': 'dpmpp_2m_sde',
    'dpm++ sde': 'dpmpp_sde',
    'dpm++ 3m sde': 'dpmpp_3m_sde',
    'euler a': 'euler_ancestral',
    'euler ancestral': 'euler_ancestral',
    'heun': 'heun',
    'euler': 'euler',
    'lms': 'lms',
  };
  return known[key] || key.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

async function interruptComfyPrompt(fetchImpl: typeof fetch, root: URL, promptId: string): Promise<void> {
  try {
    const response = await fetchWithTimeout(fetchImpl, new URL('/interrupt', root), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ prompt_id: promptId }),
    }, 3_000);
    await response.body?.cancel().catch(() => undefined);
  } catch {
    // Cancellation is best-effort: preserve the caller's abort result even if
    // the local ComfyUI server is unavailable or has already completed the job.
  }
}

async function runComfyUi(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const root = safeBaseUrl(env.COMFYUI_BASE_URL, 'COMFYUI');
  if (!env.COMFYUI_WORKFLOW_JSON || env.COMFYUI_WORKFLOW_JSON.length > 1_000_000 || !env.COMFYUI_NODE_MAP_JSON || env.COMFYUI_NODE_MAP_JSON.length > 16_384) {
    throw new Error('COMFYUI_WORKFLOW_NOT_CONFIGURED');
  }
  let workflow: Record<string, Record<string, unknown>>;
  let map: Record<string, string>;
  try {
    workflow = JSON.parse(env.COMFYUI_WORKFLOW_JSON);
    map = JSON.parse(env.COMFYUI_NODE_MAP_JSON);
  } catch { throw new Error('COMFYUI_WORKFLOW_CONFIGURATION_INVALID'); }
  const nodes = Object.values(map);
  if (nodes.some(id => !/^\d{1,12}$/.test(id))) throw new Error('COMFYUI_NODE_MAP_INVALID');
  const getNode = (key: string) => {
    const id = map[key];
    if (!id || !workflow[id] || typeof workflow[id] !== 'object') throw new Error('COMFYUI_NODE_MAP_MISSING_' + key.toUpperCase());
    const node = workflow[id] as Record<string, unknown>;
    if (!node.inputs || typeof node.inputs !== 'object') throw new Error('COMFYUI_NODE_INPUTS_INVALID_' + key.toUpperCase());
    return node.inputs as Record<string, unknown>;
  };
  if (!map.positivePrompt || !map.sampler || !map.latent) throw new Error('COMFYUI_NODE_MAP_INCOMPLETE');
  if (!String((workflow[map.positivePrompt] as Record<string, unknown> | undefined)?.class_type || '').includes('CLIPTextEncode')) throw new Error('COMFYUI_POSITIVE_PROMPT_NODE_INVALID');
  if ((workflow[map.sampler] as Record<string, unknown> | undefined)?.class_type !== 'KSampler') throw new Error('COMFYUI_SAMPLER_NODE_INVALID');
  if (!String((workflow[map.latent] as Record<string, unknown> | undefined)?.class_type || '').includes('LatentImage')) throw new Error('COMFYUI_LATENT_NODE_INVALID');
  if (map.negativePrompt && !String((workflow[map.negativePrompt] as Record<string, unknown> | undefined)?.class_type || '').includes('CLIPTextEncode')) throw new Error('COMFYUI_NEGATIVE_PROMPT_NODE_INVALID');
  if (map.checkpoint && (workflow[map.checkpoint] as Record<string, unknown> | undefined)?.class_type !== 'CheckpointLoaderSimple') throw new Error('COMFYUI_CHECKPOINT_NODE_INVALID');
  getNode('positivePrompt').text = input.prompt;
  if (map.negativePrompt) getNode('negativePrompt').text = input.negativePrompt;
  if (map.sampler) {
    const sampler = getNode('sampler');
    sampler.seed = input.seed; sampler.steps = input.steps; sampler.cfg = input.cfgScale;
    sampler.sampler_name = normalizeComfySampler(input.sampler); sampler.scheduler = input.scheduler; sampler.denoise = input.denoise;
  }
  if (map.checkpoint && input.model) getNode('checkpoint').ckpt_name = input.model;
  if (map.latent) {
    const latent = getNode('latent');
    latent.width = input.width; latent.height = input.height;
    if (typeof latent.batch_size === 'number') latent.batch_size = 1;
  }
  const submitted = await fetchWithTimeout(fetchImpl, new URL('/prompt', root), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ prompt: workflow, client_id: 'mungil-engine' }),
  }, DEFAULT_TIMEOUT_MS, input.signal);
  if (!submitted.ok) throw new Error('COMFYUI_SUBMIT_HTTP_' + submitted.status + ':' + (await readBoundedText(submitted, 2_048)).slice(0, 400));
  const submitJson = JSON.parse(await readBoundedText(submitted, 64 * 1024)) as { prompt_id?: string; error?: unknown };
  const promptId = submitJson.prompt_id;
  if (typeof promptId !== 'string' || !/^[a-f0-9-]{8,80}$/i.test(promptId)) throw new Error('COMFYUI_PROMPT_ID_INVALID');
  const deadline = Date.now() + DEFAULT_TIMEOUT_MS;
  let history: Record<string, unknown> | undefined;
  try {
    while (Date.now() < deadline) {
      const slept = await waitMsWithAbort(750, input.signal);
      if (!slept || input.signal?.aborted) throw new Error('IMAGE_GENERATION_ABORTED');
      const pollTimeoutMs = Math.min(12_000, Math.max(1_000, deadline - Date.now()));
      const response = await fetchWithTimeout(fetchImpl, new URL('/history/' + encodeURIComponent(promptId), root), { headers: { Accept: 'application/json' } }, pollTimeoutMs, input.signal);
      if (!response.ok) { await readBoundedText(response, 1_024).catch(() => ''); continue; }
      const payload = JSON.parse(await readBoundedText(response, 2 * 1024 * 1024)) as Record<string, unknown>;
      const job = payload[promptId] as Record<string, unknown> | undefined;
      if (!job) continue;
      const status = job.status as Record<string, unknown> | undefined;
      if (status?.status_str === 'error' || status?.completed === false && Array.isArray(status?.messages) && status.messages.some((m) => JSON.stringify(m).includes('execution_error'))) {
        throw new Error('COMFYUI_EXECUTION_FAILED');
      }
      if (job.outputs && typeof job.outputs === 'object') { history = job; break; }
    }
  } catch (error) {
    if (input.signal?.aborted) {
      await interruptComfyPrompt(fetchImpl, root, promptId);
      throw new Error('IMAGE_GENERATION_ABORTED');
    }
    throw error;
  }
  if (!history) throw new Error('COMFYUI_GENERATION_TIMEOUT');
  const outputs = history.outputs as Record<string, { images?: Array<{ filename?: string; subfolder?: string; type?: string }> }>;
  const image = Object.values(outputs).flatMap(output => output.images || [])[0];
  if (!image?.filename || image.filename.length > 255 || /[\\/\\\\]/.test(image.filename)) throw new Error('COMFYUI_OUTPUT_IMAGE_MISSING');
  const viewUrl = new URL('/view', root);
  viewUrl.searchParams.set('filename', image.filename);
  viewUrl.searchParams.set('subfolder', image.subfolder || '');
  viewUrl.searchParams.set('type', image.type || 'output');
  const imageResponse = await fetchWithTimeout(fetchImpl, viewUrl, { headers: { Accept: 'image/png' } }, DEFAULT_TIMEOUT_MS, input.signal);
  const ignored = ['guidanceScale', 'stylePreset', 'aspectRatio'];
  if (input.negativePrompt && !map.negativePrompt) ignored.push('negativePrompt');
  if (input.model && !map.checkpoint) ignored.push('model');
  return readImageResponse(imageResponse, 'comfyui', input.model && map.checkpoint ? input.model : 'configured-workflow', input.seed, input.salt, input.width, input.height,
    { seed: input.seed, width: input.width, height: input.height, steps: input.steps, cfgScale: input.cfgScale, sampler: input.sampler, scheduler: input.scheduler, denoise: input.denoise },
    ignored);
}

async function runCloudflare(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const token = env.CLOUDFLARE_API_TOKEN?.trim();
  const account = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!token || !account) throw new Error('CLOUDFLARE_IMAGE_NOT_CONFIGURED');
  const model = input.model || env.CLOUDFLARE_IMAGE_MODEL || '@cf/black-forest-labs/flux-2-dev';
  if (!CLOUDFLARE_SUPPORTED_IMAGE_MODELS.has(model)) throw new Error('CLOUDFLARE_IMAGE_MODEL_UNSUPPORTED');
  const isKlein = model.includes('flux-2-klein');
  const url = 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(account) + '/ai/run/' + model.split('/').map(encodeURIComponent).join('/');
  const form = new FormData();
  form.set('prompt', input.prompt);
  form.set('width', String(Math.min(input.width, 1920)));
  form.set('height', String(Math.min(input.height, 1920)));
  form.set('guidance', String(input.guidanceScale));
  form.set('seed', String(input.seed));
  if (!isKlein) form.set('steps', String(Math.min(input.steps, 50)));
  const response = await fetchWithTimeout(fetchImpl, url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    body: form,
  }, DEFAULT_TIMEOUT_MS, input.signal);
  if (!response.ok) throw new Error('CLOUDFLARE_IMAGE_HTTP_' + response.status + ':' + (await readBoundedText(response, 2_048)).slice(0, 500));
  const mime = (response.headers.get('content-type') || '').toLowerCase();
  const applied = {
    seed: input.seed,
    width: Math.min(input.width, 1920),
    height: Math.min(input.height, 1920),
    guidanceScale: input.guidanceScale,
    ...(isKlein ? {} : { steps: Math.min(input.steps, 50) }),
  };
  const ignored = ['negativePrompt', 'cfgScale', 'sampler', 'scheduler', 'denoise', 'stylePreset', ...(isKlein ? ['steps'] : [])];
  if (mime.startsWith('image/')) {
    return readImageResponse(response, 'cloudflare-workers-ai', model, input.seed, input.salt, input.width, input.height, applied, ignored);
  }
  const json = JSON.parse(await readBoundedText(response, 18 * 1024 * 1024)) as { result?: { image?: string }; image?: string };
  const encoded = json.result?.image || json.image;
  if (typeof encoded !== 'string') throw new Error('CLOUDFLARE_IMAGE_RESPONSE_INVALID');
  const bytes = Buffer.from(encoded.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  const inspected = await verifyAndInspectImageBytes(bytes, 'image/png', input.width, input.height);
  return { provider: 'cloudflare-workers-ai', model, seed: input.seed, variationSalt: input.salt, width: inspected.width, height: inspected.height, mimeType: 'image/png', dataUrl: boundedDataUrl(bytes, 'image/png'), byteLength: inspected.byteLength, sha256: inspected.sha256, verificationStatus: 'artifact-validated', decodeStatus: inspected.decodeStatus, appliedParameters: applied, ignoredParameters: ignored };
}

async function runStability(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const key = env.STABILITY_API_KEY?.trim();
  if (!STABILITY_ALLOWED_RATIOS.has(input.aspectRatio)) throw new Error('STABILITY_ASPECT_RATIO_UNSUPPORTED');
  if (input.stylePreset && !STABILITY_ALLOWED_STYLES.has(input.stylePreset)) throw new Error('STABILITY_STYLE_PRESET_UNSUPPORTED');
  if (!key) throw new Error('STABILITY_IMAGE_NOT_CONFIGURED');
  const seed = Math.min(input.seed, 4_294_967_294);
  const form = new FormData();
  form.set('prompt', input.prompt);
  if (input.negativePrompt) form.set('negative_prompt', input.negativePrompt);
  form.set('seed', String(seed));
  form.set('aspect_ratio', input.aspectRatio);
  if (input.stylePreset) form.set('style_preset', input.stylePreset);
  form.set('output_format', 'png');
  const response = await fetchWithTimeout(fetchImpl, 'https://api.stability.ai/v2beta/stable-image/generate/core', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key, Accept: 'image/*' }, body: form,
  }, DEFAULT_TIMEOUT_MS, input.signal);
  return readImageResponse(response, 'stability-ai', 'stable-image-core', seed, input.salt, input.width, input.height,
    { seed, aspectRatio: input.aspectRatio, outputFormat: 'png', negativePrompt: Boolean(input.negativePrompt), ...(input.stylePreset ? { stylePreset: input.stylePreset } : {}) },
    ['width', 'height', 'steps', 'cfgScale', 'sampler', 'scheduler', 'denoise', 'guidanceScale', ...(input.model ? ['model'] : [])]);
}

const POLLINATIONS_DEFAULT_IMAGE_MODEL = 'black-forest-labs/flux.1-schnell';

function detectPollinationsImageMime(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  const asciiAt = (offset: number, value: string) =>
    bytes.length >= offset + value.length &&
    value.split('').every((character, index) => bytes[offset + index] === character.charCodeAt(0));
  if (bytes.length >= 8 &&
      bytes[0] === 0x89 && asciiAt(1, 'PNG') &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && asciiAt(0, 'RIFF') && asciiAt(8, 'WEBP')) return 'image/webp';
  return null;
}

async function runPollinations(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const key = env.MUNGIL_T2I_02_API_KEY?.trim();
  if (!key) throw new Error('POLLINATIONS_IMAGE_NOT_CONFIGURED');
  // Pollinations App Keys (pk_) are OAuth client identifiers, not API credentials.
  if (!/^sk_[!-~]{6,509}$/.test(key)) throw new Error('POLLINATIONS_IMAGE_KEY_INVALID');

  const model = env.MUNGIL_T2I_02_MODEL?.trim() || POLLINATIONS_DEFAULT_IMAGE_MODEL;
  if (model.length > 160 || !/^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*){0,2}$/.test(model)) {
    throw new Error('POLLINATIONS_IMAGE_MODEL_INVALID');
  }
  // The backend's configured model is the only model this server credential may spend on.
  if (input.model && input.model !== model) throw new Error('POLLINATIONS_IMAGE_MODEL_OVERRIDE_DENIED');

  const response = await fetchWithTimeout(fetchImpl, 'https://gen.pollinations.ai/v1/images/generations', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      model,
      prompt: input.prompt,
      size: input.width + 'x' + input.height,
      n: 1,
      seed: input.seed,
      response_format: 'b64_json',
      output_format: 'png',
    }),
  }, DEFAULT_TIMEOUT_MS, input.signal);

  if (!response.ok) {
    // Drain only a small bounded error body; never forward provider content or credentials.
    await readBoundedText(response, 2_048);
    throw new Error('POLLINATIONS_IMAGE_HTTP_' + response.status);
  }

  let payload: { data?: Array<{ b64_json?: string }> };
  try {
    payload = JSON.parse(await readBoundedText(response, 18 * 1024 * 1024)) as { data?: Array<{ b64_json?: string }> };
  } catch {
    throw new Error('POLLINATIONS_IMAGE_RESPONSE_INVALID');
  }
  const encoded = payload.data?.[0]?.b64_json;
  const maxEncodedBytes = Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 8;
  if (typeof encoded !== 'string' || encoded.length < 32 || encoded.length > maxEncodedBytes ||
      encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new Error('POLLINATIONS_IMAGE_RESPONSE_INVALID');
  }
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES || bytes.toString('base64') !== encoded) {
    throw new Error('IMAGE_OUTPUT_SIZE_OR_ENCODING_INVALID');
  }
  const mime = detectPollinationsImageMime(bytes);
  if (!mime) throw new Error('IMAGE_OUTPUT_SIGNATURE_INVALID');
  const inspected = await verifyAndInspectImageBytes(bytes, mime, input.width, input.height);

  return {
    provider: 'pollinations-ai',
    model,
    seed: input.seed,
    variationSalt: input.salt,
    width: inspected.width,
    height: inspected.height,
    mimeType: mime,
    dataUrl: boundedDataUrl(bytes, mime),
    byteLength: inspected.byteLength,
    sha256: inspected.sha256,
    verificationStatus: 'artifact-validated',
    decodeStatus: inspected.decodeStatus,
    appliedParameters: {
      model,
      size: input.width + 'x' + input.height,
      requestedSeed: input.seed,
      responseFormat: 'b64_json',
      outputFormat: 'png',
    },
    ignoredParameters: ['negativePrompt', 'steps', 'cfgScale', 'sampler', 'scheduler', 'denoise', 'guidanceScale', 'aspectRatio', 'stylePreset'],
  };
}


const HUGGINGFACE_IMAGE_MODEL_ALLOWLIST = new Set([
  'black-forest-labs/FLUX.1-schnell',
  'stabilityai/stable-diffusion-xl-base-1.0',
]);

async function runHuggingFace(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const token = env.HF_TOKEN?.trim() || env.HUGGINGFACE_API_KEY?.trim();
  if (!token) throw new Error('HF_TOKEN_MISSING');
  const candidateModel = input.model?.trim() || env.HF_IMAGE_MODEL?.trim() || 'black-forest-labs/FLUX.1-schnell';
  const model = HUGGINGFACE_IMAGE_MODEL_ALLOWLIST.has(candidateModel) ? candidateModel : 'black-forest-labs/FLUX.1-schnell';
  const seed = input.seed ?? 2026;
  const response = await fetchWithTimeout(
    fetchImpl,
    `https://router.huggingface.co/hf-inference/models/${model}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'image/png',
      },
      body: JSON.stringify({
        inputs: input.prompt,
        parameters: {
          ...(input.negativePrompt ? { negative_prompt: input.negativePrompt } : {}),
          width: input.width,
          height: input.height,
          ...(input.steps ? { num_inference_steps: input.steps } : {}),
          ...(input.cfgScale ? { guidance_scale: input.cfgScale } : {}),
          seed,
        },
      }),
    },
    30_000,
    input.signal,
  );
  return readImageResponse(
    response,
    'huggingface',
    model,
    seed,
    input.salt,
    input.width,
    input.height,
    {
      seed,
      width: input.width,
      height: input.height,
      ...(input.negativePrompt ? { negativePrompt: true } : {}),
      ...(input.steps ? { steps: input.steps } : {}),
      ...(input.cfgScale ? { cfgScale: input.cfgScale } : {}),
    },
    ['sampler', 'scheduler', 'denoise', 'guidanceScale', 'aspectRatio', 'stylePreset'],
  );
}

/**
 * Executes an actual image model. Auto mode only selects configured adapters;
 * it never silently labels a text-only model as an image generator and honors free-only routing.
 */
export async function generateImageWithProvider(
  options: ImageGenerationOptions,
  env: ImageProviderEnvironment = process.env,
  fetchImpl: typeof fetch = fetch,
  requestCredentials?: ImageProviderRequestCredentials,
): Promise<ImageGenerationResult> {
  if (options.signal?.aborted) throw new Error('IMAGE_GENERATION_ABORTED');
  const requested = options.provider || 'auto';
  // This adapter performs network-backed model inference only. Strict offline
  // requests must use the canonical local Image Forge/procedural renderer instead.
  if (env.MUNGIL_AI_OFFLINE_ONLY?.trim().toLowerCase() === 'true') {
    throw new Error('IMAGE_OFFLINE_ONLY_REMOTE_PROVIDER_DISABLED');
  }
  const input = buildNormalized(options);
  if (requestCredentials) {
    if (requestCredentials.provider !== requested) throw new Error('IMAGE_CREDENTIAL_PROVIDER_MISMATCH');
    if (requestCredentials.apiKey.trim().length < 9 || requestCredentials.apiKey.length > 512 ||
        requestCredentials.apiKey.includes(String.fromCharCode(13)) || requestCredentials.apiKey.includes(String.fromCharCode(10))) {
      throw new Error('IMAGE_API_KEY_INVALID');
    }
    const scopedEnv: ImageProviderEnvironment = { ...env };
    if (requestCredentials.provider === 'stability-ai') {
      scopedEnv.STABILITY_API_KEY = requestCredentials.apiKey.trim();
    } else if (requestCredentials.provider === 'huggingface') {
      scopedEnv.HF_TOKEN = requestCredentials.apiKey.trim();
    } else {
      if (!requestCredentials.accountId || !/^[A-Za-z0-9_-]{4,128}$/.test(requestCredentials.accountId.trim())) {
        throw new Error('IMAGE_ACCOUNT_ID_REQUIRED');
      }
      scopedEnv.CLOUDFLARE_API_TOKEN = requestCredentials.apiKey.trim();
      scopedEnv.CLOUDFLARE_ACCOUNT_ID = requestCredentials.accountId.trim();
    }
    env = scopedEnv;
  }
  if (requested === 'local-fast-raster') throw new Error('LOCAL_FAST_RASTER_IS_HANDLED_BY_IMAGE_FORGE');

  const freeOnly = env.MUNGIL_AI_FREE_ONLY?.trim().toLowerCase() !== 'false';
  if (freeOnly && (requested === 'stability-ai' || requested === 'pollinations-ai')) {
    throw new Error('IMAGE_PROVIDER_BLOCKED_BY_FREE_ONLY_POLICY');
  }
  const skippedProviders: Array<{ provider: string; reason: string }> = [];
  const attempts: Array<{ id: Exclude<ImageProviderId, 'auto' | 'local-fast-raster'>; run: () => Promise<ImageGenerationResult> }> = [];
  if (requested === 'auto' || requested === 'stable-diffusion-webui') attempts.push({ id: 'stable-diffusion-webui', run: () => runStableDiffusionWebUi(input, env, fetchImpl) });
  if (requested === 'auto' || requested === 'comfyui') {
    if (requested === 'comfyui' || (env.COMFYUI_BASE_URL && env.COMFYUI_WORKFLOW_JSON && env.COMFYUI_NODE_MAP_JSON)) {
      attempts.push({ id: 'comfyui', run: () => runComfyUi(input, env, fetchImpl) });
    }
  }
  if (requested === 'auto' || requested === 'cloudflare-workers-ai') attempts.push({ id: 'cloudflare-workers-ai', run: () => runCloudflare(input, env, fetchImpl) });
  if (requested === 'auto' || requested === 'huggingface') attempts.push({ id: 'huggingface', run: () => runHuggingFace(input, env, fetchImpl) });
  if (requested === 'pollinations-ai') {
    attempts.push({ id: 'pollinations-ai', run: () => runPollinations(input, env, fetchImpl) });
  } else if (requested === 'auto' && !freeOnly && env.MUNGIL_T2I_02_API_KEY?.trim()) {
    attempts.push({ id: 'pollinations-ai', run: () => runPollinations(input, env, fetchImpl) });
  } else if (requested === 'auto' && freeOnly && env.MUNGIL_T2I_02_API_KEY?.trim()) {
    skippedProviders.push({ provider: 'pollinations-ai', reason: 'excluded_by_free_only_policy' });
  }
  if (requested === 'stability-ai') {
    attempts.push({ id: 'stability-ai', run: () => runStability(input, env, fetchImpl) });
  } else if (requested === 'auto') {
    if (!freeOnly) {
      attempts.push({ id: 'stability-ai', run: () => runStability(input, env, fetchImpl) });
    } else if (env.STABILITY_API_KEY?.trim()) {
      skippedProviders.push({ provider: 'stability-ai', reason: 'excluded_by_free_only_policy' });
    }
  }

  if (requested === 'auto' && process.env.VERCEL) {
    // Vercel functions cannot reach private LAN inference hosts and have a
    // bounded request lifetime. Prefer one configured hosted provider.
    const hosted = attempts.filter(attempt =>
      (attempt.id === 'cloudflare-workers-ai' && Boolean(env.CLOUDFLARE_API_TOKEN?.trim() && env.CLOUDFLARE_ACCOUNT_ID?.trim()) && (!env.CLOUDFLARE_IMAGE_MODEL?.trim() || CLOUDFLARE_SUPPORTED_IMAGE_MODELS.has(env.CLOUDFLARE_IMAGE_MODEL.trim()))) ||
      (attempt.id === 'huggingface' && Boolean(env.HF_TOKEN?.trim() || env.HUGGINGFACE_API_KEY?.trim())) ||
      (!freeOnly && attempt.id === 'pollinations-ai' && Boolean(env.MUNGIL_T2I_02_API_KEY?.trim())) ||
      (!freeOnly && attempt.id === 'stability-ai' && Boolean(env.STABILITY_API_KEY?.trim())) ||
      (attempt.id === 'stable-diffusion-webui' && isPublicHttpsImageEndpoint(env.STABLE_DIFFUSION_WEBUI_URL)) ||
      (attempt.id === 'comfyui' && isPublicHttpsImageEndpoint(env.COMFYUI_BASE_URL) && Boolean(env.COMFYUI_WORKFLOW_JSON && env.COMFYUI_NODE_MAP_JSON))
    );
    hosted.sort((a, b) => {
      const priority = (attempt: typeof hosted[number]) =>
        attempt.id === 'huggingface' ? 0 :
        attempt.id === 'cloudflare-workers-ai' && env.CLOUDFLARE_IMAGE_MODEL?.includes('flux-2-klein') ? 1 :
        attempt.id === 'cloudflare-workers-ai' ? 2 :
        attempt.id === 'stability-ai' ? 3 : 4;
      return priority(a) - priority(b);
    });
    attempts.splice(0, attempts.length, ...hosted.slice(0, 1));
  }
  if (!attempts.length) throw new Error('IMAGE_PROVIDER_UNSUPPORTED');
  const failures: string[] = [];
  for (const attempt of attempts) {
    if (options.signal?.aborted) throw new Error('IMAGE_GENERATION_ABORTED');
    try {
      const res = await attempt.run();
      return skippedProviders.length > 0 ? { ...res, skippedProviders } : res;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'PROVIDER_ERROR';
      if (message === 'IMAGE_GENERATION_ABORTED' || options.signal?.aborted) throw error;
      failures.push(attempt.id + ':' + message.slice(0, 240));
      if (requested !== 'auto') throw error;
    }
  }
  throw new Error('NO_IMAGE_PROVIDER_SUCCEEDED:' + failures.join(' | ').slice(0, 1_200));
}

export interface SceneProviderComparisonCandidate {
  readonly provider: string;
  readonly model: string;
  readonly sourceKind: 'online-provider' | 'deterministic-compositor';
  readonly ok: boolean;
  readonly width?: number;
  readonly height?: number;
  readonly requestedWidth?: number;
  readonly requestedHeight?: number;
  readonly byteLength?: number;
  readonly latencyMs?: number;
  readonly sha256?: string;
  readonly decodeStatus?: 'decoded' | 'structure-only';
  readonly verificationStatus?: 'artifact-validated' | 'failed';
  readonly errorCode?: string;
}

export interface SceneProviderComparisonEntry {
  readonly rank: number;
  readonly provider: string;
  readonly model: string;
  readonly sourceKind: 'online-provider' | 'deterministic-compositor';
  readonly eligible: boolean;
  readonly decodeStatus: 'decoded' | 'structure-only' | 'none';
  readonly dimensionMatch: boolean;
  readonly byteLength: number;
  readonly latencyMs: number;
  readonly objectiveScore: number;
  readonly sha256?: string;
  readonly reason: string;
}

export interface SceneProviderComparisonReport {
  readonly winner: SceneProviderComparisonEntry | null;
  readonly ranked: readonly SceneProviderComparisonEntry[];
  readonly totalCandidates: number;
  readonly onlineSucceeded: number;
  readonly usedFallback: boolean;
  readonly note: string;
}

/**
 * Ranks scene generation outputs from multiple providers/models using strictly
 * objective artifact evidence (validation, pixel decode, resolution match,
 * byte efficiency, and latency). Never fabricates subjective aesthetic scores.
 */
export function compareSceneProviderResults(
  candidates: readonly SceneProviderComparisonCandidate[],
): SceneProviderComparisonReport {
  if (!Array.isArray(candidates)) {
    throw new TypeError('SCENE_COMPARISON_CANDIDATES_MUST_BE_AN_ARRAY');
  }
  const scored: Omit<SceneProviderComparisonEntry, 'rank'>[] = candidates.slice(0, 12).map((c) => {
    const byteLength = typeof c.byteLength === 'number' && Number.isFinite(c.byteLength) && c.byteLength > 0
      ? Math.floor(c.byteLength)
      : 0;
    const latencyMs = typeof c.latencyMs === 'number' && Number.isFinite(c.latencyMs) && c.latencyMs >= 0
      ? Math.round(c.latencyMs)
      : 0;
    const hasHash = typeof c.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(c.sha256);
    const eligible = Boolean(c.ok && c.verificationStatus === 'artifact-validated' && byteLength > 0 && hasHash);
    const decodeStatus: 'decoded' | 'structure-only' | 'none' = eligible
      ? (c.decodeStatus ?? 'structure-only')
      : 'none';
    const dimensionMatch = eligible &&
      typeof c.width === 'number' && typeof c.height === 'number' &&
      c.width > 0 && c.height > 0 &&
      (c.requestedWidth === undefined || c.width === c.requestedWidth) &&
      (c.requestedHeight === undefined || c.height === c.requestedHeight);

    let objectiveScore = 0;
    if (eligible) {
      objectiveScore += 100;
      if (c.sourceKind === 'online-provider') objectiveScore += 40;
      if (decodeStatus === 'decoded') objectiveScore += 30;
      if (dimensionMatch) objectiveScore += 20;
      // Bounded byte & latency efficiency tie-breakers (max +10 combined)
      if (byteLength <= 512 * 1024) objectiveScore += 5;
      else if (byteLength <= 2 * 1024 * 1024) objectiveScore += 3;
      if (latencyMs <= 3_000) objectiveScore += 5;
      else if (latencyMs <= 12_000) objectiveScore += 2;
    }

    const reason = !eligible
      ? (c.errorCode || 'ARTIFACT_VALIDATION_MISSING')
      : `${c.sourceKind}; ${decodeStatus}; ${dimensionMatch ? 'exact-size' : 'resized'}; ${byteLength}B; ${latencyMs}ms`;

    return {
      provider: String(c.provider || 'unknown').slice(0, 64),
      model: String(c.model || 'unknown').slice(0, 96),
      sourceKind: c.sourceKind,
      eligible,
      decodeStatus,
      dimensionMatch,
      byteLength,
      latencyMs,
      objectiveScore,
      ...(hasHash ? { sha256: c.sha256!.toLowerCase() } : {}),
      reason,
    };
  });

  scored.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (b.objectiveScore !== a.objectiveScore) return b.objectiveScore - a.objectiveScore;
    if (a.latencyMs !== b.latencyMs) return a.latencyMs - b.latencyMs;
    if (a.byteLength !== b.byteLength) return a.byteLength - b.byteLength;
    return a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model);
  });

  const ranked: SceneProviderComparisonEntry[] = scored.map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
  }));
  const winner = ranked.find((r) => r.eligible) ?? null;
  const onlineSucceeded = ranked.filter((r) => r.eligible && r.sourceKind === 'online-provider').length;
  const usedFallback = Boolean(winner && winner.sourceKind === 'deterministic-compositor');
  return {
    winner,
    ranked,
    totalCandidates: ranked.length,
    onlineSucceeded,
    usedFallback,
    note: 'Objective artifact comparison only; visual aesthetics require human/device review.',
  };
}

export interface ImageProviderComparisonPair {
  readonly leftProvider: ImageGenerationResult["provider"];
  readonly leftModel: string;
  readonly rightProvider: ImageGenerationResult["provider"];
  readonly rightModel: string;
  readonly sameDimensions: boolean;
  /** Coarse normalized pixel difference, not a subjective quality score. */
  readonly pixelDifference: number | null;
  /** Coarse RGB histogram distance, useful for spotting near-identical outputs. */
  readonly histogramDistance: number | null;
}
export interface ImageProviderComparisonReport {
  readonly outputs: readonly {
    provider: ImageGenerationResult["provider"];
    model: string;
    width: number;
    height: number;
    byteLength: number;
    sha256: string;
  }[];
  readonly pairs: readonly ImageProviderComparisonPair[];
}

/** Compare verified provider outputs for diversity; this does not rank artistic quality. */
export async function compareImageGenerationResults(
  results: readonly ImageGenerationResult[],
): Promise<ImageProviderComparisonReport> {
  if (!Array.isArray(results) || results.length < 2 || results.length > 4) {
    throw new RangeError("IMAGE_PROVIDER_COMPARISON_COUNT_OUT_OF_RANGE");
  }
  const decoded = await Promise.all(
    results.map(async (result) => {
      if (
        result.verificationStatus !== "artifact-validated" ||
        !result.sha256 ||
        !/^[a-f0-9]{64}$/.test(result.sha256) ||
        typeof result.dataUrl !== "string"
      ) {
        throw new Error("IMAGE_PROVIDER_COMPARISON_REQUIRES_VERIFIED_OUTPUTS");
      }
      const comma = result.dataUrl.indexOf(",");
      if (comma < 0)
        throw new Error("IMAGE_PROVIDER_COMPARISON_DATA_URL_INVALID");
      const bytes = Buffer.from(result.dataUrl.slice(comma + 1), "base64");
      const actualSha256 = await computeBytesSha256Hex(bytes);
      if (
        bytes.byteLength !== result.byteLength ||
        !actualSha256 ||
        actualSha256 !== result.sha256
      ) {
        throw new Error("IMAGE_PROVIDER_COMPARISON_BYTE_HASH_MISMATCH");
      }
      const image = await decodeImageBytesToRgba(bytes, {
        maxDimension: 128,
        fileName:
          result.mimeType === "image/webp" ? "provider.webp" : "provider.png",
      });
      return { result, image };
    }),
  );
  const pairs: ImageProviderComparisonPair[] = [];
  for (let left = 0; left < decoded.length; left++) {
    for (let right = left + 1; right < decoded.length; right++) {
      const a = decoded[left]!,
        b = decoded[right]!;
      const sameDimensions =
        a.image.width === b.image.width && a.image.height === b.image.height;
      let pixelDifference: number | null = null;
      let histogramDistance: number | null = null;
      if (sameDimensions) {
        const bins = 16;
        const histA = new Float64Array(bins * 3);
        const histB = new Float64Array(bins * 3);
        let absolute = 0;
        const samples = Math.min(a.image.width * a.image.height, 4096);
        const stride = Math.max(
          1,
          Math.floor((a.image.width * a.image.height) / samples),
        );
        let sampled = 0;
        for (
          let pixel = 0;
          pixel < a.image.width * a.image.height;
          pixel += stride
        ) {
          const offset = pixel * 4;
          for (let channel = 0; channel < 3; channel++) {
            const av = a.image.rgba[offset + channel] ?? 0;
            const bv = b.image.rgba[offset + channel] ?? 0;
            absolute += Math.abs(av - bv) / 255;
            histA[
              channel * bins + Math.min(bins - 1, Math.floor((av * bins) / 256))
            ]++;
            histB[
              channel * bins + Math.min(bins - 1, Math.floor((bv * bins) / 256))
            ]++;
          }
          sampled++;
        }
        pixelDifference = sampled > 0 ? absolute / (sampled * 3) : 0;
        let histogramDelta = 0;
        for (let index = 0; index < histA.length; index++) {
          histogramDelta +=
            Math.abs(histA[index]! - histB[index]!) / Math.max(1, sampled);
        }
        histogramDistance = histogramDelta / (2 * 3);
      }
      pairs.push({
        leftProvider: a.result.provider,
        leftModel: a.result.model,
        rightProvider: b.result.provider,
        rightModel: b.result.model,
        sameDimensions,
        pixelDifference,
        histogramDistance,
      });
    }
  }
  return {
    outputs: decoded.map(({ result }) => ({
      provider: result.provider,
      model: result.model,
      width: result.width,
      height: result.height,
      byteLength: result.byteLength ?? 0,
      sha256: result.sha256!,
    })),
    pairs,
  };
}
