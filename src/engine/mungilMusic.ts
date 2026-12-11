/**
 * MungilEngine Lyria AI Music contract, validation, and stream collector.
 * Supports text-to-music and image-to-music via Gemini API `lyria-3-clip-preview`
 * (30s clip) and `lyria-3-pro-preview` (full track).
 */
import { buildMungilProductionPrompt } from './promptTemplates.ts';

export const MUNGIL_MUSIC_MODELS = [
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
] as const;

export const MUNGIL_MUSIC_MODES = [
  'bgm',
  'soundtrack',
  'jingle',
  'ambient',
] as const;

export type MungilMusicModel = (typeof MUNGIL_MUSIC_MODELS)[number];
export type MungilMusicMode = (typeof MUNGIL_MUSIC_MODES)[number];
export type MungilMusicImageMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

export const MUNGIL_MUSIC_MAX_PROMPT_CHARS = 4_000;
export const MUNGIL_MUSIC_MAX_SOURCE_IMAGE_BASE64_CHARS = 3_200_000;
export const MUNGIL_MUSIC_MAX_AUDIO_BYTES = 32 * 1024 * 1024;
export const MUNGIL_MUSIC_MAX_LYRICS_CHARS = 8_000;

export interface MungilMusicRequest {
  readonly prompt: string;
  readonly model?: MungilMusicModel;
  readonly mode?: MungilMusicMode;
  readonly sourceImageBase64?: string;
  readonly sourceMimeType?: MungilMusicImageMimeType;
}

export interface NormalizedMungilMusicRequest {
  readonly prompt: string;
  readonly model: MungilMusicModel;
  readonly mode: MungilMusicMode;
  readonly sourceImageBase64?: string;
  readonly sourceMimeType?: MungilMusicImageMimeType;
}

export type MungilMusicValidation =
  | { readonly ok: true; readonly value: NormalizedMungilMusicRequest }
  | { readonly ok: false; readonly code: string; readonly error: string };

