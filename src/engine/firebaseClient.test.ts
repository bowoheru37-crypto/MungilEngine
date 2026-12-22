import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyFirestoreConnectionProbeError,
  formatGoogleSignInError,
  isValidFirebaseClientConfig,
  isVerifiedProviderVaultMigration,
  shouldUseGoogleRedirectFallback,
} from './firebaseClient.ts';

test('legacy Provider Vault data is eligible for deletion only after verified encrypted read-back', () => {
  for (const status of ['migrated', 'already-migrated', 'no-legacy-record']) {
    assert.equal(isVerifiedProviderVaultMigration({
      ok: true,
      status,
      readBackVerified: true,
    }), true);
  }

  for (const payload of [
    null,
    [],
    {},
    { ok: true, status: 'migrated', readBackVerified: false },
    { ok: false, status: 'migrated', readBackVerified: true },
    { ok: true, status: 'pending', readBackVerified: true },
    { ok: true, status: 'migrated' },
  ]) {
    assert.equal(isVerifiedProviderVaultMigration(payload), false);
  }
});

test('Google Sign-In falls back to redirect only when popup capability is unavailable', () => {
  assert.equal(shouldUseGoogleRedirectFallback(Object.assign(new Error('blocked'), { code: 'auth/popup-blocked' })), true);
  assert.equal(shouldUseGoogleRedirectFallback(Object.assign(new Error('unsupported'), {
    code: 'auth/operation-not-supported-in-this-environment',
  })), true);
  assert.equal(shouldUseGoogleRedirectFallback(Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' })), false);
  assert.equal(shouldUseGoogleRedirectFallback(new Error('unknown')), false);
  assert.equal(shouldUseGoogleRedirectFallback(null), false);
});

test('isValidFirebaseClientConfig requires projectId, apiKey, authDomain, and firestoreDatabaseId', () => {
  assert.equal(isValidFirebaseClientConfig({
    projectId: 'example-project',
    apiKey: 'dummy-test-key',
    authDomain: 'example-project.firebaseapp.com',
    firestoreDatabaseId: 'example-db',
  }), true);

  assert.equal(isValidFirebaseClientConfig({
    projectId: 'remixed-project-id',
    apiKey: 'dummy-test-key',
    authDomain: 'example-project.firebaseapp.com',
    firestoreDatabaseId: 'example-db',
  }), false);

  assert.equal(isValidFirebaseClientConfig({
    projectId: 'example-project',
    apiKey: '',
    authDomain: 'example-project.firebaseapp.com',
    firestoreDatabaseId: 'example-db',
  }), false);

  assert.equal(isValidFirebaseClientConfig({
    projectId: 'example-project',
    apiKey: 'dummy-test-key',
    authDomain: '',
    firestoreDatabaseId: 'example-db',
  }), false);

  assert.equal(isValidFirebaseClientConfig({
    projectId: 'example-project',
    apiKey: 'dummy-test-key',
    authDomain: 'example-project.firebaseapp.com',
    firestoreDatabaseId: '',
  }), false);

  assert.equal(isValidFirebaseClientConfig(null), false);
});

test('classifyFirestoreConnectionProbeError separates reachable rules denial, offline timeouts, and config errors', () => {
  assert.equal(
    classifyFirestoreConnectionProbeError(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })),
    'reachable'
  );
  assert.equal(
    classifyFirestoreConnectionProbeError(new Error('Failed to get document because the client is offline.')),
    'offline_transient'
  );
  assert.equal(
    classifyFirestoreConnectionProbeError(Object.assign(new Error('Could not reach Cloud Firestore backend.'), { code: 'unavailable' })),
    'offline_transient'
  );
  assert.equal(
    classifyFirestoreConnectionProbeError(Object.assign(new Error('Database (default) does not exist'), { code: 'not-found' })),
    'config_error'
  );
  assert.equal(
    classifyFirestoreConnectionProbeError(new Error('API key not valid. Please pass a valid API key.')),
    'config_error'
  );
  assert.equal(
    classifyFirestoreConnectionProbeError(new Error('Unexpected parse error')),
    'unknown_error'
  );
});

test('formatGoogleSignInError gives actionable domain registration steps for auth/unauthorized-domain', () => {
  const msg = formatGoogleSignInError(
    Object.assign(new Error('Firebase: Error (auth/unauthorized-domain).'), { code: 'auth/unauthorized-domain' }),
    'ais-dev-example-123.asia-east1.run.app',
  );
  assert.match(msg, /ais-dev-example-123\.asia-east1\.run\.app/);
  assert.match(msg, /Authorized domains/);
  assert.match(msg, /mungil-engine\.vercel\.app/);
  assert.match(
    formatGoogleSignInError(Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' })),
    /ditutup/,
  );
  const netMsg = formatGoogleSignInError(Object.assign(new Error('net'), { code: 'auth/network-request-failed' }));
  assert.match(netMsg, /Koneksi/);
  assert.match(netMsg, /firebaseapp\.com/);
  assert.equal(formatGoogleSignInError(new Error('Other failure')), 'Other failure');
});

