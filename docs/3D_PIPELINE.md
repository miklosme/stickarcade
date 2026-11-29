# 3D pipeline: models built in Blender by an agent

How the game's 3D models are meant to be made from 2026-11-29 on, what exists today, and what has to
be undone to get there.

**Status: planned, not yet run in this repo.** No Blender script, GLB file or GLB loading code exists
yet. Parts marked _proposed_ are suggestions that the first trial should confirm or replace. The first
trial is the warrior.

## Why the approach changed

The first four models (`src/models/creatures/`) are geometry written by hand in Three.js, checked
against a per-pixel silhouette score of the original sprite. On 2026-11-29 the user rejected the
result. The warrior's shield is the clear case: its outline was traced from the sprite and projected
onto a turned plate, so the object itself is lopsided.

Two causes, and the new pipeline addresses both:

- **The target was wrong.** The rule "the game view must have the sprite's silhouette" made agents
  build drawing quirks into the geometry. The sprites are hand-drawn three-quarter views; a real
  object seen from the side does not have that outline.
- **The tool was weak.** Published agent-made 3D work that people rate highly has the model drive
  Blender: it writes Blender Python, renders, compares the render with a reference and revises, for
  many rounds. Hand-written vertex code has none of Blender's modelling tools.

Evidence and its limits are in `research_notes/AI agents for 3D graphics/`. Two limits matter here:

- No published result shows an agent reaching polished, top-tier mobile-game character quality. The
  verified results are budgeted low-poly props and simple rigged creatures.
- Agents are reported strong on hard-surface and geometric forms and weak on organic ones.

## The pipeline

| Step                 | What happens                                                                         | Where                                  |
| -------------------- | ------------------------------------------------------------------------------------ | -------------------------------------- |
| 1. References        | Concept render and turnaround, the sprite frame, the reviewed rig pose               | `concept-art/`, `src/rig/data/`        |
| 2. Build             | An agent writes one Blender Python script per model and runs it headless             | Blender                                |
| 3. Look              | The script renders a fixed sheet of views; the agent compares it with the turnaround | Blender                                |
| 4. Revise            | Change the script, rerun, look again, until the render matches the concept           | Blender                                |
| 5. Export            | One GLB per model: named parts, each with its origin on its rig joint                | `public/models/` _(proposed)_          |
| 6. Check in Three.js | Load the GLB in the preview page and screenshot it under the game's lighting         | `models.html`, `scripts/model-shot.ts` |
| 7. Review            | The user reviews in the preview page and reports problems in words                   | `bun run models`                       |
| 8. In the game       | Rigid parts follow the rig joints; limbs are generated from the joints each frame    | `src/game/render.ts` (later phase)     |

The script is the source of truth. It is committed with the GLB it produces, so any model can be
rebuilt and changed.

### Running Blender

Blender 5.2.3 LTS is installed on the development machine (`/opt/homebrew/bin/blender`). It runs
headless, with no connector or add-on:

```sh
blender -b --factory-startup -Y --python-exit-code 1 -P <script.py>
```

`--factory-startup` ignores the user's startup file, `-Y` keeps auto-run scripts off, and
`--python-exit-code 1` makes a Python error fail the command so the agent sees it.

### What is built where

| Part                                                                                         | Built in                           | Reason                                                                                          |
| -------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| Solid, rigid forms: skull, stickman head, sword, shield, crates, planks, power-ups, windmill | Blender, exported as GLB           | They need real modelling tools: mirror, bevel, subdivision, booleans                            |
| Stick limbs of the stickman, warrior and bean                                                | Three.js code, from the rig joints | The drawn limbs change length between frames; a tube swept through the joints hits them exactly |
| Bodies that deform: octopus dome, bean body and jaw, sheep                                   | Not decided                        | See Open questions                                                                              |

### Rules for a model

These replace the silhouette rules in `MODELS.md` (see What to backtrack).

