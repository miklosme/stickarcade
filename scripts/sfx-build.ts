// Render the one-shots to one gapless MP3 so the first gesture unlocks the
// whole set with one decode. All times in the sound recipes are milliseconds.
import { $ } from 'bun';

const hz = 32000;
const samples = (ms: number) => Math.round((ms * hz) / 1000);
const tau = 2 * Math.PI;
let seed = 0;
function rand(min: number, max: number) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return min + ((max - min) * seed) / 2 ** 32;
}

let mix: Float32Array;
const clips: Float32Array[] = [];
const index: Record<string, number[][]> = {};
let cursor = 0;
function sound(name: string, count: number, ms: number, peak: number, draw: (variant: number) => void) {
  for (let v = 0; v < count; v++) take(name, ms, peak, () => draw(v));
}

function take(name: string, ms: number, peak: number, draw: () => void) {
  const regions = (index[name] ??= []);
  // Editing one sound leaves the other takes alone.
  seed = Bun.hash.crc32(name + regions.length);
  mix = new Float32Array(samples(ms));
  draw();
  let max = 0;
  for (let i = 0; i < mix.length; i++) {
    // Short early reflections, then a soft knee to bring out the tails.
    const x = mix[i]! + 0.11 * (mix[i - 419] ?? 0) - 0.068 * (mix[i - 883] ?? 0);
    mix[i] = Math.tanh(1.45 * x) * Math.min(1, (mix.length - i - 1) / samples(16));
    max = Math.max(max, Math.abs(mix[i]!));
  }
  if (!max || !Number.isFinite(max)) throw new Error(name);
  clips.push(
    mix.map((x) => (x * peak) / max),
    new Float32Array(samples(60)),
  );
  // Allow a decoder that retains the MP3 encoder delay (about 35 ms).
  regions.push([cursor, ms + 42]);
  cursor += ms + 60;
}

// A percussive envelope with a short rounded attack and exponential release.
// Frequencies glide exponentially. Noise passes through a moving bandpass.
function layer(at: number, ms: number, level: number, from: number, to: number, attack: number, q = 0) {
  let phase = 0,
    low = 0,
    band = 0;
  const start = samples(at);
  for (let n = 0; n < samples(ms) && start + n < mix.length; n++) {
    const t = n / samples(ms);
    const rise = n / samples(attack);
    const env = Math.min(1, rise) * Math.exp(-5 * Math.max(0, t - attack / ms)) * Math.min(1, 10 * (1 - t));
    const f = from * (to / from) ** (1 - (1 - t) ** (q ? 2 : 5));
    let value;
    if (q) {
      // Trapezoidal state variable filter. Compensate for narrower bandwidth at low pitches.
      const g = Math.tan((Math.PI * f) / hz);
      const b = (band + g * (rand(-1, 1) - low)) / (1 + g * (g + 1 / q));
      low += 2 * g * b;
      band = 2 * b - band;
      value = b / Math.sqrt(g * q);
    } else {
      phase += (tau * f) / hz;
      value = Math.sin(phase);
    }
    mix[start + n]! += level * env * value;
  }
}
function tone(at: number, ms: number, level: number, from: number, to = from, attack = 0.7) {
  layer(at, ms, level, from, to, attack);
}
function noise(at: number, ms: number, level: number, from: number, to = from, attack = 1, q = 0.9) {
  layer(at, ms, level, from, to, attack, q);
}
function thump(t: number, pitch: number, strength = 1) {
  tone(t, 175, 0.73 * strength, 2.9 * pitch, pitch * 0.75);
  noise(t, 135, 0.59 * strength, pitch * 3, pitch, 2, 1.4);
  noise(t, 52, 0.48 * strength, 1450, 490);
}
function knock(t: number, f: number, gain = 1) {
  noise(t, 38, 0.65 * gain, 3050, 880);
  tone(t, 78, gain * 0.7, f, f * 0.91);
  tone(t, 48, gain * 0.41, f * 2.71);
  tone(t, 45, gain * 0.23, f * 4.35);
}
function ring(t: number, f: number, gain = 1) {
  noise(t, 35, gain * 0.64, 6000, 2500);
  for (const [ratio, length, amp] of [
    [1, 360, 0.42],
    [1.49, 285, 0.31],
    [2.65, 205, 0.18],
    [4.12, 147, 0.14],
    [5.3, 96, 0.09],
  ] as const) {
    tone(t, length, gain * amp, f * ratio);
  }
}
function droplets(t: number, span: number, count: number, pitch: number) {
  for (let i = 0; i < count; i++) {
    const f = pitch * rand(0.55, 1.8);
    const at = t + rand(0, span);
    tone(at, rand(28, 95), rand(0.1, 0.42), f, f * rand(1.3, 2.4), 3);
    noise(at, 35, 0.16, 2000, 1000);
  }
}
function rustle(t: number, span: number, count: number) {
  for (let i = 0; i < count; i++) {
    const at = rand(0, 1);
    noise(
      t + span * at,
      rand(5, 29),
      (1 - at * 0.68) * rand(0.09, 0.38),
      rand(1000, 7900),
      rand(900, 4800),
      1.5,
      rand(1, 4),
    );
  }
}

