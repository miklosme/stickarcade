// Measure the game as players get it: the production build, played by a bot in a headless Chrome,
// under several devices. Prints a table and writes every frame to JSON. PERFORMANCE.md explains
// the profiles, the metrics and how to read them.
//
//   bun run perf:run [--seconds N] [--seed N] [--out DIR] [--no-build] [--realtime] [--profile] [--passes] [profile ...]
//   bun run perf:run --cdp http://127.0.0.1:9222 --port 4173 [--seconds N]   (a real phone)
//
// Options:
//   --seconds N   the longest play phase, in seconds of game time (default 60); a fixed-step run
//                 ends earlier, 5 s of game time after the picture stops changing
//   --seed N      the seed of the engine's random numbers (default 12345): another seed brings
//                 other enemies
//   --realtime    play in real time, as a player's browser does, with the bot's keys sent from
//                 outside. No two such runs play the same fight. The default is a fixed step: the
//                 same fight on every run, every profile of one size and every machine
//   --passes      time each render target the frame draws into, not the frame as one (GPU only)
//   --profile     record a CPU profile of the play phase, on an unminified build
//   --cdp URL     do not start Chrome: open a tab in the browser whose DevTools endpoint is URL, and
//                 measure it as it is (profile "device", no emulation). PERFORMANCE.md has the
//                 adb steps for an Android phone; --port fixes the port the build is served on
//
// Profiles (default: all; see PROFILES):
//   desktop       GPU, 1280x720 at 1x
//   phone         GPU, 844x390 landscape at 3x (the game caps the canvas at 2x), touch device
//   phone-night   standalone fixed-step phone pass with Night + Aurora, then a Thumbstick drag
//   phone-cpu4x   phone, with the CPU slowed 4x (a mid-range phone's JavaScript speed)
//   phone-cpu6x   phone, with the CPU slowed 6x (a low-end phone's JavaScript speed)
//   software      phone size on SwiftShader (no GPU): a fill-rate-bound worst case, CPU-rendered
//
// Each run:
//   1. builds the game (`vite build`, minified, as deployed) into .cache/perf/dist, unless --no-build
//      (with --profile, unminified into .cache/perf/dist-unminified, so a CPU profile has readable
//      function names)
//   2. serves that build with `vite preview` on a free port
//   3. starts Chrome with the profile's flags and instruments the page before it loads
//      (PAGE_PROBE): every WebGL draw, clear, framebuffer blit, program link and texture upload is
//      counted per animation frame, and the GPU time of each frame is read with
//      EXT_disjoint_timer_query_webgl2 where the GPU offers it
//   4. the engine's random numbers are seeded and a high score and the tutorial flag are put in
//      localStorage, so the tutorial is skipped and the same enemies come
//   5. records the title screen for 5 s, waits until the shaders are compiled, presses Enter,
//      waits through the intro, then lets a bot play: it turns every 2 s and alternates punch and
//      kick. With the fixed step the page's clock moves 1/60 s per animation frame and the bot
//      presses its keys on set frames, so the fight is the same one every time
// Written to DIR (default .cache/perf): <profile>.json (load timings and every frame) and
// <profile>.cpuprofile with --profile (open it in Chrome DevTools, Performance panel).
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { build, preview } from 'vite';

const root = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
const opt = (name: string) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
};
const out = resolve(opt('--out') ?? `${root}/.cache/perf`);
const night = args.includes('phone-night');
const seconds = Number(opt('--seconds') ?? (night ? 4 : 60));
const seed = Number(opt('--seed') ?? 12345) | 0;
const fixed = !args.includes('--realtime');
const profileCpu = args.includes('--profile');
const passes = args.includes('--passes');
const cdpUrl = opt('--cdp');
const asked = args.filter(
  (a, i) =>
    !a.startsWith('--') && !['--out', '--seconds', '--seed', '--cdp', '--port'].includes(args[i - 1]!),
);

