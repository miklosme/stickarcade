import { describe, expect, test } from 'bun:test';
import { GROUND } from './assets';
import {
  emitMudActor,
  isMudSprite,
  MUD_BAND_BOTTOM,
  MUD_BAND_TOP,
  type MudActorInput,
  type MudParticle,
} from './mud';

function makeMud(overrides: Partial<MudActorInput> = {}): MudActorInput {
  return {
    id: 42,
    sprite: 's_bean_mud',
    x: 930,
    y: GROUND,
    sx: 1,
    sy: 1,
    frame: 10,
    alpha: 1,
    color: 0xffffff,
    ...overrides,
  };
}

describe('bean ground splash particle system', () => {
  test('is deterministic for the same actor state and varies across actor ids', () => {
    const a: MudParticle[] = [];
    const b: MudParticle[] = [];
    const other: MudParticle[] = [];

    emitMudActor(makeMud({ id: 16, frame: 5 }), 574, a);
    emitMudActor(makeMud({ id: 16, frame: 5 }), 574, b);
    emitMudActor(makeMud({ id: 17, frame: 5 }), 574, other);

    expect(a.length).toBeGreaterThan(15);
    expect(a).toEqual(b);
    expect(other).not.toEqual(a);
  });

  test('grows across frames 0..10 within the s_bean_mud footprint and extends drips downward', () => {
    const f0: MudParticle[] = [];
    const f2: MudParticle[] = [];
    const f5: MudParticle[] = [];
    const f10: MudParticle[] = [];

    const base = makeMud({ id: 77, x: 930 });
    emitMudActor({ ...base, frame: 0 }, 574, f0);
    emitMudActor({ ...base, frame: 2 }, 574, f2);
    emitMudActor({ ...base, frame: 5 }, 574, f5);
    emitMudActor({ ...base, frame: 10 }, 574, f10);

    expect(f0.length).toBeGreaterThan(0);
    expect(f2.length).toBeGreaterThan(f0.length);
    expect(f10.length).toBeGreaterThan(f2.length);

    const originX = 930 - 574;
    const minX = Math.min(...f10.map((p) => p.x));
    const maxX = Math.max(...f10.map((p) => p.x));
    // Matches Original s_bean_mud horizontal footprint (roughly relX in [-115, +12] for sx = +1).
    expect(minX - originX).toBeLessThan(-90);
    expect(minX - originX).toBeGreaterThan(-125);
    expect(maxX - originX).toBeGreaterThan(-10);
    expect(maxX - originX).toBeLessThan(20);

    // Settled particles stay within the grass band (standing blades to hanging grass tufts).
    for (const p of f10) {
      expect(p.y).toBeGreaterThanOrEqual(MUD_BAND_TOP);
      expect(p.y).toBeLessThanOrEqual(MUD_BAND_BOTTOM);
    }

    // Radial spatter has mostly-sideways streaks and at most 3 short drips (no repeating vertical row).
    const streaks = f10.filter((p) => p.kind === 'streak');
    const drips = f10.filter((p) => p.kind === 'drip');
    expect(streaks.length).toBeGreaterThan(6);
    expect(drips.length).toBeGreaterThan(0);
    expect(drips.length).toBeLessThanOrEqual(3);

    // Drips elongate downward as frames advance from early to late.
    const maxDripY = (ps: MudParticle[]) => {
      const ds = ps.filter((p) => p.kind === 'drip');
      return ds.length ? Math.max(...ds.map((p) => p.y + p.ry)) : 0;
    };
    expect(maxDripY(f5)).toBeGreaterThan(maxDripY(f2));
    expect(maxDripY(f10)).toBeGreaterThanOrEqual(maxDripY(f5));
  });

  test('mirrors horizontally when sx = -1 and skips invisible or non-mud actors', () => {
    const right: MudParticle[] = [];
    const left: MudParticle[] = [];
    const originX = 930 - 574;

    emitMudActor(makeMud({ id: 25, x: 930, sx: 1, frame: 8 }), 574, right);
    emitMudActor(makeMud({ id: 25, x: 930, sx: -1, frame: 8 }), 574, left);

    expect(left.length).toBe(right.length);
    for (let i = 0; i < right.length; i++) {
      expect(left[i]!.x - originX).toBeCloseTo(-(right[i]!.x - originX), 5);
      expect(left[i]!.y).toBeCloseTo(right[i]!.y, 5);
    }

    const empty: MudParticle[] = [];
    emitMudActor(makeMud({ alpha: 0 }), 574, empty);
    emitMudActor(makeMud({ sx: 0 }), 574, empty);
    emitMudActor(makeMud({ sprite: 's_smoke' }), 574, empty);
    expect(empty.length).toBe(0);
    expect(isMudSprite('s_bean_mud')).toBe(true);
    expect(isMudSprite('s_bean_die')).toBe(false);
  });
});
