/**
 * Mungil Engine — Dynamic Resolution Scaler & Battery-Saver Utility.
 * Designed for entry-level Android devices (e.g., Itel A70 / Android 5+) to sustain
 * steady 30–60 FPS pacing while minimizing thermal load, GPU fill-rate, and battery drain.
 */

export type PowerProfile = 'auto' | 'battery_saver' | 'balanced' | 'performance';
export type PowerModeState = 'active' | 'idle_throttled' | 'low_battery' | 'battery_saver' | 'background_paused';
export type EffectTier = 'minimal' | 'balanced' | 'crisp';
export type ThermalPressureLevel = 'none' | 'light' | 'moderate' | 'severe' | 'critical';

export interface DynamicResolutionOptions {
  targetFps?: number;
  minScale?: number;
  maxScale?: number;
  initialScale?: number;
  maxDpr?: number;
  sampleCount?: number;
  cooldownFrames?: number;
  stepDown?: number;
  stepUp?: number;
}

export interface DynamicResolutionSnapshot {
  renderScale: number;
  maxScaleCap: number;
  targetFps: number;
  averageWorkMs: number;
  effectTier: EffectTier;
  shadowsRecommended: boolean;
}

export interface ScaledCanvasSize {
  width: number;
  height: number;
  pixelRatio: number;
  effectiveScale: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class DynamicResolutionScaler {
  readonly minScale: number;
  readonly maxScale: number;
  readonly maxDpr: number;
  readonly cooldownFrames: number;
  readonly stepDown: number;
  readonly stepUp: number;

  private readonly samples: Float32Array;
  private cursor = 0;
  private count = 0;
  private sum = 0;

  private _targetFps: number;
  private _scale: number;
  private _maxScaleCap: number;
  private cooldownRemaining = 0;
  private fastEvalStreak = 0;
  private sinceEval = 0;

  constructor(options: DynamicResolutionOptions = {}) {
    this.minScale = clamp(Number.isFinite(options.minScale) ? options.minScale! : 0.55, 0.4, 0.95);
    this.maxScale = clamp(Number.isFinite(options.maxScale) ? options.maxScale! : 1.0, this.minScale, 1.0);
    this.maxDpr = clamp(Number.isFinite(options.maxDpr) ? options.maxDpr! : 1.5, 1.0, 2.0);
    this._targetFps = clamp(Number.isFinite(options.targetFps) ? options.targetFps! : 30, 15, 60);
    this._maxScaleCap = this.maxScale;
    this._scale = clamp(
      Number.isFinite(options.initialScale) ? options.initialScale! : 0.85,
      this.minScale,
      this.maxScale
    );

    const reqSamples = Number.isFinite(options.sampleCount) ? Math.floor(options.sampleCount!) : 30;
    this.samples = new Float32Array(clamp(reqSamples, 12, 180));
    this.cooldownFrames = clamp(
      Number.isFinite(options.cooldownFrames) ? Math.floor(options.cooldownFrames!) : 15,
      4,
      120
    );
    this.stepDown = clamp(Number.isFinite(options.stepDown) ? options.stepDown! : 0.08, 0.02, 0.25);
    this.stepUp = clamp(Number.isFinite(options.stepUp) ? options.stepUp! : 0.05, 0.01, 0.2);
  }

  get targetFps(): number {
    return this._targetFps;
  }

  get renderScale(): number {
    return Number(this._scale.toFixed(3));
  }

  get maxScaleCap(): number {
    return this._maxScaleCap;
  }

  get averageWorkMs(): number {
    return this.count > 0 ? this.sum / this.count : 0;
  }

  get effectTier(): EffectTier {
    if (this._scale <= 0.68) return 'minimal';
    if (this._scale < 0.91) return 'balanced';
    return 'crisp';
  }

  get shadowsRecommended(): boolean {
    return this._scale >= 0.78 && this._maxScaleCap >= 0.8;
  }

  setTargetFps(fps: number): void {
    if (!Number.isFinite(fps)) return;
    this._targetFps = clamp(fps, 15, 60);
  }

  setMaxScaleCap(cap: number): number {
    if (!Number.isFinite(cap)) return this._scale;
    this._maxScaleCap = clamp(cap, this.minScale, this.maxScale);
    if (this._scale > this._maxScaleCap) {
      this._scale = this._maxScaleCap;
    }
    return this.renderScale;
  }

  reset(scale = 0.85): void {
    this.samples.fill(0);
    this.cursor = 0;
    this.count = 0;
    this.sum = 0;
    this.cooldownRemaining = 0;
    this.fastEvalStreak = 0;
    this.sinceEval = 0;
    this._scale = clamp(scale, this.minScale, this._maxScaleCap);
  }

  /**
   * Feeds real-time render/frame work duration (ms) and optional observed FPS.
   * Applies hysteretic resolution stepping to sustain target FPS without oscillation.
   */
  recordFrame(frameWorkMs: number, observedFps?: number): number {
    if (!Number.isFinite(frameWorkMs) || frameWorkMs < 0 || frameWorkMs > 1000) {
      return this.renderScale;
    }

    if (this.count === this.samples.length) {
      this.sum -= this.samples[this.cursor];
    } else {
      this.count += 1;
    }
    this.samples[this.cursor] = frameWorkMs;
    this.sum += frameWorkMs;
    this.cursor = (this.cursor + 1) % this.samples.length;

    if (this.cooldownRemaining > 0) {
      this.cooldownRemaining -= 1;
    }

    if (this.count < this.samples.length) {
      return this.renderScale;
    }

    this.sinceEval += 1;
    const evalStride = Math.max(6, Math.floor(this.samples.length / 2));
    if (this.sinceEval < evalStride || this.cooldownRemaining > 0) {
      return this.renderScale;
    }
    this.sinceEval = 0;

    const avgMs = this.sum / this.count;
    const budgetMs = 1000 / this._targetFps;
    const downThreshold = budgetMs * 0.78;
    const upThreshold = budgetMs * 0.44;
    const fpsUnderTarget =
      typeof observedFps === 'number' &&
      Number.isFinite(observedFps) &&
      observedFps > 0 &&
      observedFps < this._targetFps * 0.84;

    if (avgMs > downThreshold || fpsUnderTarget) {
      this.fastEvalStreak = 0;
      if (this._scale > this.minScale) {
        this._scale = clamp(this._scale - this.stepDown, this.minScale, this._maxScaleCap);
        this.cooldownRemaining = this.cooldownFrames;
      }
    } else if (avgMs < upThreshold && !fpsUnderTarget) {
      this.fastEvalStreak += 1;
      if (this.fastEvalStreak >= 2 && this._scale < this._maxScaleCap) {
        this._scale = clamp(this._scale + this.stepUp, this.minScale, this._maxScaleCap);
        this.fastEvalStreak = 0;
        this.cooldownRemaining = this.cooldownFrames;
      }
    } else {
      this.fastEvalStreak = 0;
    }

    return this.renderScale;
  }

  computeCanvasSize(
    logicalWidth: number,
    logicalHeight: number,
    deviceDpr = 1,
    forceDpr1 = false
  ): ScaledCanvasSize {
    const safeW = Math.max(320, Number.isFinite(logicalWidth) ? logicalWidth : 800);
    const safeH = Math.max(180, Number.isFinite(logicalHeight) ? logicalHeight : 450);
    const baseDpr = forceDpr1 ? 1 : clamp(Number.isFinite(deviceDpr) ? deviceDpr : 1, 1, this.maxDpr);
    const effectiveScale = clamp(this._scale, this.minScale, this._maxScaleCap);
    const pixelRatio = Number((baseDpr * effectiveScale).toFixed(3));
    return {
      width: Math.max(320, Math.round(safeW * effectiveScale)),
      height: Math.max(180, Math.round(safeH * effectiveScale)),
      pixelRatio,
      effectiveScale: Number(effectiveScale.toFixed(3)),
    };
  }

  snapshot(): DynamicResolutionSnapshot {
    return {
      renderScale: this.renderScale,
      maxScaleCap: this._maxScaleCap,
      targetFps: this._targetFps,
      averageWorkMs: Number(this.averageWorkMs.toFixed(2)),
      effectTier: this.effectTier,
      shadowsRecommended: this.shadowsRecommended,
    };
  }
}

export interface BatterySaverOptions {
  profile?: PowerProfile;
  activeFps?: number;
  idleFps?: number;
  deepIdleFps?: number;
  idleThresholdMs?: number;
  deepIdleThresholdMs?: number;
  lowBatteryThreshold?: number;
  thermalTriggerFrames?: number;
  thermalRecoveryFrames?: number;
  thermalPressure?: ThermalPressureLevel;
  nowMs?: number;
}

export interface BatterySaverSnapshot {
  mode: PowerModeState;
  profile: PowerProfile;
  targetFps: number;
  recommendedMaxScale: number;
  allowShadows: boolean;
  allowPostProcessing: boolean;
  particleCapScale: number;
  simSubstepCap: number;
  audioLowPower: boolean;
  thermalThrottled: boolean;
  deepIdle: boolean;
  idleMs: number;
  batteryLevel: number;
  batteryCharging: boolean;
  documentHidden: boolean;
}

export interface PowerScheduleDecision {
  mode: PowerModeState;
  targetFps: number;
  shouldSimulate: boolean;
  shouldRender: boolean;
  shouldPauseLoop: boolean;
  useTimeout: boolean;
  delayMs: number;
  recommendedMaxScale: number;
  allowShadows: boolean;
  allowPostProcessing: boolean;
  particleCapScale: number;
  simSubstepCap: number;
  audioLowPower: boolean;
  thermalThrottled: boolean;
  deepIdle: boolean;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener: (event: string, fn: () => void) => void;
  removeEventListener?: (event: string, fn: () => void) => void;
}

interface NavigatorBatteryLike {
  getBattery?: () => Promise<BatteryManagerLike>;
}

interface DocumentVisibilityLike {
  hidden?: boolean;
  addEventListener?: (event: string, fn: () => void) => void;
  removeEventListener?: (event: string, fn: () => void) => void;
}

export class BatterySaverUtility {
  readonly idleFps: number;
  readonly deepIdleFps: number;
  readonly idleThresholdMs: number;
  readonly deepIdleThresholdMs: number;
  readonly lowBatteryThreshold: number;
  readonly thermalTriggerFrames: number;
  readonly thermalRecoveryFrames: number;

