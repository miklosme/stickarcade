# Animation: rig poses → posed 3D models

The reviewed 2D poses (`RIGGING.md`) are the animation. A **pose solver**
turns each 2D pose into the rotations that put the 3D model (`MODELS.md`) in that pose, and the result
is baked into three.js animation clips. Fixing a pose in `src/rig/data/<id>.json` changes the 3D
animation with it.

## Terms

- **Rest pose:** the pose the model was built in (the T-pose). Rotations are measured from it.
- **Joint position / part rotation:** the rig stores where each joint is; a model is posed by turning
  each part about its own joint, relative to its parent.
- **Lift:** giving a 2D joint a depth. **Fit:** turning and stretching a part so it runs from its
  joint to the next one.
- **Clip, track, keyframe:** a clip is one animation; it has one track per animated property of a
  part, with one keyframe per original frame.
- **Sampling:** asking a clip for the pose at a time. The clips are sampled at the engine's frame,
  never played on their own clock.

## What the solver does (`src/anim/solve.ts`)

1. **Lift.** A joint keeps its drawn x and y, so from the game camera the model passes through the
   rig's points on every frame. Its depth is a fixed lane per joint: the model's rest depth for the
   legs, the spec's `depth` for joints whose rest depth is unusable (arms in a T-pose).
2. **Fit.** Each bone part is turned to point from its joint to the next, and **stretched along its
   length** to reach it. The drawings change a limb's length between 0.4 and 2.6 times the model's, so
   a part that only turned would miss its points. A part's twist about its own length is fixed by
   keeping one of its sides toward the game camera, so blending between two frames stays in the game
   plane.
