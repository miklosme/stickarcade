// The octopus: a glossy jelly dome that rises out of the ground, posed as
// s_oct_stand frame 0. Conventions are in MODELS.md.
//
// The body is not a fixed mesh. `domeGeometry` evaluates a profile from a
// handful of numbers that map onto the rig's dome joints (base, mid, crown,
// back, front), so a squashed, stretched or leaning body is the same function
// with other numbers.
import * as THREE from 'three';
import { mat, named, part, rigPose } from '../kit';
import type { ModelSource } from '../types';

const SPRITE = 's_oct_stand';

// --- the dome ----------------------------------------------------------------

interface DomeShape {
  /** Centre of the ground contact (rig `base`). */
  base: THREE.Vector3;
  /** Top of the dome (rig `crown`). */
  crown: THREE.Vector3;
  /** Centre of the cross-section at half height (rig `mid`); off the base→crown line it bends the body. */
  mid: THREE.Vector3;
  /** Half-width at the ground. */
  baseRadius: number;
  /** Half-width at half height (rig `back`/`front` to `mid`). */
  midRadius: number;
  /** Depth of the cross-section relative to its width: 1 is round. */
  depth: number;
}

// The species' shoulder: how the straight sides roll over into the top. A
// superellipse in height, fitted to the idle sprite's outline (within 1.5 px
// of every row, which is the wobble of the hand-drawn line).
const SHOULDER = 3.9,
  ROUNDNESS = 2;
const cap = (t: number) => Math.pow(Math.max(0, 1 - Math.pow(t, SHOULDER)), 1 / ROUNDNESS);

/** Half-width of the dome at height fraction t (0 = ground, 1 = crown). */
function domeRadius(shape: DomeShape, t: number) {
  // A straight taper through the base and mid radii, closed by the cap.
  const side = shape.baseRadius + (shape.midRadius / cap(0.5) - shape.baseRadius) * 2 * t;
  return side * cap(t);
}

/** The body's axis at height fraction t: a curve from base through mid to crown. */
function domeAxis(shape: DomeShape, t: number, out = new THREE.Vector3()) {
  // Quadratic through the three joints (t = 0, ½, 1).
  const a = 2 * (t - 0.5) * (t - 1),
    b = -4 * t * (t - 1),
    c = 2 * t * (t - 0.5);
  return out
    .set(0, 0, 0)
    .addScaledVector(shape.base, a)
    .addScaledVector(shape.mid, b)
    .addScaledVector(shape.crown, c);
}

/** A point of the dome's skin: t up the body, angle around it (0 = +X, ¼ turn = +Z). */
function domePoint(shape: DomeShape, t: number, angle: number, out = new THREE.Vector3()) {
  const r = domeRadius(shape, t);
  domeAxis(shape, t, out);
  out.x += r * Math.cos(angle);
  out.z += r * shape.depth * Math.sin(angle);
  return out;
}

