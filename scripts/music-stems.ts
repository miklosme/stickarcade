// Encode a song's rendered stems for the game and the music widget.
//
//   bun scripts/music-stems.ts <song>
//
// Reads the WAVs that reaper/scripts/render-stems.lua wrote to .cache/music/<song>/ (one per stem
// listed in src/music/songs/<song>.js) and writes public/music/<song>/<stem>.ogg (Ogg Vorbis,
// quality 5, through ffmpeg). Prints each file's size and checks that every stem is one loop long.
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { $ } from 'bun';

const root = resolve(import.meta.dir, '..');
const name = process.argv[2]?.replace(/\.js$/, '');
const file = `${root}/src/music/songs/${name}.js`;
if (!name || !existsSync(file)) {
  const songs = readdirSync(`${root}/src/music/songs`).map((f) => f.replace(/\.js$/, ''));
  console.error(`usage: bun scripts/music-stems.ts <song>\nsongs: ${songs.join(', ')}`);
  process.exit(1);
}
const song = new Function(`${await Bun.file(file).text()}\nreturn song;`)();
const loopSeconds = (song.bars * 4 * 60) / song.bpm;
const src = `${root}/.cache/music/${name}`;
const out = `${root}/public/music/${name}`;
mkdirSync(out, { recursive: true });

let failed = false;
for (const { id } of song.stems) {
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
