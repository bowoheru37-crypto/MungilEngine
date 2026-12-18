import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';
import { isPlainRecord, stripUnsafeKeysDeep } from './runtime/core.ts';
import {
  listConfiguredUserProviders,
  USER_PROVIDER_KEY_FIELDS,
  VALID_PREFERRED_IMAGE_PROVIDERS,
  VALID_PREFERRED_TEXT_PROVIDERS,
  type PreferredImageProvider,
  type PreferredTextProvider,
  type UserProviderKeyField,
  type UserProviderKeysMap,
} from './userProviderKeys.ts';

/**
 * Server-side authenticated encryption, strict validation, rotation, and
 * metadata-only projection for Firebase-owned Personal Provider Vaults.
 *
 * Security invariants:
 * - AES-256-GCM with fresh random 96-bit (12-byte) IV per encryption.
 * - 128-bit (16-byte) authentication tag.
 * - Canonical AAD binds schemaVersion, ownerId (verified Firebase UID), docId, and keyId.
 * - Versioned keyring allows 1 active write key and up to 15 decrypt-only previous keys.
 * - Inert `lmStudioApiToken` is preserved during migration/rotation without restoring LM Studio.
 * - Metadata projections never include secrets, IVs, ciphertext, auth tags, or key IDs.
 */

export const PROVIDER_VAULT_SCHEMA_VERSION = 1 as const;
export const PROVIDER_VAULT_ALGORITHM = 'A256GCM' as const;
export const PROVIDER_VAULT_MAX_PLAINTEXT_BYTES = 16 * 1024;
export const PROVIDER_VAULT_MAX_CIPHERTEXT_BYTES = 24 * 1024;
export const PROVIDER_VAULT_MAX_KEYRING_KEYS = 16;
export const PROVIDER_VAULT_DEFAULT_DOC_COLLECTION = 'userProviderKeys' as const;

const SAFE_UID_REGEX = /^[A-Za-z0-9:_-]{1,128}$/;
const SAFE_KEY_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const SAFE_DOC_ID_REGEX = /^[A-Za-z0-9_.:/-]{1,256}$/;
const PRINTABLE_ASCII_SECRET_REGEX = /^[ -~]{1,512}$/;
const CLOUDFLARE_ACCOUNT_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;

const USER_PROVIDER_KEY_FIELD_SET: ReadonlySet<string> = new Set(USER_PROVIDER_KEY_FIELDS);

export const PROVIDER_TO_KEY_FIELDS: Readonly<Record<string, readonly UserProviderKeyField[]>> = Object.freeze({
  'google-gemini': ['geminiApiKey'],
  groq: ['groqApiKey'],
  cerebras: ['cerebrasApiKey'],
  'cloudflare-workers-ai': ['cloudflareApiToken', 'cloudflareAccountId'],
  openrouter: ['openrouterApiKey'],
  'nvidia-nim': ['nvidiaApiKey'],
  mistral: ['mistralApiKey'],
  cohere: ['cohereApiKey'],
  huggingface: ['huggingfaceApiKey'],
  'github-models': ['githubModelsToken'],
  'stability-ai': ['stabilityApiKey'],
  'brave-search': ['braveApiKey'],
  'meta-model-api': ['metaApiKey'],
  'lm-studio': ['lmStudioEndpoint', 'lmStudioApiToken'],
});

export const VAULT_FIELD_TO_ENV_NAME: Readonly<Record<UserProviderKeyField, string | null>> = Object.freeze({
  geminiApiKey: 'GEMINI_API_KEY',
  groqApiKey: 'GROQ_API_KEY',
  cerebrasApiKey: 'CEREBRAS_API_KEY',
  cloudflareApiToken: 'CLOUDFLARE_API_TOKEN',
  cloudflareAccountId: 'CLOUDFLARE_ACCOUNT_ID',
  openrouterApiKey: 'OPENROUTER_API_KEY',
  nvidiaApiKey: 'NVIDIA_API_KEY',
  mistralApiKey: 'MISTRAL_API_KEY',
  cohereApiKey: 'COHERE_API_KEY',
  huggingfaceApiKey: 'HF_TOKEN',
  githubModelsToken: 'GITHUB_MODELS_TOKEN',
  stabilityApiKey: 'STABILITY_API_KEY',
  braveApiKey: 'BRAVE_SEARCH_API_KEY',
  metaApiKey: 'META_MODEL_API_KEY',
  // Retired LM Studio fields remain inert in storage for migration compatibility only.
  lmStudioEndpoint: null,
  lmStudioApiToken: null,
});

