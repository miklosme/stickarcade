// The performance gate: measure the game, compare with the limits in performance.json, and sign
// the commit off on GitHub when it is within them. PERFORMANCE.md, "The gate", explains the
// metrics, the limits and the sign-off.
//
//   bun run perf:check                 measure, compare, sign off (about 6 min)
//   bun run perf:check --no-sign-off   measure and compare only
//   bun run perf:check --sign-off      post the last result without measuring again: for a commit
//                                      that was not on GitHub yet when it was checked
//   bun run perf:check --update        measure three times and write the limits to performance.json
//   --no-build                         reuse the build in .cache/perf/dist; signs nothing off
//
// What it measures:
//   models      every model's triangles and draw calls (perf-models.ts; static)
//   download    the bytes of what the page fetches, from the build
//   phone, phone-cpu4x, phone-night, software
//               the fixed-step fight of `bun run perf:run`: the same fight on every run, so the
//               counts of its work (draw calls, triangles, 3D actor passes, ...) repeat exactly,
//               and the times (JS and GPU per tick) repeat within a few percent
// A time over its limit is measured again, up to three times, and the best run counts: a busy
// machine only ever makes a time longer.
//
// The sign-off is the commit status `performance` on HEAD. It is posted only when the work tree is
// clean before and after the run, so the status says what that commit measures. It needs the `gh`
// CLI, logged in with write access to the repository.
import { $ } from 'bun';
import { mkdir } from 'node:fs/promises';
import { cpus } from 'node:os';
import { auditModels } from './perf-models';
import {
  CONFIG_PATH,
  STATUS_CONTEXT,
  loadConfig,
  postStatus,
  type Config,
  type Limits,
  type State,
} from './perf-status';

const root = new URL('..', import.meta.url).pathname;
const out = `${root}.cache/perf/check`;
const dist = `${root}.cache/perf/dist`;

/** The fixed-step runs of the gate: a profile of perf-run.ts and the seconds of the fight it plays. */
const RUNS = [
  { profile: 'phone', seconds: 60 },
  { profile: 'phone-cpu4x', seconds: 60 },
  { profile: 'phone-night', seconds: 4 },
  // SwiftShader draws a tick in about a quarter of a second: 20 s of the fight take 2 to 3 min
  { profile: 'software', seconds: 20 },
];

export interface Metric {
  /** The path of its limit in performance.json, joined with ' / '. */
  id: string;
  value: number;
  /** A time: it changes a little from run to run. Everything else repeats exactly. */
  time: boolean;
  /** How far over the measured value `--update` sets the limit (0.1 is 10%). */
  slack: number;
  /** It must be equal to its value in `scenario`, not at most its limit. */
  scenario?: boolean;
}

export type Verdict = 'ok' | 'under' | 'over' | 'changed' | 'no limit' | 'not measured';
export interface Row extends Metric {
  limit: number | undefined;
  verdict: Verdict;
}
export const passes = (row: Row) => row.verdict === 'ok' || row.verdict === 'under';

/** `{ a: { b: 1 } }` to `{ 'a / b': 1 }`. */
export function flatten(limits: Limits, prefix = ''): Record<string, number> {
  const flat: Record<string, number> = {};
  for (const [name, value] of Object.entries(limits)) {
    if (typeof value === 'number') flat[prefix + name] = value;
    else Object.assign(flat, flatten(value, `${prefix}${name} / `));
  }
  return flat;
}

/** `{ 'a / b': 1 }` to `{ a: { b: 1 } }`. */
export function nest(flat: Record<string, number>): Limits {
  const limits: Limits = {};
  for (const [id, value] of Object.entries(flat)) {
    const names = id.split(' / ');
    let group = limits;
    for (const name of names.slice(0, -1)) group = (group[name] ??= {}) as Limits;
    group[names.at(-1)!] = value;
  }
  return limits;
}

