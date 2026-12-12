// Build the painted Stage: cut the source art of stage/art/ to alpha and assemble the game's
// layers from it.
//
//   bun run stage:build
//
// Writes public/assets/stage/<layer>.webp and src/game/stage.json, which the game's renderer and the
// stage widget read. STAGE.md explains the layers; the numbers that place them are in LAYOUT below.
//
// Almost every piece of source art is the Concept frame with one Layer kept and the rest painted in
// a key colour (stage/jobs.ts). The Concept frame is the game's view at its starting camera, so a
// kept pixel is already in its place: frame x maps to a column of the game's layer through that
// layer's parallax rate. The frame shows 853 of a layer's 1000 to 2000 game pixels; the rest is
// painted separately (stage/jobs.ts): extensions of the hedge, the bushes and the ground, which are
// stitched onto the frame's strip here, and the three trees that stand outside the frame.
import { PNG } from 'pngjs';
import { bleed, WEBP_FLAGS } from './webp';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { FRAME, KEYS, OVERLAP, jobs } from '../stage/jobs';
import { CYPRESS_CARD, TREES_MASK_ORIGIN } from './stage-art';

const root = resolve(import.meta.dir, '..');
const art = `${root}/stage/art`;
const cache = `${root}/.cache/stage`;
const outDir = `${root}/public/assets/stage`;
await mkdir(cache, { recursive: true });
await mkdir(outDir, { recursive: true });

/** Picture pixels per game pixel in the layers that are written. */
const K = 2;
const VIEW = { w: 853, h: 480 };
const GROUND = 380;
/** The camera of the Concept frame: a fresh Game's viewX (WORLD_WIDTH / 2 - floor(853 / 2)). */
const FRAME_VIEW_X = 574;
/** The layer column at the frame's left edge, for a layer the game draws at `(viewX * rate - 8) | 0`. */
const frameX = (rate: number) => FRAME_VIEW_X - ((FRAME_VIEW_X * rate - 8) | 0);

const LAYOUT = {
  // strips: [layer width, parallax rate, lowest row kept]
  cypresses: { width: 1000, rate: 0.9, bottom: 384 },
  // The hedge is the hills of the hills frame (stage/jobs.ts, HILLS). top: the strip is scaled as a
  // whole so the highest crest of the frame's part stands where the hills frame has it (about 304);
  // its straight bottom edge, at the grass lip in that frame, goes to `bottom`, behind the ground.
  hedge: {
    width: 1250,
    rate: 0.7,
    bottom: 384,
    top: 304,
    left: ['hedge-left'],
    right: ['hedge-right', 'hedge-right2'],
  },
  // exact 1:1 slices of stage/masks/bushes.webp (y=303..376) trimmed to the dilated mask
  bushes: {
    width: 1700,
    rate: 0.3,
    bottom: 376,
  },
  trees: { width: 1440, rate: 0.5, bottom: 384 },
  // the ground is in world coordinates: the frame shows world x 574..1427.
  // pad: extend past both world edges (0 and 2000) so camera shake (up to ±8 px) never exposes
  // the ground's edge; the existing ground-left / ground-right panorama reaches -23..2024 (4094 px
  // at 2×, within WebGL's 4096 texture limit).
  ground: { width: 2000, pad: 24, x0: FRAME_VIEW_X, left: ['ground-left'], right: ['ground-right'] },
  // the windmill's origin on the frame: 480 + layer(0.8), on the ground line; the hub is 170 above
  // tower: the height of s_windmill, which the Concept frame keeps
  windmill: { x: 480 + ((FRAME_VIEW_X * 0.8 - 8) | 0) - FRAME_VIEW_X, hub: 170, tower: 246 },
  // The trees outside the frame (stage/art/trees-more), left to right: where bg_trees has each one
  // (the middle of its foot) and how tall. The frame's own two are bg_trees' second and third.
  trees_more: [
    { x: 169, height: 361 },
    { x: 1232, height: 145 },
    { x: 1375, height: 224 },
  ],
  // The barn: 222 tall with its foot 5 below the ground line (the ground strip hides it), its left
  // edge 114 left of the sprite origin, where the frame has it.
  barn: { height: 222, foot: 5, left: -114 },
  // the sun's centre and the sky's colours, top to horizon, measured from the Concept frame
  sun: { x: 592, y: 156 },
};

type Img = { w: number; h: number; rgb: Float32Array; a: Float32Array }; // straight colour, alpha 0..1

async function source(name: string): Promise<PNG> {
  const png = `${cache}/${name}.png`;
  await Bun.$`magick ${art}/${name}.webp ${png}`.quiet();
  return PNG.sync.read(Buffer.from(await Bun.file(png).arrayBuffer()));
}

