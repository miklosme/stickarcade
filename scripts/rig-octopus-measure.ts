// Measures the octopus sprites for rigging: body silhouette, eyes and the
// tentacle's medial line, per frame. Prints JSON; used by rig-octopus-build.ts.
//
//   bun scripts/rig-octopus-measure.ts <sprite> [frame]
import { frames, type Frame } from './rig-octopus-pixels';

type P = [number, number];
const N8: P[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** 8-connected components of pixels where `pred` holds. */
export function components(f: Frame, pred: (x: number, y: number) => boolean): P[][] {
  const seen = new Uint8Array(f.w * f.h);
  const out: P[][] = [];
  for (let y = 0; y < f.h; y++)
    for (let x = 0; x < f.w; x++) {
      if (seen[y * f.w + x] || !pred(x, y)) continue;
      const comp: P[] = [];
      const stack: P[] = [[x, y]];
      seen[y * f.w + x] = 1;
      while (stack.length) {
        const [cx, cy] = stack.pop()!;
        comp.push([cx, cy]);
        for (const [dx, dy] of N8) {
          const nx = cx + dx,
            ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= f.w || ny >= f.h || seen[ny * f.w + nx] || !pred(nx, ny)) continue;
          seen[ny * f.w + nx] = 1;
          stack.push([nx, ny]);
        }
      }
      out.push(comp);
    }
  return out.sort((a, b) => b.length - a.length);
}

/** Zhang–Suen thinning of a pixel set; returns the 1-px centre line. */
export function thin(pixels: P[], w: number, h: number): P[] {
  const g = new Uint8Array((w + 2) * (h + 2));
  const W = w + 2;
  for (const [x, y] of pixels) g[(y + 1) * W + x + 1] = 1;
  const nb = (i: number) =>
    [
      g[i - W],
      g[i - W + 1],
      g[i + 1],
      g[i + W + 1],
      g[i + W],
      g[i + W - 1],
      g[i - 1],
      g[i - W - 1],
    ] as number[];
  let changed = true;
  while (changed) {
    changed = false;
    for (const step of [0, 1]) {
      const del: number[] = [];
      for (let i = W; i < g.length - W; i++) {
        if (!g[i]) continue;
        const p = nb(i);
        const B = p.reduce((s, v) => s + v, 0);
        if (B < 2 || B > 6) continue;
        let A = 0;
        for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) A++;
        if (A !== 1) continue;
        if (
          step === 0
            ? p[0]! * p[2]! * p[4]! || p[2]! * p[4]! * p[6]!
            : p[0]! * p[2]! * p[6]! || p[0]! * p[4]! * p[6]!
        )
          continue;
        del.push(i);
      }
      for (const i of del) g[i] = 0;
      if (del.length) changed = true;
    }
  }
  const out: P[] = [];
  for (let i = 0; i < g.length; i++) if (g[i]) out.push([(i % W) - 1, Math.floor(i / W) - 1]);
  return out;
}

/** BFS distances over a pixel set (8-connected, diagonal = √2 approximated by Dijkstra). */
export function geodesic(pixels: P[], from: P) {
  const key = (p: P) => p[0] * 10000 + p[1];
  const set = new Set(pixels.map(key));
  const dist = new Map<number, number>([[key(from), 0]]);
  const prev = new Map<number, number>();
  const queue: [number, P][] = [[0, from]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, p] = queue.shift()!;
    if (d > (dist.get(key(p)) ?? Infinity)) continue;
    for (const [dx, dy] of N8) {
      const q: P = [p[0] + dx, p[1] + dy];
      if (!set.has(key(q))) continue;
      const nd = d + Math.hypot(dx, dy);
      if (nd < (dist.get(key(q)) ?? Infinity)) {
        dist.set(key(q), nd);
        prev.set(key(q), key(p));
        queue.push([nd, q]);
      }
    }
  }
  const unkey = (k: number): P => [Math.floor(k / 10000), k % 10000];
  const path = (to: P) => {
    const out: P[] = [to];
    let k = key(to);
    while (prev.has(k)) {
      k = prev.get(k)!;
      out.unshift(unkey(k));
    }
    return out;
  };
  return { dist, key, unkey, path };
}

export interface Measure {
  frame: number;
  /** Body silhouette pixel count and bounding box. */
  body: {
    n: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
    groundL: number;
    groundR: number;
  };
  /** Outline extents per row: [y, leftmost, rightmost] (outer edges, pixel coords). */
  rows: [number, number, number][];
  /** White blobs (eye shine): centroid in sprite px (pixel centres) and size. */
  whites: { x: number; y: number; n: number }[];
  /** Dark marks inside the body that are not part of the outline. */
  marks: { x: number; y: number; n: number; w: number; h: number }[];
  /** Tentacle medial line, root end first (pixel centres), and its mask size. */
  tentacle?: { n: number; line: P[]; groundRun?: [number, number] };
}

