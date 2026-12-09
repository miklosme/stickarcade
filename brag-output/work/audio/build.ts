// Build the video's soundtrack from the game's own song (Neon Chainsaw, 136 BPM, 16-bar stems)
// and the game's own sound effects.
//
//   bun brag-output/work/audio/build.ts
//
// The video is 200 beats (50 bars) at 136 BPM: 88.2 s. Everything sits on that grid, counted from
// sample 0; the length is the video's whole number of frames.
// Reads  sfx.json (optional): [{ t: seconds, name: 'snd_hit1', gain: 0.5, pan: -1..1 }]
// Writes soundtrack.wav (48 kHz stereo, limited, about -14 LUFS after ffmpeg loudnorm).
import { resolve } from 'node:path';

const here = import.meta.dir;
const root = resolve(here, '../../..');
import { BEATS, BPM, CUT, FPS } from '../comp/config.js';

const SR = 48000,
  BEAT = 60 / BPM,
  FRAMES = Math.round(BEATS * BEAT * FPS),
  LENGTH = Math.round((FRAMES / FPS) * SR);

async function decode(file: string): Promise<[Float32Array, Float32Array]> {
  const p = Bun.spawn(['ffmpeg', '-v', 'error', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-'], {
    stdout: 'pipe',
  });
  const raw = new Float32Array(await new Response(p.stdout).arrayBuffer());
  const l = new Float32Array(raw.length / 2),
    r = new Float32Array(raw.length / 2);
  for (let i = 0; i < l.length; i++) {
    l[i] = raw[2 * i]!;
    r[i] = raw[2 * i + 1]!;
  }
  return [l, r];
}

// --- the arrangement: one level per stem per beat -------------------------------------------------
// It follows the song's own design (MUSIC.md): synths alone, then drums and bass, then the rhythm
// guitars, then the lead. The chapter cards are the song's "immortal" breakdown: no drums, no
// guitars, no low end, the halo on top. A card starts on the third beat of a bar and the groove
// slams back on the next bar line but one.
type Stem = 'drums' | 'drums-bonus' | 'bass' | 'guitars' | 'synths' | 'lead' | 'halo';
const stems: Stem[] = ['drums', 'drums-bonus', 'bass', 'guitars', 'synths', 'lead', 'halo'];
interface Part {
  levels: Partial<Record<Stem, number>>;
  /** Breakdown: the stems lose their low end. */
  thin?: boolean;
}
const pulse = { synths: 0.9, drums: 1, bass: 1 };
const metal = { ...pulse, guitars: 0.85 };
const full = { ...metal, lead: 0.8 };
const breakdown: Part = { levels: { synths: 1, halo: 1, bass: 0.5 }, thin: true };
/** [first beat, what plays from there] */
const parts: [number, Part][] = [
  [CUT.hook, { levels: pulse }],
  [CUT.revealA, { levels: metal }], // the guitars come in with the logo
  [CUT.ch1, breakdown],
  [CUT.swarm, { levels: pulse }],
  [CUT.swarm + 8, { levels: metal }],
  [CUT.ch2, breakdown],
  [CUT.wall, { levels: pulse }],
  [CUT.stage, { levels: metal }],
  [CUT.ch3, breakdown],
  [CUT.blender, { levels: pulse }],
  [CUT.blender + 4, { levels: metal }],
  [CUT.ch4, breakdown],
  [CUT.rig, { levels: pulse }],
  [CUT.review, { levels: { ...pulse, lead: 0.55 } }], // the lead comes in quietly
  [CUT.ch5, breakdown],
  [CUT.t3, { levels: { ...pulse, lead: 0.55 } }],
  [CUT.previews, { levels: { ...metal, lead: 0.6 } }],
  [CUT.light, { levels: full }], // features: the full mix
  [CUT.music, { levels: { ...full, drums: 0, 'drums-bonus': 1 } }], // the bonus state's overdrive drums
  [CUT.numbers, { levels: full }],
  [CUT.outro, { levels: { synths: 1, halo: 1, bass: 0.8 } }], // the mix opens up
  [CUT.outro + 4, { levels: { synths: 1, halo: 1, bass: 0.6 }, thin: true }],
  [CUT.outro + 8, { levels: { synths: 0.9, halo: 0.9 }, thin: true }],
];
const beats: Part[] = [];
for (let b = 0; b < BEATS; b++) beats.push(parts.filter(([from]) => from <= b).pop()![1]);

