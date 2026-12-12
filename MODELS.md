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

### Rebuilding the four enemies

Seven inputs in `concept-art/materials/<id>/` are material exports from
`local-3D-model-experiment`. They came from Hunyuan3D 2.1 using the character sheets above.
The eighth, `sheep/fleece.glb`, is the earlier Sheep's fleece.
The Skeleton uses the 50k export (49,992 triangles including both pieces of gear). The Octopus
(9,996 including the tentacle), Sheep (9,992) and Bean (10,000) use the 10k exports. These
counts are before cutting joints, closing the cuts and adding mouth interiors.

Run the character's script in one Blender MCP `execute_blender_code` call. For example, to
rebuild the Sheep, run

```python
REPO = '<absolute path to the checkout>'
exec(open(REPO + '/blender/scripts/sheep.py').read())
```

The other scripts are `skeleton.py`, `octopus.py` and `bean.py` in the same folder. Keep the
checked-in `bean.blend` when rebuilding the Bean. It supplies the existing pivots, tongue and
ink sphere. The scripts save an editable `.blend` and export the parts into
`blender/models/<id>/`. Only these rigged GLBs go into the game. Each model uses the existing
reviewed poses in `src/rig/data/`. Run `bun test src/anim src/game/cast-meshopt.test.ts`
and check the relevant views with `bun run game:shot --all-frames` (see `RENDERING.md`).

### Skeleton

- The Blender script fits and caps each part before simplifying it. It keeps more detail
  in the skull, rib cage and hands, pins the socket rims and gear landmarks, and transfers
  smooth normals from the full mesh. The game uses 9,802 triangles in total, with 8,082
  for the body, 630 for the sword and 1,090 for the shield.
- `skeleton-body.glb` has 17 rigid parts. The script joins the split material boundaries,
  cuts along edges at the joints and rounds the exposed ends so the bones can turn and fly
  apart in the death animation. The skull keeps the dark `socket` material in its eye sockets
  and nose. The rest of the body uses `bone`.
- The spine runs from `pelvis` through `lowerSpine` to `chest`. The neck, skull and upper arms
  hang from the chest. Thighs hang from the pelvis. The solver fits these parts to the
  drawing, keeping the skull turned toward the camera.
- `skeleton-sword.glb` and `skeleton-shield.glb` keep their own `steel` and `grip` materials.
  The near hand carries `socket_sword`, the far hand `socket_shield`. Each gear file has its
  origin at the grip. The game adds the sliding metal reflections (`RENDERING.md`).

### Bean

- `bean-body.glb` contains both halves of the body, the glossy eye patches and the limbs.
  The script cuts the original shell at the belly hinge, adds recessed mouth surfaces and
  keeps the tongue on the lower half. The halves share the same lip edge at rest.
- `lowerBody` carries the thighs, shins and feet. Its child `upperBody` carries the eyes,
  arms and mittens. The limbs bend at capped joints. The solver turns the living Bean 24°
  toward the camera to separate the feet and show the bite. It keeps the original footfall
  and bite timing. The `rubber` material and the ink in the game's death effect share the
  same colour and roughness.
- The viewer uses copies of the hidden `inkSphere` for the death animation. In the game the
  ink renderer draws that effect and the Mud splash stays separate (`RENDERING.md`).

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

- `octopus-body.glb` contains `base`, `dome`, the two independently posed eyes under `eyes`
  and `socket_tentacle`. The script closes the holes left by separating the eyes, rounds the
  backs of the eyes and keeps the original eye fronts and their UVs. The solver takes a
  horizontal slice through the dome mesh at each eye's height to place it on the surface.
  Only visible eyes contribute to the direction of the pupils.
- A Blender modifier simplifies the sides of the dome to fit the 8,336-triangle budget.
  It leaves the crown and ground contact patch fixed. The exported dome uses 5,840
  triangles, the eyes 720 and the skinned tentacle 1,776.
- The dome and tentacle use glossy blue `jelly`. Both eyes use `eyeWhite` with the supplied
  two-colour pupil mask embedded in the body GLB. The animation baker and tests read the
  PNG with `scripts/glb-loader.ts`. The browser loads it directly from the GLB.
- `octopus-tentacle.glb` contains a single mesh skinned to six bones under `tentacleRig`.
  It stands 110 game pixels tall at rest. The solver fits each segment to the seven-point
  chain of the attack, moves its socket and clips at ground level. At bends, the skin follows
  the average direction of the adjacent segments to keep the tentacle round.

### Sheep

- `sheep-body.glb` carries the black head and legs. The script separates the four legs at
  the knees and rounds their ends. It cuts the head at the muzzle hinge and adds the
  mouth lining and tongue. The ears move with the head.
- `body` holds the leg chains, `neck` and `socket_fleece`. The neck carries `head` and its
  child `jaw`. Each leg has its own pivot inside the fleece, 3 to 6 game pixels from the
  shared point for that pair on the rig. The pose solver opens the mouth during the run and jump.
- `sheep-fleece.glb` combines the earlier Sheep's larger, rounded tufts and custom normals
  from `concept-art/materials/sheep/fleece.glb` with the wool material from `sheep.glb`.
  The script reduces the fleece to 5,530 triangles, leaving 4,470 for the head and legs.
  The closed fleece turns about the body joint and spins alone in `s_sheep_dead`.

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
  UVs rotated across the disc while keeping the wooden bar's 61° grain UVs separate. The build
  script downscales all three textures from the 512² shared masters to 256² and packs them into
  `powerup-wheel.blend` (`image_resized` in `lib.py`). 2,960 triangles.

### Textures

A model can carry image textures. They are embedded in the GLB, and the viewer and the widgets draw
them with no extra step. `blender/textures/shared/wood-grain.jpg` is a grey painted grain tinted
with vertex colours, used on the saw wheel's wooden bar (`powerup-wheel`).
`blender/textures/shared/stylized-metal.jpg` and its seamless derived normal map
`stylized-metal-normal.jpg` provide a hand-painted brushed and lightly hammered cool steel surface
tinted per material via `baseColorFactor` on the saw wheel (`powerup-wheel`).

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
  colours. `tex` and `normal_tex` also accept a `bpy.types.Image` directly, such as one returned by
  `image_resized(path, size, is_normal=False)` (which downscales a texture from `blender/textures/`
  and packs the resized copy into the `.blend` without changing the master file on disk).
  `alpha='CLIP'` cuts the mesh where a `.png` is transparent; `double_sided=True` for thin parts.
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
Name the files `<id>-<part>.glb`. The Bean and Stickman have no gear. Select every object of the
`body` collection and export once.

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

`bun run perf:models` shows both the source gzip size and the shipped gzip size after the
same meshopt transform. The model gzip budget applies to the source column. Inspect
`dist/assets/*.glb` after `bun run build` to check the individual files.
