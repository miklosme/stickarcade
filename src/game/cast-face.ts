// Moves the eye parts of the stickman's model to a `FacePose` (src/game/face.ts). The parts are
// built by blender/scripts/stickman-face.py: each is a child of `face` with its origin on the centre
// of the ball and, in the GLB, its local +X out through the middle of its eye, +Y up along the ball
// and Z along the ball sideways. So a turn about X tilts a part, a turn about Y or Z slides it over
// the ball, and a scale of Y and Z resizes it where it is. The marks rest shrunk to a speck
// inside the ball.
import * as THREE from 'three';
import type { Eye, FacePose, Mark } from './face';

/** Radius of the face ball, game pixels: an arc of this length on it is one radian. */
const BALL = 16;
const REST_LEN = 9,
  REST_THICK = 2;
const RAD = Math.PI / 180;

const MARK_PARTS: Record<Mark, string[]> = {
  cross: ['Cross'],
  chevron: ['Chevron'],
  spiral: ['Spiral'],
  wide: ['Brow', 'Dot'],
};
const PARTS = ['Lid', 'Pupil', ...new Set(Object.values(MARK_PARTS).flat())];

interface Part {
  node: THREE.Object3D;
  rest: THREE.Quaternion;
}
interface EyeRig {
  /** -1 for the near eye, +1 for the far eye: the far eye's outer corner is toward local -Z. */
  side: number;
  parts: Map<string, Part>;
}
export interface FaceRig {
  face: THREE.Object3D;
  eyes: [near: EyeRig, far: EyeRig];
  /** The face's own turn, kept while the gaze is on it. */
  saved: THREE.Quaternion;
}

/** Find the eye parts under a stickman's root. Null when the model has none (an older GLB). */
export function findFaceRig(root: THREE.Object3D): FaceRig | null {
  const face = root.getObjectByName('face');
  if (!face) return null;
  const eyes = (['near', 'far'] as const).map((name, i): EyeRig | null => {
    const parts = new Map<string, Part>();
    for (const part of PARTS) {
      const node = face.getObjectByName(`${name}${part}`);
      if (!node) return null;
      parts.set(part, { node, rest: node.quaternion.clone() });
    }
    return { side: i === 0 ? -1 : 1, parts };
  });
  if (!eyes[0] || !eyes[1]) return null;
  return { face, eyes: [eyes[0], eyes[1]], saved: new THREE.Quaternion() };
}

const X = new THREE.Vector3(1, 0, 0),
  Y = new THREE.Vector3(0, 1, 0),
  Z = new THREE.Vector3(0, 0, 1);
const q = new THREE.Quaternion();
const turn = (node: THREE.Object3D, axis: THREE.Vector3, angle: number) =>
  node.quaternion.multiply(q.setFromAxisAngle(axis, angle));

function poseEye(rig: EyeRig, eye: Eye, slide: number) {
  const part = (name: string) => rig.parts.get(name)!;
  for (const [name, { node }] of rig.parts) {
    const shown = eye.mark ? MARK_PARTS[eye.mark].includes(name) : name === 'Lid' || name === 'Pupil';
    node.scale.setScalar(shown ? 1 : 0);
  }
  if (eye.mark) {
    // the whole pupil of the wide eye follows the gaze too
    const dot = part('Dot');
    dot.node.quaternion.copy(dot.rest);
    turn(dot.node, Y, slide / BALL);
    return;
  }
  // The lid: raised, then tilted about the line out through the eye.
  const lid = part('Lid').node;
  lid.quaternion.copy(part('Lid').rest);
  turn(lid, Z, eye.dy / BALL);
  turn(lid, X, rig.side * eye.tilt * RAD);
  lid.scale.set(1, eye.thick / REST_THICK, eye.len / REST_LEN);
  // The pupil hangs from the lid: it slides along it, and sinks behind it.
  const pupil = part('Pupil').node;
  pupil.quaternion.copy(lid.quaternion);
  turn(pupil, Y, slide / BALL);
  turn(pupil, Z, eye.sink / BALL);
  pupil.scale.set(1, eye.pupil, eye.pupil);
}

/** Pose the face. Call `releaseFace` after the draw: the animation mixer owns the face's turn. */
export function applyFace(rig: FaceRig, pose: FacePose) {
  rig.saved.copy(rig.face.quaternion);
  // toward where he faces, then up
  turn(rig.face, Y, pose.yaw * RAD);
  turn(rig.face, Z, pose.pitch * RAD);
  poseEye(rig.eyes[0], pose.near, pose.slide);
  poseEye(rig.eyes[1], pose.far, pose.slide);
}

export function releaseFace(rig: FaceRig) {
  rig.face.quaternion.copy(rig.saved);
}
