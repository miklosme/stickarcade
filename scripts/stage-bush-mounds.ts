// Draw the near bushes' silhouette mask: a row of separate mounds, each two or three big lumps
// with smaller clusters along the top.
//
//   bun scripts/stage-bush-mounds.ts
//
// Writes stage/masks/bushes.webp in the format scripts/stage-art.ts (the bush cards) and
// scripts/stage-build.ts (the trim) read: 3400 x 138 at 2 picture pixels per game pixel, the whole
// 1700-wide `bushes` layer, game rows 303..372 (the cards and the trim carry row 372 down to 376,
// behind the grass lip). Alpha marks the mounds; a pixel with green below 118 is a thin dark guide
// where one lump overlaps another, which the card keeps so the image model sees each lump.
//
// The mounds follow the foliage concept frame (concept-art/renders/04-scenes/scene-foliage):
// five or six per screen, of different widths, with gaps where the hedge shows through.
import { PNG } from 'pngjs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const K = 2;
const WIDTH = 1700;
const TOP = 303;
const BASE = 372;

/** Deterministic: the same mounds on every run. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Lump = { cx: number; cy: number; rx: number; ry: number };
export type Mound = { x: number; w: number; h: number; lumps: Lump[] };

export function mounds(): Mound[] {
  const rnd = mulberry32(20261208);
  const r = (a: number, b: number) => a + (b - a) * rnd();
  const out: Mound[] = [];
  let x = -30;
  while (x < WIDTH + 30) {
    const w = r(80, 150);
    const h = Math.min(BASE - TOP - 6, w * r(0.34, 0.46));
    const cx = x + w / 2;
    const flip = rnd() < 0.5 ? 1 : -1;
    const lumps: Lump[] = [
      // the main lump, the mound's top
      { cx: cx + flip * w * 0.05, cy: BASE - h * 0.42, rx: w * 0.32, ry: h * 0.58 },
      // a shoulder at each side, one lower than the other; the base cuts them, so the sides curve in
      { cx: cx - w * 0.26, cy: BASE - h * r(0.12, 0.22), rx: w * 0.26, ry: h * r(0.5, 0.62) },
      { cx: cx + w * 0.25, cy: BASE - h * r(0.12, 0.22), rx: w * 0.27, ry: h * r(0.5, 0.62) },
    ];
    // smaller clusters along the top, so the outline is scalloped like a tree crown, not a balloon
    for (const t of [-0.32, -0.12, 0.1, 0.3]) {
      const rx = w * r(0.09, 0.13);
      const bx = cx + w * t + w * r(-0.03, 0.03);
      // sit each one on the outline of the lumps below it
      let top = BASE;
      for (const l of lumps.slice(0, 3)) {
        const u = (bx - l.cx) / l.rx;
        if (Math.abs(u) < 1) top = Math.min(top, l.cy - l.ry * Math.sqrt(1 - u * u));
      }
      if (top >= BASE - 4) continue;
      lumps.push({ cx: bx, cy: Math.max(TOP + rx * 0.8 + 1, top + rx * 0.45), rx, ry: rx * 0.8 });
    }
    out.push({ x, w, h, lumps });
    // most mounds stand apart; now and then a smaller one leans on the last
    x += w + (rnd() < 0.3 ? r(-30, -12) : r(18, 70));
  }
  return out;
}

/** Inside a lump: its ellipse. Below the base the lump is hidden by the grass lip. */
function inLump(l: Lump, x: number, y: number) {
  const u = (x - l.cx) / l.rx,
    v = (Math.min(y, BASE) - l.cy) / l.ry;
  return u * u + v * v <= 1;
}

if (import.meta.main) {
  const W = WIDTH * K,
    H = (BASE - TOP) * K;
  const png = new PNG({ width: W, height: H });
  const all = mounds().flatMap((m) => m.lumps.map((l) => ({ l, m })));
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const x = (px + 0.5) / K,
        y = TOP + (py + 0.5) / K;
      const hits = all.filter(({ l }) => inLump(l, x, y));
      if (!hits.length) continue;
      // a guide: on the edge of a lump drawn in front (later in the list) but inside another
      const d = 1.2 / K;
      const edge = hits.some(
        ({ l }, i) =>
          i > 0 &&
          [
            [d, 0],
            [-d, 0],
            [0, d],
            [0, -d],
          ].some(([ox, oy]) => !inLump(l, x + ox!, y + oy!)) &&
          hits.slice(0, i).some((o) => inLump(o.l, x, y)),
      );
      const i = (py * W + px) * 4;
      png.data.set(edge ? [74, 82, 20, 255] : [132, 150, 34, 255], i);
    }
  const tmp = `${root}/.cache/stage/mask-bushes-mounds.png`;
  await Bun.write(tmp, PNG.sync.write(png));
  await Bun.$`magick ${tmp} -define webp:lossless=true ${root}/stage/masks/bushes.webp`.quiet();
  console.log(`stage/masks/bushes.webp ${W}x${H}, ${mounds().length} mounds`);
}
