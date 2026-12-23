import { isAdtsAacBytes, isMidiBytes } from './audio.ts';
import { preflightGltf } from './gltfPreflight.ts';
import { compileMungilSource } from './mungilLang.ts';
import { buildEngineGenerationSystemPrompt } from './promptTemplates.ts';
import { countCodePoints, isStrictOwnDataRecord as isRecord } from './runtime/core.ts';

/**
 * Canonical, provider-neutral request contract for the Mungil generation pipeline.
 * This is a boundary contract only: it does not claim that every output backend exists.
 */
export const ENGINE_GENERATION_SCHEMA_VERSION = '1.0.0' as const;
export const ENGINE_GENERATION_LIMITS = Object.freeze({
  maxPromptCodePoints: 4000,
  maxTargets: 8,
  maxArtifacts: 64,
  maxWarnings: 32,
  maxModules: 5,
  maxPlatforms: 8,
  maxListItems: 32,
  maxSerializedBytes: 64 * 1024,
  maxResponseBytes: 256 * 1024,
  maxArtifactBytes: 32 * 1024 * 1024,
  maxTotalArtifactBytes: 64 * 1024 * 1024,
  maxEntities: 128,
  maxBones: 128,
  maxAnimations: 64,
  maxTextureDimension: 4096,
  maxAudioSeconds: 180,
});

export const ENGINE_GENERATION_TARGETS = [
  'game_blueprint', 'character', 'sprite', 'image', 'glb', 'humanoid_model', 'hud_layout', 'audiovisual',
] as const;
export const ENGINE_GENERATION_MODULES = ['ai', 'mechanics', 'logic', 'process', 'algorithms'] as const;

export type EngineGenerationTarget = typeof ENGINE_GENERATION_TARGETS[number];
export type EngineGenerationModule = typeof ENGINE_GENERATION_MODULES[number];
export type EngineGenerationIntent = 'game' | 'character' | 'hybrid' | 'unknown';
export type EngineGenerationStatus = 'completed' | 'partial' | 'rejected' | 'failed';
export type EngineArtifactFormat = 'json' | 'png' | 'webp' | 'svg' | 'glb' | 'wav' | 'ogg' | 'mpak7' | 'mg';
export type EngineArtifactStatus = 'validated' | 'pending' | 'rejected';

export interface EngineGenerationConstraints {
  platforms: string[];
  dimensions: Array<'2D' | '2.5D' | '3D'>;
  offlineRequired: boolean | null;
  targetFps: number | null;
}

export interface EngineGenerationRequest {
  schemaVersion: typeof ENGINE_GENERATION_SCHEMA_VERSION;
  requestId: string;
  seed: number;
  sourcePrompt: string;
  sourceChecksum: string;
  sourceTruncated: boolean;
  intent: EngineGenerationIntent;
  targets: EngineGenerationTarget[];
  modules: EngineGenerationModule[];
  hints: { genres: string[]; mechanics: string[]; visualStyles: string[] };
  constraints: EngineGenerationConstraints;
}

export interface EngineGenerationArtifact {
  artifactId: string;
  target: EngineGenerationTarget;
  format: EngineArtifactFormat;
  byteLength: number;
  sha256: string;
  status: EngineArtifactStatus;
}

export interface EngineGenerationResponse {
  schemaVersion: typeof ENGINE_GENERATION_SCHEMA_VERSION;
  requestId: string;
  status: EngineGenerationStatus;
  artifacts: EngineGenerationArtifact[];
  missingTargets: EngineGenerationTarget[];
  warnings: string[];
}

export type EngineGenerationResponseValidation =
  | { ok: true; value: EngineGenerationResponse }
  | { ok: false; error: string };

export interface EngineGenerationMessages {
  systemPrompt: string;
  userPayload: string;
}

export type EngineGenerationValidation =
  | { ok: true; value: EngineGenerationRequest }
  | { ok: false; error: string };

export type EngineGenerationMessagesValidation =
  | { ok: true; messages: EngineGenerationMessages }
  | { ok: false; error: string };

const TARGET_SET = new Set<string>(ENGINE_GENERATION_TARGETS);
const MODULE_SET = new Set<string>(ENGINE_GENERATION_MODULES);
const INTENT_SET = new Set<string>(['game', 'character', 'hybrid', 'unknown']);
const DIMENSION_SET = new Set<string>(['2D', '2.5D', '3D']);
const PLATFORM_PATTERN = /^[a-z0-9_-]{1,32}$/;
const REQUEST_ID_PATTERN = /^[a-zA-Z0-9_-]{1,96}$/;

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function uniqueBoundedStrings(value: unknown, maxItems: number, pattern?: RegExp): value is string[] {
  return Array.isArray(value) && value.length <= maxItems &&
    value.every((item) => typeof item === 'string' && item.length > 0 && item.length <= 64 && (!pattern || pattern.test(item))) &&
    new Set(value).size === value.length;
}

