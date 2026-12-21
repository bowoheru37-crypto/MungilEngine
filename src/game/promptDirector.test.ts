import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_PROMPT_DIRECTOR_BRIEF_CHARS,
  PROMPT_DIRECTOR_JSON_SCHEMA,
  PROMPT_DIRECTOR_MODEL,
  buildPromptDirectorBrief,
  extractMetaResponseText,
  validatePromptDirectorPackage,
  type PromptDirectorPackage,
} from '../engine/promptDirector';

const validPackage: PromptDirectorPackage = {
  title: 'Lantern Guardian',
  conceptSummary: 'A compact action adventure about restoring a chain of mountain shrines.',
  designPillars: ['Readable combat', 'Quiet exploration', 'Responsive controls'],
  gameplay: {
    genre: 'Action platformer',
    playerFantasy: 'A nimble guardian who restores light to abandoned shrines.',
    playerGoal: 'Restore three shrine flames and reach the mountain summit.',
    winLoseConditions: 'Win by lighting the summit shrine; fail if health reaches zero or the escort lantern is extinguished.',
    coreLoop: ['Explore a shrine path', 'Read enemy tells', 'Use a precise dash strike'],
    mechanics: ['Dash with a short recovery window', 'Light-based checkpoints', 'Readable boss telegraphs'],
    controls: ['Keyboard: WASD move, Space jump, J dash strike', 'Touch: left virtual stick move, right action button dash strike'],
    difficultyCurve: 'Introduce one enemy behavior at a time; add mixed enemy pairs after the second shrine.',
    feedbackAndGameFeel: 'Use anticipation, clear hit-stop, directional impact flash and distinct audio confirmation without obscuring the player silhouette.',
    progression: 'Unlock one movement upgrade and one shrine ability per chapter.',
    replayability: 'Optional shrine trials award alternate relic modifiers and encourage faster, cleaner runs.',
    accessibility: 'Offer remappable controls, adjustable game speed, readable captions, high-contrast non-color-only cues and scalable touch targets.',
    acceptanceCriteria: ['Player can move and jump using keyboard controls.', 'Player can complete the dash strike and receive visual and audio confirmation.', 'A shrine activates only after the required interaction.', 'Health reaching zero triggers the defined failure state.', 'Lighting all three shrines unlocks the summit exit.']
  },
  recommendedSettings: {
    dimensionMode: '2.5D',
    cameraPerspective: 'side_scrolling',
    artStyle: 'pixel_art',
    skillMovement: 'dash_slash',
    behavioralStyle: 'heroic_guardian',
    dressStyle: 'red traveler cloak',
    hairStyle: 'short tied hair',
    colorMood: 'warm amber against cool twilight',
  },
  visual: {
    artDirection: 'Crisp pixel-art silhouettes with restrained atmospheric layers.',
    palette: ['amber', 'deep indigo', 'muted teal'],
    lighting: 'Warm lantern key light with soft cool environmental fill.',
    camera: 'Stable side-scrolling camera with gentle look-ahead.',
    composition: 'Keep the player silhouette clear against low-detail backgrounds.',
    negativePrompt: 'No text, watermark, muddy silhouettes, excessive bloom or unreadable particles.',
    assetPrompts: [
      {
        name: 'Lantern Guardian',
        assetType: 'character',
        purpose: 'Primary playable character.',
        positivePrompt: 'Full-body game-ready pixel character, red cloak, compact silhouette, lantern held in left hand, consistent front-side view.',
        negativePrompt: 'No extra limbs, no text, no cropped feet.',
        exportTarget: '64x96 RGBA sprite sheet, transparent background.',
      },
      {
        name: 'Shrine Path',
        assetType: 'environment',
        purpose: 'Reusable first-level environment kit.',
        positivePrompt: 'Modular mountain shrine tiles, layered stone path, small lantern props, coherent warm-cool palette.',
        negativePrompt: 'No UI, no text, no perspective mismatch.',
        exportTarget: '1024px atlas with tile-safe edges.',
      },
      {
        name: 'Wayfinder Lantern',
        assetType: 'prop',
        purpose: 'Gameplay checkpoint and readable objective marker.',
        positivePrompt: 'Single stylized brass lantern with a bright amber core and simple pixel clusters.',
        negativePrompt: 'No lettering, no glow haze hiding the shape.',
        exportTarget: '64x64 RGBA sprite.',
      },
    ],
    animationPrompts: ['Six-frame idle with clear lantern sway and held silhouette.', 'Eight-frame dash-slash with anticipation, impact and recovery.'],
    vfxPrompts: ['Short amber impact burst, low particle count and under 350ms lifetime.', 'Checkpoint light ring with clear outline and low overdraw.'],
  },
  audio: {
    musicPrompt: 'Loopable ambient action theme, 88-100 BPM, plucked strings, soft frame drum and warm bell motifs; build gently during combat and resolve cleanly.',
    ambiencePrompt: 'Wind through mountain pines, distant water and sparse shrine bells, loopable with no abrupt transient seam.',
    voiceDirection: 'Minimal non-verbal exertion cues, warm restrained delivery, short dry tails.',
    mixDirection: 'Keep gameplay cues above ambience; preserve headroom, mono compatibility and a clean loop point.',
    soundEffects: [
      { event: 'dash', prompt: 'Short airy cloth-and-wind sweep with a crisp transient.', priority: 'high' },
      { event: 'hit-confirm', prompt: 'Tight wood-and-metal impact with a short low-frequency body.', priority: 'critical' },
      { event: 'checkpoint', prompt: 'Two-note warm bell shimmer with a short natural decay.', priority: 'normal' },
    ],
  },
  scenes: [
    {
      name: 'Shrine approach',
      narrativePurpose: 'Introduce the quiet world and first navigation goal.',
      gameplayBeats: ['Move through a safe path', 'Reach the unlit shrine'],
      visualPrompt: 'Side-on mountain path at twilight, one warm lantern focal point and layered pine silhouettes.',
      lighting: 'Cool dusk fill with warm local lantern lighting.',
      audioCues: ['Low wind ambience', 'Sparse bell motif'],
    },
    {
      name: 'Guardian trial',
      narrativePurpose: 'Teach the dash-slash timing through a compact encounter.',
      gameplayBeats: ['Read the enemy wind-up', 'Dash through the opening', 'Activate the shrine'],
      visualPrompt: 'Readable stone arena, strong character-enemy separation and a centered shrine landmark.',
      lighting: 'Warm shrine key light against cool stone fill.',
      audioCues: ['Rhythmic combat layer', 'Clear dash and hit-confirm cues'],
    },
  ],
  technicalOptimization: [
    'Use atlased textures no larger than 1024px on the low-end mobile profile.',
    'Keep visible draw calls at or below 35 through batching and culling.',
    'Budget visible triangles at or below 44000 per frame.',
    'Keep the bounded asset cache at or below 300MB.',
    'Compress ambience and music; use short event-driven SFX.',
  ],
  productionChecklist: [
    'Confirm the user-approved art direction and character identity sheet.',
    'Generate and inspect the primary character sprite sheet.',
    'Validate atlas dimensions, alpha edges and texture seams.',
    'Check scene composition and touch targets at phone resolution.',
    'Run the local generator QA and device-budget validation before export.',
  ],
  assumptions: ['The first release targets Android phones and browser preview.'],
  openQuestions: ['Should dialogue use Indonesian only or support localization?'],
};

