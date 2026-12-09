/**
 * Deterministic frame-by-frame gameplay recorder for StickArcade 3D.
 *
 * Usage:
 *   bun brag-output/work/gameplay/record.ts --seed N --from A --to B --width 1920 --height 1080 --hud on|off --out DIR [--gl auto|vulkan|egl|swiftshader]
 *
 * Simulates ticks 0..A fast without photographing, then writes one JPEG (quality 92) per tick
 * A..B-1 as DIR/t_000123.jpg plus DIR/events.json.
 * Never modifies any tracked repo file: uses an in-memory Vite transform plugin to expose
 * per-tick stepping hooks and keep CastRenderer animation loops synchronized across skipped ticks.
 */
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { createServer, type Plugin } from 'vite';
import { meshoptGlbPlugin } from '../../../vite-meshopt-glb';
import type { TickEvent } from './page-driver';

const root = resolve(import.meta.dir, '../../..');

/**
 * In a git worktree without its own node_modules, locate the main repo's directory so Vite can
 * resolve dependencies cleanly without writing node_modules into the worktree.
 */
function findFallbackRepoRoot(): string | null {
  if (existsSync(join(root, 'node_modules', 'three'))) return null;
  const gitFile = join(root, '.git');
  if (!existsSync(gitFile)) return null;
  try {
    const text = readFileSync(gitFile, 'utf8').trim();
    const m = /^gitdir:\s*(.+)$/m.exec(text);
    if (!m) return null;
    const gitDir = resolve(root, m[1]!.trim());
    // gitDir is typically <mainRepo>/.git/worktrees/<name>
    const candidate = resolve(gitDir, '../../..');
    if (existsSync(join(candidate, 'node_modules', 'three'))) return candidate;
  } catch {
    // ignore
  }
  return null;
}

const fallbackRepoRoot = findFallbackRepoRoot();

// --- CLI parsing --------------------------------------------------------------------------------
function parseArgs(argv: string[]) {
  const map = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    if (k.startsWith('--')) {
      const v = argv[i + 1];
      if (!v || v.startsWith('--')) {
        console.error(`Missing value for ${k}`);
        process.exit(1);
      }
      map.set(k.slice(2), v);
      i++;
    }
  }
  const seed = Number(map.get('seed') ?? 52);
  const from = Number(map.get('from') ?? 0);
  const to = Number(map.get('to') ?? 3600);
  const width = Number(map.get('width') ?? 1920);
  const height = Number(map.get('height') ?? 1080);
  const hudStr = (map.get('hud') ?? 'on').toLowerCase();
  const hud = hudStr === 'on' || hudStr === 'true' || hudStr === '1';
  const out = resolve(map.get('out') ?? resolve(import.meta.dir, 'run'));
  const glMode = (map.get('gl') ?? 'auto').toLowerCase() as 'auto' | 'vulkan' | 'egl' | 'swiftshader';

  if (!Number.isInteger(seed) || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from) {
    console.error(`Invalid range/seed: seed=${seed}, from=${from}, to=${to}`);
    process.exit(1);
  }
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 180) {
    console.error(`Invalid resolution: ${width}x${height}`);
    process.exit(1);
  }
  return { seed, from, to, width, height, hud, out, glMode };
}

// --- In-memory Vite plugin (zero disk edits to tracked repo files) ------------------------------
function recorderPlugin(): Plugin {
  const fallbackAnchor = fallbackRepoRoot ? join(fallbackRepoRoot, 'package.json') : null;
  return {
    name: 'stickarcade-recorder-hooks',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!fallbackAnchor) return null;
      if (source.startsWith('.') || source.startsWith('/') || source.startsWith('\0') || source.startsWith('virtual:'))
        return null;
      const direct = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (direct) return direct;
      return this.resolve(source, fallbackAnchor, { ...options, skipSelf: true });
    },
    transform(code, id) {
      const cleanId = id.split('?')[0]!;
      // 1. Expose internal handles from src/shot.ts
      if (cleanId.endsWith('/src/shot.ts')) {
        const needle = '  return {\n    stage(scene) {';
        if (!code.includes(needle)) throw new Error('Unexpected src/shot.ts structure');
        return code.replace(
          needle,
          `  return {\n    _recorder: { game, shot, observe, seeded, stagedFaces, getExpression: () => (window as any).__stickarcadeFaceExpr?.() ?? 'deadpan' },\n    stage(scene) {`,
        );
      }
      // 2. Keep CastRenderer.loops synchronized in observe(g) and expose faceDirector.expression
      if (cleanId.endsWith('/src/game/render.ts')) {
        const needle = '  observe(g: Game) {\n    this.plankTracker.observe(g);\n    // the face has timed expressions too: a scripted run of `game:shot` is watched tick by tick\n    this.face = this.faceDirector.update(g);\n  }';
        if (!code.includes(needle)) throw new Error('Unexpected src/game/render.ts observe() structure');
        return code.replace(
          needle,
          `  observe(g: Game) {
    this.plankTracker.observe(g);
    this.face = this.faceDirector.update(g);
    (window as any).__stickarcadeFaceExpr = () => this.faceDirector.expression;
    (this.castRenderer as any).observeLoops?.(g, this.cast);
  }`,
        );
      }
      // 3. Add observeLoops() to CastRenderer in src/game/cast.ts
      if (cleanId.endsWith('/src/game/cast.ts')) {
        const needle = '  private loopOf(actor: Actor | null, sprite: string, pos: number): number {';
        if (!code.includes(needle)) throw new Error('Unexpected src/game/cast.ts loopOf() structure');
        return code.replace(
          needle,
          `  observeLoops(g: { actors: Actor[] }, library: CastLibrary | null) {
    if (!library) return;
    for (const e of g.actors) {
      if (!e.visible || !e.alive || e.kind === 'float' || !e.sprite) continue;
      const entry = library.bySprite.get(e.sprite);
      if (!entry?.anim) continue;
      const pos = Math.max(0, e.frame) % entry.anim.count;
      this.loopOf(e, e.sprite, pos);
    }
  }
  private loopOf(actor: Actor | null, sprite: string, pos: number): number {`,
        );
      }
      // 4. Fill exact 100vw x 100vh without the 0.75px/1.5px letterbox sliver caused by VIEW_WIDTH=853 vs 853.33
      if (cleanId.endsWith('/src/style.css')) {
        return `${code}\n.game { width: 100vw !important; height: 100vh !important; }\n`;
      }
      return null;
    },
  };
}

