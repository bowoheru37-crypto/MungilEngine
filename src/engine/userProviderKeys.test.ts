import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UserProviderKeyVaultManager,
  createDefaultUserProviderVaultData,
  sanitizeProviderKeyInput,
  type UserProviderVaultData,
  type UserProviderVaultTransport,
} from './userProviderKeys';
import {
  backendFetchOnce,
  fetchWithBackendFailover,
  resetBackendFailoverState,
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
