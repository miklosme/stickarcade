// The video's timeline. Every frame is a pure function of its frame number: `render(frame)` sets
// the whole page from scratch and resolves when every image it needs is decoded.
import { BEATS, BPM, CLIPS, CUT, FPS, NUMBERS, RIG, TILES, WIDGET } from './config.js';

export { FPS };
export const BEAT = 60 / BPM,
  BAR = 4 * BEAT,
  FRAMES = Math.round(BEATS * BEAT * FPS); // 2647

/** Seconds at a beat counted from the start (config.js: CUT). */
const T = (beat) => beat * BEAT;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ramp = (t, at, dur) => clamp((t - at) / dur);
const out3 = (x) => 1 - (1 - x) ** 3;
const out5 = (x) => 1 - (1 - x) ** 5;
const inout = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const back = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const pad = (n, w) => String(n).padStart(w, '0');

// --- images: set a source and remember to wait for it ---------------------------------------------
let pending = [];
function src(img, url) {
  if (!img) return;
  if (img.dataset.url !== url) {
    img.dataset.url = url;
    img.src = url;
  }
  if (!img.complete || img.naturalWidth === 0)
    pending.push(
      new Promise((done) => {
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      }),
    );
  pending.push(img.decode().catch(() => {}));
}
/** A gameplay frame: the recorded run at a game tick (30 ticks a second, one per video frame). */
const gp = (img, tick, dir = 'run') => src(img, `/gameplay/${dir}/t_${pad(Math.max(0, Math.round(tick)), 6)}.jpg`);
/** The tick of a clip at time t: the clip starts at `at` seconds. */
const tickOf = (clip, t, at) => clip.from + Math.max(0, Math.min(clip.len - 1, Math.floor((t - at) * FPS + 1e-6)));

function style(el, o) {
  if (!el) return;
  if (o.opacity !== undefined) el.style.opacity = o.opacity;
  if (o.transform !== undefined) el.style.transform = o.transform;
  if (o.display !== undefined) el.style.display = o.display;
  if (o.clip !== undefined) el.style.clipPath = o.clip;
}
/** Fade and rise in from `at` over `dur`; gone before. */
function rise(el, t, at, dur = 0.28, dy = 28) {
  const k = out3(ramp(t, at, dur));
  style(el, { opacity: t < at ? 0 : k, transform: `translateY(${(1 - k) * dy}px)` });
}
/** Pop in with a small overshoot. */
function pop(el, t, at, dur = 0.22, from = 1.35) {
  const k = ramp(t, at, dur);
  const s = lerp(from, 1, back(k));
  style(el, { opacity: t < at ? 0 : clamp(k * 3), transform: `scale(${s})` });
}
const typed = (text, t, at, dur) => text.slice(0, Math.round(text.length * ramp(t, at, dur)));

// --- scenes -------------------------------------------------------------------------------------
const scenes = [];
const scene = (id, a, b, draw, setup) => {
  const el = document.getElementById(id);
  setup?.(el);
  scenes.push({ id, a, b, el, draw });
};

// 1. Hook: gameplay, and the line the post leads with.
scene('hook', T(CUT.hook), T(CUT.revealA), (t, el) => {
  gp($('.gp', el), tickOf(CLIPS.hook, t, T(CUT.hook)), CLIPS.hook.dir);
  const w = $$('.w', el);
  const at = [T(0), T(1), T(2), T(2.5)];
  w.forEach((x, i) => {
    const k = ramp(t, at[i] + 0.02, 0.2);
    const s = lerp(1.25, 1, back(k));
    const rot = i === 1 ? -2.5 : 0;
    style(x, { opacity: t < at[i] ? 0 : clamp(k * 3), transform: `scale(${s}) rotate(${rot}deg)` });
  });
});

