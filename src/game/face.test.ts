// The stickman's face: what the director reads from the game, and that the model's eye parts
// take the pose. The director must only read: the game's rules are frozen.
import { expect, test } from 'bun:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GROUND } from './assets';
import { applyFace, findFaceRig, releaseFace } from './cast-face';
import { Actor, type Game } from './engine';
import { deathFace, FaceDirector, GAZE_YAW, GAZE_YAW_AHEAD, poseOf, REST_FACE } from './face';

type Watched = Parameters<FaceDirector['update']>[0];

function world(over: Partial<Watched> = {}): Watched {
  const player = Object.assign(new Actor('player'), { x: 500, y: GROUND, sx: 1 });
  return {
    actors: [player],
    player,
    mode: 'playing' as Game['mode'],
    paused: false,
    shake: 0,
    shield: 0,
    bonus: 0,
    combo: 1,
    viewX: 0,
    width: 1000,
    tickCount: 0,
    ...over,
  };
}
const enemy = (g: Watched, kind: 'bean' | 'sheep', x: number) => {
  const e = Object.assign(new Actor(kind), { x, y: GROUND });
  g.actors.push(e);
  return e;
};
/** Run the game's clock on, a tick a frame. */
function run(d: FaceDirector, g: Watched, ticks: number) {
  let pose = d.update(g);
  for (let i = 0; i < ticks; i++) {
    g.tickCount++;
    pose = d.update(g);
  }
  return pose;
}

test('alone, he is deadpan and looks nowhere', () => {
  const d = new FaceDirector(),
    g = world();
  const pose = run(d, g, 200);
  expect(d.expression).toBe('deadpan');
  expect(pose.yaw).toBe(0);
});

test('the first monster of a kind startles him, then he only follows it', () => {
  const d = new FaceDirector(),
    g = world();
  run(d, g, 5);
  const bean = enemy(g, 'bean', 950);
  run(d, g, 1);
  expect(d.expression).toBe('alarmed');
  const pose = run(d, g, 40);
  expect(d.expression).toBe('deadpan');
  // it is ahead of him: the face turns that way, as far as it goes
  expect(pose.yaw).toBeCloseTo(GAZE_YAW_AHEAD, 1);
  expect(pose.slide).toBeGreaterThan(2);
  // a second bean does not startle him
  bean.alive = false;
  enemy(g, 'bean', 60);
  const behind = run(d, g, 40);
  expect(d.expression).toBe('deadpan');
  expect(behind.yaw).toBeCloseTo(-GAZE_YAW, 1);
});

test('the gaze is relative to where he faces', () => {
  const d = new FaceDirector(),
    g = world();
  g.player.sx = -1;
  enemy(g, 'bean', 950);
  expect(run(d, g, 60).yaw).toBeLessThan(-GAZE_YAW + 1);
});

test('he keeps to one monster until another is clearly nearer', () => {
  const d = new FaceDirector(),
    g = world();
  enemy(g, 'bean', 600);
  run(d, g, 30);
  const sheep = enemy(g, 'sheep', 410);
  // the sheep is 10 nearer: not enough to pull his eyes off the bean
  expect(run(d, g, 60).yaw).toBeGreaterThan(0);
  expect(d.expression).toBe('deadpan');
  sheep.x = 470;
  expect(run(d, g, 30).yaw).toBeLessThan(0);
});

/** A punch from its first frame to its end, as the engine plays it; `land` happens on the hit frame. */
function punch(d: FaceDirector, g: Watched, land?: () => void) {
  const p = g.player;
  p.action = 'punch';
  for (p.frame = 0; p.frame < 9; p.frame += 0.5) {
    if (p.frame === 6) land?.();
    run(d, g, 1);
  }
  p.action = 'stand';
  p.frame = 0;
  run(d, g, 1);
}

