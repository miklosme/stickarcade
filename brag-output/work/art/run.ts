// Parallel image generation runner for brag-output/work/art/
// Usage:
//   bun --env-file=/home/miklosme/github/stickarcade-3D/.env brag-output/work/art/run.ts <jobs.json>
import { dirname, resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';

export interface GenJob {
  id: string;        // e.g. "swarm"
  variant: string;   // e.g. "c1", "c2", "edit1"
  prompt: string;
  refs: string[];    // paths relative to repo root
  model?: string;    // default google/gemini-nano-banana-3
  aspect?: string;   // default 16:9
  size2k?: boolean;  // default true
}

const ROOT = process.cwd();
const ART = resolve(ROOT, 'brag-output/work/art');
const AI_BIN = resolve(ART, 'bin/ai');
const OPTIONS_2K = resolve(ART, 'provider-options-2k.json');
const DEFAULT_MODEL = 'google/gemini-nano-banana-3';

const jobsPath = process.argv[2];
if (!jobsPath) {
  console.error('usage: bun --env-file=... run.ts <jobs.json>');
  process.exit(1);
}

const jobs = (await Bun.file(resolve(jobsPath)).json()) as GenJob[];

async function runOne(job: GenJob) {
  const model = job.model ?? DEFAULT_MODEL;
  const aspect = job.aspect ?? '16:9';
  const size2k = job.size2k ?? true;
  const outDir = resolve(ART, 'candidates', job.id);
  await mkdir(outDir, { recursive: true });
  const target = resolve(outDir, `${job.variant}.png`);
  const promptFile = resolve(ART, 'prompts', `${job.id}.txt`);
  await mkdir(dirname(promptFile), { recursive: true });

  const refsAbs = job.refs.map((r) => resolve(ROOT, r));
  for (const r of refsAbs) {
    if (!(await Bun.file(r).exists())) {
      throw new Error(`Missing reference image: ${r}`);
    }
  }

  // Record prompt entry (per variant, appended cleanly if multiple variants)
  const variantPromptFile = resolve(outDir, `${job.variant}.prompt.txt`);
  const record = [
    `model: ${model}`,
    `aspect: ${aspect}`,
    `size2k: ${size2k}`,
    `refs:`,
    ...job.refs.map((r) => `  - ${r}`),
    ``,
    job.prompt.trim(),
    ``,
  ].join('\n');
  await Bun.write(variantPromptFile, record);

  const cmd = [
    AI_BIN,
    'image',
    job.prompt.trim(),
    ...refsAbs.flatMap((r) => ['-i', r]),
    '-m',
    model,
    '--aspect-ratio',
    aspect,
    ...(size2k ? ['--provider-options', OPTIONS_2K] : []),
    '-o',
    target,
    '--api',
    'generateText',
    '--no-preview',
    '--timeout',
    '240',
    '--max-retries',
    '0',
  ];

  for (let attempt = 1; attempt <= 2; attempt++) {
    const p = Bun.spawn(cmd, {
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, PATH: `${resolve(ART, 'bin')}:${process.env.PATH ?? ''}` },
    });
    const [code, stdout, stderr] = await Promise.all([
      p.exited,
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
    ]);
    if (code === 0 && (await Bun.file(target).exists())) {
      const idProc = Bun.spawn(['identify', '-format', '%wx%h', target], { stdout: 'pipe', stderr: 'pipe' });
      const dims = (await new Response(idProc.stdout).text()).trim();
      await idProc.exited;
      return `OK   ${job.id}/${job.variant} (${dims}) [${model}]`;
    }
    const cleanErr = (stderr + '\n' + stdout)
      .split('\n')
      .filter((l) => !/Warning|trace-warnings/.test(l))
      .join(' ')
      .trim()
      .slice(0, 500);
    console.error(`ERR  ${job.id}/${job.variant} attempt ${attempt}: ${cleanErr}`);
    if (/credit|balance|insufficient|402|billing|quota/i.test(cleanErr)) {
      return `CREDIT_ERR ${job.id}/${job.variant}: ${cleanErr}`;
    }
  }
  return `FAIL ${job.id}/${job.variant}`;
}

const concurrency = 4;
const queue = [...jobs];
const results: string[] = [];
await Promise.all(
  Array.from({ length: Math.min(concurrency, jobs.length) }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      const res = await runOne(j);
      console.log(res);
      results.push(res);
    }
  }),
);
if (results.some((r) => r.startsWith('CREDIT_ERR'))) {
  process.exit(2);
}
if (results.some((r) => r.startsWith('FAIL'))) {
  process.exit(1);
}
