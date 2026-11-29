// The player, posed like s_stickman_stand frame 0: a black rubber stick figure
// with a ring head (a black shell around a pale face ball), one arm cocked
// behind the body and the other hanging in front.
//
// Every centreline below is traced from the sprite's pixels, in sprite px
// (+Y down, `at` converts). The rig joints sit inside the limbs; depth (z) is
// this file's choice and is recorded in `jointDepth`. Near and far are the rig's
// sides: near is the character's right, toward the game camera.
import * as THREE from 'three';
import { mat, named, part, rigPose, spriteSpace } from '../kit';
import type { ModelSource } from '../types';

const SPRITE = 's_stickman_stand';

/** How far each rig joint sits toward the game camera. */
const DEPTH = {
  head: 0,
  neck: 0,
  chest: 0,
  spine: 0,
  pelvis: 0,
  nearElbow: 11,
  nearHand: 4,
  farElbow: -9,
  farHand: -6,
  nearKnee: 3,
  nearFoot: 6,
  farKnee: -3,
  farFoot: -6,
};

/** Half the thickness of the hips along Z. The sprite only fixes their width along X (7 px). */
const HIP_DEPTH = 2.3;

// --- the head -------------------------------------------------------------------
// The sprite's ring is a hand-drawn loop, 39 px wide and 37 px tall. The best
// upright ellipse through its outer edge is centred on (108.7, 49.7).
const HEAD = { x: 108.7, y: 49.7 };
/** Up-down and front-back radius of the shell. */
const HEAD_R = 18.65;
/** Ear-to-ear stretch that gives the 39 px width. */
const HEAD_WIDE = 19.7 / HEAD_R;
/** The head's turn toward the game camera, from facing along +X. 90° would face the camera. */
const HEAD_YAW = THREE.MathUtils.degToRad(78);
/** Thickness of the shell over the face ball. */
const RIM = 1.4;
/** The rim is a bead around the opening, this much proud of the shell. */
const RIM_PROUD = 0.35;
/** Polar angle (from the face axis) of the rim: the opening shows about 14.5 px of face. */
const RIM_ANGLE = THREE.MathUtils.degToRad(60.5);
/** The face ball, just proud of the inner edge of the rim. */
const FACE_R = HEAD_R - RIM + 0.15;
/** Each eye's angle to the side of the face axis and below the head's equator. */
const EYE_SIDE = THREE.MathUtils.degToRad(30);
const EYE_DROP = THREE.MathUtils.degToRad(-10.5);
const LID_LENGTH = 9.4;
const LID_R = 1;
const PUPIL_R = 2.6;

/** A smooth curve through points; two points make a straight line. */
function centreline(points: THREE.Vector3[]): THREE.Curve<THREE.Vector3> {
  return points.length === 2
    ? new THREE.LineCurve3(points[0]!, points[1]!)
    : new THREE.CatmullRomCurve3(points, false, 'centripetal');
}

/** The stretch of a curve between two of its parameters. */
class Span extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly base: THREE.Curve<THREE.Vector3>,
    private readonly from: number,
    private readonly to: number,
  ) {
    super();
  }
  override getPoint(t: number, target = new THREE.Vector3()) {
    return this.base.getPoint(this.from + (this.to - this.from) * t, target);
  }
}

/**
 * One smooth centreline through `points`, cut in two at the point with index
 * `joint`: a limb whose two segments meet without a crease.
 */
function cutAt(points: THREE.Vector3[], joint: number): [Span, Span] {
  const whole = centreline(points),
    t = joint / (points.length - 1);
  return [new Span(whole, 0, t), new Span(whole, t, 1)];
}

interface SweepOptions {
  segments?: number;
  radial?: number;
  capRings?: number;
  /** Length of the start and end cap in end radii: 1 is a hemisphere, less is flatter. */
  caps?: [number, number];
  /** Squash of the cross-section along Z (depth) at t: 1 is round. The game view does not change. */
  deep?: (t: number) => number;
}

/**
 * A round tube swept along a path, like kit.tube, with a few more controls: the
 * number of cap rings (the triangle budget), flattened end caps, a cross-section
 * squashed in depth, and normals that follow a taper.
 */
