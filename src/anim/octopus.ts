// How the octopus's rig (src/rig/data/octopus.json) drives its model (blender/models/octopus/).
// MODELS.md describes the model's parts.
//
// The octopus has no rigid bones, so the spec's bone list is empty and everything is solved here,
// through the solver's `extra` hook:
//
//   - The dome is one soft shape. The rig's outline points become one matrix that scales and
//     shears it. In death it rolls into the ground, then spreads flat.
//   - Each eye is put on the dome's surface where the rig draws it.
//   - The tentacle's six bones are laid on the rig's 7-point chain.
import * as THREE from 'three';
import octopus from '../rig/characters/octopus';
import type { ExtraFrame, ExtraSpec, RigSpec } from './solve';

// The model's rest pose is s_oct_stand: these are that frame's rig points, from `base`.
const REST = { crownX: -0.5, height: 85, width: 76 };
const EYES = ['nearEye', 'farEye'] as const;
const CHAIN = [
  'tentacleRoot',
  'tentacle1',
  'tentacle2',
  'tentacle3',
  'tentacle4',
  'tentacle5',
  'tentacleTip',
];
const BONES = CHAIN.slice(0, -1);

/**
 * Frames where the body is sunk in the ground at full size instead of squashed (inclusive).
 * In s_oct_create the octopus comes up out of the ground: up to frame 46 only the top of the dome
 * shows (the rig's note for the animation). From frame 47 it is all out and stretches.
 */
const SUNK: Record<string, [from: number, to: number]> = { s_oct_create: [0, 46] };

const Z = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);

/**
 * The sculpt has no horizontal rings. Slice its triangles at the eye's height and
 * project the rig point onto the nearest visible surface, or the rim if it misses.
 * Index by height once so baking a frame only visits triangles in that strip.
 */
function profileOf(dome: THREE.Mesh) {
  const pos = dome.geometry.attributes.position!;
  const index = dome.geometry.index!;
  const strips: number[][] = Array.from({ length: REST.height + 1 }, () => []);
  for (let i = 0; i < index.count; i += 3) {
    const a = pos.getY(index.getX(i)),
      b = pos.getY(index.getX(i + 1)),
      c = pos.getY(index.getX(i + 2));
    for (let y = Math.floor(Math.min(a, b, c)); y <= Math.max(a, b, c); y++) strips[y]!.push(i);
  }
  return (y: number, x = 0) => {
    let left = Infinity,
      right = -Infinity,
      depth = -Infinity;
    for (const i of strips[Math.floor(y)]!) {
      // A triangle crossing this height cuts a line segment in the XZ plane.
      let ax = NaN,
        az = NaN;
      for (let corner = 0; corner < 3; corner++) {
        const a = index.getX(i + corner),
          b = index.getX(i + ((corner + 1) % 3));
        const ay = pos.getY(a),
          by = pos.getY(b);
        if (Math.min(ay, by) > y || Math.max(ay, by) <= y) continue;
        const t = (y - ay) / (by - ay);
        const bx = THREE.MathUtils.lerp(pos.getX(a), pos.getX(b), t);
        const bz = THREE.MathUtils.lerp(pos.getZ(a), pos.getZ(b), t);
        // The rim at Z = 0 is also the fallback for a rig point outside the sculpt.
        if ((az <= 0 && bz > 0) || (bz <= 0 && az > 0)) {
          const rim = THREE.MathUtils.lerp(ax, bx, az / (az - bz));
          left = Math.min(left, rim);
          right = Math.max(right, rim);
        }
        if ((ax <= x && x < bx) || (bx <= x && x < ax)) {
          depth = Math.max(depth, THREE.MathUtils.lerp(az, bz, (x - ax) / (bx - ax)));
        }
        ax = bx;
        az = bz;
      }
    }
    return { left, right, depth: Math.max(depth, 0), width: right - left };
  };
}

/** The tentacle's bones are equal parts of its length. */
function boneLengthOf(root: THREE.Object3D) {
  const { geometry } = root.getObjectByName('tentacle') as THREE.Mesh;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox!.max.y / BONES.length;
}

/**
 * The dome's shape on one frame, as a map from its rest shape (x across, y up, from `base`):
 * x = tx + a * x0 + b * y0, y = ty + c * x0 + d * y0. The width sets the depth.
 */
interface DomeFit {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}