/** Key colour to alpha. The backdrop's real colour is read from the picture's corners. */
function keyed(src: PNG, name: string): Img {
  const { width: w, height: h, data } = src;
  const job = jobs.find((j) => j.name === name)!;
  const nominal = KEYS[job.key].rgb;
  // the backdrop: the median of the corner patches that are near the nominal key
  const samples: number[][] = [[], [], []];
  for (const [cx, cy] of [
    [0, 0],
    [w - 40, 0],
    [0, h - 40],
    [w - 40, h - 40],
  ] as const)
    for (let y = cy; y < cy + 40; y += 4)
      for (let x = cx; x < cx + 40; x += 4) {
        const i = (y * w + x) * 4;
        if (Math.hypot(data[i]! - nominal[0], data[i + 1]! - nominal[1], data[i + 2]! - nominal[2]) < 110)
          for (let c = 0; c < 3; c++) samples[c]!.push(data[i + c]!);
      }
  const bg = samples.map((s, c) => (s.length ? s.sort((p, q) => p - q)[s.length >> 1]! : nominal[c]!));
  const rgb = new Float32Array(w * h * 3),
    a = new Float32Array(w * h);
  const LO = 45,
    HI = 130;
  for (let i = 0; i < w * h; i++) {
    const p = [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!];
    // the nearer of the measured and the nominal key: a backdrop is never perfectly flat
    const d = Math.min(
      Math.hypot(p[0]! - bg[0]!, p[1]! - bg[1]!, p[2]! - bg[2]!),
      Math.hypot(p[0]! - nominal[0], p[1]! - nominal[1], p[2]! - nominal[2]),
    );
    // How much of the key's own tint a pixel has: magenta is red and blue over green, blue is blue
    // over red and green. No paint of the Stage has it, so it is backdrop showing through, also
    // where the image model blended a fine edge (a grass blade's tip) into the backdrop.
    const tint = job.key === 'magenta' ? Math.min(p[0]!, p[2]!) - p[1]! : p[2]! - Math.max(p[0]!, p[1]!) - 30;
    const al = Math.min(1, Math.max(0, (d - LO) / (HI - LO)), Math.max(0, 1 - Math.max(0, tint) / 150));
    a[i] = al;
    // an edge pixel is paint over backdrop: take the backdrop's share out again
    for (let c = 0; c < 3; c++)
      rgb[i * 3 + c] = al > 0 ? Math.min(255, Math.max(0, (p[c]! - (1 - al) * bg[c]!) / al)) : 0;
    // and what tint is left
    const r = rgb[i * 3]!,
      g = rgb[i * 3 + 1]!,
      b = rgb[i * 3 + 2]!;
    if (job.key === 'magenta') {
      const m = Math.min(r, b) - g;
      if (m > 0) ((rgb[i * 3] = r - m), (rgb[i * 3 + 2] = b - m));
    } else {
      const m = b - Math.max(r, g) - 30;
      if (m > 0) rgb[i * 3 + 2] = b - m;
    }
  }
  // Fine yellow-green grass blades along the top edge of `ground*` blend with the magenta backdrop
  // into salmon-pink pixels where B < G, so `min(R, B) - G` misses them and leaves pink tips at
  // full opacity. Re-unmix only the top blade fringe above the solid grass lip using yellow-grass
  // blue excess (`p_b - 0.28 * p_g`).
  if (job.key === 'magenta' && name.startsWith('ground')) {
    let lipY = h;
    for (let y = 0; y < h; y++) {
      let solid = 0;
      for (let x = 0; x < w; x += 4) if (a[y * w + x]! >= 0.99) solid++;
      if (solid >= (w / 4) * 0.98) {
        lipY = y;
        break;
      }
    }
    const denom = Math.max(1, bg[2]! - 0.28 * bg[1]!);
    for (let y = 0; y < Math.min(h, lipY + 4); y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (a[i]! <= 0) continue;
        const pr = data[i * 4]!,
          pg = data[i * 4 + 1]!,
          pb = data[i * 4 + 2]!;
        const spill = Math.max(0, pb - 0.28 * pg);
        const al = Math.min(a[i]!, Math.max(0, 1 - Math.min(1, spill / denom)));
        if (al <= 0.02) {
          a[i] = 0;
          rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = 0;
          continue;
        }
        a[i] = al;
        let r = Math.min(255, Math.max(0, (pr - (1 - al) * bg[0]!) / al));
        const g = Math.min(255, Math.max(0, (pg - (1 - al) * bg[1]!) / al));
        let b = Math.min(255, Math.max(0, (pb - (1 - al) * bg[2]!) / al));
        if (r > g * 1.15) r = g * 1.15;
        if (b > g * 0.45) b = g * 0.45;
        rgb[i * 3] = r;
        rgb[i * 3 + 1] = g;
        rgb[i * 3 + 2] = b;
      }
    }
  }
  return { w, h, rgb, a };
}

type Box = { x0: number; y0: number; x1: number; y1: number; n: number };
/** Connected pieces of an image's alpha, left to right, without specks. */
function blobs(img: Img, min = 2000): Box[] {
  const { w, h, a } = img;
  const seen = new Uint8Array(w * h);
  const out: Box[] = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || a[i]! < 0.5) continue;
    const b: Box = { x0: w, y0: h, x1: -1, y1: -1, n: 0 };
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % w,
        y = (j / w) | 0;
      b.n++;
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
      for (const k of [j - 1, j + 1, j - w, j + w]) {
        if (k < 0 || k >= w * h || seen[k] || a[k]! < 0.5) continue;
        if ((k === j - 1 && x === 0) || (k === j + 1 && x === w - 1)) continue;
        seen[k] = 1;
        stack.push(k);
      }
    }
    if (b.n >= min) out.push(b);
  }
  return out.sort((p, q) => p.x0 - q.x0);
}

/** The middle of a tree's trunk where it ends: the mean column of the paint in the box's lowest rows. */
function footX(img: Img, b: Box) {
  const rows = Math.max(2, Math.round((b.y1 - b.y0) * 0.03));
  let sum = 0,
    n = 0;
  for (let y = b.y1 - rows; y <= b.y1; y++)
    for (let x = b.x0; x <= b.x1; x++) {
      const a = img.a[y * img.w + x]!;
      sum += x * a;
      n += a;
    }
  return n ? sum / n : (b.x0 + b.x1) / 2;
}

/** Remove everything that is not in one of the boxes (specks the key left behind). */
function keepOnly(img: Img, boxes: Box[]) {
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (!boxes.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1)) img.a[y * img.w + x] = 0;
}