/** Compare what was measured with the limits; a limit that nothing measured fails too. */
export function judge(metrics: Metric[], config: Pick<Config, 'limits' | 'scenario'>): Row[] {
  const limits = flatten(config.limits);
  const scenario = flatten(config.scenario);
  const rows = metrics.map((m): Row => {
    const limit = (m.scenario ? scenario : limits)[m.id];
    let verdict: Verdict;
    if (limit === undefined) verdict = 'no limit';
    else if (m.scenario) verdict = m.value === limit ? 'ok' : 'changed';
    else if (!(m.value <= limit)) verdict = 'over';
    else verdict = !m.time && limitFor(m.value, m.slack) < limit ? 'under' : 'ok';
    return { ...m, limit, verdict };
  });
  const measured = new Set(metrics.map((m) => (m.scenario ? 'scenario:' : '') + m.id));
  for (const [id, limit] of Object.entries(limits))
    if (!measured.has(id))
      rows.push({ id, value: NaN, time: false, slack: 0, limit, verdict: 'not measured' });
  for (const [id, limit] of Object.entries(scenario))
    if (!measured.has(`scenario:${id}`))
      rows.push({ id, value: NaN, time: false, slack: 0, scenario: true, limit, verdict: 'not measured' });
  return rows;
}

/** The limit `--update` writes for a measured value: the value plus its slack, rounded up to three digits. */
export function limitFor(value: number, slack: number): number {
  if (!slack || value <= 0) return value;
  const target = value * (1 + slack);
  const unit = 10 ** (Math.floor(Math.log10(target)) - 2);
  return Number((Math.ceil(target / unit - 1e-9) * unit).toPrecision(3));
}

/**
 * The limit `--update` writes for a time. The old limit stays when the new measurement fits it
 * closely, so the limits that did not move do not show up in the diff of every update.
 */
