/**
 * Provider-neutral image generation execution adapters.
 *
 * Credentials and endpoint URLs are server-side configuration only. The local
 * procedural renderer remains a separate explicit fallback, never masquerading
 * as a diffusion model. Variation salt changes the actual sampler seed.
 */
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

export type ImageProviderId = 'auto' | 'local-fast-raster' | 'stable-diffusion-webui' | 'comfyui' | 'cloudflare-workers-ai' | 'stability-ai' | 'pollinations-ai';
export interface ImageProviderRequestCredentials {
  provider: 'cloudflare-workers-ai' | 'stability-ai';
  apiKey: string;
  accountId?: string;
}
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
  finishReason?: string;
}
export interface ImageProviderEnvironment {
  IMAGE_GENERATION_PROVIDER?: string;
  STABILITY_API_KEY?: string;
  MUNGIL_T2I_02_API_KEY?: string;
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
const responseTimeouts = new WeakMap<Response, ReturnType<typeof setTimeout>>();
const DEFAULT_TIMEOUT_MS = process.env.VERCEL ? 25_000 : 90_000;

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
  return (digest.readUInt32BE(0) >>> 0) || 1;
}
function normalizedEndpointHost(url: URL): string {
  return url.hostname.toLowerCase().replace(/^\\[|\\]$/g, '').replace(/\\.$/, '');
}

function isLoopbackEndpointHost(host: string): boolean {
  const family = isIP(host);
  if (family === 4) return host.split('.')[0] === '127';
  return family === 6 && host === '::1';
}

function isLocalDevelopmentEndpoint(url: URL, host: string): boolean {
  return url.protocol === 'http:' && (
    host === 'localhost' || host.endsWith('.localhost') ||
    host === '10.0.2.2' || isLoopbackEndpointHost(host)
  );
}

function isReservedEndpointHostname(host: string): boolean {
  return host === 'localhost' || host.endsWith('.localhost') ||
    host.endsWith('.local') || host.endsWith('.internal') ||
    host === 'metadata.google.internal';
}

function isPublicHttpsImageEndpoint(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    const host = normalizedEndpointHost(url);
    return url.protocol === 'https:' && !url.username && !url.password &&
      !url.search && !url.hash && (url.pathname === '/' || url.pathname === '') &&
      isIP(host) === 0 && !isReservedEndpointHostname(host);
  } catch {
    return false;
  }
}

