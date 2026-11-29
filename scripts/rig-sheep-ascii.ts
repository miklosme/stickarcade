// Print a sprite frame region as text, one character per pixel, for reading
// exact coordinates: '#' black, 'o' white, '+' black within 4 px of white
// (the fleece outline band), '.' transparent. Rows/columns are labelled.
//
//   bun scripts/rig-sheep-ascii.ts <sprite> <frame> <x,y,w,h>
import { PNG } from 'pngjs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const [sprite, frameArg, cropArg] = process.argv.slice(2) as [string, string, string];
const original = await Bun.file(`${root}/src/game/original.json`).json();
const meta = original.sprites[sprite];
const f = meta.frames[Number(frameArg)];
const pg = PNG.sync.read(
  Buffer.from(await Bun.file(`${root}/public/${original.pages[f.page]}`).arrayBuffer()),
);
const [cx, cy, cw, ch] = cropArg.split(',').map(Number) as [number, number, number, number];
const px = (x: number, y: number) => {
  if (x < 0 || y < 0 || x >= f.w || y >= f.h) return '.';
  const i = ((f.y + y) * pg.width + f.x + x) * 4;
  if (pg.data[i + 3]! < 128) return '.';
  return pg.data[i]! > 128 ? 'o' : '#';
};
const nearWhite = (x: number, y: number) => {
  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -4; dx <= 4; dx++) if (dx * dx + dy * dy <= 18 && px(x + dx, y + dy) === 'o') return true;
  return false;
};
let head = '    ';
for (let x = cx; x < cx + cw; x++) head += x % 10 === 0 ? String((x / 10) % 10) : x % 5 === 0 ? ':' : ' ';
console.log(head);
for (let y = cy; y < cy + ch; y++) {
  let s = String(y).padStart(3) + ' ';
  for (let x = cx; x < cx + cw; x++) {
    const c = px(x, y);
    s += c === '#' && nearWhite(x, y) ? '+' : c;
  }
  console.log(s);
}
