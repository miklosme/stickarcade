// How the bean's rig (src/rig/data/bean.json) drives its model (blender/models/bean/).
// MODELS.md describes the model's parts.
//
// The bean is not a chain of bones: its body is two rigid halves hinged on the rig's `belly`
// joint, and the rig describes the body by its outline (crown, base, back, front) and its mouth
// (hinge, upperJaw, lowerJaw). So the bean solves its own poses (`RigSpec.solve`):
//
//   - Body. `lowerBody` sits on `belly` and leans; `upperBody` opens the mouth. The body's
//     meshes are scaled by the drawn height and width (see `bodyOf`).
//   - Limbs are not taken from the rig. The sprite's wire limbs, stretched to their drawn points,
//     made ugly 3D, so by the user's decision (2026-12-03) the arms and legs are animated in 3D
//     from the art direction: model-length limbs on the model's own shoulders and hips, a cartoon
//     run cycle timed to the sprite's footfalls, and keyed poses for the bite (`LIMBS`). The body
//     and every hit frame stay the rig's.
//   - s_bean_die is an ink splash, animated in 3D and not taken from the rig (`solveBurst`).
//   - s_bean_mud (the `splat` skeleton) is a stain on the ground. The model has nothing to draw
//     it with, so it is left out of the character below and has no clip.
import * as THREE from 'three';
import bean from '../rig/characters/bean';
import type { Character } from '../rig/character';
import type { Pose } from '../rig/skeletons';
import {
  frameOf,
  liftPose,
  type BoneSpec,
  type ExtraSpec,
  type Rest,
  type RestBone,
  type RigSpec,
  type SolvedPart,
  type SolvedPose,
} from './solve';

type Joints = Record<string, THREE.Vector3>;
type Side = 'near' | 'far';

const UP = new THREE.Vector3(0, 1, 0);
const CAMERA = new THREE.Vector3(0, 0, 1);
const SIDES: Side[] = ['near', 'far'];
const sign = (side: Side) => (side === 'near' ? 1 : -1);
/** A part that is not drawn on a frame shrinks to nothing; between frames it grows or shrinks. */
const GONE = new THREE.Vector3(1e-3, 1e-3, 1e-3);
const aboutZ = (angle: number) => new THREE.Quaternion().setFromAxisAngle(CAMERA, angle);

// The model, measured on the GLB with `lowerBody` at the origin (model px).
/** From the hinge to the lips. */
const JAW = 11.5;
/** The body's round cross-section, and its height above and below its middle. */
const RADIUS = 12.3;
const HALF_HEIGHT = 19.5;
/** The body's middle is this far above the hinge. */
const MIDDLE = 1;
const THIGH = 3.64;
const SHIN = 4;

// Limbs (model px and degrees). The legs are THIGH + SHIN long; the arms the model's.
/** Height of the foot's origin when it stands on the ground. */
const FOOT_Y = 1.4;
/** How far a planted leg may stretch to keep its foot on the ground. */
const LEG_STRETCH = 1.3;
/** The shoulder sits this far inside the skin, so the 3 px wire comes out of the body. */
const SHOULDER_SINK = 1;
/** Arms are held out from the body by this much, so they clear its round belly. */
const ARM_OUT = 25;

const limbs = (side: Side): BoneSpec[] => {
  // In the T-pose the arms point at and away from the camera with the mitten's thumb up. Lowered
  // into the game plane, the flat of the mitten faces the camera and the thumb points forward.
  const camera: [number, number, number] = [-sign(side), 0, 0];
  return [
    { part: `${side}UpperArm`, from: `${side}Shoulder`, to: `${side}Elbow`, camera },
    { part: `${side}Forearm`, from: `${side}Elbow`, to: `${side}Hand`, camera },
    { part: `${side}Thigh`, from: `${side}Hip`, to: `${side}Knee` },
    { part: `${side}Shin`, from: `${side}Knee`, to: `${side}Foot` },
  ];
};

/** The meshes of each half. GLTFLoader names a mesh with several materials `<node>_<n>`. */
const SHELLS = {
  lower: ['lowerBody_1', 'lowerBody_2', 'lowerBody_3'],
  upper: ['upperBody_1', 'upperBody_2'],
};

