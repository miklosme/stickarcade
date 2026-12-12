// How the skeleton's rig (src/rig/data/skeleton.json) drives its model (blender/models/skeleton/).
// MODELS.md describes the model's parts.
//
// The skeleton is a chain of bones like the stickman, but these make it solve its own poses
// (`RigSpec.solve`):
//
//   - Its parts are rigid. The drawing changes a limb's length by up to 30% from frame to frame;
//     the model keeps every length and fits the drawing instead: the torso is one fixed length
//     (`TORSO`), arms and legs are two-bone chains that reach for the fists and feet and bend at
//     the drawn elbows and knees, and the skull rides on a rigid neck near the drawn head. So the
//     model passes near the rig points, not through them (skeleton.test.ts says how near).
//   - Shoulders and hips sit beside the spine in depth, and in the death (the `skeletonDebris`
//     rig) every piece flies on its own. While the body is whole, a piece's own joint
//     (nearShoulder, nearForearmElbow, nearHip) is the joint it shares (`WHOLE`).
//   - The skull, fists and feet have a face and a shape. The skull shows its face to the game
//     camera and rolls with the `neck` point.
//   - The sword and the shield are rigid and lie on their own rig points. The fists hold them.
//   - A loose piece that has sunk out of the picture is shrunk to nothing.
//   - The run plays on a smooth curve through its drawn poses (`RigSpec.smooth`).

import * as THREE from 'three';
import skeleton from '../rig/characters/skeleton';
import type { FrameMeta, Pose } from '../rig/rigs';
import {
  frameOf,
  liftPose,
  type BoneSpec,
  type DepthMode,
  type Rest,
  type RigSpec,
  type SolvedPart,
  type SolvedPose,
} from './solve';

type Side = 'near' | 'far';
const SIDES: Side[] = ['near', 'far'];
const UP = new THREE.Vector3(0, 1, 0);
const CAMERA = new THREE.Vector3(0, 0, 1);
const RAD = Math.PI / 180;
const aboutZ = (angle: number) => new THREE.Quaternion().setFromAxisAngle(CAMERA, angle);
const aboutY = (angle: number) => new THREE.Quaternion().setFromAxisAngle(UP, angle);
/** A piece that is not in the picture shrinks to nothing; between frames it shrinks or grows. */
const GONE = new THREE.Vector3(1e-3, 1e-3, 1e-3);
/** A bone keeps its length, so it still ends on its rig point; it loses its thickness. */
const GONE_BONE = new THREE.Vector3(1e-3, 1, 1e-3);

// The model, measured on the GLBs.
const LOWER_SPINE = 28.5;
const CHEST = 26.28;
/** The neck, from the shoulder line on the spine to the skull's centre. */
const NECK = 26;
const UPPER_ARM = 41.05;
const FOREARM = 25.54;
/** A gear model hangs on a socket in the fist. The socket's rotation in the fist, at rest. */
const SWORD_IN_FIST = aboutY(-90 * RAD).multiply(aboutZ(Math.PI));
const SHIELD_IN_FIST = aboutY(90 * RAD);
/** The sword model: the crossguard's centre and the blade's point, from the grip, along +Y. */
const GUARD = 11.5;
const POINT = 87;

// The drawing, measured on the idle frame.
/** The shield model's bottom point is this far below its grip along -Y. */
const SHIELD_BOTTOM = 78;
/**
 * The shield's top horns rise this far above its grip along +Y in the model.
 * Used when the shield is loose (in the death, where the ground cuts off its bottom point) so its
 * top edge sits on `shieldTop` instead of rising above the drawing.
 */
const GRIP_DOWN = 37;
/** The shield model's face is this far in front of its grip. The rig's line is on the face. */
const FACE = 7.5;
/** The fist holds the shield while the wrist is this near the grip (px). After that it is loose. */
const REACH = 6;
/**
 * The skull's roll is read from `neck`, the point where the neck stroke meets the skull (in the
 * death, the jaw). At this angle from `head` to `neck` the eye line is level: -97 in the run's
 * level frames, -114 in the idle, where the eyes dip a little.
 */
