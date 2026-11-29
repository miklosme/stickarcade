// The bean, posed like s_bean_stand frame 0.
//
// The sprite is a three-quarter drawing, so the model is a symmetric creature
// that stands turned YAW degrees from the walking direction (+X) toward the
// game camera (+Z), as in concept-art/renders/03-objects/bean.webp. Everything
// is laid out in the bean's own frame: FORWARD (where it looks), RIGHT (its
// right side, the near one) and up.
// - Body: horizontal elliptical slices lofted through the sprite's outline, so
//   the game view shows exactly that outline. The bean curve (the sideways
//   drift of the slice centres) lies in the bean's own front-to-back plane.
// - Limbs: one swept wire each, through the rig joints. The rig only has x and
//   y; a joint's depth follows from how far in front of the bean's shoulder
//   line (or hip line) it is held, see `depth`.
// The turn is part of the pose, not of the creature: the bite frames draw the
// bean in profile, so an animation turns it from YAW to face +X.
import * as THREE from 'three';
import { mat, named, part, rigPose, spriteSpace, tube } from '../kit';
import type { ModelSource } from '../types';

const SPRITE = 's_bean_stand';
const { at } = spriteSpace(SPRITE);

/** How far the bean is turned from +X toward the camera. */
const YAW = THREE.MathUtils.degToRad(55);
const COS = Math.cos(YAW),
  SIN = Math.sin(YAW);
/** Body width across (shoulder to shoulder) over its thickness front to back. */
const ASPECT = 1.12;
/** The x of the straight line the bean curve bends away from. */
const AXIS_X = 0.5;

const ARM_RADIUS = 1.45,
  LEG_RADIUS = 1.3;

// The body's outline in the game view, clockwise from the top, in sprite px
// (pixel p covers p..p+1). Read off the sprite with the limbs left out.
const OUTLINE_PX: [number, number][] = [
  [51.2, 53.7],
  [54.4, 54.35],
  [56.6, 55.55],
  [58.7, 57.5],
  [60.3, 59.7],
  [61.05, 62.6],
  [61.05, 66.5],
  [60.3, 71.0],
  [60.0, 75.0],
  [60.8, 79.5],
  [61.8, 83.5],
  [61.2, 87.2],
  [59.9, 90.2],
  [56.9, 92.75],
  [52.0, 93.15],
  [47.3, 92.8],
  [43.3, 90.5],
  [39.9, 87.6],
  [38.95, 84.6],
  [38.0, 80.2],
  [37.5, 76.0],
  [37.5, 72.5],
  [38.1, 68.0],
  [38.8, 65.0],
  [40.2, 62.2],
  [41.9, 59.65],
  [43.7, 57.5],
  [45.8, 55.55],
  [48.0, 54.35],
];

const outline = (() => {
  const curve = new THREE.CatmullRomCurve3(
    OUTLINE_PX.map(([x, y]) => at(x, y)),
    true,
    'centripetal',
  );
  const points = curve.getPoints(720);
  let top = points[0]!,
    bottom = points[0]!;
  for (const p of points) {
    if (p.y > top.y) top = p;
    if (p.y < bottom.y) bottom = p;
  }
  return { points, top, bottom };
})();

/** One horizontal slice of the body: an ellipse with half-axes `a` (front to back) and `b` (across). */
function section(y: number) {
  const { points, top, bottom } = outline;
  const yy = THREE.MathUtils.clamp(y, bottom.y + 1e-3, top.y - 1e-3);
  let left = Infinity,
    right = -Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i]!,
      q = points[i + 1]!;
    if (p.y === q.y || (p.y - yy) * (q.y - yy) > 0) continue;
    const x = p.x + ((yy - p.y) / (q.y - p.y)) * (q.x - p.x);
    if (x < left) left = x;
    if (x > right) right = x;
  }
  const cx = (left + right) / 2;
  // The ellipse is turned by YAW; its extent along x must be the outline's half-width.
  const a = (right - left) / 2 / Math.hypot(COS, ASPECT * SIN);
  return { cx, cz: (cx - AXIS_X) * (SIN / COS), a, b: a * ASPECT };
}

/**
 * A point on the body's skin at height y. `angle` runs from the bean's front
 * (0) over its right side (90°) around the body; `inset` pulls the point
 * toward the slice centre by that share.
 */
