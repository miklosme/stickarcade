import { describe, expect, test } from 'bun:test';
import {
  detectTutorialVariant,
  InputDeviceTracker,
  KEYBOARD_MEDIA_QUERY,
  TOUCH_MEDIA_QUERY,
} from './input-device';

function mockEnv(matchedQueries: string[], maxTouchPoints = 0) {
  const matched = new Set(matchedQueries);
  return {
    maxTouchPoints,
    matchMedia: (query: string) => ({ matches: matched.has(query) }),
  };
}

describe('tutorial input device detection', () => {
  test('selects keyboard on fine-pointer desktop devices', () => {
    expect(detectTutorialVariant(mockEnv([KEYBOARD_MEDIA_QUERY], 0))).toBe('keyboard');
  });

  test('selects touch on coarse-pointer phones and tablets', () => {
    expect(detectTutorialVariant(mockEnv([TOUCH_MEDIA_QUERY], 5))).toBe('touch');
  });

  test('selects keyboard initially on touchscreen laptops with a fine hover pointer', () => {
    expect(detectTutorialVariant(mockEnv([KEYBOARD_MEDIA_QUERY], 10))).toBe('keyboard');
  });

  test('falls back to any-pointer: fine when primary pointer queries do not match', () => {
    expect(detectTutorialVariant(mockEnv(['(any-pointer: fine)'], 5))).toBe('keyboard');
  });

  test('falls back to maxTouchPoints when matchMedia is unavailable or reports nothing', () => {
    expect(detectTutorialVariant({ maxTouchPoints: 5 })).toBe('touch');
    expect(detectTutorialVariant({ maxTouchPoints: 0 })).toBe('keyboard');
    expect(detectTutorialVariant(mockEnv([], 2))).toBe('touch');
    expect(detectTutorialVariant(mockEnv([], 0))).toBe('keyboard');
  });

  test('InputDeviceTracker switches live on keydown and touch for hybrid devices', () => {
    const tracker = new InputDeviceTracker(mockEnv([KEYBOARD_MEDIA_QUERY], 10));
    expect(tracker.current).toBe('keyboard');

    expect(tracker.onTouch()).toBe('touch');
    expect(tracker.current).toBe('touch');

    expect(tracker.onKeyDown()).toBe('keyboard');
    expect(tracker.current).toBe('keyboard');

    // Touch-first tablet with attached keyboard switches live to keyboard on keydown.
    const tablet = new InputDeviceTracker(mockEnv([TOUCH_MEDIA_QUERY], 5));
    expect(tablet.current).toBe('touch');
    expect(tablet.onKeyDown()).toBe('keyboard');
    expect(tablet.onTouch()).toBe('touch');
  });

  test('InputDeviceTracker refresh updates detected default when no live override is set', () => {
    let coarse = true;
    const tracker = new InputDeviceTracker({
      maxTouchPoints: 0,
      matchMedia: (q) => ({
        matches: coarse ? q === TOUCH_MEDIA_QUERY : q === KEYBOARD_MEDIA_QUERY,
      }),
    });
    expect(tracker.current).toBe('touch');

    coarse = false;
    expect(tracker.refresh()).toBe('keyboard');
    expect(tracker.current).toBe('keyboard');

    // Once user explicitly interacts via touch, refresh does not clobber the live choice.
    tracker.onTouch();
    expect(tracker.refresh()).toBe('touch');
  });
});
