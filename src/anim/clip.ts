// Solved poses → three.js animation clips, and the one change a loaded model needs to play them.
//
// A clip holds one keyframe per original frame, at time = frame number. It is meant to be
// sampled, not played: set `action.time` to the engine's (fractional) frame and call
// `mixer.update(0)`. Between two frames the mixer blends rotations and lengths.
import * as THREE from 'three';
import type { Character } from '../rig/character';
import { poseOnLoop } from '../rig/skeletons';
import { assets } from '../game/assets';
import { readRest, solvePose, type DepthMode, type Rest, type RigSpec, type SolvedPose } from './solve';

const STRETCH = '_stretch';
const prepared = new WeakMap<THREE.Object3D, Rest>();

/**
 * Makes a loaded model stretchable, once, and returns its rest pose.
 *
 * In the GLB a part is a mesh with the next part as its child, so scaling a part to stretch it
 * would scale and skew everything that hangs from it. Each bone part therefore becomes
 *
 *   <part>            a joint: the clip turns and moves it; the child parts hang here
 *     <part>_stretch  scaled along the part's length by the clip
 *       the mesh
 *
 * At rest the model looks exactly as before.
 */
export function prepareModel(root: THREE.Object3D, spec: RigSpec): Rest {
  const done = prepared.get(root);
  if (done) return done;
  const rest = readRest(root, spec);
  for (const bone of rest.bones) {
    const shape = root.getObjectByName(bone.spec.part)!;
    const joint = new THREE.Group();
    joint.name = shape.name;
    joint.position.copy(shape.position);
    joint.quaternion.copy(shape.quaternion);
    joint.scale.copy(shape.scale);
    shape.parent!.add(joint);
    // The parts that hang from this one move to the joint; the mesh's own pieces stay with it.
    for (const child of [...shape.children]) if (child.name in rest.parent) joint.add(child);
    // The stretch node's +Y is the part's length, so the clip scales one axis.
    const stretch = new THREE.Group();
    stretch.name = shape.name + STRETCH;
    stretch.quaternion.copy(bone.frame);
    joint.add(stretch);
    shape.name += '_shape';
    shape.position.set(0, 0, 0);
    shape.quaternion.copy(bone.frame).invert();
    shape.scale.set(1, 1, 1);
    stretch.add(shape);
  }
  root.updateWorldMatrix(true, true);
  prepared.set(root, rest);
  return rest;
}

export interface BakedAnimation {
  name: string;
  /** Frames in the original sprite. */
  count: number;
  /** Loops the clip covers: 2 when the legs swap on every second loop (`alternate`), else 1. */
  loops: number;
  /** One solved pose per keyframe: `count * loops` of them. */
  poses: SolvedPose[];
  clip: THREE.AnimationClip;
}

/** The clip time that shows `position` (a fractional frame) of loop number `loop`. */
export const clipTime = (a: BakedAnimation, position: number, loop: number) =>
  Math.min(a.clip.duration, (loop % a.loops) * a.count + position);

/** Solves every frame of one animation and bakes the result into a clip. */
export function bakeAnimation(
  character: Character,
  rest: Rest,
  name: string,
  mode: DepthMode,
): BakedAnimation {
  const sprite = assets.sprites[name]!;
  const frames = character.rig.animations[name]!;
  const count = frames.length;
  const looping = (character.timing[name]?.mode ?? 'loop') === 'loop';
  const loops = looping && character.rig.alternate?.[name] ? 2 : 1;
  const origin = { x: sprite.originX, y: sprite.originY };
  const poses: SolvedPose[] = [];
  for (let loop = 0; loop < loops; loop++)
    for (let frame = 0; frame < count; frame++)
      poses.push(
        solvePose(
          rest,
          poseOnLoop(character.rig, name, frame, loop)!,
          origin,
          mode,
          character.rig.frameMeta?.[name]?.[frame],
        ),
      );
  // A looping clip ends on its first pose again, so the last frame blends into the first.
  const keys = looping ? [...poses, poses[0]!] : poses;
  const times = keys.map((_, i) => i);
  const vectors = (pick: (pose: SolvedPose) => THREE.Vector3) => keys.flatMap((pose) => pick(pose).toArray());

  const { spec } = rest;
  const boneOf = new Map(rest.bones.map((b) => [b.spec.part, b]));
  const tracks: THREE.KeyframeTrack[] = [
    new THREE.VectorKeyframeTrack(
      `${spec.root.part}.position`,
      times,
      vectors((pose) => pose.root),
    ),
  ];
  for (const part of Object.keys(rest.parent)) {
    if (part !== spec.root.part)
      tracks.push(
        new THREE.QuaternionKeyframeTrack(
          `${part}.quaternion`,
          times,
          keys.flatMap((pose) => pose.parts[part]!.quaternion.toArray()),
        ),
      );
    const bone = boneOf.get(part);
    if (bone)
      tracks.push(
        new THREE.VectorKeyframeTrack(
          `${part}${STRETCH}.scale`,
          times,
          vectors((pose) => new THREE.Vector3(1, pose.parts[part]!.stretch, 1)),
        ),
      );
    else
      tracks.push(
        new THREE.VectorKeyframeTrack(
          `${part}.scale`,
          times,
          vectors((pose) => pose.parts[part]!.scale),
        ),
      );
    // A part that hangs from a stretched bone moves with the bone's far end.
    const above = boneOf.get(rest.parent[part] ?? '');
    if (above) {
      const at = rest.position[part]!;
      const along = at.dot(above.axis);
      tracks.push(
        new THREE.VectorKeyframeTrack(
          `${part}.position`,
          times,
          vectors((pose) =>
            at.clone().addScaledVector(above.axis, along * (pose.parts[above.spec.part]!.stretch - 1)),
          ),
        ),
      );
    }
  }
  return { name, count, loops, poses, clip: new THREE.AnimationClip(name, times.at(-1)!, tracks) };
}
