import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UserProviderKeyVaultManager,
  VALID_PREFERRED_IMAGE_PROVIDERS,
  USER_PROVIDER_KEY_FIELDS,
  createDefaultUserProviderVaultData,
  sanitizeUserProviderVaultData,
  sanitizeProviderKeyInput,
  type ServerProviderVaultSummary,
  type ServerProviderVaultTransport,
  type UserProviderVaultData,
  type UserProviderVaultTransport,
} from './userProviderKeys';
import {
  backendFetchOnce,
  fetchWithBackendFailover,
  resetBackendFailoverState,
  setBackendAuthTokenProvider,
} from './backendConfig';

test('sanitizeProviderKeyInput strips CRLF/control chars and enforces field bounds', () => {
  assert.equal(sanitizeProviderKeyInput('  AIzaTestKey123456789\r\n ', 'geminiApiKey'), 'AIzaTestKey123456789');
  assert.equal(sanitizeProviderKeyInput('cf_acct-01\x00bad', 'cloudflareAccountId'), 'cf_acct-01bad');
  assert.equal(sanitizeProviderKeyInput('a'.repeat(700), 'groqApiKey'), '');
  assert.equal(sanitizeProviderKeyInput(12345, 'groqApiKey'), '');
});

test('UserProviderKeyVaultManager isolates per-UID memory, wipes on sign-out, and merges session drafts on first login', async () => {
  const remoteDb = new Map<string, UserProviderVaultData>();
  const aliceSeed = createDefaultUserProviderVaultData();
  aliceSeed.keys.geminiApiKey = 'AIzaAlicePersonalGeminiKey999';
  aliceSeed.keys.groqApiKey = 'gsk_alice_personal_groq_key';
  remoteDb.set('uid-alice', aliceSeed);

  const bobSeed = createDefaultUserProviderVaultData();
  bobSeed.preferUserKeys = false;
  bobSeed.preferredTextProvider = 'cerebras';
  bobSeed.keys.cerebrasApiKey = 'csk_bob_personal_cerebras_key';
  remoteDb.set('uid-bob', bobSeed);

  const transport: UserProviderVaultTransport = {
    async fetchVault(uid) {
      return remoteDb.get(uid) ?? null;
    },
    async saveVault(uid, data) {
      remoteDb.set(uid, structuredClone(data));
    },
    async clearVault(uid) {
      remoteDb.delete(uid);
    },
  };

  const vault = new UserProviderKeyVaultManager();
  vault.setTransport(transport);

  // User saves a draft key while not yet signed in
  await vault.saveVault({ keys: { mistralApiKey: 'mistral_session_draft_123' } });
  assert.equal(vault.getSnapshot().keys.mistralApiKey, 'mistral_session_draft_123');

  // Alice signs in -> loads Alice's cloud keys AND merges session draft into empty cloud slot
  await vault.setUser({ uid: 'uid-alice', displayName: 'Alice', email: 'alice@example.com', photoUrl: null });
  let snap = vault.getSnapshot();
  assert.equal(snap.user?.uid, 'uid-alice');
  assert.equal(snap.keys.geminiApiKey, 'AIzaAlicePersonalGeminiKey999');
  assert.equal(snap.keys.groqApiKey, 'gsk_alice_personal_groq_key');
  assert.equal(snap.keys.mistralApiKey, 'mistral_session_draft_123');
  assert.equal(snap.hasPersonalGeminiKey, true);
  assert.equal(remoteDb.get('uid-alice')?.keys.mistralApiKey, 'mistral_session_draft_123');

  // Bob signs in directly (account switch) -> Alice keys strictly discarded, never leaked to Bob
  await vault.setUser({ uid: 'uid-bob', displayName: 'Bob', email: 'bob@example.com', photoUrl: null });
  snap = vault.getSnapshot();
  assert.equal(snap.user?.uid, 'uid-bob');
  assert.equal(snap.preferUserKeys, false);
  assert.equal(snap.preferredTextProvider, 'cerebras');
  assert.equal(snap.keys.geminiApiKey, '');
  assert.equal(snap.keys.groqApiKey, '');
  assert.equal(snap.keys.mistralApiKey, '');
  assert.equal(snap.keys.cerebrasApiKey, 'csk_bob_personal_cerebras_key');

  // Sign-out wipes memory cleanly
  await vault.setUser(null);
  snap = vault.getSnapshot();
  assert.equal(snap.user, null);
  assert.equal(snap.hasPersonalGeminiKey, false);
  assert.deepEqual(snap.configuredProviders, []);
  assert.equal(snap.keys.cerebrasApiKey, '');
});

