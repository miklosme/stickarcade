// What the bean's solver promises beyond the shared test in solve.test.ts.
//
// The shared test covers the joints that a part of the model starts or ends on. For the bean
// those are `belly` (the hinge of the two halves) and every shoulder, elbow, hand, hip, knee and
// foot; in s_bean_die, the feet on the frames where they are drawn. The body's other rig points
// (crown, base, back, front, hinge, the jaw tips, and the blobs of the burst) are outline points
// that two rigid halves cannot pass through. The tests below say what holds for them instead.
import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assets } from '../game/assets';
import beanRig from '../rig/characters/bean';
import model, { bodyOf } from './bean';
import { bakeAnimation, prepareModel } from './clip';

const { character, spec } = model;
const degrees = THREE.MathUtils.radToDeg;

async function rest() {
  const buffer = await Bun.file('blender/models/bean/bean-body.glb').arrayBuffer();
  return prepareModel((await new GLTFLoader().parseAsync(buffer, '')).scene, spec);
}
const rest0 = await rest();
const bake = async (name: string) => bakeAnimation(character, rest0, name, 'flat');

test('bean: the stand frame is the model as built, and bite frame 5 is the checked pose', async () => {
  const stand = bodyOf((await bake('s_bean_stand')).poses[0]!.joints);
  expect(degrees(stand.lean)).toBeCloseTo(0, 6);
  expect(stand.open).toBe(0);
  expect(stand.sx).toBeCloseTo(1, 6);
  expect(stand.sy).toBeCloseTo(1, 6);
  // MODELS.md: 18 degrees of forward lean and 55 degrees of opening, read off the same frame.
  const bite = bodyOf((await bake('s_bean_bite')).poses[5]!.joints);
  expect(Math.abs(degrees(-bite.lean) - 18)).toBeLessThan(1.5);
  expect(Math.abs(degrees(bite.open) - 55)).toBeLessThan(1.5);
});

test('bean: the mouth is open on bite frames 4 and 5 only', async () => {
  for (const name of ['s_bean_stand', 's_bean_run', 's_bean_bite'])
    (await bake(name)).poses.forEach((pose, frame) => {
      const open = name === 's_bean_bite' && (frame === 4 || frame === 5);
      expect(bodyOf(pose.joints).open > 0).toBe(open);
    });
});

test('bean: with the mouth closed, the scaled body ends within 4 px of crown, base, back and front', async () => {
  // The model's outline about the hinge, on the stand frame: the four points the rig names.
  const stand = (await bake('s_bean_stand')).poses[0]!.joints;
  const ends = ['crown', 'base', 'back', 'front'];
  const built = ends.map((id) => stand[id]!.clone().sub(stand.belly!).setZ(0));
  let worst = 0;
  for (const name of ['s_bean_run', 's_bean_bite'])
    for (const pose of (await bake(name)).poses) {
      const body = bodyOf(pose.joints);
      if (body.open > 0) continue;
      const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), body.lean);
      ends.forEach((id, i) => {
        const on = built[i]!.clone()
          .multiply(new THREE.Vector3(body.sx, body.sy, 1))
          .applyQuaternion(lean)
          .add(pose.joints.belly!);
        const at = pose.joints[id]!;
        worst = Math.max(worst, Math.hypot(on.x - at.x, on.y - at.y));
      });
    }
  // The worst is 3.5 px, on the chewing frames of the bite, where the drawn ball is not centred on `belly`.
  expect(worst).toBeLessThan(4);
});

