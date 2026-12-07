import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { clipTime, steppedClipTime, type BakedAnimation } from './clip';

function fakeAnim(count: number, loops: number, looping: boolean): BakedAnimation {
  const duration = looping ? count * loops : count - 1;
  return {
    name: 'test',
    count,
    loops,
    poses: [],
    clip: new THREE.AnimationClip('test', duration, []),
  };
}

test('steppedClipTime snaps fractional frames to floor(position) % count on looping and alternating clips', () => {
  const run = fakeAnim(4, 2, true);
  // Loop 0: fractional positions (including 0.9 as in live-2000) hold the sprite's whole frame.
  expect(steppedClipTime(run, 0, 0)).toBe(0);
  expect(steppedClipTime(run, 0.4, 0)).toBe(0);
  expect(steppedClipTime(run, 0.9, 0)).toBe(0);
  expect(steppedClipTime(run, 0.9999, 0)).toBe(0);
  expect(steppedClipTime(run, 1.9, 0)).toBe(1);
  expect(steppedClipTime(run, 3.5, 0)).toBe(3);

  // Loop 1 (legs swapped) and loop 2 (back to loop 0).
  expect(steppedClipTime(run, 0.9, 1)).toBe(4);
  expect(steppedClipTime(run, 2.4, 1)).toBe(6);
  expect(steppedClipTime(run, 0.9, 2)).toBe(0);

  // Positions >= count (e.g. speed > 1 before wrap) wrap modulo count, and negatives clamp to 0.
  expect(steppedClipTime(run, 4.9, 0)).toBe(0);
  expect(steppedClipTime(run, 5.5, 1)).toBe(5);
  expect(steppedClipTime(run, -0.5, 0)).toBe(0);
});

test('steppedClipTime handles one-shot, hold, and single-frame animations', () => {
  const die = fakeAnim(10, 1, false);
  expect(steppedClipTime(die, 0.3, 0)).toBe(0);
  expect(steppedClipTime(die, 5.4, 0)).toBe(5);
  expect(steppedClipTime(die, 9.5, 0)).toBe(9);
  // Loop count > 0 on a non-alternating clip still stays within 0..count-1.
  expect(steppedClipTime(die, 9.9, 3)).toBe(9);

  const single = fakeAnim(1, 1, false);
  expect(steppedClipTime(single, 0, 0)).toBe(0);
  expect(steppedClipTime(single, 0.7, 0)).toBe(0);
});

test('clipTime preserves fractional blending for the viewer and animation widget', () => {
  const run = fakeAnim(4, 2, true);
  expect(clipTime(run, 0.5, 0)).toBe(0.5);
  expect(clipTime(run, 0.5, 1)).toBe(4.5);

  const once = fakeAnim(4, 1, false);
  expect(clipTime(once, 2.5, 0)).toBe(2.5);
  expect(clipTime(once, 3.5, 0)).toBe(3);
});
