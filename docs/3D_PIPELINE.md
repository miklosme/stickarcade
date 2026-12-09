# 3D pipeline, second plan

How the game's 3D models are made from 2026-11-29 on. This replaces the first plan of the same day
(in git history), after the research in `reports/` and `research_notes/` and a check of the sources
the first plan relied on.

**Status: planned, not yet run.** No Blender script, GLB file or GLB loading code exists in the repo.
Lines marked _verified_ were tested on this machine on 2026-11-29. Lines marked _proposed_ are
defaults the trial should confirm or replace. The trial is the warrior.

## Summary

- Solid parts are built by an agent as headless Blender Python scripts and exported as GLB. Limbs and
  other long bendy shapes stay as tubes swept through the rig joints in Three.js code. No skinned
  meshes.
- The shading (materials, lights, ambient occlusion, outline) is settled once for the whole cast,
  before any model is detailed. It was about half of what separated the rejected models from the
  concept art.
- Every model has a written brief that the user approves before modelling starts.
- The user sees a blockout before any detail is added.
- Three.js is the only place a model is judged. Blender builds and bakes; it never produces the
  picture that decides anything.
- Scripts measure. A fresh reviewer agent that never saw the build judges. The user decides.
- Automated correction stops after three rounds per stage and goes to the user with what is still
  open.

## Why the first plan was replaced

The first four models (`src/models/creatures/`) were written by hand in Three.js against a per-pixel
silhouette score of the sprite. The user rejected them on 2026-11-29. The first plan named two
causes, a wrong target and a weak tool, and answered with Blender. A closer look gives five causes:

