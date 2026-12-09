// Build the video's soundtrack from the game's own song (Neon Chainsaw, 136 BPM, 16-bar stems)
// and the game's own sound effects.
//
//   bun brag-output/work/audio/build.ts
//
// The song plays as the game plays it (MUSIC.md, "In the game"): every stem starts at the same
// instant and loops for good, and a change is a gain moving on the running loop. Nothing is cut to
// the picture. The intensity rises at the video's key points (comp/config.js: INTENSITY) and the
// game's own `stemLevels` turns it into a level per stem. The bonus state of the music feature is
// the game's too: the full mix, the bonus drums, and the whole song a semitone up and that much
// faster (comp/clock.js keeps the video's cuts on the song's beats through it). At the outro it
// switches into the game's immortal mode: drums & guitars mute, halo comes in unfiltered, and the
// low end sweeps away through a 20 -> 420 Hz high-pass (src/game/music.ts).
//
// Reads  sfx.json (optional): [{ t: seconds, name: 'snd_hit1', gain: 0.5, pan: -1..1 }]
// Writes soundtrack.wav (48 kHz stereo, limited, about -14 LUFS after two-pass linear loudnorm)
//        and meters.json (the level of each stem on every video frame, as the video's meters show it).
import { resolve } from 'node:path';
import { stemLevels, type Song } from '../../../src/music/levels';
import { BONUS_OFF, BONUS_ON, DURATION, FRAMES, songPos, T } from '../comp/clock.js';
import { CUT, FPS, INTENSITY } from '../comp/config.js';

const here = import.meta.dir;
const root = resolve(here, '../../..');
const SR = 48000,
  LENGTH = Math.round((FRAMES / FPS) * SR);

// The song file is a script that ends by defining `song` (MUSIC.md, "Songs").
const song = new Function(
  `${await Bun.file(`${root}/src/music/songs/neon-chainsaw.js`).text()}\nreturn song;`,
)() as Song;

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

// --- the intensity ------------------------------------------------------------------------------
// It moves at the game's speed (music-director.ts: SLEW, intensity per second). In the game a rise
// starts on a bar line; here it starts early enough to be complete on its bar line, so a stem is
// fully in on the downbeat it is cut to.
const SLEW = 0.25;
const steps = INTENSITY.map(([beat, value]) => ({ at: T(beat!), value: value! }));
const outroAt = T(CUT.outro);
function intensity(t: number) {
  let v = steps[0]!.value;
  for (let n = 1; n < steps.length; n++) {
    const { at, value } = steps[n]!;
    const from = steps[n - 1]!.value;
    const start = at - (value - from) / SLEW;
    if (t >= at) v = value;
    else if (t > start) v = from + (t - start) * SLEW;
  }
  return v;
}
const bonus = (t: number) => t >= BONUS_ON && t < BONUS_OFF;
const immortal = (t: number) => t >= outroAt;

// --- mix ------------------------------------------------------------------------------------------
const MUSIC = 0.8; // one level for the whole song; the stems keep the balance of the REAPER mix
const mainL = new Float32Array(LENGTH),
  mainR = new Float32Array(LENGTH);
const overlayL = new Float32Array(LENGTH),
  overlayR = new Float32Array(LENGTH);
const BLOCK = 64; // the levels are worked out once per block and smoothed per sample
const SMOOTH = 1 - Math.exp(-1 / (0.02 * SR)); // 20 ms: no clicks when a stem moves
const IMMORTAL_SMOOTH = 1 - Math.exp(-1 / (0.06 * SR)); // 60 ms: exact src/game/music.ts stem swap
const win = SR / FPS;
const meters: Record<string, number[]> = {};

for (const stem of song.stems) {
  const [l, r] = await decode(`${root}/public/music/neon-chainsaw/${stem.id}.ogg`);
  const loop = l.length; // 16 bars
  const isOverlay = stem.state !== undefined && stem.replaces === undefined;
  const dstL = isOverlay ? overlayL : mainL;
  const dstR = isOverlay ? overlayR : mainR;
  let gain = stemLevels(song, intensity(0), { bonus: bonus(0), immortal: immortal(0) })[stem.id] ?? 0,
    target = gain;
  const sums = new Float64Array(FRAMES);
  for (let i = 0; i < LENGTH; i++) {
    const t = i / SR;
    if (i % BLOCK === 0)
      target = stemLevels(song, intensity(t), { bonus: bonus(t), immortal: immortal(t) })[stem.id] ?? 0;
    const k = t >= outroAt ? IMMORTAL_SMOOTH : SMOOTH;
    gain += (target - gain) * k;
    if (gain < 1e-5 && target === 0) continue;
    // where the song is: the bonus state plays it faster, on every stem alike
    const p = (songPos(t) * SR) % loop;
    const s0 = Math.floor(p),
      f = p - s0,
      s1 = s0 + 1 === loop ? 0 : s0 + 1;
    const a = (l[s0]! * (1 - f) + l[s1]! * f) * gain,
      b = (r[s0]! * (1 - f) + r[s1]! * f) * gain;
    dstL[i] = dstL[i]! + a * MUSIC;
    dstR[i] = dstR[i]! + b * MUSIC;
    const frame = Math.min(FRAMES - 1, Math.floor(i / win));
    sums[frame] = sums[frame]! + a * a + b * b;
  }
  // the stem's level on every video frame: fast up, slow down, as a meter falls
  const v: number[] = [];
  let hold = 0;
  for (let f = 0; f < FRAMES; f++) {
    const db = 20 * Math.log10(Math.max(1e-5, Math.sqrt(sums[f]! / (2 * win))));
    const x = Math.min(1, Math.max(0, (db + 42) / 36));
    hold = Math.max(x, hold * 0.82);
    v.push(Math.round(hold * 1000) / 1000);
  }
  meters[stem.id] = v;
}
await Bun.write(`${here}/meters.json`, JSON.stringify(meters));

