import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import {
  decryptProviderSecrets,
  encryptProviderSecrets,
  parseProviderVaultKeyring,
  ProviderVaultCryptoError,
} from './providerVaultCrypto.ts';
import {
  createProductionProviderVaultStore,
  ProviderVaultConcurrencyError,
  ProviderVaultStoreUnavailableError,
  UpstashProviderVaultServerStore,
} from './providerVaultStore.ts';

function createStatefulUpstashFetchMock(options: { failNext?: () => Response | Error | null } = {}) {
  const kv = new Map<string, string>();
  const seenKeys: string[] = [];

  const fetchMock: typeof fetch = async (_input, init) => {
    const failure = options.failNext?.();
    if (failure instanceof Error) throw failure;
    if (failure) return failure;

    const command = JSON.parse(String(init?.body ?? '[]')) as unknown[];
    const op = String(command[0] ?? '').toUpperCase();

    if (op === 'PING') {
      return new Response(JSON.stringify({ result: 'PONG' }), { status: 200 });
    }
    if (op === 'GET') {
      const key = String(command[1] ?? '');
      seenKeys.push(key);
      return new Response(JSON.stringify({ result: kv.get(key) ?? null }), { status: 200 });
    }
    if (op === 'DEL') {
      const key = String(command[1] ?? '');
      seenKeys.push(key);
      const existed = kv.delete(key);
      return new Response(JSON.stringify({ result: existed ? 1 : 0 }), { status: 200 });
    }
    if (op === 'EVAL') {
      // EVAL script 1 key expectedMode expectedUpdatedAt nextJson
      const key = String(command[3] ?? '');
      seenKeys.push(key);
      const expectedMode = String(command[4] ?? 'any');
      const expectedUpdatedAt = String(command[5] ?? '');
      const nextJson = String(command[6] ?? '');

      if (expectedMode === 'match') {
        const existingRaw = kv.get(key);
        if (!existingRaw) {
          if (expectedUpdatedAt !== '') {
            return new Response(JSON.stringify({ result: -1 }), { status: 200 });
          }
        } else {
          let existingObj: Record<string, unknown>;
          try {
            existingObj = JSON.parse(existingRaw) as Record<string, unknown>;
          } catch {
            return new Response(JSON.stringify({ result: -2 }), { status: 200 });
          }
          const actualUpdatedAt = typeof existingObj.updatedAt === 'string' ? existingObj.updatedAt : '';
          if (expectedUpdatedAt === '' || actualUpdatedAt !== expectedUpdatedAt) {
            return new Response(JSON.stringify({ result: -1 }), { status: 200 });
          }
        }
      }
      kv.set(key, nextJson);
      return new Response(JSON.stringify({ result: 1 }), { status: 200 });
    }

    return new Response(JSON.stringify({ error: 'Unsupported mock command' }), { status: 400 });
  };

  return { kv, seenKeys, fetchMock };
}

test('UpstashProviderVaultServerStore validates HTTPS endpoint and token config', () => {
  assert.throws(
    () => new UpstashProviderVaultServerStore({ url: 'http://redis.example.com', token: '0123456789abcdef' }),
    /HTTPS/,
  );
  assert.throws(
    () => new UpstashProviderVaultServerStore({ url: 'https://user:pass@redis.example.com', token: '0123456789abcdef' }),
    /HTTPS/,
  );
  assert.throws(
    () => new UpstashProviderVaultServerStore({ url: 'https://redis.example.com?bad=1', token: '0123456789abcdef' }),
    /HTTPS/,
  );
  assert.throws(
    () => new UpstashProviderVaultServerStore({ url: 'https://redis.example.com', token: 'short' }),
    /token is invalid/,
  );

  assert.equal(createProductionProviderVaultStore({}), null);
  assert.throws(
    () => createProductionProviderVaultStore({ MUNGIL_REDIS_REST_URL: 'https://redis.example.com' }),
    /Both MUNGIL_REDIS_REST_URL/,
  );
  const created = createProductionProviderVaultStore({
    MUNGIL_REDIS_REST_URL: 'https://redis.example.com',
    MUNGIL_REDIS_REST_TOKEN: '0123456789abcdef_valid',
  });
  assert.ok(created instanceof UpstashProviderVaultServerStore);
  assert.equal(created.mode, 'upstash-redis');
});

