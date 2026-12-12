# Stage: the painted 2D stage

The Stage is 2D: a stack of painted pictures that scroll at different speeds (parallax), with the
3D Cast in front of them. It is drawn by the game today. **What it should look like is in
`DESIGN.md`; read it first.** This file is how it is built.

## Why it is not 3D

The Stage was built as Blender Models first (barn, windmill, ground, trees, cypresses, hedge,
bushes). That was dropped on 2026-12-07, and the Models, their build scripts and their textures
were deleted. Don't bring them back.

- **The game cannot show what 3D geometry gives.** Its camera is orthographic and only scrolls
  sideways, so each Layer slides as a flat card. The viewing angle is fixed. The sun and moon move independently of the camera.
- **The image model already produces the polished stylized 3D-rendered look.** Generating the 2D
  Layers with the image model (matching `stage/art/barn.webp`, `stage/art/tower.webp`, and
  `stage/art/ground.webp`) gives smooth soft-shaded 3D volumes, crisp edges, and consistent upper-right
  lighting without needing Blender geometry or shaders for the backdrop.

3D stays for what the player watches closely or what moves through the play plane: the Cast and
the Props (`AGENTS.md`, "Scope").

A shadow that one Layer casts on another needs no Model either. The Wheel shadow is drawn from the
wheel's picture ("The Wheel shadow", below).

## How it is put together

Nine pictures, back to front. The game draws each at the place the Original draws the layer or
sprite it replaces, so the parallax is the Original's.

| Layer       | Replaces           | Parallax rate | Source art                                                        |
| ----------- | ------------------ | ------------- | ----------------------------------------------------------------- |
| `sky`       | `bg_sky`, `s_sun`  | fixed         | drawn by the build: a gradient and the sun                        |
| `cypresses` | `bg_thujas`        | 0.9           | painted from a layout card of the frame's columns                 |
| `tower`     | `s_windmill`       | 0.8           | isolated from the Concept frame                                   |
| `wheel`     | `s_windmill_wheel` | 0.8           | isolated from the Concept frame                                   |
| `hedge`     | `bg_bigbushes`     | 0.7           | the hills, isolated from the Hills frame, with extensions (`hedge-left`, `hedge-right`, `hedge-right2`) |
| `barn`      | `s_barn`           | 0.6           | painted from the sprite, in the frame's look                      |
| `trees`     | `bg_trees`         | 0.5           | the frame's two cut out of the Foliage frame (`trees`); the other three painted from a card of `bg_trees` (`trees-more`) |
| `bushes`    | `bg_smallbushes`   | 0.3           | painted inside slices of the mound mask (`stage/masks/bushes.webp`) |
| `ground`    | `bg_ground`        | 0 (the world) | isolated from the Concept frame                                   |

- The wheel is its own picture and turns about its hub by `g.windmill`, as the sprite does.
- The wheel casts the Wheel shadow on the tower. The renderer draws it; it is in no picture.
- The ground is drawn after the Cast, like `bg_ground`, so its grass stands in front of their feet.
- The Haze of a far Layer is painted into its picture. The renderer adds none.
- `s_hero_highlight` is still the Original's sprite, between the trees and the bushes.

## The pipeline

```sh
bun run stage:art [name ...] [--force]   # 1. paint the source art with the image model
bun run stage:build                      # 2. cut it to alpha and assemble the layers
bun run stage:surfaces [name ...] --force # 3. extract normals for changed solid layers
bun run stage:normals                    # 4. pack the runtime atlas
bun run stage:widget                     # 5. the preview, to show the user
bun run stage:render [out.png]           #    or a still, to compare with the Concept frame
```

### 1. Source art (`stage/`)

`stage/jobs.ts` holds one job per piece; `bun run stage:art` runs them and writes
`stage/art/<name>.webp` (lossless) with its `.prompt.txt`. A finished piece is skipped without
`--force`.

- **A piece is an isolation edit of the Concept frame**
  (`concept-art/renders/04-scenes/scene-environment`): the image model keeps one Layer of the
  frame, completes what other Layers hid, and paints everything else in one flat key colour. So the
  piece has the frame's look, and most pieces stay where the frame has them.
- **The key is magenta for green and gold things, blue for red and pink things** (the windmill,
  the barn, and the cypresses, whose first render on magenta came back with a pink gradient).
- **The barn is not an isolation edit.** The frame cuts it at the right edge. It is painted from a
  card of the sprite on a blue backdrop, with the frame as the look.
