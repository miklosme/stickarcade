// Build the game's logo: the picture the title screen draws in place of s_stickarcade_logo.
//
//   bun run logo:build
//
// The logo is 2D, like the Stage: a picture from the image model, cut to alpha. Its art is the
// concept the user chose, concept-art/renders/07-logo/logo-graffiti-wood (2026-12-07). The build
// cuts the logo out of that render's backdrop, scales it to the size of the Original's logo, and
// writes public/assets/logo.webp at twice game size and its place to src/game/logo.json. Both are
// checked in. Needs ImageMagick.
//
// The cut reads the render's pale backdrop, it does not ask the image model for a key colour: an
// isolation edit as the Stage's (STAGE.md) would give a cleaner edge, and is the way to go when
// the logo is painted again.
import { PNG } from 'pngjs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const CONCEPT = 'concept-art/renders/07-logo/logo-graffiti-wood';

// The Original's logo: its paint is 471 game pixels wide, and its middle is 1.5 left of and 3 below
// the sprite's origin (measured in s_stickarcade_logo, without its white glow). The new logo gets
// the same width and the same middle, so it sits where the Original's does.
const WIDTH = 471,
  MIDDLE = { x: -1.5, y: 3 };
const K = 2; // picture pixels to a game pixel, as the Stage's layers
// How the backdrop is told from the logo. The backdrop is a pale blue-green with a warm glow in one
// corner, and the shadow on it is blue-green too: red is at most RED over green and WARM over blue,
// and it is lighter than DARK. The logo's cream, ivory, red and wood are redder than that (cream
// is 12 over green and 40 over blue), and its charcoal is darker.
const RED = 7,
  WARM = 32,
  DARK = 120;

const root = resolve(import.meta.dir, '..');
const cache = `${root}/.cache/logo`;
await mkdir(cache, { recursive: true });

const read = async (path: string) => PNG.sync.read(Buffer.from(await Bun.file(path).arrayBuffer()));

// The render: the PNG when it is there, the checked-in WebP copy on a fresh clone.
const src = `${cache}/logo.src.png`;
const render = (await Bun.file(`${root}/${CONCEPT}.png`).exists()) ? `${CONCEPT}.png` : `${CONCEPT}.webp`;
await Bun.$`magick ${root}/${render} ${src}`.quiet();
const painted = await read(src);
const { width: w, height: h, data } = painted;

// Backdrop or logo: the backdrop is what has the backdrop's colours and is connected to the
// picture's edge.
const like = new Uint8Array(w * h);
for (let i = 0; i < w * h; i++) {
  const r = data[i * 4]!,
    g = data[i * 4 + 1]!,
    b = data[i * 4 + 2]!;
  like[i] = r - g <= RED && r - b < WARM && (r + g + b) / 3 > DARK ? 1 : 0;
}
const backdrop = new Uint8Array(w * h);
const stack: number[] = [];
const visit = (i: number) => {
  if (like[i] && !backdrop[i]) ((backdrop[i] = 1), stack.push(i));
};
for (let x = 0; x < w; x++) (visit(x), visit((h - 1) * w + x));
for (let y = 0; y < h; y++) (visit(y * w), visit(y * w + w - 1));
while (stack.length) {
  const i = stack.pop()!,
    x = i % w;
  if (x > 0) visit(i - 1);
  if (x < w - 1) visit(i + 1);
  if (i >= w) visit(i - w);
  if (i < (h - 1) * w) visit(i + w);
}
// The logo is the largest piece of what is left; anything else is a speck.
const piece = new Int32Array(w * h);
let best = 0,
  bestSize = 0;
for (let start = 0, id = 0; start < w * h; start++) {
  if (backdrop[start] || piece[start]) continue;
  id++;
  let size = 0;
  piece[start] = id;
  stack.push(start);
  while (stack.length) {
    const i = stack.pop()!,
      x = i % w;
    size++;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
      if (j >= 0 && j < w * h && !backdrop[j] && !piece[j]) ((piece[j] = id), stack.push(j));
  }
  if (size > bestSize) ((best = id), (bestSize = size));
}
// The outermost pixel of the logo is blended with the backdrop: leave it out. The mask is
// softened below, so the edge is smooth.
let x0 = w, y0 = h, x1 = 0, y1 = 0; // prettier-ignore
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && piece[y * w + x] === best;
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++) {
    const on = inside(x, y) && inside(x - 1, y) && inside(x + 1, y) && inside(x, y - 1) && inside(x, y + 1);
    data[(y * w + x) * 4 + 3] = on ? 255 : 0;
    if (on) ((x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y)));
  }
/**
 * Fill the colour under transparent pixels from the nearest paint, `passes` pixels outward, so an
 * edge that is blurred, scaled or filtered afterwards has no fringe of another colour.
 */
function bleed(img: PNG, passes: number) {
  const { width, height, data } = img,
    n = width * height;
  const filled = new Uint8Array(n);
  for (let i = 0; i < n; i++) filled[i] = data[i * 4 + 3]! > 8 ? 1 : 0;
  for (let pass = 0; pass < passes; pass++) {
    const next = new Uint8Array(n);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (filled[i]) continue;
        const C = [0, 0, 0];
        let count = 0;
        for (const [ox, oy] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ] as const) {
          // prettier-ignore
          const xx = x + ox,
            yy = y + oy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height || !filled[yy * width + xx]) continue;
          count++;
          for (let c = 0; c < 3; c++) C[c]! += data[(yy * width + xx) * 4 + c]!;
        }
        if (!count) continue;
        next[i] = 1;
        for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(C[c]! / count);
      }
    for (let i = 0; i < n; i++) if (next[i]) filled[i] = 1;
  }
}
bleed(painted, 8);
const keyed = `${cache}/logo.keyed.png`;
await Bun.write(keyed, PNG.sync.write(painted));

// Cut to the paint with a margin for the soft edge, soften the mask's edge, and scale to the
// Original's width.
const M = 6,
  bw = x1 - x0 + 1,
  bh = y1 - y0 + 1,
  scale = (WIDTH * K) / bw;
const scaled = `${cache}/logo.scaled.png`;
await Bun.$`magick ${keyed} -crop ${bw + 2 * M}x${bh + 2 * M}+${x0 - M}+${y0 - M} +repage -channel A -blur 0x0.6 +channel -filter Lanczos -resize ${Math.round((bw + 2 * M) * scale)}x ${scaled}`.quiet();
const out = await read(scaled);
bleed(out, 16);
const final = `${cache}/logo.final.png`;
await Bun.write(final, PNG.sync.write(out));
// exact: keep the colour under transparent pixels
await Bun.$`magick ${final} -quality 92 -define webp:exact=true -define webp:alpha-quality=100 ${root}/public/assets/logo.webp`.quiet();

// Where it goes: the size on screen, and the pivot inside the picture that lands on the sprite's
// origin. The paint's middle is the picture's middle.
const place = {
  file: 'assets/logo.webp',
  w: out.width / K,
  h: out.height / K,
  ox: out.width / K / 2 - MIDDLE.x,
  oy: out.height / K / 2 - MIDDLE.y,
};
await Bun.write(`${root}/src/game/logo.json`, `${JSON.stringify(place, null, 2)}\n`);
console.log(`public/assets/logo.webp ${out.width}x${out.height}, src/game/logo.json`, place);
