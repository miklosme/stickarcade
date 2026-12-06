// The painted Stage: where each of its layers goes on screen. The layers are pictures built by
// `bun run stage:build` (STAGE.md); src/game/stage.json lists them back to front, each with the
// place of its top-left corner relative to its own origin, in game pixels.
import manifest from './stage.json';
import { GROUND } from './assets';

export interface StageLayer {
  file: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
export const stage = manifest as { scale: number; layers: Record<string, StageLayer> };
export const stageNames = Object.keys(stage.layers);

/** A layer's parallax shift, as the Original computes it for its background layers. */
export const parallax = (viewX: number, rate: number) => ((viewX * rate - 8) | 0) - viewX;

export interface StageDraw {
  name: string;
  /** Screen position of the picture's pivot, and the pivot inside the picture (game pixels). */
  x: number;
  y: number;
  ox: number;
  oy: number;
  /** Size on screen. */
  w: number;
  h: number;
  /** Degrees, as a GameMaker angle (counter-clockwise). */
  angle: number;
}

function at(name: string, x: number, y: number, angle = 0, width?: number): StageDraw {
  const l = stage.layers[name]!;
  return { name, x, y, ox: -l.x, oy: -l.y, w: width ?? l.w, h: l.h, angle };
}

/** The Stage behind the Cast, back to front: everything but the ground. */
export function stageBack(viewX: number, width: number, windmill: number): StageDraw[] {
  const mill = 480 + parallax(viewX, 0.8);
  return [
    at('sky', 0, 0, 0, width),
    at('cypresses', parallax(viewX, 0.9), 0),
    at('tower', mill, GROUND),
    at('wheel', mill, GROUND - 170, windmill),
    at('hedge', parallax(viewX, 0.7), 0),
    at('barn', 1000 + parallax(viewX, 0.6), GROUND),
    at('trees', parallax(viewX, 0.5), 0),
    at('bushes', parallax(viewX, 0.3), 0),
  ];
}

/** The ground, drawn in front of the Cast's feet. It is in world coordinates. */
export const stageGround = (viewX: number): StageDraw => at('ground', -viewX, 0);