/**
 * The body on one frame of the `bean` skeleton.
 *
 * Mouth closed (the two jaw tips are on one point): both halves lean with the line from `base`
 * to `crown`, measured from the stand frame.
 *
 * Mouth open: the lips follow the drawn mouth. The lower lip runs along hinge → lowerJaw and the
 * upper lip along hinge → upperJaw, so the angle between them is the opening and the lower lip's
 * dip is the lean (bite frame 5: 19 degrees of lean and 56 of opening). The model's mouth is as
 * deep as half the body, the drawn one is sometimes a short notch (bite frame 4); there the
 * opening is cut down until the model's lips are as far apart as the drawn ones.
 *
 * Scale: the halves are rigid but the drawing is not, most of all while the bean chews (bite
 * frames 6 to 8: 0.7 times the height, 1.7 times the width). Both halves are scaled by the drawn
 * height (crown to base) and width (back to front) against the stand frame's, the depth with the
 * width so the body stays round. In stand and run the scale is within a pixel of 1.
 */
export function bodyOf(joints: Joints) {
  const reference = STAND;
  const p = (id: string) => joints[id]!;
  const axis = p('crown').clone().sub(p('base'));
  const across = p('front').clone().sub(p('back'));
  const height = Math.hypot(axis.x, axis.y);
  const width = Math.hypot(across.x, across.y);
  const sx = reference ? width / reference.width : 1;
  const sy = reference ? height / reference.height : 1;
  const lip = (id: string) => p(id).clone().sub(p('hinge'));
  const gap = Math.hypot(p('upperJaw').x - p('lowerJaw').x, p('upperJaw').y - p('lowerJaw').y);
  let lean: number, open: number;
  if (gap > 0.5) {
    const upper = Math.atan2(lip('upperJaw').y, lip('upperJaw').x);
    const lower = Math.atan2(lip('lowerJaw').y, lip('lowerJaw').x);
    open = Math.min(upper - lower, 2 * Math.asin(Math.min(1, gap / (2 * JAW * sx))));
    lean = (upper + lower) / 2 - open / 2;
  } else {
    open = 0;
    lean = Math.atan2(-axis.x, axis.y) - (reference?.lean ?? 0);
  }
  return { lean, open, sx, sy, height, width };
}

// The stand frame is the pose the model was built from: there the lean is 0 and the scale 1.
let STAND: { lean: number; height: number; width: number } | undefined;
{
  const pose = bean.rig.animations.s_bean_stand![0]!;
  const joints: Joints = {};
  // Only differences between points are used, so the sprite origin does not matter here.
  for (const [id, [x, y]] of Object.entries(pose)) joints[id] = new THREE.Vector3(x, -y, 0);
  const body = bodyOf(joints);
  STAND = { lean: body.lean, height: body.height, width: body.width };
}

/** Collects the solved parts: each is given in model space and stored relative to its parent. */
function poser(rest: Rest) {
  const world: Record<string, { q: THREE.Quaternion; p: THREE.Vector3 }> = {};
  const parts: Record<string, SolvedPart> = {};
  const put = (
    part: string,
    q: THREE.Quaternion,
    p: THREE.Vector3,
    options: { place?: boolean; stretch?: number; scale?: THREE.Vector3 } = {},
  ) => {
    const above = world[rest.parent[part] ?? ''];
    world[part] = { q, p };
    const inverse = above?.q.clone().invert();
    parts[part] = {
      quaternion: inverse ? inverse.clone().multiply(q) : q.clone(),
      stretch: options.stretch ?? 1,
      scale: options.scale?.clone() ?? new THREE.Vector3(1, 1, 1),
    };
    if (options.place && above && inverse)
      parts[part]!.position = p.clone().sub(above.p).applyQuaternion(inverse);
  };
  const boneOf = new Map(rest.bones.map((b) => [b.spec.part, b]));
  /** Runs a bone part from `a` to `b`. `place` when the part does not hang from another bone. */
  const bone = (part: string, a: THREE.Vector3, b: THREE.Vector3, place: boolean) => {
    const { frame, length } = boneOf.get(part) as RestBone;
    const along = b.clone().sub(a);
    const q = frameOf(along, CAMERA, UP).multiply(frame.clone().invert());
    put(part, q, a, { place, stretch: along.length() / length });
    return q;
  };
  /** A limb that is not drawn on this frame. */
  const hide = (names: string[], at: THREE.Vector3) => {
    for (const part of names) {
      const above = world[rest.parent[part] ?? '']!;
      // Only the first part of a limb is placed by this solver; the rest hang from a bone.
      put(part, above.q.clone(), at, { place: !boneOf.has(rest.parent[part] ?? ''), scale: GONE });
    }
  };
  return { parts, world, put, bone, hide };
}

