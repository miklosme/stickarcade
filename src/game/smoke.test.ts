import { describe, expect, test } from 'bun:test';
import * as THREE from 'three';
import { GROUND } from './assets';
import {
  emitSmokeActor,
  smokeOutlinePx,
  SmokeRenderer,
  type SmokeActorInput,
  type SmokeParticle,
} from './smoke';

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

  test('flushSegment emits an expanded outline pass behind all fills for both smoke sprites', () => {
    const renderer = new SmokeRenderer();
    renderer.begin();
    const a1 = makeSmoke({ id: 10, sprite: 's_smoke_bordered', frame: 3 });
    const a2 = makeSmoke({ id: 11, sprite: 's_smoke', frame: 3 });
    const emitted: SmokeParticle[] = [];
    emitSmokeActor(a1, 574, emitted);
    emitSmokeActor(a2, 574, emitted);
    renderer.addActorAt(a1, a1.x - 574);
    renderer.addActorAt(a2, a2.x - 574);

    const range = renderer.flushSegment();
    expect(range).not.toBeNull();
    // Each particle produces 2 quads (outline + fill) = 12 indices.
    expect(range!.start).toBe(0);
    expect(range!.count).toBe(emitted.length * 12);

    const mesh = (renderer as unknown as { mesh: THREE.Mesh }).mesh;
    const uvAttr = mesh.geometry.getAttribute('aUv') as THREE.BufferAttribute;
    const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const n = emitted.length;

    // First n quads are outline pass (outlineSdf > 0), next n quads are fill pass (outlineSdf == 0),
    // and each outline quad spans strictly wider than its matching fill quad.
    for (let i = 0; i < n; i++) {
      const outVert = i * 4;
      const fillVert = (n + i) * 4;
      expect(uvAttr.getW(outVert)).toBeGreaterThan(0);
      expect(uvAttr.getW(fillVert)).toBe(0);
      const outWidth = posAttr.getX(outVert + 1) - posAttr.getX(outVert);
      const fillWidth = posAttr.getX(fillVert + 1) - posAttr.getX(fillVert);
      expect(outWidth).toBeGreaterThan(fillWidth);
    }

    // Contour width stays within DESIGN.md bounds (<= 2 game px) and tapers smoothly for tiny wisps.
    expect(smokeOutlinePx(20)).toBeGreaterThanOrEqual(1.2);
    expect(smokeOutlinePx(20)).toBeLessThanOrEqual(2.0);
    expect(smokeOutlinePx(2)).toBeLessThan(smokeOutlinePx(20));

    renderer.dispose();
  });
});
