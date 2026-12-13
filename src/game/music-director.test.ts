import { expect, test } from 'bun:test';
import { Game, type EnemyKind } from './engine';
import {
  BEAN_KILLS,
  HEAT_RANGE,
  LATE_INTENSITY,
  LATE_KILLS,
  MILESTONES,
  MusicDirector,
} from './music-director';
import { Scoreboard } from './scores';

const FRAME = 1 / 60;
function playing() {
  const game = new Game(853, new Scoreboard(), () => 0.5);
  game.start();
  game.tutorial = null;
  game.canSpawn = true;
  return game;
}
/**
 * The player kills an enemy of this kind with a punch (the Skeleton: a punch lands 60 px in front,
 * up high) or a kick (the others: 42 px in front, down low).
 */
function punch(game: Game, kind: EnemyKind) {
  const e = game.spawnEnemy(kind, game.player.x + (kind === 'warrior' ? 60 : 42));
  if (kind === 'oct') e.mask = 's_oct_stand'; // out of the ground (it can't be hit while it rises)
  game.hit(kind === 'warrior' ? 'punch' : 'kick');
  expect(e.alive).toBe(false);
  game.combo = 1; // the kill started a combo: these tests read the milestone without its heat
}
/** The player kills enough Beans, one at a time, for the Bean milestone. */
function beans(game: Game) {
  for (let i = 0; i < BEAN_KILLS; i++) punch(game, 'bean');
}
/** Run the director for some seconds; the music's bar line passes every `barSeconds`. */
function run(director: MusicDirector, game: Game, seconds: number, barSeconds = 1) {
  let mix = director.update(game, 0, 0);
  for (let t = 0; t < seconds; t += FRAME) mix = director.update(game, FRAME, Math.floor(t / barSeconds));
  return mix;
}

test('the menu and the movement tutorial stay at intensity 0', () => {
  const game = new Game(853, new Scoreboard(), () => 0.5);
  const director = new MusicDirector(game);
  expect(run(director, game, 5).intensity).toBe(0);
  game.start(); // the tutorial: nothing spawns until the player has moved
  expect(game.canSpawn).toBe(false);
  expect(run(director, game, 5).intensity).toBe(0);
});

test('the first punch or kick kill of each kind raises the intensity, and it never falls during a run', () => {
  const game = playing();
  const director = new MusicDirector(game);
  expect(run(director, game, 5).intensity).toBe(0); // enemies on the field, none killed yet
  beans(game);
  expect(run(director, game, 5).intensity).toBeCloseTo(MILESTONES.bean);
  punch(game, 'sheep');
  expect(run(director, game, 5).intensity).toBeCloseTo(MILESTONES.sheep);
  punch(game, 'warrior');
  expect(run(director, game, 5).intensity).toBeCloseTo(MILESTONES.warrior);
  punch(game, 'oct'); // a lower milestone after a higher one changes nothing
  expect(run(director, game, 5).intensity).toBeCloseTo(MILESTONES.warrior);
  game.killed = LATE_KILLS;
  expect(run(director, game, 5).intensity).toBeCloseTo(LATE_INTENSITY);
  game.killed = 0;
  expect(run(director, game, 5).intensity).toBeCloseTo(LATE_INTENSITY);
});

test('a kill by a sheepball, crate or saw wheel is no milestone', () => {
  const game = playing();
  const director = new MusicDirector(game);
  beans(game);
  // those kill in the collision step, through Game.kill, not in the player's hit
  for (const kind of ['sheep', 'oct', 'warrior'] as const) game.kill(game.spawnEnemy(kind, 1500));
  game.combo = 1;
  // Up to one bar of waiting, then five seconds of progression.
  expect(run(director, game, 6).intensity).toBeCloseTo(MILESTONES.bean);
  // a kick that only sends a crate rolling kills nothing either
  const box = game.create('box', game.player.x + 42, 380, 's_box1');
  game.hit('kick');
  expect(box.kicked).toBe(true);
  expect([...director.meleeKills]).toEqual(['bean']);
});

test('the first step waits for the third Bean', () => {
  const game = playing();
  const director = new MusicDirector(game);
  for (let i = 1; i < BEAN_KILLS; i++) {
    punch(game, 'bean');
    expect(run(director, game, 5).intensity).toBe(0);
  }
  punch(game, 'bean');
  expect(run(director, game, 5).intensity).toBeCloseTo(MILESTONES.bean);
});

