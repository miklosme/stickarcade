// The fullscreen toggle of small touch screens (phones). It is shell only: it changes how much of
// the screen the page gets, never the game's view (`layout` in assets.ts keeps the 16:9 view).
//
// Browsers without the Fullscreen API for pages (Safari on iPhone) get no button; there the game
// goes full screen when it is added to the Home Screen (`public/manifest.webmanifest`).

/** The shortest screen side, in CSS pixels, at or below which a touch device counts as a phone. */
export const SMALL_SCREEN_SIDE = 600;

interface FullscreenDocument {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
  exitFullscreen?: () => Promise<void>;
  webkitExitFullscreen?: () => void;
  documentElement: {
    requestFullscreen?: (options?: FullscreenOptions) => Promise<void>;
    webkitRequestFullscreen?: () => void;
  };
}

export interface SmallScreenEnv {
  matchMedia: (query: string) => { matches: boolean };
  screen: { width: number; height: number };
}

/** A phone: a coarse primary pointer and a screen whose shorter side is at most `SMALL_SCREEN_SIDE`. */
export function isSmallTouchScreen(env: SmallScreenEnv) {
  return (
    env.matchMedia('(pointer: coarse)').matches &&
    Math.min(env.screen.width, env.screen.height) <= SMALL_SCREEN_SIDE
  );
}

/** Whether the page can be put in fullscreen (false on iPhone Safari). */
export function fullscreenSupported(doc: FullscreenDocument) {
  return Boolean(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled);
}

export function isFullscreen(doc: FullscreenDocument) {
  return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
}

/** Enter or leave fullscreen. Call it from a user gesture (a click). */
export async function toggleFullscreen(
  doc: FullscreenDocument,
  orientation?: { lock?: (orientation: 'landscape') => Promise<void> },
) {
  if (isFullscreen(doc)) {
    if (doc.exitFullscreen) await doc.exitFullscreen();
    else doc.webkitExitFullscreen?.();
    return;
  }
  const root = doc.documentElement;
  if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
  else root.webkitRequestFullscreen?.();
  // The game is landscape; where the browser allows it, keep the phone there while in fullscreen.
  await orientation?.lock?.('landscape').catch(() => {});
}

/** The events that report a change of fullscreen state (prefixed in older WebKit). */
export const FULLSCREEN_EVENTS = ['fullscreenchange', 'webkitfullscreenchange'] as const;