// --- mix ------------------------------------------------------------------------------------------
const outL = new Float32Array(LENGTH),
  outR = new Float32Array(LENGTH);
const beatLen = BEAT * SR;
const RAMP = Math.round(0.012 * SR); // level changes take 12 ms, from the beat

/** One-pole high-pass, in place on a copy. */
function highpass(x: Float32Array, hz: number) {
  const y = new Float32Array(x.length);
  const a = 1 / (1 + (2 * Math.PI * hz) / SR);
  let py = 0,
    px = 0;
  for (let i = 0; i < x.length; i++) {
    py = a * (py + x[i]! - px);
    px = x[i]!;
    y[i] = py;
  }
  return y;
}

const stemGain: Record<Stem, number> = {
  drums: 0.92,
  'drums-bonus': 0.92,
  bass: 0.85,
  guitars: 0.8,
  synths: 0.8,
  lead: 0.7,
  halo: 0.8,
};

for (const stem of stems) {
  const [l, r] = await decode(`${root}/public/music/neon-chainsaw/${stem}.ogg`);
  const loop = l.length; // 16 bars
  // two passes of the high-pass make the breakdown properly weightless (about 12 dB/octave)
  const thinL = highpass(highpass(l, 420), 420),
    thinR = highpass(highpass(r, 420), 420);
  const level = (b: number) => (b < 0 ? 0 : (beats[Math.min(BEATS - 1, b)]!.levels[stem] ?? 0));
  const thin = (b: number) => (b >= 0 && beats[Math.min(BEATS - 1, b)]!.thin ? 1 : 0);
  for (let i = 0; i < LENGTH; i++) {
    const bar = Math.floor(i / beatLen);
    const into = i - bar * beatLen;
    // ramp from the beat before over the first RAMP samples of this beat
    const k = into < RAMP ? into / RAMP : 1;
    const g = (level(bar - 1) * (1 - k) + level(bar) * k) * stemGain[stem];
    if (g === 0) continue;
    const th = thin(bar - 1) * (1 - k) + thin(bar) * k;
    const s = i % loop;
    outL[i] = outL[i]! + g * (l[s]! * (1 - th) + thinL[s]! * th);
    outR[i] = outR[i]! + g * (r[s]! * (1 - th) + thinR[s]! * th);
  }
}

// The level of each stem on every video frame, as the video's meters show it (0..1).
{
  const frames = FRAMES;
  const meters: Record<string, number[]> = {};
  for (const stem of stems) {
    const [l, r] = await decode(`${root}/public/music/neon-chainsaw/${stem}.ogg`);
    const win = Math.round(SR / FPS);
    const v: number[] = [];
    let hold = 0;
    for (let f = 0; f < frames; f++) {
      const beat = Math.min(BEATS - 1, Math.floor((f * win) / beatLen));
      const g = (beats[beat]!.levels[stem] ?? 0) * stemGain[stem];
      let sum = 0;
      for (let i = 0; i < win; i++) {
        const s = (f * win + i) % l.length;
        sum += l[s]! * l[s]! + r[s]! * r[s]!;
      }
      const rms = Math.sqrt(sum / (2 * win)) * g;
      const db = 20 * Math.log10(Math.max(1e-5, rms));
      const x = Math.min(1, Math.max(0, (db + 42) / 36));
      hold = Math.max(x, hold * 0.82); // fast up, slow down, as a meter falls
      v.push(Math.round(hold * 1000) / 1000);
    }
    meters[stem] = v;
  }
  await Bun.write(`${here}/meters.json`, JSON.stringify(meters));
}

// The ending: fade the last bar and a half out, so the video ends in silence, not on a cut.
const fadeFrom = Math.round((BEATS - 6) * beatLen);
for (let i = fadeFrom; i < LENGTH; i++) {
  const k = 1 - (i - fadeFrom) / (LENGTH - fadeFrom);
  const g = k * k;
  outL[i] = outL[i]! * g;
  outR[i] = outR[i]! * g;
}

