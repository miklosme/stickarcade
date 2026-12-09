// Performance checks that need the dev build's hooks (src/shot.ts, window.stickarcadeSnapshot).
//
//   bun run perf:dev
//
// It starts the dev server and a headless Chrome (as `bun run game:shot` does) and measures:
//
// 1. Redundant redraws. The game steps its simulation at 30 Hz (assets.ts HZ) and the picture is a
//    function of the game state only, yet the canvas is redrawn on every animation frame. It plays
//    for 5 s and counts the animation frames whose tick (stickarcadeSnapshot().tick) is the same as
//    the frame before: each of those redraws a picture identical to the one on screen.
// 2. Atlas use. Which parts of the Original's six 2048x2048 atlas pages (public/assets/atlas-*.png)
//    the 3D game still draws; the game loads all six before its first frame and keeps them on the
//    GPU (96 MB). It imports the game's own render module in the page (the same module instance the
//    game uses) and wraps Batch.quad, the one method that draws from an Original atlas page, then
//    shows every UI screen and the scripted run of src/shot.ts at many ticks in the 3D look, and
//    lists each atlas page with the sprites drawn from it and the share of the page they cover.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

const root = resolve(import.meta.dir, '..');
const scratch = await mkdtemp(join(tmpdir(), 'perf-atlas-'));
const server = await createServer({
  root,
  configFile: false,
  plugins: [react()],
  cacheDir: `${scratch}/vite`,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 20000 + Math.floor(Math.random() * 20000), hmr: false, watch: null },
});
await server.listen();
const url = server.resolvedUrls!.local[0]!;
const chrome = Bun.spawn(
  [
    'google-chrome',
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${scratch}/chrome`,
    // the GPU: the redraw count needs the game drawing at the display's rate
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--use-angle=vulkan',
    '--enable-features=Vulkan',
    '--mute-audio',
    '--no-first-run',
    'about:blank',
  ],
  { stdout: 'ignore', stderr: 'ignore' },
);

try {
  let port = '';
  for (let i = 0; i < 200 && !port; i++) {
    await Bun.sleep(100);
    const f = Bun.file(`${scratch}/chrome/DevToolsActivePort`);
    if (await f.exists()) port = (await f.text()).split('\n')[0]!;
  }
  const targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as {
    type: string;
    webSocketDebuggerUrl: string;
  }[];
  const socket = new WebSocket(targets.find((p) => p.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((done) => (socket.onopen = done));
  let id = 0;
  const waiting = new Map<number, (v: any) => void>();
  socket.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  };
  const send = (method: string, params: object = {}) =>
    new Promise<any>((done) => {
      waiting.set(++id, done);
      socket.send(JSON.stringify({ id, method, params }));
    });
  const run = async (expression: string) => {
    const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (m.error || m.result.exceptionDetails)
      throw new Error(JSON.stringify(m.error ?? m.result.exceptionDetails.exception?.description));
    return m.result.result.value;
  };
  await send('Emulation.setDeviceMetricsOverride', {
    width: 853,
    height: 480,
    deviceScaleFactor: 1,
    mobile: false,
  });
  // high score 5000: no tutorial (engine.ts start())
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `localStorage.setItem('stickarcade.highscores.v1', JSON.stringify([{ name: 'perf', score: 5000 }]))`,
  });
  await send('Page.navigate', { url });
  for (let i = 0; !(await run('!!window.stickarcadeShot && !!window.stickarcadeSnapshot')); i++) {
    if (i > 300) throw new Error('The game did not start');
    await Bun.sleep(100);
  }
  // --- 1. redundant redraws, in real play
  await Bun.sleep(2000);
  for (const type of ['keyDown', 'keyUp'])
    await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await Bun.sleep(4000);
  const redraws = await run(`new Promise((done) => {
    const ticks = [];
    const start = performance.now();
    const step = () => {
      ticks.push(stickarcadeSnapshot().tick);
      if (performance.now() - start < 5000) requestAnimationFrame(step);
      else done({ frames: ticks.length, same: ticks.filter((t, i) => i > 0 && t === ticks[i - 1]).length,
        ticks: ticks[ticks.length - 1] - ticks[0] });
    };
    requestAnimationFrame(step);
  })`);
  console.log(
    `Redundant redraws: ${redraws.same} of ${redraws.frames} animation frames in 5 s showed the same tick as the frame before ` +
      `(${((redraws.same / redraws.frames) * 100).toFixed(0)}%; ${redraws.ticks} ticks advanced, ${(redraws.ticks / 5).toFixed(1)} per second)`,
  );

  // --- 2. atlas use
  await run(`(async () => {
    const { Batch } = await import('/src/game/render.ts');
    const used = window.__atlasUse = new Map();
    let current = '?';
    const sprite = Batch.prototype.sprite, text = Batch.prototype.text, quad = Batch.prototype.quad;
    Batch.prototype.sprite = function (name, ...rest) { const was = current; current = name; try { return sprite.call(this, name, ...rest); } finally { current = was; } };
    Batch.prototype.text = function (value, x, y, font = 'digits', ...rest) { const was = current; current = 'font:' + font; try { return text.call(this, value, x, y, font, ...rest); } finally { current = was; } };
    Batch.prototype.quad = function (region, ...rest) {
      if (region && !this.original) used.set(region.page + ':' + region.x + ':' + region.y, { page: region.page, w: region.w, h: region.h, name: current });
      return quad.call(this, region, ...rest);
    };
  })()`);
  const screens = [
    'menu',
    'pause',
    'scores',
    'name-entry',
    'hud-main',
    'hud-powerups',
    'tutorial-swipe-left',
    'tutorial-swipe-right',
    'tutorial-punch',
    'tutorial-kick',
  ];
  for (const s of screens)
    for (const variant of ['touch', 'keyboard'])
      await run(
        `stickarcadeShot.ui(${JSON.stringify(s)}, ${JSON.stringify(variant)}); stickarcadeShot.settle()`,
      );
  for (let tick = 100; tick <= 4000; tick += 100)
    await run(`stickarcadeShot.live(${tick}); stickarcadeShot.settle()`);
  const used = (await run(`[...__atlasUse.values()]`)) as {
    page: number;
    w: number;
    h: number;
    name: string;
  }[];
  const pages = new Map<number, { area: number; names: Set<string> }>();
  for (const u of used) {
    const p = pages.get(u.page) ?? { area: 0, names: new Set() };
    p.area += u.w * u.h;
    p.names.add(u.name);
    pages.set(u.page, p);
  }
  console.table(
    [0, 1, 2, 3, 4, 5].map((page) => {
      const p = pages.get(page);
      return {
        page: `atlas-${page}.png`,
        'share of page drawn': p ? `${((p.area / (2048 * 2048)) * 100).toFixed(1)}%` : '0%',
        sprites: p ? [...p.names].sort().join(' ') : '-',
      };
    }),
  );
  const total = [...pages.values()].reduce((s, p) => s + p.area, 0);
  console.log(
    `drawn from the Original's atlases: ${(total / 1e6).toFixed(2)} Mpx of ${((6 * 2048 * 2048) / 1e6).toFixed(1)} Mpx ` +
      `(${((total / (6 * 2048 * 2048)) * 100).toFixed(1)}%); would fit one ${Math.pow(2, Math.ceil(Math.log2(Math.sqrt(total * 1.3))))}px page`,
  );
} finally {
  chrome.kill();
  await chrome.exited;
  await server.close();
  await rm(scratch, { recursive: true, force: true });
}
