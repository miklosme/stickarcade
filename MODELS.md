# Models: 3D models of the sprites

The next step of the concept art: each character and prop as a 3D model in the look of
`concept-art/`. **What that look is, is in `DESIGN.md`; read it first.** This file is how to build
it. The six rigged models registered in `src/anim/index.ts` (the five characters and the crate) and
the four rigid power-up Props registered in `src/game/cast-props.ts` are loaded by
`src/game/cast-load.ts` and drawn in the game by `src/game/cast.ts` (`GameRenderer`,
`RENDERING.md`). `ANIMATION.md` covers driving the rigged models with the rig (`RIGGING.md`).

**The stage is not modelled.** It is 2D, painted layers taken from the concept frame; see
`STAGE.md`. Don't model a piece of the stage.

**Every 3D model is made in Blender, through the Blender MCP server.** There was an earlier route
that wrote models as Three.js code in `src/models/`; it was removed on 2026-12-03, and its models
were rebuilt in Blender. Don't bring it back.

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

1. Read `DESIGN.md`, `concept-art/README.md`, the model's concept renders, the sprite frame
   (`bun scripts/rig-sheet.ts <sprite> --bare --scale 4`) and its rig notes in
   `src/rig/data/<id>.json`.
2. Build or change the model in Blender through the MCP server. Open the model's `.blend` from
   `blender/models/<id>/` when it exists, and save it back there.
3. Check it with `look` (or an orthographic render to a PNG for close-ups) until it holds up from
   every side and matches the sprite from the game view.
4. Export the GLBs into `blender/models/<id>/` (see Exporting below).
5. **Show it to the user, without being asked:** build the widget and show it inline in the
   thread (next section). Do this after every change the user should judge, not only the last one.
6. Add a new model to the table under "The models", and keep its section there up to date.

## Showing a model to the user

In a T3 Code thread, show the small widget inline:

```sh
bun run viewer:widget <model>     # e.g. skeleton; writes .cache/viewer/<model>.html
```

Pass that file's path to T3's `html_preview`, then to `html_render` with the `contentHeight` the
preview returned. The widget is one small frame: the composed model with orbit controls, a toggle
per part, four views, wireframe and turntable. `<model>` is a folder under `blender/models/` (or any
folder under `blender/` that holds GLBs, such as `experiments/sheep-mcp`).

- The page is `src/viewer/widget.html`, a plain three.js page; `scripts/viewer-widget.ts` fills in
  the folder's GLBs. The camera and lights scale with the model.
- It is a snapshot: build and show it again after a GLB changes.
- The user approved this widget's size and look. Keep them when changing it, and show it unchanged.
- Don't show the user a PNG (`preview.png`, a `look` image), the full viewer in a preview tab, or a
  widget written from scratch; the user turned all of these down.

## The viewer

For the user's own longer review sessions there is a full page:

```sh
bun run viewer     # opens https://stickarcade.localhost/viewer.html
```

The viewer lists every folder under `blender/` that holds a `.glb` and shows one folder as one model,
with its gear on its sockets, under the `Studio` lighting. Views, projection, turntable, wireframe,
ground grid and socket axes are in the bar; the panel hides and shows each file and mesh and lists
triangle counts, sockets and materials. A model with a pose solver also gets an Animation section
(`ANIMATION.md`). The page reloads when a GLB is exported again and keeps the
camera. Its code is in `src/viewer/`; `catalog.ts` holds the file naming rule, which the widget
follows too:

- A file's part name is its file name without the folder's name: `skeleton/skeleton-sword.glb` is
  `sword`.
- The part named `body`, or the only file, is the base. Every other part is attached to the base's
  node `socket_<part name>`, or placed at the origin when the base has no such node.

The viewer and the widget are review only. The user reports problems in words; an agent changes the
model in Blender and exports it again.

## Conventions

- **Scale and axes.** 1 game pixel = 1 GLB unit. The origin is the sprite origin, on the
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
- **Gear is a separate model.** A sword or shield is its own GLB, held by a `socket_<part>` empty on
  the body. A gear model's origin is its grip point.
- **Lighting is not the model's job.** Don't add lights or bake shading in.

## The models

