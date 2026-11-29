// Photograph a 3D model with headless Chrome, for agents modelling in
// src/models/creatures/: look at the PNG, read the numbers, fix, repeat.
//
//   bun scripts/model-shot.ts <id>                 a sheet of views + the silhouette numbers
//   bun scripts/model-shot.ts <id> --view front    one large view: game, front, quarter, back, far, top, face
//   bun scripts/model-shot.ts <id> --az 120 --el 20 --part head --wire
//
// Options for one view: --az/--el degrees (az 0 = game camera, 90 = looking at
// the face, 180 = far side), --part <name> frames one named part, --overlay
// sprite|silhouette (+ --opacity 0..1), --skeleton, --mask, --grid, --pxgrid,
// --wire, --mirror, --persp, --bg studio|game|dark|light, --size <px>.
// Any mode: --out <file.png>, --json (print the numbers as JSON).
//
// Output goes to .cache/models/<id>/; the sheet also writes its silhouette picture as sheet.diff.png. A dev server on MODELS_URL or
// http://localhost:5173 is reused; otherwise one is started for the run.
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
const id = args[0];
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const has = (name: string) => args.includes(`--${name}`);
if (!id || id.startsWith('--')) {
  console.error(
    'usage: bun scripts/model-shot.ts <id> [--view game|front|quarter|back|far|top|face] [--az n] [--el n] [--part name]\n' +
      '       [--overlay sprite|silhouette] [--opacity n] [--skeleton] [--mask] [--grid] [--pxgrid] [--wire]\n' +
      '       [--mirror] [--persp] [--bg studio|game|dark|light] [--size px] [--out file.png] [--json]',
  );
  process.exit(1);
}

const single = !!opt('view') || !!opt('az') || !!opt('el') || !!opt('part');
const query = new URLSearchParams({ shot: id });
for (const name of ['view', 'az', 'el', 'part', 'overlay', 'opacity', 'bg']) {
  const v = opt(name);
  if (v !== undefined) query.set(name, v);
}
if (single && !opt('view') && !opt('az') && !opt('el')) query.set('view', 'quarter');
for (const name of ['skeleton', 'mask', 'grid', 'pxgrid', 'wire', 'mirror', 'persp'])
  if (has(name)) query.set(name, '1');
const size = Number(opt('size') ?? (single ? 1200 : 1536));

const name = single
  ? [
      opt('view') ?? (opt('az') || opt('el') ? `az${opt('az') ?? 0}-el${opt('el') ?? 0}` : 'quarter'),
      opt('part'),
      opt('overlay'),
      has('wire') && 'wire',
      has('mirror') && 'mirror',
    ]
      .filter(Boolean)
      .join('-')
  : 'sheet';
const out = resolve(opt('out') ?? `${root}/.cache/models/${id}/${name}.png`);

// --- dev server ---------------------------------------------------------------
async function serves(base: string) {
  try {
    const r = await fetch(`${base}/models.html`, { signal: AbortSignal.timeout(1500) });
    return r.ok && (await r.text()).includes('/src/models/main.tsx');
  } catch {
    return false;
  }
}
let server: Bun.Subprocess | undefined;
let base = process.env.MODELS_URL?.replace(/\/$/, '') ?? 'http://localhost:5173';
if (!(await serves(base))) {
  if (process.env.MODELS_URL) throw new Error(`no model preview at ${base}`);
  const port = 5300 + Math.floor(Math.random() * 600);
  base = `http://localhost:${port}`;
  server = Bun.spawn(['bunx', 'vite', '--port', String(port), '--strictPort'], {
    cwd: root,
    stdout: 'ignore',
    stderr: 'inherit',
  });
  const deadline = Date.now() + 30_000;
  while (!(await serves(base))) {
    if (Date.now() > deadline) throw new Error('the Vite dev server did not start');
    await Bun.sleep(200);
  }
}

// --- headless Chrome over the DevTools protocol ---------------------------------
const candidates = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter((p): p is string => !!p);
let chromePath: string | undefined;
for (const p of candidates)
  if (await Bun.file(p).exists()) {
    chromePath = p;
    break;
  }
if (!chromePath) throw new Error('no Chrome found; set CHROME_PATH');

const profile = `${tmpdir()}/model-shot-${process.pid}-${Date.now()}`;
const chrome = Bun.spawn(
  [
    chromePath,
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--mute-audio',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-swiftshader',
    `--window-size=${size},${size}`,
    'about:blank',
  ],
  { stdout: 'ignore', stderr: 'pipe' },
);

let failed = false;
const cleanup = async () => {
  chrome.kill();
  server?.kill();
  await chrome.exited.catch(() => {});
  await Bun.$`rm -rf ${profile}`.quiet().nothrow();
};

