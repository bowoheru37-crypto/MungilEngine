import test from 'node:test';
import assert from 'node:assert/strict';
import { mapProjectDocumentToBase44, readBoundedResponseText, validateProjectPayload, validateScorePayload } from './base44Integration.js';

test('maps local project documents into the constrained Base44 GameProject schema', () => {
  const mapped = mapProjectDocumentToBase44({
    title: 'A 3D Harvest',
    renderMode: '3D',
    styleId: 'clay',
    entities: [],
    eventRules: [],
    checksum: 'abc',
  }, { genre: 'harvest-crafting', prompt: 'Build a farm game' });
  assert.ok(mapped);
  assert.equal(mapped.title, 'A 3D Harvest');
  assert.equal(mapped.genre, 'harvest');
  assert.equal(mapped.dimension, '3d');
  assert.equal(mapped.artStyle, 'clay');
  assert.equal(mapped.is_public, false);
  assert.equal((mapped.blueprint as Record<string, unknown>).schema, 'mungil-project-document/v1');
});

test('rejects missing title, non-object blueprint, and oversized blueprint', () => {
  assert.equal(validateProjectPayload({ title: '', blueprint: {} }).ok, false);
  assert.equal(validateProjectPayload({ title: 'Valid', blueprint: [] }).ok, false);
  assert.equal(validateProjectPayload({ title: 'Valid', blueprint: { data: 'x'.repeat(100_000) } }).ok, false);
});

test('whitelists project fields and clamps difficulty', () => {
  const result = validateProjectPayload({
    title: 'Arena',
    blueprint: { seed: 1 },
    difficulty: 99,
    is_public: true,
    created_by_id: 'attacker',
    repo_url: 'https://example.invalid',
  });
  assert.ok(result.ok);
  assert.equal(result.value.difficulty, 5);
  assert.equal(result.value.is_public, true);
  assert.equal('created_by_id' in result.value, false);
  assert.equal('repo_url' in result.value, false);
});

test('validates and bounds score submissions', () => {
  const good = validateScorePayload({ project_id: 'proj_abc', score: 12.8, wave: 1e8, player_name: 'Player', device: 'mobile' });
  assert.ok(good.ok);
  assert.equal(good.value.score, 12);
  assert.equal(good.value.wave, 1_000_000);
  assert.equal(validateScorePayload({ project_id: 'bad id', score: 1 }).ok, false);
  assert.equal(validateScorePayload({ project_id: 'proj_abc', score: -1 }).ok, false);
});

test('validates mapped project blueprints after mapping and rejects oversized source documents', () => {
  const mapped = mapProjectDocumentToBase44({ title: 'Large project', data: 'x'.repeat(100_000) });
  assert.ok(mapped);
  const validated = validateProjectPayload(mapped);
  assert.equal(validated.ok, false);
  if (!validated.ok) assert.equal(validated.code, 'PROJECT_BLUEPRINT_TOO_LARGE');
});

test('bounds Base44 upstream response bodies before JSON parsing', async () => {
  const response = new Response('12345', { headers: { 'content-length': '5' } });
  await assert.rejects(readBoundedResponseText(response, 4), /BASE44_RESPONSE_TOO_LARGE/);
  const allowed = await readBoundedResponseText(new Response('ok'), 4);
  assert.equal(allowed, 'ok');
});