/** Validate external/provider data before it reaches a generator or engine subsystem. */
export function validateEngineGenerationRequest(input: unknown): EngineGenerationValidation {
  if (!isRecord(input) || !hasExactKeys(input, [
    'schemaVersion', 'requestId', 'seed', 'sourcePrompt', 'sourceChecksum', 'sourceTruncated', 'intent', 'targets', 'modules', 'hints', 'constraints',
  ])) return { ok: false, error: 'INVALID_GENERATION_REQUEST_SHAPE' };

  if (input.schemaVersion !== ENGINE_GENERATION_SCHEMA_VERSION) return { ok: false, error: 'UNSUPPORTED_GENERATION_SCHEMA' };
  if (typeof input.requestId !== 'string' || !REQUEST_ID_PATTERN.test(input.requestId)) return { ok: false, error: 'INVALID_GENERATION_REQUEST_ID' };
  if (typeof input.seed !== 'number' || !Number.isSafeInteger(input.seed) || input.seed < 0 || input.seed > 0xffffffff) {
    return { ok: false, error: 'INVALID_GENERATION_SEED' };
  }
  if (typeof input.sourcePrompt !== 'string' || input.sourcePrompt.trim().length === 0 ||
      countCodePoints(input.sourcePrompt) > ENGINE_GENERATION_LIMITS.maxPromptCodePoints) {
    return { ok: false, error: 'INVALID_GENERATION_PROMPT' };
  }
  if (typeof input.sourceChecksum !== 'string' || input.sourceChecksum.length < 1 || input.sourceChecksum.length > 64) {
    return { ok: false, error: 'INVALID_GENERATION_PROVENANCE' };
  }
  if (typeof input.sourceTruncated !== 'boolean') return { ok: false, error: 'INVALID_GENERATION_SOURCE_TRUNCATION' };
  if (typeof input.intent !== 'string' || !INTENT_SET.has(input.intent)) return { ok: false, error: 'INVALID_GENERATION_INTENT' };
  const targets = input.targets;
  if (!uniqueBoundedStrings(targets, ENGINE_GENERATION_LIMITS.maxTargets) ||
      targets.length < 1 || !targets.every((target) => TARGET_SET.has(target))) {
    return { ok: false, error: 'INVALID_GENERATION_TARGETS' };
  }
  const modules = input.modules;
  if (!uniqueBoundedStrings(modules, ENGINE_GENERATION_LIMITS.maxModules) ||
      !modules.every((module) => MODULE_SET.has(module))) {
    return { ok: false, error: 'INVALID_GENERATION_MODULES' };
  }
  const hints = input.hints;
  if (!isRecord(hints) || !hasExactKeys(hints, ['genres', 'mechanics', 'visualStyles']) ||
      !uniqueBoundedStrings(hints.genres, ENGINE_GENERATION_LIMITS.maxListItems) ||
      !uniqueBoundedStrings(hints.mechanics, ENGINE_GENERATION_LIMITS.maxListItems) ||
      !uniqueBoundedStrings(hints.visualStyles, ENGINE_GENERATION_LIMITS.maxListItems)) {
    return { ok: false, error: 'INVALID_GENERATION_HINTS' };
  }
  const constraints = input.constraints;
  if (!isRecord(constraints) || !hasExactKeys(constraints, ['platforms', 'dimensions', 'offlineRequired', 'targetFps'])) {
    return { ok: false, error: 'INVALID_GENERATION_CONSTRAINTS' };
  }
  if (!uniqueBoundedStrings(constraints.platforms, ENGINE_GENERATION_LIMITS.maxPlatforms, PLATFORM_PATTERN)) {
    return { ok: false, error: 'INVALID_GENERATION_PLATFORMS' };
  }
  const dimensions = constraints.dimensions;
  if (!Array.isArray(dimensions) || dimensions.length > 3 ||
      !dimensions.every((dimension) => typeof dimension === 'string' && DIMENSION_SET.has(dimension)) ||
      new Set(dimensions).size !== dimensions.length) {
    return { ok: false, error: 'INVALID_GENERATION_DIMENSIONS' };
  }
  if (constraints.offlineRequired !== null && typeof constraints.offlineRequired !== 'boolean') {
    return { ok: false, error: 'INVALID_GENERATION_OFFLINE_CONSTRAINT' };
  }
  const fps = constraints.targetFps;
  if (fps !== null && (typeof fps !== 'number' || !Number.isInteger(fps) || fps < 15 || fps > 240)) {
    return { ok: false, error: 'INVALID_GENERATION_FPS' };
  }

  const value = input as unknown as EngineGenerationRequest;
  let serialized: string;
  try { serialized = JSON.stringify(value); } catch { return { ok: false, error: 'GENERATION_REQUEST_NOT_SERIALIZABLE' }; }
  if (new TextEncoder().encode(serialized).byteLength > ENGINE_GENERATION_LIMITS.maxSerializedBytes) {
    return { ok: false, error: 'GENERATION_REQUEST_TOO_LARGE' };
  }
  return { ok: true, value };
}

function isCompatibleArtifactFormat(target: EngineGenerationTarget, format: EngineArtifactFormat): boolean {
  switch (target) {
    case 'game_blueprint': return format === 'json' || format === 'mg';
    case 'character': return format === 'json';
    case 'sprite':
    case 'image': return format === 'png' || format === 'webp' || format === 'svg';
    case 'glb':
    case 'humanoid_model': return format === 'glb';
    case 'hud_layout': return format === 'json' || format === 'png' || format === 'svg';
    case 'audiovisual': return format === 'wav' || format === 'ogg';
  }
}

