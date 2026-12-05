/**
 * Deterministic Bounded RuntimeKernel — Orchestrates up to 64 lifecycle-managed subsystems
 * with setup-time ordering, fixed-step simulation, pause/resume isolation, and fault cleanup.
 */

import { FixedStepClock, ResourceScope, type QualityTier } from './runtime/core';
import type { DeviceProfile } from './types';

export type KernelState = 'created' | 'running' | 'paused' | 'faulted' | 'disposed';

export interface KernelContext {
  qualityTier: QualityTier;
  tick: number;
  deltaSeconds: number;
  interpolationAlpha: number;
}

export interface KernelSystem<C extends KernelContext = KernelContext> {
  readonly id: string;
  readonly order?: number;
  init?: (context: C) => void;
  fixedUpdate?: (context: C, stepSeconds: number, tick: number) => void;
  update?: (context: C, deltaSeconds: number) => void;
  render?: (context: C, interpolationAlpha: number) => void;
  onSuspend?: (context: C) => void;
  onResume?: (context: C) => void;
  dispose?: () => void;
}

export interface KernelOptions<C extends KernelContext> {
  context: C;
  device: Pick<DeviceProfile, 'activeTier' | 'targetFps'>;
  stepSeconds?: number;
  maxFrameSeconds?: number;
  maxSubSteps?: number;
  onError?: (systemId: string, error: unknown) => void;
}

export class RuntimeKernel<C extends KernelContext> {
  private readonly context: C;
  private readonly clock: FixedStepClock;
  private readonly systems: KernelSystem<C>[] = [];
  private readonly resources = new ResourceScope();
  private readonly onError?: (systemId: string, error: unknown) => void;
  private state: KernelState = 'created';
  private stepping = false;
  private initializedCount = 0;
  private frameCount = 0;
  private fixedCount = 0;
  private lastFault = '';

  constructor(options: KernelOptions<C>) {
    this.context = options.context;
    this.context.qualityTier =
      options.device.activeTier === 'eco' ? 0 : options.device.activeTier === 'balanced' ? 1 : 2;
    this.clock = new FixedStepClock({
      stepSec: options.stepSeconds ?? (options.device.targetFps === 60 ? 1 / 60 : 1 / 30),
      maxDeltaSec: options.maxFrameSeconds ?? 0.1,
      maxSubsteps: options.maxSubSteps ?? 3,
    });
    this.onError = options.onError;
  }

  register(system: KernelSystem<C>): boolean {
    if (
      this.state !== 'created' ||
      this.stepping ||
      this.systems.length >= 64 ||
      !system ||
      typeof system.id !== 'string' ||
      !system.id ||
      this.systems.some((item) => item.id === system.id)
    ) {
      return false;
    }
    this.systems.push(system);
    return true;
  }

  start(nowMs = 0): boolean {
    if (this.state !== 'created') return false;
    this.systems.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    this.clock.reset(nowMs);
    this.state = 'running';
    for (const system of this.systems) {
      this.initializedCount += 1;
      try {
        system.init?.(this.context);
      } catch (error) {
        this.fail(system.id, error);
        return false;
      }
    }
    return true;
  }

  frame(nowMs: number, explicitDeltaSec?: number): boolean {
    if (this.state !== 'running' || this.stepping) return false;
    this.stepping = true;
    try {
      let latestAlpha = 0;
      let latestDt = 0;
      const tickResult = this.clock.tick(
        nowMs,
        (stepSeconds) => {
          this.fixedCount += 1;
          this.context.tick = this.fixedCount;
          for (const system of this.systems) {
            try {
              system.fixedUpdate?.(this.context, stepSeconds, this.fixedCount);
            } catch (error) {
              this.fail(system.id, error);
              throw error;
            }
          }
        },
        explicitDeltaSec
      );
      latestAlpha = tickResult.alpha;
      latestDt = tickResult.rawDeltaSec;
      this.context.deltaSeconds = latestDt;
      this.context.interpolationAlpha = latestAlpha;

      for (const system of this.systems) {
        try {
          system.update?.(this.context, latestDt);
        } catch (error) {
          this.fail(system.id, error);
          return false;
        }
      }
      for (const system of this.systems) {
        try {
          system.render?.(this.context, latestAlpha);
        } catch (error) {
          this.fail(system.id, error);
          return false;
        }
      }
      this.frameCount += 1;
      return true;
    } catch (error) {
      if ((this.state as KernelState) !== 'faulted') {
        this.fail('frame', error);
      }
      return false;
    } finally {
      this.stepping = false;
    }
  }

  pause(): boolean {
    if (this.state !== 'running') return false;
    this.clock.pause();
    this.state = 'paused';
    for (const system of this.systems) {
      try {
        system.onSuspend?.(this.context);
      } catch (error) {
        this.notifyError(system.id, error);
      }
    }
    return true;
  }

  resume(nowMs = 0): boolean {
    if (this.state !== 'paused') return false;
    this.clock.resume(nowMs);
    this.state = 'running';
    for (const system of this.systems) {
      try {
        system.onResume?.(this.context);
      } catch (error) {
        this.notifyError(system.id, error);
      }
    }
    return true;
  }

  own(cleanup: () => void): () => void {
    return this.resources.add(cleanup);
  }

  dispose(): void {
    if (this.state === 'disposed') return;
    this.clock.pause();
    this.resources.dispose();
    for (let i = this.initializedCount - 1; i >= 0; i--) {
      const system = this.systems[i];
      try {
        system?.dispose?.();
      } catch (error) {
        if (system) this.notifyError(system.id, error);
      }
    }
    this.systems.length = 0;
    this.initializedCount = 0;
    this.state = 'disposed';
  }

  private notifyError(systemId: string, error: unknown): void {
    try {
      this.onError?.(systemId, error);
    } catch {
      // keep error handler isolated
    }
  }

  private fail(systemId: string, error: unknown): void {
    this.state = 'faulted';
    this.lastFault = systemId;
    this.notifyError(systemId, error);
    this.disposeFaulted();
  }

  private disposeFaulted(): void {
    this.clock.pause();
    this.resources.dispose();
    for (let i = this.initializedCount - 1; i >= 0; i--) {
      const system = this.systems[i];
      try {
        system?.dispose?.();
      } catch (error) {
        if (system) this.notifyError(system.id, error);
      }
    }
    this.systems.length = 0;
    this.initializedCount = 0;
    this.state = 'faulted';
  }

  get status(): KernelState {
    return this.state;
  }
  get frames(): number {
    return this.frameCount;
  }
  get fixedTicks(): number {
    return this.fixedCount;
  }
  get droppedSeconds(): number {
    return this.clock.droppedBacklogSec;
  }
  get lastFaultSystem(): string {
    return this.lastFault;
  }
  get systemCount(): number {
    return this.systems.length;
  }
}
