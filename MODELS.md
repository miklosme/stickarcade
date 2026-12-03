# Models: static 3D models of the sprites

The next step of the concept art: each game object as a static 3D model of one sprite frame, in the
look of `concept-art/`. Nothing here is drawn by the game yet. The models are posed like the frame
they copy; driving them with the rig (`RIGGING.md`) comes later.

## Review

```sh
bun run models     # opens http://localhost:5173/models.html
```

Pick a model on the left, or the cast line-up. Drag to rotate, right-drag to pan, wheel to zoom,
click a part to select it. The page reloads when a model's code changes and keeps the camera.

- **Views.** `1`–`7`: game view, front, ¾, back, far side, top, face on. View 1 with the
  orthographic projection is exactly what the game camera sees; the readout turns yellow there.
  The sprites are three-quarter drawings, so most models hold their face turned toward the camera;
  "face on" looks at a model from its own front (`faceAz`).
- **Sprite (S)** draws the original frame over the model, as art or as a red silhouette. **Skeleton
  (J)** draws the reviewed rig pose, **Mask (B)** the collision mask, **Px grid (X)** the 10 px / 50 px
  sprite grid of the rig tools. All of them live in the z = 0 plane, the plane of the 2D game.
- **Facing left (M)** mirrors the model the way the game does.
- **Silhouette check.** The model in the game view against the sprite frame, per sprite pixel. Grey =
  both, red = sprite pixels the model misses, blue = model pixels outside the sprite. "Sprite covered"
  and "model inside" allow 1 px of slack. "Model inside" and "outline match" fill the sprite's
  enclosed holes first, so a face inside a ring head does not count against the model.
- **At game size** shows the model beside the sprite in the game's own pixels.
- The panel also lists size, triangle count, parts (hide or select them), materials, the modeller's
  notes and the concept renders.

The page is review only. Report problems in words; an agent changes the model's code.

## Data

| File                           | Holds                                                             |
| ------------------------------ | ----------------------------------------------------------------- |
| `src/models/registry.ts`       | every model: id, label, the sprite frame it copies, references    |
| `src/models/creatures/<id>.ts` | one model: status, notes, joint depths and `build()`              |
| `src/models/kit.ts`            | coordinate mapping, rig joints, the material palette, helpers     |
| `src/models/scene.tsx`         | the lighting (`Studio`), camera and stage every model is shown in |

A model's id is its rig character id. Its file default-exports a `ModelSource` (`src/models/types.ts`).

## Conventions

