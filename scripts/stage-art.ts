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
 * Origin of the approved pre-PR trees silhouette mask (`stage/masks/trees.webp`, 2778 x 718 at K=2)
 * in `trees` layer game coordinates.
 */
export const TREES_MASK_ORIGIN = { x: 62, y: 25 };

let treesMaskDecoded: Promise<PNG> | undefined;
function treesMask() {
  return (treesMaskDecoded ??= (async () => {
    const maskPng = `${cache}/mask-trees.png`;
    await Bun.$`magick ${root}/stage/masks/trees.webp ${maskPng}`.quiet();
    return PNG.sync.read(Buffer.from(await Bun.file(maskPng).arrayBuffer()));
  })());
}

/** Convert a pre-PR tree pixel into a flat matte template (terracotta trunk/branch vs ochre crown). */
function treeTemplateColour(r: number, g: number, b: number): [number, number, number] {
  return r - g > 38 || (r < 110 && g < 80 && b < 70) ? [166, 99, 67] : [182, 138, 48];
}

/**
 * The layout card of the trees outside the frame: the first, fourth and fifth trees of
 * `stage/masks/trees.webp`, at game size, converted to flat matte silhouette templates on magenta.
 */
export const TREE_CARD = [
  { from: 62, to: 276, at: 40 },
  { from: 1176, to: 1288, at: 340 },
  { from: 1298, to: 1451, at: 540 },
];
async function treesCard() {
  const K = 2;
  const mask = await treesMask();
  const card = new PNG({ width: 853 * K, height: 480 * K });
  const [kr, kg, kb] = KEYS.magenta.rgb;
  for (let i = 0; i < card.data.length; i += 4) card.data.set([kr, kg, kb, 255], i);
  for (const t of TREE_CARD)
    for (let y = 0; y < mask.height; y++) {
      const dy = TREES_MASK_ORIGIN.y * K + y;
      if (dy < 0 || dy >= card.height) continue;
      for (let x = 0; x < (t.to - t.from + 1) * K; x++) {
        const sx = (t.from - TREES_MASK_ORIGIN.x) * K + x;
        if (sx < 0 || sx >= mask.width) continue;
        const si = (y * mask.width + sx) * 4;
        if (mask.data[si + 3]! <= 128) continue;
        const dx = t.at * K + x;
        if (dx < 0 || dx >= card.width) continue;
        const col = treeTemplateColour(mask.data[si]!, mask.data[si + 1]!, mask.data[si + 2]!);
        card.data.set([col[0], col[1], col[2], 255], (dy * card.width + dx) * 4);
      }
    }
  const path = `${cache}/card-trees.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

/**
 * The layout card of the two trees inside the Concept frame: `stage/masks/trees.webp` at the
 * frame's camera (columns 295..1148), converted to flat matte silhouette templates on pure magenta.
 */
async function treesFrameCard() {
  const K = 2;
  const mask = await treesMask();
  const x0 = 574 - ((574 * 0.5 - 8) | 0); // 295: frameX(0.5)
  const card = new PNG({ width: 853 * K, height: 480 * K });
  const [kr, kg, kb] = KEYS.magenta.rgb;
  for (let i = 0; i < card.data.length; i += 4) card.data.set([kr, kg, kb, 255], i);
  for (let y = 0; y < mask.height; y++) {
    const dy = TREES_MASK_ORIGIN.y * K + y;
    if (dy < 0 || dy >= card.height) continue;
    for (let x = 0; x < 853 * K; x++) {
      const sx = (x0 - TREES_MASK_ORIGIN.x) * K + x;
      if (sx < 0 || sx >= mask.width) continue;
      const si = (y * mask.width + sx) * 4;
      if (mask.data[si + 3]! <= 128) continue;
      const col = treeTemplateColour(mask.data[si]!, mask.data[si + 1]!, mask.data[si + 2]!);
      card.data.set([col[0], col[1], col[2], 255], (dy * card.width + x) * 4);
    }
  }
  const path = `${cache}/card-trees-frame.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

/**
 * Layout card for `bushes` and its left/right slices, built directly from the approved before
 * silhouette (`stage/masks/bushes.webp`, 3400 x 138 at K=2, game y=303..372). Placing each 853-wide
 * slice on a 1:1 1706 x 960 flat magenta card (extending the bottom row 4 game px to y=376 so it
 * tucks behind the grass lip) preserves every separate mound's position, width, height and valleys.
 */
let bushesMaskDecoded: Promise<PNG> | undefined;
/** The before silhouette, decoded once: the bush jobs run at the same time and would race on the file. */
function bushesMask() {
  return (bushesMaskDecoded ??= (async () => {
    const maskPng = `${cache}/mask-bushes.png`;
    await Bun.$`magick ${root}/stage/masks/bushes.webp ${maskPng}`.quiet();
    return PNG.sync.read(Buffer.from(await Bun.file(maskPng).arrayBuffer()));
  })());
}

async function bushesSliceCard(xStartGame: number, fileName: string) {
  const K = 2;
  const W = 853 * K,
    H = 480 * K;
  const mask = await bushesMask();
  const card = new PNG({ width: W, height: H });
  const [kr, kg, kb] = KEYS.magenta.rgb;
  for (let i = 0; i < card.data.length; i += 4) card.data.set([kr, kg, kb, 255], i);
  const yOff = 303 * K; // mask row 0 sits at game y = 303
  const xOff = xStartGame * K;
  // Mirror out-of-bounds columns cleanly so the left/right edges of left/right slices stay continuous
  const sampleX = (gx: number) => {
    let x = gx;
    while (x < 0 || x >= mask.width) x = x < 0 ? -x - 1 : 2 * mask.width - x - 1;
    return x;
  };
  for (let y = 0; y < mask.height + 4 * K; y++) {
    const sy = Math.min(mask.height - 1, y);
    const dy = yOff + y;
    if (dy < 0 || dy >= H) continue;
    for (let x = 0; x < W; x++) {
      const sx = sampleX(xOff + x);
      const si = (sy * mask.width + sx) * 4;
      const a = mask.data[si + 3]! / 255;
      if (a <= 0.5) continue;
      // Convert the before bush pixels into a flat unfinished silhouette template (flat matte olive
      // fill + thin dark guide where the before layer had outer or front/back overlap outlines) so
      // the model repaints 100% of the interior instead of keeping finished cartoon bushes intact.
      const g = y < mask.height ? mask.data[si + 1]! : 140;
      const col: [number, number, number] = g < 118 ? [74, 82, 20] : [132, 144, 34];
      const di = (dy * W + x) * 4;
      card.data.set([col[0], col[1], col[2], 255], di);
    }
  }
  const path = `${cache}/${fileName}.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

const BUSH_X0 = 574 - ((574 * 0.3 - 8) | 0); // 410: frameX(0.3)
const BUSH_STEP = Math.round(853 * (1 - OVERLAP)); // 597

async function bushesCard() {
  return bushesSliceCard(BUSH_X0, 'card-bushes');
}

async function bushesExtendCard(of: string, side: 'left' | 'right') {
  const xStart = side === 'left' ? 0 : BUSH_X0 + BUSH_STEP;
  return bushesSliceCard(xStart, `card-${of}-${side}`);
}

/**
 * The eight far cypress columns of the Concept frame (centre x, max width and top y in 853 x 480
 * game pixels; the first column is cut by the left edge), drawn as soft round-tipped columns with
 * gently wavy sides on pure blue so the model keeps the exact column species, places and heights.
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
  for (const [idx, c] of CYPRESS_CARD.entries()) {
    const h = bottom - c.top;
    // Soft round dome tip: true elliptical cap with radius ~0.34*w, tapering gently down a soft wavy column
    const capH = Math.min(h * 0.24, c.w * 0.52);
    const capHalf = c.w * 0.31;
    for (let y = Math.round(c.top * K); y <= Math.round(bottom * K); y++) {
      const dy = y / K - c.top;
      const t = dy / h;
      let half: number;
      if (dy < capH) {
        const u = 1 - dy / capH;
        half = capHalf * Math.sqrt(Math.max(0, 1 - u * u));
      } else {
        const s = (dy - capH) / (h - capH);
        // Gentle soft column widening from capHalf to 0.5*w with subtle rounded wave lobes
        const body = capHalf + (c.w * 0.5 - capHalf) * Math.pow(s, 0.72);
        const wave = 1 + 0.065 * Math.sin(s * 15 + idx * 1.7) + 0.03 * Math.cos(s * 27 - idx);
        const baseTaper = t > 0.88 ? 1 - 0.14 * Math.pow((t - 0.88) / 0.12, 2) : 1;
        half = body * wave * baseTaper;
      }
      const x0 = Math.max(0, Math.round((c.cx - half) * K));
      const x1 = Math.min(W - 1, Math.round((c.cx + half) * K));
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
  if (rel.startsWith('card:bushes-extend:')) {
    const [, , of, side] = rel.split(':');
    return bushesExtendCard(of!, side as 'left' | 'right');
  }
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

/** The pieces a job paints from: its `stage/art/<piece>.webp` and `extend:<piece>:` refs. */
function readsFrom(job: Job) {
  return job.refs.flatMap((r) => {
    const m = r.match(/^stage\/art\/([\w-]+)\.webp$/) ?? r.match(/^extend:([\w-]+):/);
    return m ? [m[1]!] : [];
  });
}

if (import.meta.main) {
  const selected = jobs.filter((j) => !names.length || names.includes(j.name));
  // four image requests at a time; a job waits for the selected jobs whose output it reads
  let free = 4;
  const waiting: (() => void)[] = [];
  const done = new Map<string, Promise<void>>();
  const visiting: string[] = [];
  const start = (job: Job): Promise<void> => {
    let p = done.get(job.name);
    if (!p) {
      if (visiting.includes(job.name))
        throw new Error(`stage jobs read from each other: ${[...visiting, job.name].join(' -> ')}`);
      visiting.push(job.name);
      p = (async () => {
        const deps = selected.filter((j) => readsFrom(job).includes(j.name));
        try {
          await Promise.all(deps.map(start));
        } catch (error) {
          console.log(`skip ${job.name}: ${(error as Error).message}`);
          throw error;
        }
        if (free > 0) free--;
        else await new Promise<void>((r) => waiting.push(r));
        let result: string;
        try {
          result = await run(job);
        } catch (error) {
          console.error(`FAIL ${job.name}:`, error);
          throw error;
        } finally {
          const next = waiting.shift();
          if (next) next();
          else free++;
        }
        console.log(result);
        if (result.startsWith('FAIL')) throw new Error(`${job.name} failed`);
      })();
      visiting.pop();
      done.set(job.name, p);
    }
    return p;
  };
  const results = await Promise.allSettled(selected.map(start));
  if (results.some((r) => r.status === 'rejected')) process.exit(1);
}
