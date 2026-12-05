/**
 * Mungil Engine — Foundational Modular Architecture Barrel.
 * Separates core engine domains into Rendering, Input, Physics, and State Management
 * for minimal resource footprint on low-entry mobile hardware (Itel A70 / Android 5+).
 */

export * as RenderingModule from './rendering';
export * as InputModule from './input';
export * as PhysicsModule from './physics';
export * as StateModule from './state';

export {
  DynamicResolutionScaler,
  BatterySaverUtility,
  type DynamicResolutionOptions,
  type DynamicResolutionSnapshot,
  type BatterySaverOptions,
  type BatterySaverSnapshot,
  type PowerProfile,
  type PowerModeState,
  type EffectTier,
  type ScaledCanvasSize,
} from '../powerScaler';
export { InputActionHub, type InputAxisOut } from './input';