| Model           | Files                            | Pose                                                 |
| --------------- | -------------------------------- | ---------------------------------------------------- |
| Skeleton        | `blender/models/skeleton/`       | T-pose, from the character sheet                     |
| Bean            | `blender/models/bean/`           | T-pose, from the character sheet                     |
| Stickman        | `blender/models/stickman/`       | T-pose, from the character sheet                     |
| Octopus         | `blender/models/octopus/`        | at rest, tentacle straight, from the character sheet |
| Sheep           | `blender/models/sheep/`          | standing square, from the character sheet            |
| Crate           | `blender/models/crate/`          | rigid, upright                                       |
| Power-up HP     | `blender/models/powerup-hp/`     | rigid, upright, front toward the camera              |
| Power-up Shield | `blender/models/powerup-shield/` | rigid, upright, front toward the camera              |
| Power-up Bonus  | `blender/models/powerup-bonus/`  | rigid, upright, front toward the camera              |
| Power-up Wheel  | `blender/models/powerup-wheel/`  | rigid, axle along depth, wooden bar at 61°           |

The Skeleton follows `concept-art/renders/06-charsheets/charsheet-warrior-skeleton.webp`: a body of
bones and a symmetric shield.

The bean follows `concept-art/renders/06-charsheets/charsheet-bean.webp`.

The stickman follows `concept-art/renders/06-charsheets/charsheet-stickman.webp`.

The octopus follows `concept-art/renders/06-charsheets/charsheet-octopus.webp`.

The sheep follows `concept-art/renders/06-charsheets/charsheet-sheep.webp`.

The crate follows its renders in `concept-art/renders/03-objects/` and `05-sheets/`
(`turnaround-crate`). The four power-ups follow `concept-art/renders/03-objects/powerup-*.webp`
(with the shield's "!" emblem fix from `concept-art/README.md`). The pick-up glow, planks,
mud and the swing trail are drawn as new-style 2D sprites (`ART.md`), and smoke by the particle
system in `src/game/smoke.ts` (`RENDERING.md`); none of them is a Blender model.
`blender/experiments/sheep-mcp/` is an early test of the MCP server, not a model.

### Skeleton

`skeleton.blend` is the source. `skeleton-body.glb`, `skeleton-sword.glb` and `skeleton-shield.glb` are
exported from it. `preview.png` is an old render; show the widget instead.

- **Proportions** come from the rig's idle frame, the same limb lengths `concept-art/tools/tpose.ts`
  uses. The skull sits inside the sprite's 39 px head disc. The sword hand is the near (right) hand.
- **The body is one object per rigid bone**, each with its origin on its joint, in this tree:
  `pelvis` > `lowerSpine` > `chest` > `neck`, `skull`, `nearUpperArm` > `nearForearm` > `nearHand`, and
  `pelvis` > `nearThigh` > `nearShin` > `nearFoot`, with the same `far…` parts on the other side.
  Rotate an object to pose what hangs from it. `chest` holds the upper spine, ribs, breastbone, collar
  bones and shoulder blades.
- **The neck** is a thin rod with four small vertebrae, kept subtle on purpose. Its origin is on the
  shoulder line and it runs 26 game pixels up its own +Y, into the skull. At rest it is hidden inside the
  skull and ribcage; the pose solver lowers the shoulders below the jaw and stands the neck between
  them and the skull (`ANIMATION.md`, `src/anim/skeleton.ts`).
- **Shoulders and hips sit beside the spine in depth** (16.5 and 8 game pixels), so from the game view they
  still fall on the rig's chest and pelvis joints. The arm and leg bones keep the rig's full lengths,
  so the T-pose is wider than the character sheet's: the sprite's arms are long. At rest the skull
  sits right on the shoulders as in the sprite; posed, only the short neck above shows, not the
  sheet's longer one.
- **The hands are closed fists**, shaped around the grips, because the Skeleton holds its gear in every
  frame.
- **Sockets.** `socket_sword` is a child of `nearHand` and `socket_shield` of `farHand`, each on the
  hand's joint. A gear model added as a child of its socket, with no transform of its own, is held in
  the T-pose.
- **Gear.** On its own the sword stands blade up with its flat toward the camera, and the shield
  stands upright with its face toward the camera. The shield is left-right symmetric; its origin is
  the middle of the single upright handle on its back. From there the bottom point is 78 game pixels down
  and the horns 37 up, as the rig's `farHand`, `shieldTip` and `shieldTop` have them.
- **In the .blend** the gear objects are children of the sockets. The meshes are plain (no modifiers).
  The `bone` material multiplies in the `Color` vertex colours: they darken the skull's sockets and
  nose and are white on the rest of the body. The sword and shield's metal materials (`steel` for the
  blade and shield bevelled rim, `steelPanel` for the recessed shield face, `steelDark` for the
  crossguard, pommel and shield back) use shiny, cartoony brushed/hammered cool steel derived from
  `blender/textures/shared/stylized-metal.jpg` and `stylized-metal-normal.jpg` and downscaled to
  256×256 JPEGs packed into `skeleton.blend` (reproducibly applied and re-exported by
  `blender/scripts/skeleton-metal.py`, leaving the 512×512 shared files untouched for
  `powerup-wheel`), while `grip` stays dark matte rubber.