export interface ProviderVaultPreferences {
  preferUserKeys: boolean;
  preferredTextProvider: PreferredTextProvider;
  preferredImageProvider: PreferredImageProvider;
}

export interface ProviderVaultSecretEnvelope {
  keyId: string;
  algorithm: typeof PROVIDER_VAULT_ALGORITHM;
  iv: string;
  ciphertext: string;
  tag: string;
}

export interface ProviderVaultEnvelopeV1 {
  schemaVersion: typeof PROVIDER_VAULT_SCHEMA_VERSION;
  ownerId: string;
  preferences: ProviderVaultPreferences;
  secrets: ProviderVaultSecretEnvelope;
  createdAt: string;
  updatedAt: string;
  migratedFromLegacyAt?: string;
}

export interface ProviderVaultMetadataSummary {
  schemaVersion: typeof PROVIDER_VAULT_SCHEMA_VERSION;
  ownerId: string;
  hasVault: boolean;
  preferences: ProviderVaultPreferences;
  configuredProviders: string[];
  configuredFields: UserProviderKeyField[];
  hasPersonalGeminiKey: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  migratedFromLegacyAt: string | null;
}

export interface ProviderVaultKeyring {
  activeKeyId: string;
  keys: ReadonlyMap<string, Buffer>;
}

export class ProviderVaultCryptoError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'ProviderVaultCryptoError';
    this.code = code;
    this.status = status;
  }
}

export function isValidVaultOwnerId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_UID_REGEX.test(value);
}

export function isValidVaultKeyId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_KEY_ID_REGEX.test(value);
}

export function isValidVaultDocId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_DOC_ID_REGEX.test(value) && !value.includes('..');
}

export function defaultProviderVaultDocId(ownerId: string): string {
  if (!isValidVaultOwnerId(ownerId)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_OWNER', 'Invalid vault owner identifier.', 400);
  }
  return `${PROVIDER_VAULT_DEFAULT_DOC_COLLECTION}/${ownerId}`;
}

export function createDefaultVaultPreferences(): ProviderVaultPreferences {
  return {
    preferUserKeys: true,
    preferredTextProvider: 'auto',
    preferredImageProvider: 'auto',
  };
}

export function createEmptySparseSecretMap(): Partial<UserProviderKeysMap> {
  return {};
}

function decodeStrictBase64Bytes(encoded: unknown, fieldName: string): Buffer {
  if (typeof encoded !== 'string' || encoded.length === 0) {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENCODING', `${fieldName} must be a non-empty base64 string.`, 400);
  }
  const normalizedInput = encoded.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalizedInput) || normalizedInput.length % 4 !== 0) {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENCODING', `${fieldName} has invalid base64 format.`, 400);
  }
  const bytes = Buffer.from(normalizedInput, 'base64');
  if (bytes.toString('base64') !== normalizedInput) {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENCODING', `${fieldName} contains non-canonical base64 padding.`, 400);
  }
  return bytes;
}

/**
 * Parse and validate `MUNGIL_PROVIDER_VAULT_KEYRING`.
 * Format: JSON `{"activeKeyId":"k2","keys":{"k1":"<32-byte-b64>","k2":"<32-byte-b64>"}}`.
 */
