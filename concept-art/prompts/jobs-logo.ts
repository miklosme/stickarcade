// Step 7: concepts for the logo of the 3D version. The original logo (s_stickarcade_logo) is red
// graffiti lettering on a charcoal splat, with a round face as the dot of the i. Each job is one
// idea for how that becomes a 3D title logo in the look of DESIGN.md.
//
// Image 1 of every job is the Skeleton's skull, the logo's mascot: the front, three-quarter and
// side views of its character sheet. The style text describes it, so a job only says where it goes.
// The references are made once, into inputs/:
//   magick concept-art/renders/06-charsheets/charsheet-warrior-skeleton-head.png \
//     -crop 960x480+20+90 +repage concept-art/inputs/ref-logo-skull.png
//   magick concept-art/sprites/s_stickarcade_logo.png -background '#dbeae9' -flatten \
//     -filter Lanczos -resize 200% concept-art/inputs/ref-logo-original.png
//
//   bun concept-art/tools/gen.ts concept-art/prompts/jobs-logo.ts
import type { Job, JobFile } from '../tools/gen';

const SKULL = 'inputs/ref-logo-skull.png';
const ORIGINAL = 'inputs/ref-logo-original.png';
const CAST = 'renders/02-cast/cast--hero-ring-head.png';

const ORIGINAL_IS = `Image 2 is the game's original 2D logo from 2009: uneven hand-cut red capitals with a white outline, on a ragged charcoal paint splat with white drips.`;
const CAST_IS = `Image 2 is the game's cast in its 3D look, passed only for its materials (the black rubber of the stick figures, the bone, the steel, the painted wood of the crate). Copy no character from it.`;

