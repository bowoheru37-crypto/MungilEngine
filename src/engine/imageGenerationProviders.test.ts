import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveImageVariationSeed, generateImageWithProvider } from './imageGenerationProviders';
import { compareImageGenerationResults } from './imageGenerationProviders';
import { encodeRgbaToPngBytes } from './browserMediaDecoder';
import { createHash } from 'node:crypto';
import { computeCrc32 } from './storage';

const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
const pngResponse = (bytes: Uint8Array = png, extraHeaders: Record<string, string> = {}) => new Response(Uint8Array.from(bytes).buffer, { status: 200, headers: { 'content-type': 'image/png', ...extraHeaders } });
const pngForSeed = (_seed: number) => new Uint8Array(png);
function corruptPngDeflateChecksum(source: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(source);
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, false);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) throw new Error('TEST_PNG_CHUNK_INVALID');
    if (type === 'IDAT') {
      if (length < 6) throw new Error('TEST_PNG_IDAT_TOO_SHORT');
      bytes[dataEnd - 1] ^= 0xff;
      const crc = computeCrc32(bytes, offset + 4, dataEnd);
      new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(dataEnd, crc, false);
      return bytes;
    }
    offset = dataEnd + 4;
  }
  throw new Error('TEST_PNG_IDAT_MISSING');
}

