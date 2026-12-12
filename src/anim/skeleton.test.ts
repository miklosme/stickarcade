// The skeleton's gear lies on its own rig points, and nothing with a shape is stretched.
import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assets } from '../game/assets';
import { bakeAnimation, prepareModel } from './clip';
import { animated } from './index';

const { character, spec } = animated['models/skeleton']!;
// The gear models, from their grips: the sword's crossguard and point, the shield's bottom point.
const GUARD = new THREE.Vector3(0, 11.5, 0);
const POINT = new THREE.Vector3(0, 87, 0);
const BOTTOM = new THREE.Vector3(0, -78, 7.5);

test('skeleton: the exported gear tips match the landmarks used to pose the sockets', async () => {
  for (const [part, expected] of [
    ['sword', POINT],
    ['shield', BOTTOM],
  ] as const) {
    const bytes = await Bun.file(`blender/models/skeleton/skeleton-${part}.glb`).arrayBuffer();
    const { scene } = await new GLTFLoader().parseAsync(bytes, '');
    scene.updateMatrixWorld(true);
    const tip = new THREE.Vector3();
    const vertex = new THREE.Vector3();
    scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const positions = node.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld);
        if (part === 'sword' ? vertex.y > tip.y : vertex.y < tip.y) tip.copy(vertex);
      }
    });
    expect(tip.distanceTo(expected), part).toBeLessThan(0.25);
  }
});

async function eachFrame(
  check: (at: (joint: string) => THREE.Vector2, root: THREE.Object3D, where: string, whole: boolean) => void,
) {
  const buffer = await Bun.file('blender/models/skeleton/skeleton-body.glb').arrayBuffer();
  const root = (await new GLTFLoader().parseAsync(buffer, '')).scene;
  const rest = prepareModel(root, spec);
  const mixer = new THREE.AnimationMixer(root);
  for (const name of Object.keys(character.rig.animations)) {
    const baked = bakeAnimation(character, rest, name, 'flat');
    const sprite = assets.sprites[name]!;
    const action = mixer.clipAction(baked.clip).play();
    for (let frame = 0; frame < baked.count; frame++) {
      action.time = frame;
      mixer.update(0);
      root.updateWorldMatrix(true, true);
      const pose = character.rig.animations[name]![frame]!;
      // The solved pose's points: the drawn ones, or on a held frame the in-between
      // (RigSpec.smooth). The shared test checks that the others are the drawn ones.
      const joints = baked.poses[frame]!.joints;
      const at = (joint: string) => new THREE.Vector2(joints[joint]!.x, joints[joint]!.y);
      check(at, root, `${name} ${frame}`, !('nearShoulder' in pose));
    }
    action.stop();
    mixer.uncacheClip(baked.clip);
  }
}
const seen = (v: THREE.Vector3) => new THREE.Vector2(v.x, v.y);
const origin = (root: THREE.Object3D, part: string) =>
  seen(root.getObjectByName(part)!.getWorldPosition(new THREE.Vector3()));
const farEnd = (root: THREE.Object3D, part: string, length: number) =>
  seen(root.getObjectByName(`${part}_stretch`)!.localToWorld(new THREE.Vector3(0, length, 0)));
/** How far `p` is from the segment a-b. */
const offLine = (p: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2) => {
  const d = b.clone().sub(a);
  const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(d) / d.lengthSq(), 0, 1);
  return p.distanceTo(a.clone().addScaledVector(d, t));
};
const size = (o: THREE.Object3D) => o.getWorldScale(new THREE.Vector3());

test('skeleton: the sword lies on its rig points in every frame', async () => {
  await eachFrame((at, root, where) => {
    const socket = root.getObjectByName('socket_sword')!;
    if (size(socket).x < 0.5) return; // sunk out of the picture
    const guard = seen(socket.localToWorld(GUARD.clone()));
    const blade = seen(socket.localToWorld(POINT.clone())).sub(guard);
    const drawn = at('swordTip').sub(at('swordHilt'));
    expect(guard.distanceTo(at('swordHilt')), where).toBeLessThan(0.01);
    expect(Math.abs(blade.cross(drawn)) / drawn.length(), where).toBeLessThan(0.01);
    // A blade drawn short leans toward the camera: its point is where it is drawn, within the
    // little by which the model's blade is longer than the drawn one.
    expect(Math.abs(blade.length() - drawn.length()), where).toBeLessThan(1.6);
  });
});