test('UpstashProviderVaultServerStore hashes owner keys, enforces CAS concurrency, and survives instance restart', async () => {
  const mock = createStatefulUpstashFetchMock();
  const keyring = parseProviderVaultKeyring(JSON.stringify({
    activeKeyId: 'k1',
    keys: { k1: randomBytes(32).toString('base64') },
  }));

  const storeA = new UpstashProviderVaultServerStore({
    url: 'https://redis.example.com',
    token: '0123456789abcdef_vault_token',
    fetchImpl: mock.fetchMock,
  });

  assert.equal(await storeA.ping(), true);
  assert.equal(await storeA.getEnvelope('firebase_uid_alice'), null);

  const env1 = encryptProviderSecrets({
    ownerId: 'firebase_uid_alice',
    keyring,
    secrets: { geminiApiKey: 'AIzaUpstashVaultSecretKey123' },
    nowIso: '2026-12-18T01:00:00.000Z',
  });

  // First create with expectedUpdatedAt: null succeeds
  await storeA.putEnvelope('firebase_uid_alice', env1, { expectedUpdatedAt: null });

  // Double-create race fails closed with 409 ProviderVaultConcurrencyError
  await assert.rejects(
    storeA.putEnvelope('firebase_uid_alice', env1, { expectedUpdatedAt: null }),
    ProviderVaultConcurrencyError,
  );

  // Stored Redis key never exposes plaintext Firebase UID and value never exposes plaintext API key
  assert.ok(mock.seenKeys.every((k) => !k.includes('firebase_uid_alice')));
  const storedRaw = Array.from(mock.kv.values())[0] ?? '';
  assert.equal(storedRaw.includes('AIzaUpstashVaultSecretKey123'), false);

  // Simulated restart: fresh store instance reads, verifies structure, and decrypts
  const storeB = new UpstashProviderVaultServerStore({
    url: 'https://redis.example.com',
    token: '0123456789abcdef_vault_token',
    fetchImpl: mock.fetchMock,
  });
  const loaded = await storeB.getEnvelope('firebase_uid_alice');
  assert.ok(loaded);
  const decrypted = decryptProviderSecrets({
    envelope: loaded,
    expectedOwnerId: 'firebase_uid_alice',
    keyring,
  });
  assert.equal(decrypted.secrets.geminiApiKey, 'AIzaUpstashVaultSecretKey123');

  // Matching expectedUpdatedAt succeeds; stale writer gets 409
  const env2 = encryptProviderSecrets({
    ownerId: 'firebase_uid_alice',
    keyring,
    secrets: { geminiApiKey: 'AIzaUpstashVaultSecretKey999' },
    nowIso: '2026-12-18T02:00:00.000Z',
    createdAtIso: env1.createdAt,
  });
  await storeB.putEnvelope('firebase_uid_alice', env2, { expectedUpdatedAt: env1.updatedAt });
  await assert.rejects(
    storeA.putEnvelope('firebase_uid_alice', env2, { expectedUpdatedAt: env1.updatedAt }),
    ProviderVaultConcurrencyError,
  );

  // Delete removes record cleanly
  assert.equal(await storeB.deleteEnvelope('firebase_uid_alice'), true);
  assert.equal(await storeB.deleteEnvelope('firebase_uid_alice'), false);
  assert.equal(await storeB.getEnvelope('firebase_uid_alice'), null);
});

test('UpstashProviderVaultServerStore fails closed on Redis outage, tampered records, and invalid owner IDs', async () => {
  let injectFailure: Response | Error | null = null;
  const mock = createStatefulUpstashFetchMock({ failNext: () => injectFailure });
  const keyring = parseProviderVaultKeyring(JSON.stringify({
    activeKeyId: 'k1',
    keys: { k1: randomBytes(32).toString('base64') },
  }));
  const store = new UpstashProviderVaultServerStore({
    url: 'https://redis.example.com',
    token: '0123456789abcdef_vault_token',
    fetchImpl: mock.fetchMock,
  });

  const env = encryptProviderSecrets({
    ownerId: 'firebase_uid_alice',
    keyring,
    secrets: { groqApiKey: 'gsk_upstash_fail_closed_key' },
  });
  await store.putEnvelope('firebase_uid_alice', env, { expectedUpdatedAt: null });

  // Outage HTTP 503 throws ProviderVaultStoreUnavailableError
  injectFailure = new Response('service down', { status: 503 });
  await assert.rejects(store.getEnvelope('firebase_uid_alice'), ProviderVaultStoreUnavailableError);

  // Network error fails closed and ping reports false
  injectFailure = new Error('connect ECONNREFUSED');
  await assert.rejects(store.putEnvelope('firebase_uid_alice', env), ProviderVaultStoreUnavailableError);
  assert.equal(await store.ping(), false);
  injectFailure = null;

  // Tampered ownerId inside stored JSON fails closed with VAULT_OWNER_MISMATCH
  const [redisKey, rawEnvelope] = Array.from(mock.kv.entries())[0]!;
  const tampered = { ...(JSON.parse(rawEnvelope) as Record<string, unknown>), ownerId: 'firebase_uid_bob' };
  mock.kv.set(redisKey, JSON.stringify(tampered));
  await assert.rejects(
    store.getEnvelope('firebase_uid_alice'),
    (err) => err instanceof ProviderVaultCryptoError && err.code === 'VAULT_OWNER_MISMATCH',
  );

  // Invalid ownerId rejected locally before Redis call
  await assert.rejects(
    store.getEnvelope('../bad-owner'),
    (err) => err instanceof ProviderVaultCryptoError && err.code === 'VAULT_INVALID_OWNER',
  );
});
