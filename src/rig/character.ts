// A rigged character: its rigs (joint topologies), per-frame poses and the game
// timing of its animations. Each character lives in src/rig/characters/<id>.ts
// with its poses in src/rig/data/<id>.json.
import {
  boneIssues,
  boneStats,
  type BoneIssue,
  type BoneStat,
  type RigFile,
  type RigDef,
} from './rigs';
import type { AnimTiming } from './timing';

export interface Character {
  id: string;
  label: string;
  rig: RigFile;
  /** Rig id → topology. `rig.rig` names the default one. */
  rigs: Record<string, RigDef>;
  /** Sprite name → playback timing and gameplay events, copied from engine.ts. */
  timing: Record<string, AnimTiming>;
}

export const rigId = (c: Character, animation: string) =>
  c.rig.rigFor?.[animation] ?? c.rig.rig;
export const rigOf = (c: Character, animation: string): RigDef | undefined =>
  c.rigs[rigId(c, animation)];

/** Animations grouped by the rig they use. */
function groups(c: Character) {
  const out = new Map<string, string[]>();
  for (const name of Object.keys(c.rig.animations)) {
    const id = rigId(c, name);
    out.set(id, [...(out.get(id) ?? []), name]);
  }
  return out;
}

/** Bone-length flags; reference lengths are pooled per rig. */
export function characterIssues(c: Character): BoneIssue[] {
  const issues: BoneIssue[] = [];
  for (const [id, names] of groups(c)) {
    const def = c.rigs[id];
    if (def) issues.push(...boneIssues(c.rig, def, { only: names }));
  }
  return issues;
}

/** Reference bone lengths for the rig used by `animation`. */
export function characterStats(c: Character, animation: string): BoneStat[] {
  const id = rigId(c, animation);
  const def = c.rigs[id];
  return def ? boneStats(c.rig, def, groups(c).get(id)) : [];
}

export const frameCount = (c: Character) => Object.values(c.rig.animations).reduce((s, a) => s + a.length, 0);
