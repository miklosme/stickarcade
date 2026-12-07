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

/** The dome's radius at each height: it is round about the vertical through `base`. */
function profileOf(dome: THREE.Mesh) {
  const at = dome.geometry.attributes.position!;
  const rings = new Map<number, number>();
  for (let i = 0; i < at.count; i++) {
    const y = Math.round(at.getY(i) * 100) / 100;
    rings.set(y, Math.max(rings.get(y) ?? 0, Math.hypot(at.getX(i), at.getZ(i))));
  }
  const table = [...rings].sort((a, b) => a[0] - b[0]);
  return (y: number) => {
    if (y <= table[0]![0]) return table[0]![1];
    for (let i = 1; i < table.length; i++) {
      const [y1, r1] = table[i]!;
      if (y > y1) continue;
      const [y0, r0] = table[i - 1]!;
      return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
    }
    return 0;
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
    const radius = profileOf(root.getObjectByName('dome') as THREE.Mesh);
    const baseRadius = radius(0);
    const halfWidth = radius(REST.height / 2);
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
        const a = across.x / ((REST.width * radius(under + axis.y / 2)) / halfWidth);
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
        const a = (Math.abs(axis.x) + Math.abs(top.x)) / (2 * baseRadius);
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
        const r = radius(Math.max(0, Math.min(y0, REST.height)));
        const x0 = side > 0 ? Math.max(-r, Math.min(rawX0, r)) : rawX0;
        const z0 = side * Math.sqrt(Math.max(0, r * r - x0 * x0));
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
      // Both pupils look the way the face does, and the face is halfway between the eyes.
      const face = (placed[0]!.around + placed[1]!.around) / 2;
      const look = eyesTurn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y, face - Math.PI / 2));
      for (const { eye, pos, shown } of placed) {
        out[`${eye}.position`] = pos.clone().sub(base).applyMatrix4(fromBase).toArray();
        out[`${eye}.quaternion`] = look.toArray();
        out[`${eye}.scale`] = shown ? [1, 1, 1] : [0, 0, 0];
      }

      // The tentacle: each bone runs from its rig point to the next, stretched along its length
      // to reach it. Where the rig does not draw it, it is scaled away.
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
          const along = shape[i + 1]!.clone().sub(shape[i]!);
          const length = along.length();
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
