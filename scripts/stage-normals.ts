// Build the Stage normal atlas from stage/surfaces and the Wheel height map.
//   public/assets/stage/surfaces.webp    the normal atlas for every solid layer
//   public/assets/stage/wheel.flat.webp   its picture with the hub's painted light taken out
//
//   bun run stage:normals [height.webp]      # default stage/art/wheel-height.webp
//
// The wheel turns, so light painted into it turns with it. The game's lit material
// (src/game/render.ts) draws the flat picture and lights it from the normal map, from where the
// sun stands (RENDERING.md, "The light system"). The painted wheel (wheel.webp) stays as it is for
// everything that shows the Stage as painted.
//
// The wheel's fine relief comes from three heights added together:
//   - the height map of the wheel (stage/art/wheel-height.webp, drawn by the image model:
//     `bun run stage:height`): the hub above the spars, the spars above the cloth, the patches
//     above the cloth around them;
//   - a bevel along the silhouette, so every outer edge leans outward whatever the height map
//     says there.
//   - the grain: the fine relief of the paint itself, so the spars' wood is not a smooth moulded
//     cylinder. A height map from the image model is smooth by design (its prompt asks for it), and
//     a smooth rounded beam under a highlight reads as plastic. The painted grain lines are darker
//     than the wood beside them, so the paint's own fine light and dark (the picture less a blurred
//     copy of it) is taken as a relief: a groove where the paint is darker, a ridge where it is
//     lighter. The cloth takes a little of it, the wood all of it.
// Red: how far the surface leans to the picture's right; green: down the picture. A normal is one
// long, so the game rebuilds how far it points out of the picture from these two, and blue holds
// the surface's gloss instead (SHEEN): how much of the sun's highlight it mirrors, and how strongly
// its edges are lit. The wood is dull and its grooves duller, the cloth takes no highlight, the hub
// is polished by the turning.
//
// The flat picture is the painted one with the hub's light taken out. The hub is a round cap in
// the middle of the turn, so a highlight painted on it circles the pivot as the wheel turns, which
// no light does. A cap is the same all the way round: each ring of it about the pivot gets the
// ring's mean colour, which takes the painted highlight and the painted shade with it and keeps
// the cap's rings. The spars and the sails keep their paint: their light and dark sides turn with
// them as the sides of a pitched blade do.
// Run it after the wheel's layer or its height map changes. Needs ImageMagick.
import { PNG } from 'pngjs';
import { bleed, WEBP_FLAGS } from './webp';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { stage, WHEEL_FLAT, STAGE_NORMAL, surfaceAtlas, surfaceRegion } from '../src/game/stage';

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
/**
 * The paint's grain as a relief: layer pixels of height per unit of the paint's fine light and dark
 * (`wood` and `cloth`), the sigma of the blur that is taken from it, which sets how fine the
 * grain is, and the sigma of the blur along the wood's grain.
 */
const GRAIN = { wood: 30, cloth: 8, sigma: 2.2, along: 4 };
/** The cloth is thin: its torn edges are bevelled this much of `BEVEL.height`. */
const CLOTH_BEVEL = 0.4;
/**
 * The gloss (blue): of the wood on its ridges and in its grooves, of the cloth and of the hub. The
 * game's lit material (render.ts) scales the highlight by it and the lit edges by a part of it.
 */
const SHEEN = { ridge: 0.42, groove: 0.04, cloth: 0, hub: 0.85 };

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
// The paint: how light it is, and how much of a pixel is cloth. The sails are pink, their red,
// green and blue close to a light pink; the spars, the ropes and the hub are brown, their blue
// well under their green.
const light = new Float32Array(W * H),
  clothRaw = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) {
  const r = colour.data[i * 4]! / 255,
    g = colour.data[i * 4 + 1]! / 255,
    b = colour.data[i * 4 + 2]! / 255;
  light[i] = 0.3 * r + 0.59 * g + 0.11 * b;
  clothRaw[i] = smooth((b / Math.max(g, 0.02) - 0.72) / 0.16) * smooth((r - 0.5) / 0.15);
}
const cloth = blur(clothRaw, 1.2);
// The fine light and dark of the paint: the picture's lightness less a blurred copy, relative to
// that copy so a dark spar's grain counts as much as a light one's. Outside the silhouette and
// along its edge it is nothing: the bevel is the edge there.
const wide = blur(light, GRAIN.sigma);
const grain = new Float32Array(W * H);
for (let i = 0; i < W * H; i++)
  grain[i] =
    alpha[i]! < 0.5 ? 0 : ((light[i]! - wide[i]!) / Math.max(wide[i]!, 0.08)) * smooth(inside[i]! / 3);
