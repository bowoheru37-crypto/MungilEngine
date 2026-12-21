/**
 * MungilLang video domain contract and provider-neutral browser SDK.
 *
 * The compiler emits a bounded video-job sidecar; the deterministic VM never
 * receives network credentials, media bytes, or provider-specific objects.
 */
import { buildMungilProductionPrompt } from './promptTemplates.ts';
import { isPlainRecord, isValidBase64 } from './runtime/core.ts';

export const MUNGIL_VIDEO_CONTRACT_VERSION = '1.0.0' as const;
export const MUNGIL_VIDEO_MODEL_ID = 'gemini-omni-1.2-flash' as const;
export const MUNGIL_VIDEO_MAX_PROMPT_CHARS = 12_000;
export const MUNGIL_VIDEO_MAX_SOURCE_IMAGE_BASE64_CHARS = 3_200_000;
export const MUNGIL_VIDEO_MAX_SOURCE_IMAGES_BASE64_CHARS = 3_200_000;
export const MUNGIL_VIDEO_MAX_REFERENCE_IMAGES = 3;
const MAX_TRANSIENT_VIDEO_POLL_FAILURES = 3;
export const MUNGIL_VIDEO_MAX_DURATION_SEC = 15;

export type MungilVideoAspectRatio = '16:9' | '9:16';
export type MungilVideoResolution = '360p' | '720p' | '1080p' | '4k';
export type MungilVideoContentKind = 'prompt' | 'blog_post' | 'script' | 'product_desc' | 'game_trailer';
export type MungilVideoMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

export interface MungilVideoReferenceImage {
  readonly imageBase64: string;
  readonly mimeType: MungilVideoMimeType;
}

export interface MungilVideoRequest {
  readonly prompt: string;
  readonly contentKind?: MungilVideoContentKind;
  readonly aspectRatio?: MungilVideoAspectRatio;
  readonly durationSec?: number;
  readonly resolution?: MungilVideoResolution;
  readonly sourceImageBase64?: string;
  readonly sourceMimeType?: MungilVideoMimeType;
  readonly endImageBase64?: string;
  readonly endImageMimeType?: MungilVideoMimeType;
  readonly referenceImages?: readonly MungilVideoReferenceImage[];
}

export interface NormalizedMungilVideoRequest {
  readonly prompt: string;
  readonly contentKind: MungilVideoContentKind;
  readonly aspectRatio: MungilVideoAspectRatio;
  readonly durationSec: number;
  readonly resolution: MungilVideoResolution;
  readonly sourceImageBase64?: string;
  readonly sourceMimeType?: MungilVideoMimeType;
  readonly endImageBase64?: string;
  readonly endImageMimeType?: MungilVideoMimeType;
  readonly referenceImages?: readonly MungilVideoReferenceImage[];
}

export type MungilVideoValidation =
  | { readonly ok: true; readonly value: NormalizedMungilVideoRequest }
  | { readonly ok: false; readonly code: string; readonly error: string };

const CONTENT_KINDS = new Set<MungilVideoContentKind>([
  'prompt', 'blog_post', 'script', 'product_desc', 'game_trailer',
]);
const RESOLUTIONS = new Set<MungilVideoResolution>(['360p', '720p', '1080p', '4k']);
const MIME_TYPES = new Set<MungilVideoMimeType>(['image/png', 'image/jpeg', 'image/webp']);

function isValidProxyVideoUri(value: string): boolean {
  return /^\/api\/ai\/video\/files\/[A-Za-z0-9_-]{1,160}\/download\?exp=\d{9,12}&sig=[a-f0-9]{64}$/i.test(value);
}

