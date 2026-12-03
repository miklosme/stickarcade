// The solver's promise: seen from the game camera, the posed model passes through the reviewed
// rig points on every frame. Checked on the real GLB, through three.js's own mixer.
import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assets } from '../game/assets';
import { bakeAnimation, clipTime, prepareModel } from './clip';
import { animated } from './index';
import type { DepthMode, Rest } from './solve';

async function load(id: string) {
  const name = id.split('/').pop()!;
  const buffer = await Bun.file(`blender/${id}/${name}-body.glb`).arrayBuffer();
  const scene = (await new GLTFLoader().parseAsync(buffer, '')).scene;
  // A model whose spec drives a part of another GLB (the octopus's tentacle) gets it on its socket.
  for (const part of animated[id]?.gear ?? []) {
    const gear = await Bun.file(`blender/${id}/${name}-${part}.glb`).arrayBuffer();
    scene.getObjectByName(`socket_${part}`)!.add((await new GLTFLoader().parseAsync(gear, '')).scene);
  }
  return scene;
}

/** Where a rig joint is on the model: the origin of the part that starts there, or a bone's far end. */
function jointOnModel(root: THREE.Object3D, rest: Rest, joint: string) {
  const { spec } = rest;
  const extra = spec.extra?.locate?.(root, joint);
  if (extra) return extra;
  const starts = spec.root.joint === joint ? spec.root.part : spec.bones.find((b) => b.from === joint)?.part;
  if (starts) return root.getObjectByName(starts)!.getWorldPosition(new THREE.Vector3());
  const bone = rest.bones.find((b) => b.spec.to === joint);
  if (!bone) return undefined;
  // The far end is on the stretched mesh, not on the joint node.
  const stretch = root.getObjectByName(`${bone.spec.part}_stretch`)!;
  return stretch.localToWorld(new THREE.Vector3(0, bone.length, 0));
}

for (const [id, { character, spec, offRig }] of Object.entries(animated))
  for (const mode of ['flat', 'foreshorten'] as DepthMode[])
    test(`${character.id} (${mode}): the model passes through the rig points on every frame`, async () => {
      const root = await load(id);
      const rest = prepareModel(root, spec);
      const mixer = new THREE.AnimationMixer(root);
      let worst = 0;
      for (const name of Object.keys(character.rig.animations)) {
        const baked = bakeAnimation(character, rest, name, mode);
        const sprite = assets.sprites[name]!;
        const action = mixer.clipAction(baked.clip);
        action.play();
        for (let loop = 0; loop < baked.loops; loop++)
          for (let frame = 0; frame < baked.count; frame++) {
            action.time = clipTime(baked, frame, loop);
            mixer.update(0);
            root.updateWorldMatrix(true, true);
            const pose = baked.poses[loop * baked.count + frame]!;
            for (const [joint, at] of Object.entries(pose.joints)) {
              // A joint the model declares off the rig is checked by the model's own test instead.
              if (offRig?.includes(joint)) continue;
              const on = jointOnModel(root, rest, joint);
              if (!on) continue;
              // x and y are the drawing's; z is the solver's own choice.
              const [x, y] = character.rig.animations[name]![frame]![joint] ?? [NaN, NaN];
              // A held frame is played as the in-between (RigSpec.smooth), not as drawn.
              if (loop === 0 && !spec.smooth?.[name]?.held?.includes(frame)) {
                expect(at.x).toBeCloseTo(x + 0.5 - sprite.originX, 6);
                expect(at.y).toBeCloseTo(sprite.originY - y - 0.5, 6);
              }
              worst = Math.max(worst, on.distanceTo(at));
            }
          }
        action.stop();
        mixer.uncacheClip(baked.clip);
      }
      expect(worst).toBeLessThan(0.01);
    });

test('stickman: at rest the prepared model is the exported one', async () => {
  const { spec } = animated['models/stickman']!;
  const before = await load('models/stickman');
  const after = await load('models/stickman');
  prepareModel(after, spec);
  before.updateWorldMatrix(true, true);
  const meshes: THREE.Mesh[] = [];
  before.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh));
  expect(meshes.length).toBeGreaterThan(10);
  for (const mesh of meshes) {
    const twin = (after.getObjectByName(`${mesh.name}_shape`) ??
      after.getObjectByName(mesh.name)) as THREE.Mesh;
    const a = mesh.matrixWorld.elements,
      b = twin.matrixWorld.elements;
    for (let i = 0; i < 16; i++) expect(b[i]).toBeCloseTo(a[i]!, 4);
  }
});

test('stickman: the head is level and shows its face to the game camera', async () => {
  const { character, spec } = animated['models/stickman']!;
  const root = await load('models/stickman');
  const rest = prepareModel(root, spec);
  const mixer = new THREE.AnimationMixer(root);
  // Lying flat on the last frame of the death, the head must not have tipped over with the neck.
  const baked = bakeAnimation(character, rest, 's_stickman_die', 'flat');
  mixer.clipAction(baked.clip).play().time = baked.count - 1;
  mixer.update(0);
  root.updateWorldMatrix(true, true);
  const head = root.getObjectByName('head')!;
  const q = head.getWorldQuaternion(new THREE.Quaternion());
  // The opening of the head's shell is on its +X.
  const opening = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  expect(opening.z).toBeGreaterThan(0.98);
  expect(up.y).toBeCloseTo(1, 6);
});

test('stickman: a near-side limb that crosses the head passes in front of it', async () => {
  const { character, spec } = animated['models/stickman']!;
  const rest = prepareModel(await load('models/stickman'), spec);
  const ball = spec.clear![0]!;
  const moved: string[] = [];
  for (const mode of ['flat', 'foreshorten'] as DepthMode[])
    for (const name of Object.keys(character.rig.animations))
      bakeAnimation(character, rest, name, mode).poses.forEach((pose, frame) => {
        const head = pose.joints[ball.joint]!;
        if (mode === 'flat' && head.z < -0.01) moved.push(`${name} ${frame}: ${head.z.toFixed(1)}`);
        for (const bone of spec.bones.filter((b) => b.part.startsWith('near'))) {
          const a = pose.joints[bone.from]!,
            b = pose.joints[bone.to]!;
          for (let t = 0; t <= 1; t += 0.05) {
            const at = a.clone().lerp(b, t);
            const off = (at.x - head.x) ** 2 + (at.y - head.y) ** 2;
            if (off < ball.within ** 2)
              expect(at.z - head.z).toBeGreaterThan(Math.sqrt(ball.radius ** 2 - off) + 2);
          }
        }
      });
  // The frames where the head had to make room, and by how much.
  expect(moved).toMatchSnapshot();
});
