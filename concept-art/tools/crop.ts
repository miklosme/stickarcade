// Cut a rectangle out of a PNG and enlarge it (nearest neighbour).
//   bun concept-art/tools/crop.ts <in.png> <out.png> <x> <y> <w> <h> [scale]
// Used once: the bean in the cast sheet is the reference for the bean's own
// renders, because the models keep its thin limbs only when shown that crop.
//   bun concept-art/tools/crop.ts concept-art/renders/02-cast/cast--hero-ring-head.png \
//     concept-art/inputs/ref-cast-bean.png 12 448 150 150 6
import { PNG } from 'pngjs';
import { blit, canvas, save } from './lib';

const [src, target, ...n] = process.argv.slice(2);
const [x, y, w, h, scale = 1] = n.map(Number);
if (!src || !target || x === undefined || y === undefined || !w || !h)
  throw new Error('usage: crop.ts <in.png> <out.png> <x> <y> <w> <h> [scale]');
const img = PNG.sync.read(Buffer.from(await Bun.file(src).arrayBuffer()));
const dst = canvas(w * scale, h * scale, [0, 0, 0]);
blit(dst, { page: 0, x, y, w, h }, 0, 0, scale, false, 1, img);
await save(dst, target);
console.log(target, `${dst.width}x${dst.height}`);
