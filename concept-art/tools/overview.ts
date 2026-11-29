// One montage of frame 0 of every sprite (scaled to fit a cell), for a quick look.
import { blit, canvas, original, out, save, sprite } from './lib';
const names = Object.keys(original.sprites);
const cell = 200,
  cols = 10;
const img = canvas(cols * cell, Math.ceil(names.length / cols) * cell, [120, 135, 150]);
names.forEach((n, i) => {
  const s = sprite(n);
  const k = Math.min(1, (cell - 8) / Math.max(s.width, s.height));
  blit(img, s.frames[0]!, (i % cols) * cell + 4, Math.floor(i / cols) * cell + 4, k);
});
await save(img, `${out}/sprites/_overview.png`);
console.log(names.map((n, i) => `${i}:${n}`).join(' '));
