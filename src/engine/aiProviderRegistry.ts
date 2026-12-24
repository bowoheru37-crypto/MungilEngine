/**
 * Mungil AI Provider Hub registry.
 * This is a capability/configuration registry, not a claim that a provider quota
 * is currently available. Provider limits are authoritative only at the upstream API.
 */
export type AiTask = 'text' | 'web-search' | 'coding' | 'vision' | 'image-generation' | 'speech-to-text' | 'text-to-speech' | 'realtime-audio';

export interface AiProviderDefinition {
  id: string;
  label: string;
  envKeys: readonly string[];
  /** Capabilities advertised by the upstream provider/model family; not necessarily integrated here. */
  capabilities: readonly AiTask[];
  /** Tasks with a working Mungil Engine request adapter. */
  implementedTasks: readonly AiTask[];
  routingPriority: number;
  freeTier: 'recurring' | 'conditional' | 'unknown' | 'not-free';
  quotaUnit: 'requests-and-tokens' | 'neurons' | 'provider-defined' | 'none';
  privacyNote: string;
}

const DEFINITIONS: readonly AiProviderDefinition[] = [
  {
    id: 'brave-search',
    label: 'Brave Search API',
    envKeys: ['BRAVE_SEARCH_API_KEY', 'MUNGIL_WEB_01_API_KEY'],
    capabilities: ['web-search'],
    implementedTasks: ['web-search'],
    routingPriority: 10,
    freeTier: 'conditional',
    quotaUnit: 'requests-and-tokens',
    privacyNote: 'Search queries are sent to Brave Search; provider plan quotas, retention and terms apply.',
  },

  {
    id: 'ollama',
    label: 'Ollama (Local / Open Weights)',
    envKeys: ['OLLAMA_BASE_URL', 'OLLAMA_API_KEY', 'OLLAMA_TEXT_MODEL'],
    capabilities: ['text', 'coding', 'vision'],
    implementedTasks: ['text', 'coding'],
    routingPriority: 16,
    freeTier: 'recurring',
    quotaUnit: 'none',
    privacyNote: 'Runs locally or on your configured Ollama host; private network hosts are blocked on hosted serverless runtimes.',
  },
  {
    id: 'google-gemini',
    label: 'Google Gemini API',
    envKeys: ['GEMINI_API_KEY'],
    capabilities: ['text', 'coding', 'vision', 'speech-to-text', 'text-to-speech', 'realtime-audio'],
    implementedTasks: ['text'],
    routingPriority: 20,
    freeTier: 'recurring',
    quotaUnit: 'provider-defined',
    privacyNote: 'Google states free-tier content may be used to improve its products.',
  },
  {
    id: 'openai',
    label: 'OpenAI API',
    envKeys: ['OPENAI_API_KEY'],
    capabilities: ['text', 'coding'],
    implementedTasks: ['text', 'coding'],
    routingPriority: 25,
    freeTier: 'not-free',
    quotaUnit: 'requests-and-tokens',
    privacyNote: 'Requests are sent to OpenAI; API billing, model availability, data controls and retention terms apply.',
  },
  {
    id: 'groq',
    label: 'Groq',
    envKeys: ['GROQ_API_KEY'],
    capabilities: ['text', 'coding', 'speech-to-text', 'text-to-speech'],
    implementedTasks: ['text'],
    routingPriority: 30,
    freeTier: 'recurring',
    quotaUnit: 'requests-and-tokens',
    privacyNote: 'Limits vary by model and organization; verify current account limits.',
  },
  {
    id: 'cerebras',
    label: 'Cerebras Inference',
    envKeys: ['CEREBRAS_API_KEY'],
    capabilities: ['text', 'coding'],
    implementedTasks: ['text', 'coding'],
    routingPriority: 32,
    freeTier: 'recurring',
    quotaUnit: 'requests-and-tokens',
    privacyNote: 'Free developer tier offers recurring rate-limited token quotas; verify current terms and quotas.',
  },
  {
    id: 'cloudflare-workers-ai',
    label: 'Cloudflare Workers AI',
    envKeys: ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'],
    capabilities: ['text', 'coding', 'vision', 'image-generation', 'speech-to-text', 'text-to-speech'],
    implementedTasks: ['text', 'image-generation'],
    routingPriority: 40,
    freeTier: 'recurring',
    quotaUnit: 'neurons',
    privacyNote: 'Free allocation is shared across Workers AI models and measured in Neurons.',
  },
  {
    id: 'nvidia-nim',
    label: 'NVIDIA NIM',
    envKeys: ['NVIDIA_API_KEY'],
    capabilities: ['text', 'coding', 'vision'],
    implementedTasks: ['text', 'coding'],
    routingPriority: 35,
    freeTier: 'conditional',
    quotaUnit: 'provider-defined',
    privacyNote: 'Hosted free endpoints are model-specific and intended for prototyping; verify endpoint availability and terms before each release.',
  },
  {
    id: 'mistral',
    label: 'Mistral La Plateforme',
    envKeys: ['MISTRAL_API_KEY'],
    capabilities: ['text', 'coding'],
    implementedTasks: ['text', 'coding'],
    routingPriority: 38,
    freeTier: 'conditional',
    quotaUnit: 'requests-and-tokens',
    privacyNote: 'Experiment/free tier eligibility and retention policies depend on your Mistral workspace tier.',
  },
  {
    id: 'cohere',
    label: 'Cohere API',
    envKeys: ['COHERE_API_KEY'],
    capabilities: ['text', 'coding'],
    implementedTasks: ['text', 'coding'],
    routingPriority: 40,
    freeTier: 'conditional',
    quotaUnit: 'provider-defined',
    privacyNote: 'Trial/free API access and request limits depend on the account and model; do not assume unlimited or production access.',
  },
  {
    id: 'huggingface',
    label: 'Hugging Face Inference Router',
    envKeys: ['HF_TOKEN', 'HUGGINGFACE_API_KEY'],
    capabilities: ['text', 'coding', 'image-generation'],
    implementedTasks: ['text', 'coding', 'image-generation'],
    routingPriority: 46,
    freeTier: 'conditional',
    quotaUnit: 'requests-and-tokens',
    privacyNote: 'Routes open-weight text and image models under your HF token free monthly quota.',
  },
  {
    id: 'github-models',
    label: 'GitHub Models',
    envKeys: ['GITHUB_MODELS_TOKEN'],
    capabilities: ['text', 'coding'],
    implementedTasks: ['text', 'coding'],
    routingPriority: 48,
    freeTier: 'conditional',
    quotaUnit: 'requests-and-tokens',
    privacyNote: 'Free prototyping quota bound to a dedicated GITHUB_MODELS_TOKEN.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    envKeys: ['OPENROUTER_API_KEY'],
    capabilities: ['text', 'coding', 'vision'],
    implementedTasks: ['text'],
    routingPriority: 50,
    freeTier: 'conditional',
    quotaUnit: 'requests-and-tokens',
    privacyNote: 'Free model availability, upstream limits and data policies vary by model/provider.',
  },
  {
    id: 'local-fast-raster',
    label: 'Mungil Local Fast Raster Forge',
    envKeys: [],
    capabilities: ['image-generation'],
    implementedTasks: ['image-generation'],
    routingPriority: 100,
    freeTier: 'unknown',
    quotaUnit: 'none',
    privacyNote: 'Runs locally in the Mungil Engine procedural renderer; it is not a diffusion model.',
  },
  {
    id: 'stability-ai',
    label: 'Stability AI Image API',
    envKeys: ['STABILITY_API_KEY'],
    capabilities: ['image-generation'],
    implementedTasks: ['image-generation'],
    routingPriority: 55,
    freeTier: 'conditional',
    quotaUnit: 'provider-defined',
    privacyNote: 'Image generation is processed by Stability AI; account pricing and retention terms apply.',
  },
  {
    id: 'pollinations-ai',
    label: 'Pollinations Image API',
    envKeys: ['MUNGIL_T2I_02_API_KEY'],
    capabilities: ['image-generation'],
    implementedTasks: ['image-generation'],
    routingPriority: 56,
    freeTier: 'conditional',
    quotaUnit: 'provider-defined',
    privacyNote: 'Uses a server-side Pollinations secret key. Model access, account balance and charges depend on the key and selected model; not a guaranteed free tier.',
  },
  {
    id: 'stable-diffusion-webui',
    label: 'Local Stable Diffusion WebUI / Forge',
    envKeys: ['STABLE_DIFFUSION_WEBUI_URL'],
    capabilities: ['image-generation'],
    implementedTasks: ['image-generation'],
    routingPriority: 5,
    freeTier: 'unknown',
    quotaUnit: 'none',
    privacyNote: 'Requests are sent to the locally configured WebUI endpoint.',
  },
  {
    id: 'comfyui',
    label: 'Local ComfyUI',
    envKeys: ['COMFYUI_BASE_URL', 'COMFYUI_WORKFLOW_JSON', 'COMFYUI_NODE_MAP_JSON'],
    capabilities: ['image-generation'],
    implementedTasks: ['image-generation'],
    routingPriority: 6,
    freeTier: 'unknown',
    quotaUnit: 'none',
    privacyNote: 'Requests are sent to the locally configured ComfyUI workflow endpoint.',
  },
  {
    id: 'meta-model-api',
    label: 'Meta Model API',
    envKeys: ['META_MODEL_API_KEY', 'META_API_KEY', 'MODEL_API_KEY'],
    capabilities: ['text', 'coding'],
    implementedTasks: ['text'],
    routingPriority: 10,
    freeTier: 'unknown',
    quotaUnit: 'provider-defined',
    privacyNote: 'Availability and pricing depend on the Meta API account and model access.',
  },
] as const;