test('skeleton: the shield stands on its rig line, and its bottom point is on the rig while it is held', async () => {
  await eachFrame((at, root, where, whole) => {
    const socket = root.getObjectByName('socket_shield')!;
    if (size(socket).x < 0.5) return;
    const up = new THREE.Vector3(0, 1, 0).transformDirection(socket.matrixWorld);
    const drawn = at('shieldTop').sub(at('shieldTip')).normalize();
    if (whole) expect(up.z, where).toBeGreaterThanOrEqual(0);
    else expect(up.z, where).toBeCloseTo(0, 6);
    expect(seen(up).normalize().dot(drawn), where).toBeGreaterThan(0.99999);
    // In the death the drawing cuts the shield off at the ground, so its bottom point is a guess.
    if (whole)
      expect(seen(socket.localToWorld(BOTTOM.clone())).distanceTo(at('shieldTip')), where).toBeLessThan(1);
  });
});

test('skeleton: no shaped part is squashed, and every bone keeps its length', async () => {
  await eachFrame((_at, root, where, whole) => {
    for (const part of [
      'skull',
      'nearHand',
      'farHand',
      'nearFoot',
      'farFoot',
      'socket_sword',
      'socket_shield',
    ]) {
      const s = size(root.getObjectByName(part)!);
      const expected = part === 'skull' ? 0.98 : 1;
      // Uniform at its constant scale, or shrunk to nothing; never squashed.
      expect(Math.abs(s.x - s.y) + Math.abs(s.y - s.z), `${where} ${part}`).toBeLessThan(1e-6);
      expect(Math.abs(s.x - expected) < 1e-3 || s.x < 0.002, `${where} ${part}`).toBe(true);
    }
    const stretch = (part: string) => root.getObjectByName(`${part}_stretch`)!.scale.y;
    // The torso has one length on every frame, the neck its own.
    expect(stretch('lowerSpine'), where).toBeCloseTo(0.75, 6);
    expect(stretch('chest'), where).toBeCloseTo(0.75, 6);
    expect(stretch('neck'), where).toBeCloseTo(1, 6);
    for (const side of ['near', 'far'])
      for (const [a, b] of [
        ['UpperArm', 'Forearm'],
        ['Thigh', 'Shin'],
      ] as const) {
        // A limb is stretched only to reach a hand or foot just out of reach, both bones alike.
        const s = stretch(side + a);
        expect(stretch(side + b), `${where} ${side}${a}`).toBeCloseTo(s, 6);
        expect(s, `${where} ${side}${a}`).toBeGreaterThanOrEqual(1 - 1e-9);
        expect(s, `${where} ${side}${a}`).toBeLessThanOrEqual((whole ? 1.06 : 1) + 1e-9);
      }
  });
});

test('skeleton: a whole body is joined up, with fists, feet and skull where they are drawn', async () => {
  let worst = 0;
  await eachFrame((at, root, where, whole) => {
    if (!whole) return;
    const shoulders = farEnd(root, 'chest', 26.28);
    expect(origin(root, 'neck').distanceTo(shoulders), where).toBeLessThan(0.01);
    expect(farEnd(root, 'lowerSpine', 28.5).distanceTo(origin(root, 'chest')), where).toBeLessThan(0.01);
    expect(origin(root, 'pelvis').distanceTo(at('pelvis')), where).toBeLessThan(0.01);
    for (const side of ['near', 'far']) {
      expect(origin(root, `${side}UpperArm`).distanceTo(shoulders), where).toBeLessThan(0.01);
      expect(origin(root, `${side}Thigh`).distanceTo(at('pelvis')), where).toBeLessThan(0.01);
      for (const [bone, next, length] of [
        [`${side}UpperArm`, `${side}Forearm`, 41.05],
        [`${side}Forearm`, `${side}Hand`, 25.54],
        [`${side}Thigh`, `${side}Shin`, 31.8],
        [`${side}Shin`, `${side}Foot`, 32.38],
      ] as const) {
        // In 3D: the next part starts exactly where this one ends.
        const end = root.getObjectByName(`${bone}_stretch`)!.localToWorld(new THREE.Vector3(0, length, 0));
        const start = root.getObjectByName(next)!.getWorldPosition(new THREE.Vector3());
        expect(end.distanceTo(start), `${where} ${bone}`).toBeLessThan(0.01);
      }
      // The feet stand where they are drawn.
      expect(origin(root, `${side}Foot`).distanceTo(at(`${side}Foot`)), where).toBeLessThan(0.01);
      // The elbows and knees are seen near the drawn ones.
      worst = Math.max(
        worst,
        farEnd(root, `${side}UpperArm`, 41.05).distanceTo(at(`${side}Elbow`)),
        farEnd(root, `${side}Thigh`, 31.8).distanceTo(at(`${side}Knee`)),
      );
    }
    // The skull rides on the neck, clear of the shoulders, on the drawn head.
    const skull = origin(root, 'skull');
    expect(skull.distanceTo(shoulders), where).toBeGreaterThan(22.99);
    expect(skull.distanceTo(shoulders), where).toBeLessThan(36.01);
    expect(skull.distanceTo(at('head')), where).toBeLessThan(4.01);
  });
  // Measured on the reviewed rig: the drawing stretches a limb by up to 30% on some frames, and on
  // attack frame 8 the hidden near elbow sits 9.25 px from its inferred rig point while tucked
  // behind the shield.
  expect(worst).toBeLessThan(10);
});

