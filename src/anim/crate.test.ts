// What the crate's solver promises: on every frame of the five crate animations, the rigid 86 px
// model sits on the rig's four corners with its front brace on the bottomLeft → topRight diagonal,
// and rolls smoothly across the sprite frame. Checked on the real GLB through three.js's mixer.
import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeAnimation, clipTime, prepareModel } from './clip';
import model, { CORNERS, fitCrate, HALF_SIDE, type CornerId } from './crate';

const { character, spec } = model;
const CORNER_IDS = Object.keys(CORNERS) as CornerId[];

async function load() {
  const buffer = await Bun.file('blender/models/crate/crate-body.glb').arrayBuffer();
  return (await new GLTFLoader().parseAsync(buffer, '')).scene;
}

/** Calls `see` with the crate posed on every frame of every animation through three.js's mixer. */
async function everyFrame(
  see: (at: {
    name: string;
    frame: number;
    crate: THREE.Object3D;
    joints: Record<string, THREE.Vector3>;
  }) => void,
) {
  const root = await load();
  const rest = prepareModel(root, spec);
  const mixer = new THREE.AnimationMixer(root);
  for (const name of Object.keys(character.rig.animations)) {
    const baked = bakeAnimation(character, rest, name, 'flat');
    const action = mixer.clipAction(baked.clip).play();
    for (let frame = 0; frame < baked.count; frame++) {
      action.time = clipTime(baked, frame, 0);
      mixer.update(0);
      root.updateWorldMatrix(true, true);
      see({ name, frame, crate: root.getObjectByName('crate')!, joints: baked.poses[frame]!.joints });
    }
    action.stop();
    mixer.uncacheClip(baked.clip);
  }
}

test('crate: fitCrate recovers an exact 86 px square with zero error', () => {
  const angle = THREE.MathUtils.degToRad(-137.5);
  const center = new THREE.Vector3(142.25, 61.5, 0);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const joints: Record<string, THREE.Vector3> = {};
  for (const id of CORNER_IDS) {
    const [mx, my] = CORNERS[id];
    joints[id] = new THREE.Vector3(center.x + c * mx - s * my, center.y + s * mx + c * my, 0);
  }
  const fit = fitCrate(joints);
  expect(fit.center.distanceTo(center)).toBeLessThan(1e-9);
  expect(Math.abs(fit.angle - angle)).toBeLessThan(1e-9);
});

test('crate: the rigid model stays unstretched, in the game plane, on its four rig corners and brace', async () => {
  let worst = 0;
  let worstWhere = '';
  const perAnim: Record<string, { dist: number; where: string }> = {};
  const localBrace = new THREE.Vector3(1, 1, 0).normalize();

  await everyFrame(({ name, frame, crate, joints }) => {
    const scale = crate.getWorldScale(new THREE.Vector3());
    expect(scale.x).toBeCloseTo(1, 6);
    expect(scale.y).toBeCloseTo(1, 6);
    expect(scale.z).toBeCloseTo(1, 6);

    const q = crate.getWorldQuaternion(new THREE.Quaternion());
    // Rotation is strictly about Z: the front face still faces the game camera (+Z).
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    expect(normal.z).toBeCloseTo(1, 6);
    expect(Math.hypot(normal.x, normal.y)).toBeLessThan(1e-6);

    // Every corner of the 86 px box lies near its rig corner.
    for (const id of CORNER_IDS) {
      const [mx, my] = CORNERS[id];
      const onModel = crate.localToWorld(new THREE.Vector3(mx, my, 0));
      const atRig = joints[id]!;
      const dist = Math.hypot(onModel.x - atRig.x, onModel.y - atRig.y);
      if (dist > (perAnim[name]?.dist ?? -1)) perAnim[name] = { dist, where: `frame ${frame} ${id}` };
      if (dist > worst) {
        worst = dist;
        worstWhere = `${name} frame ${frame} ${id}`;
      }
    }

    // The model's front brace (bottomLeft -> topRight) aligns with the rig's brace diagonal.
    const modelBrace = localBrace.clone().applyQuaternion(q);
    const rigBrace = joints.topRight!.clone().sub(joints.bottomLeft!).setZ(0).normalize();
    expect(modelBrace.x * rigBrace.x + modelBrace.y * rigBrace.y, `${name} ${frame}`).toBeGreaterThan(0.999);
  });

  console.log(
    'crate worst corner distance (game px):',
    Object.entries(perAnim)
      .map(([name, info]) => `${name}=${info.dist.toFixed(2)} (${info.where})`)
      .join(', '),
    `| overall=${worst.toFixed(2)} (${worstWhere})`,
  );
  // The drawn crate's edges vary between 81.5 and 88.1 px; worst is 2.33 px on s_box2 frame 25.
  expect(worst).toBeLessThan(2.5);
});

test('crate: resting frames sit upright on the ground', async () => {
  await everyFrame(({ name, frame, crate }) => {
    const resting = (name === 's_box1' && frame === 17) || (name === 's_box3' && frame === 11);
    if (!resting) return;
    const pos = crate.getWorldPosition(new THREE.Vector3());
    // Bottom of the 86 px crate sits on y = 0 (within 1 px of the sprite's ground line).
    expect(Math.abs(pos.y - HALF_SIDE), `${name} ${frame}`).toBeLessThan(1);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(crate.getWorldQuaternion(new THREE.Quaternion()));
    expect(up.y, `${name} ${frame}`).toBeGreaterThan(0.999);
  });
});

test('crate: rolling moves forward across the sprite frame and blends smoothly', async () => {
  const root = await load();
  const rest = prepareModel(root, spec);
  const mixer = new THREE.AnimationMixer(root);

  for (const name of ['s_box_roll1', 's_box_roll2'] as const) {
    const baked = bakeAnimation(character, rest, name, 'flat');
    const action = mixer.clipAction(baked.clip).play();
    const at = (t: number) => {
      action.time = clipTime(baked, t, 0);
      mixer.update(0);
      root.updateWorldMatrix(true, true);
      const crate = root.getObjectByName('crate')!;
      return {
        pos: crate.getWorldPosition(new THREE.Vector3()),
        q: crate.getWorldQuaternion(new THREE.Quaternion()),
      };
    };

    const start = at(0);
    const mid = at(7);
    // The roll moves the crate about 150+ game px inside the sprite frame between frames 0 and 7.
    expect(mid.pos.x - start.pos.x, name).toBeGreaterThan(140);

    // Quarter-frame steps never jump in angle or position.
    let prev = start;
    for (let t = 0.25; t <= baked.count - 1; t += 0.25) {
      const cur = at(t);
      expect(THREE.MathUtils.radToDeg(prev.q.angleTo(cur.q)), `${name} t=${t}`).toBeLessThan(8);
      expect(prev.pos.distanceTo(cur.pos), `${name} t=${t}`).toBeLessThan(15);
      prev = cur;
    }

    action.stop();
    mixer.uncacheClip(baked.clip);
  }
});