interface Profile {
  width: number;
  height: number;
  dpr: number;
  mobile: boolean;
  cpu: number;
  flags: string[];
}
const GPU = ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'];
const PHONE = { width: 844, height: 390, dpr: 3, mobile: true };
const DESKTOP = { width: 1280, height: 720, dpr: 1, mobile: false };
export const PROFILES: Record<string, Profile> = {
  desktop: { ...DESKTOP, cpu: 1, flags: GPU },
  phone: { ...PHONE, cpu: 1, flags: GPU },
  'phone-night': { ...PHONE, cpu: 1, flags: GPU },
  'phone-cpu4x': { ...PHONE, cpu: 4, flags: GPU },
  'phone-cpu6x': { ...PHONE, cpu: 6, flags: GPU },
  software: { ...PHONE, cpu: 1, flags: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  /** --cdp: the device as it is, with no emulation. */
  device: { width: 0, height: 0, dpr: 0, mobile: true, cpu: 1, flags: [] },
};
const chosen = cdpUrl
  ? ['device']
  : asked.length
    ? asked
    : Object.keys(PROFILES).filter((p) => p !== 'device' && p !== 'phone-night');
if (night && (!fixed || chosen.length !== 1 || cdpUrl || seconds !== 4))
  throw new Error('Run phone-night separately, with the fixed four-second step sequence');
for (const name of chosen)
  if (!PROFILES[name]) throw new Error(`Unknown profile ${name}: ${Object.keys(PROFILES)}`);

/**
 * Runs in the page before any of its scripts. Counts the WebGL work of every animation frame and
 * times it. A frame is the work between two calls of the probe's own requestAnimationFrame loop.
 */
const PAGE_PROBE = (passes: boolean) =>
  `(() => {
  // The page's clock. With the fixed step it moves 1/60 s per animation frame once the run
  // starts, however long the frame took; the probe's own measurements read the real clock.
  const realNow = performance.now.bind(performance);
  const STEP_MS = 1000 / 60;
  let virtual = null;
  performance.now = () => (virtual ? virtual.base + virtual.frame * STEP_MS : realNow());
  // Seeded random numbers (mulberry32), so every run meets the same enemies. The engine keeps the
  // function it finds in Math.random when the game is made (engine.ts, Game's constructor), and
  // three.js looks Math.random up on every call for the ids of its objects. So a fixed-step run
  // gives three.js a stream of its own at the start of the fight: a commit that makes other
  // three.js objects then does not bring other enemies.
  const mulberry = (seed) => () => { let t = (seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let engineStream = mulberry(${seed}), engineCalls = 0;
  Math.random = () => { engineCalls++; return engineStream(); };
  // a high score of 5000 on the board, and the tutorial flag skips the tutorial (engine.ts start())
  try {
    localStorage.setItem('stickarcade.highscores.v1', JSON.stringify([{ name: 'perf', score: 5000 }]));
    localStorage.setItem('stickarcade.tutorial-done.v1', '1');
  } catch {}
  try { performance.setResourceTimingBufferSize(4000); } catch {}
  const P = window.__perf = { frames: [], recording: false, phase: '', info: {}, longtasks: [], firstDraw: 0,
    lastLink: 0, done: false, failed: '', engineCalls: 0, gpu: { textures: 0, renderbuffers: 0, peak: 0 }, now: realNow };
  const blank = () => ({ draws: 0, tris: 0, clears: 0, blits: 0, fbBinds: 0, programs: 0, uploads: 0, js: 0, gpu: null });
  let cur = blank();
  const proto = WebGL2RenderingContext.prototype;
  let gl = null, timer = null;
  // --passes: instead of one GPU query per frame, one per render target the frame draws into.
  // A render target is named by its framebuffer (fb0 is the canvas), its size and 'msaa' when
  // it has a multisampled renderbuffer; a segment that resolves MSAA with a blit is 'resolve'.
  const PASSES = __PASSES__;
  const fbIds = new Map(), fbInfo = { 0: { size: '', msaa: false } }, msaaRbs = new Set();
  let drawFb = 0, seg = null;
  const segPending = [];
  P.passes = {};
  const segEnd = () => { if (seg) { gl.endQuery(timer.TIME_ELAPSED_EXT); segPending.push(seg); seg = null; } };
  const segBegin = (fb) => {
    if (!PASSES || !gl || !timer || !P.recording) return;
    seg = { q: gl.createQuery(), fb, draws: 0, resolve: false };
    gl.beginQuery(timer.TIME_ELAPSED_EXT, seg.q);
  };
  const fbId = (fb) => { if (!fb) return 0; if (!fbIds.has(fb)) { fbIds.set(fb, fbIds.size + 1); fbInfo[fbIds.size] = { size: '', msaa: false }; } return fbIds.get(fb); };
  // Keep the per-draw wrappers monomorphic and allocation-free. Only the infrequent
  // storage calls below need variable argument lists for WebGL's overloads.
  const { drawElements, drawArrays, drawElementsInstanced, drawArraysInstanced, clear,
    bindFramebuffer, blitFramebuffer, activeTexture, bindTexture } = proto;
  const draw = (mode, count, instances) => {
    if (!P.firstDraw) P.firstDraw = realNow();
    cur.draws++;
    cur.tris += instances * (mode === 4 ? count / 3 : (mode === 5 || mode === 6) ? Math.max(0, count - 2) : 0);
    if (seg) seg.draws++;
  };
  proto.drawElements = function (mode, count, type, offset) {
    draw(mode, count, 1);
    drawElements.call(this, mode, count, type, offset);
  };
  proto.drawArrays = function (mode, first, count) {
    draw(mode, count, 1);
    drawArrays.call(this, mode, first, count);
  };
  proto.drawElementsInstanced = function (mode, count, type, offset, instances) {
    draw(mode, count, instances);
    drawElementsInstanced.call(this, mode, count, type, offset, instances);
  };
  proto.drawArraysInstanced = function (mode, first, count, instances) {
    draw(mode, count, instances);
    drawArraysInstanced.call(this, mode, first, count, instances);
  };
  proto.clear = function (mask) { cur.clears++; clear.call(this, mask); };
  proto.bindFramebuffer = function (target, fb) {
    cur.fbBinds++;
    if (PASSES && (target === 0x8d40 || target === 0x8ca9)) {
      const id = fbId(fb);
      if (id !== drawFb || !seg) { segEnd(); drawFb = id; segBegin(id); }
    }
    bindFramebuffer.call(this, target, fb);
  };
  proto.blitFramebuffer = function (x0, y0, x1, y1, dx0, dy0, dx1, dy1, mask, filter) {
    cur.blits++;
    if (seg) seg.resolve = true;
    blitFramebuffer.call(this, x0, y0, x1, y1, dx0, dy0, dx1, dy1, mask, filter);
  };
  const wrap = (name, fn) => { const orig = proto[name]; proto[name] = function (...a) { fn(a); return orig.apply(this, a); }; };
  if (PASSES) {
    wrap('framebufferRenderbuffer', (a) => { if (msaaRbs.has(a[3])) fbInfo[drawFb].msaa = true; });
    wrap('viewport', (a) => { fbInfo[drawFb].size = a[2] + 'x' + a[3]; });
  }
  wrap('linkProgram', () => { cur.programs++; P.lastLink = realNow(); });
  wrap('texSubImage2D', () => cur.uploads++);
  // GPU memory: the bytes of every live texture and renderbuffer, from their sizes and formats
  // (an estimate: a driver may pad or compress). A format that is not listed counts 4 bytes.
  const BYTES = { 0x1908: 4, 0x8058: 4, 0x8c43: 4, 0x1907: 4, 0x8051: 4, 0x8c41: 4, 0x8059: 4, 0x881a: 8,
    0x881b: 8, 0x8814: 16, 0x8815: 16, 0x8229: 1, 0x822b: 2, 0x822d: 2, 0x822f: 4, 0x822e: 4, 0x8230: 8,
    0x8c3a: 4, 0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4, 0x8cad: 8, 0x1902: 4, 0x84f9: 4, 0x1909: 1,
    0x1906: 1, 0x190a: 2, 0x8d48: 1, 0x8056: 2, 0x8057: 2, 0x8d62: 2 };
  const bytesOf = (format) => BYTES[format] || 4;
  const textures = new Map(), renderbuffers = new Map(), boundTex = [];
  // TEXTURE0 is active by default. Keep each binding in a numeric slot per unit.
  const slot = target => target === 0x0de1 ? 0 : target === 0x8513 ? 1 : target === 0x806f ? 2 : 3;
  let unitBase = 0, gpuRb = null;
  const account = () => { P.gpu.peak = Math.max(P.gpu.peak, P.gpu.textures + P.gpu.renderbuffers); };
  const texSize = (t) => { let b = 0; for (const k in t.faces) b += t.faces[k]; return t.mips ? b * 4 / 3 : b; };
  const texEdit = (target, fn) => {
    const cube = target >= 0x8515 && target <= 0x851a;
    const tex = boundTex[unitBase + slot(cube ? 0x8513 : target)];
    if (!tex) return;
    const t = textures.get(tex) || { faces: {}, mips: false };
    P.gpu.textures -= texSize(t);
    fn(t, cube ? target : 0);
    textures.set(tex, t);
    P.gpu.textures += texSize(t);
    account();
  };
  const sourceSize = (s) => [s.naturalWidth || s.videoWidth || s.displayWidth || s.width || 0, s.naturalHeight || s.videoHeight || s.displayHeight || s.height || 0];
  proto.activeTexture = function (unit) {
    unitBase = (unit - 0x84c0) * 4;
    activeTexture.call(this, unit);
  };
  proto.bindTexture = function (target, texture) {
    boundTex[unitBase + slot(target)] = texture;
    bindTexture.call(this, target, texture);
  };
  wrap('texImage2D', (a) => {
    cur.uploads++;
    const [w, h] = a.length >= 8 ? [a[3], a[4]] : sourceSize(a[5] || {});
    texEdit(a[0], (t, face) => { if (a[1] === 0) t.faces[face] = w * h * bytesOf(a[2]); else t.mips = true; });
  });
  wrap('texStorage2D', (a) => {
    cur.uploads++;
    texEdit(a[0], (t) => {
      t.faces = { 0: a[3] * a[4] * bytesOf(a[2]) * (a[0] === 0x8513 ? 6 : 1) }; t.mips = a[1] > 1;
    });
  });
  wrap('texImage3D', (a) => texEdit(a[0], (t) => { if (a[1] === 0) t.faces[0] = a[3] * a[4] * a[5] * bytesOf(a[2]); else t.mips = true; }));
  wrap('texStorage3D', (a) => texEdit(a[0], (t) => { t.faces = { 0: a[3] * a[4] * a[5] * bytesOf(a[2]) }; t.mips = a[1] > 1; }));
  wrap('generateMipmap', (a) => texEdit(a[0], (t) => { t.mips = true; }));
  wrap('deleteTexture', (a) => { const t = textures.get(a[0]); if (t) { P.gpu.textures -= texSize(t); textures.delete(a[0]); } });
  const rbSet = (bytes) => { if (!gpuRb) return; P.gpu.renderbuffers += bytes - (renderbuffers.get(gpuRb) || 0); renderbuffers.set(gpuRb, bytes); account(); };
  wrap('bindRenderbuffer', (a) => { gpuRb = a[1]; });
  wrap('renderbufferStorage', (a) => rbSet(a[2] * a[3] * bytesOf(a[1])));
  wrap('renderbufferStorageMultisample', (a) => {
    if (PASSES && a[1] > 0 && gpuRb) msaaRbs.add(gpuRb);
    rbSet(a[3] * a[4] * bytesOf(a[2]) * Math.max(1, a[1]));
  });
  wrap('deleteRenderbuffer', (a) => { P.gpu.renderbuffers -= renderbuffers.get(a[0]) || 0; renderbuffers.delete(a[0]); });
  // the game's context, for the GPU timer and the renderer's name
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = getContext.call(this, type, ...rest);
    if (type === 'webgl2' && ctx && !gl) {
      gl = ctx;
      timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      P.info = { renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        gpuTimer: !!timer, maxSamples: gl.getParameter(gl.MAX_SAMPLES) };
    }
    return ctx;
  };
  // every other requestAnimationFrame callback is timed: that is the game's JavaScript per frame
  const raf = window.requestAnimationFrame.bind(window);
  // and its GPU time: a TIME_ELAPSED query around the callback, read back a few frames later
  const pending = [];
  window.requestAnimationFrame = (cb) => raf((t) => {
    const q = !PASSES && gl && timer && pending.length < 32 ? gl.createQuery() : null;
    if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
    if (PASSES && gl) segBegin(drawFb);
    const s = realNow();
    try { cb(virtual ? performance.now() : t); } finally {
      cur.js += realNow() - s;
      if (q) { gl.endQuery(timer.TIME_ELAPSED_EXT); pending.push({ q, counters: cur }); }
      if (PASSES && gl) segEnd();
    }
  });
  // The fixed-step run: P.play() starts it on the next animation frame. From then on the page's
  // clock moves one step per frame. Frames are counted from the first one that draws a 3D actor,
  // which is the same moment of the game in every run (React starts the game a frame or two
  // after Enter, as it finds the time), and the bot presses its keys on set frames.
  const CODES = { Enter: 'Enter', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', s: 'KeyS', d: 'KeyD' };
  const press = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key, code: CODES[key], bubbles: true, cancelable: true }));
  let run = null, beforeDrawn = null, still = 0;
  P.play = (options) => { run = { ...options, frame: -3, waited: 0, facing: 'ArrowRight', punch: true }; };
  const stepRun = (ended) => {
    if (run.frame === -3) {
      // Let the page clock enter fixed-step mode before clearing the menu's
      // fractional tick. Otherwise interpolated positions vary between runs.
      virtual = { base: realNow(), frame: 0 };
      run.frame = -2;
      return;
    }
    if (run.frame === -2) {
      document.dispatchEvent(new Event('visibilitychange'));
      engineStream = mulberry(${seed}); engineCalls = 0;
      Math.random = mulberry(${seed} ^ 0x5bd1e995);
      press('keydown', 'Enter'); press('keyup', 'Enter');
      run.frame = -1;
      return;
    }
    if (run.frame === -1) {
      if (ended.blits > 0) run.frame = 0;
      else {
        if (++run.waited > 600) { P.failed = 'The fight did not start: no 3D actor was drawn in 600 frames after Enter'; P.done = true; run = null; }
        return;
      }
    }
    run.frame++;
    const f = run.frame - run.intro; // the intro: the run onto the stage
    if (f < 0) return;
    if (f === 0) { P.phase = 'play'; P.recording = true; beforeDrawn = null; still = 0; }
    if (f >= run.max || still >= run.still) {
      P.recording = false; P.engineCalls = engineCalls; P.done = true; run = null;
      return;
    }
    if (f % 120 === 0) { run.facing = run.facing === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight'; press('keydown', run.facing); }
    if (f % 120 === 10) press('keyup', run.facing);
    if (f % 18 === 0) { const k = run.punch ? 's' : 'd'; press('keydown', k); press('keyup', k); run.punch = !run.punch; }
  };
  // Frames are cut by this loop. A frame's GPU time is the sum of its callbacks' queries.
  let last = 0;
  const loop = () => {
    const now = realNow();
    if (gl && timer) {
      const disjoint = gl.getParameter(timer.GPU_DISJOINT_EXT);
      for (let i = pending.length - 1; i >= 0; i--) {
        const p = pending[i];
        if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) continue;
        if (!disjoint) p.counters.gpu = (p.counters.gpu || 0) + gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(p.q); pending.splice(i, 1);
      }
      for (let i = segPending.length - 1; i >= 0; i--) {
        const p = segPending[i];
        if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) continue;
        if (!disjoint) {
          const info = fbInfo[p.fb];
          const name = p.fb === 0 ? 'canvas' : 'fb' + p.fb + ' ' + info.size + (info.msaa ? ' msaa' : '') + (p.resolve ? ' resolve' : '');
          const e = P.passes[name] ??= { gpu: 0, segments: 0, draws: 0 };
          e.gpu += gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6; e.segments++; e.draws += p.draws;
        }
        gl.deleteQuery(p.q); segPending.splice(i, 1);
      }
    }
    if (P.phase === 'touch') { cur.thumbTick = P.thumbTick; cur.held = P.held; P.thumbTick = undefined; }
    if (P.recording && last) { cur.phase = P.phase; cur.t = now; cur.dt = now - last; P.frames.push(cur); }
    // the picture stands still: the frames since a drawn frame did other work than the one before
    // (frames, not drawn frames: a game that draws a tick twice must not end the run sooner)
    if (cur.draws > 0 && !(beforeDrawn && beforeDrawn.draws === cur.draws && beforeDrawn.tris === cur.tris)) still = 0;
    else still++;
    if (cur.draws > 0) beforeDrawn = cur;
    last = now;
    const ended = cur;
    cur = blank();
    if (virtual) virtual.frame++;
    if (run) stepRun(ended);
    raf(loop);
  };
  raf(loop);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (P.recording) P.longtasks.push({ phase: P.phase, start: e.startTime, ms: e.duration }); })
    .observe({ type: 'longtask', buffered: false }); } catch {}
})();`.replace('__PASSES__', String(passes));

// --- the build, served --------------------------------------------------------------------------
// the build: minified as deployed, or unminified for --profile; not under --out, so runs share it
const dist = `${root}/.cache/perf/dist${profileCpu ? '-unminified' : ''}${night ? '-night' : ''}`;
await mkdir(out, { recursive: true });
if (!args.includes('--no-build')) {
  await build({
    root,
    configFile: `${root}/vite.config.ts`,
    logLevel: 'warn',
    // Only the night build changes the renderer's opening hour and score threshold.
    // Keep the game, its score, the daytime benchmark and the shipped build untouched.
    plugins: [
      night && {
        name: 'perf-night',
        transform(code, id) {
          if (id !== `${root}/src/main.tsx`) return;
          return `
          import { DAY_CYCLE, SkyClock } from './game/daylight';
          import { GameRenderer } from './game/render';
          import { SoundGame } from './game/sound-game';
          DAY_CYCLE.startHour = 1.5;
          DAY_CYCLE.auroraScore = -1;
          const probe = window.__perf;
          probe.nightFrames = 0;
          probe.nightTicks = 0;
          let lastTick;
          const update = SkyClock.prototype.update;
          SkyClock.prototype.update = function (game) {
            const sky = update.call(this, game);
            if (probe.recording && probe.phase === 'play') {
              if (sky.night !== 1 || sky.aurora !== 1) probe.failed = 'Night or Aurora faded during the fight';
              probe.nightFrames++;
              if (game.tickCount !== lastTick) probe.nightTicks++;
            }
            lastTick = game.tickCount;
            return sky;
          };
          // Hold the final world state for the second half of the touch probe.
          // Motion in the live half legitimately redraws the world between ticks.
          const advance = SoundGame.prototype.advanceWithSound;
          SoundGame.prototype.advanceWithSound = function (...args) {
            if (!probe.holdWorld) return advance.apply(this, args);
          };
          const render = GameRenderer.prototype.render;
          GameRenderer.prototype.render = function (gl, game, still, uiOnly) {
            if (this.stick?.active && this.stick.alpha > 0) {
              probe.thumbTick = game.tickCount;
              probe.held = !!probe.holdWorld;
            }
            return render.call(this, gl, game, still, uiOnly);
          };
          ${code}
        `;
        },
      },
    ],
    build: { outDir: dist, emptyOutDir: true, minify: !profileCpu },
  });
}
const port = Number(opt('--port') ?? 20000 + Math.floor(Math.random() * 20000));
const server = await preview({
  root,
  configFile: false,
  plugins: [react()],
  base: './',
  logLevel: 'error',
  build: { outDir: dist },
  preview: { host: '127.0.0.1', port, strictPort: true },
});
const url = `http://127.0.0.1:${port}/`;

// --- Chrome over the DevTools protocol ------------------------------------------------------------
/** A browser that is already running (a phone over adb): a new tab in it, closed afterwards. */
async function attachChrome(cdp: string) {
  const tab = (await (await fetch(`${cdp}/json/new?about:blank`, { method: 'PUT' })).json()) as {
    id: string;
    webSocketDebuggerUrl: string;
  };
  return {
    ws: tab.webSocketDebuggerUrl,
    close: async () => void (await fetch(`${cdp}/json/close/${tab.id}`)),
  };
}

async function openChrome(flags: string[]) {
  if (cdpUrl) {
    const tab = await attachChrome(cdpUrl);
    return connect(tab.ws, tab.close);
  }
  const scratch = await mkdtemp(join(tmpdir(), 'perf-run-'));
  const chrome = Bun.spawn(
    [
      'google-chrome',
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${scratch}`,
      '--hide-scrollbars',
      '--mute-audio',
      '--no-first-run',
      '--autoplay-policy=no-user-gesture-required',
      ...flags,
      'about:blank',
    ],
    { stdout: 'ignore', stderr: 'ignore' },
  );
  let devPort = '';
  for (let i = 0; i < 200 && !devPort; i++) {
    await Bun.sleep(100);
    const f = Bun.file(`${scratch}/DevToolsActivePort`);
    if (await f.exists()) devPort = (await f.text()).split('\n')[0]!;
  }
  if (!devPort) throw new Error('Chrome did not start');
  const targets = (await (await fetch(`http://127.0.0.1:${devPort}/json/list`)).json()) as {
    type: string;
    webSocketDebuggerUrl: string;
  }[];
  return connect(targets.find((p) => p.type === 'page')!.webSocketDebuggerUrl, async () => {
    chrome.kill();
    await chrome.exited;
    await rm(scratch, { recursive: true, force: true });
  });
}

async function connect(ws: string, stop: () => Promise<void>) {
  const socket = new WebSocket(ws);
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = fail;
  });
  let id = 0;
  const waiting = new Map<number, { done: (v: any) => void; fail: (e: Error) => void }>();
  const errors: string[] = [];
  socket.onmessage = (event) => {
    const m = JSON.parse(String(event.data));
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error) w.fail(new Error(m.error.message));
    else w.done(m.result);
  };
  const send = (method: string, params: object = {}) =>
    new Promise<any>((done, fail) => {
      waiting.set(++id, { done, fail });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const run = async (expression: string) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails)
      throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const close = async () => {
    socket.close();
    await stop();
  };
  return { send, run, errors, close };
}

