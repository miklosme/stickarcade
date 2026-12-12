// What the shared test (solve.test.ts) does not check for the sheep: the joints its spec declares
// off the rig, the mouth, the fleece's turn and the dead sheep. On the real GLBs, through the mixer.
import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeAnimation, clipTime, prepareModel } from './clip';
import sheep, { spec } from './sheep';
import type { DepthMode } from './solve';

const { character } = sheep;
const REST = character.rig.animations.s_sheep_run![1]!;
const LEGS = ['nearBack', 'farBack', 'nearFront', 'farFront'];
// The ears are part of the skull. The neck is a joint inside the fleece.
const CLOSED_MESHES = 2 * LEGS.length + 3; // upper/lower legs, fleece, skull, jaw

async function load() {
  const scene = async (part: string) => {
    const buffer = await Bun.file(`blender/models/sheep/sheep-${part}.glb`).arrayBuffer();
    return (await new GLTFLoader().parseAsync(buffer, '')).scene;
  };
  const root = await scene('body');
  root.getObjectByName('socket_fleece')!.add(await scene('fleece'));
  return root;
}

/** Calls `see` with the model posed on every frame of every animation. */
async function everyFrame(
  mode: DepthMode,
  see: (at: {
    name: string;
    frame: number;
    root: THREE.Object3D;
    joints: Record<string, THREE.Vector3>;
  }) => void,
) {
  const root = await load();
  const rest = prepareModel(root, spec);
  const mixer = new THREE.AnimationMixer(root);
  for (const name of Object.keys(character.rig.animations)) {
    const baked = bakeAnimation(character, rest, name, mode);
    const action = mixer.clipAction(baked.clip).play();
    for (let frame = 0; frame < baked.count; frame++) {
      action.time = clipTime(baked, frame, 0);
      mixer.update(0);
      root.updateWorldMatrix(true, true);
      see({ name, frame, root, joints: baked.poses[frame]!.joints });
    }
    action.stop();
    mixer.uncacheClip(baked.clip);
  }
}
const at = (root: THREE.Object3D, part: string) =>
  root.getObjectByName(part)!.getWorldPosition(new THREE.Vector3());
const flatDistance = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.y - b.y);

for (const mode of ['flat', 'foreshorten'] as DepthMode[])
  test(`sheep (${mode}): each leg and the neck keep their own pivot in the fleece, beside the rig's`, async () => {
    const pivots = [...LEGS.map((leg) => `${leg}UpperLeg`), 'neck'];
    const rested = Object.fromEntries(
      pivots.map((part) => [part, new THREE.Vector3()] as [string, THREE.Vector3]),
    );
    const fresh = await load();
    for (const part of pivots) rested[part]!.copy(fresh.getObjectByName(part)!.position);
    let legOff = 0,
      neckOff = 0;
    await everyFrame(mode, ({ name, root, joints }) => {
      if (name === 's_sheep_dead') return;
      for (const part of pivots) {
        // Fixed on the body: the clip never moves it.
        expect(root.getObjectByName(part)!.position.distanceTo(rested[part]!)).toBeLessThan(1e-6);
        const rig = joints[part.includes('Back') ? 'hips' : 'shoulders']!;
        const off = flatDistance(at(root, part), rig);
        if (part === 'neck') neckOff = Math.max(neckOff, off);
        else legOff = Math.max(legOff, off);
      }
    });
    // MODELS.md: the rig's pivot of a pair is 3 to 6 px beside the strokes. The neck's own pivot
    // is the rig's `shoulders` on the frame the model was built on; the rest is the rig's rounding.
    expect(legOff).toBeLessThan(7);
    expect(neckOff).toBeLessThan(1);
  });

