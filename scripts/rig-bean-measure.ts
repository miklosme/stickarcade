// Measure the bean sprites: print each frame as ASCII and its connected
// components (bbox, area, centroid), for placing rig points by hand.
//   bun scripts/rig-bean-measure.ts <sprite> [--frames a-b] [--ascii] [--crop x,y,w,h]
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
const pages = new Map<number, PNG>();
const page = async (p: number) => {
  if (!pages.has(p))
    pages.set(
      p,
      PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${original.pages[p]}`).arrayBuffer())),
    );
  return pages.get(p)!;
};

/** Opaque-pixel mask of one frame, in sprite pixels. */
export async function frameMask(f: number) {
  const fr = meta.frames[f];
  const img = await page(fr.page);
  const W = meta.width,
    H = meta.height;
  const m: boolean[][] = Array.from({ length: H }, () => Array(W).fill(false));
  for (let y = 0; y < fr.h; y++)
    for (let x = 0; x < fr.w; x++) {
      const i = ((fr.y + y) * img.width + fr.x + x) * 4;
      const sx = x + (fr.ox ?? 0),
        sy = y + (fr.oy ?? 0);
      if (img.data[i + 3]! > 127 && sy < H && sx < W) m[sy]![sx] = true;
    }
  return m;
}

const [f0, f1] = (opt('frames') ?? `0-${meta.frames.length - 1}`).split('-').map(Number) as number[];
const [cx, cy, cw, ch] = (opt('crop') ?? `0,0,${meta.width},${meta.height}`)
  .split(',')
  .map(Number) as number[];
for (let f = f0!; f <= (f1 ?? f0!); f++) {
  const m = await frameMask(f);
  console.log(`\n=== ${sprite} frame ${f}`);
  if (args.includes('--ascii')) {
    let hdr = '    ';
    for (let x = cx!; x < cx! + cw!; x++) hdr += x % 10 === 0 ? String((x / 10) % 10) : ' ';
    console.log(hdr);
    for (let y = cy!; y < cy! + ch!; y++) {
      let row = String(y).padStart(3) + ' ';
      for (let x = cx!; x < cx! + cw!; x++) row += m[y]![x] ? '#' : x % 10 === 0 ? ':' : '.';
      console.log(row);
    }
  }
  // connected components (8-neighbour)
  const seen = m.map((r) => r.map(() => false));
  const comps: { n: number; x0: number; x1: number; y0: number; y1: number; sx: number; sy: number }[] = [];
  for (let y = 0; y < m.length; y++)
    for (let x = 0; x < m[0]!.length; x++) {
      if (!m[y]![x] || seen[y]![x]) continue;
      const c = { n: 0, x0: x, x1: x, y0: y, y1: y, sx: 0, sy: 0 };
      const st = [[x, y]];
      seen[y]![x] = true;
      while (st.length) {
        const [px, py] = st.pop()!;
        c.n++;
        c.sx += px! + 0.5;
        c.sy += py! + 0.5;
        c.x0 = Math.min(c.x0, px!);
        c.x1 = Math.max(c.x1, px!);
        c.y0 = Math.min(c.y0, py!);
        c.y1 = Math.max(c.y1, py!);
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = px! + dx,
              ny = py! + dy;
            if (m[ny]?.[nx] && !seen[ny]![nx]) {
              seen[ny]![nx] = true;
              st.push([nx, ny]);
            }
          }
      }
      comps.push(c);
    }
  comps.sort((a, b) => b.n - a.n);
  for (const c of comps.filter((c) => c.n >= Number(opt('min') ?? 3)))
    console.log(
      `  comp n=${c.n} x ${c.x0}..${c.x1} y ${c.y0}..${c.y1} centroid (${(c.sx / c.n).toFixed(1)}, ${(c.sy / c.n).toFixed(1)})`,
    );
}