// --- sound effects: the game's own, under the music -----------------------------------------------
interface Sfx {
  t: number;
  name: string;
  gain?: number;
  pan?: number;
  /** Playback speed (1 = as recorded); lower is deeper and longer. */
  rate?: number;
}
const sfxFile = Bun.file(`${here}/sfx.json`);
const sfx: Sfx[] = (await sfxFile.exists()) ? await sfxFile.json() : [];
const cache = new Map<string, [Float32Array, Float32Array]>();
// a short room on the effects, so they sit in the music's space and not on top of it
const wetL = new Float32Array(LENGTH),
  wetR = new Float32Array(LENGTH);
for (const e of sfx) {
  if (!cache.has(e.name)) cache.set(e.name, await decode(`${root}/public/assets/audio/${e.name}.wav`));
  const [l, r] = cache.get(e.name)!;
  const g = e.gain ?? 0.35,
    pan = e.pan ?? 0,
    rate = e.rate ?? 1;
  const gl = g * Math.min(1, 1 - pan),
    gr = g * Math.min(1, 1 + pan);
  const at = Math.round(e.t * SR);
  const n = Math.floor(l.length / rate);
  for (let i = 0; i < n && at + i < LENGTH; i++) {
    if (at + i < 0) continue;
    const s = i * rate,
      s0 = Math.floor(s),
      f = s - s0;
    const a = l[s0]! * (1 - f) + (l[s0 + 1] ?? 0) * f,
      b = r[s0]! * (1 - f) + (r[s0 + 1] ?? 0) * f;
    // soften the first 2 ms: nothing spiky
    const edge = Math.min(1, i / (0.002 * SR));
    wetL[at + i] = wetL[at + i]! + a * gl * edge;
    wetR[at + i] = wetR[at + i]! + b * gr * edge;
  }
}
// feed-forward room: three short taps, low-passed
{
  const taps = [
    [0.031, 0.22],
    [0.053, 0.16],
    [0.089, 0.1],
  ] as const;
  let lpL = 0,
    lpR = 0;
  for (let i = 0; i < LENGTH; i++) {
    let a = wetL[i]!,
      b = wetR[i]!;
    let ra = 0,
      rb = 0;
    for (const [d, g] of taps) {
      const j = i - Math.round(d * SR);
      if (j >= 0) {
        ra += wetR[j]! * g; // crossed, for width
        rb += wetL[j]! * g;
      }
    }
    lpL += 0.25 * (ra - lpL);
    lpR += 0.25 * (rb - lpR);
    outL[i] = outL[i]! + a + lpL;
    outR[i] = outR[i]! + b + lpR;
  }
}

// --- master: a look-ahead limiter, then write --------------------------------------------------------
{
  const CEIL = 0.89,
    LOOK = Math.round(0.004 * SR),
    REL = Math.exp(-1 / (0.12 * SR));
  let gain = 1;
  const peak = new Float32Array(LENGTH);
  for (let i = 0; i < LENGTH; i++) peak[i] = Math.max(Math.abs(outL[i]!), Math.abs(outR[i]!));
  // the gain needed LOOK samples ahead, held
  let env = 0;
  const need = new Float32Array(LENGTH);
  for (let i = LENGTH - 1; i >= 0; i--) {
    env = Math.max(peak[i]!, env * 0.9995);
    need[i] = env > CEIL ? CEIL / env : 1;
  }
  for (let i = 0; i < LENGTH; i++) {
    const target = need[Math.min(LENGTH - 1, i + LOOK)]!;
    gain = target < gain ? gain + (target - gain) * 0.02 : 1 - (1 - gain) * REL;
    const g = Math.min(gain, need[i]!);
    outL[i] = outL[i]! * g;
    outR[i] = outR[i]! * g;
  }
}

const pcm = new Float32Array(LENGTH * 2);
for (let i = 0; i < LENGTH; i++) {
  pcm[2 * i] = outL[i]!;
  pcm[2 * i + 1] = outR[i]!;
}
await Bun.write(`${here}/mix.f32`, pcm);
// loudness to -14 LUFS (two-pass loudnorm would be finer; the limiter above already holds peaks)
const p = Bun.spawnSync(
  [
    'ffmpeg', '-v', 'error', '-y',
    '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', `${here}/mix.f32`,
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:linear=true',
    '-ar', String(SR), '-c:a', 'pcm_s16le', `${here}/soundtrack.wav`,
  ],
  { stderr: 'pipe' },
);
if (p.exitCode !== 0) throw new Error(p.stderr.toString());
console.log(`soundtrack.wav  ${(LENGTH / SR).toFixed(3)} s, ${sfx.length} effects`);
