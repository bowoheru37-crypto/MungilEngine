import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBackendUrl } from './backendConfig';

test('uses same-origin paths when no backend base URL is configured', () => {
  assert.equal(resolveBackendUrl('/api/ai/guide', ''), '/api/ai/guide');
});

test('joins an external HTTPS backend origin and preserves an optional base path', () => {
  assert.equal(
    resolveBackendUrl('/api/ai/guide', 'https://api.example.com/mungil'),
    'https://api.example.com/mungil/api/ai/guide'
  );
});

test('allows explicit local HTTP backends but requires HTTPS for remote hosts', () => {
  assert.equal(resolveBackendUrl('/api/health', 'http://192.168.1.20:3000'), 'http://192.168.1.20:3000/api/health');
  assert.throws(() => resolveBackendUrl('/api/health', 'http://api.example.com'));
  assert.throws(() => resolveBackendUrl('/api/health', 'http://169.254.169.254'));
  assert.throws(() => resolveBackendUrl('/api/health', 'http://[fe80::1]'));
});

test('rejects non-HTTP protocols, credentials, query and fragment in the base URL', () => {
  assert.throws(() => resolveBackendUrl('/api/health', 'javascript:alert(1)'));
  assert.throws(() => resolveBackendUrl('/api/health', 'https://user:pass@example.com'));
  assert.throws(() => resolveBackendUrl('/api/health', 'https://api.example.com?token=x'));
  assert.throws(() => resolveBackendUrl('/api/health', 'https://api.example.com/#fragment'));
});

test('rejects protocol-relative, encoded traversal and backslash routes', () => {
  assert.throws(() => resolveBackendUrl('//evil.example/path', ''));
  assert.throws(() => resolveBackendUrl('/api/../admin', ''));
  assert.throws(() => resolveBackendUrl('/api/%2e%2e/admin', ''));
  assert.throws(() => resolveBackendUrl('/api%2f..%2fadmin', ''));
  assert.throws(() => resolveBackendUrl('/api\\admin', ''));
});
