// Measure the crate corners in every frame of the crate sprites, for the
// crates rig (src/rig/data/crates.json). Each crate sprite draws one rigid
// crate (no lid or loose planks), so a pose is its four outer corners.
//
//   bun scripts/rig-crates-fit.ts [sprite...] [--write]
//
// Per frame: take the silhouette (alpha), fit the minimum-area rectangle to
// its hull for the orientation, fit a line to each of the four sides (corner
// rounding excluded) and intersect neighbouring sides: the corners of the
// hand-drawn quad. Then name them: the drawn diagonal brace runs from the
// bottom-left to the top-right corner of the resting crate, which fixes the
// rotation modulo 180°; the remaining 180° is resolved by continuity,
// walking back from the last frame (the crate at rest).
//
// Without --write it prints a table (rotation, step, brace contrast, side
// lengths) to check the result; --write replaces the poses in
// src/rig/data/crates.json and keeps its other fields (notes, meta).
import { PNG } from 'pngjs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
const SPRITES = ['s_box1', 's_box2', 's_box3', 's_box_roll1', 's_box_roll2'];
const sprites = args.filter((a) => !a.startsWith('--'));

const original = await Bun.file(`${root}/src/game/original.json`).json();
const pages: PNG[] = [];
for (const p of original.pages as string[])
  pages.push(PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${p}`).arrayBuffer())));

type P = [number, number];
const NAMES = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const;

function framePixels(sprite: string, frame: number) {
  const f = original.sprites[sprite].frames[frame],
    pg = pages[f.page]!;
  const w = f.w as number,
    h = f.h as number;
  const rgba = (x: number, y: number) => {
    const i = ((f.y + y) * pg.width + f.x + x) * 4;
    return [pg.data[i]!, pg.data[i + 1]!, pg.data[i + 2]!, pg.data[i + 3]!];
  };
  return { w, h, rgba };
}

/** Largest 4-connected opaque component. */
function silhouette(w: number, h: number, rgba: (x: number, y: number) => number[]) {
  const opaque = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) opaque[y * w + x] = rgba(x, y)[3]! >= 128 ? 1 : 0;
  const label = new Int32Array(w * h);
  let best = 0,
    bestSize = 0,
    next = 0;
  for (let i = 0; i < w * h; i++) {
    if (!opaque[i] || label[i]) continue;
    const id = ++next;
    const stack = [i];
    label[i] = id;
    let size = 0;
    while (stack.length) {
      const j = stack.pop()!;
      size++;
      const x = j % w,
        y = (j - x) / w;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (opaque[k] && !label[k]) {
          label[k] = id;
          stack.push(k);
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      best = id;
    }
  }
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) m[i] = label[i] === best ? 1 : 0;
  // fill holes (background not reachable from the border)
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const j = stack.pop()!;
    if (outside[j] || m[j]) continue;
    outside[j] = 1;
    const x = j % w,
      y = (j - x) / w;
    if (x > 0) stack.push(j - 1);
    if (x < w - 1) stack.push(j + 1);
    if (y > 0) stack.push(j - w);
    if (y < h - 1) stack.push(j + w);
  }
  for (let i = 0; i < w * h; i++) if (!outside[i]) m[i] = 1;
  return m;
}

/** Silhouette edge samples on pixel boundaries (pixel x covers [x, x+1)). */
function edgePoints(m: Uint8Array, w: number, h: number): P[] {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]!);
  const out: P[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!at(x, y)) continue;
      if (!at(x + 1, y)) out.push([x + 1, y + 0.5]);
      if (!at(x - 1, y)) out.push([x, y + 0.5]);
      if (!at(x, y + 1)) out.push([x + 0.5, y + 1]);
      if (!at(x, y - 1)) out.push([x + 0.5, y]);
    }
  return out;
}

function hull(points: P[]): P[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P[] = [],
    upper: P[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, q) <= 0) lower.pop();
    lower.push(q);
  }
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Minimum-area enclosing rectangle: angle (of one side, in [0, 90°)) and centre. */
function minRect(h: P[]) {
  let best = { area: Infinity, angle: 0, cx: 0, cy: 0 };
  for (let i = 0; i < h.length; i++) {
    const a = h[i]!,
      b = h[(i + 1) % h.length]!;
    let angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    angle = ((angle % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
    const c = Math.cos(angle),
      s = Math.sin(angle);
    let u0 = Infinity,
      u1 = -Infinity,
      v0 = Infinity,
      v1 = -Infinity;
    for (const [x, y] of h) {
      const u = x * c + y * s,
        v = -x * s + y * c;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area < best.area) {
      const um = (u0 + u1) / 2,
        vm = (v0 + v1) / 2;
      best = { area, angle, cx: um * c - vm * s, cy: um * s + vm * c };
    }
  }
  // prefer the angle in (-45°, 45°]
  if (best.angle > Math.PI / 4) best.angle -= Math.PI / 2;
  return best;
}

/** Total-least-squares line through points: centroid and unit direction. */
function fitLine(pts: P[]) {
  let mx = 0,
    my = 0;
  for (const [x, y] of pts) {
    mx += x;
    my += y;
  }
  mx /= pts.length;
  my /= pts.length;
  let sxx = 0,
    syy = 0,
    sxy = 0;
  for (const [x, y] of pts) {
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
    sxy += (x - mx) * (y - my);
  }
  const t = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { p: [mx, my] as P, d: [Math.cos(t), Math.sin(t)] as P };
}

function intersect(a: ReturnType<typeof fitLine>, b: ReturnType<typeof fitLine>): P {
  const den = a.d[0] * b.d[1] - a.d[1] * b.d[0];
  const t = ((b.p[0] - a.p[0]) * b.d[1] - (b.p[1] - a.p[1]) * b.d[0]) / den;
  return [a.p[0] + a.d[0] * t, a.p[1] + a.d[1] * t];
}

/** Quad corners in screen-clockwise order, starting at the rect's own top-left. */
function measure(sprite: string, frame: number) {
  const { w, h, rgba } = framePixels(sprite, frame);
  const m = silhouette(w, h, rgba);
  const edges = edgePoints(m, w, h);
  const r = minRect(hull(edges));
  const c = Math.cos(r.angle),
    s = Math.sin(r.angle);
  const local = edges.map(([x, y]) => [(x - r.cx) * c + (y - r.cy) * s, -(x - r.cx) * s + (y - r.cy) * c]);
  let hu = 0,
    hv = 0;
  for (const [u, v] of local) {
    hu = Math.max(hu, Math.abs(u!));
    hv = Math.max(hv, Math.abs(v!));
  }
  // side k: 0 top (v=-hv), 1 right (u=+hu), 2 bottom (v=+hv), 3 left (u=-hu)
  const sides: P[][] = [[], [], [], []];
  local.forEach(([u, v], i) => {
    const near = 9;
    if (Math.abs(u!) < hu * 0.7) {
      if (v! < -hv + near) sides[0]!.push(edges[i]!);
      if (v! > hv - near) sides[2]!.push(edges[i]!);
    }
    if (Math.abs(v!) < hv * 0.7) {
      if (u! > hu - near) sides[1]!.push(edges[i]!);
      if (u! < -hu + near) sides[3]!.push(edges[i]!);
    }
  });
  const lines = sides.map(fitLine);
  // corners clockwise on screen: top∩left, top∩right, bottom∩right, bottom∩left
  const quad: P[] = [
    intersect(lines[0]!, lines[3]!),
    intersect(lines[0]!, lines[1]!),
    intersect(lines[2]!, lines[1]!),
    intersect(lines[2]!, lines[3]!),
  ];
  // Brace test: the brace diagonal reads as wood along its middle; the other
  // diagonal crosses the brace outline and the dark inner slats.
  const darkness = (a: P, b: P) => {
    let dark = 0,
      n = 0;
    for (let t = 0.2; t <= 0.8; t += 0.005) {
      const x = Math.floor(a[0] + (b[0] - a[0]) * t),
        y = Math.floor(a[1] + (b[1] - a[1]) * t);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const [R, G, B, A] = rgba(x, y);
      n++;
      if (A! >= 128 && 0.3 * R! + 0.59 * G! + 0.11 * B! < 45) dark++;
    }
    return dark / Math.max(1, n);
  };
  const d02 = darkness(quad[0]!, quad[2]!),
    d13 = darkness(quad[1]!, quad[3]!);
  return { quad, d02, d13, w, h };
}

const deg = (r: number) => (r * 180) / Math.PI;
const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
const round = (v: number) => Math.round(v * 10) / 10;

export interface CrateFrame {
  corners: Record<(typeof NAMES)[number], P>;
  /** Rotation of the bottom edge from rest, degrees, + = clockwise on screen. */
  rotation: number;
  braceContrast: number;
}

/** Corners per frame, named so the brace runs bottomLeft → topRight. */
export function fitSprite(sprite: string): CrateFrame[] {
  const n = original.sprites[sprite].frames.length as number;
  const raw = Array.from({ length: n }, (_, f) => measure(sprite, f));
  const out: CrateFrame[] = new Array(n);
  let prev: number | undefined;
  for (let f = n - 1; f >= 0; f--) {
    const { quad, d02, d13 } = raw[f]!;
    // the brace joins quad[i] (bottomLeft) and quad[i+2] (topRight); clockwise
    // after bottomLeft comes topLeft.
    const braceOn02 = d02 < d13;
    const candidates = (braceOn02 ? [0, 2] : [1, 3]).map((bl) => {
      const corners = {
        bottomLeft: quad[bl]!,
        topLeft: quad[(bl + 1) % 4]!,
        topRight: quad[(bl + 2) % 4]!,
        bottomRight: quad[(bl + 3) % 4]!,
      };
      const e = corners.bottomRight,
        o = corners.bottomLeft;
      return { corners, rotation: deg(Math.atan2(e[1] - o[1], e[0] - o[0])) };
    });
    const ref = prev ?? 0;
    const pick = candidates.reduce((a, b) =>
      Math.abs(wrap(a.rotation - ref)) <= Math.abs(wrap(b.rotation - ref)) ? a : b,
    );
    // keep the rotation continuous (unwrapped) going backwards
    const rotation = ref + wrap(pick.rotation - ref);
    prev = rotation;
    const corners = Object.fromEntries(
      NAMES.map((k) => [k, [round(pick.corners[k][0]), round(pick.corners[k][1])]]),
    ) as CrateFrame['corners'];
    out[f] = { corners, rotation, braceContrast: Math.abs(d02 - d13) };
  }
  return out;
}

/**
 * The test suite keeps points within 4 px of the sprite frame. A crate
 * standing on a corner has that corner's side-line intersection up to ~5 px
 * below the frame (the drawn corner is rounded and touches y = height), so
 * the whole quad is lifted rigidly by the excess (at most ~1 px).
 */
function fitInFrame(sprite: string, corners: CrateFrame['corners']) {
  const { height } = original.sprites[sprite];
  const maxY = Math.max(...Object.values(corners).map((p) => p[1]));
  const lift = Math.max(0, maxY - (height + 4));
  if (!lift) return { corners, lift };
  const moved = Object.fromEntries(
    Object.entries(corners).map(([k, [x, y]]) => [k, [x, round(y - lift)]]),
  ) as CrateFrame['corners'];
  return { corners: moved, lift };
}

const poseLine = (c: CrateFrame['corners']) =>
  '{ ' + NAMES.map((k) => `"${k}": [${c[k][0]}, ${c[k][1]}]`).join(', ') + ' }';

if (import.meta.main) {
  const list = sprites.length ? sprites : SPRITES;
  if (args.includes('--write')) {
    // Replace the poses in src/rig/data/crates.json, keeping everything else,
    // one pose per line.
    const file = `${root}/src/rig/data/crates.json`;
    const rig = await Bun.file(file).json();
    for (const sprite of list)
      rig.animations[sprite] = fitSprite(sprite).map((f) => fitInFrame(sprite, f.corners).corners);
    const order = SPRITES.filter((s) => rig.animations[s]);
    const anims = order
      .map(
        (s) =>
          `    "${s}": [\n${rig.animations[s].map((c: CrateFrame['corners']) => `      ${poseLine(c)}`).join(',\n')}\n    ]`,
      )
      .join(',\n');
    const rest = Object.entries(rig)
      .filter(([k]) => !['character', 'skeleton', 'skeletonFor', 'animations'].includes(k))
      .map(([k, v]) => `  "${k}": ${JSON.stringify(v, null, 2).replace(/\n/g, '\n  ')}`);
    const head = ['character', 'skeleton', 'skeletonFor']
      .filter((k) => rig[k] !== undefined)
      .map((k) => `  "${k}": ${JSON.stringify(rig[k])}`);
    await Bun.write(file, `{\n${[...head, `  "animations": {\n${anims}\n  }`, ...rest].join(',\n')}\n}\n`);
    console.log(file);
  } else
    for (const sprite of list) {
      const frames = fitSprite(sprite);
      console.log(sprite);
      frames.forEach((f, i) => {
        const c = f.corners;
        const len = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]).toFixed(1);
        const { lift } = fitInFrame(sprite, c);
        console.log(
          `  ${String(i).padStart(2)} rot ${f.rotation.toFixed(1).padStart(7)}  step ${(i ? f.rotation - frames[i - 1]!.rotation : 0).toFixed(1).padStart(6)}  brace ${f.braceContrast.toFixed(2)}  top ${len(c.topLeft, c.topRight)} right ${len(c.topRight, c.bottomRight)} bottom ${len(c.bottomLeft, c.bottomRight)} left ${len(c.topLeft, c.bottomLeft)}  BL ${c.bottomLeft}${lift ? `  lift ${lift.toFixed(1)}` : ''}`,
        );
      });
    }
}
