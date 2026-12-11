import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMungilProductionPrompt, buildPromptDirectorSystemPrompt } from './promptTemplates.ts';

test('modality templates preserve the source brief and add task-specific production contracts', () => {
  const brief = 'A lantern fox maps monsoon rooftops and folds rain into bridges.';
  const sprite = buildMungilProductionPrompt('sprite', {
    brief, title: 'Monsoon Fox', targetFormat: '8-frame transparent sprite sheet',
    identityAnchors: 'Amber scarf, white tail tip, brass compass.',
  });
  assert.ok(sprite.includes(brief));
  assert.match(sprite, /SPRITE TASK/);
  assert.match(sprite, /8-frame transparent sprite sheet/);
  assert.match(sprite, /Amber scarf, white tail tip, brass compass/);

  const animation = buildMungilProductionPrompt('animation', {
    brief: 'Fox runs, leaps and lands.', duration: '1.2 seconds', loopBehavior: 'one-shot',
  });
  assert.match(animation, /anticipation/);
  assert.match(animation, /one-shot/);

  const video = buildMungilProductionPrompt('video', {
    brief: 'A seamless reveal of the fox crossing a flooded roof.',
    constraints: ['Keep the same scarf and compass in every shot.'],
  });
  assert.match(video, /shot sequence/);
  assert.match(video, /same scarf and compass/);
});

test('audio and repair templates enforce distinct quality and evidence rules', () => {
  const audio = buildMungilProductionPrompt('music', {
    brief: 'A calm exploration theme with bamboo flute and soft percussion.',
    loopBehavior: 'Seamless 45-second loop',
  });
  assert.match(audio, /seamless loop behavior/i);
  assert.match(audio, /living artist/i);

  const repair = buildMungilProductionPrompt('repair', {
    brief: 'The generated player sprite has inconsistent frame bounds.',
  });
  assert.match(repair, /smallest reversible patch/);
  assert.match(repair, /evidence\/root cause/);
});

test('Prompt Director system contract is concise, modality-aware and truth-preserving', () => {
  const prompt = buildPromptDirectorSystemPrompt();
  assert.match(prompt, /DESIGN FIRST/);
  assert.match(prompt, /VIDEO \/ CUTSCENE/);
  assert.match(prompt, /OUTPUT TRUTH/);
  assert.match(prompt, /exact JSON object/);
  assert.doesNotMatch(prompt, /hidden chain.of.thought/i);
});
