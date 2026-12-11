import { validateLmStudioEndpoint } from './lmStudioAdapter.ts';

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
    privacyNote: 'Search queries are sent to Brave Search; plan quotas, retention and terms apply.',
  },
  {
    id: 'lm-studio',
    label: 'LM Studio (Local / SDK)',
    envKeys: ['LM_STUDIO_WS_URL', 'LM_STUDIO_BASE_URL'],
    capabilities: ['text', 'coding', 'vision'],
    implementedTasks: ['text', 'coding', 'vision'],
    routingPriority: 15,
    freeTier: 'unknown',
    quotaUnit: 'none',
    privacyNote: 'Runs against your configured LM Studio server via @lmstudio/sdk; private endpoints are disabled in hosted cloud deployments.',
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
    id: 'pollinations-ai',
    label: 'Pollinations Image API',
    envKeys: ['MUNGIL_T2I_02_API_KEY'],
    capabilities: ['image-generation'],
    implementedTasks: ['image-generation'],
    routingPriority: 60,
    freeTier: 'conditional',
    quotaUnit: 'provider-defined',
    privacyNote: 'Prompts and generated media are processed by Pollinations; model pricing, account balance and usage permissions apply.',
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

function isLmStudioConfigured(env: Record<string, string | undefined>): boolean {
  const endpoint = env.LM_STUDIO_WS_URL?.trim() || env.LM_STUDIO_BASE_URL?.trim();
  if (!endpoint) return false;
  try {
    validateLmStudioEndpoint(endpoint, { env });
    return true;
  } catch {
    return false;
  }
}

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
      : provider.id === 'lm-studio'
        ? isLmStudioConfigured(env)
      : provider.id === 'cloudflare-workers-ai'
        ? hasEnvValue(env, 'CLOUDFLARE_API_TOKEN') && hasEnvValue(env, 'CLOUDFLARE_ACCOUNT_ID')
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
      (provider.id !== 'cloudflare-workers-ai' || task !== 'image-generation' || isCloudflareImageConfigured(env)))
    .sort((a, b) => a.routingPriority - b.routingPriority);
}

export function isAiTask(value: unknown): value is AiTask {
  return typeof value === 'string' &&
    ['text', 'web-search', 'coding', 'vision', 'image-generation', 'speech-to-text', 'text-to-speech', 'realtime-audio'].includes(value);
}