  private _profile: PowerProfile;
  private _activeFps: number;
  private lastInteractionMs: number;
  private lastRenderMs = 0;
  private batteryLevel = 1.0;
  private batteryCharging = true;
  private documentHidden = false;
  private thermalSlowStreak = 0;
  private thermalFastStreak = 0;
  private _thermalSeverity: 0 | 1 | 2 = 0;
  private _thermalPressure: ThermalPressureLevel = 'none';
  private readonly wakeListeners = new Set<() => void>();

  // Zero-allocation scalar evaluation scratch state updated in-place by computeDecisionValues().
  private _evalMode: PowerModeState = 'active';
  private _evalTargetFps = 30;
  private _evalRecommendedMaxScale = 1.0;
  private _evalAllowShadows = true;
  private _evalAllowPostProcessing = true;
  private _evalParticleCapScale = 1.0;
  private _evalSimSubstepCap = 4;
  private _evalAudioLowPower = false;
  private _evalThermalThrottled = false;
  private _evalDeepIdle = false;
  private _evalIdleMs = 0;

  constructor(options: BatterySaverOptions = {}) {
    this._profile = options.profile ?? 'auto';
    this._activeFps = clamp(Number.isFinite(options.activeFps) ? options.activeFps! : 30, 15, 120);
    this.idleFps = clamp(Number.isFinite(options.idleFps) ? options.idleFps! : 12, 4, this._activeFps);
    this.deepIdleFps = clamp(
      Number.isFinite(options.deepIdleFps) ? options.deepIdleFps! : 4,
      2,
      this.idleFps
    );
    this.idleThresholdMs = Math.max(1000, Number.isFinite(options.idleThresholdMs) ? options.idleThresholdMs! : 8000);
    this.deepIdleThresholdMs = Math.max(
      this.idleThresholdMs + 2000,
      Number.isFinite(options.deepIdleThresholdMs) ? options.deepIdleThresholdMs! : 25000
    );
    this.lowBatteryThreshold = clamp(
      Number.isFinite(options.lowBatteryThreshold) ? options.lowBatteryThreshold! : 0.2,
      0.05,
      0.5
    );
    this.thermalTriggerFrames = clamp(
      Number.isFinite(options.thermalTriggerFrames) ? Math.floor(options.thermalTriggerFrames!) : 12,
      4,
      120
    );
    this.thermalRecoveryFrames = clamp(
      Number.isFinite(options.thermalRecoveryFrames) ? Math.floor(options.thermalRecoveryFrames!) : 45,
      10,
      300
    );
    this._thermalPressure = options.thermalPressure ?? 'none';
    this.lastInteractionMs = Number.isFinite(options.nowMs) ? options.nowMs! : 0;
  }

