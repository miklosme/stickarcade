// What the shared test (solve.test.ts) does not cover for the octopus. That test checks that the
// dome's base and crown, the eyes and every tentacle joint are on the rig's points on every frame.
import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeAnimation, clipTime, prepareModel } from './clip';
import model, { section } from './octopus';

async function load() {
  const glb = async (part: string) =>
    (
      await new GLTFLoader().parseAsync(
        await Bun.file(`blender/models/octopus/octopus-${part}.glb`).arrayBuffer(),
        '',
      )
    ).scene;
  const root = await glb('body');
  root.getObjectByName('socket_tentacle')!.add(await glb('tentacle'));
  return root;
}

/** Calls `see` with the model posed on every frame of every animation. */
async function everyFrame(
  see: (root: THREE.Object3D, name: string, frame: number, joints: Record<string, THREE.Vector3>) => void,
) {
  const root = await load();
  const rest = prepareModel(root, model.spec);
  const mixer = new THREE.AnimationMixer(root);
  for (const name of Object.keys(model.character.rig.animations)) {
    const baked = bakeAnimation(model.character, rest, name, 'flat');
    const action = mixer.clipAction(baked.clip).play();
    for (let frame = 0; frame < baked.count; frame++) {
      action.time = clipTime(baked, frame, 0);
      mixer.update(0);
      root.updateWorldMatrix(true, true);
      see(root, name, frame, baked.poses[frame]!.joints);
    }
    action.stop();
    mixer.uncacheClip(baked.clip);
  }
}

test('octopus: the idle frame is the model as it was built', async () => {
  const built = await load();
  built.updateWorldMatrix(true, true);
  await everyFrame((root, name) => {
    if (name !== 's_oct_stand') return;
    for (const part of ['dome', 'nearEye', 'farEye']) {
      const a = built.getObjectByName(part)!.matrixWorld.elements,
        b = root.getObjectByName(part)!.matrixWorld.elements;
      // `base` is half a pixel from where the model has it, and the eyes a quarter.
      for (let i = 0; i < 16; i++) expect(Math.abs(b[i]! - a[i]!)).toBeLessThan(0.75);
    }
  });
});

test('octopus: the dome stays on the ground and near the rig’s half-height points', async () => {
  let worst = 0;
  await everyFrame((root, name, frame, joints) => {
    const dome = root.getObjectByName('dome')!;
    const m = dome.matrixWorld.elements;
    // The bottom is level: what is across the dome stays across it, in the game plane and in depth.
    expect(m[1]).toBe(0);
    expect(m[2]).toBe(0);
    // Round seen from above: as deep as it is wide.
    expect(m[10]).toBeCloseTo(m[0]!, 9);
    // The sunk frames show the top of the dome only; its half height is under the ground.
    if (name === 's_oct_create' && frame <= 46) return;
    // Tipped over, the rig's cross-section turns with the body and the model's stays level.
    if (name === 's_oct_die') return;
    for (const side of ['back', 'front'] as const) {
      const on = dome.localToWorld(new THREE.Vector3(...section[side], 0));
      worst = Math.max(worst, Math.hypot(on.x - joints[side]!.x, on.y - joints[side]!.y));
    }
  });
  // One matrix cannot bend the dome: where the rig's middle leaves the line from base to crown,
  // both sides are off by that much.
  expect(worst).toBeLessThan(4);
});

test('octopus: an eye that is drawn is on the near side of the dome, a hidden one is scaled away', async () => {
  const { frameMeta } = model.character.rig;
  await everyFrame((root, name, frame, joints) => {
    for (const eye of ['nearEye', 'farEye']) {
      const hidden = frameMeta?.[name]?.[frame]?.inferred?.includes(eye) ?? false;
      expect(root.getObjectByName(eye)!.scale.x).toBe(hidden ? 0 : 1);
      if (hidden) expect(joints[eye]!.z).toBeLessThanOrEqual(0);
      else expect(joints[eye]!.z).toBeGreaterThanOrEqual(0);
    }
  });
});

test('octopus: the tentacle shows only where the rig draws it', async () => {
  const shown: string[] = [];
  await everyFrame((root, name, frame) => {
    if (root.getObjectByName('tentacleRig')!.scale.x > 0) shown.push(`${name} ${frame}`);
  });
  expect(shown).toEqual(Array.from({ length: 21 }, (_, i) => `s_oct_attack ${i + 5}`));
});