const canvas = (w: number, h: number): Img => ({
  w,
  h,
  rgb: new Float32Array(w * h * 3),
  a: new Float32Array(w * h),
});

/**
 * Draw the source rectangle (sx, sy, sw, sh) of `src` into `dst` at (dx, dy, dw, dh), over what is
 * there. Each destination pixel averages the source under it (3 x 3 taps), so shrinking stays smooth.
 */
function draw(
  dst: Img,
  src: Img,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  flip = false,
) {
  const T = 3;
  for (let y = Math.max(0, Math.floor(dy)); y < Math.min(dst.h, Math.ceil(dy + dh)); y++)
    for (let x = Math.max(0, Math.floor(dx)); x < Math.min(dst.w, Math.ceil(dx + dw)); x++) {
      let A = 0,
        n = 0;
      const C = [0, 0, 0];
      for (let ty = 0; ty < T; ty++)
        for (let tx = 0; tx < T; tx++) {
          let u = (x + (tx + 0.5) / T - dx) / dw;
          const v = (y + (ty + 0.5) / T - dy) / dh;
          if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
          if (flip) u = 1 - u;
          const px = Math.min(src.w - 1, Math.max(0, Math.floor(sx + u * sw))),
            py = Math.min(src.h - 1, Math.max(0, Math.floor(sy + v * sh)));
          n++;
          if (px < sx - 0.5 || px > sx + sw || py < sy - 0.5 || py > sy + sh) continue;
          const si = py * src.w + px,
            al = src.a[si]!;
          A += al;
          for (let c = 0; c < 3; c++) C[c]! += src.rgb[si * 3 + c]! * al;
        }
      if (!n || A <= 0) continue;
      const al = A / (T * T),
        di = y * dst.w + x,
        da = dst.a[di]!,
        oa = al + da * (1 - al);
      for (let c = 0; c < 3; c++)
        dst.rgb[di * 3 + c] = (C[c]! / (T * T) + dst.rgb[di * 3 + c]! * da * (1 - al)) / oa;
      dst.a[di] = oa;
    }
}

// The image model keeps a Layer's shapes better than its colours: an isolated Layer can come back
// brighter or greyer than it is in the Concept frame. So each Layer's colours are matched to the
// frame again: the mean and spread of each channel over the Layer's paint are moved onto those of
// the rectangles of the frame (in its own 1376 x 768 pixels) where that Layer shows unhidden.
const REFERENCE: Record<string, [number, number, number, number][]> = {
  cypresses: [
    [268, 330, 325, 480],
    [50, 330, 100, 480],
  ],
  bushes: [
    [40, 555, 140, 585],
    [560, 560, 690, 585],
    [960, 535, 1150, 585],
  ],
};
/** Mix the Haze into an image: the pale blue-green of the sky near the ground (DESIGN.md, "Depth"). */
function haze(img: Img, amount: number, colour = [219, 234, 233]) {
  for (let i = 0; i < img.w * img.h; i++)
    for (let c = 0; c < 3; c++) img.rgb[i * 3 + c] = img.rgb[i * 3 + c]! * (1 - amount) + colour[c]! * amount;
}
let framePng: PNG | undefined;
async function frame() {
  if (framePng) return framePng;
  const png = `${cache}/frame.png`;
  const src = `${root}/${FRAME}`;
  await Bun.$`magick ${(await Bun.file(src).exists()) ? src : src.replace(/\.png$/, '.webp')} -resize 1376x768! ${png}`.quiet();
  return (framePng = PNG.sync.read(Buffer.from(await Bun.file(png).arrayBuffer())));
}
function stats(get: (visit: (r: number, g: number, b: number) => void) => void) {
  const sum = [0, 0, 0],
    sq = [0, 0, 0];
  let n = 0;
  get((r, g, b) => {
    n++;
    [r, g, b].forEach((v, c) => ((sum[c]! += v), (sq[c]! += v * v)));
  });
  const mean = sum.map((v) => v / n);
  return { mean, dev: sq.map((v, c) => Math.sqrt(Math.max(1, v / n - mean[c]! ** 2))) };
}
/** `part`: the part of the art's painted box to measure, as fractions (x0, y0, x1, y1). */
async function matchColours(img: Img, name: string, part: [number, number, number, number] = [0, 0, 1, 1]) {
  // a layer painted from another frame than the Concept frame keeps the colours it came with
  if (!REFERENCE[name]) return;
  const f = await frame();
  const ref = stats((visit) => {
    for (const [x0, y0, x1, y1] of REFERENCE[name]!)
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * f.width + x) * 4;
          visit(f.data[i]!, f.data[i + 1]!, f.data[i + 2]!);
        }
  });
  let bx0 = img.w,
    by0 = img.h,
    bx1 = 0,
    by1 = 0;
  for (let i = 0; i < img.w * img.h; i++)
    if (img.a[i]! > 0.95) {
      const x = i % img.w,
        y = (i / img.w) | 0;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
  const own = stats((visit) => {
    for (let y = Math.round(by0 + (by1 - by0) * part[1]); y < by0 + (by1 - by0) * part[3]; y++)
      for (let x = Math.round(bx0 + (bx1 - bx0) * part[0]); x < bx0 + (bx1 - bx0) * part[2]; x++) {
        const i = y * img.w + x;
        if (img.a[i]! > 0.95) visit(img.rgb[i * 3]!, img.rgb[i * 3 + 1]!, img.rgb[i * 3 + 2]!);
      }
  });
  for (let i = 0; i < img.w * img.h; i++)
    for (let c = 0; c < 3; c++) {
      const gain = Math.min(1.5, Math.max(0.5, ref.dev[c]! / own.dev[c]!));
      img.rgb[i * 3 + c] = Math.min(
        255,
        Math.max(0, (img.rgb[i * 3 + c]! - own.mean[c]!) * gain + ref.mean[c]!),
      );
    }
}

