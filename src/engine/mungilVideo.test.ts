import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMungilVideoPrompt,
  createMungilVideoSdk,
  normalizeMungilVideoRequest,
  toGeminiOmniVideoInput,
  MUNGIL_VIDEO_MODEL_ID,
  buildMungilSrtSubtitles,
  buildMungilWebVttSubtitles,
  parseMungilVideoSubtitles,
  buildMungilVideoEdlText,
  MUNGIL_VIDEO_EDL_LIMITS,
  MUNGIL_VIDEO_MAX_SUBTITLE_CUES,
  type MungilVideoSubtitleCue,
  type MungilVideoGeneratedAsset,
} from './mungilVideo.ts';
import { compileMungilVideoProject } from './mungilVideoCompiler.ts';
import { executeMungilVideoJobs } from './mungilVideoRuntime.ts';

const validRequest = {
  prompt: 'A studio product shot with a slow camera orbit and subtle reflections.',
  contentKind: 'product_desc' as const,
  aspectRatio: '16:9' as const,
  durationSec: 10,
  resolution: '720p' as const,
};

test('Mungil video request contract enforces prompt, durations, resolution, aspect and media bounds', () => {
  const normalized = normalizeMungilVideoRequest(validRequest);
  assert.equal(normalized.ok, true);
  if (normalized.ok) {
    assert.equal(normalized.value.durationSec, 10);
    assert.equal(normalized.value.resolution, '720p');
  }

  assert.equal(normalizeMungilVideoRequest({ ...validRequest, prompt: '   ' }).ok, false);
  assert.equal(normalizeMungilVideoRequest({ ...validRequest, durationSec: 16 }).ok, false);
  assert.equal(normalizeMungilVideoRequest({ ...validRequest, durationSec: 5.5 }).ok, false);
  assert.equal(normalizeMungilVideoRequest({ ...validRequest, resolution: '8k' }).ok, false);
  assert.equal(normalizeMungilVideoRequest({ ...validRequest, aspectRatio: '1:1' }).ok, false);
  assert.equal(normalizeMungilVideoRequest({ ...validRequest, sourceMimeType: 'image/png' }).ok, false);
  assert.equal(normalizeMungilVideoRequest({ ...validRequest, sourceImageBase64: 'not base64!' }).ok, false);
});

test('Mungil video contract validates bounded first and last frame inputs', () => {
  const start = btoa('starting frame');
  const end = btoa('ending frame');
  const valid = normalizeMungilVideoRequest({
    ...validRequest,
    sourceImageBase64: start,
    sourceMimeType: 'image/png',
    endImageBase64: end,
    endImageMimeType: 'image/webp',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.sourceImageBase64, start);
    assert.equal(valid.value.endImageBase64, end);
    assert.equal(valid.value.endImageMimeType, 'image/webp');
  }

  assert.equal(normalizeMungilVideoRequest({
    ...validRequest, endImageBase64: end, endImageMimeType: 'image/png',
  }).ok, false);
  assert.equal(normalizeMungilVideoRequest({
    ...validRequest, sourceImageBase64: start, sourceMimeType: 'image/png',
    endImageBase64: end, endImageMimeType: 'image/gif',
  }).ok, false);
  assert.equal(normalizeMungilVideoRequest({
    ...validRequest, sourceImageBase64: 'a'.repeat(1_700_000), sourceMimeType: 'image/png',
    endImageBase64: 'b'.repeat(1_700_000), endImageMimeType: 'image/png',
  }).ok, false);
});