test('sheep: the chin is on the rig while the mouth is open, and the mouth is shut on every other frame', async () => {
  const chin = new THREE.Vector3(REST.jaw![0] - REST.neck![0], REST.neck![1] - REST.jaw![1], 0);
  const open: string[] = [];
  let shutOff = 0;
  let frameOfJaw = new THREE.Quaternion();
  await everyFrame('flat', ({ name, frame, root, joints }) => {
    if (name === 's_sheep_dead') return;
    const jaw = root.getObjectByName('jaw')!;
    const stretch = root.getObjectByName('jaw_stretch')!;
    frameOfJaw = stretch.quaternion;
    const onModel = stretch.localToWorld(chin.clone().applyQuaternion(frameOfJaw.clone().invert()));
    const off = flatDistance(onModel, joints.jaw!);
    // Shut: the jaw has not turned in the head, and is stretched as the skull is.
    const shut =
      jaw.quaternion.angleTo(new THREE.Quaternion()) < 1e-6 &&
      stretch.scale.distanceTo(root.getObjectByName('head_stretch')!.scale) < 1e-6;
    if (shut) shutOff = Math.max(shutOff, off);
    else {
      open.push(`${name} ${frame}`);
      expect(off).toBeLessThan(0.01);
    }
  });
  // The frames the rig's notes call open, less run 8, where the drawn mouth is a closed blob.
  expect(open).toEqual(['s_sheep_run 6', 's_sheep_run 7', 's_sheep_jump 1']);
  // On a shut mouth the chin is where the skull's stretch puts it: within 4.3 px of the rig's
  // `jaw` (run 9, the head tipped down on landing).
  expect(shutOff).toBeLessThan(4.5);
});

test('sheep: the body turns with the fleece, and the fleece with the body', async () => {
  const turns: Record<string, number> = {};
  await everyFrame('flat', ({ name, frame, root }) => {
    const body = root.getObjectByName('body')!;
    const fleece = root.getObjectByName('fleece')!;
    const q = fleece.getWorldQuaternion(new THREE.Quaternion());
    expect(q.angleTo(body.quaternion)).toBeLessThan(1e-3);
    const ahead = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    expect(ahead.z).toBeCloseTo(0, 6);
    turns[`${name} ${frame}`] = Math.round(THREE.MathUtils.radToDeg(Math.atan2(ahead.y, ahead.x)) * 10) / 10;
  });
  // The rig's notes: nose up 8.5 degrees on take-off (run 4), nose down 11, 19.5 and 14.5 on
  // landing (run 8 to 10), level while idle. The rig's pivots are rounded to half a pixel.
  expect(turns).toMatchSnapshot();
  expect(turns['s_sheep_run 1']).toBe(0);
  expect(Math.abs(turns['s_sheep_run 4']! - 8.5)).toBeLessThan(1);
  expect(Math.abs(turns['s_sheep_run 9']! + 19.5)).toBeLessThan(1);
});

test('sheep: the fleece is closed even where the legs and head were cut away', async () => {
  const root = await load();
  const fleece = root.getObjectByName('fleece') as THREE.Mesh;
  const index = fleece.geometry.getIndex()!;
  // Every triangle edge must meet a second triangle with opposite winding.
  const edges = new Set<string>();
  for (let i = 0; i < index.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index.getX(i + j);
      const b = index.getX(i + ((j + 1) % 3));
      edges.add(`${a}:${b}`);
    }
  }
  expect(edges.size).toBe(index.count);
  for (const edge of edges) {
    const [a, b] = edge.split(':');
    if (!edges.has(`${b}:${a}`)) throw new Error(`Open fleece edge ${edge}`);
  }
});

test('sheep: the dead sheep is the bare fleece, and closed mouths hide the red inner mouth', async () => {
  const openFrames = new Set(['s_sheep_run 6', 's_sheep_run 7', 's_sheep_jump 1']);
  await everyFrame('flat', ({ name, frame, root, joints }) => {
    const shown: string[] = [];
    root.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const size = new THREE.Vector3().setFromMatrixScale(o.matrixWorld);
      if (size.x * size.y * size.z > 1e-9) shown.push(o.name);
    });
    if (name === 's_sheep_dead') {
      expect(shown).toEqual(['fleece']);
      expect(at(root, 'fleece').distanceTo(joints.body!)).toBeLessThan(1e-4);
    } else if (openFrames.has(`${name} ${frame}`)) {
      expect(shown.length).toBe(CLOSED_MESHES + 3);
      expect(shown).toContain('head_2');
      expect(shown).toContain('jaw_2');
      expect(shown).toContain('jaw_3');
    } else {
      expect(shown.length).toBe(CLOSED_MESHES);
      expect(shown).not.toContain('head_2');
      expect(shown).not.toContain('jaw_2');
      expect(shown).not.toContain('jaw_3');
    }
  });
});

