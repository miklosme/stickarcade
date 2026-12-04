# Models: 3D models of the sprites

The next step of the concept art: each game object as a 3D model in the look of `concept-art/`.
**What that look is, is in `DESIGN.md`; read it first.** This file is how to build it.
Nothing here is drawn by the game yet. `ANIMATION.md` covers driving the models with the rig
(`RIGGING.md`).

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
6. Update the Status table at the end of this file.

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

### The models in the game's stage

```sh
bun run stage:widget     # writes .cache/viewer/stage.html
```

Shows the barn, windmill and ground in the game's own empty stage, the frame of
`concept-art/renders/04-scenes/scene-environment`: the game's `drawWorld` and `drawGround` run on a
fresh `Game` into a batch that records each call, every sprite and `bg_` layer becomes a flat plane,
and the models take the place of `s_barn`, `s_windmill`, `s_windmill_wheel` and `bg_ground`. The
camera is the game's: orthographic, side-on, one game pixel per screen pixel. Buttons switch to the original
2D frame and to the concept render, turn the haze (a fog that pales the far models) on and off, and
stop the wheel. The greenery layers (`bg_thujas`, `bg_bigbushes`, `bg_trees`, `bg_smallbushes`) are
the cypresses, hedges, trees and bushes models, each at its layer's spot. **Concept plants** swaps
the trees, hedges and cypresses back to their concept renders
(`concept-art/renders/03-objects/{trees,hedges,cypresses}`), cut out of the studio backdrop and laid
on the layers' plants one by one, each scaled to its plant's height (`scripts/greenery-cutout.ts`).
The hedge render is one stretch of the band; mirrored copies fill the rest. The page is
`src/viewer/stage-widget.html`; show it with `html_preview` and `html_render` like the model widget. The
lighting and haze were tuned against the concept frame on 2026-12-04; they are still this page's, not the
game's renderer.

- **Light:** a warm sun from the upper right (3.4) over a flat cool fill (ambient 1.4, sky 0.5, room
  environment 0.25), about three to one, so a shadow side is a darker shade of the same colour and
  never black (`DESIGN.md`, "Light"). Build scripts choose their colours for this light.
- **Haze is set per layer**, not by depth (`HAZE_OF` in the page): the cypresses 0.4, the hedge 0.24,
  the windmill 0.1, everything nearer none, each a little stronger toward the ground. The concept
  keeps the windmill's colour between the pale cypresses and the pale hedge, which no depth fog does.
  A model's colours are chosen for its layer's haze; `--no-haze` shows them bare. A part can have
  its own amount (`HAZE_PART`): the two small trees are paler than the big ones.
- A material whose name starts with `outline` (the drawn edge of the bushes, the hedge and whatever
  else has one) casts and takes no shadows.

### Rendering the stage to a PNG

```sh
bun run stage:render [out.png] [--2d] [--concept-plants] [--no-haze] [--size WxH] [--q key=value ...]
```

Writes the composed stage, exactly as the stage widget draws it, to a PNG the size of the concept
frame `concept-art/renders/04-scenes/scene-environment.png` (1376 × 768). The default output is
`.cache/viewer/stage.png`. Use it to compare the 3D stage with the concept frame (Read
both images), or to check a change to a model or plant in its place in the stage.

- It builds the widget page (`scripts/stage-widget.ts`), opens it in headless Chrome in shot mode
  (`?shot=WxH`, at the end of `src/viewer/stage-widget.html`) and saves the still the page draws. The
  options set the widget's buttons: `--2d` is **Original 2D**, `--concept-plants` and `--no-haze` turn
  on **Concept plants** and turn off **Haze**. The wheel stands at the game's starting angle.
  `--q key=3.4 --q amb=1.4 --q hemi=0.5 --q env=0.25 --q sun=0.62,0.74,0.5` tries another lighting
  without changing the page (the sun, the flat fill, the sky fill, the room environment, the sun's
  direction).
- Several renders can run at once; each builds its own page.
- The frame is the game's 853 × 480 view stretched to 1376 × 768 (1.6 × 1.6 would be 1365 wide), the
  same stretch the widget uses to lay the concept render over the stage, so the two line up pixel for
  pixel. `--size` gives any other size, stretched the same way.
