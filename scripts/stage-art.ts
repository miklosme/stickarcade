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
import { jobs, KEYS, type Job } from '../stage/jobs';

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

async function ref(rel: string) {
  if (rel === 'card:barn') return barnCard();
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
