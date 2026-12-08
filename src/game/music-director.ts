// The music director: reads the `Game` state each frame, the way the renderer does, and says how
// the background music should sound. It changes nothing in the game. MUSIC.md has the design.
import type { Game } from './engine';

/** What the music player (src/game/music.ts) is told each frame. */
export interface MusicMix {
  /** Game intensity 0..1; the song turns it into stem levels. */
  intensity: number;
  /** The bonus power-up is running: variant stems play. */
  bonus: boolean;
  /** The shield is up: the low end drops away and the overlay stems play. */
  immortal: boolean;
  /** 0 = open, 1 = fully muffled (the player died); a pause muffles partly. */
  muffle: number;
}

/** Intensity once enemies spawn, and after the first enemy of each kind has come on. */
export const MILESTONES = { spawning: 0.3, sheep: 0.45, oct: 0.62, warrior: 0.8 } as const;
/** The last milestone: this many kills in one run. */
export const LATE_KILLS = 150;
export const LATE_INTENSITY = 0.92;
/** How much a full combo streak adds on top of the milestones. */
export const HEAT_RANGE = 0.15;
/** Seconds for the heat to follow a combo up, and to cool down after it. */
const HEAT_ATTACK = 0.9;
const HEAT_RELEASE = 3.5;
/** Intensity per second: a milestone step takes about half a second, the fall to the menu about two bars. */
const SLEW = 0.25;
/** Ticks of the death animation over which the music closes. */
const DEATH_TICKS = 45;
const PAUSE_MUFFLE = 0.7;

export class MusicDirector {
  /** The milestone intensity of this run. It only rises, and falls to 0 back at the menu. */
  base = 0;
  /** 0..1, how hot the combo streak is. */
  heat = 0;
  /** The intensity the music plays at now. */
  intensity = 0;
  private applied = 0;
  private lastBar = -1;

  /**
   * @param seconds time since the last call
   * @param bar the music's bar count (GameMusic.bar), or -1 while it isn't playing
   */
  update(game: Game, seconds: number, bar: number): MusicMix {
    seconds = Math.min(seconds, 0.25); // a frame after a hidden tab is not a jump in the music
    const playing = game.mode === 'playing';
    // The run is on once enemies spawn: the movement tutorial before that stays at 0.
    const running = playing && game.canSpawn;
    if (game.mode === 'menu') this.base = this.heat = 0;
    else if (running) this.base = Math.max(this.base, milestone(game));

    // A rise starts on a bar line, so a new stem enters in time. A fall starts right away.
    if (this.base < this.applied || bar < 0 || bar !== this.lastBar) this.applied = this.base;
    this.lastBar = bar;

    if (!game.paused) {
      const hot = running ? (game.combo - 1) / 4 : 0;
      const tau = hot > this.heat ? HEAT_ATTACK : HEAT_RELEASE;
      this.heat += (hot - this.heat) * (1 - Math.exp(-seconds / tau));
    }

    const target = Math.min(1, this.applied + (running ? HEAT_RANGE * this.heat : 0));
    const step = SLEW * seconds;
    this.intensity += Math.max(-step, Math.min(step, target - this.intensity));

    return {
      intensity: this.intensity,
      bonus: playing && game.bonus > 0,
      immortal: playing && game.shield > 0,
      muffle:
        game.mode === 'dying' ? Math.min(1, game.deathTicks / DEATH_TICKS) : game.paused ? PAUSE_MUFFLE : 0,
    };
  }
}

function milestone(game: Game): number {
  let intensity: number = MILESTONES.spawning;
  for (const e of game.actors)
    if (e.alive && (e.kind === 'sheep' || e.kind === 'oct' || e.kind === 'warrior'))
      intensity = Math.max(intensity, MILESTONES[e.kind]);
  return game.killed >= LATE_KILLS ? LATE_INTENSITY : intensity;
}