/** Validate provider output and bind every artifact to the originating request. */
export function validateEngineGenerationResponse(
  input: unknown,
  requestInput: unknown
): EngineGenerationResponseValidation {
  const requestResult = validateEngineGenerationRequest(requestInput);
  if (!requestResult.ok) return { ok: false, error: 'INVALID_ORIGINATING_GENERATION_REQUEST' };
  const request = requestResult.value;
  if (!isRecord(input) || !hasExactKeys(input, ['schemaVersion', 'requestId', 'status', 'artifacts', 'missingTargets', 'warnings'])) {
    return { ok: false, error: 'INVALID_GENERATION_RESPONSE_SHAPE' };
  }
  if (input.schemaVersion !== ENGINE_GENERATION_SCHEMA_VERSION || input.requestId !== request.requestId) {
    return { ok: false, error: 'GENERATION_RESPONSE_REQUEST_MISMATCH' };
  }
  const statuses = new Set<string>(['completed', 'partial', 'rejected', 'failed']);
  if (typeof input.status !== 'string' || !statuses.has(input.status)) return { ok: false, error: 'INVALID_GENERATION_RESPONSE_STATUS' };
  const artifacts = input.artifacts;
  if (!Array.isArray(artifacts) || artifacts.length > ENGINE_GENERATION_LIMITS.maxArtifacts) {
    return { ok: false, error: 'INVALID_GENERATION_ARTIFACTS' };
  }
  const formats = new Set<string>(['json', 'png', 'webp', 'svg', 'glb', 'wav', 'ogg', 'mpak7', 'mg']);
  const artifactStatuses = new Set<string>(['validated', 'pending', 'rejected']);
  const ids = new Set<string>();
  const completedTargets = new Set<string>();
  let totalBytes = 0;
  for (const artifact of artifacts) {
    if (!isRecord(artifact) || !hasExactKeys(artifact, ['artifactId', 'target', 'format', 'byteLength', 'sha256', 'status'])) {
      return { ok: false, error: 'INVALID_GENERATION_ARTIFACT' };
    }
    if (typeof artifact.artifactId !== 'string' || !REQUEST_ID_PATTERN.test(artifact.artifactId) || ids.has(artifact.artifactId)) {
      return { ok: false, error: 'INVALID_OR_DUPLICATE_ARTIFACT_ID' };
    }
    if (typeof artifact.target !== 'string' || !request.targets.includes(artifact.target as EngineGenerationTarget)) {
      return { ok: false, error: 'UNREQUESTED_GENERATION_TARGET' };
    }
    if (typeof artifact.format !== 'string' || !formats.has(artifact.format) ||
        !isCompatibleArtifactFormat(artifact.target as EngineGenerationTarget, artifact.format as EngineArtifactFormat)) {
      return { ok: false, error: 'INVALID_GENERATION_ARTIFACT_FORMAT' };
    }
    if (typeof artifact.byteLength !== 'number' || !Number.isSafeInteger(artifact.byteLength) ||
        artifact.byteLength < 1 || artifact.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes) {
      return { ok: false, error: 'INVALID_GENERATION_ARTIFACT_SIZE' };
    }
    if (typeof artifact.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(artifact.sha256)) {
      return { ok: false, error: 'INVALID_GENERATION_ARTIFACT_HASH' };
    }
    if (typeof artifact.status !== 'string' || !artifactStatuses.has(artifact.status)) {
      return { ok: false, error: 'INVALID_GENERATION_ARTIFACT_STATUS' };
    }
    ids.add(artifact.artifactId);
    if (artifact.status === 'validated') completedTargets.add(artifact.target);
    totalBytes += artifact.byteLength;
    if (totalBytes > ENGINE_GENERATION_LIMITS.maxTotalArtifactBytes) return { ok: false, error: 'GENERATION_OUTPUT_BUDGET_EXCEEDED' };
  }
  const missingTargets = input.missingTargets;
  if (!uniqueBoundedStrings(missingTargets, ENGINE_GENERATION_LIMITS.maxTargets) ||
      !missingTargets.every((target) => TARGET_SET.has(target) && request.targets.includes(target as EngineGenerationTarget))) {
    return { ok: false, error: 'INVALID_GENERATION_MISSING_TARGETS' };
  }
  if (missingTargets.some((target) => completedTargets.has(target))) return { ok: false, error: 'CONFLICTING_GENERATION_TARGET_STATUS' };
  const warnings = input.warnings;
  if (!Array.isArray(warnings) || warnings.length > ENGINE_GENERATION_LIMITS.maxWarnings ||
      !warnings.every((warning) => typeof warning === 'string' && warning.length <= 256)) {
    return { ok: false, error: 'INVALID_GENERATION_WARNINGS' };
  }
  if (input.status === 'completed' &&
      (missingTargets.length > 0 || !request.targets.every((target) => completedTargets.has(target)))) {
    return { ok: false, error: 'INCOMPLETE_GENERATION_MARKED_COMPLETED' };
  }
  let serialized: string;
  try { serialized = JSON.stringify(input); } catch { return { ok: false, error: 'GENERATION_RESPONSE_NOT_SERIALIZABLE' }; }
  if (new TextEncoder().encode(serialized).byteLength > ENGINE_GENERATION_LIMITS.maxResponseBytes) {
    return { ok: false, error: 'GENERATION_RESPONSE_TOO_LARGE' };
  }
  return { ok: true, value: input as unknown as EngineGenerationResponse };
}

