import { clamp, STEP } from './assets';
import type { Actor, Game } from './engine';

/** Snapshot the start of the last completed step. Keep actual actor identities:
 * a new spawn must never interpolate from a previous occupant of its slot. */
export class WorldMotion {
  camera = 0;
  positions = new Map<Actor, number>();
  moving = false;

  capture(game: Game) {
    this.camera = game.camera;
    this.positions.clear();
    for (const actor of game.actors) this.positions.set(actor, actor.x);
  }

  finish(game: Game) {
    this.moving =
      this.camera !== game.camera ||
      game.actors.some((e) => e.visible && e.alive && (this.positions.get(e) ?? e.x) !== e.x);
  }
}

export type MotionFrame = Pick<Game, 'tickCount' | 'paused' | 'accumulator' | 'viewX' | 'camera'> & {
  motion?: WorldMotion;
};

/** Fraction of the old position remaining. Shake and poses stay on this tick. */
export function motionWeight(g: MotionFrame) {
  return g.tickCount && !g.paused && g.motion?.moving ? clamp(1 - g.accumulator / STEP, 0, 1) : 0;
}

export function renderViewX(g: MotionFrame) {
  return g.viewX + ((g.motion?.camera ?? g.camera) - g.camera) * motionWeight(g);
}

export function actorScreenX(g: MotionFrame, actor: Actor) {
  const from = g.motion?.positions.get(actor) ?? actor.x;
  return actor.x + (from - actor.x) * motionWeight(g) - g.viewX;
}
