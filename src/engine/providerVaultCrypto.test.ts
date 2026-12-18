import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import {
  decryptProviderSecrets,
  encryptProviderSecrets,
  parseLegacyPlaintextProviderVault,
  parseProviderVaultKeyring,
  ProviderVaultCryptoError,
  resolveScopedEnvFromDecryptedSecrets,
  rotateProviderVaultEnvelope,
  summarizeProviderVaultMetadata,
  validateStrictProviderSecretsMap,
  verifyDecryptedProviderSecretsMatch,
} from './providerVaultCrypto.ts';

function makeB64Key(byteFill?: number): string {
  const buf = byteFill === undefined ? randomBytes(32) : Buffer.alloc(32, byteFill);
  return buf.toString('base64');
}

test('parseProviderVaultKeyring validates active key, 32-byte lengths, and rejects malformed configs', () => {
  const k1 = makeB64Key(0x11);
  const k2 = makeB64Key(0x22);
  const keyring = parseProviderVaultKeyring(JSON.stringify({
    activeKeyId: 'k2',
    keys: { k1, k2 },
  }));
  assert.equal(keyring.activeKeyId, 'k2');
  assert.equal(keyring.keys.size, 2);
  assert.equal(keyring.keys.get('k2')?.byteLength, 32);

  assert.throws(() => parseProviderVaultKeyring(undefined), ProviderVaultCryptoError);
  assert.throws(() => parseProviderVaultKeyring('not-json'), ProviderVaultCryptoError);
  assert.throws(
    () => parseProviderVaultKeyring(JSON.stringify({ activeKeyId: 'missing', keys: { k1 } })),
    ProviderVaultCryptoError,
  );
  assert.throws(
    () => parseProviderVaultKeyring(JSON.stringify({ activeKeyId: 'k1', keys: { k1: Buffer.alloc(16, 1).toString('base64') } })),
    ProviderVaultCryptoError,
  );
});

test('AES-256-GCM envelope round-trip uses random IV, binds AAD, and preserves inert lmStudioApiToken', () => {
  const keyring = parseProviderVaultKeyring(JSON.stringify({
    activeKeyId: 'v1',
    keys: { v1: makeB64Key(0x4a) },
  }));

  const secrets = validateStrictProviderSecretsMap({
    geminiApiKey: 'AIzaTestVaultGeminiKey123456',
    groqApiKey: 'gsk_test_vault_groq_key_123',
    cloudflareApiToken: 'cf_token_test_123',
    cloudflareAccountId: 'acct_012345',
    lmStudioApiToken: 'legacy_lm_token_keep_inert',
  });

  const envA = encryptProviderSecrets({
    ownerId: 'firebase_uid_alice',
    keyring,
    secrets,
    preferences: {
      preferUserKeys: true,
      preferredTextProvider: 'groq',
      preferredImageProvider: 'google-gemini',
    },
    nowIso: '2026-12-18T00:00:00.000Z',
  });

  const envB = encryptProviderSecrets({
    ownerId: 'firebase_uid_alice',
    keyring,
    secrets,
    preferences: {
      preferUserKeys: true,
      preferredTextProvider: 'groq',
      preferredImageProvider: 'google-gemini',
    },
    nowIso: '2026-12-18T00:00:01.000Z',
  });

  assert.notEqual(envA.secrets.iv, envB.secrets.iv);
  assert.notEqual(envA.secrets.ciphertext, envB.secrets.ciphertext);

  const decrypted = decryptProviderSecrets({
    envelope: envA,
    expectedOwnerId: 'firebase_uid_alice',
    keyring,
  });

  assert.equal(verifyDecryptedProviderSecretsMatch(secrets, decrypted.secrets), true);
  assert.equal(decrypted.secrets.geminiApiKey, 'AIzaTestVaultGeminiKey123456');
  assert.equal(decrypted.secrets.lmStudioApiToken, 'legacy_lm_token_keep_inert');

  // Metadata summary never exposes ciphertext, IV, tag, keyId, or secrets.
  const metadata = summarizeProviderVaultMetadata({
    ownerId: 'firebase_uid_alice',
    envelope: envA,
    secrets: decrypted.secrets,
  });
  const serializedMeta = JSON.stringify(metadata);
  assert.equal(metadata.hasVault, true);
  assert.equal(metadata.hasPersonalGeminiKey, true);
  assert.ok(metadata.configuredProviders.includes('google-gemini'));
  assert.ok(metadata.configuredProviders.includes('groq'));
  assert.equal(serializedMeta.includes('AIzaTestVaultGeminiKey123456'), false);
  assert.equal(serializedMeta.includes('legacy_lm_token_keep_inert'), false);
  assert.equal(serializedMeta.includes(envA.secrets.ciphertext), false);
  assert.equal(serializedMeta.includes(envA.secrets.iv), false);
  assert.equal(serializedMeta.includes(envA.secrets.tag), false);
  assert.equal(serializedMeta.includes('keyId'), false);

  // Route-scoped resolution must exclude inert LM Studio fields and unrequested providers.
  const scoped = resolveScopedEnvFromDecryptedSecrets({
    baseEnv: { PORT: '3000' },
    secrets: decrypted.secrets,
    preferences: decrypted.preferences,
    allowedEnvKeys: ['GEMINI_API_KEY'],
  });
  assert.equal(scoped.usedPersonalCredential, true);
  assert.equal(scoped.env.GEMINI_API_KEY, 'AIzaTestVaultGeminiKey123456');
  assert.equal(scoped.env.GROQ_API_KEY, undefined);
});