export function measure(sprite: string): Measure[] {
  return frames(sprite).map((f, frame) => {
    const solid = components(f, (x, y) => f.at(x, y) !== 0);
    // the body is the biggest blob touching the bottom row near the origin
    const body = solid[0]!;
    const bodySet = new Set(body.map(([x, y]) => y * f.w + x));
    let left = 1e9,
      right = -1,
      top = 1e9,
      bottom = -1;
    const rowMap = new Map<number, [number, number]>();
    for (const [x, y] of body) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      const r = rowMap.get(y) ?? [1e9, -1];
      rowMap.set(y, [Math.min(r[0], x), Math.max(r[1], x)]);
    }
    const rows = [...rowMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([y, [l, r]]) => [y, l, r + 1] as [number, number, number]);
    const g = rowMap.get(f.h - 1);
    const whites = components(f, (x, y) => f.at(x, y) === 3 && bodySet.has(y * f.w + x)).map((c) => ({
      x: c.reduce((s, p) => s + p[0], 0) / c.length + 0.5,
      y: c.reduce((s, p) => s + p[1], 0) / c.length + 0.5,
      n: c.length,
    }));
    // exterior: empty pixels connected to the frame border; outline = dark pixels touching exterior (8-conn)
    const ext = new Uint8Array(f.w * f.h);
    const st: P[] = [];
    for (let x = 0; x < f.w; x++)
      for (const y of [0])
        if (!f.at(x, y)) {
          ext[y * f.w + x] = 1;
          st.push([x, y]);
        }
    for (let y = 0; y < f.h; y++)
      for (const x of [0, f.w - 1])
        if (!f.at(x, y) && !ext[y * f.w + x]) {
          ext[y * f.w + x] = 1;
          st.push([x, y]);
        }
    while (st.length) {
      const [x, y] = st.pop()!;
      for (const [dx, dy] of N8.slice(0, 4)) {
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= f.w || ny >= f.h || ext[ny * f.w + nx] || f.at(nx, ny)) continue;
        ext[ny * f.w + nx] = 1;
        st.push([nx, ny]);
      }
    }
    const nearExt = (x: number, y: number, r: number) => {
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const nx = x + dx,
            ny = y + dy;
          if (nx < 0 || nx >= f.w || ny < 0) return true;
          if (ny >= f.h) continue;
          if (ext[ny * f.w + nx]) return true;
        }
      return false;
    };
    const marks = components(f, (x, y) => f.at(x, y) === 1 && bodySet.has(y * f.w + x) && !nearExt(x, y, 4))
      .filter((c) => c.length >= 3)
      .map((c) => {
        const xs = c.map((p) => p[0]),
          ys = c.map((p) => p[1]);
        return {
          x: xs.reduce((s, v) => s + v, 0) / c.length + 0.5,
          y: ys.reduce((s, v) => s + v, 0) / c.length + 0.5,
          n: c.length,
          w: Math.max(...xs) - Math.min(...xs) + 1,
          h: Math.max(...ys) - Math.min(...ys) + 1,
        };
      });
    const m: Measure = {
      frame,
      body: {
        n: body.length,
        left,
        right: right + 1,
        top,
        bottom: bottom + 1,
        groundL: g?.[0] ?? NaN,
        groundR: (g?.[1] ?? NaN) + 1,
      },
      rows,
      whites,
      marks,
    };
    const tent = solid[1];
    if (tent && tent.length > 15) {
      const sk = thin(tent, f.w, f.h);
      // root end: the centre-line pixel lowest (nearest the ground), leftmost on ties
      const start = [...sk].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
      const gs = geodesic(sk, start);
      let far = start,
        best = -1;
      for (const p of sk) {
        const d = gs.dist.get(gs.key(p)) ?? -1;
        if (d > best) {
          best = d;
          far = p;
        }
      }
      const line = gs.path(far).map(([x, y]) => [x + 0.5, y + 0.5] as P);
      const gr = tent.filter(([, y]) => y === f.h - 1).map(([x]) => x);
      m.tentacle = {
        n: tent.length,
        line,
        groundRun: gr.length ? [Math.min(...gr), Math.max(...gr) + 1] : undefined,
      };
      // true tip: the tentacle pixel geodesically farthest from the centre-line start
      const gt = geodesic(tent, start);
      let tip = start;
      best = -1;
      for (const p of tent) {
        const d = gt.dist.get(gt.key(p)) ?? -1;
        if (d > best) {
          best = d;
          tip = p;
        }
      }
      (m.tentacle as { tip?: P }).tip = [tip[0] + 0.5, tip[1] + 0.5];
    }
    return m;
  });
}

if (import.meta.main) {
  const [sprite, only] = process.argv.slice(2);
  const ms = measure(sprite!).filter((m) => only === undefined || m.frame === +only);
  for (const m of ms) {
    const { rows, ...rest } = m;
    const t = rest.tentacle;
    console.log(
      JSON.stringify({
        ...rest,
        tentacle: t && {
          ...t,
          line: `${t.line.length} px: ${JSON.stringify(t.line[0])} → ${JSON.stringify(t.line.at(-1))}`,
        },
        rows: rows.length,
      }),
    );
  }
}