export function parseProviderVaultKeyring(raw: string | undefined): ProviderVaultKeyring {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new ProviderVaultCryptoError(
      'PROVIDER_VAULT_KEYRING_MISSING',
      'MUNGIL_PROVIDER_VAULT_KEYRING is not configured.',
      503,
    );
  }
  if (Buffer.byteLength(raw, 'utf8') > 16 * 1024) {
    throw new ProviderVaultCryptoError(
      'PROVIDER_VAULT_KEYRING_INVALID',
      'Provider vault keyring configuration exceeds size limit.',
      503,
    );
  }

  let parsed: unknown;
  try {
    parsed = stripUnsafeKeysDeep(JSON.parse(raw));
  } catch {
    throw new ProviderVaultCryptoError(
      'PROVIDER_VAULT_KEYRING_INVALID',
      'Provider vault keyring must be valid JSON.',
      503,
    );
  }

  if (!isPlainRecord(parsed)) {
    throw new ProviderVaultCryptoError(
      'PROVIDER_VAULT_KEYRING_INVALID',
      'Provider vault keyring must be a JSON object.',
      503,
    );
  }

  const allowedTopKeys = new Set(['activeKeyId', 'keys']);
  for (const key of Object.keys(parsed)) {
    if (!allowedTopKeys.has(key)) {
      throw new ProviderVaultCryptoError(
        'PROVIDER_VAULT_KEYRING_INVALID',
        'Provider vault keyring contains unexpected metadata fields.',
        503,
      );
    }
  }

  const activeKeyId = parsed.activeKeyId;
  if (!isValidVaultKeyId(activeKeyId)) {
    throw new ProviderVaultCryptoError(
      'PROVIDER_VAULT_KEYRING_INVALID',
      'Provider vault keyring activeKeyId is invalid.',
      503,
    );
  }

  if (!isPlainRecord(parsed.keys)) {
    throw new ProviderVaultCryptoError(
      'PROVIDER_VAULT_KEYRING_INVALID',
      'Provider vault keyring keys must be a JSON object.',
      503,
    );
  }

  const entries = Object.entries(parsed.keys);
  if (entries.length < 1 || entries.length > PROVIDER_VAULT_MAX_KEYRING_KEYS) {
    throw new ProviderVaultCryptoError(
      'PROVIDER_VAULT_KEYRING_INVALID',
      `Provider vault keyring must declare 1-${PROVIDER_VAULT_MAX_KEYRING_KEYS} keys.`,
      503,
    );
  }

  const keyMap = new Map<string, Buffer>();
  for (const [keyId, encodedKey] of entries) {
    if (!isValidVaultKeyId(keyId)) {
      throw new ProviderVaultCryptoError(
        'PROVIDER_VAULT_KEYRING_INVALID',
        'Provider vault keyring contains an invalid key identifier.',
        503,
      );
    }
    let decoded: Buffer;
    try {
      decoded = decodeStrictBase64Bytes(encodedKey, 'keyring entry');
    } catch {
      throw new ProviderVaultCryptoError(
        'PROVIDER_VAULT_KEYRING_INVALID',
        'Provider vault keyring contains malformed base64 key material.',
        503,
      );
    }
    if (decoded.byteLength !== 32) {
      throw new ProviderVaultCryptoError(
        'PROVIDER_VAULT_KEYRING_INVALID',
        'Every provider vault key must decode to exactly 32 bytes (AES-256).',
        503,
      );
    }
    keyMap.set(keyId, decoded);
  }

  if (!keyMap.has(activeKeyId)) {
    throw new ProviderVaultCryptoError(
      'PROVIDER_VAULT_KEYRING_INVALID',
      'Provider vault activeKeyId does not match any configured key.',
      503,
    );
  }

  return {
    activeKeyId,
    keys: keyMap,
  };
}

export function validateStrictProviderPreferences(raw: unknown): ProviderVaultPreferences {
  if (raw === undefined) {
    return createDefaultVaultPreferences();
  }
  if (!isPlainRecord(raw)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_PREFERENCES', 'preferences must be a JSON object.', 400);
  }
  const allowedPrefKeys = new Set(['preferUserKeys', 'preferredTextProvider', 'preferredImageProvider']);
  for (const key of Object.keys(raw)) {
    if (!allowedPrefKeys.has(key)) {
      throw new ProviderVaultCryptoError('VAULT_INVALID_PREFERENCES', `Unknown preference field "${key}".`, 400);
    }
  }
  const preferUserKeys = raw.preferUserKeys === undefined ? true : raw.preferUserKeys;
  if (typeof preferUserKeys !== 'boolean') {
    throw new ProviderVaultCryptoError('VAULT_INVALID_PREFERENCES', 'preferUserKeys must be a boolean.', 400);
  }
  const preferredTextProvider = raw.preferredTextProvider === undefined ? 'auto' : raw.preferredTextProvider;
  if (
    typeof preferredTextProvider !== 'string' ||
    !VALID_PREFERRED_TEXT_PROVIDERS.includes(preferredTextProvider as PreferredTextProvider)
  ) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_PREFERENCES', 'Unsupported preferredTextProvider.', 400);
  }
  const preferredImageProvider = raw.preferredImageProvider === undefined ? 'auto' : raw.preferredImageProvider;
  if (
    typeof preferredImageProvider !== 'string' ||
    !VALID_PREFERRED_IMAGE_PROVIDERS.includes(preferredImageProvider as PreferredImageProvider)
  ) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_PREFERENCES', 'Unsupported preferredImageProvider.', 400);
  }
  return {
    preferUserKeys,
    preferredTextProvider: preferredTextProvider as PreferredTextProvider,
    preferredImageProvider: preferredImageProvider as PreferredImageProvider,
  };
}

