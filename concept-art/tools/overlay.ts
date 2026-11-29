// Check a render against its sprite reference: draw the reference's subject
// (every pixel that differs from the card backdrop) as a red tint over the
// render, both scaled to the same canvas.
//   bun concept-art/tools/overlay.ts <reference.png> <render.png> <out.png>
import { PNG } from 'pngjs';
import { save } from './lib';

const [refPath, renderPath, target] = process.argv.slice(2);
if (!refPath || !renderPath || !target)
  throw new Error('usage: overlay.ts <reference.png> <render.png> <out.png>');
const read = async (f: string) => PNG.sync.read(Buffer.from(await Bun.file(f).arrayBuffer()));
const ref = await read(refPath),
  img = await read(renderPath);
const bg = [ref.data[0]!, ref.data[1]!, ref.data[2]!];
for (let y = 0; y < img.height; y++)
  for (let x = 0; x < img.width; x++) {
    const rx = Math.min(ref.width - 1, Math.floor((x * ref.width) / img.width)),
      ry = Math.min(ref.height - 1, Math.floor((y * ref.height) / img.height));
    const ri = (ry * ref.width + rx) * 4,
      di = (y * img.width + x) * 4;
    const diff =
      Math.abs(ref.data[ri]! - bg[0]!) +
      Math.abs(ref.data[ri + 1]! - bg[1]!) +
      Math.abs(ref.data[ri + 2]! - bg[2]!);
    if (diff < 40) continue;
    img.data[di] = Math.round(img.data[di]! * 0.45 + 255 * 0.55);
    img.data[di + 1] = Math.round(img.data[di + 1]! * 0.45);
    img.data[di + 2] = Math.round(img.data[di + 2]! * 0.45 + 40 * 0.55);
  }
await save(img, target);
console.log(target);