// 2. The game: the logo lands on the downbeat, then three stretches of play, cut on the bar lines.
scene('reveal', T(CUT.revealA), T(CUT.ch1), (t, el) => {
  const a = T(CUT.revealA);
  const cuts = [
    [T(CUT.revealA), CLIPS.revealA],
    [T(CUT.revealB), CLIPS.revealB],
    [T(CUT.revealC), CLIPS.revealC],
  ];
  const cur = cuts.filter(([at]) => t >= at).pop();
  gp($('.gp', el), tickOf(cur[1], t, cur[0]));
  // the logo slams in, shrinks to the top and is gone by the first cut
  const logo = $('.logo', el);
  const k = ramp(t, a, 0.3);
  const leave = inout(ramp(t, a + 2 * BEAT - 0.15, 0.35));
  const s = lerp(lerp(1.7, 1.15, back(k)), 0.5, leave);
  const y = lerp(-40, -430, leave);
  const gone = ramp(t, T(CUT.revealB) - 0.3, 0.3);
  style(logo, { opacity: clamp(k * 4) * (1 - gone), transform: `translate(0px, ${y - gone * 60}px) scale(${s})` });
  style($('.flash', el), { opacity: 0.75 * (1 - ramp(t, a, 0.2)) });
});

// Chapter cards: an illustration with a slow push-in and a title that rises out of a mask.
function chapter(id, a, b) {
  scene(id, a, b, (t, el) => {
    const k = ramp(t, a, b - a);
    style($('.art', el), { transform: `scale(${lerp(1.03, 1.09, k)})` });
    const lines = $$('.title i', el);
    lines.forEach((x, i) => {
      const u = out5(ramp(t, a + 0.04 + i * 0.09, 0.42));
      style(x, { transform: `translateY(${(1 - u) * 105}%)` });
    });
    rise($('.num', el), t, a + 0.02, 0.25, 16);
    const sub = $('.sub', el);
    if (sub) rise(sub, t, a + BEAT, 0.3, 18);
  });
}
chapter('ch1', T(CUT.ch1), T(CUT.swarm));

// 4. The swarm: one prompt, one orchestrator, a wall of threads with their real titles.
const COLS = 4,
  TW = 432,
  TH = 92,
  GX = 24,
  GY = 18;
scene(
  'swarm',
  T(CUT.swarm),
  T(CUT.ch2),
  (t, el) => {
    const a = T(CUT.swarm);
    // the prompt types over the first two beats
    const text = 'build me a 3D stickman brawler';
    $('#prompt .txt').textContent = typed(text, t, a + 0.05, BEAT * 1.6);
    style($('#prompt .caret'), { opacity: Math.floor((t - a) / (BEAT / 2)) % 2 === 0 ? 1 : 0 });
    pop($('#orch'), t, a + 1.75 * BEAT, 0.24, 1.2);
    const first = a + 2.5 * BEAT,
      step = BEAT / 4;
    const tiles = $$('.tile', el);
    const wires = $$('#wires path', el);
    tiles.forEach((x, i) => {
      const at = first + i * step;
      const k = ramp(t, at, 0.2);
      style(x, { opacity: t < at ? 0 : clamp(k * 3), transform: `scale(${lerp(0.82, 1, back(k))})` });
      const done = t > at + 0.55 + (i % 5) * 0.12;
      x.classList.toggle('done', done);
      $('.s', x).textContent = done ? (x.dataset.review ? '✓ reviewed' : '✓ done') : '◌ working';
      const w = wires[i];
      if (w) {
        const wk = out3(ramp(t, first - 0.25, 0.3));
        w.style.strokeDashoffset = String(1 - wk);
        w.style.opacity = t < first - 0.25 ? 0 : 0.7;
      }
    });
    // after two bars the wall dims and the roles land, a beat and a half apart
    const roles = a + 8 * BEAT;
    const veil = out3(ramp(t, roles - 0.1, 0.3));
    $('#tiles').style.filter = veil > 0 ? `blur(${veil * 5}px)` : 'none';
    style($('.veil', el), { opacity: veil });
    $$('#roles .r', el).forEach((x, i) => pop(x, t, roles + i * 1.5 * BEAT, 0.22, 1.18));
  },
  (el) => {
    const host = $('#tiles', el),
      wires = $('#wires', el);
    const color = { c: 'var(--claude)', g: 'var(--gemini)', s: 'var(--gpt)' };
    const label = { c: 'Claude Opus 5.5', g: 'Gemini 4 Neon', s: 'GPT-6.2 Sol' };
    TILES.forEach(([m, title], i) => {
      const col = i % COLS,
        row = Math.floor(i / COLS);
      const x = col * (TW + GX),
        y = row * (TH + GY);
      const d = document.createElement('div');
      d.className = 'tile';
      d.style.cssText = `left:${x}px; top:${y}px; --c:${color[m]}`;
      if (/review|council/i.test(title)) d.dataset.review = '1';
      d.innerHTML = `<div class="m"><span>${label[m]}</span><span class="s"></span></div><div class="t"></div>`;
      $('.t', d).textContent = title;
      host.append(d);
      if (row > 0) return;
      // one wire from the orchestrator to the head of each column
      const tx = 60 + x + TW / 2,
        ty = 300 + y;
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', `M960 282 V291 H${tx} V${ty}`);
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', '#4a5263');
      p.setAttribute('stroke-width', '2');
      p.setAttribute('pathLength', '1');
      p.setAttribute('stroke-dasharray', '1');
      wires.append(p);
    });
  },
);

