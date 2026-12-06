/**
 * Mungil Engine — Dynamic Resolution Scaler & Battery-Saver Utility.
 * Designed for entry-level Android devices (e.g., Itel A70 / Android 5+) to sustain
 * steady 30–60 FPS pacing while minimizing thermal load, GPU fill-rate, and battery drain.
 */

export type PowerProfile = 'auto' | 'battery_saver' | 'balanced' | 'performance';
export type PowerModeState = 'active' | 'idle_throttled' | 'low_battery' | 'battery_saver' | 'background_paused';
export type EffectTier = 'minimal' | 'balanced' | 'crisp';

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
  idleThresholdMs?: number;
  lowBatteryThreshold?: number;
  nowMs?: number;
}

export interface BatterySaverSnapshot {
  mode: PowerModeState;
  profile: PowerProfile;
  targetFps: number;
  recommendedMaxScale: number;
  allowShadows: boolean;
  idleMs: number;
  batteryLevel: number;
  batteryCharging: boolean;
  documentHidden: boolean;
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
  readonly idleThresholdMs: number;
  readonly lowBatteryThreshold: number;

  private _profile: PowerProfile;
  private _activeFps: number;
  private lastInteractionMs: number;
  private lastRenderMs = 0;
  private batteryLevel = 1.0;
  private batteryCharging = true;
  private documentHidden = false;

  constructor(options: BatterySaverOptions = {}) {
    this._profile = options.profile ?? 'auto';
    this._activeFps = clamp(Number.isFinite(options.activeFps) ? options.activeFps! : 30, 15, 120);
    this.idleFps = clamp(Number.isFinite(options.idleFps) ? options.idleFps! : 12, 4, this._activeFps);
    this.idleThresholdMs = Math.max(1000, Number.isFinite(options.idleThresholdMs) ? options.idleThresholdMs! : 8000);
    this.lowBatteryThreshold = clamp(
      Number.isFinite(options.lowBatteryThreshold) ? options.lowBatteryThreshold! : 0.2,
      0.05,
      0.5
    );
    this.lastInteractionMs = Number.isFinite(options.nowMs) ? options.nowMs! : 0;
  }

  get profile(): PowerProfile {
    return this._profile;
  }

  get activeFps(): number {
    return this._activeFps;
  }

  setProfile(profile: PowerProfile): void {
    this._profile = profile;
    this.lastRenderMs = 0;
  }

  setActiveFps(fps: number): void {
    if (!Number.isFinite(fps)) return;
    this._activeFps = clamp(fps, 15, 120);
  }

  setHidden(hidden: boolean, nowMs?: number): void {
    this.documentHidden = Boolean(hidden);
    if (!this.documentHidden && typeof nowMs === 'number' && Number.isFinite(nowMs)) {
      this.recordInteraction(nowMs);
    }
  }

  recordInteraction(nowMs: number): void {
    if (Number.isFinite(nowMs)) {
      this.lastInteractionMs = nowMs;
      this.lastRenderMs = 0;
    }
  }

  updateBattery(level: number, charging: boolean): void {
    if (Number.isFinite(level)) {
      this.batteryLevel = clamp(level, 0, 1);
    }
    this.batteryCharging = Boolean(charging);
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

  evaluate(nowMs: number): BatterySaverSnapshot {
    const idleMs = Math.max(0, (Number.isFinite(nowMs) ? nowMs : 0) - this.lastInteractionMs);
    const lowBattery = !this.batteryCharging && this.batteryLevel <= this.lowBatteryThreshold;
    const isIdle = this._profile !== 'performance' && idleMs >= this.idleThresholdMs;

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

    if (mode === 'background_paused') {
      targetFps = 0;
      recommendedMaxScale = 0.65;
      allowShadows = false;
    } else if (mode === 'low_battery') {
      targetFps = isIdle ? Math.min(this.idleFps, 12) : Math.min(this._activeFps, 30);
      recommendedMaxScale = 0.72;
      allowShadows = false;
    } else if (mode === 'battery_saver') {
      targetFps = Math.min(this._activeFps, 30);
      recommendedMaxScale = 0.78;
      allowShadows = false;
    } else if (mode === 'idle_throttled') {
      targetFps = this.idleFps;
      recommendedMaxScale = 0.85;
      allowShadows = false;
    } else if (this._profile === 'balanced') {
      targetFps = Math.min(this._activeFps, 45);
      recommendedMaxScale = 0.92;
      allowShadows = true;
    }

    return {
      mode,
      profile: this._profile,
      targetFps,
      recommendedMaxScale,
      allowShadows,
      idleMs,
      batteryLevel: this.batteryLevel,
      batteryCharging: this.batteryCharging,
      documentHidden: this.documentHidden,
    };
  }

  shouldRenderFrame(nowMs: number): boolean {
    const snap = this.evaluate(nowMs);
    if (snap.targetFps <= 0) {
      return false;
    }
    const minIntervalMs = 1000 / snap.targetFps;
    if (this.lastRenderMs === 0 || nowMs - this.lastRenderMs >= minIntervalMs - 0.5) {
      this.lastRenderMs = nowMs;
      return true;
    }
    return false;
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

