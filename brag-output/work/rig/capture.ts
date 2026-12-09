// Driver script for Deliverable A (triptych layers) and Deliverable B (rig review page captures).
// Run from repo root: bun brag-output/work/rig/capture.ts
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { assets } from '../../../src/game/assets';
import { characters } from '../../../src/rig/characters';
import { rigOf } from '../../../src/rig/character';
import { STEP_HZ } from '../../../src/rig/timing';

const ROOT = resolve(import.meta.dir, '../../..');
const OUT = import.meta.dir;
const SIZE = 900;
const TARGET_SPAN = 780; // leaves >= 60 px margin on every side inside 900x900
const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1];
const runA = !onlyArg || onlyArg === 'a';
const runB = !onlyArg || onlyArg === 'b';

const ANIMATIONS = [
  's_stickman_kick',
  's_stickman_punch',
  's_stickman_run',
  's_skeleton_attack',
  's_oct_attack',
  's_sheep_run',
  's_bean_bite',
] as const;

interface Framing {
  zoom: number;
  ox: number;
  oy: number;
}

const magick = (...cmd: string[]) => {
  const p = Bun.spawnSync(['magick', ...cmd], { stderr: 'pipe' });
  if (p.exitCode !== 0) throw new Error(`magick failed (${cmd.slice(0, 6).join(' ')}): ${p.stderr.toString()}`);
};

