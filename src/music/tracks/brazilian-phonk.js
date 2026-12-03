// Brazilian phonk: the first StickArcade music track. Loaded by src/music/widget.html through
// scripts/music-widget.ts; MUSIC.md has the contract a track fills in (the `track` object at the end).
// ---------------------------------------------------------------------------
// Score. 16 steps per bar, 8 bars, G minor: Gm Gm Gm Gm | Eb Eb F D.
// ---------------------------------------------------------------------------
const SPB = 16, BARS = 8, TOTAL = SPB * BARS;
const STEMS = ['drums', 'bass', 'cowbell', 'pad', 'tension'];
const STEM_INFO = {
  drums:   ['Drums',   'Funk kick on 1-4-7-11-13, clap, hats, atabaque toms'],
  bass:    ['Bass',    'Short distorted 808 locked to the kick'],
  cowbell: ['Cowbell', 'Pitched 808-cowbell riff with a dotted echo'],
  pad:     ['Pad',     'Dark detuned chords, pumping against the kick'],
  tension: ['Tension', 'Saw stabs, 16th shaker, rising siren, roll into the loop point'],
};
const CHORDS = ['Gm', 'Gm', 'Gm', 'Gm', 'E♭', 'E♭', 'F', 'D'];
const ROOTS = [31, 31, 31, 31, 27, 27, 29, 26];            // 808 notes (G1, Eb1, F1, D1)
const PAD = [
  [55, 58, 62], [55, 58, 62], [55, 58, 62], [55, 58, 62],
  [55, 58, 63], [55, 58, 63], [53, 57, 60], [54, 57, 62],
];
const KICK = [0, 3, 6, 10, 12];                             // the baile funk pattern
const KICK_FILL = [0, 3, 6, 10, 12, 14];                    // bars 4 and 8
const BASS_LEN = [3, 3, 4, 2, 4];
const CLAP = [4, 12];
const TOMS = { 7: 196, 11: 147, 14: 196, 15: 147 };
const RIFF = [                                              // [step, midi note] per bar
  [[0, 74], [2, 74], [3, 79], [6, 77], [8, 74], [10, 74], [11, 70], [14, 72]],
  [[0, 74], [2, 74], [3, 79], [6, 81], [8, 82], [11, 81], [12, 79], [14, 77]],
  [[0, 74], [2, 74], [3, 79], [6, 77], [8, 74], [10, 74], [11, 70], [14, 72]],
  [[0, 74], [2, 74], [3, 79], [6, 81], [8, 82], [10, 84], [12, 82], [14, 81]],
  [[0, 75], [2, 75], [3, 79], [6, 77], [8, 75], [10, 75], [11, 70], [14, 72]],
  [[0, 75], [2, 75], [3, 79], [6, 82], [8, 84], [11, 82], [12, 79], [14, 75]],
  [[0, 77], [2, 77], [3, 81], [6, 79], [8, 77], [10, 77], [11, 72], [14, 74]],
  [[0, 78], [2, 78], [3, 81], [6, 74], [8, 78], [10, 81], [12, 84], [14, 81]],
];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---------------------------------------------------------------------------
// Audio graph. Works on a live AudioContext and on an OfflineAudioContext.
// ---------------------------------------------------------------------------
function shaper(ctx, drive) {
  const n = 2048, curve = new Float32Array(n), norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) curve[i] = Math.tanh(drive * ((i / (n - 1)) * 2 - 1)) / norm;
  const node = ctx.createWaveShaper();
  node.curve = curve;
  node.oversample = '2x';
  return node;
}

function filter(ctx, type, freq, q = 0.7) {
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  return f;
}