/** Validate and normalize untrusted JSON before it reaches a model or runtime. */
export function normalizeMungilVideoRequest(input: unknown): MungilVideoValidation {
  if (!isPlainRecord(input)) {
    return { ok: false, code: 'VIDEO_INVALID_BODY', error: 'Video request must be a JSON object.' };
  }

  if (typeof input.prompt !== 'string') {
    return { ok: false, code: 'VIDEO_PROMPT_REQUIRED', error: 'A non-empty video prompt is required.' };
  }
  const prompt = input.prompt.trim();
  if (!prompt) {
    return { ok: false, code: 'VIDEO_PROMPT_REQUIRED', error: 'A non-empty video prompt is required.' };
  }
  if (prompt.length > MUNGIL_VIDEO_MAX_PROMPT_CHARS || /\u0000/.test(prompt)) {
    return { ok: false, code: 'VIDEO_PROMPT_INVALID', error: 'Video prompt exceeds the supported size or contains a null byte.' };
  }

  const contentKind = input.contentKind === undefined ? 'prompt' : input.contentKind;
  if (typeof contentKind !== 'string' || !CONTENT_KINDS.has(contentKind as MungilVideoContentKind)) {
    return { ok: false, code: 'VIDEO_CONTENT_KIND_UNSUPPORTED', error: 'Unsupported video content kind.' };
  }

  const aspectRatio = input.aspectRatio === undefined ? '16:9' : input.aspectRatio;
  if (aspectRatio !== '16:9' && aspectRatio !== '9:16') {
    return { ok: false, code: 'VIDEO_ASPECT_RATIO_UNSUPPORTED', error: 'Video aspect ratio must be 16:9 or 9:16.' };
  }

  const durationSec = input.durationSec === undefined ? 5 : input.durationSec;
  if (!Number.isInteger(durationSec) || (durationSec as number) < 3 || (durationSec as number) > MUNGIL_VIDEO_MAX_DURATION_SEC) {
    return { ok: false, code: 'VIDEO_DURATION_INVALID', error: 'Video duration must be a whole number from 3 to 15 seconds.' };
  }

  const resolution = input.resolution === undefined ? '360p' : input.resolution;
  if (typeof resolution !== 'string' || !RESOLUTIONS.has(resolution as MungilVideoResolution)) {
    return { ok: false, code: 'VIDEO_RESOLUTION_UNSUPPORTED', error: 'Video resolution must be 360p, 720p, 1080p, or 4k.' };
  }

  const sourceImageBase64 = input.sourceImageBase64;
  const sourceMimeType = input.sourceMimeType;
  const endImageBase64 = input.endImageBase64;
  const endImageMimeType = input.endImageMimeType;
  const referenceImagesInput = input.referenceImages;
  let referenceImages: MungilVideoReferenceImage[] | undefined;
  if (referenceImagesInput !== undefined) {
    if (!Array.isArray(referenceImagesInput) || referenceImagesInput.length < 1 ||
        referenceImagesInput.length > MUNGIL_VIDEO_MAX_REFERENCE_IMAGES) {
      return { ok: false, code: 'VIDEO_REFERENCE_IMAGES_INVALID', error: 'Provide between 1 and 3 reference images.' };
    }
    if (sourceImageBase64 !== undefined || sourceMimeType !== undefined ||
        endImageBase64 !== undefined || endImageMimeType !== undefined) {
      return { ok: false, code: 'VIDEO_REFERENCE_IMAGES_CONFLICT', error: 'Reference images cannot be combined with start/end keyframes in one request.' };
    }
    referenceImages = [];
    let totalReferenceChars = 0;
    for (const item of referenceImagesInput) {
      if (!isPlainRecord(item) || typeof item.imageBase64 !== 'string' ||
          item.imageBase64.length > MUNGIL_VIDEO_MAX_SOURCE_IMAGE_BASE64_CHARS ||
          !isValidBase64(item.imageBase64)) {
        return { ok: false, code: 'VIDEO_REFERENCE_IMAGE_INVALID', error: 'Each reference image must be valid base64 and no larger than 2.4 MB.' };
      }
      if (typeof item.mimeType !== 'string' || !MIME_TYPES.has(item.mimeType as MungilVideoMimeType)) {
        return { ok: false, code: 'VIDEO_REFERENCE_MIME_UNSUPPORTED', error: 'Reference images must be PNG, JPEG, or WebP.' };
      }
      totalReferenceChars += item.imageBase64.length;
      if (totalReferenceChars > MUNGIL_VIDEO_MAX_SOURCE_IMAGES_BASE64_CHARS) {
        return { ok: false, code: 'VIDEO_REFERENCE_IMAGES_TOO_LARGE', error: 'Reference images exceed the combined 2.4 MB image budget.' };
      }
      referenceImages.push({
        imageBase64: item.imageBase64,
        mimeType: item.mimeType as MungilVideoMimeType,
      });
    }
  }
  if (sourceImageBase64 !== undefined) {
    if (
      typeof sourceImageBase64 !== 'string' ||
      sourceImageBase64.length > MUNGIL_VIDEO_MAX_SOURCE_IMAGE_BASE64_CHARS ||
      !isValidBase64(sourceImageBase64)
    ) {
      return { ok: false, code: 'VIDEO_SOURCE_IMAGE_INVALID', error: 'Starting frame must be valid base64 and no larger than 2.4 MB.' };
    }
    if (sourceMimeType !== undefined && (typeof sourceMimeType !== 'string' || !MIME_TYPES.has(sourceMimeType as MungilVideoMimeType))) {
      return { ok: false, code: 'VIDEO_SOURCE_MIME_UNSUPPORTED', error: 'Starting frame must be PNG, JPEG, or WebP.' };
    }
  } else if (sourceMimeType !== undefined) {
    return { ok: false, code: 'VIDEO_SOURCE_IMAGE_REQUIRED', error: 'A source MIME type requires source image data.' };
  }
  if (endImageBase64 !== undefined) {
    if (typeof endImageBase64 !== 'string' || endImageBase64.length > MUNGIL_VIDEO_MAX_SOURCE_IMAGE_BASE64_CHARS ||
        !isValidBase64(endImageBase64)) {
      return { ok: false, code: 'VIDEO_END_IMAGE_INVALID', error: 'Ending frame must be valid base64 and no larger than 2.4 MB.' };
    }
    if (!sourceImageBase64) {
      return { ok: false, code: 'VIDEO_START_IMAGE_REQUIRED', error: 'An ending frame requires a starting frame.' };
    }
    if (endImageMimeType !== undefined && (typeof endImageMimeType !== 'string' || !MIME_TYPES.has(endImageMimeType as MungilVideoMimeType))) {
      return { ok: false, code: 'VIDEO_END_MIME_UNSUPPORTED', error: 'Ending frame must be PNG, JPEG, or WebP.' };
    }
    if (sourceImageBase64.length + endImageBase64.length > MUNGIL_VIDEO_MAX_SOURCE_IMAGES_BASE64_CHARS) {
      return { ok: false, code: 'VIDEO_SOURCE_IMAGES_TOO_LARGE', error: 'Starting and ending frames exceed the combined 2.4 MB image budget.' };
    }
  } else if (endImageMimeType !== undefined) {
    return { ok: false, code: 'VIDEO_END_IMAGE_REQUIRED', error: 'An ending-frame MIME type requires ending-frame data.' };
  }

  return {
    ok: true,
    value: {
      prompt,
      contentKind: contentKind as MungilVideoContentKind,
      aspectRatio,
      durationSec: durationSec as number,
      resolution: resolution as MungilVideoResolution,
      ...(typeof sourceImageBase64 === 'string' ? {
        sourceImageBase64,
        sourceMimeType: (sourceMimeType ?? 'image/png') as MungilVideoMimeType,
      } : {}),
      ...(typeof endImageBase64 === 'string' ? {
        endImageBase64,
        endImageMimeType: (endImageMimeType ?? 'image/png') as MungilVideoMimeType,
      } : {}),
      ...(referenceImages ? { referenceImages } : {}),
    },
  };
}

