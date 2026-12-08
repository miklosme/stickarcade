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
  {
    name: 'cypresses',
    refs: ['card:cypresses', 'stage/art/trees.webp'],
    key: 'blue',
    prompt: `Image 1 is a layout card showing 8 tall far-distance cypress tree silhouettes (6 grouped on the left third with the first cut by the left edge, a wide empty space in the middle, 1 solitary cypress on the right, and 1 near the far right edge) on a flat blue backdrop. Image 2 shows two trees of the same game in its rich hand-painted gouache illustration style, lit softly from the upper-right sun.

Paint ONLY the 8 cypress trees of image 1 in the same rich hand-painted gouache illustration style and brushwork quality as image 2 (do NOT copy image 2's golden colours or round shapes). Keep all 8 cypresses in their exact positions, widths, heights and tapering silhouettes from image 1, and leave the wide empty middle completely empty pure blue — do NOT add any extra trees.

Foliage and light: paint graceful tapering Mediterranean cypress columns with gently pointed-rounded tops, built from soft layered upward-sweeping foliage tufts, visible broad gouache brushstrokes and delicate organically tufted outer edges. Keep them pale, low-contrast and heavily hazed for far atmospheric distance: a slightly warmer pale sunlit right side (#c6d5be), pale hazy sage-green body (#b0c8b7), and a cooler hazy sage-blue shaded left core (#94b1a6), with gentle internal brush texture.

Outlines and base: use almost no outline — soft painterly edges fading gently into the atmospheric distance, never a dark outline or cartoon border. Keep full foliage smoothly all the way down to the bottom of each silhouette in image 1, with NO skinny stick trunks at the bottom.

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
    prompt: `Image 1 is a layout card: two trees of a 2D side-scrolling game (a smaller tree on the left and a larger tree in the middle) on a flat magenta backdrop. Image 2 is the game's painted stage showing the sun direction (up and to the right), the golden-ochre tree palette, and the hand-painted finish of the barn, windmill tower and ground.

Paint the two trees of image 1 from scratch in a richer, less cartoony hand-painted gouache illustration style consistent with the finished painted barn, windmill tower and ground of image 2 — do NOT copy the puffy smooth clay-like tree blobs of image 2, no flat cel-shading, and no photorealistic micro-noise. Keep each tree's exact position, height, scale and overall silhouette footprint from image 1 (ending both trunks cleanly at the bottom level of image 1; omit the dark knot hole on the middle tree).

Crowns: build both crowns from layered, painterly clustered leaf masses with visible medium-sized leaf shapes and broad directional gouache brushwork that reads crisply at game size, with organic scalloped leaf-cluster silhouettes around the outer and lower edges. Light them softly from the upper-right sun: warm sunlit golden-ochre leaf clusters and a soft pale-gold rim on the upper-right (#d8b452, #cda33e), rich warm golden-ochre midtone leaf clusters across the body (#b68a30, #987329), and a deeper warm olive-ochre shaded core and lower underside (#6b571c, #48390a), with gentle dappled hue and value variation between leaf bunches (keeping the smaller left tree slightly softer and paler).

Trunks and branches: paint warm terracotta-brown bark with visible vertical painterly brushwork (#b5714b lit on the right, #a66343 body, #8f5b49 shaded left), flaring naturally at the foot and fanning into dark warm-brown branches (#4d3a30) tucking into the shaded underside of the crown.

Outlines: use softer, thinner organic hand-painted edge lines in dark olive-brown around foliage recesses and dark warm brown along the trunk — gentler on sunlit edges, never a thick cartoon sticker border or black ink. Keep each tree as one single connected painted shape with no floating detached leaves anywhere around it.

The backdrop is one flat, uniform ${KEYS.magenta.name} everywhere around the two trees: no gradient, no ground, no grass, no shadow, nothing else in the picture.`,
  },
  {
    name: 'bushes',
    refs: ['card:bushes', 'stage/art/trees.webp'],
    key: 'magenta',
    prompt: `Image 1 is a layout card showing a VERY LOW, WIDE, SHALLOW continuous band of near bushes for a 2D side-scrolling game, occupying only a thin strip (~12% to 15% of the image height) near the bottom on a flat magenta backdrop, with the upper 68% and lower 20% completely empty magenta. Image 2 shows two trees of the same game in its rich hand-painted gouache illustration style, lit softly from the upper-right sun.

Paint ONLY this single very low, wide continuous ribbon of bushes from edge to edge of image 1 in the exact rich hand-painted gouache illustration style and brushwork quality of image 2 (do NOT copy image 2's golden-ochre colours or trunks). STRICTLY preserve image 1's exact vertical position, thin shallow proportions (~12% to 15% of the total image height), low rolling mound rhythm and straight horizontal base line: leave the ENTIRE upper 68% of the image completely empty pure magenta! Do NOT inflate, enlarge or raise the bush mounds upward, do NOT draw a second row, and add NO hanging grass tufts, NO grass blades, NO soil and NO rocks below the straight horizontal base line.

Foliage and light: build the overlapping low bush mounds from lush, layered painterly leaf masses with visible medium-sized clustered leaf shapes and broad directional gouache brushstrokes that read crisply at game size, with organic scalloped leaf-cluster silhouettes along the top. Light them softly from the upper-right sun in a bright warm yellow-green bush palette: warm sunlit yellow-green leaf clusters along the upper-right crests and rims (#b8be32, #b0b62c), rich midtone yellow-green leaf clusters across the body (#949d19), and deeper olive-green shaded cores, crevices between overlapping mounds and darker shaded lower base (#63741d, #4c5d16), with gentle internal colour variation from leaf cluster to leaf cluster.

Outlines: use thinner, organic hand-painted dark-olive edge lines (#555c0e) — slightly stronger and crisper than on the trees in image 2 since these bushes sit closest to the camera, richer on undersides and overlap creases and softer on sunlit crests, never a thick flat cartoon border or black ink.

Above the low bush ribbon and below its straight horizontal base line, the backdrop is one flat, uniform ${KEYS.magenta.name}: no gradient, no grass, no soil, no shadow, nothing else in the picture.`,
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
    prompt: `Image 1 is a layout card: three trees of a 2D side-scrolling game on a flat magenta backdrop, a tall one, a small one and a middle-sized one. Image 2 shows two other trees of the same game in its rich hand-painted gouache illustration style.

Paint the three trees of image 1 in exactly the rich hand-painted illustration style of the trees in image 2: the same golden-ochre crowns built from layered painterly clustered leaf masses with visible medium-sized leaf shapes and broad directional brushwork (not smooth clay blobs and not flat cel-shading), lit softly from the upper-right with warm golden sunlit clusters on top-right, rich ochre midtones in the body, deeper warm olive shaded cores underneath, gentle dappled internal colour variation and organic leaf-cluster edges; the same hand-painted terracotta trunks with vertical bark brushwork that flare at the foot and fan into dark warm-brown branches under the crown; the same softer, thinner organic painted outlines (never heavy cartoon borders or black ink). Keep each tree's outline, size and position as in image 1, and give each its own natural crown shape: they are three different trees, not copies of the trees in image 2 and not copies of each other. Where image 1 draws a dark knot hole in a trunk, keep it. The tree at the right is cut off in image 1: paint it whole. Keep each tree as one single connected painted shape with no floating detached leaves.

The backdrop is one flat, uniform ${KEYS.magenta.name} everywhere around the trees: no gradient, no ground, no grass, no shadow. Nothing else in the picture.`,
  },
  extend('hedge', 'left', HEDGE),
  extend('hedge', 'right', HEDGE),
  extend(
    'bushes',
    'left',
    'a low continuous row of richly hand-painted yellow-green bushes built from layered painterly leaf clusters with sunlit upper-right crests, shaded olive cores, thin organic dark-olive outlines, and a clean straight horizontal base line (no grass tufts and no soil below it), staying strictly at the same low height as the existing part; invent completely different, varied, asymmetric bush mound silhouettes across the new part (mixing wider gentle hills, smaller tucked mounds and subtle dips) — NEVER clone, tile or repeat the exact silhouette of the existing bushes',
  ),
  extend(
    'bushes',
    'right',
    'a low continuous row of richly hand-painted yellow-green bushes built from layered painterly leaf clusters with sunlit upper-right crests, shaded olive cores, thin organic dark-olive outlines, and a clean straight horizontal base line (no grass tufts and no soil below it), staying strictly at the same low height as the existing part and never rising taller; invent completely different, varied, asymmetric bush mound silhouettes across the new part (mixing broad low mounds, medium clusters and gentle dips) — NEVER clone, tile or repeat the exact tall-peak silhouette from the existing overlap',
  ),
  extend(
    'bushes-right',
    'right',
    'a very low, shallow continuous ribbon of richly hand-painted yellow-green bushes (occupying only ~13% of the image height near the bottom, leaving the entire upper 70% completely empty flat magenta) built from layered painterly leaf clusters with sunlit upper-right crests, shaded olive cores, thin organic dark-olive outlines, and a clean straight horizontal base line (no grass tufts and no soil below it), staying strictly at the same low height as the existing part and never rising taller; invent varied asymmetric mound silhouettes across the new part — NEVER clone, tile or repeat any mound shape from the existing overlap',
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