const jobs: Job[] = [
  {
    // The original, rebuilt in 3D: the closest to what players know.
    name: 'logo-graffiti',
    refs: [SKULL, ORIGINAL],
    aspect: '16:9',
    prompt: `
${ORIGINAL_IS}

Rebuild image 2 as a 3D logo. Keep its lettering: the same uneven, hand-cut letter shapes, the same bouncing baseline and tilts, in one line. Each letter becomes a thick slab of glossy red with a wide rounded bevel and a raised cream-white rim around it, in place of the white outline. The letters overlap a little, each casting a soft dark-red shadow on the next. Behind them the charcoal splat becomes a thick, soft-edged slab of satin charcoal-black rubber in the same ragged shape, with a few round cream droplets on it.

The dot of the i is the skull of image 1, seen from the front, in place of the round face of image 2. It is about as tall as the letter S, so it stands out above the line of letters. The ghost shape at the right of image 2 is left out.`,
  },
  {
    // The i is a stick figure: the idea of the original's dot, taken further.
    name: 'logo-rods',
    refs: [SKULL, CAST],
    aspect: '16:9',
    prompt: `
${CAST_IS}

A logo in two parts, in one line. The first five letters, "Stick", are bent out of rods of satin charcoal-black rubber, the same rods as the limbs of the stick figures in image 2: round, as thick as a finger, with rounded ends, each letter one or two rods bent in smooth curves. They catch a bright rim of light along their upper right side. The last six letters, "Arcade", are chunky rounded capitals of glossy red with a wide bevel and a cream-white rim, as tall as the rod letters, leaning on each other a little.

The letter i is a straight upright rod, and its dot is the skull of image 1, seen from the front, sitting on top of the rod like a head on a stick figure. The skull is twice as wide as the rod letters are thick and rises above the rest of the word.`,
  },
  {
    // The whole word out of the Skeleton's material.
    name: 'logo-bones',
    refs: [SKULL, ORIGINAL],
    aspect: '16:9',
    prompt: `
${ORIGINAL_IS} It is passed for its colours and its ragged splat only.

A logo in one line, with every letter built out of cartoon bones of the same matte ivory as the skull: each stroke of a letter is one short, chunky bone, a smooth shaft that swells into two rounded knobs at each end, like a cartoon dog bone. Curved strokes are bones bent in a smooth arc. The letters are big, simple and easy to read, each made of two to four bones, and they lean on each other a little.

The dot of the i is the skull of image 1, seen three-quarter, turned toward the right. Behind the word lies a thick ragged splat of glossy red, in the shape of the charcoal splat of image 2, with a darker red underside, so the ivory letters stand out against it.`,
  },
  {
    // A sign nailed together from the crate's planks, as it could hang on the barn.
    name: 'logo-wood',
    refs: [SKULL, CAST],
    aspect: '16:9',
    prompt: `
${CAST_IS}

A wooden sign. The board is three broad horizontal planks of warm painted wood, the wood of the crate in image 2, of uneven width, with bevelled edges, broad painted grain and chipped corners, held together by two upright battens behind them. The word runs across the board in one line as thick raised capitals of glossy red with a cream-white rim, standing proud of the wood and casting a soft brown shadow on it.

The skull of image 1 sits on the top edge of the board, at its centre, seen from the front, overlapping the top plank. Behind the skull, the Skeleton's sword and a long bone are crossed, their ends showing to the left and right of it. The sword is the plain broad steel sword of image 2.`,
  },
  {
    // Soft inflated letters: the candy end of the phone-game look.
    name: 'logo-puffy',
    refs: [SKULL, ORIGINAL],
    aspect: '16:9',
    prompt: `
${ORIGINAL_IS} It is passed for its colours only.

A logo in one line on a gentle upward arch: the middle letters stand higher than the first and the last. The letters are fat, soft, inflated capitals, like glossy red balloons or sweets, with round ends and no sharp corner. Each has a thick cream-white rim and, behind it, a deep extrusion in dark red that shows along the bottom and the left. One broad soft highlight runs along the top of each letter. The capitals S and A are a little larger than the others.

The skull of image 1 sits on top of the word, between the k and the A, seen three-quarter, tilted a few degrees, as if it had just landed there. It is about as tall as the letters. Under the word, a small ragged splat of satin charcoal black, as in image 2.`,
  },
  {
    // The "arcade" of the name: a lit marquee sign.
    name: 'logo-marquee',
    refs: [SKULL, CAST],
    aspect: '16:9',
    prompt: `
${CAST_IS}

A marquee sign, like the one over a fairground booth, in two lines. The upper line, "Stick", is smaller: cream-white capitals on a red painted plank. The lower line, "Arcade", is large: thick capitals of glossy red, each with a row of round warm-yellow light bulbs set into its face, all lit and glowing softly. Both lines sit on a backboard of warm painted wood with a chunky rounded frame, and a row of the same bulbs runs around the frame.

The skull of image 1 crowns the sign: it sits at the top centre of the frame, seen from the front, larger than a letter, with a warm glow from the bulbs on its underside.`,
  },
  {
    // A badge: the skull first, the word second. The shape an app icon would be cut from.
    name: 'logo-emblem',
    refs: [SKULL, CAST],
    aspect: '1:1',
    prompt: `
${CAST_IS}

A round badge. At its centre is the skull of image 1, large, seen from the front, filling half the height of the badge. Behind the skull, the Skeleton's steel sword and a long ivory bone are crossed, their ends reaching past the skull to the upper left and upper right. Behind those is a thick round disc of glossy red with a wide cream-white rim and a ragged, splat-like outer edge of satin charcoal black.

Across the lower third of the badge, in front of the disc and just under the skull's teeth, runs a broad banner of warm painted wood, curved like a smile, with the word on it in one line as raised cream-white capitals.`,
  },
  ...variations(),
];