const ARM = (side: Side) => [`${side}UpperArm`, `${side}Forearm`, `${side}Hand`];
const LEG = (side: Side) => [`${side}Thigh`, `${side}Shin`, `${side}Foot`];

/** An arm: the upper arm's angle from hanging straight down (+ forward) and the elbow's bend, in
 * degrees, both in the world, so the arms hang right whichever way the body leans. */
interface ArmPose {
  swing: number;
  bend: number;
  /** How far out from the body; ARM_OUT by default. */
  out?: number;
}
/** A leg: where its foot is, from the hip (x forward, y up), or `planted` on the ground x ahead of it. */
interface LegPose {
  x: number;
  y?: number;
  planted?: boolean;
}
interface LimbPose {
  arm: Record<Side, ArmPose>;
  leg: Record<Side, LegPose>;
}

const both = <T>(pose: T): Record<Side, T> => ({ near: pose, far: pose });
const STANDING: LimbPose = { arm: both({ swing: 4, bend: 20 }), leg: both({ x: 0, planted: true }) };

/**
 * The run: a cartoon cycle. At 6 to 9 px a step the bean covers 170 to 250 px a cycle on 7.6 px
 * legs, so its feet cannot stay planted: each foot goes round a wheel under its hip, down and back
 * along the bottom, up and forward over the top. A foot touches down in front on the sprite's
 * footfalls (near on frame 12, far on frame 5), and the body's bounce stays the rig's, so the
 * leaps of frames 2 to 4 and 9 to 11 lift both feet. Each arm swings against its own leg, the
 * elbow bent more when the arm is forward.
 */
function running(frame: number, count: number): LimbPose {
  const land: Record<Side, number> = { near: 12, far: 5 };
  const arm = {} as Record<Side, ArmPose>,
    leg = {} as Record<Side, LegPose>;
  for (const side of SIDES) {
    const t = ((((frame - land[side]) % count) + count) % count) / count;
    const turn = THREE.MathUtils.degToRad(-20) - 2 * Math.PI * t;
    const ahead = Math.cos(turn);
    leg[side] = { x: 4.5 * ahead, y: -5.4 + 2.6 * Math.sin(turn) };
    arm[side] = { swing: -45 * ahead, bend: 50 + 20 * Math.max(0, -ahead) };
  }
  return { arm, leg };
}

/**
 * The bite, frame by frame. 0: standing. 1 to 3: the bean rears back and the arms come up, the far
 * foot lifted for the spring. 4 and 5: the leap with the mouth open, arms thrown back and legs
 * trailing. 6 to 8: the chomp, feet down under the body that has lunged forward, arms pumping.
 * 9 and 10: back to standing.
 */
const BITE: [swing: number, bend: number, near: LegPose, far: LegPose, out?: number][] = [
  [4, 20, { x: 0, planted: true }, { x: 0, planted: true }],
  [20, 35, { x: 0, planted: true }, { x: 0, planted: true }],
  [40, 60, { x: 0, planted: true }, { x: 3, y: -5 }],
  [50, 70, { x: 0, planted: true }, { x: 3.5, y: -4.5 }],
  [-35, 25, { x: -3, y: -6.8 }, { x: -1, y: -7 }],
  [-65, 15, { x: -4, y: -6.5 }, { x: -2.5, y: -6.8 }],
  // The chewing body is up to 1.7 times as wide: the arms are flung out wide to clear it.
  [25, 70, { x: -1.5, planted: true }, { x: 1.5, planted: true }, 60],
  [45, 80, { x: -1.5, planted: true }, { x: 1.5, planted: true }, 70],
  [15, 60, { x: -1, planted: true }, { x: 1, planted: true }, 55],
  [0, 45, { x: 0, planted: true }, { x: 2, y: -5.5 }],
  [4, 25, { x: 0, planted: true }, { x: 0, planted: true }],
];
const biting = (frame: number): LimbPose => {
  const [swing, bend, near, far, out] = BITE[frame]!;
  // The far arm a little behind the near one, so the two do not move as one.
  return { arm: { near: { swing, bend, out }, far: { swing: swing - 8, bend, out } }, leg: { near, far } };
};

