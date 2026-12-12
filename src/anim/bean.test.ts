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
import { Game } from '../game/engine';
import { Scoreboard } from '../game/scores';
import beanRig from '../rig/characters/bean';
import model, {
  BEAN_DISSOLVED,
  BEAN_KICK_FLIGHT_K,
  BEAN_KICK_FLIGHT_MAX,
  BEAN_KICK_FLIGHT_MIN,
  beanDeathField,
  beanDeathFlightOf,
  beanKickFlightDistance,
  bodyOf,
  DEFAULT_BEAN_UPPER_FLIGHT,
  latchBeanMeleeDeaths,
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

test('bean: idle keeps the model proportions, and bite frame 5 is the checked pose', async () => {
  const idle = bodyOf((await bake('s_bean_stand')).poses[0]!.joints);
  expect(degrees(idle.lean)).toBeCloseTo(0, 6);
  expect(idle.open).toBe(0);
  expect(idle.sx).toBeCloseTo(1, 6);
  expect(idle.sy).toBeCloseTo(1, 6);
  // The checked pose has 18 degrees of forward lean and 55 degrees of opening.
  const bite = bodyOf((await bake('s_bean_bite')).poses[5]!.joints);
  expect(Math.abs(degrees(-bite.lean) - 18)).toBeLessThan(1.5);
  expect(Math.abs(degrees(bite.open) - 55)).toBeLessThan(1.5);
});

test('bean: the cut lips meet everywhere except bite frames 4 and 5', async () => {
  const buffer = await Bun.file('blender/models/bean/bean-body.glb').arrayBuffer();
  const root = (await new GLTFLoader().parseAsync(buffer, '')).scene;
  const rest = prepareModel(root, spec);
  const mixer = new THREE.AnimationMixer(root);
  const lip = (name: string) => {
    const mesh = root.getObjectByName(name) as THREE.Mesh;
    const attr = mesh.geometry.getAttribute('position');
    // Both halves were cut at the hinge, y = 0 in each mesh's local coordinates.
    const rim = Array.from({ length: attr.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(attr, i))
      .filter((p) => Math.abs(p.y) < 0.001)
      .sort((a, b) => a.x - b.x || a.z - b.z);
    return () => rim.map((p) => p.clone().applyMatrix4(mesh.matrixWorld));
  };
  const top = lip('upperBody_1');
  const bottom = lip('lowerBody_1');
  expect(top().length).toBeGreaterThan(20);
  expect(top().length).toBe(bottom().length);
  for (const name of ['s_bean_stand', 's_bean_run', 's_bean_bite']) {
    const baked = bakeAnimation(character, rest, name, 'flat');
    const action = mixer.clipAction(baked.clip).play();
    baked.poses.forEach((pose, frame) => {
      action.time = frame;
      mixer.update(0);
      root.updateMatrixWorld(true);
      const open = name === 's_bean_bite' && (frame === 4 || frame === 5);
      expect(bodyOf(pose.joints).open > 0).toBe(open);
      const lower = bottom();
      const gap = Math.max(...top().map((p, i) => p.distanceTo(lower[i]!)));
      if (open) expect(gap).toBeGreaterThan(1);
      else expect(gap).toBeLessThan(0.001);
    });
    action.stop();
  }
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

test('bean: hands and feet follow smooth arcs through the full run including the loop seam', async () => {
  const buffer = await Bun.file('blender/models/bean/bean-body.glb').arrayBuffer();
  const root = (await new GLTFLoader().parseAsync(buffer, '')).scene;
  const baked = bakeAnimation(character, prepareModel(root, spec), 's_bean_run', 'flat');
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(baked.clip).play();
  // Four draws per authored frame at 60 Hz. A linear blend changes speed abruptly when
  // the body lands, and a missing procedural sample snaps the limbs back to idle.
  for (const part of ['nearFoot', 'farFoot', 'nearHand', 'farHand']) {
    const node = root.getObjectByName(part)!;
    const points = Array.from({ length: baked.count * 4 }, (_, i) => {
      action.time = i / 4;
      mixer.update(0);
      return node.getWorldPosition(new THREE.Vector3());
    });
    points.forEach((point, i) => {
      if (part.endsWith('Foot')) expect(point.y).toBeGreaterThanOrEqual(1.4);
      const incoming = point.clone().sub(points.at(i - 1)!);
      const outgoing = points[(i + 1) % points.length]!.clone().sub(point);
      expect(outgoing.distanceTo(incoming)).toBeLessThan(1);
    });
  }
});

test('bean: kick death flight distance is inverse to player distance, clamped, and defaults for non-kick causes', () => {
  // Inverse formula: clamp(K - |dx|, MIN, MAX).
  expect(beanKickFlightDistance(0)).toBe(BEAN_KICK_FLIGHT_MAX);
  expect(beanKickFlightDistance(45)).toBe(BEAN_KICK_FLIGHT_K - 45);
  expect(beanKickFlightDistance(-45)).toBe(BEAN_KICK_FLIGHT_K - 45);
  expect(beanKickFlightDistance(20)).toBeGreaterThan(beanKickFlightDistance(80));
  expect(beanKickFlightDistance(200)).toBe(BEAN_KICK_FLIGHT_MIN);

  // The flight is latched at the kill inside the real `Game.hit`, from the player's position then.
  const game = new Game(853, new Scoreboard(), () => 0.5);
  game.start();
  game.tutorial = null;
  game.actors = game.actors.filter((e) => e.kind !== 'intro');
  game.player.visible = true;
  latchBeanMeleeDeaths(game);
  const deadBean = () => game.actors.findLast((e) => e.sprite === 's_bean_die')!;
  for (const [attack, sx, dx] of [
    ['kick', 1, 30],
    ['kick', -1, 70],
    ['kick', 1, 90],
  ] as const) {
    game.player.sx = sx;
    const bean = game.spawnEnemy('bean', game.player.x + sx * dx);
    game.hit(attack);
    expect(bean.alive).toBe(false);
    const dead = deadBean();
    expect(beanDeathFlightOf(dead)).toBe(beanKickFlightDistance(dead.x - game.player.x));
    // It never shifts mid-flight when the stickman moves away afterwards.
    const latched = beanDeathFlightOf(dead);
    game.player.x += 300;
    expect(beanDeathFlightOf(dead)).toBe(latched);
    game.player.x -= 300;
  }
  // A Bean killed some other way (saw wheel, rolling crate, sheepball) keeps the default flight.
  game.kill(game.spawnEnemy('bean', game.player.x + 20));
  expect(beanDeathFlightOf(deadBean())).toBe(DEFAULT_BEAN_UPPER_FLIGHT);

  const closeRight = beanKickFlightDistance(20);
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