function safeBaseUrl(value: string | undefined, label: string): URL {
  if (!value) throw new Error(label + '_NOT_CONFIGURED');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(label + '_URL_INVALID'); }
  const host = normalizedEndpointHost(url);
  const localDevelopment = isLocalDevelopmentEndpoint(url, host);
  const literalIp = isIP(host) !== 0;
  const reservedName = isReservedEndpointHostname(host);
  const unsafeLiteral = literalIp && !localDevelopment;
  const unsafeReservedName = reservedName && !localDevelopment;
  if (url.username || url.password || url.search || url.hash ||
      (url.pathname !== '/' && url.pathname !== '') ||
      !(url.protocol === 'https:' || localDevelopment) ||
      unsafeLiteral || unsafeReservedName) {
    throw new Error(label + '_URL_UNSAFE');
  }
  return url;
}
async function readBoundedBytes(response: Response, limit: number): Promise<Uint8Array> {
  const timeout = responseTimeouts.get(response);
  responseTimeouts.delete(response);
  try {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > limit) throw new Error('IMAGE_OUTPUT_SIZE_INVALID');
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > limit) throw new Error('IMAGE_OUTPUT_SIZE_INVALID');
    return bytes;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel('response size limit exceeded').catch(() => undefined);
        throw new Error('IMAGE_OUTPUT_SIZE_INVALID');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
  } finally { if (timeout) clearTimeout(timeout); }
}
async function readBoundedText(response: Response, limit: number): Promise<string> {
  const bytes = await readBoundedBytes(response, limit);
  return new TextDecoder().decode(bytes);
}
function inspectImageDimensions(bytes: Uint8Array, mime: string, fallbackWidth: number, fallbackHeight: number): { width: number; height: number } {
  const data = Buffer.from(bytes);
  let width = fallbackWidth;
  let height = fallbackHeight;
  if (mime === 'image/png') {
    if (data.length < 24 || data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('IMAGE_OUTPUT_SIGNATURE_INVALID');
    width = data.readUInt32BE(16);
    height = data.readUInt32BE(20);
  } else if (mime === 'image/jpeg') {
    if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) throw new Error('IMAGE_OUTPUT_SIGNATURE_INVALID');
    let offset = 2;
    while (offset + 4 < data.length) {
      if (data[offset] !== 0xff) { offset += 1; continue; }
      const marker = data[offset + 1]!;
      const segmentLength = data.readUInt16BE(offset + 2);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        height = data.readUInt16BE(offset + 5);
        width = data.readUInt16BE(offset + 7);
        break;
      }
      if (segmentLength < 2) break;
      offset += 2 + segmentLength;
    }
  } else if (mime === 'image/webp') {
    if (data.length < 30 || data.toString('ascii', 0, 4) !== 'RIFF' || data.toString('ascii', 8, 12) !== 'WEBP') throw new Error('IMAGE_OUTPUT_SIGNATURE_INVALID');
    if (data.toString('ascii', 12, 16) === 'VP8X') {
      width = 1 + data.readUIntLE(24, 3);
      height = 1 + data.readUIntLE(27, 3);
    }
  }
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 8192 || height > 8192 || width * height > 67_108_864) {
    throw new Error('IMAGE_OUTPUT_DIMENSIONS_INVALID');
  }
  return { width, height };
}

