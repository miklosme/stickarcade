import { describe, expect, test } from 'bun:test';
import { VIEW_WIDTH, WORLD_WIDTH } from './assets';
import { jobs } from '../../stage/jobs';
import { stage, stageBack, stageGround } from './stage';

const MAX_SHAKE = 8;

describe('painted Stage coverage under camera shake', () => {
  test('ground extends past both world edges with comfortable shake margin and stays within 4096 px', () => {
    const g = stage.layers.ground!;
    expect(g.x).toBeLessThanOrEqual(-MAX_SHAKE);
    expect(g.x + g.w).toBeGreaterThanOrEqual(WORLD_WIDTH + MAX_SHAKE);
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

test('stage:art jobs never read from each other in a cycle', () => {
  // the same refs `scripts/stage-art.ts` waits on: `stage/art/<piece>.webp` and `extend:<piece>:`
  const reads = new Map(
    jobs.map((j) => [
      j.name,
      j.refs.flatMap((r) => {
        const m = r.match(/^stage\/art\/([\w-]+)\.webp$/) ?? r.match(/^extend:([\w-]+):/);
        return m && jobs.some((o) => o.name === m[1]) ? [m[1]!] : [];
      }),
    ]),
  );
  const visit = (name: string, path: string[]): void => {
    expect(path).not.toContain(name);
    for (const dep of reads.get(name)!) visit(dep, [...path, name]);
  };
  for (const j of jobs) visit(j.name, []);
});
