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
    prompt: `This image shows the ${far} end of ${what}, on a flat magenta backdrop. It fills the ${near} part of the image and stops at a straight vertical cut; ${far} of the cut there is only the backdrop.

Continue it from the cut all the way to the ${far} edge of the image, as one seamless piece: the same height, the same top and bottom levels, the same scale, the same colours, the same smooth stylized 3D-rendered volumetric shading, and the same clean edges (no visible brush strokes or gouache). Create new shapes; do not repeat the existing ones. Nothing shows where the cut was: no step in the silhouette, no gap, no seam, no change of colour; the first new shape overlaps the last existing one. Do not change the existing part at all: it stays exactly where and as it is.

Above and below it the backdrop stays one flat, uniform ${KEYS[key].name}: no gradient, no shadow, nothing else in the picture.`,
  };
}

const BUSH_PROMPT = `Image 1 is a silhouette template of a low row of separate overlapping near bushes (flat green placeholder shapes with thin dark internal overlap guides) on pure magenta (#ff00ff). Image 2 (stylized 3D trees) and Image 3 (stylized 3D barn) are finished stage assets of the same top-earning stylized 3D mobile game, lit softly from the upper-right sun.

CRITICAL MASK & REPLACEMENT RULE:
- Image 1 ALREADY shows 100% of the bushes' exact footprint! Render ONLY inside the green silhouette of image 1.
- You MUST completely replace 100% of the flat green placeholder pixels and dark guide lines inside the silhouette with finished 3D-rendered bush foliage — NEVER leave any flat green placeholder shape or thin black outline visible!
- Every pixel that is pure magenta (#ff00ff) in image 1 MUST stay pure magenta (#ff00ff) — add ZERO extra bushes, ZERO taller shapes behind them, ZERO hanging grass lip below them, and ZERO leaves anywhere in the magenta area above or below image 1's exact silhouette! Keep every open valley and dip between the separate bush tops completely empty pure magenta, and keep the straight horizontal bottom edge clean.

Style: render each separate bush mound in the exact polished stylized 3D-rendered mobile game style of image 2 and image 3 (do NOT copy image 2's golden-ochre colours or trunks): sculpt each mound from plump, chunky, smooth soft-shaded 3D foliage lobes and rounded clusters that read crisply at game size, with subtle organic leafy scallops right along image 1's silhouette edge. NO visible brush strokes, NO gouache painting, NO sketchy strokes, NO flat cel-shading, and NO photorealistic noise.

Light each separate bush mound softly from the upper-right sun in a bright warm yellow-green bush palette: bright sunlit yellow-green 3D lobes and a soft lit rim along each mound's upper-right crest (#b8be32, #b0b62c), rich smooth midtone yellow-green lobes across each mound's body (#949d19), and deeper olive-green shaded undersides, soft ambient occlusion in the crevices between lobes and where front mounds overlap back mounds, and a darker shaded base (#63741d, #4c5d16).

Edges: crisp, clean 3D-rendered silhouette edges defined by volumetric lighting and soft dark-olive ambient occlusion (#555c0e) tucked into the overlap crevices and undersides — never a heavy hand-drawn ink outline or black border.

Every magenta pixel of image 1 stays one flat, uniform ${KEYS.magenta.name}: no gradient, no grass lip, no soil, no shadow, nothing added outside image 1's exact silhouette.`;

function extendBushes(of: string, side: 'left' | 'right'): Job {
  return {
    name: `${of}-${side}`,
    refs: [`card:bushes-extend:${of}:${side}`, 'stage/art/bushes.webp'],
    key: 'magenta',
    prompt: `Image 1 is a 1:1 silhouette template of a low row of separate overlapping near bushes (flat green placeholder shapes with thin dark internal overlap guides) on pure magenta (#ff00ff). Image 2 is the finished center section of this exact same bush row, in the game's polished stylized 3D-rendered mobile game style (plump, smooth soft-shaded 3D yellow-green foliage lobes, warm upper-right sunlight, soft dark-olive ambient occlusion in crevices, clean straight horizontal bottom edge, huge empty pure magenta top 63% and bottom 22%).

CRITICAL 1:1 MASK & SCALE RULE:
- Image 1 ALREADY shows 100% of this slice's exact bush footprint at exact 1:1 scale! Render ONLY inside the green silhouette of image 1, at the EXACT same small low-row scale and vertical band as image 1 and image 2!
- Do NOT zoom in, do NOT enlarge the bushes, do NOT add any taller bushes or trees behind them, and do NOT leave any flat green placeholder pixels or thin dark guide lines visible!
- Every pixel that is pure magenta (#ff00ff) in image 1 MUST stay pure magenta (#ff00ff) — keep the top ~63% and bottom ~22% of the frame and every valley between bush tops completely empty pure magenta.

Inside the green silhouette of image 1, render plump, smooth soft-shaded stylized 3D yellow-green bush mounds matching image 2's EXACT 3D rendering quality, lobe size, colours (#b8be32 / #b0b62c sunlit upper-right crests, #949d19 midtone body, #63741d / #4c5d16 shaded undersides and soft overlap ambient occlusion), and crisp clean 3D edges — NO visible brush strokes, NO gouache, NO hanging grass lip, NO black outline.

Every magenta pixel of image 1 stays one flat, uniform ${KEYS.magenta.name}: no gradient, no grass, no soil, no shadow, nothing added outside image 1's exact silhouette.`,
  };
}

