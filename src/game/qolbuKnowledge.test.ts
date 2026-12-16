import test from 'node:test';
import assert from 'node:assert/strict';
import { CONSOLIDATED_ARCHIVE_KNOWLEDGE, createSeededAgentKnowledgeBase } from '../engine/knowledgeBase.js';
import { LAYER_ARCHITECTURE_12, QOLBU_LEARNING_LEVELS } from '../engine/qolbuCore.js';
import { dispatchMcpToolCall } from '../engine/mcpRouter.js';
import { ENGINE_FUSION_MATRIX } from '../engine/engineFusion.js';

test('Qolbu knowledge corpus covers all twelve declared architecture layers', () => {
  assert.equal(LAYER_ARCHITECTURE_12.length, 12);
  assert.deepEqual(LAYER_ARCHITECTURE_12.map((layer) => layer.layer), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const ids = new Set(CONSOLIDATED_ARCHIVE_KNOWLEDGE.map((entry) => entry.id));
  for (let layer = 0; layer < 12; layer += 1) {
    assert.ok(ids.has(`qolbu-l${layer}-${[
      'foundation', 'mpak7', 'world', 'render', 'character', 'ai',
      'audio', 'gameplay', 'persistence', 'inspector', 'accessibility', 'ecosystem',
    ][layer]}`));
  }
});

test('Qolbu knowledge search returns source-backed MPAK7 limitations', () => {
  const kb = createSeededAgentKnowledgeBase();
  const matches = kb.search('MPAK7 payload checksum integrity', [], 6);
  const entry = matches.find((item) => item.id === 'qolbu-l1-mpak7' || item.id === 'qolbu-mpak7-integrity');
  assert.ok(entry);
  assert.match(entry.content, /payload/i);
  assert.match(entry.sourceUrl ?? '', /^https:\/\/github\.com\//);
});

test('Qolbu knowledge distinguishes Zero-GC goals from measured guarantees', () => {
  const kb = createSeededAgentKnowledgeBase();
  const matches = kb.search('zero-gc garbage collection allocation pressure', [], 6);
  assert.ok(matches.some((item) => item.id === 'qolbu-zero-gc-caveat'));
  assert.ok(matches.every((item) => item.content.length <= 6000));
});

test('Qolbu knowledge corpus remains inside the bounded knowledge budget', () => {
  const kb = createSeededAgentKnowledgeBase();
  assert.equal(kb.size, CONSOLIDATED_ARCHIVE_KNOWLEDGE.length);
  assert.ok(kb.size <= 256);
  assert.ok(kb.bytes <= 256 * 1024);
});

test('Qolbu learning path contains eight ordered levels with objectives', () => {
  assert.equal(QOLBU_LEARNING_LEVELS.length, 8);
  assert.deepEqual(QOLBU_LEARNING_LEVELS.map((level) => level.level), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(QOLBU_LEARNING_LEVELS.every((level) => level.title.length > 0 && level.objective.length > 0));
});

test('existing MCP explain tool returns bounded source provenance for Qolbu topics', () => {
  const result = dispatchMcpToolCall('mungil.explain_engine', { topic: 'MPAK7 payload checksum' }) as {
    entries: Array<{ id: string; sourceUrl?: string }>;
  };
  assert.ok(result.entries.length > 0);
  assert.ok(result.entries.some((entry) => entry.id === 'qolbu-l1-mpak7'));
  assert.ok(result.entries.every((entry) => !entry.sourceUrl || entry.sourceUrl.startsWith('https://github.com/')));
  assert.ok(result.entries.length <= 8);
});

test('Qolbu describes the actual eight-engine fusion matrix without inflating its count', () => {
  assert.equal(ENGINE_FUSION_MATRIX.length, 8);
  assert.ok(ENGINE_FUSION_MATRIX.every((engine) => engine.id && engine.adoptedPattern && engine.runtimeModule));
});

test('knowledge search returns no unrelated entries when there are no term or tag hits', () => {
  const kb = createSeededAgentKnowledgeBase();
  assert.deepEqual(kb.search('qzxv blorf flarnix plimpt', [], 6), []);
});

test('Qolbu keyword discovers the curated academy knowledge entries', () => {
  const kb = createSeededAgentKnowledgeBase();
  const matches = kb.search('Qolbu', [], 6);
  assert.equal(matches.length, 6);
  assert.ok(matches.every((entry) => entry.tags.includes('qolbu')));
});
