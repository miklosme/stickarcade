// The first pose of s_skeleton_die is the launch pose. Only the shape under each
// joint moves, so an upper arm can tumble without dragging its forearm with it.
import * as THREE from 'three';

// Approximate each shape by a capsule, measured on the launch pose in model px.
// name, centre x/y, half segment length, angle from horizontal (degrees), radius.
// The fists keep their gear. The neck is already absent in the debris rig.
const pieces = [
  ['skull', 12, 122, 0, 0, 19],
  ['chest_stretch', 2, 91, 0, 0, 12],
  ['lowerSpine_stretch', -5, 72, 7, 90, 3],
  ['pelvis_stretch', -4, 59, 0, 0, 8],
  ['nearUpperArm_stretch', -6, 91, 20, 56, 4],
  ['farUpperArm_stretch', 14, 101, 11, -39, 4],
  ['nearForearm_stretch', -19, 62, 11, 80, 3],
  ['farForearm_stretch', 24, 84, 11, -80, 3],
  ['nearThigh_stretch', 1, 40, 15, -74, 3],
  ['farThigh_stretch', -5, 40, 15, 84, 3],
  ['nearShin_stretch', 8, 11, 14, -80, 3],
  ['farShin_stretch', -8, 11, 14, 84, 3],
  ['nearFoot', 15, -3, 4, 0, 3],
  ['farFoot', -5, -3, 4, 0, 3],
  ['nearHand', -47, 28, 44, 38, 9],
  ['farHand', 32, 42, 49, 86, 15],
] as const;

const GRAVITY = 6; // game px per original frame squared
const RAD = Math.PI / 180;

/** The Cast and the contact shadows sample the same flight, including on pause or a seek. */
export function forEachSkeletonPiece(
  seed: number,
  frame: number,
  visit: (
    x: number,
    y: number,
    halfWidth: number,
    halfHeight: number,
    index: number,
    roll: number,
    size: number,
  ) => void,
) {
  // A local stream per death. Always consume the same draws per piece, even after it has gone.
  let state = Math.imul(seed, 0x9e3779b9);
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < pieces.length; i++) {
    const [name, x, y, length, angle, radius] = pieces[i]!;
    const gear = name.endsWith('Hand');
    const skull = name === 'skull';
    const direction = random() < 0.5 ? -1 : 1;
    // The blow sends the skull back and the shield spills forward. Lighter
    // bones fan out both ways, rising higher than the heavy gear.
    const vx = gear
      ? Math.sign(x) * (4 + random() * 5)
      : skull
        ? -8 - random() * 6
        : -3 + direction * (3 + random() * 9);
    // The feet start a little below the grass. Give them enough lift to clear it.
    const vy = gear ? 11 + random() * 3 : y < 15 ? 13 + random() * 4 : 4 + random() * 13;
    const impactSpeed = Math.sqrt(vy * vy + 2 * GRAVITY * (y - radius));
    const impact = (vy + impactSpeed) / GRAVITY;
    const rebound = impactSpeed * (gear ? 0.12 : 0.2 + random() * 0.16);
    const bounceTime = (2 * rebound) / GRAVITY;
    const after = Math.max(0, frame - impact);
    const bounce = Math.min(after, bounceTime);
    const lifetime = (skull ? 5 : 2) + random() * 3;
    const size = 1 - THREE.MathUtils.smoothstep(after - bounceTime, lifetime - 2, lifetime);

    // Flat at impact, then a smaller rocking motion as the piece skips on the grass.
    const spin = gear ? 0 : direction * Math.floor(1 + random() * 2) * Math.PI;
    const landing = skull ? (1.7 + random() * 0.6) * Math.PI : spin - angle * RAD;
    const roll =
      landing * Math.min(frame / impact, 1) +
      direction * (gear ? 0.12 : 0.45) * Math.sin((Math.PI * bounce) / bounceTime);
    const halfWidth = (radius + length * Math.abs(Math.cos(angle * RAD + roll))) * size;
    const halfHeight = (radius + length * Math.abs(Math.sin(angle * RAD + roll))) * size;
    const px = x + vx * (Math.min(frame, impact) + 0.46 * bounce * (1 - (0.5 * bounce) / bounceTime));
    const py =
      frame < impact
        ? y + frame * (vy - (GRAVITY * frame) / 2)
        : halfHeight + bounce * (rebound - (GRAVITY * bounce) / 2);
    if (size > 0) visit(px, py, halfWidth, halfHeight, i, roll, size);
  }
}

// Work in the actor's own space, independent of the last actor that used the
// shared model (its wrapper may still be translated, scaled or mirrored).
function bind(root: THREE.Object3D, name: string, x: number, y: number) {
  const node = root.getObjectByName(name)!;
  const parent = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(node.parent!.matrixWorld);
  const centre = new THREE.Vector3(x, y, node.position.clone().applyMatrix4(parent).z);
  const inverse = parent.invert();
  const pivot = centre.applyMatrix4(inverse);
  const axis = new THREE.Vector3(0, 0, 1).transformDirection(inverse);
  const arm = node.position.clone().sub(pivot);
  return {
    node,
    axis,
    arm,
    pivot,
    basis: new THREE.Matrix3().setFromMatrix4(inverse),
    position: node.position.clone(),
    quaternion: node.quaternion.clone(),
    scale: node.scale.clone(),
    visible: node.visible,
  };
}

export class SkeletonDebris {
  private readonly parts;
  private readonly turn = new THREE.Quaternion();
  private readonly offset = new THREE.Vector3();

  /** Bind once with the mixer on the opening frame, before applying actor transforms. */
  constructor(root: THREE.Object3D) {
    root.updateWorldMatrix(true, true);
    this.parts = pieces.map(([name, x, y]) => bind(root, name, x, y));
    this.parts.push(bind(root, 'neck_stretch', 0, 0));
  }

  apply(seed: number, frame: number) {
    for (const { node } of this.parts) {
      node.visible = false;
      node.scale.setScalar(0); // also drops it from the merged batch
    }
    forEachSkeletonPiece(seed, frame, (x, y, _w, _h, i, roll, size) => {
      const { node, axis, arm, pivot, basis, quaternion, scale, visible } = this.parts[i]!;
      const [, x0, y0] = pieces[i]!;
      this.turn.setFromAxisAngle(axis, roll);
      // The skull comes forward out of the scatter so its eyes stay readable.
      const z = node.name === 'skull' ? 70 * THREE.MathUtils.smoothstep(frame, 0, 3) : 0;
      this.offset.set(x - x0, y - y0, z).applyMatrix3(basis);
      node.visible = visible;
      node.position.copy(arm).applyQuaternion(this.turn).multiplyScalar(size).add(pivot).add(this.offset);
      node.quaternion.multiplyQuaternions(this.turn, quaternion);
      node.scale.copy(scale).multiplyScalar(size);
    });
  }

  /** Restore even on a scissored-out draw. The mixer can skip writing a held key. */
  restore() {
    for (const { node, position, quaternion, scale, visible } of this.parts) {
      node.position.copy(position);
      node.quaternion.copy(quaternion);
      node.scale.copy(scale);
      node.visible = visible;
    }
  }
}
