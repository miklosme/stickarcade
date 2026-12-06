# Dev log: the Stage's art pass

> **History.** The 3D Stage this log describes was dropped on 2026-12-07: the Stage is 2D now, painted
> Layers cut out of the Concept frame (`STAGE.md`). The Models, `stage:render` as described here and
> the rules this log points to in `MODELS.md` are gone. The loop itself may still be useful.

How the Stage went from smooth untextured Models to painted ones with a drawn line, in two rounds
on 4 December 2026. Each round was the same loop: the user judged the Stage render against the
Concept frame, the parent agent prepared what every piece would need, one agent per piece rebuilt
its Model in parallel, and the parent finished the Stage as a whole.

It is written so that the loop can be turned into a repeatable workflow. "The loop" below is the
candidate; the rest records what each step needed, what failed and why. Words are used as
`GLOSSARY.md` defines them. File, command and layer names (`stage:render`, `bg_thujas`) are kept
as they are in the code.

Two limits on how far to trust it:

- **It is two rounds on one Stage.** Every lesson comes from one day's work on one Concept frame.
- **Only the Bushes are approved.** The user said they "turned out great" after round 1. Every
  other Model is still "awaiting review" in `MODELS.md`, and the user has not yet judged round 2.

The rules that came out of this work are in `DESIGN.md` (the Look) and `MODELS.md` (textures, the
drawn line, building in one call, the Stage render). This log gives the reasons and does not
repeat them.

|                   |                                                                           |
| ----------------- | ------------------------------------------------------------------------- |
| Start of the day  | ![Stage render at the start](renders/stage-art-pass-0-start.webp)         |
| After round 1     | ![Stage render after round 1](renders/stage-art-pass-1-round1.webp)       |
| After round 2     | ![Stage render after round 2](renders/stage-art-pass-2-round2.webp)       |
| The Concept frame | ![Concept frame](../concept-art/renders/04-scenes/scene-environment.webp) |

## The loop

Each step lists what must be true before moving on.

1. **Render and compare.** `bun run stage:render`, then Read the Stage render and the Concept
   frame and list the differences piece by piece. Done when every difference names a piece and
   says what is wrong with it in words the user can agree or disagree with.
2. **Take the user's verdict.** The user picks the pieces and says what is wrong with each. Done
   when each piece to change has the user's own sentence. That sentence goes into the brief
   word for word.
3. **Prepare the shared ground.** Whatever every agent will need or measure against must exist
   before any of them starts: tools, helpers, the Look, the light. Done when an agent could finish
   its piece by changing only its own files. See "What had to exist before the agents started".
4. **Cut the references.** For each piece, the same region cropped out of the Concept frame and
   out of the current Stage render, in `.cache/agents/<round>/<piece>/`. Done when each agent has a
   `concept-crop.png` and a `before-crop.png` and its brief gives the region.
5. **Brief one agent per piece** and start them together. Done when each brief has the parts
   listed under "The brief".
6. **Wait.** The agents ran for 15 to 19 minutes. Each one returns a report in a fixed shape.
7. **Finish the Stage as a whole.** Render all the new Models together, cut side-by-side crops,
   sample colours at the same points in both pictures, and fix what only shows in the whole:
   colours that drifted, Haze, light. Done when each remaining difference is either fixed or
   written down.
8. **Update the notes and show the result.** `MODELS.md` from the agents' lists of what is now
   untrue, the Stage render beside the Concept frame, and the stage Preview. Done when the user
   can judge without asking for anything.
9. Back to step 2.

One round took about 40 minutes: 15 to 20 of preparation, 15 to 19 of agents, 5 to 8 of finishing.

## Who owns what

This split is what let four or five agents work in one checkout and one Blender without
collisions. It held in both rounds.

|         | An agent, for its piece                                                      | The parent                                                                                 |
| ------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Changes | its build script, its Model's folder, its texture folder, its scratch folder | shared helpers (`lib.py`, `plants.py`, `build.py`), the stage page, the tools, every `.md` |
| Decides | geometry or texture for each feature; the Model's own colours                | the light, the Haze, the Look                                                              |
| May not | edit shared files, run git commands that change anything, show a Preview     | change an agent's Model while it is running                                                |
| Reports | what is now untrue in `MODELS.md`; light it would like changed, with values  |                                                                                            |

- **An agent that wants a shared thing changed reports it** and works around it in its own script.
  The parent applies it afterwards. Nothing was lost this way, and no two agents edited one file.
- **The light and the Haze are fixed before the agents start.** They choose their Model's colours
  to land on the palette under that light. Changing the light afterwards moves every colour at
  once, so it is the last thing to touch, and only a little.

## What had to exist before the agents started

