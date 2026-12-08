// The light system's model: where the sun is, where a thing's light comes from, where the trees'
// shade falls, and which things glow. Everything here is a pure function of the `Game` state, so
// the light stands still when the game does. The GPU passes are in src/game/light-render.ts;
// RENDERING.md, "The light system", has the whole picture.
import { GROUND } from './assets';
import type { Actor, Game } from './engine';
import { parallax, stage, TREES_RATE, type StageDraw } from './stage';

/**
 * The sun, in the sky layer's own picture (scripts/stage-build.ts paints it at LAYOUT.sun): its
 * centre, the radius of its bright disc and the radius its glow reaches, in game pixels.
 */
export const SUN = { x: 592, y: 156, disc: 26, glow: 136 };

/** The sun on screen. The sky is stretched to the view's width; the sun goes with it. */
export function sunAt(width: number) {
  return { x: (SUN.x * width) / stage.layers.sky!.w, y: SUN.y };
}

/**
 * The direction the Stage is painted in: up and to the right, a little toward the camera
 * (+X right, +Y up, +Z to the camera). It is the Cast's rim direction before this file moved it.
 */
const PAINTED = [0.42, 0.86, 0.28] as const;
/** How far the light's direction turns from `PAINTED` toward the sun's place on screen. */
const TURN = 0.55;

/**
 * Where the sun's light comes from for a thing at this place on screen: the painted direction,
 * turned toward the sun in the sky. A thing left of the sun is lit more from the right, one under
 * it from above, one right of it a little from the left, so a shine moves over a thing that walks
 * past the sun. It never comes from below.
 */
export function sunDirection(x: number, y: number, width: number): [number, number, number] {
  const s = sunAt(width);
  // toward the sun on screen, with the same share of depth as the painted direction
  const dx = s.x - x,
    dy = y - s.y,
    len = Math.hypot(dx, dy) || 1;
  const flat = Math.hypot(PAINTED[0], PAINTED[1]);
  const to = [(dx / len) * flat, Math.max(dy / len, 0.25) * flat, PAINTED[2]];
  const v = PAINTED.map((p, i) => p + (to[i]! - p) * TURN);
  const n = Math.hypot(v[0]!, v[1]!, v[2]!);
  return [v[0]! / n, v[1]! / n, v[2]! / n];
}

/**
 * The trees' shade. The parallax gives each layer a depth: a layer that scrolls at rate `r` moves
 * across the screen `1 - r` times as fast as the play plane, so it lies `1 / (1 - r)` times as far
 * from the camera. The sun is infinitely far and stands still on screen, so the light that reaches
 * a point `P` of the play plane crossed the trees' layer at `S + (P - S) * (1 - r)`: for the trees
 * (rate 0.5), halfway between `P` and the sun `S` on screen. Seen from the play plane, the shade
 * is the trees' picture made `1 / (1 - r)` times as large about the sun.
 *
 * Only the trees cast it. The barn and the windmill are nearer the sun's depth: by the same rule
 * their shade would be several times their size and cover most of the ground.
 */
export const TREE_SHADE = {
  /** How large the shade is, compared with the trees. */
  scale: 1 / (1 - TREES_RATE),
  /** The sigma of its soft edge on the play plane, in game pixels: the sun is a disc, not a point. */
  soft: 11,
  /** What grass is multiplied by in full shade: darker and cooler, never grey (DESIGN.md, "Colour"). */
  tint: [0.6, 0.74, 0.64] as [number, number, number],
  /** The shade lies on the grass. It fades between these rows and keeps `soil` of itself below. */
  rows: [398, 416] as [number, number],
  soil: 0.3,
  /** How much of the sun's rim and highlights a thing of the Cast keeps in full shade. */
  keep: 0.12,
};

/** The trees' picture, placed where its shade lies on the play plane. */
export function treeShade(viewX: number, width: number): StageDraw {
  const l = stage.layers.trees!,
    s = sunAt(width),
    m = TREE_SHADE.scale;
  const x = parallax(viewX, TREES_RATE);
  return {
    name: 'trees',
    x: s.x + (x - s.x) * m,
    y: s.y + (0 - s.y) * m,
    ox: -l.x * m,
    oy: -l.y * m,
    w: l.w * m,
    h: l.h * m,
    angle: 0,
  };
}

/**
 * From a point of the screen (game pixels, +Y down) to the trees' texture coordinate that shades
 * it: `u = x * ax + bx`, `v = y * ay + by`, with `v` running up as a texture's does.
 */