- **The foliage layers (`trees`, `trees-more`, `cypresses`, `bushes`, `hedge`) are rendered in the
  same polished stylized 3D-rendered look as the barn, windmill tower, and ground** (clean readable
  sculpted forms, smooth soft-shaded volumes, soft upper-right light, soft ambient occlusion in
  crevices, crisp edges, subtle stylized texture, no visible brush strokes or gouache):
  - **The trees and the near bushes follow the Foliage frame**
    (`concept-art/renders/04-scenes/scene-foliage`, chosen by the user on 2026-12-08 from a set of
    prototypes): toon-shaded 3D foliage, a crown of a few big rounded lumps with two or three clean
    tone bands and a bright rim, the small tree leaning with a lopsided crown, and the bushes as
    separate mounds with gaps between them. Its pieces are painted with Nano Banana 3
    (`FOLIAGE_MODEL`), the model it was made with; the other pieces keep the default model.
  - `trees` is an isolation edit of the Foliage frame: its two trees, completed down to the grass
    lip. `trees-more` paints the other three trees from `card:trees` (their silhouettes in the
    pre-PR trees footprint `stage/masks/trees.webp`) with the finished `trees` as the look, each
    tree asked to differ from the others. In the build, `trees()` puts each `trees-more` tree into
    its box of the mask and trims paint more than 3 game pixels outside the mask. The frame's two
    trees keep their own outlines: they are scaled together (the big tree to its mask height) and
    each stands with its trunk's foot where the mask's tree has its foot, after the trim.
  - `cypresses` uses `card:cypresses` (the eight soft round-tipped, gently wavy column silhouettes
    at the frame's positions and heights, on pure blue) paired with `stage/art/tower.webp` and
    `stage/art/barn.webp` so every column keeps its soft rounded column species and pale sky-sage
    haze with smooth 3D volumetric shading and no peg trunks; the build softly trims any paint more
    than 3 game pixels outside the eight `CYPRESS_CARD` silhouettes.
  - **The `hedge` layer is now hills:** low rolling meadow hills with a hedgerow along the crest,
    an isolation edit of the Hills frame (`concept-art/renders/04-scenes/scene-hills`, chosen by the
    user on 2026-12-08 after round mounds, a box hedge, a wood edge and a hedge with poplars). A
    band of mounds read as a hazier copy of the near bushes. `hedge-left`, `hedge-right` and
    `hedge-right2` extend it on `FOLIAGE_MODEL`. It shows through the gaps between the bush mounds.
  - `bushes` (`bushes`, `bushes-left`, `bushes-right`) uses exact 1:1 cards sliced from the mound
    mask `stage/masks/bushes.webp` (flat olive mounds with thin dark guides where lumps overlap, on
    pure magenta). The mask is drawn by `bun scripts/stage-bush-mounds.ts`: separate mounds of
    different widths across the whole 1700-wide layer, each two or three big lumps with smaller
    clusters along the top, from a fixed seed. Change the mounds there and run it, then paint the
    bushes again. `bushes` takes its look from the Foliage frame and `stage/art/trees.webp`;
    `bushes-left` and `bushes-right` from `stage/art/bushes.webp`. In the build, `bushes()`
    stitches the three slices at 1:1 and trims paint more than 3 game pixels outside the mask.
  - **Leaf detail** comes from one final colour pass over the assembled trees and bushes.
    `bun run stage:art leaves --force` builds a card in the cache from the five source pictures,
    then asks Nano Banana 3 for broad matte leaf clusters. It saves the result in
    `stage/art/leaves.webp`. Run this job again whenever those pictures change. If a layer
    changes size, update `foliage` in `scripts/stage-build.ts` before making the card. The
    two bush rows should split in a gap. Check the paint against `.cache/stage/card-leaves.png`
    before building.
- **What the frame does not show is painted separately.** The frame shows 853 of a layer's 1000 to
  2000 game pixels.
  - `trees-more` holds the three trees that stand outside the frame (above).
  - An extension (`hedge-left`, `ground-left`, ...) continues a strip past one end. Its card shows
    the last 30% of the finished strip (`OVERLAP`) at the near side of an empty backdrop, and the
    image model paints on from the cut. `bushes-left` and `bushes-right` are not extensions of this
    kind: each is another 853-wide slice of the bush silhouette (above).
  - `bun run stage:art` runs four image requests at a time, and a job waits for the selected jobs
    whose output it paints from (`stage/art/<piece>.webp` and `extend:<piece>` refs), so
    `bun run stage:art trees bushes --force` paints the trees first.
- The model is the default Google image model (`MODEL` in `stage/jobs.ts`; a job's `model`
  overrides it) at 16:9 and 2K (2752 × 1536, about 3.2 picture pixels
  to a game pixel). `AGENTS.md`, "Image models" applies. The run needs the `ai` CLI, the gateway
  key and ImageMagick, as in `concept-art/README.md`, "Regenerating".
- **The tower's art has no shadow of the wheel in it.** Its prompt asks for the shadows that the
  frame has on the tower to be painted over, because the renderer draws the Wheel shadow and it
  turns.
- **Read every new piece before building with it.** What the image model got wrong so far:
  - It painted another tower: an orange body, a grey cap, a brown window and door. The prompt now
    names the tower's parts and their colours, and says not to redesign it.
  - It moved and enlarged the tower, the hedge and the bushes. The build puts them back (below).
  - Asked for mounds inside plain ellipses, it painted smooth plastic balloons. The mound mask has
    smaller clusters along each top, and the prompt asks for the crowns' leaf clumps.
  - It changed colours: the bushes came back yellow, the hedge and cypresses greyer, the tower at
    full colour. The build matches them to the frame again.
  - An earlier isolation of the bushes painted a row of grass under them and thin trunks under the
    cypresses; painting both from clean layout cards avoids both, and `bushes` tucks its straight
    base behind the solid grass lip (`bottom: 376`).
  - An extension came back with a step in the outline at the cut, with another kind of leaf, or
    much taller than the strip. The build does not repair these: render it again.

### 2. The build (`scripts/stage-build.ts`)

Reads the source art, writes the layers to `public/assets/stage/<layer>.webp` at twice game size
and their places to `src/game/stage.json`. Both are checked in. It takes about 20 seconds. The
numbers that place things are in `LAYOUT` at the top of the script.

- **Key to alpha.** The backdrop's colour is read from the picture's corners. An edge pixel has
  the backdrop's share taken out again, and the colour under transparent pixels is filled from the
  nearest paint, so a filtered edge has no fringe.
- **Frame to layer.** The Concept frame is the game's view at its starting camera (`viewX` 574).
  A kept pixel's column in its layer follows from that layer's parallax rate.
- **Past the frame.**
  - Hedge and ground: the extensions are stitched onto the frame's strip. Each one lies over the
    strip's last 30% and takes over in a short cross-fade, after its colours are matched to the
    strip's. The ground keeps the painted overhang past both world edges (`x: -23`, `w: 2047`,
    covering world x `-23..2024`, 4094 px at 2×) so camera shake (up to ±8 game pixels) never
    exposes its edge.
  - Bushes: the three slices are placed 1:1 at fixed layer columns (`bushes-left` at 0, `bushes`
    at 410, `bushes-right` at 1007), each 853 game pixels wide, with 64-game-pixel cross-fades
    where they overlap. Paint that reaches more than 3 game pixels outside `stage/masks/bushes.webp`
    is trimmed, with a 2-pixel feather.
  - Trees are placed one by one: the frame's two trees stand where the mask has them, and the three
    of `trees-more` stand where `bg_trees` has its other three, at those trees' heights, in the
    colours of the frame's two.
  - `paintLeaves` unpacks the colour pass onto the assembled trees and bushes. It keeps the
    redder wood, skips uncertain key edges and leaves alpha untouched. The silhouettes,
    normal maps and tree shade still follow the original large forms. The surface shader
    uses softer relief and edge transmission on these two layers so the moving light
    preserves the leaf shapes even in the golden afternoon.
  - Cypresses continue to both sides as mirrored copies of the frame's row.
