import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const PROVIDER_VAULT_SCHEMA_VERSION = 1 as const;
export const PROVIDER_VAULT_ALGORITHM = 'A256GCM' as const;
export const PROVIDER_VAULT_MAX_KEYRING_BYTES = 8_192;
export const PROVIDER_VAULT_MAX_SECRET_BYTES = 8_192;
export const PROVIDER_VAULT_MAX_ENVELOPE_BYTES = 16_384;

export const PROVIDER_VAULT_SECRET_FIELDS = [
  'geminiApiKey',
  'groqApiKey',
  'cerebrasApiKey',
  'cloudflareApiToken',
  'openrouterApiKey',
  'nvidiaApiKey',
  'mistralApiKey',
  'cohereApiKey',
  'huggingfaceApiKey',
  'githubModelsToken',
  'stabilityApiKey',
  'braveApiKey',
  'metaApiKey',
] as const;

export type ProviderVaultSecretField = (typeof PROVIDER_VAULT_SECRET_FIELDS)[number];
export type ProviderVaultSecrets = Partial<Record<ProviderVaultSecretField, string>>;

export interface ProviderVaultKeyring {
  activeKeyId: string;
  keys: ReadonlyMap<string, Buffer>;
}

export interface ProviderVaultEnvelopeV1 {
  schemaVersion: typeof PROVIDER_VAULT_SCHEMA_VERSION;
  ownerId: string;
  documentId: string;
  keyId: string;
  algorithm: typeof PROVIDER_VAULT_ALGORITHM;
  iv: string;
  ciphertext: string;
  tag: string;
}

const SECRET_FIELD_SET = new Set<string>(PROVIDER_VAULT_SECRET_FIELDS);
const KEY_ID_PATTERN = /^[A-Za-z0-9_-]{1,48}$/;
const OWNER_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const DOCUMENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function decodeCanonicalBase64(value: unknown, expectedBytes: number): Buffer {
  if (typeof value !== 'string' || !value || value.length > 256 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new TypeError('Provider Vault key must be canonical base64.');
  }
  const decoded = Buffer.from(value, 'base64');
  if (decoded.length !== expectedBytes || decoded.toString('base64') !== value) {
    throw new TypeError('Provider Vault key has an invalid length or encoding.');
  }
  return decoded;
}

function assertIdentity(ownerId: string, documentId: string): void {
  if (typeof ownerId !== 'string' || !OWNER_ID_PATTERN.test(ownerId)) {
    throw new TypeError('Provider Vault owner ID is invalid.');
  }
  if (typeof documentId !== 'string' || !DOCUMENT_ID_PATTERN.test(documentId)) {
    throw new TypeError('Provider Vault document ID is invalid.');
  }
}

function buildAad(ownerId: string, documentId: string, keyId: string): Buffer {
  return Buffer.from(
    `provider-vault\u0000${PROVIDER_VAULT_SCHEMA_VERSION}\u0000${ownerId}\u0000${documentId}\u0000${keyId}`,
    'utf8',
  );
}

function normalizeSecrets(raw: unknown): { secrets: ProviderVaultSecrets; bytes: Buffer } {
  if (!isPlainRecord(raw)) throw new TypeError('Provider Vault secrets must be a plain object.');
  const entries = Object.entries(raw);
  if (entries.length > PROVIDER_VAULT_SECRET_FIELDS.length) {
    throw new RangeError('Provider Vault contains too many secret fields.');
  }
  const secrets: ProviderVaultSecrets = {};
  for (const [field, value] of entries) {
    if (!SECRET_FIELD_SET.has(field)) throw new TypeError('Provider Vault contains an unsupported secret field.');
    if (typeof value !== 'string' || value.length > 512 || /[\u0000-\u001f\u007f]/.test(value)) {
      throw new TypeError('Provider Vault secret value is invalid.');
    }
    if (value.length > 0) secrets[field as ProviderVaultSecretField] = value;
  }
  const bytes = Buffer.from(JSON.stringify(secrets), 'utf8');
  if (bytes.byteLength > PROVIDER_VAULT_MAX_SECRET_BYTES) {
    throw new RangeError('Provider Vault secret payload exceeds the configured limit.');
  }
  return { secrets, bytes };
}

export function parseProviderVaultKeyring(raw: string): ProviderVaultKeyring {
  if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > PROVIDER_VAULT_MAX_KEYRING_BYTES) {
    throw new RangeError('Provider Vault keyring is missing or exceeds its size limit.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new TypeError('Provider Vault keyring must contain valid JSON.');
  }
  if (!isPlainRecord(parsed) || parsed.schemaVersion !== 1 ||
      typeof parsed.activeKeyId !== 'string' || !KEY_ID_PATTERN.test(parsed.activeKeyId) ||
      !isPlainRecord(parsed.keys)) {
    throw new TypeError('Provider Vault keyring schema is invalid.');
  }
  const entries = Object.entries(parsed.keys);
  if (entries.length < 1 || entries.length > 4) {
    throw new RangeError('Provider Vault keyring must contain between one and four keys.');
  }
  const keys = new Map<string, Buffer>();
  for (const [keyId, encoded] of entries) {
    if (!KEY_ID_PATTERN.test(keyId)) throw new TypeError('Provider Vault key ID is invalid.');
    keys.set(keyId, decodeCanonicalBase64(encoded, 32));
  }
  if (!keys.has(parsed.activeKeyId)) {
    throw new TypeError('Provider Vault active key is not present in the keyring.');
  }
  return { activeKeyId: parsed.activeKeyId, keys };
}

