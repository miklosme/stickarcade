// Build the wheel's normal map: public/assets/stage/wheel.n.webp, the size of the wheel's layer.
//
//   bun run stage:normals [height.webp]      # default stage/art/wheel-height.webp
//
// The wheel turns, so the light on its edges is not painted into it: the game's lit material
// (src/game/render.ts) reads this map and lights the edges that face the sun (RENDERING.md, "The
// light system"). The map is made from two heights, added:
//   - the height map of the wheel (stage/art/wheel-height.webp, drawn by the image model:
//     `bun run stage:height`): the hub above the spars, the spars above the cloth, the patches
//     above the cloth around them;
//   - a bevel along the silhouette, so every outer edge leans outward whatever the height map
//     says there.
// Red: how far the surface leans to the picture's right; green: down the picture; blue: out of it.
// Run it after the wheel's layer or its height map changes. Needs ImageMagick.
import { PNG } from 'pngjs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { stage, WHEEL_NORMAL } from '../src/game/stage';

const root = resolve(import.meta.dir, '..');
const cache = `${root}/.cache/stage`;
const heightPath = resolve(process.argv[2] ?? `${root}/stage/art/wheel-height.webp`);
await mkdir(cache, { recursive: true });

/** The whole height range (black to white), in layer pixels: how raised the hub is over nothing. */
const RELIEF = 22;
/** The silhouette's bevel: how high it rises, and over how many layer pixels from the edge. */
const BEVEL = { height: 3.2, width: 5 };
/** The sigma of the blur over the height map, in layer pixels: no grain finer than an edge. */
const SMOOTH = 1.1;

const layer = stage.layers.wheel!;
const W = layer.w * stage.scale,
  H = layer.h * stage.scale;
async function read(path: string, ...ops: string[]) {
  const tmp = `${cache}/normals-${Bun.hash(path + ops.join(' '))}.png`;
  await Bun.$`magick ${path} ${ops} ${tmp}`.quiet();
  return PNG.sync.read(Buffer.from(await Bun.file(tmp).arrayBuffer()));
}
const colour = await read(`${root}/public/${layer.file}`);
if (colour.width !== W || colour.height !== H)
  throw new Error(`the wheel's layer is ${colour.width} x ${colour.height}, expected ${W} x ${H}`);
const heightPng = await read(heightPath, '-alpha', 'off', '-colorspace', 'Gray', '-resize', `${W}x${H}!`);

const blur = (src: Float32Array, sigma: number) => {
  const r = Math.ceil(sigma * 3),
    k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b, 0);
  const pass = (from: Float32Array, dx: number, dy: number) => {
    const to = new Float32Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let v = 0;
        for (let i = -r; i <= r; i++) {
          const xx = Math.min(W - 1, Math.max(0, x + i * dx)),
            yy = Math.min(H - 1, Math.max(0, y + i * dy));
          v += from[yy * W + xx]! * k[i + r]!;
        }
        to[y * W + x] = v / sum;
      }
    return to;
  };
  return pass(pass(src, 1, 0), 0, 1);
};

const alpha = new Float32Array(W * H),
  height = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) {
  alpha[i] = colour.data[i * 4 + 3]! / 255;
  height[i] = heightPng.data[i * 4]! / 255;
}
// How far inside the silhouette a pixel is: a few passes of a chamfer distance are enough for a
// bevel a few pixels wide.
const inside = new Float32Array(W * H).fill(1e6);
for (let i = 0; i < W * H; i++) if (alpha[i]! < 0.5) inside[i] = 0;
for (const [from, to, step] of [
  [0, W * H, 1],
  [W * H - 1, -1, -1],
] as const)
  for (let i = from; i !== to; i += step) {
    const x = i % W,
      y = (i / W) | 0;
    for (const [ox, oy, d] of [
      [-step, 0, 1],
      [0, -step, 1],
      [-step, -step, Math.SQRT2],
      [step, -step, Math.SQRT2],
    ] as const) {
      const xx = x + ox,
        yy = y + oy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      inside[i] = Math.min(inside[i]!, inside[yy * W + xx]! + d);
    }
  }
const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
const surface = new Float32Array(W * H);
const relief = blur(height, SMOOTH);
for (let i = 0; i < W * H; i++)
  surface[i] = relief[i]! * RELIEF + smooth(inside[i]! / BEVEL.width) * BEVEL.height;
const z = blur(surface, 0.7);

const out = new PNG({ width: W, height: H });
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const at = (xx: number, yy: number) =>
      z[Math.min(H - 1, Math.max(0, yy)) * W + Math.min(W - 1, Math.max(0, xx))]!;
    // the surface leans away from where it rises
    const nx = -(at(x + 1, y) - at(x - 1, y)) / 2,
      ny = -(at(x, y + 1) - at(x, y - 1)) / 2,
      len = Math.hypot(nx, ny, 1);
    const flat = alpha[i]! < 0.02;
    out.data.set(
      flat
        ? [128, 128, 255, 255]
        : [
            Math.round((nx / len) * 127.5 + 127.5),
            Math.round((ny / len) * 127.5 + 127.5),
            Math.round((1 / len) * 127.5 + 127.5),
            255,
          ],
      i * 4,
    );
  }
const tmp = `${cache}/wheel.n.png`;
await Bun.write(tmp, PNG.sync.write(out));
// lossless: a normal is a direction, and a lossy codec would bend it
await Bun.$`magick ${tmp} -alpha off -define webp:lossless=true ${root}/public/${WHEEL_NORMAL}`.quiet();
console.log(`public/${WHEEL_NORMAL}`, `${W} x ${H}`);
