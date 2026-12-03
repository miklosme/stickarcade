# Models: 3D models of the sprites

The next step of the concept art: each game object as a 3D model in the look of `concept-art/`.
Nothing here is drawn by the game yet. Driving the models with the rig (`RIGGING.md`) comes later.

**Every 3D model is made in Blender, through the Blender MCP server.** There was an earlier route
that wrote models as Three.js code in `src/models/`; it was removed on 2026-12-03, and its models
(stickman, octopus, bean) will be rebuilt in Blender. Don't bring it back.

## The Blender MCP server

The `blender` MCP server (`execute_blender_code`, `look`, `get_scene_info` and the rest) drives a
real Blender. It is set up on the user's machine, outside the repo, and runs **headless**: its
launcher starts Blender's GUI on a virtual X display (Xvfb), so no window opens on the user's
desktop. Nothing has to be done to get headless mode; calling the tools is enough.

- Use only the MCP tools. Don't start Blender yourself (`blender`, `blender -b`, a GUI session): it
  either opens a window on the user's desktop or fails, because the add-on refuses `-b`.
- If the `blender` tools are missing, tell the user; don't fall back to writing a model in code.
- Each `execute_blender_code` call runs in a fresh namespace. Start an empty scene with
  `bpy.ops.wm.read_homefile(use_empty=True)`; the add-on refuses `read_factory_settings`.
- `look` is for the agent's own eyes. The user can't see `look` images in a T3 Code thread; show
  them the widget instead (below).

## Making or changing a model (for agents)

1. Read `concept-art/README.md`, the model's concept renders, the sprite frame
   (`bun scripts/rig-sheet.ts <sprite> --bare --scale 4`) and its rig notes in
   `src/rig/data/<id>.json`.
2. Build or change the model in Blender through the MCP server. Open the model's `.blend` from
   `blender/models/<id>/` when it exists, and save it back there.
3. Check it with `look` (or an orthographic render to a PNG for close-ups) until it holds up from
   every side and matches the sprite from the game view.
4. Export the GLBs into `blender/models/<id>/` (see Exporting below).
5. **Show it to the user, without being asked:** build the widget and render it inline in the
   thread (next section). Do this after every change the user should judge, not only the last one.
6. Update the Status table at the end of this file.

## Showing a model to the user

In a T3 Code thread, show the small widget inline:

```sh
bun run viewer:widget <model>     # e.g. warrior; writes .cache/viewer/<model>.html
```

Pass that file's path to T3's `html_preview`, then to `html_render` with the `contentHeight` the
preview returned. The widget is one small frame: the composed model with orbit controls, a toggle
per part, four views, wireframe and turntable. `<model>` is a folder under `blender/models/` (or any
folder under `blender/` that holds GLBs, such as `experiments/sheep-mcp`).

- The page is `src/viewer/widget.html`, a plain three.js page; `scripts/viewer-widget.ts` fills in
  the folder's GLBs. The camera and lights scale with the model.
- It is a snapshot: build and render it again after a GLB changes.
- The user approved this widget's size and look. Keep them when changing it, and show it unchanged.
- Don't show the user a PNG (`preview.png`, a `look` image), the full viewer in a preview tab, or a
  widget written from scratch; the user turned all of these down.

## The viewer

For the user's own longer review sessions there is a full page:

```sh
bun run viewer     # opens http://localhost:5173/viewer.html
```

The viewer lists every folder under `blender/` that holds a `.glb` and shows one folder as one model,
with its gear on its sockets, under the `Studio` lighting. Views, projection, turntable, wireframe,
ground grid and socket axes are in the bar; the panel hides and shows each file and mesh and lists
triangle counts, sockets and materials. The page reloads when a GLB is exported again and keeps the
camera. Its code is in `src/viewer/`; `catalog.ts` holds the file naming rule, which the widget
follows too:

- A file's part name is its file name without the folder's name: `warrior/warrior-sword.glb` is
  `sword`.
- The part named `body`, or the only file, is the base. Every other part is attached to the base's
  node `socket_<part name>`, or placed at the origin when the base has no such node.

The viewer and the widget are review only. The user reports problems in words; an agent changes the
model in Blender and exports it again.

## Conventions

- **Units and axes.** 1 unit = 1 original sprite pixel. The origin is the sprite origin, on the
  ground between the feet. In the GLB +X is the facing direction, +Y is up and +Z points at the game
  camera (the near side). In Blender that is +X facing, +Z up, −Y toward the camera.
- **The game view is fixed.** The game looks along −Z with an orthographic camera, and its hitboxes
  were tuned to the sprites. Seen from there the model must have the sprite's silhouette. Depth is the
  only free dimension; the concept turnarounds show what to do with it.
- **Built on the rig.** Proportions come from the reviewed rig poses in `src/rig/data/<id>.json`.
  Limbs pass through their joints.
- **Where the sprite and a concept render disagree, the sprite wins** for shape and proportions; the
  render wins for materials and surface. `concept-art/README.md` lists known differences.
- **Parts are named** after what they are (`head`, `nearArm`, `sword`), grouped the way they will move.
- **Gear is a separate model.** A weapon or shield is its own GLB, held by a `socket_<part>` empty on
  the body. A gear model's origin is its grip point.