function buildGraph(ctx) {
  const g = { ctx, stems: {}, in: {}, duck: {} };

  const mix = ctx.createGain(); mix.gain.value = 0.55;
  g.mix = mix; g.hard = 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.1;
  g.out = ctx.createGain(); g.out.gain.value = 0.8;
  // The last shaper is a ceiling: the compressor's make-up gain can overshoot 1.
  const ceiling = shaper(ctx, 1.2); ceiling.oversample = 'none';   // oversampling would ring past 1
  mix.connect(shaper(ctx, 1.6)).connect(comp).connect(ceiling).connect(g.out).connect(ctx.destination);

  for (const name of STEMS) {
    const s = ctx.createGain(); s.gain.value = 0.8; s.connect(mix);
    g.stems[name] = s;
    g.in[name] = ctx.createGain();
    if (name !== 'drums' && name !== 'bass') g.duck[name] = ctx.createGain();
  }

  const drumTrim = ctx.createGain(); drumTrim.gain.value = 1.3;
  g.in.drums.connect(shaper(ctx, 2.5)).connect(drumTrim).connect(g.stems.drums);
  const bassTrim = ctx.createGain(); bassTrim.gain.value = 0.6;
  g.bassLp = filter(ctx, 'lowpass', 1200);
  g.in.bass.connect(shaper(ctx, 5)).connect(g.bassLp).connect(bassTrim).connect(g.stems.bass);

  g.in.cowbell.connect(shaper(ctx, 1.8)).connect(g.duck.cowbell).connect(g.stems.cowbell);
  g.delay = ctx.createDelay(1);
  const feedback = ctx.createGain(); feedback.gain.value = 0.28;
  const wet = ctx.createGain(); wet.gain.value = 0.22;
  g.duck.cowbell.connect(g.delay);
  g.delay.connect(feedback).connect(g.delay);
  g.delay.connect(wet).connect(g.stems.cowbell);

  g.in.pad.connect(filter(ctx, 'lowpass', 1100)).connect(g.duck.pad).connect(g.stems.pad);
  g.in.tension.connect(shaper(ctx, 2)).connect(filter(ctx, 'lowpass', 5000)).connect(g.duck.tension).connect(g.stems.tension);

  g.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = g.noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return g;
}

// Hardness 0..1 raises the level going into each clipper, so the same notes come
// out louder and rougher. `kick` also reads g.hard for its tail.
function setHardness(g, h, glide = 0) {
  g.hard = h;
  const t = g.ctx.currentTime;
  const set = (param, v) => (glide ? param.setTargetAtTime(v, t, glide) : (param.value = v));
  set(g.mix.gain, 0.55 * (1 + 2.5 * h));
  set(g.in.drums.gain, 1 + 2 * h);
  set(g.in.bass.gain, 1 + 4 * h);
  set(g.bassLp.frequency, 1200 + 3800 * h);
  set(g.in.cowbell.gain, 1 + 2 * h);
  set(g.in.tension.gain, 1 + 1.5 * h);
}

// --- voices ----------------------------------------------------------------
function hit(g, dest, t, peak, attack, decay) {
  const a = g.ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.exponentialRampToValueAtTime(peak, t + attack);
  a.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  a.connect(dest);
  return a;
}

function noise(g, dest, t, { type = 'highpass', freq, q = 0.7, peak, decay, attack = 0.001 }) {
  const src = g.ctx.createBufferSource();
  src.buffer = g.noise; src.loop = true;
  src.connect(filter(g.ctx, type, freq, q)).connect(hit(g, dest, t, peak, attack, decay));
  src.start(t, Math.random() * 0.5);
  src.stop(t + attack + decay + 0.05);
}

function tone(g, dest, t, { type = 'sine', from, to, glide = 0.05, peak, decay, attack = 0.002, detune = 0 }) {
  const osc = g.ctx.createOscillator();
  osc.type = type; osc.detune.value = detune;
  osc.frequency.setValueAtTime(from, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + glide);
  osc.connect(hit(g, dest, t, peak, attack, decay));
  osc.start(t);
  osc.stop(t + attack + decay + 0.05);
}

function kick(g, t) {
  tone(g, g.in.drums, t, { from: 190 + 120 * g.hard, to: 46, glide: 0.09, peak: 1, decay: 0.2 + 0.14 * g.hard });
  noise(g, g.in.drums, t, { freq: 3000, peak: 0.25, decay: 0.012 });
}