- **Put back.** The hedge is scaled as a whole so that the highest crest of the frame's part stands
  at `top` (304, where the Hills frame has it) and its straight bottom edge at `bottom`, behind the
  ground; an extension that is painted taller stands taller. The bushes are not
  scaled: their slices are already at game size. The tower is scaled to the height of `s_windmill` and centred on its origin. The barn
  is scaled to the frame's barn and set where the frame has its left edge.
- **Colours.** Cypresses and bushes are matched to the frame: the mean and spread of each
  colour channel are moved onto those of rectangles of the frame where that Layer shows unhidden
  (`REFERENCE`). The tower is darkened and gets a light Haze instead: the two amounts were fitted
  to the frame's cap. Trees, hedge, wheel, barn and ground keep the colours they came with (a layer
  with no `REFERENCE` is not matched).

### 3. In the game (`src/game/`)

- `stage.ts` says where each layer goes for a camera position: `stageBack` for everything behind
  the Cast, `stageGround` for the ground. The widget and the Stage render use the same functions.
- The painted layers keep fractional offsets through projection. In live play, `renderViewX`
  interpolates the pan at up to 60 fps between the last two completed camera positions.
  Shake stays on the current tick. The light mask, tree shade and grass masks use the same
  fractional position. The Cast, particles, and shadows share that camera. The simulation keeps its own `Game.viewX`.