test('Muse Wonder prompt director contract exposes the requested model and strict JSON schema', () => {
  assert.equal(PROMPT_DIRECTOR_MODEL, 'muse-wonder-1.0');
  assert.equal(PROMPT_DIRECTOR_JSON_SCHEMA.type, 'object');
  assert.equal(PROMPT_DIRECTOR_JSON_SCHEMA.additionalProperties, false);
  assert.deepEqual(PROMPT_DIRECTOR_JSON_SCHEMA.properties.gameplay.required, [
    'genre', 'playerFantasy', 'playerGoal', 'winLoseConditions', 'coreLoop', 'mechanics',
    'controls', 'difficultyCurve', 'feedbackAndGameFeel', 'progression', 'replayability', 'accessibility', 'acceptanceCriteria',
  ]);
  assert.deepEqual(PROMPT_DIRECTOR_JSON_SCHEMA.required, [
    'title', 'conceptSummary', 'designPillars', 'gameplay', 'recommendedSettings',
    'visual', 'audio', 'scenes', 'technicalOptimization', 'productionChecklist',
    'assumptions', 'openQuestions',
  ]);
});

test('prompt director validates a complete production package and rejects incomplete or unsafe enum values', () => {
  assert.equal(validatePromptDirectorPackage(validPackage), true);
  assert.equal(validatePromptDirectorPackage({ ...validPackage, scenes: [] }), false);
  const incompleteGameplay = Object.fromEntries(Object.entries(validPackage.gameplay).filter(([key]) => key !== 'controls'));
  assert.equal(validatePromptDirectorPackage({ ...validPackage, gameplay: incompleteGameplay }), false);
  assert.equal(validatePromptDirectorPackage({
    ...validPackage,
    recommendedSettings: { ...validPackage.recommendedSettings, artStyle: 'unsupported-style' },
  }), false);
  assert.equal(validatePromptDirectorPackage(null), false);
});