/** Move an image's colours onto another's: the mean and spread of each channel over their paint. */
function matchTo(img: Img, ref: Img) {
  const of = (im: Img) =>
    stats((visit) => {
      for (let i = 0; i < im.w * im.h; i += 7)
        if (im.a[i]! > 0.95) visit(im.rgb[i * 3]!, im.rgb[i * 3 + 1]!, im.rgb[i * 3 + 2]!);
    });
  const own = of(img),
    to = of(ref);
  for (let i = 0; i < img.w * img.h; i++)
    for (let c = 0; c < 3; c++) {
      const gain = Math.min(1.3, Math.max(0.7, to.dev[c]! / own.dev[c]!));
      img.rgb[i * 3 + c] = Math.min(
        255,
        Math.max(0, (img.rgb[i * 3 + c]! - own.mean[c]!) * gain + to.mean[c]!),
      );
    }
}

/**
 * A strip with its extensions stitched on, as one wide picture. An extension's picture shows the
 * end of the piece it continues in its first (or last) OVERLAP of the width, so it lies that far
 * over it. Inside the overlap the older picture is used, up to a short cross-fade at its end.
 * Returns the picture, the column of the strip's own left edge in it, and the strip's own width.
 */
async function panorama(name: string, left: string[], right: string[]) {
  const base = keyed(await source(name), name);
  // the frame's own painted rows, measured before an extension is laid over its ends
  let y0 = base.h,
    y1 = 0;
  for (let y = 0; y < base.h; y++) {
    let n = 0;
    for (let x = 0; x < base.w; x += 16) if (base.a[y * base.w + x]! > 0.5) n++;
    if (n > 4) ((y0 = Math.min(y0, y)), (y1 = y));
  }
  const W = base.w,
    step = Math.round(W * (1 - OVERLAP)),
    over = W - step,
    fade = Math.round(over * 0.25);
  const x0 = step * left.length;
  const img = canvas(W + step * (left.length + right.length), base.h);
  const put = (src: Img, at: number, weight: (x: number) => number) => {
    for (let x = 0; x < src.w; x++) {
      const w = weight(x);
      if (w <= 0) continue;
      for (let y = 0; y < src.h; y++) {
        const si = y * src.w + x,
          di = y * img.w + at + x;
        const sa = src.a[si]! * w,
          da = img.a[di]! * (1 - w),
          oa = sa + da;
        for (let c = 0; c < 3; c++)
          img.rgb[di * 3 + c] = oa > 0 ? (src.rgb[si * 3 + c]! * sa + img.rgb[di * 3 + c]! * da) / oa : 0;
        img.a[di] = oa;
      }
    }
  };
  const ramp = (t: number) => Math.min(1, Math.max(0, t));
  put(base, x0, () => 1);
  for (const [i, n] of right.entries()) {
    const ext = keyed(await source(n), n);
    matchTo(ext, base);
    put(ext, x0 + step * (i + 1), (x) => ramp((x - (over - fade)) / fade));
  }
  for (const [i, n] of left.entries()) {
    const ext = keyed(await source(n), n);
    matchTo(ext, base);
    put(ext, x0 - step * (i + 1), (x) => ramp((step + fade - x) / fade));
  }
  return { img, x0, w: W, y0, y1 };
}

type Entry = { file: string; x: number; y: number; w: number; h: number };
const manifest: Record<string, Entry> = {};

// Paint both assembled layers on one card. The bushes fold at an empty gap so each
// row has enough room for the image model to pick out individual leaf clusters.
const leafCard = process.argv.includes('--leaf-card');
const foliage = {
  trees: { x: 52, rows: [64], width: 2776, height: 716 },
  bushes: { x: 114, rows: [904, 1240], width: 3400, height: 122 },
};
const cardWidth = 2880,
  cardHeight = 1620;
let leaves: Img | undefined;

/** Transfer the new matte colour only. Keep the original silhouettes, wood and tree shade. */
async function paintLeaves(name: keyof typeof foliage, png: PNG) {
  const { x, rows, width, height } = foliage[name];
  leaves ??= keyed(await source('leaves'), 'leaves');
  const sx = leaves.w / cardWidth,
    sy = leaves.h / cardHeight;
  const strip = width / rows.length,
    scale = (cardWidth - 2 * x) / strip;
  const paint = canvas(width, height);
  for (const [i, y] of rows.entries()) {
    draw(paint, leaves, x * sx, y * sy, strip * scale * sx, height * scale * sy, i * strip, 0, strip, height);
  }
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    if (!png.data[p + 3] || paint.a[i]! < 0.98) continue;
    // The terracotta trunk and branches are much redder than the ochre crowns.
    if (name === 'trees' && png.data[p + 1]! < 0.62 * png.data[p]!) continue;
    for (let c = 0; c < 3; c++) png.data[p + c] = Math.round(paint.rgb[i * 3 + c]!);
  }
}

/**
 * Save a layer cut to its painted box. `originX`, `originY`: the game pixel of the canvas's top-left,
 * so the entry's x, y say where the picture goes relative to the layer's own origin.
 */
