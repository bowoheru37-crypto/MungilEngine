import assert from 'node:assert/strict';
import test from 'node:test';
import {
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