const hubR = 25,
  hubX = -layer.x * stage.scale,
  hubY = -layer.y * stage.scale;
// Wood's grain runs along the spar, and every spar runs out from the pivot: the grain is drawn out
// along the line to the pivot (a blur along it, `GRAIN.along`), which keeps the painted lines and
// drops the paint's speckle, which runs no way in particular.
const sample = (src: Float32Array, x: number, y: number) => {
  const x0 = Math.max(0, Math.min(W - 2, Math.floor(x))),
    y0 = Math.max(0, Math.min(H - 2, Math.floor(y)));
  const fx = Math.max(0, Math.min(1, x - x0)),
    fy = Math.max(0, Math.min(1, y - y0));
  const at = (xx: number, yy: number) => src[yy * W + xx]!;
  return (
    (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) +
    (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
  );
};
const fibre = new Float32Array(W * H);
{
  const r = Math.ceil(GRAIN.along * 2.5);
  for (let i = 0; i < W * H; i++) {
    if (alpha[i]! < 0.5) continue;
    const x = (i % W) + 0.5,
      y = ((i / W) | 0) + 0.5;
    const dx = x - hubX,
      dy = y - hubY,
      d = Math.max(Math.hypot(dx, dy), 1);
    let v = 0,
      sum = 0;
    for (let t = -r; t <= r; t++) {
      const k = Math.exp(-(t * t) / (2 * GRAIN.along * GRAIN.along));
      v += sample(grain, x - 0.5 + (dx / d) * t, y - 0.5 + (dy / d) * t) * k;
      sum += k;
    }
    // the hub is a turned cap: no grain on it
    fibre[i] = (v / sum) * smooth((Math.hypot(dx, dy) - hubR) / 4);
  }
}
const surface = new Float32Array(W * H);
const relief = blur(height, SMOOTH);
for (let i = 0; i < W * H; i++) {
  const c = cloth[i]!;
  const bevel = BEVEL.height * (1 - c * (1 - CLOTH_BEVEL));
  surface[i] =
    relief[i]! * RELIEF +
    smooth(inside[i]! / BEVEL.width) * bevel +
    fibre[i]! * GRAIN.wood * (1 - c) +
    grain[i]! * GRAIN.cloth * c;
}
const z = blur(surface, 0.7);
// The gloss: the wood's ridges against its grooves, the cloth, and the hub about the pivot.
const sheen = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) {
  const x = i % W,
    y = (i / W) | 0;
  const wood = SHEEN.groove + (SHEEN.ridge - SHEEN.groove) * smooth(0.5 + fibre[i]! * 5);
  const hub = smooth((hubR + 1 - Math.hypot(x + 0.5 - hubX, y + 0.5 - hubY)) / 3);
  const c = cloth[i]!;
  sheen[i] = (wood * (1 - c) + SHEEN.cloth * c) * (1 - hub) + SHEEN.hub * hub;
}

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
        ? [128, 128, 0, 255]
        : [
            Math.round((nx / len) * 127.5 + 127.5),
            Math.round((ny / len) * 127.5 + 127.5),
            Math.round(sheen[i]! * 255),
            255,
          ],
      i * 4,
    );
  }