- `render.ts` draws them: `drawWorld` and `drawGround` take `painted` (default on). With it off
  they draw the Original's layers, which `concept-art/tools/scene.ts` needs for its reference
  frames.
- `App.tsx` loads the layers as textures after the atlas pages, and the logo after them. That is
  six atlas pages, nine layers and the logo in one batch, and a WebGL 2 fragment shader is only
  sure of 16 textures: there is no room for another, so a tenth layer has to share a picture with
  another one.
- This is rendering only. Nothing in `engine.ts` changed (`AGENTS.md`, "Gameplay is frozen").

### Normal maps for the painted layers

`bun run stage:surfaces` extracts camera-space surface normals for the eight solid layers from
the **assembled** colour artwork. It uses Nano Banana 3 through AI Gateway (`FOLIAGE_MODEL`),
ImageMagick and the same key as `stage:art`. Supply layer names to limit a run. Completed layers
are skipped unless you pass `--force`. The output in `stage/surfaces/` is checked in so normal
builds work offline.

`scripts/stage-surfaces.ts` centres each layer on black and folds long strips into rows to
preserve detail. Each row is registered to the source by comparing foreground masks over nearby
offsets. A mismatch above 12% stops the build. Inspect each result against the painting for
shifted details and inverted slopes. Red points right, green up, blue toward the camera. To
repeat registration from the cached raw outputs use `--cached --force`.

`bun run stage:normals` adds bevels from the actual alpha, converts green to point down, and packs
the directions into `public/assets/stage/surfaces.webp`. Blue carries edge transmission on still
layers and gloss on the wheel. The atlas layout is shared with the shader in `src/game/stage.ts`.
Still layers use one texel per game pixel and the turning wheel uses two. Keep a gutter around
each region when changing layer sizes. The light tests check for overlaps.

### The wheel's height and flat picture

The wheel turns, so light painted into it turns with it. The game lights its edges from where the
sun stands, with a normal map, and draws it from a flat picture that has the hub's painted
highlight taken out (`RENDERING.md`, "The light system").

```sh
bun run stage:height [--force]   # the image model: stage/art/wheel-height.webp
bun run stage:normals            # the normal atlas and wheel.flat.webp
```

- `scripts/stage-height.ts` asks the image model for a height map of
  `public/assets/stage/wheel.webp` (white is nearest the camera: the hub highest, then the ropes
  and the rounded spars, the patches, the cloth lowest), registers it onto the wheel's silhouette
  and writes `stage/art/wheel-height.webp` (2× the layer) with its prompt and the registration
  beside it in `wheel-height.prompt.txt`. Read the height map before building from it: a model
  that keeps the picture's painted light in it makes one side of every spar higher.
- `scripts/stage-normals.ts` combines it with the extracted directions in the normal map (red: lean to the picture's right,
  green: down the picture), and adds a bevel along the silhouette, which the height map does not
  have. `RELIEF`, `BEVEL` and `SMOOTH` set how strong it is.
  - _The grain._ The height map is smooth by design, and a smooth beam under a highlight reads as
    plastic. So the paint's own fine light and dark (the picture less a blurred copy) is added as
    relief: a groove where the paint is darker. On the wood it is drawn out along the line to the
    pivot, the way every spar's grain runs, which keeps the painted lines and drops the speckle;
    the cloth takes a little of it as it is, the hub none (`GRAIN`). The cloth is told from the
    wood by its colour (pink, its blue near its green); its torn edges get a thinner bevel
    (`CLOTH_BEVEL`).
  - _Blue is the gloss_ (`SHEEN`), not how far the normal points out of the picture: the game
    rebuilds that from red and green. The wood's ridges are dull, its grooves duller, the cloth
    has none and the hub is polished (`RENDERING.md`, the lit material).
- It also writes `wheel.flat.webp`: `wheel.webp` with the hub made the same all the way round.
  The hub is a round cap in the middle of the turn, so its painted highlight circled the pivot
  as the wheel turned. Each ring of the cap about the pivot gets the ring's mean colour (`HUB`),
  and the game puts the highlight where the sun has it. The spars and the sails keep their paint.
  The 2D reference and the preview’s Painted mode still use `wheel.webp`.