function skin(y: number, angle: number, inset = 0) {
  const s = section(y);
  const forward = s.a * Math.cos(angle) * (1 - inset),
    right = s.b * Math.sin(angle) * (1 - inset);
  return new THREE.Vector3(s.cx + forward * COS - right * SIN, y, s.cz + forward * SIN + right * COS);
}

/**
 * The depth of a point seen at (x, y) in the game view that is held `forward`
 * px in front of the bean's side-to-side line through the body centre at
 * height `axisY`.
 */
function depth(p: THREE.Vector3, forward: number, axisY: number) {
  const s = section(axisY);
  return s.cz - (p.x - s.cx) * (COS / SIN) + forward / SIN;
}

const deg = THREE.MathUtils.degToRad;
/** A horizontal direction in the bean's frame: `angle` from its front toward its right side. */
const heading = (angle: number) =>
  new THREE.Vector3(
    Math.cos(angle) * COS - Math.sin(angle) * SIN,
    0,
    Math.cos(angle) * SIN + Math.sin(angle) * COS,
  );

const SHOULDER_Y = at(0, 66).y,
  HIP_Y = at(0, 90).y;
// A mitt: an oval palm around the end of the arm, its outer end hanging a
// little, and a thumb stub on the side toward the body. `outward` moves the
// palm along the bean's side-to-side line, away from the body.
const HAND = { across: 3.2, height: 2.4, thickness: 1.8, droop: deg(20), outward: { near: 0.4, far: -0.3 } };
const THUMB = { inward: 0.9, forward: 0.3, down: 0.3, reach: 3.3, length: 2.0, radius: 1.2 };
const FOOT = { length: 3.7, height: 1.7, width: 1.8, splay: deg(80), offset: 1.2 };

/** The rig joints with their depth, plus the points the rig does not have. */
function pose() {
  const joints = rigPose('bean', SPRITE, 0);
  const j = (id: string) => {
    const p = joints[id];
    if (!p) throw new Error(`the bean rig has no joint ${id}`);
    return p;
  };

  // Body: the centre line, and the outline points at belly height.
  for (const id of ['crown', 'belly', 'base', 'hinge']) j(id).z = section(j(id).y).cz;
  const belly = section(j('belly').y);
  const edge = Math.atan2(-belly.b * SIN, belly.a * COS); // the angle whose skin point is the +x outline
  const front = skin(j('belly').y, edge),
    back = skin(j('belly').y, edge + Math.PI);
  for (const id of ['front', 'upperJaw', 'lowerJaw']) j(id).z = front.z;
  j('back').z = back.z;

  // Arms hang at the sides, swept a little back; the legs stand a little behind the hip line.
  const forward: Record<string, [number, number]> = {
    nearShoulder: [-2, SHOULDER_Y],
    farShoulder: [-2, SHOULDER_Y],
    nearElbow: [-3, SHOULDER_Y],
    farElbow: [-3, SHOULDER_Y],
    nearHand: [-4, SHOULDER_Y],
    farHand: [-4, SHOULDER_Y],
    nearHip: [-1.7, HIP_Y],
    farHip: [-1.7, HIP_Y],
    nearKnee: [-1.5, HIP_Y],
    farKnee: [-1.5, HIP_Y],
  };
  for (const [id, [f, axisY]] of Object.entries(forward)) j(id).z = depth(j(id), f, axisY);

  // Where each limb grows out of the body. An arm starts with two points, one
  // deep in the body and one just under the skin, so its wire leaves the body
  // square to the skin. The arms sit on the sides, a little to the back; the
  // legs start on the flanks and run down along them, as the sprite's outline does.
  const root = (y: number, angle: number, inset: number, deeper = 0.35) => [
    skin(at(0, y + 0.3).y, angle, inset + deeper),
    skin(at(0, y).y, angle, inset),
  ];

  // The wires' centre lines. Where the drawn stroke runs beside a rig joint, the
  // wire follows the stroke; the joint stays inside the wire.
  const nudge = (id: string, dx: number) =>
    j(id)
      .clone()
      .setX(j(id).x + dx);
  const path = {
    nearArm: [
      ...root(66.2, deg(100), 0.05),
      j('nearShoulder'),
      j('nearShoulder').clone().lerp(j('nearElbow'), 0.45),
      j('nearElbow'),
      j('nearHand'),
    ],
    farArm: [...root(66.8, deg(-100), 0.05), nudge('farShoulder', 0.8), nudge('farElbow', 0.8), j('farHand')],
    nearLeg: [skin(at(0, 87).y, deg(97), 0.12), j('nearHip'), j('nearKnee')],
    farLeg: [skin(at(0, 87).y, deg(-97), 0.12), nudge('farHip', 0.5), nudge('farKnee', 0.5)],
  };

  // The rig's foot joint is the middle of the foot; the leg itself ends at the ankle.
  const ankles = { near: at(39.8, 98.2), far: at(62.2, 98.2) };
  ankles.near.z = depth(ankles.near, -1.3, HIP_Y);
  ankles.far.z = depth(ankles.far, -1.3, HIP_Y);
  const feet = {
    near: { toes: heading(FOOT.splay), centre: new THREE.Vector3() },
    far: { toes: heading(-FOOT.splay), centre: new THREE.Vector3() },
  };
  for (const side of ['near', 'far'] as const) {
    const foot = feet[side];
    foot.centre.copy(ankles[side]).addScaledVector(foot.toes, FOOT.offset).setY(0);
    const joint = j(`${side}Foot`);
    joint.z = foot.centre.z + ((joint.x - foot.centre.x) / foot.toes.x) * foot.toes.z;
  }

  path.nearLeg.push(ankles.near);
  path.farLeg.push(ankles.far);

  return { joints, j, path, feet };
}