test('the first combo kill takes the first step before the third Bean', () => {
  const game = playing();
  const director = new MusicDirector(game);
  const first = game.spawnEnemy('bean', game.player.x + 42);
  game.hit('kick');
  expect(first.alive).toBe(false);
  expect(game.combo).toBe(2); // a kill at x1 is no combo kill
  run(director, game, 0.2);
  expect(director.base).toBe(0); // only the heat of the running combo
  const second = game.spawnEnemy('bean', game.player.x + 42);
  game.hit('kick'); // the combo is still running: this kill is at x2
  expect(second.alive).toBe(false);
  game.combo = 1;
  // Up to one bar of waiting, then five seconds of progression.
  expect(run(director, game, 6).intensity).toBeCloseTo(MILESTONES.bean);
});

test('the Bean count starts over at the menu', () => {
  const game = playing();
  const director = new MusicDirector(game);
  for (let i = 1; i < BEAN_KILLS; i++) punch(game, 'bean');
  game.reset();
  director.update(game, FRAME, 0);
  game.start();
  game.tutorial = null;
  game.canSpawn = true;
  punch(game, 'bean');
  expect(run(director, game, 5).intensity).toBe(0);
});

test('a milestone rise waits for the next bar line', () => {
  const game = playing();
  const director = new MusicDirector(game);
  director.update(game, FRAME, 3);
  beans(game);
  director.update(game, FRAME, 3);
  director.update(game, FRAME, 3);
  expect(director.intensity).toBe(0);
  director.update(game, FRAME, 4);
  expect(director.intensity).toBeGreaterThan(0);
});

test('a combo streak adds heat on top of the milestone, and it cools down', () => {
  const game = playing();
  const director = new MusicDirector(game);
  beans(game);
  run(director, game, 5);
  game.combo = 5;
  const hot = run(director, game, 6).intensity;
  expect(hot).toBeGreaterThan(MILESTONES.bean + HEAT_RANGE * 0.9);
  expect(hot).toBeLessThanOrEqual(MILESTONES.bean + HEAT_RANGE);
  game.combo = 1;
  expect(run(director, game, 30).intensity).toBeCloseTo(MILESTONES.bean, 2);
});

test('the high scores play the milestone reached, without the heat, and the menu falls back to 0', () => {
  const game = playing();
  const director = new MusicDirector(game);
  punch(game, 'oct');
  game.combo = 5;
  run(director, game, 6);
  game.mode = 'dying';
  game.deathTicks = 120;
  expect(run(director, game, 1).muffle).toBe(1);
  game.mode = 'scores';
  const scores = run(director, game, 5);
  expect(scores.intensity).toBeCloseTo(MILESTONES.oct);
  expect(scores.muffle).toBe(0);
  game.backFromScores();
  expect(game.mode as string).toBe('menu');
  expect(run(director, game, 5).intensity).toBe(0);
});

test('the heat of one run does not reach the tutorial of the next', () => {
  const game = playing();
  const director = new MusicDirector(game);
  game.combo = 5;
  run(director, game, 6);
  game.reset(); // left through the pause menu: no death, no high scores
  director.update(game, FRAME, 0);
  game.start();
  expect(run(director, game, 5).intensity).toBe(0);
});

test('the power-ups and the pause reach the mix', () => {
  const game = playing();
  const director = new MusicDirector(game);
  expect(run(director, game, 1)).toMatchObject({ bonus: false, immortal: false, muffle: 0 });
  game.bonus = 300;
  game.shield = 300;
  expect(run(director, game, 1)).toMatchObject({ bonus: true, immortal: true });
  game.paused = true;
  expect(run(director, game, 1).muffle).toBeGreaterThan(0);
  game.paused = false;
  game.mode = 'dying';
  expect(run(director, game, 1)).toMatchObject({ bonus: false, immortal: false });
});

test('milestones rise over five seconds and a new milestone starts at the current intensity', () => {
  const game = playing();
  const director = new MusicDirector(game);
  beans(game);
  for (let i = 0; i < 10; i++) director.update(game, 0.25, 1);
  expect(director.intensity).toBeCloseTo(0.15);
  punch(game, 'sheep');
  expect(director.update(game, 0, 2).intensity).toBeCloseTo(0.15);
  for (let i = 0; i < 10; i++) director.update(game, 0.25, 2);
  expect(director.intensity).toBeCloseTo(0.3);
  for (let i = 0; i < 10; i++) director.update(game, 0.25, 3);
  expect(director.intensity).toBeCloseTo(0.45);
});
