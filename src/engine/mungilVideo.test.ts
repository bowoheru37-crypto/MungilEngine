import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMungilVideoSdk,
  normalizeMungilVideoRequest,
  MUNGIL_VIDEO_MODEL_ID,
  type MungilVideoGeneratedAsset,
} from './mungilVideo.ts';
import { compileMungilVideoProject } from './mungilVideoCompiler.ts';
import { executeMungilVideoJobs } from './mungilVideoRuntime.ts';
import { signMungilVideoFileId, verifyMungilVideoFileSignature } from './mungilVideoProxy.ts';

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

test('signed media references are time-limited and reject malformed identifiers and forged signatures', () => {
  const secret = 'a-test-secret-with-sufficient-entropy';
  const nowMs = 1_800_000_000_000;
  const signed = signMungilVideoFileId('file-123', secret, nowMs);
  assert.ok(signed);
  assert.equal(verifyMungilVideoFileSignature('file-123', signed!.signature, secret, signed!.expiresAt, nowMs), true);
  assert.equal(verifyMungilVideoFileSignature('file-999', signed!.signature, secret, signed!.expiresAt, nowMs), false);
  assert.equal(verifyMungilVideoFileSignature('file-123', '00'.repeat(32), secret, signed!.expiresAt, nowMs), false);
  assert.equal(verifyMungilVideoFileSignature('file-123', signed!.signature, secret, signed!.expiresAt, nowMs + 25 * 60 * 60 * 1000), false);
  assert.equal(signMungilVideoFileId('https://example.com/file', secret, nowMs), null);
  assert.equal(signMungilVideoFileId('file-123', 'short', nowMs), null);
});