test('a punch or a kick that hits nothing annoys him; one that lands does not', () => {
  const d = new FaceDirector(),
    g = world();
  run(d, g, 5);
  punch(d, g);
  expect(d.expression).toBe('annoyed');
  run(d, g, 40);
  expect(d.expression).toBe('deadpan');
  // a kill
  const bean = enemy(g, 'bean', 560);
  run(d, g, 40); // past the startle
  punch(d, g, () => (bean.alive = false));
  expect(d.expression).toBe('angry');
  run(d, g, 40);
  // a crate kicked away
  const crate = Object.assign(new Actor('box'), { id: 7, x: 540, y: GROUND });
  g.actors.push(crate);
  punch(d, g, () => (crate.kicked = true));
  expect(d.expression).toBe('angry');
  run(d, g, 40);
  // a kill far off, by a rolling saw, is not his: still a miss
  const far = enemy(g, 'bean', 900);
  punch(d, g, () => (far.alive = false));
  expect(d.expression).toBe('annoyed');
  run(d, g, 40);
  // nor is one close behind him
  const behind = enemy(g, 'bean', 440);
  punch(d, g, () => (behind.alive = false));
  expect(d.expression).toBe('annoyed');
  run(d, g, 40);
  const sheep = enemy(g, 'sheep', 560);
  run(d, g, 40); // past the startle
  // a miss, then a queued punch that lands: the frame falls back with no stand between them
  const p = g.player;
  p.action = 'punch';
  for (p.frame = 0; p.frame < 9; p.frame += 0.5) run(d, g, 1);
  p.frame = 0;
  run(d, g, 1);
  expect(d.expression).toBe('angry');
  for (p.frame = 0.5; p.frame < 9; p.frame += 0.5) {
    if (p.frame === 6) sheep.alive = false;
    run(d, g, 1);
  }
  p.action = 'stand';
  run(d, g, 1);
  expect(d.expression).toBe('angry');
});

test('a hit: a wince, then dizzy, then back', () => {
  const d = new FaceDirector(),
    g = world();
  run(d, g, 5);
  g.shake = 8; // Game.damage
  const pose = run(d, g, 1);
  expect(d.expression).toBe('wince');
  // a mark appears at once, with no easing
  expect(pose.near.mark).toBe('chevron');
  g.shake = 0;
  run(d, g, 12);
  expect(d.expression).toBe('dizzy');
  run(d, g, 40);
  expect(d.expression).toBe('deadpan');
});

test('temper and power-ups', () => {
  const d = new FaceDirector(),
    g = world();
  run(d, g, 5);
  g.player.action = 'punch';
  run(d, g, 1);
  expect(d.expression).toBe('angry');
  g.player.action = 'kick';
  g.player.frame = 4;
  run(d, g, 1);
  expect(d.expression).toBe('strain');
  g.combo = 4;
  g.player.frame = 8;
  run(d, g, 5);
  expect(d.expression).toBe('furious');
  g.combo = 1;
  g.player.action = 'stand';
  run(d, g, 30);
  g.shield = 100;
  run(d, g, 1);
  expect(d.expression).toBe('unimpressed');
});

test('a falling crate draws his eyes up', () => {
  const d = new FaceDirector(),
    g = world();
  g.actors.push(Object.assign(new Actor('box'), { x: 540, y: 100, vy: 6 }));
  expect(run(d, g, 60).pitch).toBeGreaterThan(8);
});

test('he blinks now and then, and the eyes ease from one expression to the next', () => {
  const d = new FaceDirector(),
    g = world();
  let blinks = 0,
    was = false;
  for (let i = 0; i < 600; i++) {
    g.tickCount++;
    const shut = d.update(g).near.pupil === 0;
    if (shut && !was) blinks++;
    was = shut;
  }
  expect(blinks).toBeGreaterThan(3);
  expect(blinks).toBeLessThan(13);

  // deadpan to angry: the lids are part of the way after one tick
  const e = new FaceDirector(),
    h = world();
  run(e, h, 5);
  h.player.action = 'punch';
  const tilt = run(e, h, 1).near.tilt;
  expect(tilt).toBeGreaterThan(0);
  expect(tilt).toBeLessThan(26);
});

test('a paused game holds the face', () => {
  const d = new FaceDirector(),
    g = world();
  enemy(g, 'bean', 900);
  const before = structuredClone(run(d, g, 3));
  g.paused = true;
  g.tickCount += 5;
  expect(d.update(g)).toEqual(before);
});

test('the death animation winces, then the eyes are crosses', () => {
  expect(deathFace(0).near.mark).toBe('chevron');
  expect(deathFace(5).far.mark).toBe('cross');
});

