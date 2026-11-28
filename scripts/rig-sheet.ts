// Render sprite frames as an enlarged contact sheet with a pixel grid and,
// optionally, the rig skeleton drawn on top. Made for agents authoring or
// fixing rig points: open the PNG, read coordinates off the grid.
//
//   bun scripts/rig-sheet.ts <sprite> [--bare]
//        [--frames 0-5] [--scale 3] [--cols 4] [--crop x,y,w,h] [--out file.png]
//
// Grid: thin lines every 10 sprite px, thick every 50. Frame index is drawn
// as white ticks above each cell (one per frame number; a long tick = 5).
import { PNG } from 'pngjs';
import { resolve } from 'node:path';
import { skeletonOf } from '../src/rig/character';
import { characters } from '../src/rig/characters';
import { sideColor } from '../src/rig/skeletons';

const root = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
const sprite = args[0];
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
if (!sprite || sprite.startsWith('--')) {
  console.error(
    'usage: bun scripts/rig-sheet.ts <sprite> [--bare] [--frames a-b] [--scale n] [--cols n] [--crop x,y,w,h] [--out file]',
  );
  process.exit(1);
}

const original = await Bun.file(`${root}/src/game/original.json`).json();
const meta = original.sprites[sprite];
if (!meta) throw new Error(`unknown sprite ${sprite}`);
const pages: PNG[] = [];
for (const p of original.pages as string[])
  pages.push(PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${p}`).arrayBuffer())));

// The skeleton comes from whichever character rigs this sprite (unless --bare).
const owner = args.includes('--bare') ? undefined : characters.find((c) => c.rig.animations[sprite]);
const skeleton = owner ? skeletonOf(owner, sprite) : undefined;
const poses = owner?.rig.animations[sprite];

const total = meta.frames.length as number;
const [f0, f1] = (opt('frames') ?? `0-${total - 1}`).split('-').map(Number) as [number, number];
const frames = Array.from({ length: (f1 ?? f0) - f0 + 1 }, (_, i) => f0 + i);
const scale = Number(opt('scale') ?? 3);
const [cx, cy, cw, ch] = (opt('crop') ?? `0,0,${meta.width},${meta.height}`)
  .split(',')
  .map(Number) as number[];
const cols = Math.min(Number(opt('cols') ?? 4), frames.length);
const pad = 14;
const cellW = cw! * scale,
  cellH = ch! * scale + pad;
const W = cols * cellW + (cols - 1) * 4,
  H = Math.ceil(frames.length / cols) * (cellH + 4);
const img = new PNG({ width: W, height: H });
img.data.fill(40);
for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const put = (x: number, y: number, [r, g, b]: number[], a = 1) => {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  img.data[i] = img.data[i]! * (1 - a) + r! * a;
  img.data[i + 1] = img.data[i + 1]! * (1 - a) + g! * a;
  img.data[i + 2] = img.data[i + 2]! * (1 - a) + b! * a;
};
const line = (x0: number, y0: number, x1: number, y1: number, c: number[], w = 1) => {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n,
      y = y0 + ((y1 - y0) * i) / n;
    for (let dx = -(w >> 1); dx <= w >> 1; dx++)
      for (let dy = -(w >> 1); dy <= w >> 1; dy++) put(x + dx, y + dy, c);
  }
};
const disc = (x: number, y: number, r: number, c: number[]) => {
  for (let dx = -r - 1; dx <= r + 1; dx++)
    for (let dy = -r - 1; dy <= r + 1; dy++) {
      const d = Math.hypot(dx, dy);
      if (d <= r + 1.5) put(x + dx, y + dy, d <= r ? c : [0, 0, 0]);
    }
};

frames.forEach((frame, n) => {
  const ox = (n % cols) * (cellW + 4),
    oy = Math.floor(n / cols) * (cellH + 4) + pad;
  // frame-number ticks
  for (let t = 0; t < frame + 1; t++) {
    const long = (t + 1) % 5 === 0;
    line(ox + 2 + t * 4, oy - 12, ox + 2 + t * 4, oy - (long ? 2 : 6), [255, 255, 255]);
  }
  // sprite pixels over mid-grey (works for both white and black line art)
  const f = meta.frames[frame],
    pg = pages[f.page]!;
  for (let y = 0; y < ch!; y++)
    for (let x = 0; x < cw!; x++) {
      const sx = cx! + x,
        sy = cy! + y;
      let c = [110, 110, 110],
        a = 0;
      if (sx >= 0 && sy >= 0 && sx < f.w && sy < f.h) {
        const si = ((f.y + sy) * pg.width + f.x + sx) * 4;
        a = pg.data[si + 3]! / 255;
        c = [pg.data[si]!, pg.data[si + 1]!, pg.data[si + 2]!];
      }
      const px = c.map((v) => v * a + 110 * (1 - a));
      for (let i = 0; i < scale; i++)
        for (let j = 0; j < scale; j++) put(ox + x * scale + i, oy + y * scale + j, px);
    }
  // grid
  for (let g = Math.ceil(cx! / 10) * 10; g <= cx! + cw!; g += 10) {
    const x = ox + (g - cx!) * scale,
      major = g % 50 === 0;
    for (let y = oy; y < oy + ch! * scale; y++)
      put(x, y, major ? [0, 255, 160] : [0, 0, 0], major ? 0.55 : 0.22);
  }
  for (let g = Math.ceil(cy! / 10) * 10; g <= cy! + ch!; g += 10) {
    const y = oy + (g - cy!) * scale,
      major = g % 50 === 0;
    for (let x = ox; x < ox + cw! * scale; x++)
      put(x, y, major ? [0, 255, 160] : [0, 0, 0], major ? 0.55 : 0.22);
  }
  // skeleton
  const pose = poses?.[frame];
  if (pose && skeleton) {
    const at = ([x, y]: [number, number]) =>
      [ox + (x - cx! + 0.5) * scale, oy + (y - cy! + 0.5) * scale] as const;
    for (const [a, b] of skeleton.bones) {
      const p = pose[a],
        q = pose[b];
      if (!p || !q) continue;
      const side = skeleton.joints.find((j) => j.id === b)!.side;
      const [x0, y0] = at(p),
        [x1, y1] = at(q);
      line(x0, y0, x1, y1, hex(sideColor[side]), 2);
    }
    for (const j of skeleton.joints) {
      const p = pose[j.id];
      if (p) disc(...at(p), 3, hex(sideColor[j.side]));
    }
  }
});

const out = resolve(opt('out') ?? `${root}/.cache/rig/${sprite}.png`);
await Bun.write(out, PNG.sync.write(img));
console.log(out);
