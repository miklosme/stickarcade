import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeAnimation, prepareModel } from './clip';
import skeleton from './skeleton';
import { forEachSkeletonPiece, SkeletonDebris } from './skeleton-debris';

async function launch() {
  const part = async (name: string) => {
    const bytes = await Bun.file(`blender/models/skeleton/skeleton-${name}.glb`).arrayBuffer();
    return (await new GLTFLoader().parseAsync(bytes, '')).scene;
  };
  const root = await part('body');
  for (const gear of ['shield', 'sword']) root.getObjectByName('socket_' + gear)!.add(await part(gear));
  const rest = prepareModel(root, skeleton.spec);
  const baked = bakeAnimation(skeleton.character, rest, 's_skeleton_die', 'flat');
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(baked.clip).play();
  mixer.update(0);
  return root;
}

test('skeleton debris: each death splits the posed model independently, even on a shared mirrored instance', async () => {
  const root = await launch();
  const wrapper = new THREE.Group();
  wrapper.add(root);
  wrapper.position.set(213, -380, 0);
  wrapper.scale.x = -1;
  const debris = new SkeletonDebris(root);
  wrapper.position.set(0, 0, 0);
  wrapper.scale.x = 1;
  const snapshot = () => {
    wrapper.updateMatrixWorld(true);
    const out: Record<string, number[]> = {};
    root.traverseVisible((node) => {
      if ((node as THREE.Mesh).isMesh && node.name !== 'neck_shape')
        out[node.name] = node.matrixWorld.toArray();
    });
    return out;
  };
  const initial = snapshot();
  debris.apply(71, 0);
  const atStart = snapshot();
  for (const [part, matrix] of Object.entries(initial))
    matrix.forEach((v, i) => expect(atStart[part]![i]).toBeCloseTo(v, 5));
  debris.restore();

  const sample = (seed: number) => {
    debris.apply(seed, 3.25);
    const shot = snapshot();
    debris.restore();
    return shot;
  };
  const first = sample(71);
  const second = sample(72);
  for (const part of Object.keys(initial)) expect(first[part]).not.toEqual(second[part]!);
  expect(sample(71)).toEqual(first);
  expect(snapshot()).toEqual(initial);
  debris.apply(71, 27);
  expect(snapshot()).toEqual({});
  debris.restore();
  expect(snapshot()).toEqual(initial);
});

test('skeleton debris: every piece falls, bounces and clears the grass before the actor expires', () => {
  for (const seed of [0, 1, 268, 7659]) {
    const tracks: number[][] = [];
    for (let frame = 0; frame <= 27; frame += 0.125) {
      forEachSkeletonPiece(seed, frame, (x, y, width, height, index) => {
        (tracks[index] ??= []).push(y - height);
        expect(Math.abs(x) + width).toBeLessThan(200);
      });
    }
    expect(tracks).toHaveLength(16);
    for (const track of tracks) {
      expect(track.length).toBeLessThan(27 * 8);
      expect(Math.max(...track)).toBeGreaterThan(0);
      expect(track.at(-1)).toBeCloseTo(0, 5);
      // The first landing is followed by a short hop, then the part rests.
      expect(track.some((height, i) => height < track[i - 1]! && height < track[i + 1]!)).toBe(true);
    }
  }
});
