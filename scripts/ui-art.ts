// Generate the source-art sheets for the remade 2D UI sprites (concept-art/prompts/jobs-ui.ts)
// through the Vercel `ai` CLI and save lossless WebP copies + prompts to concept-art/renders/08-ui/.
//
//   bun run ui:art [name ...] [--force]
//
// Needs the Vercel `ai` CLI on PATH, AI_GATEWAY_API_KEY (via .env or --env-file), and ImageMagick.
import { PNG } from 'pngjs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import original from '../src/game/original.json';
import type { Assets } from '../src/game/types';
import { CARD_H, CARD_W, KEY_RGB, jobs, type UiJob } from '../concept-art/prompts/jobs-ui';

const MODEL = 'google/gemini-nano-banana-2.1';
const LOGO_REF = 'concept-art/renders/07-logo/logo-graffiti-wood';

const root = resolve(import.meta.dir, '..');
const outDir = `${root}/concept-art/renders/08-ui`;
const cache = `${root}/.cache/ui`;
const orig = original as Assets;

const args = process.argv.slice(2);
const force = args.includes('--force');
const filters = args.filter((a) => !a.startsWith('--'));

await mkdir(outDir, { recursive: true });
await mkdir(cache, { recursive: true });

// 2K 16:9 output (~2752x1536), matching scripts/stage-art.ts.
const optionsPath = `${cache}/provider-options.json`;
await Bun.write(optionsPath, JSON.stringify({ google: { imageConfig: { imageSize: '2K' } } }));

const atlasPages = await Promise.all(
  orig.pages.map(async (p) => PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${p}`).bytes()))),
);

/** Paint a 1376x768 layout card of the Original sprites on flat chroma-key green (#00ff00). */
async function buildCard(job: UiJob): Promise<string> {
  const card = new PNG({ width: CARD_W, height: CARD_H });
  for (let i = 0; i < card.data.length; i += 4) {
    card.data[i] = KEY_RGB[0];
    card.data[i + 1] = KEY_RGB[1];
    card.data[i + 2] = KEY_RGB[2];
    card.data[i + 3] = 255;
  }

  for (const slot of job.slots) {
    const spec = orig.sprites[slot.sprite];
    if (!spec) throw new Error(`Unknown sprite in ${job.name}: ${slot.sprite}`);
    const frameIdx = slot.frame ?? 0;
    const region = spec.frames[frameIdx];
    if (!region) throw new Error(`Missing frame ${frameIdx} for ${slot.sprite}`);
    const page = atlasPages[region.page]!;

    // Measure non-transparent painted bounds so the sprite is centered cleanly in its cell.
    let x0 = region.w,
      y0 = region.h,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < region.h; y++) {
      for (let x = 0; x < region.w; x++) {
        if (page.data[((region.y + y) * page.width + (region.x + x)) * 4 + 3]! > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    const pw = x1 - x0 + 1;
    const ph = y1 - y0 + 1;
    const sx = slot.cardScale;
    const sy = slot.cardScaleY ?? slot.cardScale;
    const dw = Math.round(pw * sx);
    const dh = Math.round(ph * sy);
    const [cx, cy, cw, ch] = slot.cell;
    const ox = cx + Math.round((cw - dw) / 2);
    const oy = cy + Math.round((ch - dh) / 2);

    // Composite onto flat green using nearest-neighbor from the Original sprite (preserving crisp shapes).
    for (let dy = 0; dy < dh; dy++) {
      const ty = oy + dy;
      if (ty < 0 || ty >= CARD_H) continue;
      const srcY = y0 + Math.min(ph - 1, Math.floor((dy + 0.5) / sy));
      for (let dx = 0; dx < dw; dx++) {
        const tx = ox + dx;
        if (tx < 0 || tx >= CARD_W) continue;
        const srcX = x0 + Math.min(pw - 1, Math.floor((dx + 0.5) / sx));
        const si = ((region.y + srcY) * page.width + (region.x + srcX)) * 4;
        const a = page.data[si + 3]! / 255;
        if (a <= 0) continue;
        const di = (ty * CARD_W + tx) * 4;
        card.data[di] = Math.round(page.data[si]! * a + card.data[di]! * (1 - a));
        card.data[di + 1] = Math.round(page.data[si + 1]! * a + card.data[di + 1]! * (1 - a));
        card.data[di + 2] = Math.round(page.data[si + 2]! * a + card.data[di + 2]! * (1 - a));
      }
    }
  }

  const path = `${cache}/card-${job.name}.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

async function resolveRef(rel: string): Promise<string> {
  const full = `${root}/${rel}`;
  if (await Bun.file(full).exists()) return full;
  const webp = full.replace(/\.png$/, '.webp');
  if (await Bun.file(webp).exists()) return webp;
  throw new Error(`Missing reference image: ${rel}`);
}

async function runJob(job: UiJob): Promise<string> {
  const webpTarget = `${outDir}/${job.name}.webp`;
  const pngTarget = `${outDir}/${job.name}.png`;
  if (!force && ((await Bun.file(webpTarget).exists()) || (await Bun.file(pngTarget).exists()))) {
    return `skip ${job.name}`;
  }
  const logoRef = await resolveRef(`${LOGO_REF}.png`);
  const cardPath = await buildCard(job);
  const extraRefs = await Promise.all((job.extraRefs ?? []).map(resolveRef));
  const refs = [logoRef, cardPath, ...extraRefs];

  for (let attempt = 1; attempt <= 3; attempt++) {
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
        optionsPath,
        '-o',
        pngTarget,
        '--api',
        'generateText',
        '--no-preview',
        '--timeout',
        '210',
        '--max-retries',
        '0',
      ],
      { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
    );
    const [code, err] = await Promise.all([p.exited, new Response(p.stderr).text()]);
    if (code === 0 && (await Bun.file(pngTarget).exists())) {
      // Lossless WebP preserves the flat #00ff00 key colour cleanly for scripts/ui-build.ts.
      await Bun.$`magick ${pngTarget} -define webp:lossless=true ${webpTarget}`.quiet();
      const refNames = [
        `${LOGO_REF}.webp`,
        `card:${job.name}`,
        ...(job.extraRefs ?? []),
      ];
      await Bun.write(
        `${outDir}/${job.name}.prompt.txt`,
        `${job.prompt}\n\nrefs: ${refNames.join(', ')}\nmodel: ${MODEL}, 16:9, 2K\n`,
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

const selected = jobs.filter((j) => !filters.length || filters.some((f) => j.name.includes(f)));
if (!selected.length) {
  console.error(`No jobs matched: ${filters.join(', ')}`);
  process.exit(1);
}

const queue = [...selected];
await Promise.all(
  Array.from({ length: Math.min(4, queue.length) }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) console.log(await runJob(j));
  }),
);