  get profile(): PowerProfile {
    return this._profile;
  }

  get activeFps(): number {
    return this._activeFps;
  }

  get thermalPressure(): ThermalPressureLevel {
    return this._thermalPressure;
  }

  get thermalSeverity(): number {
    return Math.max(this._thermalSeverity, this.externalPressureSeverity());
  }

  get thermalThrottled(): boolean {
    return this.thermalSeverity > 0 && this._profile !== 'performance';
  }

  private externalPressureSeverity(): 0 | 1 | 2 {
    if (this._thermalPressure === 'severe' || this._thermalPressure === 'critical') return 2;
    if (this._thermalPressure === 'moderate') return 1;
    return 0;
  }

  private notifyWakeListeners(): void {
    for (const listener of this.wakeListeners) {
      listener();
    }
  }

  setProfile(profile: PowerProfile): void {
    const prev = this._profile;
    this._profile = profile;
    this.lastRenderMs = 0;
    if (profile === 'performance') {
      this._thermalSeverity = 0;
      this.thermalSlowStreak = 0;
      this.thermalFastStreak = 0;
    }
    if (prev !== profile && !this.documentHidden) {
      this.notifyWakeListeners();
    }
  }

  setActiveFps(fps: number): void {
    if (!Number.isFinite(fps)) return;
    const next = clamp(fps, 15, 120);
    const prev = this._activeFps;
    this._activeFps = next;
    this.lastRenderMs = 0;
    if (prev !== next && !this.documentHidden) {
      this.notifyWakeListeners();
    }
  }

