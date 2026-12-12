import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { expect, test } from 'bun:test';
import {
  downloadMetrics,
  flatten,
  judge,
  limitFor,
  nest,
  passes,
  profileMetrics,
  timeLimit,
  type Metric,
  type Phase,
  type Run,
} from './perf-check';
import { loadConfig, performanceFiles, shortDescription } from './perf-status';

const count = (id: string, value: number): Metric => ({ id, value, time: false, slack: 0 });
const time = (id: string, value: number): Metric => ({ id, value, time: true, slack: 0.1 });

test('limits nest by name and flatten back', () => {
  const flat = { 'models / bean / triangles': 9132, 'phone / draw calls': 5, 'phone / JS ms per tick': 1.1 };
  expect(nest(flat)).toEqual({
    models: { bean: { triangles: 9132 } },
    phone: { 'draw calls': 5, 'JS ms per tick': 1.1 },
  });
  expect(flatten(nest(flat))).toEqual(flat);
});

test('a metric passes at its limit and fails one over it', () => {
  const config = { limits: { phone: { 'draw calls': 100 } }, scenario: {} };
  expect(judge([count('phone / draw calls', 100)], config)[0]!.verdict).toBe('ok');
  expect(judge([count('phone / draw calls', 101)], config)[0]!.verdict).toBe('over');
  const under = judge([count('phone / draw calls', 99)], config)[0]!;
  expect(under.verdict).toBe('under');
  expect(passes(under)).toBe(true);
});

test('a time under its limit is not a limit to tighten, and no number fails', () => {
  const config = { limits: { phone: { 'JS ms per tick': 1.1 } }, scenario: {} };
  expect(judge([time('phone / JS ms per tick', 0.5)], config)[0]!.verdict).toBe('ok');
  expect(judge([time('phone / JS ms per tick', NaN)], config)[0]!.verdict).toBe('over');
});

test('a metric with slack is under its limit only when an update would lower it', () => {
  const config = { limits: { download: { 'first frame KB': 1010 } }, scenario: {} };
  const size = (value: number): Metric => ({
    id: 'download / first frame KB',
    value,
    time: false,
    slack: 0.01,
  });
  expect(judge([size(1000)], config)[0]!.verdict).toBe('ok');
  expect(judge([size(900)], config)[0]!.verdict).toBe('under');
  expect(judge([size(1011)], config)[0]!.verdict).toBe('over');
});

test('the scenario must be equal: a shorter fight fails though every count is lower', () => {
  const config = { limits: {}, scenario: { phone: { 'fight frames': 3600 } } };
  const frames = (value: number): Metric => ({ ...count('phone / fight frames', value), scenario: true });
  expect(judge([frames(3600)], config)[0]!.verdict).toBe('ok');
  expect(judge([frames(3000)], config)[0]!.verdict).toBe('changed');
});

test('a metric without a limit fails, and so does a limit that nothing measures', () => {
  const config = {
    limits: { models: { bean: { triangles: 10 } } },
    scenario: { phone: { 'fight frames': 1 } },
  };
  const rows = judge([count('models / goat / triangles', 5)], config);
  expect(rows.map((r) => [r.id, r.verdict])).toEqual([
    ['models / goat / triangles', 'no limit'],
    ['models / bean / triangles', 'not measured'],
    ['phone / fight frames', 'not measured'],
  ]);
  expect(rows.some(passes)).toBe(false);
});

test('a new limit is the value plus its slack, rounded up to three digits', () => {
  expect(limitFor(257793, 0)).toBe(257793);
  expect(limitFor(0, 0.1)).toBe(0);
  expect(limitFor(3.421, 0.1)).toBe(3.77);
  expect(limitFor(184.3, 0.01)).toBe(187);
  expect(limitFor(3935.2, 0.01)).toBe(3980);
  expect(limitFor(0.927, 0.1)).toBe(1.02);
});

test('an update keeps a time limit that still fits closely', () => {
  expect(timeLimit(3.4, 0.1, 3.77)).toBe(3.77); // fits: unchanged
  expect(timeLimit(3.9, 0.1, 3.77)).toBe(4.29); // over the old limit: a new one
  expect(timeLimit(2.0, 0.1, 3.77)).toBe(2.2); // far under: tightened
  expect(timeLimit(3.4, 0.1, undefined)).toBe(3.74);
});

test('only files that ship in the game or measure it need the check', async () => {
  const { paths } = await loadConfig();
  const hit = (file: string) => performanceFiles([file], paths).length === 1;
  for (const file of [
    'src/game/render.ts',
    'src/App.tsx',
    'src/rig/stickman.json',
    'public/assets/stage/sky.webp',
    'blender/models/skeleton/skeleton-body.glb',
    'index.html',
    'package.json',
    'bun.lock',
    'vite.config.ts',
    'vite-meshopt-glb.ts',
    'performance.json',
    'scripts/perf-run.ts',
    '.github/workflows/performance.yml',
  ])
    expect([file, hit(file)]).toEqual([file, true]);
  for (const file of [
    'README.md',
    'PERFORMANCE.md',
    'AGENTS.md',
    'concept-art/renders/08-ui/menu.webp',
    'blender/skeleton.blend',
    'blender/textures/skeleton/bone.png',
    'reaper/neon-chainsaw/neon-chainsaw.rpp',
    'scripts/game-shot.ts',
    'stage/layers/sky.png',
    'docs/3D_PIPELINE.md',
    '.github/workflows/deploy.yml',
  ])
    expect([file, hit(file)]).toEqual([file, false]);
});

test('a status description is cut at the 140 characters GitHub keeps', () => {
  expect(shortDescription('short')).toBe('short');
  expect(shortDescription('x'.repeat(200))).toHaveLength(140);
});

test('a run without GPU timer results fails its GPU limit: null in the JSON is not 0 ms', () => {
  const phase = { frames: 1200, drawnFrames: 600, gpuTotal: null } as Phase;
  const run = { phases: { menu: phase, fight: phase } } as Run;
  const gpu = profileMetrics('software', run).find((m) => m.id === 'software / GPU ms per tick')!;
  expect(gpu.value).toBeNaN();
  expect(judge([gpu], { limits: { software: { 'GPU ms per tick': 215 } }, scenario: {} })[0]!.verdict).toBe(
    'over',
  );
});

test('first draw includes completed responses once, independently of model and music totals', async () => {
  const dir = await mkdtemp(`${tmpdir()}/perf-download-`);
  try {
    for (const name of ['ui.webp', 'cast.glb', 'music/song.m4a', 'effects.mp3'])
      await Bun.write(`${dir}/${name}`, new Uint8Array(1024));
    const metrics = await downloadMetrics(
      [
        { url: 'ui.webp?v=2', end: 101 },
        { url: 'ui.webp', end: 100 },
        { url: 'cast.glb', end: 99 },
        { url: 'music/song.m4a', end: 102 },
        { url: 'effects.mp3', end: 101 },
      ],
      100,
      dir,
    );
    expect(Object.fromEntries(metrics.map((m) => [m.id, m.value]))).toEqual({
      'download / first frame KB': 2,
      'download / models KB': 1,
      'download / music KB': 1,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('one stall over 50 ms fails the throttled phone gate', async () => {
  const run = { phases: { fight: { frames: 100, hitches: 1 } }, load: { firstDraw: 100 } } as Run;
  const rows = judge(profileMetrics('phone-cpu4x', run), await loadConfig());
  expect(rows.find((r) => r.id === 'phone-cpu4x / stalls over 50 ms')?.verdict).toBe('over');
});
