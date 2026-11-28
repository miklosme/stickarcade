// Skeleton topologies for the 2D → 3D rigging pass.
//
// Coordinates are original sprite pixels: (0,0) is the top-left of the
// sprite frame, +X right, +Y down, exactly as in GameMaker. Every sprite is
// authored facing right; the game mirrors it with image_xscale = -1, and the
// 3D models will be mirrored the same way (not turned around), so hitboxes and
// silhouettes stay faithful.
//
// Depth: a side view cannot say which arm/leg is in front. Paired limbs are
// therefore named by side, and a joint keeps its identity across frames:
//   near = the character's right side, facing the camera when facing right
//   far  = the character's left side, behind the body
// A projected bone that is shorter than its usual length is pointing toward or
// away from the camera; the 3D solver uses this with the near/far side.

export type Side = 'center' | 'near' | 'far';

export interface JointDef {
  id: string;
  side: Side;
  label: string;
}

export interface SkeletonDef {
  id: string;
  label: string;
  joints: JointDef[];
  bones: [string, string][];
  /** Joint drawn as a circle of this radius (sprite px), e.g. a head. */
  circles?: Record<string, number>;
  /** Bones whose drawn length legitimately varies; skipped by length checks. */
  flexible?: [string, string][];
}

export type Point = [x: number, y: number];
/** One pose: joint id → position. A missing joint means "not visible". */
export type Pose = Record<string, Point>;

export interface FrameMeta {
  /** Joints hidden in the drawing (behind the body); positions are a guess. */
  inferred?: string[];
  /** Squash/stretch of a circle joint's drawing, e.g. { head: [1.35, 0.95] }. */
  scale?: Record<string, [sx: number, sy: number]>;
}

export interface RigFile {
  character: string;
  /** Default skeleton id (a key of the character's `skeletons`). */
  skeleton: string;
  /** Sprite name → skeleton id, for animations that use a different topology. */
  skeletonFor?: Record<string, string>;
  /** Sprite name → one pose per original frame (same count and order). */
  animations: Record<string, Pose[]>;
  /** Sprite name → frame index → extra per-frame information. */
  frameMeta?: Record<string, Record<string, FrameMeta>>;
  /**
   * Looping animations drawn as half a cycle (e.g. a 4-frame run that shows
   * one step). Every second loop plays with these joint pairs swapped, so the
   * legs alternate. Sprite name → [jointA, jointB][].
   */
  alternate?: Record<string, [string, string][]>;
  /** Optional free-form notes per animation, e.g. known ambiguities. */
  notes?: Record<string, string>;
}

/** The pose actually shown on a given loop of an animation. */
export function poseOnLoop(rig: RigFile, animation: string, frame: number, loop: number): Pose | undefined {
  const pose = rig.animations[animation]?.[frame];
  const pairs = rig.alternate?.[animation];
  if (!pose || !pairs || loop % 2 === 0) return pose;
  const out: Pose = { ...pose };
  for (const [a, b] of pairs) {
    if (pose[b]) out[a] = pose[b]!;
    else delete out[a];
    if (pose[a]) out[b] = pose[a]!;
    else delete out[b];
  }
  return out;
}

export const humanoid: SkeletonDef = {
  id: 'humanoid',
  label: 'Stick humanoid',
  joints: [
    { id: 'head', side: 'center', label: 'Head centre' },
    { id: 'neck', side: 'center', label: 'Neck (head meets torso)' },
    { id: 'chest', side: 'center', label: 'Chest (arms attach)' },
    { id: 'spine', side: 'center', label: 'Mid spine (torso bend)' },
    { id: 'pelvis', side: 'center', label: 'Pelvis (legs attach)' },
    { id: 'nearElbow', side: 'near', label: 'Near elbow' },
    { id: 'nearHand', side: 'near', label: 'Near hand' },
    { id: 'farElbow', side: 'far', label: 'Far elbow' },
    { id: 'farHand', side: 'far', label: 'Far hand' },
    { id: 'nearKnee', side: 'near', label: 'Near knee' },
    { id: 'nearFoot', side: 'near', label: 'Near foot' },
    { id: 'farKnee', side: 'far', label: 'Far knee' },
    { id: 'farFoot', side: 'far', label: 'Far foot' },
  ],
  bones: [
    ['head', 'neck'],
    ['neck', 'chest'],
    ['chest', 'spine'],
    ['spine', 'pelvis'],
    ['chest', 'nearElbow'],
    ['nearElbow', 'nearHand'],
    ['chest', 'farElbow'],
    ['farElbow', 'farHand'],
    ['pelvis', 'nearKnee'],
    ['nearKnee', 'nearFoot'],
    ['pelvis', 'farKnee'],
    ['farKnee', 'farFoot'],
  ],
  circles: { head: 16 },
  // head→neck is the head radius (derived); the drawings attach the arms
  // anywhere around the neck, so neck→chest has no fixed length.
  flexible: [
    ['head', 'neck'],
    ['neck', 'chest'],
  ],
};