- **Triangle budget.** Every part was reduced with collapse decimate (symmetric on parts that cross
  the centre line, and on the shield via half-mesh planar dissolve + collapse + X mirror to preserve
  bevels and smooth bowed panels; the sword blade stays untouched at 232): skull 2,250, chest 1,700,
  pelvis 380, lower spine 358, neck 180, each upper arm 228, each forearm 210, each thigh 256, each
  shin 256, each hand 320, each foot 320, sword 596 and shield 1,158. The body is 8,048 triangles
  and the whole Skeleton with gear 9,802 (24 draw calls across the 17 rigid bones and the gear's
  materials; 176 KB gzip across the three GLBs).

### Bean

`bean.blend` is the source and `bean-body.glb` is exported from it. There is no gear, so it is the
only file.

- **The body's outline is `s_bean_stand`'s**, measured row by row (the same table as `BEAN_OUTLINE` in
  `concept-art/tools/tpose.ts`) and smoothed. Seen from the game view it stays within 2 px of the
  sprite's rows, 0.5 px on average. The cross-section is round, so the body is as wide from the front
  as from the side, and its outline holds whichever way the bean is turned.
- **The body is two halves that meet at the mouth**, a level cut at the rig's belly height (25.5 above
  the ground). `lowerBody` is the root and `upperBody` its child; both have their origin on the rig's
  `belly` joint, the middle of the cut. Turning `upperBody` about its Y axis in Blender opens the mouth,
  and turning `lowerBody` leans the whole bean. Each half is closed by a red hollow, and the tongue
  lies in the lower one. The two rims share their vertices and the shell's normals are set by hand,
  so the closed mouth shows no line.
- **Tree:** `lowerBody` > `nearThigh` > `nearShin` > `nearFoot`, `inkSphere`, and `lowerBody` > `upperBody` > `eyes`,
  `nearUpperArm` > `nearForearm` > `nearHand`, with the same `far…` parts on the other side. Near is the
  bean's right, toward the game camera. Every part has its origin on its joint. `inkSphere` is a smooth
  unit sphere (352 triangles, glossy `ink` material) hidden inside the closed belly at rest and cloned
  for the procedural ink disintegration of `s_bean_die`; it is scaled away in every living animation.
- **Limbs** have the lengths of the rig's idle frame: 8.14 + 8.54 for the arm (the near arm's; the far
  arm is half hidden in the sprite) and 3.64 + 4.0 for the leg. The wires are 3 px thick (arms) and
  2.8 px (legs). The shoulders sit on the sides of the body 32 above the ground and the hips 8 out
  from the centre line.
- **The hands** are mittens held flat with the thumb up, as on the sheet. **The eyes** are two glossy
  beads; the sprite has none.
- **The bite pose** of the sheet is 18 degrees of forward lean about the ankles and 55 degrees of
  opening, from the rig's bite frame 5. The halves are rigid, so the sprite's stretch and squash in the
  bite are not in the model.

### Stickman

`stickman.blend` is the source and `stickman-body.glb` is exported from it. There is no gear, so it is
the only file.

