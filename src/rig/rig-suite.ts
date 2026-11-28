// Shared checks for one rigged character. Each character runs them from its
// own src/rig/characters/<id>.test.ts, so every character keeps a separate
// snapshot file.
import { expect, test } from 'bun:test';
import { assets } from '../game/assets';
import { characterIssues, skeletonId, skeletonOf, type Character } from './character';
import { poseOnLoop } from './skeletons';

export function rigSuite(c: Character) {
  const { rig } = c;
  const names = Object.keys(rig.animations);
  if (!names.length) {
    test.skip(`${c.id}: not rigged yet`, () => {});
    return;
  }

  test(`${c.id}: every animation has a known skeleton`, () => {
    expect(rig.character).toBe(c.id);
    for (const name of names) expect(skeletonOf(c, name), `${name} → ${skeletonId(c, name)}`).toBeDefined();
  });

  test(`${c.id}: one complete pose per original frame`, () => {
    for (const [name, poses] of Object.entries(rig.animations)) {
      const sprite = assets.sprites[name];
      expect(sprite, name).toBeDefined();
      expect(poses.length, name).toBe(sprite!.frames.length);
      const jointIds = (skeletonOf(c, name)?.joints ?? []).map((j) => j.id).sort();
      poses.forEach((pose, i) => {
        expect(Object.keys(pose).sort(), `${name}#${i}`).toEqual(jointIds);
        for (const [id, [x, y]] of Object.entries(pose)) {
          // points stay on (or within a few px of) the sprite frame
          expect(x, `${name}#${i} ${id}.x`).toBeGreaterThanOrEqual(-4);
          expect(x, `${name}#${i} ${id}.x`).toBeLessThanOrEqual(sprite!.width + 4);
          expect(y, `${name}#${i} ${id}.y`).toBeGreaterThanOrEqual(-4);
          expect(y, `${name}#${i} ${id}.y`).toBeLessThanOrEqual(sprite!.height + 4);
        }
      });
    }
  });

  test(`${c.id}: skeleton bones and circles name real joints`, () => {
    for (const skeleton of Object.values(c.skeletons)) {
      const ids = new Set(skeleton.joints.map((j) => j.id));
      expect(ids.size, skeleton.id).toBe(skeleton.joints.length);
      for (const [a, b] of [...skeleton.bones, ...(skeleton.flexible ?? [])]) {
        expect(ids.has(a), `${skeleton.id} ${a}`).toBe(true);
        expect(ids.has(b), `${skeleton.id} ${b}`).toBe(true);
      }
      for (const id of Object.keys(skeleton.circles ?? {}))
        expect(ids.has(id), `${skeleton.id} ${id}`).toBe(true);
    }
  });

  test(`${c.id}: metadata refers to real frames and joints`, () => {
    for (const [name, frames] of Object.entries(rig.frameMeta ?? {})) {
      const poses = rig.animations[name];
      expect(poses, name).toBeDefined();
      const skeleton = skeletonOf(c, name)!;
      const jointIds = skeleton.joints.map((j) => j.id);
      for (const [f, meta] of Object.entries(frames)) {
        expect(+f).toBeLessThan(poses!.length);
        for (const id of meta.inferred ?? []) expect(jointIds).toContain(id);
        for (const id of Object.keys(meta.scale ?? {}))
          expect(Object.keys(skeleton.circles ?? {})).toContain(id);
      }
    }
    for (const [name, pairs] of Object.entries(rig.alternate ?? {})) {
      expect(rig.animations[name], name).toBeDefined();
      const jointIds = skeletonOf(c, name)!.joints.map((j) => j.id);
      for (const [a, b] of pairs) {
        expect(jointIds).toContain(a);
        expect(jointIds).toContain(b);
      }
    }
  });

  test(`${c.id}: every animation has game timing`, () => {
    for (const name of names) expect(c.timing[name], name).toBeDefined();
    for (const [name, t] of Object.entries(c.timing))
      for (const e of t.events ?? [])
        expect(e.frame, `${name} ${e.label}`).toBeLessThan(rig.animations[name]?.length ?? 0);
  });

  test(`${c.id}: alternate loops swap the listed joints`, () => {
    for (const [name, pairs] of Object.entries(rig.alternate ?? {})) {
      const even = poseOnLoop(rig, name, 0, 0)!,
        odd = poseOnLoop(rig, name, 0, 1)!;
      for (const [a, b] of pairs) {
        expect(odd[a]).toEqual(even[b]!);
        expect(odd[b]).toEqual(even[a]!);
      }
    }
  });

  test(`${c.id}: bone-length flags are only the documented drawing stretches`, () => {
    // Each flag should be explained in the rig notes as a deliberate stretch
    // or foreshortening in the original art. A new flag means a point moved.
    const flagged = characterIssues(c).map((i) => `${i.animation}#${i.frame} ${i.bone.join('→')}`);
    expect(flagged).toMatchSnapshot();
  });
}
