// The painted Stage's source art: one job per piece. Run them with `bun run stage:art`.
//
// Almost every piece is an isolation edit of the Concept frame: the image model keeps one Layer of
// the frame where it is and paints everything else in one flat key colour, which
// scripts/stage-build.ts turns into alpha. So a piece keeps the frame's look and its place.
// Three kinds of piece are not in the frame, and scripts/stage-art.ts draws a card for each:
// - the barn, which the frame cuts at its right edge: painted from a card of the sprite;
// - the three trees of bg_trees that stand outside the frame: painted from a card of the layer;
// - the hedge, the bushes and the ground past the frame's edges: each is an extension, where the
//   card shows the end of the strip painted so far and the image model continues it.
// All of them take their look from art that came out of the frame.
export const FRAME = 'concept-art/renders/04-scenes/scene-environment.png';
/**
 * The foliage concept frame: the toon-shaded trees and the near bushes as separate mounds, chosen
 * by the user on 2026-12-08 (its .prompt.txt has the three edits that made it). The frame's two
 * trees are cut out of it; the other trees and the bushes take their look from it.
 */
export const FOLIAGE = 'concept-art/renders/04-scenes/scene-foliage.png';
/**
 * The hills frame: the hedge layer as rolling meadow hills with a hedgerow along the crest, chosen by
 * the user on 2026-12-08 (its .prompt.txt has the edit that made it). The hedge is cut out of it.
 */
export const HILLS = 'concept-art/renders/04-scenes/scene-hills.png';

/** The image model of a job that names none. */
export const MODEL = 'google/gemini-nano-banana-2.1';
/** The model the foliage was chosen on, and the one its pieces are painted with. */
export const FOLIAGE_MODEL = 'google/gemini-nano-banana-3';

export type Key = 'magenta' | 'blue';
export const KEYS: Record<Key, { name: string; rgb: [number, number, number] }> = {
  magenta: { name: 'pure magenta (#ff00ff)', rgb: [255, 0, 255] },
  blue: { name: 'pure blue (#0000ff)', rgb: [0, 0, 255] },
};

export interface Job {
  name: string;
  /**
   * Reference images, repo-relative. `card:barn` and `card:trees` are cards of the Original's art;
   * `extend:<piece>:<left|right>` is the card that shows that end of a finished piece.
   */
  refs: string[];
  key: Key;
  prompt: string;
  /** The image model; `MODEL` when not given. */
  model?: string;
}

const rest = (key: Key, others: string) =>
  `Replace everything else in the image (${others}) with one flat, uniform ${KEYS[key].name}: no gradient, no shadow, no texture, no outline around what is kept. Do not move, resize, restyle or repaint what is kept: same place, same size, same colours, same stylized 3D-rendered shading, same clean edges.`;

const isolate = (name: string, key: Key, keep: string, others: string): Job => ({
  name,
  refs: [FRAME],
  key,
  prompt: `Edit this image. ${keep}\n\n${rest(key, others)}`,
});

/** How much of a finished piece an extension card shows, as a share of the picture's width. */
export const OVERLAP = 0.3;

/**
 * Continue a strip past the end of `of`. The card shows that end of `of` at one side of the
 * picture and backdrop in the rest. An extension of an extension is named `<piece>-<side>2`.
 */
function extend(of: string, side: 'left' | 'right', what: string): Job {
  const key: Key = 'magenta';
  const far = side === 'right' ? 'right' : 'left',
    near = side === 'right' ? 'left' : 'right';
  return {
    name: of.endsWith(`-${side}`) ? `${of}2` : `${of}-${side}`,
    refs: [`extend:${of}:${side}`],
    key,
    // the hedge is cut out of the hills frame; its extensions match it on the same model
    ...(of.startsWith('hedge') ? { model: FOLIAGE_MODEL } : {}),
    prompt: `This image shows the ${far} end of ${what}, on a flat magenta backdrop. It fills the ${near} part of the image and stops at a straight vertical cut; ${far} of the cut there is only the backdrop.

Continue it from the cut all the way to the ${far} edge of the image, as one seamless piece: the same height, the same top and bottom levels, the same scale, the same colours, the same smooth stylized 3D-rendered volumetric shading, and the same clean edges (no visible brush strokes or gouache). Create new shapes; do not repeat the existing ones. Nothing shows where the cut was: no step in the silhouette, no gap, no seam, no change of colour; the first new shape overlaps the last existing one. Do not change the existing part at all: it stays exactly where and as it is.

Above and below it the backdrop stays one flat, uniform ${KEYS[key].name}: no gradient, no shadow, nothing else in the picture.`,
  };
}