function isPublicHttpsEndpoint(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) return false;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host === '::1' || host.endsWith('.localhost') || host.includes(':') && (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:'))) return false;
    const octets = host.split('.').map(Number);
    const privateIpv4 = octets.length === 4 && octets.every(n => Number.isInteger(n) && n >= 0 && n <= 255) &&
      (octets[0] === 10 || (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
        (octets[0] === 192 && octets[1] === 168) || (octets[0] === 169 && octets[1] === 254) || octets[0] === 127);
    return !privateIpv4;
  } catch {
    return false;
  }
}

function isOllamaConfigured(env: Record<string, string | undefined>): boolean {
  const raw = env.OLLAMA_BASE_URL?.trim();
  if (!raw) return false;
  if (env.VERCEL) return isPublicHttpsEndpoint(raw);
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) return false;
    if (url.protocol === 'https:') return true;
    if (url.protocol !== 'http:') return false;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '10.0.2.2';
  } catch {
    return false;
  }
}

function isPollinationsImageConfigured(env: Record<string, string | undefined>): boolean {
  const key = env.MUNGIL_T2I_02_API_KEY?.trim() ?? '';
  const model = env.MUNGIL_T2I_02_MODEL?.trim() || 'black-forest-labs/flux.1-schnell';
  return /^sk_[!-~]{6,509}$/.test(key) &&
    model.length <= 160 &&
    /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*){0,2}$/.test(model);
}