chapter('ch2', T(CUT.ch2), T(CUT.wall));

// 6. The concept art: twelve of the real renders, arriving on the 16ths.
scene(
  'wall',
  T(CUT.wall),
  T(CUT.stage),
  (t, el) => {
    const a = T(CUT.wall);
    $$('.card', el).forEach((x, i) => {
      const at = a + i * (BEAT / 4);
      const k = ramp(t, at, 0.24);
      style(x, { opacity: t < at ? 0 : clamp(k * 3), transform: `translateY(${(1 - out3(k)) * 30}px) scale(${lerp(0.86, 1, back(k))})` });
    });
    style($('#cards'), { transform: `scale(${lerp(1, 1.025, ramp(t, a, 8 * BEAT))})` });
    rise($('.band', el), t, a + BEAT * 1.5, 0.3);
  },
  (el) => {
    const host = $('#cards', el);
    for (let i = 0; i < 12; i++) {
      const d = document.createElement('div');
      d.className = 'card';
      d.style.cssText = `left:${(i % 4) * 452}px; top:${Math.floor(i / 4) * 263}px`;
      d.innerHTML = `<img src="/concepts/c${pad(i, 2)}.jpg">`;
      host.append(d);
    }
  },
);

// 7. The stage: the concept frame comes apart into the game's parallax layers, goes back together
// and is the game.
let stageLayout = null;
const PLANES = ['sky', 'cypresses', 'windmill', 'hedge', 'barn', 'trees', 'bushes', 'ground'];
scene('layers', T(CUT.stage), T(CUT.ch3), (t, el) => {
  const a = T(CUT.stage),
    game = T(CUT.stageGame);
  const apart = a + 1.5 * BEAT;
  const k = inout(ramp(t, apart, 1.25 * BEAT)) - inout(ramp(t, game - 1.4 * BEAT, 1.25 * BEAT));
  const inGame = t >= game;
  gp($('.gp', el), tickOf(CLIPS.stage, t, game), CLIPS.stage.dir);
  style($('.gp', el), { display: inGame ? 'block' : 'none' });
  style($('.frame', el), { display: t < apart + 0.25 ? 'block' : 'none', opacity: 1 - ramp(t, apart, 0.25) });
  style($('.dark', el), { display: inGame ? 'none' : 'block' });
  const group = $('#planes', el);
  style(group, {
    display: t >= apart && !inGame ? 'block' : 'none',
    transform: `translateX(${k * -150}px) scale(${lerp(1, 0.5, k)}) rotateY(${k * -52}deg) rotateX(${k * 6}deg)`,
  });
  $$('.plane', group).forEach((x, i) => {
    x.style.transform = `translateZ(${(i - 3.5) * 270 * k}px)`;
    x.style.outline = `${k > 0.02 ? 4 : 0}px solid rgba(255,255,255,${0.55 * k})`;
    x.style.background = i === 0 ? '' : `rgba(150,180,255,${0.075 * k})`;
    $('.tag', x).style.opacity = clamp(k * 2 - 0.8);
  });
  // the wheel turns, as it does in the game
  const wheel = $('.wheel', group);
  if (wheel) wheel.style.transform = `rotate(${-(20 + (t - a) * 24)}deg)`;
  pop($('.chip', el), t, a + 0.05, 0.2, 1.15);
  $('.chip', el).textContent = t < apart ? 'the concept frame' : inGame ? 'the game' : 'cut into 8 parallax layers';
  rise($('.feat .k', el), t, a + 0.05, 0.22, 14);
  rise($('.feat .line', el), t, a + 0.12, 0.28, 30);
  rise($('.feat .sub', el), t, a + BEAT, 0.28, 20);
});