export function treeShadeUv(viewX: number, width: number) {
  const d = treeShade(viewX, width);
  const left = d.x - d.ox,
    top = d.y - d.oy;
  return { ax: 1 / d.w, bx: -left / d.w, ay: -1 / d.h, by: 1 + top / d.h };
}

/** A thing that glows: a floating pick-up, or the player while the shield lasts. */
export interface GlowLight {
  /** On screen, in game pixels. */
  x: number;
  y: number;
  /** Linear colour, already scaled by how strong the light is now. */
  color: [number, number, number];
  /** The distance at which the light has fallen to a quarter, in game pixels. */
  radius: number;
  /** The actor that glows: it is not lit by its own light. */
  source: Actor;
}

/** The warm cream of `s_powerup_glow` (scripts/art-pickups.ts). */
const PICKUP_GLOW: [number, number, number] = [1.0, 0.86, 0.56];
/** The cool white of the shielded player (cast.ts, SHIELD_BODY_COLOR). */
const SHIELD_GLOW: [number, number, number] = [0.78, 0.88, 1.0];
/** The shield's light goes out over its last ticks, so it does not stop at once. */
const SHIELD_OUT = 30;
export const MAX_GLOW_LIGHTS = 4;

/**
 * The Stickman's auras this frame (cast-aura.ts): how strong the Immortal glow and the bonus flames
 * are, 0 to 1. Each goes out over the last `SHIELD_OUT` ticks of its timer, as the shield's light
 * does, so neither stops at once.
 */
export function playerAura(g: Game) {
  return {
    immortal: g.shield > 0 ? Math.min(1, g.shield / SHIELD_OUT) : 0,
    bonus: g.bonus > 0 ? Math.min(1, g.bonus / SHIELD_OUT) : 0,
    tick: g.tickCount,
  };
}

/** The glowing things on or near the screen, the strongest first. */
export function glowLights(g: Game): GlowLight[] {
  const lights: GlowLight[] = [];
  for (const e of g.actors) {
    if (!e.alive || !e.visible || !['hp', 'shield', 'bonus'].includes(e.kind)) continue;
    const x = (e.x | 0) - g.viewX;
    if (x < -200 || x > g.width + 200) continue;
    const k = Math.max(0, Math.min(1, e.alpha));
    lights.push({
      x,
      y: e.y,
      color: PICKUP_GLOW.map((c) => c * k) as [number, number, number],
      radius: 70,
      source: e,
    });
  }
  const p = g.player;
  if (g.shield > 0 && p.visible && p.alive) {
    const k = Math.min(1, g.shield / SHIELD_OUT);
    lights.push({
      x: (p.x | 0) - g.viewX,
      y: p.y - 55,
      color: SHIELD_GLOW.map((c) => c * k) as [number, number, number],
      radius: 95,
      source: p,
    });
  }
  const strength = (l: GlowLight) => Math.max(...l.color) * l.radius;
  return lights
    .sort((a, b) => strength(b) - strength(a) || a.source.id - b.source.id)
    .slice(0, MAX_GLOW_LIGHTS);
}

/** How strong a glow light is at a distance: 1 at the light, a quarter at its radius. */
export const glowFalloff = (distance: number, radius: number) => 1 / (1 + 3 * (distance / radius) ** 2);

/** The two lights that reach a thing at this place most strongly, leaving out its own. */
export function glowLightsFor(lights: GlowLight[], self: Actor | null, x: number, y: number): GlowLight[] {
  const reach = (l: GlowLight) => Math.max(...l.color) * glowFalloff(Math.hypot(l.x - x, l.y - y), l.radius);
  return lights
    .filter((l) => l.source !== self)
    .map((l) => ({ l, r: reach(l) }))
    .filter((e) => e.r > 0.02)
    .sort((a, b) => b.r - a.r)
    .slice(0, 2)
    .map((e) => e.l);
}

/**
 * How far the metal's glint streaks have slid for a thing at this place on screen, in game pixels
 * along the streaks' diagonal: the metal mirrors a world that stands still, so its glints move
 * over it as it moves (cast.ts, the stylized metal shader). One whole pattern is 88 pixels.
 */
export const glintSlide = (x: number, y: number, width: number) => {
  const s = sunAt(width);
  return (s.x - x) * 0.3 + (y - GROUND) * 0.12;
};