test('buildHeadersForRoute scopes user keys strictly to AI/Media routes and preserves caller headers', async () => {
  const vault = new UserProviderKeyVaultManager();
  await vault.saveVault({
    preferUserKeys: true,
    preferredTextProvider: 'cerebras',
    keys: {
      geminiApiKey: 'AIzaUserRouteTestKey987654',
      cerebrasApiKey: 'csk_user_cerebras_key_999',
      braveApiKey: 'BSA_user_brave_key_123456',
      metaApiKey: 'meta_user_muse_key_123456',
    },
  });

  // Never attach AI keys to non-AI routes
  assert.deepEqual(vault.buildHeadersForRoute('/api/health'), {});
  assert.deepEqual(vault.buildHeadersForRoute('/api/diagnostics/logs'), {});

  // Gemini image & video routes receive personal Gemini key only
  const geminiHeaders = vault.buildHeadersForRoute('/api/images/gemini');
  assert.equal(geminiHeaders['X-Mungil-Gemini-Key'], 'AIzaUserRouteTestKey987654');
  assert.equal(geminiHeaders['X-Mungil-Search-Key'], undefined);
  assert.equal(geminiHeaders['X-Mungil-Provider-Keys'], undefined);

  // Brave web search receives search key
  const searchHeaders = vault.buildHeadersForRoute('/api/ai/web/search');
  assert.equal(searchHeaders['X-Mungil-Search-Key'], 'BSA_user_brave_key_123456');
  assert.equal(searchHeaders['X-Mungil-Gemini-Key'], undefined);

  // Prompt director receives compact vault JSON + preferred text provider override
  const directorHeaders = vault.buildHeadersForRoute('/api/ai/prompt-director');
  assert.equal(directorHeaders['X-Mungil-AI-Provider'], 'cerebras');
  assert.equal(directorHeaders['X-Mungil-AI-Key'], 'csk_user_cerebras_key_999');
  const parsedVault = JSON.parse(directorHeaders['X-Mungil-Provider-Keys']!) as Record<string, string>;
  assert.equal(parsedVault.geminiApiKey, 'AIzaUserRouteTestKey987654');
  assert.equal(parsedVault.cerebrasApiKey, 'csk_user_cerebras_key_999');
});