async function save(name: string, img: Img, originX = 0, originY = 0) {
  let x0 = img.w,
    y0 = img.h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (img.a[y * img.w + x]! > 0.01) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  // whole game pixels, so a layer lands on the pixel grid
  x0 = Math.floor(x0 / K) * K;
  y0 = Math.floor(y0 / K) * K;
  x1 = Math.ceil((x1 + 1) / K) * K;
  y1 = Math.ceil((y1 + 1) / K) * K;
  const w = x1 - x0,
    h = y1 - y0;
  const png = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x + x0 >= img.w || y + y0 >= img.h) continue;
      const si = (y + y0) * img.w + x + x0;
      const di = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) png.data[di + c] = Math.round(img.rgb[si * 3 + c]!);
      png.data[di + 3] = Math.round(img.a[si]! * 255);
    }
  if (name === 'trees' || name === 'bushes') {
    if (w !== foliage[name].width || h !== foliage[name].height)
      throw Error(`Update foliage.${name} to ${w} x ${h} and regenerate the leaves`);
    if (!leafCard) await paintLeaves(name, png);
  }
  bleed(png);
  const tmp = `${cache}/${name}.layer.png`;
  await Bun.write(tmp, PNG.sync.write(png));
  await Bun.$`magick ${tmp} ${WEBP_FLAGS} ${leafCard ? cache : outDir}/${name}.webp`.quiet();
  manifest[name] = {
    file: `assets/stage/${name}.webp`,
    x: x0 / K + originX,
    y: y0 / K + originY,
    w: w / K,
    h: h / K,
  };
  console.log(name.padEnd(10), `${w} x ${h}`, `at ${manifest[name]!.x}, ${manifest[name]!.y}`);
}

/**
 * A strip that is aligned with the frame. The cypresses continue to both ends of their layer as
 * mirrored copies; the hedge and the bushes have extensions, and are scaled to their rows.
 */
async function strip(name: 'cypresses' | 'hedge') {
  const { width, rate, bottom } = LAYOUT[name];
  const { top, left, right } = LAYOUT[name] as {
    top?: number;
    left?: string[];
    right?: string[];
  };
  const dst = canvas(width * K, bottom * K);
  const x0 = frameX(rate);
  if (top === undefined) {
    const src = keyed(await source(name), name);
    if (name === 'cypresses') {
      // Trim anything outside the 8 CYPRESS_CARD column silhouettes (+3 game px allowance, 2px feather)
      // so the image model can never add extra columns or widen a column past the original layout.
      const sx = src.w / VIEW.w,
        sy = src.h / VIEW.h;
      const pad = 3; // game px allowance for soft undulating contour
      const feather = 2; // game px soft feather
      const bottomGame = 384;
      for (let y = 0; y < src.h; y++) {
        const gy = y / sy;
        for (let x = 0; x < src.w; x++) {
          const i = y * src.w + x;
          if (src.a[i]! <= 0) continue;
          const gx = x / sx;
          let minOut = Infinity;
          for (const [idx, c] of CYPRESS_CARD.entries()) {
            const h = 374 - c.top;
            const capH = Math.min(h * 0.24, c.w * 0.52);
            const capHalf = c.w * 0.31;
            const dy = gy - c.top;
            if (dy < -pad - feather || gy > bottomGame) continue;
            const clampedDy = Math.max(0, Math.min(h, dy));
            let half: number;
            if (clampedDy < capH) {
              const u = 1 - clampedDy / capH;
              half = capHalf * Math.sqrt(Math.max(0, 1 - u * u));
            } else {
              const s = (clampedDy - capH) / (h - capH);
              const body = capHalf + (c.w * 0.5 - capHalf) * Math.pow(s, 0.72);
              const wave = 1 + 0.065 * Math.sin(s * 15 + idx * 1.7) + 0.03 * Math.cos(s * 27 - idx);
              half = body * wave;
            }
            const dxOut = Math.max(0, Math.abs(gx - c.cx) - half);
            const dyOut = dy < 0 ? -dy : 0;
            minOut = Math.min(minOut, Math.hypot(dxOut, dyOut));
            if (minOut === 0) break;
          }
          if (minOut > pad) src.a[i] = src.a[i]! * Math.max(0, 1 - (minOut - pad) / feather);
        }
      }
    }
    await matchColours(src, name);
    const rows = Math.round((bottom / VIEW.h) * src.h);
    for (let k = -2; k <= 2; k++)
      draw(dst, src, 0, 0, src.w, rows, (x0 + k * VIEW.w) * K, 0, VIEW.w * K, bottom * K, k % 2 !== 0);
  } else {
    const pano = await panorama(name, left ?? [], right ?? []);
    const { img: src, x0: own, y0, y1 } = pano;
    await matchColours(src, name);
    // the frame's own painted rows are scaled as a whole to stand between `top` and `bottom`; an
    // extension that is painted taller does not change the scale
    const rows = y1 - y0 + 1;
    const s = ((bottom - top) * K) / rows;
    // the strip's own left edge stays on the frame's left edge
    // rows above `y0` are drawn too: an extension may stand taller than the frame's part
    draw(dst, src, 0, 0, src.w, y0 + rows, x0 * K - own * s, top * K - y0 * s, src.w * s, (y0 + rows) * s);
  }
  await save(name, dst);
}