/**
 * Strictly validate an allowlisted provider-secret map without silent coercion.
 * Non-empty fields must satisfy strict ASCII/account-ID bounds; unknown fields or
 * oversized/control-char values are rejected.
 */
export function validateStrictProviderSecretsMap(raw: unknown): Partial<UserProviderKeysMap> {
  if (!isPlainRecord(raw)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_SECRETS', 'secrets must be a JSON object.', 400);
  }

  const normalized: Partial<UserProviderKeysMap> = {};
  for (const [field, value] of Object.entries(raw)) {
    if (!USER_PROVIDER_KEY_FIELD_SET.has(field)) {
      throw new ProviderVaultCryptoError('VAULT_UNKNOWN_SECRET_FIELD', `Unsupported provider secret field "${field}".`, 400);
    }
    if (value === undefined || value === null) {
      continue;
    }
    if (typeof value !== 'string') {
      throw new ProviderVaultCryptoError('VAULT_INVALID_SECRET_VALUE', `Field "${field}" must be a string.`, 400);
    }
    const trimmed = value.trim();
    if (!trimmed) {
      continue;
    }
    if (field === 'cloudflareAccountId') {
      if (!CLOUDFLARE_ACCOUNT_ID_REGEX.test(trimmed)) {
        throw new ProviderVaultCryptoError(
          'VAULT_INVALID_SECRET_VALUE',
          'cloudflareAccountId must contain 1-128 alphanumeric, underscore, or hyphen characters.',
          400,
        );
      }
    } else if (!PRINTABLE_ASCII_SECRET_REGEX.test(trimmed)) {
      throw new ProviderVaultCryptoError(
        'VAULT_INVALID_SECRET_VALUE',
        `Field "${field}" must contain 1-512 printable ASCII characters without control characters.`,
        400,
      );
    }
    normalized[field as UserProviderKeyField] = trimmed;
  }

  const serializedBytes = Buffer.byteLength(JSON.stringify(normalized), 'utf8');
  if (serializedBytes > PROVIDER_VAULT_MAX_PLAINTEXT_BYTES) {
    throw new ProviderVaultCryptoError(
      'VAULT_SECRETS_TOO_LARGE',
      'Serialized secret payload exceeds maximum permitted size.',
      413,
    );
  }
  return normalized;
}

export function buildProviderVaultAad(input: {
  schemaVersion: number;
  ownerId: string;
  docId: string;
  keyId: string;
}): Buffer {
  if (input.schemaVersion !== PROVIDER_VAULT_SCHEMA_VERSION) {
    throw new ProviderVaultCryptoError('VAULT_UNSUPPORTED_SCHEMA', 'Unsupported provider vault schema version.', 400);
  }
  if (!isValidVaultOwnerId(input.ownerId)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_OWNER', 'Invalid vault owner identifier.', 400);
  }
  if (!isValidVaultDocId(input.docId)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_DOC_ID', 'Invalid vault document identifier.', 400);
  }
  if (!isValidVaultKeyId(input.keyId)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_KEY_ID', 'Invalid vault key identifier.', 400);
  }
  return Buffer.from(JSON.stringify([input.schemaVersion, input.ownerId, input.docId, input.keyId]), 'utf8');
}

