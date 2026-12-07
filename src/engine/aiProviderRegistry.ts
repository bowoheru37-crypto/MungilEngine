/**
 * Mungil AI Provider Hub registry.
 * This is a capability/configuration registry, not a claim that a provider quota
 * is currently available. Provider limits are authoritative only at the upstream API.
 */
export type AiTask = 'text' | 'coding' | 'vision' | 'image-generation' | 'speech-to-text' | 'text-to-speech' | 'realtime-audio';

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
    if (!required.every((key) => typeof nodeMap[key] === 'string' && /^\\d{1,12}$/.test(nodeMap[key]!))) return false;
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
      : provider.id === 'cloudflare-workers-ai'
        ? isCloudflareImageConfigured(env)
      : provider.id === 'comfyui'
        ? isComfyUiConfigured(env)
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
    .filter((provider) => provider.configured && provider.implementedTasks.includes(task))
    .sort((a, b) => a.routingPriority - b.routingPriority);
}

export function isAiTask(value: unknown): value is AiTask {
  return typeof value === 'string' &&
    ['text', 'coding', 'vision', 'image-generation', 'speech-to-text', 'text-to-speech', 'realtime-audio'].includes(value);
}