| Cause                               | Evidence                                                                                                                                                                                                                                      | Answer in this plan                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| The target was the sprite's outline | The shield was traced from the sprite and projected onto a turned plate; the skull was sheared 10%. Silhouette overlap is blind inside the outline: one skill author found a model with its face deleted scored the same 0.8803.              | Rules for a model                                           |
| The builder judged its own work     | The models were called good from the game-view tiles and the skew was missed. With recent models, visual self-critique against a reference made image-to-3D results worse in four of five cases; agents "reliably skew positive" on own work. | Fresh reviewer, the user early                              |
| The reference was not measurable    | The turnarounds are three perspective views of a leaning pose and disagree with each other (the warrior's sword guard and shield notch change between views).                                                                                 | The brief; sizes from the sprite only                       |
| The shading was never designed      | The octopus model's form is close to its concept. What differs is colour depth, the translucent rim, the rounded base and the contact shadow.                                                                                                 | The look, settled first                                     |
| The tool                            | Unproven. Both named defects come from the first cause, not from Three.js. No source compares the same agent in Blender and in Three.js code.                                                                                                 | Blender for solid parts, with an optional test in the trial |

### What the evidence says about Blender

The research report concludes that code-first modelling is the best-supported route for this
project. Its reason is that silhouettes "can be tuned by number to the sprite", which is the practice
that produced the rejected shield, so this plan does not follow that conclusion. The sources the
first plan cited do not settle it either:

| Source                                                             | What it shows                                                                                                                                                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Claude Fable 5.2 in Blender (aiformortals)                         | Three architectural flythroughs from plans, photos and map data. About 8 hours and $250 to $546 at API prices each, eight critic rounds, final renders on rented GPUs. No game characters. |
| GPT-6 Astra in Blender (Neural4D, a generator vendor)              | "Strong on geometric, architectural, and CAD-style tasks"; "weaker results on organic forms". No characters built by the agent.                                                            |
| `blender-kiln`, `blender-game-skills`, `claude-3d-character-skill` | Agents scripting Blender for game props and simple stylized characters, with measured review loops. Not in the research notes; found on 2026-11-29. The closest published practice.        |
| `blender-LPM-skill`, gridline issue #19, Kossarev's fish           | Budgeted low-poly props and simple rigged creatures from headless scripts.                                                                                                                 |

Blender stays for solid parts for three reasons. It has tools Three.js code lacks: bevel,
subdivision, boolean, voxel remesh and an ambient occlusion bake. The sheep's fleece needs the remesh
whatever happens to the rest. One way of building solid parts is simpler than two. The trial can test
the choice directly (see The trial).

Limits that apply to everything below:

- No published result shows an agent reaching a top-earning mobile-game look. The verified level is
  budgeted low-poly props and simple creatures.
- Agents are strong on hard-surface and geometric forms and weak on organic ones. The author of
  `blender-kiln` reports two cats that "passed every check and were unacceptable to look at".
- Most claims that a skill or tool helps are the tool author's own. Community sentiment from Reddit,
  Hacker News and video was not reachable during the research.

## The pipeline

| Stage          | What happens                                                                                              | Output                   | Who decides        |
| -------------- | --------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------ |
| 0. Look        | Match `concept-art/renders/05-sheets/material-board.webp` in Three.js on plain shapes. Once for the cast. | Shared stage and palette | The user           |
| 1. Brief       | One page per model: parts, how each is built, proportions as numbers, what is symmetric, open conflicts.  | `blender/<id>/brief.md`  | The user, in words |
| 2. Blockout    | The Blender script builds the big forms only and exports a GLB. Limbs are added in Three.js.              | GLB, review sheet        | The user, briefly  |
| 3. Detail      | Bevels, sockets, rims, smoothing. Ambient occlusion baked into vertex colours.                            | GLB                      | —                  |
| 4. Gates       | Scripts check the GLB and the Three.js render. Pass or fail.                                              | Numbers as JSON          | Scripts            |
| 5. Reviewer    | A fresh subagent compares the Three.js sheet with the concept. At most three rounds per stage.            | List of defects          | Reviewer agent     |
| 6. User review | The preview page (`bun run models`). Problems are reported in words.                                      | Accepted, or a list      | The user           |
| 7. In the game | Parts follow the rig joints frame by frame. A later phase; it starts when the skeletons are approved too. | `src/game/render.ts`     | The user           |

Stages 3 to 5 repeat. A stage that fails its gates does not reach the reviewer, and a model that
still has blocking defects after three reviewer rounds goes to the user with the list.

The script is the source of truth for a solid part. It is committed with the GLB it produces.

## What is built where

| Kind of part                | Built in                             | Reason                                                                             |
| --------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------- |
| Solid, rigid forms          | Blender script, exported as GLB      | They need bevel, subdivision, boolean, mirror and remesh                           |
| Limbs, the octopus tentacle | Three.js code, from the rig joints   | The drawn limbs change length between frames; a swept tube hits the joints exactly |
| Bodies that squash or lean  | The rigid GLB, transformed per frame | The rig gives enough points for a scale and lean; no skin weights are needed       |
| Smoke, the mud splat        | Three.js code, as effects            | They are not objects                                                               |

The first plan left deforming bodies undecided. The rig data settles it without skinning, the area
the research rates weakest for agents ("Rigid parts parented to bones avoid weight painting"):

| Character | Solid parts (GLB)                                 | In code                                 | Notes from the rig                                                                                                                                 |
| --------- | ------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stickman  | Head                                              | Torso and limb tubes, hands, feet       |                                                                                                                                                    |
| Warrior   | Skull, sword, shield                              | Torso and limb tubes                    | The death uses loose debris pieces: the same parts with per-frame transforms                                                                       |
| Octopus   | Dome, two eyes                                    | Tentacle tube through 7 joints (attack) | The dome is five points (base, mid, crown, back, front), so a per-frame scale and lean covers it. In `s_oct_create` the body is sunk, not squashed |
| Bean      | Upper and lower body halves, meeting at the mouth | Limb tubes                              | The body is "the same rigid 37 x 23 px drawing in every frame" of the run. The jaw hinges at `hinge`. The death is the two halves flying apart     |
| Sheep     | Fleece, head, jaw                                 | Leg tubes with knees                    | The fleece only tilts. The dead sheep is a spinning fleece ball                                                                                    |
| Crates    | One crate, planks                                 | —                                       | One rigid crate on four corners and the brace                                                                                                      |
| Props     | Power-ups, windmill body and blades               | —                                       | The blades rotate as one part                                                                                                                      |

A squash or lean applied per frame is animation, as in the sprites. It is not the same as building a
skewed object: the part at rest stays symmetric. The user objected to skew, so the octopus's lean is
put to the user at the first octopus review. A volume-preserving squash scales the other two axes by
`1/√s`.

## Rules for a model

- **Model the real object.** Build what the concept shows, symmetric where the object is symmetric.
  Then place and turn it to approximate the sprite.
- **Never build the sprite's outline into the geometry.** No tracing sprite pixels into a mesh, no
  shearing a part to hit sprite pixels.
- **The sprite decides position, size, facing and pose, by measurement. The concept decides form,
  proportions inside a part, materials and surface, by eye.**
- **Concept renders are never measured.** They are perspective images from an image model, and the
  views of one turnaround disagree. Image models "keep labels but not scale".
- **A silhouette difference of a few pixels is accepted.** Hitboxes and masks are rectangles in
  `src/game/engine.ts` and do not depend on the model.
- **Symmetric parts are built with a mirror**, so they cannot come out lopsided.
- **Silhouette before surface.** Nothing gets detail until its big forms are accepted.
- **A model is not finished until it has been looked at from every side**, in Three.js, next to the
  concept, in colour and in clay.
- **Models never set lights, tone mapping or outline.** These belong to the shared stage, so the cast
  stays consistent and an agent cannot "fix" a model by relighting it.

Unchanged: 1 unit is 1 original sprite pixel, the origin is the sprite origin (the ground contact
point), +X is the facing direction, +Y is up and +Z points at the game camera. Parts are named after
what they are.

## Stage 0: the look

The concept look is soft warm light, deep saturated colour, broad glossy highlights, a rim that
separates black shapes from the sky, and soft contact shadows. `Studio` in `src/models/scene.tsx`
already has a warm key, a sky fill, a rim light, a generated environment and `NeutralToneMapping`.
What it lacks, judged from the rejected sheets against the renders:

| Gap                                                                                           | Where to look                                                      |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Colours are not taken from the concept (steel is cold, the octopus pale, the bean blue-black) | Sample shadow, midtone and highlight per material from the renders |
| No ambient occlusion, so forms look flat where parts meet                                     | Vertex-colour AO baked in Blender                                  |
| Nothing grounds an actor in the game view                                                     | A blob shadow: a plane with a radial gradient                      |
| The octopus has no translucent rim or rounded base                                            | Transmission or a rim term on `MeshPhysicalMaterial`               |
| Stick limbs are a few pixels wide at game size                                                | An outline or rim pass, as the concept-art review suggested        |

How to do it:

1. Build a board in the preview page: one sphere and one bevelled block per palette material, plus a
   limb tube, under `Studio`, laid out like `material-board.webp`.
2. Measure, don't describe. The most transferable example in the research matched reference renders
   by measuring the reference's light curve and baking it into a 256-step ramp, instead of asking for
   "the look of the picture". Here: sample the colours per material region from the concept renders
   and set base colour, roughness and ramp from them.
3. Change one thing at a time, with camera, framing, exposure and pixel ratio fixed, so camera or
   light error is never mistaken for a material error.
4. The user approves the board. After that the stage and the palette are frozen for modelling. A
   model that seems to need a different light is a look question for the user, not a model fix.

Techniques and values the research found, as starting points:

- **Output pipeline first.** Most flat or dark results come from defaults, not from missing effects.
  The game canvas (`src/App.tsx`) uses `NoToneMapping` today because it draws sprites; the 3D layer
  must use the tone mapping of `Studio`, or the models will not look as reviewed.
- **Light rig.** A hemisphere fill with one directional key at about 2 to 3, or key, fill and rim. One
  write-up found `environmentIntensity` 0.85 "looks evenly grey and CG" and uses 0.4 to 0.5 against a
  key of about 4. `Studio` uses 0.7 against a key of 2.4, so try a lower fill.
- **One sun.** The key light, the bright side of the environment and any drawn sky must agree.
  "Mismatched suns read as 'fake' instantly."
- **Shadow colour.** Give ramps a deliberate shadow colour, not grey.
- **Banded shading, if wanted.** `MeshToonMaterial` with a gradient map filtered `NearestFilter`; the
  map is non-colour data. Two steps read "stark", five "softer".
- **Outline.** An inverted hull costs one extra draw per object. Push it in screen pixels, not model
  units, and give it smooth normals so it stays closed at hard corners. Under an orthographic camera
  its width is constant.
- **Rim.** A view-angle (Fresnel) rim behaves differently under an orthographic camera, because the
  view direction is the same across the object. Prefer the rim light or a normal-based term. This is
  general rendering knowledge, not from a source.
- **Post-processing last, and optional on phones.** One project kept AO and bloom "lazy-loaded and
  desktop-only". A test for any effect: "every effect must be visible with post-processing off, or
  the effect is the post". An effect chain must end with `OutputPass`. A custom `ShaderMaterial` must
  include `tonemapping_fragment` and `colorspace_fragment`.

No source ranks these by measured gain, and none names a recipe for a premium mobile look.

## Stage 1: the brief

The brief is to a model what the skeleton is to an animation: a small thing the user validates before
the expensive work. The research's largest measured gains came from structured intermediate data and
numbers, not from more review rounds. `blender-game-skills` and `claude-3d-character-skill` both
start with one.

`blender/<id>/brief.md` holds:

- **References**: the sprite frame, the rig joints used, the concept renders.
- **Identity features**, five to ten: what makes it read as this object (the skull's large sockets
  and short jaw; the shield's raised rim and notch). Each says whether it must read at game size.
- **Part tree.** For each part: name, the rig joint its origin sits on, rigid or tube or transformed
  per frame, symmetric or not, how it is built (for example "lathe profile, boolean sockets,
  subdivision 2"), palette material, triangle budget.
- **Proportions**, 8 to 15 numbers. Sizes and positions in sprite pixels, read from the sprite.
  Ratios inside a part (rim width to shield width), estimated from the concept and marked as
  estimates.
- **Depth.** The z extent of each part and the depth of each joint. The rig holds x and y only; depth,
  twist and which limb passes in front are new information that no source knows how to derive, so
  they are the user's decisions.
- **Conflicts** between sprite and concept, each with a proposed resolution. Example: the bean's limbs
  are thick in the sprite and thin in the object render.
- **Inferred**: everything no reference shows, such as far sides.

Before the user sees it, a reviewer agent checks the brief against the references in at most ten
lines. For a complex part (the skull, the sheep's head), `concept-art/tools/gen.ts` can render a flat
front and side view of the part alone for the user to approve first.

## Stages 2 and 3: building in Blender

### Running Blender

Blender 5.2.3 LTS is at `/opt/homebrew/bin/blender`. It runs headless, with no connector or add-on:

```sh
blender -b --factory-startup -Y --python-exit-code 1 -P blender/<id>/build.py
```

`--factory-startup` ignores the user's startup file, `-Y` keeps auto-run scripts off, and
`--python-exit-code 1` makes a Python error fail the command so the agent sees it. Without it a
failed export still exits 0.

_Verified:_ a probe that builds a mesh, applies bevel and subdivision, bakes AO and exports a GLB
runs in 2.3 seconds. Feedback on execution errors is the largest and most reliable gain the research
measured (executability 0.69 to 0.97 with two retries), and here it is free.

A live MCP session is not used. Headless is "short-lived, passes through Claude Code's Bash
permission gate, and the script stays readable in the repo"; the MCP servers run unsandboxed Python
over an unauthenticated socket.

### Axes and units

_Verified_ through the glTF exporter and Three's `GLTFLoader`:

| Blender | Model space in the repo    |
| ------- | -------------------------- |
| +X      | +X, the facing direction   |
| +Z      | +Y, up                     |
| −Y      | +Z, toward the game camera |

So Blender's front view is the game view. A Blender point `(x, y, z)` arrives as `(x, z, −y)`. One
Blender unit is one sprite pixel and the Blender origin is the sprite origin. An object's location
becomes its node's position, so placing an object's origin on its rig joint gives the part its pivot.

Blender's defaults assume metres. A 130-unit warrior is 130 m to Blender, so set distances
explicitly: bevel widths, merge distance, voxel size and the AO distance.

### Script structure _(proposed)_

- `blender/lib/`: shared helpers. Scene reset, palette materials by the names in `kit.ts`, mirror and
  bevel helpers, the AO bake, the export, and measuring on world-space vertices.
- `blender/<id>/build.py`: one script per model, one function per part. It starts from an empty scene
  on every run and writes `public/models/<id>.glb`, with a `--blockout` flag for stage 2.
- Every shape decision is a number in the script, so a review note such as "rim 20% narrower" is a
  one-line change.
- Prefer `bpy.data` and `bmesh` over `bpy.ops`, which depend on context.

### Techniques by kind of form

| Form                                                  | Technique                                                                                                                                                   |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hard surface: sword, shield, crate, planks, power-ups | Primitives or an extruded profile, mirror, boolean cut-outs with a hidden cutter, then bevel on the edges that catch light. A spun profile for round parts. |
| Thin shells: shield plate, rims                       | A surface plus solidify. Keep thickness above about 1.5% of the part's height, or the inner face shows on steep folds.                                      |
| Smooth single forms: skull, stickman head, dome, bean | A sphere or cube base, shaped by position, boolean for sockets, subdivision. Smooth any lookup tables, or bands show in the shading.                        |
| Fused lumpy forms: the fleece                         | One family of overlapping volumes or metaballs joined by a single voxel remesh. Separate families leave a groove at each junction.                          |
| Thin long parts                                       | Curves with a thickness, never a decimated mesh.                                                                                                            |

After applying modifiers: mark smooth, then `mesh.set_sharp_from_angle(angle=radians(38))` for hard
edges (35 to 40 degrees survives glTF export). Merge by distance only in a way that keeps corner
normals: a plain merge re-smoothed a faceted mesh in one report (26.7% to 94.5% of corners bent).

Blender 5.x API changes that stale training data gets wrong:

| Old                                  | Blender 5.2                                                              |
| ------------------------------------ | ------------------------------------------------------------------------ |
| Auto Smooth                          | Removed. `mesh.set_sharp_from_angle()` _(verified)_                      |
| `BLENDER_EEVEE_NEXT`                 | `BLENDER_EEVEE`. Cycles is available headless for baking _(verified)_    |
| `action.fcurves`                     | Layered actions: slots, layers, strips, channel bags                     |
| `scene.node_tree` for the compositor | `scene.compositing_node_group`                                           |
| Bone layers, `bone.select`           | Bone collections; `bone.select` removed in 5.0                           |
| `obj.bound_box` for measuring        | Measure on world-space vertices. A bounding box "read 104.8 mm for 90.0" |

When unsure of an API, look it up. The installed version is newer than the Blender documentation
most tools index.

### Ambient occlusion

_Verified:_ `bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')` under Cycles on the CPU works
headless and writes a colour attribute; the exporter writes it as `COLOR_0`; `GLTFLoader` then sets
`vertexColors` on the material. No texture is needed.

- Bake each part that moves on its own alone, or the body's shadow stays under a raised arm.
- Three.js multiplies the vertex colour into the base colour, so the AO also darkens direct light.
  Set its strength at bake time (blend toward white). How strong is a look decision.
- The resolution of vertex AO is the vertex density. Large flat faces (the shield face, crate planks)
  need enough vertices or the shading smears. The trial checks whether this is good enough.
- Never bake directional lighting into colour: it shows as soon as the part turns.

### Export

_Verified_ settings:

```python
bpy.ops.export_scene.gltf(
    filepath=out, export_format="GLB", export_yup=True,
    export_apply=False,            # the script applies its own modifiers
    export_vertex_color="ACTIVE",  # the default, "MATERIAL", drops the AO colour
    export_all_vertex_colors=False,
)
```

- Set `use_backface_culling = True` on every material. The exporter otherwise writes `doubleSided`,
  which hides winding errors. _(Verified: the default export is double sided.)_
- Constant-value Principled materials export as they are. The repo's palette replaces them in
  Three.js by name, so a Blender material only needs the right name.
- Three.js takes a part's name from the object (node) name. Blender may add `.001` to the mesh data
  name; that is harmless.
- No Draco or meshopt compression. For a handful of small parts the decoder (about 286 KB) costs more
  than it saves, and quantized positions break object-space shader maths.
- Never run `gltf-transform optimize` on these files: it includes simplify, and `flatten()` with
  `prune()` deletes the named pivots the game drives.

## Stage 4: gates

Scripts measure and exit pass or fail. "Give Claude something it can run that comes back pass or
fail." A model reaches the reviewer only after every gate passes. Passing gates does not mean the
model looks right: about 4,300 passing assertions did not stop ten code-built insects from failing to
read as insects.

| Gate        | Check                                                                                                                 | Tolerance _(proposed)_              |
| ----------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Script      | Blender exits 0                                                                                                       | —                                   |
| File        | `bunx @gltf-transform/cli validate` has no errors _(verified to run)_; `inspect` shows no skins, animations, textures | —                                   |
| Parts       | Every part in the brief exists by name, with a palette material; nothing extra                                        | Exact                               |
| Pivots      | Each part's origin is on its rig joint                                                                                | 0.5 px                              |
| Symmetry    | Parts marked symmetric match their mirror image                                                                       | 0.01 px                             |
| Proportions | Each number in the brief, measured on the vertices                                                                    | Blockout 5%, detail 2%              |
| Placement   | Each part's bounding box in the game view against the sprite region for that part                                     | Centre 2 px, size 10%               |
| Attachment  | No part floats free of its parent; no part lies wholly inside another                                                 | —                                   |
| Winding     | All-white silhouettes, single sided against double sided, from four views                                             | No differing pixels                 |
| Budget      | Triangles per part and per model                                                                                      | 2,000 per part, 8,000 per character |
| Regression  | Clay renders of this round against the last, as a difference image                                                    | Reported, not gated                 |

Notes:

- The existing silhouette numbers ("sprite covered", "model inside", "outline match") are reported
  for placement. They are not a target to tune to, and no threshold is set on them.
- The proportion tolerances come from `blender-game-skills`. Proportion drift is the typical failure:
  in one benchmark "every lantern came out 20 to 50% taller than the real one".
- A gate checks pairs only one way: "a pair wrong the same way on both sides still passes" a symmetry
  test. The proportions gate covers that.
- The triangle budgets have no source for this cast. Published low-poly props run 224 to 1,580
  triangles.

## Stage 5: the reviewer

The agent that builds a model does not judge it. "A session that looks at its own model sees what it
meant to make." In one benchmark a session reviewing itself wrote "nothing found" over a chair with
black holes in its carving; a fresh reviewer caught it.

### The sheet

Rendered in Three.js by `scripts/model-shot.ts`, with limbs and shading, under the frozen stage.
Camera, projection, framing, exposure, lighting and pixel ratio are fixed across rounds, so rounds
can be compared and "camera error does not become geometry".

- **Views**: game view (orthographic, the acceptance view), face on, three-quarter, three-quarter
  from behind, top, and facing left (mirrored). Seven views beat 21 in the one direct test; a single
  view is not enough either ("a hat at hip height and a floating charm all survived eight front-only
  review rounds").
- **Two passes**: colour, and clay (every material replaced by one light grey). Paint hides assembly
  errors that clay shows.
- **Crops**: one enlarged crop per identity feature in the brief. Vision models are unreliable on
  features under about 200 pixels.
- **Game size**: the model at 1× beside the sprite, enlarged 4× without smoothing.
- **Separate files**, not one stitched sheet, for the reviewer. Reference and render concatenated
  into one image scored worse than separate images in 9 of 10 categories. The stitched sheet stays
  for the user.

The other views are diagnostics. The game view decides whether a model works in the game; the concept
decides whether it looks right.

### What the reviewer gets

A new subagent each round, with no memory of earlier rounds:

- the brief, as approved
- the concept renders, as separate labelled images, before any text
- this round's views, crops and gate numbers
- the checklist and the rejection log (below)

It does not get the build script, the build log, the builder's notes or what the last round changed.

### What it returns

```text
You review a 3D game model as the art director would, from images only.
For each defect: the image, where it is, what is wrong, the fix as a number in the
brief's terms (part, axis, ratio), and "blocking" or "detail".
Then one line: would you show this to the user as it is?
Judge what you see. Do not guess at intentions.
```

### Rules for the loop

- **At most three rounds per stage** (blockout, detail). Gains concentrate in the first one to three
  rounds; after that quality "degrades or converge". In the one direct comparison found, eight review
  rounds moved a model's score by 0.003, inside the noise, and doubled its cost.
- **Stop early** when a fresh reviewer finds nothing blocking.
- **At the cap, go to the user** with the open list. "Never claim 'done' when only 'improved'."
- **Blocking defects are fixed or disputed with a measurement.** Details are fixed when cheap. "A
  reviewer that's asked to find problems will always find something."
- **One kind of change per round on the same part**: proportion, form or material. Mixed changes make
  it "impossible to tell which change helped", and two changes to one material region "regressed the
  surface".
- **A defect that returns after two fixes means the part is rebuilt another way.** After three failed
  attempts at one problem, change strategy.
- **Comparing two candidates**: ask in both orders and keep only consistent answers. About 26% of
  verdicts flip with presentation order.
- **Never ask a model about mirrored views or pose angles.** These are its worst measured skills. The
  facing-left view is checked by the mirror in code; poses are checked by number against the rig.
- "It matches the reference" from any agent is not evidence. Ask for the image and the number.

### Calibrating the reviewer

Reviewers are lenient by default: they find real issues and then "talk [themselves] into deciding
they weren't a big deal". The fix that worked for Anthropic was reading the evaluator's output,
finding where it diverged from the human, and adding those cases as examples.

- `blender/review/checklist.md` _(proposed)_: what every review checks. Likeness to the concept part
  by part, symmetry, thickness, attachment, readability at game size, material against the board.
- `blender/review/rejections.md` _(proposed)_: every rejection by the user, with the image and the
  reason, given to each reviewer as examples. It starts with the two from 2026-11-29: "does not look
  like the concept art at all", and the shield skewed to match the sprite.

## Stage 6: user review

The preview page stays review only. The user sees a model twice: the blockout, briefly, and the
finished model. Animation studios approve blocking before polish for the same reason, "to get
feedback quickly from the director".

One measurement of edit cost: material and add-a-part corrections usually took one instruction;
placement corrections often took three or four. So placement and proportion notes work best in the
model's own terms: part, axis, ratio ("shield rim half as wide", "skull 10% taller"). The brief gives
both sides the names.

## Stage 7: in the game

A later phase. What the research fixes in advance:

- **One reviewed pose per original frame**, written directly each frame, or keyframe tracks with
  `InterpolateDiscrete`. Blending between adjacent poses is render-time only, so hit frames keep
  their numbers.
- **Facing left is a reflection in code**: negate X and nothing else. Three.js flips the winding of a
  mirrored mesh itself. Never build or ask for a left-facing model.
- **Pose checks are numeric**: projected joint positions and limb lengths against the rig, per frame.
  The frames are enumerable, which suits scripts; model judges track human animation scores at a
  correlation of only about 0.59.
- **Build once, then clone.** Load each GLB once and clone its parts; never rebuild geometry per
  frame. In one measurement twenty factory calls cost 54.9 ms and twenty clones about 0.5 ms.
- **React Three Fiber**: no React state per frame, no second animation loop, a bounded pixel ratio.
- **Resolution.** The game draws its world into a 480-pixel-high target today. Thin limbs need the 3D
  layer at device resolution; this is undecided.
- **Secondary motion** (fleece wobble, tentacle tip) can be layered after the pose as render-only
  springs. It is optional and never touches gameplay state.

## The trial

Order of work:

1. **The look**, on the material board. The user approves.
2. **The warrior's brief.** The user approves.
3. **The shield, built twice** _(optional, one extra agent run)_: once as a Blender script and once
   in Three.js code, with the same brief, stage, gates and reviewer. The user compares them unlabelled.
   If the code version is visibly better, the plan changes. If the user sees no difference, Blender
   stays, for the reasons given above.
4. **Skull and sword** in Blender, the limbs in code, the full loop, the user's review.
5. **The sheep next**, before the rest of the cast. It is the riskiest organic form, and it decides
   early whether the fallback is needed.

The trial is done when the user accepts the warrior at game size and from every side. It records, per
part: rounds used, time, cost, and every pitfall met.

If the user rejects the result, the stage at fault decides the next step: shading goes back to the
look, proportions to the brief, form to another technique or the fallback.

What to expect, from the published numbers:

| Source                                    | Figure                                                                                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `blender-kiln`, author's single-run bench | Scripted prop 3.5 minutes; rebuild from a photo with review rounds 15 to 23 minutes and $9 to $14 at API prices; 20 briefs for $76.57 |
| Kossarev's rigged fish                    | About 2 hours for the first model, about 10 minutes for later ones                                                                    |
| `img2threejs`, third-party write-ups      | 80k to 180k tokens for a hard-surface object, 150k to 350k for a character                                                            |
| Anthropic                                 | A solo run at 20 minutes and $9 against a planner-generator-evaluator harness at 6 hours and $200                                     |
| Fable 5.2 architectural builds            | About 8 hours and $250 to $546 each. Whole scenes; not comparable                                                                     |

So a part should cost minutes and around ten dollars, and the first one more. A heavy multi-agent
harness is not justified for single parts; one builder and one fresh reviewer is the configuration
the evidence supports.

## Fallback: image-to-3D for organic parts

Used only when an organic part has failed the loop and the user's review on form, not on shading.
Generators give organic detail that scripts cannot, at a clean-up cost. They suit rigid parts, which
is all this pipeline asks of them: their weak points (deforming characters, their own skeletons and
stock clips, non-humanoid rigs) do not arise here.

Process:

1. Render flat front, side and back views of the part from the concept with the image model. Single
   images "invent the back". The user approves the 2D views.
2. Run multi-view image-to-3D, asking for low-poly output. Reject weak shapes before paying for
   texture.
3. Clean up in a Blender script: merge, remesh or rebuild thin parts, set origin and scale, replace
   the generated texture with the palette material and baked AO. Generated colour has lighting baked
   in, which shows after relighting.
4. The same gates and review as any other part.

To change the shape, edit the 2D views and regenerate. It is cheaper and more predictable than
prompting the generator.

| Candidate            | Notes                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tripo (P2, H3.1)     | Native quads from 48 to 25,000 faces. API terms allow building products on it. About $0.10 to $0.30 a model. Pricing not verified.               |
| Meshy 7.1            | Low-poly through Smart Topology. API access needs the Pro plan. Free-plan output is CC BY 4.0.                                                   |
| Hyper3D Rodin        | Rated strongest on detail by some reviews, weakest on texture by one. About $0.50 a model and up.                                                |
| TRELLIS.2            | MIT licence, about $0.02 through fal.ai. Self-hosting needs a 24 GB NVIDIA GPU. Its background remover is CC BY-NC. Closed models still beat it. |
| Hunyuan3D 2.1 (open) | The licence excludes the EU, the UK and South Korea. Not usable here.                                                                            |

Every ranking of these is published by a vendor or rests on one image; the only reliable way to
choose is to run the same views through two of them. What to expect: raw output of 1.2 to 3.4 million
triangles per model in one test; a raw TRELLIS.2 mesh of 191,520 triangles "full of holes", repaired
to 9,000 in 16 minutes. In the one comparison found, a generated lantern scored 0.946 on silhouette
against 0.888 for the scripted one.

Keep the generator name, model ID, date, inputs and settings with the source file in the repo. Model
IDs are retired within months and download links expire, so an asset cannot be assumed
regenerable. Consistency across the cast comes from the shared palette and stage, not from the
generator. Steam's 2026 rules require disclosing generated content that players see; no equivalent
rule was found for a web release.

## Three.js notes for agents

The repo pins three 0.186 (0.187 is installed) and React Three Fiber 9.7, on `WebGLRenderer`. Agents
default to much older releases. Stay on WebGL: WebGPU and TSL are where agents are least reliable.

| Stale                                         | Current                                                   |
| --------------------------------------------- | --------------------------------------------------------- |
| `three/examples/jsm/`                         | `three/addons/`                                           |
| `RGBELoader`                                  | `HDRLoader` (r180)                                        |
| `THREE.Clock`                                 | `Timer` (r183)                                            |
| `texture.encoding = sRGBEncoding`             | `texture.colorSpace = SRGBColorSpace`                     |
| `PCFSoftShadowMap`                            | `PCFShadowMap`, which is already soft (r182)              |
| `renderer.useLegacyLights`, old intensities   | Physical units; point and spot lights run to the hundreds |
| `material.envMapIntensity` for scene lighting | `scene.environmentIntensity`                              |
| `.clone()` on a skinned model                 | `SkeletonUtils.clone`                                     |

Current API references for agents: `https://threejs.org/docs/llms.txt` and
`https://r3f.docs.pmnd.rs/llms.txt`.

Silent failures to know: a lit material with no light and no environment renders black; drei's
`<Environment>` with `Lightformer` children renders black on the WebGL 2 fallback with no error;
plain three.js and React Three Fiber differ in default texture colour space.

## Pitfalls

Symptom, cause, fix. Add to it as problems are found.

| Symptom                                         | Cause                                                       | Fix                                                       |
| ----------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------- |
| A failed script reports success                 | Blender exits 0 on a Python error                           | `--python-exit-code 1`                                    |
| GLB has no vertex colour                        | The exporter's default only writes colours a material reads | `export_vertex_color="ACTIVE"`                            |
| A dark patch that looks like a material bug     | Inverted winding, invisible on closed convex shapes         | Backface culling on; the single against double sided diff |
| Black where two parts meet                      | Coplanar faces between parts                                | Overlap or offset the parts                               |
| Raised arm carries a body shadow                | AO baked with the body                                      | Bake each moving part alone                               |
| Part looks right in Blender, wrong in the game  | Axes, unapplied transforms or scale show only after export  | Judge only in Three.js                                    |
| A measured size is wrong                        | `bound_box` was used                                        | Measure world-space vertices                              |
| A faceted mesh turns soft                       | Merge by distance re-smoothed it                            | Merge in a way that keeps corner normals                  |
| Shell shows its inner face                      | Solidify thinner than about 1.5% of height                  | Thicken it                                                |
| Grooves where volumes join                      | Separate volume families remeshed separately                | One family, one voxel remesh                              |
| Thin parts break                                | Decimation                                                  | Rebuild thin parts as curves                              |
| Model is 20 to 50% too tall, or a part narrowed | A perspective reference was matched as if it were flat      | Sizes from the sprite and the brief only                  |
| Features inside the head, parts floating        | Placement by eye                                            | The attachment gate; the clay pass                        |
| The reviewer passes a broken model              | It saw the builder's reasoning, or only one view            | A fresh context; clay, crops and several views            |
| Each fix adds code and the model gets worse     | Repeated attempts at one approach                           | After three failures, rebuild the part another way        |
| Colours washed out or too dark in the game      | A different tone mapping from the review stage              | One stage module for preview and game                     |
| Flat grey look                                  | Environment fill too strong for the key                     | Lower `environmentIntensity`                              |
| Outline opens at hard corners or changes width  | Hull pushed along split normals, in model units             | Smooth normals; push in screen pixels                     |
| Pivots stop working after optimizing a GLB      | `flatten()` and `prune()` removed the named nodes           | Do not optimize these files                               |

## What changes in the repo

Nothing below is done yet. `MODELS.md`, `models.html`, `scripts/model-shot.ts` and `src/models/` are
committed, so replacing them loses nothing.

1. **`MODELS.md`**: remove "seen from there the model must have the sprite's silhouette" and "where
   the sprite and a concept render disagree, the sprite wins for shape". Replace the rules and the
   "Making or changing a model" steps with this plan's. Set all four models back from "awaiting
   review" to rejected.
2. **`src/models/silhouette.ts`**: its header says the outline "is the one thing a model must not
   change". The numbers stay as a placement report.
3. **`src/models/types.ts`**: `ModelSource.build()` assumes a model is code. It has to accept a GLB of
   named parts plus code for the limbs.
4. **`src/models/creatures/`**: remove the sprite-traced geometry (`SHIELD_OUTLINE`, `shieldLocal` and
   `makeShear` in the warrior, `OUTLINE_PX` in the bean, limb points read off frame 0). The limb code
   stays; the two tube sweeps (`kit.ts` `tube`, the stickman's `sweep`) become one helper.
5. **`scripts/model-shot.ts`**: a clay pass, separate image files per view, crops from the brief's
   feature list, the winding diff, per-part bounding boxes in the JSON, a folder per round, and the
   gate checks.
6. **`src/models/scene.tsx`**: the stage becomes one module shared by the preview and, later, the
   game. Add the material board.
7. **New**: `blender/lib/`, `blender/<id>/`, `blender/review/`, `public/models/`, and a GLB loader in
   `src/models/`.
8. **`AGENTS.md`**: point to this file for making models.

Not affected: the engine, the rig data, the concept art, the units and axes, the preview page's
overlays, and the `jointDepth` idea.

## Decisions for the user

- **Outline or rim** for the thin limbs: decided on the material board.
- **Ambient occlusion**: baked vertex colours, and how strong.
- **Textures.** Still none, apart from vertex colours? The crate's wood grain in the concept needs
  either a texture or modelled planks with colour variation.
- **The octopus's squash and lean** as a per-frame transform of a symmetric dome.
- **Sprite against concept**, case by case in each brief. Open now: the bean's limb thickness.
- **Depth per joint per frame.** Proposed: one depth per joint per character, from the stand frame,
  with exceptions noted per frame.
- **Resolution of the 3D layer** in the game.
- **The shield built twice** in the trial: run it or skip it.
- **The gate tolerances** in Stage 4, after the trial has produced real numbers.

## What nobody has shown

The project works past the published record on three points: stylized characters built to concept
art, orthographic rendering, and lifting per-frame 2D poses onto 3D parts. No benchmark or write-up
tests any of them. The measured gains in this field came from numeric feedback and structured data,
more than from the choice of model, which is why this plan spends its effort on the brief, the gates
and the review. Anthropic's advice applies to every step here: "strip pieces that are no longer
load-bearing" as the models improve.

## Sources

In the repo:

- `reports/AI agents for 3D graphics.md`: the synthesis.
- `research_notes/AI agents for 3D graphics/agents_driving_3d_tools.md`: Blender integrations,
  workflows, rigging, failure modes.
- `research_notes/AI agents for 3D graphics/code_first_3d_with_agents.md`: Three.js practice, shading
  techniques, API drift, failure modes.
- `research_notes/AI agents for 3D graphics/feedback_loops_and_limits.md`: benchmarks, review loops,
  what vision models cannot see, metrics.
- `research_notes/AI agents for 3D graphics/generative_3d_pipelines.md`: generators, licences,
  clean-up.

Read on 2026-11-29 and not in the notes:

- [elithril/blender-kiln](https://github.com/elithril/blender-kiln): review rounds with fresh
  subagents, benchmarks with honest limits, Blender 5.x traps.
- [majidmanzarpour/blender-game-skills](https://github.com/majidmanzarpour/blender-game-skills): the
  asset brief, phase tolerances, measured review.
- [droppedoutofcontext/claude-3d-character-skill](https://github.com/droppedoutofcontext/claude-3d-character-skill):
  the contract file, reviewer prompts, vertex-colour AO per moving part.
- [czlonkowski/blender-web-3d-skill](https://github.com/czlonkowski/blender-web-3d-skill): Blender to
  Three.js export traps and look-dev values.
- [Claude Fable 5.2 in Blender: Three Builds, Real Costs](https://www.aiformortals.co/blog/fable-5-2-blender)
- [GPT-6 Astra 3D Modeling in Blender](https://blog.neural4d.com/neural4d/gpt-6-astra-3d-modeling/),
  written by a company that sells a competing generator.

Cited through the notes: [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19),
[blender-LPM-skill](https://github.com/ozanzeng/blender-LPM-skill),
[Kossarev's asset pipeline](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf),
[img2threejs](https://github.com/img2threejs/img2threejs),
[noggin issue 194](https://github.com/yellow-pine/noggin/issues/194),
[Insect World](https://discourse.threejs.org/t/insect-world-63-insects-every-mesh-generated-in-code-at-runtime-no-model-files/93516),
[3DCodeBench](https://arxiv.org/html/2606.01057v1), [CADSmith](https://arxiv.org/html/2603.26512v1),
[VLM-SubtleBench](https://arxiv.org/html/2603.07888),
[Anthropic on harness design](https://www.anthropic.com/engineering/harness-design-long-running-apps),
[Claude Code best practices](https://code.claude.com/docs/en/best-practices.md).

<!-- throwaway line: tests the performance gate's workflow -->
