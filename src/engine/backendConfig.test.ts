import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBackendUrl } from './backendConfig';

test('uses same-origin paths when no backend base URL is configured', () => {
  assert.equal(resolveBackendUrl('/api/ai/guide', ''), '/api/ai/guide');
});

test('joins an external backend origin and preserves an optional base path', () => {
  assert.equal(
    resolveBackendUrl('/api/ai/guide', 'https://api.example.com/mungil'),
    'https://api.example.com/mungil/api/ai/guide'
  );
});

test('rejects non-HTTP protocols and URL credentials', () => {
  assert.throws(() => resolveBackendUrl('/api/health', 'javascript:alert(1)'));
  assert.throws(() => resolveBackendUrl('/api/health', 'https://user:pass@example.com'));
});

test('rejects protocol-relative and traversal routes', () => {
  assert.throws(() => resolveBackendUrl('//evil.example/path', ''));
  assert.throws(() => resolveBackendUrl('/api/../admin', ''));
  assert.throws(() => resolveBackendUrl('/api\\\\admin', ''));
});
