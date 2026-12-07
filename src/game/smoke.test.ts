import { describe, expect, test } from 'bun:test';
import { GROUND } from './assets';
import { emitSmokeActor, isSmokeSprite, type SmokeActorInput, type SmokeParticle } from './smoke';

function makeSmoke(overrides: Partial<SmokeActorInput> = {}): SmokeActorInput {
  return {
    id: 42,
    sprite: 's_smoke_bordered',
    x: 1150,
    y: GROUND - 50,
    sx: 1,
    sy: 1,
    angle: 135,
    frame: 3,
    alpha: 1,
    color: 0xffffff,
    ...overrides,
  };
}

describe('smoke particle system', () => {
  test('recognizes only the Original smoke sprites', () => {
    expect(isSmokeSprite('s_smoke')).toBe(true);
    expect(isSmokeSprite('s_smoke_bordered')).toBe(true);
    expect(isSmokeSprite('s_plank')).toBe(false);
    expect(isSmokeSprite('s_bean_mud')).toBe(false);
  });

  test('emitSmokeActor is pure and deterministic across repeated calls', () => {
    const actor = makeSmoke({ id: 101, sprite: 's_smoke', frame: 2.8, angle: 217 });
    const first: SmokeParticle[] = [];
    const second: SmokeParticle[] = [];
    emitSmokeActor(actor, 574, first);
    emitSmokeActor(actor, 574, second);

    expect(first.length).toBeGreaterThan(8);
    expect(second).toEqual(first);

    // Different actor ids yield distinct particle layouts.
    const other: SmokeParticle[] = [];
    emitSmokeActor({ ...actor, id: 102 }, 574, other);
    expect(other).not.toEqual(first);
  });

  test('particles billow, rise, turn, and dissipate within the Original frame lifetime', () => {
    const early: SmokeParticle[] = [];
    const mid: SmokeParticle[] = [];
    const late: SmokeParticle[] = [];
    const expired: SmokeParticle[] = [];

    const base = makeSmoke({ id: 77, sprite: 's_smoke_bordered', y: GROUND - 70 });
    emitSmokeActor({ ...base, frame: 0.4 }, 574, early);
    emitSmokeActor({ ...base, frame: 5.5 }, 574, mid);
    emitSmokeActor({ ...base, frame: 15.5 }, 574, late);
    emitSmokeActor({ ...base, frame: 18 }, 574, expired);

    expect(early.length).toBeGreaterThan(0);
    expect(mid.length).toBeGreaterThan(0);
    expect(late.length).toBeGreaterThan(0);
    expect(late.length).toBeLessThan(mid.length);
    expect(expired.length).toBe(0);

    const avgY = (ps: SmokeParticle[]) => ps.reduce((s, p) => s + p.y, 0) / ps.length;
    const maxR = (ps: SmokeParticle[]) => Math.max(...ps.map((p) => p.radius));
    // Buoyant rise: screen Y decreases (moves up) as the smoke ages.
    expect(avgY(mid)).toBeLessThan(avgY(early));
    expect(avgY(late)).toBeLessThan(avgY(mid));
    // Shrink toward dissipation: late puffs are noticeably smaller than peak billows.
    expect(maxR(late)).toBeLessThan(maxR(mid));
    // Rotation changes over time for the same particle.
    expect(mid[0]!.rot).not.toBe(early[0]!.rot);
  });

  test('respects s_smoke origin offset, ground cushion, and invisible states', () => {
    const zeroAlpha: SmokeParticle[] = [];
    emitSmokeActor(makeSmoke({ alpha: 0 }), 574, zeroAlpha);
    expect(zeroAlpha.length).toBe(0);

    const sSmokeExpired: SmokeParticle[] = [];
    emitSmokeActor(makeSmoke({ sprite: 's_smoke', frame: 13 }), 574, sSmokeExpired);
    expect(sSmokeExpired.length).toBe(0);

    // s_smoke at angle 0 has origin (0,0) on 100x100, shifting visual center by (+50, +50).
    const bordered: SmokeParticle[] = [];
    const plain: SmokeParticle[] = [];
    emitSmokeActor(makeSmoke({ id: 5, sprite: 's_smoke_bordered', angle: 0, frame: 2 }), 574, bordered);
    emitSmokeActor(makeSmoke({ id: 5, sprite: 's_smoke', angle: 0, frame: 2 }), 574, plain);
    const avgX = (ps: SmokeParticle[]) => ps.reduce((s, p) => s + p.x, 0) / ps.length;
    expect(avgX(plain) - avgX(bordered)).toBeGreaterThan(35);

    // Low smoke spawned right at ground level stays cushioned near the grass line.
    const low: SmokeParticle[] = [];
    emitSmokeActor(makeSmoke({ y: GROUND, frame: 3 }), 574, low);
    for (const p of low) {
      expect(p.y).toBeLessThan(GROUND + 12);
    }
  });
});