// Two phases of the foot rolling over turf, with different blade densities,
// shoe weights and toe scuffs. No two steps share a noise recording.
sound('grass', 12, 190, 0.16, (v) => {
  const heel = v < 4,
    brush = v >= 8;
  const toe = brush ? rand(54, 80) : rand(22, 57);
  const f = rand(115, 200);
  noise(0, 136, heel ? 0.28 : 0.56, rand(2600, 5700), 1300, rand(6, 19));
  noise(7, 107, 0.87, f * 1.7, f, 5);
  tone(9, 94, heel ? 0.78 : 0.39, f * 1.8, f * 0.67, 3);
  rustle(2, 89, 15 + v * 3);
  noise(toe, 114, brush ? 0.73 : rand(0.19, 0.42), rand(720, 2300), 5500, 11);
  rustle(toe, 85, 14);
});
sound('skid', 2, 270, 0.16, () => {
  noise(0, 245, 0.58, 630, 3300, 36);
  rustle(0, 210, 91);
});
sound('punchAir', 3, 221, 0.435, () => {
  // A low rush under the fast, bright pass of the fist.
  noise(0, 204, 0.75, rand(240, 370), 1840, 65, 1.4);
  noise(20, 169, 0.39, 5300, 1250, 62);
  noise(12, 208, 0.68, 540, 105, 68, 1.7);
  noise(49, 128, 0.47, 3000, 640, 29, 1.2);
});
sound('kickAir', 3, 177, 0.28, () => {
  noise(0, 177, 0.92, rand(1100, 1590), 112, 33, 1.9);
  noise(3, 153, 0.33, 3800, 520, 20);
  tone(5, 153, 0.29, 370, 75, 35);
});

// A contact has two voices: the strike and the material that gives way.
sound('punch', 3, 185, 0.44, () => {
  thump(0, rand(129, 161));
  noise(0, 54, 1.05, 4800, 1300);
  noise(13, 82, 0.7, 1950, 720, 1, 1.8);
  tone(6, 95, 0.56, 560, 162);
});
sound('kick', 3, 255, 0.49, () => {
  thump(0, rand(80, 98));
  noise(2, 76, 0.69, 2400, 400);
  tone(12, 228, 0.71, 189, 57);
  noise(25, 197, 0.48, 480, 139, 5, 2);
});
async function recording(group: 'hit' | 'impact' | 'break', variant: number) {
  const path = `public/assets/audio/snd_${group}${variant}.wav`;
  const pcm = await $`ffmpeg -v error -i ${path} -ar ${hz} -ac 1 -f f32le -`.arrayBuffer();
  return new Float32Array(pcm);
}

const hits = await Promise.all([1, 2, 3].map((i) => recording('hit', i)));

// Leave the Original's attack exposed. Each body answers it with a different
// pitch, texture and decay, audible even when the same hit take comes up.
function impacts(name: string, rate: number, ms: number, texture: () => void) {
  for (const wheel of [false, true]) {
    const group = wheel ? `wheel_${name}` : name;
    sound(group, hits.length, ms, 0.79, (v) => {
      texture();
      if (wheel) {
        // The spinning wheel bites several times, then rings out as it passes.
        ring(3, 1130 * rate, 0.92);
        for (let t = 0; t < 142; t += 6 + t * 0.048) {
          const strength = 1 - t / 176;
          noise(t, 22, 0.86 * strength, 5300, 1280, 0.6, 1.8);
          tone(t, 38, 0.58 * strength, 1730 * rate, 540 * rate);
        }
        noise(46, 209, 0.44, 4200, 330, 24, 2);
      }
      const hit = hits[v]!;
      const speed = rate * (wheel ? 1.14 : 1);
      // The third source is quieter. Match its body to the other two takes.
      const level = v === 2 ? 1.35 : 0.86;
      for (let i = 0; i < mix.length; i++) {
        const pos = i * speed;
        const j = Math.floor(pos);
        if (j + 1 >= hit.length) break;
        mix[i]! += level * (hit[j]! + (hit[j + 1]! - hit[j]!) * (pos - j));
      }
    });
  }
}