async function trees() {
  const { width, bottom } = LAYOUT.trees;
  const src = keyed(await source('trees'), 'trees');
  const found = blobs(src);
  if (found.length !== 2) throw new Error(`trees: ${found.length} trees in the art, expected 2`);
  keepOnly(src, found);
  const more = keyed(await source('trees-more'), 'trees-more');
  const others = blobs(more);
  if (others.length !== LAYOUT.trees_more.length)
    throw new Error(`trees-more: ${others.length} trees in the art, expected ${LAYOUT.trees_more.length}`);
  keepOnly(more, others);
  matchTo(more, src);

  // Decode the trees silhouette mask (`stage/masks/trees.webp`) and find its 5 tree boxes. The three
  // trees of trees-more are painted from its silhouettes, so each lands in its box and is trimmed to
  // the mask. The frame's two trees are cut out of the foliage concept frame with their own outlines
  // (the small one leans), so they only take their place and height from the mask.
  const maskPng = `${cache}/mask-trees-build.png`;
  await Bun.$`magick ${root}/stage/masks/trees.webp ${maskPng}`.quiet();
  const mask = PNG.sync.read(Buffer.from(await Bun.file(maskPng).arrayBuffer()));
  const maskImg: Img = {
    w: mask.width,
    h: mask.height,
    rgb: new Float32Array(mask.width * mask.height * 3),
    a: Float32Array.from({ length: mask.width * mask.height }, (_, i) => mask.data[i * 4 + 3]! / 255),
  };
  const maskBoxes = blobs(maskImg, 1000);
  if (maskBoxes.length !== 5) throw new Error(`trees mask: ${maskBoxes.length} trees, expected 5`);

  const pad = 200; // a tree may reach past the layer's ends
  const dst = canvas((width + 2 * pad) * K, bottom * K);
  const placeTree = (from: Img, sb: Box, mb: Box) => {
    const dx = (TREES_MASK_ORIGIN.x + pad) * K + mb.x0;
    const dy = TREES_MASK_ORIGIN.y * K + mb.y0;
    const dw = mb.x1 - mb.x0 + 1;
    const dh = mb.y1 - mb.y0 + 1;
    draw(dst, from, sb.x0, sb.y0, sb.x1 - sb.x0 + 1, sb.y1 - sb.y0 + 1, dx, dy, dw, dh);
  };
  // trees-more are mask blobs 0, 3 and 4; the frame's two trees are blobs 1 and 2 (placed below).
  placeTree(more, others[0]!, maskBoxes[0]!);
  placeTree(more, others[1]!, maskBoxes[3]!);
  placeTree(more, others[2]!, maskBoxes[4]!);

  // Trim anything that grew more than 3 game pixels outside `stage/masks/trees.webp`, with a 2px feather.
  const W = dst.w,
    H = dst.h;
  const allowed = new Uint8Array(W * H);
  const xOff = (TREES_MASK_ORIGIN.x + pad) * K;
  const yOff = TREES_MASK_ORIGIN.y * K;
  for (let y = 0; y < mask.height; y++) {
    const dy = yOff + y;
    if (dy < 0 || dy >= H) continue;
    for (let x = 0; x < mask.width; x++) {
      const dx = xOff + x;
      if (dx < 0 || dx >= W) continue;
      if (mask.data[(y * mask.width + x) * 4 + 3]! > 128) allowed[dy * W + dx] = 1;
    }
  }
  const R = 3 * K; // 3 game px allowance for natural 3D scalloped leaf edge
  const F = 2; // 2 canvas px soft feather
  const dist = new Float32Array(W * H).fill(R + F + 1);
  for (let i = 0; i < W * H; i++) if (allowed[i]) dist[i] = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let d = dist[i]!;
      if (x > 0) d = Math.min(d, dist[i - 1]! + 1);
      if (y > 0) d = Math.min(d, dist[i - W]! + 1);
      if (x > 0 && y > 0) d = Math.min(d, dist[i - W - 1]! + 1.414);
      if (x < W - 1 && y > 0) d = Math.min(d, dist[i - W + 1]! + 1.414);
      dist[i] = d;
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let d = dist[i]!;
      if (x < W - 1) d = Math.min(d, dist[i + 1]! + 1);
      if (y < H - 1) d = Math.min(d, dist[i + W]! + 1);
      if (x < W - 1 && y < H - 1) d = Math.min(d, dist[i + W + 1]! + 1.414);
      if (x > 0 && y < H - 1) d = Math.min(d, dist[i + W - 1]! + 1.414);
      dist[i] = d;
      if (d > R) dst.a[i] = dst.a[i]! * Math.max(0, 1 - (d - R) / F);
    }

  // The frame's two trees, at one scale (the big tree's mask height), so they keep the sizes the
  // concept frame gives them; each trunk's foot stands where the mask's tree has its foot.
  const s = (maskBoxes[2]!.y1 - maskBoxes[2]!.y0 + 1) / (found[1]!.y1 - found[1]!.y0 + 1);
  for (const [k, sb] of found.entries()) {
    const mb = maskBoxes[k + 1]!;
    const from = footX(src, sb) - sb.x0;
    const dw = (sb.x1 - sb.x0 + 1) * s,
      dh = (sb.y1 - sb.y0 + 1) * s;
    const dx = xOff + footX(maskImg, mb) - from * s;
    const dy = yOff + mb.y1 + 1 - dh;
    draw(dst, src, sb.x0, sb.y0, sb.x1 - sb.x0 + 1, sb.y1 - sb.y0 + 1, dx, dy, dw, dh);
  }
  await save('trees', dst, -pad);
}