/**
 * Stable policy prompt. User-authored text is deliberately not interpolated here;
 * it is carried separately as JSON data so prompt content cannot rewrite policy.
 */
export function buildEngineSystemPrompt(): string {
  return buildEngineGenerationSystemPrompt();
}

/** Produce a validated, deterministic transport payload for any provider adapter. */
export function buildEngineGenerationMessages(input: unknown): EngineGenerationMessagesValidation {
  const validation = validateEngineGenerationRequest(input);
  if (!validation.ok) return validation;
  return {
    ok: true,
    messages: {
      systemPrompt: buildEngineSystemPrompt(),
      userPayload: JSON.stringify({ contractVersion: ENGINE_GENERATION_SCHEMA_VERSION, request: validation.value }),
    },
  };
}

export type EngineArtifactByteVerification =
  | { ok: true; byteLength: number; sha256: string }
  | { ok: false; error: string };

function hasArtifactSignature(format: EngineArtifactFormat, bytes: Uint8Array): boolean {
  const ascii = (start: number, length: number): string =>
    String.fromCharCode(...bytes.subarray(start, start + length));
  switch (format) {
    case 'json': {
      try {
        JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        return true;
      } catch { return false; }
    }
    case 'png':
      return bytes.length >= 8 && bytes[0] === 0x89 && ascii(1, 3) === 'PNG' &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
    case 'webp':
      return bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP';
    case 'svg': {
      try {
        const svg = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        return /^(?:\uFEFF?\s*)(?:<\?xml[\s\S]*?\?>\s*)?<svg\b/i.test(svg) &&
          // This lightweight gate accepts only self-contained SVG markup. Reject
          // every href/src (including relative URLs) rather than trying to infer
          // whether an untrusted reference can escape the artifact boundary.
          !/<script\b|<foreignObject\b|<iframe\b|<object\b|<embed\b|<!DOCTYPE|<!ENTITY|@import|url\s*\(|javascript:|vbscript:|\bon\w+\s*=|\b(?:href|src)\s*=/i.test(svg);
      } catch { return false; }
    }
    case 'glb': {
      // A GLB header alone is not a valid container. Require a complete first JSON
      // chunk and validate every chunk boundary before accepting the container.
      if (bytes.length < 24 || ascii(0, 4) !== 'glTF') return false;
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.byteLength) return false;
      let offset = 12;
      let chunkIndex = 0;
      let jsonChunkValid = false;
      while (offset < bytes.byteLength) {
        if (bytes.byteLength - offset < 8) return false;
        const chunkLength = view.getUint32(offset, true);
        const chunkType = view.getUint32(offset + 4, true);
        offset += 8;
        if (chunkLength === 0 || chunkLength % 4 !== 0 || chunkLength > bytes.byteLength - offset) return false;
        if (chunkIndex === 0) {
          if (chunkType !== 0x4e4f534a) return false; // JSON must be the first chunk.
          try {
            const json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(offset, offset + chunkLength)));
            if (json === null || typeof json !== 'object' || Array.isArray(json) ||
                !('asset' in json) || json.asset === null || typeof json.asset !== 'object' ||
                !('version' in json.asset) || json.asset.version !== '2.0') return false;
          } catch { return false; }
          jsonChunkValid = true;
        } else if (chunkType === 0x4e4f534a) {
          return false; // GLB must not contain a second JSON chunk.
        }
        offset += chunkLength;
        chunkIndex += 1;
      }
      return offset === bytes.byteLength && chunkIndex >= 1 && jsonChunkValid;
    }
    case 'wav':
      return bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE';
    case 'ogg':
      return bytes.length >= 4 && ascii(0, 4) === 'OggS';
    case 'mg': {
      try {
        const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        return source.trim().length > 0 && !source.includes('\u0000');
      } catch { return false; }
    }
    case 'mpak7':
      return false; // No verified package signature is defined by this contract yet.
  }
}

export type GenerationMaturityLevel =
  | 'template-only'
  | 'adapter-integrated'
  | 'artifact-validated'
  | 'engine-integrated'
  | 'runtime-verified';

export interface GenerationArtifactModalityMetrics {
  format: EngineArtifactFormat;
  width?: number;
  height?: number;
  bitDepth?: number;
  colorType?: number;
  sampleRateHz?: number;
  channels?: number;
  bitsPerSample?: number;
  durationSec?: number;
  meshes?: number;
  nodes?: number;
  materials?: number;
  estimatedTriangles?: number;
  mgInstructionCount?: number;
  jsonKeys?: number;
}

export type EngineArtifactInspectionResult =
  | {
      ok: true;
      byteLength: number;
      sha256: string;
      maturity: GenerationMaturityLevel;
      metrics: GenerationArtifactModalityMetrics;
      warnings: string[];
    }
  | { ok: false; error: string; details?: string };

