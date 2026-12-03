// Run image-to-image jobs through the Vercel `ai` CLI.
//   bun concept-art/tools/gen.ts <jobs-file.ts> [name-filter ...] [--force]
// A jobs file default-exports { dir, style, jobs }. Each job's prompt is the
// style text plus its own text; its reference images go in as `-i` in order.
// Finished renders are skipped unless --force is given. Each render is saved
// as a PNG (local, gitignored) and a WebP copy beside it (checked in).
import { resolve } from 'node:path';
import { out } from './lib';
import { webp } from './webp';

export interface Job {
  name: string;
  refs: string[]; // paths relative to concept-art/
  prompt: string;
  aspect?: string; // default 1:1
  model?: string;
  api?: 'generateText' | 'generateImage'; // default generateText; OpenAI's image models need generateImage
}
export interface JobFile {
  dir: string; // under concept-art/renders/
  style: string; // file under concept-art/prompts/styles/
  jobs: Job[];
}

const MODEL = 'google/gemini-nano-banana-2.1';
const args = process.argv.slice(2);
const force = args.includes('--force');
const [file, ...filters] = args.filter((a) => !a.startsWith('--'));
if (!file) throw new Error('usage: bun gen.ts <jobs-file.ts> [name-filter ...] [--force]');
const spec = (await import(resolve(file))).default as JobFile;
const style = (await Bun.file(`${out}/prompts/styles/${spec.style}`).text()).trim();
const dir = `${out}/renders/${spec.dir}`;

const exists = (path: string) => Bun.file(path).exists();

// A fresh clone has only the WebP copies of earlier renders, so a reference
// falls back to the WebP when its PNG is not there.
async function ref(rel: string) {
  const png = `${out}/${rel}`,
    copy = png.replace(/\.png$/, '.webp');
  return !(await exists(png)) && (await exists(copy)) ? copy : png;
}

async function run(job: Job) {
  const target = `${dir}/${job.name}.png`;
  if (!force && ((await exists(target)) || (await exists(target.replace(/\.png$/, '.webp')))))
    return `skip ${job.name}`;
  const refs = await Promise.all(job.refs.map(ref));
  const prompt = `${style}\n\n${job.prompt.trim()}`;
  await Bun.write(`${dir}/${job.name}.prompt.txt`, `${prompt}\n\nrefs: ${job.refs.join(', ')}\n`);
  for (let attempt = 1; attempt <= 3; attempt++) {
    // stdin must be closed: the CLI waits on a piped stdin for prompt text.
    const p = Bun.spawn(
      [
        'ai',
        'image',
        prompt,
        ...refs.flatMap((r) => ['-i', r]),
        '-m',
        job.model ?? MODEL,
        '--aspect-ratio',
        job.aspect ?? '1:1',
        '-o',
        target,
        '--api',
        job.api ?? 'generateText', // naming it skips model discovery, which fails intermittently
        '--no-preview',
        '--timeout',
        '170',
        '--max-retries',
        '0',
      ],
      { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
    );
    const [code, err] = await Promise.all([p.exited, new Response(p.stderr).text()]);
    if (code === 0 && (await exists(target))) {
      await webp(target);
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

const jobs = spec.jobs.filter((j) => !filters.length || filters.some((f) => j.name.includes(f)));
const queue = [...jobs];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) console.log(await run(j));
  }),
);