test('backendFetch helpers do not attach vault headers when empty and preserve caller explicit headers', async () => {
  resetBackendFailoverState();
  const observedHeaders: Array<Record<string, string>> = [];
  const fakeFetch: typeof fetch = async (_input, init) => {
    const h = new Headers(init?.headers);
    const out: Record<string, string> = {};
    h.forEach((v, k) => { out[k] = v; });
    observedHeaders.push(out);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  await fetchWithBackendFailover('/api/images/gemini', {
    method: 'POST',
    headers: { 'x-mungil-gemini-key': 'AIzaExplicitCallerOverride1234' },
  }, {
    primaryBaseUrl: 'https://primary.example.com',
    fetchImpl: fakeFetch,
  });

  await backendFetchOnce('/api/ai/health', { method: 'GET' }, {
    baseUrl: 'https://primary.example.com',
    fetchImpl: fakeFetch,
  });

  assert.equal(observedHeaders[0]!['x-mungil-gemini-key'], 'AIzaExplicitCallerOverride1234');
  assert.equal(observedHeaders[1]!['x-mungil-gemini-key'], undefined);
  assert.equal(observedHeaders[1]!['x-mungil-provider-keys'], undefined);
});

test('ServerProviderVaultTransport never keeps secrets in browser snapshot, omits secret headers, and preserves omitted fields on save', async () => {
  let storedSummary: ServerProviderVaultSummary = {
    hasVault: true,
    preferences: {
      preferUserKeys: true,
      preferredTextProvider: 'groq',
      preferredImageProvider: 'google-gemini',
    },
    configuredProviders: ['google-gemini', 'groq'],
    configuredFields: ['geminiApiKey', 'groqApiKey'],
    hasPersonalGeminiKey: true,
    updatedAt: '2026-12-18T00:00:00.000Z',
  };
  const capturedPayloads: Array<{ secrets: Record<string, string>; preferUserKeys: boolean }> = [];

  const serverTransport: ServerProviderVaultTransport = {
    mode: 'server-metadata',
    async fetchMetadata() {
      return storedSummary;
    },
    async savePartial(_uid, payload) {
      capturedPayloads.push({
        secrets: payload.secrets as Record<string, string>,
        preferUserKeys: payload.preferences.preferUserKeys,
      });
      const addedFields = Object.keys(payload.secrets) as Array<keyof UserProviderVaultData['keys']>;
      const mergedFields = Array.from(new Set([...storedSummary.configuredFields, ...addedFields]));
      const mergedProviders = Array.from(
        new Set([
          ...storedSummary.configuredProviders,
          ...(payload.secrets.cerebrasApiKey ? ['cerebras'] : []),
        ]),
      );
      storedSummary = {
        ...storedSummary,
        preferences: payload.preferences,
        configuredFields: mergedFields,
        configuredProviders: mergedProviders,
        hasPersonalGeminiKey: mergedFields.includes('geminiApiKey'),
      };
      return storedSummary;
    },
    async removeProvider(_uid, providerId) {
      storedSummary = {
        ...storedSummary,
        configuredProviders: storedSummary.configuredProviders.filter((id) => id !== providerId),
        configuredFields: providerId === 'groq'
          ? storedSummary.configuredFields.filter((f) => f !== 'groqApiKey')
          : storedSummary.configuredFields,
      };
      return storedSummary;
    },
    async clearVault() {
      storedSummary = {
        hasVault: false,
        preferences: { preferUserKeys: true, preferredTextProvider: 'auto', preferredImageProvider: 'auto' },
        configuredProviders: [],
        configuredFields: [],
        hasPersonalGeminiKey: false,
        updatedAt: '2026-12-18T00:01:00.000Z',
      };
      return storedSummary;
    },
  };

  const vault = new UserProviderKeyVaultManager();
  vault.setServerTransport(serverTransport);
  await vault.setUser({ uid: 'uid-alice', displayName: 'Alice', email: 'alice@example.com', photoUrl: null });

  let snap = vault.getSnapshot();
  assert.equal(snap.serverVaultActive, true);
  assert.equal(snap.hasPersonalGeminiKey, true);
  assert.deepEqual(snap.configuredProviders, ['google-gemini', 'groq']);
  assert.deepEqual(snap.configuredFields, ['geminiApiKey', 'groqApiKey']);
  // Secrets MUST NEVER rehydrate into snapshot.keys
  assert.equal(snap.keys.geminiApiKey, '');
  assert.equal(snap.keys.groqApiKey, '');
  // Legacy X-Mungil-* secret headers MUST NEVER be emitted in server-vault mode
  assert.deepEqual(vault.buildHeadersForRoute('/api/images/gemini'), {});
  assert.deepEqual(vault.buildHeadersForRoute('/api/ai/prompt-director'), {});
  assert.deepEqual(vault.buildHeadersForRoute('/api/ai/web/search'), {});
  assert.deepEqual(vault.buildHeadersForRoute('/v1/generations'), {});

  // Blank secret fields on save leave existing server keys intact
  const savePrefRes = await vault.saveVault({
    preferUserKeys: false,
    preferredTextProvider: 'groq',
    keys: { geminiApiKey: '', groqApiKey: '' },
  });
  assert.equal(savePrefRes.ok, true);
  assert.deepEqual(capturedPayloads[0], { secrets: {}, preferUserKeys: false });

  // Saving a new provider keeps snapshot.keys empty while updating metadata
  const addCerebrasRes = await vault.saveVault({
    keys: { cerebrasApiKey: 'csk_new_server_vault_key_123' },
  });
  assert.equal(addCerebrasRes.ok, true);
  snap = vault.getSnapshot();
  assert.equal(snap.keys.cerebrasApiKey, '');
  assert.equal(snap.configuredProviders.includes('cerebras'), true);
  assert.equal(snap.configuredFields.includes('cerebrasApiKey'), true);

  // Removing a single provider removes only that provider
  const rmRes = await vault.removeProvider('groq');
  assert.equal(rmRes.ok, true);
  snap = vault.getSnapshot();
  assert.equal(snap.configuredProviders.includes('groq'), false);
  assert.equal(snap.configuredProviders.includes('google-gemini'), true);

  // Clearing removes all keys
  const clearRes = await vault.clearAllKeys();
  assert.equal(clearRes.ok, true);
  snap = vault.getSnapshot();
  assert.deepEqual(snap.configuredProviders, []);
  assert.equal(snap.hasPersonalGeminiKey, false);
});

test('setBackendAuthTokenProvider attaches Bearer token only to protected app routes and preserves explicit Authorization', async () => {
  resetBackendFailoverState();
  const observed: Array<{ url: string; auth: string | null }> = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    observed.push({ url: String(input), auth: headers.get('authorization') });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  setBackendAuthTokenProvider(async () => 'firebase.id.token.test');
  try {
    await fetchWithBackendFailover('/api/images/gemini', { method: 'POST' }, {
      primaryBaseUrl: 'https://primary.example.com',
      fetchImpl: fakeFetch,
    });
    await fetchWithBackendFailover('/api/user/provider-vault', { method: 'GET' }, {
      primaryBaseUrl: 'https://primary.example.com',
      fetchImpl: fakeFetch,
    });
    await fetchWithBackendFailover('/api/health', { method: 'GET' }, {
      primaryBaseUrl: 'https://primary.example.com',
      fetchImpl: fakeFetch,
    });
    await backendFetchOnce('/api/ai/prompt-director', {
      method: 'POST',
      headers: { Authorization: 'Bearer explicit.override.token' },
    }, {
      baseUrl: 'https://primary.example.com',
      fetchImpl: fakeFetch,
    });

    assert.equal(observed[0]?.auth, 'Bearer firebase.id.token.test');
    assert.equal(observed[1]?.auth, 'Bearer firebase.id.token.test');
    assert.equal(observed[2]?.auth, null);
    assert.equal(observed[3]?.auth, 'Bearer explicit.override.token');
  } finally {
    setBackendAuthTokenProvider(null);
  }
});


test('Pollinations preference is accepted without adding its server secret to personal vault keys', () => {
  assert.ok(VALID_PREFERRED_IMAGE_PROVIDERS.includes('pollinations-ai'));
  assert.equal(USER_PROVIDER_KEY_FIELDS.some((field) => field.toLowerCase().includes('pollinations')), false);
  const defaults = createDefaultUserProviderVaultData();
  const result = sanitizeUserProviderVaultData({ ...defaults, preferredImageProvider: 'pollinations-ai' });
  assert.equal(result.preferredImageProvider, 'pollinations-ai');
});
