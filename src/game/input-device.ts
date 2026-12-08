export type TutorialVariant = 'keyboard' | 'touch';

export interface DeviceMediaQuery {
  matches: boolean;
}

export interface DeviceEnvironment {
  matchMedia?: (query: string) => DeviceMediaQuery;
  maxTouchPoints?: number;
}

export const KEYBOARD_MEDIA_QUERY = '(hover: hover) and (pointer: fine)';
export const TOUCH_MEDIA_QUERY = '(pointer: coarse)';
const ANY_FINE_MEDIA_QUERY = '(any-pointer: fine)';

/**
 * Choose the initial tutorial variant from browser device capabilities:
 * - Fine hoverable pointer (desktop/laptop, including touchscreen laptops): `'keyboard'`
 * - Coarse primary pointer (phones/tablets): `'touch'`
 * - Fallback when neither matches: `'keyboard'` if any fine pointer exists, else `'touch'` if touch points > 0, else `'keyboard'`.
 */
export function detectTutorialVariant(env: DeviceEnvironment): TutorialVariant {
  if (env.matchMedia) {
    if (env.matchMedia(KEYBOARD_MEDIA_QUERY).matches) return 'keyboard';
    if (env.matchMedia(TOUCH_MEDIA_QUERY).matches) return 'touch';
    if (env.matchMedia(ANY_FINE_MEDIA_QUERY).matches) return 'keyboard';
  }
  return (env.maxTouchPoints ?? 0) > 0 ? 'touch' : 'keyboard';
}

/**
 * Tracks the active tutorial variant for the renderer: starts from `detectTutorialVariant`,
 * updates when pointer media queries change, and switches live on real keyboard or touch input
 * so hybrid devices always show the variant matching how the player is interacting.
 */
export class InputDeviceTracker {
  private detected: TutorialVariant;
  private live: TutorialVariant | null = null;

  constructor(private readonly env: DeviceEnvironment) {
    this.detected = detectTutorialVariant(env);
  }

  get current(): TutorialVariant {
    return this.live ?? this.detected;
  }

  /** Re-evaluate media queries (e.g. when a display/pointer media query fires a change event). */
  refresh(): TutorialVariant {
    this.detected = detectTutorialVariant(this.env);
    return this.current;
  }

  /** Switch live to the keyboard variant when a physical keyboard key arrives. */
  onKeyDown(): TutorialVariant {
    this.live = 'keyboard';
    return this.current;
  }

  /** Switch live to the touch variant when a touch input arrives. */
  onTouch(): TutorialVariant {
    this.live = 'touch';
    return this.current;
  }
}