function domeGeometry(shape: DomeShape, { rings = 18, segments = 64 } = {}) {
  // Rings go where the outline turns: most of them on the shoulder and the
  // top, few on the straight sides. Spacing follows the outline's turning
  // angle, with a share of plain arc length so no stretch is left bare.
  const fine = 600;
  const p = new THREE.Vector3(),
    q = new THREE.Vector3();
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= fine; i++) pts.push(domePoint(shape, i / fine, 0));
  const length = [0],
    turning = [0];
  for (let i = 1; i <= fine; i++) {
    length.push(length[i - 1]! + pts[i]!.distanceTo(pts[i - 1]!));
    const bend =
      i < fine ? p.subVectors(pts[i]!, pts[i - 1]!).angleTo(q.subVectors(pts[i + 1]!, pts[i]!)) : 0;
    turning.push(turning[i - 1]! + bend);
  }
  const weight = (i: number) =>
    0.3 * (length[i]! / length[fine]!) + 0.7 * (turning[i]! / (turning[fine]! || 1));
  const ts: number[] = [];
  for (let j = 0, i = 0; j < rings; j++) {
    const want = j / rings;
    while (i < fine - 1 && weight(i + 1) < want) i++;
    ts.push((i + (want - weight(i)) / (weight(i + 1) - weight(i) || 1)) / fine);
  }

  const pos: number[] = [],
    nor: number[] = [],
    idx: number[] = [];
  const du = new THREE.Vector3(),
    dv = new THREE.Vector3(),
    n = new THREE.Vector3();
  const e = 1e-3;
  for (const t of ts)
    for (let k = 0; k <= segments; k++) {
      const a = (k / segments) * Math.PI * 2;
      domePoint(shape, t, a, p);
      pos.push(p.x, p.y, p.z);
      // The normal comes from the surface itself, so highlights stay clean
      // whatever the proportions.
      domePoint(shape, Math.min(1 - e, t + e), a, du).sub(domePoint(shape, Math.max(0, t - e), a, q));
      domePoint(shape, t, a + e, dv).sub(domePoint(shape, t, a - e, q));
      n.crossVectors(du, dv).normalize();
      nor.push(n.x, n.y, n.z);
    }
  const ring = segments + 1;
  for (let j = 0; j < rings - 1; j++)
    for (let k = 0; k < segments; k++) {
      const a = j * ring + k,
        b = a + ring;
      idx.push(a, b + 1, a + 1, a, b, b + 1);
    }
  // The crown: one point closing the last ring.
  const top = pos.length / 3;
  domeAxis(shape, 1, p);
  pos.push(p.x, p.y, p.z);
  nor.push(0, 1, 0);
  for (let k = 0; k < segments; k++) {
    const a = (rings - 1) * ring + k;
    idx.push(a + 1, a, top);
  }
  // The flat base, facing down, so the mesh is closed.
  const under = pos.length / 3;
  pos.push(shape.base.x, shape.base.y, shape.base.z);
  nor.push(0, -1, 0);
  for (let k = 0; k <= segments; k++) {
    pos.push(pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!);
    nor.push(0, -1, 0);
  }
  for (let k = 0; k < segments; k++) idx.push(under, under + 1 + k, under + 2 + k);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setIndex(idx);
  return geometry;
}

// --- the eyes ----------------------------------------------------------------

const EYE_RADIUS = 4.8;
const PUPIL_RADIUS = 1.35;
/** How far the eyeball's centre sits outside the skin: the ball is seated just under halfway in. */
const EYE_SEAT = 1.5;

/** One eye: a matte white ball with a pupil dot on it, looking along +X of its own group. */
function eye(name: string) {
  const white = named(
    'eyeWhite',
    new THREE.Mesh(new THREE.SphereGeometry(EYE_RADIUS, 24, 16), mat.eyeWhite()),
  );
  // The pupil is a cap of a slightly larger sphere, so it hugs the ball.
  const lift = 0.14;
  const pupil = named(
    'pupil',
    new THREE.Mesh(
      new THREE.SphereGeometry(EYE_RADIUS + lift, 20, 3, 0, Math.PI * 2, 0, PUPIL_RADIUS / EYE_RADIUS),
      mat.pupil(),
    ),
  );
  pupil.rotation.z = -Math.PI / 2; // the cap's pole from +Y to +X
  return part(name, white, pupil);
}

// --- the model -----------------------------------------------------------------

