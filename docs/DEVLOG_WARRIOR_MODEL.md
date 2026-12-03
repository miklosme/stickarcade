# Dev log: the warrior's character sheet and Blender model

How the warrior (the skeleton enemy, sprites `s_skeleton_*`) got a character sheet and a T-pose
model made in Blender, on 2 and 3 December 2026. It is written for agents who will do the same for
the stickman, the bean, the octopus, the sheep and the crates: it records what was tried, what
failed and why, so the next character starts from the route that worked.

Two limits on how far to trust it:

- **It is one run.** Every lesson here comes from making one character once.
- **The result is not approved.** The model is "awaiting review" in `MODELS.md`. The user has seen
  it and has not yet said it is right, so this is the route that produced a model, not a route the
  user has validated.

The conventions that came out of this work are in `MODELS.md` ("Blender models") and
`concept-art/README.md`. This log gives the reasons behind them and does not repeat them.

![The warrior's character sheet](../concept-art/renders/06-charsheets/charsheet-warrior.webp)

![The Blender model: with gear on top, the body alone below](../blender/models/warrior/preview.png)

## The route, for the next character

Each step lists what must be true before moving on.

1. **Make a character sheet.** One character alone in a neutral pose, on a plain backdrop: the body
   from the front, three-quarter, side and back, then the head and each piece of gear as separate
   objects. Done when every limb is straight in every view, the design matches the approved render
   in `concept-art/renders/03-objects/`, and every remaining difference from that render is listed
   in `concept-art/README.md`.
2. **Read every reference at full size and write the numbers down.** The sheet's panels one by one,
   the approved render, the turnaround, the sprite frame and the rig's stand pose. Done when each
   part has dimensions in sprite pixels and you know which reference each dimension came from.
3. **Model in Blender over MCP, the hardest part first.** Body and gear are separate models that
   meet at sockets. Done when each part has been looked at from at least four directions beside
   its panel of the sheet, and in a close-up render.
4. **Export and check the files.** Done when each GLB has been read back and its node names,
   socket transforms, materials and bounds are what you intended. Check the bounds against the
   ground too; this run did not, and the feet float (see "Known problems").
5. **Report the differences.** Done when the user has a list of every place the model differs from
   the sheet and every choice the sheet did not settle.

Which reference decides what, when they disagree:

| Question                          | Reference that decides                                   |
| --------------------------------- | -------------------------------------------------------- |
| Limb lengths, joint positions     | the rig's stand frame (`src/rig/data/<id>.json`)         |
| Size and outline of head and gear | the sprite frame                                         |
| Forms seen from other angles      | the character sheet                                      |
| Materials and surface             | the approved render                                      |
| A known error in the sheet        | the note in `concept-art/README.md`, which names the fix |

## 2 December: the character sheet

Thread: "Create Skeleton Enemy Character Sheet". About 18 minutes and 20 image generations.

### Why it was needed

The user's diagnosis was that the 3D models were poor because the references were concept art, not
character sheets. The turnarounds in `renders/05-sheets/` turn the game pose, so the gear and the
limbs hide each other. A character sheet shows a single character in a neutral pose from several
sides, so every part can be modelled from a view that shows it whole.

During the run the user added one requirement: the sheet must show the design of the existing
approved 3D render, not a new design.

### The pose problem

The first job gave Nano Banana (`google/gemini-nano-banana-2.1`) the approved render, the sprite
card and the turnaround, and asked in words for four T-pose views. The front view was right. The
side view had an S-shaped spine and the three-quarter view had bent knees: the hunch of the game
pose, copied from the references.

What did not fix it:

| Attempt                                                                         | Result                                             |
| ------------------------------------------------------------------------------- | -------------------------------------------------- |
| Stronger wording ("rigid as a mannequin", "perfectly straight vertical rod")    | same hunch                                         |
| A T-pose diagram added as a fourth reference image                              | same; the three game-pose references outweighed it |
| Only two references: the approved render and the diagram                        | same                                               |
| The same on `google/gemini-3-pro-image`                                         | same                                               |
| The diagram as the first image, with the instruction to edit it, on Nano Banana | same                                               |

What fixed it: the diagram as the image to edit, on `openai/gpt-image-2.6-sunburst`. GPT Image kept
every line of the diagram where it was. The lesson is that words do not hold a pose against
reference images that show another pose. A drawing of the pose does, on a model that follows
layout.

The diagram is drawn by `concept-art/tools/tpose.ts` from the limb lengths of the rig's stand
frame, so the sheet has the proportions of the sprite. It also draws an A-pose for the panel with
gear, where a T-pose would hide the shield behind the arm.

### The design problem, and the two-step job

GPT Image held the pose but simplified the design: the skull became a plain ball with a small block
of teeth, and the rods came out thinner than the sprite's. So each body panel takes two steps:

1. `-pose`: GPT Image turns the diagram into the 3D figure.
2. `-body`: Nano Banana edits that image and replaces only the skulls with the approved one, using
   a crop of the three skulls in the turnaround (`inputs/ref-warrior-skulls.png`).

A single GPT Image pass with the skull crop as a reference was also tried; its skull was still
rounder than the approved one, so the two-step version was kept. This is the case the "Image
models" rule in `AGENTS.md` describes: Google first, OpenAI only for the step Google cannot do.

### The other panels

All three are Nano Banana. Each needed corrections, and each correction that worked gave the model
a measurable fact in place of an adjective:

- **Skull.** The neck stub came out slanted (the hunch again) and the profile view showed both
  eyes. Fixed by stating that the stub is vertical in every view, that it leaves the skull a third
  of the way toward the back (from the rig: the chest sits behind the head's centre), and that the
  profile shows exactly one eye socket.
- **Gear.** A view of the sword from the pommel end read as a different weapon, so it was dropped.
  The sword and shield came out the same height; stating the ratio from the sprite (the sword is
  four fifths as long as the shield is tall) fixed it. The shield bowed from top to bottom;
  describing it as "a piece cut from the wall of a wide upright cylinder", with straight vertical
  edges in the side view, fixed it.
- **Body with gear.** The same two steps as the body, from the A-pose diagram. The shield came out
  at about 45% of the figure's height where the sprite has about 70%. Fixed by stating where it
  starts and ends: from the level of the neck to just above the ground.

Two errors were still there after the gear panel's third render: a soft ridge down the shield's face and a
symmetric sword tip. The agent stopped iterating and wrote them into `concept-art/README.md` as
known differences. That note is what later kept the ridge out of the 3D model.

### Layout

The renders carry no text, because labels leak into later renders that use them as references.
`concept-art/tools/charsheet.ts` lays the four panels out and adds the titles and view names with
ImageMagick.

### Tooling notes

- The image CLI is the npm package `ai-cli` (its binary is `ai`). It needs an AI Gateway key, as
  `AI_GATEWAY_API_KEY` or through `ai login`. The machine had neither, and the agent asked the
  user for a key instead of creating one with the logged-in Vercel CLI, because a new key can
  spend money on the user's account.
- OpenAI image models need `api: 'generateImage'` on the job; `gen.ts` gained that option here.
- `cwebp` was missing; ImageMagick wrote the WebP copies.

### What is specific to the warrior

`tpose.ts`, `charsheet.ts` and `jobs-charsheets.ts` are written for the warrior: the rig file, the
file names and the label positions are fixed in the code. The next character needs them
generalised or copied. A T-pose suits the three figures with arms and legs; what the neutral pose
of the octopus, the sheep and the crates should be was not discussed and is the user's call.

## 3 December, morning: Blender over MCP

Threads: "Test Blender MCP Sculpting" and "Test Headless Blender Sheep Sculpting".

- **Use the route the user names.** Asked whether Blender was reachable over MCP, the agent found
  it was not and built a sheep with a headless `bpy` script instead. The user rejected it: the
  point was to give agents an interactive tool, and a script answered a different question. It was
  reverted. The Blender models in this repo are made over the `blender` MCP server.
- **"Headless" is Blender's full interface on a virtual display.** The MCP add-on refuses to run
  under `blender -b`. The first launcher let the window appear on the user's real desktop; the
  launcher now points Blender at the virtual display only.
- **Sculpt brushes work over MCP**, as the sheep experiment in `blender/experiments/sheep-mcp/`
  showed. Three things got in the way: stroke points must be in the object's local space, or the
  stroke reports success and moves nothing; the `look` tool shows the un-sculpted mesh while the
  object is in sculpt mode; and many overlapping Inflate strokes crumple the surface, which fewer
  strokes and a voxel remesh fixed.

## 3 December, afternoon: the T-pose model

Thread: "Build Warrior T-Pose Model". About 17 minutes of modelling. The request was a static
T-pose model from the character sheet, made over Blender MCP, replacing the code model in
`src/models/creatures/warrior.ts`. While it ran the user added that the body and the weapons must
be separate models.

### Before opening Blender

The agent read the sheet, then each of its four panels as a full-size PNG, the approved render, the
turnaround, the sprite frame (`bun scripts/rig-sheet.ts s_skeleton_stand --bare --scale 4`) and the
rig JSON. It also read the old code model for the sword and shield dimensions someone had already
traced from the sprite, and the sheep GLB to confirm the unit (1 unit = 1 sprite pixel).

The numbers it built from:

| Part   | Value (sprite px)                                                  | From                                   |
| ------ | ------------------------------------------------------------------ | -------------------------------------- |
| Leg    | 31.8 + 32.07, feet 7 out from the centre line                      | rig stand frame                        |
| Spine  | 28.5 + 26.28                                                       | rig stand frame                        |
| Arm    | 41.05 + 25.22                                                      | rig stand frame                        |
| Head   | centre 15 above and 6.5 ahead of the chest                         | rig stand frame                        |
| Rods   | radius 2                                                           | sprite strokes                         |
| Skull  | about 36 deep, 37 wide, 39 tall                                    | sprite head disc, sheet for the ratios |
| Sword  | guard 9 above the grip, blade tip 87 above it, blade 10 to 24 wide | sprite                                 |
| Shield | 50 wide, 115 tall, grip 74 above the tip                           | sprite and sheet                       |

### Scene setup

- Start from an empty file with `bpy.ops.wm.read_homefile(use_empty=True)`. The add-on refuses
  `read_factory_settings`, because that would disable the add-on itself.
- Each `execute_blender_code` call runs in a fresh namespace. Helper functions and the parameter
  dictionaries were stored in `bpy.app.driver_namespace` and fetched at the top of each call.
- One collection per exported model (`body`, `sword`, `shield`) and a `work` collection for cutters
  and scratch objects, deleted before saving.
- Materials are Principled BSDF with a colour, roughness and metallic value, and no textures.
  Hex colours are converted from sRGB to linear before they go on the Base Color input.

### The skull

The skull was built first because it is the only organic form. It was not sculpted by hand. It is
built by a function, `build_skull(P)`, from a dictionary of parameters, and each change was a new
parameter value and a full rebuild:

1. Cranium and jaw block as superquadrics: a sphere whose vertices are remapped with an exponent,
   so one helper makes ellipsoids (exponent 2) and rounded boxes (exponent 3 to 4.5).
2. Union, voxel remesh at 0.3, then 60 to 70 Smooth iterations. The heavy smoothing is what turns
   two stacked primitives into one form with a soft pinch at the cheeks.
3. Union four tooth blocks, subtract two eye-socket ellipsoids and a three-sided prism for the nose.
4. Voxel remesh at 0.22 and 10 Smooth iterations, which rounds the new edges only slightly.

It took four rebuilds, each viewed from the front, three-quarter, side, back and below:

- The teeth hung below the jaw like fingers. The jaw block was extended down so the teeth form its
  bottom edge, and the teeth were made squarer.
- The eye sockets broke through the side outline in the front view. The face was flattened (a
  higher horizontal exponent, settled at 2.7 between "round" 2.15 and "boxy" 2.9) and the sockets
  moved inward.
- The nose cut did nothing. The cutter had been oriented with a reflection matrix, which inverts
  its normals, and an EXACT boolean with such a mesh fails without an error. A rotation fixed it.

Finishing:

- **Dark sockets are vertex colours**, not a second material. A colour attribute named `Color`
  fades from white to dark brown inside the cutter volumes, and the `bone` material multiplies it
  into its base colour. A second material would have put a hard line on the socket rim. The first
  version leaked a dark streak below one socket; narrowing the fade band fixed it.
- **Decimating to 9,000 triangles looked wrong in a close-up**: lumpy shading by the nose and
  ragged socket rims. The final skull has 14,000 triangles, with the vertex colours computed on the
  high-resolution mesh before decimating and its normals copied onto the decimated one with a Data
  Transfer modifier.
- Renders looked grey and flat until the scene's view transform was changed from AgX to Standard.

### The body

One mesh: a vertex per joint, an edge per bone, a Skin modifier and a Subdivision modifier at level 2. The modifiers stay live in the `.blend`, so the pose can be changed by moving joint vertices.

Subdivision shrinks the tubes. A skin radius of 2.0 measured 1.83 on the evaluated mesh, so the
skin radius was scaled by 2.0 / 1.83 and measured again. Measure the evaluated mesh; do not trust
the modifier's input values.

### The sword

Built directly with `bmesh` from three cross-sections of six vertices each (a flat diamond with a
raised ridge), plus a bevelled box for the guard, a cylinder for the grip and a sphere for the
pommel, joined into one mesh with three materials. A Bevel modifier limited by angle gives the
edges a highlight. Hard-surface parts need no remeshing: 1,480 triangles.

### The shield

The outline is 28 hand-placed control points, traced from the sprite and the sheet's gear panel,
joined by a Catmull-Rom spline that keeps four marked corners sharp.

- **First attempt, booleans:** a curved slab intersected with a prism of the outline, then a
  second boolean to sink the panel inside the rim. The result had jagged edges and no rim.
- **Second attempt, no booleans:** rings of vertices bridged with quads. The rim's inner edge comes
  from `bmesh.ops.inset_region` on the outline, which keeps the rim the same width around the
  horns and the notch; scaling the outline toward its centre would not. Each vertex gets its depth
  from one function of its position, which is what bends the plate. A Bevel modifier rounds the
  edges.

The rim was invisible in the first render because rim and panel shared one steel material. The
panel got its own, slightly darker material (`steelPanel`). The strap and grip on the back are
bands swept along arcs, on small riveted plates.

### Body and gear as separate models

- The body file holds two empties, `socket_sword` on the right hand and `socket_shield` on the
  left. The sockets carry the rotation that holds the gear in the T-pose.
- Each gear model is built in its own upright pose with its origin at the grip point, and is
  parented to its socket with no transform of its own.
- The sheet's T-pose panel has no gear, so the held pose was the agent's choice: sword pointing
  forward, shield in front of the left forearm facing forward. The shield's horns are on the side
  away from the body, as in the sheet's front view. These choices were reported to the user.

### Looking at the work

- The `look` tool with several directions in one call was the main check, for every part.
- `look` with rendered shading ignores a collection's `hide_viewport`. Use `hide_render`, or
  target the objects by name.
- `look` with a `distance` and a small target cut the scene into thin slices. Close-ups were made
  with a helper that points an orthographic scene camera at a spot, renders a PNG to the
  scratchpad and returns the path; ImageMagick joined several into one image to read.
- The close-ups found what the overview missed: the ragged decimated skull.
- The last check put the model's four views beside the sheet's T-pose panel.

### Export

The settings are in `MODELS.md`. Two habits from this run:

- Read an operator's enum values from its RNA before using them; do not guess the identifiers.
- Read each GLB back (the JSON chunk is enough) and print node names, translations, rotations,
  materials and bounds.

### Cleanup

The code model and its registry entry were deleted, and `MODELS.md` and the README were updated.
Running Prettier on the README also rewrote two lines the change had not touched; they were put
back. The build and the tests passed.

## Known problems with the result

- **The feet float.** The lowest point of the body mesh is 2.0 above the ground. The hip height
  assumes a rounded cap of radius 2 below each foot joint, and the Skin modifier ends the tube at
  the joint. The measurement was printed during the run and not acted on; it was found while
  writing this log and is not fixed. The hands end at their joints in the same way.
- **No check against the sprite.** The silhouette check of the models page does not exist for
  Blender models, and nothing in this run compared the model with the sprite's outline.
- **About 42,600 triangles**: shield 17,128, skull 14,000, body 9,952, sword 1,480. That is high
  for a mobile enemy and was not optimised. The shield's count comes from its three-segment bevel.
  Fixed on the evening of 3 December, by which time later work had changed the count (see "3
  December, evening: the triangle budget").
- **Differences from the sheet, on purpose:** the blade widens toward the tip as in the sprite (the
  sheet's is nearly parallel), and the shield face has no ridge (the note in
  `concept-art/README.md`).
- **Differences from the sheet, not on purpose:** the skull has no neck hole underneath, and in the
  side view it sits slightly further back over the neck than on the sheet.
- **No armature.** The model is a static mesh. The body is one connected mesh with a vertex ring at
  each joint so that it can be skinned later, and that has not been tried.

## 3 December, evening: the triangle budget

Thread: "Character Model Triangle Count". About 4 minutes of work, committed as `eaf07db`.

### Where the triangles were

By this point the model had been refined (`cb438dd`): the body was one object per rigid bone, and
the shield had already been reduced. Counted from the exported GLBs, the five modelled characters
were:

| Character | Triangles | Largest parts                                             |
| --------- | --------: | --------------------------------------------------------- |
| Warrior   |    48,002 | skull 14,000, chest 8,756, shield 5,280, hands 2,400 each |
| Sheep     |    10,316 | fleece 5,600                                              |
| Stickman  |     9,176 | head 2,440, face 2,112, 400 per limb segment              |
| Bean      |     9,132 | lower body 2,936, upper body 2,304                        |
| Octopus   |     8,336 | dome 4,256                                                |

The agent judged the other four to be inside a normal mobile budget (a hero 10k to 20k, an ordinary
enemy 3k to 10k), all the more because they are drawn small under an orthographic camera. The user
agreed that end-user optimisation has not started, and asked for the warrior only. The warrior had
more triangles than the other four together, and its skull alone more than any other character.

### What was done

Two rounds, each asked for by the user:

| Part        | Before | After | Ratio | Symmetric |
| ----------- | -----: | ----: | ----: | --------- |
| Skull       | 14,000 | 4,200 |   0.3 | yes       |
| Chest       |  8,756 | 3,502 |   0.4 | yes       |
| Each hand   |  2,400 |   960 |   0.4 | no        |
| Pelvis      |  2,198 |   878 |   0.4 | yes       |
| Lower spine |  2,168 |   864 |   0.4 | yes       |

The body went from 41,242 to 20,684 triangles and the warrior with gear from 48,002 to 27,444.
`warrior-body.glb` went from 890 KB to 479 KB. The sword and shield were not touched.

- **Collapse decimate, applied as a modifier.** On the parts that cross the centre line the
  modifier's symmetry was on, about the left-right axis (Y in Blender), so the skull and ribs stay
  mirror images. Each hand is a separate object on one side only, so symmetry does not apply; both
  were decimated at the same ratio and came out at the same count.
- **The skull's custom normals were removed.** The 3 December build had copied normals from the
  high-resolution skull onto the decimated one (see "The skull"). A decimate scrambles custom
  normals, so they were cleared and the skull uses plain smooth shading. The close-ups showed no
  difference.
- **Vertex colours survive a collapse decimate.** The dark eye sockets and nose came through
  without any extra step.

### How it was checked

- **Close-ups before and after.** Before each decimate the agent stored a helper in
  `bpy.app.driver_namespace` that points an orthographic camera at the named parts and renders
  front, three-quarter and side PNGs to the scratchpad. It rendered once before and once after, and
  joined each pair side by side with PIL to read them. These were the only check of appearance; the
  `look` tool framed the whole model and was too small to judge a decimate.
- **The GLB read back.** Node names, the skull's translation, the vertex attributes (`POSITION`,
  `NORMAL`, `COLOR_0`) and the per-part triangle counts were compared with the previous GLB, taken
  from git with `git show HEAD:…`.
- The model widget was shown in the thread after the first round, as `AGENTS.md` asks.

### Keeping the .blend clean

The close-up helper adds a camera and a light to the scene and changes the active camera, the
render engine and the resolution. The agent had not recorded the original values, so it did not
try to restore them. It wrote the decimated meshes to a scratch `.blend` with
`bpy.data.libraries.write`, reopened `warrior.blend` from disk, loaded the meshes back in, swapped
them onto their objects with the original materials, and saved. The `.blend1` backup that Blender
writes on save was deleted.

The body was exported by selecting every mesh and empty except `sword` and `shield`, with
`export_vertex_color='MATERIAL'`. Read an exporter's defaults from its RNA before relying on them:
in Blender 5.3 the vertex colour option is an enum, not a boolean.

### What to take from it

- **Decimate the finished high-resolution parts, then look.** Ratios of 0.3 to 0.4 on smooth,
  remeshed parts made no visible change at close range. Hard-surface parts built with few
  triangles, like the sword, have nothing to gain.
- **An open question about the skull.** On the afternoon of 3 December a 9,000-triangle skull
  looked lumpy in close-up, and 14,000 was kept. On the evening a 4,200-triangle skull looked the
  same as the 14,000 one. The two checks used different cameras and lights, and the cause of the
  difference was not looked into. Judge the triangle count from close-ups, not from this log.

## What carried the quality

These are the agent's own conclusions from the two days.

- **A drawn guide beats a described one.** For the image models it was the pose diagram. For the
  3D model it was the sheet's separate panels: the skull and the shield were each modelled from a
  panel that shows them alone, from five sides.
- **Numbers from the rig and the sprite, shapes from the sheet.** The sheet is an image-model
  render and its proportions drift between panels. Nothing was measured from it except ratios.
- **Parametric builds.** Every part is a function of named numbers and was rebuilt from scratch on
  each change, which made a correction a one-number edit.
- **Write down the reference's known errors.** The shield ridge was caught on 2 December, noted in
  the README, and so was not modelled on 3 December by a different session.