Both rounds began with something missing that every agent would have needed. Finding it first was
the user's instruction in round 1 ("that's a big first thing to set up, do that before delegating")
and their own step in round 2 ("before delegating, bootstrap a DESIGN.md").

| Round | Missing                                        | What was built                                                                                                                                                                          | Why it could not wait                                                     |
| ----- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1     | No Model used a texture                        | `bun run texture` (Google image models only), texture and UV helpers in `lib.py`, textures embedded in the GLB, the "Textures" section of `MODELS.md` with the geometry-or-texture rule | Five agents would each have invented a texture route                      |
| 1     | Building took two Blender calls                | `blender/scripts/build.py`: build, check pictures and export in one call                                                                                                                | One Blender is shared. Between two calls another agent replaces the scene |
| 1     | The Stage render used one page path            | A page per process in `scripts/stage-render.ts`, and `--q` to try a light without editing the page                                                                                      | Agents render at the same time                                            |
| 2     | The Look was not written down                  | `DESIGN.md`, from the Concept art and the user's verdicts                                                                                                                               | Each agent was judging against its own reading of one picture             |
| 2     | Shadows were too hard                          | A softer light (below), set as the page's default                                                                                                                                       | Agents choose colours against the light                                   |
| 2     | The drawn line lived inside the Bushes' script | `outline_shell` and `ink_material` in `lib.py`, tested on a box first                                                                                                                   | Three more Models needed the same line                                    |

Each of these was tested end to end before the briefs went out: a texture generated, applied,
exported and seen in the Stage render; a shell built and rendered. An untested helper would have
failed four times at once.

## The brief

Both rounds used one template, filled in for each piece. The parts, in order:

1. **What and where.** The piece, the repo path, and that other agents are working beside it.
2. **Read first.** `DESIGN.md` with the sections that matter most for this piece named, then
   `AGENTS.md`, the sections of `MODELS.md`, the piece's build script, and the script of an
   approved Model to study (`bushes.py`). In round 2 the user asked that agents "internalize the
   DESIGN.md well", so it is the first item and the brief says everything is judged against it.
3. **The task, in the user's words,** quoted, then the parent's reading of them.
4. **What is wrong now,** as a list of differences from the Concept frame, with colours sampled
   from both pictures and the paths of the two crops. This list did most of the steering: an
   agent fixed what was listed and little else.
5. **What stays.** The Model's interface (object names, origin, Sockets, size, outline from the
   game's view), the things the user already liked, and a triangle budget.
6. **Geometry or texture.** The instruction to decide it for each feature and to say in the report
   what was chosen and why.
7. **Tools and rules.** Blender through MCP only, every call self-contained through `build.py`, no
   `look`; textures with `bun run texture` only, no other provider, nothing private in a prompt;
   how to render the Stage and convert picture coordinates to Game pixels; that the light and the
   Haze are not the agent's; which files it may change; no git, no servers, no Previews.
8. **The checks to run before finishing** (`DESIGN.md`, "Checks before calling a piece done").
9. **The report's shape.** What changed; geometry, texture, cut-out or vertex colour for each
   feature; textures made; triangle count; colours sampled from the Concept frame and the final
   Stage render at the same points; what is still off; what in `MODELS.md` is now untrue.

The four briefs of round 2 are in the thread that ran them. A brief was 600 to 700 words; about
two thirds of it was the same for every piece.

## Round 1: textures and the first rebuilds (about 10:15 to 11:00)

**Asked for:** fix the Cypresses' size, number, place and look; recreate the Barn, whose
perspective did not work; make the Windmill's sails ragged like the Concept frame's; give the
Bushes a cartoon edge; bring the Ground closer. One agent each, told to think about sculpting
or texturing. Textures were to be set up first if no Model had any, and made with Google models
only.

**Agents:** five, Gemini 4 Neon, started together, back within 15 minutes.

| Piece            | What the agent did                                                                                                    | Triangles          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Cypresses        | Twelve tapered columns, eight placed from the Concept frame and four filling the Layer, with a brush texture          | 13,824             |
| Barn             | A real gabled barn turned 43°, with the perspective baked into the geometry so it holds under the orthographic camera | 7,316 (was 19,276) |
| Windmill sails   | Four different torn sails, patches, stitches and rope, all modelled                                                   | wheel 5,392        |
| Bushes and Hedge | Scalloped lobes, a dark rim as an outline shell, stepped tones, a paint texture                                       | 18,507 and 21,703  |
| Ground           | Rounded grass lobes, cut-out blades, larger rocks, one soil texture                                                   | 8,350 (was 47,528) |

**The parent's pass:**

- **Haze became a property of the Layer.** A depth fog cannot draw the Concept frame, where the
  Windmill keeps its colour between the pale Cypresses behind it and the pale Hedge in front.
