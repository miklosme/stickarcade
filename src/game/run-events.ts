// The analytics events of a run, read from the Game state. It only reads: the engine knows
// nothing of analytics (src/analytics.ts sends what this returns).
import { STEP } from './assets';
import type { Game } from './engine';

export type RunEvent =
  | { name: 'game_started'; props: { tutorial: boolean; best_score: number } }
  | {
      name: 'game_over';
      props: { score: number; kills: number; seconds: number; tutorial: boolean; new_best: boolean };
    }
  | { name: 'game_left'; props: { score: number; kills: number; seconds: number; tutorial: boolean } };

type RunView = Pick<
  Game,
  'started' | 'score' | 'deathScore' | 'killed' | 'tickCount' | 'tutorial' | 'board'
> & {
  player: Pick<Game['player'], 'alive'>;
};

/** Watches one Game frame by frame and reports when a run starts, ends in death, or is left. */
export class RunTracker {
  private running = false;
  private dead = false;
  private startTick = 0;
  private tutorial = false;
  private best = 0;
  // The last frame of the run: leaving it resets the Game before this sees it stopped.
  private last = { score: 0, kills: 0, seconds: 0 };

  update(game: RunView): RunEvent | null {
    if (!this.running) {
      if (!game.started) return null;
      this.running = true;
      this.dead = false;
      this.startTick = game.tickCount;
      this.tutorial = game.tutorial !== null;
      this.best = game.board.entries[0]?.score ?? 0;
      return { name: 'game_started', props: { tutorial: this.tutorial, best_score: this.best } };
    }
    if (!game.started) {
      this.running = false;
      // Leaving from the score screen after a death is not leaving the run.
      if (this.dead) return null;
      return { name: 'game_left', props: { ...this.last, tutorial: this.tutorial } };
    }
    const seconds = Math.round((game.tickCount - this.startTick) * STEP);
    this.last = { score: game.score, kills: game.killed, seconds };
    if (!this.dead && !game.player.alive) {
      this.dead = true;
      return {
        name: 'game_over',
        props: {
          // The score die() saved: a hit in the same frame can still add to game.score.
          score: game.deathScore,
          kills: game.killed,
          seconds,
          tutorial: this.tutorial,
          new_best: game.deathScore > this.best,
        },
      };
    }
    return null;
  }
}
