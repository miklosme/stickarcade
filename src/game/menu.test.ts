import { describe, expect, test } from 'bun:test';
import { Game } from './engine';
import {
  applyMenuEffects,
  deriveMenuState,
  isPromptState,
  shouldAdvanceSimulation,
  snapshotEngine,
  transition,
  type EngineSnapshot,
  type MenuEvent,
  type MenuState,
} from './menu';
import { Scoreboard } from './scores';

const snap = (overrides: Partial<EngineSnapshot> = {}): EngineSnapshot => ({
  mode: 'menu',
  started: false,
  paused: false,
  needsName: false,
  canPause: false,
  ...overrides,
});

describe('menu state machine (src/game/menu.ts)', () => {
  test('menu transitions to playing or scores and ignores unrelated events', () => {
    expect(transition('menu', { type: 'PLAY' })).toEqual({
      state: 'playing',
      effects: [{ type: 'start', tutorial: false }],
    });
    expect(transition('menu', { type: 'PLAY', tutorial: true })).toEqual({
      state: 'playing',
      effects: [{ type: 'start', tutorial: true }],
    });
    expect(transition('menu', { type: 'OPEN_SCORES' })).toEqual({
      state: 'scores',
      effects: [{ type: 'showScores' }],
    });

    for (const event of [
      { type: 'PAUSE', canPause: true },
      { type: 'RESUME' },
      { type: 'REQUEST_LEAVE' },
      { type: 'CONFIRM_LEAVE' },
      { type: 'CANCEL_LEAVE' },
      { type: 'SUBMIT_NAME', name: 'Ada' },
      { type: 'CANCEL_NAME' },
      { type: 'BACK_TO_MENU' },
      { type: 'ESCAPE', canPause: true },
      { type: 'BLUR', canPause: true },
    ] satisfies MenuEvent[]) {
      expect(transition('menu', event)).toEqual({ state: 'menu', effects: [] });
    }
  });

  test('playing pauses only when canPause is true', () => {
    expect(transition('playing', { type: 'PAUSE', canPause: false })).toEqual({
      state: 'playing',
      effects: [],
    });
    expect(transition('playing', { type: 'ESCAPE', canPause: false })).toEqual({
      state: 'playing',
      effects: [],
    });
    expect(transition('playing', { type: 'BLUR', canPause: false })).toEqual({
      state: 'playing',
      effects: [],
    });

    expect(transition('playing', { type: 'PAUSE', canPause: true })).toEqual({
      state: 'paused',
      effects: [{ type: 'pause' }],
    });
    expect(transition('playing', { type: 'ESCAPE', canPause: true })).toEqual({
      state: 'paused',
      effects: [{ type: 'pause' }],
    });
    expect(transition('playing', { type: 'BLUR', canPause: true })).toEqual({
      state: 'paused',
      effects: [{ type: 'pause' }],
    });
  });

  test('paused resumes on RESUME/ESCAPE and opens leave-confirm on REQUEST_LEAVE', () => {
    expect(transition('paused', { type: 'RESUME' })).toEqual({
      state: 'playing',
      effects: [{ type: 'resume' }],
    });
    expect(transition('paused', { type: 'ESCAPE' })).toEqual({
      state: 'playing',
      effects: [{ type: 'resume' }],
    });
    expect(transition('paused', { type: 'REQUEST_LEAVE' })).toEqual({
      state: 'leave-confirm',
      effects: [],
    });
    expect(transition('paused', { type: 'PLAY' })).toEqual({
      state: 'paused',
      effects: [],
    });
  });

  test('leave-confirm confirms to menu with reset, cancels back to paused, and survives pause SYNC', () => {
    expect(transition('leave-confirm', { type: 'CONFIRM_LEAVE' })).toEqual({
      state: 'menu',
      effects: [{ type: 'reset' }],
    });
    expect(transition('leave-confirm', { type: 'CANCEL_LEAVE' })).toEqual({
      state: 'paused',
      effects: [],
    });
    expect(transition('leave-confirm', { type: 'ESCAPE' })).toEqual({
      state: 'paused',
      effects: [],
    });
    // Window blur or frame sync while still paused must keep the prompt open.
    expect(
      transition('leave-confirm', {
        type: 'SYNC',
        snapshot: snap({ mode: 'playing', started: true, paused: true, canPause: true }),
      }),
    ).toEqual({ state: 'leave-confirm', effects: [] });
    expect(transition('leave-confirm', { type: 'BLUR', canPause: true })).toEqual({
      state: 'leave-confirm',
      effects: [],
    });
    expect(transition('leave-confirm', { type: 'RESUME' })).toEqual({
      state: 'leave-confirm',
      effects: [],
    });
  });

  test('dying only transitions via engine SYNC to name-entry or scores', () => {
    expect(transition('dying', { type: 'ESCAPE', canPause: true })).toEqual({
      state: 'dying',
      effects: [],
    });
    expect(
      transition('dying', {
        type: 'SYNC',
        snapshot: snap({ mode: 'dying', started: true, needsName: true }),
      }),
    ).toEqual({ state: 'name-entry', effects: [] });
    expect(
      transition('dying', {
        type: 'SYNC',
        snapshot: snap({ mode: 'scores', started: true, needsName: false }),
      }),
    ).toEqual({ state: 'scores', effects: [] });
  });

  test('name-entry submits or cancels into scores and ignores gameplay events', () => {
    expect(transition('name-entry', { type: 'SUBMIT_NAME', name: 'StickHero' })).toEqual({
      state: 'scores',
      effects: [{ type: 'saveName', name: 'StickHero' }],
    });
    expect(transition('name-entry', { type: 'CANCEL_NAME' })).toEqual({
      state: 'scores',
      effects: [{ type: 'saveName', name: null }],
    });
    expect(transition('name-entry', { type: 'ESCAPE' })).toEqual({
      state: 'scores',
      effects: [{ type: 'saveName', name: null }],
    });
    expect(
      transition('name-entry', {
        type: 'SYNC',
        snapshot: snap({ mode: 'dying', started: true, needsName: true }),
      }),
    ).toEqual({ state: 'name-entry', effects: [] });
    expect(transition('name-entry', { type: 'PLAY' })).toEqual({
      state: 'name-entry',
      effects: [],
    });
  });

  test('Enter returns from the Scoreboard, starts from the menu and leaves prompts alone', () => {
    expect(transition('scores', { type: 'ENTER' })).toEqual({
      state: 'menu',
      effects: [{ type: 'backFromScores' }],
    });
    expect(transition('menu', { type: 'ENTER' })).toEqual({
      state: 'playing',
      effects: [{ type: 'start', tutorial: false }],
    });
    for (const state of ['name-entry', 'leave-confirm', 'paused', 'playing', 'dying'] as const) {
      expect(transition(state, { type: 'ENTER' })).toEqual({ state, effects: [] });
    }
  });

  test('scores returns to menu on BACK_TO_MENU or ESCAPE', () => {
    expect(transition('scores', { type: 'BACK_TO_MENU' })).toEqual({
      state: 'menu',
      effects: [{ type: 'backFromScores' }],
    });
    expect(transition('scores', { type: 'ESCAPE' })).toEqual({
      state: 'menu',
      effects: [{ type: 'backFromScores' }],
    });
    expect(transition('scores', { type: 'PAUSE', canPause: true })).toEqual({
      state: 'scores',
      effects: [],
    });
  });

  test('helpers classify prompt states and simulation gating accurately', () => {
    const all: MenuState[] = [
      'menu',
      'playing',
      'paused',
      'leave-confirm',
      'dying',
      'name-entry',
      'scores',
    ];
    expect(all.filter(isPromptState)).toEqual(['leave-confirm', 'name-entry']);
    expect(all.filter((s) => !shouldAdvanceSimulation(s))).toEqual(['name-entry']);
    expect(deriveMenuState(snap())).toBe('menu');
    expect(deriveMenuState(snap({ mode: 'playing', started: true }))).toBe('playing');
    expect(deriveMenuState(snap({ mode: 'playing', started: true, paused: true }))).toBe('paused');
    expect(deriveMenuState(snap({ mode: 'dying', started: true }))).toBe('dying');
    expect(deriveMenuState(snap({ mode: 'dying', started: true, needsName: true }))).toBe('name-entry');
    expect(deriveMenuState(snap({ mode: 'scores' }))).toBe('scores');
  });

  test('"Play with tutorial" clears the no-more-tutorial flag and starts a tutorial run', () => {
    const board = new Scoreboard();
    board.setTutorialDone(true);
    const game = new Game(853, board);
    applyMenuEffects(game, transition('menu', { type: 'PLAY', tutorial: true }).effects);
    expect(board.tutorialDone).toBe(false);
    expect(game.tutorial).not.toBeNull();
  });

  test('end-to-end integration with Game: play -> pause -> leave-confirm -> cancel -> confirm', () => {
    const board = new Scoreboard();
    board.add('Veteran', 5000);
    board.setTutorialDone(true);
    const game = new Game(853, board);
    let state: MenuState = deriveMenuState(snapshotEngine(game));
    const dispatch = (event: MenuEvent) => {
      const res = transition(state, event);
      state = res.state;
      applyMenuEffects(game, res.effects);
    };

    expect(state).toBe('menu');
    dispatch({ type: 'PLAY' });
    expect(state).toBe('playing');
    expect(game.mode).toBe('playing');
    expect(game.guiVisible).toBe(true);

    dispatch({ type: 'PAUSE', canPause: snapshotEngine(game).canPause });
    expect(state).toBe('paused');
    expect(game.paused).toBe(true);

    dispatch({ type: 'REQUEST_LEAVE' });
    expect(state).toBe('leave-confirm');
    expect(game.paused).toBe(true);

    dispatch({ type: 'CANCEL_LEAVE' });
    expect(state).toBe('paused');
    expect(game.paused).toBe(true);

    dispatch({ type: 'REQUEST_LEAVE' });
    dispatch({ type: 'CONFIRM_LEAVE' });
    expect(state).toBe('menu');
    expect(game.mode).toBe('menu');
    expect(game.started).toBe(false);
    expect(game.paused).toBe(false);
  });

  test('end-to-end integration with Game: death with score -> name-entry -> submit -> scores -> menu', () => {
    const board = new Scoreboard();
    board.add('Veteran', 5000);
    board.setTutorialDone(true);
    const game = new Game(853, board);
    let state: MenuState = deriveMenuState(snapshotEngine(game));
    const dispatch = (event: MenuEvent) => {
      const res = transition(state, event);
      state = res.state;
      applyMenuEffects(game, res.effects);
    };

    dispatch({ type: 'PLAY' });
    game.score = 1200;
    game.die();
    dispatch({ type: 'SYNC', snapshot: snapshotEngine(game) });
    expect(state).toBe('dying');

    for (let i = 0; i < 121; i++) game.tick();
    expect(game.needsName).toBe(true);
    dispatch({ type: 'SYNC', snapshot: snapshotEngine(game) });
    expect(state).toBe('name-entry');

    dispatch({ type: 'SUBMIT_NAME', name: 'Champ' });
    expect(state).toBe('scores');
    expect(game.mode).toBe('scores');
    expect(game.needsName).toBe(false);
    expect(game.board.name).toBe('Champ');
    expect(game.board.entries.some((e) => e.name === 'Champ' && e.score === 1200)).toBe(true);

    dispatch({ type: 'BACK_TO_MENU' });
    expect(state).toBe('menu');
    expect(game.mode).toBe('menu');
    expect(game.started).toBe(false);
  });

  test('the typed name replaces the placeholder even when a kill after death raised the score', () => {
    const stored = new Map<string, string>();
    const board = new Scoreboard({
      getItem: (k) => stored.get(k) ?? null,
      setItem: (k, v) => stored.set(k, v),
      removeItem: (k) => stored.delete(k),
    });
    const game = new Game(853, board);
    let state: MenuState = deriveMenuState(snapshotEngine(game));
    const dispatch = (event: MenuEvent) => {
      const res = transition(state, event);
      state = res.state;
      applyMenuEffects(game, res.effects);
    };

    dispatch({ type: 'PLAY' });
    game.score = 1200;
    game.die();
    const placeholder = game.scoreName;
    expect(placeholder).toMatch(/^Player\d{4}$/);
    // a rolling saw wheel kills a monster during the death animation
    game.score += 100;
    for (let i = 0; i < 121; i++) game.tick();
    dispatch({ type: 'SYNC', snapshot: snapshotEngine(game) });
    expect(state).toBe('name-entry');

    dispatch({ type: 'SUBMIT_NAME', name: 'Champ' });
    expect(game.board.entries.some((e) => e.name === placeholder)).toBe(false);
    expect(game.board.entries.some((e) => e.name === 'Champ' && e.score === 1200)).toBe(true);
    expect(JSON.parse(stored.get('stickarcade.highscores.v1')!)[0]).toEqual({ name: 'Champ', score: 1200 });
    expect(stored.get('stickarcade.player-name')).toBe('Champ');
  });

  test('a kill after death never renames an older entry that has the risen score', () => {
    const board = new Scoreboard();
    board.add('Bob', 1500);
    const game = new Game(853, board);
    let state: MenuState = deriveMenuState(snapshotEngine(game));
    const dispatch = (event: MenuEvent) => {
      const res = transition(state, event);
      state = res.state;
      applyMenuEffects(game, res.effects);
    };

    dispatch({ type: 'PLAY' });
    game.score = 1400;
    game.die();
    game.score = 1500;
    for (let i = 0; i < 121; i++) game.tick();
    dispatch({ type: 'SYNC', snapshot: snapshotEngine(game) });
    dispatch({ type: 'SUBMIT_NAME', name: 'Alice' });
    expect(game.board.entries.slice(0, 2)).toEqual([
      { name: 'Bob', score: 1500 },
      { name: 'Alice', score: 1400 },
    ]);
    expect(game.score).toBe(1500);
  });
});