/** The dome and the eye placement of the idle frame, worked out from its rig pose. */
function layout() {
  const pose = rigPose('octopus', SPRITE, 0);
  const base = pose.base!,
    crown = pose.crown!;
  // The sprite's body is upright and symmetric about the base. The rig's
  // `front` sits on the far eye's bump, which pulls `mid` 2 px forward of the
  // body's centre, so the half-width is read from `back` and the axis from `base`.
  const shape: DomeShape = {
    base,
    crown: new THREE.Vector3(base.x, crown.y, 0),
    mid: new THREE.Vector3(base.x, (base.y + crown.y) / 2, 0),
    baseRadius: 39,
    midRadius: base.x - pose.back!.x,
    depth: 1,
  };
  // The face: both eyes at one height, the same angle either side of the
  // direction the face points, on a circle just outside the skin.
  const eyeY = (pose.nearEye!.y + pose.farEye!.y) / 2;
  const t = (eyeY - base.y) / (crown.y - base.y);
  const center = domeAxis(shape, t);
  const orbit = domeRadius(shape, t) + EYE_SEAT;
  // The game view fixes each eye's x, which fixes its angle around the body
  // (0 = facing direction, a quarter turn = toward the game camera).
  const around = (x: number) => Math.acos(THREE.MathUtils.clamp((x - center.x) / orbit, -1, 1));
  const near = around(pose.nearEye!.x),
    far = around(pose.farEye!.x);
  return { shape, center, orbit, turn: (near + far) / 2, spread: (near - far) / 2, near, far };
}

const idle = layout();
const degrees = (radians: number) => Math.round(THREE.MathUtils.radToDeg(radians));
const depth = (angle: number) => Math.round(idle.orbit * Math.sin(angle) * 10) / 10;

const model: ModelSource = {
  status: 'ready',
  faceAz: 90 - degrees(idle.turn),
  notes: [
    `The face is turned ${degrees(idle.turn)}° from the facing direction toward the game camera, ${90 - degrees(idle.turn)}° short of looking straight at it. Turn the preview to az ${90 - degrees(idle.turn)} to see it face on.`,
    `The eyes sit ${degrees(idle.spread)}° either side of the face, at one height. That angle and the turn are the only pair that puts a symmetric face on the rig's nearEye and farEye in the game view.`,
    'The far eye is on the near side of the front rim, as the sprite draws it (a whole eye), not half behind the rim as in the concept render. The body still hides its inner third.',
    'Each pupil looks halfway between straight ahead and straight out of the body, so the near pupil is centred in the game view like the sprite’s shine. Face on, the eyes look slightly outward, as in the turnaround.',
    'Sprite over render for the shape: the sides lean in 3 px by half height and the top is a tall egg, not the render’s upright cylinder with a round cap. The base is the sprite’s 78 px.',
    'The outline is a smooth curve through the hand-drawn one; it differs from single sprite rows by about 2 px at the shoulders, where the drawing wobbles.',
    'The body is round in plan (as deep as it is wide), as in the turnaround.',
    'The base meets the ground at a sharp edge with no bevel: the body comes out of the ground and sinks back into it in the create animation.',
    'The rig’s front joint is on the far eye’s bump, so its mid is 2 px forward of the body’s centre; the dome stands upright on base instead.',
    'The dome is generated from base, mid, crown and two radii (domeGeometry), ready for the squash, stretch and lean of the other animations.',
  ],
  jointDepth: {
    base: 0,
    mid: 0,
    crown: 0,
    back: 0,
    front: 0,
    nearEye: depth(idle.near),
    farEye: depth(idle.far),
  },
  build() {
    const { shape, center, orbit, turn, spread } = idle;
    const body = part('body', named('dome', new THREE.Mesh(domeGeometry(shape), mat.jelly())));

    const face = part('face');
    face.position.copy(center);
    face.rotation.y = -turn; // +X of the face group is where the face points
    for (const [name, side] of [
      ['nearEye', 1],
      ['farEye', -1],
    ] as const) {
      const e = eye(name);
      const a = side * spread;
      e.position.set(orbit * Math.cos(a), 0, orbit * Math.sin(a));
      // Each eye looks halfway between straight out of the body and straight ahead.
      e.rotation.y = -a * 0.5;
      face.add(e);
    }

    return part('octopus', body, face);
  },
};

export default model;
