import { assets } from '../game/assets';

// Playback facts copied from the original game (see src/game/engine.ts and
// PORTING.md), so the review plays every animation at true game speed and
// marks the frames that matter for gameplay. The simulation runs at 30 steps
// per second and advances image_index by `speed` per step.

export interface Box {
  /** Relative to the sprite origin, in sprite px (+Y down). */
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface AnimEvent {
  frame: number;
  /** hit = spawns a hitbox, sound = plays a sound, state = any other gameplay change (e.g. mask switch). */
  kind: 'hit' | 'sound' | 'state';
  label: string;
  /** World-space box spawned by the event, relative to the actor origin. */
  box?: Box;
}

export interface AnimTiming {
  /** image_speed: frames advanced per 30 Hz step. */
  speed: number;
  /** loop: repeats; once: returns to another animation; hold: stops on the last frame. */
  mode: 'loop' | 'once' | 'hold';
  events?: AnimEvent[];
  /** The collision mask used while this animation plays (masks ignore visuals). */
  mask?: Box;
}

export const STEP_HZ = 30;

/** m_hit (72 × 32, origin 36,16, inclusive 0..71 / 0..31) placed at (dx, dy) from the actor. */
export const hitBox = (dx: number, dy: number): Box => ({
  left: dx - 36,
  top: dy - 16,
  right: dx + 35,
  bottom: dy + 15,
});

/** A sprite's stored bounding box, relative to its origin: what GameMaker collides with. */
export function spriteMask(name: string): Box {
  const s = assets.sprites[name];
  if (!s) throw new Error(`unknown sprite ${name}`);
  return {
    left: s.bbox.left - s.originX,
    top: s.bbox.top - s.originY,
    right: s.bbox.right - s.originX,
    bottom: s.bbox.bottom - s.originY,
  };
}