const SKULL_LEVEL = -105 * RAD;
/** The skull looks at the game camera and a little ahead, as in every frame. */
const SKULL_YAW = -75 * RAD;
/**
 * The shield is drawn about 25 px wide while it stands upright and about 35–40 px wide once it
 * swings in front of the body or falls: it turns its face to the camera. The rig has only the
 * shield's two end points, so that turn is taken from its lean. Degrees from edge-on.
 */
const SHIELD_TURN = { upright: 35, swung: 45, from: 5, to: 25 };
/**
 * Forward pitch of the shield's top toward the camera (degrees), while held. The model's shield
 * is 115 px tall against the drawing's ~106 px and has raised top corners; pitching it forward
 * foreshortens its height to the drawing's and levels its top edge when the shield leans in the
 * attack, while keeping its upper face in front of the torso and sword arm.
 */
const SHIELD_PITCH = { upright: 20, swung: 28 };
/** A planted or stepping foot stays level; past this lean of the shin it turns with the shin. */
const ANKLE = 30 * RAD;
/**
 * The drawing is not one body with fixed proportions: from the pelvis to the head it measures 64 to
 * 77 px, its torso 46 to 57. The model's torso (55) with the skull clear of the shoulders would
 * stand the head about 13 px above the drawn one. So the 3D torso has one length on every frame,
 * shorter than the model's by this factor; no other part changes length from frame to frame.
 */
const TORSO = 0.75;
/**
 * The model's skull is 39 px tall against the sprite head's 34.5 px (37.5 px wide with its black
 * outline). A single uniform scale on every frame matches the sprite's size without squashing the
 * skull, just as `TORSO` scales the spine.
 */
const SKULL_SCALE = 0.98;
/**
 * From the shoulder line to the skull's centre. At 23 the scaled jaw (17.4 under the centre) clears
 * the shoulder balls (3.6 thick); at 36 the neck (26 long) still reaches into the skull. In between
 * the skull follows the drawn head; outside, it is held at the limit.
 */
const NECK_RANGE = [23, 36] as const;
/**
 * A limb whose drawn hand or foot is out of its reach is stretched by up to this factor, so that a
 * planted foot stays on the ground (the run reaches up to 6% past the leg's length); further out,
 * the limb stops short.
 */
const MAX_STRETCH = 1.06;
/**
 * A limb that only turned would snap straight when its drawn hand or foot moves out to full reach
 * (the run's frame 7), the knee leaping half a frame. Over the last 5% of its reach the limb eases
 * out instead: it straightens slower and slower and the rest is taken up by a slight stretch, so
 * the hand or foot still lands where it is drawn.
 */
const SOFT = 0.05;
/**
 * Near full stretch a small change in the hand-drawn knee moves a rigid knee a lot, and the knees
 * shook in the run. So a knee also leans toward a steady bend, forward and out to its own side at
 * this angle from the game plane, with this weight against matching the drawn knee (1 would weigh a
 * pixel of either the same). It costs about a pixel of match on average.
 */
const KNEE_OUT = 75 * RAD;
const KNEE_PULL = 0.3;
/** The frame's bottom edge is y 200. A loose piece with every point below this has sunk. */
const SUNK = 203.5;

/** The joints a loose piece has for itself, and the joint each one is while the body is whole. */
const WHOLE: Record<string, string> = {
  nearShoulder: 'chest',
  farShoulder: 'chest',
  nearForearmElbow: 'nearElbow',
  farForearmElbow: 'farElbow',
  nearHip: 'pelvis',
  farHip: 'pelvis',
};

const limbs = (side: Side): BoneSpec[] => {
  const z = side === 'near' ? 1 : -1;
  return [
    // In the T-pose the arms point at and away from the camera. Lowered into the game plane, the
    // side that was up faces the camera on the near arm, and the side that was down on the far one.
    {
      part: `${side}UpperArm`,
      from: `${side}Shoulder`,
      to: `${side}Elbow`,
      tip: [0, 0, z * UPPER_ARM],
      camera: [0, z, 0],
    },
    {
      part: `${side}Forearm`,
      from: `${side}ForearmElbow`,
      to: `${side}Hand`,
      tip: [0, 0, z * FOREARM],
      camera: [0, z, 0],
    },
    { part: `${side}Thigh`, from: `${side}Hip`, to: `${side}Knee` },
    { part: `${side}Shin`, from: `${side}Knee`, to: `${side}Foot` },
  ];
};