async function bushes() {
  const { width, rate, bottom } = LAYOUT.bushes;
  const base = keyed(await source('bushes'), 'bushes');
  const leftExt = keyed(await source('bushes-left'), 'bushes-left');
  const rightExt = keyed(await source('bushes-right'), 'bushes-right');
  matchTo(leftExt, base);
  matchTo(rightExt, base);
  const dst = canvas(width * K, bottom * K);
  const x0 = frameX(rate); // 410
  const step = Math.round(VIEW.w * (1 - OVERLAP)); // 597
  const fade = 64 * K; // 64 game px smooth cross-fade in the overlap
  const putSlice = (src: Img, atGameX: number, weight: (x: number) => number) => {
    const tmp = canvas(width * K, bottom * K);
    draw(tmp, src, 0, 0, src.w, src.h, atGameX * K, 0, VIEW.w * K, VIEW.h * K);
    for (let x = 0; x < dst.w; x++) {
      const w = weight(x);
      if (w <= 0) continue;
      for (let y = 0; y < dst.h; y++) {
        const i = y * dst.w + x;
        const sa = tmp.a[i]! * w,
          da = dst.a[i]! * (1 - w),
          oa = sa + da;
        for (let c = 0; c < 3; c++)
          dst.rgb[i * 3 + c] = oa > 0 ? (tmp.rgb[i * 3 + c]! * sa + dst.rgb[i * 3 + c]! * da) / oa : 0;
        dst.a[i] = oa;
      }
    }
  };
  const ramp = (t: number) => Math.min(1, Math.max(0, t));
  putSlice(base, x0, () => 1);
  // bushes-left covers world layer x=0..853; cross-fade into base over x=410..474
  putSlice(leftExt, 0, (x) => ramp((x0 * K + fade - x) / fade));
  // bushes-right covers world layer x=1007..1860; cross-fade from base over x=1199..1263
  putSlice(rightExt, x0 + step, (x) => ramp((x - ((x0 + VIEW.w) * K - fade)) / fade));
  await matchColours(dst, 'bushes');
  // Trim anything that grew more than 3 game pixels outside the approved before silhouette
  // (`stage/masks/bushes.webp`, y=303..372 extended cleanly down to `bottom`), with a soft 2px feather.
  const maskPng = `${cache}/mask-bushes-build.png`;
  await Bun.$`magick ${root}/stage/masks/bushes.webp ${maskPng}`.quiet();
  const mask = PNG.sync.read(Buffer.from(await Bun.file(maskPng).arrayBuffer()));
  const yOff = 303 * K;
  const W = dst.w,
    H = dst.h;
  const allowed = new Uint8Array(W * H);
  for (let y = 0; y < mask.height + (bottom - 372) * K; y++) {
    const syMask = Math.min(mask.height - 1, y);
    const dy = yOff + y;
    if (dy < 0 || dy >= H) continue;
    for (let x = 0; x < Math.min(W, mask.width); x++)
      if (mask.data[(syMask * mask.width + x) * 4 + 3]! > 128) allowed[dy * W + x] = 1;
  }
  // Compute Chebyshev/Euclidean distance to allowed silhouette up to R+F pixels
  const R = 3 * K; // 3 game px allowance for natural leafy edge wiggle
  const F = 2; // 2 canvas px soft feather
  const dist = new Float32Array(W * H).fill(R + F + 1);
  for (let i = 0; i < W * H; i++) if (allowed[i]) dist[i] = 0;
  // Two-pass Chamfer distance transform (fast and accurate within <0.2px for small radii)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let d = dist[i]!;
      if (x > 0) d = Math.min(d, dist[i - 1]! + 1);
      if (y > 0) d = Math.min(d, dist[i - W]! + 1);
      if (x > 0 && y > 0) d = Math.min(d, dist[i - W - 1]! + 1.414);
      if (x < W - 1 && y > 0) d = Math.min(d, dist[i - W + 1]! + 1.414);
      dist[i] = d;
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let d = dist[i]!;
      if (x < W - 1) d = Math.min(d, dist[i + 1]! + 1);
      if (y < H - 1) d = Math.min(d, dist[i + W]! + 1);
      if (x < W - 1 && y < H - 1) d = Math.min(d, dist[i + W + 1]! + 1.414);
      if (x > 0 && y < H - 1) d = Math.min(d, dist[i + W - 1]! + 1.414);
      dist[i] = d;
      if (d > R) dst.a[i] = dst.a[i]! * Math.max(0, 1 - (d - R) / F);
    }
  await save('bushes', dst);
}

async function ground() {
  const { width, pad, x0, left, right } = LAYOUT.ground;
  const { img: src, x0: own, w } = await panorama('ground', left, right);
  const dst = canvas((width + 2 * pad) * K, VIEW.h * K);
  const s = (VIEW.w * K) / w;
  draw(dst, src, 0, 0, src.w, src.h, (x0 + pad) * K - own * s, 0, src.w * s, VIEW.h * K);
  await save('ground', dst, -pad);
}

/**
 * One piece, cut to its box, placed relative to an anchor given in frame (game view) pixels.
 * The image model does not always leave a piece where it was. With `fit`, a piece that stands on
 * the ground is put back by its own box: `height` tall, its foot on the anchor's row, and either
 * centred on the anchor or with its left edge `left` from it. `gain` darkens the piece before the
 * Haze is mixed in.
 */
