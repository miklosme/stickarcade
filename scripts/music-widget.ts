// Build the music widget that an agent shows inline in a T3 Code thread: one self-contained HTML
// file that plays a track's rendered stems in sync, with a fader per stem.
//
//   bun scripts/music-widget.ts <track> [out.html]
//
// <track> is a file name in src/music/tracks/ without `.js`, e.g. `brazilian-phonk`. Default
// output: .cache/music/<track>.html. The page is src/music/widget.html with the track's code put in
// place of __TRACK__ and its stems (public/music/<track>/<stem>.ogg, from `bun run music:stems`)
// embedded as base64. It is a snapshot: build and render it again after the track changes.
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const name = process.argv[2]?.replace(/\.js$/, '');
const file = `${root}/src/music/tracks/${name}.js`;
if (!name || !existsSync(file)) {
  const tracks = readdirSync(`${root}/src/music/tracks`).map((f) => f.replace(/\.js$/, ''));
  console.error(`usage: bun scripts/music-widget.ts <track> [out.html]\ntracks: ${tracks.join(', ')}`);
  process.exit(1);
}
const out = resolve(process.argv[3] ?? `${root}/.cache/music/${name}.html`);
const code = await Bun.file(file).text();
const title = code.match(/title: '([^']+)'/)?.[1] ?? name;
const track = new Function(`${code}\nreturn track;`)();
const audio: Record<string, string> = {};
for (const { id } of track.stems) {
  const ogg = Bun.file(`${root}/public/music/${name}/${id}.ogg`);
  if (!(await ogg.exists())) {
    console.error(`missing ${ogg.name}: run \`bun run music:stems ${name}\` first`);
    process.exit(1);
  }
  audio[id] = Buffer.from(await ogg.arrayBuffer()).toString('base64');
}
const html = (await Bun.file(`${root}/src/music/widget.html`).text())
  .replace('__TITLE__', title)
  .replace('__TRACK__', () => code)
  .replace('__STEM_AUDIO__', () => JSON.stringify(audio));
await Bun.write(out, html);
console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB`);
