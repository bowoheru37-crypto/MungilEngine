import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAiProviderRegistry,
  getConfiguredProvidersForTask,
  getFreeOnlyProvidersForTask,
  isAiTask,
  isZeroPaymentProvider,
} from './aiProviderRegistry';

test('provider registry exposes configuration state without secret values', () => {
  const registry = getAiProviderRegistry({
    GEMINI_API_KEY: 'example-secret',
    GROQ_API_KEY: 'groq-secret',
    CLOUDFLARE_API_TOKEN: 'cf-secret',
    CLOUDFLARE_ACCOUNT_ID: 'account-id',
  });
  assert.equal(registry.find((item) => item.id === 'google-gemini')?.configured, true);
  assert.equal(registry.find((item) => item.id === 'groq')?.configured, true);
  assert.equal(registry.find((item) => item.id === 'cloudflare-workers-ai')?.configured, true);
  assert.equal(getAiProviderRegistry({ CLOUDFLARE_API_TOKEN: 'token-only' }).find((item) => item.id === 'cloudflare-workers-ai')?.configured, false);
  const cloudflareTextOnly = { CLOUDFLARE_API_TOKEN: 'token', CLOUDFLARE_ACCOUNT_ID: 'account', CLOUDFLARE_IMAGE_MODEL: '@cf/unknown/model' };
  assert.equal(getAiProviderRegistry(cloudflareTextOnly).find((item) => item.id === 'cloudflare-workers-ai')?.configured, true);
  assert.deepEqual(getConfiguredProvidersForTask('text', cloudflareTextOnly).map((item) => item.id), ['cloudflare-workers-ai']);
  assert.deepEqual(getConfiguredProvidersForTask('image-generation', cloudflareTextOnly).map((item) => item.id), ['local-fast-raster']);
  assert.equal(JSON.stringify(registry).includes('example-secret'), false);
  assert.equal(JSON.stringify(registry).includes('groq-secret'), false);
  assert.equal(JSON.stringify(registry).includes('openai-secret'), false);
});

test('task routing returns only configured providers that support the requested task', () => {
  const env = {
    GEMINI_API_KEY: 'gemini-secret',
    GROQ_API_KEY: 'groq-secret',
    OPENROUTER_API_KEY: 'router-secret',
    OPENAI_API_KEY: 'openai-secret',
  };
  assert.deepEqual(
    getConfiguredProvidersForTask('text', env).map((item) => item.id),
    ['google-gemini', 'openai', 'groq', 'openrouter'],
  );
  assert.deepEqual(getConfiguredProvidersForTask('coding', env).map((item) => item.id), ['openai']);
  assert.deepEqual(getConfiguredProvidersForTask('speech-to-text', env), []);
  assert.deepEqual(getConfiguredProvidersForTask('image-generation', env).map((item) => item.id), ['local-fast-raster']);
});

test('provider task validation rejects arbitrary values', () => {
  assert.equal(isAiTask('coding'), true);
  assert.equal(isAiTask('video-render'), false);
});


test('Meta Model API is optional and uses the dedicated key without exposing it', () => {
  const registry = getAiProviderRegistry({ META_MODEL_API_KEY: 'meta-secret' });
  const meta = registry.find((item) => item.id === 'meta-model-api');
  assert.equal(meta?.configured, true);
  assert.equal(JSON.stringify(meta).includes('meta-secret'), false);
  assert.deepEqual(getConfiguredProvidersForTask('text', { META_MODEL_API_KEY: 'meta-secret' }).map((item) => item.id), ['meta-model-api']);
});


test('Meta Muse is preferred when configured and other providers remain fallback options', () => {
  const providers = getConfiguredProvidersForTask('text', {
    META_MODEL_API_KEY: 'meta-secret-key',
    GEMINI_API_KEY: 'gemini-secret-key',
  });
  assert.deepEqual(providers.map((item) => item.id), ['meta-model-api', 'google-gemini']);
});


test('Meta provider registry rejects empty, undersized and oversized credentials', () => {
  assert.equal(getAiProviderRegistry({ META_MODEL_API_KEY: 'short' }).find((item) => item.id === 'meta-model-api')?.configured, false);
  assert.equal(getAiProviderRegistry({ META_MODEL_API_KEY: 'x'.repeat(513) }).find((item) => item.id === 'meta-model-api')?.configured, false);
});