export function encryptProviderSecrets(input: {
  ownerId: string;
  docId?: string;
  keyring: ProviderVaultKeyring;
  secrets: Partial<UserProviderKeysMap>;
  preferences?: ProviderVaultPreferences;
  nowIso?: string;
  createdAtIso?: string;
  migratedFromLegacyAt?: string;
}): ProviderVaultEnvelopeV1 {
  if (!isValidVaultOwnerId(input.ownerId)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_OWNER', 'Invalid vault owner identifier.', 400);
  }
  const docId = input.docId ?? defaultProviderVaultDocId(input.ownerId);
  if (!isValidVaultDocId(docId)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_DOC_ID', 'Invalid vault document identifier.', 400);
  }

  const keyId = input.keyring.activeKeyId;
  const keyBytes = input.keyring.keys.get(keyId);
  if (!keyBytes || keyBytes.byteLength !== 32) {
    throw new ProviderVaultCryptoError('PROVIDER_VAULT_KEYRING_INVALID', 'Active vault encryption key is unavailable.', 503);
  }

  const normalizedSecrets = validateStrictProviderSecretsMap(input.secrets);
  const preferences = validateStrictProviderPreferences(input.preferences);
  const plaintext = Buffer.from(
    JSON.stringify({
      schemaVersion: PROVIDER_VAULT_SCHEMA_VERSION,
      secrets: normalizedSecrets,
    }),
    'utf8',
  );
  if (plaintext.byteLength > PROVIDER_VAULT_MAX_PLAINTEXT_BYTES) {
    throw new ProviderVaultCryptoError('VAULT_SECRETS_TOO_LARGE', 'Encrypted vault payload exceeds size limit.', 413);
  }

  const iv = randomBytes(12);
  const aad = buildProviderVaultAad({
    schemaVersion: PROVIDER_VAULT_SCHEMA_VERSION,
    ownerId: input.ownerId,
    docId,
    keyId,
  });

  const cipher = createCipheriv('aes-256-gcm', keyBytes, iv, { authTagLength: 16 });
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  plaintext.fill(0);

  const nowIso = input.nowIso ?? new Date().toISOString();
  const createdAt = input.createdAtIso ?? nowIso;

  return {
    schemaVersion: PROVIDER_VAULT_SCHEMA_VERSION,
    ownerId: input.ownerId,
    preferences,
    secrets: {
      keyId,
      algorithm: PROVIDER_VAULT_ALGORITHM,
      iv: iv.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      tag: tag.toString('base64'),
    },
    createdAt,
    updatedAt: nowIso,
    ...(input.migratedFromLegacyAt ? { migratedFromLegacyAt: input.migratedFromLegacyAt } : {}),
  };
}

export function validateEncryptedEnvelopeStructure(
  raw: unknown,
  expectedOwnerId: string,
): ProviderVaultEnvelopeV1 {
  if (!isPlainRecord(raw)) {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENVELOPE', 'Vault record must be a JSON object.', 500);
  }
  if (raw.schemaVersion !== PROVIDER_VAULT_SCHEMA_VERSION) {
    throw new ProviderVaultCryptoError('VAULT_UNSUPPORTED_SCHEMA', 'Unsupported vault schema version.', 500);
  }
  if (typeof raw.ownerId !== 'string' || !isValidVaultOwnerId(raw.ownerId)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_OWNER', 'Vault record has invalid owner identity.', 500);
  }
  if (raw.ownerId !== expectedOwnerId) {
    throw new ProviderVaultCryptoError('VAULT_OWNER_MISMATCH', 'Vault envelope owner does not match verified user.', 403);
  }
  const preferences = validateStrictProviderPreferences(raw.preferences);

  if (!isPlainRecord(raw.secrets)) {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENVELOPE', 'Vault secrets envelope is malformed.', 500);
  }
  const allowedSecretWrapperKeys = new Set(['keyId', 'algorithm', 'iv', 'ciphertext', 'tag']);
  for (const key of Object.keys(raw.secrets)) {
    if (!allowedSecretWrapperKeys.has(key)) {
      throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENVELOPE', 'Vault secrets envelope contains unknown fields.', 500);
    }
  }
  if (!isValidVaultKeyId(raw.secrets.keyId)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_KEY_ID', 'Vault envelope keyId is invalid.', 500);
  }
  if (raw.secrets.algorithm !== PROVIDER_VAULT_ALGORITHM) {
    throw new ProviderVaultCryptoError('VAULT_UNSUPPORTED_ALGORITHM', 'Unsupported vault encryption algorithm.', 500);
  }
  if (typeof raw.secrets.iv !== 'string' || typeof raw.secrets.ciphertext !== 'string' || typeof raw.secrets.tag !== 'string') {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENVELOPE', 'Vault ciphertext envelope is incomplete.', 500);
  }
  if (Buffer.byteLength(raw.secrets.ciphertext, 'utf8') > PROVIDER_VAULT_MAX_CIPHERTEXT_BYTES) {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENVELOPE', 'Vault ciphertext exceeds maximum allowed size.', 500);
  }

  const createdAt = typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date(0).toISOString();
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : createdAt;

  return {
    schemaVersion: PROVIDER_VAULT_SCHEMA_VERSION,
    ownerId: raw.ownerId,
    preferences,
    secrets: {
      keyId: raw.secrets.keyId,
      algorithm: PROVIDER_VAULT_ALGORITHM,
      iv: raw.secrets.iv,
      ciphertext: raw.secrets.ciphertext,
      tag: raw.secrets.tag,
    },
    createdAt,
    updatedAt,
    ...(typeof raw.migratedFromLegacyAt === 'string' && raw.migratedFromLegacyAt
      ? { migratedFromLegacyAt: raw.migratedFromLegacyAt }
      : {}),
  };
}

