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
}

const rest = (key: Key, others: string) =>
  `Replace everything else in the image (${others}) with one flat, uniform ${KEYS[key].name}: no gradient, no shadow, no texture, no outline around what is kept. Do not move, resize, restyle or repaint what is kept: same place, same size, same colours, same brushwork, same drawn lines.`;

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
    prompt: `This image shows the ${far} end of ${what}, on a flat magenta backdrop. It fills the ${near} part of the image and stops at a straight vertical cut; ${far} of the cut there is only the backdrop.

Continue it from the cut all the way to the ${far} edge of the image, as one seamless piece: the same height, the same top and bottom levels, the same scale, the same colours, the same brushwork and the same drawn lines. Paint new shapes; do not repeat the existing ones. Nothing shows where the cut was: no step in the outline, no gap, no line, no change of colour; the first new shape overlaps the last existing one. Do not change the existing part at all: it stays exactly where and as it is.

Above and below it the backdrop stays one flat, uniform ${KEYS[key].name}: no gradient, no shadow, nothing else in the picture.`,
  };
}

const BUSH_PROMPT = `Image 1 is a complete silhouette mask of a low row of separate overlapping near bushes (flat green placeholder shapes with thin dark internal overlap lines) on pure magenta (#ff00ff). Image 2 shows two trees of the same game in its rich hand-painted gouache brushwork style, lit softly from the upper-right sun.

STRICT MASK RULE (CRITICAL): Image 1 ALREADY shows 100% of the bushes! Paint ONLY inside the green silhouette of image 1. Every pixel that is pure magenta (#ff00ff) in image 1 MUST stay pure magenta (#ff00ff) — add ZERO extra bushes, ZERO taller shapes behind them, ZERO leaves and ZERO grass tufts anywhere in the magenta area above or below image 1's exact silhouette! Keep every open valley and dip between the separate bush tops completely empty pure magenta.

Inside the green shapes of image 1, completely replace the flat placeholder fill with rich leafy painterly gouache brushwork matching image 2's painting quality (do NOT copy image 2's golden-ochre colours or trunks): paint layered clustered leaf shapes and visible broad directional brushstrokes that read crisply at game size, with subtle organic leafy scallops right along image 1's silhouette edge. Light each separate bush mound softly from the upper-right sun in a bright warm yellow-green bush palette: bright sunlit yellow-green leaf clusters and a lit rim along each mound's upper-right crest (#b8be32, #b0b62c), rich midtone yellow-green leaf clusters across each mound's body (#949d19), and deeper olive-green shaded cores, shadow depth along the overlap lines and darker shaded base (#63741d, #4c5d16), with gentle internal colour variation from leaf cluster to leaf cluster.

Outlines: draw a clear, organic hand-painted dark-olive outline (#555c0e) right along the outer scalloped silhouette of each separate bush and along the thin dark overlap lines of image 1 — the strongest and clearest outline of the three foliage layers since these bushes sit closest to the camera, slightly heavier on undersides and overlap creases and lighter on sunlit rims, never pure black ink.

Every magenta pixel of image 1 stays one flat, uniform ${KEYS.magenta.name}: no gradient, no grass, no soil, no shadow, nothing added outside image 1's exact silhouette.`;

function extendBushes(of: string, side: 'left' | 'right'): Job {
  return {
    name: of.endsWith(`-${side}`) ? `${of}2` : `${of}-${side}`,
    refs: [`card:bushes-extend:${of}:${side}`, 'stage/art/trees.webp'],
    key: 'magenta',
    prompt: BUSH_PROMPT,
  };
}

const HEDGE =
  'a long band of pale, hazy sage-green hedge: one flat, soft fill with a scalloped top of low rounded mounds and a straight, level bottom edge, with no separate leaves and no darker shapes inside it';

