import { expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { SongClock, songRate, stemLevels, type Song } from './levels';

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

test('immortal mutes the drums and guitars, and bonus speeds up the current arrangement', async () => {
  const song = await load('neon-chainsaw.js');
  const plain = stemLevels(song, 0.9);
  expect([plain['drums-bonus'], plain.halo]).toEqual([0, 0]);
  const immortal = stemLevels(song, 0.9, { immortal: true });
  expect([immortal.drums, immortal.guitars]).toEqual([0, 0]);
  expect(immortal.halo).toBeGreaterThan(0);
  expect(immortal.lead).toBe(plain.lead!);
  for (const i of [0, 0.3, 0.45, 0.62, 0.8, 1]) {
    const current = stemLevels(song, i);
    const bonus = stemLevels(song, i, { bonus: true });
    expect(bonus.drums).toBe(0);
    expect(bonus['drums-bonus']).toBe(1);
    expect(bonus.bass).toBe(1);
    expect(bonus.guitars).toBe(current.guitars!);
    expect(bonus.lead).toBe(current.lead!);
  }
  for (const immortal of [false, true]) {
    expect(songRate(song, { immortal })).toBe(1);
    expect(songRate(song, { bonus: true, immortal })).toBeCloseTo(2 ** (2 / 12), 6);
  }
  // both at once: the muted drums stay silent, whichever drums they are
  const both = stemLevels(song, 0.3, { bonus: true, immortal: true });
  expect([both.drums, both['drums-bonus'], both.guitars]).toEqual([0, 0, 0]);
});

test('the song clock keeps the position through a change of rate', () => {
  const clock = new SongClock();
  clock.start(10);
  expect(clock.position(9)).toBeLessThan(0);
  expect(clock.position(14)).toBe(4);
  clock.setRate(2, 14, []);
  expect(clock.position(14)).toBe(4);
  expect(clock.position(15)).toBe(6);
  clock.setRate(1, 15, []);
  expect(clock.position(15)).toBe(6);
  expect(clock.position(16)).toBe(7);
});

test('Bonus before playback keeps the first downbeat at the scheduled start', () => {
  const clock = new SongClock();
  clock.start(10);
  clock.setRate(1.5, 9.95, []);
  expect(clock.position(10)).toBe(0);
  expect(clock.position(11)).toBe(1.5);
});
