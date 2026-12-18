/**
 * Mungil Engine V7 — Typed Function Signatures & Deterministic IR/MGC1 Bundle Serialization.
 *
 * Builds directly on canonical owners (`mungilLang.ts`, `mungilCompact.ts`, `bytecode.ts`):
 * - Extracts typed function signatures & capability manifests from `TypedIrProgram`.
 * - Serializes a versioned, checksum-verified JSON + optional MGC1 compact binary bundle.
 * - Deserializes fail-closed with prototype-pollution rejection, FNV-1a checksum verification,
 *   `verifyTypedIr` re-validation, and MGC1 binary parity checks.
 * - Provides a 1-call differential round-trip verifier (`verifyTypedBundleRoundTrip`).
 */

import { computeChecksum } from './bytecode.ts';
import {
  decodeCompactProgramMGC1,
  encodeCompactProgramMGC1,
  measureMgc1Size,
  type Mgc1SizeReport,
} from './mungilCompact.ts';
import {
  MUNGIL_LANG_VERSION,
  MUNGIL_SEMANTICS_V1,
  compileMungilSource,
  evaluateTypedIr,
  verifyTypedIr,
  type MungilCapability,
  type MungilCompileOptions,
  type MungilCompileResult,
  type MungilIrExecutionResult,
  type MungilType,
  type TypedIrFunction,
  type TypedIrProgram,
} from './mungilLang.ts';

export const MUNGIL_TYPED_BUNDLE_VERSION = '1.0.0' as const;
export const MAX_TYPED_BUNDLE_JSON_BYTES = 512 * 1024;
const MAX_JSON_DEPTH = 32;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface TypedFunctionParamSignature {
  readonly name: string;
  readonly reg: number;
  readonly type: Exclude<MungilType, 'void'>;
}

export interface TypedFunctionSignature {
  readonly name: string;
  readonly params: readonly TypedFunctionParamSignature[];
  readonly returnType: MungilType;
  readonly tempCount: number;
  readonly instructionCount: number;
  readonly isEntry: boolean;
  readonly signatureText: string;
}

export interface SerializedTypedProgramBundle {
  readonly bundleVersion: typeof MUNGIL_TYPED_BUNDLE_VERSION;
  readonly langVersion: string;
  readonly semanticsId: string;
  readonly moduleName: string;
  readonly capabilitiesUsed: readonly MungilCapability[];
  readonly functions: readonly TypedFunctionSignature[];
  readonly ir: TypedIrProgram;
  readonly mgc1Base64: string | null;
  readonly sizeReport: Mgc1SizeReport | null;
  readonly checksum: string;
}

export type SerializeTypedBundleResult =
  | { readonly ok: true; readonly bundle: SerializedTypedProgramBundle; readonly json: string }
  | { readonly ok: false; readonly error: string };

export type DeserializeTypedBundleResult =
  | {
      readonly ok: true;
      readonly bundle: SerializedTypedProgramBundle;
      readonly mgc1Instructions: Uint32Array | null;
    }
  | { readonly ok: false; readonly error: string; readonly details?: readonly string[] };

export interface TypedBundleRoundTripReport {
  readonly ok: boolean;
  readonly reason: string;
  readonly functionCount: number;
  readonly bundleBytes: number;
  readonly checksum: string | null;
  readonly mgc1Verified: boolean;
  readonly sizeReport: Mgc1SizeReport | null;
  readonly originalExec: MungilIrExecutionResult | null;
  readonly restoredExec: MungilIrExecutionResult | null;
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function encodeBytesBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_ALPHABET[(triple >>> 18) & 0x3f];
    out += BASE64_ALPHABET[(triple >>> 12) & 0x3f];
    out += i + 1 < bytes.length ? BASE64_ALPHABET[(triple >>> 6) & 0x3f] : '=';
    out += i + 2 < bytes.length ? BASE64_ALPHABET[triple & 0x3f] : '=';
  }
  return out;
}