/** The limb pose of each animation frame of the `bean` skeleton. */
const LIMBS: Record<string, (frame: number, count: number) => LimbPose> = {
  s_bean_stand: () => STANDING,
  s_bean_run: running,
  s_bean_bite: biting,
};

/** Which animation frame a pose is. The bean has no `alternate`, so every pose is one frame's. */
const frameOf_ = new Map<Pose, { name: string; frame: number; count: number }>();
for (const [name, frames] of Object.entries(bean.rig.animations))
  frames.forEach((pose, frame) => frameOf_.set(pose, { name, frame, count: frames.length }));

/** A direction `swing` degrees forward of straight down, held `out` degrees out to `side`. */
function hanging(swing: number, out: number, side: Side) {
  const s = THREE.MathUtils.degToRad(swing),
    o = THREE.MathUtils.degToRad(out);
  return new THREE.Vector3(Math.sin(s) * Math.cos(o), -Math.cos(s) * Math.cos(o), sign(side) * Math.sin(o));
}

/**
 * A two-part leg from `hip` to a foot at `target`, the knee bent forward. A foot that cannot be
 * reached is reached for; a planted one is reached by stretching the leg up to LEG_STRETCH.
 */
function legTo(hip: THREE.Vector3, target: THREE.Vector3, planted: boolean) {
  const along = target.clone().sub(hip);
  const d = along.length();
  const stretch = planted ? THREE.MathUtils.clamp(d / (THIGH + SHIN), 1, LEG_STRETCH) : 1;
  const a = THIGH * stretch,
    b = SHIN * stretch;
  const reach = Math.min(d, (a + b) * 0.999);
  const dir = d > 1e-6 ? along.divideScalar(d) : new THREE.Vector3(0, -1, 0);
  const foot = hip.clone().addScaledVector(dir, reach);
  // The knee: on the forward side of the line from hip to foot, in the leg's own plane.
  const cos = THREE.MathUtils.clamp((a * a + reach * reach - b * b) / (2 * a * reach), -1, 1);
  const forward = new THREE.Vector3(-dir.y, dir.x, 0);
  const knee = hip
    .clone()
    .addScaledVector(dir, a * cos)
    .addScaledVector(forward, a * Math.sqrt(1 - cos * cos));
  return { knee, foot };
}

