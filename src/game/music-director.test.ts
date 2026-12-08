import { expect, test } from 'bun:test';
import { Game } from './engine';
import { HEAT_RANGE, LATE_INTENSITY, LATE_KILLS, MILESTONES, MusicDirector } from './music-director';
import { Scoreboard } from './scores';

const FRAME = 1 / 60;
function playing() {
  const game = new Game(853, new Scoreboard(), () => 0.5);
  game.start();
  game.tutorial = null;
  game.canSpawn = true;
  return game;
}
/** Run the director for some seconds; the music's bar line passes every `barSeconds`. */
function run(director: MusicDirector, game: Game, seconds: number, barSeconds = 1) {
  let mix = director.update(game, 0, 0);
  for (let t = 0; t < seconds; t += FRAME) mix = director.update(game, FRAME, Math.floor(t / barSeconds));
  return mix;
}

test('the menu and the movement tutorial stay at intensity 0', () => {
  const director = new MusicDirector();
  const game = new Game(853, new Scoreboard(), () => 0.5);
  expect(run(director, game, 5).intensity).toBe(0);
  game.start(true); // the tutorial: nothing spawns until the player has moved
  expect(game.canSpawn).toBe(false);
  expect(run(director, game, 5).intensity).toBe(0);
});

test('each milestone raises the intensity and it never falls during a run', () => {
  const director = new MusicDirector();
  const game = playing();
  expect(run(director, game, 5).intensity).toBeCloseTo(MILESTONES.spawning);
  const sheep = game.spawnEnemy('sheep');
  expect(run(director, game, 5).intensity).toBeCloseTo(MILESTONES.sheep);
  sheep.alive = false;
  expect(run(director, game, 5).intensity).toBeCloseTo(MILESTONES.sheep);
  game.spawnEnemy('warrior');
  expect(run(director, game, 5).intensity).toBeCloseTo(MILESTONES.warrior);
  game.killed = LATE_KILLS;
  expect(run(director, game, 5).intensity).toBeCloseTo(LATE_INTENSITY);
});

test('a milestone rise waits for the next bar line', () => {
  const director = new MusicDirector();
  const game = playing();
  game.canSpawn = false;
  director.update(game, FRAME, 3);
  game.canSpawn = true;
  director.update(game, FRAME, 3);
  director.update(game, FRAME, 3);
  expect(director.intensity).toBe(0);
  director.update(game, FRAME, 4);
  expect(director.intensity).toBeGreaterThan(0);
});

test('a combo streak adds heat on top of the milestone, and it cools down', () => {
  const director = new MusicDirector();
  const game = playing();
  run(director, game, 5);
  game.combo = 5;
  const hot = run(director, game, 6).intensity;
  expect(hot).toBeGreaterThan(MILESTONES.spawning + HEAT_RANGE * 0.9);
  expect(hot).toBeLessThanOrEqual(MILESTONES.spawning + HEAT_RANGE);
  game.combo = 1;
  expect(run(director, game, 30).intensity).toBeCloseTo(MILESTONES.spawning, 2);
});

test('the high scores play the milestone reached, without the heat, and the menu falls back to 0', () => {
  const director = new MusicDirector();
  const game = playing();
  game.spawnEnemy('oct');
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
  const director = new MusicDirector();
  const game = playing();
  game.combo = 5;
  run(director, game, 6);
  game.reset(); // left through the pause menu: no death, no high scores
  director.update(game, FRAME, 0);
  game.start(true);
  expect(run(director, game, 5).intensity).toBe(0);
});

test('the power-ups and the pause reach the mix', () => {
  const director = new MusicDirector();
  const game = playing();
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
