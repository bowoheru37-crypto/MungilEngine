import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DECISION_JUDGE_PRESETS,
  DECISION_MODEL_ID,
  normalizeDecisionResponse,
  validateDecisionRequest,
} from './decisionJudge.ts';

test('validateDecisionRequest validates string and multimodal text/image/audio/video/pdf inputs and rule/choice/score questions', () => {
  const simple = validateDecisionRequest({
    input: 'Hero sprite walk loop passes budget with 24 draw calls.',
    questions: DECISION_JUDGE_PRESETS[0]!.questions,
  });
  assert.equal(simple.ok, true);
  if (simple.ok) {
    assert.equal(simple.request.model, DECISION_MODEL_ID);
    assert.equal(typeof simple.request.input, 'string');
    assert.equal(simple.request.questions.mobile_budget_ok?.type, 'noul');
    assert.equal(simple.request.questions.subsystem_category?.type, 'choice');
    assert.equal(simple.request.questions.slice_readiness?.type, 'score');
  }

  const multimodal = validateDecisionRequest({
    input: [
      { type: 'text', text: 'Inspect all assets for release gate compliance.' },
      { type: 'image', data: 'data:image/png;base64,iVBORw0KGgo=', mime_type: 'image/png', resolution: 'medium' },
      { type: 'audio', uri: 'https://cdn.example.com/jump.wav', mime_type: 'audio/wav' },
      { type: 'video', uri: 'https://cdn.example.com/gameplay.mp4', mime_type: 'video/mp4', resolution: 'low' },
      { type: 'document', data: 'JVBERi0xLjQ=', mime_type: 'application/pdf', resolution: 'high' },
    ],
    questions: {
      is_valid: { type: 'noul', instructions: 'Does every attachment match mobile guidelines?' },
      legacy_alias: { type: 'noul', text: 'Legacy alias still normalizes to instructions.' },
    },
  });
  assert.equal(multimodal.ok, true);
  if (multimodal.ok && Array.isArray(multimodal.request.input)) {
    assert.equal(multimodal.request.input.length, 5);
    assert.equal(multimodal.request.input[1]?.type, 'image');
    if (multimodal.request.input[1]?.type === 'image') {
      assert.equal(multimodal.request.input[1].data, 'iVBORw0KGgo=');
    }
    assert.equal(multimodal.request.input[4]?.type, 'document');
    assert.equal(multimodal.request.questions.legacy_alias?.instructions, 'Legacy alias still normalizes to instructions.');
  }
});

test('validateDecisionRequest rejects empty inputs, bad question keys, non-https URIs, wrong PDF mimes, and tiny rubrics', () => {
  assert.equal(validateDecisionRequest(null).ok, false);
  assert.equal(validateDecisionRequest({ input: '   ', questions: { a: { type: 'noul', instructions: 'ok?' } } }).ok, false);

  const badKey = validateDecisionRequest({
    input: 'valid input',
    questions: { 'bad key!': { type: 'noul', instructions: 'Valid?' } },
  });
  assert.equal(badKey.ok, false);

  const badChoice = validateDecisionRequest({
    input: 'valid input',
    questions: {
      only_one: { type: 'choice', instructions: 'Pick one', criteria: { solo: 'Only one item' } },
    },
  });
  assert.equal(badChoice.ok, false);

  const badScore = validateDecisionRequest({
    input: 'valid input',
    questions: {
      single_score: { type: 'score', instructions: 'Score', criteria: ['Solo'] },
    },
  });
  assert.equal(badScore.ok, false);

  const httpUri = validateDecisionRequest({
    input: [{ type: 'image', uri: 'http://insecure.example.com/a.png', mime_type: 'image/png' }],
    questions: { q: { type: 'noul', instructions: 'Check?' } },
  });
  assert.equal(httpUri.ok, false);

  for (const blockedUri of [
    'https://user:pass@cdn.example.com/a.png',
    'https://127.0.0.1/a.png',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.5/a.png',
    'https://192.168.1.10/a.png',
    'https://100.64.0.1/a.png',
    'https://[::1]/a.png',
    'https://[fe80::1]/a.png',
    'https://[fd00::1]/a.png',
    'https://localhost./a.png',
    'https://metadata.google.internal/a.png',
    'https://2130706433/a.png',
  ]) {
    const rejected = validateDecisionRequest({
      input: [{ type: 'image', uri: blockedUri, mime_type: 'image/png' }],
      questions: { q: { type: 'noul', instructions: 'Check?' } },
    });
    assert.equal(rejected.ok, false, `Expected decision URI to be rejected: ${blockedUri}`);
  }

  const badDocMime = validateDecisionRequest({
    input: [{ type: 'document', data: 'AAAA', mime_type: 'text/plain' }],
    questions: { q: { type: 'noul', instructions: 'Check?' } },
  });
  assert.equal(badDocMime.ok, false);
});

test('normalizeDecisionResponse maps calibrated noul, choice, score legend maps, and token usage cleanly', () => {
  const questions = DECISION_JUDGE_PRESETS[0]!.questions;
  const normalized = normalizeDecisionResponse(
    {
      answers: {
        mobile_budget_ok: { noul: 0.91, confidence: 0.88 },
        subsystem_category: {
          choice: 'rendering_3d',
          confidence: 0.84,
          probabilities: { rendering_3d: 0.84, gameplay_physics: 0.16 },
        },
        slice_readiness: {
          score: 3.21,
          legend: { '3': 'Playable vertical slice meeting all mobile budgets', '4': 'Release-ready showcase' },
          confidence: 0.79,
          probabilities: { '3': 0.79, '4': 0.21 },
        },
      },
      usage: {
        total_input_tokens: 120,
        total_output_tokens: 45,
        total_tokens: 165,
      },
    },
    questions,
  );

  assert.equal(normalized.model, DECISION_MODEL_ID);
  assert.equal(normalized.answers.length, 3);
  assert.equal(normalized.answers[0]?.verdict, true);
  assert.equal(normalized.answers[0]?.noul, 0.91);
  assert.equal(normalized.answers[1]?.choice, 'rendering_3d');
  assert.equal(normalized.answers[1]?.probabilities?.rendering_3d, 0.84);
  assert.equal(normalized.answers[2]?.score, 3.21);
  assert.equal(normalized.answers[2]?.legend, 'Playable vertical slice meeting all mobile budgets');
  assert.equal(normalized.usage?.total_tokens, 165);
});