export function decryptProviderSecrets(input: {
  envelope: ProviderVaultEnvelopeV1;
  expectedOwnerId: string;
  docId?: string;
  keyring: ProviderVaultKeyring;
}): {
  secrets: Partial<UserProviderKeysMap>;
  preferences: ProviderVaultPreferences;
  keyId: string;
} {
  const envelope = validateEncryptedEnvelopeStructure(input.envelope, input.expectedOwnerId);
  const docId = input.docId ?? defaultProviderVaultDocId(input.expectedOwnerId);
  if (!isValidVaultDocId(docId)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_DOC_ID', 'Invalid vault document identifier.', 400);
  }

  const keyBytes = input.keyring.keys.get(envelope.secrets.keyId);
  if (!keyBytes || keyBytes.byteLength !== 32) {
    throw new ProviderVaultCryptoError(
      'VAULT_UNKNOWN_KEY_ID',
      'Vault encryption key ID is not available in the active keyring.',
      503,
    );
  }

  const iv = decodeStrictBase64Bytes(envelope.secrets.iv, 'iv');
  if (iv.byteLength !== 12) {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_IV', 'Vault IV must decode to exactly 12 bytes.', 400);
  }
  const tag = decodeStrictBase64Bytes(envelope.secrets.tag, 'tag');
  if (tag.byteLength !== 16) {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_TAG', 'Vault authentication tag must decode to exactly 16 bytes.', 400);
  }
  const ciphertext = decodeStrictBase64Bytes(envelope.secrets.ciphertext, 'ciphertext');
  if (ciphertext.byteLength > PROVIDER_VAULT_MAX_CIPHERTEXT_BYTES) {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENVELOPE', 'Vault ciphertext exceeds allowed byte length.', 400);
  }

  const aad = buildProviderVaultAad({
    schemaVersion: envelope.schemaVersion,
    ownerId: input.expectedOwnerId,
    docId,
    keyId: envelope.secrets.keyId,
  });

  let decrypted: Buffer;
  try {
    const decipher = createDecipheriv('aes-256-gcm', keyBytes, iv, { authTagLength: 16 });
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new ProviderVaultCryptoError(
      'VAULT_DECRYPT_FAILED',
      'Vault ciphertext failed authentication or integrity verification.',
      500,
    );
  }

  let parsedText = '';
  try {
    if (decrypted.byteLength > PROVIDER_VAULT_MAX_PLAINTEXT_BYTES) {
      throw new ProviderVaultCryptoError('VAULT_SECRETS_TOO_LARGE', 'Decrypted vault payload exceeds size cap.', 500);
    }
    parsedText = decrypted.toString('utf8');
  } finally {
    decrypted.fill(0);
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = stripUnsafeKeysDeep(JSON.parse(parsedText));
  } catch {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_PLAINTEXT', 'Decrypted vault payload is not valid JSON.', 500);
  }

  if (!isPlainRecord(parsedPayload) || parsedPayload.schemaVersion !== PROVIDER_VAULT_SCHEMA_VERSION) {
    throw new ProviderVaultCryptoError('VAULT_MALFORMED_PLAINTEXT', 'Decrypted vault payload schema is invalid.', 500);
  }
  const secrets = validateStrictProviderSecretsMap(parsedPayload.secrets);
  return {
    secrets,
    preferences: envelope.preferences,
    keyId: envelope.secrets.keyId,
  };
}