try {
  // Chrome announces its DevTools socket on stderr.
  const wsUrl = await new Promise<string>((ok, no) => {
    const timer = setTimeout(() => no(new Error('Chrome did not start')), 20_000);
    (async () => {
      const decoder = new TextDecoder();
      let text = '';
      for await (const chunk of chrome.stderr as ReadableStream<Uint8Array>) {
        text += decoder.decode(chunk);
        const m = text.match(/DevTools listening on (ws:\/\/\S+)/);
        if (m) {
          clearTimeout(timer);
          ok(m[1]!);
          return;
        }
      }
      no(new Error(`Chrome exited before opening DevTools:\n${text}`));
    })();
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = () => no(new Error('could not connect to Chrome'));
  });
  let seq = 0;
  const pending = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  const pageErrors: string[] = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(String(e.data));
    if (msg.id) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p?.no(new Error(msg.error.message));
      else p?.ok(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      pageErrors.push(d.exception?.description ?? d.text);
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      pageErrors.push(msg.params.args.map((a: any) => a.value ?? a.description ?? '').join(' '));
    }
  };
  const send = (method: string, params: object = {}, sessionId?: string) =>
    new Promise<any>((ok, no) => {
      const n = ++seq;
      pending.set(n, { ok, no });
      ws.send(JSON.stringify({ id: n, method, params, sessionId }));
    });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method: string, params: object = {}) => send(method, params, sessionId);
  await page('Runtime.enable');
  await page('Page.enable');
  await page('Emulation.setDeviceMetricsOverride', {
    width: size,
    height: size,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page('Page.navigate', { url: `${base}/models.html?${query}` });

  const deadline = Date.now() + 45_000;
  let state: { ready: boolean; error?: string; info?: any } | undefined;
  while (Date.now() < deadline) {
    const r = await page('Runtime.evaluate', {
      expression: 'JSON.stringify(window.__shot ?? null)',
      returnByValue: true,
    });
    state = JSON.parse(r.result.value ?? 'null') ?? undefined;
    if (state?.ready) break;
    await Bun.sleep(150);
  }
  if (!state?.ready) {
    failed = true;
    console.error('The preview did not finish drawing within 45 s.');
  } else if (state.error) {
    failed = true;
    console.error(`The model failed:\n${state.error}`);
  }
  if (pageErrors.length) console.error(`Page errors:\n${[...new Set(pageErrors)].join('\n')}`);

  const shot = await page('Page.captureScreenshot', { format: 'png' });
  await mkdir(resolve(out, '..'), { recursive: true });
  await Bun.write(out, Buffer.from(shot.data, 'base64'));
  ws.close();

  const info = state?.info;
  if (info?.diffUrl) {
    // The silhouette comparison on its own, 3 px per sprite px.
    const diff = out.replace(/\.png$/, '.diff.png');
    await Bun.write(diff, Buffer.from(String(info.diffUrl).split(',')[1]!, 'base64'));
    info.diff = diff;
  }
  if (info) delete info.diffUrl;
  if (has('json')) console.log(JSON.stringify({ image: out, ...info }, null, 2));
  else {
    console.log(`image: ${out}`);
    if (info?.diff) console.log(`silhouette picture: ${info.diff}`);
    if (info) {
      const s = info.silhouette,
        pct = (v: number) => `${(v * 100).toFixed(1)}%`,
        box = (b: any) => (b ? `x ${b.left}..${b.right}, y ${b.top}..${b.bottom}` : 'empty');
      console.log(
        [
          `status: ${info.status} · notes: ${info.notes}`,
          `silhouette vs ${s.width}×${s.height} sprite frame (game view, per sprite px):`,
          `  outline match ${pct(s.filledIou)} (holes filled) · exact overlap ${pct(s.iou)}`,
          `  sprite covered ${pct(s.covered)} · model inside ${pct(s.inside)} (both with 1 px slack)`,
          `  sprite px ${s.spritePx}, bounds ${box(s.spriteBox)}`,
          `  model  px ${s.modelPx}, bounds ${box(s.modelBox)}`,
          `geometry: ${info.triangles} triangles · ${info.vertices} vertices · ${info.meshes} meshes · ${info.unnamedMeshes} unnamed`,
          `materials: ${info.materials.join(', ')}`,
          `size (x long, y tall, z deep): ${info.size.map((v: number) => v.toFixed(1)).join(' × ')}`,
          `bounds: x ${info.min[0].toFixed(1)}..${info.max[0].toFixed(1)}, y ${info.min[1].toFixed(1)}..${info.max[1].toFixed(1)}, z ${info.min[2].toFixed(1)}..${info.max[2].toFixed(1)}`,
          `parts (name · triangles):`,
          ...info.parts.map((p: string) => `  ${p}`),
        ].join('\n'),
      );
    }
  }
} finally {
  await cleanup();
}
process.exit(failed ? 1 : 0);
