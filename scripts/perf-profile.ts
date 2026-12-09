// Summarize a CPU profile written by `bun run perf:run --profile`: the functions that take the
// most time of their own, and the most time with what they call (the game's own functions only).
//
//   bun run perf:profile [FILE]   (default .cache/perf/<newest>.cpuprofile)
//
// Open the same file in Chrome DevTools (Performance panel, "Load profile") for the flame chart.
import { resolve } from 'node:path';

interface Node {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  children?: number[];
}
interface Profile {
  nodes: Node[];
  samples: number[];
  timeDeltas: number[];
  startTime: number;
  endTime: number;
}

const root = resolve(import.meta.dir, '..');
let file = process.argv[2];
if (!file) {
  const found = [...new Bun.Glob('.cache/perf/**/*.cpuprofile').scanSync({ cwd: root })];
  found.sort((a, b) => Bun.file(`${root}/${b}`).lastModified - Bun.file(`${root}/${a}`).lastModified);
  if (!found.length) throw new Error('No profile: run `bun run perf:run --profile` first');
  file = `${root}/${found[0]}`;
}
const p = (await Bun.file(file).json()) as Profile;
const byId = new Map(p.nodes.map((n) => [n.id, n]));
const parent = new Map<number, number>();
for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);

const self = new Map<number, number>();
p.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (p.timeDeltas[i] ?? 0) / 1000));
const total = (p.endTime - p.startTime) / 1000;
const where = (n: Node) => {
  const f = n.callFrame;
  const at = f.url.replace(/^.*\/assets\//, '').replace(/^.*\/src\//, 'src/');
  return `${f.functionName || '(anonymous)'} ${at ? `${at}:${f.lineNumber + 1}` : ''}`.trim();
};

// own time, per function
const own = new Map<string, number>();
for (const [id, ms] of self) {
  const key = where(byId.get(id)!);
  own.set(key, (own.get(key) ?? 0) + ms);
}
// time with callees, counted once per sample per function
const inclusive = new Map<string, number>();
p.samples.forEach((id, i) => {
  const seen = new Set<string>();
  for (let n: number | undefined = id; n !== undefined; n = parent.get(n)) {
    const key = where(byId.get(n)!);
    if (seen.has(key)) continue;
    seen.add(key);
    inclusive.set(key, (inclusive.get(key) ?? 0) + (p.timeDeltas[i] ?? 0) / 1000);
  }
});

const top = (m: Map<string, number>, filter: (k: string) => boolean, n: number) =>
  [...m]
    .filter(([k]) => filter(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([fn, ms]) => ({
      function: fn,
      ms: Math.round(ms),
      '% of profile': ((ms / total) * 100).toFixed(1),
    }));

console.log(`${file}: ${(total / 1000).toFixed(1)} s`);
console.log('\nOwn time (all code, including the browser: (idle), (program), (garbage collector))');
console.table(top(own, () => true, 20));
console.log('\nTime with callees, the game and three.js only');
console.table(top(inclusive, (k) => /index-|src\//.test(k) && !/^\(/.test(k), 25));