function clap(g, t) {
  for (const d of [0, 0.011, 0.022]) noise(g, g.in.drums, t + d, { type: 'bandpass', freq: 1500, q: 1.1, peak: 0.5, decay: 0.03 });
  noise(g, g.in.drums, t + 0.03, { type: 'bandpass', freq: 1500, q: 1.1, peak: 0.45, decay: 0.14 });
}

function bass(g, t, midi, dur) {
  const f = mtof(midi), osc = g.ctx.createOscillator(), a = g.ctx.createGain();
  osc.frequency.setValueAtTime(f * 2.5, t);
  osc.frequency.exponentialRampToValueAtTime(f, t + 0.045);
  a.gain.setValueAtTime(0.0001, t);
  a.gain.exponentialRampToValueAtTime(1, t + 0.005);
  a.gain.exponentialRampToValueAtTime(0.22, t + dur - 0.02);
  a.gain.linearRampToValueAtTime(0.0001, t + dur);
  osc.connect(a).connect(g.in.bass);
  osc.start(t); osc.stop(t + dur + 0.02);
}

function cowbell(g, t, midi) {
  // The 808 cowbell is two square waves about a fifth apart through a band-pass.
  const f = mtof(midi), a = g.ctx.createGain(), bp = filter(g.ctx, 'bandpass', f * 2.2, 1.4);
  a.gain.setValueAtTime(0.0001, t);
  a.gain.exponentialRampToValueAtTime(0.55, t + 0.002);
  a.gain.exponentialRampToValueAtTime(0.16, t + 0.035);
  a.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
  bp.connect(a).connect(g.in.cowbell);
  for (const ratio of [1, 1.48]) {
    const osc = g.ctx.createOscillator();
    osc.type = 'square'; osc.frequency.value = f * ratio;
    osc.connect(bp); osc.start(t); osc.stop(t + 0.38);
  }
}

function padChord(g, t, notes, dur) {
  const a = g.ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(0.11, t + 0.15);
  a.gain.setValueAtTime(0.11, t + dur);
  a.gain.linearRampToValueAtTime(0.0001, t + dur + 0.3);
  a.connect(g.in.pad);
  for (const midi of notes) for (const detune of [-8, 8]) {
    const osc = g.ctx.createOscillator();
    osc.type = 'sawtooth'; osc.frequency.value = mtof(midi); osc.detune.value = detune;
    osc.connect(a); osc.start(t); osc.stop(t + dur + 0.35);
  }
}

function stab(g, t, root) {
  for (const semis of [24, 31, 36]) for (const detune of [-12, 12]) {
    tone(g, g.in.tension, t, { type: 'sawtooth', from: mtof(root + semis), peak: 0.11, decay: 0.17, detune });
  }
}

function siren(g, t, dur, from, to) {
  const osc = g.ctx.createOscillator(), lfo = g.ctx.createOscillator(), depth = g.ctx.createGain(), a = g.ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  lfo.frequency.value = 6; depth.gain.value = 14;
  lfo.connect(depth).connect(osc.frequency);
  a.gain.setValueAtTime(0.0001, t);
  a.gain.exponentialRampToValueAtTime(0.2, t + dur);
  a.gain.linearRampToValueAtTime(0.0001, t + dur + 0.04);
  osc.connect(a).connect(g.in.tension);
  for (const o of [osc, lfo]) { o.start(t); o.stop(t + dur + 0.06); }
}