const KEYS: Record<string, { code: string; vk: number; text?: string }> = {
  ArrowLeft: { code: 'ArrowLeft', vk: 37 },
  ArrowRight: { code: 'ArrowRight', vk: 39 },
  Enter: { code: 'Enter', vk: 13, text: '\r' },
  s: { code: 'KeyS', vk: 83, text: 's' },
  d: { code: 'KeyD', vk: 68, text: 'd' },
};

// --- statistics -----------------------------------------------------------------------------------
interface Frame {
  phase: string;
  thumbTick?: number;
  held?: boolean;
  t: number;
  dt: number;
  js: number;
  gpu: number | null;
  draws: number;
  tris: number;
  clears: number;
  blits: number;
  fbBinds: number;
  programs: number;
  uploads: number;
}
const pct = (xs: number[], p: number) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
};
function summarize(frames: Frame[], durationS: number) {
  const drawn = frames.filter((f) => f.draws > 0);
  const dt = frames.map((f) => f.dt);
  const gpu = drawn.map((f) => f.gpu).filter((g): g is number => g !== null);
  const median = pct(dt, 50);
  const maxOrZero = (xs: number[]) => (xs.length ? Math.max(...xs) : 0);
  return {
    frames: frames.length,
    drawnFrames: drawn.length,
    drawnShare: frames.length ? drawn.length / frames.length : 0,
    fps: frames.length / durationS,
    dtP50: median,
    dtP95: pct(dt, 95),
    dtP99: pct(dt, 99),
    dtMax: maxOrZero(dt),
    /** Frames that took longer than 1.5 frame intervals: a dropped frame on screen. */
    janky: frames.length ? frames.filter((f) => f.dt > median * 1.5).length / frames.length : 0,
    /** Frames over 50 ms: a stall a player sees, and how many of them linked a shader program. */
    hitches: frames.filter((f) => f.dt > 50).length,
    hitchesWithLink: frames.filter((f) => f.dt > 50 && f.programs > 0).length,
    jsP50: pct(
      drawn.map((f) => f.js),
      50,
    ),
    jsP95: pct(
      drawn.map((f) => f.js),
      95,
    ),
    gpuP50: pct(gpu, 50),
    gpuP95: pct(gpu, 95),
    gpuSamples: gpu.length,
    drawsP50: pct(
      drawn.map((f) => f.draws),
      50,
    ),
    drawsMax: maxOrZero(drawn.map((f) => f.draws)),
    trisP50: pct(
      drawn.map((f) => f.tris),
      50,
    ),
    trisMax: maxOrZero(drawn.map((f) => f.tris)),
    /** MSAA resolves: one per 3D actor drawn (cast.ts draws each actor alone into its own target). */
    blitsP50: pct(
      drawn.map((f) => f.blits),
      50,
    ),
    blitsMax: maxOrZero(drawn.map((f) => f.blits)),
    clearsP50: pct(
      drawn.map((f) => f.clears),
      50,
    ),
    programsLinked: frames.reduce((s, f) => s + f.programs, 0),
    uploads: frames.reduce((s, f) => s + f.uploads, 0),
    /** Totals. A fixed-step run plays the same fight every time, so these repeat exactly. */
    drawsTotal: frames.reduce((s, f) => s + f.draws, 0),
    trisTotal: Math.round(frames.reduce((s, f) => s + f.tris, 0)),
    blitsTotal: frames.reduce((s, f) => s + f.blits, 0),
    clearsTotal: frames.reduce((s, f) => s + f.clears, 0),
    fbBindsTotal: frames.reduce((s, f) => s + f.fbBinds, 0),
    jsTotal: frames.reduce((s, f) => s + f.js, 0),
    // a drawn frame whose timer query gave no result counts with the mean of the others
    gpuTotal: gpu.length ? (gpu.reduce((s, g) => s + g, 0) / gpu.length) * drawn.length : NaN,
    /** The work of one second: it compares two builds that draw a different share of the frames. */
    seconds: durationS,
    jsPerS: frames.reduce((s, f) => s + f.js, 0) / durationS,
    gpuPerS: gpu.length ? ((gpu.reduce((s, g) => s + g, 0) / gpu.length) * drawn.length) / durationS : NaN,
    drawsPerS: frames.reduce((s, f) => s + f.draws, 0) / durationS,
  };
}