export function verifyDecryptedProviderSecretsMatch(
  expected: Partial<UserProviderKeysMap>,
  actual: Partial<UserProviderKeysMap>,
): boolean {
  for (const field of USER_PROVIDER_KEY_FIELDS) {
    const expVal = expected[field] ?? '';
    const actVal = actual[field] ?? '';
    const expBuf = Buffer.from(expVal, 'utf8');
    const actBuf = Buffer.from(actVal, 'utf8');
    if (expBuf.byteLength !== actBuf.byteLength) return false;
    if (expBuf.byteLength > 0 && !timingSafeEqual(expBuf, actBuf)) return false;
  }
  return true;
}

export function rotateProviderVaultEnvelope(input: {
  envelope: ProviderVaultEnvelopeV1;
  expectedOwnerId: string;
  docId?: string;
  keyring: ProviderVaultKeyring;
  nowIso?: string;
}): { rotated: boolean; envelope: ProviderVaultEnvelopeV1 } {
  const docId = input.docId ?? defaultProviderVaultDocId(input.expectedOwnerId);
  if (input.envelope.secrets.keyId === input.keyring.activeKeyId) {
    // Still validate authenticity before reporting up-to-date.
    decryptProviderSecrets({
      envelope: input.envelope,
      expectedOwnerId: input.expectedOwnerId,
      docId,
      keyring: input.keyring,
    });
    return { rotated: false, envelope: input.envelope };
  }

  const decrypted = decryptProviderSecrets({
    envelope: input.envelope,
    expectedOwnerId: input.expectedOwnerId,
    docId,
    keyring: input.keyring,
  });
  const nextEnvelope = encryptProviderSecrets({
    ownerId: input.expectedOwnerId,
    docId,
    keyring: input.keyring,
    secrets: decrypted.secrets,
    preferences: decrypted.preferences,
    nowIso: input.nowIso,
    createdAtIso: input.envelope.createdAt,
    migratedFromLegacyAt: input.envelope.migratedFromLegacyAt,
  });
  return { rotated: true, envelope: nextEnvelope };
}

function toFullUserProviderKeysMap(sparse: Partial<UserProviderKeysMap>): UserProviderKeysMap {
  return {
    geminiApiKey: sparse.geminiApiKey ?? '',
    groqApiKey: sparse.groqApiKey ?? '',
    cerebrasApiKey: sparse.cerebrasApiKey ?? '',
    cloudflareApiToken: sparse.cloudflareApiToken ?? '',
    cloudflareAccountId: sparse.cloudflareAccountId ?? '',
    openrouterApiKey: sparse.openrouterApiKey ?? '',
    nvidiaApiKey: sparse.nvidiaApiKey ?? '',
    mistralApiKey: sparse.mistralApiKey ?? '',
    cohereApiKey: sparse.cohereApiKey ?? '',
    huggingfaceApiKey: sparse.huggingfaceApiKey ?? '',
    githubModelsToken: sparse.githubModelsToken ?? '',
    stabilityApiKey: sparse.stabilityApiKey ?? '',
    braveApiKey: sparse.braveApiKey ?? '',
    metaApiKey: sparse.metaApiKey ?? '',
    lmStudioEndpoint: sparse.lmStudioEndpoint ?? '',
    lmStudioApiToken: sparse.lmStudioApiToken ?? '',
  };
}

/**
 * Project ONLY presence metadata and non-secret routing preferences for browser GET responses.
 * Never exposes secret values, ciphertext, IVs, auth tags, or encryption key IDs.
 */
export function summarizeProviderVaultMetadata(input: {
  ownerId: string;
  envelope: ProviderVaultEnvelopeV1 | null;
  secrets: Partial<UserProviderKeysMap> | null;
}): ProviderVaultMetadataSummary {
  if (!isValidVaultOwnerId(input.ownerId)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_OWNER', 'Invalid vault owner identifier.', 400);
  }
  if (!input.envelope || !input.secrets) {
    return {
      schemaVersion: PROVIDER_VAULT_SCHEMA_VERSION,
      ownerId: input.ownerId,
      hasVault: false,
      preferences: createDefaultVaultPreferences(),
      configuredProviders: [],
      configuredFields: [],
      hasPersonalGeminiKey: false,
      createdAt: null,
      updatedAt: null,
      migratedFromLegacyAt: null,
    };
  }
  const fullMap = toFullUserProviderKeysMap(input.secrets);
  const configuredFields = USER_PROVIDER_KEY_FIELDS.filter((field) => fullMap[field].length > 0);
  return {
    schemaVersion: PROVIDER_VAULT_SCHEMA_VERSION,
    ownerId: input.ownerId,
    hasVault: true,
    preferences: { ...input.envelope.preferences },
    configuredProviders: listConfiguredUserProviders(fullMap),
    configuredFields,
    hasPersonalGeminiKey: fullMap.geminiApiKey.length > 0,
    createdAt: input.envelope.createdAt,
    updatedAt: input.envelope.updatedAt,
    migratedFromLegacyAt: input.envelope.migratedFromLegacyAt ?? null,
  };
}