/**
 * Two rigid bones from `root` toward `target`. Out of reach, both are stretched by up to
 * MAX_STRETCH, then the chain stops short of the target. The middle joint (elbow, knee) can be
 * anywhere on a circle round the line from root to target; it goes where it is seen nearest the
 * drawn joint `pole` from the game camera, so a limb drawn shorter than the model's bends toward or
 * away from the camera rather than sideways.
 *
 * Seen from the camera, a bend toward it and the same bend away from it look alike, and a choice
 * made frame by frame flips between them: the knee jumps 20 px in depth from one in-between to
 * the next. So a limb only ever bends to one side, `outward`: +1 toward the camera, -1 away.
 */
function twoBones(
  root: THREE.Vector3,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  [a, b]: [number, number],
  outward: number,
  steady?: { towards: THREE.Vector3; pull: number },
) {
  const axis = target.clone().sub(root);
  const distance = axis.length();
  if (distance < 1e-6) axis.set(0, -1, 0);
  axis.normalize();
  const soft = SOFT * (a + b),
    hard = a + b - soft;
  const reach = distance > hard ? hard + soft * (1 - Math.exp(-(distance - hard) / soft)) : distance;
  const stretch = THREE.MathUtils.clamp(distance / reach, 1, MAX_STRETCH);
  const [l1, l2] = [a * stretch, b * stretch];
  const r = THREE.MathUtils.clamp(distance, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-6);
  const along = (l1 * l1 - l2 * l2 + r * r) / (2 * r);
  const radius = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const centre = root.clone().addScaledVector(axis, along);
  const e1 = new THREE.Vector3().crossVectors(axis, Math.abs(axis.z) < 0.9 ? CAMERA : UP).normalize();
  const e2 = new THREE.Vector3().crossVectors(axis, e1);
  const at = (angle: number) =>
    centre
      .clone()
      .addScaledVector(e1, radius * Math.cos(angle))
      .addScaledVector(e2, radius * Math.sin(angle));
  const toward = steady && steady.towards.clone().addScaledVector(axis, -steady.towards.dot(axis));
  const settled =
    toward && toward.lengthSq() > 1e-9 && centre.clone().addScaledVector(toward.normalize(), radius);
  const cost = (angle: number) => {
    const q = at(angle);
    const inward = Math.max(0, -outward * (q.z - centre.z));
    const drift = settled ? steady!.pull * q.distanceToSquared(settled) : 0;
    return (q.x - pole.x) ** 2 + (q.y - pole.y) ** 2 + 1e3 * inward ** 2 + drift;
  };
  // Coarse, then fine.
  let best = 0;
  for (let i = 1; i < 72; i++) if (cost((i * Math.PI) / 36) < cost(best)) best = (i * Math.PI) / 36;
  for (let step = Math.PI / 72; step > 1e-5; step /= 2)
    for (const next of [best - step, best + step]) if (cost(next) < cost(best)) best = next;
  return { joint: at(best), end: root.clone().addScaledVector(axis, r), stretch };
}