function bodyShell(material: THREE.Material) {
  const RINGS = 26,
    AROUND = 36;
  const { top, bottom } = outline;
  const positions: number[] = [],
    index: number[] = [];
  const topPole = section(top.y),
    bottomPole = section(bottom.y);
  positions.push(top.x, top.y, topPole.cz);
  for (let k = 1; k < RINGS; k++) {
    // Closer rings toward the poles, like a sphere's.
    const y = top.y - ((top.y - bottom.y) * (1 - Math.cos((Math.PI * k) / RINGS))) / 2;
    for (let i = 0; i < AROUND; i++) {
      const p = skin(y, (i / AROUND) * Math.PI * 2);
      positions.push(p.x, p.y, p.z);
    }
  }
  positions.push(bottom.x, bottom.y, bottomPole.cz);
  const ring = (k: number, i: number) => 1 + (k - 1) * AROUND + (i % AROUND);
  const last = 1 + (RINGS - 1) * AROUND;
  for (let i = 0; i < AROUND; i++) {
    index.push(0, ring(1, i + 1), ring(1, i));
    for (let k = 1; k < RINGS - 1; k++) {
      index.push(ring(k, i), ring(k, i + 1), ring(k + 1, i));
      index.push(ring(k, i + 1), ring(k + 1, i + 1), ring(k + 1, i));
    }
    index.push(ring(RINGS - 1, i), ring(RINGS - 1, i + 1), last);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return named('shell', new THREE.Mesh(geometry, material));
}

/** A bead eye sunk a little into the skin. */
function eye(name: string, angle: number, material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 8), material);
  mesh.position.copy(skin(at(0, 66.2).y, angle, 0.04));
  return named(name, mesh);
}

/** Turn a mesh so its local x axis points along `x` and its local z axis along `z` (unit vectors at right angles). */
function orient(mesh: THREE.Mesh, x: THREE.Vector3, z: THREE.Vector3) {
  mesh.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z),
  );
}

/**
 * A mitt at the end of an arm. `out` is +1 for the bean's right hand and -1 for
 * its left: the palm is widest along the bean's side-to-side line.
 */
function hand(side: 'near' | 'far', wrist: THREE.Vector3, out: 1 | -1, material: THREE.Material) {
  const outward = heading(deg(90) * out),
    forward = heading(0),
    down = new THREE.Vector3(0, -1, 0);
  const centre = wrist.clone().addScaledVector(outward, HAND.outward[side]);
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), material);
  palm.position.copy(centre);
  palm.scale.set(HAND.across, HAND.height, HAND.thickness);
  // The palm's flat sides face front and back. `out` keeps the basis right-handed for both hands.
  const flat = forward.clone().multiplyScalar(out);
  orient(
    palm,
    outward.clone().multiplyScalar(Math.cos(HAND.droop)).addScaledVector(down, Math.sin(HAND.droop)),
    flat,
  );
  const along = outward
    .clone()
    .multiplyScalar(-THUMB.inward)
    .addScaledVector(forward, THUMB.forward)
    .addScaledVector(down, THUMB.down)
    .normalize();
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), material);
  thumb.position.copy(centre).addScaledVector(along, THUMB.reach);
  thumb.scale.set(THUMB.length, THUMB.radius, THUMB.radius);
  orient(thumb, along, new THREE.Vector3().crossVectors(along, down).normalize());
  return part(`${side}Hand`, named(`${side}Palm`, palm), named(`${side}Thumb`, thumb));
}