function inspectPngStructure(bytes: Uint8Array): { ok: true; metrics: GenerationArtifactModalityMetrics } | { ok: false; details: string } {
  if (bytes.length < 33) return { ok: false, details: 'PNG truncated before IHDR chunk.' };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ihdrLen = view.getUint32(8, false);
  const ihdrTag = String.fromCharCode(...bytes.subarray(12, 16));
  if (ihdrTag !== 'IHDR' || ihdrLen !== 13) {
    return { ok: false, details: 'PNG missing valid 13-byte IHDR header.' };
  }
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  const bitDepth = bytes[24]!;
  const colorType = bytes[25]!;
  if (![1, 2, 4, 8, 16].includes(bitDepth) || ![0, 2, 3, 4, 6].includes(colorType)) {
    return { ok: false, details: `PNG header has invalid bitDepth=${bitDepth} or colorType=${colorType}.` };
  }
  if (width === 0 || height === 0 || width > ENGINE_GENERATION_LIMITS.maxTextureDimension || height > ENGINE_GENERATION_LIMITS.maxTextureDimension) {
    return { ok: false, details: `PNG dimensions ${width}x${height} exceed bounds (1..${ENGINE_GENERATION_LIMITS.maxTextureDimension}).` };
  }
  let offset = 8;
  let sawIend = false;
  let chunks = 0;
  while (offset + 12 <= bytes.byteLength && chunks++ < 4096) {
    const chunkLen = view.getUint32(offset, false);
    const chunkType = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (chunkLen > bytes.byteLength - offset - 12) {
      return { ok: false, details: `PNG chunk ${chunkType} overflows file bounds.` };
    }
    offset += 12 + chunkLen;
    if (chunkType === 'IEND') {
      sawIend = true;
      break;
    }
  }
  if (!sawIend) {
    return { ok: false, details: 'PNG missing terminal IEND chunk.' };
  }
  return { ok: true, metrics: { format: 'png', width, height, bitDepth, colorType } };
}

function inspectWebpStructure(bytes: Uint8Array): { ok: true; metrics: GenerationArtifactModalityMetrics } | { ok: false; details: string } {
  if (bytes.length < 30) return { ok: false, details: 'WebP container too small.' };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffPayload = view.getUint32(4, true);
  if (riffPayload + 8 > bytes.byteLength) {
    return { ok: false, details: 'WebP RIFF size exceeds buffer length.' };
  }
  const chunkTag = String.fromCharCode(...bytes.subarray(12, 16));
  let width = 0;
  let height = 0;
  if (chunkTag === 'VP8X') {
    width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
    height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
  } else if (chunkTag === 'VP8L') {
    const bits = view.getUint32(21, true);
    width = (bits & 0x3fff) + 1;
    height = ((bits >> 14) & 0x3fff) + 1;
  } else if (chunkTag === 'VP8 ') {
    width = view.getUint16(26, true) & 0x3fff;
    height = view.getUint16(28, true) & 0x3fff;
  } else {
    return { ok: false, details: `Unsupported WebP chunk ${chunkTag}.` };
  }
  if (width === 0 || height === 0 || width > ENGINE_GENERATION_LIMITS.maxTextureDimension || height > ENGINE_GENERATION_LIMITS.maxTextureDimension) {
    return { ok: false, details: `WebP dimensions ${width}x${height} out of bounds.` };
  }
  return { ok: true, metrics: { format: 'webp', width, height } };
}

function inspectWavStructure(bytes: Uint8Array): { ok: true; metrics: GenerationArtifactModalityMetrics } | { ok: false; details: string } {
  if (bytes.length < 44) return { ok: false, details: 'WAV file truncated before fmt/data chunks.' };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let audioFormat = 0;
  let channels = 0;
  let sampleRateHz = 0;
  let bitsPerSample = 0;
  let byteRate = 0;
  let dataBytes = 0;
  let chunks = 0;
  while (offset + 8 <= bytes.byteLength && chunks++ < 256) {
    const id = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    if (size > bytes.byteLength - dataStart) {
      return { ok: false, details: `WAV chunk "${id}" overflows file bounds.` };
    }
    if (id === 'fmt ' && size >= 16) {
      audioFormat = view.getUint16(dataStart, true);
      channels = view.getUint16(dataStart + 2, true);
      sampleRateHz = view.getUint32(dataStart + 4, true);
      byteRate = view.getUint32(dataStart + 8, true);
      bitsPerSample = view.getUint16(dataStart + 14, true);
    } else if (id === 'data') {
      dataBytes += size;
    }
    offset = dataStart + size + (size % 2);
  }
  if (
    (audioFormat !== 1 && audioFormat !== 3 && audioFormat !== 65534)
    || channels < 1 || channels > 8
    || sampleRateHz < 8000 || sampleRateHz > 192000
    || ![8, 16, 24, 32].includes(bitsPerSample)
    || dataBytes < 1
  ) {
    return { ok: false, details: 'WAV missing valid fmt parameters or audio data payload.' };
  }
  const durationSec = byteRate > 0 ? Number((dataBytes / byteRate).toFixed(3)) : Number((dataBytes / (sampleRateHz * channels * (bitsPerSample / 8))).toFixed(3));
  if (!Number.isFinite(durationSec) || durationSec > ENGINE_GENERATION_LIMITS.maxAudioSeconds) {
    return { ok: false, details: `WAV duration ${durationSec}s exceeds ${ENGINE_GENERATION_LIMITS.maxAudioSeconds}s cap.` };
  }
  return { ok: true, metrics: { format: 'wav', channels, sampleRateHz, bitsPerSample, durationSec } };
}