function sweep(
  name: string,
  path: THREE.Vector3[] | THREE.Curve<THREE.Vector3>,
  radius: number | ((t: number) => number),
  material: THREE.Material,
  { segments = 6, radial = 12, capRings = 3, caps = [1, 1], deep }: SweepOptions = {},
): THREE.Mesh {
  const curve = Array.isArray(path) ? centreline(path) : path;
  const r = typeof radius === 'number' ? () => radius : radius;
  const length = curve.getLength();
  const frames = curve.computeFrenetFrames(segments, false);
  // Each row is a ring: where it is on the curve, how far it is pushed along
  // the tangent, its radius, and its normal as (radial, along) parts.
  const rows: { i: number; along: number; ring: number; nr: number; na: number }[] = [];
  const cap = (i: number, sign: number, j: number) => {
    const a = (j / capRings) * (Math.PI / 2),
      k = caps[i === 0 ? 0 : 1],
      end = r(i === 0 ? 0 : 1);
    const n = new THREE.Vector2(k * Math.cos(a), sign * Math.sin(a)).normalize();
    rows.push({ i, along: sign * k * end * Math.sin(a), ring: end * Math.cos(a), nr: n.x, na: n.y });
  };
  for (let j = capRings; j >= 1; j--) cap(0, -1, j);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments,
      d = 0.5 / segments;
    const slope =
      (r(Math.min(1, t + d)) - r(Math.max(0, t - d))) / ((Math.min(1, t + d) - Math.max(0, t - d)) * length);
    const n = new THREE.Vector2(1, -slope).normalize();
    rows.push({ i, along: 0, ring: r(t), nr: n.x, na: n.y });
  }
  for (let j = 1; j <= capRings; j++) cap(segments, 1, j);

  const pos: number[] = [],
    nor: number[] = [],
    idx: number[] = [];
  const p = new THREE.Vector3(),
    out = new THREE.Vector3();
  for (const row of rows) {
    const N = frames.normals[row.i]!,
      B = frames.binormals[row.i]!,
      T = frames.tangents[row.i]!;
    curve.getPointAt(row.i / segments, p);
    const squash = deep?.(row.i / segments) ?? 1;
    for (let k = 0; k <= radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      out.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      out.multiplyScalar(row.ring).addScaledVector(T, row.along);
      pos.push(p.x + out.x, p.y + out.y, p.z + out.z * squash);
      out.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      out.multiplyScalar(row.nr).addScaledVector(T, row.na);
      out.z /= squash;
      out.normalize();
      nor.push(out.x, out.y, out.z);
    }
  }
  const ring = radial + 1;
  for (let j = 0; j < rows.length - 1; j++)
    for (let k = 0; k < radial; k++) {
      const a = j * ring + k,
        b = a + ring;
      // A pole row has no width: its quad is one triangle.
      if (rows[j]!.ring > 1e-6) idx.push(a, a + 1, b);
      if (rows[j + 1]!.ring > 1e-6) idx.push(b, a + 1, b + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setIndex(idx);
  return named(name, new THREE.Mesh(geometry, material));
}

/**
 * A surface of revolution around +X. `profile` runs from the back to the front
 * as [along the axis, distance from it]; `wide` stretches it along Z.
 */
function revolve(
  name: string,
  profile: [w: number, rho: number][],
  material: THREE.Material,
  { radial = 44, wide = 1 } = {},
): THREE.Mesh {
  const pos: number[] = [],
    nor: number[] = [],
    idx: number[] = [];
  const n = new THREE.Vector3();
  profile.forEach(([w, rho], i) => {
    const a = profile[Math.max(0, i - 1)]!,
      b = profile[Math.min(profile.length - 1, i + 1)]!;
    // The outward normal in the profile plane; on the axis it points along it.
    let nw = -(b[1] - a[1]),
      nr = b[0] - a[0];
    if (rho < 1e-6) {
      nw = Math.sign(nw) || 1;
      nr = 0;
    }
    for (let k = 0; k <= radial; k++) {
      const u = (k / radial) * Math.PI * 2;
      pos.push(w, rho * Math.cos(u), rho * Math.sin(u) * wide);
      n.set(nw, nr * Math.cos(u), (nr * Math.sin(u)) / wide).normalize();
      nor.push(n.x, n.y, n.z);
    }
  });
  const ring = radial + 1;
  for (let i = 0; i < profile.length - 1; i++)
    for (let k = 0; k < radial; k++) {
      const a = i * ring + k,
        b = a + ring;
      if (profile[i]![1] > 1e-6) idx.push(a, a + 1, b);
      if (profile[i + 1]![1] > 1e-6) idx.push(b, a + 1, b + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setIndex(idx);
  return named(name, new THREE.Mesh(geometry, material));
}

/** A point at polar angle `theta` from the face axis, `r` from the head centre, as [w, rho]. */
const polar = (r: number, theta: number): [number, number] => [r * Math.cos(theta), r * Math.sin(theta)];

/** The head in its own space: the centre at the origin, the face looking along +X, +Z the near side. */
function buildHead(rubber: THREE.Material): THREE.Object3D[] {
  // The shell: a ball from the back pole round to the opening, then a rounded
  // rim that turns in to the face ball.
  const shell: [number, number][] = [];
  // The bead's cross-section is a circle centred in the shell's thickness. It
  // leaves the ball at `from` (behind its centre), is outermost at 0, points at
  // the front pole at 90° and ends under the face at 180°.
  const bead = RIM / 2 + RIM_PROUD,
    [cw, cr] = polar(HEAD_R - RIM / 2, RIM_ANGLE),
    from = -Math.acos(RIM / 2 / bead);
  const shellEnd = RIM_ANGLE - (bead * Math.sin(from)) / HEAD_R;
  const steps = 15;
  for (let i = 0; i < steps; i++) shell.push(polar(HEAD_R, Math.PI + (shellEnd - Math.PI) * (i / steps)));
  shell[0] = [-HEAD_R, 0];
  for (let j = 0; j <= 7; j++) {
    const beta = from + (j / 7) * (Math.PI - from);
    shell.push([
      cw + bead * (Math.cos(beta) * Math.cos(RIM_ANGLE) + Math.sin(beta) * Math.sin(RIM_ANGLE)),
      cr + bead * (Math.cos(beta) * Math.sin(RIM_ANGLE) - Math.sin(beta) * Math.cos(RIM_ANGLE)),
    ]);
  }
  // The face: the front of a pale ball that sits just under the shell.
  const face: [number, number][] = [];
  const faceEdge = RIM_ANGLE + THREE.MathUtils.degToRad(6);
  for (let i = 0; i <= 7; i++) face.push(polar(FACE_R, faceEdge * (1 - i / 7)));
  face[7] = [FACE_R, 0];

  const pupilMaterial = mat.pupil();
  /** A point on the face ball: `side` toward +Z, `up` above the equator (radians). */
  const onFace = (side: number, up: number, lift = 0) =>
    new THREE.Vector3(
      (FACE_R + lift) * Math.cos(up) * Math.cos(side),
      (FACE_R + lift) * Math.sin(up),
      (FACE_R + lift) * Math.cos(up) * Math.sin(side) * HEAD_WIDE,
    );
  const eye = (name: string, side: number) => {
    const half = LID_LENGTH / 2 / (FACE_R * Math.cos(EYE_DROP));
    // The half-closed lid: a bar lying in the face.
    const lid = sweep(
      'lid',
      [-1, -0.5, 0, 0.5, 1].map((s) => onFace(side + s * half, EYE_DROP)),
      LID_R,
      pupilMaterial,
      { segments: 5, radial: 8, capRings: 2 },
    );
    // The pupil: the lower half of a flat lens hanging under the lid.
    const centre = onFace(side, EYE_DROP),
      normal = new THREE.Vector3(centre.x, centre.y, centre.z / (HEAD_WIDE * HEAD_WIDE)).normalize(),
      up = normal
        .clone()
        .cross(onFace(side - 0.01, EYE_DROP).sub(onFace(side + 0.01, EYE_DROP)))
        .normalize(),
      right = up.clone().cross(normal);
    const pupil = named(
      'pupil',
      new THREE.Mesh(
        new THREE.SphereGeometry(PUPIL_R, 14, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
        pupilMaterial,
      ),
    );
    pupil.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
    pupil.scale.set(1, 0.95, 0.34);
    pupil.position.copy(centre).addScaledVector(up, -0.2);
    return part(name, lid, pupil);
  };

  return [
    revolve('headShell', shell, rubber, { wide: HEAD_WIDE }),
    revolve('face', face, mat.face(), { wide: HEAD_WIDE }),
    eye('nearEye', EYE_SIDE),
    eye('farEye', -EYE_SIDE),
  ];
}

/** A radius that changes along a limb: `stops` is t, radius, t, radius, … with rising t. */
function ramp(...stops: number[]) {
  return (t: number) => {
    if (t <= stops[0]!) return stops[1]!;
    for (let i = 2; i < stops.length; i += 2) {
      const t0 = stops[i - 2]!,
        t1 = stops[i]!;
      if (t <= t1) return stops[i - 1]! + ((stops[i + 1]! - stops[i - 1]!) * (t - t0)) / (t1 - t0);
    }
    return stops[stops.length - 1]!;
  };
}

function build(): THREE.Object3D {
  const { at } = spriteSpace(SPRITE);
  const rig = rigPose('stickman', SPRITE, 0);
  const rubber = mat.rubber();

  /** A rig joint at its depth, moved by (dx, dy) sprite px onto the centre of the sprite's stroke. */
  const joint = (id: keyof typeof DEPTH, dx = 0, dy = 0) =>
    rig[id]!.clone().add(new THREE.Vector3(dx, -dy, DEPTH[id]));
  /** One limb segment along a model-space path, with its origin at the start so it turns about that joint. */
  const segment = (
    name: string,
    path: THREE.Vector3[] | THREE.Curve<THREE.Vector3>,
    radius: number | ((t: number) => number),
    options?: SweepOptions,
  ) => {
    const mesh = sweep(name, path, radius, rubber, options);
    const origin = Array.isArray(path) ? path[0]! : path.getPoint(0);
    mesh.geometry.translate(-origin.x, -origin.y, -origin.z);
    mesh.position.copy(origin);
    return mesh;
  };
  /** A limb: a group at its first segment's joint, holding the segments. */
  const limb = (name: string, ...segments: THREE.Mesh[]) => {
    const group = part(name);
    group.position.copy(segments[0]!.position);
    for (const s of segments) s.position.sub(group.position);
    group.add(...segments);
    return group;
  };

  // The sprite has no neck: both arms and the torso leave one point right
  // under the head, 3 px above the rig's chest joint.
  const shoulder = joint('chest', -0.4, -2.8);
  const hips = joint('pelvis', 0.5, -0.4);

  // Torso: from the hips up to the neck joint inside the head. At the hips it
  // swells into the 7 px wide stretch the sprite draws above the fork of the legs.
  const neck = joint('neck', -0.9, 0.8);
  const torsoRadius = ramp(
    70,
    1.75,
    80,
    1.65,
    88,
    1.95,
    104,
    1.95,
    110,
    1.65,
    114.5,
    2,
    119.5,
    2.55,
    124,
    3.45,
    127,
    3.55,
  );
  /** The torso's radius at t, by the sprite row it is on. */
  const torsoAt = (t: number) => torsoRadius(THREE.MathUtils.lerp(200 - hips.y, 200 - neck.y, t));
  const torso = segment(
    'torso',
    [
      hips,
      at(101.5, 125),
      at(101.5, 119.5),
      at(101.0, 114.5),
      at(100.5, 110),
      at(100.1, 104),
      at(100.1, 88),
      at(100.45, 78),
      at(100.55, 68.5),
      neck,
    ],
    torsoAt,
    // Seen from the front the hips stay as thin as the legs that leave them.
    { segments: 16, deep: (t) => Math.min(1, HIP_DEPTH / torsoAt(t)) },
  );

  // Near arm: cocked behind the body, the elbow out to the near side and the
  // hand coming back toward the hip. The elbow is a sharp corner in the sprite,
  // so the two segments are separate rods that meet in a ball.
  const nearElbow = joint('nearElbow', 0, 0.6);
  const nearArm = limb(
    'nearArm',
    segment('nearUpperArm', [shoulder, at(84.05, 87.5, 8), nearElbow], ramp(0.5, 2.1, 1, 1.95), {
      segments: 5,
      capRings: 4,
    }),
    segment(
      'nearForearm',
      [nearElbow, at(80.9, 104.5, 7.2), joint('nearHand', 0.3, 1)],
      ramp(0, 1.95, 0.3, 1.8),
      { segments: 5, capRings: 4 },
    ),
  );

  // Far arm: hanging in front of the body on the far side, gently bent. The
  // sprite thickens it at the elbow and at the hand.
  const farHandR = 2.25,
    handCap = 0.7;
  const [farUpperArm, farForearm] = cutAt(
    [
      shoulder.clone().add(new THREE.Vector3(0.9, 0, 0)),
      at(109.4, 82.2, -4.6),
      at(113.2, 90, -6.9),
      joint('farElbow', 0.3, 0.3),
      at(118.1, 103, -8),
      at(118.45, 110 - handCap * farHandR, DEPTH.farHand),
    ],
    3,
  );
  const farArm = limb(
    'farArm',
    segment('farUpperArm', farUpperArm, ramp(0.7, 1.7, 1, 2.1), { segments: 5 }),
    segment('farForearm', farForearm, ramp(0, 2.1, 0.4, 1.85, 0.6, 1.85, 1, farHandR), {
      segments: 6,
      capRings: 4,
      caps: [1, handCap],
    }),
  );

  // Legs: both leave the hips and spread a little in depth. Each is one smooth
  // line cut at the knee. The ends are flattened so they stand on the ground
  // line (sprite y 200).
  const footCap = 0.6,
    nearFootR = 2.3,
    farFootR = 2;
  const [nearThigh, nearShin] = cutAt(
    [
      hips,
      at(99.1, 134.2, 0.5),
      at(98.9, 140, 1),
      at(98.1, 146.5, 1.6),
      at(97.0, 153, 2.2),
      at(96.3, 159.5, 2.7),
      joint('nearKnee', 0.6, 0.5),
      at(95.0, 175, 4),
      at(94.4, 187, 5.2),
      at(93.5, 200 - footCap * nearFootR, DEPTH.nearFoot),
    ],
    6,
  );
  const nearLeg = limb(
    'nearLeg',
    segment('nearThigh', nearThigh, 1.85, { segments: 7 }),
    segment('nearShin', nearShin, ramp(0, 1.85, 0.2, 1.75, 0.6, 1.9, 1, nearFootR), {
      segments: 7,
      capRings: 4,
      caps: [1, footCap],
    }),
  );
  const [farThigh, farShin] = cutAt(
    [
      hips,
      at(103.5, 134.2, -0.5),
      at(104.2, 147, -1.6),
      joint('farKnee', 1.4, 0.2),
      at(106.7, 177, -4.2),
      at(107.7, 190, -5.4),
      at(107.8, 200 - footCap * farFootR, DEPTH.farFoot),
    ],
    3,
  );
  const farLeg = limb(
    'farLeg',
    segment('farThigh', farThigh, ramp(0.12, 1.5, 0.3, 1.55, 0.45, 1.85), { segments: 7 }),
    segment('farShin', farShin, ramp(0, 1.85, 0.3, 1.6, 0.45, 1.75, 0.75, 1.8, 1, farFootR), {
      segments: 7,
      capRings: 4,
      caps: [1, footCap],
    }),
  );

  const head = part('head', ...buildHead(rubber));
  head.position.copy(at(HEAD.x, HEAD.y, DEPTH.head));
  head.rotation.y = -HEAD_YAW;

  return part('stickman', torso, head, nearArm, farArm, nearLeg, farLeg);
}

const model: ModelSource = {
  status: 'ready',
  faceAz: 12,
  notes: [
    'The head is turned 78° toward the game camera, 12° short of facing it. That puts both eyes where the sprite draws them and gives the ring of the object render: thick at the back of the head, thin at the front.',
    'The turnaround shows the head in profile from the side, which would hide one eye. The sprite shows the whole face, so the sprite wins.',
    'The sprite ring is see-through inside and the model fills it with the pale face. That is why "model inside" reads about 78%. With the ring filled, no model pixel is outside the sprite.',
    'The sprite ring is a hand-drawn loop that leans to the upper right. The head is the closest upright ellipsoid, 39 px wide and 37 px tall, so it misses about 1 px of the ring at the upper right.',
    'In the game view the black ring is about 5 px wide at the back of the head and 2 px at the front. The sprite draws 4 px all round, which only a head facing the camera exactly would give.',
    'The face is the front of a pale ball inside the black shell, with a raised bead for the rim. The turnaround draws the face a little flatter.',
    'There is no neck: both arms and the torso leave one point right under the head, as in the sprite. It is 3 px above the chest joint of the rig.',
    'Limb centrelines follow the strokes of the sprite, so joints sit up to 1.5 px from the rig (the far knee the most). Every rig joint is inside its limb.',
    'Limbs are 3 to 4 px thick and as long as the sprite draws them. The concept renders have them thicker and the forearms longer.',
    'The far forearm is only 11 px long because the sprite draws it that short. Its hand end is slightly thicker, also from the sprite.',
    'The hips are 7 px wide in the game view, where the sprite draws both legs side by side above the fork. They are 4.6 px deep, so from the front they are no wider than the legs.',
    'Depth is my choice, read from the turnaround: near elbow 11 px toward the camera and its hand 4, far elbow 9 px away and its hand 6, feet 6 px to either side.',
    'The near elbow is a sharp corner, as in the sprite. The far elbow and both knees are smooth bends.',
    'The leg ends are slightly flattened so they rest on the ground line.',
    'nearEye is the right eye of the character. With the head turned it is the left one in the game view.',
    'The body is one rubber material. The eyes use pupil, so they stay dark if the body is recoloured.',
  ],
  jointDepth: DEPTH,
  build,
};

export default model;