test('image-generation routing includes only adapters with their complete server-side configuration', () => {
  const configured = getConfiguredProvidersForTask('image-generation', {
    CLOUDFLARE_API_TOKEN: 'cf-token',
    CLOUDFLARE_ACCOUNT_ID: 'cf-account',
    STABILITY_API_KEY: 'stability-secret',
    STABLE_DIFFUSION_WEBUI_URL: 'http://127.0.0.1:7860',
    COMFYUI_BASE_URL: 'http://127.0.0.1:8188',
    COMFYUI_WORKFLOW_JSON: JSON.stringify({ '1': { class_type: 'CLIPTextEncode', inputs: { text: '' } }, '2': { class_type: 'KSampler', inputs: { seed: 1 } }, '3': { class_type: 'EmptyLatentImage', inputs: { width: 512, height: 512 } } }),
    COMFYUI_NODE_MAP_JSON: JSON.stringify({ positivePrompt: '1', sampler: '2', latent: '3' }),
  });
  assert.deepEqual(configured.map((item) => item.id), [
    'stable-diffusion-webui', 'comfyui', 'cloudflare-workers-ai', 'stability-ai', 'local-fast-raster',
  ]);
  assert.equal(JSON.stringify(configured).includes('stability-secret'), false);
  assert.deepEqual(
    getConfiguredProvidersForTask('image-generation', { CLOUDFLARE_API_TOKEN: 'token-only' }).map((item) => item.id),
    ['local-fast-raster'],
  );
  assert.equal(getAiProviderRegistry({
    COMFYUI_BASE_URL: 'http://127.0.0.1:8188',
    COMFYUI_WORKFLOW_JSON: '{}',
    COMFYUI_NODE_MAP_JSON: '{}',
  }).find((item) => item.id === 'comfyui')?.configured, false);
});


test('Vercel provider availability excludes private LAN inference endpoints', () => {
  const workflow = JSON.stringify({
    '1': { class_type: 'CLIPTextEncode', inputs: { text: '' } },
    '2': { class_type: 'KSampler', inputs: { seed: 1 } },
    '3': { class_type: 'EmptyLatentImage', inputs: { width: 512, height: 512 } },
  });
  const nodeMap = JSON.stringify({ positivePrompt: '1', sampler: '2', latent: '3' });
  const localOnly = getConfiguredProvidersForTask('image-generation', {
    VERCEL: '1',
    STABLE_DIFFUSION_WEBUI_URL: 'http://127.0.0.1:7860',
    COMFYUI_BASE_URL: 'http://192.168.1.8:8188',
    COMFYUI_WORKFLOW_JSON: workflow,
    COMFYUI_NODE_MAP_JSON: nodeMap,
  });
  assert.deepEqual(localOnly.map((item) => item.id), ['local-fast-raster']);
  const publicHttps = getConfiguredProvidersForTask('image-generation', {
    VERCEL: '1',
    STABLE_DIFFUSION_WEBUI_URL: 'https://sd.example.test',
  });
  assert.deepEqual(publicHttps.map((item) => item.id), ['stable-diffusion-webui', 'local-fast-raster']);
});




test('Brave Search is registered only for web-search and never exposes server credentials', () => {
  assert.equal(isAiTask('web-search'), true);
  assert.equal(getAiProviderRegistry({}).find((item) => item.id === 'brave-search')?.configured, false);
  assert.deepEqual(
    getConfiguredProvidersForTask('web-search', { BRAVE_SEARCH_API_KEY: 'brave-secret' }).map((item) => item.id),
    ['brave-search'],
  );
  assert.deepEqual(
    getConfiguredProvidersForTask('web-search', { MUNGIL_WEB_01_API_KEY: 'legacy-brave-secret' }).map((item) => item.id),
    ['brave-search'],
  );
  assert.equal(
    JSON.stringify(getConfiguredProvidersForTask('web-search', { BRAVE_SEARCH_API_KEY: 'brave-secret' })).includes('brave-secret'),
    false,
  );
  assert.deepEqual(getConfiguredProvidersForTask('text', { BRAVE_SEARCH_API_KEY: 'brave-secret' }), []);
});

