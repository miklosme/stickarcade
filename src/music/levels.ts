// What a song file (src/music/songs/<song>.js) defines, and how game intensity and the two
// power-up states turn into one level per stem. The game (src/game/music.ts) and the music widget
// (scripts/music-widget.ts puts this file into src/music/widget.html) both use `stemLevels`, so the
// widget plays what the game plays. MUSIC.md has the song contract.

export type MusicState = 'bonus' | 'immortal';

export interface SongStem {
  id: string;
  label: string;
  hint: string;
  /** Encode this stem as 1-channel mono (unity-gain L+R mid sum) instead of stereo. */
  mono?: boolean;
  /** A state stem: silent unless this state is on. A stem without `state` is always in the mix. */
  state?: MusicState;
  /** A variant: while its state is on it plays in place of this stem, at this stem's level. */
  replaces?: string;
  /** An overlay (a state stem that replaces nothing): its level while its state is on. Default 1. */
  level?: number;
}

export interface Song {
  title: string;
  subtitle: string;
  stepsPerBar: number;
  bars: number;
  bpm: number;
  chords: string[];
  stems: SongStem[];
  intensity: {
    value: number;
    levels: (intensity: number) => Record<string, number>;
    label: (intensity: number) => string;
  };
  /**
   * While the player is immortal: the `mute` stems fall silent, and the other stems that are always
   * in the mix lose everything below `highpass` (Hz).
   */
  immortal?: { highpass?: number; mute?: string[] };
  /**
   * While the bonus power-up runs: the song plays at `intensity` at least, and `rate` times as
   * fast (which also raises its pitch: 2^(1/12) is a semitone).
   */
  bonus?: { intensity?: number; rate?: number };
}

/** The level of every stem at a game intensity (0..1), with the power-up states on or off. */
export function stemLevels(
  song: Song,
  intensity: number,
  states: Partial<Record<MusicState, boolean>> = {},
): Record<string, number> {
  let i = Math.min(1, Math.max(0, intensity));
  if (states.bonus) i = Math.max(i, song.bonus?.intensity ?? 0);
  const base = song.intensity.levels(i);
  if (states.immortal) for (const id of song.immortal?.mute ?? []) base[id] = 0;
  const levels: Record<string, number> = {};
  for (const stem of song.stems) if (!stem.state) levels[stem.id] = base[stem.id] ?? 0;
  for (const stem of song.stems) {
    if (!stem.state) continue;
    const on = states[stem.state] === true;
    if (stem.replaces === undefined) levels[stem.id] = on ? (stem.level ?? 1) : 0;
    else {
      levels[stem.id] = on ? (base[stem.replaces] ?? 0) : 0;
      if (on) levels[stem.replaces] = 0;
    }
  }
  return levels;
}

/** How fast the song plays (1 = as rendered) with the power-up states on or off. */
export function songRate(song: Song, states: Partial<Record<MusicState, boolean>> = {}): number {
  return states.bonus ? (song.bonus?.rate ?? 1) : 1;
}

/** Seconds a change of rate takes: a quick tape-style glide, the same on every stem. */
export const RATE_GLIDE = 0.12;

/**
 * Where the song is, in seconds of the song as rendered, while its rate changes. Times are the
 * audio context's. The position keeps counting past the loop; divide it into bars or wrap it.
 */
export class SongClock {
  /** The rate the song plays at, or is gliding to. */
  rate = 1;
  private from = 1; // the rate before the glide
  private time = 0; // when the glide starts (or the song, with no glide)
  private at = 0; // the position at `time`
  private glide = 0;
  /** The song starts (position 0) at this time. */
  start(time: number) {
    this.time = time;
    this.at = 0;
    this.rate = this.from = 1;
    this.glide = 0;
  }
  /** The rate glides to `rate` over RATE_GLIDE seconds from `time`. */
  setRate(rate: number, time: number) {
    this.at = this.position(time);
    this.time = time;
    this.from = this.rate;
    this.rate = rate;
    this.glide = RATE_GLIDE;
  }
  /** Negative before the start. */
  position(time: number) {
    const t = time - this.time;
    if (t <= 0 || this.glide === 0) return this.at + t * this.from;
    if (t < this.glide) return this.at + this.from * t + ((this.rate - this.from) * t * t) / (2 * this.glide);
    return this.at + ((this.from + this.rate) / 2) * this.glide + (t - this.glide) * this.rate;
  }
}

/** Glide every stem's playback rate together, so the stems stay sample-locked. */
export function glideRate(sources: AudioBufferSourceNode[], from: number, to: number, time: number) {
  for (const source of sources) {
    source.playbackRate.cancelScheduledValues(time);
    source.playbackRate.setValueAtTime(from, time);
    source.playbackRate.linearRampToValueAtTime(to, time + RATE_GLIDE);
  }
}
