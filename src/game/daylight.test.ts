import { describe, expect, test } from 'bun:test';
import { GROUND, HZ, VIEW_WIDTH } from './assets';
import { DAY_CYCLE, daylightAt, returnLight, runHour, SkyClock } from './daylight';
import { Game } from './engine';
import { glintSlide, glowLights, sunAt, sunDirection, treeShadeUv } from './light';
import { Scoreboard } from './scores';
import { stageBack } from './stage';

const width = VIEW_WIDTH;
const game = () => new Game(width, new Scoreboard(), () => 0.5);

describe('the Stage clock', () => {
  test('one revolution takes the configured number of unpaused minutes', () => {
    expect(DAY_CYCLE.minutes).toBe(12);
    for (const minutes of [0.5, 12, 45]) {
      const ticks = HZ * minutes * 60;
      expect(runHour(ticks, minutes)).toBeCloseTo(DAY_CYCLE.startHour);
      expect(runHour(ticks / 4, minutes)).toBeCloseTo((DAY_CYCLE.startHour + 6) % 24);
    }
    expect(() => runHour(1, 0)).toThrow(RangeError);
  });

  test('the painted disc is the start of play, independent of how long the menu waited', () => {
    const clock = new SkyClock();
    const g = game();
    const menu = clock.update(g);
    expect(menu).toMatchObject({ ...sunAt(width), menu: 1, paintedSky: 1 });
    g.tickCount = 3117;
    expect(clock.update(g)).toEqual(menu);
    g.start();
    expect(clock.update(g)).toEqual(menu);
    g.tickCount += HZ;
    const playing = clock.update(g);
    expect(playing.hour).toBeCloseTo(runHour(HZ));
    expect(playing.menu).toBe(0);
    g.paused = true;
    g.tick();
    expect(clock.update(g)).toEqual(playing);
  });

  test('night crosses midnight and both horizons fade out before the light changes sides', () => {
    for (const hour of [22, 23, 0, 1.5, 4.99]) {
      expect(daylightAt(width, hour)).toMatchObject({ moon: true, night: 1 });
    }
    for (const hour of [5, 13, 21.99]) expect(daylightAt(width, hour).moon).toBe(false);
    for (const h of [5, 22]) {
      const a = daylightAt(width, h - 0.0001),
        b = daylightAt(width, h + 0.0001);
      expect(a.strength).toBe(0);
      expect(b.strength).toBe(0);
      expect(sunDirection(350, GROUND, width, a)).toEqual(sunDirection(350, GROUND, width, b));
      expect(glintSlide(500, GROUND, width, a)).toEqual(glintSlide(500, GROUND, width, b));
    }
    expect(daylightAt(width, 0)).toEqual(daylightAt(width, 24));
  });

  test('the Trees, Wheel and Cast follow the same moving light', () => {
    const a = daylightAt(width, 9),
      b = daylightAt(width, 18);
    const offset = (sky: typeof a) => {
      const tower = stageBack(574, width, 0, sky).find((d) => d.name === 'tower')!;
      return tower.shadow!.x - tower.x;
    };
    expect(offset(a)).toBeGreaterThan(0);
    expect(offset(b)).toBeLessThan(0);
    expect(treeShadeUv(574, width, 0, a).bx).not.toBe(treeShadeUv(574, width, 0, b).bx);
    expect(sunDirection(425, GROUND, width, a)[0]).toBeLessThan(0);
    expect(sunDirection(425, GROUND, width, b)[0]).toBeGreaterThan(0);
  });

  test('the aurora fades in strictly above the threshold and belongs to one run', () => {
    const g = game(),
      clock = new SkyClock();
    g.start();
    g.score = 100_000;
    g.tickCount = 6300;
    expect(clock.update(g).aurora).toBe(0);
    g.score++;
    expect(clock.update(g).aurora).toBe(0);
    g.tickCount += HZ;
    expect(clock.update(g).aurora).toBeGreaterThan(0);
    g.tickCount += 2 * HZ;
    expect(clock.update(g).aurora).toBe(1);
    g.reset();
    expect(clock.update(g).aurora).toBe(0);
  });

  test('uncollected pick-ups leave the strong pool of light for the activated Stickman', () => {
    const g = game();
    g.create('hp', 900, GROUND - 75);
    g.create('bonus', 1000, GROUND - 75);
    g.create('shield', 1100, GROUND - 75);
    g.player.visible = true;
    g.shield = 180;
    const [active, ...floating] = glowLights(g);
    expect(active?.source).toBe(g.player);
    expect(floating).toHaveLength(3);
    for (const l of floating) {
      expect(Math.max(...l.color)).toBeLessThan(Math.max(...active!.color) / 7);
      expect(l.radius).toBeLessThan(active!.radius);
    }
  });
});

describe('Scoreboard exit', () => {
  test('returns from a finished run across the tick reset, easing the grey away', () => {
    const g = game(),
      clock = new SkyClock();
    g.start();
    g.tickCount = 6300;
    g.mode = 'scores';
    g.grayscale = 1;
    const last = clock.update(g);
    g.backFromScores();
    expect(clock.update(g)).toEqual(last);
    g.tickCount += HZ;
    expect(clock.update(g).gray).toBe(0);
    g.tickCount += HZ * 3;
    expect(clock.update(g)).toMatchObject({ hour: DAY_CYCLE.startHour, menu: 1, gray: 0 });
  });

  test('sweeps forward, slows into the menu and stays there', () => {
    for (const hour of [0, 6, 12, 17.625, 21.9]) {
      const from = daylightAt(width, hour);
      let prev = from;
      for (let i = 1; i <= 4 * HZ; i++) {
        const frame = returnLight(width, from, i / HZ);
        expect((frame.hour - prev.hour + 24) % 24).toBeLessThan(1);
        expect(frame.flare).toBeGreaterThanOrEqual(0);
        prev = frame;
      }
      expect(prev.hour).toBeCloseTo(DAY_CYCLE.startHour);
      expect(prev.paintedSky).toBe(1);
    }
  });

  test('reduced motion skips the sweep and a new game can start during it', () => {
    for (const reduced of [true, false]) {
      const clock = new SkyClock(reduced);
      const g = game();
      g.showScores();
      clock.update(g);
      g.backFromScores();
      clock.update(g);
      g.tickCount += HZ;
      expect(clock.update(g).menu).toBe(reduced ? 1 : 0);
      g.start();
      clock.update(g);
      g.tickCount += 4 * HZ;
      expect(clock.update(g)).toMatchObject({ hour: runHour(4 * HZ), menu: 0, gray: 0 });
    }
  });
});