function isHuggingFaceImageConfigured(env: Record<string, string | undefined>): boolean {
  if (!hasEnvValue(env, 'HF_TOKEN') && !hasEnvValue(env, 'HUGGINGFACE_API_KEY')) return false;
  const model = env.HF_IMAGE_MODEL?.trim();
  return !model || [
    'black-forest-labs/FLUX.1-schnell',
    'stabilityai/stable-diffusion-xl-base-1.0',
  ].includes(model);
}

function isCloudflareImageConfigured(env: Record<string, string | undefined>): boolean {
  if (!hasEnvValue(env, 'CLOUDFLARE_API_TOKEN') || !hasEnvValue(env, 'CLOUDFLARE_ACCOUNT_ID')) return false;
  const model = env.CLOUDFLARE_IMAGE_MODEL?.trim();
  return !model || [
    '@cf/black-forest-labs/flux-2-dev',
    '@cf/black-forest-labs/flux-2-klein-4b',
    '@cf/black-forest-labs/flux-2-klein-9b',
  ].includes(model);
}

function isComfyUiConfigured(env: Record<string, string | undefined>): boolean {
  if (!['COMFYUI_BASE_URL', 'COMFYUI_WORKFLOW_JSON', 'COMFYUI_NODE_MAP_JSON'].every((key) => hasEnvValue(env, key))) return false;
  try {
    const workflow = JSON.parse(env.COMFYUI_WORKFLOW_JSON!) as Record<string, { class_type?: string; inputs?: Record<string, unknown> }>;
    const nodeMap = JSON.parse(env.COMFYUI_NODE_MAP_JSON!) as Record<string, string>;
    const required = ['positivePrompt', 'sampler', 'latent'];
    if (!required.every((key) => typeof nodeMap[key] === 'string' && /^\d{1,12}$/.test(nodeMap[key]!))) return false;
    const positive = workflow[nodeMap.positivePrompt!];
    const sampler = workflow[nodeMap.sampler!];
    const latent = workflow[nodeMap.latent!];
    return Boolean(
      positive?.class_type?.includes('CLIPTextEncode') && positive.inputs && 'text' in positive.inputs &&
      sampler?.class_type === 'KSampler' && sampler.inputs &&
      latent?.class_type?.includes('LatentImage') && latent.inputs &&
      'width' in latent.inputs && 'height' in latent.inputs
    );
  } catch {
    return false;
  }
}

