# Concept art for the 3D graphics

Image-model concept renders of every non-UI sprite, made image-to-image from the original art. They
are the visual reference for the 3D models of the cast and the props. The stage is not modelled: its
2D layers are cut out of `renders/04-scenes/scene-environment` (`STAGE.md`).

## What is here

- `materials/` holds the seven unrigged GLBs from the material experiment and the earlier
  Sheep's fleece in `sheep/fleece.glb`. The four enemy scripts in `blender/scripts/` cut and
  rig these meshes. The Octopus's pupil mask travels inside its body GLB.
  See [Rebuilding the four enemies](../MODELS.md#rebuilding-the-four-enemies).
- `renders/02-cast/cast--hero-ring-head.webp`: the cast at true relative size. It is the style
  reference passed to every later render. `_overlay-sprites-on-cast.webp` draws the sprites in red
  over it as a silhouette check. `cast--hero-dark-head.webp` is the rejected alternative for the
  hero's head.
- `renders/03-objects/`: one render per game object, in the game's side-on view. `cypresses`,
  `hedges` and `trees` are the greenery of the stage, one render per stage layer (`bg_thujas`,
  a stretch of `bg_bigbushes`, `bg_trees`), made from the layer as the game draws it with the
  approved `scene-environment` frame for the look (`prompts/jobs-greenery.ts`). They are shown at
  full colour, without the haze of the stage. They were made as references for 3D models of the
  greenery, which are gone; the game's greenery comes from the concept frame.
- `renders/04-scenes/`: three gameplay frames re-rendered, and `scene-foliage`, the Foliage frame:
  a Stage render with its trees and near bushes repainted by Nano Banana 3 in three edits (its
  `.prompt.txt`), the user's choice of 2026-12-08 for those pieces (`STAGE.md`); and
  `scene-hills`, the Hills frame, with the hedge repainted as rolling hills and a hedgerow, the
  user's choice for the hedge on the same day.
- `renders/05-sheets/`: turnarounds for the rig-driven characters and the crate, the ground
  cross-section, the material board.
- `renders/06-charsheets/charsheet-warrior.webp`: the character sheet of the Skeleton Warrior. One
  character in its rest pose: the body in a T-pose without gear (front, three-quarter, side, back),
  the same body carrying its gear, the skull alone and the sword and shield alone. It is laid out
  from the four `charsheet-warrior-*` renders beside it; `-pose` and `-armed-pose` are the
  intermediate steps. `charsheet-warrior-skeleton.webp` is the same sheet with a body of bones, the
  one the Skeleton model follows.
- `renders/06-charsheets/charsheet-bean.webp`: the character sheet of the bean, laid out from the four
  `charsheet-bean-*` renders beside it: the whole bean in a T-pose (front, three-quarter, side, back),
  the bite (leaning forward with the mouth open), the body alone and the hand and foot enlarged. The
  crates have no sheet yet.
- `renders/06-charsheets/charsheet-stickman.webp`: the character sheet of the stickman, laid out from
  the four `charsheet-stickman-*` renders beside it: the body in a T-pose with the head facing forward
  (front, three-quarter, side, back), the game's idle pose with the head turned to the camera, the
  head alone, and the rod ends and joints enlarged.
- `renders/06-charsheets/charsheet-stickman-faces.webp`: the stickman's expressions, sixteen faces
  seen from the front, laid out from the four `charsheet-stickman-faces-*` renders beside it. He is a
  grumpy man who wants the monsters to leave him alone. Only the eyes move: the lids (tilt, height),
  the pupils (where they sit, how much shows) and, for a few, a mark in place of each eye (chevron,
  spiral, cross, closed arc). `tools/faces-stickman.ts` lists the expressions, what the game would
  use each for, and the numbers of each eye. The game's face system is built from them
  (`RENDERING.md`, "The stickman's face"): Side-eye, Look up and Glare are its gaze, Blink its
  blink. Of the other twelve it has ten: the user dropped Bored and Content (2026-12-09). Its
  Furious keeps large pupils under the lids and its Unimpressed is two heavy lids, both changed
  from the sheet at the user's request, and Annoyed is for a punch or a kick that hit nothing.
- `renders/06-charsheets/charsheet-octopus.webp`: the character sheet of the octopus, laid out from the
  four `charsheet-octopus-*` renders beside it. It has no arms or legs, so there is no T-pose: the
  rest pose is the dome at rest (front, three-quarter, side, back), with the dome from above and one
  eye enlarged, and the tentacle alone, standing straight, at the scale of the body. The fourth panel
  is the attack on its hit frame, from the game view, three-quarter and the front.
- `renders/06-charsheets/charsheet-sheep.webp`: the character sheet of the sheep, laid out from the
  four `charsheet-sheep-*` renders beside it. It is a quadruped, so there is no T-pose: the whole sheep
  stands square as in `s_sheep_run` frame 1 (side, front, three-quarter, back, from above). The other
  panels are the head alone (front, side, from below, and with the jaw open from the side and
  three-quarter), the fleece alone from five sides, and one leg with its tip enlarged.
- `renders/07-logo/`: concepts for the logo of the 3D version (`prompts/jobs-logo.ts`). The
  Skeleton's skull is the first reference of every one. The first seven are one idea each. The user
  chose `logo-graffiti`, the original logo rebuilt in 3D (2026-12-07); the six `logo-graffiti-*`
  renders are variations of it. Of those the user chose `logo-graffiti-wood` (2026-12-07): the
  game's logo is cut out of it by `bun run logo:build`.
- `renders/08-ui/`: eight 2K source-art sheets for the 25 remade 2D UI sprites (35 frames: 24 remade
  Original UI sprites plus the 2-frame sound-toggle button), rendered on flat chroma-key green
  (`#00ff00`) from layout cards with `logo-graffiti-wood` as style reference (`prompts/jobs-ui.ts`,
  `bun run ui:art`), then keyed, fitted to each sprite's exact size and origin, and packed by
  `bun run ui:build` (`ART.md`).
- `renders/09-share/`: the four Share illustrations, key art of the fight on Nano Banana 3 from
  the cast sheet and the Foliage frame (`prompts/jobs-share.ts`). They are illustrations, not
  references: the beans have faces and the camera has perspective. `bun run share:build` cuts them
  to 1200 × 630, lays the logo over the sky and writes them to `public/share/` with their Share
  pages (`src/share.ts`).
- Each render has a `.prompt.txt` beside it with the exact prompt and reference images.
- `prompts/`, `tools/`: the job files and scripts that made them.

Checked in: the renders as WebP, their prompts, and the tools. Not checked in (see the root
`.gitignore`): the PNG originals of the renders, contact sheets, the style and model comparisons, the
review notes, and `sprites/` and `inputs/`, which the tools rebuild.

## Notes to carry into modelling

These came out of the reviews and are not fixed in the images:

- Shield pick-up: the emblem should be a "!" (the render has the bar but no dot).
- The white patches in the soil of the original ground are pools of water. The 3D version has none.
  The first renders read them as pale boulders. These were removed from `ground-section` and the
  three `04-scenes` frames by an edit with the default Google model, pasted back through a soft mask around
  each stone, so the rest of each frame is unchanged. The `.prompt.txt` files still give the
  original prompts. The job files now ask for soil with nothing set into it.
- Mud splat is glossy black, as in `03-objects/mud.webp`; the brown in `scene-crate-burst` is wrong.
- In the silhouette overlay the hero's forearms run slightly past the sprite and the octopus base
  is a few pixels wide. Match the sprite, not the render.
- The bean sprite has no eyes; the renders give it two small glints.
- The cast sheet predates two fixes (octopus eyes with pupils, thinner bean limbs). Where it and an
  object render disagree, the object render is right. It also predates the Skeleton's body of bones
  (`charsheet-warrior-skeleton`) and leaves out the octopus's tentacle, so a picture of the whole
  cast needs those two sheets as references beside it, as in `prompts/jobs-share.ts`.
- Greenery: the `trees` render spaces its five trees evenly and draws them larger than the layer,
  where the layer has two pairs close together on the right; its crowns are more orange than the
  layer's olive-gold. The `hedges` render stops with a straight cut at its right edge; the hedge is a
  continuous band.
- Character sheet of the Skeleton: the shield's face has a soft ridge down its middle and the sword
  ends in a symmetric point. The approved render has neither (smooth face, slanted blunt tip). The
  limbs are thicker in the gear panel than in the T-pose panel; the T-pose panel is right.
- Character sheet of the bean:
  - No approved render shows the mouth; the sprite only cuts a wedge out of the silhouette. The red
    inside and the pink tongue of the bite panel are a new design, waiting for the user's verdict.
  - The bite panel's pose is the rig's bite frame 5 (the body leans 18 degrees forward, the top half
    opens 55 degrees) on the T-pose figure. Its figures are squatter than the T-pose panel's and their
    feet are round; the T-pose panel and the hand-and-foot panel are right.
  - The side views hollow the front of the body like a kidney bean and round its top into a dome. The
    sprite's front is nearly straight (a hollow of 1 to 2 px) and its top tapers. Match the sprite.
  - The body-alone panel's view from above shows a brim at the front. The body is round seen from above.
  - The foot of the hand-and-foot panel is longer than the sprite's, which is 6 px from heel to toe.
- Character sheet of the stickman:
  - The approved turnaround's side view shows the head in profile. The approved render and the sprite
    show the face to the camera, so the sheet takes the head to be turned on the neck in the game. Its
    T-pose panel has the face looking forward; the idle-pose panel shows the turn. How far the head
    turns is not in the rig and waits for the user's verdict.
  - The idle-pose panel is the rig's idle frame (`s_stickman_stand`). How far the elbows and feet
    sit toward the camera is taken from the turnaround's front view, because the sprite has no
    depth. Its rods bend in smooth curves and its legs are straight; the rig has sharp joints and a
    slightly bent near knee.
  - The head panel's view from above is seen from a little behind and draws the shell as a dome with a
    brim. Seen from above the shell is a round ball cut off at the rim. The heads of that panel have a
    thin dark outline; there is none.
  - The joints panel merges the rods with fillets at the chest and the hips. The sprite gives no
    reason for or against them.
  - The neck is 4 px long between the ring and the chest joint in the sprite. The head panel's stub is
    longer.
- Character sheet of the octopus:
  - The sprite draws the dome turned toward the camera: the near eye on the face, the far eye on the
    front rim. Read as two eyes on a round dome, that is a face turned 28 degrees from the game camera
    toward the facing, with an eye 51 degrees to each side of it. The body panel's front view looks
    that face in the eyes; the game view lies between its front and three-quarter views.
  - The domes of the body panel are about 4% narrower than the sprite's, which is 78 px wide at the
    ground and 85 px tall. They also tuck in at the ground, like the approved render; the sprite's
    sides run straight into the ground. Match the sprite.
  - The three-quarter and side views of the body panel have a faint dimple on the back of the dome.
    Nothing is there.
  - The sprite draws each eye as a black ring with a white shine. The white ball with a black pupil is
    the approved render's design, and no approved render settles where the pupils point. On the sheet
    both pupils look the way the face does, so a pupil is not at the top of its ball: the eyes panel
    shows it off-centre. That is a choice, waiting for the user's verdict.
  - The eyes panel draws a soft lip around the ball where it meets the body. The approved render has
    none.
  - The tentacle panel follows s_oct_attack frame 9, the one frame that draws the tentacle straight:
    17 px thick at the ground, 12 px at half height, 110 px long (the rig's longest chain; frame 9
    shows the top 90 px). The sprite's thickness changes from frame to frame, and the approved render's
    tentacle is thicker (about 22 px at the ground). The panel narrows a little too sharply a third of
    the way up, and its view from above shows rings. The tentacle is smooth and round.
  - The attack panel is the rig's hit frame, s_oct_attack frame 13: the dome squashed to 75 px, the
    eyes moved up, the tentacle lashing forward. Its tentacle is placed in the plane of the body's
    axis; the sprite has no depth, so that is a choice. Its far eye sits on the rim as a whole ball.
- Character sheet of the sheep:
  - No approved render shows the mouth; the sprite only opens a gap in the black head (run frames 6 to
    8, jump frame 1). The red inside and the pink tongue follow the bean's bite panel and are a new
    design, waiting for the user's verdict. The open-jaw views have the skull raised 25 degrees and
    the jaw dropped 20, the change from `s_sheep_jump` frame 0 to frame 1.
  - The ears are on the turnaround's front and three-quarter views only; the sprite and the approved
    side render have none. The sheet keeps them. Whether the sheep has ears waits for the user's
    verdict. Seen from the game view an ear should lie inside the head's outline; the whole-sheep
    panel draws it against the wool.
  - The whole-sheep panel's head is larger and more pointed than the sprite's standing head, which
    stands 12 px out of the fleece and is 19 px tall. Its wool has more and smaller lobes, with harder
    creases, than the approved render; the fleece-alone panel is closer to it. Match the sprite for
    the outline.
  - In the whole-sheep panel all four legs leave the fleece at one height. In the sprite the outer
    legs show from 5 px higher up, beside the fleece's lower corners.
  - The fleece-alone panel's side view arranges the lobes like a flower and does not follow the
    sprite's outline.
  - The leg panel's rod is thinner than the sprite's stroke, which is 3.5 px wide on a leg of 24 to 27
    px from pivot to hoof. Half of that length is inside the fleece.
- Stick limbs are only a few pixels wide at game size. Reviewers suggested an outline or rim pass,
  and not rendering the characters at reduced resolution.

## Regenerating

Needs the Vercel `ai` CLI (the npm package `ai-cli`; its binary `ai` must be on the `PATH`) with an
AI Gateway key in `AI_GATEWAY_API_KEY`, and `cwebp` (`brew install webp`) or ImageMagick for the WebP
copies.

```sh
bun concept-art/tools/extract.ts   # every sprite as a contact sheet, into sprites/
bun concept-art/tools/cards.ts     # single-pose reference card per object, into inputs/
bun concept-art/tools/scene.ts     # staged gameplay frames drawn by the game's own drawWorld
bun concept-art/tools/crop.ts concept-art/renders/02-cast/cast--hero-ring-head.png \
  concept-art/inputs/ref-cast-bean.png 12 448 150 150 6   # the bean's reference, cut from the cast sheet
bun concept-art/tools/gen.ts concept-art/prompts/jobs-objects.ts [name ...] [--force]
bun concept-art/tools/gen.ts concept-art/prompts/jobs-greenery.ts   # after jobs-scenes.ts: reads scene-environment
```

The character sheet takes three more steps after the sheets, and ImageMagick (`magick`):

```sh
bun concept-art/tools/tpose.ts     # T-pose and A-pose diagrams from the rig's limb lengths, into inputs/
bun concept-art/tools/crop.ts concept-art/renders/05-sheets/turnaround-warrior.png \
  concept-art/inputs/ref-warrior-skulls.png 240 40 1000 200 2   # the turnaround's three skulls
bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets.ts   # run it twice, see below
bun concept-art/tools/charsheet.ts # lays the four renders out as one labelled sheet
```

The bean's sheet is made the same way, from its own diagrams and job file:

```sh
bun concept-art/tools/tpose.ts bean   # T-pose and bite diagrams, from s_bean_stand's outline and the rig
bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets-bean.ts   # run it twice, as above
bun concept-art/tools/charsheet.ts bean
```

Its T-pose held on the default Google model. Only the bite panel runs on GPT Image, because Nano
Banana left the body upright when asked for the forward lean, in words and from the diagram.

The stickman's sheet, from its own diagrams and job file:

```sh
bun concept-art/tools/tpose-stickman.ts   # T-pose and idle-pose diagrams, from the rig and s_stickman_stand's ring
magick concept-art/renders/05-sheets/turnaround-stickman.webp /tmp/turnaround-stickman.png
bun concept-art/tools/crop.ts /tmp/turnaround-stickman.png \
  concept-art/inputs/ref-stickman-heads.png 230 30 950 200 2   # the turnaround's three heads
bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets-stickman.ts   # run it twice, as above
bun concept-art/tools/charsheet.ts stickman
```

All four of its panels held on the default Google model, both poses from their diagrams.

The stickman's expressions, from their own diagrams and job file:

```sh
bun concept-art/tools/faces-stickman.ts   # one diagram per row of four faces, into inputs/
bun concept-art/tools/gen.ts concept-art/prompts/jobs-faces-stickman.ts
bun concept-art/tools/charsheet.ts stickman-faces
```

All four rows held on the default Google model. It levelled the lids of Annoyed at a tilt of 12
degrees, and kept them at 16. On Glare the pupils sit under the middle of the lids; the diagram has
them toward the right.

The octopus's sheet, from its own diagrams and job file:

```sh
bun concept-art/tools/tpose-octopus.ts   # four pose diagrams, from the sprite's outline and the rig
bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets-octopus.ts   # run it twice: the attack reads the body
bun concept-art/tools/charsheet.ts octopus
```

All four of its panels held on the default Google model. Two needed a second render with a measured
fact in the prompt: the body came out 14% too tall until the prompt gave its height against its
width, and the tentacle's view from above twice too large until it gave the disc's width.

The sheep's sheet, from its own diagrams and job file:

```sh
bun concept-art/tools/tpose-sheep.ts   # three pose diagrams, from the pixels of s_sheep_run frame 1 and the rig
bun concept-art/tools/gen.ts concept-art/prompts/jobs-charsheets-sheep.ts
bun concept-art/tools/charsheet.ts sheep
```

All four of its panels held on the default Google model. The head needed a smoother diagram, because
the first one followed the sprite's pixel steps and the render kept its corners. The leg's tip came
out as a hook until the prompt described it as a vertical cylinder that ends in a hemisphere.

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
