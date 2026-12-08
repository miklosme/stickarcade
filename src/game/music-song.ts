// The song the game plays. A song file runs in its own scope and ends by defining `const song`
// (MUSIC.md), so it is loaded as text, the way scripts/music-widget.ts loads it.
import code from '../music/songs/neon-chainsaw.js?raw';
import type { Song } from '../music/levels';

export const songName = 'neon-chainsaw';
export const song = new Function(`${code}\nreturn song;`)() as Song;