function boundedDataUrl(bytes: Uint8Array, mime: string): string {
  if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('IMAGE_OUTPUT_SIZE_INVALID');
  if (!/^image\/(png|jpeg|webp)$/.test(mime)) throw new Error('IMAGE_OUTPUT_MIME_UNSUPPORTED');
  return 'data:' + mime + ';base64,' + Buffer.from(bytes).toString('base64');
}
async function fetchWithTimeout(fetchImpl: typeof fetch, input: string | URL, init: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(input, { ...init, redirect: 'error', signal: controller.signal });
    responseTimeouts.set(response, timer);
    return response;
  } catch (error) {
    clearTimeout(timer);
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
  const dimensions = inspectImageDimensions(bytes, mime, width, height);
  const seedHeader = response.headers.get('seed');
  const responseSeed = seedHeader === null ? Number.NaN : Number(seedHeader);
  const actualSeed = Number.isInteger(responseSeed) && responseSeed >= 0 && responseSeed <= 4_294_967_294 ? responseSeed : seed;
  const finishReason = response.headers.get('finish-reason') || undefined;
  return { provider, model, seed: actualSeed, variationSalt: salt, ...dimensions, mimeType: mime, dataUrl: boundedDataUrl(bytes, mime), appliedParameters: { ...appliedParameters, seed: actualSeed }, ignoredParameters, ...(finishReason ? { finishReason } : {}) };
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
  const response = await fetchWithTimeout(fetchImpl, new URL('/sdapi/v1/txt2img', root), { method: 'POST', headers, body: JSON.stringify(body) });
  if (!response.ok) throw new Error('STABLE_DIFFUSION_WEBUI_HTTP_' + response.status + ':' + (await readBoundedText(response, 2_048)).slice(0, 500));
  const json = JSON.parse(await readBoundedText(response, 18 * 1024 * 1024)) as { images?: string[]; info?: string };
  const encoded = json.images?.[0];
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 256) throw new Error('STABLE_DIFFUSION_WEBUI_IMAGE_INVALID');
  const bytes = Buffer.from(encoded.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  const dimensions = inspectImageDimensions(bytes, 'image/png', input.width, input.height);
  const dataUrl = boundedDataUrl(bytes, 'image/png');
  return { provider: 'stable-diffusion-webui', model: input.model || 'configured-checkpoint', seed: input.seed, variationSalt: input.salt, ...dimensions, mimeType: 'image/png', dataUrl, appliedParameters: { seed: input.seed, width: dimensions.width, height: dimensions.height, steps: input.steps, cfgScale: input.cfgScale, sampler: input.sampler, scheduler: input.scheduler, negativePrompt: Boolean(input.negativePrompt), ...(input.model ? { model: input.model } : {}) }, ignoredParameters: ['guidanceScale', 'denoise', 'stylePreset'] };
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
  });
  if (!submitted.ok) throw new Error('COMFYUI_SUBMIT_HTTP_' + submitted.status + ':' + (await readBoundedText(submitted, 2_048)).slice(0, 400));
  const submitJson = JSON.parse(await readBoundedText(submitted, 64 * 1024)) as { prompt_id?: string; error?: unknown };
  const promptId = submitJson.prompt_id;
  if (typeof promptId !== 'string' || !/^[a-f0-9-]{8,80}$/i.test(promptId)) throw new Error('COMFYUI_PROMPT_ID_INVALID');
  const deadline = Date.now() + DEFAULT_TIMEOUT_MS;
  let history: Record<string, unknown> | undefined;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 750));
    const response = await fetchWithTimeout(fetchImpl, new URL('/history/' + encodeURIComponent(promptId), root), { headers: { Accept: 'application/json' } }, 12_000);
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
  if (!history) throw new Error('COMFYUI_GENERATION_TIMEOUT');
  const outputs = history.outputs as Record<string, { images?: Array<{ filename?: string; subfolder?: string; type?: string }> }>;
  const image = Object.values(outputs).flatMap(output => output.images || [])[0];
  if (!image?.filename || image.filename.length > 255 || /[\\/\\\\]/.test(image.filename)) throw new Error('COMFYUI_OUTPUT_IMAGE_MISSING');
  const viewUrl = new URL('/view', root);
  viewUrl.searchParams.set('filename', image.filename);
  viewUrl.searchParams.set('subfolder', image.subfolder || '');
  viewUrl.searchParams.set('type', image.type || 'output');
  const imageResponse = await fetchWithTimeout(fetchImpl, viewUrl, { headers: { Accept: 'image/png' } });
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
  const supportedModels = new Set([
    '@cf/black-forest-labs/flux-2-dev',
    '@cf/black-forest-labs/flux-2-klein-4b',
    '@cf/black-forest-labs/flux-2-klein-9b',
  ]);
  if (!supportedModels.has(model)) throw new Error('CLOUDFLARE_IMAGE_MODEL_UNSUPPORTED');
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
  });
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
  const dimensions = inspectImageDimensions(bytes, 'image/png', input.width, input.height);
  return { provider: 'cloudflare-workers-ai', model, seed: input.seed, variationSalt: input.salt, ...dimensions, mimeType: 'image/png', dataUrl: boundedDataUrl(bytes, 'image/png'), appliedParameters: applied, ignoredParameters: ignored };
}