/**
 * Synchronous structural decoder verification for generated binary/text artifacts
 * (PNG/WebP/SVG/WAV/OGG/GLB/.mg/JSON) without requiring WebCrypto hashing.
 */
export function inspectGenerationArtifactStructureSync(
  format: EngineArtifactFormat,
  bytes: Uint8Array,
  sha256 = '',
): EngineArtifactInspectionResult {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes) {
    return { ok: false, error: 'INVALID_GENERATION_ARTIFACT_BYTES', details: 'Artifact bytes empty or exceed size limit.' };
  }
  if (!hasArtifactSignature(format, bytes)) {
    return { ok: false, error: 'GENERATION_ARTIFACT_SIGNATURE_MISMATCH', details: `Bytes failed ${format} container signature.` };
  }
  const warnings: string[] = [];

  switch (format) {
    case 'png': {
      const parsed = inspectPngStructure(bytes);
      if (!parsed.ok) return { ok: false, error: 'GENERATION_ARTIFACT_DECODE_FAILED', details: parsed.details };
      return { ok: true, byteLength: bytes.byteLength, sha256, maturity: 'artifact-validated', metrics: parsed.metrics, warnings };
    }
    case 'webp': {
      const parsed = inspectWebpStructure(bytes);
      if (!parsed.ok) return { ok: false, error: 'GENERATION_ARTIFACT_DECODE_FAILED', details: parsed.details };
      return { ok: true, byteLength: bytes.byteLength, sha256, maturity: 'artifact-validated', metrics: parsed.metrics, warnings };
    }
    case 'svg': {
      const svg = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!/<\/svg>\s*$/i.test(svg)) {
        return { ok: false, error: 'GENERATION_ARTIFACT_DECODE_FAILED', details: 'SVG missing closing </svg> tag.' };
      }
      const vbMatch = svg.match(/\bviewBox\s*=\s*["']\s*[-.\d]+\s+[-.\d]+\s+([\d.]+)\s+([\d.]+)/i);
      const parsedW = vbMatch ? Math.round(Number(vbMatch[1])) : undefined;
      const parsedH = vbMatch ? Math.round(Number(vbMatch[2])) : undefined;
      const width = parsedW !== undefined && Number.isFinite(parsedW) && parsedW > 0 ? parsedW : undefined;
      const height = parsedH !== undefined && Number.isFinite(parsedH) && parsedH > 0 ? parsedH : undefined;
      return {
        ok: true,
        byteLength: bytes.byteLength,
        sha256,
        maturity: 'artifact-validated',
        metrics: { format: 'svg', ...(width ? { width } : {}), ...(height ? { height } : {}) },
        warnings,
      };
    }
    case 'wav': {
      const parsed = inspectWavStructure(bytes);
      if (!parsed.ok) return { ok: false, error: 'GENERATION_ARTIFACT_DECODE_FAILED', details: parsed.details };
      return { ok: true, byteLength: bytes.byteLength, sha256, maturity: 'artifact-validated', metrics: parsed.metrics, warnings };
    }
    case 'ogg': {
      if (bytes.length < 28 || bytes[4] !== 0) {
        return { ok: false, error: 'GENERATION_ARTIFACT_DECODE_FAILED', details: 'Invalid Ogg stream structure version.' };
      }
      if ((bytes[5]! & 0x02) === 0) {
        warnings.push('OGG_FIRST_PAGE_NO_BOS_FLAG');
      }
      return { ok: true, byteLength: bytes.byteLength, sha256, maturity: 'artifact-validated', metrics: { format: 'ogg' }, warnings };
    }
    case 'glb': {
      const preflight = preflightGltf(bytes, { requireEmbeddedResources: false });
      if (!preflight.ok) {
        const firstErr = preflight.issues.find((i) => i.severity === 'error');
        return {
          ok: false,
          error: 'GENERATION_ARTIFACT_DECODE_FAILED',
          details: firstErr ? `${firstErr.code}: ${firstErr.message}` : 'GLB preflight validation failed.',
        };
      }
      return {
        ok: true,
        byteLength: bytes.byteLength,
        sha256,
        maturity: 'engine-integrated',
        metrics: {
          format: 'glb',
          meshes: preflight.stats.meshes,
          nodes: preflight.stats.nodes,
          materials: preflight.stats.materials,
          estimatedTriangles: preflight.stats.estimatedTriangles,
        },
        warnings: preflight.issues.filter((i) => i.severity === 'warning').map((i) => i.code),
      };
    }
    case 'mg': {
      const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const compiled = compileMungilSource(source);
      if (!compiled.ok) {
        const firstErr = compiled.diagnostics.find((d) => d.severity === 'error');
        return {
          ok: false,
          error: 'GENERATION_ARTIFACT_COMPILE_FAILED',
          details: firstErr?.message ?? 'Mungil compilation failed.',
        };
      }
      return {
        ok: true,
        byteLength: bytes.byteLength,
        sha256,
        maturity: 'engine-integrated',
        metrics: {
          format: 'mg',
          mgInstructionCount: compiled.assembly?.instructions.length ?? 0,
        },
        warnings,
      };
    }
    case 'json': {
      const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
      const jsonKeys = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? Object.keys(parsed).length
        : Array.isArray(parsed) ? parsed.length : 0;
      return {
        ok: true,
        byteLength: bytes.byteLength,
        sha256,
        maturity: 'artifact-validated',
        metrics: { format: 'json', jsonKeys },
        warnings,
      };
    }
    default:
      return { ok: false, error: 'GENERATION_ARTIFACT_DECODE_FAILED', details: `Unsupported format ${format}` };
  }
}