- After rebuilding the wheel painting, run `bun run stage:height --force` and
  `bun run stage:surfaces wheel --force`, then `bun run stage:normals`. The two inputs must
  line up with the new picture.

### The light on the Stage

The surface shader relights each layer using the moving sun, moon and Glow lights (`RENDERING.md`).
The fixed sky and its painted sun stay on the menu. In play the sky is drawn in the shader.
The glow in the hayloft and mill follows their window colours and UVs in `light-surface.ts`.
Check both openings at night if their art changes.
Keep `SUN` in `src/game/light.ts` aligned with `LAYOUT.sun` in `scripts/stage-build.ts`.
The camera rates of the trees and bushes in `stage.ts` set the projection of Tree shade.
`bun run stage:render` still renders the painted reference. Use `bun run game:shot light`
for interactions with the Cast.

### The Wheel shadow

The Concept frame has the wheel's shadow on the tower. The wheel turns in a plane parallel to the
tower's face. The shadow is the wheel's silhouette moved away from the sun or moon, turning
with the wheel. In play the offset changes sides as the light moves past the tower.

- `SHADOW` in `stage.ts` holds how it looks: how far it lies from the wheel (the sun is up and to
  the right, so it lies down and to the left), how soft its edge is, and the colour the tower is
  multiplied by in full shadow. The numbers were fitted to the frame.
- `stageBack` gives the tower's draw a `shadow`: the wheel's draw, moved to where the shadow lies.
- Three places draw it, and each does the same: the wheel's silhouette, blurred, cut to the tower's
  paint, multiplied onto the tower.
  - The game: the batch's fragment shader in `render.ts`. For a pixel of the tower it reads the
    wheel's picture, which the batch has bound already, so it needs no texture and no draw of its
    own.
  - The widget: `src/viewer/stage-widget.html`, on a second canvas.
  - The Stage render: `scripts/stage-render.ts`, with ImageMagick.
- Change all three when the way a shadow is drawn changes. A change of `SHADOW` reaches all three.

## Showing the Stage to the user

```sh
bun run stage:widget     # writes .cache/stage/stage.html
```

Pass the file to T3's `html_preview`, then to `html_render` with the `contentHeight` the preview
returned. Show it without being asked after every change the user should judge.
The preview opens in the first afternoon's soft light using the game's WebGL shaders.
Opening and Gold show the same sun position below and above the 20,000-point threshold.
Choose Opening then Play day for a 24-second preview of a low-scoring run. Choose Gold then
Play day to see the richer afternoons and the aurora. Back to menu plays the Scoreboard return. These controls
exist only in the preview. Select Shield or Bonus and drag across the scenery to move a light,
or switch to Normals to inspect the directions.
Painted and Concept also work without WebGL 2. The preview draws
the layers as the game does, with a slider for the camera (so the parallax shows), a button that
stops the wheel, and a button that lays the Concept frame over the Stage at the frame's camera
position. It is a snapshot: build and show it again after a layer changes.

```sh
bun run stage:render [out.png] [--view X] [--wheel DEG] [--size WxH]
```

Writes a Stage render: the Stage alone, 1376 × 768 like the Concept frame, at the frame's camera by
default (`.cache/stage/stage.png`). Read it beside the Concept frame to judge a change, and render
`--view 0` and `--view 1147` too: the ends of the world show the parts the frame does not.

## Changing the Stage

- **A piece looks wrong:** change its prompt in `stage/jobs.ts`, run `bun run stage:art <name>
--force`, read the new picture, then build. A new render may sit elsewhere or have other colours,
  so check `LAYOUT` and `REFERENCE` against it.
- **A piece sits wrong or has the wrong size or colour:** change `LAYOUT` or `REFERENCE` in
  `scripts/stage-build.ts` and build.
- **The Wheel shadow lies wrong, or is too soft or too dark:** change `SHADOW` in
  `src/game/stage.ts`. No build is needed; make the widget or the Stage render again.
- **The sun moves, or the trees change:** the flare, the shafts and the trees' shade follow the
  layers by themselves; `SUN` in `src/game/light.ts` has to be moved by hand. Check with
  `bun run game:shot light`.
- **Don't paint over a layer by hand** in `public/assets/stage/`: the next build overwrites it.

## Known faults

- The barn's drawing is a little more detailed than the rest of the Stage.
- The tower's foot is wider than the frame's.
- The cypresses repeat as mirrored copies past the frame's view.
- The hedge has a faint vertical join where its right extension begins.
