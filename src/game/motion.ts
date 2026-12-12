import { assets, clamp, GROUND, STEP } from './assets';
import type { Actor, Game } from './engine';

// Preserve combat holds for the Stickman and the living Skeleton. The sheep's jump is
// selected by altitude and the Bean's death has its own ink renderer.
export function smoothPose(sprite: string) {
  return (
    sprite === 's_bean_run' ||
    sprite === 's_bean_bite' ||
    sprite === 's_sheep_run' ||
    sprite.startsWith('s_box') ||
    sprite === 's_oct_create' ||
    sprite === 's_oct_run' ||
    sprite === 's_oct_attack' ||
    sprite === 's_oct_die' ||
    sprite === 's_skeleton_die'
  );
}

// animate() briefly selects stand at a run wrap even while the enemy keeps moving.
// Let the model finish the stride into the first pose. A waiting Bean still stands.
export function castSprite(actor: Actor) {
  if (actor.speed > 0) {
    if (actor.sprite === 's_bean_stand') return 's_bean_run';
    if (actor.sprite === 's_oct_stand') return 's_oct_run';
  }
  return actor.sprite;
}

type Position = Pick<Actor, 'x' | 'y' | 'angle'>;

/** Snapshot the start of the last completed step. Keep actual actor identities:
 * a new spawn must never interpolate from a previous occupant of its slot. */
export class WorldMotion {
  camera = 0;
  positions = new WeakMap<Actor, Position>();
  moving = false;

  capture(game: Game) {
    this.camera = game.camera;
    for (const actor of game.actors) {
      let from = this.positions.get(actor);
      if (!from) this.positions.set(actor, (from = { x: 0, y: 0, angle: 0 }));
      from.x = actor.x;
      from.y = actor.y;
      from.angle = actor.angle;
    }
  }

  finish(game: Game) {
    this.moving =
      this.camera !== game.camera ||
      game.actors.some((e) => {
        if (!e.visible || !e.alive || e.kind === 'skull' || e.kind === 'float') return false;
        const from = this.positions.get(e);
        // Enemies keep running far outside the viewport. No running enemy or its
        // shadow reaches 120 px from the centre. Check both ends of the step.
        if (e.sprite.endsWith('_run') && e.kind !== 'intro' && e.kind !== 'player') {
          const left = game.viewX - 120,
            right = game.viewX + game.width + 120;
          const x = from?.x ?? e.x;
          if ((x < left && e.x < left) || (x > right && e.x > right)) return false;
        }
        return (
          (from && (from.x !== e.x || from.y !== e.y || from.angle !== e.angle)) ||
          (e.imageSpeed > 0 && smoothPose(castSprite(e)))
        );
      });
  }
}

export type MotionFrame = Pick<Game, 'tickCount' | 'paused' | 'accumulator' | 'viewX' | 'camera'> & {
  motion?: WorldMotion;
};

/** Fraction of the old position remaining. Shake stays on this tick. */
export function motionWeight(g: MotionFrame) {
  return g.tickCount && !g.paused && g.motion?.moving ? clamp(1 - g.accumulator / STEP, 0, 1) : 0;
}

export function renderViewX(g: MotionFrame) {
  return g.viewX + ((g.motion?.camera ?? g.camera) - g.camera) * motionWeight(g);
}

export function actorScreenX(g: MotionFrame, actor: Actor) {
  const from = g.motion?.positions.get(actor)?.x ?? actor.x;
  return actor.x + (from - actor.x) * motionWeight(g) - g.viewX;
}

export function actorY(g: MotionFrame, actor: Actor) {
  const from = g.motion?.positions.get(actor)?.y ?? actor.y;
  const y = actor.y + (from - actor.y) * motionWeight(g);
  // The engine detects landing on the tick *after* crossing the ground.
  return actor.kind === 'box' || actor.kind === 'sheep' ? Math.min(GROUND, y) : y;
}

export function actorAngle(g: MotionFrame, actor: Actor) {
  const from = g.motion?.positions.get(actor)?.angle ?? actor.angle;
  return actor.angle + (from - actor.angle) * motionWeight(g);
}

/** animate() advances the current sprite at the very end of each tick, including after
 * a sprite switch. Rewind only that increment. Quarter-frames give 60 poses/s at the
 * usual 0.5 frames/tick and keep the Cast's per-clip bounds cache finite. */
export function actorFrame(g: MotionFrame, actor: Actor, sprite = castSprite(actor)) {
  if (!smoothPose(sprite)) return actor.frame;
  const count = assets.sprites[sprite]!.frames.length;
  const frame = actor.frame - actor.imageSpeed * motionWeight(g);
  return (Math.round(frame * 4) / 4 + count) % count;
}