export const sideColor: Record<Side, string> = {
  center: '#ffd23f',
  near: '#ff4f5e',
  far: '#3fa9ff',
};

export const boneKey = ([a, b]: [string, string]) => `${a}→${b}`;

const percentile = (values: number[], q: number) => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : 0;
};

/** Near/far limbs are the same body part: they share one reference length. */
const limbKey = ([a, b]: [string, string]) =>
  `${a.replace(/^(near|far)/, '')}→${b.replace(/^(near|far)/, '')}`;

export interface BoneStat {
  bone: [string, string];
  /**
   * Reference length. A projected bone can only look shorter than the real
   * one, never longer, so the real length is close to the longest typical
   * projection: the 90th percentile over every frame, near and far pooled.
   */
  rest: number;
}

export interface BoneIssue {
  animation: string;
  frame: number;
  bone: [string, string];
  length: number;
  rest: number;
  /** length / rest */
  ratio: number;
  kind: 'stretched' | 'short';
}

export function boneLength(pose: Pose, [a, b]: [string, string]) {
  const p = pose[a],
    q = pose[b];
  return p && q ? Math.hypot(q[0] - p[0], q[1] - p[1]) : undefined;
}

/** Bone lengths across the rig's animations (or only those listed in `only`). */
export function boneStats(rig: RigFile, skeleton: SkeletonDef, only?: string[]): BoneStat[] {
  const pooled = new Map<string, number[]>();
  const anims = Object.entries(rig.animations).filter(([name]) => !only || only.includes(name));
  for (const bone of skeleton.bones) {
    const list = pooled.get(limbKey(bone)) ?? [];
    for (const [, poses] of anims)
      for (const pose of poses) {
        const l = boneLength(pose, bone);
        if (l !== undefined) list.push(l);
      }
    pooled.set(limbKey(bone), list);
  }
  return skeleton.bones.map((bone) => ({ bone, rest: percentile(pooled.get(limbKey(bone))!, 0.9) }));
}

/**
 * A real limb cannot stretch, so a projected bone clearly longer than its
 * reference is either a misplaced point or a deliberate stretch in the
 * drawing; both deserve a look. A bone that nearly vanishes is listed too
 * (it points straight at or away from the camera, or a point is wrong).
 * Bones shorter than 10 px are too short for a ratio to mean anything.
 */
export function boneIssues(
  rig: RigFile,
  skeleton: SkeletonDef,
  { stretch = 1.2, shrink = 0.35, only }: { stretch?: number; shrink?: number; only?: string[] } = {},
): BoneIssue[] {
  const flexible = new Set((skeleton.flexible ?? []).map(boneKey));
  const stats = boneStats(rig, skeleton, only).filter((s) => !flexible.has(boneKey(s.bone)));
  const issues: BoneIssue[] = [];
  for (const [animation, poses] of Object.entries(rig.animations).filter(([n]) => !only || only.includes(n)))
    poses.forEach((pose, frame) => {
      for (const { bone, rest } of stats) {
        const length = boneLength(pose, bone);
        if (length === undefined || rest < 10) continue;
        const ratio = length / rest;
        if (ratio > stretch) issues.push({ animation, frame, bone, length, rest, ratio, kind: 'stretched' });
        else if (ratio < shrink) issues.push({ animation, frame, bone, length, rest, ratio, kind: 'short' });
      }
    });
  return issues;
}

/** Linear blend of two poses; joints missing from either pose are dropped. */
export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const out: Pose = {};
  for (const id in a) {
    const p = a[id]!,
      q = b[id];
    if (q) out[id] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  }
  return out;
}
