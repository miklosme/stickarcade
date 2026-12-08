import { expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { RATE_GLIDE, SongClock, songRate, stemLevels, type Song } from './levels';

const dir = `${import.meta.dir}/songs`;
const load = async (file: string) => new Function(`${await Bun.file(`${dir}/${file}`).text()}\nreturn song;`)() as Song;

test('every song gives each stem a level between 0 and 1 at every intensity and state', async () => {
  for (const file of readdirSync(dir)) {
    const song = await load(file);
    for (const stem of song.stems)
      if (stem.replaces) expect(song.stems.some((s) => s.id === stem.replaces && !s.state)).toBe(true);
    for (let i = 0; i <= 1.0001; i += 0.05)
      for (const bonus of [false, true])
        for (const immortal of [false, true]) {
          const levels = stemLevels(song, i, { bonus, immortal });
          expect(Object.keys(levels).sort()).toEqual(song.stems.map((s) => s.id).sort());
          for (const level of Object.values(levels)) {
            expect(level).toBeGreaterThanOrEqual(0);
            expect(level).toBeLessThanOrEqual(1);
          }
        }
  }
});

test('a variant plays in place of its stem and an overlay comes on top', async () => {
  const song = await load('neon-chainsaw.js');
  const plain = stemLevels(song, 0.9);
  expect(plain['drums-bonus']).toBe(0);
  expect(plain.halo).toBe(0);
  const bonus = stemLevels(song, 0.9, { bonus: true });
  expect(bonus.drums).toBe(0);
  expect(bonus['drums-bonus']).toBe(plain.drums!);
  const immortal = stemLevels(song, 0.9, { immortal: true });
  expect(immortal.halo).toBeGreaterThan(0);
  expect(immortal.synths).toBe(plain.synths!);
});

test('immortal mutes the drums and guitars, and bonus plays the full mix faster', async () => {
  const song = await load('neon-chainsaw.js');
  const immortal = stemLevels(song, 0.9, { immortal: true });
  expect([immortal.drums, immortal.guitars]).toEqual([0, 0]);
  expect(immortal.lead).toBeGreaterThan(0);
  // at a low intensity the bonus still brings every stem in
  const full = stemLevels(song, 1);
  const bonus = stemLevels(song, 0.3, { bonus: true });
  expect(bonus.guitars).toBe(full.guitars!);
  expect(bonus.lead).toBe(full.lead!);
  expect(bonus['drums-bonus']).toBe(full.drums!);
  expect(songRate(song)).toBe(1);
  expect(songRate(song, { bonus: true })).toBeCloseTo(2 ** (1 / 12));
  // both at once: the muted drums stay silent, whichever drums they are
  const both = stemLevels(song, 0.3, { bonus: true, immortal: true });
  expect([both.drums, both['drums-bonus'], both.guitars]).toEqual([0, 0, 0]);
});

test('the song clock keeps the position through a change of rate', () => {
  const clock = new SongClock();
  clock.start(10);
  expect(clock.position(9)).toBeLessThan(0);
  expect(clock.position(14)).toBe(4);
  clock.setRate(2, 14);
  const afterGlide = 4 + RATE_GLIDE * 1.5;
  expect(clock.position(14 + RATE_GLIDE)).toBeCloseTo(afterGlide);
  expect(clock.position(14 + RATE_GLIDE + 1)).toBeCloseTo(afterGlide + 2);
});
