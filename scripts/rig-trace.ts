// Trace line-art sprite frames into a stroke graph to help place rig joints.
// For each frame it thins the drawing to 1-px centrelines and prints:
//   loops  – enclosed holes (e.g. the head circle): centre and radius
//   nodes  – E = stroke end (hand, foot), J = junction (neck, hip)
//   paths  – each stroke between two nodes, with its bends (elbow, knee)
// All coordinates are original sprite pixels, integer, (0,0) top-left.
//
//   bun scripts/rig-trace.ts <sprite> [--frames a-b] [--eps 2.5] [--min 6]
import { PNG } from 'pngjs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
const sprite = args[0]!;
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const original = await Bun.file(`${root}/src/game/original.json`).json();
const meta = original.sprites[sprite];
if (!meta) throw new Error(`unknown sprite ${sprite}`);
const pages: PNG[] = [];
for (const p of original.pages as string[])
  pages.push(PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${p}`).arrayBuffer())));
const eps = Number(opt('eps') ?? 2.5);
const minLen = Number(opt('min') ?? 6);
const total = meta.frames.length as number;
const [f0, f1] = (opt('frames') ?? `0-${total - 1}`).split('-').map(Number) as [number, number];

const N8 = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;

function mask(frame: number) {
  const f = meta.frames[frame],
    pg = pages[f.page]!,
    w = f.w as number,
    h = f.h as number;
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      m[y * w + x] = pg.data[((f.y + y) * pg.width + f.x + x) * 4 + 3]! > 100 ? 1 : 0;
  return { m, w, h };
}

function thin(m: Uint8Array, w: number, h: number) {
  const g = m.slice();
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : g[y * w + x]!);
  let changed = true;
  while (changed) {
    changed = false;
    for (const pass of [0, 1]) {
      const del: number[] = [];
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (!g[y * w + x]) continue;
          // P2..P9 clockwise from north
          const p = [
            at(x, y - 1),
            at(x + 1, y - 1),
            at(x + 1, y),
            at(x + 1, y + 1),
            at(x, y + 1),
            at(x - 1, y + 1),
            at(x - 1, y),
            at(x - 1, y - 1),
          ];
          const b = p.reduce((s, v) => s + v, 0);
          if (b < 2 || b > 6) continue;
          let a = 0;
          for (let i = 0; i < 8; i++) if (!p[i] && p[(i + 1) % 8]) a++;
          if (a !== 1) continue;
          if (
            pass === 0
              ? p[0]! * p[2]! * p[4]! || p[2]! * p[4]! * p[6]!
              : p[0]! * p[2]! * p[6]! || p[0]! * p[4]! * p[6]!
          )
            continue;
          del.push(y * w + x);
        }
      for (const i of del) g[i] = 0;
      if (del.length) changed = true;
    }
  }
  return g;
}

function holes(m: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(w * h);
  const out: { cx: number; cy: number; r: number; area: number }[] = [];
  const fill = (start: number) => {
    const stack = [start],
      px: number[] = [];
    seen[start] = 1;
    let border = false;
    while (stack.length) {
      const i = stack.pop()!,
        x = i % w,
        y = (i / w) | 0;
      px.push(i);
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!seen[j] && !m[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    return { px, border };
  };
  for (let i = 0; i < w * h; i++)
    if (!m[i] && !seen[i]) {
      const { px, border } = fill(i);
      if (border || px.length < 20) continue;
      let sx = 0,
        sy = 0;
      for (const p of px) {
        sx += p % w;
        sy += (p / w) | 0;
      }
      out.push({
        cx: sx / px.length,
        cy: sy / px.length,
        r: Math.sqrt(px.length / Math.PI),
        area: px.length,
      });
    }
  return out;
}

function rdp(pts: [number, number][], e: number): [number, number][] {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0]!,
    [bx, by] = pts[pts.length - 1]!;
  const len = Math.hypot(bx - ax, by - ay) || 1;
  let best = 0,
    bi = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i]!;
    const d = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
    if (d > best) {
      best = d;
      bi = i;
    }
  }
  if (best <= e) return [pts[0]!, pts[pts.length - 1]!];
  return [...rdp(pts.slice(0, bi + 1), e).slice(0, -1), ...rdp(pts.slice(bi), e)];
}

function graph(g: Uint8Array, w: number, h: number) {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && g[y * w + x] === 1;
  const nb = (i: number) => {
    const x = i % w,
      y = (i / w) | 0,
      out: number[] = [];
    for (const [dx, dy] of N8) if (on(x + dx, y + dy)) out.push((y + dy) * w + x + dx);
    return out;
  };
  // Crossing number: count 0→1 transitions around the 8-ring. 1 = stroke
  // end, 2 = stroke interior, ≥3 = junction. Unlike a plain neighbour count
  // it does not mistake diagonal stair-steps for junctions.
  const ring = [
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
  ] as const;
  const degree = new Map<number, number>();
  for (let i = 0; i < w * h; i++)
    if (g[i]) {
      const x = i % w,
        y = (i / w) | 0;
      let t = 0;
      for (let k = 0; k < 8; k++) {
        const [ax, ay] = ring[k]!,
          [bx, by] = ring[(k + 1) % 8]!;
        if (!on(x + ax, y + ay) && on(x + bx, y + by)) t++;
      }
      degree.set(i, nb(i).length === 1 ? 1 : t);
    }
  // Node pixels: stroke ends, and junctions. Junction pixels closer than
  // 4 px belong to one junction (a thick crossing thins to a small cluster).
  const nodeOf = new Map<number, number>();
  const nodes: { kind: 'E' | 'J'; x: number; y: number; px: number[] }[] = [];
  const junctionPx = [...degree].filter(([, d]) => d >= 3).map(([i]) => i);
  for (const i of junctionPx) {
    if (nodeOf.has(i)) continue;
    const px = [i];
    nodeOf.set(i, nodes.length);
    for (let k = 0; k < px.length; k++)
      for (const j of junctionPx)
        if (!nodeOf.has(j) && Math.hypot((j % w) - (px[k]! % w), ((j / w) | 0) - ((px[k]! / w) | 0)) < 4) {
          nodeOf.set(j, nodes.length);
          px.push(j);
        }
    nodes.push({ kind: 'J', x: 0, y: 0, px });
  }
  for (const [i, d] of degree)
    if (d === 1 && !nodeOf.has(i)) {
      nodeOf.set(i, nodes.length);
      nodes.push({ kind: 'E', x: 0, y: 0, px: [i] });
    }
  for (const n of nodes) {
    n.x = Math.round(n.px.reduce((s, p) => s + (p % w), 0) / n.px.length);
    n.y = Math.round(n.px.reduce((s, p) => s + ((p / w) | 0), 0) / n.px.length);
  }
  // Strokes: connected pieces of the centreline once node pixels are removed.
  // Each is ordered along its shortest path between the nodes it touches.
  const comp = new Map<number, number>();
  const pieces: number[][] = [];
  for (const i of degree.keys()) {
    if (nodeOf.has(i) || comp.has(i)) continue;
    const px = [i];
    comp.set(i, pieces.length);
    for (let k = 0; k < px.length; k++)
      for (const j of nb(px[k]!))
        if (!nodeOf.has(j) && !comp.has(j)) {
          comp.set(j, pieces.length);
          px.push(j);
        }
    pieces.push(px);
  }
  const paths: { a: number; b: number; pts: [number, number][] }[] = [];
  for (const px of pieces) {
    const inPiece = new Set(px);
    const touch = new Map<number, number>(); // node → first piece pixel touching it
    for (const p of px)
      for (const j of nb(p)) if (nodeOf.has(j) && !touch.has(nodeOf.get(j)!)) touch.set(nodeOf.get(j)!, p);
    const ends = [...touch.keys()];
    if (!ends.length) continue; // closed loop (e.g. a detached head ring)
    // BFS tree from the pixel touching the first node; the union of tree
    // paths to every other touched node is split wherever it branches (those
    // branch pixels are junctions the pixel test missed).
    const a = ends[0]!;
    const root = touch.get(a)!;
    const parent = new Map<number, number>([[root, -1]]);
    const queue = [root];
    for (let k = 0; k < queue.length; k++)
      for (const j of nb(queue[k]!))
        if (inPiece.has(j) && !parent.has(j)) {
          parent.set(j, queue[k]!);
          queue.push(j);
        }
    const targets = new Map<number, number>(); // pixel → node index
    for (const t of ends.slice(1)) targets.set(touch.get(t)!, t);
    if (ends.length === 1) {
      // stroke leaving one node and returning to it, or a free stroke end
      const far = queue[queue.length - 1]!;
      if (px.length >= minLen) targets.set(far, -1);
    }
    const kids = new Map<number, number>();
    for (const t of targets.keys())
      for (let c = t; parent.get(c)! !== -1; c = parent.get(c)!) {
        const up = parent.get(c)!;
        kids.set(up, (kids.get(up) ?? 0) + (c === t || !kids.has(c) ? 1 : 0));
      }
    // recount properly: number of distinct children in the union tree
    const childSets = new Map<number, Set<number>>();
    for (const t of targets.keys())
      for (let c = t; parent.get(c)! !== -1; c = parent.get(c)!) {
        const up = parent.get(c)!;
        if (!childSets.has(up)) childSets.set(up, new Set());
        childSets.get(up)!.add(c);
      }
    const label = new Map<number, number>([[root, a]]);
    for (const [pixel, set] of childSets)
      if (set.size >= 2 && pixel !== root) {
        label.set(pixel, nodes.length);
        nodes.push({ kind: 'J', x: pixel % w, y: (pixel / w) | 0, px: [pixel] });
      }
    for (const [t, n] of targets) {
      if (n === -1) {
        label.set(t, nodes.length);
        nodes.push({ kind: 'E', x: t % w, y: (t / w) | 0, px: [t] });
      } else label.set(t, n);
    }
    const seen = new Set<number>();
    for (const t of targets.keys()) {
      let pts: [number, number][] = [];
      let from = t;
      for (let c = t; c !== -1; c = parent.get(c)!) {
        pts.push([c % w, (c / w) | 0]);
        if (c !== from && label.has(c)) {
          if (!seen.has(from)) {
            seen.add(from);
            const na = label.get(c)!,
              nbn = label.get(from)!;
            const full: [number, number][] = [
              [nodes[na]!.x, nodes[na]!.y],
              ...pts.reverse(),
              [nodes[nbn]!.x, nodes[nbn]!.y],
            ];
            const spur = nodes[na]!.kind !== nodes[nbn]!.kind && full.length < minLen;
            if (!spur) paths.push({ a: na, b: nbn, pts: full });
          }
          from = c;
          pts = [[c % w, (c / w) | 0]];
        }
      }
    }
  }
  return { nodes, paths };
}

const fmt = (p: [number, number]) => `(${p[0]},${p[1]})`;
for (let frame = f0; frame <= (f1 ?? f0); frame++) {
  const { m, w, h } = mask(frame);
  const g = thin(m, w, h);
  const { nodes, paths } = graph(g, w, h);
  const lines = [`== ${sprite} frame ${frame}`];
  for (const o of holes(m, w, h))
    lines.push(`  loop centre (${o.cx.toFixed(1)},${o.cy.toFixed(1)}) r≈${o.r.toFixed(1)}`);
  lines.push(`  nodes ${nodes.map((n, i) => `${n.kind}${i}${fmt([n.x, n.y])}`).join(' ')}`);
  for (const p of paths) {
    const simple = rdp(p.pts, eps);
    const len = p.pts.length;
    lines.push(
      `  ${nodes[p.a]!.kind}${p.a}→${nodes[p.b]!.kind}${p.b} len ${len}: ${simple.map(fmt).join(' ')}`,
    );
  }
  console.log(lines.join('\n'));
}