test('Gemini Omni video input maps start and end frames in documented order', () => {
  const start = btoa('starting frame');
  const end = btoa('ending frame');
  const normalized = normalizeMungilVideoRequest({
    ...validRequest,
    sourceImageBase64: start,
    sourceMimeType: 'image/png',
    endImageBase64: end,
    endImageMimeType: 'image/webp',
  });
  assert.equal(normalized.ok, true);
  if (!normalized.ok) return;
  const input = toGeminiOmniVideoInput(normalized.value);
  assert.equal(Array.isArray(input), true);
  if (!Array.isArray(input)) return;
  assert.deepEqual(input.map((part) => part.type), ['text', 'image', 'image']);
  assert.equal(input[1]?.type === 'image' ? input[1].data : '', start);
  assert.equal(input[2]?.type === 'image' ? input[2].data : '', end);
  assert.match(input[0]?.type === 'text' ? input[0].text : '', /opening frame.*ending frame/i);
});

test('Mungil video contract validates bounded reference image lists', () => {
  const referenceA = btoa('character reference');
  const referenceB = btoa('costume reference');
  const valid = normalizeMungilVideoRequest({
    ...validRequest,
    referenceImages: [
      { imageBase64: referenceA, mimeType: 'image/png' },
      { imageBase64: referenceB, mimeType: 'image/webp' },
    ],
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.referenceImages?.length, 2);
    assert.equal(valid.value.referenceImages?.[1]?.mimeType, 'image/webp');
  }

  assert.equal(normalizeMungilVideoRequest({ ...validRequest, referenceImages: [] }).ok, false);
  assert.equal(normalizeMungilVideoRequest({
    ...validRequest,
    referenceImages: Array.from({ length: 4 }, () => ({ imageBase64: referenceA, mimeType: 'image/png' })),
  }).ok, false);
  assert.equal(normalizeMungilVideoRequest({
    ...validRequest, referenceImages: [{ imageBase64: referenceA, mimeType: 'image/gif' }],
  }).ok, false);
  assert.equal(normalizeMungilVideoRequest({
    ...validRequest, sourceImageBase64: referenceA, sourceMimeType: 'image/png',
    referenceImages: [{ imageBase64: referenceB, mimeType: 'image/png' }],
  }).ok, false);
  assert.equal(normalizeMungilVideoRequest({
    ...validRequest,
    referenceImages: [
      { imageBase64: 'a'.repeat(1_700_000), mimeType: 'image/png' },
      { imageBase64: 'b'.repeat(1_700_000), mimeType: 'image/jpeg' },
    ],
  }).ok, false);
});

test('Gemini Omni reference workflow sends prompt before bounded reference images', () => {
  const referenceA = btoa('character reference');
  const referenceB = btoa('costume reference');
  const normalized = normalizeMungilVideoRequest({
    ...validRequest,
    referenceImages: [
      { imageBase64: referenceA, mimeType: 'image/png' },
      { imageBase64: referenceB, mimeType: 'image/webp' },
    ],
  });
  assert.equal(normalized.ok, true);
  if (!normalized.ok) return;
  const input = toGeminiOmniVideoInput(normalized.value);
  assert.equal(Array.isArray(input), true);
  if (!Array.isArray(input)) return;
  assert.deepEqual(input.map((part) => part.type), ['text', 'image', 'image']);
  assert.equal(input[1]?.type === 'image' ? input[1].data : '', referenceA);
  assert.equal(input[2]?.type === 'image' ? input[2].data : '', referenceB);
  assert.match(input[0]?.type === 'text' ? input[0].text : '', /visual identity and style references/i);
});

test('video prompt builder adds temporal continuity and provider-target constraints', () => {
  const normalized = normalizeMungilVideoRequest(validRequest);
  assert.equal(normalized.ok, true);
  if (!normalized.ok) return;
  const prompt = buildMungilVideoPrompt(normalized.value);
  assert.match(prompt, /VIDEO TASK/);
  assert.match(prompt, /shot sequence/i);
  assert.match(prompt, /720p, 16:9, 10 seconds/);
  assert.match(prompt, /studio product shot/i);
  assert.match(prompt, /source-image identity/i);

  const longRequest = normalizeMungilVideoRequest({ ...validRequest, prompt: 'x'.repeat(12_000) });
  assert.equal(longRequest.ok, true);
  if (longRequest.ok) assert.equal(buildMungilVideoPrompt(longRequest.value), longRequest.value.prompt);
});