function hasEnvValue(env: Record<string, string | undefined>, key: string): boolean {
  return typeof env[key] === 'string' && Boolean(env[key]!.trim());
}

export function getAiProviderRegistry(env: Record<string, string | undefined> = process.env) {
  return DEFINITIONS.map((provider) => {
    const configured = provider.id === 'local-fast-raster'
      ? true
      : provider.id === 'ollama'
        ? isOllamaConfigured(env)
      : provider.id === 'cloudflare-workers-ai'
        ? hasEnvValue(env, 'CLOUDFLARE_API_TOKEN') && hasEnvValue(env, 'CLOUDFLARE_ACCOUNT_ID')
      : provider.id === 'pollinations-ai'
        ? isPollinationsImageConfigured(env)
      : provider.id === 'comfyui'
        ? isComfyUiConfigured(env) && (!env.VERCEL || isPublicHttpsEndpoint(env.COMFYUI_BASE_URL))
      : provider.id === 'stable-diffusion-webui'
        ? !env.VERCEL ? provider.envKeys.some((key) => hasEnvValue(env, key)) : isPublicHttpsEndpoint(env.STABLE_DIFFUSION_WEBUI_URL)
      : provider.id === 'meta-model-api'
        ? provider.envKeys.some((key) => {
            const value = env[key]?.trim() ?? '';
            return value.length > 8 && value.length <= 512;
          })
        : provider.envKeys.some((key) => hasEnvValue(env, key));
    return {
      id: provider.id,
      label: provider.label,
      configured,
      capabilities: [...provider.capabilities],
      implementedTasks: [...provider.implementedTasks],
      routingPriority: provider.routingPriority,
      freeTier: provider.freeTier,
      quotaUnit: provider.quotaUnit,
      privacyNote: provider.privacyNote,
    };
  });
}

export function getConfiguredProvidersForTask(
  task: AiTask,
  env: Record<string, string | undefined> = process.env,
) {
  return getAiProviderRegistry(env)
    .filter((provider) => provider.configured && provider.implementedTasks.includes(task) &&
      (provider.id !== 'cloudflare-workers-ai' || task !== 'image-generation' || isCloudflareImageConfigured(env)) &&
      (provider.id !== 'huggingface' || task !== 'image-generation' || isHuggingFaceImageConfigured(env)))
    .sort((a, b) => a.routingPriority - b.routingPriority);
}

export interface AiProviderAdapterMetadata {
  testedCapabilities: readonly AiTask[];
  supportsStructuredOutput: boolean;
  supportsCancellation: boolean;
  supportsSeed: boolean;
  freeOnlyEligible: boolean;
}