// --- Chrome / CDP helper ------------------------------------------------------------------------
interface GlProfile {
  name: string;
  flags: string[];
  requireHardware: boolean;
}

const GL_PROFILES: Record<string, GlProfile> = {
  egl: {
    name: 'angle-gl-egl',
    flags: [
      '--use-gl=angle',
      '--use-angle=gl-egl',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--enable-webgl',
      '--enable-unsafe-webgpu',
    ],
    requireHardware: true,
  },
  vulkan: {
    name: 'angle-vulkan',
    flags: [
      '--use-gl=angle',
      '--use-angle=vulkan',
      '--enable-features=Vulkan',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--enable-webgl',
    ],
    requireHardware: true,
  },
  swiftshader: {
    name: 'swiftshader',
    flags: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    requireHardware: false,
  },
};

async function launchChrome(
  scratch: string,
  profile: GlProfile,
  url: string,
  width: number,
  height: number,
) {
  const userDir = `${scratch}/chrome-${profile.name}`;
  const chrome = Bun.spawn(
    [
      'google-chrome',
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDir}`,
      ...profile.flags,
      '--hide-scrollbars',
      '--mute-audio',
      '--no-first-run',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      'about:blank',
    ],
    { stdout: 'ignore', stderr: 'ignore' },
  );

  const stopChrome = async () => {
    chrome.kill();
    await chrome.exited;
  };

  try {
    const portFile = Bun.file(`${userDir}/DevToolsActivePort`);
    let port = '';
    for (let i = 0; i < 150 && !port; i++) {
      await Bun.sleep(100);
      if (await portFile.exists()) port = (await portFile.text()).split('\n')[0]!;
    }
    if (!port) throw new Error(`Chrome (${profile.name}) did not open DevToolsActivePort`);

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

    await send('Runtime.enable');
    // Use CSS viewport = target width x height and deviceScaleFactor = 1 so <Canvas dpr={[1, 2]}>
    // never caps the backing buffer resolution (works natively at both 1920x1080 and 3840x2160).
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await send('Page.navigate', { url });

    // Wait for window.stickarcadeShot and canvas resized to target resolution
    for (
      let i = 0;
      !(await run<boolean>(
        `!!window.stickarcadeShot && (() => { const c = document.querySelector("canvas"); return !!c && c.width === ${width} && c.height === ${height}; })()`,
      ));
      i++
    ) {
      if (i > 200) throw new Error(`Game/canvas did not initialize at ${width}x${height} under ${profile.name}: ${errors.join('; ')}`);
      await Bun.sleep(100);
    }

    // Import page driver module through Vite
    await run(`(async () => { window.__driver = await import('/brag-output/work/gameplay/page-driver.ts'); })()`);
    const glInfo = await run<{ renderer: string; vendor: string; width: number; height: number }>(
      `window.__driver.getGlInfo()`,
    );

    const isSoftware = /swiftshader|llvmpipe|software/i.test(glInfo.renderer);
    if (profile.requireHardware && (isSoftware || glInfo.renderer === 'no-gl')) {
      throw new Error(`Profile ${profile.name} fell back to non-hardware renderer: ${glInfo.renderer}`);
    }

    return { send, run, errors, glInfo, profile, stopChrome };
  } catch (err) {
    await stopChrome();
    throw err;
  }
}

// --- Main ---------------------------------------------------------------------------------------
const opts = parseArgs(process.argv.slice(2));
const scratch = await mkdtemp(join(tmpdir(), 'stickarcade-rec-'));

const server = await createServer({
  root,
  configFile: false,
  plugins: [react(), meshoptGlbPlugin(), recorderPlugin()],
  cacheDir: `${scratch}/vite`,
  logLevel: 'error',
  resolve: fallbackRepoRoot
    ? {
        dedupe: ['react', 'react-dom', 'three', '@react-three/fiber'],
        alias: [
          { find: /^three$/, replacement: join(fallbackRepoRoot, 'node_modules/three') },
          { find: /^three\/addons\/(.*)$/, replacement: join(fallbackRepoRoot, 'node_modules/three/examples/jsm/$1') },
          { find: /^three\/(.*)$/, replacement: join(fallbackRepoRoot, 'node_modules/three/$1') },
          { find: /^react$/, replacement: join(fallbackRepoRoot, 'node_modules/react') },
          { find: /^react\/(.*)$/, replacement: join(fallbackRepoRoot, 'node_modules/react/$1') },
          { find: /^react-dom$/, replacement: join(fallbackRepoRoot, 'node_modules/react-dom') },
          { find: /^react-dom\/(.*)$/, replacement: join(fallbackRepoRoot, 'node_modules/react-dom/$1') },
          { find: /^@react-three\/fiber$/, replacement: join(fallbackRepoRoot, 'node_modules/@react-three/fiber') },
        ],
      }
    : undefined,
  server: {
    host: '127.0.0.1',
    port: 22000 + Math.floor(Math.random() * 20000),
    hmr: false,
    watch: null,
    fs: fallbackRepoRoot ? { allow: [root, fallbackRepoRoot] } : undefined,
  },
});
await server.listen();
const url = server.resolvedUrls!.local[0]!;

let session: Awaited<ReturnType<typeof launchChrome>> | null = null;

try {
  await mkdir(opts.out, { recursive: true });

  const candidates: GlProfile[] =
    opts.glMode === 'auto'
      ? [GL_PROFILES.egl!, GL_PROFILES.vulkan!, GL_PROFILES.swiftshader!]
      : [GL_PROFILES[opts.glMode]!];

  let lastErr: unknown = null;
  for (const profile of candidates) {
    try {
      session = await launchChrome(scratch, profile, url, opts.width, opts.height);
      break;
    } catch (e) {
      lastErr = e;
      console.error(`[gl] ${profile.name} unavailable: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (!session) throw lastErr ?? new Error('Failed to start Chrome');

  const { send, run, errors, glInfo, profile } = session;
  console.log(
    `[rec] backend=${profile.name} renderer="${glInfo.renderer}" canvas=${glInfo.width}x${glInfo.height} target=${opts.width}x${opts.height}`,
  );
  if (glInfo.width !== opts.width || glInfo.height !== opts.height) {
    throw new Error(`Canvas size mismatch: got ${glInfo.width}x${glInfo.height}, expected ${opts.width}x${opts.height}`);
  }

  const t0 = performance.now();
  await run(`window.__driver.initRun(${opts.seed}, ${opts.hud})`);

  const events: TickEvent[] = [];
  if (opts.from > 0) {
    const skipT0 = performance.now();
    // Skip in chunks so we don't hit huge JSON payloads if needed
    let remaining = opts.from;
    while (remaining > 0) {
      const chunk = Math.min(remaining, 1000);
      await run(`window.__driver.skipTicks(${chunk}); true`);
      remaining -= chunk;
    }
    console.log(`[rec] skipped ticks 0..${opts.from - 1} in ${((performance.now() - skipT0) / 1000).toFixed(2)}s`);
  }

  const totalFrames = opts.to - opts.from;
  const capT0 = performance.now();
  for (let tick = opts.from; tick < opts.to; tick++) {
    const entry = await run<TickEvent>(`window.__driver.stepAndRender()`);
    events.push(entry);

    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    const file = join(opts.out, `t_${String(tick).padStart(6, '0')}.jpg`);
    await Bun.write(file, Buffer.from(data, 'base64'));

    const done = tick - opts.from + 1;
    if (done % 100 === 0 || done === totalFrames) {
      const elapsed = (performance.now() - capT0) / 1000;
      const spf = elapsed / done;
      const eta = spf * (totalFrames - done);
      console.log(
        `[rec] ${done}/${totalFrames} (tick ${tick}) | ${(spf * 1000).toFixed(1)} ms/frame (${(1 / spf).toFixed(1)} fps) | ETA ${eta.toFixed(1)}s`,
      );
    }
  }

  await Bun.write(join(opts.out, 'events.json'), JSON.stringify(events, null, 2));

  const totalCapSec = (performance.now() - capT0) / 1000;
  const totalSec = (performance.now() - t0) / 1000;
  console.log(
    `[rec] DONE: ${totalFrames} frames -> ${opts.out} | backend=${profile.name} ("${glInfo.renderer}") | ${(totalCapSec / totalFrames).toFixed(4)} s/frame | total ${totalSec.toFixed(2)}s`,
  );

  if (errors.length) {
    console.error(`[rec] Page reported errors:\n${[...new Set(errors)].join('\n')}`);
  }
} finally {
  if (session) await session.stopChrome();
  await server.close();
  await rm(scratch, { recursive: true, force: true });
}