- **Lighting is not the model's job.** Don't add lights or bake shading in.

## Status

| Model   | Files                     | Pose                             | Status          |
| ------- | ------------------------- | -------------------------------- | --------------- |
| Warrior | `blender/models/warrior/` | T-pose, from the character sheet | awaiting review |
| Bean    | `blender/models/bean/`    | T-pose, from the character sheet | awaiting review |

The warrior follows `concept-art/renders/06-charsheets/charsheet-warrior-skeleton.webp`: a body of
bones and a symmetric shield.

The bean follows `concept-art/renders/06-charsheets/charsheet-bean.webp`.

The stickman, octopus, sheep, crates, planks, power-ups and windmill are not modelled in
Blender yet. `blender/experiments/sheep-mcp/` is an early test of the MCP server, not a model.

### Warrior

`warrior.blend` is the source. `warrior-body.glb`, `warrior-sword.glb` and `warrior-shield.glb` are
exported from it. `preview.png` is an old render; show the widget instead.

- **Proportions** come from the rig's stand frame, the same limb lengths `concept-art/tools/tpose.ts`
  uses. The skull sits inside the sprite's 39 px head disc. The sword hand is the near (right) hand.
- **The body is one object per rigid bone**, each with its origin on its joint, in this tree:
  `pelvis` > `lowerSpine` > `chest` > `skull`, `nearUpperArm` > `nearForearm` > `nearHand`, and
  `pelvis` > `nearThigh` > `nearShin` > `nearFoot`, with the same `far…` parts on the other side.
  Rotate an object to pose what hangs from it. `chest` holds the upper spine, ribs, breastbone, collar
  bones and shoulder blades.
- **Shoulders and hips sit beside the spine in depth** (16.5 and 8 units), so from the game view they
  still fall on the rig's chest and pelvis joints. The arm and leg bones keep the rig's full lengths,
  so the T-pose is wider than the character sheet's: the sprite's arms are long. The skull also sits
  right on the shoulders as in the sprite; the sheet's visible neck is not there.
- **The hands are closed fists**, shaped around the grips, because the warrior holds its gear in every
  frame.
- **Sockets.** `socket_sword` is a child of `nearHand` and `socket_shield` of `farHand`, each on the
  hand's joint. A gear model added as a child of its socket, with no transform of its own, is held in
  the T-pose.
- **Gear.** On its own the sword stands blade up with its flat toward the camera, and the shield
  stands upright with its face toward the camera. The shield is left-right symmetric; its origin is
  the middle of the single upright handle on its back. From there the bottom point is 78 units down
  and the horns 37 up, as the rig's `farHand`, `shieldTip` and `shieldTop` have them.
- **In the .blend** the gear objects are children of the sockets. The meshes are plain (no modifiers).
  The `bone` material multiplies in the `Color` vertex colours: they darken the skull's sockets and
  nose and are white on the rest of the body.

### Bean

`bean.blend` is the source and `bean-body.glb` is exported from it. There is no gear, so it is the
only file.

- **The body's outline is the stand sprite's**, measured row by row (the same table as `BEAN_OUTLINE` in
  `concept-art/tools/tpose.ts`) and smoothed. Seen from the game view it stays within 2 px of the
  sprite's rows, 0.5 px on average. The cross-section is round, so the body is as wide from the front
  as from the side, and its outline holds whichever way the bean is turned.
- **The body is two halves that meet at the mouth**, a level cut at the rig's belly height (25.5 above
  the ground). `lowerBody` is the root and `upperBody` its child; both have their origin on the rig's
  `belly` joint, the middle of the cut. Turning `upperBody` about its Y axis in Blender opens the mouth,
  and turning `lowerBody` leans the whole bean. Each half is closed by a red hollow, and the tongue
  lies in the lower one. The two rims share their vertices and the shell's normals are set by hand,
  so the closed mouth shows no line.
- **Tree:** `lowerBody` > `nearThigh` > `nearShin` > `nearFoot`, and `lowerBody` > `upperBody` > `eyes`,
  `nearUpperArm` > `nearForearm` > `nearHand`, with the same `far…` parts on the other side. Near is the
  bean's right, toward the game camera. Every part has its origin on its joint.
- **Limbs** have the lengths of the rig's stand frame: 8.14 + 8.54 for the arm (the near arm's; the far
  arm is half hidden in the sprite) and 3.64 + 4.0 for the leg. The wires are 3 px thick (arms) and
  2.8 px (legs). The shoulders sit on the sides of the body 32 above the ground and the hips 8 out
  from the centre line.
- **The hands** are mittens held flat with the thumb up, as on the sheet. **The eyes** are two glossy
  beads; the sprite has none.
- **The bite pose** of the sheet is 18 degrees of forward lean about the ankles and 55 degrees of
  opening, from the rig's bite frame 5. The halves are rigid, so the sprite's stretch and squash in the
  bite are not in the model.

### Exporting

glTF binary, selection only, modifiers applied, +Y up, active vertex colour. Export the body with
every mesh of the `body` collection and its sockets selected; the parent tree is exported with them.
Export each gear object alone, with its parent cleared and its transform reset, then put it back.
Name the files `<id>-<part>.glb`. The bean has no modifiers and no gear: select every object of its
`body` collection and export once, with the vertex colours of the materials that use them.