const ADAPTER_METADATA: Readonly<Record<string, AiProviderAdapterMetadata>> = {
  'brave-search': { testedCapabilities: ['web-search'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  ollama: { testedCapabilities: ['text', 'coding'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  'google-gemini': { testedCapabilities: ['text'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  openai: { testedCapabilities: ['text', 'coding'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: false },
  groq: { testedCapabilities: ['text'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  cerebras: { testedCapabilities: ['text', 'coding'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  'cloudflare-workers-ai': { testedCapabilities: ['text', 'image-generation'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  'nvidia-nim': { testedCapabilities: ['text', 'coding'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  mistral: { testedCapabilities: ['text', 'coding'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  cohere: { testedCapabilities: ['text', 'coding'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  huggingface: { testedCapabilities: ['text', 'coding', 'image-generation'], supportsStructuredOutput: false, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  'github-models': { testedCapabilities: ['text', 'coding'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  openrouter: { testedCapabilities: ['text'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: true },
  'local-fast-raster': { testedCapabilities: ['image-generation'], supportsStructuredOutput: false, supportsCancellation: true, supportsSeed: true, freeOnlyEligible: true },
  'stability-ai': { testedCapabilities: ['image-generation'], supportsStructuredOutput: false, supportsCancellation: true, supportsSeed: true, freeOnlyEligible: false },
  'stable-diffusion-webui': { testedCapabilities: ['image-generation'], supportsStructuredOutput: false, supportsCancellation: true, supportsSeed: true, freeOnlyEligible: true },
  comfyui: { testedCapabilities: ['image-generation'], supportsStructuredOutput: false, supportsCancellation: true, supportsSeed: true, freeOnlyEligible: true },
  'meta-model-api': { testedCapabilities: ['text'], supportsStructuredOutput: true, supportsCancellation: true, supportsSeed: false, freeOnlyEligible: false },
};

export function getAiProviderAdapterMetadata(providerId: string): AiProviderAdapterMetadata | null {
  return ADAPTER_METADATA[providerId] ?? null;
}

export interface ProviderSelectionRequirements {
  allowPaid?: boolean;
  requireStructuredOutput?: boolean;
  requireSeed?: boolean;
  requireCancellation?: boolean;
}

export function selectEligibleProvidersForTask(
  task: AiTask,
  env: Record<string, string | undefined> = process.env,
  requirements: ProviderSelectionRequirements = {},
) {
  const freeOnly = !requirements.allowPaid && env.MUNGIL_AI_FREE_ONLY?.trim().toLowerCase() !== 'false';
  const configured = getConfiguredProvidersForTask(task, env);
  const eligible: ReturnType<typeof getConfiguredProvidersForTask> = [];
  const skipped: Array<{ id: string; reason: string }> = [];

  for (const provider of configured) {
    const adapter = ADAPTER_METADATA[provider.id];
    if (!adapter || !adapter.testedCapabilities.includes(task)) {
      skipped.push({ id: provider.id, reason: 'untested_adapter_capability' });
      continue;
    }
    if (freeOnly && !adapter.freeOnlyEligible) {
      skipped.push({ id: provider.id, reason: 'excluded_by_free_only_policy' });
      continue;
    }
    if (requirements.requireStructuredOutput && !adapter.supportsStructuredOutput) {
      skipped.push({ id: provider.id, reason: 'structured_json_schema_unsupported' });
      continue;
    }
    if (requirements.requireSeed && !adapter.supportsSeed) {
      skipped.push({ id: provider.id, reason: 'seed_unsupported' });
      continue;
    }
    if (requirements.requireCancellation && !adapter.supportsCancellation) {
      skipped.push({ id: provider.id, reason: 'cancellation_unsupported' });
      continue;
    }
    eligible.push(provider);
  }

  return { freeOnly, eligible, skipped };
}

export function isZeroPaymentProvider(providerId: string): boolean {
  const adapter = ADAPTER_METADATA[providerId];
  return Boolean(adapter && adapter.freeOnlyEligible);
}

export function getFreeOnlyProvidersForTask(
  task: AiTask,
  env: Record<string, string | undefined> = process.env,
) {
  return selectEligibleProvidersForTask(task, { ...env, MUNGIL_AI_FREE_ONLY: 'true' }, { allowPaid: false }).eligible;
}

export function isAiTask(value: unknown): value is AiTask {
  return typeof value === 'string' &&
    ['text', 'web-search', 'coding', 'vision', 'image-generation', 'speech-to-text', 'text-to-speech', 'realtime-audio'].includes(value);
}