test('skeleton: a loose piece starts where it is drawn and keeps its length', async () => {
  await eachFrame((at, root, where, whole) => {
    if (whole) return;
    expect(origin(root, 'skull').distanceTo(at('head')), where).toBeLessThan(0.01);
    expect(size(root.getObjectByName('neck_stretch')!).x, where).toBeLessThan(0.002);
    for (const [part, from] of [
      ['lowerSpine', 'pelvis'],
      ['nearUpperArm', 'nearShoulder'],
      ['farUpperArm', 'farShoulder'],
      ['nearForearm', 'nearForearmElbow'],
      ['farForearm', 'farForearmElbow'],
      ['nearThigh', 'nearHip'],
      ['farThigh', 'farHip'],
    ] as const)
      expect(origin(root, part).distanceTo(at(from)), `${where} ${part}`).toBeLessThan(0.01);
  });
});

test('skeleton: the run does not stop on its held frame', async () => {
  const run = character.rig.animations.s_skeleton_run!;
  // The drawing repeats frame 0 on frame 1.
  expect(run[1]).toEqual(run[0]!);
  const feet: number[] = [];
  await eachFrame((at, _root, where) => {
    if (where.startsWith('s_skeleton_run ')) feet.push(at('nearFoot').x);
  });
  // The planted foot slides back on every frame, the held one included.
  for (let i = 1; i < feet.length; i++) expect(feet[i]!).toBeLessThan(feet[i - 1]!);
});

test('skeleton: the knees do not jump between the run in-betweens', async () => {
  const buffer = await Bun.file('blender/models/skeleton/skeleton-body.glb').arrayBuffer();
  const root = (await new GLTFLoader().parseAsync(buffer, '')).scene;
  const rest = prepareModel(root, spec);
  const baked = bakeAnimation(character, rest, 's_skeleton_run', 'flat');
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(baked.clip).play();
  const last: Record<string, THREE.Vector3> = {};
  let worst = 0;
  // A quarter frame apart, the clip's own keyframes. A knee that flipped between bending toward
  // and away from the camera moved about 20 px here.
  for (let t = 0; t <= baked.clip.duration; t += 0.25) {
    action.time = t;
    mixer.update(0);
    root.updateWorldMatrix(true, true);
    for (const side of ['near', 'far']) {
      const knee = root.getObjectByName(`${side}Shin`)!.getWorldPosition(new THREE.Vector3());
      if (last[side]) worst = Math.max(worst, knee.distanceTo(last[side]!));
      last[side] = knee;
    }
  }
  // Measured: 2.6, where the drawing straightens a leg within one frame (frame 7).
  expect(worst).toBeLessThan(4);
});