async function stickman() {
  const buffer = await Bun.file('blender/models/stickman/stickman-body.glb').arrayBuffer();
  const scene = (await new GLTFLoader().parseAsync(buffer, '')).scene;
  scene.updateMatrixWorld(true);
  return scene;
}
/** How far the part's mesh is from the centre of the face ball, nearest and furthest, and its middle in the face's frame. */
function extent(face: THREE.Object3D, part: THREE.Object3D) {
  face.updateWorldMatrix(true, true);
  const mesh = part as THREE.Mesh;
  const at = mesh.geometry.getAttribute('position');
  const v = new THREE.Vector3(),
    mid = new THREE.Vector3();
  let near = Infinity,
    far = 0;
  for (let i = 0; i < at.count; i++) {
    face.worldToLocal(mesh.localToWorld(v.fromBufferAttribute(at, i)));
    near = Math.min(near, v.length());
    far = Math.max(far, v.length());
    mid.add(v);
  }
  return { near, far, mid: mid.divideScalar(at.count) };
}

test('the model: the eyes are parts on the ball, and the marks rest as specks', async () => {
  const root = await stickman();
  const rig = findFaceRig(root)!;
  expect(rig).not.toBeNull();
  const lid = extent(rig.face, rig.face.getObjectByName('nearLid')!);
  expect(lid.near).toBeGreaterThan(15.5);
  expect(lid.far).toBeLessThan(17);
  // the face looks along +X; the near eye is on the camera's side (+Z in the GLB)
  expect(lid.mid.x).toBeGreaterThan(10);
  expect(lid.mid.z).toBeGreaterThan(5);
  expect(extent(rig.face, rig.face.getObjectByName('farCross')!).far).toBeLessThan(0.1);
});

test('the model takes a pose: parts slide over the ball, and the face gets its turn back', async () => {
  const root = await stickman();
  const rig = findFaceRig(root)!;
  const face = rig.face,
    turn = face.quaternion.clone();
  const part = (name: string) => face.getObjectByName(name)!;
  const rest = extent(face, part('farLid')).mid.clone();

  applyFace(rig, { ...REST_FACE, far: { ...REST_FACE.far, dy: 3 } });
  const raised = extent(face, part('farLid'));
  expect(raised.mid.y - rest.y).toBeGreaterThan(2.5);
  expect(raised.near).toBeGreaterThan(15.5);
  releaseFace(rig);

  // a frown lowers the inner end of both lids: the end toward the middle of the face (z = 0)
  applyFace(rig, poseOf('angry'));
  for (const name of ['nearLid', 'farLid']) {
    const mesh = part(name) as THREE.Mesh;
    const at = mesh.geometry.getAttribute('position');
    const v = new THREE.Vector3();
    let inner = new THREE.Vector3(0, 0, Infinity),
      outer = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      face.worldToLocal(mesh.localToWorld(v.fromBufferAttribute(at, i)));
      if (Math.abs(v.z) < Math.abs(inner.z)) inner = v.clone();
      if (Math.abs(v.z) > Math.abs(outer.z)) outer = v.clone();
    }
    expect(outer.y - inner.y).toBeGreaterThan(2);
  }
  releaseFace(rig);

  // the furious eyes keep their pupils in sight under the steep lids
  applyFace(rig, poseOf('furious'));
  expect(part('nearPupil').scale.y).toBeGreaterThan(1);
  releaseFace(rig);

  // a mark takes the place of the lid and the pupil
  applyFace(rig, poseOf('dead'));
  expect(extent(face, part('nearCross')).far).toBeGreaterThan(16);
  expect(part('nearLid').scale.x).toBe(0);
  releaseFace(rig);

  // the gaze turns the ball toward where he faces: the far side, -Z in the GLB
  applyFace(rig, poseOf('deadpan', 11));
  const ahead = new THREE.Vector3(1, 0, 0).applyQuaternion(face.quaternion);
  expect(ahead.z).toBeLessThan(new THREE.Vector3(1, 0, 0).applyQuaternion(turn).z);
  releaseFace(rig);
  expect(face.quaternion.equals(turn)).toBe(true);
});