test('Mungil video request normalizes valid image-to-video inputs without changing bytes', () => {
  const image = btoa('small reference image');
  const result = normalizeMungilVideoRequest({
    ...validRequest,
    sourceImageBase64: image,
    sourceMimeType: 'image/webp',
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.sourceImageBase64, image);
  assert.equal(result.value.sourceMimeType, 'image/webp');
});

test('video SDK keeps provider keys server-side and returns only a bounded same-origin media reference', async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const sdk = createMungilVideoSdk({
    fetcher: async (input, init) => {
      requests.push({ url: String(input), init });
      if (init?.method === 'GET') return new Response(new Uint8Array([0, 1, 2]), { status: 200 });
      return new Response(JSON.stringify({
        id: 'gem_vid_test',
        model: MUNGIL_VIDEO_MODEL_ID,
        mimeType: 'video/mp4',
        videoUri: '/api/ai/video/files/file-test/download?exp=1796839798&sig=' + 'a'.repeat(64),
        byteLength: 3,
        duration: '10s',
        notes: 'generated',
      }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    },
  });

  const result = await sdk.generate(validRequest);
  assert.equal(result.id, 'gem_vid_test');
  assert.equal(result.videoUri.startsWith('/api/ai/video/files/'), true);
  assert.equal(JSON.stringify(requests[0]?.init?.headers ?? {}).includes('API_KEY'), false);
  const bytes = await (await sdk.download(result.videoUri)).arrayBuffer();
  assert.equal(bytes.byteLength, 3);
  await assert.rejects(() => sdk.download('https://attacker.example/video.mp4'));
  await assert.rejects(() => sdk.download('/api/ai/video/files/file-test/download?exp=1796900000&sig=short'));
});

test('video SDK starts a background job, polls its signed status URL, and returns the streamed media reference', async () => {
  const requests: Array<{ url: string; method: string }> = [];
  const expires = String(Math.floor(Date.now() / 1000) + 3_600);
  const signature = 'a'.repeat(64);
  const jobUri = '/api/ai/video/jobs/job-test?exp=' + expires + '&sig=' + signature;
  const videoUri = '/api/ai/video/files/file-test/download?exp=' + expires + '&sig=' + signature;
  const sdk = createMungilVideoSdk({
    pollIntervalMs: 50,
    fetcher: async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      requests.push({ url, method });
      if (url === '/api/ai/video' && method === 'POST') {
        return new Response(JSON.stringify({ id: 'job-test', jobUri, status: 'in_progress' }), { status: 202 });
      }
      if (url === jobUri && method === 'GET') {
        return new Response(JSON.stringify({
          id: 'job-test', status: 'completed', model: MUNGIL_VIDEO_MODEL_ID,
          mimeType: 'video/mp4', videoUri, byteLength: 3, notes: 'complete',
        }), { status: 200 });
      }
      if (url === videoUri && method === 'GET') return new Response(new Uint8Array([0, 1, 2]), { status: 200 });
      return new Response(JSON.stringify({ error: 'unexpected test request' }), { status: 500 });
    },
  });

  const generated = await sdk.generate(validRequest);
  assert.equal(generated.id, 'job-test');
  assert.equal(generated.videoUri, videoUri);
  assert.equal(requests.filter((request) => request.method === 'POST').length, 1);
  assert.equal(requests.some((request) => request.url === jobUri && request.method === 'GET'), true);
});

test('video SDK retries bounded transient network and server failures while polling a job', async () => {
  const expires = String(Math.floor(Date.now() / 1000) + 3_600);
  const signature = 'c'.repeat(64);
  const jobUri = '/api/ai/video/jobs/job-retry?exp=' + expires + '&sig=' + signature;
  const videoUri = '/api/ai/video/files/file-retry/download?exp=' + expires + '&sig=' + signature;
  let pollAttempts = 0;
  const sdk = createMungilVideoSdk({
    pollIntervalMs: 50,
    maxWaitMs: 5_000,
    fetcher: async (input, init) => {
      const url = String(input);
      if (url === '/api/ai/video' && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'job-retry', jobUri, status: 'in_progress' }), { status: 202 });
      }
      if (url === jobUri && init?.method === 'GET') {
        pollAttempts++;
        if (pollAttempts === 1) return new Response('temporarily unavailable', { status: 503 });
        if (pollAttempts === 2) throw new TypeError('temporary network failure');
        return new Response(JSON.stringify({
          id: 'job-retry', status: 'completed', model: MUNGIL_VIDEO_MODEL_ID,
          mimeType: 'video/mp4', videoUri, byteLength: 4,
        }), { status: 200 });
      }
      throw new Error('Unexpected video SDK request: ' + url);
    },
  });

  const generated = await sdk.generate(validRequest);
  assert.equal(generated.id, 'job-retry');
  assert.equal(pollAttempts, 3);
});

