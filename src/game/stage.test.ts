import { describe, expect, test } from 'bun:test';
import { STEP, VIEW_WIDTH, WORLD_WIDTH } from './assets';
import { jobs, readsFrom } from '../../stage/jobs';
import { SoundGame } from './sound-game';
import { actorScreenX, renderViewX } from './motion';
import { stage, stageBack, stageGround } from './stage';

const MAX_SHAKE = 8;

describe('painted Stage coverage under camera shake', () => {
  test('the widened ground still fits a 4096 px texture', () => {
    const g = stage.layers.ground!;
    expect(g.w * stage.scale).toBeLessThanOrEqual(4096);
  });

  test('every continuous Stage strip covers the full viewport at extreme left/right camera shake', () => {
    const fullWidthStrips = new Set(['sky', 'hedge', 'bushes', 'ground']);
    for (const width of [800, VIEW_WIDTH]) {
      const maxCam = WORLD_WIDTH - width;
      for (const viewX of [-MAX_SHAKE, 0, maxCam, maxCam + MAX_SHAKE]) {
        const draws = [...stageBack(viewX, width, 0), stageGround(viewX)];
        for (const d of draws) {
          if (!fullWidthStrips.has(d.name)) continue;
          const left = d.x - d.ox;
          const right = left + d.w;
          expect(left).toBeLessThanOrEqual(0);
          expect(right).toBeGreaterThanOrEqual(width);
        }
      }
    }
  });

  test('stageGround keeps world origin aligned when ground has a negative layer x offset', () => {
    const g = stage.layers.ground!;
    const draw = stageGround(574);
    expect(draw.x).toBe(-574);
    expect(draw.ox).toBe(-g.x);
    expect(draw.x - draw.ox).toBe(-574 + g.x);
    expect(draw.x - draw.ox + draw.w).toBe(-574 + g.x + g.w);
  });
});

test('the leaf card waits for every tree and bush painting when regenerating the Stage', () => {
  const leaves = jobs.find((job) => job.name === 'leaves')!;
  const sources = jobs.filter((job) => /^(trees|bushes)(-|$)/.test(job.name));
  expect(readsFrom(leaves).sort()).toEqual(sources.map((job) => job.name).sort());
});

test('stage:art jobs never read from each other in a cycle', () => {
  const reads = new Map(
    jobs.map((j) => [j.name, readsFrom(j).filter((dep) => jobs.some((o) => o.name === dep))]),
  );
  const visit = (name: string, path: string[]): void => {
    expect(path).not.toContain(name);
    for (const dep of reads.get(name)!) visit(dep, [...path, name]);
  };
  for (const j of jobs) visit(j.name, []);
});

describe('smooth Stage pan', () => {
  test('each layer travels at a constant fraction of a subpixel camera step in either direction', () => {
    const rates = {
      sky: 0,
      cypresses: 0.1,
      tower: 0.2,
      wheel: 0.2,
      hedge: 0.3,
      barn: 0.4,
      trees: 0.5,
      bushes: 0.7,
      ground: 1,
    };
    const layers = (x: number) => [...stageBack(x, VIEW_WIDTH, 0), stageGround(x)];
    for (const x of [-8, 0, 100, 574, WORLD_WIDTH - VIEW_WIDTH]) {
      const start = layers(x);
      for (const dx of [-0.125, 0.125]) {
        for (const [i, layer] of layers(x + dx).entries()) {
          expect(layer.x - start[i]!.x).toBeCloseTo(-dx * rates[layer.name as keyof typeof rates], 9);
        }
      }
    }
  });

  test('the camera follows completed movement, even near room edges', () => {
    for (const x of [100, 901, 1099, 1900]) {
      const game = new SoundGame();
      game.player.x = x;
      const start = game.viewX;
      game.advance(STEP);
      const end = game.viewX;
      expect(end).not.toBe(start);
      for (let i = 0; i < 4; i++) {
        expect(renderViewX(game)).toBeCloseTo(start + ((end - start) * i) / 4);
        game.advance(STEP / 4);
      }
      expect(renderViewX(game)).toBeCloseTo(end);
    }
  });

  test('a punch between ticks cannot pull the running player backwards', () => {
    const game = new SoundGame();
    game.start();
    game.player.visible = true;
    game.player.x += 90;
    game.player.speed = 15;
    game.keyDown('ArrowRight');
    const start = game.player.x - game.viewX;
    game.advance(STEP * 1.5);
    const screenX = () => actorScreenX({ ...game, viewX: renderViewX(game) }, game.player);
    expect(game.player.x).toBe(1105);
    expect(screenX()).toBeCloseTo(start);
    game.attack('punch');
    expect(game.player.vx).toBe(0);
    expect(screenX()).toBeCloseTo(start);
  });
});
