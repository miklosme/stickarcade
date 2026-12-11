import { expect, test } from 'bun:test';
import { HZ } from './assets';
import { Game } from './engine';
import { RunTracker } from './run-events';
import { Scoreboard } from './scores';

const setup = () => {
  const game = new Game(640, new Scoreboard());
  return { game, runs: new RunTracker() };
};

test('a run is reported once when it starts, and once when the player dies', () => {
  const { game, runs } = setup();
  for (let i = 0; i < 10; i++) game.advance(1 / HZ);
  expect(runs.update(game)).toBeNull();
  game.start(true);
  expect(runs.update(game)).toEqual({
    name: 'game_started',
    props: { tutorial: true, best_score: game.board.entries[0]!.score },
  });
  expect(runs.update(game)).toBeNull();
  for (let i = 0; i < HZ * 3; i++) game.advance(1 / HZ);
  game.score = 250;
  game.die();
  // A hit landing in the same frame adds to the score, not to the one die() saved.
  game.score = 300;
  const over = runs.update(game);
  expect(over?.name).toBe('game_over');
  expect(over?.props).toMatchObject({ score: 250, seconds: 3, tutorial: true });
  expect(runs.update(game)).toBeNull();
  // Back to the menu from the score screen: the run already ended.
  game.reset();
  expect(runs.update(game)).toBeNull();
});

test('leaving a run reports its last score, not the reset one', () => {
  const { game, runs } = setup();
  game.start(true);
  runs.update(game);
  game.score = 120;
  game.killed = 3;
  runs.update(game);
  game.reset();
  expect(runs.update(game)).toEqual({
    name: 'game_left',
    props: { score: 120, kills: 3, seconds: 0, tutorial: true },
  });
});

test('a name given to a score is reported once, with the numbers of its game_over', () => {
  const { game, runs } = setup();
  game.start(true);
  runs.update(game);
  for (let i = 0; i < HZ * 2; i++) game.advance(1 / HZ);
  game.score = 700;
  game.killed = 5;
  game.die();
  // a kill during the death animation does not change the submitted score
  game.score = 900;
  runs.update(game);
  expect(runs.submitted('Ada')).toEqual({
    name: 'score_submitted',
    props: { name: 'Ada', score: 700, kills: 5, seconds: 2, tutorial: true },
  });
  expect(runs.submitted('Ada')).toBeNull();
});

test('no name is reported for a run without a score, or before any run ended', () => {
  const { game, runs } = setup();
  expect(runs.submitted('Ada')).toBeNull();
  game.start(true);
  runs.update(game);
  game.die();
  runs.update(game);
  expect(runs.submitted('Ada')).toBeNull();
});
