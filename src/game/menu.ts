import type { Game, Mode } from './engine';

/** Explicit UI / menu states wrapping the frozen simulation in `src/game/engine.ts`. */
export type MenuState =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'leave-confirm'
  | 'dying'
  | 'name-entry'
  | 'scores';

/** Read-only slice of `Game` state needed to synchronize the menu state machine. */
export interface EngineSnapshot {
  mode: Mode;
  started: boolean;
  paused: boolean;
  needsName: boolean;
  canPause: boolean;
}

export type MenuEvent =
  | { type: 'PLAY'; tutorial?: boolean }
  | { type: 'OPEN_SCORES' }
  | { type: 'PAUSE'; canPause: boolean }
  | { type: 'RESUME' }
  | { type: 'REQUEST_LEAVE' }
  | { type: 'CONFIRM_LEAVE' }
  | { type: 'CANCEL_LEAVE' }
  | { type: 'SUBMIT_NAME'; name: string }
  | { type: 'CANCEL_NAME' }
  | { type: 'BACK_TO_MENU' }
  | { type: 'ENTER' }
  | { type: 'ESCAPE'; canPause?: boolean }
  | { type: 'BLUR'; canPause: boolean }
  | { type: 'SYNC'; snapshot: EngineSnapshot };

export type MenuEffect =
  | { type: 'start'; tutorial: boolean }
  | { type: 'showScores' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'reset' }
  | { type: 'saveName'; name: string | null }
  | { type: 'backFromScores' };

export interface TransitionResult {
  state: MenuState;
  effects: MenuEffect[];
}

export function snapshotEngine(game: Game): EngineSnapshot {
  return {
    mode: game.mode,
    started: game.started,
    paused: game.paused,
    needsName: game.needsName,
    canPause: game.started && game.player.alive && game.guiVisible,
  };
}

export function deriveMenuState(snapshot: EngineSnapshot): MenuState {
  if (snapshot.needsName) return 'name-entry';
  if (snapshot.paused) return 'paused';
  if (snapshot.mode === 'scores') return 'scores';
  if (snapshot.mode === 'dying') return 'dying';
  if (snapshot.mode === 'playing' || snapshot.started) return 'playing';
  return 'menu';
}

export function isPromptState(state: MenuState): boolean {
  return state === 'leave-confirm' || state === 'name-entry';
}

export function shouldAdvanceSimulation(state: MenuState): boolean {
  return state !== 'name-entry';
}

const stay = (state: MenuState): TransitionResult => ({ state, effects: [] });

/** Pure transition function for all menu, pause, prompt, and scoreboard states. */
export function transition(state: MenuState, event: MenuEvent): TransitionResult {
  switch (state) {
    case 'menu':
      switch (event.type) {
        case 'ENTER':
        case 'PLAY':
          return {
            state: 'playing',
            effects: [{ type: 'start', tutorial: event.type === 'PLAY' && Boolean(event.tutorial) }],
          };
        case 'OPEN_SCORES':
          return { state: 'scores', effects: [{ type: 'showScores' }] };
        case 'SYNC':
          return stay(deriveMenuState(event.snapshot));
        default:
          return stay(state);
      }

    case 'playing':
      switch (event.type) {
        case 'PAUSE':
        case 'BLUR':
          return event.canPause ? { state: 'paused', effects: [{ type: 'pause' }] } : stay(state);
        case 'ESCAPE':
          return event.canPause ? { state: 'paused', effects: [{ type: 'pause' }] } : stay(state);
        case 'SYNC':
          return stay(deriveMenuState(event.snapshot));
        default:
          return stay(state);
      }

    case 'paused':
      switch (event.type) {
        case 'RESUME':
        case 'ESCAPE':
          return { state: 'playing', effects: [{ type: 'resume' }] };
        case 'REQUEST_LEAVE':
          return { state: 'leave-confirm', effects: [] };
        case 'SYNC':
          return event.snapshot.paused ? stay(state) : stay(deriveMenuState(event.snapshot));
        default:
          return stay(state);
      }

    case 'leave-confirm':
      switch (event.type) {
        case 'CONFIRM_LEAVE':
          return { state: 'menu', effects: [{ type: 'reset' }] };
        case 'CANCEL_LEAVE':
        case 'ESCAPE':
          return { state: 'paused', effects: [] };
        case 'SYNC':
          return event.snapshot.paused ? stay(state) : stay(deriveMenuState(event.snapshot));
        default:
          return stay(state);
      }

    case 'dying':
      switch (event.type) {
        case 'SYNC':
          return stay(deriveMenuState(event.snapshot));
        default:
          return stay(state);
      }

    case 'name-entry':
      switch (event.type) {
        case 'SUBMIT_NAME':
          return { state: 'scores', effects: [{ type: 'saveName', name: event.name }] };
        case 'CANCEL_NAME':
        case 'ESCAPE':
          return { state: 'scores', effects: [{ type: 'saveName', name: null }] };
        case 'SYNC':
          return event.snapshot.needsName || event.snapshot.mode === 'dying'
            ? stay(state)
            : stay(deriveMenuState(event.snapshot));
        default:
          return stay(state);
      }

    case 'scores':
      switch (event.type) {
        case 'ENTER':
        case 'BACK_TO_MENU':
        case 'ESCAPE':
          return { state: 'menu', effects: [{ type: 'backFromScores' }] };
        case 'SYNC':
          return stay(deriveMenuState(event.snapshot));
        default:
          return stay(state);
      }
  }
}

/** Execute state-machine effects against `Game` using only its existing public API. */
export function applyMenuEffects(game: Game, effects: readonly MenuEffect[]): void {
  for (const effect of effects) {
    switch (effect.type) {
      case 'start':
        // "Play with tutorial" clears the no-more-tutorial flag, so this run, and every run until
        // a tutorial run finishes the tutorial again (Game.finishTutorial), is a tutorial run.
        if (effect.tutorial) game.board.setTutorialDone(false);
        game.start();
        break;
      case 'showScores':
        game.showScores();
        break;
      case 'pause':
        game.pause();
        break;
      case 'resume':
        game.resume();
        break;
      case 'reset':
        game.reset();
        break;
      case 'saveName': {
        // `Game.die` puts the score on the board at the moment of death, but a rolling saw wheel,
        // sheepball or kicked crate can still kill during the death animation and raise
        // `game.score`. `Game.saveName` looks the entry up by name and the current score, so it
        // would miss the death entry, or rename an older entry of the same name that has the
        // risen score. `engine.ts` is frozen, so the lookup is given the score saved at death
        // (or none at all when that entry did not make the board).
        const saved = game.board.latest;
        const score = game.score;
        game.score = saved && game.board.entries.includes(saved) ? saved.score : -1;
        game.saveName(effect.name);
        game.score = score;
        game.accumulator = 0;
        break;
      }
      case 'backFromScores':
        game.backFromScores();
        break;
    }
  }
}
