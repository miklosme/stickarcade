# Concept art for the 3D graphics

Image-model concept renders of every non-UI sprite, made image-to-image from the original art. They
are the visual reference for the 3D modelling step.

## What is here

- `renders/02-cast/cast--hero-ring-head.webp`: the cast at true relative size. It is the style
  reference passed to every later render. `_overlay-sprites-on-cast.webp` draws the sprites in red
  over it as a silhouette check. `cast--hero-dark-head.webp` is the rejected alternative for the
  hero's head.
- `renders/03-objects/`: one render per game object, in the game's side-on view.
- `renders/04-scenes/`: three gameplay frames re-rendered.
- `renders/05-sheets/`: turnarounds for the skeleton-driven characters and the crate, the ground
  cross-section, the material board.
- `renders/06-charsheets/charsheet-warrior.webp`: the character sheet of the skeleton warrior. One
  character in neutral poses: the body in a T-pose without gear (front, three-quarter, side, back),
  the same body carrying its gear, the skull alone and the sword and shield alone. It is laid out
  from the four `charsheet-warrior-*` renders beside it; `-pose` and `-armed-pose` are the
  intermediate steps. The other characters have no sheet yet.
- Each render has a `.prompt.txt` beside it with the exact prompt and reference images.
- `prompts/`, `tools/`: the job files and scripts that made them.

Checked in: the renders as WebP, their prompts, and the tools. Not checked in (see the root
`.gitignore`): the PNG originals of the renders, contact sheets, the style and model comparisons, the
review notes, and `sprites/` and `inputs/`, which the tools rebuild.

## Notes to carry into modelling

These came out of the reviews and are not fixed in the images:

- Shield pick-up: the emblem should be a "!" (the render has the bar but no dot).
- Mud splat is glossy black, as in `03-objects/mud.webp`; the brown in `scene-crate-burst` is wrong.
- In the silhouette overlay the hero's forearms run slightly past the sprite and the octopus base
  is a few pixels wide. Match the sprite, not the render.
- The bean sprite has no eyes; the renders give it two small glints.
- The cast sheet predates two fixes (octopus eyes with pupils, thinner bean limbs). Where it and an
  object render disagree, the object render is right.
- Character sheet of the warrior: the shield's face has a soft ridge down its middle and the sword
  ends in a symmetric point. The approved render has neither (smooth face, slanted blunt tip). The
  limbs are thicker in the gear panel than in the T-pose panel; the T-pose panel is right.
- Stick limbs are only a few pixels wide at game size. Reviewers suggested an outline or rim pass,
  and not rendering the characters at reduced resolution.

## Regenerating

Needs the Vercel `ai` CLI and `cwebp` (`brew install webp`).

```sh
bun concept-art/tools/extract.ts   # every sprite as a contact sheet, into sprites/
bun concept-art/tools/cards.ts     # single-pose reference card per object, into inputs/
bun concept-art/tools/scene.ts     # staged gameplay frames drawn by the game's own drawWorld
bun concept-art/tools/crop.ts concept-art/renders/02-cast/cast--hero-ring-head.png \
  concept-art/inputs/ref-cast-bean.png 12 448 150 150 6   # the bean's reference, cut from the cast sheet
bun concept-art/tools/gen.ts concept-art/prompts/jobs-objects.ts [name ...] [--force]
```

The character sheet takes three more steps after the sheets, and ImageMagick (`magick`):

```sh
bun concept-art/tools/tpose.ts     # T-pose and A-pose diagrams from the rig's limb lengths, into inputs/
bun concept-art/tools/crop.ts concept-art/renders/05-sheets/turnaround-warrior.png \
  concept-art/inputs/ref-warrior-skulls.png 240 40 1000 200 2   # the turnaround's three skulls
bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets.ts   # run it twice, see below
bun concept-art/tools/charsheet.ts # lays the four renders out as one labelled sheet
```

Jobs run four at a time, and in `jobs-charsheets.ts` each body step reads the render of the step
before it (`-pose`, then `-body`; `-gear` and `-armed-pose`, then `-armed`), so run that file until
no job fails for a missing reference. Its header explains why the body takes two models.

`gen.ts` runs the jobs in a jobs file through `ai image` (default model
`google/gemini-nano-banana-2.1`), saves each render as a PNG with a WebP copy beside it, and skips
renders that already exist. Run the job files in order: cast, objects, sheets, scenes; later ones use
earlier renders as references, falling back to the WebP copy when the PNG is not there. The crop
needs the cast sheet as a PNG, so on a fresh clone re-render the cast first or convert its WebP.
When calling `ai` directly from a script, close stdin (`< /dev/null`), or it waits for prompt text
and hangs.

`contact.ts` tiles PNGs into one sheet for review and `overlay.ts` draws a sprite card over a render;
both read PNGs. `webp.ts` rewrites the WebP copies of everything already rendered.