test('skeleton: in the attack slash the sword arm stays behind the shield and the shield clears the skull', async () => {
  const bodyBuf = await Bun.file('blender/models/skeleton/skeleton-body.glb').arrayBuffer();
  const shieldBuf = await Bun.file('blender/models/skeleton/skeleton-shield.glb').arrayBuffer();
  const root = (await new GLTFLoader().parseAsync(bodyBuf, '')).scene;
  const shieldScene = (await new GLTFLoader().parseAsync(shieldBuf, '')).scene;
  root.getObjectByName('socket_shield')!.add(shieldScene);
  const rest = prepareModel(root, spec);
  const baked = bakeAnimation(character, rest, 's_skeleton_attack', 'flat');
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(baked.clip).play();
  const raycaster = new THREE.Raycaster();
  for (const frame of [6, 7, 8, 9]) {
    action.time = frame;
    mixer.update(0);
    root.updateWorldMatrix(true, true);
    const skull = root.getObjectByName('skull')!.getWorldPosition(new THREE.Vector3());
    const shieldBox = new THREE.Box3().setFromObject(shieldScene);
    // Shield top stays well below the skull's eye line (skull centre).
    expect(shieldBox.max.y, `attack ${frame} shield top`).toBeLessThan(skull.y - 5);
    // Near elbow stays behind the shield face while the near hand sits in front of it.
    const elbow = root.getObjectByName('nearForearm')!.getWorldPosition(new THREE.Vector3());
    const hand = root.getObjectByName('nearHand')!.getWorldPosition(new THREE.Vector3());
    const shieldZAt = (p: THREE.Vector3) => {
      raycaster.set(new THREE.Vector3(p.x, p.y, 200), new THREE.Vector3(0, 0, -1));
      const hits = raycaster.intersectObject(shieldScene, true);
      return hits.length ? Math.max(...hits.map((h) => h.point.z)) : null;
    };
    const ez = shieldZAt(elbow);
    if (ez !== null) expect(elbow.z, `attack ${frame} elbow`).toBeLessThan(ez - 5);
    const hz = shieldZAt(hand);
    if (hz !== null) expect(hand.z, `attack ${frame} hand`).toBeGreaterThan(hz + 5);
    // Near shin stays behind the shield face where it crosses behind the plate.
    const knee = root.getObjectByName('nearShin')!.getWorldPosition(new THREE.Vector3());
    const foot = root.getObjectByName('nearFoot')!.getWorldPosition(new THREE.Vector3());
    for (let t = 0; t <= 1; t += 0.1) {
      const p = knee.clone().lerp(foot, t);
      const sz = shieldZAt(p);
      if (sz !== null) expect(p.z, `attack ${frame} shin t=${t.toFixed(1)}`).toBeLessThan(sz - 2);
    }
  }
  // Frame 5 (wind-up): the sword arm stays behind the skull so the forearm does not cross the face.
  action.time = 5;
  mixer.update(0);
  root.updateWorldMatrix(true, true);
  const skullNode = root.getObjectByName('skull')!;
  const shoulder = root.getObjectByName('nearUpperArm')!.getWorldPosition(new THREE.Vector3());
  const elbow = root.getObjectByName('nearForearm')!.getWorldPosition(new THREE.Vector3());
  const hand = root.getObjectByName('nearHand')!.getWorldPosition(new THREE.Vector3());
  for (const [a, b] of [
    [shoulder, elbow],
    [elbow, hand],
  ] as const) {
    for (let t = 0; t <= 1; t += 0.1) {
      const p = a.clone().lerp(b, t);
      raycaster.set(new THREE.Vector3(p.x, p.y, 200), new THREE.Vector3(0, 0, -1));
      const hits = raycaster.intersectObject(skullNode, true);
      if (hits.length) {
        const skz = Math.max(...hits.map((h) => h.point.z));
        expect(p.z, `attack 5 arm behind skull`).toBeLessThan(skz - 5);
      }
    }
  }
});

test('skeleton: in the death the loose shield sits on shieldTop and absent inferred bones are hidden', async () => {
  const bodyBuf = await Bun.file('blender/models/skeleton/skeleton-body.glb').arrayBuffer();
  const shieldBuf = await Bun.file('blender/models/skeleton/skeleton-shield.glb').arrayBuffer();
  const root = (await new GLTFLoader().parseAsync(bodyBuf, '')).scene;
  const shieldScene = (await new GLTFLoader().parseAsync(shieldBuf, '')).scene;
  root.getObjectByName('socket_shield')!.add(shieldScene);
  const rest = prepareModel(root, spec);
  const baked = bakeAnimation(character, rest, 's_skeleton_die', 'flat');
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(baked.clip).play();
  for (const frame of [0, 4, 8]) {
    action.time = frame;
    mixer.update(0);
    root.updateWorldMatrix(true, true);
    const top = baked.poses[frame]!.joints.shieldTop!;
    const shieldBox = new THREE.Box3().setFromObject(shieldScene);
    expect(shieldBox.max.y - top.y, `die ${frame} shield top`).toBeLessThan(3.5);
  }
  // Frame 12: the faded-out near leg (all endpoints inferred) is hidden.
  action.time = 12;
  mixer.update(0);
  root.updateWorldMatrix(true, true);
  for (const part of ['nearThigh_stretch', 'nearShin_stretch', 'nearFoot'])
    expect(size(root.getObjectByName(part)!).x, `die 12 ${part}`).toBeLessThan(0.002);
});