chapter('ch3', T(CUT.ch3), T(CUT.blender));

// 9. Blender's own window. The same orbit in three shadings, wiped on the bar lines.
scene('blender', T(CUT.blender), T(CUT.lineup), (t, el) => {
  const a = T(CUT.blender);
  const f = Math.floor((t - a) * FPS + 1e-6) % 150;
  const modes = ['wire', 'solid', 'material'];
  const bar = Math.min(2, Math.floor((t - a) / BAR + 1e-6));
  const A = $('.window .a', el),
    Bi = $('.window .b', el);
  const url = (m) => `/blender/ui/skeleton/${m}/f_${pad(f, 3)}.png`;
  src(A, url(modes[bar]));
  // the next shading wipes in from the left over the last 0.3 s of the bar
  const w = bar < 2 ? inout(ramp(t, a + (bar + 1) * BAR - 0.3, 0.3)) : 0;
  if (w > 0) {
    src(Bi, url(modes[bar + 1]));
    style(Bi, { display: 'block', clip: `inset(0 ${(1 - w) * 100}% 0 0)` });
  } else style(Bi, { display: 'none' });
  const shown = w > 0.5 ? bar + 1 : bar;
  $$('.modes span', el).forEach((x, i) => x.classList.toggle('on', i === shown));
  const win = $('.window', el);
  const k = out3(ramp(t, a, 0.35));
  style(win, { opacity: clamp(k * 2), transform: `translateY(${(1 - k) * 40}px) scale(${lerp(0.96, 1, k)})` });
  // the MCP call types line by line on the beat
  const lines = [
    "skull = obj_from_bm('skull', bm, mat=bone)",
    "uv_fit(shield, axis='Y')",
    "material('metal', rough=0.25, metal=1.0)",
    "✓ export_glb('skeleton-body.glb')",
  ];
  rise($('#mcp', el), t, a + BEAT, 0.25, 24);
  $$('#mcp .ln', el).forEach((x, i) => {
    x.textContent = typed(lines[i], t, a + BEAT * (2 + i * 1.5), BEAT * 1.1) || ' ';
  });
  rise($('.band', el), t, a + 0.15, 0.3);
});

