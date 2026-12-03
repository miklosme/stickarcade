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

test('octopus: the standing frame is the model as it was built', async () => {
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
