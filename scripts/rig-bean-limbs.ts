// Split each bean frame into the filled body and the thin limbs, and print
// measured candidates for rig points: body axis ends (crown/base), width ends,
// and for each limb its attachment to the body, its end, and its bends.
//   bun scripts/rig-bean-limbs.ts <sprite> [--frames a-b] [--r 3]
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
const W = meta.width as number,
  H = meta.height as number;
const pages = new Map<number, PNG>();
async function frameMask(f: number) {
  const fr = meta.frames[f];
  if (!pages.has(fr.page))
    pages.set(
      fr.page,
      PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${original.pages[fr.page]}`).arrayBuffer())),
    );
  const img = pages.get(fr.page)!;
  const m = new Uint8Array(W * H);
  for (let y = 0; y < fr.h; y++)
    for (let x = 0; x < fr.w; x++)
      if (img.data[((fr.y + y) * img.width + fr.x + x) * 4 + 3]! > 127) m[y * W + x] = 1;
  return m;
}
const R = Number(opt('r') ?? 3);
const disc: [number, number][] = [];
for (let dy = -R; dy <= R; dy++)
  for (let dx = -R; dx <= R; dx++) if (dx * dx + dy * dy <= R * R + R) disc.push([dx, dy]);
const morph = (m: Uint8Array, erode: boolean) => {
  const o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = erode ? 1 : 0;
      for (const [dx, dy] of disc) {
        const nx = x + dx,
          ny = y + dy;
        const s = nx >= 0 && ny >= 0 && nx < W && ny < H ? m[ny * W + nx]! : 0;
        if (erode && !s) {
          v = 0;
          break;
        }
        if (!erode && s) {
          v = 1;
          break;
        }
      }
      o[y * W + x] = v;
    }
  return o;
};
const components = (m: Uint8Array) => {
  const lab = new Int32Array(W * H).fill(-1);
  const out: number[][] = [];
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || lab[i]! >= 0) continue;
    const c: number[] = [];
    const st = [i];
    lab[i] = out.length;
    while (st.length) {
      const p = st.pop()!;
      c.push(p);
      const x = p % W,
        y = (p / W) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx,
            ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const q = ny * W + nx;
          if (m[q] && lab[q]! < 0) {
            lab[q] = out.length;
            st.push(q);
          }
        }
    }
    out.push(c);
  }
  return out.sort((a, b) => b.length - a.length);
};
const f2 = (v: number) => Math.round(v * 2) / 2;
const pt = (x: number, y: number) => `(${f2(x)}, ${f2(y)})`;
function dp(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0]!, pts[pts.length - 1]!];
  let best = -1,
    bi = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]!;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L;
    if (d > best) {
      best = d;
      bi = i;
    }
  }
  if (best < eps) return [a, b];
  return [...dp(pts.slice(0, bi + 1), eps).slice(0, -1), ...dp(pts.slice(bi), eps)];
}

const [f0, f1] = (opt('frames') ?? `0-${meta.frames.length - 1}`).split('-').map(Number) as number[];
for (let f = f0!; f <= (f1 ?? f0!); f++) {
  const m = await frameMask(f);
  const open = morph(morph(m, true), false);
  const bodyPix = components(open)[0] ?? [];
  const body = new Uint8Array(W * H);
  for (const p of bodyPix) if (m[p]) body[p] = 1;
  // body stats
  let sx = 0,
    sy = 0;
  for (const p of bodyPix) {
    sx += (p % W) + 0.5;
    sy += ((p / W) | 0) + 0.5;
  }
  const n = bodyPix.length,
    cx = sx / n,
    cy = sy / n;
  let xx = 0,
    yy = 0,
    xy = 0;
  for (const p of bodyPix) {
    const dx = (p % W) + 0.5 - cx,
      dy = ((p / W) | 0) + 0.5 - cy;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  // major axis angle
  const th = 0.5 * Math.atan2(2 * xy, xx - yy);
  let ax = Math.cos(th),
    ay = Math.sin(th);
  if (ay > 0) {
    ax = -ax;
    ay = -ay;
  } // point up
  let minA = Infinity,
    maxA = -Infinity,
    minB = Infinity,
    maxB = -Infinity;
  for (const p of bodyPix) {
    const dx = (p % W) + 0.5 - cx,
      dy = ((p / W) | 0) + 0.5 - cy;
    const a = dx * ax + dy * ay,
      b = -dx * ay + dy * ax; // b: perpendicular (right of up-axis = +x-ish)
    if (Math.abs(b) < 2) {
      minA = Math.min(minA, a);
      maxA = Math.max(maxA, a);
    }
    if (Math.abs(a) < 2) {
      minB = Math.min(minB, b);
      maxB = Math.max(maxB, b);
    }
  }
  const P = (a: number, b: number) => pt(cx + a * ax - b * ay, cy + a * ay + b * ax);
  let bx0 = W,
    bx1 = 0,
    by0 = H,
    by1 = 0;
  for (const p of bodyPix) {
    const x = p % W,
      y = (p / W) | 0;
    bx0 = Math.min(bx0, x);
    bx1 = Math.max(bx1, x);
    by0 = Math.min(by0, y);
    by1 = Math.max(by1, y);
  }
  console.log(
    `\n== ${sprite} ${f}: body n=${n} bbox x${bx0}..${bx1} y${by0}..${by1} centre ${pt(cx, cy)} tilt ${((Math.atan2(ax, -ay) * 180) / Math.PI).toFixed(0)}° crown ${P(maxA, 0)} base ${P(minA, 0)} back ${P(0, minB)} front ${P(0, maxB)} len ${(maxA - minA).toFixed(1)} width ${(maxB - minB).toFixed(1)}`,
  );
  // limbs
  const grown = morph(body, false);
  const limbMask = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (m[i] && !body[i]) limbMask[i] = 1;
  for (const c of components(limbMask)) {
    if (c.length < 6) continue;
    const set = new Set(c);
    const attach = c.filter((p) => grown[p]);
    // BFS geodesic distance from attachment (or from the topmost pixel if detached)
    const seeds = attach.length ? attach : [c[0]!];
    const dist = new Map<number, number>();
    const prev = new Map<number, number>();
    const q = [...seeds];
    for (const s of seeds) dist.set(s, 0);
    while (q.length) {
      const p = q.shift()!;
      const x = p % W,
        y = (p / W) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const r = (y + dy) * W + x + dx;
          if (set.has(r) && !dist.has(r)) {
            dist.set(r, dist.get(p)! + 1);
            prev.set(r, p);
            q.push(r);
          }
        }
    }
    let far = seeds[0]!,
      fd = 0;
    for (const [p, d] of dist) if (d > fd) ((fd = d), (far = p));
    // end = mean of pixels within 2 of max distance
    const endPix = [...dist].filter(([, d]) => d >= fd - 2).map(([p]) => p);
    const ex = endPix.reduce((s, p) => s + (p % W) + 0.5, 0) / endPix.length,
      ey = endPix.reduce((s, p) => s + ((p / W) | 0) + 0.5, 0) / endPix.length;
    // path back
    const path: [number, number][] = [];
    for (let p: number | undefined = far; p !== undefined; p = prev.get(p))
      path.push([(p % W) + 0.5, ((p / W) | 0) + 0.5]);
    path.reverse();
    const ax0 = attach.length ? attach.reduce((s, p) => s + (p % W) + 0.5, 0) / attach.length : NaN;
    const ay0 = attach.length ? attach.reduce((s, p) => s + ((p / W) | 0) + 0.5, 0) / attach.length : NaN;
    const poly = dp(path, 2);
    console.log(
      `  limb n=${c.length} attach ${attach.length ? pt(ax0, ay0) : 'none'} end ${pt(ex, ey)} geo ${fd} path ${poly.map(([x, y]) => pt(x - 0.5 + 0.5, y)).join(' ')}`,
    );
  }
}