// 10. The line-up: all ten models, turning.
const MODELS = [
  ['stickman', 'Stickman'],
  ['skeleton', 'Skeleton'],
  ['octopus', 'Octopus'],
  ['sheep', 'Sheep'],
  ['bean', 'Bean'],
  ['crate', 'Crate'],
  ['powerup-hp', 'Health'],
  ['powerup-shield', 'Shield'],
  ['powerup-bonus', 'Bonus'],
  ['powerup-wheel', 'Saw wheel'],
];
scene(
  'lineup',
  T(CUT.lineup),
  T(CUT.ch4),
  (t, el) => {
    const a = T(CUT.lineup);
    const f = Math.floor((t - a) * FPS + 1e-6);
    $$('.cell', el).forEach((x, i) => {
      src($('img', x), `/blender/turntable/${MODELS[i][0]}/f_${pad((f + i * 9) % 90, 3)}.png`);
      const at = a + i * (BEAT / 4);
      const k = ramp(t, at, 0.24);
      style(x, { opacity: t < at ? 0 : clamp(k * 3), transform: `translateY(${(1 - out3(k)) * 40}px) scale(${lerp(0.8, 1, back(k))})` });
    });
    rise($('.band', el), t, a + BEAT * 1.5, 0.3);
  },
  (el) => {
    const g = $('#grid', el);
    MODELS.forEach(([, name], i) => {
      const d = document.createElement('div');
      d.className = 'cell';
      d.style.cssText = `left:${(i % 5) * 340}px; top:${Math.floor(i / 5) * 380}px`;
      d.innerHTML = `<div class="floor"></div><img><div class="n"></div>`;
      $('.n', d).textContent = name;
      g.append(d);
    });
  },
);

chapter('ch4', T(CUT.ch4), T(CUT.rig));

// 12. 2D sprite, rig pose, 3D pose: the same frame number in all three, stepping on the 16ths.
// One bar of the stickman's kick, one of the Skeleton's attack, then the real rig review page.
scene('rig', T(CUT.rig), T(CUT.ch5), (t, el) => {
  const a = T(CUT.rig),
    rv = T(CUT.review);
  const tri = t < rv;
  style($('#tri'), { display: tri ? 'block' : 'none' });
  style($('#review'), { display: tri ? 'none' : 'block' });
  if (tri) {
    const second = t >= a + BAR;
    const which = RIG[second ? 1 : 0];
    const i = Math.floor((t - (second ? a + BAR : a)) / (BEAT / 4) + 1e-6) % which.frames;
    const u = (kind) => `/rig/layers/${which.sprite}/${kind}_${pad(i, 2)}.png`;
    src($('.s', el), u('sprite'));
    src($('.r', el), u('rig'));
    src($('.m', el), u('model'));
    $('.fr', el).textContent = `${i + 1}/${which.frames}`;
    $$('.pane', el).forEach((x, n) => pop(x, t, a + n * (BEAT / 2), 0.22, 1.12));
    $$('.arrow', el).forEach((x, n) => rise(x, t, a + (n + 0.7) * (BEAT / 2), 0.2, 0));
  } else {
    // the real rig review page, stepping through the same kick on the 8ths
    const i = Math.floor((t - rv) / (BEAT / 2) + 1e-6) % 8;
    src($('.rv', el), `/rig/review/stickman-kick/f_${pad(i, 3)}.png`);
    const k = out3(ramp(t, rv, 0.3));
    style($('#review'), { opacity: clamp(k * 3), transform: `scale(${lerp(0.95, 1, k)})` });
  }
  rise($('.band', el), t, a + BEAT * 1.5, 0.3);
});

chapter('ch5', T(CUT.ch5), T(CUT.t3));

