// Build the music widget that an agent shows inline in a T3 Code thread: one self-contained HTML
// file that plays a song's rendered stems in sync, with a fader per stem.
//
//   bun scripts/music-widget.ts <song> [out.html]
//
// <song> is a file name in src/music/songs/ without `.js`, e.g. `brazilian-phonk`. Default
// output: .cache/music/<song>.html. The page is src/music/widget.html with the song's code put in
// place of __SONG__, its stems (public/music/<song>/<stem>.ogg, from `bun run music:stems`)
// embedded as base64, and the game's mixing code (src/music/levels.ts) in place of __LEVELS__. It
// is a snapshot: build and render it again after the song changes.
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const name = process.argv[2]?.replace(/\.js$/, '');
const file = `${root}/src/music/songs/${name}.js`;
if (!name || !existsSync(file)) {
  const songs = readdirSync(`${root}/src/music/songs`).map((f) => f.replace(/\.js$/, ''));
  console.error(`usage: bun scripts/music-widget.ts <song> [out.html]\nsongs: ${songs.join(', ')}`);
  process.exit(1);
}
const out = resolve(process.argv[3] ?? `${root}/.cache/music/${name}.html`);
const code = await Bun.file(file).text();
const title = code.match(/title: '([^']+)'/)?.[1] ?? name;
const song = new Function(`${code}\nreturn song;`)();
const audio: Record<string, string> = {};
for (const { id } of song.stems) {
  const ogg = Bun.file(`${root}/public/music/${name}/${id}.ogg`);
  if (!(await ogg.exists())) {
    console.error(`missing ${ogg.name}: run \`bun run music:stems ${name}\` first`);
    process.exit(1);
  }
  audio[id] = Buffer.from(await ogg.arrayBuffer()).toString('base64');
}
// The widget mixes with the game's own code, as plain JavaScript without its exports.
const levels = new Bun.Transpiler({ loader: 'ts' })
  .transformSync(await Bun.file(`${root}/src/music/levels.ts`).text())
  .replace(/^export /gm, '');
const html = (await Bun.file(`${root}/src/music/widget.html`).text())
  .replace('__TITLE__', title)
  .replace('__LEVELS__', () => levels)
  .replace('__SONG__', () => code)
  .replace('__STEM_AUDIO__', () => JSON.stringify(audio));
await Bun.write(out, html);
console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB`);