async function runPollinations(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const key = env.MUNGIL_T2I_02_API_KEY?.trim();
  if (!key) throw new Error('POLLINATIONS_IMAGE_NOT_CONFIGURED');
  if (key.length > 512 || key.includes(String.fromCharCode(13)) || key.includes(String.fromCharCode(10))) throw new Error('POLLINATIONS_IMAGE_KEY_INVALID');
  const model = input.model || 'black-forest-labs/flux.1-schnell';
  const supportedModels = new Set([
    'black-forest-labs/flux.1-schnell',
    'black-forest-labs/flux.2-klein-4b',
    'stability-ai/stable-image-core',
    'google/gemini-2.5-flash-image',
  ]);
  if (!supportedModels.has(model)) throw new Error('POLLINATIONS_IMAGE_MODEL_UNSUPPORTED');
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
    }),
  }, 25_000);
  if (!response.ok) {
    const detail = (await readBoundedText(response, 2_048)).slice(0, 300);
    throw new Error('POLLINATIONS_IMAGE_HTTP_' + response.status + ':' + detail);
  }
  const payload = JSON.parse(await readBoundedText(response, 18 * 1024 * 1024)) as {
    data?: Array<{ b64_json?: string; revised_prompt?: string }>;
  };
  const encoded = payload.data?.[0]?.b64_json;
  const maxEncoded = Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 16;
  if (typeof encoded !== 'string' || encoded.length < 32 || encoded.length > maxEncoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new Error('POLLINATIONS_IMAGE_RESPONSE_INVALID');
  }
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('IMAGE_OUTPUT_SIZE_INVALID');
  const mime = bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' :
    bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' :
    bytes.toString('ascii', 0, 4) === 'RIFF' ? 'image/webp' : '';
  if (!mime) throw new Error('IMAGE_OUTPUT_SIGNATURE_INVALID');
  const dimensions = inspectImageDimensions(bytes, mime, input.width, input.height);
  return {
    provider: 'pollinations-ai',
    model,
    seed: input.seed,
    variationSalt: input.salt,
    ...dimensions,
    mimeType: mime,
    dataUrl: boundedDataUrl(bytes, mime),
    appliedParameters: { seed: input.seed, width: dimensions.width, height: dimensions.height, responseFormat: 'b64_json' },
    ignoredParameters: ['negativePrompt', 'steps', 'cfgScale', 'sampler', 'scheduler', 'denoise', 'guidanceScale', 'aspectRatio', 'stylePreset'],
  };
}

async function runStability(input: ReturnType<typeof buildNormalized>, env: ImageProviderEnvironment, fetchImpl: typeof fetch): Promise<ImageGenerationResult> {
  const key = env.STABILITY_API_KEY?.trim();
  const allowedRatios = new Set(['16:9', '1:1', '21:9', '2:3', '3:2', '4:5', '5:4', '9:16', '9:21']);
  const allowedStyles = new Set(['3d-model', 'analog-film', 'anime', 'cinematic', 'comic-book', 'digital-art', 'enhance', 'fantasy-art', 'isometric', 'line-art', 'low-poly', 'modeling-compound', 'neon-punk', 'origami', 'photographic', 'pixel-art', 'tile-texture']);
  if (!allowedRatios.has(input.aspectRatio)) throw new Error('STABILITY_ASPECT_RATIO_UNSUPPORTED');
  if (input.stylePreset && !allowedStyles.has(input.stylePreset)) throw new Error('STABILITY_STYLE_PRESET_UNSUPPORTED');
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
  });
  return readImageResponse(response, 'stability-ai', 'stable-image-core', seed, input.salt, input.width, input.height,
    { seed, aspectRatio: input.aspectRatio, outputFormat: 'png', negativePrompt: Boolean(input.negativePrompt), ...(input.stylePreset ? { stylePreset: input.stylePreset } : {}) },
    ['width', 'height', 'steps', 'cfgScale', 'sampler', 'scheduler', 'denoise', 'guidanceScale', ...(input.model ? ['model'] : [])]);
}

/**
 * Executes an actual image model. Auto mode only selects configured adapters;
 * it never silently labels a text-only model as an image generator.
 */
