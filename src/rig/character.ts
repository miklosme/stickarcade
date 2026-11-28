// A rigged character: its skeleton topologies, per-frame poses and the game
// timing of its animations. Each character lives in src/rig/characters/<id>.ts
// with its poses in src/rig/data/<id>.json.
import {
  boneIssues,
  boneStats,
  type BoneIssue,
  type BoneStat,
  type RigFile,
  type SkeletonDef,
} from './skeletons';
import type { AnimTiming } from './timing';

export interface Character {
  id: string;
  label: string;
  rig: RigFile;
  /** Skeleton id → topology. `rig.skeleton` names the default one. */
  skeletons: Record<string, SkeletonDef>;
  /** Sprite name → playback timing and gameplay events, copied from engine.ts. */
  timing: Record<string, AnimTiming>;
}

export const skeletonId = (c: Character, animation: string) =>
  c.rig.skeletonFor?.[animation] ?? c.rig.skeleton;
export const skeletonOf = (c: Character, animation: string): SkeletonDef | undefined =>
  c.skeletons[skeletonId(c, animation)];

/** Animations grouped by the skeleton they use. */
function groups(c: Character) {
  const out = new Map<string, string[]>();
  for (const name of Object.keys(c.rig.animations)) {
    const id = skeletonId(c, name);
    out.set(id, [...(out.get(id) ?? []), name]);
  }
  return out;
}

/** Bone-length flags; reference lengths are pooled per skeleton. */
export function characterIssues(c: Character): BoneIssue[] {
  const issues: BoneIssue[] = [];
  for (const [id, names] of groups(c)) {
    const skeleton = c.skeletons[id];
    if (skeleton) issues.push(...boneIssues(c.rig, skeleton, { only: names }));
  }
  return issues;
}

/** Reference bone lengths for the skeleton used by `animation`. */
export function characterStats(c: Character, animation: string): BoneStat[] {
  const id = skeletonId(c, animation);
  const skeleton = c.skeletons[id];
  return skeleton ? boneStats(c.rig, skeleton, groups(c).get(id)) : [];
}

export const frameCount = (c: Character) => Object.values(c.rig.animations).reduce((s, a) => s + a.length, 0);