// The user chose logo-graffiti, the original rebuilt in 3D. These are variations of it: each keeps
// the original's lettering, colours and splat, and changes one thing about how it is built. All of
// them ask for the skull on the i, which logo-graffiti missed (its skull sits between the t and
// the i). The model takes the big A for the i unless told where the i is: see logo-graffiti-dot.
function variations(): Job[] {
  const FIRST = 'renders/07-logo/logo-graffiti.png';
  const LETTERING = `Keep the lettering of image 2: the same uneven, hand-cut capitals in one line, with the same bouncing baseline and tilts, the S, the A in the middle and the last E larger than the rest.`;
  const DOT = `The skull of image 1, seen from the front, is the dot of the i, in place of the round face of image 2. It sits directly above the stem of the i and rests on it, and the i has no other dot. It is about as tall as the letter S, so it stands out above the line of letters.`;
  const v = (name: string, build: string, refs = [SKULL, ORIGINAL]): Job => ({
    name: `logo-graffiti-${name}`,
    refs,
    aspect: '16:9',
    prompt: `\n${ORIGINAL_IS}\n\nRebuild image 2 as a 3D logo. ${LETTERING}\n\n${build}\n\n${DOT}`,
  });
  return [
    {
      // The first render with only the skull moved.
      name: 'logo-graffiti-dot',
      refs: [SKULL, FIRST],
      aspect: '16:9',
      prompt: `
Image 2 is an approved 3D render of the game's logo. One thing in it is wrong: the skull sits between the letters t and i.

Edit image 2. The letter i is the third letter of the word: the short upright stroke between the t and the first c, just below and to the right of the skull. Move the skull a little to the right and down, so that it is centred above that stroke and rests on its top, as the dot of the i. It must not move as far as the k or the big A. Keep the skull's size and its view from the front. Close the gap it leaves with the charcoal splat. Change nothing else: every letter, the splat, the droplets, the colours, the lighting and the backdrop stay exactly as they are.`,
    },
    v(
      // The closest to the 2D original: a relief of three flat layers.
      'layers',
      `Build it as a relief of three flat layers, like a sign cut out of thick board, and stay as close to image 2 as you can. At the back, the charcoal splat: a flat slab of satin charcoal black in exactly the ragged, streaked shape of image 2. On it, the white outline: one flat cream-white plate that follows the letters all round, as in image 2. On top, the letters: flat-faced slabs of glossy red with a narrow rounded bevel. Each layer is as thick as a finger and casts a soft shadow on the one behind. The white drips and dots of image 2 become flat cream discs on the splat, and the white splat at its right end becomes a flat cream shape of the same outline.`,
    ),
    v(
      // Thick wet paint: the graffiti taken literally.
      'paint',
      `Build it out of thick wet paint. The letters are poured glossy red paint, fat and rounded, with soft swollen edges and three or four short drips running down from their lower ends. Around each letter is a rim of thick cream-white paint. Behind them the charcoal splat is a few broad strokes of thick satin black paint, laid with a wide brush from lower left to upper right, with raised ridges along the strokes and ragged, bristly ends. Round cream droplets of different sizes sit on the black. Nothing drips onto the backdrop.`,
    ),
    v(
      // Deep, chunky letters, like a moulded toy.
      'chunky',
      `Build it deep and chunky, like a moulded vinyl toy. Each letter is a block of glossy red as deep as it is wide, with a wide rounded bevel on its face and its dark-red sides showing below and to the left. A raised cream-white rim runs around each face. The letters overlap and push against each other, the big A in front of its neighbours. Behind them the charcoal splat is a thick, pillowy slab of satin charcoal-black rubber with rounded ragged fingers, and a few cream balls are half sunk into it.`,
    ),
    v(
      // The game's own wood: letters sawn out of planks and painted.
      'wood',
      `Build it out of painted wood, the warm wood of the game's crates. Each letter is sawn out of a thick plank and painted red, with broad painted grain showing faintly through the red, a cream-white painted rim, bevelled edges and one or two chipped corners. The letters are nailed over each other at slightly different heights, without visible nails. Behind them the charcoal splat is a board sawn into the same ragged shape and painted charcoal black, with a lighter worn edge. A few cream painted dots are on it.`,
    ),
    {
      // Two lines, for a square or upright space.
      name: 'logo-graffiti-stacked',
      refs: [SKULL, ORIGINAL],
      aspect: '4:3',
      prompt: `
${ORIGINAL_IS}

Rebuild image 2 as a 3D logo in two lines: "Stick" above, "Arcade" below, the lower line a little larger and overlapping the foot of the upper one. Keep the lettering of image 2: the same uneven, hand-cut capitals with the same tilts, the S, the A and the last E larger than the rest. Each letter is a thick slab of glossy red with a wide rounded bevel and a raised cream-white rim. Behind both lines is one ragged slab of satin charcoal-black rubber, streaked like the splat of image 2, with a few round cream droplets on it.

${DOT}`,
    },
  ];
}

export default { dir: '07-logo', style: 'f-logo.txt', jobs } satisfies JobFile;