- **Model the real object.** Build what the concept turnaround shows, symmetric where the object is
  symmetric. Then place and turn it to approximate the sprite.
- **Never build the sprite's outline into the geometry.** No tracing sprite pixels into a mesh, no
  shearing or skewing a part to hit sprite pixels.
- **The sprite decides position, size, facing and pose. The concept decides form, proportions of
  props, materials and surface.**
- **A silhouette difference of a few pixels is accepted.** Hitboxes and masks are rectangles in
  `src/game/engine.ts` and do not depend on the model.
- **A model is not finished until it has been looked at from every side**, next to the concept
  render, both in Blender's render and in the Three.js preview.

Unchanged from `MODELS.md`: 1 unit is 1 original sprite pixel, the origin is the sprite origin, +X is
the facing direction, +Y is up and +Z points at the game camera. Parts are named after what they are.
Lighting is not the model's job.

### Axes in Blender _(proposed)_

Model in Blender with +X as the facing direction, +Z up and the game camera on the −Y side. Blender's
front view is then the game view. The glTF exporter's "+Y up" option turns this into the repo's model
space. The trial must confirm it in the preview page with the sprite overlay.

### Working practices for the agent

Taken from the practitioner reports in the research notes:

- One change, then look. Render the same fixed views every round, so rounds can be compared.
- Compare against the turnaround view by view. A measured comparison (silhouette overlap, aspect
  ratio, centre offset against the concept view) is _proposed_ as a gate; internal shapes and
  materials still need a visual check.
- Build symmetric objects with a mirror, so they cannot come out lopsided.
- Prefer `bpy.data` and `bmesh` over `bpy.ops`.
- After three failed attempts at one problem, change strategy.
- Check the exported GLB in Three.js. Several reported defects (axes, transforms, scale) were
  invisible in Blender and showed only in the target runtime.
- Keep a table of pitfalls (symptom, cause, fix) in this file as they are found.

## Current state (2026-11-29)

| Area                                    | State                                                                       |
| --------------------------------------- | --------------------------------------------------------------------------- |
| Gameplay engine                         | Frozen and unchanged, as `AGENTS.md` requires                               |
| Skeletons                               | All characters and crates rigged; awaiting the user's review (`RIGGING.md`) |
| Concept art                             | Done for every non-UI object (`concept-art/`)                               |
| Preview page and screenshot script      | Working; they load models from TypeScript only                              |
| Static models                           | Four exist as hand-written Three.js code; rejected, see below               |
| Blender scripts, GLB files, GLB loading | None                                                                        |
| Game rendering                          | Still the 2D sprites (`drawActor` in `src/game/render.ts`)                  |
| Not modelled at all                     | Sheep, crates, planks, power-ups, windmill, smoke                           |

`MODELS.md`, `models.html`, `scripts/model-shot.ts` and all of `src/models/` are not committed. There
is no git history to restore them from, so commit them before replacing anything.

### The four existing models

All four are marked `status: 'ready'` in their files and "awaiting review" in `MODELS.md`. Each is
posed as one frame, the stand frame 0.

| Model    | State                                                                                                                                                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Warrior  | Rejected. The shield is the sprite outline (`SHIELD_OUTLINE`, `warrior.ts:558`) projected onto a plate turned 28° (`shieldLocal`, `warrior.ts:604`). The skull is sheared 10% to copy a 2 px lean in the drawing (`warrior.ts:41`). Each limb is one tube with no joint. |
| Stickman | Closest to its concept render. The head is an ellipsoid fitted to the sprite's ring; limb paths are traced from frame 0.                                                                                                                                                 |
| Bean     | The body is lofted through the traced sprite outline (`OUTLINE_PX`, `bean.ts:37`). Not yet checked against the turnaround from other sides.                                                                                                                              |
| Octopus  | The dome is fitted to the sprite outline; its notes say it follows the sprite's leaning egg where the render has an upright dome. The render's rounded base is missing.                                                                                                  |

