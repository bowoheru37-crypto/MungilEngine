import test from 'node:test';
import assert from 'node:assert/strict';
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
