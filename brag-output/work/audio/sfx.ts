// Write sfx.json: the game's own sound effects, on the ticks they played in the recorded run,
// for every stretch of gameplay the video shows, plus a few accents on the cuts.
//
//   bun brag-output/work/audio/sfx.ts && bun brag-output/work/audio/build.ts
import { T } from '../comp/clock.js';
import { CLIPS, CUT, FPS } from '../comp/config.js';

const here = import.meta.dir;

interface Tick {
  tick: number;
  viewX: number;
  player: { x: number };
  sounds: string[];
}
const run: Tick[] = await Bun.file(`${here}/../gameplay/run/events.json`).json();
const byTick = new Map(run.map((e) => [e.tick, e]));

// where each clip is on screen: [clip, its first frame's time, until, level]
type Clip = { from: number; len: number };
const musicShown = Math.round((T(CUT.numbers) - T(CUT.musicGame)) * FPS);
const musicOn: Clip = { from: CLIPS.music.from + musicShown, len: CLIPS.music.len - musicShown };
const shown: [Clip, number, number, number][] = [
  [CLIPS.hook, T(CUT.hook), T(CUT.revealA), 1],
  [CLIPS.revealA, T(CUT.revealA), T(CUT.revealB), 1],
  [CLIPS.revealB, T(CUT.revealB), T(CUT.revealC), 1],
  [CLIPS.revealC, T(CUT.revealC), T(CUT.ch1), 1],
  [CLIPS.stage, T(CUT.stageGame), T(CUT.ch3), 0.8],
  [CLIPS.light, T(CUT.light), T(CUT.face), 0.9],
  [CLIPS.face, T(CUT.face), T(CUT.music), 0.9],
  [CLIPS.music, T(CUT.musicGame), T(CUT.numbers), 0.8], // an illustration covers the first bar
  [musicOn, T(CUT.musicGame) + musicShown / FPS, T(CUT.outro), 0.5], // the same take, behind the numbers
];
const GAIN: [RegExp, number][] = [
  [/^snd_hit/, 0.5],
  [/^snd_swing/, 0.34],
  [/^snd_break/, 0.5],
  [/^snd_impact/, 0.42],
  [/^snd_grass/, 0.1],
];

const out: { t: number; name: string; gain: number; pan?: number; rate?: number }[] = [];
for (const [clip, a, b, level] of shown) {
  const frames = Math.round((b - a) * FPS);
  for (let i = 0; i < Math.min(frames, clip.len); i++) {
    const e = byTick.get(clip.from + i);
    const t = a + i / FPS;
    if (!e) continue;
    const pan = Math.max(-0.5, Math.min(0.5, ((e.player.x - e.viewX) / 853.33 - 0.5) * 1.2));
    for (const name of e.sounds) {
      const g = GAIN.find(([re]) => re.test(name))?.[1] ?? 0.3;
      out.push({ t: +t.toFixed(4), name, gain: +(g * level).toFixed(3), pan: +pan.toFixed(2) });
    }
  }
}

// accents: the logo's slam, the chapter titles, the cards, the numbers and the outro
const hit = (t: number, name: string, gain: number, rate = 1, pan = 0) =>
  out.push({ t: +t.toFixed(4), name, gain, rate, pan });
hit(T(1), 'snd_swing2', 0.3); // "agent swarm"
hit(T(CUT.revealA) - 0.12, 'snd_swing1', 0.4);
hit(T(CUT.revealA), 'snd_break2', 0.6, 0.8);
hit(T(CUT.revealA), 'snd_impact1', 0.5, 0.7);
for (const b of [CUT.ch1, CUT.ch2, CUT.ch3, CUT.ch4, CUT.ch5]) {
  hit(T(b) - 0.1, 'snd_swing3', 0.34, 0.85);
  hit(T(b), 'snd_impact3', 0.5, 0.6);
}
// the stage comes apart and goes back together
hit(T(CUT.stage + 1.5), 'snd_swing1', 0.26, 0.7);
hit(T(CUT.stageGame) - 0.1, 'snd_swing2', 0.26, 0.9);
hit(T(CUT.stageGame), 'snd_impact2', 0.36, 0.8);
// one soft swish per preview card
for (let i = 0; i < 6; i++) hit(T(CUT.previews + i), `snd_swing${(i % 3) + 1}`, 0.2, 1.15, -0.4 + (i % 3) * 0.4);
for (let i = 0; i < 4; i++) hit(T(CUT.numbers + i), `snd_hit${(i % 3) + 1}`, 0.42, 0.9, -0.45 + i * 0.3);
hit(T(CUT.outro) - 0.12, 'snd_swing2', 0.4, 0.8);
hit(T(CUT.outro), 'snd_break4', 0.55, 0.75);
hit(T(CUT.outro), 'snd_impact5', 0.5, 0.6);

out.sort((x, y) => x.t - y.t);
await Bun.write(`${here}/sfx.json`, JSON.stringify(out, null, 1));
console.log(`sfx.json  ${out.length} effects`);
