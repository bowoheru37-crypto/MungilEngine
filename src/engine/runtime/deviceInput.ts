/**
 * Browser Gamepad API adapter for the runtime's canonical movement/action input.
 * Only standard-mapped connected controllers are accepted; keyboard and touch
 * remain independent inputs and can be combined with this snapshot.
 */
export interface GamepadButtonLike {
  pressed: boolean;
  value: number;
}

export interface GamepadLike {
  connected: boolean;
  mapping: string;
  axes: ArrayLike<number>;
  buttons: ArrayLike<GamepadButtonLike>;
}

export interface StandardGamepadInput {
  connected: boolean;
  moveX: number;
  moveY: number;
  attackPressed: boolean;
  dashPressed: boolean;
  healPressed: boolean;
  jumpPressed: boolean;
  pressedButtons: readonly boolean[];
}

const ZERO_INPUT: StandardGamepadInput = Object.freeze({
  connected: false,
  moveX: 0,
  moveY: 0,
  attackPressed: false,
  dashPressed: false,
  healPressed: false,
  jumpPressed: false,
  pressedButtons: [],
});

function applyDeadZone(value: number, deadZone: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(-1, Math.min(1, value));
  const magnitude = Math.abs(clamped);
  if (magnitude <= deadZone) return 0;
  return Math.sign(clamped) * ((magnitude - deadZone) / (1 - deadZone));
}

/**
 * Reads the first connected standard-mapped gamepad.
 * Standard mapping: left stick moves; south/east/west/north = jump/dash/attack/heal.
 * Shoulder buttons duplicate dash/attack; triggers duplicate heal/attack.
 * Actions are edge-triggered so a held button cannot enqueue actions every frame.
 */
export function readStandardGamepadInput(
  gamepads: ArrayLike<GamepadLike | null> | null | undefined,
  previousPressed: readonly boolean[] = [],
  deadZone = 0.18,
): StandardGamepadInput {
  if (!gamepads || gamepads.length === 0) return ZERO_INPUT;
  let pad: GamepadLike | null = null;
  for (let i = 0; i < gamepads.length; i += 1) {
    const candidate = gamepads[i];
    if (candidate?.connected && candidate.mapping === 'standard') {
      pad = candidate;
      break;
    }
  }
  if (!pad) return ZERO_INPUT;

  const safeDeadZone = Number.isFinite(deadZone) ? Math.max(0, Math.min(0.95, deadZone)) : 0.18;
  const buttonCount = Math.min(16, Math.max(0, pad.buttons.length));
  const pressed = Array.from({ length: buttonCount }, (_, index) => {
    const button = pad.buttons[index];
    return Boolean(button?.pressed) || (Number.isFinite(button?.value) && button.value >= 0.55);
  });
  const rising = (index: number): boolean => pressed[index] === true && previousPressed[index] !== true;

  return {
    connected: true,
    moveX: applyDeadZone(pad.axes[0] ?? 0, safeDeadZone),
    moveY: applyDeadZone(pad.axes[1] ?? 0, safeDeadZone),
    jumpPressed: rising(0),
    dashPressed: rising(1) || rising(4),
    attackPressed: rising(2) || rising(5) || rising(7),
    healPressed: rising(3) || rising(6),
    pressedButtons: pressed,
  };
}