test('sheep: the head tip stays on the rig snout without overshooting on stretched frames', async () => {
  const pt = new THREE.Vector3();
  let worstAlong = 0;
  let worstForwardX = 0;
  await everyFrame('flat', ({ name, root, joints }) => {
    if (name === 's_sheep_dead') return;
    const headMesh = root.getObjectByName('head_1') as THREE.Mesh;
    const pos = headMesh.geometry.attributes.position!;
    const neck = joints.neck!,
      snout = joints.snout!;
    const dir = new THREE.Vector2(snout.x - neck.x, snout.y - neck.y);
    const len = dir.length();
    const ux = dir.x / len,
      uy = dir.y / len;
    let maxAlong = -Infinity,
      maxX = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      pt.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(headMesh.matrixWorld);
      const along = (pt.x - neck.x) * ux + (pt.y - neck.y) * uy;
      if (along > maxAlong) maxAlong = along;
      if (pt.x > maxX) maxX = pt.x;
    }
    worstAlong = Math.max(worstAlong, maxAlong - len);
    if (snout.y >= neck.y - 4) worstForwardX = Math.max(worstForwardX, maxX - snout.x);
  });
  // Along the muzzle axis, the rest nose pad extends just under 1 px past `snout`.
  expect(worstAlong).toBeLessThan(1);
  // On forward-reaching frames (run 0-7, jump 0-1), the frontmost X stays within 1.5 px of `snout`.
  expect(worstForwardX).toBeLessThan(1.5);
});

test('sheep: on the frame it was built on, the posed model is the exported one', async () => {
  const before = await load();
  before.updateWorldMatrix(true, true);
  const sprite = (await import('../game/assets')).assets.sprites.s_sheep_run!;
  expect(sprite.originY).toBe(150);
  const hidden = new Set(['head_2', 'jaw_2', 'jaw_3']);
  let seen = 0;
  await everyFrame('flat', ({ name, frame, root }) => {
    if (name !== 's_sheep_run' || frame !== 1) return;
    before.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const twin = root.getObjectByName(o.name)!;
      if (hidden.has(o.name)) {
        const s = new THREE.Vector3().setFromMatrixScale(twin.matrixWorld);
        expect(s.length()).toBeLessThan(1e-6);
        return;
      }
      const a = o.matrixWorld.elements,
        b = twin.matrixWorld.elements;
      // The sprite's hooves end 2 px above its origin row, and the rig is rounded to half a pixel.
      for (let i = 0; i < 12; i++) expect(Math.abs(b[i]! - a[i]!)).toBeLessThan(0.1);
      expect(Math.abs(b[12]! - a[12]!)).toBeLessThan(1);
      expect(Math.abs(b[13]! - a[13]! - 2)).toBeLessThan(1);
      seen++;
    });
  });
  expect(seen).toBe(CLOSED_MESHES);
});

test('sheep: the hooves keep moving through the repeated last drawing and across the loop', async () => {
  const root = await load();
  const rest = prepareModel(root, spec);
  const baked = bakeAnimation(character, rest, 's_sheep_run', 'flat');
  expect(character.rig.animations.s_sheep_run![12]).toEqual(character.rig.animations.s_sheep_run![11]!);
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(baked.clip).play();
  const shin = rest.bones.find((bone) => bone.spec.part === 'nearBackLowerLeg')!;
  const end = root.getObjectByName('nearBackLowerLeg_stretch')!;
  let last: THREE.Vector3 | undefined;
  for (let frame = 11; frame <= 13; frame += 0.25) {
    action.time = frame;
    mixer.update(0);
    const hoof = end.localToWorld(new THREE.Vector3(0, shin.length, 0));
    if (last) {
      expect(hoof.y).toBeLessThan(last.y);
      expect(hoof.distanceTo(last)).toBeLessThan(2.5);
    }
    last = hoof;
  }
  expect(last!.distanceTo(baked.poses[0]!.joints.nearBackHoof!)).toBeLessThan(0.01);
});
