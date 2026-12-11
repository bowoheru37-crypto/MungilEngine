/**
 * Unified Touch / Keyboard / Gamepad Controller Map (Mungil Engine V7).
 * The standard Gamepad API layout is kept consistent with runtime/deviceInput:
 * south/A = jump, east/B = dash, west/X = attack, north/Y = heal.
 */
export type InputDevice = 'touch' | 'keyboard' | 'gamepad';
export type InputBinding = Readonly<{ device: InputDevice; code: string; scale?: number }>;
export type ActionBinding = Readonly<{ action: string; bindings: readonly InputBinding[] }>;
export type ControllerMap = Readonly<{ schemaVersion: 1; deadzone: number; actions: readonly ActionBinding[] }>;

const ACTION = /^[a-zA-Z][a-zA-Z0-9_.-]{0,47}$/;
const CODE = /^[a-zA-Z0-9_.:-]{1,64}$/;

export function validateControllerMap(value: unknown): value is ControllerMap {
  if (!value || typeof value !== 'object') return false;
  const map = value as ControllerMap;
  if (
    map.schemaVersion !== 1 ||
    !Number.isFinite(map.deadzone) ||
    map.deadzone < 0 ||
    map.deadzone > 0.5 ||
    !Array.isArray(map.actions) ||
    map.actions.length > 128
  ) {
    return false;
  }
  const actions = new Set<string>();
  for (const entry of map.actions) {
    if (
      !entry ||
      !ACTION.test(entry.action) ||
      actions.has(entry.action) ||
      !Array.isArray(entry.bindings) ||
      entry.bindings.length > 12
    ) {
      return false;
    }
    actions.add(entry.action);
    for (const binding of entry.bindings) {
      if (
        !binding ||
        !['touch', 'keyboard', 'gamepad'].includes(binding.device) ||
        !CODE.test(binding.code) ||
        (binding.scale !== undefined && (!Number.isFinite(binding.scale) || Math.abs(binding.scale) > 1))
      ) {
        return false;
      }
    }
  }
  return true;
}

export function remapAction(
  map: ControllerMap,
  action: string,
  bindings: readonly InputBinding[]
): ControllerMap | null {
  if (!validateControllerMap(map) || !ACTION.test(action)) return null;
  const next = map.actions.some((item) => item.action === action)
    ? map.actions.map((item) => (item.action === action ? { ...item, bindings: [...bindings] } : item))
    : [...map.actions, { action, bindings: [...bindings] }];
  const candidate = { ...map, actions: next };
  return validateControllerMap(candidate) ? candidate : null;
}

export function normalizeAxis(value: number, deadzone: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(deadzone) || deadzone < 0 || deadzone > 0.5) return 0;
  const clamped = Math.max(-1, Math.min(1, value));
  const magnitude = Math.abs(clamped);
  return magnitude <= deadzone ? 0 : Math.sign(clamped) * ((magnitude - deadzone) / (1 - deadzone));
}

/**
 * Default map for standard keyboards, touch layouts and W3C-mapped gamepads.
 * Face buttons follow the standard layout; shoulders/triggers are safe aliases
 * so the same actions work across common controller shapes without user remapping.
 */
export const DEFAULT_CONTROLLER_MAP: ControllerMap = {
  schemaVersion: 1,
  deadzone: 0.18,
  actions: [
    {
      action: 'move.left',
      bindings: [
        { device: 'keyboard', code: 'ArrowLeft' },
        { device: 'keyboard', code: 'KeyA' },
        { device: 'touch', code: 'virtual-left' },
        { device: 'gamepad', code: 'axis-0-negative' },
      ],
    },
    {
      action: 'move.right',
      bindings: [
        { device: 'keyboard', code: 'ArrowRight' },
        { device: 'keyboard', code: 'KeyD' },
        { device: 'touch', code: 'virtual-right' },
        { device: 'gamepad', code: 'axis-0-positive' },
      ],
    },
    {
      action: 'move.up',
      bindings: [
        { device: 'keyboard', code: 'ArrowUp' },
        { device: 'keyboard', code: 'KeyW' },
        { device: 'touch', code: 'virtual-up' },
        { device: 'gamepad', code: 'axis-1-negative' },
      ],
    },
    {
      action: 'move.down',
      bindings: [
        { device: 'keyboard', code: 'ArrowDown' },
        { device: 'keyboard', code: 'KeyS' },
        { device: 'touch', code: 'virtual-down' },
        { device: 'gamepad', code: 'axis-1-positive' },
      ],
    },
    {
      action: 'movement.jump',
      bindings: [
        { device: 'keyboard', code: 'KeyC' },
        { device: 'touch', code: 'button-jump' },
        { device: 'gamepad', code: 'button-0' },
      ],
    },
    {
      action: 'combat.attack',
      bindings: [
        // Preserve the existing keyboard Space=attack contract; jump uses KeyC.
        { device: 'keyboard', code: 'Space' },
        { device: 'keyboard', code: 'KeyJ' },
        { device: 'touch', code: 'button-attack' },
        { device: 'gamepad', code: 'button-2' },
        { device: 'gamepad', code: 'button-5' },
        { device: 'gamepad', code: 'button-7' },
      ],
    },
    {
      action: 'combat.dash',
      bindings: [
        { device: 'keyboard', code: 'ShiftLeft' },
        { device: 'keyboard', code: 'ShiftRight' },
        { device: 'keyboard', code: 'KeyK' },
        { device: 'touch', code: 'button-dash' },
        { device: 'gamepad', code: 'button-1' },
        { device: 'gamepad', code: 'button-4' },
      ],
    },
    {
      action: 'combat.heal',
      bindings: [
        { device: 'keyboard', code: 'KeyE' },
        { device: 'keyboard', code: 'KeyL' },
        { device: 'touch', code: 'button-heal' },
        { device: 'gamepad', code: 'button-3' },
        { device: 'gamepad', code: 'button-6' },
      ],
    },
  ],
};

export function readGamepadActions(
  map: ControllerMap,
  gamepad: Pick<Gamepad, 'buttons' | 'axes' | 'mapping'>
): ReadonlySet<string> {
  const active = new Set<string>();
  if (!validateControllerMap(map) || gamepad.mapping !== 'standard') return active;
  for (const entry of map.actions) {
    for (const binding of entry.bindings) {
      if (binding.device !== 'gamepad') continue;
      const button = /^button-(\d+)$/.exec(binding.code);
      const axis = /^axis-(\d+)-(negative|positive)$/.exec(binding.code);
      if (button) {
        const state = gamepad.buttons[Number(button[1])];
        if (state && (state.pressed || state.value >= 0.5)) {
          active.add(entry.action);
          break;
        }
      } else if (axis) {
        const value = gamepad.axes[Number(axis[1])] ?? 0;
        const normalized = normalizeAxis(value, map.deadzone);
        if ((axis[2] === 'negative' && normalized < -0.1) || (axis[2] === 'positive' && normalized > 0.1)) {
          active.add(entry.action);
          break;
        }
      }
    }
  }
  return active;
}
