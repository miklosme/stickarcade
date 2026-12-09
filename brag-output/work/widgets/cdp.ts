// A headless Chrome page over CDP, with the T3 Code host's dark theme for the repo's widgets and,
// when asked, a virtual clock: time moves only when the capture steps it, so a recorded widget
// plays at exactly 30 frames a second.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const THEME = `:root { --font-sans: 'Ubuntu Sans', system-ui, sans-serif; --font-mono: 'Ubuntu Sans Mono', monospace;
  --foreground: #e8eaf0; --muted-foreground: #8b93a3; --border: #2c313c; --radius: 10px; --secondary: #20242d;
  --primary: #e8eaf0; --primary-foreground: #14161b; --ring: #6aa8ff; --background: #161618; --card: #1c1e23;
  --muted: #20242d; --accent: #20242d; --accent-foreground: #e8eaf0; --input: #2c313c; --destructive: #e5484d; }
  html, body { background: #161618; margin: 0; color: #e8eaf0; } body { padding: 14px; }`;

const CLOCK = `(() => {
  let vt = 0; let q = [];
  const realRaf = window.requestAnimationFrame.bind(window);
  window.__realRaf = realRaf;
  performance.now = () => vt;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
  window.__step = (ms) => { vt += ms; const c = q; q = []; for (const f of c) { try { f(vt); } catch (e) { console.error(e); } } };
})()`;

export async function withPage<T>(
  opts: { width: number; height: number; virtualClock?: boolean; timeoutMs?: number },
  body: (page: {
    send: (method: string, params?: object) => Promise<any>;
    run: (expression: string) => Promise<any>;
    frame: () => Promise<void>;
    shot: (file: string) => Promise<void>;
    resize: (height: number) => Promise<void>;
  }) => Promise<T>,
): Promise<T> {
  const scratch = await mkdtemp(join(tmpdir(), 'brag-widget-'));
  const chrome = Bun.spawn(
    [
      'google-chrome', '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${scratch}/chrome`,
      '--hide-scrollbars', '--mute-audio', '--no-first-run', '--force-color-profile=srgb',
      '--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist',
      '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', 'about:blank',
    ],
    { stdout: 'ignore', stderr: 'ignore' },
  );
  const kill = setTimeout(() => {
    console.error('timed out');
    chrome.kill();
    process.exit(1);
  }, opts.timeoutMs ?? 240_000);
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
    const resize = (height: number) =>
      send('Emulation.setDeviceMetricsOverride', { width: opts.width, height, deviceScaleFactor: 2, mobile: false });
    await resize(opts.height);
    if (opts.virtualClock) await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
    const raf = opts.virtualClock ? '__realRaf' : 'requestAnimationFrame';
    const frame = async () => {
      await run(`new Promise((r) => ${raf}(() => ${raf}(() => r(1))))`);
    };
    const shot = async (file: string) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await Bun.write(file, Buffer.from(data, 'base64'));
    };
    return await body({ send, run, frame, shot, resize });
  } finally {
    clearTimeout(kill);
    chrome.kill();
    await chrome.exited;
    await rm(scratch, { recursive: true, force: true });
  }
}