/**
 * Validate a legacy plaintext Firestore `/userProviderKeys/{uid}` document cleanly before encrypting.
 * Unknown top-level keys (outside legacy `preferences`, `keys`, timestamps) or unknown secret keys
 * are rejected rather than silently discarded or coerced.
 */
export function parseLegacyPlaintextProviderVault(
  raw: unknown,
  expectedOwnerId?: string,
): {
  preferences: ProviderVaultPreferences;
  secrets: Partial<UserProviderKeysMap>;
  createdAt?: string;
} {
  if (!isPlainRecord(raw)) {
    throw new ProviderVaultCryptoError('VAULT_INVALID_LEGACY_RECORD', 'Legacy vault document must be an object.', 400);
  }
  const allowedTop = new Set([
    'ownerId',
    'preferUserKeys',
    'preferredTextProvider',
    'preferredImageProvider',
    'keys',
    'createdAt',
    'updatedAt',
    'schemaVersion',
  ]);
  for (const key of Object.keys(raw)) {
    if (!allowedTop.has(key)) {
      throw new ProviderVaultCryptoError(
        'VAULT_INVALID_LEGACY_RECORD',
        `Legacy vault document contains unsupported field "${key}".`,
        400,
      );
    }
  }
  if (raw.ownerId !== undefined) {
    if (!isValidVaultOwnerId(raw.ownerId)) {
      throw new ProviderVaultCryptoError('VAULT_INVALID_OWNER', 'Legacy vault ownerId is invalid.', 400);
    }
    if (expectedOwnerId !== undefined && raw.ownerId !== expectedOwnerId) {
      throw new ProviderVaultCryptoError('VAULT_OWNER_MISMATCH', 'Legacy vault owner does not match authenticated user.', 403);
    }
  }
  const preferences = validateStrictProviderPreferences({
    preferUserKeys: raw.preferUserKeys,
    preferredTextProvider: raw.preferredTextProvider,
    preferredImageProvider: raw.preferredImageProvider,
  });
  const secrets = raw.keys === undefined ? {} : validateStrictProviderSecretsMap(raw.keys);
  let createdAt: string | undefined;
  if (typeof raw.createdAt === 'string' && raw.createdAt) {
    createdAt = raw.createdAt;
  } else if (isPlainRecord(raw.createdAt) && typeof raw.createdAt.seconds === 'number' && Number.isFinite(raw.createdAt.seconds)) {
    createdAt = new Date(Math.floor(raw.createdAt.seconds * 1000)).toISOString();
  }
  return {
    preferences,
    secrets,
    ...(createdAt ? { createdAt } : {}),
  };
}

/**
 * Merge only allowlisted credentials needed for a route/task into a server environment copy.
 * Returns whether any personal credential replaced/supplemented a server-managed credential.
 */
export function resolveScopedEnvFromDecryptedSecrets(input: {
  baseEnv: Record<string, string | undefined>;
  secrets: Partial<UserProviderKeysMap>;
  preferences: ProviderVaultPreferences;
  allowedEnvKeys: readonly string[];
}): {
  env: Record<string, string | undefined>;
  usedPersonalCredential: boolean;
} {
  const env: Record<string, string | undefined> = { ...input.baseEnv };
  if (!input.preferences.preferUserKeys) {
    return { env, usedPersonalCredential: false };
  }
  const allow = new Set(input.allowedEnvKeys);
  let usedPersonalCredential = false;
  for (const field of USER_PROVIDER_KEY_FIELDS) {
    const envKey = VAULT_FIELD_TO_ENV_NAME[field];
    if (!envKey || !allow.has(envKey)) continue;
    const value = input.secrets[field];
    if (typeof value === 'string' && value.length > 0) {
      env[envKey] = value;
      usedPersonalCredential = true;
    }
  }
  return { env, usedPersonalCredential };
}
