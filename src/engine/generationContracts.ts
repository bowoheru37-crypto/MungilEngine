import { buildEngineGenerationSystemPrompt } from './promptTemplates.ts';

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

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  return Reflect.ownKeys(value).every((key) =>
    typeof key === 'string' && Object.prototype.hasOwnProperty.call(descriptors, key) && 'value' in descriptors[key]!
  );
}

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
      Array.from(input.sourcePrompt).length > ENGINE_GENERATION_LIMITS.maxPromptCodePoints) {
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
          !/<script\b|<foreignObject\b|<!DOCTYPE|<!ENTITY|@import|url\s*\(|\bon\w+\s*=|\b(?:href|src)\s*=/i.test(svg);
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
  try {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes.slice().buffer);
    const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (sha256.toLowerCase() !== artifact.sha256.toLowerCase()) {
      return { ok: false, error: 'GENERATION_ARTIFACT_HASH_MISMATCH' };
    }
    return { ok: true, byteLength: bytes.byteLength, sha256 };
  } catch {
    return { ok: false, error: 'GENERATION_ARTIFACT_HASH_FAILED' };
  }
}