## What to backtrack

1. **The silhouette rules in `MODELS.md`.** Remove "seen from there the model must have the sprite's
   silhouette" and "where the sprite and a concept render disagree, the sprite wins for shape".
   Replace them with the rules above. The same idea is in the header of `src/models/silhouette.ts`
   ("the outline is the one thing a model must not change").
2. **The silhouette numbers as a pass mark.** "Sprite covered", "model inside" and "outline match"
   stay useful for checking position and size. They stop being the target that a model is tuned to.
3. **Sprite-traced geometry.** `SHIELD_OUTLINE` and `shieldLocal` in the warrior, the skull's
   `makeShear`, `OUTLINE_PX` in the bean, and the limb points between joints that were read off
   frame 0 in every model.
4. **Solid forms written as vertex code.** The skull, teeth, sword, shield, stickman head, bean body
   and octopus dome are rebuilt in Blender. The limb code stays, and the duplicated tube sweeps
   (`kit.ts` `tube`, the stickman's `sweep`) become one shared helper.
5. **The model contract.** `ModelSource.build()` in `src/models/types.ts` assumes a model is code.
   It has to accept a GLB plus code for the limbs. `MODELS.md`'s "Making or changing a model" steps
   and its data table describe the old way.
6. **The `ready` status** of all four models, and the status table in `MODELS.md`.
7. **`AGENTS.md`.** It points to `MODELS.md` for making models and does not mention Blender or this
   file.

Not affected: the engine, the rig data, the concept art, the units and axes, the preview page, the
screenshot script, the material palette in `kit.ts` and the `jointDepth` idea.

## Open questions

- **The trial.** The warrior goes first: it is the rejected model, and it has only rigid parts and
  stick limbs. Whether the pipeline reaches the target look is unknown until the user has reviewed
  that result.
- **Deforming bodies.** The octopus dome squashes and leans, the bean has a jaw and splits in two, and
  the sheep is a quadruped. A rigid GLB cannot do that. The options are shape keys or a skinned mesh
  in the GLB, or keeping those bodies as code. The research notes rate automatic skin weights as the
  weakest area for agents and rigid parts on bones as the reliable one.
- **Textures.** `MODELS.md` says no textures. Shading baked in Blender (ambient occlusion, for
  example) needs a texture or vertex colours.
- **How much silhouette difference is acceptable.** No number has been set.
- **Joint depth per frame.** The rig holds x and y only. Each model records a depth per joint for one
  frame; the other frames have none.
- **Organic shapes, mainly the sheep.** If the agent's Blender result falls short, an image-to-3D
  generator fed with the turnaround is the fallback. The notes list the candidates and two limits:
  the open Hunyuan3D 2.1 licence excludes the EU, and Meshy's API needs a paid plan.
- **File layout** _(proposed)_: scripts in `blender/<id>.py` with shared helpers in `blender/lib/`,
  renders in `.cache/blender/<id>/`, GLBs in `public/models/<id>.glb` loaded with Three's
  `GLTFLoader`.
- **Validation outside Blender.** The notes recommend `gltf-transform inspect` and `validate` on each
  GLB. It is not a dependency yet.
- **Time and cost.** Unknown for this cast. The one public write-up with numbers reports about eight
  hours per build, for whole scenes.

## Sources

- `research_notes/AI agents for 3D graphics/agents_driving_3d_tools.md`: agent integrations for
  Blender, reported workflows, rigging, failure modes.
- `research_notes/AI agents for 3D graphics/generative_3d_pipelines.md`: image-to-3D generators,
  licences, auto-rigging, clean-up.
- [Claude Fable 5.2 in Blender: Three Builds, Real Costs](https://www.aiformortals.co/blog/fable-5-2-blender)
- [GPT-6 Astra 3D Modeling in Blender](https://blog.neural4d.com/neural4d/gpt-6-astra-3d-modeling/),
  written by a company that sells a competing generator.