export const jobs: Job[] = [
  {
    name: 'cypresses',
    refs: ['card:cypresses', FRAME],
    key: 'blue',
    prompt: `Image 1 is a layout card showing 8 tall, soft far-distance cypress columns (6 grouped on the left third with the first cut by the left edge, a wide empty space in the middle, 1 solitary column on the right, and 1 near the far right edge) on a flat blue backdrop. Image 2 is the game's painted stage showing the pale hazy sky-sage palette and soft rounded cypress columns.

Paint ONLY the 8 cypress columns of image 1 in a soft, refined hand-painted gouache illustration style — keeping EVERY column's exact position, width, height, gently wavy vertical sides and soft ROUND dome tip from image 1, and leaving the wide empty middle completely empty pure blue (do NOT add any extra trees).

Silhouette (CRITICAL): every cypress MUST remain a tall, soft column with gently wavy sides and a soft ROUNDED dome tip — NEVER pointed, NEVER spiky, NEVER flame-shaped, NEVER pine/fir-shaped, and NEVER jagged feathered spikes! Keep the outer contour soft, round and undulating like image 1 and image 2.

Texture, light and haze: inside the soft column silhouettes, paint subtle, delicate broad gouache brushwork and soft rounded foliage clumps so they feel hand-painted rather than smooth flat clay, while staying almost flat, heavily hazed and barely darker than the pale sky: pale warm sage-green on the gently sunlit upper-right side (#bbcbb1), pale hazy sage-green body (#b0c8b7), and a very softly shaded cool sage-blue left side (#a0bdb1). Use almost no outline — soft painterly edges fading gently into the atmospheric distance, never a dark or cartoon border. Continue full foliage cleanly down to the bottom of each silhouette in image 1, with NO skinny stick trunks.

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
  isolate(
    'hedge',
    'magenta',
    'Keep only the pale, hazy, sage-green hedge band that runs across the middle distance behind the windmill and the trees, exactly as pale and soft as it is. It is not the bright yellow-green bushes near the grass: remove those. Where the hedge is hidden behind a tree trunk, the windmill, the barn or the near bushes, complete it in the same pale colours, so it is one continuous band of soft mounds from the left edge of the image to the right edge, filled solid from its scalloped top down to the level where the grass begins.',
    'sky, sun, cypresses, windmill, trees, the near bright bushes, barn, grass, soil',
  ),
  {
    name: 'trees',
    refs: ['card:trees-frame', FRAME],
    key: 'magenta',
    prompt: `Image 1 is a layout card: two trees of a 2D side-scrolling game (a smaller tree on the left and a larger tree in the middle) on a flat magenta backdrop. Image 2 is the game's painted stage showing the sun direction (up and to the right), the warm golden-ochre tree colour, and the hand-painted finish of the barn, windmill tower and ground.

Paint the two trees of image 1 from scratch in a rich hand-painted gouache illustration style consistent with the finished painted barn, windmill tower and ground of image 2 — with layered painterly leaf clusters rather than smooth clay blobs, no flat cel-shading, and no photorealistic micro-noise. STRICTLY keep the exact 16:9 full-frame framing, scale, positions, heights and empty magenta margins of image 1 — do NOT zoom in, enlarge, crop or shift the two trees (the small tree stays at the left, the medium tree stays in the center, and the top quarter, bottom fifth and right third of the image remain completely empty flat magenta; omit the dark knot hole on the middle tree).

Crowns & EXACT MATCHING GOLDEN-OCHRE COLOUR (CRITICAL):
- BOTH the smaller left tree AND the larger middle tree stand at the EXACT SAME foreground depth with ZERO atmospheric haze — paint BOTH trees with the EXACT SAME warm golden-ochre hue, saturation and brightness! Do NOT make the left tree pale, washed-out, foggy or peach-beige!
- Keep the colour strictly TRUE WARM GOLDEN OCHRE (with an earthy olive-gold undertone, matching the middle tree in image 2 — NEVER orange, NEVER tangerine, NEVER red-gold, NEVER washed-out beige!):
  * Bright sunlit upper-right leaf clusters: warm yellow-gold ochre (#d4b244, #cda33e) with a soft pale-gold rim (#e0c664) along the sunny upper-right crest.
  * Body midtone leaf clusters: warm golden-ochre (#b68a30, #9e7b28).
  * Shaded lower-left core and underside: clean warm olive-gold (#75601f, #5c4b16 — gentle 2.5:1 to 3:1 light-to-shadow ratio, never murky grey-brown).
- Build both crowns from layered, painterly clustered leaf masses with visible medium-sized leaf shapes and broad directional gouache brushwork that reads crisply at game size, with organic scalloped leaf-cluster silhouettes around the edges.

Trunks and branches: paint BOTH trunks identically in warm terracotta-brown bark with visible vertical painterly brushwork (#b5714b lit on the right, #a66343 body, #8f5b49 shaded left), flaring naturally at the foot and fanning into warm dark-brown branches (#5a4236) tucking into the shaded underside of the crown.

Outlines (CRITICAL): keep outlines VERY SOFT and LIGHT — NO heavy dark outline around the crown! Along the sunlit upper and upper-right edge of each crown there is NO dark line (just the bright pale-gold sunlit rim meeting the magenta backdrop cleanly); use only a thin, soft warm olive-ochre edge (#6b571c) gently tucked along the shaded underside and thin soft brown edges on the trunk. Keep each tree as one single connected painted shape with no floating detached leaves.

The backdrop is one flat, uniform ${KEYS.magenta.name} everywhere around the two trees: no gradient, no ground, no grass, no shadow, nothing else in the picture.`,
  },
  {
    name: 'bushes',
    refs: ['card:bushes', 'stage/art/trees.webp'],
    key: 'magenta',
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
    prompt: `Image 1 is a layout card: three trees of a 2D side-scrolling game on a flat magenta backdrop, a tall one, a small one and a middle-sized one. Image 2 shows two other trees of the same game in its bright, glowing hand-painted gouache illustration style.

Paint the three trees of image 1 in exactly the same rich warm golden-ochre hand-painted gouache illustration style as BOTH trees in image 2: ALL THREE trees stand at the same foreground depth with ZERO haze (never pale washed-out beige and never saturated orange — true warm golden ochre with olive-gold undertones matching image 2!). Build each crown from layered painterly clustered leaf masses with visible medium-sized leaf shapes and broad directional brushwork, lit brightly from the upper-right with warm yellow-gold sunlit clusters and a pale-gold sunlit rim on the upper-right, rich golden-ochre midtones across the body, a warm clean olive-gold shaded underside (gentle 2.5:1 to 3:1 light-to-shadow ratio, never murky grey-brown), and organic scalloped leaf-cluster edges; paint all three trunks in the same hand-painted terracotta bark brushwork that flares at the foot and fans into warm dark-brown branches under the crown; and keep the same very soft, light outlines (no dark outline along the sunlit upper crest, only a thin soft warm olive-ochre edge underneath). Keep each tree's outline, size and position as in image 1, and give each its own natural crown shape: they are three different trees, not copies of the trees in image 2 and not copies of each other. Where image 1 draws a dark knot hole in a trunk, keep it. The tree at the right is cut off in image 1: paint it whole. Keep each tree as one single connected painted shape with no floating detached leaves.

The backdrop is one flat, uniform ${KEYS.magenta.name} everywhere around the trees: no gradient, no ground, no grass, no shadow. Nothing else in the picture.`,
  },
  extend('hedge', 'left', HEDGE),
  extend('hedge', 'right', HEDGE),
  extendBushes('bushes', 'left'),
  extendBushes('bushes', 'right'),
  extendBushes('bushes-right', 'right'),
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
