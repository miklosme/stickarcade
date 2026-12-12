// How the octopus's rig (src/rig/data/octopus.json) drives its model (blender/models/octopus/).
// MODELS.md describes the model's parts.
//
// The octopus has no rigid bones, so the spec's bone list is empty and everything is solved here,
// through the solver's `extra` hook:
//
//   - The dome is one soft shape. The rig's outline points become one matrix that scales and
//     shears it; the bottom stays flat on the ground.
//   - Each eye is put on the dome's surface where the rig draws it, and stays round.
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
 * x = tx + a * x0 + b * y0, y = ty + d * y0, z = a * z0.
 */
interface DomeFit {
  a: number;
  b: number;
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
        return { a, b: 0, d: 1, tx: axis.x - a * REST.crownX, ty: -under };
      }
      // Collapsed flat on the ground (s_oct_die's last frame): `crown` has fallen to the puddle's
      // far edge and `front` is above the middle. The smear peaks toward `crown` and tapers off
      // into the grass on the right, so shift the dome's base slightly toward the trailing edge,
      // lean its peak between `front` and `crown`, and size its radius to match the smear's ends
      // above the grass.
      if (front!.y > crown!.y) {
        const top = front!.clone().sub(base!);
        const peakX = (axis.x + top.x) / 2;
        const tx = -top.x * 0.75;
        const a = (Math.abs(axis.x) + Math.abs(top.x)) / baseWidth;
        return {
          a,
          b: (peakX - tx - a * REST.crownX) / REST.height,
          d: (top.y + 1.1) / REST.height,
          tx,
          ty: 0,
        };
      }
      // The width between the two sides, measured along the ground: the rig's cross-section
      // turns with the body when it tips over (s_oct_die), the model's bottom stays on the ground.
      const a = Math.abs(across.x - (across.y * axis.x) / axis.y) / REST.width;
      return { a, b: (axis.x - a * REST.crownX) / REST.height, d: axis.y / REST.height, tx: 0, ty: 0 };
    }

    return (f) => {
      const out: Record<string, number[]> = {};
      const base = f.joints.base!;
      const fit = fitDome(f);
      // prettier-ignore
      out['dome.matrix'] = new THREE.Matrix4().set(
        fit.a, fit.b, 0, fit.tx,
        0, fit.d, 0, fit.ty,
        0, 0, fit.a, 0,
        0, 0, 0, 1,
      ).toArray();

      // The eyes: on the dome's surface where the rig draws them. If the rig point lies outside
      // the sheared dome (the dome cannot bend), clamp it onto the dome's surface so the eye
      // never floats off it. An eye the rig marks as inferred is not drawn (behind the rim, shut,
      // rolled under): it goes to the far side of the dome and is hidden.
      const hidden = f.meta?.inferred ?? [];
      const placed = EYES.map((eye) => {
        const at = f.joints[eye]!;
        const side = hidden.includes(eye) ? -1 : 1;
        const rawY0 = (at.y - base.y - fit.ty) / fit.d;
        const rawX0 = (at.x - base.x - fit.tx - fit.b * rawY0) / fit.a;
        const y0 = side > 0 ? Math.max(0, Math.min(rawY0, REST.height)) : rawY0;
        const { left, right, depth } = slice(THREE.MathUtils.clamp(y0, 1, REST.height - 0.001), rawX0);
        const x0 = side > 0 && !depth ? THREE.MathUtils.clamp(rawX0, left, right) : rawX0;
        const z0 = side * depth;
        const pos =
          side > 0
            ? new THREE.Vector3(
                base.x + fit.tx + fit.a * x0 + fit.b * y0,
                base.y + fit.ty + fit.d * y0,
                fit.a * z0,
              )
            : new THREE.Vector3(at.x, at.y, fit.a * z0);
        at.z = pos.z;
        // Its place round the dome: 0 faces the game camera, positive is toward the facing.
        return { eye, pos, shown: side > 0, around: Math.atan2(x0, z0) };
      });
      // An inferred eye can be far around the back of the dome. Do not let it
      // turn the visible pupil out of sight when the Octopus rolls over.
      const visible = placed.filter(({ shown }) => shown);
      const face = visible.reduce((angle, eye) => angle + eye.around, 0) / Math.max(1, visible.length);
      const look = eyesTurn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y, face - Math.PI / 2));
      for (const { eye, pos, shown } of placed) {
        out[`${eye}.position`] = pos.clone().sub(base).applyMatrix4(fromBase).toArray();
        out[`${eye}.quaternion`] = look.toArray();
        out[`${eye}.scale`] = shown ? [1, 1, 1] : [0, 0, 0];
      }

      // Each joint carries a section across the tentacle. Where the rig does not
      // draw it, the whole tentacle is scaled away.
      const chain = CHAIN.map((id) => f.joints[id]);
      const drawn = (joints: typeof chain) =>
        joints[0] !== undefined && joints.some((p) => p!.distanceTo(joints[0]!) > 1e-3);
      // A frame without a tentacle holds the shape of the next one that has it (or the one
      // before), so blending into that frame grows the tentacle out of the ground.
      const others = [...f.all.slice(f.frame + 1), ...f.all.slice(0, f.frame).reverse()];
      const shape = drawn(chain)
        ? chain
        : others.map((joints) => CHAIN.map((id) => joints[id])).find((joints) => drawn(joints));
      out['tentacleRig.scale'] = drawn(chain) ? [1, 1, 1] : [0, 0, 0];
      if (chain[0]) out['socket_tentacle.position'] = chain[0].clone().sub(base).toArray();
      if (shape)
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
