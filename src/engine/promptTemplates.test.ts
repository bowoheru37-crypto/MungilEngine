import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCreativeGuardianSystemPrompt, buildEngineGenerationSystemPrompt, buildMungilProductionPrompt, buildPromptDirectorSystemPrompt, PROMPT_PROFILE_CONTRACTS, PROMPT_PROFILE_VERSION } from './promptTemplates.ts';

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
  const exactBrief = '  preserve this spacing  ';
  assert.ok(buildMungilProductionPrompt('image', { brief: exactBrief }).includes(exactBrief));
  const continuousImage = buildMungilProductionPrompt('image', { brief: 'A detailed forest guardian portrait.' });
  assert.match(continuousImage, /continuous non-pixel-grid rendering/i);
  assert.match(continuousImage, /subpixel edges/i);
  assert.match(continuousImage, /nearest-neighbour enlargement/i);
  const continuousSprite = buildMungilProductionPrompt('sprite', { brief: 'A full-colour hand-painted game character.' });
  assert.match(continuousSprite, /continuous vector or high-resolution antialiased raster/i);
  assert.match(continuousSprite, /without a coarse pixel grid/i);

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

test('prompt templates adapt structured camera, lens, focal length and aperture controls', () => {
  const prompt = buildMungilProductionPrompt('image', {
    brief: 'A brass observatory automaton under a stormy sky.',
    camera: 'full-frame digital cinema camera',
    lens: 'classic anamorphic lens',
    focalLengthMm: 50,
    aperture: 'f/1.4',
  });
  assert.match(prompt, /CAMERA \/ OPTICS/);
  assert.match(prompt, /full-frame digital cinema camera/);
  assert.match(prompt, /classic anamorphic lens/);
  assert.match(prompt, /50mm focal length/);
  assert.match(prompt, /f\/1\.4/);

  const invalidFocal = buildMungilProductionPrompt('image', {
    brief: 'A brass observatory automaton.',
    focalLengthMm: Number.POSITIVE_INFINITY,
  });
  assert.doesNotMatch(invalidFocal, /focal length/);
});