  setThermalPressure(level: ThermalPressureLevel): void {
    const prevSeverity = this.thermalSeverity;
    this._thermalPressure = level;
    if (level === 'none') {
      this.thermalSlowStreak = 0;
    }
    if (!this.documentHidden && this.thermalSeverity !== prevSeverity) {
      this.lastRenderMs = 0;
      this.notifyWakeListeners();
    }
  }

  setHidden(hidden: boolean, nowMs?: number): void {
    const wasHidden = this.documentHidden;
    this.documentHidden = Boolean(hidden);
    if (!this.documentHidden) {
      if (typeof nowMs === 'number' && Number.isFinite(nowMs)) {
        this.recordInteraction(nowMs);
      } else if (wasHidden) {
        this.lastRenderMs = 0;
        this.notifyWakeListeners();
      }
    }
  }

  recordInteraction(nowMs: number): void {
    if (Number.isFinite(nowMs)) {
      this.lastInteractionMs = nowMs;
      this.lastRenderMs = 0;
      this.notifyWakeListeners();
    }
  }

  onWake(listener: () => void): () => void {
    this.wakeListeners.add(listener);
    return () => {
      this.wakeListeners.delete(listener);
    };
  }

  updateBattery(level: number, charging: boolean): void {
    if (Number.isFinite(level)) {
      this.batteryLevel = clamp(level, 0, 1);
    }
    this.batteryCharging = Boolean(charging);
  }