export async function generateImageWithProvider(
  options: ImageGenerationOptions,
  env: ImageProviderEnvironment = process.env,
  fetchImpl: typeof fetch = fetch,
  requestCredentials?: ImageProviderRequestCredentials,
): Promise<ImageGenerationResult> {
  const input = buildNormalized(options);
  const requested = options.provider || 'auto';
  if (requestCredentials) {
    if (requestCredentials.provider !== requested) throw new Error('IMAGE_CREDENTIAL_PROVIDER_MISMATCH');
    if (requestCredentials.apiKey.trim().length < 9 || requestCredentials.apiKey.length > 512 ||
        requestCredentials.apiKey.includes(String.fromCharCode(13)) || requestCredentials.apiKey.includes(String.fromCharCode(10))) {
      throw new Error('IMAGE_API_KEY_INVALID');
    }
    const scopedEnv: ImageProviderEnvironment = { ...env };
    if (requestCredentials.provider === 'stability-ai') {
      scopedEnv.STABILITY_API_KEY = requestCredentials.apiKey.trim();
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
  const attempts: Array<{ id: Exclude<ImageProviderId, 'auto' | 'local-fast-raster'>; run: () => Promise<ImageGenerationResult> }> = [];
  if (requested === 'auto' || requested === 'stable-diffusion-webui') attempts.push({ id: 'stable-diffusion-webui', run: () => runStableDiffusionWebUi(input, env, fetchImpl) });
  if (requested === 'auto' || requested === 'comfyui') {
    if (requested === 'comfyui' || (env.COMFYUI_BASE_URL && env.COMFYUI_WORKFLOW_JSON && env.COMFYUI_NODE_MAP_JSON)) {
      attempts.push({ id: 'comfyui', run: () => runComfyUi(input, env, fetchImpl) });
    }
  }
  if (requested === 'auto' || requested === 'cloudflare-workers-ai') attempts.push({ id: 'cloudflare-workers-ai', run: () => runCloudflare(input, env, fetchImpl) });
  if (requested === 'auto' || requested === 'stability-ai') attempts.push({ id: 'stability-ai', run: () => runStability(input, env, fetchImpl) });
  if (requested === 'auto' || requested === 'pollinations-ai') attempts.push({ id: 'pollinations-ai', run: () => runPollinations(input, env, fetchImpl) });
  if (requested === 'auto' && process.env.VERCEL) {
    // Vercel functions cannot reach private LAN inference hosts and have a
    // bounded request lifetime. Prefer one configured hosted provider.
    const hosted = attempts.filter(attempt =>
      (attempt.id === 'cloudflare-workers-ai' && Boolean(env.CLOUDFLARE_API_TOKEN?.trim() && env.CLOUDFLARE_ACCOUNT_ID?.trim()) && (!env.CLOUDFLARE_IMAGE_MODEL?.trim() || ['@cf/black-forest-labs/flux-2-dev', '@cf/black-forest-labs/flux-2-klein-4b', '@cf/black-forest-labs/flux-2-klein-9b'].includes(env.CLOUDFLARE_IMAGE_MODEL.trim()))) ||
      (attempt.id === 'stability-ai' && Boolean(env.STABILITY_API_KEY?.trim())) ||
      (attempt.id === 'pollinations-ai' && Boolean(env.MUNGIL_T2I_02_API_KEY?.trim())) ||
      (attempt.id === 'stable-diffusion-webui' && isPublicHttpsImageEndpoint(env.STABLE_DIFFUSION_WEBUI_URL)) ||
      (attempt.id === 'comfyui' && isPublicHttpsImageEndpoint(env.COMFYUI_BASE_URL) && Boolean(env.COMFYUI_WORKFLOW_JSON && env.COMFYUI_NODE_MAP_JSON))
    );
    hosted.sort((a, b) => {
      const priority = (attempt: typeof hosted[number]) =>
        attempt.id === 'cloudflare-workers-ai' && env.CLOUDFLARE_IMAGE_MODEL?.includes('flux-2-klein') ? 0 :
        attempt.id === 'cloudflare-workers-ai' ? 1 :
        attempt.id === 'pollinations-ai' ? 2 :
        attempt.id === 'stability-ai' ? 3 : 4;
      return priority(a) - priority(b);
    });
    attempts.splice(0, attempts.length, ...hosted.slice(0, 1));
  }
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