test('decryption fails closed on owner/doc AAD mismatch, ciphertext tamper, malformed IV/tag, and unknown keyId', () => {
  const k1 = makeB64Key(0x10);
  const k2 = makeB64Key(0x20);
  const keyringV1 = parseProviderVaultKeyring(JSON.stringify({
    activeKeyId: 'k1',
    keys: { k1 },
  }));
  const envelope = encryptProviderSecrets({
    ownerId: 'firebase_uid_owner',
    keyring: keyringV1,
    secrets: { geminiApiKey: 'AIzaSecretIntegrityCheck999' },
  });

  // Wrong expected owner fails AAD / owner validation.
  assert.throws(
    () => decryptProviderSecrets({ envelope, expectedOwnerId: 'firebase_uid_attacker', keyring: keyringV1 }),
    ProviderVaultCryptoError,
  );

  // Wrong docId fails GCM AAD check.
  assert.throws(
    () => decryptProviderSecrets({
      envelope,
      expectedOwnerId: 'firebase_uid_owner',
      docId: 'userProviderKeys/otherDoc',
      keyring: keyringV1,
    }),
    ProviderVaultCryptoError,
  );

  // Tampered auth tag fails GCM verification.
  const badTagBuf = Buffer.from(envelope.secrets.tag, 'base64');
  badTagBuf[0] = (badTagBuf[0]! ^ 0xff) & 0xff;
  const tamperedTagEnv = {
    ...envelope,
    secrets: { ...envelope.secrets, tag: badTagBuf.toString('base64') },
  };
  assert.throws(
    () => decryptProviderSecrets({ envelope: tamperedTagEnv, expectedOwnerId: 'firebase_uid_owner', keyring: keyringV1 }),
    ProviderVaultCryptoError,
  );

  // Malformed IV length fails closed.
  const badIvEnv = {
    ...envelope,
    secrets: { ...envelope.secrets, iv: Buffer.alloc(8, 3).toString('base64') },
  };
  assert.throws(
    () => decryptProviderSecrets({ envelope: badIvEnv, expectedOwnerId: 'firebase_uid_owner', keyring: keyringV1 }),
    ProviderVaultCryptoError,
  );

  // Unknown keyId fails closed without plaintext fallback.
  const keyringOnlyK2 = parseProviderVaultKeyring(JSON.stringify({
    activeKeyId: 'k2',
    keys: { k2 },
  }));
  assert.throws(
    () => decryptProviderSecrets({ envelope, expectedOwnerId: 'firebase_uid_owner', keyring: keyringOnlyK2 }),
    (err) => err instanceof ProviderVaultCryptoError && err.code === 'VAULT_UNKNOWN_KEY_ID' && err.status === 503,
  );
});

test('key rotation decrypts old keyId and re-encrypts with active keyId cleanly', () => {
  const k1 = makeB64Key(0x31);
  const k2 = makeB64Key(0x32);
  const keyringWrite1 = parseProviderVaultKeyring(JSON.stringify({ activeKeyId: 'k1', keys: { k1 } }));
  const keyringRotate2 = parseProviderVaultKeyring(JSON.stringify({ activeKeyId: 'k2', keys: { k1, k2 } }));
  const keyringRetired1 = parseProviderVaultKeyring(JSON.stringify({ activeKeyId: 'k2', keys: { k2 } }));

  const oldEnvelope = encryptProviderSecrets({
    ownerId: 'uid_rotator',
    keyring: keyringWrite1,
    secrets: { cerebrasApiKey: 'csk_rotate_secret_12345' },
  });

  const rotated = rotateProviderVaultEnvelope({
    envelope: oldEnvelope,
    expectedOwnerId: 'uid_rotator',
    keyring: keyringRotate2,
  });
  assert.equal(rotated.rotated, true);
  assert.equal(rotated.envelope.secrets.keyId, 'k2');

  const decryptedAfterK1Removed = decryptProviderSecrets({
    envelope: rotated.envelope,
    expectedOwnerId: 'uid_rotator',
    keyring: keyringRetired1,
  });
  assert.equal(decryptedAfterK1Removed.secrets.cerebrasApiKey, 'csk_rotate_secret_12345');
});

test('validateStrictProviderSecretsMap and parseLegacyPlaintextProviderVault reject unknown fields and control chars', () => {
  assert.throws(
    () => validateStrictProviderSecretsMap({ unknownSecret: 'val' }),
    (err) => err instanceof ProviderVaultCryptoError && err.code === 'VAULT_UNKNOWN_SECRET_FIELD',
  );
  assert.throws(
    () => validateStrictProviderSecretsMap({ geminiApiKey: 'AIzaBad\nKey' }),
    ProviderVaultCryptoError,
  );
  assert.throws(
    () => validateStrictProviderSecretsMap({ cloudflareAccountId: '../etc/passwd' }),
    ProviderVaultCryptoError,
  );
  assert.throws(
    () => parseLegacyPlaintextProviderVault({ keys: { geminiApiKey: 'AIzaOkKey123' }, unexpected: true }),
    ProviderVaultCryptoError,
  );
});
