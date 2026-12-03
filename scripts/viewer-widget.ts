// Build the small warrior widget that an agent shows inline in a T3 Code thread: one
// self-contained HTML file with the three warrior GLBs inlined and an orbit viewer.
//
//   bun scripts/viewer-widget.ts [out.html]     default: .cache/viewer/widget.html
//
// The page is src/viewer/widget.html with the GLBs filled in. It loads three.js from the jsDelivr
// CDN. It is a snapshot: build and render it again after a GLB changes.
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const out = resolve(process.argv[2] ?? `${root}/.cache/viewer/widget.html`);

let html = await Bun.file(`${root}/src/viewer/widget.html`).text();
for (const part of ['body', 'sword', 'shield']) {
  const glb = await Bun.file(`${root}/blender/models/warrior/warrior-${part}.glb`).bytes();
  html = html.replace(`__${part.toUpperCase()}__`, () => Buffer.from(glb).toString('base64'));
}
await Bun.write(out, html);
console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB`);