impacts('bean', 1.09, 390, () => {
  noise(12, 184, 0.49, 1800, 350, 8);
  droplets(28, 132, 20, 530);
  droplets(158, 125, 9, 1040);
});
impacts('oct', 0.935, 430, () => {
  tone(18, 153, 0.56, 120, rand(520, 730), 19);
  tone(86, 245, 0.48, 679, 95, 7);
  noise(52, 200, 0.41, 470, 2400, 13, 3);
  droplets(152, 167, 10, 270);
});
impacts('warrior', 1.025, 635, () => {
  knock(2, rand(530, 720), 0.83);
  ring(11, 1240, 0.64);
  for (const t of [50, 79, 141, 222, 266, 371, 416, 512])
    knock(t + rand(-9, 9), rand(490, 1460), 0.79 - t / 793);
});
impacts('sheep', 0.89, 446, () => {
  noise(4, 260, 0.55, 770, 250, 12);
  tone(7, 204, 0.57, 961, rand(142, 213), 8);
  tone(136, 192, 0.38, 178, 440, 9);
  rustle(24, 189, 29);
});
sound('deflect', 2, 372, 0.35, () => {
  ring(0, rand(569, 721));
  ring(13, 905, 0.47);
  noise(7, 144, 0.29, 5440, 1500);
});

// Enemy motion stays behind the player's footsteps.
sound('scuttle', 3, 148, 0.073, () => {
  noise(0, 129, 0.52, 540, 2300, 5);
  droplets(13, 45, 3, 308);
});
sound('stride', 3, 175, 0.089, () => {
  knock(0, rand(280, 416));
  knock(rand(25, 55), rand(730, 1370), 0.59);
  rustle(0, 98, 15);
});
sound('emerge', 1, 598, 0.22, () => {
  noise(0, 440, 0.5, 121, 930, 115);
  droplets(0, 294, 19, 321);
  tone(166, 285, 0.48, 104, 575, 40);
  droplets(310, 194, 9, 630);
});
sound('bite', 2, 156, 0.25, () => {
  knock(0, rand(630, 770));
  knock(23, 1090, 0.79);
  droplets(5, 65, 6, 875);
});
sound('lash', 2, 228, 0.28, () => {
  noise(0, 155, 0.78, 5190, 575);
  tone(0, 106, 0.51, 1330, 230);
  droplets(15, 124, 11, 410);
});
sound('slash', 2, 298, 0.25, () => {
  noise(0, 213, 0.52, 7100, 547, 11, 1.9);
  ring(6, rand(1340, 1590), 0.65);
});
sound('hurt', 3, 314, 0.44, () => {
  thump(0, rand(95, 124));
  noise(4, 218, 0.39, 1160, 155, 11);
  for (const f of [332, 379]) tone(18, 268, 0.37, f, f * 0.32, 24);
});
sound('block', 2, 407, 0.32, () => {
  ring(0, 988);
  tone(0, 185, 0.46, 371, 1318, 19);
  tone(32, 331, 0.29, 1976);
});

// Wood, spinning metal and bouncing fleece.
// Keep the pitch and decay of each original wood recording. Trim the two
// long lead-ins so the loudest crack starts on the frame the crate breaks.
async function wood(group: 'impact' | 'break', variant: number, trim = 0) {
  const original = (await recording(group, variant)).subarray(samples(trim));
  const landing = group === 'impact';
  take(landing ? 'land' : 'break', Math.ceil((original.length * 1000) / hz), landing ? 0.66 : 0.77, () => {
    // Leave room for the new low end before the soft knee.
    for (let i = 0; i < original.length; i++) mix[i] = original[i]! * 0.38 * Math.min(1, i / samples(0.5));
    if (landing) {
      thump(1, 94, 0.038);
    } else {
      thump(0, 88, 0.14);
      noise(0, 82, 0.12, 4200, 790);
      knock(8, rand(218, 327), 0.085);
    }
  });
}