export function decodeBytesBase64(input: string): Uint8Array | null {
  const clean = input.replace(/\s+/g, '');
  if (clean.length === 0 || clean.length % 4 !== 0) return null;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) return null;
  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;
  const outLen = (clean.length / 4) * 3 - padding;
  const out = new Uint8Array(outLen);
  let cursor = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_ALPHABET.indexOf(clean[i]!);
    const c1 = BASE64_ALPHABET.indexOf(clean[i + 1]!);
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_ALPHABET.indexOf(clean[i + 2]!);
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_ALPHABET.indexOf(clean[i + 3]!);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return null;
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (cursor < outLen) out[cursor++] = (triple >>> 16) & 0xff;
    if (cursor < outLen) out[cursor++] = (triple >>> 8) & 0xff;
    if (cursor < outLen) out[cursor++] = triple & 0xff;
  }
  return out;
}

function hasForbiddenKeysOrExcessDepth(value: unknown, depth = 0): string | null {
  if (depth > MAX_JSON_DEPTH) return 'TYPED_BUNDLE_DEPTH_EXCEEDED';
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const err = hasForbiddenKeysOrExcessDepth(value[i], depth + 1);
      if (err) return err;
    }
    return null;
  }
  if (typeof value === 'object' && value !== null) {
    const keys = Object.keys(value as Record<string, unknown>);
    for (const key of keys) {
      if (FORBIDDEN_KEYS.has(key)) return `TYPED_BUNDLE_FORBIDDEN_KEY:${key}`;
      const err = hasForbiddenKeysOrExcessDepth((value as Record<string, unknown>)[key], depth + 1);
      if (err) return err;
    }
  }
  return null;
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalStringify(obj[key])}`).join(',')}}`;
}

export function formatTypedFunctionSignature(fn: Pick<TypedIrFunction, 'name' | 'params' | 'returnType'>): string {
  const paramList = fn.params.map((p) => `${p.name}: ${p.type}`).join(', ');
  return `fn ${fn.name}(${paramList}) -> ${fn.returnType}`;
}

export function extractTypedFunctionSignatures(ir: TypedIrProgram): TypedFunctionSignature[] {
  return ir.functions.map((fn) => ({
    name: fn.name,
    params: fn.params.map((p) => ({ name: p.name, reg: p.reg, type: p.type })),
    returnType: fn.returnType,
    tempCount: fn.tempCount,
    instructionCount: fn.instrs.length,
    isEntry: fn.name === 'main',
    signatureText: formatTypedFunctionSignature(fn),
  }));
}

function computeTypedBundleChecksum(
  payload: Omit<SerializedTypedProgramBundle, 'checksum'>
): string {
  return computeChecksum(canonicalStringify(payload));
}

/**
 * Serializes a compiled Mungil program (Typed IR + typed function signatures + optional MGC1 binary)
 * into a deterministic, checksum-protected JSON bundle.
 */
export function serializeTypedProgramBundle(
  compileResult: MungilCompileResult,
  options: { includeMgc1?: boolean } = {}
): SerializeTypedBundleResult {
  if (!compileResult.ok || !compileResult.ir) {
    return { ok: false, error: 'TYPED_BUNDLE_REQUIRES_VALID_COMPILE_RESULT' };
  }
  const verify = verifyTypedIr(compileResult.ir);
  if (!verify.valid) {
    return { ok: false, error: `TYPED_BUNDLE_IR_INVALID: ${verify.errors.join('; ')}` };
  }

  let mgc1Base64: string | null = null;
  let sizeReport: Mgc1SizeReport | null = null;
  if (options.includeMgc1 !== false && compileResult.assembly) {
    try {
      const mgc1Bytes = encodeCompactProgramMGC1(compileResult.assembly.instructions);
      mgc1Base64 = encodeBytesBase64(mgc1Bytes);
      sizeReport = measureMgc1Size(compileResult.assembly.instructions);
    } catch {
      mgc1Base64 = null;
      sizeReport = null;
    }
  }

  const unsignedBundle: Omit<SerializedTypedProgramBundle, 'checksum'> = {
    bundleVersion: MUNGIL_TYPED_BUNDLE_VERSION,
    langVersion: MUNGIL_LANG_VERSION,
    semanticsId: MUNGIL_SEMANTICS_V1.id,
    moduleName: compileResult.ir.moduleName,
    capabilitiesUsed: [...compileResult.ir.capabilitiesUsed],
    functions: extractTypedFunctionSignatures(compileResult.ir),
    ir: compileResult.ir,
    mgc1Base64,
    sizeReport,
  };

  const checksum = computeTypedBundleChecksum(unsignedBundle);
  const bundle: SerializedTypedProgramBundle = {
    ...unsignedBundle,
    checksum,
  };
  const json = JSON.stringify(bundle, null, 2);
  if (new TextEncoder().encode(json).byteLength > MAX_TYPED_BUNDLE_JSON_BYTES) {
    return { ok: false, error: 'TYPED_BUNDLE_EXCEEDS_SIZE_BUDGET' };
  }
  return { ok: true, bundle, json };
}