test('Meta Responses API text extraction supports output_text and message content blocks', () => {
  assert.equal(extractMetaResponseText({ output_text: '  {"ok":true}  ' }), '{"ok":true}');
  assert.equal(extractMetaResponseText({
    output: [
      { type: 'reasoning', content: [] },
      { type: 'message', content: [{ type: 'output_text', text: '{"title":"Lantern"}' }] },
    ],
  }), '{"title":"Lantern"}');
  assert.equal(extractMetaResponseText({ output: [{ content: [{ type: 'input_text', text: 'ignore me' }] }] }), '');
});

test('reusable prompt brief contains gameplay, visual and audio direction and remains bounded', () => {
  const brief = buildPromptDirectorBrief(validPackage);
  assert.match(brief, /GAME PROJECT: Lantern Guardian/);
  assert.match(brief, /PLAYER GOAL:/);
  assert.match(brief, /WIN \/ LOSS \/ FAILURE:/);
  assert.match(brief, /CONTROLS:/);
  assert.match(brief, /ACCESSIBILITY:/);
  assert.match(brief, /GAMEPLAY ACCEPTANCE CRITERIA:/);
  assert.match(brief, /ASSET GENERATION PROMPTS/);
  assert.match(brief, /MUSIC:/);
  assert.match(brief, /SCENE PLAN:/);
  assert.ok(brief.length <= MAX_PROMPT_DIRECTOR_BRIEF_CHARS);
});

test('detailed prompt director validation reports actionable field issues and fallback adapts to gameplay mode and language', async () => {
  const {
    validatePromptDirectorPackageDetailed,
    buildPromptDirectorPackageFallback,
  } = await import('../engine/promptDirector');

  const detailed = validatePromptDirectorPackageDetailed({
    ...validPackage,
    scenes: [],
    recommendedSettings: { ...validPackage.recommendedSettings, artStyle: 'invalid-style' },
  });
  assert.equal(detailed.ok, false);
  if (!detailed.ok) {
    assert.ok(detailed.issues.some((item) => item.includes('scenes:')));
    assert.ok(detailed.issues.some((item) => item.includes('recommendedSettings.artStyle')));
  }

  const racingFallback = buildPromptDirectorPackageFallback(
    'Buat game balap mobil drift 3D cepat di lintasan pegunungan untuk Android offline',
    {
      CameraPerspective: 'third_person',
      ArtStyle: 'semi_realistic_pbr',
      SkillMovement: 'dash_slash',
      BehavioralStyle: 'agile_trickster',
      DressStyle: 'Jaket pembalap merah',
      HairStyle: 'Helm aerodinamis',
      DimensionMode: '3D',
      ColorMood: 'Sunset orange and slate',
    },
  );
  assert.equal(validatePromptDirectorPackage(racingFallback), true);
  assert.match(racingFallback.gameplay.genre, /Racing/i);
  assert.match(racingFallback.gameplay.playerGoal, /lintasan|drift/i);
  assert.match(racingFallback.visual.assetPrompts[0]!.positivePrompt, /ID=char_/);

  const puzzleFallback = buildPromptDirectorPackageFallback('Build an isometric 2D spatial switch puzzle chamber game');
  assert.equal(validatePromptDirectorPackage(puzzleFallback), true);
  assert.match(puzzleFallback.gameplay.genre, /Puzzle/i);

  const emojiPrompt = 'Buat game petualangan ' + '🏮'.repeat(220);
  const emojiFallback = buildPromptDirectorPackageFallback(emojiPrompt);
  assert.equal(validatePromptDirectorPackage(emojiFallback), true);
  const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
  assert.equal(loneSurrogate.test(JSON.stringify(emojiFallback)), false);
});
