import test from 'node:test';
import assert from 'node:assert/strict';
import { readGamepadActions, DEFAULT_CONTROLLER_MAP, normalizeAxis } from '../engine/controllerMap.ts';
import { readStandardGamepadInput, type GamepadLike } from '../engine/runtime/deviceInput.ts';

function makePad(
  axes: number[] = [0, 0],
  pressed: number[] = [],
  mapping = 'standard',
  connected = true,
): GamepadLike {
  return {
    connected,
    mapping,
    axes,
    buttons: Array.from({ length: 16 }, (_, index) => ({
      pressed: pressed.includes(index),
      value: pressed.includes(index) ? 1 : 0,
    })),
  };
}

test('auto gamepad input ignores disconnected and non-standard controllers safely', () => {
  const result = readStandardGamepadInput([
    makePad([1, 1], [0], 'standard', false),
    makePad([1, 1], [0], 'unknown'),
  ]);
  assert.equal(result.connected, false);
  assert.equal(result.moveX, 0);
  assert.equal(result.jumpPressed, false);
});

test('normalizes left-stick movement with a configurable dead zone', () => {
  const result = readStandardGamepadInput([makePad([0.18, -1])]);
  assert.equal(result.moveX, 0);
  assert.equal(result.moveY, -1);
  const partial = readStandardGamepadInput([makePad([0.59, 0])]);
  assert.ok(Math.abs(partial.moveX - 0.5) < 0.001);
});

test('standard gamepad actions use rising edges and do not repeat while held', () => {
  const first = readStandardGamepadInput([makePad([0, 0], [0, 1, 2, 3])]);
  assert.equal(first.jumpPressed, true);
  assert.equal(first.dashPressed, true);
  assert.equal(first.attackPressed, true);
  assert.equal(first.healPressed, true);

  const held = readStandardGamepadInput([makePad([0, 0], [0, 1, 2, 3])], first.pressedButtons);
  assert.equal(held.jumpPressed, false);
  assert.equal(held.dashPressed, false);
  assert.equal(held.attackPressed, false);
  assert.equal(held.healPressed, false);

  const released = readStandardGamepadInput([makePad()]);
  const pressedAgain = readStandardGamepadInput([makePad([0, 0], [0])], released.pressedButtons);
  assert.equal(pressedAgain.jumpPressed, true);
});

test('gamepad trigger values activate their mapped actions without a physical click flag', () => {
  const pad = makePad();
  const buttons = Array.from(pad.buttons, (button, index) => index === 6 ? { pressed: false, value: 0.8 } : button);
  const result = readStandardGamepadInput([{ ...pad, buttons }]);
  assert.equal(result.healPressed, true);
});

function asControllerMapGamepad(pad: GamepadLike): Pick<Gamepad, 'buttons' | 'axes' | 'mapping'> {
  return {
    mapping: pad.mapping === 'standard' ? 'standard' : '',
    axes: Array.from(pad.axes),
    buttons: Array.from(pad.buttons, (button) => ({
      pressed: button.pressed,
      touched: button.pressed,
      value: button.value,
    })),
  };
}

test('default controller map and runtime agree on standard face-button actions', () => {
  const cases = [
    { button: 0, action: 'movement.jump', field: 'jumpPressed' },
    { button: 1, action: 'combat.dash', field: 'dashPressed' },
    { button: 2, action: 'combat.attack', field: 'attackPressed' },
    { button: 3, action: 'combat.heal', field: 'healPressed' },
  ] as const;

  for (const item of cases) {
    const pad = makePad([0, 0], [item.button]);
    const runtime = readStandardGamepadInput([pad]);
    const mapped = readGamepadActions(DEFAULT_CONTROLLER_MAP, asControllerMapGamepad(pad));
    assert.equal(runtime[item.field], true, `runtime action for button ${item.button}`);
    assert.deepEqual([...mapped], [item.action], `controller-map action for button ${item.button}`);
  }
});

test('default controller map preserves standard shoulder and trigger aliases', () => {
  const aliases = [
    { button: 4, action: 'combat.dash' },
    { button: 5, action: 'combat.attack' },
    { button: 6, action: 'combat.heal' },
    { button: 7, action: 'combat.attack' },
  ] as const;

  for (const item of aliases) {
    const pad = makePad([0, 0], [item.button]);
    const mapped = readGamepadActions(DEFAULT_CONTROLLER_MAP, asControllerMapGamepad(pad));
    assert.deepEqual([...mapped], [item.action], `controller-map action for button ${item.button}`);
  }
});

test('readStandardGamepadInput handles null, undefined, and ArrayLike gamepad collections directly', () => {
  assert.equal(readStandardGamepadInput(null).connected, false);
  assert.equal(readStandardGamepadInput(undefined).connected, false);
  const arrayLike: ArrayLike<GamepadLike | null> = {
    length: 2,
    0: null,
    1: makePad([0.8, 0], [0]),
  };
  const snap = readStandardGamepadInput(arrayLike);
  assert.equal(snap.connected, true);
  assert.equal(snap.jumpPressed, true);
  assert.ok(snap.moveX > 0.7);
});

test('controller-map and runtime gamepad axes share one dead-zone algorithm while retaining their bounds', () => {
  assert.equal(normalizeAxis(0.5, 0.5), 0);
  assert.equal(normalizeAxis(0.75, 0.5), 0.5);
  assert.equal(normalizeAxis(0.75, 0.6), 0);
  const highDeadZone = readStandardGamepadInput([makePad([0.95, 1])], [], 0.95);
  assert.equal(highDeadZone.moveX, 0);
  assert.equal(highDeadZone.moveY, 1);
});
