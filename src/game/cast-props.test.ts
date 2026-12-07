import { describe, expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GROUND } from './assets';
import { CAST_PROPS, floatPhase } from './cast-props';
import type { CastLibrary, PreparedModel } from './cast';
import { Game } from './engine';
import { collectShadows } from './shadow';

async function loadGlbBounds(id: string) {
  const leaf = id.split('/').pop()!;
  const buf = await Bun.file(`blender/${id}/${leaf}-body.glb`).arrayBuffer();
  const scene = (await new GLTFLoader().parseAsync(buf, '')).scene;
  scene.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return { scene, box, size, center };
}

describe('3D power-up props', () => {
  test('all four power-up GLBs load with real 3D depth and match Original sprite bounds', async () => {
    // Expected (width, height, minDepth, centerX, centerY) in game pixels around sprite origin.
    const expected: Record<string, { w: number; h: number; minD: number; cx: number; cy: number }> = {
      'models/powerup-hp': { w: 59, h: 60, minD: 20, cx: 0, cy: 0 },
      'models/powerup-shield': { w: 88, h: 46, minD: 14, cx: 0, cy: -6 },
      'models/powerup-bonus': { w: 35, h: 51, minD: 14, cx: 1, cy: -2 },
      'models/powerup-wheel': { w: 98, h: 98, minD: 15, cx: 0, cy: 0 },
    };

    for (const prop of CAST_PROPS) {
      const { size, center } = await loadGlbBounds(prop.id);
      const exp = expected[prop.id]!;
      expect(Math.abs(size.x - exp.w)).toBeLessThanOrEqual(3);
      expect(Math.abs(size.y - exp.h)).toBeLessThanOrEqual(3);
      expect(size.z).toBeGreaterThanOrEqual(exp.minD);
      expect(Math.abs(center.x - exp.cx)).toBeLessThanOrEqual(2.5);
      expect(Math.abs(center.y - exp.cy)).toBeLessThanOrEqual(2.5);
    }
  });

  test('render-only prop motion is bounded and does not snap when a pick-up is collected', () => {
    const g = new Game();
    const hp = g.create('hp', 1000, GROUND - 80, 's_powerup_hp');

    // Floating pick-ups show a clear non-zero three-quarter turn at tick 0; the saw wheel faces
    // the camera flat (zero yaw and pitch) and spins purely around its Z axle.
    for (const prop of CAST_PROPS) {
      const staged = prop.pose(hp, 0);
      if (prop.sprite === 's_powerup_wheel') {
        expect(staged.yaw).toBe(0);
        expect(staged.pitch).toBe(0);
        for (const tick of [10, 24, 36]) {
          expect(prop.pose(hp, tick)).toEqual({ yaw: 0, pitch: 0 });
        }
      } else {
        expect(Math.abs(staged.yaw)).toBeGreaterThan(0.22); // > ~12.5 deg
        expect(Math.abs(staged.yaw)).toBeLessThan(0.45); // < ~26 deg (stays inside sprite outline)
      }
    }

    // 6 deg per tick, whatever the actor's pulse is
    expect(floatPhase(101) - floatPhase(100)).toBeCloseTo(Math.PI / 30, 6);

    // Collecting a pick-up swaps it for a `fade` actor whose pulse restarts at 0: the pose on the
    // next tick must continue from the same angle.
    const hpDef = CAST_PROPS.find((p) => p.sprite === 's_powerup_hp')!;
    hp.pulse = 120;
    const before = hpDef.pose(hp, 100);
    const fade = g.create('fade', hp.x, hp.y, 's_powerup_hp');
    fade.pulse = 0;
    const after = hpDef.pose(fade, 101);
    expect(Math.abs(after.yaw - before.yaw)).toBeLessThan(0.04);
    expect(Math.abs(after.pitch - before.pitch)).toBeLessThan(0.01);
  });

  test('contact shadows cover saw wheel and skip floating rigid pick-ups', () => {
    const g = new Game();
    g.create('hp', 900, GROUND - 80, 's_powerup_hp');
    g.create('shield', 960, GROUND - 80, 's_powerup_shield');
    g.create('bonus', 1020, GROUND - 80, 's_powerup_bonus');
    const wheel = g.create('wheel', 1080, GROUND - 45, 's_powerup_wheel');

    const bySprite = new Map<string, { model: PreparedModel; anim: null }>();
    for (const prop of CAST_PROPS) {
      const model: PreparedModel = {
        id: prop.id,
        template: new THREE.Group(),
        spec: null,
        prop,
        clips: new Map(),
        groundClip: false,
        matrixNodes: [],
      };
      bySprite.set(prop.sprite, { model, anim: null });
    }
    const lib: CastLibrary = { models: new Map(), bySprite, dispose() {} };
    const shadows = collectShadows(g, lib);
    expect(shadows.length).toBe(1);
    expect(Math.abs(shadows[0]!.cx - ((wheel.x | 0) - g.viewX - 2))).toBeLessThan(3);
  });
});
