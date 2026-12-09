// Render the composition (index.html) frame by frame in a headless Chrome.
//
//   bun brag-output/work/comp/render.ts --stills 0,45,120      -> stills/f_0000.jpg ...
//   bun brag-output/work/comp/render.ts --video [--from A --to B] [--out file.mp4]
//                                      [--poster N --poster-out file.jpg]   frame N replaces frame 0
//
// A static server gives the page brag-output/work/ at / and the repo at /repo/. Frames go to
// ffmpeg as JPEGs over a pipe; the soundtrack is muxed in when the whole video is rendered.
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, normalize } from 'node:path';

const here = import.meta.dir;
const work = resolve(here, '..');
const repo = resolve(here, '../../..');
const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : (args[i + 1] ?? '');
};
const W = 1920,
  H = 1080,
  FPS = 30;

const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname);
    const file = path.startsWith('/repo/')
      ? join(repo, normalize(path.slice(6)))
      : join(work, normalize(path === '/' ? '/comp/index.html' : path));
    if (!file.startsWith(repo)) return new Response('no', { status: 403 });
    const f = Bun.file(file);
    return (await f.exists()) ? new Response(f, { headers: { 'cache-control': 'no-store' } }) : new Response('missing', { status: 404 });
  },
});
const url = `http://127.0.0.1:${server.port}/comp/index.html`;

const scratch = await mkdtemp(join(tmpdir(), 'brag-render-'));
const chrome = Bun.spawn(
  [
    'google-chrome',
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${scratch}/chrome`,
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--force-color-profile=srgb',
    '--font-render-hinting=none',
    `--window-size=${W},${H}`,
    'about:blank',
  ],
  { stdout: 'ignore', stderr: 'ignore' },
);
const stop = async () => {
  chrome.kill();
  await chrome.exited;
  server.stop(true);
  await rm(scratch, { recursive: true, force: true });
};

async function openPage() {
  const portFile = Bun.file(`${scratch}/chrome/DevToolsActivePort`);
  let port = '';
  for (let i = 0; i < 200 && !port; i++) {
    await Bun.sleep(100);
    if (await portFile.exists()) port = (await portFile.text()).split('\n')[0]!;
  }
  if (!port) throw new Error('Chrome did not start');
  const pages = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as {
    type: string;
    webSocketDebuggerUrl: string;
  }[];
  const socket = new WebSocket(pages.find((p) => p.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = fail;
  });
  let id = 0;
  const waiting = new Map<number, { done: (v: any) => void; fail: (e: Error) => void }>();
  const errors: string[] = [];
  socket.onmessage = (event) => {
    const m = JSON.parse(String(event.data));
    if (m.method === 'Runtime.exceptionThrown')
      errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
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
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, run, errors };
}

try {
  const page = await openPage();
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await page.send('Page.navigate', { url });
  for (let i = 0; !(await page.run('typeof window.render === "function"')); i++) {
    if (i > 100) throw new Error(`The page did not load: ${page.errors.join('\n')}`);
    await Bun.sleep(100);
  }
  const total = (await page.run('window.FRAMES')) as number;
  const shot = async (frame: number | string) => {
    await page.run(`window.render(${JSON.stringify(frame)})`);
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
    return Buffer.from(data, 'base64');
  };

  const stills = opt('stills');
  if (stills !== undefined) {
    const dir = opt('dir') ?? `${here}/stills`;
    await mkdir(dir, { recursive: true });
    for (const raw of stills.split(',')) {
      const f = raw === 'poster' ? 'poster' : Number(raw);
      const name = typeof f === 'string' ? f : `f_${String(f).padStart(4, '0')}`;
      const file = `${dir}/${name}.jpg`;
      await Bun.write(file, await shot(f));
      console.log(file);
    }
  } else if (args.includes('--video')) {
    const from = Number(opt('from') ?? 0),
      to = Number(opt('to') ?? total);
    const out = resolve(opt('out') ?? `${here}/video.mp4`);
    const whole = from === 0 && to === total;
    const poster = opt('poster');
    const posterArg = poster === undefined ? undefined : poster === 'poster' ? 'poster' : Number(poster);
    const audio = `${work}/audio/soundtrack.wav`;
    const ff = Bun.spawn(
      [
        'ffmpeg', '-v', 'error', '-y',
        '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
        ...(whole ? ['-i', audio] : ['-ss', String(from / FPS), '-t', String((to - from) / FPS), '-i', audio]),
        '-map', '0:v', '-map', '1:a',
        // JPEG frames are full range; video players expect limited range
        '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-color_range', 'tv',
        '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p',
        '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
        '-r', String(FPS), '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-shortest', out,
      ],
      { stdin: 'pipe', stdout: 'inherit', stderr: 'inherit' },
    );
    const started = Date.now();
    for (let f = from; f < to; f++) {
      // the poster stands in for frame 0, so a player that shows the first frame shows the poster
      const jpeg = await shot(f === 0 && posterArg !== undefined ? posterArg : f);
      if (f === 0 && posterArg !== undefined) await Bun.write(resolve(opt('poster-out') ?? `${here}/poster.jpg`), jpeg);
      ff.stdin.write(jpeg);
      if ((f - from) % 150 === 0)
        console.log(`frame ${f}/${to}  ${(((Date.now() - started) / 1000) | 0)} s`);
    }
    await ff.stdin.end();
    if ((await ff.exited) !== 0) throw new Error('ffmpeg failed');
    console.log(out);
  }
  if (page.errors.length) console.error(`The page reported errors:\n${[...new Set(page.errors)].join('\n')}`);
} finally {
  await stop();
}