test('bean: the death is an ink splash that lands, flattens and is gone by frame 15', async () => {
  // Posed through three.js's mixer on the real model, ink drops included.
  const buffer = await Bun.file('blender/models/bean/bean-body.glb').arrayBuffer();
  const root = (await new GLTFLoader().parseAsync(buffer, '')).scene;
  const rest = prepareModel(root, spec);
  const mixer = new THREE.AnimationMixer(root);
  const shown = (frame: number) => {
    action.time = frame;
    mixer.update(0);
    root.updateWorldMatrix(true, true);
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      const size = o.getWorldScale(new THREE.Vector3());
      if ((o as THREE.Mesh).isMesh && Math.min(size.x, size.y, size.z) > 0.01) meshes.push(o as THREE.Mesh);
    });
    return meshes;
  };
  const baked = bakeAnimation(character, rest, 's_bean_die', 'flat');
  expect(baked.count).toBe(18);
  let action = mixer.clipAction(baked.clip).play();
  let landed = false;
  for (let frame = 0; frame < baked.count; frame++) {
    const meshes = shown(frame);
    // Nothing goes under the ground.
    for (const mesh of meshes) expect(new THREE.Box3().setFromObject(mesh).min.y).toBeGreaterThan(-0.5);
    // The limbs burst with the body; the red inside of the mouth is hidden: the bean is ink.
    for (const mesh of meshes) expect(['rubber', 'eye']).toContain((mesh.material as THREE.Material).name);
    expect(meshes.some((m) => m.parent?.name.startsWith('nearUpperArm'))).toBe(false);
    // Ink drops are in the air on the first frames.
    if (frame === 1)
      expect(meshes.filter((m) => m.parent?.name.startsWith('ink')).length).toBeGreaterThan(20);
    // The upper half comes down dome up, its cut on the ground.
    const upper = root.getObjectByName('upperBody')!;
    const at = upper.getWorldPosition(new THREE.Vector3());
    if (Math.abs(at.y) < 1e-6) {
      landed = true;
      expect(
        new THREE.Vector3(0, 1, 0).applyQuaternion(upper.getWorldQuaternion(new THREE.Quaternion())).y,
      ).toBeGreaterThan(0.999);
    }
    // Everything is gone by frame 15.
    if (frame >= 15) expect(meshes).toEqual([]);
  }
  expect(landed).toBe(true);
  action.stop();

  // In every other animation the drops are hidden.
  const run = bakeAnimation(character, rest, 's_bean_run', 'flat');
  action = mixer.clipAction(run.clip).play();
  expect(shown(0).filter((m) => m.parent?.name.startsWith('ink'))).toEqual([]);
});

test('bean: the mud stain is not played by the model', () => {
  expect(Object.keys(character.rig.animations)).toEqual([
    's_bean_stand',
    's_bean_run',
    's_bean_bite',
    's_bean_die',
  ]);
  expect('s_bean_mud' in beanRig.rig.animations).toBe(true);
});

test('bean: the posed model is on its solved limb joints, at model length, feet never below ground', async () => {
  // The limbs are animated in 3D, not on the rig (`offRig`), so the shared test skips their joints.
  // Here the model itself is posed through three.js's mixer and checked against the solved joints.
  const buffer = await Bun.file('blender/models/bean/bean-body.glb').arrayBuffer();
  const root = (await new GLTFLoader().parseAsync(buffer, '')).scene;
  const rest = prepareModel(root, spec);
  const mixer = new THREE.AnimationMixer(root);
  let worst = 0;
  for (const name of ['s_bean_stand', 's_bean_run', 's_bean_bite']) {
    const baked = bakeAnimation(character, rest, name, 'flat');
    const action = mixer.clipAction(baked.clip).play();
    baked.poses.forEach((pose, frame) => {
      action.time = frame;
      mixer.update(0);
      root.updateWorldMatrix(true, true);
      for (const bone of rest.bones) {
        const start = root.getObjectByName(bone.spec.part)!.getWorldPosition(new THREE.Vector3());
        const end = root
          .getObjectByName(`${bone.spec.part}_stretch`)!
          .localToWorld(new THREE.Vector3(0, bone.length, 0));
        worst = Math.max(worst, start.distanceTo(pose.joints[bone.spec.from]!));
        worst = Math.max(worst, end.distanceTo(pose.joints[bone.spec.to]!));
        const stretch = pose.parts[bone.spec.part]!.stretch;
        // Arms keep the model's length; a planted leg may stretch a little to reach the ground.
        if (bone.spec.part.endsWith('Arm') || bone.spec.part.endsWith('Forearm'))
          expect(stretch).toBeCloseTo(1, 6);
        else {
          expect(stretch).toBeGreaterThan(1 - 1e-6);
          expect(stretch).toBeLessThan(1.3 + 1e-6);
        }
      }
      for (const side of ['near', 'far']) expect(pose.joints[`${side}Foot`]!.y).toBeGreaterThan(1.4 - 1e-6);
    });
    action.stop();
    mixer.uncacheClip(baked.clip);
  }
  expect(worst).toBeLessThan(0.01);
});

test('bean: standing, both feet are on the ground; running, each lands in front on its footfall', async () => {
  const stand = (await bake('s_bean_stand')).poses[0]!.joints;
  for (const side of ['near', 'far']) expect(stand[`${side}Foot`]!.y).toBeCloseTo(1.4, 6);
  const run = (await bake('s_bean_run')).poses;
  for (const [side, frame] of [
    ['near', 12],
    ['far', 5],
  ] as const) {
    const j = run[frame]!.joints;
    expect(j[`${side}Foot`]!.x).toBeGreaterThan(j[`${side}Hip`]!.x + 2);
  }
});
