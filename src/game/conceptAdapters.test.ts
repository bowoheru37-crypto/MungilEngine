import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeConceptPrompt } from '../engine/conceptIntelligence';
import {
  applyConceptDraftToGenerationContext,
  attachConceptDraftToGameSpec,
  buildConceptGenerationDraft,
  toConceptAssetRequestHints,
  toEngineGenerationRequest,
  toHumanoidGenerationOptions,
} from '../engine/conceptAdapters';
import type { GameSpecV2 } from '../engine/gameSpecV2';
import type { GenerationContext } from '../engine/types';

function baseContext(): GenerationContext {
  return {
    CameraPerspective: 'isometric',
    ArtStyle: 'pixel_art',
    SkillMovement: 'idle_guard',
    BehavioralStyle: 'stoic_tank',
    DressStyle: 'Existing outfit',
    HairStyle: 'Existing hair',
    DimensionMode: '2D',
    ColorMood: 'Existing palette',
  };
}

test('maps explicit concept evidence into GenerationContext and humanoid options', () => {
  const analysis = analyzeConceptPrompt(
    'Build a 3D action RPG game for Android with an anime humanoid guardian who uses dash movement'
  );
  const draft = buildConceptGenerationDraft(analysis);

  assert.equal(draft.intent, 'hybrid');
  assert.equal(draft.generationContext.DimensionMode, '3D');
  assert.equal(draft.generationContext.ArtStyle, 'anime_cel');
  assert.equal(draft.generationContext.SkillMovement, 'dash_slash');
  assert.equal(draft.generationContext.BehavioralStyle, 'heroic_guardian');
  assert.equal(draft.humanoidOptions.artStyle, 'anime');
});

test('maps explicit humanoid body and quality hints without guessing defaults', () => {
  const analysis = analyzeConceptPrompt('Create a chibi anime humanoid with cinematic quality');
  const draft = buildConceptGenerationDraft(analysis);

  assert.equal(draft.humanoidOptions.artStyle, 'anime');
  assert.equal(draft.humanoidOptions.bodyType, 'chibi');
  assert.equal(draft.humanoidOptions.qualityTier, 'cinematic');
});

test('does not invent humanoid settings when the prompt does not specify them', () => {
  const draft = buildConceptGenerationDraft(analyzeConceptPrompt('Create a humanoid character'));
  assert.deepEqual(draft.humanoidOptions, {});
  assert.deepEqual(draft.generationContext, {});
});

test('conflicting dimensions and movement hints are left unchanged with warnings', () => {
  const draft = buildConceptGenerationDraft(
    analyzeConceptPrompt('Create a 2D and 3D anime guardian with dash and stealth movement')
  );
  assert.equal(draft.generationContext.DimensionMode, undefined);
  assert.equal(draft.generationContext.SkillMovement, undefined);
  assert.ok(draft.warnings.some((warning) => warning.includes('Dimension')));
  assert.ok(draft.warnings.some((warning) => warning.includes('movement skills')));
});

test('applies only explicit context fields and preserves all other settings', () => {
  const current = baseContext();
  const draft = buildConceptGenerationDraft(
    analyzeConceptPrompt('Create a 3D anime guardian with dash movement')
  );
  const updated = applyConceptDraftToGenerationContext(current, draft);

  assert.equal(updated.DimensionMode, '3D');
  assert.equal(updated.ArtStyle, 'anime_cel');
  assert.equal(updated.SkillMovement, 'dash_slash');
  assert.equal(updated.BehavioralStyle, 'heroic_guardian');
  assert.equal(updated.CameraPerspective, current.CameraPerspective);
  assert.equal(updated.DressStyle, current.DressStyle);
  assert.equal(updated.HairStyle, current.HairStyle);
  assert.equal(updated.ColorMood, current.ColorMood);
});

test('attaches the versioned concept draft without replacing existing GameSpec metadata', () => {
  const draft = buildConceptGenerationDraft(analyzeConceptPrompt('Build an offline 3D action RPG'));
  const spec = {
    meta: { originalPrompt: 'Keep this original prompt unchanged' },
    customDimensions: { existingDimension: 'preserve-me' },
  } as unknown as GameSpecV2;

  const attached = attachConceptDraftToGameSpec(spec, draft);
  assert.equal(attached.meta.originalPrompt, spec.meta.originalPrompt);
  assert.equal(attached.customDimensions.existingDimension, 'preserve-me');
  assert.deepEqual(attached.customDimensions.mungilConceptDraft, draft);
});

test('produces a provenance-preserving asset request hint without changing the API payload', () => {
  const draft = buildConceptGenerationDraft(
    analyzeConceptPrompt('Create a 3D anime humanoid for Android at 60 fps, offline')
  );
  const hints = toConceptAssetRequestHints(draft);
  assert.equal(hints.sourceChecksum, draft.sourceChecksum);
  assert.equal(hints.sourcePrompt, draft.sourcePrompt);
  assert.equal(hints.intent, draft.intent);
  assert.deepEqual(hints.platforms, ['android']);
  assert.deepEqual(hints.dimensions, ['3D']);
  assert.equal(hints.offlineRequired, true);
  assert.equal(hints.targetFps, 60);
});

test('creates a humanoid request while retaining the user seed', () => {
  const draft = buildConceptGenerationDraft(
    analyzeConceptPrompt('Create a chibi anime humanoid with cinematic quality')
  );
  const options = toHumanoidGenerationOptions(draft, 77);
  assert.equal(options.prompt, draft.sourcePrompt);
  assert.equal(options.seed, 77);
  assert.equal(options.artStyle, 'anime');
  assert.equal(options.bodyType, 'chibi');
  assert.equal(options.qualityTier, 'cinematic');
});

test('projects P9 analysis into explicit canonical generation targets and modules', () => {
  const draft = buildConceptGenerationDraft(
    analyzeConceptPrompt('Create a 3D anime humanoid action RPG for Android, offline, 60 fps')
  );
  const result = toEngineGenerationRequest(draft, 2026, ['game_blueprint', 'humanoid_model', 'glb', 'hud_layout', 'audiovisual'], ['ai', 'mechanics', 'logic', 'process', 'algorithms']);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.seed, 2026);
    assert.equal(result.value.sourceChecksum, draft.sourceChecksum);
    assert.equal(result.value.sourcePrompt, draft.sourcePrompt);
    assert.deepEqual(result.value.targets, ['game_blueprint', 'humanoid_model', 'glb', 'hud_layout', 'audiovisual']);
    assert.deepEqual(result.value.modules, ['ai', 'mechanics', 'logic', 'process', 'algorithms']);
    assert.deepEqual(result.value.constraints.platforms, ['android']);
    assert.equal(result.value.constraints.targetFps, 60);
  }
});
