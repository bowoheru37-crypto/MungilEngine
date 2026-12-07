/**
 * Provider-neutral image generation execution adapters.
 *
 * Credentials and endpoint URLs are server-side configuration only. The local
 * procedural renderer remains a separate explicit fallback, never masquerading
 * as a diffusion model. Variation salt changes the actual sampler seed.
 */
import { createHash } from 'node:crypto';

export type ImageProviderId = 'auto' | 'local-fast-raster' | 'stable-diffusion-webui' | 'comfyui' | 'cloudflare-workers-ai' | 'stability-ai';
export interface ImageGenerationOptions {
  provider?: ImageProviderId;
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
  appliedParameters: Record<string, string | number | boolean>;
  ignoredParameters: string[];
}
export interface ImageProviderEnvironment {
  IMAGE_GENERATION_PROVIDER?: string;
  STABILITY_API_KEY?: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_IMAGE_MODEL?: string;
  STABLE_DIFFUSION_WEBUI_URL?: string;
  STABLE_DIFFUSION_WEBUI_USERNAME?: string;
  STABLE_DIFFUSION_WEBUI_PASSWORD?: string;
  COMFYUI_BASE_URL?: string;
  COMFYUI_WORKFLOW_JSON?: string;
  COMFYUI_NODE_MAP_JSON?: string;
}

const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 90_000;
const UINT32_MAX = 0xffff_ffff;

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.floor(value))) : fallback;
}
function clampFloat(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value)) : fallback;
}
function normalizeSeed(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? (Math.floor(value) >>> 0) : 2026;
}
export function deriveImageVariationSeed(baseSeed: number, variationSalt: number): number {
  const digest = createHash('sha256').update(String(baseSeed >>> 0)).update(':').update(String(variationSalt >>> 0)).digest();
  return digest.readUInt32BE(0) >>> 0;
}
function safeBaseUrl(value: string | undefined, label: string): URL {
  if (!value) throw new Error(label + '_NOT_CONFIGURED');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(label + '_URL_INVALID'); }
  const host = url.hostname.toLowerCase();
  const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1' || host === '10.0.2.2';
  if (url.username || url.password || url.search || url.hash || !(url.protocol === 'https:' || (url.protocol === 'http:' && local))) {
    throw new Error(label + '_URL_UNSAFE');
  }
  return url;
}
function boundedDataUrl(bytes: Uint8Array, mime: string): string {
  if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('IMAGE_OUTPUT_SIZE_INVALID');
  if (!/^image\/(png|jpeg|webp)$/.test(mime)) throw new Error('IMAGE_OUTPUT_MIME_UNSUPPORTED');
  return 'data:' + mime + ';base64,' + Buffer.from(bytes).toString('base64');
}
async function fetchWithTimeout(fetchImpl: typeof fetch, input: string | URL, init: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetchImpl(input, { ...init, signal: controller.signal }); }
  finally { clearTimeout(timer); }
}
async function readImageResponse(response: Response, provider: ImageGenerationResult['provider'], model: string, seed: number, salt: number, width: number, height: number, appliedParameters: ImageGenerationResult['appliedParameters'], ignoredParameters: string[]): Promise<ImageGenerationResult> {
  if (!response.ok) {
    const message = (await response.text()).slice(0, 500);
    throw new Error(provider.toUpperCase().replace(/-/g, '_') + '_HTTP_' + response.status + ':' + message);
  }
  const mime = (response.headers.get('content-type') || 'image/png').split(';')[0]!.trim().toLowerCase();
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { provider, model, seed, variationSalt: salt, width, height, mimeType: mime, dataUrl: boundedDataUrl(bytes, mime), appliedParameters, ignoredParameters };
}
function buildNormalized(input: ImageGenerationOptions) {
  if (typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 8_192) throw new Error('IMAGE_PROMPT_INVALID');
  const baseSeed = normalizeSeed(input.seed);
  const salt = normalizeSeed(input.variationSalt);
  const seed = deriveImageVariationSeed(baseSeed, salt);
  const width = clampInt(input.width, 1024, 256, 2048);
  const height = clampInt(input.height, 1024, 256, 2048);
  return {
    prompt: input.prompt.trim(),
    negativePrompt: (input.negativePrompt || '').slice(0, 8_192),
    seed, salt, width, height,
    steps: clampInt(input.steps, 28, 1, 100),
    cfgScale: clampFloat(input.cfgScale, 7, 0, 30),
    sampler: (input.sampler || 'DPM++ 2M').slice(0, 80),
    scheduler: (input.scheduler || 'karras').slice(0, 80),
    denoise: clampFloat(input.denoise, 1, 0, 1),
    guidanceScale: clampFloat(input.guidanceScale, 7, 0, 30),
    aspectRatio: (input.aspectRatio || '1:1').slice(0, 16),
    stylePreset: (input.stylePreset || '').slice(0, 80),
    model: (input.model || '').slice(0, 160),
  };
}

