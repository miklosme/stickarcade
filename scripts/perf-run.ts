// Measure the game as players get it: the production build, played by a bot in a headless Chrome,
// under several devices. Prints a table and writes every frame to JSON. PERFORMANCE.md explains
// the profiles, the metrics and how to read them.
//
//   bun run perf:run [--seconds N] [--seed N] [--out DIR] [--no-build] [--profile] [--passes] [profile ...]
//   bun run perf:run --cdp http://127.0.0.1:9222 --port 4173 [--seconds N]   (a real phone)
//
// Options:
//   --seed N      the seed of Math.random (default 12345): another seed brings other enemies
//   --passes      time each render target the frame draws into, not the frame as one (GPU only)
//   --profile     record a CPU profile of the play phase, on an unminified build
//   --cdp URL     do not start Chrome: open a tab in the browser whose DevTools endpoint is URL, and
//                 measure it as it is (profile "device", no emulation). PERFORMANCE.md has the
//                 adb steps for an Android phone; --port fixes the port the build is served on
//
// Profiles (default: all; see PROFILES):
//   desktop       GPU, 1280x720 at 1x
//   phone         GPU, 844x390 landscape at 3x (the game caps the canvas at 2x), touch device
//   phone-cpu4x   phone, with the CPU slowed 4x (a mid-range phone's JavaScript speed)
//   phone-cpu6x   phone, with the CPU slowed 6x (a low-end phone's JavaScript speed)
//   uncapped      GPU, 1280x720, vsync and the frame-rate limit off: frames per second show headroom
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
//   4. Math.random is seeded and a high score is put in localStorage, so the tutorial is skipped
//      and the run plays the same way each time (as far as frame timing allows)
//   5. records the title screen for 5 s, presses Enter, waits through the intro, then lets a bot
//      play for N seconds (default 60): it turns every 2 s and alternates punch and kick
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
const seconds = Number(opt('--seconds') ?? 60);
const seed = Number(opt('--seed') ?? 12345) | 0;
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
  'phone-cpu4x': { ...PHONE, cpu: 4, flags: GPU },
  'phone-cpu6x': { ...PHONE, cpu: 6, flags: GPU },
  uncapped: { ...DESKTOP, cpu: 1, flags: [...GPU, '--disable-gpu-vsync', '--disable-frame-rate-limit'] },
  software: { ...PHONE, cpu: 1, flags: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  /** --cdp: the device as it is, with no emulation. */
  device: { width: 0, height: 0, dpr: 0, mobile: true, cpu: 1, flags: [] },
};
const chosen = cdpUrl
  ? ['device']
  : asked.length
    ? asked
    : Object.keys(PROFILES).filter((p) => p !== 'device');
for (const name of chosen)
  if (!PROFILES[name]) throw new Error(`Unknown profile ${name}: ${Object.keys(PROFILES)}`);

/**
 * Runs in the page before any of its scripts. Counts the WebGL work of every animation frame and
 * times it. A frame is the work between two calls of the probe's own requestAnimationFrame loop.
 */
