// What the shared test (solve.test.ts) does not cover for the octopus. That test checks that the
// dome's base and crown, the eyes and every tentacle joint are on the rig's points on every frame.
import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { glbLoader } from '../../scripts/glb-loader';
import { bakeAnimation, clipTime, prepareModel } from './clip';
import model, { section } from './octopus';

async function load() {
  const glb = async (part: string) =>
    (
      await glbLoader().parseAsync(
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
      root.updateMatrixWorld(true);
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
      // The solver maps the sprite's half-pixel origin to the model's whole-pixel origin.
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

test('octopus: the skin keeps its width through the sharp bend in the attack', async () => {
  await everyFrame((root, name, frame, joints) => {
    if (name !== 's_oct_attack' || (frame !== 11 && frame !== 12)) return;
    const mesh = root.getObjectByName('tentacle') as THREE.SkinnedMesh;
    mesh.computeBoundingSphere();
    // Raycast the actual skinned surface on both sides of the middle joint.
    // The supplied tentacle has a radius of about 6.8 game px at half height.
    const center = joints.tentacle3!;
    const across = joints
      .tentacle4!.clone()
      .sub(joints.tentacle2!)
      .cross(new THREE.Vector3(0, 0, 1))
      .normalize();
    for (const sign of [-1, 1]) {
      const start = center.clone().addScaledVector(across, sign * 9);
      const ray = new THREE.Raycaster(start, across.clone().multiplyScalar(-sign));
      const hit = ray.intersectObject(mesh, false)[0]!;
      const radius = hit.point.distanceTo(center);
      expect(radius).toBeGreaterThan(6.25);
      expect(radius).toBeLessThan(7.5);
    }
  });
});

test('octopus: every shown eye sits on the dome surface and keeps the rig point when inside it', async () => {
  // Check against the actual triangle surface with independent rays.
  const ray = new THREE.Raycaster();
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
      const rig = joints[eyeName]!;
      const radial = new THREE.Vector3(local.x, 0, local.z).normalize();
      const direction = radial.transformDirection(dome.matrixWorld);
      ray.set(world.clone().addScaledVector(direction, 100), direction.negate());
      const hit = ray.intersectObject(dome, false)[0]!;
      worstSurface = Math.max(worstSurface, hit.point.distanceTo(world));

      ray.set(new THREE.Vector3(rig.x, rig.y, 100), new THREE.Vector3(0, 0, -1));
      if (ray.intersectObject(dome, false).length) {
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