export function timeLimit(value: number, slack: number, old: number | undefined): number {
  const fresh = limitFor(value, slack);
  return old !== undefined && value <= old && old <= fresh * 1.1 ? old : fresh;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

// --- measuring ------------------------------------------------------------------------------------
/** What perf-run.ts writes for one profile (the fields used here). */
export interface Phase {
  frames: number;
  drawnFrames: number;
  hitches: number;
  jsP95: number;
  drawsMax: number;
  trisMax: number;
  programsLinked: number;
  uploads: number;
  drawsTotal: number;
  trisTotal: number;
  blitsTotal: number;
  clearsTotal: number;
  fbBindsTotal: number;
  jsTotal: number;
  gpuTotal: number | null;
}
export interface Run {
  fixed: boolean;
  load: { firstDraw: number; info: { renderer: string; gpuTimer: boolean } };
  gpuMemory: { peak: number };
  resources: { url: string; end: number }[];
  phases: { menu: Phase; fight: Phase };
  errors: string[];
}

async function runProfile(profile: string, seconds: number, build: boolean): Promise<Run> {
  console.error(`measuring ${profile} (${seconds} s of the fight) ...`);
  const proc = Bun.spawn(
    [
      'bun',
      `${root}scripts/perf-run.ts`,
      '--out',
      out,
      '--seconds',
      String(seconds),
      ...(build ? [] : ['--no-build']),
      profile,
    ],
    { cwd: root, stdout: 'pipe', stderr: 'pipe' },
  );
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  await Bun.write(`${out}/${profile}.log`, stdout + stderr);
  if (code !== 0) throw new Error(`perf:run ${profile} failed:\n${stderr.slice(-3000)}`);
  const run = (await Bun.file(`${out}/${profile}.json`).json()) as Run;
  if (run.errors.length) throw new Error(`The page threw in ${profile}:\n${run.errors.join('\n')}`);
  return run;
}

export function profileMetrics(profile: string, run: Run): Metric[] {
  // JSON has no NaN: a run without GPU timer results holds null, which must not count as 0 ms
  const fight = { ...run.phases.fight, gpuTotal: run.phases.fight.gpuTotal ?? NaN };
  // the fixed step ticks on every second frame, however often the game draws
  const ticks = fight.frames / 2;
  const count = (name: string, value: number): Metric => ({
    id: `${profile} / ${name}`,
    value,
    time: false,
    slack: 0,
  });
  const time = (name: string, value: number, slack: number): Metric => ({
    id: `${profile} / ${name}`,
    value: Math.round(value * 1000) / 1000,
    time: true,
    slack,
  });
  const metrics: Metric[] = [{ ...count('fight frames', fight.frames), scenario: true }];
  if (profile === 'phone') {
    metrics.push(
      // a tick drawn twice shows here: the game draws a tick once (RENDERING.md)
      count('frames drawn', fight.drawnFrames),
      count('draw calls', fight.drawsTotal),
      count('triangles', fight.trisTotal),
      count('3D actor passes', fight.blitsTotal),
      count('clears', fight.clearsTotal),
      count('framebuffer binds', fight.fbBindsTotal),
      count('texture uploads', fight.uploads),
      count('shader programs linked', fight.programsLinked),
      count('draw calls in the busiest frame', fight.drawsMax),
      count('triangles in the busiest frame', fight.trisMax),
      count('title screen draw calls per frame', run.phases.menu.drawsMax),
      {
        id: 'phone / GPU memory MB',
        value: Math.round((run.gpuMemory.peak / 1048576) * 10) / 10,
        time: false,
        slack: 0.01,
      },
      time('stalls over 50 ms', fight.hitches, 0),
      // a desktop GPU's times move more than its CPU's: its clock speed follows the load
      time('GPU ms per tick', fight.gpuTotal / ticks, 0.15),
      time('JS ms per tick', fight.jsTotal / ticks, 0.1),
    );
  }
  if (profile === 'phone-cpu4x') {
    metrics.push(
      time('JS ms per tick', fight.jsTotal / ticks, 0.1),
      time('JS ms p95', fight.jsP95, 0.15),
      time('first frame ms', run.load.firstDraw, 0.1),
      time('stalls over 50 ms', fight.hitches, 0),
    );
  }
  if (profile === 'phone-night') {
    metrics.push(
      count('shader programs linked', fight.programsLinked),
      time('GPU ms per tick', fight.gpuTotal / ticks, 0.15),
    );
  }
  if (profile === 'software') metrics.push(time('GPU ms per tick', fight.gpuTotal / ticks, 0.1));
  return metrics;
}

/** The bytes of what the page fetched, from the build: text as gzip (as GitHub Pages serves it). */
export async function downloadMetrics(
  resources: Run['resources'],
  firstDraw: number,
  directory = dist,
): Promise<Metric[]> {
  // A second use of a cached asset must not move its first completion past the draw.
  const ends = new Map<string, number>();
  for (const { url, end } of resources) {
    const path = url.split(/[?#]/)[0] || 'index.html';
    ends.set(path, Math.min(ends.get(path) ?? Infinity, end));
  }
  const sum = { 'first frame KB': 0, 'models KB': 0, 'music KB': 0 };
  for (const [path, end] of ends) {
    const file = Bun.file(`${directory}/${path}`);
    if (!(await file.exists())) continue; // favicon.ico: asked for by the browser, not in the build
    const bytes = new Uint8Array(await file.arrayBuffer());
    const size = /\.(js|css|html|json|svg)$/.test(path) ? Bun.gzipSync(bytes).byteLength : bytes.byteLength;
    // Model and music totals are independent of when those responses arrived.
    if (end <= firstDraw) sum['first frame KB'] += size;
    if (path.endsWith('.glb')) sum['models KB'] += size;
    if (path.startsWith('music/')) sum['music KB'] += size;
  }
  return Object.entries(sum).map(([name, bytes]) => ({
    id: `download / ${name}`,
    value: Math.round((bytes / 1024) * 10) / 10,
    time: false,
    // the first frame holds the game's code, which every change moves a little
    slack: name === 'first frame KB' ? 0.01 : 0,
  }));
}

async function modelMetrics(): Promise<Metric[]> {
  return (await auditModels()).flatMap((m) => [
    { id: `models / ${m.model} / triangles`, value: m.tris, time: false, slack: 0 },
    { id: `models / ${m.model} / draw calls`, value: m.draws, time: false, slack: 0 },
  ]);
}

/** The GPU's name without the driver's version, which changes with every update. */
const gpuName = (renderer: string) => renderer.replace(/\d+\.\d+(\.\d+)*/g, '').replace(/\s+/g, ' ');

/** Measure everything. With `times` over 1, each time is the median of that many runs. */
async function measure(times: number, build: boolean) {
  await mkdir(out, { recursive: true });
  const metrics = await modelMetrics();
  let machine = { cpu: cpus()[0]?.model ?? '?', gpu: '?' };
  for (const [index, { profile, seconds }] of RUNS.entries()) {
    const runs: Metric[][] = [];
    for (let i = 0; i < times; i++) {
      const run = await runProfile(
        profile,
        seconds,
        build && (index === 0 || profile === 'phone-night') && i === 0,
      );
      runs.push(profileMetrics(profile, run));
      if (profile === 'phone' && i === 0) {
        metrics.push(...(await downloadMetrics(run.resources, run.load.firstDraw)));
        machine = { ...machine, gpu: gpuName(run.load.info.renderer) };
      }
    }
    metrics.push(
      ...runs[0]!.map((m, at) => (m.time ? { ...m, value: median(runs.map((r) => r[at]!.value)) } : m)),
    );
  }
  return { metrics, machine };
}

// --- the report -----------------------------------------------------------------------------------
function report(rows: Row[]) {
  const show = (n: number | undefined) =>
    n === undefined || Number.isNaN(n) ? '-' : n.toLocaleString('en-US');
  console.table(
    rows.map((r) => ({
      metric: r.id,
      measured: show(r.value),
      [`limit`]: r.scenario && r.limit !== undefined ? `= ${show(r.limit)}` : show(r.limit),
      verdict: r.verdict === 'ok' ? 'ok' : r.verdict === 'under' ? 'ok (under)' : r.verdict.toUpperCase(),
    })),
  );
}

function explain(rows: Row[], runs: Record<string, number>) {
  const bad = rows.filter((r) => !passes(r));
  const by = (v: Verdict) => bad.filter((r) => r.verdict === v);
  for (const r of by('over'))
    console.log(
      `OVER  ${r.id}: ${r.value} is over the limit of ${r.limit}${r.time && runs[r.id.split(' / ')[0]!]! > 1 ? ` (the best of ${runs[r.id.split(' / ')[0]!]} runs)` : ''}`,
    );
  for (const r of by('changed'))
    console.log(`CHANGED  ${r.id}: ${r.value}, and the limits are for a fight of ${r.limit}`);
  if (by('changed').length)
    console.log(
      '  The fight is not the one the limits were set on: the bot, the seed or the engine changed,\n' +
        '  or the run ended early. No count can be compared. If the change is meant, set the limits\n' +
        '  anew (--update).',
    );
  for (const r of by('no limit'))
    console.log(`NO LIMIT  ${r.id}: ${r.value} has no limit in performance.json`);
  for (const r of by('not measured'))
    console.log(`NOT MEASURED  ${r.id}: performance.json has a limit for it, and nothing measures it`);
  const under = rows.filter((r) => r.verdict === 'under');
  if (under.length && !by('changed').length)
    console.log(
      `${under.length} counts are under their limit (${under
        .slice(0, 3)
        .map((r) => `${r.id}: ${r.value} < ${r.limit}`)
        .join('; ')}${under.length > 3 ? '; ...' : ''}).\n` +
        '  The limits can come down to hold the gain: bun run perf:check --update',
    );
}

// --- the sign-off ---------------------------------------------------------------------------------
const git = async () => ({
  head: (await $`git rev-parse HEAD`.cwd(root).text()).trim(),
  dirty: (await $`git status --porcelain`.cwd(root).text()).trimEnd(),
});

interface Result {
  sha: string;
  state: State;
  description: string;
}
const resultPath = `${out}/result.json`;

/** Post a result as the commit status. Returns why it could not, or ''. */
async function signOff(result: Result): Promise<string> {
  const repo = (
    await $`gh repo view --json nameWithOwner --jq .nameWithOwner`.cwd(root).nothrow().text()
  ).trim();
  if (!repo) return 'the `gh` CLI found no GitHub repository here (is it installed and logged in?)';
  const there = await $`gh api repos/${repo}/commits/${result.sha} --silent`.cwd(root).nothrow().quiet();
  if (there.exitCode !== 0)
    return `GitHub does not have the commit ${result.sha.slice(0, 9)} yet. Push it, then post this result with: bun run perf:check --sign-off`;
  try {
    await postStatus(repo, result.sha, result.state, result.description);
  } catch (error) {
    return `GitHub refused the status: ${error instanceof Error ? error.message : error}`;
  }
  console.log(`Signed off: ${STATUS_CONTEXT} = ${result.state} on ${repo}@${result.sha.slice(0, 9)}`);
  return '';
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const known = ['--no-sign-off', '--sign-off', '--update', '--no-build'];
  for (const a of args) if (!known.includes(a)) throw new Error(`Unknown option ${a}: ${known.join(' ')}`);

  if (args.includes('--sign-off')) {
    const file = Bun.file(resultPath);
    const saved = (await file.exists()) ? ((await file.json()) as Result) : null;
    const now = await git();
    if (!saved || saved.sha !== now.head || now.dirty) {
      console.log(
        `NOT signed off: there is no result for this commit with a clean work tree. Run \`bun run perf:check\`.`,
      );
      process.exit(1);
    }
    const why = await signOff(saved);
    if (why) console.log(`NOT signed off: ${why}`);
    process.exit(why ? 1 : 0);
  }

  const config = await loadConfig();
  const before = await git();
  const update = args.includes('--update');
  const build = !args.includes('--no-build');
  const { metrics, machine } = await measure(update ? 3 : 1, build);

  if (update) {
    const missing = metrics.filter((m) => !Number.isFinite(m.value));
    if (missing.length)
      throw new Error(`Not measured, so no limit can be set: ${missing.map((m) => m.id).join(', ')}`);
    const old = flatten(config.limits);
    const limits: Record<string, number> = {};
    const scenario: Record<string, number> = {};
    for (const m of metrics) {
      if (m.scenario) scenario[m.id] = m.value;
      else limits[m.id] = m.time ? timeLimit(m.value, m.slack, old[m.id]) : limitFor(m.value, m.slack);
    }
    const next: Config = { ...config, machine, scenario: nest(scenario), limits: nest(limits) };
    await Bun.write(CONFIG_PATH, `${JSON.stringify(next, null, 2)}\n`);
    report(judge(metrics, next));
    console.log(
      `\nperformance.json holds the new limits. Look at its diff: a limit that went up is a regression\n` +
        `that the gate now lets through, and needs the user's approval.`,
    );
    process.exit(0);
  }

  if (machine.cpu !== config.machine.cpu || machine.gpu !== config.machine.gpu)
    console.log(
      `\nThe time limits were set on another machine (${config.machine.cpu}; ${config.machine.gpu}).\n` +
        `This one is ${machine.cpu}; ${machine.gpu}. Times may pass or fail for that reason alone.\n` +
        `To set the limits for this machine, run \`bun run perf:check --update\` on the default branch.\n`,
    );

  // a time over its limit: measure that profile again, and keep the best of each time
  let rows = judge(metrics, config);
  const runs: Record<string, number> = {};
  for (let attempt = 2; attempt <= 3; attempt++) {
    const bad = rows.filter((r) => !passes(r));
    if (!bad.length || bad.some((r) => !r.time || r.verdict !== 'over')) break;
    for (const profile of new Set(bad.map((r) => r.id.split(' / ')[0]!))) {
      console.error(`a time is over its limit in ${profile}: run ${attempt} of 3`);
      runs[profile] = attempt;
      const seconds = RUNS.find((r) => r.profile === profile)!.seconds;
      for (const again of profileMetrics(profile, await runProfile(profile, seconds, false))) {
        const m = metrics.find((x) => x.id === again.id && !x.scenario === !again.scenario)!;
        // the best run that measured it: a run without a GPU sample gives NaN
        if (m.time) m.value = Math.min(...[m.value, again.value].filter(Number.isFinite), Infinity);
        else if (m.value !== again.value)
          throw new Error(
            `${m.id} was ${m.value} and is ${again.value} in the next run: the fight does not repeat`,
          );
      }
    }
    rows = judge(metrics, config);
  }

  report(rows);
  explain(rows, runs);
  const bad = rows.filter((r) => !passes(r));
  const state: State = bad.length ? 'failure' : 'success';
  const description = bad.length
    ? `${bad.length} of ${rows.length} metrics fail: ${bad.map((r) => `${r.id} ${r.value} (${r.verdict}, limit ${r.limit})`).join('; ')}`
    : `${rows.length} metrics within their limits (bun run perf:check)`;
  console.log(
    bad.length
      ? `\nFAILED: ${bad.length} of ${rows.length} metrics are not within their limits.`
      : `\nPASSED: ${rows.length} metrics are within their limits.`,
  );

  if (!build) {
    console.log('NOT signed off: --no-build measures a build that may not be of this commit.');
  } else if (!args.includes('--no-sign-off')) {
    const after = await git();
    if (before.dirty || after.dirty || before.head !== after.head) {
      const changes = (after.dirty || before.dirty).split('\n').filter(Boolean);
      console.log(
        `NOT signed off: ${changes.length ? 'the work tree is not clean' : 'HEAD moved during the run'}, so this run does not measure a commit.\n` +
          changes
            .slice(0, 10)
            .map((l) => `  ${l}\n`)
            .join('') +
          `Commit, then run \`bun run perf:check\` again.`,
      );
    } else {
      const result: Result = { sha: after.head, state, description };
      await Bun.write(resultPath, JSON.stringify(result, null, 2));
      const why = await signOff(result);
      if (why) console.log(`NOT signed off: ${why}`);
    }
  }
  process.exit(bad.length ? 1 : 0);
}
