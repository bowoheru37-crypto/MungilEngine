import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDeploymentOriginAllowList } from './deploymentOrigins';

test('normalizes trusted Vercel hostnames to HTTPS origins', () => {
  assert.equal(
    buildDeploymentOriginAllowList([
      'preview-example.vercel.app',
      'mungil.example.com',
      undefined,
    ]),
    'https://preview-example.vercel.app,https://mungil.example.com'
  );
});

test('preserves explicitly configured local HTTP origins and ports', () => {
  assert.equal(
    buildDeploymentOriginAllowList(['http://localhost:3000']),
    'http://localhost:3000'
  );
});

test('deduplicates equivalent origins and rejects paths, credentials and unsafe schemes', () => {
  assert.equal(
    buildDeploymentOriginAllowList([
      'https://example.com',
      'https://example.com/',
      'https://user:pass@example.com',
      'https://example.com/app',
      'javascript:alert(1)',
      'null',
      '*.example.com',
    ]),
    'https://example.com'
  );
});