/** A low dome planted on the ground, its long axis along `toes`. */
function foot(name: string, centre: THREE.Vector3, toes: THREE.Vector3, material: THREE.Material) {
  const profile = [new THREE.Vector2(0, 0), new THREE.Vector2(0.86, 0), new THREE.Vector2(0.97, 0.06)];
  for (let i = 0; i <= 4; i++) {
    const t = (i / 4) * (Math.PI / 2);
    profile.push(new THREE.Vector2(Math.cos(t), 0.2 + 0.8 * Math.sin(t)));
  }
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 16), material);
  mesh.position.copy(centre);
  mesh.scale.set(FOOT.length, FOOT.height, FOOT.width);
  mesh.rotation.y = Math.atan2(-toes.z, toes.x);
  return named(name, mesh);
}

const built = pose();

const model: ModelSource = {
  status: 'ready',
  faceAz: 35,
  notes: [
    'The bean stands turned 55° from its walking direction toward the camera: the sprite is a three-quarter drawing and the object render shows both eyes. Its own front is at az 35°, its sides at az 125° and −55°, its back at az −145°.',
    'In that stance it is a symmetric creature: arms on its sides swept a little back, feet turned out sideways. That puts the near limbs left of the body and the far limbs right of it, as drawn.',
    'The bite frames draw the bean in profile, so the turn is a pose: the bite animation would turn the model to face +X, where the mouth opens. No mouth is modelled and nothing sits on the front at belly height.',
    'The top of the body is up to 1 px rounder than the sprite, whose top comes to a blunt point. Followed exactly, it made a cone with a pinched tip in 3D.',
    'The bean curve is stronger from the bean’s own side (az 125°) than in the game view, where it is foreshortened. The game view is the one matched to the sprite.',
    'Limb thickness follows the sprite: arms about 3 px, legs about 2.6 px. That is thicker than the wires of the object render.',
    'Hands are oval mitts with a thumb stub toward the body, sized to the sprite’s hand blobs (8 × 5 px and 6 × 5 px). They are larger than the hands in the renders.',
    'Feet are low domes 1.7 px tall. The sprite draws the near foot 2 px tall and the far foot 1 px.',
    'Each limb is one swept wire through its rig joints, not an upper and a lower piece. A new pose rebuilds the wire from the joints.',
    'The rig’s foot joint is the middle of the foot; the leg wire ends at the ankle beside it. The far arm and far leg wires run 0.5–0.8 px outside the rig’s shoulder, elbow, hip and knee, where the drawn strokes are; the joints stay inside the wires.',
    'Eyes are beads of the palette’s pupil material, 31% down the body and 26° either side of the bean’s front, as in the turnaround.',
    'Joint depths: front, back, upperJaw and lowerJaw have the depth of the body’s outline point at belly height; the centre-line joints follow the bean curve.',
  ],
  jointDepth: Object.fromEntries(
    Object.entries(built.joints).map(([id, p]) => [id, Math.round(p.z * 10) / 10]),
  ),
  build() {
    const { j, path, feet } = pose();
    const rubber = mat.rubber();
    const bead = mat.pupil();
    const wire = { radialSegments: 10 };

    const body = part(
      'body',
      bodyShell(rubber),
      part('eyes', eye('nearEye', deg(26), bead), eye('farEye', deg(-26), bead)),
    );

    const arm = (side: 'near' | 'far', out: 1 | -1) =>
      part(
        `${side}Arm`,
        tube(`${side}ArmWire`, path[`${side}Arm`], ARM_RADIUS, rubber, { segments: 12, ...wire }),
        hand(side, j(`${side}Hand`), out, rubber),
      );
    const leg = (side: 'near' | 'far') =>
      part(
        `${side}Leg`,
        tube(`${side}LegWire`, path[`${side}Leg`], LEG_RADIUS, rubber, { segments: 6, ...wire }),
        foot(`${side}Foot`, feet[side].centre, feet[side].toes, rubber),
      );

    return part('bean', body, arm('near', 1), arm('far', -1), leg('near'), leg('far'));
  },
};

export default model;