/**
 * Deeper post-hash structural decoder verification for generated binary/text artifacts.
 * Upgrades validation from header-only magic bytes to container/mesh/audio/compiler verification.
 */
/** Compute lowercase hex SHA-256 digest of binary/text bytes using WebCrypto. */
export async function computeBytesSha256Hex(bytes: Uint8Array): Promise<string | null> {
  if (!(bytes instanceof Uint8Array) || !globalThis.crypto?.subtle) return null;
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/** Parse actual SOF frame dimensions from JPEG bytes. */
export function inspectJpegDimensions(
  bytes: Uint8Array,
): { ok: true; width: number; height: number } | { ok: false; details: string } {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12) {
    return { ok: false, details: 'JPEG buffer truncated before SOI/SOF markers.' };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return { ok: false, details: 'JPEG missing SOI (FF D8) signature.' };
  }
  let offset = 2;
  let segments = 0;
  while (offset + 4 <= bytes.byteLength && segments++ < 2048) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.byteLength && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.byteLength) break;
    const marker = bytes[offset]!;
    offset += 1;
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (offset + 2 > bytes.byteLength) {
      return { ok: false, details: 'JPEG segment truncated before length.' };
    }
    const segLen = (bytes[offset]! << 8) | bytes[offset + 1]!;
    if (segLen < 2 || offset + segLen > bytes.byteLength) {
      return { ok: false, details: 'JPEG segment length overflows buffer.' };
    }
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      if (segLen < 7) return { ok: false, details: 'JPEG SOF segment truncated.' };
      const height = (bytes[offset + 3]! << 8) | bytes[offset + 4]!;
      const width = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
      if (
        width < 1 ||
        height < 1 ||
        width > ENGINE_GENERATION_LIMITS.maxTextureDimension * 2 ||
        height > ENGINE_GENERATION_LIMITS.maxTextureDimension * 2
      ) {
        return { ok: false, details: `JPEG dimensions ${width}x${height} out of bounds.` };
      }
      return { ok: true, width, height };
    }
    offset += segLen;
  }
  return { ok: false, details: 'JPEG missing SOF frame dimensions.' };
}

/** Validate synthesized or upstream audio container bytes against declared MIME type. */
export function inspectAudioContainerBytes(
  mimeType: string,
  bytes: Uint8Array,
): { ok: true; format: 'wav' | 'ogg' | 'mp3' | 'mp4' | 'aac' | 'webm' | 'midi' | 'flac'; byteLength: number } | { ok: false; details: string } {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12 || bytes.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes) {
    return { ok: false, details: 'Audio buffer empty or out of bounds.' };
  }
  const cleanMime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  const ascii = (start: number, length: number): string =>
    String.fromCharCode(...bytes.subarray(start, start + length));

  if (cleanMime === 'audio/wav' || cleanMime === 'audio/wave' || cleanMime === 'audio/x-wav') {
    const inspected = inspectGenerationArtifactStructureSync('wav', bytes);
    return inspected.ok
      ? { ok: true, format: 'wav', byteLength: inspected.byteLength }
      : { ok: false, details: inspected.details ?? 'Invalid WAV container.' };
  }
  if (cleanMime === 'audio/ogg') {
    const inspected = inspectGenerationArtifactStructureSync('ogg', bytes);
    return inspected.ok
      ? { ok: true, format: 'ogg', byteLength: inspected.byteLength }
      : { ok: false, details: inspected.details ?? 'Invalid Ogg container.' };
  }
  if (cleanMime === 'audio/mpeg' || cleanMime === 'audio/mp3') {
    const hasId3 = ascii(0, 3) === 'ID3';
    const hasMpegSync = bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0;
    if (!hasId3 && !hasMpegSync) {
      return { ok: false, details: 'MP3 bytes missing ID3 tag or MPEG frame sync.' };
    }
    return { ok: true, format: 'mp3', byteLength: bytes.byteLength };
  }
  if (cleanMime === 'audio/mp4' || cleanMime === 'audio/aac') {
    const isFtyp = ascii(4, 4) === 'ftyp';
    const isAdts = isAdtsAacBytes(bytes);
    if (!isFtyp && !isAdts) {
      return { ok: false, details: 'AAC/MP4 bytes missing ftyp box or ADTS sync.' };
    }
    return { ok: true, format: isAdts && cleanMime === 'audio/aac' ? 'aac' : 'mp4', byteLength: bytes.byteLength };
  }
  if (cleanMime === 'audio/webm') {
    if (bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3) {
      return { ok: false, details: 'WebM audio bytes missing EBML header.' };
    }
    return { ok: true, format: 'webm', byteLength: bytes.byteLength };
  }
  if (cleanMime === 'audio/midi' || cleanMime === 'audio/x-midi') {
    if (!isMidiBytes(bytes)) {
      return { ok: false, details: 'MIDI bytes missing valid MThd header.' };
    }
    return { ok: true, format: 'midi', byteLength: bytes.byteLength };
  }
  if (cleanMime === 'audio/flac') {
    if (bytes.byteLength < 42 || ascii(0, 4) !== 'fLaC') {
      return { ok: false, details: 'FLAC bytes missing valid fLaC header.' };
    }
    return { ok: true, format: 'flac', byteLength: bytes.byteLength };
  }
  return { ok: false, details: `Unsupported audio MIME type ${cleanMime || 'unknown'}.` };
}

