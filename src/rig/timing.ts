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
  kind: 'hit' | 'sound';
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

// m_hit: 72 × 32, origin (36, 16), inclusive 0..71 / 0..31
const hitBox = (dx: number, dy: number): Box => ({
  left: dx - 36,
  top: dy - 16,
  right: dx + 35,
  bottom: dy + 15,
});
// s_stickman_stand mask: X 90..110, Y 31..199, origin (100, 200)
const playerMask: Box = { left: -10, top: -169, right: 10, bottom: -1 };

export const timing: Record<string, AnimTiming> = {
  s_stickman_stand: { speed: 0.5, mode: 'loop', mask: playerMask },
  s_stickman_run: {
    speed: 0.5,
    mode: 'loop',
    mask: playerMask,
    events: [{ frame: 2, kind: 'sound', label: 'footstep' }],
  },
  s_stickman_punch: {
    speed: 0.5,
    mode: 'once',
    mask: playerMask,
    events: [
      { frame: 3, kind: 'sound', label: 'swing' },
      { frame: 6, kind: 'hit', label: 'punch hit', box: hitBox(60, -140) },
    ],
  },
  s_stickman_headup: {
    speed: 0.5,
    mode: 'once',
    mask: playerMask,
    events: [{ frame: 6, kind: 'hit', label: 'punch hit + crate breaks', box: hitBox(60, -140) }],
  },
  s_stickman_kick: {
    speed: 0.6,
    mode: 'once',
    mask: playerMask,
    events: [
      { frame: 3, kind: 'sound', label: 'swing' },
      // image_index passes 4 at 4.2 (step 7)
      { frame: 4, kind: 'hit', label: 'kick hit', box: hitBox(42, -35) },
    ],
  },
  s_stickman_die: { speed: 0.3, mode: 'hold' },
};

export const STEP_HZ = 30;