export function createProviderVaultKeyringForTesting(
  activeKeyId: string,
  keys: ReadonlyMap<string, Buffer>,
): ProviderVaultKeyring {
  if (!KEY_ID_PATTERN.test(activeKeyId) || keys.size < 1 || keys.size > 4 || !keys.has(activeKeyId)) {
    throw new TypeError('Provider Vault test keyring is invalid.');
  }
  const copy = new Map<string, Buffer>();
  for (const [keyId, key] of keys) {
    if (!KEY_ID_PATTERN.test(keyId) || !Buffer.isBuffer(key) || key.length !== 32) {
      throw new TypeError('Provider Vault key must contain exactly 32 bytes.');
    }
    copy.set(keyId, Buffer.from(key));
  }
  return { activeKeyId, keys: copy };
}

export function encryptProviderVaultSecrets(
  ownerId: string,
  documentId: string,
  rawSecrets: unknown,
  keyring: ProviderVaultKeyring,
): ProviderVaultEnvelopeV1 {
  assertIdentity(ownerId, documentId);
  const keyId = keyring.activeKeyId;
  const key = keyring.keys.get(keyId);
  if (!key || key.length !== 32 || !KEY_ID_PATTERN.test(keyId)) {
    throw new TypeError('Provider Vault active encryption key is unavailable.');
  }
  const { bytes } = normalizeSecrets(rawSecrets);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  cipher.setAAD(buildAad(ownerId, documentId, keyId));
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  const envelope: ProviderVaultEnvelopeV1 = {
    schemaVersion: PROVIDER_VAULT_SCHEMA_VERSION,
    ownerId,
    documentId,
    keyId,
    algorithm: PROVIDER_VAULT_ALGORITHM,
    iv: iv.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  };
  const serializedBytes = Buffer.byteLength(JSON.stringify(envelope), 'utf8');
  if (serializedBytes > PROVIDER_VAULT_MAX_ENVELOPE_BYTES) {
    throw new RangeError('Provider Vault envelope exceeds its size limit.');
  }
  return envelope;
}

export function decryptProviderVaultSecrets(
  ownerId: string,
  documentId: string,
  rawEnvelope: unknown,
  keyring: ProviderVaultKeyring,
): ProviderVaultSecrets {
  assertIdentity(ownerId, documentId);
  if (!isPlainRecord(rawEnvelope) ||
      rawEnvelope.schemaVersion !== PROVIDER_VAULT_SCHEMA_VERSION ||
      rawEnvelope.ownerId !== ownerId ||
      rawEnvelope.documentId !== documentId ||
      typeof rawEnvelope.keyId !== 'string' ||
      !KEY_ID_PATTERN.test(rawEnvelope.keyId) ||
      rawEnvelope.algorithm !== PROVIDER_VAULT_ALGORITHM ||
      typeof rawEnvelope.iv !== 'string' ||
      typeof rawEnvelope.ciphertext !== 'string' ||
      typeof rawEnvelope.tag !== 'string' ||
      Buffer.byteLength(JSON.stringify(rawEnvelope), 'utf8') > PROVIDER_VAULT_MAX_ENVELOPE_BYTES) {
    throw new TypeError('Provider Vault envelope is invalid or belongs to another owner.');
  }
  const key = keyring.keys.get(rawEnvelope.keyId);
  if (!key || key.length !== 32) throw new TypeError('Provider Vault decryption key is unavailable.');
  const iv = decodeCanonicalBase64(rawEnvelope.iv, 12);
  const tag = decodeCanonicalBase64(rawEnvelope.tag, 16);
  if (rawEnvelope.ciphertext.length > Math.ceil(PROVIDER_VAULT_MAX_SECRET_BYTES / 3) * 4 + 4) {
    throw new RangeError('Provider Vault ciphertext exceeds its size limit.');
  }
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(rawEnvelope.ciphertext)) {
    throw new TypeError('Provider Vault ciphertext encoding is invalid.');
  }
  const ciphertext = Buffer.from(rawEnvelope.ciphertext, 'base64');
  if (ciphertext.toString('base64') !== rawEnvelope.ciphertext ||
      ciphertext.byteLength > PROVIDER_VAULT_MAX_SECRET_BYTES) {
    throw new TypeError('Provider Vault ciphertext length or encoding is invalid.');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  decipher.setAAD(buildAad(ownerId, documentId, rawEnvelope.keyId));
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  if (plaintext.byteLength > PROVIDER_VAULT_MAX_SECRET_BYTES) {
    throw new RangeError('Provider Vault plaintext exceeds its size limit.');
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(plaintext.toString('utf8'));
  } catch {
    throw new TypeError('Provider Vault plaintext is malformed.');
  }
  return normalizeSecrets(decoded).secrets;
}