/**
 * Deserializes and strictly verifies a serialized Mungil Typed Program Bundle.
 * Rejects prototype-pollution keys, checksum tampering, semantics mismatches, invalid Typed IR,
 * signature/IR drift, or corrupted MGC1 payloads.
 */
export function deserializeTypedProgramBundle(
  raw: string | unknown,
  options: { allowedCapabilities?: readonly MungilCapability[]; requireMain?: boolean } = {}
): DeserializeTypedBundleResult {
  let parsed: unknown;
  if (typeof raw === 'string') {
    const byteLength = new TextEncoder().encode(raw).byteLength;
    if (byteLength === 0 || byteLength > MAX_TYPED_BUNDLE_JSON_BYTES) {
      return { ok: false, error: 'TYPED_BUNDLE_INVALID_SIZE' };
    }
    if (/"(?:__proto__|constructor|prototype)"\s*:/.test(raw)) {
      return { ok: false, error: 'TYPED_BUNDLE_FORBIDDEN_KEY_IN_JSON' };
    }
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'TYPED_BUNDLE_JSON_PARSE_FAILED' };
    }
  } else {
    parsed = raw;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: 'TYPED_BUNDLE_NOT_AN_OBJECT' };
  }

  const safetyErr = hasForbiddenKeysOrExcessDepth(parsed);
  if (safetyErr) return { ok: false, error: safetyErr };

  const obj = parsed as Record<string, unknown>;
  if (obj.bundleVersion !== MUNGIL_TYPED_BUNDLE_VERSION) {
    return { ok: false, error: `TYPED_BUNDLE_UNSUPPORTED_VERSION:${String(obj.bundleVersion)}` };
  }
  if (obj.semanticsId !== MUNGIL_SEMANTICS_V1.id) {
    return { ok: false, error: `TYPED_BUNDLE_SEMANTICS_MISMATCH:${String(obj.semanticsId)}` };
  }
  if (typeof obj.checksum !== 'string' || !/^[0-9a-f]{8}$/.test(obj.checksum)) {
    return { ok: false, error: 'TYPED_BUNDLE_INVALID_CHECKSUM_FORMAT' };
  }

  const candidate = parsed as SerializedTypedProgramBundle;
  const { checksum, ...unsigned } = candidate;
  const expectedChecksum = computeTypedBundleChecksum(unsigned);
  if (checksum !== expectedChecksum) {
    return { ok: false, error: 'TYPED_BUNDLE_CHECKSUM_MISMATCH' };
  }

  if (!candidate.ir || typeof candidate.ir !== 'object') {
    return { ok: false, error: 'TYPED_BUNDLE_MISSING_IR' };
  }

  const verifiedIr = verifyTypedIr(candidate.ir, {
    allowedCapabilities: options.allowedCapabilities,
    requireMain: options.requireMain,
  });
  if (!verifiedIr.valid) {
    return {
      ok: false,
      error: 'TYPED_BUNDLE_IR_VERIFICATION_FAILED',
      details: verifiedIr.errors,
    };
  }

  // Verify serialized function signatures match IR functions exactly
  const derivedSignatures = extractTypedFunctionSignatures(candidate.ir);
  if (canonicalStringify(candidate.functions) !== canonicalStringify(derivedSignatures)) {
    return { ok: false, error: 'TYPED_BUNDLE_FUNCTION_SIGNATURE_MISMATCH' };
  }

  let mgc1Instructions: Uint32Array | null = null;
  if (candidate.mgc1Base64 !== null) {
    if (typeof candidate.mgc1Base64 !== 'string') {
      return { ok: false, error: 'TYPED_BUNDLE_INVALID_MGC1_FIELD' };
    }
    const decodedBytes = decodeBytesBase64(candidate.mgc1Base64);
    if (!decodedBytes) {
      return { ok: false, error: 'TYPED_BUNDLE_MGC1_BASE64_INVALID' };
    }
    const mgc1 = decodeCompactProgramMGC1(decodedBytes);
    if (!mgc1.ok) {
      return { ok: false, error: `TYPED_BUNDLE_MGC1_DECODE_FAILED:${mgc1.reason}` };
    }
    mgc1Instructions = mgc1.instructions;
  }

  return { ok: true, bundle: candidate, mgc1Instructions };
}