/** Validate MP4/WebM video container signatures and byte bounds. */
export function inspectVideoContainerBytes(
  mimeType: string,
  bytes: Uint8Array,
): { ok: true; format: 'mp4' | 'webm'; byteLength: number } | { ok: false; details: string } {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12 || bytes.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes) {
    return { ok: false, details: 'Video buffer empty or out of bounds.' };
  }
  const cleanMime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  const ascii = (start: number, length: number): string =>
    String.fromCharCode(...bytes.subarray(start, start + length));

  if (cleanMime === 'video/mp4') {
    if (ascii(4, 4) !== 'ftyp') {
      return { ok: false, details: 'MP4 video bytes missing ISO-BMFF ftyp box.' };
    }
    return { ok: true, format: 'mp4', byteLength: bytes.byteLength };
  }
  if (cleanMime === 'video/webm') {
    if (bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3) {
      return { ok: false, details: 'WebM video bytes missing EBML header.' };
    }
    return { ok: true, format: 'webm', byteLength: bytes.byteLength };
  }
  return { ok: false, details: `Unsupported video MIME type ${cleanMime || 'unknown'}.` };
}

export async function verifyAndInspectGenerationArtifact(
  artifact: EngineGenerationArtifact,
  bytes: Uint8Array,
): Promise<EngineArtifactInspectionResult> {
  const base = await verifyEngineGenerationArtifactBytes(artifact, bytes);
  if (!base.ok) return base;
  return inspectGenerationArtifactStructureSync(artifact.format, bytes, base.sha256);
}

/**
 * Verify provider-declared artifact metadata against the bytes actually retrieved.
 * This is an integrity/signature gate, not a substitute for full image/audio/GLB
 * decoding, semantic validation, malware scanning or engine import validation.
 */
export async function verifyEngineGenerationArtifactBytes(
  artifact: EngineGenerationArtifact,
  bytes: Uint8Array,
): Promise<EngineArtifactByteVerification> {
  if (!artifact || typeof artifact !== 'object' ||
      typeof artifact.artifactId !== 'string' || artifact.artifactId.length < 1 || artifact.artifactId.length > 128 ||
      !ENGINE_GENERATION_TARGETS.includes(artifact.target) ||
      !['json', 'png', 'webp', 'svg', 'glb', 'wav', 'ogg', 'mpak7', 'mg'].includes(artifact.format) ||
      !Number.isSafeInteger(artifact.byteLength) || artifact.byteLength < 1 ||
      artifact.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes ||
      typeof artifact.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(artifact.sha256) ||
      !['validated', 'pending', 'rejected'].includes(artifact.status)) {
    return { ok: false, error: 'INVALID_GENERATION_ARTIFACT_DESCRIPTOR' };
  }
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 ||
      bytes.byteLength > ENGINE_GENERATION_LIMITS.maxArtifactBytes) {
    return { ok: false, error: 'INVALID_GENERATION_ARTIFACT_BYTES' };
  }
  if (bytes.byteLength !== artifact.byteLength) {
    return { ok: false, error: 'GENERATION_ARTIFACT_BYTE_LENGTH_MISMATCH' };
  }
  if (!hasArtifactSignature(artifact.format, bytes)) {
    return { ok: false, error: 'GENERATION_ARTIFACT_SIGNATURE_MISMATCH' };
  }
  if (!globalThis.crypto?.subtle) {
    return { ok: false, error: 'GENERATION_ARTIFACT_CRYPTO_UNAVAILABLE' };
  }
  const sha256 = await computeBytesSha256Hex(bytes);
  if (!sha256) {
    return { ok: false, error: 'GENERATION_ARTIFACT_HASH_FAILED' };
  }
  if (sha256.toLowerCase() !== artifact.sha256.toLowerCase()) {
    return { ok: false, error: 'GENERATION_ARTIFACT_HASH_MISMATCH' };
  }
  return { ok: true, byteLength: bytes.byteLength, sha256 };
}


