// Pose solver: one reviewed 2D pose (src/rig/data/<id>.json) → the rotations that put a 3D model
// (blender/models/<id>/) in that pose.
//
// A 2D pose says where each joint is. A model is posed by turning each part about its own joint,
// relative to its parent. The solver works in two steps:
//
//   1. Lift. Every joint keeps its drawn x and y, so from the game camera the model passes through
//      the reviewed points. Its depth (z) is not in the drawing and is chosen here (DepthMode).
//   2. Fit. Each part is turned to point from its joint to the next one, and stretched along its
//      length to reach it. The drawings change a limb's length from frame to frame, so a part
//      that only turned would miss its points.
//
// Model space is the GLB's: +X is the facing direction, +Y is up, +Z points at the game camera,
// 1 unit is 1 game pixel and the origin is the sprite origin.
import * as THREE from 'three';
import type { FrameMeta, Pose } from '../rig/rigs';

export type Vec3 = [x: number, y: number, z: number];

/** A part that runs from one rig joint to another: a limb segment, a piece of the spine. */
export interface BoneSpec {
  /** Node name in the model. Its origin is on `from`. */
  part: string;
  from: string;
  to: string;
  /** The far end, in the part's own space. Needed when no other part starts on `to`. */
  tip?: Vec3;
  /**
   * The direction, in the part's own space, that faces the game camera once the part lies in the
   * game plane. It fixes the part's twist about its own length. Default +Z.
   */
  camera?: Vec3;
}

/** A part that sits on a joint and keeps one orientation in the world, whatever its parent does. */
export interface AttachSpec {
  part: string;
  joint: string;
  /** Degrees about the vertical; negative turns the part's +X toward the game camera. */
  yaw: number;
}

export interface RigSpec {
  root: { part: string; joint: string };
  /** Parents before children. */
  bones: BoneSpec[];
  attach: AttachSpec[];
  /** Parts that are not bones or attached parts (the octopus's soft dome, its skinned tentacle). */
  extra?: ExtraSpec;
  /** Depth of a joint, where the model's rest pose does not give a usable one (arms in a T-pose). */
  depth: Record<string, number>;
  /**
   * Balls that a near-side limb must pass in front of, as it does in the drawing. The ball's joint
   * moves away from the camera, just far enough; from the game camera nothing moves.
   */
  clear?: ClearSpec[];
  /**
   * A model whose body is not a chain of bones (the bean's two rigid halves) solves its own poses.
   * When given, solvePose returns its result and does none of the steps above.
   */
  solve?: (
    rest: Rest,
    pose: Pose,
    origin: { x: number; y: number },
    mode: DepthMode,
    meta?: FrameMeta,
    sample?: PoseSample,
  ) => SolvedPose;
  /**
   * Animations whose drawing moves unevenly (the skeleton's run), played on a smooth curve through
   * the drawn points instead of a straight blend between frames: `steps` keyframes per frame, each
   * solved from the rig points on that curve. Whole frames keep their drawn pose, except `held`
   * ones: a frame that repeats the one before it in the drawing is played as the in-between of its
   * neighbours, so the motion does not stop on it. `settle` (0 to 1, default 0) first eases each
   * drawn point toward the middle of its neighbours on the frames before and after, taking the jolts
   * out of a hand-drawn cycle; whole frames then no longer keep their drawn pose. Visual only.
   */
  smooth?: Record<string, { steps: number; held?: number[]; settle?: number }>;
}

export interface ClearSpec {
  joint: string;
  /** The ball's radius. */
  radius: number;
  /**
   * How near the ball's centre the limb's drawn line must come before the ball makes room.
   * Further out the limb may stay inside the ball, unseen: the stickman's head is a black shell
   * around its face, and a black limb under the shell's rim does not show.
   */
  within: number;
  /** Air between the ball and the limb's centre line: the limb's own radius and a little more. */
  margin: number;
}

/**
 * What to do with a limb drawn shorter than the model's.
 * - flat: every joint stays at its own depth; the limb is squashed to the drawn length.
 * - foreshorten: the limb keeps its length and leans out of the game plane, near limbs toward the
 *   camera and far limbs away from it.
 * A limb drawn longer than the model's is stretched in both modes.
 */
export type DepthMode = 'flat' | 'foreshorten';

export interface RestBone {
  spec: BoneSpec;
  /** Unit direction from the part's origin to its far end, in the part's own space. */
  axis: THREE.Vector3;
  length: number;
  /** Rotation that takes (+Y, +Z) to (axis, camera side), in the part's own space. */
  frame: THREE.Quaternion;
}

export interface Rest {
  spec: RigSpec;
  bones: RestBone[];
  /** Part → the nearest part above it in the model's tree; null for the root part. */
  parent: Record<string, string | null>;
  /** Part → its position in its parent node, at rest. */
  position: Record<string, THREE.Vector3>;
  /** Joint → depth lane (model z). Joints not listed are at 0. */
  depth: Record<string, number>;
  /** The spec's `extra` solver, once prepareModel has measured the model. */
  extra?: ExtraSolver;
}