sound('drop', 1, 559, 0.075, () => {
  noise(0, 558, 0.5, 1510, 192, 336, 1.6);
});
for (let i = 1; i <= 5; i++) await wood('impact', i);
sound('roll', 2, 649, 0.31, () => {
  thump(0, 127);
  for (const t of [0, 154, 295, 426, 544]) {
    knock(t, rand(210, 390), 0.87 - t / 1050);
    noise(t, 132, 0.31, 1130, 217);
  }
});
for (const [i, trim] of [0, 345, 96, 0].entries()) await wood('break', i + 1, trim);
sound('debris', 2, 245, 0.11, () => {
  for (let i = 0; i < 8; i++) knock(rand(0, 163), rand(340, 930), rand(0.2, 0.54));
});
sound('wheelPop', 1, 420, 0.24, () => {
  ring(0, 760);
  tone(0, 330, 0.36, 277, 1480, 26);
});
sound('wheelBounce', 2, 261, 0.205, () => {
  thump(0, 126);
  ring(0, rand(649, 863));
});
sound('spin', 1, 947, 0.236, () => {
  ring(0, 536);
  noise(0, 935, 0.57, 1600, 331, 85, 2);
  let phase = 0;
  for (let i = 0; i < mix.length; i++) {
    const t = i / hz;
    phase += (tau * (109 + 190 * (1 - Math.exp(-30 * t)) - 143 * t)) / hz;
    const gain = Math.min(1, t * 28) * Math.exp(-3.8 * t) * (0.65 + 0.35 * Math.sin(68 * t));
    for (let h = 1; h <= 13; h++) mix[i]! += (gain * 0.34 * Math.sin(h * phase)) / Math.sqrt(h);
  }
});
sound('bounce', 3, 171, 0.19, () => {
  noise(0, 123, 0.5, 653, 149);
  tone(1, 151, 0.6, 236, rand(87, 141));
});
sound('launch', 2, 303, 0.26, () => {
  noise(0, 268, 0.57, 376, 1250, 15);
  tone(9, 265, 0.53, 126, 662, 28);
});
sound('ricochet', 2, 302, 0.29, () => {
  tone(0, 291, 0.36, 1650, 302, 9);
  tone(13, 266, 0.25, 2420, 453, 12);
  knock(0, 375);
});

// The UI has short wooden taps. Rewards add glassy overtones in the song's key.
function chime(at: number, f: number, level = 1) {
  tone(at, 382, level * 0.46, f, f, 4);
  tone(at, 191, level * 0.24, f * 2.003, f * 2, 2);
  tone(at, 116, level * 0.14, f * 3.01);
  noise(at, 53, level * 0.19, 3220, 1210);
}
function cue(name: string, peak: number, notes: number[], interval = 77) {
  sound(name, 1, (notes.length - 1) * interval + 365, peak, () => {
    knock(0, 382, 0.39);
    notes.forEach((f, i) => chime(i * interval, f));
  });
}
sound('reveal', 1, 395, 0.158, () => {
  tone(67, 196, 0.48, 346, 1460, 25);
  chime(124, 1976, 0.65);
});
cue('record', 0.221, [659, 988, 1318, 1568, 1976], 86);
cue('hp', 0.264, [659, 831, 988, 1318], 65);
sound('shield', 1, 710, 0.265, () => {
  noise(0, 618, 0.32, 213, 4200, 122);
  tone(0, 508, 0.31, 119, 659, 92);
  chime(93, 988);
  chime(187, 1976, 0.69);
  chime(291, 1318, 0.58);
});
cue('bonus', 0.265, [494, 988, 1175, 1480, 1976], 56);
cue('combo', 0.166, [988, 1318], 48);
cue('expire', 0.162, [988, 659, 330], 68);
cue('start', 0.233, [330, 494, 659], 62);
cue('pause', 0.188, [659, 494]);
cue('resume', 0.188, [494, 659]);
cue('save', 0.212, [659, 988, 1318]);
cue('lesson', 0.152, [988, 1175], 59);
cue('learned', 0.174, [988, 1480], 51);
sound('click', 1, 127, 0.2, () => {
  knock(0, 649);
  knock(32, 917, 0.46);
});
sound('back', 1, 162, 0.18, () => {
  knock(0, 489);
  knock(51, 301, 0.65);
});
sound('over', 1, 1335, 0.285, () => {
  noise(0, 981, 0.31, 1185, 73, 92);
  for (const [i, f] of [494, 392, 330, 165].entries()) {
    tone(i * 173, 743, 0.46, f, f * 0.965, 14);
    tone(i * 173, 505, 0.23, f * 2.01, f * 1.93, 8);
  }
});
sound('fall', 1, 438, 0.285, () => {
  thump(0, 85);
  rustle(0, 165, 47);
  thump(163, 125, 0.52);
  rustle(169, 137, 19);
});

const pcm = new Float32Array(samples(cursor));
let offset = 0;
for (const clip of clips) {
  pcm.set(clip, offset);
  offset += clip.length;
}
const file = 'public/assets/effects.mp3';
await $`ffmpeg -v error -y -f f32le -ar ${hz} -ac 1 -i pipe:0 -codec:a libmp3lame -q:a 3 -map_metadata -1 ${file} < ${pcm}`;
await Bun.write('src/game/effects.json', JSON.stringify(index) + '\n');
console.log(
  `${clips.length / 2} takes in ${Object.keys(index).length} groups, ${cursor / 1000}s, ${Bun.file(file).size} bytes`,
);
