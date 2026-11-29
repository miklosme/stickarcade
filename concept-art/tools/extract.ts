// Dump every sprite as a contact sheet of all its frames, plus the
// background layers, into concept-art/sprites/. For looking at the original
// art; the model inputs are built by cards.ts and scene.ts.
//   bun concept-art/tools/extract.ts
import { blit, canvas, original, out, save, sprite } from './lib';

for (const name of Object.keys(original.sprites)) {
  const s = sprite(name);
  const n = s.frames.length;
  const cols = Math.min(n, Math.max(1, Math.floor(1600 / s.width)));
  const rows = Math.ceil(n / cols);
  const img = canvas(cols * s.width, rows * s.height, [150, 160, 170]);
  s.frames.forEach((f, i) => blit(img, f, (i % cols) * s.width, Math.floor(i / cols) * s.height));
  await save(img, `${out}/sprites/${name}.png`);
}
for (const [name, r] of Object.entries(original.backgrounds) as [string, any][]) {
  const img = canvas(r.w, r.h, [150, 160, 170]);
  blit(img, r, 0, 0);
  await save(img, `${out}/sprites/${name}.png`);
}
console.log('done');
