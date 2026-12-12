// The sky runs on simulation ticks. It never advances the Game or consumes its random stream.
import { clamp, HZ } from './assets';
import type { Game } from './engine';
import { sunAt } from './light';

// This hour fixes the original menu composition. Only the duration controls playback speed.
const MENU_HOUR = 17.625;
export const DAY_CYCLE = {
  /** Minutes of unpaused play per 24 hours. */
  minutes: 12,
  startHour: MENU_HOUR,
  sunrise: 5,
  sunset: 22,
  auroraScore: 100_000,
};

const wrap = (hour: number) => ((hour % 24) + 24) % 24;
function smooth(from: number, to: number, v: number) {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

export interface Daylight {
  hour: number;
  seconds: number;
  /** Dominant light in game pixels. It changes horizons only while direct light is zero. */
  x: number;
  y: number;
  moon: boolean;
  strength: number;
  flare: number;
  night: number;
  dusk: number;
  noon: number;
  menu: number;
  paintedSky: number;
  aurora: number;
  /** Restore colour from the death fade while leaving the Scoreboard. */
  gray: number;
}

export function daylightAt(width: number, hour: number, seconds = 0, aurora = 0, menu = 0): Daylight {
  const { sunrise, sunset } = DAY_CYCLE;
  hour = wrap(hour);
  const moon = hour < sunrise || hour >= sunset;
  const span = sunset - sunrise;
  const t = moon ? wrap(hour - sunset) / (24 - span) : (hour - sunrise) / span;
  const elevation = Math.sin(t * Math.PI);
  const distance = Math.min(hour - sunrise, sunset - hour);
  const night = 1 - smooth(0, 1.65, distance);
  const dusk = (1 - smooth(1.35, 3.9, distance)) * (1 - night);
  // Anchor the late-afternoon arc to the painted disc. Both bodies dip behind the
  // hills before handing off, so neither the disc nor its shadow crosses the sky in one tick.
  const anchor = sunAt(width);
  const start = (MENU_HOUR - sunrise) / span;
  const x = width * 0.5 + (t - 0.5) * (moon ? width * 0.82 : (anchor.x - width * 0.5) / (start - 0.5));
  const y = 380 - elevation * (moon ? 311 : (380 - anchor.y) / Math.sin(Math.PI * start));
  return {
    hour,
    seconds,
    x,
    y,
    moon,
    night,
    dusk,
    menu,
    aurora,
    flare: 1,
    // A crossfade with the painted sky is safe only while both discs are aligned.
    paintedSky: menu ? menu * (1 - smooth(4, 62, Math.hypot(x - anchor.x, y - anchor.y))) : 0,
    strength: smooth(0.06, 0.48, elevation) * (moon ? 1 : 1 - night),
    noon: smooth(0.76, 0.99, elevation) * (1 - night),
    gray: 0,
  };
}

export function runHour(ticks: number, minutes = DAY_CYCLE.minutes) {
  if (!(minutes > 0 && Number.isFinite(minutes)))
    throw new RangeError('Day length must be positive and finite');
  return wrap(DAY_CYCLE.startHour + (ticks * 24) / (minutes * 60 * HZ));
}

/** One forward sweep with a quick pickup and a longer glide into the painted menu.
 * A short remaining arc gets an extra turn. The menu takes input throughout. */
function returnArc(from: Daylight) {
  let travel = wrap(MENU_HOUR - from.hour);
  if (travel < 7) travel += 24;
  return { travel, duration: 1.45 + 0.05 * travel };
}

export function returnLight(width: number, from: Daylight, elapsed: number, playing = 0) {
  const { travel, duration } = returnArc(from);
  const t = clamp(elapsed / duration, 0, 1);
  const ease = t * t * (6 + t * (3 * t - 8));
  const menu = from.menu * (1 - smooth(0, 0.26, t)) + (1 - playing) * smooth(0.64, 1, t);
  const light = daylightAt(
    width,
    from.hour + travel * ease,
    from.seconds + elapsed,
    from.aurora * (1 - smooth(0, 0.5, t)),
    menu,
  );
  // Briefly lower lens glare at speed as the disc passes gaps in the trees.
  light.flare = 1 - 0.76 * 6.75 * t * (1 - t) ** 2;
  light.gray = from.gray * (1 - smooth(0, 0.32, t));
  return light;
}

type Frame = Pick<Game, 'mode' | 'started' | 'tickCount' | 'width' | 'score' | 'grayscale' | 'player'>;

export class SkyClock {
  private startTick = 0;
  private unlockTick = Infinity;
  private previous?: { frame: Daylight; mode: Game['mode']; tick: number; player: Game['player'] };
  private sweep?: { from: Daylight; tick: number };
  constructor(
    private reducedMotion = false,
    private minutes = DAY_CYCLE.minutes,
  ) {}

  update(g: Frame): Daylight {
    const { tickCount: tick, width, mode } = g;
    const prev = this.previous;
    const reset = !prev || prev.player !== g.player || tick < prev.tick;
    if (reset) {
      this.startTick = 0;
      this.unlockTick = Infinity;
      this.sweep = undefined;
    }
    if (prev?.mode === 'scores' && mode === 'menu' && !this.reducedMotion)
      this.sweep = { from: prev.frame, tick };
    if (!reset && mode === 'playing' && prev.mode === 'menu') this.startTick = prev.tick;
    if (g.started && g.score > DAY_CYCLE.auroraScore && this.unlockTick === Infinity) this.unlockTick = tick;
    const elapsed = g.started ? tick - this.startTick : 0;
    const playing = g.started ? smooth(0, HZ * 0.95, elapsed) : 0;
    let light = daylightAt(
      width,
      g.started ? runHour(elapsed, this.minutes) : MENU_HOUR,
      elapsed / HZ,
      smooth(0, 3 * HZ, tick - this.unlockTick),
      1 - playing,
    );
    if (this.sweep) {
      const age = (tick - this.sweep.tick) / HZ;
      if (age >= returnArc(this.sweep.from).duration) this.sweep = undefined;
      else light = returnLight(width, this.sweep.from, age, playing);
    }
    light.gray = Math.max(light.gray, g.grayscale);
    this.previous = { frame: light, mode, tick, player: g.player };
    return light;
  }
}