// 14. T3 Code: the agent's HTML preview, live inside the thread. It is the repo's real animation
// preview: a cursor turns the model, plays the run, puts the 2D sprite beside it, plays the attack.
let cursorTrack = null;
scene('t3', T(CUT.t3), T(CUT.previews), (t, el) => {
  const a = T(CUT.t3);
  $('#m1').textContent = typed('show me the skeleton', t, a - 0.3, 0.6) || ' ';
  rise($('#m1'), t, a, 0.2, 14);
  rise($('#w1'), t, a + BEAT, 0.18, 10);
  rise($('#w2'), t, a + 1.75 * BEAT, 0.18, 10);
  const fa = a + 2.5 * BEAT; // the frame opens
  const k = out3(ramp(t, fa, 0.3));
  const frame = $('#frame');
  style(frame, { opacity: t < fa ? 0 : clamp(k * 2), transform: `scale(${lerp(0.94, 1, k)})` });
  frame.style.height = `${Math.round((900 * WIDGET.height) / WIDGET.width)}px`;
  const f = clamp(Math.floor((t - fa) * FPS), 0, WIDGET.frames - 1);
  src($('.wa', el), `/widgets/${WIDGET.dir}/f_${pad(f, 4)}.png`);
  // the cursor, from the recorded track (CSS px of the 728-wide page)
  const cur = $('#cursor');
  const c = cursorTrack?.[f];
  if (c && t >= fa) {
    const s = 900 / 728;
    style(cur, { display: 'block', transform: `translate(${c.x * s - 5}px, ${c.y * s - 3}px) scale(${c.down ? 0.86 : 1})` });
  } else style(cur, { display: 'none' });
  // the thread follows its last message, as a chat does
  const room = $('#chat').clientHeight - 24;
  const s1 = Math.max(0, frame.offsetTop + frame.offsetHeight + 24 - room);
  style($('#chatcol'), { transform: `translateY(${-s1 * inout(ramp(t, fa - 0.05, 0.4))}px)` });
  const win = $('#app');
  const wk = out3(ramp(t, a, 0.3));
  style(win, { opacity: clamp(wk * 2), transform: `translateY(${(1 - wk) * 30}px)` });
  rise($('.tagline', el), t, a + 2 * BEAT, 0.3);
});

// 15. Everything else that was previewed the same way, one card a beat.
scene('previews', T(CUT.previews), T(CUT.light), (t, el) => {
  const a = T(CUT.previews);
  $$('.pv', el).forEach((x, i) => {
    const at = a + i * BEAT;
    const k = ramp(t, at, 0.24);
    style(x, { opacity: t < at ? 0 : clamp(k * 3), transform: `translateY(${(1 - out3(k)) * 36}px) scale(${lerp(0.84, 1, back(k))})` });
  });
});

// 16-18. Features, over gameplay. An illustration can open one; the clip then starts at `clipAt`.
function feature(id, a, b, clip, extra, clipAt = a) {
  scene(id, a, b, (t, el) => {
    const tick = tickOf(clip, t, clipAt);
    gp($('.gp', el), tick, clip.dir);
    const ins = $('.ins', el);
    if (ins) style(ins, { display: t < clipAt ? 'block' : 'none', transform: `scale(${lerp(1.03, 1.09, ramp(t, a, clipAt - a))})` });
    rise($('.feat .k', el), t, a + 0.05, 0.22, 14);
    rise($('.feat .line', el), t, a + 0.12, 0.28, 30);
    rise($('.feat .sub', el), t, a + BEAT, 0.28, 20);
    extra?.(t, el, tick);
  });
}
feature('f1', T(CUT.light), T(CUT.face), CLIPS.light);
feature('f2', T(CUT.face), T(CUT.music), CLIPS.face, (t, el, tick) => {
  // a loupe on the stickman's head, from a frame recorded at twice the size
  const lo = $('.loupe', el),
    img = $('.gpz', el);
  gp(img, tick, CLIPS.face.zoomDir ?? CLIPS.face.dir);
  const head = CLIPS.face.head?.[tick - CLIPS.face.from] ?? CLIPS.face.headAt ?? [960, 500];
  const Z = 3.2;
  img.style.transform = `translate(${260 - head[0] * Z}px, ${260 - head[1] * Z}px) scale(${Z})`;
  const at = T(CUT.face) + BEAT;
  const k = ramp(t, at, 0.25);
  lo.style.left = '1290px';
  lo.style.top = '110px';
  style(lo, { opacity: t < at ? 0 : clamp(k * 3), transform: `scale(${lerp(0.6, 1, back(k))})` });
});
let meters = null;
feature(
  'f3',
  T(CUT.music),
  T(CUT.numbers),
  CLIPS.music,
  (t, el) => {
    const box = $('#meters');
    rise(box, t, T(CUT.musicGame) + 0.05, 0.25, 24);
    const f = Math.round(t * FPS);
    $$('.meter', box).forEach((m) => {
      let v = meters?.[m.dataset.stem]?.[f] ?? 0;
      if (m.dataset.stem === 'drums') {
        // the bonus state swaps the drum stem, as it does in the game
        const bonus = meters?.['drums-bonus']?.[f] ?? 0;
        $('span', m).textContent = bonus > v ? 'Drums · bonus' : 'Drums';
        $('span', m).style.color = bonus > v ? '#ff6b6b' : '';
        v = Math.max(v, bonus);
      }
      $('b', m).style.width = `${clamp(v) * 100}%`;
    });
  },
  T(CUT.musicGame),
);