- **Units and axes.** 1 unit = 1 original sprite pixel. The origin is the sprite origin, the ground
  contact point. +X is the facing direction, +Y is up, +Z points at the game camera (the near side).
  `spriteSpace(sprite).at(x, y, z)` converts sprite pixels (+Y down from the frame's top-left).
- **The game view is fixed.** The game looks along −Z with an orthographic camera, and its hitboxes
  were tuned to the sprites. Seen from there the model must have the sprite's silhouette. Depth (z) is
  the only free dimension; the concept turnarounds show what to do with it.
- **Built on the rig.** `rigPose(id, sprite, frame)` gives the reviewed joints in model space at
  z = 0. Limbs pass through their joints. `jointDepth` records the z the model gives each joint.
- **Where the sprite and a concept render disagree, the sprite wins** for shape and proportions; the
  render wins for materials and surface. `concept-art/README.md` lists known differences.
- **Parts are named** after what they are (`head`, `nearArm`, `sword`), grouped the way they will move.
- **Materials** come from `mat` in `kit.ts`, so the cast shares one palette. No textures, no outlines.
- **Lighting is not the model's job.** Models are judged under `Studio`; don't add lights or bake
  shading in.

## Making or changing a model (for agents)

1. Read `concept-art/README.md`, the model's renders (`registry.ts` lists them), the sprite frame
   (`bun scripts/rig-sheet.ts <sprite> --bare --scale 4`) and its rig notes in
   `src/rig/data/<id>.json`.
2. Write `src/models/creatures/<id>.ts`. Leave the shared files alone when several models are being
   made at once; put what you would change in them in your report.
3. Look at the result. `bun scripts/model-shot.ts <id>` writes `.cache/models/<id>/sheet.png` (game
   view with the sprite in red, silhouette diff, face on, two ¾ views, top, game size, the concept
   render) and `sheet.diff.png` (the silhouette diff alone), and prints the silhouette numbers, size
   and parts. For one large view:
   `bun scripts/model-shot.ts <id> --view front`, or `--az 120 --el 20`, with `--part head` to frame a
   part and `--overlay silhouette`, `--skeleton`, `--pxgrid`, `--wire`. The header of the script lists
   every option. It reuses a dev server on port 5173 when one is running.
4. Repeat until the game view matches the sprite and every other view holds up as a 3D object.
5. Set `status` to `ready` and write the judgment calls into `notes`.

## Status

| Model             | Sprite frame         | Status          |
| ----------------- | -------------------- | --------------- |
| Stickman (player) | `s_stickman_stand` 0 | awaiting review |
| Octopus           | `s_oct_stand` 0      | awaiting review |
| Bean              | `s_bean_stand` 0     | awaiting review |

The sheep has no idle sprite; it and the crates, planks, power-ups and windmill are not modelled yet.

The warrior is not a code model. It is modelled in Blender; see the next section.

## Blender models

Models made in Blender through the Blender MCP server live in `blender/models/<id>/`. They are not
shown on the models page; they have their own viewer:

```sh
bun run viewer     # opens http://localhost:5173/viewer.html
```

The viewer lists every folder under `blender/` that holds a `.glb` and shows one folder as one model,
with its gear on its sockets, under the lighting of the models page. Views, projection, turntable,
wireframe, ground grid and socket axes are in the bar; the panel hides and shows each file and mesh
and lists triangle counts, sockets and materials. The page reloads when a GLB is exported again and
keeps the camera. Its code is in `src/viewer/`; `catalog.ts` holds the file naming rule:

- A file's part name is its file name without the folder's name: `warrior/warrior-sword.glb` is
  `sword`.
- The part named `body`, or the only file, is the base. Every other part is attached to the base's
  node `socket_<part name>`, or placed at the origin when the base has no such node.

### Showing a model in a T3 Code thread (for agents)

When the user asks to see the warrior, or its preview, show the small widget inline in the thread:

```sh
bun run viewer:widget     # writes .cache/viewer/widget.html
```

Pass that file's path to T3's `html_preview`, then to `html_render` with the `contentHeight` the
preview returned. The widget is one small frame: the composed warrior with orbit controls, part
toggles, four views, wireframe and turntable. Its page is `src/viewer/widget.html`, a plain three.js
page that is separate from the viewer above; the script fills in the three warrior GLBs. It is a
snapshot: build and render it again after a GLB changes. The user approved this widget's size and
look, so keep them when changing it.

| Model   | Files                     | Pose                             | Status          |
| ------- | ------------------------- | -------------------------------- | --------------- |
| Warrior | `blender/models/warrior/` | T-pose, from the character sheet | awaiting review |

`warrior.blend` is the source. `warrior-body.glb`, `warrior-sword.glb` and `warrior-shield.glb` are
exported from it, and `preview.png` shows the result (top: with gear; bottom: body alone).

- **Units and axes** are the same as the code models: 1 unit = 1 sprite pixel, the origin is on the
  ground between the feet, and in the GLB +X is the facing direction, +Y is up and +Z points at the
  game camera. In Blender that is +X facing, +Z up, −Y toward the camera. The sword hand is the near
  (right) hand.
- **Proportions** come from the rig's stand frame, the same limb lengths `concept-art/tools/tpose.ts`
  uses: limbs 4 px thick, the skull inside the sprite's 39 px head disc.
- **Body and gear are separate models.** The body GLB holds `body`, `skull` and two empty nodes,
  `socket_sword` on the right hand and `socket_shield` on the left hand. Add a gear model as a child
  of its socket, with no transform of its own, to hold it in the T-pose.
- **A gear model's origin is its grip point.** On its own the sword stands blade up with its flat
  toward the camera, and the shield stands upright with its face toward the camera. The shield's
  horns are on the side away from the body.
- **In the .blend** the gear objects are children of the sockets. `body` keeps its Skin and
  Subdivision modifiers; move its joint vertices to change the pose. The skull's sockets and nose are
  darkened by the `Color` vertex colours, which the `bone` material multiplies in.
- **Exporting.** glTF binary, selection only, modifiers applied, +Y up, active vertex colour. Export
  the body with `body`, `skull` and both sockets selected. Export each gear object alone, with its
  parent cleared and its transform reset, then put it back.
