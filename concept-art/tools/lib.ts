// Shared helpers for the concept-art tools: load the original atlases and
// composite sprite frames into flat PNGs.
import { PNG } from 'pngjs';
import { resolve } from 'node:path';

export const root = resolve(import.meta.dir, '../..');
export const out = resolve(root, 'concept-art');
export const original = await Bun.file(`${root}/src/game/original.json`).json();
export const pages: PNG[] = [];
for (const p of original.pages as string[])
  pages.push(PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${p}`).arrayBuffer())));

export type Region = { page: number; x: number; y: number; w: number; h: number };
export type RGB = [number, number, number];

export function canvas(w: number, h: number, bg?: RGB): PNG {
  const img = new PNG({ width: w, height: h });
  if (bg)
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = bg[0];
      img.data[i + 1] = bg[1];
      img.data[i + 2] = bg[2];
      img.data[i + 3] = 255;
    }
  return img;
}

// Alpha-blend a region of an atlas page onto dst at (dx,dy), nearest-neighbour
// scaled, optionally mirrored. Atlas alpha is straight (not premultiplied).
export function blit(
  dst: PNG,
  r: Region,
  dx: number,
  dy: number,
  scale = 1,
  flip = false,
  alpha = 1,
  src: PNG = pages[r.page]!,
) {
  const W = Math.round(r.w * scale),
    H = Math.round(r.h * scale);
  for (let y = 0; y < H; y++) {
    const ty = Math.floor(dy) + y;
    if (ty < 0 || ty >= dst.height) continue;
    const sy = r.y + Math.min(r.h - 1, Math.floor(y / scale));
    for (let x = 0; x < W; x++) {
      const tx = Math.floor(dx) + x;
      if (tx < 0 || tx >= dst.width) continue;
      let u = Math.min(r.w - 1, Math.floor(x / scale));
      if (flip) u = r.w - 1 - u;
      const si = (sy * src.width + r.x + u) * 4,
        di = (ty * dst.width + tx) * 4;
      const a = (src.data[si + 3]! / 255) * alpha;
      if (a <= 0) continue;
      const da = dst.data[di + 3]! / 255;
      const oa = a + da * (1 - a);
      for (let c = 0; c < 3; c++)
        dst.data[di + c] = Math.round((src.data[si + c]! * a + dst.data[di + c]! * da * (1 - a)) / oa);
      dst.data[di + 3] = Math.round(oa * 255);
    }
  }
}

export const sprite = (name: string) => {
  const s = original.sprites[name];
  if (!s) throw new Error(`unknown sprite ${name}`);
  return s as { width: number; height: number; originX: number; originY: number; frames: Region[] };
};

export async function save(img: PNG, path: string) {
  await Bun.write(path, PNG.sync.write(img));
}
