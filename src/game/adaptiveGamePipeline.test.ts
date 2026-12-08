import { describe, expect, it } from 'vitest';
import { createAdaptiveGamePlan, validateAdaptiveGamePlan } from '../engine/adaptiveGamePipeline.ts';

describe('adaptive game production planning', () => {
  it('selects a sprite platformer from Indonesian prompt cues', () => {
    const plan = createAdaptiveGamePlan('Buat game platformer 2D pixel art, karakter melompat dan mengumpulkan koin');
    expect(plan.decisions.dimension).toBe('2D');
    expect(plan.decisions.gameplayMode).toBe('platformer');
    expect(plan.decisions.camera.preset).toBe('side_scrolling');
    expect(plan.assets.find(x => x.role === 'player')?.acceptedFormats).toContain('png');
    expect(validateAdaptiveGamePlan(plan)).toEqual([]);
  });

  it('selects 3D first person shooter and model formats', () => {
    const plan = createAdaptiveGamePlan('Create a 3D first person shooter with GLB enemies');
    expect(plan.decisions.dimension).toBe('3D');
    expect(plan.decisions.gameplayMode).toBe('shooter');
    expect(plan.decisions.camera.preset).toBe('first_person');
    expect(plan.assets.find(x => x.role === 'player')?.acceptedFormats).toContain('glb');
  });

  it('keeps explicit settings authoritative', () => {
    const plan = createAdaptiveGamePlan('pixel platformer', { preferredDimension: '3D', preferredCamera: 'third_person', platform: 'web' });
    expect(plan.decisions.dimension).toBe('3D');
    expect(plan.decisions.camera.preset).toBe('third_person');
    expect(plan.decisions.platform).toBe('web');
  });

  it('does not invent a gameplay mode for an underspecified prompt', () => {
    const plan = createAdaptiveGamePlan('A quiet world made of glass');
    expect(plan.decisions.gameplayMode).toBe('unknown');
    expect(plan.assumptions.length).toBeGreaterThan(0);
  });

  it('records provenance and rejects mutated prompt identity', () => {
    const plan = createAdaptiveGamePlan('Harvest herbs in a cozy village');
    expect(validateAdaptiveGamePlan(plan)).toEqual([]);
    plan.sourcePrompt = 'changed';
    expect(validateAdaptiveGamePlan(plan)).toContain('Prompt provenance mismatch');
  });
});
