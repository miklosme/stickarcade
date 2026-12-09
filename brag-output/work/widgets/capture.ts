// Capture the repo's real inline model preview (bun run viewer:widget <model>) being used:
// a cursor drags the model around, switches to wireframe and drags again.
//
//   bun brag-output/work/widgets/capture.ts [model=skeleton]
//
// Writes widgets/model-<model>/f_0000.png ... (1456 px wide, the 728 px page at 2x), cursor.json
// ([{x, y, down}] in CSS px of the page, one per frame) and meta.json ({width, height, frames}).
// The page gets a dark theme through the same CSS variables the T3 Code host gives it, and a
// shorter stage (430 px for 560 px) so the whole preview fits the thread in the video.
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '../../..');
const model = process.argv[2] ?? 'skeleton';
const out = `${import.meta.dir}/model-${model}`;
const FRAMES = 140,
  WIDTH = 728;
await mkdir(out, { recursive: true });

const scratch = await mkdtemp(join(tmpdir(), 'brag-widget-'));
const chrome = Bun.spawn(
  [
    'google-chrome', '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${scratch}/chrome`,
    '--hide-scrollbars', '--mute-audio', '--no-first-run', '--force-color-profile=srgb',
    '--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist',
    '--allow-file-access-from-files', 'about:blank',
  ],
  { stdout: 'ignore', stderr: 'ignore' },
);
const kill = setTimeout(() => {
  console.error('timed out');
  chrome.kill();
  process.exit(1);
}, 180_000);

try {
  const portFile = Bun.file(`${scratch}/chrome/DevToolsActivePort`);
  let port = '';
  for (let i = 0; i < 200 && !port; i++) {
    await Bun.sleep(100);
    if (await portFile.exists()) port = (await portFile.text()).split('\n')[0]!;
  }
  if (!port) throw new Error('Chrome did not start');
  const pages = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as any[];
  const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    ws.onopen = done;
    ws.onerror = fail;
  });
  let id = 0;
  const waiting = new Map<number, { done: (v: any) => void; fail: (e: Error) => void }>();
  ws.onmessage = (ev) => {
    const m = JSON.parse(String(ev.data));
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error) w.fail(new Error(m.error.message));
    else w.done(m.result);
  };
  const send = (method: string, params: object = {}) =>
    new Promise<any>((done, fail) => {
      waiting.set(++id, { done, fail });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const run = async (expression: string) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 700, deviceScaleFactor: 2, mobile: false });
  await send('Page.navigate', { url: `file://${root}/.cache/viewer/${model}.html` });
  for (let i = 0; ; i++) {
    if (i > 200) throw new Error('the model did not load');
    await Bun.sleep(100);
    if (await run(`!!document.getElementById('wv-stat')?.textContent`)) break;
  }
  // the host's theme, dark
  await run(`(() => {
    const s = document.createElement('style');
    s.textContent = \`:root { --font-sans: 'Ubuntu Sans', system-ui, sans-serif; --font-mono: 'Ubuntu Sans Mono', monospace;
      --foreground: #e8eaf0; --muted-foreground: #8b93a3; --border: #2c313c; --radius: 10px; --secondary: #20242d;
      --primary: #e8eaf0; --primary-foreground: #14161b; --ring: #6aa8ff; }
      html, body { background: #161618; margin: 0; } body { padding: 14px; } .wv-stage { height: 430px; }\`;
    document.head.append(s);
  })()`);
  const raf = () => run(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))`);
  await raf();
  const height = Math.ceil(await run(`document.querySelector('.wv').getBoundingClientRect().bottom + 14`));
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height, deviceScaleFactor: 2, mobile: false });
  for (let i = 0; i < 10; i++) await raf();
  const wire = (await run(
    `(() => { const r = document.getElementById('wv-wire').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  )) as [number, number];

  // the cursor's path: [frame, x, y, button down]; positions between keys are eased
  const keys: [number, number, number, boolean][] = [
    [0, 650, 400, false],
    [14, 470, 235, false],
    [15, 470, 235, true],
    [74, 230, 215, true],
    [75, 230, 215, false],
    [90, wire[0], wire[1], false],
    [93, wire[0], wire[1], true], // click: wireframe
    [95, wire[0], wire[1], false],
    [108, 260, 245, false],
    [109, 260, 245, true],
    [139, 440, 225, true],
  ];
  const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
  const at = (f: number) => {
    let i = keys.findIndex((k) => k[0] > f);
    if (i < 0) i = keys.length;
    const a = keys[Math.max(0, i - 1)]!,
      b = keys[Math.min(keys.length - 1, i)]!;
    const k = b[0] === a[0] ? 0 : ease((f - a[0]) / (b[0] - a[0]));
    return { x: a[1] + (b[1] - a[1]) * k, y: a[2] + (b[2] - a[2]) * k, down: a[3] };
  };
  const track: { x: number; y: number; down: boolean }[] = [];
  let down = false;
  for (let f = 0; f < FRAMES; f++) {
    const c = at(f);
    const mouse = (type: string) =>
      send('Input.dispatchMouseEvent', { type, x: c.x, y: c.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : down ? 1 : 0, clickCount: 1 });
    if (c.down && !down) {
      down = true;
      await mouse('mousePressed');
    } else if (!c.down && down) {
      await mouse('mouseReleased');
      down = false;
    } else await mouse('mouseMoved');
    await raf();
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    await Bun.write(`${out}/f_${String(f).padStart(4, '0')}.png`, Buffer.from(data, 'base64'));
    track.push({ x: +c.x.toFixed(1), y: +c.y.toFixed(1), down: c.down });
  }
  await Bun.write(`${out}/cursor.json`, JSON.stringify(track));
  await Bun.write(`${out}/meta.json`, JSON.stringify({ width: WIDTH * 2, height: height * 2, frames: FRAMES }));
  console.log(`${out}  ${FRAMES} frames, ${WIDTH * 2}x${height * 2}`);
} finally {
  clearTimeout(kill);
  chrome.kill();
  await chrome.exited;
  await rm(scratch, { recursive: true, force: true });
}