// Merge the model's broad forms with silhouette bevels measured from the exact game
// alpha. RGB in the source is X right, Y up, Z forward. The packed channels are
// X right, Y down, and light transmission at the silhouette (gloss on the wheel).
const atlas = new PNG({ width: surfaceAtlas.w, height: surfaceAtlas.h });
for (let i = 0; i < atlas.data.length; i += 4) atlas.data.set([128, 128, 0, 255], i);
for (const name of Object.keys(surfaceAtlas.origins) as (keyof typeof surfaceAtlas.origins)[]) {
  const rect = surfaceRegion(name);
  const { w, h } = rect;
  const source = await read(root + '/stage/surfaces/' + name + '.webp', '-resize', w + 'x' + h + '!');
  const paint = await read(root + '/public/' + stage.layers[name]!.file, '-resize', w + 'x' + h + '!');
  // Blurred coverage gives a smooth outward vector even on jagged leaves and fine grass.
  const mask = await read(
    root + '/public/' + stage.layers[name]!.file,
    '-alpha',
    'extract',
    '-resize',
    w + 'x' + h + '!',
    '-blur',
    '0x1.6',
  );
  const cover = (x: number, y: number) =>
    mask.data[4 * (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x)))]! / 255;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x);
      if (paint.data[i + 3]! < 6) continue;
      const dx = cover(x - 1, y) - cover(x + 1, y),
        dy = cover(x, y - 1) - cover(x, y + 1);
      const edge = smooth(Math.hypot(dx, dy) * 2.6);
      let nx = (source.data[i]! - 128) / 127,
        ny = (128 - source.data[i + 1]!) / 127;
      const nz = Math.max(0.15, (source.data[i + 2]! - 128) / 127);
      const k = 1 / Math.hypot(nx, ny, nz);
      nx *= k;
      ny *= k;
      let response = edge;
      if (name === 'wheel') {
        // Height and grain preserve the fine ropes and the round polished hub. The
        // extracted normals describe the pitch of each sail and the seams of patches.
        const share = 0.46 * (1 - smooth(sheen[i / 4]! / 0.75));
        nx = nx * share + (out.data[i]! / 127.5 - 1) * (1 - share);
        ny = ny * share + (out.data[i + 1]! / 127.5 - 1) * (1 - share);
        response = sheen[i / 4]!;
      } else {
        nx = nx * (1 - edge * 0.75) + dx * 1.72;
        ny = ny * (1 - edge * 0.75) + dy * 1.72;
      }
      const scale = 127 / Math.max(1, Math.hypot(nx, ny));
      atlas.data.set(
        [Math.round(128 + nx * scale), Math.round(128 + ny * scale), Math.round(255 * response), 255],
        4 * ((rect.y + y) * atlas.width + rect.x + x),
      );
    }
}
const tmp = cache + '/surfaces.png';
await Bun.write(tmp, PNG.sync.write(atlas));
await Bun.$`magick ${tmp} -alpha off -quality 85 -define webp:method=6 ${root}/public/${STAGE_NORMAL}`.quiet();
console.log(STAGE_NORMAL, Bun.file(root + '/public/' + STAGE_NORMAL).size);
// The flat picture: the painted one, with the hub made the same all the way round.
const flatPng = new PNG({ width: W, height: H });
flatPng.data.set(colour.data);
// The hub, about the pivot the wheel turns on.
const HUB = { radius: hubR, edge: 4 };
const px = -layer.x * stage.scale,
  py = -layer.y * stage.scale;
const rings = Array.from({ length: HUB.radius + 2 }, () => [0, 0, 0, 0]);
const ringOf = (x: number, y: number) => Math.hypot(x + 0.5 - px, y + 0.5 - py);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const d = ringOf(x, y);
    if (d >= HUB.radius + 1) continue;
    const lo = Math.floor(d),
      f = d - lo,
      i = (y * W + x) * 4;
    for (const [ring, w] of [
      [lo, 1 - f],
      [lo + 1, f],
    ] as const) {
      for (let c = 0; c < 3; c++) rings[ring]![c]! += flatPng.data[i + c]! * w;
      rings[ring]![3]! += w;
    }
  }
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const d = ringOf(x, y);
    if (d >= HUB.radius) continue;
    const lo = Math.floor(d),
      f = d - lo,
      i = (y * W + x) * 4;
    // all of the ring's mean inside the hub, easing into the picture at its rim
    const share = smooth((HUB.radius - d) / HUB.edge);
    for (let c = 0; c < 3; c++) {
      const mean =
        (rings[lo]![c]! / rings[lo]![3]!) * (1 - f) + (rings[lo + 1]![c]! / rings[lo + 1]![3]!) * f;
      flatPng.data[i + c] = Math.round(flatPng.data[i + c]! * (1 - share) + mean * share);
    }
  }
bleed(flatPng);
const flatTmp = `${cache}/wheel.flat.png`;
await Bun.write(flatTmp, PNG.sync.write(flatPng));
// as the build writes a layer (scripts/stage-build.ts)
await Bun.$`magick ${flatTmp} ${WEBP_FLAGS} ${root}/public/${WHEEL_FLAT}`.quiet();
console.log(`public/${WHEEL_FLAT}`, `${W} x ${H}`);