async function runStableDiffusionWebUi(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const root = safeBaseUrl(env.STABLE_DIFFUSION_WEBUI_URL, 'STABLE_DIFFUSION_WEBUI');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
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
  const response = await fetchWithTimeout(fetchImpl, new URL('/sdapi/v1/txt2img', root), { method: 'POST', headers, body: JSON.stringify(body) });
  if (!response.ok) throw new Error('STABLE_DIFFUSION_WEBUI_HTTP_' + response.status + ':' + (await response.text()).slice(0, 500));
  const json = await response.json() as { images?: string[]; info?: string };
  const encoded = json.images?.[0];
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 256) throw new Error('STABLE_DIFFUSION_WEBUI_IMAGE_INVALID');
  const bytes = Buffer.from(encoded.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  const dataUrl = boundedDataUrl(bytes, 'image/png');
  return { provider: 'stable-diffusion-webui', model: input.model || 'configured-checkpoint', seed: input.seed, variationSalt: input.salt, width: input.width, height: input.height, mimeType: 'image/png', dataUrl, appliedParameters: { seed: input.seed, width: input.width, height: input.height, steps: input.steps, cfgScale: input.cfgScale, sampler: input.sampler, scheduler: input.scheduler, denoise: input.denoise }, ignoredParameters: ['guidanceScale', 'stylePreset', 'aspectRatio'] };
}

async function runCloudflare(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const token = env.CLOUDFLARE_API_TOKEN?.trim();
  const account = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!token || !account) throw new Error('CLOUDFLARE_IMAGE_NOT_CONFIGURED');
  const model = input.model || env.CLOUDFLARE_IMAGE_MODEL || '@cf/black-forest-labs/flux-1-schnell';
  const url = 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(account) + '/ai/run/' + model.split('/').map(encodeURIComponent).join('/');
  const response = await fetchWithTimeout(fetchImpl, url, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'image/png' },
    body: JSON.stringify({ prompt: input.prompt, width: input.width, height: input.height, num_steps: input.steps, guidance: input.guidanceScale, seed: input.seed }),
  });
  if (!response.ok) throw new Error('CLOUDFLARE_IMAGE_HTTP_' + response.status + ':' + (await response.text()).slice(0, 500));
  const mime = (response.headers.get('content-type') || '').toLowerCase();
  if (mime.startsWith('image/')) return readImageResponse(response, 'cloudflare-workers-ai', model, input.seed, input.salt, input.width, input.height, { seed: input.seed, width: input.width, height: input.height, steps: input.steps, guidanceScale: input.guidanceScale }, ['negativePrompt', 'cfgScale', 'sampler', 'scheduler', 'denoise', 'stylePreset']);
  const json = await response.json() as { result?: { image?: string }; image?: string };
  const encoded = json.result?.image || json.image;
  if (typeof encoded !== 'string') throw new Error('CLOUDFLARE_IMAGE_RESPONSE_INVALID');
  const bytes = Buffer.from(encoded, 'base64');
  return { provider: 'cloudflare-workers-ai', model, seed: input.seed, variationSalt: input.salt, width: input.width, height: input.height, mimeType: 'image/png', dataUrl: boundedDataUrl(bytes, 'image/png'), appliedParameters: { seed: input.seed, width: input.width, height: input.height, steps: input.steps, guidanceScale: input.guidanceScale }, ignoredParameters: ['negativePrompt', 'cfgScale', 'sampler', 'scheduler', 'denoise', 'stylePreset'] };
}

