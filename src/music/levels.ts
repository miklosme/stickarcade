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

const PROGRESSION_SECONDS = 5;
/** Short anti-click smoothing for the shield flash and already interpolated gains. */
export const CLICK_FADE = 0.005;

/** A change of target always starts from the value currently playing. */
export class MusicRamp {
  private from = 0;
  private start = 0;
  target = 0;

  value(time: number) {
    const t = (time - this.start) / PROGRESSION_SECONDS;
    if (t >= 1) return this.target;
    return this.from + (this.target - this.from) * Math.max(0, t);
  }

  reset(value: number) {
    this.from = this.target = value;
  }

  set(target: number, time: number) {
    if (this.target === target) return;
    this.from = this.value(time);
    this.start = time;
    this.target = target;
  }
}

/** Song position in rendered seconds, continuous across instant Bonus speed changes. */
export class SongClock {
  private rate = 1;
  private time = 0;
  private at = 0;

  start(time: number) {
    this.time = time;
    this.at = 0;
    this.rate = 1;
  }

  setRate(rate: number, now: number, sources: AudioBufferSourceNode[]) {
    if (rate === this.rate) return;
    // A pickup during the startup delay must leave position zero at the scheduled start.
    const time = Math.max(now, this.time);
    this.at = this.position(time);
    this.time = time;
    this.rate = rate;
    for (const source of sources) source.playbackRate.setValueAtTime(rate, time);
  }

  position(time: number) {
    return this.at + (time - this.time) * this.rate;
  }
}
