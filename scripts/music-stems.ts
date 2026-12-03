// Encode a track's rendered stems for the game and the music widget.
//
//   bun scripts/music-stems.ts <track>
//
// Reads the WAVs that reaper/scripts/render-stems.lua wrote to .cache/music/<track>/ (one per stem
// listed in src/music/tracks/<track>.js) and writes public/music/<track>/<stem>.ogg (Ogg Vorbis,
// quality 5, through ffmpeg). Prints each file's size and checks that every stem is one loop long.
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { $ } from 'bun';

const root = resolve(import.meta.dir, '..');
const name = process.argv[2]?.replace(/\.js$/, '');
const file = `${root}/src/music/tracks/${name}.js`;
if (!name || !existsSync(file)) {
  const tracks = readdirSync(`${root}/src/music/tracks`).map((f) => f.replace(/\.js$/, ''));
  console.error(`usage: bun scripts/music-stems.ts <track>\ntracks: ${tracks.join(', ')}`);
  process.exit(1);
}
const track = new Function(`${await Bun.file(file).text()}\nreturn track;`)();
const loopSeconds = (track.bars * 4 * 60) / track.bpm;
const src = `${root}/.cache/music/${name}`;
const out = `${root}/public/music/${name}`;
mkdirSync(out, { recursive: true });

let failed = false;
for (const { id } of track.stems) {
  const wav = `${src}/${id}.wav`;
  if (!existsSync(wav)) {
    console.error(`missing ${wav}: render the project first (reaper/scripts/render-stems.lua)`);
    failed = true;
    continue;
  }
  const ogg = `${out}/${id}.ogg`;
  await $`ffmpeg -loglevel error -y -i ${wav} -c:a libvorbis -q:a 5 ${ogg}`;
  const seconds = Number((await $`ffprobe -v error -show_entries format=duration -of csv=p=0 ${ogg}`.text()).trim());
  const off = Math.abs(seconds - loopSeconds) * 1000;
  console.log(`${ogg}  ${(Bun.file(ogg).size / 1024).toFixed(0)} KB  ${seconds.toFixed(3)} s${off > 1 ? `  (loop is ${loopSeconds.toFixed(3)} s!)` : ''}`);
  if (off > 1) failed = true;
}
if (failed) process.exit(1);