test('octopus: every shown eye sits on the dome surface and keeps the rig point when inside it', async () => {
  const built = await load();
  const pos = (built.getObjectByName('dome') as THREE.Mesh).geometry.attributes.position!;
  const rings = new Map<number, number>();
  for (let i = 0; i < pos.count; i++) {
    const y = Math.round(pos.getY(i) * 100) / 100;
    rings.set(y, Math.max(rings.get(y) ?? 0, Math.hypot(pos.getX(i), pos.getZ(i))));
  }
  const table = [...rings].sort((a, b) => a[0] - b[0]);
  const radius = (y: number) => {
    if (y <= table[0]![0]) return table[0]![1];
    for (let i = 1; i < table.length; i++) {
      const [y1, r1] = table[i]!;
      if (y > y1) continue;
      const [y0, r0] = table[i - 1]!;
      return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
    }
    return 0;
  };

  let worstSurface = 0;
  let worstInBounds = 0;
  await everyFrame((root, _name, _frame, joints) => {
    const dome = root.getObjectByName('dome')!;
    const invDome = dome.matrixWorld.clone().invert();
    for (const eyeName of ['nearEye', 'farEye'] as const) {
      const eye = root.getObjectByName(eyeName)!;
      if (eye.scale.x < 0.5) continue;
      const world = eye.getWorldPosition(new THREE.Vector3());
      const local = world.clone().applyMatrix4(invDome);
      expect(local.y).toBeGreaterThanOrEqual(-1e-4);
      expect(local.y).toBeLessThanOrEqual(85 + 1e-4);
      const r = radius(Math.max(0, Math.min(local.y, 85)));
      worstSurface = Math.max(worstSurface, Math.abs(Math.hypot(local.x, local.z) - r));

      const rig = joints[eyeName]!;
      const rigLocal = rig.clone().applyMatrix4(invDome);
      if (rigLocal.y >= 0 && rigLocal.y <= 85 && Math.abs(rigLocal.x) <= radius(rigLocal.y)) {
        worstInBounds = Math.max(worstInBounds, Math.hypot(world.x - rig.x, world.y - rig.y));
      } else {
        expect(world.y).toBeCloseTo(rig.y, 4);
      }
    }
  });
  expect(worstSurface).toBeLessThan(0.01);
  expect(worstInBounds).toBeLessThan(0.01);
});

test('octopus: crown is exact when upright and the flat death puddle sits on the smear', async () => {
  let worstCrown = 0;
  let sawCollapsed = 0;
  await everyFrame((root, name, frame, joints) => {
    const dome = root.getObjectByName('dome')!;
    const top = dome.localToWorld(new THREE.Vector3(-0.5, 85, 0));
    if (joints.front!.y > joints.crown!.y) {
      sawCollapsed++;
      expect(`${name} ${frame}`).toBe('s_oct_die 5');
      // Peak leans halfway from front toward crown and clears the grass to match the smear's top.
      expect(top.x).toBeCloseTo((joints.crown!.x + joints.front!.x) / 2, 2);
      expect(top.y).toBeGreaterThan(joints.front!.y);
      const box = new THREE.Box3().setFromObject(dome);
      expect(box.max.y).toBeGreaterThan(14.5);
      // Above the grass (y = 9.5), the puddle spans the smear's ends without overshooting right.
      const inv = dome.matrixWorld.clone().invert();
      const y0 = new THREE.Vector3(0, 9.5, 0).applyMatrix4(inv).y;
      const m = dome.matrixWorld.elements;
      const cx = m[12]! + m[4]! * y0;
      const halfW = m[0]! * 33; // dome radius near y0 ≈ 55
      expect(cx - halfW).toBeGreaterThan(joints.crown!.x - 3);
      expect(cx - halfW).toBeLessThan(joints.crown!.x + 3);
      expect(cx + halfW).toBeLessThan(joints.base!.x + 20);
    } else {
      worstCrown = Math.max(worstCrown, top.distanceTo(joints.crown!));
    }
  });
  expect(sawCollapsed).toBe(1);
  expect(worstCrown).toBeLessThan(0.01);
});
