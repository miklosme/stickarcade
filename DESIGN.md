# Design: the look of StickArcade 3D

Read this before making or changing anything that is seen: a model, a texture, a light, an effect,
a piece of the stage. It says what the game should look like and why. `MODELS.md` says how to build
the 3D cast, `STAGE.md` how to build the 2D stage, and `concept-art/README.md` lists what each
concept render gets wrong.

The pictures behind it are in `concept-art/renders/`. Open them; words do not replace them.

## The target

**The polished look of a top-earning stylized action game on a phone.** In practice that is six
things, and a piece of work that misses one of them is not finished:

1. **It reads at phone size, at a glance.** The game view is 853 × 480 game pixels and a character is
   about 1.5 cm tall on a phone. A shape that needs a close look to be understood is wrong.
2. **Shapes are chunky, confident and a little exaggerated.** Few big forms, round corners, wide
   bevels. Nothing thin, fiddly or ruler-straight.
3. **Surfaces are clean, stylized 3D-rendered.** Smooth soft-shaded volumes, crisp edges, subtle
   stylized surface texture, and soft ambient occlusion in crevices — like the barn, windmill tower,
   and ground. No visible brush strokes or gouache painting, nothing photographed, nothing generated
   by a noise function, and nothing left as flat bare clay.
4. **Colour is clean, saturated and warm,** and shadows are colours too, never black or grey.
5. **The cast owns the frame.** It is the darkest, crispest, most saturated things in it. The
   stage is softer and paler the farther back it stands.
6. **Everything looks finished and made by one hand.** No part falls back to default shading, flat
   untextured colour or accidental darkness.

## Two registers: the cast and the stage

The concept art holds two looks, and the game uses both on purpose.

|         | The cast                                                                    | The stage                                                                  |
| ------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| What    | Stickman, Skeleton, octopus, sheep, bean, crates, planks, pick-ups, effects | Sky, sun, cypresses, windmill, hedge, barn, trees, bushes, ground          |
| Look    | Clean premium 3D, like a well-made toy                                      | Polished stylized 3D-rendered backdrop (matching the barn, tower, ground)  |
| Made as | 3D models in Blender                                                        | 2D layers generated with the image model (never Blender)                   |
| Surface | Smooth, one distinct material each, soft shading                            | Smooth soft-shaded 3D volumes, crisp edges, subtle stylized texture        |
| Edge    | No drawn line: light, bevels and a bright rim                               | Crisp clean edges with soft ambient occlusion and sunlit rims              |
| Source  | `02-cast`, `03-objects`, `05-sheets`, `06-charsheets`                       | `04-scenes/scene-environment`, plus `stage/art/{barn,tower,ground}.webp`   |

- `04-scenes/scene-action` shows the cast and stage together: black rubber limbs and a glossy blue
  dome in front of a softer, hazed stage. That contrast in value, saturation, and haze is what keeps
  limbs a few pixels wide readable.
- **The whole stage shares the polished stylized 3D-rendered look of the barn, windmill tower, and
  ground** (`stage/art/barn.webp`, `stage/art/tower.webp`, `stage/art/ground.webp`): clean readable
  sculpted forms, smooth soft-shaded volumes, soft upper-right sunlight, subtle stylized texture,
  and soft ambient occlusion — no visible brush strokes or hand-painted gouache.
- **The stage is flat 2D layers on purpose.** The game's camera is orthographic and only scrolls
  sideways, so depth comes from parallax, haze, and overlap, not from Blender geometry (`STAGE.md`).

### Which picture wins

For the cast and the props:

1. **The game's own sprite** for outline, size and place. Gameplay depends on it.
2. **The object render or character sheet** for construction, materials and the third dimension.
3. **This file** where the pictures are silent.

For the stage:

