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
import model, {
  BEAN_DISSOLVED,
  BEAN_KICK_FLIGHT_K,
  BEAN_KICK_FLIGHT_MAX,
  BEAN_KICK_FLIGHT_MIN,
  BEAN_KICK_REACH_MAX,
  BEAN_KICK_REACH_MIN,
  BEAN_PUNCH_REACH_MAX,
  BEAN_PUNCH_REACH_MIN,
  beanDeathField,
  beanDeathFlightOf,
  beanKickFlightDistance,
  bodyOf,
  DEFAULT_BEAN_UPPER_FLIGHT,
  observeBeanDeaths,
  resolveBeanDeathFlight,
} from './bean';
import { bakeAnimation, prepareModel } from './clip';

const { character, spec } = model;
const degrees = THREE.MathUtils.radToDeg;

async function rest() {
  const buffer = await Bun.file('blender/models/bean/bean-body.glb').arrayBuffer();
  return prepareModel((await new GLTFLoader().parseAsync(buffer, '')).scene, spec);
}
const rest0 = await rest();
const bake = async (name: string) => bakeAnimation(character, rest0, name, 'flat');

test('bean: the idle frame is the model as built, and bite frame 5 is the checked pose', async () => {
  const idle = bodyOf((await bake('s_bean_stand')).poses[0]!.joints);
  expect(degrees(idle.lean)).toBeCloseTo(0, 6);
  expect(idle.open).toBe(0);
  expect(idle.sx).toBeCloseTo(1, 6);
  expect(idle.sy).toBeCloseTo(1, 6);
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
  // The model's outline about the hinge, on the idle frame: the four points the rig names.
  const idle = (await bake('s_bean_stand')).poses[0]!.joints;
  const ends = ['crown', 'base', 'back', 'front'];
  const built = ends.map((id) => idle[id]!.clone().sub(idle.belly!).setZ(0));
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

test('bean: the death starts as two merged ink spheres, necks, disintegrates and vanishes by frame 15', async () => {
  // Frame 0: upper and lower primary spheres are merged with strong liquid blend within the bean's footprint.
  const f0 = beanDeathField(0);
  expect(f0.mainBlend).toBeGreaterThan(6);
  expect(f0.blobs[0]!.position.y).toBeGreaterThan(f0.blobs[1]!.position.y + 10);
  expect(f0.blobs[0]!.radius.x).toBeGreaterThan(10);
  expect(f0.blobs[1]!.radius.x).toBeGreaterThan(10);
  // Frame 2: upper and lower spheres pull apart while the 4 bridge spheres stretch a liquid neck between them.
  const f2 = beanDeathField(2);
  expect(f2.blobs[0]!.position.distanceTo(f2.blobs[1]!.position)).toBeGreaterThan(
    f0.blobs[0]!.position.distanceTo(f0.blobs[1]!.position) + 5,
  );
  for (let i = 6; i <= 9; i++) expect(f2.blobs[i]!.radius.x).toBeGreaterThan(1.5);

  // Posed through three.js's mixer on the real model: rigid body/mouth/eyes/limbs are hidden and
  // replaced by smooth ink spheres that never dip below ground and vanish by frame 15.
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
  for (let frame = 0; frame < baked.count; frame++) {
    const meshes = shown(frame);
    // Nothing goes under the ground.
    for (const mesh of meshes) expect(new THREE.Box3().setFromObject(mesh).min.y).toBeGreaterThan(-0.5);
    // Only smooth ink meshes are drawn: no rigid shell halves, mouth hollows, eyes or limbs.
    for (const mesh of meshes) expect((mesh.material as THREE.Material).name).toBe('ink');
    expect(meshes.some((m) => m.name.startsWith('lowerBody') || m.name.startsWith('upperBody'))).toBe(false);
    expect(meshes.some((m) => m.parent?.name.startsWith('nearUpperArm'))).toBe(false);
    // Active disintegration drops exist through frame 14 and are completely gone by frame 15.
    if (frame < BEAN_DISSOLVED) expect(meshes.length).toBeGreaterThan(0);
    if (frame >= BEAN_DISSOLVED) expect(meshes).toEqual([]);
  }
  action.stop();

  // In every other animation, all death ink spheres (and the source `inkSphere`) are hidden.
  for (const name of ['s_bean_stand', 's_bean_run', 's_bean_bite']) {
    const anim = bakeAnimation(character, rest, name, 'flat');
    action = mixer.clipAction(anim.clip).play();
    expect(shown(0).filter((m) => (m.material as THREE.Material).name === 'ink')).toEqual([]);
    action.stop();
  }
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

test('bean: idle, both feet are on the ground; running, each lands in front on its footfall', async () => {
  const idle = (await bake('s_bean_stand')).poses[0]!.joints;
  for (const side of ['near', 'far']) expect(idle[`${side}Foot`]!.y).toBeCloseTo(1.4, 6);
  const run = (await bake('s_bean_run')).poses;
  for (const [side, frame] of [
    ['near', 12],
    ['far', 5],
  ] as const) {
    const j = run[frame]!.joints;
    expect(j[`${side}Foot`]!.x).toBeGreaterThan(j[`${side}Hip`]!.x + 2);
  }
});

test('bean: kick death flight distance is inverse to player distance, clamped, and defaults for non-kick causes', () => {
  // Inverse formula: clamp(K - |dx|, MIN, MAX).
  expect(beanKickFlightDistance(0)).toBe(BEAN_KICK_FLIGHT_MAX);
  expect(beanKickFlightDistance(45)).toBe(BEAN_KICK_FLIGHT_K - 45);
  expect(beanKickFlightDistance(-45)).toBe(BEAN_KICK_FLIGHT_K - 45);
  expect(beanKickFlightDistance(20)).toBeGreaterThan(beanKickFlightDistance(80));
  expect(beanKickFlightDistance(200)).toBe(BEAN_KICK_FLIGHT_MIN);

  const kickingRight = {
    alive: true,
    visible: true,
    x: 500,
    sx: 1,
    sprite: 's_stickman_kick',
    action: 'kick',
  };
  const kickingLeft = { ...kickingRight, sx: -1 };

  // Close kick flies further than far kick (both facings).
  const closeRight = resolveBeanDeathFlight({ x: 520, sx: -1 }, kickingRight);
  const farRight = resolveBeanDeathFlight({ x: 590, sx: -1 }, kickingRight);
  expect(closeRight).toBe(beanKickFlightDistance(20));
  expect(farRight).toBe(beanKickFlightDistance(90));
  expect(closeRight).toBeGreaterThan(farRight);
  expect(farRight).toBeGreaterThan(DEFAULT_BEAN_UPPER_FLIGHT);

  const closeLeft = resolveBeanDeathFlight({ x: 480, sx: 1 }, kickingLeft);
  const farLeft = resolveBeanDeathFlight({ x: 410, sx: 1 }, kickingLeft);
  expect(closeLeft).toBe(closeRight);
  expect(farLeft).toBe(farRight);

  // Punch kills use the derived punch reach window (60 ± 36 ± 44, -5 slide -> [-25, 140]).
  expect(BEAN_KICK_REACH_MIN).toBe(-43);
  expect(BEAN_KICK_REACH_MAX).toBe(122);
  expect(BEAN_PUNCH_REACH_MIN).toBe(-25);
  expect(BEAN_PUNCH_REACH_MAX).toBe(140);
  const punchingRight = { ...kickingRight, action: 'punch', sprite: 's_stickman_punch' };
  expect(resolveBeanDeathFlight({ x: 520, sx: -1 }, punchingRight)).toBe(beanKickFlightDistance(20));
  expect(resolveBeanDeathFlight({ x: 635, sx: -1 }, punchingRight)).toBe(beanKickFlightDistance(135));
  expect(resolveBeanDeathFlight({ x: 635, sx: -1 }, kickingRight)).toBe(DEFAULT_BEAN_UPPER_FLIGHT);
  expect(resolveBeanDeathFlight({ x: 650, sx: -1 }, punchingRight)).toBe(DEFAULT_BEAN_UPPER_FLIGHT);
  expect(
    resolveBeanDeathFlight({ x: 540, sx: -1 }, { ...punchingRight, sprite: 's_stickman_headup' }),
  ).toBe(beanKickFlightDistance(40));

  // observeBeanDeaths latches the flight distance on the death tick so it never changes mid-flight
  // after the stickman finishes attacking and moves away.
  const dyingBean = { alive: true, sprite: 's_bean_die', x: 530, sx: -1 };
  observeBeanDeaths({ actors: [dyingBean], player: kickingRight });
  const movedPlayer = { ...kickingRight, x: 700, action: 'run', sprite: 's_stickman_run' };
  expect(beanDeathFlightOf(dyingBean, movedPlayer)).toBe(beanKickFlightDistance(30));

  // Non-melee causes (standing/running player, hidden player, or out-of-reach projectile kill)
  // keep the default trajectory.
  expect(resolveBeanDeathFlight({ x: 540, sx: -1 }, { ...kickingRight, visible: false })).toBe(
    DEFAULT_BEAN_UPPER_FLIGHT,
  );
  expect(
    resolveBeanDeathFlight({ x: 540, sx: -1 }, { ...kickingRight, action: 'run', sprite: 's_stickman_run' }),
  ).toBe(DEFAULT_BEAN_UPPER_FLIGHT);
  expect(resolveBeanDeathFlight({ x: 700, sx: -1 }, kickingRight)).toBe(DEFAULT_BEAN_UPPER_FLIGHT);
  expect(resolveBeanDeathFlight({ x: 400, sx: -1 }, kickingRight)).toBe(DEFAULT_BEAN_UPPER_FLIGHT);

  // Dynamic flight moves the upper sphere and its impact bounce drops further backward (-X in model space)
  // while keeping frame 0, the lower sphere, and the dissolve frame unchanged.
  const def0 = beanDeathField(0, DEFAULT_BEAN_UPPER_FLIGHT);
  const kick0 = beanDeathField(0, closeRight);
  expect(kick0.blobs[0]!.position.x).toBeCloseTo(def0.blobs[0]!.position.x, 6);
  expect(kick0.blobs[0]!.position.y).toBeCloseTo(def0.blobs[0]!.position.y, 6);

  const defLand = beanDeathField(6.8, DEFAULT_BEAN_UPPER_FLIGHT);
  const kickLand = beanDeathField(6.8, closeRight);
  expect(kickLand.blobs[0]!.position.x).toBeCloseTo(-closeRight, 1);
  expect(kickLand.blobs[0]!.position.x).toBeLessThan(defLand.blobs[0]!.position.x - 80);
  // Lower sphere stays at the bean's death spot.
  expect(kickLand.blobs[1]!.position.x).toBeCloseTo(defLand.blobs[1]!.position.x, 6);
  // Upper-impact bounce drops (25..27) follow the upper landing spot.
  const defBounce = beanDeathField(8, DEFAULT_BEAN_UPPER_FLIGHT);
  const kickBounce = beanDeathField(8, closeRight);
  expect(kickBounce.blobs[26]!.position.x).toBeLessThan(defBounce.blobs[26]!.position.x - 80);
  // Everything still dissolves cleanly by frame 15.
  const gone = beanDeathField(BEAN_DISSOLVED, closeRight);
  for (const b of gone.blobs) expect(b.radius.x).toBeLessThan(0.01);
});
