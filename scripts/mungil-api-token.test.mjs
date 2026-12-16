import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMungilApiToken } from './mungil-api-token.mjs';

test('Mungil API tokens are URL-safe, 64-character, and high-entropy', () => {
  const token = generateMungilApiToken();
  assert.match(token, /^[A-Za-z0-9_-]{64}$/);
  assert.equal(Buffer.from(token, 'base64url').byteLength, 48);
});

test('Mungil API token generator produces distinct values', () => {
  assert.notEqual(generateMungilApiToken(), generateMungilApiToken());
});
