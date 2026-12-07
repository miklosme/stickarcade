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

  test('render-only prop motion is deterministic, bounded, and continuous across pulse wrap', () => {
    const g = new Game();
    const hp = g.create('hp', 1000, GROUND - 80, 's_powerup_hp');
    const hpDef = CAST_PROPS.find((p) => p.sprite === 's_powerup_hp')!;

    // Determinism: same state gives identical pose
    hp.pulse = 120;
    const a = hpDef.pose(hp, 42);
    const b = hpDef.pose(hp, 42);
    expect(a).toEqual(b);

    // Staged default (pulse=0, tick=0) shows a clear non-zero three-quarter turn
    hp.pulse = 0;
    for (const prop of CAST_PROPS) {
      const staged = prop.pose(hp, 0);
      expect(Math.abs(staged.yaw)).toBeGreaterThan(0.22); // > ~12.5 deg
      expect(Math.abs(staged.yaw)).toBeLessThan(0.45); // < ~26 deg (stays inside sprite outline)
    }

    // Continuity across engine's pulse wrap (356 -> 0 on next tick)
    hp.pulse = 356;
    const before = floatPhase(hp, 100);
    hp.pulse = 0;
    const after = floatPhase(hp, 101);
    const step = (after - before + Math.PI * 4) % (Math.PI * 2);
    // Expected step per tick: 4 deg (pulse) + 2 deg (tick) = 6 deg = pi/30
    expect(step).toBeCloseTo(Math.PI / 30, 6);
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
