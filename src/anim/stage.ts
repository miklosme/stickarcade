// Layout and timing shared by the tools that play a baked animation next to its sprite: the viewer
// (src/viewer/animation.tsx) and the inline widget (scripts/anim-widget.ts).
import * as THREE from 'three';
import { STEP_HZ, type AnimTiming } from '../rig/timing';
import type { BakedAnimation } from './clip';

/** Frames to wait on the last frame before an animation that does not loop starts again. */
export const restFrames = (t: AnimTiming) =>
  t.mode === 'loop' ? 0 : t.mode === 'hold' ? 1.5 * STEP_HZ * t.speed : 0.5 * STEP_HZ * t.speed;

// The head's radius and a little air: how far the model reaches past its joints.
const MARGIN = 22;
const GAP = 14;

/** Where the sprite goes when it stands beside the model: its drawing ends where the model's begins. */
export function besideShift(a: BakedAnimation) {
  let min = Infinity,
    max = -Infinity;
  for (const pose of a.poses)
    for (const p of Object.values(pose.joints)) {
      min = Math.min(min, p.x);
      max = Math.max(max, p.x);
    }
  return min - max - 2 * MARGIN - GAP;
}

/** What the camera should frame: the model over the whole animation, and the sprite if it is beside it. */
export function stageBox(a: BakedAnimation, spriteBeside: boolean) {
  const box = new THREE.Box3();
  for (const pose of a.poses) for (const p of Object.values(pose.joints)) box.expandByPoint(p);
  box.expandByScalar(MARGIN);
  box.min.y = Math.min(box.min.y, 0);
  if (spriteBeside) box.min.x += besideShift(a);
  return box;
}