const CONTENT_KIND_PREFIX: Readonly<Record<MungilVideoContentKind, string>> = {
  prompt: 'Generate a cohesive short video clip matching this creative brief:',
  blog_post: 'Adapt this article into a cohesive visual story with clear visual beats and cinematic camera movement:',
  script: 'Direct and animate this screenplay into a continuous, coherent cinematic scene:',
  product_desc: 'Create a polished product showcase that accurately preserves the reference product design and highlights the described features:',
  game_trailer: 'Create a high-readability gameplay showcase trailer matching this brief:',
};

export function buildMungilVideoPrompt(request: NormalizedMungilVideoRequest): string {
  const structured = buildMungilProductionPrompt('video', {
    title: request.contentKind.replace(/_/g, ' ') + ' video',
    purpose: CONTENT_KIND_PREFIX[request.contentKind],
    brief: request.prompt,
    targetFormat: request.resolution + ', ' + request.aspectRatio + ', ' + request.durationSec + ' seconds',
    duration: request.durationSec + ' seconds',
    constraints: [
      'Honor the selected content kind: ' + request.contentKind + '.',
      'Preserve source-image identity and composition when a reference image is supplied.',
      ...(request.endImageBase64 ? [
        'Treat the first attached image as the opening frame and the second as the ending frame; create a coherent transition that reaches the specified ending composition.',
      ] : []),
      ...(request.referenceImages?.length ? [
        'Use the attached reference images as visual identity and style references; preserve the referenced subject and do not treat these images as start/end keyframes.',
      ] : []),
      'Do not add logos, captions or text unless explicitly requested in the brief.',
    ],
  });
  return structured.length <= MUNGIL_VIDEO_MAX_PROMPT_CHARS ? structured : request.prompt;
}