const PAGE_PROBE = (passes: boolean) =>
  `(() => {
  // a seeded Math.random (mulberry32), so every run meets the same enemies
  let seed = ${seed};
  Math.random = () => { let t = (seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // a high score of 5000 skips the tutorial (engine.ts start())
  try { localStorage.setItem('stickarcade.highscores.v1', JSON.stringify([{ name: 'perf', score: 5000 }])); } catch {}
  const P = window.__perf = { frames: [], recording: false, phase: '', info: {}, longtasks: [], firstDraw: 0 };
  const blank = () => ({ draws: 0, tris: 0, clears: 0, blits: 0, fbBinds: 0, programs: 0, uploads: 0, js: 0, gpu: null });
  let cur = blank();
  const proto = WebGL2RenderingContext.prototype;
  let gl = null, timer = null;
  // --passes: instead of one GPU query per frame, one per render target the frame draws into.
  // A render target is named by its framebuffer (fb0 is the canvas), its size and 'msaa' when
  // it has a multisampled renderbuffer; a segment that resolves MSAA with a blit is 'resolve'.
  const PASSES = __PASSES__;
  const fbIds = new Map(), fbInfo = { 0: { size: '', msaa: false } }, msaaRbs = new Set();
  let boundRb = null, drawFb = 0, seg = null;
  const segPending = [];
  P.passes = {};
  const segEnd = () => { if (seg) { gl.endQuery(timer.TIME_ELAPSED_EXT); segPending.push(seg); seg = null; } };
  const segBegin = (fb) => {
    if (!PASSES || !gl || !timer || !P.recording) return;
    seg = { q: gl.createQuery(), fb, draws: 0, resolve: false };
    gl.beginQuery(timer.TIME_ELAPSED_EXT, seg.q);
  };
  const fbId = (fb) => { if (!fb) return 0; if (!fbIds.has(fb)) { fbIds.set(fb, fbIds.size + 1); fbInfo[fbIds.size] = { size: '', msaa: false }; } return fbIds.get(fb); };
  if (PASSES) {
    const before = (name, fn) => { const orig = proto[name]; proto[name] = function (...a) { fn(a); return orig.apply(this, a); }; };
    before('bindFramebuffer', (a) => { if (a[0] === 0x8d40 || a[0] === 0x8ca9) { const id = fbId(a[1]); if (id !== drawFb || !seg) { segEnd(); drawFb = id; segBegin(id); } } });
    before('bindRenderbuffer', (a) => { boundRb = a[1]; });
    before('renderbufferStorageMultisample', (a) => { if (a[1] > 0 && boundRb) msaaRbs.add(boundRb); });
    before('framebufferRenderbuffer', (a) => { if (msaaRbs.has(a[3])) fbInfo[drawFb].msaa = true; });
    before('viewport', (a) => { fbInfo[drawFb].size = a[2] + 'x' + a[3]; });
    before('blitFramebuffer', () => { if (seg) seg.resolve = true; });
    for (const d of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'])
      before(d, () => { if (seg) seg.draws++; });
  }
  const TRI = (mode, count) => mode === 4 ? count / 3 : (mode === 5 || mode === 6) ? Math.max(0, count - 2) : 0;
  const wrap = (name, fn) => { const orig = proto[name]; proto[name] = function (...a) { fn(a); return orig.apply(this, a); }; };
  const firstDraw = () => { if (!P.firstDraw) P.firstDraw = performance.now(); };
  wrap('drawElements', (a) => { cur.draws++; cur.tris += TRI(a[0], a[1]); firstDraw(); });
  wrap('drawArrays', (a) => { cur.draws++; cur.tris += TRI(a[0], a[2]); firstDraw(); });
  wrap('drawElementsInstanced', (a) => { cur.draws++; cur.tris += TRI(a[0], a[1]) * a[4]; firstDraw(); });
  wrap('drawArraysInstanced', (a) => { cur.draws++; cur.tris += TRI(a[0], a[2]) * a[3]; firstDraw(); });
  wrap('clear', () => cur.clears++);
  wrap('blitFramebuffer', () => cur.blits++);
  wrap('bindFramebuffer', () => cur.fbBinds++);
  wrap('linkProgram', () => cur.programs++);
  wrap('texImage2D', () => cur.uploads++);
  wrap('texSubImage2D', () => cur.uploads++);
  wrap('texStorage2D', () => cur.uploads++);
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
    const s = performance.now();
    try { cb(t); } finally {
      cur.js += performance.now() - s;
      if (q) { gl.endQuery(timer.TIME_ELAPSED_EXT); pending.push({ q, counters: cur }); }
      if (PASSES && gl) segEnd();
    }
  });
  // Frames are cut by this loop. A frame's GPU time is the sum of its callbacks' queries.
  let last = 0;
  const loop = () => {
    const now = performance.now();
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
    if (P.recording && last) { cur.phase = P.phase; cur.t = now; cur.dt = now - last; P.frames.push(cur); }
    last = now;
    cur = blank();
    raf(loop);
  };
  raf(loop);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (P.recording) P.longtasks.push({ phase: P.phase, start: e.startTime, ms: e.duration }); })
    .observe({ type: 'longtask', buffered: false }); } catch {}
})();`.replace('__PASSES__', String(passes));

// --- the build, served --------------------------------------------------------------------------
// the build: minified as deployed, or unminified for --profile; not under --out, so runs share it
const dist = `${root}/.cache/perf/${profileCpu ? 'dist-unminified' : 'dist'}`;
await mkdir(out, { recursive: true });
if (!args.includes('--no-build')) {
  await build({
    root,
    configFile: `${root}/vite.config.ts`,
    logLevel: 'warn',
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
    /** The work of one second: it compares two builds that draw a different share of the frames. */
    seconds: durationS,
    jsPerS: frames.reduce((s, f) => s + f.js, 0) / durationS,
    // a drawn frame whose timer query gave no result counts with the mean of the others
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
    if (profileCpu) {
      const { profile } = await page.send('Profiler.stop');
      await Bun.write(`${out}/${name}.cpuprofile`, JSON.stringify(profile));
    }
    await Bun.sleep(300); // the last queries' results
    const data = await page.run(`({ frames: __perf.frames, longtasks: __perf.longtasks, passes: __perf.passes,
      heapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null })`);
    const frames = data.frames as Frame[];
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
    const fight = fightFrames(play);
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
      settings: p,
      load,
      heapEndMB: data.heapMB,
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
  '\nfight (the play phase until the picture stands still: the bot has lost; work per second of it)',
);
console.table(
  results.map((r) => {
    const s = r.phases.fight!;
    return {
      profile: r.profile,
      seconds: f1(s.seconds),
      'drew %': f1(s.drawnShare * 100),
      'frame ms p95/max': `${f1(s.dtP95)} / ${f1(s.dtMax)}`,
      'JS ms per s': f1(s.jsPerS),
      'GPU ms per s': f1(s.gpuPerS),
      'draw calls per s': f0(s.drawsPerS),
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
