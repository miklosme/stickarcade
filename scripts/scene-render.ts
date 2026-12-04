// Render the composed environment to a PNG the size of the concept frame
// (concept-art/renders/04-scenes/scene-environment, 1376 x 768), for side-by-side comparison.
//
//   bun run scene:render [out.png] [--2d] [--concept-plants] [--no-haze] [--size WxH] [--q key=value ...]
//
// It builds the scene widget (scripts/scene-widget.ts), opens it in headless Chrome in shot mode
// (?shot=WxH, see src/viewer/scene-widget.html) and saves the still the page draws, so the picture is
// exactly what the widget shows: the game's camera, the props, the greenery, the lights and the haze.
// Like the widget, the page loads three.js from jsDelivr, so it needs the network.
import { PNG } from 'pngjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};
const sizeArg = opt('--size');
const out = resolve(
  args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--size' && args[i - 1] !== '--q') ??
    `${root}/.cache/viewer/scene-environment.png`,
);

// The concept frame's size, unless asked for another.
let size = sizeArg;
if (!size) {
  const conceptPng = `${root}/concept-art/renders/04-scenes/scene-environment.png`;
  const c = PNG.sync.read(Buffer.from(await Bun.file(conceptPng).arrayBuffer()));
  size = `${c.width}x${c.height}`;
}
const [w, h] = size.split('x').map(Number);
if (!(w! > 0 && h! > 0)) throw new Error(`bad --size ${size}, want WxH`);

// 1. The widget page.
// its own page per run, so that several renders can run at once
const page = `${root}/.cache/viewer/scene-render-${process.pid}.html`;
const built = Bun.spawnSync(['bun', `${root}/scripts/scene-widget.ts`, page], { stderr: 'inherit' });
if (built.exitCode !== 0) throw new Error('scene-widget.ts failed');

// 2. Headless Chrome with the DevTools protocol on a free port.
const chrome =
  process.env.CHROME ??
  Bun.which('google-chrome') ??
  Bun.which('google-chrome-stable') ??
  Bun.which('chromium');
if (!chrome) throw new Error('no Chrome found; set CHROME to a Chrome or Chromium binary');
// Chrome puts a socket in its profile folder, and a socket path over 108 bytes fails
const profile = await mkdtemp(join(tmpdir().length > 60 ? '/tmp' : tmpdir(), 'scene-render-'));
const proc = Bun.spawn(
  [
    chrome,
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--enable-unsafe-swiftshader', // WebGL in software, the same on every machine
    '--use-angle=swiftshader',
    `--window-size=${w},${h}`,
    'about:blank',
  ],
  { stdout: 'ignore', stderr: 'ignore' },
);

try {
  const port = await waitFor(async () => {
    const f = Bun.file(join(profile, 'DevToolsActivePort'));
    return (await f.exists()) ? (await f.text()).split('\n')[0] : undefined;
  }, 'Chrome to start');
  const targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as {
    type: string;
    webSocketDebuggerUrl: string;
  }[];
  const ws = new WebSocket(targets.find((t) => t.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((res, rej) => ((ws.onopen = res), (ws.onerror = rej)));
  let next = 0;
  const pending = new Map<number, (r: any) => void>();
  const log: string[] = []; // the page's console, printed if the still never comes
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id !== undefined) pending.get(m.id)?.(m);
    else if (m.method === 'Runtime.consoleAPICalled')
      log.push(`${m.params.type}: ${m.params.args.map((a: any) => a.value ?? a.description).join(' ')}`);
    else if (m.method === 'Runtime.exceptionThrown')
      log.push(
        `exception: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`,
      );
  };
  const send = (method: string, params: object = {}) =>
    new Promise<any>((res) => {
      const id = ++next;
      pending.set(id, res);
      ws.send(JSON.stringify({ id, method, params }));
    });

  // 3. The page in shot mode; wait for its still.
  const q = new URLSearchParams({ shot: `${w}x${h}` });
  if (flag('--2d')) q.set('mode', '2d');
  if (flag('--concept-plants')) q.set('plants', 'concept');
  if (flag('--no-haze')) q.set('haze', '0');
  // --q key=value (repeatable): any other parameter of the page, e.g. the lighting trials
  args.forEach((a, i) => {
    if (a !== '--q') return;
    const [k, v] = (args[i + 1] ?? '').split('=');
    if (k && v !== undefined) q.set(k, v);
  });
  await send('Runtime.enable');
  await send('Page.navigate', { url: `file://${page}?${q}` });
  const shot: string = await waitFor(
    async () => {
      const r = await send('Runtime.evaluate', {
        expression: 'window.__shotError ? "error:" + window.__shotError : (window.__shot || "")',
        returnByValue: true,
      });
      const v = r.result?.result?.value as string | undefined;
      if (v?.startsWith('error:')) throw new Error(`the page failed: ${v.slice(6)}`);
      return v || undefined;
    },
    'the still',
    Number(process.env.SHOT_TIMEOUT ?? 180_000),
  ).catch((e) => {
    if (log.length) console.error(log.join('\n'));
    throw e;
  });
  ws.close();
  await Bun.write(out, Buffer.from(shot.slice(shot.indexOf(',') + 1), 'base64'));
  console.log(out, `${w}x${h}`);
} finally {
  proc.kill();
  await proc.exited;
  await rm(page, { force: true });
  await rm(profile, { recursive: true, force: true });
}

async function waitFor<T>(get: () => Promise<T | undefined>, what: string, ms = 30_000): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await get().catch((e) => {
      if (String(e).includes('the page failed')) throw e;
      return undefined;
    });
    if (v !== undefined) return v;
    await Bun.sleep(250);
  }
  throw new Error(`timed out waiting for ${what}`);
}