async function launchChrome(scratch: string, useHardwareGl: boolean) {
  const dir = `${scratch}/chrome-${useHardwareGl ? 'hw' : 'sw'}`;
  await mkdir(dir, { recursive: true });
  const glFlags = useHardwareGl
    ? ['--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const proc = Bun.spawn(
    [
      'google-chrome',
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${dir}`,
      ...glFlags,
      '--hide-scrollbars',
      '--mute-audio',
      '--no-first-run',
      'about:blank',
    ],
    { stdout: 'ignore', stderr: 'ignore' },
  );

  const portFile = Bun.file(`${dir}/DevToolsActivePort`);
  let port = '';
  for (let i = 0; i < 150 && !port; i++) {
    await Bun.sleep(100);
    if (await portFile.exists()) port = (await portFile.text()).split('\n')[0]!;
  }
  if (!port) {
    proc.kill();
    await proc.exited;
    throw new Error('Chrome did not start');
  }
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
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
      errors.push(
        m.params.args
          .map((a: { value?: unknown; description?: string }) => a.value ?? a.description)
          .join(' '),
      );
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
  const run = async <T = any>(expression: string): Promise<T> => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails)
      throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value as T;
  };
  const close = async () => {
    try {
      socket.close();
    } catch {}
    proc.kill();
    await proc.exited;
  };
  return { send, run, errors, close };
}

function writeStraightRgbaPng(file: string, rgba: Buffer, width: number, height: number) {
  const png = new PNG({ width, height, colorType: 6, inputColorType: 6 });
  rgba.copy(png.data);
  return Bun.write(file, PNG.sync.write(png, { colorType: 6 }));
}

function decodeDataUrlPng(dataUrl: string): Buffer {
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) throw new Error('Expected PNG data URL');
  return Buffer.from(dataUrl.slice(prefix.length), 'base64');
}

// Compute sprite + rig game-pixel union bounds relative to sprite origin (0, 0).
const atlasPages = await Promise.all(
  assets.pages.map(async (p) => PNG.sync.read(Buffer.from(await Bun.file(`${ROOT}/public/${p}`).bytes()))),
);

function spriteAndRigBounds(spriteName: string) {
  const s = assets.sprites[spriteName]!;
  const ch = characters.find((c) => spriteName in c.rig.animations)!;
  const def = rigOf(ch, spriteName)!;
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const f of s.frames) {
    const page = atlasPages[f.page]!;
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++)
        if (page.data[((f.y + y) * page.width + f.x + x) * 4 + 3]! > 0) {
          minX = Math.min(minX, x - s.originX);
          maxX = Math.max(maxX, x + 1 - s.originX);
          minY = Math.min(minY, y - s.originY);
          maxY = Math.max(maxY, y + 1 - s.originY);
        }
  }
  for (const pose of ch.rig.animations[spriteName]!) {
    for (const [id, [x, y]] of Object.entries(pose)) {
      const r = Math.max(def.circles?.[id] ?? 0, 2.5);
      minX = Math.min(minX, x + 0.5 - s.originX - r);
      maxX = Math.max(maxX, x + 0.5 - s.originX + r);
      minY = Math.min(minY, y + 0.5 - s.originY - r);
      maxY = Math.max(maxY, y + 0.5 - s.originY + r);
    }
  }
  return { minX, maxX, minY, maxY };
}

const scratch = await mkdtemp(join(tmpdir(), 'rig-capture-'));

// If this git worktree has no local node_modules, resolve client packages from Bun's cache.
const pkgDir = (name: string) => dirname(require.resolve(`${name}/package.json`));
const needsAlias = !existsSync(`${ROOT}/node_modules`);
const threeDir = pkgDir('three');
const reactDir = pkgDir('react');
const reactDomDir = pkgDir('react-dom');
const schedulerDir = pkgDir('scheduler');
const extraAllow = needsAlias ? [threeDir, reactDir, reactDomDir, schedulerDir] : [];
const alias = needsAlias
  ? [
      { find: /^three\/addons\/(.*)/, replacement: `${threeDir}/examples/jsm/$1` },
      { find: /^three$/, replacement: `${threeDir}/build/three.module.js` },
      { find: /^react\/jsx-dev-runtime$/, replacement: `${reactDir}/jsx-dev-runtime.js` },
      { find: /^react\/jsx-runtime$/, replacement: `${reactDir}/jsx-runtime.js` },
      { find: /^react$/, replacement: `${reactDir}/index.js` },
      { find: /^react-dom\/client$/, replacement: `${reactDomDir}/client.js` },
      { find: /^react-dom$/, replacement: `${reactDomDir}/index.js` },
      { find: /^scheduler$/, replacement: `${schedulerDir}/index.js` },
    ]
  : undefined;

const server = await createServer({
  root: ROOT,
  configFile: false,
  plugins: [react()],
  cacheDir: `${scratch}/vite`,
  logLevel: 'error',
  resolve: alias ? { alias } : undefined,
  optimizeDeps: {
    entries: ['rig.html'],
    include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-dev-runtime', 'react/jsx-runtime'],
  },
  server: {
    host: '127.0.0.1',
    port: 22000 + Math.floor(Math.random() * 18000),
    hmr: false,
    watch: null,
    fs: { allow: [ROOT, ...extraAllow] },
  },
});
await server.listen();
const url = server.resolvedUrls!.local[0]!;

let chrome: Awaited<ReturnType<typeof launchChrome>> | null = null;

try {
  // Try hardware GL first, fall back to SwiftShader if WebGL init fails or times out.
  for (const hw of [true, false]) {
    try {
      console.log(`Starting headless Chrome (${hw ? 'hardware Vulkan/ANGLE' : 'SwiftShader'})...`);
      const c = await launchChrome(scratch, hw);
      await c.send('Runtime.enable');
      if (runA) {
        await c.send('Emulation.setDeviceMetricsOverride', {
          width: SIZE,
          height: SIZE,
          deviceScaleFactor: 1,
          mobile: false,
        });
        await c.send('Page.navigate', { url: `${url}brag-output/work/rig/capture.html` });
        let ready = false;
        for (let i = 0; i < 150; i++) {
          if (await c.run<boolean>('!!window.triptychCapture')) {
            ready = true;
            break;
          }
          await Bun.sleep(100);
        }
        if (!ready) {
          await c.close();
          throw new Error(`capture page did not initialize (errors: ${c.errors.join('; ')})`);
        }
        const glRenderer = await c.run<string>('window.triptychCapture.glRenderer');
        console.log(`WebGL ready (${hw ? 'HW' : 'SW'}): ${glRenderer}`);
      }
      chrome = c;
      break;
    } catch (err) {
      console.warn(`Chrome ${hw ? 'hardware GL' : 'SwiftShader'} failed:`, err);
      if (!hw) throw err;
    }
  }

  if (!chrome) throw new Error('Failed to start Chrome');

  // === DELIVERABLE A: Triptych layers ===
  if (runA) {
  console.log('\n=== DELIVERABLE A: Triptych layers ===');
  const animSummary: {
    sprite: string;
    count: number;
    framing: Framing;
    checkFrame: number;
    meta: Record<string, unknown>;
  }[] = [];

  for (const spriteName of ANIMATIONS) {
    const sprite = assets.sprites[spriteName]!;
    const ch = characters.find((c) => spriteName in c.rig.animations)!;
    const timing = ch.timing[spriteName]!;
    const count = sprite.frames.length;

    // 1. Measure union bounds across sprite, rig, AND rendered 3D model.
    const sr = spriteAndRigBounds(spriteName);
    const probe: Framing = { zoom: 2, ox: 450, oy: 650 };
    const mb = await chrome.run<{ minX: number; maxX: number; minY: number; maxY: number }>(
      `window.triptychCapture.measureModelBounds(${JSON.stringify(spriteName)}, ${JSON.stringify(probe)})`,
    );
    const mMinX = (mb.minX - probe.ox) / probe.zoom;
    const mMaxX = (mb.maxX + 1 - probe.ox) / probe.zoom;
    const mMinY = (mb.minY - probe.oy) / probe.zoom;
    const mMaxY = (mb.maxY + 1 - probe.oy) / probe.zoom;

    const minX = Math.min(sr.minX, mMinX) - 4;
    const maxX = Math.max(sr.maxX, mMaxX) + 4;
    const minY = Math.min(sr.minY, mMinY) - 4;
    const maxY = Math.max(sr.maxY, mMaxY, 0) + 4;

    const spanW = maxX - minX;
    const spanH = maxY - minY;
    const zoom = Math.max(1, Math.floor(Math.min(TARGET_SPAN / spanW, TARGET_SPAN / spanH)));
    const ox = Math.round(SIZE / 2 - ((minX + maxX) / 2) * zoom);
    const oy = Math.round(SIZE / 2 - ((minY + maxY) / 2) * zoom);
    const framing: Framing = { zoom, ox, oy };

    const dir = `${OUT}/layers/${spriteName}`;
    await mkdir(dir, { recursive: true });

    let worstPad = Infinity;
    for (let f = 0; f < count; f++) {
      const nn = String(f).padStart(2, '0');
      const [sp, rg, md] = [
        await chrome.run<{ pngDataUrl: string; bounds: any }>(
          `window.triptychCapture.renderSprite(${JSON.stringify(spriteName)}, ${f}, ${JSON.stringify(framing)})`,
        ),
        await chrome.run<{ pngDataUrl: string; bounds: any }>(
          `window.triptychCapture.renderRig(${JSON.stringify(spriteName)}, ${f}, ${JSON.stringify(framing)})`,
        ),
        await chrome.run<{ rgbaBase64: string; bounds: any }>(
          `window.triptychCapture.renderModel(${JSON.stringify(spriteName)}, ${f}, ${JSON.stringify(framing)})`,
        ),
      ];

      await Bun.write(`${dir}/sprite_${nn}.png`, decodeDataUrlPng(sp.pngDataUrl));
      await Bun.write(`${dir}/rig_${nn}.png`, decodeDataUrlPng(rg.pngDataUrl));
      await writeStraightRgbaPng(`${dir}/model_${nn}.png`, Buffer.from(md.rgbaBase64, 'base64'), SIZE, SIZE);

      for (const [label, b] of [
        ['sprite', sp.bounds],
        ['rig', rg.bounds],
        ['model', md.bounds],
      ] as const) {
        if (b.maxX < 0) throw new Error(`${spriteName} frame ${f} ${label} is empty!`);
        const pad = Math.min(b.minX, b.minY, SIZE - 1 - b.maxX, SIZE - 1 - b.maxY);
        if (pad < 4) throw new Error(`${spriteName} frame ${f} ${label} clips edge (min pad ${pad}px)!`);
        worstPad = Math.min(worstPad, pad);
      }
    }

    const hitFrames = (timing.events ?? []).filter((e) => e.kind === 'hit').map((e) => e.frame);
    const meta = {
      sprite: spriteName,
      character: ch.id,
      frameCount: count,
      imageSpeed: timing.speed,
      ticksPerFrame: +(1 / timing.speed).toFixed(4),
      stepHz: STEP_HZ,
      fps: +(STEP_HZ * timing.speed).toFixed(2),
      mode: timing.mode,
      alternate: !!ch.rig.alternate?.[spriteName],
      hitFrames,
      size: [SIZE, SIZE],
      pixelScale: zoom,
      originX: ox,
      groundY: oy,
      spriteSize: [sprite.width, sprite.height],
      spriteOrigin: [sprite.originX, sprite.originY],
      boundsGamePx: {
        minX: +minX.toFixed(1),
        maxX: +maxX.toFixed(1),
        minY: +minY.toFixed(1),
        maxY: +maxY.toFixed(1),
      },
      minEdgeMarginPx: worstPad,
      modelRenderer:
        'CastRenderer (src/game/cast.ts + src/game/cast-load.ts): orthographic side view, stage-painted sun key + hemisphere + stage PMREM env, per-material Fresnel rim, stylized cartoon metal on Skeleton, silhouette contour on Skeleton & Sheep, groundClip on Octopus, NeutralToneMapping + linear-to-sRGB after un-premultiplying alpha, Stickman game face expressions (angry/strain/deadpan)',
      rigRenderer: 'drawRig (src/rig/draw.ts) with sideColor near=#ff4f5e far=#3fa9ff center=#ffd23f',
      spriteRenderer:
        'drawSprite (src/rig/draw.ts) nearest-neighbor at integer pixelScale; Stickman tinted black (#000000) as in game',
    };
    await Bun.write(`${dir}/meta.json`, JSON.stringify(meta, null, 2) + '\n');

    // Pick a key action frame (first hit frame if present, else middle frame) for composite check.
    const checkFrame = hitFrames[0] ?? Math.floor(count / 2);
    const cnn = String(checkFrame).padStart(2, '0');
    magick(
      '-size',
      `${SIZE}x${SIZE}`,
      'xc:#6b6e73',
      `${dir}/model_${cnn}.png`,
      '-composite',
      '(',
      `${dir}/sprite_${cnn}.png`,
      '-alpha',
      'set',
      '-channel',
      'A',
      '-evaluate',
      'multiply',
      '0.5',
      '+channel',
      ')',
      '-composite',
      `${dir}/rig_${cnn}.png`,
      '-composite',
      `${OUT}/check-${spriteName}.png`,
    );

    animSummary.push({ sprite: spriteName, count, framing, checkFrame, meta });
    console.log(
      `  ${spriteName}: ${count} frames, zoom=${zoom}, origin=(${ox}, ${oy}), minMargin=${worstPad}px, check=frame ${checkFrame}`,
    );
  }

  // === Contact sheet: contact.jpg ===
  console.log('\n=== Building contact.jpg ===');
  const CELL = 160;
  const INNER_GAP = 4;
  const TRIPLET_GAP = 16;
  const ROW_LABEL_W = 220;
  const ROW_PAD = 14;
  const SAMPLES = 6;
  const rowImages: string[] = [];

  for (const { sprite, count } of animSummary) {
    const dir = `${OUT}/layers/${sprite}`;
    // 6 evenly spaced frame indices (for 4-frame run, cycle 0,1,2,3,0,1 so all 6 slots show motion)
    const indices =
      count < SAMPLES
        ? Array.from({ length: SAMPLES }, (_, i) => i % count)
        : Array.from({ length: SAMPLES }, (_, i) => Math.round((i * (count - 1)) / (SAMPLES - 1)));

    const tripletFiles: string[] = [];
    for (let sIdx = 0; sIdx < indices.length; sIdx++) {
      const f = indices[sIdx]!;
      const nn = String(f).padStart(2, '0');
      const tf = `${scratch}/trip-${sprite}-${sIdx}.png`;
      // Subtle medium-grey card (#4d525c) for sprite so pure black sprites are clearly visible on dark grey sheet
      magick(
        '(',
        '-size',
        `${CELL}x${CELL}`,
        'xc:#565b66',
        '(',
        `${dir}/sprite_${nn}.png`,
        '-resize',
        `${CELL}x${CELL}`,
        ')',
        '-composite',
        ')',
        '(',
        '-size',
        `${CELL}x${CELL}`,
        'xc:#23262d',
        '(',
        `${dir}/rig_${nn}.png`,
        '-resize',
        `${CELL}x${CELL}`,
        ')',
        '-composite',
        ')',
        '(',
        '-size',
        `${CELL}x${CELL}`,
        'xc:#23262d',
        '(',
        `${dir}/model_${nn}.png`,
        '-resize',
        `${CELL}x${CELL}`,
        ')',
        '-composite',
        ')',
        '-background',
        '#1b1e24',
        '-splice',
        `${INNER_GAP}x0+0+0`,
        '+append',
        '-chop',
        `${INNER_GAP}x0+0+0`,
        '-gravity',
        'South',
        '-background',
        '#1b1e24',
        '-splice',
        '0x20',
        '-fill',
        '#b8bec8',
        '-pointsize',
        '13',
        '-annotate',
        '+0+4',
        `f${nn} (sprite | rig | model)`,
        tf,
      );
      tripletFiles.push(tf);
    }

    const rowFile = `${scratch}/row-${sprite}.png`;
    const labelFile = `${scratch}/label-${sprite}.png`;
    magick(
      '-size',
      `${ROW_LABEL_W}x${CELL + 20}`,
      'xc:#1b1e24',
      '-gravity',
      'West',
      '-fill',
      '#e6eaf0',
      '-pointsize',
      '18',
      '-annotate',
      '+16-10',
      `${sprite}\n${count} frames`,
      labelFile,
    );
    magick(
      labelFile,
      ...tripletFiles.flatMap((tf) => ['-size', `${TRIPLET_GAP}x${CELL + 20}`, 'xc:#1b1e24', tf]),
      '+append',
      '-bordercolor',
      '#1b1e24',
      '-border',
      `12x${ROW_PAD / 2}`,
      rowFile,
    );
    rowImages.push(rowFile);
  }
  magick(...rowImages, '-append', '-quality', '92', `${OUT}/contact.jpg`);
  console.log(`  Wrote ${OUT}/contact.jpg`);
  } // end runA

  // === DELIVERABLE B: Real rig review page (rig.html) ===
  if (runB) {
  console.log('\n=== DELIVERABLE B: Real rig review page ===');
  await mkdir(`${OUT}/review/stickman-kick`, { recursive: true });
  await mkdir(`${OUT}/review/2x/stickman-kick`, { recursive: true });

  const waitFrames = () =>
    chrome!.run(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))',
    );

  const selectRigState = async (charIdx: number, animShortName: string, frameIdx: number) => {
    await chrome!.run(`(() => {
      const sel = document.querySelector('aside.side select');
      if (!sel) throw new Error('character select not found');
      if (Number(sel.value) !== ${charIdx}) {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, '${charIdx}');
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`);
    await waitFrames();
    await chrome!.run(`(() => {
      const btns = [...document.querySelectorAll('aside.side nav button')];
      const btn = btns.find(b => b.querySelector('.name')?.textContent?.trim() === ${JSON.stringify(animShortName)});
      if (!btn) throw new Error('anim button not found: ' + ${JSON.stringify(animShortName)});
      btn.click();
    })()`);
    await waitFrames();
    await chrome!.run(`(() => {
      const cells = [...document.querySelectorAll('.timeline button.cell')];
      const cell = cells[${frameIdx}];
      if (!cell) throw new Error('frame cell not found: ${frameIdx} of ' + cells.length);
      cell.click();
      // blur active button so focus ring does not distract in screenshot
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    })()`);
    await waitFrames();
  };

  for (const dpr of [1, 2] as const) {
    const baseDir = dpr === 1 ? `${OUT}/review` : `${OUT}/review/2x`;
    await chrome.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: dpr,
      mobile: false,
    });
    await chrome.send('Page.navigate', { url: `${url}rig.html` });
    // Wait for rig page DOM and sprite pages to finish loading (canvas drawn).
    for (let i = 0; i < 150; i++) {
      const ok = await chrome.run<boolean>(
        'Boolean(document.querySelector("aside.side select") && document.querySelector(".timeline button.cell"))',
      );
      if (ok) break;
      await Bun.sleep(100);
    }
    // Extra settle time for atlas PNG images to load & draw on canvas
    await Bun.sleep(600);
    await waitFrames();

    const snap = async (file: string) => {
      const { data } = await chrome!.send('Page.captureScreenshot', { format: 'png' });
      await Bun.write(file, Buffer.from(data, 'base64'));
    };

    // Stills: stickman (punch frame 6, hit frame), skeleton (attack frame 6, hit frame), octopus (attack frame 13, hit frame)
    await selectRigState(0, 'punch', 6);
    await snap(`${baseDir}/still-stickman.png`);
    await selectRigState(1, 'attack', 6);
    await snap(`${baseDir}/still-skeleton.png`);
    await selectRigState(2, 'attack', 13);
    await snap(`${baseDir}/still-octopus.png`);

    // Sequence: stickman kick, every frame 0..7
    const kickCount = assets.sprites.s_stickman_kick!.frames.length;
    for (let f = 0; f < kickCount; f++) {
      await selectRigState(0, 'kick', f);
      await snap(`${baseDir}/stickman-kick/f_${String(f).padStart(3, '0')}.png`);
    }
    console.log(`  Captured review stills (3) + stickman-kick (${kickCount} frames) at DPR=${dpr} -> ${baseDir}`);
  }
  } // end runB

  if (chrome.errors.length) {
    console.error('Page reported console/runtime errors:\n', [...new Set(chrome.errors)].join('\n'));
  }
} finally {
  if (chrome) await chrome.close();
  await server.close();
  await rm(scratch, { recursive: true, force: true });
}