- **Proportions** come from the rig's idle frame, the same numbers `concept-art/tools/tpose-stickman.ts`
  uses: 34.7 + 17.9 for the arm (the near arm's; the far arm is foreshortened in the sprite), 33.5 + 33.1
  for the leg, 30.5 + 30.5 for the spine and 22.8 from the chest to the centre of the head. The rods are
  4 game pixels thick, as the sprite's strokes.
- **Tree:** `pelvis` > `lowerSpine` > `chest` > `neck` > `head` > `face` > the eye parts, `chest` > `nearUpperArm` >
  `nearForearm`, and `pelvis` > `nearThigh` > `nearShin`, with the same `far…` parts on the other side.
  Near is his right, toward the game camera. Every part has its origin on its joint and no rotation, so
  a bone's rest direction is the direction to its child's origin. `chest` is the upper spine and
  `pelvis` holds only a small ball.
- **There are no shoulders and no hips.** Both arms leave the chest joint and both legs the pelvis
  joint, as in the sprite and the approved render. In the T-pose the legs stand 7 game pixels either side of
  the centre line at the ground, 6 degrees from the vertical.
- **There are no hands and no feet.** Each rod is a capsule and a limb ends in its round tip. The shin
  runs 1 game pixel past the foot joint, because the sprite's strokes reach the ground 3 px below the rig's
  foot joints. Where rods meet they share a ball of the rod's thickness; the fillets of the sheet's
  joints panel are not modelled.
- **The head** is a black shell 37.5 game pixels across (the sprite's ring is 39 px wide and 37 tall)
  with a round opening at the front and a rounded rim. From the front the ring is 4 game pixels wide,
  as the sprite's stroke. `face` is the pale ball inside it, 16 game pixels in radius, with the two
  eyes. `head` and `face` both have their origin on the rig's `head` joint, the centre of the ball,
  and `neck` ends inside the shell. So the head can stay level while the neck leans, and the face can
  turn inside the shell.
- **The face looks forward in the T-pose. The game shows it to the camera.** That turn is not in the
  rig. The pose check that matched `s_stickman_stand` kept `head` level, turned it 82 degrees about the
  vertical toward the camera, and turned `face` 8 degrees back.
- **The eyes** are a lid 9 game pixels long and 2 thick with half a pupil under it, 35 degrees either side
  of straight ahead and 2.5 game pixels below the centre, raised 0.8 game pixels from the ball.
- **Each eye is seven parts**, children of `face`, built by `blender/scripts/stickman-face.py`:
  `nearLid` and `nearPupil`, and the marks that stand in for the eye in some expressions,
  `nearCross`, `nearChevron`, `nearSpiral`, `nearBrow` and `nearDot` (the last two are
  the wide eye), with the same `far…` parts. Every part has its origin on the centre of the ball.
  Its local +X runs out through the middle of its eye, its local +Z (+Y in the GLB) is up along
  the ball and its local Y (Z in the GLB) lies along the ball sideways. So turning a part about
  its X tilts it, turning it about the other two slides it over the ball, and scaling those two
  resizes it where it is. The game moves the parts (`RENDERING.md`, "The stickman's face").
- **The marks have a scale of 0.001 in the file**, which leaves them as specks inside the ball,
  so the viewer and the previews show the rest face. Set a mark's scale to 1 to see it. A scale
  of 0 would lose the part's rotation in the GLB.
- **Materials:** `rubber`, `face` (the pale ball) and `eye`, a copy of `rubber` for the eye
  parts: with the shield the game whitens the body and leaves the eyes dark. The eye parts are
  6,824 triangles; only two to four of the fourteen are drawn at a time.
- **Checked against the sprite.** Posed to the rig's idle frame and seen from the game view, the
  outline is within 3 px of `s_stickman_stand`'s on 164 of its 170 rows, 1.2 px on average. The other
  rows are at the top and bottom of the head and at the tip of the near hand. The sprite's ring is not
  a true circle and its centre is 1 px below the rig's `head` joint, and the rig's spine and far leg
  run 1 to 1.5 px beside the strokes.
- **The punch draws the near arm across the face** (`s_stickman_punch` frames 6 and 7). With both in the
  sprite's plane the arm would be hidden inside the head. The pose solver moves the head away from the
  camera on those frames (`ANIMATION.md`).

### Octopus

`octopus.blend` is the source. `octopus-body.glb` and `octopus-tentacle.glb` are exported from it. The
octopus has no arms or legs, so its rest pose is not a T-pose: the dome at rest as in `s_oct_stand`,
and the tentacle standing straight.

- **The dome's outline is `s_oct_stand`'s**, measured row by row from the pixels, smoothed along the
  outline and lofted as round rings (`concept-art/tools/tpose-octopus.ts --dump` writes the numbers).
  It is 78 game pixels across at the ground, 85 tall and round seen from above. Seen from the game view it
  stays within about 1 px of the sprite's rows up to 78 above the ground and within 1.8 px on the crown, 0.4
  px on average. With the eyes it stays within 2.3 px of the sprite as drawn; the worst row is the top
  of the far eye, which the sprite draws 9 px across.
- **Tree:** `base` > `dome`, `eyes` > `nearEye`, `farEye`, and `base` > `socket_tentacle`. `base` is an
  empty on the rig's `base` joint, 2 game pixels behind the sprite origin. `dome` has its origin there too,
  on the ground, and its rings are evenly spaced along the outline, so it can be scaled for the rig's
  squash and stretch and sheared for its lean. The eyes are not children of `dome`, so they keep their
  shape when it is scaled.
- **The eyes turn about the dome's axis.** `eyes` is an empty on that axis, 42.25 above the ground, the
  height of the rig's eyes; its local +X is the way the face looks. The sprite puts the near eye on the
  face and the far eye on the front rim. Read as two eyes on a round dome, that is a face turned 27.7
  degrees from the game camera toward the facing, with an eye 51.5 degrees to each side, so `eyes` is
  turned 62.25 degrees from the facing toward the camera. Near is the octopus's right.
- **Each eye** is a white ball 10 game pixels across, as the sprite's ring, with its centre on the dome's
  surface, so half of it shows. Its origin is the ball's centre and its local +X points at the pupil, a
  round patch 2.6 game pixels across in the `pupil` material. Both pupils look the way the face does; turn
  an eye about its origin to change that.
- **The tentacle is a separate model** on `socket_tentacle`, which sits on the ground 62.5 game pixels ahead
  of the sprite origin, where the rig's `tentacleRoot` is when the tentacle stands straight
  (`s_oct_attack` frame 9). The root drifts between 52 and 71 game pixels in the attack, so the renderer
  moves the socket. The tentacle is in the plane of the body's axis.
- **The tentacle** stands straight up from its origin, where it leaves the ground. It is 110 game pixels
  long, the rig's longest chain, round, 17 game pixels thick at the ground and 12 at half height, with a
  soft point: the thickness of the sprite in frame 9. It is one mesh skinned to `tentacleRig`, six bones of
  18.33 game pixels named `tentacleRoot` and `tentacle1` to `tentacle5`, one for each bone of the rig's
  7-point chain; `tentacle5` ends at the tip. There is a ring on every joint and seven between, and each
  vertex follows the two bones nearest to it. The rig draws the tentacle shorter while it slides out of the
  ground (10 to 110 px); how to show that, sinking it or scaling the bones, is left to the renderer.
- **Materials:** `jelly` (the blue, glossy, with a clear coat), `eyeWhite` and `pupil`. No textures and
  no vertex colours. 8,336 triangles: dome 4,256, each eye 960, tentacle 2,160.
- **Pose check.** Posed to `s_oct_attack` frames 9, 12, 13 and 14 (the dome scaled and sheared, the
  eyes moved to the rig's eyes on its surface, the bones laid on the rig's chain and scaled to its
  drawn length), the model reads as the sprite frames. Two faults showed: the tentacle pinches where
  the chain turns sharply (frame 12), and its flat bottom shows where it leaves the ground at a low
  angle (frame 13).

### Sheep

`sheep.blend` is the source. `sheep-body.glb` (the head, the neck and the four legs) and
`sheep-fleece.glb` are exported from it. The fleece is a model of its own because the dead sheep
(`s_sheep_dead`, the sheepball) is the bare fleece. The sheep is a quadruped, so its rest pose is
not a T-pose: it stands square, as in `s_sheep_run` frame 1.

- **Coordinates.** Pixel (x, y) of `s_sheep_run` is x − 75 forward and 148 − y up. The sprite's hooves
  end 2 px above its origin row (y = 150); the other characters' feet reach theirs. The model stands
  on the ground, so the renderer decides whether to lift it those 2 game pixels.
- **The fleece's outline is the sprite's**: the outer edge of the drawing, black outline included (the
  same pixels in `s_sheep_dead` and in run frames 0 to 2). Seen from the game view it stays within
  1.25 px of the sprite on every row, 0.3 px on average. It is 60 game pixels long, 58 tall and 47 deep; the
  depth is four fifths of the height, as in the turnaround, because the sprite does not show it.
- **The fleece is built from balls**: one for each scallop of the outline (a circle fitted to the
  sprite between two creases; the table in `concept-art/tools/tpose-sheep.ts`), six more and a cap of
  three on each side, and a core. They are joined by a voxel remesh, smoothed, pulled along rays from
  the centre onto the sprite's outline, and decimated with the normals of the dense mesh. It is closed
  all round and its origin is the rig's `body` joint, so it turns about its centre as the sheepball.
- **Tree:** `body` > `socket_fleece`, `body` > `neck` > `head` > `jaw`, `nearEar`, `farEar`, and `body` >
  `nearBackUpperLeg` > `nearBackLowerLeg`, with the same for `farBack`, `nearFront` and `farFront`.
  `body` is an empty on the rig's `body` joint; turn it to tilt the whole sheep. Near is the sheep's
  right, toward the game camera. Every part has its origin on its joint and no rotation; turning a part
  about its Y axis in Blender moves it in the game plane. In the `.blend` the fleece is a child of
  `socket_fleece`.
- **Legs** are capsules 3.5 game pixels thick, at the sprite's strokes, 5.5 game pixels either side of the
  centre line; the near leg of a pair is the inner one. The bones have the rig's lengths in run frame 1:
  13.6 + 13.5 (near back), 13.3 + 13.5 (far back), 11.6 + 12.0 (near front) and 12.5 + 12.5 (far front).
  There is no hoof part: the lower leg ends in a round tip 1 game pixel past the rig's hoof joint, which is
  1 px above the end of the stroke.
- **Each leg hangs straight below its own pivot. The rig's does not.** The rig gives a pair of legs
  one pivot (`hips`, `shoulders`), 3 to 6 px beside the strokes, so on its standing frames the upper
  legs slant and each leg bends where it leaves the fleece. In the rest pose the upper legs are
  upright instead, and the two pivots of a pair are 7.7 game pixels apart. The far legs show from higher up
  than the near ones, beside the fleece's lower corners, as in the sprite.
- **The head** is a stack of level ellipses. Its front edge is the sprite's, row by row; its back is
  sunk in the fleece; it is 15.4 game pixels wide, three quarters of its height, as in the turnaround. Its
  origin is the rig's `neck` joint, where the head meets the fleece. `neck` is a rod from the rig's
  `shoulders` that stops 4 game pixels short of that joint, so it stays out of the mouth; the fleece and
  the head hide it.
- **The jaw.** The head is cut by the plane from the neck joint to the front of the muzzle, between the
  rig's `snout` and `jaw`. `head` is the part above it and `jaw`, its child, the part below; both have
  their origin on the neck joint, the hinge. Turning `jaw` about its Y axis opens the mouth. Each part
  is closed by a red hollow that is flat at the hinge, and the tongue lies in the jaw. The two rims
  share their positions and the normals of the uncut head, so the closed mouth shows no line.
- **The ears** are two teardrops 6 game pixels long, objects of their own so they can be left out. Seen from
  the game view the near ear lies inside the head's outline.
- **Materials:** `wool`, and the bean's `rubber`, `mouth` and `tongue`. No textures and no vertex
  colours. 10,316 triangles: fleece 5,600, head 1,358, jaw 1,294, each ear 168, the neck and each of
  the eight leg bones 192.
- **Checked against the sprite.** Seen from the game view, 58 of the 3,119 pixels of run frame 1
  differ. The worst row is 1.75 px off, where the far front leg stands beside the fleece one row
  higher than in the sprite.
- **Pose check.** Laid on run frames 1, 4, 7 and 9 and on both jump frames (the fleece turned, each
  bone turned and stretched to the rig's length, the head scaled by the rig's `frameMeta`), the model
  reads as the sprite frames. Two things showed. On the standing frames the legs bend at the fleece,
  as described above. And `s_sheep_jump` draws a head twice as large with a mouth open 70 degrees;
  turning `head` and `jaw` by the rig's `snout` and `jaw` points from their standing directions opens
  the mouth only 30 degrees, on a smaller head.

### Scripted models: the crate and the power-ups

The crate and the four power-ups are built by scripts, not by hand: `blender/scripts/<model>.py`
builds the model from scratch and `blender/scripts/export.py` saves the `.blend` and exports the
GLB (or `blender/scripts/build.py` runs both in one call). Change a model by changing its script
and running it again; the `.blend` is an output. Run them through the MCP server, the build and
the export in two calls (the exporter needs a context that `read_homefile` leaves empty):

```python
REPO = '<repo>'; exec(open(REPO + '/blender/scripts/crate.py').read())                     # call 1
REPO = '<repo>'; MODEL = 'crate'; exec(open(REPO + '/blender/scripts/export.py').read())   # call 2
```

`lib.py` holds the shared pieces (bevelled boards and prisms, clipping, materials, textures, preview
renders). A material takes its base colour from the `Color` vertex colours, so each board and beam
has its own shade.

- **Crate** (`blender/scripts/crate.py`). One rigid mesh, 86 game pixels on a side (the rig's corners), origin at its centre, so it sits
  43 above the ground at rest. Every face has the same deeply recessed design: a frame of 12
  non-overlapping 45°-mitered bevelled beams 11.4 wide (giving crisp physical V-groove miters and
  deep inner step-in walls), three deeply recessed upright boards (7.6 game pixels behind the outer
  frame face) over a dark inner core, and a layered X brace with the board from bottom left to top
  right in front (`crates.json`: the brace always runs bottomLeft → topRight). Face-area-weighted
  normals keep beam and board faces planar while rounded bevels catch crisp light. The rig's four
  corners drive it (`ANIMATION.md`). 6,564 triangles. The GLB carries no UVs or image texture; in the
  game, `src/game/cast-crate.ts` applies a procedural painted wood shader at load time with five
  deterministic surface variants (`honey`, `cedar`, `walnut`, `driftwood`, `birch`) chosen per Crate
  actor from its stable id (`RENDERING.md`).
- **Power-up HP** (`blender/scripts/powerup-hp.py`, `s_powerup_hp`). Chunky rounded first-aid tile,
  59.2 × 59.6 × 29.4 game pixels, origin at its centre. A 20 px-deep rounded dark charcoal outer
  bezel (`powerupBezel`), a pillowed warm-ivory inner cushion (`powerupIvory`), and a raised glossy
  bevelled red cross (`powerupRed`) on both front and back faces. 5,512 triangles. No textures or
  vertex colours.
- **Power-up Shield** (`blender/scripts/powerup-shield.py`, `s_powerup_shield`). Winged cool-steel
  heater shield, 88.0 × 46.6 × 16.7 game pixels, centred at `(0, -6)` relative to the sprite origin
  to match `s_powerup_shield`. A bowed, bevelled outer steel rim (`steel`), a convex inner plate
  with a soft vertical ridge (`steelPanel`), an embossed silver "!" bar and dot (`powerupSilver`) on
  the right half of the front face, and two sculpted multi-layered warm-ivory feathered wings
  (`powerupWing`) sweeping slightly back in depth. 8,108 triangles. No textures or vertex colours.
- **Power-up Bonus** (`blender/scripts/powerup-bonus.py`, `s_powerup_bonus`). Extruded, bevelled
  glossy red capital letter "B", 34.4 × 50.5 × 17.2 game pixels, matching the Original sprite's
  hand-drawn smaller upper bowl, wider lower bowl and two counter holes around its `(40, 40)`
  origin. Bright glossy red front/back faces and bevels (`powerupRed`) with deeper crimson extruded
  side and counter walls (`powerupRedSide`). 4,036 triangles. No textures or vertex colours.
- **Power-up Wheel** (`blender/scripts/powerup-wheel.py`, `s_powerup_wheel`). Circular saw blade,
  98.2 × 98.2 × 19.1 game pixels, origin at the hub centre. A thick cool-steel disc (`steelPanel`)
  bounded by a bevelled outer rim ring (`steel`), 24 chunky 3D faceted bevelled saw teeth (`steel`),
  a dark gunmetal hub collar (`steelDark`), a raised bevelled central hub cap (`steelPanel` +
  `steel`), and a chunky rounded wooden bar running through the hub at 61° (`powerupWood`, tinted
  with vertex colours and `blender/textures/shared/wood-grain.jpg`). The three metal materials
  (`steel`, `steelPanel`, `steelDark`) carry shiny, cartoony brushed/hammered cool steel textures
  (`blender/textures/shared/stylized-metal.jpg` and `stylized-metal-normal.jpg`) with box-projected
  UVs rotated across the disc while keeping the wooden bar's 61° grain UVs separate. 7,328 triangles.

### Textures

A model can carry image textures. They are embedded in the GLB, and the viewer and the widgets draw
them with no extra step. `blender/textures/shared/wood-grain.jpg` is a grey painted grain tinted
with vertex colours, used on the saw wheel's wooden bar (`powerup-wheel`).
`blender/textures/shared/stylized-metal.jpg` and its seamless derived normal map
`stylized-metal-normal.jpg` provide a hand-painted brushed and lightly hammered cool steel surface
tinted per material via `baseColorFactor`, used on the Skeleton's sword and shield and on the saw
wheel (`powerup-wheel`).

**Geometry or texture?** Decide it for each feature before building it:

- **Geometry (model or sculpt it)** for whatever changes the outline from the game view, catches the
  light or casts a shadow at game size: a board's bevel, a blade's edge, the lobes of a fleece.
- **Texture** for what is painted on a surface and has no depth worth lighting: wood grain, colour
  that drifts across one surface.
- **Vertex colours** stay the way to give each board or part its own shade. A texture multiplies
  them, so one grey texture serves every colour.
- Don't paint light and shadow into a texture (the renderer lights the model), and don't use a
  texture to fake a shape the camera would see in outline.

**Making a texture.** `bun run texture` (`scripts/texture.ts`, the options are at its head)
generates one with a Google image model through AI Gateway, or post-processes a picture given with
`--from`: it cuts it to size, makes it tile (`--seamless x|y|xy`) and turns a flat backdrop into
alpha (`--cutout`; ask the model for a plain magenta backdrop).

```sh
bun run texture blender/textures/<model>/<name>.jpg "<prompt>" [-i <reference picture>] --seamless xy --size 512
```

- **Only Google image models make textures.** There is no OpenAI fallback here (the user's decision,
  2026-12-04); the tool refuses other models.
- Textures live in `blender/textures/<model>/` (or `shared/`), each with the `.prompt.txt` the tool
  writes beside it. Opaque ones are `.jpg`, cut-outs `.png`. Keep them at 512 or 1024: a model's
  GLBs are inlined in its widget page.
- Ask for flat, even lighting, no shadows, no perspective, and the surface filling the frame. A
  crop of a concept render passed with `-i` carries the look. Read the result before using it.

**Using it in a build script** (`lib.py`):

- `material(name, vcol=True, tex='<model>/<name>.jpg')` multiplies the texture into the vertex
  colours. `alpha='CLIP'` cuts the mesh where a `.png` is transparent; `double_sided=True` for thin
  parts.
- The mesh needs UVs. `uv_boards(obj, size)` runs the grain down every loose board with a random
  offset each; `uv_planar(obj, size)` projects along the game camera's view, with no seams from
  there; `uv_box(obj, size)` wraps a solid from six sides; `uv_fit(obj)` stretches one picture over
  one part. `size` is the game pixels one copy of the texture covers.

### Building in one call

`blender/scripts/build.py` builds a scripted model, takes check pictures and exports it in one
`execute_blender_code` call. Use it whenever another agent may be using the same Blender: between
two calls another agent can replace the scene.

```python
REPO = '<repo>'
MODEL = 'crate'
SHOTS = {'/abs/path/front.png': dict(center=(0, 0, 0), direction=(0, -1, 0), scale=140)}
exec(open(REPO + '/blender/scripts/build.py').read())
```

`direction` points from the model to the camera, so `(0, -1, 0)` is the game's view; `scale` is the
picture's width in game pixels. `EXPORT = False` leaves the GLBs alone.

### Exporting

glTF binary, selection only, modifiers applied, +Y up, active vertex colour. Export the body with
every mesh of the `body` collection and its sockets selected; the parent tree is exported with them.
Export each gear object alone, with its parent cleared and its transform reset, then put it back.
Name the files `<id>-<part>.glb`. The bean has no modifiers and no gear: select every object of its
`body` collection and export once, with the vertex colours of the materials that use them. The
stickman is exported the same way and has no vertex colours.

The octopus's body is exported like the bean's. Its tentacle is exported with its armature, skins on,
and with the armature's parent cleared; in the `.blend` the armature is a child of `socket_tentacle`.

The sheep's body is exported like the bean's, with the `body` and `socket_fleece` empties selected
too. Its fleece is exported like a gear object.

### Compression for the game

The GLBs checked into `blender/models/` stay uncompressed, as Blender exports them: the viewer,
inline widgets, tests and `perf:models` read them directly. When the game loads models through
`src/game/cast-load.ts` (`?meshopt` imports), the Vite plugin in `vite-meshopt-glb.ts` (wired into
`vite.config.ts`, `scripts/game-shot.ts` and `scripts/perf-dev.ts`) compresses each GLB on the fly
with `EXT_meshopt_compression`, and `cast-load.ts` decodes them with three's `MeshoptDecoder`.

The plugin must never change anything the rigs or renderer address:

- **Every node's name, parent and local TRS** (the mesh nodes are the rig bones, plus `socket_*`,
  the stickman's eye marks at scale `0.001`, `crate`, `dome`, `tentacle` and `inkSphere`).
- **Positions stay exact `FLOAT32`** in object-space game pixels — never quantize `POSITION`
  (quantizing positions injects node transforms or wrapper nodes, breaks direct object-space reads
  in `cast-crate.ts`, `octopus.ts` and `cast.ts`, and flips near-coplanar bevel depth on the crate).
- **Material names, mesh/primitive order, skins (joints, inverse bind matrices) and embedded
  textures** stay intact. Never run scene-restructuring transforms (`flatten`, `join`, `instance`,
  cross-name material `dedup`, or node `prune`).

The only lossy step is quantization of what the eye does not resolve: normals and tangents to 8
bits, UVs to 12 bits (gltf-transform leaves UVs outside 0..1 alone), vertex colours and skin
weights to 8 bits. In `game:shot` views that shows as single levels of colour.

To check the compressed download sizes that ship, run `bun run build` and inspect the emitted
`dist/assets/*.glb` files (and their gzip/brotli sizes), or run `bun run perf:models` for the raw
source budgets.