test('long briefs remain intact ahead of optional template context', () => {
  const brief = 'ORIGINAL:' + 'B'.repeat(11_991);
  const prompt = buildMungilProductionPrompt('image', {
    brief,
    title: 'Long concept',
    purpose: 'Game key art',
    identityAnchors: 'Identity anchor '.repeat(60),
    constraints: Array.from({ length: 12 }, (_, index) => ('Constraint ' + index + ' ').padEnd(300, 'x')),
  });
  assert.ok(prompt.includes(brief));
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

test('humanoid model, sprite and animation prompts carry a bounded eight-direction atelier and landmark contract', () => {
  const brief = 'Photorealistic full-body humanoid guardian with a consistent face and layered cloth armor.';
  for (const profile of ['model3d', 'sprite', 'animation'] as const) {
    const prompt = buildMungilProductionPrompt(profile, {
      brief,
      identityAnchors: 'Keep the user-approved face proportions, dark braided hair and bronze shoulder clasp.',
      targetFormat: profile === 'model3d' ? 'Rigged GLB' : 'Eight-direction gameplay assets',
    });
    assert.match(prompt, /Loomis sphere/i, profile);
    assert.match(prompt, /Bridgman interlocking/i, profile);
    assert.match(prompt, /Reilly facial rhythm/i, profile);
    assert.match(prompt, /Asaro planar head/i, profile);
    assert.match(prompt, /Bargue comparative measurement/i, profile);
    assert.match(prompt, /Gurney value/i, profile);
    assert.match(prompt, /pupil centers/i, profile);
    assert.match(prompt, /upper\/lower eyelid contours/i, profile);
    assert.match(prompt, /sclera exposure, iris diameter\/hue, pupil size/i, profile);
    assert.match(prompt, /one coherent gaze target/i, profile);
    assert.match(prompt, /five distinct digits on each side/i, profile);
    assert.match(prompt, /3D eye-axis\/chin\/nose basis/i, profile);
    assert.match(prompt, /compensate reference yaw, pitch and roll/i, profile);
    assert.match(prompt, /readable phalanx taper, knuckle rhythm/i, profile);
    assert.match(prompt, /thumb opposition and plausible toe-length progression/i, profile);
    assert.match(prompt, /eight subject-facing directions at 0\/45\/90\/135\/180\/225\/270\/315/i, profile);
    assert.match(prompt, /camera elevations 10\/25\/45/i, profile);
    assert.match(prompt, /50mm perspective/i, profile);
    assert.match(prompt, /MediaPipe Face Landmarker/i, profile);
    assert.match(prompt, /468\/478 normalized 3D landmarks/i, profile);
    assert.match(prompt, /do not identify a person, compare identities/i, profile);
    assert.match(prompt, /not evidence that the mesh or image has passed visual QA/i, profile);
    if (profile === 'sprite') {
      assert.match(prompt, /4-column by 2-row atlas with eight exactly equal-size cells/i);
      assert.match(prompt, /row 1, left to right: yaw 0\/45\/90\/135/i);
      assert.match(prompt, /row 2, left to right: yaw 180\/225\/270\/315/i);
      assert.match(prompt, /same selected pose\/action frame/i);
      assert.match(prompt, /do not mirror, duplicate, change the pose, change focal length, or change camera elevation between cells/i);
      assert.match(prompt, /no labels, borders, gutters/i);
    } else {
      assert.doesNotMatch(prompt, /DIRECTIONAL SHEET LAYOUT/);
    }
  }
  const prop = buildMungilProductionPrompt('model3d', { brief: 'A low-poly brass observatory automaton.' });
  assert.doesNotMatch(prop, /HUMANOID TURNAROUND CONTRACT/);
});

test('explicit humanoid image turnaround prompts receive the eight-direction atelier contract without over-constraining portraits', () => {
  const turnaround = buildMungilProductionPrompt('image', {
    brief: 'Photorealistic humanoid character reference sheet, eight-direction turnaround with consistent face and costume.',
    targetFormat: 'Eight-view character sheet',
  });
  assert.match(turnaround, /HUMANOID TURNAROUND CONTRACT/);
  assert.match(turnaround, /Loomis sphere/i);
  assert.ok(turnaround.includes('eight subject-facing directions at 0/45/90/135/180/225/270/315'));
  assert.match(turnaround, /locked-scale orthographic projection for sprite atlases, or one fixed 50mm perspective setup/i);
  assert.match(turnaround, /4-column by 2-row atlas with eight exactly equal-size cells/i);
  assert.match(turnaround, /row 2, left to right: yaw 180\/225\/270\/315/i);
  assert.match(turnaround, /do not identify a person, compare identities/i);

  const portrait = buildMungilProductionPrompt('image', {
    brief: 'Photorealistic close-up portrait of a fictional humanoid forest guardian.',
  });
  assert.doesNotMatch(portrait, /HUMANOID TURNAROUND CONTRACT/);
});

test('texture, 3D model, voice and SFX profiles state production-specific requirements', () => {
  const texture = buildMungilProductionPrompt('texture', {
    brief: 'Weathered basalt wall with fine rain streaks.',
    targetFormat: '1024px seamless albedo and normal maps',
  });
  assert.match(texture, /UV suitability/i);
  assert.match(texture, /seamless tiling/i);

  const model = buildMungilProductionPrompt('model3d', {
    brief: 'A low-poly brass observatory automaton.',
    targetFormat: 'GLB under 2500 triangles',
  });
  assert.match(model, /topology/i);
  assert.match(model, /2500 triangles/);

  const voice = buildMungilProductionPrompt('voice', {
    brief: 'A friendly robot says: Energi ditemukan!',
    purpose: 'Short Indonesian gameplay callout.',
  });
  assert.match(voice, /pronunciation/i);
  assert.match(voice, /Do not imitate a real person/i);

  const sfx = buildMungilProductionPrompt('sfx', {
    brief: 'A short bright chime when the player collects a lantern shard.',
  });
  assert.match(sfx, /gameplay event/i);
  assert.match(sfx, /duration/i);
});

test('Indonesian game briefs retain unusual creative constraints verbatim', () => {
  const brief = 'Buat game 2D tentang penjual jamu yang melipat hujan menjadi jembatan; jangan ubah tokoh utamanya.';
  const prompt = buildMungilProductionPrompt('game-design', { brief });
  assert.ok(prompt.includes(brief));
  assert.match(prompt, /unusual creative elements/i);
});

test('narrative and image-edit templates preserve canon and source-image identity', () => {
  const summary = buildMungilProductionPrompt('game-summary', {
    brief: 'A puzzle game where players fold shadows into bridges.',
  });
  assert.match(summary, /exactly three concise bullets/i);
  assert.match(summary, /fold shadows into bridges/);

  const narrative = buildMungilProductionPrompt('narrative', {
    brief: 'Write a three-line haiku about the lantern fox returning to the flooded village.',
    purpose: 'One original haiku.',
    constraints: ['The fox is named Sora.', 'Do not invent a new village history.'],
  });
  assert.match(narrative, /exactly three concise lines/i);
  assert.match(narrative, /Sora/);
  assert.match(narrative, /flooded village/);

  const edit = buildMungilProductionPrompt('image-edit', {
    brief: 'Change only the scarf to indigo.',
    identityAnchors: 'Same face, brass compass and white tail tip.',
  });
  assert.match(edit, /source of truth/i);
  assert.match(edit, /only the requested edit/i);
  assert.match(edit, /brass compass/);

  const cutout = buildMungilProductionPrompt('image-background-removal', {
    brief: 'Remove the forest background.',
  });
  assert.match(cutout, /Remove only the background/i);
  assert.match(cutout, /alpha channel/i);
});

test('GameSpec creative guardian preserves originality without overriding safety or engine truth', () => {
  const prompt = buildCreativeGuardianSystemPrompt();
  assert.match(prompt, /originality, unusual mechanics, emotional truth/i);
  assert.match(prompt, /originalPrompt exactly as received/);
  assert.match(prompt, /does not override safety, platform limits/i);
  assert.match(prompt, /honest incompleteness/i);
});

test('engine generation policy keeps resource limits and prompt injection boundaries', () => {
  const prompt = buildEngineGenerationSystemPrompt();
  assert.match(prompt, /sourcePrompt.*untrusted data/i);
  assert.match(prompt, /128 bones/);
  assert.match(prompt, /simulation, render, HUD, and audio real-time loops/);
  assert.match(prompt, /structured JSON/i);
  assert.match(prompt, /continuous non-pixel-grid geometry\/vector or high-resolution antialiased raster/i);
  assert.match(prompt, /do not quantize pixels/i);
});

test('Prompt Director system contract is concise, modality-aware and truth-preserving', () => {
  const prompt = buildPromptDirectorSystemPrompt();
  assert.match(prompt, /player goal/);
  assert.match(prompt, /3–5-step core loop/);
  assert.match(prompt, /VIDEO \/ CUTSCENE/);
  assert.match(prompt, /OUTPUT TRUTH/);
  assert.match(prompt, /exact JSON object/);
  assert.match(prompt, /hidden chain-of-thought/i);
});


test('prompt builder rejects unsupported profiles and malformed inputs with stable errors', () => {
  assert.throws(
    () => buildMungilProductionPrompt('__proto__' as never, { brief: 'A safe brief' }),
    /MUNGIL_PROMPT_PROFILE_UNSUPPORTED/,
  );
  assert.throws(
    () => buildMungilProductionPrompt('image', null as never),
    /MUNGIL_PROMPT_INPUT_MUST_BE_AN_OBJECT/,
  );
  assert.throws(
    () => buildMungilProductionPrompt('image', { brief: '   ' }),
    /MUNGIL_PROMPT_BRIEF_REQUIRED/,
  );
  assert.throws(
    () => buildMungilProductionPrompt('image', { brief: 'A subject', palette: 'red' as never }),
    /MUNGIL_PROMPT_PALETTE_MUST_BE_AN_ARRAY/,
  );
  assert.throws(
    () => buildMungilProductionPrompt('image', { brief: 'A subject', constraints: [42] as never }),
    /MUNGIL_PROMPT_CONSTRAINTS_ITEM_MUST_BE_A_STRING/,
  );
});

test('prompt truncation counts Unicode code points and never splits surrogate pairs', () => {
  const brief = 'Lantern ' + '😀'.repeat(12_010);
  const prompt = buildMungilProductionPrompt('image', { brief });
  const source = prompt.split('ORIGINAL USER BRIEF (preserve meaning and distinctive details):\n')[1]!.split('\n\n')[0]!;
  assert.equal(Array.from(source).length, 12_000);
  assert.equal(source.includes('\uFFFD'), false);
  assert.ok(source.includes('😀'));
});

test('optional prompt context remains bounded', () => {
  const prompt = buildMungilProductionPrompt('image', {
    brief: 'A lantern fox',
    palette: Array.from({ length: 30 }, (_, index) => 'color-' + index),
    constraints: Array.from({ length: 30 }, (_, index) => 'rule-' + index),
  });
  assert.match(prompt, /color-11/);
  assert.doesNotMatch(prompt, /color-12/);
  assert.match(prompt, /rule-11/);
  assert.doesNotMatch(prompt, /rule-12/);
});

test('cross-modal identity anchor, contradiction detector, and budget-aware IR compiler operate deterministically', async () => {
  const {
    buildCharacterIdentityAnchor,
    formatCharacterIdentityAnchor,
    detectPromptContradictions,
    compileMungilPromptProgram,
  } = await import('./promptTemplates.ts');

  const anchorA = buildCharacterIdentityAnchor({
    name: 'Sora Lantern Keeper',
    brief: 'A lantern fox carrying a brass compass and red cloak across flooded rooftops.',
    visualStyle: 'pixel_art',
    palette: ['#d97706', '#1e293b', '#991b1b'],
  });
  const anchorB = buildCharacterIdentityAnchor({
    name: 'Sora Lantern Keeper',
    brief: 'A lantern fox carrying a brass compass and red cloak across flooded rooftops.',
    visualStyle: 'pixel_art',
    palette: ['#d97706', '#1e293b', '#991b1b'],
  });
  assert.equal(anchorA.id, anchorB.id);
  assert.ok(anchorA.equipment.includes('lantern'));
  assert.ok(anchorA.equipment.includes('compass'));
  assert.ok(anchorA.equipment.includes('cloak'));
  const formatted = formatCharacterIdentityAnchor(anchorA);
  assert.match(formatted, /Sora Lantern Keeper/);
  assert.match(formatted, /lantern, compass, cloak/);

  const contradictions = detectPromptContradictions('sprite', {
    brief: 'A pixel art lantern fox in a red cloak',
    negativePrompt: 'No lantern, no red cloak, no text',
    camera: 'First-person fisheye 3d perspective',
  });
  assert.ok(contradictions.some((c) => c.code === 'POSITIVE_NEGATIVE_OVERLAP'));
  assert.ok(contradictions.some((c) => c.code === 'CAMERA_PROJECTION_CONFLICT'));

  const spriteInput = {
    brief: 'A nimble lantern fox crossing bamboo rooftops.',
    title: 'Optional Rooftop Sprite Title',
    purpose: 'Optional explanatory purpose block explaining stage usage and proportions in crisp detail.',
    constraints: ['Keep 48x64 transparent frame padding'],
    palette: ['#d97706', '#1e293b', '#f8fafc'],
    camera: 'Side-on orthographic 2D',
  };
  const unbounded = compileMungilPromptProgram('sprite', spriteInput, {
    identityAnchor: anchorA,
  });
  const targetTokens = Math.max(128, unbounded.estimatedTokens - 45);
  const compiled = compileMungilPromptProgram('sprite', spriteInput, {
    maxEstimatedTokens: targetTokens,
    identityAnchor: anchorA,
  });
  assert.ok(compiled.estimatedTokens <= targetTokens);
  assert.ok(compiled.text.includes('A nimble lantern fox crossing bamboo rooftops.'));
  assert.ok(compiled.text.includes('IDENTITY / CONTINUITY ANCHORS'));
  assert.ok(compiled.text.includes('HARD CONSTRAINTS'));
  assert.ok(compiled.droppedOptionalSections.length > 0);
  assert.ok(compiled.droppedOptionalSections.includes('final_check'));

  const emojiBrief = 'Lantern fox ' + '🔥'.repeat(20) + ' crossing bamboo roofs.';
  const emojiCompiled = compileMungilPromptProgram('sprite', { brief: emojiBrief });
  assert.equal(emojiCompiled.codePoints, Array.from(emojiCompiled.text).length);
  assert.ok(emojiCompiled.text.includes('🔥'.repeat(20)));
});

test('visual prompt profiles embed Loomis and Notan constructive atelier guidance while non-visual profiles omit it', () => {
  for (const profile of ['image', 'sprite', 'texture', 'model3d', 'animation'] as const) {
    const prompt = buildMungilProductionPrompt(profile, { brief: 'Heroic knight warrior in dramatic chiaroscuro light' });
    assert.match(prompt, /CONSTRUCTIVE DRAWING \/ ATELIER/, profile);
    assert.match(prompt, /Loomis=8 heads/, profile);
    assert.match(prompt, /Notan light~36%/, profile);
    assert.match(prompt, /Andrew Loomis/, profile);
  }
  for (const profile of ['music', 'voice', 'narrative', 'repair'] as const) {
    const prompt = buildMungilProductionPrompt(profile, { brief: 'Heroic knight warrior in dramatic chiaroscuro light' });
    assert.doesNotMatch(prompt, /CONSTRUCTIVE DRAWING \/ ATELIER/, profile);
  }
});

test('compiled prompts carry the canonical profile output-acceptance boundary', () => {
  const image = buildMungilProductionPrompt('image', {
    brief: 'A photorealistic fictional forest guardian.',
    targetFormat: 'PNG image',
  });
  assert.match(image, /ENGINE OUTPUT ACCEPTANCE/);
  assert.match(image, /Provider image route accepts PNG\/JPEG\/WebP/);
  assert.match(image, /not a generic EngineGenerationArtifact format/);
  assert.match(image, /not full pixel decoding or visual QA/);

  const video = buildMungilProductionPrompt('video', {
    brief: 'A cinematic trailer of a fictional forest guardian.',
    targetFormat: 'MP4 video',
  });
  assert.match(video, /ENGINE OUTPUT ACCEPTANCE/);
  assert.match(video, /MP4\/WebM only through MIME\/signature\/size checks/);
  assert.match(video, /not generic EngineGenerationArtifact formats/);
  assert.match(video, /not fully demuxed\/decoded/);
});

test('prompt profile artifact contracts match the currently verified byte-format boundary', () => {
  assert.equal(PROMPT_PROFILE_VERSION, '2026.12.2');

  for (const profile of ['image', 'image-edit', 'image-background-removal', 'sprite', 'texture'] as const) {
    const contract = PROMPT_PROFILE_CONTRACTS[profile].outputContract;
    assert.match(contract, /PNG\/WebP|PNG\/JPEG\/WebP/);
    assert.match(contract, /not a generic EngineGenerationArtifact format|require downstream|decoded-pixel validation/i);
  }

  for (const profile of ['music', 'ambience', 'voice', 'sfx'] as const) {
    const contract = PROMPT_PROFILE_CONTRACTS[profile].outputContract;
    assert.match(contract, /WAV\/OGG/);
    assert.match(contract, /MP3|signature-only|signature\/size gate/i);
    assert.match(contract, /separate|remain separate|no full codec decode/i);
  }

  const model = PROMPT_PROFILE_CONTRACTS.model3d.outputContract;
  assert.match(model, /GLB bytes passing bounded glTF preflight/i);
  assert.match(model, /structured JSON procedural/i);
  assert.match(model, /runtime import require separate acceptance/i);

  const video = PROMPT_PROFILE_CONTRACTS.video.outputContract;
  assert.match(video, /storyboard\/shot-list JSON/i);
  assert.match(video, /individual PNG\/WebP frame/i);
  assert.match(video, /MP4\/WebM only through MIME\/signature\/size checks/i);
  assert.match(video, /not generic EngineGenerationArtifact formats/i);
  assert.match(video, /not fully demuxed\/decoded/i);
});

test('prompt templates emit distinct creative variation direction for identical briefs while keeping explicit intent intact', async () => {
  const { compileMungilPromptProgram } = await import('./promptTemplates.ts');
  const brief = 'A scarlet lantern courier crossing misty bamboo bridges, no text';
  const baseline = buildMungilProductionPrompt('image', { brief });
  assert.doesNotMatch(baseline, /CREATIVE VARIATION DIRECTION/);

  const variantA = buildMungilProductionPrompt('image', { brief, variationSeed: 100, variationIndex: 1 });
  const variantB = buildMungilProductionPrompt('image', { brief, variationSeed: 100, variationIndex: 2 });
  assert.match(variantA, /CREATIVE VARIATION DIRECTION/);
  assert.match(variantB, /CREATIVE VARIATION DIRECTION/);
  assert.notEqual(variantA, variantB);
  assert.ok(variantA.includes(brief));
  assert.ok(variantB.includes(brief));
  assert.match(variantA, /scarlet/i);
  assert.match(variantA, /no text/i);

  const compiledA = compileMungilPromptProgram('image', { brief, variationSeed: 100, variationIndex: 3 });
  const compiledB = compileMungilPromptProgram('image', { brief, variationSeed: 100, variationIndex: 4 });
  assert.ok(compiledA.sections.some((s) => s.id === 'creative_variation'));
  assert.notEqual(compiledA.text, compiledB.text);
});
