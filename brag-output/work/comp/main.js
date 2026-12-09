// The video's timeline. Every frame is a pure function of its frame number: `render(frame)` sets
// the whole page from scratch and resolves when every image it needs is decoded.
import { BAR, BEAT, BONUS_OFF, BONUS_ON, FRAMES, T } from './clock.js';
import { CLIPS, CUT, FPS, NUMBERS, RIG, SWARM_STREAMS, WIDGET } from './config.js';

export { FPS, FRAMES };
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

// 4. The swarm: a spatial orchestration graph — prompt -> Claude orchestrators -> parallel Gemini
// builders -> GPT reviewers — with camera pull-back, live Bézier signal fibers, and column-synced
// role reveal on the metal drop (beat 8).
const SW_ICO = {
  claude:
    '<svg viewBox="0 0 20 20" fill="none"><path d="M10 1.8v16.4M1.8 10h16.4M4.2 4.2l11.6 11.6M15.8 4.2L4.2 15.8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>',
  gemini:
    '<svg class="ico" viewBox="0 0 20 20" fill="currentColor"><path d="M10 1.5c.8 4.9 3.6 7.7 8.5 8.5-4.9.8-7.7 3.6-8.5 8.5-.8-4.9-3.6-7.7-8.5-8.5 4.9-.8 7.7-3.6 8.5-8.5z"/></svg>',
  gpt:
    '<svg viewBox="0 0 20 20" fill="none"><polygon points="10,2 17,6 17,14 10,18 3,14 3,6" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="10" cy="10" r="2.6" fill="currentColor"/></svg>',
  check:
    '<svg viewBox="0 0 14 14" fill="none"><path d="M2.6 7.4l2.9 2.9 5.9-6.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function cubicPt(p0, p1, p2, p3, u) {
  const m = 1 - u;
  const a = m * m * m,
    b = 3 * m * m * u,
    c = 3 * m * u * u,
    d = u * u * u;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

function strokeSubCubic(ctx, p0, p1, p2, p3, u0, u1, steps = 26) {
  if (u1 <= u0 + 1e-4) return;
  ctx.beginPath();
  for (let s = 0; s <= steps; s++) {
    const u = u0 + ((u1 - u0) * s) / steps;
    const [x, y] = cubicPt(p0, p1, p2, p3, u);
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawPacket(ctx, x, y, rgb, alpha, radius = 14) {
  if (alpha <= 0.01) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.28, `rgba(${rgb},${alpha * 0.85})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawPort(ctx, x, y, rgb, alpha) {
  if (alpha <= 0.01) return;
  drawPacket(ctx, x, y, rgb, alpha * 0.65, 11);
  ctx.fillStyle = `rgba(${rgb},${0.35 + 0.65 * alpha})`;
  ctx.beginPath();
  ctx.arc(x, y, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255,255,255,${alpha * 0.85})`;
  ctx.beginPath();
  ctx.arc(x, y, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawSpineSegment(ctx, targetY, prog, boost, b, rowIdx) {
  if (prog <= 0.001) return;
  // Polyline with smooth corners: (72,78) -> (58,78) -> arc to (42,94) -> (42,targetY-16) -> arc to (58,targetY) -> (72,targetY)
  const pts = [];
  const pushArc = (cx, cy, r, a0, a1, n = 8) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  pts.push([72, 78]);
  pushArc(58, 94, 16, -Math.PI / 2, -Math.PI, 8);
  pushArc(58, targetY - 16, 16, Math.PI, Math.PI / 2, 8);
  pts.push([72, targetY]);

  const lens = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    lens.push(total);
  }
  const sampleAt = (u) => {
    const dist = clamp(u) * total;
    let i = 1;
    while (i < lens.length - 1 && lens[i] < dist) i++;
    const seg = lens[i] - lens[i - 1] || 1;
    const f = (dist - lens[i - 1]) / seg;
    return [lerp(pts[i - 1][0], pts[i][0], f), lerp(pts[i - 1][1], pts[i][1], f)];
  };
  const strokeSpan = (u0, u1) => {
    if (u1 <= u0 + 1e-4) return;
    ctx.beginPath();
    const steps = 36;
    for (let s = 0; s <= steps; s++) {
      const [x, y] = sampleAt(u0 + ((u1 - u0) * s) / steps);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  ctx.lineCap = 'round';
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = `rgba(240,138,93,${0.18 + 0.34 * boost})`;
  strokeSpan(0, prog);

  if (prog < 0.99) {
    const [hx, hy] = sampleAt(prog);
    drawPacket(ctx, hx, hy, '240,138,93', 0.95, 16);
  } else {
    // Traveling signal pulse from prompt into each Claude orchestrator
    const phase = (b * 0.42 - rowIdx * 0.19 + 4) % 1.45;
    if (phase >= 0 && phase <= 1) {
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = `rgba(240,138,93,${0.55 + 0.35 * boost})`;
      strokeSpan(Math.max(0, phase - 0.14), phase);
      const [px, py] = sampleAt(phase);
      drawPacket(ctx, px, py, '240,138,93', 0.72 + 0.25 * boost, 13);
    }
  }
}

const SW_BAND_TOP = 204,
  SW_BAND_STEP = 204;

scene(
  'swarm',
  T(CUT.swarm),
  T(CUT.ch2),
  (t, el) => {
    const a = T(CUT.swarm);
    const b = (t - a) / BEAT; // 0..14 beats

    // 1. Camera choreography: start close-up on the prompt capsule, pull back smoothly on launch,
    //    then gently recede slightly as the 3-line statement comes forward on beat 8.
    const pullBack = inout(clamp((b - 1.52) / 1.32));
    const recedeEnd = out3(clamp((b - 7.9) / 6.1));
    const endScale = 1 - recedeEnd * 0.022;
    const camScale = lerp(1.46, endScale, pullBack);
    // At pullBack = 0, prompt center (444, 78) sits dead-center at (960, 540).
    const txClose = 960 - 444 * 1.46;
    const tyClose = 540 - 78 * 1.46;
    const txEnd = 960 * (1 - endScale);
    const tyEnd = 540 * (1 - endScale);
    const camX = lerp(txClose, txEnd, pullBack);
    const camY = lerp(tyClose, tyEnd, pullBack);
    style($('#swarm-cam', el), { transform: `translate(${camX.toFixed(2)}px, ${camY.toFixed(2)}px) scale(${camScale.toFixed(4)})` });

    // Subtle parallax on the background dot grid
    style($('.sw-grid', el), { transform: `scale(${lerp(1.12, 1, pullBack).toFixed(4)})` });

    // 2. Prompt typing & launch pulse
    const promptEl = $('#sw-prompt', el);
    const pIn = out3(clamp(b / 0.35));
    style(promptEl, { opacity: pIn, transform: `translateY(${(1 - pIn) * 14}px)` });
    const promptText = 'build me a 3D stickman brawler';
    $('.p-txt', promptEl).textContent = typed(promptText, t, a + 0.08 * BEAT, 1.24 * BEAT);
    const launched = b >= 1.42;
    style($('.p-caret', promptEl), { opacity: launched ? 0 : Math.floor(b * 2.4) % 2 === 0 ? 1 : 0.15 });
    const sendBtn = $('.p-send', promptEl);
    sendBtn.classList.toggle('sent', launched);
    const ringK = clamp((b - 1.42) / 0.7);
    style($('.p-ring', promptEl), {
      opacity: launched ? (1 - ringK) * 0.85 : 0,
      transform: `scale(${lerp(1, 2.05, out3(ringK)).toFixed(3)})`,
    });

    // Legend & column headers fade in during pull-back
    const legK = out3(clamp((b - 2.0) / 0.6));
    style($('#sw-legend', el), { opacity: legK, transform: `translateY(${(1 - legK) * -10}px)` });
    const chAt = [1.85, 2.55, 4.75];
    ['#sw-ch1', '#sw-ch2', '#sw-ch3'].forEach((sel, idx) => {
      const k = out3(clamp((b - chAt[idx]) / 0.45));
      style($(sel, el), { opacity: k, transform: `translateY(${(1 - k) * 12}px)` });
    });

    // 3. Spotlight weights during beats 8..14 so each column lights up with its sentence
    const inPunch = out3(clamp((b - 7.85) / 0.5));
    const cSpot = out3(clamp((b - 7.95) / 0.35)) * (1 - 0.48 * out3(clamp((b - 9.4) / 0.35))) + 0.2 * out3(clamp((b - 12.1) / 0.7));
    const gSpot = out3(clamp((b - 9.45) / 0.35)) * (1 - 0.48 * out3(clamp((b - 10.9) / 0.35))) + 0.2 * out3(clamp((b - 12.1) / 0.7));
    const sSpot = out3(clamp((b - 10.95) / 0.35)) * (1 - 0.28 * out3(clamp((b - 12.1) / 0.7)));
    const colOpacity = (spot) => lerp(1, 0.34 + 0.66 * clamp(spot), inPunch);

    // 4. Canvas: atmospheric pools, Bézier fibers, port halos, traveling signal packets
    const cv = $('#swarm-bg', el);
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, 1920, 1080);

    // Ambient column color blooms
    const drawBloom = (cx, cy, rx, ry, rgb, alpha) => {
      if (alpha <= 0.004) return;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(${rgb},${alpha})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    const bloomC = out3(clamp((b - 1.5) / 1.0)) * (0.11 + 0.14 * cSpot);
    const bloomG = out3(clamp((b - 2.6) / 1.2)) * (0.11 + 0.14 * gSpot);
    const bloomS = out3(clamp((b - 4.8) / 1.2)) * (0.11 + 0.14 * sSpot);
    drawBloom(280, 590, 420, 480, '240,138,93', bloomC);
    drawBloom(946, 590, 520, 480, '106,168,255', bloomG);
    drawBloom(1620, 590, 420, 480, '70,199,154', bloomS);

    // Prompt left port glow once launched
    if (launched) drawPort(ctx, 72, 78, '240,138,93', out3(clamp((b - 1.42) / 0.3)));

    const orchNodes = $$('.sw-orch', el);
    const buildNodes = $$('.sw-build', el);
    const revNodes = $$('.sw-rev', el);

    SWARM_STREAMS.forEach((stream, row) => {
      const bandY = SW_BAND_TOP + row * SW_BAND_STEP;
      const cy = bandY + 88;

      // Spine wire from prompt into Claude orchestrator
      const spineProg = out3(clamp((b - (1.52 + row * 0.14)) / 0.55));
      drawSpineSegment(ctx, cy, spineProg, cSpot, b, row);

      // Column 1: Claude Orchestrator card
      const oAt = 1.72 + row * 0.19;
      const oK = clamp((b - oAt) / 0.42);
      const oEl = orchNodes[row];
      const oScale = lerp(0.92, 1, back(oK));
      style(oEl, {
        opacity: b < oAt ? 0 : clamp(oK * 2.8) * colOpacity(cSpot),
        transform: `translateX(${(1 - out3(oK)) * -24}px) scale(${oScale.toFixed(4)})`,
      });
      oEl.classList.toggle('lit', b >= oAt + 0.2);
      oEl.classList.toggle('spot', cSpot > 0.65);
      if (spineProg > 0.92) drawPort(ctx, 72, cy, '240,138,93', clamp((spineProg - 0.92) * 12) * colOpacity(cSpot));

      // Column 2: 3 parallel Gemini builders + Claude->Gemini fibers
      const rAt = 4.58 + row * 0.24;
      stream.builds.forEach((_, j) => {
        const idx = row * 3 + j;
        const by = bandY + j * 62 + 26;
        const wireAt = 2.28 + row * 0.24 + j * 0.13;
        const wireProg = out3(clamp((b - wireAt) / 0.52));

        const p0 = [482, cy];
        const p1 = [558, cy];
        const p2 = [550, by];
        const p3 = [626, by];

        if (wireProg > 0.001) {
          const fiberBoost = Math.max(cSpot, gSpot);
          const grad = ctx.createLinearGradient(482, cy, 626, by);
          grad.addColorStop(0, `rgba(240,138,93,${(0.24 + 0.42 * fiberBoost) * lerp(1, 0.45 + 0.55 * fiberBoost, inPunch)})`);
          grad.addColorStop(1, `rgba(106,168,255,${(0.28 + 0.48 * fiberBoost) * lerp(1, 0.45 + 0.55 * fiberBoost, inPunch)})`);
          ctx.lineCap = 'round';
          ctx.lineWidth = 1.65;
          ctx.strokeStyle = grad;
          strokeSubCubic(ctx, p0, p1, p2, p3, 0, wireProg);

          if (wireProg < 0.98) {
            const [hx, hy] = cubicPt(p0, p1, p2, p3, wireProg);
            drawPacket(ctx, hx, hy, '106,168,255', 0.92, 14);
          } else {
            // Traveling signal packet from Claude -> Gemini
            const u = (b * 0.58 - row * 0.23 - j * 0.31 + 8) % 1.35;
            if (u >= 0 && u <= 1) {
              ctx.lineWidth = 2.4;
              ctx.strokeStyle = `rgba(130,188,255,${0.55 + 0.35 * fiberBoost})`;
              strokeSubCubic(ctx, p0, p1, p2, p3, Math.max(0, u - 0.22), u, 14);
              const [px, py] = cubicPt(p0, p1, p2, p3, u);
              drawPacket(ctx, px, py, '106,168,255', (0.7 + 0.28 * fiberBoost) * lerp(1, 0.5 + 0.5 * fiberBoost, inPunch), 11);
            }
          }
          drawPort(ctx, 482, cy, '240,138,93', clamp(wireProg * 3) * colOpacity(cSpot));
          if (wireProg > 0.85) drawPort(ctx, 626, by, '106,168,255', clamp((wireProg - 0.85) * 6.5) * colOpacity(gSpot));
        }

        // Builder bar animation & progress sweep
        const bAt = wireAt + 0.34;
        const bK = clamp((b - bAt) / 0.38);
        const dur = 1.55 + ((idx * 37) % 5) * 0.22;
        const prog = out3(clamp((b - (bAt + 0.12)) / dur));
        const doneAt = bAt + 0.12 + dur;
        const done = b >= doneAt;

        const bEl = buildNodes[idx];
        style(bEl, {
          opacity: b < bAt ? 0 : clamp(bK * 3) * colOpacity(gSpot),
          transform: `translateX(${(1 - out3(bK)) * -18}px) scale(${lerp(0.95, 1, back(bK)).toFixed(4)})`,
        });
        bEl.classList.toggle('done', done);
        bEl.classList.toggle('lit', !done && b >= bAt + 0.1);
        bEl.classList.toggle('spot', gSpot > 0.65);
        $('.bar i', bEl).style.width = `${(prog * 100).toFixed(1)}%`;

        // Gemini -> GPT converging fibers (timed so every pulse lands on an active GPT card)
        const rwAt = Math.max(rAt - 0.32, doneAt - 0.35);
        const rwProg = out3(clamp((b - rwAt) / 0.5));
        const q0 = [1266, by];
        const q1 = [1342, by];
        const q2 = [1334, cy];
        const q3 = [1410, cy];

        if (rwProg > 0.001) {
          const rBoost = Math.max(gSpot, sSpot);
          const grad = ctx.createLinearGradient(1266, by, 1410, cy);
          grad.addColorStop(0, `rgba(106,168,255,${(0.24 + 0.42 * rBoost) * lerp(1, 0.45 + 0.55 * rBoost, inPunch)})`);
          grad.addColorStop(1, `rgba(70,199,154,${(0.30 + 0.48 * rBoost) * lerp(1, 0.45 + 0.55 * rBoost, inPunch)})`);
          ctx.lineCap = 'round';
          ctx.lineWidth = 1.65;
          ctx.strokeStyle = grad;
          strokeSubCubic(ctx, q0, q1, q2, q3, 0, rwProg);

          if (rwProg < 0.98) {
            const [hx, hy] = cubicPt(q0, q1, q2, q3, rwProg);
            drawPacket(ctx, hx, hy, '70,199,154', 0.92, 14);
          } else {
            const u = (b * 0.54 - row * 0.19 - j * 0.27 + 9) % 1.4;
            if (u >= 0 && u <= 1) {
              ctx.lineWidth = 2.4;
              ctx.strokeStyle = `rgba(98,224,178,${0.55 + 0.35 * rBoost})`;
              strokeSubCubic(ctx, q0, q1, q2, q3, Math.max(0, u - 0.22), u, 14);
              const [px, py] = cubicPt(q0, q1, q2, q3, u);
              drawPacket(ctx, px, py, '70,199,154', (0.7 + 0.28 * rBoost) * lerp(1, 0.5 + 0.5 * rBoost, inPunch), 11);
            }
          }
          drawPort(ctx, 1266, by, '106,168,255', clamp(rwProg * 3) * colOpacity(gSpot));
          if (rwProg > 0.85) drawPort(ctx, 1410, cy, '70,199,154', clamp((rwProg - 0.85) * 6.5) * colOpacity(sSpot));
        }
      });

      // Column 3: GPT Reviewer card + sequential round badges + PASS stamp
      const rK = clamp((b - rAt) / 0.42);
      const rEl = revNodes[row];
      style(rEl, {
        opacity: b < rAt ? 0 : clamp(rK * 2.8) * colOpacity(sSpot),
        transform: `translateX(${(1 - out3(rK)) * 20}px) scale(${lerp(0.92, 1, back(rK)).toFixed(4)})`,
      });
      const rds = $$('.rd', rEl);
      rds.forEach((rd, ri) => rd.classList.toggle('on', b >= rAt + 0.42 + ri * 0.32));
      const passAt = rAt + 0.45 + rds.length * 0.32;
      const passK = clamp((b - passAt) / 0.28);
      const passEl = $('.pass', rEl);
      style(passEl, {
        opacity: b < passAt ? 0 : clamp(passK * 3),
        transform: `scale(${lerp(0.7, 1, back(passK)).toFixed(3)})`,
      });
      rEl.classList.toggle('lit', b >= passAt);
      rEl.classList.toggle('spot', sSpot > 0.65);
    });

    // 5. Beat 8..14: Editorial vignette scrim + bold 3-line Fredoka statement
    style($('#sw-scrim', el), { opacity: inPunch });
    const roles = a + 8 * BEAT;
    $$('#roles .r', el).forEach((x, i) => {
      const at = roles + i * 1.5 * BEAT;
      const k = ramp(t, at, 0.26);
      const s = lerp(1.14, 1, back(k));
      const dy = (1 - out3(k)) * 28;
      style(x, { opacity: t < at ? 0 : clamp(k * 3.5), transform: `translateY(${dy.toFixed(1)}px) scale(${s.toFixed(4)})` });
    });
  },
  (el) => {
    const host = $('#sw-nodes', el);
    SWARM_STREAMS.forEach((stream, row) => {
      const bandY = SW_BAND_TOP + row * SW_BAND_STEP;
      // Claude orchestrator card
      const o = document.createElement('div');
      o.className = 'sw-node sw-orch';
      o.style.cssText = `left:72px; top:${bandY + 22}px`;
      o.innerHTML =
        `<div class="top">${SW_ICO.claude}<span class="mod">Claude ${stream.orch.model}</span><span class="cnt">${stream.builds.length} workers</span></div>` +
        `<div class="ttl"></div>` +
        `<div class="foot"><span class="pulse-dot"></span><span>orchestrating stream 0${row + 1}</span></div>`;
      $('.ttl', o).textContent = stream.orch.title;
      host.append(o);

      // 3 parallel Gemini builder bars
      stream.builds.forEach((item, j) => {
        const b = document.createElement('div');
        b.className = 'sw-node sw-build';
        b.style.cssText = `left:626px; top:${bandY + j * 62}px`;
        b.innerHTML =
          `${SW_ICO.gemini}<span class="ttl"></span><span class="steps">${item.steps} turns</span>` +
          `<span class="st"><span class="spin"></span>${SW_ICO.check}</span><span class="bar"><i></i></span>`;
        $('.ttl', b).textContent = item.title;
        host.append(b);
      });

      // GPT reviewer card
      const r = document.createElement('div');
      r.className = 'sw-node sw-rev';
      r.style.cssText = `left:1410px; top:${bandY + 22}px`;
      const rdHtml = stream.review.rounds.map((x) => `<span class="rd">${x}</span>`).join('');
      r.innerHTML =
        `<div class="top">${SW_ICO.gpt}<span class="mod">GPT-6.2 Sol</span><span class="pass">✓ PASS</span></div>` +
        `<div class="ttl"></div>` +
        `<div class="rounds">${rdHtml}</div>`;
      $('.ttl', r).textContent = stream.review.title;
      host.append(r);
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
    // the state the game's music is in: the bonus power-up puts the song into overdrive
    const over = t >= BONUS_ON && t < BONUS_OFF;
    const st = $('.st', box);
    st.textContent = over ? 'bonus: overdrive, a semitone up' : 'full mix';
    st.classList.toggle('over', over);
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
  // the music feature's take goes on behind the numbers, still in the bonus state
  gp($('.gp', el), tickOf(CLIPS.music, t, T(CUT.musicGame)), CLIPS.music.dir);
  $$('#nums .stat', el).forEach((x, i) => pop(x, t, T(CUT.numbers + i), 0.22, 1.4));
});

// 20. Outro.
scene('outro', T(CUT.outro), T(CUT.end) + 1, (t, el) => {
  const a = T(CUT.outro);
  style($('.art', el), { transform: `scale(${lerp(1.07, 1.0, out3(ramp(t, a, 5)))})` });
  const logo = $('.logo', el);
  const k = ramp(t, a, 0.3);
  style(logo, { opacity: clamp(k * 4), transform: `scale(${lerp(1.4, 0.78, back(k))})` });
  rise($('.cta .line', el), t, T(CUT.outro + 2), 0.3);
  pop($('.cta .url', el), t, T(CUT.outro + 3), 0.24, 1.2);
  rise($('.tools', el), t, T(CUT.outro + 4), 0.35, 16);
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
  pending = [];
  const posterEl = $('#poster');
  const isPoster = frame === 'poster';
  if (posterEl) {
    posterEl.style.display = isPoster ? 'block' : 'none';
    if (isPoster) src($('.gp', posterEl), '/gameplay/poster/t_003628.jpg');
  }
  const t = isPoster ? -1 : frame / FPS + 1e-6;
  for (const s of scenes) {
    const on = !isPoster && t >= s.a && t < s.b;
    s.el.style.display = on ? 'block' : 'none';
    if (on) s.draw(t, s.el);
  }
  await Promise.all(pending);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}
window.render = render;
window.FRAMES = FRAMES;
const q = new URLSearchParams(location.search);
if (q.has('f')) render(q.get('f') === 'poster' ? 'poster' : Number(q.get('f')));