test('free/open-tier providers (Ollama, Cerebras, Mistral, Hugging Face, GitHub Models) register without leaking secrets', () => {
  const fullEnv = {
    OLLAMA_BASE_URL: 'http://127.0.0.1:11434',
    OLLAMA_API_KEY: 'ollama-registry-secret',
    OLLAMA_TEXT_MODEL: 'qwen2.5:7b',
    CEREBRAS_API_KEY: 'cerebras-secret-key',
    MISTRAL_API_KEY: 'mistral-secret-key',
    HF_TOKEN: 'hf_secret_token_123',
    GITHUB_MODELS_TOKEN: 'ghm_secret_token_123',
  };
  const registry = getAiProviderRegistry(fullEnv);
  for (const id of ['ollama', 'cerebras', 'mistral', 'huggingface', 'github-models'] as const) {
    assert.equal(registry.find((entry) => entry.id === id)?.configured, true, `${id} should be configured`);
  }
  const serialized = JSON.stringify(registry);
  assert.equal(serialized.includes('cerebras-secret-key'), false);
  assert.equal(serialized.includes('mistral-secret-key'), false);
  assert.equal(serialized.includes('hf_secret_token_123'), false);
  assert.equal(serialized.includes('ghm_secret_token_123'), false);
  assert.equal(serialized.includes('ollama-registry-secret'), false);

  const imgProviders = getConfiguredProvidersForTask('image-generation', fullEnv).map((entry) => entry.id);
  assert.ok(imgProviders.includes('huggingface'));
  assert.ok(imgProviders.includes('local-fast-raster'));

  const vercelPrivateOllama = getConfiguredProvidersForTask('text', {
    VERCEL: '1',
    OLLAMA_BASE_URL: 'http://127.0.0.1:11434',
  });
  assert.deepEqual(vercelPrivateOllama, []);

  const vercelHttpsOllama = getConfiguredProvidersForTask('text', {
    VERCEL: '1',
    OLLAMA_BASE_URL: 'https://ollama.example.test',
  });
  assert.equal(vercelHttpsOllama.length, 1);
  assert.equal(vercelHttpsOllama[0]?.id, 'ollama');
  assert.deepEqual(vercelHttpsOllama[0]?.implementedTasks, ['text', 'coding']);
});
test('Ollama HTTPS configuration is routed only for implemented text and coding tasks', () => {
  const env = { OLLAMA_BASE_URL: 'https://ollama.example.test' };
  const ollama = getAiProviderRegistry(env).find((item) => item.id === 'ollama');
  assert.equal(ollama?.configured, true);
  assert.deepEqual(ollama?.implementedTasks, ['text', 'coding']);
  assert.deepEqual(getConfiguredProvidersForTask('text', env).map((item) => item.id), ['ollama']);
  assert.deepEqual(getConfiguredProvidersForTask('coding', env).map((item) => item.id), ['ollama']);
  assert.deepEqual(getConfiguredProvidersForTask('vision', env), []);
});


test('Pollinations is registered as a conditional server-side image adapter without exposing its secret', () => {
  const env = { MUNGIL_T2I_02_API_KEY: 'sk_test_secret_123456' };
  const registry = getAiProviderRegistry(env);
  const provider = registry.find((item) => item.id === 'pollinations-ai');
  assert.equal(provider?.configured, true);
  assert.equal(provider?.freeTier, 'conditional');
  assert.deepEqual(
    getConfiguredProvidersForTask('image-generation', env).map((item) => item.id),
    ['pollinations-ai', 'local-fast-raster'],
  );
  assert.equal(JSON.stringify(provider).includes(env.MUNGIL_T2I_02_API_KEY), false);
  assert.equal(
    getAiProviderRegistry({ MUNGIL_T2I_02_API_KEY: 'pk_client_app_id' }).find((item) => item.id === 'pollinations-ai')?.configured,
    false,
  );
  assert.equal(
    getAiProviderRegistry({ MUNGIL_T2I_02_API_KEY: 'sk_valid_secret_123456', MUNGIL_T2I_02_MODEL: 'invalid model' }).find((item) => item.id === 'pollinations-ai')?.configured,
    false,
  );
});

test('OpenAI is registered as a server-side text and coding provider', () => {
  const providers = getAiProviderRegistry({ OPENAI_API_KEY: 'server-openai-test-key' });
  const openai = providers.find((provider) => provider.id === 'openai');
  assert.ok(openai);
  assert.deepEqual(openai.implementedTasks, ['text', 'coding']);
  assert.equal(openai.configured, true);
  assert.equal(JSON.stringify(openai).includes('server-openai-test-key'), false);
});

test('zero-payment helpers strictly exclude paid or metered-only providers', () => {
  assert.equal(isZeroPaymentProvider('local-fast-raster'), true);
  assert.equal(isZeroPaymentProvider('ollama'), true);
  assert.equal(isZeroPaymentProvider('groq'), true);
  assert.equal(isZeroPaymentProvider('openrouter'), true);
  assert.equal(isZeroPaymentProvider('openai'), false);
  assert.equal(isZeroPaymentProvider('meta-model-api'), false);
  assert.equal(isZeroPaymentProvider('stability-ai'), false);
  assert.equal(isZeroPaymentProvider('pollinations-ai'), false);

  const freeText = getFreeOnlyProvidersForTask('text', {
    OPENAI_API_KEY: 'paid-key',
    META_MODEL_API_KEY: 'meta-paid-key-1234',
    GROQ_API_KEY: 'free-groq-key',
    OPENROUTER_API_KEY: 'free-or-key',
  });
  assert.deepEqual(freeText.map((item) => item.id), ['groq', 'openrouter']);

  const freeImages = getFreeOnlyProvidersForTask('image-generation', {
    STABILITY_API_KEY: 'paid-stability-key',
    MUNGIL_T2I_02_API_KEY: 'sk_paid_pollinations_1234',
  });
  assert.deepEqual(freeImages.map((item) => item.id), ['local-fast-raster']);
});
