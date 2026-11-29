// Tile PNGs into one contact sheet (no labels; files are tiled in the order
// given, left to right, top to bottom).
//   bun concept-art/tools/contact.ts <out.png> <cols> <cell-width> <a.png> <b.png> ...
import { PNG } from 'pngjs';
import { canvas, save } from './lib';

const [target, colsArg, cellArg, ...files] = process.argv.slice(2);
if (!target || files.length === 0)
  throw new Error('usage: contact.ts <out.png> <cols> <cell-width> <files...>');
const cols = Number(colsArg),
  cw = Number(cellArg),
  gap = 8;
const imgs = await Promise.all(
  files.map(async (f) => PNG.sync.read(Buffer.from(await Bun.file(f).arrayBuffer()))),
);
const ch = Math.max(...imgs.map((i) => Math.round((cw * i.height) / i.width)));
const rows = Math.ceil(imgs.length / cols);
const dst = canvas(cols * (cw + gap) + gap, rows * (ch + gap) + gap, [24, 26, 30]);
imgs.forEach((src, n) => {
  const w = cw,
    h = Math.round((cw * src.height) / src.width);
  const ox = gap + (n % cols) * (cw + gap),
    oy = gap + Math.floor(n / cols) * (ch + gap) + Math.floor((ch - h) / 2);
  // Box-filter downscale: average the source pixels each output pixel covers.
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * src.width) / w),
        x1 = Math.max(x0 + 1, Math.floor(((x + 1) * src.width) / w));
      const y0 = Math.floor((y * src.height) / h),
        y1 = Math.max(y0 + 1, Math.floor(((y + 1) * src.height) / h));
      const sum = [0, 0, 0];
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * src.width + xx) * 4;
          for (let c = 0; c < 3; c++) sum[c]! += src.data[i + c]!;
        }
      const n2 = (x1 - x0) * (y1 - y0),
        di = ((oy + y) * dst.width + ox + x) * 4;
      for (let c = 0; c < 3; c++) dst.data[di + c] = Math.round(sum[c]! / n2);
    }
});
await save(dst, target);
console.log(target, `${dst.width}x${dst.height}`);
