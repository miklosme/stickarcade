import { expect, test } from 'bun:test';
import { assets } from '../game/assets';
import { rigs } from './rigs';
import { boneIssues, poseOnLoop, skeletons } from './skeletons';
import { timing } from './timing';

for (const rig of rigs) {
  const skeleton = skeletons[rig.skeleton];

  test(`${rig.character}: skeleton exists`, () => {
    expect(skeleton).toBeDefined();
  });
  if (!skeleton) continue;
  const jointIds = skeleton.joints.map((j) => j.id).sort();

  test(`${rig.character}: one complete pose per original frame`, () => {
    for (const [name, poses] of Object.entries(rig.animations)) {
      const sprite = assets.sprites[name];
      expect(sprite, name).toBeDefined();
      expect(poses.length, name).toBe(sprite!.frames.length);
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

  test(`${rig.character}: metadata refers to real frames and joints`, () => {
    for (const [name, frames] of Object.entries(rig.frameMeta ?? {})) {
      const poses = rig.animations[name];
      expect(poses, name).toBeDefined();
      for (const [f, meta] of Object.entries(frames)) {
        expect(+f).toBeLessThan(poses!.length);
        for (const id of meta.inferred ?? []) expect(jointIds).toContain(id);
        for (const id of Object.keys(meta.scale ?? {}))
          expect(Object.keys(skeleton.circles ?? {})).toContain(id);
      }
    }
    for (const [name, pairs] of Object.entries(rig.alternate ?? {})) {
      expect(rig.animations[name], name).toBeDefined();
      for (const [a, b] of pairs) {
        expect(jointIds).toContain(a);
        expect(jointIds).toContain(b);
      }
    }
  });

  test(`${rig.character}: every animation has game timing`, () => {
    for (const name of Object.keys(rig.animations)) expect(timing[name], name).toBeDefined();
  });

  test(`${rig.character}: alternate loops swap the listed joints`, () => {
    for (const [name, pairs] of Object.entries(rig.alternate ?? {})) {
      const even = poseOnLoop(rig, name, 0, 0)!,
        odd = poseOnLoop(rig, name, 0, 1)!;
      for (const [a, b] of pairs) {
        expect(odd[a]).toEqual(even[b]!);
        expect(odd[b]).toEqual(even[a]!);
      }
    }
  });

  test(`${rig.character}: bone-length flags are only the documented drawing stretches`, () => {
    // Each flag is listed in the rig notes as a deliberate stretch or
    // foreshortening in the original art. A new flag means a point moved.
    const flagged = boneIssues(rig, skeleton).map((i) => `${i.animation}#${i.frame} ${i.bone.join('→')}`);
    expect(flagged).toMatchSnapshot();
  });
}
