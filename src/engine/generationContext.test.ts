import assert from 'node:assert/strict';
import test from 'node:test';
import { ART_STYLE_TO_ENGINE } from './artStyles.js';
import {
  ART_STYLES,
  sanitizeGenerationContext,
  validateGenerationContextInput,
} from './generationContext.js';

test('GenerationContext art-style vocabulary is derived from the canonical renderer map', () => {
  assert.deepEqual(ART_STYLES, Object.keys(ART_STYLE_TO_ENGINE));
  assert.equal(Object.isFrozen(ART_STYLES), true);
});

test('canonical GenerationContext sanitizer applies typed defaults and bounded strings', () => {
  assert.deepEqual(sanitizeGenerationContext({}), {
    CameraPerspective: 'side_scrolling',
    ArtStyle: 'pixel_art',
    SkillMovement: 'dash_slash',
    BehavioralStyle: 'heroic_guardian',
    DressStyle: 'traveler_cloak',
    HairStyle: 'windswept_short',
    DimensionMode: '2.5D',
    ColorMood: 'cinematic readable contrast',
  });
  const context = sanitizeGenerationContext({
    CameraPerspective: 'isometric',
    ArtStyle: 'lowpoly_3d',
    SkillMovement: 'heavy_slam',
    BehavioralStyle: 'stoic_tank',
    DressStyle: '  bronze sentinel  ',
    HairStyle: 'x'.repeat(160),
    DimensionMode: '3D',
    ColorMood: 'cold blue',
  });
  assert.equal(context.CameraPerspective, 'isometric');
  assert.equal(context.ArtStyle, 'lowpoly_3d');
  assert.equal(context.SkillMovement, 'heavy_slam');
  assert.equal(context.BehavioralStyle, 'stoic_tank');
  assert.equal(context.DressStyle, 'bronze sentinel');
  assert.equal(context.HairStyle.length, 120);
  assert.equal(context.DimensionMode, '3D');
  assert.equal(context.ColorMood, 'cold blue');
});

test('canonical GenerationContext sanitizer rejects unsafe enum values by falling back', () => {
  const context = sanitizeGenerationContext({
    CameraPerspective: 'remote-camera',
    ArtStyle: 'unknown-style',
    SkillMovement: 'arbitrary-action',
    BehavioralStyle: 'unknown-behavior',
    DimensionMode: '4D',
  });
  assert.equal(context.CameraPerspective, 'side_scrolling');
  assert.equal(context.ArtStyle, 'pixel_art');
  assert.equal(context.SkillMovement, 'dash_slash');
  assert.equal(context.BehavioralStyle, 'heroic_guardian');
  assert.equal(context.DimensionMode, '2.5D');
});

test('strict GenerationContext validator rejects unknown, mistyped, oversized and unsupported values', () => {
  assert.equal(validateGenerationContextInput({ ArtStyle: 'pixel_art', DimensionMode: '2.5D' }), null);
  assert.match(validateGenerationContextInput({ ArtStyle: 42 }) ?? '', /expected string/);
  assert.match(validateGenerationContextInput({ ArtStyle: 'unsupported-style' }) ?? '', /unsupported value/);
  assert.match(validateGenerationContextInput({ unknownField: 'x' }) ?? '', /unknown property/);
  assert.match(validateGenerationContextInput({ HairStyle: 'x'.repeat(121) }) ?? '', /too long/);
  assert.match(validateGenerationContextInput([]) ?? '', /object/);
  assert.match(validateGenerationContextInput({ DressStyle: 'cloak\\u0000evil' }) ?? '', /control characters/);
  assert.equal(validateGenerationContextInput({ DressStyle: '🔥'.repeat(120) }), null);
  assert.match(validateGenerationContextInput({ DressStyle: '🔥'.repeat(121) }) ?? '', /too long/);
});
