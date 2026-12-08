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
 * The layout card of the near bushes in the Concept frame: overlapping broad low mounds of varied
 * widths and heights matching the Concept frame's footprint (low broad mounds on the left ~y=342,
 * wider mounds in the middle ~y=320..330, and taller sweeping mounds rising to y=306 toward the
 * barn on the right), ending on a clean straight horizontal base line at y=376 on flat magenta.
 */
export const BUSH_MOUNDS_BACK = [
  { cx: 30, rx: 95, top: 342 },
  { cx: 185, rx: 105, top: 344 },
  { cx: 375, rx: 115, top: 328 },
  { cx: 510, rx: 105, top: 318 },
  { cx: 685, rx: 120, top: 306 },
  { cx: 815, rx: 105, top: 312 },
];
export const BUSH_MOUNDS_FRONT = [
  { cx: 85, rx: 80, top: 350 },
  { cx: 265, rx: 85, top: 352 },
  { cx: 430, rx: 95, top: 344 },
  { cx: 595, rx: 90, top: 346 },
  { cx: 745, rx: 100, top: 334 },
  { cx: 860, rx: 75, top: 336 },
];
/** Paint a layered scalloped bush silhouette card on flat magenta (shared by bushes and its extensions). */
function drawBushMounds(
  card: PNG,
  back: { cx: number; rx: number; top: number }[],
  front: { cx: number; rx: number; top: number }[],
  bottom: number,
  seedOffset = 0,
  xMin = 0,
  xMax = card.width - 1,
) {
  const K = 2;
  const W = card.width,
    H = card.height;
  const paintMounds = (
    mounds: { cx: number; rx: number; top: number }[],
    light: [number, number, number],
    body: [number, number, number],
    edge: [number, number, number],
    seed: number,
  ) => {
    const mask = new Uint8Array(W * H);
    for (let y = (bottom - 14) * K; y <= bottom * K; y++)
      for (let x = xMin; x <= xMax; x++) mask[y * W + x] = 1;
    for (const [idx, m] of mounds.entries()) {
      const h = bottom - m.top;
      for (
        let x = Math.max(xMin, Math.floor((m.cx - m.rx) * K));
        x <= Math.min(xMax, Math.ceil((m.cx + m.rx) * K));
        x++
      ) {
        const dx = (x / K - m.cx) / m.rx;
        if (Math.abs(dx) >= 1) continue;
        const yTop = Math.round((bottom - h * 0.88 * Math.sqrt(1 - dx * dx)) * K);
        for (let y = Math.max(0, yTop); y <= bottom * K; y++) mask[y * W + x] = 1;
      }
      const lobes = Math.max(7, Math.round(m.rx / 11));
      for (let j = 0; j <= lobes; j++) {
        const u = -0.92 + (1.84 * j) / lobes;
        const lx = m.cx + u * m.rx;
        const ly = bottom - h * 0.84 * Math.sqrt(Math.max(0, 1 - u * u));
        const r = (9 + 5 * Math.abs(Math.sin(j * 2.3 + idx * 1.7 + seed))) * (0.75 + 0.35 * (1 - u * u));
        const cx = lx * K,
          cy = ly * K,
          rk = r * K;
        for (let y = Math.max(0, Math.floor(cy - rk)); y <= Math.min(bottom * K, Math.ceil(cy + rk)); y++)
          for (let x = Math.max(xMin, Math.floor(cx - rk)); x <= Math.min(xMax, Math.ceil(cx + rk)); x++)
            if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= rk * rk) mask[y * W + x] = 1;
      }
    }
    const topAt = new Int32Array(W).fill(H);
    for (let x = xMin; x <= xMax; x++)
      for (let y = 0; y <= bottom * K; y++)
        if (mask[y * W + x]) {
          topAt[x] = y;
          break;
        }
    for (let y = 0; y <= bottom * K; y++)
      for (let x = xMin; x <= xMax; x++) {
        if (!mask[y * W + x]) continue;
        let border = false;
        for (let oy = -3; oy <= 3 && !border; oy++)
          for (let ox = -3; ox <= 3 && !border; ox++) {
            const xx = x + ox,
              yy = y + oy;
            if (yy < 0 || yy > bottom * K || (xx >= xMin && xx <= xMax && !mask[yy * W + xx])) border = true;
          }
        const col = border ? edge : y - topAt[x]! < 22 ? light : body;
        card.data.set([...col, 255], (y * W + x) * 4);
      }
  };
  paintMounds(back, [176, 182, 44], [148, 157, 25], [95, 101, 13], 0.4 + seedOffset);
  paintMounds(front, [160, 170, 36], [116, 132, 26], [85, 92, 14], 2.2 + seedOffset);
}

