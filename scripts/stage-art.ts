// Paint the source art of the Stage: run the jobs of stage/jobs.ts through the image model.
//
//   bun run stage:art [name ...] [--force]
//
// Each job writes stage/art/<name>.webp (lossless: the key colour must stay flat) and the prompt
// beside it. A finished piece is skipped unless --force is given. Needs the Vercel `ai` CLI on the
// PATH, AI_GATEWAY_API_KEY (Bun reads it from .env) and ImageMagick. STAGE.md has the rest.
import { PNG } from 'pngjs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { jobs, KEYS, OVERLAP, type Job } from '../stage/jobs';

const MODEL = 'google/gemini-nano-banana-2.1';
const root = resolve(import.meta.dir, '..');
const art = `${root}/stage/art`;
const cache = `${root}/.cache/stage`;
const args = process.argv.slice(2);
const force = args.includes('--force');
const names = args.filter((a) => !a.startsWith('--'));
await mkdir(art, { recursive: true });
await mkdir(cache, { recursive: true });

// 2K output: about 3.2 picture pixels to a game pixel, so a layer can be stored at twice game size.
const options = `${cache}/provider-options.json`;
await Bun.write(options, JSON.stringify({ google: { imageConfig: { imageSize: '2K' } } }));

/** The barn's layout card: the sprite at game size, its origin at the middle of the ground line. */
export const BARN_CARD = { w: 853, h: 480, x: 426, y: 380 };
async function barnCard() {
  const original = await Bun.file(`${root}/src/game/original.json`).json();
  const s = original.sprites.s_barn;
  const r = s.frames[0];
  const page = PNG.sync.read(
    Buffer.from(await Bun.file(`${root}/public/${original.pages[r.page]}`).arrayBuffer()),
  );
  const K = 2;
  const card = new PNG({ width: BARN_CARD.w * K, height: BARN_CARD.h * K });
  const [kr, kg, kb] = KEYS.blue.rgb;
  for (let i = 0; i < card.data.length; i += 4) card.data.set([kr, kg, kb, 255], i);
  for (let y = 0; y < r.h * K; y++)
    for (let x = 0; x < r.w * K; x++) {
      const si = ((r.y + ((y / K) | 0)) * page.width + r.x + ((x / K) | 0)) * 4;
      const a = page.data[si + 3]! / 255;
      const di = (((BARN_CARD.y - s.originY) * K + y) * card.width + (BARN_CARD.x - s.originX) * K + x) * 4;
      for (let c = 0; c < 3; c++)
        card.data[di + c] = Math.round(page.data[si + c]! * a + card.data[di + c]! * (1 - a));
    }
  const path = `${cache}/card-barn.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

/**
 * The layout card of the trees outside the frame: the first, fourth and fifth tree of bg_trees, at
 * game size, each at its own height above the ground line. TREE_CARD lists their columns in the
 * layer and where the card puts them.
 */
export const TREE_CARD = [
  { from: 62, to: 276, at: 40 },
  { from: 1178, to: 1287, at: 340 },
  { from: 1303, to: 1439, at: 540 },
];
async function treesCard() {
  const original = await Bun.file(`${root}/src/game/original.json`).json();
  const r = original.backgrounds.bg_trees;
  const page = PNG.sync.read(
    Buffer.from(await Bun.file(`${root}/public/${original.pages[r.page]}`).arrayBuffer()),
  );
  const K = 2;
  const card = new PNG({ width: 853 * K, height: 480 * K });
  const [kr, kg, kb] = KEYS.magenta.rgb;
  for (let i = 0; i < card.data.length; i += 4) card.data.set([kr, kg, kb, 255], i);
  for (const t of TREE_CARD)
    for (let y = 0; y < r.h * K; y++)
      for (let x = 0; x < (t.to - t.from + 1) * K; x++) {
        const si = ((r.y + ((y / K) | 0)) * page.width + r.x + t.from + ((x / K) | 0)) * 4;
        const a = page.data[si + 3]! / 255;
        const di = (y * card.width + t.at * K + x) * 4;
        for (let c = 0; c < 3; c++)
          card.data[di + c] = Math.round(page.data[si + c]! * a + card.data[di + c]! * (1 - a));
      }
  const path = `${cache}/card-trees.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

/**
 * The layout card of the two trees inside the Concept frame: bg_trees at the frame's camera
 * (columns 295..1148), on flat magenta, so the model repaints them from scratch at their exact
 * positions and heights instead of copying flat pixels from the frame.
 */
async function treesFrameCard() {
  const original = await Bun.file(`${root}/src/game/original.json`).json();
  const r = original.backgrounds.bg_trees;
  const page = PNG.sync.read(
    Buffer.from(await Bun.file(`${root}/public/${original.pages[r.page]}`).arrayBuffer()),
  );
  const K = 2;
  const x0 = 574 - ((574 * 0.5 - 8) | 0); // 295: frameX(0.5)
  const card = new PNG({ width: 853 * K, height: 480 * K });
  const [kr, kg, kb] = KEYS.magenta.rgb;
  for (let i = 0; i < card.data.length; i += 4) card.data.set([kr, kg, kb, 255], i);
  for (let y = 0; y < r.h * K; y++)
    for (let x = 0; x < 853 * K; x++) {
      const si = ((r.y + ((y / K) | 0)) * page.width + r.x + x0 + ((x / K) | 0)) * 4;
      const a = page.data[si + 3]! / 255;
      if (a <= 0) continue;
      const di = (y * card.width + x) * 4;
      for (let c = 0; c < 3; c++)
        card.data[di + c] = Math.round(page.data[si + c]! * a + card.data[di + c]! * (1 - a));
    }
  const path = `${cache}/card-trees-frame.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

/**
 * The layout card of the near bushes in the Concept frame: bg_smallbushes at the frame's camera
 * (columns 410..1263) on flat magenta, with the two narrow gaps bridged by a low base contour so
 * the strip stays continuous like the Concept frame, at its exact low height and straight base.
 */
async function bushesCard() {
  const original = await Bun.file(`${root}/src/game/original.json`).json();
  const r = original.backgrounds.bg_smallbushes;
  const page = PNG.sync.read(
    Buffer.from(await Bun.file(`${root}/public/${original.pages[r.page]}`).arrayBuffer()),
  );
  const K = 2;
  const x0 = 574 - ((574 * 0.3 - 8) | 0); // 410: frameX(0.3)
  const card = new PNG({ width: 853 * K, height: 480 * K });
  const [kr, kg, kb] = KEYS.magenta.rgb;
  for (let i = 0; i < card.data.length; i += 4) card.data.set([kr, kg, kb, 255], i);
  // Subtle low continuous bush base (rows 358..384) so narrow gaps in bg_smallbushes become low
  // rolling dips like the Concept frame rather than blank holes.
  for (let y = 358 * K; y < 384 * K; y++)
    for (let x = 0; x < 853 * K; x++) {
      const dip = 358 + Math.round(4 * Math.sin(x * 0.025) + 3 * Math.cos(x * 0.06));
      if (y >= dip * K) card.data.set([99, 116, 29, 255], (y * card.width + x) * 4);
    }
  for (let y = 0; y < r.h * K; y++)
    for (let x = 0; x < 853 * K; x++) {
      const si = ((r.y + ((y / K) | 0)) * page.width + r.x + x0 + ((x / K) | 0)) * 4;
      const a = page.data[si + 3]! / 255;
      if (a <= 0) continue;
      const di = (y * card.width + x) * 4;
      for (let c = 0; c < 3; c++)
        card.data[di + c] = Math.round(page.data[si + c]! * a + card.data[di + c]! * (1 - a));
    }
  const path = `${cache}/card-bushes.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

/**
 * The eight far cypress columns of the Concept frame (centre x, max width and top y in 853 x 480
 * game pixels; the first column is cut by the left edge), drawn as clean tapering silhouettes on
 * pure blue so the model repaints every column from scratch in their exact places and heights.
 */
export const CYPRESS_CARD = [
  { cx: 0, w: 35, top: 159 },
  { cx: 46, w: 43, top: 184 },
  { cx: 80, w: 23, top: 257 },
  { cx: 127, w: 57, top: 147 },
  { cx: 184, w: 46, top: 186 },
  { cx: 229, w: 29, top: 233 },
  { cx: 633, w: 34, top: 225 },
  { cx: 831, w: 45, top: 152 },
];
async function cypressesCard() {
  const K = 2;
  const W = 853 * K,
    H = 480 * K;
  const card = new PNG({ width: W, height: H });
  const [kr, kg, kb] = KEYS.blue.rgb;
  for (let i = 0; i < card.data.length; i += 4) card.data.set([kr, kg, kb, 255], i);
  const bottom = 374;
  for (const c of CYPRESS_CARD) {
    const h = bottom - c.top;
    for (let y = Math.round(c.top * K); y <= Math.round(bottom * K); y++) {
      const t = (y / K - c.top) / h; // 0 at tip, 1 at base
      // Mediterranean cypress profile: tapers smoothly to a soft tip at top, widest at ~0.78, gentle fullness at base
      const profile = t < 0.78 ? Math.pow(t / 0.78, 0.58) : 1 - 0.16 * Math.pow((t - 0.78) / 0.22, 2);
      const half = c.w * 0.5 * profile * K;
      const x0 = Math.max(0, Math.round(c.cx * K - half));
      const x1 = Math.min(W - 1, Math.round(c.cx * K + half));
      for (let x = x0; x <= x1; x++) card.data.set([176, 200, 183, 255], (y * W + x) * 4);
    }
  }
  const path = `${cache}/card-cypresses.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

/** An extension card: the `side` end of a finished piece, moved to the other side of the picture. */
async function extendCard(of: string, side: string) {
  const src = `${cache}/${of}.src.png`;
  await Bun.$`magick ${art}/${of}.webp ${src}`.quiet();
  const [w, h] = (await Bun.$`magick identify -format %w,%h ${src}`.text()).split(',').map(Number) as [
    number,
    number,
  ];
  const keep = Math.round(w * OVERLAP);
  // the backdrop as this piece has it, so the cut shows no step in the backdrop
  const backdrop = new TextDecoder()
    .decode(Bun.spawnSync(['magick', src, '-format', '%[pixel:p{3,3}]', 'info:']).stdout)
    .trim();
  const path = `${cache}/card-${of}-${side}.png`;
  const crop = side === 'right' ? `${keep}x${h}+${w - keep}+0` : `${keep}x${h}+0+0`;
  const at = side === 'right' ? '+0+0' : `+${w - keep}+0`;
  // spawned without a shell: the parentheses and braces are ImageMagick's
  const made = Bun.spawnSync([
    'magick',
    '-size',
    `${w}x${h}`,
    `xc:${backdrop}`,
    '(',
    src,
    '-crop',
    crop,
    '+repage',
    ')',
    '-geometry',
    at,
    '-composite',
    path,
  ]);
  if (made.exitCode !== 0) throw new Error(`magick failed: ${made.stderr.toString()}`);
  return path;
}

async function ref(rel: string) {
  if (rel === 'card:barn') return barnCard();
  if (rel === 'card:trees') return treesCard();
  if (rel === 'card:trees-frame') return treesFrameCard();
  if (rel === 'card:bushes') return bushesCard();
  if (rel === 'card:cypresses') return cypressesCard();
  if (rel.startsWith('extend:')) return extendCard(rel.split(':')[1]!, rel.split(':')[2]!);
  if (rel.endsWith('.webp')) return `${root}/${rel}`;
  const path = `${root}/${rel}`;
  // a fresh clone has only the WebP copy of a concept render
  return (await Bun.file(path).exists()) ? path : path.replace(/\.png$/, '.webp');
}

async function run(job: Job) {
  const target = `${art}/${job.name}.webp`;
  if (!force && (await Bun.file(target).exists())) return `skip ${job.name}`;
  const refs = await Promise.all(job.refs.map(ref));
  const png = `${cache}/${job.name}.raw.png`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    // stdin must be closed: the CLI waits on a piped stdin for prompt text
    const p = Bun.spawn(
      [
        'ai',
        'image',
        job.prompt,
        ...refs.flatMap((r) => ['-i', r]),
        '-m',
        MODEL,
        '--aspect-ratio',
        '16:9',
        '--provider-options',
        options,
        '-o',
        png,
        '--api',
        'generateText',
        '--no-preview',
        '--timeout',
        '200',
        '--max-retries',
        '0',
      ],
      { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
    );
    const [code, err] = await Promise.all([p.exited, new Response(p.stderr).text()]);
    if (code === 0 && (await Bun.file(png).exists())) {
      await Bun.$`magick ${png} -define webp:lossless=true ${target}`.quiet();
      await Bun.write(
        `${art}/${job.name}.prompt.txt`,
        `${job.prompt}\n\nrefs: ${job.refs.join(', ')}\nmodel: ${MODEL}, 16:9, 2K\n`,
      );
      return `ok   ${job.name}`;
    }
    console.error(
      `retry ${job.name} (${attempt}): ${err
        .split('\n')
        .filter((l) => !/Warning|trace-warnings/.test(l))
        .join(' ')
        .slice(0, 300)}`,
    );
  }
  return `FAIL ${job.name}`;
}

if (import.meta.main) {
  const queue = jobs.filter((j) => !names.length || names.includes(j.name));
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let j = queue.shift(); j; j = queue.shift()) console.log(await run(j));
    }),
  );
}
