/** Mungil Engine modular architecture barrel. */
export * as RenderingModule from './rendering';
export * as InputModule from './input';
export * as PhysicsModule from './physics';
export * as MovementModule from './movement';
export * as StateModule from './state';
export { DynamicResolutionScaler, BatterySaverUtility, type DynamicResolutionOptions, type DynamicResolutionSnapshot, type BatterySaverOptions, type BatterySaverSnapshot, type PowerScheduleDecision, type PowerProfile, type PowerModeState, type ThermalPressureLevel, type EffectTier, type ScaledCanvasSize } from '../powerScaler';
export { InputActionHub, type InputAxisOut } from './input';
export * from './movement';

export * as AiModule from '../enemyAiSystem';
export * from '../enemyAiSystem';
