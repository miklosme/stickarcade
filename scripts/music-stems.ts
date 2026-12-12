// Encode a song's rendered stems for the game and the music widget.
//
//   bun scripts/music-stems.ts <song>
//
// Reads the WAVs that reaper/scripts/render-stems.lua wrote to .cache/music/<song>/ (one per stem
// listed in src/music/songs/<song>.js) and writes two formats per stem:
//   - <stem>.m4a  AAC-LC in MP4/M4A (~96 kbps stereo, ~64 kbps mono, +faststart, with edit-list
//                 priming metadata for sample-accurate looping on Safari/iOS, Chrome, Edge, Firefox)
//   - <stem>.ogg  Ogg Vorbis fallback (-q:a 3) for non-AAC builds (e.g. open-source Linux Chromium)
//
// Stems marked `mono: true` in the song file are summed with exact unity-gain mid downmix
// (`0.5*L + 0.5*R`) and encoded as 1 channel. The active game song (src/game/music-song.ts) writes
// to public/music/<song>/; preview-only songs write to reaper/music/<song>/stems/ so they stay out
// of the deployed build. Prints sizes and verifies channels, codec, and exact loop timing.
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { $ } from 'bun';
import { songName } from '../src/game/music-song';
import type { Song } from '../src/music/levels';

const root = resolve(import.meta.dir, '..');
const name = process.argv[2]?.replace(/\.js$/, '');
const file = `${root}/src/music/songs/${name}.js`;
if (!name || !existsSync(file)) {
  const songs = readdirSync(`${root}/src/music/songs`).map((f) => f.replace(/\.js$/, ''));
  console.error(`usage: bun scripts/music-stems.ts <song>\nsongs: ${songs.join(', ')}`);
  process.exit(1);
}

const song = new Function(`${await Bun.file(file).text()}\nreturn song;`)() as Song;
const deployed = name === songName;
const loopSeconds = (song.bars * 4 * 60) / song.bpm;
const src = `${root}/.cache/music/${name}`;
const out = deployed ? `${root}/public/music/${name}` : `${root}/reaper/music/${name}/stems`;
mkdirSync(out, { recursive: true });

// Keep every stem on the same grid in either format. An off-length loop drifts out of sync.
async function check(path: string, channels: number) {
  const {
    streams: [stream],
  } =
    await $`ffprobe -v error -select_streams a:0 -show_entries stream=codec_name,channels,sample_rate,start_time,duration -of json ${path}`.json();
  const duration = Number(stream.duration);
  const codec = path.endsWith('.m4a') ? 'aac' : 'vorbis';
  if (
    stream.codec_name !== codec ||
    stream.channels !== channels ||
    Number(stream.sample_rate) !== 48000 ||
    Number(stream.start_time) !== 0 ||
    !Number.isFinite(duration) ||
    Math.abs(duration - loopSeconds) > 0.001
  )
    throw new Error(
      `${path}: expected ${channels}ch ${codec}, 48 kHz, ${loopSeconds}s from zero. Got ${JSON.stringify(stream)}`,
    );
  const size = Bun.file(path).size / 1024;
  console.log(`${path}  ${size.toFixed(1)} KB  ${channels}ch  ${duration.toFixed(3)} s`);
  return size;
}

let m4aTotal = 0;
let oggTotal = 0;
for (const { id, mono } of song.stems) {
  const wav = `${src}/${id}.wav`;
  if (!existsSync(wav))
    throw new Error(`missing ${wav}: render the project first (reaper/scripts/render-stems.lua)`);
  const channels = mono ? 1 : 2;
  // Average at unity gain so centred sounds keep their level.
  const channelArgs = mono ? ['-af', 'pan=mono|c0=0.5*c0+0.5*c1', '-ac', '1'] : ['-ac', '2'];
  const aacBitrate = mono ? '64k' : '96k';

  const m4a = `${out}/${id}.m4a`;
  const ogg = `${out}/${id}.ogg`;
  await $`ffmpeg -loglevel error -y -i ${wav} ${channelArgs} -ar 48000 -c:a aac -profile:a aac_low -b:a ${aacBitrate} -movflags +faststart -map_metadata -1 ${m4a}`;
  await $`ffmpeg -loglevel error -y -i ${wav} ${channelArgs} -ar 48000 -fflags +bitexact -c:a libvorbis -q:a 3 -map_metadata -1 ${ogg}`;

  m4aTotal += await check(m4a, channels);
  oggTotal += await check(ogg, channels);
}
console.log(`Total: m4a ${m4aTotal.toFixed(1)} KB, ogg ${oggTotal.toFixed(1)} KB`);