/** The look of the foliage concept frame, in words, for the pieces painted from it. */
const TOON_LOOK = `toon-shaded stylized 3D look of a top-earning mobile game: big rounded 3D lumps, two or three clean tone bands with soft band edges, a bright rim light along the upper right, smooth surfaces, crisp clean silhouettes, no outline, no brush strokes, no gouache, no photoreal noise, nothing smaller than a few pixels`;

const BUSH_PROMPT = `Image 1 is a 1:1 silhouette template of a row of separate near bush mounds (flat olive placeholder shapes, each mound made of two or three overlapping round lumps, with thin dark guide lines where one lump overlaps another) on pure magenta (#ff00ff). Image 2 is the foliage concept frame of this game: its near bushes, in front of the trees and right above the grass lip, are the target design and look. Image 3 shows finished trees of the same stage.

Paint every mound of image 1 as a finished bush exactly like the bushes of image 2: in the ${TOON_LOOK}. Each big lump of image 1 is one rounded foliage lump and each small bump on top is a smaller leaf cluster, all built like the crowns of image 3's trees: soft toon leaf clumps whose outline is gently scalloped, never smooth balloons or plastic balls. Colour each mound with its sunlit upper right in bright yellow-green (#b8be32), its body in a rich yellow-green (#949d19), its lower left and the creases where lumps meet in a deeper olive green (#63741d), and a darker olive foot (#4c5d16) where the mound meets the ground. Keep the forms big and readable, as in image 2; do not break them into many small balls or single leaves.

CRITICAL MASK RULE: render ONLY inside the olive silhouettes of image 1, and fill them completely: no flat placeholder colour and no dark guide line may remain. Every pixel that is pure magenta (#ff00ff) in image 1 stays one flat, uniform ${KEYS.magenta.name}: keep every gap between the mounds empty, add no bushes, no grass, no soil, no shadow and nothing above or below the mounds. Do not move, widen, heighten or zoom any mound.`;

function extendBushes(of: string, side: 'left' | 'right'): Job {
  return {
    name: `${of}-${side}`,
    refs: [`card:bushes-extend:${of}:${side}`, 'stage/art/bushes.webp'],
    key: 'magenta',
    model: FOLIAGE_MODEL,
    prompt: `Image 1 is a 1:1 silhouette template of a row of separate near bush mounds (flat olive placeholder shapes, each made of two or three overlapping round lumps, with thin dark guide lines where lumps overlap) on pure magenta (#ff00ff). Image 2 is the finished middle part of the same bush row: the target look.

Paint every mound of image 1 exactly like the mounds of image 2, at the same scale: the ${TOON_LOOK}, in image 2's yellow-greens, with the same soft toon leaf clumps and gently scalloped outlines (never smooth balloons or plastic balls), and a darker olive foot where the mound meets the ground.

CRITICAL MASK RULE: render ONLY inside the olive silhouettes of image 1, and fill them completely: no flat placeholder colour and no dark guide line may remain. Every pixel that is pure magenta (#ff00ff) in image 1 stays one flat, uniform ${KEYS.magenta.name}: keep every gap between the mounds empty, add no bushes, no grass, no soil, no shadow and nothing above or below the mounds. Do not move, widen, heighten or zoom any mound.`,
  };
}

const HEDGE =
  "a far landscape of low rolling green meadow hills, smooth softly shaded 3D grassy slopes lit on the upper right and shaded in the folds, with a thin dark-sage hedgerow of fine, small, even foliage running along their crest, all softened by pale blue-green distance haze, ending at a straight level bottom edge; no outline, no brush strokes";