function solve(
  rest: Rest,
  source: Pose,
  origin: { x: number; y: number },
  mode: DepthMode,
  meta?: FrameMeta,
): SolvedPose {
  const whole = !('nearShoulder' in source);
  const drawn: Pose = { ...source };
  for (const [own, shared] of Object.entries(WHOLE))
    if (!drawn[own] && drawn[shared]) drawn[own] = drawn[shared]!;
  const joints = liftPose(rest, drawn, origin, mode);
  // An elbow is one point while the arm is whole. `foreshorten` moved the upper arm's end only.
  if (whole)
    for (const side of SIDES) {
      const elbow = joints[`${side}Elbow`]!,
        own = joints[`${side}ForearmElbow`]!;
      joints[`${side}Hand`]!.z += elbow.z - own.z;
      own.z = elbow.z;
    }
  const at = (id: string) => {
    const point = joints[id];
    if (!point) throw new Error(`skeleton: the pose has no ${id}`);
    return point;
  };
  const flat = (v: THREE.Vector3) => v.clone().setZ(0);
  const inferred = new Set(meta?.inferred ?? []);
  /** A loose piece whose points are all below the frame's bottom edge, or all inferred (absent in the drawing). */
  const sunk = (...ids: string[]) =>
    !whole && (ids.every((id) => source[id]![1] >= SUNK) || ids.every((id) => inferred.has(id)));
  const boneOf = new Map(rest.bones.map((b) => [b.spec.part, b]));

  // The shield stands on the line from `shieldTip` to `shieldTop`, its face ahead and partly
  // toward the camera. While held, its top pitches forward toward the camera (`SHIELD_PITCH`) so
  // its projected height and top edge match the drawing and its upper face stays in front of the
  // torso and sword arm.
  const top = at('shieldTop'),
    tip = at('shieldTip'),
    up2d = top.clone().sub(tip).setZ(0).normalize();
  const ahead = new THREE.Vector3(up2d.y, -up2d.x, 0);
  const swing = THREE.MathUtils.smoothstep(up2d.angleTo(UP) / RAD, SHIELD_TURN.from, SHIELD_TURN.to);
  const turn =
    (whole ? THREE.MathUtils.lerp(SHIELD_TURN.upright, SHIELD_TURN.swung, swing) : SHIELD_TURN.upright) * RAD;
  const pitch = whole ? THREE.MathUtils.lerp(SHIELD_PITCH.upright, SHIELD_PITCH.swung, swing) * RAD : 0;
  const up = up2d.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(CAMERA, Math.sin(pitch));
  const camPerp = new THREE.Vector3().crossVectors(ahead, up);
  const face = ahead.clone().multiplyScalar(Math.cos(turn)).addScaledVector(camPerp, Math.sin(turn));
  const shield = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, face), up, face),
  );
  const wrist = at('farHand');
  let handle: THREE.Vector3;
  if (whole) {
    // Anchor the shield's bottom point `(0, -SHIELD_BOTTOM, FACE)` on `shieldTip`, with the grip at `wrist.z`.
    handle = tip.clone().setZ(0).addScaledVector(up, SHIELD_BOTTOM).addScaledVector(face, -FACE);
    const dz = wrist.z - handle.z;
    handle.z = wrist.z;
    tip.z = dz;
    top.z = tip.z + top.clone().sub(tip).setZ(0).length() * Math.tan(pitch);
  } else {
    handle = top
      .clone()
      .addScaledVector(up2d, -GRIP_DOWN)
      .addScaledVector(ahead, -FACE * Math.cos(turn))
      .setZ(wrist.z);
    top.z = tip.z = handle.z + face.z * FACE;
  }
  // While the body is whole the far fist holds the shield; in the death it falls away once the
  // wrist leaves the grip.
  const holding = whole || Math.hypot(handle.x - wrist.x, handle.y - wrist.y) <= REACH;

  // The sword lies from `swordHilt` to `swordTip` with its flat toward the camera. It is rigid: a
  // blade drawn short (the stab, and wherever the frame's edge cuts it off) leans toward the
  // camera instead, so its point stays where it is drawn. The near fist is shaped around the
  // grip and stays on it, in the death too.
  const hilt = at('swordHilt'),
    blade = at('swordTip').clone().sub(hilt).setZ(0);
  // A little under the model's length, so that a blade drawn at full length lies flat.
  blade.z = Math.sqrt(Math.max(0, (POINT - GUARD - 1.5) ** 2 - blade.lengthSq()));
  const sword = frameOf(blade, CAMERA, UP);
  const bladeAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(sword);
  // When the shield swings across the body in the attack (frames 6–9, lean > 28°), keep the sword
  // arm behind the shield and place the sword fist just in front of the shield's face at the grip,
  // as the sprite draws it. In the wind-up (frame 5, sword raised above the head), keep the sword
  // arm behind the skull so the forearm does not cross the face.
  const armBehindShield = whole && up2d.angleTo(UP) / RAD > 28;
  const grip = hilt.clone().addScaledVector(bladeAxis, -GUARD).setZ(at('nearHand').z);
  const armBehindSkull = whole && grip.y > at('head').y;
  if (armBehindSkull) {
    grip.z = -12;
  } else if (armBehindShield && grip.y < top.y && face.z > 0.2) {
    const p0 = handle.clone().addScaledVector(face, FACE);
    const shieldZAtGrip = p0.z - (face.x * (grip.x - p0.x) + face.y * (grip.y - p0.y)) / face.z;
    grip.z = shieldZAtGrip + 9;
  }
  hilt.z = grip.z + bladeAxis.z * GUARD;
  at('swordTip').z = grip.z + bladeAxis.z * POINT;

  // Where each bone starts, which way it points and its length factor.
  const plan: Record<string, { from: THREE.Vector3; dir: THREE.Vector3; stretch: number }> = {};
  /** Where a joint is on the model, where that differs from the drawing. */
  const placed: Record<string, THREE.Vector3> = {};
  const pelvis = at('pelvis');
  let lean: THREE.Vector3, skull: THREE.Vector3;
  if (whole) {
    // A rigid torso along the drawn one: the lower spine toward `spine`, the chest from there
    // toward `chest`.
    lean = flat(at('spine').clone().sub(pelvis)).normalize();
    const bend = pelvis.clone().addScaledVector(lean, TORSO * LOWER_SPINE);
    const chest = flat(at('chest').clone().sub(at('spine'))).normalize();
    const shoulders = bend.clone().addScaledVector(chest, TORSO * CHEST);
    plan.lowerSpine = { from: pelvis, dir: lean, stretch: TORSO };
    plan.chest = { from: bend, dir: chest, stretch: TORSO };
    // The skull: at the drawn head, held within the neck's distance from the shoulders.
    const neck = flat(at('head').clone().sub(shoulders));
    skull = shoulders
      .clone()
      .addScaledVector(neck.clone().normalize(), THREE.MathUtils.clamp(neck.length(), ...NECK_RANGE));
    if (armBehindSkull) skull.z = 16;
    plan.neck = { from: shoulders, dir: skull.clone().sub(shoulders), stretch: 1 };
    // Rigid arms to the fists, rigid legs to the feet, bent at the drawn elbows and knees.
    const fists = { near: grip, far: holding ? handle : wrist };
    const kneeBehindShield = whole && swing > 0.5;
    for (const side of SIDES) {
      const shoulder = shoulders.clone().setZ(at(`${side}Shoulder`).z);
      // The far elbow bends toward the camera to reach round to the shield's handle; the near elbow
      // bends away from the camera while the shield swings in front of the body or the sword is
      // raised behind the skull. Knees bend to their own side, except the near knee bends back
      // when tucked behind the swung shield.
      const arm = twoBones(
        shoulder,
        fists[side],
        at(`${side}Elbow`),
        [boneOf.get(`${side}UpperArm`)!.length, boneOf.get(`${side}Forearm`)!.length],
        side === 'near' && (armBehindShield || armBehindSkull) ? -1 : 1,
      );
      plan[`${side}UpperArm`] = {
        from: shoulder,
        dir: arm.joint.clone().sub(shoulder),
        stretch: arm.stretch,
      };
      plan[`${side}Forearm`] = { from: arm.joint, dir: arm.end.clone().sub(arm.joint), stretch: arm.stretch };
      placed[`${side}Hand`] = arm.end;
      const hip = pelvis.clone().setZ(at(`${side}Hip`).z);
      const foot = at(`${side}Foot`).clone();
      if (side === 'near' && kneeBehindShield) {
        hip.z = -14;
        foot.z = -18;
      }
      const kneeOut = side === 'near' && !kneeBehindShield ? 1 : -1;
      const leg = twoBones(
        hip,
        foot,
        at(`${side}Knee`),
        [boneOf.get(`${side}Thigh`)!.length, boneOf.get(`${side}Shin`)!.length],
        kneeOut,
        {
          towards: new THREE.Vector3(Math.cos(KNEE_OUT), 0, kneeOut * Math.sin(KNEE_OUT)),
          pull: KNEE_PULL,
        },
      );
      plan[`${side}Thigh`] = { from: hip, dir: leg.joint.clone().sub(hip), stretch: leg.stretch };
      plan[`${side}Shin`] = { from: leg.joint, dir: leg.end.clone().sub(leg.joint), stretch: leg.stretch };
      placed[`${side}Foot`] = leg.end;
    }
  } else {
    // Loose pieces: each bone keeps its length from its drawn first end. Drawn shorter, it tips
    // toward the camera (near pieces) or away from it, so that its far end is where it is drawn;
    // drawn longer, it stops short. A bone that goes on from another starts at that one's depth.
    lean = flat(at('spine').clone().sub(pelvis)).normalize();
    skull = at('head');
    // Hidden once the body comes apart.
    plan.neck = { from: at('chest'), dir: skull.clone().sub(at('chest')), stretch: 1 };
    const depth: Record<string, number> = {};
    for (const bone of rest.bones) {
      const { part, from, to } = bone.spec;
      if (part === 'pelvis' || part === 'neck') continue;
      const start = at(from).clone();
      start.z = depth[from] ?? start.z;
      const length = bone.length * (part === 'lowerSpine' || part === 'chest' ? TORSO : 1);
      const dir = flat(at(to).clone().sub(start));
      if (dir.length() > length) dir.setLength(length);
      else dir.z = (part.startsWith('near') ? 1 : -1) * Math.sqrt(length ** 2 - dir.lengthSq());
      const end = start.clone().add(dir);
      depth[to] = end.z;
      placed[to] = end;
      plan[part] = { from: start, dir, stretch: length / bone.length };
    }
  }

  const parts: Record<string, SolvedPart> = {};
  const bones = new Set(rest.bones.map((b) => b.spec.part));
  /** Part → its orientation and the place of its origin, in model space. */
  const turned: Record<string, THREE.Quaternion> = {};
  const origins: Record<string, THREE.Vector3> = {};
  const put = (
    part: string,
    where: THREE.Vector3,
    orientation: THREE.Quaternion,
    stretch = 1,
    gone = false,
    size = 1,
  ) => {
    const above = rest.parent[part];
    turned[part] = orientation;
    origins[part] = where;
    const back = above ? turned[above]!.clone().invert() : new THREE.Quaternion();
    parts[part] = {
      quaternion: back.clone().multiply(orientation),
      stretch,
      scale: gone ? (bones.has(part) ? GONE_BONE : GONE).clone() : new THREE.Vector3(size, size, size),
      position: above ? where.clone().sub(origins[above]!).applyQuaternion(back) : where.clone(),
    };
  };

  // The hip bone leans with the lower spine.
  const root = aboutZ(Math.atan2(-lean.x, lean.y));
  for (const bone of rest.bones) {
    const { part, from, to } = bone.spec;
    // The neck holds the skull on the torso; once the body comes apart it is gone.
    const gone = sunk(from, to) || (part === 'neck' && !whole);
    if (part === 'pelvis') {
      put(part, pelvis, root, 1, gone);
      continue;
    }
    const { from: start, dir, stretch } = plan[part]!;
    const orientation =
      dir.length() < 1e-4
        ? turned[rest.parent[part]!]!.clone()
        : frameOf(dir, CAMERA, UP).multiply(bone.frame.clone().invert());
    put(part, start, orientation, stretch, gone);
  }

  const neck = at('neck').clone().sub(at('head'));
  put(
    'skull',
    skull,
    aboutZ(Math.atan2(neck.y, neck.x) - SKULL_LEVEL).multiply(aboutY(SKULL_YAW)),
    1,
    sunk('head'),
    SKULL_SCALE,
  );

  for (const side of SIDES) {
    const foot = placed[`${side}Foot`]!;
    const shin = foot.clone().sub(plan[`${side}Shin`]!.from);
    const tilt = Math.atan2(shin.x, -shin.y);
    // A loose leg is one rigid piece, foot and all.
    const level = whole ? THREE.MathUtils.clamp(tilt, -ANKLE, ANKLE) : 0;
    put(`${side}Foot`, foot, aboutZ(tilt - level), 1, sunk(`${side}Knee`, `${side}Foot`));
  }

  put(
    'nearHand',
    grip,
    sword.clone().multiply(SWORD_IN_FIST.clone().invert()),
    1,
    sunk('swordHilt', 'swordTip'),
  );
  const shieldGone = sunk('shieldTop', 'shieldTip');
  if (holding)
    put('farHand', handle, shield.clone().multiply(SHIELD_IN_FIST.clone().invert()), 1, shieldGone);
  // The shield hangs in the fist, so the fist can only go once the shield has.
  else
    put(
      'farHand',
      placed.farHand ?? wrist,
      turned.farForearm!.clone(),
      1,
      shieldGone && sunk('farForearmElbow', 'farHand'),
    );
  put('socket_shield', handle, shield, 1, shieldGone && !sunk('farForearmElbow', 'farHand') && !holding);

  // The joints a whole body does not have are not part of the pose.
  for (const own of Object.keys(WHOLE)) if (!(own in source)) delete joints[own];
  return { joints, root: pelvis.clone(), rootQuaternion: root, parts };
}

