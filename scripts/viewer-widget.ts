// Build the small model widget that an agent shows inline in a T3 Code thread: one self-contained
// HTML file with a Blender model's GLBs inlined and an orbit viewer.
//
//   bun scripts/viewer-widget.ts <model> [out.html]
//
// <model> is a folder under blender/ that holds GLBs: `skeleton`, `models/skeleton` or
// `blender/models/skeleton` (a bare name is looked up in blender/models/). Default output:
// .cache/viewer/<name>.html. The files follow the viewer's naming rule (src/viewer/catalog.ts):
// `body`, or the only file, is the base; every other part hangs on the base's socket_<part> node.
//
// The page is src/viewer/widget.html with the model filled in. It loads three.js from the jsDelivr
// CDN. It is a snapshot: build and render it again after a GLB changes.
import { readdirSync, existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';

const root = resolve(import.meta.dir, '..');
const arg = process.argv[2];
if (!arg) {
  console.error('usage: bun scripts/viewer-widget.ts <model> [out.html]');
  process.exit(1);
}
const rel = arg.replace(/^blender\//, '').replace(/\/$/, '');
const dir = [`${root}/blender/${rel}`, `${root}/blender/models/${rel}`].find(
  (d) => existsSync(d) && readdirSync(d).some((f) => f.endsWith('.glb')),
);
if (!dir) {
  console.error(`no GLBs in blender/${rel}/ or blender/models/${rel}/`);
  process.exit(1);
}
const leaf = basename(dir);
const out = resolve(process.argv[3] ?? `${root}/.cache/viewer/${leaf}.html`);

const files = readdirSync(dir).filter((f) => f.endsWith('.glb'));
const parts = files.map((f) => {
  const stem = f.replace(/\.glb$/, '');
  return { name: stem.startsWith(`${leaf}-`) ? stem.slice(leaf.length + 1) : stem, file: f };
});
const isBase = (p: { name: string }) => p.name === 'body';
parts.sort((a, b) => Number(isBase(b)) - Number(isBase(a)) || a.name.localeCompare(b.name));

const model = {
  parts: await Promise.all(
    parts.map(async (p) => ({
      name: p.name,
      glb: Buffer.from(await Bun.file(`${dir}/${p.file}`).bytes()).toString('base64'),
    })),
  ),
};
const title = leaf[0]!.toUpperCase() + leaf.slice(1);
const html = (await Bun.file(`${root}/src/viewer/widget.html`).text())
  .replace('__TITLE__', title)
  .replace('__MODEL__', () => JSON.stringify(model));
await Bun.write(out, html);
console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB  parts: ${parts.map((p) => p.name).join(', ')}`);
