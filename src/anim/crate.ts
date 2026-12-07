// How the crates' rig (src/rig/data/crates.json) drives the crate model (blender/models/crate/).
// MODELS.md describes the model.
//
// The crate is one rigid 86 px cube with its origin at its centre and its front diagonal brace
// running from bottomLeft to topRight. Each frame of the five crate animations names the four
// outer corners of that front face. Because the game camera is orthographic looking straight
// along −Z, rotating only about Z would show one flat face like a 2D sticker; instead the solver
// fits the rig's centre and 2D Z-rotation (`fitCrate`), then views that turning box from a subtle
// elevated three-quarter angle (`BASE_YAW_DEG`, `BASE_PITCH_DEG`, matching the Stage's barn and
// ground) with gentle 3D tumble on tilted and airborne frames. Uniform scaling (`CRATE_SCALE`) and
// bottom alignment keep the 3D silhouette close to the 86 px sprite square and grounded on y = 0.
import * as THREE from 'three';
import crates from '../rig/characters/crates';
import type { Pose } from '../rig/rigs';
import { liftPose, type Rest, type RigSpec, type SolvedPose } from './solve';

/** Half the crate's outer side (blender/scripts/crate.py: S = 86). */
export const HALF_SIDE = 43;

/**
 * Uniform scale applied to the 86 px cube so its subtle three-quarter orthographic projection
 * matches the sprite's 86 px footprint closely (width ≈ 90 px, height ≈ 84 px at rest).
 */
export const CRATE_SCALE = 0.93;

/**
 * Resting three-quarter viewing angles (degrees). Positive yaw turns the front face slightly
 * right toward the upper-right sun and reveals a narrow shaded left face; positive pitch reveals
 * only a thin sliver of the sunlit top face. Mirroring (`sx = -1`) flips this to a sunlit right
 * face and mid-lit front.
 */
export const BASE_YAW_DEG = 9;
export const BASE_PITCH_DEG = 3;

/** Effective rounding inset of the outer cube bevels (crate.py: outer_bevel = 2.6). */
const BEVEL_INSET = 1.4;

/** The four corners of the crate's front face in model space (z = 0 in the game plane). */
export const CORNERS = {
  topLeft: [-HALF_SIDE, HALF_SIDE] as const,
  topRight: [HALF_SIDE, HALF_SIDE] as const,
  bottomRight: [HALF_SIDE, -HALF_SIDE] as const,
  bottomLeft: [-HALF_SIDE, -HALF_SIDE] as const,
};
export type CornerId = keyof typeof CORNERS;
const CORNER_IDS = Object.keys(CORNERS) as CornerId[];

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const CAMERA = new THREE.Vector3(0, 0, 1);
const DEG = Math.PI / 180;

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

/**
 * Half-height (in game px) of a scaled, rotated cube of side `2 * half` projected onto Y,
 * minus the small corner bevel inset so the visible bottom rests flush on the rig's ground line.
 */
export function projectedHalfHeight(orientation: THREE.Quaternion, half = HALF_SIDE * CRATE_SCALE): number {
  const m = new THREE.Matrix4().makeRotationFromQuaternion(orientation).elements;
  // Row 1 of column-major Matrix4: m[1], m[5], m[9].
  return half * (Math.abs(m[1]!) + Math.abs(m[5]!) + Math.abs(m[9]!)) - BEVEL_INSET;
}

/**
 * Builds the 3D orientation of the crate for a given 2D rig rotation `angle` and vertical clearance
 * `rigMinY` above the ground: `R_x(pitch) * R_y(yaw) * R_z(angle)`.
 * Composing the 3/4 view outside `R_z(angle)` makes a rolling crate sweep its shaded side face up
 * into the sunlit top plane while keeping the front diagonal brace locked to `angle`.
 */
export function crateOrientation(angle: number, rigMinY: number): THREE.Quaternion {
  const tilt = Math.sin(2 * angle); // 0 when flat on any face, ±1 at 45° corners
  const tilt2 = tilt * tilt; // C∞ smooth corner-balance factor
  const air = Math.min(1, Math.max(0, rigMinY) / 14);

  // At ±45° corners, ease yaw slightly inward so the front face stays clearly dominant while
  // keeping pitch subtly positive (thin top sliver) and adding gentle 3D tilt on airborne frames.
  const yaw = (BASE_YAW_DEG - tilt2 * 2 + air * 3) * DEG;
  const pitch = (BASE_PITCH_DEG + tilt * 2 + air * 2.5) * DEG;

  const qZ = new THREE.Quaternion().setFromAxisAngle(CAMERA, angle);
  const qY = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, yaw);
  const qX = new THREE.Quaternion().setFromAxisAngle(AXIS_X, pitch);
  return qX.multiply(qY).multiply(qZ);
}

function solve(rest: Rest, pose: Pose, origin: { x: number; y: number }): SolvedPose {
  // The crate's 3D view angle is fixed regardless of limb depth mode.
  const joints = liftPose(rest, pose, origin, 'flat');
  for (const at of Object.values(joints)) at.z = 0;
  const { center, angle } = fitCrate(joints);

  let rigMinY = Infinity;
  for (const id of CORNER_IDS) {
    const y = joints[id]!.y;
    if (y < rigMinY) rigMinY = y;
  }

  const orientation = crateOrientation(angle, rigMinY);
  const halfH = projectedHalfHeight(orientation);
  // Keep the visible bottom aligned with the rig's bottom (ground contact during rolls and bounces).
  const root = new THREE.Vector3(center.x, rigMinY + halfH, 0);
  const scale = new THREE.Vector3(CRATE_SCALE, CRATE_SCALE, CRATE_SCALE);

  return {
    joints,
    root,
    rootQuaternion: orientation,
    parts: {
      crate: { quaternion: orientation.clone(), stretch: 1, scale },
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
 * Rig joints the 3D crate passes near rather than through exactly: the drawn crate's edges vary
 * between 81.5 and 88.1 px and the 3D box is turned to a three-quarter angle. `src/anim/crate.test.ts`
 * checks footprint, ground contact, brace alignment, and rolling continuity.
 */
export const offRig = CORNER_IDS;

export default { character: crates, spec, offRig };