/**
 * The play frames of the fight: up to the last drawn frame whose work differs from the drawn frame
 * before it. When the bot's Stickman dies the picture stands still for the rest of the play phase,
 * and those frames say nothing about a fight.
 */
function fightFrames(play: Frame[]) {
  let end = 0;
  let before: Frame | undefined;
  play.forEach((f, i) => {
    if (f.draws === 0) return;
    if (before && (f.draws !== before.draws || f.tris !== before.tris)) end = i + 1;
    before = f;
  });
  return play.slice(0, end);
}

// --- one profile ----------------------------------------------------------------------------------
async function measure(name: string, p: Profile) {
  const page = await openChrome(p.flags);
  try {
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_PROBE(passes) });
    if (p.width)
      await page.send('Emulation.setDeviceMetricsOverride', {
        width: p.width,
        height: p.height,
        deviceScaleFactor: p.dpr,
        mobile: p.mobile,
      });
    if (p.mobile && p.width)
      await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    if (p.cpu > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    await page.send('Page.navigate', { url });
    // loaded: the canvas draws, and no new model has arrived for a second
    for (let i = 0, glbs = 0, still = 0; ; i++) {
      const n = await page.run(
        `__perf.firstDraw > 0 ? performance.getEntriesByType('resource').filter(e => e.name.endsWith('.glb') && e.responseEnd > 0).length : 0`,
      );
      still = n > 0 && n === glbs ? still + 1 : 0;
      glbs = n;
      if (still >= 10) break;
      if (i > 600) {
        const why = await page.run(
          `JSON.stringify({ canvas: !!document.querySelector('canvas'), glb: performance.getEntriesByType('resource').filter(e => e.name.endsWith('.glb')).length, firstDraw: __perf.firstDraw, info: __perf.info, href: location.href })`,
        );
        throw new Error(`The game did not load: ${why} ${page.errors.join('\n')}`);
      }
      await Bun.sleep(100);
    }
    await Bun.sleep(1500);
    const load = await page.run(`(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const res = performance.getEntriesByType('resource');
      const glb = res.filter(e => e.name.endsWith('.glb'));
      const sum = (xs, k) => xs.reduce((s, e) => s + (e[k] || 0), 0);
      return { domContentLoaded: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, firstDraw: __perf.firstDraw,
        modelsLoaded: Math.max(...glb.map(e => e.responseEnd)), resources: res.length,
        bytes: sum(res, 'encodedBodySize') + (nav.encodedBodySize || 0), glbBytes: sum(glb, 'encodedBodySize'),
        info: __perf.info, heapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null };
    })()`);
    if (profileCpu) {
      await page.send('Profiler.enable');
      await page.send('Profiler.setSamplingInterval', { interval: 200 });
      await page.send('Profiler.start');
    }
    const record = async (phase: string, ms: number, act?: (elapsed: number) => Promise<void>) => {
      await page.run(`__perf.phase = ${JSON.stringify(phase)}; __perf.recording = true`);
      const start = performance.now();
      while (performance.now() - start < ms) {
        if (act) await act(performance.now() - start);
        await Bun.sleep(50);
      }
      await page.run(`__perf.recording = false`);
      return ms / 1000;
    };
    const key = async (type: 'keyDown' | 'keyUp', k: string) => {
      const d = KEYS[k]!;
      await page.send('Input.dispatchKeyEvent', {
        type,
        key: k,
        code: d.code,
        windowsVirtualKeyCode: d.vk,
        ...(type === 'keyDown' && d.text ? { text: d.text } : {}),
      });
    };
    const tap = async (k: string) => {
      await key('keyDown', k);
      await key('keyUp', k);
    };
    const durations: Record<string, number> = {};
    durations.menu = await record('menu', 5000);
    // the shaders compile in the background after the first frame: wait until none has for 2 s
    for (let i = 0; !(await page.run(`__perf.now() - __perf.lastLink > 2000`)); i++) {
      if (i > 1200) throw new Error('The shaders did not finish compiling');
      await Bun.sleep(100);
    }
    if (fixed) {
      // the page plays by itself (PAGE_PROBE, stepRun): 3 s of intro, then the bot
      await page.run(`__perf.play({ intro: 180, max: ${Math.round(seconds * 60)}, still: 300 })`);
      const start = performance.now();
      while (!(await page.run(`__perf.done`))) {
        if (performance.now() - start > 30 * 60_000) throw new Error('The run did not end in 30 min');
        await Bun.sleep(200);
      }
      const failed = await page.run(`__perf.failed`);
      if (failed) throw new Error(failed);
      durations.play = await page.run(
        `(() => { const f = __perf.frames.filter((f) => f.phase === 'play'); return f.length ? (f.at(-1).t - f[0].t + f[0].dt) / 1000 : 0; })()`,
      );
      if (!(await page.run(`__perf.engineCalls`)))
        throw new Error(
          'The engine asked for no random number in the fight: it no longer keeps the Math.random ' +
            'of the time the game was made (engine.ts, Game), so the fight is not seeded.',
        );
    } else {
      await tap('Enter');
      await Bun.sleep(3000); // the intro run onto the stage
      let facing = 'ArrowRight';
      let nextTurn = 0;
      let nextHit = 0;
      let punch = true;
      durations.play = await record('play', seconds * 1000, async (elapsed) => {
        if (elapsed >= nextTurn) {
          facing = facing === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight';
          await key('keyDown', facing);
          await Bun.sleep(150);
          await key('keyUp', facing);
          nextTurn = elapsed + 2000;
        }
        if (elapsed >= nextHit) {
          await tap(punch ? 's' : 'd');
          punch = !punch;
          nextHit = elapsed + 300;
        }
      });
    }
    if (profileCpu) {
      const { profile } = await page.send('Profiler.stop');
      await Bun.write(`${out}/${name}.cpuprofile`, JSON.stringify(profile));
    }
    if (night) {
      // Feed real touch events through Chrome's pointer capture and React's gesture handlers.
      // Drag vertically after the initial slide so a change of facing can't invalidate the world.
      const touch = (type: string, x: number, y: number) =>
        page.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
        });
      await page.run(`window.addEventListener('pointerdown', e => __perf.thumb = e, { once: true })`);
      await touch('touchStart', 150, 270);
      await touch('touchMove', 200, 270);
      // CDP coalesces touchMove. Deliver one move on every display frame of the captured drag.
      await page.run(`new Promise((done) => {
        const { target, pointerId } = __perf.thumb;
        let i = 0;
        const move = () => {
          if (i === 60) { __perf.recording = false; __perf.holdWorld = false; done(); return; }
          if (i === 30) __perf.holdWorld = true;
          __perf.phase = 'touch';
          __perf.recording = true;
          target.dispatchEvent(new PointerEvent('pointermove', {
            bubbles: true, pointerType: 'touch', pointerId, clientX: 200, clientY: 270 - ++i, buttons: 1,
          }));
          requestAnimationFrame(move);
        };
        requestAnimationFrame(move);
      })`);
      await touch('touchEnd', 0, 0);
    }
    await Bun.sleep(300); // the last queries' results
    const data =
      await page.run(`({ frames: __perf.frames, nightFrames: __perf.nightFrames, nightTicks: __perf.nightTicks, longtasks: __perf.longtasks, passes: __perf.passes,
      heapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null, gpu: __perf.gpu,
      resources: [performance.getEntriesByType('navigation')[0], ...performance.getEntriesByType('resource')]
        .map((e) => ({ url: e.name, bytes: e.encodedBodySize, end: e.responseEnd })) })`);
    const frames = data.frames as Frame[];
    if (night) {
      const touch = frames.filter((f) => f.phase === 'touch' && f.thumbTick !== undefined && f.draws > 0);
      const repeats = touch.filter((f) => f.held);
      const redraws = repeats.filter((f) => f.blits > 0 || f.fbBinds > 0).length;
      console.log(
        `Night + Aurora: ${data.nightFrames} full frames. Thumbstick: ${redraws} world redraws in ${repeats.length} held frames.`,
      );
      if (data.nightTicks !== 120)
        throw new Error(`Expected 120 ticks with full Night + Aurora, saw ${data.nightTicks}`);
      if (repeats.length < 20 || redraws || !touch.some((f) => !f.held && f.blits > 0))
        throw new Error(
          `Thumbstick: ${redraws} world redraws in ${repeats.length} held frames (${touch.length} drawn)`,
        );
      durations.touch = frames.filter((f) => f.phase === 'touch').reduce((s, f) => s + f.dt, 0) / 1000;
    }
    const phases = Object.fromEntries(
      Object.entries(durations).map(([phase, s]) => [
        phase,
        {
          ...summarize(
            frames.filter((f) => f.phase === phase),
            s,
          ),
          longtasks: (data.longtasks as { phase: string; ms: number }[]).filter((l) => l.phase === phase)
            .length,
        },
      ]),
    );
    const play = frames.filter((f) => f.phase === 'play');
    // The short night sample has a fixed length and includes ticks of identical work.
    const fight = night ? play : fightFrames(play);
    const fightS = fight.length ? (fight.at(-1)!.t - (play[0]!.t - play[0]!.dt)) / 1000 : 0;
    const fightEnd = fight.at(-1)?.t ?? 0;
    phases.fight = {
      ...summarize(fight, fightS || 1),
      longtasks: (data.longtasks as { phase: string; start: number }[]).filter(
        (l) => l.phase === 'play' && l.start <= fightEnd,
      ).length,
    };
    const drawnCount = (data.frames as Frame[]).filter((f) => f.draws > 0).length || 1;
    const passTable = Object.entries(
      data.passes as Record<string, { gpu: number; segments: number; draws: number }>,
    )
      .map(([target, e]) => ({
        target,
        'GPU ms/frame': e.gpu / drawnCount,
        'segments/frame': e.segments / drawnCount,
        'draws/frame': e.draws / drawnCount,
      }))
      .sort((a, b) => b['GPU ms/frame'] - a['GPU ms/frame']);
    const result = {
      profile: name,
      nightFrames: data.nightFrames,
      nightTicks: data.nightTicks,
      settings: p,
      /** Fixed step: the same fight every run, so the totals of 'fight' repeat exactly. */
      fixed,
      seed,
      load,
      heapEndMB: data.heapMB,
      /** Live textures and renderbuffers at the end, and the most at any time, in bytes. */
      gpuMemory: data.gpu as { textures: number; renderbuffers: number; peak: number },
      /** Everything the page fetched, with the time its response ended (ms from navigation). */
      resources: (data.resources as { url: string; bytes: number; end: number }[]).map((r) => ({
        ...r,
        url: r.url.replace(url, ''),
      })),
      phases,
      passes: passTable,
      errors: page.errors,
    };
    await Bun.write(
      `${out}/${name}.json`,
      JSON.stringify({ ...result, frames, longtasks: data.longtasks }, null, 1),
    );
    return result;
  } finally {
    await page.close();
  }
}

