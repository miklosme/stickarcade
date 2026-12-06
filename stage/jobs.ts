// The painted Stage's source art: one job per piece. Run them with `bun run stage:art`.
//
// Almost every piece is an isolation edit of the Concept frame: the image model keeps one Layer of
// the frame where it is and paints everything else in one flat key colour, which
// scripts/stage-build.ts turns into alpha. So a piece keeps the frame's look and its place.
// The barn is the exception: the frame cuts it at the right edge, so it is painted from a card of
// the sprite (scripts/stage-art.ts draws the card) with the frame as the look.
export const FRAME = 'concept-art/renders/04-scenes/scene-environment.png';

export type Key = 'magenta' | 'blue';
export const KEYS: Record<Key, { name: string; rgb: [number, number, number] }> = {
  magenta: { name: 'pure magenta (#ff00ff)', rgb: [255, 0, 255] },
  blue: { name: 'pure blue (#0000ff)', rgb: [0, 0, 255] },
};

export interface Job {
  name: string;
  /** Reference images, repo-relative. `card:barn` is the sprite card drawn by stage-art.ts. */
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
    "Keep only the tower of the windmill: its tapering body of upright red-brown planks, its cap, its ledges, its arched window and its arched door. Remove the windmill's wheel completely: the four wooden spars, the four pink cloth sails, the ropes and the round hub. Also remove the tree that stands in front of it. Where the wheel, the tree, the hedge or the bushes hid the tower, complete its planks in the same painted style, so the tower is whole from its cap down to the level where the grass begins.",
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

Paint the whole barn of image 1 in exactly the look of the barn in image 2: the same colours, the same broad brushwork, the same dark maroon drawn lines, the same cream posts, beams and X brace, the coral-red roof with a light lower edge, the dark gable end in shade at the left with its black window and the bunch of yellow hay hanging out of it, the lit long wall at the right, the small lean-to roof at the right end, and the hay at its foot. Keep the barn's outline, size and position exactly as in image 1, and complete the part that image 2 cuts off.

The backdrop is one flat, uniform ${KEYS.blue.name} everywhere around the barn: no gradient, no ground, no grass, no shadow, no sky, no outline around the barn. Nothing else in the picture.`,
  },
];