function solveBody(rest: Rest, joints: Joints, pose: Pose): SolvedPose {
  const { parts, put, bone } = poser(rest);
  const body = bodyOf(joints);
  const root = joints.belly!.clone();
  const scale = new THREE.Vector3(body.sx, body.sy, body.sx);
  const lower = aboutZ(body.lean);
  put('lowerBody', lower, root);
  put('upperBody', aboutZ(body.lean + body.open), root, { place: true });
  for (const half of ['lower', 'upper'] as const)
    for (const mesh of SHELLS[half])
      put(mesh, aboutZ(body.lean + (half === 'upper' ? body.open : 0)), root, { scale });
  // The eyes ride on the upper half's skin.
  const upper = aboutZ(body.lean + body.open);
  const eyes = rest.position.eyes!.clone().multiply(scale);
  put('eyes', upper, root.clone().add(eyes.clone().applyQuaternion(upper)), { place: true, scale });

  const at = frameOf_.get(pose);
  const limbs = at ? (LIMBS[at.name]?.(at.frame, at.count) ?? STANDING) : STANDING;
  const level = new THREE.Quaternion();
  for (const side of SIDES) {
    const z = sign(side);
    const joint = (id: string, p: THREE.Vector3) => (joints[`${side}${id}`] = p);
    // The arm hangs from the model's own shoulder, on the side of the upper half.
    const rest_ = rest.position[`${side}UpperArm`]!;
    const shoulder = new THREE.Vector3(rest_.x, rest_.y, rest_.z - z * SHOULDER_SINK)
      .multiply(scale)
      .applyQuaternion(upper)
      .add(root);
    const { swing, bend, out = ARM_OUT } = limbs.arm[side];
    const length = (part: string) => rest.bones.find((b) => b.spec.part === part)!.length;
    const elbow = shoulder.clone().addScaledVector(hanging(swing, out, side), length(`${side}UpperArm`));
    const hand = elbow.clone().addScaledVector(hanging(swing + bend, out, side), length(`${side}Forearm`));
    bone(`${side}UpperArm`, shoulder, elbow, true);
    const forearm = bone(`${side}Forearm`, elbow, hand, false);
    // The mitten carries on in the forearm's line.
    put(`${side}Hand`, forearm, hand);
    joint('Shoulder', shoulder);
    joint('Elbow', elbow);
    joint('Hand', hand);

    // The leg hangs from the model's own hip, under the lower half.
    const hip = rest.position[`${side}Thigh`]!.clone().multiply(scale).applyQuaternion(lower).add(root);
    const { x, y, planted } = limbs.leg[side];
    const target = planted
      ? new THREE.Vector3(hip.x + x, FOOT_Y, hip.z)
      : new THREE.Vector3(hip.x + x, Math.max(FOOT_Y, hip.y + (y ?? 0)), hip.z);
    const leg = legTo(hip, target, !!planted);
    bone(`${side}Thigh`, hip, leg.knee, true);
    bone(`${side}Shin`, leg.knee, leg.foot, false);
    // The foot stays level and points the way the bean faces.
    put(`${side}Foot`, level, leg.foot);
    joint('Hip', hip);
    joint('Knee', leg.knee);
    joint('Foot', leg.foot);
  }
  return { joints, root, rootQuaternion: lower, parts };
}

// ---- The death: an ink splash ----
//
// The bean is a drop of ink, and its death disperses it (the user's direction, 2026-12-03; the
// stain left on the ground is the separate mud actor). Not taken from s_bean_die: only its length
// is kept, 18 frames, after which the engine removes the dead actor. Everything is ballistic, in
// model px and frames, flying back (-x) from the hit:
//   - the upper half is blown off, turns over once and lands dome up, then splats flat;
//   - the lower half drops where the legs were, slumps and spreads into a puddle;
//   - INK drops (tiny copies of the bean's own shell, `setup.clone`) spray from the cut, land,
//     flatten into dots;
//   - everything thins out and is gone by frame 15.
// The limbs burst with the body and are not shown; the red inside of the mouth is hidden, so the
// halves are black ink through and through.

/** Gravity, px per frame per frame. */
const GRAVITY = 2.2;
/** Frame by which every piece has dissolved. */
const DISSOLVED = 15;
const INK = 18;
/** Frame 0 is already half a frame into the burst, so the first frame shows the bean breaking. */
const BURST = 0.5;
const INK_NODE = (i: number) => `ink${i}`;
/** The shell's height below and above the cut, and the upper half's centre above it. */
const LOWER_DEPTH = 18.5;
const UPPER_CENTRE = new THREE.Vector3(-0.78, 7.7, 0);
/** The cut, at rest. */
const CUT_Y = 25.5;
const MOUTH = ['lowerBody_2', 'lowerBody_3', 'upperBody_2'];