// --- one 16th step ----------------------------------------------------------
// `sd` is the step length in seconds. `levels` holds each stem's audible level;
// the drums' level scales the side-chain pump, so nothing pumps without drums.
function scheduleStep(g, n, t, sd, levels) {
  const drumLevel = levels.drums;
  g.delay.delayTime.setValueAtTime(3 * sd, t);
  const bar = Math.floor(n / SPB), s = n % SPB, odd = bar % 2 === 1, fill = bar % 4 === 3;
  const root = ROOTS[bar];

  // drums
  if ((fill ? KICK_FILL : KICK).includes(s)) {
    kick(g, t);
    for (const [name, depth] of [['pad', 0.7], ['cowbell', 0.35], ['tension', 0.5]]) {
      const p = g.duck[name].gain;
      p.setTargetAtTime(1 - depth * drumLevel, t, 0.004);
      p.setTargetAtTime(1, t + 0.03, Math.min(0.05, sd * 0.45));
    }
  }
  if (CLAP.includes(s)) clap(g, t);
  if (TOMS[s]) tone(g, g.in.drums, t, { from: TOMS[s] * 1.5, to: TOMS[s], glide: 0.03, peak: 0.45, decay: 0.12 });
  if (s % 2 === 0) {
    if (odd && s === 14) noise(g, g.in.drums, t, { freq: 6500, peak: 0.22, decay: 0.2 });
    else noise(g, g.in.drums, t, { freq: 7500, peak: s % 4 === 2 ? 0.3 : 0.13, decay: 0.035 });
  }

  // bass
  const k = KICK.indexOf(s);
  if (k >= 0) bass(g, t, root, (odd && k === 4 ? 2 : BASS_LEN[k]) * sd);
  if (odd && s === 14) bass(g, t, root + 12, 2 * sd);

  // cowbell
  for (const [step, midi] of RIFF[bar]) if (step === s) cowbell(g, t, midi);

  // pad
  if (s === 0) padChord(g, t, PAD[bar], SPB * sd);

  // tension
  if (s === 0 || s === 3 || s === 6 || (odd && s === 10)) stab(g, t, root);
  noise(g, g.in.tension, t, { freq: 9000, peak: [0.2, 0.07, 0.12, 0.07][s % 4], decay: 0.02 });
  if (s === 0 && bar === 2) siren(g, t, 2 * SPB * sd, 784, 1175);
  if (s === 0 && bar === 6) siren(g, t, 2 * SPB * sd, 784, 1568);
  if (bar === 7 && s >= 8) {
    const level = 0.12 + 0.05 * (s - 8);
    noise(g, g.in.tension, t, { type: 'bandpass', freq: 2200, q: 0.8, peak: level, decay: 0.06 });
    tone(g, g.in.tension, t, { from: 240, to: 180, glide: 0.04, peak: level * 0.6, decay: 0.06 });
  }
}

const smooth = (a, b, x) => { const v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); };

const track = {
  title: 'Brazilian phonk loop',
  subtitle: 'G minor, 8 bars, synthesized live in the browser',
  stepsPerBar: SPB,
  bars: BARS,
  chords: CHORDS,
  tempo: { min: 110, max: 150, value: 130 },
  stems: STEMS.map((id) => ({ id, label: STEM_INFO[id][0], hint: STEM_INFO[id][1] })),
  // Game intensity 0..1 to stem levels: pad alone, then drums, bass, cowbell, tension.
  intensity: {
    value: 0.65,
    levels: (i) => ({
      pad: 1 - 0.35 * i,
      drums: smooth(0.05, 0.25, i),
      bass: smooth(0.2, 0.4, i),
      cowbell: smooth(0.4, 0.6, i),
      tension: smooth(0.7, 0.95, i),
    }),
    label: (i) => (i < 0.1 ? 'pad only' : i < 0.3 ? 'drums come in' : i < 0.5 ? 'bass comes in' : i < 0.7 ? 'cowbell riff' : 'tension layer'),
  },
  controls: [
    {
      id: 'hard',
      label: 'Hardness',
      value: 0.6,
      hint: '0 is the first version. Higher drives the kick, 808, cowbell and the whole mix into harder clipping, and gives the kick a longer distorted tail.',
      describe: (h) => (h < 0.2 ? 'clean' : h < 0.5 ? 'gritty' : h < 0.8 ? 'clipped' : 'crushed'),
      apply: setHardness,
    },
  ],
  buildGraph,
  scheduleStep,
};