3. **Attached parts** (the stickman's head and face) sit on a joint and keep one orientation in the
   world, whatever the neck does. The squash in `frameMeta.scale` becomes their scale.
4. **Clearing.** Line art shows a limb that crosses the head; in 3D it has to pass in front or behind.
   Where a near-side limb's drawn line comes within the spec's `clear.within` of the head's centre,
   the head moves away from the camera just far enough. From the game camera nothing moves.

`DepthMode` is the open choice for a limb drawn shorter than the model's: `flat` squashes it and keeps
every joint in its lane (the default), `foreshorten` keeps its length and leans it out of the game
plane. From the game camera both give the same outline.

## Clips (`src/anim/clip.ts`)

- `prepareModel(root, spec)` runs once on a loaded GLB. A part in the GLB is a mesh with the next
  part as its child, so scaling it would scale and skew what hangs from it. Each bone part becomes a
  joint node `<part>` (turned and moved by the clip) holding `<part>_stretch` (scaled along the
  part's length) and the mesh. At rest the model is unchanged.
- `bakeAnimation(character, rest, sprite, mode)` solves every frame and returns a clip with a
  keyframe at time = frame number. A looping clip ends on its first pose again. An animation with
  `alternate` (the half-cycle run) covers two loops.
- The game samples clips with `mixer.update(0)`. `steppedClipTime` keeps the Stickman and
  living Skeleton on their sprite frames. `clipTime` blends the moving Bean, Sheep, Octopus and
  Crate at quarter-frame intervals (`smoothPose` in `src/game/motion.ts`). The game holds selected samples
  in the Sheep and Bean runs and the Crate clips for rhythm (`actorFrame`). The Sheep's jump still
  uses the pose the engine selects from altitude. The viewer and animation widget offer both modes.
- The Skeleton's death in the game starts at the first rig pose. `SkeletonDebris` moves the
  existing parts independently from there (see `RENDERING.md`). The viewer and widget still
  play the reviewed death drawings for comparison.
- A spec's `smooth` (optional) plays an animation that moves in fits on a smooth curve through its
  drawn poses, with extra keyframes between the frames. A `held` frame, one the drawing repeats from
  the frame before, is played as the in-between instead (the Skeleton's run, frame 1). `settle` first
  eases each drawn point toward the middle of its neighbours, taking the jolts out of a hand-drawn
  cycle. The Bean's stride, Sheep's gallop and Octopus's attack and collapse use four samples
  per frame. `solve` receives the sample time for procedural limbs. The dome, eyes and tentacle
  are fitted at the same times by `extra`, with visibility metadata from the whole frame.

## Giving a model a solver

Write `src/anim/<id>.ts` with a `RigSpec`: the root part, each bone (`part`, `from` joint, `to` joint,
and a `tip` where no part starts on `to`), the attached parts, and the depth lanes. Register it in
`src/anim/index.ts` under the model's folder. `src/anim/solve.test.ts` then checks, on the real GLB
and through three.js's mixer, that the model passes through every rig point on every frame.

A part that is not a rigid bone goes in the spec's `extra` (the octopus's soft dome and skinned
tentacle, `src/anim/octopus.ts`). Its solver returns, for each frame, a value for each track it names
(`<node>.<property>`), and `locate` tells the test where a rig joint is on the model. `extra.setup`
lists what the loaded model needs first: `matrix` for a node whose whole matrix a clip sets (a shear,
which position, rotation and scale cannot give), `flatten` for nodes taken out of a chain so each is
driven alone, and `groundClip` for a model that sinks into the ground. `groundClip` puts a clipping
plane at y = 0 on the model's materials; the renderer must set `localClippingEnabled`, and
`CastRenderer` moves each instance's clipping plane with the actor.

## Review

`bun run viewer`, pick the model, then an animation in the panel's Animation section. The model plays
at game speed with the sprite frame beside it at the same scale.

- **Sprite:** beside the model, or under it in pink (it shows wherever the model does not cover it;
  use the game view with orthographic projection), or off.
- **Between frames:** blend, or step like the sprite.
- **Short limbs:** the two depth modes.
- **Rig joints:** the rig's joints at the depths the solver chose; orbit to see them.
- The table lists each part's length on the frame against the model's, and the depth of its far end.
- Keys: Space plays, ← → step a frame, I toggles blending, J the rig joints.

Review only: report problems in words. A wrong pose is fixed in the rig data, a wrong depth or
orientation in the model's `RigSpec` or in the solver.

## Showing an animation to the user

When the user asks to see or preview an animation in a T3 Code thread, show the animation preview
inline:

```sh
bun run anim:widget <model>     # e.g. stickman; writes .cache/viewer/<model>-anim.html
bun run anim:widget <model> --contour[=px]   # start with the silhouette contour on (default 0.7 px)
```

Pass that file's path to T3's `html_preview`, then to `html_render` with the `contentHeight` the
preview returned. `<model>` is a folder under `blender/models/` that has a solver.

- The widget plays the baked clips at game speed. Its buttons pick the animation, play, pause and
  step frames, set the speed, the blending and the view, and choose what is shown: the 3D model, the
  2D sprite in its place, or both side by side at the same scale and on the same frame. The Contour
  buttons draw the game's silhouette contour (`RENDERING.md`) on any model, at 0.4, 0.7 or 1.2 game px;
  skinned meshes (the octopus's tentacle) get none.
- The page is `src/viewer/anim-widget.html`, a plain three.js page in the look of the model widget
  (`MODELS.md`); `scripts/anim-widget.ts` fills in the model's GLBs (gear on its sockets, as in the viewer), the clips and the sprite frames.
- It is a snapshot: build and render it again after the rig data, the solver or the GLB changes.
- The user approved this widget. Keep its size and look when changing it, and show it unchanged.
- Don't show the user a PNG, the full viewer in a preview tab, or a widget written from scratch.
- A model without a solver has no animation widget. Say so; don't show something else in its place.

## Registered solvers

| Model    | Solver                 | Notes                                                                                                                                                                                                                                                          |
| -------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stickman | `src/anim/stickman.ts` | all six animations; head clears near limbs                                                                                                                                                                                                                     |
| Bean     | `src/anim/bean.ts`     | body from the rig; limbs and the death (two merged ink spheres necking and disintegrating into drops) animated procedurally in 3D; no mud                                                                                                                      |
| Octopus  | `src/anim/octopus.ts`  | all five animations; soft dome, eyes clamped to dome surface, skinned tentacle, ground clip                                                                                                                                                                    |
| Sheep    | `src/anim/sheep.ts`    | run, jump and dead (the bare fleece)                                                                                                                                                                                                                           |
| Skeleton | `src/anim/skeleton.ts` | rigid parts, passes near the rig; smooth run curve                                                                                                                                                                                                             |
| Crate    | `src/anim/crate.ts`    | all five animations (`s_box1`–`3`, `s_box_roll1`–`2`); 2D Kabsch fit viewed at a subtle three-quarter 3D angle (`9°` yaw, `3°` pitch; `R_x · R_y · R_z`) with gentle tilt/airborne tumble, uniform footprint scale (`0.93`), and bottom-aligned ground contact |

All six rigged models (the five characters and the crate) are registered in `src/anim/index.ts` and
drawn as posed 3D models in the game (`src/game/cast.ts`, `src/game/cast-load.ts`, `RENDERING.md`),
facing left as a mirror image (`sx = -1`).
The four power-up props (`models/powerup-{hp,shield,bonus,wheel}`) have no rigs or pose solvers;
they are registered in `src/game/cast-props.ts` and driven by deterministic render-only orientation
in `CastRenderer` (`RENDERING.md`).

Known gaps on the stickman:

- **The face is not in the rig.** The sprite turns the face in the punch wind-up and draws crosses
  for eyes in the death. In the game the eyes are moved by the face system, not by the solver
  (`RENDERING.md`, "The stickman's face"): the death has its crosses there. The viewer and the
  animation preview show the rest face.
- **The head stays level** on every frame, lying on the ground included.
- **Arms and the spine share one joint** at the chest, so a lowered arm starts inside the spine.

Known gaps on the octopus:

- **The dome cannot bend.** A single matrix turns and shears it. On death the dome rolls
  with the drawn cross-section and spreads into the smear as the crown touches the grass.
- **The eyes** widen at impact and squeeze shut on the way down. They do not form X marks.
  On `s_oct_create` frames 48–58, dark, flattened eyes follow the dome through the blink,
  including the inferred positions on frames 50–57.
- **The ground clips the tentacle** where it emerges at a low angle. The clipped section has no cap.
- **The tentacle is scaled along its length**, not slid out of the ground, so each bone joint is on
  its rig point.
