// The painted Stage: where each of its layers goes on screen. The layers are pictures built by
// `bun run stage:build` (STAGE.md); src/game/stage.json lists them back to front, each with the
// place of its top-left corner relative to its own origin, in game pixels.
import type { Daylight } from './daylight';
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

/** The parallax rate of the trees' layer (the light system needs its depth: src/game/light.ts). */
export const TREES_RATE = 0.5;
export const BUSHES_RATE = 0.3;

/** Keep fractional pixels through projection. Snapping before subtracting viewX
 * can make a distant layer move backwards during a slow pan. */
export const parallax = (viewX: number, rate: number) => viewX * rate - 8 - viewX;

/** One sampler for every painted surface. The turning wheel stays at 2×, still layers at 1×.
 * Coordinates are top left texels with a gutter between regions for linear filtering. */
export const STAGE_NORMAL = 'assets/stage/surfaces.webp';
export const surfaceAtlas = {
  w: 2064,
  h: 900,
  origins: {
    trees: [4, 4],
    wheel: [1400, 4],
    tower: [1920, 4],
    hedge: [4, 370],
    bushes: [4, 820],
    ground: [4, 696],
    cypresses: [4, 460],
    barn: [980, 460],
  },
} as const;

export function surfaceRegion(name: keyof typeof surfaceAtlas.origins) {
  const [x, y] = surfaceAtlas.origins[name];
  const layer = stage.layers[name]!;
  const scale = name === 'wheel' ? stage.scale : 1;
  return { x, y, w: layer.w * scale, h: layer.h * scale };
}
/**
 * The wheel's picture with the hub's painted highlight taken out (`bun run stage:normals`): the lit
 * material draws this one and puts the highlight where the sun has it.
 */
export const WHEEL_FLAT = 'assets/stage/wheel.flat.webp';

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
  /**
   * The picture that casts a shadow on this one, placed where its shadow lies. The shadow is that
   * picture's silhouette, drawn as `SHADOW` says and only where this picture has paint. A picture
   * that takes a shadow is not turned.
   */
  shadow?: StageDraw;
}

/**
 * The wheel's shadow on the tower, as the Concept frame has it. The wheel turns in a plane parallel
 * to the tower's face. Use its turning silhouette, offset away from the light. The menu and
 * the painted reference use the original offset, while the live light moves it across the tower.
 */
export const SHADOW = {
  /** Where the shadow lies from the wheel, in game pixels: the sun is up and to the right. */
  dx: -11,
  dy: 5,
  /** How soft its edge is: the sigma of a Gaussian blur, in game pixels. */
  soft: 3,
  /** What the tower's colour is multiplied by in full shadow: darker and bluer, measured in the frame. */
  tint: [0.48, 0.72, 0.88] as [number, number, number],
};

function at(name: string, x: number, y: number, angle = 0, width?: number): StageDraw {
  const l = stage.layers[name]!;
  return { name, x, y, ox: -l.x, oy: -l.y, w: width ?? l.w, h: l.h, angle };
}

/** The Stage behind the Cast, back to front: everything but the ground. */
export function stageBack(viewX: number, width: number, windmill: number, light?: Daylight): StageDraw[] {
  const mill = 480 + parallax(viewX, 0.8),
    hub = GROUND - 170;
  // The wheel shadow follows the horizontal position of the moving key.
  const dx = light ? SHADOW.dx * Math.tanh((light.x - mill) / 115) * light.strength : SHADOW.dx;
  return [
    at('sky', 0, 0, 0, width),
    at('cypresses', parallax(viewX, 0.9), 0),
    { ...at('tower', mill, GROUND), shadow: at('wheel', mill + dx, hub + SHADOW.dy, windmill) },
    at('wheel', mill, hub, windmill),
    at('hedge', parallax(viewX, 0.7), 0),
    at('barn', 1000 + parallax(viewX, 0.6), GROUND),
    at('trees', parallax(viewX, TREES_RATE), 0),
    at('bushes', parallax(viewX, BUSHES_RATE), 0),
  ];
}

/** The ground, drawn in front of the Cast's feet. It is in world coordinates. */
export const stageGround = (viewX: number): StageDraw => at('ground', -viewX, 0);