const results = [];
try {
  for (const name of chosen) {
    console.error(`measuring ${name} ...`);
    results.push(await measure(name, PROFILES[name]!));
  }
} finally {
  await new Promise<void>((done) => server.httpServer.close(() => done()));
}

const f0 = (n: number) => (Number.isFinite(n) ? String(Math.round(n)) : '-');
const f1 = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : '-');
console.log('\nLoad (ms from navigation; bytes as served, uncompressed by vite preview)');
console.table(
  results.map((r) => ({
    profile: r.profile,
    renderer: String(r.load.info.renderer).slice(0, 48),
    'first draw': Math.round(r.load.firstDraw),
    'models loaded': Math.round(r.load.modelsLoaded),
    'total MB': (r.load.bytes / 1048576).toFixed(2),
    'GLB MB': (r.load.glbBytes / 1048576).toFixed(2),
    'heap MB load/end': `${f1(r.load.heapMB)} / ${f1(r.heapEndMB)}`,
    'GPU memory MB (textures + renderbuffers)': `${f0(r.gpuMemory.textures / 1048576)} + ${f0(r.gpuMemory.renderbuffers / 1048576)}`,
  })),
);
for (const phase of ['menu', 'play']) {
  console.log(`\n${phase} (JS, GPU, draws, tris and actor passes are over frames that drew)`);
  console.table(
    results.map((r) => {
      const s = r.phases[phase]!;
      return {
        profile: r.profile,
        fps: f1(s.fps),
        'drew %': f1(s.drawnShare * 100),
        'frame ms p50/p95/p99/max': `${f1(s.dtP50)} / ${f1(s.dtP95)} / ${f1(s.dtP99)} / ${f1(s.dtMax)}`,
        'dropped %': f1(s.janky * 100),
        'JS ms p50/p95': `${f1(s.jsP50)} / ${f1(s.jsP95)}`,
        'GPU ms p50/p95': `${f1(s.gpuP50)} / ${f1(s.gpuP95)}`,
        'draws p50/max': `${f0(s.drawsP50)} / ${s.drawsMax}`,
        'tris p50/max': `${f0(s.trisP50)} / ${Math.round(s.trisMax)}`,
        'actor passes p50/max': `${f0(s.blitsP50)} / ${s.blitsMax}`,
        'hitches >50ms (with shader link)': `${s.hitches} (${s.hitchesWithLink})`,
        'long tasks': s.longtasks,
        'programs linked': s.programsLinked,
      };
    }),
  );
}
console.log(
  '\nfight (the play phase until the picture stands still: the bot has lost; work per second of it)' +
    (fixed ? '\nfixed step: the same fight on every run, so frames and totals repeat exactly' : ''),
);
console.table(
  results.map((r) => {
    const s = r.phases.fight!;
    return {
      profile: r.profile,
      seconds: f1(s.seconds),
      'frames (drawn)': `${s.frames} (${s.drawnFrames})`,
      'drew %': f1(s.drawnShare * 100),
      'frame ms p95/max': `${f1(s.dtP95)} / ${f1(s.dtMax)}`,
      'JS ms per s': f1(s.jsPerS),
      'GPU ms per s': f1(s.gpuPerS),
      'draw calls per s': f0(s.drawsPerS),
      'draw calls / triangles / actor passes, total': `${s.drawsTotal} / ${s.trisTotal} / ${s.blitsTotal}`,
      'JS ms p50/p95': `${f1(s.jsP50)} / ${f1(s.jsP95)}`,
      'GPU ms p50/p95': `${f1(s.gpuP50)} / ${f1(s.gpuP95)}`,
      'actor passes p50/max': `${f0(s.blitsP50)} / ${s.blitsMax}`,
      'hitches >50ms (with shader link)': `${s.hitches} (${s.hitchesWithLink})`,
      'programs linked': s.programsLinked,
    };
  }),
);
if (passes)
  for (const r of results) {
    console.log(`\nGPU time by render target, ${r.profile} (per drawn frame, menu and play together)`);
    console.table(
      r.passes.map((e) => ({
        target: e.target,
        'GPU ms/frame': e['GPU ms/frame'].toFixed(3),
        'segments/frame': e['segments/frame'].toFixed(1),
        'draws/frame': e['draws/frame'].toFixed(1),
      })),
    );
  }
const errors = results.flatMap((r) => r.errors);
if (errors.length) console.error(`page errors:\n${[...new Set(errors)].join('\n')}`);
console.log(`\nframes written to ${out}/<profile>.json`);
