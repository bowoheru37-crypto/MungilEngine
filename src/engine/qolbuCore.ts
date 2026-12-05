export interface EngineLayerSpec {
  layer: number;
  name: string;
  purpose: string;
}

export const LAYER_ARCHITECTURE_12: readonly EngineLayerSpec[] = [
  { layer: 0, name: 'Foundation & Fixed-Step Core', purpose: 'Zero-GC loop, SoA pools, deterministic bounds' },
  { layer: 1, name: 'MPAK7 Asset Pipeline', purpose: '280/300MB LRU cache, ASTC/atlas budgets, pre-pooling' },
  { layer: 2, name: 'World Simulation & Quests', purpose: '3-chapter loop, chunk streaming, spatial grid' },
  { layer: 3, name: 'Forward Mobile Rendering', purpose: '<=35 draw calls, 10-slot material ramp, culling' },
  { layer: 4, name: 'Character & Loomis Sprite V6', purpose: '5-stage Loomis synthesis, hue-shift, selective outline' },
  { layer: 5, name: 'Utility & Adaptive AI (15Hz)', purpose: 'Solo/Co-Play/VS Boss tactical decision engine' },
  { layer: 6, name: 'Zero-KB WebAudio Foley Synth', purpose: '16-voice pooled procedural SFX & BGM stems' },
  { layer: 7, name: 'Gameplay & No-Code Rules', purpose: 'Physics presets, triggers, event sheet logic' },
  { layer: 8, name: 'Network & FNV-1a Persistence', purpose: 'Checksummed save/load slots & NaN guards' },
  { layer: 9, name: 'Scene & Physics Inspector', purpose: 'Entity transforms, colliders, preset switcher' },
  { layer: 10, name: 'Accessibility & Eco Scaling', purpose: '44px+ touch targets, 30 FPS cap, 0.85x render scale' },
  { layer: 11, name: 'Ecosystem Fusion & MCP Bridge', purpose: '12-engine pattern fusion & Qolbu MCP assistant' },
];