export type GeminiOmniVideoInput =
  | string
  | Array<
      | { readonly type: 'image'; readonly mime_type: MungilVideoMimeType; readonly data: string }
      | { readonly type: 'text'; readonly text: string }
    >;

export function toGeminiOmniVideoInput(request: NormalizedMungilVideoRequest): GeminiOmniVideoInput {
  const prompt = buildMungilVideoPrompt(request);
  if (request.referenceImages?.length) {
    return [
      { type: 'text', text: prompt },
      ...request.referenceImages.map((image) => ({
        type: 'image' as const,
        mime_type: image.mimeType,
        data: image.imageBase64,
      })),
    ];
  }
  if (!request.sourceImageBase64 || !request.sourceMimeType) return prompt;
  if (request.endImageBase64 && request.endImageMimeType) {
    // Gemini Omni 1.2 accepts text plus first and last frame images in one input.
    return [
      { type: 'text', text: prompt },
      { type: 'image', mime_type: request.sourceMimeType, data: request.sourceImageBase64 },
      { type: 'image', mime_type: request.endImageMimeType, data: request.endImageBase64 },
    ];
  }
  return [
    { type: 'image', mime_type: request.sourceMimeType, data: request.sourceImageBase64 },
    { type: 'text', text: prompt },
  ];
}

export interface MungilVideoGeneratedAsset {
  readonly id: string;
  readonly model: string;
  readonly mimeType: string;
  readonly videoUri: string;
  readonly dataUrl?: string | null;
  readonly byteLength: number;
  readonly aspectRatio: MungilVideoAspectRatio;
  readonly duration: string;
  readonly resolution: MungilVideoResolution;
  readonly contentKind: MungilVideoContentKind;
  readonly notes?: string;
}

export interface MungilVideoSdkOptions {
  readonly fetcher?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  /** Separate media transport; it must not inherit short JSON-request timeouts. */
  readonly downloader?: (input: string, init?: RequestInit) => Promise<Response>;
  readonly endpoint?: string;
  readonly pollIntervalMs?: number;
  readonly maxWaitMs?: number;
}

export interface MungilVideoSdk {
  generate(request: MungilVideoRequest, signal?: AbortSignal): Promise<MungilVideoGeneratedAsset>;
  download(videoUri: string, signal?: AbortSignal): Promise<Blob>;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await response.json();
    return isPlainRecord(value) ? value : {};
  } catch { return {}; }
}