export interface SolvedPart {
  /** Rotation relative to the parent part. */
  quaternion: THREE.Quaternion;
  /** Length along the part's axis, as a factor of the model's. 1 for parts that are not bones. */
  stretch: number;
  scale: THREE.Vector3;
  /** Position in the parent part, for a part that does not stay where the model has it. */
  position?: THREE.Vector3;
}

export interface SolvedPose {
  /** The rig's joints in model space: x and y from the drawing, z from the depth mode. */
  joints: Record<string, THREE.Vector3>;
  /** Position of the root part. */
  root: THREE.Vector3;
  /** Rotation of the root part, for a model whose root turns (the bean's lean). Default none. */
  rootQuaternion?: THREE.Quaternion;
  parts: Record<string, SolvedPart>;
}

const CLEAR_SAMPLES = 24;
const UP = new THREE.Vector3(0, 1, 0);
const CAMERA = new THREE.Vector3(0, 0, 1);

/** Rotation that takes (+Y, +Z) to (`axis`, the part of `side` square to it). */
export function frameOf(axis: THREE.Vector3, side: THREE.Vector3, fallback: THREE.Vector3) {
  const y = axis.clone().normalize();
  let z = side.clone().addScaledVector(y, -side.dot(y));
  // The part points straight at the camera: any twist will do, take a steady one.
  if (z.lengthSq() < 1e-6) z = fallback.clone().addScaledVector(y, -fallback.dot(y));
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** Reads the model's rest pose: each bone's length and direction, and each joint's depth. */
export function readRest(root: THREE.Object3D, spec: RigSpec): Rest {
  const partNames = new Set([
    spec.root.part,
    ...spec.bones.map((b) => b.part),
    ...spec.attach.map((a) => a.part),
  ]);
  const node = (name: string) => {
    const found = root.getObjectByName(name);
    if (!found) throw new Error(`the model has no part named ${name}`);
    return found;
  };
  // Which rig joint each part's origin is on.
  const jointOf: Record<string, string> = { [spec.root.part]: spec.root.joint };
  for (const b of spec.bones) jointOf[b.part] = b.from;
  for (const a of spec.attach) jointOf[a.part] = a.joint;

  root.updateWorldMatrix(true, true);
  const toModel = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const parent: Rest['parent'] = {};
  const position: Rest['position'] = {};
  const depth: Rest['depth'] = {};
  for (const name of partNames) {
    const object = node(name);
    let up = object.parent;
    while (up && up !== root && !partNames.has(up.name)) up = up.parent;
    parent[name] = up && up !== root ? up.name : null;
    position[name] = object.position.clone();
    depth[jointOf[name]!] = object.getWorldPosition(new THREE.Vector3()).applyMatrix4(toModel).z;
  }

  const bones = spec.bones.map((b): RestBone => {
    const object = node(b.part);
    let tip = b.tip && new THREE.Vector3(...b.tip);
    if (!tip) {
      const next = [...partNames].find((p) => parent[p] === b.part && jointOf[p] === b.to);
      if (!next) throw new Error(`${b.part}: no part starts on ${b.to}; give the bone a tip`);
      tip = position[next]!.clone();
    }
    if (!(b.to in depth)) {
      const world = object.localToWorld(tip.clone()).applyMatrix4(toModel);
      depth[b.to] = world.z;
    }
    const axis = tip.clone().normalize();
    return {
      spec: b,
      axis,
      length: tip.length(),
      frame: frameOf(axis, new THREE.Vector3(...(b.camera ?? [0, 0, 1])), UP),
    };
  });
  Object.assign(depth, spec.depth);
  return { spec, bones, parent, position, depth };
}

/** The rig's joints in model space. */
export function liftPose(
  rest: Rest,
  pose: Pose,
  origin: { x: number; y: number },
  mode: DepthMode,
): Record<string, THREE.Vector3> {
  const joints: Record<string, THREE.Vector3> = {};
  // A pose point is a pixel index; the pixel's centre is half a pixel further.
  for (const [id, [x, y]] of Object.entries(pose))
    joints[id] = new THREE.Vector3(x + 0.5 - origin.x, origin.y - (y + 0.5), rest.depth[id] ?? 0);
  const lane = (bone: RestBone) => (rest.depth[bone.spec.to] ?? 0) - (rest.depth[bone.spec.from] ?? 0);
  if (mode === 'foreshorten')
    for (const bone of rest.bones) {
      const a = joints[bone.spec.from],
        b = joints[bone.spec.to];
      if (!a || !b) continue;
      // A part with no side (the spine) cannot say which way it would lean: it stays in the plane.
      if (lane(bone) === 0) {
        b.z = a.z;
        continue;
      }
      const drawn = Math.hypot(b.x - a.x, b.y - a.y);
      const lean = Math.sqrt(Math.max(0, bone.length ** 2 - drawn ** 2));
      b.z = a.z + Math.sign(lane(bone)) * Math.max(Math.abs(lane(bone)), lean);
    }

  // Line art shows a limb that crosses the head. In 3D a near-side limb has to pass in front of it.
  const at = new THREE.Vector3();
  for (const ball of rest.spec.clear ?? []) {
    const centre = joints[ball.joint];
    if (!centre) continue;
    let back = 0;
    for (const bone of rest.bones) {
      const a = joints[bone.spec.from],
        b = joints[bone.spec.to];
      if (!a || !b || lane(bone) <= 0) continue;
      for (let i = 0; i <= CLEAR_SAMPLES; i++) {
        at.lerpVectors(a, b, i / CLEAR_SAMPLES);
        const off = (at.x - centre.x) ** 2 + (at.y - centre.y) ** 2;
        if (off < ball.within ** 2)
          back = Math.max(back, Math.sqrt(ball.radius ** 2 - off) + ball.margin - (at.z - centre.z));
      }
    }
    centre.z -= back;
  }
  return joints;
}

/** Procedural solvers also need the time of a pose interpolated between rig drawings. */
export interface PoseSample {
  name: string;
  frame: number;
  count: number;
}

/** Solves one pose. `meta` carries the frame's squash of a drawn circle (the head on impact). */
export function solvePose(
  rest: Rest,
  pose: Pose,
  origin: { x: number; y: number },
  mode: DepthMode,
  meta?: FrameMeta,
  sample?: PoseSample,
): SolvedPose {
  const { spec } = rest;
  if (spec.solve) return spec.solve(rest, pose, origin, mode, meta, sample);
  const joints = liftPose(rest, pose, origin, mode);
  const parts: Record<string, SolvedPart> = {};
  /** Part → its orientation in model space. */
  const world: Record<string, THREE.Quaternion> = {};
  const place = (part: string, orientation: THREE.Quaternion, stretch = 1) => {
    const above = rest.parent[part];
    world[part] = orientation;
    parts[part] = {
      quaternion: above ? world[above]!.clone().invert().multiply(orientation) : orientation.clone(),
      stretch,
      scale: new THREE.Vector3(1, 1, 1),
    };
  };

  place(spec.root.part, new THREE.Quaternion());
  for (const bone of rest.bones) {
    const { part, from, to } = bone.spec;
    const a = joints[from],
      b = joints[to];
    const above = world[rest.parent[part] ?? ''] ?? new THREE.Quaternion();
    const along = a && b ? b.clone().sub(a) : new THREE.Vector3();
    const length = along.length();
    // A joint is hidden, or the two joints coincide: the part keeps its rest direction.
    if (length < 1e-4) {
      place(part, above.clone());
      continue;
    }
    const target = frameOf(along, CAMERA, UP);
    place(part, target.multiply(bone.frame.clone().invert()), length / bone.length);
  }
  for (const a of spec.attach) {
    place(a.part, new THREE.Quaternion().setFromAxisAngle(UP, THREE.MathUtils.degToRad(a.yaw)));
    // The drawing squashes a circle; a ball squashed from above spreads the same way all round.
    // A part inside another attached part (the face in the head) is squashed with it.
    const squash = meta?.scale?.[a.joint];
    const inside = spec.attach.some((other) => other.part === rest.parent[a.part]);
    if (squash && !inside) parts[a.part]!.scale.set(squash[0], squash[1], squash[0]);
  }
  return { joints, root: joints[spec.root.joint]?.clone() ?? new THREE.Vector3(), parts };
}

/**
 * Changes a loaded model needs before a clip can drive its `extra` parts. prepareModel applies
 * them; the animation widget's page reads the same data and does the same.
 */
export interface ModelSetup {
  /** Nodes whose matrix a clip sets whole (track `<node>.matrix`), for a shape that is sheared. */
  matrix?: string[];
  /** [node, new parent]: nodes moved out of a chain, keeping their place, so each is driven alone. */
  flatten?: [node: string, parent: string][];
  /** The ground hides what is below it (model y < 0): the model can sink into it. */
  groundClip?: boolean;
  /**
   * [new node, source meshes, parent]: a new group holding copies of some of the model's own
   * meshes, under `parent` (default: the model's root), for a clip to drive (the bean's ink drops).
   * Made before the other changes.
   */
  clone?: [node: string, sources: string[], parent?: string][];
}

/** One frame, as an `extra` solver sees it. */
export interface ExtraFrame {
  /** The animation. */
  name: string;
  /** Frame number in the original sprite. Fractional on a smooth curve. */
  frame: number;
  /** The rig's joints in model space. The solver may set the depth (z) of the joints it places. */
  joints: Record<string, THREE.Vector3>;
  meta?: FrameMeta;
}

/** Track name (`<node>.<property>`) → the property's value on the frame. */
export type ExtraSolver = (frame: ExtraFrame) => Record<string, number[]>;

export interface ExtraSpec {
  setup?: ModelSetup;
  /** Reads what it needs from the prepared model, once, and returns the solver for a frame. */
  measure(root: THREE.Object3D): ExtraSolver;
  /** Where a rig joint is on the posed model, for the test. Undefined: not a point of the model. */
  locate?(root: THREE.Object3D, joint: string): THREE.Vector3 | undefined;
}
