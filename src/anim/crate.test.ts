// What the crate's solver promises: on every frame of the five crate animations, the rigid 3D
// crate sits at a three-quarter angle showing depth (front, side, and top faces) while keeping
// its screen footprint, ground contact, and front diagonal brace (bottomLeft → topRight) faithful
// to the rig, and rolls smoothly across the sprite frame. Checked on the real GLB through three.js's mixer.
import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeAnimation, clipTime, prepareModel } from './clip';
import model, {
  BASE_PITCH_DEG,
  BASE_YAW_DEG,
  CORNERS,
  CRATE_SCALE,
  fitCrate,
  HALF_SIDE,
  projectedHalfHeight,
  type CornerId,
} from './crate';

const { character, spec } = model;
const CORNER_IDS = Object.keys(CORNERS) as CornerId[];
const CUBE_CORNERS = [-HALF_SIDE, HALF_SIDE].flatMap((x) =>
  [-HALF_SIDE, HALF_SIDE].flatMap((y) => [-HALF_SIDE, HALF_SIDE].map((z) => new THREE.Vector3(x, y, z))),
);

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

test('crate: stays uniformly scaled, turned in 3D, aligned to the rig footprint and front brace', async () => {
  let worstBottomErr = 0;
  let worstBottomWhere = '';
  let minBraceDot = 1;
  const localBrace = new THREE.Vector3(1, 1, 0).normalize();

  await everyFrame(({ name, frame, crate, joints }) => {
    const scale = crate.getWorldScale(new THREE.Vector3());
    expect(scale.x).toBeCloseTo(CRATE_SCALE, 6);
    expect(scale.y).toBeCloseTo(CRATE_SCALE, 6);
    expect(scale.z).toBeCloseTo(CRATE_SCALE, 6);

    const q = crate.getWorldQuaternion(new THREE.Quaternion());
    // Turned in 3D so front, side, and top/bottom depth faces are visible (never flat dead-on).
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    expect(normal.z, `${name} ${frame}`).toBeGreaterThan(0.7);
    expect(Math.hypot(normal.x, normal.y), `${name} ${frame}`).toBeGreaterThan(0.25);

    // Centre X matches rig centroid; lowest visible Y stays grounded on the rig's bottom edge.
    const pos = crate.getWorldPosition(new THREE.Vector3());
    const rigFit = fitCrate(joints);
    expect(Math.abs(pos.x - rigFit.center.x), `${name} ${frame}`).toBeLessThan(1e-4);

    let rigMinY = Infinity;
    for (const id of CORNER_IDS) rigMinY = Math.min(rigMinY, joints[id]!.y);
    const modelMinY = pos.y - projectedHalfHeight(q);
    const bottomErr = Math.abs(modelMinY - rigMinY);
    if (bottomErr > worstBottomErr) {
      worstBottomErr = bottomErr;
      worstBottomWhere = `${name} frame ${frame}`;
    }

    // The model's front brace (bottomLeft -> topRight) still aligns with the rig's brace diagonal.
    const modelBrace = localBrace.clone().applyQuaternion(q).setZ(0).normalize();
    const rigBrace = joints.topRight!.clone().sub(joints.bottomLeft!).setZ(0).normalize();
    const braceDot = modelBrace.x * rigBrace.x + modelBrace.y * rigBrace.y;
    if (braceDot < minBraceDot) minBraceDot = braceDot;
    expect(braceDot, `${name} ${frame}`).toBeGreaterThan(0.95);
  });

  console.log(
    `crate 3D check: worst bottom error=${worstBottomErr.toFixed(3)} px (${worstBottomWhere}), min brace dot=${minBraceDot.toFixed(4)}`,
  );
  expect(worstBottomErr).toBeLessThan(0.05);
});

test('crate: resting frames sit upright on the ground with a faithful 86 px screen footprint', async () => {
  await everyFrame(({ name, frame, crate }) => {
    const resting = (name === 's_box1' && frame === 17) || (name === 's_box3' && frame === 11);
    if (!resting) return;
    const pos = crate.getWorldPosition(new THREE.Vector3());
    const q = crate.getWorldQuaternion(new THREE.Quaternion());
    // Visible bottom sits on y = 0 (within 1 px of the sprite's ground line).
    expect(Math.abs(pos.y - projectedHalfHeight(q)), `${name} ${frame}`).toBeLessThan(1);

    // Projected screen width and height of the 3/4 cube stay close to the 86 px sprite square.
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const c of CUBE_CORNERS) {
      const w = crate.localToWorld(c.clone());
      minX = Math.min(minX, w.x);
      maxX = Math.max(maxX, w.x);
      minY = Math.min(minY, w.y);
      maxY = Math.max(maxY, w.y);
    }
    expect(maxX - minX, `${name} ${frame} width`).toBeGreaterThan(84);
    expect(maxX - minX, `${name} ${frame} width`).toBeLessThan(94);
    expect(maxY - minY, `${name} ${frame} height`).toBeGreaterThan(82);
    expect(maxY - minY, `${name} ${frame} height`).toBeLessThan(92);

    // Front face points slightly right (+X) and down (-Y) per BASE_YAW_DEG / BASE_PITCH_DEG.
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    expect(front.x, `${name} ${frame}`).toBeCloseTo(Math.sin(THREE.MathUtils.degToRad(BASE_YAW_DEG)), 1);
    expect(front.y, `${name} ${frame}`).toBeLessThan(-Math.sin(THREE.MathUtils.degToRad(BASE_PITCH_DEG)) * 0.7);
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
      expect(THREE.MathUtils.radToDeg(prev.q.angleTo(cur.q)), `${name} t=${t}`).toBeLessThan(10);
      expect(prev.pos.distanceTo(cur.pos), `${name} t=${t}`).toBeLessThan(15);
      prev = cur;
    }

    action.stop();
    mixer.uncacheClip(baked.clip);
  }
});