  /**
   * Tracks sustained slow frame execution relative to active frame budget and engages
   * tiered hysteretic thermal/CPU throttling before the OS downclocks the SoC.
   */
  recordFrameWorkMs(workMs: number): boolean {
    if (this._profile === 'performance' || !Number.isFinite(workMs) || workMs < 0 || workMs > 1000) {
      return this.thermalThrottled;
    }
    // Evaluate thresholds against the configured base active budget so dropping target FPS
    // under thermal throttle does not immediately self-clear on the next frame (ping-pong guard).
    const baseBudgetMs = 1000 / this._activeFps;
    if (workMs >= baseBudgetMs * 0.82) {
      this.thermalSlowStreak += 1;
      this.thermalFastStreak = 0;
      if (this._thermalSeverity === 0 && this.thermalSlowStreak >= this.thermalTriggerFrames) {
        this._thermalSeverity = 1;
        this.thermalSlowStreak = 0;
      } else if (
        this._thermalSeverity === 1 &&
        (this.thermalSlowStreak >= this.thermalTriggerFrames * 2 ||
          (workMs >= baseBudgetMs * 1.15 && this.thermalSlowStreak >= this.thermalTriggerFrames))
      ) {
        this._thermalSeverity = 2;
        this.thermalSlowStreak = 0;
      }
    } else if (workMs <= baseBudgetMs * 0.55) {
      this.thermalFastStreak += 1;
      this.thermalSlowStreak = 0;
      if (this._thermalSeverity > 0 && this.thermalFastStreak >= this.thermalRecoveryFrames) {
        this._thermalSeverity = (this._thermalSeverity - 1) as 0 | 1;
        this.thermalFastStreak = 0;
      }
    } else {
      this.thermalSlowStreak = Math.max(0, this.thermalSlowStreak - 1);
      this.thermalFastStreak = 0;
    }
    return this.thermalThrottled;
  }

  resetThermalThrottle(): void {
    this._thermalSeverity = 0;
    this.thermalSlowStreak = 0;
    this.thermalFastStreak = 0;
  }

