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

test('server.ts transitive dependency graph uses .ts specifiers compatible with Node 22 native strip-types', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const visited = new Set<string>();
  const nonTsImports: string[] = [];
  const unsupportedSyntax: string[] = [];

  const walk = (file: string) => {
    if (visited.has(file)) return;
    visited.add(file);
    const src = fs.readFileSync(file, 'utf8');
    if (/\benum\s+\w+/.test(src)) unsupportedSyntax.push(`${path.relative('.', file)} uses enum`);
    // A parameter property modifier must appear before the parameter name. A
    // `readonly` type operator after `:` (for example `items: readonly Foo[]`)
    // is valid type syntax and must not be mistaken for a constructor property.
    const parameterProperty = /constructor\s*\(([^)]*)\)/g;
    let constructorMatch: RegExpExecArray | null;
    while ((constructorMatch = parameterProperty.exec(src))) {
      if (/(?:^|,)\s*(?:(?:public|private|protected|readonly)\s+)+(?:\.\.\.)?[A-Za-z_$][\w$]*\s*(?:[?!])?\s*:/m.test(constructorMatch[1]!)) {
        unsupportedSyntax.push(`${path.relative('.', file)} uses parameter properties`);
        break;
      }
    }
    const re = /(?:from\s+|import\s*\()\s*['"](\.\.?\/[^"']+)['"]/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(src))) {
      const spec = match[1]!;
      const resolved = path.resolve(path.dirname(file), spec);
      if (!spec.endsWith('.ts') || !fs.existsSync(resolved)) {
        nonTsImports.push(`${path.relative('.', file)} -> ${spec}`);
        continue;
      }
      walk(resolved);
    }
  };

  walk(path.resolve('server.ts'));
  assert.ok(visited.size >= 30, `expected full backend graph, got ${visited.size}`);
  assert.deepEqual(nonTsImports, []);
  assert.deepEqual(unsupportedSyntax, []);
});


test('backendFetchOnce sends one non-retried request to the configured primary backend', async () => {
  const { backendFetchOnce } = await import('./backendConfig');
  const calls: string[] = [];
  const result = await backendFetchOnce('/api/ai/video', {
    method: 'POST',
    body: JSON.stringify({ prompt: 'one paid generation' }),
  }, {
    baseUrl: 'https://primary.example.test',
    timeoutMs: 2_000,
    fetchImpl: async (input) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ accepted: true }), { status: 503 });
    },
  });
  assert.equal(result.status, 503);
  assert.deepEqual(calls, ['https://primary.example.test/api/ai/video']);
});

test('backendFetch includes browser OAuth cookies by default and respects explicit credentials policy', async () => {
  const { backendFetch } = await import('./backendConfig');
  const originalFetch = globalThis.fetch;
  const seen: Array<RequestInit | undefined> = [];
  globalThis.fetch = async (_input, init) => {
    seen.push(init);
    return new Response('{}', { status: 200 });
  };
  try {
    const defaultResponse = await backendFetch('/api/auth/status');
    assert.equal(defaultResponse.status, 200);
    assert.equal(seen[0]?.credentials, 'include');

    const omittedResponse = await backendFetch('/api/health', { credentials: 'omit' });
    assert.equal(omittedResponse.status, 200);
    assert.equal(seen[1]?.credentials, 'omit');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
