// Pixel access for the octopus sprites: loads each frame from the atlas and
// classifies pixels, for measuring rig points (see rig-octopus-measure.ts).
import { PNG } from 'pngjs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const original = await Bun.file(`${root}/src/game/original.json`).json();
const pages: PNG[] = [];
for (const p of original.pages as string[])
  pages.push(PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${p}`).arrayBuffer())));

/** 0 = empty, 1 = outline (dark), 2 = fill (blue), 3 = white (eye shine). */
export type Cls = 0 | 1 | 2 | 3;
export interface Frame {
  w: number;
  h: number;
  at(x: number, y: number): Cls;
  rgba(x: number, y: number): [number, number, number, number];
}

export function frames(sprite: string): Frame[] {
  const meta = original.sprites[sprite];
  return meta.frames.map((f: { page: number; x: number; y: number; w: number; h: number }) => {
    const page = pages[f.page]!;
    const rgba = (x: number, y: number): [number, number, number, number] => {
      if (x < 0 || y < 0 || x >= f.w || y >= f.h) return [0, 0, 0, 0];
      const i = ((f.y + y) * page.width + f.x + x) * 4;
      return [page.data[i]!, page.data[i + 1]!, page.data[i + 2]!, page.data[i + 3]!];
    };
    const at = (x: number, y: number): Cls => {
      const [r, g, b, a] = rgba(x, y);
      if (a < 128) return 0;
      if (r > 200 && g > 200 && b > 200) return 3;
      if (b > 100 && b > r + 40) return 2;
      return 1;
    };
    return { w: meta.width, h: meta.height, at, rgba };
  });
}
