/**
 * Input Handling Module — Unified Keyboard, Touch & Gamepad Input Subsystem.
 * Provides zero-allocation directional sampling, edge-triggered action consumption,
 * and automatic held-input clearing on focus loss for Android WebViews & browsers.
 */

import { clampFinite } from '../runtime/core.ts';
import {
  DEFAULT_CONTROLLER_MAP,
  normalizeAxis,
  readGamepadActions,
  remapAction,
  validateControllerMap,
  type ActionBinding,
  type ControllerMap,
  type InputBinding,
  type InputDevice,
} from '../controllerMap';

export {
  DEFAULT_CONTROLLER_MAP,
  normalizeAxis,
  readGamepadActions,
  remapAction,
  validateControllerMap,
  type ActionBinding,
  type ControllerMap,
  type InputBinding,
  type InputDevice,
};

export interface InputAxisOut {
  x: number;
  y: number;
}

export class InputActionHub {
  private map: ControllerMap;
  private readonly heldKeyboard = new Set<string>();
  private readonly heldTouch = new Set<string>();
  private readonly heldGamepad = new Set<string>();
  private readonly heldActions = new Set<string>();
  private readonly justPressedActions = new Set<string>();
  private readonly bufferedActions = new Map<string, number>();
  private defaultBufferWindowMs = 130;
  private touchAxisX = 0;
  private touchAxisY = 0;

  constructor(map: ControllerMap = DEFAULT_CONTROLLER_MAP) {
    this.map = validateControllerMap(map) ? map : DEFAULT_CONTROLLER_MAP;
  }

  getControllerMap(): ControllerMap {
    return this.map;
  }

  setControllerMap(nextMap: ControllerMap): boolean {
    if (!validateControllerMap(nextMap)) return false;
    this.map = nextMap;
    this.recomputeActions(false);
    return true;
  }

  setBufferWindow(windowMs: number): void {
    this.defaultBufferWindowMs = clampFinite(windowMs, 0, 500, 130);
  }

  pressCode(device: InputDevice, code: string, nowMs = Date.now()): void {
    const set = this.setForDevice(device);
    if (!set.has(code)) {
      set.add(code);
      this.recomputeActions(true, nowMs);
    }
  }

  releaseCode(device: InputDevice, code: string): void {
    const set = this.setForDevice(device);
    if (set.delete(code)) {
      this.recomputeActions(false);
    }
  }

  setTouchAxis(x: number, y: number): void {
    this.touchAxisX = normalizeAxis(x, 0.08);
    this.touchAxisY = normalizeAxis(y, 0.08);
  }

  syncGamepad(gamepad: Pick<Gamepad, 'buttons' | 'axes' | 'mapping'> | null): void {
    this.heldGamepad.clear();
    if (gamepad) {
      const actions = readGamepadActions(this.map, gamepad);
      for (const action of actions) {
        this.heldGamepad.add(action);
      }
    }
    this.recomputeActions(true);
  }

  isHeld(action: string): boolean {
    return this.heldActions.has(action);
  }

  consumePressed(action: string): boolean {
    if (!this.justPressedActions.has(action)) return false;
    this.justPressedActions.delete(action);
    this.bufferedActions.delete(action);
    return true;
  }

  /**
   * Returns true if `action` has an unexpired press inside `windowMs` without consuming it.
   */
  hasBufferedPressed(
    action: string,
    nowMs = Date.now(),
    windowMs = this.defaultBufferWindowMs
  ): boolean {
    const safeWindow = Number.isFinite(windowMs) ? Math.max(0, windowMs) : this.defaultBufferWindowMs;
    const bufferedAt = this.bufferedActions.get(action);
    if (bufferedAt === undefined) {
      return this.justPressedActions.has(action);
    }
    const age = nowMs - bufferedAt;
    if (age >= 0 && age <= safeWindow) return true;
    this.bufferedActions.delete(action);
    this.justPressedActions.delete(action);
    return false;
  }

  /**
   * Consumes a press buffered within `windowMs` (e.g. jump buffering).
   */
  consumeBufferedPressed(
    action: string,
    nowMs = Date.now(),
    windowMs = this.defaultBufferWindowMs
  ): boolean {
    if (!this.hasBufferedPressed(action, nowMs, windowMs)) return false;
    this.justPressedActions.delete(action);
    this.bufferedActions.delete(action);
    return true;
  }

  /**
   * Computes normalized 2D movement vector into caller-supplied object (zero allocations).
   */
  getMoveVector(out: InputAxisOut = { x: 0, y: 0 }): InputAxisOut {
    let x = this.touchAxisX;
    let y = this.touchAxisY;
    if (this.heldActions.has('move.left')) x -= 1;
    if (this.heldActions.has('move.right')) x += 1;
    if (this.heldActions.has('move.up')) y -= 1;
    if (this.heldActions.has('move.down')) y += 1;

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    out.x = x;
    out.y = y;
    return out;
  }

  clearAll(): void {
    this.heldKeyboard.clear();
    this.heldTouch.clear();
    this.heldGamepad.clear();
    this.heldActions.clear();
    this.justPressedActions.clear();
    this.bufferedActions.clear();
    this.touchAxisX = 0;
    this.touchAxisY = 0;
  }

  private setForDevice(device: InputDevice): Set<string> {
    if (device === 'touch') return this.heldTouch;
    if (device === 'gamepad') return this.heldGamepad;
    return this.heldKeyboard;
  }

  private recomputeActions(markEdge: boolean, nowMs = Date.now()): void {
    const prev = markEdge ? new Set(this.heldActions) : null;
    this.heldActions.clear();

    for (const entry of this.map.actions) {
      let active = this.heldGamepad.has(entry.action);
      if (!active) {
        for (const binding of entry.bindings) {
          if (binding.device === 'keyboard' && this.heldKeyboard.has(binding.code)) {
            active = true;
            break;
          }
          if (binding.device === 'touch' && this.heldTouch.has(binding.code)) {
            active = true;
            break;
          }
        }
      }
      if (active) {
        this.heldActions.add(entry.action);
        if (markEdge && prev && !prev.has(entry.action)) {
          this.justPressedActions.add(entry.action);
          this.bufferedActions.set(entry.action, nowMs);
        }
      }
    }
  }
}