test('variation salt changes the actual sampler seed while exact replay remains deterministic', async () => {
  const seeds: number[] = [];
  const prompts: string[] = [];
  const fetchMock: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { seed: number; prompt: string };
    seeds.push(body.seed);
    prompts.push(body.prompt);
    return new Response(JSON.stringify({ images: [Buffer.from(pngForSeed(body.seed)).toString('base64')] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  };
  const env = { STABLE_DIFFUSION_WEBUI_URL: 'http://127.0.0.1:7860' };
  const base = { provider: 'stable-diffusion-webui' as const, promptProfile: 'image' as const, prompt: 'A unique lantern guardian', seed: 42, width: 512, height: 512 };
  const first = await generateImageWithProvider({ ...base, variationSalt: 1 }, env, fetchMock);
  const replay = await generateImageWithProvider({ ...base, variationSalt: 1 }, env, fetchMock);
  const remix = await generateImageWithProvider({ ...base, variationSalt: 2 }, env, fetchMock);
  assert.equal(first.seed, replay.seed);
  assert.notEqual(first.seed, remix.seed);
  assert.equal(seeds[0], first.seed);
  assert.equal(seeds[1], replay.seed);
  assert.equal(seeds[2], remix.seed);
  assert.equal(first.dataUrl, replay.dataUrl);
  assert.notEqual(prompts[0], prompts[2], 'variation salt must reach the compiled creative direction, not only the sampler seed');
  assert.match(prompts[0] ?? '', /CREATIVE VARIATION DIRECTION/);
  // The mock returns a fixed valid PNG; sampler-seed variation is asserted above.
  assert.notEqual(deriveImageVariationSeed(42, 1), deriveImageVariationSeed(42, 2));
});

test('omitted image variation salts are cryptographically fresh while explicit salts remain replayable', async () => {
  const seeds: number[] = [];
  const fetchMock: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { seed: number };
    seeds.push(body.seed);
    return new Response(JSON.stringify({ images: [Buffer.from(png).toString('base64')] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  };
  const env = { STABLE_DIFFUSION_WEBUI_URL: 'http://127.0.0.1:7860' };
  const request = { provider: 'stable-diffusion-webui' as const, promptProfile: 'image' as const, prompt: 'A glass observatory above a coral sea', seed: 42, width: 512, height: 512 };
  const first = await generateImageWithProvider(request, env, fetchMock);
  const second = await generateImageWithProvider(request, env, fetchMock);
  assert.notEqual(first.variationSalt, second.variationSalt);
  assert.notEqual(first.seed, second.seed);
  const replay = await generateImageWithProvider({ ...request, variationSalt: first.variationSalt }, env, fetchMock);
  assert.equal(replay.seed, first.seed);
  assert.equal(seeds[0], first.seed);
  assert.equal(seeds[1], second.seed);
  assert.equal(seeds[2], first.seed);
});

test('Stable Diffusion WebUI receives real prompt, negative prompt, dimensions and sampler controls', async () => {
  let payload: Record<string, unknown> | undefined;
  const fetchMock: typeof fetch = async (_input, init) => {
    payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({ images: [Buffer.from(png).toString('base64')] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  };
  const result = await generateImageWithProvider({
    provider: 'stable-diffusion-webui', prompt: 'A bronze fox knight', negativePrompt: 'blurry',
    seed: 11, variationSalt: 3, width: 768, height: 512, steps: 35, cfgScale: 6.5,
    sampler: 'DPM++ 2M', scheduler: 'karras',
  }, { STABLE_DIFFUSION_WEBUI_URL: 'http://localhost:7860' }, fetchMock);
  assert.equal(payload?.prompt, 'A bronze fox knight');
  assert.equal(payload?.negative_prompt, 'blurry');
  assert.equal(payload?.width, 768);
  assert.equal(payload?.height, 512);
  assert.equal(payload?.steps, 35);
  assert.equal(payload?.cfg_scale, 6.5);
  assert.equal(result.provider, 'stable-diffusion-webui');
  assert.match(result.dataUrl, /^data:image\/png;base64,/);
});

test('optional image prompt profile adds game-asset direction without changing default provider behavior', async () => {
  let receivedPrompt = '';
  const fetchMock: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { prompt: string };
    receivedPrompt = body.prompt;
    return new Response(JSON.stringify({ images: [Buffer.from(png).toString('base64')] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  };
  await generateImageWithProvider({
    provider: 'stable-diffusion-webui', prompt: 'A small brass lantern fox.',
    promptProfile: 'sprite', negativePrompt: 'No text.',
    seed: 8, variationSalt: 2, width: 512, height: 512,
  }, { STABLE_DIFFUSION_WEBUI_URL: 'http://127.0.0.1:7860' }, fetchMock);
  assert.match(receivedPrompt, /SPRITE TASK/);
  assert.match(receivedPrompt, /A small brass lantern fox/);
  assert.match(receivedPrompt, /512x512 image output/);

  const longPrompt = 'x'.repeat(8_192);
  await generateImageWithProvider({
    provider: 'stable-diffusion-webui', prompt: longPrompt, promptProfile: 'sprite',
    seed: 8, variationSalt: 3, width: 512, height: 512,
  }, { STABLE_DIFFUSION_WEBUI_URL: 'http://127.0.0.1:7860' }, fetchMock);
  assert.equal(receivedPrompt, longPrompt);
});

test('Cloudflare Workers AI FLUX.2 adapter sends multipart controls and the effective seed', async () => {
  let form: FormData | undefined;
  const fetchMock: typeof fetch = async (_input, init) => {
    form = init?.body as FormData;
    return pngResponse();
  };
  const result = await generateImageWithProvider({
    provider: 'cloudflare-workers-ai', prompt: 'An isometric moon garden', seed: 9, variationSalt: 77,
    width: 1024, height: 768, steps: 8, guidanceScale: 4,
  }, { CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: 'test-account' }, fetchMock);
  assert.equal(form?.get('prompt'), 'An isometric moon garden');
  assert.equal(form?.get('seed'), String(result.seed));
  assert.equal(form?.get('width'), '1024');
  assert.equal(form?.get('height'), '768');
  assert.equal(form?.get('steps'), '8');
  assert.equal(form?.get('guidance'), '4');
  assert.equal(result.provider, 'cloudflare-workers-ai');
  assert.equal(result.decodeStatus, 'decoded');
  assert.ok(result.ignoredParameters.includes('negativePrompt'));
});


test('Cloudflare FLUX.2 Klein omits the fixed-step parameter and reports it as ignored', async () => {
  let form: FormData | undefined;
  const fetchMock: typeof fetch = async (_input, init) => {
    form = init?.body as FormData;
    return pngResponse();
  };
  const result = await generateImageWithProvider({
    provider: 'cloudflare-workers-ai',
    model: '@cf/black-forest-labs/flux-2-klein-4b',
    prompt: 'A paper-cut moon palace',
    seed: 3,
    variationSalt: 4,
  }, { CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: 'test-account' }, fetchMock);
  assert.equal(form?.get('steps'), null);
  assert.ok(result.ignoredParameters.includes('steps'));
  assert.equal(result.model, '@cf/black-forest-labs/flux-2-klein-4b');
});

test('Cloudflare adapter rejects models without a verified parameter contract', async () => {
  await assert.rejects(
    generateImageWithProvider({
      provider: 'cloudflare-workers-ai',
      model: '@cf/unknown/image-model',
      prompt: 'A paper-cut moon palace',
    }, { CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: 'test-account' }),
    /CLOUDFLARE_IMAGE_MODEL_UNSUPPORTED/,
  );
});


test('Stability AI adapter uses documented multipart fields and reports unsupported controls', async () => {
  let form: FormData | undefined;
  const fetchMock: typeof fetch = async (_input, init) => {
    form = init?.body as FormData;
    return pngResponse(png, { seed: '12345', 'finish-reason': 'SUCCESS' });
  };
  const result = await generateImageWithProvider({
    provider: 'stability-ai', prompt: 'A paper-cut mountain temple', seed: 4, variationSalt: 8,
    aspectRatio: '3:2', stylePreset: 'fantasy-art', steps: 50,
  }, { STABILITY_API_KEY: 'test-key', MUNGIL_AI_FREE_ONLY: 'false' }, fetchMock);
  assert.equal(form?.get('prompt'), 'A paper-cut mountain temple');
  const submittedSeed = Number(form?.get('seed'));
  assert.ok(Number.isInteger(submittedSeed) && submittedSeed > 0 && submittedSeed <= 4_294_967_294);
  assert.equal(result.seed, 12345);
  assert.equal(result.finishReason, 'SUCCESS');
  assert.equal(form?.get('aspect_ratio'), '3:2');
  assert.equal(form?.get('style_preset'), 'fantasy-art');
  assert.ok(result.ignoredParameters.includes('steps'));
});

test('ComfyUI workflow mapping injects actual KSampler and latent parameters and retrieves output', async () => {
  const calls: string[] = [];
  const workflow = {
    '1': { class_type: 'CLIPTextEncode', inputs: { text: 'old positive' } },
    '2': { class_type: 'CLIPTextEncode', inputs: { text: 'old negative' } },
    '3': { class_type: 'KSampler', inputs: { seed: 1, steps: 20, cfg: 7, sampler_name: 'euler', scheduler: 'normal', denoise: 1 } },
    '4': { class_type: 'EmptyLatentImage', inputs: { width: 512, height: 512, batch_size: 1 } },
  };
  const fetchMock: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('/prompt')) {
      const body = JSON.parse(String(init?.body)) as { prompt: typeof workflow };
      assert.equal(body.prompt['1']?.inputs.text, 'New prompt');
      assert.equal(body.prompt['2']?.inputs.text, 'no watermark');
      assert.equal(body.prompt['3']?.inputs.seed, deriveImageVariationSeed(5, 6));
      assert.equal(body.prompt['3']?.inputs.steps, 32);
      assert.equal(body.prompt['3']?.inputs.sampler_name, 'dpmpp_2m');
      assert.equal(body.prompt['4']?.inputs.width, 768);
      return new Response(JSON.stringify({ prompt_id: '12345678-abcd' }), { status: 200 });
    }
    if (url.includes('/history/')) {
      return new Response(JSON.stringify({
        '12345678-abcd': { outputs: { '9': { images: [{ filename: 'output.png', subfolder: '', type: 'output' }] } } },
      }), { status: 200 });
    }
    if (url.includes('/view?')) return pngResponse();
    throw new Error('Unexpected ComfyUI URL: ' + url);
  };
  const result = await generateImageWithProvider({
    provider: 'comfyui', prompt: 'New prompt', negativePrompt: 'no watermark',
    seed: 5, variationSalt: 6, width: 768, height: 768, steps: 32,
  }, {
    COMFYUI_BASE_URL: 'http://127.0.0.1:8188',
    COMFYUI_WORKFLOW_JSON: JSON.stringify(workflow),
    COMFYUI_NODE_MAP_JSON: JSON.stringify({ positivePrompt: '1', negativePrompt: '2', sampler: '3', latent: '4' }),
  }, fetchMock);
  assert.equal(result.provider, 'comfyui');
  assert.ok(calls.some(url => url.endsWith('/prompt')));
  assert.ok(calls.some(url => url.includes('/history/')));
  assert.ok(calls.some(url => url.includes('/view?')));
});

test('ComfyUI cancellation sends a prompt-scoped interrupt and preserves the abort error', async () => {
  const controller = new AbortController();
  const calls: Array<{ url: string; body?: string }> = [];
  const fetchMock: typeof fetch = async (input, init) => {
    const url = String(input);
    const body = typeof init?.body === 'string' ? init.body : undefined;
    calls.push({ url, body });
    if (url.endsWith('/prompt')) {
      controller.abort();
      return new Response(JSON.stringify({ prompt_id: '12345678-abcd' }), { status: 200 });
    }
    if (url.endsWith('/interrupt')) {
      assert.deepEqual(JSON.parse(body || '{}'), { prompt_id: '12345678-abcd' });
      return new Response(null, { status: 200 });
    }
    throw new Error('Unexpected ComfyUI URL during cancellation: ' + url);
  };

  await assert.rejects(
    generateImageWithProvider({
      provider: 'comfyui',
      prompt: 'Cancel this local render',
      signal: controller.signal,
    }, {
      COMFYUI_BASE_URL: 'http://127.0.0.1:8188',
      COMFYUI_WORKFLOW_JSON: JSON.stringify({
        '1': { class_type: 'CLIPTextEncode', inputs: { text: '' } },
        '3': { class_type: 'KSampler', inputs: { seed: 1, steps: 20, cfg: 7, sampler_name: 'euler', scheduler: 'normal', denoise: 1 } },
        '4': { class_type: 'EmptyLatentImage', inputs: { width: 512, height: 512, batch_size: 1 } },
      }),
      COMFYUI_NODE_MAP_JSON: JSON.stringify({ positivePrompt: '1', sampler: '3', latent: '4' }),
    }, fetchMock),
    /IMAGE_GENERATION_ABORTED/,
  );
  assert.ok(calls.some(call => call.url.endsWith('/interrupt')));
  assert.equal(calls.some(call => call.url.includes('/history/')), false);
});

test('serverless auto mode selects a configured Stability provider when Cloudflare is absent', async () => {
  const previous = process.env.VERCEL;
  process.env.VERCEL = '1';
  try {
    let called = false;
    const fetchMock: typeof fetch = async (_input, init) => {
      called = true;
      assert.equal((init?.body as FormData).get('prompt'), 'A quiet glass observatory');
      return pngResponse();
    };
    const result = await generateImageWithProvider({
      provider: 'auto', prompt: 'A quiet glass observatory', seed: 12, variationSalt: 13,
    }, { STABILITY_API_KEY: 'test-stability-key', MUNGIL_AI_FREE_ONLY: 'false' }, fetchMock);
    assert.equal(result.provider, 'stability-ai');
    assert.equal(called, true);
  } finally {
    if (previous === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous;
  }
});


test('remote providers reject insecure non-local endpoints, link-local metadata, and unconfigured credentials', async () => {
  await assert.rejects(
    generateImageWithProvider({ provider: 'stable-diffusion-webui', prompt: 'x' }, { STABLE_DIFFUSION_WEBUI_URL: 'http://example.com' }, fetch),
    /STABLE_DIFFUSION_WEBUI_URL_UNSAFE/,
  );
  await assert.rejects(
    generateImageWithProvider({ provider: 'stable-diffusion-webui', prompt: 'x' }, { STABLE_DIFFUSION_WEBUI_URL: 'http://169.254.169.254' }, fetch),
    /STABLE_DIFFUSION_WEBUI_URL_UNSAFE/,
  );
  await assert.rejects(
    generateImageWithProvider({ provider: 'comfyui', prompt: 'x' }, { COMFYUI_BASE_URL: 'http://169.254.169.254' }, fetch),
    /COMFYUI_URL_UNSAFE/,
  );
  await assert.rejects(
    generateImageWithProvider({ provider: 'stability-ai', prompt: 'x' }, { MUNGIL_AI_FREE_ONLY: 'false' }),
    /STABILITY_IMAGE_NOT_CONFIGURED/,
  );
});

test('auto provider selection falls through unavailable adapters and reports all provider failures', async () => {
  await assert.rejects(
    generateImageWithProvider({ provider: 'auto', prompt: 'x' }, {}),
    /NO_IMAGE_PROVIDER_SUCCEEDED/,
  );
});


test('session Stability API key is used for a real image request without server environment configuration', async () => {
  let authorization = '';
  let prompt = '';
  const fetchMock: typeof fetch = async (_input, init) => {
    authorization = (init?.headers as Record<string, string>).Authorization;
    prompt = String((init?.body as FormData).get('prompt'));
    return pngResponse();
  };
  const result = await generateImageWithProvider(
    { provider: 'stability-ai', prompt: 'A hand-painted floating island game asset', seed: 8, variationSalt: 99, aspectRatio: '1:1' },
    { MUNGIL_AI_FREE_ONLY: 'false' },
    fetchMock,
    { provider: 'stability-ai', apiKey: 'session-stability-key' }, 
  );
  assert.equal(authorization, 'Bearer session-stability-key');
  assert.equal(prompt, 'A hand-painted floating island game asset');
  assert.equal(result.provider, 'stability-ai');
  assert.equal(JSON.stringify(result).includes('session-stability-key'), false);
});

test('session Cloudflare token and account ID reach the selected FLUX image endpoint', async () => {
  let calledUrl = '';
  let authorization = '';
  const fetchMock: typeof fetch = async (input, init) => {
    calledUrl = String(input);
    authorization = (init?.headers as Record<string, string>).Authorization;
    return pngResponse();
  };
  const result = await generateImageWithProvider(
    { provider: 'cloudflare-workers-ai', prompt: 'A stylized underwater game temple', seed: 13, variationSalt: 17 },
    {},
    fetchMock,
    { provider: 'cloudflare-workers-ai', apiKey: 'session-cloudflare-image-key', accountId: 'account_9876' },
  );
  assert.match(calledUrl, /accounts\/account_9876\/ai\/run\//);
  assert.equal(authorization, 'Bearer session-cloudflare-image-key');
  assert.equal(result.provider, 'cloudflare-workers-ai');
  assert.equal(JSON.stringify(result).includes('session-cloudflare-image-key'), false);
});

test('session image credentials cannot be redirected to a different provider or omit Cloudflare account ID', async () => {
  await assert.rejects(
    generateImageWithProvider(
      { provider: 'stability-ai', prompt: 'A game icon' },
      {},
      fetch,
      { provider: 'cloudflare-workers-ai', apiKey: 'session-cloudflare-key', accountId: 'account_1234' },
    ),
    /IMAGE_CREDENTIAL_PROVIDER_MISMATCH/,
  );
  await assert.rejects(
    generateImageWithProvider(
      { provider: 'cloudflare-workers-ai', prompt: 'A game icon' },
      {},
      fetch,
      { provider: 'cloudflare-workers-ai', apiKey: 'session-cloudflare-key' },
    ),
    /IMAGE_ACCOUNT_ID_REQUIRED/,
  );
});


test('image provider requests reject redirects before credentials can reach another origin', async () => {
  let redirectPolicy: RequestRedirect | undefined;
  const fetchMock: typeof fetch = async (_input, init) => {
    redirectPolicy = init?.redirect;
    return pngResponse();
  };
  await generateImageWithProvider(
    { provider: 'stability-ai', prompt: 'bounded request' },
    { STABILITY_API_KEY: 'test-stability-key', MUNGIL_AI_FREE_ONLY: 'false' },
    fetchMock,
  );
  assert.equal(redirectPolicy, 'error');
});

test('serverless provider selection rejects trailing-dot internal hostnames', async () => {
  const previousVercel = process.env.VERCEL;
  process.env.VERCEL = '1';
  const called: string[] = [];
  const fetchMock: typeof fetch = async (input) => {
    called.push(String(input));
    return pngResponse();
  };
  try {
    await generateImageWithProvider(
      { provider: 'auto', prompt: 'bounded endpoint selection' },
      {
        STABILITY_API_KEY: 'test-stability-key',
        MUNGIL_AI_FREE_ONLY: 'false',
        STABLE_DIFFUSION_WEBUI_URL: 'https://localhost.:7860',
        COMFYUI_BASE_URL: 'https://service.localhost.:8188',
        COMFYUI_WORKFLOW_JSON: '{}',
        COMFYUI_NODE_MAP_JSON: '{}',
      },
      fetchMock,
    );
    assert.ok(called.length > 0);
    assert.ok(called.every(url => url.startsWith('https://api.stability.ai/')));
  } finally {
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  }
});

test('Hugging Face FLUX.1-schnell inference adapter sends allowlisted model and bearer token', async () => {
  let calledUrl = '';
  let authorization = '';
  let bodyJson: { inputs?: string; parameters?: { seed?: number; width?: number; height?: number } } | undefined;
  const fetchMock: typeof fetch = async (input, init) => {
    calledUrl = String(input);
    authorization = (init?.headers as Record<string, string>).Authorization;
    bodyJson = JSON.parse(String(init?.body)) as typeof bodyJson;
    return pngResponse();
  };
  const result = await generateImageWithProvider(
    {
      provider: 'huggingface',
      model: 'untrusted/custom-repo',
      prompt: 'Low-poly solar shield crest',
      seed: 17,
      variationSalt: 5,
      width: 512,
      height: 512,
    },
    {},
    fetchMock,
    { provider: 'huggingface', apiKey: 'hf_session_test_token' },
  );
  assert.equal(calledUrl, 'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell');
  assert.equal(authorization, 'Bearer hf_session_test_token');
  assert.equal(result.provider, 'huggingface');
  assert.equal(result.model, 'black-forest-labs/FLUX.1-schnell');
  assert.equal(bodyJson?.inputs, 'Low-poly solar shield crest');
  assert.equal(bodyJson?.parameters?.width, 512);
  assert.equal(JSON.stringify(result).includes('hf_session_test_token'), false);

  await assert.rejects(
    generateImageWithProvider({ provider: 'huggingface', prompt: 'crest' }, {}),
    /HF_TOKEN_MISSING/,
  );
});


test('Pollinations uses the server-only secret, locks the configured model and validates image bytes', async () => {
  let requestUrl = '';
  let requestHeaders: Headers | undefined;
  let requestBody: Record<string, unknown> | undefined;
  const key = 'sk_test_secret_123456';
  const fetchMock: typeof fetch = async (input, init) => {
    requestUrl = String(input);
    requestHeaders = new Headers(init?.headers);
    requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return Response.json({ data: [{ b64_json: Buffer.from(png).toString('base64') }] });
  };
  const result = await generateImageWithProvider({
    provider: 'pollinations-ai',
    prompt: 'A small copper observatory above the clouds',
    seed: 41, variationSalt: 7, width: 768, height: 512,
  }, { MUNGIL_T2I_02_API_KEY: key, MUNGIL_AI_FREE_ONLY: 'false' }, fetchMock);

  assert.equal(requestUrl, 'https://gen.pollinations.ai/v1/images/generations');
  assert.equal(requestHeaders?.get('authorization'), 'Bearer ' + key);
  assert.equal(requestBody?.model, 'black-forest-labs/flux.1-schnell');
  assert.equal(requestBody?.prompt, 'A small copper observatory above the clouds');
  assert.equal(requestBody?.size, '768x512');
  assert.equal(requestBody?.n, 1);
  assert.equal(requestBody?.response_format, 'b64_json');
  assert.equal(requestBody?.output_format, 'png');
  assert.equal(requestBody?.seed, result.seed);
  assert.equal(result.provider, 'pollinations-ai');
  assert.equal(result.model, 'black-forest-labs/flux.1-schnell');
  assert.equal(result.verificationStatus, 'artifact-validated');
  assert.match(result.dataUrl, /^data:image\/png;base64,/);
  assert.equal(JSON.stringify(result).includes(key), false);
});

test('Pollinations rejects missing, App Keys, invalid models and caller model overrides before network access', async () => {
  let called = false;
  const fetchMock: typeof fetch = async () => {
    called = true;
    return Response.json({ data: [{ b64_json: Buffer.from(png).toString('base64') }] });
  };
  await assert.rejects(
    generateImageWithProvider({ provider: 'pollinations-ai', prompt: 'A paper kite' }, { MUNGIL_AI_FREE_ONLY: 'false' }, fetchMock),
    /POLLINATIONS_IMAGE_NOT_CONFIGURED/,
  );
  await assert.rejects(
    generateImageWithProvider(
      { provider: 'pollinations-ai', prompt: 'A paper kite' },
      { MUNGIL_T2I_02_API_KEY: 'pk_application_key_12345', MUNGIL_AI_FREE_ONLY: 'false' }, 
      fetchMock,
    ),
    /POLLINATIONS_IMAGE_KEY_INVALID/,
  );
  await assert.rejects(
    generateImageWithProvider(
      { provider: 'pollinations-ai', prompt: 'A paper kite', model: 'google/gemini-3.1-flash-image' },
      { MUNGIL_T2I_02_API_KEY: 'sk_test_secret_123456', MUNGIL_AI_FREE_ONLY: 'false' }, 
      fetchMock,
    ),
    /POLLINATIONS_IMAGE_MODEL_OVERRIDE_DENIED/,
  );
  await assert.rejects(
    generateImageWithProvider(
      { provider: 'pollinations-ai', prompt: 'A paper kite' },
      { MUNGIL_T2I_02_API_KEY: 'sk_test_secret_123456', MUNGIL_T2I_02_MODEL: 'invalid model id', MUNGIL_AI_FREE_ONLY: 'false' }, 
      fetchMock,
    ),
    /POLLINATIONS_IMAGE_MODEL_INVALID/,
  );
  assert.equal(called, false);
});

test('Pollinations rejects malformed base64 and non-image provider payloads', async () => {
  const key = 'sk_test_secret_123456';
  await assert.rejects(
    generateImageWithProvider(
      { provider: 'pollinations-ai', prompt: 'A paper kite' },
      { MUNGIL_T2I_02_API_KEY: key, MUNGIL_AI_FREE_ONLY: 'false' },
      (async () => Response.json({ data: [{ b64_json: 'not-base64'.padEnd(40, '!') }] })) as typeof fetch,
    ),
    /POLLINATIONS_IMAGE_RESPONSE_INVALID/,
  );
  await assert.rejects(
    generateImageWithProvider(
      { provider: 'pollinations-ai', prompt: 'A paper kite' },
      { MUNGIL_T2I_02_API_KEY: key, MUNGIL_AI_FREE_ONLY: 'false' },
      (async () => Response.json({ data: [{ b64_json: Buffer.from('not a real image payload with enough bytes').toString('base64') }] })) as typeof fetch,
    ),
    /IMAGE_OUTPUT_SIGNATURE_INVALID/,
  );
});


test('strict offline-only image policy blocks explicit and automatic remote provider calls', async () => {
  let calls = 0;
  const fetchMock: typeof fetch = async () => {
    calls += 1;
    return pngResponse();
  };
  await assert.rejects(
    generateImageWithProvider(
      { provider: 'cloudflare-workers-ai', prompt: 'Offline landscape' },
      { MUNGIL_AI_OFFLINE_ONLY: 'true', CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: 'test-account' },
      fetchMock,
      { provider: 'cloudflare-workers-ai', apiKey: 'session-token-12345', accountId: 'test-account' },
    ),
    /IMAGE_OFFLINE_ONLY_REMOTE_PROVIDER_DISABLED/,
  );
  await assert.rejects(
    generateImageWithProvider(
      { provider: 'auto', prompt: 'Offline landscape' },
      { MUNGIL_AI_OFFLINE_ONLY: 'true', STABILITY_API_KEY: 'test-stability-key' },
      fetchMock,
    ),
    /IMAGE_OFFLINE_ONLY_REMOTE_PROVIDER_DISABLED/,
  );
  assert.equal(calls, 0);
});

test('free-only image policy blocks explicit paid Stability and Pollinations selections', async () => {
  let calls = 0;
  const fetchMock: typeof fetch = async () => {
    calls += 1;
    return pngResponse();
  };
  await assert.rejects(
    generateImageWithProvider({ provider: 'stability-ai', prompt: 'No paid route' }, { STABILITY_API_KEY: 'test-stability-key' }, fetchMock),
    /IMAGE_PROVIDER_BLOCKED_BY_FREE_ONLY_POLICY/,
  );
  await assert.rejects(
    generateImageWithProvider({ provider: 'pollinations-ai', prompt: 'No paid route' }, { MUNGIL_T2I_02_API_KEY: 'sk_test_secret_123456' }, fetchMock),
    /IMAGE_PROVIDER_BLOCKED_BY_FREE_ONLY_POLICY/,
  );
  assert.equal(calls, 0);
});

test('Pollinations is excluded from free-only auto routing but available after explicit paid opt-in', async () => {
  const key = 'sk_test_secret_123456';
  const freeOnlyFetch: typeof fetch = async () => pngResponse();
  const freeOnlyResult = await generateImageWithProvider(
    { provider: 'auto', prompt: 'A moonlit observatory' },
    {
      MUNGIL_AI_FREE_ONLY: 'true',
      CLOUDFLARE_API_TOKEN: 'cf-test-token',
      CLOUDFLARE_ACCOUNT_ID: 'account-test',
      MUNGIL_T2I_02_API_KEY: key,
    },
    freeOnlyFetch,
  );
  assert.equal(freeOnlyResult.provider, 'cloudflare-workers-ai');
  assert.ok(freeOnlyResult.skippedProviders?.some((item) =>
    item.provider === 'pollinations-ai' && item.reason === 'excluded_by_free_only_policy'));

  let paidRouteUrl = '';
  const paidFetch: typeof fetch = async (input) => {
    paidRouteUrl = String(input);
    return Response.json({ data: [{ b64_json: Buffer.from(png).toString('base64') }] });
  };
  const paidResult = await generateImageWithProvider(
    { provider: 'auto', prompt: 'A moonlit observatory' },
    { MUNGIL_AI_FREE_ONLY: 'false', MUNGIL_T2I_02_API_KEY: key },
    paidFetch,
  );
  assert.equal(paidResult.provider, 'pollinations-ai');
  assert.equal(paidRouteUrl, 'https://gen.pollinations.ai/v1/images/generations');
});


test('PNG provider artifacts must decompress to bounded RGBA pixels, not merely pass chunk signatures', async () => {
  const malformed = corruptPngDeflateChecksum(png);
  await assert.rejects(
    generateImageWithProvider(
      { provider: 'cloudflare-workers-ai', prompt: 'A bounded test image', width: 512, height: 512 },
      { CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ACCOUNT_ID: 'test-account' },
      async () => pngResponse(malformed),
    ),
    /IMAGE_OUTPUT_DECODE_FAILED/,
  );
});

test('compareSceneProviderResults ranks validated online decoded outputs ahead of structure-only and compositor fallback', async () => {
  const { compareSceneProviderResults } = await import('./imageGenerationProviders');
  const shaA = 'a'.repeat(64);
  const shaB = 'b'.repeat(64);
  const shaC = 'c'.repeat(64);

  const report = compareSceneProviderResults([
    {
      provider: 'scene-compositor',
      model: 'deterministic-v1',
      sourceKind: 'deterministic-compositor',
      ok: true,
      width: 512,
      height: 512,
      requestedWidth: 512,
      requestedHeight: 512,
      byteLength: 48_000,
      latencyMs: 120,
      sha256: shaC,
      decodeStatus: 'decoded',
      verificationStatus: 'artifact-validated',
    },
    {
      provider: 'broken-online',
      model: 'bad-model',
      sourceKind: 'online-provider',
      ok: true,
      byteLength: 4_000,
      verificationStatus: 'artifact-validated',
      // missing sha256 -> ineligible
    },
    {
      provider: 'cloudflare-workers-ai',
      model: 'flux-2',
      sourceKind: 'online-provider',
      ok: true,
      width: 512,
      height: 512,
      requestedWidth: 512,
      requestedHeight: 512,
      byteLength: 180_000,
      latencyMs: 1800,
      sha256: shaA,
      decodeStatus: 'decoded',
      verificationStatus: 'artifact-validated',
    },
    {
      provider: 'stability-ai',
      model: 'sd-core',
      sourceKind: 'online-provider',
      ok: true,
      width: 512,
      height: 512,
      requestedWidth: 512,
      requestedHeight: 512,
      byteLength: 190_000,
      latencyMs: 2400,
      sha256: shaB,
      decodeStatus: 'structure-only',
      verificationStatus: 'artifact-validated',
    },
  ]);

  assert.equal(report.totalCandidates, 4);
  assert.equal(report.onlineSucceeded, 2);
  assert.equal(report.usedFallback, false);
  assert.equal(report.winner?.provider, 'cloudflare-workers-ai');
  assert.equal(report.ranked[1]?.provider, 'stability-ai');
  assert.equal(report.ranked[2]?.provider, 'scene-compositor');
  assert.equal(report.ranked[3]?.provider, 'broken-online');
  assert.equal(report.ranked[3]?.eligible, false);
  assert.match(report.note, /Objective artifact comparison only/i);
});

test("provider selection can be configured server-side without exposing provider credentials", async () => {
  const result = await generateImageWithProvider(
    { prompt: "A complete game environment", seed: 7, variationSalt: 2 },
    {
      IMAGE_GENERATION_PROVIDER: "stable-diffusion-webui",
      STABLE_DIFFUSION_WEBUI_URL: "http://127.0.0.1:7860",
    },
    async () =>
      new Response(
        JSON.stringify({ images: [Buffer.from(png).toString("base64")] }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      ),
  );
  assert.equal(result.provider, "stable-diffusion-webui");
  assert.equal(result.verificationStatus, "artifact-validated");
  assert.equal(result.byteLength, png.byteLength);
});


test("provider comparison reports byte-verified visual diversity without ranking subjective quality", async () => {
  const makeResult = (
    provider: "stability-ai" | "cloudflare-workers-ai",
    color: [number, number, number],
  ) => {
    const rgba = new Uint8Array(8 * 8 * 4);
    for (let index = 0; index < 64; index++) {
      rgba.set([...color, 255], index * 4);
    }
    const bytes = encodeRgbaToPngBytes(8, 8, rgba);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    return {
      provider,
      model:
        provider === "stability-ai"
          ? "stable-image-core"
          : "@cf/black-forest-labs/flux-2-klein-4b",
      seed: 7,
      variationSalt: 1,
      width: 8,
      height: 8,
      mimeType: "image/png",
      dataUrl: "data:image/png;base64," + Buffer.from(bytes).toString("base64"),
      byteLength: bytes.byteLength,
      sha256,
      verificationStatus: "artifact-validated" as const,
      decodeStatus: "decoded" as const,
      appliedParameters: {},
      ignoredParameters: [],
    };
  };
  const report = await compareImageGenerationResults([
    makeResult("stability-ai", [240, 20, 30]),
    makeResult("cloudflare-workers-ai", [10, 30, 240]),
  ]);
  assert.equal(report.outputs.length, 2);
  assert.equal(report.pairs.length, 1);
  assert.equal(report.pairs[0]?.sameDimensions, true);
  assert.ok((report.pairs[0]?.pixelDifference ?? 0) > 0.5);
  assert.ok((report.pairs[0]?.histogramDistance ?? 0) > 0.5);
});