import assert from 'node:assert/strict';
import testCase from 'node:test';
import { handleMetaMcpMessage } from '../engine/metaMcp';

testCase('Meta MCP initializes with tool capability and stable server identity', async () => {
  const result = await handleMetaMcpMessage({
    jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' },
  }, 'test-key');
  assert.ok(result && 'result' in result);
  assert.equal((result as any).result.serverInfo.name, 'mungil-meta-model-api');
  assert.equal((result as any).result.capabilities.tools.listChanged, false);
});

testCase('Meta MCP advertises only the validated prompt-director tool', async () => {
  const result = await handleMetaMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, 'test-key');
  assert.deepEqual((result as any).result.tools.map((tool: any) => tool.name), ['mungil.meta_prompt_director']);
});

testCase('Meta MCP rejects invalid tool input without calling the provider', async () => {
  let called = false;
  const fakeFetch = (async () => { called = true; throw new Error('unexpected'); }) as typeof fetch;
  const result = await handleMetaMcpMessage({
    jsonrpc: '2.0', id: 3, method: 'tools/call',
    params: { name: 'mungil.meta_prompt_director', arguments: { prompt: '' } },
  }, 'test-key', fakeFetch);
  assert.equal(called, false);
  assert.equal((result as any).result.isError, true);
});

testCase('Meta MCP forwards a valid prompt and returns a locally validated result', async () => {
  const response = {
    output_text: JSON.stringify({
      title: 'Test Game',
      conceptSummary: 'A test adventure.',
      designPillars: ['A', 'B', 'C'],
      gameplay: { genre: 'Platformer', playerFantasy: 'Explore', playerGoal: 'Reach the final platform and activate the beacon.', winLoseConditions: 'Win by activating the beacon; fail if health reaches zero.', coreLoop: ['Explore', 'Fight', 'Return'], mechanics: ['Dash', 'Jump', 'Attack'], controls: ['Keyboard: WASD move, Space jump, J attack.', 'Touch: left stick move, right button attack.'], difficultyCurve: 'Introduce one mechanic at a time and combine them in the final stage.', feedbackAndGameFeel: 'Use clear anticipation, impact response and distinct audio feedback.', progression: 'Unlock skills.', replayability: 'Optional time trials and hidden routes.', accessibility: 'Remappable controls, readable captions and high-contrast cues.', acceptanceCriteria: ['Player can move and jump.', 'The beacon activates after the final encounter.', 'Health reaching zero triggers failure.', 'Touch movement responds within the configured deadzone.', 'The final encounter cannot be bypassed before the beacon activates.'] },
      recommendedSettings: { dimensionMode: '2.5D', cameraPerspective: 'side_scrolling', artStyle: 'pixel_art', skillMovement: 'dash_slash', behavioralStyle: 'heroic_guardian', dressStyle: 'Cloak', hairStyle: 'Short', colorMood: 'Warm' },
      visual: {
        artDirection: 'Readable pixel art.', palette: ['amber', 'blue', 'teal'], lighting: 'Warm key light.', camera: 'Side view.', composition: 'Clear silhouettes.', negativePrompt: 'No text.',
        assetPrompts: [
          { name: 'Hero', assetType: 'character', purpose: 'Player', positivePrompt: 'A hero.', negativePrompt: 'No text.', exportTarget: '64x96' },
          { name: 'World', assetType: 'environment', purpose: 'Level', positivePrompt: 'A world.', negativePrompt: 'No text.', exportTarget: '1024 atlas' },
          { name: 'Prop', assetType: 'prop', purpose: 'Item', positivePrompt: 'A prop.', negativePrompt: 'No text.', exportTarget: '64x64' },
        ],
        animationPrompts: ['Idle loop.', 'Dash attack.'], vfxPrompts: ['Impact burst.', 'Checkpoint ring.'],
      },
      audio: { musicPrompt: 'Looping music.', ambiencePrompt: 'Wind ambience.', voiceDirection: 'Minimal voice.', mixDirection: 'Clear mix.', soundEffects: [
        { event: 'dash', prompt: 'Wind sweep.', priority: 'high' },
        { event: 'hit', prompt: 'Impact.', priority: 'critical' },
        { event: 'checkpoint', prompt: 'Bell.', priority: 'normal' },
      ] },
      scenes: [
        { name: 'Start', narrativePurpose: 'Intro', gameplayBeats: ['Move', 'Look'], visualPrompt: 'A path.', lighting: 'Dusk.', audioCues: ['Wind'] },
        { name: 'Trial', narrativePurpose: 'Combat', gameplayBeats: ['Dodge', 'Strike'], visualPrompt: 'Arena.', lighting: 'Warm.', audioCues: ['Music'] },
      ],
      technicalOptimization: ['Atlas 1024px.', '35 draw calls.', '44k triangles.', '300MB cache.', '30 FPS.'],
      productionChecklist: ['Review art.', 'Generate hero.', 'Inspect assets.', 'Test mobile.', 'Run QA.'],
      assumptions: ['The first release targets Android phones and browser preview.'], openQuestions: ['Should dialogue support Indonesian only or include English localization?'],
    }),
  };
  let capturedUrl = '';
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url);
    assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer test-key');
    return new Response(JSON.stringify(response), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  const result = await handleMetaMcpMessage({
    jsonrpc: '2.0', id: 4, method: 'tools/call',
    params: { name: 'mungil.meta_prompt_director', arguments: { prompt: 'Build a tiny platformer.' } },
  }, 'test-key', fakeFetch);
  assert.equal(capturedUrl, 'https://api.meta.ai/v1/responses');
  assert.equal((result as any).result.isError, false);
  const content = JSON.parse((result as any).result.content[0].text);
  assert.equal(content.provider, 'meta-model-api');
  assert.equal(content.result.title, 'Test Game');
});

testCase('Meta MCP enforces the advertised strict tool schema before provider access', async () => {
  const invalidArguments: Record<string, unknown>[] = [
    { prompt: 'A valid prompt', unexpected: true },
    { prompt: 'A valid prompt', generationContext: { ArtStyle: 42 } },
    { prompt: 'A valid prompt', generationContext: { ArtStyle: 'unsupported-style' } },
    { prompt: 'A valid prompt', generationContext: { ArtStyle: 'pixel_art', unknownField: 'ignored?' } },
    { prompt: 'A valid prompt', generationContext: [] },
    { prompt: '   ' },
    { prompt: 'x'.repeat(4001) },
  ];
  let providerCalls = 0;
  const fakeFetch = (async () => {
    providerCalls += 1;
    throw new Error('provider must not be called for invalid arguments');
  }) as typeof fetch;
  for (const args of invalidArguments) {
    const result = await handleMetaMcpMessage({
      jsonrpc: '2.0', id: 20, method: 'tools/call',
      params: { name: 'mungil.meta_prompt_director', arguments: args },
    }, 'test-key', fakeFetch);
    assert.equal((result as any)?.result?.isError, true);
  }
  assert.equal(providerCalls, 0);
});



testCase('Meta MCP rejects oversized upstream responses without parsing them', async () => {
  const oversized = 'x'.repeat(256 * 1024 + 1);
  const fakeFetch = (async () => new Response(oversized, { status: 200 })) as typeof fetch;
  const result = await handleMetaMcpMessage({
    jsonrpc: '2.0', id: 30, method: 'tools/call',
    params: { name: 'mungil.meta_prompt_director', arguments: { prompt: 'A small game.' } },
  }, 'test-key', fakeFetch);
  assert.equal((result as any)?.result?.isError, true);
});