const extra: ExtraSpec = {
  setup: {
    // A clip can turn, move and scale a node, but the dome's lean is a shear: its matrix is driven.
    matrix: ['dome'],
    // Each tentacle bone is placed on its own rig point. In a chain a bone's stretch would skew
    // the bones that hang from it.
    flatten: BONES.slice(1).map((bone) => [bone, 'tentacleRig']),
    // The body rises out of the ground and the dead body melts into it.
    groundClip: true,
  },

  measure(root) {
    const slice = profileOf(root.getObjectByName('dome') as THREE.Mesh);
    // Measure above the rounded foot, where the sides are fully visible.
    const baseWidth = slice(8).width;
    const middleWidth = slice(REST.height / 2).width;
    const eyes = root.getObjectByName('eyes')!;
    eyes.updateMatrix();
    const fromBase = eyes.matrix.clone().invert();
    const eyesTurn = eyes.quaternion.clone().invert();
    const boneLength = boneLengthOf(root);

    function fitDome(f: ExtraFrame): DomeFit {
      const { base, crown, back, front } = f.joints;
      const axis = crown!.clone().sub(base!);
      const across = front!.clone().sub(back!);
      const [from, to] = SUNK[f.name] ?? [1, 0];
      if (f.frame >= from && f.frame <= to) {
        // Full height, with the ground at `under` on the rest shape. The rig's width is the
        // visible part's, halfway up it.
        const under = REST.height - axis.y;
        const a = across.x / ((REST.width * slice(under + axis.y / 2).width) / middleWidth);
        return { a, b: 0, c: 0, d: 1, tx: axis.x - a * REST.crownX, ty: -under };
      }
      if (f.name === 's_oct_die') {
        // Follow the turning cross-section as the crown falls. Sink the raised edge of the
        // foot to ground level so rolling the body never exposes the flat underside.
        const tilt = 1 - THREE.MathUtils.smoothstep(f.frame, 4, 5);
        const c = (across.y / REST.width) * tilt;
        const ty = (-Math.abs(c) * REST.width) / 2;
        // The last drawing changes landmarks: the crown now marks the puddle's far edge.
        // Transfer its weight to the ground over the last interval, broadening the footprint
        // and moving the peak halfway back toward the top of the smear.
        const top = front!.clone().sub(base!);
        const tx = -top.x * 0.75 * (1 - tilt);
        const mix = (flat: number, rolling: number) => THREE.MathUtils.lerp(flat, rolling, tilt);
        const a = mix((Math.abs(axis.x) + Math.abs(top.x)) / baseWidth, across.x / REST.width);
        const peakX = mix((axis.x + top.x) / 2, axis.x);
        const peakY = mix(top.y + 1.1, axis.y);
        return {
          a,
          c,
          tx,
          ty,
          b: (peakX - tx - a * REST.crownX) / REST.height,
          d: (peakY - ty - c * REST.crownX) / REST.height,
        };
      }
      const a = Math.abs(across.x - (across.y * axis.x) / axis.y) / REST.width;
      return { a, b: (axis.x - a * REST.crownX) / REST.height, c: 0, d: axis.y / REST.height, tx: 0, ty: 0 };
    }

    return (f) => {
      const out: Record<string, number[]> = {};
      const base = f.joints.base!;
      const fit = fitDome(f);
      const width = Math.hypot(fit.a, fit.c);
      // prettier-ignore
      const dome = new THREE.Matrix4().set(
        fit.a, fit.b, 0, fit.tx,
        fit.c, fit.d, 0, fit.ty,
        0, 0, width, 0,
        0, 0, 0, 1,
      );
      out['dome.matrix'] = dome.toArray();
      const inverse = dome.clone().invert();

      // The eyes: on the dome's surface where the rig draws them. If the rig point lies outside
      // the sheared dome (the dome cannot bend), clamp it onto the dome's surface so the eye
      // never floats off it. The closed-eye dashes on 48–49 and 58 bracket eight inferred
      // positions. Keep the lids on the face throughout that stretch.
      const blink = f.name === 's_oct_create' && f.frame >= 48 && f.frame <= 58;
      const hidden = f.meta?.inferred ?? [];
      const placed = EYES.map((eye) => {
        const at = f.joints[eye]!;
        const side = !blink && hidden.includes(eye) ? -1 : 1;
        const { x: rawX0, y: rawY0 } = at.clone().sub(base).applyMatrix4(inverse);
        const y0 = side > 0 ? Math.max(0, Math.min(rawY0, REST.height)) : rawY0;
        const { left, right, depth } = slice(THREE.MathUtils.clamp(y0, 1, REST.height - 0.001), rawX0);
        const x0 = side > 0 && !depth ? THREE.MathUtils.clamp(rawX0, left, right) : rawX0;
        const z0 = side * depth;
        const pos =
          side > 0
            ? new THREE.Vector3(x0, y0, z0).applyMatrix4(dome).add(base)
            : new THREE.Vector3(at.x, at.y, width * z0);
        at.z = pos.z;
        // Its place round the dome: 0 faces the game camera, positive is toward the facing.
        return { eye, pos, shown: side > 0, around: Math.atan2(x0, z0) };
      });
      // An inferred eye can be far around the back of the dome. Do not let it
      // turn the visible pupil out of sight when the Octopus rolls over.
      const visible = placed.filter(({ shown }) => shown);
      const face = visible.reduce((angle, eye) => angle + eye.around, 0) / Math.max(1, visible.length);
      // Eyes spring wide at the hit, then squeeze shut along the rolling dome.
      const look = eyesTurn
        .clone()
        .multiply(new THREE.Quaternion().setFromAxisAngle(Z, Math.atan2(fit.c, fit.a)))
        .multiply(new THREE.Quaternion().setFromAxisAngle(Y, face - Math.PI / 2));
      const opening =
        f.name === 's_oct_die'
          ? 1 +
            0.55 * Math.sin(Math.PI * Math.min(f.frame / 2, 1)) -
            0.8 * THREE.MathUtils.smoothstep(f.frame, 1.5, 3.5)
          : 1;
      // Both eyes share one material. Darken the flattened whites into closed lids.
      if (f.name === 's_oct_create') {
        out['nearEye.material.color'] = blink ? [0.003, 0.008, 0.02] : [1, 1, 1];
      }
      for (const { eye, pos, shown, around } of placed) {
        out[`${eye}.position`] = pos.clone().sub(base).applyMatrix4(fromBase).toArray();
        // Flatten each lid against its own side of the dome as the body narrows.
        const turn = blink
          ? look.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y, around - face))
          : look;
        out[`${eye}.quaternion`] = turn.toArray();
        out[`${eye}.scale`] = blink ? [0.5, 0.2, 1] : shown ? [1, opening, 1] : [0, 0, 0];
      }

      // The first four intervals hold coincident joints. Keep the tentacle fully hidden
      // through the wind-up, even where the spline starts to move before the tip emerges.
      const shape = f.joints.tentacleRoot && CHAIN.map((id) => f.joints[id]!);
      const size = shape && !hidden.includes('tentacleRoot') ? 1 : 0;
      out['tentacleRig.scale'] = [size, size, size];
      if (shape) {
        out['socket_tentacle.position'] = shape[0]!.clone().sub(base).toArray();
        BONES.forEach((bone, i) => {
          // Turn each section perpendicular to the average of the two adjoining
          // segments. This keeps the full diameter through a tight curl. Linear
          // skin weights between sections give a quadratic arc when the tangent
          // reaches halfway to the next joint. The last bone carries the whole tip.
          const inner = i > 0 && i < BONES.length - 1;
          const along = shape[i + 1]!.clone().sub(shape[inner ? i - 1 : i]!);
          const reach = i === BONES.length - 1 ? 1 : 0.5;
          const length = (along.length() * reach) / (inner ? 2 : 1);
          out[`${bone}.position`] = shape[i]!.clone().sub(shape[0]!).toArray();
          out[`${bone}.quaternion`] = new THREE.Quaternion()
            .setFromAxisAngle(Z, length > 1e-6 ? Math.atan2(-along.x, along.y) : 0)
            .toArray();
          out[`${bone}.scale`] = [1, Math.max(length / boneLength, 1e-4), 1];
        });
      }
      return out;
    };
  },

  locate(root, joint) {
    const point = (name: string, x = 0, y = 0) =>
      root.getObjectByName(name)!.localToWorld(new THREE.Vector3(x, y, 0));
    if (joint === 'crown') return point('dome', REST.crownX, REST.height);
    if (joint === 'nearEye' || joint === 'farEye') return point(joint);
    if (joint === 'tentacleTip') return point('tentacle5', 0, boneLengthOf(root));
    if (CHAIN.includes(joint)) return point(joint);
    return undefined;
  },
};

export const spec: RigSpec = {
  root: { part: 'base', joint: 'base' },
  bones: [],
  attach: [],
  depth: {},
  smooth: { s_oct_attack: { steps: 4 }, s_oct_die: { steps: 4 } },
  extra,
};

/** The dome's half-height points on the model, for the test: the rest shape's, carried by the dome. */
export const section = {
  back: [-REST.width / 2 + 2, REST.height / 2],
  front: [REST.width / 2 + 2, REST.height / 2],
} as const;

/**
 * Joints that may leave the exact rig point so the model stays coherent where the dome cannot bend:
 * `farEye` clamps onto the sheared dome's surface, and `crown` on `s_oct_die`'s flat puddle frame
 * gives way to `front` as the dome's top. Checked tightly in `octopus.test.ts`.
 */
export const offRig = ['crown', 'farEye'];

export default { character: octopus, spec, offRig, gear: ['tentacle'] };