export const spec: RigSpec = {
  root: { part: 'pelvis', joint: 'pelvis' },
  bones: [
    // The hip bone is also the root. It is listed as a bone so that it can be hidden in the death
    // without hiding the pieces that hang from it.
    { part: 'pelvis', from: 'pelvis', to: 'spine', tip: [0, LOWER_SPINE, 0] },
    { part: 'lowerSpine', from: 'pelvis', to: 'spine' },
    // The shoulders are beside the chest joint in depth, so the chest's far end is given here.
    { part: 'chest', from: 'spine', to: 'chest', tip: [0, CHEST, 0] },
    { part: 'neck', from: 'chest', to: 'head', tip: [0, NECK, 0] },
    ...limbs('near'),
    ...limbs('far'),
  ],
  // Parts that are never stretched. `solve` turns and places them; the yaw is not used.
  attach: [
    { part: 'skull', joint: 'head', yaw: 0 },
    { part: 'nearHand', joint: 'nearHand', yaw: 0 },
    { part: 'farHand', joint: 'farHand', yaw: 0 },
    { part: 'socket_shield', joint: 'farHand', yaw: 0 },
    { part: 'nearFoot', joint: 'nearFoot', yaw: 0 },
    { part: 'farFoot', joint: 'farFoot', yaw: 0 },
  ],
  // Shoulders (16.5), hips, knees and feet (8) keep the depths of the model's rest pose. The arms
  // are in a T-pose there, so theirs are chosen here, from what the drawing puts in front of what:
  // the shield hides the far forearm, and in the stab it covers the body while the sword fist is
  // drawn on top of it. So the far hand comes round in front of the body and the sword arm stays
  // nearer the camera than the shield.
  depth: {
    nearElbow: 28,
    nearForearmElbow: 28,
    nearHand: 40,
    farElbow: -4,
    farForearmElbow: -4,
    farHand: 14,
  },
  solve,
  // The run's drawing moves in fits: it holds its first pose for two frames (0 and 1), its feet
  // move unevenly and its hips lurch 7 px at the loop. The 3D run eases each drawn point 40% of the
  // way toward the middle of its neighbours (a drawn point moves up to 2.8 px, a planted foot lifts
  // up to 1 px), follows a smooth curve through them and plays frame 1 as the in-between of frames
  // 0 and 2. Nothing in the run has a gameplay meaning.
  smooth: { s_skeleton_run: { steps: 4, held: [1], settle: 0.4 } },
};

export default {
  character: skeleton,
  spec,
  // Rigid parts pass near the rig points, not through them: skeleton.test.ts says how near.
  offRig: [...new Set(Object.values(skeleton.rigs).flatMap((s) => s.joints.map((j) => j.id)))],
};
