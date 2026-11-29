// Pixel measurements of the sheep sprites, shared by the sheep rig helper
// scripts. The sheep is a white fleece blob with a 4 px black outline, a
// filled black head and thin black legs. Coordinates are sprite pixels;
// values are pixel centres (pixel x covers [x, x+1)), as in the rig.
import { PNG } from 'pngjs';
import { resolve } from 'node:path';

export type P = [number, number];
const root = resolve(import.meta.dir, '..');
const original = await Bun.file(`${root}/src/game/original.json`).json();
const pages: PNG[] = [];
for (const p of original.pages as string[])
  pages.push(PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${p}`).arrayBuffer())));

export class Frame {
  W: number;
  H: number;
  white: Uint8Array;
  black: Uint8Array;
  constructor(
    public sprite: string,
    public index: number,
  ) {
    const meta = original.sprites[sprite];
    const f = meta.frames[index];
    const pg = pages[f.page]!;
    this.W = meta.width;
    this.H = meta.height;
    this.white = new Uint8Array(this.W * this.H);
    this.black = new Uint8Array(this.W * this.H);
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++) {
        const si = ((f.y + y) * pg.width + f.x + x) * 4;
        if (pg.data[si + 3]! < 128) continue;
        if (pg.data[si]! > 128) this.white[y * this.W + x] = 1;
        else this.black[y * this.W + x] = 1;
      }
  }
  static count(sprite: string) {
    return original.sprites[sprite].frames.length as number;
  }
  at(m: Uint8Array, x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.W && y < this.H ? m[y * this.W + x]! : 0;
  }
  points(m: Uint8Array): P[] {
    const out: P[] = [];
    for (let i = 0; i < m.length; i++) if (m[i]) out.push([i % this.W, Math.floor(i / this.W)]);
    return out;
  }
  dilate(m: Uint8Array, r2: number) {
    const out = new Uint8Array(m.length),
      r = Math.ceil(Math.sqrt(r2));
    for (const [x, y] of this.points(m))
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++)
          if (dx * dx + dy * dy <= r2) {
            const X = x + dx,
              Y = y + dy;
            if (X >= 0 && Y >= 0 && X < this.W && Y < this.H) out[Y * this.W + X] = 1;
          }
    return out;
  }
  erode(m: Uint8Array, r2: number) {
    const inv = m.map((v) => (v ? 0 : 1));
    return this.dilate(inv, r2).map((v) => (v ? 0 : 1));
  }
  components(m: Uint8Array): P[][] {
    const seen = new Uint8Array(m.length);
    const out: P[][] = [];
    for (let i = 0; i < m.length; i++) {
      if (!m[i] || seen[i]) continue;
      const comp: P[] = [];
      const stack = [i];
      seen[i] = 1;
      while (stack.length) {
        const j = stack.pop()!;
        const x = j % this.W,
          y = Math.floor(j / this.W);
        comp.push([x, y]);
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = x + dx,
              Y = y + dy;
            if (X < 0 || Y < 0 || X >= this.W || Y >= this.H) continue;
            const k = Y * this.W + X;
            if (m[k] && !seen[k]) {
              seen[k] = 1;
              stack.push(k);
            }
          }
      }
      out.push(comp);
    }
    return out.sort((a, b) => b.length - a.length);
  }
  mask(ps: P[]) {
    const m = new Uint8Array(this.W * this.H);
    for (const [x, y] of ps) m[y * this.W + x] = 1;
    return m;
  }
}

export const mean = (ps: P[]): P => [
  ps.reduce((s, p) => s + p[0], 0) / ps.length,
  ps.reduce((s, p) => s + p[1], 0) / ps.length,
];
export const rot = ([x, y]: P, deg: number): P => {
  const a = (deg * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};
export const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
export const len = (a: P) => Math.hypot(a[0], a[1]);
export const r1 = (v: number) => Math.round(v * 10) / 10;
export const fmt = (p: P) => `(${r1(p[0])},${r1(p[1])})`;

/**
 * Fleece rotation relative to a reference frame: the fleece is the same
 * drawing on every frame, only moved and turned, so the angle that best
 * overlays the reference white blob on this one is the body's rotation.
 */
export function fleeceAngle(ref: Frame, fr: Frame, range = 70) {
  const refPts = ref.points(ref.white),
    rc = mean(refPts),
    fc = mean(fr.points(fr.white));
  const total = refPts.length + fr.points(fr.white).length;
  let best = { deg: 0, score: -1, dx: 0, dy: 0 };
  for (let deg = -range; deg <= range; deg += 0.5)
    for (let dx = -2; dx <= 2; dx++)
      for (let dy = -2; dy <= 2; dy++) {
        let hit = 0;
        for (const p of refPts) {
          const q = add(add(rot(sub(p, rc), deg), fc), [dx, dy]);
          if (fr.at(fr.white, Math.round(q[0]), Math.round(q[1]))) hit++;
        }
        const score = (2 * hit) / total;
        if (
          score > best.score + 1e-9 ||
          (Math.abs(score - best.score) <= 1e-9 && Math.abs(deg) < Math.abs(best.deg))
        )
          best = { deg, score, dx, dy };
      }
  return best;
}

/** Black pixels that are not part of the fleece outline (more than ~4 px from white). */
export function freeBlack(fr: Frame) {
  const band = fr.dilate(fr.white, 18);
  return fr.black.map((v, i) => (v && !band[i] ? 1 : 0));
}

export interface Stroke {
  root: P;
  end: P;
  /** centreline from root to end */
  line: P[];
  n: number;
}

/** Thin stroke: centreline by geodesic distance from the pixels touching `start`. */
export function stroke(fr: Frame, comp: P[], start: Uint8Array): Stroke {
  const W = fr.W;
  const inComp = new Set(comp.map(([x, y]) => y * W + x));
  const seeds = comp.filter(([x, y]) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (fr.at(start, x + dx, y + dy)) return true;
    return false;
  });
  const dist = new Map<number, number>();
  let q = (seeds.length ? seeds : [comp[0]!]).map(([x, y]) => y * W + x);
  for (const k of q) dist.set(k, 0);
  while (q.length) {
    const next: number[] = [];
    for (const k of q) {
      const x = k % W,
        y = Math.floor(k / W);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const K = (y + dy) * W + x + dx;
          if (inComp.has(K) && !dist.has(K)) {
            dist.set(K, dist.get(k)! + 1);
            next.push(K);
          }
        }
    }
    q = next;
  }
  const maxD = Math.max(...dist.values());
  const line: P[] = [];
  for (let d = 0; d <= maxD; d++) {
    const ps = [...dist].filter(([, v]) => v === d).map(([k]) => [k % W, Math.floor(k / W)] as P);
    if (ps.length) line.push(mean(ps));
  }
  // the last level is often a single pixel corner: average the last two levels for the tip
  const end = line.length > 1 ? mean([line[line.length - 1]!, line[line.length - 2]!]) : line[0]!;
  return { root: line[0]!, end, line, n: comp.length };
}

/** Douglas–Peucker simplification of a centreline. */
export function simplify(line: P[], eps: number): P[] {
  if (line.length < 3) return line;
  const a = line[0]!,
    b = line[line.length - 1]!;
  const L = len(sub(b, a)) || 1;
  let best = 0,
    at = 0;
  line.forEach((p, i) => {
    const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L;
    if (d > best) {
      best = d;
      at = i;
    }
  });
  if (best <= eps) return [a, b];
  return [...simplify(line.slice(0, at + 1), eps).slice(0, -1), ...simplify(line.slice(at), eps)];
}