- It takes about 3 seconds. WebGL runs in software (SwiftShader), so the picture is the same on every
  machine. Like the widget, the page loads three.js from jsDelivr and needs the network.
- Chrome is `google-chrome` on the path, or the binary in `$CHROME`. If the still never comes, the
  script prints the page's console and fails after 180 s (`SHOT_TIMEOUT` in ms).

## The viewer

For the user's own longer review sessions there is a full page:

```sh
bun run viewer     # opens http://localhost:5173/viewer.html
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

## Status

| Model     | Files                       | Pose                                                   | Status          |
| --------- | --------------------------- | ------------------------------------------------------ | --------------- |
| Skeleton  | `blender/models/skeleton/`  | T-pose, from the character sheet                       | awaiting review |
| Bean      | `blender/models/bean/`      | T-pose, from the character sheet                       | awaiting review |
| Stickman  | `blender/models/stickman/`  | T-pose, from the character sheet                       | awaiting review |
| Octopus   | `blender/models/octopus/`   | at rest, tentacle straight, from the character sheet   | awaiting review |
| Sheep     | `blender/models/sheep/`     | standing square, from the character sheet              | awaiting review |
| Crate     | `blender/models/crate/`     | rigid, upright                                         | awaiting review |
| Barn      | `blender/models/barn/`      | rigid                                                  | awaiting review |
| Windmill  | `blender/models/windmill/`  | rigid; the wheel turns on `socket_wheel`               | awaiting review |
| Ground    | `blender/models/ground/`    | one seamless tile, 504 wide                            | awaiting review |
| Trees     | `blender/models/trees/`     | rigid; the five trees of `bg_trees`                    | awaiting review |
| Cypresses | `blender/models/cypresses/` | rigid; twelve cypresses, placed from the concept frame | awaiting review |
| Hedges    | `blender/models/hedges/`    | rigid; the hedge band of `bg_bigbushes`                | awaiting review |
| Bushes    | `blender/models/bushes/`    | rigid; the five near bushes of `bg_smallbushes`        | awaiting review |

The Skeleton follows `concept-art/renders/06-charsheets/charsheet-warrior-skeleton.webp`: a body of
bones and a symmetric shield.

The bean follows `concept-art/renders/06-charsheets/charsheet-bean.webp`.

The stickman follows `concept-art/renders/06-charsheets/charsheet-stickman.webp`.

The octopus follows `concept-art/renders/06-charsheets/charsheet-octopus.webp`.

The sheep follows `concept-art/renders/06-charsheets/charsheet-sheep.webp`.

The crate, barn, windmill and ground follow their renders in `concept-art/renders/03-objects/` and
`05-sheets/` (`turnaround-crate`, `ground-section`). The planks and power-ups are not modelled in
Blender yet. `blender/experiments/sheep-mcp/` is an early test of the MCP server, not a model.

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
  nose and are white on the rest of the body.
- **Triangle budget.** The skull, chest, hands, pelvis and lower spine were reduced with a collapse
  decimate (symmetric on the parts that cross the centre line), with no visible change at close range:
  skull 14,000 to 4,200, chest 8,756 to 3,502, each hand 2,400 to 960, pelvis 2,198 to 878 and lower
  spine 2,168 to 864. The body is 21,624 triangles with the neck (940) and the whole Skeleton with
  gear 28,384.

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
- **Tree:** `lowerBody` > `nearThigh` > `nearShin` > `nearFoot`, and `lowerBody` > `upperBody` > `eyes`,
  `nearUpperArm` > `nearForearm` > `nearHand`, with the same `far…` parts on the other side. Near is the
  bean's right, toward the game camera. Every part has its origin on its joint.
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
- **Tree:** `pelvis` > `lowerSpine` > `chest` > `neck` > `head` > `face`, `chest` > `nearUpperArm` >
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
  of straight ahead and 2.5 game pixels below the centre, raised 0.7 game pixels from the ball.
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

### Scripted models: crate, barn, windmill, ground

These four are built by scripts, not by hand: `blender/scripts/<model>.py` builds the model from
scratch and `blender/scripts/export.py` saves the `.blend` and exports the GLBs. Change a model by
changing its script and running it again; the `.blend` is an output. Run them through the MCP
server, the build and the export in two calls (the exporter needs a context that `read_homefile`
leaves empty):

```python
exec(open('<repo>/blender/scripts/barn.py').read())                     # call 1
MODEL = 'barn'; exec(open('<repo>/blender/scripts/export.py').read())   # call 2
```

`lib.py` holds the shared pieces (bevelled boards and prisms, clipping, materials, preview renders).
Their materials take their base colour from the `Color` vertex colours (each board, beam and tuft
has its own shade) and multiply a painted texture into it (see Textures below). The stage models
also carry drawn edges in `outline…` materials.

- **Crate.** One rigid mesh, 86 game pixels on a side (the rig's corners), origin at its centre, so it sits
  43 above the ground at rest. Every face has the same design: a frame of 12 rounded beams 11 wide,
  three upright boards and an X brace, with the board from bottom left to top right in front
  (`crates.json`: the brace always runs bottomLeft → topRight). The rig's four corners drive it.
  6,276 triangles.
- **Barn.** Origin is the sprite origin (151, 245) on the ground, centred in depth: x = px − 151,
  z = 245 − py. The sprite and the concept draw the barn in a three-quarter perspective view, which
  the game's orthographic camera cannot show. So the model is a real gabled barn (205 long, 128
  wide, eaves at 180) turned 43° about the vertical, with **the perspective baked into the
  geometry**: `warp_point` scales every vertex toward a virtual camera 1580 away, so the far end is
  really smaller and the ridge and eaves descend to the right. The base stays on the ground and the
  depth is kept, so the sun lights the long wall and the roof and leaves the gable end in shade.
  The walls are continuous bevelled slabs whose planks are paint (`barn/wall-planks.jpg`: uneven
  widths, bowed dark lines, brushwork), with a window cut through the gable. **The gable wall's
  own colour is graded** (darker toward the foot) so that in shade it stays an even red-brown and
  never goes black. Thick, gently bowed posts, beams and X brace (`barn/wood-planks.jpg`), cream on
  their lit faces and blue-grey on their shaded ones. Two roof slopes and a lean-to roof with
  painted panel lines (`barn/roof-paint.jpg`), a pale lower edge and a burgundy underside. A chunky
  bunch of hay in the window and a pile at the foot. Drawn edges: `outline_barn`, `outline_trim`,
  `outline_hay`. 7,453 triangles.
- **Windmill.** Origin is the tower sprite's origin (50, 246), on the ground, centred in depth. The
  tower is one bevelled eight-sided frustum, apothem 48 at the ground and 38.5 at 194, with a cap of
  the same kind, two ledges, an arched window and door (dark blue-grey) and a low crown; from the
  game view it is the sprite's outline. **Its planks are paint** (`windmill/tower-planks.jpg`), over
  a colour that runs from a crimson cap through a dusty body to a paler foot. `socket_wheel` sits on
  the axle at 170 above the ground (the game draws the wheel at `GROUND − 170`), 19 game pixels in front
  of the tower face. The wheel is its own GLB, origin on the hub, facing the camera. **It is the
  sprite mirrored**, because the game draws `s_windmill_wheel` with `xscale −1`: the spars stand at
  57.5° + k·90° and each sail is on the spar's clockwise side, as seen in the game. The renderer only
  turns it about its axle by `g.windmill`, without mirroring it again. Spars taper from 13 to 29 wide
  over 141, with chipped ends, a pale bevel edge all round (so it reads at every angle of the wheel)
  and `windmill/spar-wood.jpg`. The four sails are four different pieces of torn cloth, a gap away
  from their spars and tied to them with pairs of rope. Their tears and notches are geometry (they
  show against the sky). Their patches are flush faces in another colour, their stitches cut-out
  strips of `windmill/stitch-line.png` along the seams, and the cloth is `windmill/sail-cloth.jpg`.
  Soft drawn edges for a far layer: `outline_tower`, `outline_spar`, `outline_sail`. Tower 2,322
  triangles, wheel 5,220 (7,060 and 5,392 before the planks, patches and stitches became paint).
- **Ground.** One tile of `bg_ground`, 504 wide (four tiles make the 2016 px strip; the game draws it
  at x = −8). Origin is the tile's left end, on the ground line (`GROUND` = 380), on the front cut face:
  z = 380 − py, so the screen bottom is z = −100; the soil goes to −112. The cut face faces the camera
  and the top runs 200 back. No pools of water (`concept-art/README.md`). Everything repeats with
  the tile (wave functions, textures, the lobes cut at the ends), so tiles join without a seam.
  - **Grass blades:** three ribbons of fine bright blades on top, cut out of
    `ground/grass-blades.png` and tilted back a little to catch the sun. **The front ribbon is 5.2
    tall, so it never hides the cast's feet**; the two behind are 8.4 and 11.4.
  - **Grass lip:** three overlapping rows (24, 30 and 34 to the tile) of flat-fronted hanging
    lobes like leaves, 12 to 31 long, each lighter on top and darker below, with
    `ground/grass-lip.jpg` and an olive drawn edge (`outline_grass`). They hang over the cut face in
    real depth and cast their shadow on the soil; a darker band in the soil's colours under them
    deepens it.
  - **Soil:** two smooth bands divided by a wavy recessed crack with a lit lower edge, painted with
    `ground/soil-upper.jpg` (level brushwork, blotches, specks).
  - **Rocks:** seven large bevelled slabs with flat fronts, a bright top bevel and angled sides
    that leave crevices, plus two low ledges and one slab across the tile's seam, painted with
    `ground/rock-slab.jpg`.
  - Where the cast stands in depth (in front of or behind the cut face) is the renderer's
    choice. 9,696 triangles.

### Greenery: trees, cypresses, hedges, bushes

One model per stage layer, built by `blender/scripts/{trees,cypresses,hedges,bushes}.py` from
the layer's pixels (`concept-art/sprites/bg_*.png`) and exported with `export.py` like the scripted models.
The shared pieces are in `blender/scripts/plants.py`; its 2D half (masks, distances, packing) needs only
numpy and OpenImageIO, so it runs in Blender's bundled Python outside Blender too.

- **Layout.** Each model is one root empty named after it, at the layer's left edge on the ground
  line (`x = px`, `z = 380 − py`), with one child per plant (`tree1`…`tree5`, `cypress1`…`cypress8`,
  `hedge`, `bush1`…`bush5`), each with its origin at its foot. The renderer puts the root where the
  game draws the layer. Everything under the ground line is cut off; the ground strip covers it.
- **Foliage is a union of spheres packed in the plant's outline**: a sphere's centre is a pixel
  inside the outline and its radius that pixel's distance to the outline, so from the game view the
  plant never leaves the sprite's outline. The spheres are capped in size and copied in depth, so a
  crown is as deep as it is wide and its surface is big soft lobes; smaller bumps sit on top. The
  union is voxel-remeshed, smoothed, given a faint noise and decimated.
- **Colours** are vertex colours on one `foliage` material (and `bark` on the trees): each lobe has
  its own shade, blended softly into its neighbours, with a lighter top and a darker foot. No
  shading is baked in.
- **Trees.** Rebuilt on 2026-12-04 in the way of the bushes; they no longer use the sphere packing
  with noise described above. Each crown is a few large flattened lumps inside the layer's outline,
  with broad lobes along the top and a chain of small leaf scallops along the lower edge. Its tones
  are vertex colours in ragged steps (gold on top, ochre in the body, olive below and on the side
  away from the sun, a pale rim inside the sunny edge), under `trees/crown-paint.jpg` (brushwork,
  flecks, leaf marks). The trunk is a smooth tapering tube through the trunk's rows with a flare at
  the foot, the layer's branches plus a spray of thin twigs under the crown and three branches in
  depth, a knot hole where the layer draws one (trees 3 and 5), and `trees/bark-paint.jpg` on
  cylindrical UVs so the strokes stay upright. Drawn edges: `outline_crown` and `outline_bark`. The
  layer cuts tree 5 at its right edge; the model is whole, mirrored from the left half. In the
  stage the two small trees (`tree2`, `tree4`) get a light haze of their own. 21,308 triangles.
- **Cypresses (`bg_thujas`).** Since 2026-12-04 these do **not** follow the layer's pixels: the
  user had their size, number and place taken from the concept frame. Twelve tall tapered columns
  (`cypress1`…`cypress12`), eight where the concept frame shows them and four filling the rest of
  the 1000 px layer, up to 197 tall. Each is a lofted column with gently wavy sides and a rounded
  tip, shallow in depth so the light wraps softly, in a pale blue-green chosen for the layer's haze,
  with `cypresses/foliage-brush.jpg` for the brushwork. 1,152 triangles each, 13,824 in all.
- **Hedges and bushes** have the concept's cartoon edge since 2026-12-04, and the trees follow them. The
  outline is a chain of rounded leaf lobes around a flattened core (wide bushes are split into two or three
  clumps at their valleys), still within the layer's outline. **The dark rim is an outline shell**: a copy
  of the mesh pushed 2 game pixels out (1.25 on the hedge) with flipped normals and a single-sided, unlit
  `outline` material, so only its back faces show; the orthographic camera keeps the rim's width
  constant. The tone steps and the lighter rim on the sunny side are vertex colours; the bushes
  also take `bushes/foliage-paint.jpg`. Bushes 18,507 triangles, hedge 21,703, about half of each
  in the shell. The near bushes have no concept render; their look is the one in
  `scene-environment`.

### Textures

A model can carry image textures since 2026-12-04. They are embedded in the GLB, and the viewer, the
widgets and the stage draw them with no extra step. `blender/textures/shared/wood-grain.jpg` was the
first one, a grey painted grain to tint with a board's own colour; every stage model has its own
folder of them now.

**The drawn edge** of a stage model (`DESIGN.md`, "The line") is an outline shell:
`outline_shell(obj, width, ink_material('outline', '#5f650d'))` in `lib.py` copies the mesh, pushes
the copy `width` game pixels out, flips it and gives it a flat unlit colour, so only its back faces show
as a line of constant width. Call it last, on a smooth or bevelled mesh. A material whose name
starts with `outline` gets no shadows in the stage. Lines inside a surface (plank gaps, stitches)
are paint or real gaps, not shells.

**Geometry or texture?** Decide it for each feature before building it:

- **Geometry (model or sculpt it)** for whatever changes the outline from the game view, catches the
  sun or casts a shadow at game size: the shape of a roof, a board's bevel, the lobes of a crown, a
  rock's facets, a torn edge of cloth that shows against the sky.
- **Texture** for what is painted on a surface and has no depth worth lighting: wood grain, brush
  strokes, speckles and stains in soil, the weave and dirt of cloth, colour that drifts across one
  surface, a painted dark rim just inside a shape's edge.
- **Texture with alpha** (a cut-out) for an edge too ragged or too fine to model, on a thin part:
  frayed cloth, a fringe of leaves.
- **Vertex colours** stay the way to give each board, clump or lobe its own shade. A texture
  multiplies them, so one grey texture serves every colour.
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
  writes beside it. Opaque ones are `.jpg`, cut-outs `.png`. Keep them at 512 or 1024: every GLB of
  the stage is inlined in the widget page.
- Ask for flat, even lighting, no shadows, no perspective, and the surface filling the frame. A
  crop of a concept render passed with `-i` carries the look. Read the result before using it.

**Using it in a build script** (`lib.py`):

- `material(name, vcol=True, tex='<model>/<name>.jpg')` multiplies the texture into the vertex
  colours. `alpha='CLIP'` cuts the mesh where a `.png` is transparent; `double_sided=True` for thin
  cloth and leaves.
- The mesh needs UVs. `uv_boards(obj, size)` runs the grain down every loose board with a random
  offset each; `uv_planar(obj, size)` projects along the game camera's view, with no seams from
  there; `uv_box(obj, size)` is for soil, rock and foliage; `uv_fit(obj)` stretches one picture over
  one part. `size` is the game pixels one copy of the texture covers.

### Building in one call

`blender/scripts/build.py` builds a scripted model, takes check pictures and exports it in one
`execute_blender_code` call. Use it whenever another agent may be using the same Blender: between
two calls another agent can replace the scene.

```python
MODEL = 'barn'
SHOTS = {'/abs/path/front.png': dict(center=(0, 0, 110), direction=(0, -1, 0), scale=320)}
exec(open('<repo>/blender/scripts/build.py').read())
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