// 19. The numbers, one per beat.
scene('numbers', T(CUT.numbers), T(CUT.outro), (t, el) => {
  const a = T(CUT.numbers);
  gp($('.gp', el), tickOf(CLIPS.numbers, t, a), CLIPS.numbers.dir);
  $$('#nums .stat', el).forEach((x, i) => pop(x, t, a + i * BEAT, 0.22, 1.4));
});

// 20. Outro.
scene('outro', T(CUT.outro), T(CUT.end) + 1, (t, el) => {
  const a = T(CUT.outro);
  style($('.art', el), { transform: `scale(${lerp(1.07, 1.0, out3(ramp(t, a, 5)))})` });
  const logo = $('.logo', el);
  const k = ramp(t, a, 0.3);
  style(logo, { opacity: clamp(k * 4), transform: `scale(${lerp(1.4, 0.78, back(k))})` });
  rise($('.cta .line', el), t, a + 2 * BEAT, 0.3);
  pop($('.cta .url', el), t, a + 3 * BEAT, 0.24, 1.2);
  rise($('.tools', el), t, a + 4 * BEAT, 0.35, 16);
});

// --- the frame ------------------------------------------------------------------------------------
let loaded = null;
async function load() {
  await document.fonts.load('700 100px Fredoka');
  await document.fonts.ready;
  const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  meters = await get('/audio/meters.json');
  cursorTrack = await get(`/widgets/${WIDGET.dir}/cursor.json`);
  CLIPS.face.head = await get(`/gameplay/${CLIPS.face.dir}/head.json`);
  for (const n of $$('[data-num]')) n.textContent = String(NUMBERS[n.dataset.num]);
  // the Stage's layers, each on its own pane, where the game's layout code puts them
  stageLayout = await get('/comp/stage-layout.json');
  const G = 1920 / 853;
  const planes = $('#planes');
  for (const name of PLANES) {
    const d = document.createElement('div');
    d.className = 'plane';
    for (const l of stageLayout.layers.filter((x) => x.plane === name)) {
      const img = document.createElement('img');
      img.src = `/repo/public/${l.file}`;
      img.style.cssText = `left:${l.left * G}px; top:${l.top * G}px; width:${l.w * G}px; height:${l.h * G}px; transform-origin:${l.px * G}px ${l.py * G}px`;
      if (l.name === 'wheel') img.className = 'wheel';
      d.append(img);
      pending.push(img.decode().catch(() => {}));
    }
    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.textContent = name;
    d.append(tag);
    planes.append(d);
  }
  await Promise.all(pending);
  const box = $('#meters');
  for (const [id, name] of [['drums', 'Drums'], ['bass', 'Bass'], ['guitars', 'Guitars'], ['synths', 'Synths'], ['lead', 'Lead']]) {
    const m = document.createElement('div');
    m.className = 'meter';
    m.dataset.stem = id;
    m.innerHTML = `<span>${name}</span><i><b></b></i>`;
    box.append(m);
  }
}
export async function render(frame) {
  loaded ??= load();
  await loaded;
  const t = frame / FPS + 1e-6;
  pending = [];
  for (const s of scenes) {
    const on = t >= s.a && t < s.b;
    s.el.style.display = on ? 'block' : 'none';
    if (on) s.draw(t, s.el);
  }
  await Promise.all(pending);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}
window.render = render;
window.FRAMES = FRAMES;
const q = new URLSearchParams(location.search);
if (q.has('f')) render(Number(q.get('f')));
