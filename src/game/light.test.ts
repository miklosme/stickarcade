import { describe, expect, test } from 'bun:test';
import * as THREE from 'three';
import { assets, GROUND, VIEW_WIDTH } from './assets';
import { Game } from './engine';
import {
  glintSlide,
  glowLights,
  glowLightsFor,
  MAX_GLOW_LIGHTS,
  sunAt,
  sunDirection,
  SUN,
  TREE_SHADE,
  treeShade,
  treeShadeUv,
} from './light';
import { art, Batch, litColourPages, normalPages, ui } from './render';
import { Scoreboard } from './scores';
import { stage, stageBack, stageNames } from './stage';

describe('the sun', () => {
  test('stands where the sky layer has it, stretched with the view', () => {
    expect(sunAt(stage.layers.sky!.w)).toEqual({ x: SUN.x, y: SUN.y });
    expect(sunAt(stage.layers.sky!.w / 2).x).toBeCloseTo(SUN.x / 2);
  });

  test("a thing's light turns toward the sun on screen and never comes from below", () => {
    const s = sunAt(VIEW_WIDTH);
    const left = sunDirection(s.x - 400, GROUND - 60, VIEW_WIDTH);
    const right = sunDirection(s.x + 200, GROUND - 60, VIEW_WIDTH);
    const above = sunDirection(s.x, s.y - 100, VIEW_WIDTH);
    for (const d of [left, right, above]) {
      expect(Math.hypot(...d)).toBeCloseTo(1);
      expect(d[1]).toBeGreaterThan(0);
      expect(d[2]).toBeGreaterThan(0);
    }
    expect(left[0]).toBeGreaterThan(right[0]);
  });

  test('the glints of the metal slide one way left of the sun and the other way right of it', () => {
    const s = sunAt(VIEW_WIDTH);
    expect(glintSlide(s.x - 200, GROUND, VIEW_WIDTH)).toBeGreaterThan(0);
    expect(glintSlide(s.x + 200, GROUND, VIEW_WIDTH)).toBeLessThan(0);
  });
});

describe("the trees' shade", () => {
  test('a point of the play plane is shaded by the tree halfway between it and the sun', () => {
    for (const viewX of [0, 250, 574, 1200]) {
      const s = sunAt(VIEW_WIDTH);
      const trees = stageBack(viewX, VIEW_WIDTH, 0).find((d) => d.name === 'trees')!;
      const uv = treeShadeUv(viewX, VIEW_WIDTH);
      for (const [px, py] of [
        [120, GROUND],
        [700, GROUND - 90],
        [1300, GROUND + 4],
      ] as const) {
        const qx = (s.x + px) / 2,
          qy = (s.y + py) / 2;
        // the trees' own texture coordinate at that point of the screen, v up
        const u = (qx - (trees.x - trees.ox)) / trees.w,
          v = 1 - (qy - (trees.y - trees.oy)) / trees.h;
        expect(px * uv.ax + uv.bx).toBeCloseTo(u, 6);
        expect(py * uv.ay + uv.by).toBeCloseTo(v, 6);
      }
    }
  });

  test('is the trees made larger about the sun', () => {
    const d = treeShade(300, VIEW_WIDTH);
    const l = stage.layers.trees!;
    expect(d.name).toBe('trees');
    expect(d.w).toBeCloseTo(l.w * TREE_SHADE.scale);
    expect(d.h).toBeCloseTo(l.h * TREE_SHADE.scale);
  });
});

describe('glow lights', () => {
  const game = () => {
    const g = new Game(VIEW_WIDTH, new Scoreboard(), () => 0.5);
    g.actors = [];
    g.viewX = 500;
    g.player.visible = true;
    return g;
  };

  test('the floating pick-ups on screen glow, the others do not', () => {
    const g = game();
    const hp = g.create('hp', 800, GROUND - 80);
    g.create('bonus', 500 + VIEW_WIDTH + 900, GROUND - 80);
    g.create('bean', 820, GROUND);
    const gone = g.create('shield', 900, GROUND - 80);
    gone.alive = false;
    const lights = glowLights(g);
    expect(lights.map((l) => l.source)).toEqual([hp]);
    expect(lights[0]!.x).toBe(300);
    expect(lights[0]!.y).toBe(GROUND - 80);
  });

  test('the shielded player glows, and the light goes out with the shield', () => {
    const g = game();
    expect(glowLights(g)).toEqual([]);
    g.shield = 200;
    const full = glowLights(g);
    expect(full.map((l) => l.source)).toEqual([g.player]);
    g.shield = 6;
    const low = glowLights(g);
    expect(Math.max(...low[0]!.color)).toBeLessThan(Math.max(...full[0]!.color));
    g.shield = 0;
    expect(glowLights(g)).toEqual([]);
  });

  test('no more lights than the shaders take, the same ones every time', () => {
    const g = game();
    for (let i = 0; i < MAX_GLOW_LIGHTS + 3; i++) g.create('hp', 600 + i * 40, GROUND - 80);
    const a = glowLights(g),
      b = glowLights(g);
    expect(a.length).toBe(MAX_GLOW_LIGHTS);
    expect(a.map((l) => l.source.id)).toEqual(b.map((l) => l.source.id));
  });

  test('a thing takes the two lights that reach it, and never its own', () => {
    const g = game();
    const near = g.create('hp', 800, GROUND - 80),
      next = g.create('bonus', 860, GROUND - 80),
      far = g.create('shield', 1300, GROUND - 80);
    const lights = glowLights(g);
    expect(lights.length).toBe(3);
    const at = glowLightsFor(lights, null, 310, GROUND - 60);
    expect(at.map((l) => l.source)).toEqual([near, next]);
    expect(at.map((l) => l.source)).not.toContain(far);
    expect(glowLightsFor(lights, near, 300, GROUND - 80).map((l) => l.source)).toEqual([next]);
  });
});

describe('the lit material of the sprite batch', () => {
  const base = assets.pages.length + stageNames.length + 1 + art.pages.length + ui.pages.length;
  const wheel = () => stageBack(0, VIEW_WIDTH, 30).find((d) => d.name === 'wheel')!;
  const draw = (batch: Batch) => {
    batch.begin();
    batch.stage(wheel());
    batch.sprite('s_plank', 0, 100, 100);
    batch.end();
    return batch.geometry.groups.map((g) => g.materialIndex);
  };

  test('the planks and the wheel have a normal map', () => {
    expect(normalPages.length).toBe(2);
    expect(art.sprites.s_plank!.every((f) => f.lit)).toBe(true);
    expect(art.sprites.s_powerup_glow!.some((f) => f.lit)).toBe(false);
  });

  test('draws the wheel and the planks only when the light is on', () => {
    const textures = Array.from(
      { length: base + litColourPages.length + normalPages.length },
      () => new THREE.Texture(),
    );
    const batch = new Batch(textures);
    // off (the 2D reference, the UI): the wheel in the base material, the plank in the art one
    expect(draw(batch)).toEqual([0, 1]);
    batch.lit = true;
    const lit = draw(batch);
    expect(lit.length).toBe(1);
    expect(lit[0]).toBeGreaterThan(1);
    batch.dispose();
    textures.forEach((t) => t.dispose());
  });

  test('without the normal maps there is no lit material, and nothing changes', () => {
    const textures = Array.from({ length: base }, () => new THREE.Texture());
    const batch = new Batch(textures);
    batch.lit = true;
    expect(draw(batch)).toEqual([0, 1]);
    batch.dispose();
    textures.forEach((t) => t.dispose());
  });
});
