import { expect, test } from 'bun:test';
import { fullscreenSupported, isFullscreen, isSmallTouchScreen, toggleFullscreen } from './fullscreen';

const env = (coarse: boolean, width: number, height: number) => ({
  matchMedia: (query: string) => ({ matches: query === '(pointer: coarse)' && coarse }),
  screen: { width, height },
});

test('the toggle is offered on phones only', () => {
  expect(isSmallTouchScreen(env(true, 844, 390))).toBe(true); // iPhone, landscape
  expect(isSmallTouchScreen(env(true, 412, 915))).toBe(true); // Android phone, portrait
  expect(isSmallTouchScreen(env(true, 1180, 820))).toBe(false); // iPad
  expect(isSmallTouchScreen(env(false, 844, 390))).toBe(false); // small desktop window
});

test('fullscreen support and state read the standard and the WebKit-prefixed API', () => {
  const root = {};
  expect(fullscreenSupported({ documentElement: root })).toBe(false);
  expect(fullscreenSupported({ fullscreenEnabled: true, documentElement: root })).toBe(true);
  expect(fullscreenSupported({ webkitFullscreenEnabled: true, documentElement: root })).toBe(true);
  expect(isFullscreen({ fullscreenElement: null, documentElement: root })).toBe(false);
  expect(isFullscreen({ webkitFullscreenElement: {} as Element, documentElement: root })).toBe(true);
});

test('toggling enters fullscreen, locks landscape, and leaves again', async () => {
  const calls: string[] = [];
  const doc = {
    fullscreenElement: null as Element | null,
    documentElement: {
      requestFullscreen: async (options?: FullscreenOptions) => {
        calls.push(`request:${options?.navigationUI}`);
        doc.fullscreenElement = {} as Element;
      },
    },
    exitFullscreen: async () => {
      calls.push('exit');
      doc.fullscreenElement = null;
    },
  };
  const orientation = {
    lock: async (o: 'landscape') => {
      calls.push(`lock:${o}`);
      throw new Error('not allowed'); // a refused lock is not an error for the toggle
    },
  };
  await toggleFullscreen(doc, orientation);
  await toggleFullscreen(doc, orientation);
  expect(calls).toEqual(['request:hide', 'lock:landscape', 'exit']);
});