- **The light was made hard:** a sun of 5.0 over almost no fill, so the Barn's shaded wall came out
  as dark as one sampled point of the Concept frame. This was a mistake; see round 2.
- Small colour changes to the Ground, the Barn and the Trees.

**What failed:**

- **The light was tuned to one sample.** Matching one dark point crushed every shadow in the
  Stage. The user's verdict was "the barn shadowy side is too dark".
- **Detail was modelled that the Concept frame paints.** The sails' stitches and patches and the
  Barn's 46 separate planks were geometry. The user guessed it from the picture: "there's a lot of
  3D modelling going on there that should be texture?"
- **The Trees were left out.** They were not one of the five pieces, so they stayed smooth and
  unpainted beside five repainted neighbours, and became the worst piece of the Stage.
- **Agents were not given the Look, only the picture.** Each read the Concept frame its own way.
  The Bushes' agent was asked for an edge and built the line and the tone steps. No other agent
  added them.

## Round 2: the Look, written down, and four rebuilds (about 13:05 to 13:45)

**Asked for:** rebuild the Trees and texture them like the Bushes; make the Barn's shaded side
lighter and the Barn more cartoon-like; put more effort into the Windmill, mostly as texture;
improve the grass blades and texture the whole Ground. Before delegating: write `DESIGN.md`, link
it from `AGENTS.md`, and tell the agents to internalize it.

**Writing `DESIGN.md`.** The steps that produced it:

1. Read every folder of `concept-art/renders/` and the style text in the `.prompt.txt` files.
2. Look at the Concept frame at twice its size, one piece at a time.
3. Measure the palette from the Concept frame.
4. Write down what the user had already decided, with the date.

- **The main finding was that the Concept art holds two looks.** The object renders and the Cast
  are smooth and toy-like with no outline. The Concept frames paint the Stage and draw it with a
  line, although their own style text says "no ink outlines". The user's approval of the Bushes
  settled which one the Stage follows.