function getVideoPollRetryDelay(attempt: number): number {
  return Math.min(2_000, 250 * (2 ** Math.max(0, attempt - 1)));
}

function isRetryableVideoPollStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 ||
    status === 500 || status === 502 || status === 503 || status === 504;
}

function createAbortError(): Error {
  const error = new Error('Video generation was cancelled.');
  error.name = 'AbortError';
  return error;
}

function waitForPoll(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(createAbortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); cleanup(); reject(createAbortError()); };
    const cleanup = () => signal?.removeEventListener('abort', onAbort);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function parseSignedJobUri(value: string): { id: string; expires: string; signature: string; cancelUri: string } | null {
  const match = value.match(/^\/api\/ai\/video\/jobs\/([A-Za-z0-9_-]{1,160})\?exp=(\d{9,12})&sig=([a-f0-9]{64})$/i);
  if (!match) return null;
  const id = match[1]!;
  const query = 'exp=' + match[2]! + '&sig=' + match[3]!;
  return { id, expires: match[2]!, signature: match[3]!, cancelUri: '/api/ai/video/jobs/' + id + '/cancel?' + query };
}

function toGeneratedAsset(payload: Record<string, unknown>, request: NormalizedMungilVideoRequest): MungilVideoGeneratedAsset {
  const videoUri = payload.videoUri;
  const dataUrl = payload.dataUrl;
  const validVideoUri = typeof videoUri === 'string' && isValidProxyVideoUri(videoUri);
  const validDataUrl = typeof dataUrl === 'string' && /^data:video\/[a-z0-9.+-]+;base64,/.test(dataUrl);
  if ((!validVideoUri && !validDataUrl) || typeof payload.id !== 'string') {
    throw new Error('Video provider returned an invalid or unavailable media reference.');
  }
  return {
    id: payload.id,
    model: typeof payload.model === 'string' ? payload.model : MUNGIL_VIDEO_MODEL_ID,
    mimeType: typeof payload.mimeType === 'string' ? payload.mimeType : 'video/mp4',
    videoUri: validVideoUri ? videoUri as string : '',
    dataUrl: validDataUrl ? dataUrl as string : null,
    byteLength: typeof payload.byteLength === 'number' && Number.isFinite(payload.byteLength) ? Math.max(0, Math.floor(payload.byteLength)) : 0,
    aspectRatio: request.aspectRatio,
    duration: typeof payload.duration === 'string' ? payload.duration : request.durationSec + 's',
    resolution: request.resolution,
    contentKind: request.contentKind,
    ...(typeof payload.notes === 'string' ? { notes: payload.notes } : {}),
  };
}