  /**
   * Binds Browser Battery Status API + visibilitychange safely (falls back cleanly if unsupported).
   * Returns an idempotent detach cleanup callback.
   */
  attachBatteryMonitor(nav?: NavigatorBatteryLike, doc?: DocumentVisibilityLike): () => void {
    let disposed = false;
    let attachedBattery: BatteryManagerLike | null = null;
    let onBatteryChange: (() => void) | null = null;

    if (nav && typeof nav.getBattery === 'function') {
      nav
        .getBattery()
        .then((bat) => {
          if (disposed || !bat) return;
          attachedBattery = bat;
          this.updateBattery(bat.level, bat.charging);
          onBatteryChange = () => this.updateBattery(bat.level, bat.charging);
          bat.addEventListener('levelchange', onBatteryChange);
          bat.addEventListener('chargingchange', onBatteryChange);
        })
        .catch(() => undefined);
    }

    const onVisibility = () => {
      if (!doc) return;
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      this.setHidden(Boolean(doc.hidden), now);
    };

    if (doc && typeof doc.addEventListener === 'function') {
      this.documentHidden = Boolean(doc.hidden);
      doc.addEventListener('visibilitychange', onVisibility);
    }

    return () => {
      if (disposed) return;
      disposed = true;
      if (attachedBattery && onBatteryChange && typeof attachedBattery.removeEventListener === 'function') {
        attachedBattery.removeEventListener('levelchange', onBatteryChange);
        attachedBattery.removeEventListener('chargingchange', onBatteryChange);
      }
      if (doc && typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }

  private computeDecisionValues(nowMs: number): void {
    const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
    const idleMs = Math.max(0, safeNow - this.lastInteractionMs);
    const lowBattery = !this.batteryCharging && this.batteryLevel <= this.lowBatteryThreshold;
    const isIdle = this._profile !== 'performance' && idleMs >= this.idleThresholdMs;
    const isDeepIdle = this._profile !== 'performance' && idleMs >= this.deepIdleThresholdMs;

    let mode: PowerModeState = 'active';
    if (this.documentHidden) {
      mode = 'background_paused';
    } else if (lowBattery) {
      mode = 'low_battery';
    } else if (this._profile === 'battery_saver') {
      mode = isIdle ? 'idle_throttled' : 'battery_saver';
    } else if (isIdle) {
      mode = 'idle_throttled';
    }

    let targetFps = this._activeFps;
    let recommendedMaxScale = 1.0;
    let allowShadows = true;
    let allowPostProcessing = this._profile !== 'battery_saver';
    let particleCapScale = 1.0;
    let simSubstepCap = 4;

    if (mode === 'background_paused') {
      targetFps = 0;
      recommendedMaxScale = 0.65;
      allowShadows = false;
      allowPostProcessing = false;
      particleCapScale = 0;
      simSubstepCap = 0;
    } else if (mode === 'low_battery') {
      targetFps = isDeepIdle
        ? this.deepIdleFps
        : isIdle
          ? Math.min(this.idleFps, 12)
          : Math.min(this._activeFps, 30);
      recommendedMaxScale = 0.72;
      allowShadows = false;
      allowPostProcessing = false;
      particleCapScale = isDeepIdle ? 0.25 : 0.45;
      simSubstepCap = 2;
    } else if (mode === 'battery_saver') {
      targetFps = Math.min(this._activeFps, 30);
      recommendedMaxScale = 0.78;
      allowShadows = false;
      allowPostProcessing = false;
      particleCapScale = 0.6;
      simSubstepCap = 2;
    } else if (mode === 'idle_throttled') {
      targetFps = isDeepIdle ? this.deepIdleFps : this.idleFps;
      recommendedMaxScale = isDeepIdle ? 0.75 : 0.85;
      allowShadows = false;
      allowPostProcessing = false;
      particleCapScale = isDeepIdle ? 0.25 : 0.5;
      simSubstepCap = 2;
    } else if (this._profile === 'balanced') {
      targetFps = Math.min(this._activeFps, 45);
      recommendedMaxScale = 0.92;
      allowShadows = true;
      allowPostProcessing = false;
      particleCapScale = 0.8;
      simSubstepCap = 3;
    }

    const activeSeverity =
      mode !== 'background_paused' && this._profile !== 'performance' ? this.thermalSeverity : 0;
    const thermal = activeSeverity > 0;
    if (activeSeverity === 1) {
      targetFps = Math.min(targetFps, 30);
      recommendedMaxScale = Math.min(recommendedMaxScale, 0.78);
      allowShadows = false;
      allowPostProcessing = false;
      particleCapScale = Math.min(particleCapScale, 0.55);
      simSubstepCap = Math.min(simSubstepCap, 2);
    } else if (activeSeverity >= 2) {
      const severeCap = this._thermalPressure === 'critical' ? 20 : 24;
      targetFps = Math.min(targetFps, severeCap);
      recommendedMaxScale = Math.min(recommendedMaxScale, 0.65);
      allowShadows = false;
      allowPostProcessing = false;
      particleCapScale = Math.min(particleCapScale, 0.35);
      simSubstepCap = Math.min(simSubstepCap, 1);
    } else if (this._thermalPressure === 'light' && mode !== 'background_paused' && this._profile !== 'performance') {
      allowPostProcessing = false;
      particleCapScale = Math.min(particleCapScale, 0.8);
    }

    this._evalMode = mode;
    this._evalTargetFps = targetFps;
    this._evalRecommendedMaxScale = recommendedMaxScale;
    this._evalAllowShadows = allowShadows;
    this._evalAllowPostProcessing = allowPostProcessing;
    this._evalParticleCapScale = particleCapScale;
    this._evalSimSubstepCap = simSubstepCap;
    this._evalAudioLowPower =
      mode === 'background_paused' ||
      mode === 'low_battery' ||
      mode === 'battery_saver' ||
      mode === 'idle_throttled' ||
      thermal;
    this._evalThermalThrottled = thermal;
    this._evalDeepIdle = isDeepIdle && mode !== 'background_paused' && mode !== 'active';
    this._evalIdleMs = idleMs;
  }

  private shouldEmitFrame(safeNow: number, targetFps: number): boolean {
    if (targetFps <= 0) {
      return false;
    }
    const minIntervalMs = 1000 / targetFps;
    // Adaptive vsync jitter tolerance for >=24 FPS loops keeps 30 FPS on 60Hz panels
    // from dropping to 20 FPS when RAF callbacks arrive 1–2.8ms early.
    const jitterToleranceMs = targetFps >= 24 ? Math.min(2.8, minIntervalMs * 0.085) : 0.5;
    if (
      this.lastRenderMs === 0 ||
      safeNow < this.lastRenderMs ||
      safeNow - this.lastRenderMs >= minIntervalMs - jitterToleranceMs
    ) {
      this.lastRenderMs = safeNow;
      return true;
    }
    return false;
  }

  /** Zero-allocation ceiling query for resolution sync without constructing a snapshot. */
  getRecommendedMaxScale(nowMs: number): number {
    this.computeDecisionValues(nowMs);
    return this._evalRecommendedMaxScale;
  }

  evaluate(nowMs: number): BatterySaverSnapshot {
    this.computeDecisionValues(nowMs);
    return {
      mode: this._evalMode,
      profile: this._profile,
      targetFps: this._evalTargetFps,
      recommendedMaxScale: this._evalRecommendedMaxScale,
      allowShadows: this._evalAllowShadows,
      allowPostProcessing: this._evalAllowPostProcessing,
      particleCapScale: this._evalParticleCapScale,
      simSubstepCap: this._evalSimSubstepCap,
      audioLowPower: this._evalAudioLowPower,
      thermalThrottled: this._evalThermalThrottled,
      deepIdle: this._evalDeepIdle,
      idleMs: this._evalIdleMs,
      batteryLevel: this.batteryLevel,
      batteryCharging: this.batteryCharging,
      documentHidden: this.documentHidden,
    };
  }

  shouldRenderFrame(nowMs: number): boolean {
    const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
    this.computeDecisionValues(safeNow);
    return this.shouldEmitFrame(safeNow, this._evalTargetFps);
  }

  /** Zero-allocation frame scheduler decision for viewport RAF/timeout loops. */
  getScheduleDecisionInto(nowMs: number, out: PowerScheduleDecision): PowerScheduleDecision {
    const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
    this.computeDecisionValues(safeNow);
    const targetFps = this._evalTargetFps;
    const paused = this._evalMode === 'background_paused' || targetFps <= 0;
    const shouldRender = paused ? false : this.shouldEmitFrame(safeNow, targetFps);
    const useTimeout = !paused && targetFps <= 15;
    const delayMs = paused ? 0 : useTimeout ? Math.max(40, Math.min(300, Math.round(1000 / targetFps))) : 0;

    out.mode = this._evalMode;
    out.targetFps = targetFps;
    out.shouldSimulate = !paused && (targetFps >= 20 || shouldRender);
    out.shouldRender = shouldRender;
    out.shouldPauseLoop = paused;
    out.useTimeout = useTimeout;
    out.delayMs = delayMs;
    out.recommendedMaxScale = this._evalRecommendedMaxScale;
    out.allowShadows = this._evalAllowShadows;
    out.allowPostProcessing = this._evalAllowPostProcessing;
    out.particleCapScale = this._evalParticleCapScale;
    out.simSubstepCap = this._evalSimSubstepCap;
    out.audioLowPower = this._evalAudioLowPower;
    out.thermalThrottled = this._evalThermalThrottled;
    out.deepIdle = this._evalDeepIdle;
    return out;
  }

  getScheduleDecision(nowMs: number): PowerScheduleDecision {
    return this.getScheduleDecisionInto(nowMs, {
      mode: 'active',
      targetFps: this._activeFps,
      shouldSimulate: true,
      shouldRender: true,
      shouldPauseLoop: false,
      useTimeout: false,
      delayMs: 0,
      recommendedMaxScale: 1,
      allowShadows: true,
      allowPostProcessing: true,
      particleCapScale: 1,
      simSubstepCap: 4,
      audioLowPower: false,
      thermalThrottled: false,
      deepIdle: false,
    });
  }
}

export interface DeviceResolutionBudgetInput {
  logicalWidth: number;
  logicalHeight: number;
  devicePixelRatio?: number;
  maxDpr?: number;
  renderScale: number;
  maxScaleCap?: number;
  minScale?: number;
  lowEndHardware?: boolean;
  isSoftwareGl?: boolean;
  minBackingWidth?: number;
  minBackingHeight?: number;
}

export interface DeviceResolutionBudgetResult {
  backingWidth: number;
  backingHeight: number;
  cssWidth: number;
  cssHeight: number;
  clampedDpr: number;
  effectivePixelRatio: number;
  effectiveScale: number;
  lowEndCapped: boolean;
}

export interface HardwareProfileLike {
  deviceMemory?: number;
  hardwareConcurrency?: number;
  userAgent?: string;
}

/**
 * Pure heuristic detecting entry-level mobile hardware (e.g., Itel A70 / <=3GB RAM / <=4 cores)
 * so canvas backing buffers avoid unnecessary 2x/3x DPR fill-rate overhead.
 */
export function detectLowEndHardwareHeuristic(nav?: HardwareProfileLike | null): boolean {
  if (!nav) return false;
  if (typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory) && nav.deviceMemory <= 3) {
    return true;
  }
  if (
    typeof nav.hardwareConcurrency === 'number' &&
    Number.isFinite(nav.hardwareConcurrency) &&
    nav.hardwareConcurrency <= 4
  ) {
    return true;
  }
  if (typeof nav.userAgent === 'string' && /\bitel\b|\ba70\b|\bandroid\b.*\bgo\b/i.test(nav.userAgent)) {
    return true;
  }
  return false;
}

/**
 * Pure canonical backing-buffer dimension solver combining container logical dimensions,
 * window.devicePixelRatio clamping, low-end hardware caps, and live DynamicResolutionScaler scale.
 */
export function computeDeviceResolutionBudget(
  input: DeviceResolutionBudgetInput
): DeviceResolutionBudgetResult {
  const cssWidth = Math.max(160, Math.round(Number.isFinite(input.logicalWidth) ? input.logicalWidth : 800));
  const cssHeight = Math.max(90, Math.round(Number.isFinite(input.logicalHeight) ? input.logicalHeight : 450));
  const rawDpr =
    typeof input.devicePixelRatio === 'number' && Number.isFinite(input.devicePixelRatio)
      ? clamp(input.devicePixelRatio, 1, 4)
      : 1;
  const maxAllowedDpr = clamp(
    typeof input.maxDpr === 'number' && Number.isFinite(input.maxDpr) ? input.maxDpr : 1.5,
    1,
    3
  );
  const lowEndCapped = Boolean(input.lowEndHardware);
  const dprCap = input.isSoftwareGl ? 1.0 : lowEndCapped ? Math.min(maxAllowedDpr, 1.25) : maxAllowedDpr;
  const clampedDpr = clamp(rawDpr, 1, dprCap);

  const minS = clamp(
    typeof input.minScale === 'number' && Number.isFinite(input.minScale) ? input.minScale : 0.5,
    0.35,
    0.95
  );
  const maxS = clamp(
    typeof input.maxScaleCap === 'number' && Number.isFinite(input.maxScaleCap) ? input.maxScaleCap : 1.0,
    minS,
    1.0
  );
  const effectiveScale = clamp(
    Number.isFinite(input.renderScale) ? input.renderScale : 0.85,
    minS,
    maxS
  );
  const effectivePixelRatio = Number((clampedDpr * effectiveScale).toFixed(3));
  const minW = Math.max(64, Math.floor(input.minBackingWidth ?? 240));
  const minH = Math.max(64, Math.floor(input.minBackingHeight ?? 135));

  return {
    backingWidth: Math.max(minW, Math.round(cssWidth * effectivePixelRatio)),
    backingHeight: Math.max(minH, Math.round(cssHeight * effectivePixelRatio)),
    cssWidth,
    cssHeight,
    clampedDpr: Number(clampedDpr.toFixed(3)),
    effectivePixelRatio,
    effectiveScale: Number(effectiveScale.toFixed(3)),
    lowEndCapped,
  };
}

