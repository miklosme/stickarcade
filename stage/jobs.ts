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

const HEDGE =
  'a long band of pale, hazy sage-green hedge: one flat, soft fill with a scalloped top of low rounded mounds and a straight, level bottom edge, with no separate leaves and no darker shapes inside it';

export const jobs: Job[] = [
  isolate(
    'cypresses',
    'blue',
    'Keep only the far row of tall, pale, hazy grey-green cypress columns, exactly as many as there are, exactly as pale and soft as they are, each with its own shape. Where a cypress is hidden behind the windmill, a tree, the hedge or the barn, complete it in the same pale colour, so every column is whole and runs straight down, at its full width and without a trunk, to the level where the grass begins. A cypress cut by the edge of the image stays cut by it. The haze belongs to the cypresses only: the backdrop is exactly the same blue at the top, in the middle and at the bottom.',
    'sky, sun, windmill, hedges, trees, bushes, barn, grass, soil',
  ),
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
  isolate(
    'trees',
    'magenta',
    'Keep only the two trees with golden crowns and brown trunks: the small one at the left and the large one in the middle. Complete each trunk straight down to the ground where bushes hide its foot, ending at the level where the grass begins.',
    'sky, sun, cypresses, windmill, hedges, bushes, barn, grass, soil',
  ),
  isolate(
    'bushes',
    'magenta',
    'Keep only the near row of bright yellow-green bushes with the dark olive outline, the ones that stand just behind the grass. They are not the pale hazy hedge band farther back: remove that. Where a bush is hidden behind the barn or a tree trunk, complete it. Where the grass hides the foot of a bush, complete the bush downward in its darker lower-band colour to one straight horizontal base line at the level where the grass begins.',
    'sky, sun, cypresses, windmill, the pale hedge band, trees, barn, grass, soil',
  ),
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
    prompt: `Image 1 is a layout card: three trees of a 2D side-scrolling game on a flat magenta backdrop, a tall one, a small one and a middle-sized one. Image 2 shows two other trees of the same game in its new hand-painted look.

Paint the three trees of image 1 in exactly the look of the trees in image 2: the same golden crown built from a few big soft lumps, lighter on top and olive underneath, with small leaf scallops along its lower edge and a pale rim on the sunny side; the same smooth terracotta trunk that flares at the foot, with a spray of thin dark branches under the crown; the same colours, brushwork and drawn lines. Keep each tree's outline, size and position as in image 1, and give each its own crown shape: they are three different trees, not copies of the trees in image 2 and not copies of each other. Where image 1 draws a dark knot hole in a trunk, keep it. The tree at the right is cut off in image 1: paint it whole.

The backdrop is one flat, uniform ${KEYS.magenta.name} everywhere around the trees: no gradient, no ground, no grass, no shadow. Nothing else in the picture.`,
  },
  extend('hedge', 'left', HEDGE),
  extend('hedge', 'right', HEDGE),
  extend(
    'bushes',
    'left',
    'a long row of bright yellow-green bushes with a dark olive outline, with a row of grass under it',
  ),
  extend(
    'bushes',
    'right',
    'a long row of bright yellow-green bushes with a dark olive outline, with a row of grass under it',
  ),
  extend(
    'bushes-right',
    'right',
    'a long row of bright yellow-green bushes with a dark olive outline, with a row of grass under it',
  ),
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