async function piece(
  name: string,
  anchorX: number,
  anchorY: number,
  fit?: { height: number; left?: number },
  hazeAmount = 0,
  gain = 1,
) {
  const src = keyed(await source(name), name);
  const found = blobs(src);
  const big = found.reduce((p, q) => (q.n > p.n ? q : p));
  // what is joined to the biggest piece, and near it (a rope, a stalk of hay)
  keepOnly(
    src,
    found.filter(
      (b) =>
        b === big || (b.x1 > big.x0 - 40 && b.x0 < big.x1 + 40 && b.y1 > big.y0 - 40 && b.y0 < big.y1 + 40),
    ),
  );
  if (gain !== 1) for (let i = 0; i < src.rgb.length; i++) src.rgb[i]! *= gain;
  if (hazeAmount) haze(src, hazeAmount);
  const pad = 300; // a piece may reach past the frame
  const dst = canvas((VIEW.w + 2 * pad) * K, VIEW.h * K);
  if (fit) {
    const bw = big.x1 - big.x0 + 1,
      bh = big.y1 - big.y0 + 1;
    const s = fit.height / bh;
    const left = fit.left === undefined ? anchorX - (bw * s) / 2 : anchorX + fit.left;
    draw(
      dst,
      src,
      big.x0,
      big.y0,
      bw,
      bh,
      (left + pad) * K,
      (anchorY - fit.height) * K,
      bw * s * K,
      fit.height * K,
    );
  } else draw(dst, src, 0, 0, src.w, src.h, pad * K, 0, VIEW.w * K, VIEW.h * K);
  await save(name, dst, -anchorX - pad, -anchorY);
}

/** The sky with the sun in it: a smooth gradient, so it is drawn, not painted by the image model. */
async function sky() {
  const dst = canvas(VIEW.w, VIEW.h);
  const stops: [number, number[]][] = [
    [0, [157, 196, 224]],
    [0.22, [178, 210, 228]],
    [0.44, [205, 224, 231]],
    [0.68, [227, 238, 233]],
    [1, [227, 238, 233]],
  ];
  const mix = (p: number[], q: number[], t: number) => p.map((v, c) => v + (q[c]! - v) * t);
  const smooth = (e0: number, e1: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < VIEW.h; y++)
    for (let x = 0; x < VIEW.w; x++) {
      const t = y / (VIEW.h - 1);
      let k = 0;
      while (k < stops.length - 2 && t > stops[k + 1]![0]) k++;
      let col = mix(stops[k]![1], stops[k + 1]![1], smooth(stops[k]![0], stops[k + 1]![0], t));
      const d = Math.hypot(x - LAYOUT.sun.x, y - LAYOUT.sun.y);
      const glow = Math.exp(-Math.pow(d / 58, 1.7)) * 0.8 + Math.exp(-Math.pow(d / 136, 1.4)) * 0.36;
      col = mix(col, [255, 248, 229], Math.min(1, glow));
      col = mix(col, [255, 254, 244], smooth(46, 24, d));
      // a little noise against banding
      const n = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) * 1.2;
      const i = y * VIEW.w + x;
      for (let c = 0; c < 3; c++) dst.rgb[i * 3 + c] = Math.min(255, Math.max(0, col[c]! + n));
      dst.a[i] = 1;
    }
  // painted at game size (it has no edge to keep sharp), saved at the size of the other layers
  const png = new PNG({ width: VIEW.w, height: VIEW.h });
  for (let i = 0; i < VIEW.w * VIEW.h; i++)
    png.data.set(
      [Math.round(dst.rgb[i * 3]!), Math.round(dst.rgb[i * 3 + 1]!), Math.round(dst.rgb[i * 3 + 2]!), 255],
      i * 4,
    );
  const tmp = `${cache}/sky.layer.png`;
  await Bun.write(tmp, PNG.sync.write(png));
  await Bun.$`magick ${tmp} -resize ${K * 100}% ${WEBP_FLAGS} ${outDir}/sky.webp`.quiet();
  manifest.sky = { file: 'assets/stage/sky.webp', x: 0, y: 0, w: VIEW.w, h: VIEW.h };
  console.log('sky'.padEnd(10), `${VIEW.w * K} x ${VIEW.h * K}`);
}

if (leafCard) {
  await trees();
  await bushes();
  const ops: string[] = [];
  for (const [name, { x, rows, width, height }] of Object.entries(foliage)) {
    const strip = width / rows.length;
    for (const [i, y] of rows.entries()) {
      ops.push(
        '(',
        `${cache}/${name}.webp`,
        '-crop',
        `${strip}x${height}+${i * strip}+0`,
        '+repage',
        '-resize',
        `${cardWidth - 2 * x}x`,
        ')',
        '-geometry',
        `+${x}+${y}`,
        '-composite',
      );
    }
  }
  await Bun.$`magick -size ${cardWidth}x${cardHeight} xc:#ff00ff ${ops} -alpha off ${cache}/card-leaves.png`;
  process.exit(0);
}

await sky();
await strip('cypresses');
// The tower came back brighter than the frame has it, and without the Haze it stands in there.
// Measured on the cap, the frame's colour is the art's darkened to 0.72 under 0.24 of Haze.
await piece('tower', LAYOUT.windmill.x, GROUND + 4, { height: LAYOUT.windmill.tower + 4 }, 0.24, 0.72);
await piece('wheel', LAYOUT.windmill.x, GROUND - LAYOUT.windmill.hub);
// the hedge (the hills) keeps the colours of the hills frame
await strip('hedge');
// the barn's anchor in the frame: 1000 + layer(0.6), on the ground line
await piece('barn', 1000 + ((FRAME_VIEW_X * 0.6 - 8) | 0) - FRAME_VIEW_X, GROUND + LAYOUT.barn.foot, {
  height: LAYOUT.barn.height,
  left: LAYOUT.barn.left,
});
await trees();
await bushes();
await ground();

// back to front, the order the game draws them in
const order = ['sky', 'cypresses', 'tower', 'wheel', 'hedge', 'barn', 'trees', 'bushes', 'ground'];
await Bun.write(
  `${root}/src/game/stage.json`,
  JSON.stringify({ scale: K, layers: Object.fromEntries(order.map((n) => [n, manifest[n]])) }, null, 2) +
    '\n',
);
console.log('src/game/stage.json');