- **The first palette was partly guessed.** Single-point samples missed their targets (a point
  meant for the Windmill's body landed on something grey), and a few table cells were filled in by
  eye. The table was redone from the dominant colours of a region
  (`magick <crop> -colors 4 -format %c histogram:info:`), which does not depend on hitting one
  pixel.

**The light.** Sampling pairs of points showed the Concept frame's lit and shaded sides about 2
to 3.5 apart in brightness, and the Stage render's about 8 apart.

- Raising the sky fill did little: its ground colour is dark, so faces that look down or sideways
  stayed dark.
- A flat fill from every side did it. The page now has a sun of 3.4 over a flat fill of 1.4, about
  three to one.
- This was done before the agents started, so they chose their colours against it.

**Agents:** four, Gemini 4 Neon, started together, back within 19 minutes. The user's first and
last items both named the Trees and were run as one task.

| Piece    | What the agent did                                                                                                              | Became paint                                      | Triangles           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------- |
| Trees    | A few big lumps, a scalloped lower edge, tone steps, a pale rim, a line on crown and bark                                       | crown brushwork, flecks, leaf marks, bark strokes | 21,308 (was 36,805) |
| Barn     | Kept the perspective. Painted walls, thick trim that is cream in light and blue-grey in shade, a coral roof, bigger hay, a line | the planks, the roof's panel lines                | 7,453 (was 7,316)   |
| Windmill | An audit of every modelled feature, then a painted tower, grained spars, a soft line                                            | tower planks, sail patches, stitches              | 7,542 (was 12,452)  |
| Ground   | A dense blade fringe, three rows of hanging tufts with a line, painted soil, seven flat-faced rock slabs                        | soil brushwork, blotches, specks, rock faces      | 9,696 (was 8,350)   |

**The parent's pass:**

- **Trees:** a larger olive underside on the crowns (two thresholds in `trees.py`), and a Haze of
  their own for the two small Trees, which stand farther back in the Concept frame. That needed a
  per-part Haze in the stage page (`HAZE_PART`).
- **Barn:** the shaded wall was lighter toward the foot, because the wall leans back a little and
  catches the sun low down. Its own colour is now graded the other way.
- **Windmill:** a warmer tower and pinker sails.
- **Ground:** longer tufts and a deeper band of shadow under them.

Each was a change of a few constants in the agent's script and one rebuild.

**What worked that round 1 lacked:**

- **A list of what is wrong, with sampled colours, in every brief.** The agents' reports came back
  with the same points sampled again, so the parent could check a claim in seconds.
- **An approved Model to copy.** "Like the Bushes" plus the path of `bushes.py` gave the Trees'
  agent a working recipe.
- **The audit as the task.** The Windmill's brief asked first for a table of every modelled
  feature and what it should be. The agent moved 4,910 triangles into paint and the Windmill looks
  more like the Concept frame for it.
- **Keeping what the user liked.** The Barn's brief said the perspective stays. The agent did not
  rebuild the shape.

## Lessons for the workflow

- **Fix the shared things first, and test them.** Tools, helpers, the Look, the light. Agents
  cannot edit them and all depend on them.
- **Write the Look before asking several agents to match it.** One picture is read five ways.
- **Never tune the light to one sample.** Measure the ratio of lit to shaded sides at several
  pairs of points, and compare ratios.
- **Sample regions, not points,** when measuring a palette.
- **Ask for "geometry or texture" as an audit,** feature by feature, in the report. Left as
  advice, agents model everything.
- **A piece nobody is assigned to falls behind.** After a round, look at the pieces that were not
  touched as hard as at the ones that were.
- **An approved piece is the best brief.** Name it and point at its script.
- **Agents fix what the brief lists.** Differences that were not listed mostly remained.
- **One Blender, one call.** Every build that touched the shared Blender in two calls was at risk.
  A test of the one-call build overwrote the Crate's files; they were restored from git.
- **The parent's shell is zsh.** `set -- $var` does not split words there. Loops over
  "name x y" strings were run with `bash -c`, after the same mistake in both rounds.

## Numbers

|                              | Round 1               | Round 2               |
| ---------------------------- | --------------------- | --------------------- |
| Preparation                  | about 20 min          | about 15 min          |
| Agents                       | 5, back within 15 min | 4, back within 19 min |
| Parent's pass                | about 6 min           | about 8 min           |
| Textures made                | 8                     | 11, and 1 remade      |
| Triangles of the whole Stage |                       | 109,729               |

## Known problems

- **Trees:** the crown's tone steps are soft gradients. The Concept frame's meet in ragged
  painted edges. All five Trees share one un-hazed Layer; two get their own Haze by name.
- **Ground:** the tufts are rounder and more even than the Concept frame's hanging leaves, and the
  rock crevices are lighter.
- **Barn:** the plank lines on the shaded wall are faint, and the lean-to barely shows in the
  frame.
- **Windmill:** the wheel's shadow on the tower is crisp. The Concept frame's is soft.
- **The line is per Model.** Each build script adds its own shell. There is no line in the
  renderer, so the Cypresses have none and the Cast is not considered yet.
- **The light and the Haze belong to the stage page,** not to the game's renderer. Nothing of this
  is drawn by the game yet.
- **`stage:render` fails for agents whose temp paths are long.** Chrome's socket path has a limit.
  The script falls back to `/tmp` for its profile, but two agents still had to set
  `TMPDIR=/tmp XDG_RUNTIME_DIR=/tmp` themselves.
- **Two textures are unused:** `ground/soil-rock.jpg` and `windmill/cloth.jpg`.
- **`DESIGN.md` and `MODELS.md` predated `GLOSSARY.md`** and said "poplars", "fighters" and
  "warrior". Fixed since.

## Toward a repeatable workflow

What was done by hand each round and could be a script or a fixed file:

| Step of the loop | Done by hand                                                                    | Could be                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 1, 7             | Cropping one region out of both pictures and joining them                       | `bun run stage:compare <piece>`, with each piece's region in one file                                                      |
| 1, 7             | Sampling named points with `magick` in a shell loop (`.cache/agents/sample.sh`) | The same command printing a table for a piece, from a checked-in list of points and regions                                |
| 3                | Deciding what is missing                                                        | A checklist: does every piece have a texture route, the Look, a helper for each shared technique, a light that is settled? |
| 4                | Making the crops and the scratch folders                                        | Part of `stage:compare`                                                                                                    |
| 5                | Writing four or five briefs                                                     | One template with the fixed two thirds, and slots for the user's words, the list of what is wrong and what stays           |
| 6                | Reading each report                                                             | The report's shape is fixed already; the sampled points could be checked by the same command                               |
| 7                | Rebuilding a Model after changing constants                                     | Already one call (`build.py`)                                                                                              |
| 8                | Copying "now untrue" lists into `MODELS.md`                                     | Stays by hand, but the report section makes it mechanical                                                                  |

Open questions for that workflow:

- **Who lists what is wrong?** In both rounds the parent wrote the list from the user's short
  verdict. A wrong or thin list steers an agent wrong, so this step may need the user's eye.
- **How many rounds until a piece is approved?** The Bushes took one. Nothing else has been
  approved yet, so there is no number.
- **When to stop comparing with the Concept frame.** It is one image-model picture with its own
  inconsistencies. `DESIGN.md` is the rule where the two differ.