async function runStability(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const key = env.STABILITY_API_KEY?.trim();
  if (!key) throw new Error('STABILITY_IMAGE_NOT_CONFIGURED');
  const form = new FormData();
  form.set('prompt', input.prompt);
  if (input.negativePrompt) form.set('negative_prompt', input.negativePrompt);
  form.set('seed', String(input.seed));
  form.set('aspect_ratio', input.aspectRatio);
  if (input.stylePreset) form.set('style_preset', input.stylePreset);
  form.set('output_format', 'png');
  const response = await fetchWithTimeout(fetchImpl, 'https://api.stability.ai/v2beta/stable-image/generate/core', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key, Accept: 'image/*' }, body: form,
  });
  return readImageResponse(response, 'stability-ai', input.model || 'stable-image-core', input.seed, input.salt, input.width, input.height,
    { seed: input.seed, aspectRatio: input.aspectRatio, outputFormat: 'png', ...(input.stylePreset ? { stylePreset: input.stylePreset } : {}) },
    ['width', 'height', 'steps', 'cfgScale', 'sampler', 'scheduler', 'denoise', 'guidanceScale']);
}

/**
 * Executes an actual image model. Auto mode only selects configured adapters;
 * it never silently labels a text-only model as an image generator.
 */
export async function generateImageWithProvider(
  options: ImageGenerationOptions,
  env: ImageProviderEnvironment = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<ImageGenerationResult> {
  const input = buildNormalized(options);
  const requested = options.provider || 'auto';
  if (requested === 'local-fast-raster') throw new Error('LOCAL_FAST_RASTER_IS_HANDLED_BY_IMAGE_FORGE');
  const attempts: Array<{ id: Exclude<ImageProviderId, 'auto' | 'local-fast-raster'>; run: () => Promise<ImageGenerationResult> }> = [];
  if (requested === 'auto' || requested === 'stable-diffusion-webui') attempts.push({ id: 'stable-diffusion-webui', run: () => runStableDiffusionWebUi(input, env, fetchImpl) });
  if (requested === 'auto' || requested === 'comfyui') {
    // ComfyUI requires a workflow graph and explicit node map. Refuse rather than
    // guessing node IDs or submitting a workflow with silently ignored controls.
    if (requested === 'comfyui') throw new Error(env.COMFYUI_BASE_URL && env.COMFYUI_WORKFLOW_JSON && env.COMFYUI_NODE_MAP_JSON ? 'COMFYUI_WORKFLOW_ADAPTER_PENDING_CONFIGURATION' : 'COMFYUI_WORKFLOW_NOT_CONFIGURED');
  }
  if (requested === 'auto' || requested === 'cloudflare-workers-ai') attempts.push({ id: 'cloudflare-workers-ai', run: () => runCloudflare(input, env, fetchImpl) });
  if (requested === 'auto' || requested === 'stability-ai') attempts.push({ id: 'stability-ai', run: () => runStability(input, env, fetchImpl) });
  if (!attempts.length) throw new Error('IMAGE_PROVIDER_UNSUPPORTED');
  const failures: string[] = [];
  for (const attempt of attempts) {
    try { return await attempt.run(); }
    catch (error) {
      const message = error instanceof Error ? error.message : 'PROVIDER_ERROR';
      failures.push(attempt.id + ':' + message.slice(0, 240));
      if (requested !== 'auto') throw error;
    }
  }
  throw new Error('NO_IMAGE_PROVIDER_SUCCEEDED:' + failures.join(' | ').slice(0, 1_200));
}
