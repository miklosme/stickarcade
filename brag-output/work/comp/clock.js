// The video's clock is the song's. Cuts are on the song's beats, and the song plays as the game
// plays it: straight through, at a rate that the bonus power-up raises by a semitone
// (src/music/levels.ts). So a beat is not always the same number of seconds: `T(beat)` is the video
// time of a beat, and `songPos(t)` is where the song is at a video time.
import { BEATS, BONUS_TICK, BPM, CLIPS, CUT, FPS } from './config.js';

export const BEAT = 60 / BPM,
  BAR = 4 * BEAT;
/** The bonus state's rate, and the seconds the rate takes to glide there (levels.ts: RATE_GLIDE). */
export const BONUS_RATE = 2 ** (1 / 12),
  GLIDE = 0.12;

// The bonus state is on from the tick the stickman picks the bonus up in the music feature's clip
// until the cut to the outro, which is on a beat of the song. The same take of the run stays on
// screen for all of it: it goes on, dimmed, behind the numbers.
const R = BONUS_RATE,
  G = GLIDE;
/** Video seconds at which the bonus state turns on and off. */
export const BONUS_ON = CUT.musicGame * BEAT + (BONUS_TICK - CLIPS.music.from) / FPS;
const P_ON = BONUS_ON, // the song has played at rate 1 until here
  P_FAST = P_ON + ((1 + R) / 2) * G, // the song's position when the glide up ends
  P_OFF = CUT.outro * BEAT;
export const BONUS_OFF = BONUS_ON + G + (P_OFF - P_FAST) / R;
const P_SLOW = P_OFF + ((R + 1) / 2) * G;

/** Where the song is at video time t: seconds of the song as rendered. */
export function songPos(t) {
  if (t <= BONUS_ON) return t;
  let u = t - BONUS_ON;
  if (u < G) return P_ON + u + ((R - 1) * u * u) / (2 * G);
  if (t <= BONUS_OFF) return P_FAST + (u - G) * R;
  u = t - BONUS_OFF;
  if (u < G) return P_OFF + R * u + ((1 - R) * u * u) / (2 * G);
  return P_SLOW + (u - G);
}

/** The song's rate at video time t. */
export function songRate(t) {
  if (t <= BONUS_ON) return 1;
  if (t < BONUS_ON + G) return 1 + ((R - 1) * (t - BONUS_ON)) / G;
  if (t <= BONUS_OFF) return R;
  if (t < BONUS_OFF + G) return R + ((1 - R) * (t - BONUS_OFF)) / G;
  return 1;
}

/** Video seconds at a beat of the song, counted from the start (config.js: CUT). */
export function T(beat) {
  const p = beat * BEAT;
  if (p <= P_ON) return p;
  let lo = BONUS_ON,
    hi = p;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (songPos(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export const DURATION = T(BEATS),
  FRAMES = Math.round(DURATION * FPS);