async function bushesCard() {
  const K = 2;
  const W = 853 * K,
    H = 480 * K;
  const card = new PNG({ width: W, height: H });
  const [kr, kg, kb] = KEYS.magenta.rgb;
  for (let i = 0; i < card.data.length; i += 4) card.data.set([kr, kg, kb, 255], i);
  drawBushMounds(card, BUSH_MOUNDS_BACK, BUSH_MOUNDS_FRONT, 376, 0);
  const path = `${cache}/card-bushes.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

/**
 * Pure scalloped layout card for `bushes-left`, `bushes-right` and `bushes-right2`: shifts the
 * adjacent mounds of `bushes` into the 30% overlap zone so the cross-fade silhouette stays
 * continuous, and places varied new broad overlapping mounds across the remaining 70%.
 */
const BUSH_LEFT_BACK = [
  { cx: 55, rx: 105, top: 334 },
  { cx: 215, rx: 120, top: 316 },
  { cx: 380, rx: 110, top: 336 },
  { cx: 525, rx: 105, top: 326 },
];
const BUSH_LEFT_FRONT = [
  { cx: 125, rx: 85, top: 348 },
  { cx: 295, rx: 95, top: 340 },
  { cx: 465, rx: 90, top: 346 },
];
const BUSH_RIGHT_BACK = [
  { cx: 375, rx: 115, top: 320 },
  { cx: 525, rx: 105, top: 334 },
  { cx: 675, rx: 125, top: 308 },
  { cx: 815, rx: 105, top: 322 },
];
const BUSH_RIGHT_FRONT = [
  { cx: 315, rx: 85, top: 338 },
  { cx: 455, rx: 95, top: 344 },
  { cx: 605, rx: 95, top: 334 },
  { cx: 760, rx: 95, top: 338 },
];
async function bushesExtendCard(of: string, side: 'left' | 'right') {
  const K = 2;
  const W = 853 * K,
    H = 480 * K;
  const step = Math.round(853 * (1 - OVERLAP)); // 597
  const card = new PNG({ width: W, height: H });
  const [kr, kg, kb] = KEYS.magenta.rgb;
  for (let i = 0; i < card.data.length; i += 4) card.data.set([kr, kg, kb, 255], i);
  const shift = (list: { cx: number; rx: number; top: number }[], dx: number) =>
    list.map((m) => ({ ...m, cx: m.cx + dx })).filter((m) => m.cx + m.rx > -20 && m.cx - m.rx < 873);
  if (side === 'left') {
    const back = [...BUSH_LEFT_BACK, ...shift(BUSH_MOUNDS_BACK, step)];
    const front = [...BUSH_LEFT_FRONT, ...shift(BUSH_MOUNDS_FRONT, step)];
    drawBushMounds(card, back, front, 376, 3.1);
  } else {
    const prevBack = of === 'bushes-right' ? BUSH_RIGHT_BACK : BUSH_MOUNDS_BACK;
    const prevFront = of === 'bushes-right' ? BUSH_RIGHT_FRONT : BUSH_MOUNDS_FRONT;
    const back = [...shift(prevBack, -step), ...BUSH_RIGHT_BACK];
    const front = [...shift(prevFront, -step), ...BUSH_RIGHT_FRONT];
    drawBushMounds(card, back, front, 376, of === 'bushes-right' ? 7.3 : 5.7);
  }
  const path = `${cache}/card-${of}-${side}.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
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

if (import.meta.main) {
  const queue = jobs.filter((j) => !names.length || names.includes(j.name));
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let j = queue.shift(); j; j = queue.shift()) console.log(await run(j));
    }),
  );
}
