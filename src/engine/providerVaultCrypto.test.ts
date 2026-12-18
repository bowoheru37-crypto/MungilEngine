import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decryptProviderVaultSecrets,
  encryptProviderVaultSecrets,
  parseProviderVaultKeyring,
  type ProviderVaultEnvelopeV1,
} from './providerVaultCrypto.ts';

function makeKeyring() {
  return parseProviderVaultKeyring(JSON.stringify({
    schemaVersion: 1,
    activeKeyId: 'k1',
    keys: { k1: Buffer.alloc(32, 7).toString('base64') },
  }));
}

test('Provider Vault accepts plain null-prototype records and rejects custom prototypes', () => {
  const keyring = makeKeyring();
  const nullPrototypeSecrets = Object.assign(Object.create(null) as Record<string, unknown>, {
    geminiApiKey: 'null-prototype-secret',
  });
  const envelope = encryptProviderVaultSecrets('uid_1', 'uid_1', nullPrototypeSecrets, keyring);
  assert.deepEqual(decryptProviderVaultSecrets('uid_1', 'uid_1', envelope, keyring), {
    geminiApiKey: 'null-prototype-secret',
  });

  class CustomSecretRecord {
    geminiApiKey = 'custom-prototype-secret';
  }
  assert.throws(() => encryptProviderVaultSecrets('uid_1', 'uid_1', new CustomSecretRecord(), keyring));
});

test('Provider Vault AES-256-GCM round-trips allowlisted secrets', () => {
  const keyring = makeKeyring();
  const secrets = {
    geminiApiKey: 'gemini-secret',
    groqApiKey: 'groq-secret',
    cloudflareApiToken: 'cf-secret',
    cloudflareAccountId: 'account_123-abc',
    braveApiKey: 'brave-secret',
    lmStudioApiToken: 'legacy-lm-token',
  };
  const envelope = encryptProviderVaultSecrets('firebase_uid_1', 'firebase_uid_1', secrets, keyring);
  assert.equal(envelope.algorithm, 'A256GCM');
  assert.equal(envelope.iv.length, 16);
  assert.deepEqual(
    decryptProviderVaultSecrets('firebase_uid_1', 'firebase_uid_1', envelope, keyring),
    secrets,
  );
});

test('Provider Vault uses a fresh nonce for every encryption', () => {
  const keyring = makeKeyring();
  const first = encryptProviderVaultSecrets('uid_1', 'uid_1', { geminiApiKey: 'same' }, keyring);
  const second = encryptProviderVaultSecrets('uid_1', 'uid_1', { geminiApiKey: 'same' }, keyring);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ciphertext, second.ciphertext);
});

test('Provider Vault binds ciphertext to owner and document identity', () => {
  const keyring = makeKeyring();
  const envelope = encryptProviderVaultSecrets('uid_1', 'uid_1', { geminiApiKey: 'secret' }, keyring);
  assert.throws(() => decryptProviderVaultSecrets('uid_2', 'uid_1', envelope, keyring));
  assert.throws(() => decryptProviderVaultSecrets('uid_1', 'uid_2', envelope, keyring));
});

test('Provider Vault rejects modified ciphertext and authentication tags', () => {
  const keyring = makeKeyring();
  const envelope = encryptProviderVaultSecrets('uid_1', 'uid_1', { groqApiKey: 'secret' }, keyring);
  const changedCiphertextBytes = Buffer.from(envelope.ciphertext, 'base64');
  changedCiphertextBytes[0] = changedCiphertextBytes[0]! ^ 1;
  const changedCiphertext: ProviderVaultEnvelopeV1 = {
    ...envelope,
    ciphertext: changedCiphertextBytes.toString('base64'),
  };
  const changedTag: ProviderVaultEnvelopeV1 = {
    ...envelope,
    tag: Buffer.alloc(16, 9).toString('base64'),
  };
  assert.throws(() => decryptProviderVaultSecrets('uid_1', 'uid_1', changedCiphertext, keyring));
  assert.throws(() => decryptProviderVaultSecrets('uid_1', 'uid_1', changedTag, keyring));
  assert.throws(() => decryptProviderVaultSecrets('uid_1', 'uid_1', { ...envelope, extra: 'unexpected' }, keyring));
});

test('Provider Vault rejects unknown fields, controls, and oversized values', () => {
  const keyring = makeKeyring();
  assert.throws(() => encryptProviderVaultSecrets('uid_1', 'uid_1', { arbitrary: 'secret' }, keyring));
  assert.throws(() => encryptProviderVaultSecrets('uid_1', 'uid_1', { geminiApiKey: 'bad\nvalue' }, keyring));
  assert.throws(() => encryptProviderVaultSecrets('uid_1', 'uid_1', { geminiApiKey: 'x'.repeat(513) }, keyring));
  assert.throws(() => encryptProviderVaultSecrets('uid_1', 'uid_1', { cloudflareAccountId: 'invalid/account' }, keyring));
});

test('Provider Vault keyring parser rejects malformed and missing active keys', () => {
  assert.throws(() => parseProviderVaultKeyring('{'));
  assert.throws(() => parseProviderVaultKeyring(JSON.stringify({ schemaVersion: 1, activeKeyId: 'k1', keys: { k1: Buffer.alloc(32, 1).toString('base64') }, unexpected: true })));
  assert.throws(() => parseProviderVaultKeyring(JSON.stringify({
    schemaVersion: 1,
    activeKeyId: 'missing',
    keys: { old: Buffer.alloc(32, 1).toString('base64') },
  })));
  assert.throws(() => parseProviderVaultKeyring(JSON.stringify({
    schemaVersion: 1,
    activeKeyId: 'k1',
    keys: { k1: Buffer.alloc(31, 1).toString('base64') },
  })));
});

test('Provider Vault decrypts with a retained non-active key during rotation', () => {
  const oldKey = Buffer.alloc(32, 3);
  const activeKey = Buffer.alloc(32, 4);
  const oldRing = parseProviderVaultKeyring(JSON.stringify({
    schemaVersion: 1,
    activeKeyId: 'old',
    keys: { old: oldKey.toString('base64') },
  }));
  const envelope = encryptProviderVaultSecrets('uid_1', 'uid_1', { metaApiKey: 'legacy-key' }, oldRing);
  const rotatedRing = parseProviderVaultKeyring(JSON.stringify({
    schemaVersion: 1,
    activeKeyId: 'active',
    keys: { old: oldKey.toString('base64'), active: activeKey.toString('base64') },
  }));
  assert.deepEqual(
    decryptProviderVaultSecrets('uid_1', 'uid_1', envelope, rotatedRing),
    { metaApiKey: 'legacy-key' },
  );
  const nextEnvelope = encryptProviderVaultSecrets('uid_1', 'uid_1', { metaApiKey: 'new-key' }, rotatedRing);
  assert.equal(nextEnvelope.keyId, 'active');
});