const HEDGE =
  'a long continuous middle-distance band of pale, hazy sage-green stylized 3D-rendered hedge: plump, smooth soft-shaded sculpted 3D foliage mounds made of rounded overlapping lobes with a scalloped top, a straight level bottom edge, soft upper-right sunlight, gentle cool blue-green ambient occlusion in the crevices, clean soft edges, and no visible brush strokes';

/** The pieces a job paints from: its `stage/art/<piece>.webp` and `extend:<piece>:` refs. */
export function readsFrom(job: Job) {
  return job.refs.flatMap((r) => {
    const m = r.match(/^stage\/art\/([\w-]+)\.webp$/) ?? r.match(/^extend:([\w-]+):/);
    return m ? [m[1]!] : [];
  });
}

export const jobs: Job[] = [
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
    refs: [FRAME, 'stage/art/bushes.webp', 'stage/art/barn.webp'],
    key: 'magenta',
    prompt: `Image 1 is the game's stage composition showing a continuous pale, hazy sage-green hedge band running across the middle distance behind the windmill, trees, and near bushes. Image 2 (stylized 3D near bushes) and Image 3 (stylized 3D barn) are finished stage assets of this top-earning stylized 3D mobile game, showing the target polished stylized 3D-rendered look: plump smooth soft-shaded 3D foliage lobes, warm upper-right sunlight, soft ambient occlusion in crevices, crisp clean edges, no visible brush strokes and no gouache.

Keep ONLY the middle-distance sage-green hedge band from image 1 — in its exact vertical position, low height, and gently rolling scalloped mound silhouette from the left edge of the image to the right edge. Remove EVERYTHING else in image 1 (sky, sun, cypresses, windmill, trees, bright yellow-green near bushes, barn, grass, soil, rocks) and replace it with one flat, uniform ${KEYS.magenta.name}. Where the hedge is hidden behind a tree trunk, the windmill, the barn or the near bushes, complete it seamlessly so it is ONE single continuous solid band of hedge mounds from the left edge to the right edge, ending cleanly at a plain straight horizontal bottom edge (remove the ground and grass completely — draw ONLY the hedge mounds, with pure magenta directly below the straight horizontal cut!).

CRITICAL STYLE UPGRADE: Do NOT copy image 1's flat 2D painted hedge! Re-render the entire hedge band as plump, smooth, soft-shaded sculpted 3D foliage mounds matching image 2's 3D foliage lobe construction and soft volumetric shading, except slightly softer, calmer, and veiled in pale middle-distance sky-sage atmospheric haze: sunlit pale sage-green upper-right 3D lobes (#bfcfaf), smooth soft sage-green midtone 3D lobes (#a1b36b), and softly shaded cool blue-green lower lobes and gentle ambient occlusion in the creases between overlapping mounds (#769377). Clean, soft 3D-rendered edges with NO dark hand-drawn outline, NO visible brush strokes, NO gouache, and NO hanging grass tufts.

Above the scalloped top and directly below the straight horizontal bottom cut of the hedge, the backdrop is one flat, uniform ${KEYS.magenta.name}: no gradient, no shadow, no texture, nothing else in the picture.`,
  },
  {
    name: 'trees',
    refs: ['card:trees-frame', 'stage/art/barn.webp', 'stage/art/ground.webp'],
    key: 'magenta',
    prompt: `Image 1 is a strict 1:1 silhouette mask template of two trees (flat matte golden-ochre crown silhouettes + flat matte terracotta trunk/branch silhouettes on pure magenta #ff00ff). Image 2 (barn) and Image 3 (stylized 3D ground with sculpted grass tufts) are finished stage assets of this top-earning stylized 3D mobile game, showing the target polished stylized 3D-rendered look (clean sculpted forms, smooth soft-shaded 3D volumes, warm upper-right sunlight, soft ambient occlusion in crevices, crisp clean edges, NO visible brush strokes and NO gouache).

STRICT MASK & SILHOUETTE RULE (CRITICAL):
- Image 1 ALREADY shows 100% of the exact footprint of BOTH trees — their exact canopy outlines, widths, heights, trunk shapes, branch positions, and huge empty magenta margins!
- Render ONLY inside the flat matte silhouettes of image 1! Every pixel that is pure magenta (#ff00ff) in image 1 MUST stay pure magenta (#ff00ff) — do NOT widen either canopy, do NOT lower the canopy bottom edge over the branches, do NOT thicken or reshape the trunks, do NOT zoom in, and do NOT shift either tree!
- Completely replace 100% of the flat matte placeholder fill inside the silhouettes with finished polished stylized 3D-rendered tree foliage and terracotta wood matching image 2 and image 3.

Crowns & VARIED FOLIAGE CLUSTERING (CRITICAL):
- BOTH the smaller left tree AND the larger middle tree stand at the EXACT SAME foreground depth with ZERO atmospheric haze — render BOTH trees with the EXACT SAME warm golden-ochre hue, saturation and brightness! Do NOT make the left tree pale, washed-out, foggy or peach-beige!
- Avoid uniform giant dough-like or popcorn-like round balls! Inside each crown's exact silhouette from image 1, build the canopy out of varied, layered medium-and-small sculpted 3D leaf clusters and crisp overlapping scalloped foliage tufts (matching the chunky sculpted cluster modelling of image 3's grass tufts, without copying image 3's yellow-green colour), NO visible gouache brushwork, NO hand-painted strokes, NO flat cel-shading, and NO photorealistic micro-noise.
- Keep the colour strictly TRUE WARM GOLDEN OCHRE (with an earthy olive-gold undertone — NEVER orange, NEVER tangerine, NEVER red-gold, NEVER washed-out beige!):
  * Bright sunlit upper-right 3D leaf clusters: warm yellow-gold ochre (#d4b244, #cda33e) with a soft pale-gold rim (#e0c664) along the sunny upper-right crest.
  * Body midtone 3D leaf clusters: warm golden-ochre (#b68a30, #9e7b28).
  * Shaded lower-left underside and soft ambient occlusion between overlapping leaf clusters: clean warm olive-gold (#75601f, #5c4b16 — gentle 2.5:1 to 3:1 light-to-shadow ratio, never murky grey-brown or black).

Trunks and branches: inside the terracotta trunk and branch silhouettes of image 1, render BOTH trunks identically as smooth stylized 3D terracotta-brown wood matching the stylized wood rendering of image 2 (#b5714b lit on the right, #a66343 body, #8f5b49 shaded left) with subtle sculpted vertical bark contours, keeping the exact slender trunk proportions and branch openings from image 1 (#5a4236 for shaded upper branches).

Edges (CRITICAL): crisp, clean 3D-rendered silhouette edges defined by lighting and form right along image 1's silhouette — NO heavy dark outline and NO hand-drawn ink border! Keep each tree as one single connected 3D-rendered shape with no floating detached leaves.

Every magenta pixel of image 1 stays one flat, uniform ${KEYS.magenta.name}: no gradient, no ground, no grass, no shadow, nothing added outside image 1's exact silhouette.`,
  },
  {
    name: 'bushes',
    refs: ['card:bushes', 'stage/art/trees.webp', 'stage/art/barn.webp'],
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
    refs: ['card:trees', 'stage/art/trees.webp', 'stage/art/barn.webp'],
    key: 'magenta',
    prompt: `Image 1 is a strict 1:1 silhouette mask template of three trees (flat matte golden-ochre crown silhouettes + flat matte terracotta trunk/branch silhouettes on pure magenta #ff00ff): a tall one on the left, a small one in the middle, and a medium one on the right. Image 2 (two trees) and Image 3 (barn) are finished stage assets of this top-earning stylized 3D mobile game, showing the target polished stylized 3D-rendered look (clean sculpted forms, smooth soft-shaded 3D volumes, warm upper-right sunlight, soft ambient occlusion, crisp clean edges, no visible brush strokes and no gouache).

STRICT MASK & SILHOUETTE RULE (CRITICAL): Image 1 ALREADY shows 100% of the exact footprint of all three trees! Render ONLY inside the flat matte silhouettes of image 1 — every pure magenta (#ff00ff) pixel stays pure magenta (#ff00ff). Do NOT widen any canopy, do NOT lower any canopy edge over the branches, do NOT thicken or reshape any trunk, and do NOT shift or resize any tree. Completely replace 100% of the flat matte placeholder fill inside the silhouettes.

Render all three trees in the exact same polished warm golden-ochre stylized 3D-rendered style as BOTH trees in image 2: ALL THREE trees stand at the same foreground depth with ZERO haze (never pale washed-out beige and never saturated orange — true warm golden ochre with olive-gold undertones matching image 2!). Avoid uniform giant dough-like balls: inside each crown's exact silhouette from image 1, build the canopy from varied, layered medium-and-small sculpted 3D leaf clusters and crisp overlapping scalloped foliage tufts matching image 2 (NO visible brush strokes, NO gouache, NO photorealistic noise), lit brightly from the upper-right with warm yellow-gold sunlit clusters and a soft pale-gold rim on the upper-right, rich golden-ochre midtones across the body, and clean warm olive-gold shaded undersides and soft ambient occlusion in the cluster crevices (gentle 2.5:1 to 3:1 light-to-shadow ratio, never murky grey-brown or black); render all three trunks inside their exact silhouettes as smooth stylized 3D terracotta-brown wood matching image 2 and image 3, fanning into smooth dark-brown branches tucked under the crown; and keep crisp, clean 3D-rendered edges with NO dark hand-drawn outline. Keep each tree as one single connected 3D-rendered shape with no floating detached leaves.

Every magenta pixel of image 1 stays one flat, uniform ${KEYS.magenta.name}: no gradient, no ground, no grass, no shadow, nothing added outside image 1's exact silhouette.`,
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