test('video SDK stops after the bounded transient polling retry budget', async () => {
  const expires = String(Math.floor(Date.now() / 1000) + 3_600);
  const jobUri = '/api/ai/video/jobs/job-retry-limit?exp=' + expires + '&sig=' + 'd'.repeat(64);
  let pollAttempts = 0;
  const sdk = createMungilVideoSdk({
    pollIntervalMs: 50,
    maxWaitMs: 5_000,
    fetcher: async (input, init) => {
      if (String(input) === '/api/ai/video' && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'job-retry-limit', jobUri, status: 'in_progress' }), { status: 202 });
      }
      pollAttempts++;
      return new Response('temporarily unavailable', { status: 503 });
    },
  });

  await assert.rejects(() => sdk.generate(validRequest), /503/);
  assert.equal(pollAttempts, 4);
});

test('aborting a background video job calls the signed provider cancellation endpoint', async () => {
  const requests: Array<{ url: string; method: string }> = [];
  const expires = String(Math.floor(Date.now() / 1000) + 3_600);
  const signature = 'b'.repeat(64);
  const jobUri = '/api/ai/video/jobs/job-cancel?exp=' + expires + '&sig=' + signature;
  const controller = new AbortController();
  const sdk = createMungilVideoSdk({
    pollIntervalMs: 2_000,
    fetcher: async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      requests.push({ url, method });
      if (url === '/api/ai/video' && method === 'POST') {
        return new Response(JSON.stringify({ id: 'job-cancel', jobUri, status: 'in_progress' }), { status: 202 });
      }
      if (method === 'POST' && url.includes('/cancel?')) {
        return new Response(JSON.stringify({ status: 'cancelled' }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: 'in_progress' }), { status: 202 });
    },
  });
  const generation = sdk.generate(validRequest, controller.signal);
  await new Promise((resolve) => setTimeout(resolve, 25));
  controller.abort();
  await assert.rejects(generation, (error: unknown) => error instanceof Error && error.name === 'AbortError');
  assert.equal(requests.some((request) => request.method === 'POST' && request.url.includes('/cancel?')), true);
});

test('video project compiler validates sidecar jobs and orders dependencies stably', () => {
  const compiled = compileMungilVideoProject({
    modules: [{
      moduleName: 'game.main',
      source: 'module game.main\nfn main() -> void {}',
    }],
    entryModule: 'game.main',
    jobs: [
      { id: 'trailer', request: validRequest, after: ['product'] },
      { id: 'product', request: validRequest },
    ],
  });
  assert.equal(compiled.ok, true, compiled.errors.join('; '));
  assert.deepEqual(compiled.jobs.map((job) => job.id), ['product', 'trailer']);
  assert.equal(compiled.language?.ir?.irVersion, 'mungil-ir-v1');

  const cycle = compileMungilVideoProject({
    modules: [{ moduleName: 'game.main', source: 'module game.main\nfn main() -> void {}' }],
    entryModule: 'game.main',
    jobs: [
      { id: 'a', request: validRequest, after: ['b'] },
      { id: 'b', request: validRequest, after: ['a'] },
    ],
  });
  assert.equal(cycle.ok, false);
  assert.match(cycle.errors.join(' '), /cycle/i);
});