/** The pieces a job paints from: its `stage/art/<piece>.webp` and `extend:<piece>:` refs. */
export function readsFrom(job: Job) {
  return job.refs.flatMap((r) => {
    if (r === 'card:leaves') return ['trees', 'trees-more', 'bushes', 'bushes-left', 'bushes-right'];
    const m = r.match(/^stage\/art\/([\w-]+)\.webp$/) ?? r.match(/^extend:([\w-]+):/);
    return m ? [m[1]!] : [];
  });
}

export const jobs: Job[] = [
  {
    name: 'leaves',
    refs: ['card:leaves'],
    key: 'magenta',
    model: FOLIAGE_MODEL,
    prompt: `Edit this exact sprite sheet for a polished stylized 3D mobile game. This is a material change ONLY. Match the exact layout of image 1 pixel for pixel. Preserve all five tree trunks and branches, their silhouette, and every existing sunlit and shaded mass on every tree and on both horizontal strips of near bushes. Preserve the existing sizes, the gaps, and all margins. Flat uniform magenta (#ff00ff) stays flat magenta, all the way around every shape.

The tree crowns and bushes look like shiny plastic balls. Make all the foliage beautifully MATTE, with a little painterly leaf detail, like a highly finished digitally painted game background. Replace every round shiny spot with a small soft-edged cluster of broad overlapping leaf shapes in the local colour. Break up round surfaces with grouped scalloped foliage, a few curved leaf tips and organic patches of colour following the large shapes and light. The leaves are grouped in clumps, never individually outlined. Keep most surfaces quiet, with most detail at the transitions from light to shade. A few subtle shadow shapes tucked into folds. Velvety soft, diffuse warm upper-right light across each crown or mound as a whole, two to three broad values with gentle transitions. Soft ambient occlusion under overlapping masses. Golden ochre autumn trees with a sunlit honey top, warm ochre body and olive gold shade. Yellow-green bushes with deeper olive folds and shaded bases. Match the colours of the original sheet, keeping the colours restrained and clean. Avoid glossy highlights, sphere shading, perfect circles, white marks, visible brush strokes, speckle, grass, outlines, new objects, or any writing. NO changes to shape, size or position anywhere.`,
  },
  {
    name: 'cypresses',
    refs: ['card:cypresses', 'stage/art/tower.webp', 'stage/art/barn.webp'],
    key: 'blue',
    prompt: `Image 1 is a strict 1:1 silhouette mask showing EXACTLY 8 tall, soft far-distance cypress columns (6 grouped on the left third with the first cut by the left edge, a wide empty space in the middle, 1 solitary column on the right, and 1 near the far right edge) on a flat blue backdrop (#0000ff). Image 2 (windmill tower) and Image 3 (barn) are finished stage assets of this top-earning stylized 3D mobile game, showing the target polished stylized 3D-rendered look: smooth soft-shaded volumes, warm upper-right sunlight, crisp clean edges, no visible brush strokes and no gouache.

STRICT MASK & COUNT RULE (CRITICAL): Image 1 ALREADY shows 100% of the cypress columns! Render ONLY inside the 8 pale-green silhouettes of image 1. Every pixel that is pure blue (#0000ff) in image 1 MUST stay pure blue (#0000ff) — add ZERO extra columns, ZERO wider blobs beside the left group, and ZERO extra domes! Keep EVERY column's exact pixel position, narrow width, height, gently wavy vertical sides, soft ROUND dome tip, and the exact empty blue top (30%), bottom (22%), and middle margins of image 1.

Silhouette (CRITICAL): every cypress MUST remain a tall, narrow soft column with gently wavy sides and a soft ROUNDED dome tip — NEVER pointed, NEVER spiky, NEVER flame-shaped, NEVER pine/fir-shaped, and NEVER fat or wide.

3D volume, light and distant atmospheric haze: sculpt each column with subtle, smooth soft-shaded 3D undulating foliage lobes and very gentle volumetric shading from the upper-right sun (NO visible brush strokes, NO gouache painting, NO photorealistic noise), while heavily veiled in pale sky-blue-green atmospheric haze so they stay very pale, low-contrast, calm, and barely darker than the sky — clearly receding far behind the windmill and foreground trees: softly lit warm pale sage on the upper-right side (#bbcbb1), pale hazy sage-green body (#b0c8b7), and a very softly shaded cool sage-blue left side (#a0bdb1). Clean, soft 3D-rendered edges fading gently into the atmospheric distance — NO dark outline. Continue full foliage cleanly down to the bottom of each silhouette in image 1, with NO skinny stick trunks.

The backdrop is one flat, uniform ${KEYS.blue.name} everywhere around the 8 cypresses: no gradient, no ground, no sky, no shadow, nothing else in the picture.`,
  },
  isolate(
    'tower',
    'blue',
    "Keep only the tower of the windmill, exactly as it is painted: its boxy cap of upright planks in bright crimson red, the narrow ledge under the cap, its tapering body of broad upright planks in a dustier, darker red-brown that turns a little paler toward the foot, the second ledge below the window, the arched window with its sill and the arched door at the foot, both of them dark blue-grey openings. Do not redesign the tower: the same proportions, the same reds (never orange, never grey), the same thin dark maroon plank lines, the same flat and simple brushwork with few details. Remove the windmill's wheel completely: the four wooden spars, the four pink cloth sails, the ropes and the round hub. Remove also the soft dark shadows that the spars and the hub cast on the tower: there the planks have the same lit colour as the planks beside them. Also remove the tree that stands in front of the tower. Where the wheel, the tree, the hedge or the bushes hid the tower, continue its planks, its ledges and its outline in the same painted style, so the tower is whole and symmetrical from its cap down to the level where the grass begins.",
    'sky, sun, cypresses, wheel, hedges, trees, bushes, barn, grass, soil',
  ),
  isolate(
    'wheel',
    'blue',
    "Keep only the wheel of the windmill: its four wooden spars, its four pink patched cloth sails with their ropes, and the round wooden hub in the middle, at exactly the same angle. Remove the windmill's tower and the tree that stands in front of the wheel. Where the tree or the tower hid a spar or a sail, complete it in the same painted style, so the wheel is whole: four spars and four sails around the hub.",
    'sky, sun, cypresses, the tower of the windmill, hedges, trees, bushes, barn, grass, soil',
  ),
  {
    name: 'hedge',
    refs: [HILLS],
    key: 'magenta',
    model: FOLIAGE_MODEL,
    prompt: `Edit this image. Keep only the far landscape: the low rolling green meadow hills in the distance with the thin dark-sage hedgerow along their crest, exactly as they are painted: the same height, the same gentle crests, the same smooth soft 3D shading, the same haze, the same colours. Where the windmill, the trees, the near bushes or the barn hide them, continue the hills and the hedgerow in the same style, so they are one continuous band from the left edge of the image to the right edge, ending at a straight horizontal bottom edge at the level where the grass lip begins. Do not make them sharper, darker or more detailed than they are.

${rest('magenta', 'sky, sun, cypresses, windmill, trees, near bushes, barn, grass, soil')}`,
  },


  {
    name: 'trees',
    refs: [FOLIAGE],
    key: 'magenta',
    model: FOLIAGE_MODEL,
    prompt: `Edit this image. Keep only the two trees: the smaller leaning tree on the left and the big round tree in the middle, each with its whole trunk, branches and crown, exactly as they are painted: the same place, the same size, the same toon-shaded golden-ochre lumps, the same terracotta wood, the same clean edges. Where the windmill's sails, the bushes or the grass hide part of a tree, complete it in the same style, so each trunk runs down to the level where the grass lip begins.

${rest('magenta', 'sky, sun, cypresses, hedge, windmill, bushes, barn, grass, soil')}`,
  },

  {
    name: 'bushes',
    refs: ['card:bushes', FOLIAGE, 'stage/art/trees.webp'],
    key: 'magenta',
    model: FOLIAGE_MODEL,
    prompt: BUSH_PROMPT,
  },
  isolate(
    'ground',
    'magenta',
    'Keep only the ground: the fringe of fine bright yellow grass blades, the rows of chunky hanging yellow-green grass tufts, the orange-red soil bands and the rock slabs at the bottom, from the left edge to the right edge of the image. Remove everything that stands on or behind the grass, so that above the tips of the grass blades there is nothing.',
    'sky, sun, cypresses, windmill, hedges, trees, bushes, barn',
  ),
  {
    name: 'barn',
    refs: ['card:barn', FRAME],
    key: 'blue',
    prompt: `Image 1 is a layout card: the barn sprite of a 2D side-scrolling game on a flat blue backdrop. Image 2 is an approved frame of the same game in its new hand-painted look; its right side shows this same barn, cut off by the edge of the frame.

Paint the whole barn of image 1 in exactly the look of the barn in image 2: the same flat, simple cartoon painting with broad brushwork and few details, the same thin dark maroon drawn lines, the same cream-white posts, beams and X brace, the same coral-red roof with a light lower edge, the black window in the gable end with the bunch of yellow hay hanging out of it, the lit long wall at the right, the small lean-to roof at the right end, and the hay at its foot. Keep the barn's outline, size and position exactly as in image 1, and complete the part that image 2 cuts off.

Colours, exactly as in image 2: the gable end at the left is in shade and is a dark, warm red-brown (about #5a3028), clearly brown wood. It is never purple, violet or blue. The long wall is a warm brick red-brown (about #9a4a34). The trim is cream-white (about #e5d6bf) in the light and a slightly darker, greyer cream (about #b5b0a8) in the shade. It is never blue.

The backdrop is one flat, uniform ${KEYS.blue.name} everywhere around the barn: no gradient, no ground, no grass, no shadow, no sky, no outline around the barn. Nothing else in the picture.`,
  },
  {
    name: 'trees-more',
    refs: ['card:trees', 'stage/art/trees.webp'],
    key: 'magenta',
    model: FOLIAGE_MODEL,
    prompt: `Image 1 is a strict 1:1 silhouette template of three trees (flat golden-ochre crown silhouettes and flat terracotta trunk and branch silhouettes on pure magenta #ff00ff): a tall one on the left, a small one in the middle, and a medium one on the right. Image 2 shows two finished trees of the same stage: the target look.

Paint the three trees of image 1 as finished trees in exactly the look of image 2: the ${TOON_LOOK}. Each crown is a few big rounded golden-ochre lumps: bright warm gold on the sunlit upper right with a pale-gold rim (#e0c664), golden ochre in the body (#b68a30), clean olive-gold in the shade and between lumps (#75601f); never orange, never beige. Trunks and branches are smooth terracotta wood like image 2's (#b5714b lit, #a66343 body, #8f5b49 shaded). Give each of the three its own character within its silhouette, the way image 2's two trees differ: a different number, size and grouping of lumps. They are not copies of each other or of image 2's trees.

STRICT MASK RULE: render ONLY inside the silhouettes of image 1 and fill them completely. Every pixel that is pure magenta (#ff00ff) in image 1 stays one flat, uniform ${KEYS.magenta.name}: no ground, no grass, no shadow, nothing added. Do not widen, shift or resize any tree.`,
  },

  extend('hedge', 'left', HEDGE),
  extend('hedge', 'right', HEDGE),
  extend('hedge-right', 'right', HEDGE),
  extendBushes('bushes', 'left'),
  extendBushes('bushes', 'right'),
  extend(
    'ground',
    'left',
    'the long cut face of the ground: a fringe of grass blades, rows of hanging grass tufts, bands of orange-red soil and a row of rock slabs',
  ),
  extend(
    'ground',
    'right',
    'the long cut face of the ground: a fringe of grass blades, rows of hanging grass tufts, bands of orange-red soil and a row of rock slabs',
  ),
];
