import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeConceptPrompt, MAX_CONCEPT_PROMPT_LENGTH } from '../engine/conceptIntelligence';

test('classifies a mixed game and character concept without inventing missing data', () => {
  const result = analyzeConceptPrompt('Buat game action RPG 3D offline untuk Android dengan karakter humanoid anime yang memakai armor dan skill dash.');
  assert.equal(result.intent, 'hybrid');
  assert.deepEqual(result.constraints.platforms, ['android']);
  assert.deepEqual(result.constraints.dimensions, ['3D']);
  assert.equal(result.constraints.offlineRequired, true);
  assert.ok(result.signals.genre.some((signal) => signal.id === 'action_rpg'));
  assert.ok(result.signals.character.some((signal) => signal.id === 'humanoid'));
  assert.ok(result.signals.visualStyle.some((signal) => signal.id === 'anime'));
  assert.ok(result.signals.mechanics.some((signal) => signal.id === 'movement'));
  assert.ok(result.checksum.length > 0);
  assert.ok(result.qualityScore <= result.completenessScore);
});

test('Android platform naming does not create a false humanoid-character signal', () => {
  const result = analyzeConceptPrompt('Build an action RPG for Android with offline support');
  assert.equal(result.intent, 'game');
  assert.equal(result.signals.character.some((signal) => signal.id === 'humanoid'), false);
});

test('does not mistake a webbed creature for a web deployment target', () => {
  const result = analyzeConceptPrompt('Design a webbed creature character');
  assert.equal(result.constraints.platforms.includes('web'), false);
});

test('classifies character-only prompts and reports absent visual direction', () => {
  const result = analyzeConceptPrompt('Design a humanoid guardian character with sword and royal armor');
  assert.equal(result.intent, 'character');
  assert.ok(result.missingInformation.includes('Visual style atau art direction karakter.'));
});

test('reports contradictory dimension and connectivity requirements', () => {
  const result = analyzeConceptPrompt('Create a 2D and 3D online only game that must run offline');
  assert.ok(result.conflicts.some((item) => item.includes('dimensi')));
  assert.ok(result.conflicts.some((item) => item.includes('offline')));
});

test('normalizes whitespace and bounds prompt size deterministically', () => {
  const prompt = `  Build   a pixel art platformer  `;
  const first = analyzeConceptPrompt(prompt);
  const second = analyzeConceptPrompt(prompt.replace(/\s+/g, ' '));
  assert.equal(first.normalizedPrompt, 'Build a pixel art platformer');
  assert.equal(first.checksum, second.checksum);
  const oversized = analyzeConceptPrompt('x'.repeat(MAX_CONCEPT_PROMPT_LENGTH + 20));
  assert.equal(oversized.normalizedPrompt.length, MAX_CONCEPT_PROMPT_LENGTH);
  assert.equal(oversized.sourcePrompt.length, MAX_CONCEPT_PROMPT_LENGTH);
  assert.equal(oversized.sourceTruncated, true);
});

test('empty and unclassified prompts remain explicit instead of receiving fabricated intent', () => {
  const result = analyzeConceptPrompt('');
  assert.equal(result.intent, 'unknown');
  assert.ok(result.ambiguities.length > 0);
  assert.ok(result.qualityScore < 100);
});

test('recognizes Indonesian character concepts used by the Generator Studio default prompt', () => {
  const result = analyzeConceptPrompt('Pendekar Lentera Gadis Berjubah Merah dengan Kuncir Ponytail');
  assert.equal(result.intent, 'character');
  assert.ok(result.signals.character.some((signal) => signal.matchedTerms.includes('pendekar')));
  assert.ok(result.signals.character.some((signal) => signal.matchedTerms.includes('gadis')));
  assert.ok(result.signals.character.some((signal) => signal.matchedTerms.includes('berjubah')));
  assert.ok(result.signals.character.some((signal) => signal.matchedTerms.includes('kuncir')));
});

test('character genre descriptors do not incorrectly imply a game request', () => {
  const result = analyzeConceptPrompt('Create a horror humanoid guardian character in anime style for Android');
  assert.equal(result.intent, 'character');
  assert.ok(result.completenessScore >= 80);
});

test('Nintendo Switch is explicit while the generic word switch is not a platform signal', () => {
  const ambiguous = analyzeConceptPrompt('Create a platformer and switch to 3D');
  const explicit = analyzeConceptPrompt('Create a platformer for Nintendo Switch');
  assert.equal(ambiguous.constraints.platforms.includes('switch'), false);
  assert.deepEqual(explicit.constraints.platforms, ['switch']);
});

test('does not interpret frame-rate notation as a shooter genre', () => {
  const result = analyzeConceptPrompt('Create a 3D anime humanoid for Android at 60 fps, offline');
  assert.equal(result.constraints.targetFps, 60);
  assert.equal(result.signals.genre.some((signal) => signal.id === 'shooter'), false);
});


test('prompt limits count Unicode code points without splitting surrogate pairs', () => {
  const raw = '😀'.repeat(MAX_CONCEPT_PROMPT_LENGTH + 1);
  const result = analyzeConceptPrompt(raw);
  assert.equal(result.sourceTruncated, true);
  assert.equal(Array.from(result.sourcePrompt).length, MAX_CONCEPT_PROMPT_LENGTH);
  assert.equal(Array.from(result.normalizedPrompt).length, MAX_CONCEPT_PROMPT_LENGTH);
  assert.equal(result.sourcePrompt.includes('\uFFFD'), false);
  assert.equal(result.normalizedPrompt.includes('\uFFFD'), false);
});

test('skips negated FPS clauses when extracting targetFps', () => {
  const mixed = analyzeConceptPrompt('Create a 2D puzzle game for web with no 120 fps, target 30 fps');
  assert.equal(mixed.constraints.targetFps, 30);
  const onlyNegated = analyzeConceptPrompt('Buat game 2D offline untuk Android jangan 60 fps');
  assert.equal(onlyNegated.constraints.targetFps, null);
});