const MODEL_SET = new Set<string>(MUNGIL_MUSIC_MODELS);
const MODE_SET = new Set<string>(MUNGIL_MUSIC_MODES);
const IMAGE_MIME_SET = new Set<MungilMusicImageMimeType>([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isValidBase64(value: string): boolean {
  if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    return false;
  }
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  return value.length - padding > 0;
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function normalizeMungilMusicRequest(input: unknown): MungilMusicValidation {
  if (!isPlainRecord(input)) {
    return {
      ok: false,
      code: 'MUSIC_INVALID_BODY',
      error: 'Music generation request must be a JSON object.',
    };
  }

  if (typeof input.prompt !== 'string') {
    return {
      ok: false,
      code: 'MUSIC_PROMPT_REQUIRED',
      error: 'A non-empty music prompt is required.',
    };
  }
  const prompt = input.prompt.trim();
  if (!prompt) {
    return {
      ok: false,
      code: 'MUSIC_PROMPT_REQUIRED',
      error: 'A non-empty music prompt is required.',
    };
  }
  if (prompt.length > MUNGIL_MUSIC_MAX_PROMPT_CHARS || /\u0000/.test(prompt)) {
    return {
      ok: false,
      code: 'MUSIC_PROMPT_INVALID',
      error: 'Music prompt exceeds the 4000 character limit or contains invalid control bytes.',
    };
  }

  const rawModel = input.model === undefined ? 'lyria-3-clip-preview' : input.model;
  if (typeof rawModel !== 'string' || !MODEL_SET.has(rawModel)) {
    return {
      ok: false,
      code: 'MUSIC_MODEL_UNSUPPORTED',
      error: 'Music model must be lyria-3-clip-preview or lyria-3-pro-preview.',
    };
  }

  const rawMode = input.mode === undefined ? 'bgm' : input.mode;
  if (typeof rawMode !== 'string' || !MODE_SET.has(rawMode)) {
    return {
      ok: false,
      code: 'MUSIC_MODE_UNSUPPORTED',
      error: 'Music mode must be bgm, soundtrack, jingle, or ambient.',
    };
  }

  const sourceImageBase64 = input.sourceImageBase64;
  const sourceMimeType = input.sourceMimeType;
  if (sourceImageBase64 !== undefined) {
    if (
      typeof sourceImageBase64 !== 'string' ||
      sourceImageBase64.length > MUNGIL_MUSIC_MAX_SOURCE_IMAGE_BASE64_CHARS ||
      !isValidBase64(sourceImageBase64)
    ) {
      return {
        ok: false,
        code: 'MUSIC_SOURCE_IMAGE_INVALID',
        error: 'Reference image must be valid base64 under 2.4 MB.',
      };
    }
    if (
      sourceMimeType !== undefined &&
      (typeof sourceMimeType !== 'string' || !IMAGE_MIME_SET.has(sourceMimeType as MungilMusicImageMimeType))
    ) {
      return {
        ok: false,
        code: 'MUSIC_SOURCE_MIME_UNSUPPORTED',
        error: 'Reference image must be PNG, JPEG, or WebP.',
      };
    }
  } else if (sourceMimeType !== undefined) {
    return {
      ok: false,
      code: 'MUSIC_SOURCE_IMAGE_REQUIRED',
      error: 'A reference image MIME type requires reference image data.',
    };
  }

  return {
    ok: true,
    value: {
      prompt,
      model: rawModel as MungilMusicModel,
      mode: rawMode as MungilMusicMode,
      ...(typeof sourceImageBase64 === 'string'
        ? {
            sourceImageBase64,
            sourceMimeType: (sourceMimeType ?? 'image/png') as MungilMusicImageMimeType,
          }
        : {}),
    },
  };
}

const MODE_PREFIX: Readonly<Record<MungilMusicMode, string>> = {
  bgm: 'Compose a seamless loopable game background music track:',
  soundtrack: 'Compose an evocative game soundtrack theme:',
  jingle: 'Compose a concise celebratory game jingle or stinger:',
  ambient: 'Compose a calm atmospheric soundscape and musical bed:',
};

export function buildMungilMusicPrompt(request: NormalizedMungilMusicRequest): string {
  const profile = request.mode === 'ambient' ? 'ambience' : 'music';
  const structured = buildMungilProductionPrompt(profile, {
    title: request.mode + ' game audio',
    purpose: MODE_PREFIX[request.mode],
    brief: request.prompt,
    targetFormat: request.model === 'lyria-3-clip-preview' ? 'Lyria short clip' : 'Lyria full-track mode',
    constraints: [
      'Requested music mode: ' + request.mode + '.',
      'Preserve the supplied style and avoid adding vocals unless requested.',
      'Keep the result suitable for interactive game playback and clear gameplay SFX priority.',
    ],
  });
  if (structured.length <= MUNGIL_MUSIC_MAX_PROMPT_CHARS) return structured;
  const concise = MODE_PREFIX[request.mode] + ' ' + request.prompt;
  return concise.length <= MUNGIL_MUSIC_MAX_PROMPT_CHARS ? concise : request.prompt;
}

export type LyriaMusicContents =
  | string
  | {
      parts: Array<
        | { text: string }
        | { inlineData: { data: string; mimeType: MungilMusicImageMimeType } }
      >;
    };

export function toLyriaMusicContents(request: NormalizedMungilMusicRequest): LyriaMusicContents {
  const prompt = buildMungilMusicPrompt(request);
  if (!request.sourceImageBase64 || !request.sourceMimeType) {
    return prompt;
  }
  return {
    parts: [
      { text: `${prompt} Match the mood, palette, and atmosphere of this reference image.` },
      { inlineData: { data: request.sourceImageBase64, mimeType: request.sourceMimeType } },
    ],
  };
}

export interface LyriaStreamPartLike {
  readonly text?: string;
  readonly inlineData?: {
    readonly data?: string | Uint8Array;
    readonly mimeType?: string;
  };
}

export interface LyriaStreamChunkLike {
  readonly candidates?: ReadonlyArray<{
    readonly content?: {
      readonly parts?: ReadonlyArray<LyriaStreamPartLike>;
    };
  }>;
}

export type LyriaCollectedMusicResult =
  | {
      readonly ok: true;
      readonly audioBytes: Uint8Array;
      readonly mimeType: string;
      readonly lyrics: string;
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly error: string;
    };

export async function collectLyriaStreamResult(
  chunks: AsyncIterable<LyriaStreamChunkLike>,
  maxBytes = MUNGIL_MUSIC_MAX_AUDIO_BYTES
): Promise<LyriaCollectedMusicResult> {
  const safeMaxBytes = Math.max(1024, Math.min(MUNGIL_MUSIC_MAX_AUDIO_BYTES, Math.floor(maxBytes)));
  const audioChunks: Uint8Array[] = [];
  let totalBytes = 0;
  let mimeType = 'audio/mpeg';
  let sawMimeType = false;
  let lyrics = '';

  for await (const chunk of chunks) {
    const parts = chunk.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      if (part.inlineData?.data !== undefined) {
        const rawData = part.inlineData.data;
        let bytes: Uint8Array;
        if (typeof rawData === 'string') {
          if (!rawData.trim()) continue;
          try {
            bytes = decodeBase64ToBytes(rawData.trim());
          } catch {
            return {
              ok: false,
              code: 'GEMINI_MUSIC_INVALID_CHUNK',
              error: 'Lyria returned malformed base64 audio data.',
            };
          }
        } else if (rawData instanceof Uint8Array) {
          bytes = rawData;
        } else {
          continue;
        }
        if (bytes.byteLength > 0) {
          if (totalBytes + bytes.byteLength > safeMaxBytes) {
            return {
              ok: false,
              code: 'GEMINI_MUSIC_TOO_LARGE',
              error: 'Generated music output exceeded the maximum allowed audio size limit.',
            };
          }
          audioChunks.push(bytes);
          totalBytes += bytes.byteLength;
          if (!sawMimeType && typeof part.inlineData.mimeType === 'string' && part.inlineData.mimeType.startsWith('audio/')) {
            mimeType = part.inlineData.mimeType;
            sawMimeType = true;
          }
        }
      }
      if (typeof part.text === 'string' && part.text.length > 0 && lyrics.length < MUNGIL_MUSIC_MAX_LYRICS_CHARS) {
        const remaining = MUNGIL_MUSIC_MAX_LYRICS_CHARS - lyrics.length;
        lyrics += part.text.slice(0, remaining);
      }
    }
  }

  if (totalBytes === 0) {
    return {
      ok: false,
      code: 'GEMINI_EMPTY_MUSIC_OUTPUT',
      error: 'Lyria returned no audio bytes.',
    };
  }

  const audioBytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const partBytes of audioChunks) {
    audioBytes.set(partBytes, offset);
    offset += partBytes.byteLength;
  }

  return {
    ok: true,
    audioBytes,
    mimeType,
    lyrics: lyrics.trim(),
  };
}