/** Small browser SDK facade. Provider credentials remain exclusively on the server. */
export function createMungilVideoSdk(options: MungilVideoSdkOptions = {}): MungilVideoSdk {
  const fetcher = options.fetcher ?? fetch;
  const downloader = options.downloader ?? ((input: string, init?: RequestInit) => fetcher(input, init));
  const endpoint = options.endpoint ?? '/api/ai/video';
  const rawPollInterval = options.pollIntervalMs ?? 2_500;
  const pollIntervalMs = Number.isFinite(rawPollInterval)
    ? Math.min(15_000, Math.max(50, Math.floor(rawPollInterval)))
    : 2_500;
  const rawMaxWait = options.maxWaitMs ?? 20 * 60_000;
  const maxWaitMs = Number.isFinite(rawMaxWait)
    ? Math.min(20 * 60_000, Math.max(1_000, Math.floor(rawMaxWait)))
    : 20 * 60_000;

  return {
    async generate(request, signal) {
      const validation = normalizeMungilVideoRequest(request);
      if (!validation.ok) throw new Error(validation.error);
      let signedJob: ReturnType<typeof parseSignedJobUri> = null;
      const startedAt = Date.now();
      try {
        const startResponse = await fetcher(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validation.value),
          ...(signal ? { signal } : {}),
        });
        const startPayload = await readJson(startResponse);
        if (!startResponse.ok) {
          throw new Error(typeof startPayload.error === 'string' ? startPayload.error : 'Video generation could not be started.');
        }
        if (typeof startPayload.jobUri !== 'string') {
          // Compatibility with a server that still returns a completed synchronous result.
          return toGeneratedAsset(startPayload, validation.value);
        }
        signedJob = parseSignedJobUri(startPayload.jobUri);
        if (!signedJob) throw new Error('Video provider returned an invalid signed job reference.');

        let transientPollFailures = 0;
        while (true) {
          await waitForPoll(pollIntervalMs, signal);
          if (Date.now() - startedAt > maxWaitMs) {
            if (signedJob) { try { await fetcher(signedJob.cancelUri, { method: 'POST' }); } catch { /* Timeout cancellation is best-effort. */ } }
            throw new Error('Gemini video generation exceeded the configured 20-minute client wait limit.');
          }

          let pollResponse: Response;
          try {
            pollResponse = await fetcher(startPayload.jobUri, { method: 'GET', ...(signal ? { signal } : {}) });
          } catch (error) {
            if (signal?.aborted) throw createAbortError();
            transientPollFailures++;
            if (transientPollFailures > MAX_TRANSIENT_VIDEO_POLL_FAILURES) throw error;
            await waitForPoll(getVideoPollRetryDelay(transientPollFailures), signal);
            continue;
          }

          if (isRetryableVideoPollStatus(pollResponse.status)) {
            transientPollFailures++;
            if (transientPollFailures <= MAX_TRANSIENT_VIDEO_POLL_FAILURES) {
              await waitForPoll(getVideoPollRetryDelay(transientPollFailures), signal);
              continue;
            }
          } else {
            transientPollFailures = 0;
          }

          const pollPayload = await readJson(pollResponse);
          const state = typeof pollPayload.status === 'string' ? pollPayload.status.toLowerCase() : 'unknown';
          if (pollResponse.status === 202 || state === 'idle' || state === 'queued' || state === 'in_progress' || state === 'processing_media' || state === 'requires_action' || state === 'requires_continuation') {
            continue;
          }
          if (!pollResponse.ok) {
            throw new Error(typeof pollPayload.error === 'string' ? pollPayload.error : 'Video generation failed (' + pollResponse.status + ').');
          }
          if (state === 'failed' || state === 'cancelled' || state === 'incomplete' || state === 'budget_exceeded') {
            throw new Error(typeof pollPayload.error === 'string' ? pollPayload.error : 'Gemini video generation ' + state + '.');
          }
          if (state !== 'completed') throw new Error('Video provider returned an unknown job state.');
          return toGeneratedAsset(pollPayload, validation.value);
        }
      } catch (error) {
        if (signal?.aborted) {
          if (signedJob) {
            try { await fetcher(signedJob.cancelUri, { method: 'POST' }); } catch { /* Cancellation is best-effort after client disconnect. */ }
          }
          throw createAbortError();
        }
        throw error;
      }
    },

    async download(videoUri, signal) {
      const isProxyUrl = typeof videoUri === 'string' && isValidProxyVideoUri(videoUri);
      const isDataUrl = typeof videoUri === 'string' && /^data:video\/[a-z0-9.+-]+;base64,/.test(videoUri) && videoUri.length <= 48 * 1024 * 1024;
      if (!isProxyUrl && !isDataUrl) throw new Error('Video download URL is not a trusted Mungil media endpoint.');
      const response = isDataUrl
        ? await fetch(videoUri, { method: 'GET', ...(signal ? { signal } : {}) })
        : await downloader(videoUri, { method: 'GET', ...(signal ? { signal } : {}) });
      if (!response.ok) throw new Error('Unable to download the generated video (' + response.status + ').');
      return response.blob();
    },
  };
}