interface Piece {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

const smooth = (a: number, b: number, t: number) => {
  const u = THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};

/** Fades a piece from `from` to nothing over the frames to DISSOLVED. */
const dissolve = (frame: number, from: number) => 1 - smooth(from, DISSOLVED, frame);

/** The upper half: its cut's centre, turn and scale. */
function upperAt(frame: number): Piece {
  const start = new THREE.Vector3(0, CUT_Y + 1.5, 0).add(UPPER_CENTRE);
  const v = new THREE.Vector3(-8.5, 4, 0);
  // It lands when its centre is back at UPPER_CENTRE.y above the ground, dome up.
  const land = (v.y + Math.sqrt(v.y ** 2 + 2 * GRAVITY * (start.y - UPPER_CENTRE.y))) / GRAVITY - BURST;
  const t = Math.min(frame, land) + BURST;
  const centre = start.clone().addScaledVector(v, t);
  centre.y -= (GRAVITY / 2) * t * t;
  // One full backward turn in the air.
  const quaternion = aboutZ((2 * Math.PI * t) / (land + BURST));
  const after = Math.max(0, frame - land);
  // Blown out of shape by the hit, then splatted flat on landing.
  const squash = frame < land ? 1 + 0.15 * Math.max(0, 1 - t) : Math.max(0.2, 1 - 0.4 * after);
  const fade = dissolve(frame, land + 4);
  const scale = new THREE.Vector3(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
  if (frame >= land) scale.set(1 + 0.45 * Math.min(1, after / 2), squash, 1 + 0.45 * Math.min(1, after / 2));
  scale.multiplyScalar(Math.max(fade, 1e-3));
  const position = centre.sub(UPPER_CENTRE.clone().multiply(scale).applyQuaternion(quaternion));
  // Landed dome up: its cut lies on the ground however flat it is squashed.
  if (frame >= land) position.y = 0;
  return { position, quaternion, scale };
}

/** The lower half, keyed: [x, height of its bottom, lean in degrees, width, height]. */
const LOWER: [x: number, bottom: number, lean: number, sx: number, sy: number][] = [
  [0, 7, 10, 1.05, 0.95],
  [-2, 3, 16, 1.1, 0.9],
  // Still leaning a little as it lands: lifted so its rim does not dip under the ground.
  [-3, 1.8, 6, 1.3, 0.7],
  [-3.5, 0, 0, 1.4, 0.4],
  [-3.8, 0, 0, 1.55, 0.2],
  [-4, 0, 0, 1.6, 0.1],
];
function lowerAt(frame: number): Piece {
  const [x, bottom, lean, sx, sy] = LOWER[Math.min(frame, LOWER.length - 1)]!;
  // Never quite zero: a zero scale leaves no matrix to blend from.
  const fade = Math.max(dissolve(frame, LOWER.length), 1e-3);
  const scale = new THREE.Vector3(sx, sy, sx).multiplyScalar(fade);
  return {
    position: new THREE.Vector3(x, bottom + LOWER_DEPTH * scale.y, 0),
    quaternion: aboutZ(THREE.MathUtils.degToRad(lean)),
    scale,
  };
}

/** A steady random number per drop, so the splash is the same every time. */
function random(seed: number) {
  let a = seed * 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One drop, sprayed from the cut: a tiny copy of the shell, round, then a dot on the ground. */
function inkAt(i: number, frame: number) {
  const r = random(i + 1);
  const around = 2 * Math.PI * r();
  const start = new THREE.Vector3(11 * Math.cos(around), CUT_Y + 6 * (r() - 0.5), 11 * Math.sin(around));
  const v = new THREE.Vector3(
    -1.5 - 10 * r() + 2.5 * Math.cos(around),
    2 + 7 * r(),
    4 * Math.sin(around) * r(),
  );
  const size = 0.05 + 0.1 * r();
  const from = 3 + 6 * r();
  // The copy is the whole shell, 39 px tall and 24 wide: squeezed in height it is a round drop.
  const round = new THREE.Vector3(size, size * 0.62, size);
  const sunk = LOWER_DEPTH * round.y;
  const land = (v.y + Math.sqrt(v.y ** 2 + 2 * GRAVITY * (start.y - sunk))) / GRAVITY - BURST;
  const t = Math.min(frame, land) + BURST;
  const position = start.clone().addScaledVector(v, t);
  position.y -= (GRAVITY / 2) * t * t;
  const scale = round.clone();
  if (frame >= land) {
    // A dot on the ground: wide and flat.
    scale.set(size * 1.8, size * 0.62 * 0.25, size * 1.8);
    position.y = LOWER_DEPTH * scale.y;
  }
  scale.multiplyScalar(Math.max(dissolve(frame, Math.max(from, land + 1)), 1e-3));
  return { position, scale };
}

/** s_bean_die, procedural: see above. */
function solveBurst(rest: Rest, joints: Joints, frame: number): SolvedPose {
  const { parts, put, hide } = poser(rest);
  const upper = upperAt(frame),
    lower = lowerAt(frame);
  put('lowerBody', lower.quaternion, lower.position);
  put('upperBody', upper.quaternion, upper.position, { place: true });
  for (const mesh of SHELLS.lower)
    put(mesh, lower.quaternion, lower.position, { scale: MOUTH.includes(mesh) ? GONE : lower.scale });
  for (const mesh of SHELLS.upper)
    put(mesh, upper.quaternion, upper.position, { scale: MOUTH.includes(mesh) ? GONE : upper.scale });
  const eyes = rest.position.eyes!.clone().multiply(upper.scale).applyQuaternion(upper.quaternion);
  put('eyes', upper.quaternion, upper.position.clone().add(eyes), { place: true, scale: upper.scale });
  for (const side of SIDES) {
    hide(ARM(side), upper.position);
    hide(LEG(side), lower.position);
  }
  // The rig's burst points are not the model's: the solved pose names the pieces instead, so the
  // tools frame the whole splash.
  for (const id of Object.keys(joints)) delete joints[id];
  joints.upperCut = upper.position;
  joints.lowerCut = lower.position;
  for (let i = 0; i < INK; i++) joints[INK_NODE(i)] = inkAt(i, frame).position;
  return { joints, root: lower.position, rootQuaternion: lower.quaternion, parts };
}

/** The ink drops' tracks: sprayed in the death, hidden in every other animation. */
const ink: ExtraSpec = {
  setup: {
    clone: Array.from({ length: INK }, (_, i): [string, string[]] => [
      INK_NODE(i),
      ['lowerBody_1', 'upperBody_1'],
    ]),
  },
  measure: () => (at) => {
    const tracks: Record<string, number[]> = {};
    for (let i = 0; i < INK; i++) {
      const drop =
        at.name === 's_bean_die' ? inkAt(i, at.frame) : { position: new THREE.Vector3(), scale: GONE };
      tracks[`${INK_NODE(i)}.position`] = drop.position.toArray();
      tracks[`${INK_NODE(i)}.scale`] = drop.scale.toArray();
    }
    return tracks;
  },
};

const solve: NonNullable<RigSpec['solve']> = (rest, pose, origin) => {
  // The lift gives every joint its drawn x and y. The body lies in the game plane; the limbs are
  // animated in 3D (`LIMBS`), so the depth mode does not apply to the bean.
  const joints = liftPose(rest, pose as Pose, origin, 'flat');
  for (const at of Object.values(joints)) at.z = 0;
  if ('upperCentre' in pose) return solveBurst(rest, joints, frameOf_.get(pose as Pose)?.frame ?? 0);
  return solveBody(rest, joints, pose as Pose);
};

const part = (name: string, joint: string) => ({ part: name, joint, yaw: 0 });

export const spec: RigSpec = {
  root: { part: 'lowerBody', joint: 'belly' },
  bones: [...limbs('near'), ...limbs('far')],
  // The parts that are not bones. `solve` poses them itself, so `yaw` is not used.
  attach: [
    part('upperBody', 'belly'),
    ...[...SHELLS.lower, ...SHELLS.upper].map((mesh) => part(mesh, 'belly')),
    part('eyes', 'eyes'),
    ...SIDES.flatMap((side) => [part(`${side}Hand`, `${side}Hand`), part(`${side}Foot`, `${side}Foot`)]),
  ],
  depth: {},
  solve,
  extra: ink,
};

// The animations the model can play: every one but the mud stain.
const { s_bean_mud: _mud, ...animations } = bean.rig.animations;
const character: Character = { ...bean, rig: { ...bean.rig, animations } };

// The limbs are animated in 3D, not on the rig's points (`LIMBS`). In a solved pose these joints
// are where the model's limbs are.
const offRig = SIDES.flatMap((side) =>
  ['Shoulder', 'Elbow', 'Hand', 'Hip', 'Knee', 'Foot'].map((joint) => `${side}${joint}`),
);
export default { character, spec, offRig };