/**
 * Full end-to-end differential round-trip check:
 * source -> compileMungilSource -> serializeTypedProgramBundle -> deserializeTypedProgramBundle
 * -> compare evaluateTypedIr outputs bit-for-bit.
 */
export function verifyTypedBundleRoundTrip(
  source: string,
  options: MungilCompileOptions & { maxSteps?: number } = {}
): TypedBundleRoundTripReport {
  const compiled = compileMungilSource(source, options);
  if (!compiled.ok || !compiled.ir) {
    const firstErr = compiled.diagnostics.find((d) => d.severity === 'error');
    return {
      ok: false,
      reason: firstErr ? `${firstErr.code}: ${firstErr.message}` : 'Compile failed',
      functionCount: 0,
      bundleBytes: 0,
      checksum: null,
      mgc1Verified: false,
      sizeReport: null,
      originalExec: null,
      restoredExec: null,
    };
  }

  const serialized = serializeTypedProgramBundle(compiled, { includeMgc1: true });
  if (!serialized.ok) {
    return {
      ok: false,
      reason: serialized.error,
      functionCount: compiled.ir.functions.length,
      bundleBytes: 0,
      checksum: null,
      mgc1Verified: false,
      sizeReport: null,
      originalExec: null,
      restoredExec: null,
    };
  }

  const deserialized = deserializeTypedProgramBundle(serialized.json, {
    allowedCapabilities: options.allowedCapabilities,
    requireMain: options.requireMain,
  });
  if (!deserialized.ok) {
    return {
      ok: false,
      reason: deserialized.error,
      functionCount: serialized.bundle.functions.length,
      bundleBytes: new TextEncoder().encode(serialized.json).byteLength,
      checksum: serialized.bundle.checksum,
      mgc1Verified: false,
      sizeReport: serialized.bundle.sizeReport,
      originalExec: null,
      restoredExec: null,
    };
  }

  const evalOpts = {
    maxSteps: options.maxSteps ?? 512,
    allowedCapabilities: options.allowedCapabilities,
  };
  const originalExec = evaluateTypedIr(compiled.ir, evalOpts);
  const restoredExec = evaluateTypedIr(deserialized.bundle.ir, evalOpts);

  const execMatches =
    originalExec.halted === restoredExec.halted &&
    originalExec.trap === restoredExec.trap &&
    originalExec.steps === restoredExec.steps &&
    originalExec.returnValue === restoredExec.returnValue &&
    originalExec.yawDeg === restoredExec.yawDeg &&
    JSON.stringify(originalExec.memoryNonZero) === JSON.stringify(restoredExec.memoryNonZero) &&
    JSON.stringify(originalExec.spawned3d) === JSON.stringify(restoredExec.spawned3d) &&
    JSON.stringify(originalExec.log) === JSON.stringify(restoredExec.log);

  const mgc1Matches =
    !compiled.assembly ||
    (deserialized.mgc1Instructions !== null &&
      deserialized.mgc1Instructions.length === compiled.assembly.instructions.length &&
      deserialized.mgc1Instructions.every((w, i) => w === compiled.assembly!.instructions[i]));

  return {
    ok: execMatches && mgc1Matches,
    reason: !execMatches
      ? 'IR_EXECUTION_PARITY_MISMATCH'
      : !mgc1Matches
        ? 'MGC1_INSTRUCTION_PARITY_MISMATCH'
        : 'VERIFIED_ROUND_TRIP_OK',
    functionCount: deserialized.bundle.functions.length,
    bundleBytes: new TextEncoder().encode(serialized.json).byteLength,
    checksum: deserialized.bundle.checksum,
    mgc1Verified: Boolean(deserialized.mgc1Instructions && mgc1Matches),
    sizeReport: deserialized.bundle.sizeReport,
    originalExec,
    restoredExec,
  };
}