1. **`04-scenes/scene-environment`, the concept frame,** for everything that is seen: shape, colour,
   line, texture, light, haze, and the size and place of each piece in the frame.
   `bun run stage:render` draws the stage at the same size, so the two compare pixel for pixel.
   For the trees and the near bushes, **`04-scenes/scene-foliage`, the Foliage frame**, overrides it
   (the user's choice, 2026-12-08): toon-shaded trees, the small one leaning, and the bushes as
   separate mounds. For the hedge, **`04-scenes/scene-hills`, the Hills frame**, does (the same day):
   rolling meadow hills with a hedgerow along the crest.
2. **The game's own layer** for where a piece stands outside the frame, and for its parallax.
   Nothing in the stage touches gameplay, so a piece need not keep its sprite's outline.
3. **This file** where the frame is silent.

## Shape

- **Big forms first.** A tree crown is one mass of five to nine lumps, not forty bubbles. A bush is
  two or three mounds. A rock band is a row of large slabs. If a part does not show at 853 × 480,
  leave it out.
- **Round and soft-cornered.** Every board edge has a bevel wide enough to catch the sun (1.5 game
  pixels or more). No knife edges, no perfect spheres either: lumps are slightly flattened and
  lean on each other.
- **Wobble.** Plank widths differ, long edges bow a little, posts lean a degree or two, gaps are
  uneven. It is made by hand, not drawn with a ruler. Too much reads as broken: keep it gentle.
- **Taper and flare.** Trunks flare at the foot, the windmill tower narrows upward, spars widen
  toward the tip, cypresses taper to a round tip.
- **Scallops are this world's signature edge.** Foliage and grass end in chains of rounded
  leaf-shaped lobes, each a different size (about 1 to 2) and tilt. Not bumps of noise and not
  spikes.
- **Worn edges are chunky.** Torn cloth, chipped plank ends and rock tops have a few big notches,
  not fine fray.
- **Nothing smaller than 2 game pixels** (about 3 pixels of the concept frame). Finer detail
  shimmers on a phone. Leave it out or paint it soft and low in contrast.

## Edges and creases

Stage pieces have crisp, clean edges defined by lighting, form, and soft ambient occlusion — like
the barn, windmill tower, and ground (`stage/art/barn.webp`, `stage/art/ground.webp`) — rather than
thick hand-drawn ink outlines.

- **Crevice occlusion, not ink borders:** where one form overlaps another (lobe over lobe, grass
  tufts over soil, plank seams), use a darker, more saturated shade of the thing's own colour
  (olive green in bush crevices, olive-gold under a crown, maroon in red-wood seams, deep red-brown
  between rocks). Never black, never grey, never a thick hand-drawn outline.
- **It softens with distance.** Far layers (hedge, cypresses) have very soft, low-contrast edges
  and crevices that fade gently into atmospheric haze. A far thing must not have a sharper or darker
  edge than a near one.
- **A soft sunlit rim sits along the sunny upper-right side:** pale gold along the top of a tree
  crown, bright yellow-green on a bush crest, a warm lit edge on a roof panel, spar, or rock.
- **The cast has no outline, with two exceptions.** It is dark already and gets a bright rim of light.
  The Skeleton and the Sheep carry a subtle contour, as on the Skeleton's character sheet: a thin
  line (0.7 game px) around the outer silhouette only, in a darker, greyer shade of each part's own
  colour, never black on a light part (`RENDERING.md`).

## Colour

- **Shadows keep their colour.** The shadow side of a thing is its own hue, darker and a little
  cooler: maroon for red wood, olive for gold leaves, deep green for yellow-green, red brown for
  soil. Light to shadow is about three to one, not ten to one.
- **Nothing in the stage is black.** The darkest surfaces are about `#3c2828` (the barn's shaded
  wall). Only holes go darker: a window, a knot hole, a crevice between rocks, and those are a
  warm near-black such as `#330c05`, or a deep blue-grey in the distance (`#354d59`).
- **Light sides lean yellow, shadow sides lean cool.** White trim is cream in the sun (`#e5d6bf`)
  and blue-grey in shade (`#8ea0ab`).
- **Saturation and contrast rise toward the camera.** The far layers are pale blue-green, the near
  bushes and grass a strong yellow-green, the soil at the very front the most saturated colour of
  the stage.
- **No pure white, no neutral grey, no pure black** anywhere in the stage.
- **One hue family per thing.** Variety inside a thing comes from value and a small hue drift
  (board to board, lobe to lobe), not from new colours.

### Palette of the stage

Measured from `scene-environment`, as seen there (with the haze of each layer). A layer should
come out like this in the stage render; the build matches the far layers to the frame
(`STAGE.md`, "The build").

| Thing          | Light                         | Body                 | Shadow                  | Notes                                               |
| -------------- | ----------------------------- | -------------------- | ----------------------- | --------------------------------------------------- |
| Sky            | `#9fc3e0` top                 | `#bedae5`            | `#e5f0e7` horizon       | The sun is a soft cream-white glow                  |
| Cypresses      | `#bbcbb1`                     | `#b0c8b7`            |                         | Almost flat, barely darker than the sky             |
| Windmill tower | `#975558` cap                 | `#907474` body       | `#616067`               | Paler toward the foot: `#9c8684`. Window `#354d59`  |
| Windmill spars | `#b58e8a` top edge            | `#71504e`            | `#4c3b3b`               |                                                     |
| Windmill sails | `#e6b0a1`                     | `#ce9085`            | `#b4888d`               | Patches a step lighter or darker                    |
| Hills (hedge)  | `#acc991` lit slope           | `#9db772`            | `#a4bb8f` hazed folds   | Hedgerow `#647c5b`, its lit tops `#6bb45c`          |
| Barn walls     | `#9a4a34` long wall           | `#884a34`            | `#422c28` gable end     | Lines a darker maroon                               |
| Barn trim      | `#e5d6bf`                     | `#cec7ba`            | `#8ea0ab`               |                                                     |
| Barn roof      | `#d0adaa` lower edge          | `#c86566`            | `#4b181c` underside     |                                                     |
| Hay            | `#ecc93c`                     | `#bd9739`            | `#977025`               |                                                     |
| Tree crown     | `#cda33e` top                 | `#b68a30`, `#987329` | `#6b571c`               | Deepest `#48390a`. The far tree is paler: `#c8a865` |
| Tree trunk     | `#b5714b`                     | `#a66343`            | `#8f5b49`               | Branches `#4d3a30`, darkest `#301b14`               |
| Near bushes    | `#b0b62c` rim                 | `#949d19`            | `#63741d`               | Line `#5f650d`                                      |
| Grass blades   | `#d8cc4e`                     | `#beb72a`            |                         | A bright yellow fringe                              |
| Grass lip      | `#d4c52e`                     | `#aba31d`            | `#867915`               | Line `#4f4506`                                      |
| Soil           | `#c25924`                     | `#b74d1f`            | `#86331a` under the lip | Crack lines `#642513`                               |
| Rocks          | `#e48a52` top edge, `#b34d22` | `#943617`            | `#712712`               | Crevice `#330c05`                                   |

## Light

- **One sun, up and to the right of the stage,** where `scene-environment` shows it. (The style
  text says "upper left"; the frame wins.) It is warm.
- **A cool, flat fill from the sky** lifts every shadow to the three-to-one of the Colour section.
- **Form shows in two or three tone steps:** a lit top, a body, a shadow underside, with soft but
  short transitions between them. Not one smooth gradient from white to black, and not hard cel
  bands.
- **Every thing sits on the ground:** a soft contact shadow under a character, a dark ragged shadow
  under the grass lip, a darker foot on a bush.
- **The stage keeps the painted light as its base.** The renderer uses each layer's normals
  to turn the highlights toward the sun and pick up nearby coloured light. Every piece is lit from the same sun, up and
  to the right, as the concept frame has it. A piece lit from another side is wrong.
- **A picture that turns carries no painted edge light.** The wheel and the planks turn, and a
  painted light would turn with them. The renderer lights their edges from where the sun stands
  (`RENDERING.md`, "The light system"): a matte light on the wood's edge in the wood's own
  colour, never a white shine.
- **Play opens in the menu's soft afternoon light.** Let the sun move quietly while the
  Stickman runs in. Sunset brings the first big change of colour. From 20,000 points,
  afternoons turn golden. A deep blue sky and cool shade set off the amber light on the
  crowns, grass and Cast. Broad shafts and finer streaks
  fan through gaps in the trees and fade as a crown covers the sun. Keep them behind the Cast
  so even a jump across the disc leaves the Stickman's eyes clear. The trees shade the grass
  and take the shine off what stands under them. Pick-ups and both auras light nearby surfaces
  in their own colours, even in shade. Keep the pick-ups quiet so the large pool of light
  around the Stickman feels like a reward when he activates one.
- **Night keeps the play plane readable.** Blue-violet distance, cool moonlit edges and a
  pale lift behind the Cast keep black limbs distinct. The windows hold a little amber light.
  Fireflies hover near the bushes. Keep the stars and occasional meteor small. Reserve the
  moving green and violet aurora for runs above 100,000 points.
- **A model of the cast carries no baked light.** The renderer lights it, from the stage's sun.
- **The cast gets a clear light rim** on the sun side, so black limbs separate from what is behind
  them.

## Surface

Stage surfaces have the polished stylized 3D-rendered finish of the barn, windmill tower, and
ground: smooth soft-shaded volumes with subtle stylized texture.

- **Smooth volumetric shading.** Light wraps cleanly around rounded lobes, planks, and rocks with
  soft ambient occlusion in creases and gentle colour variation between forms. No visible gouache
  brush strokes or sketchy paint marks.
- **Subtle stylized detail, used sparingly:** clean plank seams and soft wood grain on buildings,
  smooth bevelled facets and gentle speckles on soil/rocks, and plump sculpted foliage lobes on
  trees, bushes, hedge, and cypresses.
- **Low contrast inside a shape, clear readability at the silhouette.** Surface detail must not
  break the big readable 3D volumes.
- **Never** visible brush strokes, gouache textures, photo textures, procedural noise, tiling that
  shows its repeat, fine fibres, scratches, rivets or nails.
- **On a model of the cast: geometry or texture?** Geometry for what changes the outline, catches
  the light or casts a shadow at game size. Texture for what is painted on a surface, never light
  and shadow. The full rule and the tools are in `MODELS.md`, "Textures".
- **The cast is the opposite:** smooth, one material each, and each material unmistakable. Satin
  charcoal-black rubber (stick figures, bean), matte ivory bone, semi-gloss cool steel with a
  bright bevel, matte wool in a few large lobes, opaque glossy blue jelly, glossy red (pick-ups),
  warm painted wood with broad grain (crate, planks). `05-sheets/material-board` shows them.

## Depth

The stage is a row of flat layers, like a paper theatre, each paler than the one in front. They
are flat pictures in the game too, and each scrolls a little slower than the one in front of it.

| Layer, back to front | Haze                           | Line             | Paint               |
| -------------------- | ------------------------------ | ---------------- | ------------------- |
| Sky and sun          |                                | none             | a smooth gradient   |
| Cypresses            | strongest: nearly sky-coloured | almost none      | faint               |
| Windmill             | light: it keeps its colour     | soft             | visible plank lines |
| Hills (hedge)        | strong, pale blue-green        | none             | smooth slopes       |
| Barn                 | very light                     | clear            | clear               |
| Trees                | none on the near ones          | clear            | clear               |
| Near bushes          | none                           | strongest        | clear               |
| Grass and soil       | none, the most saturated       | clear            | clear               |
| Cast                 | none                           | none (rim light) | none                |

- The haze is painted into each layer's picture. The renderer adds none.
- Haze is a pale blue-green mist (`#dbeae9`), thicker near the ground. It lowers contrast and
  saturation; it is not grey.
- The grass in front must never hide the cast's feet.

## The stage, piece by piece

What `scene-environment` shows. Sizes and places come from the game's layers.

- **Cypresses.** Tall soft sculpted 3D columns with gently wavy sides and a round dome tip, in loose
  groups of different heights. Pale, heavily hazed and low-contrast: barely darker than the sky,
  with smooth soft-shaded 3D foliage volumes (like a far-distance stylized 3D render, no visible
  brush strokes), a slightly warmer sunlit upper-right edge, a pale sage body, a softly shaded cool
  sage-blue left side, and clean soft edges fading gently into the distance.
- **Windmill.** A tapering tower of broad upright planks of uneven width, with a boxy plank cap in
  a brighter crimson above a dustier body, two ledges, an arched window and an arched door, both
  dark blue-grey. Plank seams have crisp edges with a few nicks and cracks. Four thick spars
  with subtle wood grain, a light top edge and chipped ends. Four flat pink sails, each torn
  differently, with lighter and darker patches, stitches, and rope loops at the spar. The tears and
  the chipped ends are shape. The wheel casts a soft shadow on the tower, down and to the left of
  each spar and sail: the tower's own reds, darker and bluer (`#4c4551` on the cap), never black.
- **Hills (the hedge layer).** As in the Hills frame: low rolling meadow hills in the middle
  distance, overlapping one behind the other, with smooth softly shaded 3D grassy slopes (lit on the
  upper right, shaded in the folds) and a thin dark-sage hedgerow of fine, even foliage along each
  crest. Hazed pale blue-green, so it reads as far landscape. No round lumpy mounds: they would
  read as hazier copies of the near bushes, which stand in front of it and show it through their
  gaps.
- **Barn.** Seen three-quarter: a dark gable end at the left, a lit long wall at the right, a coral
  roof with soft panel lines and a light lower edge. Upright planks of uneven width with dark
  maroon seams. Thick cream posts, beams and an X brace, slightly irregular. A black window in the
  gable with a bunch of hay hanging out, more hay at the foot, a small lean-to at the right edge.
  **The gable end is in shade and still clearly red-brown wood:** its planks read, and its trim
  turns blue-grey.
- **Trees.** Toon-shaded 3D, as in the Foliage frame. A smooth terracotta trunk that flares at the
  foot and fans into dark-brown branches under the crown. The crown is a few big rounded lumps of
  soft leaf clumps, shaded in two or three clean tone bands with soft band edges: warm gold in the
  sun with a bright pale-gold rim along the upper right, golden ochre in the body, clean olive-gold
  in the shade and between lumps. No outline, no brush strokes. **Each tree has its own
  character:** the small one in the frame leans, with a bent trunk, a side branch and a lopsided
  crown; no tree is a scaled copy of another.
- **Near bushes.** Separate mounds of different widths, standing apart with gaps where the hedge
  shows through, now and then one leaning on the next. Each mound is two or three big rounded lumps
  with smaller leaf clusters along its top, in the trees' toon shading: bright yellow-green in the
  sun, rich yellow-green in the body, olive green in the shade and the creases, and a darker olive
  foot on the ground. Never smooth balloons, never a continuous band.
- **Grass.** On top, a thin fringe of fine, bright yellow blades of uneven height. Over the edge,
  two or three rows of chunky rounded tufts like hanging leaves, each with a lighter top and a
  darker lower edge, casting a dark ragged shadow on the soil.
- **Soil and rocks.** Level bands of orange-red soil divided by thin dark crack lines, with soft
  blotches and a few specks. Below, a row of large angular rock slabs with a lighter top edge and
  deep crevices between them. No pools of water and no pale stones.

## Checks before calling a piece done

1. **Phone size.** Scale the stage render to 853 × 480, or look at it from across the room. The
   piece still reads, and nothing shimmers or turns to mush.
2. **Squint.** With the eyes half closed the big tone steps and the outline are still there.
3. **Side by side.** The render next to `scene-environment`, the piece cropped out of both at the
   same place. Compare shape, line, colour and paint one at a time, and sample colours instead of
   trusting the eye.
4. **Turned** (a model). In the model widget it holds up from every side: no holes, no flat
   cut-outs where depth is expected, no paint stretched along a side.
   **Scrolled** (a piece of the stage). In the stage preview, with the camera moved from one end of
   the world to the other: no seam, no cut edge, no fringe of the key colour, and no copy that
   reads as a copy.
5. **In its place.** It does not pull the eye from where the cast stands, and it is no stronger
   than the layer in front of it.

## What this look is not

- Not clay: smooth lumps in one flat colour.
- Not plastic: glossy highlights on wood, leaves or soil.
- Not realistic: photo textures, fine grain, natural-looking leaves.
- Not cel-shaded anime: hard two-tone bands and black ink.
- Not low-poly: flat facets as a style. Facets appear only on rocks, and bevelled.
- Not dark: no crushed shadows, no black holes where a wall is in shade.