test('video runtime executes sequentially and observes cancellation and dependency order', async () => {
  const compiled = compileMungilVideoProject({
    modules: [{ moduleName: 'game.main', source: 'module game.main\nfn main() -> void {}' }],
    entryModule: 'game.main',
    jobs: [
      { id: 'first', request: validRequest },
      { id: 'second', request: validRequest, after: ['first'] },
    ],
  });
  assert.equal(compiled.ok, true);
  const dispatched: string[] = [];
  const asset: MungilVideoGeneratedAsset = {
    id: 'asset', model: MUNGIL_VIDEO_MODEL_ID, mimeType: 'video/mp4',
    videoUri: '/api/ai/video/files/file-id/download?exp=1796900000&sig=' + 'b'.repeat(64), byteLength: 1,
    aspectRatio: '16:9', duration: '10s', resolution: '720p', contentKind: 'product_desc',
  };
  const result = await executeMungilVideoJobs(compiled.jobs, {
    async generate() { dispatched.push('job-' + (dispatched.length + 1)); return asset; },
    async download() { return new Blob([new Uint8Array([1])]); },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(dispatched, ['job-1', 'job-2']);
  assert.equal(result.completed.length, 2);

  const alreadyCancelled = new AbortController();
  alreadyCancelled.abort();
  let cancelledDispatchCount = 0;
  const cancelled = await executeMungilVideoJobs(compiled.jobs, {
    async generate() { cancelledDispatchCount += 1; return asset; },
    async download() { return new Blob(); },
  }, { signal: alreadyCancelled.signal });
  assert.equal(cancelled.ok, false);
  assert.equal(cancelledDispatchCount, 0);
  assert.match(cancelled.error ?? '', /cancelled/i);

  const outOfOrder = await executeMungilVideoJobs([compiled.jobs[1]!], {
    async generate() { throw new Error('must not dispatch an out-of-order job'); },
    async download() { return new Blob(); },
  });
  assert.equal(outOfOrder.ok, false);
  assert.match(outOfOrder.error ?? '', /dependency order/i);
});

test('video runtime isolates throwing listeners and rejects malformed assets, duplicate IDs, and post-await aborts', async () => {
  const compiled = compileMungilVideoProject({
    modules: [{ moduleName: 'game.main', source: 'module game.main\nfn main() -> void {}' }],
    entryModule: 'game.main',
    jobs: [{ id: 'clip_one', request: validRequest }],
  });
  assert.equal(compiled.ok, true);
  const validAsset: MungilVideoGeneratedAsset = {
    id: 'asset-1', model: MUNGIL_VIDEO_MODEL_ID, mimeType: 'video/mp4',
    videoUri: '/api/ai/video/files/file-1/download?exp=1796900000&sig=' + 'e'.repeat(64), byteLength: 8,
    aspectRatio: '16:9', duration: '10s', resolution: '720p', contentKind: 'product_desc',
  };

  // NaN maxJobs falls back to budget 16 and throwing onEvent listener does not break completion
  const listenerSafe = await executeMungilVideoJobs(compiled.jobs, {
    async generate() { return validAsset; },
    async download() { return new Blob(); },
  }, {
    maxJobs: Number.NaN,
    onEvent() { throw new Error('UI listener failed'); },
  });
  assert.equal(listenerSafe.ok, true);
  assert.equal(listenerSafe.completed.length, 1);

  // Duplicate job IDs rejected fail-closed
  const duplicate = await executeMungilVideoJobs([compiled.jobs[0]!, compiled.jobs[0]!], {
    async generate() { return validAsset; },
    async download() { return new Blob(); },
  });
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.error ?? '', /duplicate/i);

  // Malformed SDK payload rejected
  const malformed = await executeMungilVideoJobs(compiled.jobs, {
    async generate() { return { id: '' } as unknown as MungilVideoGeneratedAsset; },
    async download() { return new Blob(); },
  });
  assert.equal(malformed.ok, false);
  assert.match(malformed.error ?? '', /invalid media asset/i);

  // Abort raised while generate() is in-flight prevents completion
  const controller = new AbortController();
  const lateAbort = await executeMungilVideoJobs(compiled.jobs, {
    async generate() { controller.abort(); return validAsset; },
    async download() { return new Blob(); },
  }, { signal: controller.signal });
  assert.equal(lateAbort.ok, false);
  assert.equal(lateAbort.completed.length, 0);
  assert.match(lateAbort.error ?? '', /cancelled/i);
});

test('SRT and WebVTT subtitle interchange parses stable bounded cue data', () => {
  const srt = [
    '1',
    '00:00:01,250 --> 00:00:03,500',
    'First line',
    'Second line',
    '',
    '2',
    '00:00:04,000 --> 00:00:05,000',
    'Next scene',
    '',
  ].join('\n');
  const parsedSrt = parseMungilVideoSubtitles(srt);
  assert.equal(parsedSrt.ok, true);
  if (!parsedSrt.ok) return;
  assert.deepEqual(parsedSrt.cues.map((cue) => [cue.startMs, cue.endMs, cue.text]), [
    [1_250, 3_500, 'First line\nSecond line'],
    [4_000, 5_000, 'Next scene'],
  ]);
  assert.equal(parsedSrt.cues[0]?.id, 'subtitle_001');

  const vtt = [
    'WEBVTT',
    '',
    'intro',
    '00:00:00.000 --> 00:00:01.500 align:start position:10%',
    'Opening title',
    '',
    '00:00:01.500 --> 00:00:03.250',
    'Second cue',
    '',
  ].join('\n');
  const parsedVtt = parseMungilVideoSubtitles(vtt);
  assert.equal(parsedVtt.ok, true);
  if (!parsedVtt.ok) return;
  assert.deepEqual(parsedVtt.cues.map((cue) => [cue.startMs, cue.endMs, cue.text]), [
    [0, 1_500, 'Opening title'],
    [1_500, 3_250, 'Second cue'],
  ]);
});

test('SRT and WebVTT exporters share deterministic sorted cue order', () => {
  const cues: MungilVideoSubtitleCue[] = [
    { id: 'second', startMs: 2_000, endMs: 3_250, text: 'Second' },
    { id: 'first', startMs: 0, endMs: 1_500, text: 'First' },
  ];
  assert.equal(buildMungilSrtSubtitles(cues),
    '1\n00:00:00,000 --> 00:00:01,500\nFirst\n\n2\n00:00:02,000 --> 00:00:03,250\nSecond\n');
  assert.equal(buildMungilWebVttSubtitles(cues),
    'WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nFirst\n\n00:00:02.000 --> 00:00:03.250\nSecond\n');

  const roundTrip = parseMungilVideoSubtitles(buildMungilWebVttSubtitles(cues));
  assert.equal(roundTrip.ok, true);
  if (roundTrip.ok) {
    assert.deepEqual(roundTrip.cues.map((cue) => [cue.startMs, cue.endMs, cue.text]), [
      [0, 1_500, 'First'],
      [2_000, 3_250, 'Second'],
    ]);
  }
});

test('subtitle import bounds files and cue counts and ignores malformed individual blocks', () => {
  const partial = parseMungilVideoSubtitles([
    'WEBVTT',
    '',
    'bad',
    '00:00:04.000 --> 00:00:03.000',
    'Invalid reversed cue',
    '',
    '00:00:01.000 --> 00:00:02.000',
    'Valid cue',
    '',
  ].join('\n'));
  assert.equal(partial.ok, true);
  if (partial.ok) assert.equal(partial.cues.length, 1);

  assert.deepEqual(parseMungilVideoSubtitles(''), {
    ok: false, code: 'VIDEO_SUBTITLE_EMPTY', error: 'Subtitle content is empty.',
  });
  const tooLarge = parseMungilVideoSubtitles('x'.repeat(256_001));
  assert.equal(tooLarge.ok, false);
  if (!tooLarge.ok) assert.equal(tooLarge.code, 'VIDEO_SUBTITLE_FILE_TOO_LARGE');

  const tooMany = Array.from({ length: MUNGIL_VIDEO_MAX_SUBTITLE_CUES + 1 }, (_, index) => [
    String(index + 1),
    '00:00:' + String(index % 59).padStart(2, '0') + ',000 --> 00:00:' +
      String(index % 59).padStart(2, '0') + ',500',
    'Cue ' + String(index + 1),
  ].join('\n')).join('\n\n');
  const cueLimit = parseMungilVideoSubtitles(tooMany);
  assert.equal(cueLimit.ok, false);
  if (!cueLimit.ok) assert.equal(cueLimit.code, 'VIDEO_SUBTITLE_CUE_LIMIT_EXCEEDED');
  assert.throws(() => buildMungilSrtSubtitles([
    { id: 'bad', startMs: 5_000, endMs: 4_000, text: 'reversed' },
  ]), /VIDEO_SUBTITLE_CUE_INVALID/);
});

test('EDL export emits sequential non-drop-frame timecodes and safe single-line clip comments', () => {
  const edl = buildMungilVideoEdlText('GenQ demo', [
    { id: 'opening shot', durationMs: 1_500, caption: 'Opening\nline' },
    { id: 'scene-02', durationMs: 2_500, caption: 'Second scene' },
  ], 30);
  assert.match(edl, /^TITLE: GENQ DEMO$/m);
  assert.match(edl, /^FCM: NON-DROP FRAME$/m);
  assert.ok(edl.includes('001  AX       V     C        00:00:00:00 00:00:01:15 00:00:00:00 00:00:01:15'));
  assert.ok(edl.includes('002  AX       V     C        00:00:00:00 00:00:02:15 00:00:01:15 00:00:04:00'));
  assert.ok(edl.includes('* FROM CLIP NAME: opening_shot'));
  assert.ok(edl.includes('* COMMENT: Opening line'));
});

test('EDL export validates frame rate, duration, shot count, and output text bounds', () => {
  assert.equal(MUNGIL_VIDEO_EDL_LIMITS.maxShots, 128);
  assert.throws(() => buildMungilVideoEdlText('bad\ntitle', [
    { id: 'one', durationMs: 1_000 },
  ]), /VIDEO_EDL_TITLE_INVALID/);
  assert.throws(() => buildMungilVideoEdlText('demo', [
    { id: 'one', durationMs: 1_000 },
  ], 0), /VIDEO_EDL_FPS_OUT_OF_RANGE/);
  assert.throws(() => buildMungilVideoEdlText('demo', [
    { id: 'one', durationMs: 100 },
  ]), /VIDEO_EDL_SHOT_DURATION_INVALID/);
  assert.throws(() => buildMungilVideoEdlText('demo', [
    { id: 'one', durationMs: 1_000, caption: 'bad' + String.fromCharCode(1) + 'caption' },
  ]), /VIDEO_EDL_CAPTION_INVALID/);
  assert.throws(() => buildMungilVideoEdlText('demo',
    Array.from({ length: MUNGIL_VIDEO_EDL_LIMITS.maxShots + 1 }, (_, index) => ({
      id: 'shot-' + String(index),
      durationMs: 1_000,
    })),
  ), /VIDEO_EDL_SHOT_COUNT_OUT_OF_RANGE/);
  assert.throws(() => buildMungilVideoEdlText('demo', [
    { id: 'one', durationMs: 24 * 60 * 60 * 1_000 },
    { id: 'two', durationMs: 1_000 },
  ]), /VIDEO_EDL_TOTAL_DURATION_EXCEEDED/);
});