// Combine main bus + overlay bus, sweeping a 2nd-order Butterworth high-pass (20 -> 420 Hz,
// tau = 0.35 s, exact src/game/music.ts) on the main bus once the outro's immortal mode starts.
const outL = new Float32Array(LENGTH),
  outR = new Float32Array(LENGTH);
const outroSample = Math.round(outroAt * SR);
const hpWarmStart = Math.max(0, outroSample - Math.round(0.5 * SR));
const hpBlendStart = Math.max(0, outroSample - Math.round(0.08 * SR));
const hpTarget = song.immortal?.highpass ?? 420;
for (let i = 0; i < hpBlendStart; i++) {
  outL[i] = mainL[i]! + overlayL[i]!;
  outR[i] = mainR[i]! + overlayR[i]!;
}
{
  const Q = Math.SQRT1_2;
  let z1L = 0,
    z2L = 0,
    z1R = 0,
    z2R = 0;
  for (let i = hpWarmStart; i < LENGTH; i++) {
    const dt = Math.max(0, (i - outroSample) / SR);
    const fc = i < outroSample ? 20 : hpTarget + (20 - hpTarget) * Math.exp(-dt / 0.35);
    const w0 = (2 * Math.PI * fc) / SR;
    const cosw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Q);
    const a0 = 1 + alpha;
    const b0 = ((1 + cosw) / 2) / a0;
    const b1 = -(1 + cosw) / a0;
    const b2 = b0;
    const a1 = (-2 * cosw) / a0;
    const a2 = (1 - alpha) / a0;

    const xL = mainL[i]!;
    const yL = b0 * xL + z1L;
    z1L = b1 * xL - a1 * yL + z2L;
    z2L = b2 * xL - a2 * yL;

    const xR = mainR[i]!;
    const yR = b0 * xR + z1R;
    z1R = b1 * xR - a1 * yR + z2R;
    z2R = b2 * xR - a2 * yR;

    if (i >= hpBlendStart && i < outroSample) {
      const k = (i - hpBlendStart) / (outroSample - hpBlendStart);
      outL[i] = xL * (1 - k) + yL * k + overlayL[i]!;
      outR[i] = xR * (1 - k) + yR * k + overlayR[i]!;
    } else if (i >= outroSample) {
      outL[i] = yL + overlayL[i]!;
      outR[i] = yR + overlayR[i]!;
    }
  }
}

// The ending: gentle raised-cosine fade over the last five beats so the video ends in silence, not a click.
const fadeFrom = Math.round(T(CUT.end - 5) * SR),
  fadeTo = Math.round(DURATION * SR);
for (let i = fadeFrom; i < LENGTH; i++) {
  const u = Math.min(1, (i - fadeFrom) / (fadeTo - fadeFrom));
  const g = 0.5 * (1 + Math.cos(Math.PI * u));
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
    const a = wetL[i]!,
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
// Two-pass linear loudnorm to -14 LUFS: pure constant gain with zero dynamic pumping on the outro.
const pass1 = Bun.spawnSync(
  [
    'ffmpeg', '-v', 'info', '-y',
    '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', `${here}/mix.f32`,
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json',
    '-f', 'null', '-',
  ],
  { stderr: 'pipe' },
);
if (pass1.exitCode !== 0) throw new Error(pass1.stderr.toString());
const errText = pass1.stderr.toString();
const jsonMatch = errText.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
if (!jsonMatch) throw new Error('loudnorm pass 1 did not emit JSON stats');
const m = JSON.parse(jsonMatch[0]);
const p = Bun.spawnSync(
  [
    'ffmpeg', '-v', 'error', '-y',
    '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', `${here}/mix.f32`,
    '-af',
    `loudnorm=I=-14:TP=-1.5:LRA=11:linear=true:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}`,
    '-ar', String(SR), '-c:a', 'pcm_s16le', `${here}/soundtrack.wav`,
  ],
  { stderr: 'pipe' },
);
if (p.exitCode !== 0) throw new Error(p.stderr.toString());
const shown = [0, ...INTENSITY.map(([b]) => b!), CUT.musicGame + 2, CUT.outro].map(
  (b) => `${b}:${intensity(T(b) + 0.01).toFixed(2)}`,
);
console.log(
  `soundtrack.wav  ${(LENGTH / SR).toFixed(3)} s, ${sfx.length} effects; intensity at beat ${shown.join(' ')}  (linear gain=${m.target_offset} dB)`,
);
