// How the crates' rig (src/rig/data/crates.json) drives the crate model (blender/models/crate/).
// MODELS.md describes the model.
//
// The crate is one rigid 86 px cube with its origin at its centre and its front diagonal brace
// running from bottomLeft to topRight. Each frame of the five crate animations names the four
// outer corners of that front face. Because the corners were measured from hand-drawn sprites,
// their edges vary between 81.5 and 88.1 px and are slightly non-square; the solver places the
// rigid model at the least-squares fit (centroid + 2D Kabsch rotation about Z) to the four
// corners, keeping the model's exact 86 px size and never squashing or shearing it.
import * as THREE from 'three';
import crates from '../rig/characters/crates';
import type { Pose } from '../rig/rigs';
import { liftPose, type Rest, type RigSpec, type SolvedPose } from './solve';

/** Half the crate's outer side (blender/scripts/crate.py: S = 86). */
export const HALF_SIDE = 43;

/** The four corners of the crate's front face in model space (z = 0 in the game plane). */
export const CORNERS = {
  topLeft: [-HALF_SIDE, HALF_SIDE] as const,
  topRight: [HALF_SIDE, HALF_SIDE] as const,
  bottomRight: [HALF_SIDE, -HALF_SIDE] as const,
  bottomLeft: [-HALF_SIDE, -HALF_SIDE] as const,
};
export type CornerId = keyof typeof CORNERS;
const CORNER_IDS = Object.keys(CORNERS) as CornerId[];

const CAMERA = new THREE.Vector3(0, 0, 1);

/**
 * Best-fit rigid pose (centre and Z-rotation) taking the model's 86 px square onto the four
 * lifted rig corners, minimizing the sum of squared corner distances.
 */
export function fitCrate(joints: Record<string, THREE.Vector3>) {
  let cx = 0;
  let cy = 0;
  for (const id of CORNER_IDS) {
    const p = joints[id]!;
    cx += p.x;
    cy += p.y;
  }
  cx /= 4;
  cy /= 4;

  let cosSum = 0;
  let sinSum = 0;
  for (const id of CORNER_IDS) {
    const [mx, my] = CORNERS[id];
    const p = joints[id]!;
    const dx = p.x - cx;
    const dy = p.y - cy;
    cosSum += mx * dx + my * dy;
    sinSum += mx * dy - my * dx;
  }
  return { center: new THREE.Vector3(cx, cy, 0), angle: Math.atan2(sinSum, cosSum) };
}

function solve(rest: Rest, pose: Pose, origin: { x: number; y: number }): SolvedPose {
  // The crate moves strictly in the game plane, so the depth mode does not apply.
  const joints = liftPose(rest, pose, origin, 'flat');
  for (const at of Object.values(joints)) at.z = 0;
  const { center, angle } = fitCrate(joints);
  const orientation = new THREE.Quaternion().setFromAxisAngle(CAMERA, angle);
  return {
    joints,
    root: center,
    rootQuaternion: orientation,
    parts: {
      crate: { quaternion: orientation.clone(), stretch: 1, scale: new THREE.Vector3(1, 1, 1) },
    },
  };
}

export const spec: RigSpec = {
  root: { part: 'crate', joint: 'center' },
  bones: [],
  attach: [],
  depth: {},
  solve,
};

/**
 * Rig joints the rigid 86 px model passes near rather than through exactly: the drawn crate's
 * edges vary between 81.5 and 88.1 px across the five sprites. src/anim/crate.test.ts checks
 * how near each corner comes.
 */
export const offRig = CORNER_IDS;

export default { character: crates, spec, offRig };
